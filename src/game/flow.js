// How the traffic of Athens drives. Every car follows a lane, then a curve through the junction, then the next lane.
// No picture in here: the city server runs one of these for everybody (server/traffic.ts), and a page its own one while it has no city.
import { Hash, central } from '../../tools/geo.mjs';
import { apart, liftAt, onStreet } from './decks.js';
import { LENS } from './lens.js';
import { FROM, lookOf } from './lines.js';
import { lightState } from './nav.js';
import { takes } from './check.js';
import { Squares } from './squares.js';
import { ASKED } from './tram.js';
import { atOnce } from '../breathe.js';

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
    Object.assign(this, info);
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
  at(s, out) {
    const { pts, cum } = this, n = pts.length;
    let k = 1;
    while (k < n - 1 && cum[k] < s) k++;
    const a = pts[k - 1], b = pts[k], l = cum[k] - cum[k - 1] || 1e-6, t = (s - cum[k - 1]) / l;
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = (b[0] - a[0]) / l;
    out[3] = (b[1] - a[1]) / l;
    return out;
  }
}

const MANY = 20000; // pieces of street kept for the next car, before those that nobody drives on are thrown away
const CELL = 80; // metres: nobody looks further than this for whoever may be in the way
const WARY = 90; // metres: nobody minds a cab further away, however fast they are
const NEAR = 380; // metres from a driver: the cars that count as theirs
const FAR = 345; // metres: none comes into being further away
const SIGHT = 300; // metres: nobody sees a car come out of nothing beyond that
const MIRROR = 170; // metres: nor nearer than that behind them or to the side
const FAST = 6, RIM = 372, STEP = 10; // metres a second from which on the street ahead is filled before one gets there, as far as that, looked at in bits of so many metres
const CLOSE = 45, FARTHER = 120; // metres: beyond that nobody sees whether somebody moves ten times a second or five, or whether it is only every fourth time, which is how often the page hears of them
const TURN = 0.5; // seconds: whoever is next at a junction and has not said so for longer has gone. Longer than from one turn of a far one to the next
export const BLACK = 1001, POLICE = 1002; // looks besides the thousand ordinary ones. None of them is a taxi: every one in town is driven by a player
// Kinds. 0 to 2 are the cars of actors/vehicles.js. TRUCK is the scrap collector's, VAN brings parcels, LORRY has a box behind the cab, REFUSE takes the rubbish away at night.
export const MOTO = 3, TRUCK = 4, VAN = 5, LORRY = 6, REFUSE = 7, BUS = 8, TROLLEY = 9, COACH = 10;
export { LENS };
export const HALF = [0.9, 0.9, 0.9, 0.35, 0.9, 1, 1.12, 1.22, 1.27, 1.27, 1.27]; // half as wide as that
const AXLES = [[1.35, 1.35], [1.35, 1.35], [1.35, 1.35], [0.62, 0.62], [1.35, 1.35], [1.9, 1.55], [2.65, 1.75], [3.15, 1.25], [3.25, 2.65], [3.25, 2.65], [3.25, 2.65]]; // metres from the middle to the front one and to the back one
export const BASE = AXLES.map(([front, back]) => front + back); // from one to the other
const WHEEL = [0.32, 0.32, 0.32, 0.32, 0.31, 0.325, 0.4, 0.48, 0.48, 0.48, 0.48]; // their size
export const spun = (c, way) => way / (WHEEL[c.kind] || 0.32);
export const USUAL = 90; // cars around one driver in the centre at an ordinary hour, on a good computer and for everybody on the city's streets
// How many of them belong to a metre of lane, by the class of the street: most of the traffic is on the avenues.
const CROWD = [1 / 48, 1 / 48, 1 / 60, 1 / 95, 1 / 260];
const MORE = 1.25; // times as many as belong to them, at most, while those left behind are not gone yet
const CENTRE = 130; // so many come together around a driver in the centre
const BUSES = 0.07; // no more of them than this may be buses, or nobody gets through

/** Is it as long as a bus? Those keep to their own streets and lanes. */
const long = (kind) => kind >= BUS;
const id = (e, dir) => (dir > 0 ? e.i : -1 - e.i);
// Now and then somebody stops at the kerb with the hazard lights on, «ένα λεπτό μόνο». In `halt`: on the way there, standing, or waiting for a chance to get out again.
const PULL = 1, REST = 2, OUT = 3;
export const BOTH = 2; // in `blink`: the hazard lights
const APART = 250; // metres between two of them, so that they never close a street together
const PAST = 2.1; // metres that the middle of a car needs from one side of a one-way street to the other, or nobody gets past them (see `room`): not where others are parked half on the pavement
// Buses do nearly the same at their stops, without the hazard lights: right to get in, left to get out, and nobody can honk them away.
const NOSES = 25; // metres between the noses of two who stand on both sides of a street with one lane each way. Whoever goes round the one has to be back in the lane before the other
const STAY = [8, 20], AGAIN = 60, GENTLE = 2.4, NONE = []; // seconds that they stand there, metres to the next stop that they need, for some have a pole for every line, and twice how hard they brake for it
const SOON = 40; // seconds: a tram that comes before a queue has had its green
const SQUEEZE = 8; // seconds that somebody has to get past another who waited for them just as they did
const RING = 45; // seconds: when they still wait for each other after that there are more than two of them, in a ring, and it no longer matters whose turn it is
const HELD = 3; // seconds that somebody who stands in one junction leaves the next one to those whose turn it is
const ENOUGH = 20; // seconds, and up to ten more, until somebody who cannot get into a street has had enough of it and takes another
const RED = 30; // seconds: nobody stands at a light for longer, unless its green did not do them any good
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
    this.thrift = false; // whoever is far from every driver, or stands, is worked out less often
    this.beat = this.born = 0;
    this.cars = [];
    this.cabs = []; // driven by people: everybody here has to mind them
    this.part = null; // { mine(e, dir), holds(z), mark(p) }: the streets that this one looks after, if several share the city, see server/quarter.ts
    this.guests = []; // the cars of the others that are near ours: ours mind them, and somebody else drives them
    this.halts = []; // who stops at the kerb, or is about to
    this.called = []; // the buses that stand at a stop
    this.solid = []; // what one has to go round if it stands: the cabs, and those at the kerb
    this.time = 0;
    this.pieces = new Map();
    this.many = MANY;
    this.boxes = new Map(); // node -> cars allowed into the junction
    this.touched = [];
    this.onHonk = null;
    this.people = null; // { walkers }: those who are `on` a crossing
    this.cells = new Squares(CELL); // which cars are in which square of the city
    this.sorted = false; // is that so at this moment?
    this.nine = new Squares(CELL); // the same for a square and the eight around it, as far as anybody has asked
    this.eyes = new Squares(NEAR); // the drivers who may see a place
    // what everybody has to mind besides whoever is ahead in the lane: the cabs, the cars that are not in the middle of theirs, and those at the kerb
    (this.wary = new Squares(WARY)), (this.odd = new Squares(CELL)), (this.still = new Squares(CELL));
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
    return this.grid.query(x0, z0, x1, z1);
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
    this.cells.clear();
    this.nine.clear();
    for (const c of this.cars) this.cells.put(c);
    for (const c of this.guests) this.cells.put(c);
    this.sorted = true;
  }
  /** Calls f with every car that may be within r metres of a place, as they were noted last. */
  eachNear(x, z, r, f) {
    const i1 = Math.floor((x + r) / CELL), j1 = Math.floor((z + r) / CELL);
    for (let i = Math.floor((x - r) / CELL); i <= i1; i++) for (let j = Math.floor((z - r) / CELL); j <= j1; j++) this.cells.get(i, j)?.forEach(f);
  }
  /** The cars in the square of a place and in the eight around it. */
  around(x, z) {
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
    this.grid = null;
    for (const [key, p] of this.pieces) if ([p.e, p.from?.e, p.to?.e].some((e) => gone.has(e))) this.pieces.delete(key);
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
    const against = dir < 0 && e.one, off = (against ? e.contra : (dir > 0 ? e.fwd : e.bwd)[k]) ?? 0, src = dir > 0 ? e.pts : [...e.pts].reverse();
    const from = dir > 0 ? e.a : e.b, to = dir > 0 ? e.b : e.a;
    // the centre line moved sideways
    let pts = src.map((q, i) => {
      const a = src[Math.max(0, i - 1)], b = src[Math.min(src.length - 1, i + 1)];
      const u = [q[0] - a[0], q[1] - a[1]], v = [b[0] - q[0], b[1] - q[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
      const d = [(lu ? u[0] / lu : 0) + (lv ? v[0] / lv : 0), (lu ? u[1] / lu : 0) + (lv ? v[1] / lv : 0)], l = Math.hypot(...d) || 1;
      const mitre = Math.min(1.6, lu && lv ? 2 / l : 1);
      return [q[0] - (d[1] / l) * off * mitre, q[1] + (d[0] / l) * off * mitre];
    });
    pts = this.round(this.cut(pts, this.trim(e, from), this.trim(e, to)));
    p = new Piece(pts, { key, e, dir, k, node: to, lane: true, v: e.speed / 3.6 });
    const stop = e.stop?.[dir];
    p.sig = stop ? { s: p.len + this.trim(e, to) - (e.len - stop.s), cl: stop.cl, ph: stop.ph } : null;
    const N = this.nav.nodes[to];
    if (against && N.cl && p.len > 14) p.sig = { s: Math.max(p.len - (N.deg > 2 ? 5 : 1.6), 0.5), cl: N.cl, ph: this.nav.phase(N, ...p.at(p.len, [0, 0, 0, 0]).slice(2)) }; // the map knows no lights for those who come the other way. On a short bit nobody can wait: whoever cannot get across both ends of it stays before it
    p.tracks = this.nav.trams?.across(p) ?? null;
    p.shy = this.nav.trams?.beside(p) ?? null;
    p.quays = null; // worked out when a bus first asks
    this.pieces.set(key, p);
    return p;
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
    return [at(a), ...pts.filter((_, i) => cum[i] > a + 0.05 && cum[i] < b - 0.05), at(b)];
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
    p.slow = [];
    p.wide = d / (2 * Math.sin(Math.max(bow, 0.02) / 2)); // the radius
    p.hits = new Map();
    const a1 = this.lanes(A.e, A.dir), b1 = this.lanes(B.e, B.dir);
    p.tracks = this.nav.trams?.across(p) ?? null;
    p.shy = this.nav.trams?.beside(p) ?? null;
    p.merge = this.nav.nodes[A.node].deg <= 2 && (a1.n - a1.lo > b1.n - b1.lo || a1.hi - a1.lo > b1.hi - b1.lo); // fewer lanes from here on
    this.pieces.set(key, p);
    return p;
  }
  /** Do two curves through the same junction get in each other's way? */
  clash(p, q) {
    if (p === q || p.from === q.from) return false;
    let h = p.hits.get(q);
    if (h === undefined) {
      h = p.to === q.to || p.pts.some((a) => q.pts.some((b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 < 5.3));
      p.hits.set(q, h);
      q.hits.set(p, h);
    }
    return h;
  }

  /** How many lanes there are, the first of them that is not for buses from the other side, and the last one that is for everybody. */
  lanes(e, dir) {
    const L = (e.ways ??= {})[dir];
    if (L) return L;
    const n = dir < 0 && e.one ? (e.contra === null ? 0 : 1) : (dir > 0 ? e.fwd : e.bwd).length;
    const lo = dir > 0 && e.contra !== null ? 1 : 0, own = n > 1 && e.bus & (dir > 0 ? 1 : 2) && !(dir < 0 && e.one) ? n - 1 : -1;
    return (e.ways[dir] = { n, lo, own, hi: Math.max(lo, own < 0 ? n - 1 : own - 1) });
  }
  /** Does a bus fit in there? wired: a trolley, which needs its wires. */
  fits(e, dir, wired) {
    if (!e.main || e.cls > 4 || (wired ? !e.wire : e.cls > 2 && !e.wire && !e.bus) || !this.lanes(e, dir).n) return false;
    const room = e.free[1] - e.free[0] + 2;
    return e.one ? room > 3.5 : room > 6.3;
  }
  /** How far a bus that is in this street can still go, up to 700 metres, and the same for a trolley under its wires. 0 where it would sooner or later come to a street with no way out for it. */
  reach(e, dir, wired) {
    const far = (this.far ??= [this.measure(0), this.measure(1)])[wired ? 1 : 0], k = id(e, dir);
    return this.dead?.[wired ? 2 : 1].has(k) ? 0 : far.get(k) || 0;
  }
  /** Where a bus can go on from the end of a street. */
  rides(e, dir, wired) {
    const { nav } = this, [, , dx, dz] = nav.at(e, e.len - 0.1, dir);
    return this.onward(e, dir).filter((o) => o.e !== e && this.fits(o.e, o.dir, wired) && (([, , x, z]) => dx * x + dz * z)(nav.at(o.e, 0.1, o.dir)) > -0.4).map((o) => id(o.e, o.dir));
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
    const wired = c.kind === TROLLEY, [, , dx, dz] = this.nav.at(L.e, L.e.len - 0.1, L.dir);
    let best = null, bw = 0;
    for (const w of wired ? [true, false] : [false]) {
      for (const o of this.onward(L.e, L.dir)) {
        if (o.e === L.e || !this.reach(o.e, o.dir, w)) continue;
        const [, , ox, oz] = this.nav.at(o.e, 0.1, o.dir), dot = dx * ox + dz * oz, { n, own, lo } = this.lanes(o.e, o.dir);
        if (dot < -0.4) continue;
        let M = this.lane(o.e, o.dir, own < 0 ? n - 1 : own), t = this.turn(L, M);
        if (dx * oz - dz * ox > 0.5 && t.wide < 6 && n - 1 > lo) (M = this.lane(o.e, o.dir, n - 2)), (t = this.turn(L, M)); // to the right it needs the second lane as well
        const v = (0.2 + Math.random()) * (dot > 0.75 ? 3 : 1) * (o.e.name === L.e.name ? 2 : 1) * Math.min(1, this.reach(o.e, o.dir, w) / 300) * (t.wide < 5 ? 0.02 : 1);
        if (v > bw) (bw = v), (best = M);
      }
      if (best) return best;
    }
    return null;
  }
  /** Picks the next street from a lane: right turns from the right lane, left turns from the left one. */
  after(L, c) {
    const line = long(c.kind) && this.line(L, c);
    if (line) return line; // else it goes on like a car: a page that takes over a bus in the middle of nowhere has to get it out of there
    const { nav } = this, { shut } = nav, inside = shut.has(L.e), trapped = this.dead?.[0].has(id(L.e, L.dir)), { n, lo, hi } = this.lanes(L.e, L.dir), top = c.free ? n - 1 : hi; // inside: its own street is closed, and it has to get out of there, trapped: or it leads nowhere but into a closed one
    const [, , dx, dz] = nav.at(L.e, L.e.len - 0.1, L.dir);
    let best = null, bw = 0;
    const bend = nav.nodes[L.node].deg <= 2, big = c.kind >= LORRY, rank = { 1: top - L.k, [-1]: L.k - lo }; // how many lanes from the kerb it is, and from the other side
    const ways = this.ways(L), fork = ways.fork;
    // the usual choice first; where that leads nowhere any street will do, and at a dead end one turns round if the street is wide enough
    for (let last = 0; last < 3 && !best; last++) for (const o of nav.nodes[L.node].out) {
      if (last === 2 ? o.e !== L.e || o.e.hw < 4.5 : o.e === L.e || o.e.cls > (last ? 5 : 4) || !o.e.main) continue;
      const [, , ox, oz] = nav.at(o.e, 0.1, o.dir), dot = dx * ox + dz * oz, cross = dx * oz - dz * ox;
      if (!last && dot < -0.8 || (!inside && shut.has(o.e) && !(trapped && shut.drains(o.e)))) continue;
      const m = this.lanes(o.e, o.dir);
      if (!m.n || (!last && !this.leads(o.e, o.dir) && !(inside && this.outs?.has(id(o.e, o.dir))))) continue;
      const turn = dot > 0.75 || bend ? 0 : Math.sign(cross); // 1 right, -1 left
      let w = [2.4, 2.2, 1.7, 1.1, 0.45, 0.2][o.e.cls] * (o.e.name === L.e.name ? 2.6 : 1) * (turn ? 1 : 2);
      // as many lanes may turn as there are for them on the other side, though half of them stay for those who go on
      const end = c.free ? m.n - 1 : m.hi, deep = !turn ? 9 : Math.max(1, Math.min(m.hi - m.lo + 1, ways.some((q) => q > -2 && q !== turn) ? (hi - lo + 1) >> 1 : 9));
      if (turn && rank[turn] >= deep) w *= 0.01;
      if (dot < -0.45) w *= 0.02; // hardly anybody doubles back
      if (big && o.e.cls > 3 && o.e.hw < 3.4) w *= 0.05;
      // which lane there, and whether it is full: people know where the queues are
      const part = !turn && fork?.get(o.e);
      let k = turn > 0 ? end - rank[1] : turn < 0 ? m.lo + rank[-1] : L.k >= n - 1 ? m.n - 1 : L.k - lo + m.lo;
      if (part) {
        // the street splits: every lane leads to where it points
        const at = ((L.k - lo + 0.5) * fork.all) / (hi - lo + 1) - part[0];
        if (at < 0 || at > part[1]) w *= 0.03;
        k = m.lo + Math.floor(at);
      } else if (!turn && top - lo > end - m.lo) {
        // fewer lanes over there: those that lead on are next to the ones that turn off
        const at = L.k - lo - (ways.includes(1) ? (ways.includes(-1) ? 1 : 0) : top - lo - (end - m.lo));
        if ((at < 0 || at > end - m.lo) && ways.some((q) => q === 1 || q === -1)) w *= 0.03;
      }
      let q = clamp(k, m.lo, end), full = this.full(o.e, o.dir, q);
      if (!turn && !part && L.k === top) for (let i = Math.max(m.lo, L.k - lo + m.lo); i <= end; i++) if (this.full(o.e, o.dir, i) < full - 0.15) (full = this.full(o.e, o.dir, i)), (q = i); // more lanes from here on: the one at the edge has the choice
      w *= (0.15 + Math.random()) * (full > 0.7 ? 0.06 : 1 - full);
      if (c.shun === id(o.e, o.dir)) w *= 0.003;
      if (w > bw) (bw = w), (best = { o, k: q });
    }
    return best && this.lane(best.o.e, best.o.dir, best.k);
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
    const { nav } = this, [, , dx, dz] = nav.at(e, e.len - 0.1, dir);
    return nav.nodes[dir > 0 ? e.b : e.a].out.filter((o) => o.e !== e && o.e.main && o.e.cls <= 4 && (([, , x, z]) => dx * x + dz * z)(nav.at(o.e, 0.1, o.dir)) >= -0.8).map((o) => id(o.e, o.dir));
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
      c.route.length = at - 1;
      this.leave(c, false);
      this.plan(c);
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
    const [ex, ez, dx, dz] = nav.at(L.e, L.e.len - 0.1, L.dir), ways = [], on = [];
    for (const o of nav.nodes[L.node].out) if (o.e !== L.e && o.e.main && o.e.cls <= 4 && this.lanes(o.e, o.dir).n) {
      const [px, pz, x, z] = nav.at(o.e, 0.1, o.dir), dot = dx * x + dz * z, cross = dx * z - dz * x;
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
    if (c.kind === BUS || c.kind === TROLLEY) this.call(c);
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
    }) || []) (c.rails ??= []).push({ from: c.s - back + from + half + c.hw + 0.5, to: c.s - back + to - half, when });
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
    while (c.i > 2 && back > c.len / 2 + 2) c.route.shift(), c.i--, (back -= c.route[0].len);
  }

  // ---------------------------------------------------------------- comings and goings
  seen(x, z, p) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d > SIGHT) return false;
    if (d < 45) return true;
    const ahead = (h) => (dx * Math.cos(h) + dz * Math.sin(h)) / d > 0.35;
    return d < 70 || ahead(p.h) || (p.gaze !== undefined && ahead(p.gaze)); // also where the driver has turned to look
  }
  /** Is it on the way of somebody who drives fast, though they cannot see it yet? */
  awaited(x, z, p) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    return p.v > FAST && d < RIM + STEP && dx * Math.cos(p.h) + dz * Math.sin(p.h) > d * 0.35;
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
  /** The lanes around a driver, each as often as it is long and busy, and how much that is altogether. all: with those that others look after. */
  survey(p) {
    const { shut, checks } = this.nav, turn = shut.turn + checks.turn, mark = this.part?.mark(p);
    if (p.streets && p.streets.turn === turn && p.streets.mark === mark && Math.abs(p.x - p.streets.x) < 40 && Math.abs(p.z - p.streets.z) < 40) return p.streets;
    const R = FAR - 40, list = [], cum = [];
    let sum = 0, theirs = 0;
    for (const e of this.mains(p.x - R, p.z - R, p.x + R, p.z + R)) {
      if (shut.has(e)) continue;
      const [x, z] = this.nav.at(e, e.len / 2);
      if (Math.hypot(x - p.x, z - p.z) > R + e.len / 2) continue;
      for (const dir of e.one ? [1] : [1, -1]) {
        const { n } = this.lanes(e, dir), o = checks.lines.get(id(e, dir));
        if (!this.mine(e, dir)) theirs += o ? Math.max(o.s * CROWD[e.cls], DRAW) * n : e.len * n * CROWD[e.cls];
        else if (o) list.push({ e, dir, long: o.s }), cum.push((sum += Math.max(o.s * CROWD[e.cls], DRAW) * n)); // there is a queue, also where hardly anybody comes by at night
        else list.push({ e, dir }), cum.push((sum += e.len * n * CROWD[e.cls]));
      }
    }
    return (p.streets = { x: p.x, z: p.z, turn, mark, list, cum, sum, all: sum + theirs });
  }
  /** The lanes just beyond what somebody who drives fast can see. */
  rim(p) {
    const c = Math.cos(p.h), s = Math.sin(p.h), mx = p.x + c * RIM * 0.6, mz = p.z + s * RIM * 0.6, R = RIM * 0.95, list = [], cum = [];
    let sum = 0;
    for (const e of this.mains(mx - R, mz - R, mx + R, mz + R)) {
      if (this.nav.shut.has(e)) continue;
      const [ax, az] = this.nav.at(e, 0), off = Math.hypot(ax - p.x, az - p.z);
      if (off + e.len < SIGHT || off - e.len > RIM) continue; // no part of it is there
      for (let l = 0; l < e.len; l += STEP) {
        const long = Math.min(STEP, e.len - l), [x, z] = this.nav.at(e, l + long / 2), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
        if (d < SIGHT || d > RIM || dx * c + dz * s < d * 0.35) continue;
        for (const dir of e.one ? [1] : [1, -1]) if (this.mine(e, dir)) list.push({ e, dir, from: dir > 0 ? l : e.len - l - long, long }), cum.push((sum += long * this.lanes(e, dir).n * CROWD[e.cls]));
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
    for (const p of drivers) {
      const { sum, all } = this.survey(p);
      if (!sum && all) { p.want = p.has = 0, p.fresh = false; continue; } // others look after everything there
      p.want = Math.round(share * clamp(all / CENTRE, 0.4, 1.05) * this.nav.shut.share(p.x, p.z) * (1 - (p.jam || 0)) * (sum === all ? 1 : sum / all));
      if (p.fresh || !(p.due-- > 0)) {
        (p.has = p.long = 0), (p.due = 5);
        let fed = 0;
        this.eachNear(p.x, p.z, NEAR, (c) => {
          if (!c.guest && (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < NEAR * NEAR) p.has++, long(c.kind) && p.long++, c.fed > 45 && fed++;
        });
        p.jam = clamp(1.5 * (fed / Math.max(p.has, 20) - 0.12), 0, 0.45); // where many have waited for longer than one red light, fewer come after them until it moves again
      }
      for (let k = p.fresh ? Math.min(this.rush, p.want * 3) : 3; k && p.has < p.want && performance.now() < this.until; k--) if (this.spawn(p, drivers, p.fresh, hour)) p.has++;
      p.fresh = p.fresh && this.rush < 1e9 && p.has < p.want && (p.tried = (p.tried || 0) + 1) < this.turns;
      if (!p.fresh) p.tried = 0;
      if (p.v > FAST && !p.fresh) this.ahead(p, drivers, hour);
    }
  }
  /** Can any of them see a car come out of nothing there? */
  watched(x, z, drivers, but) {
    return drivers.some((p) => p !== but && (this.seen(x, z, p) || this.close(x, z, p)) && !this.behind(x, z, p));
  }
  /** What drives by at this hour: parcels and goods by day, the refuse lorry at night. Buses where they fit and can go on, most of them where they have a lane of their own. */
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
    if (night && v < 0.15) return { kind: REFUSE, eager: 0.5 };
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
      if (!this.leads(e, dir) && !(dir < 0 && e.one)) continue;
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
      if (this.watched(c.x, c.z, drivers, start && player)) continue;
      if (this.around(c.x, c.z).some((o) => Math.hypot(o.x - c.x, o.z - c.z) < (o.len + len) / 2 + 7) || this.cabs.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < len / 2 + 11.5)) continue;
      this.plan(c);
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
      route: [L], i: 0, s, v: 0, kind, look: 0, len: LENS[kind], hw: HALF[kind], eager: 1, n: this.born++, late: 0,
      halt: 0, spot: 0, berth: 0, left: 0, heard: -99, before: -99, reply: 0, temper: 0, got: 0, asked: -99, past: false, pace: 99, quay: null, last: null, rails: null, side: 0, pass: null, slip: null, wait: 0, spin: 0, brake: 0, blink: 0, stuck: 0, stood: 0, over: null, until: 0, struck: 0, fed: 0, think: 0, x: 0, z: 0, h: 0, way: 0, slope: 0, a: 0, roll: 0, front: null, ahead: 0, beat: 0, queued: 0, since: undefined, pd: undefined, id: undefined, honk: 0, clear: 0, tested: 0,
      boxes: null, balk: null, shun: null, enough: ENOUGH, slipOn: null, pass0: 0, round: null, why: '', no: '', guest: false, done: false, atLight: false, honked: false, free: false, end: false, ...o, // all of them from the start: the same kind of object is what makes this fast
    };
    c.side ||= this.shy(c, L);
    this.pose(c, true);
    return c;
  }
  add(c) {
    this.cars.push(c);
    this.cells.put(c);
    this.nine.clear();
  }

  // ---------------------------------------------------------------- geometry of one car
  /** Point ds metres along the car's way. */
  along(c, ds, out) {
    let i = c.i, s = c.s + ds;
    while (s > c.route[i].len && i < c.route.length - 1) s -= c.route[i++].len;
    while (s < 0 && i > 0) s += c.route[--i].len;
    return c.route[i].at(s, out);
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
    const lead = front / 2, p = this.along(c, lead, (this.p1 ??= [0, 0, 0, 0])), x = p[0] - p[3] * c.side, z = p[1] + p[2] * c.side;
    c.way = Math.atan2(p[3], p[2]);
    if (fresh) c.h = c.way;
    else c.h = Math.atan2(z - c.z + Math.sin(c.h) * back, x - c.x + Math.cos(c.h) * back);
    c.x = x - Math.cos(c.h) * lead;
    c.z = z - Math.sin(c.h) * lead;
  }
  /** Where a long one is ds metres on, and which way it points: both axles are on the way, and the rest of it is where they put it. */
  stance(c, ds, side) {
    const [front, back] = AXLES[c.kind], f = this.along(c, ds + front, this.p1 ??= [0, 0, 0, 0]), b = this.along(c, ds - back, this.p2 ??= [0, 0, 0, 0]), out = (this.p4 ??= [0, 0, 0]);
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
  blockage(c, o, len, reach, pad) {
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
      return { gap: ds + al - (len / 2) * co - hw * si - c.len / 2, v: Math.max(0, o.v * (oc * p[2] + os * p[3])) };
    }
    return null;
  }

  /** Room to go round a cab that has stopped: how far to move over, or null. */
  room(c, at, cab) {
    // what counts is the street the cab stands in, even while c is still on the way there
    const hit = this.nav.under(cab, 7, (e) => e.main), ahead = hit && c.route.slice(c.i, c.i + 4).find((p) => p.lane && p.e === hit.e);
    const nodes = this.nav.nodes, open = !ahead || hit.s < (nodes[hit.e.a].hw || 0) + 2 || hit.s > hit.e.len - (nodes[hit.e.b].hw || 0) - 2;
    const L = ahead || c.route[c.i], more = c.hw - 0.9, aside = 1.45 + c.hw;
    const off = L.lane ? this.off(L) : 0, h = c.way, cs = Math.cos(h), sn = Math.sin(h);
    // in the open space of a junction there is always some room
    const [lo, hi] = !L.lane || open ? [-4, 4] : L.dir > 0 ? L.e.free : [-L.e.free[1], -L.e.free[0]];
    for (const to of [at - aside, at + aside]) {
      if (off + to < lo - 0.25 + more || off + to > hi + 0.25 - more) continue;
      const clear = this.around(c.x, c.z).every((o) => {
        if (o === c || apart(o, c)) return true;
        const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn, w = -dx * sn + dz * cs + c.side - to, oncoming = Math.cos(o.h - c.h) < 0.2, both = c.hw + o.hw, half = (c.len + o.len) / 2 - 4.6;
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
  /** Where a motorcycle gets past a queue: between two lanes, or along the middle of the road. How far to move over, or null. */
  gap(L) {
    const { n } = this.lanes(L.e, L.dir), all = L.dir > 0 ? L.e.fwd : L.e.bwd, off = this.off(L);
    for (const k of [L.k - 1, L.k + 1]) if (k >= 0 && k < n && Math.abs(all[k] - off) > 2.75) return (all[k] - off) / 2;
    if (n > 1) return null;
    const [lo, hi] = L.dir > 0 ? L.e.free : [-L.e.free[1], -L.e.free[0]];
    if (!L.e.one) return off > 1.35 ? -Math.min(off, 1.5) : null;
    return off - 1.4 > lo - 0.5 ? -1.4 : off + 1.4 < hi + 0.5 ? 1.4 : null;
  }

  // ---------------------------------------------------------------- junctions
  /** chain: how many junctions before this one it has to cross at the same time. next: 1 it is its turn there, 2 it already stands in one. */
  mayEnter(c, T, dist, chain = 0, next = 0) {
    const node = T.node, N = this.nav.nodes[node];
    let box = this.boxes.get(node);
    if (!box) this.boxes.set(node, (box = new Map()));
    if (box.has(c)) return true;
    if (this.nav.shut.on.length && !this.nav.shut.has(T.from.e) && this.nav.shut.over(node)) return (c.no = 'march'), false; // people are walking over it. Whoever is still among them has to get out
    if (N.deg <= 2 && !T.merge) return true;
    if (!this.mine(T.from.e, T.from.dir)) return (c.no = 'border'), false; // whoever looks after that junction takes it over in a moment
    // whoever has waited long enough goes next, or a steady stream would keep them there for ever. Where one has to cross two junctions at once, being next at the first will do if one has waited longer than whoever is next at the second, and whoever stands in one already has to get out
    const first = box.first;
    const small = !chain && this.small(N, T.from), patience = small ? MEEK : 9;
    if (!chain) (c.since ??= this.time), (c.queued = (c.queued || 0) + this.dt) > patience && (next ||= 1);
    if (first && first.c !== c && next < 2 && !(next && c.since < first.c.since) && this.time - first.t < TURN && this.clash(T, first.T)) return (c.no = 'turn'), false;
    if (!chain && c.queued > patience) {
      if (first?.c === c && this.time - first.t < TURN) {
        first.t = this.time;
        if (this.time - first.from > (c.no === 'exit' ? 10 : 20)) (box.first = null), (c.queued = patience - 4); // did not work out: let somebody else try
      } else box.first = { c, T, t: this.time, from: this.time };
    } else if (chain && next === 1) box.first = { c, T, t: this.time, from: this.time }; // its turn there as well
    // nobody waits for ever because somebody is stuck in there, but whoever is only just setting off is not stuck
    for (const [o, P] of box) if (o !== c && this.clash(T, P) && !(T.to !== P.to && o.v < 0.3 && this.time - o.got > 5 && c.stuck > (next > 1 ? 14 : 20))) return (c.no = 'box'), false;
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
    if (space < 0 && !(next < 2 && this.over(N, T))) return (c.no = 'exit'), false; // an avenue queues past a small street as if it were not there
    // give way: side street to avenue, left turn to oncoming
    if (c.queued < patience + 5 && !T.merge) {
      const mine = T.from.e.cls, eta = Math.max(dist, 0) / Math.max(c.v, 3), far = small ? 75 : 45, gap = small ? eta + Math.sqrt(T.len + c.len) + 1 : eta + 3; // onto an avenue: until it is over there, from a standstill
      for (const o of this.around(N.x, N.z)) {
        if (o === c || box.has(o)) continue;
        // an avenue is cut into pieces by every small street: whoever comes along it may be a few of them away
        let i = o.i, od = -o.s - o.len / 2;
        while (small && i < o.route.length - 2 && od < far && !(o.route[i].lane && o.route[i + 1].node === node) && !(o.route[i].sig && this.state(o.route[i]) === 2)) od += o.route[i++].len;
        const L = o.route[i], P = L.lane && o.route[i + 1];
        if (!P || P.node !== node || !this.clash(T, P)) continue;
        if (L.sig && this.state(L) === 2) continue;
        const prior = L.e.cls < mine || (L.e.cls === mine && T.ang < -0.5 && Math.abs(P.ang) < 0.5);
        od += L.len;
        if (prior && o.v > 1.5 && od < far && od / o.v < gap) return (c.no = 'yield'), false;
      }
      for (const cab of this.cabs) {
        if (apart(cab, c)) continue;
        const dx = N.x - cab.x, dz = N.z - cab.z, d = Math.hypot(dx, dz), to = dx * Math.cos(cab.h) + dz * Math.sin(cab.h);
        if (cab.v > 2 && d < 40 && to > d * 0.86 && d / cab.v < eta + 2.6 && mine >= 3 && Math.abs(Math.atan2(Math.sin(cab.h - c.h), Math.cos(cab.h - c.h))) > 0.6) return false;
      }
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
  /** Does this lane come out of a small street into an avenue, without lights? Then the avenue does not stop for it. */
  small(N, L) {
    if (L.sig || L.e.cls < 3) return false;
    N.top ??= N.all.reduce((m, e) => Math.min(m, e.cls), 9);
    return N.top <= 2 && L.e.cls - N.top >= 2;
  }
  /** Is this the way straight on along an avenue, past small streets only? */
  over(N, T) {
    N.top ??= N.all.reduce((m, e) => Math.min(m, e.cls), 9);
    return N.top <= 2 && !T.from.sig && T.from.e.cls === N.top && T.to.e.cls === N.top && Math.abs(T.ang) < 0.5 && N.all.every((e) => e.cls === N.top || e.cls - N.top >= 2);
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
    if (box?.first?.c === c) box.first = null;
    (c.shun = id(T.to.e, T.to.dir)), (c.route.length = at);
    this.leave(c, false), this.plan(c);
    c.shun = null;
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
  overtake(c, L, gap) {
    const lanes = L.dir > 0 ? L.e.fwd : L.e.bwd, { n, lo, hi } = this.lanes(L.e, L.dir);
    if (n < 2 || c.halt || Math.abs(c.side) > 0.2 || L.len - c.s < 32 || c.s < 4 || gap < 8 || c.v < 1 || long(c.kind)) return;
    for (const k of [L.k - 1, L.k + 1]) {
      if (k < lo || k > (c.free ? n - 1 : hi)) continue;
      const M = this.lane(L.e, L.dir, k), s = clamp((c.s / L.len) * M.len, 0, M.len), half = c.len / 2 - 2;
      if (!M.cars.every((o, q) => (M.on[q] > s ? !o.halt && M.on[q] - s > gap + half + o.len / 2 + 7 : s - M.on[q] > 4 + half + o.len / 2 + Math.max(0, o.v - c.v) * 2.2 + o.v * 0.5))) continue;
      const shift = lanes[k] - lanes[L.k], cs = Math.cos(c.h), sn = Math.sin(c.h);
      if (this.cabs.some((o) => {
        const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn, w = -dx * sn + dz * cs;
        return !apart(o, c) && Math.abs(w - shift) < 1.2 + c.hw && u > -9 - half - Math.max(0, o.v - c.v) * 2 && u < gap + half + 12;
      })) continue;
      this.leave(c, true);
      c.route.length = c.i;
      c.route.push(M);
      c.s = s;
      c.side -= shift;
      c.blink = Math.sign(shift);
      return this.plan(c);
    }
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
    const right = P.dir > 0 ? P.e.free[1] : -P.e.free[0];
    c.spot = spot;
    c.berth = clamp(right - (c.hw - 0.9) - this.off(P), 0, 1.5); // it always stays in the lane with half of it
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
    c.brake = bus && c.halt === REST ? 1 : 0;
    c.struck = Math.max(0, c.struck - dt);
    if (c.reply > 0 && (c.reply -= dt) <= 0) this.onHonk?.(c);
    c.left -= dt;
    c.blink = c.halt === OUT ? -1 : bus ? 0 : BOTH;
    if (c.left > 0) return;
    if (c.halt === REST) (c.halt = OUT), (c.left = bus ? 2 : 1.2), (c.wait = 0); // the indicator first
    else if (this.free(c, bus && c.wait > 6)) bus ? this.served(c) : (c.halt = 0);
    else (c.left = 0.3), (c.wait += 0.3);
  }
  /** Can it get back into the middle of its lane, or is somebody just coming past? Whoever stands behind it, at its bumper even, is not in the way: it leaves forwards. firm: it has blinked for long enough, and now those have to let it out who are not beside it yet, or stand there and wait for it. */
  free(c, firm) {
    const cs = Math.cos(c.way), sn = Math.sin(c.way);
    const clear = (o) => {
      const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn, half = (c.len + (o.len || 4.6)) / 2;
      if (o === c || apart(o, c) || Math.abs(dz * cs - dx * sn + c.side) > c.hw + (o.hw ?? 0.9) + 0.15 || u > half + 0.5) return true;
      return -u - half > (firm ? (o.v > 0.7 ? -0.4 : 3 - c.len) : o.v > 0.7 ? 3 + o.v * 1.8 : -0.4);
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
      out.push({ on: P, s: spot, lo, berth, x, z, bus, wired });
    }
    return out.sort((a, b) => a.s - b.s);
  }
  /** The next stop on the way of a bus. */
  call(c) {
    if (c.halt) return;
    c.quay = null;
    for (let i = c.i, at = -c.s; i < c.route.length; at += c.route[i++].len) if (c.route[i].lane && !this.nav.shut.has(c.route[i].e)) for (const q of this.quays(c.route[i])) {
      if (at + q.s < 1 || !(c.kind === TROLLEY ? q.wired : q.bus) || (c.last && Math.hypot(q.x - c.last.x, q.z - c.last.z) < AGAIN)) continue;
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
    (c.halt = PULL), (c.spot = s), (c.berth = q.berth), (c.left = 90);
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
    for (const p of this.touched) p.cars.length = p.on.length = 0;
    this.touched.length = 0;
    const put = (p, c, s) => (p.cars.length || this.touched.push(p), p.cars.push(c), p.on.push(s));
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

    this.eyes.spread(drivers);
    this.wary.spread(this.cabs);
    const some = (which) => (guests.length ? [...cars.filter(which), ...guests.filter(which)] : cars.filter(which));
    this.odd.spread(some((c) => Math.abs(c.side) > 0.7));
    this.still.spread(some((c) => c.halt > PULL));
    for (let n = cars.length - 1; n >= 0; n--) {
      const c = cars[n];
      if ((beat + c.n) % 5 === 0 || c.pd === undefined) {
        // gone from sight: far behind, stuck, at the end of the road, or one too many for this hour
        let pd = 1e12, hidden = true, spare = true;
        for (const p of this.eyes.near(c.x, c.z)) {
          const d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2;
          if (d < pd) pd = d;
          if (d < NEAR * NEAR) (hidden &&= !this.seen(c.x, c.z, p) && !this.awaited(c.x, c.z, p)), (spare &&= p.has > p.want + 1);
        }
        c.pd = Math.sqrt(pd);
        if (c.pd > NEAR || (hidden && (c.pd > 250 || c.stuck > 25 || c.fed > 75 || c.done || (c.pd > 120 && spare) || (this.nav.shut.on.length && c.route[c.i].lane && this.nav.shut.full(c.route[c.i].e))))) {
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
      this.drive(c, this.dt, wet, walkers);
    }
    if (this.pieces.size > this.many) {
      const keep = new Set([...cars, ...guests].flatMap((c) => c.route));
      for (const [k, p] of this.pieces) if (!keep.has(p)) this.pieces.delete(k);
      for (const p of keep) p.hits?.clear();
      this.many = Math.max(MANY, this.pieces.size * 1.5); // with a hundred drivers that many are in use, and to look through them at every step would double the work
    }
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
  /** How many wait behind the first car of a queue. A cab counts for two: somebody sits in it for whom this is a long time. */
  waiting(c, L) {
    const cs = Math.cos(c.h), sn = Math.sin(c.h);
    let n = 0;
    for (let q = 0; q < L.cars.length; q++) if (L.on[q] < c.s) n++;
    for (const o of this.cabs) { const dx = o.x - c.x, dz = o.z - c.z, u = dx * cs + dz * sn; if (u < 0 && u > -50 && Math.abs(dz * cs - dx * sn) < 1.7 && !apart(o, c)) n += 2; }
    return n;
  }
  /** What one of them makes of what it sees. */
  drive(c, dt, wet, walkers) {
    if (c.halt > PULL) return this.idle(c, dt);
    c.done = false;
    const soon = (this.soon ??= {}), P = c.route[c.i], brakes = 1.9, moto = c.kind === MOTO, half = c.len / 2;
    // speed for the street, and for the bends to come
    let wish = Math.min(P.v * c.eager, 17) * (1 - 0.18 * wet), a = 1e9;
    const stops = this.nav.checks.lines, police = P.lane ? stops.get(id(P.e, P.dir)) : null, queues = !!police && c.clear !== police.id && !long(c.kind) && this.before(police, P) > c.s; // it stands in the queue of an alcohol test
    if (P.ang) wish = Math.min(Math.sqrt(wish * wish + 3 * Math.max(0, c.s - P.len * 0.55)), Math.min(P.to.v * c.eager, 17)); // out of a bend one speeds up before it ends
    const reach = Math.max(14, c.v * 3.2 + 10), pull = moto ? 2.8 : c.len > 7 ? 1.3 : 2.3;
    const follow = (gap, vl, s0, why) => {
      const star = s0 + Math.max(0, c.v * 1.05 + (c.v * (c.v - vl)) / 4.1), r = c.v / Math.max(wish, 0.5), q = star / Math.max(gap, 0.15);
      const w = pull * (1 - r * r * r * r - q * q);
      if (w < a) (a = w), (c.why = why);
    };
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
      if (Q.lane) {
        const left = run + Q.len;
        if (Q.sig) {
          const d = run + Q.sig.s - half + (c.slip ? 1.5 : 0), st = this.state(Q);
          if (d > -1.2) (bar = d), (held ||= st === 2);
          if (d > -1.2 && d < reach + 12 && d + half - c.len > over && !(asked && d < 1)) { // rather over the line than on the tracks
            if (st === 2 || (st === 1 && d > (c.v * c.v) / 7)) follow(Math.max(d, 0.05) + 0.6, 0, 0.7, 'light'), (c.atLight = d < 40), this.yields(c, i);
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
          if ((N.deg > 2 || T.merge) && !held && Math.min(left - half, rail) < Math.max(7, (c.v * c.v) / 4.4 + 5) && !this.mayEnter(c, T, left - half, 0, over > 0 || asked || (this.within(c) && c.stuck > HELD) ? 2 : 0)) (c.balk = T), follow(Math.max(line > 0 ? line : left - half - 0.3, 0.05) + 0.4, 0, 0.6, 'junction ' + c.no);
        }
        if (T && this.nav.nodes[T.node].deg > 2) bar = null; // that line was for this junction
      }
      run += Q.len;
    }
    c.pace = lead && gapTo < 20 ? lead.v : 99;
    c.front = lead;
    if (lead) follow(Math.max(gapTo, 0.05), lead.v, lead.kind === MOTO || moto ? 1.3 : 1.9, 'lead');

    // a cab with somebody at the wheel, wherever it is, and where it will be in a moment, or a car at the kerb: the nearest that is in the way
    let mine = null, cab = null;
    const odd = this.odd.near(c.x, c.z), still = this.still.near(c.x, c.z), cabs = this.wary.near(c.x, c.z), far = (reach + half + 12) ** 2;
    for (let q = 0, n = cabs.length + still.length; q < n; q++) {
      const o = q < cabs.length ? cabs[q] : still[q - cabs.length];
      if ((c.x - o.x) ** 2 + (c.z - o.z) ** 2 > far) continue;
      let b = this.blockage(c, o, o.halt ? o.len : 4.6, reach + 6, 0.1);
      if (!b && Math.abs(o.v) > 1.5) {
        Object.assign(soon, { x: o.x + Math.cos(o.h) * o.v * 0.7, z: o.z + Math.sin(o.h) * o.v * 0.7, h: o.h, v: o.v, deck: o.deck });
        b = this.blockage(c, soon, 4.6, reach, -0.15);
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
    if (mine && c.pass === null) follow(Math.max(mine.gap, 0.05), mine.v, !stands(cab) ? 2.2 : !cab.halt || !long(c.kind) ? 3.6 : c.halt ? 1.4 : 8, 'cab'); // a bus needs more room to get out from behind one at the kerb, unless it stops there as well
    for (const o of odd) if (o !== c && o !== lead && !(o.halt > PULL)) {
      // of two next to each other the one in front goes, and a motorcycle lets the others go
      const u = (o.x - c.x) * Math.cos(c.h) + (o.z - c.z) * Math.sin(c.h);
      if (Math.cos(o.h - c.h) > 0.7 && u < (o.kind === MOTO && !moto ? half - 0.6 : 0)) continue;
      if (nobody(o)) continue;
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
      if (nobody(o)) continue;
      const b = this.blockage(c, o, o.len, 16, -0.1);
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
      const to = c.spot - c.s, bus = long(c.kind);
      wish = Math.min(wish, Math.sqrt((bus ? GENTLE : 3) * Math.max(to, 0)) + 0.3);
      if (to < -3 || (c.left -= dt) < 0 || (bus && c.pass !== null)) bus ? this.served(c) : (c.halt = 0); // did not work out
      else if (to < 0.4 || (to < 4 && c.v < 0.4)) (c.halt = REST), (c.left = bus ? STAY[0] + Math.random() * (STAY[1] - STAY[0]) : 40 + Math.random() * 50), bus && this.called.push(c), (c.heard = c.before = -99), (c.reply = 0);
    }

    // a motorcycle does not wait behind the others: it rides between them, to the front, and is in its lane again when nobody is beside it
    if (moto) {
      if (c.slip !== null) {
        wish = Math.min(wish, Math.max(5, (ahead?.v ?? 0) + 4));
        if (c.slipOn !== P) (c.slipOn = P), (c.slip = queues ? null : P.lane ? this.gap(P) : this.nav.nodes[P.node].deg > 2 ? null : c.slip);
        if (c.slip !== null && !(room < 12) && !P.cars.some((o, q) => o !== c && !this.past(o, { kind: MOTO, side: 0, hw: 0.35 }) && P.on[q] - c.s < 3.7 + o.len / 2 && c.s - P.on[q] < 3 + o.len / 2)) c.slip = null;
      } else if (c.pass === null && !queues && ahead && ahead.kind !== MOTO && P.lane && room < 15 && room > 1.5 && ahead.v < 3.5 && c.v > 1 && Math.abs(c.side) < 0.2 && ahead.route[ahead.i] === P) (c.slip = this.gap(P)), (c.slipOn = P);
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
    if (c.struck > 0) (c.struck -= dt), (a = -9);
    else a = a > c.a ? Math.min(a, c.a + (c.a < 0 ? 7 : 3) * dt) : a > -4 ? Math.max(a, c.a - 9 * dt) : a;
    a = clamp(a, -8.5, pull);
    c.v = Math.max(0, c.v + a * dt);
    if (c.v < 0.06 && a < 0.05) c.v = 0;
    c.a = c.v || off ? a : c.atLight ? -1.5 - (c.n % 7) * 0.7 : clamp(c.a, -1.5, 0);
    c.brake = a < -0.6 || c.v < 0.1 ? 1 : 0;
    const red = c.atLight;
    // waiting outside a junction: do not keep others from using it, unless one is just setting off, or still stands in the junction before. But whoever waits in front of us there needs it first
    if (c.v < 0.3 && a < 0.1 && c.boxes?.length) {
      const inside = this.within(c), front = lead ? c.route.indexOf(lead.route[lead.i]) : -1;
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
    }

    // sideways: ease into the lane, or round the cab
    const go = c.v * dt, to = c.pass ?? c.slip ?? (c.halt ? c.berth : c.hw > 1.05 ? this.shy(c, P) : 0.15 * Math.sin(c.n + c.spin * 0.009)), over = to - c.side, far = Math.abs(over);
    // the wheel is turned, held and turned back: `slope` is how far to the side it goes with every metre, `bend` how much of that may change on the next one. The faster it drives, the longer all of this takes
    const bend = 1 / Math.max(c.pass !== null ? 1.6 : long(c.kind) ? 9 : 5, (c.v * c.v) / (c.pass !== null ? 4 : 1.4)), most = c.pass !== null ? 0.9 : moto ? 0.35 : Math.min(0.2, 1.5 / c.v);
    c.slope += clamp(Math.sign(over) * Math.min(most, Math.sqrt(1.6 * bend * far)) - c.slope, -bend * go, bend * go);
    if (far < 0.03 && Math.abs(c.slope) < 0.04) (c.side = to), (c.slope = 0);
    else c.side += c.slope * go;

    c.s += go;
    c.ahead -= go;
    c.spin -= spun(c, go);
    const on = c.i;
    while (c.s >= c.route[c.i].len && c.i < c.route.length - 1) (c.s -= c.route[c.i].len), c.i++;
    if (c.i === c.route.length - 1) c.s = Math.min(c.s, c.route[c.i].len);
    if (c.i !== on || c.ahead < 90) this.plan(c);
    this.leave(c, false);
    // indicators: for the turn to come, or while changing lane
    const now = c.route[c.i], nx = now.lane ? c.route[c.i + 1] : now, near = now.lane ? now.len - c.s < 32 : true;
    c.blink = c.halt === PULL && long(c.kind) ? 1 : Math.abs(c.side) > 0.6 && c.slip === null ? Math.sign(to - c.side) : nx && near && Math.abs(nx.ang) > 0.6 ? Math.sign(nx.ang) : 0;
    const was = c.h;
    if (go) this.pose(c); // or whoever stands would be a little elsewhere every time, and everybody would have to be told
    if (moto && dt > 0) {
      // motorcycles tip into the bend, as far as speed and curve ask for
      const turn = c.h - was, rate = Math.atan2(Math.sin(turn), Math.cos(turn)) / dt;
      c.roll = (c.roll || 0) + (clamp(Math.atan((c.v * rate) / 9.8), -0.42, 0.42) - (c.roll || 0)) * Math.min(1, dt * 4);
    }
  }
}
