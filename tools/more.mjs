// More famous buildings, for a map that is already out: node tools/more.mjs
// The recipes are like those in famous.mjs, but the outlines come from the pieces in public/map. So nobody has to load the map again, and
// it works without the raw data. Writes src/cities/athens/more.json and src/cities/athens/more-south.json (the shapes, of the centre and of the southern suburbs) and
// src/cities/athens/gone.js (which plain houses they take the place of).
// Heights are measured on photographs against doors, storeys and people, unless a comment says where they are from.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as G from './geo.mjs';
import { ARCHED, ARCHES, GLASS, LOUVRE, MARBLE, NEO, OFFICE, PUNCHED, ROUGH, SHOP, SHUTTERS, SLABS, SLOTS, Site, TILES, WHITE, circle, grow, portico, range, rect } from './site.mjs';
import { ELLINIKO } from './elliniko.mjs';
import { FALIRO } from './faliro.mjs';
import { METRO } from './works.mjs';
import { CORNERS } from './cities/athens-corners.mjs';
import { archway, balcony, crown, flag, gable, hoods } from './centre.mjs';

const IRON = 0x33363a, COPPER = 0x7fae9c;
const mid = (r) => [0, 1].map((k) => r.reduce((s, p) => s + p[k], 0) / r.length);
/** A polygon with a flat side towards face F. */
const facing = ([x, z], r, n, F) => { const a = Math.atan2(F.n[1], F.n[0]) + Math.PI / n; return Array.from({ length: n }, (_, k) => [x + Math.cos(a + (k / n) * 2 * Math.PI) * r, z + Math.sin(a + (k / n) * 2 * Math.PI) * r]); };

/** A window or a door in a frame; with a round head unless told otherwise. */
function light(F, u, w, y0, y1, { v = 0, frame = WHITE, glass = 0x2b3238, lit = 0.35, rim = 0.16, flat, door, shop, bars = [w / 2, 1.1] } = {}) {
  const slab = (h, top, out, col, o) => F.box(u - h, u + h, v - 0.1, v + out, y0, top, col, flat ? o : { shape: 4, rh: h, dir: F.along(), ...o });
  if (frame !== null) slab(w / 2 + rim, y1 + rim, 0.07, frame);
  slab(w / 2, y1, 0.1, glass, door ? { flood: 0.3 } : { pat: [shop ? SHOP : GLASS, ...bars], from: y0, lit });
  if (door && w > 1.2) F.box(u - 0.03, u + 0.03, v, v + 0.12, y0, y1 - 0.1, 0x1c1a18);
}
/** A roof with two slopes on a wall; the gables look along `dir`. */
function roofed(S, q, y0, y1, rh, wall, tiles, dir, o = {}) {
  S.prism(q, y0, y1 + rh, wall, { shape: 1, rh, dir, roof: tiles, ...o });
  S.prism(grow(q, 0.35), y1 - 0.02, y1 + rh + 0.2, tiles, { shape: 1, rh: rh + 0.08, dir });
}
/** A drum with windows and a dome on it, and the cross. */
function dome(S, ring, y, drum, h, { wall, trim = WHITE, tiles = TILES, side, lit = 0.3, cross = 1.1, round = 28 }) {
  const c = mid(ring), r = Math.hypot(ring[0][0] - c[0], ring[0][1] - c[1]), top = y + drum;
  S.prism(ring, y, top, wall, { pat: [ARCHED, side, drum], from: y, lit });
  S.prism(grow(ring, r * 0.05), top - 0.12, top + 0.14, trim);
  S.prism(circle(...c, r * 1.0, round), top + 0.1, top + 0.1 + h, tiles, { shape: 5, rh: h, roof: tiles });
  if (cross) S.prism(circle(...c, 0.06, 4), top + h, top + h + cross, 0xd8c68a), S.prism([[c[0] - cross * 0.3, c[1] - 0.05], [c[0] + cross * 0.3, c[1] - 0.05], [c[0] + cross * 0.3, c[1] + 0.05], [c[0] - cross * 0.3, c[1] + 0.05]], top + h + cross * 0.55, top + h + cross * 0.55 + 0.1, 0xd8c68a);
}
/** The stones round an arch, t thick. */
const hoop = (F, u, r, t, v0, v1, y, col, n = 12) => { const at = (k) => [-r * Math.cos((Math.PI * k) / n), r * Math.sin((Math.PI * k) / n)]; for (let k = 0; k < n; k++) { const [a, p] = at(k), [b, q] = at(k + 1); F.beam(u + a * (1 + t / r / 2), y + p, u + b * (1 + t / r / 2), y + q, Math.abs(q - p) + t, v0, v1, col); } };
const across = (F, more = 0) => (F.along() + more) % 360;
/** Iron bars to look through. */
const rail = (F, y, h = 1, v = -0.1, step = 0.45) => (F.slabs(0, F.L, [y + 0.1, y + h - 0.05], 0.05, v, v + 0.05, IRON), F.fins(0, F.L, Math.max(1, Math.round(F.L / step)), 0.03, v, v + 0.03, y, y + h, IRON));
const out = (F) => ((Math.atan2(F.n[0], -F.n[1]) * 180) / Math.PI + 360) % 360;

// ---------------------------------------------------------------- Monastiraki and Ermou
/** Tzistarakis mosque, 1759: a square hall under a low dome, a porch of three arches, and shops in the ground floor it stands on. */
function mosque(S, [b]) {
  const P = b.rings[0], q = [P[3], P[4], P[5], P[6]], p = [P[6], P[1], P[2], P[3]], c = mid(q), F = S.face(P[6], P[3], c), T = S.face(P[1], P[2], c), sides = [S.face(P[6], P[1], mid(p)), S.face(P[2], P[3], mid(p))];
  const low = 3.4, top = 10.4, wall = 0xe0caa4, stone = 0xcbb58f, tile = 0x7d5f4e, rough = { pat: [ROUGH, 0.9, 0.42] };
  S.flood = 0.5;
  S.prism(grow(q, 0.08), 0, low, stone, rough), S.prism(p, 0, low, stone, rough);
  S.prism(q, low, top, wall);
  S.prism(grow(q, 0.22), top - 0.2, top + 0.05, stone), S.prism(grow(q, 0.4), top + 0.05, top + 1.2, tile, { shape: 2, rh: 1.1 });
  const oct = facing(c, 6, 8, F);
  S.prism(oct, top, top + 2.7, wall), S.prism(grow(oct, 0.25), top + 2.55, top + 2.8, stone);
  S.prism(circle(...c, 5.9, 32), top + 2.75, top + 6.1, tile, { shape: 5, rh: 3.3 }), S.prism(circle(...c, 0.16, 6), top + 6, top + 6.9, stone);
  for (const [k, E] of S.around(oct).entries()) if (k % 2 === 0) light(E, E.L / 2, 0.8, top + 0.9, top + 2.2, { frame: stone });
  for (const E of S.faces(q)) if (E.n[0] * F.n[0] + E.n[1] * F.n[1] < 0.9) for (let k = 0; k < 4; k++) {
    const u = E.L * (0.17 + 0.22 * k);
    light(E, u, 1.1, low + 0.8, low + 2.6, { frame: stone, flat: true }), light(E, u, 0.85, low + 3.6, low + 4.9, { frame: stone });
  }
  // the porch
  const w = (T.L - 0.7) / 3, y = low + 3.4, high = top - 1.1, us = range(0.35, T.L - 0.35, 4);
  T.columns(us, -0.35, 0.23, low, y, 0xe9e2d2, 8);
  T.fins(0.35, T.L - 0.35, 3, 0.62, -0.65, -0.05, y, high, wall);
  for (let k = 0; k < 3; k++) archway(T, 0.35 + w * (k + 0.5), w / 2 - 0.3, -0.65, -0.05, y, high, wall, { n: 8, ring: 0.35 });
  for (const E of sides) E.fins(0.3, E.L - 0.3, 1, 0.6, -0.65, -0.05, y, high, wall), archway(E, E.L / 2, E.L / 2 - 0.6, -0.65, -0.05, y, high, wall, { n: 8, ring: 0.3 });
  S.prism(grow(p, 0.2), high, high + 0.25, stone), S.prism(grow(p, 0.35), high + 0.25, high + 0.75, tile, { shape: 2, rh: 0.5 });
  for (let k = 0; k < 3; k++) S.prism(circle(...T.at(0.35 + w * (k + 0.5), -1.85), 1.5, 16), high + 0.45, high + 1.75, tile, { shape: 5, rh: 1.2 });
  light(F, F.L / 2, 1.5, low + 0.1, low + 2.9, { frame: MARBLE, door: true, glass: 0x8e2a22, flat: true, rim: 0.3 });
  for (const u of [0.2, 0.36, 0.64, 0.8]) light(F, F.L * u, 1, low + 0.7, low + 2.4, { frame: stone, flat: true });
  for (const E of [T, ...sides]) rail(E, low + 0.05);
  // what is sold below: leather, sandals, evil eyes
  const cloth = [0xd9d0bb, 0x4b5a52, 0xb9a27c, 0x6e4a3a];
  for (const E of [T, ...sides]) for (let k = 0, n = Math.max(1, Math.round(E.L / 2.7)); k < n; k++) {
    const a = (E.L * k) / n + 0.12, z = (E.L * (k + 1)) / n - 0.12;
    E.box(a, z, -0.1, 0.06, 0.25, 2.5, 0x3a2f28, { pat: [GLASS, 0.9, 0.75], from: 0.25, lit: 1 }), E.box(a, z, -0.1, 1.6, 2.35, 3.1, cloth[k % 4], { flood: 0.6, shape: 3, rh: 0.65, dir: out(E) });
  }
}
/** Pantanassa on Monastiraki square: rubble walls half in the ground, a tiled roof, and the plastered bell tower of 1911. */
function pantanassa(S, [b]) {
  const P = b.rings[0], q = [P[1], P[2], P[3], P[8]], c = mid(q), W = S.face(P[2], P[3], c), N = S.face(P[3], P[8], c), M = S.face(P[1], P[2], c), stone = 0xcfc0a2, tile = 0x8a6b5a, o = { pat: [ROUGH, 0.62, 0.34] };
  S.flood = 0.45;
  S.prism(q, 0, 4.6, stone, o), S.prism(grow(q, 0.3), 4.5, 6, tile, { shape: 2, rh: 1.4 });
  const core = W.quad(3.1, W.L - 3.1, -14.4, -1.2);
  S.prism(core, 4.6, 7, stone, o), S.prism(grow(core, 0.35), 6.95, 8.5, tile, { shape: 2, rh: 1.4 });
  for (const E of S.faces(core)) for (let k = 0, n = Math.round(E.L / 2.6); k < n; k++) light(E, (E.L * (k + 0.5)) / n, 0.55, 5.9, 6.7, { frame: null });
  S.prism(circle(...W.at(W.L / 2, -15.9), 2.4, 10), 0, 3.9, stone, o), S.prism(circle(...W.at(W.L / 2, -15.9), 2.65, 10), 3.85, 5.1, tile, { shape: 6, rh: 1.2 });
  for (const u of [0.2, 0.5, 0.8]) light(W, W.L * u, 1.1, 0.1, u === 0.5 ? 2.3 : 2, { frame: MARBLE, door: true, glass: 0x4a3a2c, flat: true, rim: 0.22 }), light(W, W.L * u, 1.1, 2.4, 3, { frame: 0xa08468, door: true, glass: 0xd9cfba });
  W.box(W.L / 2 - 0.9, W.L / 2 + 0.9, -0.2, 0.12, 4.4, 5.6, MARBLE), light(W, W.L / 2, 1, 4.5, 5.4, { v: 0.1, frame: null, door: true, glass: 0xd9cfba }), gable(W, W.L / 2 - 1.1, W.L / 2 + 1.1, -0.3, 0.2, 5.6, 0.7, MARBLE);
  for (const [E, us] of [[N, [6.5, 9.5, 12.5]], [M, [3, 6, 9, 12]]]) for (const u of us) light(E, u, 1, 0.1, 2.1, { frame: 0xa08468, door: true, glass: 0x4a3a2c });
  // the tower
  const t = [P[4], P[5], P[6], P[7]], tc = mid(t), pale = 0xe9dfc6;
  S.prism(t, 0, 8, pale), S.prism(grow(t, 0.18), 3.9, 4.15, WHITE), S.prism(grow(t, 0.22), 7.9, 8.2, WHITE);
  for (const E of S.faces(t)) {
    light(E, E.L / 2, 1.8, 0.1, 3, { frame: WHITE, glass: IRON, lit: 0 });
    E.fins(0.35, E.L - 0.35, 1, 0.7, -0.7, 0, 8.2, 11.2, pale), archway(E, E.L / 2, E.L / 2 - 0.7, -0.6, 0, 9.6, 11.2, pale, { n: 8, ring: 0.25 }), rail(E, 8.25, 0.9, -0.3);
  }
  S.prism(grow(t, 0.3), 11.2, 11.55, WHITE);
  const drum = facing(tc, 1.75, 8, S.faces(t)[0]);
  S.prism(drum, 11.5, 12.9, pale);
  for (const E of S.faces(t)) { const [x, z] = tc, r = 1.7; S.prism(circle(x + E.n[0] * r, z + E.n[1] * r, 0.5, 10), 11.8, 12.7, 0xf4f1e6); }
  S.prism(grow(drum, 0.15), 12.8, 13, WHITE), S.prism(circle(...tc, 1.75, 20), 13, 14.7, 0x7d5a50, { shape: 5, rh: 1.65 }), S.prism(circle(...tc, 0.05, 4), 14.6, 15.7, 0x3a3a38);
}
/** Kapnikarea in the middle of Ermou, 11th century: stone framed in brick, four gables in front, one big and one small dome. */
function kapnikarea(S, [b]) {
  const P = b.rings[0], c = mid(b.rings[0]), F = S.face(P[8], P[9], c), D = 13.2, tile = 0x85705f, o = { pat: [ROUGH, 0.5, 0.3] }, wall = 0xb5a48d;
  S.flood = 0.55;
  S.prism(F.quad(0, F.L, -D, -3.2), 0, 4.4, wall, o);
  // the porch along the front, once open
  for (let k = 0, w = F.L / 4; k < 4; k++) roofed(S, F.quad(w * k + 0.02, w * (k + 1) - 0.02, -3.4, 0), 0, 4, 1.5, wall, tile, across(F), o), light(F, w * (k + 0.5), 1.7, 0.2, 2.9, { frame: 0x94705a, door: true, glass: 0x4a2f22, rim: 0.24 }), light(F, w * (k + 0.5), 0.5, 3.6, 4.5, { frame: 0x94705a });
  // the church: low corners, a high cross, the dome over the crossing
  const u = 4.6, v = -8.3, q = (a, b2, e, d) => F.quad(u - a, u + b2, v - e, v + d);
  S.prism(F.quad(0, 9.2, -D, -3.3), 4.3, 5.6, tile, { shape: 2, rh: 1.2 });
  roofed(S, q(1.75, 1.75, 4.9, 5), 4.4, 6.9, 1.1, wall, tile, across(F), o), roofed(S, q(4.6, 4.6, 1.75, 1.75), 4.4, 6.9, 1.1, wall, tile, across(F, 90), o);
  dome(S, facing(F.at(u, v), 1.95, 8, F), 7, 2.4, 1.75, { wall: 0xbfa88c, trim: 0x9d8068, tiles: tile, side: 1.5, round: 24 });
  // the chapel of Saint Barbara on the north side
  roofed(S, F.quad(9.3, F.L, -D, -3.3), 4.4, 4.8, 1.3, wall, tile, across(F), o), dome(S, facing(F.at(11.7, -8.2), 1.35, 8, F), 5.6, 1.3, 1.1, { wall: 0xbfa88c, trim: 0x9d8068, tiles: tile, side: 1.05, cross: 0.8, round: 20 });
  // three sides to every apse
  for (const [a, r, h] of [[u, 1.95, 5.2], [1.5, 1.15, 3.9], [7.8, 1.15, 3.9], [11.7, 1.3, 3.8]]) { const ring = facing(F.at(a, -D), r, 6, F); S.prism(ring, 0, h, wall, o), S.prism(grow(ring, 0.25), h - 0.05, h + 0.8, tile, { shape: 6, rh: 0.75 }); const B = S.face(F.at(a + r / 2, -D - r * 0.87), F.at(a - r / 2, -D - r * 0.87), F.at(a, -D)); light(B, B.L / 2, r * 0.36, 1.9, 3.3, { frame: 0x94705a, rim: 0.12 }); }
  // the little porch before the south door
  const A = S.face(P[4], P[7], c), E = S.face(P[5], P[6], c), g = E.quad(-0.15, E.L + 0.15, -1.5, 0.1);
  E.columns([0.1, E.L - 0.1], -0.1, 0.15, 0.1, 2.5, MARBLE, 8), roofed(S, g, 2.5, 3.5, 1, wall, tile, across(E), o), light(A, A.L / 2, 1.2, 0.1, 2.5, { frame: 0x94705a, door: true, glass: 0x4a2f22 }), light(E, E.L / 2, 1.3, 2.55, 3.5, { v: 0.1, frame: 0x94705a, door: true, glass: 0xb88a3a });
}

// ---------------------------------------------------------------- Patision
/** The Averof building of the Polytechnic, Lysandros Kaftantzoglou 1862-78: a marble basement, a yellow storey, four Ionic columns over the stairs; before it two low wings with temple fronts. */
function polytechnic(S, own) {
  const [A, N, M] = own, R = A.rings[0], hole = A.rings[1], c = mid(R), F = S.face(R[12], R[17], c), wall = 0xe9cd94, grey = 0xd9d9d3, blue = 0xb4bec4, L = F.L;
  S.flood = 0.4;
  const holes = hole && [hole];
  S.prism(R, 0, 5.2, grey, { pat: [SLABS, 1.7, 0.62], holes }), S.prism(grow(R, 0.16), 5, 5.35, WHITE, { holes });
  S.prism(R, 5.2, 11.2, wall, { pat: [NEO, 4.4, 6], from: 5.1, holes, roof: 0xb4aca0 });
  S.prism(grow(R, 0.12), 11, 12.3, blue, { holes, roof: 0xb4aca0 }), S.prism(grow(R, 0.1), 10.6, 11.05, WHITE, { holes }), S.prism(grow(R, 0.6), 12.2, 12.65, WHITE, { holes, roof: 0xb4aca0 });
  for (const E of S.around(R)) if (E.L > 15) for (const u of [0.45, E.L - 0.45]) E.box(u - 0.45, u + 0.45, -0.3, 0.14, 5.3, 10.7, WHITE);
  // the hall at the back stands higher
  const hall = [F.at(L / 2 - 9.5, -46), F.at(L / 2 + 9.5, -46), F.at(L / 2 + 9.5, -35), F.at(L / 2 - 9.5, -35)];
  S.prism(hall, 12, 16.4, wall, { pat: [NEO, 3.8, 4.2], from: 12.2 }), S.prism(grow(hall, 0.6), 16.3, 16.8, WHITE, { roof: 0xb4aca0 }), S.prism(grow(hall, 0.4), 16.8, 18.4, TILES, { shape: 2, rh: 1.5 });
  // the temple front, up the stairs
  const m = L / 2 + 0.3;
  F.box(m - 6.4, m + 6.4, -0.3, 6.2, 0, 5.2, grey, { pat: [SLABS, 1.7, 0.62] });
  F.box(m - 5.4, m + 5.4, 2.4, 3.3, 5.2, 11, 0x6a2621), light(F, m, 2, 5.3, 9.2, { v: 3.3, frame: WHITE, door: true, glass: 0x2f3b36, flat: true, rim: 0.3 });
  portico(F, m - 5.9, m + 5.9, 4, { v: 6, r: 0.46, y0: 5.2, y1: 10.9, gable: 2.5, steps: 0, inner: blue, back: 2.5 });
  F.box(m - 5.7, m + 5.7, 6.55, 6.64, 11.3, 12.1, blue, { flood: 0.6 }), F.sign('ΜΕΤΣΟΒΙΟΝ ΠΟΛΥΤΕΧΝΕΙΟΝ', m, 6.64, 11.7, 0.62, 0x35393c, { serif: 1 });
  light(F, m, 2, 0.1, 3.4, { v: 6.2, frame: WHITE, door: true, glass: 0x3f6355, flat: true, rim: 0.35 });
  for (const s of [-1, 1]) { const a = m + s * 6.4, z = m + s * 15; F.slope(Math.min(a, z), Math.max(a, z), 3.2, 6.2, 0, s < 0 ? 0.2 : 5.2, s < 0 ? 5.2 : 0.2, 0xe6e4de), F.slope(Math.min(a, z), Math.max(a, z), 6.1, 6.4, 0, s < 0 ? 1.2 : 6.2, s < 0 ? 6.2 : 1.2, WHITE); }
  S.block(F.quad(m - 15, m + 15, 0, 6.5));
  F.box(m - 6.4, m + 6.4, 6.1, 6.35, 5.2, 6.2, WHITE, { pat: [ARCHES, 0.45, 1], from: 5.2, lit: 0 });
  flag(F, m, 2, 14.6, 'gr', 5);
  // the wings: [the short part with the temple front, the long one], and which wall that front is
  for (const [r, a, z, e] of [[N.rings[0], [2, 3, 4, 5], [6, 7, 0, 1], [3, 4]], [M.rings[0], [0, 1, 6, 7], [2, 3, 4, 5], [7, 0]]]) {
    const short = a.map((k) => r[k]), long = z.map((k) => r[k]), pale = 0xdcd9cf, E = S.face(r[e[0]], r[e[1]], mid(short));
    S.prism(grow(r, 0.12), 0, 2.1, grey, { pat: [SLABS, 1.5, 0.7] }), S.prism(r, 2.1, 7.4, pale, { pat: [SHUTTERS, 4.6, 5.3], from: 2.1 });
    S.prism(grow(r, 0.15), 7.2, 8.3, WHITE), S.prism(grow(r, 0.6), 8.2, 8.55, WHITE, { roof: TILES });
    for (const q of [short, long]) { const f = q === short ? E : S.face(q[0], q[1], mid(q)), w = grow(q, 0.55); S.prism(w, 8.5, 10.9, pale, { shape: 1, rh: 2.3, dir: across(f), roof: 0x94705c }); }
    E.box(1.6, E.L - 1.6, -0.1, 0.06, 2.1, 7.2, 0x6a2621), E.columns(range(1.9, E.L - 1.9, 4), 0.55, 0.42, 1.9, 7.3, MARBLE), E.box(0, E.L, 0, 1.2, 0, 2.1, grey), E.box(-0.1, E.L + 0.1, -0.2, 1.15, 7.2, 8.5, WHITE);
    E.pediment(-0.5, E.L + 0.5, -0.5, 1.5, 8.5, 2.7, WHITE, 0xc9cfd2);
    for (const u of [0.75, E.L - 0.75]) E.box(u - 0.75, u + 0.75, -0.2, 1, 2.1, 7.3, WHITE);
  }
}

// ---------------------------------------------------------------- Irodou Attikou
/** The Presidential Mansion, Ernst Ziller 1897: three storeys, nine windows wide, quoins at the corners and four Ionic columns at the door. */
function presidential(S, [b]) {
  // the front stands back from the map's outline, so that porch and steps are inside it: the drive goes past right along that line
  const R = b.rings[0], c = mid(R), line = S.face(R[3], R[0], c), back = (p) => [p[0] - line.n[0] * 3.5, p[1] - line.n[1] * 3.5], q = [back(R[0]), R[1], R[2], back(R[3])], F = S.face(q[3], q[0], c), wall = 0xf0e2bd, quoin = 0xd8bf95, A = 1.2, B = 6.6, C = 11.6, top = 14.6, bay = 4.95;
  S.flood = 0.5;
  S.prism(grow(q, 0.2), 0, A, 0xd9d2c2), S.prism(q, A, B, wall, { pat: [NEO, bay, B - A], from: A }), S.prism(q, B, C, wall, { pat: [NEO, bay, C - B], from: B }), S.prism(q, C, top, WHITE, { pat: [OFFICE, bay / 1.4, top - C], from: C });
  for (const y of [B, C]) S.prism(grow(q, 0.2), y - 0.22, y + 0.12, WHITE);
  crown(S, q, top + 0.5, { out: 1, flood: 0.5 });
  for (const E of S.faces(q)) {
    for (const [a, z] of [[-0.1, 1.5], [E.L - 1.5, E.L + 0.1]]) E.box(a, z, -0.4, 0.1, A, C - 0.2, quoin, { pat: [ROUGH, 1.1, 0.5] });
    hoods(E, bay, A, B - A), hoods(E, bay, B, C - B, { peak: true });
    for (const u of [bay / 2, E.L - bay / 2]) balcony(E, u - 1.3, u + 1.3, B + 0.35, { stone: true, col: WHITE });
  }
  const m = F.L / 2;
  portico(F, m - 5, m + 5, 4, { v: 1.4, r: 0.38, y0: A, y1: 5.7, gable: 0, steps: 4, col: WHITE });
  F.S.prism(F.quad(m - 5.2, m + 5.2, 0, 2.1), 7, 8.05, WHITE, { pat: [ARCHES, 0.42, 1.05], from: 7, lit: 0, holes: [F.quad(m - 4.8, m + 4.8, 0.02, 1.7)] }), F.box(m - 5.2, m + 5.2, 1.65, 2.15, 8.05, 8.2, WHITE);
  for (const [a, z] of [[0.3, m - 5.8], [m + 5.8, F.L - 0.3]]) F.box(a, z, 2.9, 3.3, 0, 0.5, 0xd9d2c2), F.box(a, z, 1.9, 2.9, 0, 1.1, 0x4c6a3a); // a clipped hedge, and the kerb of its bed
  light(F, m, 2, A + 0.1, 5, { v: 0.05, frame: WHITE, door: true, glass: 0x4a3626, flat: true, rim: 0.3 });
  flag(F, m, -4, top + 1.5, 'gr', 5);
}
/** Maximos Mansion next door, 1912-24: one high floor over a cellar, a porch of four Ionic columns, a balustrade against the sky. */
function maximos(S, [b]) {
  const R = b.rings[0], c = mid(R), F = S.face(R[13], R[4], c), w = 0xe6c9bb, A = 1.7, top = 7.3, a = Math.min(...[R[1], R[2]].map((p) => (p[0] - F.a[0]) * F.d[0] + (p[1] - F.a[1]) * F.d[1])), m = a + 4.61;
  S.flood = 0.55;
  S.prism(grow(R, 0.15), 0, A, 0xe3dccf), S.prism(R.filter((_, k) => k !== 1 && k !== 2), A, top, w, { pat: [NEO, 4.4, 5.6], from: A }); // corners 1 and 2 are those of the porch
  crown(S, R, top + 0.6, { out: 0.8, col: 0xf6efe6, flood: 0.55, post: 3.6 });
  const back = F.quad(m - 6.5, m + 6.5, -13, -3.4);
  S.prism(back, top + 0.5, top + 3.2, w, { pat: [NEO, 3.2, 2.6], from: top + 0.6 }), S.prism(grow(back, 0.5), top + 3.2, top + 4.3, 0xd9c9b6, { shape: 2, rh: 1 });
  for (const E of S.around(R)) if (E.L > 7) hoods(E, 4.4, A, 5.6);
  F.box(m - 3.9, m + 3.9, -0.1, 0.06, A, top - 0.4, 0x8d7a69), light(F, m, 1.7, A + 0.05, A + 3.6, { v: 0.06, frame: WHITE, door: true, glass: 0x4a3626, flat: true, rim: 0.25 });
  portico(F, m - 4.6, m + 4.6, 4, { v: 2.2, r: 0.36, y0: A, y1: top - 0.6, gable: 0, steps: 7, col: 0xf6efe6 });
  F.S.prism(F.quad(m - 4.8, m + 4.8, -0.2, 2.8), top + 0.7, top + 1.75, 0xf6efe6, { pat: [ARCHES, 0.42, 1.05], from: top + 0.7, lit: 0, holes: [F.quad(m - 4.4, m + 4.4, -0.1, 2.4)] });
  S.block(F.quad(m - 5.2, m + 5.2, 0, 4.6));
  // three poles in front of the porch, the middle one bare
  for (const [u, land] of [[m + 1.8, 'gr'], [m - 1.8, 'eu']]) flag(F, u, 5.6, 0, land, 10.5);
  F.box(m - 0.04, m + 0.04, 5.56, 5.64, 0, 10.5, 0xd8d8d4);
}

/** The Zappeion, Theophil Hansen 1888: eight Corinthian columns before a round court, long low wings with a band of windows, a gabled hall at either end. */
function zappeion(S, [b]) {
  const R = b.rings[0], F = S.face(R[4], R[21], mid(R)), L = F.L, m = L / 2, wall = 0xf2bd52, top = 11.7, eave = 6.7, out90 = out(F);
  S.flood = 0.55;
  // everything behind the front: half a ring round the court, under tiles
  const back = R.slice(10, 18), holes = b.rings.slice(1);
  S.prism(back, 0, 7.4, wall, { pat: [NEO, 4.2, 7], from: 0.4, holes, roof: TILES }), S.prism(grow(back, 0.35), 7.2, 7.6, WHITE, { holes, roof: TILES });
  S.prism(circle(...F.at(m, -39.5), 18, 40), 7, 11.4, wall, { holes: [circle(...F.at(m, -39.5), 16.6, 40)], roof: TILES });
  // the middle: smooth walls up to a parapet, corners like piers
  const core = F.quad(0, L, -19, 0);
  S.prism(grow(core, 0.12), 0, 1, MARBLE), S.prism(core, 1, top, wall, { roof: 0xb4aca0 }), S.prism(grow(core, 0.55), top - 0.55, top, WHITE, { roof: 0xb4aca0 }), S.prism(grow(core, -0.2), top, top + 1.1, wall, { roof: 0xb4aca0 }), S.prism(grow(core, 0), top + 1.1, top + 1.32, WHITE, { roof: 0xb4aca0 });
  for (const [a, z] of [[0.15, 1.35], [L - 1.35, L - 0.15]]) F.box(a, z, -0.4, 0.16, 1, top - 0.5, wall);
  F.box(0, L, -0.3, 0.1, top - 1.5, top - 1.2, WHITE);
  // the way in: a tall door between two windows, behind the columns
  F.box(m - 9, m + 9, -0.1, 0.05, 1, 2.1, MARBLE);
  for (const [u, w, y0, y1, door] of [[m, 3.4, 1, 6.6, true], [m - 5.4, 1.6, 2.6, 6.2], [m + 5.4, 1.6, 2.6, 6.2]]) light(F, u, w, y0 + 0.05, y1, { v: 0.05, frame: WHITE, glass: 0x39434a, flat: true, rim: 0.34, bars: [0.85, 1.4], lit: door ? 0.9 : 0.5 });
  portico(F, m - 9.2, m + 9.2, 8, { v: 5.2, r: 0.5, y0: 1, y1: 9.5, gable: 2.9, steps: 5, inner: wall, back: 0 });
  F.sign('ΖΑΠΠΕΙΟΝ', m, 5.8, 10.15, 0.72, 0x4a4438, { serif: 1 });
  // what stands on the gable, and the flag over it
  for (const [u, y, h] of [[m, 13.6, 1.5], [m - 9.4, 11, 0.9], [m + 9.4, 11, 0.9]]) F.box(u - 0.35, u + 0.35, 5.2, 5.8, y, y + h, MARBLE), F.box(u - 0.6, u + 0.6, 5.35, 5.65, y, y + h * 0.55, MARBLE);
  flag(F, m, 3, 14, 'gr', 5);
  for (const s of [-1, 1]) {
    const u = (v) => (s < 0 ? -v : L + v), span = (a, z) => [Math.min(u(a), u(z)), Math.max(u(a), u(z))], [w0, w1] = span(0, 24.3), [p0, p1] = span(24.3, 37.4);
    // the wing: blind below, then one white band of windows under the eaves
    const w = F.quad(w0, w1, -14, -0.7);
    S.prism(F.quad(w0, w1, -41, -13), 0, 6.4, wall, { roof: TILES });
    F.box(w0, w1, -14, -0.58, 0, 0.9, MARBLE), S.prism(w, 0.9, eave, wall), F.box(w0, w1, -1, -0.55, 3.3, 3.6, WHITE), F.box(w0, w1, -1, -0.6, 3.6, 5.9, WHITE, { pat: [OFFICE, 1.52, 2.3], from: 3.6, lit: 0.35 }), F.box(w0, w1, -14.4, -0.2, eave - 0.55, eave, WHITE);
    S.prism(F.quad(w0, w1, -14.8, 0.1), eave, eave + 2.1, TILES, { shape: 1, rh: 2, dir: out90 });
    // the hall at its end
    const q = F.quad(p0, p1, -41.4, 0), c = (p0 + p1) / 2, high = 10.1;
    S.prism(grow(q, 0.12), 0, 0.9, MARBLE), S.prism(q, 0.9, high, wall), S.prism(grow(q, 0.3), high - 0.6, high, WHITE);
    for (const [a, z] of [[p0 + 0.1, p0 + 1.3], [p1 - 1.3, p1 - 0.1]]) F.box(a, z, -0.4, 0.14, 0.9, high - 0.6, wall);
    S.prism(F.quad(p0 - 0.6, p1 + 0.6, -42, 0.3), high, high + 2.4, TILES, { shape: 1, rh: 2.2, dir: across(F) }), F.pediment(p0 - 0.6, p1 + 0.6, -0.4, 0.55, high, 2.5, WHITE, wall);
    F.box(c - 3.1, c + 3.1, -0.1, 0.1, 3, 3.3, WHITE), F.box(c - 2.9, c + 2.9, -0.1, 0.08, 3.3, 7.3, WHITE), F.box(c - 3.2, c + 3.2, -0.1, 0.22, 7.3, 7.65, WHITE);
    for (const k of [-1, 0, 1]) light(F, c + k * 1.85, 1.25, 3.5, 7, { v: 0.08, frame: null, glass: 0x39434a, flat: true, bars: [0.62, 1.2] });
    const E = S.around(q).find((f) => f.L > 30 && (f.n[0] * F.d[0] + f.n[1] * F.d[1]) * s > 0.9);
    for (let k = 0; k < 9; k++) light(E, E.L * ((k + 0.5) / 9), 1.3, 3.2, 6.6, { frame: WHITE, glass: 0x39434a, flat: true, rim: 0.25, bars: [0.65, 1.2] });
  }
}

// ---------------------------------------------------------------- Syngrou
/** EMST, the national museum of contemporary art, in what was left of the FIX brewery of Takis Zenetos, 1957-61: long white bands towards Syngrou, a wall of stone towards Kallirrois. */
function emst(S, [b]) {
  const R = b.rings[0], c = mid(R), top = 20.5, F = S.face(R[1], R[2], c), K = S.face(R[3], R[0], c), E = S.face(R[0], R[1], c), W = S.face(R[2], R[3], c), pale = 0xd8d6d0, dark = 0x5a5e63, stone = 0xb5a28d;
  S.prism(grow(R, -0.4), 0, 4.8, 0x23292e, { pat: [GLASS, 1.7, 2.4], from: 0, lit: 0.8 });
  S.prism(R, 4.6, top, pale, { roof: 0x9a9a96, flood: 0.3 }), S.prism(F.quad(F.L * 0.2, F.L * 0.9, -26, -9), top, top + 3, 0x8d9092, { pat: [LOUVRE, 4, 0.5] });
  for (const [y, h, a, z] of [[7.6, 1.5, 0.3, 0.97], [12, 1.7, 0.02, 0.97], [16.6, 1.9, 0.02, 0.97]]) F.box(F.L * a, F.L * z, -0.2, 0.05, y, y + h, 0x2b3439, { pat: [GLASS, 1.25, h], from: y, lit: 0.5 }), F.box(F.L * a, F.L * z, -0.1, 0.28, y - 0.18, y, 0xe6e4de);
  // the south end is a blind white wall with one slit, the north end dark metal with the stairs behind glass
  W.box(W.L * 0.4, W.L * 0.5, -0.2, 0.16, 4.6, top + 2.5, 0x2b3439, { pat: [GLASS, 1.6, 2.2], from: 4.6, lit: 0.7 }), E.box(E.L * 0.42, E.L * 0.5, -0.2, 0.06, 0.4, top - 0.4, 0x2b3439, { pat: [GLASS, 1.3, 2.2], from: 0, lit: 0.6 }), E.box(0, E.L * 0.4, -0.1, 0.2, 4.6, top + 0.3, 0xe2e0da), W.box(0, W.L, -0.1, 0.1, 4.6, top, dark, { pat: [SLABS, 2.4, 2.2] });
  // stones that stick out as the river bed's do, a red door, and the letters
  K.box(-0.1, K.L + 0.1, -0.2, 0.45, 5.6, top + 0.6, stone, { pat: [SLABS, 1.5, 0.75], from: 5.6, roof: 0x9a9a96, flood: 0.5 });
  for (let k = 0; k < 130; k++) { const h = (q) => G.rnd(k, q, 77), u = Math.floor(h(1) * ((K.L - 2) / 1.5)) * 1.5, y = 5.6 + Math.floor(h(2) * 19) * 0.75; K.box(u, u + (h(3) < 0.4 ? 3 : 1.5), 0.4, 0.52 + 0.13 * h(4), y, y + 0.75, h(5) < 0.5 ? 0xc0ae99 : 0xa69380, { flood: 0.5 }); }
  K.box(0, K.L, -0.2, 0.12, 0, 5.6, 0x8b9094, { pat: [SLOTS, 0.45, 5.6], lit: 0 });
  const m = K.L * 0.3;
  K.box(m - 6.5, m + 6.5, -0.2, 0.9, 3.6, 4.5, 0xa3201f, { flood: 0.8 }), K.fins(m - 6.2, m + 6.2, 1, 0.6, -0.2, 0.9, 0, 3.6, 0xa3201f, { flood: 0.8 }), K.box(m - 5.8, m + 5.8, 0.1, 0.2, 0.1, 3.6, 0x23292e, { pat: [GLASS, 1.45, 3.5], lit: 1 });
  K.box(K.L * 0.6, K.L * 0.75, 0.3, 0.56, 7.4, 9.6, 0x23292e, { pat: [GLASS, 1.8, 2.2], lit: 0.8 });
  for (const [k, l] of [...'ΕΜΣΤ'].entries()) K.sign(l, m - 4.8 + k * 3.2, 0.9, 5.15, 1.1, 0xf4f2ec, { glow: 0.9 });
  F.sign('ΕΜΣΤ', F.L * 0.12, 0.1, 9, 2.2, 0x3a3d40, { glow: 0.4 });
}
/** Stegi, the cultural centre of the Onassis Foundation, 2010: a box wrapped in stripes of white Thassos marble that lets its light out at night, standing on glass. Seven storeys. */
function stegi(S, [b]) {
  const R = b.rings[0], low = 5.2, top = 27, white = 0xf1f0ec;
  S.prism(grow(R, -1.2), 0, low, 0x27323a, { pat: [GLASS, 1.6, 2.6], from: 0, lit: 1 });
  S.prism(grow(R, -0.5), low - 0.3, top - 0.2, 0x3b3f42, { pat: [GLASS, 1.6, 3.6], from: low, lit: 0.9, roof: 0x9a9a96 });
  for (const E of S.faces(R)) {
    for (let y = low; y < top; y += 0.68) E.box(-0.05, E.L + 0.05, -0.18, 0, y, y + 0.36, white, { flood: 0.42 });
    E.fins(0.4, E.L - 0.4, Math.round(E.L / 8), 0.16, -0.5, -0.12, low, top, 0xc9c9c5);
    // a tube of light round the top
    E.box(0, E.L, -0.15, -0.05, top + 1.25, top + 1.37, 0xdfe3e6, { flood: 1 }), E.fins(0.1, E.L - 0.1, Math.round(E.L / 7), 0.08, -0.14, -0.06, top, top + 1.3, 0x55585c);
  }
  // what is on this month
  const F = S.face(R[0], R[1], mid(R)), u = F.L * 0.72; // the end towards Syngrou
  F.box(u - 4.6, u + 4.6, 0, 0.1, low + 2.5, top - 1, 0xc4196f, { flood: 1 });
  F.sign('ΣΤΕΓΗ', u, 0.12, top - 5, 2.1, 0xffffff, { glow: 1 }), F.sign('ΙΔΡΥΜΑΤΟΣ', u, 0.12, top - 8, 1.25, 0xffffff, { glow: 1 }), F.sign('ΩΝΑΣΗ', u, 0.12, top - 10.4, 1.25, 0xffffff, { glow: 1 });
}
/** Ethniki Asfalistiki, Mario Botta with others, 2006: a long building bent like a bow, in stripes of stone and glass, and a lower one of white stone beside it. */
function insurance(S, [b]) {
  const R = b.rings[0], low = 4.4, H = 3.55, N = 7, top = low + N * H, stone = 0xb9ab95;
  S.prism(grow(R, -0.45), 0, top - 0.3, 0x2a343c, { pat: [GLASS, 1.5, H], from: low - H, lit: 0.45, roof: 0x9a9a96 });
  for (let f = 0; f <= N; f++) { const y = low + f * H; S.prism(R, y - 0.5, y + (f === N ? 0.9 : 1.35), stone, { pat: [SLABS, 1.5, 0.62], from: y - 0.5, flood: 0.3, roof: 0x9a9a96 }), S.prism(grow(R, 0.18), y - 0.62, y - 0.46, 0x6c665b); }
  for (const E of S.around(R)) if (E.L > 9) E.fins(0.8, E.L - 0.8, Math.round(E.L / 7), 0.7, -0.5, -0.02, 0, low, stone);
  const F = S.face(R[0], R[1], mid(R)); // towards Syngrou
  F.box(F.L / 2 - 9, F.L / 2 + 9, -0.1, 0.12, top - 0.55, top + 0.85, stone), F.sign('ΕΘΝΙΚΗ ΑΣΦΑΛΙΣΤΙΚΗ', F.L / 2, 0.14, top + 0.15, 0.95, 0x2b3f6b, { glow: 0.8 });
}
/** The Intercontinental, 1982: a grid of precast concrete that climbs back in steps at its ends. */
function intercontinental(S, own) {
  const low = 5.4, H = 3.05, N = 8, wall = 0xcfbfa9;
  own.forEach((b, i) => {
    const R = b.rings[0];
    S.prism(grow(R, -0.8), 0, low, 0x2a2723, { pat: [GLASS, 1.9, 2.6], from: 0, lit: 0.95 }), S.prism(grow(R, 0.5), low - 0.8, low, 0xe0d5c4, { flood: 0.5 });
    for (const [k, d] of [[0, 0], [N - 2, -2.4], [N - 1, -4.8]]) { const r = d ? grow(R, d) : R, y = low + k * H, t = k ? y + H : low + (N - 2) * H; S.prism(r, y, t, wall, { pat: [OFFICE, 3.5, H], from: y, lit: 0.45, roof: 0xb4aca0 }), S.prism(grow(r, 0.14), t - 0.15, t + 0.75, 0xddd0bd, { roof: 0xb4aca0 }); }
    for (const E of S.around(R)) if (E.L > 5) { const n = Math.max(1, Math.round(E.L / 3.5)); E.fins(0, E.L, n, 0.5, -0.1, 0.4, low, low + (N - 2) * H, 0xddd0bd); for (let f = 1; f < N - 1; f++) E.box(0, E.L, -0.1, 0.32, low + f * H - 0.35, low + f * H + 0.3, 0xddd0bd); }
    if (i) return;
    const F = S.around(R).sort((a, z) => z.L - a.L)[0]; F.sign('INTERCONTINENTAL', F.L / 2, 0.45, low + (N - 2) * H + 0.3, 1.3, 0x4a3a2c, { glow: 0.8 });
  });
}

// ---------------------------------------------------------------- on its hill
/** The monument of Philopappos, 114-116 AD, 9.8 by 9.3 m: two thirds of the front are left standing, with the frieze below and the niches of the seated prince and his grandfather. */
function philopappos(S, [b]) {
  const R = b.rings[0], c = mid(R), E = S.face(R[0], R[1], c), m = E.L / 2, F = S.face(E.at(m - 4.9, -3), E.at(m + 4.9, -3), c), w = 0xdfc9a0, pale = 0xe8d6b2, old = 0xc9b083, L = F.L, o = { flood: 0.9 };
  S.flood = 0.85;
  S.prism(F.quad(-0.4, L + 0.4, -9.3, 0.3), 0, 0.7, old, { pat: [SLABS, 1.5, 0.7] }), S.prism(F.quad(0, L, -9.3, 0), 0.7, 3.1, 0xc8bda4, { pat: [SLABS, 1.4, 0.8] });
  S.prism(F.quad(0, L, -1.8, -0.25), 3.1, 6.3, w), F.box(0, L, -1.9, 0.08, 3.1, 3.5, pale, o);
  // figures of the frieze: the consul on his chariot, and those who walk before him
  for (let k = 0; k < 15; k++) { const u = 0.9 + k * 0.56, h = 1.75 + 0.25 * G.rnd(k, 5, 1), wide = k > 1 && k < 7 ? 0.5 : 0.34; F.box(u - wide / 2, u + wide / 2, -0.3, -0.02 + 0.06 * G.rnd(k, 6, 1), 3.55, 3.55 + h, G.rnd(k, 7, 1) < 0.5 ? pale : 0xd5bd92, o), F.box(u - 0.12, u + 0.12, -0.3, 0, 3.6 + h, 3.9 + h, pale, o); }
  for (const u of [0.35, L - 0.35]) F.box(u - 0.35, u + 0.35, -1.8, 0.05, 3.1, 6.1, pale, o);
  F.box(-0.2, L + 0.2, -1.9, 0.25, 6.1, 6.55, pale, o);
  // above it: from the right, nothing any more; the round niche of Philopappos; the square one of Antiochos
  const y = 6.55, a = 2.7;
  F.box(a - 0.1, L - 0.2, -1.8, -1, y, 11, w, o), F.box(a, a + 0.75, -1.2, 0.05, y, 11.4, pale, o), F.box(a + 3.5, a + 4.2, -1.2, 0.05, y, 12, pale, o), F.box(L - 0.75, L - 0.15, -1.2, 0, y, 10.2, pale, o);
  archway(F, a + 2.1, 1.25, -1.1, -0.15, y + 2.1, 11.2, w, { n: 10, ring: 0.3, o }), F.box(a + 0.75, a + 0.85, -1.1, -0.15, y, y + 2.2, w, o), F.box(a + 3.35, a + 3.5, -1.1, -0.15, y, y + 2.2, w, o);
  F.box(a + 4.2, L - 0.7, -1.1, -0.15, y + 2.5, 10.8, w, o);
  for (const [u, s] of [[a + 2.1, 1], [a + 5.2, 0.85]]) F.box(u - 0.6 * s, u + 0.6 * s, -1, -0.25, y, y + 0.7 * s, pale, o), F.box(u - 0.42 * s, u + 0.42 * s, -1, -0.6, y + 0.6 * s, y + 1.75 * s, pale, o);
  F.box(a + 0.6, a + 4.6, -1.7, -0.3, 11.1, 11.7, pale, o), F.box(a + 1.8, a + 4.3, -1.6, -0.5, 11.7, 12.3, w, o), F.box(a + 2.9, a + 4.2, -1.5, -0.6, 12.3, 12.8, old, o);
  for (const E2 of S.around(R)) rail(E2, 0.1, 2, -0.2, 0.7);
}

// ---------------------------------------------------------------- churches everybody drives past
/** Saint Constantine by Omonoia, Lysandros Kaftantzoglou 1871-1905: grey marble below, cream above, two short towers and a green dome. */
function constantine(S, [b]) {
  const R = b.rings[0], c = mid(R), F = S.face(R[15], R[4], c), m = 16.2, grey = 0xcfd1d0, pale = 0xf0e8cd, A = 9.2, B = 16.2;
  S.flood = 0.5;
  S.prism(grow(R, 0.25), 0, 1.4, 0xbfc1c0), S.prism(R, 1.4, A, grey, { pat: [SLABS, 1.9, 0.78] }), S.prism(grow(R, 0.35), A - 0.3, A + 0.3, WHITE);
  S.prism(grow(R, -0.12), A, B, pale, { roof: 0xc9c4b8 }), S.prism(grow(R, 0.12), B - 1.3, B - 0.4, WHITE), S.prism(grow(R, 0.7), B - 0.4, B, WHITE, { roof: 0xc9c4b8 });
  for (const E of S.around(R)) if (E.L > 5) for (const u of E.L > 12 ? range(3, E.L - 3, Math.round(E.L / 5)) : [E.L / 2]) light(E, u, 1.1, A + 1.6, A + 4.2, { v: -0.1, frame: WHITE, flat: true, rim: 0.28 }), light(E, u, 1.1, 3.6, 6, { frame: WHITE, flat: true, rim: 0.2 });
  for (const E of S.around(R)) if (E.L > 5) for (const u of [0.55, E.L - 0.55]) E.box(u - 0.55, u + 0.55, -0.3, 0.08, A + 0.3, B - 1.2, WHITE);
  // the towers
  for (const a of [0.1, 23.6]) {
    const t = F.quad(a, a + 8.7, -8.7, -0.1), tc = mid(t), top = B + 2.4, bell = facing(tc, 2.5, 8, F);
    S.prism(t, B - 0.1, top, pale), S.prism(grow(t, 0.55), top - 0.35, top, WHITE);
    S.prism(grow(bell, 0.4), top, top + 0.9, WHITE), S.prism(bell, top + 0.9, top + 4.4, 0xe9e6da, { pat: [ARCHES, 1.9, 3.5], from: top + 0.9 }), S.prism(grow(bell, 0.4), top + 4.3, top + 4.7, WHITE), S.prism(circle(...tc, 2.4, 20), top + 4.7, top + 6.3, 0xd3d6d2, { shape: 5, rh: 1.55 });
  }
  // the cross of the roofs and the dome
  const q = F.quad(m - 6.6, m + 6.6, -33, -5), r = F.quad(-0.6, m * 2 + 5, -25.5, -12.5);
  S.prism(q, B - 0.1, B + 3.6, pale, { shape: 1, rh: 2, dir: across(F), roof: 0xb9b4a6 }), S.prism(r, B - 0.1, B + 3.6, pale, { shape: 1, rh: 2, dir: across(F, 90), roof: 0xb9b4a6 });
  dome(S, facing(F.at(m, -19), 6.3, 8, F), B + 2, 3.9, 4.6, { wall: 0xe4e1d2, tiles: COPPER, side: 2.5, cross: 1.6 });
  // columns between the towers
  const y = 2.4, out = -1.2;
  S.block(F.quad(m - 7.3, m + 7.3, -5.9, 0.6)); // the map has a yard here, open to the street
  F.box(m - 7.2, m + 7.2, -6, out + 0.7, 0, y, 0xdedfdc), F.steps(m - 5, m + 5, out + 0.7, 6, 0xe6e6e2, y / 6, 0.32), F.columns(range(m - 4.9, m + 4.9, 4), out - 0.2, 0.5, y, A - 0.6, MARBLE), F.box(m - 6, m + 6, -5.8, out + 0.5, A - 0.6, A + 0.6, WHITE), F.pediment(m - 6.3, m + 6.3, -5.8, out + 0.8, A + 0.6, 2.7, WHITE, 0xd6d9d8);
  const D = S.face(R[1], R[2], c);
  light(D, D.L / 2, 2.4, y, 6.8, { frame: WHITE, door: true, glass: 0x4a3626, flat: true, rim: 0.4 }), D.box(D.L / 2 - 6, D.L / 2 + 6, -0.1, 0.1, B - 5.2, B - 1.6, WHITE), D.box(D.L / 2 - 5.4, D.L / 2 + 5.4, 0, 0.16, B - 4.9, B - 2, 0x2b2e30, { pat: [GLASS, 1.35, 2.9], lit: 0.4 });
  // the apse at the back, under half a dome of copper
  const e = mid([R[9], R[10]]), ring = circle(e[0] + F.n[0] * 5.4, e[1] + F.n[1] * 5.4, 6, 20);
  S.prism(ring, 0, A, grey, { pat: [SLABS, 1.9, 0.78] }), S.prism(grow(ring, 0.35), A - 0.2, A + 0.3, WHITE), S.prism(ring, A + 0.2, A + 3.6, COPPER, { shape: 5, rh: 3.3 });
}
/** Saint Panteleimon of Acharnon, the largest church in town, Georgios Nomikos 1910-30: rose walls, tiled gables, and a dome as wide as a street. That both bell towers are alike is a guess. */
function panteleimon(S, [b]) {
  const R = b.rings[0], c = mid(R), F = S.face(R[15], R[16], c), m = F.L / 2, wall = 0xcdb4a2, band = 0xe9dccb, tile = 0x7c6053, A = 9.4, v = -26.3, o = { pat: [SLABS, 40, 1.3] };
  S.flood = 0.45;
  S.prism(grow(R, 0.15), 0, 1.5, 0xc4b7a6), S.prism(R, 0, A, wall, o), S.prism(grow(R, 0.25), A - 0.5, A, band), S.prism(grow(R, 0.3), A, A + 0.3, tile);
  for (const E of S.around(R)) if (E.L > 3.4 && E.L < 17) for (const u of E.L > 12 ? [E.L * 0.25, E.L * 0.5, E.L * 0.75] : E.L > 7 ? [E.L * 0.3, E.L * 0.7] : [E.L / 2]) light(E, u, 1.2, 3.4, 7.4, { frame: band, rim: 0.3 });
  // the corners between the arms of the cross
  for (const s of [-1, 1]) for (const [a, d] of [[v + 9, -8.5], [-46, v - 9]]) { const q = F.quad(m + (s < 0 ? -17 : 8.2), m + (s < 0 ? -8.2 : 17), a, d); S.prism(q, A - 0.1, 12.6, wall, { ...o, roof: tile }), S.prism(grow(q, 0.35), 12.5, 14.4, tile, { shape: 2, rh: 1.8 }); for (const E of S.faces(q)) light(E, E.L / 2, 1, 10, 11.8, { frame: band }); }
  const nave = F.quad(m - 8.4, m + 8.4, -51, -0.05), arm = F.quad(m - 20.6, m + 20.6, v - 8.4, v + 8.4);
  roofed(S, nave, A - 0.1, 15.4, 3.6, wall, tile, across(F), o), roofed(S, arm, A - 0.1, 15.4, 3.6, wall, tile, across(F, 90), o);
  const core = F.quad(m - 9.6, m + 9.6, v - 9.6, v + 9.6);
  S.prism(core, 15, 18.6, wall, o), S.prism(grow(core, 0.4), 18.5, 19.6, tile, { shape: 6, rh: 1 });
  dome(S, circle(...F.at(m, v), 9.5, 32), 18.4, 5.2, 4.9, { wall: 0xd9c4b2, trim: band, tiles: 0x9fb0a2, side: 1.86, cross: 2.2, round: 40 });
  // big round windows high in the gables; three doors in front
  for (const E of [F, S.face(F.at(m - 20.6, v + 8.4), F.at(m - 20.6, v - 8.4), c), S.face(F.at(m + 20.6, v - 8.4), F.at(m + 20.6, v + 8.4), c)]) light(E, E.L / 2, 6.4, A + 1, 15.6, { v: 0.02, frame: band, rim: 0.5, bars: [1.6, 1.4], lit: 0.5 });
  for (const [u, w, h] of [[m, 2.6, 5], [m - 5, 1.8, 4], [m + 5, 1.8, 4]]) light(F, u, w, 0.6, h, { v: 0.1, frame: band, door: true, glass: 0x4a3024, rim: 0.45 });
  F.steps(m - 7.4, m + 7.4, 0, 4, 0xd9d3c6, 0.15, 0.3);
  // a bell tower at each corner of the front
  for (const a of [-11.4, F.L + 4.2]) {
    const t = F.quad(a + 1, a + 6.2, -6.2, -1), tc = mid(t);
    S.prism(t, A - 0.1, 16.6, wall, o), S.prism(grow(t, 0.3), 16.4, 16.9, band);
    for (const E of S.faces(t)) light(E, E.L / 2, 0.8, 11.4, 14.4, { frame: band }), E.fins(0.45, E.L - 0.45, 2, 0.8, -0.8, 0, 16.9, 20.4, wall), [0, 1].forEach((k) => archway(E, 0.45 + (E.L - 0.9) * (k * 0.5 + 0.25), (E.L - 0.9) / 4 - 0.4, -0.7, 0, 19.2, 20.4, wall, { n: 6, ring: 0.2 }));
    S.prism(grow(t, 0.4), 20.4, 20.8, band), S.prism(circle(...tc, 2.7, 16), 20.8, 23.2, tile, { shape: 5, rh: 2.3 }), S.prism(circle(...tc, 0.07, 4), 23.1, 24.6, 0xd8c68a);
  }
  const apse = (r) => circle(...F.at(m, -47.2), r, 20);
  for (const [y, h] of [[3.6, 4.6], [9.8, 3.2]]) S.prism(apse(5.72), y - 0.2, y + h + 0.2, wall, { pat: [ARCHED, 1.8, h], from: y, lit: 0.3 }), S.prism(apse(5.85), y - 0.45, y - 0.2, band), S.prism(apse(5.85), y + h + 0.2, y + h + 0.45, band);
  S.prism(apse(5.6), 0, 13.4, wall, o), S.prism(apse(5.9), 13.3, 16.6, tile, { shape: 5, rh: 3.1 });
}

// ---------------------------------------------------------------- what is left of antiquity
// The map knows these as outlines only, and blocks of flats grew on them.
const OLD = 0xcfbb98;
/** Bare walls on their outlines, as high as they may still stand: a guess everywhere. */
function remains(...high) {
  return (S, own) => own.forEach((b, i) => { S.settle(b.rings[0], 0.7), S.prism(b.rings[0], 0, high[i] ?? 0.8, [OLD, 0xc4b08e, 0xd6c6a6][i % 3], { pat: [ROUGH, 1.2, 0.6], holes: b.rings.slice(1), flood: 0.5 }); });
}
/** Hadrian's Library, 132 AD: the west wall with its seven columns of green marble from Karystos, four of the porch in front, and low walls behind. How high wall and porch still stand is read off photographs. */
function library(S, own) {
  const [front] = own, wall = 0xd6c4a4, green = 0xb9b59c, pale = 0xe6dcc6, o = { flood: 0.8 };
  const store = own.pop(); // where the finds are kept
  S.settle(store.rings[0], 0.6), S.prism(store.rings[0], 0, 3.4, 0xddd3bd), S.prism(grow(store.rings[0], 0.4), 3.35, 4.6, 0x9a6a50, { shape: 2, rh: 1.1 });
  remains(1.1, 1.3, 1.1, 5.6, 2.4, 1.8, 1.4, 3, 3.6, 1.7, 0.7)(S, own);
  S.settle(front.rings[0], 0.4);
  const F = S.face([-767.9, -39.9], [-776.9, -4.5], [-740, -20]);
  F.box(0, 35.6, -1, 0, 0, 8.5, wall, { pat: [SLABS, 1.7, 0.62], flood: 0.7 }), F.box(-0.2, 30.4, -1.1, 0.3, 8.5, 8.9, pale, o), F.box(31.2, 32.3, 0, 4.4, 0, 7.6, wall, { pat: [SLABS, 1.7, 0.62], flood: 0.7 });
  for (let k = 0; k < 7; k++) {
    const u = 3.6 + 4.12 * k, c = F.at(u, 1.5);
    F.box(u - 0.72, u + 0.72, 0, 2.25, 0, 1.15, pale, o), S.prism(circle(...c, 0.56, 12), 1.15, 1.5, pale, o), S.prism(circle(...c, 0.44, 12), 1.5, 6.9, green, o);
    corinthian(S, F, u, 1.5, 6.9, 0.44, pale), F.box(u - 0.6, u + 0.6, -0.2, 2.1, 7.85, 8.5, pale, o), F.box(u - 0.9, u + 0.9, -0.2, 2.45, 8.5, 8.9, pale, o);
  }
  // the porch: one column whole, one mended with new marble, one stump
  F.box(33.4, 47, 0.1, 7.6, 0, 1, pale, { pat: [SLABS, 1.5, 0.5] });
  for (let k = 0; k < 3; k++) F.box(33.4, 47, 7.6, 8.9 - k * 0.42, 0, 0.25 + k * 0.25, pale);
  S.block(F.quad(33.4, 47, 0.1, 8.6)), S.block(F.quad(2.6, 29.2, 0, 2.3));
  for (const [u, high, cap, col] of [[34, 7.8, 1, wall], [37.5, 6.6, 0, 0xf0eee6], [41.6, 7.8, 1, wall], [45.2, 2.6, 0, 0xf0eee6]]) {
    const c = F.at(u, 6.4);
    F.box(u - 0.8, u + 0.8, 5.6, 7.2, 1, 1.25, pale, o), S.prism(circle(...c, 0.66, 14), 1.25, 1.6, pale, o), S.prism(circle(...c, 0.54, 14), 1.6, Math.min(3, high), 0xeeebe2, o);
    if (high > 3) S.prism(circle(...c, 0.5, 14), 3, high, col, o);
    if (cap) corinthian(S, F, u, 6.4, high, 0.5, wall);
  }
}
/** The leaves of a Corinthian capital, from afar: two baskets and a slab. */
function corinthian(S, F, u, v, y, r, col) {
  const c = F.at(u, v), o = { flood: 0.8 };
  S.prism(circle(...c, r * 1.15, 10), y, y + r * 0.9, col, o), S.prism(circle(...c, r * 1.4, 8), y + r * 0.8, y + r * 1.7, col, o), F.box(u - r * 1.5, u + r * 1.5, v - r * 1.5, v + r * 1.5, y + r * 1.7, y + r * 2.15, col, o);
}
/** The gate of Athena Archegetis, 11 BC: four Doric columns with a gable; the way in, in the middle, is wider. */
function archegetis(S, [b, c]) {
  remains(0.7, 1.2)(S, [b, c]);
  S.settle(b.rings[0], 0.5);
  const F = S.face([-816.3, 112.5], [-813.6, 102], [-809, 108]), L = F.L, w = 0xddd2bd, o = { flood: 0.9 };
  F.box(-0.3, L + 0.3, -2.6, 0.3, 0, 0.45, w), F.box(0, L, -2.3, 0, 0.45, 0.75, w), S.block(F.quad(-0.3, L + 0.3, -2.6, 0.3));
  for (const u of [0.85, 3.65, L - 3.65, L - 0.85]) { const q = F.at(u, -0.95); S.prism(circle(...q, 0.62, 16), 0.75, 3.8, w, o), S.prism(circle(...q, 0.56, 16), 3.8, 7.4, w, o), S.prism(circle(...q, 0.76, 16), 7.4, 7.75, w, o), F.box(u - 0.82, u + 0.82, -1.77, -0.13, 7.75, 8.1, w, o); }
  F.box(0.1, L - 0.1, -1.7, -0.2, 8.1, 9, 0xe4dac8, o), F.box(0.75, L - 0.75, -1.7, -0.22, 9, 10.1, w, o), F.fins(1.1, L - 1.1, 12, 0.42, -0.24, -0.12, 9.1, 10.05, 0xc4b69c, o), F.box(0.4, L - 0.4, -2, 0.25, 10.1, 10.45, 0xe4dac8, o);
  F.pediment(0.6, L - 0.6, -1.9, 0.1, 10.45, 1.75, 0xe4dac8, 0xc9bda6);
}
/** The Fethiye mosque in the Roman Agora, 1670: a dome with halves of domes leaning on it, and a porch of five arches. The smaller domes are a guess. */
function fethiye(S, [b]) {
  const [A, B, C, D] = b.rings[0], c = mid(b.rings[0]), F = S.face(A, B, c), wall = 0xdccbab, stone = 0xcbb897, tile = 0x85705f, deep = 3.6, top = 6.3, hall = F.quad(0, F.L, -18.4, -deep), h = mid(hall);
  S.settle([A, B, C, D], 0.6), (S.flood = 0.5);
  S.prism(grow(hall, 0.1), 0, 0.9, stone, { pat: [ROUGH, 0.9, 0.45] }), S.prism(hall, 0.9, top, wall), S.prism(grow(hall, 0.3), top - 0.15, top + 0.1, stone), S.prism(grow(hall, 0.4), top + 0.1, top + 0.9, tile, { shape: 2, rh: 0.75 });
  for (const E of S.faces(hall)) if (E.n[0] * F.n[0] + E.n[1] * F.n[1] < 0.9) for (let k = 0; k < 4; k++) { const u = E.L * (0.16 + 0.227 * k); light(E, u, 1.1, 1.5, 3.3, { frame: stone, flat: true }), light(E, u, 0.8, 4.1, 5.3, { frame: stone }); }
  for (const [x, z] of [[F.n[0], F.n[1]], [-F.n[0], -F.n[1]], [F.d[0], F.d[1]], [-F.d[0], -F.d[1]]]) S.prism(circle(h[0] + x * 3.9, h[1] + z * 3.9, 3.1, 16), top + 0.3, top + 1.1, wall), S.prism(circle(h[0] + x * 3.9, h[1] + z * 3.9, 3.25, 16), top + 1.05, top + 3, tile, { shape: 5, rh: 1.85 });
  for (const p of [-1, 1]) for (const q of [-1, 1]) S.prism(circle(h[0] + F.n[0] * 5.2 * p + F.d[0] * 5.6 * q, h[1] + F.n[1] * 5.2 * p + F.d[1] * 5.6 * q, 1.7, 12), top + 0.2, top + 2, tile, { shape: 5, rh: 1.3 });
  dome(S, facing(h, 4.6, 8, F), top + 0.3, 2.7, 3.1, { wall, trim: stone, tiles: tile, side: 3.5, cross: 0 }), S.prism(circle(...h, 0.12, 5), top + 6, top + 7, stone);
  const w = (F.L - 0.8) / 5;
  F.box(0, F.L, -deep, 0, 0, 0.45, stone), F.columns(range(0.4, F.L - 0.4, 6), -0.4, 0.24, 0.45, 3.3, 0xe5ddcb, 8), F.fins(0.4, F.L - 0.4, 5, 0.5, -0.7, -0.05, 3.3, 5.2, wall);
  for (let k = 0; k < 5; k++) archway(F, 0.4 + w * (k + 0.5), w / 2 - 0.25, -0.65, -0.1, 3.3, 5.2, wall, { n: 8, ring: 0.3 });
  F.box(-0.2, F.L + 0.2, -deep, 0.1, 5.2, 5.4, stone), F.box(-0.3, F.L + 0.3, -deep, 0.3, 5.4, 6.4, tile, { shape: 3, rh: 0.95, dir: out(F) });
  light(S.face(hall[3], hall[2], h), F.L / 2, 1.5, 0.5, 3, { frame: MARBLE, door: true, glass: 0x5b3d2a, rim: 0.25 });
}
/** The marble seats in the theatre of Dionysos, climbing the south side of the Acropolis row by row; more of them are missing the higher one looks. */
function dionysos(S, [b]) {
  const R = b.rings[0], c = [-611, 577], w = 0xe2d8c4;
  for (let k = 0; k < 13; k++) {
    const r = 11 + k * 1.95, n = Math.max(6, Math.round(r / 2.2));
    for (let i = 0; i < n; i++) {
      const [a, z] = [i, i + 0.93].map((q) => Math.PI * (0.98 + (1.04 * q) / n)), p = (t, q) => [c[0] + Math.cos(t) * q, c[1] + Math.sin(t) * q], m = p((a + z) / 2, r + 0.5);
      if (![m, p(a, r), p(z, r)].every((q) => within(q, R)) || G.rnd(k, i, 9) < k * 0.055 - 0.1) continue;
      S.settle([m], 0), S.prism([p(a, r), p(z, r), p(z, r + 0.95), p(a, r + 0.95)], 0, 0.5, G.rnd(k, i, 8) < 0.3 ? 0xcfc2a8 : w, { flood: 0.7 });
    }
  }
}

// ---------------------------------------------------------------- Vasilissis Sofias, Rigillis, Lycabettus
/** The Byzantine Museum: a gatehouse towards the avenue, two wings, and the villa Ilissia of the Duchess of Plaisance at the end of the court, Stamatis Kleanthis 1840-48. The sides of the villa and the wings of the court are a guess. */
function byzantine(S, [gate, villa]) {
  const R = gate.rings[0], F = S.face(R[2], R[3], mid(R)), m = F.L / 2, cream = 0xf3ead0, tile = 0x9a6a50, eave = 0x6b5240, top = 8.7, grey = 0xd9d6cc, slab = { pat: [SLABS, 1.1, 0.5] };
  S.settle([R[0], R[2], R[3], R[5]], 0.6), (S.flood = 0.6);
  S.prism(R, 0, top, cream), S.prism(grow(R, 0.06), 0, 0.5, 0xd8cfb4), S.prism(grow(R, 0.95), top - 0.05, top + 0.12, eave), S.prism(grow(R, 1), top + 0.12, top + 1.7, tile, { shape: 6, rh: 1.45 });
  light(F, m, 3.3, 0, 4.4, { frame: null, glass: 0x33302a, door: true }), F.fins(m - 1.95, m + 1.95, 1, 0.55, -0.1, 0.16, 0, 2.7, 0xf1ede2), hoop(F, m, 1.68, 0.55, -0.1, 0.16, 2.75, 0xf1ede2);
  F.box(m - 1.5, m + 1.5, 0.05, 0.14, 0.1, 1.3, 0x4a4a46, { pat: [SLOTS, 0.3, 1.2] });
  for (const k of [-1, 0, 1]) light(F, m + k * 0.92, 0.66, 5.3, 7.35, { frame: 0xf1ede2, rim: 0.14, lit: 0.6 });
  F.box(m - 1.6, m + 1.6, -0.05, 0.2, 5.02, 5.2, 0xf1ede2), F.sign('ΒΥΖΑΝΤΙΝΟΝ ΜΟΥΣΕΙΟΝ', m, 0.03, 8, 0.3, 0x4a4438);
  for (const [a, b] of [[0, 1], [1, 2], [3, 4], [4, 5]]) { const E = S.face(R[a], R[b], mid(R)); for (const u of E.L > 6 ? [E.L * 0.25, E.L * 0.75] : [E.L / 2]) for (const y of [1.6, 5.4]) light(E, u, 0.34, y, y + 1.6, { frame: null, flat: true }); }
  for (const [a, b] of [[5, 6], [6, 7], [7, 0]]) { const E = S.face(R[a], R[b], mid(R)); for (const u of range(2, E.L - 2, Math.max(2, Math.round(E.L / 4.5)))) light(E, u, 1.1, 5.3, 7.2, { frame: 0xf1ede2 }); }
  // wings of the court
  for (const q of [[[827.4, 58.4], [853.6, 53], [859.4, 81], [833.6, 86.4]], [[883.4, 46.9], [909.6, 41.4], [914.4, 69.8], [888, 75.4]]]) { S.settle(q, 0.5), S.prism(q, 0, 5.6, cream), S.prism(grow(q, 0.7), 5.55, 5.7, eave), S.prism(grow(q, 0.75), 5.7, 8.4, tile, { shape: 2, rh: 2.55 }); for (const E of S.faces(q)) for (const u of range(3, E.L - 3, 6)) light(E, u, 0.9, 2, 4, { frame: null }); }
  // the villa: grey marble, two storeys of arches between two towers
  const V = [[859.2, 76.3], [866, 74.9], [866.2, 76.1], [880.6, 73.1], [880.4, 72.1], [886.2, 70.8], [889.8, 91.5], [864.7, 96.7]], N = S.face(V[2], V[3], mid(V)), high = 10.6, n = 7, w = N.L / n;
  S.settle(V, 0.6), S.prism(V, 0, high, grey, slab), S.prism(grow(V, 0.9), high - 0.05, high + 0.12, eave), S.prism(grow(V, 0.95), high + 0.12, high + 2.8, tile, { shape: 2, rh: 2.5 });
  for (const [y, z] of [[0.6, 5], [5.6, 9.7]]) for (let k = 0; k < n; k++) light(N, w * (k + 0.5), w * 0.68, y, z, { frame: 0xe8e5dc, rim: 0.22, glass: 0x3a3630, bars: [w * 0.34, 2.4], lit: 0.4 });
  N.box(0, N.L, -0.05, 0.25, 5.15, 5.45, 0xe8e5dc);
  for (const E of S.around(V)) if (E.L > 5 && E.n[0] * N.n[0] + E.n[1] * N.n[1] < 0.9) for (const u of E.L > 12 ? range(3, E.L - 3, Math.round(E.L / 4)) : [E.L / 2]) light(E, u, 1, 1.6, 4, { frame: 0xe8e5dc, rim: 0.2 }), light(E, u, 1, 6.4, 8.6, { frame: 0xe8e5dc, rim: 0.2 });
}
/** The Conservatoire, Ioannis Despotopoulos 1959-76: a hundred and sixty metres of pale marble on square pillars. Its height is a guess. */
function conservatoire(S, [b]) {
  const R = b.rings[0], c = mid(R), low = 4.7, top = 10.2, stone = 0xe0e0da, o = { pat: [SLABS, 2.4, 1.35] };
  S.settle(R, 0.75), (S.flood = 0.4);
  S.prism(grow(R, -4.6), 0, low, 0xcfcac0, { pat: [GLASS, 1.8, 3.2], from: 0, lit: 0.5 }), S.prism(R, low - 0.9, top, stone, { ...o, from: low - 0.9, roof: 0xb9b5ab }), S.prism(grow(R, 0.05), 0, 0.3, 0xc9c5ba);
  for (const [k, E] of S.faces(R).entries()) {
    const long = E.L > 60, n = Math.round(E.L / 5.3), w = E.L / n;
    E.fins(0.5, E.L - 0.5, n, 0.75, -1, 0.02, 0.3, low - 0.9, stone);
    for (let i = k === 1 ? 0 : 1; i < n - (k === 3 ? 0 : 1); i++) E.box(w * i + 0.35, w * (i + 1) - 0.35, -0.1, 0.03, low + 1.1, top - 1.1, 0x2b3238, { pat: [GLASS, w / 2 - 0.35, 3.3], from: low + 1.1, lit: 0.35 }), E.box(w * i + 0.1, w * i + 0.22, -0.1, 0.14, low + 0.2, top, 0xd2cec3);
    const at = k === 1 ? E.L - w * 0.55 : w * 0.55; // on the blank slabs by the corner with Vasileos Georgiou
    if (!long) E.sign('ΩΔΕΙΟΝ ΑΘΗΝΩΝ', at, 0.04, low + 2.6, 0.75, 0x2a2926), E.sign('1871', at, 0.04, low + 1.5, 0.6, 0x2a2926);
  }
}
/** The theatre on Lycabettus, Takis Zenetos 1965: rows of seats on a frame of steel, hung over an old quarry. How many rows, and which are red and which yellow, is a guess. */
function lycabettus(S, [b]) {
  const c = [1077.6, -947], steps = 9, n = 13, a0 = -1.52, a1 = 2.8, p = (t, r) => [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r];
  S.settle(b.rings[0], 0.5), (S.flood = 0.35);
  S.prism(circle(...p(0.6, 1), 9.2, 20), 0, 0.5, 0xb9b1a2);
  for (let i = 0; i < n; i++) {
    const [t, u] = [i, i + 0.94].map((k) => a0 + ((a1 - a0) * k) / n);
    for (let k = 0; k < steps; k++) { const r = 11.4 + k * 2.2, y = 1 + k * 1.15; S.prism([p(t, r), p(u, r), p(u, r + 2.2), p(t, r + 2.2)], y - 0.5, y, k < 3 ? 0xd9ab35 : 0xc65a34, { flood: 0.6 }); }
    S.prism([p(t, 30.6), p(u, 30.6), p(u, 31.3), p(t, 31.3)], 0, 11.6, 0x6b4636, { pat: [LOUVRE, 2.4, 1.6] });
    S.prism([p(t, 11.2), p(u, 11.2), p(u, 11.4), p(t, 11.4)], 0, 1.6, 0x6b4636);
  }
  for (let i = 0; i <= n; i++) S.prism(circle(...p(a0 + ((a1 - a0) * i) / n, 31), 0.1, 4), 11.5, 15.4, 0x4a4a48), S.prism(circle(...p(a0 + ((a1 - a0) * i) / n, 31), 0.32, 6), 15.3, 15.75, 0xfff4d8, { flood: 1 });
}

/** The cathedral on Mitropoleos, 1842-62, by Hansen, Zezos, Boulanger and Kalkos: ruled ochre stone, two bell towers, three arches below a great window, an eight-sided drum. Sizes are those of the map's own model, which had bare walls. */
function cathedral(S, [b]) {
  const R = b.rings[0], c = mid(R), F = S.face(R[7], R[16], c), m = F.L / 2, wall = 0xd3bd97, trim = 0xf1ebdc, tile = 0x857a56, A = 16.4, B = 20.8, dv = -26.7, o = { pat: [SLABS, 40, 0.62] };
  S.settle(R, 0.5), (S.flood = 0.55);
  const aisles = F.quad(3.2, F.L - 3.2, -39.2, -0.35), choir = F.quad(8.1, F.L - 8.1, -39.1, -30), apse = [F.at(20, -39), F.at(17.9, -44.1), F.at(12.4, -44.1), F.at(10.3, -39)], nook = (a) => [F.at(a, -39.1), F.at(a + 0.7, -40.7), F.at(a + 2.3, -40.7), F.at(a + 3, -39.1)];
  S.prism(grow(R, 0.18), 0, 1.1, 0xd9d3c6);
  for (const [q, h] of [[aisles, A], [choir, B], [apse, B], [nook(4.2), 14.4], [nook(F.L - 7.2), 14.4]]) S.prism(q, 0, h, wall, { ...o, roof: tile }), S.prism(grow(q, 0.35), h - 0.5, h, trim, { roof: tile }), S.prism(grow(q, 0.2), h, h + 0.3, 0xb98a55, { roof: tile });
  roofed(S, F.quad(8.1, F.L - 8.1, -32, -0.02), A - 0.1, B, 1.9, wall, tile, across(F), o), S.prism(F.quad(8.1, F.L - 8.1, -4, -0.02), 0, A, wall, o);
  const arm = F.quad(2.9, F.L - 2.9, dv - 7.1, dv + 7.1);
  S.prism(arm, 0, A, wall, o), roofed(S, arm, A - 0.1, B, 1.9, wall, tile, across(F, 90), o);
  S.prism(F.quad(m - 8.4, m + 8.4, dv - 8.4, dv + 8.4), B - 0.2, B + 2.2, wall, { ...o, roof: tile });
  dome(S, facing(F.at(m, dv), 7.5, 8, F), B + 1.6, 7, 4.7, { wall, trim, tiles: 0x8f9290, side: 1.9, cross: 2.2, lit: 0.5 });
  // a white line round the whole church, and the windows
  for (const q of [aisles, arm, apse, choir]) S.prism(grow(q, 0.12), 9.4, 9.85, trim);
  const pair = (E, u, y0, y1, w = 1) => { for (const s of [-1, 1]) light(E, u + s * (w / 2 + 0.14), w, y0, y1, { frame: trim, rim: 0.24, v: 0.03, glass: 0x3c4a55 }); };
  const sides = [S.face(F.at(3.2, 0), F.at(3.2, -39.2), c), S.face(F.at(F.L - 3.2, 0), F.at(F.L - 3.2, -39.2), c)];
  for (const E of sides) for (const v of [7.4, 10.9, 14.4, 17.9, 36.4]) { const u = Math.hypot(E.a[0] - F.at(E === sides[0] ? 3.2 : F.L - 3.2, 0)[0], E.a[1] - F.at(E === sides[0] ? 3.2 : F.L - 3.2, 0)[1]) < 1 ? v : E.L - v; pair(E, u, 10.6, 14.6), light(E, u, 1, 4, 6.6, { frame: trim, rim: 0.2, v: 0.03, glass: 0x3c4a55 }); }
  for (const E of [S.face(F.at(2.9, dv - 7.1), F.at(2.9, dv + 7.1), c), S.face(F.at(F.L - 2.9, dv - 7.1), F.at(F.L - 2.9, dv + 7.1), c)]) {
    light(E, E.L / 2, 6, 10.6, 19, { frame: trim, rim: 0.55, v: 0.04, glass: 0x3c4a55, bars: [1.5, 1.2], lit: 0.6 });
    light(E, E.L / 2, 2.4, 1.1, 5.6, { frame: trim, rim: 0.7, v: 0.05, glass: 0x4a3024, door: true });
    for (const u of [1.6, E.L - 1.6]) light(E, u, 0.9, 10.8, 14, { frame: trim, rim: 0.2, v: 0.03, glass: 0x3c4a55 });
  }
  for (const E of S.around(apse)) if (E.L > 3 && E.n[0] * F.n[0] + E.n[1] * F.n[1] < 0.5) pair(E, E.L / 2, 11, 16.5, 1.15), light(E, E.L / 2, 1, 4.6, 7.4, { frame: trim, rim: 0.2, v: 0.03, glass: 0x3c4a55 });
  // the front: three arches on columns, a band of mosaic, the great window and a cross on the gable
  F.box(m - 6, m + 6, -0.4, 0.12, 1.1, 9.4, wall, o), F.steps(m - 5.4, m + 5.4, 0.1, 3, 0xe4dfd3, 0.36, 0.33);
  for (const u of [m - 3.2, m, m + 3.2]) light(F, u, 2.35, 1.1, 6.5, { v: 0.14, frame: trim, rim: 0.36, glass: 0x231d1a, door: true });
  F.columns([m - 4.8, m - 1.6, m + 1.6, m + 4.8], 0.42, 0.22, 1.1, 5.3, trim), F.box(m - 5.6, m + 5.6, 0, 0.5, 7.1, 7.5, trim), F.box(m - 5.2, m + 5.2, 0, 0.2, 7.5, 9.3, 0x9c4a35), F.fins(m - 5, m + 5, 11, 0.5, 0.18, 0.26, 7.8, 9, 0xd8a84a), F.box(m - 5.7, m + 5.7, 0, 0.6, 9.3, 9.85, trim);
  light(F, m, 6.2, 10.8, 18.8, { frame: trim, rim: 0.6, v: 0.03, glass: 0x3c4a55, bars: [1.55, 1.2], lit: 0.6 }), F.fins(m - 1.55, m + 1.55, 2, 0.26, 0, 0.24, 10.8, 16.8, trim);
  for (const u of [6.6, F.L - 6.6]) pair(F, u, 10.8, 14.6, 0.8), light(F, u, 0.9, 3.6, 6.4, { frame: trim, rim: 0.2, v: 0.03 });
  for (const v of [-0.1, -31]) F.box(m - 0.09, m + 0.09, v - 0.1, v, B + 1.8, B + 3.5, trim), F.box(m - 0.5, m + 0.5, v - 0.1, v, B + 2.6, B + 2.8, trim);
  // the bell towers; the clock is on the one to the north
  for (const a of [0, F.L - 5.1]) {
    const t = F.quad(a, a + 5.1, -5.1, 0.02), bell = grow(t, -0.35), u = a + 2.55, H = 21.2, top = 29.6;
    S.prism(t, 0, H, wall, o), S.prism(grow(t, 0.12), 9.4, 9.85, trim), S.prism(grow(t, 0.45), H - 0.7, H + 0.2, trim), S.prism(bell, H, top, wall, o), S.prism(grow(bell, 0.4), top - 0.7, top, trim), S.prism(grow(bell, 0.2), top, top + 1.1, wall, { holes: [grow(bell, -0.2)] });
    for (const E of S.faces(bell)) light(E, E.L / 2, 2.1, H + 1, H + 6.6, { frame: trim, rim: 0.36, v: 0.02, glass: 0x211d19, lit: 0 }), E.box(E.L / 2 - 0.13, E.L / 2 + 0.13, 0, 0.2, H + 1, H + 5.4, trim), E.box(E.L / 2 - 1.35, E.L / 2 + 1.35, 0, 0.3, H + 0.9, H + 1.6, trim);
    for (const E of S.faces(t)) light(E, 2.55, 1.2, 10.8, 14.4, { frame: trim, rim: 0.36, v: 0.02, glass: 0x3c4a55 }), light(E, 2.55, 0.7, 4, 6.2, { frame: trim, rim: 0.18, v: 0.02 }), a && [[0.42, 1.05], [0.8, 0.8], [1.05, 0.42]].forEach(([x, y]) => E.box(2.55 - x, 2.55 + x, 0, 0.1, 17.9 - y, 17.9 + y, 0xf4f1e6)), a && (E.box(2.52, 2.6, 0.1, 0.14, 17.9, 18.7, 0x26221e), E.box(2.55, 3.05, 0.1, 0.14, 17.86, 17.94, 0x26221e));
    flag(F, u, -2.5, top + 1, 'gr', 3);
  }
}
/** The town hall on Athinas, Panagis Kalkos 1872-74, the top floor from 1937: marble below, cream above, four Doric columns and palmettes along the roof. In place of the map's own, which was a few columns on a block. */
function cityhall(S, [b]) {
  const R = b.rings[0], Q = [R[2], R[3], R[4], R[5]], c = mid(Q), F = S.face(R[2], R[5], c), m = F.L / 2, cream = 0xf1e6d3, grey = 0xdbd5ca, A = 5.5, top = 14.3, green = 0x2f4038;
  S.settle(Q, 0.6), (S.flood = 0.42);
  S.prism(grow(Q, 0.15), 0, 0.9, 0xc9c4b9), S.prism(Q, 0.9, A, grey, { pat: [SLABS, 1.4, 0.57] }), S.prism(Q, A, top, cream), S.prism(grow(Q, 0.2), A - 0.1, A + 0.25, WHITE), S.prism(grow(Q, 0.14), 10.1, 10.35, WHITE), S.prism(grow(Q, 0.65), top - 0.35, top, WHITE, { roof: 0xb4aca0 }), S.prism(grow(Q, 0.4), top, top + 0.3, WHITE, { roof: 0xb4aca0 });
  for (const E of S.faces(Q)) {
    const n = Math.round(E.L / 3.75), w = E.L / n;
    for (let k = 0; k < n; k++) for (const [y, h, frame] of [[1.4, 2.9, 0xc9c1b2], [6.5, 2.6, WHITE], [11, 2, WHITE]]) light(E, w * (k + 0.5), 1.25, y, y + h, { frame, glass: green, flat: true, lit: 0.45 });
    if (E.n[0] * F.n[0] + E.n[1] * F.n[1] > -0.5) for (let u = 0.6; u < E.L; u += 1.6) E.box(u - 0.2, u + 0.2, 0.22, 0.38, top + 0.3, top + 0.95, WHITE, { shape: 1, rh: 0.45, dir: E.along() });
  }
  // the porch, with the mayor's flower pots on it
  S.block(F.quad(m - 4.6, m + 4.6, 0, 2.9)), F.box(m - 4.5, m + 4.5, 0, 2.9, 0, 0.9, 0xc9c4b9), F.columns(range(m - 3.8, m + 3.8, 4), 2.3, 0.4, 0.9, 5, grey), F.box(m - 4.4, m + 4.4, 0, 2.8, 5, 6.1, 0xd2cabd), F.box(m - 4.65, m + 4.65, 0, 3.05, 6.1, 6.35, grey), F.fins(m - 4.2, m + 4.2, 3, 0.55, 2.2, 2.75, 6.35, 7.25, grey), F.box(m - 4.2, m + 4.2, 2.3, 2.65, 6.35, 7.1, grey);
  for (let k = 0; k < 7; k++) F.box(m - 4 + k * 1.25, m - 3.2 + k * 1.25, 2.25, 2.7, 7.1, 7.45 + 0.7 * G.rnd(k, 3, 2), [0x55703f, 0x6d8450, 0x46613a][k % 3]);
  light(F, m, 2.2, 0.9, 4.2, { v: 0.05, frame: 0xc9c1b2, glass: 0x3c4a42, door: true, flat: true }), F.sign('ΔΗΜΑΡΧΕΙΟΝ', m, 2.82, 5.32, 0.34, 0x4a453d);
  for (const [u, land] of [[m - 12, 'gr'], [m + 12, 'eu']]) flag(F, u, 0.9, 0.9, land, 8);
}
/** Saroglio, the officers' club on the corner of Vasilissis Sofias and Rigillis, Alexandros Nikoloudis 1924-32: a bright pavilion on the corner with a round gable, wings with columns behind it. The back is a guess. */
function saroglio(S, [b]) {
  const R = b.rings[0], c = mid(R), F = S.face(R[10], R[0], c), W = S.face(R[9], R[10], c), N = S.face(R[2], R[3], c), m = F.L / 2, wall = 0xf0ebdf, low = 0xe6d5b0, A = 6.2, B = 15, o = { flood: 0.7 };
  S.settle(R, 0.65), (S.flood = 0.6);
  S.prism(grow(R, 0.2), 0, 1.2, 0xd9c391), S.prism(R, 1.2, A, low, { pat: [SLABS, 40, 0.62] }), S.prism(R, A, B - 2, wall), S.prism(grow(R, 0.25), A - 0.15, A + 0.3, WHITE), S.prism(grow(R, 0.8), B - 2.6, B - 2, WHITE, { roof: 0xb4aca0 }), S.prism(grow(R, 0.15), B - 2, B - 1, WHITE, { roof: 0xb4aca0, holes: [grow(R, -0.5)] });
  for (const E of S.around(R)) if (E.L > 5) { const n = Math.max(1, Math.round(E.L / 4)), w = E.L / n; for (let k = 0; k < n; k++) light(E, w * (k + 0.5), 1.4, 2, 4.9, { frame: WHITE, flat: true, lit: 0.5 }), E !== F && light(E, w * (k + 0.5), 1.6, A + 1, 11.2, { frame: WHITE, flat: true, lit: 0.5 }); }
  for (const E of [W, N]) { const [a, z] = E === W ? [6, E.L - 11] : [7, E.L - 5]; E.columns(range(a, z, 1 + Math.round((z - a) / 4)).map((u) => u), 0.35, 0.42, A + 0.3, B - 2.6, WHITE, 10), E.pediment(a - 0.8, z + 0.8, -1.2, 0.9, B - 2, 2.2, WHITE, 0xe6decb); }
  // the pavilion on the corner
  const P = F.quad(-0.4, F.L + 0.4, -13, 0.7), top = B + 1.6;
  S.prism(P, 0, 1.2, 0xd9c391), S.prism(P, 1.2, A, low, { pat: [SLABS, 40, 0.62] }), S.prism(P, A, top, wall), S.prism(grow(P, 0.2), A - 0.15, A + 0.35, WHITE), S.prism(grow(P, 1), top - 0.9, top - 0.2, WHITE), S.prism(grow(P, 0.5), top - 0.2, top + 0.4, WHITE), S.prism(grow(P, -0.6), top + 0.4, top + 1.6, wall);
  F.fins(1, F.L - 1, 3, 0.95, 0.6, 0.95, A + 0.4, top - 1.6, WHITE), F.box(m - 3.7, m + 3.7, -1.5, 0.75, top + 0.4, top + 4, wall, { shape: 4, rh: 1.6, dir: F.along() }), F.box(m - 3.2, m + 3.2, 0.7, 0.9, top + 1.4, top + 3.6, WHITE, { shape: 4, rh: 1.4, dir: F.along() });
  for (const u of [m - 5.4, m, m + 5.4]) light(F, u, 1.7, A + 1.3, A + 5.2, { v: 0.72, frame: WHITE, flat: true, rim: 0.3, lit: 0.6 }), F.box(u - 1.5, u + 1.5, 0.6, 1.35, A + 0.8, A + 1.15, WHITE), light(F, u, 1.6, top - 3.1, top - 1.9, { v: 0.72, frame: WHITE, flat: true, lit: 0.5 }), u === m || light(F, u, 1.3, 2, 4.9, { v: 0.72, frame: WHITE, flat: true });
  light(F, m, 2.3, 0.2, 5, { v: 0.75, frame: WHITE, rim: 0.5, glass: 0x15181a, door: true, flat: true }), F.sign('ΣΑΡΟΓΛΕΙΟΝ', m, 0.8, top - 1.5, 0.55, 0x4a453d);
}
/** The market of Kypseli on Fokionos Negri, 1935: shops round a high hall, how high is a guess. */
function kypseli(S, [b]) {
  const R = b.rings[0], q = [R[0], R[1], R[6], R[7]], c = mid(q), wall = 0xd9c3a2, H = 5.6;
  S.settle(R, 0.5), (S.flood = 0.35);
  S.prism(R, 0, H, wall), S.prism(grow(R, 0.05), 0, 1.1, 0xcac6bc), S.prism(grow(R, 0.75), H - 0.35, H, 0xe6dccb, { roof: 0xb4aca0 });
  const hall = S.face(q[0], q[1], c).quad(6.4, S.face(q[0], q[1], c).L - 6.4, -44, -3);
  S.prism(hall, H - 0.1, H + 3.2, wall, { pat: [GLASS, 1.6, 1.7], from: H + 0.7, lit: 0.6 }), S.prism(grow(hall, 0.12), H - 0.1, H + 0.9, wall), S.prism(grow(hall, 0.4), H + 2.8, H + 3.2, 0xe6dccb, { roof: 0xb4aca0 });
  for (const E of S.around(R)) if (E.L > 8) {
    const n = Math.round(E.L / 4.6), w = E.L / n, short = E.L < 30;
    for (let k = 0; k < n; k++) if (!short || k !== n >> 1) light(E, w * (k + 0.5), w - 0.9, 0.5, 3.7, { frame: 0x6a7278, glass: 0x2b3238, flat: true, rim: 0.08, bars: [1.1, 1.6], lit: 0.8 });
    if (short) E.box(E.L / 2 - 2.6, E.L / 2 + 2.6, -0.1, 0.05, 0, 4, 0x2a2622), E.sign('ΔΗΜΟΤΙΚΗ ΑΓΟΡΑ ΚΥΨΕΛΗΣ', E.L / 2, 0.04, 4.55, 0.42, 0x3a3a38);
  }
}

// ---------------------------------------------------------------- the southern suburbs
/** The bell tower of Saint Fotini in Nea Smyrni: 33 m of white marble, put up in 1996 after the one of Smyrna that was lost in 1922. Four storeys, each a step narrower, a clock on every side and a small lantern on top. How the storeys share the height is a guess. */
function fotini(S, [b]) {
  const q = grow(rect(b.rings[0]), -0.45), wall = 0xeeeae0, trim = 0xfaf8f2, dark = 0x23272c;
  S.flood = 0.6;
  /** A storey: walls, two pilasters at each corner, and what lies on top of them. Returns its four walls. */
  const storey = (d, y0, y1, o) => {
    const r = grow(q, -d);
    S.prism(r, y0, y1, wall, o), S.prism(grow(r, 0.22), y0, y0 + 0.45, trim);
    for (const F of S.faces(r)) for (const u of [0.42, 1.24]) for (const a of [u, F.L - u]) F.box(a - 0.27, a + 0.27, 0, 0.16, y0 + 0.45, y1 - 0.75, trim), F.box(a - 0.34, a + 0.34, 0, 0.24, y1 - 1.05, y1 - 0.75, trim);
    S.prism(grow(r, 0.28), y1 - 0.75, y1 - 0.4, trim), S.prism(grow(r, 0.55), y1 - 0.4, y1 - 0.12, trim), S.prism(grow(r, 0.7), y1 - 0.12, y1 + 0.08, trim);
    return S.faces(r);
  };
  S.prism(grow(q, 0.42), 0, 0.5, 0xd8d3c6), S.prism(grow(q, 0.2), 0.5, 1, 0xe2ddd1);
  for (const F of storey(0, 1, 9.4, { pat: [SLABS, 1.3, 0.62], from: 1 })) {
    const u = F.L / 2, w = 2.7;
    light(F, u, w, 1, 6.6, { frame: trim, rim: 0.42, glass: 0x3a2a1e, door: true }), hoop(F, u, w / 2 + 0.42, 0.24, 0, 0.3, 6.6 - w / 2, trim), F.box(u - 0.2, u + 0.2, 0, 0.42, 6.5, 7.35, trim);
    F.slabs(u - w / 2, u + w / 2, [6.6 - w / 2], 0.12, 0, 0.16, trim);
  }
  for (const F of storey(0.55, 9.4, 16.6)) {
    const u = F.L / 2;
    light(F, u, 1.5, 10.9, 14.7, { frame: trim, rim: 0.34, glass: dark, lit: 0.2 }), F.box(u - 0.16, u + 0.16, 0, 0.3, 14.7, 15.3, trim);
    F.box(u - 1.35, u + 1.35, 0, 0.75, 10.2, 10.42, trim), F.fins(u - 1.25, u + 1.25, 7, 0.12, 0.55, 0.68, 10.42, 11.1, trim), F.box(u - 1.35, u + 1.35, 0.5, 0.75, 11.1, 11.24, trim);
  }
  for (const F of storey(1.05, 16.6, 21.4)) {
    // the clock: a ring of marble, a white face, two hands and four of the hours
    const u = F.L / 2, y = 18.75, disc = (r, v, col, o) => F.box(u - r, u + r, 0, v, y - r, y + r, col, { shape: 4, rh: r, dir: F.along(), ...o });
    S.prism(F.quad(u - 1.5, u + 1.5, 0, 0.1), y - 1.5, y + 1.5, trim);
    disc(1.28, 0.16, 0x8e8878), disc(1.12, 0.2, 0xfffdf4, { flood: 0.95 });
    F.box(u - 1.28, u + 1.28, 0, 0.17, y - 1.28, y - 0.2, 0x8e8878), F.box(u - 1.1, u + 1.1, 0, 0.21, y - 1.1, y, 0xfffdf4, { flood: 0.95 });
    for (const [a, b] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) F.box(u + a * 0.9 - 0.06 - 0.06 * Math.abs(a), u + a * 0.9 + 0.06 + 0.06 * Math.abs(a), 0.2, 0.23, y + b * 0.9 - 0.06 - 0.06 * Math.abs(b), y + b * 0.9 + 0.06 + 0.06 * Math.abs(b), 0x17181a);
    F.box(u - 0.045, u + 0.045, 0.21, 0.25, y - 0.1, y + 0.8, 0x17181a), F.beam(u, y - 0.04, u + 0.5, y + 0.22, 0.11, 0.21, 0.25, 0x17181a);
  }
  const loft = grow(q, -1.5), y0 = 21.4, y1 = 27.2;
  for (const F of storey(1.5, y0, y1)) {
    // the bells hang behind two arches on every side
    for (const u of [F.L / 2 - 0.72, F.L / 2 + 0.72]) light(F, u, 1.02, y0 + 1.1, y1 - 1.35, { frame: trim, rim: 0.2, glass: 0x15171a, lit: 0, flat: false, v: 0.02 }), F.box(u - 0.3, u + 0.3, 0.1, 0.16, y1 - 3.2, y1 - 2.4, 0x8a6a35), F.box(u - 0.38, u + 0.38, 0.1, 0.18, y1 - 3.32, y1 - 3.2, 0x8a6a35);
    F.box(F.L / 2 - 1.4, F.L / 2 + 1.4, 0, 0.26, y0 + 0.95, y0 + 1.12, trim);
  }
  // urns at the corners, an open lantern of eight columns, its dome and the cross
  for (const c of grow(loft, 0.25)) S.prism(circle(...c, 0.3, 8), y1 + 0.08, y1 + 1.1, trim), S.prism(circle(...c, 0.38, 8), y1 + 0.95, y1 + 1.5, trim, { shape: 5, rh: 0.5 });
  const c = mid(loft), F = S.faces(loft)[0], drum = facing(c, 1.75, 8, F);
  S.prism(facing(c, 2.15, 8, F), y1 + 0.08, y1 + 0.8, trim), S.prism(grow(drum, -0.35), y1 + 0.8, y1 + 3.6, wall, { pat: [ARCHED, 1.04, 2.8], from: y1 + 0.8, lit: 0.5 });
  for (const p of drum) S.prism(circle(...p, 0.15, 6), y1 + 0.8, y1 + 3.4, trim);
  S.prism(facing(c, 2, 8, F), y1 + 3.4, y1 + 3.75, trim), S.prism(circle(...c, 1.72, 20), y1 + 3.7, y1 + 5, 0xdcdcd6, { shape: 5, rh: 1.3 });
  S.prism(circle(...c, 0.12, 6), y1 + 4.9, y1 + 5.8, trim), S.prism(F.quad(F.L / 2 - 0.36, F.L / 2 + 0.36, -F.L / 2 - 0.04, -F.L / 2 + 0.04), y1 + 5.35, y1 + 5.45, 0xd8c68a);
}
/** The passenger terminal of Agios Dionysios at gate E3 of the port. The map knows its outline and its name; how it looks, and how high it is, is a guess. */
function terminal(S, [b]) {
  const R = b.rings[0], blue = 0x1d4f8f, A = 4.7, T = 11.2, c = mid(R);
  S.flood = 0.75;
  S.prism(grow(R, 0.25), -4, 0.25, 0xbdb8ac), S.prism(grow(R, -1.1), 0.2, A, 0x2a363e, { pat: [GLASS, 1.9, 4.4], from: 0.3, lit: 0.95 });
  S.prism(grow(R, 0.3), A - 0.35, A + 0.55, 0xf4f3ee), S.prism(R, A + 0.5, T, 0xeeece4), S.prism(grow(R, 0.45), T, T + 0.7, 0xf7f6f1, { roof: 0xb9b6ab }), S.prism(grow(R, 0.5), T + 0.12, T + 0.42, blue);
  for (const E of S.around(R)) {
    if (E.L < 4) continue;
    const n = Math.max(1, Math.round(E.L / 5));
    for (let k = 0; k <= n; k++) { const u = Math.min(E.L - 0.35, Math.max(0.35, (E.L * k) / n)); E.box(u - 0.28, u + 0.28, -0.6, 0.02, 0.2, A - 0.3, 0xe4e1d8); }
    E.box(0.5, E.L - 0.5, -0.3, 0.05, A + 2, A + 4.9, 0x26343f, { pat: [GLASS, 1.6, 2.9], from: A + 2, lit: 0.75 });
    for (let u = 0.5; u < E.L; u += 1.6) E.box(u - 0.05, u + 0.05, 0, 0.32, A + 1.7, A + 5.2, 0xf4f3ee);
    E.box(0.2, E.L - 0.2, 0, 0.5, A + 5, A + 5.25, 0xf4f3ee);
  }
  // the hall in the middle rises above the rest and carries the name
  const hall = [[-8662.6, 3027.6], [-8651.4, 3026.9], [-8650, 3056], [-8661, 3056.7]];
  S.prism(hall, T, T + 4.6, 0xf4f3ee, { roof: 0xb9b6ab }), S.prism(grow(hall, 0.35), T + 4.6, T + 5.1, 0xf7f6f1);
  const E = S.face(hall[1], hall[2], mid(hall)), W = S.face([-8674.3, 3069.4], [-8659.1, 3068.4], c), N = S.face(hall[2], hall[3], mid(hall));
  E.box(0.6, E.L - 0.6, 0.05, 0.2, T + 0.9, T + 4.1, blue), E.sign('ΠΕΙΡΑΙΑΣ', E.L / 2, 0.24, T + 2.95, 1.5, 0xffffff, { glow: 1 }), E.sign('ΕΠΙΒΑΤΙΚΟΣ ΣΤΑΘΜΟΣ ΑΓΙΟΥ ΔΙΟΝΥΣΙΟΥ', E.L / 2, 0.24, T + 1.5, 0.72, 0xffffff, { glow: 1 });
  N.box(0.4, N.L - 0.4, 0.05, 0.2, T + 0.9, T + 4.1, blue), N.sign('ΠΕΙΡΑΙΑΣ', N.L / 2, 0.24, T + 2.5, 1.2, 0xffffff, { glow: 1 });
  W.box(1, W.L - 1, 0.02, 0.32, A - 0.32, A + 0.52, blue), W.sign('ΑΝΑΧΩΡΗΣΕΙΣ · DEPARTURES', W.L / 2, 0.34, A + 0.1, 0.5, 0xffffff, { glow: 1 });
  // a roof over the pavement on the side of the ships
  const P = S.face([-8650.7, 3027], [-8649.2, 3056], [-8662, 3041]);
  P.box(0, P.L, 0, 3.4, A - 0.25, A + 0.1, 0xf7f6f1), P.box(0, P.L, 3.3, 3.5, A - 0.4, A + 0.3, blue), P.columns(range(1, P.L - 1, 5), 2.9, 0.16, 0, A - 0.2, 0xd4d6d5, 8), P.sign('ΕΙΣΙΤΗΡΙΑ   ·   ΑΙΘΟΥΣΑ ΑΝΑΜΟΝΗΣ   ·   ΚΑΦΕ', P.L / 2, 3.52, A - 0.05, 0.42, 0xffffff, { glow: 1 });
  S.block([P.at(0.8, 0), P.at(0.8, 3.1), P.at(P.L - 0.8, 3.1), P.at(P.L - 0.8, 0)], false);
}
/** What is written on the blue ferry opposite, and the light in her two doors: `ferry` in seaside.mjs builds the ship itself. Heights from the sea. */
function nameplate(S) {
  const y = (v) => v - S.y, ship = [-8562, 3055], white = 0xf4f3ee, side = S.face([-8575.12, 2976], [-8574.2, 3102], ship), stern = S.face([-8574.9, 2972.55], [-8549.1, 2972.75], ship);
  side.sign('ΑΓΟΝΗ ΓΡΑΜΜΗ', 58, 0.1, y(5.1), 4.3, white, { glow: 0.5 });
  stern.sign('ΑΡΓΩ', 12.9, 0.15, y(7.5), 0.85, white, { glow: 0.6 }), stern.sign('ΠΕΙΡΑΙΑΣ', 12.9, 0.15, y(6.5), 0.42, white, { glow: 0.6 });
  for (const u of [6.9, 18.9]) stern.box(u - 4.4, u + 4.4, 0.13, 0.2, y(2.3), y(7), 0x565b5c, { flood: 0.9, pat: [GLASS, 2.2, 2.3], from: y(2.3), lit: 1 });
}

// What factories and the port are full of. The map has their outlines but calls them houses, and says nothing about their height.
const RUST = 0x8c5a44, STEELY = 0xe6e4dc, CEMENT = 0xc4beb0, BRICK = 0x98644d;
/** The outline as a circle: its middle and how wide it is. */
const round = (b) => [...mid(b.rings[0]), Math.sqrt(Math.abs(G.ringArea(b.rings[0])) / Math.PI)];
/** A chimney, h high, a little narrower with every ring. hoops: colours from the ground to the top, one for each stretch. lamps: red ones for aeroplanes. */
const stack = (h, hoops, { slim = 0.55, lamps, sides = 18 } = {}) => (S, [b]) => {
  const [x, z, r] = round(b), n = hoops.length, at = (y) => r * 0.94 * (1 - ((1 - slim) * y) / h);
  S.flood = 0.02; // nobody lights it at night
  S.prism(circle(x, z, r, sides), 0, h * 0.03, CEMENT);
  hoops.forEach((col, k) => S.prism(circle(x, z, at((h * k) / n), sides), k ? (h * k) / n - 0.02 : 0, (h * (k + 1)) / n, col));
  S.prism(circle(x, z, at(h) + 0.25, sides), h - 1.1, h + 0.1, hoops.at(-1)), S.prism(circle(x, z, at(h) - 0.35, sides), h + 0.1, h + 0.14, 0x1a1816);
  if (lamps) for (const y of [h * 0.52, h - 1.6]) for (const a of [0.4, 2.5, 4.6]) { const d = at(y - 1) + 0.15; S.prism(circle(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.32, 6), y, y + 0.7, 0xff2a1c, { flood: 1 }); }
};
/** Tanks and silos next to one another, all of one sort. Each stands on its own ground. */
const vessels = (sort) => (S, list) => {
  S.flood = 0.08;
  for (const [k, b] of list.entries()) {
    const [x, z, r] = round(b), n = r > 9 ? 28 : r > 5 ? 22 : 16;
    S.settle(b.rings[0], 0.6), sort(S, x, z, r, n, k, b.rings[0]);
  }
};
/** For oil: white steel in courses, a flat cone on top, a rail round it and a stair that winds up the side. */
function tank(S, x, z, r, n, k) {
  const h = r > 11 ? 14.6 : r > 7 ? 12.8 : 11.4, col = [STEELY, 0xdedbd0, 0xeceae4][k % 3], q = circle(x, z, r - 0.12, n);
  S.prism(circle(x, z, r, n), 0, 0.5, CEMENT), S.prism(q, 0.4, h, col, { pat: [SLABS, 6, 2.4], from: 0.5 });
  for (const y of [h * 0.5, h - 0.35]) S.prism(circle(x, z, r - 0.02, n), y, y + 0.16, 0xb9b4a6);
  S.prism(circle(x, z, r - 0.15, n), h, h + r * 0.12, 0xd3d0c6, { shape: 5, rh: r * 0.12 });
  // the steps: short pieces, each a little higher and further round
  const steps = Math.round(h / 0.8), turn = (h * 1.5) / r;
  for (let i = 0; i < steps; i++) {
    const a = 0.7 + k + (turn * i) / steps, b = a + (turn / steps) * 1.05, P = (w, d) => [x + Math.cos(w) * d, z + Math.sin(w) * d], y = 0.5 + ((h - 0.6) * (i + 1)) / steps;
    S.prism([P(a, r - 0.14), P(b, r - 0.14), P(b, r + 0.75), P(a, r + 0.75)], y - 0.12, y, RUST), S.prism([P(a, r + 0.7), P(b, r + 0.7), P(b, r + 0.75), P(a, r + 0.75)], y + 0.85, y + 0.93, RUST);
  }
}
/** For cement and grain: a tall tube of concrete with a ladder, a house for the lift on every third. */
function silo(S, x, z, r, n, k) {
  const h = 19 + r * 1.1, col = [CEMENT, 0xbdb6a6, 0xcbc6b9][k % 3];
  S.prism(circle(x, z, r - 0.05, n), 0, h, col, { pat: [SLABS, 50, 3.1], from: 0 }), S.prism(circle(x, z, r + 0.12, n), h - 0.9, h + 0.15, 0xaaa394);
  S.prism(circle(x, z, r - 0.1, n), h + 0.1, h + r * 0.4, 0xb5aea0, { shape: 5, rh: r * 0.36 });
  const F = S.face([x - 0.3, z + r + 0.02], [x + 0.3, z + r + 0.02], [x, z]);
  F.fins(0.02, 0.58, 1, 0.06, 0, 0.32, 1, h, RUST), F.slabs(0, 0.6, range(2, h - 1, 8), 0.06, 0, 0.32, RUST);
  if (k % 3 === 0) S.prism(circle(x, z, r * 0.42, 4), h, h + 3.4, 0xa9a497, { pat: [SLOTS, 1.4, 1.2], from: h + 1 });
}
/** For water, on a hill: low, of concrete, with ribs and a flat roof. Not all are round. */
function cistern(S, x, z, r, n, k, ring) {
  const h = 7.4, q = grow(ring, -0.4);
  S.prism(q, 0, h, 0xd6d1c4), S.prism(grow(ring, -0.1), h - 0.7, h, 0xc3bdae), S.prism(grow(ring, -0.6), h, h + 0.5, 0xb9b3a4);
  for (const E of S.around(q)) for (const u of range(0, E.L, Math.max(2, Math.round(E.L / 5) + 1)).slice(1)) E.box(u - 0.25, u + 0.25, -0.2, 0.3, 0, h - 0.6, 0xc3bdae);
}
/** For gas: a drum between posts that hold it upright while it rises and sinks. */
function gasholder(S, x, z, r, n) {
  const h = 13, m = 10;
  S.prism(circle(x, z, r - 0.1, n), 0, 1.4, CEMENT), S.prism(circle(x, z, r - 0.9, n), 1.3, h - 2.2, 0x8f9a94, { pat: [SLABS, 5, 2.6], from: 1.4 }), S.prism(circle(x, z, r - 0.9, n), h - 2.2, h - 1.2, 0x9da7a1, { shape: 5, rh: 0.9 });
  for (const E of S.around(circle(x, z, r - 0.55, m))) E.box(-0.16, 0.16, -0.16, 0.16, 1.2, h, 0x6d7672), E.slabs(0, E.L, [h - 0.3, h * 0.55], 0.22, -0.1, 0.1, 0x6d7672);
}

// ---------------------------------------------------------------- Kolonaki
/** The Gennadius Library, Van Pelt and Thompson, 1926, white marble from Naxos: eight Ionic columns between two piers, small stoas to either side and the houses of
 *  those who looked after the books. How wide and how deep it is: 24.2 by 16.9 m, says the history of the American School; how high is reckoned from its columns, and
 *  that it has no gable is from memory. The wings to the south and the new one behind are later, and plain. */
function gennadius(S, [b, linkW, linkE, west, east, stoaW, stoaE, wingW, wingE, late]) {
  const naxos = 0xe9e5da, shade = 0xdcd6c8, bronze = 0x3a4038, R = b.rings[0], F = S.face(R[3], R[2], mid(R)), L = F.L, y0 = 1.5, y1 = 9.4, pier = 2.7, deep = 4.3, D = 17.2;
  S.flood = 0.5, S.settle(R, 0.7);
  // the hall with the books behind the columns, and light from above
  S.prism(grow(R, 0.22), 0, 0.55, MARBLE), S.prism(R, 0.55, y0, MARBLE);
  S.prism(F.quad(0, L, -D, -deep), y0, y1, naxos, { pat: [SLABS, 1.5, 0.66], from: y0 });
  for (const u of [0, L - pier]) F.box(u, u + pier, -deep - 0.1, 0, y0, y1, naxos, { pat: [SLABS, 1.35, 0.66], from: y0 }), F.box(u - 0.08, u + pier + 0.08, -deep, 0.08, y1 - 0.4, y1, MARBLE), F.box(u - 0.08, u + pier + 0.08, -deep, 0.08, y0, y0 + 0.35, MARBLE);
  const gap = (L - 2 * pier) / 9, us = range(pier + gap, L - pier - gap, 8), r = 0.42, at = -0.78;
  F.box(pier, L - pier, -deep, -deep + 0.06, y0, y1, shade, { pat: [SLABS, 1.5, 0.66], from: y0, flood: 0.06 }); // at night the light is on the columns, not on the wall behind them
  S.flood = 0.85, F.columns(us, at, r, y0, y1, MARBLE, 14), S.flood = 0.5;
  for (const u of us) for (const s of [-1, 1]) F.box(u + s * 0.5 - 0.15, u + s * 0.5 + 0.15, at - 0.44, at + 0.44, y1 - 0.68, y1 - 0.24, MARBLE, { flood: 0.85 }); // the scrolls
  S.prism(F.quad(0, L, -D, 0), y1, y1 + 1.15, MARBLE, { flood: 0.8 }), S.prism(grow(R, 0.1), y1 + 1.15, y1 + 1.3, MARBLE), S.prism(R, y1 + 1.3, y1 + 1.95, naxos, { flood: 0.8 });
  F.box(-0.3, L + 0.3, 0, 0.35, y1 + 1.8, y1 + 1.95, shade), S.prism(grow(R, 0.62), y1 + 1.95, y1 + 2.4, MARBLE, { roof: 0xc9c2b4 }), S.prism(grow(R, -0.25), y1 + 2.4, y1 + 3.45, naxos, { roof: 0xb4aca0 }), S.prism(grow(R, -0.15), y1 + 3.45, y1 + 3.62, MARBLE, { roof: 0xb4aca0 });
  S.prism(F.quad(5, L - 5, -13.4, -5.8), y1 + 3.6, y1 + 5, 0x9fb0b4, { shape: 2, rh: 1.1, roof: 0x8fa4aa });
  // Isocrates: "Greeks we call those who share in our education"
  F.sign('ΕΛΛΗΝΕΣ ΚΑΛΟΥΝΤΑΙ ΟΙ ΤΗΣ ΠΑΙΔΕΥΣΕΩΣ ΤΗΣ ΗΜΕΤΕΡΑΣ ΜΕΤΕΧΟΝΤΕΣ', L / 2, 0, y1 + 0.58, 0.58, 0x4a4032, { serif: 1 });
  light(F, L / 2, 2.5, y0 + 0.05, y0 + 5.4, { v: -deep + 0.06, frame: MARBLE, glass: bronze, flat: true, door: true, rim: 0.42 }), F.box(L / 2 - 2, L / 2 + 2, -deep, -deep + 0.45, y0 + 5.85, y0 + 6.15, MARBLE);
  for (const s of [-1, 1]) for (const k of [1, 2]) light(F, L / 2 + s * (k * 3.6 + 0.2), 1.35, y0 + 1.5, y0 + 5.2, { v: -deep + 0.06, frame: MARBLE, glass: 0x2f3a40, flat: true, rim: 0.24, bars: [0.68, 1.25], lit: 0.9 });
  for (let k = 0; k < 6; k++) F.box(pier - 0.4 - k * 0.02, L - pier + 0.4 + k * 0.02, 0, 0.4 * (6 - k), 0, (k + 1) * 0.25, k % 2 ? MARBLE : 0xe6e0d2);
  for (const u of [pier - 1.5, L - pier + 0.4]) F.box(u, u + 1.1, 0, 2.5, 0, y0, naxos);
  S.block(F.quad(pier - 1.5, L - pier + 1.5, 0, 2.5));
  for (const f of S.around(R).filter((f) => f.L < 20)) for (const k of [1, 2, 3]) light(f, (f.L * k) / 4, 1.3, 5.4, 8.6, { frame: MARBLE, glass: 0x2f3a40, flat: true, rim: 0.2, bars: [0.65, 1.1], lit: 0.7 });
  // the two houses, and what ties them to the hall at the back
  for (const l of [linkW, linkE]) S.prism(l.rings[0], 0, 4.4, naxos, { pat: [SLABS, 1.5, 0.66], roof: 0xb4aca0 }), S.prism(grow(l.rings[0], 0.2), 4.4, 4.75, MARBLE, { roof: 0xb4aca0 });
  for (const h of [west, east]) {
    const q = h.rings[0];
    S.prism(grow(q, 0.12), 0, 0.9, MARBLE), S.prism(q, 0.9, 7.6, naxos, { pat: [SHUTTERS, 2.7, 3.35], from: 0.9 }), S.prism(grow(q, 0.1), 4.15, 4.35, MARBLE), S.prism(grow(q, 0.5), 7.4, 7.75, MARBLE);
    S.prism(grow(q, 0.6), 7.75, 9.5, TILES, { shape: 2, rh: 1.7, roof: TILES });
  }
  // the stoas: open towards the court, a wall behind
  for (const [h, open] of [[stoaW, [3, 4]], [stoaE, [2, 3]]]) {
    const q = h.rings[0];
    S.prism(q, 0, 0.75, MARBLE), S.prism(q, 4.1, 4.75, MARBLE, { flood: 0.7 }), S.prism(grow(q, 0.3), 4.75, 5, MARBLE, { roof: 0xb4aca0 });
    S.around(q).forEach((f, i) => { if (open.includes(i)) f.columns(range(0.45, f.L - 0.45, Math.max(3, Math.round(f.L / 2.1))), -0.42, 0.24, 0.75, 4.1, MARBLE, 10); else f.box(0, f.L, -0.35, 0, 0.75, 4.1, naxos); });
  }
  // the later wings
  for (const h of [wingW, wingE]) {
    const q = h.rings[0];
    S.prism(grow(q, 0.1), 0, 0.75, MARBLE), S.prism(q, 0.75, 6.3, naxos, { pat: [SLABS, 1.5, 0.66] }), S.prism(grow(q, 0.3), 6.3, 6.65, MARBLE, { roof: 0xb4aca0 });
    for (const f of S.around(q)) if (f.L > 5) for (let k = 0, n = Math.round(f.L / 2.6); k < n; k++) light(f, (f.L * (k + 0.5)) / n, 1.15, 1.7, 5.1, { frame: MARBLE, glass: 0x2f3a40, flat: true, rim: 0.14, bars: [0.58, 1.15], lit: 0.8 });
  }
  const q = late.rings[0];
  S.settle(q, 0.6), S.prism(q, 0, 11, 0xe4dccb, { pat: [PUNCHED, 3.1, 3.6], from: 0.4, roof: 0xb4aca0 }), S.prism(grow(q, 0.15), 11, 11.5, MARBLE, { roof: 0xb4aca0 });
}

/** Name, a place on the map near it, the outlines it replaces (the first is the main one), recipe, from how far a road has it in sight between the houses. */
export { light, roofed, dome, facing, rail, hoop, across, out };
export const MORE = [
  ['Τζαμί Τζισταράκη', [-770, -52], ['w729674900'], mosque, 1000],
  ['Παντάνασσα', [-762, -109], ['w729099943'], pantanassa, 1000],
  ['Καπνικαρέα', [-544, -99], ['w771404754'], kapnikarea, 700],
  ['Πολυτεχνείο', [-280, -1370], ['r335110', 'w23212071', 'w23212076'], polytechnic, 500],
  ['Προεδρικό Μέγαρο', [528, 318], ['w32296707'], presidential, 1000],
  ['Μέγαρο Μαξίμου', [517, 224], ['w220868025'], maximos, 700],
  ['Ζάππειον Μέγαρο', [164, 452], ['r9919585'], zappeion, 1500],
  ['ΕΜΣΤ', [-834, 1382], ['w241550163'], emst, 1200],
  ['Στέγη Ιδρύματος Ωνάση', [-1367, 1947], ['w233898764'], stegi, 1500],
  ['Εθνική Ασφαλιστική', [-1308, 1913], ['w179378416'], insurance, 1500],
  ['Athenaeum Intercontinental', [-1440, 1830], ['w461095102', 'w461095098', 'w461095099'], intercontinental, 1500],
  ['Μνημείο Φιλοπάππου', [-1180, 903], ['w442128059'], philopappos, 2200],
  ['Άγιος Κωνσταντίνος', [-845, -985], ['w193384057'], constantine, 300],
  ['Άγιος Παντελεήμων', [-685, -2381], ['w713609076'], panteleimon, 500],
  ['Βιβλιοθήκη Αδριανού', [-740, 0], ['w729674870', 'w729674866', 'w729674867', 'w729674856', 'w729674868', 'w729674869', 'w729674857', 'w729674851', 'w729674864', 'r10093209', 'w729674873', 'w729674875'], library, 220],
  ['Πύλη Αρχηγέτιδος Αθηνάς', [-811, 108], ['w815455437', 'w815455436'], archegetis, 160],
  ['Φετιχιέ Τζαμί', [-727, 118], ['w208068229'], fethiye, 200],
  ['Ρωμαϊκή Αγορά', [-690, 135], ['w223175517', 'w810189372', 'w302522521'], remains(1.6, 0.9, 3.8), 220],
  ['Θέατρο Διονύσου', [-619, 565], ['w694700578'], dionysos, 450],
  ['Πύλη Μπελέ και βάθρο του Αγρίππα', [-888, 422], ['w910010374', 'w426887028'], remains(6.5, 8.9), 1500],
  ['Αρχαία Ιλισού', [-135, 780], ['w146815833', 'w146815835'], remains(0.8, 0.9), 200],
  ['Πνύκα', [-1340, 420], ['w145662932', 'w145674492'], remains(1.2, 1.4), 300],
  ['Μητροπολιτικός Ναός Αθηνών', [-415, 21], ['w713354220'], cathedral, 1500],
  ['Δημαρχείο Αθηνών', [-672, -712], ['w768849988'], cityhall, 300],
  ['Σαρόγλειο Μέγαρο', [747, 84], ['w220892454'], saroglio, 1000],
  ['Δημοτική Αγορά Κυψέλης', [266, -2805], ['w210597787'], kypseli, 300],
  ['Βυζαντινό Μουσείο', [866, 45], ['w32260836', 'w32260844'], byzantine, 600],
  ['Ωδείο Αθηνών', [802, 224], ['r1231214'], conservatoire, 1000],
  ['Θέατρο Λυκαβηττού', [1078, -947], ['r3003516'], lycabettus, 2200],
  ['Γεννάδειος Βιβλιοθήκη', [1174, -525], ['w5471', 'w5434', 'w5440', 'w5462', 'w5460', 'w5466', 'w5468', 'w5455', 'w5453', 'w5465'], gennadius, 700],
  ...METRO,
  ...CORNERS,
];
// and houses that stood in what the map already has as a famous building: the tower of the winds
export const TWICE = [['r11199493', [-683, 145], 12]];

/** The same for the sheet of the southern suburbs, public/south. */
export const SOUTHERN = [
  ['Κωδωνοστάσιο Αγίας Φωτεινής', [-1509, 3109], ['w8939'], fotini, 2000],
  // the chimney of the fertiliser works in Δραπετσώνα, all that is left of them: about 120 m, and red and white, long faded
  ['Καμινάδα Λιπασμάτων', [-10402, 3503], ['w156275154'], stack(120, [CEMENT, CEMENT, CEMENT, 0xbab3a4, 0xd8d2c5, 0xb0584a, 0xd8d2c5, 0xb0584a, 0xd8d2c5, 0xb0584a, 0xd8d2c5, 0xb0584a], { lamps: true }), 6000],
  ['Καμινάδα Νέου Φαλήρου', [-5521, 2232], ['w204736279'], stack(32, [BRICK, BRICK, 0x905d48, 0x9f6a52, BRICK], { slim: 0.6, sides: 14 }), 1500],
  // their heights are guesses from how wide they are
  ['Δεξαμενές Μιχαλήνου', [-10230, 3045], ['w154425638', 'w154426452', 'w154936674', 'w154936675', 'w154936677'], vessels(tank), 1200],
  ['Δεξαμενές Δραπετσώνας', [-10410, 3165], ['w154967181', 'w154967186', 'w154967190', 'w203678028', 'w203678031', 'w203678032'], vessels(tank), 1200],
  ['Σιλό Δραπετσώνας', [-10410, 3160], ['w203678029', 'w203678030', 'w203678033', 'w203678035', 'w203678036', 'w203678037', 'w203678038', 'w203678039', 'w203678040'], vessels(silo), 1500],
  ['Σιλό Παλαιολόγου', [-10638, 3043], ['w155534889'], vessels(silo), 1500],
  ['Σιλό Περιφερειακής', [-10728, 2890], ['w203678034'], vessels(silo), 1500],
  ['Σιλό Κηφισού', [-5493, 2609], ['w194548442', 'w194548443'], vessels(silo), 1500],
  ['Αεριοφυλάκιο Κηφισού', [-5489, 2567], ['w194548444'], vessels(gasholder), 1200],
  ['Δεξαμενή νερού Δραπετσώνας', [-9987, 3298], ['w154936678'], vessels(cistern), 700],
  ['Δεξαμενές νερού Καρέα', [3352, 3370], ['w554847911', 'w554847912'], vessels(cistern), 1500],
  ['Δεξαμενή Βουλιαγμένης', [1039, 9034], ['w595773287'], vessels(tank), 700],
  ['Επιβατικός Σταθμός Αγίου Διονυσίου', [-8659, 3042], ['w4416'], terminal, 1500],
  ['Άγονη Γραμμή', [-8562, 3040], [], nameplate, 1500], // it stands on the water and takes nobody's place
  ...ELLINIKO,
  ...FALIRO,
];

export const number = (id) => Number(id.slice(1)) % 32749; // as the pieces keep it
/** The houses in a piece of the map as [style, levels, height, number, area, ...rings], in world metres. */
export function* houses(file, i, j) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(0), [, off, len] = JSON.parse(b.subarray(4, 4 + n)).s.bld || [0, 0, 0], at = b.byteOffset + 4 + n + off, B = new Int16Array(b.buffer.slice(at, at + len * 2)), ox = G.X0 + i * G.CHUNK, oz = G.Z0 + j * G.CHUNK;
  for (let p = 0; p < B.length; ) {
    const h = { style: B[p], levels: B[p + 1], height: B[p + 2] / 10, seed: B[p + 3], area: B[p + 4], rings: [] }, count = B[p + 5];
    p += 6;
    for (let r = 0; r < count; r++) { const m = B[p++], ring = []; for (let k = 0; k < m; k++, p += 3) ring.push([ox + B[p] / 50, oz + B[p + 1] / 50]); h.rings.push(ring); }
    yield h;
  }
}
/** The outlines of one building's parts, and which piece each is in. */
export function outlines(map, [x, z], ids) {
  const I = Math.floor((x - G.X0) / G.CHUNK), J = Math.floor((z - G.Z0) / G.CHUNK), found = [];
  for (const id of ids) {
    let best = null;
    for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) {
      const f = path.join(map, 'c', `${i}_${j}.bin`);
      if (fs.existsSync(f)) for (const h of houses(f, i, j)) if (h.seed === number(id)) { const c = mid(h.rings[0]), d = Math.hypot(c[0] - x, c[1] - z); if (d < (best?.d ?? 160)) best = { ...h, d, piece: `${i}_${j}` }; }
    }
    if (!best) throw new Error(`no house ${id} near ${x} ${z}`);
    found.push(best);
  }
  return found;
}

export function build(map, more = MORE, twice = TWICE, sheet = G.CENTRE) {
  const hb = fs.readFileSync(path.join(map, 'height.bin')), H = G.makeHeight(Float32Array.from(new Int16Array(hb.buffer.slice(hb.byteOffset, hb.byteOffset + hb.length)), (v) => v / 10), sheet);
  const far = fs.readFileSync(path.join(map, 'far.bin')), boxes = new Int16Array(far.buffer.slice(far.byteOffset, far.byteOffset + far.length)), list = [], gone = {}, skyline = [];
  const box = (k) => (sheet.at ? [0, 1].map((n) => boxes[k + n] / sheet.at[2] + sheet.at[n]) : [boxes[k] / 5, boxes[k + 1] / 5]); // each sheet counts in its own way
  for (const [name, at, ids, recipe, seen] of more) {
    const own = outlines(map, at, ids), pts = own.length ? own.flatMap((b) => b.rings[0]) : [at], span = (k) => { const v = pts.map((p) => p[k]); return Math.round((Math.min(...v) + Math.max(...v)) / 2); };
    const S = new Site(span(0), span(1)), hs = pts.map((p) => H(p[0], p[1])).sort((a, b) => a - b);
    // level with the higher part of its ground, so that no doorstep sinks into the slope
    Object.assign(S, { H, low: hs[0] + 0.14, y: hs[Math.floor(hs.length * 0.6)] + 0.14 });
    recipe(S, own.slice());
    for (const p of S.parts) p[4] = +p[4].toFixed(2); // which way a roof falls: no need for fourteen digits
    list.push({ name, x: S.x, z: S.z, y: +S.y.toFixed(2), win: 0, seen, parts: S.parts, signs: S.signs, solid: S.solid });
    for (const b of own) {
      // how much sky it takes from the street: the highest wall of any size on this outline
      const top = Math.max(...S.parts.filter((p) => p[2] !== 9).filter((p) => { const r = p[8][0], q = Array.from({ length: r.length / 2 }, (_, k) => [r[k * 2] / 100 + S.x, r[k * 2 + 1] / 100 + S.z]); return Math.abs(G.ringArea(q)) > 0.2 * Math.abs(G.ringArea(b.rings[0])) && within(mid(q), b.rings[0]); }).map((p) => (p[1] - p[3] / 2) / 100));
      (gone[b.piece] ??= []).push([b.seed, top > 0 ? Math.round(top) : 2]);
      // the grey boxes that stand for the town in the distance
      const c = [Math.min(...b.rings[0].map((p) => p[0])) + Math.max(...b.rings[0].map((p) => p[0])), Math.min(...b.rings[0].map((p) => p[1])) + Math.max(...b.rings[0].map((p) => p[1]))].map((v) => v / 2);
      for (let k = 0; k < boxes.length; k += 8) { const p = box(k); if (Math.hypot(p[0] - c[0], p[1] - c[1]) < 6 && within(p, b.rings[0])) skyline.push(k / 8); }
    }
  }
  for (const [id, at, high] of twice) { const [b] = outlines(map, at, [id]); (gone[b.piece] ??= []).push([b.seed, high]); }
  return { list, gone, skyline: [...new Set(skyline)].sort((a, b) => a - b) };
}
function within([x, z], ring) {
  let odd = false;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd; });
  return odd;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), centre = build(path.join(root, 'public/map')), south = build(path.join(root, 'public/south'), SOUTHERN, [], G.SOUTH), gone = { ...centre.gone, ...south.gone };
  for (const [name, { list }] of [['more', centre], ['more-south', south]]) fs.writeFileSync(path.join(root, `src/cities/athens/${name}.json`), JSON.stringify(list.map((l) => ({ ...l, parts: l.parts.map((p) => p.with(8, p[8].map(G.toSteps))) }))));
  fs.writeFileSync(path.join(root, 'src/cities/athens/gone.js'), `// Written by tools/more.mjs: the houses that famous buildings stand in for, by piece of the map: [number, height of the new one].\nexport const GONE = ${JSON.stringify(gone)};\n// and their boxes in far.bin, in that of the centre and in that of the south\nexport const FAR = ${JSON.stringify(centre.skyline)};\nexport const FAR_SOUTH = ${JSON.stringify(south.skyline)};\n`);
  for (const l of [...centre.list, ...south.list]) console.log(l.name, l.parts.length, 'parts', JSON.stringify(l.parts).length >> 10, 'kB');
  console.log('gone', JSON.stringify(gone), 'boxes', centre.skyline.join(' '), 'and in the south', south.skyline.join(' '));
}
