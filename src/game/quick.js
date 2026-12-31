// What `quick` in flow.js puts in place of its own bookkeeping, for the cities that try it (lib/settings.ts). Every car does the same as without it, to the last bit: quick.test.js holds the two against each other.
// Most of a step went into this and not into driving (31 Dec 2026): with 400 drivers in the city every thread looks after all of them, and each was put into nine squares of five grids at every step.
const NOBODY = [], FEW = 6; // as in squares.js
const hash = (i, j) => Math.imul(i, 73856093) ^ Math.imul(j, 19349663);

/** Who is in which square, as `Squares`: but everybody is in one only, and what is around a place is gathered once somebody asks. */
export class Places {
  /** many: about how many squares there are with somebody in them, a power of two. */
  constructor(size, many = 512) {
    Object.assign(this, { size, n: 0, few: null, who: [], mask: many - 1, time: 1, made: 0, lists: [] });
    (this.head = new Int32Array(many).fill(-1)), (this.tail = new Int32Array(many));
    this.room(256);
    (this.atI = new Int32Array(many)), (this.atJ = new Int32Array(many)), (this.when = new Int32Array(many)), (this.list = new Int32Array(many)); // the squares that somebody has asked for
  }
  room(n) {
    const more = (Kind, old) => { const a = new Kind(n); if (old) a.set(old); return a; };
    (this.i = more(Int32Array, this.i)), (this.j = more(Int32Array, this.j)), (this.next = more(Int32Array, this.next)), (this.x = more(Float64Array, this.x)), (this.z = more(Float64Array, this.z));
  }
  clear() {
    this.head.fill(-1), (this.n = 0), (this.few = null), this.forget();
  }
  /** What was gathered no longer holds. */
  forget() {
    this.time++, (this.made = 0);
  }
  put(o) {
    const k = this.n++, { x, z } = o, i = Math.floor(x / this.size), j = Math.floor(z / this.size), h = hash(i, j) & this.mask;
    if (k === this.i.length) this.room(2 * k);
    (this.who[k] = o), (this.i[k] = i), (this.j[k] = j), (this.x[k] = x), (this.z[k] = z), (this.next[k] = -1);
    if (this.head[h] < 0) this.head[h] = k;
    else this.next[this.tail[h]] = k;
    this.tail[h] = k;
  }
  spread(all) {
    this.clear();
    if (all.length < FEW) this.few = all;
    else for (let k = 0; k < all.length; k++) this.put(all[k]);
    return this;
  }
  /** As in squares.js, and in the same order: that in which they were put in. */
  near(x, z) {
    return this.few || (this.n ? this.nine(Math.floor(x / this.size), Math.floor(z / this.size), true) : NOBODY);
  }
  /** Everybody in a square and the eight around it. sorted: in the order in which they came, or else square by square. */
  nine(i, j, sorted) {
    const { mask, when, atI, atJ, time, lists } = this;
    let q = (hash(i, j) >>> 7) & mask, known = this.made < mask >> 1;
    for (; known && when[q] === time; q = (q + 1) & mask) if (atI[q] === i && atJ[q] === j) return lists[this.list[q]];
    let l = NOBODY;
    if (known) (when[q] = time), (atI[q] = i), (atJ[q] = j), (this.list[q] = this.made), (l = lists[this.made++] ??= []), (l.length = 0);
    else l = []; // more squares than anybody has reckoned with: it takes longer, and is as right
    sorted ? this.inOrder(i, j, l) : this.bySquare(i, j, l);
    return l;
  }
  bySquare(i, j, l) {
    const { head, next, mask, who } = this, I = this.i, J = this.j;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (let k = head[hash(a, b) & mask]; k >= 0; k = next[k]) if (I[k] === a && J[k] === b) l.push(who[k]);
  }
  inOrder(i, j, l) {
    const { head, next, mask, who } = this, I = this.i, J = this.j, found = (this.found ??= []);
    let n = 0;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (let k = head[hash(a, b) & mask]; k >= 0; k = next[k]) if (I[k] === a && J[k] === b) {
      let at = n++;
      while (at > 0 && found[at - 1] > k) (found[at] = found[at - 1]), at--;
      found[at] = k;
    }
    for (let q = 0; q < n; q++) l.push(who[found[q]]);
  }
  /** Calls f with everybody in the squares that are within r metres of a place, as eachNear in flow.js. */
  each(x, z, r, f) {
    const { head, next, mask, who, size } = this, I = this.i, J = this.j, i1 = Math.floor((x + r) / size), j1 = Math.floor((z + r) / size);
    for (let a = Math.floor((x - r) / size); a <= i1; a++) for (let b = Math.floor((z - r) / size); b <= j1; b++) for (let k = head[hash(a, b) & mask]; k >= 0; k = next[k]) if (I[k] === a && J[k] === b) f(who[k]);
  }
  /** The same for those within r metres only. Where they are is in here, and the many others need not be looked at themselves. */
  within(x, z, r, f) {
    const { head, next, mask, who, size } = this, I = this.i, J = this.j, X = this.x, Z = this.z, rr = r * r, i1 = Math.floor((x + r) / size), j1 = Math.floor((z + r) / size);
    for (let a = Math.floor((x - r) / size); a <= i1; a++) for (let b = Math.floor((z - r) / size); b <= j1; b++) for (let k = head[hash(a, b) & mask]; k >= 0; k = next[k]) if (I[k] === a && J[k] === b && (X[k] - x) ** 2 + (Z[k] - z) ** 2 < rr) f(who[k]);
  }
}

/** What `survey` and `rim` in flow.js want to know of every street, worked out once and by number: thousands of them are looked at in a step, and most only to see that they are too far away. */
export class Ways {
  /** lanes, crowd: as in flow.js. grid: of its `mains`. */
  constructor(edges, grid, lanes, crowd) {
    const n = edges.length;
    Object.assign(this, { edges, s: grid.s, m: new Map(), now: 0, asked: new Uint32Array(n), out: new Int32Array(1024) });
    let size = 0;
    for (const l of grid.m.values()) size += l.length + 1;
    const all = (this.all = new Int32Array(size)); // for each square how many streets, and then their numbers. `m` says where that is: a list for each of the many squares would take a hundred bytes and more besides what is in it, in every thread
    size = 0;
    for (const [k, l] of grid.m) { this.m.set(k, size), (all[size++] = l.length); for (const e of l) all[size++] = e.i; }
    (this.x = new Float64Array(n)), (this.z = new Float64Array(n)), (this.ax = new Float64Array(n)), (this.az = new Float64Array(n)), (this.len = new Float64Array(n)), (this.many = new Float64Array(2 * n)), (this.crowd = new Float64Array(n)), (this.one = new Uint8Array(n)), (this.ways = new Map());
    const { nav } = grid;
    for (const l of grid.m.values()) for (const e of l) if (!this.len[e.i]) {
      const { i } = e;
      [this.x[i], this.z[i]] = nav.at(e, e.len / 2);
      [this.ax[i], this.az[i]] = nav.at(e, 0);
      (this.len[i] = e.len), (this.crowd[i] = crowd(e)), (this.one[i] = e.one ? 1 : 0);
      for (const dir of e.one ? [1] : [1, -1]) this.many[2 * i + (dir > 0 ? 1 : 0)] = lanes(e, dir).n;
    }
  }
  /** One direction of a street, k: twice its number, and one more for the way it is drawn. Always the same object: every driver's list has some hundreds of them. */
  way(k) {
    let w = this.ways.get(k);
    if (!w) this.ways.set(k, (w = { e: this.edges[k >> 1], dir: k & 1 ? 1 : -1 }));
    return w;
  }
  /** The numbers of the streets in a square of the city, in the order of `mains`. Gives how many, and they are in `out`. */
  mains(x0, z0, x1, z1) {
    const { m, s, asked, all } = this, now = ++this.now, i1 = Math.floor(x1 / s), j1 = Math.floor(z1 / s);
    let n = 0;
    for (let i = Math.floor(x0 / s); i <= i1; i++) for (let j = Math.floor(z0 / s); j <= j1; j++) {
      const at = m.get(i * 100003 + j);
      if (at !== undefined) for (let q = at + 1, end = q + all[at]; q < end; q++) if (asked[all[q]] !== now) {
        asked[all[q]] = now;
        if (n === this.out.length) { const more = new Int32Array(2 * n); more.set(this.out), (this.out = more); }
        this.out[n++] = all[q];
      }
    }
    return n;
  }
}
