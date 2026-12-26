// The entrances of the metro: stairs that really go down through the pavement, parapets, moving stairs, lifts, and the signs with
// the M. tools/rail.mjs found the places; the holes in the ground were cut when the map was made (tools/chunk-worker.mjs).
import * as THREE from 'three';
import { LOOK } from '#look';
import { Build, buildMaterial, Frame, GRANITE, IRON, MARBLE, PIT, PLAIN, SHEET, STEEL, STONE, TILES, TREADS, Works } from './build.js';
import { CLOSE, MIDDLE } from './rings.js';
import { load } from '../files.js';
import { fit, spent } from './photo.js';
import { SMALL } from '../level.js';
import { drawOpen } from './open.js';
import { layRailway } from './rails.js';
import { Trains } from './trains.js';
import { outline } from '../../tools/rail.mjs';

const KERB = 0.14, WALL = 0.3, RISE = 0.16, RUN = 0.31, DEPTH = 4.4; // of the passage under the street
const WHITE = 0xeceae3, SAND = 0xd9c9a6, GREY = 0x9a9a98, CHROME = 0xb4b7b8, GREEN = 0x16352a, TILE = 0x7fb8a2, BLACK = 0x101113, CONCRETE = 0xa9a69e;
const { lines: LINE, ring: RING, field: FIELD, ink: INK, M, sea: SEA, map: MAP, ends: ENDS, build: BUILD, glass: GLASS, stars: STARS, behind: BEHIND = '#e9efe9', board: BOARD, sign: SIGN, roof: ROOF, posts: POSTS } = LOOK.metro;
const SURFACES = { GRANITE, PLAIN, SHEET, STEEL };

/** One picture with everything there is to read. Cells: [x, y, w, h] in it, of 1024 by 1024. */
function sheet(stations) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), cells = new Map(), N = 1024;
  c.width = c.height = N;
  g.fillStyle = '#fff', g.fillRect(0, 0, N, N);
  g.textAlign = 'center', g.textBaseline = 'alphabetic';
  const write = (text, x, y, size, most, bold = 700) => ((g.font = `${bold} ${size}px "Helvetica Neue", Arial, sans-serif`), g.fillText(text, x, y, most));
  // the round sign: our own M in a ring
  g.fillStyle = BEHIND, g.fillRect(0, 0, 256, 256);
  g.fillStyle = RING, g.beginPath(), g.arc(128, 128, 126, 0, 7), g.fill();
  g.fillStyle = FIELD, g.beginPath(), g.arc(128, 128, 102, 0, 7), g.fill();
  g.save(), g.translate(128, 128), g.strokeStyle = INK, g.lineWidth = 25, g.lineJoin = 'miter', g.miterLimit = 8, g.beginPath();
  if (M === 'leaning') g.transform(1, 0, 0.22, 1, 0, 0), g.moveTo(-57, 50), g.lineTo(-57, -38), g.lineTo(0, 30), g.lineTo(57, -38), g.lineTo(57, 50);
  else for (const s of [-1, 1]) g.moveTo(0, 58), g.lineTo(0, -8), g.arc(s * 31, -8, 31, s < 0 ? 0 : Math.PI, s < 0 ? Math.PI : 0, s < 0), g.lineTo(s * 62, 84); // two round arches, whose outer feet run into the ring
  g.stroke(), g.restore();
  cells.set('M', [0, 0, 256, 256]);
  // a map of the lines, as on every post
  g.save(), g.translate(256, 0), g.fillStyle = '#e4ecef', g.fillRect(0, 0, 192, 256), g.beginPath(), g.rect(4, 4, 184, 248), g.clip();
  g.fillStyle = '#b9d3df', g.beginPath();
  for (let k = 0; k < SEA.length; k += 2) g.lineTo(SEA[k], SEA[k + 1]);
  g.fill();
  g.strokeStyle = '#c9ccc6', g.lineWidth = 1.5;
  for (let k = 0; k < 16; k++) g.beginPath(), g.moveTo(k * 17 - 30, 0), g.lineTo(k * 14 + 20, 256), g.moveTo(0, k * 18), g.lineTo(192, k * 17 - 14), g.stroke();
  g.lineWidth = 5;
  for (const [line, ...pts] of MAP) {
    g.strokeStyle = LINE[line], g.beginPath();
    for (let k = 0; k < pts.length; k += 2) g.lineTo(pts[k], pts[k + 1]);
    g.stroke();
  }
  g.restore(), cells.set('map', [256, 0, 192, 256]);
  // a lift, and the board over the stairs
  g.fillStyle = '#1f4fa3', g.fillRect(448, 0, 128, 128), g.fillStyle = '#fff', g.fillRect(472, 46, 80, 66), g.fillStyle = '#1f4fa3', g.fillRect(510, 50, 4, 58);
  g.fillStyle = '#fff';
  for (const [x, s] of [[490, 1], [534, -1]]) g.beginPath(), g.moveTo(x - 12, 26 + s * 9), g.lineTo(x + 12, 26 + s * 9), g.lineTo(x, 26 - s * 9), g.fill();
  cells.set('lift', [448, 0, 128, 128]);
  g.fillStyle = '#f2f3ef', g.fillRect(576, 0, 448, 64), g.fillStyle = '#1d1f22';
  write('Αποβάθρες', 740, 31, 27, 300), write('Platforms', 740, 55, 20, 300, 500), write('↓', 940, 48, 44, 60);
  cells.set('down', [576, 0, 448, 64]);
  stations.forEach((s, k) => {
    const x = k < 32 ? (k % 4) * 256 : 576, y = k < 32 ? 256 + Math.floor(k / 4) * 96 : 64 + (k - 32) * 96, stripe = s.lines.map((l) => LINE[l]);
    g.fillStyle = s.old ? '#f7f7f2' : BOARD?.[0] || '#e6ece4', g.fillRect(x, y, 256, 96);
    if (s.old) g.strokeStyle = '#17191a', g.lineWidth = 6, g.strokeRect(x + 5, y + 5, 246, 86);
    else stripe.forEach((col, i) => ((g.fillStyle = col), g.fillRect(x + (256 * i) / stripe.length, y, 256 / stripe.length + 1, 11)));
    g.fillStyle = (!s.old && BOARD?.[1]) || '#15171a';
    write(s.old ? s.name.toLocaleUpperCase('el').normalize('NFD').replace(/\u0301/g, '') : s.name, x + 128, y + 53, 40, 232), write(s.latin, x + 128, y + 80, 25, 232, 500);
    cells.set(s.name, [x, y, 256, 96]);
  });
  // the name once more in capitals, for the bands of the roofs: three to a row under the boards, room for 18, each as wide as it is
  if (ROOF) stations.forEach((s, k) => {
    const x = (k % 3) * 341, y = 736 + Math.floor(k / 3) * 48, name = s.name.toLocaleUpperCase('el').normalize('NFD').replace(/\u0301/g, '');
    g.fillStyle = BOARD[0], g.fillRect(x, y, 341, 48), g.fillStyle = BOARD[1];
    g.font = '700 38px "Helvetica Neue", Arial, sans-serif';
    const w = Math.min(330, g.measureText(name).width + 12);
    write(name, x + w / 2, y + 38, 38, w - 8), cells.set('band ' + s.name, [x, y, w, 48]);
  });
  // where the trains go that run in the open
  ENDS.forEach((to, k) => { g.fillStyle = '#0b0a08', g.fillRect(832, 64 + k * 48, 192, 48), (g.fillStyle = '#ffb02e'), write(to, 928, 64 + k * 48 + 35, 31, 176), cells.set(to, [832, 64 + k * 48, 192, 48]); });
  const t = spent(new THREE.CanvasTexture(fit(c)));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  /** Corners of a cell, for a face whose corners run bottom left, bottom right, top right, top left. */
  const cell = (name) => { const [x, y, w, h] = cells.get(name), e = 1; return [[x + e, y + h - e], [x + w - e, y + h - e], [x + w - e, y + e], [x + e, y + e]].map(([u, v]) => [u / N, 1 - v / N]); };
  /** How many times as wide as high it is. */
  cell.wide = (name) => cells.get(name)[2] / cells.get(name)[3];
  return { map: t, cell };
}

/** A round sign with name and map between two steel posts, readable from both sides. */
function totem(B, cell, F, g, name) {
  for (const v of [-0.7, 0.7]) B.lathe(F, 0, v, [[0.14, 0], [0.14, 0.03], [0.075, 0.03], [0.075, 3.38], [0.05, 3.45], [0, 3.47]].map(([r, y]) => [r, g + y]), CHROME, STEEL, SMALL ? 7 : 12);
  const n = SMALL ? 18 : 30, y = g + 3.28, R = 0.62, T = 0.1, uv = cell('M'), mid = [(uv[0][0] + uv[1][0]) / 2, (uv[0][1] + uv[2][1]) / 2], half = [(uv[1][0] - uv[0][0]) / 2, (uv[2][1] - uv[0][1]) / 2];
  for (let k = 0; k < n; k++) {
    const [a, b] = [k, k + 1].map((i) => [Math.cos((i / n) * Math.PI * 2), Math.sin((i / n) * Math.PI * 2)]);
    for (const s of [1, -1]) {
      // the M must not be seen in a mirror from behind
      const P = (c) => F.at(s * T, -s * c[0] * R, y + c[1] * R), nor = F.dir(s, 0), w = (c) => [mid[0] + c[0] * half[0], mid[1] + c[1] * half[1]];
      for (const [q, t] of [[F.at(s * T, 0, y), mid], [P(a), w(a)], [P(b), w(b)]]) B.vert(q, nor, 0xffffff, t[0], t[1], SHEET, 1);
    }
    const rim = (c, u) => F.at(u, c[0] * R, y + c[1] * R), d = F.dir(0, (a[0] + b[0]) / 2);
    B.quad(rim(a, -T), rim(a, T), rim(b, T), rim(b, -T), [d[0], (a[1] + b[1]) / 2, d[2]], CHROME, STEEL);
  }
  for (const s of [-1, 1]) B.box(F, -0.03, 0.03, s > 0 ? R - 0.02 : -0.7, s > 0 ? 0.7 : -R + 0.02, y - 0.04, y + 0.04, CHROME, STEEL);
  const board = (y0, y1, what, glow) => {
    B.box(F, -0.07, 0.07, -0.63, 0.63, g + y0, g + y1, CHROME, STEEL);
    for (const s of [1, -1]) {
      const e = 0.035, P = (v, h) => F.at(s * 0.074, -s * v, g + h);
      B.quad(P(-0.63 + e, y0 + e), P(0.63 - e, y0 + e), P(0.63 - e, y1 - e), P(-0.63 + e, y1 - e), F.dir(s, 0), 0xffffff, SHEET, cell(what), glow);
    }
  };
  board(2.06, 2.54, name, 0.9), board(0.78, 1.98, 'map', 0.5);
  B.box(F, -0.025, 0.025, -0.65, 0.65, g + 0.28, g + 0.34, CHROME, STEEL);
}

/** Stairs into the ground. e: [x, z, a, inner width, length]; H: the height of the street; look: 'marble', 'stars', 'glass' or 'iron'. */
function stairs(B, G, cell, F, [, , , w, l], H, look, name) {
  const g = (u, v) => H(...F.world(u, v)) + KERB, h = w / 2, iron = look === 'iron', lining = iron ? TILES : MARBLE, wall = iron ? TILE : WHITE;
  const y0 = Math.min(g(0, -h), g(0, h)), flat = l > 8.4 ? 1.3 : 0, rest = Math.round((l * 0.42) / RUN) * RUN; // a landing halfway down long stairs
  /** How deep the stairs are at u. */
  const down = (u) => Math.min(DEPTH, (Math.max(0, flat && u > rest ? Math.max(rest, u - flat) : u) / RUN) * RISE), end = l + 3.2;
  const moving = !iron && w > 3.9, s0 = -h, s1 = moving ? h - 1.45 : h; // the moving stairs are on the right
  const floor = 0xb5b0a6;

  // the floor in front, level with the pavement
  const A = [[-1.3, -h - WALL], [0, -h - WALL], [0, h + WALL], [-1.3, h + WALL]];
  B.quad(...A.map(([u, v]) => F.at(u, v, g(u, v) + 0.012)), [0, 1, 0], floor, GRANITE, A);
  if (!iron) B.quad(...[[-0.42, s0], [-0.06, s0], [-0.06, s1], [-0.42, s1]].map(([u, v]) => F.at(u, v, g(u, v) + 0.018)), [0, 1, 0], 0xb9a045, PLAIN);
  // steps
  const deep = (y) => Math.max(0, y0 - y), dark = PIT;
  for (let u = 0, y = y0; u < end - 0.01;) {
    const step = down(u + RUN * 0.6) > down(u) + 0.01 || (y0 - y) < down(u + RUN) - 0.01, ny = Math.max(y0 - DEPTH, y0 - (Math.round(down(u + RUN) / RISE) * RISE)), next = step ? u + RUN : Math.min(end, u + 0.62);
    if (ny < y - 1e-3) {
      const top = u ? [y, y] : [g(0, s0), g(0, s1)];
      B.quad(F.at(u, s0, ny), F.at(u, s1, ny), F.at(u, s1, top[1]), F.at(u, s0, top[0]), F.dir(1, 0), 0x8f8b84, GRANITE + dark, [[s0, 0], [s1, 0], [s1, RISE], [s0, RISE]], deep(ny));
    }
    y = ny;
    B.quad(F.at(u, s0, y), F.at(next, s0, y), F.at(next, s1, y), F.at(u, s1, y), [0, 1, 0], floor, GRANITE + dark, [[u, s0], [next, s0], [next, s1], [u, s1]], deep(y));
    if (step && !SMALL) B.quad(F.at(u + 0.03, s0, y + 0.004), F.at(u + 0.075, s0, y + 0.004), F.at(u + 0.075, s1, y + 0.004), F.at(u + 0.03, s1, y + 0.004), [0, 1, 0], 0x3a3936, PLAIN + dark, null, deep(y));
    u = next;
  }
  // walls of the pit, from the pavement to the floor, and on under the street
  const us = [];
  for (let k = 0, n = Math.ceil(l / 1.6); k <= n; k++) us.push((l * k) / n);
  for (const s of [-1, 1])
    for (let k = 1; k < us.length; k++) {
      const [a, b] = [us[k - 1], us[k]], ga = g(a, s * h), gb = g(b, s * h), fa = y0 - down(a) - 0.5, fb = y0 - down(b) - 0.5;
      B.quad(F.at(a, s * h, fa), F.at(b, s * h, fb), F.at(b, s * h, gb), F.at(a, s * h, ga), F.dir(0, -s), wall, lining + dark, [[a, fa], [b, fb], [b, gb], [a, ga]], [ga - fa, gb - fb, 0, 0]);
    }
  const back = Math.min(g(l, -h), g(l, h)), lintel = Math.min(back - 0.45, y0 - down(l) + 2.3), bottom = y0 - down(end), far = 6;
  for (const s of [-1, 1]) B.quad(F.at(l, s * h, bottom - 0.5), F.at(end, s * h, bottom - 0.5), F.at(end, s * h, lintel), F.at(l, s * h, lintel), F.dir(0, -s), wall, lining + dark, [[l, bottom], [end, bottom], [end, lintel], [l, lintel]], [3, far, far, 2.4]);
  B.quad(F.at(end, -h, bottom - 0.2), F.at(end, h, bottom - 0.2), F.at(end, h, lintel), F.at(end, -h, lintel), F.dir(-1, 0), 0x6b6a66, PLAIN + dark, null, far);
  B.quad(F.at(l, -h, lintel), F.at(end, -h, lintel - 0.3), F.at(end, h, lintel - 0.3), F.at(l, h, lintel), [0, -1, 0], 0xdad8d0, PLAIN + dark, null, [2.6, 5, 5, 2.6]);
  B.quad(F.at(l, -h, lintel), F.at(l, h, lintel), F.at(l, h, g(l, h)), F.at(l, -h, g(l, -h)), F.dir(-1, 0), wall, lining + dark, [[-h, lintel], [h, lintel], [h, back], [-h, back]], [back - lintel, back - lintel, 0, 0]);
  // two tubes of light under the edge, and the board
  for (const s of [-1, 1]) B.pipe([F.at(l + 0.1, s * (h - 0.16), lintel - 0.12), F.at(l + 2.2, s * (h - 0.16), lintel - 0.3)], 0.055, 0xfff1d8, PLAIN, 6, 2.2);
  if (w > 2.5) B.quad(F.at(l - 0.02, -0.85, lintel - 0.26), F.at(l - 0.02, 0.85, lintel - 0.26), F.at(l - 0.02, 0.85, lintel - 0.02), F.at(l - 0.02, -0.85, lintel - 0.02), F.dir(-1, 0), 0xffffff, SHEET, cell('down'), 0.55);

  // ---- the parapet: along both sides and across the back
  const runs = [[0, -h - WALL, l + WALL, -h - WALL, -1], [l + WALL, h + WALL, 0, h + WALL, 1], [l + WALL, -h - WALL, l + WALL, h + WALL, 0]];
  const top = iron ? 0.34 : 1.02, stone = iron ? CONCRETE : WHITE, skin = iron ? STONE : MARBLE;
  for (const [ua, va, ub, vb, s] of runs) {
    const L = Math.hypot(ub - ua, vb - va), n = Math.max(1, Math.round(L / 1.6)), du = (ub - ua) / L, dv = (vb - va) / L, iu = s ? 0 : -1, iv = -s; // (iu, iv) points into the pit
    const at = (t, i, y) => { const u = ua + du * t + iu * i, v = va + dv * t + iv * i; return F.at(u, v, g(u, v) + y); }, out = F.dir(-iu, -iv), inn = F.dir(iu, iv);
    for (let k = 0; k < n; k++) {
      const a = (L * k) / n, b = (L * (k + 1)) / n, strip = (i, lo, hi, nor, col, kind, d = 0) => B.quad(at(a, i, lo), at(b, i, lo), at(b, i, hi), at(a, i, hi), nor, col, kind, [[a, lo], [b, lo], [b, hi], [a, hi]], d);
      const T = look === 'stars' || look === 'glass' ? 0.16 : top;
      strip(0, -0.4, T, out, stone, skin), strip(WALL, -0.02, T, inn, stone, skin);
      B.quad(at(a, -0.03, T), at(b, -0.03, T), at(b, WALL + 0.03, T), at(a, WALL + 0.03, T), [0, 1, 0], look === 'marble' ? SAND : stone, look === 'marble' ? GRANITE : skin, [[a, 0], [b, 0], [b, 0.36], [a, 0.36]]);
      if (look === 'marble') for (const [i, nor] of [[-0.03, out], [WALL + 0.03, inn]]) strip(i, T - 0.06, T, nor, SAND, GRANITE);
      if (look === 'glass') {
        G.quad(at(a + 0.04, WALL / 2, T), at(b - 0.04, WALL / 2, T), at(b - 0.04, WALL / 2, 1.0), at(a + 0.04, WALL / 2, 1.0), out, 0xa9c9c2);
        B.pipe([at(a, WALL / 2, 1.05), at(b, WALL / 2, 1.05)], 0.035, CHROME, STEEL);
      }
    }
    const post = (t, i, r, lo, hi, col, kind) => B.pipe([at(t, i, lo), at(t, i, hi)], r, col, kind, 4);
    if (look === 'glass') for (let k = 0; k <= n; k++) post((L * k) / n, WALL / 2, 0.03, 0.1, 1.05, CHROME, STEEL);
    if (look === 'stars') {
      // marble stars between small pillars, as in front of the University
      const m = Math.round(L / 0.95), W = L / m, bar = (t0, y0, t1, y1, r = 0.045) => B.pipe([at(t0, WALL / 2, y0), at(t1, WALL / 2, y1)], r, WHITE, MARBLE, 4);
      for (let k = 0; k < m; k++) {
        const a = k * W, b = a + W, c = a + W / 2, r = 0.09;
        B.pipe([at(a + r, WALL / 2, 0.16), at(a + r, WALL / 2, 0.92)], 0.12, WHITE, MARBLE, 4);
        bar(a + 0.2, 0.2, b, 0.88), bar(a + 0.2, 0.88, b, 0.2);
        if (!SMALL) bar(c + 0.1, 0.18, c + 0.1, 0.9), bar(a + 0.2, 0.54, b, 0.54);
      }
      for (let k = 0; k < n; k++) {
        const a = (L * k) / n, b = (L * (k + 1)) / n;
        for (const [i, nor] of [[-0.04, out], [WALL + 0.04, inn]]) B.quad(at(a, i, 0.9), at(b, i, 0.9), at(b, i, 1.04), at(a, i, 1.04), nor, WHITE, MARBLE, [[a, 0], [b, 0], [b, 0.14], [a, 0.14]]);
        B.quad(at(a, -0.04, 1.04), at(b, -0.04, 1.04), at(b, WALL + 0.04, 1.04), at(a, WALL + 0.04, 1.04), [0, 1, 0], WHITE, MARBLE, [[a, 0], [b, 0], [b, 0.38], [a, 0.38]]);
      }
    }
    if (iron) {
      for (const y of [0.44, 1.22]) B.pipe(Array.from({ length: n + 1 }, (_, k) => at((L * k) / n, WALL / 2, y)), y > 1 ? 0.032 : 0.02, GREEN, IRON, 4);
      const m = Math.round(L / (SMALL ? 0.3 : 0.15));
      for (let k = 0; k <= m; k++) {
        const t = (L * k) / m;
        post(t, WALL / 2, 0.012, 0.34, 1.21, GREEN, IRON);
        if (!SMALL && k < m && k % 2 === 0) B.pipe([0, 1, 2, 3, 4].map((q) => at(t + ((L / m) * q) / 2, WALL / 2, 0.98 + Math.sin((q / 4) * Math.PI) * 0.16)), 0.01, GREEN, IRON, 3);
      }
      for (let k = 0; k <= n; k += 2) post((L * k) / n, WALL / 2, 0.035, 0.34, 1.27, GREEN, IRON);
    }
  }
  // the ends of the two side walls
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-h - WALL, -h] : [h, h + WALL], y = g(0, s * h), T = look === 'marble' ? top : 0.16;
    if (iron) B.box(F, -0.32, 0.02, a - 0.06, b + 0.06, y - 0.3, y + 0.62, CONCRETE, STONE);
    else B.quad(F.at(0, a, y - 0.3), F.at(0, b, y - 0.3), F.at(0, b, y + T), F.at(0, a, y + T), F.dir(-1, 0), WHITE, MARBLE, [[0, 0], [WALL, 0], [WALL, T], [0, T]]);
  }

  // ---- handrails
  const rail = (v, from = -0.35) => {
    const pts = [[from, 0.12], [from, 0.9]];
    for (const u of flat ? [0.1, rest, rest + flat, l + 1.6] : [0.1, l + 1.6]) pts.push([u, 0.9]);
    B.pipe(pts.map(([u, y]) => F.at(u, v, y0 - down(u) + y)), 0.024, iron ? GREEN : CHROME, (iron ? IRON : STEEL) + dark, SMALL ? 4 : 6, pts.map(([u]) => Math.max(0, down(u) - 0.9)));
    if (!SMALL) for (let u = 1.2; u < l; u += 1.7) B.pipe([F.at(u, v, y0 - down(u) + 0.9), F.at(u, v, y0 - down(u) + (Math.abs(v) < h - 0.2 ? 0 : 0.78))], 0.016, CHROME, STEEL + dark, 4, Math.max(0, down(u) - 0.9));
  };
  rail(s0 + 0.09), rail(s1 - 0.09);
  if (s1 - s0 > 3.2) rail((s0 + s1) / 2);

  // ---- moving stairs
  if (moving) {
    const at = (u) => y0 - down(u), line = [-0.8, -0.3, 0, ...(flat ? [rest, rest + flat] : []), l, end];
    for (let k = 1; k < line.length; k++) {
      const [a, b] = [line[k - 1], line[k]], L = Math.hypot(b - a, at(b) - at(a));
      B.quad(F.at(a, s1 + 0.1, at(a) + 0.02), F.at(b, s1 + 0.1, at(b) + 0.02), F.at(b, h - 0.1, at(b) + 0.02), F.at(a, h - 0.1, at(a) + 0.02), F.dir(0, 0).map((_, i) => +(i === 1)), k < 3 ? 0x8d9092 : 0x4a4c4e, (k < 3 ? STEEL : TREADS) + dark, [[0, 0], [L, 0], [L, 1.2], [0, 1.2]], [down(a), down(b), down(b), down(a)]);
    }
    for (const v of [s1 + 0.07, h - 0.09]) {
      // each side: a steel panel with a round nose, and the black belt over it
      const R = 0.46, nose = Array.from({ length: 7 }, (_, k) => { const a = Math.PI * (1.5 - k / 6); return [-0.5 + Math.cos(a) * R, 0.52 + Math.sin(a) * R]; }), belt = nose.concat((flat ? [0.15, rest, rest + flat, l + 1.8] : [0.15, l + 1.8]).map((u) => [u, 0.98])), T = 0.06;
      const Y = ([u, y]) => at(u) + y, D = (u) => Math.max(0, down(u) - 0.8);
      for (const s of [-1, 1]) {
        for (let k = 0; k < 3; k++) { const p = nose[k], q = nose[k + 1], c = nose[6 - k], d = nose[5 - k]; B.quad(F.at(p[0], v + s * T, Y(p)), F.at(q[0], v + s * T, Y(q)), F.at(d[0], v + s * T, Y(d)), F.at(c[0], v + s * T, Y(c)), F.dir(0, s), GREY, STEEL); }
        const run = [[-0.5, 0], ...belt.slice(7)];
        for (let k = 1; k < run.length; k++) { const [a] = run[k - 1], [b] = run[k]; B.quad(F.at(a, v + s * T, at(a) - 0.3), F.at(b, v + s * T, at(b) - 0.3), F.at(b, v + s * T, at(b) + 0.96), F.at(a, v + s * T, at(a) + 0.96), F.dir(0, s), GREY, STEEL + dark, [[a, 0], [b, 0], [b, 1], [a, 1]], [D(a), D(b), D(b), D(a)]); }
      }
      B.pipe(belt.map((p) => F.at(p[0], v, Y(p) + 0.03)), 0.055, BLACK, dark, 6, belt.map(([u]) => D(u)));
    }
  }

  // ---- in front of the old stairs two iron posts with a lit board between them, and globes; elsewhere bollards against cars
  if (iron) {
    const y = g(-0.15, 0);
    for (const s of [-1, 1]) {
      const v = s * (h + WALL / 2), b = g(-0.15, v) + 0.6;
      B.lathe(F, -0.15, v, [[0.15, 0], [0.15, 0.1], [0.1, 0.22], [0.13, 0.5], [0.07, 0.6], [0.06, 2.85], [0.09, 2.9], [0.05, 2.98], [0.09, 3.1], [0.075, 3.24], [0, 3.4]].map(([r, q]) => [r, b + q]), GREEN, IRON, SMALL ? 6 : 10);
      const gu = -0.15, gv = s * (h + WALL + 0.55);
      if (w > 2.5) {
        const q = g(gu, gv);
        B.lathe(F, gu, gv, [[0.16, 0], [0.13, 0.25], [0.07, 0.4], [0.05, 0.5], [0.045, 2.9], [0.09, 2.98], [0.06, 3.04]].map(([r, k]) => [r, q + k]), GREEN, IRON, SMALL ? 6 : 10);
        B.ball(F, gu, gv, q + 3.24, 0.22, 0xfff3df, 1.6, SMALL ? 5 : 8);
      }
    }
    const W = Math.min(1.25, h - 0.15), lo = y + 2.72, hi = lo + W * 0.75;
    B.box(F, -0.24, -0.06, -W, W, lo, hi, 0x1b1d1e, IRON);
    B.pipe([F.at(-0.15, -h - WALL / 2, hi - 0.08), F.at(-0.15, h + WALL / 2, hi - 0.08)], 0.025, GREEN, IRON);
    for (const s of [1, -1]) B.quad(F.at(-0.15 + s * 0.094, s * (W - 0.03), lo + 0.03), F.at(-0.15 + s * 0.094, s * (0.03 - W), lo + 0.03), F.at(-0.15 + s * 0.094, s * (0.03 - W), hi - 0.03), F.at(-0.15 + s * 0.094, s * (W - 0.03), hi - 0.03), F.dir(s, 0), 0xffffff, SHEET, cell(name), 0.9);
  } else {
    const n = Math.max(1, Math.round(w / 1.45));
    for (let k = 0; k < n; k++) { const v = -h + ((k + 0.5) * w) / n, y = g(-1.2, v); B.lathe(F, -1.2, v, [[0.065, 0], [0.065, 0.82], [0.04, 0.88], [0, 0.89]].map(([r, q]) => [r, y + q]), CHROME, STEEL, 8); }
  }
}

/** A glass lift, its door towards u. */
function lift(B, G, cell, F, H) {
  const g = Math.max(...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([u, v]) => H(...F.world(u, v)))) + KERB, R = 0.98, T = 2.55;
  B.box(F, -R - 0.08, R + 0.08, -R - 0.08, R + 0.08, g - 0.6, g + 0.1, 0xb9b6ae, GRANITE);
  for (const u of [-R, R]) for (const v of [-R, R]) B.box(F, u - 0.05, u + 0.05, v - 0.05, v + 0.05, g + 0.1, g + T, CHROME, STEEL);
  for (const y of [1.3, T - 0.1]) for (const s of [-1, 1]) B.box(F, -R, R, s * R - 0.03, s * R + 0.03, g + y, g + y + 0.07, CHROME, STEEL), (s < 0 || y > 2) && B.box(F, s * R - 0.03, s * R + 0.03, -R, R, g + y, g + y + 0.07, CHROME, STEEL);
  B.box(F, -R - 0.22, R + 0.5, -R - 0.2, R + 0.2, g + T, g + T + 0.13, 0x8d9294, STEEL, { skip: '' });
  B.box(F, -0.5, 0.6, -0.5, 0.5, g + T - 0.06, g + T - 0.02, 0xfff4e0, PLAIN, { skip: 't', light: 1.3 });
  // the door is steel, in two halves, and beside it the sign
  for (const v of [-0.27, 0.27]) B.box(F, R - 0.03, R + 0.03, v - 0.26, v + 0.26, g + 0.1, g + 2.2, 0x9da1a3, STEEL);
  B.quad(F.at(R + 0.06, 0.93, g + 1.5), F.at(R + 0.06, 0.57, g + 1.5), F.at(R + 0.06, 0.57, g + 1.86), F.at(R + 0.06, 0.93, g + 1.86), F.dir(1, 0), 0xffffff, SHEET, cell('lift'), 0.7);
  const pane = (u0, v0, u1, v1, n) => G.quad(F.at(u0, v0, g + 0.1), F.at(u1, v1, g + 0.1), F.at(u1, v1, g + T), F.at(u0, v0, g + T), F.dir(...n), 0xa6c6c4);
  pane(-R, -R, R, -R, [0, -1]), pane(-R, R, R, R, [0, 1]), pane(-R, -R, -R, R, [-1, 0]), pane(R, 0.53, R, R, [1, 0]), pane(R, -R, R, -0.53, [1, 0]);
}

const REACH = SMALL ? { works: 110, signs: 260, open: 170 } : { works: 230, signs: 520, open: 380 };

/** Puts every entrance of a rail.json in place. S: its sheet; rocks, glows: where to say what the cab bumps into, and what shines. */
function place(works, S, { stations, open, tracks = [] }, H, nav, { rocks, glows }) {
  const block = (F, u0, u1, v0, v1) => {
    const q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map((p) => F.world(...p)), top = H(...q[0]) + 1.2;
    q.forEach((a, i) => { const b = q[(i + 1) % 4]; rocks.insert(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), [...a, ...b, top]); });
  };
  for (const s of stations) {
    const look = s.old ? 'iron' : STARS.includes(s.name) ? 'stars' : GLASS.includes(s.name) ? 'glass' : BUILD, frame = (e) => new Frame(e[0], e[1], e[2], s.x, s.z);
    for (const e of s.ents) {
      const F = frame(e), [, , , w, l] = e, [gx, gz] = F.world(l * 0.7, 0);
      block(F, -0.9, l + WALL, -w / 2 - WALL, w / 2 + WALL);
      glows.push(gx, H(gx, gz) + 0.3, gz, 2.6, 2.6, 2.2, 1.5);
      if (ROOF && !s.old) { const [x, z] = F.world(-0.4, 0); glows.push(x, H(x, z) + 2.5, z, 6.5, 4.6, 4.4, 3.8); } // what is under it falls out on the pavement
    }
    for (const e of s.lifts) block(frame(e), -1.05, 1.05, -1.05, 1.05);
    const signs = POSTS?.[s.name] || s.signs;
    for (const e of signs) block(frame(e), -0.1, 0.1, -0.75, 0.75);
    const make = (draw, r, rings) => works.add(s.x, s.z, draw, r, rings, [...s.ents, ...s.lifts, ...signs]);
    make((B, G) => {
      for (const e of signs) { const F = frame(e); (SIGN || totem)(B, S.cell, F, Math.max(H(...F.world(0, -0.7)), H(...F.world(0, 0.7))) + KERB, s.name, SURFACES, s.lines.map((l) => LINE[l])); }
      if (ROOF && !s.old) for (const e of s.ents) { const F = frame(e); ROOF(B, G, S.cell, F, e, (u, v) => H(...F.world(u, v)) + KERB, s.name, SURFACES); }
    }, REACH.signs, CLOSE);
    if (s.ents.length || s.lifts.length) make((B, G) => {
      for (const e of s.ents) stairs(B, G, S.cell, frame(e), e, H, look, s.name);
      for (const e of s.lifts) lift(B, G, S.cell, frame(e), H);
    }, REACH.works, SMALL ? CLOSE : CLOSE | MIDDLE);
  }
  for (const o of open) {
    const mid = [], at = o.mid.length >> 2 << 1, s = { x: o.mid[at], z: o.mid[at + 1] };
    for (let k = 0; k < o.mid.length; k += 2) mid.push([o.mid[k], o.mid[k + 1]]);
    // a wall all round, so that nobody drives into the cutting
    const line = (q, high) => q.forEach((a, i) => { const b = q[(i + 1) % q.length]; rocks.insert(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), [...a, ...b, H(...a) + high]); });
    for (const [from, to, l, r] of o.runs) line(outline(mid, { from, to, l, r }, 0.3), o.up < 0 ? 1.4 : o.up + 1);
    for (const h of o.hall) line(h.reduce((a, v, i) => (i % 2 ? a.at(-1).push(v) : a.push([v]), a), []), 5);
    for (const t of o.towers) block(new Frame(...t), -1.6, 1.6, -1.6, 1.6);
    works.add(s.x, s.z, (B, G) => drawOpen(B, G, S.cell, o, H, s.x, s.z), REACH.open, SMALL ? CLOSE : CLOSE | MIDDLE, mid.filter((_, i) => i % 4 === 0));
  }
  layRailway(works, nav, H, tracks);
}

/** The metro of the city. What comes back is brought up to date by the city, as it does with its trees. */
export async function addMetro(scene, city, mats, nav) {
  const rail = await load('map/rail.json', 'json'), S = sheet(rail.stations), { H } = city;
  const mat = buildMaterial(mats, S.map), glass = mats.thin({ color: 0xa9c9c2, opacity: 0.26, roughness: 0.06, metalness: 0.1 });
  const works = new Works(scene, mat, glass);
  place(works, S, rail, H, nav, { rocks: city.rocks, glows: city.dressing.glows });
  works.trains = new Trains(scene, buildMaterial(mats, S.map, true), S.cell, rail.open, H);
  let south = null;
  /** The southern suburbs are here (../south.js), and the tracks of the tram there: their stations. */
  works.join = (rail) => {
    if (!south) {
      const S = sheet(rail.stations);
      place((south = new Works(scene, buildMaterial(mats, S.map), glass)), S, rail, H, nav, city.south);
      city.version++;
    }
    city.lods.push(south);
  };
  /** And they are gone. */
  works.part = () => {
    if (!city.lods.includes(south)) return;
    city.lods.splice(city.lods.indexOf(south), 1);
    south.clear();
  };
  return works;
}
