// The street network: lookups, lane positions and routes.
import { ROADS } from '#here';
import { Hash, rnd } from '../../tools/grid.mjs';
import { amend } from './doors.js';
import { atOnce } from '../breathe.js';
import { Checks } from './check.js';
import { Decks, liftAt, onLevel } from './decks.js';
import { ROUND } from './agenda.js';
import { Shut } from './shut.js';
import { alone, closed, lay } from './tram.js';
import { greenOf, lanesOf, lightOf, OWN as LIT, walkOf } from './turns.js';
import { FOOT, half } from '../world/halfup.js';

export const ZEBRA = 26; // metres: shorter streets have none painted at the lights
// metres from the edge of the junction, or from the middle of a crossing, to the front of the first car that waits
const BACK = { zebra: 6.4, plain: 2.9, cross: 5.2 };
const DARK = new Set(ROADS.dark); // groups of lights that the map has and the streets do not: see tools/relight.mjs
const RAILED = new Map(ROADS.narrow), BESIDE = 1.35, LANE = 2.7; // streets with a guard rail on the left that takes room from them, and metres from it to the middle of a bus, and from one lane to the next at least
const ABREAST = ROADS.abreast || 2; // lanes each way, at most, where both directions share a street
const MOVED = 1, QUIET = 2, BARE = 4; // what else the number of parked cars in graph.json says, in ten thousands: cars at the kerb made room for those half up (tools/halfup.mjs), and in the grounds of a university (tools/campus.mjs) hardly anybody drives, and nobody parks at the kerb
const DETOUR = 1.35; // so much longer does a way through such grounds count: nobody takes them for a short cut
const EVEN = 0.05, LEAST = 10; // metres: a street so little above the ground is on it, and how long a pavement has to be

/** The box round a stretch between two points of a street. */
const span = (p, q) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
/** Into a list of streets that is in the order of their numbers, whichever comes first: who looks for the best of them always looks in the same order. */
const into = (list, v, number) => {
  let k = list.length;
  while (k && number(list[k - 1]) > number(v)) k--;
  list.splice(k, 0, v);
};
/** Does one way cross the other? Both a little to the right of the middle, so that those who only come towards each other do not. */
function crossing(a, b) {
  const right = (p) => p.slice(1).flatMap(([x, z], k) => { const dx = x - p[k][0], dz = z - p[k][1], l = Math.hypot(dx, dz) || 1, u = (-dz / l) * 1.6, w = (dx / l) * 1.6; return l < 0.5 ? [] : [[p[k][0] + u, p[k][1] + w], [x + u, z + w]]; });
  const A = right(a), B = right(b), side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), over = (p, q, r, t) => side(p, q, r) * side(p, q, t) < -1e-6 && side(r, t, p) * side(r, t, q) < -1e-6;
  return A.some((q, k) => k && B.some((t, m) => m && over(A[k - 1], q, B[m - 1], t)));
}

/** A pavement on which cars stand with two wheels: people walk between them and the houses, if they fit in there. */
export const beside = (P) => P && P[3] >= FOOT - 0.2 ? [P[0], P[1], Math.max(P[2], FOOT), Math.max(P[3], FOOT)] : null;
const OF = (o) => o.e.i, OWN = (e) => e.i;

/** Metres of a street that cars take that are parked along the kerb because it is wide enough for them: on the right, and on the left. */
export function kerbs({ cls, lanes, hw, bare }) {
  if (bare) return [0, 0];
  const wide = hw * 2;
  return cls === 4 ? [wide >= 6.2 ? 2 : 0, wide >= 8.2 ? 2 : 0] : [cls === 3 && !lanes && wide >= 7.6 ? 2 : 0, 0];
}

export class Nav {
  shut = new Shut(this); // closed streets: none, until somebody says what time it is
  checks = new Checks(this); // and where the police stop everybody for an alcohol test
  /** What time it is in the city, in milliseconds. */
  tell(ms) {
    this.shut.set(ms), this.checks.set(ms);
  }
  /** A network without streets, which pieces.js fills. first: its first.json. */
  begin({ edges, nodes, named, tram, boundary, famous, towns, map }) {
    this.real = true;
    this.map = map; // which streets these are (tools/mapver.mjs): the city server says which it has
    this.names = [];
    (this.nodes = Array(nodes).fill(null)), (this.edges = Array(edges).fill(null)); // null: not here
    this.hash = new Hash(40, OF), (this.decks = new Decks(this));
    this.halts = new Map();
    this.open = new Set(), (this.far = [new Map(), new Map()]); // see flow.js
    this.grown = 0; // goes up whenever a piece comes or goes
    this.named = named; // how many streets with a name there are in town
    this.churches = [];
    this.places = { famous, landmarks: [] };
    this.towns = towns; // if the southern suburbs are in it
    lay(tram, this);
    this.rim(boundary);
  }
  /** stops.json, already read: the stops of buses and trolleys by street and direction, as in `id` of flow.js. Without it they drive past them. */
  serve(list) {
    this.halts = new Map();
    for (const [i, side, d, x, z, , , said] of list) {
      const e = this.edges[i], key = side > 0 ? i : -1 - i, lines = said.split(' '), all = this.halts.get(key) || this.halts.set(key, []).get(key);
      all.push({ s: side > 0 ? d / 10 : e.len - d / 10, x: x / 10, z: z / 10, bus: lines.some((l) => !l.endsWith('*')), wired: !said || lines.some((l) => l.endsWith('*')) });
    }
    return this;
  }
  /** graph.json and places.json, already read: tools/robots.mts has no page to fetch them from. */
  read(g, p) {
    return atOnce(this.reading(g, p));
  }
  *reading(g, p) {
    this.names = g.names;
    this.churches = p?.churches || []; // [x, z, how far the walls reach, name]
    this.nodes = g.nodes.map(([x, z, cl, axis]) => ({ x: x / 10, z: z / 10, cl: DARK.has(cl) ? 0 : cl || 0, axis: DARK.has(cl) ? 0 : axis || 0, out: [], hw: 0 }));
    this.hash = new Hash(40, OF), (this.decks = new Decks(this));
    this.edges = [];
    this.real = g.edges.length >= ROADS.streets; // or it is a town made up for a test
    const lifts = new Map(g.lifts || (this.real ? ROADS.lifts : [])); // which run over or under others: see `street`
    for (const [i, t] of g.edges.entries()) {
      if (i % 200 === 199) yield;
      const e = this.link(this.street(i, t, lifts.get(i)));
      if (e.cls < 6) for (const n of [e.a, e.b]) (this.nodes[n].deg = (this.nodes[n].deg || 0) + 1), (this.nodes[n].hw = Math.max(this.nodes[n].hw, e.hw));
    }
    yield;
    this.lights(g.swap);
    yield;
    this.trams = this.halts = null;
    this.tram = lay(g.tram, this);
    (this.towns = p?.towns), (this.lines = g.lines); // only with the southern suburbs, see sheets.js: the names of the towns there, and which buses call where
    this.places = amend(this, p);
    this.rim(g.boundary);
    return this;
  }
  /** Where the map ends. */
  rim(flat) {
    this.boundary = [];
    for (let k = 0; k < flat.length; k += 2) this.boundary.push([flat[k] / 10, flat[k + 1] / 10]);
  }

  /** A street, from what graph.json says about it. up: if it runs over another one or under it, cm above the ground at so many places evenly from one end to the other. Nobody walks there. */
  street(i, [a, b, cls, name, one, hw, speed, main, lanes, flat, walk, park, sides, own = 0, laid = 0], up) {
    const pts = [], cum = [0];
    for (let k = 0; k < flat.length; k += 2) {
      pts.push([flat[k] / 10, flat[k + 1] / 10]);
      const n = pts.length;
      if (n > 1) cum.push(cum[n - 2] + Math.hypot(pts[n - 1][0] - pts[n - 2][0], pts[n - 1][1] - pts[n - 2][1]));
    }
    const e = { i, a, b, cls, name, one, hw: hw / 10, speed, main, lanes, pts, cum, walk: (walk ?? 15) / 10, kerbside: ((park || 0) % 100) / 10, kerbleft: (Math.floor((park || 0) / 100) % 100) / 10, sides: sides ? [0, 4].map((k) => (sides[k + 1] ? sides.slice(k, k + 4).map((v) => v / 10) : null)) : [null, null], bus: own & 3, wire: own >> 2, len: cum[cum.length - 1] };
    if (this.real) e.real = true;
    if (laid) e.laid = [Math.floor(laid / 1000) / 100 - 10, (laid % 1000) / 100]; // cm: 1000 times how far to the right of the middle, from ten metres to its left, and how wide a lane is
    const more = Math.floor((park || 0) / 10000);
    if (more & MOVED) e.moved = true;
    if (more & QUIET) e.quiet = DETOUR;
    if (more & BARE) e.bare = true;
    if (half(e.kerbside)) e.sides[0] = beside(e.sides[0]);
    if (half(e.kerbleft)) e.sides[1] = beside(e.sides[1]);
    if (up) (e.up = up.map((v) => v / 100)), (e.sides = e.sides.map((s) => s && this.level(e, s)));
    this.lanesOf(e);
    return e;
  }
  /** Where people walk on one side of a street that has something between them and the kerb, such as a bicycle path (`beyond` in the city's roads.js): nearest and furthest from the kerb. Whatever else stands on a pavement stands there too. */
  beyond(e, sgn) {
    return ROADS.beyond?.[this.names[e.name]?.[0]]?.(e, sgn) || null;
  }
  /** Puts a street where it can be found: into the squares it runs through, and at the junctions it joins. */
  link(e) {
    const { a, b, pts } = e, A = this.nodes[a], B = this.nodes[b];
    for (let k = 1; k < pts.length; k++) this.hash.insert(...span(pts[k - 1], pts[k]), { e, k });
    into(A.out, { e, dir: 1, to: b }, OF);
    if (!e.one) into(B.out, { e, dir: -1, to: a }, OF);
    else if (e.contra !== null) into((B.buses ??= []), { e, dir: -1, to: a }, OF);
    for (const N of new Set([A, B])) into((N.all ??= []), e, OWN), this.stale(N);
    if (e.up) this.decks.add(e);
    return (this.edges[e.i] = e);
  }
  /** And takes it out again. A junction without streets goes too. */
  unlink(e) {
    const { a, b, pts } = e;
    for (let k = 1; k < pts.length; k++) this.hash.remove(...span(pts[k - 1], pts[k]), (v) => v.e === e);
    for (const n of new Set([a, b])) {
      const N = this.nodes[n], left = (l) => l?.filter((o) => o.e !== e);
      (N.out = left(N.out)), (N.buses = left(N.buses)), (N.all = N.all.filter((o) => o !== e)), this.stale(N);
      if (!N.all.length) this.nodes[n] = null;
    }
    if (e.up) this.decks.remove(e);
    this.edges[e.i] = null;
  }
  /** What others have worked out about a junction, and about where one can go on from the streets that lead there, no longer holds. */
  stale(N) {
    N.arms = null; // way.js
    for (const e of N.all) e.ends = null; // flow.js
  }

  /** Lane centre offsets (to the right of travel) - mirrors the parking rules in the map builder. e.laid: where tools/straight.mjs has put them, so that they go on from one street into the next without a jump. */
  lanesOf(e) {
    const { n, at, lane, pr, pl } = this.usual(e), [mid, wide] = e.laid || [at, lane]; // mid: metres to the right of the middle of the street, for the middle of its lanes, or for the line between the two directions
    e.free = [pl + 1 - e.hw, e.hw - pr - 1]; // where the middle of a car fits
    if (e.one) {
      e.fwd = Array.from({ length: n }, (_, k) => mid + (k - (n - 1) / 2) * wide);
      e.bwd = [];
      const cut = e.cls <= 2 && RAILED.get(e.i) / 100;
      if (cut) {
        // the lanes next to the rail move over, as far as they have to
        const least = cut + BESIDE - e.hw, most = (k) => e.hw - 1.2 - (n - 1 - k) * LANE;
        e.fwd = e.fwd.map((o, k) => Math.max(o, Math.min(least + k * LANE, most(k))));
        e.free[0] = Math.max(e.free[0], cut + 1 - e.hw);
      }
    } else {
      const side = (sgn) => Array.from({ length: n }, (_, k) => wide * (k + 0.5) + sgn * mid);
      e.fwd = side(1);
      e.bwd = side(-1);
    }
    // the lane by the left-hand kerb of a one-way street in which buses come the other way, to the right of their travel
    e.contra = e.one && e.bus & 2 && e.fwd.length > 1 ? -e.fwd[0] : null;
  }
  /** The lanes of a street by itself, spread over what its parked cars leave of it. n: how many, in each direction, at: metres from the middle of the street to the middle of them, to the right, lane: from one to the next,
      pr and pl: metres that cars take on the right and on the left. */
  usual(e) {
    const by = kerbs(e), pr = e.kerbside || by[0], pl = e.kerbleft || by[1], free = e.hw * 2 - pr - pl, at = (pl - pr) / 2; // cars left along the right-hand kerb of narrow one-way streets, or half up on the pavement
    if (e.one) { const n = Math.max(1, e.cls > 3 ? 1 : e.lanes || Math.floor(free / (half(pr) || half(pl) ? 2.7 : 3.1))); return { n, at, lane: Math.min(free / n, 3.6), pr, pl }; }
    const n = e.lanes >= 4 && e.cls <= 2 ? Math.min(ABREAST, e.lanes >> 1) : 1;
    return { n, at, lane: n === 1 ? Math.max(free / 2, 1.8) : free / 2 / n, pr, pl };
  }

  /** Where cars wait for the lights: stops, and on every edge `stop` by direction. Traffic, people and the map builder all go by this one
      list, so nobody waits for a light that is not there. s: metres from where one enters the street to the front of the first car.
      tight: junctions so close before the lights that nobody can wait in between; the map builder gives those lights as well. swap: see `swap`. */
  lights(swap = []) {
    this.stops = [];
    this.tight = new Set();
    const junctions = new Set(this.nodes.map((n) => (n.deg > 2 ? n.cl : 0)));
    this.nodes.forEach((N, node) => {
      if (!N.cl) return;
      N.cross = !junctions.has(N.cl); // only people cross here
      for (const last of N.all) for (const dir of [1, -1]) {
        if (last.cls > 5 || last.a === last.b || (dir > 0 ? last.b : last.a) !== node || (dir < 0 && last.one)) continue;
        let m = 0;
        if (N.deg > 2) for (const o of N.all) if (o !== last) m = Math.max(m, o.hw);
        const zebra = N.deg < 3 || last.len > ZEBRA, back = N.deg < 3 ? BACK.cross : m + (zebra ? BACK.zebra : BACK.plain), way = [];
        // a street may come in several bits: the line can be on an earlier one
        for (let e = last, d = dir, gone = 0; way.length < 6; ) {
          const from = d > 0 ? e.a : e.b, F = this.nodes[from], trim = F.deg > 2 ? Math.min(F.hw + 1.4, e.len * 0.36) : 0, s = e.len + gone - back;
          if (F.cl === N.cl && gone + e.len < (N.deg > 2 && F.deg > 2 ? 34 : 20)) break; // between the two sides of an avenue
          way.unshift([e, d]);
          if (s - trim > (F.deg > 2 ? 4.8 : 1)) {
            // which light: by where they come from, for a turning lane may bend round until it runs along the other road
            const [x0, z0] = this.at(e, Math.max(0, s - 20), d), [x1, z1] = this.at(e, s, d), l = Math.hypot(x1 - x0, z1 - z0) || 1;
            const stop = { e, dir: d, s: Math.min(s, e.len), node, m, zebra, way, cl: N.cl, ph: 2, from: [(x1 - x0) / l, (z1 - z0) / l] };
            (e.stop ??= {})[d] = stop;
            this.stops.push(stop);
            break;
          }
          if (F.deg > 2 && !F.cl) this.tight.add(from);
          const before = F.deg === 2 && !F.cl && F.all.find((o) => o !== e && o.cls < 6);
          if (!before || (before.one && before.b !== from)) break;
          (gone += e.len), (d = before.b === from ? 1 : -1), (e = before);
        }
      }
    });
    this.split();
    for (const s of this.stops) s.ph = this.phase(this.nodes[s.node], ...s.from);
    this.untangle();
    this.swap(swap);
    for (const s of this.stops) delete s.from, this.direct(s, s.e, s.dir);
  }
  /** Lights with a direction: tells a stop which one each of its lanes has, and which one counts for the street as a whole, that of those who drive straight on. two: which of the usual two it was. */
  direct(stop, e, dir) {
    const { ways, lights } = lanesOf(e, dir) || {};
    stop.two = stop.ph;
    if (lights) (stop.lights = lights), (stop.ph = lights[Math.max(0, ways.findIndex((w) => w & 2))]);
    else stop.ph = this.shown(stop.cl, stop.ph);
  }
  /** Which light that is in a junction where they have more than the usual two greens. */
  shown(cl, ph) {
    return this.real ? lightOf(cl, ph) : ph;
  }
  /** Which streets of a junction have their green together: those that run rather along the main road, and those that rather cross it. Where they meet at
      a slant, 45 degrees may leave two streets that cross on the same side, so the line is drawn where there is the most room between them. */
  split() {
    const all = new Map();
    for (const { node, from: [x, z] } of this.stops) {
      const n = this.nodes[node];
      if (!n.cross) (all.get(n.cl) ?? all.set(n.cl, []).get(n.cl)).push(Math.acos(Math.min(1, Math.abs(x * Math.cos(n.axis) + z * Math.sin(n.axis)))));
    }
    for (const n of this.nodes) {
      const l = n.cl && all.get(n.cl);
      if (!l) continue;
      if (Array.isArray(l)) {
        l.sort((a, b) => a - b);
        let best = 0.25, at = Math.PI / 4;
        for (let k = 1; k < l.length; k++) {
          const mid = (l[k] + l[k - 1]) / 2;
          if (l[k] - l[k - 1] > best && mid > 0.3 && mid < 1.25) (best = l[k] - l[k - 1]), (at = mid);
        }
        all.set(n.cl, Math.cos(at));
      }
      n.split = all.get(n.cl);
    }
  }
  /** Two streets may have their green together because they point the same way, and cross all the same: one of them turns off, over the lane of the other. Whoever turns has only the gaps then,
      and where there is room for three cars before the next light, all those behind them stand until the evening. If the way of one of the two is free while the others have their green, it goes with those. */
  untangle() {
    const all = new Map(), away = (s, o) => o !== s && o.ph !== s.ph, along = (s, o) => o !== s && o.ph === s.ph;
    for (const s of this.stops) if (s.ph < 2) (all.get(s.cl) ?? all.set(s.cl, []).get(s.cl)).push(s);
    for (const L of all.values()) {
      if (L.length < 2) continue;
      const ways = new Map(L.map((s) => [s, this.onward(s)])), to = (s) => s.e.i * 2 + (s.dir > 0), meet = (s, o) => ways.get(s).filter((w) => w.out !== to(o) && ways.get(o).some((v) => v.out !== to(s) && w.out !== v.out && crossing(w.pts, v.pts))).length; // to: whoever comes up to the next light is behind those there, not in their way
      const free = (s) => !L.some((o) => away(s, o) && (meet(s, o) || ways.get(s).some((w) => ways.get(o).some((v) => w.out === v.out))));
      // nobody on foot goes over a street while cars come straight across into it, so it has to be red for whoever else does
      const safe = (s) => ways.get(s).every((w) => w.on.every(([e, dir]) => (e.stop?.[-dir] ? e.stop[-dir] !== s && e.stop[-dir].ph !== s.ph : !L.some((o) => along(s, o) && ways.get(o).some((v) => v.on.some(([f]) => f === e))))));
      const own = (s) => s.e.one || !L.some((o) => along(s, o) && ways.get(o).some((w) => w.on.some(([e]) => e === s.e)));
      // where two of them wait side by side, nobody would know whose light is whose
      const alone = (s) => { const [x, z] = this.at(s.e, s.s, s.dir); return !L.some((o) => { const [u, w] = this.at(o.e, o.s, o.dir); return along(s, o) && o.from[0] * s.from[0] + o.from[1] * s.from[1] > 0.8 && Math.hypot(u - x, w - z) < 30; }); };
      for (let k = 0; k < L.length; k++) {
        const tangled = L.map((s) => [s, L.reduce((n, o) => n + (along(s, o) ? meet(s, o) : 0), 0)]).filter(([s, n]) => n && alone(s) && free(s) && safe(s) && own(s)).sort((a, b) => b[1] - a[1] || a[0].e.i - b[0].e.i);
        if (!tangled.length) break;
        const [s] = tangled[0];
        (s.ph = 1 - s.ph), (s.swapped = true); // tools/relight.mjs tells the posts
        for (const w of ways.get(s)) for (const [e, dir] of w.on) if (!e.stop?.[-dir]) (e.after ??= {})[-dir] = s.ph;
      }
    }
  }
  /** Where big streets come in nearly side by side, untangle() leaves them their green together, for nobody could tell their lights apart and people on foot would have cars from both. Some of these
      junctions stand still for it all day: there one of the streets gets the other green by hand (tools/swaps.mjs). list: [number of the street, direction].
      wary: on a street that somebody drives straight into while its own cars have red, which light those on foot have to mind too. */
  swap(list) {
    const mine = list.map(([i, dir]) => this.edges[i]?.stop?.[dir]).filter(Boolean), groups = new Set(mine.map((s) => s.cl));
    for (const s of mine) (s.ph = 1 - s.ph), (s.swapped = true);
    for (const s of this.stops) {
      if (!groups.has(s.cl) || s.ph > 1) continue;
      for (const w of this.onward(s)) for (const [e, dir] of w.on) {
        const other = e.stop?.[-dir];
        if (!other) (e.after ??= {})[-dir] = s.ph;
        else if (other.ph !== s.ph) (e.wary ??= {})[-dir] = s.ph;
      }
    }
  }
  /** The ways on from a light, each up to the next light of the junction or a little way out of it: { pts, out: the street it ends in, on: [street, direction] of all that it goes straight on into }. */
  onward(s) {
    const found = [], go = (node, came, from, pts, on, far, seen) => {
      for (const { e, dir, to } of this.nodes[node].out) {
        if (e.cls > 5 || e === came || seen.includes(to)) continue;
        const p = dir > 0 ? e.pts : [...e.pts].reverse(), [, , dx, dz] = this.at(e, Math.min(6, e.len / 2), dir), next = from[0] * dx + from[1] * dz > 0.7 ? [...on, [e, dir]] : on;
        if (e.stop?.[dir]?.cl === s.cl || this.nodes[to].cl !== s.cl || far > 160) {
          const way = [...pts];
          for (let u = 4; u < Math.min(e.len, 18); u += 4) way.push(this.at(e, u, dir).slice(0, 2));
          found.push({ pts: way, out: e.i * 2 + (dir > 0), on: next });
        } else {
          const [, , ex, ez] = this.at(e, e.len, dir);
          go(to, e, [ex, ez], [...pts, ...p.slice(1)], next, far + e.len, [...seen, to]);
        }
      }
    };
    const [x, z] = this.at(s.e, s.s, s.dir), n = this.nodes[s.node];
    go(s.node, s.way.at(-1)[0], s.from, [[x, z], [n.x, n.z]], [], 0, [s.node]);
    return found;
  }
  /** Which of the lights of a junction somebody driving that way has to obey: 0 the main road, 1 the others, 2 a crossing for people only. */
  phase(n, dx, dz) {
    return n.cross ? 2 : Math.abs(dx * Math.cos(n.axis) + dz * Math.sin(n.axis)) > (n.split ?? 0.7) ? 0 : 1;
  }

  /** Point at distance s along an edge in direction dir: [x, z, dx, dz]. */
  at(e, s, dir = 1) {
    let d = dir > 0 ? s : e.len - s;
    d = Math.min(Math.max(d, 0), e.len);
    let k = 1;
    while (k < e.cum.length - 1 && e.cum[k] < d) k++;
    const a = e.pts[k - 1], b = e.pts[k], l = e.cum[k] - e.cum[k - 1] || 1, t = (d - e.cum[k - 1]) / l;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, ((b[0] - a[0]) / l) * dir, ((b[1] - a[1]) / l) * dir];
  }

  nearest(x, z, R, ok) {
    let bd = R, hit = null;
    if (this.quick) { // the squares one after the other, and no Set of what is in them: what is in two of them is looked at twice, and the first to be nearest stays
      const { m, s } = this.hash, i1 = Math.floor((x + R) / s), j1 = Math.floor((z + R) / s);
      for (let i = Math.floor((x - R) / s); i <= i1; i++) for (let j = Math.floor((z - R) / s); j <= j1; j++) {
        const l = m.get(i * 100003 + j);
        if (l) for (let q = 0; q < l.length; q++) {
          const { e, k } = l[q], a = e.pts[k - 1], b = e.pts[k], dx = b[0] - a[0], dz = b[1] - a[1];
          const t = Math.min(Math.max(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0), 1), px = a[0] + dx * t, pz = a[1] + dz * t, ex = px - x, ez = pz - z;
          if (ex * ex + ez * ez > bd * bd * 1.000001) continue; // see `survey` in flow.js
          const d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
          if (d < bd && (!ok || ok(e))) (bd = d), (hit = { e, d, s: e.cum[k - 1] + (e.cum[k] - e.cum[k - 1]) * t, x: px, z: pz });
        }
      }
      return hit;
    }
    for (const { e, k } of this.hash.query(x - R, z - R, x + R, z + R)) {
      if (ok && !ok(e)) continue;
      const a = e.pts[k - 1], b = e.pts[k], dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.min(Math.max(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0), 1);
      const d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
      if (d < bd) (bd = d), (hit = { e, d, s: e.cum[k - 1] + (e.cum[k] - e.cum[k - 1]) * t, x: a[0] + dx * t, z: a[1] + dz * t });
    }
    return hit;
  }

  /** The name of the street that a place is in, or ''. A large one if there is one, and not the lane behind it. */
  called(x, z) {
    const on = this.nearest(x, z, 40, (e) => e.name && e.main) || this.nearest(x, z, 60, (e) => e.name);
    return on ? this.names[on.e.name][0] : '';
  }

  /** The longest part of a pavement where the street is still on the ground, if that is worth a walk. */
  level(e, [from, to, ...wide]) {
    let best = null, a = null;
    for (let s = from; s <= to; s += 1) {
      const flat = Math.abs(liftAt(e, s)) < EVEN;
      if (flat) a ??= s;
      if (a !== null && (!flat || s + 1 > to)) { if (s - a > Math.max(LEAST, best ? best[1] - best[0] : 0)) best = [a, flat ? to : s - 1]; a = null; }
    }
    return best && [...best, ...wide];
  }
  /** The nearest street to somebody, and not one that runs over or under theirs. */
  under(who, R, ok) {
    const { x, z, deck } = who;
    return this.nearest(x, z, R, deck || this.decks?.near(x, z) ? (e) => onLevel(e, x, z, deck) && (!ok || ok(e)) : ok);
  }

  /** Is this higher than the street, on a pavement or in a square? On the quays of the port there is no kerb. */
  offRoad(x, z) {
    for (const { e, k } of this.hash.query(x - 16, z - 16, x + 16, z + 16)) {
      const a = e.pts[k - 1], b = e.pts[k], dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.min(Math.max(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0), 1);
      if (Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < e.hw + 0.25) return false;
    }
    return !ROADS.level?.(x, z);
  }

  /** Metres from the edge of the nearest street, and `far` if there is none so near. */
  aside(x, z, far = 16) {
    let least = far;
    for (const { e, k } of this.hash.query(x - far, z - far, x + far, z + far)) {
      const a = e.pts[k - 1], b = e.pts[k], dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.min(Math.max(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0), 1);
      least = Math.min(least, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) - e.hw);
    }
    return least;
  }

  /** Fastest legal route between two edge positions; returns { dist, legs:[{e,dir}] }. */
  route(from, heading, to) {
    const goal = to.e;
    const open = [], best = new Map(), came = new Map();
    const gx = to.x, gz = to.z;
    const push = (n, g, prev, leg) => {
      if ((best.get(n) ?? Infinity) <= g) return;
      best.set(n, g);
      came.set(n, { prev, leg });
      const N = this.nodes[n], f = g + Math.hypot(N.x - gx, N.z - gz);
      let i = open.length;
      open.push([f, n, g]);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (open[p][0] <= open[i][0]) break;
        [open[p], open[i]] = [open[i], open[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = open[0], last = open.pop();
      if (open.length) {
        open[0] = last;
        for (let i = 0; ; ) {
          let c = i * 2 + 1;
          if (c >= open.length) break;
          if (c + 1 < open.length && open[c + 1][0] < open[c][0]) c++;
          if (open[c][0] >= open[i][0]) break;
          [open[c], open[i]] = [open[i], open[c]];
          i = c;
        }
      }
      return top;
    };
    const e = from.e, [, , dx, dz] = this.at(e, from.s, 1);
    const along = Math.cos(heading) * dx + Math.sin(heading) * dz;
    if (e === goal && (e.one ? to.s >= from.s : true)) return { dist: Math.abs(to.s - from.s), legs: [{ e, dir: to.s >= from.s ? 1 : -1 }] };
    if (e.one || along >= 0) push(e.b, e.len - from.s, null, { e, dir: 1 });
    else push(e.a, from.s, null, { e, dir: -1 });
    if (!e.one) (along >= 0 ? push(e.a, from.s + 160, null, { e, dir: -1 }) : push(e.b, e.len - from.s + 160, null, { e, dir: 1 }));
    const ends = [[goal.a, to.s, 1]];
    if (!goal.one) ends.push([goal.b, goal.len - to.s, -1]);
    let found = null, bound = Infinity;
    while (open.length) {
      const [f, n, g] = pop();
      if (g > best.get(n)) continue;
      if (f >= bound) break;
      for (const [en, rest, dir] of ends) if (n === en && g + rest < bound) (bound = g + rest), (found = [n, dir]);
      for (const o of this.nodes[n].out) if (o.e.cls < 6 || o.e === goal) push(o.to, g + o.e.len * (this.shut.has(o.e) ? ROUND : (o.e.cls <= 3 ? 1 : 1.12) * (o.e.quiet || 1)) + 6, n, { e: o.e, dir: o.dir });
    }
    if (!found) return null;
    const legs = [{ e: goal, dir: found[1] }];
    for (let n = found[0]; n !== null; ) {
      const c = came.get(n);
      legs.push(c.leg);
      n = c.prev;
    }
    legs.reverse();
    return { dist: bound, legs };
  }

  /** What a passenger would say: the next turn on the way. */
  nextTurn(legs) {
    let run = 0;
    for (let k = 0; k < legs.length - 1; k++) {
      const A = legs[k], B = legs[k + 1];
      run += A.e.len;
      const p = this.at(A.e, A.e.len - 0.1, A.dir), q = this.at(B.e, Math.min(6, B.e.len / 2), B.dir);
      const cross = p[2] * q[3] - p[3] * q[2], dot = p[2] * q[2] + p[3] * q[3];
      const ang = Math.atan2(cross, dot); // positive = right, because z points south
      if (Math.abs(ang) > 0.6 && (A.e.name !== B.e.name || Math.abs(ang) > 1.1)) return { ang, name: this.names[B.e.name], dist: run, node: A.dir > 0 ? A.e.b : A.e.a };
    }
    return null;
  }

  /** What the lights at the end of a street show to those who drive towards it. */
  signal(e, dir, t) {
    const stop = e.stop?.[dir], n = this.nodes[dir > 0 ? e.b : e.a];
    if (stop) return lightState(stop.cl, stop.ph, t);
    if (!n.cl) return 0;
    const [, , dx, dz] = this.at(e, e.len - 0.1, dir);
    return lightState(n.cl, this.shown(n.cl, e.after?.[dir] ?? this.phase(n, dx, dz)), t); // after: see untangle
  }
  /** May people on foot go over the end of a street? */
  walk(e, dir, t) {
    const cl = this.nodes[dir > 0 ? e.b : e.a].cl, wary = e.wary?.[dir], all = walkOf(e, dir);
    if (all) return all.every((ph) => lightState(cl, ph, t) === 2);
    return this.signal(e, dir, t) === 2 && (wary === undefined || !cl || lightState(cl, this.shown(cl, wary), t) === 2);
  }
}

/** 0 green, 1 amber, 2 red */
export function lightState(cluster, phase, t) {
  const tram = closed(cluster, t);
  if (tram === 2 || alone(cluster)) return tram;
  if (phase >= LIT) {
    const [round, from, to] = greenOf(phase), v = (t + rnd(cluster, 77) * round) % round;
    return Math.max(tram, v >= from && v < to ? 0 : v >= to && v < to + 3 ? 1 : 2);
  }
  const c = 46, u = (t + rnd(cluster, 77) * c + phase * (c / 2)) % c, green = phase === 2 ? 26 : 18; // cars wait less for people than for cars
  return Math.max(tram, u < green ? 0 : u < green + 3 ? 1 : 2);
}
