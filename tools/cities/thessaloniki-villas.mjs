// The old houses of Thessaloniki: the villas of the Exoches along Vasilissis Olgas, the houses of the bankers in the centre, what the Ottomans left.
// Same words as in thessaloniki-landmarks.mjs.
import { ARCHED, ARCHES, GLASS, GLASSY, MARBLE, NEO, ROUGH, SHOP, SLABS, WHITE, circle, grow, palace, portico, range, rect } from '../site.mjs';
import { balcony, crown, flag } from '../centre.mjs';
import { across, dome, facing, light, out } from '../more.mjs';
import { arch, behind, corner, dice, gabled, lerp, mid, ring, row, uv } from './shapes.mjs';

const IRON = 0x33363a, SLATE = 0x6d7276, LEAD = 0x8d9298, BRICK = 0xb4705a, STONE = 0xcdbb98, WOOD = 0x5a3e2b;
const box4 = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/**
 * A house of about 1900 over its true outline: plinth, bands, framed windows on every wall, heavy eaves.
 * round: floors whose windows have round heads. roofs: [quad, kind, y0, rise, colour]: hip, tent (four slopes to a point), gable, cut (steep below, flat above).
 */
function villa(S, R, { h, floors = 2, wall, trim = WHITE, bay = 3, base = 1.2, w = 1.25, round = [], stuff = [ROUGH, 0.5, 0.22], brick = false, eave = 0.7, corners = true, roofs = [], glass = 0x2b353b, skip = 2.2 } = {}) {
  const H = (h - base) / floors, pat = brick ? stuff : undefined;
  S.prism(grow(R, 0.12), 0, base, 0xb8ae9b, { pat: [SLABS, 1.2, 0.6] }), S.prism(R, base, h, wall, { pat, roof: 0xb4aca0 });
  for (let f = 1; f < floors; f++) S.prism(grow(R, 0.12), base + H * f - 0.16, base + H * f + 0.14, trim);
  S.prism(grow(R, eave * 0.5), h - 0.75, h - 0.35, trim), S.prism(grow(R, eave), h - 0.35, h + 0.05, trim, { roof: 0xb4aca0 });
  for (const F of S.around(R)) {
    if (F.L < skip) continue;
    if (corners && F.L > 4) for (const [a, b] of [[-0.1, 0.5], [F.L - 0.5, F.L + 0.1]]) F.box(a, b, -0.3, 0.12, base, h - 0.7, trim);
    const n = Math.max(1, Math.round((F.L - 0.8) / bay)), p = F.L / n;
    for (let k = 0; k < n; k++) for (let f = 0; f < floors; f++) {
      const y = base + H * f + H * 0.2, top = base + H * (f + 1) - H * 0.17;
      light(F, p * (k + 0.5), w, y, top, { frame: trim, rim: 0.2, flat: !round.includes(f), glass, bars: [w / 2 - 0.02, 1.1], lit: 0.35 });
    }
  }
  for (const [q, kind, y, rise, col = 0xa5563c] of roofs) {
    const e = grow(q, eave + 0.05);
    if (kind === 'hip') S.prism(e, y, y + rise, col, { shape: 2, rh: rise - 0.08 });
    else if (kind === 'tent') S.prism(e, y, y + rise, col, { shape: 6, rh: rise - 0.08 }), S.prism(circle(...mid(q), 0.07, 5), y + rise - 0.3, y + rise + 1.1, IRON);
    else if (kind === 'cut') S.skin([[e, y], [grow(q, -rise * 0.32), y + rise]].map(([r, t]) => r.map((p) => [p[0], t, p[1]])), col), S.prism(grow(q, -rise * 0.32 + 0.12), y + rise - 0.1, y + rise + 0.18, trim);
    else gabled(S, q, y - 0.2, y, rise, wall, col, kind === 'gable' ? across(S.faces(q)[1]) : across(S.faces(q)[0]), { pat });
  }
}
/** A tower that grows out of a house: walls, windows on each side, eaves. */
function turret(S, q, y0, y1, wall, { trim = WHITE, pat, w = 1.1, round = true, eave = 0.5, rows = 1 } = {}) {
  S.prism(q, y0, y1, wall, { pat }), S.prism(grow(q, 0.12), y0 + 0.2, y0 + 0.5, trim), S.prism(grow(q, eave), y1 - 0.35, y1 + 0.05, trim);
  const H = (y1 - y0) / rows;
  for (const F of S.around(q)) if (F.L > 1.6) for (let k = 0; k < rows; k++) light(F, F.L / 2, Math.min(w, F.L - 0.7), y0 + H * k + H * 0.25, y0 + H * (k + 1) - H * 0.18, { frame: trim, rim: 0.18, flat: !round });
}
/** Two floors of open arches or columns before a wall. */
function loggia(F, u0, u1, n, { d = 2.6, y0 = 1.2, H = 4.4, floors = 2, col = WHITE, back = 0x40464a, rail = true } = {}) {
  const w = (u1 - u0) / n;
  F.box(u0 - 0.2, u1 + 0.2, 0, d + 0.2, 0, y0, 0xb8ae9b);
  for (let f = 0; f < floors; f++) {
    const y = y0 + H * f;
    F.box(u0 + 0.2, u1 - 0.2, -0.05, 0.06, y, y + H - 0.8, back, { pat: [GLASS, 1.2, H - 0.8], lit: 0.7 });
    for (let k = 0; k < n; k++) arch(F, u0 + w * (k + 0.5), w / 2 - 0.22, d - 0.35, d, y + H - 0.5 - (w / 2 - 0.22), y + H - 0.12, col, { n: 8 });
    F.columns(range(u0, u1, n + 1), d - 0.17, 0.17, y, y + H - 0.3 - (w / 2 - 0.22), col, 8);
    F.box(u0 - 0.35, u1 + 0.35, 0, d + 0.15, y + H - 0.2, y + H + 0.1, col);
    if (rail) F.S.prism(F.quad(u0, u1, d - 0.2, d), y, y + 0.95, col, { pat: [ARCHES, 0.4, 0.95], from: y, lit: 0 });
  }
}
const stairs = (F, u, w, h, col = 0xddd6c6) => F.steps(u - w / 2, u + w / 2, 0, Math.round(h / 0.17), col, 0.17, 0.33);

// ---------------------------------------------------------------- the villas
/** Casa Bianca, 1913, Pietro Arrigoni: white, loggias to the garden, roofs of grey slate in steep pieces. */
function casaBianca(S, [b]) {
  const R = b.rings[0], main = box4(1263.5, 3992, 1281.5, 4009.5), c = mid(main);
  S.flood = 0.6;
  villa(S, R, { h: 11.4, floors: 2, base: 1.8, wall: 0xf1ece0, trim: 0xfffdf6, round: [0], bay: 3.1, eave: 0.9, roofs: [[box4(1264, 3992.5, 1281, 4009), 'cut', 11.4, 4.2, SLATE]] });
  turret(S, box4(1262.6, 4004.4, 1268.6, 4010.6), 11.4, 15, 0xf1ece0, { trim: 0xfffdf6, w: 1.6 }), S.prism(grow(box4(1262.6, 4004.4, 1268.6, 4010.6), 0.6), 15, 19.4, SLATE, { shape: 6, rh: 4.3 });
  for (const [a, e] of [[[1281.5, 4009], [1281.5, 3992]], [[1263.5, 3992], [1263.5, 4009]]]) { const F = S.face(a, e, c); loggia(F, F.L / 2 - 4.6, F.L / 2 + 4.6, 3, { y0: 1.8, H: 4.7 }), stairs(F, F.L / 2, 5, 1.8); gabled(S, F.quad(F.L / 2 - 2.6, F.L / 2 + 2.6, -4, 0.3), 11.3, 13.4, 2, 0xf1ece0, SLATE, across(F)), light(F, F.L / 2, 1.5, 11.9, 14, { v: 0.3, frame: 0xfffdf6 }); }
}
/** The house of Mehmet Kapandji, 1893, Arrigoni: red brick under many steep roofs, a high pointed tower. */
function kapandji(S, [b]) {
  const R = b.rings[0], trim = 0xe6d5b2;
  S.flood = 0.55;
  villa(S, R, { h: 11.2, floors: 2, base: 1.6, wall: BRICK, brick: true, trim, round: [0, 1], bay: 2.9, eave: 0.8, roofs: [[box4(954.5, 3066.5, 973, 3084.5), 'hip', 11.2, 5.2, 0x9c4a35], [box4(952.8, 3074, 961.5, 3087), 'gable', 11.2, 4.4, 0x9c4a35], [box4(963, 3062.4, 969.2, 3075), 'gable', 11.2, 4.4, 0x9c4a35]] });
  const t = box4(969.4, 3065.6, 975, 3071.4);
  turret(S, t, 10.6, 18.2, BRICK, { trim, pat: [ROUGH, 0.5, 0.22], rows: 2, w: 1.3 }), S.prism(grow(t, 0.7), 18.2, 25.4, 0x9c4a35, { shape: 6, rh: 7.3 }), S.prism(circle(...mid(t), 0.08, 5), 25, 26.8, IRON);
  const F = S.face([974.5, 3084], [974.5, 3067], [964, 3076]);
  loggia(F, 6.5, 13.5, 3, { y0: 1.6, H: 4.7, col: trim }), stairs(F, 10, 3.6, 1.6);
}
/** The house of Ahmet Kapandji, 1905, by the same hand: pale walls with stripes of brick, a round window, wide eaves of carved wood. */
function kapandji2(S, [b]) {
  const R = b.rings[0], main = box4(1088.5, 2781.6, 1108.5, 2802);
  S.flood = 0.55;
  villa(S, R, { h: 12, floors: 2, base: 1.7, wall: 0xeee0c0, trim: 0xfaf4e4, round: [1], bay: 3, eave: 1.1, roofs: [[main, 'hip', 12, 3.6, 0xa5563c]] });
  for (const y of [3, 4.4, 8.4, 9.8]) S.prism(grow(R, 0.05), y, y + 0.35, BRICK);
  const t = box4(1108.6, 2784.6, 1114.8, 2791); turret(S, t, 11.8, 16.6, 0xeee0c0, { trim: 0xfaf4e4, w: 2.2 }), S.prism(grow(t, 0.9), 16.6, 20.6, 0xa5563c, { shape: 6, rh: 3.9 });
  const F = S.face([1108.5, 2781], [1088.5, 2781], mid(main));
  loggia(F, 6, 14, 3, { y0: 1.7, H: 5, col: 0xfaf4e4 }), stairs(F, 10, 4, 1.7), gabled(S, F.quad(6.4, 13.6, -6, 0.2), 11.8, 13.4, 2.8, 0xeee0c0, 0xa5563c, across(F));
  F.S.prism(F.quad(10 - 0.9, 10 + 0.9, 0.55, 0.62), 13.2, 14.9, 0x2b353b);
}
/** Villa Mordoch, 1905, Xenophon Paionidis: ochre with white trimmings, columns, and on its corner a turret with an onion for a roof. */
function mordoch(S, [b]) {
  const R = b.rings[0], wall = 0xe9c98f, trim = 0xfffaf0, c = [1167.2, 3708];
  S.flood = 0.65;
  villa(S, R, { h: 11.6, floors: 2, base: 1.6, wall, trim, round: [1], bay: 3, eave: 0.8, roofs: [[box4(1152.5, 3706.5, 1166, 3724.5), 'cut', 11.6, 2.6, 0x8d8f8d]] });
  const o = circle(...c, 3.5, 8);
  turret(S, o, 0, 11.6, wall, { trim, rows: 2, w: 1.3 }), turret(S, circle(...c, 3.1, 8), 11.6, 15.6, wall, { trim, w: 1.4, eave: 0.6 });
  S.skin([[3.4, 15.6], [3.9, 16.5], [3.7, 17.6], [2.6, 18.9], [1.2, 19.9], [0.45, 20.9], [0.12, 22.6]].map(([r, y]) => circle(...c, r, 16).map((p) => [p[0], y, p[1]])), 0x7f8f8c, { smooth: true });
  const F = S.face([1151.5, 3705], [1151.5, 3730], mid(R));
  portico(F, 8.5, 16.5, 4, { v: 2.6, r: 0.3, y0: 1.6, y1: 10.2, gable: 2, col: trim, steps: 8 }), balcony(F, 9.4, 15.6, 6.6, { stone: true, out: 1.8, col: trim });
}
/** Chateau Mon Bonheur, 1890, Frederic Charnot: a small castle of red brick with battlements and a corner tower. */
function bonheur(S, [b]) {
  const R = b.rings[0], q = box4(981, 3107, 997, 3114), wall = 0xb06a55, trim = 0xd9b48c, pat = [ROUGH, 0.5, 0.22];
  S.flood = 0.55;
  villa(S, R, { h: 9.6, floors: 2, base: 1.2, wall, brick: true, trim, round: [0, 1], bay: 2.6, eave: 0.4 });
  const teeth = (ring, y) => { for (const F of S.around(ring)) for (let u = 0.4; u < F.L - 0.2; u += 1.5) F.box(u, u + 0.8, -0.45, 0.25, y, y + 1.05, wall, { pat }); };
  S.prism(grow(q, 0.3), 9.6, 10.4, wall, { pat, holes: [grow(q, -0.3)] }), teeth(q, 10.4);
  const t = box4(995.5, 3106, 1002.4, 3112.8); turret(S, t, 0, 15.8, wall, { trim, pat, rows: 3, w: 1.1, eave: 0.35 }), S.prism(grow(t, 0.3), 15.8, 16.5, wall, { pat, holes: [grow(t, -0.3)] }), teeth(t, 16.5);
}
/** Villa Allatini, 1898, Vitaliano Poselli: a big house of red brick and white stone; a sultan was kept in it. */
function allatini(S, [b]) {
  const R = b.rings[0], wall = 0xb4705a, trim = 0xf0e8d6, tile = 0x8f4431;
  S.flood = 0.55;
  villa(S, R, { h: 15.6, floors: 3, base: 1.8, wall, brick: true, trim, round: [1], bay: 3.2, w: 1.35, eave: 0.9, roofs: [[box4(1268.5, 4376.5, 1281.5, 4413.5), 'cut', 15.6, 3.4, SLATE], [box4(1257.5, 4377, 1270, 4383), 'cut', 15.6, 3.4, SLATE], [box4(1260, 4407.2, 1270, 4414), 'cut', 15.6, 3.4, SLATE]] }), void tile;
  for (const [a, e] of [[[1284.5, 4386], [1284.5, 4398]], [[1268.5, 4405], [1267.5, 4385]]]) { const F = S.face(a, e, [1275, 4395]), m = F.L / 2; portico(F, m - 4.4, m + 4.4, 4, { v: 3, r: 0.34, y0: 1.8, y1: 6, gable: 0, col: trim, steps: 9 }), S.prism(F.quad(m - 4.6, m + 4.6, 3.4, 3.6), 7.3, 8.2, trim, { pat: [ARCHES, 0.4, 0.9], lit: 0 }); }
}
/** The New Mosque, 1902, Vitaliano Poselli, of the Jews who had become Muslims: Moorish arches, two clock towers over the front, stars. */
function yeni(S, [b]) {
  const q = b.rings[0], wall = 0xefe3c4, trim = 0xfaf5e6, F = S.face([1341, 1885], [1352, 1874], mid(q)), L = F.L, m = L / 2, D = 30;
  S.flood = 0.65;
  S.prism(grow(q, 0.2), 0, 1.3, 0xcfc4ab, { pat: [SLABS, 1.2, 0.6] }), S.prism(q, 1.3, 11.4, wall), S.prism(grow(q, 0.5), 11, 11.6, trim), S.prism(grow(q, 0.1), 6.2, 6.5, trim), S.prism(grow(q, 0.1), 11.6, 12.5, trim, { pat: [ARCHES, 0.6, 0.9], lit: 0, holes: [grow(q, -0.4)] });
  for (const E of S.around(q)) { const n = E.L > 20 ? 5 : 3, p = E.L / n; if (Math.abs(E.L - L) > 1 || E.a[0] > 1353) for (let k = 0; k < n; k++) light(E, p * (k + 0.5), 1.7, 2.2, 5.6, { frame: trim, rim: 0.35 }), light(E, p * (k + 0.5), 1.5, 7.2, 10, { frame: trim, rim: 0.35 }); }
  // the front: a porch with a horseshoe arch between two towers
  for (const u of [2.1, L - 2.1]) {
    const t = F.quad(u - 2, u + 2, -3.6, 0.6);
    S.prism(t, 0, 14.4, wall), S.prism(grow(t, 0.35), 14, 14.6, trim), S.prism(grow(t, 0.12), 6.2, 6.6, trim);
    const o = grow(t, -0.45); turret(S, o, 14.6, 18.2, wall, { trim, w: 1, eave: 0.35 }), S.prism(grow(o, 0.3), 18.2, 20.8, 0x8d9298, { shape: 5, rh: 2.4 });
    for (const [y0, y1] of [[2, 5.6], [7.4, 10.4]]) light(F, u, 1.3, y0, y1, { v: 0.6, frame: trim, rim: 0.35 });
    F.S.prism(F.quad(u - 0.75, u + 0.75, 0.6, 0.72), 11.6, 13.2, 0xf6f4ec), F.box(u - 0.05, u + 0.05, 0.72, 0.76, 12.4, 13, IRON), F.box(u - 0.05, u + 0.45, 0.72, 0.76, 12.35, 12.45, IRON);
  }
  F.box(4.4, L - 4.4, -0.1, 0.14, 1.3, 10.6, trim), light(F, m, 3.6, 1.4, 6, { v: 0.14, frame: BRICK, rim: 0.5, door: true, glass: WOOD }), ring(F, m, 2.3, 0.6, -0.1, 0.5, 4.2, trim, { n: 12 }), light(F, m, 3, 7.4, 10, { v: 0.14, frame: BRICK, rim: 0.3 });
  F.pediment(4.3, L - 4.3, -2, 0.3, 11.6, 2.2, trim, wall);
  const c = F.at(m, -D * 0.56); dome(S, circle(...c, 5.6, 8), 11.6, 3.2, 4.4, { wall, trim, tiles: LEAD, side: 4.3, cross: 0 }), S.prism(circle(...c, 0.08, 6), 19, 20.8, 0xc9b061), stairs(F, m, 6, 1.3);
}
/** The Government's Little Palace over the sea at Mikro Emvolo, 1956: pale walls, columns, a flag. */
function palataki(S, [b]) {
  const R = b.rings[0], c = mid(R), F = S.face([-357, 5430], [-374, 5434], c), B = S.face([-366, 5470], [-352, 5465], c);
  S.flood = 0.6;
  palace(S, R, { h: 10.4, floors: 2, wall: 0xf0e6cd, trim: WHITE, bay: 3.6, cornice: 0.8, base: 1.2 });
  for (const E of [F, B]) { const m = E.L / 2; portico(E, m - 5.4, m + 5.4, 4, { v: 2.6, r: 0.4, y0: 1.2, y1: 9.6, gable: 2.6, col: WHITE, inner: 0xf0e6cd, steps: 6 }); }
  flag(F, F.L / 2, -8, 10.4, 'gr', 7);
}
/** A plain villa of those years, for the ones that have no story of their own. */
const plain = (o, f) => (S, [b]) => { S.flood = 0.5; const R = b.rings[0], q = grow(rect(R), -0.4); villa(S, R, { roofs: [[q, 'hip', o.h, o.rise ?? 3, o.tile]], ...o }); f?.(S, R, q); };
/** The mansion of Jacob Modiano, 1906, now the folk museum: brick with bands of stone, a tall loggia, roofs like a French castle. */
const modianoHouse = plain({ h: 13.6, floors: 3, base: 1.4, wall: 0xb87a64, brick: true, trim: 0xefe3c8, round: [1], bay: 3, eave: 0.8, rise: 0, tile: SLATE, roofs: [] }, (S, R, q) => {
  S.skin([[grow(q, 0.7), 13.6], [grow(q, -1.4), 18]].map(([r, y]) => r.map((p) => [p[0], y, p[1]])), SLATE), S.prism(grow(q, -1.3), 17.9, 18.3, 0xefe3c8);
  const F = S.faces(q).sort((p, e) => p.at(p.L / 2, 0)[0] - e.at(e.L / 2, 0)[0])[0], m = F.L / 2;
  loggia(F, m - 4.5, m + 4.5, 3, { y0: 1.4, H: 4.1, floors: 3, col: 0xefe3c8 }), S.prism(F.quad(m - 4.9, m + 4.9, 0, 3), 13.6, 17.4, SLATE, { shape: 6, rh: 3.7 });
});

// ---------------------------------------------------------------- the centre
/** The Red House by Agia Sofia, 1926: the mansion of Longos, brick and white arches in the Byzantine taste. */
function redHouse(S, [b]) {
  const R = b.rings[0], wall = 0xb0604c, trim = 0xeadfc9;
  S.flood = 0.6;
  S.prism(grow(R, -1), 0, 4.2, GLASSY, { pat: [SHOP, 1.7, 4], lit: 0.9 }), S.prism(R, 4.2, 21, wall, { pat: [ROUGH, 0.5, 0.22] }), S.prism(grow(R, 0.35), 4, 4.6, trim), S.prism(grow(R, 0.9), 20.7, 21.2, 0x7c3a2a, { roof: 0xa5563c }), S.prism(grow(R, 0.95), 21.2, 23.2, 0xa5563c, { shape: 0 });
  for (const F of S.around(R)) {
    if (F.L < 2.5) continue;
    const n = Math.max(1, Math.round(F.L / 3.1)), p = F.L / n;
    for (const u of [0, F.L]) F.box(u - 0.4, u + 0.4, -0.6, 0.15, 0, 4.2, trim);
    for (let k = 0; k < n; k++) {
      const u = p * (k + 0.5);
      for (let f = 0; f < 4; f++) { const y = 5.3 + f * 4; light(F, u, 1.5, y, y + 2.7, { frame: trim, rim: 0.28, flat: f === 1 || f === 2, bars: [0.73, 1.3] }); }
      if (F.L > 9 && k % 3 === 1) for (const y of [8.6, 12.6]) balcony(F, u - 1.4, u + 1.4, y + 0.2, { col: trim, stone: true });
    }
    for (const y of [8.4, 16.5]) F.box(0, F.L, 0, 0.12, y, y + 0.3, trim);
  }
}
/** The arcade of the old Bank of Salonica, 1907, Vitaliano Poselli. The clock in its gable has shown six past eleven since the earthquake of 20 June 1978. */
function malakopi(S, [b]) {
  const R = b.rings[0], F = S.face(R[corner(R, [-126, -528])], R[corner(R, [-110, -549])], mid(R)), wall = 0xe8dcc0, trim = 0xf8f2e2, L = F.L, m = L / 2;
  S.flood = 0.6;
  palace(S, R, { h: 11.2, floors: 2, wall, trim, bay: 3.8, cornice: 0.8 });
  F.box(m - 4.8, m + 4.8, -1, 0.6, 0, 11.6, wall), light(F, m, 4, 0.1, 5.2, { v: 0.6, frame: trim, rim: 0.5, door: true, glass: 0x2a2622 }), ring(F, m, 2.2, 0.5, 0.5, 1, 3.2, trim, { n: 12 }), light(F, m, 3.2, 6.4, 10.2, { v: 0.6, frame: trim, rim: 0.4 }), balcony(F, m - 2.6, m + 2.6, 6.1, { stone: true, out: 1.7, col: trim });
  for (const u of [m - 4.4, m + 4.4]) F.box(u - 0.4, u + 0.4, 0.5, 0.95, 0.8, 11, trim);
  F.box(m - 5.1, m + 5.1, -1, 1.2, 11.4, 11.9, trim), S.prism(F.quad(m - 4.2, m + 4.2, -0.8, 0.7), 11.9, 15.8, wall, { shape: 4, rh: 2.2, dir: across(F) });
  const at = (y) => F.at(m, 0.74), c = at();
  S.skin([[0.02, 1.15], [0.1, 1.15]].map(([v, r]) => Array.from({ length: 20 }, (_, k) => { const a = (k / 20) * 2 * Math.PI, p = F.at(m + Math.cos(a) * r, 0.7 + v); return [p[0], 13.7 + Math.sin(a) * r, p[1]]; })), 0xf6f4ec), void c;
  F.beam(m, 13.7, m - 0.4, 14.2, 0.08, 0.82, 0.85, IRON), F.beam(m, 13.7, m + 0.45, 14.4, 0.06, 0.82, 0.85, IRON);
}
/** The Modiano market, 1925, Eli Modiano: a stone front with a gable, a street under glass behind it. */
function modianoMarket(S, [b]) {
  const [R, ...holes] = b.rings, wall = 0xe4d8bd, trim = 0xf4ecd8, c = mid(R);
  S.flood = 0.6;
  S.prism(R, 0, 9.6, wall, { pat: [SLABS, 1.6, 0.8], holes: holes.length ? holes : undefined }), S.prism(grow(R, 0.5), 9.2, 9.8, trim);
  const q = rect(R), E = S.faces(q);
  for (const F of E) {
    const long = F.L > 40, n = Math.round(F.L / 4.6), p = F.L / n;
    for (let k = 0; k < n; k++) light(F, p * (k + 0.5), 2.9, 0.4, 5, { v: 0.1, frame: trim, rim: 0.3, lit: 0.95, shop: true, bars: [1.45, 4.6] }), light(F, p * (k + 0.5), 1.6, 6, 8.6, { v: 0.1, frame: trim, flat: true });
    if (long) continue;
    const m = F.L / 2;
    F.box(m - 6, m + 6, -2, 0.7, 0, 11, wall), light(F, m, 6, 0.2, 7.6, { v: 0.7, frame: trim, rim: 0.6, lit: 1, bars: [1.5, 1.6] }), F.pediment(m - 6.6, m + 6.6, -3, 1.2, 11, 3, trim, wall);
    for (const u of [m - 5.2, m + 5.2]) F.box(u - 0.45, u + 0.45, 0.6, 1, 0.8, 10.8, trim);
    F.sign('ΑΓΟΡΑ ΜΟΔΙΑΝΟ', m, 0.75, 9.6, 0.95, 0x5a4a34, { serif: true, glow: 0.6 });
  }
  const F = E.find((e) => e.L > 40), D = E.find((e) => e.L < 40).L, r = F.quad(3, F.L - 3, -D / 2 - 5, -D / 2 + 5);
  S.prism(r, 9.6, 14, 0x9fb2b8, { shape: 1, rh: 3, dir: out(F), pat: [GLASS, 1.6, 2], lit: 1, roof: 0xa9bcc2 }), void c;
}
/** Domes low over a thick wall: baths and markets of the Ottomans. list: [x, z, r, y of the wall under it, drum]. */
function domes(S, R, h, list, { wall = 0xb99a7a, lead = 0xa5644a, pat = [ROUGH, 0.55, 0.26], seed = 5, windows = 0 } = {}) {
  S.flood = 0.5;
  S.prism(R, 0, h, wall, { pat, roof: 0xb09a80 }), S.prism(grow(R, 0.25), h - 0.3, h + 0.05, 0xd2bd98);
  for (const [x, z, r, y = h, drum = 1.2] of list) dome(S, circle(x, z, r, 8), y, drum, r * 0.72, { wall, trim: 0xd2bd98, tiles: lead, side: r * 0.77, cross: 0, round: 20 });
  if (windows) for (const F of S.around(R)) if (F.L > 5) row(F, Math.round(F.L / windows), 1.1, h * 0.5, h * 0.8, { frame: 0xd2bd98, rim: 0.2 });
  void seed;
}
const yahudi = (S, [b]) => { domes(S, b.rings[0], 6.6, [[10.5, -246, 6.4, 6.6, 2.2], [-1, -239, 3.8], [3.4, -231.4, 2.6], [-8, -235, 2.4], [-3.5, -229, 2.3], [17, -240.5, 3.2], [4.4, -238, 1.8]], { windows: 6 }); };
const bezesteni = (S, [b]) => {
  const R = b.rings[0], q = rect(R), [F, E] = S.faces(q), D = E.L;
  domes(S, R, 9, [0, 1, 2].flatMap((k) => [0.27, 0.73].map((t) => [...F.at(F.L * ((k + 0.5) / 3), -D * t), 4.1, 9, 1.8])), { wall: 0xc2a27e, lead: LEAD });
  for (const G of S.faces(q)) { const n = Math.round(G.L / 4.2), p = G.L / n; for (let k = 0; k < n; k++) light(G, p * (k + 0.5), 2.4, 0.3, 3.3, { v: 0.1, frame: 0xe0cfae, lit: 0.9, shop: true, bars: [1.2, 3] }), light(G, p * (k + 0.5), 1, 5.6, 7.4, { v: 0.1, frame: 0xe0cfae }); G.box(0, G.L, 0, 1.2, 3.8, 4, 0x7a2e2a); }
};
const alatza = (S, [b]) => {
  const R = b.rings[0], ends = [[740, -750], [766, -764]].map((p) => corner(R, p)), DEEP = 4.6;
  // its outline has the porch in it: the walls begin behind that
  domes(S, behind(R, ends, DEEP), 9.4, [[758.7, -746.3, 5.7, 9.4, 2.4], [764.6, -736, 5.7, 9.4, 2.4], [748, -743.9, 2.6, 9.4, 0.8], [766.4, -754.1, 2.4, 9.4, 0.8]], { wall: 0xbfa07c, windows: 5 });
  const F = S.face(R[ends[0]], R[ends[1]], mid(R)); // the porch: five arches under five small domes
  const n = 5, w = F.L / n; for (let k = 0; k < n; k++) { arch(F, w * (k + 0.5), w / 2 - 0.35, -0.5, 0, 3.4, 6.6, 0xd8c3a0, { n: 8 }), dome(S, circle(...F.at(w * (k + 0.5), -DEEP / 2), 2.1, 8), 6.6, 0.6, 1.5, { wall: 0xbfa07c, tiles: 0xa5644a, side: 1.6, cross: 0, round: 14 }); }
  F.columns(range(0.3, F.L - 0.3, n + 1), -0.3, 0.3, 0, 3.5, MARBLE, 10), F.box(0, F.L, -DEEP, 0, 6.2, 6.6, 0xd8c3a0);
};
const hamza = (S, [b]) => {
  const [R, ...holes] = b.rings, wall = 0xb99a7a, pat = [ROUGH, 0.55, 0.26];
  S.flood = 0.45;
  S.prism(R, 0, 6.2, wall, { pat, holes }), S.prism(grow(R, 0.25), 5.9, 6.3, 0xd2bd98, { holes }), S.prism(circle(92, -550, 9.4, 4).map((p) => p), 0, 9.6, wall, { pat }), dome(S, circle(92, -550, 8.4, 8), 9.6, 2.6, 6.2, { wall, trim: 0xd2bd98, tiles: LEAD, side: 6.4, cross: 0, round: 28 });
  for (const F of S.around(R)) if (F.L > 6) row(F, Math.round(F.L / 3.8), 2.1, 0.4, 4.2, { frame: 0xd2bd98, lit: 0.2, rim: 0.3 });
};
/** The Bank of Greece, 1933: marble, a porch of Ionic columns at each end of the block. */
function bank(S, [b]) {
  const R = b.rings[0], c = mid(R);
  S.flood = 0.55;
  palace(S, R, { h: 19, floors: 4, wall: 0xeee6d2, trim: MARBLE, bay: 3.7, cornice: 1.1, ground: 1, attic: 3 });
  // [the ends of the wall, how much of the porch there is room for: Μητροπόλεως runs right behind the block]
  for (const [a, e, deep] of [[[-214, -307], [-187, -288], 1], [[-245, -261], [-219, -243], 0]]) {
    const E = S.face(R[corner(R, a)], R[corner(R, e)], c), v = Math.max(...R.map((p) => uv(E, p)[1])), F = S.face(E.at(0, v), E.at(E.L, v), c), m = F.L / 2, out = deep ? 2.6 : 1.6;
    F.box(m - 8, m + 8, 0, out, 0, 1.4, MARBLE), F.columns(range(m - 6.6, m + 6.6, 6), out - 0.8, 0.55, 1.4, 14.2, MARBLE, 14), F.box(m - 7.8, m + 7.8, -0.5, out + 0.1, 14.2, 15.8, MARBLE), F.sign('ΤΡΑΠΕΖΑ ΤΗΣ ΕΛΛΑΔΟΣ', m, out + 0.15, 15, 0.8, 0x5a4a34, { serif: true }), light(F, m, 2.6, 1.5, 6, { frame: MARBLE, door: true, glass: WOOD });
    if (deep) F.steps(m - 8, m + 8, out, 7, MARBLE, 0.2);
  }
}
export const VILLAS = [
  ['Casa Bianca', ['w195271899'], casaBianca, 700],
  ['Βίλα Μεχμέτ Καπαντζή', ['w27445351'], kapandji, 800],
  ['Βίλα Αχμέτ Καπαντζή', ['w223426850'], kapandji2, 600],
  ['Βίλα Μορντώχ', ['w195271328'], mordoch, 700],
  ['Château Mon Bonheur', ['w223440576'], bonheur, 600],
  ['Βίλα Αλλατίνι', ['w223434666'], allatini, 700],
  ['Γενί Τζαμί', ['w162034659'], yeni, 700],
  ['Παλατάκι', ['w194787995'], palataki, 1200],
  ['Βίλα Σάλεμ', ['w223419001'], plain({ h: 10.4, floors: 2, base: 1.4, wall: 0xe3cdb0, round: [1], bay: 2.9, rise: 2.8 }), 500],
  ['Βίλα Χιρς', ['w223437584'], plain({ h: 12.4, floors: 3, base: 1.2, wall: 0xf0dfb8, round: [0], bay: 3.1, rise: 3.2 }), 500],
  ['Λαογραφικό Μουσείο', ['w223427552'], modianoHouse, 700],
  ['Ορφανοτροφείο Αλλατίνι', ['w655972334'], plain({ h: 9.8, floors: 2, base: 1.2, wall: 0xb87a64, brick: true, trim: 0xe9dcc0, round: [0, 1], bay: 3, rise: 3 }), 500],
  ['Τουρκικό Προξενείο', ['w132618911'], plain({ h: 10.2, floors: 3, base: 0.8, wall: 0xe7b7a4, bay: 2.8, rise: 2.4 }), 400],
  ['Κόκκινο Σπίτι', ['w52456784'], redHouse, 700],
  ['Στοά Μαλακοπή', ['w23189951'], malakopi, 500],
  ['Αγορά Μοδιάνο', ['r17416084'], modianoMarket, 500],
  ['Γιαχουντί Χαμάμ', ['w23190012'], yahudi, 500],
  ['Μπεζεστένι', ['w23189946'], bezesteni, 500],
  ['Αλατζά Ιμαρέτ', ['w158773003'], alatza, 500],
  ['Χαμζά Μπέη Τζαμί', ['r13117463'], hamza, 600],
  ['Τράπεζα της Ελλάδος', ['w27035319'], bank, 600],
];
