// The traffic of a city that several threads drive, each its own quarter (server/quarter.ts), so that a machine with more processors has room for more drivers.
// To everybody else it is the same as `Streets` in server/traffic.ts, which drives it all in one thread and is what runs where there are only two processors.
// Here are the pages, what they are told, and the borders between the quarters: those move, slowly, from whoever has more to do towards whoever has less.
import { availableParallelism } from 'node:os';
import { performance } from 'node:perf_hooks';
import { Worker } from 'node:worker_threads';
import { CITY } from '#here';
import { FIRST } from '../src/cities/signs.js';
import { blame } from '../src/game/blame.js';
import { LENS } from '../src/game/flow.js';
import type { Nav } from '../src/game/nav.js';
import type { Fault, Step } from './city';
import { began, spent, took } from './parts';
import { aims, answers, type Asks, type Call, type Done, type Order, Quarter, type Saved, strip } from './quarter';
import { look, NUMBER, Sheet, wayOf } from './sheet';
import type { Tell } from './teller';
import { type Car, closed, crossing, type Driver, Numbers, standing, type Streets, there, thinner, touches } from './traffic';

const ROOM = 0.82; // what FULL in server/traffic.ts means for a step from its beginning to when the next one can begin: 95 ms, a little less than a beat
const TIDY = 600, WORTH = 60; // beats from one tidying of the cars to the next, a minute, and how many milliseconds a step has to cost for it: a player may see that pause as a small hitch, and while steps are short nobody gains by it
const MOVE = 3, EVEN = 0.06; // metres that a border moves in one step, and how much of their work together may be the difference between two neighbours
type Page = { x: number; z: number; by: number; anew: boolean; here: boolean; walkers: ReturnType<typeof crossing>; walked: number };
/** by: the thread that tells it about the cars, or -1. anew: it knows nothing yet. */
type Seen = Car & { turn: number; way: number };
/** Somebody who looks after a quarter. busy: what share of the time they have worked since that was last asked. */
export type Crew = { ask<W extends keyof Asks>(what: W, arg: Asks[W][0]): Promise<Asks[W][1]>; busy(): number; end(): void };

/** How many quarters this machine is good for: two processors are for the pages, the web and the database, and Athens, which has the most drivers, gets four of the others at most, or half of all where there are more than eight. Any further city gets one for every four. A city that has the machine to itself (CITY_ALONE, deploy/city.yaml) has no web and no database beside it, so it takes all but two, which are for its own pages: six of eight, where Athens thinned its traffic with four while most of the machine did nothing. With eight it ends: each has a map of its own in memory. CITY_QUARTERS says it for a trial, or to take it back on one machine: a line in /srv/env, from the next release on. */
export const quarters = (processors = availableParallelism(), first = CITY.id === FIRST, alone = !!process.env.CITY_ALONE) =>
  +(process.env.CITY_QUARTERS || 0) || Math.max(1, alone ? Math.min(8, processors - 2) : first ? Math.min(8, processors - 2, Math.max(4, Math.floor(processors / 2))) : Math.min(4, Math.floor(processors / 4)));

/** A thread for each. */
export async function threads(many: number, quick = false) {
  const memory = Array.from({ length: many }, () => new SharedArrayBuffer(Sheet.bytes));
  const crews = memory.map((_, at): Crew & { ready: Promise<unknown> } => {
    const worker = new Worker(new URL('./quarter.thread.ts', import.meta.url), { workerData: { at, memory, quick } }), waiting: { ok: (v: never) => void; no: (e: Error) => void }[] = [];
    let was = worker.performance.eventLoopUtilization(), ended = false;
    worker.on('message', ({ said, wrong }) => { const w = waiting.shift(); wrong ? w?.no(new Error(wrong)) : w?.ok(said as never); });
    worker.on('exit', (code) => { if (!ended) throw new Error(`quarter ${at} has ended: ${code}`); }); // the whole city starts anew then, as if it had been that one itself
    const answer = <T>() => new Promise<T>((ok, no) => waiting.push({ ok: ok as (v: never) => void, no }));
    return {
      ready: answer(),
      ask(what, arg) { const said = answer<never>(); worker.postMessage([what, arg]); return said; },
      busy() { const is = worker.performance.eventLoopUtilization(), { utilization } = worker.performance.eventLoopUtilization(is, was); was = is; return utilization; },
      end() { ended = true, void worker.terminate(); },
    };
  });
  await Promise.all(crews.map((c) => c.ready));
  return { crews, sheets: memory.map((m) => new Sheet(m)) };
}
/** All of them in this thread, one after the other: for the tests. nav: a map for each, or they would be late for the same trams. */
export function together(navs: Nav[]) {
  const sheets = navs.map(() => new Sheet(new SharedArrayBuffer(Sheet.bytes))), aim = aims(navs[0]), all = navs.map((nav, at) => new Quarter(nav, at, sheets, aim));
  return { all, sheets, crews: all.map((q): Crew => { const answer = answers(q); return { ask: async (what, arg) => structuredClone(answer(what, structuredClone(arg))), busy: () => 0, end() {} }; }) };
}

export class Quarters {
  pages = new Map<string, Page>();
  borders: number[] = [];
  private cars: Car[] = [];
  private seen = new Map<number, Seen>(); // the same, by the number that they have among the quarters
  private ids = new Numbers();
  private left: string[][]; // for each thread, the pages that it told and that are not there any more
  private shown = { beat: 0, now: 0 }; // the step that the pages can be told about
  private last = 0;
  private beat = 0;
  private thin = 1;
  private late: Order['late'] = { clock: -1e9, late: [] };
  private come: object[][];
  private calls: Call[] = [];
  private doing: Promise<boolean> | null = null;
  private told = 0; // milliseconds for the pages since the last step
  private cost = 0;
  private work: number[];
  private minute = { steps: 0, spent: 0, cars: 0, each: 0, own: 0, pace: 0, paces: 0 };
  private began = 0; // when the last step did, by this machine's clock
  constructor(readonly nav: Nav, private crews: Crew[], private sheets: Sheet[], private say: (id: string, m: object) => void = () => {}) {
    (this.come = crews.map(() => [])), (this.work = crews.map(() => 0)), (this.left = crews.map(() => []));
  }

  /** One step of the whole traffic. False if the one before is not done yet: then there is none this time, and the next one is longer. */
  tick(now: number, drivers: Driver[]): Promise<boolean> {
    return this.doing ? Promise.resolve(false) : (this.doing = this.step(now, drivers).finally(() => (this.doing = null)));
  }
  private async step(now: number, drivers: Driver[]) {
    if (this.began && performance.now() - this.began < 1000) (this.minute.pace += performance.now() - this.began), this.minute.paces++; // longer than that, and nobody was driving
    this.began = performance.now(), began();
    const from = performance.now(), here = new Set(drivers.map((d) => d.id)), { pages, calls } = this;
    for (const [id, p] of pages) if (!here.has(id)) this.left[p.by]?.push(id), pages.delete(id);
    for (const { id, x, z, here } of drivers) Object.assign(pages.get(id) ?? pages.set(id, { by: -1, anew: true, walkers: [], walked: 0 } as unknown as Page).get(id)!, { x, z, here });
    if (!this.cars.length && drivers.length) this.cut(drivers);
    this.nav.tell(now);
    this.beat++, (this.calls = []);
    const order = { now, beat: this.beat, thin: this.thin, borders: [...this.borders], drivers: drivers.map((d) => { const { walkers, walked } = pages.get(d.id)!; return { ...d, walkers, walked }; }), late: this.late, calls, tidy: this.beat % TIDY === 0 && this.cost > WORTH };
    const asked = this.crews.map((c, k) => c.ask('go', { ...order, come: this.come[k] })), before = performance.now() - from;
    spent('order', from);
    const done = await Promise.all(asked), then = performance.now();
    spent('threads', from + before);
    this.last = now;
    this.late = { clock: now / 1000, late: done.flatMap((d) => d.late) };
    this.nav.trams?.load(this.late);
    this.come = this.crews.map((_, k) => done.flatMap((d) => d.gone.flatMap(([to, c]) => (to === k ? [c] : []))));
    this.read();
    calls.forEach((c, k) => {
      if (c.what !== 'tail') return;
      const at = done.findIndex((d) => d.tails.includes(k));
      if (at < 0) this.say(c.id, { t: 'tail', n: c.n, gone: true });
      else this.calls.push({ what: 'elsewhere', id: c.id, at }); // whoever followed them until now does no more
    });
    for (const [id, m] of done.flatMap((d) => d.said) as [string, { car?: number }][]) this.say(id, m.car === undefined ? m : { ...m, car: this.seen.get(m.car)?.id });
    spent('read', then);
    this.balance(done, before, performance.now() - then);
    return true;
  }
  /** Where they all are, from the sheets of the quarters. */
  private read() {
    const { seen, beat, sheets, ids } = this, cars: Car[] = (this.cars = []), fresh: [Car, Float64Array, number][] = [];
    for (const sheet of sheets) sheet.read(beat, (a, o) => {
      let c = seen.get(a[o]);
      if (!c) seen.set(a[o], (c = { id: undefined, n: a[o], beat: 0, x: 0, z: 0, h: 0, v: 0, kind: a[o + 5], look: 0, deck: 0, brake: 0, blink: 0, honk: 0, len: LENS[a[o + 5]], hw: 0, struck: 0, turn: 0 } as unknown as Seen));
      (c.turn = beat), (c.way = wayOf(a, o)), look(c, a, o), cars.push(c);
      if (c.id === undefined) fresh.push([c, a, o]);
      else a[o + NUMBER] = c.id;
    });
    for (const [n, c] of seen) if (c.turn !== beat) seen.delete(n);
    ids.give(cars);
    for (const [c, a, o] of fresh) a[o + NUMBER] = c.id;
    this.shown = { beat, now: this.last };
  }
  /** Rather fewer cars than late ones, see `spare` in server/traffic.ts, and the borders a little towards whoever has more to do. */
  private balance(done: Done[], before: number, after: number) {
    const { work, borders, minute } = this, told = this.told, spent = Math.max(before + Math.max(...done.map((d) => d.spent)), before + after + told); // while we tell the pages of one step the quarters may be at the next
    // This thread, the quarters and this thread again work one after the other, and that has to fit into a beat. Until 29 December 2026 only the longer of `spent` counted: Athens made eight steps a second and kept all its cars
    const whole = before + Math.max(...done.map((d) => d.spent)) + after;
    this.told = 0;
    this.cost += (Math.max(spent, whole * ROOM) - this.cost) * 0.03;
    this.thin = thinner(this.thin, this.cost);
    minute.steps++, (minute.spent += spent), (minute.cars += this.cars.length), (minute.each += done.reduce((all, d) => all + d.spent, 0) / done.length), (minute.own += before + after + told);
    done.forEach((d, k) => ((work[k] += (d.spent - work[k]) * 0.03), took(`thread ${k}`, d.spent)));
    borders.forEach((z, k) => {
      const off = work[k + 1] - work[k];
      if (Math.abs(off) > EVEN * (work[k] + work[k + 1])) borders[k] = Math.min(borders[k + 1] ?? Infinity, Math.max(borders[k - 1] ?? -Infinity, z + MOVE * Math.sign(off)));
    });
  }
  /** The borders so that as many of these are in each quarter. */
  private cut(all: { z: number }[]) {
    const zs = all.map((a) => a.z).sort((a, b) => a - b), { length } = this.crews;
    this.borders = Array.from({ length: length - 1 }, (_, k) => zs[Math.floor(((k + 1) * zs.length) / length)] ?? 0);
  }

  /** Has the threads work out what each of these pages has not heard yet, see server/teller.ts, and gives it to `say` as it comes from one after the other. What is asked for has to get to the page: the next word follows from it. */
  async tell(ids: string[], say: (id: string, cars: Uint8Array) => void) {
    const from = performance.now(), { pages, left } = this, orders = left.map((gone) => ({ ...this.shown, pages: [] as Tell['pages'], gone }));
    const many = left.map(() => 0);
    for (const { by } of pages.values()) if (by >= 0) many[by]++;
    for (const id of ids) {
      const p = pages.get(id);
      if (!p) continue;
      if (p.by < 0) many[(p.by = many.indexOf(Math.min(...many)))]++;
      orders[p.by].pages.push([id, p.x, p.z, p.anew]), (p.anew = false);
    }
    this.left = left.map(() => []);
    const asked = this.crews.map((c, k) => (orders[k].pages.length || orders[k].gone.length ? c.ask('tell', orders[k]) : null));
    this.told += performance.now() - from, spent('asks', from);
    await Promise.all(asked.map((a, k) => a?.then(({ bytes, ends }) => {
      const from = performance.now();
      ends.forEach((end, i) => say(orders[k].pages[i][0], bytes.subarray(ends[i - 1] ?? 0, end)));
      this.told += performance.now() - from, spent('send', from);
    })));
  }
  trams(now: number): [number, number, number, number][] | undefined {
    return this.nav.trams?.tell(now / 1000);
  }
  forget(id: string) {
    const p = this.pages.get(id);
    if (p) p.anew = true;
  }
  blame(a: Step[], b: Step[]): Fault {
    return blame(this.nav, a, b);
  }
  street(x: number, z: number): string {
    return this.nav.called(x, z);
  }
  closed(x: number, z: number) {
    return closed(this.nav, x, z);
  }
  there(x: number, z: number) {
    return there(this.nav, x, z);
  }
  standing(x: number, z: number) {
    return standing(this.cars, x, z);
  }
  /** As in server/traffic.ts. */
  *streetsOf(): Iterable<[Car, number]> {
    if (!this.pages.size) return; // as in traffic.ts: nothing moves while nobody drives
    for (const c of this.cars as Seen[]) if (c.way !== undefined) yield [c, c.way]; // of those that the city before left behind only once they have driven here
  }
  get state() {
    return { cars: this.cars.length, thin: this.thin };
  }
  hit(id: string, car: number) {
    const p = this.pages.get(id), c = p?.here && this.cars.find((c) => c.id === car);
    if (c && touches(p, c)) this.calls.push({ what: 'hit', car: c.n });
  }
  walk(id: string, at: unknown) {
    const p = this.pages.get(id);
    if (p && Array.isArray(at)) (p.walked = this.last), (p.walkers = crossing(p, at));
  }
  tail(id: string, n: number, back: number) {
    this.calls.push({ what: 'tail', id, n, back });
  }
  dismiss(id: string) {
    this.calls.push({ what: 'dismiss', id });
  }
  /** As in server/traffic.ts, and how busy the busiest of the quarters was. each: what a step took a quarter on average, where `step` is the slowest of them, and own: what it took this thread itself. pace: milliseconds from the beginning of one step to the beginning of the next, which is 100 while everything is done in time and more when the threads and this one together take longer: then the cars move fewer than ten times a second for everybody, and `step` does not show it. Far apart, each and step: one quarter has more to do than the others, or all of them have their heavy moments in turn. */
  since(): ReturnType<Streets['since']> {
    const { steps, spent, cars, each, own, pace, paces } = this.minute, busy = Math.max(...this.crews.map((c) => c.busy()));
    this.minute = { steps: 0, spent: 0, cars: 0, each: 0, own: 0, pace: 0, paces: 0 };
    return steps ? { cars: Math.round(cars / steps), step: spent / steps, busy, each: each / steps, own: own / steps, ...(paces && { pace: pace / paces }) } : {};
  }

  /** The same as from one `Streets`: whoever goes on from here may have as many quarters as they like. */
  async save(): Promise<Saved> {
    await this.doing?.catch(() => {});
    const { last, beat, thin, late, borders } = this, on = this.come.flat() as (Car & { errand?: { id: string; n: number; said: string } })[], places = [...this.pages].map(([id, p]) => [id, strip(borders, p.z)] as const); // for the next step may begin while they answer
    const all = await Promise.all(this.crews.map((c) => c.ask('save', null))), pages = all.map((s) => new Map(s.pages.map((p) => [p.id, p])));
    const cars = [...all.flatMap((s) => s.cars), ...on].map((c) => ({ ...c, errand: null, id: this.seen.get(c.n)?.id }));
    return {
      last, next: this.ids.next, trams: late, flow: { born: Math.max(...all.map((s) => s.flow.born)), beat, thin }, cars,
      pages: places.flatMap(([id, at]) => {
        const of = pages.flatMap((m) => m.get(id) ?? []), home = pages[at].get(id), went = on.find((c) => c.errand?.id === id);
        return home ? [{ ...home, tail: went ? { n: went.errand!.n, said: went.errand!.said, c: { $car: went.n } } : (of.find((p) => p.tail)?.tail ?? null), trail: { ...home.trail, tails: of.flatMap((p) => p.trail.tails) }, round: { ...home.round, truck: of.find((p) => p.round.truck)?.round.truck ?? null } }] : [];
      }),
    } as Saved;
  }
  async empty() {
    await this.doing?.catch(() => {});
    (this.cars = []), this.seen.clear(), this.pages.clear(), (this.come = this.crews.map(() => [])), (this.late = { clock: -1e9, late: [] }), this.nav.trams?.load();
    await Promise.all(this.crews.map((c) => c.ask('empty', null)));
  }
  /** Goes on from there. False if hardly any car has found its street again. */
  async load(was: Saved) {
    await this.empty();
    this.nav.tell(was.last);
    this.cut(was.cars);
    (this.last = was.last), (this.beat = was.flow.beat), (this.thin = was.flow.thin);
    if (was.trams) this.late = was.trams;
    for (const c of was.cars) this.seen.set(c.n, { ...c, turn: 0 });
    this.cars = [...this.seen.values()];
    (this.ids.next = was.next), this.ids.only(was.cars);
    for (const p of was.pages) this.pages.set(p.id, { x: p.x, z: p.z, here: p.here, by: -1, anew: true, walkers: p.walkers ?? [], walked: p.walked ?? 0 });
    const some = await Promise.all(this.crews.map((c) => c.ask('take', { was, borders: this.borders })));
    return some.reduce((a, b) => a + b, 0) >= was.cars.length / 2;
  }
  /** For the tests: whoever has started threads has to end them. */
  end() {
    for (const c of this.crews) c.end();
  }
}

/**
 * What begins a step of the traffic at each beat. A step that was due while the one before was still at work begins as soon as
 * that one ends: left to the next beat, a step that took a little more than one beat cost two, and a city in its rush hour made
 * seven steps a second where it could make nine. The pages are told of the one that has ended before the next one begins: the
 * threads do that, and one thing after the other, so the pages would hear of it a whole step later.
 */
export function steps(tick: (now: number) => Promise<boolean> | void, then: () => void, clock: () => number = Date.now) {
  let busy = false, due = false;
  const begin = (now: number) => {
    due = false;
    const done = tick(now);
    if (!done) return then();
    busy = true;
    void done.finally(() => (busy = false)).then((yes) => {
      if (yes) then();
      if (due) begin(clock());
    });
  };
  return (now: number) => void (busy ? (due = true) : begin(now));
}

/** What happens every so many milliseconds. Unlike with setInterval, a beat that comes late because this thread was at work does not move those after it: Athens had nine in a second where ten were meant. Beats that are missed altogether do not come later. */
export function beats(every: number, on: () => void, clock: () => number = () => performance.now()) {
  let next = clock() + every;
  const wait = () => setTimeout(() => {
    next = Math.max(next + every, clock());
    wait();
    on();
  }, Math.max(0, next - clock()));
  wait();
}
