// Buildings at busy junctions of Athens that everybody who drives there knows, from how they look on photos. Same words as in thessaloniki-corners.mjs.
import { GLASS, grow } from '../site.mjs';
import { mid } from './shapes.mjs';

/** The gym where Κατεχάκη meets Κηφισίας: three floors of dark glass with a round nose to the junction, a board as high as the house, and a red gate. The name on it is ours. */
function gym(S, [b]) {
  const R = b.rings[0], metal = 0x34343c, glass = 0x20262d, black = 0x17171a, red = 0xb3202a, frame = 0xd8d9dc, low = 4.3, H = 3.9, top = low + 2 * H, c = mid(R);
  S.flood = 0.3;
  S.prism(grow(R, -0.5), 0, low, 0x1c1f23, { pat: [GLASS, 2.1, low], from: 0, lit: 0.95 });
  S.prism(R, low, top, glass, { pat: [GLASS, 1.6, H], from: low, lit: 0.6, roof: 0x5a5a5c });
  for (const [y, h, out] of [[low - 0.35, 0.8, 0.35], [low + H - 0.18, 0.36, 0.12]]) S.prism(grow(R, out), y, y + h, metal);
  S.prism(grow(R, 0.3), top - 0.3, top + 1.5, metal, { holes: [grow(R, -0.25)] });
  S.prism(grow(R, -6), top, top + 2.6, 0x4a4a50, { roof: 0x6a6a6c });
  // on the nose: the gate, and over it the board
  const F = S.face([3059.8, -2502.6], [3060.3, -2494.6], c), m = F.L / 2;
  const gate = [[-3.2, 0], [-4.1, 2.5], [-2.7, 4.7], [2.7, 4.7], [4.1, 2.5], [3.2, 0]].map(([u, y]) => [m + u, y]);
  const slab = (pts, v0, v1, col, o) => { const side = (v) => pts.map(([u, y]) => { const [x, z] = F.at(u, v); return [x, y, z]; }); S.skin([side(v0), side(v1)], col, o); };
  for (let k = 1; k < gate.length; k++) {
    const [p, q] = [gate[k - 1], gate[k]], inner = ([u, y]) => [m + (u - m) * 0.86, y * 0.9];
    slab([p, q, inner(q), inner(p)], -0.4, 2.2, red);
  }
  F.box(m - 2.6, m + 2.6, -0.3, 0.5, 0, 3.9, 0x2a2523, { pat: [GLASS, 1.3, 3.9], from: 0, lit: 1 });
  F.box(m - 2.9, m + 2.9, -0.2, 0.75, low + 1, top + 3.2, frame), F.box(m - 2.5, m + 2.5, 0.7, 0.82, low + 1.4, top + 2.8, black);
  // a barbell, and what everybody says
  const y = top + 0.9;
  F.box(m - 1.75, m + 1.75, 0.82, 0.92, y - 0.09, y + 0.09, frame);
  for (const s of [-1, 1]) for (const [u, h] of [[1.05, 0.85], [1.38, 0.62]]) F.box(m + s * u - 0.13, m + s * u + 0.13, 0.82, 0.98, y - h, y + h, red, { flood: 0.7 });
  F.sign('ΑΠΟ', m, 0.84, y - 2.15, 0.95, 0xffffff, { glow: 0.9 }), F.sign('ΔΕΥΤΕΡΑ', m, 0.84, y - 3.4, 0.95, 0xffffff, { glow: 0.9 }), F.sign('γυμναστήριο', m, 0.84, y - 4.4, 0.42, 0xe4595f, { glow: 0.9 });
  // along Κατεχάκη
  const E = S.face([3061.1, -2494.3], [3085.8, -2458.7], c);
  E.fins(4, E.L - 0.6, 9, 0.22, 0, 0.3, low + 0.4, top - 0.3, metal);
  E.box(11, 33, 0.28, 0.42, low + H + 0.5, low + H + 2.9, black), E.sign('ΕΓΓΡΑΦΕΣ ΚΑΘΕ ΙΑΝΟΥΑΡΙΟ', 22, 0.44, low + H + 1.7, 1.15, 0xffffff, { glow: 0.8 });
}

/** As in tools/more.mjs: name, place, outlines, recipe, from how far it is seen. */
export const CORNERS = [
  ['Γυμναστήριο στην Κατεχάκη', [3075, -2494], ['w427603687'], gym, 900],
];
