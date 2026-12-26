// More famous buildings of Thessaloniki: the port, the station, theatres, museums, the villas of the Exoches, the walls, the stadiums and the statues.
// Same words as in thessaloniki-landmarks.mjs.
import { ARCHES, GLASS, GLASSY, MARBLE, NEO, OFFICE, ROUGH, SLABS, WHITE, circle, grow, palace, range, rect } from '../site.mjs';
import { balcony, flag, gable } from '../centre.mjs';
import { across, light, out, rail } from '../more.mjs';
import { limb, plinth, rider, turn } from './statues.mjs';
import { corner, dice, gabled, lerp, mid, row } from './shapes.mjs';

const IRON = 0x33363a, SHADE = 0x2a2622;
/** The wall between two corners of an outline that are nearest to a and b. */
const wall = (S, R, a, b) => S.face(R[corner(R, a)], R[corner(R, b)], mid(R));
/** Fins, glass and slabs: what was built after the war. */
function modern(S, R, { h, floors, wall: col = WHITE, bay = 3.2, low = 0, glass = false, slab = 0, roof = 0xb4aca0, holes, base = 0 }) {
  const H = (h - low - base) / floors;
  if (low) S.prism(grow(R, -1.2), 0, low + base, GLASSY, { pat: [GLASS, 1.8, low], lit: 0.8, holes });
  else if (base) S.prism(grow(R, 0.1), 0, base, 0xb9b2a4, { pat: [SLABS, 1.4, 0.6], holes });
  S.prism(R, low + base, h, glass ? GLASSY : col, { pat: [glass ? GLASS : OFFICE, glass ? 1.6 : bay, H], from: low + base, roof, lit: 0.35, holes });
  if (slab) for (let f = 0; f <= floors; f++) S.prism(grow(R, slab), low + base + f * H - 0.18, low + base + f * H + 0.18, col, { roof, holes });
  S.prism(grow(R, 0.12), h - 0.2, h + 0.8, col, { holes: holes || [grow(R, -0.35)] });
}

// ---------------------------------------------------------------- the sea front
/** Makedonia Palace, 1971: a long white slab of nine floors along the water, every room with its balcony. */
function makedonia(S, [b]) {
  const R = b.rings[0], c = mid(R), F = wall(S, R, [976, 1516], [966, 1618]), L = F.L, white = 0xf0ece2;
  S.flood = 0.5;
  S.prism(R, 0, 5.2, 0xd6cfc1, { pat: [GLASS, 2.2, 4], from: 0.6, lit: 0.7, roof: 0xa8a294 }), S.prism(grow(R, 0.5), 4.6, 5.6, white, { roof: 0xa8a294 });
  const q = F.quad(3, L - 3, -30, -13), H = 3.05, top = 5.6 + H * 8;
  S.prism(q, 5.2, top, white, { pat: [SLABS, 40, H], from: 5.6, roof: 0xa8a294 });
  for (const [E, n] of S.faces(q).filter((G) => G.L > 40).map((G) => [G, Math.round(G.L / 4.05)])) {
    const w = E.L / n;
    E.box(0.4, E.L - 0.4, -0.05, 0.06, 5.8, top - 0.3, 0x39454c, { pat: [GLASS, w / 2, H], from: 5.6, lit: 0.4 });
    E.slabs(0, E.L, range(5.6, top, 9), 0.24, -0.05, 1.55, white), E.fins(0, E.L, n, 0.2, 0, 1.5, 5.6, top, white);
    for (let f = 0; f < 8; f++) E.box(0.1, E.L - 0.1, 1.42, 1.5, 5.85 + f * H, 6.75 + f * H, f % 2 ? 0xe6e1d5 : 0xeeeadf);
  }
  const up = F.quad(12, L - 12, -27, -16);
  S.prism(up, top, top + 3.4, 0x39454c, { pat: [GLASS, 1.8, 3.4], lit: 0.9 }), S.prism(grow(up, 1.6), top + 3.2, top + 3.7, white);
  S.prism(F.quad(L / 2 - 4, L / 2 + 4, -25, -18), top + 3.6, top + 7, white);
  for (const E of [F, S.face(R[corner(R, [1027, 1521])], R[corner(R, [1017, 1623])], c)]) E.box(E.L / 2 - 9, E.L / 2 + 9, 0, 6, 3.7, 4.2, white);
  const E = S.face(F.at(0, -13), F.at(L, -13), c), G = S.face(F.at(L, -30), F.at(0, -30), c);
  for (const X of [E, G]) X.sign('MAKEDONIA PALACE', L / 2, 0.2, top + 4.6, 1.7, 0xf4f1ea, { glow: 1 });
}
/** The concert hall by the sea: a castle of red brick, 2000, its tower over the stage. */
function megaro(S, [b]) {
  const R = b.rings[0], F = wall(S, R, [663.2, 3822.2], [562.2, 3856]), N = wall(S, R, [547.8, 3813.3], [648.6, 3778.6]), brick = 0xba7a62, dark = 0xa8664f, pale = 0xd9cbb2, o = { pat: [ROUGH, 0.6, 0.2] };
  S.flood = 0.55;
  S.prism(grow(R, 0.5), 0, 1.2, pale, { pat: [SLABS, 1.4, 0.6] }), S.prism(R, 0, 14.5, brick, o), S.prism(grow(R, 0.15), 14, 15.4, dark, { holes: [grow(R, -0.6)], roof: 0xb39c84 });
  for (const y of [4.8, 9.6]) S.prism(grow(R, 0.06), y, y + 0.35, pale);
  // the hall and the tower over the stage stand out of the roof
  const hall = F.quad(26, 78, -38, -7), stage = F.quad(56, 80, -36, -9);
  S.prism(hall, 14, 20.5, brick, o), S.prism(grow(hall, 0.2), 20, 21, dark), S.prism(stage, 20, 29, brick, o), S.prism(grow(stage, 0.25), 28.4, 29.6, dark), S.prism(grow(stage, 0.07), 24.4, 24.8, pale);
  // tall windows with round heads towards the sea, set in deep arches
  for (const [E, n] of [[F, 15], [N, 15]]) for (let k = 0; k < n; k++) { const u = (E.L * (k + 0.5)) / n; if (k % 7 === 3) { E.box(u - 3, u + 3, -0.3, 1, 0, 14.5, dark, o), light(E, u, 2.6, 1.2, 11.4, { v: 1, frame: pale, rim: 0.4, bars: [0.86, 1.7], lit: 0.7 }); } else light(E, u, 1.9, 5.6, 9, { frame: pale, rim: 0.25, bars: [0.95, 1.1] }), light(E, u, 1.9, 1.4, 4.4, { frame: pale, rim: 0.25, flat: true, bars: [0.95, 1.4], lit: 0.7 }), E.box(u - 0.55, u + 0.55, -0.1, 0.1, 10.8, 12.6, 0x2b3238); }
  F.sign('ΜΕΓΑΡΟ ΜΟΥΣΙΚΗΣ ΘΕΣΣΑΛΟΝΙΚΗΣ', F.L * 0.5, 0.2, 13.35, 0.95, 0xeee3cc, { glow: 1 });
}
/** Its second building, 2010, Arata Isozaki: glass towards the sea under one flat white roof. */
function megaro2(S, [b]) {
  const R = b.rings[0], white = 0xf0efe9;
  S.flood = 0.45;
  S.prism(R, 0, 12.4, 0x3a4a52, { pat: [GLASS, 1.8, 4.1], lit: 0.8 }), S.prism(grow(R, 2.2), 12.4, 13.6, white), S.prism(grow(R, 0.05), 4, 4.35, white), S.prism(grow(R, 0.05), 8.2, 8.55, white);
  const F = S.around(R).sort((p, q) => q.L - p.L)[0], q = F.quad(F.L * 0.2, F.L * 0.7, -22, -6);
  S.prism(q, 13.4, 19, 0xd8d6cf, { pat: [SLABS, 1.8, 1.4] }), F.fins(1, F.L - 1, 9, 0.5, 1.2, 1.7, 0, 12.4, white);
}
/** Alexander on Bucephalus, 1974, Evangelos Moustakas: bronze, six metres, the horse going up on a high block; behind him the shields and the long spears of the phalanx. */
function alexander(S) {
  const c = [S.x, S.z], look = Math.PI * 0.86, pale = 0xe9e4d6; // towards the sea
  S.flood = 0.9;
  S.prism(grow([[c[0] - 11, c[1] - 11], [c[0] + 11, c[1] - 11], [c[0] + 11, c[1] + 11], [c[0] - 11, c[1] + 11]], 0), 0, 0.25, 0xcfc8b8, { pat: [SLABS, 1.5, 1] });
  plinth(S, c, look, [6.4, 5.2, 2.8], { col: pale, steps: 3 });
  rider(S, [c[0], 5.2, c[1]], look, 3.5, { rear: 0.62, cape: true });
  // spears in a row, and round shields leaning on them
  for (let k = 0; k < 9; k++) {
    const [x, z] = turn([-9.5, (k - 4) * 1.5], look), p = [c[0] + x, c[1] + z];
    limb(S, [p[0], 0, p[1]], look, 1, [[0, 0, 0, 0.06], [0, 9.4, 0, 0.045], [0, 9.5, 0, 0.13], [0, 10.4, 0, 0.01]], 0x8d8a7c, 6);
    if (k % 2 === 0) limb(S, [p[0], 0, p[1]], look, 1, [[0.1, 1.5, 0, 0.95], [0.22, 1.5, 0, 0.9], [0.34, 1.5, 0, 0.3]], 0x76705a, 18);
  }
}
/** The Umbrellas of George Zongolopoulos, 1997: thirteen metres of steel poles with open umbrellas, some of them flying off sideways, on a platform over the water. */
function umbrellas(S) {
  const c = [S.x, S.z], steel = 0xb9c0c4, r = dice(11);
  S.flood = 1;
  S.prism(circle(...c, 4.4, 28), 0, 0.35, 0x8d8f8d), S.prism(circle(...c, 0.5, 12), 0, 1.1, steel);
  const open = (at, tilt, look, size) => {
    // eight ribs and a rim of wire; no cloth
    const T = (a, y, o) => { const p = a * Math.cos(tilt) - y * Math.sin(tilt), q = a * Math.sin(tilt) + y * Math.cos(tilt); return [p, q, o]; };
    for (let k = 0; k < 8; k++) { const t = (k / 8) * 2 * Math.PI; limb(S, at, look, 1, [0, 0.35, 0.7, 1].map((e) => [...T(Math.cos(t) * size * e, -size * 0.42 * e * e, Math.sin(t) * size * e), 0.02]), steel, 4); }
    limb(S, at, look, 1, Array.from({ length: 17 }, (_, k) => { const t = (k / 16) * 2 * Math.PI; return [...T(Math.cos(t) * size, -size * 0.42, Math.sin(t) * size), 0.022]; }), steel, 4);
    limb(S, at, look, 1, [[...T(0, -size * 1.5, 0), 0.025], [...T(0, 0.25, 0), 0.02]], steel, 5);
  };
  for (let k = 0; k < 13; k++) {
    const a = k * 2.4, lean = 0.1 + r() * 0.35, h = 5.5 + (k / 12) * 6.8, foot = [c[0] + Math.cos(a) * 0.5, c[1] + Math.sin(a) * 0.5], d = h * lean;
    limb(S, [foot[0], 0, foot[1]], a, 1, [[0, 0.3, 0, 0.05], [d, h, 0, 0.03]], steel, 5);
    open([foot[0] + Math.cos(a) * d, h, foot[1] + Math.sin(a) * d], k % 4 === 3 ? 1.1 : lean, a, 0.95 + r() * 0.35);
  }
}

// ---------------------------------------------------------------- the port
/** The sheds of the first pier, about 1910: grey stone with frames of brick, two tiled roofs side by side; now museums, bars and halls. */
const shed = ({ roofs = 2, h = 7.2, sign, sea } = {}) => (S, [b]) => {
  const q = rect(b.rings[0]), F = S.faces(q)[1], stone = 0xcabd9f, brick = 0xb06f52, tile = 0xa5644a, w = F.L / roofs, D = S.faces(q)[0].L;
  S.flood = 0.55;
  for (let k = 0; k < roofs; k++) gabled(S, F.quad(w * k + 0.02, w * (k + 1) - 0.02, -D, 0), 0, h, w * 0.24, stone, tile, across(F), { pat: [ROUGH, 0.85, 0.42] });
  for (const E of S.faces(q)) {
    const end = E.L < D - 1, n = end ? roofs * 2 : Math.round(E.L / 5.6), p = E.L / n;
    for (let k = 0; k <= n; k++) E.box(p * k - 0.35, p * k + 0.35, -0.2, 0.16, 0, h, brick, { pat: [ROUGH, 0.5, 0.2] });
    E.box(0, E.L, -0.1, 0.2, h - 0.4, h - 0.05, brick);
    for (let k = 0; k < n; k++) (end ? k % 2 === 0 : k % 3 === 1) ? light(E, p * (k + 0.5), 2.8, 0.1, 4.1, { frame: brick, rim: 0.4, lit: 0.8, glass: 0x2c3a40, bars: [0.7, 1.1] }) : light(E, p * (k + 0.5), 1.7, 2.1, 4.3, { frame: brick, rim: 0.35 });
    if (end) for (let k = 0; k < roofs; k++) light(E, w * (k + 0.5), 1.3, h + 0.4, h + 1.8, { v: 0.36, frame: brick, rim: 0.3 });
    if (sign && !end) E.sign(sign, E.L / 2, 0.25, h - 1.4, 0.9, 0x3a2f28);
  }
  void sea;
};
/** The customs house of 1912, Eli Modiano, now the passenger station: two hundred metres of pale concrete in the French taste, three pavilions with steep roofs. */
function customs(S, [b]) {
  const R = b.rings[0], F = wall(S, R, [-640, -291], [-496, -156]), B = wall(S, R, [-478, -175], [-623, -309]), L = F.L, D = 25, col = 0xeee2c6, trim = 0xf8f3e6, slate = 0x7b7d80;
  S.flood = 0.6;
  const long = F.quad(1, L - 1, -D + 2, -1.5);
  S.prism(long, 0, 11, col), S.prism(grow(long, 0.6), 10.6, 11.2, trim), S.prism(grow(long, 0.1), 11.2, 12.1, trim, { pat: [ARCHES, 0.45, 0.85], lit: 0, holes: [grow(long, -0.35)] }), S.prism(grow(long, 0.1), 5.4, 5.8, trim), S.prism(grow(long, 0.15), 0, 0.9, 0xc4bba7);
  for (const [a, e, h] of [[0, 20, 14.5], [L / 2 - 14, L / 2 + 14, 16.5], [L - 20, L, 14.5]]) {
    const q = F.quad(a, e, -D, 0.6);
    S.prism(q, 0, h, col), S.prism(grow(q, 0.7), h - 0.5, h + 0.1, trim), S.prism(grow(q, 0.12), 5.4, 5.85, trim), S.prism(grow(q, 0.12), 10.7, 11.1, trim), S.prism(grow(q, 0.2), 0, 0.9, 0xc4bba7), S.prism(grow(q, 0.2), h + 0.1, h + 4.4, slate, { shape: 2, rh: 4.2 });
    for (const E of S.faces(q)) { E.fins(0.5, E.L - 0.5, Math.round(E.L / 6), 0.8, -0.1, 0.22, 0.9, h - 0.5, trim); const n = Math.round(E.L / 6), w = E.L / n; for (let k = 0; k < n; k++) light(E, w * (k + 0.5), 2.5, 1, 4.9, { frame: trim, lit: 0.6 }), light(E, w * (k + 0.5), 2.2, 6.4, 9.7, { frame: trim }), h > 15 && light(E, w * (k + 0.5), 1.7, 11.8, 14.6, { frame: trim }); }
  }
  for (const E of [F, B]) { const n = 34, w = E.L / n; for (let k = 0; k < n; k++) { const u = w * (k + 0.5); if (u < 21 || u > E.L - 21 || Math.abs(u - E.L / 2) < 15) continue; const v = E === F ? -1.5 : -2; light(E, u, 2.6, 0.9, 4.8, { v, frame: trim, lit: 0.6 }), light(E, u, 2.1, 6.3, 9.6, { v, frame: trim, flat: true }); } }
  F.sign('ΕΠΙΒΑΤΙΚΟΣ ΣΤΑΘΜΟΣ', L / 2, 0.7, 10.0, 0.9, 0x4a4338);
}
/** A gantry crane of the old quay: four legs on rails, a cabin that turns, a long arm. In the evening it is lit, in a row of colours. */
const crane = (turned, col = 0xd8a23a) => (S) => {
  const c = [S.x, S.z], o = { flood: 1, whole: true }, P = (a, s) => { const [x, z] = turn([a, s], turned); return [c[0] + x, c[1] + z]; };
  const bar = (p, q, t, k = col) => S.skin([p, q].map(([a, y, s], i) => { const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], flat = Math.abs(d[1]) < Math.hypot(d[0], d[2]); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([e, f]) => { const [x, z] = flat ? (Math.abs(d[0]) > Math.abs(d[2]) ? P(a, s + (e * t) / 2) : P(a + (e * t) / 2, s)) : P(a + (e * t) / 2, s + (f * t) / 2); return [x, flat ? y + (f * t) / 2 : y, z]; }); }), k, o);
  S.flood = 1;
  for (const s of [-3, 3]) {
    for (const a of [-3.6, 3.6]) bar([a, 0, s], [a * 0.62, 9, s * 0.8], 0.42), bar([a - 0.6, 0.35, s], [a + 0.6, 0.35, s], 0.55, IRON);
    bar([-2.4, 8.8, s * 0.8], [2.4, 8.8, s * 0.8], 0.45), bar([-3.4, 0.9, s], [2.35, 8.6, s * 0.82], 0.18), bar([3.4, 0.9, s], [-2.35, 8.6, s * 0.82], 0.18);
  }
  for (const a of [-2.3, 2.3]) bar([a, 8.8, -2.6], [a, 8.8, 2.6], 0.45);
  S.prism(circle(...c, 1.9, 16), 9, 9.7, IRON);
  S.prism([P(-4.2, -1.5), P(1.6, -1.5), P(1.6, 1.5), P(-4.2, 1.5)], 9.7, 13, 0xbfb9a8, { pat: [SLABS, 1.1, 1.6] }), S.prism([P(-4.5, -1.7), P(1.9, -1.7), P(1.9, 1.7), P(-4.5, 1.7)], 13, 13.9, 0x7c7f80, { shape: 1, rh: 0.8 });
  S.prism([P(1.6, -1.3), P(2.9, -1.3), P(2.9, 1.3), P(1.6, 1.3)], 9.9, 12.3, 0x2f3c44, { pat: [GLASS, 0.9, 1.2], lit: 1 });
  // the arm: two lattices that meet at the top
  for (const s of [-1, 1]) {
    bar([1.6, 11.2, s], [15.5, 25.5, s * 0.25], 0.26), bar([0.6, 13.4, s], [15.3, 26.2, s * 0.25], 0.2);
    for (let k = 0; k < 9; k++) { const t = k / 9, u = (k + 0.5) / 9, lo = (e) => [lerp(1.6, 15.5, e), lerp(11.2, 25.5, e), s * lerp(1, 0.25, e)], hi = (e) => [lerp(0.6, 15.3, e), lerp(13.4, 26.2, e), s * lerp(1, 0.25, e)]; bar(lo(t), hi(u), 0.1), bar(hi(u), lo((k + 1) / 9), 0.1); }
    bar([-3, 13.4, s * 0.8], [-1, 18.6, s * 0.6], 0.24), bar([1.2, 13.4, s * 0.8], [-1, 18.6, s * 0.6], 0.24), bar([-1, 18.6, s * 0.6], [12, 23.4, s * 0.4], 0.08, IRON);
  }
  bar([15.5, 25.6, 0], [15.5, 8.5, 0], 0.05, IRON), S.prism(circle(...P(15.5, 0), 0.35, 8), 7.7, 8.6, 0xc23b2c);
};

// ---------------------------------------------------------------- what the state built
/** The railway station, 1961: a high hall with tall panes between white fins, two long wings, a roof over the pavement, the clock. */
function station(S, [b]) {
  const R = b.rings[0], F = wall(S, R, [-1015.7, -1384.6], [-907, -1306.5]), L = F.L, white = 0xe9e4d8, grey = 0xc9c2b3, m = L / 2;
  S.flood = 0.5;
  S.prism(R, 0, 8.6, white, { pat: [OFFICE, 3.2, 3.9], from: 0.8, roof: 0xb4aca0 }), S.prism(grow(R, 0.4), 8.4, 9, white, { roof: 0xb4aca0 });
  const hall = F.quad(m - 22, m + 22, -34, -7.5);
  S.prism(hall, 0, 16.4, grey, { pat: [SLABS, 1.8, 1.2] }), S.prism(grow(hall, 0.8), 16.2, 17.2, white);
  const H = S.face(F.at(m - 22, -7.5), F.at(m + 22, -7.5), mid(R));
  H.box(2, H.L - 2, -0.1, 0.1, 4.4, 15.2, 0x33424b, { pat: [GLASS, 1.3, 2.7], from: 4.4, lit: 0.9 }), H.fins(2, H.L - 2, 14, 0.42, 0, 0.9, 4.2, 15.6, white);
  H.box(0.5, H.L - 0.5, 0, 6.6, 3.9, 4.4, white), H.columns(range(2, H.L - 2, 9), 6, 0.22, 0, 3.9, white, 8), H.box(1, H.L - 1, -0.1, 0.12, 0.2, 3.7, 0x33424b, { pat: [GLASS, 1.6, 3.5], lit: 1 });
  H.sign('ΣΙΔΗΡΟΔΡΟΜΙΚΟΣ ΣΤΑΘΜΟΣ ΘΕΣΣΑΛΟΝΙΚΗΣ', H.L / 2, 6.4, 4.95, 1.05, 0x2f4a78, { glow: 1 });
  const p = H.at(H.L - 5, 1), a = Math.atan2(H.n[1], H.n[0]);
  limb(S, [p[0], 13.4, p[1]], a, 1, [[0, 0, 0, 1.5], [0.12, 0, 0, 1.5]], 0xf6f4ec, 24), H.box(H.L - 5.06, H.L - 4.94, 1.14, 1.18, 13.4, 14.6, IRON), H.box(H.L - 5, H.L - 4.1, 1.14, 1.18, 13.34, 13.46, IRON);
  for (const [a0, a1] of [[2, m - 24], [m + 24, L - 2]]) { F.slabs(a0, a1, [4, 8], 0.4, 0, 0.5, white), F.fins(a0, a1, Math.round((a1 - a0) / 3.2), 0.25, 0, 0.42, 0.8, 8.4, white); }
  for (const u of [m - 30, m + 30]) flag(F, u, 6, 0, 'gr', 9);
}
/** The courts, 1960s: a white block of five floors with fins, a high porch of thin pillars. */
function courts(S, [b]) {
  const [R, ...holes] = b.rings, white = 0xe4ddce;
  S.flood = 0.35;
  modern(S, R, { h: 21, floors: 5, wall: white, bay: 3.4, base: 1.4, holes });
  for (const F of S.around(R)) {
    if (F.L < 60) continue;
    const m = F.L / 2, lane = Math.hypot(F.at(m, 0)[0] + 676, F.at(m, 0)[1] + 713) < 12, out = lane ? 1.3 : 5.4; // Φράγκων runs five metres in front of that wall: a roof over the door is all there is room for
    F.fins(2, F.L - 2, Math.round(F.L / 3.4), 0.5, 0, 0.7, 1.4, 20.6, white), F.box(0, F.L, -0.1, 1.1, 20.6, 21.6, white);
    F.box(m - 14, m + 14, 0, out, 9.2, 10.2, white), F.box(m - 14.5, m + 14.5, 0, lane ? 1.4 : 6.6, 0, lane ? 0.3 : 0.9, 0xcfc8b8), F.box(m - 12, m + 12, 0, 0.8, 1, 8.8, GLASSY, { pat: [GLASS, 2, 3.8], lit: 0.8 });
    if (!lane) F.columns(range(m - 13, m + 13, 8), 4.8, 0.42, 0.9, 9.2, white, 10);
  }
}
/** The Government House, 1891, Vitaliano Poselli; its fourth floor is of 1955: pale yellow, a porch with columns, a gable. */
function diikitirio(S, [b]) {
  const [R, ...holes] = b.rings, F = wall(S, R, [291, -920], [332, -892]), m = F.L / 2, col = 0xeed9a8;
  S.flood = 0.55;
  palace(S, R, { h: 19.6, floors: 4, wall: col, trim: 0xfaf6ea, bay: 3.5, cornice: 1, holes, balconies: [1] });
  S.prism(grow(R, -0.6), 19.8, 22.4, 0x9a5a42, { holes: holes.map((h) => grow(h, 0.6)), shape: 0 });
  const q = F.quad(m - 9.5, m + 9.5, -6, 1.4);
  S.prism(q, 0, 19.6, col, { pat: [NEO, 3.8, 4.65], from: 1 }), S.prism(grow(q, 0.9), 19, 19.8, WHITE), F.fins(m - 9, m + 9, 5, 0.75, 1.3, 1.75, 5.7, 19, WHITE), F.pediment(m - 10.2, m + 10.2, -5, 2.2, 19.8, 4.2, WHITE, col);
  F.box(m - 7, m + 7, 1.2, 5.2, 5.2, 5.7, WHITE), F.columns([m - 6.2, m - 2.4, m + 2.4, m + 6.2], 4.6, 0.36, 0.8, 5.2, MARBLE, 12), F.box(m - 7.5, m + 7.5, 1.2, 5.6, 0, 0.8, MARBLE), F.steps(m - 7.5, m + 7.5, 5.6, 5, MARBLE, 0.16), rail({ ...F, L: 14, slabs: (a, e, ...x) => F.slabs(m - 7 + a, m - 7 + e, ...x), fins: (a, e, ...x) => F.fins(m - 7 + a, m - 7 + e, ...x) }, 5.7, 1, 5);
  for (const u of [m - 3.8, m, m + 3.8]) light(F, u, 1.9, 0.9, 4.3, { v: 1.42, frame: WHITE, rim: 0.3, door: true, glass: 0x4a2f22 });
  flag(F, m, 0, 24, 'gr', 5), F.sign('ΔΙΟΙΚΗΤΗΡΙΟΝ', m, 2.0, 18.6, 0.75, 0x5a4a34, { serif: true });
}
/** The sports palace, 1966: a round hall, a shallow white shell on slanting ribs. */
function palais(S, [b]) {
  const c = [1407.5, 624.6], white = 0xe8e4da, q = (r, n = 48) => circle(...c, r, n);
  S.flood = 0.5;
  S.prism(q(37), 0, 5, 0xc7bda9, { pat: [SLABS, 1.6, 1.2] }), S.prism(q(37.2), 0.8, 4.2, 0x33424b, { pat: [GLASS, 2, 3.4], lit: 0.8 });
  S.prism(q(39), 5, 11.6, 0x40525c, { pat: [GLASS, 1.7, 3.3], lit: 0.5 }), S.prism(q(40.3), 4.6, 5.4, white), S.prism(q(41), 11.4, 12.6, white);
  S.prism(q(39.6), 12.5, 17.5, 0xdcd9d0, { shape: 5, rh: 4.9, flood: 0.8 }), S.prism(q(6, 24), 17.2, 18.4, white);
  for (let k = 0; k < 32; k++) { const a = (k / 32) * 2 * Math.PI, at = (r) => [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r], w = [-Math.sin(a) * 0.3, Math.cos(a) * 0.3]; S.skin([[43.4, 0], [41, 12.4]].map(([r, y]) => [[-1, 0], [1, 0], [1, -1.6], [-1, -1.6]].map(([s, d]) => { const p = at(r + d); return [p[0] + w[0] * s, y, p[1] + w[1] * s]; })), white); }
  const F = S.face([c[0] - 34, c[1] + 22], [c[0] - 22, c[1] + 34], c);
  F.box(-6, F.L + 6, -8, 5.4, 4.4, 5, white), F.sign('ΑΛΕΞΑΝΔΡΕΙΟ ΜΕΛΑΘΡΟ', F.L / 2, 5.2, 5.75, 1.3, 0x3a3a38, { glow: 0.6 });
}
/** The archaeological museum, 1962, Patroklos Karantinos: low, white, strict; pillars before the door. */
function museum(S, [b]) {
  const [R, ...holes] = b.rings, white = 0xece6d8, F = S.face([1100, 763], [1063, 802], mid(R));
  S.flood = 0.5;
  S.prism(R, 0, 6.4, white, { pat: [SLABS, 1.8, 1.06], holes, roof: 0xbdb6a6 }), S.prism(grow(R, 0.1), 0, 0.7, 0xa9a08e, { holes }), S.prism(grow(R, 0.35), 5.9, 6.7, 0xf6f2e8, { holes, roof: 0xbdb6a6 });
  for (const E of S.around(R)) if (E.L > 9) E.box(1.2, E.L - 1.2, -0.1, 0.08, 4.1, 5.5, 0x33424b, { pat: [GLASS, 1.4, 1.4], lit: 0.4 });
  F.box(6, F.L - 6, 0, 6, 5.2, 6.3, 0xf6f2e8), F.columns(range(7.5, F.L - 7.5, 9), 5.2, 0.3, 0.5, 5.2, 0xf6f2e8, 10), F.box(5, F.L - 5, 0, 7, 0, 0.5, 0xcfc8b8), F.box(12, F.L - 12, 0, 0.16, 0.5, 4.6, GLASSY, { pat: [GLASS, 1.8, 4], lit: 0.9 });
  F.sign('ΑΡΧΑΙΟΛΟΓΙΚΟ ΜΟΥΣΕΙΟ', F.L / 2, 6, 5.75, 0.65, 0x4a4338);
}
/** The museum of Byzantine culture, 1993, Kyriakos Krokos: thin red brick between frames of bare concrete. */
function byzantium(S, [b]) {
  const [R, ...holes] = b.rings, brick = 0xc0866e, grey = 0xcdc7ba;
  S.flood = 0.5;
  S.prism(R, 0, 8.4, brick, { pat: [ROUGH, 0.55, 0.12], holes, roof: 0xb4aca0 });
  for (const y of [0, 4, 8]) S.prism(grow(R, 0.12), y, y + (y === 8 ? 0.9 : 0.42), grey, { holes, roof: 0xb4aca0 });
  for (const F of S.around(R)) { if (F.L < 3) continue; const n = Math.max(1, Math.round(F.L / 5.4)), w = F.L / n; F.fins(0, F.L, n, 0.42, -0.1, 0.14, 0, 8.4, grey); for (let k = 0; k < n; k++) if ((k + Math.round(F.L)) % 3 === 0) F.box(w * k + w * 0.32, w * (k + 1) - w * 0.32, -0.1, 0.1, 4.9, 7.6, 0x2c363c, { pat: [GLASS, 0.9, 2.7], lit: 0.5 }); }
  const F = S.face([1168, 928], [1185, 976], mid(R)), m = F.L * 0.3;
  F.box(m - 5, m + 5, -1, 6, 4, 4.5, grey), F.columns([m - 4.4, m + 4.4], 5.4, 0.28, 0, 4, grey, 8), F.sign('ΜΟΥΣΕΙΟ ΒΥΖΑΝΤΙΝΟΥ ΠΟΛΙΤΙΣΜΟΥ', F.L * 0.6, 0.14, 8.45, 0.5, 0x4a4338);
}
/** The town hall, 2009: slabs of pale stone and much glass round an open court. */
function townhall(S, [b]) {
  const [R, ...holes] = b.rings, pale = 0xe3dac6;
  S.flood = 0.4;
  S.prism(R, 0, 13.4, 0x3b4b54, { pat: [GLASS, 1.6, 3.6], from: 1, lit: 0.45, holes, roof: 0xb4aca0 });
  for (const y of [0, 4.3, 8, 11.7]) S.prism(grow(R, 0.3), y, y + 1.05, pale, { pat: [SLABS, 1.6, 1.05], holes, roof: 0xb4aca0 });
  S.prism(grow(R, 0.9), 13.2, 13.9, 0xf0ebdf, { holes, roof: 0xb4aca0 });
  for (const F of S.around(R)) if (F.L > 14) { F.fins(1, F.L - 1, Math.round(F.L / 6.4), 0.7, -0.1, 0.45, 0, 13.4, pale); F.box(F.L * 0.62, F.L * 0.62 + 5.5, -0.2, 0.5, 0, 13.4, 0xb9795a, { pat: [SLABS, 1.8, 0.9] }); }
  const F = S.around(R).sort((p, q) => Math.hypot(p.at(p.L / 2, 0)[0] - 1086, p.at(p.L / 2, 0)[1] - 988) - Math.hypot(q.at(q.L / 2, 0)[0] - 1086, q.at(q.L / 2, 0)[1] - 988))[0];
  F.sign('ΔΗΜΑΡΧΕΙΟ ΘΕΣΣΑΛΟΝΙΚΗΣ', F.L / 2, 0.32, 12.22, 0.8, 0x4a4338, { glow: 0.6 });
}
/** The Royal Theatre by the White Tower, 1940, built anew in 2009: a plain box of pale stone, a tall porch. */
function royal(S, [b]) {
  const R = b.rings[0], stone = 0xe5dac0, F = S.face([724, 809], [748, 768], mid(R)), E = S.around(R).sort((p, q) => q.L - p.L);
  S.flood = 0.55;
  S.prism(R, 0, 11.6, stone, { pat: [SLABS, 1.5, 0.97] }), S.prism(grow(R, 0.35), 11.4, 12.2, 0xf2ead8), S.prism(grow(R, 0.12), 0, 0.9, 0xb7ac95);
  const stage = grow(rect([[739, 844], [726, 857], [700, 833], [716, 802]]), -2);
  S.prism(stage, 11, 18.4, stone, { pat: [SLABS, 1.5, 1] }), S.prism(grow(stage, 0.3), 18.2, 18.9, 0xf2ead8);
  for (const G of E.slice(0, 4)) { const n = Math.round(G.L / 4.6); G.box(2, G.L - 2, 0, 0.7, 9.6, 10.4, 0xf2ead8), G.fins(2.4, G.L - 2.4, n, 0.75, 0, 0.6, 0.9, 9.6, 0xf2ead8), G.box(2.6, G.L - 2.6, -0.1, 0.08, 1.2, 9, 0x303c42, { pat: [GLASS, 1.55, 2.6], lit: 0.7 }); }
  E[0].sign('ΒΑΣΙΛΙΚΟ ΘΕΑΤΡΟ', E[0].L / 2, 0.72, 10, 0.72, 0x5a4a34, { serif: true, glow: 0.5 }), void F;
}
/** The officers' club at the top of the square of the White Tower. */
function officers(S, [b]) {
  const R = b.rings[0];
  modern(S, R, { h: 15.5, floors: 4, wall: 0xe9dfc9, bay: 2.8, base: 0.9, slab: 0.4 });
  for (const F of S.around(R)) if (F.L > 14) F.box(1, F.L - 1, -0.1, 0.12, 0.6, 3.9, SHADE, { pat: [GLASS, 1.6, 3.2], lit: 0.9 }), F.box(1, F.L - 1, 0, 2, 4, 4.4, 0x7a2e2a);
}
/** The old school of philosophy, 1888, Vitaliano Poselli, the first house of the university: pale yellow, a long front with a gable. */
function philosophy(S, [b]) {
  const [R, ...holes] = b.rings, col = 0xefe0ba;
  S.flood = 0.5;
  palace(S, R, { h: 14.8, floors: 3, wall: col, trim: 0xfaf6ea, bay: 3.6, cornice: 0.9, holes, roof: 0xa8583a });
  S.prism(grow(R, -0.4), 14.8, 16.6, 0xa8583a, { holes });
  for (const F of S.around(R).sort((p, q) => q.L - p.L).slice(0, 2)) { const m = F.L / 2; F.box(m - 7, m + 7, -1, 0.9, 0, 15, col, { pat: [NEO, 3.5, 4.6], from: 1 }), F.fins(m - 6.8, m + 6.8, 4, 0.7, 0.8, 1.15, 5.6, 14.6, WHITE), F.pediment(m - 7.6, m + 7.6, -3, 1.4, 15, 3.2, WHITE, col), light(F, m, 2.4, 0.2, 4.4, { v: 0.92, frame: WHITE, rim: 0.4, door: true, glass: 0x4a2f22 }); }
}

/** Name, footprints it replaces (or an outline of its own), recipe, from how far it is seen. */
const spot = (x, z, r = 3) => circle(x, z, r, 8);
export const TOWN = [
  ['Μακεδονία Παλλάς', ['w19791316'], makedonia, 1800],
  ['Μέγαρο Μουσικής', ['w19954785'], megaro, 1500],
  ['Μέγαρο Μουσικής, κτίριο Μ2', ['w545567508'], megaro2, 1000],
  ['Μέγας Αλέξανδρος', spot(818, 918, 6), alexander, 700],
  ['Ομπρέλες', spot(909, 1178, 4), umbrellas, 700],
  ['Αποθήκη 1', ['w30826640'], shed(), 700],
  ['Μουσείο Κινηματογράφου', ['w28464187'], shed({ sign: 'ΜΟΥΣΕΙΟ ΚΙΝΗΜΑΤΟΓΡΑΦΟΥ' }), 700],
  ['Αποθήκη Δ', ['w30826687'], shed(), 700],
  ['Αποθήκη Γ', ['w28464261'], shed(), 700],
  ['Επιβατικός Σταθμός Λιμένος', ['w971595444'], customs, 1200],
  ['Γερανός', spot(-499, 114, 5), crane(-0.8), 1500],
  ['Γερανός, δεύτερος', spot(-470, 128, 5), crane(2.3, 0x4f7a8c), 1500],
  ['Επιβατικός Σταθμός ΟΣΕ', ['w19859846'], station, 900],
  ['Δικαστικό Μέγαρο', ['r13084944'], courts, 900],
  ['Διοικητήριο', ['r13117462'], diikitirio, 900],
  ['Παλέ ντε Σπορ', ['w14789800'], palais, 1200],
  ['Αρχαιολογικό Μουσείο', ['r13081351'], museum, 500],
  ['Μουσείο Βυζαντινού Πολιτισμού', ['r13080751'], byzantium, 500],
  ['Δημαρχείο Θεσσαλονίκης', ['w265497603'], townhall, 600],
  ['Βασιλικό Θέατρο', ['w19855083'], royal, 700],
  ['Λέσχη Αξιωματικών', ['w182044285'], officers, 600],
  ['Παλαιά Φιλοσοφική', ['r2948144'], philosophy, 600],
];
