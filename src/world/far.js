// The houses of all the city beyond the streets, as plain boxes. tools/pieces.mjs writes them, by square kilometre and the largest first: those can be seen from
// anywhere, and are in one file for the whole map. The smaller ones come only for the squares that are near enough, in two more files each, and go again.
import { LEAN } from '../level.js';
import { breathe } from '../breathe.js';
import { load } from '../files.js';
import { inside, REAR, STRIDE } from './lod.js';

const CLOSE = 1.4, AWAY = 1.8; // times as far as one sees all houses: from there on those round the map are asked for, and there they are let go again
const FEW = 0.065; // share of a square's houses: where no more than these are drawn, they are drawn together with those of all other squares like it, see `few`
const LARGEST = 60; // metres from the middle of a house to its furthest corner
const AT_ONCE = 6; // files on their way, the nearest first
const SHARES = [0.18, 0.5, 1]; // of the houses of a square: in the first file, in the first two, in all three
/** How many of n houses the files have, up to that one. */
export const upTo = (n, file) => (file < 0 ? 0 : Math.ceil(n * SHARES[file]));

/** Houses in a file: 8 numbers each, see `rows`. Column by column, first all the low bytes and then all the high ones, and x as the steps from one to the next: a fifth smaller than row by row. */
export function pack(list) {
  const m = list.length, out = new Uint8Array(m * 16), all = [...list].sort((a, b) => a[0] - b[0]);
  for (let j = 0, q = 0; j < 8; j++) for (let k = 0; k < m; k++, q++) {
    const v = j || !k ? all[k][j] : all[k][0] - all[k - 1][0];
    (out[q] = v & 255), (out[m * 8 + q] = (v >> 8) & 255);
  }
  return out;
}
/** Read again: [x and z in the square and how wide each way, in fifths and tenths of a metre; how it is turned, how high, where the ground is, its colour] of one after the other, as the shader wants them (city.js). The largest first. */
export function rows(bytes) {
  const n = bytes.length / 2, m = n / 8, v = new Int16Array(n), out = new Int16Array(n), size = new Float64Array(m);
  for (let q = 0; q < n; q++) v[q] = bytes[q] | (bytes[n + q] << 8);
  for (let k = 1; k < m; k++) v[k] += v[k - 1];
  for (let k = 0; k < m; k++) size[k] = v[2 * m + k] * v[3 * m + k] * v[5 * m + k] ** 2;
  Uint16Array.from({ length: m }, (_, k) => k).sort((a, b) => size[b] - size[a]).forEach((k, to) => { for (let j = 0; j < 8; j++) out[to * 8 + j] = v[j * m + k]; });
  return out;
}
export const large = (b) => b[2] * b[3] * b[5] ** 2;

/** The houses of a square in four, each with those of its corner, and still the largest first. upTo(n): how many of its own are among the n largest of the square. ball: x, y, z and radius of what holds them all. */
export function quarters(A, B) {
  const n = A.length / 4, span = (k) => { let a = Infinity, b = -Infinity; for (let i = k; i < A.length; i += 4) (a = Math.min(a, A[i])), (b = Math.max(b, A[i])); return (a + b) / 2; };
  const x = span(0), z = span(1), of = [[], [], [], []];
  for (let i = 0; i < n; i++) of[(A[i * 4] > x ? 1 : 0) + (A[i * 4 + 1] > z ? 2 : 0)].push(i);
  return of.filter((mine) => mine.length).map((mine) => {
    const a = new Float32Array(mine.length * 4), b = new Float32Array(mine.length * 4), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    mine.forEach((i, k) => {
      a.set(A.subarray(i * 4, i * 4 + 4), k * 4), b.set(B.subarray(i * 4, i * 4 + 4), k * 4);
      // in metres, as the shader in city.js has them
      const wide = Math.hypot(A[i * 4 + 2], A[i * 4 + 3]) / 20, foot = B[i * 4 + 2] / 10 - 0.5, at = [A[i * 4] / 5, foot, A[i * 4 + 1] / 5];
      for (let q = 0; q < 3; q++) (low[q] = Math.min(low[q], at[q] - (q === 1 ? 0 : wide))), (high[q] = Math.max(high[q], at[q] + (q === 1 ? B[i * 4 + 1] / 10 : wide)));
    });
    const upTo = (most) => {
      let from = 0, to = mine.length;
      while (from < to) { const mid = (from + to) >> 1; mine[mid] < most ? (from = mid + 1) : (to = mid); }
      return from;
    };
    return { A: a, B: b, upTo, ball: [...low.map((v, q) => (v + high[q]) / 2), Math.hypot(...low.map((v, q) => high[q] - v)) / 2] };
  });
}

export class Far {
  /** show(s): makes a square seen, out of the numbers s.A and s.B of s.have houses. get: reads a file. */
  constructor(show, get = (f) => load(`pieces/far/${f}.bin`)) {
    Object.assign(this, { show, get, squares: [], busy: 0, calm: false, few: [], news: 0 }); // calm: somebody drives, and nothing more important is on its way. few: the squares far away, on a phone: s.many of each, out of s.first. news: grows when that changes
    this.onMissed = () => {}; // (why)
    this.onMore = () => {};
    this.onGone = () => {}; // (square)
  }
  /** index: [west, north, east, south, how many houses, and the marks in the names of its two files] of each square, in fifths of a metre. all: the first file of every square but those with three marks:
      they lie round the map, and have nothing until somebody is near.
      Returns these squares, for `leave`. */
  async begin(index, all) {
    const mine = [];
    let at = 0;
    for (const [k, [x0, z0, x1, z1, n, ...marks]] of index.entries()) {
      const s = { k, n, marks, x0, z0, x: (x0 + x1) / 10, z: (z0 + z1) / 10, r: Math.hypot(x1 - x0, z1 - z0) / 10, files: [], have: 0, late: marks.length > SHARES.length - 1, coming: false }, size = upTo(n, 0) * 16;
      this.squares.push(s), mine.push(s);
      if (s.late) continue;
      s.files.push(rows(new Uint8Array(all, at, size)));
      at += size;
      this.make(s);
      await breathe();
    }
    this.onMore();
    return mine;
  }
  /** Squares that nobody sees any more. */
  leave(squares) {
    for (const s of squares) (s.none = true), this.onGone(s);
    this.squares = this.squares.filter((s) => !squares.includes(s));
    this.few = this.few.filter((s) => !squares.includes(s)), this.news++;
  }
  make(s) {
    const have = s.files.reduce((n, f) => n + f.length, 0) / 8, A = new Float32Array(have * 4), B = new Float32Array(have * 4);
    let k = 0;
    for (const f of s.files) for (let q = 0; q < f.length; q += 8, k += 4) {
      (A[k] = f[q] + s.x0), (A[k + 1] = f[q + 1] + s.z0), (A[k + 2] = f[q + 2]), (A[k + 3] = f[q + 3]);
      (B[k] = f[q + 4]), (B[k + 1] = f[q + 5]), (B[k + 2] = f[q + 6]), (B[k + 3] = f[q + 7]);
    }
    Object.assign(s, { have, A, B });
    if (LEAN) s.first = [A, B].map((a) => a.slice(0, Math.ceil(s.n * FEW) * 4)), (s.many = 0);
    this.show(s);
    s.A = s.B = null;
  }
  /** How many houses of each square one sees from there. full: metres up to which it is all of them. part: or only so much of them, the largest. */
  look(x, z, full, part = 1) {
    let left = 2; // to be made smaller: one after the other is soon enough
    this.few = [];
    this.news++;
    for (const s of this.squares) s.d = Math.hypot(s.x - x, s.z - z) - s.r;
    for (const s of this.squares.sort((a, b) => a.d - b.d)) {
      const share = Math.min(1, full / Math.max(1, s.d)), n = Math.ceil(s.n * part * (LEAN ? Math.max(0.03, share ** 2) : Math.max(SHARES[0], share))), last = s.files.length - 1;
      if (s.late && s.d > full * CLOSE) {
        if (s.g) s.g.instanceCount = 0;
        if (s.g && s.d > full * AWAY) this.onGone(s), Object.assign(s, { files: [], have: 0, g: null, first: null });
        continue;
      }
      if (n > s.have) void this.more(s);
      else if (last > 0 && left && n < 0.8 * upTo(s.n, last - 1)) s.files.pop(), this.make(s), left--;
      s.many = LEAN && s.first && n <= s.n * FEW ? Math.min(n, s.have) : 0;
      if (s.many) this.few.push(s);
      if (s.g) s.g.instanceCount = s.many ? 0 : Math.min(n, s.have);
    }
  }
  async more(s) {
    if (s.coming || s.none || this.busy === AT_ONCE || !this.calm) return;
    s.coming = true;
    this.busy++;
    try {
      const l = s.files.length, file = await this.get(`${s.k}_${l}.${s.marks[s.late ? l : l - 1]}`);
      if (s.files.length === l && !s.none) s.files.push(rows(new Uint8Array(file))), this.make(s); // or the one before it has gone again meanwhile
      setTimeout(this.onMore); // whoever is next
    } catch (e) {
      s.none = e.status === 404; // otherwise whoever drives on asks for it again
      this.onMissed(e.message);
    }
    s.coming = false;
    this.busy--;
  }
}

/** The squares far away, with a few houses of each: all that are in the picture in one mesh, and not one for every square. For the list of Lods in city.js, see `Sight` in lod.js. */
export class Afar {
  /** put(A, B): makes a mesh of these numbers, which will change. drop(mesh): takes it away again. */
  constructor(far, put, drop) {
    Object.assign(this, { far, put, drop, room: 0, mesh: null, news: 0 });
  }
  update() {}
  sort([front], moved) {
    const { few, news } = this.far;
    if (!moved && news === this.news) return;
    this.news = news;
    const most = few.reduce((n, s) => n + s.many, 0);
    if (most > this.room) {
      if (this.mesh) this.drop(this.mesh);
      this.room = Math.ceil(most * 1.5);
      this.mesh = this.put(new Float32Array(this.room * 4), new Float32Array(this.room * 4));
    }
    if (!this.mesh) return;
    const { iA, iB } = this.mesh.geometry.attributes;
    let n = 0;
    for (const s of few) {
      if (inside(front, s.x, s.z) < -s.r - STRIDE - LARGEST) continue;
      iA.array.set(s.first[0].subarray(0, s.many * 4), n * 4), iB.array.set(s.first[1].subarray(0, s.many * 4), n * 4);
      n += s.many;
    }
    this.mesh.geometry.instanceCount = n;
    for (const a of [iA, iB]) a.clearUpdateRanges(), a.addUpdateRange(0, n * 4), (a.needsUpdate = n > 0);
  }
  /** The mirror does not see as far as that. */
  show(which) {
    if (this.mesh) this.mesh.visible = which !== REAR && this.mesh.geometry.instanceCount > 0;
  }
}
