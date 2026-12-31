// How the traffic of Athens drives. Every car follows a lane, then a curve through the junction, then the next lane.
// No picture in here: the city server runs one of these for everybody (server/traffic.ts), and a page its own one while it has no city.
import { Hash, central } from '../../tools/geo.mjs';
import { apart, liftAt, onStreet } from './decks.js';
import { LENS } from './lens.js';
import { FROM, lookOf } from './lines.js';
import { lightState } from './nav.js';
import { CAB, takes } from './check.js';
import { Places, Ways } from './quick.js';
import { BEHIND, stays } from './rubbish.js';
import { Squares } from './squares.js';
import { STANDS } from './stands.js';
import { ASKED } from './tram.js';
import { AHEAD as ON, BUSES as KEPT, exits, lanesOf, SHORT } from './turns.js';
import { atOnce } from '../breathe.js';
import { half as parked } from '../world/halfup.js';

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
// How full the streets are over the day, as a share of the level's usual number of cars: [hour, share].
const DAY = [[0, 0.75], [2, 0.5], [5, 0.5], [6.5, 1.3], [8, 2.1], [9.5, 1.95], [11.5, 1.7], [14, 1.8], [16, 2], [18.5, 2.1], [20.5, 1.6], [22.5, 1], [24, 0.75]];
const busy = (h) => {
  const k = Math.max(1, DAY.findIndex((d) => d[0] >= h)), [a, u] = DAY[k - 1], [b, v] = DAY[k];
  return u + ((v - u) * (h - a)) / (b - a);
};

/** A stretch of path with arc length: a lane of a street, or a curve joining two lanes. */
class Piece {
  constructor(pts, info) {
    // all that either of the two may have, from the start and in the same order: then a lane and a curve are the same kind of object, and all that looks at them is faster
    const { key, e, dir, k, node, lane, v, lean, from, to, ang } = info;
    (this.key = key), (this.e = e), (this.dir = dir), (this.k = k), (this.node = node), (this.lane = lane), (this.v = v), (this.lean = lean), (this.from = from), (this.to = to), (this.ang = ang);
    this.near = 1;
    this.sig = this.tracks = this.shy = this.quays = this.skips = null;
    this.with = this.withAt = this.over = this.jog = this.wide = this.hits = this.waves = this.merge = undefined;
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.len = this.cum[pts.length - 1];
    this.cars = []; // whoever is on it, tails included, and in `on` how far along
    this.on = [];
    // speeds that keep a bend comfortable
    this.slow = [];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1], l1 = this.cum[i] - this.cum[i - 1], l2 = this.cum[i + 1] - this.cum[i];
      if (l1 < 0.05 || l2 < 0.05) continue;
      const cr = ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (l1 * l2), dt = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (l1 * l2);
      const ang = Math.abs(Math.atan2(cr, dt)), v = Math.sqrt((2.4 * clamp((l1 + l2) / 2, 1, 14)) / Math.max(ang, 1e-3));
      if (v < 14) this.slow.push([this.cum[i], Math.max(v, 3.2)]);
    }
  }
  /** How far to the right of where the map has it, see `lean`. */
  leant(s) {
    return this.lean ? leant(this.lean, s, this.len) : 0;
  }
  at(s, out) {
    const { pts, cum } = this, n = pts.length;
    let k = this.near; // whoever asks usually asks again for a place close by
    if (cum[k - 1] >= s) k = 1;
    while (k < n - 1 && cum[k] < s) k++;
    this.near = k;
    const a = pts[k - 1], b = pts[k], l = cum[k] - cum[k - 1] || 1e-6, t = (s - cum[k - 1]) / l;
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = (b[0] - a[0]) / l;
    out[3] = (b[1] - a[1]) / l;
    return out;
  }
}

const SOFTLY = 12, SLOWLY = 20; // metres that somebody takes for every metre to the side, where there is room for it, and that a bus or a lorry takes
const ASTEP = 0.8, FARTHEST = 2.6; // metres to the side at once that one sees from outside, and that a bus goes at most for the sake of a stop
const softly = (c) => (c.len > 6 ? SLOWLY : SOFTLY);
const ASTRIDE = 0.45; // metres from the middle of the road within which no motorcycle rides, or its other half would be on the wrong side
const LEAN = 24; // metres before its end from which on a lane leans over to the one that goes on from it
const ALONG = 0.8, OVER = 2.2, NEXT = 4, BEFORE = 30; // the cosine of the angle up to which two streets run into each other like that, how close the middles of two lanes are when nobody fits beside anybody and when they still run next to each other, in metres, and how long before it somebody looks who goes first
/** The place on a lane that is nearest to a point: how far along, and how far away. */
const nearestOn = ({ pts, cum }, x, z) => {
  let d = 1e9, s = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], ex = pts[i][0] - ax, ez = pts[i][1] - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1), far = Math.hypot(ax + ex * t - x, az + ez * t - z);
    if (far < d) (d = far), (s = cum[i - 1] + (cum[i] - cum[i - 1]) * t);
  }
  return { d, s };
};
const lengthOf = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };
/** The beginning or the end of a line, and which way it goes there. */
const brink = (pts, end) => { const i = end ? pts.length - 1 : 1, a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, p = end ? b : a; return [p[0], p[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
/** From the end of one line to the beginning of the next that goes straight on from it: s metres to the right, d ahead. */
const joint = (a, b) => {
  const cx = a[2] + b[2], cz = a[3] + b[3], l = Math.hypot(cx, cz), dx = b[0] - a[0], dz = b[1] - a[1];
  if (a[2] * b[2] + a[3] * b[3] < STRAIGHT) return null;
  const s = (cx * dz - cz * dx) / l, d = (cx * dx + cz * dz) / l;
  return Math.abs(s) < 4 && d > 0 ? { s, d } : null;
};
/** Where a street begins, or ends, and which way it goes there. Where the map cut one in two for a junction, a few begin with a point up to a metre behind the first: asked where Tsimiski goes on from Agias Sofias they said «back»,
    so for everybody here the avenue ended there. All of it turned off into one lane, and stood. */
const tip = (nav, e, dir, end = false) => {
  const p = nav.at(e, end ? e.len - 0.1 : 0.1, dir), far = Math.min(1.5, e.len / 2), [, , x, z] = nav.at(e, end ? e.len - far : far, dir);
  return p[2] * x + p[3] * z < 0 ? [p[0], p[1], x, z] : p;
};
/** The points of such a street without that one, and without those that lie on top of the one before: two of them a few centimetres apart lead anywhere, and the outer lanes of an avenue went five metres to the side there, right across it. */
const tidy = (pts) => {
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < TWICE, last = pts[pts.length - 1];
  if (pts.length > 2) pts = pts.reduce((all, q, i) => (i && i < pts.length - 1 && (near(all[all.length - 1], q) || near(q, last)) ? all : [...all, q]), []);
  const back = ([p, q, r]) => { const x = q[0] - p[0], z = q[1] - p[1]; return Math.hypot(x, z) < 1.2 && x * (r[0] - q[0]) + z * (r[1] - q[1]) < 0; };
  if (pts.length > 2 && back(pts)) pts = pts.filter((_, i) => i !== 1);
  if (pts.length > 2 && back(pts.slice(-3).reverse())) pts = pts.filter((_, i) => i !== pts.length - 2);
  return pts;
};
const WIDEST = [12, 9, 6.5, 4.5], FADES = 1.25, WAVY = 0.2; // metres before and behind over which somebody evens out a way that goes to one side and back again, the widest first, how slowly that begins and ends, and how much of its turning has to be for nothing, in radians
const OFF = 1.6, TIGHT = 0.9; // metres that they leave it for that, at most, and where others come towards them
const SETTLED = 36; // metres before it from which on that is decided
const BACK = 34; // metres of the way behind that count for it
const turned = (a, b) => Math.atan2(a[2] * b[3] - a[3] * b[2], a[2] * b[2] + a[3] * b[3]);
/** How far before and behind a place the way is evened out there. at: metres from the middle of the bend, len: of the bend. */
const evened = (at, len, w) => clamp((len / 2 + w * (1 + FADES) - Math.abs(at)) / FADES, 0, w);
/** The middle of the way from w metres before s to as many behind it. on: gives the place so many metres along. */
const middle = (on, s, w, out, p) => {
  let x = 0, z = 0, dx = 0, dz = 0;
  for (let k = -4; k <= 4; k++) {
    const by = k === 4 || k === -4 ? 0.5 : 1;
    on(s + (k * w) / 4, p), (x += p[0] * by), (z += p[1] * by), (dx += p[2] * by), (dz += p[3] * by);
  }
  const l = Math.sqrt(dx * dx + dz * dz) || 1;
  (out[0] = x / 8), (out[1] = z / 8), (out[2] = dx / l), (out[3] = dz / l);
  return out;
};
const TWICE = 0.6, STUB = 0.3; // metres: points of a street closer together than that are one, and what is left of one at an end where a lane is cut off, too short to say which way it goes
const STRAIGHT = 0.955; // the cosine: what turns off by less goes straight on
/** How far to the right a lane that leans is after s metres: more and more towards the end. */
const leant = ({ a, b }, s, len) => (a && s < a.far ? a.y * (1 - s / a.far) ** 2 : 0) + (b && len - s < b.far ? b.y * (1 - (len - s) / b.far) ** 2 : 0);
/** The same line, leaning at its ends. */
function leaning(pts, lean) {
  const cum = [0], all = [];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = cum.at(-1);
  for (let i = 1; i < pts.length; i++) {
    const l = cum[i] - cum[i - 1] || 1e-6, dx = (pts[i][0] - pts[i - 1][0]) / l, dz = (pts[i][1] - pts[i - 1][1]) / l, n = Math.max(1, Math.ceil(l / 3));
    for (let q = i === 1 ? 0 : 1; q <= n; q++) {
      const t = q / n, s = cum[i - 1] + l * t, y = leant(lean, s, len), near = (lean.a && s < lean.a.far + 3) || (lean.b && len - s < lean.b.far + 3);
      if (near || q === 0 || q === n) all.push([pts[i - 1][0] + dx * l * t - dz * y, pts[i - 1][1] + dz * l * t + dx * y]);
    }
  }
  return all;
}

const MANY = 20000; // pieces of street kept for the next car, before those that nobody drives on are thrown away
const CELL = 80; // metres: nobody looks further than this for whoever may be in the way
const REGARD = 130; // metres: a cab that comes along the street into which somebody wants to turn, see `cuts`
const AFOOT = 40; // metres: whoever crosses the road further away than that stops nobody
const WARY = 90; // metres: nobody minds a cab further away, however fast they are
const NEAR = 380; // metres from a driver: the cars that count as theirs
const FAR = 345; // metres: none comes into being further away
const SIGHT = 300; // metres: nobody sees a car come out of nothing beyond that
const MIRROR = 170; // metres: nor nearer than that behind them or to the side
const CORNER = 200, AROUND = [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]]; // metres: up to where a car that comes into view all at once is noticed, and how far it may have gone by then
const FAST = 6, RIM = 372, STEP = 10; // metres a second from which on the street ahead is filled before one gets there, as far as that, looked at in bits of so many metres
const CLOSE = 45, FARTHER = 120; // metres: beyond that nobody sees whether somebody moves ten times a second or five, or whether it is only every fourth time, which is how often the page hears of them
const TURN = 0.5; // seconds: whoever is next at a junction and has not said so for longer has gone. Longer than from one turn of a far one to the next
export const BLACK = 1001, POLICE = 1002; // looks besides the thousand ordinary ones. None of them is a taxi: every one in town is driven by a player
// Kinds. 0 to 2 are the cars of actors/vehicles.js. TRUCK is the scrap collector's, VAN brings parcels, LORRY has a box behind the cab, REFUSE empties the bins: see `Rubbish` in errands.js.
export const MOTO = 3, TRUCK = 4, VAN = 5, LORRY = 6, REFUSE = 7, BUS = 8, TROLLEY = 9, COACH = 10;
export { LENS };
export const HALF = [0.9, 0.9, 0.9, 0.35, 0.9, 1, 1.12, 1.22, 1.27, 1.27, 1.27]; // half as wide as that
const AXLES = [[1.35, 1.35], [1.35, 1.35], [1.35, 1.35], [0.62, 0.62], [1.35, 1.35], [1.9, 1.55], [2.65, 1.75], [3.15, 1.25], [3.25, 2.65], [3.25, 2.65], [3.25, 2.65]]; // metres from the middle to the front one and to the back one
export const BASE = AXLES.map(([front, back]) => front + back); // from one to the other
const WHEEL = [0.32, 0.32, 0.32, 0.32, 0.31, 0.325, 0.4, 0.48, 0.48, 0.48, 0.48]; // their size
export const spun = (c, way) => way / (WHEEL[c.kind] || 0.32);
export const USUAL = 90; // cars around one driver in the centre at an ordinary hour, on a good computer and for everybody on the city's streets
// How many of them belong to a metre of lane, by the class of the street: most of the traffic is on the avenues.
const CROWD = [1 / 48, 1 / 48, 1 / 60, 1 / 95, 1 / 260], CALM = 0.35; // and of that in the grounds of a university
let asked = 0; // for `mains`, one for all: several of these may share a map
const crowd = (e) => CROWD[e.cls] * (e.quiet ? CALM : 1);
const MORE = 1.25; // times as many as belong to them, at most, while those left behind are not gone yet
const CENTRE = 130; // so many come together around a driver in the centre
const SPURNED = 0.6; // how much emptier a lane that only turns off has to be than one that goes straight on, for somebody who could take either
const BUSES = 0.07; // no more of them than this may be buses, or nobody gets through

/** Is it as long as a bus? Those keep to their own streets and lanes. */
const long = (kind) => kind >= BUS;
const id = (e, dir) => (dir > 0 ? e.i : -1 - e.i);
// Now and then somebody stops at the kerb with the hazard lights on, «ένα λεπτό μόνο». In `halt`: on the way there, standing, or waiting for a chance to get out again.
const PULL = 1, REST = 2, OUT = 3;
export const BOTH = 2; // in `blink`: the hazard lights
const APART = 250; // metres between two of them, so that they never close a street together
const RANK = 45; // metres from a taxi rank within which none of them stops
const PAST = 2.1; // metres that the middle of a car needs from one side of a one-way street to the other, or nobody gets past them (see `room`): not where others are parked half on the pavement
// Buses do nearly the same at their stops, without the hazard lights: right to get in, left to get out, and nobody can honk them away.
const SLANT = 0.09, INTO = 0.07; // how far to the side a long one goes with every metre, or its nose would be out over the kerb and its tail in the next lane, and how much of that it counts on when it sees how close to the kerb it still gets
const NOSES = 25; // metres between the noses of two who stand on both sides of a street with one lane each way. Whoever goes round the one has to be back in the lane before the other
const STAY = [8, 20], AGAIN = 60, GENTLE = 2.4, NONE = []; // seconds that they stand there, metres to the next stop that they need, for some have a pole for every line, and twice how hard they brake for it
const NEXT_BINS = 70, CRAWLS = 0.42, ROUNDS = [0.05, 0.25, 0.7, 1.5, 2]; // metres from one stop of the refuse lorry to the next, how fast it is for the street, and how much it likes each class of them
const SOON = 40; // seconds: a tram that comes before a queue has had its green
const SQUEEZE = 8; // seconds that somebody has to get past another who waited for them just as they did
const RING = 45; // seconds: when they still wait for each other after that there are more than two of them, in a ring, and it no longer matters whose turn it is
const JAMMED = [90, 300], FAINT = 120; // seconds that a car has stood until it may go where a house hides it, and where it is only this many metres away or more
const HELD = 3; // seconds that somebody who stands in one junction leaves the next one to those whose turn it is
const ROUND = 185, SQUARE = 300; // metres: round less than that is a roundabout, or a square like one. A longer one has to be one street all the way round, or half of the blocks of the city would be one
const LEAVE = 12; // so much more somebody in one likes a street that leads out of it
const HALVES = 20, ACROSS = 0.08; // metres between the two halves of an avenue, and how many of the usual cars turn left across the other half at lights. It has green as well and there is no room to wait in between, so each of them stops every lane of it: most go another way
const ENOUGH = 20; // seconds, and up to ten more, until somebody who cannot get into a street has had enough of it and takes another
const EASE = 2.5; // m/s2: how hard one brakes to get some room again behind somebody who is no slower
const AHEAD = 0.7; // seconds: where a cab will be by then is in the way already
const SHOCK = 2.5, SORE = 8; // seconds: whoever is run into stands for so long, and drives on although the cab still pushes. Every touch used to begin it anew, so the car before a driver who kept the gas on at a red light stood through every green (27 Dec 2026). And for as long as that it minds no other touch
const COMES = 32, BESIDE = 9, PARTS = 6; // metres behind them within which a cab wants to get past two that drive side by side, how far apart those are at most, and for how many seconds they make a way for it, see `parting`
const GRAZE = 0.5; // metres: so far somebody pushes a cab aside that has been leaning on it for longer than that
const HEADS = 90, CHASED = 8, LETS = 1.2; // metres ahead within which a motorcycle thinks of its next turn, how close behind it a cab is that wants to get past, and a second of its way more, and how far from the middle of its lane it then rides
const ASIDE = 5; // seconds that a motorcycle waits beside somebody for room to get back into its lane
const BERTH = 0.35; // metres that whoever moves over leaves between itself and a cab
const NEWS = 0.5; // seconds: we hear a moment late where a cab is, and its driver sees the others where they were a moment ago. So for them it is that much further on than for us, and who comes in half a length ahead of it here comes in on top of it there
const RED = 30; // seconds: nobody stands at a light for longer, unless its green did not do them any good
const LOST = 50, LAPSES = 50, KEEPS = 24; // seconds that somebody has queued at a light who has had green and could not go, for how long they are remembered after that, a little more than from one green to the next, and how many metres are kept for them at most
const DRAW = 10; // so much counts a lane with an alcohol test in it, whatever its street: about as much as five hundred metres of an avenue
const MEEK = 30; // seconds that they wait in a small street for a gap in the traffic of an avenue, before somebody there lets them in
const PATIENCE = 25; // seconds that they stay behind a cab which does not move on in the queue of an alcohol test
const CALL = 25, OFTEN = 8; // from how many metres behind they hear a horn, and within how many seconds three honks make them go

export class Flow {
  /** usual: how many there are around one driver at an ordinary hour. */
  constructor(nav, usual) {
    Object.assign(this, { nav, usual });
    this.thin = 1; // less than that when the computer cannot take them all
    this.rush = 1e9; // how many tries at once for the cars around somebody who has just got here, and how many times
    this.turns = 4;
    this.until = Infinity; // not after this moment
    this.surveys = 0; // how many drivers may still have their streets looked up again in this step
    this.thrift = false; // whoever is far from every driver, or stands, is worked out less often
    this.quick = false; // the newer code, in the cities that try it (quick in lib/settings.ts)
    this.beat = this.born = 0;
    this.cars = [];
    this.cabs = []; // driven by people: everybody here has to mind them
    this.part = null; // { mine(e, dir), end(e, dir), holds(z), away(p), mark(p, wide) }: the streets that this one looks after, if several share the city, see server/quarter.ts
    this.guests = []; // the cars of the others that are near ours: ours mind them, and somebody else drives them
    this.halts = []; // who stops at the kerb, or is about to
    this.called = []; // the buses that stand at a stop
    this.courses = { beat: -1, of: new Map() }; // where the cabs are heading at this beat, see `course`
    this.solid = []; // what one has to go round if it stands: the cabs, and those at the kerb
    this.time = 0;
    this.pieces = new Map();
    this.many = MANY;
    this.dues = new Map(); // lane -> who had green, could not get into it for want of room, and has it kept for them: see `due`
    this.boxes = new Map(); // node -> cars allowed into the junction
    this.touched = [];
    this.bends = new Array(nav.nodes.length).fill(null); // of every junction the ways through it that somebody is on
    this.onHonk = null;
    this.people = null; // { walkers }: those who are `on` a crossing
    this.cells = new Squares(CELL); // which cars are in which square of the city
    this.sorted = false; // is that so at this moment?
    this.nine = new Squares(CELL); // the same for a square and the eight around it, as far as anybody has asked
    this.eyes = new Squares(NEAR); // the drivers who may see a place
    // what everybody has to mind besides whoever is ahead in the lane: the cabs, the cars that are not in the middle of theirs, and those at the kerb
    (this.wary = new Squares(WARY)), (this.fast = new Squares(REGARD)), (this.odd = new Squares(CELL)), (this.still = new Squares(CELL)), (this.afoot = new Squares(AFOOT));
  }
  /** The streets that have traffic of their own in a square of the city, each once, in the order of nav.hash. That one holds every bit of every alley: to go through all of them for each driver is a lot of work. */
  mains(x0, z0, x1, z1) {
    if (!this.grid) {
      const { hash } = this.nav;
      this.grid = new Hash(hash.s);
      for (const [k, l] of hash.m) {
        const es = new Set(l.map((v) => v.e).filter((e) => e.main && e.cls <= 4 && e.len >= 12));
        if (es.size) this.grid.m.set(k, [...es]);
      }
    }
    // as Hash.query, but without a Set: a street that is in twenty squares was put into one twenty times, for every driver
    const { m, s } = this.grid, out = [], now = ++asked, i1 = Math.floor(x1 / s), j1 = Math.floor(z1 / s);
    for (let i = Math.floor(x0 / s); i <= i1; i++) for (let j = Math.floor(z0 / s); j <= j1; j++) {
      const l = m.get(i * 100003 + j);
      if (l) for (const e of l) if (e.asked !== now) (e.asked = now), out.push(e);
    }
    return out;
  }
  /** Is it up to us who drives towards the end of this street, and who may cross the junction there? */
  mine(e, dir) {
    return !this.part || this.part.mine(e, dir);
  }
  /** Is it up to us what happens around this driver now and then? */
  home(p) {
    return !this.part || this.part.holds(p.z);
  }
  /** Notes where everybody is. */
  sort() {
    if (this.quick && !(this.cells instanceof Places)) this.quicken();
    this.cells.clear();
    this.nine?.clear();
    for (const c of this.cars) this.cells.put(c);
    for (const c of this.guests) this.cells.put(c);
    this.sorted = true;
  }
  quicken() {
    (this.cells = new Places(CELL, 4096)), (this.nine = null);
    for (const [k, size] of [['eyes', NEAR], ['wary', WARY], ['fast', REGARD], ['odd', CELL], ['still', CELL], ['afoot', AFOOT]]) this[k] = new Places(size);
    (this.aside = []), (this.kerbs = []), (this.nav.quick = true);
  }
  /** Calls f with every car that may be within r metres of a place, as they were noted last. */
  eachNear(x, z, r, f) {
    if (!this.nine) return this.cells.each(x, z, r, f);
    const i1 = Math.floor((x + r) / CELL), j1 = Math.floor((z + r) / CELL);
    for (let i = Math.floor((x - r) / CELL); i <= i1; i++) for (let j = Math.floor((z - r) / CELL); j <= j1; j++) this.cells.get(i, j)?.forEach(f);
  }
  /** The cars in the square of a place and in the eight around it. */
  around(x, z) {
    if (!this.nine) return this.cells.nine(Math.floor(x / CELL), Math.floor(z / CELL), false);
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), known = this.nine.get(i, j);
    if (known) return known;
    const near = this.nine.list(i, j);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      const l = this.cells.get(a, b);
      if (l) for (const c of l) near.push(c);
    }
    return near;
  }

  // ---------------------------------------------------------------- paths
  /** These streets are no longer here (pieces.js). */
  forget(gone) {
    this.grid = this.known = null;
    for (const [key, p] of this.pieces) if ([p.e, p.from?.e, p.to?.e].some((e) => gone.has(e))) this.pieces.delete(key);
  }
  /** Is a street that this car is on, or about to take, no longer here? On a page they go one at a time, and `forget` hears of it only when all of a piece are gone. That is far from the cab, but a cab that is put
      somewhere else leaves cars behind that drive on for some pictures. */
  lost(c) {
    const { edges, grown } = this.nav;
    if (grown) for (let i = c.i; i < c.route.length; i++) { const P = c.route[i]; if (P.lane && edges[P.e.i] !== P.e) return true; }
    return false;
  }
  /** How far before a node the lane ends and the turning curve begins. */
  trim(e, n) {
    const N = this.nav.nodes[n];
    return Math.min(N.deg > 2 ? N.hw + 2.3 : 3.6, e.len * 0.36);
  }
  lane(e, dir, k) {
    const key = `${e.i}:${dir}:${k}`;
    let p = this.pieces.get(key);
    if (p) return p;
    const against = dir < 0 && e.one, to = dir > 0 ? e.b : e.a, bare = this.bare(e, dir, k), lean = against || this.nav.grown ? null : this.lean(e, dir, k, bare); // on a page the next street may not be there yet
    p = new Piece(lean ? leaning(bare, lean) : bare, { key, e, dir, k, node: to, lane: true, v: e.speed / 3.6, lean });
    const stop = e.stop?.[dir];
    p.sig = stop ? { s: p.len + this.trim(e, to) - (e.len - stop.s), cl: stop.cl, ph: stop.lights?.[k] ?? stop.ph } : null;
    const N = this.nav.nodes[to];
    if (against && N.cl && p.len > 14) p.sig = { s: Math.max(p.len - (N.deg > 2 ? 5 : 1.6), 0.5), cl: N.cl, ph: this.nav.shown(N.cl, this.nav.phase(N, ...p.at(p.len, [0, 0, 0, 0]).slice(2))) }; // the map knows no lights for those who come the other way. On a short bit nobody can wait: whoever cannot get across both ends of it stays before it
    p.tracks = this.nav.trams?.across(p) ?? null;
    p.shy = this.nav.trams?.beside(p) ?? null;
    p.quays = null; // worked out when a bus first asks
    this.pieces.set(key, p);
    return p;
  }
  /** Lanes of other streets that come to the same junction at so narrow an angle that they lie over this one before they get there, as where a slip road joins a big one:
      { key, here, there } with how many metres before its end that begins in this lane, and in the other. */
  joins(L) {
    const { grown } = this.nav;
    if (L.with && L.withAt === grown) return L.with;
    const N = this.nav.nodes[L.node], out = [], p = [0, 0, 0, 0];
    if (!N) return out; // on a page: its street is just being taken away, or the junction is not here yet
    (L.with = out), (L.withAt = grown); // on a page the other street may come in later
    if (N.deg < 3) return out;
    const [, , dx, dz] = L.at(L.len, p);
    for (const e of N.all) if (e !== L.e && e.main && e.cls <= 4) for (const dir of e.one ? [1] : [1, -1]) {
      if ((dir > 0 ? e.b : e.a) !== L.node) continue;
      const [, , x, z] = tip(this.nav, e, dir, true);
      if (dx * x + dz * z < ALONG) continue;
      for (let k = 0, { n } = this.lanes(e, dir); k < n; k++) {
        const M = this.lane(e, dir, k);
        let here = 0, there = 0;
        for (let s = L.len; s > 0; s -= 2) {
          const [px, pz] = L.at(s, p), at = nearestOn(M, px, pz);
          if (at.d > NEXT) break;
          if (at.d < OVER) (here = L.len - s), (there = M.len - at.s);
        }
        if (here > 1) out.push({ key: M.key, here, there });
      }
    }
    return out;
  }
  /** The line of a lane as the map has it: the middle of the street moved sideways. */
  bare(e, dir, k) {
    const off = (dir < 0 && e.one ? e.contra : (dir > 0 ? e.fwd : e.bwd)[k]) ?? 0, line = tidy(e.pts), src = dir > 0 ? line : [...line].reverse(), from = dir > 0 ? e.a : e.b, to = dir > 0 ? e.b : e.a;
    const pts = src.map((q, i) => {
      const a = src[Math.max(0, i - 1)], b = src[Math.min(src.length - 1, i + 1)];
      const u = [q[0] - a[0], q[1] - a[1]], v = [b[0] - q[0], b[1] - q[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
      const d = [(lu ? u[0] / lu : 0) + (lv ? v[0] / lv : 0), (lu ? u[1] / lu : 0) + (lv ? v[1] / lv : 0)], l = Math.hypot(...d) || 1;
      const mitre = Math.min(1.6, lu && lv ? 2 / l : 1);
      return [q[0] - (d[1] / l) * off * mitre, q[1] + (d[0] / l) * off * mitre];
    });
    return this.round(this.cut(pts, this.trim(e, from), this.trim(e, to)));
  }
  /** Where one street goes over into the next, their lanes seldom meet: the map has every street as wide as it is there, and its lanes in the middle of that. They are up to three metres beside each other, and whoever made up for that
      within the few metres between the two looked as if they had lost their way. So a lane leans over to the one that goes on from it, long before it ends, and that one comes towards it: { a, b } with how far to the right it is
      by its beginning and by its end, and over how many metres. Null for one that is right as it is. */
  lean(e, dir, k, pts) {
    const at = (n, ends) => {
      // of all lanes that go straight on, the nearest
      const mine = brink(pts, ends), next = (from, ends, me) => beyond(from, ends, me).reduce((best, o) => (best && Math.abs(best.s) < Math.abs(o.s) + 0.01 ? best : o), null), beyond = (from, ends, me) => {
        const all = [];
        for (const o of this.nav.nodes[n].all) if (o !== me.e && o.main && o.cls <= 4) for (const d of o.one ? [1] : [1, -1]) if ((d > 0 ? o.b : o.a) === n !== ends) for (let { lo: q, n: most } = this.lanes(o, d); q < most; q++) {
          if (!(ends ? this.pair(me.e, me.dir, me.k, o, d, q) : this.pair(o, d, q, me.e, me.dir, me.k))) continue;
          const line = this.bare(o, d, q), j = joint(ends ? from : brink(line, true), ends ? brink(line, false) : from);
          if (j) all.push({ ...j, e: o, dir: d, k: q, len: lengthOf(line) });
        }
        return all;
      };
      const on = next(mine, ends, { e, dir, k });
      if (!on || Math.abs(on.s) < 0.25) return null;
      const from = (o) => { const b = next(brink(this.bare(o.e, o.dir, o.k), !ends), !ends, o); return b && b.e === e && b.dir === dir && b.k === k; }, both = from(on);
      if (!both && beyond(mine, ends, { e, dir, k }).some(from)) return null; // that one goes on from another, and another from this one
      // half of it each, as far as there is room for that in both
      const room = (o, d, q, right) => { // how far this lane can move
        const [lo, hi] = d > 0 ? o.free : [-o.free[1], -o.free[0]], off = (d > 0 ? o.fwd : o.bwd)[q];
        const cars = o.kerbside ? 0.45 : 0; // not all of them are parked as close to the kerb as the map thinks
        return Math.max(0, right ? hi - cars - off : off - (o.one ? lo + cars : Math.max(lo, ((d > 0 ? 1 : -1) * (o.fwd[0] - o.bwd[0])) / 2 + 1.05)));
      };
      const far = (len) => Math.min(LEAN, len * 0.45), D = far(lengthOf(pts)), E = far(on.len), s = on.s, all = Math.abs(s), ahead = ends ? s > 0 : s < 0, r1 = room(e, dir, k, ahead), r2 = both ? room(on.e, on.dir, on.k, !ahead) : 0;
      // the bit between them is as slanting as the ends are, and makes up for some of it too
      const c1 = 1 + on.d / D, c2 = 1 + on.d / E;
      let y1 = Math.min(r1, all / (c1 + c2));
      const y2 = Math.min(r2, (all - y1 * c1) / c2);
      y1 = Math.min(r1, (all - y2 * c2) / c1, both ? 9 : 1); // one that ends, or begins, has another lane beside it, and somebody in that
      return y1 > 0.05 ? { y: (ahead ? 1 : -1) * y1, far: D } : null;
    };
    const a = at(dir > 0 ? e.a : e.b, false), b = at(dir > 0 ? e.b : e.a, true);
    return a || b ? { a, b } : null;
  }
  /** Before a junction a street is often a lane wider, for those who turn off there. The ones that go straight on have a lane each beyond it, in the same order, and none of the others leads there: may lane k go on into lane q of the street o?
      By the nearest one two of three went into the same lane, a car at a time, and the lane beside it stayed empty. */
  pair(e, dir, k, o, d, q) {
    const own = this.heir(e, dir, k, o, d);
    return own === null || own === q;
  }
  /** Which lane that is. Null: any, -1: none. */
  heir(e, dir, k, o, d) {
    const { lo, hi } = this.lanes(e, dir), m = this.lanes(o, d), more = hi - lo - (m.hi - m.lo);
    if (more <= 0 || k > hi) return null;
    const node = dir > 0 ? e.b : e.a, ways = this.ways({ e, dir, node }), right = ways.includes(1), left = ways.includes(-1);
    if (ways.fork || (!right && !left)) return null;
    const [x, z, dx, dz] = tip(this.nav, e, dir, true), [ox, oz, ex, ez] = tip(this.nav, o, d), first = right ? (left ? 1 : 0) : more; // so many turn off to the left
    if (dx * ex + dz * ez <= 0.75) return null;
    const cx = dx + ex, cz = dz + ez, aside = (cx * (oz - z) - cz * (ox - x)) / Math.hypot(cx, cz) + (d > 0 ? o.fwd : o.bwd)[m.lo] - (dir > 0 ? e.fwd : e.bwd)[lo + first];
    if (Math.abs(aside) > 2.9) return null; // a whole lane aside, as where the lane straight ahead is for buses: that would be a swerve for all of them
    const at = k - lo - first;
    return at >= 0 && at <= m.hi - m.lo ? m.lo + at : -1;
  }
  /** Bends in the map are drawn as corners; nobody drives like that. */
  round(pts) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
      const ang = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])), r = Math.min(2 + ang * 4, lu * 0.46, lv * 0.46);
      if (ang < 0.12 || r < 0.4) { out.push(b); continue; }
      const n = Math.min(7, 2 + Math.ceil(ang * 4));
      for (let k = 0; k <= n; k++) {
        const t = k / n, w = 1 - t, p = [b[0] - (u[0] / lu) * r, b[1] - (u[1] / lu) * r], q = [b[0] + (v[0] / lv) * r, b[1] + (v[1] / lv) * r];
        out.push([w * w * p[0] + 2 * w * t * b[0] + t * t * q[0], w * w * p[1] + 2 * w * t * b[1] + t * t * q[1]]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  cut(pts, a, b) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = cum[cum.length - 1];
    b = L - b;
    if (b - a < 0.6) (a = L / 2 - 0.3), (b = L / 2 + 0.3);
    const at = (s) => {
      let k = 1;
      while (k < pts.length - 1 && cum[k] < s) k++;
      const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
      return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t];
    };
    return [at(a), ...pts.filter((_, i) => cum[i] > a + STUB && cum[i] < b - STUB), at(b)];
  }
  turn(A, B) {
    const key = `${A.key}>${B.key}`;
    let p = this.pieces.get(key);
    if (p) return p;
    const a = A.at(A.len, [0, 0, 0, 0]), b = B.at(0, [0, 0, 0, 0]), dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz);
    const cross = a[2] * b[3] - a[3] * b[2], dot = a[2] * b[2] + a[3] * b[3], ang = Math.atan2(cross, dot), bow = Math.abs(ang), pts = [];
    // the two lanes, drawn on, meet so many metres after the one and before the other. The bend takes the shorter of these from both, and the rest is straight: any other way it would be tighter somewhere
    const la = (dx * b[3] - dz * b[2]) / cross, lb = (a[2] * dz - a[3] * dx) / cross, leg = Math.min(la, lb), arc = bow > 0.35 && bow < 2.4 && leg > 1, radius = arc ? leg / Math.tan(bow / 2) : 0;
    const k = arc ? (4 / 3) * Math.tan(bow / 4) * radius : d * 0.42, sa = arc ? la - leg : 0, sb = arc ? lb - leg : 0;
    const P = [[a[0] + a[2] * sa, a[1] + a[3] * sa], [a[0] + a[2] * (sa + k), a[1] + a[3] * (sa + k)], [b[0] - b[2] * (sb + k), b[1] - b[3] * (sb + k)], [b[0] - b[2] * sb, b[1] - b[3] * sb]];
    if (sa > 0.3) pts.push([a[0], a[1]]);
    const n = Math.max(3, Math.min(16, Math.ceil(arc ? Math.max((radius * bow) / 1.4, bow * 8) : d / 1.4)));
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t, c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      pts.push([0, 1].map((q) => c[0] * P[0][q] + c[1] * P[1][q] + c[2] * P[2][q] + c[3] * P[3][q]));
    }
    if (sb > 0.3) pts.push([b[0], b[1]]);
    p = new Piece(pts, { key, from: A, to: B, node: A.node, lane: false, ang, v: Math.min(A.v, B.v, bow > 0.35 ? Math.max(3.4, arc ? Math.sqrt(2.6 * radius) : Math.sqrt((2.3 * d) / bow)) : 99) });
    p.jog = joint([a[0], a[1], a[2], a[3]], b)?.s ?? 0; // how far beside the end of the one the other begins
    p.slow = [];
    p.wide = d / (2 * Math.sin(Math.max(bow, 0.02) / 2)); // the radius
    p.hits = new Map();
    p.waves = new Map(); // see `wavy`
    const a1 = this.lanes(A.e, A.dir), b1 = this.lanes(B.e, B.dir);
    p.tracks = this.nav.trams?.across(p) ?? null;
    p.shy = this.nav.trams?.beside(p) ?? null;
    p.merge = this.nav.nodes[A.node].deg <= 2 && (a1.n - a1.lo > b1.n - b1.lo || a1.hi - a1.lo > b1.hi - b1.lo); // fewer lanes from here on
    this.pieces.set(key, p);
    return p;
  }
  /** Will o, on its way q through a junction, be out of the way of c by the time that one gets there on p? dist: metres from the nose of c to where p begins. Whoever waited until the other had left the junction altogether stood there for seconds more, and by then the next one was coming. */
  gone(o, q, c, p, dist) {
    let i = o.i, s = o.s;
    if (o.route[i] !== q) {
      const at = o.route.indexOf(q);
      if (at < 0 || at > i) return false; // it is still on the way there
      while (i > at) s += o.route[--i].len;
    }
    let m = (q.over ??= new Map()).get(p);
    if (!m) q.over.set(p, (m = q.to === p.to ? [q.len, p.len] : this.meet(q, p)));
    const rest = m[0] - s + o.len / 2 + (o.len > 7 ? 2 : 0.5), way = Math.max(dist, 0) + m[1]; // until its tail is past the place, and until our nose is there
    if (q.to === p.to) return o.v > 2 && o.v > c.v - 1 && rest + 3 < way; // into the same lane: it goes in behind it
    return rest < 0 || (o.v > 2.5 && rest / o.v + 0.8 < (Math.sqrt(c.v * c.v + 3.6 * way) - c.v) / 1.8);
  }
  /** Two ways that cross: how far along the one the place where they do ends, and how far along the other it begins. */
  meet(q, p) {
    const near = (a, l) => l.some((b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 < 9), end = q.pts.findLastIndex((a) => near(a, p.pts)), first = p.pts.findIndex((a) => near(a, q.pts));
    return [end < 0 ? q.len : q.cum[Math.min(end + 1, q.pts.length - 1)], first < 0 ? 0 : p.cum[Math.max(first - 1, 0)]];
  }
  /** Do two who go through the same junction on these curves get in each other's way? Two lanes that go on beside each other are often as narrow in the junction as before it: there it depends on how wide the two of them are. */
  clash(p, q, c, o) {
    if (p === q || p.from === q.from) return false;
    let far = p.hits.get(q);
    if (far === undefined) {
      const A = p.from, B = q.from, C = p.to, D = q.to, abreast = A.e === B.e && A.dir === B.dir && C.e === D.e && C.dir === D.dir && C !== D && A.k < B.k === C.k < D.k;
      const near = C === D ? 0 : Math.sqrt(p.pts.reduce((m, a) => q.pts.reduce((m, b) => Math.min(m, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2), m), 1e9));
      far = abreast ? near : near < 2.3 ? 0 : 9;
      p.hits.set(q, far);
      q.hits.set(p, far);
    }
    return far < c.hw + o.hw;
  }

  /** How many lanes there are, the first of them that is not for buses from the other side, and the last one that is for everybody. */
  lanes(e, dir) {
    const L = (e.ways ??= {})[dir];
    if (L) return L;
    const n = dir < 0 && e.one ? (e.contra === null ? 0 : 1) : (dir > 0 ? e.fwd : e.bwd).length;
    const { ways } = lanesOf(e, dir) || {}, lo = Math.max(dir > 0 && e.contra !== null ? 1 : 0, ways ? ways.findIndex((w) => !(w & KEPT)) : 0), own = n > 1 && e.bus & (dir > 0 ? 1 : 2) && !(dir < 0 && e.one) ? n - 1 : -1;
    return (e.ways[dir] = { n, lo, own, hi: Math.max(lo, own < 0 ? n - 1 : own - 1) });
  }
  /** Does a bus fit in there? wired: a trolley, which needs its wires. */
  fits(e, dir, wired) {
    if (!e.main || e.cls > 4 || (wired ? !e.wire : e.cls > 2 && !e.wire && !e.bus) || !this.lanes(e, dir).n) return false;
    const room = e.free[1] - e.free[0] + 2;
    return e.one ? room > 3.5 : room > (parked(e.kerbside) || parked(e.kerbleft) ? 5.3 : 6.3); // beside cars half on the pavement they come through slowly, as real ones do
  }
  /** How far a bus that is in this street can still go, up to 700 metres, and the same for a trolley under its wires. 0 where it would sooner or later come to a street with no way out for it. */
  reach(e, dir, wired) {
    const far = (this.far ??= [this.measure(0), this.measure(1)])[wired ? 1 : 0], k = id(e, dir);
    return this.dead?.[wired ? 2 : 1].has(k) ? 0 : far.get(k) || 0;
  }
  /** Where a bus can go on from the end of a street. */
  rides(e, dir, wired) {
    const { nav } = this, [, , dx, dz] = tip(nav, e, dir, true);
    return this.onward(e, dir).filter((o) => o.e !== e && this.fits(o.e, o.dir, wired) && (([, , x, z]) => dx * x + dz * z)(tip(nav, o.e, o.dir)) > -0.4).map((o) => id(o.e, o.dir));
  }
  measure(wired) {
    const { nav } = this, far = new Map(), all = [];
    for (const e of nav.edges) for (const dir of [1, -1]) if (this.fits(e, dir, wired)) all.push({ e, dir, key: id(e, dir), on: null });
    for (const w of all) {
      far.set(w.key, w.e.len);
      w.on = this.rides(w.e, w.dir, wired);
    }
    for (let more = true; more; ) {
      more = false;
      for (const w of all) if (far.get(w.key) && !w.on.some((o) => far.get(o))) far.set(w.key, 0), (more = true);
    }
    for (let k = 0, more = true; more && k < 80; k++) {
      more = false;
      for (const w of all) if (far.get(w.key)) {
        let best = 0;
        for (const o of w.on) best = Math.max(best, far.get(o));
        const d = Math.min(700, w.e.len + best);
        if (d > far.get(w.key) + 0.5) far.set(w.key, d), (more = true);
      }
    }
    return far;
  }
  /** The streets one may take at the end of this one, for a bus with those against the others. */
  onward(e, dir) {
    const N = this.nav.nodes[dir > 0 ? e.b : e.a];
    return N.buses ? [...N.out, ...N.buses] : N.out;
  }
  /** Where a bus goes next: on along its line, in its own lane or by the kerb, and never round a corner that is too tight for it. */
  line(L, c) {
    const wired = c.kind === TROLLEY, [, , dx, dz] = tip(this.nav, L.e, L.dir, true), marked = this.marked(L, c);
    let best = null, bw = 0;
    // where the arrows of its lane lead, if there is a way for it. A trolley goes against them rather than where it has no wires
    for (const [w, led] of [[wired, marked], [wired, null], [false, marked], [false, null]]) {
      for (const o of this.onward(L.e, L.dir)) {
        if (o.e === L.e || !this.reach(o.e, o.dir, w) || (led && !led.some((x) => x.e === o.e && x.dir === o.dir))) continue;
        const [, , ox, oz] = tip(this.nav, o.e, o.dir), dot = dx * ox + dz * oz, { n, own, lo } = this.lanes(o.e, o.dir);
        if (dot < -0.4) continue;
        let M = this.lane(o.e, o.dir, own < 0 ? this.keeps(L, o, c) : own), t = this.turn(L, M);
        if (dx * oz - dz * ox > 0.5 && t.wide < 6 && n - 1 > lo) (M = this.lane(o.e, o.dir, n - 2)), (t = this.turn(L, M)); // to the right it needs the second lane as well
        const v = (0.2 + Math.random()) * (dot > 0.75 ? 3 : 1) * (o.e.name === L.e.name ? 2 : 1) * Math.min(1, this.reach(o.e, o.dir, w) / 300) * (t.wide < 5 ? 0.02 : 1) * (c.shun === id(o.e, o.dir) ? 0.003 : 1) * this.leaves(L, o, dot);
        if (v > bw) (bw = v), (best = M);
      }
      if (best) return best;
    }
    return null;
  }
  /** Does a bus stop in this street? */
  calls({ e, dir }, c) {
    const { n } = this.lanes(e, dir);
    return n > 0 && c.kind !== COACH && this.quays(this.lane(e, dir, n - 1)).some((q) => (c.kind === TROLLEY ? q.wired : q.bus));
  }
  /** Is q the way straight on from o? */
  straight(o, q) {
    const [, , x, z] = tip(this.nav, o.e, o.dir, true), [, , u, w] = tip(this.nav, q.e, q.dir);
    return x * u + z * w > 0.9;
  }
  /** Which lane of the street o a bus takes that comes straight on from L: the one by the kerb if it stops there or in the next one, or if that is where its own goes on. Where a street gets a lane more for a while, for those who turn off,
      it stays in the one that it is in: it used to swing over to the kerb, and back again a few metres on. */
  keeps(L, o, c) {
    const { n, lo } = this.lanes(o.e, o.dir), kerb = n - 1, end = brink(L.pts, true), to = (q) => joint(end, brink(this.lane(o.e, o.dir, q).pts, false));
    const by = to(kerb);
    if (kerb === lo || (by && Math.abs(by.s) < ASTEP)) return kerb;
    if (by && Math.abs(by.s) < FARTHEST && (this.calls(o, c) || this.onward(o.e, o.dir).some((q) => q.e !== o.e && this.calls(q, c) && this.straight(o, q)))) return kerb;
    let best = kerb, least = by ? Math.abs(by.s) - 0.3 : 9; // none: it is too far to the side for a bus to get there in one go
    for (let q = kerb - 1; q >= lo; q--) { const j = to(q); if (j && Math.abs(j.s) < least) (least = Math.abs(j.s)), (best = q); }
    return best;
  }
  /** Picks the next street from a lane: right turns from the right lane, left turns from the left one. */
  after(L, c) {
    const line = long(c.kind) && this.line(L, c);
    if (line) return line; // else it goes on like a car: a page that takes over a bus in the middle of nowhere has to get it out of there
    const { nav } = this, { shut } = nav, inside = shut.has(L.e), trapped = this.dead?.[0].has(id(L.e, L.dir)), { n, lo, hi } = this.lanes(L.e, L.dir), top = c.free ? n - 1 : hi; // inside: its own street is closed, and it has to get out of there, trapped: or it leads nowhere but into a closed one
    const [, , dx, dz] = tip(nav, L.e, L.dir, true);
    let best = null, bw = 0;
    const marked = this.marked(L, c), bend = nav.nodes[L.node].deg <= 2, big = c.kind >= LORRY, rank = { 1: top - L.k, [-1]: L.k - lo }; // how many lanes from the kerb it is, and from the other side
    const ways = this.ways(L), fork = ways.fork;
    // the usual choice first; where that leads nowhere any street will do, and at a dead end one turns round if the street is wide enough
    for (let last = 0; last < 3 && !best; last++) for (const o of nav.nodes[L.node].out) {
      if (last === 2 ? o.e !== L.e || o.e.hw < 4.5 : o.e === L.e || o.e.cls > (last ? 5 : 4) || !o.e.main) continue;
      const [, , ox, oz] = tip(nav, o.e, o.dir), dot = dx * ox + dz * oz, cross = dx * oz - dz * ox;
      if (!last && dot < -0.8 || (!inside && shut.has(o.e) && !(trapped && shut.drains(o.e)))) continue;
      const m = this.lanes(o.e, o.dir);
      if (!m.n || (!last && !this.leads(o.e, o.dir) && !(inside && this.outs?.has(id(o.e, o.dir))))) continue;
      const turn = dot > 0.75 || bend ? 0 : Math.sign(cross); // 1 right, -1 left
      const led = marked?.find((w) => w.e === o.e && w.dir === o.dir);
      if (marked && last < 2 && !led) continue; // the arrows in its lane lead somewhere else
      let w = [2.4, 2.2, 1.7, 1.1, 0.45, 0.2][o.e.cls] * (o.e.name === L.e.name ? 2.6 : 1) * (turn ? 1 : 2);
      // as many lanes may turn as there are for them on the other side, though half of them stay for those who go on
      const end = c.free ? m.n - 1 : m.hi, deep = !turn ? 9 : Math.max(1, Math.min(m.hi - m.lo + 1, ways.some((q) => q > -2 && q !== turn) ? (hi - lo + 1) >> 1 : 9));
      if (turn && !marked && rank[turn] >= deep) w *= 0.01;
      if (dot < -0.45) w *= 0.02; // hardly anybody doubles back
      if (turn < 0 && L.e.cls <= 2 && o.e.len < HALVES && (L.sig || L.e.len < HALVES)) w *= ACROSS;
      if (big && o.e.cls > 3 && o.e.hw < 3.4) w *= 0.05;
      if (c.kind === REFUSE) w *= ROUNDS[o.e.cls] ?? 1;
      // which lane there, and whether it is full: people know where the queues are
      const part = !turn && fork?.get(o.e);
      let k = turn > 0 ? end - rank[1] : turn < 0 ? m.lo + rank[-1] : L.k >= n - 1 ? m.n - 1 : L.k - lo + m.lo;
      if (part) {
        // the street splits: every lane leads to where it points
        const at = ((L.k - lo + 0.5) * fork.all) / (hi - lo + 1) - part[0];
        if (at < 0 || at > part[1]) w *= 0.03;
        k = this.beside(L, o, m.lo + Math.floor(at), m.lo, end);
      } else if (!turn && top - lo > end - m.lo) {
        // fewer lanes over there: those that lead on are next to the ones that turn off
        const at = L.k - lo - (ways.includes(1) ? (ways.includes(-1) ? 1 : 0) : top - lo - (end - m.lo));
        if ((at < 0 || at > end - m.lo) && ways.some((q) => q === 1 || q === -1)) w *= 0.03;
        // the next one over there, and not the one with the same number: that may be on the other side of it, and a few metres on they have to come back
        const own = this.heir(L.e, L.dir, L.k, o.e, o.dir);
        k = own >= 0 && own !== null ? own : this.beside(L, o, k, m.lo, end);
      }
      const many = m.hi - m.lo + 1, few = hi - lo + 1;
      // where several lanes lead there, each has one of its own beyond the junction as long as there are enough: or they all wait for each other while it is green
      if (led?.of > 1) k = led.of > many ? m.lo + Math.floor((led.rank * many) / led.of) : clamp(k, m.lo + led.rank, m.hi - (led.of - 1 - led.rank));
      let q = clamp(k, m.lo, end), full = this.full(o.e, o.dir, q);
      const share = !turn && !part && many > few && this.shares(L, o);
      if (share) {
        // other streets lead straight in there as well, and there are lanes enough for all: each has its own
        const at = clamp(L.k, lo, hi) - lo, ways = lanesOf(o.e, o.dir)?.ways, from = share[0] + Math.floor((at * share[1]) / few), to = share[0] + Math.ceil(((at + 1) * share[1]) / few) - 1;
        full = 1;
        for (let i = from, low = 9; i <= to; i++) {
          const v = this.full(o.e, o.dir, i), by = v + Math.random() * (!ways || !ways[i] || ways[i] & ON ? 0.1 : SPURNED);
          if (by < low) (low = by), (full = v), (q = i);
        }
      } else if (!turn && many > few && lanesOf(o.e, o.dir)) {
        // more lanes from here on, for those who turn off: each of these gets its share of them, and whoever comes takes the emptiest of theirs
        const at = clamp(L.k, lo, hi) - lo, { ways } = lanesOf(o.e, o.dir), none = !ways.some((w) => !w || w & ON), goes = [];
        for (let i = m.lo; i <= end; i++) if (none || !ways[i] || ways[i] & ON) goes.push(i);
        // those that go straight on (or all, where the street ends) are shared out, none to two of them, and the ones that turn off belong to whoever drives at that edge
        const own = goes.length >= few, from = !own ? m.lo + Math.floor((at * many) / few) : at ? goes[Math.floor((at * goes.length) / few)] : m.lo;
        const to = !own ? Math.min(end, m.lo + Math.ceil(((at + 1) * many) / few) - 1) : at < few - 1 ? goes[Math.floor(((at + 1) * goes.length) / few) - 1] : end;
        full = 1;
        for (let i = from, low = 9; i <= to; i++) {
          const v = this.full(o.e, o.dir, i), by = v + Math.random() * (ways[i] & ON ? 0.1 : SPURNED);
          if (by < low) (low = by), (full = v), (q = i);
        }
      } else if (!turn && !part && L.k === top) for (let i = Math.max(m.lo, L.k - lo + m.lo); i <= end; i++) if (this.full(o.e, o.dir, i) < full - 0.15) (full = this.full(o.e, o.dir, i)), (q = i); // more lanes from here on: the one at the edge has the choice
      w *= (0.15 + Math.random()) * (full > 0.7 ? 0.06 : 1 - full);
      if (c.shun === id(o.e, o.dir)) w *= 0.003;
      w *= this.leaves(L, o, dot);
      if (w > bw) (bw = w), (best = { o, k: q });
    }
    return best && this.lane(best.o.e, best.o.dir, best.k);
  }
  /** Where several streets lead straight into the same one, and it has room for the lanes of them all: which of its lanes belong to the one of L, the first and how many. Null elsewhere.
      Everybody used to take the first or the last one: Μεσογείων in Athens begins with six lanes where two avenues of two lanes each come together, four of them stayed empty, and the two avenues crossed each other's way and stood back into the junctions behind them (31 Dec 2026). */
  shares(L, o) {
    const key = `${id(L.e, L.dir)} ${id(o.e, o.dir)}`, known = (this.merges ??= new Map()).get(key);
    if (known !== undefined) return known;
    const { nav } = this, N = nav.nodes[L.node], [, , ox, oz] = tip(nav, o.e, o.dir), m = this.lanes(o.e, o.dir), many = m.hi - m.lo + 1, all = [];
    for (const e of N.all) for (const dir of [1, -1]) {
      const { n, lo, hi } = this.lanes(e, dir);
      if (!n || !e.main || e.cls > 4 || e === o.e || (dir > 0 ? e.b : e.a) !== L.node) continue;
      const [, , dx, dz] = tip(nav, e, dir, true);
      if (dx * ox + dz * oz <= 0.75) continue; // it turns off into there
      const M = this.lane(e, dir, lo), [x, z] = M.pts[M.pts.length - 1];
      all.push({ e, dir, few: hi - lo + 1, w: (z - N.z) * ox - (x - N.x) * oz }); // w: how far to the right it comes in
    }
    const sum = all.reduce((s, a) => s + a.few, 0);
    let share = null;
    if (all.length > 1 && sum <= many) {
      let before = 0;
      for (const a of all.sort((a, b) => a.w - b.w)) {
        const from = Math.floor((before * many) / sum), to = Math.floor(((before += a.few) * many) / sum);
        if (a.e === L.e && a.dir === L.dir) share = [m.lo + from, to - from];
      }
    }
    this.merges.set(key, share);
    return share;
  }
  /** The streets into which the arrows of its lane let it go on at the end of L: those of L, or of the street before the lights if L is one between the two sides of an avenue. Null where nobody knows of any. */
  marked(L, c) {
    const gone = [];
    let P = L;
    for (let { route = [] } = c, i = route.lastIndexOf(L); ; ) {
      const known = lanesOf(P.e, P.dir);
      if (known) {
        const ways = known.ways[P.k] & 7 || 7, all = this.exits(P.e, P.dir), { lo, hi } = this.lanes(P.e, P.dir);
        const on = all.filter((x) => x.way & ways && x.on.length > gone.length && x.on.every((o) => this.serves(o)) && gone.every((g, k) => x.on[k].e === g.e && x.on[k].dir === g.dir)).map((x) => {
          const o = x.on[gone.length];
          if (x.on.length > gone.length + 1) return o;
          const mates = known.ways.flatMap((w, k) => (w & x.way && !(w & KEPT) && k >= lo && k <= hi ? [k] : [])); // all lanes that lead there, without those of the buses
          return { ...o, rank: mates.filter((k) => k < P.k).length, of: mates.length };
        });
        return on.length ? on : null;
      }
      if (i < 2 || P.e.len >= SHORT) return null;
      gone.unshift(P);
      P = route[(i -= 2)];
      if (!P?.lane) return null;
    }
  }
  /** Can other cars take that street at all? Not where the map ends, and not what is closed today: an arrow that leads there says nothing. */
  serves({ e, dir }) {
    return !!e.main && this.leads(e, dir) && !this.nav.shut.has(e);
  }
  /** All ways out of the junction at the end of a street, see turns.js. */
  exits(e, dir) {
    const { grown } = this.nav, of = (e.exits ??= {}); // grown: on a page more of them come in as it drives
    if (!of[dir] || of[dir].grown !== grown) of[dir] = { grown, all: exits(this.nav, e, dir) };
    return of[dir].all;
  }
  /** Into lane k of the next street, unless that takes a swerve: then of its lanes lo to hi the one that goes on from L with the least to the side. */
  beside(L, { e, dir }, k, lo, hi) {
    const end = brink(L.pts, true), to = (q) => joint(end, brink(this.lane(e, dir, q).pts, false)), as = k >= lo && k <= hi && to(k);
    if (as && Math.abs(as.s) < as.d * 0.2) return k;
    for (let q = lo, off = 1e9; q <= hi; q++) {
      const g = to(q);
      if (g && Math.abs(g.s) < off - 0.05) (off = Math.abs(g.s)), (k = q);
    }
    return k;
  }
  /** Can a car that is in this street drive on for ever, or does it only lead to the end of a dead end? */
  leads(e, dir) {
    if (!this.open) atOnce(this.opening());
    return this.open.has(id(e, dir)) && !this.dead?.[0].has(id(e, dir));
  }
  *opening() {
    if (this.nav.open) return void Object.assign(this, { open: this.nav.open, far: this.nav.far }); // worked out when the map was cut into pieces: no page has all of it
    const on = new Map(), open = new Set();
    let n = 0;
    for (const e of this.nav.edges) {
      if (e.main && e.cls <= 4) for (const dir of e.one ? [1] : [1, -1]) open.add(id(e, dir)), on.set(id(e, dir), this.goes(e, dir));
      if (++n % 200 === 0) yield;
    }
    for (let more = true; more; yield) {
      more = false;
      for (const [k, out] of on) if (open.has(k) && !out.some((o) => open.has(o))) open.delete(k), (more = true);
    }
    this.open = open;
  }
  /** Where a car can go on from the end of a street, without turning round. */
  goes(e, dir) {
    const { nav } = this, [, , dx, dz] = tip(nav, e, dir, true);
    return nav.nodes[dir > 0 ? e.b : e.a].out.filter((o) => o.e !== e && o.e.main && o.e.cls <= 4 && (([, , x, z]) => dx * x + dz * z)(tip(nav, o.e, o.dir)) >= -0.8).map((o) => id(o.e, o.dir));
  }

  // ---------------------------------------------------------------- closed streets, see shut.js
  /** A street has just closed or opened: whoever is on the way into it takes another one, and whoever stands at the kerb in it has to go. */
  detour() {
    const { shut } = this.nav;
    if (shut.turn === this.turned && this.nav.grown === this.grown) return;
    (this.turned = shut.turn), (this.grown = this.nav.grown); // on a page streets come and go
    if (!shut.edges.size) return void (this.dead = this.outs = null);
    this.leads(shut.on[0].way[0].e, 1), this.reach(shut.on[0].way[0].e, 1); // works them all out, if nobody has asked yet
    this.dead = [this.blind((k) => this.open.has(k), (e, dir) => this.goes(e, dir)), ...[0, 1].map((w) => this.blind((k) => this.far[w].get(k) > 0, (e, dir) => this.rides(e, dir, w)))];
    // whoever is inside may also drive on in it, as long as that leads out somewhere: if all had to turn off at the first corner they would block each other there
    const inside = [...shut.edges].flatMap((e) => (e.one ? [1] : [1, -1]).map((dir) => [id(e, dir), this.goes(e, dir)]));
    this.outs = new Set();
    for (let n = -1; n < this.outs.size; ) (n = this.outs.size), inside.forEach(([k, on]) => on.some((o) => this.outs.has(o) || (this.open.has(o) && !this.dead[0].has(o))) && this.outs.add(k));
    for (const c of this.cars) {
      if (c.halt === REST && shut.has(c.route[c.i].e)) c.left = Math.min(c.left, 1);
      const dead = (P) => this.dead[0].has(id(P.e, P.dir)), at = c.route.findIndex((P, i) => i > c.i && P.lane && dead(P) && !dead(c.route[i - 1].from));
      if (at < c.i + 2) continue; // none, or it is turning into it already
      this.reroute(c, () => { c.route.length = at - 1, this.leave(c, false), this.plan(c); });
    }
  }
  /** The closed streets, and those that lead nowhere but into them. can: is that a street one could drive on in at all, on: the ones after it. */
  blind(can, on) {
    const { nodes, shut } = this.nav, out = new Set(), todo = [];
    const add = (e, dir) => { const k = id(e, dir); if (can(k) && !out.has(k)) out.add(k), todo.push(dir > 0 ? e.a : e.b); };
    for (const e of shut.edges) add(e, 1), add(e, -1);
    while (todo.length) {
      const n = todo.pop();
      for (const e of nodes[n].all) for (const dir of [1, -1]) if ((dir > 0 ? e.b : e.a) === n && can(id(e, dir)) && !on(e, dir).some((k) => can(k) && !out.has(k))) add(e, dir);
    }
    return out;
  }
  /** Which ways there are at the end of a street: -1 left, 0 straight on, 1 right, -2 back. In `fork` those that lead straight on, if there are several: how many lanes are to the left of each, and how many it has.
      At a wide fork they set off side by side, and what counts is how far to the side that is. */
  ways(L) {
    const { nav } = this, all = (L.e.ends ??= {});
    if (all[L.dir]) return all[L.dir];
    const [ex, ez, dx, dz] = tip(nav, L.e, L.dir, true), ways = [], on = [];
    for (const o of nav.nodes[L.node].out) if (o.e !== L.e && o.e.main && o.e.cls <= 4 && this.lanes(o.e, o.dir).n) {
      const [px, pz, x, z] = tip(nav, o.e, o.dir), dot = dx * x + dz * z, cross = dx * z - dz * x;
      ways.push(dot < -0.45 ? -2 : dot > 0.75 ? 0 : Math.sign(cross));
      if (dot > 0.75) on.push({ e: o.e, cross: cross + 0.1 * (dx * (pz - ez) - dz * (px - ex)), m: this.lanes(o.e, o.dir) });
    }
    if (on.length > 1) {
      ways.fork = new Map();
      let left = 0;
      for (const { e, m } of on.sort((a, b) => a.cross - b.cross)) ways.fork.set(e, [left, m.hi - m.lo + 1]), (left += m.hi - m.lo + 1);
      ways.fork.all = left;
    }
    return (all[L.dir] = ways);
  }
  /** What share of a lane is taken by those who are in it, room between them included. */
  full(e, dir, k) {
    const p = this.pieces.get(`${e.i}:${dir}:${k}`);
    if (!p || !p.cars.length) return 0;
    let sum = 0;
    for (const c of p.cars) sum += c.len + 2;
    return Math.min(1, sum / Math.max(p.len, 14));
  }
  /** Keeps at least two streets planned ahead, and notes where the way runs over the tracks of the tram. */
  plan(c) {
    this.extend(c);
    this.evens(c);
    if (c.kind === BUS || c.kind === TROLLEY || c.kind === REFUSE) this.call(c);
    c.rails = null;
    if (c.len > 7) return this.sweep(c);
    let at = 0;
    for (let i = 0; i < c.i; i++) at -= c.route[i].len;
    for (let i = 0; i < c.route.length; at += c.route[i++].len) if (c.route[i].tracks) for (const { from, to, when } of c.route[i].tracks) {
      // from, to: metres from where the piece begins on which c is. Tracks between which c does not fit are one place
      const last = c.rails?.at(-1);
      if (last && at + from - last.to < c.len + 1.5) (last.to = Math.max(last.to, at + to)), last.when.push(...when);
      else (c.rails ??= []).push({ from: at + from, to: at + to, when: [...when] });
    }
  }
  /** Where its way goes to one side and back again within a few metres, though the road has room for something straighter: { key, at, len, w } with how far from where the piece begins on which c is the middle of that is. */
  evens(c) {
    const had = c.bends;
    c.bends = null;
    let at = 0;
    for (let i = 0; i < c.i; i++) at -= c.route[i].len;
    for (let i = 0; i < c.route.length; at += c.route[i++].len) {
      const T = c.route[i];
      if (T.lane || at + T.len < -BACK) continue;
      let known = null;
      if (had && at < SETTLED) for (const g of had) if (g.key === T.key) known = g;
      const w = known ? known.w : this.wavy(c.route, i); // whoever is nearly there goes on as before, also where nothing is evened out: or it would jump aside
      if (w || at < SETTLED) (c.bends ??= []).push({ key: T.key, at: at + T.len / 2, len: T.len, w });
    }
  }
  /** How far before and behind the curve route[i] somebody evens out their way, 0 where it is right as it is. What comes before and after counts too, where the street between is short. */
  wavy(route, i) {
    const T = route[i], near = (P) => P?.len < 2 * WIDEST[0], a = near(route[i - 1]) && i > 2 ? i - 2 : i, b = near(route[i + 1]) && i + 3 < route.length ? i + 2 : i;
    const known = T.waves, key = (a < i ? route[a].key : '') + '|' + (b > i ? route[b].key : '');
    let w = known.get(key);
    if (w === undefined) known.set(key, (w = a > 0 && b + 1 < route.length ? this.evenly(route.slice(a - 1, b + 2), i - a + 1) : 0));
    return w;
  }
  evenly(way, i) {
    const T = way[i], total = way.reduce((l, P) => l + P.len, 0);
    let mid = T.len / 2;
    for (let k = 0; k < i; k++) mid += way[k].len;
    const on = (s, out) => { let k = 0; while (k < way.length - 1 && s > way[k].len) s -= way[k++].len; return way[k].at(s, out); };
    const sample = (w, reach) => { const all = [], p = [0, 0, 0, 0]; for (let u = -reach; u <= reach; u++) if (mid + u >= 0 && mid + u <= total) { const v = evened(u, T.len, w); all.push(v ? middle(on, mid + u, v, [0, 0, 0, 0], p) : on(mid + u, [0, 0, 0, 0])); } return all; };
    /** How much of the turning is for nothing: it is taken back again. */
    const waste = (l) => { let sum = 0, net = 0; for (let k = 1; k < l.length; k++) { const by = turned(l[k - 1], l[k]); (sum += Math.abs(by)), (net += by); } return sum - Math.abs(net); };
    const near = sample(0, T.len / 2 + WIDEST[0]), lost = waste(near);
    if (lost < WAVY) return 0;
    const streets = new Set(way.flatMap((P) => (P.lane ? [P.e] : this.nav.nodes[P.node]?.all || []))), most = way.some((P) => P.lane && !P.e.one) ? TIGHT : OFF;
    const aside = ([x, z]) => { let d = 9; for (const e of streets) d = Math.min(d, nearestOn(e, x, z).d - e.hw); return d; }; // metres out of the road
    for (const w of WIDEST) {
      const reach = Math.ceil(T.len / 2 + w * (1 + FADES)), was = sample(0, reach), is = sample(w, reach);
      if (is.every((p, k) => Math.hypot(p[0] - was[k][0], p[1] - was[k][1]) < most && aside(p) < Math.max(aside(was[k]), -1.2) + 0.1) && waste(is) < waste(was) - WAVY / 2) return w;
    }
    return 0;
  }
  /** The same for a long one: in a bend parts of it are where its way is not. */
  sweep(c) {
    let near = -1; // the last street of its way with tracks beside it
    c.route.forEach((P, i) => { if (i >= c.i - 1 && P.shy !== null) near = i; });
    if (near < 0) return;
    const half = c.len / 2, back = Math.min(c.s, half + 2);
    let far = back - c.s, i = c.i, end = back - c.s + c.route[i].len; // end: of the piece that it would be on
    for (let i = c.i; i <= near; i++) far += c.route[i].len;
    if (far <= 0) return;
    for (const { from, to, when } of this.nav.trams.spans(far, 1.2, 0.1, (s, look) => {
      while (s > end && i < near) end += c.route[++i].len;
      const [x, z, h] = this.stance(c, s - back, this.shy(c, c.route[i])), cs = Math.cos(h), sn = Math.sin(h);
      for (let u = -half; u <= half + 0.1; u += c.len / 6) for (const v of [-c.hw, c.hw]) look(x + cs * u - sn * v, z + sn * u + cs * v);
    }) || []) (c.rails ??= []).push({ from: c.s - back + from - 1.2 + half + c.hw + 0.5, to: c.s - back + to - half, when });
  }
  /** Where a wide one drives beside the tracks: a little away from them. */
  shy(c, P) {
    return c.hw > 1.05 && P.shy ? P.shy : 0;
  }
  extend(c) {
    let last = c.route[c.route.length - 1], far = -c.s;
    c.end = false;
    for (let i = c.i; i < c.route.length; i++) far += c.route[i].len;
    while (far < 90 && c.route.length < c.i + 14) {
      const next = this.after(last, c);
      if (!next) return (c.ahead = far), void (c.end = true);
      const t = this.turn(last, next);
      c.route.push(t, next);
      far += t.len + next.len;
      last = next;
    }
    c.ahead = far;
    // and as much of the way behind as the tail still needs
    let back = c.s;
    for (let i = c.i - 1; i > 0; i--) back += c.route[i].len;
    while (c.i > 2 && back > (c.bends?.some((g) => g.w) ? BACK + 14 : c.len / 2 + 2)) c.route.shift(), c.i--, (back -= c.route[0].len);
  }

  // ---------------------------------------------------------------- comings and goings
  seen(x, z, p) {
    const dx = x - p.x, dz = z - p.z, d = Math.sqrt(dx * dx + dz * dz); // not hypot, which is many times slower: this is asked for every car
    if (d > SIGHT) return false;
    if (d < 45) return true;
    if (d < 70) return true;
    if (p.facing !== p.h) (p.facing = p.h), (p.cos = Math.cos(p.h)), (p.sin = Math.sin(p.h)); // once a step for each driver, and not for every car near them
    return dx * p.cos + dz * p.sin > d * 0.35 || (p.gaze !== undefined && dx * Math.cos(p.gaze) + dz * Math.sin(p.gaze) > d * 0.35); // also where the driver has turned to look
  }
  /** Does it have to stay because of this driver, at the distance whose square is d? One that has stood for long may go behind a house as well, and one that has stood longer than any light is red also where it is only small in the distance. Of two that locked each other up on Εθνικής Αμύνης in Thessaloniki one of all the drivers around always looked that way: they stood there for an hour, and the next city server took them over as they were (30 Dec 2026). */
  needed(c, p, d) {
    if (c.halt || !(c.stood > JAMMED[0])) return this.seen(c.x, c.z, p) || this.awaited(c.x, c.z, p);
    return this.seen(c.x, c.z, p) && !(c.stood > JAMMED[1] && d > FAINT * FAINT) && !this.behind(c.x, c.z, p);
  }
  /** Is it on the way of somebody who drives fast, though they cannot see it yet? */
  awaited(x, z, p) {
    if (!(p.v > FAST)) return false;
    const dx = x - p.x, dz = z - p.z, d = Math.sqrt(dx * dx + dz * dz);
    return d < RIM + STEP && dx * Math.cos(p.h) + dz * Math.sin(p.h) > d * 0.35;
  }
  /** Near enough for a mirror, or for whoever looks round while they wait. Only where we know the houses: elsewhere most of the streets nearby would count as in sight. */
  close(x, z, p) {
    return !!this.nav.walls && Math.hypot(x - p.x, z - p.z) < MIRROR;
  }
  /** Is there a block of houses in between? The city server knows where they stand. A page on its own goes by the streets: what is far from all of them it takes for houses, though it may be a square, or the sea. */
  behind(x, z, p) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (this.nav.walls) return d > 70 && this.nav.walls.between(p.x, p.z, x, z);
    if (d < 90) return false;
    for (const t of [0.5, 0.35, 0.65, 0.22, 0.8]) if (!this.nav.nearest(p.x + (x - p.x) * t, p.z + (z - p.z) * t, 17, (e) => e.cls < 6)) return true;
    return false;
  }
  /** Does the house in between hide it only for a moment? Whoever drives has passed the corner a second later, and then a car stands there that was not in the street before: players in Patra spoke of it on 30 December, and on our count it happened twice in three minutes of driving. So also from where they will be within three seconds, and with the car a little further on by then. */
  bares(x, z, p) {
    const { walls } = this.nav;
    if (!walls || !(p.v > 1) || (x - p.x) ** 2 + (z - p.z) ** 2 > CORNER * CORNER) return false;
    const c = Math.cos(p.h) * p.v, s = Math.sin(p.h) * p.v;
    for (let t = 1; t <= 3; t++) for (const [a, b] of AROUND) if (!walls.between(p.x + c * t, p.z + s * t, x + a, z + b)) return true;
    return false;
  }
  /** The lanes around a driver, each as often as it is long and busy, and how much that is altogether. all: with those that others look after. */
  survey(p) {
    const { shut, checks } = this.nav, turn = shut.turn + checks.turn, mark = this.part?.mark(p, p.streets?.wide);
    // Not for all of them at once when a street closes or a border moves: with 140 drivers that made one step take about twice as long, and everybody's cars stood still for it. Until it is their turn `spawn` looks whether the street is still open and ours
    if (p.streets && Math.abs(p.x - p.streets.x) < 40 && Math.abs(p.z - p.streets.z) < 40 && ((p.streets.turn === turn && p.streets.mark === mark) || (this.thrift && this.surveys-- <= 0))) return p.streets;
    const R = FAR - 40, list = [], cum = [];
    let sum = 0, theirs = 0, wide = 0;
    if (!this.nine) {
      const W = (this.known ??= this.ofStreets()), n = W.mains(p.x - R, p.z - R, p.x + R, p.z + R), { part } = this, closed = shut.edges.size > 0, police = checks.lines.size > 0;
      for (let q = 0; q < n; q++) {
        const i = W.out[q], dx = W.x[i] - p.x, dz = W.z[i] - p.z, r = R + W.len[i] / 2;
        if (dx * dx + dz * dz > r * r * 1.000001 || Math.hypot(dx, dz) > r) continue; // hypot is many times slower than this, and only right at the edge the two may not agree
        const e = W.edges[i];
        if (closed && shut.has(e)) continue;
        for (let k = 2 * i + 1; k >= 2 * i + W.one[i]; k--) {
          const dir = k & 1 ? 1 : -1, o = police ? checks.lines.get(id(e, dir)) : undefined, each = e.len * W.many[k] * W.crowd[i];
          if (part) wide = Math.max(wide, Math.abs(part.end(e, dir) - p.z));
          if (part && !part.mine(e, dir)) theirs += o ? Math.max(o.s * crowd(e), DRAW) * W.many[k] : each;
          else if (o) list.push({ e, dir, long: o.s }), cum.push((sum += Math.max(o.s * crowd(e), DRAW) * W.many[k]));
          else list.push(W.way(k)), cum.push((sum += each));
        }
      }
      return (p.streets = { x: p.x, z: p.z, turn, wide, mark: part?.mark(p, wide), list, cum, sum, all: sum + theirs });
    }
    for (const e of this.mains(p.x - R, p.z - R, p.x + R, p.z + R)) {
      if (shut.has(e)) continue;
      const [x, z] = this.nav.at(e, e.len / 2);
      if (Math.hypot(x - p.x, z - p.z) > R + e.len / 2) continue;
      for (const dir of e.one ? [1] : [1, -1]) {
        const { n } = this.lanes(e, dir), o = checks.lines.get(id(e, dir));
        if (this.part) wide = Math.max(wide, Math.abs(this.part.end(e, dir) - p.z));
        if (!this.mine(e, dir)) theirs += o ? Math.max(o.s * crowd(e), DRAW) * n : e.len * n * crowd(e);
        else if (o) list.push({ e, dir, long: o.s }), cum.push((sum += Math.max(o.s * crowd(e), DRAW) * n)); // there is a queue, also where hardly anybody comes by at night
        else list.push({ e, dir }), cum.push((sum += e.len * n * crowd(e)));
      }
    }
    return (p.streets = { x: p.x, z: p.z, turn, wide, mark: this.part?.mark(p, wide), list, cum, sum, all: sum + theirs });
  }
  /** Of the streets for `rim` those that may have a part in it. */
  rimmed(x, z, R, p) {
    const W = (this.known ??= this.ofStreets()), n = W.mains(x - R, z - R, x + R, z + R), out = [];
    for (let q = 0; q < n; q++) {
      const i = W.out[q], dx = W.ax[i] - p.x, dz = W.az[i] - p.z, r = RIM + W.len[i];
      if (dx * dx + dz * dz <= r * r * 1.000001) out.push(W.edges[i]);
    }
    return out;
  }
  ofStreets() {
    this.mains(0, 0, 0, 0); // so that there is a `grid`
    const { grid } = this;
    this.grid = null; // all that is in it is in there now, and every thread has its own
    return new Ways(this.nav.edges, Object.assign(grid, { nav: this.nav }), (e, dir) => this.lanes(e, dir), crowd);
  }
  /** The lanes just beyond what somebody who drives fast can see. */
  rim(p) {
    const c = Math.cos(p.h), s = Math.sin(p.h), mx = p.x + c * RIM * 0.6, mz = p.z + s * RIM * 0.6, R = RIM * 0.95, list = [], cum = [];
    let sum = 0;
    for (const e of this.nine ? this.mains(mx - R, mz - R, mx + R, mz + R) : this.rimmed(mx, mz, R, p)) {
      if (this.nav.shut.has(e)) continue;
      const ways = (e.one ? [1] : [1, -1]).filter((dir) => this.mine(e, dir));
      if (!ways.length) continue;
      const [ax, az] = this.nav.at(e, 0), off = Math.hypot(ax - p.x, az - p.z);
      if (off + e.len < SIGHT || off - e.len > RIM) continue; // no part of it is there
      const bits = (e.bits ??= Float64Array.from(Array.from({ length: Math.ceil(e.len / STEP) }, (_, k) => this.nav.at(e, k * STEP + Math.min(STEP, e.len - k * STEP) / 2).slice(0, 2)).flat()));
      for (let l = 0, k = 0; l < e.len; l += STEP, k += 2) {
        const long = Math.min(STEP, e.len - l), x = bits[k], z = bits[k + 1], dx = x - p.x, dz = z - p.z, d = Math.sqrt(dx * dx + dz * dz);
        if (d < SIGHT || d > RIM || dx * c + dz * s < d * 0.35) continue;
        for (const dir of ways) list.push({ e, dir, from: dir > 0 ? l : e.len - l - long, long }), cum.push((sum += long * this.lanes(e, dir).n * crowd(e)));
      }
    }
    return { list, cum, sum };
  }
  /** Whoever drives fast is through that strip in a second or two, and what is not there by then is missing all the way: so it gets as many as such a street has anywhere else. */
  ahead(p, drivers, hour) {
    if (p.rim && Math.hypot(p.x - p.rim.x, p.z - p.rim.z) < STEP * 1.5) return;
    p.rim = { x: p.x, z: p.z };
    const spots = this.rim(p), c = Math.cos(p.h), s = Math.sin(p.h);
    if (!spots.sum) return;
    let n = (p.want / Math.max(this.survey(p).sum, 1)) * spots.sum;
    this.eachNear(p.x, p.z, RIM, (o) => {
      const dx = o.x - p.x, dz = o.z - p.z, d = dx * dx + dz * dz;
      if (!o.guest && d > SIGHT * SIGHT && d < RIM * RIM && dx * c + dz * s > Math.sqrt(d) * 0.35) n--;
    });
    n = Math.floor(n + Math.random());
    for (let k = n * 2; k > 0 && n > 0 && p.has < p.want * MORE; k--) if (this.spawn(p, drivers, false, hour, spots)) p.has++, n--;
  }
  /** As many as the hour asks for, around every driver. p.fresh: they have just got here, and see nothing yet. */
  fill(drivers, hour) {
    const share = this.usual * busy(hour) * this.thin;
    this.sort();
    this.surveys = Math.max(4, drivers.length / 20); // so many again in this step: all within two seconds
    this.eyes.spread(drivers), this.wary.spread(this.cabs);
    for (const p of drivers) {
      if (this.part?.away(p)) { p.want = p.has = 0, p.fresh = false; continue; } // with a thousand drivers most are, for every quarter
      const { sum, all } = this.survey(p);
      if (!sum && all) { p.want = p.has = 0, p.fresh = false; continue; } // others look after everything there
      p.want = Math.round(share * clamp(all / CENTRE, 0.4, 1.05) * this.nav.shut.share(p.x, p.z) * (1 - (p.jam || 0)) * (sum === all ? 1 : sum / all));
      if (p.fresh || !(p.due-- > 0)) {
        (p.has = p.long = 0), (p.due = 5);
        let fed = 0;
        if (!this.nine) this.cells.within(p.x, p.z, NEAR, (c) => { if (!c.guest && !c.lined) p.has++, long(c.kind) && p.long++, c.fed > 45 && fed++; });
        else this.eachNear(p.x, p.z, NEAR, (c) => {
          if (!c.guest && !c.lined && (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < NEAR * NEAR) p.has++, long(c.kind) && p.long++, c.fed > 45 && fed++;
        });
        p.jam = clamp(1.5 * (fed / Math.max(p.has, 20) - 0.12), 0, 0.45); // where many have waited for longer than one red light, fewer come after them until it moves again
      }
      for (let k = p.fresh ? Math.min(this.rush, p.want * 3) : 3; k && p.has < p.want && performance.now() < this.until; k--) if (this.spawn(p, drivers, p.fresh, hour)) p.has++;
      p.fresh = p.fresh && this.rush < 1e9 && p.has < p.want && (p.tried = (p.tried || 0) + 1) < this.turns;
      if (!p.fresh) p.tried = 0;
      if (p.v > FAST && !p.fresh) this.ahead(p, drivers, hour);
    }
    this.queue(drivers, hour);
  }
  /** Two or three wait in every lane before the police by the time a driver gets there, whatever the hour. Of those who come by on their own there are too few late at night, and drivers take the lane where nobody stands. */
  queue(drivers, hour) {
    for (const o of this.nav.checks.lines.values()) {
      const p = this.mine(o.e, o.dir) && !this.nav.shut.has(o.e) && drivers.find((p) => Math.hypot(o.x - p.x, o.z - p.z) < RIM);
      if (!p) continue;
      const { lo, hi } = this.lanes(o.e, o.dir);
      for (let k = lo; k <= hi; k++) {
        const L = this.lane(o.e, o.dir, k), line = this.before(o, L);
        let n = 0, nose = line - 0.7; // where the next one would end in front
        L.cars.forEach((c, q) => { if (c.clear !== o.id && L.on[q] < line && L.on[q] > line - 45) n++, (nose = Math.min(nose, L.on[q] - c.len / 2 - 2)); });
        if (n >= 2 + ((o.id + k) % 2)) continue;
        const is = this.kind(o.e, o.dir, hour, p).kind, kind = long(is) ? 0 : is, len = LENS[kind], s = nose - len / 2;
        if (s < len / 2 + 1 || L.cars.some((c, q) => Math.abs(L.on[q] - s) < (c.len + len) / 2 + 1)) continue; // one of those who have been let go may still be there
        const [x, z] = L.at(s, [0, 0, 0, 0]);
        if (this.watched(x, z)) continue;
        const c = this.make(L, s, { kind, look: Math.floor(Math.random() * 1000), eager: 0.8 + Math.random() * 0.34, think: Math.random(), lined: o.id });
        this.plan(c), this.pose(c, true), this.add(c);
      }
    }
  }
  /** Can any of them see a car come out of nothing there? */
  watched(x, z, but) {
    return this.eyes.near(x, z).some((p) => p !== but && (this.seen(x, z, p) || this.close(x, z, p)) && (!this.behind(x, z, p) || this.bares(x, z, p)));
  }
  /** What drives by at this hour: parcels and goods by day. Buses where they fit and can go on, most of them where they have a lane of their own. */
  kind(e, dir, hour, p) {
    const night = hour < 5.5 || hour > 22.5, day = hour > 7 && hour < 20, r = Math.random();
    if (e.cls < 4 && p.long < p.want * BUSES && r < (this.lanes(e, dir).own < 0 ? 0.09 : 0.2) * (night ? 0.25 : 1)) {
      const wired = this.reach(e, dir, true) > 350 && Math.random() < 0.55;
      if (wired || this.reach(e, dir, false) > 350) return { kind: wired ? TROLLEY : !night && e.cls < 2 && Math.random() < 0.12 ? COACH : BUS };
    }
    const v = Math.random();
    if (v < (night ? 0.12 : 0.2)) return { kind: MOTO };
    if (day && v < 0.31) return { kind: VAN };
    if (day && e.cls < 4 && v < 0.345) return { kind: LORRY };
    if (v > (night ? 0.99 : 0.993)) return { kind: 0, look: POLICE };
    const u = Math.random();
    return { kind: u < 0.45 ? 0 : u < 0.78 ? 1 : 2 };
  }
  /** The looks of a bus or a trolley say which line it is on. any: one of the thousand looks there are. */
  looks(kind, x, z, any) {
    if (kind !== BUS && kind !== TROLLEY) return any;
    const { lines } = this.nav;
    return lines && !central(x, z) ? lookOf(lines, x, z, kind === TROLLEY) : any % FROM;
  }
  /** spots: only there, see rim. */
  spawn(player, drivers, start, hour = 12, spots = null) {
    const nav = this.nav, { list, cum, sum } = spots || this.survey(player), at = [0, 0, 0, 0], fast = !start && player.v > FAST;
    if (!list.length) return false;
    for (let tries = 0; tries < (start ? 10 : 6); tries++) {
      // any place in the lanes around
      const r = Math.random() * sum;
      let a = 0, b = cum.length - 1;
      while (a < b) cum[(a + b) >> 1] < r ? (a = ((a + b) >> 1) + 1) : (b = (a + b) >> 1);
      const { e, dir, from = 0, long: bit = e.len } = list[a];
      if (!this.mine(e, dir)) continue; // the border has moved a little since the streets were looked at: we do not see who stands there, and they came out of nothing on top of each other
      if ((!this.leads(e, dir) && !(dir < 0 && e.one)) || nav.shut.has(e)) continue;
      const l = from + Math.random() * bit, [x, z, ex, ez] = nav.at(e, l, dir), dx = player.x - x, dz = player.z - z, d2 = dx * dx + dz * dz;
      if (d2 > (spots ? RIM * RIM : FAR * FAR) || d2 < (start ? 484 : 4900)) continue;
      if (fast && dx * Math.cos(player.h) + dz * Math.sin(player.h) > 0) continue; // they are gone from there already
      // rather on its way towards the cab than leaving, and rather not where they queue already
      if (!start && !spots && ex * dx + ez * dz < 0 && Math.random() < 0.5) continue;
      const o = this.kind(e, dir, hour, player), v = Math.floor(Math.random() * 1000), len = LENS[o.kind], m = this.lanes(e, dir);
      const free = long(o.kind) || o.kind === MOTO || o.look === POLICE || Math.random() < 0.1; // who may use the lane of the buses, and who does it all the same
      const k = long(o.kind) ? m.n - 1 : m.lo + Math.floor(Math.random() * ((free ? m.n - 1 : m.hi) - m.lo + 1));
      if (this.full(e, dir, k) > 0.5) continue;
      const L = this.lane(e, dir, k), s = clamp(l, len / 2 + 1, L.len - len / 2 - 1);
      if (L.len < len + 4) continue;
      const c = this.make(L, s, { look: this.looks(o.kind, x, z, v), eager: 0.8 + Math.random() * 0.34, think: Math.random(), free, ...o });
      if (long(o.kind)) c.eager = 0.75;
      if (this.watched(c.x, c.z, start && player)) continue;
      if (this.around(c.x, c.z).some((o) => Math.hypot(o.x - c.x, o.z - c.z) < (o.len + len) / 2 + 7) || this.wary.near(c.x, c.z).some((o) => Math.hypot(o.x - c.x, o.z - c.z) < len / 2 + 11.5)) continue;
      this.plan(c), this.pose(c, true); // now that it is known how it goes on
      if ((c.end && c.route.length < 3) || c.rails?.some((g) => g.from - s < 30 && g.to > s - len / 2 && nav.trams.due(g, this.time, 12))) continue; // nor right before a tram
      if (long(o.kind)) player.long++;
      c.v = c.quay?.on === L ? Math.min(L.v * 0.7, Math.sqrt(GENTLE * (c.quay.s - s))) : L.v * 0.7; // slowly, right before a stop
      this.add(c);
      return true;
    }
    return false;
  }

  /** A car in a lane, not in the street yet. */
  make(L, s, o) {
    const kind = o.kind || 0, c = {
      route: [L], i: 0, s, v: 0, kind, look: 0, len: LENS[kind], hw: HALF[kind], eager: kind === REFUSE ? CRAWLS : 1, shift: 0, n: this.born++, late: 0,
      halt: 0, spot: 0, berth: 0, left: 0, heard: -99, before: -99, reply: 0, temper: 0, got: 0, asked: -99, past: false, pace: 99, quay: null, last: null, rails: null, bends: null, nigh: null, side: 0, softly: null, owes: 0, eased: 0, span: 0, pass: null, slip: null, wait: 0, meets: 0, spin: 0, brake: 0, blink: 0, stuck: 0, stood: 0, over: null, until: 0, struck: 0, fed: 0, think: 0, out: 0, x: 0, z: 0, h: 0, way: 0, slope: 0, a: 0, roll: 0, front: null, ahead: 0, beat: 0, queued: 0, since: undefined, pd: undefined, id: undefined, honk: 0, clear: 0, tested: 0, lined: 0,
      parts: -99, share: 1, boxes: null, balk: null, shun: null, enough: ENOUGH, slipOn: null, pass0: 0, round: null, why: '', no: '', guest: false, done: false, atLight: false, honked: false, free: false, end: false, ...o, // all of them from the start: the same kind of object is what makes this fast
    };
    c.side ||= this.shy(c, L);
    this.pose(c, true);
    return c;
  }
  add(c) {
    this.cars.push(c);
    this.cells.put(c);
    this.nine ? this.nine.clear() : this.cells.forget();
  }

  // ---------------------------------------------------------------- geometry of one car
  /** Point ds metres along the car's way. */
  along(c, ds, out) {
    let i = c.i, s = c.s + ds;
    while (s > c.route[i].len && i < c.route.length - 1) s -= c.route[i++].len;
    while (s < 0 && i > 0) s += c.route[--i].len;
    const P = c.route[i], T = c.softly;
    P.at(s, out);
    const d = T && c.eased + ds;
    if (!T || !(d > -T.len && d < c.span)) return out;
    // it stays beside a lane that goes over to the side within a few metres, and comes to it later: see `eases`
    const t = d < 0 ? 1 + d / T.len : 1 - d / c.span, off = c.owes * t * t * (3 - 2 * t), [, , x, z] = P === T ? P.to.at(0, (this.p5 ??= [0, 0, 0, 0])) : out;
    (out[0] += z * off), (out[1] -= x * off);
    if (P === T) (out[2] = x), (out[3] = z);
    return out;
  }
  /** The same, with what `evens` has found evened out. That is where it drives. What is in its way is looked up along the lanes: they are never far from it, and to do this everywhere would make a step a fifth longer. */
  evenedOut(c, ds, out) {
    let w = 0;
    if (c.bends) for (const g of c.bends) if (g.w) w = Math.max(w, evened(c.s + ds - g.at, g.len, g.w));
    return w > 0 ? middle((s, p) => this.along(c, s, p), ds, w, out, (this.p6 ??= [0, 0, 0, 0])) : this.along(c, ds, out);
  }
  /** Gives it another way, by f, and leaves it where it is: what the new one is beside the old one it has to make up for. */
  reroute(c, f) {
    const on = () => { // the place on its way by which it is led, and which way that goes there
      if (c.len <= 7) return [...this.evenedOut(c, AXLES[c.kind][0] / 2, [0, 0, 0, 0])];
      const [x, z, h] = this.stance(c, 0, 0);
      return [x, z, Math.cos(h), Math.sin(h)];
    };
    const [x, z, dx, dz] = on();
    f();
    const [u, w, ex, ez] = on();
    c.side = (z + dx * c.side - w) * ex - (x - dz * c.side - u) * ez;
  }
  /** Puts it where it is now. The way leads it by a point a little before its middle, and the back axle rolls after that, as real ones do: it comes round a corner wide in front and narrow behind, and turns no faster than it drives. fresh: it was nowhere until now.
      The longest are the exception, see `stance`: `sweep` has to know beforehand where all of them will be. */
  pose(c, fresh = false) {
    if (c.len > 7) ([c.x, c.z, c.way] = this.stance(c, 0, c.side)), (c.h = c.way + Math.atan(c.slope));
    else this.roll(c, fresh);
    c.deck = this.nav.decks ? this.deckOf(c.route[c.i], c.x, c.z, c.deck) : 0;
  }
  /** How high the road is on this piece of a way, see decks.js. */
  deckOf(P, x, z, was = 0) {
    const e = P.e || (P.from.e.up ? P.from.e : P.to.e);
    return e.up ? this.nav.decks.at(x, z, P.lane ? liftAt(e, onStreet(e, x, z)[1]) : was) : 0;
  }
  roll(c, fresh) {
    const [front, axle] = AXLES[c.kind], back = c.pass === null ? axle : axle / 2; // in the narrow space behind one that stands it turns faster than it could, or its corner would go through
    const lead = front / 2, p = this.evenedOut(c, lead, (this.p1 ??= [0, 0, 0, 0])), x = p[0] - p[3] * c.side, z = p[1] + p[2] * c.side;
    c.way = Math.atan2(p[3], p[2]);
    if (fresh) c.h = c.way;
    else c.h = Math.atan2(z - c.z + Math.sin(c.h) * back, x - c.x + Math.cos(c.h) * back);
    c.x = x - Math.cos(c.h) * lead;
    c.z = z - Math.sin(c.h) * lead;
  }
  /** Where a long one is ds metres on, and which way it points: both axles are on the way, and the rest of it is where they put it. */
  stance(c, ds, side) {
    const [front, back] = AXLES[c.kind], f = this.evenedOut(c, ds + front, this.p1 ??= [0, 0, 0, 0]), b = this.evenedOut(c, ds - back, this.p2 ??= [0, 0, 0, 0]), out = (this.p4 ??= [0, 0, 0]);
    let hx = f[0] - b[0], hz = f[1] - b[1];
    const l = Math.sqrt(hx * hx + hz * hz) || 1, mid = (back - front) / 2;
    (hx /= l), (hz /= l);
    out[0] = (f[0] + b[0]) / 2 + hx * mid - hz * side;
    out[1] = (f[1] + b[1]) / 2 + hz * mid + hx * side;
    out[2] = Math.atan2(hz, hx);
    return out;
  }

  /** How high its way is ds metres on, at p. */
  rise(c, ds, p) {
    let i = c.i, s = c.s + ds;
    while (s > c.route[i].len && i < c.route.length - 1) s -= c.route[i++].len;
    return this.deckOf(c.route[i], p[0], p[1], c.deck);
  }

  /** Distance to something that is not in a lane (the cab, or a car going round it), measured along c's way. */
  blockage(c, o, len, reach, pad, ahead = -1e9) {
    const dx = o.x - c.x, dz = o.z - c.z, hw = o.hw ?? 0.9;
    if (dx * dx + dz * dz > (reach + len / 2 + 4) ** 2) return null;
    const oc = Math.cos(o.h), os = Math.sin(o.h), p = (this.p3 ??= [0, 0, 0, 0]), levels = this.nav.decks?.near(o.x, o.z);
    for (let ds = Math.max(1, c.len / 2 - 1.3); ds < reach + c.len / 2 - 2; ds += 1.6) {
      this.along(c, ds, p);
      const rx = o.x - (p[0] - p[3] * c.side), rz = o.z - (p[1] + p[2] * c.side), al = rx * p[2] + rz * p[3];
      if (al > 1.6 || al < -1.6) {
        if (al > 8) ds += Math.min(al - 6, 4); // nowhere near it yet
        continue;
      }
      const co = Math.abs(oc * p[2] + os * p[3]), si = Math.abs(oc * p[3] - os * p[2]);
      if (Math.abs(rx * p[3] - rz * p[2]) > (len / 2) * si + hw * co + c.hw + 0.05 + pad || (levels && apart(o, { deck: this.rise(c, ds, p) }))) continue;
      const long = (len / 2) * co + hw * si, gap = ds + al - long - c.len / 2;
      if (gap + 2 * long < ahead) continue;
      return { gap, v: Math.max(0, o.v * (oc * p[2] + os * p[3])) };
    }
    return null;
  }

  /** Whether it would get past o in the middle of its lane. */
  inLane(c, o) {
    const { side } = c;
    c.side = 0;
    const b = this.blockage(c, o, o.len, 16, 0.1);
    c.side = side;
    return !b;
  }

  /** Room to go round a cab that has stopped: how far to move over, or null. */
  room(c, at, cab) {
    // what counts is the street the cab stands in, even while c is still on the way there
    const hit = this.nav.under(cab, 7, (e) => e.main), ahead = hit && c.route.slice(c.i, c.i + 4).find((p) => p.lane && p.e === hit.e);
    const nodes = this.nav.nodes, open = !ahead || hit.s < (nodes[hit.e.a].hw || 0) + 2 || hit.s > hit.e.len - (nodes[hit.e.b].hw || 0) - 2;
    const L = ahead || c.route[c.i], more = c.hw - 0.9, turned = cab.halt ? 0 : cab.h - c.way, aside = 0.55 + c.hw + Math.abs(Math.cos(turned)) * 0.9 + Math.abs(Math.sin(turned)) * (long(c.kind) ? 3 : 2.4); // one that stands across the street takes more of it: they drove into its nose or tail, pushed it along and stood there
    const off = L.lane ? this.off(L) : 0, h = c.way, cs = Math.cos(h), sn = Math.sin(h);
    // is there a gap in front of the one that stands, or is it in a queue itself? Then whoever goes round it finds no way back into the lane, and stands in that of the others
    const nose = (cab.x - c.x) * cs + (cab.z - c.z) * sn + (cab.halt ? cab.len : 4.6) / 2;
    if (this.around(cab.x, cab.z).some((o) => {
      const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn - nose + o.len / 2;
      return o !== c && o !== cab && o.v < 1 && !(o.halt > PULL) && u > 0 && u < c.len + o.len + 1.5 && Math.abs(dz * cs - dx * sn + c.side) < c.hw + o.hw && !apart(o, c);
    })) return null;
    // in the open space of a junction there is always some room
    const [lo, hi] = !L.lane || open ? [-4, 4] : L.dir > 0 ? L.e.free : [-L.e.free[1], -L.e.free[0]];
    for (const to of [at - aside, at + aside]) {
      if (off + to < lo - 0.25 + more || off + to > hi + 0.25 - more) continue;
      const clear = this.around(c.x, c.z).every((o) => {
        if (o === c || apart(o, c)) return true;
        const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn, w = -dx * sn + dz * cs + c.side - to, oncoming = Math.cos(o.h - c.h) < 0.2, both = c.hw + o.hw, half = (c.len + o.len) / 2 - 4.6;
        // whoever waits behind it is not beside it: past a cab by the kerb it moves over by less than a metre, so the next one in the queue, and every motorcycle in there, counted as in the way of that, and nobody ever went (28 Dec 2026). The same once it moves and they come along behind it. Nor is who has just gone on ahead in this lane
        if (!oncoming && (u < 0 ? o.v < Math.max(1, c.v + 0.5) && u < 0.3 - (c.len + o.len) / 2 : o.v > 1 && Math.abs(w + to) < both - 0.1)) return true;
        return Math.abs(w) > both + (oncoming ? 0.4 : 0.05) || u < (oncoming ? -4 : -8 - o.v * 1.6) - half || u > 24 + half + (oncoming ? Math.max(o.v, 5) * 5 : 0);
      });
      if (clear) return to;
    }
    return null;
  }
  /** It has gone round o. Back into the lane, unless the next one stands there: a cab behind a car at the kerb, say. */
  next(c, o) {
    const h = c.way, cs = Math.cos(h), sn = Math.sin(h);
    for (const q of this.solid) if (q !== o && Math.abs(q.v) < 0.7 && !apart(q, c)) {
      const dx = q.x - c.x, dz = q.z - c.z, u = dx * cs + dz * sn, at = dz * cs - dx * sn + c.side, both = (c.len + (q.halt ? q.len : 4.6)) / 2;
      if (u < -both || u > both + 9 || Math.abs(at) > c.hw + (q.hw ?? 0.9) + 0.15) continue;
      (c.pass = this.room(c, at, q) ?? c.pass), (c.pass0 = at), (c.round = q);
      return;
    }
    c.pass = null;
  }
  /** Where a lane is in its street, to the right of the middle. */
  off(L) {
    return (L.dir > 0 ? L.e.fwd[L.k] : L.e.one ? L.e.contra : L.e.bwd[L.k]) ?? 0;
  }
  /** Which way it turns within the next `HEADS` metres: 1 right, -1 left, 0 straight on, or it has not decided yet. */
  heads(c) {
    for (let i = c.i, run = -c.s; i < c.route.length && run < HEADS; run += c.route[i++].len) { const T = c.route[i]; if (!T.lane && Math.abs(T.ang) > 0.6) return Math.sign(T.ang); }
    return 0;
  }
  /** Where a motorcycle gets past a queue: between two lanes, or along the middle of the road. How far to move over, or null. to: the way it is about to turn. It gets past only on that side, or it would cut across those it has just passed. */
  gap(L, to = 0) {
    const { n } = this.lanes(L.e, L.dir), all = L.dir > 0 ? L.e.fwd : L.e.bwd, off = this.off(L);
    for (const k of to ? [L.k + to] : [L.k - 1, L.k + 1]) if (k >= 0 && k < n && Math.abs(all[k] - off) > 2.75) return (all[k] - off) / 2;
    if (n > 1) return null;
    const [lo, hi] = L.dir > 0 ? L.e.free : [-L.e.free[1], -L.e.free[0]];
    if (!L.e.one) {
      if (to > 0) return null;
      const half = (off + (L.dir > 0 ? L.e.bwd : L.e.fwd)[0]) / 2; // to the middle of what the parked cars leave
      return half > ASTRIDE + 1.4 && !this.juts(L, -Math.min(half - ASTRIDE, 1.5)) ? -Math.min(half - ASTRIDE, 1.5) : null; // those who come the other way need all of their side
    }
    return to <= 0 && off - 1.4 > lo - 0.5 && !this.juts(L, -1.4) ? -1.4 : to >= 0 && off + 1.4 < hi + 0.5 && !this.juts(L, 1.4) ? 1.4 : null;
  }

  /** Would somebody who waits at the end of a lane, so far to the side, stand where those from another street come past? Where the small street from Αμαλίας runs up beside Βασιλίσσης Σοφίας, motorcycles stood in front of whoever came out of that one, who stopped in the middle of the junction. Neither could go until the lights had changed, and Σοφίας and Ακαδημίας were full for an hour (30 Dec 2026). */
  juts(L, side) {
    const { grown } = this.nav, N = this.nav.nodes[L.node];
    if (!L.jut || L.jutsAt !== grown) (L.jutsAt = grown), (L.jut = new Map()); // on a page the other streets may come in later
    if (L.jut.has(side) || !N) return !!L.jut.get(side);
    const near = [], from = [], into = [], p = [0, 0, 0, 0];
    for (const e of N.deg > 2 ? N.all : []) if (e !== L.e) for (const dir of [1, -1]) for (let k = 0, { n } = this.lanes(e, dir); k < n; k++) ((dir > 0 ? e.b : e.a) === L.node ? from : into).push(this.lane(e, dir, k));
    near.push(...from, ...into);
    for (const A of from) for (const B of into) if (A.e !== B.e && this.onward(A.e, A.dir).some((o) => o.e === B.e && o.dir === B.dir)) near.push(this.turn(A, B));
    let yes = false;
    for (let s = Math.max(0, L.len - 9); s <= L.len && !yes; s += 1.5) {
      const [x, z, dx, dz] = L.at(s, p);
      yes = near.some((M) => { const d = nearestOn(M, x - dz * side, z + dx * side).d; return d < 1.4 && d < nearestOn(M, x, z).d - 0.2; });
    }
    L.jut.set(side, yes);
    return yes;
  }

  // ---------------------------------------------------------------- junctions
  /** chain: how many junctions before this one it has to cross at the same time. next: 1 it is its turn there, 2 it already stands in one. */
  mayEnter(c, T, dist, chain = 0, next = 0) {
    const node = T.node, N = this.nav.nodes[node];
    let box = this.boxes.get(node);
    if (!box) this.boxes.set(node, (box = new Map()));
    if (box.has(c)) {
      if (chain || T.merge || dist < (c.v * c.v) / 6 + 0.3 || T.from.len < c.len + 3 || this.within(c) || !this.cuts(c, T, N, dist)) return true; // between the two halves of an avenue nobody waits: they would stand in the way of the first one
      box.delete(c), (c.boxes = c.boxes.filter((b) => b[1] !== T)); // it can still stop, and lets the cab go first
      return (c.no = 'cab'), false;
    }
    if (this.nav.shut.on.length && !this.nav.shut.has(T.from.e) && this.nav.shut.over(node)) return (c.no = 'march'), false; // people are walking over it. Whoever is still among them has to get out
    if (N.deg <= 2 && !T.merge) return true;
    if (!this.mine(T.from.e, T.from.dir)) return (c.no = 'border'), false; // whoever looks after that junction takes it over in a moment
    // whoever has waited long enough goes next, or a steady stream would keep them there for ever. Where one has to cross two junctions at once, being next at the first will do if one has waited longer than whoever is next at the second, and whoever stands in one already has to get out
    const first = box.first;
    const small = !chain && this.small(N, T.from), patience = small ? MEEK : 9;
    if (!chain) (c.since ??= this.time), (c.queued = (c.queued || 0) + this.dt) > patience && (next ||= 1);
    if (first && first.c !== c && next < 2 && !(next && c.since < first.c.since) && this.time - first.t < TURN && this.clash(T, first.T, c, first.c)) return (c.no = 'turn'), false;
    if (!chain && c.queued > patience) {
      if (first?.c === c && this.time - first.t < TURN) {
        first.t = this.time;
        // as long as those in its way get out one by one it is worth waiting. On an avenue that moves at walking pace the last of them was not out after 40 s, the next two came in, and nobody got out of Σιτρά in Larissa for 20 minutes (30 Dec 2026)
        let most = 0;
        if (small && c.no === 'box') for (const [o, P] of box) if (o !== c && this.clash(T, P, c, o)) most++;
        if (most < first.most) first.from = this.time;
        first.most = most;
        // nor does a long one give up its turn as long as the queue beyond moves on and leaves it more and more room. A trolley at Πλατεία Πλαστήρα needed three cars' worth of it, and after 10 s one car came in from the side each time: it stood there for seven minutes, and the whole square behind it (31 Dec 2026)
        if (c.no === 'exit' && first.space > first.room + 0.5) (first.room = first.space), (first.from = this.time);
        if (this.time - first.from > (c.no === 'exit' ? (small ? 25 : c.len > 7 ? 20 : 10) : c.no === 'box' ? 40 : 20)) (box.first = null), (c.queued = patience - 4); // did not work out: let somebody else try. Not so soon where it only waits for those in there to get out: of a queue on an avenue the next two came in each time, and whoever wanted to join it stood for minutes
      } else box.first = { c, T, t: this.time, from: this.time, room: -1e9, space: -1e9 };
    } else if (chain && next === 1) box.first = { c, T, t: this.time, from: this.time, room: -1e9, space: -1e9 }; // its turn there as well
    // nobody waits for ever because somebody is stuck in there, but whoever is only just setting off is not stuck. `stuck` begins anew at every red light, and a green is shorter than 20 s: a bus stood behind a motorcycle through one green after the other, and Βασιλίσσης Σοφίας, Αλεξάνδρας and Μεσογείων behind it (30 Dec 2026)
    for (const [o, P] of box) if (o !== c && this.clash(T, P, c, o) && !this.gone(o, P, c, T, dist) && !(T.to !== P.to && o.v < 0.3 && this.time - o.got > 5 && Math.max(c.stuck, c.stood - RED) > (next > 1 ? 14 : 20))) return chain || this.claim(c, T), (c.no = 'box'), false;
    // never stop in the middle: there must be space on the far side, once everybody on the way there has come up to the last one who stands, or to a red light
    const from = c.route.indexOf(T, c.i), rears = (this.rears ??= []);
    let wall = 1e9, m = 0;
    for (let i = from, s = 0; i < c.route.length && s < T.len + 60 && s < wall; s += c.route[i].len, i++) {
      const P = c.route[i];
      for (let q = 0; q < P.cars.length; q++) {
        const o = P.cars[q], rear = s + (o.halt === PULL ? Math.max(o.spot, P.on[q]) : P.on[q]) - o.len / 2;
        if (o === c || o.kind === MOTO || rear > wall) continue;
        if (o.quay && !o.halt) for (let j = i, u = s; j < c.route.length && j < i + 3; u += c.route[j++].len) if (c.route[j] === o.quay.on) wall = Math.min(wall, u + o.quay.s - o.len / 2); // a bus that is going to stop there
        if (o.v < 2.5 || o.halt) wall = rear;
        else (rears[m++] = rear), (rears[m++] = o.len + 2);
      }
      if (P.sig && this.state(P) && s + P.sig.s < wall) wall = s + P.sig.s;
    }
    // and the same for tracks so close behind the junction that nobody can wait before them
    let clear = T.len, sure = false;
    if (c.rails) for (const g of c.rails) {
      const start = c.s + c.len / 2 + dist, end = g.to - start;
      if (end < 0 || g.from < c.s + c.len / 2 || g.from - start > T.len + c.len + 1) continue; // whoever is on them has to get off them
      if (this.nav.trams.due(g, this.time, this.across(c, dist + end), c)) return (c.no = 'tram'), false;
      if (end > clear) (clear = end), (sure = this.nav.trams.due(g, this.time, SOON));
    }
    if (sure) for (let i = from, s = 0; i < c.route.length && s < clear + 60; s += c.route[i].len, i++) { const { sig } = c.route[i]; if (sig && s + sig.s > clear + c.len + 1.5) { wall = Math.min(wall, s + sig.s); break; } } // as in `beyond`
    let space = wall - clear - c.len - 1.5;
    if (space < 60) for (let k = 0; k < m; k += 2) if (rears[k] < wall) space -= rears[k + 1];
    for (const [o, P] of box) if (P !== T && P.to === T.to && o !== c && o.kind !== MOTO && o.route.indexOf(P) >= o.i) space -= o.len + 2; // whoever goes in there before it from another street
    if (!chain && box.first?.c === c) box.first.space = space; // not on the car: one more field that only some of them have made every step 10% slower
    space -= this.due(c, T);
    if (space < 0 && !(next < 2 && (this.over(N, T) || (first?.c === c && this.juttingIn(N, T))))) return chain || this.claim(c, T), (c.no = 'exit'), false; // an avenue queues past a small street as if it were not there
    // give way: side street to avenue, left turn to oncoming
    if (c.queued < patience + 5 && !T.merge) {
      const mine = T.from.e.cls, eta = Math.max(dist, 0) / Math.max(c.v, 3), far = small ? 75 : 45, gap = small ? eta + Math.sqrt(T.len + c.len) + 1 : eta + 3; // onto an avenue: until it is over there, from a standstill
      for (const o of this.around(N.x, N.z)) {
        if (o === c || box.has(o)) continue;
        // an avenue is cut into pieces by every small street: whoever comes along it may be a few of them away
        let i = o.i, od = -o.s - o.len / 2;
        while (small && i < o.route.length - 2 && od < far && !(o.route[i].lane && o.route[i + 1].node === node) && !(o.route[i].sig && this.state(o.route[i]) === 2)) od += o.route[i++].len;
        const L = o.route[i], P = L.lane && o.route[i + 1];
        if (!P || P.node !== node || !this.clash(T, P, c, o)) continue;
        if (L.sig && this.state(L) === 2) continue;
        const prior = L.e.cls < mine || (L.e.cls === mine && T.ang < -0.5 && Math.abs(P.ang) < 0.5);
        od += L.len;
        if (prior && o.v > 1.5 && od < far && od / o.v < gap) return (c.no = 'yield'), false;
      }
    }
    if (!T.merge && this.cuts(c, T, N, dist)) {
      if (box.first?.c === c) (box.first = null), (c.queued = patience - 4); // or the others would let it go first, those in front of that cab as well, and all of them would wait for each other
      return (c.no = 'cab'), false;
    }
    // the two sides of an avenue are two junctions close together: go only when both can be crossed
    const B = c.route[from + 1], T2 = c.route[from + 2];
    if (chain < 3 && B && T2 && !B.sig && B.len < c.len + this.snug(c) && !this.mayEnter(c, T2, dist + T.len + B.len, chain + 1, next)) return false;
    box.set(c, T);
    c.got = this.time;
    c.queued = 0;
    c.since = undefined;
    (c.boxes ??= []).push([node, T]);
    return true;
  }
  /** Two streets have green one after the other and lead into the same one, and that one is full: what little room there is comes while the same one of the two has green, every time, and nobody gets out of the other. At Μεσογείων and Βασιλίσσης Σοφίας in Athens
      a queue stood there through nine greens, and everybody behind it (31 Dec 2026). So whoever has lost a whole green to that has the next room kept for them, and for those who have stood behind them for as long. */
  claim(c, T) {
    if (!T.from.sig || c.fed < LOST) return;
    const was = this.dues.get(T.to.key);
    if (was && was.c !== c && this.time - was.t < LAPSES && was.since <= c.since && was.T.from !== T.from) return;
    let need = 0;
    for (const o of T.from.cars) if (o === c || (o.s < c.s && o.fed >= RED)) need += o.len + 2;
    this.dues.set(T.to.key, { c, T, since: c.since, t: this.time, need: Math.min(need, KEEPS) });
  }
  /** How many metres of the street into which c wants to go are kept for others. */
  due(c, T) {
    const d = this.dues.get(T.to.key);
    if (!d) return 0;
    if (this.time - d.t > LAPSES || d.c.route[d.c.i] !== d.T.from) return this.dues.delete(T.to.key), 0; // it is in there, or has gone somewhere else
    return d.T.from === T.from ? 0 : d.need;
  }
  /** Would somebody who drives a cab have to brake if c came out of a side street now, or turned left in front of them? For everybody else it is enough to look once, as they see each other come. */
  cuts(c, T, N, dist) {
    const own = T.from.e.cls, lit = !!T.from.sig, turn = (h) => Math.abs(Math.atan2(Math.sin(h), Math.cos(h))); // whoever has a green light only minds those who come towards them, or are about to drive through the red one
    const until = Math.max(dist, 0) / clamp(c.v, 3, 6) + (T.len + c.len) / 5 + (c.v < 2 ? 2 : 0.5), soon = Math.max(dist, 0) / Math.max(c.v, 3) + 2.6; // seconds until it is over there: it turns with some 5 m/s, and it takes a while to set off. Whoever comes faster than fifty has more to brake
    return this.fast.near(N.x, N.z).some((o) => {
      if (o.v < 2 || apart(o, c)) return false;
      const dx = N.x - o.x, dz = N.z - o.z;
      if (dx * dx + dz * dz > REGARD * REGARD) return false;
      const on = this.course(o).get(T.node), d = on ? on.far : Math.hypot(dx, dz), h = on ? on.h : o.h, from = turn(h - c.h), near = lit && from < 2.4;
      if (d > (near ? 40 : REGARD) || d > o.v * (near ? soon : until + Math.max(0, o.v - 14) / 4) || (!on && dx * Math.cos(h) + dz * Math.sin(h) < d * 0.86)) return false;
      if (own < 3 && (lit || !on || on.cls >= own) && !(from >= 2.4 && T.ang < -0.5)) return false; // an avenue lets nobody go first but a larger one, and whoever comes towards somebody who turns left
      return from > 0.6 && (from < 2.4 || T.ang < -0.5) && !(T.ang > 0.5 && turn(h - c.h - T.ang) > 2.4); // nobody is in the way of a cab that comes towards them, unless they turn left, nor of one on the other side of the street into which they turn right
    });
  }
  /** The junctions that a cab comes to if it stays on its street, bends included: how many metres it is to each, which way it will be heading there, and the class of that street. By where its nose points alone nobody saw one that came round a bend. */
  course(o) {
    if (this.courses.beat !== this.beat) this.courses = { beat: this.beat, of: new Map() };
    const { nav } = this, { of } = this.courses, known = of.get(o);
    if (known) return known;
    const on = new Map(), hit = nav.under(o, 8, (e) => e.main);
    of.set(o, on);
    if (!hit) return on;
    let { e, s } = hit, [, , dx, dz] = nav.at(e, s, 1), dir = dx * Math.cos(o.h) + dz * Math.sin(o.h) < 0 ? -1 : 1, far = dir > 0 ? e.len - s : s;
    for (let k = 0; k < 20 && far < REGARD; k++) {
      const n = dir > 0 ? e.b : e.a, [, , x, z] = tip(nav, e, dir, true);
      if (on.has(n)) break;
      on.set(n, { far, h: Math.atan2(z, x), cls: e.cls });
      let best = null, most = 0.7;
      for (const w of nav.nodes[n].out) {
        if (w.e === e || !w.e.main) continue;
        const [, , ox, oz] = tip(nav, w.e, w.dir), dot = x * ox + z * oz + (w.e.name === e.name ? 0.2 : 0);
        if (dot > most) (most = dot), (best = w);
      }
      if (!best) break;
      ({ e, dir } = best), (far += e.len);
    }
    return on;
  }
  /** Does this lane come out of a small street into an avenue, without lights? Then the avenue does not stop for it. */
  small(N, L) {
    if (L.sig || L.e.cls < 3) return false;
    N.top ??= N.all.reduce((m, e) => Math.min(m, e.cls), 9);
    return N.top <= 2 && L.e.cls - N.top >= 2;
  }
  /** Is this the way straight on along an avenue, past small streets only? Not where another avenue comes in: its cars found the junction full of a queue for minutes, and theirs reached back into the next ones, until Αλεξάνδρας, Μεσογείων and Βασιλίσσης Σοφίας stood still (30 Dec 2026). */
  over(N, T) {
    N.top ??= N.all.reduce((m, e) => Math.min(m, e.cls), 9);
    return N.top <= 2 && !T.from.sig && T.from.e.cls === N.top && T.to.e.cls === N.top && Math.abs(T.ang) < 0.5 && N.all.every((e) => e === T.from.e || e === T.to.e || (e.cls === N.top ? e.one && e.a === T.node : e.cls - N.top >= 2));
  }
  /** Does a street come into an avenue over one of its lanes, so that whoever waits at the end of it stands in that lane? They may stand in the junction as well then, once it is their turn. The queue on the other lanes of Γρηγορίου Λαμπράκη never left room behind the junction with Αγίου Χαραλάμπους, and a whole lane stood behind one car for a quarter of an hour (Larissa, 30 Dec 2026). */
  juttingIn(N, T) {
    N.top ??= N.all.reduce((m, e) => Math.min(m, e.cls), 9);
    return N.top <= 2 && !T.from.sig && T.from.e.cls > N.top && T.to.e.cls === N.top && this.joins(T.from).some(({ key }) => { const M = this.pieces.get(key); return M && !M.sig && M.e.cls === N.top; });
  }
  /** The streets of the small roundabout that a street is a part of, or null. */
  ring(e) {
    if (e.ring !== undefined) return e.ring;
    let best = null, least = ROUND, name = null;
    const go = (n, len, on) => {
      if (len > least) return;
      if (n === e.a) return void ((best = on), (least = len));
      for (const { e: o, dir, to } of this.nav.nodes[n].out) if (o.one && o.main && dir > 0 && !on.includes(o) && (name === null || o.name === name)) go(to, len + o.len, [...on, o]);
    };
    if (e.one && e.main) {
      go(e.b, e.len, [e]);
      if (!best && e.name) (least = SQUARE), (name = e.name), go(e.b, e.len, [e]);
    }
    return (e.ring = best?.length > 2 ? best : null);
  }
  /** How much rather somebody in L takes the street o because it leads out of a small roundabout, dot: how far that is straight on. Or they drive round and round until it is full, and then nobody gets out any more: three buses at Καραολή και Δημητρίου
      in Thessaloniki, for which this did not hold, stood behind each other all the way round, and everybody else behind them (29 Dec 2026). Where one leaves it straight ahead and stays in it by turning, it is two avenues that cross. */
  leaves(L, o, dot) {
    const round = this.ring(L.e);
    if (!round || round.includes(o.e)) return 1;
    const [, , dx, dz] = tip(this.nav, L.e, L.dir, true), on = this.nav.at(round[(round.indexOf(L.e) + 1) % round.length], 0.1, 1); // on: where the ring goes on
    return round.length < 5 && dot > 0.75 && dx * on[2] + dz * on[3] < 0.5 ? 1 : LEAVE;
  }
  /** How much longer than c a street between two junctions has to be for it to wait in there. Where four of them make a ring, all four are hardly ever free at the same time:
      after a while it goes in where it just fits, and in the end anywhere, as people do. Otherwise all the others would stand behind it until the evening. */
  snug(c) {
    const waited = this.time - c.since;
    return waited > 90 ? -99 : waited > 40 ? 0.3 : 2.5;
  }
  /** It has waited long enough to get into the street it had in mind: it takes another one, as people do. Round a square that is full to the last metre everybody waits for the one in front,
      all the way round, and only somebody who gives up and turns off makes room. */
  rethink(c) {
    const T = c.balk, at = c.route.indexOf(T), box = this.boxes.get(T.node);
    if (at <= c.i) return;
    const turn = box?.first?.c === c ? box.first : null;
    if (turn) box.first = null;
    c.shun = id(T.to.e, T.to.dir);
    this.reroute(c, () => { c.route.length = at, this.leave(c, false), this.plan(c); });
    c.shun = null;
    const now = c.route[at];
    if (turn && now?.node === T.node && now.to.e === T.to.e && now.to.dir === T.to.dir) (turn.T = now), (box.first = turn); // there is no other way: it stays next, or the avenue took its turn from it every 20 s
  }
  /** How many seconds until the whole of c is so many metres on. Behind somebody slow it takes as long as they do. */
  across(c, way) {
    return (way + c.len) / Math.max(Math.min(c.v, c.pace + 2), 4, way / 9) + (c.v < 2 ? 2.5 : 1);
  }
  /** How much room there is on c's way behind the tracks g: up to the last one who stands, or to a red light. Less than none if somebody stands on them, or before them.
      When a tram comes before those ahead have had their next green, that light counts as red: everybody up to there may have to stop. */
  beyond(c, g) {
    const sure = this.nav.trams.due(g, this.time, SOON);
    let wall = 1e9, taken = 0;
    for (const o of this.cabs) if (Math.abs(o.v) < 2.5 && !apart(o, c) && Math.hypot(o.x - c.x, o.z - c.z) < 60) for (let u = g.from - g.to; u < c.len + 4 && u < wall; u += 2) {
      const [x, z] = this.along(c, g.to - c.s + u, (this.p3 ??= [0, 0, 0, 0]));
      if (Math.hypot(o.x - x, o.z - z) < 2.3) wall = u - 2.3;
    }
    for (let i = c.i, at = -g.to; i < c.route.length && at < 40 && at < wall; at += c.route[i++].len) {
      const P = c.route[i];
      for (let q = 0; q < P.cars.length; q++) {
        const o = P.cars[q], rear = at + P.on[q] - o.len / 2;
        if (o === c || o.kind === MOTO || (i === c.i && P.on[q] < c.s)) continue;
        if (o.v < 2.5 || o.halt || (o.quay?.on === P && at + o.quay.s < 30)) wall = Math.min(wall, rear); // or soon will
        else if (rear < 40) taken += o.len + 2;
      }
      if (P.sig && at + P.sig.s > 0 && (this.state(P) || (sure && at + P.sig.s > c.len + 1))) wall = Math.min(wall, at + P.sig.s);
    }
    return wall - taken;
  }
  /** Is it in a junction, or not quite out of one? */
  within(c) {
    return !!c.boxes?.some(([, T]) => c.route.indexOf(T) <= c.i);
  }
  leave(c, all) {
    if (!c.boxes?.length) return;
    c.boxes = c.boxes.filter(([node, T]) => {
      const at = c.route.indexOf(T);
      if (!all && at >= c.i) return true; // still ahead or on it
      if (!all && at >= 0) {
        let out = c.s;
        for (let i = at + 1; i < c.i; i++) out += c.route[i].len;
        if (out < c.len / 2 + 0.4) return true; // tail still inside
      }
      this.boxes.get(node)?.delete(c);
      return false;
    });
  }
  /** How far to the side it goes with a cab beside it, or one that will be there in a moment: not onto it, nor in right before its bonnet, but as near as BERTH, until the cab has got ahead or fallen back. to: where it would like to be.
      A motorcycle also makes room for a cab that comes closer, if nobody is on its other side. c.nigh: how far ahead and how fast the cab beside it is that keeps it from there. */
  clears(c, P, to) {
    c.nigh = null;
    const cabs = this.wary.near(c.x, c.z);
    if (!cabs.length || c.len > 6) return to;
    const cs = Math.cos(c.way), sn = Math.sin(c.way), both = c.hw + 0.9, half = c.len / 2 + 2.3;
    for (const o of cabs) {
      const dx = o.x - c.x, dz = o.z - c.z;
      if (dx * dx + dz * dz > 1600 || apart(o, c) || Math.cos(o.h - c.way) < 0.7) continue;
      const u = dx * cs + dz * sn, w = dz * cs - dx * sn, by = Math.abs(w), dv = o.v - c.v, far = Math.abs(u) > half;
      if (u > half + 0.5 + Math.max(0, -dv) * 1.5 || u < -half - 1 - Math.max(0, dv) * 1.5 - o.v * NEWS || (far && by < both - 0.15)) continue; // the last one: they are in line
      const sign = Math.sign(w) || 1, edge = w + c.side - sign * (both + BERTH);
      if ((to - edge) * sign <= 0) continue;
      c.nigh = by < both - 0.15 && u < 0 ? null : { u, v: o.v }; // whose bumper is in its back is no reason to fall back
      to = (c.side - edge) * sign <= 0 ? edge : c.kind === MOTO ? this.shuns(c, P, edge, sign) : c.side;
    }
    return to;
  }
  /** Is a cab right behind this motorcycle, in its lane? */
  chased(c, P) {
    if (!P.lane || c.v < 1) return false;
    const cs = Math.cos(c.way), sn = Math.sin(c.way);
    return this.wary.near(c.x, c.z).some((o) => {
      const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn;
      return u < 0 && u > -CHASED - o.v && o.v > c.v - 3 && Math.abs(dz * cs - dx * sn + c.side) < 1.6 && Math.cos(o.h - c.way) > 0.8 && !apart(o, c);
    });
  }
  /** To the edge of its lane, so that the cab gets past: to the right, or to the left in the lane at the other edge, unless it is about to turn the other way. */
  lets(c, P) {
    const { n, lo } = this.lanes(P.e, P.dir), side = this.heads(c) || (n > 1 && P.k === lo ? -1 : 1);
    return side * Math.max(0, Math.min(LETS, side * this.shuns(c, P, side * LETS, -side)));
  }
  /** As far towards `to` as there is room for a motorcycle, away from a cab on the side of `sign`. */
  shuns(c, P, to, sign) {
    if (!P.lane) return c.side;
    const { e, dir } = P, own = dir > 0 ? e.fwd : e.bwd, off = this.off(P), [lo, hi] = dir > 0 ? e.free : [-e.free[1], -e.free[0]], cs = Math.cos(c.way), sn = Math.sin(c.way);
    let most = (sign > 0 ? (e.one ? lo + 0.4 : (own[0] - (dir > 0 ? e.bwd : e.fwd)[0]) / 2 + ASTRIDE) : hi - 0.4) - off;
    for (const o of this.around(c.x, c.z)) {
      const dx = o.x - c.x, dz = o.z - c.z, w = dz * cs - dx * sn;
      if (o === c || w * sign > 0 || Math.abs(dx * cs + dz * sn) > (o.len + c.len) / 2 + 1 || Math.abs(w) > 5 || apart(o, c)) continue;
      const at = w + c.side + sign * (o.hw + c.hw + 0.15);
      if ((at - most) * sign > 0) most = at;
    }
    return (most - c.side) * sign >= 0 ? c.side : (to - most) * sign > 0 ? to : most;
  }
  /** The light has changed before it got there: the junctions behind it are for others now. Whoever kept them stood in the way of all who had green, until its own came. */
  yields(c, i) {
    if (c.boxes?.length) c.boxes = c.boxes.filter(([node, T]) => c.route.indexOf(T) <= i || !this.boxes.get(node)?.delete(c));
  }
  state(L) {
    return lightState(L.sig.cl, L.sig.ph, this.time);
  }

  /** Is there room for the two next to each other in one lane? One of them has to be a motorcycle. */
  past(c, o) {
    return (c.kind === MOTO || o.kind === MOTO) && Math.abs(o.side - c.side) > o.hw + c.hw + 0.12;
  }
  /** Moves into a neighbouring lane when the own one is slow. */
  overtake(c, L, gap, to = 0) {
    const lanes = L.dir > 0 ? L.e.fwd : L.e.bwd, { n, lo, hi } = this.lanes(L.e, L.dir);
    if (n < 2 || c.halt || c.softly || Math.abs(c.side) > 0.2 || L.len - c.s < (to ? 14 : 32) || c.s < 4 || gap < 8 || c.v < 1 || long(c.kind) || c.kind === REFUSE) return;
    for (const k of to ? [L.k + to] : [L.k - 1, L.k + 1]) {
      if (k < lo || k > (c.free ? n - 1 : hi)) continue;
      const M = this.lane(L.e, L.dir, k), s = clamp((c.s / L.len) * M.len, 0, M.len), half = c.len / 2 - 2;
      if (!M.cars.every((o, q) => (M.on[q] > s ? !o.halt && M.on[q] - s > gap + half + o.len / 2 + (to ? Math.max(0, c.v - o.v) * 2.2 : 7) : s - M.on[q] > 4 + half + o.len / 2 + Math.max(0, o.v - c.v) * 2.2 + o.v * (to ? 0.3 : 0.5)))) continue;
      const shift = lanes[k] + M.leant(s) - lanes[L.k] - L.leant(c.s), cs = Math.cos(c.h), sn = Math.sin(c.h);
      if (this.fast.near(c.x, c.z).some((o) => {
        const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn, w = -dx * sn + dz * cs;
        return !apart(o, c) && Math.abs(w - shift) < 1.2 + c.hw && u > -9 - half - Math.max(0, o.v - c.v) * 2 && u < gap + half + 12;
      })) continue;
      this.leave(c, true);
      c.blink = Math.sign(shift);
      return this.reroute(c, () => {
        c.route.length = c.i;
        c.route.push(M);
        c.s = s;
        c.bends = null; // it is not in those of the other lane any more
        this.plan(c);
      });
    }
  }

  /** Side by side at the same speed they are a wall for a cab that comes up behind them. So whoever is on the left goes a little faster for some seconds, and whoever is beside it a little slower, until one gets through between them. */
  parting(c, L) {
    const { n, lo, hi } = this.lanes(L.e, L.dir);
    if (n < 2 || this.time < c.parts || long(c.kind)) return;
    const cs = Math.cos(c.h), sn = Math.sin(c.h);
    if (!this.wary.near(c.x, c.z).some((o) => {
      const dx = c.x - o.x, dz = c.z - o.z, u = dx * cs + dz * sn - c.len / 2;
      return u > 0 && u < COMES && o.v > c.v - 1 && Math.abs(dz * cs - dx * sn) < 1.8 && Math.cos(o.h - c.h) > 0.8 && !apart(o, c);
    })) return;
    for (const k of L.k > lo ? [L.k - 1, L.k + 1] : [L.k + 1]) {
      if (k > hi) continue;
      const M = this.lane(L.e, L.dir, k), s = (c.s / L.len) * M.len, q = M.on.findIndex((at) => Math.abs(at - s) < BESIDE), o = M.cars[q];
      if (!o || o.halt || o.v < 4 || long(o.kind)) continue;
      const [first, next] = k < L.k ? [o, c] : [c, o];
      (first.parts = next.parts = this.time + PARTS), (first.share = 1.2), (next.share = 0.88);
      return;
    }
  }
  /** Where its lane ends, or the buses get it, whoever still drives there has to be in the next one a few metres on. People see that coming and go over in good time, if there is room and nobody queues there. */
  crossover(c, L) {
    let run = L.len - c.s;
    for (let i = c.i + 1; i < c.route.length && run < 110; run += c.route[i++].len) {
      const T = c.route[i];
      if (T.lane) continue;
      if (Math.abs(T.ang) > 0.3) return;
      if (Math.abs(T.jog) < 1.6) continue;
      const to = Math.sign(T.jog), k = L.k + to, { n } = this.lanes(L.e, L.dir);
      if (run < c.v * 2 || k < 0 || k >= n) return;
      const M = this.lane(L.e, L.dir, k), s = (c.s / L.len) * M.len;
      if (M.cars.some((o, q) => M.on[q] > s && M.on[q] - s < 45 && o.v < c.v - 3)) return;
      // is it any better there?
      let m = M, off = 9;
      for (let j = c.i + 1; j <= i; j++) if (!c.route[j].lane) {
        const { e, dir } = c.route[j].to, end = brink(m.pts, true);
        off = 9;
        for (let q = 0, all = this.lanes(e, dir); q < all.n; q++) {
          const B = this.lane(e, dir, q), g = joint(end, brink(B.pts, false));
          if (g && Math.abs(g.s) < off) (off = Math.abs(g.s)), (m = B);
        }
      }
      return off < Math.abs(T.jog) / 2 ? this.overtake(c, L, 8, to) : undefined;
    }
  }

  /** Whose lane goes over to the side within a few metres need not do the same, where the street has room beyond it and nobody is there: how many of these metres it leaves for later. c.span: over how many metres it makes up for them, c.eased: how far it is past the junction. */
  eases(c, T) {
    const jog = Math.abs(T.jog), to = Math.sign(T.jog);
    if (jog < ASTEP || c.kind === MOTO || Math.abs(T.ang) > 0.3 || c.v < 2 || c.slip !== null || c.pass !== null || c.halt || Math.abs(c.side) > 0.3 || c.bends?.some((g) => g.w && g.key === T.key)) return 0;
    const B = T.to, { e, dir, k } = B, [lo, hi] = dir > 0 ? e.free : [-e.free[1], -e.free[0]], off = this.off(B) + B.leant(0), room = (to > 0 ? off - (e.one ? lo : Math.max(lo, 1)) : hi - off) - (c.hw - 0.9);
    const left = Math.min(jog - T.len * 0.05, room);
    // how many metres it has for that: also over the next streets, as long as they go straight on. Before a junction there are often two or three of ten metres each
    const wish = left * softly(c);
    let run = B.len;
    for (let i = c.route.indexOf(B) + 1; run < wish && i < c.route.length - 1; i += 2) {
      const T2 = c.route[i], B2 = c.route[i + 1];
      if (Math.abs(T2.ang) > 0.2 || Math.abs(T2.jog) > 3 || (c.len > 6 && (T2.tracks || B2.tracks || B2.shy !== null))) break;
      run += T2.len + B2.len;
    }
    run = Math.min(wish, run * 0.9);
    if (left < 0.4 || run < 11 || (c.len > 6 && (B.shy !== null || T.tracks || B.tracks))) return 0; // `sweep` has worked out where a long one will be beside the tracks
    const far = 15 + c.v * 2, q = k - to, M = q >= 0 && q < (dir > 0 ? e.fwd : e.bwd).length && this.lane(e, dir, q), cs = Math.cos(c.h), sn = Math.sin(c.h);
    if (B.cars.some((o, i) => o.halt && B.on[i] < far) || (M && M.cars.some((o, i) => M.on[i] < far && (o.halt || o.v < c.v - 2 || M.on[i] < 3 + (c.len + o.len) / 2)))) return 0;
    if (c.len > 6 && this.around(c.x, c.z).some((o) => {
      const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn, w = (dz * cs - dx * sn) * -to, both = (c.len + o.len) / 2;
      return o !== c && w > 0.5 && w < 4.5 && u > -both - 4 && u < (o.v < c.v - 2 ? far : both + 4) && Math.cos(o.h - c.h) > 0.5 && !apart(o, c);
    })) return 0; // somebody is beside a long one
    c.span = run;
    return this.wary.near(c.x, c.z).some((o) => { const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn; return u > -9 && u < far && Math.abs(dz * cs - dx * sn) < 5; }) ? 0 : to * left;
  }

  // ---------------------------------------------------------------- «ένα λεπτό μόνο»
  /** Every few minutes somebody ahead of a driver stops at the kerb. */
  halting(dt, drivers) {
    this.halts = this.halts.filter((c) => c.halt);
    const { guests } = this, theirs = guests.filter((c) => c.halt && !long(c.kind)), near = (o, p) => Math.hypot(o.x - p.x, o.z - p.z) < APART;
    for (const p of drivers) {
      if (p.here === false || !this.home(p) || (p.rest = (p.rest ?? 15 + Math.random() * 45) - dt) > 0) continue;
      p.rest = 0.5;
      const c = this.halts.some((o) => near(o, p)) || theirs.some((o) => near(o, p)) ? null : this.idler(p, drivers, theirs);
      if (!c) continue;
      (c.halt = PULL), (c.left = 20);
      this.halts.push(c);
      for (const q of drivers) if (near(c, q)) q.rest = 100 + Math.random() * 120;
    }
    this.called = this.called.filter((c) => c.halt > PULL);
    this.solid = [...this.cabs, ...this.halts.filter((c) => c.halt > PULL), ...this.called, ...guests.filter((c) => c.halt > PULL)];
  }
  /** Who does it: rather somebody in front of this driver, in the same street. */
  idler(p, drivers, theirs) {
    const cs = Math.cos(p.h), sn = Math.sin(p.h);
    let best = null, least = 1e9;
    this.eachNear(p.x, p.z, 230, (c) => { // 210 metres ahead and 90 to the side
      const dx = c.x - p.x, dz = c.z - p.z, u = dx * cs + dz * sn, w = Math.abs(dz * cs - dx * sn), far = u + 4 * w + (Math.cos(c.h - p.h) < 0.7 ? 300 : 0);
      if (u < 35 || u > 210 || w > 90 || far > least || (c.kind > 2 && c.kind !== VAN) || c.look === BLACK || c.look === POLICE || c.guest || c.halt || c.pass !== null || c.v < 3 || Math.abs(c.side) > 0.2) return;
      const near = (o) => Math.hypot(o.x - c.x, o.z - c.z) < APART;
      if (!this.halts.some(near) && !theirs.some(near) && this.kerb(c, drivers)) (best = c), (least = far);
    });
    return best;
  }
  /** Finds a place to stop at the right-hand edge of its street: not where nobody could get past, not by a junction or a crossing, not where they queue, not in the way of the buses that have a lane, and not where a cab is about to start. */
  kerb(c, drivers) {
    const P = c.route[c.i];
    if (!P.lane || P.e.up || P.e.cls > 4 || P.e.speed > 60 || (P.dir < 0 && P.e.one) || this.nav.shut.has(P.e, 100) || this.nav.checks.has(P.e)) return false;
    if (P.e.one && P.e.free[1] - P.e.free[0] < PAST) return false;
    const { n, own } = this.lanes(P.e, P.dir), spot = c.s + Math.max(22, (c.v * c.v) / 3 + 8);
    if (own >= 0 || P.k !== n - 1 || spot < 18 || (P.sig ? P.sig.s : P.len) - spot < 28) return false;
    if (P.cars.some((o, q) => o !== c && P.on[q] > c.s && P.on[q] < spot + 12 && o.v < 5) || this.cabs.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 20)) return false;
    if (P.tracks?.some((z) => spot > z.from - 12 && spot < z.to + 12) || this.quays(P).some((q) => Math.abs(q.s - spot) < 14)) return false;
    // whoever is on the way here has to fit in behind it, and not wait in the junction
    let room = spot - c.len / 2 - 2;
    P.cars.forEach((o, q) => o !== c && P.on[q] < c.s && (room -= o.len + 2));
    for (const [o, T] of this.boxes.get(P.dir > 0 ? P.e.a : P.e.b) || []) if (T.to === P && !P.cars.includes(o)) room -= o.len + 2;
    if (room < 0 || this.facing(P, spot, c.len)) return false;
    const [x, z] = P.at(spot, this.p3 ??= [0, 0, 0, 0]);
    if (drivers.some((p) => p.here === false && Math.hypot(p.x - x, p.z - z) < 60)) return false;
    if (STANDS.some((s) => Math.abs(s.x - x) < RANK && Math.abs(s.z - z) < RANK)) return false; // that is where the cabs queue
    const right = P.dir > 0 ? P.e.free[1] : -P.e.free[0];
    c.spot = spot;
    c.berth = clamp(right - (c.hw - 0.9) - this.off(P), 0, 1.5) - P.leant(spot); // it always stays in the lane with half of it
    return true;
  }
  /** Would somebody who stands here have another one in front, a little further on at the other side? Whoever goes round the one then meets the other, and nobody gets out of there: seen between two buses, for five minutes. */
  facing(P, s, len) {
    const { e, dir } = P;
    if (this.lanes(e, dir).n !== 1 || this.lanes(e, -dir).n !== 1) return false;
    const O = this.lane(e, -dir, 0);
    return O.cars.some((o, k) => {
      const ahead = o.halt ? O.len - (o.halt === PULL ? o.spot : O.on[k]) - s : -1;
      return ahead > 0 && ahead < NOSES + (o.len + len) / 2;
    });
  }
  /** One of those at the kerb, while it stands there. */
  idle(c, dt) {
    const bus = long(c.kind);
    c.v = c.stuck = c.fed = 0;
    const bins = c.kind === REFUSE;
    c.brake = (bus || bins) && c.halt === REST ? 1 : 0;
    c.struck = Math.max(0, c.struck - dt);
    if (c.reply > 0 && (c.reply -= dt) <= 0) this.onHonk?.(c);
    c.left -= dt;
    c.blink = c.halt === OUT ? (bins ? 0 : -1) : bus ? 0 : BOTH;
    if (c.left > 0) return;
    if (c.halt === REST) (c.halt = OUT), (c.left = bus ? 2 : bins ? 0.3 : 1.2), (c.wait = 0); // the indicator first
    else if (bins && (c.wait > 8 || !this.around(c.x, c.z).some((o) => o.round === c && o.pass !== null))) this.served(c); // it has never left its lane: it only waits for those who are beside it just now
    else if (this.free(c, c.wait > 6)) bus || bins ? this.served(c) : (c.halt = 0); // a refuse lorry that did not know it had been there emptied the same bins again
    else (c.left = 0.3), (c.wait += 0.3);
  }
  /** Can it get back into the middle of its lane, or is somebody just coming past? Whoever stands behind it, at its bumper even, is not in the way: it leaves forwards. firm: it has blinked for long enough, and now those who stand there and wait for it no longer keep it, with their nose beside its tail even: a driver who had begun to go round it waited for it, and it for them, for minutes (28 Dec 2026).
      A bus is also let out by those who come up behind it and are not beside it yet. */
  free(c, firm) {
    const cs = Math.cos(c.way), sn = Math.sin(c.way);
    const clear = (o) => {
      const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn, half = (c.len + (o.len || 4.6)) / 2, moves = o.v > 0.7;
      if (o === c || apart(o, c) || Math.abs(dz * cs - dx * sn + c.side) > c.hw + (o.hw ?? 0.9) + 0.15 || u > half + 0.5) return true;
      return -u - half > (moves ? (firm && long(c.kind) ? -0.4 : 3 + o.v * 1.8) : firm ? Math.min(3 - c.len, -c.len / 2) : -0.4);
    };
    return this.around(c.x, c.z).every(clear) && this.cabs.every(clear);
  }
  /** A driver honks: whoever stands at the kerb in front of them hears it. */
  honk(o) {
    const cs = Math.cos(o.h), sn = Math.sin(o.h);
    let best = null, near = CALL;
    for (const c of this.halts) {
      const dx = c.x - o.x, dz = c.z - o.z, u = dx * cs + dz * sn - c.len / 2;
      if (u > -c.len / 2 && u < near && !apart(c, o) && Math.abs(dz * cs - dx * sn) < 5 && Math.cos(c.h - o.h) > 0.3) (near = u), (best = c);
    }
    if (best) this.hears(best);
  }
  /** The first time it only honks back, and the third time in a row it goes. */
  hears(c) {
    if (c.halt !== REST) return;
    if (c.kind === REFUSE) return void ((this.time - c.heard > OFTEN && (c.reply = 0.7)), (c.heard = this.time)); // it honks back, and finishes what it is doing
    if (this.time - c.before < OFTEN) return void (c.left = c.reply = 0);
    if (this.time - c.heard > OFTEN) c.reply = 0.7;
    (c.before = c.heard), (c.heard = this.time);
  }

  /** One that was at the kerb in the city before this one, or on its way there: see server/handover.ts. */
  stands(c) {
    if (!long(c.kind)) this.halts.push(c);
    else if (c.halt > PULL) this.called.push(c);
  }

  // ---------------------------------------------------------------- the stops of the buses
  /** Where a bus stands in a lane, stop by stop: { on: the lane, s: its middle, lo: as far back as it may stand, berth, x, z, bus, wired: who calls there }. Only by the kerb, with both ends out of junctions, crossings and tracks. A stop without a place for that has none. */
  quays(P) {
    const { halts, trams } = this.nav;
    if (!halts || P.quays) return P.quays || NONE;
    const out = (P.quays = []), { e, dir } = P, half = LENS[BUS] / 2, p = [0, 0, 0, 0];
    if (P.k === this.lanes(e, dir).n - 1) for (const { s, x, z, bus, wired } of halts.get(id(e, dir)) || []) {
      // the nearest point of the lane, which may be longer or shorter than the street
      const about = s - this.trim(e, dir > 0 ? e.a : e.b);
      let at = about, best = 1e9;
      for (let u = about - 12; u <= about + 12; u += 0.5) if (u > 0 && u < P.len) { P.at(u, p); const d = Math.hypot(p[0] - x, p[1] - z); if (d < best) (best = d), (at = u); }
      if (at < 0.6 || at > P.len - 0.6) at = about; // it is where the junction begins
      const after = P.sig && at > P.sig.s + 1.5, lo = after ? P.sig.s + half + 5 : half + 0.5, hi = (P.sig && !after ? P.sig.s - 0.2 : P.len) - half - 0.6, spot = Math.min(Math.max(at - 2, lo), hi); // its first door by the pole
      if (hi < lo || spot < at - 8 || spot > at + 6 || P.tracks?.some((g) => spot + half + 2 > g.from && spot - half - 0.5 < g.to)) continue;
      let berth = clamp((dir > 0 ? e.free[1] : -e.free[0]) - (HALF[BUS] - 0.9) - this.off(P), 0, 1.5); // as in `kerb`
      if (P.k > 0 && this.off(P) + berth - this.off({ e, dir, k: P.k - 1 }) < HALF[BUS] + 0.9) continue; // lanes so narrow that the next one would be shut as well
      if (P.shy !== null) {
        const near = (side) => trams.spans(0, 1, 0.1, (_, look) => { for (const u of [-half, 0, half]) for (const v of [-HALF[BUS], HALF[BUS]]) P.at(spot + u, p), look(p[0] - p[3] * (side + v), p[1] + p[2] * (side + v)); });
        if (near(berth)) berth = P.shy;
        if (near(berth)) continue;
      }
      out.push({ on: P, s: spot, lo, berth: berth - P.leant(spot), x, z, bus, wired });
    }
    return out.sort((a, b) => a.s - b.s);
  }
  /** Where the refuse lorry stands in a lane to empty the bins beside it, as `quays`: its tail just past the last of them. It stays in the lane, so others wait behind it wherever there is no room to go round it. Not where a bus stops or has
      a lane, not on a bridge or a fast road, nor beside a rank; and with both ends out of junctions, crossings and tracks. */
  skips(P) {
    const { bins } = this.nav;
    if (!bins || P.skips) return P.skips || NONE;
    const out = (P.skips = []), { e, dir } = P, half = LENS[REFUSE] / 2, { n, own } = this.lanes(e, dir);
    if (P.k !== n - 1 || own >= 0 || e.up || e.cls > 4 || e.speed > 60 || (dir < 0 && e.one)) return out;
    for (const { s, x, z, n } of bins.get(id(e, dir)) || []) {
      const spot = s - this.trim(e, dir > 0 ? e.a : e.b) + BEHIND + half;
      if (spot < half + 0.5 || spot > (P.sig ? P.sig.s - 0.2 : P.len) - half - 0.6 || P.tracks?.some((g) => spot + half + 2 > g.from && spot - half - 2 < g.to)) continue;
      if (this.quays(P).some((q) => Math.abs(q.s - spot) < 16) || STANDS.some((r) => Math.abs(r.x - x) < RANK && Math.abs(r.z - z) < RANK)) continue;
      out.push({ on: P, s: spot, lo: spot - 0.5, berth: 0, x, z, n });
    }
    return out.sort((a, b) => a.s - b.s);
  }
  /** The next stop on the way of a bus, or of the refuse lorry while its shift lasts. */
  call(c) {
    if (c.halt) return;
    c.quay = null;
    const bins = c.kind === REFUSE, again = bins ? NEXT_BINS : AGAIN;
    if (bins && !(c.shift > this.time)) return;
    for (let i = c.i, at = -c.s; i < c.route.length; at += c.route[i++].len) if (c.route[i].lane && !this.nav.shut.has(c.route[i].e)) for (const q of bins ? (this.nav.checks.has(c.route[i].e) ? NONE : this.skips(c.route[i])) : this.quays(c.route[i])) {
      if (at + q.s < 1 || !(bins || (c.kind === TROLLEY ? q.wired : q.bus)) || (c.last && Math.hypot(q.x - c.last.x, q.z - c.last.z) < again)) continue;
      c.quay = q;
      return;
    }
  }
  /** It has been there, or could not stop. */
  served(c) {
    (c.last = c.quay), (c.halt = 0);
    this.call(c);
  }
  /** Somebody on the way to a stop: how fast it may be. In the street of the stop it looks for its place, behind whoever stands there already. */
  nears(c, P) {
    const q = c.quay;
    let to = q.s - c.s;
    for (let i = c.i; c.route[i] !== q.on; i++) { if (i === c.route.length) return this.call(c), 99; to += c.route[i].len; }
    const far = (d) => c.v * c.v > 5 * (d + 1.5); // too late for that
    if (far(to)) return this.served(c), 99;
    if (q.on !== P || to > 45) return Math.sqrt(GENTLE * Math.max(to, 0)) + 0.3;
    let s = q.s;
    for (let more = true; more; ) {
      more = false;
      for (let k = 0; k < P.cars.length; k++) {
        const o = P.cars[k], at = o.halt === PULL ? Math.max(o.spot, P.on[k]) : P.on[k];
        if (o !== c && o.halt && at > c.s && at - o.len / 2 < s + c.len / 2 + 1.5 && at + o.len / 2 > s - c.len / 2) (s = at - o.len / 2 - 1.6 - c.len / 2), (more = true);
      }
    }
    if (s < q.lo || s < q.s - 18 || far(s - c.s) || this.facing(P, s, c.len)) return this.served(c), 99; // no room there, or it would be the third: it goes on
    if (c.pass !== null || c.side < -0.8) return this.served(c), 99; // it is still going round somebody
    (c.halt = PULL), (c.spot = s), (c.berth = c.side + clamp(q.berth - c.side, -INTO * (s - c.s), INTO * (s - c.s))), (c.left = c.kind === REFUSE ? 20 : 90), c.kind === REFUSE && this.halts.push(c); // it stands straight, also where there was no room to get all the way in
    return 99;
  }

  // ---------------------------------------------------------------- one tick
  remove(c) {
    const i = this.cars.indexOf(c);
    if (i >= 0) this.leave(c, true), (c.halt = 0), this.cars.splice(i, 1), (this.sorted = false);
  }
  /** Somewhere else altogether: everybody new. */
  clear() {
    for (const c of this.cars) this.leave(c, true);
    this.cars.length = this.guests.length = this.halts.length = this.called.length = 0;
    this.sort(), (this.sorted = false);
  }
  /** drivers: who might see a car vanish. The cars mind this.cabs. */
  step(tick, drivers, wet) {
    const { cars, guests } = this, beat = ++this.beat;
    // who is on which piece, tails included
    for (const p of this.touched) (p.cars.length = p.on.length = 0), p.lane || (this.bends[p.node].length = 0);
    this.touched.length = 0;
    const put = (p, c, s) => {
      if (!p.cars.length) {
        this.touched.push(p);
        if (!p.lane) (this.bends[p.node] ??= []).push(p);
      }
      p.cars.push(c), p.on.push(s);
    };
    for (const all of [cars, guests]) for (const c of all) {
      put(c.route[c.i], c, c.s);
      for (let i = c.i - 1, s = c.s; i >= 0 && s < c.len / 2 + 0.5; i--) (s += c.route[i].len), put(c.route[i], c, s);
    }
    if (!this.sorted) this.sort(); // fill() has done so, and nobody has moved since
    this.sorted = false;
    this.detour();
    this.halting(tick, drivers);
    this.nav.trams?.drive(this.time, this);
    const walkers = this.people ? [...this.people.walkers, ...(this.people.others || [])].filter((w) => w.on) : [];
    this.afoot.spread(walkers);

    this.eyes.spread(drivers);
    for (const o of this.cabs) (o.slows = tick > 0 && o.sped !== undefined ? clamp((o.v - o.sped) / tick, -9, 0) : 0), (o.sped = o.v); // the page says how fast they are, not how hard they brake
    this.wary.spread(this.cabs), this.fast.spread(this.cabs);
    if (!this.nine) this.strays();
    else {
    const some = (which) => (guests.length ? [...cars.filter(which), ...guests.filter(which)] : cars.filter(which));
    this.odd.spread(some((c) => Math.abs(c.side) > 0.7));
    this.still.spread(some((c) => c.halt > PULL));
    }
    for (let n = cars.length - 1; n >= 0; n--) {
      const c = cars[n];
      const lost = this.lost(c);
      if ((beat + c.n) % 5 === 0 || c.pd === undefined || lost) {
        // gone from sight: far behind, stuck, at the end of the road, or one too many for this hour
        let pd = 1e12, hidden = true, spare = true;
        for (const p of this.eyes.near(c.x, c.z)) {
          const d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2;
          if (d < pd) pd = d;
          if (!hidden && pd < CLOSE * CLOSE) break; // it stays, and how much nearer somebody else is makes no difference
          if (d < NEAR * NEAR) (hidden &&= !this.needed(c, p, d)), (spare &&= p.has > p.want + 1);
        }
        c.pd = Math.sqrt(pd);
        if (lost || c.pd > NEAR || (hidden && !c.lined && ((c.pd > 250 && !(c.shift > this.time)) || c.stuck > 25 || c.stood > JAMMED[1] || c.fed > 75 || c.done || (c.pd > 120 && spare && !(c.shift > this.time)) || (this.nav.shut.on.length && c.route[c.i].lane && this.nav.shut.full(c.route[c.i].e))))) {
          for (const p of this.eyes.near(c.x, c.z)) if ((c.x - p.x) ** 2 + (c.z - p.z) ** 2 < NEAR * NEAR) p.has--;
          this.leave(c, true);
          c.halt = 0;
          cars[n] = cars[cars.length - 1];
          cars.pop();
          continue;
        }
      }
      // the city has many to work out: who stands behind somebody who stands, or is far from everybody, gets their turn less often, and then for all that time
      if (this.thrift && (beat + c.n) & (!(c.v || c.struck > 0 || c.front?.v) || c.pd > FARTHER ? 3 : c.pd > CLOSE ? 1 : 0)) {
        c.late += tick;
        continue;
      }
      this.dt = tick + c.late;
      c.late = 0;
      c.beat = beat;
      this.drive(c, this.dt, wet, this.afoot.near(c.x, c.z));
    }
    if (this.pieces.size > this.many) {
      const keep = new Set([...cars, ...guests].flatMap((c) => c.route));
      for (const [k, p] of this.pieces) if (!keep.has(p)) this.pieces.delete(k);
      for (const p of keep) p.hits?.clear(), p.over?.clear();
      this.many = Math.max(MANY, this.pieces.size * 1.5); // with a hundred drivers that many are in use, and to look through them at every step would double the work
    }
  }
  /** `odd` and `still` in one go, and without a new list of either at each step. */
  strays() {
    const { cars, guests, aside, kerbs } = this;
    let a = 0, k = 0;
    for (const all of [cars, guests]) for (let q = 0; q < all.length; q++) {
      const c = all[q];
      if (Math.abs(c.side) > 0.7) aside[a++] = c;
      if (c.halt > PULL) kerbs[k++] = c;
    }
    (aside.length = a), (kerbs.length = k);
    this.odd.spread(aside), this.still.spread(kerbs);
  }
  /** How far along a lane the first car waits for the police. */
  before(o, L) {
    return o.s - this.trim(L.e, L.dir > 0 ? L.e.a : L.e.b);
  }
  /** The police let it go, and when many wait, one or two of those behind it as well. */
  pass(c, L, check) {
    const n = this.waiting(c, L), more = n > 6 ? 2 : n > 3 ? 1 : 0, next = L.cars.filter((o, q) => o !== c && L.on[q] < c.s && o.clear !== check).sort((a, b) => b.s - a.s).slice(0, more);
    for (const o of [c, ...next]) (o.clear = check), (o.tested = 0);
  }
  /** How many wait behind the first car of a queue. A cab counts for more, see CAB in check.js, and not before it stands: or else the queue is gone by the time it gets there. */
  waiting(c, L) {
    const cs = Math.cos(c.h), sn = Math.sin(c.h);
    let n = 0;
    for (let q = 0; q < L.cars.length; q++) if (L.on[q] < c.s) n++;
    for (const o of this.cabs) { const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn; if (u < 0 && u > -50 && Math.abs(o.v) < 2 && Math.abs(dz * cs - dx * sn) < 1.7 && !apart(o, c)) n += CAB; }
    return n;
  }
  /** What one of them makes of what it sees. */
  drive(c, dt, wet, walkers) {
    if (c.halt > PULL) return this.idle(c, dt);
    c.done = false;
    const soon = (this.soon ??= {}), P = c.route[c.i], brakes = 1.9, moto = c.kind === MOTO, half = c.len / 2;
    // speed for the street, and for the bends to come
    let wish = Math.min(P.v * c.eager, 17) * (1 - 0.18 * wet) * (this.time < c.parts ? c.share : 1), a = 1e9;
    const stops = this.nav.checks.lines, police = P.lane ? stops.get(id(P.e, P.dir)) : null, queues = !!police && c.clear !== police.id && !long(c.kind) && this.before(police, P) > c.s; // it stands in the queue of an alcohol test
    if (c.lined && !queues) c.lined = 0; // from now on it is one of the others
    if (P.ang) wish = Math.min(Math.sqrt(wish * wish + 3 * Math.max(0, c.s - P.len * 0.55)), Math.min(P.to.v * c.eager, 17)); // out of a bend one speeds up before it ends
    const reach = Math.max(14, c.v * 3.2 + 10), pull = moto ? 2.8 : c.len > 7 ? 1.3 : 2.3;
    const follow = (gap, vl, s0, why, least = -99) => {
      const star = s0 + Math.max(0, c.v * 1.05 + (c.v * (c.v - vl)) / 4.1), r = c.v / Math.max(wish, 0.5), q = star / Math.max(gap, 0.15);
      const w = Math.max(pull * (1 - r * r * r * r - q * q), least);
      if (w < a) (a = w), (c.why = why);
    };
    const behind = (gap, v, a) => (v ? Math.min(a || 0, 0) : 0) - Math.max(0, c.v - v) ** 2 / (2 * Math.max(gap - 0.5, 0.15)) - EASE; // what it takes not to touch somebody who drives at v and brakes with a
    const enough = (d) => (-c.v * c.v) / (1.6 * Math.max(d - 0.3, 0.15)) - 0.5; // what it takes to stand before a line, and a quarter more
    let run = -c.s, lead = null, gapTo = 1e9, bar = null, held = false, ahead = null, room = 1e9, over = -1e9; // over: how far to the end of the tracks that it is just crossing, bar: how far to the last stop line on the way, held: the light there is red, ahead: the next in this lane, for whom rides past them
    // the tram does not stop: nobody waits on its tracks, or crosses them when it is near
    const gap = c.hw + 0.5; // before tracks: the corner of a wide one gets there first
    const asked = this.time - c.asked < ASKED; // a tram stands before it and cannot go on
    if (c.rails) for (const g of c.rails) {
      const d = g.from - c.s - half - gap;
      if (d > reach || g.to < c.s - half) continue;
      const due = this.nav.trams.due(g, this.time, this.across(c, d + g.to - g.from), c);
      const edge = due && c.v < 0.5 && d <= -gap && d > -gap - 1.5 && this.nav.trams.misses(c); // it stands with no more than its nose over the line, and the tram gets past that
      if (!edge && (d < -gap || c.v * c.v > 10 * (d + gap) || (asked && d < 0.5 && !due))) { over = g.to - c.s; continue; } // on them already, or too fast to stop before them
      if (due || this.beyond(c, g) < c.len + 1) follow(Math.max(d, 0.05) + 0.5, 0, 0.7, 'tracks'), (c.atLight ||= due);
    }
    for (let i = c.i; i < c.route.length && run < reach + 25; i++) {
      const Q = c.route[i];
      if (i > c.i) wish = Math.min(wish, Math.sqrt(Q.v * Q.v * c.eager ** 2 + 2 * brakes * Math.max(0, run - 1)));
      for (let q = 0; q < Q.slow.length; q++) { const [s, v] = Q.slow[q]; if (run + s > -2) wish = Math.min(wish, Math.sqrt(v * v + 2 * brakes * Math.max(0, run + s))); }
      // whoever is in front
      if (!lead && Q.cars.length) {
        let best = 1e9;
        for (let q = 0; q < Q.cars.length; q++) {
          const o = Q.cars[q], d = run + Q.on[q];
          if (o === c || d < 0.01 || (d < 0.3 && o.route[o.i] !== Q) || o.halt > PULL) continue; // those at the kerb come below, with the cabs
          if (moto && d - half - o.len / 2 < room) (room = d - half - o.len / 2), (ahead = o);
          if (d < best && !((moto || o.kind === MOTO) && this.past(c, o))) (best = d), (lead = o);
        }
        if (lead) gapTo = best - half - lead.len / 2;
      }
      // and in a junction whoever is ahead on another way through it that has just parted from ours, or comes into the same lane: they drove into each other there (30 Dec 2026)
      const ways = Q.lane ? null : this.bends[Q.node];
      if (ways) for (let w = 0; w < ways.length; w++) {
        const R = ways[w], parts = R.from === Q.from;
        if (R === Q || (!parts && R.to !== Q.to)) continue;
        for (let q = 0; q < R.cars.length; q++) {
          const o = R.cars[q], at = parts ? R.on[q] : Q.len - R.len + R.on[q], d = run + at;
          if (o === c || o.halt || d > reach + half || d < 0 || (d === 0 && o.n > c.n)) continue;
          const p = Q.at(clamp(at, 0, Q.len), (this.p5 ??= [0, 0, 0, 0]));
          if (Math.abs((o.z - p[1]) * p[2] - (o.x - p[0]) * p[3] - c.side) < c.hw + o.hw) follow(Math.max(d - half - o.len / 2, 0.05), o.v, 1.3, 'turns', behind(d - half - o.len / 2, o.v, o.a));
        }
      }
      if (Q.lane) {
        const left = run + Q.len;
        // where a slip road comes in over this lane whoever is nearer to the junction goes first, and the next one behind them, from whichever of the two
        for (const { key, here, there } of this.joins(Q)) {
          const M = left - half - here < reach && this.pieces.get(key);
          const line = M?.sig ? M.len - M.sig.s - 0.5 : 1e9; // those who are still before their lights do not count
          if (M) for (let q = 0; q < M.cars.length; q++) {
            const o = M.cars[q], to = M.len - M.on[q];
            if (o === c || to - o.len / 2 > line || o.kind === MOTO || moto || to - o.len / 2 > there + BEFORE || to > left || (to === left && o.n > c.n)) continue;
            follow(Math.max(left - to - half - o.len / 2, left - half - here, 0.05), o.v, 1.9, 'joins', behind(Math.max(left - to - half - o.len / 2, left - half - here), o.v, o.a));
            if (c.why === 'joins') c.meets = i;
          }
        }
        if (Q.sig) {
          const d = run + Q.sig.s - half + (c.slip ? 1.5 : 0), st = this.state(Q);
          if (d > -1.2) (bar = d), (held ||= st === 2);
          if (d > -1.2 && d < reach + 12 && d + half - c.len > over && !(asked && d < 1)) { // rather over the line than on the tracks
            if (st === 2 || (st === 1 && d > (c.v * c.v) / 7)) {
              // where the line is so near to tracks that a long one would stand there with its nose in the way of the tram, it stops before them. The two of them waited for each other for ever
              const g = c.rails?.find((g) => g.from - c.s - half - gap < d && g.to - c.s + half > d), off = g ? g.from - c.s - half - gap : d, at = off > -0.3 && c.v * c.v < 10 * (off + gap) ? off : d;
              follow(Math.max(at, 0.05) + 0.6, 0, 0.7, 'light', enough(at)), (c.atLight = d < 40), this.yields(c, i);
            }
          }
        }
        if (stops.size) {
          const o = stops.get(id(Q.e, Q.dir)), d = o && o.id !== c.clear && !long(c.kind) ? run + this.before(o, Q) - half : -9;
          if (d > -1.2 && d < reach + 12) {
            follow(Math.max(d, 0.05) + 0.6, 0, 0.7, 'police'), (c.atLight = d < 40);
            if (d < 1.2 && c.v < 0.1 && (c.tested += dt) > takes(this.waiting(c, Q), c.n)) this.pass(c, Q, o.id);
          }
        }
        const T = c.route[i + 1];
        if (!T && !c.end) break; // simply not planned that far yet
        if (!T) follow(Math.max(left - half - 3, 0.05), 0, 0.8, 'end'), (c.done = true);
        else if (left - half < reach) {
          const N = this.nav.nodes[T.node], g = c.rails?.find((g) => g.from - c.s < left && g.to - c.s > left - c.len - 1), rail = g && g.from - c.s - half > 0 ? g.from - c.s - half - gap : 1e9; // tracks right before it: one waits before those
          const line = Math.min(bar ?? left - half - 0.6, rail);
          if ((N.deg > 2 || T.merge) && !held && Math.min(left - half, rail) < Math.max(7, (c.v * c.v) / 4.4 + 5) && !this.mayEnter(c, T, left - half, 0, over > 0 || asked || (this.within(c) && c.stuck > HELD) ? 2 : 0)) (c.balk = T), follow(Math.max(line > 0 ? line : left - half - 0.3, 0.05) + 0.4, 0, 0.6, 'junction ' + c.no, enough(line > 0 ? line : left - half - 0.3));
        }
        if (T && this.nav.nodes[T.node].deg > 2) bar = null; // that line was for this junction
      }
      run += Q.len;
    }
    c.pace = lead && gapTo < 20 ? lead.v : 99;
    c.front = lead;
    // somebody who comes in close in front and is no slower is no reason to stand on the brake: one falls back a little. By the formula alone it stopped dead in the middle of the road. What it takes not to touch them is what the difference in speed asks for
    if (lead) follow(Math.max(gapTo, 0.05), lead.v, lead.kind === MOTO || moto ? 1.3 : 1.9, 'lead', behind(gapTo, lead.v, lead.a));

    // a motorcycle that has ridden between the others goes back into its lane where there is room for it, and not into somebody's side: it falls back a little, or gets ahead of them
    if (moto) {
      const near = Math.abs(c.side) > 0.9 && c.slip === null && c.pass === null && !c.halt, by = near && ahead && room < 0.8;
      c.out = by || (near && P.cars.some((o, q) => o !== c && P.on[q] <= c.s && c.s - P.on[q] < half + o.len / 2 + 0.5 + Math.max(0, o.v - c.v))) ? (c.out || 0) + dt : 0; // one from before a release has no `out` yet
      if (by && c.out < ASIDE) wish = Math.min(wish, Math.max(ahead.v - 1.5, 1));
      if (c.nigh && c.nigh.v > 1 && c.nigh.u > -c.nigh.v * NEWS) { // a cab goes first, and it falls back behind that one without a hurry
        const v = Math.max(c.nigh.v - 1.5, 1);
        if (c.v <= v) wish = Math.min(wish, v);
        else if (a > -1.5) (a = -1.5), (c.why = 'aside');
      }
    }

    // a cab with somebody at the wheel, wherever it is, and where it will be in a moment, or a car at the kerb: the nearest that is in the way
    let mine = null, cab = null;
    const odd = this.odd.near(c.x, c.z), still = this.still.near(c.x, c.z), cabs = this.wary.near(c.x, c.z), far = (reach + half + 12) ** 2;
    for (let q = 0, n = cabs.length + still.length; q < n; q++) {
      const o = q < cabs.length ? cabs[q] : still[q - cabs.length];
      if ((c.x - o.x) ** 2 + (c.z - o.z) ** 2 > far) continue;
      // a cab with its nose in our side is not in our way, and is only held there by us: the two waited for each other until its driver gave up (27 Dec 2026). And past one that only touches our corner we get as well
      let b = this.blockage(c, o, o.halt ? o.len : 4.6, reach + 6, !o.halt && c.sore > SHOCK ? -GRAZE : 0.1, o.halt ? undefined : 0);
      if (!b && Math.abs(o.v) > 1.5) {
        // whoever goes our way finds us further on as well by then: only what is left of the speed counts. Without that, a cab that followed closely was believed to be in front of us in a moment, and got the brakes in its face
        const ways = Math.max(0, Math.cos(o.h - c.h)), on = (o.v - c.v * ways) * AHEAD;
        if (ways < 0.7 || (o.x - c.x) * Math.cos(c.h) + (o.z - c.z) * Math.sin(c.h) > half - 2.3) { // and one whose nose is behind ours looks out for itself
          Object.assign(soon, { x: o.x + Math.cos(o.h) * on, z: o.z + Math.sin(o.h) * on, h: o.h, v: o.v, deck: o.deck });
          b = this.blockage(c, soon, 4.6, reach, -0.15);
        }
      }
      if (b && (!mine || b.gap < mine.gap)) (mine = b), (cab = o);
    }
    const stands = (o) => Math.abs(o.v) < 0.7, nobody = (o) => { // two who wait for each other: one of them squeezes past, all the way, and not a hand's breadth until it counts as moving again
      if (this.time < c.until && stands(o) && c.over.includes(o)) return true;
      if (c.stuck < 12 || (o.stuck < 12 && o.stood < 30) || (c.stuck < RING && (o.kind === MOTO ? moto && c.n > o.n : moto || c.n > o.n))) return false;
      if (this.time < c.until) c.over.push(o);
      else (c.over = [o]), (c.until = this.time + SQUEEZE);
      return true;
    };
    if (mine && c.pass === null) follow(Math.max(mine.gap, 0.05), mine.v, !stands(cab) ? 2.2 : !cab.halt || !long(c.kind) ? 3.6 : c.halt ? 1.4 : 8, 'cab', behind(mine.gap, mine.v, cab.slows)); // a bus needs more room to get out from behind one at the kerb, unless it stops there as well
    // of two motorcycles side by side in one lane the one further along goes first, whichever way they point: one that had just swung aside took the other for the one in front, which waited for it as well, and at every red light they began to count anew. A replay of a morning on which Αμαλίας stood for twenty minutes locked up behind two of them, before the tracks (30 Dec 2026)
    const after = (o) => { const q = moto && o.kind === MOTO ? P.cars.indexOf(o) : -1; return q >= 0 && (P.on[q] < c.s || (P.on[q] === c.s && o.n > c.n)); };
    for (const o of odd) if (o !== c && o !== lead && !(o.halt > PULL)) {
      // of two next to each other the one in front goes, and a motorcycle lets the others go
      const u = (o.x - c.x) * Math.cos(c.h) + (o.z - c.z) * Math.sin(c.h);
      if (Math.cos(o.h - c.h) > 0.7 && u < (o.kind === MOTO && !moto ? half - 0.6 : 0)) continue;
      if (after(o) || nobody(o)) continue;
      const b = this.blockage(c, o, o.len, reach, 0);
      // leave someone going round the cab enough space to get back in
      if (b && b.gap > -c.len) follow(Math.max(b.gap, 0.05), b.v, o.pass !== null && Math.cos(o.h - c.h) < -0.4 ? 11 : 2, 'loose');
    }
    // somebody on the zebra. A motorcycle that rides past those who have stopped for them is back in its lane right after: it minds the whole way from here to there
    for (const w of walkers) if (Math.abs(w.x - c.x) < 26 + half && Math.abs(w.z - c.z) < 26 + half) {
      const b = this.blockage(c, w, 0.7, Math.min(reach, 24), 0.25 + (moto ? Math.abs(c.side) : 0));
      if (b && b.gap > -0.5) follow(Math.max(b.gap, 0.05), 0, 1.4, 'walker');
    }
    // half way into the next lane: mind whoever is still in front in this one
    if (c.pass === null && Math.abs(c.side) > 0.3) for (const o of this.around(c.x, c.z)) if (o !== c && o !== lead && Math.abs(o.x - c.x) < 18 + half && Math.abs(o.z - c.z) < 18 + half) {
      if (after(o) || nobody(o)) continue;
      const Q = o.route[o.i];
      if (moto && c.slip === null && P.lane && Q.lane && Q.e !== P.e && stands(o)) continue; // that one waits at the end of another street, and those in the middle of this lane get past it as well: it waited for the lane to clear, the motorcycle for it, and all of Βασιλίσσης Σοφίας for the two of them (30 Dec 2026)
      const b = this.blockage(c, o, o.len, 16, -0.1);
      if (b && b.gap > -half && moto && c.stood > HELD && stands(o) && this.inLane(c, o)) { // where the lanes bend, one that rides between two of them has the corner of a car in the other one before it. It gets past in the middle of its own, and those behind it do as well: they stood through one green after another on Γρηγορίου Λαμπράκη in Larissa (30 Dec 2026)
        (c.slip = null), this.time < c.until ? c.over.push(o) : ((c.over = [o]), (c.until = this.time + SQUEEZE));
        continue;
      }
      if (b && b.gap > -half) follow(Math.max(b.gap, 0.05), b.v, 1.2, 'beside');
    }
    if (c.pass !== null) for (const o of this.around(c.x, c.z)) if (o !== c && o !== lead && Math.cos(o.h - c.h) < 0.4) {
      const b = this.blockage(c, o, o.len, 12, 0);
      if (b && b.gap > -c.len) follow(Math.max(b.gap, 0.05), 0, 1.2, 'oncoming');
    }

    if (queues && c.stuck < PATIENCE) c.honked = true; // everybody can see why nobody moves
    // going round the cab, or whoever stands at the kerb
    if (c.pass !== null) {
      const o = c.round, dx = o.x - c.x, dz = o.z - c.z, u = dx * Math.cos(c.h) + dz * Math.sin(c.h);
      if (u < -1 - (o.halt ? o.len / 2 : 2.3) - half || Math.hypot(dx, dz) > 20 + half || !this.solid.includes(o)) this.next(c, o);
      else if ((!stands(o) || ((c.think += dt) > 0.4 && ((c.think = 0), this.room(c, c.pass0, o) === null))) && u > half + (o.halt ? o.len / 2 - 0.4 : 1.9) && Math.abs(c.side) < 0.7) c.pass = null;
      else wish = Math.min(wish, Math.abs(c.pass - c.side) > 0.8 ? 3 : 4.5); // slowly out, and past it
    } else if (mine && stands(cab) && c.v < 0.4 && mine.gap < 9 && (cab.halt !== OUT || mine.gap < 0.5) && !(queues && c.stuck < PATIENCE) && !(cab.halt && long(c.kind) && mine.gap < 6.5)) {
      if ((c.wait += dt) > 2.2) {
        const dx = cab.x - c.x, dz = cab.z - c.z, h = c.way, at = -dx * Math.sin(h) + dz * Math.cos(h) + c.side;
        c.pass0 = at;
        c.pass = this.room(c, at, cab);
        c.round = cab;
        c.wait = 1.2;
      }
    } else c.wait = 0;
    // no room to go round for so long: honk until it goes
    if (mine && cab.halt && !long(cab.kind) && mine.gap < 8 && c.stuck > 20 && (c.temper -= dt) < 0) (c.temper = 1.6 + Math.random()), this.onHonk?.(c), this.hears(cab);
    if (c.quay && !c.halt) wish = Math.min(wish, this.nears(c, P));
    if (c.halt) {
      const to = c.spot - c.s, bins = c.kind === REFUSE, bus = long(c.kind) || bins;
      wish = Math.min(wish, Math.sqrt((bus ? GENTLE : 3) * Math.max(to, 0)) + 0.3);
      if (to < -3 || (c.left -= dt) < 0 || (bus && c.pass !== null)) bus ? this.served(c) : (c.halt = 0); // did not work out
      else if (to < 0.4 || (to < 4 && c.v < 0.4 && c.s > c.len / 2)) (c.halt = REST), (c.left = bins ? stays(c.quay?.n ?? 1) : bus ? STAY[0] + Math.random() * (STAY[1] - STAY[0]) : 40 + Math.random() * 50), bus && !bins && this.called.push(c), (c.heard = c.before = -99), (c.reply = 0); // a little short of it will do, but not with its tail in the junction
    }

    // a motorcycle does not wait behind the others: it rides between them, to the front, and is in its lane again when nobody is beside it
    if (moto) {
      const to = this.heads(c);
      if (c.slip !== null) {
        wish = Math.min(wish, c.slip * to < 0 && ahead ? ahead.v : Math.max(5, (ahead?.v ?? 0) + 4)); // on the wrong side for its turn it stays with the queue, until there is room to get back in
        if (c.slipOn !== P) (c.slipOn = P), (c.slip = queues ? null : P.lane ? this.gap(P, to) : this.nav.nodes[P.node].deg > 2 ? null : c.slip);
        if (c.slip !== null && !(room < 12) && !P.cars.some((o, q) => o !== c && !this.past(o, { kind: MOTO, side: 0, hw: 0.35 }) && P.on[q] - c.s < 3.7 + o.len / 2 && c.s - P.on[q] < 3 + o.len / 2)) c.slip = null;
      } else if (c.pass === null && !queues && ahead && ahead.kind !== MOTO && P.lane && room < 15 && room > 1.5 && ahead.v < 3.5 && c.v > 1 && (Math.abs(c.side) < 0.2 || (c.out && this.gap(P, to) * c.side > 0)) && ahead.route[ahead.i] === P && !P.cars.some((o, q) => o !== c && o.kind === MOTO && Math.abs(P.on[q] - c.s) < 2.5 && Math.abs(o.side - this.gap(P, to)) < 0.8)) (c.slip = this.gap(P, to)), (c.slipOn = P); // not where another one rides already
    }

    if (a > 1e8) a = pull * (1 - (c.v / Math.max(wish, 0.5)) ** 4);
    if (over > 0) c.a = Math.max(c.a, a); // nobody dawdles on the tracks
    this.move(c, P, dt, a, pull, wish, gapTo, lead, mine);
  }
  /** Speeds up or slows down by a, and goes there. wish: how fast it would like to be. lead: whoever is in front, mine: the cab that is in the way. */
  move(c, P, dt, a, pull, wish, gapTo, lead, mine) {
    const moto = c.kind === MOTO, half = c.len / 2;
    if (c.v > wish + 0.3) a = Math.min(a, -1.4 * (c.v - wish));
    // a foot takes its time on the pedals, unless it is a matter of stopping at all. Whoever stands at a red light has to get it off the brake first, some later than others
    const off = a > 0.05; // it wants to go
    if (c.struck > 0) (c.struck -= dt), (c.sore = Math.min((c.sore || 0) + dt, SORE));
    else if (c.sore) c.sore = Math.max(0, c.sore - dt);
    if (c.struck > 0 && c.sore < SHOCK && !moto) a = -9; // a motorcycle that a cab has touched gets out of its way: it used to stand there for as long as it was pushed, with the cab against it
    else a = a > c.a ? Math.min(a, c.a + (c.a < 0 ? 7 : 3) * dt) : a > -4 ? Math.max(a, c.a - 9 * dt) : a;
    a = clamp(a, -8.5, pull);
    c.v = Math.max(0, c.v + a * dt);
    if (c.v < 0.06 && a < 0.05) c.v = 0;
    c.a = c.v || off ? a : c.atLight ? -1.5 - (c.n % 7) * 0.7 : clamp(c.a, -1.5, 0);
    c.brake = a < -0.6 || c.v < 0.1 ? 1 : 0;
    const red = c.atLight;
    // waiting outside a junction: do not keep others from using it, unless one is just setting off (for the foot to be off the brake takes a moment, and whoever lost the junction in that moment had to begin to wait all over again: first cars stood at a green light until it was red, 27 Dec), or still stands in the junction before. But whoever waits in front of us there needs it first
    if (c.v < 0.3 && !off && c.boxes?.length) {
      // and so does whoever goes first where two lanes run into each other: a bus with its tail in the junction before kept the next one from the very car that it let go first, and the two of them stood there for good, with all of Ardittou, Syngrou and Vouliagmenis behind them (29 Dec 2026)
      const inside = this.within(c), front = c.why === 'joins' ? c.meets : lead ? c.route.indexOf(lead.route[lead.i]) : -1;
      c.boxes = c.boxes.filter(([node, T]) => {
        let to = -c.s - half + 0.6;
        const at = c.route.indexOf(T);
        for (let i = c.i; i < at; i++) to += c.route[i].len;
        return at <= c.i || to < 0 || (inside && !(front >= 0 && front < at)) || (this.boxes.get(node)?.delete(c), false);
      });
    }
    c.atLight = false;
    c.stuck = c.v < 0.3 && (!red || (mine && mine.gap < 6)) ? c.stuck + dt : 0;
    c.stood = c.v < 0.3 ? c.stood + dt : 0; // at a light, too
    c.fed = Math.max(0, c.fed + (c.v < 1 ? dt : c.v > 3 ? -2 * dt : 0)); // a queue that has not moved for so long gets shorter where nobody looks
    const waited = Math.max(c.stuck, c.stood - RED);
    if (c.balk && waited > c.enough) this.rethink(c), (c.enough = waited + ENOUGH);
    else if (!c.stood) c.enough = ENOUGH + (c.n % 10);
    c.balk = null;
    if (mine && mine.gap < 6 && c.stuck > 4 && !c.honked && Math.random() < dt * 0.35) (c.honked = true), this.onHonk?.(c);
    if (c.v > 2) c.honked = false;

    // slow car ahead: try the next lane
    if (P.lane && (c.think += dt) > 0.8) {
      c.think = 0;
      const g = Math.min(gapTo, mine ? mine.gap : 1e9), vl = mine && mine.gap < gapTo ? mine.v : lead?.v ?? 99;
      if (g < 26 && vl < wish - 2.5 && c.pass === null && c.slip === null) this.overtake(c, P, g);
      else if (c.v > 4 && c.pass === null && c.slip === null) this.crossover(c, P), this.parting(c, P);
    }

    // sideways: ease into the lane, or round the cab
    const lets = moto && c.pass === null && c.slip === null && this.chased(c, P), go = c.v * dt, to = this.clears(c, P, c.pass ?? c.slip ?? (c.out && c.out < ASIDE ? c.side : c.halt ? c.berth : c.hw > 1.05 ? this.shy(c, P) : lets ? this.lets(c, P) : 0.15 * Math.sin(c.n + c.spin * 0.009))), over = to - c.side, far = Math.abs(over);
    if (lets) c.nigh = null; // that one is still behind: whoever makes room for it must not brake right before its bonnet
    // the wheel is turned, held and turned back: `slope` is how far to the side it goes with every metre, `bend` how much of that may change on the next one. The faster it drives, the longer all of this takes
    const bus = long(c.kind), bend = 1 / Math.max(c.pass !== null ? 1.6 : bus ? 25 : 5, (c.v * c.v) / (c.pass !== null ? 4 : 1.4)), most = c.pass !== null ? 0.9 : bus ? clamp((1.2 * far) / Math.max(P.len - c.s, 1), SLANT, 0.2) : moto ? Math.max(0.2, Math.min(0.35, 1.2 / c.v)) : Math.min(0.2, 1.5 / c.v);
    c.slope += clamp(Math.sign(over) * Math.min(most, Math.sqrt(1.6 * bend * far)) - c.slope, -bend * go, bend * go);
    if (go && far < 0.03 && Math.abs(c.slope) < 0.04) (c.side = to), (c.slope = 0); // whoever stands stays where it is
    else c.side += c.slope * go;

    c.s += go;
    if (c.softly) c.eased += go;
    c.ahead -= go;
    c.spin -= spun(c, go);
    const on = c.i;
    while (c.s >= c.route[c.i].len && c.i < c.route.length - 1) (c.s -= c.route[c.i].len), c.i++;
    if (c.i === c.route.length - 1) c.s = Math.min(c.s, c.route[c.i].len);
    // before its front gets there
    const here = c.route[c.i], T = c.route[c.i + 1];
    if (c.softly && here !== c.softly && c.softly !== T && !(c.eased - c.len < c.span)) c.softly = null;
    if (!c.softly && here.lane && T && here.len - c.s < c.len / 2 + go && here.len - c.s > c.len / 2 - go && (c.owes = this.eases(c, T))) (c.softly = T), (c.eased = c.s - here.len - T.len);
    if (c.i !== on || c.ahead < 90) this.plan(c);
    this.leave(c, false);
    // indicators: for the turn to come, or while changing lane Whoever is about to stop for a minute puts the hazard lights on before they brake: they used to do it once they stood, right before the nose of a cab
    const now = c.route[c.i], nx = now.lane ? c.route[c.i + 1] : now, near = now.lane ? now.len - c.s < 32 : true;
    c.blink = c.halt === PULL ? (long(c.kind) ? 1 : BOTH) : c.softly && Math.abs(c.owes) > 1 ? Math.sign(c.owes) : Math.abs(c.side) > 0.6 && c.slip === null ? Math.sign(to - c.side) : nx && near && Math.abs(nx.ang) > 0.6 ? Math.sign(nx.ang) : 0;
    const was = c.h;
    if (go) this.pose(c); // or whoever stands would be a little elsewhere every time, and everybody would have to be told
    if (moto && dt > 0) {
      // motorcycles tip into the bend, as far as speed and curve ask for
      const turn = c.h - was, rate = Math.atan2(Math.sin(turn), Math.cos(turn)) / dt;
      c.roll = (c.roll || 0) + (clamp(Math.atan((c.v * rate) / 9.8), -0.42, 0.42) - (c.roll || 0)) * Math.min(1, dt * 4);
    }
  }
}
