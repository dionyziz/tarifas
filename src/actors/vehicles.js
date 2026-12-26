// Car bodies: one smooth skin per shape. Windows, lamps, grille, plates and panel gaps are drawn
// per pixel on that skin, so they stay crisp however close you get. Instanced for traffic and parked cars.
import * as THREE from 'three';
import { CITY } from '#here';
import { PEEL } from '../world/grain.js';
import { follow } from '../picture/motion.js';
import { BMW, MAKES_GLSL, MERCEDES, PLAIN, REAL, ROWS, SKODA, badges, file, realOf } from './makes.js';
import { coat, first, improve } from './models.js';
import { PLATE_GLSL, POLICE as FORCED, PRIVATE, UNMOUNT, letters, mount, plate } from './plates.js';
import { casts, CLOSE, MIDDLE } from '../world/rings.js';
import { KEEN, LEAN, PLATES, REAL_CARS } from '../level.js';
import { spent } from '../world/photo.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Lod } from '../world/lod.js';
import { COP } from '../world/grounds.js';
import { scooterGeometry } from '../world/scooters.js';
import { curve, oval, puff, rbox, skin, sm, soften, sweep } from '../cab/kit.js';
import { BUS, COACH, LORRY, MOTO, POLICE, REFUSE, TROLLEY, VAN } from '../game/flow.js';
import { AMBER, dress, rail } from './coat.js';
import { heavyMaterial, SHAPES as HEAVY } from './heavy.js';
import { TURNS } from './sway.js';

const DARK = [0.012, 0.013, 0.015];
// what a surface is: 0 plain, 3 taxi sign, 4 cabin, 5 lower body, 6 mirror housing
const CABIN = 4, LOWER = 5;
const SIGNS = { rows: PLATES ? 11 + ROWS + 1 : 11, width: 11 * 192 }; // of the picture with all that is written on cars
const NO = PLATES ? { type: 'vec3', take: UNMOUNT, give: 'vec3(lines, plateNo)' } : { type: 'vec2', take: 'vPaint = iPaint;', give: 'lines' }; // how the number of a car gets to its plates

const SHAPES = {
  sedan: {
    len: 4.68, wf: 1.42, wr: -1.36,
    deck: [[2.34, 0.6], [2.3, 0.68], [2.16, 0.752], [1.8, 0.83], [1.4, 0.89], [1.05, 0.935], [0.4, 0.955], [-0.6, 0.975], [-1.4, 1.0], [-1.8, 1.02], [-2.14, 1.015], [-2.28, 0.97], [-2.33, 0.86]],
    half: [[2.34, 0.6], [2.28, 0.71], [2.12, 0.81], [1.8, 0.873], [1.3, 0.9], [0.3, 0.905], [-0.9, 0.91], [-1.5, 0.9], [-1.95, 0.865], [-2.2, 0.79], [-2.33, 0.68]],
    roof: [[1.2, 0.92], [0.95, 1.085], [0.62, 1.275], [0.32, 1.4], [0, 1.448], [-0.45, 1.455], [-0.85, 1.42], [-1.2, 1.31], [-1.55, 1.15], [-1.85, 1.015]],
  },
  hatch: {
    len: 4.1, wf: 1.3, wr: -1.24,
    deck: [[2.05, 0.62], [2.0, 0.72], [1.86, 0.8], [1.5, 0.885], [1.1, 0.95], [0.4, 0.98], [-0.6, 1.0], [-1.3, 1.03], [-1.8, 1.05], [-1.98, 1.02], [-2.05, 0.9]],
    half: [[2.05, 0.58], [1.99, 0.7], [1.82, 0.8], [1.5, 0.86], [1.1, 0.885], [0.2, 0.89], [-0.9, 0.895], [-1.4, 0.885], [-1.8, 0.84], [-1.98, 0.78], [-2.05, 0.7]],
    roof: [[1.16, 0.94], [0.9, 1.12], [0.55, 1.325], [0.22, 1.455], [-0.15, 1.505], [-0.7, 1.51], [-1.25, 1.475], [-1.6, 1.4], [-1.82, 1.24], [-1.98, 1.04]],
  },
  van: {
    len: 4.7, wf: 1.46, wr: -1.4,
    deck: [[2.35, 0.7], [2.31, 0.82], [2.16, 0.93], [1.8, 1.0], [1.4, 1.055], [0.6, 1.085], [-1, 1.1], [-2.1, 1.1], [-2.3, 1.08], [-2.35, 1.0]],
    half: [[2.35, 0.62], [2.29, 0.75], [2.12, 0.85], [1.8, 0.905], [1.3, 0.93], [0, 0.935], [-1.6, 0.935], [-2.1, 0.92], [-2.3, 0.89], [-2.35, 0.83]],
    roof: [[1.5, 1.05], [1.2, 1.3], [0.86, 1.56], [0.52, 1.75], [0.1, 1.835], [-0.6, 1.86], [-1.5, 1.86], [-2.0, 1.835], [-2.2, 1.74], [-2.28, 1.4], [-2.34, 1.05]],
  },
};
// the white van that brings parcels: glass only in front
const GOODS = {
  len: 5.7, wf: 1.9, wr: -1.55, goods: true,
  deck: [[2.85, 0.78], [2.81, 0.94], [2.66, 1.06], [2.35, 1.16], [2.0, 1.24], [1.2, 1.27], [-1, 1.28], [-2.7, 1.28], [-2.84, 1.27], [-2.85, 1.24]],
  half: [[2.85, 0.68], [2.79, 0.82], [2.62, 0.92], [2.3, 0.97], [1.7, 0.99], [0, 0.995], [-2.6, 0.995], [-2.8, 0.985], [-2.85, 0.965]],
  roof: [[2.2, 1.2], [1.86, 1.56], [1.5, 1.93], [1.2, 2.19], [0.8, 2.33], [0.2, 2.38], [-2.4, 2.38], [-2.7, 2.36], [-2.8, 2.27], [-2.845, 1.95], [-2.87, 1.2]],
};
const WR = 0.385, WY = 0.325;

/** level 3 for cars passing by, 2 and 1 for those down the street, 0 for those a few pixels wide.
    still: the same for parked ones. There are ten of them for each that moves, so they get by with a third of the triangles: plain wheels, and a box for the sign that only a patrol car shows. */
function body(S, level, still = false) {
  const fine = level === 3 && !still, tiny = !level, by = (...moves) => (parked) => (still ? parked : moves)[3 - level];
  const parts = [], deck = rail(S.deck), half = rail(S.half), roof = rail(S.roof);
  const L0 = S.deck[0][0], L1 = S.deck[S.deck.length - 1][0], tall = S.roof[4][1] > 1.7;
  const lines = (x) => [roof(x), deck(x)];

  // lower body: sill, flanks with a shoulder crease, bonnet and boot, cut away over the wheels
  const xs = new Set([L0, L1]), whole = still && tiny; // those far away are hardly more than a box: no arches, the wheels are drawn on the outside
  const step = by(0.09, 0.24, 0.6, 1.1)([0.24, 0.5, 0.95, 1.25]);
  for (let x = L0 - (whole ? 1.1 : 0.02); x > L1; x -= step) xs.add(+x.toFixed(3));
  for (const e of by([0.012, 0.03, 0.06, 0.1, 0.15, 0.21], [0.03, 0.12], [0.08], [0.12])([[0.03, 0.12], [0.04, 0.16], [0.1], [0.14]])) xs.add(+(L0 - e).toFixed(3)), xs.add(+(L1 + e).toFixed(3));
  const q = by(12, 6, 2, 1)([6, 3, 1, 0]);
  if (!whole) for (const w of [S.wf, S.wr]) for (let k = -q; k <= q; k++) xs.add(+(w + Math.sin((k / q) * (Math.PI / 2)) * WR).toFixed(3));
  const st = [...xs].filter((x) => x <= L0 && x >= L1).sort((a, b) => b - a);
  const rows = st.map((x) => {
    const end = Math.min(L0 - x, x - L1);
    let b = 0.215 + 0.09 * sm(0.5, 0, end);
    let flare = 0;
    for (const c of [S.wf, S.wr]) {
      const u = Math.abs(x - c);
      if (u < WR && !whole) b = Math.max(b, WY + Math.sqrt(WR * WR - u * u));
      flare = Math.max(flare, sm(WR + 0.2, WR - 0.02, u));
    }
    const w = half(x) + flare * 0.012, d = deck(x), y = (v) => Math.max(v, b);
    const P = curve([[w * 0.93, b], [w * 0.985, y(b + 0.035)], [w + flare * 0.012, y(Math.min(0.42, d - 0.3))], [w, y(Math.min(0.58, d - 0.24))], [w * 0.992, y(Math.min(0.7, d - 0.19))], [w * 0.985, y(d - 0.15)], [w * 0.955, d - 0.06], [w * 0.885, d - 0.008], [w * 0.7, d + 0.016], [w * 0.36, d + 0.03], [0, d + 0.034]], by(18, 11, 6, 4)([11, 7, 5, 3]));
    return [...P.map(([z, v]) => [x, v, z]), ...P.slice(0, -1).reverse().map(([z, v]) => [x, v, -z])];
  });
  parts.push(dress(skin(rows), { paint: 1, rough: 0.36, kind: LOWER, lines }));
  for (const [row, s] of [[rows[0], 1], [rows[rows.length - 1], -1]]) {
    // rounded nose and tail
    // (the outline is closed along the bottom, so no wedge is left open under the bumper)
    const last = row[row.length - 1], loop = [...row, ...(whole ? [6] : [1, 2, 3, 4, 5, 6]).map((i) => last.map((v, k) => v + ((row[0][k] - v) * i) / 6))];
    const cy = 0.52, ring = (k, out) => loop.map(([x, y, z]) => [x + s * out, cy + (y - cy) * k, z * k]);
    parts.push(dress(skin([[0.93, 0.022], [0.8, 0.036], [0.5, 0.046], [0.02, 0.05]].slice(by(0, 0, 0, 3)([0, 2, 3, 3])).reduce((all, [k, out]) => [...all, ring(k, out)], [loop])), { paint: 1, rough: 0.36, kind: LOWER, lines }));
  }

  // cabin: glass and roof in one skin, tapering in towards the top
  const F = S.roof[0][0], R = S.roof[S.roof.length - 1][0], N = by(40, 18, 8, 5)([18, 10, 6, 5]);
  const cab = Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N, x = F + (R - F) * (t < 0.5 ? 2 * t * t * 0.4 + t * 0.6 : 1 - (2 * (1 - t) ** 2 * 0.4 + (1 - t) * 0.6));
    const d = deck(x) - 0.02, top = roof(x), h = Math.max(top - d, 0.004), full = Math.min(1, h / 0.44), peak = tall ? 0.78 : 0.44;
    const base = half(x) * (S.goods ? 0.985 : 0.925), tw = base - (S.goods ? 0.1 : 0.205) * Math.min(1, h / peak);
    const P = curve([[base, d], [base + (tw - base) * 0.4 + 0.012 * full, d + h * 0.4], [tw + 0.012 * full, d + h * 0.76], [tw - 0.022, d + h * 0.92], [tw - 0.085, top + 0.0 - 0.004 * full], [tw * 0.6, top + 0.014 * full], [0, top + 0.022 * full]], by(17, 10, 5, 4)([10, 6, 4, 3]));
    return [...P.map(([z, y]) => [x, y, z]), ...P.slice(0, -1).reverse().map(([z, y]) => [x, y, -z])];
  });
  parts.push(dress(skin(cab), { paint: 1, rough: 0.36, kind: CABIN, lines }));

  if (!tiny) for (const s of [1, -1]) {
    const at = S.goods ? 1.72 : 0.72, y = deck(at) + 0.075, z = half(at), tall = S.goods ? 2.1 : 1;
    parts.push(dress(puff(0.075, 0.066 * tall, 0.105, 0.6, 0.65, by(22, 10, 6)([10, 6, 4]), by(12, 6, 4)([6, 4, 2])).translate(at + 0.04, y + (tall - 1) * 0.06, s * (z + 0.075)), { paint: 1, rough: 0.32, kind: 6 }));
    parts.push(dress((still ? new THREE.BoxGeometry(0.05, 0.03, 0.14) : rbox(0.05, 0.03, 0.14, 0.01, 1)).translate(at + 0.06, y - 0.05, s * (z - 0.02)), { color: DARK, rough: 0.6 }));
    for (const hx of S.goods ? [0.86, 0.42] : [-0.12, -1.02]) if (fine) parts.push(dress(sweep(curve([[hx - 0.095, deck(hx) - 0.125, s * (half(hx) - 0.004)], [hx - 0.06, deck(hx) - 0.125, s * (half(hx) + 0.02)], [hx + 0.06, deck(hx) - 0.125, s * (half(hx) + 0.02)], [hx + 0.095, deck(hx) - 0.125, s * (half(hx) - 0.004)]], 10), () => oval(0.008, 0.014, 8)), { paint: 1, rough: 0.3 }));
  }
  // dark underside and wheel wells
  if (!whole) parts.push(dress(new THREE.BoxGeometry(S.len - 0.5, 0.34, 1.3).translate(0, 0.42, 0), { color: [0.004, 0.004, 0.004], rough: 1 }));

  // wheels: rounded tyre, dished rim, paired spokes, brake disc
  const seg = by(28, 14, 8, 8)([14, 12, 8, 6]);
  const lathe = (p, o) => dress(soften(new THREE.LatheGeometry(p.map(([r, h]) => new THREE.Vector2(r, h)), seg)), o);
  for (const x of [S.wf, S.wr])
    for (const s of [1, -1]) {
      const at = (g) => (g.rotateX((s * Math.PI) / 2), g.translate(x, WY, s * (half(x) - 0.115)), g), o = { wheel: [x, WY, s * (half(x) - 0.115)] };
      const tyre = [[0.205, 0.075], [0.222, 0.103], [0.262, 0.112], [0.3, 0.1], [0.319, 0.07], [0.324, 0.02], [0.324, -0.06], [0.3, -0.1], [0.2, -0.1]];
      if (still && level < 3) {
        // a tyre and a face, and close by five flat spokes
        const face = (r, h, color, n = seg) => parts.push(at(dress(new THREE.CircleGeometry(r, n).rotateX(-Math.PI / 2).translate(0, h, 0), { color, rough: 0.5, ...o })));
        if (tiny) {
          face(0.33, 0.14, [0.018, 0.018, 0.019]), face(0.21, 0.165, [0.12, 0.122, 0.125], 4);
          continue;
        }
        parts.push(at(lathe(level > 1 ? [[0.21, 0.06], [0.232, 0.11], [0.305, 0.1], [0.323, 0.04], [0.323, -0.09]] : [[0.2, 0.09], [0.322, 0.07], [0.322, -0.08]], { color: [0.018, 0.018, 0.019], rough: 0.88, ...o })));
        face(0.214, level > 1 ? 0.04 : 0.08, level > 1 ? [0.035, 0.036, 0.038] : [0.12, 0.122, 0.125]);
        if (level > 1) for (let k = 0; k < 5; k++) parts.push(at(dress(new THREE.PlaneGeometry(0.215, 0.055).rotateX(-Math.PI / 2).rotateZ(0.12).translate(0.1, 0.075, 0).rotateY((k / 5) * Math.PI * 2), { color: [0.24, 0.245, 0.25], rough: 0.34, ...o })));
        continue;
      }
      if (tiny) {
        parts.push(at(lathe([[0.0001, 0.06], [0.2, 0.06]], { color: [0.12, 0.122, 0.125], rough: 0.4, ...o })), at(lathe([[0.2, 0.09], [0.322, 0.07], [0.322, -0.08]], { color: [0.018, 0.018, 0.019], rough: 0.88, ...o })));
        continue;
      }
      parts.push(at(lathe(tyre, { color: [0.018, 0.018, 0.019], rough: 0.88, ...o })));
      parts.push(at(lathe([[0.216, 0.094], [0.21, 0.1], [0.202, 0.092], [0.196, 0.05], [0.19, 0.0]], { color: [0.24, 0.245, 0.25], rough: 0.34, ...o })));
      parts.push(at(lathe([[0.19, 0.012], [0.155, 0.018], [0.0001, 0.018]], { color: [0.035, 0.036, 0.038], rough: 0.5, ...o })));
      const spokes = fine ? 10 : 5;
      for (let k = 0; k < spokes; k++) {
        const a = fine ? (Math.floor(k / 2) / 5) * Math.PI * 2 + (k % 2 ? 0.17 : -0.17) : (k / 5) * Math.PI * 2;
        const g = new THREE.BoxGeometry(0.168, 0.02, fine ? 0.024 : 0.05).translate(0.118, 0, 0);
        const p = g.attributes.position; // spokes dish inwards to the hub
        for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.05 + 0.032 * ((p.getX(i) - 0.03) / 0.17) ** 1.0);
        g.rotateY(a);
        g.computeVertexNormals();
        parts.push(at(dress(g, { color: [0.24, 0.245, 0.25], rough: 0.34, ...o })));
      }
      parts.push(at(lathe([[0.052, 0.05], [0.05, 0.068], [0.036, 0.075], [0.0001, 0.075]], { color: [0.2, 0.205, 0.21], rough: 0.34, ...o })));
    }
  // taxi sign (hidden on private cars)
  if (!whole) parts.push(dress((still ? new THREE.BoxGeometry(0.15, 0.13, 0.38) : puff(0.075, 0.07, 0.2, 0.35, 0.35, by(28, 20, 12, 8)(), by(12, 8, 6, 4)())).translate(-0.1, roof(-0.1) + 0.095, 0), { color: [1, 1, 1], rough: 0.35, kind: 3 }));
  const g = mergeGeometries(parts);
  g.userData.info = { L0, L1, mid: tall ? -0.42 : -0.3, belt: deck(S.goods ? 1.6 : 0), signY: roof(-0.1) + 0.095, tall, goods: S.goods };
  return g;
}

const PAINTS = [0xf2f2ef, 0xe9e9e6, 0xdfe0df, 0xb9bcbf, 0x9da2a6, 0x7c8287, 0x55595e, 0x2b2d30, 0x17181a, 0x1c2c4c, 0x27507e, 0x7a1b1e, 0xa92a26, 0x8d8064, 0x37473c, 0xc9c1ae].map((h) => new THREE.Color(h));
export const TAXI = new THREE.Color(CITY.cab.paint);
const ROOF = CITY.cab.roof && new THREE.Color(CITY.cab.roof), glsl = (c) => `vec3(${[...c].map((v) => v.toFixed(3))})`;
const WHITE = new THREE.Color(0xf0f0ec);
export const paintOf = (v) => PAINTS[Math.floor(((v * 7919) % 1000) / 1000 * PAINTS.length)];
export const KINDS = ['sedan', 'hatch', 'van'];
const some = REAL.filter((m) => REAL_CARS.split(',').includes(m.id)), REALS = !REAL_CARS ? [] : some.length ? some : REAL;
/** What there has to be of them before anything is drawn. */
export const FIRST_CARS = REALS.map((m) => file(m.id, PLAIN));
let loaded = []; // as in REALS, with a gap for each one that did not come
const FIRST = 16; // the pools of the real cars come after those of all kinds in flow.js
/** Which of them stands parked here. By its id and not by its number, which follows from where exactly it stands: city.js, that draws it as a box from afar, must come to the same colour. */
const standing = (kind, id) => { const i = realOf(REALS, kind, Math.floor(id / 10)); return loaded[i] ? i : -1; };
export const parkedPaint = (id) => { const i = standing([0, 0, 0, 0, 0, 0, 1, 1, 1, 2][id % 10], id); return i < 0 ? paintOf(id) : loaded[i].paintOf(id); };

export class Vehicles {
  constructor(mats) {
    this.mats = mats;
    this.len = KINDS.map((k) => SHAPES[k].len);
  }
  /** The real cars. Without them everybody drives what there was before. */
  async load() {
    (await first(REALS)).forEach((m, i) => { if (m) loaded[i] = m; });
  }
  /** From now on they get better. */
  improve(driving) {
    if (loaded.length) improve(loaded, driving, LEAN);
  }
  /** Where in the pools a car of the traffic is drawn. The police have no real one yet. */
  poolOf(c) {
    const i = c.kind >= KINDS.length || c.look === POLICE ? -1 : realOf(REALS, c.kind, c.plate || 0, c);
    return !loaded[i] ? c.kind : FIRST + i;
  }
  /** The colour of a car whose pool is known. */
  paintOf(c) {
    return c.pool < FIRST || c.taxi ? c.paint : loaded[c.pool - FIRST].paintOf(c.look);
  }
  /** Their shapes and what they wear, in steps. */
  *build() {
    const { mats } = this;
    function* each(list, make) {
      const all = [];
      for (const one of list) all.push(make(one)), yield;
      return all;
    }
    this.geo = yield* each(KINDS, (k) => body(SHAPES[k], 3));
    this.near = yield* each(KINDS, (k) => body(SHAPES[k], 2));
    this.mid = yield* each(KINDS, (k) => body(SHAPES[k], 1));
    this.far = LEAN ? yield* each(KINDS, (k) => body(SHAPES[k], 0)) : [];
    this.still = [];
    for (const level of LEAN ? [2, 1, 0] : [3, 2, 0]) this.still.push(yield* each(KINDS, (k) => body(SHAPES[k], level, true)));
    this.goods = yield* each([3, 2, 1], (level) => body(GOODS, level));
    this.big = {};
    for (const [k, make] of Object.entries(HEAVY)) this.big[k] = yield* each([2, 1, 0], make);
    this.steel = heavyMaterial(mats);
    // roof signs, eleven by eleven: the word, the numbers of the licences (up to LAST in lib/settings.ts), and what a police car says. Below them the makes, and the letters of the number plates
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = SIGNS.width;
    c.height = SIGNS.rows * 72;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#111';
    x.textAlign = 'center';
    for (let i = 0; i < 121; i++) {
      const word = i === 120 ? 'ΑΣΤΥΝΟΜΙΑ' : !i && 'ΤΑΞΙ';
      x.font = word ? `800 ${i ? 45 : 57}px "Arial Narrow", Arial` : '900 84px Arial';
      x.fillText(word || i, (i % 11) * 192 + 96, Math.floor(i / 11) * 72 + (i === 120 ? 52 : i ? 66 : 56), 177);
    }
    if (PLATES) {
      x.fillStyle = '#000';
      x.fillRect(0, 11 * 72, c.width, c.height);
      badges(x, 11 * 72);
      letters(x, (SIGNS.rows - 1) * 72, 72);
    }
    const sign = spent(new THREE.CanvasTexture(c));
    sign.anisotropy = 8;
    this.material = [...this.geo, this.goods[0]].map((g, k) => this.paint(k, g.userData.info, sign));
    if (loaded.length) this.coat = coat(mats, sign, SIGNS);
    // soft contact shadow under every car
    this.blobGeo = new THREE.PlaneGeometry(5.1, 2.5).rotateX(-Math.PI / 2).translate(0, 0.035, 0);
    this.blobMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; void main(){ vec2 d = smoothstep(vec2(1.), vec2(.52, .38), abs(u)); gl_FragColor = vec4(0., 0., 0., d.x * d.y * .72); }',
    });
  }

  paint(k, I, sign) {
    const f = (v) => v.toFixed(3);
    return this.mats.lit('car' + k, new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.85 }), (s) => {
      s.uniforms.tSign = { value: sign };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 surf; attribute vec3 hub; attribute vec2 lines; attribute vec3 iPaint; attribute vec4 iState;
          varying vec3 vSurf; varying vec4 vState; varying vec3 vPaint; varying vec3 vLoc; varying vec3 vNor; varying ${NO.type} vLin;`)
        .replace('#include <beginnormal_vertex>', TURNS.normal)
        .replace('#include <begin_vertex>', `vec3 transformed = position;
          ${TURNS.wheels}
          if (abs(surf.z - 3.) < .5) {
            // hidden on private cars, and larger where a player drives
            if (iState.w > 4000.) transformed = (transformed - vec3(-.1, ${f(I.signY - 0.07)}, 0.)) * vec3(1.2, 1., 2.7) + vec3(-.1, ${f(I.signY - 0.07)}, 0.);
            else if (iState.w > 31.5) transformed = (transformed - vec3(-.1, ${f(I.signY - 0.065)}, 0.)) * vec3(1.3, 2., 1.7) + vec3(-.1, ${f(I.signY - 0.065)}, 0.);
            transformed = mix(vec3(-.1, .9, 0.), transformed, step(.5, mod(iState.w, 2.)));
          }
          ${TURNS.body}
          vSurf = surf; vState = ${TURNS.state}; ${NO.take} vLoc = position; vNor = normal; vLin = ${NO.give};`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uNight, uWet; uniform sampler2D tNoise, tSign;
          varying vec3 vSurf; varying vec4 vState; varying vec3 vPaint; varying vec3 vLoc; varying vec3 vNor; varying ${NO.type} vLin;
          float fR, fCoat; vec3 fE;
          const vec2 SIGNS = vec2(11., ${f(SIGNS.rows)});
          float rr(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
          // what is thinner than a pixel gets fainter and not wider: otherwise the gaps of the doors are black stripes down the street
          float ink(float d, float w){ float soft = max(fwidth(d), .0012) * 1.2; return (1. - smoothstep(w, w + soft, abs(d))) * (2. * w + .00144) / (2. * w + soft); }
          float fill(float d){ return 1. - smoothstep(-.5, .5, d / max(fwidth(d), 1e-4)); }
          ${PLATES ? PLATE_GLSL + MAKES_GLSL(k, SIGNS.rows, SIGNS.width) : ''}`)
        .replace('#include <color_fragment>', `
          vec3 p = vLoc, n = normalize(vNor); float az = abs(p.z);
          float says = floor(vState.w + .5), licence = floor(says / 32.);
          if (mod(floor(says / 8.), 2.) > .5 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.) > .5) discard; // a cab one can drive through is half there
          fR = vSurf.y; fCoat = vSurf.x; fE = vec3(0.);
          int kind = int(vSurf.z + .5);
          vec3 base = mix(vColor.rgb, vPaint, vSurf.x);
${ROOF ? `if (kind == 4 && vLin.x - p.y < .085 && mod(says, 2.) > .5 && licence < 126.5) base = ${glsl(ROOF)};` : ''}
          float dirt = texture2D(tNoise, p.xz * .35 + p.y * .2).g;
          base = mix(base, vec3(.17, .15, .125), vSurf.x * (1. - uWet * .8) * smoothstep(.72, .2, p.y) * .4 * dirt);
          float glass = 0., trim = 0.;
          const float L0 = ${f(I.L0)}, L1 = ${f(I.L1)}, MID = ${f(I.mid)};
          if (kind == 4) {
            float up = p.y - vLin.y, down = vLin.x - p.y;
            // side windows follow the roofline; the middle pillar is gloss black
            float sd = max(.034 - up, .078 - down);
            float corner = .05; // rounded where belt and roofline meet
            sd = max(sd, corner - (up * .62 + down * .5) * 1.0 + .02);
            float side = smoothstep(.42, .55, abs(n.z))${I.goods ? ' * step(.72, p.x)' : ''};
            float g1 = fill(sd) * side, t1 = fill(sd - .016) * side;
            // front and rear screens
            float w = ${I.goods ? '.93 - .12 * up' : I.tall ? '.80 - .26 * smoothstep(0., .78, up)' : '.785 - .4 * up'};
            float sc = max(max(${f(I.tall ? 0.06 : 0.045)} - up, az - w + .05), p.y - ${f(I.belt)} - ${I.goods ? '.82' : I.tall ? '.66' : '.405'});
            float ends = smoothstep(.2, .34, ${I.goods ? 'n.x' : 'abs(n.x)'}) * (1. - smoothstep(.42, .55, abs(n.z)));
            float g2 = fill(sc) * ends, t2 = fill(sc - .018) * ends;
            glass = max(g1 * (1. - step(abs(p.x - MID + (p.y - 1.) * .06), .042)), g2);
            trim = max(t1, t2) * (1. - glass);
            ${I.goods ? `// blind behind the driver: the sliding door on the right, two doors at the back with their hinges
            float seam = ink(p.x - .62, .004) * step(.42, abs(n.z)) + ink(p.x + .72, .004) * step(.42, abs(n.z)) * step(0., p.z) + ink(p.z, .005) * step(.4, -n.x) + ink(rr(vec2(p.x + 1.5, p.y - 1.8), vec2(.66, .36), .06), .004) * step(.42, abs(n.z)) * .5;
            base *= 1. - .8 * min(1., seam) * (1. - glass);
            float rear4 = step(p.x, L1 + .3), tl = fill(rr(vec2(az - .88, p.y - 1.42), vec2(.07, .3), .03)) * rear4, ty4 = p.y - 1.42, turn4 = p.z < 0. ? step(1.5, mod(says, 4.)) : step(3.5, mod(says, 8.));
            base = mix(base, ty4 > .12 ? vec3(.42, .12, .01) : vec3(.34, .008, .01), tl);
            fE += tl * (step(ty4, .12) * vec3(1., .025, .012) * (vState.x * .5 + vState.y * 2.8) + step(.12, ty4) * turn4 * ${AMBER});` : ''}
          }
          if (kind == 5) {
            float line = 0., side = step(.6, abs(n.z)), top = step(.55, n.y);
            float doorF = p.x - ${I.goods ? '1.62' : '.98'} + (p.y - .5) * .1, doorM = p.x - ${I.goods ? '.62' : 'MID + (p.y - 1.) * .06'}, doorR = p.x + ${I.goods ? '.72 + step(p.z, 0.) * 9.' : '1.16 - max(0., p.y - .66) * -.45 - max(0., .66 - p.y) * .3'};
            float inDoor = smoothstep(.29, .3, p.y) * side;
            line = max(line, ink(doorF, .0024) * inDoor);
            line = max(line, ink(doorM, .0024) * inDoor);
            line = max(line, ink(doorR, .0024) * inDoor * step(.30, p.y));
            line = max(line, ink(p.y - .3, .0022) * side * step(-1.3, p.x) * step(p.x, 1.0));
            // bonnet and boot lids
            float bz = az - .70 + max(0., p.x - 1.2) * .1;
            line = max(line, ink(bz, .0024) * step(${I.goods ? '2.1' : '1.16'}, p.x) * step(p.x, L0 - .13) * step(.3, n.y));
            line = max(line, ink(p.x - L0 + .13, .0026) * step(az, .62) * step(.25, n.y));
            ${I.tall ? '' : 'line = max(line, ink(az - .66, .0024) * step(p.x, -1.86) * step(L1 + .05, p.x) * step(.3, n.y));'}
            base *= 1. - .93 * line; fCoat *= 1. - line;
            float front = step(L0 - .5, p.x), rear = step(p.x, L1 + .5);
            // plastic along the sill
            float sill = 1. - smoothstep(0., .004, p.y - ${I.goods ? 'mix(.34, .56, max(step(L0 - .42, p.x), step(p.x, L1 + .1)))' : '.262'});
            base = mix(base, vec3(.014), sill); fCoat *= 1. - sill; fR = mix(fR, .8, sill);
            // headlamps: clear lens over a dark bowl with a bright projector
            float ly = ${f(I.goods ? 0.88 : I.tall ? 0.8 : 0.655)}, lx = az + max(0., L0 - .1 - p.x) * .85 - .74; // measured round the corner
            vec2 lp = vec2(lx, p.y - ly - lx * .16);
            float lamp = fill(rr(lp, vec2(.19, .058), .034)) * front;
            float eye = length(lp - vec2(-.035, -.004)), eye2 = length(lp - vec2(.085, .004));
            vec3 bowl = mix(vec3(.05), vec3(.55, .57, .6), smoothstep(.03, .058, length(vec2(max(0., abs(lp.x) - .15), lp.y))));
            bowl = mix(bowl, vec3(.75, .78, .82), fill(eye - .038) * (.4 + .6 * smoothstep(.015, .036, eye)) + fill(eye2 - .03) * .7);
            base = mix(base, bowl, lamp); fR = mix(fR, .12, lamp); fCoat = mix(fCoat, 1., lamp);
            fE += lamp * vState.x * vec3(1., .95, .84) * (7. * fill(eye - .036) + 1.6 * fill(eye2 - .028) + .25);
            // daytime strip
            fE += lamp * vec3(1., .97, .92) * ink(lp.y + .046, .005) * (.5 + vState.x);
            // grille, lower intake, fog lamps
            float gy = ${f(I.tall ? 0.7 : 0.575)};
            float gr = fill(rr(vec2(az, p.y - gy), vec2(.36, .062), .03)) * front;
            ${!PLATES ? 'vec3 bars = mix(vec3(.006), vec3(.05), smoothstep(.35, .65, abs(fract((p.y - gy) / .024) - .5) * 2.));' : `ivec2 make = makeOf(vLin.z, vState.z > 50.);
            vec2 slat = vec2(p.z / .036, (p.y - gy) / .024);
            vec3 bars = mix(vec3(.006), vec3(.05), smoothstep(.35, .65, abs(fract(make.x == ${SKODA} || make.x == ${BMW} ? slat.x : slat.y) - .5) * 2.));
            if (make.x == ${BMW}) gr *= fill(.022 - az); // two kidneys`}
            base = mix(base, bars, gr); base = mix(base, vec3(.42), ink(rr(vec2(az, p.y - gy), vec2(.365, .067), .032), .004) * front);
            float inl = fill(rr(vec2(az, p.y - .335), vec2(.62, .05), .03)) * front;
            base = mix(base, mix(vec3(.004), vec3(.03), step(.5, fract(p.y / .02))), inl);
            fCoat *= 1. - max(gr, inl); fR = mix(fR, .6, max(gr, inl));
            // tail lamps
            float ty = ${f(I.tall ? 0.92 : 0.815)};
            vec2 tp = vec2(az + max(0., p.x - L1 - .1) * .85 - .72, p.y - ty);
            float tail = ${I.goods ? '0. *' : ''} fill(rr(tp, vec2(${I.tall ? '.13, .15' : '.2, .062'}), .03)) * rear;
            float rib = .7 + .3 * step(.4, fract(tp.y / .016));
            vec3 red = mix(vec3(.34, .008, .01) * rib, vec3(.5, .48, .46), fill(rr(tp - vec2(-.09, -.012), vec2(.05, .022), .01)) * ${I.tall ? '0.' : '.8'});
            base = mix(base, red, tail); fR = mix(fR, .12, tail); fCoat = mix(fCoat, 1., tail);
            fE += tail * vec3(1., .025, .012) * (vState.x * .5 + vState.y * 2.8) * rib;
            // indicators, front and rear corners
            float ind = p.z < 0. ? step(1.5, mod(says, 4.)) : step(3.5, mod(says, 8.));
            float amber = fill(rr(lp - vec2(.14, -.025), vec2(.07, .03), .01)) * front + fill(rr(tp - vec2(.115, 0.), vec2(.085, .055), .02)) * rear;
            base = mix(base, vec3(.4, .06, 0.), ind * min(amber, 1.));
            fE = mix(fE, ${AMBER}, ind * min(amber, 1.)); // large and orange enough to see from down the street that somebody stands there with both of them on
            ${I.goods || I.tall ? '' : `if (licence > 126.5) {
              // the police: white, a blue band with the word on it
              float band = fill(abs(p.y - .66) - .085) * side; base = mix(base, vec3(.01, .06, .32), band * step(L1 + .3, p.x) * step(p.x, L0 - .35));
              vec2 u = vec2(((p.z > 0. ? p.x : -p.x) + (p.z > 0. ? .1 : -.1)) / 1.7 + .5, (p.y - .66) / .3 + .5);
              vec2 dx = dFdx(u), dy = dFdy(u);
              float t = abs(u.x - .5) < .49 && abs(u.y - .5) < .45 ? 1. - textureGrad(tSign, (vec2(10., ${f(SIGNS.rows - 11)}) + u) / SIGNS, dx / SIGNS, dy / SIGNS).r : 0.;
              base = mix(base, vec3(.85), t * side);
            }`}
            ${I.goods || I.tall ? '' : `if (vState.z > 50.) { // the finer cab: a line along its side, on yellow deep blue, because gold cannot be seen there
              float gilt = (ink(p.y - .7, .013) + ink(p.y - .668, .0035)) * side * step(L1 + .3, p.x) * step(p.x, L0 - .35);
              base = mix(base, ${glsl(CITY.cab.line)}, gilt); fR = mix(fR, .2, gilt);
            }`}
            ${!PLATES ? '' : `// badge and name
            {
              vec2 b = vec2(p.x > 0. ? -p.z : p.z, p.y - (p.x > 0. ? gy + (make.x == ${SKODA} || make.x == ${BMW} ? ${f(I.goods ? 0 : 0.105)} : 0.) : ${f(I.goods ? 1.05 : I.tall ? 0.95 : 0.79)})), bx = dFdx(b), by = dFdy(b);
              if (max(front, rear) * step(p.x > 0. ? .2 : .4, abs(n.x)) > .5 && abs(b.y) < .1 && az < .52) {
                vec4 on = badgeOf(tSign, make.x, p.x > 0. ? make.x == ${MERCEDES} ? .06 : .042 : .05, b, bx, by);
                if (p.x < 0.) {
                  const vec2 WORD = vec2(.12, .0225);
                  vec4 left = nameOf(tSign, make.x, WORD, b + vec2(.375, .035), bx, by), right = nameOf(tSign, make.y, WORD, b - vec2(.375, -.035), bx, by);
                  on = on.a > .01 ? on : left.a > right.a ? left : right;
                }
                // chrome cannot be seen on a light car, unless it mirrors something dark
                vec3 metal = on.rgb * ((p.x < 0. || make.x == ${SKODA} || make.x == ${BMW}) && dot(base, vec3(.3, .6, .1)) > .3 ? .1 : .62);
                base = mix(base, metal, on.a); fR = mix(fR, .22, on.a);
              }
            }`}
            // plates
            float py = p.x > 0. ? .455 : ${f(I.tall ? 0.72 : 0.62)};
            vec2 q = vec2(p.x > 0. ? -p.z : p.z, p.y - py);
            float plate = fill(rr(q, vec2(.26, .056), .008)) * max(front, rear) * step(.5, abs(n.x));
            ${!PLATES ? `float glyph = step(.35, fract((q.x + .2) / .054)) * step(abs(q.x - .02), .2) * step(abs(q.y), .03) * step(.3, fract(q.x * 91. + q.y * 37.));
            vec3 pl = mix(vec3(.74), vec3(.03), glyph * .85); pl = mix(pl, vec3(.01, .06, .4), step(q.x, -.225));
            base = mix(base, pl, plate);` : `vec2 qx = dFdx(q), qy = dFdy(q);
            if (plate > .01) base = mix(base, plateOf(tSign, SIGNS.y, vLin.z, q, qx, qy), plate);`}
            fCoat *= 1. - plate; fR = mix(fR, .5, plate);
            #if NUM_SPOT_LIGHTS > 0
              fThrown = 1. + 1.4 * plate + 5. * tail; // the headlights of the cab come back from them
            #endif
            // rear bumper reflector and step
            base *= 1. - .6 * ink(p.y - .52, .003) * max(front, rear) * step(az, .8);
          }
          // glass: dark cabin with the seats just visible, sky mirrored on top
          vec3 inside = mix(vec3(.018, .019, .02), vec3(.05, .055, .058), smoothstep(.0, .35, p.y - vLin.y));
          inside *= 1. - .6 * fill(rr(vec2(mod(p.x + .55, .92) - .46, p.y - vLin.y - .1), vec2(.09, .17), .06));
          base = mix(base, inside, glass); base = mix(base, vec3(.008), trim);
          fR = mix(fR, .04, glass); fR = mix(fR, .3, trim); fCoat = mix(fCoat, .6, max(glass, trim));
          if (kind == 3) {
            vec2 u = vec2((n.x > 0. ? -p.z : p.z) / .36 + .5, (p.y - ${f(I.signY)}) / .125 + .5);
            vec2 cell = vec2(mod(licence, 11.), ${f(SIGNS.rows - 1)} - floor(licence / 11.));
            float t = abs(n.x) > .5 && licence < 126.5 ? texture2D(tSign, (cell + clamp(u, .02, .98)) / SIGNS).r : 1.;
            if (licence > .5) t = smoothstep(.3, .7, t); // to be read from afar
            // the number of a player: white and lit while the cab is free, dark while somebody is in it
            float taken = mod(floor(says / 16.), 2.);
            base = (licence > .5 ? mix(vec3(.9, .9, .86), vec3(.34, .34, .32), taken) : vec3(.95, .68, .04)) * t;
            fE += base * (licence > .5 ? (1. - taken) * (.3 + .3 * uNight) + .05 * uNight : .12 + 1.5 * uNight);
            if (vState.z > 50.) { // and the number in a gold frame with a blue line in it
              float d = abs(n.x) > .5 ? rr((u - .5) * vec2(.36, .125), vec2(.16, .046), .018) : 1., gilt = fill(-d);
              vec3 rim = mix(vec3(.008, .014, .1), vec3(.72, .42, .09), fill(.011 - d));
              base = mix(base, rim, gilt); fE = mix(fE, rim * (.12 + .5 * uNight), gilt); fR = mix(fR, .22, gilt);
            }
            if (licence > 126.5) base = vec3(.02, .08, .55), fE = vec3(.01, .06, .6) * (.4 + uNight);
          }
          diffuseColor.rgb = base;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fR;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= fCoat;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += fE;');
      s.grainLess = '1. - .9 * vSurf.x';
    }, { relief: [PEEL, 0.3, 0.05, 0.25], moves: true });
  }

  /** Static cars of one chunk; returns things to dispose. */
  parkedLods(scene, near = 42 * KEEN) {
    const extras = { iPaint: 3, iState: 4 };
    if (!loaded.length) return (this.lods = this.still[0].map((g, k) => new Lod(scene, [[g, near, 70], [this.still[1][k], near * 2.4, 170]], this.material[k], extras)));
    // one for all of them: the old shapes, that some still have, and then the real cars, each at most as often as a street has it
    const steps = this.still[0].flatMap((g, k) => [[g, near, 70, , { of: k }], [this.still[1][k], near * 2.4, 170, , { of: k }]].map((s) => ((s[4].mat = this.material[k]), s)));
    loaded.forEach((m, i) => [[m.wear(LEAN ? 2 : 1), near, 30], [m.wear(PLAIN), near * 2.4, 90]].forEach((s) => steps.push([...s, , { of: KINDS.length + i, mat: this.coat }])));
    this.lods = [new Lod(scene, steps, null, extras)];
    for (const { mesh, of } of this.lods[0].steps) loaded[of - KINDS.length]?.on(mesh);
    return this.lods;
  }

  parked({ group, lod }, cars, ox, oz) {
    const own = [];
    cars.forEach(({ m, v }, k) => {
      if (!v.length) return;
      const which = loaded.length ? v.map((q) => { const i = q === COP ? -1 : standing(k, q); return i < 0 ? k : KINDS.length + i; }) : null;
      const g = this.still[2][k].clone(); // light mesh for the thousands of parked cars
      const paint = new Float32Array(v.length * 3), state = new Float32Array(v.length * 4);
      v.forEach((q, i) => {
        (q === COP ? ((state[i * 4 + 3] = 1 + 32 * 127), WHITE) : which?.[i] >= KINDS.length ? loaded[which[i] - KINDS.length].paintOf(q) : paintOf(q)).toArray(paint, i * 3); // 127: see FORCE in traffic.js
        if (PLATES) mount(paint, i * 3, plate((ox + m[i * 16 + 12]) * 50 + (oz + m[i * 16 + 14]) * 7919, q === COP ? FORCED : PRIVATE));
      });
      g.setAttribute('iPaint', new THREE.InstancedBufferAttribute(paint, 3));
      g.setAttribute('iState', new THREE.InstancedBufferAttribute(state, 4));
      for (const [geo, mat] of [[g, this.material[k]], [this.blobGeo, this.blobMat]]) {
        const mesh = new THREE.InstancedMesh(geo, mat, 0);
        mesh.instanceMatrix = new THREE.InstancedBufferAttribute(geo === g ? m : m.slice(), 16);
        mesh.count = v.length;
        mesh.computeBoundingSphere();
        mesh.receiveShadow = geo === g; // near ones cast theirs from the shared pools
        group.add(mesh);
        if (geo === g) lod.push(this.lods[which ? 0 : k].add(mesh, ox, oz, { iPaint: paint, iState: state }, which));
      }
      own.push(g);
    });
    return own;
  }

  /** Moving cars: pools of a fixed size, rewritten for every picture. By kind; the buses, trolleys and coaches are one body. */
  pool(scene, max) {
    const adds = (mesh, rings) => {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      casts(mesh, rings).receiveShadow = true;
      follow(mesh);
      scene.add(mesh);
      return mesh;
    };
    const make = (base, mat, rings, most, more) => {
      const g = mat === this.coat ? base : base.clone(), own = (n) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(most * n), n);
        a.setUsage(THREE.DynamicDrawUsage);
        return a;
      };
      const paint = own(3), state = own(4);
      g.setAttribute('iPaint', paint);
      g.setAttribute('iState', state);
      const p = { mesh: adds(new THREE.InstancedMesh(g, mat, most), rings), paint, state, most };
      if (more) g.setAttribute('iMore', (p.more = own(3)));
      return p;
    };
    // three models of each, lighter and lighter further down the street: up to how many metres
    // weak cards begin with the second one, a third of the triangles, and go on sooner
    const set = (three, mat, most, [d, e], more, [a, b, c] = LEAN ? [three[1], three[2], three[3] ?? three[2]] : three) => ({ list: [make(a, mat, CLOSE | MIDDLE, most, more), make(b, mat, MIDDLE, most, more), make(c, mat, MIDDLE, most, more)], to: LEAN ? [d / 2, e / 2] : [d * KEEN, e * KEEN] });
    const pools = this.geo.map((g, k) => set([g, this.near[k], this.mid[k], this.far[k]], this.material[k], max, [38, 80]));
    // far down the street the real ones are as all the others
    loaded.forEach((m, i) => {
      const list = (LEAN ? [1, 2] : [0, 1, 2]).map((v, n) => make(m.wear(v), this.coat, n ? MIDDLE : CLOSE | MIDDLE, max));
      for (const { mesh } of list) m.on(mesh);
      pools[FIRST + i] = { list: [...list, pools[m.body].list.at(-1)], to: LEAN ? [19, 40] : [14 * KEEN, 38 * KEEN, 90 * KEEN] };
    });
    pools[VAN] = set(this.goods, this.material[3], Math.ceil(max / 2), [38, 80]);
    const few = Math.ceil(max / 3);
    pools[BUS] = pools[TROLLEY] = pools[COACH] = set(this.big.bus, this.steel, few, [34, 90], true);
    pools[LORRY] = set(this.big.lorry, this.steel, few, [34, 90], true);
    pools[REFUSE] = set(this.big.refuse, this.steel, 8, [34, 90], true);
    // motorcycles, half of them with something to deliver
    const moto = (g, rings) => {
      const mesh = adds(new THREE.InstancedMesh(g, this.mats.gloss, max), rings);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      return { mesh, paint: mesh.instanceColor, most: max };
    };
    pools[MOTO] = { to: [30 * KEEN], list: [moto(scooterGeometry({ rider: true }), CLOSE | MIDDLE), moto(scooterGeometry({ rider: true, lite: true }), MIDDLE)], box: [moto(scooterGeometry({ rider: true, box: true }), CLOSE | MIDDLE), moto(scooterGeometry({ rider: true, box: true, lite: true }), MIDDLE)] };
    return pools;
  }

  /** The soft shadow under every moving car, all in one. */
  shade(scene, max) {
    const blob = new THREE.InstancedMesh(this.blobGeo, this.blobMat, max);
    blob.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    blob.frustumCulled = false;
    scene.add(blob);
    return blob;
  }
}
