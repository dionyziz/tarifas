// The city: who holds a licence, who waits for one, and where the cabs are. All in memory, and with no sockets or clocks of its own, so that
// a test can run a whole evening in a moment. server/index.ts connects it to the world.
import { performance } from 'node:perf_hooks';
import { type Driver, EDGE, type Fill, type Handover, type Place, type Trip } from '../lib/city';
import { DEFAULTS, FREE, holds, type Mode, type Settings } from '../lib/settings';
import type { Kind, Spoken } from '../lib/moderate';
import type { Circle } from '../lib/mates';
import { EVER, EXTREME, MINOR, sheltered } from '../lib/terms';
import type { News } from '../lib/updates';
import { type Eta, etas, FRESH, type Next, Pace } from './eta';
import { type Around, type AtRank, type Mark, Reports, type What, atRank } from './reports';
import { type Hit, type Kind as Rammer, Rams } from './rams';
import { type Spawn, spawn } from './spawns';
import { type Board, type Ride, type Says, board, stars, taken } from './top';
import type { Driver as AtWheel } from './traffic';
import { Airtime, CHANNELS, type Channel, ROOM, ROOMS, TURN } from './turns';
import { isFine } from '../src/game/adpcm.js';
import { carOf, heard as worn } from '../src/game/cars.js';
import { KEEP } from '../src/game/blame.js';
import { spent } from './parts';
import { BASE, TAPED } from '../src/game/wire.js';
import { watched } from '../src/game/season.js';
import { STANDS, Stands } from '../src/game/stands.js';

const S = 1000;
export const T = {
  offer: 45 * S, // to take a licence, once somebody else is waiting
  patience: 300 * S, // the same while nobody is
  kept: 1800 * S, // the place of whoever has missed their turn. Until 28 Dec 2026 they were last again, after two hours in the queue
  lost: 60 * S, // a licence is kept this long after the connection drops
  again: 240 * S, // the same if the page has said that it is about to load once more, for other graphics or a newer version: on a slow phone that can take longer than a minute, and until 29 Dec 2026 somebody from the queue had the cab by then
  nap: 600 * S, // and a place in the queue this long: a phone that sleeps hangs up. After a minute the others do not count it any more
  blink: 10 * S, // an offer to somebody who is gone, when somebody else wants it
  tunnel: 600 * S, // the same for somebody who has paid ...
  till: 600 * S, // ... and for somebody who is about to
  ended: 15 * S, // after their pass is over they hear of it from us. Whoever is talking at that moment has heard it sooner, from the passenger who falls silent
  sale: 31 * 60 * S, // room for whoever has gone to pay is kept for as long as Stripe takes the money (lib/pay.ts)
  fits: 10 * S, // so long the others see a cab as it is before it may look different
  idle: 180 * S, warning: 30 * S,
  guess: 15 * S, soon: 3 * S, // how often the ETA is worked out for everybody, and how soon again for those who are new
  grace: 20 * S, // after a restart only those come in who were in before, for this long
  pause: 4 * S, // after a handover nothing is handed out for this long: everybody is on their way here, and whoever is quickest must not get what belongs to the first in line
  blip: 3 * S, // a cab whose line has just been cut stays in the street for this long, and so does the traffic around it
  speech: 15 * S, // on the radio, at a time
  base: 60 * S, // the same for an admin
  hush: 1.5 * S, // no sound for this long: they have let go
  uneven: 1.2 * S, // nobody waits longer than this for their first word (MOST in src/game/adpcm.js)
  guesses: 600 * S, // in so long nobody may give more than GUESSES codes of a room that are none
  breath: 2 * S, // before the same one may speak again
  fresh: 60 * S, // so long after two have become friends it is news to both
  cuts: 60 * S, // the others read at most once in this time who has been taken off the radio. It was ten minutes until 29 Dec 2026, and most cuts passed in silence
  settle: 3 * S, // so long after an admin has done it: if it was a strike, that has said so by then
  ends: 60 * S, // and that somebody is off it for good, for extremism
  held: 30 * S, holds: 60 * S, // the same after they have held the key twice in a row for nothing, and after more of that
  quiet: 600 * S, // off the air, when ENOUGH others do not want to hear somebody
  ticket: 180 * S, // how old a ticket may be. A new one goes out every minute
  still: 3 * S, // a cab that has not moved the wheel or sent a word for this long is a ghost to the others
};
/** What a cab says about itself besides where it is: bits of the last number. */
export const FLAG = { ride: 1, brake: 2, left: 4, right: 8, horn: 16, fine: 64, idle: 128 };
const FASTEST = 70; // metres a second
const LATE = 1 * S; // no place is older than this when it gets here, whatever the page says
const GUESSES = 5; // of nearly a million
const HELD = 3; // seconds: whoever has held the key for less than this has kept nobody from speaking
const ENOUGH = 10; // people who have muted somebody. Three until 25 Dec 2026: many of them had pressed it by accident
const BEHIND = 2.2 * S; // so much of it a page keeps at most
const most = (id: string) => (id === BASE ? T.base : T.speech) / 100 + 30; // pieces of what somebody says at a time: a tenth of a second each, and those that were waiting for the line or for their turn (KEPT in src/game/wireless.js)
const JUMPED = 30; // metres at once: put somewhere else, and not driven there
const JUMPS = 9; // times in a row that we do not believe it
const NAME = 120; // letters of where somebody wants to go
export const NEARBY = 800; // metres: the cabs that a page hears of ten times a second. It draws them from 650 on (NEAR in src/actors/others.js), and by then has to know where they are going
const PASSED = 45; // metres from the front of a taxi rank at which one has seen who waits there
const ONCE = 1 * S, ALSO = 4 * S, LIGHT = 5; // whatever else two cabs do to each other for so long is still the same crash, and for longer what is lighter than so many metres a second: whoever has just been hit still has a foot on the gas
const SEEN = 150, OLDEST = 1.5 * S; // milliseconds ago that the other cab was where a page had it, if the page does not say, and at most
const BESIDE = 9, BUMPS = 300, HARDEST = 30; // one cab hits another: metres between them at most, milliseconds between two blows, metres a second

/** x, z, heading, speed, flags */
export type Spot = [x: number, z: number, h: number, v: number, flags: number];
/** One of the cabs everybody hears about: whose it is, where, and how many milliseconds ago that was. */
export type Cab = [licence: number, ...Spot, age: number];
/** A taxi rank: which one (src/game/stands.js), the cabs in line, who waits for one or is on the way there [number, seed of their looks, when they arrive], and who walks to which cab. */
export type AtStand = [key: string, cabs: number[], folk: [n: number, seed: number, at: number][], given: [licence: number, n: number, seed: number][]];
/** Whose cab it is, and what it looks like. */
export type Fit = [licence: number, ...told: number[]];
/** What one city hands to the next. */
export type Saved = ReturnType<City['save']>;
/** Who speaks on the radio: a cab, or an admin. */
type Voice = number | typeof BASE;
/** Who alone may speak on it for now: those who have paid for their pass, or an admin (`speak` in lib/settings.ts). */
export type Only = Exclude<Mode, 'open'>;
export type Out = 'idle' | 'late' | 'elsewhere' | 'admin' | 'refund' | 'near' | 'rammed' | 'old' | 'crowd'; // crowd: too many without a pass are here from their address (doorstep.ts). near: somebody new, from the address of somebody who is kept out. rammed: they went on driving into others (rams.ts). old: from an app below the lowest version that an admin has set
export type ToPlayer =
  | { t: 'wait'; place: number; of: number; soon?: true; eta?: Eta; pass?: true } // soon: the city was just restarted and does not know yet how many are free. pass: waiting does not help, for now only whoever has a pass drives here
  | { t: 'offer'; licence: number; secs: number | null; spawn: Spawn; until?: number } // null: nobody is waiting, take your time. spawn: so that the page can load the place meanwhile. until: when what they have paid for ends
  | { t: 'map'; streets: string } // by which streets the cars here drive (tools/mapver.mjs)
  | { t: 'seat'; licence: number }
  | { t: 'back'; licence: number; at: Spot | null } // in the cab you had, where we last saw it, if we did
  | { t: 'warn'; secs: number | null } // null: never mind
  | { t: 'out'; why: Out; until?: number; kept?: number; next?: number } // until: they are kept out until then. next: and the next time for so many seconds (rammed). kept: so many seconds they have the place in the queue that they had, if they come back (late)
  | { t: 'ticket'; ticket: string }
  | { t: 'set'; licences: number; radio?: number; ears?: number; thanks?: true; swap?: number; listen?: Only; marks?: Mark[] | null; ranks?: AtRank[]; told?: { what: What; ears: number }; cut?: 'extreme'; cuts?: { n: number; secs: number; most?: true; kind?: Kind | 'press' }; apart?: [licence: number, secs: number][]; channel?: Channel; there?: number; third?: Channel; elders?: number; roomy?: true | 'all' | 'moved'; rooms?: true; room?: string; inside?: true; wrong?: 'code' | 'wait' } // since when. While the radio is off, not even its name goes out. swap: you have swapped contacts for the first time, which is not allowed, and for so many seconds you may not speak if you do it again. ears: how many others would hear you on it, only to those who drive, and only when it has changed. listen: for now you hear it but may not speak, and why. It is not there for who may. marks: what colleagues have told of (reports.ts), null while that brings nothing. ranks: goes with it, if somebody has told of passengers at a taxi rank. told: you were the first to tell of it, and so many heard you. channel: which one you are on, only while there are two. Like listen it is in every one of these, or not there. there: how many would hear you on the second, only to those on the first and when it has changed: whoever cannot see that somebody is there does not go, and whoever went alone calls out and comes back. third: which one you are on as well, but only to whoever has the third channel, and always to them. Of that a page from before knows nothing, and channel means to it what it always did. elders: how many would hear you on the third, to those of them who are elsewhere, when it has changed. roomy: you keep singing or chattering on the first, and on the second there is room for it. apart: through whose cabs you drive, and for how much longer, all of them each time that it changes
  | { t: 'new'; list: (Omit<News, 'at'> & { ago: number })[] } // what is new in the game, the last one first. ago: milliseconds since it went out, because no two clocks agree
  | { t: 'bump'; licence: number; way: [number, number]; force: number; share?: number; why?: string; last?: number; apart?: true } // that cab has run into yours: which way you are pushed, and how fast it came, in metres a second. share, why: as in Fault. last: the next time you are out for so many seconds. apart: from now on the two of you drive through each other
  | { t: 'fault'; licence: number; force: number; share: number; why: string; last?: number; apart?: true } // the same to the page that has said so, if it wants to know: an older one would take this for news of the radio
  | { t: 'air'; licence: Voice | null; late?: number; fine?: boolean; all?: true } // who speaks on it, or nobody any more. all: an admin, on all channels at once. late: the longest pause between two pieces of what they have just said, in milliseconds. A piece is 100 long. When they begin: of what they have said lately, so that whoever hears them waits a little longer for the first word and has no holes later. fine: whoever speaks sends a finer copy as well, which nobody hears (src/game/adpcm.js)
  | { t: 'stands'; at: AtStand[] } // the taxi ranks nearby where anybody waits, all of them each time that one has changed, and an empty list where nobody does
  | { t: 'top'; euros: Board; stars: Board } // the leaderboard (top.ts), when something in it has changed
  | { t: 'fits'; of: Fit[]; all?: true } // what the cabs of others look like, as told() in src/game/cars.js has it: those that have changed, or with `all` every one that is known. Only the number: it is as it always was
  | { t: 'mates'; here: [id: string, licence: number, new: 0 | 1, says?: string][]; asks: number; last?: number } // friends who drive here, whether they have only just become friends, and what this player calls them. asks: how many wait for an answer, and last: the taxi of the last of them
  | { t: 'busy'; mum?: number } // somebody else does. mum: not that, but they have held the key again and again with nothing to hear, and may speak in so many seconds. A page from before 27 Dec 2026 says that somebody else speaks
  | { t: 'mine'; ears: number; fine?: true } // to an admin who has asked for it: speak, so many hear you. fine: as above
  | { t: 'said'; licence: Voice; now: number } // only to who watches from /admin: what this one has just said is in the transcript, if there was a word in it
  | { t: 'quiet'; secs: number; mutes?: true; ai?: true; kind?: Kind; twice?: true; pack?: true; press?: true; worst?: true; young?: true; guard?: true; extreme?: true; who?: string; next?: number; soon?: number; within?: number; again?: true; later?: true }; // off the air for so long. mutes: ENOUGH others have muted you. kind: for what they have just said, or for a second insult (twice), or with others against one driver (pack), or because they do not let go of one whom they court (press), also longer because it is one of the worst (worst), and the next time it is so many seconds, or so many (soon) if that is right after they are back, as it was now (again). young: they have said that they are a child. extreme: they have spoken for Golden Dawn, Kasidiaris or the Nazis, and it is for good. later: they are new, and wait because of somebody else (`waits`). None of these: they press the key again, and it was for one of them (ai), or an admin

/** What somebody has paid for: until when they are in at once and never out, and which payment it was, or the one that stands for all of them (lib/hours.ts). fine: until when their cab is a finer one. bought: with money, at least one of what they have, and not only as a present, a prize or from us. at: when the books said so, or 0. */
export type Bought = { until: number; which: string; fine?: number; bought?: true; at?: number };
/** What the books say of somebody who came in with a pass. was: what we had for them when we asked. now: what they have, or if there is nothing left, what has become of that pass: it is good in another browser, its money went back, or it is over. */
export type Word = { was: Bought; now: Bought | 'elsewhere' | 'refund' | 'over' };

type Person = {
  id: string; state: 'wait' | 'offer' | 'drive';
  channel: Channel; two: boolean; three: boolean; vain: number; gave: boolean; // which one they are on, on all of which they are muted, cut off and counted alike. three: their page knows of the third. two: their page knows that there may be two, and how to wait for a turn (turns.ts). vain: when they last wanted to speak and could not, because somebody else did. gave: they have let somebody go first, and have not spoken since
  radio: boolean; muted: Set<string>; spoke: number; late: number; // whether they want to hear it, whom not, when they last finished speaking, and how uneven that came in: the longest pause lately, in milliseconds
  mum: number; // how many times in a row they have held the key for nothing
  rooms?: true; room?: { code: string; n: Channel }; wrongs?: number[]; // whether their page knows of channels for friends, the one that they have opened or entered, also while they are on another one, and when they last gave a code that is none
  roomy?: true; // they have read in this shift that the second channel has room for songs and chatter, or for them and some others
  veteran?: true; // has driven for long enough for the third channel, say the books (lib/veterans.ts). Nobody loses that again
  rules?: number; // to which rules of the wireless they have agreed, says their page. A page from before the night of 26 Dec 2026 does not say it
  ears: number; // how many others would hear them, as we last said, or -1
  there: number; // the same for the second channel, while they are on the first
  elders: number; // and for the third, if they have it and are elsewhere
  only: Only | undefined; // whether they may only listen, as we last said
  marks: string; // what colleagues have told of, as we last said, or '' for nothing at all
  eta?: Eta | null; hope: { at: number; place: number; eta: Eta; mean?: number } | null; // hope: the first thing they were told
  since: number; // in the queue
  paid: Bought | null;
  first: boolean; // a friend of somebody, on their first visit: in front of those who wait (lib/friends.ts)
  licence: number;
  spawn: Spawn | null; // where the shift will start
  offered: number; hurry: number; // when the offer was made, and since when somebody else wants it
  started: number; touched: number; warned: number;
  lost: number; // when the connection dropped, or 0
  again: number; // when their page has said that it loads once more, or 0
  paying: boolean; // has gone to pay
  busy: number; // since when they have been at the till on our own page, or 0. They are on the line meanwhile, and would not see that their turn has come
  at: Spot | null; atTime: number; jumps: number; bumped: number; gaze?: number; // gaze: where they have turned to look
  trip: Trip | null; // of whoever is in the back
  told: string; of: number; ticketAt: number; // of: how long the queue was when we last said so
  stands: boolean; line: string; // whether their page knows of the taxi ranks, and what we last said about those nearby
  garage: boolean; fit: string; shown: string; fitted: number; fits: boolean; // whether their page draws the cabs of others as they are, what it says its own looks like, or '', what the others have heard of that and since when, and whether it has been told of all the others
  mates: boolean; circle: string; // the same for friends (lib/mates.ts)
  top: boolean; board: string; says: Says | null; apart?: string; // the same for the leaderboard, and what their page says of its own stars. apart: through whom they drive, as we last said
};
/** Where a cab was at one moment, for src/game/blame.js. */
export type Step = { t: number; x: number; z: number; h: number; v: number };
/** Whose fault a crash is. share: how much of it is that of the page which hears this, 1, 0 or 0.5. why: what the one who is to blame has done. */
export type Fault = { share: number; why: string };
/** What comes of a crash besides, for the two pages. last: who is warned, and for how long they would be out. */
type After = Fault & { apart?: true; last?: { id: string; secs: number } };
type Io = Partial<Pick<Around, 'there' | 'standing'>> & {
  now(): number;
  send(id: string, m: ToPlayer): void;
  /** To whoever only listens, in the panel or from the menu: that somebody was taken off the radio. */
  lost?(m: Pick<Extract<ToPlayer, { t: 'set' }>, 'cut' | 'cuts'>): void;
  /** Hangs up, after everything that was sent has gone. */
  close(id: string): void;
  seal(what: string, id: string): string;
  open(ticket: string, id: string): string | null;
  chance?(): number;
  closed?(x: number, z: number): boolean; // is there a market or a march in the street at this place, or about to be? Then no shift starts there
  street?(x: number, z: number): string; // what the street at this place is called
  sound?(ids: string[], what: Uint8Array): void; // from the radio, to these
  outside?(what: ToPlayer | Uint8Array, channel: Channel | 0): void; // and all of it to those who only listen, from the menu: they are not in the city. 0: on both
  ears?(channel: Channel): number; // how many those are
  blame?(a: Step[], b: Step[]): Fault; // who of two has caused it that they ran into each other: the share of the first
  rammed?(what: Rammed): void; // somebody has driven into others again and again. mild: nothing comes of it, it is only written down
  warned?(id: string): number; // for how many seconds this one would be out the next time
  tally?(what: 'apart' | 'warned' | 'blocked'): void;
  spoke?(what: Spoken): void; // somebody has finished, and it is to be written down, and checked if it was a driver
  waited?(place: number, eta: Eta, minutes: number): void; // somebody's turn has come: what they were told, and what it was
};

type Rules = Omit<Settings, 'open' | 'direct' | 'quick' | 'friends' | 'mates' | 'rewards' | 'tastes' | 'gifts' | 'refundDays' | 'cap' | 'tutorial' | 'tutorialShare' | 'tutorialAnswers' | 'fine' | 'pick' | 'sonnet' | 'story' | 'storyFor' | 'storyShare' | 'storyReadings' | 'breaks' | 'speak' | 'tape' | 'thanks' | 'guard' | 'courting' | 'first' | 'banned' | 'parked' | 'ramming' | 'members' | 'second' | 'third' | 'perAddress'> & Partial<Pick<Settings, 'speak' | 'tape' | 'thanks' | 'banned' | 'parked' | 'ramming' | 'members' | 'second' | 'third' | 'perAddress'>>;
/** Somebody who speaks. channel: 0 is all, for an admin. sent: how many tenths of a second have come from them. pieces: their words so far, if they are to be written down, and the same in better sound. */
type Air = { id: string; licence: Voice; channel: Channel | 0; since: number; last: number; late: number; sent: number; pieces: Uint8Array[] | null; fine: Uint8Array[] };

/** Who has driven into others again and again, and how. mild: nothing comes of it, it is only written down. */
export type Rammed = { id: string; licence: number; kind: Rammer; hits: Hit[]; mild: boolean };

export class City {
  people = new Map<string, Person>();
  shifts: number[] = []; // how long past ones were, in minutes: for the ETA
  private guessed = 0;
  private pace = new Pace(); // how the queue has moved of late
  private stood: { at: number; since: Map<string, number> } = { at: 0, since: new Map() }; // those without a pass who stood in it when we last looked
  private trails = new WeakMap<Person, Step[]>(); // where everybody was in the last seconds
  private faults = new Map<string, { at: number; by: string } & Fault>(); // of the crashes a moment ago, by who has met whom. by: whose share it is
  private rams: Rams;
  private blocks = new Set<string>(); // who keeps a street shut
  private friends = new Set<string>(); // two who are friends in the game, both ways: what they do to each other is their own business
  private airs: Air[] = []; // who speaks: one on each channel, or an admin on all of them
  private second = 0; // since when there is a second channel, or 0
  private asks = new Set<string>(); // who has pressed the key and has to let others go first, for a moment
  private freed = new Map<Channel, number>(); // when the last one there finished
  private airtime = new Airtime();
  private quiet = new Map<string, number>(); // off the air, until when
  waits = new Map<string, number>(); // who is new here, from the address of somebody who has just been cut off, and until when they only listen (newcomers() in lib/bans.ts)
  private cut = -T.cuts; // when the others last read that somebody was taken off it
  private cutOff = new Map<string, { until: number; at: number; kind?: Kind | 'press' }>(); // and of whom they have not read yet. Without a kind: by an admin
  private end = -T.ends; // ... and for good, for extremism
  private ai = new Map<string, number>(); // the same for those whom the AI has taken off it, to tell them so. Who really is stands in the settings
  private enough = new Map<string, Set<string>>(); // whom somebody has muted, and who. Those who have left do not count any more (`forget`)
  private shut = new Map<string, Set<string>>(); // whom somebody has blocked for good. The books say so every few seconds
  private reports: Reports;
  private born: number;
  private opens: number; // when licences are handed out from
  private moved = 0; // when we took over from another city, or 0
  private came: { drove: number; ms: number[] } | null = null; // how many drove at that moment, and how long those who are back were cut off
  took = 0; // milliseconds from asking the city before for everything until this one was open
  private back = new Set<string>(); // who has come back with a ticket since the restart: once is enough
  private tills = new Map<string, number>(); // who is about to pay, and since when
  private missed = new Map<string, { since: number; until: number }>(); // who has not taken what they were offered: since when they had been in the queue, and until when that counts if they come back. Nothing is offered to them before they do, so no licence waits for them
  private returned = new Set<string>(); // payments whose money went back
  private news: News[] = [];
  private fits = new Map<number, string>(); // what all of them have been told of each cab
  private stands: Stands;
  private concerns: (id: string, n: News) => boolean = () => false; // whether news for one city only are for this one
  private io: Io;
  settings: Rules;
  constructor(io: Io, settings: Rules = DEFAULTS) {
    this.io = io;
    this.settings = settings;
    this.born = io.now();
    this.opens = this.born + T.grace;
    this.rams = new Rams(io.now);
    this.stands = new Stands({ now: io.now, chance: io.chance, closed: (x: number, z: number) => !!io.closed?.(x, z) });
    const ranks = (x: number, z: number) => STANDS.filter((s) => Math.hypot(s.x - x, s.z - z) < PASSED && this.stands.spare(s.key)).map((s) => atRank(s.key, s.x, s.z, io.now()));
    this.reports = new Reports({ now: io.now, there: (x, z) => [...(io.there?.(x, z) ?? []), ...ranks(x, z)], standing: (x, z) => io.standing?.(x, z) ?? 0, spare: (key) => this.stands.spare(key), hold: (key, until) => this.stands.hold(key, until) });
  }
  /** Nobody has handed anything over: from now on people come back with their tickets. */
  begin() {
    this.born = this.io.now();
    this.opens = this.born + T.grace;
  }
  /** Everything the next city needs to go on from here (server/index.ts), as JSON can hold it. Who is on the radio at this moment has to press again. */
  save() {
    return {
      born: this.born, shut: [...this.shut].map(([id, who]) => [id, [...who]] as const), back: [...this.back], tills: [...this.tills], missed: [...this.missed], quiet: [...this.quiet], ai: [...this.ai], enough: [...this.enough].map(([id, who]) => [id, [...who]] as const),
      people: [...this.people.values()].map((p) => ({ ...p, muted: [...p.muted], ...(p.channel === 3 && { channel: 1 as Channel, away: true as const }), ...(p.channel >= ROOM && { channel: 1 as Channel, inside: true as const }) })), // away: on the third. inside: with their friends. A version that knows only two would leave them on one that nobody hears
      reports: this.reports.save(), stands: this.stands.save(), second: this.second, airtime: this.airtime.save(), pace: this.pace.save(), rams: this.rams.save(),
    };
  }
  /** Goes on from there. Everybody has just been cut off, and calls again in a moment. */
  load(was: Omit<Saved, 'reports' | 'shut' | 'ai' | 'second' | 'airtime' | 'missed' | 'pace' | 'rams'> & Partial<Saved>) {
    const now = this.io.now();
    this.born = was.born;
    this.moved = now;
    this.came = { drove: was.people.filter((p) => p.state === 'drive' && !p.lost).length, ms: [] };
    this.opens = Math.max(was.born + T.grace, now + T.pause);
    this.back = new Set(was.back), this.tills = new Map(was.tills), this.missed = new Map(was.missed), this.quiet = new Map(was.quiet), this.ai = new Map(was.ai), this.enough = new Map(was.enough.map(([id, who]) => [id, new Set(who)]));
    this.people = new Map(was.people.map(({ away, inside, ...p }) => [p.id, { ...this.person(p.id), ...p, muted: new Set(p.muted), lost: p.lost || now, ...(away && { channel: 3 }), ...(inside && p.room && { channel: p.room.n }) }]));
    this.second = was.second || 0, this.airtime.load(was.airtime), this.pace.load(was.pace), this.rams.load(was.rams);
    if (!this.second) for (const p of this.people.values()) if (p.channel === 2) p.channel = 1; // a version that knew only one has kept that word of ours, and nothing else about it
    this.reports.load(was.reports);
    this.shut = new Map((was.shut || []).map(([id, who]) => [id, new Set(who)]));
    if (was.stands) this.stands.load(was.stands); // the one before may not know them yet
  }

  private all(...states: Person['state'][]) {
    return [...this.people.values()].filter((p) => states.includes(p.state));
  }
  /** Has a pass that is still good, bought or given. It is this that counts, not the number on the roof. */
  /** Who is here without a pass, waiting or at the wheel. */
  get guests() {
    return [...this.people.values()].filter((p) => !this.vip(p)).map((p) => p.id);
  }
  private vip = (p: Person) => !!p.paid && p.paid.until > this.io.now();
  /** Those still on the line, first in line first: whoever has a pass, then those whom a friend has sent, then the others as they came. Whoever has just lost the connection keeps the place but cannot be offered anything. */
  private queue() {
    return this.all('wait').sort((a, b) => +this.vip(b) - +this.vip(a) || +b.first - +a.first || a.since - b.since);
  }
  /** Has not been gone for long. */
  private near = (p: Person) => !p.lost || this.io.now() - p.lost <= T.lost;
  /** Could take a licence this very moment, if there were one. */
  private ready = (p: Person) => !p.lost && !(p.busy && this.io.now() - p.busy < T.till);
  /** Somebody waits who could get this one's place. Nobody gets that of somebody with a pass, and in a city for those with a pass alone nobody gets any. */
  private wanted(p: Person, waiting: Person[]) {
    return !this.vip(p) && !this.settings.members && waiting.some(this.ready);
  }
  /** How many more get in without a pass: as many as there are licences left, whoever has the others. Below zero there are more at the wheel than licences, because those with a pass get in all the same, or because an admin has lowered the number. Nobody is put out for it, a place that comes free is just not given again.
      Nobody while the city is for those with a pass alone: whoever is at the wheel when theirs ends stays there, as everywhere. */
  private get left() {
    return this.settings.members ? 0 : this.settings.licences - this.all('drive', 'offer').length;
  }
  /** How many can drive with a pass: all the numbers that the others leave. There are more of these than licences (`holds` in lib/settings.ts). */
  private get places() {
    return holds(this.settings.licences) - this.all('drive', 'offer').filter((p) => !this.vip(p)).length;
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
    return { licences: this.settings.members ? 0 : this.settings.licences, driving: this.all('drive').length, offered: this.all('offer').length, waiting: this.all('wait').filter(this.near).length };
  }

  /** Until when an admin keeps somebody out, or 0. */
  barred(id: string) {
    const until = Math.max(this.settings.banned?.[id] || 0, this.parked(id));
    return until > this.io.now() ? until : 0;
  }
  /** Until when somebody has no cab because of how they drove, or 0. */
  private parked(id: string) {
    const until = (this.settings.ramming === 'on' && this.settings.parked?.[id]) || 0;
    return until > this.io.now() ? until : 0;
  }
  /** past: they come with an app that is too old. stands: their page knows what to do at a taxi rank. top: and with the leaderboard. first: the web says that they need not queue this once. */
  join(id: string, ticket?: string, paid: Bought | null = null, stands = false, first = false, top = false, mates = false, garage = false, past = false) {
    if (this.barred(id)) return this.out(id, 'admin');
    const here = this.people.get(id);
    if (past && !(here ? here.state === 'drive' : ticket && this.io.open(ticket, id)?.startsWith('drive '))) { // whoever has only lost the line drives their passenger to the end: the page sees to it that nobody gets in after that
      if (!here || !this.out(id, 'old')) this.io.send(id, { t: 'out', why: 'old' }), this.io.close(id);
      return;
    }
    const now = this.io.now(), old = this.people.get(id);
    if (paid && this.returned.has(paid.which)) paid = null; // the page has not heard of it yet
    if (old && this.vip(old) && (!paid || (old.paid!.at || 0) > (paid.at || 0))) paid = old.paid; // from a page that was opened before they had it, or before it changed
    if (paid) this.tills.delete(id);
    const others = [...this.people.values()].filter((o) => paid && o.id !== id && o.paid?.which === paid.which);
    if (others.some((o) => (o.paid!.at || 0) > (paid!.at || 0))) paid = null; // it has moved there while this page slept, and the page does not know
    else for (const o of others) this.out(o.id, 'elsewhere'); // it has moved here
    if (old) {
      if (old.state === 'drive' && old.lost && old.lost === this.moved) this.came?.ms.push(now - this.moved);
      this.over(id); // it was another page of theirs that spoke, and this one knows nothing of it
      Object.assign(old, { apart: undefined, paid, paying: false, busy: 0, lost: 0, again: 0, two: false, three: false, told: '', ears: -1, there: -1, elders: -1, marks: '', ticketAt: 0, stands, top, mates, garage, fits: false, first, line: '', board: '', circle: '' });
      if (old.state === 'drive') Object.assign(old, { touched: now, warned: 0 }), this.io.send(id, { t: 'back', licence: old.licence, at: old.at });
    } else {
      const p = { ...this.person(id), paid, stands, top, mates, garage, first }, missed = this.missed.get(id);
      if (missed && missed.until > now) p.since = missed.since;
      this.missed.delete(id);
      this.restore(p, ticket);
      this.people.set(id, p);
      if (p.state === 'drive') this.io.send(id, { t: 'back', licence: p.licence, at: null });
    }
    this.io.send(id, this.set(id));
    const news = this.fresh(id);
    if (news.list.length) this.io.send(id, news);
    this.settle();
  }
  /** Somebody new comes from an address that is shut until then. */
  refuse(id: string, until?: number, why: Out = 'near') {
    this.io.send(id, { t: 'out', why, ...(until && { until }) });
    this.io.close(id);
  }
  /** Somebody new. */
  private person(id: string): Person {
    const now = this.io.now();
    return { id, state: 'wait', hope: null, channel: 1, two: false, three: false, vain: -TURN.vain, gave: false, radio: false, muted: new Set(), spoke: 0, late: 0, mum: 0, ears: -1, there: -1, elders: -1, only: undefined, marks: '', paid: null, first: false, paying: false, busy: 0, since: now, licence: 0, spawn: null, offered: 0, hurry: 0, started: 0, touched: now, warned: 0, lost: 0, again: 0, at: null, atTime: 0, jumps: 0, bumped: 0, trip: null, told: '', of: 0, ticketAt: 0, stands: false, line: '', top: false, mates: false, circle: '', garage: false, fit: '', shown: '', fitted: 0, fits: false, board: '', says: null };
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
    if (wait || held.includes(+licence) || (now - this.born >= T.grace && !this.vip(p) && this.left <= 0)) return;
    Object.assign(p, { state, licence: +licence, ...(state === 'drive' ? { started: +since } : { offered: now }) });
  }
  take(id: string) {
    const p = this.people.get(id), now = this.io.now();
    if (p?.state !== 'offer') return;
    Object.assign(p, { state: 'drive', fit: '', shown: '', fitted: 0, fits: false, roomy: undefined, started: now, touched: now, warned: 0, at: null, trip: null, jumps: 0, ticketAt: 0, paying: false, busy: 0 }); // the first word from the page says where it is
    this.io.send(id, { t: 'seat', licence: p.licence });
    this.settle();
  }
  leave(id: string) {
    this.over(id);
    if (this.people.delete(id)) this.io.close(id), this.settle();
  }
  /** Whether there was anybody to send away. */
  out(id: string, why: Out) {
    const until = this.barred(id), rammed = until > 0 && until === this.parked(id) && !((this.settings.banned?.[id] || 0) > this.io.now()), p = this.people.get(id), kept = why === 'late' && !!p;
    this.over(id);
    if (kept) this.missed.set(id, { since: p.since, until: this.io.now() + T.kept });
    const was = this.people.delete(id);
    if (!was && !until) return false;
    this.io.send(id, { t: 'out', why: rammed ? 'rammed' : why, ...(until && { until }), ...(rammed && this.io.warned && { next: this.io.warned(id) }), ...(kept && { kept: T.kept / S }) });
    this.io.close(id);
    this.settle();
    return was;
  }
  lost(id: string) {
    const p = this.people.get(id);
    if (p && !p.lost) (p.lost = this.io.now()), this.over(id), this.settle();
  }
  /** The page is about to load once more, and comes back. It says so right before that: if the line holds for longer it has not. */
  again(id: string) {
    const p = this.people.get(id);
    if (p) p.again = this.io.now();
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
    let trail = this.trails.get(p);
    if (!trail || far > JUMPED) this.trails.set(p, (trail = []));
    while (trail.length && trail[0].t < now - KEEP * S) trail.shift(); // the same list all the time: this runs ten times a second for everybody
    if (!(trail.at(-1)?.t! >= p.atTime)) trail.push({ t: p.atTime, x: p.at[0], z: p.at[1], h: p.at[2], v: p.at[3] });
  }
  /** Somebody has got in: where that was, and where they want to go. Without the two they are out again. Only an admin gets to see it. */
  ride(id: string, from: unknown, to: unknown, name: unknown) {
    const p = this.people.get(id), a = place(from), b = place(to);
    if (p?.state !== 'drive') return;
    p.trip = a && b && { from: a, to: b, street: this.io.street?.(...a) || '', name: typeof name === 'string' ? name.slice(0, NAME) : '' };
  }
  /** One cab has run into another. The page of whoever hits stops at the other cab, so the other page sees nothing of it unless it is told. seen: when the other cab was where this page had it, by our clock. A page that says so hears whose fault it was. */
  bump(id: string, licence: number, way: unknown, force: number, seen?: number) {
    const p = this.people.get(id), whom = this.all('drive').find((o) => o.licence === licence), now = this.io.now();
    if (p?.state !== 'drive' || !p.at || !whom?.at || whom === p || !Array.isArray(way) || way.length !== 2 || !way.every(Number.isFinite) || !(force > 0)) return;
    const long = Math.hypot(way[0], way[1]);
    if (!long || now - p.bumped < BUMPS || Math.hypot(p.at[0] - whom.at[0], p.at[1] - whom.at[1]) > BESIDE || this.asleep(whom, now)) return;
    if (this.rams.apart(p.id, whom.id)) return; // one of the two pages does not know it, or not yet
    p.bumped = now;
    const fault = this.fault(p, whom, seen ?? now - SEEN, force), hard = round(Math.min(force, fault ? this.closing(p, whom) : HARDEST, HARDEST), 10); // whoever is to blame pays by the force, so a page may not make it up
    const more = (o: Person) => ({ ...(fault?.last?.id === o.id && { last: fault.last.secs }), ...(fault?.apart && { apart: true as const }) });
    this.io.send(whom.id, { t: 'bump', licence: p.licence, way: [round(way[0] / long, 100), round(way[1] / long, 100)], force: hard, ...(fault && { share: 1 - fault.share, why: fault.why }), ...more(whom) });
    if (fault && seen !== undefined) this.io.send(id, { t: 'fault', licence, force: hard, share: fault.share, why: fault.why, ...more(p) });
    if (fault?.apart) this.part();
  }
  /** How much of a crash is the fault of p, who says that it has just happened. When both pages say so, the first word stands. */
  private fault(p: Person, whom: Person, seen: number, force: number): After | null {
    const now = this.io.now(), key = [p.id, whom.id].sort().join(' ');
    for (const [k, f] of this.faults) if (now - f.at > ALSO) this.faults.delete(k);
    const was = this.faults.get(key);
    if (was && (now - was.at <= ONCE || force < LIGHT)) return { share: was.by === p.id ? was.share : 1 - was.share, why: was.why };
    const ours = this.trails.get(p), all = this.trails.get(whom), at = Math.max(now - OLDEST, Math.min(now, seen));
    if (!this.io.blame || !ours || !all) return null;
    const theirs = all.filter((s) => s.t <= at), { share, why } = this.io.blame(ours, theirs.length ? theirs : all.slice(0, 1));
    this.faults.set(key, { at: now, by: p.id, share, why });
    return { share, why, ...this.judge(p, whom, ours, theirs, { share, why }, Math.min(force, this.closing(p, whom))) };
  }
  /** Whether it was one too many (rams.ts). What friends do to each other counts for nothing. */
  private judge(p: Person, whom: Person, ours: Step[], theirs: Step[], fault: Fault, force: number): Omit<After, keyof Fault> {
    const how = this.settings.ramming ?? 'off';
    if (how === 'off' || this.friends.has(`${p.id} ${whom.id}`)) return {};
    const { apart, warned, out } = this.rams.crash({ id: p.id, licence: p.licence, trail: ours }, { id: whom.id, licence: whom.licence, trail: theirs }, fault, force, how === 'watch');
    if (apart) this.io.tally?.('apart');
    if (warned) this.io.tally?.('warned');
    if (out) this.io.rammed?.({ ...out, licence: out.id === p.id ? p.licence : whom.licence, mild: how === 'watch' });
    return { ...(apart && { apart }), ...(warned && { last: { id: warned, secs: this.io.warned?.(warned) ?? 0 } }) };
  }
  /** Tells those who drive through somebody through whom, whenever that changes: also when one of the two sits in another cab, or their page is a new one. */
  private part() {
    const now = this.io.now(), any = this.rams.any;
    for (const p of this.people.values()) {
      if (p.state !== 'drive' || p.lost || (!any && !p.apart)) continue;
      const those = this.rams.of(p.id).flatMap(([id, until]): [number, number][] => { const o = this.people.get(id); return o?.state === 'drive' ? [[o.licence, until]] : []; }), said = those.length ? JSON.stringify(those) : '';
      if (said === (p.apart || '')) continue;
      p.apart = said;
      this.io.send(p.id, { ...this.set(p.id), apart: those.map(([licence, until]) => [licence, Math.ceil((until - now) / S)]) });
    }
  }
  /** How fast two cabs can have met, in metres a second, and a little more: what we know of them is a tenth of a second old. */
  private closing(...two: [Person, Person]) {
    const [[ax, az], [bx, bz]] = two.map((p) => { const v = this.trails.get(p)!.at(-1)!; return [Math.cos(v.h) * v.v, Math.sin(v.h) * v.v]; });
    return Math.hypot(ax - bx, az - bz) + 3;
  }
  change(settings: Rules) {
    const same = JSON.stringify(settings) === JSON.stringify(this.settings);
    if (settings.licences !== this.settings.licences || !!settings.members !== !!this.settings.members) this.pace.clear(), (this.stood = { at: 0, since: new Map() });
    for (const { id } of [...this.airs]) if (!settings.radio || settings.quiet[id] > this.io.now()) this.over(id);
    if (!settings.radio) for (const p of this.people.values()) p.radio = false;
    this.settings = settings;
    if (!settings.radio || settings.second === 'off') this.narrow();
    for (const id of [...this.asks]) if (this.off(id).until > this.io.now() && this.asks.delete(id)) this.talk(id, true); // and hears why they may not
    if ((settings.ramming ?? 'off') === 'off') this.rams.clear();
    for (const id of [...this.people.keys()]) if (this.barred(id)) this.out(id, 'admin');
    if (!same) for (const p of this.people.values()) this.io.send(p.id, this.set(p.id));
    this.hold(); // after that, so that the page can say why
    this.settle();
  }
  /** How things are, for one of those who are here or for somebody who only listens from outside, on this channel. */
  set(id?: string, channel: Channel = 1) {
    const p = id === undefined ? undefined : this.people.get(id), listen = p && (p.only = this.only(p)), at = !p ? channel : p.channel < ROOM ? p.channel : 1; // a page hears in words that it is in a room, and never by its number
    return { t: 'set' as const, licences: this.settings.licences, ...(this.settings.radio && { radio: this.settings.radio, ...(listen && { listen }), ...(this.second && { channel: at }), ...((p ? this.elder(p) : this.third) && { third: at }), ...(p?.rooms && this.rooms && { rooms: true as const, ...(p.room && { room: p.room.code }), ...(p.channel >= ROOM && { inside: true as const }) }) }) };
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
      const held = new Set(this.all('drive', 'offer').map((p) => p.licence)), last = holds(this.settings.licences);
      /** from: where to look for a number first. Those with a pass begin after the others, so that the low ones are there for them. */
      const hand = (who: (p: Person) => boolean, from: number) => {
        const i = queue.findIndex(who);
        let licence = from;
        for (let n = 0; n < last && held.has(licence); n++) licence = (licence % last) + 1;
        if (i < 0 || held.has(licence)) return false;
        const [p] = queue.splice(i, 1);
        held.add(licence);
        Object.assign(p, { state: 'offer', licence, offered: now, hurry: 0, told: '', ticketAt: 0, spawn: null });
        if (p.hope && !this.vip(p)) this.io.waited?.(p.hope.place, p.hope.eta, (now - p.hope.at) / 60_000), p.hope.mean !== undefined && this.pace.took(now, (now - p.hope.at) / 60_000, p.hope.mean); // whoever buys a pass meanwhile goes past the queue: what we said was about something else
        p.hope = null;
        return true;
      };
      while (hand((p) => this.ready(p) && this.vip(p), Math.max(FREE, this.settings.licences) + 1)); // for as long as there are numbers
      while (this.left > 0 && hand((p) => this.ready(p) && !this.vip(p), 1));
    }
    const line = queue.filter(this.near);
    if (open) this.watch(now, line), this.guess(now, line);
    // an offer runs out only while somebody else wants the licence
    for (const p of this.all('offer')) {
      p.hurry = this.wanted(p, queue) ? p.hurry || now : 0;
      if (p.lost || p.told === `offer ${p.hurry}`) continue;
      p.told = `offer ${p.hurry}`;
      p.spawn ||= spawn([...this.people.values()].flatMap((o): [number, number][] => (o.state === 'drive' && o.at ? [[o.at[0], o.at[1]]] : o.spawn && o.state !== 'wait' ? [[o.spawn[1], o.spawn[2]]] : [])), this.io.chance, this.io.closed);
      this.io.send(p.id, { t: 'offer', licence: p.licence, spawn: p.spawn, secs: p.hurry ? Math.max(0, Math.round((p.hurry + T.offer - now) / S)) : null, ...(this.vip(p) && { until: p.paid!.until }) });
    }
    line.forEach((p, i) => {
      const pass = !!this.settings.members && !this.vip(p), told = `${i + 1} ${open} ${p.eta} ${pass}`;
      if (p.lost || (told === p.told && (!beat || p.of === line.length))) return;
      p.told = told;
      p.of = line.length;
      this.io.send(p.id, { t: 'wait', place: i + 1, of: line.length, ...(!open && p.since >= this.moved && { soon: true as const }), ...(p.eta && { eta: p.eta }), ...(pass && { pass: true as const }) });
    });
    for (const p of this.people.values()) if (!p.lost && (!p.ticketAt || now - p.ticketAt > T.ticket / 3)) (p.ticketAt = now), this.ticket(p);
  }
  /** Who of the queue has got in since we last looked, and who has given up. */
  private watch(now: number, line: Person[]) {
    const { at, since } = this.stood, here = line.filter((p) => !this.vip(p)), is = new Set(here.map((p) => p.id));
    this.stood = { at: now, since: new Map(here.map((p) => [p.id, p.since])) };
    if (!since.size || this.settings.members) return;
    const fresh = (from: number) => now - from < FRESH * 60_000;
    let got = 0, left = 0, came = 0, gone = 0, old = 0;
    for (const [id, from] of since) {
      if (!fresh(from)) old++;
      if (is.has(id)) continue;
      const p = this.people.get(id);
      if (p && p.state !== 'wait' && !this.vip(p)) got++;
      else if (fresh(from)) gone++;
      else left++;
    }
    for (const p of here) if (!since.has(p.id)) fresh(p.since) ? came++ : left--; // back at the place that was kept for them
    const minutes = (now - at) / 60_000;
    this.pace.add(now, { open: minutes, in: got, left, waited: minutes * old, came, gone });
  }
  /** Every fifteen seconds: how long everybody in the queue will wait. Whoever is new hears it a little sooner, but not each on their own: it is the most expensive thing the city does. */
  private guess(now: number, queue: Person[]) {
    const ago = now - this.guessed, due = ago >= T.guess;
    if (this.settings.members) return; // nobody gets in by waiting
    if (!queue.length || (!due && (ago < T.soon || queue.every((p) => p.eta !== undefined)))) return;
    this.guessed = now;
    const cabs = this.all('drive', 'offer'), passed = cabs.filter(this.vip).length > this.settings.licences / 4; // then a cab that comes free is mostly for the next one with a pass, and by the shifts alone we would promise far too little. On 30 Dec 2026, after the first Athens had got fewer licences, 9 of 105 were right
    const told = this.pace.etas(now, queue.map((p) => (now - p.since) / 60_000)) || (passed ? [] : etas(cabs.map((p) => (p.state === 'drive' ? (now - p.started) / 60_000 : 0)), queue.length, this.settings.licences, this.shifts, this.io.chance)); // whoever leaves makes room, with a pass or without
    queue.forEach((p, i) => {
      if (!due && p.eta !== undefined) return;
      p.eta = told[i] || null;
      if (p.eta) p.hope ||= { at: now, place: i + 1, eta: p.eta, mean: this.pace.means[i] };
    });
  }
  /** For somebody who would join now without a pass, and what we go by. `guess` tells it to those who wait. */
  get next(): Next {
    const now = this.io.now(), queue = this.queue().filter(this.near), all = this.all('drive', 'offer'), free = this.left - queue.length;
    const { eta, got, open } = this.pace.next(now, queue.filter((p) => !this.vip(p)).map((p) => (now - p.since) / 60_000));
    return { eta: this.settings.members ? null : free > 0 ? [0, 0] : eta, got, minutes: open, pass: this.room, paid: all.filter((p) => p.state === 'drive' && this.vip(p)).length };
  }
  /** What to show us if we are not here any more when they next call. */
  private ticket(p: Person) {
    const drive = p.state === 'drive';
    this.io.send(p.id, { t: 'ticket', ticket: this.io.seal([p.state, p.licence, drive ? p.started : p.since, this.io.now()].join(' '), p.id) });
  }

  /** Once a second. */
  tick() {
    const now = this.io.now(), began = performance.now();
    for (const p of [...this.people.values()]) if (p.lost && now - p.lost > (this.vip(p) ? T.tunnel : p.paying ? T.till : p.state === 'wait' ? T.nap : p.again && p.lost - p.again < T.blink ? T.again : T.lost)) this.people.delete(p.id);
    for (const [id, { until }] of this.missed) if (until <= now) this.missed.delete(id);
    // they are first in line again when they come back
    for (const p of this.all('offer')) if (p.lost && p.hurry && now - p.lost > T.blink) Object.assign(p, { state: 'wait', licence: 0, spawn: null, told: '', ticketAt: 0 });
    for (const p of this.all('offer')) if (p.hurry ? now - p.hurry > T.offer : now - p.offered > T.patience) this.out(p.id, 'late');
    const waiting = this.all('wait');
    for (const p of this.all('drive')) {
      if (p.lost) continue;
      if (p.paid && now - p.paid.until > T.ended) (p.paid = null), (p.touched = now), this.io.send(p.id, { t: 'back', licence: p.licence, at: p.at }); // the page asks what it has now, and from then on it can sell them another one
      const since = this.since(p, now);
      if (this.vip(p) || !this.wanted(p, waiting) || since === now) this.calm(p);
      else if (p.warned) now - p.warned > T.warning && this.out(p.id, 'idle');
      else if (now - since > T.idle) (p.warned = now), this.io.send(p.id, { t: 'warn', secs: T.warning / S });
    }
    for (const a of [...this.airs]) if (now - a.since > (a.id === BASE ? T.base : T.speech) || now - (a.last || a.since) > T.hush) this.over(a.id);
    // each part under its own name, for the standstills that server/parts.ts explains: on 30 December 2026 this second took 152 and 282 ms in two of them, and nobody could say which part of it
    spent('second people', began);
    let from = performance.now();
    const took = (what: string) => (spent(`second ${what}`, from), (from = performance.now()));
    this.widen(now), this.leave3(), this.forget(now), took('radio');
    this.count(), took('count');
    this.spread(), this.hold(), took('hold');
    this.look(), took('look');
    this.rams.tidy(), this.part(), took('rams');
    this.dress(now), took('dress');
    this.settle(true), took('settle');
  }

  /** For /admin: the taxi ranks where a cab or a passenger waits now. cabs: their numbers, the first in line first. folk: how many passengers stand there. */
  get ranks(): { key: string; cabs: number[]; folk: number }[] {
    const now = this.io.now(), all = [...this.stands.live].map(([key, { cabs, folk }]) => ({ key, cabs: cabs.map((q: { id: string }) => this.people.get(q.id)?.licence || 0), folk: folk.filter((f: { at: number }) => f.at <= now).length }));
    return all.filter((r) => r.cabs.length || r.folk);
  }
  /** The taxi ranks, twice a second: who stands at one, who waits there and whose turn it is. Whoever waits for a passenger is at the wheel, also if they touch nothing. */
  queues() {
    const now = this.io.now(), on = this.all('drive').filter((p) => p.stands && p.at && !p.lost && now - p.atTime < T.still);
    this.stands.step(on.map((p) => ({ id: p.id, x: p.at![0], z: p.at![1], h: p.at![2], v: p.at![3], ride: !!(p.at![4] & FLAG.ride) })));
    for (const p of on) {
      if (this.stands.waits(p.id)) p.touched = now;
      const at = this.stands.near(p.at![0], p.at![1], (id: string) => this.people.get(id)?.licence || 0) as AtStand[], line = JSON.stringify(at);
      if (line !== p.line) (p.line = line), this.io.send(p.id, { t: 'stands', at });
    }
  }

  /** Who has a place on the leaderboard: whoever is at the wheel, also in a tunnel or while the page loads again. */
  get playing() {
    const now = this.io.now();
    return this.all('drive').filter((p) => this.near(p) && now - this.since(p, now) <= T.idle);
  }
  /** What a page says of its own stars. */
  stars(id: string, says: Says | null) {
    const p = this.people.get(id);
    if (p && says) p.says = says;
  }
  /** The leaderboard, to everybody who drives. rides: what the books have of those who play (past.ts). */
  rank(rides: Map<string, Ride[]>) {
    const on = this.playing.map((p) => ({ p, all: rides.get(p.id) || [] })), entry = (p: Person, value: number | null, all: Ride[]) => (value ? [{ licence: p.licence, value, rides: all.length }] : []);
    const euros = board(on.flatMap(({ p, all }) => entry(p, taken(all), all))), best = board(on.flatMap(({ p, all }) => entry(p, stars(all, p.says), all)));
    for (const p of this.all('drive')) {
      if (!p.top || p.lost) continue;
      const m = { t: 'top' as const, euros: euros(p.licence), stars: best(p.licence) }, said = JSON.stringify(m);
      if (said !== p.board) (p.board = said), this.io.send(p.id, m);
    }
  }

  /** What a page says its own cab looks like. Null: nothing that is worth a word. Nothing goes out here: the others hear of it with the next second, however often it has changed in between. */
  fit(id: string, told: unknown) {
    const p = this.people.get(id), said = worn(told) ? JSON.stringify(told) : '';
    if (p?.state !== 'drive' || (told !== null && !said)) return;
    p.fit = said;
  }
  private has(p: Person, id: string, now: number) { const c = carOf(id)!; return c.pass ? (p.paid?.fine || 0) > now : !c.looks; }
  /** Once a second: to everybody which cabs have changed, and to whoever has just come all of them. The car of the finer pass is only for as long as it runs and those that nobody can have are for nobody, whatever a page says: such a cab is drawn like one without a garage. */
  private dress(now: number) {
    const was = this.fits, is = new Map<number, string>(), all = this.all('drive');
    for (const p of all) {
      const car = p.fit && worn(JSON.parse(p.fit)), may = car && this.has(p, car.car, now) ? p.fit : '', had = p.shown || '';
      // a page that changes it all the time is not news to everybody all the time. What is not theirs any more goes at once
      if (may !== had && (!may || now - p.fitted >= T.fits)) (p.shown = may), (p.fitted = now);
      if (p.shown) is.set(p.licence, p.shown);
    }
    const row = ([licence, fit]: [number, string]): Fit => [licence, ...JSON.parse(fit)];
    const news: Fit[] = [...[...is].filter(([n, fit]) => was.get(n) !== fit).map(row), ...[...was.keys()].filter((n) => !is.has(n)).map((n): Fit => [n])];
    this.fits = is;
    for (const p of all) {
      if (!p.garage || p.lost) continue;
      if (!p.fits) (p.fits = true), this.io.send(p.id, { t: 'fits', of: [...is].map(row), all: true });
      else if (news.length) this.io.send(p.id, { t: 'fits', of: news });
    }
  }
  /** What the books say of friends, requests and blocks among those who are here (lib/mates.ts). */
  mates({ friends, asks, blocked }: Circle) {
    const now = this.io.now(), before = this.airs.map((air) => [air, this.listeners(air.channel, air.id)] as const);
    this.friends = new Set(friends.map((f) => `${f.of} ${f.is}`));
    this.shut = new Map();
    for (const { by, whom } of blocked) this.shut.set(by, (this.shut.get(by) || new Set()).add(whom));
    for (const [air, heard] of before) for (const p of heard) if (p.id !== air.id && this.deaf(p, air.id)) this.io.send(p.id, { t: 'air', licence: null }); // in the middle of a word: for them it ends here, or they would wait for the end of it and could not speak
    for (const p of this.all('drive')) {
      if (!p.mates || p.lost) continue;
      const here = friends.filter((f) => f.of === p.id).flatMap((f): [string, number, 0 | 1, string?][] => { const o = this.people.get(f.is); return o?.state === 'drive' ? [f.says ? [f.id, o.licence, now - f.since < T.fresh ? 1 : 0, f.says] : [f.id, o.licence, now - f.since < T.fresh ? 1 : 0]] : []; }).sort((a, b) => a[1] - b[1]);
      const mine = asks.filter((a) => a.of === p.id).sort((a, b) => b.at - a.at), said = JSON.stringify([here.map(([id, licence, , says]) => [id, licence, says]), mine.length, mine[0]?.at]);
      if (said === p.circle || (!p.circle && !here.length && !mine.length)) continue;
      p.circle = said;
      this.io.send(p.id, { t: 'mates', here, asks: mine.length, ...(mine.length && { last: mine[0].was }) });
    }
  }
  /** What somebody has here, also while their page is away: a cab, or a place in the queue and since when. For the web, which sends them back to it (lib/rooms.ts). Asking changes nothing. */
  holds(id: string): { cab: boolean; since: number } | null {
    const p = this.people.get(id), missed = this.missed.get(id);
    if (p) return { cab: p.state !== 'wait', since: p.since };
    return missed && missed.until > this.io.now() ? { cab: false, since: missed.since } : null;
  }
  /** Which driver somebody means who asks to be friends with a taxi. ago: milliseconds since they heard or saw it. If somebody else has sat down in it since then, it is nobody. deaf: that one has muted them, or blocked them. mum: they may not speak on the wireless themselves now. */
  whom(id: string, licence: number, ago = 0) {
    const p = this.people.get(id), o = this.all('drive').find((o) => o.licence === licence);
    if (p?.state !== 'drive') return null;
    return { cab: p.licence, mum: this.off(id).until > this.io.now() || (this.waits.get(id) || 0) > this.io.now(), whom: o && o !== p && o.started <= this.io.now() - ago ? { id: o.id, licence, deaf: this.deaf(o, id) } : null };
  }

  // ---- the radio. While it is off nothing in here ever answers
  /** Whether there is a third channel at all: unless an admin has closed it, always, and in every city. */
  get third() {
    return !!this.settings.radio && this.settings.third !== 'off';
  }
  /** Whether this one has it. Not whoever is off the air for good, for whatever reason: they would only read that something is theirs which they may not use. */
  private elder(p: Person) {
    return this.third && !!p.veteran && this.off(p.id).until < EVER;
  }
  /** These have driven for long enough, say the books (lib/veterans.ts). Their pages hear of it now, and say so once. */
  veterans(ids: Iterable<string>) {
    for (const id of ids) {
      const p = this.people.get(id);
      if (p && !p.veteran) (p.veteran = true), this.elder(p) && this.io.send(id, this.set(id));
    }
  }
  /** Of whom the books have to be asked: whoever drives and is not known to be one. */
  get younger() {
    return this.third ? this.all('drive').flatMap((p) => (p.veteran ? [] : [p.id])) : [];
  }
  /** Whether they want to hear it. Until they say so they get nothing. rules: which ones they have agreed to. two, three: the page knows that there may be a second channel, and that a turn may take a moment; and that there may be a third. Any other stays on the first, or whoever has opened it could not get back. */
  radio(id: string, on: boolean, rules?: number, two = false, three = false, rooms = false) {
    const p = this.people.get(id);
    if (!p || !this.settings.radio) return;
    if (!on) this.over(id);
    p.radio = on;
    Object.assign(p, { two, three });
    const knew = p.rooms;
    rooms ? (p.rooms = true) : (delete p.rooms, delete p.room);
    if ((!two && p.channel === 2) || (!three && p.channel === 3) || (!rooms && p.channel >= ROOM)) (p.channel = 1), this.io.send(id, this.set(id));
    else if (rooms && !knew && this.rooms) this.io.send(id, this.set(id));
    if (on) p.rules = rules;
    p.marks = '';
    if (on) this.joins(p);
  }
  /** They hear a channel from now on, and somebody may be in the middle of a sentence there. */
  private joins(p: Person) {
    const air = this.on(p.channel);
    if (air && !this.deaf(p, air.id)) this.io.send(p.id, this.speaks(p.channel)!);
  }
  /** Goes over to another channel, if it is there for them. Whoever does so in the middle of a sentence has finished it. */
  channel(id: string, to: unknown) {
    const p = this.people.get(id), n = to === 'room' ? this.rooms && p?.room?.n : CHANNELS.find((c) => c === to);
    if (!p?.radio || p.state !== 'drive' || !n || n === p.channel || (n === 2 && !this.second) || (n === 3 && !(p.three && this.elder(p)))) return;
    this.over(id);
    Object.assign(p, { channel: n, vain: -TURN.vain, there: -1, elders: -1 });
    p.ears = this.hears(p);
    this.io.send(id, { ...this.set(id), ears: p.ears }); // from this word on all that they hear is from there
    this.joins(p);
  }
  /** Whether a few friends may have a channel of their own. Only while somebody checks what is said: nobody else hears it there. */
  get rooms() {
    return !!this.settings.radio && this.settings.moderate;
  }
  /** Opens one, enters the one with this code, or gives it up. Whoever has a room may go to other channels and come back (`channel`), and it is there for as long as anybody has it. It has a number that nobody else ever sees, so that all that holds for a channel holds for it: one speaks at a time, and it is written down, checked and punished like everything else. */
  apart(id: string, what: { open?: boolean; code?: unknown }) {
    const p = this.people.get(id), now = this.io.now(), all = [...this.people.values()].flatMap((o) => o.room || []), dice = (from: number, to: number) => from + Math.floor(Math.random() * (to - from));
    if (!p?.rooms || !p.radio || p.state !== 'drive' || !this.rooms) return;
    const says = (wrong: 'code' | 'wait') => this.io.send(id, { ...this.set(id), wrong });
    let to: Person['room'];
    if (what.open) {
      if (p.room) return;
      to = { code: '', n: 0 };
      do to.code = String(dice(1e5, 1e6)); while (all.some((r) => r.code === to!.code));
      do to.n = dice(ROOM, ROOMS); while (all.some((r) => r.n === to!.n));
    } else if (what.code !== undefined) {
      p.wrongs = (p.wrongs || []).filter((at) => now - at < T.guesses);
      if (p.wrongs.length >= GUESSES) return says('wait'); // or somebody would try them all, and hear strangers
      to = all.find((r) => r.code === what.code);
      if (!to) return p.wrongs.push(now), says('code');
      if (to.n === p.room?.n) return this.channel(id, 'room');
    }
    if (!to) {
      if (!p.room) return;
      if (p.channel >= ROOM) this.channel(id, 1);
      delete p.room;
      return this.io.send(id, this.set(id));
    }
    if (p.channel >= ROOM) this.over(id);
    p.room = { ...to };
    this.channel(id, 'room');
  }
  /** Once a second: opens the second channel when the first is full (`company` does it for a few who chat with each other), and closes it when one is enough again. Nobody is cut off by that: it waits until nobody speaks there or is about to. */
  private widen(now: number) {
    const { radio, second = 'auto' } = this.settings, { airtime } = this;
    if (!radio || second === 'off') return this.narrow();
    if (this.second) {
      if (second === 'auto' && now - this.second >= TURN.least && !this.on(2) && ![...this.asks].some((id) => this.people.get(id)?.channel === 2) && airtime.share(now) <= TURN.calm && now - airtime.last(2) >= (this.listeners(2).length > 1 ? TURN.chat : TURN.still)) this.narrow();
    } else if (second === 'on' || (airtime.share(now, 1) >= TURN.full && airtime.voices(now, 1) >= TURN.voices)) {
      this.open(now);
    }
  }
  private open(now: number) {
    this.second = now;
    for (const p of this.people.values()) this.io.send(p.id, this.set(p.id));
  }
  /** One channel is enough: whoever is on the second is on the first from now on. */
  private narrow() {
    if (!this.second) return;
    if (this.by(BASE)?.channel === 2) this.over(BASE); // nobody would hear the rest
    const there = this.home((p) => p.channel === 2);
    this.second = 0;
    for (const p of this.people.values()) p.there = -1;
    if (!this.settings.radio) return; // they hear that there is no radio at all
    for (const p of this.people.values()) this.io.send(p.id, this.set(p.id));
    for (const p of there) if (p.radio && !p.lost) this.joins(p);
  }
  /** These are on the first from now on, and who they are. Only if an admin has closed their channel somebody may be speaking. */
  private home(who: (p: Person) => boolean) {
    const those = [...this.people.values()].filter(who);
    for (const p of those) this.over(p.id), Object.assign(p, { channel: 1, vain: -TURN.vain, ears: -1 });
    return those;
  }
  /** Whoever is on the third and has it no more is on the first: an admin has closed it, or they are off the air for good. */
  private leave3() {
    if (!this.rooms) for (const p of this.people.values()) delete p.room;
    if (!this.third && this.by(BASE)?.channel === 3) this.over(BASE);
    for (const p of this.home((p) => (p.channel === 3 && !this.elder(p)) || (p.channel >= ROOM && !p.room))) if (this.settings.radio) this.io.send(p.id, this.set(p.id)), p.radio && !p.lost && this.joins(p);
  }
  /** Who alone may speak in this city for now, if this driver is not one of them. While only those who have paid do, whoever has the third channel still speaks there: that is meant against those who come to shout, and it takes hours to get there. An admin always may (`base`), and everybody hears them. */
  private only(p: Person): Only | undefined {
    const { speak = 'open' } = this.settings;
    return speak === 'open' || (speak === 'paid' && ((this.vip(p) && p.paid!.bought) || (p.channel === 3 && this.elder(p)))) ? undefined : speak;
  }
  /** Whoever speaks at this moment and may not any more has to stop: an admin has changed it, or their pass is over. */
  private hold() {
    for (const { id } of [...this.airs]) {
      const p = this.people.get(id);
      if (p && this.only(p)) this.over(id);
    }
  }
  /** Until when somebody is off the air: because the others have muted them, or because an admin or the AI has said so. */
  private off(id: string) {
    const muted = this.quiet.get(id) || 0;
    return { muted, until: Math.max(muted, this.settings.quiet[id] || 0) };
  }
  /** Wants to speak: one at a time on each channel, and only those who drive. waited: they have let others go first, and nobody has. */
  talk(id: string, waited = false) {
    const p = this.people.get(id), now = this.io.now();
    if (!p?.radio || p.state !== 'drive' || this.by(id) || this.asks.has(id)) return;
    if (!waited) this.turns(); // whoever has waited for long enough was here first
    const { muted, until } = this.off(id);
    if (until > now) return this.io.send(id, { t: 'quiet', secs: Math.ceil((until - now) / S), ...(sheltered(until) ? { guard: true, who: id.slice(0, 8) } : until === MINOR ? { young: true, who: id.slice(0, 8) } : until === EXTREME ? { extreme: true, ai: true, who: id.slice(0, 8) } : until === muted ? { mutes: true } : Math.abs(until - (this.ai.get(id) || 0)) < T.hush && { ai: true }) });
    if (this.only(p)) return this.io.send(id, this.set(id)), this.io.send(id, { t: 'busy' }); // the page knows and does not ask, unless it was changed a moment ago, or it is an older one: to that somebody else is speaking
    const later = (this.waits.get(id) || 0) - now;
    if (later > 0) return this.io.send(id, { t: 'quiet', secs: Math.ceil(later / S), later: true });
    const wait = p.spoke + (p.mum < 2 ? T.breath : p.mum === 2 ? T.held : T.holds) - now, other = this.on(p.channel);
    if (p.mum > 1 && wait > 0) return this.io.send(id, { t: 'busy', mum: Math.ceil(wait / S) });
    if (other) p.vain = now;
    if (other || wait > 0) return this.io.send(id, { t: 'busy' });
    if (!waited && this.yields(p, now)) return void this.asks.add(id);
    Object.assign(p, { vain: -TURN.vain, gave: false });
    const air: Air = { id, licence: p.licence, channel: p.channel, since: now, last: 0, late: 0, sent: 0, pieces: this.settings.moderate ? [] : null, fine: [] };
    this.airs.push(air);
    this.tune({ ...this.speaks(p.channel)!, ...(air.pieces && { fine: true }) }, air);
    this.beaten(p.channel);
  }
  /** Has pressed the key while somebody else was speaking. The page says no by itself, and tells us only so that whoever speaks a lot lets them go first when it is over. */
  want(id: string) {
    const p = this.people.get(id), now = this.io.now();
    if (p && this.may(p, now)) p.vain = now;
  }
  /** Whether they could speak, if nobody else did. */
  private may = (p: Person, now: number) => p.radio && p.state === 'drive' && !p.lost && this.off(p.id).until <= now && (this.waits.get(p.id) || 0) <= now && !this.only(p);
  /** Whether they let others go first: they have spoken a lot, and somebody who has not has just tried to. Only for a moment after the last one has finished, only once before they speak themselves, and only if their page knows that it may take one. */
  private yields(p: Person, now: number) {
    const mine = this.airtime.of(p.id, now);
    return p.two && !p.gave && now - (this.freed.get(p.channel) ?? -TURN.waits) < TURN.waits && mine >= TURN.much
      && [...this.people.values()].some((o) => o !== p && o.channel === p.channel && now - o.vain < TURN.vain && this.may(o, now) && this.airtime.of(o.id, now) * 2 <= mine);
  }
  /** Ten times a second: nobody who was to go first has come, and whoever has let them may speak now. Among several it is whoever has spoken the least. */
  turns() {
    const now = this.io.now();
    for (const c of new Set([...this.asks].map((id) => this.people.get(id)?.channel))) {
      if (!c || now - (this.freed.get(c) ?? -TURN.waits) < TURN.waits) continue;
      const those = [...this.asks].filter((id) => this.people.get(id)?.channel === c).sort((a, b) => this.airtime.of(a, now) - this.airtime.of(b, now));
      for (const id of those) if (this.asks.delete(id)) this.talk(id, true); // the first one that may gets it, and the others hear that they were too late
    }
  }
  /** Somebody else speaks there now: whoever has asked and waits is told so. */
  private beaten(channel: Channel | 0) {
    for (const id of [...this.asks]) {
      const p = this.people.get(id);
      if (p && channel && p.channel !== channel) continue;
      this.asks.delete(id);
      if (p) Object.assign(p, { vain: this.io.now(), gave: true }), this.io.send(id, { t: 'busy' });
    }
  }
  /** An admin wants to, from /admin, on one channel, or on all of them (0). Whoever speaks there at this moment has to stop, and nobody can mute it. Says how many in the city hear it, or null if another admin speaks or there is no radio. */
  base(channel: Channel | 0 = 1) {
    if (!this.settings.radio || this.by(BASE)) return null;
    for (const a of [...this.airs]) if (!channel || a.channel === channel) this.over(a.id);
    const air: Air = { id: BASE, licence: BASE, channel, since: this.io.now(), last: 0, late: 0, sent: 0, pieces: this.settings.moderate ? [] : null, fine: [] };
    this.airs.push(air);
    this.tune({ t: 'air', licence: BASE, ...(!channel && { all: true }) }, air);
    this.beaten(channel);
    return this.listeners(channel).length;
  }
  /** A tenth of a second of it, for everybody who listens. */
  sound(id: string, what: Uint8Array) {
    const now = this.io.now(), air = this.by(id);
    if (!air) return;
    if (isFine(what)) return void (air.pieces && air.fine.length < most(id) && air.fine.push(what)); // for our ears only
    if (air.last) air.late = Math.max(air.late, now - air.last);
    air.last = now;
    if (++air.sent > most(id)) return; // no page of ours sends more, and the others would be hearing it long after the turn is over
    air.pieces?.push(what);
    this.io.sound?.(this.listeners(air.channel, id).filter((o) => o.id !== id).map((o) => o.id), what);
    this.io.outside?.(what, air.channel);
  }
  /** Has finished, or had to, or does not want to any more. */
  over(id: string) {
    this.asks.delete(id);
    const air = this.by(id), now = this.io.now();
    if (!air) return;
    const p = this.people.get(id), { licence, channel, since: at, late, pieces, fine } = air, end = now + Math.min(Math.max(0, air.sent * 100 - (now - at)), BEHIND); // what they had said before they got their turn came all at once, and so the others are still hearing the end of it: until then nobody else can press
    if (p) (p.spoke = end), (p.late = Math.round(Math.min(T.uneven, Math.max(late, p.late * 0.95)))); // it is the same few again and again, whose computer or line stops for a moment. Once is forgiven after some twenty times
    this.tune({ t: 'air', licence: null, ...(late && { late }) }, air);
    this.airs = this.airs.filter((a) => a !== air);
    for (const c of channel ? [channel] : new Set([...CHANNELS, ...this.freed.keys()])) this.freed.set(c, end);
    if (channel && id !== BASE) this.airtime.add(id, channel, at, now); // it says how much the drivers have to say to each other
    if (pieces?.length && this.settings.moderate) this.io.spoke?.({ id, licence, channel, at, pieces: fine.length < pieces.length ? pieces : fine, ...(this.settings.tape && (p?.rules || 0) >= TAPED && { agreed: p!.rules }) }); // a page from before, or a line that was too thin for both
  }
  /** Whether there was nothing in what they have just sent, neither a word nor a tune, as soon as somebody has listened to it (lib/moderate.ts). On 26 Dec 2026 one cab held the key eight times in three and a half minutes and said nothing. Whoever does that may not even know it, but nobody else can speak meanwhile. */
  held(id: string, nothing: boolean, secs: number) {
    const p = this.people.get(id);
    if (p && (!nothing || secs >= HELD)) p.mum = nothing ? p.mum + 1 : 0;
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
  /** The AI has just taken somebody off the air for so many seconds (lib/moderate.ts). When they press the key again they hear that it was the AI, and nobody who has reported them. kind: what for, and press is an attack that nobody would call one. The others at the wheel who have it on read that somebody was cut and why, but never who. Of a child nobody hears: that is no strike and has no kind. That somebody is gone for good for extremism they read almost each time: not more often, or a few who come back again and again would fill their screens. */
  struck(id: string, secs: number, kind?: Kind | 'press') {
    const now = this.io.now();
    this.ai.set(id, now + secs * S);
    this.asks.delete(id); // what they read now is why
    if (!kind) return void this.cutOff.delete(id); // a child: of that nobody hears
    if (kind !== 'extreme') return this.cutOff.set(id, { until: now + secs * S, at: now, kind }), this.spread();
    this.cutOff.delete(id);
    if (now - this.end < T.ends) return;
    this.end = now;
    this.io.lost?.({ cut: kind });
    for (const p of this.all('drive')) if (p.radio && p.id !== id) this.io.send(p.id, { ...this.set(p.id), cut: kind });
  }
  /** An admin has taken somebody off it, or something else that stands in the settings: the others read that as well. But a strike stands there too, and then struck() says so and why. */
  silenced(id: string, until: number) {
    const now = this.io.now(), was = this.cutOff.get(id);
    if (sheltered(until)) return void (this.cutOff.delete(id), this.people.get(id)?.state === 'drive' && this.io.send(id, { t: 'quiet', secs: Math.ceil((until - now) / S), guard: true, who: id.slice(0, 8) })); // nobody else hears of it, and they read why at once
    if (this.people.get(id)?.state !== 'drive' || until === MINOR || until === EXTREME || (was?.kind && now - was.at < T.settle) || Math.abs(until - (this.ai.get(id) || 0)) < T.cuts) return;
    this.cutOff.set(id, { until, at: now });
  }
  /** Tells everybody at the wheel who has the wireless on, on either channel, how many have been taken off it and for how long, but never who. Those of one minute are told together. */
  private spread() {
    const now = this.io.now();
    if (now - this.cut < T.cuts) return;
    for (const [id, o] of this.cutOff) if (!o.kind && !(this.settings.quiet[id] > now)) this.cutOff.delete(id); // taken back
    const ripe = [...this.cutOff].filter(([, o]) => o.kind || now - o.at >= T.settle);
    if (!ripe.length) return;
    this.cut = now;
    for (const [id] of ripe) this.cutOff.delete(id);
    const sum = (but?: string) => {
      const l = ripe.filter(([id]) => id !== but).map(([, o]) => ({ secs: Math.ceil((o.until - o.at) / S), kind: o.kind }));
      if (!l.length) return null;
      const secs = Math.max(...l.map((o) => o.secs)), kind = l[0].kind;
      return { n: l.length, secs, ...(l.some((o) => secs - o.secs > 60) && { most: true as const }), ...(kind && l.every((o) => o.kind === kind) && { kind }) };
    };
    this.io.lost?.({ cuts: sum()! });
    for (const p of this.all('drive')) {
      const cuts = p.radio && sum(p.id);
      if (cuts) this.io.send(p.id, { ...this.set(p.id), cuts });
    }
  }
  /** Whoever has muted somebody counts for as long as they are here. Otherwise ten on ten different evenings would be ten: a city hands all of this on to the next one, for weeks. */
  private forget(now: number) {
    for (const [whom, who] of this.enough) {
      for (const id of who) if (!this.people.has(id)) who.delete(id);
      if (!who.size) this.enough.delete(whom);
    }
    for (const list of [this.quiet, this.ai]) for (const [id, until] of list) if (until <= now) list.delete(id);
  }
  /** Does not hear this one: has muted them for this shift, or blocked them for good (lib/mates.ts). */
  private deaf = (p: Person, whom: string) => p.muted.has(whom) || !!this.shut.get(p.id)?.has(whom);
  /** Who has a channel on, or with 0 any, and wants to hear this one. */
  private listeners(channel: Channel | 0, whom = '') {
    return [...this.people.values()].filter((o) => o.radio && !o.lost && (!channel || o.channel === channel) && !this.deaf(o, whom));
  }
  /** How many would hear somebody, where they are. Who has it on but has not touched anything for minutes is not there: nobody would answer. Whoever has blocked them for good counts, or they would see it by the number. */
  private hears(p: Person, channel = p.channel, there = this.awake(channel)) {
    return there.filter((o) => o !== p && !o.muted.has(p.id)).length + (this.io.ears?.(channel) || 0);
  }
  private awake(channel: Channel) {
    const now = this.io.now();
    return this.listeners(channel).filter((o) => o.state !== 'drive' || now - this.since(o, now) <= T.idle);
  }
  /** Tells those who drive how many others would hear them, and those on the first also how many on the second, and whoever has the third how many are there, if that has changed. */
  private count() {
    if (!this.settings.radio) return;
    const there: Record<Channel, Person[]> = { 1: this.awake(1), 2: this.awake(2), 3: this.awake(3) };
    for (const p of this.all('drive')) {
      const ears = this.hears(p, p.channel, (there[p.channel] ??= this.awake(p.channel))), others = this.second && p.two && p.channel === 1 ? this.hears(p, 2, there[2]) : p.there, elders = p.three && p.channel !== 3 && this.elder(p) ? this.hears(p, 3, there[3]) : p.elders;
      if (p.lost || (ears === p.ears && others === p.there && elders === p.elders && this.only(p) === p.only)) continue; // they have just bought a pass, or it is over
      const more = { ...(others !== p.there && { there: others }), ...(elders !== p.elders && { elders }) };
      Object.assign(p, { ears, there: others, elders });
      this.io.send(p.id, { ...this.set(p.id), ears, ...more });
    }
  }
  /** Whether it brings a star to tell the others what the street is like: only while somebody writes down what is said. */
  private get praises() {
    return !!this.settings.radio && this.settings.moderate && this.settings.thanks !== 'off';
  }
  /** Remembers what each of them comes by, and tells those who listen what colleagues have told of, if that has changed. */
  private look() {
    const on = this.praises, now = this.io.now(), all = this.all('drive');
    if (on) this.reports.forget((id) => this.people.get(id)?.state === 'drive');
    const empty = on ? all.filter((p) => p.radio && p.stands && p.at && !p.lost && !(p.at[4] & FLAG.ride) && !this.asleep(p, now) && !this.stands.waits(p.id)) : [], keys = this.reports.ranks;
    const sent = this.reports.sends(empty.map((p) => ({ id: p.id, x: p.at![0], z: p.at![1], deaf: p.muted })));
    for (const p of all) {
      if (p.lost) continue;
      if (on && p.at) this.reports.at(p.id, p.at[0], p.at[1], p.at[3]);
      const marks = on && p.radio ? this.reports.marks(p.muted) : null, go = sent.get(p.id), ranks = keys.map((key): AtRank => (key === go?.key ? go : { key })), said = marks ? JSON.stringify([marks, ranks]) : '';
      if (said === p.marks) continue;
      p.marks = said;
      this.io.send(p.id, { ...this.set(p.id), marks, ...(marks && ranks.length && { ranks }) });
    }
  }
  /** Somebody has said this, in words, and it was no strike. True if they have got a star for it: then they need no other thanks. */
  told(said: { id: string; licence: number; at: number; channel?: Channel | 0 }, text: string) {
    const p = this.people.get(said.id), ears = !p ? 0 : !said.channel || said.channel === p.channel ? p.ears : this.hears(p, said.channel); // they may have gone to another channel since
    if (!this.praises || p?.state !== 'drive' || ears < 1) return false; // nobody has heard it
    const news = this.reports.heard(said, text);
    if (news?.star) this.io.send(p.id, { ...this.set(p.id), told: { what: news.what, ears } });
    return !!news?.star;
  }
  /** They keep singing or chattering on the first channel (`idle` in lib/moderate.ts): once in a shift they read that there is room for it on the second. again: they have read that and sing on. Then they are taken there and read why. They may come back whenever they like. */
  roomy(id: string, again = false) {
    const p = this.people.get(id);
    if (!p?.radio || !p.two || (p.roomy && !again) || p.state !== 'drive' || !this.second || p.channel !== 1) return;
    if (p.roomy) return this.channel(id, 2), this.io.send(id, { ...this.set(id), roomy: 'moved' });
    p.roomy = true;
    this.io.send(id, { ...this.set(id), roomy: true });
  }
  /** Who of these may read that they have room on the second: everybody once in a shift, and nobody if there is never to be one, or if there are hardly any others whom it would leave in peace. */
  free(ids: string[]): string[] {
    const { radio, second = 'auto' } = this.settings;
    if (!radio || second === 'off' || this.awake(1).filter((p) => !ids.includes(p.id)).length < TURN.crowd) return [];
    return ids.filter((id) => { const p = this.people.get(id); return p?.radio && p.two && !p.roomy && p.state === 'drive' && !p.lost && p.channel === 1; });
  }
  /** These chat with each other on the first channel (`company` in lib/moderate.ts): all of them read at once that there is room for them on the second, which opens for that if it has to. One alone would find nobody there. */
  company(ids: string[]) {
    const those = this.free(ids);
    if (those.length < 2) return;
    if (!this.second) this.open(this.io.now());
    for (const id of those) (this.people.get(id)!.roomy = true), this.io.send(id, { ...this.set(id), roomy: 'all' });
  }
  /** Says it to all who hear this one. */
  private tune(m: ToPlayer, air: Air) {
    for (const p of this.listeners(air.channel, air.id)) this.io.send(p.id, m);
    this.io.outside?.(m, air.channel);
  }
  /** Who speaks on a channel right now. */
  private on = (channel: Channel) => this.airs.find((a) => !a.channel || a.channel === channel);
  private by = (id: string) => this.airs.find((a) => a.id === id);
  /** The same for somebody who has just begun to listen there, or null. */
  speaks(channel: Channel = 1): (ToPlayer & { t: 'air' }) | null {
    const air = this.on(channel), late = air && this.people.get(air.id)?.late;
    return air ? { t: 'air', licence: air.licence, ...(late && { late }), ...(!air.channel && { all: true }) } : null;
  }
  get voice() {
    return this.on(1)?.licence ?? null;
  }
  /** Since when there is a second channel, or 0. */
  get two() {
    return this.second;
  }
  /** How full each of them is, for /admin. */
  get fill(): Fill {
    const now = this.io.now();
    return { of: CHANNELS.map((c) => ({ full: Math.round(this.airtime.share(now, c) * 100) / 100, voices: this.airtime.voices(now, c) })), opens: { full: TURN.full, voices: TURN.voices } };
  }

  private calm(p: Person) {
    if (p.warned) (p.warned = 0), this.io.send(p.id, { t: 'warn', secs: null });
  }
  /** Who drives, for /admin. */
  get drivers(): Driver[] {
    const now = this.io.now();
    return this.all('drive').sort((a, b) => a.licence - b.licence).map((p) => {
      const ride = !!((p.at?.[4] || 0) & FLAG.ride);
      return { id: p.id, licence: p.licence, since: p.started, at: p.at && [Math.round(p.at[0]), Math.round(p.at[1])], h: p.at?.[2] || 0, v: p.at?.[3] || 0, ride, trip: ride ? p.trip : null, idle: now - this.since(p, now) > T.idle, away: this.gone(p, now), paid: this.vip(p), payer: this.vip(p) && !!p.paid!.bought, radio: p.radio, ...(p.veteran && { veteran: true as const }), ...((this.second || p.channel > 2) && { channel: Math.min(p.channel, 4) }), ...(p.channel >= ROOM && { room: p.channel }), quiet: (this.settings.quiet[p.id] || 0) > now ? this.settings.quiet[p.id] : 0 };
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
  /** These keep a street shut (jams.ts): until they have moved, everybody drives through them, as if nobody sat at the wheel. */
  pass(blocks: Set<string>) {
    for (const id of blocks) if (!this.blocks.has(id)) this.io.tally?.('blocked');
    this.blocks = new Set(blocks);
  }
  /** Nobody at the wheel, or they keep the street shut: others drive through this one. */
  private asleep(p: Person, now: number) {
    return ((this.settings.ramming ?? 'off') !== 'off' && this.blocks.has(p.id)) || now - p.atTime > T.still || now - this.since(p, now) > T.idle;
  }
  /** When they last touched anything. Whoever has parked to see the fireworks is at the wheel without it, as long as their page is there: one that is hidden says nothing. */
  private since(p: Person, now: number) {
    return now - p.atTime > T.still ? p.touched : Math.max(p.touched, watched(now));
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
