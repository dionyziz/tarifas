// The traffic of a city that several threads drive, each its own quarter (server/quarter.ts), so that a machine with more processors has room for more drivers.
// To everybody else it is the same as `Streets` in server/traffic.ts, which drives it all in one thread and is what runs where there are only two processors.
// Here are the pages, what they are told, and the borders between the quarters: those move, slowly, from whoever has more to do towards whoever has less.
import { availableParallelism } from 'node:os';
import { performance } from 'node:perf_hooks';
import { Worker } from 'node:worker_threads';
import { LENS } from '../src/game/flow.js';
import type { Nav } from '../src/game/nav.js';
import { answers, type Asks, type Call, type Done, look, type Order, Quarter, type Saved, Sheet, strip, aims } from './quarter';
import { type Car, closed, crossing, type Driver, type Ear, Numbers, standing, type Streets, Telling, there, thinner, touches } from './traffic';

const MOVE = 3, EVEN = 0.06; // metres that a border moves in one step, and how much of their work together may be the difference between two neighbours
type Page = Ear & { here: boolean; walkers: ReturnType<typeof crossing>; walked: number };
type Seen = Car & { turn: number };
/** Somebody who looks after a quarter. busy: what share of the time they have worked since that was last asked. */
export type Crew = { ask<W extends keyof Asks>(what: W, arg: Asks[W][0]): Promise<Asks[W][1]>; busy(): number; end(): void };

/** How many quarters this machine is good for: two processors are for the pages, the web and the database. CITY_QUARTERS says it for a trial. */
export const quarters = (processors = availableParallelism()) => +(process.env.CITY_QUARTERS || 0) || Math.max(1, Math.min(4, processors - 2));

/** A thread for each. */
export async function threads(many: number) {
  const memory = Array.from({ length: many }, () => new SharedArrayBuffer(Sheet.bytes));
  const crews = memory.map((_, at): Crew & { ready: Promise<unknown> } => {
    const worker = new Worker(new URL('./quarter.thread.ts', import.meta.url), { workerData: { at, memory } }), waiting: { ok: (v: never) => void; no: (e: Error) => void }[] = [];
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
  private telling = new Telling();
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
  private minute = { steps: 0, spent: 0, cars: 0 };
  constructor(private nav: Nav, private crews: Crew[], private sheets: Sheet[], private say: (id: string, m: object) => void = () => {}) {
    (this.come = crews.map(() => [])), (this.work = crews.map(() => 0));
  }

  /** One step of the whole traffic. False if the one before is not done yet: then there is none this time, and the next one is longer. */
  tick(now: number, drivers: Driver[]): Promise<boolean> {
    return this.doing ? Promise.resolve(false) : (this.doing = this.step(now, drivers).finally(() => (this.doing = null)));
  }
  private async step(now: number, drivers: Driver[]) {
    const from = performance.now(), here = new Set(drivers.map((d) => d.id)), { pages, calls } = this;
    for (const id of pages.keys()) if (!here.has(id)) pages.delete(id);
    for (const { id, x, z, here } of drivers) Object.assign(pages.get(id) ?? pages.set(id, { told: null, turn: 0, walkers: [], walked: 0 } as unknown as Page).get(id)!, { x, z, here });
    if (!this.cars.length && drivers.length) this.cut(drivers);
    this.nav.tell(now);
    this.beat++, (this.calls = []);
    const order = { now, beat: this.beat, thin: this.thin, borders: [...this.borders], drivers: drivers.map((d) => { const { walkers, walked } = pages.get(d.id)!; return { ...d, walkers, walked }; }), late: this.late, calls };
    const before = performance.now() - from, done = await Promise.all(this.crews.map((c, k) => c.ask('go', { ...order, come: this.come[k] }))), then = performance.now();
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
    this.balance(done, before, performance.now() - then);
    return true;
  }
  /** Where they all are, from the sheets of the quarters. */
  private read() {
    const { seen, beat, sheets, ids } = this, cars: Car[] = (this.cars = []);
    for (const sheet of sheets) sheet.read(beat, (a, o) => {
      let c = seen.get(a[o]);
      if (!c) seen.set(a[o], (c = { id: undefined, n: a[o], beat: 0, x: 0, z: 0, h: 0, v: 0, kind: a[o + 5], look: 0, deck: 0, brake: 0, blink: 0, honk: 0, len: LENS[a[o + 5]], hw: 0, struck: 0, turn: 0 } as unknown as Seen));
      (c.turn = beat), look(c, a, o), cars.push(c);
    });
    for (const [n, c] of seen) if (c.turn !== beat) seen.delete(n);
    ids.give(cars);
  }
  /** Rather fewer cars than late ones, see `spare` in server/traffic.ts, and the borders a little towards whoever has more to do. */
  private balance(done: Done[], before: number, after: number) {
    const { work, borders, minute } = this, spent = Math.max(before + Math.max(...done.map((d) => d.spent)), before + after + this.told); // while we tell the pages of one step the quarters may be at the next
    this.told = 0;
    this.cost += (spent - this.cost) * 0.03;
    this.thin = thinner(this.thin, this.cost);
    minute.steps++, (minute.spent += spent), (minute.cars += this.cars.length);
    done.forEach((d, k) => (work[k] += (d.spent - work[k]) * 0.03));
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

  /** What this page has not heard yet, or null. */
  frame(id: string): Uint8Array | null {
    const p = this.pages.get(id), from = performance.now();
    if (!p) return null;
    const said = this.telling.frame(p, this.cars, this.beat, this.last);
    this.told += performance.now() - from;
    return said;
  }
  trams(now: number): [number, number, number, number][] | undefined {
    return this.nav.trams?.tell(now / 1000);
  }
  forget(id: string) {
    const p = this.pages.get(id);
    if (p) p.told = null;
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
  /** As in server/traffic.ts, and how busy the busiest of the quarters was. */
  since(): ReturnType<Streets['since']> {
    const { steps, spent, cars } = this.minute, busy = Math.max(...this.crews.map((c) => c.busy()));
    this.minute = { steps: 0, spent: 0, cars: 0 };
    return steps ? { cars: Math.round(cars / steps), step: spent / steps, busy } : {};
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
    (this.last = was.last), (this.beat = was.flow.beat), (this.thin = was.flow.thin), (this.telling = new Telling());
    if (was.trams) this.late = was.trams;
    for (const c of was.cars) this.seen.set(c.n, { ...c, turn: 0 });
    this.cars = [...this.seen.values()];
    (this.ids.next = was.next), this.ids.only(was.cars);
    for (const p of was.pages) this.pages.set(p.id, { x: p.x, z: p.z, here: p.here, told: null, turn: 0, walkers: p.walkers ?? [], walked: p.walked ?? 0 });
    const some = await Promise.all(this.crews.map((c) => c.ask('take', { was, borders: this.borders })));
    return some.reduce((a, b) => a + b, 0) >= was.cars.length / 2;
  }
  /** For the tests: whoever has started threads has to end them. */
  end() {
    for (const c of this.crews) c.end();
  }
}
