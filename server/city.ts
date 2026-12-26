// The city: who holds a licence, who waits for one, and where the cabs are. All in memory, and with no sockets or clocks of its own, so that
// a test can run a whole evening in a moment. server/index.ts connects it to the world.
import { type Driver, EDGE, type Handover, type Place, type Trip } from '../lib/city';
import { DEFAULTS, FREE, LAST, type Settings } from '../lib/settings';
import type { Kind, Spoken } from '../lib/moderate';
import type { News } from '../lib/updates';
import { type Eta, etas } from './eta';
import { type Around, type Mark, Reports, type What } from './reports';
import { type Spawn, spawn } from './spawns';
import type { Driver as AtWheel } from './traffic';
import { isFine } from '../src/game/adpcm.js';
import { BASE } from '../src/game/wire.js';

const S = 1000;
export const T = {
  offer: 45 * S, // to take a licence, once somebody else is waiting
  patience: 300 * S, // the same while nobody is
  lost: 60 * S, // a licence is kept this long after the connection drops
  nap: 600 * S, // and a place in the queue this long: a phone that sleeps hangs up. After a minute the others do not count it any more
  blink: 10 * S, // an offer to somebody who is gone, when somebody else wants it
  tunnel: 600 * S, // the same for somebody who has paid ...
  till: 600 * S, // ... and for somebody who is about to
  ended: 15 * S, // after their pass is over they hear of it from us. Whoever is talking at that moment has heard it sooner, from the passenger who falls silent
  sale: 31 * 60 * S, // room for whoever has gone to pay is kept for as long as Stripe takes the money (lib/pay.ts)
  idle: 180 * S, warning: 30 * S,
  guess: 15 * S, soon: 3 * S, // how often the ETA is worked out for everybody, and how soon again for those who are new
  grace: 20 * S, // after a restart only those come in who were in before, for this long
  pause: 4 * S, // after a handover nothing is handed out for this long: everybody is on their way here, and whoever is quickest must not get what belongs to the first in line
  blip: 3 * S, // a cab whose line has just been cut stays in the street for this long, and so does the traffic around it
  speech: 15 * S, // on the radio, at a time
  base: 60 * S, // the same for an admin
  hush: 1.5 * S, // no sound for this long: they have let go
  uneven: 1.2 * S, // nobody waits longer than this for their first word (MOST in src/game/adpcm.js)
  breath: 2 * S, // before the same one may speak again
  quiet: 600 * S, // off the air, when ENOUGH others do not want to hear somebody
  ticket: 180 * S, // how old a ticket may be. A new one goes out every minute
  still: 3 * S, // a cab that has not moved the wheel or sent a word for this long is a ghost to the others
};
/** What a cab says about itself besides where it is: bits of the last number. */
export const FLAG = { ride: 1, brake: 2, left: 4, right: 8, horn: 16, fine: 64, idle: 128 };
const FASTEST = 70; // metres a second
const LATE = 1 * S; // no place is older than this when it gets here, whatever the page says
const ENOUGH = 10; // people who have muted somebody. Three until 25 Dec 2026: many of them had pressed it by accident
const most = (id: string) => (id === BASE ? T.base : T.speech) / 100 + 10; // pieces of what somebody says at a time: a tenth of a second each, and a few that were waiting for the line
const JUMPS = 9; // times in a row that we do not believe it
const NAME = 120; // letters of where somebody wants to go
const NEARBY = 800; // metres: the cabs that a page hears of ten times a second. It draws them from 650 on (NEAR in src/actors/others.js), and by then has to know where they are going
const BESIDE = 9, BUMPS = 300, HARDEST = 30; // one cab hits another: metres between them at most, milliseconds between two blows, metres a second

/** x, z, heading, speed, flags */
export type Spot = [x: number, z: number, h: number, v: number, flags: number];
/** One of the cabs everybody hears about: whose it is, where, and how many milliseconds ago that was. */
export type Cab = [licence: number, ...Spot, age: number];
/** What one city hands to the next. */
export type Saved = ReturnType<City['save']>;
/** Who speaks on the radio: a cab, or an admin. */
type Voice = number | typeof BASE;
export type Out = 'idle' | 'late' | 'elsewhere' | 'admin' | 'refund' | 'near'; // near: somebody new, from the address of somebody who is kept out
export type ToPlayer =
  | { t: 'wait'; place: number; of: number; soon?: true; eta?: Eta; pass?: true } // soon: the city was just restarted and does not know yet how many are free. pass: waiting does not help, for now only whoever has a pass drives here
  | { t: 'offer'; licence: number; secs: number | null; spawn: Spawn; until?: number } // null: nobody is waiting, take your time. spawn: so that the page can load the place meanwhile. until: when what they have paid for ends
  | { t: 'seat'; licence: number }
  | { t: 'back'; licence: number; at: Spot | null } // in the cab you had, where we last saw it, if we did
  | { t: 'warn'; secs: number | null } // null: never mind
  | { t: 'out'; why: Out; until?: number } // until: an admin keeps them out until then
  | { t: 'ticket'; ticket: string }
  | { t: 'set'; licences: number; radio?: number; ears?: number; thanks?: true; marks?: Mark[] | null; told?: { what: What; ears: number } } // since when. While the radio is off, not even its name goes out. ears: how many others would hear you on it, only to those who drive, and only when it has changed. marks: what colleagues have told of (reports.ts), null while that brings nothing. told: you were the first to tell of it, and so many heard you
  | { t: 'new'; list: (Omit<News, 'at'> & { ago: number })[] } // what is new in the game, the last one first. ago: milliseconds since it went out, because no two clocks agree
  | { t: 'bump'; licence: number; way: [number, number]; force: number } // that cab has run into yours: which way you are pushed, and how fast it came, in metres a second
  | { t: 'air'; licence: Voice | null; late?: number; fine?: boolean } // who speaks on it, or nobody any more. late: the longest pause between two pieces of what they have just said, in milliseconds. A piece is 100 long. When they begin: of what they have said lately, so that whoever hears them waits a little longer for the first word and has no holes later. fine: whoever speaks sends a finer copy as well, which nobody hears (src/game/adpcm.js)
  | { t: 'busy' } // somebody else does
  | { t: 'mine'; ears: number; fine?: true } // to an admin who has asked for it: speak, so many hear you. fine: as above
  | { t: 'said'; licence: Voice; now: number } // only to who watches from /admin: what this one has just said is in the transcript, if there was a word in it
  | { t: 'quiet'; secs: number; mutes?: true; kind?: Kind; next?: number }; // off the air for so long. mutes: ENOUGH others have muted you. kind: for what they have just said, and the next time it is so many seconds. Neither: an admin, or they press the key again

/** What somebody has paid for: until when they are in at once and never out, and which payment it was, or the one that stands for all of them (lib/hours.ts). fine: until when their cab is a finer one. at: when the books said so, or 0. */
export type Bought = { until: number; which: string; fine?: number; at?: number };
/** What the books say of somebody who came in with a pass. was: what we had for them when we asked. now: what they have, or if there is nothing left, what has become of that pass: it is good in another browser, its money went back, or it is over. */
export type Word = { was: Bought; now: Bought | 'elsewhere' | 'refund' | 'over' };

type Person = {
  id: string; state: 'wait' | 'offer' | 'drive';
  radio: boolean; muted: Set<string>; spoke: number; late: number; // whether they want to hear it, whom not, when they last finished speaking, and how uneven that came in: the longest pause lately, in milliseconds
  ears: number; // how many others would hear them, as we last said, or -1
  marks: string; // what colleagues have told of, as we last said, or '' for nothing at all
  eta?: Eta | null; hope: { at: number; place: number; eta: Eta } | null; // hope: the first thing they were told
  since: number; // in the queue
  paid: Bought | null;
  licence: number;
  spawn: Spawn | null; // where the shift will start
  offered: number; hurry: number; // when the offer was made, and since when somebody else wants it
  started: number; touched: number; warned: number;
  lost: number; // when the connection dropped, or 0
  paying: boolean; // has gone to pay
  busy: number; // since when they have been at the till on our own page, or 0. They are on the line meanwhile, and would not see that their turn has come
  at: Spot | null; atTime: number; jumps: number; bumped: number; gaze?: number; // gaze: where they have turned to look
  trip: Trip | null; // of whoever is in the back
  told: string; of: number; ticketAt: number; // of: how long the queue was when we last said so
};
type Io = Partial<Pick<Around, 'there' | 'standing'>> & {
  now(): number;
  send(id: string, m: ToPlayer): void;
  /** Hangs up, after everything that was sent has gone. */
  close(id: string): void;
  seal(what: string, id: string): string;
  open(ticket: string, id: string): string | null;
  chance?(): number;
  closed?(x: number, z: number): boolean; // is there a market or a march in the street at this place, or about to be? Then no shift starts there
  street?(x: number, z: number): string; // what the street at this place is called
  sound?(ids: string[], what: Uint8Array): void; // from the radio, to these
  outside?(what: ToPlayer | Uint8Array): void; // and all of it to those who only listen, from the menu: they are not in the city
  ears?(): number; // how many those are
  spoke?(what: Spoken): void; // somebody has finished, and it is to be written down, and checked if it was a driver
  waited?(place: number, eta: Eta, minutes: number): void; // somebody's turn has come: what they were told, and what it was
};

type Rules = Omit<Settings, 'open' | 'fine' | 'breaks' | 'thanks' | 'banned' | 'members'> & Partial<Pick<Settings, 'thanks' | 'banned' | 'members'>>;

export class City {
  people = new Map<string, Person>();
  shifts: number[] = []; // how long past ones were, in minutes: for the ETA
  private guessed = 0;
  private air: { id: string; licence: Voice; since: number; last: number; late: number; pieces: Uint8Array[] | null; fine: Uint8Array[] } | null = null; // who has the radio. pieces: their words so far, if they are to be written down, and the same in better sound
  private quiet = new Map<string, number>(); // off the air, until when
  private enough = new Map<string, Set<string>>(); // whom somebody has muted, and who. Those who have left do not count any more (`forget`)
  private reports: Reports;
  private born: number;
  private opens: number; // when licences are handed out from
  private moved = 0; // when we took over from another city, or 0
  private came: { drove: number; ms: number[] } | null = null; // how many drove at that moment, and how long those who are back were cut off
  took = 0; // milliseconds from asking the city before for everything until this one was open
  private back = new Set<string>(); // who has come back with a ticket since the restart: once is enough
  private tills = new Map<string, number>(); // who is about to pay, and since when
  private returned = new Set<string>(); // payments whose money went back
  private news: News[] = [];
  private concerns: (id: string, n: News) => boolean = () => false; // whether news for one city only are for this one
  private io: Io;
  settings: Rules;
  constructor(io: Io, settings: Rules = DEFAULTS) {
    this.io = io;
    this.settings = settings;
    this.reports = new Reports({ now: io.now, there: (x, z) => io.there?.(x, z) ?? [], standing: (x, z) => io.standing?.(x, z) ?? 0 });
    this.born = io.now();
    this.opens = this.born + T.grace;
  }
  /** Nobody has handed anything over: from now on people come back with their tickets. */
  begin() {
    this.born = this.io.now();
    this.opens = this.born + T.grace;
  }
  /** Everything the next city needs to go on from here (server/index.ts), as JSON can hold it. Who is on the radio at this moment has to press again. */
  save() {
    return {
      born: this.born, back: [...this.back], tills: [...this.tills], quiet: [...this.quiet], enough: [...this.enough].map(([id, who]) => [id, [...who]] as const),
      people: [...this.people.values()].map((p) => ({ ...p, muted: [...p.muted] })), reports: this.reports.save(),
    };
  }
  /** Goes on from there. Everybody has just been cut off, and calls again in a moment. */
  load(was: Omit<Saved, 'reports'> & Partial<Saved>) {
    const now = this.io.now();
    this.born = was.born;
    this.moved = now;
    this.came = { drove: was.people.filter((p) => p.state === 'drive' && !p.lost).length, ms: [] };
    this.opens = Math.max(was.born + T.grace, now + T.pause);
    this.back = new Set(was.back), this.tills = new Map(was.tills), this.quiet = new Map(was.quiet), this.enough = new Map(was.enough.map(([id, who]) => [id, new Set(who)]));
    this.people = new Map(was.people.map((p) => [p.id, { ...this.person(p.id), ...p, muted: new Set(p.muted), lost: p.lost || now }]));
    this.reports.load(was.reports);
  }

  private all(...states: Person['state'][]) {
    return [...this.people.values()].filter((p) => states.includes(p.state));
  }
  /** Has a pass that is still good, bought or given. It is this that counts, not the number on the roof: whoever types in a code in the middle of a shift leaves their free place to the next one, and whoever's time is up takes one. */
  private vip = (p: Person) => !!p.paid && p.paid.until > this.io.now();
  /** Who holds one of the free places. */
  private get usual() {
    return this.all('drive', 'offer').filter((p) => !this.vip(p));
  }
  /** Those still on the line, first in line first. Whoever has just lost the connection keeps the place but cannot be offered anything. */
  private queue() {
    return this.all('wait').sort((a, b) => +this.vip(b) - +this.vip(a) || a.since - b.since);
  }
  /** Has not been gone for long. */
  private near = (p: Person) => !p.lost || this.io.now() - p.lost <= T.lost;
  /** Could take a licence this very moment, if there were one. */
  private ready = (p: Person) => !p.lost && !(p.busy && this.io.now() - p.busy < T.till);
  /** Somebody waits who would get this one's place. Nobody gets that of somebody with a pass, and while there are no free licences nobody gets any. */
  private wanted(p: Person, waiting: Person[]) {
    return !this.vip(p) && this.free > 0 && waiting.some(this.ready);
  }
  /** How many may drive for nothing. Nobody while the city is for those with a pass alone: whoever is at the wheel when theirs ends stays there, as everywhere, and is one more than there should be. */
  private get free() {
    return this.settings.members ? 0 : this.settings.licences;
  }
  /** How many can drive with a code: the numbers that the free ones leave, of whom there may soon be FREE again. All of them while there are no free ones. */
  private get places() {
    return LAST - Math.max(this.free && Math.max(this.free, FREE), this.usual.length);
  }
  /** Whether somebody who pays now would get in at once: not if all those places are taken, with some of those who are at the till. */
  get room() {
    for (const [id, since] of this.tills) if (this.io.now() - since > T.sale) this.tills.delete(id);
    return [...this.people.values()].filter(this.vip).length + Math.min(this.tills.size / 5, this.places / 2) < this.places; // most of those who look at the till go away again, and one too many is first in line. Nor can those who never pay close it for everybody
  }
  /** Somebody wants to pay: keeps a place for them meanwhile. False if there is none. */
  reserve(id: string) {
    if (this.barred(id)) return false;
    const p = this.people.get(id);
    if (p && this.vip(p)) return true; // has one already, and wants the finer pass or more hours
    if (!this.room && !this.tills.has(id)) return false;
    this.tills.set(id, this.io.now());
    return true;
  }
  /** What the books say. which: all the payments whose money went back and that would still be good. of: what has become of the passes of those who were here when they were asked. Who has nothing left has to queue like everybody else. */
  books(which: string[], of: Map<string, Word>) {
    this.returned = new Set(which);
    for (const [id, { was, now }] of of) {
      const p = this.people.get(id);
      if (!p || p.paid !== was) continue; // they have come in anew since then: the next time we know
      p.paid = typeof now === 'object' ? now : null;
      // over: the books say so within seconds, so tick() never got to tell them, and on 26 Dec 2026 a driver heard of it eight minutes late, at the next word to a passenger
      if (now === 'over') p.touched = this.io.now();
      else if (typeof now !== 'object') p.state !== 'wait' && this.out(id, now);
      if (p.state === 'drive' && !p.lost && (now === 'over' || (typeof now === 'object' && (now.until !== was.until || now.fine !== was.fine)))) this.io.send(id, { t: 'back', licence: p.licence, at: p.at }); // the page asks what it has now
    }
  }
  /** Passengers answer again, and those with a pass who drive do not know it yet: their pages ask what they have now. */
  anew() {
    for (const [id, p] of this.people) if (this.vip(p) && p.state === 'drive' && !p.lost) this.io.send(id, { t: 'back', licence: p.licence, at: p.at });
  }
  get counts() {
    return { licences: this.free, driving: this.all('drive').length, offered: this.all('offer').length, waiting: this.all('wait').filter(this.near).length };
  }

  /** Until when an admin keeps somebody out, or 0. */
  barred(id: string) {
    const until = this.settings.banned?.[id] || 0;
    return until > this.io.now() ? until : 0;
  }
  join(id: string, ticket?: string, paid: Bought | null = null) {
    if (this.barred(id)) return this.out(id, 'admin');
    const now = this.io.now(), old = this.people.get(id);
    if (paid && this.returned.has(paid.which)) paid = null; // the page has not heard of it yet
    if (old && this.vip(old) && (!paid || (old.paid!.at || 0) > (paid.at || 0))) paid = old.paid; // from a page that was opened before they had it, or before it changed
    if (paid) this.tills.delete(id);
    const others = [...this.people.values()].filter((o) => paid && o.id !== id && o.paid?.which === paid.which);
    if (others.some((o) => (o.paid!.at || 0) > (paid!.at || 0))) paid = null; // it has moved there while this page slept, and the page does not know
    else for (const o of others) this.out(o.id, 'elsewhere'); // it has moved here
    if (old) {
      if (old.state === 'drive' && old.lost && old.lost === this.moved) this.came?.ms.push(now - this.moved);
      Object.assign(old, { paid, paying: false, busy: 0, lost: 0, told: '', ears: -1, marks: '', ticketAt: 0 });
      if (old.state === 'drive') Object.assign(old, { touched: now, warned: 0 }), this.io.send(id, { t: 'back', licence: old.licence, at: old.at });
    } else {
      const p = { ...this.person(id), paid };
      this.restore(p, ticket);
      this.people.set(id, p);
      if (p.state === 'drive') this.io.send(id, { t: 'back', licence: p.licence, at: null });
    }
    this.io.send(id, this.set());
    const news = this.fresh(id);
    if (news.list.length) this.io.send(id, news);
    this.settle();
  }
  /** Somebody new comes from an address that is shut until then. */
  refuse(id: string, until: number) {
    this.io.send(id, { t: 'out', why: 'near', until });
    this.io.close(id);
  }
  /** Somebody new. */
  private person(id: string): Person {
    const now = this.io.now();
    return { id, state: 'wait', hope: null, radio: false, muted: new Set(), spoke: 0, late: 0, ears: -1, marks: '', paid: null, paying: false, busy: 0, since: now, licence: 0, spawn: null, offered: 0, hurry: 0, started: 0, touched: now, warned: 0, lost: 0, at: null, atTime: 0, jumps: 0, bumped: 0, trip: null, told: '', of: 0, ticketAt: 0 };
  }
  /** After a restart people come back with what they had, signed by us. They have as long for it as if there had been none: ten minutes for a place in the queue, one for a licence,
      which after the first moments may be somebody else's. Each ticket is good once, or it would be a way past the queue. */
  private restore(p: Person, ticket?: string) {
    const now = this.io.now(), said = ticket && !this.back.has(p.id) && this.io.open(ticket, p.id);
    if (!said) return;
    const [state, licence, since, issued] = said.split(' '), wait = state === 'wait', held = this.all('drive', 'offer').map((o) => o.licence);
    if (+issued > this.born || now - +issued > (wait ? T.nap : T.ticket) || (!wait && now - this.born > T.lost)) return;
    this.back.add(p.id);
    p.since = +since;
    if (wait || held.includes(+licence) || (now - this.born >= T.grace && !this.vip(p) && this.usual.length >= this.free)) return;
    Object.assign(p, { state, licence: +licence, ...(state === 'drive' ? { started: +since } : { offered: now }) });
  }
  take(id: string) {
    const p = this.people.get(id), now = this.io.now();
    if (p?.state !== 'offer') return;
    Object.assign(p, { state: 'drive', started: now, touched: now, warned: 0, at: null, trip: null, jumps: 0, ticketAt: 0, paying: false, busy: 0 }); // the first word from the page says where it is
    this.io.send(id, { t: 'seat', licence: p.licence });
    this.settle();
  }
  leave(id: string) {
    this.over(id);
    if (this.people.delete(id)) this.io.close(id), this.settle();
  }
  /** Whether there was anybody to send away. */
  out(id: string, why: Out) {
    const until = this.barred(id);
    this.over(id);
    const was = this.people.delete(id);
    if (!was && !until) return false;
    this.io.send(id, { t: 'out', why, ...(until && { until }) });
    this.io.close(id);
    this.settle();
    return was;
  }
  lost(id: string) {
    const p = this.people.get(id);
    if (p && !p.lost) (p.lost = this.io.now()), this.over(id), this.settle();
  }
  alive(id: string) {
    const p = this.people.get(id);
    if (!p) return;
    p.touched = this.io.now();
    if (p.warned) (p.warned = 0), this.io.send(id, { t: 'warn', secs: null });
  }
  /** Has gone to pay. The place in the queue is kept, in case they think better of it. here: on our own page, and whether they still are: until then nothing is offered to them. */
  pay(id: string, here?: boolean) {
    const p = this.people.get(id);
    if (p?.state !== 'wait') return;
    Object.assign(p, { paying: here !== false, busy: here ? this.io.now() : 0 });
    if (here === false) this.settle();
  }
  /** Where the page says its cab is, and when it was there by the city's clock. A jump nobody could drive is not passed on, unless the page insists: it also puts a stuck cab back on the road. */
  at(id: string, spot: unknown) {
    const p = this.people.get(id), now = this.io.now();
    if (p?.state !== 'drive' || !Array.isArray(spot) || spot.length < 6 || spot.length > 7 || !spot.every(Number.isFinite) || Math.abs(spot[0]) > EDGE || Math.abs(spot[1]) > EDGE) return;
    const [x, z, h, v, f, when, gaze] = spot as [...Spot, number, number?], far = p.at ? Math.hypot(x - p.at[0], z - p.at[1]) : 0;
    if (far > 5 + (FASTEST * Math.min(now - p.atTime, 5 * S)) / S && ++p.jumps <= JUMPS) return;
    p.jumps = 0;
    p.at = [round(x, 100), round(z, 100), round(Math.atan2(Math.sin(h), Math.cos(h)), 1000), round(Math.max(-FASTEST, Math.min(FASTEST, v)), 10), f & (FLAG.fine - 1)];
    p.gaze = gaze;
    p.atTime = Math.max(now - LATE, Math.min(now, when)); // as the page saw it: what the road here adds to it is never twice the same
  }
  /** Somebody has got in: where that was, and where they want to go. Without the two they are out again. Only an admin gets to see it. */
  ride(id: string, from: unknown, to: unknown, name: unknown) {
    const p = this.people.get(id), a = place(from), b = place(to);
    if (p?.state !== 'drive') return;
    p.trip = a && b && { from: a, to: b, street: this.io.street?.(...a) || '', name: typeof name === 'string' ? name.slice(0, NAME) : '' };
  }
  /** One cab has run into another. The page of whoever hits stops at the other cab, so the other page sees nothing of it unless it is told. */
  bump(id: string, licence: number, way: unknown, force: number) {
    const p = this.people.get(id), whom = this.all('drive').find((o) => o.licence === licence), now = this.io.now();
    if (p?.state !== 'drive' || !p.at || !whom?.at || whom === p || !Array.isArray(way) || way.length !== 2 || !way.every(Number.isFinite) || !(force > 0)) return;
    const long = Math.hypot(way[0], way[1]);
    if (!long || now - p.bumped < BUMPS || Math.hypot(p.at[0] - whom.at[0], p.at[1] - whom.at[1]) > BESIDE || this.asleep(whom, now)) return;
    p.bumped = now;
    this.io.send(whom.id, { t: 'bump', licence: p.licence, way: [round(way[0] / long, 100), round(way[1] / long, 100)], force: round(Math.min(force, HARDEST), 10) });
  }
  change(settings: Rules) {
    const same = JSON.stringify(settings) === JSON.stringify(this.settings);
    if (this.air && (!settings.radio || settings.quiet[this.air.id] > this.io.now())) this.over(this.air.id);
    if (!settings.radio) for (const p of this.people.values()) p.radio = false;
    this.settings = settings;
    for (const id of [...this.people.keys()]) if (this.barred(id)) this.out(id, 'admin');
    if (!same) for (const p of this.people.values()) this.io.send(p.id, this.set());
    this.settle();
  }
  set() {
    return { t: 'set' as const, licences: this.settings.licences, ...(this.settings.radio && { radio: this.settings.radio }) };
  }

  /** What is new in the game: everybody who is here hears of it at once, at the wheel and in the queue, and also when it was taken back. concerns: whether somebody hears of what is for one city only. */
  tell(news: News[], concerns = this.concerns) {
    const was = [...this.people.keys()].map((id) => [id, JSON.stringify(this.theirs(id))]);
    Object.assign(this, { news, concerns });
    for (const [id, had] of was) if (JSON.stringify(this.theirs(id)) !== had) this.io.send(id, this.fresh(id));
  }
  private theirs(id: string) {
    return this.news.filter((n) => !n.city || this.concerns(id, n));
  }
  private fresh(id: string) {
    return { t: 'new' as const, list: this.theirs(id).map(({ at, past, ...n }) => ({ ...n, ago: this.io.now() - at })) };
  }

  /** Hands out what is free, and tells those who wait where they stand. That the queue has grown behind them they hear once a second: when hundreds come at a time, each of them would be news for all the others. */
  private settle(beat = false) {
    const now = this.io.now(), queue = this.queue(), open = now >= this.opens;
    if (open) {
      const held = new Set(this.all('drive', 'offer').map((p) => p.licence)), usual = this.usual.length;
      /** from: where to look for a number first. Those with a pass begin after the others, so that the low ones are there for them. */
      const hand = (who: (p: Person) => boolean, from: number) => {
        const i = queue.findIndex(who);
        let licence = from;
        for (let n = 0; n < LAST && held.has(licence); n++) licence = (licence % LAST) + 1;
        if (i < 0 || held.has(licence)) return false;
        const [p] = queue.splice(i, 1);
        held.add(licence);
        Object.assign(p, { state: 'offer', licence, offered: now, hurry: 0, told: '', ticketAt: 0, spawn: null });
        if (p.hope) this.io.waited?.(p.hope.place, p.hope.eta, (now - p.hope.at) / 60_000), (p.hope = null);
        return true;
      };
      for (let room = this.places - (held.size - usual); room > 0 && hand((p) => this.ready(p) && this.vip(p), Math.max(FREE, this.settings.licences) + 1); room--); // they take nothing from those who wait
      for (let free = this.free - usual; free > 0 && hand((p) => this.ready(p) && !this.vip(p), 1); free--);
    }
    const line = queue.filter(this.near);
    if (open) this.guess(now, line);
    // an offer runs out only while somebody else wants the licence
    for (const p of this.all('offer')) {
      p.hurry = this.wanted(p, queue) ? p.hurry || now : 0;
      if (p.lost || p.told === `offer ${p.hurry}`) continue;
      p.told = `offer ${p.hurry}`;
      p.spawn ||= spawn([...this.people.values()].flatMap((o): [number, number][] => (o.state === 'drive' && o.at ? [[o.at[0], o.at[1]]] : o.spawn && o.state !== 'wait' ? [[o.spawn[1], o.spawn[2]]] : [])), this.io.chance, this.io.closed);
      this.io.send(p.id, { t: 'offer', licence: p.licence, spawn: p.spawn, secs: p.hurry ? Math.max(0, Math.round((p.hurry + T.offer - now) / S)) : null, ...(this.vip(p) && { until: p.paid!.until }) });
    }
    line.forEach((p, i) => {
      const pass = this.free === 0 && !this.vip(p), told = `${i + 1} ${open} ${p.eta} ${pass}`;
      if (p.lost || (told === p.told && (!beat || p.of === line.length))) return;
      p.told = told;
      p.of = line.length;
      this.io.send(p.id, { t: 'wait', place: i + 1, of: line.length, ...(!open && p.since >= this.moved && { soon: true as const }), ...(p.eta && { eta: p.eta }), ...(pass && { pass: true as const }) });
    });
    for (const p of this.people.values()) if (!p.lost && (!p.ticketAt || now - p.ticketAt > T.ticket / 3)) (p.ticketAt = now), this.ticket(p);
  }
  /** Every fifteen seconds: how long everybody in the queue will wait. Whoever is new hears it a little sooner, but not each on their own: it is the most expensive thing the city does. */
  private guess(now: number, queue: Person[]) {
    const ago = now - this.guessed, due = ago >= T.guess;
    if (!this.free) return; // nobody gets in by waiting
    if (!queue.length || (!due && (ago < T.soon || queue.every((p) => p.eta !== undefined)))) return;
    this.guessed = now;
    const told = etas(this.usual.map((p) => (p.state === 'drive' ? (now - p.started) / 60_000 : 0)), queue.length, this.settings.licences, this.shifts, this.io.chance);
    queue.forEach((p, i) => {
      if (!due && p.eta !== undefined) return;
      p.eta = told[i] || null;
      if (p.eta) p.hope ||= { at: now, place: i + 1, eta: p.eta };
    });
  }
  /** What to show us if we are not here any more when they next call. */
  private ticket(p: Person) {
    const drive = p.state === 'drive';
    this.io.send(p.id, { t: 'ticket', ticket: this.io.seal([p.state, p.licence, drive ? p.started : p.since, this.io.now()].join(' '), p.id) });
  }

  /** Once a second. */
  tick() {
    const now = this.io.now();
    for (const p of [...this.people.values()]) if (p.lost && now - p.lost > (this.vip(p) ? T.tunnel : p.paying ? T.till : p.state === 'wait' ? T.nap : T.lost)) this.people.delete(p.id);
    // they are first in line again when they come back
    for (const p of this.all('offer')) if (p.lost && p.hurry && now - p.lost > T.blink) Object.assign(p, { state: 'wait', licence: 0, spawn: null, told: '', ticketAt: 0 });
    for (const p of this.all('offer')) if (p.hurry ? now - p.hurry > T.offer : now - p.offered > T.patience) this.out(p.id, 'late');
    const waiting = this.all('wait');
    for (const p of this.all('drive')) {
      if (p.lost) continue;
      if (p.paid && now - p.paid.until > T.ended) (p.paid = null), (p.touched = now), this.io.send(p.id, { t: 'back', licence: p.licence, at: p.at }); // the page asks what it has now, and from then on it can sell them another one
      if (this.vip(p) || !this.wanted(p, waiting)) this.calm(p);
      else if (p.warned) now - p.warned > T.warning && this.out(p.id, 'idle');
      else if (now - p.touched > T.idle) (p.warned = now), this.io.send(p.id, { t: 'warn', secs: T.warning / S });
    }
    if (this.air && (now - this.air.since > (this.air.id === BASE ? T.base : T.speech) || now - (this.air.last || this.air.since) > T.hush)) this.over(this.air.id);
    this.forget(now);
    this.count();
    this.look();
    this.settle(true);
  }

  // ---- the radio. While it is off nothing in here ever answers
  /** Whether they want to hear it. Until they say so they get nothing. */
  radio(id: string, on: boolean) {
    const p = this.people.get(id);
    if (!p || !this.settings.radio) return;
    if (!on) this.over(id);
    p.radio = on;
    p.marks = '';
    if (on && this.speaker) this.io.send(id, this.speaker);
  }
  /** Wants to speak: one at a time, and only those who drive. */
  talk(id: string) {
    const p = this.people.get(id), now = this.io.now();
    if (!p?.radio || p.state !== 'drive' || this.air?.id === id) return;
    const muted = this.quiet.get(id) || 0, until = Math.max(muted, this.settings.quiet[id] || 0);
    if (until > now) return this.io.send(id, { t: 'quiet', secs: Math.ceil((until - now) / S), ...(until === muted && { mutes: true }) });
    if (this.air || now - p.spoke < T.breath) return this.io.send(id, { t: 'busy' });
    this.air = { id, licence: p.licence, since: now, last: 0, late: 0, pieces: this.settings.moderate ? [] : null, fine: [] };
    this.tune({ ...this.speaker!, ...(this.air.pieces && { fine: true }) });
  }
  /** An admin wants to, from /admin. Whoever speaks at this moment has to stop, and nobody can mute it. Says how many in the city hear it, or null if another admin speaks or there is no radio. */
  base() {
    if (!this.settings.radio || this.air?.id === BASE) return null;
    if (this.air) this.over(this.air.id);
    this.air = { id: BASE, licence: BASE, since: this.io.now(), last: 0, late: 0, pieces: this.settings.moderate ? [] : null, fine: [] };
    this.tune({ t: 'air', licence: BASE });
    return this.listeners().length;
  }
  /** A tenth of a second of it, for everybody who listens. */
  sound(id: string, what: Uint8Array) {
    if (this.air?.id !== id) return;
    const now = this.io.now(), { air } = this;
    if (isFine(what)) return void (air.pieces && air.fine.length < most(id) && air.fine.push(what)); // for our ears only
    if (air.last) air.late = Math.max(air.late, now - air.last);
    air.last = now;
    if (air.pieces && air.pieces.length < most(id)) air.pieces.push(what);
    this.io.sound?.(this.listeners().filter((o) => o.id !== id).map((o) => o.id), what);
    this.io.outside?.(what);
  }
  /** Has finished, or had to. */
  over(id: string) {
    if (this.air?.id !== id) return;
    const p = this.people.get(id), { licence, since: at, late, pieces, fine } = this.air;
    if (p) (p.spoke = this.io.now()), (p.late = Math.round(Math.min(T.uneven, Math.max(late, p.late * 0.95)))); // it is the same few again and again, whose computer or line stops for a moment. Once is forgiven after some twenty times
    this.tune({ t: 'air', licence: null, ...(late && { late }) });
    this.air = null;
    if (pieces?.length && this.settings.moderate) this.io.spoke?.({ id, licence, at, pieces: fine.length < pieces.length ? pieces : fine }); // a page from before, or a line that was too thin for both
  }
  /** Does not want to hear somebody. When ENOUGH do not, that one is off the air for a while. */
  mute(id: string, licence: number, on: boolean) {
    const p = this.people.get(id), whom = this.all('drive').find((o) => o.licence === licence);
    if (!p?.radio || !whom || whom === p) return;
    if (!on) return void (p.muted.delete(whom.id), this.enough.get(whom.id)?.delete(id));
    const enough = this.enough.get(whom.id) || new Set();
    this.enough.set(whom.id, enough);
    p.muted.add(whom.id), enough.add(id);
    if (enough.size < ENOUGH) return;
    this.enough.delete(whom.id);
    this.quiet.set(whom.id, this.io.now() + T.quiet);
    this.over(whom.id);
    this.io.send(whom.id, { t: 'quiet', secs: T.quiet / S, mutes: true });
  }
  /** Whoever has muted somebody counts for as long as they are here. Otherwise ten on ten different evenings would be ten: a city hands all of this on to the next one, for weeks. */
  private forget(now: number) {
    for (const [whom, who] of this.enough) {
      for (const id of who) if (!this.people.has(id)) who.delete(id);
      if (!who.size) this.enough.delete(whom);
    }
    for (const [id, until] of this.quiet) if (until <= now) this.quiet.delete(id);
  }
  private listeners() {
    return [...this.people.values()].filter((o) => o.radio && !o.lost && !(this.air && o.muted.has(this.air.id)));
  }
  /** Tells those who drive how many others would hear them, if that has changed. Who has it on but has not touched anything for minutes is not there: nobody would answer. */
  private count() {
    if (!this.settings.radio) return;
    const now = this.io.now(), all = this.listeners().filter((o) => o.state !== 'drive' || now - o.touched <= T.idle), outside = this.io.ears?.() || 0;
    for (const p of this.all('drive')) {
      const ears = all.filter((o) => o !== p && !o.muted.has(p.id)).length + outside;
      if (p.lost || ears === p.ears) continue;
      p.ears = ears;
      this.io.send(p.id, { ...this.set(), ears });
    }
  }
  /** Whether it brings a star to tell the others what the street is like: only while somebody writes down what is said. */
  private get praises() {
    return !!this.settings.radio && this.settings.moderate && this.settings.thanks !== 'off';
  }
  /** Remembers what each of them comes by, and tells those who listen what colleagues have told of, if that has changed. */
  private look() {
    const on = this.praises;
    if (on) this.reports.forget((id) => this.people.get(id)?.state === 'drive');
    for (const p of this.all('drive')) {
      if (p.lost) continue;
      if (on && p.at) this.reports.at(p.id, p.at[0], p.at[1], p.at[3]);
      const marks = on && p.radio ? this.reports.marks(p.muted) : null, said = marks ? JSON.stringify(marks) : '';
      if (said === p.marks) continue;
      p.marks = said;
      this.io.send(p.id, { ...this.set(), marks });
    }
  }
  /** Somebody has said this, in words, and it was no strike. True if they have got a star for it: then they need no other thanks. */
  told(said: { id: string; licence: number; at: number }, text: string) {
    const p = this.people.get(said.id);
    if (!this.praises || p?.state !== 'drive' || p.ears < 1) return false; // nobody has heard it
    const news = this.reports.heard(said, text);
    if (news?.star) this.io.send(p.id, { ...this.set(), told: { what: news.what, ears: p.ears } });
    return !!news?.star;
  }
  private tune(m: ToPlayer) {
    for (const p of this.listeners()) this.io.send(p.id, m);
    this.io.outside?.(m);
  }
  /** Who speaks right now. */
  get voice() {
    return this.air?.licence ?? null;
  }
  /** The same for somebody who has just begun to listen. */
  get speaker(): (ToPlayer & { t: 'air' }) | null {
    const late = this.air && this.people.get(this.air.id)?.late;
    return this.air && { t: 'air', licence: this.air.licence, ...(late && { late }) };
  }

  private calm(p: Person) {
    if (p.warned) (p.warned = 0), this.io.send(p.id, { t: 'warn', secs: null });
  }
  /** Who drives, for /admin. */
  get drivers(): Driver[] {
    const now = this.io.now();
    return this.all('drive').sort((a, b) => a.licence - b.licence).map((p) => {
      const ride = !!((p.at?.[4] || 0) & FLAG.ride);
      return { id: p.id, licence: p.licence, since: p.started, at: p.at && [Math.round(p.at[0]), Math.round(p.at[1])], h: p.at?.[2] || 0, v: p.at?.[3] || 0, ride, trip: ride ? p.trip : null, idle: now - p.touched > T.idle, away: this.gone(p, now), paid: this.vip(p), radio: p.radio, quiet: (this.settings.quiet[p.id] || 0) > now ? this.settings.quiet[p.id] : 0 };
    });
  }
  /** How the last change from one city to the next went for those who drove. Null if there was none since this one was started. */
  get handover(): Handover | null {
    return this.came && { at: this.moved, took: Math.round(this.took), drove: this.came.drove, back: [...this.came.ms].sort((a, b) => a - b) };
  }
  /** Whether most of those who drove are here from the city before. */
  get together() {
    return !this.came || this.came.ms.length >= this.came.drove * 0.8;
  }
  /** For whom there has to be traffic, and where each cab is by now. Who has a licence but no place yet is about to start. */
  wheels(): AtWheel[] {
    const now = this.io.now();
    return this.all('drive', 'offer').flatMap((p): AtWheel[] => {
      if (this.gone(p, now)) return [];
      if (!p.at || p.state === 'offer') return p.spawn ? [{ id: p.id, x: p.spawn[1], z: p.spawn[2], h: 0, v: 0, here: false }] : [];
      const [x, z, h, v] = p.at, on = (v * Math.min(400, now - p.atTime)) / 1000;
      return [{ id: p.id, x: x + Math.cos(h) * on, z: z + Math.sin(h) * on, h, v, gaze: p.gaze, horn: !!(p.at[4] & FLAG.horn), here: !this.asleep(p, now) }];
    });
  }
  /** Cut off, and not only for a moment. */
  private gone = (p: Person, now: number) => p.lost > 0 && now - p.lost > T.blip;
  /** Nobody at the wheel: others drive through this one. */
  private asleep(p: Person, now: number) {
    return now - p.atTime > T.still || now - p.touched > T.idle;
  }
  /** Those of them that this driver may see. All of them, as long as we do not know where that is. */
  nearby(id: string, cabs: Cab[]): Cab[] {
    const at = this.people.get(id)?.at;
    return at ? cabs.filter((c) => (c[1] - at[0]) ** 2 + (c[2] - at[1]) ** 2 < NEARBY ** 2) : cabs;
  }
  /** Every cab in the city, for everybody. */
  cabs(): Cab[] {
    const now = this.io.now();
    return this.all('drive').flatMap((p): Cab[] => (this.gone(p, now) || !p.at ? [] : [[p.licence, p.at[0], p.at[1], p.at[2], p.at[3], p.at[4] | (this.asleep(p, now) ? FLAG.idle : 0) | ((p.paid?.fine || 0) > now ? FLAG.fine : 0), Math.min(9999, Math.round(now - p.atTime))]]));
  }
}
/** What is said about some of the cabs, to one driver after another. Each cab is written once, and not again for everybody who sees it. */
export function telling(rest: object, cabs: Cab[]): (some: Cab[]) => string {
  const head = JSON.stringify(rest).slice(0, -1), said = new Map(cabs.map((c) => [c, JSON.stringify(c)]));
  return (some) => `${head},"cabs":[${some.map((c) => said.get(c)).join()}]}`;
}
const round = (n: number, by: number) => Math.round(n * by) / by;
/** A place that a page names, to the metre. Null if it is none. */
const place = (at: unknown): Place | null => (Array.isArray(at) && at.length === 2 && at.every((n) => Number.isFinite(n) && Math.abs(n) <= EDGE) ? [Math.round(at[0]), Math.round(at[1])] : null);
