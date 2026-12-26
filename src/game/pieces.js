// The streets, the junctions and the addresses in pieces, so that a page has only what is near it, however large the map gets. tools/pieces.mjs cuts them
// from public/map when the site is built, and works out there what nobody can know who has only a part: the lights, how wide a junction is, where a street leads.
//   first.json    what is needed from the first moment and all over town: the index, the tram, the famous places, and the streets that are closed at times
//   wide/x_z      the avenues and through streets, and the longest of the others. With them alone one finds the way almost anywhere
//   side/x_z      side streets and footpaths
//   doors/voice   addresses that a passenger with this voice asks for: those that are recorded in it
//   sights.json   all other places with a name, and who has them recorded, and the churches: needed only once somebody drives
// Every street, junction and name keeps the number that it has in graph.json, so a page and the city server mean the same one.
// All but the first have a mark in their name that says what is in them (`put` in the tool): a page of yesterday cannot take a piece of today's map for its own.
import { gently, inSteps } from '../breathe.js';
import { load } from '../files.js';

/** Metres: how large the squares are, and from where on a street counts as long. A street is in the square of its middle. */
export const SIZE = { wide: 2000, side: 1000 }, LONG = 500;
/** What has to be here before anybody drives, what comes round a cab after that, and what a passenger's destination needs. In metres, by kind: a street of up to `LONG` can reach a quarter of a kilometre into the next square. */
export const START = { wide: 900, side: 500 }, ROUND = { wide: 7000, side: 1000 }, THERE = { wide: 900, side: 500 }, ALONG = { side: 250 };
const LONGER = 6000; // metres as the crow flies: the avenues on the way to a place further than this may not all be round the cab
const KEEP = 700, STEP = 50, AGAIN = 5000; // metres further off at which a piece goes again; metres driven, or ms, between two looks at what is needed

/** The square of a place. Syntagma is in the middle of one, not at a corner of four. */
export const square = (kind, x, z) => [x, z].map((v) => Math.floor(Math.round(v) / SIZE[kind] + 0.5)).join('_');
/** Numbers that were written down as the steps from one to the next, and back. */
export const toSteps = (l) => l.map((v, k) => (k ? v - l[k - 1] : v));
const sums = (l) => { let n = 0; return l.map((v) => (n += v)); };
/** The names that a file brings, each under its number. */
const names = (nav, [numbers, el, en]) => sums(numbers).map((n, k) => ((nav.names[n] ??= [el[k], en[k]]), n));

/** The streets of a file, one at a time, as they stand in graph.json: what street() of nav.js takes, its number first. For the columns see `pack` in tools/pieces.mjs. */
export function* rows(nav, t) {
  const at = sums(t.n), X = sums(t.x), Z = sums(t.z), own = sums(t.i), called = names(nav, t.names);
  const ups = new Map(t.up.map(([k, ...cm]) => [k, cm]));
  let p = 0, q = 0;
  for (const [k, i] of own.entries()) {
    const a = t.a[k], b = a + t.b[k], flat = [X[a], Z[a]], sides = t.has[k] ? [0, 0, 0, 0, 0, 0, 0, 0] : 0;
    for (let n = t.bends[k]; n--; ) flat.push(flat.at(-2) + t.p[p++], flat.at(-1) + t.p[p++]);
    flat.push(X[b], Z[b]);
    for (const m of [0, 1]) if (t.has[k] & (1 << m)) for (let n = 0; n < 4; n++) sides[m * 4 + n] = t.sides[q++];
    yield [i, [at[a], at[b], t.cls[k], called[t.name[k]], t.one[k], t.hw[k], t.speed[k], t.main[k], t.lanes[k], flat, t.walk[k], t.park[k], sides, t.own[k]], ups.get(k)];
  }
}
/** Puts them into the network, with all that Nav and Flow would have worked out about them from the whole map. all: the streets, to be taken out again. */
function* enter(nav, t, all) {
  const X = sums(t.x), Z = sums(t.z), own = sums(t.i), key = (k, back) => (back ? -1 - own[k] : own[k]), stops = new Map(), after = new Map(t.after?.map(([k, dir, ph]) => [own[k], { [dir]: ph }])), wary = new Map();
  for (const [k, dir, ph] of t.wary || []) (wary.get(own[k]) ?? wary.set(own[k], {}).get(own[k]))[dir] = ph;
  const N = X.map((x, k) => ({ x: x / 10, z: Z[k] / 10, cl: 0, axis: 0, out: [], hw: t.w[k] / 10, all: [], ...(t.deg[k] && { deg: t.deg[k] }) }));
  for (const [k, cl, axis, cross, split] of t.lights) Object.assign(N[k], { cl, axis, cross: !!cross, ...(split && { split }) });
  sums(t.n).forEach((n, k) => (nav.nodes[n] ??= N[k]));
  for (const [k, dir, s, cl, ph] of t.stops) (stops.get(own[k]) ?? stops.set(own[k], {}).get(own[k]))[dir] = { s, cl, ph };
  yield;
  for (const [i, ...row] of rows(nav, t)) {
    const e = nav.street(i, ...row);
    if (stops.has(i)) e.stop = stops.get(i);
    if (after.has(i)) e.after = after.get(i);
    if (wary.has(i)) e.wary = wary.get(i);
    all.push(nav.link(e));
    yield;
  }
  t.open.forEach((bits, k) => { for (const back of [0, 1]) if (bits & (1 << back)) nav.open.add(key(k, back)); });
  t.far.forEach(([steps, back, metres], wired) => sums(steps).forEach((k, n) => nav.far[wired].set(key(k, back[n]), metres[n])));
  for (const [k, back, s, x, z, sort] of t.halts) (nav.halts.get(key(k, back)) ?? nav.halts.set(key(k, back), []).get(key(k, back))).push({ s: back ? nav.edges[own[k]].len - s / 10 : s / 10, x: x / 10, z: z / 10, bus: !!(sort & 1), wired: !!(sort & 2) });
  nav.grown++;
}
function* leave(nav, all) {
  for (const e of all) {
    nav.unlink(e);
    for (const key of [e.i, -1 - e.i]) for (const m of [nav.open, ...nav.far, nav.halts]) m.delete(key);
    yield;
  }
  nav.grown++;
}

/** Which pieces of the network are here. It fills an empty Nav and keeps it filled. */
export class Pieces {
  /** get: reads one of the files. */
  constructor(nav, get = (k) => load(`pieces/${k}.json`, 'json')) {
    Object.assign(this, { nav, get, here: new Map(), work: [], ms: 2, holds: new Map(), calm: false, next: 0, x: NaN, z: NaN });
    // calm: somebody drives, and from now on nothing is allowed to hold up a picture. ms: of a picture's time, to put in what has come
    this.onMissed = () => {}; // (why)
    this.onGone = () => {}; // (a set of streets)
    this.onOld = () => {}; // the cab gets to where the map has changed since this page was opened
  }
  /** Before there is a game: see `stand`. */
  async begin(spot, ride) {
    const { nav } = this, first = await this.get('first');
    this.index = { wide: new Map(first.index.wide), side: new Map(first.index.side), doors: first.index.doors, sights: first.sights };
    nav.begin(first);
    await inSteps(enter(nav, first.streets, []));
    await this.stand(spot, ride);
    return nav;
  }
  /** What has to be here before a shift can begin in a place. ride: where a passenger wants to go from there, if one sits in the cab already. */
  stand({ x, z, ...far }, ride) {
    const way = ride && { x: (x + ride.x) / 2, z: (z + ride.z) / 2, w: Math.abs(x - ride.x) / 2, h: Math.abs(z - ride.z) / 2, wide: 0 };
    return Promise.all([this.hold('start', [{ x, z, ...START, ...far }]), this.hold('ride', ride && [...this.along(ride), way])]);
  }
  /** All the rest that has no place, once somebody drives. */
  async rest() {
    const { nav } = this, t = await this.get(`sights.${this.index.sights}`);
    names(nav, t.names);
    (nav.places.landmarks = t.landmarks), (nav.churches = t.churches);
  }

  /** The pieces that some places need. spots: each { x, z, wide, side } with how many metres around it, and { w, h } if it is no point but a box so many metres to each side. to: the box from the cab
      to there instead, wherever the cab is by now, as long as that is far. */
  round(spots, more = 0) {
    const out = new Set();
    for (const { x, z, w = 0, h = 0, ...far } of spots.flatMap(({ to, ...s }) => (!to ? [s] : this.between(to).map((b) => ({ ...s, ...b }))))) for (const kind of ['wide', 'side']) if (kind in far) {
      const S = SIZE[kind], r = far[kind] + more, from = (v, u) => Math.floor((v - u - r) / S + 0.5), to = (v, u) => Math.floor((v + u + r) / S + 0.5), off = (v, u, i) => Math.max(0, Math.abs(v - i * S) - S / 2 - u);
      for (let i = from(x, w); i <= to(x, w); i++) for (let j = from(z, h); j <= to(z, h); j++) if (this.index[kind].has(`${i}_${j}`) && Math.hypot(off(x, w, i), off(z, h, j)) <= r) out.add(`${kind}/${i}_${j}`);
    }
    return out;
  }
  /** Keeps what these places need until somebody says something else under the same name, or nothing. The promise is kept when it is all here, and broken if some of it cannot be had, but not before
      the rest is here. */
  hold(name, spots) {
    if (spots) this.holds.set(name, spots);
    else this.holds.delete(name);
    this.look();
    const all = Promise.allSettled([...this.round(spots || [])].map((k) => this.here.get(k).there)).then((l) => {
      const bad = l.filter((r) => r.reason).map((r) => r.reason).sort((a, b) => (b.status === 404) - (a.status === 404)); // first what no second try can bring
      if (bad.length) throw bad[0];
    });
    all.catch(() => {});
    return all;
  }
  look() {
    const all = [...this.holds.values()].flat(), stay = this.round(all, KEEP);
    for (const k of this.round(all)) if (!this.here.has(k)) this.here.set(k, this.fetch(k));
    for (const [k, piece] of this.here) if (!stay.has(k)) this.here.delete(k), (piece.gone = true), piece.in && this.do(leave(this.nav, piece.all)).then(() => this.onGone(new Set(piece.all)));
  }
  /** Where a square of streets is to be had. */
  file(k) {
    const [kind, at] = k.split('/');
    return at ? `${k}.${this.index[kind].get(at)}` : k;
  }
  fetch(k) {
    const piece = { all: [], in: false, gone: false };
    piece.there = this.get(this.file(k)).then((t) => !piece.gone && ((piece.in = true), this.do(enter(this.nav, t, piece.all))), (e) => {
      if (e.status === 404) piece.none = true; // there is a newer one: no use in asking again
      else if (!piece.gone) this.here.delete(k); // the next look asks for it again
      if (!piece.gone) this.onMissed(e.message);
      throw e;
    });
    piece.there.catch(() => {});
    return piece;
  }
  /** One after the other, so that nothing is taken out before it is in, and a little at a time. */
  do(steps) {
    return new Promise((done) => {
      this.work.push([steps, done]);
      if (this.work.length === 1) void this.pump();
    });
  }
  async pump() {
    while (this.work.length) {
      const [steps, done] = this.work[0];
      await (this.calm ? gently(steps, () => this.ms) : inSteps(steps));
      done(), this.work.shift();
    }
  }

  /** Once a picture: what a cab needs, and with it what its ride does. */
  update({ x, z }, ride) {
    const now = performance.now();
    if (!ride && this.holds.has('ride')) this.hold('ride', null);
    if (Math.hypot(x - this.x, z - this.z) < STEP && now < this.next) return;
    Object.assign(this, { x, z, next: now + AGAIN });
    this.holds.delete('start');
    this.hold('cab', [{ x, z, ...ROUND }]);
    if ([...this.round([{ x, z, ...START }])].some((k) => this.here.get(k).none)) this.onOld();
  }

  /** The box from the cab to a place that is far away. */
  between({ x, z }) {
    const w = Math.abs(x - this.x) / 2, h = Math.abs(z - this.z) / 2;
    return Math.hypot(w, h) * 2 > LONGER ? [{ x: (x + this.x) / 2, z: (z + this.z) / 2, w, h }] : [];
  }
  /** What a ride needs: the streets round its end, the avenues from the cab to there, and the way itself with its side streets, as far as it is known without them. Not everybody drives where the passenger wants to go. */
  along({ x, z }, legs = []) {
    return [{ x, z, ...THERE }, { to: { x, z }, wide: THERE.wide }, ...legs.map(({ e }) => ({ x: e.pts[0][0], z: e.pts[0][1], ...ALONG, wide: e.len / 2 }))]; // that far, because a long street is in the square of its middle
  }

  /** The addresses that a voice has recorded, all over town, as in places.json, and at the end of each the class of its street, in the southern suburbs the number of its town, and [recording, seconds]. */
  async doors(voice) {
    const mark = this.index.doors[voice];
    if (!mark) return [];
    const t = await this.get(`doors/${voice}.${mark}`), called = names(this.nav, t.names), [X, Z, E] = [t.x, t.z, t.e].map(sums);
    return t.no.map((no, k) => [called[t.name[k]], no, X[k], Z[k], E[k], X[k] + t.px[k], Z[k] + t.pz[k], k < t.big ? 3 : 4, t.town?.[k], [t.id[k], t.secs[k]]]);
  }
  /** Shows somebody the streets of a file, each made as Nav makes them, without putting them into the network. */
  async read(k, see) {
    const [kind, at] = k.split('/'), { nav } = this;
    if (at && !this.index[kind].has(at)) return;
    const t = await this.get(this.file(k));
    await this.do((function* () { for (const row of rows(nav, t.streets ?? t)) yield see(nav.street(...row)); })());
  }
}
