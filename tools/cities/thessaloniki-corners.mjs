// The large buildings at the junctions that most rides of Thessaloniki go through: ΧΑΝΘ, the Βελλίδειο and the State Theatre, from how they look today.
// Same words as in thessaloniki-landmarks.mjs. What stands and grows on the pavements there: src/cities/thessaloniki/corners.js.
import { ARCHED, GLASS, GLASSY, NEO, PUNCHED, SLABS, TILES, circle, grow } from '../site.mjs';
import { light } from '../more.mjs';
import { corner, lerp, mid, pace } from './shapes.mjs';

/** The wall between the two corners of an outline that are nearest to a and b. */
const wall = (S, R, a, b) => S.face(R[corner(R, a)], R[corner(R, b)], mid(R));
/** A straight bar between two points [x, y, z], as thick as 2 t. */
const bar = (S, a, b, t, col) => {
  const d = [b[0] - a[0], b[2] - a[2]], l = Math.hypot(...d) || 1, n = l > 0.05 ? [-d[1] / l, d[0] / l] : [1, 0], up = l > 0.05 ? [0, 1, 0] : [0, 0, 1];
  S.skin([a, b].map((p) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, u]) => [p[0] + n[0] * t * s + up[0] * t * u, p[1] + up[1] * t * u, p[2] + n[1] * t * s + up[2] * t * u])), col);
};

// ---------------------------------------------------------------- Πλατεία ΧΑΝΘ
/** The house of the ΧΑΝΘ, 1934: four floors in the colour of cream, windows two by two, round ones under the eaves, tiles, and over the door a gable with a curved top and a great round window. */
function xanth(S, [b]) {
  const R = b.rings[0], cream = 0xeadfbf, pale = 0xf6f0dd, stone = 0xcfc4a8, dark = 0x2f2c29, base = 1.9, H = [4.5, 4.3, 4.2], top = base + H[0] + H[1] + H[2];
  const c = [958, 638], F = S.face(R[corner(R, [963.7, 669.5])], R[corner(R, [990.2, 640.7])], c), G = S.face(R[corner(R, [990.2, 640.7])], R[corner(R, [953, 605.7])], c);
  S.flood = 0.5;
  S.prism(grow(R, 0.18), 0, base, stone, { pat: [SLABS, 1.6, 0.6] });
  S.prism(R, base, base + H[0] + H[1], cream, { pat: [PUNCHED, 2.6, (H[0] + H[1]) / 2], from: base, lit: 0.4 });
  S.prism(R, base + H[0] + H[1], top, cream, { pat: [ARCHED, 2.6, H[2]], from: base + H[0] + H[1], lit: 0.4, roof: TILES });
  for (const y of [base + H[0], base + H[0] + H[1]]) S.prism(grow(R, 0.16), y - 0.2, y + 0.14, pale);
  S.prism(grow(R, 0.75), top - 0.1, top + 0.3, pale, { roof: 0x9c5136 });
  // the roofs: one over each of the two long wings, and one over what lies between them
  const roof = (E, deep, u0 = 0, u1 = E.L) => S.prism(E.quad(u0 - 0.7, u1 + 0.7, -deep - 0.7, 0.7), top + 0.25, top + 3.5, 0x8a4a30, { shape: 2, rh: 3.2, roof: TILES });
  roof(F, 15.4), roof(G, 14.2, 7);
  for (const [E, us] of [[F, [4, F.L - 4]], [G, [14, 27, 41]]]) for (const u of us) E.box(u - 0.45, u + 0.45, -6, -5.2, top + 1, top + 4, cream), E.box(u - 0.6, u + 0.6, -6.15, -5.05, top + 4, top + 4.25, pale);
  // the windows, two by two between broad piers, and small ones to the cellar under each
  const pairs = (E, from, to) => {
    const n = Math.round((to - from) / 4.2), w = (to - from) / n, y2 = base + H[0] + H[1];
    E.box(from, to, -0.1, 0.05, base, top - 0.1, cream);
    for (let k = 0; k < n; k++) {
      const u = from + w * (k + 0.5), sides = [-0.8, 0.8];
      for (const [y, h] of [[base + 0.75, 3.3], [base + H[0] + 0.7, 2.9]]) { E.box(u - 1.65, u + 1.65, 0, 0.16, y - 0.25, y + h + 0.18, pale); for (const s of sides) E.box(u + s - 0.62, u + s + 0.62, 0, 0.2, y, y + h, dark, { pat: [GLASS, 0.62, 1.1], from: y, lit: 0.4 }); }
      E.box(u - 1.65, u + 1.65, 0, 0.2, y2 + 0.35, y2 + 0.6, pale);
      for (const s of sides) light(E, u + s, 1.24, y2 + 0.6, y2 + 3.35, { v: 0.05, frame: null, glass: dark, bars: [0.62, 1.1] });
      E.box(u - 1.4, u + 1.4, 0, 0.2, 0.75, 1.45, dark);
    }
  };
  const m = F.L / 2, half = 4.7;
  pairs(F, 1.1, m - half - 0.3), pairs(F, m + half + 0.3, F.L - 1.1), pairs(G, 1.1, G.L - 1.1);
  for (const E of [F, G]) for (const [p, q] of [[-0.16, 0.95], [E.L - 0.95, E.L + 0.16]]) E.box(p, q, -0.6, 0.24, base, top, pale);
  // the middle of it: walls that stand forward, and a curved top higher than the eaves
  F.box(m - half, m + half, -1, 0.85, 0, top + 0.2, cream, { pat: [SLABS, 40, 40] });
  const high = (u) => top + 0.2 + 3.1 * (0.5 + 0.5 * Math.cos((Math.PI * (u - m)) / (half + 0.5)));
  const line = Array.from({ length: 15 }, (_, k) => m - half - 0.1 + ((half * 2 + 0.2) * k) / 14);
  const lid = (v0, v1, y0, y1, col) => S.skin(line.map((u) => { const [p, q] = [F.at(u, v1), F.at(u, v0)]; return [[p[0], y1(u), p[1]], [q[0], y1(u), q[1]], [q[0], y0(u), q[1]], [p[0], y0(u), p[1]]]; }), col);
  lid(-1, 0.85, () => top + 0.1, high, cream), lid(-1.3, 1.2, (u) => high(u), (u) => high(u) + 0.36, pale);
  for (const s of [-1, 1]) F.box(m + s * half - 0.45, m + s * half + 0.45, 0.8, 1.05, base, top + 0.1, pale);
  // the round window in three parts, three straight ones under it, and the door
  const y3 = base + H[0] + H[1] + 0.8;
  light(F, m, 5.8, y3 - 0.1, y3 + 3.5, { v: 0.86, frame: pale, rim: 0.35, glass: dark, bars: [1.45, 1.2] });
  for (const s of [-1, 1]) F.box(m + s * 1.2 - 0.17, m + s * 1.2 + 0.17, 0.9, 1.02, y3 - 0.1, y3 + 3, pale);
  for (const [s, w] of [[-2.35, 1.1], [0, 2.1], [2.35, 1.1]]) light(F, m + s, w, base + H[0] + 0.9, base + H[0] + 3.5, { v: 0.86, frame: pale, rim: 0.18, glass: dark, flat: true });
  F.box(m - 3.4, m + 3.4, 0.85, 1.35, 0, 5.6, stone, { pat: [SLABS, 1.5, 0.62] }), light(F, m, 2.5, base * 0.55, 3.7, { v: 1.36, frame: pale, rim: 0.4, door: true, glass: 0x4a2f22 });
  F.steps(m - 3, m + 3, 1.36, 6, 0xd8d0bf, 0.17, 0.36), F.sign('Χ.Α.Ν.Θ.', m, 1.4, 5.02, 0.5, 0x5a4a34, { glow: 0.5 });
}

// ---------------------------------------------------------------- Στρατού and Γ' Σεπτεμβρίου
/** The Βελλίδειο, the congress centre of the fair, 1994: white walls, a roof of white steel tubes that reaches far out, hung from a cluster of masts, and a blue-green gate up a flight of steps. */
function vellidio(S, [b]) {
  const R = b.rings[0], white = 0xf1f1ec, steel = 0xf7f8f7, teal = 0x9ccacb, grey = 0xb9bcba, up = 3, top = 11.6;
  const F = wall(S, R, [1197.9, 795.2], [1244.4, 780.1]), out = (r) => grow(R, r);
  S.flood = 0.55;
  S.prism(R, 0, up, 0xc9c7bf, { pat: [SLABS, 2.4, 1.5] });
  S.prism(R, up, top - 1.5, white, { pat: [SLABS, 5.4, 1.35], from: up, roof: grey });
  for (const E of S.around(R)) if (E.L > 12) E.box(0.8, E.L - 0.8, -0.05, 0.1, up + 0.9, up + 3.9, GLASSY, { pat: [GLASS, 1.8, 3], from: up + 0.9, lit: 0.6 }), E.slabs(0, E.L, [up + 4.1], 0.7, -0.1, 0.5, white);
  S.prism(out(-1.2), top - 1.6, top + 0.3, GLASSY, { pat: [GLASS, 1.5, 1.8], from: top - 1.6, lit: 0.7 });
  /** A roof of steel tubes over a ring: two layers, the upper one further out, with struts between them all round. */
  const truss = (low, high, y, thick, step) => {
    S.prism(low, y - 0.12, y + 0.12, 0xd9dbda, { roof: grey }), S.prism(high, y + thick - 0.16, y + thick + 0.16, steel, { roof: 0xd7d9d8 });
    low.forEach((p, k) => {
      const p2 = low[(k + 1) % low.length], q = high[k], q2 = high[(k + 1) % low.length], L = Math.hypot(p2[0] - p[0], p2[1] - p[1]), n = Math.round(L / step);
      for (let s = 0; s < n; s++) {
        const at = (A, B, t, h) => [lerp(A[0], B[0], t), h, lerp(A[1], B[1], t)];
        bar(S, at(q, q2, s / n, y + thick), at(p, p2, (s + 0.5) / n, y), 0.085, steel), bar(S, at(p, p2, (s + 0.5) / n, y), at(q, q2, (s + 1) / n, y + thick), 0.085, steel);
      }
    });
  };
  // the outline as few straight sides: the roof does not follow every corner of the walls
  const u = [Math.cos(-0.314), Math.sin(-0.314)], v = [-u[1], u[0]], at = (p, q) => [1211 + u[0] * p + v[0] * q, 750 + u[1] * p + v[1] * q], box = (p0, p1, q0, q1, r) => [at(p0 - r, q0 - r), at(p1 + r, q0 - r), at(p1 + r, q1 + r), at(p0 - r, q1 + r)];
  const span = R.map((p) => [(p[0] - 1211) * u[0] + (p[1] - 750) * u[1], (p[0] - 1211) * v[0] + (p[1] - 750) * v[1]]), lim = (k) => [Math.min(...span.map((s) => s[k])), Math.max(...span.map((s) => s[k]))], [[p0, p1], [q0, q1]] = [lim(0), lim(1)];
  truss(box(p0, p1, q0, q1, 0.6), box(p0, p1, q0, q1, 5.2), top + 0.4, 1.7, 3.6);
  const gate = [p0 + 6, p0 + 27, q1 - 17, q1 + 2];
  truss(box(...gate, 0.4), box(...gate, 5), top + 2.7, 1.8, 3.4);
  // the masts, and the cables from them to the roof
  const heart = at((gate[0] + gate[1]) / 2, gate[2] + 5);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * 2 * Math.PI, m = [heart[0] + Math.cos(a) * 3.4, heart[1] + Math.sin(a) * 3.4], high = 29 + (k % 3) * 1.6;
    S.prism(circle(...m, 0.24, 8), top + 4, high, steel), S.prism(circle(...m, 0.12, 6), high, high + 1.4, steel);
    const far = [heart[0] + Math.cos(a) * 21, heart[1] + Math.sin(a) * 21];
    bar(S, [m[0], high - 3, m[1]], [far[0], top + 2.2 + (k % 2), far[1]], 0.035, 0xe3e5e5);
  }
  for (const y of [top + 9, top + 14]) S.prism(circle(...heart, 3.7, 16), y, y + 0.22, steel, { holes: [circle(...heart, 3.3, 16)] });
  // the gate, its steps down to the street, and a ramp beside them
  F.box(1.5, 13.5, -5, 3.4, up, top + 2.5, teal, { pat: [SLABS, 2, 2.1] }), F.box(5, 10, 3.35, 3.5, up, up + 5, 0x1f2a30, { pat: [GLASS, 1.6, 2.5], from: up, lit: 0.9 }), F.box(5, 10, 3.4, 3.7, up + 5.1, up + 7.6, 0x2c62b0);
  F.sign('ΙΩΑΝΝΗΣ ΒΕΛΛΙΔΗΣ', 7.5, 3.72, up + 6.6, 0.5, 0xffffff, { glow: 0.8 }), F.sign('ΣΥΝΕΔΡΙΑΚΟ ΚΕΝΤΡΟ', 7.5, 3.72, up + 5.8, 0.4, 0xffffff, { glow: 0.8 });
  const wide = [2.4, 12.6];
  F.box(...wide, 3.4, 6, 0, up, 0xcac6bb), F.steps(...wide, 6, 18, 0xd0ccc1, up / 18, 0.36);
  for (const e of [wide[0] - 0.35, wide[1]]) F.slope(e, e + 0.35, 3.4, 6.2, 0, up + 0.9, up + 0.9, white), S.skin([[6.2, up + 0.9], [12.6, 0.8]].map(([w, h]) => { const [p, q] = [F.at(e, w), F.at(e + 0.35, w)]; return [[p[0], h, p[1]], [q[0], h, q[1]], [q[0], -0.4, q[1]], [p[0], -0.4, p[1]]]; }), white);
  S.block([F.at(wide[0], 3), F.at(wide[0], 12.4), F.at(wide[1], 12.4), F.at(wide[1], 3)]);
}

// ---------------------------------------------------------------- the White Tower
/** The State Theatre, in the house of the Society for Macedonian Studies, 1962: a front that bows out between two ochre walls, tall windows between eight pillars, the name over them, and a round canopy with the banners of the season. */
function theatre(S, [b]) {
  const R = b.rings[0], ochre = 0xe3cf9c, pale = 0xe8e3d6, dark = 0x2b2b2c, top = 20.4, c = mid(R), line = [[739.5, 671.7], [737.3, 665.4], [736.8, 658.2], [737.8, 650.7], [740.7, 644.4]].map((p) => R[corner(R, p)]);
  const P = pace(line, 4.1), n = P.length - 1, bay = (k) => S.face(P[k], P[k + 1], [760, 658]);
  /** What lies in front of the bowed wall, from v0 to v1 metres out of it. */
  const bow = (v0, v1, y0, y1, col, o) => { const N = P.map((_, k) => { const a = P[Math.max(0, k - 1)], e = P[Math.min(n, k + 1)], l = Math.hypot(e[0] - a[0], e[1] - a[1]), s = [(e[1] - a[1]) / l, -(e[0] - a[0]) / l]; return s[0] * (760 - P[k][0]) + s[1] * (658 - P[k][1]) > 0 ? [-s[0], -s[1]] : s; }), at = (v) => P.map((p, k) => [p[0] + N[k][0] * v, p[1] + N[k][1] * v]); S.prism([...at(v1), ...at(v0).reverse()], y0, y1, col, o); };
  S.flood = 0.6;
  S.prism(R, 0, top, ochre, { pat: [NEO, 3.5, 3.4], from: 0.6, lit: 0.35, roof: 0xb4aca0 });
  S.prism(grow(R, 0.14), 0, 1.1, 0xa9a396), S.prism(grow(R, 0.9), top, top + 0.55, pale, { roof: 0xb4aca0 }), S.prism(grow(R, -3.4), top + 0.5, top + 3.9, ochre, { pat: [PUNCHED, 3, 3.2], from: top + 0.6, roof: 0xb4aca0 });
  // the front: glass below, a lattice at half height, tall windows above it
  bow(-0.4, 0.4, 0.9, 17.4, pale), bow(-0.3, 0.9, 17.2, top, ochre), bow(-0.3, 1.7, top, top + 0.6, pale, { roof: 0xb4aca0 });
  for (let k = 0; k < n; k++) {
    const B = bay(k), u = [0.55, B.L - 0.55];
    B.box(...u, 0, 0.48, 1, 4.7, GLASSY, { pat: [GLASS, 1.3, 3.6], from: 1, lit: 0.9 }), B.box(u[0] + 0.3, u[1] - 0.3, 0, 0.48, 8.1, 10.6, dark, { pat: [GLASS, 1.2, 1.3], from: 8.1, lit: 0.5 }), B.box(u[0] + 0.1, u[1] - 0.1, 0, 0.48, 11.7, 17, dark, { pat: [GLASS, 1.2, 1.3], from: 11.7, lit: 0.5 });
    B.box(...u, 0, 0.66, 10.7, 11.6, pale, { pat: [SLABS, 0.45, 0.45] });
  }
  for (let k = 0; k <= n; k++) { const B = bay(Math.min(k, n - 1)), e = k === n ? B.L : 0; B.box(e - 0.36, e + 0.36, -0.2, 1.25, 0, 17.3, pale); }
  bow(-0.2, 3.4, 4.8, 5.3, pale), bow(0.3, 1.1, 5.35, 7.7, 0xf2f0ea);
  for (let s = 0; s < 6; s++) bow(-0.2, 3.6 - s * 0.36, s * 0.17, (s + 1) * 0.17, 0xcfcabd);
  const M = bay(n >> 1), L = M.L / 2;
  M.sign('ΕΤΑΙΡΕΙΑ ΜΑΚΕΔΟΝΙΚΩΝ ΣΠΟΥΔΩΝ', L, 1.1, 18.35, 0.85, 0x6a5a3a, { glow: 0.5 }), M.sign('ΚΡΑΤΙΚΟ ΘΕΑΤΡΟ ΒΟΡΕΙΟΥ ΕΛΛΑΔΟΣ', L, 1.35, 6.2, 0.62, 0x9e2b25, { glow: 0.8 });
  // the walls at both ends of it: bare, with stones at the corner and two long banners
  for (const E of S.around(R)) {
    const near = Math.min(...[E.a, E.at(E.L, 0)].map((p) => Math.hypot(p[0] - 743, p[1] - 674))) < 2.5;
    if (!near || E.L < 20) continue;
    const u0 = Math.hypot(E.a[0] - 743, E.a[1] - 674) < 2.5 ? 0 : E.L - 9;
    E.box(u0, u0 + 9, -0.1, 0.3, 1, top, ochre), E.box(u0 === 0 ? 0 : E.L - 1.2, u0 === 0 ? 1.2 : E.L, -0.1, 0.45, 1, top, pale, { pat: [SLABS, 0.7, 0.7] });
    E.box(u0 + 3, u0 + 5.4, 0.3, 0.42, 8.6, 17, 0xb8322a), E.box(u0 + 3, u0 + 5.4, 0.3, 0.42, 4.4, 7.4, 0x8f2620), E.sign('ΘΕΑΤΡΟ', u0 + 4.2, 0.44, 12.6, 0.55, 0xf6efe2, { glow: 0.7 });
  }
}

export const CORNERS = [
  ['ΧΑΝΘ', ['w424636826'], xanth, 700],
  ['Βελλίδειο', ['w14790563'], vellidio, 900],
  ['Κρατικό Θέατρο', ['w19790720'], theatre, 700],
];
