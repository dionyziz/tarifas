// The λαϊκή: two rows of stalls with an aisle between them that a cab still fits through, vans, people with trolleys, and what is left on the ground.
// Which street and when: src/game/shut.js. All of it is put up slot by slot, a few in each picture, and only near the cab.
import * as THREE from 'three';
import { look } from '../actors/people.js';
import { Kit } from './kit.js';
import { chance, dice, PIC, smooth } from './paper.js';

const DEEP = 1.15, LONG = 3.05; // of a stall, in metres
const NARROW = 3; // half a street: in one that is less wide the vans are all on one side, and nobody stands across from them
const CLOTHS = [0x2f6f4a, 0x2b5f94, 0xa83a2c, 0xd9a437, 0xe9e5da, 0x4f8f86].map((c) => new THREE.Color(c)), PAINTS = [0xece9e0, 0xe4ded0, 0xc9d2d8, 0x5f7f9f, 0xd8d5cb].map((c) => new THREE.Color(c));
const BAGS = [0x7a2333, 0x27406e, 0x2f5a46, 0x4a4a50, 0xb0653a].map((c) => new THREE.Color(c));

// ---------------------------------------------------------------- goods
// colours, radius, how long, how many on top of a crate
const GOODS = {
  orange: [[0xe8801a, 0xf08c1e, 0xdf7414], 0.05, 1, 9], lemon: [[0xe9c92a, 0xf0d63a], 0.042, 1.3, 9], mandarin: [[0xea6d12, 0xf07a1a], 0.04, 1, 10], apple: [[0xb3261e, 0xc8432a, 0x8fae3a], 0.046, 1, 9],
  tomato: [[0xc8281c, 0xd43a22, 0xb82318], 0.047, 1, 9], cucumber: [[0x3f6e2c, 0x4b7c33], 0.032, 4, 7], potato: [[0xa98a58, 0xb89a68, 0x9a7c4c], 0.048, 1.3, 8], onion: [[0xb5713c, 0xc58448, 0x8e2f4a], 0.045, 1, 9], carrot: [[0xe0701c, 0xe87c26], 0.026, 5, 8], aubergine: [[0x2e1734, 0x3a1d42], 0.04, 2.6, 6],
  lettuce: [[0x7fae3c, 0x94c04a, 0x6a9a34], 0.1, 1, 4], cabbage: [[0xa9c787, 0xbcd49a], 0.1, 1, 4], greens: [[0x2f5a22, 0x3d6d2b, 0x24481b], 0.06, 1.5, 7], leek: [[0xd9e0bf, 0x5f8f4a], 0.03, 7, 7],
};
/** One crate of something: a mound, and round things on top of it if one can come close enough to see them. */
function crate(k, x, y, z, w, d, what, seed, fine) {
  const [hues, r, long, n] = GOODS[what], c = new THREE.Color(), g = new THREE.PlaneGeometry(d, w, fine ? 3 : 2, fine ? 5 : 3).rotateX(-Math.PI / 2), P = g.attributes.position, col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    const u = P.getX(i) / d, v = P.getZ(i) / w, e = Math.abs(u) > 0.49 || Math.abs(v) > 0.49;
    P.setY(i, e ? 0 : 0.045 + chance(seed, i) * 0.045);
    c.set(hues[Math.floor(chance(seed + 3, i) * hues.length)]).multiplyScalar(0.55 + 0.6 * chance(seed + 5, i)).toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)), g.computeVertexNormals();
  k.add(g.translate(x, y + 0.1, z), 0xffffff, { rough: 0.55 });
  if (fine) k.box(0.014, 0.12, w, x + d / 2, y, z, 0xa9845a), k.box(d, 0.12, 0.014, x, y, z + w / 2, 0x9a774f);
  if (!fine) return;
  for (let i = 0; i < n; i++) {
    const a = ((i % 3) + 0.5) / 3 - 0.5, b = (Math.floor(i / 3) + 0.5) / Math.ceil(n / 3) - 0.5, s = r * (0.9 + chance(seed, i + 40) * 0.25), l = Math.min(s * long, w * 0.42);
    const u = long > 2 ? (i + 0.5) / n - 0.5 : a, t = long > 2 ? (chance(seed, i + 20) - 0.5) * 0.05 : b * w * 0.86;
    k.add(new THREE.SphereGeometry(1, 6, 4).scale(s, s, l).rotateY(long > 1.2 && long < 2 ? chance(seed, i + 60) * 3 : (chance(seed, i + 60) - 0.5) * 0.3).translate(x + u * d * 0.84, y + 0.12 + s * 0.55 + chance(seed, i + 70) * 0.02, z + t), hues[i % hues.length], { rough: long > 2 ? 0.45 : 0.4 });
  }
}
/** Hand-written, on a stick between the goods. */
const price = (k, n, x, y, z, turn) => k.at(x, y, z, turn, 0.22).sheet(0.36, 0.2, 0, 0.12, 0, 0xffffff, { pic: PIC.price(n) }).sheet(0.36, 0.2, -0.004, 0.12, 0, 0xb39b72).box(0.008, 0.14, 0.012, -0.006, 0, 0, 0xb58a55).at();

function frame(k, fine, striped, skirt) {
  const steel = { rough: -0.4 };
  for (const x of [-0.5, 0.5]) for (const z of [-1.46, 1.46]) k.tube([x, -0.4, z], [x, x < 0 ? 2.12 : 2.3, z], 0.018, 0.018, 0xa9aeb2, steel, fine ? 6 : 3);
  // the awning: cloth over a frame, so it hangs a little between the bars, and a frill in front
  const n = striped ? 10 : fine ? 4 : 2, wide = LONG + 0.08, w = wide / n;
  for (let i = 0; i < n; i++) {
    const z = -wide / 2 + w * (i + 0.5), o = { rough: 0.9, paint: striped && i % 2 ? 0 : 1 }, tone = striped && i % 2 ? 0xe9e5da : 0xffffff;
    const g = new THREE.PlaneGeometry(1.62, w, 3, 1).rotateX(-Math.PI / 2), P = g.attributes.position;
    for (let j = 0; j < P.count; j++) { const u = P.getX(j) / 1.62 + 0.5; P.setY(j, 2.1 + u * 0.24 - 0.09 * Math.sin(u * Math.PI)); }
    g.computeVertexNormals();
    k.add(g.translate(0.13, 0, z), tone, o);
    k.sheet(w, 0.2, 0.94, 2.15, z, tone, { ...o, sway: fine ? (x, y) => (2.35 - y) * 0.12 : 0 });
  }
  // a board on trestles, with a cloth in front
  k.at(0, 0, 0, 0, -0.16).box(1.08, 0.04, LONG - 0.05, 0, 0.78, 0, 0x8a6a45).at();
  k.sheet(LONG - 0.05, 0.86, 0.53, -0.16, 0, skirt, { rough: 0.95 });
}
const onBoard = (x) => 0.82 - x * 0.161; // how high the board is, it leans towards the customers

function fruit(fine, seed, prices, kinds, striped, skirt) {
  const k = new Kit(), cols = 5, w = (LONG - 0.15) / cols;
  frame(k, fine, striped, skirt);
  for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) crate(k, 0.27 - j * 0.52, onBoard(0.27 - j * 0.52), -LONG / 2 + 0.08 + w * (i + 0.5), w - 0.03, 0.47, kinds[(Math.floor(i * 0.8 + j * 1.5) + seed) % kinds.length], seed * 31 + i * 7 + j, fine);
  prices.forEach((n, i) => price(k, n, 0.0, onBoard(0) + 0.12, -0.95 + i * 0.95, (chance(seed, i) - 0.5) * 0.5));
  if (fine) k.at(-0.25, onBoard(-0.25) + 0.12, 1.2).box(0.24, 0.1, 0.3, 0, 0, 0, 0xd9d9d4, { rough: 0.3 }).box(0.3, 0.015, 0.36, 0, 0.11, 0, 0xc4c8ca, { rough: -0.2 }).box(0.02, 0.09, 0.2, 0.125, 0.015, 0, 0x1c2a1c, { rough: 0.1 }).at(); // the scales
  return k.done();
}
function fish(fine, seed, prices) {
  const k = new Kit(), g = new THREE.PlaneGeometry(1.0, LONG - 0.15, 4, 10).rotateX(-Math.PI / 2), P = g.attributes.position;
  frame(k, fine, true, 0xdfe6e8);
  for (let i = 0; i < P.count; i++) P.setY(i, onBoard(P.getX(i)) + 0.05 + chance(seed, i) * 0.04);
  g.computeVertexNormals();
  k.add(g, 0xdcebf2, { rough: 0.16 });
  // heads to the customers, in rows by size
  const rows = fine ? 17 : 8;
  for (let i = 0; i < rows; i++) for (let j = 0; j < 2; j++) {
    const z = -LONG / 2 + 0.16 + ((LONG - 0.32) * (i + 0.5)) / rows, big = i < rows * 0.35, red = i > rows * 0.7, l = big ? 0.19 : 0.12, x = 0.28 - j * 0.5, y = onBoard(x) + 0.115, tone = red ? 0xc4503c : i % 2 ? 0x6f8590 : 0x54687a;
    k.add(new THREE.SphereGeometry(1, 7, 4).scale(l, 0.03, big ? 0.05 : 0.032).translate(x, y, z), tone, { rough: 0.2 });
    if (fine) k.add(new THREE.PlaneGeometry(0.07, 0.09).rotateX(-Math.PI / 2).rotateY(Math.PI / 4).translate(x - l, y, z), tone, { rough: 0.3 }), k.ball(x + l * 0.72, y + 0.018, z + 0.018, 0.007, 0.007, 0.007, 0x0c0c0c, { rough: 0.1 }, 5);
  }
  if (fine) for (let i = 0; i < 7; i++) k.ball(0.02, onBoard(0.02) + 0.13, -1.2 + i * 0.4, 0.035, 0.03, 0.04, 0xe9c92a, { rough: 0.4 }, 6);
  prices.forEach((n, i) => price(k, n, -0.02, onBoard(0) + 0.1, -0.95 + i * 0.95, 0.1));
  return k.done();
}
function clothes(fine, seed, prices) {
  const k = new Kit(), hues = [0xb0304a, 0x2b4f86, 0xe2dccb, 0x2f6a52, 0x1d1e22, 0xd9a437, 0x8a5a9a, 0xd9764a, 0x9fc3d6];
  frame(k, fine, false, 0x5a4a6a);
  for (const [x, y] of fine ? [[0.5, 1.98], [-0.1, 1.98]] : [[0.5, 1.98]]) {
    k.tube([x, y, -1.4], [x, y, 1.4], 0.012, 0.012, 0xb9bec2, { rough: -0.35 }, 5);
    for (let i = 0; i < 9; i++) {
      // dresses, shirts and trousers on hangers, seen from the front
      const z = -1.24 + i * 0.31, c = hues[(i * 5 + seed + (x > 0 ? 0 : 3)) % hues.length], l = [0.62, 0.8, 0.55][(i + seed) % 3], s = new THREE.Shape([[-0.13, 0], [-0.12, -0.2], [-0.15, -l], [0.15, -l], [0.12, -0.2], [0.13, 0], [0.06, 0.05], [-0.06, 0.05]].map((p) => new THREE.Vector2(...p)));
      k.add(new THREE.ShapeGeometry(s).rotateY(Math.PI / 2 + (chance(seed, i) - 0.5) * 0.5).translate(x, y - 0.09, z), c, { rough: 0.95, sway: (a, b) => Math.max(0, y - b) * 0.05 });
    }
  }
  // and what lies in heaps
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) for (let h = 0; h < (fine ? 3 : 1); h++) k.at((0.25 - j * 0.5), onBoard(0.25 - j * 0.5) + 0.02 + h * 0.05, -1.24 + i * 0.49, (chance(seed + h, i * 2 + j) - 0.5) * 0.3).box(0.36, fine ? 0.045 : 0.14, 0.34, 0, 0, 0, hues[(i * 3 + j + h * 4 + seed) % hues.length], { rough: 0.95 });
  k.at();
  prices.forEach((n, i) => price(k, n, 0.02, onBoard(0) + 0.14, -0.95 + i * 0.95, 0));
  return k.done();
}
function flowers(fine, seed, prices) {
  const k = new Kit(), hues = [0xd23a5a, 0xf0c22a, 0xf3efe6, 0xe87ab0, 0x8a5ac0, 0xe8641c];
  frame(k, fine, false, 0x3f6e4a);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
    const x = 0.27 - j * 0.52, y = onBoard(x), z = -1.25 + i * 0.5, c = hues[(i + j * 2 + seed) % hues.length];
    k.tube([x, y, z], [x, y + 0.24, z], 0.09, 0.12, 0x3b3f44, { rough: 0.5 }, fine ? 8 : 5);
    k.ball(x, y + 0.34, z, 0.15, 0.12, 0.15, 0x3f6e2c, { rough: 0.9 }, fine ? 6 : 4);
    for (let n = 0; n < (fine ? 9 : 1); n++) { const a = n * 2.4, r = fine ? 0.05 + (n / 9) * 0.1 : 0, w = fine ? 0.042 : 0.13; k.ball(x + Math.cos(a) * r, y + 0.46 - r * 0.5 + chance(seed, n) * 0.04 - (fine ? 0 : 0.05), z + Math.sin(a) * r, w, fine ? 0.035 : 0.06, w, c, { rough: 0.7 }, 5); }
  }
  prices.forEach((n, i) => price(k, n, 0.02, onBoard(0) + 0.1, -0.5 + i, 0.05));
  return k.done();
}
/** The kinds of stalls, with their prices from paper.js. */
const STALLS = [
  (f) => fruit(f, 1, [0, 1, 2], ['orange', 'lemon', 'apple', 'orange'], true, 0x2f6f4a), (f) => fruit(f, 2, [3, 4, 5], ['mandarin', 'orange', 'lemon', 'mandarin'], false, 0xd8d2c4),
  (f) => fruit(f, 3, [6, 7, 8], ['tomato', 'cucumber', 'tomato', 'aubergine'], false, 0x2b5f94), (f) => fruit(f, 4, [9, 10, 11], ['potato', 'onion', 'carrot', 'tomato'], true, 0x6b5a40),
  (f) => fruit(f, 5, [12, 13, 14], ['greens', 'lettuce', 'leek', 'greens'], false, 0x2f6f4a), (f) => fruit(f, 6, [15, 16, 17], ['greens', 'cabbage', 'lettuce', 'greens'], true, 0x35523a),
  (f) => fish(f, 7, [18, 19, 20]), (f) => clothes(f, 8, [21, 22, 23]), (f) => flowers(f, 9, [24, 25]),
];
const OFTEN = [0, 2, 4, 1, 3, 5, 0, 6, 2, 7, 4, 8, 1, 3]; // one after the other, from a different one each day

/** A white van of a certain age, its back open towards +z where the crates came from. */
function van() {
  const k = new Kit(), body = { rough: 0.45, paint: 1 }, side = [[-2.2, 0.42], [2.2, 0.42], [2.25, 0.8], [2.1, 1.08], [1.55, 1.2], [1.1, 1.95], [0.9, 2.05], [-2.2, 2.05]], s = new THREE.Shape(side.map((p) => new THREE.Vector2(...p)));
  k.add(new THREE.ExtrudeGeometry(s, { depth: 1.58, bevelThickness: 0.05, bevelSize: 0.05, bevelOffset: -0.05, bevelSegments: 1 }).translate(0, 0, -0.79), 0xffffff, body);
  k.at(1.34, 1.58, 0, 0, 0.545).box(0.012, 0.74, 1.4, 0.03, -0.36, 0, 0x121a20, { rough: 0.06 }).at();
  for (const z of [-1, 1]) {
    k.box(0.62, 0.46, 0.012, 0.86, 1.28, z * 0.845, 0x121a20, { rough: 0.06 }), k.box(4.3, 0.05, 0.02, 0, 0.72, z * 0.85, 0x3a3c40);
    k.ball(2.24, 0.86, z * 0.6, 0.03, 0.1, 0.13, 0xf5f1e2, { rough: 0.1 }, 8), k.box(0.03, 0.24, 0.1, -2.24, 0.9, z * 0.76, 0xa3161a, { rough: 0.3 }), k.box(0.05, 0.22, 0.14, 1.2, 1.22, z * 0.98, 0x17181a);
    for (const x of [1.45, -1.4]) k.at(x, 0.31, z * 0.76, 0, 0, Math.PI / 2).tube([0, -0.1, 0], [0, 0.1, 0], 0.31, 0.31, 0x141414, { rough: 0.9 }, 14).tube([0, -0.105, 0], [0, 0.105, 0], 0.17, 0.17, 0x8c8f91, { rough: -0.4 }, 8).at();
    k.at(-2.24, 0, z * 0.82, z * -0.5).box(0.72, 1.4, 0.03, -0.36, 0.55, 0, 0xffffff, body).at(); // its doors
  }
  k.box(0.02, 1.36, 1.44, -2.262, 0.58, 0, 0x1a1a1b), k.box(0.1, 0.16, 1.66, 2.26, 0.4, 0, 0x2b2c2e);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - (i > 1); j++) k.box(0.3, 0.2, 0.42, -2.3, 0.6 + j * 0.22, -0.46 + i * 0.46, [0xb08a5c, 0x3f7a4a, 0xc09a68][(i + j) % 3], { rough: 0.8 });
  return k.done();
}
function trolley() {
  const k = new Kit(), o = { rough: 0.9, paint: 1 };
  k.slab(0.24, 0.56, 0.34, 0.05, 0.12, 0, 0.05, 0xffffff, o).box(0.25, 0.03, 0.35, 0.05, 0.66, 0, 0x222222);
  for (const z of [-0.13, 0.13]) k.tube([-0.09, 0.06, z], [-0.13, 1.02, z], 0.009, 0.009, 0x9aa0a4, { rough: -0.4 }, 5);
  k.tube([-0.13, 1.02, -0.14], [-0.13, 1.02, 0.14], 0.012, 0.012, 0x17181a, {}, 6);
  for (const z of [-0.19, 0.19]) k.at(-0.07, 0.085, z, 0, 0, Math.PI / 2).tube([0, -0.012, 0], [0, 0.012, 0], 0.085, 0.085, 0x1a1a1a, {}, 10).at();
  k.ball(0.06, 0.73, 0.05, 0.05, 0.13, 0.09, 0x4f7d34, { rough: 0.9 }, 6); // it is full
  return k.done();
}
/** What the sweepers find: leaves, cardboard, and an orange that got away. */
function leaves() {
  const k = new Kit(), hues = [0x5f8f3a, 0x86a850, 0x3f6626, 0xc9c08a, 0xb08a5c, 0x6a4a2c];
  for (let i = 0; i < 22; i++) {
    const a = chance(71, i) * 6.28, r = Math.sqrt(chance(72, i)) * 1.3, s = i > 18 ? 0.17 : 0.05 + chance(73, i) * 0.07;
    k.add(new THREE.PlaneGeometry(s * 1.7, s, 2, 1).rotateX(-Math.PI / 2).rotateY(chance(74, i) * 6.28).translate(Math.cos(a) * r, 0.012 + chance(75, i) * 0.012, Math.sin(a) * r), hues[i > 18 ? 4 : i % 4], { rough: 0.95 });
  }
  k.ball(0.5, 0.04, -0.3, 0.045, 0.045, 0.045, 0xe8801a, { rough: 0.4 }, 7);
  return k.done();
}
function crates() {
  const k = new Kit(), tray = (x, y, z, h, c) => { k.at(x, y, z, h).box(0.38, 0.012, 0.54, 0, 0, 0, c); for (const s of [-1, 1]) k.box(0.014, 0.14, 0.54, s * 0.19, 0.02, 0, c), k.box(0.38, 0.14, 0.014, 0, 0.02, s * 0.27, c); k.at(); };
  tray(0, 0, 0, 0.1, 0xb08a5c), tray(0.02, 0.16, 0.01, 0.2, 0xc09a68), tray(-0.01, 0.32, 0, -0.05, 0x3f7a4a), tray(0.05, 0, 0.7, 1.2, 0xb08a5c);
  return k.done();
}
export function* marketModels(k) {
  const all = { van: van(), trolley: trolley(), leaves: leaves(), crates: crates() };
  for (const [i, make] of STALLS.entries()) {
    yield;
    all['stall' + i] = make(false);
    if (k > 0.42) all['fine' + i] = make(true);
  }
  return all;
}

// ---------------------------------------------------------------- the market
export class Market {
  constructor(closed) {
    Object.assign(this, { kind: 'market', cl: closed, slots: [], folk: [], away: [] });
    this.fine = closed.k > 0.42;
  }
  enter(o) {
    const { nav } = this.cl, { k } = this.cl, day = o.id;
    this.o = o;
    this.next = this.turn = 0;
    // no stall in a crossing, or where the barrier is
    const gaps = [...o.nodes].filter(([n]) => nav.nodes[n].deg > 2 || n === o.first || n === o.last).map(([n, s]) => [s, Math.max(3, ...nav.nodes[n].all.filter((e) => !o.edges.has(e)).map((e) => e.hw)) + (n === o.first || n === o.last ? 4.6 : 1.4)]);
    const open = (s, l) => gaps.every(([at, r]) => Math.abs(s - at) > r + l / 2), vans = [];
    let n = 0;
    this.slots = [];
    for (const g of [1, -1]) for (let s = 1, i = 0; s < o.len; i++) {
      const isVan = i % 9 === (g > 0 ? 3 : 7) && (g > 0 || o.at(s + 2.8).e.hw >= NARROW), long = isVan ? 5.6 : LONG, at = s + long / 2;
      if (!open(at, long)) { s += 0.8, i--; continue; }
      const q = o.at(at), { hw } = q.e;
      s += long + 0.12;
      if (hw < NARROW && g < 0 && vans.some((v) => Math.abs(v - at) < 4.4)) continue;
      const seed = day * 977 + (g > 0 ? 0 : 5000) + i, half = isVan ? 0.88 : DEEP / 2, v = g * (hw - half + (isVan ? 0.12 : 0.03));
      if (isVan) vans.push(at);
      this.slots.push({
        g, s: at, isVan, long, half, x: q.x - q.dz * v, z: q.z + q.dx * v, h: isVan ? Math.atan2(q.dz, q.dx) + (chance(seed, 9) < 0.5 ? Math.PI : 0) : Math.atan2(-g * q.dx, g * q.dz), hw, dx: q.dx, dz: q.dz,
        what: isVan ? 0 : OFTEN[(i + (g > 0 ? 0 : 5) + day) % OFTEN.length], tint: isVan ? PAINTS[Math.floor(chance(seed, 1) * PAINTS.length)] : CLOTHS[Math.floor(chance(seed, 1) * CLOTHS.length)],
        on: o.set + chance(seed, 2) * (o.full - o.set - 3000) * (isVan ? 0.3 : 1), off: o.pack + (isVan ? 0.6 + 0.4 * chance(seed, 3) : chance(seed, 3)) * (o.open - o.pack - 9000), gone: o.open + (0.15 + 0.85 * smooth(0, o.len, at)) * (o.clean - o.open), seed, up: 0,
        man: isVan ? null : { look: look(dice(seed)), up: 0.14, phase: chance(seed, 4) * 6, stride: 0, wave: 0, hold: chance(seed, 5) < 0.3 },
      });
      n++;
    }
    // customers: each has a part of the street that they go up and down
    this.folk = Array.from({ length: Math.round((n ? 48 : 0) * Math.min(1, 0.22 + k)) }, (_, i) => {
      const seed = day * 331 + i, bag = chance(seed, 1) < 0.55;
      return { seed, s: 12 + chance(seed, 2) * (o.len - 24), every: 18_000 + chance(seed, 3) * 14_000, look: look(dice(seed)), phase: 0, stride: 0, wave: 0, bag, tint: BAGS[Math.floor(chance(seed, 4) * BAGS.length)], from: o.set + (0.5 + chance(seed, 5) * 1.6) * (o.full - o.set), to: o.pack + chance(seed, 6) * (o.open - o.pack - 12_000) };
    });
  }
  leave() {
    const { things } = this.cl;
    for (const s of this.slots) things.drop(s.it), things.drop(s.left), things.drop(s.box);
    for (const p of this.folk) things.drop(p.it);
    for (const b of this.barriers ?? []) things.drop(b.it);
    (this.barriers = this.gaps = this.search = null), (this.slots = []), (this.folk = []);
  }

  // ---------------------------------------------------------------- the cars that are usually parked here
  /** On the day of the market their owners have taken them away in time; afterwards they are back. Neither while somebody looks. */
  *cars(o) {
    const { city, nav, g } = this.cl, V = g.vehicles, known = (this.known ??= new WeakSet());
    for (const c of city.chunks.values()) {
      if (c.detail !== 'on' || known.has(c.d) || Math.abs(c.group.position.x + 125 - o.mid.x) > 125 + o.len / 2 || Math.abs(c.group.position.z + 125 - o.mid.z) > 125 + o.len / 2) continue;
      const { x: ox, z: oz } = c.group.position, S = c.d.solid, d = c.d, found = [];
      for (const mesh of d.group.children) {
        const kind = mesh.isInstancedMesh ? V.material.indexOf(mesh.material) : -1;
        if (kind < 0) continue;
        const blob = d.group.children[d.group.children.indexOf(mesh) + 1], lod = V.lods[kind] ?? V.lods[0] /* one for all kinds with the real cars */, all = [...lod.groups].find((q) => q.mesh === mesh), M = all.src; // the mesh itself has them in another order all the time
        for (let i = 0; i < M.length; i += 16) {
          const x = M[i + 12] + ox, z = M[i + 14] + oz, hit = nav.nearest(x, z, 7, (e) => o.edges.has(e));
          if (hit && hit.d < hit.e.hw + 1.2) {
            let at = -1;
            for (let k = 0; k < S.length; k += 3) if (Math.abs(S[k] - x) < 0.3 && Math.abs(S[k + 1] - z) < 0.3) at = k;
            found.push({ d, x, z, h: S[at + 2] ?? 0, S, at, off: false, o, move: (y) => { for (const A of [M, blob?.instanceMatrix?.array]) if (A) A[i + 13] += y; if (blob?.instanceMatrix) blob.instanceMatrix.needsUpdate = true; all.stale = lod.dirty = true; } });
          }
          if (i % 320 === 0) yield;
        }
      }
      known.add(d), this.away.push(...found);
    }
  }
  /** Takes them away or brings them back, those that nobody sees just now. Goes on when the market is over, until the last one is back. */
  park(ms) {
    const { cl } = this, alive = new Set([...cl.city.chunks.values()].map((c) => c.d));
    this.away = this.away.filter((c) => alive.has(c.d));
    for (const c of this.away) {
      const want = ms >= c.o.shut && ms < c.o.clean;
      if (c.off === want || cl.seen(c.x, c.z) || (!want && !cl.free(c.x, c.z, c.h, 4.3, 0.9))) continue;
      c.off = want;
      c.move(want ? -400 : 400);
      if (c.at >= 0) c.S[c.at] = want ? 1e7 : c.x;
      if (!want) continue;
      for (const cat of cl.st.places.cats) if (Math.hypot(cat.x - c.x, cat.z - c.z) < 2.4) for (const t of [cat.body, cat.head]) cl.st.things.show(t, false), (t.on = false); // the cat on its bonnet went along
    }
    if (ms >= (this.away[0]?.o.clean ?? Infinity) && this.away.every((c) => !c.off)) (this.away = []), (this.known = null);
  }

  update(dt, ms) {
    const { cl, o } = this, { things, city } = cl, { car } = cl.g;
    this.tick = (this.tick || 0) + 1;
    // the list of cars is made a little at a time
    if (this.tick % 40 === 1) this.search ??= this.cars(o);
    if (this.search) for (let i = 0; i < 2; i++) if (this.search?.next().done) this.search = null;
    cl.bars(this, o, ms > o.set - 8000 && ms < o.open - 4000);
    // stalls: a few looked at in each picture, all those that change size in every one
    const R = cl.reach, n = this.slots.length;
    for (let i = 0; i < Math.min(12, n); i++) {
      const s = this.slots[this.next++ % n], d = Math.hypot(s.x - car.x, s.z - car.z), near = d < R, up = ms >= s.on && ms < s.off;
      if (s.it && (!near || (!up && !s.up))) things.drop(s.it), (s.it = null);
      if (!s.it && up && near && !this.taken(s) && cl.free(s.x, s.z, s.isVan ? s.h : s.h + Math.PI / 2, s.long, s.half)) {
        s.up = d > 60 || ms > s.on + 20_000 ? 1 : 0.02;
        s.it = things.put(s.isVan ? 'van' : (this.fine && d < 24 ? 'fine' : 'stall') + s.what, s.x, city.H(s.x, s.z), s.z, s.h, { tint: s.tint, far: R, blob: s.isVan ? [4.8, 2] : [1.7, 3.3], lean: s.isVan, s: [1, s.up, 1] });
      } else if (s.it && this.fine && !s.isVan) {
        const name = (d < (s.it.name[0] === 'f' ? 27 : 24) ? 'fine' : 'stall') + s.what;
        if (name !== s.it.name) (s.it.name = name), things.mesh.setGeometryIdAt(s.it.id, things.ids[name]);
      }
      // and when it is gone, what it leaves behind, until the sweepers come by
      const left = near && ms >= s.off && ms < s.gone && !s.isVan && !s.it;
      if (left && !s.left && chance(s.seed, 11) < 0.35 + cl.k * 0.6) {
        const v = s.g * (s.hw - 0.9 - chance(s.seed, 12)), q = o.at(s.s), x = q.x - q.dz * v, z = q.z + q.dx * v;
        s.left = things.put('leaves', x, city.H(x, z), z, chance(s.seed, 13) * 6, { far: 60, lean: true, s: [1 + chance(s.seed, 14) * 0.5, 1, 1] });
        const w = s.g * (s.hw - 0.28), bx = q.x - q.dz * w, bz = q.z + q.dx * w;
        if (chance(s.seed, 15) < 0.4 && cl.free(bx, bz, s.h, 1, 0.4)) s.box = things.put('crates', bx, city.H(bx, bz), bz, s.h, { far: 75, blob: [0.6, 1.1], lean: true });
      } else if (s.left && !left) things.drop(s.left), things.drop(s.box), (s.left = s.box = null);
    }
    for (const s of this.slots) {
      if (!s.it) continue;
      const up = ms < s.off;
      if (up ? s.up < 1 : s.up > 0) (s.up = Math.min(1, Math.max(0, s.up + (up ? dt : -dt) * 1.6))), (s.it.s = [1, Math.max(0.02, smooth(0, 1, s.up)), 1]), things.set(s.it);
      if (s.up > 0.3) cl.block(s.x, s.z, s.isVan ? s.h : s.h + Math.PI / 2, s.isVan ? 4.5 : s.long, s.isVan ? 0.86 : 0.5);
      const p = s.man;
      if (!p) continue;
      // who sells stands behind it, on the pavement, and not in a tree
      if (p.x === undefined) for (const t of [(chance(s.seed, 6) - 0.5) * 1.6, 0, 0.7, -0.7, 1.2, -1.2]) {
        const v = s.g * (0.42 + DEEP / 2);
        (p.x = s.x + s.dx * t - s.dz * v), (p.z = s.z + s.dz * t + s.dx * v);
        if (cl.st.places.clear(p.x, p.z, 0.22)) break;
      }
      p.h = s.h + 0.5 * Math.sin(ms / 2600 + p.phase);
      if (p.wave > 0) p.wave = Math.max(0, p.wave - dt * 2);
      if (s.up > 0.6) cl.draw(p);
    }
    this.shop(dt, ms);
    this.noise(dt, ms);
  }
  /** Is a car still parked there? As long as nobody has looked, one may be. */
  taken(s) {
    const c = this.cl.city.around(s.x, s.z, 0).find(({ group: { position: p } }) => s.x >= p.x && s.z >= p.z && s.x < p.x + 250 && s.z < p.z + 250);
    return !c || !this.known?.has(c.d) || this.away.some((c) => !c.off && Math.hypot(c.x - s.x, c.z - s.z) < 2.2 + s.long / 2);
  }

  /** Where a customer has got to: from stall to stall, by the clock. */
  shop(dt, ms) {
    const { cl, o } = this, { things, city } = cl, { car } = cl.g;
    for (const p of this.folk) {
      const n = Math.floor(ms / p.every), f = (ms % p.every) / p.every, stop = (k) => [p.s + (chance(p.seed, k) - 0.5) * 10, chance(p.seed, k + 7e5) < 0.5 ? 1 : -1];
      const [sa, ga] = stop(n), [sb, gb] = stop(n + 1), t = smooth(0, 0.5, f), q = o.at(Math.min(o.len - 6, Math.max(6, sa + (sb - sa) * t)), (p.q ??= {})), side = Math.max(0.5, q.e.hw - DEEP - 0.42), v = (ga + (gb - ga) * t) * side, walks = f < 0.5;
      const x = q.x - q.dz * v, z = q.z + q.dx * v, here = ms > p.from && ms < p.to, d = Math.hypot(x - car.x, z - car.z);
      if (here !== !!p.on && (d > 50 || !cl.seen(x, z, 50))) p.on = here;
      if (!p.on || d > cl.reach) { if (p.it) things.drop(p.it), (p.it = null); continue; }
      const ds = sb - sa, dv = (gb - ga) * side, way = walks ? Math.atan2(q.dz * ds + q.dx * dv, q.dx * ds - q.dz * dv) : Math.atan2(gb * q.dx, -gb * q.dz) + 0.3 * Math.sin(ms / 1900 + p.seed);
      p.turn = (p.turn ?? way) + Math.atan2(Math.sin(way - (p.turn ?? way)), Math.cos(way - (p.turn ?? way))) * Math.min(1, dt * 4);
      cl.person(p, x, z, p.turn, dt, o, q.e.hw - DEEP - 0.1);
      cl.draw(p);
      if (!p.bag) continue;
      const c = Math.cos(p.h), s = Math.sin(p.h), bx = p.x - c * 0.42 - s * 0.24, bz = p.z - s * 0.42 + c * 0.24;
      if (!p.it) p.it = things.put('trolley', bx, 0, bz, p.h + Math.PI, { tint: p.tint, far: 70, blob: [0.5, 0.5] });
      if (p.it) Object.assign(p.it, { x: bx, y: city.H(bx, bz), z: bz, h: p.h + Math.PI, p: 0.05 + 0.4 * p.stride }), things.set(p.it);
    }
  }
  noise(dt, ms) {
    const { cl, o } = this, { car } = cl.g, { sounds } = cl.st;
    if (this.tick % 10 === 1) { const hit = cl.nav.nearest(car.x, car.z, 90, (e) => o.edges.has(e)), l = hit && o.way.findIndex((w) => w.e === hit.e); this.by = hit && { x: hit.x, z: hit.z, s: o.from[l] + (o.way[l].dir > 0 ? hit.s : hit.e.len - hit.s) }; }
    const busy = smooth(o.set, o.full, ms) * (1 - smooth(o.pack, o.open, ms));
    if (!this.by || busy < 0.05) return;
    sounds.keep('market', this.by.x, this.by.z, 0.1 * busy, 14);
    // who calls, and what, everybody hears alike
    const n = Math.floor(ms / 3400), r = (k) => chance(n, k + o.id);
    if (n === this.said) return;
    this.said = n;
    const near = this.slots.filter((s) => s.it && s.man && Math.abs(s.s - this.by.s) < 32), s = near[Math.floor(r(1) * near.length)];
    if (!s) return;
    if (!s.man.hold) s.man.wave = 1;
    if (r(2) < 0.1) cl.st.shout(r(3) < 0.6 ? 'koulouri' : 'lottery', 1 - 0.7 * Math.min(1, Math.hypot(s.x - car.x, s.z - car.z) / 32));
    else if (r(2) < 0.3) sounds.rustle(s.x, s.z);
    else sounds.hawk(s.x, s.z, Math.floor(r(4) * 4), (s.man.look.kind[1] ? 1.5 : 0.8) + r(5) * 0.35);
  }
}
