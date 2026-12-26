// Thessaloniki's walls, stadiums, statues, airport: what is long, round or stands in the open.
// Same words as in thessaloniki-landmarks.mjs.
import fs from 'node:fs';
import { CONCRETE, GLASS, GLASSY, MARBLE, OFFICE, ROUGH, SLABS, SLOTS, WHITE, circle, grow, range, rect } from '../site.mjs';
import { flag } from '../centre.mjs';
import { across, light } from '../more.mjs';
import { BRONZE, limb, person, plinth, rider, turn } from './statues.mjs';
import { ringArea } from '../geo.mjs';
import { corner, dice, gabled, lerp, mid, uv } from './shapes.mjs';

const IRON = 0x33363a, RUBBLE = 0xc2ae8c, TILE = 0xbd8a70, MARBLED = 0xe9e2d2;

// ---------------------------------------------------------------- the walls
const LINES = JSON.parse(fs.readFileSync(new URL('./thessaloniki-walls.json', import.meta.url)));
const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Teeth along the top of a wall between two points. */
function teeth(S, F, y, { from = 0.4, step = 2.1, w = 1.25, h = 1.15, v0 = 0.35, v1 = 1, col = RUBBLE } = {}) {
  for (let u = from; u + w < F.L; u += step) F.box(u, u + w, v0, v1, y, y + h, col, { pat: [ROUGH, 0.46, 0.21] });
}
/** Rubble with rows of brick, eight metres high and two thick, as Theodosius had it built; it goes up and down with its hill, lost its teeth here and there, and is lower where it is a ruin (1). Round the Λευκός Πύργος only its foot is left (2). */
function wall(S, lines) {
  const r = dice(17 + lines.length);
  S.flood = 0.7;
  for (const [ruins, pts] of lines) {
    let wave = r() * 6;
    S.block(pts, false);
    for (let k = 1; k < pts.length; k++) {
      const L = far(pts[k - 1], pts[k]), n = Math.max(1, Math.round(L / 9)), tower = !ruins && pts.length > 5 && L > 3.5 && L < 13 && k > 1 && k < pts.length - 1;
      for (let i = 0; i < n; i++) {
        const at = (t) => [lerp(pts[k - 1][0], pts[k][0], t), lerp(pts[k - 1][1], pts[k][1], t)], a = at(i / n), b = at((i + 1) / n);
        if (far(a, b) < 0.8) continue;
        const F = S.face(a, b, [a[0] + (b[1] - a[1]), a[1] - (b[0] - a[0])]);
        S.settle([a, b], 0);
        wave += 0.7;
        const sway = Math.sin(wave) + Math.sin(wave * 2.3) * 0.6, h = ruins > 1 ? 1 : ruins ? 2.4 + sway * 0.7 : tower ? 9.6 + sway * 0.25 : 7.6 + sway * 0.55, e = 0.35, whole = !ruins && (tower || sway > 0.1), o = { pat: [ROUGH, 0.46, 0.21], roof: 0xa89a78 };
        if (whole) F.box(-e, F.L + e, -1, 1, 0, h, RUBBLE, o);
        else if (ruins > 1) F.box(-e, F.L + e, -0.6, 0.6, 0, h, RUBBLE, o);
        else F.slope(-e, F.L + e, -1, 1, 0, h - r() * 0.8, h + r() * 0.5, RUBBLE, o);
        for (const y of ruins > 1 ? [] : ruins ? [1.1] : [1.9, 4.2, 6.3]) if (y < h - 0.8) F.box(-e, F.L + e, -1.04, 1.04, y, y + 0.42, TILE, { pat: [ROUGH, 0.36, 0.1] });
        if (whole) teeth(S, F, h, { from: 0.2 });
      }
    }
  }
}
const groups = new Map();
for (const l of LINES) { const c = mid(l[1]), k = `${Math.floor((c[0] - 100) / 450)},${Math.floor((c[1] - 100) / 450)}`; (groups.get(k) ?? groups.set(k, []).get(k)).push(l); }
const WALLS = [...groups.values()].map((lines, i) => [`Τείχη ${i + 1}`, lines.flatMap(([, p]) => p), (S) => wall(S, lines), 800]);
/** The tower of the Chain at the top of the walls: round, of plain stone, 15th century. */
function trigonion(S, [b]) {
  const c = mid(b.rings[0]), q = (r) => circle(...c, r, 28), col = 0xcdbb9a, o = { pat: [ROUGH, 0.9, 0.45] };
  S.flood = 0.9;
  S.prism(q(12.2), 0, 1.6, col, o), S.prism(q(11.6), 0, 15.4, col, o), S.prism(q(11.8), 9.2, 9.6, 0xbba888), S.prism(q(11.95), 15, 15.5, 0xbba888);
  for (const F of S.around(q(11.7))) { F.box(0.3, F.L - 0.75, -0.8, 0.1, 15.5, 16.8, col, o); }
  S.around(q(11.6)).forEach((F, k) => k % 4 === 1 && F.box(F.L / 2 - 0.3, F.L / 2 + 0.3, -0.05, 0.05, k % 8 === 1 ? 5.4 : 11.2, k % 8 === 1 ? 6.6 : 12.3, 0x2a2622));
}
/** Heptapyrgion, the fortress on the top of the city, a prison until 1989: high walls round a yard, ten towers, a white band of old writing over the gate. */
function heptapyrgion(S, [b]) {
  const R = b.rings[0], c = mid(R), o = { pat: [ROUGH, 0.46, 0.21], roof: 0xa89a78 }, n = R.length, L = (k) => far(R[k % n], R[(k + 1) % n]);
  S.flood = 0.8;
  S.prism(R, 0, 9.4, RUBBLE, { ...o, holes: [grow(R, -2.4)] });
  for (const y of [2.4, 5, 7.4]) S.prism(grow(R, 0.05), y, y + 0.45, TILE, { pat: [ROUGH, 0.36, 0.1], holes: [grow(R, -1)] });
  for (const F of S.around(R)) if (F.L > 6) teeth(S, F, 9.4, { v0: -0.8, v1: 0 });
  // three or more short walls in a row go round a tower
  let from = 0; while (L(from) < 13) from++;
  for (let k = from + 1; k < from + n; k++) {
    let e = k; while (e < from + n && L(e) < 13) e++;
    if (e - k >= 3) { const t = Array.from({ length: e - k + 1 }, (_, i) => R[(k + i) % n]); S.prism(t, 0, 13.4, RUBBLE, o), S.prism(grow(t, 0.06), 11, 11.4, TILE, { pat: [ROUGH, 0.36, 0.1] }); for (const F of S.around(t)) if (F.L > 2.5) teeth(S, F, 13.4, { v0: -0.75, v1: 0.02 }); }
    k = e;
  }
  // the low houses of the prison show over the wall
  S.prism(grow(R, -13), 0, 8, 0xd8c7a0, { pat: [OFFICE, 3, 3.4], roof: 0xa8583a });
  const F = S.around(R).find((f) => f.L > 20 && f.n[1] > 0.5) ?? S.around(R)[0], m = F.L / 2; light(F, m, 2.8, 0, 3.8, { frame: MARBLED, rim: 0.5, door: true, glass: 0x4a3a2c }), F.box(m - 1.8, m + 1.8, 0, 0.1, 4.6, 5.4, MARBLED), void c;
}

// ---------------------------------------------------------------- stadiums
/** Masts with lamps, four or so, forty metres high. */
function masts(S, list, c, h = 38) {
  for (const p of list) {
    const l = far(p, c), d = [(c[0] - p[0]) / l, (c[1] - p[1]) / l], F = S.face([p[0] - d[1] * 3.4, p[1] + d[0] * 3.4], [p[0] + d[1] * 3.4, p[1] - d[0] * 3.4], [p[0] - d[0] * 9, p[1] - d[1] * 9]);
    S.skin([[0, 0.75], [h, 0.35]].map(([y, r]) => circle(...p, r, 8).map(([x, z]) => [x, y, z])), 0xb9bcbc, { smooth: true, whole: true });
    F.box(-0.2, F.L + 0.2, -0.3, 0.1, h - 1, h + 5.4, 0x8d9092, { whole: true });
    for (let k = 0; k < 4; k++) F.box(0.1, F.L - 0.1, 0.1, 0.32, h - 0.6 + k * 1.5, h + 0.4 + k * 1.5, 0xf3f1e6, { pat: [SLABS, 0.95, 1], flood: 1.6 });
  }
}
/** How far a point is from a ring. */
const apart = (p, ring) => Math.min(...ring.map((a, i) => { const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return far(p, [a[0] + dx * t, a[1] + dz * t]); }));
/** Stands in steps round a pitch, on slanting ribs of concrete. */
function bowl(S, outer, inner, h, { seats, ribs = 7, wall: col = CONCRETE, stripe, steps = 6, gate = 0x3c4144 }) {
  S.flood = 0.4;
  S.prism(outer, h - 3.2, h, col, { pat: [SLABS, 2.4, 1.6], holes: [grow(outer, -0.5)] });
  if (stripe) S.prism(grow(outer, 0.06), h - 1.5, h - 0.5, stripe, { holes: [grow(outer, -0.3)] });
  // below the stands: bare concrete, and a gate of sheet metal between every other pair of ribs
  const back = grow(outer, -3.4);
  S.prism(back, 0, h - 1.6, 0xb9b1a1, { pat: [SLABS, 3.5, 1.35], holes: [inner] }), S.prism(grow(back, 0.05), 0, 1.2, 0x8b867b, { holes: [grow(back, -1)] });
  for (const F of S.around(back)) if (F.L > 5) for (let n = Math.max(1, Math.round(F.L / (ribs * 2))), k = 0; k < n; k++) { const u = (F.L * (k + 0.5)) / n; F.box(u - 1.7, u + 1.7, 0, 0.12, 0, 3.3, 0x77736a), F.box(u - 1.45, u + 1.45, 0.05, 0.16, 0, 3, gate, { pat: [SLABS, 0.48, 3.1] }), F.box(u - 0.45, u + 0.45, 0.1, 0.2, 3.5, 4.3, 0xf2efe6); }
  const wide = Math.min(17, ...outer.map((p) => apart(p, inner))) - 0.8;
  for (let k = 0; k < steps; k++) S.prism(grow(inner, ((k + 1) / steps) * wide), 0, 1.2 + ((h - 2) * (k + 1)) / steps, 0x9c968a, { roof: seats[k % seats.length], holes: [grow(inner, (k / steps) * wide)] });
  for (const F of S.around(outer)) { const n = Math.max(1, Math.round(F.L / ribs)); for (let k = 0; k < n; k++) { const u = (F.L * (k + 0.5)) / n, P = (v, y) => [-0.22, 0.22].map((e) => { const p = F.at(u + e, v); return [p[0], y, p[1]]; }); S.skin([[P(-3.2, 0), P(-2, 0)], [P(-0.9, h - 3.2), P(0.1, h - 3.2)]].map(([a, b]) => [a[0], a[1], b[1], b[0]]), col); } }
}
function toumba(S, [b]) {
  const [R, I] = b.rings; bowl(S, R, I, 13, { seats: [0x2a2a2c, 0xe8e6e0, 0x2a2a2c], stripe: 0x26262a, wall: 0xdedad0 });
  const c = mid(I); masts(S, [[2598, 2068], [2650, 1966], [2764, 2070], [2706, 2174]], c);
}
/** The Kaftanzoglio, 1960: a wide low bowl with a running track, arches of thin concrete towards the street. */
function kaftanzoglio(S, [b]) {
  const [R, I] = b.rings; bowl(S, R, I, 9, { seats: [0x4a6fa5, 0x4a6fa5, 0xc9c6bd], wall: 0xe6e0d2, ribs: 6.5, steps: 5 }); masts(S, [[2140, 700], [2282, 684], [2325, 806], [2190, 876]], mid(I), 34);
}
/** The stadium of Charilaou: four stands apart from each other, the eastern one with a roof. */
function charilaou(S, own) {
  const c = [2436, 3600];
  S.flood = 0.4;
  own.slice(1).forEach((b, i) => {
    const q = rect(b.rings[0]), F = S.faces(q).reduce((x, y) => { const d = (f) => far(f.at(f.L / 2, 0), c); return y.L > 20 && d(y) > d(x) ? y : x; }), D = S.faces(q).find((f) => Math.abs(f.d[0] * F.d[0] + f.d[1] * F.d[1]) < 0.3).L, h = D > 15 ? 13 : 9;
    for (let k = 0; k < 6; k++) S.prism(F.quad(0.2, F.L - 0.2, (-D * (k + 1)) / 6, (-D * k) / 6), 0, 1.4 + ((h - 1.4) * (5 - k)) / 5, 0xa39c8e, { roof: k % 2 ? 0xe3c04a : 0xd8b23c });
    F.box(0, F.L, -0.4, 0.2, h - 3.4, h + 1.1, 0xe4dfd2, { pat: [SLABS, 2.6, 1.5] }), F.box(0, F.L, 0.18, 0.26, h - 1.4, h - 0.4, 0xd8b23c), F.box(1, F.L - 1, -0.2, 0.06, 0.4, 4, 0x3a3c3c, { pat: [GLASS, 3.4, 3.4], lit: 0.4 });
    F.fins(0.4, F.L - 0.4, Math.round(F.L / 6), 0.45, 0, 0.8, 0, h - 3.2, CONCRETE);
    if (i === 0) F.slope(0, F.L, -D * 0.8, 1, h + 5, h + 5.6, h + 5.6, 0xd6d9da), F.fins(1, F.L - 1, 9, 0.3, -1.4, -1, h, h + 5.4, 0xb9bcbc);
  });
  masts(S, [[2363.5, 3533.5], [2469.5, 3498.5], [2518, 3664], [2396, 3706]], c, 36); // inside the streets round it
}

// ---------------------------------------------------------------- the airport, the big shops
/** Two halls of glass and what joins them. The roads to the departures run past them one floor up, half under roofs: those stand on posts between the road and the doors. */
function airport(S, own) {
  const [first, side, link, second, wide, ...roofs] = own.map((b) => b.rings[0]), INLAND = [0.86, 0.5], WHITISH = 0xf2f1ec;
  const hall = (r, h) => (S.prism(r, 0, h - 0.8, 0x3d4d56, { pat: [GLASS, 1.8, 3.4], lit: 0.8, roof: 0xb9bcbc }), S.prism(grow(r, 0.3), 3.6, 4.3, 0xe4e2db, { roof: 0xb9bcbc }), S.prism(grow(r, 1.4), h - 1, h + 0.2, WHITISH, { roof: 0xc9cbca }));
  const facing = (r) => S.around(r).filter((F) => F.L > 9).reduce((m, F) => (F.n[0] * INLAND[0] + F.n[1] * INLAND[1] > m.n[0] * INLAND[0] + m.n[1] * INLAND[1] ? F : m)), LANE = [2996.4, 11990.2]; // where a lane goes through between the posts
  const posts = (F, n, v) => F.columns(range(2, F.L - 2, n).filter((u) => far(F.at(u, -v), LANE) > 5), -v, 0.32, 0, 11.1, WHITISH);
  S.flood = 0.5;
  hall(first, 11.2), hall(side, 11.1), hall(link, 11.15), hall(second, 16);
  gabledGlass(S, rect(wide));
  const [front] = S.around(rect(wide)).sort((p, q) => q.L - p.L || q.n[0] - p.n[0]).slice(0, 2).sort((p, q) => q.n[0] - p.n[0]);
  posts(front, Math.round(front.L / 14), 12), front.sign('THESSALONIKI', front.L / 2, 0.1, 13.1, 2, 0x274a86, { glow: 1 });
  for (const r of roofs) {
    if (Math.abs(ringArea(r)) < 200) S.prism(r, 10.7, 10.95, 0x8fa9b2, { roof: 0xbfd0d4 });
    else S.prism(r, 10.4, 11.2, WHITISH, { roof: 0xd6d8d7 }), posts(facing(r), 2, 8.6);
  }
  for (const r of [first, second]) for (const F of S.around(r).filter((G) => G.L > 24)) {
    F.fins(2, F.L - 2, Math.round(F.L / 9), 0.5, 0.2, 0.9, 0, 10.4, WHITISH);
    if (F.L > 80 && F.n[0] * INLAND[0] + F.n[1] * INLAND[1] < 0) F.sign('THESSALONIKI', F.L / 2, 1.6, r === first ? 12.6 : 17.4, 2, 0x274a86, { glow: 1 });
  }
}
function gabledGlass(S, q) { const F = S.faces(q)[0]; S.prism(q, 11, 15.4, 0xf2f1ec, { shape: 4, rh: 3.6, dir: across(F, 90), roof: 0xdadcdb }); }
function control(S, [b]) {
  const c = mid(b.rings[0]), q = (r, n = 8) => circle(...c, r, n);
  S.prism(q(3), 0, 27, 0xe9e6dc, { pat: [SLABS, 2, 3] }), S.prism(q(4.6), 26.6, 27.6, 0xf2f1ec), S.prism(q(4.2), 27.6, 31.2, 0x2f4450, { pat: [GLASS, 1.6, 3.6], lit: 1 }), S.prism(q(4.9), 31.2, 32, 0xf2f1ec), S.prism(q(0.12, 5), 32, 38, 0xc9493a);
}
/** The mall of Pylaia: low, warm walls, roofs of tiles, built like a small town. */
function mall(S, [b]) {
  const R = b.rings[0], r = dice(9);
  S.flood = 0.5;
  S.prism(R, 0, 10.4, 0xe6cfa2, { roof: 0xb9b2a2 }), S.prism(grow(R, 0.3), 0, 1, 0xb9a88d), S.prism(grow(R, 0.35), 9.9, 10.9, 0xf2e6cb, { roof: 0xb9b2a2 });
  for (const F of S.around(R)) { if (F.L < 11) continue; const n = Math.round(F.L / 11), w = F.L / n; for (let k = 0; k < n; k++) { const u = w * (k + 0.5), c = [0xd99a62, 0xc9764f, 0xe9d9b6, 0xdcb27a][Math.floor(r() * 4)]; if (r() < 0.55) F.box(u - w * 0.42, u + w * 0.42, -3, 0.5, 0, 11.2 + r() * 2.4, c); light(F, u, w * 0.5, 0.2, 4.4, { v: 0.5, frame: 0xf2e6cb, flat: true, lit: 0.95, shop: true, bars: [w / 6, 4.2] }), light(F, u, 1.6, 6, 8.6, { v: 0.5, frame: 0xf2e6cb }); } }
}

// ---------------------------------------------------------------- statues
const statue = (f) => (S) => { S.flood = 0.9; f(S, [S.x, S.z]); };
const SEA = Math.atan2(56.8, -43); // down Aristotelous street
const venizelos = statue((S, c) => { plinth(S, c, SEA, [2.6, 3.4, 2.6], { steps: 3 }), person(S, [c[0], 3.4, c[1]], SEA, 3.6); });
/** The philosopher on his square, sitting; whoever rubs his toe becomes wise. */
const aristotle = statue((S, c) => {
  const look = SEA + 2.4, k = 1.25, at = [c[0], 1, c[1]], L = (line, sides = 9) => limb(S, at, look, k, line, 0x6d5f44, sides);
  plinth(S, c, look, [3.2, 1, 2.2], { steps: 1, col: 0xd9d2c2 });
  const [x, z] = turn([-0.45, 0], look); S.prism([[-0.5, -0.45], [0.3, -0.45], [0.3, 0.45], [-0.5, 0.45]].map((p) => turn(p, look)).map(([a, e]) => [c[0] + x + a, c[1] + z + e]), 1, 1.72, 0xcfc8b8);
  L([[-0.35, 0.55, 0, [0.24, 0.27]], [-0.3, 0.8, 0, [0.2, 0.23]], [-0.24, 1.12, 0, [0.18, 0.26]], [-0.2, 1.28, 0, [0.09, 0.12]]], 12), L([[-0.18, 1.24, 0, 0.07], [-0.14, 1.36, 0, 0.09], [-0.1, 1.48, 0, [0.12, 0.095]], [-0.12, 1.58, 0, [0.08, 0.07]], [-0.12, 1.62, 0, 0.02]]), L([[-0.02, 1.4, 0, [0.05, 0.05]], [0.02, 1.3, 0, [0.06, 0.06]], [0, 1.2, 0, 0.02]]);
  for (const s of [-0.14, 0.14]) L([[-0.3, 0.6, s, [0.16, 0.14]], [0.12, 0.62, s * 1.1, 0.13], [0.2, 0.52, s * 1.1, 0.11], [0.2, 0.1, s * 1.1, 0.075], [0.22, 0.04, s * 1.1, 0.06]]), L([[0.16, 0.04, s * 1.1, 0.05], [0.42, 0.03, s * 1.15, 0.045]]);
  L([[-0.24, 1.2, 0.24, 0.075], [-0.1, 0.92, 0.32, 0.06], [0.14, 0.78, 0.2, 0.05]]), L([[-0.24, 1.2, -0.24, 0.075], [-0.12, 0.94, -0.32, 0.06], [0.06, 1.1, -0.2, 0.05]]), L([[0.1, 0.72, 0, [0.09, 0.22]], [0.2, 0.35, 0, [0.05, 0.24]], [0.18, 0.06, 0, [0.06, 0.26]]]);
});
const constantine = statue((S, c) => { plinth(S, c, 0.72, [4.4, 4.2, 2.2], { steps: 3 }), rider(S, [c[0], 4.2, c[1]], 0.72, 2.5); });
const standing = (look, tall, block, o) => statue((S, c) => { plinth(S, c, look, block, { steps: 2 }), person(S, [c[0], block[1], c[1]], look, tall, o); });
/** The sign of the Fair by George Zongolopoulos, 1966: seventeen metres of steel, plates on tall posts. */
const fair = statue((S, c) => {
  const steel = 0xb4babd, r = dice(23), P = (u, v) => { const [x, z] = turn([u, v], 0.5); return [c[0] + x, c[1] + z]; }, box = (u0, u1, v0, v1, y0, y1) => S.prism([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], y0, y1, steel, { whole: true });
  S.prism(circle(...c, 3.4, 20), 0, 0.6, 0xcfc8b8);
  for (const [u, v, h] of [[-1.5, 0, 14.6], [-0.5, 0.5, 17], [0.5, -0.4, 16], [1.5, 0.2, 13.2]]) box(u - 0.11, u + 0.11, v - 0.11, v + 0.11, 0, h);
  for (let k = 0; k < 15; k++) { const y = 3 + k * 0.92, a = -1.9 + r() * 1.4, w = 1.1 + r() * 1.9; box(a, a + w, -0.75 + r() * 0.5, 0.35 + r() * 0.6, y, y + 0.1 + (k % 3 === 0 ? 0.7 : 0)); }
});
const spot = (x, z, r = 2.5) => circle(x, z, r, 8);

export const GROUNDS = [
  ...WALLS,
  ['Πύργος Τριγωνίου', ['w19804199'], trigonion, 1500],
  ['Επταπύργιο', ['w978511541'], heptapyrgion, 2500],
  ['Γήπεδο Τούμπας', ['r1626844', 'w117889579'], toumba, 2500],
  ['Καυτανζόγλειο Στάδιο', ['r549039', 'r3290224'], kaftanzoglio, 2000],
  ['Γήπεδο Χαριλάου', ['w14805722', 'w423237077', 'w423237078', 'w423237080', 'w423237083'], charilaou, 2500],
  ['Αεροδρόμιο Μακεδονία', ['w1317852977', 'w1319271186', 'w1319271187', 'w1317852976', 'w1319271188', 'w1317851054', 'w1317851055', 'w1317851056', 'w1317851057', 'w1317852973', 'w1317852974', 'w1317852975'], airport, 2500],
  ['Πύργος Ελέγχου', ['w163193737'], control, 3000],
  ['Mediterranean Cosmos', ['w162295435'], mall, 1200],
  ['Ελευθέριος Βενιζέλος', spot(315, -406), venizelos, 500],
  ['Αριστοτέλης', spot(33, 29), aristotle, 300],
  ['Κωνσταντίνος Α΄', spot(-453, -860, 3), constantine, 500],
  ['Φίλιππος Β΄', spot(749, 704), standing(2.2, 3.4, [2.4, 2.8, 2.4], { col: 0x5b6a60, staff: 2.6, arm: 'out' }), 400],
  ['Παύλος Μελάς', spot(679, 597), standing(2.4, 2.4, [1.8, 2.6, 1.8]), 350],
  ['Θεόδωρος Κολοκοτρώνης', spot(979, 583), standing(2.4, 2.6, [2, 2.8, 2], { arm: 'out' }), 350],
  ['Χρυσόστομος Σμύρνης', spot(469, -142), standing(2.4, 2.4, [1.6, 1.8, 1.6], { robe: true, staff: 1.75 }), 350],
  ['Ίων Δραγούμης', spot(859, 814), standing(2.4, 2.1, [1.5, 2, 1.5]), 300],
  ['Κωνσταντίνος Καραμανλής', spot(928, 1066), standing(2.4, 2.8, [1.6, 1, 1.6]), 300],
  ['Γλυπτό της ΔΕΘ', spot(1118, 216, 4), fair, 900],
];
