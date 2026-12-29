// The other cars, one and the same for everybody. They drive as in src/game/flow.js, and every driver is told about those nearby.
import { existsSync, readFileSync } from 'node:fs';
import { CITY } from '#here';
import { blame } from '../src/game/blame.js';
import { hourAt, skyAt } from '../src/game/clock.js';
import { apart, toBits } from '../src/game/decks.js';
import { Round, Rubbish, Trail } from '../src/game/errands.js';
import { BOTH, Flow, USUAL } from '../src/game/flow.js';
import { Nav } from '../src/game/nav.js';
import { both, SHEETS } from '../src/game/sheets.js';
import { Squares } from '../src/game/squares.js';
import type { Fault, Step } from './city';
import { names, unload } from './handover';
import type { Thing } from './reports';
import { Sets } from '../src/game/rubbish.js';
import { Walls } from '../src/game/walls.js';
import { DECK, LIT, pack, REACH } from '../src/game/wire.js';

/** Somebody at the wheel, or about to be. here: their cab stands in the street, and is in the way. horn: they are honking. */
export type Driver = { id: string; x: number; z: number; h: number; v: number; gaze?: number; here: boolean; horn?: boolean; deck?: number };
export type Car = { id: number; n: number; beat: number; deck?: number; kind: number; look: number; len: number; hw: number; x: number; z: number; h: number; v: number; brake: number; blink: number; struck: number; honk?: number; tail?: boolean; gone?: boolean; hops?: number; away?: boolean };
type Told = { id: number; x: number; z: number; h: number; v: number; lit: number; turn: number };
type Walker = { x: number; z: number; h: number; v: number; on: true };
/** A page, as far as it is only told where the cars are. */
export type Ear = { x: number; z: number; told: Map<number, Told> | null; turn: number; beat?: number };
export type Page = Driver & Ear & { fresh: boolean; begun: boolean; has: number; trail: Trail; round: Round; tail: { n: number; c: Car; said: string } | null; walkers: Walker[]; walked: number };

const JUMP = 150; // metres at once: somewhere else altogether
const CLOSE = 140; // metres: every piece of news about these cars, and every fourth about the rest
const LATER = 3, EDGE = 25; // beats until a far one is looked at again, and metres that a car and a cab come apart in one beat at the most, with some to spare
const WIDE = 3, SQUARE = (REACH + 10) / WIDE; // squares on either side that anybody hears of, and the size of one in metres
const TOUCH = 12; // metres: nobody runs into a car whose end is further away
const CROSSING = 700; // milliseconds that we believe in somebody on a zebra without hearing of them again
const HONK = 300; // milliseconds that a horn is passed on
// Milliseconds that a tick may take on average, with everything that is told about it. Above that there are fewer cars for everybody, and below the second number slowly more again.
// Above OVER it is late at most of its steps, as when others on the same host want the processors all at once: then three times as quickly.
const OVER = 92, FULL = 78, EASY = 72, FEWEST = 0.45;
const HOUR = +(process.env.CITY_HOUR || 0); // for a trial: two of them can only be compared if both have the traffic of the same hour
/** How full the streets may be from now on, if a tick has cost so much on average. */
export const thinner = (thin: number, cost: number) => (process.env.CITY_FULL ? 1 : cost > FULL ? Math.max(FEWEST, thin - (cost > OVER ? 0.003 : 0.001)) : cost < EASY ? Math.min(1, thin + 0.001) : thin);
const SEEN = { check: 45, closed: 32 }, AROUND = 40; // metres from which one sees that the police stop people, or that a street is closed, and within which other cars are the same queue
const RUSH = 60; // tries at once to put a car around somebody who has just got here, four ticks long: more would keep the others waiting

export function streets() {
  const read = (f: string, of: string) => JSON.parse(readFileSync(new URL(`../public/${CITY.files}${of}/${f}.json`, import.meta.url), 'utf8'));
  // the whole of it: somebody is always somewhere
  const { graph, places, stops } = both(...SHEETS.map((of) => ({ graph: read('graph', of), places: read('places', of), stops: read('stops', of) })) as Parameters<typeof both>);
  const [walls, bins] = ['walls', 'rounds'].map((f) => new URL(`../public/${CITY.files}pieces/${f}.bin`, import.meta.url)); // cut when the site is built
  return Object.assign(new Nav().read(graph, places).serve(stops), existsSync(walls) && { walls: new Walls(readFileSync(walls)) }, existsSync(bins) && { bins: new Sets(new Int32Array(new Uint8Array(readFileSync(bins)).buffer)) });
}

/** The numbers that the pages know the cars by. */
export class Numbers {
  next = 0;
  private used = new Set<number>();
  /** These are the cars, whatever was before. */
  only(cars: Car[]) {
    this.used = new Set(cars.map((c) => c.id));
  }
  /** Numbers for whoever is new, and back from whoever has left. */
  give(cars: Car[]) {
    if (this.used.size > 2 * cars.length + 99) this.only(cars), this.used.delete(undefined as never);
    for (const c of cars) if (c.id === undefined) {
      while (this.used.has(this.next)) this.next = (this.next + 1) & 65535;
      this.used.add((c.id = this.next));
      this.next = (this.next + 1) & 65535; // the one just given back is the last to be given again
    }
  }
}

/** Tells every page about the cars around it. */
export class Telling {
  private squares = [0, 1, 2, 3].map(() => new Squares(SQUARE)); // which cars are where, for this beat: those whose turn it is at the same beat together
  private sorted = { beat: -1, cars: -1 };
  private list: Car[] = [];

  /** The cars that a page there may hear of at this beat: all in its square and the eight around it, and of those further away the ones whose turn it is, see `frame`. whole: all of them.
      With a hundred pages in the middle of the city, even looking at where a car is, for every page ten times a second, was most of what this thread did (29 Dec 2026). */
  private near(cars: Car[], beat: number, x: number, z: number, whole: boolean): Car[] {
    const { squares, sorted, list } = this;
    if (sorted.beat !== beat || sorted.cars !== cars.length) {
      Object.assign(sorted, { beat, cars: cars.length });
      for (const q of squares) q.clear();
      for (const c of cars) squares[c.n & 3].put(c);
    }
    const i = Math.floor(x / SQUARE), j = Math.floor(z / SQUARE), due = (4 - (beat & 3)) & 3;
    list.length = 0;
    for (let a = i - WIDE; a <= i + WIDE; a++) for (let b = j - WIDE; b <= j + WIDE; b++) {
      const close = whole || (Math.abs(a - i) < 2 && Math.abs(b - j) < 2); // beyond these every car is further away than CLOSE
      for (let k = 0; k < 4; k++) {
        if (!close && k !== due) continue;
        const there = squares[k].get(a, b);
        if (there) for (const c of there) list.push(c);
      }
    }
    return list;
  }
  /** What this page has not heard yet. beat: of the flow, now: when the cars were where they are. */
  frame(p: Ear, cars: Car[], beat: number, now: number): Uint8Array {
    const all = !p.told, told = (p.told ??= new Map()), turn = ++p.turn, whole = all || p.beat !== beat - 1; // whole: it has missed a beat, and with it the turn of some
    p.beat = beat;
    const gone: number[] = [], fresh: Car[] = [], moved: Told[] = [];
    for (const c of this.near(cars, beat, p.x, p.z, whole)) {
      const d = Math.max(Math.abs(c.x - p.x), Math.abs(c.z - p.z));
      if (d > REACH + 5) continue;
      // The flow moves the far ones at every second beat, or at every one: a page hears of each at every fourth, and until then we do not even look it up. With many pages in the
      // middle of the city most of the cars are far from most of them, and looking them all up for every page ten times a second was most of what this thread did (29 Dec 2026)
      const far = d > CLOSE, due = !((beat + c.n) & 3);
      if (far && !due && !whole) continue;
      const was = told.get(c.id);
      if (!was && d > REACH) continue; // until 29 Dec 2026 ten metres further in, and at once: now it may be three beats until its turn, in which it comes no nearer than that
      if (was) was.turn = far ? turn + LATER : turn;
      else fresh.push(c);
      if (was && far && c.v && !due) continue;
      const lit = (c.brake && LIT.brake) | (c.blink === BOTH ? LIT.left | LIT.right : c.blink < 0 ? LIT.left : c.blink > 0 ? LIT.right : 0) | (c.honk && now - c.honk < HONK ? LIT.horn : 0) | (c.deck ? toBits(c.deck) << DECK : 0);
      if (was && was.x === c.x && was.z === c.z && was.v === c.v && was.lit === lit) continue; // still standing there
      if (!was) {
        const news = { id: c.id, x: c.x, z: c.z, h: c.h, v: c.v, lit, turn: far ? turn + LATER : turn };
        told.set(c.id, news), moved.push(news);
        continue;
      }
      // written over what was there: a new one for every car and page ten times a second is a lot to throw away
      (was.x = c.x), (was.z = c.z), (was.h = c.h), (was.v = c.v), (was.lit = lit);
      moved.push(was);
    }
    // Gone is who was not seen when it was their turn. One that was close a moment ago and is far now waits for its beat like the others
    for (const c of told.values()) if (c.turn < turn && !(turn - c.turn <= LATER && Math.max(Math.abs(c.x - p.x), Math.abs(c.z - p.z)) > CLOSE - EDGE)) told.delete(c.id), gone.push(c.id);
    return pack(now, p.x, p.z, gone, fresh, moved, all);
  }
}

/** Is the main road at this place closed (src/game/shut.js), or will it be before somebody has got going there? */
export const closed = (nav: Nav, x: number, z: number) => {
  const hit = nav.nearest(x, z, 60, (e: { main: boolean; name: number }) => e.main && e.name);
  return !!hit && nav.shut.off(hit.e, 120);
};
/** The alcohol checks and the closed streets that one sees from a place: see reports.ts. */
export const there = (nav: Nav, x: number, z: number): Thing[] => [
  ...[...nav.checks.lines.values()].filter((c) => Math.hypot(c.x - x, c.z - z) < SEEN.check).map((c) => ({ id: `check ${c.id}`, what: 'check' as const, x: Math.round(c.x), z: Math.round(c.z), until: c.to })),
  ...nav.shut.on.filter((o) => Math.hypot(o.mid.x - x, o.mid.z - z) < o.len / 2 + SEEN.closed && nav.nearest(x, z, SEEN.closed, (e: object) => o.edges.has(e))).map((o) => ({ id: `closed ${o.id}`, what: 'closed' as const, x: Math.round(o.mid.x), z: Math.round(o.mid.z), until: o.open })),
];
/** How many of these cars stand still around a place. */
export const standing = (cars: Car[], x: number, z: number) => cars.reduce((n, c) => n + +(c.v < 1 && Math.abs(c.x - x) < AROUND && Math.abs(c.z - z) < AROUND), 0);
/** Those of them, as a page tells it, who are crossing the road there. */
export const crossing = (p: { x: number; z: number }, at: unknown[]): Walker[] => at.slice(0, 8).filter((w): w is number[] => Array.isArray(w) && w.length === 4 && w.every(Number.isFinite) && Math.hypot(w[0] - p.x, w[1] - p.z) < 90).map(([x, z, h, v]) => ({ x, z, h, v, on: true }));
/** Is this car close enough for somebody to have run into it? */
export const touches = (p: { x: number; z: number }, c: Car) => Math.hypot(c.x - p.x, c.z - p.z) < TOUCH + c.len / 2;

export class Streets {
  readonly flow: Flow;
  pages = new Map<string, Page>();
  protected last = 0;
  private beat = 0;
  private rubbish: Rubbish;
  protected ids = new Numbers();
  private telling = new Telling();
  private spent = 0;
  private cost = 0;
  private minute = { steps: 0, spent: 0, cars: 0 };
  /** say: for the few things that do not go with the rest. */
  constructor(protected nav: Nav, protected say: (id: string, m: object) => void = () => {}) {
    this.flow = new Flow(nav, USUAL);
    this.flow.thrift = true;
    this.rubbish = new Rubbish(this.flow);
    this.flow.rush = RUSH;
    this.flow.onHonk = (c: Car) => (c.honk = this.last);
  }

  /** Whose fault it is that two cabs have run into each other. */
  blame(a: Step[], b: Step[]): Fault {
    return blame(this.nav, a, b);
  }
  /** The street that a cab is in, for /admin. */
  street(x: number, z: number): string {
    return this.nav.called(x, z);
  }
  /** One step of the whole traffic, ten times a second. */
  tick(now: number, drivers: Driver[]): void | Promise<boolean> {
    const from = performance.now(), { flow } = this, dt = Math.min(0.25, (now - this.last) / 1000), hour = HOUR || hourAt(now), seen = new Set(drivers.map((d) => d.id));
    this.last = now;
    this.beat++;
    this.spare();
    for (const id of this.pages.keys()) if (!seen.has(id)) this.pages.delete(id);
    for (const d of drivers) {
      let p = this.pages.get(d.id);
      const pressed = d.horn && p && !p.horn; // however long it is held down, that is one honk
      if (!p) this.pages.set(d.id, (p = { ...d, fresh: true, begun: false, has: 0, told: null, turn: 0, trail: new Trail(flow), round: new Round(flow), tail: null, walkers: [], walked: 0 }));
      else if (Math.hypot(d.x - p.x, d.z - p.z) > JUMP) p.fresh = true;
      Object.assign(p, d);
      if (this.nav.decks) (p.deck = p.fresh ? undefined : p.deck), this.nav.decks.follow(p);
      if (d.here && !p.begun) (p.begun = true), this.clear(p);
      if (pressed) flow.honk(p);
    }
    const all = [...this.pages.values()];
    this.nav.tell(now);
    flow.time = now / 1000;
    flow.cabs = all.filter((p) => p.here);
    flow.people = { walkers: all.flatMap((p) => (now - p.walked < CROSSING ? p.walkers : [])) };
    flow.fill(all, hour);
    if (all.length) flow.step(dt, all, skyAt(now).rain);
    for (const p of all) {
      if (this.beat % 3 === 0) p.trail.update(p), this.report(p);
      if (flow.home(p)) p.round.update(dt, p, hour, all);
    }
    this.rubbish.update(hour, all);
    this.number(flow.cars as Car[]);
    this.spent += performance.now() - from;
  }
  /** The whole traffic, for the city that goes on from here. Lights follow from the time alone, trams as well unless they are late, and the streets around a cab (Flow.survey) are quickly found again. */
  save() {
    const { flow, last } = this;
    return { last, next: this.ids.next, trams: this.nav.trams?.save(), flow: { born: flow.born, beat: flow.beat, thin: flow.thin }, cars: flow.cars.map(names), pages: [...this.pages.values()].map((p) => names({ ...p, told: null, streets: null, trail: { taken: p.trail.taken, tails: [...p.trail.tails] }, round: { wait: p.round.wait, truck: p.round.truck ?? null } })) };
  }
  empty() {
    this.flow.clear(), this.flow.boxes.clear(), this.pages.clear(), this.nav.trams?.load();
  }
  /** What the pages call them. */
  protected number(cars: Car[]) {
    this.ids.give(cars);
  }
  /** Goes on from there. False if hardly any car has found its street again: then everybody gets new ones. */
  load(was: ReturnType<Streets['save']>) {
    const { flow } = this;
    this.empty();
    this.nav.tell(was.last), flow.detour(); // which streets are closed, before anybody plans a way
    this.pages = new Map(was.pages.map((p) => [p.id, { ...p, told: null, streets: null, trail: new Trail(flow), round: new Round(flow, p.round.wait) }]));
    const find = unload(flow, was.cars, this.pages), some = flow.cars.length >= was.cars.length / 2;
    for (const p of was.pages) {
      const { trail, round } = Object.assign(this.pages.get(p.id)!, { tail: p.tail && { ...p.tail, c: find(p.tail.c) || { id: 0, gone: true } } }, some ? {} : { fresh: true });
      trail.taken = find(p.trail.taken).filter((t: { e: unknown }) => t.e), trail.tails = new Set(find(p.trail.tails).filter(Boolean)), (round.truck = find(p.round.truck));
    }
    Object.assign(flow, was.flow);
    this.nav.trams?.load(was.trams); // a city from before they could be late says nothing about them
    this.last = was.last, this.ids.next = was.next, this.ids.only(flow.cars as Car[]), (this.telling = new Telling());
    return some;
  }
  /** Rather fewer cars than late ones: the more there is to do, the thinner the traffic, a little at a time. */
  protected spare() {
    const { flow } = this;
    this.cost += (this.spent - this.cost) * 0.03;
    this.minute.steps++, (this.minute.spent += this.spent), (this.minute.cars += flow.cars.length);
    this.spent = 0;
    flow.thin = thinner(flow.thin, this.cost);
  }

  /** How many cars there were since it was last asked, and how many milliseconds a step took with everything that was told about it, both on average. */
  since(): { cars?: number; step?: number; busy?: number; each?: number; own?: number; pace?: number } {
    const { steps, spent, cars } = this.minute;
    this.minute = { steps: 0, spent: 0, cars: 0 };
    return steps ? { cars: Math.round(cars / steps), step: spent / steps } : {};
  }

  /** A cab has just come into the street: whoever drove through that spot until now is not there. */
  private clear(driver: Driver) {
    const { x, z, h } = driver, c = Math.cos(h), s = Math.sin(h);
    for (const o of [...(this.flow.cars as Car[])]) if (!apart(driver, o) && Math.abs((o.x - x) * c + (o.z - z) * s) < 2.7 + o.len / 2 && Math.abs((o.z - z) * c - (o.x - x) * s) < 0.9 + o.hw) this.flow.remove(o);
  }

  /** What this page has not heard yet, or null. */
  frame(id: string): Uint8Array | null {
    const p = this.pages.get(id), from = performance.now();
    if (!p) return null;
    const said = this.telling.frame(p, this.flow.cars as Car[], this.flow.beat, this.last);
    this.spent += performance.now() - from;
    return said;
  }
  /** The trams that had to brake for somebody and are late, for every page: where the others are they know by themselves. */
  trams(now: number): [number, number, number, number][] | undefined {
    return this.nav.trams?.tell(now / 1000);
  }
  /** Another connection: it knows nothing yet. */
  forget(id: string) {
    const p = this.pages.get(id);
    if (p) p.told = null;
  }

  closed(x: number, z: number) {
    return closed(this.nav, x, z);
  }
  there(x: number, z: number) {
    return there(this.nav, x, z);
  }
  standing(x: number, z: number) {
    return standing(this.flow.cars as Car[], x, z);
  }
  /** How many cars there are, and how full the streets are. */
  get state() {
    return { cars: this.flow.cars.length, thin: this.flow.thin };
  }
  private find(id: number) {
    return (this.flow.cars as Car[]).find((c) => c.id === id);
  }
  /** Somebody has run into a car, on their own page. It stands still for everybody. */
  hit(id: string, car: number) {
    const p = this.pages.get(id), c = p?.here && this.find(car);
    if (c && touches(p, c)) c.struck = 2.5;
  }

  /** Who is crossing the road on this page. Nobody else sees them, but a car that stops at a zebra surprises nobody. */
  walk(id: string, at: unknown) {
    const p = this.pages.get(id);
    if (!p || !Array.isArray(at)) return;
    (p.walked = this.last), (p.walkers = crossing(p, at));
  }

  // ---- the black saloon: a story of one passenger, but everybody sees it
  /** n: the page's own number for this request. */
  tail(id: string, n: number, back: number) {
    if (!this.follows(id, n, back)) this.say(id, { t: 'tail', n, gone: true });
  }
  /** False: there is no place for it behind this cab. */
  protected follows(id: string, n: number, back: number) {
    const p = this.pages.get(id), c = p?.here ? (p.trail.tail(p, Math.min(120, Math.max(40, back))) as Car | null) : null;
    if (!p || !c) return false;
    if (p.tail) this.dismiss(id);
    p.tail = { n, c, said: '' };
    return true;
  }
  /** It has an errand elsewhere. */
  dismiss(id: string) {
    const t = this.pages.get(id)?.tail;
    if (t) t.c.tail = false;
  }
  private report(p: Page) {
    if (!p.tail) return;
    const { n, c } = p.tail, m = { t: 'tail', n, car: c.id, hops: c.hops || 0, away: !!c.away, gone: !!c.gone }, said = JSON.stringify(m);
    if (c.id !== undefined && said !== p.tail.said) (p.tail.said = said), this.say(p.id, m);
    if (c.gone) p.tail = null;
  }
}
