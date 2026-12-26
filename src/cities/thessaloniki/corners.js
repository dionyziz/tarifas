// The kerbs of the large junctions, which the map does not know: the iron railings of Τσιμισκή, the walls of brown stone with their hedges round Βελλίδειο and the museums, the cubes of white stone before
// ΔΕΘ and the State Theatre, small posts, the red bicycle lane of Στρατού, the steel cube at the main gate of ΔΕΘ, and the painted wall round Χαμζά Μπέη.
// One of the `sites` of Thessaloniki (ground.js), after photos of 2026. What stands where: corners-plan.js, and corners-map.js, which tools/corners.mjs makes from it.
import { CHUNK, rnd, X0, Z0 } from '../../../tools/geo.mjs';
import { here, HEDGE, layer, PIC } from '../../world/grounds.js';
import { spray } from '../../world/quarters.js';
import { FOUND } from './corners-map.js';
import { HOARDING, RIMS, SCULPTURE, TREES } from './corners-plan.js';
import SIGNS from './metro-posts.js';

const KERB = 0.14, hyp = Math.hypot, PLAIN = 0, BARS = 1, PAINT = 4;
const IRON = 0x2a2623, CONCRETE = 0xd9d5cb, MARBLE = 0xeceae3, BROWN = 0x9a8064, RED = 0x74574f, DARK = 0x35383a, STEEL = 0x98a0a5, PLASTER = 0xb9b4a8;
const LOW = 0.62, RIM = 0.42, HIGH = 2.3; // metres: the walls of stone, the rims of the lawns, the wall round the building site

/** A list of things by the piece of the map that they stand in: a line belongs to where its middle is. */
const sorted = (list, lines = true) => {
  const at = new Map();
  for (const o of list) { const [x, z] = lines && o.length > 2 ? [(o[0] + o[2]) / 2, (o[1] + o[3]) / 2] : o, key = `${Math.floor((x - X0) / CHUNK)} ${Math.floor((z - Z0) / CHUNK)}`; at.has(key) ? at.get(key).push(o) : at.set(key, [o]); }
  return (i, j) => at.get(`${i} ${j}`) || [];
};
/** A line of corners in pieces of at most `most` metres. */
const pieces = (line, most) => {
  const out = [];
  for (let k = 0; k + 3 < line.length; k += 2) { const [ax, az, bx, bz] = line.slice(k, k + 4), n = Math.max(1, Math.ceil(hyp(bx - ax, bz - az) / most)), at = (q) => [ax + ((bx - ax) * q) / n, az + ((bz - az) * q) / n]; for (let q = 0; q < n; q++) out.push([...at(q), ...at(q + 1)]); }
  return out;
};
const S = Object.fromEntries(Object.entries({ ...FOUND, rim: RIMS.flatMap(({ ring }) => pieces([...ring, ring[0], ring[1]], 6)), board: pieces(HOARDING, 2.4), sculpture: [SCULPTURE] }).map(([k, list]) => [k, sorted(list)]));

const GROWN = sorted(TREES, false);

/** What stops a cab. Cubes stand too close to each other for it: a line from one to the next. */
const ROWS = sorted(FOUND.cube.flatMap((a, k, all) => { const b = all[k + 1]; return b && hyp(a[0] - b[0], a[1] - b[1]) < 3 ? [[...a, ...b]] : []; }));
export const walls = (i, j) => [...S.rail(i, j), ...S.wall(i, j), ...S.hedge(i, j), ...S.bed(i, j), ...S.rim(i, j), ...S.board(i, j), ...ROWS(i, j)];

const POSTS = Object.values(SIGNS).flat(), BARE = 16; // metres
/** Changes a piece of the map as it comes in: more trees, and none that hides the sign of a metro station. */
export function tend(c) {
  const T = c.s.trees, near = T && POSTS.filter(([x, z]) => x > c.ox - BARE && x < c.ox + CHUNK + BARE && z > c.oz - BARE && z < c.oz + CHUNK + BARE);
  if (near?.length) c.s.trees = Int16Array.from(T.filter((_, k) => { const q = k - (k % 4); return !near.some(([x, z]) => hyp(c.ox + T[q] / 50 - x, c.oz + T[q + 1] / 50 - z) < BARE); }));
  const mine = GROWN((c.ox - X0) / CHUNK, (c.oz - Z0) / CHUNK);
  if (mine.length) c.s.trees = Int16Array.of(...(c.s.trees || []), ...mine.flatMap(([x, z, kind, size]) => [Math.round((x - c.ox) * 50), Math.round((z - c.oz) * 50), kind, size]));
}

/** As `build` in ../athens/garden.js. */
export function build(P, i, j, H, fine) {
  const ox = X0 + i * CHUNK, oz = Z0 + j * CHUNK, GREEN = layer(HEDGE, fine), COURSES = layer(PIC.ashlar, fine), spots = [];
  const at = (x, z, up) => [x - ox, H(x, z) + KERB + up, z - oz], UP = [0, 1, 0];
  /** A piece as something to build along: p(metres on, metres to the right, up). */
  const way = ([ax, az, bx, bz]) => { const l = hyp(bx - ax, bz - az), d = [(bx - ax) / l, (bz - az) / l], r = [-d[1], d[0]]; return { l, d, r, R: [r[0], 0, r[1]], L: [-r[0], 0, -r[1]], p: (u, v, up) => at(ax + d[0] * u + r[0] * v, az + d[1] * u + r[1] * v, up) }; };
  /** A long block from `from` to `to` metres to the right of the line, with its two sides and its top. */
  const block = ({ l, R, L, p }, from, to, y0, y1, col, pic = PLAIN, u = 1, v = 1, top = col, topPic = pic) => {
    P.quad(p(l, from, y0), p(0, from, y0), p(0, from, y1), p(l, from, y1), L, pic, col, u, v), P.quad(p(0, to, y0), p(l, to, y0), p(l, to, y1), p(0, to, y1), R, pic, col, u, v);
    P.quad(p(0, to, y1), p(l, to, y1), p(l, from, y1), p(0, from, y1), UP, topPic, top, u, 0.4);
  };
  const cap = ({ d, p }, u, s, from, to, y0, y1, col) => P.quad(p(u, s > 0 ? to : from, y0), p(u, s > 0 ? from : to, y0), p(u, s > 0 ? from : to, y1), p(u, s > 0 ? to : from, y1), [d[0] * s, 0, d[1] * s], PLAIN, col);

  // the bicycle lane: paint on the road, as high as the white lines are, and the line beside it
  for (const o of S.lane(i, j)) {
    const w = way(o), y = 0.012 - KERB;
    for (const [from, to, col] of [[-0.62, 0.62, RED], [-0.8, -0.67, 0xc9c8c2]]) P.quad(w.p(0, to, y), w.p(w.l, to, y), w.p(w.l, from, y), w.p(0, from, y), UP, PLAIN, col);
  }
  for (const o of S.rail(i, j)) {
    const w = way(o), { l, d, r, R, L, p } = w;
    for (const [side, a, b] of [[L, l, 0], [R, 0, l]]) P.quad(p(a, 0, 0.12), p(b, 0, 0.12), p(b, 0, 0.8), p(a, 0, 0.8), side, BARS, IRON, 1.5);
    block(w, -0.022, 0.022, 0.78, 0.83, IRON);
    if (fine) P.box(p(0, 0, 0), d, r, 0.025, 0.025, 0.9, PLAIN, IRON), P.box(p(l, 0, 0), d, r, 0.025, 0.025, 0.9, PLAIN, IRON);
  }
  /** Leaves from y0 up, uneven along the top. */
  const hedge = (o, w, from, to, y0, y1) => {
    const n = rnd(Math.round(o[0] * 7), Math.round(o[1] * 7), 3), tint = [0xb7c2a0, 0xa9b592, 0xc4c9a6][Math.floor(n * 3)], u = w.l * 0.8;
    block(w, from, to, y0, y1 + 0.12 * (n - 0.5), tint, GREEN, u, 1, 0xa3b18c);
    for (const s of [1, -1]) P.quad(w.p(s > 0 ? w.l : 0, s > 0 ? to : from, y0), w.p(s > 0 ? w.l : 0, s > 0 ? from : to, y0), w.p(s > 0 ? w.l : 0, s > 0 ? from : to, y1), w.p(s > 0 ? w.l : 0, s > 0 ? to : from, y1), [w.d[0] * s, 0, w.d[1] * s], GREEN, tint, 0.8, 1);
  };
  for (const o of S.wall(i, j)) {
    const w = way(o);
    block(w, 0, 0.36, -0.3, LOW, BROWN, COURSES, w.l / 1.4, 0.7), block(w, -0.03, 0.39, LOW, LOW + 0.07, 0xc9bfae);
    for (const [u, s] of [[0, -1], [w.l, 1]]) cap(w, u, s, 0, 0.36, -0.3, LOW, BROWN);
    hedge(o, w, 0.5, 1.4, 0.1, 1.28);
  }
  for (const o of S.hedge(i, j)) hedge(o, way(o), 0, 1.2, 0, 1.4);
  for (const o of S.bed(i, j)) { const w = way(o); block(w, 0, 0.16, -0.2, 0.3, CONCRETE), hedge(o, w, 0.25, 1.05, 0.05, 0.72); }
  for (const o of S.rim(i, j)) block(way(o), -0.09, 0.09, -0.2, RIM, CONCRETE);
  for (const { grows, ring } of RIMS) if (here(ring[0], ring[1], ox, oz)) {
    const top = grows === 'lawn' ? RIM - 0.08 : 1.05, p = Array.from({ length: ring.length / 2 }, (_, k) => [ring[2 * k], ring[2 * k + 1]]), turned = p.reduce((s, a, k) => { const b = p[(k + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) > 0 ? p.reverse() : p, [a] = turned;
    for (let k = 1; k + 1 < turned.length; k += 2) { const [b, c, d] = [turned[k], turned[k + 1], turned[k + 2] || turned[k + 1]]; P.quad(at(...a, top), at(...b, top), at(...c, top), at(...d, top), UP, GREEN, grows === 'lawn' ? 0xd6e0a8 : 0xa3b18c, 3, 3); }
    if (top > RIM) turned.forEach((a, k) => { const b = turned[(k + 1) % turned.length], l = hyp(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l]; P.quad(at(...a, RIM - 0.1), at(...b, RIM - 0.1), at(...b, top), at(...a, top), n, GREEN, 0xb7c2a0, l * 0.8, 1); });
  }
  for (const [x, z] of S.cube(i, j)) { const a = Math.round(rnd(x, z, 4) * 3) * 0.05; P.box(at(x, z, -0.02), [Math.cos(a), Math.sin(a)], [-Math.sin(a), Math.cos(a)], 0.22, 0.22, 0.5, PLAIN, MARBLE); }
  if (fine) for (const [list, col, high] of [[S.post, CONCRETE, 0.5], [S.stub, DARK, 0.62]]) for (const [x, z] of list(i, j)) P.box(at(x, z, -0.02), [1, 0], [0, 1], 0.055, 0.055, high, PLAIN, col);

  // the wall round the building site: plaster that others have painted on, in every other piece
  for (const o of S.board(i, j)) {
    const w = way(o), n = rnd(Math.round(o[0] * 5), Math.round(o[1] * 5), 6);
    block(w, -0.09, 0.09, -0.3, HIGH, n < 0.3 ? 0xa9a498 : PLASTER);
    if (n < 0.75) spray(P, fine, Math.floor(n * 97), [w.p(w.l - 0.1, -0.1, 0.35), w.p(0.1, -0.1, 0.35), w.p(0.1, -0.1, 1.5), w.p(w.l - 0.1, -0.1, 1.5)], w.L, rnd(o[0], o[1], 8));
  }
  for (const [x, z] of S.sculpture(i, j)) {
    // a cube of 1.6 metres on one of its corners: three faces lean out over the ground, three look up. It stands on three legs, red and white
    const e = 1.6, r = e * Math.sqrt(2 / 3), step = e / Math.sqrt(3), foot = 2.3, q = (a, w, y) => at(x + Math.cos(a) * w, z + Math.sin(a) * w, y), sixth = Math.PI / 3;
    /** Its corners from the lowest to the highest: one, three, three, one. */
    const low = (k) => q(k * 2 * sixth, r, foot + step), high = (k) => q((k * 2 + 1) * sixth, r, foot + 2 * step);
    for (let k = 0; k < 3; k++) {
      const m = (k * 2 + 1) * sixth, u = k * 2 * sixth;
      P.quad(low(k + 1), q(0, 0, foot), low(k), high(k), [Math.cos(m) * 0.82, -0.57, Math.sin(m) * 0.82], PAINT, STEEL, 0.03, 0.03), P.quad(high(k), low(k), high(k - 1), q(0, 0, foot + 3 * step), [Math.cos(u) * 0.82, 0.57, Math.sin(u) * 0.82], PAINT, STEEL, 0.03, 0.03);
      const c = [Math.cos(u), Math.sin(u)], side = [-c[1], c[0]];
      for (let h = 0; h < 4; h++) P.box(at(x + c[0] * (0.9 - h * 0.2), z + c[1] * (0.9 - h * 0.2), h * 0.62), c, side, 0.16, 0.12, 0.62, PLAIN, h % 2 ? 0xe9e6df : 0xb5352c);
    }
    spots.push(x, z, 1.2);
  }
  return { glows: [], spots };
}
