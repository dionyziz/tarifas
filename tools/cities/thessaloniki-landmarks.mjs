// The famous buildings of Thessaloniki. Written like those of Athens in ../famous.mjs: metres along (u) and out of (v) a wall.
// The outlines are the map's, and so are the heights where it has them. The rest is from what is written about the buildings, storeys and doors.
import { ARCHED, ARCHES, CONCRETE, GLASS, GLASSY, LOUVRE, MARBLE, NEO, OFFICE, PUNCHED, ROUGH, SHOP, SHUTTERS, SLABS, SLOTS, STONE, TILES, WHITE, circle, grow, palace, portico, range, rect, wing } from '../site.mjs';
import { balcony, crown, flag, gable, hoods } from '../centre.mjs';
import { across, dome, facing, light, out, rail } from '../more.mjs';
import { CORNERS } from './thessaloniki-corners.mjs';
import { TOWN } from './thessaloniki-town.mjs';
import { VILLAS } from './thessaloniki-villas.mjs';
import { GROUNDS } from './thessaloniki-grounds.mjs';
import { FLYOVER } from './thessaloniki-flyover.mjs';
import { AFLOAT } from './thessaloniki-sea.mjs';
import { arch, behind, corner, dice, gabled as roofed, lerp, mid, pace, ring, row, uv } from './shapes.mjs';

const IRON = 0x33363a, BRICK = 0xb0765a, PLASTER = 0xf0dfbd;
// ---------------------------------------------------------------- Aristotelous
/** What Ernest Hébrard drew for Aristotelous in 1918 and was built until the fifties: arcades on the street, windows in pairs, a gallery of small arches under the cornice.
    fronts: for every building the corners of its wall on the street, in order. */
const hebrard = (fronts, { bay = 4.5, low = 6.4 } = {}) => (S, own) => {
  S.flood = 0.5;
  own.forEach((b, k) => {
    const { at: marks, h, floors = 5, wall = PLASTER, trim = 0xf3ead4, tiles = 0xa9603f, pairs = 2, top = true, square } = fronts[k], R = b.rings[0], c = mid(R), line = [...new Set(marks.map((p) => corner(R, p)))], P = line.map((i) => R[i]), back = behind(R, line, 3.7);
    S.settle(P, 0.5);
    const H = (h - low - 0.4) / floors, gallery = top ? 1 : 0, y = low + 0.4;
    S.prism(back, 0, low, 0xcdbb96, { flood: 0.3 });
    S.prism(R, low, y + H * (floors - gallery), wall, { pat: [PUNCHED, bay / pairs, H], from: y, roof: 0xb4aca0 });
    if (top) S.prism(R, y + H * (floors - 1), h, wall, { pat: [ARCHED, bay / 3, H], from: y + H * (floors - 1), roof: 0xb4aca0 });
    S.prism(grow(R, 0.14), low + 0.05, low + 0.5, trim), S.prism(grow(R, 0.12), y + H * (floors - 1) - 0.25, y + H * (floors - 1) + 0.1, trim);
    // cornice on small brackets, and the edge of a tiled roof
    S.prism(grow(R, 0.32), h - 0.75, h - 0.35, trim, { pat: [SLOTS, 0.7, 0.4], from: h - 0.75, lit: 0 }), S.prism(grow(R, 0.85), h - 0.35, h, trim, { roof: 0xb4aca0 });
    // round the corner: a shop under an awning between two pillars, as everywhere in the centre
    for (const E of S.around(R)) if (E.L > 5 && !P.some((p, i) => i && Math.hypot((p[0] + P[i - 1][0]) / 2 - E.at(E.L / 2, 0)[0], (p[1] + P[i - 1][1]) / 2 - E.at(E.L / 2, 0)[1]) < 1)) {
      const n = Math.max(1, Math.round(E.L / 4.6)), w = E.L / n;
      for (let i = 0; i < n; i++) E.box(w * i + 0.5, w * (i + 1) - 0.5, -0.3, 0.1, 0.3, 3.7, 0x2a2622, { pat: [SHOP, (w - 1) / 2, 3.4], from: 0.3, lit: 0.9 }), E.box(w * i + 0.4, w * (i + 1) - 0.4, -0.1, 1.2, 3.7, 4.3, [0x7a2e2a, 0x2f4f46, 0xd9cfba, 0x33425a][(i + k) % 4], { shape: 3, rh: 0.5, dir: out(E), flood: 0.5 });
    }
    const at = pace(P, bay), pier = 0.95;
    for (let i = 1; i < P.length; i++) { const F = S.face(P[i - 1], P[i], c); F.box(-0.2, F.L + 0.2, -2.6, 0.95, h, h + 1.25, wall, { shape: 3, rh: 1.2, dir: out(F), roof: tiles }); }
    for (let i = 1; i < at.length; i++) {
      const F = S.face(at[i - 1], at[i], c), L = F.L, r = (L - pier) / 2, spring = low - 0.75 - r;
      F.box(-pier / 2, pier / 2, -0.85, 0, 0, low, wall, { pat: [SLABS, 1.2, 0.55] }), F.box(-pier / 2 - 0.08, pier / 2 + 0.08, -0.9, 0.07, spring - 0.3, spring, trim), F.box(-pier / 2 - 0.08, pier / 2 + 0.08, -0.9, 0.07, 0, 0.55, 0xc9bfa9);
      if (i === at.length - 1) F.box(L - pier / 2, L, -0.85, 0, 0, low, wall, { pat: [SLABS, 1.2, 0.55] });
      arch(F, L / 2, r, -0.8, -0.02, spring, low, wall), ring(F, L / 2, r, 0.36, -0.4, 0.06, spring, trim);
      // the shops at the back of the arcade
      F.box(0.35, L - 0.35, -3.9, -3.6, 0.35, low - 2.1, 0x2a2622, { pat: [SHOP, (L - 0.7) / 3, low - 2.45], from: 0.35, lit: 0.95 });
      // a long balcony over the arches, short ones above
      if (square && i % 3 === 2) balcony(F, 0.3, L - 0.3, low + 0.5, { out: 1, stone: true, col: trim });
      else if (i % 2) balcony(F, 0.5, L - 0.5, y + H + 0.05, { out: 0.85 });
      if (i % 2 === 0) balcony(F, 0.5, L - 0.5, y + H * 2 + 0.05, { out: 0.85 });
    }
  });
};
/** A front of that street, from corner a to corner b of its outline. */
const F = (at, h, o = {}) => ({ at, h, ...o });
const SEA = { square: true, floors: 6 };

// ---------------------------------------------------------------- Roman and Byzantine
/** The arch of Galerius, about 300: what is left are three of its eight pillars, with a large and a small arch between them. Marble with four rows of carved soldiers below, brick above. */
function kamara(S, [b]) {
  const P = b.rings[0], c = mid(P), A = S.face([949.6, 24.8], [934.2, 45.5], c), T = 5.7, B = S.face(A.at(A.L, -T), A.at(0, -T), c), L = A.L, brick = 0xc9977a, core = 0xcdb48f, marble = 0xd3ccbc, o = { pat: [ROUGH, 0.42, 0.11] }, r = dice(7);
  S.flood = 0.85;
  S.settle(P, 0.5);
  const small = [4, 7.9], large = [13, 20.5], V = [-T + 0.35, -0.35];
  // the pillars, brick with a rubble core where the skin is gone
  A.box(0, small[0], ...V, 0, 9.6, brick, o), A.box(small[1], large[0], ...V, 0, 13.2, brick, o), A.box(large[1], L, ...V, 0, 12.6, brick, o);
  A.box(0.3, small[0] - 0.5, V[0] + 0.4, V[1] - 0.4, 9.6, 10.3, core, { pat: [ROUGH, 0.7, 0.5] }), A.box(small[1] + 0.6, large[1] + 2.4, V[0] + 0.5, V[1] - 0.5, 13.2, 13.9, core, { pat: [ROUGH, 0.7, 0.5] }), A.box(large[1] - 0.4, L - 1.6, V[0] + 0.3, V[1] - 0.3, 12.6, 13.3, core, { pat: [ROUGH, 0.7, 0.5] });
  arch(A, (small[0] + small[1]) / 2, (small[1] - small[0]) / 2, ...V, 5.2, 9.4, brick, { n: 12 }), arch(A, (large[0] + large[1]) / 2, (large[1] - large[0]) / 2, ...V, 8.3, 13.2, brick, { n: 16 });
  for (const E of [A, B]) {
    const u = (x) => (E === A ? x : L - x);
    for (const [q, y, t] of [[large, 8.3, 0.75], [small, 5.2, 0.5]]) ring(E, (u(q[0]) + u(q[1])) / 2, (q[1] - q[0]) / 2, t, -0.5, -0.28, y, 0xd3a585, { n: 16 }), ring(E, (u(q[0]) + u(q[1])) / 2, (q[1] - q[0]) / 2 + t + 0.12, 0.35, -0.5, -0.32, y, 0xb78467, { n: 16 });
  }
  // the marble round the two large pillars: a plinth, four rows of figures between mouldings
  for (const [a, e] of [[small[1], large[0]], [large[1], L]]) {
    const q = A.quad(a, e, -T, 0), high = 9.3, row = 2.02;
    S.prism(grow(q, 0.25), 0, 0.75, 0xc4bcab, { pat: [SLABS, 1.3, 0.75] }), S.prism(q, 0.75, high, marble, { pat: [SLABS, 1.25, row], from: 1 });
    for (let k = 0; k < 5; k++) S.prism(grow(q, k ? 0.16 : 0.2), 0.75 + k * row, 0.75 + k * row + (k ? 0.24 : 0.4), k % 2 ? 0xdcd5c6 : 0xc9c1b1);
    for (const E of S.faces(q)) for (let k = 0; k < 4; k++) for (let x = 0.35 + r() * 0.2; x < E.L - 0.3; x += 0.42 + r() * 0.3) {
      const y = 0.75 + k * row + 0.32, tall = 1.12 + r() * 0.28, w = 0.2 + r() * 0.12, tone = [0xc8c0af, 0xddd6c8, 0xb9b09f][Math.floor(r() * 3)];
      if (r() < 0.14) { E.box(x - 0.1, x + 0.85, 0, 0.1, y + 0.35, y + 0.95, tone), E.box(x + 0.7, x + 0.95, 0, 0.12, y + 0.8, y + 1.35, tone), x += 0.7; continue; } // a horse
      E.box(x - w / 2, x + w / 2, 0, 0.09 + r() * 0.05, y, y + tall, tone), E.box(x - 0.09, x + 0.09, 0, 0.13, y + tall, y + tall + 0.21, tone);
      if (r() < 0.4) E.box(x + w / 2, x + w / 2 + 0.05, 0, 0.07, y, y + tall + 0.35, tone);
    }
  }
  S.prism(grow(A.quad(0, small[0], -T, 0), -0.1), 0, 1.1, 0xbfb29b, { pat: [SLABS, 1.2, 0.55] });
  S.solid.length = 0;
}
/** The Rotonda, 306: a drum of brick with walls six metres thick, two rows of arches in them, three steps of tiled roof, the altar room added on the east. */
function rotonda(S, [b, tomb]) {
  const c = [1029.4, -91.4], brick = 0xc39e80, pale = 0xd2b799, tile = 0xa9704f, o = { pat: [ROUGH, 0.5, 0.14] }, N = 40, r = 18.7;
  S.flood = 0.6;
  S.settle(b.rings[0], 0.45);
  const drum = (q, n = N) => circle(...c, q, n), E = S.around(drum(r, 16));
  S.prism(drum(r), 0, 12.6, brick, o), S.prism(drum(r + 0.18), 0, 1.2, 0xb9a68c, { pat: [ROUGH, 0.9, 0.5] });
  S.prism(drum(r + 0.45), 12.4, 12.8, pale, { pat: [SLOTS, 0.4, 0.4], from: 12.4, lit: 0 }), S.prism(drum(r + 0.6), 12.8, 15.4, tile, { shape: 6, rh: 2.5 });
  S.prism(drum(16.1), 13, 24.8, brick, o), S.prism(drum(16.4), 24.5, 24.95, pale, { pat: [SLOTS, 0.4, 0.45], from: 24.5, lit: 0 }), S.prism(drum(16.7), 24.95, 27.1, tile, { shape: 6, rh: 2.1 });
  S.prism(drum(6.6, 24), 25.4, 27.9, brick, o), S.prism(drum(7, 24), 27.9, 29.2, tile, { shape: 6, rh: 1.25 });
  // eight recesses all round: a large lunette over each, relieving arches of brick
  E.forEach((G, k) => {
    if (k % 2) return light(G, G.L / 2, 1.2, 8, 10, { frame: pale, rim: 0.4, v: 0.25 });
    light(G, G.L / 2, 4.2, 5.4, 9.8, { frame: 0xa7694e, rim: 0.7, v: 0.2, glass: 0x2c2c2a, bars: [0.7, 0.8], lit: 0.2 });
    light(G, G.L / 2, 2.6, 0.2, 3.6, { frame: 0xa7694e, rim: 0.5, v: 0.2, glass: k === 6 ? 0x4a2f22 : 0x9c7359, door: true });
  });
  S.around(drum(16.1, 16)).forEach((G, k) => k % 2 === 0 && light(G, G.L / 2, 1.8, 18, 21.4, { frame: 0xa7694e, rim: 0.45, v: 0.22, lit: 0.15 }));
  for (const [y, q] of [[4.6, r], [10.9, r], [16.4, 16.1], [22.8, 16.1]]) S.prism(drum(q + 0.07), y, y + 0.35, pale);
  // the altar room
  const A = S.face([1035, -73.4], [1044.9, -88.4], c), D = 11.5;
  roofed(S, A.quad(2.6, A.L - 2.6, -4, D), 0, 10.4, 3, brick, tile, across(A), o);
  const apse = A.at(A.L / 2, D);
  S.prism(circle(...apse, 6.1, 20), 0, 9.6, brick, o), S.prism(circle(...apse, 6.5, 20), 9.5, 12, tile, { shape: 6, rh: 2.4 });
  S.around(circle(...apse, 6.1, 10)).forEach((G) => light(G, G.L / 2, 1.5, 4, 7.4, { v: 0.32, frame: pale, rim: 0.3 }));
  for (const u of [3, A.L - 3]) A.box(u - 0.9, u + 0.9, D - 3, D + 5.2, 0, 6.6, 0xb39078, { shape: 3, rh: 4, dir: out(A), pat: [ROUGH, 0.6, 0.3] });
  if (tomb) wing(S, rect(tomb.rings[0]), { h: 4.4, floors: 1, wall: 0xc8b390, base: 0.3, roof: 1.6 });
}
/** The only minaret left whole in the city, 1591, beside the Rotonda: without its pointed hat, as it stands. */
function minaret(S, [b]) {
  const c = mid(b.rings[0]), stone = 0xcdbf9f, o = { pat: [SLABS, 0.8, 0.45] };
  S.flood = 0.7;
  const q = (r, n = 12) => circle(...c, r, n);
  S.prism(q(2.5, 8), 0, 6.4, 0xc2ab86, { pat: [ROUGH, 0.7, 0.35] }), S.prism(q(2.5, 8), 6.4, 8.6, 0xc2ab86, { shape: 6, rh: 2.1 });
  S.prism(q(1.55), 7, 25.6, stone, o);
  for (let k = 0; k < 4; k++) S.prism(q(1.65 + k * 0.22), 23.9 + k * 0.42, 24.32 + k * 0.42, 0xd8ccb0);
  S.prism(q(2.45), 25.58, 25.8, 0xd8ccb0), S.prism(q(2.42), 25.8, 26.8, 0xd3c6a8, { pat: [SLOTS, 0.35, 1], from: 25.8, lit: 0, holes: [q(2.26)] });
  S.prism(q(1.15), 25.6, 32.6, stone, o), S.prism(q(1.3), 32.4, 32.75, 0xd8ccb0), S.prism(q(1.05), 32.7, 34.6, 0x9a9c98, { shape: 6, rh: 1.85 });
}

/** The White Tower, 15th century: 27 m of rough grey stone, battlements on corbels, a small round house on top with the flag. Tiny windows climb with the stairs inside, larger ones look out of the six rooms. */
function whiteTower(S) {
  const c = [649.8, 685.5], stone = 0xd9ccb4, dark = 0xb7a88f, N = 48, o = { pat: [ROUGH, 0.62, 0.3] }, q = (r, n = N) => circle(...c, r, n), hole = 0x23201c;
  S.flood = 1;
  const at = (y) => lerp(11.45, 11.05, y / 26);
  S.skin([-1.5, 13, 26].map((y) => q(at(y)).map(([x, z]) => [x, y, z])), stone, { smooth: true });
  S.prism(q(11.5), 0, 1.1, dark, o);
  // courses of flatter stone all round, hardly seen
  for (const y of [5.6, 10.4, 15.1, 19.8]) S.prism(q(at(y) + 0.05), y, y + 0.22, 0xcbbda3);
  S.prism(q(11.15), 25.2, 26.4, stone);
  const teeth = (r, n, y0, y1, w, t) => { for (let k = 0; k < n; k++) { const a = ((k + 0.5) / n) * 2 * Math.PI, d = [Math.cos(a), Math.sin(a)], F = S.face([c[0] + d[0] * r - d[1] * w / 2, c[1] + d[1] * r + d[0] * w / 2], [c[0] + d[0] * r + d[1] * w / 2, c[1] + d[1] * r - d[0] * w / 2], c); F.box(0, w, -t, 0, y0, y1, stone, { pat: [SLABS, 0.7, 0.4], flood: 1 }), F.box(-0.04, w + 0.04, -t - 0.04, 0.04, y1, y1 + 0.14, 0xe4d9c3); } };
  // the corbels under the battlements
  for (let k = 0; k < 60; k++) { const a = (k / 60) * 2 * Math.PI, d = [Math.cos(a), Math.sin(a)], F = S.face([c[0] + d[0] * 11.65 - d[1] * 0.2, c[1] + d[1] * 11.65 + d[0] * 0.2], [c[0] + d[0] * 11.65 + d[1] * 0.2, c[1] + d[1] * 11.65 - d[0] * 0.2], c); F.box(0, 0.4, -0.7, 0, 25.3, 26.3, dark); }
  S.prism(q(11.75), 26.3, 27.5, stone, { ...o, holes: [q(11.05)] }), S.prism(q(11.1), 26, 26.5, 0xb9ad98), teeth(11.75, 36, 27.5, 29, 1.25, 0.6);
  S.prism(q(6, 32), 26.4, 30.4, stone, o), S.prism(q(6.35, 32), 30.2, 31, stone, { holes: [q(5.7, 32)] }), S.prism(q(6, 32), 30, 30.4, 0xb9ad98), teeth(6.35, 24, 31, 32, 0.95, 0.5);
  // windows: a spiral of slits, and those of the rooms with a frame of dark stone
  const on = (a, y, w, h, frame) => { const F = facing(c, at(y) / Math.cos(Math.PI / 40), 40, { n: [Math.cos(a), Math.sin(a)] }), G = S.face(F[39], F[0], c); if (frame) G.box(G.L / 2 - w / 2 - 0.2, G.L / 2 + w / 2 + 0.2, -0.3, 0.1, y - 0.2, y + h + 0.22, 0xc7b89c); G.box(G.L / 2 - w / 2, G.L / 2 + w / 2, -0.3, frame ? 0.13 : 0.08, y, y + h, hole, { flood: 0.1 }); };
  for (let k = 0; k < 24; k++) on(0.4 + k * 0.52, 2.6 + k * 0.93, 0.28, 0.95);
  for (let f = 0; f < 5; f++) for (let k = 0; k < 6; k++) on((k / 6) * 6.283 + f * 0.35 + 0.2, 4.4 + f * 4.4, 0.62, 1.05, true);
  // the four little cages of stone from which hot oil was poured
  for (const [a, y] of [[2.36, 17.6], [3.9, 21.4], [5.5, 17.6], [0.8, 21.4]]) { const d = [Math.cos(a), Math.sin(a)], F = S.face([c[0] + d[0] * 11 - d[1], c[1] + d[1] * 11 + d[0]], [c[0] + d[0] * 11 + d[1], c[1] + d[1] * 11 - d[0]], c); F.box(0.2, 1.8, -0.5, 1, y, y + 1.9, stone, o), F.box(0.1, 1.9, -0.5, 1.1, y + 1.9, y + 2.5, 0xc2b398, { shape: 3, rh: 0.55, dir: out(F) }); for (const u of [0.35, 1.65]) F.box(u - 0.14, u + 0.14, -0.5, 0.8, y - 0.7, y, dark); F.box(0.85, 1.15, 0.9, 1.05, y + 0.7, y + 1.3, hole); }
  // the door looks away from the sea
  const a = -2.2, d = [Math.cos(a), Math.sin(a)], F = S.face([c[0] + d[0] * 11.2 - d[1] * 2, c[1] + d[1] * 11.2 + d[0] * 2], [c[0] + d[0] * 11.2 + d[1] * 2, c[1] + d[1] * 11.2 - d[0] * 2], c);
  F.box(0.4, 3.6, -0.5, 0.35, 0, 4.4, 0xcdbfa4, { pat: [SLABS, 0.8, 0.45] }), light(F, 2, 1.7, 0.1, 3, { v: 0.35, frame: 0xe9dfca, rim: 0.3, door: true, glass: 0x3a2a1d }), F.box(1.1, 2.9, 0.3, 0.42, 3.5, 4.1, 0xefe8d8);
  flag({ S, box: (...x) => S.face([c[0] - 1, c[1]], [c[0] + 1, c[1]], [c[0], c[1] + 1]).box(...x) }, 1, 0, 30.4, 'gr', 6);
}

// ---------------------------------------------------------------- churches
/** A church of brick in the manner of the 11th to the 14th century. F: its west wall. All measured from there: u along, v (negative) into it.
    body: [u0, u1, depth, eaves, height of the roof]; cross: [u, v, half width of the arms, their eaves, gable]; domes: [u, v, r, base, drum, dome]; apses: [u, r, height] */
function byzantine(S, F, { body, cross, domes, apses = [], wall = 0xc89a72, tile = 0xa86f50, pale = 0xdcc3a0, trim = 0xa87353, porch, pat = [ROUGH, 0.4, 0.13], rows = 2, doors = 3 }) {
  const [u0, u1, D, h, rh] = body, o = { pat }, q = F.quad(u0, u1, -D, 0), sides = S.faces(q);
  S.prism(grow(q, 0.12), 0, 0.7, 0xb7a68c, { pat: [ROUGH, 0.7, 0.35] }), S.prism(q, 0, h, wall, o), S.prism(grow(q, 0.3), h - 0.05, h + 0.2, pale, { pat: [SLOTS, 0.35, 0.25], from: h - 0.05, lit: 0 }), S.prism(grow(q, 0.45), h + 0.2, h + 0.2 + rh, tile, { shape: 2, rh: rh - 0.05 });
  if (cross) {
    const [u, v, a, y, g] = cross;
    roofed(S, F.quad(u - a, u + a, -D + 0.2, -0.2), h - 1, y, g, wall, tile, across(F), o), roofed(S, F.quad(u0 + 0.2, u1 - 0.2, v - a, v + a), h - 1, y, g, wall, tile, across(F, 90), o);
  }
  for (const [u, v, r, y, drum, high] of domes) {
    const Q = facing(F.at(u, v), r, 8, F);
    dome(S, Q, y, drum, high, { wall, trim: pale, tiles: tile, side: (r * 0.7654) / 1, round: 24, cross: r > 1.6 ? 1.1 : 0.8 });
    if (r > 1.4) for (const p of Q) S.prism(circle(...p, 0.16, 6), y, y + drum, pale);
  }
  for (const [u, r, y] of apses) { const Q = circle(...F.at(u, -D), r, 14); S.prism(Q, 0, y, wall, o), S.prism(grow(Q, 0.25), y - 0.05, y + r * 0.42, tile, { shape: 6, rh: r * 0.4 }); S.around(facing(F.at(u, -D), r + 0.02, 10, { n: [-F.n[0], -F.n[1]] })).forEach((G) => G.n[0] * F.n[0] + G.n[1] * F.n[1] < -0.55 && light(G, G.L / 2, r * 0.36, y * 0.42, y * 0.78, { frame: trim, rim: 0.14 })); }
  for (const E of sides) {
    const n = Math.max(2, Math.round(E.L / 3.1)), front = E.n[0] * F.n[0] + E.n[1] * F.n[1] > 0.9;
    // blind arches of brick, windows in them, doors in front
    for (let k = 0; k < rows; k++) row(E, n, 0.85, h * (k + 0.42) / rows, h * (k + 0.82) / rows, { frame: trim, rim: 0.3 });
    if (front) { for (let k = 0; k < doors; k++) light(E, E.L * (k + 0.5) / doors, k === (doors - 1) / 2 ? 1.7 : 1.2, 0.1, k === (doors - 1) / 2 ? 3 : 2.5, { frame: MARBLE, rim: 0.25, door: true, glass: 0x4a2f22, v: 0.05 }); }
  }
  if (porch) roofed(S, F.quad(u0 + (u1 - u0) / 2 - porch, u0 + (u1 - u0) / 2 + porch, -0.2, 2.6), 0, 3.4, 1.2, wall, tile, out(F), o);
}
/** Our Lady of the coppersmiths, 1028: all of brick, three domes, two storeys of arches. */
function chalkeon(S) {
  S.flood = 0.7;
  const F = S.face([249.3, -487], [243.4, -479.3], [253, -478]), at = (p) => uv(F, p), [u, v] = at([253.8, -477.4]);
  byzantine(S, F, { body: [0, F.L, 12, 6.2, 0.9], cross: [u, v, 1.9, 8.6, 1.2], domes: [[u, v, 2.1, 9.2, 3.4, 1.9], [...at([249.8, -483.9]), 1.6, 6.4, 3, 1.4], [...at([246.3, -479.6]), 1.6, 6.4, 3, 1.4]], apses: [[u, 2.2, 6], [u - 3.2, 1.35, 4.6], [u + 3.2, 1.35, 4.6]], wall: 0xd6a57c });
}
/** The Holy Apostles, 1310: the finest brickwork of the city, five domes, an open gallery in front. */
function apostles(S) {
  S.flood = 0.7;
  const F = S.face([-279, -1146], [-270.5, -1131], [-265, -1142]), L = F.L;
  byzantine(S, F, { body: [0, L, 17, 5.6, 1], cross: [L / 2, -9, 2, 8.4, 1.2], domes: [[L / 2, -9, 2.2, 9, 3.6, 1.9], [2.6, -4, 1.45, 6, 2.6, 1.3], [L - 2.6, -4, 1.45, 6, 2.6, 1.3], [2.6, -14, 1.45, 6, 2.6, 1.3], [L - 2.6, -14, 1.45, 6, 2.6, 1.3]], apses: [[L / 2, 2.3, 6.4], [L / 2 - 4, 1.4, 4.8], [L / 2 + 4, 1.4, 4.8]], wall: 0xd8a985 });
  // the gallery: three arches between the doors, on white columns
  for (const u of [L * 0.32, L * 0.5, L * 0.68]) F.columns([u - 1.25, u + 1.25], 0.05, 0.18, 0.4, 3.2, MARBLE, 8);
}
/** The prophet Elijah, 14th century, on a rise above Olympou: tall drums, pale bands of stone in the brick. */
function elijah(S) {
  S.flood = 0.7;
  const c = [666, -936], F = S.face([656, -951], [651.5, -937.5], c), L = F.L;
  byzantine(S, F, { body: [0, L, 19, 6.4, 1], cross: [L / 2, -10.5, 2.2, 9.6, 1.3], domes: [[L / 2, -10.5, 2.5, 10.4, 4, 2.1], [2.4, -3.4, 1.4, 6.8, 2.8, 1.3], [L - 2.4, -3.4, 1.4, 6.8, 2.8, 1.3], [2.4, -16.4, 1.4, 6.8, 2.8, 1.3], [L - 2.4, -16.4, 1.4, 6.8, 2.8, 1.3]], apses: [[L / 2, 2.4, 6.6], [L / 2 - 4.4, 1.5, 5], [L / 2 + 4.4, 1.5, 5]], wall: 0xd4ab86, pat: [ROUGH, 0.5, 0.24] });
  for (const G of S.faces(F.quad(0, L, -19, 0))) for (const y of [1.6, 3.2, 4.8]) G.box(0, G.L, -0.1, 0.05, y, y + 0.3, 0xe6d8be);
}
/** Saint Sophia, 8th century: a cube of ochre plaster and brick under a wide low dome of lead, among palms. */
function sophia(S, [b]) {
  const c = [532, -33], F = S.face([505.7, -30.1], [524.5, -58.2], c), L = F.L, D = 33.4, wall = 0xe0c199, brick = 0xb98563, tile = 0xa9704f, lead = 0x8f9c95, [u, v] = uv(F, [536, -30]);
  S.flood = 0.65;
  S.prism(b.rings[0], 0, 9.4, wall, { flood: 0.65 }), S.prism(grow(b.rings[0], 0.12), 0, 0.9, 0xb9a88d, { pat: [ROUGH, 0.8, 0.4] });
  const q = F.quad(0, L, -D, 0);
  S.prism(grow(q, 0.3), 9.2, 9.5, brick), S.prism(grow(q, 0.45), 9.5, 11.6, tile, { shape: 2, rh: 2 });
  // the arms of the cross, the square under the dome with its cut corners, the low drum, the dome
  roofed(S, F.quad(u - 6.4, u + 6.4, -D + 0.4, -0.3), 9, 12.4, 2, wall, tile, across(F)), roofed(S, F.quad(0.6, L - 0.6, v - 6.2, v + 6.2), 9, 12.4, 2, wall, tile, across(F, 90));
  const base = F.quad(u - 8.1, u + 8.1, v - 8.1, v + 8.1);
  S.prism(base, 12, 17, wall), S.prism(grow(base, 0.25), 16.8, 17.1, brick, { pat: [SLOTS, 0.4, 0.3], from: 16.8, lit: 0 }), S.prism(grow(base, 0.35), 17.1, 18.1, tile, { shape: 2, rh: 0.95 });
  const Q = facing(F.at(u, v), 7.3, 16, F);
  S.prism(Q, 17, 19.6, wall), S.around(Q).forEach((G) => light(G, G.L / 2, 1.05, 17.7, 19.2, { frame: brick, rim: 0.2 })), S.prism(grow(Q, 0.3), 19.5, 19.8, brick);
  S.prism(circle(...F.at(u, v), 7.35, 36), 19.8, 23.2, lead, { shape: 5, rh: 3.35, flood: 0.9 }), S.prism(circle(...F.at(u, v), 0.5, 8), 23, 23.7, lead), S.prism(circle(...F.at(u, v), 0.06, 4), 23.6, 25.2, 0xd8c68a), S.prism(F.quad(u - 0.45, u + 0.45, v - 0.05, v + 0.05), 24.5, 24.62, 0xd8c68a);
  // apses
  for (const [p, r, h] of [[[550.4, -21.3], 5, 9.6], [[556.3, -29.4], 2.4, 7.4], [[543, -12.4], 2.6, 7.4]]) { const A = circle(...p, r, 18); S.prism(A, 0, h, wall), S.prism(grow(A, 0.3), h - 0.1, h + r * 0.4, tile, { shape: 6, rh: r * 0.38 }); S.around(facing(p, r + 0.03, 9, { n: [-F.n[0], -F.n[1]] })).forEach((G) => light(G, G.L / 2, Math.min(1.1, G.L * 0.45), h * 0.45, h * 0.82, { frame: brick, rim: 0.2 })); }
  // two rows of windows in arches of brick; the door in front
  for (const E of S.faces(q)) {
    const front = E.n[0] * F.n[0] + E.n[1] * F.n[1] > 0.9, back = E.n[0] * F.n[0] + E.n[1] * F.n[1] < -0.9;
    if (back) continue;
    row(E, 9, 1.35, 5.7, 8, { frame: brick, rim: 0.32 });
    if (!front) row(E, 7, 1.5, 1.2, 3.8, { frame: brick, rim: 0.32 });
    else { row(E, 9, 1.5, 0.9, 3.6, { frame: brick, rim: 0.34 }); light(E, L / 2, 2.6, 0.1, 3.9, { v: 0.12, frame: MARBLE, rim: 0.4, door: true, glass: 0x4a2f22 }); }
    for (const x of [L / 2 - 6.4, L / 2 + 6.4]) E.box(x - 0.45, x + 0.45, -0.2, 0.35, 0, 9.2, wall);
  }
  for (const E of S.faces(F.quad(u - 6.4, u + 6.4, -D + 0.4, -0.3)).filter((_, k) => k % 2 === 0)) row(E, 3, 1.4, 10.4, 12.4, { frame: brick, rim: 0.28 });
}
/** Saint Demetrius, the patron: a basilica with five aisles, 5th century, rebuilt after the fire of 1917. Stone with bands of brick, the nave high above the rest, a tower at each end of the front. */
function demetrius(S, [b]) {
  const c = [600, -695], F = S.face([568.9, -699.8], [586.5, -727.7], c), L = F.L, wall = 0xdccbb0, brick = 0xb47d5e, tile = 0xa86d4e, D = 52, o = { pat: [ROUGH, 0.55, 0.28] }, band = (q, ys) => ys.forEach((y) => S.prism(grow(q, 0.05), y, y + 0.32, brick));
  S.flood = 0.65;
  S.settle(b.rings[0], 0.5);
  const all = F.quad(0.2, L - 0.2, -D + 14, -4.6), m = L / 2;
  // outer aisles, inner aisles with galleries, the nave
  S.prism(all, 0, 7.4, wall, o), band(all, [1.6, 3.4, 5.2]);
  for (const [a, e, y0, y1, w] of [[0, 6.4, 7.4, 9.4, 1], [6.4, 11.2, 10.6, 12.8, 1]]) for (const s of [0, 1]) { const [p, r] = s ? [L - e, L - a] : [a, e], G = F.quad(p, r, -D + (a ? 10 : 14), -4.8); S.prism(G, 0, y1, wall, { shape: 3, rh: y1 - y0, dir: (across(F) + (s ? 0 : 180)) % 360, roof: tile, ...o }); }
  const nave = F.quad(11.2, L - 11.2, -D + 2, -4.8);
  roofed(S, nave, 0, 17.4, 3.4, wall, tile, across(F), o), band(nave, [13.6, 16.6]);
  for (const E of S.faces(nave).filter((_, k) => k % 2)) row(E, 13, 1.5, 14.2, 16.4, { frame: brick, rim: 0.3 });
  for (const s of [0, 1]) { const E = S.face(F.at(s ? L - 11.2 : 11.2, -5), F.at(s ? L - 11.2 : 11.2, -D + 10), F.at(m, -20)), G = S.face(F.at(s ? L - 6.4 : 6.4, -5), F.at(s ? L - 6.4 : 6.4, -D + 14), F.at(m, -20)), H = S.face(F.at(s ? L - 0.2 : 0.2, -5), F.at(s ? L - 0.2 : 0.2, -D + 14), F.at(m, -20)); row(G, 11, 1.4, 8.6, 10.2, { frame: brick, rim: 0.28 }), row(H, 10, 1.7, 2.2, 5.4, { frame: brick, rim: 0.34 }); void E; }
  // the transept, and the round altar
  const T = F.quad(-4, L + 4, -D - 1.6, -D + 14.6);
  S.prism(T, 0, 9.6, wall, o), band(T, [1.6, 3.4, 5.2, 7]), S.prism(grow(T, 0.4), 9.5, 11.6, tile, { shape: 2, rh: 2 }), roofed(S, F.quad(4, L - 4, -D - 1, -D + 12), 9, 14.6, 3, wall, tile, across(F, 90), o);
  for (const E of S.faces(T)) row(E, Math.round(E.L / 3.6), 1.4, 4.4, 7.4, { frame: brick, rim: 0.3 });
  const A = circle(...F.at(m, -D - 1), 6, 20); S.prism(A, 0, 11, wall, o), band(A, [1.6, 3.4, 5.2, 7, 8.8]), S.prism(grow(A, 0.35), 10.9, 13.4, tile, { shape: 6, rh: 2.4 });
  S.around(facing(F.at(m, -D - 1), 6.05, 14, { n: [-F.n[0], -F.n[1]] })).forEach((G) => light(G, G.L / 2, 1.3, 4.6, 8.4, { frame: brick, rim: 0.28 }));
  // the front: a low porch with a row of arches, the big window over it, the two towers
  const P = F.quad(5, L - 5, -5, 0);
  S.prism(P, 0, 8.2, wall, { shape: 3, rh: 1.7, dir: out(F), roof: tile, ...o }), band(F.quad(5, L - 5, -4.9, 0), [1.6, 3.4, 5.2]);
  row(F, 9, 1.35, 4, 5.9, { from: 5.5, to: L - 5.5, frame: brick, rim: 0.28 });
  for (const [u, w, h] of [[m, 2.2, 3.4], [m - 6.5, 1.7, 2.9], [m + 6.5, 1.7, 2.9]]) light(F, u, w, 0.1, h, { v: 0.06, frame: MARBLE, rim: 0.36, door: true, glass: 0x4f3424 });
  const N = S.face(F.at(11.2, -4.8), F.at(L - 11.2, -4.8), c);
  row(N, 3, 1.7, 10.2, 15.2, { from: N.L / 2 - 3.6, to: N.L / 2 + 3.6, frame: brick, rim: 0.36 }), light(N, N.L / 2, 1.3, 16.8, 18.4, { frame: brick, rim: 0.28 });
  for (const u of [0, L - 5.2]) { const t = F.quad(u, u + 5.2, -5.4, 0.3); S.prism(t, 0, 13.4, wall, o), band(t, [1.6, 3.4, 5.2, 7, 8.8, 10.6]), S.prism(grow(t, 0.4), 13.3, 15.4, tile, { shape: 6, rh: 2 }); for (const E of S.faces(t)) light(E, E.L / 2 - 0.7, 0.9, 10.9, 12.7, { frame: brick, rim: 0.2 }), light(E, E.L / 2 + 0.7, 0.9, 10.9, 12.7, { frame: brick, rim: 0.2 }), light(E, E.L / 2, 0.8, 5.8, 7.6, { frame: brick, rim: 0.2 }); }
}
/** Acheiropoietos, about 450: a long basilica of brick, its galleries lit by rows of arches. */
function basilica(S, [b]) {
  const c = [612, -276], F = S.face([583.1, -277.2], [601, -303], c), L = F.L, D = 45, wall = 0xcba584, brick = 0xb57c5c, tile = 0xa86d4e, o = { pat: [ROUGH, 0.42, 0.14] }, m = L / 2;
  S.flood = 0.55;
  S.prism(F.quad(0, L, -D, 0), 0, 9.6, wall, o);
  for (const s of [0, 1]) { const [p, r] = s ? [L - 8.2, L + 0.3] : [-0.3, 8.2]; S.prism(F.quad(p, r, -D - 0.2, -5), 9.4, 12, wall, { shape: 3, rh: 2.4, dir: (across(F) + (s ? 0 : 180)) % 360, roof: tile }); }
  roofed(S, F.quad(8.2, L - 8.2, -D + 0.2, -5), 9, 13.8, 3, wall, tile, across(F), o), S.prism(F.quad(-0.3, L + 0.3, -5.2, 0.3), 9.5, 11, wall, { shape: 3, rh: 1.4, dir: out(F), roof: tile });
  for (const E of S.faces(F.quad(0, L, -D, 0))) { const n = Math.round(E.L / 3.3); row(E, n, 1.8, 5.9, 8.5, { frame: brick, rim: 0.4 }), row(E, n, 1.7, 1.2, 3.8, { frame: brick, rim: 0.4 }); }
  row(S.face(F.at(8.2, -5), F.at(L - 8.2, -5), c), 3, 1.6, 11.2, 13.4, { frame: brick, rim: 0.3 });
  light(F, m, 2.2, 0.1, 3.4, { v: 0.1, frame: MARBLE, rim: 0.4, door: true, glass: 0x4a2f22 });
  const A = circle(...F.at(m, -D), 6.6, 20); S.prism(A, 0, 9.4, wall, o), S.prism(grow(A, 0.35), 9.3, 11.8, tile, { shape: 6, rh: 2.4 }), S.around(facing(F.at(m, -D), 6.65, 12, { n: [-F.n[0], -F.n[1]] })).forEach((G) => light(G, G.L / 2, 1.5, 4.6, 7.8, { frame: brick, rim: 0.3 }));
}
/** The cathedral of Saint Gregory Palamas, 1891-1914, Ernst Ziller and Xenophon Paionidis: yellow plaster, red bands, one big dome and four small ones on turrets. */
function palamas(S, [b]) {
  const c = [285.5, 177.2], wall = 0xf0d6a2, red = 0xb5694a, tile = 0xa8583a, R = b.rings[0];
  S.flood = 0.6;
  S.prism(grow(R, 0.15), 0, 1.1, 0xc9bda6, { pat: [SLABS, 1.2, 0.5] }), S.prism(R, 0, 10.4, wall);
  for (const y of [2.6, 4.2, 5.8, 7.4, 9]) S.prism(grow(R, 0.05), y, y + 0.3, red);
  S.prism(grow(R, 0.35), 10.2, 10.6, WHITE, { roof: tile });
  // four gabled arms towards the streets
  const F = S.face([270.5, 173.3], [281.2, 162.8], c), at = R.map((p) => uv(F, p)), [u, v] = uv(F, c), most = (k) => [Math.min(...at.map((q) => q[k])) + 0.6, Math.max(...at.map((q) => q[k])) - 0.6];
  roofed(S, F.quad(u - 5.4, u + 5.4, ...most(1)), 10, 13.6, 2.8, wall, tile, across(F)), roofed(S, F.quad(...most(0), v - 5.4, v + 5.4), 10, 13.6, 2.8, wall, tile, across(F, 90));
  for (const G of S.around(R)) if (G.L > 7) { const n = Math.round(G.L / 3); row(G, n, 1.3, 6.2, 8.8, { frame: WHITE, rim: 0.25 }), row(G, n, 1.3, 1.7, 4.1, { frame: WHITE, rim: 0.25 }), light(G, G.L / 2, 2.2, 0.6, 4.6, { v: 0.12, frame: WHITE, rim: 0.4, door: true, glass: 0x4a2f22 }); }
  for (const G of [...S.faces(F.quad(u - 5.4, u + 5.4, ...most(1))), ...S.faces(F.quad(...most(0), v - 5.4, v + 5.4))]) if (G.L < 11) light(G, G.L / 2, 2.8, 11, 14, { frame: WHITE, rim: 0.3 });
  for (const p of [[272.3, 176.3], [283.8, 164.4], [299.4, 179.9], [287.5, 192.1]]) { const Q = facing(p, 2.2, 8, F); S.prism(Q, 0, 13.4, wall), S.prism(grow(Q, 0.25), 13.2, 13.6, WHITE); for (const y of [10.9, 12.1]) S.prism(grow(Q, 0.04), y, y + 0.3, red); dome(S, Q, 13.6, 3.6, 2, { wall, tiles: tile, side: 1.68, cross: 1 }); }
  const Q = facing(c, 7.2, 12, F);
  S.prism(Q, 10, 16, wall), S.prism(grow(Q, 0.3), 15.8, 16.1, WHITE), dome(S, Q, 16.1, 4.6, 6.4, { wall, tiles: tile, side: 1.86, lit: 0.4, cross: 2, round: 36 }), S.prism(grow(Q, 0.05), 17, 17.3, red), S.prism(grow(Q, 0.05), 19.6, 19.9, red);
  const A = circle(297.3, 189.7, 3.2, 16); S.prism(A, 0, 9, wall), S.prism(grow(A, 0.25), 8.9, 11.4, tile, { shape: 5, rh: 2.4 });
}
/** A Turkish bath: walls of stone and brick, and domes with small round eyes of glass. domes: [x, z, r, height of its foot] */
const hammam = ({ h = 6.2, domes, wall = 0xc4a383, tile = 0xb07a5b, door }) => (S, [b]) => {
  const R = b.rings[0], c = mid(R), o = { pat: [ROUGH, 0.6, 0.24] };
  S.flood = 0.55;
  S.settle(R, 0.5);
  S.prism(R, 0, h, wall, { ...o, roof: 0xa08a72 }), S.prism(grow(R, 0.3), h - 0.1, h + 0.25, 0xd6c3a4, { roof: 0xa08a72 });
  for (const y of [1.4, 2.8, 4.2]) S.prism(grow(R, 0.03), y, y + 0.26, 0xb07a5b);
  for (const [x, z, r, y] of domes) {
    const Q = circle(x, z, r * 1.06, 8), rise = r * 0.72;
    if (r > 2.4) S.prism(Q, h, y, wall, o), S.prism(grow(Q, 0.2), y - 0.1, y + 0.15, 0xd6c3a4);
    S.prism(circle(x, z, r, 24), y, y + rise, tile, { shape: 5, rh: rise });
    const eyes = r > 5 ? 3 : r > 2.4 ? 2 : 1;
    for (let k = 0; k < eyes; k++) for (let i = 0, n = 5 + k * 3; i < n; i++) { const t = 1.25 - k * 0.32, a = (i / n) * 6.283 + k * 0.4, e = [x + Math.cos(a) * Math.cos(t) * r, z + Math.sin(a) * Math.cos(t) * r], g = y + rise * Math.sin(t); S.prism(circle(...e, 0.2, 6), g - 0.15, g + 0.1, 0x39443f, { flood: 0.9 }); }
  }
  for (const E of S.around(R)) if (E.L > 7) row(E, Math.round(E.L / 4), 0.7, h * 0.52, h * 0.78, { frame: tile, rim: 0.24 });
  if (door) { const E = S.around(R).sort((p, q) => Math.hypot(...p.at(p.L / 2, 0).map((x, i) => x - door[i])) - Math.hypot(...q.at(q.L / 2, 0).map((x, i) => x - door[i])))[0]; light(E, E.L / 2, 2, 0.1, 3.6, { v: 0.1, frame: MARBLE, rim: 0.7, door: true, glass: 0x4a3323 }), light(E, E.L / 2, 3, 3.6, 5.2, { frame: 0xb07a5b, rim: 0.3, door: true, glass: 0xd8c6a4 }); }
  void c;
};

// ---------------------------------------------------------------- the fair, and what is modern
/** The tower of ΟΤΕ in the fairground, 1966: a mast of 76 m that gets thinner, three round decks on it, the top one turning; aerials above. */
function ote(S, [b]) {
  const c = mid(b.rings[0]), white = 0xe4e2da, grey = 0xb9b9b4, q = (r, n = 28) => circle(...c, r, n);
  S.flood = 0.55;
  S.prism(q(8.3), 0, 0.5, 0xbdb7aa);
  S.prism(q(7.2), 5.4, 11.4, grey, { pat: [GLASS, 1.5, 2.6], from: 6.2, lit: 0.5 });
  const deck = (r, y0, y1, o = {}) => {
    S.prism(q(r - 0.7), y0 + 0.55, y1 - 0.55, 0x2c3a44, { pat: [GLASS, 1.3, y1 - y0 - 1.1], from: y0 + 0.55, lit: 0.85, ...o });
    S.prism(q(r - 0.9), y0 - 0.55, y0 + 0.1, grey, { shape: 0 }), S.prism(q(r), y0, y0 + 0.7, white, { flood: 0.8 }), S.prism(q(r), y1 - 0.65, y1, white, { flood: 0.8 });
    S.prism(q(r - 0.25), y1, y1 + 1, IRON, { pat: [SLOTS, 0.3, 1], from: y1, lit: 0, holes: [q(r - 0.4)] });
  };
  S.prism(q(7.4), 5.2, 6, white), S.prism(q(7.4), 10.9, 11.5, white);
  for (const G of S.around(q(6.6, 8))) G.box(-0.22, 0.22, -0.4, 0, 0, 5.4, white);
  deck(4.8, 29.6, 35), deck(7.4, 40, 45.4);
  // the mast: a round core between eight ribs
  const at = (y) => lerp(2.9, 0.75, y / 62);
  S.skin([0, 12, 29, 45, 62].map((y) => q(at(y) * 0.86, 16).map(([x, z]) => [x, y, z])), grey, { smooth: true, whole: true });
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * 2 * Math.PI, d = [Math.cos(a), Math.sin(a)], w = [-d[1] * 0.16, d[0] * 0.16];
    S.skin([0, 30, 62].map((y) => { const R = at(y) * 1.16, n = at(y) * 0.6; return [[n, 1], [R, 1], [R, -1], [n, -1]].map(([e, s]) => [c[0] + d[0] * e + w[0] * s, y, c[1] + d[1] * e + w[1] * s]); }), white, { whole: true, flood: 0.75 });
  }
  for (const [y, r] of [[48.5, 2.7], [52, 2.5], [55.5, 2.3], [59, 2.1]]) S.prism(q(r, 14), y, y + 0.25, white), S.prism(q(r, 14), y + 0.25, y + 1.2, IRON, { pat: [SLOTS, 0.3, 1], lit: 0, holes: [q(r - 0.12, 14)] });
  for (const [k, y] of [[0, 49.6], [2, 49.8], [5, 53.2], [7, 53.1], [3, 56.6]]) { const a = (k / 8) * 6.283 + 0.3; S.prism(circle(c[0] + Math.cos(a) * 2, c[1] + Math.sin(a) * 2, 0.75, 10), y - 0.9, y + 0.9, 0xe9e9e6); }
  S.prism(q(0.5, 8), 62, 69, 0xc9493a), S.prism(q(0.34, 8), 69, 73, 0xe6e4de), S.prism(q(0.16, 6), 73, 76.4, 0xc9493a);
}

/** Agia Triada by the sea road, 1953: pale walls with rows of brick, one great dome, a high bell tower. */
function triada(S) {
  S.flood = 0.65;
  const F = S.face([1329, 1618], [1333, 1637], [1345, 1626]), L = F.L, wall = 0xe9d3a8;
  byzantine(S, F, { body: [0, L, 34, 8.6, 1.4], cross: [L / 2, -19, 4.4, 12.6, 2.2], domes: [[L / 2, -19, 4.6, 13.6, 4.4, 3.6], [3, -4, 2, 8.8, 4.6, 1.8], [L - 3, -4, 2, 8.8, 4.6, 1.8]], apses: [[L / 2, 3.4, 8.8]], wall, pat: [ROUGH, 0.6, 0.3], tile: 0xa8583a });
  for (const G of S.faces(F.quad(0, L, -34, 0))) for (const y of [1.8, 4, 6.2]) G.box(0, G.L, -0.1, 0.05, y, y + 0.35, 0xb5694a);
}
/** The church of the monastery of Vlatades, 14th century, small, with a wide dome. */
function vlatades(S) {
  S.flood = 0.6;
  const F = S.face([1157, -1047], [1157, -1030], [1168, -1038]), L = F.L;
  byzantine(S, F, { body: [0, L, 17, 5.4, 1], cross: [L / 2, -9, 2.5, 7.6, 1.2], domes: [[L / 2, -9, 3, 8.2, 3, 2.3]], apses: [[L / 2, 2.4, 5.4]], wall: 0xcfa784 });
}
/** Saint Minas, 1852: a long church of the merchants, pale plaster, a columned gallery on its side. */
function minas(S, [b]) {
  const R = b.rings[0], wall = 0xeed9a8, F = S.face([-112, -354], [-86, -329], [-88, -350]), L = F.L;
  S.flood = 0.55;
  S.prism(R, 0, 8.2, wall), S.prism(grow(R, 0.12), 0, 0.9, 0xb9a88d), S.prism(grow(R, 0.4), 7.9, 8.4, WHITE, { roof: 0xa8583a });
  const q = F.quad(0.4, L - 0.4, -21.5, -1); roofed(S, q, 8, 9.6, 4.2, wall, 0xa8583a, out(F));
  for (const G of S.around(R)) if (G.L > 6) row(G, Math.round(G.L / 3.4), 1.5, 2.2, 6, { frame: WHITE, rim: 0.25 });
  for (const G of S.faces(q)) if (G.L < 24) light(G, G.L / 2, 1.8, 9.6, 11.8, { frame: WHITE, rim: 0.3 });
  dome(S, circle(-78, -336, 2.4, 8), 8.4, 4.4, 2.2, { wall, tiles: 0xa8583a, side: 1.84 });
}
/** Saint Paul above the ring road: round chapels leaning on each other, a dome on each, seen from far away. */
function paul(S) {
  const c = [1780, -589], wall = 0xecd9b4, red = 0xb5694a, tile = 0xa9704f;
  S.flood = 0.7;
  S.prism(circle(...c, 15.5, 24), 0, 9, wall), S.prism(circle(...c, 15.9, 24), 8.7, 9.2, red, { roof: tile });
  for (const [k, p] of [[1772, -599], [1771, -579], [1791, -577], [1791, -598]].entries()) { const Q = circle(...p, 6.6, 12); S.prism(Q, 0, 9.6, wall); for (const y of [2.6, 5.2]) S.prism(grow(Q, 0.05), y, y + 0.4, red); dome(S, circle(...p, 5.4, 12), 9.6, 3.4, 4, { wall, tiles: tile, side: 2.8 }); for (const G of S.around(Q)) k >= 0 && light(G, G.L / 2, 1.2, 5.9, 8.4, { frame: red, rim: 0.2 }); }
  dome(S, circle(...c, 8.4, 16), 12, 6, 6.6, { wall, tiles: tile, side: 3.27, cross: 2 }), S.prism(circle(...c, 10.6, 16), 9, 12.2, wall), S.prism(circle(...c, 11, 16), 12, 12.4, red, { roof: tile });
}

/** Name, footprints it replaces (or an outline of its own), recipe, from how far it is seen. */
export const LANDMARKS = [
  ['Πλατεία Αριστοτέλους, δυτική πλευρά', ['w41461582', 'w37080245', 'w37080246', 'w37080247'], hebrard([F([[-47.3, 21.6], [-35.7, 6.9]], 30.5, SEA), F([[-35.4, 7.2], [-18.9, -14.0]], 30, SEA), F([[-5.2, -32.1], [-18.9, -14.0]], 30, { ...SEA, wall: 0xe9d8b4 }), F([[-5.2, -32.1], [8.9, -49.4]], 30.5, SEA)])],
  ['Electra Palace', ['w144215746', 'w1571866963'], hebrard([F([[26.4, -58.1], [27.8, -59.5], [29.3, -60.7], [32.3, -62.8], [37.5, -65.0], [41.3, -65.6], [45.1, -65.6], [50.1, -64.8], [54.5, -63.5], [57.2, -62.0], [68.1, -77.6]], 29, { ...SEA, wall: 0xead9b6 }), F([[83.8, -99.9], [68.1, -77.6]], 28.5, { wall: 0xe3cda2 })])],
  ['Πλατεία Αριστοτέλους, ανατολική πλευρά', ['w26751270', 'w26751271', 'w972553254', 'w26751272', 'w26751273'], hebrard([F([[39.1, 69.6], [28.1, 84.4]], 30.5, SEA), F([[39.1, 69.6], [45.0, 61.8]], 30.5, SEA), F([[45.0, 61.8], [59.4, 43.6]], 30.5, { ...SEA, wall: 0xe9d8b4 }), F([[59.4, 43.6], [74.3, 25.1]], 30, SEA), F([[74.3, 25.1], [87.5, 7.5]], 30, SEA)])],
  ['Ολύμπιον', ['w26751274', 'w26751269'], hebrard([F([[92.2, -57.0], [84.9, -46.3], [89.4, -38.3], [91.3, -31.5], [91.6, -24.6], [91.3, -19.5], [90.4, -15.0], [88.8, -11.3], [87.0, -9.0]], 28.5, { ...SEA, wall: 0xead9b6 }), F([[107.6, -79.3], [98.5, -66.1], [92.2, -57.0]], 26, { wall: 0xe3cda2 })])],
  // the rest of the street, up to Egnatia
  ['Αριστοτέλους, δυτικά 1', ['w26655340'], hebrard([F([[97.3, -119.1], [108.7, -135.3]], 23.9, { floors: 5, wall: 0xe9d8b4 })]), 700],
  ['Αριστοτέλους, δυτικά 2', ['w26753945'], hebrard([F([[108.7, -135.3], [119.4, -150.6]], 23.9, { floors: 5, wall: 0xe6cfa2 })]), 700],
  ['Αριστοτέλους, δυτικά 3', ['w26753947'], hebrard([F([[119.4, -150.6], [128.0, -162.7]], 23.9, { floors: 5, wall: 0xecdcb8 })]), 700],
  ['Αριστοτέλους, δυτικά 4', ['w26753948'], hebrard([F([[128.0, -162.7], [141.0, -181.2]], 23.9, { floors: 5, wall: 0xe3d0a8 })]), 700],
  ['Αριστοτέλους, δυτικά 5', ['w55063741'], hebrard([F([[149.1, -192.8], [160.3, -208.7]], 16.8, { floors: 3, wall: 0xead3a6 })]), 700],
  ['Αριστοτέλους, δυτικά 6', ['w27716091'], hebrard([F([[160.3, -208.7], [177.3, -232.8]], 27.4, { floors: 6, wall: 0xe9d8b4 })]), 700],
  ['Αριστοτέλους, δυτικά 7', ['w55063749'], hebrard([F([[177.3, -232.8], [190.3, -251.4]], 16.8, { floors: 3, wall: 0xe6cfa2 })]), 700],
  ['Αριστοτέλους, δυτικά 8', ['w27715716'], hebrard([F([[203.0, -269.4], [209.0, -278.1]], 16.8, { floors: 3, wall: 0xecdcb8 })]), 700],
  ['Αριστοτέλους, δυτικά 9', ['w27715712'], hebrard([F([[209.0, -278.1], [225.6, -301.6]], 16.8, { floors: 3, wall: 0xe3d0a8 })]), 700],
  ['Αριστοτέλους, δυτικά 10', ['w27715710'], hebrard([F([[225.6, -301.6], [236.7, -317.4]], 16.8, { floors: 3, wall: 0xead3a6 })]), 700],
  ['Αριστοτέλους, ανατολικά 1', ['w1283202279'], hebrard([F([[120.4, -97.7], [132.7, -115.5]], 20.4, { floors: 4, wall: 0xe9d8b4 })]), 700],
  ['Αριστοτέλους, ανατολικά 2', ['w26753898'], hebrard([F([[132.7, -115.5], [149.6, -139.9]], 20.4, { floors: 4, wall: 0xe6cfa2 })]), 700],
  ['Αριστοτέλους, ανατολικά 3', ['w26753900'], hebrard([F([[149.6, -139.9], [157.7, -151.8], [165.1, -162.5]], 20.4, { floors: 4, wall: 0xecdcb8 })]), 700],
  ['Αριστοτέλους, ανατολικά 4', ['w973954140'], hebrard([F([[172.9, -173.7], [184.4, -190.4]], 23.9, { floors: 5, wall: 0xe3d0a8 })]), 700],
  ['Αριστοτέλους, ανατολικά 5', ['w377593397'], hebrard([F([[184.4, -190.4], [189.0, -196.9], [192.6, -202.2]], 23.9, { floors: 5, wall: 0xead3a6 })]), 700],
  ['Αριστοτέλους, ανατολικά 6', ['w973954139'], hebrard([F([[192.6, -202.2], [201.9, -215.7]], 23.9, { floors: 5, wall: 0xe9d8b4 })]), 700],
  ['Αριστοτέλους, ανατολικά 7', ['w26636228'], hebrard([F([[201.9, -215.7], [205.2, -220.4], [215.8, -235.8]], 20.4, { floors: 4, wall: 0xe6cfa2 })]), 700],
  ['Αριστοτέλους, ανατολικά 8', ['w973942648'], hebrard([F([[227.1, -252.2], [236.5, -265.7]], 20.4, { floors: 4, wall: 0xecdcb8 })]), 700],
  ['Αριστοτέλους, ανατολικά 9', ['w973942647'], hebrard([F([[236.5, -265.7], [248.9, -283.6]], 16.8, { floors: 3, wall: 0xe3d0a8 })]), 700],
  ['Αριστοτέλους, ανατολικά 10', ['w138721548'], hebrard([F([[248.9, -283.6], [260.0, -299.7]], 20.4, { floors: 4, wall: 0xead3a6 })]), 700],
  ['Καμάρα', ['w135678907'], kamara, 900],
  ['Ροτόντα', ['w59559434', 'w162077404'], rotonda, 1500],
  ['Μιναρές της Ροτόντας', ['w162077396'], minaret, 1500],
  ['Λευκός Πύργος', ['w730026417'], whiteTower, 9999],
  ['Παναγία Χαλκέων', ['w50445383'], chalkeon, 500],
  ['Ιερός Ναός Αγίων Αποστόλων', ['w135978038'], apostles, 500],
  ['Ιερός Ναός Προφήτη Ηλία', ['w135421336'], elijah, 900],
  ['Αγία Σοφία', ['w27715355'], sophia, 900],
  ['Άγιος Δημήτριος', ['w27406327'], demetrius, 1200],
  ['Αχειροποίητος', ['w32624145'], basilica, 700],
  ['Μητρόπολη Θεσσαλονίκης', ['w758679375'], palamas, 900],
  ['Μπέη Χαμάμ', ['w32339051'], hammam({ h: 6.4, door: [365, -358], domes: [[367.1, -366.6, 7.4, 7.6], [381, -374.6, 4, 7.4], [385.2, -368.2, 2.7, 6.6], [374.3, -356.8, 2.7, 6.6], [388.9, -362.8, 1.7, 6.5], [380, -354, 1.7, 6.5], [383.3, -360.6, 1.7, 6.5], [383.4, -346.1, 1.1, 6.5], [387.3, -348.9, 1.1, 6.5], [390.8, -351.8, 1.1, 6.5], [394.5, -354.6, 1.1, 6.5]] }), 500],
  ['Αγία Τριάδα', ['w141994020'], triada, 700],
  ['Μονή Βλατάδων', ['w161672219'], vlatades, 500],
  ['Άγιος Μηνάς', ['w59607046'], minas, 500],
  ['Άγιος Παύλος', ['w520038433'], paul, 2000],
  ['Πύργος του ΟΤΕ', ['w59717047'], ote, 9999],
  ...TOWN, ...CORNERS,
  ...VILLAS,
  ...GROUNDS,
  ...FLYOVER,
  ...AFLOAT,
];
