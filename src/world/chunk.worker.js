// Turns chunk files into GPU-ready geometry off the main thread.
import earcut from 'earcut';
import { GROUND } from '#ground';
import { X0, Z0, CHUNK, CELL, SOUTH, central, makeHeight, pointInRing, rnd, TINTS, tintIndex, yard } from '../../tools/geo.mjs';
import { arriving, load as fetched } from '../files.js';
import { FACES, openLetters, type } from './letters.js';
import { held } from './plates.js';
import { bayOf, trade, lookOf, pick, paintBoard, paintBlade, paintCross, paintEnd, paintPlate, paintWay, PLATES, lift, shine } from './signs.js';
import { BAYS, known, SEATS } from './rooms.js';
import { hatches, sells, spits } from './grills.js';
import { cafes, pours } from './cafes.js';
import { busStops } from './stops.js';
import { asTrees, gardens } from './gardens.js';
import { HEDGE, layer } from './grounds.js';
import { bars, clear, draw, hedges, palms } from './median.js';
import { spans } from './spans.js';
import { streetLight, WALL_LIGHT } from './lights.js';
import { periptero } from './kiosk.js';
import { aged, AWNINGS, CLOTH, dishes, EXARCHIA, HOMELY, KOLONAKI, KOUKAKI, local, OLD, paint, paintDishes, paintSheet, PASALIMANI, plant, quarter, rack, RIVIERA, roller, SHEETS, theirs } from './quarters.js';
import * as yards from './yards.js';
import * as metro from './works.js';
import * as greens from './greens.js';
import { arrows, END, gantry, hangs, last, POINT, says } from './avenues.js';
import { roofNames } from './roofnames.js';
import { cinemasIn, marquee, stretch } from './cinema.js';
import { shopIn } from './inside.js';
import { arcades } from './arcades.js';
import { paving, turns } from './paving.js';
import { bin, free, own } from './bins.js';
import * as kerbs from './kerbs.js';
import { lifted } from './free.js';
import * as lowly from './lowly.js';
import { waiting, waits } from './unfinished.js';
import { poles, polesIn, ready } from './poles.js';
import { leaning, RISE, up } from './halfup.js';
import { aside } from '../street/late.js';
import { PICTURES, within, beside, kept, forsaken, homely, works, flats, lived, rooftop, sideWalls, scaffold, recess, church } from './houses.js';

const KERB = 0.14;
const PARISH = [0xf0ebe0, 0xf0ebe0, 0xf0e6cd, 0xe9d8b4, 0xe6cfae, 0xe4c9b4]; // what churches are painted
const Q = 1 / 50;
let H, NEW = false, FINE = false, FEW = false; // FINE: a machine with room for more shapes, FEW: one with room for hardly any
let SUMMER = false; // whether the open-air cinemas play
const { sites } = GROUND, MAST = 24; // metres
const files = new Map(), levels = new Set(GROUND.levels.split(' ')); // those with bridges or underpasses have been made once more

/** What the parts drawn by hand have of a kind: see `sites` in src/cities/<id>/ground.js. */
const fromSites = (kind) => sites.flatMap((s) => s[kind] || []);
/** Shops that one sees right into: inside.js. */
const ROOMS = fromSites('rooms');
/** The shops under the arcades of modelled buildings: arcades.js. */
const ARCADES = fromSites('arcades'), under = (c, ox, oz) => (c.under ??= ARCADES.length ? arcades(ARCADES, eachBuilding(c), ox, oz, CHUNK, H, KERB) : []);
/** What is hollow behind wall i of a house on the ground floor: such a shop, or an arcade. ri: which of its outlines. */
const behind = (b, ri, i, w, len, ox, oz) => (ri ? null : shopIn(ROOMS, b.rings[0], i, w, ox, oz) || (FINE ? recess(b, i, w, len, H, ox, oz) : null));

/** from: the sheet that has it, map or south. */
async function load(i, j, from = 'map') {
  const k = i + '_' + j, name = `${from === 'map' && levels.has(k) ? 'levels' : from}/c/${k}.bin`;
  if (files.has(name)) return files.get(name);
  const [c, more] = await Promise.all([fetched(name, 'arrayBuffer', unpack), GROUND.rim[k] && from === 'map' && fetched(`pieces/rim/${k}.bin`, 'arrayBuffer', (b) => new Int16Array(b)), ready(fetched, i, j)]);
  if (more) c.s.bld = Int16Array.of(...(c.s.bld || NONE), ...more); // houses that the map was made without: tools/rim.mjs
  (c.gone = GROUND.gone[k]), (c.known = GROUND.known[k]);
  (c.ox = X0 + i * CHUNK), (c.oz = Z0 + j * CHUNK);
    yards.tend(c, i, j, FINE);
    plant(c, c.ox, c.oz, Q);
    clear(c, i, j);
    palms(c, i, j);
    for (const s of sites) s.tend?.(c, i, j, FINE);
    metro.tend(c, i, j);
    greens.tend(c, i, j, FINE);
    arrows(c, c.ox, c.oz);
    last(c, c.ox, c.oz);
    if (c.s.cars) c.s.cars = c.s.cars.constructor.from(roomy(c.s.cars)); // no bins either where a car would shut a bend
    kerbs.settle(c, GROUND.shut); // last: it takes the place of cars and bins that others may still have taken away
  files.set(name, c);
  if (files.size > 120) files.delete(files.keys().next().value);
  return c;
}
function unpack(buf) {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const s = {};
  const T = { i2: Int16Array, u2: Uint16Array, u4: Uint32Array };
  for (const [name, [t, off, len]] of Object.entries(head.s)) s[name] = new T[t](buf, 4 + n + off, len);
  return { ...head, s };
}

const NONE = new Int16Array(0);
function groundNormal(x, z) {
  const e = CELL * 0.5;
  const dx = H(x + e, z) - H(x - e, z), dz = H(x, z + e) - H(x, z - e);
  const l = Math.hypot(dx, CELL, dz);
  return [-dx / l, CELL / l, -dz / l];
}

// ------------------------------------------------------------------ base
const LAYERS = ['asphalt', 'walk', 'ped', 'grass', 'forest', 'pitch', 'water', 'rock', 'ground', 'sand', 'site', 'track', 'tar', 'run'], SAND = 9, YARD = 10, STRIP = 12, YELLOW = 13; // sand is drawn as the ground under trees is, and has a mark; a yard is the cracked asphalt of photo.js; the strip for the blind is drawn as a kerbstone is, and has a mark, and so is a painted kerb
/** Those of the old airport of Athens (airfield.js), each drawn as another one with a mark: which one, and the mark. */
const AIRFIELD = { site: [4, 128], track: [4, 150], tar: [YARD, 0], run: [5, 255] };
const BED = -1.6; // metres: a wall in the sea goes down to here

function surfaces(c, ox, oz, road) {
  let nv = 0, ni = 0;
  for (const l of LAYERS) if (c.s[l + 'P']) (nv += c.s[l + 'P'].length / 2), (ni += c.s[l + 'I'].length);
  const K = c.s.kerb || NONE;
  const nk = K.length / 4, stone = nk - (c.soft || 0), tops = NEW ? stone : 0, // stone: how many are kerbs; after them come the banks of tracks
    W = c.s.quay || NONE, slabs = NEW && c.s.walkP ? turns(c.s.walkP, c.s.walkI) : null, { guides, fronts } = slabs ? paving(c, ox, oz, slabs) : { guides: [], fronts: [] }, laid = guides.length + fronts.length, painted = NEW ? kerbs.yellow(c) : NONE;
  nv += (nk + tops) * 4 + laid * 4 + W.length + (road ? road.pos.length / 3 : 0);
  ni += (nk + tops) * 6 + laid * 6 + W.length * 1.5 + (road ? road.idx.length : 0);
  const pos = new Float32Array(nv * 3), nrm = new Int8Array(nv * 4), lay = new Uint8Array(nv), turn = new Uint8Array(nv), idx = new Uint32Array(ni);
  let v = 0, q = 0;
  LAYERS.forEach((l, li) => {
    const P = c.s[l + 'P'], I = c.s[l + 'I'];
    if (!P) return;
    const lift = li === 0 || l === 'track' ? 0 : li === 6 ? -0.1 : KERB;
    const base = v;
    if (NEW && (li === 1 || li === 2 || li === 8)) turn.set(li === 1 ? slabs : turns(P, I), v);
    if (AIRFIELD[l]) turn.fill(NEW ? AIRFIELD[l][1] : 0, v, v + P.length / 2), (li = AIRFIELD[l][0] === YARD && !NEW ? 0 : AIRFIELD[l][0]);
    else if (li === SAND) turn.fill(255, v, v + P.length / 2), (li = NEW ? 4 : 8);
    else if (li === 8 && NEW && yard(ox, oz)) li = YARD; // between the houses round the port nobody has laid slabs
    for (let k = 0; k < P.length; k += 2, v++) {
      const x = P[k] * Q, z = P[k + 1] * Q;
      pos[v * 3] = x;
      pos[v * 3 + 1] = H(ox + x, oz + z) + lift;
      pos[v * 3 + 2] = z;
      const n = groundNormal(ox + x, oz + z);
      nrm[v * 4] = n[0] * 127;
      nrm[v * 4 + 1] = n[1] * 127;
      nrm[v * 4 + 2] = n[2] * 127;
      lay[v] = li;
    }
    for (let k = 0; k < I.length; k++) idx[q++] = I[k] + base;
  });
  for (let k = 0; k < K.length; k += 4) {
    const ax = K[k] * Q, az = K[k + 1] * Q, bx = K[k + 2] * Q, bz = K[k + 3] * Q;
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
    const ya = H(ox + ax, oz + az), yb = H(ox + bx, oz + bz);
    const base = v;
    for (const [x, y, z] of [[ax, ya - 0.05, az], [bx, yb - 0.05, bz], [bx, yb + KERB, bz], [ax, ya + KERB, az]]) {
      pos[v * 3] = x;
      pos[v * 3 + 1] = y;
      pos[v * 3 + 2] = z;
      nrm[v * 4] = (-dz / l) * 127;
      nrm[v * 4 + 2] = (dx / l) * 127;
      if (k < stone * 4) lay[v++] = painted[k / 4] ? YELLOW : 9;
      else (turn[v] = NEW ? AIRFIELD.site[1] : 0), (lay[v++] = AIRFIELD.site[0]); // the bank of a track
    }
    idx[q++] = base;
    idx[q++] = base + 1;
    idx[q++] = base + 2;
    idx[q++] = base;
    idx[q++] = base + 2;
    idx[q++] = base + 3;
    if (!NEW || k >= stone * 4) continue;
    // the kerbstone has a top as well, a hand wide, let into the paving
    const ux = (dz / l) * 0.17, uz = (-dx / l) * 0.17, a = Math.round((((Math.atan2(dz, dx) / (Math.PI / 2)) % 1) + 1) % 1 * 255);
    const top = v;
    for (const [x, y, z] of [[ax, ya, az], [bx, yb, bz], [bx + ux, yb, bz + uz], [ax + ux, ya, az + uz]]) {
      pos[v * 3] = x;
      pos[v * 3 + 1] = y + KERB + 0.006;
      pos[v * 3 + 2] = z;
      nrm[v * 4 + 1] = 127;
      turn[v] = a;
      lay[v++] = painted[k / 4] ? YELLOW : 9;
    }
    idx.set([top, top + 1, top + 2, top, top + 2, top + 3], q);
    q += 6;
  }
  for (const [list, layer, lift] of [[fronts, 1, 0.004], [guides, STRIP, 0.009]])
    for (const [f, g, G1, F1, t] of list) {
      const base = v;
      for (const [px, pz] of [f, g, G1, F1]) {
        const x = px * Q, z = pz * Q;
        pos.set([x, H(ox + x, oz + z) + KERB + lift, z], v * 3);
        (nrm[v * 4 + 1] = 127), (turn[v] = t), (lay[v++] = layer);
      }
      idx.set([base, base + 1, base + 2, base, base + 2, base + 3], q);
      q += 6;
    }
  // where the land ends a wall goes down into the sea
  for (let k = 0; k < W.length; k += 4) {
    const ax = W[k] * Q, az = W[k + 1] * Q, bx = W[k + 2] * Q, bz = W[k + 3] * Q, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, base = v;
    for (const [x, y, z] of [[ax, BED, az], [bx, BED, bz], [bx, H(ox + bx, oz + bz) + KERB, bz], [ax, H(ox + ax, oz + az) + KERB, az]]) {
      pos.set([x, y, z], v * 3);
      (nrm[v * 4] = (-dz / l) * 127), (nrm[v * 4 + 2] = (dx / l) * 127);
      lay[v++] = 9;
    }
    idx.set([base, base + 1, base + 2, base, base + 2, base + 3], q);
    q += 6;
  }
  // the roads on bridges and in underpasses are asphalt as well
  if (road) pos.set(road.pos, v * 3), nrm.set(road.nrm, v * 4), turn.set(road.turn, v), road.idx.forEach((k) => (idx[q++] = v + k));
  return { pos, nrm, lay, turn, idx };
}

function markings(c, ox, oz) {
  const L = c.s.mark || NONE, U = c.s.markHigh || NONE, low = L.length / 6; // those on a bridge or below the street say how high it is at either end
  const M = U.length ? Int16Array.from([...L, ...U.filter((_, k) => k % 8 < 6)]) : L, up = (k, i) => (k < low ? 0 : U[(k - low) * 8 + (i % 3 ? 7 : 6)] / 100);
  const n = M.length / 6;
  const pos = new Float32Array(n * 12), typ = new Uint8Array(n * 4), idx = new Uint32Array(n * 6);
  for (let k = 0; k < n; k++) {
    const o = k * 6;
    const ax = M[o] * Q, az = M[o + 1] * Q, bx = M[o + 2] * Q, bz = M[o + 3] * Q, w = M[o + 4] / 200;
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
    const nx = (-dz / l) * w, nz = (dx / l) * w;
    const tip = M[o + 5] & POINT ? 0.02 : 1; // an arrow ends in one
    [[ax - nx, az - nz], [bx - nx * tip, bz - nz * tip], [bx + nx * tip, bz + nz * tip], [ax + nx, az + nz]].forEach(([x, z], i) => {
      const v = k * 4 + i;
      pos[v * 3] = x;
      pos[v * 3 + 1] = H(ox + x, oz + z) + 0.018 + up(k, i);
      pos[v * 3 + 2] = z;
      typ[v] = M[o + 5] & 1;
    });
    idx.set([k * 4, k * 4 + 2, k * 4 + 1, k * 4, k * 4 + 3, k * 4 + 2], k * 6);
  }
  return { pos, typ, idx };
}

/** The buildings of a chunk with rings in metres relative to it. Kept only while one message is being answered. */
const eachBuilding = (c) => (c.list ??= [...readBuildings(c)]);
function* readBuildings(c) {
  const B = c.s.bld || NONE, shops = c.shops.map(([x, z]) => [x * Q, z * Q]);
  let p = 0;
  while (p < B.length) {
    const b = { style: B[p], levels: B[p + 1], height: B[p + 2] / 10, seed: B[p + 3], area: B[p + 4], rings: [], shops };
    const nr = B[p + 5];
    p += 6;
    for (let r = 0; r < nr; r++) {
      const n = B[p++];
      const ring = [];
      for (let i = 0; i < n; i++, p += 3) {
        ring.push([B[p] * Q, B[p + 1] * Q, ...lowly.wall(B[p + 2])]); // x, z, sort of wall, how busy the street before it is
        const back = lowly.yard(B[p + 2]);
        if (back >= 0) b.own = { i, back };
      }
      b.rings.push(ring);
    }
    // what the map's tags say it is, where the map took it for flats
    const w = c.known?.find(([seed]) => seed === b.seed);
    if (w) (b.style = w[1]), (b.kept = true), w[2] && ((b.height = w[2]), (b.levels = Math.max(1, Math.round((w[2] - 1) / 3.1)))), (b.paint = w[3]);
    if (c.quiet?.[b.seed]) {
      // flats down to the ground: a number that the shader and signs.js draw without shops, and a door of their own (grounds.js)
      (b.paint = c.quiet[b.seed]), (b.shops = []), (b.quiet = true), b.rings.forEach((r) => r.forEach((q) => (q[3] = 0)));
      while (((b.seed & 255) * 37) % 100 < 80) b.seed++;
    }
    // a famous building stands here by now (more.json): of the house on the map only the walls that stop a car are left
    const g = c.gone?.find(([seed]) => seed === b.seed);
    if (g) (b.style = 6), (b.height = g[1]);
    const at = [c.ox + b.rings[0][0][0], c.oz + b.rings[0][0][1]];
    (b.q = quarter(...at)), (b.theirs = theirs(...at)); // a part of town with a look of its own
    if (aged(b)) b.style = 1;
    GROUND.folk?.mark(b, works(b) || forsaken(b)); // houses that only this city has
    const taught = [0, 2, 5].includes(b.style) && c.taught?.includes(b.seed);
    if (taught) (b.style = 5), (b.kept = true), (b.paint = yards.painted(b.seed)); // a school has classrooms, not shops
    b.homely = taught || homely(b, !central(c.ox + b.rings[0][0][0], c.oz + b.rings[0][0][1]));
    if (b.own) lowly.settle(b, kept(b));
    b.paint ??= paint(b);
    // where only the height was mapped, nobody has rooms of five metres and more
    if ((b.style === 0 || b.style === 2) && b.levels > 1 && (b.height - 4.1) / (b.levels - 1) > 4.6) b.levels = Math.round((b.height - 4.1) / 3.2) + 1;
    yield b;
  }
}

function layout(b, ox, oz) {
  if (b.up) return; // done already
  let lo = 1e9, sum = 0;
  for (const [x, z] of b.rings[0]) {
    const h = H(ox + x, oz + z);
    lo = Math.min(lo, h);
    sum += h;
  }
  b.y = sum / b.rings[0].length + KERB; // street level of the ground floor
  b.y0 = lo - 0.4;
  b.gf = b.levels > 1 ? (b.folk ? GROUND.folk.LOW : b.style === 7 ? 4.9 : b.low ? 3.4 : 4.1) : b.height;
  b.fh = b.levels > 1 ? (b.height - b.gf) / (b.levels - 1) : 0;
  b.top = b.y + b.height;
  b.parapet = b.style === 1 ? 0.25 : b.style === 3 ? 0.4 : b.style === 7 ? 1.15 : b.style === 4 ? 0.25 : 0.95;
  b.tint = b.paint ?? (b.style === 4 ? PARISH[Math.floor(rnd(b.seed, 45) * PARISH.length)] : TINTS[tintIndex(b.seed, b.style)]);
  if (b.folk) b.parapet = 0.02;
  terraces(b);
}

/** An outline with its street fronts moved in by d; nothing if that leaves too little of it, or a shape that crosses itself. Knows for every wall where it came from. */
function inset(ring, d) {
  const n = ring.length, out = [], from = [], till = [];
  if (n > 28) return null;
  const way = ring.map((a, i) => { const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }), off = ring.map((a) => (a[2] === 1 ? d : 0));
  for (let i = 0; i < n; i++) {
    const h = (i + n - 1) % n, [ex, ez] = way[h], [fx, fz] = way[i], turn = ex * fz - ez * fx, [x, z] = ring[i];
    if (Math.abs(turn) < 0.2) {
      // straight on: where a street front begins or ends there, a short wall across joins the two
      if (ex * fx + ez * fz < 0) return null;
      if (off[h] !== off[i]) out.push([x - ez * off[h], z + ex * off[h], 2]);
      till[h] = out.length - (off[h] !== off[i]);
      out.push([x - fz * off[i], z + fx * off[i], ring[i][2]]);
    } else {
      const vx = (off[h] * fx - off[i] * ex) / turn, vz = (off[h] * fz - off[i] * ez) / turn;
      if (Math.hypot(vx, vz) > d * 2.6) return null;
      till[h] = out.length;
      out.push([x + vx, z + vz, ring[i][2]]);
    }
    from[i] = out.length - 1;
  }
  const m = out.length, area = (r) => r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
  if (area(out) < Math.max(55, area(ring) * 0.55)) return null;
  for (let i = 0; i < n; i++) {
    const a = out[from[i]], b = out[till[i]];
    if ((b[0] - a[0]) * way[i][0] + (b[1] - a[1]) * way[i][1] < 0.3) return null;
  }
  const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const cross = (a, b, p, q) => side(a, b, p) > 0 !== side(a, b, q) > 0 && side(p, q, a) > 0 !== side(p, q, b) > 0;
  for (let i = 0; i < m; i++) {
    const a = out[i], b = out[(i + 1) % m], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    for (let k = i + 2; k < m; k++) if ((k + 1) % m !== i && cross(a, b, out[k], out[(k + 1) % m])) return null;
    // and nothing may stick out of the house below
    for (const p of [a, c]) if (!ring.every((q, k) => cleared(p, q, ring[(k + 1) % n])) && !within(p, ring)) return null;
  }
  return Object.assign(out, { from, till });
}
const cleared = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1]; return dx * (p[1] - a[1]) - dz * (p[0] - a[0]) > -0.02 * Math.hypot(dx, dz); };
/** Retire: the top floors of most blocks of flats stand back from the street, one after the other, behind terraces.
    b.up: their outlines from below; b.eave: how high the walls on the street go; b.floors: and how many floors that is. */
function terraces(b) {
  (b.up = []), (b.floors = b.levels), (b.eave = b.top);
  if (b.style !== 0 || b.levels < 5 || b.levels > 14 || b.area < 95 || b.rings.length > 1 || rnd(b.seed, 80) > 0.84) return;
  const r = rnd(b.seed, 81), most = b.levels > 6 ? (r < 0.3 ? 1 : r < 0.78 ? 2 : 3) : b.levels > 5 ? (r < 0.5 ? 1 : 2) : 1;
  for (let k = 0, ring = b.rings[0]; k < most; k++) {
    const d = 1.5 + rnd(b.seed, 82 + k), next = inset(ring, d) || inset(ring, 1.5);
    if (!next) break;
    b.up.push((ring = next));
  }
  b.floors -= b.up.length;
  b.eave -= b.up.length * b.fh;
  b.railed = rnd(b.seed, 86) < 0.62; // a railing round the terraces, or a wall
}

/** Bays and balcony span of one wall; shared by the facade shader and balcony builder. `up`: a wall that stands back, with doors to the terrace all along. */
function wallPlan(b, w, len, up = false) {
  const flag = len < 1.7 ? 0 : w;
  const n = Math.max(1, Math.round(len / (b.folk ? GROUND.folk.BAY : 3.1)));
  if (b.folk) return GROUND.folk.wall(b, flag, n);
  if (up) return { flag, n, b0: 0, b1: flag === 1 ? n : 0, door: 0 };
  let b0 = 0, b1 = 0;
  const r = rnd(b.seed, 50), r2 = rnd(b.seed, Math.round(len * 10), 51);
  if (b.style === 0 && flag && b.levels > 1) {
    if (flag === 1) {
      if (n <= 1) b1 = len > 2.5 && r < 0.75 ? 1 : 0;
      else if (n <= 4) r < 0.62 ? (b1 = n) : r < 0.9 ? (r2 < 0.5 ? ((b0 = 1), (b1 = n)) : (b1 = n - 1)) : 0;
      else (b0 = r2 < 0.5 ? 1 : 0), (b1 = n - (r2 < 0.75 ? 1 : 0));
    } else if (r2 < 0.5) (b0 = n > 2 ? 1 : 0), (b1 = Math.min(n, b0 + 2));
  } else if (b.style === 2 && flag === 1 && r < 0.35 && n > 1) b1 = n;
  else if (b.style === 1 && flag === 1 && n >= 3 && b.levels > 1) (b0 = n >> 1), (b1 = b0 + 1);
  // the bay with the front door, counted from one
  const door = !NEW || flag !== 1 ? 0 : b.style === 0 && (b.levels > 1 || b.low) && !b.quiet ? 1 + Math.floor(rnd(b.seed, 52) * n) : b.style === 1 && b.low ? 1 + (n >> 1) : 0;
  return { flag, n, b0, b1, door, homely: b.homely && flag === 1 };
}

/** Whether wall i of a house is where it was on all the floors above; these leave it out then. */
function stays(b, i, A, B) {
  const at = [];
  for (const ring of b.up) (i = ring.from[i]), at.push(i);
  const P = b.up.at(-1)[i], S = b.up.at(-1)[(i + 1) % b.up.at(-1).length];
  if (Math.abs(P[0] - A[0]) + Math.abs(P[1] - A[1]) + Math.abs(S[0] - B[0]) + Math.abs(S[1] - B[1]) > 0.002) return false;
  b.up.forEach((ring, k) => (ring.done ??= new Set()).add(at[k]));
  return true;
}

/** The parts of a roof's edge that the floor above leaves open to the air. */
function open(below, ring) {
  const out = [];
  below.forEach((A, i) => {
    const B = below[(i + 1) % below.length], from = ring[ring.from[i]], till = ring[ring.till[i]];
    if (A[2] === 1) out.push([A, B, true]);
    else for (const [a, b] of [[A, from], [till, B]]) if ((b[0] - a[0]) * (B[0] - A[0]) + (b[1] - a[1]) * (B[1] - A[1]) > 0 && Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.08) out.push([a, b, false]);
  });
  return out;
}

/** Roof heights and wall colours on a one-metre grid, with 25 m to spare, for the light in the streets. */
function raster(c, ox, oz) {
  const S = 300, out = new Uint8Array(S * S * 4);
  for (const b of eachBuilding(c)) {
    layout(b, ox, oz);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [x, z] of b.rings[0]) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (z0 = Math.min(z0, z)), (z1 = Math.max(z1, z));
    const g = H(ox + (x0 + x1) / 2, oz + (z0 + z1) / 2);
    for (const [k, rings] of [b.rings, ...b.up.map((r) => [r])].entries()) {
      const h = Math.max(1, Math.min(255, Math.round((b.eave + k * b.fh + (b.style === 6 ? 0 : b.parapet * 0.6) - g) * 4)));
      for (let j = Math.max(0, Math.ceil(z0 + 24.5)); j <= Math.min(S - 1, z1 + 24.5); j++) {
        const z = j - 24.5, cut = [];
        for (const R of rings)
          for (let i = 0; i < R.length; i++) {
            const A = R[i], B = R[(i + 1) % R.length];
            if (A[1] > z !== B[1] > z) cut.push(A[0] + ((z - A[1]) / (B[1] - A[1])) * (B[0] - A[0]));
          }
        cut.sort((a, b) => a - b);
        for (let k = 0; k + 1 < cut.length; k += 2)
          for (let i = Math.max(0, Math.ceil(cut[k] + 24.5)); i <= Math.min(S - 1, cut[k + 1] + 24.5); i++) {
            const o = (j * S + i) * 4;
            if (h < out[o + 3]) continue;
            (out[o] = b.tint >> 16), (out[o + 1] = (b.tint >> 8) & 255), (out[o + 2] = b.tint & 255), (out[o + 3] = h);
          }
      }
    }
  }
  // and where the land ends: the sea has foam there (sea.js)
  const W = c.s.quay || NONE, FOAM = 16;
  for (let k = 0; k < W.length; k += 4) {
    const [ax, az, bx, bz] = [W[k], W[k + 1], W[k + 2], W[k + 3]].map((v) => v * Q), dx = bx - ax, dz = bz - az, ll = dx * dx + dz * dz || 1;
    if (Math.max(H(ox + ax, oz + az), H(ox + bx, oz + bz)) < 0.05 - KERB) continue; // that land is under the water
    for (let j = Math.max(0, Math.floor(Math.min(az, bz) - FOAM)); j < Math.min(CHUNK, Math.max(az, bz) + FOAM); j++)
      for (let i = Math.max(0, Math.floor(Math.min(ax, bx) - FOAM)); i < Math.min(CHUNK, Math.max(ax, bx) + FOAM); i++) {
        const x = i + 0.5 - ax, z = j + 0.5 - az, t = Math.min(1, Math.max(0, (x * dx + z * dz) / ll)), o = ((j + 25) * S + i + 25) * 4;
        if (!out[o + 3]) out[o + 1] = Math.max(out[o + 1], 255 * (1 - Math.hypot(x - t * dx, z - t * dz) / FOAM));
      }
  }
  // under a street there is no house: that tells how dark it is there
  const D = c.s.dark || NONE;
  for (let k = 0; k < D.length; k += 3) { const o = ((D[k + 1] + 25) * S + D[k] + 25) * 4; if (!out[o + 3]) out.fill(D[k + 2], o, o + 3); }
  return out;
}

/** A row of bays in stretches of eight: from, to, and the plan of the wall with what is in the shops of these, two bays to a number. */
function stretches(w) {
  const out = [];
  for (let k = 0; k < w.n; k += BAYS) out.push([k, Math.min(w.n, k + BAYS), w.rooms ? { ...w, ware: [0, 2, 4, 6].map((q) => (w.rooms[k + q] || 0) + 16 * (w.rooms[k + q + 1] || 0)) } : w]);
  return out;
}

function buildings(c, ox, oz) {
  fronts(c, ox, oz); // who keeps shop where
  const p = [], nr = [], uv = [], info = [], bal = [], tint = [], ware = [], idx = [], col = [], homes = [], NOTHING = [0, 0, 0, 0];
  let part = 255; // the part of town goes where nobody needs a colour's fourth number
  const tri = (x, y, z, nx, ny, nz, u, v, s, st, f, lv, a, t) => {
    p.push(x, y, z);
    nr.push(nx * 127, ny * 127, nz * 127, 0);
    uv.push(u, v);
    info.push(s, st, f, lv);
    bal.push(a.b0, a.b1, a.n, a.door + (a.homely ? HOMELY : 0));
    tint.push(t >> 16, (t >> 8) & 255, t & 255, part);
    ware.push(...(a.ware || NOTHING));
  };
  const zero = { flag: 0, n: 0, b0: 0, b1: 0, door: 0 }, blank = { flag: 0, n: 1, b0: 0, b1: 0, door: 0 };
  /** A flat roof or a terrace. */
  const floor = (rings, y, seed, style) => {
    const flat = [], holes = [];
    rings.forEach((r, ri) => {
      if (ri) holes.push(flat.length / 2);
      for (const q of r) flat.push(q[0], q[1]);
    });
    const t = earcut(flat, holes), k = p.length / 3;
    for (let i = 0; i < flat.length; i += 2) tri(flat[i], y, flat[i + 1], 0, 1, 0, flat[i], flat[i + 1], seed, style, 3, 1, zero, 0xffffff);
    for (let i = 0; i < t.length; i += 3) {
      const [a, m, e] = [t[i], t[i + 1], t[i + 2]];
      const cr = (flat[m * 2] - flat[a * 2]) * (flat[e * 2 + 1] - flat[a * 2 + 1]) - (flat[m * 2 + 1] - flat[a * 2 + 1]) * (flat[e * 2] - flat[a * 2]);
      cr > 0 ? idx.push(k + a, k + e, k + m) : idx.push(k + a, k + m, k + e);
    }
  };
  /** A ground floor behind columns: the wall of an arcade is the same wall with its shops, further in. */
  const hollow = (b, A, B, len, w, { kind, k0, k1, deep, high, room }, seed, lv) => {
    const r = [(A[0] - B[0]) / len, (A[1] - B[1]) / len], n = [-r[1], r[0]], bay = len / w.n, at = (u, o) => [B[0] + r[0] * u + n[0] * o, B[1] + r[1] * u + n[1] * o], s = b.style;
    const quad = (c, y, N, u0, u1, plan, flag, t) => {
      const k = p.length / 3;
      for (const [q, h, u] of [[c[0], y[0], u0], [c[1], y[1], u1], [c[2], y[2], u1], [c[3], y[3], u0]]) tri(q[0], h, q[1], ...N, u, (h - b.y) / b.gf, seed, s, flag, lv, plan, t);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    /** Upright, from u to v along the front, o out of it. */
    const strip = (u, v, o, y0, y1, plan = w, flag = plan.flag, t = b.tint) => quad([at(u, o), at(v, o), at(v, o), at(u, o)], [y0, y0, y1, y1], [n[0], 0, n[1]], u / bay, v / bay, plan, flag, t);
    const a = k0 * bay, z = k1 * bay, top = b.y + high, foot = b.y + 0.02, grey = 0xb3ada2, in3 = [n[0], 0, n[1]];
    /** The front beside the opening. Next to a room there are shops like everywhere, and what is in them goes along. */
    const side = (u, v) => { for (const [from, to, plan] of room ? stretches(w) : [[0, w.n, w]]) if (Math.min(v, to * bay) > Math.max(u, from * bay)) strip(Math.max(u, from * bay), Math.min(v, to * bay), 0, b.y0, b.y + b.gf, plan); };
    if (k0) side(0, a);
    if (k1 < w.n) side(z, len);
    strip(a, z, 0, top, b.y + b.gf, kind === 'stoa' ? w : blank), strip(a, z, 0, b.y0, foot, blank, 0, grey);
    if (kind === 'stoa') for (const [from, to, plan] of stretches(w)) strip(Math.max(a, from * bay), Math.min(z, to * bay), -deep, foot, top, plan);
    else if (room) strip(a, z, -deep, foot, top, blank, 0, room.wall);
    else {
      const d = Math.min(k1 - 1, Math.max(k0, w.door - 1));
      strip(a, d * bay, -deep, foot, top, blank), strip((d + 1) * bay, z, -deep, foot, top, blank);
      strip(d * bay, (d + 1) * bay, -deep, foot, top, { ...w, door: d + 1 });
    }
    // floor, ceiling and the two ends
    quad([at(a, 0), at(z, 0), at(z, -deep), at(a, -deep)], [foot, foot, foot, foot], [0, 1, 0], 0, 0, blank, 0, room ? room.floor : kind === 'stoa' ? 0xc9c3b6 : 0x8f8a80);
    quad([at(a, -deep), at(z, -deep), at(z, 0), at(a, 0)], [top, top, top, top], [0, -1, 0], 0, 0, blank, 0, 0xdedad0);
    quad([at(a, 0), at(a, -deep), at(a, -deep), at(a, 0)], [foot, foot, top, top], [r[0], 0, r[1]], 0, 1, blank, 0, room ? room.wall : b.tint), quad([at(z, -deep), at(z, 0), at(z, 0), at(z, -deep)], [foot, foot, top, top], [-r[0], 0, -r[1]], 0, 1, blank, 0, room ? room.wall : b.tint);
    if (room) return; // what stands in it: `furnish`
    const some = Math.max(1, Math.round((z - a) / (kind === 'stoa' ? 5.4 : 4.6))), hw = kind === 'stoa' ? 0.3 : 0.2;
    for (let k = 0; k <= some; k++) {
      const u = Math.min(z - hw, Math.max(a + hw, a + ((z - a) * k) / some));
      for (const o of kind === 'stoa' ? [-hw - 0.02] : [-hw - 0.02, -deep + 0.6]) {
        const c = [at(u - hw, o + hw), at(u + hw, o + hw), at(u + hw, o - hw), at(u - hw, o - hw)], N = [in3, [r[0], 0, r[1]], [-n[0], 0, -n[1]], [-r[0], 0, -r[1]]], t = kind === 'stoa' ? 0xd8d2c5 : b.tint;
        for (let e = 0; e < 4; e++) quad([c[e], c[(e + 1) % 4], c[(e + 1) % 4], c[e]], [foot, foot, top, top], N[e], 0, 0.2, blank, 0, t);
      }
    }
  };
  for (const b of [...eachBuilding(c), ...under(c, ox, oz)]) {
    layout(b, ox, oz);
    const seed = b.seed & 255, L = Math.min(b.levels, 250), left = forsaken(b), before = col.length;
    part = b.q || 255;
    const wall = (A, B, w, y0, y1, v0, v1, lv = L) => {
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = (B[1] - A[1]) / l, nz = -(B[0] - A[0]) / l, k = p.length / 3, s = b.style, f = w.flag, t = b.tint;
      tri(B[0], y0, B[1], nx, 0, nz, 0, v0, seed, s, f, lv, w, t);
      tri(A[0], y0, A[1], nx, 0, nz, w.n, v0, seed, s, f, lv, w, t);
      tri(A[0], y1, A[1], nx, 0, nz, w.n, v1, seed, s, f, lv, w, t);
      tri(B[0], y1, B[1], nx, 0, nz, 0, v1, seed, s, f, lv, w, t);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    /** A ground floor with shops: like any other wall, but what is in them goes along. */
    const shopping = (A, B, w, y0, y1, v0, v1) => {
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]), nx = (B[1] - A[1]) / l, nz = -(B[0] - A[0]) / l;
      for (const [from, to, plan] of stretches(w)) {
        const k = p.length / 3, [P, R] = [from, to].map((u) => (u === 0 ? B : u === w.n ? A : [B[0] + ((A[0] - B[0]) * u) / w.n, B[1] + ((A[1] - B[1]) * u) / w.n]));
        for (const [q, y, u, v] of [[P, y0, from, v0], [R, y0, to, v0], [R, y1, to, v1], [P, y1, from, v1]]) tri(q[0], y, q[1], nx, 0, nz, u, v, seed, b.style, w.flag, L, plan, b.tint);
        idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
    };
    GROUND.folk?.ready(b, c, (p) => toKerb(c, p), Q);
    if (b.arcade) { // one wall, and that only where the shops are
      const [A, B] = b.rings[0], w = wallPlan(b, 1, Math.hypot(B[0] - A[0], B[1] - A[1]));
      (w.rooms = b.rooms?.[0]), (w.rooms ? shopping : wall)(A, B, w, b.y0, b.y + b.gf, (b.y0 - b.y) / b.gf, 1);
      continue;
    }
    for (const [ri, ring] of b.rings.entries())
      for (let i = 0; i < ring.length; i++) {
        const A = ring[i], B = ring[(i + 1) % ring.length];
        const dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const w = wallPlan(b, A[2], len);
        w.rooms = b.rooms?.[i + ri * 50];
        if (b.folk) w.door = 4;
        else if (b.style === 1) w.door = left ? 1 : w.door && b.levels < 2 ? 2 : 0; // an old house has its door in the middle, if it has an upper floor. So this tells the shader to brick up the windows, or that there is a door without one
        if (b.style !== 6) {
          // the ground floor, and the rest up to the edge of the roof in one piece, unless the top floors stand back
          const whole = !b.up.length || (w.b0 === w.b1 && stays(b, i, A, B)), back = behind(b, ri, i, w, len, ox, oz);
          if (back) hollow(b, A, B, len, w, back, seed, L);
          else (w.rooms ? shopping : wall)(A, B, w, b.y0, b.y + b.gf, (b.y0 - b.y) / b.gf, 1);
          if (whole) wall(A, B, w, b.y + b.gf, b.top + b.parapet, 1, b.levels + b.parapet / (b.fh || 3.1));
          else wall(A, B, w, b.y + b.gf, b.eave, 1, b.floors);
        }
        if (ring === b.rings[0]) col.push(ox + A[0], oz + A[1], ox + B[0], oz + B[1], A[2] === 1 ? b.eave : b.top);
      }
    homes.push((col.length - before) / 5);
    // the floors that stand back, a terrace before each and a parapet round the last
    b.up.forEach((ring, k) => {
      const y = b.eave + k * b.fh, below = k ? b.up[k - 1] : b.rings[0], v = b.floors + k, low = b.railed ? 0.16 : b.parapet, more = k === b.up.length - 1 ? b.parapet : 0;
      for (let i = 0; i < ring.length; i++) {
        const A = ring[i], B = ring[(i + 1) % ring.length], len = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (len >= 0.05 && !ring.done?.has(i)) wall(A, B, wallPlan(b, A[2], len, true), y, y + b.fh + more, v, v + 1 + more / b.fh);
      }
      for (const [A, B] of open(below, ring)) wall(A, B, blank, y, y + low, v, v + low / 3.1);
      floor([below], y + 0.02, seed, b.style);
    });
    if (b.style === 6) continue; // modelled separately, see landmarks.js
    if (b.tiled) {
      const poly = (at, n, t, tint) => {
        // which way round it goes, by all of its corners: three of them may be in one line
        const k = p.length / 3, out = at.reduce((s, a, i) => { const e = at[(i + 1) % at.length]; return s + n[0] * (a[1] * e[2] - a[2] * e[1]) + n[1] * (a[2] * e[0] - a[0] * e[2]) + n[2] * (a[0] * e[1] - a[1] * e[0]); }, 0) > 0;
        at.forEach((q, i) => tri(...q, ...n, ...(t ? t[i] : [i & 1, i >> 1]), seed, t ? b.style : 6, t ? 4 : 0, 1, t ? zero : blank, tint));
        for (let i = 2; i < at.length; i++) out ? idx.push(k, k + i - 1, k + i) : idx.push(k, k + i, k + i - 1);
      };
      if (GROUND.folk.build(b, { poly, wall })) continue;
    }
    // roof
    const R = b.rings[0];
    let convex = b.rings.length === 1 && R.length <= 8;
    for (let i = 0; i < R.length && convex; i++) {
      const a = R[i], m = R[(i + 1) % R.length], e = R[(i + 2) % R.length];
      if ((m[0] - a[0]) * (e[1] - m[1]) - (m[1] - a[1]) * (e[0] - m[0]) < 0) convex = false;
    }
    const above = (ring, y0, y1, rows) => ring.forEach((A, i) => { // windows are drawn in every second row of a church's walls
      const B = ring[(i + 1) % ring.length], n = rows ? Math.max(1, 2 * Math.round(Math.hypot(B[0] - A[0], B[1] - A[1]) / 5) - 1) : 1;
      wall(A, B, rows ? { flag: 2, n, b0: 0, b1: 0, door: 0 } : blank, y0, y1, 2, 3, 3); // as on the third floor, however low the church is
    });
    const slope = (at, n, t, tiled) => {
      const k = p.length / 3, [a, m, e] = at, up = [(m[1] - a[1]) * (e[2] - a[2]) - (m[2] - a[2]) * (e[1] - a[1]), (m[2] - a[2]) * (e[0] - a[0]) - (m[0] - a[0]) * (e[2] - a[2]), (m[0] - a[0]) * (e[1] - a[1]) - (m[1] - a[1]) * (e[0] - a[0])], out = up[0] * n[0][0] + up[1] * n[0][1] + up[2] * n[0][2] > 0;
      at.forEach((q, i) => tri(...q, ...n[i], t[i][0], t[i][1], seed, b.style, tiled ? 4 : 0, 1, blank, tiled ? 0xffffff : b.tint));
      for (let i = 2; i < at.length; i++) out ? idx.push(k, k + i - 1, k + i) : idx.push(k, k + i, k + i - 1);
    };
    if (b.style === 4 && church(b, above, slope)) floor(b.rings, b.top + 0.02, seed, b.style);
    else if ((b.style === 1 || (b.style === 4 && b.area < 500)) && convex) {
      const cx = R.reduce((s, q) => s + q[0], 0) / R.length, cz = R.reduce((s, q) => s + q[1], 0) / R.length;
      const rise = Math.min(2.4, Math.sqrt(b.area) * 0.2), y = b.top + b.parapet;
      for (let i = 0; i < R.length; i++) {
        const A = R[i], B = R[(i + 1) % R.length];
        const ax = A[0] - cx, az = A[1] - cz, bx = B[0] - cx, bz = B[1] - cz;
        let nx = B[1] - A[1], nz = -(B[0] - A[0]);
        const l = Math.hypot(nx, nz) || 1;
        nx /= l;
        nz /= l;
        const dist = Math.abs(ax * nx + az * nz) + 0.3;
        const m = Math.hypot(rise, dist);
        const k = p.length / 3;
        const o = 0.35 / (dist || 1);
        tri(B[0] + bx * o, y - rise * o, B[1] + bz * o, (nx * rise) / m, dist / m, (nz * rise) / m, 0, 0, seed, b.style, 4, 1, zero, 0xffffff);
        tri(A[0] + ax * o, y - rise * o, A[1] + az * o, (nx * rise) / m, dist / m, (nz * rise) / m, l, 0, seed, b.style, 4, 1, zero, 0xffffff);
        tri(cx, y + rise, cz, (nx * rise) / m, dist / m, (nz * rise) / m, l / 2, dist, seed, b.style, 4, 1, zero, 0xffffff);
        idx.push(k, k + 1, k + 2);
      }
    } else {
      floor(b.up.length ? [b.up.at(-1)] : b.rings, b.top + 0.02, seed, b.style);
    }
  }
  part = 255;
  fences(c, ox, oz, tri, idx, p, col);
  for (const each of [draw, metro.draw, ...fromSites('draw')]) each((ox - X0) / CHUNK, (oz - Z0) / CHUNK, H, FINE, (a, b, d, e, n, tint) => {
    const v = p.length / 3;
    for (const [x, y, z] of [a, b, d, e]) tri(x - ox, y, z - oz, ...n, (x + z) / 3, 0.5, 40, 1, 0, 1, blank, tint);
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  });
  return {
    pos: Float32Array.from(p), nrm: Int8Array.from(nr), uv: Float32Array.from(uv), info: Uint8Array.from(info),
    bal: Uint8Array.from(bal), tint: Uint8Array.from(tint), ware: Uint8Array.from(ware), idx: Uint32Array.from(idx), col: Float32Array.from(col),
    homes: Uint16Array.from(homes), // how many of the walls in col each house has: they come first, house by house
  };
}

/** The walls of cemeteries, plastered, under a marble coping. Their gates are drawn with the other ironwork in detail(). */
function fences(c, ox, oz, tri, idx, p, col) {
  const at = [(ox - X0) / CHUNK, (oz - Z0) / CHUNK];
  for (const [ax, az, bx, bz] of [...yards.walls(...at), ...metro.walls(...at), ...fromSites('walls').flatMap((f) => f(...at))]) col.push(ax, az, bx, bz, Math.max(H(ax, az), H(bx, bz)) + 2);
  for (const b of eachBuilding(c)) if (b.own) for (const [a, z] of lowly.walls(b)) col.push(ox + a[0], oz + a[1], ox + z[0], oz + z[1], b.y + 1.5);
  const W = c.s.quay || NONE; // nobody drives into the sea
  for (let k = 0; k < W.length; k += 4) { const [ax, az, bx, bz] = [W[k], W[k + 1], W[k + 2], W[k + 3]].map((v) => v * Q); col.push(ox + ax, oz + az, ox + bx, oz + bz, Math.max(H(ox + ax, oz + az), H(ox + bx, oz + bz)) + 0.6); }
  const F = c.s.fences || NONE, none = { flag: 0, n: 1, b0: 0, b1: 0, door: 0 };
  for (let k = 0; k < F.length; k += 6) {
    const [ax, az, bx, bz] = [F[k], F[k + 1], F[k + 2], F[k + 3]].map((v) => v * Q), h = F[k + 4] / 10, l = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / l, dz = (bz - az) / l, ya = H(ox + ax, oz + az) + KERB, yb = H(ox + bx, oz + bz) + KERB;
    col.push(ox + ax, oz + az, ox + bx, oz + bz, Math.max(ya, yb) + h);
    if (F[k + 5]) continue;
    /** A strip along the wall between two edges, each so far out to the side (o) and up (y). */
    const strip = (o0, y0, o1, y1, n, style, tint) => {
      const v = p.length / 3, at = (x, z, y, o) => [x + dz * o, y, z - dx * o];
      for (const [x, z, y, o, w, u] of [[bx, bz, yb, o0, y0, 0], [ax, az, ya, o0, y0, l / 3], [ax, az, ya, o1, y1, l / 3], [bx, bz, yb, o1, y1, 0]]) tri(...at(x, z, y + w, o), dz * n[0], n[1], -dx * n[0], u, Math.max(0, w) / 4.1, 40, style, 0, 1, none, tint);
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    };
    strip(0.17, -0.7, 0.17, h - 0.14, [1, 0], 1, 0xe6d9c0), strip(-0.17, h - 0.14, -0.17, -0.7, [-1, 0], 1, 0xe6d9c0);
    strip(0.25, h - 0.14, 0.25, h, [1, 0], 1, 0xf2eee4), strip(0.25, h, -0.25, h, [0, 1], 1, 0xf2eee4), strip(-0.25, h, -0.25, h - 0.14, [-1, 0], 1, 0xf2eee4);
  }
}

function matrix(out, o, x, y, z, heading, s, n) {
  const c = Math.cos(heading), sn = Math.sin(heading);
  let fx = c, fy = 0, fz = sn, ux = 0, uy = 1, uz = 0;
  if (n) {
    [ux, uy, uz] = n;
    fy = -(c * ux + sn * uz) / uy;
    const l = Math.hypot(fx, fy, fz);
    (fx /= l), (fy /= l), (fz /= l);
  }
  const rx = fy * uz - fz * uy, ry = fz * ux - fx * uz, rz = fx * uy - fy * ux;
  out.set([fx * s, fy * s, fz * s, 0, ux * s, uy * s, uz * s, 0, rx * s, ry * s, rz * s, 0, x, y, z, 1], o);
}

function base(c, i, j) {
  const ox = X0 + i * CHUNK, oz = Z0 + j * CHUNK;
  if (FINE) planted(c); // before the trees are counted
  const T = c.s.trees || NONE;
  // the map has more mulberries than Athens: in two of three corners of the town they are bitter oranges, which take up less room. Elsewhere other trees take their place (`trees` in ground.js)
  const { orange, privet } = GROUND.trees || { orange: 0.66, privet: 0 };
  for (let k = 0; k < T.length; k += 4) if (T[k + 2] === 1) { const r = rnd(Math.floor((ox + T[k] * Q) / 70), Math.floor((oz + T[k + 1] * Q) / 70), 9); if (r < orange + privet) T[k + 2] = r < orange ? 0 : 8; }
  const byKind = Array.from({ length: 9 }, () => []);
  const solid = [];
  for (let k = 0; k < T.length; k += 4) {
    const x = T[k] * Q, z = T[k + 1] * Q;
    byKind[T[k + 2]].push([x, H(ox + x, oz + z) + KERB - 0.05, z, T[k + 3] / 100, k]);
    if (T[k + 2] < 6 || T[k + 2] === 8) solid.push(ox + x, oz + z, 0.22); // a bush gives way
  }
  for (const { x, z } of polesIn(ox, oz)) solid.push(x, z, 0.12);
  const trees = byKind.map((list) => {
    const m = new Float32Array(list.length * 16);
    list.forEach(([x, y, z, s, k], n) => matrix(m, n * 16, x, y, z, rnd(k, i, j) * 6.28, s));
    return m;
  });
  const B = c.s.tombs || NONE, sorts = [[], [], [], []];
  for (let k = 0; k < B.length; k += 4) sorts[Math.floor(B[k + 3] / 1000)].push(k);
  const tombs = sorts.map((list) => {
    const m = new Float32Array(list.length * 16);
    list.forEach((k, n) => { const x = B[k] * Q, z = B[k + 1] * Q; matrix(m, n * 16, x, H(ox + x, oz + z) + KERB, z, B[k + 2] / 1000, (B[k + 3] % 1000) / 100); });
    return m;
  });
  const decks = spans(c, ox, oz);
  return { surf: surfaces(c, ox, oz, decks?.road), decks: decks && { ...decks, road: null }, bars: bars(i, j, H), tombs, marks: markings(c, ox, oz), bld: buildings(c, ox, oz), trees, solid: Float32Array.from(solid), rast: NEW ? raster(c, ox, oz) : null, afar: afar(c, ox, oz) };
}

/** Whether the front of a house is one of those with a hedge, where there is room for it. Weak machines have only every second one. */
const hedged = (b) => rnd(b.seed, 98) >= 0.25 && (FINE || b.seed % 2 === 0);
/** What grows round the flats of quiet streets (gardens.js). On good machines it joins the trees of the map; weak ones get the bushes alone, as flat as the pots by the doors, see `detail`. */
function planted(c) {
  if (c.garden) return c.garden;
  const T = c.s.trees || NONE, taken = [c.s.stuff, c.s.lamps, T].flatMap((s) => Array.from({ length: (s?.length || 0) / 4 }, (_, k) => [s[k * 4] * Q, s[k * 4 + 1] * Q]));
  const paved = (x, z) => ['walk', 'ped', 'asphalt'].some((kind) => {
    const P = c.s[kind + 'P'], I = c.s[kind + 'I'] || NONE, u = x / Q, v = z / Q;
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k] * 2, b = I[k + 1] * 2, d = I[k + 2] * 2, A = P[a] - u, B = P[b] - u, D = P[d] - u; // most of them lie to one side
      if ((A > 0 && B > 0 && D > 0) || (A < 0 && B < 0 && D < 0)) continue;
      if (pointInRing(u, v, [a, b, d].map((e) => [P[e], P[e + 1]]))) return true;
    }
  });
  const courts = eachBuilding(c).filter((b) => b.own?.back > 0).map((b) => { const [[a, z], [A], [, B]] = lowly.walls(b); return [A, a, z, B]; }); // they have pots of their own
  const door = (b, len) => { const w = wallPlan(b, 1, len); return w.door ? ((w.door - 0.5) * len) / w.n : -9; };
  const all = gardens(eachBuilding(c), { hedged, door, toKerb: (x, z, most) => toKerb(c, [x, 0, z], most), taken, paved: (x, z) => courts.some((r) => pointInRing(x, z, r)) || paved(x, z) });
  if (FINE && all.length) c.s.trees = Int16Array.from([...T, ...asTrees(all)]);
  return (c.garden = FINE ? [] : all.filter(([, , kind]) => kind >= 6));
}

// ------------------------------------------------------------------ detail (only near the player)
const L = { plain: 0, bars: 1, ornate: 2, stripes: 3, canvas: 4, solar: 5, ac: 6, plant: 7, glass: 8, press: 9, fridge: 10, cabinet: 11, poster: 12, slats: 13, globe: 14 };
const PANES = [0xffffff, 0xba967f, 0xb4c0cc, 0xcad9c6]; // the glass before a balcony: milky, smoked, blue or green. In the colour of an iron rail it is black wherever it does not mirror the sky
let SQUARES = 1; // along each side of a block, see level.js
let room = null;
/** Collects boxes and quads. Written out, into arrays that are kept from block to block: much of the time a block takes goes by in here. */
class Props {
  constructor() {
    this.k = 0; // quads so far
    this.doors = []; // [x, y, z, which way it looks in x and z, 1 for an old house]: only those that somebody asks for
    this.seats = []; // [x, z, which way the wall looks in x and z]: beside the doors of low houses on a quiet pavement, for street/granny.js
    room ??= this.grow(24000);
  }
  grow(n) {
    const old = room, to = { n, p: new Float32Array(n * 12), nr: new Int8Array(n * 16), uv: new Float32Array(n * 8), l: new Uint8Array(n * 4), c: new Uint8Array(n * 16) };
    if (old) for (const a of ['p', 'nr', 'uv', 'l', 'c']) to[a].set(old[a]);
    return to;
  }
  face(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, layer, col, u, v) {
    if (this.k === room.n) room = this.grow(room.n * 2);
    const { p, nr, uv, l, c } = room, k = this.k++, r = col >> 16, g = (col >> 8) & 255, b = col & 255;
    let q = k * 12;
    (p[q] = ax), (p[q + 1] = ay), (p[q + 2] = az), (p[q + 3] = bx), (p[q + 4] = by), (p[q + 5] = bz);
    (p[q + 6] = cx), (p[q + 7] = cy), (p[q + 8] = cz), (p[q + 9] = dx), (p[q + 10] = dy), (p[q + 11] = dz);
    q = k * 8;
    (uv[q] = uv[q + 1] = uv[q + 3] = uv[q + 6] = 0), (uv[q + 2] = uv[q + 4] = u), (uv[q + 5] = uv[q + 7] = v);
    for (let e = k * 4; e < k * 4 + 4; e++) l[e] = layer;
    for (q = k * 16; q < k * 16 + 16; q += 4) (nr[q] = nx * 127), (nr[q + 1] = ny * 127), (nr[q + 2] = nz * 127), (nr[q + 3] = 0), (c[q] = r), (c[q + 1] = g), (c[q + 2] = b), (c[q + 3] = 255);
  }
  /** Quad a-b-c-d counter-clockwise from the front. */
  quad(a, b, c, d, n, layer, col, u = 1, v = 1) {
    this.face(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2], n[0], n[1], n[2], layer, col, u, v);
    return this;
  }
  /** The quad just made shows only this part of its picture. */
  part(u, v, w, h) {
    const q = (this.k - 1) * 8, t = room.uv, e = 0.004;
    (t[q] = t[q + 6] = u + e), (t[q + 1] = t[q + 3] = v + e), (t[q + 2] = t[q + 4] = u + w - e), (t[q + 5] = t[q + 7] = v + h - e);
  }
  /** The lamp just made is there while more homes than this share are awake. ceiling: it is the slab round the lamp, lit less and less towards its edge. */
  glow(share, ceiling = false) {
    if (ceiling) this.part(-1, -1, 2, 2);
    for (let q = this.k * 16 - 13; q < this.k * 16; q += 4) room.c[q] = Math.round(share * 120) * 2 + ceiling;
  }
  /** Box: centre base point o, half extents along r (right) and n (front), height h. */
  box(o, r, n, hr, hn, h, layer, col, front = layer, frontCol = col, back = true) {
    const rx = r[0] * hr, rz = r[1] * hr, fx = n[0] * hn, fz = n[1] * hn, y = o[1], t = y + h;
    // the corners: 1 front left, 2 front right, 3 back right, 4 back left
    const x1 = o[0] - rx + fx, z1 = o[2] - rz + fz, x2 = o[0] + rx + fx, z2 = o[2] + rz + fz, x3 = o[0] + rx - fx, z3 = o[2] + rz - fz, x4 = o[0] - rx - fx, z4 = o[2] - rz - fz;
    this.face(x1, y, z1, x2, y, z2, x2, t, z2, x1, t, z1, n[0], 0, n[1], front, frontCol, 1, 1);
    if (back) this.face(x3, y, z3, x4, y, z4, x4, t, z4, x3, t, z3, -n[0], 0, -n[1], layer, col, 1, 1);
    this.face(x2, y, z2, x3, y, z3, x3, t, z3, x2, t, z2, r[0], 0, r[1], layer, col, 1, 1);
    this.face(x4, y, z4, x1, y, z1, x1, t, z1, x4, t, z4, -r[0], 0, -r[1], layer, col, 1, 1);
    this.face(x1, t, z1, x2, t, z2, x3, t, z3, x4, t, z4, 0, 1, 0, layer, col, 1, 1);
  }
  /** A pipe, a leg, a pole from p up to q: its front and its sides are all that is ever seen. */
  thin(p, q, half, n, r, col, layer = L.plain) {
    const rx = r[0] * half, rz = r[2] * half, fx = n[0] * half, fz = n[2] * half;
    this.face(p[0] - rx + fx, p[1], p[2] - rz + fz, p[0] + rx + fx, p[1], p[2] + rz + fz, q[0] + rx + fx, q[1], q[2] + rz + fz, q[0] - rx + fx, q[1], q[2] - rz + fz, n[0], 0, n[2], layer, col, 1, 1);
    for (const s of [-1, 1]) this.face(p[0] + rx * s + fx, p[1], p[2] + rz * s + fz, p[0] + rx * s - fx, p[1], p[2] + rz * s - fz, q[0] + rx * s - fx, q[1], q[2] + rz * s - fz, q[0] + rx * s + fx, q[1], q[2] + rz * s + fz, r[0] * s, 0, r[2] * s, layer, col, 1, 1);
  }
  /** Sorted into squares, so that a shadow or a mirror which reaches a few of them does not draw the whole block.
      cells: for each, where it starts in idx, how much of that is its own, and the ball round it. */
  mesh() {
    const { k } = this, { p, nr, uv, l, c } = room, idx = new Uint32Array(k * 6), at = new Uint8Array(k), first = new Uint32Array(SQUARES * SQUARES + 1), cells = [];
    const square = (v) => Math.min(SQUARES - 1, Math.max(0, Math.floor((v / CHUNK) * SQUARES)));
    for (let q = 0; q < k; q++) first[(at[q] = square(p[q * 12]) * SQUARES + square(p[q * 12 + 2])) + 1]++;
    const box = Array.from({ length: SQUARES * SQUARES }, () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
    for (let s = 0; s < box.length; s++) first[s + 1] += first[s];
    const next = first.slice();
    for (let q = 0; q < k; q++) {
      const b = box[at[q]], v = q * 4;
      let e = next[at[q]]++ * 6;
      (idx[e++] = v), (idx[e++] = v + 1), (idx[e++] = v + 2), (idx[e++] = v), (idx[e++] = v + 2), (idx[e] = v + 3);
      for (let i = v * 3; i < v * 3 + 12; i++) (b[i % 3] = Math.min(b[i % 3], p[i])), (b[3 + (i % 3)] = Math.max(b[3 + (i % 3)], p[i]));
    }
    box.forEach(([x, y, z, X, Y, Z], s) => {
      const n = first[s + 1] - first[s];
      if (n) cells.push([first[s] * 6, n * 6, (x + X) / 2, (y + Y) / 2, (z + Z) / 2, Math.hypot(X - x, Y - y, Z - z) / 2]);
    });
    return { pos: p.slice(0, k * 12), nrm: nr.slice(0, k * 16), uv: uv.slice(0, k * 8), lay: l.slice(0, k * 4), col: c.slice(0, k * 16), idx, cells };
  }
}

const AWN = [0x2f6b4a, 0xc9782f, 0xd8cbb0, 0x2f5c86, 0x8f3b34, 0xb9b39f, 0xd9b25c];

function facadeProps(P, b, ox, oz, c) {
  GROUND.folk?.ready(b, c, (p) => toKerb(c, p), Q);
  const wall = b.tint;
  const slab = 0xd9d5cb;
  const railKind = rnd(b.seed, 60);
  const railCol = railKind < 0.35 ? (rnd(b.seed, 66) < 0.4 ? 0xe9e5db : wall) : (railKind < 0.82 ? [0x3a3d40, 0x5d4630, 0xd6d6d2, 0x3f5a4c] : PANES)[Math.floor(rnd(b.seed, 61) * 4)];
  const railLayer = railKind < 0.35 ? L.plain : railKind < 0.82 ? L.bars : L.glass;
  const cloths = b.theirs.cloth || CLOTH[b.q] || AWN, over = b.theirs.awnings || AWNINGS[b.q], awnCol = cloths[Math.floor(rnd(b.seed, 62) * cloths.length)];
  const awnings = b.style === 0 && rnd(b.seed, 63) < 0.72, empty = forsaken(b), hidden = FINE && works(b), low = railLayer === L.plain && rnd(b.seed, 65) < 0.45 ? 0.68 : 1.02; // a low wall has a rail on top
  const awnLayer = b.q !== KOLONAKI && b.q !== RIVIERA && rnd(b.seed, 64) < 0.5 ? L.stripes : L.canvas;
  for (const ring of b.rings)
    for (let i = 0; i < ring.length; i++) {
      const A = ring[i], B = ring[(i + 1) % ring.length];
      const dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz);
      const w = wallPlan(b, A[2], len);
      if (!w.flag) continue;
      const nx = dz / len, nz = -dx / len, rx = -dx / len, rz = -dz / len;
      const N3 = [nx, 0, nz], R3 = [rx, 0, rz], LL = [-rx, 0, -rz], UP = [0, 1, 0], DN = [0, -1, 0];
      const at = (u, o, y) => [B[0] + rx * u + nx * o, y, B[1] + rz * u + nz * o];
      const bay = len / w.n, back = behind(b, b.rings.indexOf(ring), i, w, len, ox, oz);
      const last = b.style === 1 ? Math.min(2, b.levels) : b.floors;
      // cornices, string courses and roof edges throw the long shadows that make a facade
      const ledge = (y, out, h, col) => {
        P.quad(at(-out * 0.7, 0, y), at(len + out * 0.7, 0, y), at(len + out * 0.7, out, y), at(-out * 0.7, out, y), DN, L.plain, 0xb9b2a4);
        P.quad(at(-out * 0.7, out, y), at(len + out * 0.7, out, y), at(len + out * 0.7, out, y + h), at(-out * 0.7, out, y + h), N3, L.plain, col);
        P.quad(at(-out * 0.7, out, y + h), at(len + out * 0.7, out, y + h), at(len + out * 0.7, 0, y + h), at(-out * 0.7, 0, y + h), UP, L.plain, col);
      };
      if (w.flag === 1 && len > 2.4) {
        if (b.style === 7) {
          ledge(b.top - 0.25, 0.62, 0.32, wall), ledge(b.top - 0.6, 0.36, 0.35, wall), ledge(b.top + b.parapet - 0.12, 0.12, 0.16, wall);
          ledge(b.y + b.gf - 0.2, 0.3, 0.26, wall);
          if (b.levels > 4) ledge(b.y + b.gf + (b.levels - 2) * b.fh - 0.12, 0.24, 0.2, wall);
        } else if (b.style === 1 && !b.folk) {
          ledge(b.top - 0.1, 0.42, 0.24, 0xf1eadb), ledge(b.top - 0.32, 0.22, 0.22, 0xf1eadb);
          // palmettes along the eaves; on the houses nobody looks after, bushes
          if (!empty && !b.own && rnd(b.seed, 67) < 0.6) P.quad(at(0, 0.34, b.top + 0.14), at(len, 0.34, b.top + 0.14), at(len, 0.34, b.top + 0.56), at(0, 0.34, b.top + 0.56), N3, PICTURES.crest, 0xe9d9bd, Math.max(1, Math.round(len / 1.7)), 1);
          if (empty) for (let u = 0.8 + 2 * rnd(b.seed, i, 68); u < len - 0.6; u += 1.6 + 3 * rnd(b.seed + i, u * 9, 69)) { const s = 0.4 + 0.7 * rnd(b.seed, u * 7, 70); P.quad(at(u - s, 0.2, b.top - 0.2), at(u + s, 0.2, b.top - 0.2), at(u + s, 0.45, b.top - 0.2 + s * 1.8), at(u - s, 0.45, b.top - 0.2 + s * 1.8), N3, L.plant, 0xd0d6b0); }
        }
        else if (b.style === 0 && b.levels > 1) ledge(b.eave + (b.up.length && b.railed ? 0.16 : b.parapet) - 0.1, 0.09, 0.12, 0xe3ddd0);
      }
      // the grand hotels: iron balconies on the first and top floors, white canvas over the windows
      if (b.style === 7 && w.flag === 1 && b.levels > 2)
        for (const f of [1, b.levels - 1])
          for (let k = 0; k < w.n; k++) {
            const y = b.y + b.gf + (f - 1) * b.fh + 0.12, u0 = k * bay + 0.35, u1 = (k + 1) * bay - 0.35, D = 0.75;
            P.quad(at(u0, 0, y), at(u1, 0, y), at(u1, D, y), at(u0, D, y), DN, L.plain, 0xb9b2a4);
            P.quad(at(u0, D, y + 0.14), at(u1, D, y + 0.14), at(u1, 0, y + 0.14), at(u0, 0, y + 0.14), UP, L.plain, 0xc9c0ae);
            P.quad(at(u0, D, y), at(u1, D, y), at(u1, D, y + 0.14), at(u0, D, y + 0.14), N3, L.plain, wall);
            P.quad(at(u0, D - 0.04, y + 0.14), at(u1, D - 0.04, y + 0.14), at(u1, D - 0.04, y + 1.1), at(u0, D - 0.04, y + 1.1), N3, L.ornate, 0x25282a, (u1 - u0) / 2, 1);
            P.quad(at(u1, D, y + 0.14), at(u1, 0, y + 0.14), at(u1, 0, y + 1.1), at(u1, D, y + 1.1), R3, L.ornate, 0x25282a, 0.35, 1);
            P.quad(at(u0, 0, y + 0.14), at(u0, D, y + 0.14), at(u0, D, y + 1.1), at(u0, 0, y + 1.1), LL, L.ornate, 0x25282a, 0.35, 1);
            if (b.seed % 3) {
              const yt = y + b.fh - 0.45, a0 = u0 + 0.35, a1 = u1 - 0.35, s = Math.hypot(0.8, 0.7), an = [(nx * 0.7) / s, 0.8 / s, (nz * 0.7) / s];
              P.quad(at(a0, 0.8, yt - 0.7), at(a1, 0.8, yt - 0.7), at(a1, 0.02, yt), at(a0, 0.02, yt), an, L.canvas, 0xf1ece0, 1, 1);
              P.quad(at(a0, 0.8, yt - 0.9), at(a1, 0.8, yt - 0.9), at(a1, 0.8, yt - 0.7), at(a0, 0.8, yt - 0.7), N3, L.canvas, 0xf1ece0, 1, 0.2);
            }
          }
      if (hidden && w.flag === 1 && len > 4) {
        const foot = Math.min(H(ox + B[0], oz + B[1]), H(ox + A[0], oz + A[1])) + KERB;
        scaffold(P, at, len, foot, b.eave + 0.6, N3, R3, [0xffffff, 0xd8dce8, 0xffeed8][b.seed % 3], (u) => toKerb(c, at(u, 0, 0)));
      }
      if (b.folk && !hidden && ring === b.rings[0]) GROUND.folk.timber(P, b, { i, len, flag: w.flag, at, R: [rx, rz], F: [nx, nz], N3, R3, LL, UP, DN, fine: FINE, ground: (u, o) => { const g = at(u, o, 0); return H(ox + g[0], oz + g[2]) + KERB; } });
      if (w.b1 > w.b0) {
        const u0 = w.b0 * bay + 0.12, u1 = w.b1 * bay - 0.12, D = b.style === 1 ? 0.85 : w.flag === 1 ? 1.25 : 1.0, homes = b.style === 1 ? [[w.b0, w.b1]] : flats(b, i, w);
        const S = { b, i, bay, at, N3, R3, D, awnings, awnLayer, awnCol, fine: FINE, u0, u1, last: w.b1 };
        const rl = b.style === 1 ? L.ornate : railLayer, rc = b.style === 1 ? 0x2e3133 : railCol, rh = rl === L.plain ? low : 1.02, reps = (u1 - u0) / 2;
        for (let f = 1; f < last; f++) {
          const y = b.y + b.gf + (f - 1) * b.fh;
          P.quad(at(u0, 0, y), at(u1, 0, y), at(u1, D, y), at(u0, D, y), DN, L.plain, 0xb9b5ab);
          P.quad(at(u0, D, y + 0.17), at(u1, D, y + 0.17), at(u1, 0, y + 0.17), at(u0, 0, y + 0.17), UP, L.plain, 0xb7ab98);
          P.quad(at(u0, D, y), at(u1, D, y), at(u1, D, y + 0.17), at(u0, D, y + 0.17), N3, L.plain, slab);
          P.quad(at(u1, D, y), at(u1, 0, y), at(u1, 0, y + 0.17), at(u1, D, y + 0.17), R3, L.plain, slab);
          P.quad(at(u0, 0, y), at(u0, D, y), at(u0, D, y + 0.17), at(u0, 0, y + 0.17), LL, L.plain, slab);
          const e = D - 0.05, yr = y + 0.17;
          P.quad(at(u0, e, yr), at(u1, e, yr), at(u1, e, yr + rh), at(u0, e, yr + rh), N3, rl, rc, reps, 1);
          P.quad(at(u1, e, yr), at(u1, 0, yr), at(u1, 0, yr + rh), at(u1, e, yr + rh), R3, rl, rc, 0.6, 1);
          P.quad(at(u0, 0, yr), at(u0, e, yr), at(u0, e, yr + rh), at(u0, 0, yr + rh), LL, rl, rc, 0.6, 1);
          if (rh < 1) P.quad(at(u0, e, yr + 0.94), at(u1, e, yr + 0.94), at(u1, e, yr + 1), at(u0, e, yr + 1), N3, L.plain, 0x4a4d50);
          if (b.style === 1 && FINE) for (const u of [u0 + 0.25, u1 - 0.25]) P.quad(at(u, 0, y - 0.55), at(u, D * 0.8, y - 0.06), at(u, D * 0.8, y), at(u, 0, y), R3, L.plain, 0xf1eadb); // marble brackets
          if (!empty && !hidden) lived(P, S, f, y, homes);
        }
      }
      // air conditioners
      if (b.style === 0 || b.style === 2)
        for (let f = 1; f < b.floors; f++)
          for (let k = 0; k < w.n; k++) {
            if (rnd(b.seed + k * 13, i, f + 40) > 0.13) continue;
            const y = b.y + b.gf + (f - 1) * b.fh + 2.2;
            P.box(at((k + 0.04) * bay + 0.35, 0.2, y), [rx, rz], [nx, nz], 0.4, 0.16, 0.56, L.plain, 0xdedcd4, L.ac, 0xffffff, false);
          }
      if (b.own?.i === i) lowly.court(P, b, len, at, { R: [rx, rz], F: [nx, nz], N3, R3, UP }, (u, o) => { const g = at(u, o, 0); return H(ox + g[0], oz + g[2]) + KERB; }, FINE);
      if (b.homely && b.style === 0 && !hidden) back ? lit(P, back, b, bay, at, N3) : b.own || hedge(P, b, w, i, len, at, { R: [rx, rz], F: [nx, nz], N3, R3, LL, UP }, c, ox, oz);
      if (NEW && w.flag === 1 && len > 2.4 && (b.levels > 1 || b.low) && b.style !== 7 && !back) doorway(P, b, w, i, len, at, { rx, rz, nx, nz, N3 }, ox, oz);
      // where the front door is, for the lamps round Φυλής (street/late.js); an old house has it in the middle, see pickLayer in materials.js
      const door = b.style === 1 ? (w.n >> 1) + 1 : w.door;
      if (door && w.flag === 1 && len > 2.4 && b.levels > 1 && b.style < 2 && !b.kept && !empty && !hidden && !back) {
        const [x, , z] = at((door - 0.5) * bay, 0, 0);
        if (aside(ox + x, oz + z) !== null) P.doors.push(ox + x, b.y, oz + z, nx, nz, b.style);
      }
      if (door && b.own?.i === i && !b.own.back && A[3] < 2 && !b.kept && !empty && !hidden && !back) {
        const u = (door - 0.5) * bay, side = [1.1, -1.1].find((v) => u + v > 0.4 && u + v < len - 0.4);
        if (side) { const [x, , z] = at(u + side, 0.42, 0); P.seats.push(ox + x, oz + z, nx, nz); }
      }
      if (NEW && b.q && !empty && !hidden && b.style < 4 && w.flag === 1 && len > 2.4 && !back) {
        const ground = (u, o) => { const g = at(u, o, 0); return H(ox + g[0], oz + g[2]) + KERB; };
        local(P, b, { i, len, w, bay, at, R: [rx, rz], F: [nx, nz], N3, R3, bays: Array.from({ length: w.n }, (_, k) => bayOf(b, w, k, NEW)), ground, fine: FINE });
      }
      // shop awnings
      const old = OLD.in.includes(b.q) && b.style === 1 && !empty;
      if (w.flag === 1 && !b.homely && (b.style !== 1 || old) && b.style !== 4 && b.style !== 7 && b.levels > 1)
        for (let k = 0; k < w.n; k++) {
          if (back && k >= back.k0 && k < back.k1) continue;
          const g = at((k + 0.5) * bay, 0.7, 0), q = over ? (rnd(b.seed + k * 5, i, 70) * 0.24) / over[0] : rnd(b.seed + k * 5, i, 70); // below a quarter there is one
          const wall = i + b.rings.indexOf(ring) * 50;
          if (b.shows?.has(wall * 50 + k) || H(ox + g[0], oz + g[2]) + KERB > b.y + 0.4) continue; // up the hill it would hang at our knees, and no table stands straight
          const menu = b.menus?.has(wall * 50 + k); // a board with the dishes stands there already: the table moves over, if there is room
          if (NEW && k + 1 !== w.door && SEATS.includes(b.rooms?.[wall]?.[k]) && !b.spits?.has(wall * 50 + k) && !(menu && bay < 2.6) && rnd(b.seed + k * 5, i, 72) < (b.q === PASALIMANI || b.q === KOUKAKI ? 0.8 : 0.5))
            cafe(P, at, [rx, rz], [nx, nz], Math.max((k + 0.5) * bay, menu ? k * bay + 1.8 : 0), (u, o) => { const g = at(u, o, 0); return H(ox + g[0], oz + g[2]) + KERB; }, rnd(b.seed, i, 73));
          if (q > 0.24 || (over && !/[wtb]/.test(bayOf(b, w, k, NEW)))) continue;
          const col = over ? over[1][Math.floor(rnd(b.seed, 71) * over[1].length)] : AWN[Math.floor(q * 4.1 * AWN.length) % AWN.length];
          const u0 = k * bay + 0.05, u1 = (k + 1) * bay - 0.05, yt = b.y + 3.05, out = 1.35, drop = 0.6;
          const s = Math.hypot(out, drop);
          P.quad(at(u0, out, yt - drop), at(u1, out, yt - drop), at(u1, 0.02, yt), at(u0, 0.02, yt), [(nx * drop) / s, out / s, (nz * drop) / s], (over ? over[2] && b.seed % 2 : q < 0.12) ? L.stripes : L.canvas, col, 1.4, 1);
          P.quad(at(u0, out, yt - drop - 0.22), at(u1, out, yt - drop - 0.22), at(u1, out, yt - drop), at(u0, out, yt - drop), N3, L.canvas, col, 1.4, 0.2);
        }
    }
  retire(P, b, { railLayer, railCol, awnLayer, awnCol });
  if (b.tiled) GROUND.folk.above(P, b, FINE);
  if (NEW && waits(b, ox + b.rings[0][0][0], central(ox + b.rings[0][0][0], oz + b.rings[0][0][1]))) waiting(P, b, FINE);
  // rooftop: stair house, solar water heaters, aerials
  if (b.style === 0 && b.area > 75 && b.levels > 1) {
    const R = b.up.at(-1) || b.rings[0];
    let k = 0, best = 0;
    R.forEach((q, i) => {
      const m = R[(i + 1) % R.length], l = Math.hypot(m[0] - q[0], m[1] - q[1]);
      if (l > best) (best = l), (k = i);
    });
    const A = R[k], B = R[(k + 1) % R.length];
    const r = [(B[0] - A[0]) / best, (B[1] - A[1]) / best], n = [r[1], -r[0]];
    const c = [(A[0] + B[0]) / 2 - n[0] * 4.2, (A[1] + B[1]) / 2 - n[1] * 4.2];
    if (b.up.length && ![-1.8, 1.8].every((u) => [-1.5, 1.5].every((v) => within([c[0] + r[0] * u + n[0] * v, c[1] + r[1] * u + n[1] * v], R)))) return; // no room up there any more
    const f = [-r[1], r[0]]; // front axis that pairs with r
    P.box([c[0], b.top, c[1]], r, f, 1.7, 1.4, 2.5, L.plain, wall);
    const count = Math.min(4, 1 + Math.floor(b.area / 110));
    for (let q = 0; q < count; q++) {
      const o = 2.9 + q * 1.9;
      const x = c[0] + r[0] * (q % 2 ? -o : o) * 0.8, z = c[1] + r[1] * (q % 2 ? -o : o) * 0.8;
      const y = b.top + 0.1;
      if (b.up.length && ![[-0.9, 0.7], [0.9, 0.7], [0.9, -0.9], [-0.9, -0.9]].every(([u, v]) => within([x + u, z + v], R))) continue;
      // panels face south
      P.quad([x - 0.85, y, z + 0.7], [x + 0.85, y, z + 0.7], [x + 0.85, y + 1.15, z - 0.5], [x - 0.85, y + 1.15, z - 0.5], [0, 0.7, 0.7], L.solar, 0xffffff);
      P.box([x, y + 1.1, z - 0.62], [1, 0], [0, 1], 0.72, 0.24, 0.46, L.plain, 0xe9e9e6);
    }
    rooftop(P, b, c, r, n, R);
  }
}

/** Lamps under the ceiling of an open ground floor, on all night. */
function lit(P, back, b, bay, at, N3) {
  for (const q of [0.25, 0.75]) {
    const w = ((back.k1 - back.k0) * bay) / 4, u = back.k0 * bay + 4 * w * q, y = b.y + back.high - 0.02;
    P.quad(at(u - 0.5, -2.2, y - 0.08), at(u + 0.5, -2.2, y - 0.08), at(u + 0.5, -2.2, y), at(u - 0.5, -2.2, y), N3, L.globe, 0xffffff).glow(0);
    P.quad(at(u - w, -back.deep, y), at(u + w, -back.deep, y), at(u + w, 0, y), at(u - w, 0, y), [0, -1, 0], L.globe, 0xd9d5cb).glow(0, true);
  }
}

const BUSH = 0.55; // how far out a hedge has to reach at least
/** Before flats on the ground floor: a low wall with a railing on it and a hedge behind, on either side of the front door, where the pavement is wide enough to spare it. */
function hedge(P, b, w, i, len, at, { R, F, N3, R3, LL, UP }, c, ox, oz) {
  if (w.flag !== 1 || len < 4 || !hedged(b)) return;
  const GREEN = layer(HEDGE, FINE); // the picture of a clipped hedge
  const room = Math.min(...[0.1, 0.5, 0.9].map((q) => toKerb(c, at(len * q, 0, 0)))), D = Math.min(1.15, room - (room > 2.3 ? 1.75 : 1.4)), bay = len / w.n; // whoever walks by keeps the rest
  if (D < BUSH) return;
  const iron = [0x2b2f31, 0x27402f, 0xd9d6cc][b.seed % 3], things = [c.s.stuff, c.s.lamps, c.s.trees].map((s) => s || NONE), ground = (u) => { const g = at(u, D, 0); return H(ox + g[0], oz + g[2]) + KERB - 0.02; }, [X, , Z] = at(0, 0, 0);
  const stands = (u0, u1) => things.some((s) => { for (let k = 0; k < s.length; k += 4) { const x = s[k] * Q - X, z = s[k + 1] * Q - Z, u = x * R[0] + z * R[1], o = x * F[0] + z * F[1]; if (u > u0 - 0.4 && u < u1 + 0.4 && o > -0.3 && o < D + 0.35) return true; } return false; });
  for (const [k0, k1] of w.door ? [[0, w.door - 1], [w.door, w.n]] : [[0, w.n]]) {
    const u0 = k0 * bay + 0.1, u1 = k1 * bay - 0.1, m = (u0 + u1) / 2, h = (u1 - u0) / 2;
    if (h < 1 || stands(u0, u1)) continue;
    const [y0, y1] = [ground(u0), ground(u1)], y = Math.min(y0, y1), t = y + 0.42 + Math.abs(y0 - y1), T = t + 0.35 + 0.5 * rnd(b.seed, k0 + i, 99), d = D - 0.2;
    if (t - y > 1.3) continue; // too steep a street
    P.box(at(m, D - 0.06, y), R, F, h, 0.07, t - y, L.plain, b.tint, L.plain, b.tint, false);
    P.quad(at(u0, D - 0.05, t), at(u1, D - 0.05, t), at(u1, D - 0.05, t + 0.55), at(u0, D - 0.05, t + 0.55), N3, L.bars, iron, h, 1);
    P.quad(at(u0, d, t - 0.1), at(u1, d, t - 0.1), at(u1, d, T), at(u0, d, T), N3, GREEN, 0xffffff, h / 0.75, 1);
    P.quad(at(u0, d, T), at(u1, d, T), at(u1, 0.05, T), at(u0, 0.05, T), UP, GREEN, 0xffffff, h / 0.75, 0.5);
    P.quad(at(u1, d, y), at(u1, 0, y), at(u1, 0, T), at(u1, d, T), R3, GREEN, 0xffffff, 0.5, 1), P.quad(at(u0, 0, y), at(u0, d, y), at(u0, d, T), at(u0, 0, T), LL, GREEN, 0xffffff, 0.5, 1);
  }
}

/** What people make of the terraces round the top floors: a railing, awnings from wall to rail, pots, now and then a pergola. */
function retire(P, b, { railLayer, railCol, awnLayer, awnCol }) {
  const N0 = [0, -1, 0], UP = [0, 1, 0];
  b.up.forEach((ring, k) => {
    const y = b.eave + k * b.fh, below = k ? b.up[k - 1] : b.rings[0], low = b.railed ? 0.16 : b.parapet;
    open(below, ring).forEach(([A, B, front], i) => {
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]), r = [-(B[0] - A[0]) / l, -(B[1] - A[1]) / l], n = [(B[1] - A[1]) / l, -(B[0] - A[0]) / l], N3 = [n[0], 0, n[1]];
      const at = (u, o, h) => [B[0] + r[0] * u + n[0] * o, y + h, B[1] + r[1] * u + n[1] * o];
      if (b.railed) P.quad(at(0, -0.06, low), at(l, -0.06, low), at(l, -0.06, 1.08), at(0, -0.06, 1.08), N3, railLayer, railCol, l / 2, 1);
      else {
        // the top of the wall and its inner side
        P.quad(at(0, 0.02, low), at(l, 0.02, low), at(l, -0.2, low), at(0, -0.2, low), UP, L.plain, 0xd9d5cb);
        P.quad(at(l, -0.2, 0), at(0, -0.2, 0), at(0, -0.2, low), at(l, -0.2, low), [-N3[0], 0, -N3[2]], L.plain, 0xcfcac0);
      }
      // shrubs in long boxes and tubs along it
      if (front) for (let u = 0.9; u < l - 0.8; u += 1.9) {
        const q = rnd(b.seed + k * 31, i, 200 + Math.round(u * 10));
        if (q > 0.4) continue;
        const s = 0.42 + q * 0.8, c = at(u + q, -0.42, 0);
        P.box(c, r, n, 0.42, 0.15, 0.34, L.plain, q < 0.2 ? 0xb4653f : 0xcfc9bc);
        for (const t of [-0.3, 0.3]) P.quad([c[0] - r[0] * s - n[0] * t, c[1] + 0.26, c[2] - r[1] * s - n[1] * t], [c[0] + r[0] * s + n[0] * t, c[1] + 0.26, c[2] + r[1] * s + n[1] * t], [c[0] + r[0] * s + n[0] * t, c[1] + 0.26 + s * 1.9, c[2] + r[1] * s + n[1] * t], [c[0] - r[0] * s - n[0] * t, c[1] + 0.26 + s * 1.9, c[2] - r[1] * s - n[1] * t], N3, L.plant, 0xffffff);
      }
    });
    for (let i = 0; i < ring.length; i++) {
      const A = ring[i], B = ring[(i + 1) % ring.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (A[2] !== 1 || l < 1.7) continue;
      const r = [-(B[0] - A[0]) / l, -(B[1] - A[1]) / l], n = [(B[1] - A[1]) / l, -(B[0] - A[0]) / l], N3 = [n[0], 0, n[1]], D = 1.5, q = rnd(b.seed, i, 210 + k);
      const at = (u, o, h) => [B[0] + r[0] * u + n[0] * o, y + h, B[1] + r[1] * u + n[1] * o];
      // the roof reaches out over the doors
      const e = b.fh - 0.02, out = 0.55 + 0.4 * rnd(b.seed, 87);
      P.quad(at(0, 0, e - 0.16), at(l, 0, e - 0.16), at(l, out, e - 0.16), at(0, out, e - 0.16), N0, L.plain, 0xb9b5ab);
      P.quad(at(0, out, e - 0.16), at(l, out, e - 0.16), at(l, out, e), at(0, out, e), N3, L.plain, 0xd9d5cb);
      P.quad(at(0, out, e), at(l, out, e), at(l, 0, e), at(0, 0, e), UP, L.plain, 0xc9c4b8);
      if (q < 0.5) {
        const h = b.fh - 0.22, drop = 0.75, s = Math.hypot(D, drop), an = [(n[0] * drop) / s, D / s, (n[1] * drop) / s], u0 = q < 0.2 ? l * 0.5 : 0.15, u1 = l - 0.15;
        P.quad(at(u0, D, h - drop), at(u1, D, h - drop), at(u1, 0.02, h), at(u0, 0.02, h), an, awnLayer, awnCol, (u1 - u0) / 2.4, 1);
        P.quad(at(u0, D, h - drop - 0.2), at(u1, D, h - drop - 0.2), at(u1, D, h - drop), at(u0, D, h - drop), N3, awnLayer, awnCol, (u1 - u0) / 2.4, 0.2);
      } else if (q < 0.62 && l > 5) {
        const wood = q < 0.56 ? 0x6e4c36 : 0xe9e6de, w = Math.min(l - 0.6, 5.5), O = 1.32;
        for (const u of [0.35, 0.35 + w / 2, 0.35 + w]) P.box(at(u, O, 0), r, n, 0.05, 0.05, 2.3, L.plain, wood);
        P.box(at(0.35 + w / 2, O, 2.3), r, n, w / 2 + 0.15, 0.05, 0.12, L.plain, wood);
        for (let u = 0.35; u < 0.4 + w; u += 0.55) P.box(at(u, O / 2, 2.42), r, n, 0.03, O / 2 + 0.12, 0.08, L.plain, wood);
      }
    }
  });
}

/** The shops of a block. Those on the map get the bays next to the place where they stand on it, the other shop windows get a trade, the more of them
    the busier the street. `at` finds a place on the wall, u along it and o out of it. */
function fronts(c, ox, oz) {
  const walls = [], out = [];
  for (const b of eachBuilding(c)) {
    if (b.style === 4 || b.style === 6) continue; // a modelled building has its own front, and nothing fits on it
    layout(b, ox, oz);
    b.rings.forEach((ring, ri) => ring.forEach((A, i) => {
      const B = ring[(i + 1) % ring.length], len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (A[2] !== 1 || len < 2.4) return;
      const w = wallPlan(b, 1, len), r = [(A[0] - B[0]) / len, (A[1] - B[1]) / len], n = [-r[1], r[0]], back = behind(b, ri, i, w, len, ox, oz);
      walls.push({ b, i: i + ri * 50, B, len, w, bay: len / w.n, r, n, back, busy: A[3], rooms: [], bays: Array.from({ length: w.n }, (_, k) => ((back?.kind === 'open' || back?.kind === 'room') && k >= back.k0 && k < back.k1 ? '' : bayOf(b, w, k, NEW))), by: [] });
    }));
  }
  for (const b of under(c, ox, oz)) {
    const [A, B] = b.rings[0], len = Math.hypot(B[0] - A[0], B[1] - A[1]), w = wallPlan(b, 1, len), r = [(A[0] - B[0]) / len, (A[1] - B[1]) / len];
    walls.push({ b, i: 0, B, len, w, bay: len / w.n, r, n: [-r[1], r[0]], back: null, busy: A[3], rooms: [], bays: Array.from({ length: w.n }, (_, k) => bayOf(b, w, k, NEW)), by: [] });
  }
  const open = (W, from, to, more) => {
    const { b, bay, B, r, n } = W, u0 = from * bay + 0.07, u1 = to * bay - 0.07;
    const at = (u, o) => [B[0] + r[0] * u + n[0] * o, B[1] + r[1] * u + n[1] * o], [x, z] = at((u0 + u1) / 2, 0);
    // boards hang from the floor above, under its balconies; on a steep street some would be in people's faces
    const y = b.levels < 2 ? b.y + Math.min(3.14, b.height - 0.85) : b.style === 7 ? b.y + b.gf - 0.95 : b.folk ? b.y + b.gf - 0.62 : b.y + 3.14;
    const low = y - Math.max(...[u0, u1].map((u) => { const [x, z] = at(u, 0.5); return H(ox + x, oz + z) + KERB; }));
    for (let k = from; k < to; k++) (W.by[k] = true), (W.rooms[k] = more.room);
    if (low < 2.25 || low > 5.5) return;
    out.push({ W, from, to, u0, u1, at, x, z, y, r, n, h: b.style === 1 || b.style === 7 ? 0.5 : 0.62 + 0.18 * rnd(b.seed, W.i, 500 + from), ...more });
  };
  const shows = new Set(); // cinemas take their stretch of the wall first
  for (const [x, z, name, air, film] of cinemasIn(ox, oz, CHUNK)) {
    const got = stretch(walls, x, z);
    if (!got) continue;
    const { W, from, to } = got, u0 = from * W.bay + 0.08, u1 = to * W.bay - 0.08, at = (u, o) => [W.B[0] + W.r[0] * u + W.n[0] * o, W.B[1] + W.r[1] * u + W.n[1] * o], shut = air && !SUMMER;
    const street = Math.max(...[u0, u1].map((u) => { const [x, z] = at(u, 1); return H(ox + x, oz + z) + KERB; }));
    for (let k = from; k < to; k++) (W.by[k] = true), (W.b.shows ??= new Set()).add(W.i * 50 + k); // no awnings there
    shows.add(name), out.push({ W, from, to, u0, u1, at, y: Math.max(W.b.y + 3.15, street + 2.7), r: W.r, n: W.n, name, film, shut, cinema: true, lit: !shut, dice: (k) => rnd(Math.round(x), Math.round(z), 60 + k) });
  }
  for (const W of walls) if (W.back?.room) {
    const { back: { room, k0, k1 }, b, B, r, n, bay } = W, u0 = k0 * bay, u1 = k1 * bay;
    for (let k = k0; k < k1; k++) (W.by[k] = true), (b.shows ??= new Set()).add(W.i * 50 + k);
    shows.add(room.name), out.push({ W, from: k0, to: k1, u0, u1, at: (u, o) => [B[0] + r[0] * u + n[0] * o, B[1] + r[1] * u + n[1] * o], y: b.y, r, n, rise: (u, o) => H(ox + B[0] + r[0] * u + n[0] * o, oz + B[1] + r[1] * u + n[1] * o) + KERB - b.y, name: room.name, room, inside: true, lit: true, dice: (k) => rnd(b.seed, 60 + k) });
  }
  for (const [sx, sz, , , name, kind] of c.shops) {
    if (shows.has(name)) continue;
    const x = sx * Q, z = sz * Q;
    let W = null, near = 0.6, u = 0;
    for (const o of walls) if (!o.b.arcade) {
      const t = Math.max(0, Math.min(o.len, (x - o.B[0]) * o.r[0] + (z - o.B[1]) * o.r[1])), d = Math.hypot(o.B[0] + o.r[0] * t - x, o.B[1] + o.r[1] * t - z);
      if (d < near) (near = d), (W = o), (u = t);
    }
    if (!W) for (const o of walls) if (o.b.arcade) { // the map has it somewhere under the arcade
      const t = Math.max(0, Math.min(o.len, (x - o.B[0]) * o.r[0] + (z - o.B[1]) * o.r[1])), d = Math.hypot(o.B[0] + o.r[0] * t - x, o.B[1] + o.r[1] * t - z);
      if (d < Math.max(near, o.b.reach) && (!W || d < near)) (near = d), (W = o), (u = t);
    }
    if (!W) continue;
    const k0 = Math.min(W.w.n - 1, Math.floor(u / W.bay)), free = (k) => k >= 0 && k < W.w.n && !W.by[k] && W.bays[k] !== 'd';
    const order = Array.from({ length: W.w.n }, (_, k) => k).filter(free).sort((p, q) => Math.abs(p - k0) + (W.bays[p] ? 0 : 1.5) - Math.abs(q - k0) - (W.bays[q] ? 0 : 1.5));
    if (!order.length) continue;
    let from = order[0], to = from + 1;
    const want = Math.min(8.4, name.length * 0.24 + 2.2 * rnd(sx, sz, 6));
    while ((to - from) * W.bay < want && to - from < 3) if (free(to) && W.bays[to]) to++; else if (free(from - 1) && W.bays[from - 1]) from--; else break;
    open(W, from, to, { name, kind, room: known(name, kind, rnd(sx, sz, 10)), lit: rnd(sx, sz, 9) < 0.8, dice: (k) => rnd(sx, sz, 60 + k) });
  }
  const last = [];
  for (const W of walls) {
    const { b, i, bays, by, busy } = W;
    if (b.levels < 2) continue;
    for (let k = 0; k < W.w.n; k++) {
      const on = bays[k];
      if (!on || on === 'd' || by[k]) continue;
      const dice = (q) => rnd(b.seed + i * 17, k, 300 + q), shut = on === 's';
      if (dice(0) > [0.05, 0.24, 0.64, 0.92][b.q && !shut ? Math.max(busy, 2) : busy] * (shut ? 0.7 : 1)) {
        if (busy && dice(20) < 0.16) out.push({ W, k, let: true });
        // nothing says so outside, but somebody works there, or somebody did
        else if (on !== 'b' && dice(21) < 0.85) W.rooms[k] = bays[k - 1] === on && W.rooms[k - 1] && !by[k - 1] ? W.rooms[k - 1] : trade(on, dice, last, b.q).room;
        continue;
      }
      let to = k + 1;
      while (to < W.w.n && to - k < 3 && bays[to] === on && !by[to] && dice(30 + to - k) < 0.42) to++;
      const t = trade(on, dice, last, b.q);
      last.push(t.t), last.length > 5 && last.shift();
      open(W, k, to, { ...t, on, look: lookOf(t, dice), lit: dice(11) < (shut ? 0.2 : 0.72), dice });
    }
  }
  const made = []; // a block with very many shops has some of its boards twice, or their picture would get too big: such a shop then sells the same as the other
  let before = '';
  for (const s of out) {
    if (s.let || s.name !== undefined) continue;
    const wide = (s.u1 - s.u0) / s.h, like = made.length > 39 ? made.filter((o) => o.on === s.on && o.s.word !== before && Math.abs(o.wide / wide - 1) < 0.12) : [], same = like.filter((o) => o.s.room === s.room);
    if (like.length) Object.assign(s, pick(same.length ? same : like, s.dice(15)).s);
    else {
      const { t, room, word, sub, col, look, face } = s, board = { t, room, word, sub, col, look, face, out: s.out, pw: Math.min(440, Math.round(wide * 48)), q: Math.round(s.dice(12) * 12) / 12 };
      made.push({ on: s.on, wide, s: board }), Object.assign(s, board);
    }
    for (let k = s.from; k < s.to; k++) s.W.rooms[k] = s.room;
    if (s.t.menu) (s.W.b.menus ??= new Set()).add(s.W.i * 50 + s.from);
    before = s.word;
  }
  for (const s of out) if (sells(s) || pours(s)) s.lit = true;
  for (const { b, i, rooms } of walls) if (rooms.some(Boolean)) (b.rooms ??= [])[i] = rooms;
  return out;
}

/** Everything with writing on it, in one picture and one mesh per block. */
function signsMesh(c, ox, oz, P, shops) {
  const SHEET = -12; // of traffic signs. The names of the streets have theirs in materials.js
  const W = 2048, RH = 64, jobs = [], cache = new Map(), pos = [], nrm = [], uv = [], glow = [], idx = [];
  const want = (key, w, h, draw) => {
    if (!cache.has(key)) cache.set(key, { w, h, draw, use: [] }), jobs.push(cache.get(key));
    return cache.get(key);
  };
  /** An outline (a, b from -1 to 1) at x, y, z; r is the right hand of whoever reads it. lit: how strongly it glows by itself; below 0, how strongly it throws headlights back. */
  const flat = (j, x, y, z, r, hw, hh, lit = 0, pts = SQUARE) => {
    const nx = -r[1], nz = r[0], k = pos.length / 3;
    j.use.push([k, pts]);
    for (const [a, b] of pts) pos.push(x + r[0] * hw * a, y + hh * b, z + r[1] * hw * a), nrm.push(nx * 127, 0, nz * 127, 0), uv.push(0, 0), glow.push(lit);
    for (let q = 2; q < pts.length; q++) idx.push(k, k + q - 1, k + q);
  };
  const both = (j, x, y, z, r, hw, hh, lit, pts, gap = 0.02) => {
    flat(j, x - r[1] * gap, y, z + r[0] * gap, r, hw, hh, lit, pts);
    flat(j, x + r[1] * gap, y, z - r[0] * gap, [-r[0], -r[1]], hw, hh, lit, pts);
  };
  for (const corner of c.signs) {
    const [x, z, a1, n1, e1, a2, n2, e2] = corner, px = x * Q, pz = z * Q, up = lift(corner, c.traffic), y = H(ox + px, oz + pz) + KERB;
    P.box([px, y, pz], [1, 0], [0, 1], 0.035, 0.035, 3.0 + up, L.plain, 0x8b8f92);
    [[a1, n1, e1, 2.62], [a2, n2, e2, 2.2]].forEach(([a, name, en, h]) => {
      const j = want('s' + name, 256, RH, (g) => {
        g.fillStyle = '#123f94';
        g.fillRect(0, 0, 256, RH);
        g.strokeStyle = '#fff';
        g.lineWidth = 2.5;
        g.strokeRect(4, 4, 248, RH - 8);
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.font = '700 33px "Helvetica Neue", Arial, sans-serif';
        g.fillText(name.toLocaleUpperCase('el').normalize('NFD').replace(/\u0301/g, ''), 128, 34, 232);
        g.font = '500 15px "Helvetica Neue", Arial, sans-serif';
        g.fillText(en.replace(/['’]?\s+(street|avenue|square|st)\.?$/i, ''), 128, 53, 232); // as on the real signs: Latin letters, not English
      });
      const d = [Math.cos(a / 1000), Math.sin(a / 1000)];
      both(j, px + d[0] * 0.78, y + up + h, pz + d[1] * 0.78, d, 0.72, 0.18);
      for (const [q, side] of [[8, 1], [4, -1]]) SQUARE.forEach(([a, b], k) => (glow[glow.length - q + k] = held(side * 0.78 + a * 0.72, h - 2.41 + b * 0.18)));
    });
  }
  for (const b of [yards.boards, metro.boards, ...fromSites('boards')].flatMap((f) => f((ox - X0) / CHUNK, (oz - Z0) / CHUNK, H))) b.gap ? both(want(b.key, b.w, b.h, b.draw), b.x, b.y, b.z, b.r, b.hw, b.hh, b.lit, SQUARE, b.gap) : flat(want(b.key, b.w, b.h, b.draw), b.x, b.y, b.z, b.r, b.hw, b.hh, b.lit);
  for (const s of shops) {
    if (s.cinema) {
      marquee(P, L, s, want, flat);
      continue;
    }
    if (s.inside) {
      s.room.furnish(P, L, s, want, flat, FINE);
      continue;
    }
    if (s.let) {
      const { b, B, bay, r, n } = s.W, u = (s.k + 0.5) * bay, w = 0.42;
      if (s.W.back) continue;
      flat(want('let', 128, 48, (g) => paintBoard(g, 128, 48, { word: 'ΕΝΟΙΚΙΑΖΕΤΑΙ', sub: '', col: 'yellow', look: 1, face: 'tight' })), B[0] + r[0] * u + n[0] * 0.03, b.y + 1.75, B[1] + r[1] * u + n[1] * 0.03, r, w, 0.16);
      continue;
    }
    const { u0, u1, at, y, r, n, h, kind } = s, m = u1 - u0, hw = m / 2, [x, z] = at(u0 + hw, 0), named = s.name !== undefined, tall = named ? RH : 48;
    let col = s.col, look = s.look;
    if (named) (col = kind === 1 ? 'green' : kind === 4 ? 'blue' : pick(PAINTS, s.dice(5))), (look = kind === 1 || kind === 4 ? s.dice(6) < 0.6 ? 0 : 1 : lookOf({ col }, s.dice));
    const deep = look === 0 ? 0.17 : look === 2 ? 0.09 : 0.06, wide = Math.round((m / h) * tall), pw = named ? Math.min(560, wide) : s.pw, q = s.q ?? s.dice(12);
    const face = named ? pick(ANY, s.dice(8)) : s.face, text = named ? { word: s.name, sub: '', col, look: look === 3 ? 1 : look, q, face } : { word: s.word, sub: s.sub, col, look, q, face };
    const j = want(named ? 'n' + s.name + pw : [s.word, s.sub, col, look, pw, q, face].join(), pw, tall, (g) => (g.scale(pw / wide, 1), paintBoard(g, wide, tall, text)));
    const p = (u, o, v) => { const [x, z] = at(u, o); return [x, y + v, z]; }, side = SIDES[look];
    P.quad(p(u0, 0, 0), p(u1, 0, 0), p(u1, deep, 0), p(u0, deep, 0), DOWN, L.plain, side);
    P.quad(p(u0, deep, h), p(u1, deep, h), p(u1, 0, h), p(u0, 0, h), ABOVE, L.plain, side);
    P.quad(p(u1, deep, 0), p(u1, 0, 0), p(u1, 0, h), p(u1, deep, h), [r[0], 0, r[1]], L.plain, side);
    P.quad(p(u0, 0, 0), p(u0, deep, 0), p(u0, deep, h), p(u0, 0, h), [-r[0], 0, -r[1]], L.plain, side);
    flat(j, x + n[0] * deep, y + h / 2, z + n[1] * deep, r, hw, h / 2, s.lit && look !== 4 ? shine(col) : 0);
    if (s.t?.menu) {
      // a board with today's dishes, or the stand with everything a visitor may have forgotten to buy
      const e = u0 + 0.45, [mx, mz] = at(e, 0.5), g = H(ox + mx, oz + mz) + KERB, put = (u, o, v) => { const [x, z] = at(u, o); return [x, v, z]; };
      if (s.t.menu === 'dishes') {
        const lines = pick(s.W.b.theirs.dishes || dishes(s.W.b.q), s.dice(17));
        both(want('d' + lines, 88, 128, (g) => paintDishes(g, 88, 128, lines, type)), mx, g + 0.62, mz, r, 0.34, 0.5, 0, SQUARE, 0.03);
        for (const v of [-0.3, 0.3]) P.box(put(e + v, 0.5, g), r, n, 0.02, 0.02, 0.14, L.plain, 0x6e4c30);
      } else rack(P, put, e + 0.2, g, r, n, [n[0], 0, n[1]], FINE);
    }
    // and what sticks out from the wall, so that it is seen from down the street
    const out = kind === 1 ? 'cross' : named ? '' : s.out;
    if (!out || (out !== 'cross' && s.dice(13) > 0.55)) continue;
    const u = Math.max(0.8, Math.min(s.W.len - 0.8, s.dice(14) < 0.5 ? u0 + 0.12 : u1 - 0.12)), v = out === 'cross' ? 0.42 : 0.36, [bx, bz] = at(u, deep + 0.08 + v), by = y + 0.02 + v;
    P.box(p(u, (deep + 0.1) / 2, v), n, [-r[0], -r[1]], (deep + 0.1) / 2, 0.02, 0.05, L.plain, 0x3a3d40);
    if (out === 'cross') for (const bar of CROSS) both(want('cross', 80, 80, (g) => paintCross(g, 80)), bx, by, bz, n, v, v, 1.6, bar, 0.05);
    else both(want('b' + s.word + s.col + out + s.face, 64, 64, (g) => paintBlade(g, 64, s)), bx, by, bz, n, v, v, s.lit ? shine(s.col) : 0, SQUARE, 0.05);
  }
  for (const b of eachBuilding(c)) if (b.q === EXARCHIA) sheets(b, c, want, flat);
  // traffic signs: on thin posts by the kerb, facing whoever comes along
  const back = () => want('back', 8, 8, (g) => ((g.fillStyle = '#8d9193'), g.fillRect(0, 0, 8, 8)));
  for (const [sx, sz, a, on] of c.traffic || []) {
    const x = sx * Q, z = sz * Q, u = Math.cos(a / 1000), v = Math.sin(a / 1000), r = [-v, u], f = [-u, -v], y = H(ox + x, oz + z) + KERB, away = [v, -u];
    const plate = (j, h, hw, hh, pts, lit) => flat(j, x + f[0] * 0.045, h, z + f[1] * 0.045, r, hw, hh, lit, pts), rear = (h, hw, hh, pts) => flat(back(), x + f[0] * 0.038, h, z + f[1] * 0.038, away, hw, hh, 0, pts);
    if (on[0][0] === 10) {
      const over = hangs(ox + x, oz + z), all = says(ox + x, oz + z, on[0][1]);
      if (over) {
        gantry(P, L, [x, y, z], r, f, over, all, (lines, [px, py, pz], hw) => {
          const rows = lines.length * 80 + 10, hh = (hw * rows) / 280;
          flat(want('w' + lines, 280, rows, (g) => paintWay(g, 280, rows, lines)), px, py, pz, r, hw, hh, 0.3), flat(back(), px - f[0] * 0.03, py, pz - f[1] * 0.03, away, hw, hh);
        });
        continue;
      }
      const lines = all, h = 0.2 + 0.62 * lines.length, hw = 1.1, rows = lines.length * 80 + 10;
      for (const s of [-0.8, 0.8]) P.box([x + r[0] * s, y - 0.1, z + r[1] * s], r, f, 0.038, 0.034, 2.5 + h, L.plain, 0x83888b);
      plate(want('w' + lines, 280, rows, (g) => paintWay(g, 280, rows, lines)), y + 2.4 + h / 2, hw, h / 2, SQUARE, SHEET), rear(y + 2.4 + h / 2, hw, h / 2, SQUARE);
      continue;
    }
    if (on[0][0] === END) {
      const hw = 1.5, hh = 0.85, h = y + 1.5 + hh;
      for (const s of [-1.1, 1.1]) P.box([x + r[0] * s, y - 0.3, z + r[1] * s], r, f, 0.04, 0.034, 1.8 + 2 * hh, L.plain, 0x83888b);
      plate(want('end', 300, 170, (g) => paintEnd(g, 300, 170)), h, hw, hh, SQUARE, SHEET), rear(h, hw, hh, SQUARE);
      continue;
    }
    let top = y + 2.95 + 0.08 * rnd(sx, sz, 3);
    const foot = top;
    for (const [kind, value] of on) {
      const [pts, hw] = PLATES[kind], hh = hw;
      plate(want('t' + kind + (value || ''), 80, 80, (g) => paintPlate(g, 80, kind, value)), top - hh, hw, hh, pts, SHEET), rear(top - hh, hw, hh, pts);
      top -= hh * 2 + 0.04;
    }
    P.box([x, y - 0.1, z], r, f, 0.026, 0.026, foot - y + 0.05, L.plain, 0x83888b);
  }
  if (!jobs.length) return null;
  // the tallest first, side by side in rows
  jobs.sort((a, b) => b.h - a.h || b.w - a.w);
  let u = 0, v = 0, row = jobs[0].h;
  for (const j of jobs) {
    if (u + j.w > W) (u = 0), (v += row + 2), (row = j.h);
    (j.u = u), (j.v = v);
    u += j.w + 2;
  }
  const HH = Math.min(4096, Math.ceil((v + row) / 64) * 64), cv = new OffscreenCanvas(W, HH), g = cv.getContext('2d');
  for (const j of jobs) {
    g.setTransform(1, 0, 0, 1, j.u, j.v);
    j.draw(g);
    for (const [k, pts] of j.use) pts.forEach(([a, b], q) => { (uv[(k + q) * 2] = (j.u + ((a + 1) / 2) * j.w) / W), (uv[(k + q) * 2 + 1] = 1 - (j.v + ((1 - b) / 2) * j.h) / HH); });
  }
  return {
    image: lifted(cv), pos: Float32Array.from(pos), nrm: Int8Array.from(nrm), uv: Float32Array.from(uv),
    glow: Float32Array.from(glow), idx: Uint32Array.from(idx),
  };
}
/** Bed sheets with something written on them, tied to the rails of the first floors. */
function sheets(b, c, want, flat) {
  if (b.style || forsaken(b) || works(b) || rnd(b.seed, 720) > 0.45) return;
  layout(b, c.ox, c.oz);
  const ring = b.rings[0], says = b.theirs.sheets || SHEETS;
  for (let i = 0; i < ring.length; i++) {
    const A = ring[i], B = ring[(i + 1) % ring.length], len = Math.hypot(B[0] - A[0], B[1] - A[1]), w = wallPlan(b, A[2], len), bay = len / w.n, u0 = w.b0 * bay + 0.3, l = (w.b1 - w.b0) * bay - 0.6;
    if (w.flag !== 1 || l < 2.6) continue;
    const r = [(A[0] - B[0]) / len, (A[1] - B[1]) / len], wide = Math.min(l, 5.2), high = wide / 4.6, f = Math.min(b.floors - 1, 1 + Math.floor(rnd(b.seed, 721) * 2)), u = u0 + wide / 2 + (l - wide) * rnd(b.seed, 722), o = 1.27, k = Math.floor(rnd(b.seed, 723) * says.length), q = rnd(b.seed, 724);
    if (f < 1) return;
    flat(want('sheet' + k + Math.floor(q * 4), 368, 80, (g) => paintSheet(g, 368, 80, says[k], q, type)), B[0] + r[0] * u - r[1] * o, b.y + b.gf + (f - 1) * b.fh + 1.2 - high / 2, B[1] + r[1] * u + r[0] * o, r, wide / 2, high / 2);
    return;
  }
}
const SQUARE = [[-1, -1], [1, -1], [1, 1], [-1, 1]], DOWN = [0, -1, 0], ABOVE = [0, 1, 0], ARM = 0.34;
const CROSS = [[[-ARM, -1], [ARM, -1], [ARM, 1], [-ARM, 1]], [[-1, -ARM], [-ARM, -ARM], [-ARM, ARM], [-1, ARM]], [[ARM, -ARM], [1, -ARM], [1, ARM], [ARM, ARM]]];
const SIDES = [0xa9adaf, 0x3a3d40, 0x3b2616, 0x55585a, 0x8d8574]; // the rims of the boards, look by look
const ANY = Object.keys(FACES);
const PAINTS = ['blue', 'red', 'white', 'gold', 'green', 'yellow', 'rosso', 'brown', 'azure', 'black', 'cream', 'teal', 'wine', 'orange', 'grey'];

/** Everything on the pavement that is not a tree or a scooter; a = direction of the street. */
/** Things at eye level along a house front: pipes, cables, meters, doorsteps, pots, a cafe under its awning. */
function doorway(P, b, w, i, len, at, axes, ox, oz) {
  const { rx, rz, nx, nz, N3 } = axes, R = [rx, rz], F = [nx, nz], bay = len / w.n, r = (k) => rnd(b.seed, i, 100 + k);
  const ground = (u, o) => { const q = at(u, o, 0); return H(ox + q[0], oz + q[2]) + KERB; };
  const box = (u, o, y, hu, ho, h, col, layer = L.plain, front, fc) => P.box(at(u, o, y), R, F, hu, ho, h, layer, col, front, fc, false), R3 = [rx, 0, rz];
  const top = b.y + b.gf;
  if (b.style === 0 || b.style === 2 || b.style === 5) {
    // rainwater pipe from the roof to the pavement
    if (r(1) < 0.72) {
      const u = r(2) < 0.5 ? 0.13 : len - 0.13, g = ground(u, 0.1), col = [0xc9c5ba, 0x8f8a80, 0x6e4c36, 0x9aa09c][Math.floor(r(3) * 4)];
      P.thin(at(u, 0.07, g + 0.12), at(u, 0.07, b.eave - 0.08), 0.045, N3, R3, col), box(u, 0.12, g + 0.02, 0.045, 0.1, 0.1, col);
      for (let y = g + 1.6; y < b.eave; y += 2.6) P.quad(at(u - 0.065, 0.122, y), at(u + 0.065, 0.122, y), at(u + 0.065, 0.122, y + 0.05), at(u - 0.065, 0.122, y + 0.05), N3, L.plain, 0x5d5a54);
    }
    // telephone and power lines clipped to the wall, with a drop here and there
    const lines = 1 + Math.floor(r(4) * 3);
    for (let k = 0; k < lines; k++) {
      const y = top - 0.28 - k * 0.07 - r(5) * 0.2, d = r(6 + k) * len;
      P.quad(at(0, 0.035, y), at(len, 0.035, y), at(len, 0.035, y + 0.024), at(0, 0.035, y + 0.024), N3, L.plain, 0x17181a);
      const e = r(12 + k) < 0.5 ? y - 1.3 : y;
      if (r(9 + k) < 0.7) P.quad(at(d - 0.012, 0.035, e), at(d + 0.012, 0.035, e), at(d + 0.012, 0.035, e + 1.3), at(d - 0.012, 0.035, e + 1.3), N3, L.plain, 0x17181a);
    }
    if (r(15) < 0.55) box(Math.min(len - 0.3, Math.max(0.3, Math.round(r(16) * w.n) * bay)), 0.09, ground(1, 0.1) + 1.15, 0.17, 0.09, 0.46, 0xb9bab4);
    if (r(17) < 0.4) box(Math.min(len - 0.3, Math.max(0.3, Math.round(r(18) * w.n) * bay)), 0.06, top - 0.75, 0.13, 0.06, 0.2, 0x3a3d40);
  }
  if (w.door) {
    const u = (w.door - 0.5) * bay, g = ground(u, 0.3), rise = b.y + 0.02 - g;
    if (rise > 0.03) box(u, 0.17, g, 0.78, 0.2, Math.min(rise, 0.6), 0xd6d1c6);
    if (rise > 0.24) box(u, 0.5, g, 0.78, 0.16, rise / 2, 0xd6d1c6);
    // most have a thin slab over the door against the rain, and a lamp under it
    if (r(28) < 0.6 && !(w.b1 > w.b0 && w.b0 < w.door && w.b1 >= w.door && b.gf < 3.6)) {
      const y = b.y + 3.12, D = 0.8 + 0.5 * r(29), a = Math.max(0.05, u - 1.15), z = Math.min(len - 0.05, u + 1.15);
      P.quad(at(a, 0, y), at(z, 0, y), at(z, D, y), at(a, D, y), [0, -1, 0], L.plain, 0xcfcac0), P.quad(at(a, D, y + 0.13), at(z, D, y + 0.13), at(z, 0, y + 0.13), at(a, 0, y + 0.13), [0, 1, 0], L.plain, 0xb7b1a4);
      P.quad(at(a, D, y), at(z, D, y), at(z, D, y + 0.13), at(a, D, y + 0.13), N3, L.plain, 0xe2ddd2);
      for (const [v, s] of [[a, -1], [z, 1]]) P.quad(at(v, 0, y), at(v, D, y), at(v, D, y + 0.13), at(v, 0, y + 0.13), [rx * s, 0, rz * s], L.plain, 0xe2ddd2);
      if (r(30) < 0.7) P.box(at(u, D * 0.5, y - 0.1), R, F, 0.11, 0.11, 0.1, L.globe, 0xffffff);
    }
    for (const side of [-1, 1]) {
      if (r(20 + side) > 0.27) continue;
      const v = u + side * 1.0, o = 0.24, y = ground(v, o), c = at(v, o, y), s = 0.34 + 0.16 * r(23 + side), clay = r(26) < 0.6 ? 0x94705a : 0xb9b3a6;
      if (v < 0.2 || v > len - 0.2) continue;
      box(v, o, y, 0.17, 0.16, 0.34, clay);
      for (let k = 0; k < 3; k++) {
        const t = k * 1.05 + r(27), dx = Math.cos(t) * s, dz = Math.sin(t) * s;
        P.quad([c[0] - dx, y + 0.3, c[2] - dz], [c[0] + dx, y + 0.3, c[2] + dz], [c[0] + dx, y + 0.3 + s * 2.3, c[2] + dz], [c[0] - dx, y + 0.3 + s * 2.3, c[2] - dz], [N3[0] * 0.5, 0.8, N3[2] * 0.5], L.plant, k ? 0xffffff : 0xc6d2b4);
      }
    }
  }
}

/** A small table and two chairs against the wall. */
function cafe(P, at, R, F, u, ground, q) {
  const wood = [0x2f5f8c, 0x3f6b4c, 0x9a6a3c, 0xb03a30][Math.floor(q * 4)], leg = 0x2a2c2e, o = 0.42;
  const N3 = [F[0], 0, F[1]], R3 = [R[0], 0, R[1]], foot = ground(u, o), put = (du, dv, y) => { const p = at(u + du, o + dv, 0); return [p[0], foot + y, p[2]]; };
  const box = (du, dv, y, hu, hv, h, col) => P.box(put(du, dv, y), R, F, hu, hv, h, L.plain, col);
  box(0, 0, 0.7, 0.3, 0.3, 0.03, 0xe6e3da), P.thin(put(0, 0, 0), put(0, 0, 0.7), 0.025, N3, R3, leg), box(0, 0, 0, 0.2, 0.2, 0.03, leg);
  P.thin(put(0.08, -0.06, 0.73), put(0.08, -0.06, 0.83), 0.03, N3, R3, 0xf3f1ea);
  for (const s of [-1, 1]) {
    const c = s * 0.62, back = c + s * 0.17;
    box(c, 0, 0.43, 0.19, 0.19, 0.03, wood);
    // legs and slats are thinner than a finger: one flat strip for each
    for (const a of [-0.17, 0.17]) for (const d of [-0.17, 0.17]) { const e = a * s > 0 ? 0.86 : 0.43; P.quad(put(c + a - 0.014, d, 0), put(c + a + 0.014, d, 0), put(c + a + 0.014, d, e), put(c + a - 0.014, d, e), N3, L.plain, wood); }
    for (const y of [0.58, 0.68, 0.78]) P.quad(put(back, 0.17, y), put(back, -0.17, y), put(back, -0.17, y + 0.05), put(back, 0.17, y + 0.05), R3, L.plain, wood);
  }
}

const GRIT = 0.72, WEEDS = [7.77, 7.995]; // how far down the sheet the grit goes, and where the weeds are: tools/photo-weeds.py put them below it
/** What lies about: grit and leaves along the kerb, dirt at the foot of the walls, oil, spills, fallen oranges. */
function streetLitter(c, ox, oz, P, cars, shops) {
  const p = [], n = [], uv = [], idx = [], K = c.s.kerb || NONE, T = c.s.trees || NONE;
  /** Four corners in x and z; the first two are the edge the picture's top lies on. box: u0, v0, u1, v1 in cells. */
  const lay = (q, lift, [u0, v0, u1, v1]) => {
    const k = p.length / 3, up = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) < 0;
    for (const [x, z] of q) {
      const g = groundNormal(ox + x, oz + z);
      p.push(x, H(ox + x, oz + z) + lift, z), n.push(g[0] * 127, g[1] * 127, g[2] * 127, 0);
    }
    uv.push(u0 / 8, v0 / 8, u1 / 8, v0 / 8, u1 / 8, v1 / 8, u0 / 8, v1 / 8);
    up ? idx.push(k, k + 1, k + 2, k, k + 2, k + 3) : idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
  };
  const patch = (x, z, a, hu, hv, lift, cu, cv) => {
    const cs = Math.cos(a), sn = Math.sin(a);
    lay([[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([u, v]) => [x + cs * u - sn * v, z + sn * u + cs * v]), lift, [cu + 0.01, cv + 0.01, cu + 0.99, cv + 0.99]);
  };
  /** A strip along a-b, `out` wide to the side (nx, nz); the picture repeats every `every` metres. */
  const strip = (ax, az, bx, bz, nx, nz, out, lift, cu, cv, every, from, down = 0.98) => {
    const l = Math.hypot(bx - ax, bz - az);
    for (let t = 0; t < l - 0.01;) {
      const u = ((from + t) % every) / every, d = Math.min(l - t, (1 - u) * every + 1e-3), f = t / l, g = (t + d) / l;
      const a = [ax + (bx - ax) * f, az + (bz - az) * f], b = [ax + (bx - ax) * g, az + (bz - az) * g];
      lay([a, b, [b[0] + nx * out, b[1] + nz * out], [a[0] + nx * out, a[1] + nz * out]], lift, [cu + 0.01 + u * 1.98, cv + 0.02, cu + 0.01 + Math.min(1, u + d / every) * 1.98, cv + down]);
      t += d;
    }
  };
  // weeds, half leaning out over the road
  for (const [x, z, dx, dz, nx, nz, long, high, from, up] of kerbs.weeds(c, FINE)) {
    const k = p.length / 3, o = up ? -0.2 : 0.02, h = up ? KERB : 0, lean = up ? 0.15 : 0.55;
    for (const [t, y] of [[0, 1], [long, 1], [long, 0], [0, 0]]) {
      const w = o + y * high * lean, X = x + dx * t, Z = z + dz * t;
      p.push(X + nx * w, H(ox + X, oz + Z) + h + y * high, Z + nz * w), n.push(nx * 40, 118, nz * 40, 0);
    }
    const u0 = 6.01 + from * 1.98, u1 = 6.01 + Math.min(1, from + long / kerbs.TILE) * 1.98;
    uv.push(u0 / 8, WEEDS[0] / 8, u1 / 8, WEEDS[0] / 8, u1 / 8, WEEDS[1] / 8, u0 / 8, WEEDS[1] / 8), idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
  }
  let run = 0;
  for (let k = 0; k < K.length; k += 4) {
    const ax = K[k] * Q, az = K[k + 1] * Q, bx = K[k + 2] * Q, bz = K[k + 3] * Q, l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l;
    if (Math.min(ax, bx) < -2 || Math.max(ax, bx) > CHUNK + 2) continue;
    strip(ax, az, bx, bz, nx, nz, 0.42 + 0.3 * rnd(K[k], K[k + 1], 5), 0.014, 6, 7, 2.6, run, GRIT);
    run += l;
    for (let t = 4 * rnd(k, 1); t < l; t += 7) {
      const r = rnd(K[k] + t, K[k + 1], 9), x = ax + ((bx - ax) * t) / l, z = az + ((bz - az) * t) / l;
      if (r < 0.34) patch(x + nx * 1.15, z + nz * 1.15, r * 40, 0.35 + r, 0.35 + r * 0.8, 0.016, r < 0.17 ? 0 : 1, 6);
      else if (r < 0.42) patch(x + nx * 2, z + nz * 2, Math.atan2(bz - az, bx - ax), 0.5 + (r - 0.34) * 12, 0.45 + (r - 0.34) * 5, 0.013, 7, 6);
      else if (r < 0.55) patch(x + nx * 0.4, z + nz * 0.4, r * 60, 0.45, 0.45, 0.018, 5, 6);
    }
  }
  for (const b of eachBuilding(c)) {
    if (b.style === 6 || b.levels < 2) continue;
    const ring = b.rings[0];
    for (let i = 0; i < ring.length; i++) {
      const A = ring[i], B = ring[(i + 1) % ring.length], len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (!A[2] || len < 1.7) continue;
      strip(B[0], B[1], A[0], A[1], (B[1] - A[1]) / len, -(B[0] - A[0]) / len, 0.5 + 0.35 * rnd(b.seed, i, 8), KERB + 0.012, 4, 7, 3, rnd(b.seed, i, 9) * 3);
    }
  }
  for (const s of shops) {
    if (s.let) continue;
    const r = s.dice(41) * (s.name === undefined ? 1.6 : 1), [px, pz] = s.at((s.u0 + s.u1) / 2, 0.55);
    if (r < 0.5) patch(px, pz, r * 30, 0.42, 0.42, KERB + 0.016, 5, 6);
    else if (r < 0.75) patch(px, pz, r * 30, 0.4, 0.4, KERB + 0.014, 6, 6);
  }
  for (let k = 0; k < cars.length; k += 3) if (rnd(k, cars[k], 3) < 0.6) patch(cars[k] + Math.cos(cars[k + 2]) * 1.3, cars[k + 1] + Math.sin(cars[k + 2]) * 1.3, k, 0.45, 0.4, 0.017, k % 2, 6);
  // under the trees: leaves on the pavement and against the kerb, and the oranges nobody picks
  for (let k = 0; k < T.length; k += 4) {
    if (T[k + 2] > 1 && T[k + 2] !== 5) continue;
    const x = T[k] * Q, z = T[k + 1] * Q, r = rnd(T[k], T[k + 1], 6);
    patch(x, z, r * 6.28, 0.6, 0.6, KERB + 0.014, 2 + (k / 4) % 3, 6);
    let best = 2.4, e = null;
    for (let q = 0; q < K.length; q += 4) {
      const ax = K[q] * Q, az = K[q + 1] * Q, dx = K[q + 2] * Q - ax, dz = K[q + 3] * Q - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < best) (best = d), (e = [ax + dx * t, az + dz * t, dx / Math.sqrt(l2), dz / Math.sqrt(l2)]);
    }
    if (!e) continue;
    const [kx, kz, dx, dz] = e, nx = -dz, nz = dx;
    patch(kx + nx * 0.55, kz + nz * 0.55, Math.atan2(dz, dx), 1.1, 0.55, 0.018, 2 + (k / 4 + 1) % 3, 6);
    if (T[k + 2] === 0)
      for (let q = 0; q < 1 + Math.floor(r * 4); q++) {
        const a = rnd(k, q, 7) * 2.6 - 1.3, o = 0.08 + 0.5 * rnd(k, q, 8) ** 2;
        orange(P, kx + dx * a + nx * o, kz + dz * a + nz * o, H(ox + kx, oz + kz));
      }
  }
  return { pos: Float32Array.from(p), nrm: Int8Array.from(n), uv: Float32Array.from(uv), idx: Uint32Array.from(idx) };
}

function orange(P, x, z, y) {
  const R = 0.038, at = (a, h) => [x + Math.cos(a) * Math.cos(h) * R, y + 0.036 + Math.sin(h) * R, z + Math.sin(a) * Math.cos(h) * R];
  for (let j = 0; j < 3; j++)
    for (let k = 0; k < 6; k++) {
      const a0 = k * 1.0472, a1 = a0 + 1.0472, h0 = -1.5 + j, h1 = h0 + 1, m = (h0 + h1) / 2, am = (a0 + a1) / 2;
      P.quad(at(a1, h0), at(a0, h0), at(a0, h1), at(a1, h1), [Math.cos(am) * Math.cos(m), Math.sin(m), Math.sin(am) * Math.cos(m)], L.plain, 0xe8821c);
    }
}

function furniture(P, type, x, y, z, a, q, ox, oz, sides) {
  const r = [Math.cos(a), Math.sin(a)], n = [-r[1], r[0]];
  const at = (u, v, h) => [x + r[0] * u + n[0] * v, y + h, z + r[1] * u + n[1] * v];
  const box = (u, v, h, hu, hv, hh, layer, col, fl, fc) => P.box(at(u, v, h), r, n, hu, hv, hh, layer, col, fl, fc);
  if (type === 1) {
    bin(P, at, r, n, q >= 1 ? q : +(q >= 0.62), own(x, z), sides, FINE);
  } else if (type === 2) {
    box(0, 0, 0, 0.55, 0.42, 0.55, L.plain, 0xbdb5a6), box(0, 0, 0.5, 0.48, 0.35, 0.06, L.plain, 0x3a2c1f);
    // a shrub: sprays leaning every way
    for (let k = 0; k < 9; k++) {
      const t = k * 2.4 + q * 6, d = [Math.cos(t), Math.sin(t)], w = 0.34 + 0.12 * ((k * 7) % 5) / 4, tip = 0.35 * ((k % 3) - 1), hh = 0.62 + 0.1 * (k % 4), cx = x + r[0] * 0.28 * ((k % 3) - 1), cz = z + r[1] * 0.28 * ((k % 3) - 1);
      P.quad([cx - d[0] * w, y + 0.44, cz - d[1] * w], [cx + d[0] * w, y + 0.44, cz + d[1] * w], [cx + d[0] * w - d[1] * tip, y + 0.44 + hh, cz + d[1] * w + d[0] * tip], [cx - d[0] * w - d[1] * tip, y + 0.44 + hh, cz - d[1] * w + d[0] * tip], [-d[1] * 0.4, 0.8, d[0] * 0.4], L.plant, k % 2 ? 0xe4ecd8 : 0xb9c6a8);
    }
  } else if (type === 3) {
    box(0, 0, 0, 0.62, 0.2, 0.12, L.plain, 0x8d8a82), box(0, 0, 0.12, 0.6, 0.18, 1.12, L.cabinet, 0xe8e8e0), box(0, 0, 1.24, 0.63, 0.21, 0.05, L.plain, 0xb4b5ae);
  } else if (type === 5) {
    box(0, 0, 0.4, 0.85, 0.22, 0.05, L.slats, 0xffffff);
    P.quad(at(-0.85, 0.24, 0.5), at(0.85, 0.24, 0.5), at(0.85, 0.34, 0.92), at(-0.85, 0.34, 0.92), [-n[0], 0.2, -n[1]], L.slats, 0xffffff);
    for (const u of [-0.65, 0.65]) box(u, 0, 0, 0.05, 0.2, 0.4, L.plain, 0x2a2d2e);
  } else if (type === 6) {
    box(0, 0, 0, 0.055, 0.055, 0.82, L.plain, 0x3c4043), box(0, 0, 0.82, 0.07, 0.07, 0.07, L.plain, 0x3c4043), box(0, 0, 0.62, 0.058, 0.058, 0.07, L.plain, 0xe4e4e0);
  } else if (type === 8) {
    // park lamp: slim post, one globe
    box(0, 0, 0, 0.09, 0.09, 0.5, L.plain, 0x23292a), box(0, 0, 0.5, 0.04, 0.04, 3.0, L.plain, 0x23292a), box(0, 0, 3.46, 0.1, 0.1, 0.06, L.plain, 0x23292a);
    for (const [h, a, b] of [[3.52, 0.12, 0.2], [3.64, 0.2, 0.2], [3.76, 0.2, 0.12]])
      for (let k = 0; k < 10; k++) {
        const t0 = k * 0.6283, t1 = t0 + 0.6283, p = (t, rr, hh) => [x + Math.cos(t) * rr, y + hh, z + Math.sin(t) * rr];
        P.quad(p(t1, a, h), p(t0, a, h), p(t0, b, h + 0.12), p(t1, b, h + 0.12), [Math.cos(t0), 0.2, Math.sin(t0)], L.globe, 0xffffff);
      }
  } else if (type === 7) {
    box(0, 0, 0, 0.03, 0.03, 1.15, L.plain, 0x6a6e70), box(0, 0.16, 0.55, 0.19, 0.14, 0.5, L.plain, q < 0.5 ? 0x2f6a3c : 0x70757a), box(0, 0.16, 1.05, 0.2, 0.15, 0.03, L.plain, 0x25282a);
  }
}

/** Parked cars, less those that shut a bend: on opposite kerbs of a corner they left a gap no cab fits through. */
function roomy(S) {
  const out = [], turned = (a) => Math.abs(Math.sin(a));
  for (let k = 0; k < S.length; k += 4) {
    const x = S[k] * Q, z = S[k + 1] * Q, h = S[k + 2] / 1000;
    let shut = false;
    for (let j = 0; j < out.length && !shut; j += 4) {
      const X = out[j] * Q, Z = out[j + 1] * Q, H2 = out[j + 2] / 1000;
      if (Math.abs(X - x) > 8 || Math.abs(Z - z) > 8 || turned(h - H2) < 0.3) continue;
      for (let a = -1.5; a <= 1.5; a += 1.5) for (let b = -1.5; b <= 1.5; b += 1.5) if (Math.hypot(x + Math.cos(h) * a - X - Math.cos(H2) * b, z + Math.sin(h) * a - Z - Math.sin(H2) * b) < 4.7) shut = true;
    }
    if (!shut) out.push(S[k], S[k + 1], S[k + 2], S[k + 3]);
  }
  return out;
}

/** How far it is from here to the nearest kerb. */
function toKerb(c, [x, , z], best = 99) {
  const K = c.s.kerb || NONE;
  for (let k = 0; k < K.length; k += 4) {
    const ax = K[k] * Q - x, az = K[k + 1] * Q - z, bx = K[k + 2] * Q - x, bz = K[k + 3] * Q - z;
    if (Math.min(ax, bx) < best && Math.max(ax, bx) > -best && Math.min(az, bz) < best && Math.max(az, bz) > -best) best = Math.min(best, beside([0, 0], [ax, az], [bx, bz]));
  }
  return best;
}
/** The map hung its lamps on walls of seven metres and more, and some of those houses are lower by now. How much lower the lamp at this place has to hang. */
function lower(c, x, z, ox, oz) {
  const here = c.list.filter((b) => b.rings[0].some((a, i) => beside([x, z], a, b.rings[0][(i + 1) % b.rings[0].length]) < 0.3)), y = H(ox + x, oz + z) + KERB;
  return here.length ? Math.max(0, 5.75 - Math.max(...here.map((b) => (layout(b, ox, oz), b.top + (b.style === 6 ? 0 : b.parapet) - y)))) : 0; // else the house is in the next piece
}

/** The street lamps, as numbers in c.s.lamps: those on posts, and those on walls with how much lower each has to hang. */
function lampsOf(c, ox, oz) {
  const A = c.s.lamps || NONE, posts = [], arms = [];
  for (let k = 0; k < A.length; k += 4) {
    if (A[k + 3] !== 2) { posts.push(k); continue; }
    const less = lower(c, A[k] * Q, A[k + 1] * Q, ox, oz);
    if (less < 2.6) arms.push([k, less]); // and what is left of a ruin has none
  }
  return { posts, arms };
}
function signalsOf(c, ox, oz) {
  const G = c.s.signals || NONE, U = c.s.signalUp || NONE, low = G.length / 5 - U.length;
  const signals = [];
  for (let k = 0; k < G.length; k += 5) {
    const x = G[k] * Q, z = G[k + 1] * Q;
    signals.push([x, H(ox + x, oz + z) + (k / 5 < low ? KERB : U[k / 5 - low] / 100), z, G[k + 2] / 1000, G[k + 3], G[k + 4] & 3, G[k + 4] & 4, (G[k + 4] >> 3) / 4]); // see tools/chunk-worker.mjs
  }
  return signals;
}

/** How the k-th of the parked cars stands: which way is up for it, and how high. */
function stance(S, k, ox, oz) {
  const x = ox + S[k] * Q, z = oz + S[k + 1] * Q, n = groundNormal(x, z), half = up(S[k + 3]);
  return [half ? leaning(S[k + 2] / 1000, n) : n, H(x, z) + (half ? RISE : 0)];
}

/** What stands along a street as one sees it from further away than its details reach (city.js): a box for every car at the kerb, every post and
    every arm. And where light comes from, which is seen from furthest of all.
    boxes: their matrices, in the order in which count says how many there are of each. ids: the cars, for their paint. */
function afar(c, ox, oz) {
  const groups = { cars: [], cabins: [], scooters: [], posts: [], heads: [], bins: [] }, lights = [], ids = [];
  /** x, z: its middle. y: its foot. long: along the heading. */
  const box = (group, x, y, z, heading, long, high, wide, n) => {
    const m = new Float32Array(16);
    matrix(m, 0, x, y, z, heading, 1, n);
    for (let i = 0; i < 3; i++) (m[i] *= long), (m[4 + i] *= high), (m[8 + i] *= wide);
    groups[group].push(m);
  };
  const S = roomy(c.s.cars || NONE);
  for (let k = 0; k < S.length; k += 4) {
    const x = S[k] * Q, z = S[k + 1] * Q, a = S[k + 2] / 1000, kind = S[k + 3] % 10, van = kind > 8, long = van ? 5 : kind < 6 ? 4.6 : 4, [n, y] = stance(S, k, ox, oz), low = van ? 1.05 : 0.72;
    box('cars', x + n[0] * 0.25, y + 0.25, z + n[2] * 0.25, a, long, low, 1.78, n);
    box('cabins', x - Math.cos(a) * 0.25, y + 0.25 + low, z - Math.sin(a) * 0.25, a, long * (van ? 0.8 : 0.52), van ? 0.75 : 0.5, 1.5, n);
    ids.push(S[k + 3]);
  }
  const T = c.s.stuff || NONE;
  for (let k = 0; k < T.length; k += 4) if (T[k + 3] === 0) box('scooters', T[k] * Q, H(ox + T[k] * Q, oz + T[k + 1] * Q) + KERB + 0.15, T[k + 1] * Q, T[k + 2] / 1000, 1.6, 0.75, 0.35);
  for (const [x, z, a] of c.bins) box('bins', x, H(ox + x, oz + z) + 0.1, z, a, 1.26, 1.1, 0.9);
  const { posts, arms } = lampsOf(c, ox, oz), A = c.s.lamps;
  for (const k of posts) {
    const x = A[k] * Q, z = A[k + 1] * Q, y = H(ox + x, oz + z) + (A[k + 3] > 9 ? (A[k + 3] - 10) * Q : KERB), a = A[k + 2] / 1000, s = A[k + 3] ? 1.25 : 1, cs = Math.cos(a), sn = Math.sin(a);
    box('posts', x, y, z, a, 0.13 * s, 7 * s, 0.13 * s);
    box('posts', x + cs * s, y + 7.08 * s, z + sn * s, a, 2.1 * s, 0.1 * s, 0.15 * s);
    lights.push(x + cs * 1.8 * s, y, z + sn * 1.8 * s, ...streetLight(x, z, s > 1));
  }
  for (const [k, less] of arms) {
    const x = A[k] * Q, z = A[k + 1] * Q, y = H(ox + x, oz + z) + KERB - less, a = A[k + 2] / 1000, cs = Math.cos(a), sn = Math.sin(a);
    box('posts', x + cs * 0.95, y + 5.63, z + sn * 0.95, a, 1.9, 0.1, 0.12);
    lights.push(x + cs * 1.75, y, z + sn * 1.75, ...WALL_LIGHT);
  }
  if (!FEW) for (const { x, z } of polesIn(ox, oz)) box('posts', x - ox, H(x, z) + KERB, z - oz, 0, 0.2, 7.9, 0.2);
  for (const [x, y, z, ...light] of fromSites('masts').flatMap((f) => f(ox, oz, H))) box('posts', x, y, z, 0, 0.36, MAST, 0.36), box('posts', x, y + MAST - 0.5, z, 0, 3.8, 0.7, 1.5), lights.push(x, y, z, ...light);
  const signals = signalsOf(c, ox, oz);
  for (const [x, y, z, a, , , bare, arm] of signals) {
    const cs = Math.cos(a), sn = Math.sin(a), head = (x, y, z) => box('heads', x + cs * 0.24, y + 2.48, z + sn * 0.24, a, 0.3, 0.94, 0.33);
    if (!bare) box('posts', x, y, z, a, 0.13, arm ? 5.9 : 3.48, 0.13);
    head(x, y, z);
    if (!arm) continue;
    box('posts', x - (sn * arm) / 2, y + 5.67, z + (cs * arm) / 2, a, 0.1, 0.1, arm);
    head(x - sn * (arm - 0.1), y + 2.34, z + cs * (arm - 0.1)); // as in props.js: signalGeometry
  }
  const all = Object.values(groups).flat(), boxes = new Float32Array(all.length * 16);
  all.forEach((m, n) => boxes.set(m, n * 16));
  return { boxes, count: Object.values(groups).map((g) => g.length), ids: Uint16Array.from(ids), lights: Float32Array.from(lights), signals };
}

function detail(c, i, j) {
  const ox = X0 + i * CHUNK, oz = Z0 + j * CHUNK;
  const P = new Props(), shops = fronts(c, ox, oz), grills = [];
  for (const { s: { W }, k, x, z, n } of NEW ? spits(shops, (x, z) => H(ox + x, oz + z)) : []) grills.push(ox + x, oz + z, ...n), (W.b.spits ??= new Set()).add(W.i * 50 + k); // no table stands there
  for (const [x, z, , size, q] of planted(c)) {
    const y = H(ox + x, oz + z) + KERB - 0.3 * size; // the picture is a round bush, and this one grows out of the ground
    for (let k = 0; k < 3; k++) {
      const t = q * 30 + k * 1.05, dx = Math.cos(t) * size, dz = Math.sin(t) * size, top = y + 1.9 * size;
      P.quad([x - dx, y, z - dz], [x + dx, y, z + dz], [x + dx, top, z + dz], [x - dx, top, z - dz], [0, 1, 0], L.plant, [0xbccbaa, 0x9db08a, 0xadbe9a][k]);
    }
  }
  for (const b of eachBuilding(c)) {
    if (b.style === 6) continue;
    layout(b, ox, oz);
    facadeProps(P, b, ox, oz, c);
  }
  for (const b of c.list) if (b.style !== 6) sideWalls(P, b, c.list, FINE, b.q === EXARCHIA && roller);
  for (const [x, z, ang, wide] of c.kiosks) periptero(P, L, x * Q, H(ox + x * Q, oz + z * Q) + KERB, z * Q, ang / 1000, wide / 100, rnd(x, z, 7));
  const F = c.s.fences || NONE;
  for (let k = 0; k < F.length; k += 6) {
    // a gate between two posts: iron bars, shut
    if (!F[k + 5]) continue;
    const [ax, az, bx, bz] = [F[k], F[k + 1], F[k + 2], F[k + 3]].map((v) => v * Q), l = Math.hypot(bx - ax, bz - az), r = [(bx - ax) / l, (bz - az) / l], n = [-r[1], r[0]];
    for (const [x, z] of [[ax, az], [bx, bz]]) P.box([x, H(ox + x, oz + z) + KERB - 0.3, z], r, n, 0.3, 0.3, 3.4, L.plain, 0xe6d9c0), P.box([x, H(ox + x, oz + z) + KERB + 3.1, z], r, n, 0.38, 0.38, 0.18, L.plain, 0xf2eee4);
    const y = Math.max(H(ox + ax, oz + az), H(ox + bx, oz + bz)) + KERB + 0.1;
    P.quad([ax, y, az], [bx, y, bz], [bx, y + 2.3, bz], [ax, y + 2.3, az], [n[0], 0, n[1]], L.bars, 0x24282a, l / 1.6, 1);
  }
  const S0 = c.s.stuff || NONE, scoot = [];
  for (let k = 0; k < S0.length; k += 4) {
    const x = S0[k] * Q, z = S0[k + 1] * Q, a = S0[k + 2] / 1000, type = S0[k + 3], y = H(ox + x, oz + z) + KERB;
    if (type === 0) scoot.push([x, y, z, a, k]);
    else furniture(P, type, x, y, z, a, rnd(S0[k], S0[k + 1], 3), ox, oz, type === 1 && free(S0, k));
  }
  const scooters = new Float32Array(scoot.length * 16);
  scoot.forEach(([x, y, z, a, k], n) => matrix(scooters, n * 16, x, y, z, a + (k % 8 < 4 ? 0 : Math.PI), 1, groundNormal(ox + x, oz + z)));
  // round things to walk and drive around
  const spots = [], girth = [0.45, 0.65, 0.65, 0.6, 1.0, 0.7, 0.12, 0.22, 0.2];
  for (let k = 0; k < S0.length; k += 4) spots.push(ox + S0[k] * Q, oz + S0[k + 1] * Q, girth[S0[k + 3]]);
  for (const k of c.kiosks) spots.push(ox + k[0] * Q, oz + k[1] * Q, 2.1);
  for (const [x, z, a, look, ...sides] of c.bins) {
    furniture(P, 1, x, H(ox + x, oz + z), z, a, look, ox, oz, sides);
    spots.push(ox + x, oz + z, kerbs.GIRTH);
  }
  // light spilling from kiosks and lit shops, and (stops.js) bus shelters: x, y, z, reach, colour
  const glows = [];
  for (const [x, z] of c.kiosks) glows.push(x * Q, H(ox + x * Q, oz + z * Q) + KERB, z * Q, 3.6, 4.6, 4.5, 3.9);
  for (let k = 0; k < S0.length; k += 4) if (S0[k + 3] === 8) glows.push(S0[k] * Q, H(ox + S0[k] * Q, oz + S0[k + 1] * Q) + KERB, S0[k + 1] * Q, 3.7, 4.6, 3.4, 2.1);
  const stops = busStops(P, L, c.halts, (x, z) => H(ox + x, oz + z) + KERB, ox, oz, spots, glows);
  for (const s of shops) {
    if (s.cinema && s.lit) {
      const [px, pz] = s.at((s.u0 + s.u1) / 2, 1.6);
      glows.push(px, H(ox + px, oz + pz) + KERB, pz, 5.2, 4.6, 3.5, 2.1);
      continue;
    }
    if (s.inside) {
      for (const [u, o, v, ...light] of s.room.glows(s)) { const [px, pz] = s.at(u, o); glows.push(px, s.y + v, pz, ...light); }
      for (const [u, o, wide] of s.room.spots || []) { const [px, pz] = s.at(u, o); spots.push(ox + px, oz + pz, wide); }
      continue;
    }
    const t = s.lit ? s.dice(31) : 1;
    if (t > (s.name === undefined ? 0.5 : 0.9)) continue;
    const [px, pz] = s.at((s.u0 + s.u1) / 2, 1.4);
    glows.push(px, H(ox + px, oz + pz) + KERB, pz, Math.min(3.4, 1.8 + (s.u1 - s.u0) / 5), ...(t < 0.3 ? [2.1, 1.55, 0.95] : [1.5, 1.7, 1.8]));
  }
  for (const own of [yards.build, metro.build, hedges, ...fromSites('build')].map((f) => f(P, i, j, H, FINE, c.s.quay))) glows.push(...own.glows), spots.push(...own.spots);
  const WR = c.s.wires || NONE, more = poles(P, c.list, ox, oz, (x, z) => H(x, z) + KERB, FINE, FEW), wires = new Float32Array(WR.length + more.length);
  wires.set(more, WR.length);
  for (let k = 0; k < WR.length; k += 3) {
    wires[k] = WR[k] * Q;
    wires[k + 1] = H(ox + WR[k] * Q, oz + WR[k + 1] * Q) + WR[k + 2] / 10;
    wires[k + 2] = WR[k + 1] * Q;
  }
  roofNames(P, c.list, L);
  const signs = signsMesh(c, ox, oz, P, shops);
  const S = roomy(c.s.cars || NONE);
  const kinds = [[], [], []];
  const solid = [];
  for (let k = 0; k < S.length; k += 4) {
    const v = S[k + 3];
    kinds[v % 10 < 6 ? 0 : v % 10 < 9 ? 1 : 2].push(k);
    solid.push(ox + S[k] * Q, oz + S[k + 1] * Q, S[k + 2] / 1000);
  }
  const cars = kinds.map((list, kind) => {
    const m = new Float32Array(list.length * 16), v = new Uint16Array(list.length);
    list.forEach((k, n) => {
      const x = S[k] * Q, z = S[k + 1] * Q;
      const [lean, y] = stance(S, k, ox, oz);
      matrix(m, n * 16, x, y, z, S[k + 2] / 1000, 1, lean);
      v[n] = S[k + 3];
    });
    return { m, v };
  });
  const A = c.s.lamps || NONE, { posts, arms } = lampsOf(c, ox, oz), lamps = new Float32Array(posts.length * 16), brackets = new Float32Array(arms.length * 16);
  posts.forEach((k, n) => {
    const x = A[k] * Q, z = A[k + 1] * Q;
    matrix(lamps, n * 16, x, H(ox + x, oz + z) + (A[k + 3] > 9 ? (A[k + 3] - 10) * Q : KERB), z, A[k + 2] / 1000, A[k + 3] ? 1.25 : 1); // from 10 on: so high up, on the wall of a bridge
  });
  // lamps on the walls of narrow streets
  arms.forEach(([k, less], n) => {
    const x = A[k] * Q, z = A[k + 1] * Q, a = A[k + 2] / 1000, px = x + Math.cos(a) * 1.75, pz = z + Math.sin(a) * 1.75;
    matrix(brackets, n * 16, x, H(ox + x, oz + z) + KERB - less, z, a, 1);
    glows.push(px, H(ox + px, oz + pz), pz, ...WALL_LIGHT);
  });
  const places = (of) => Float32Array.from(NEW ? of(shops).flatMap(([x, z, ...n]) => [ox + x, oz + z, ...n]) : []);
  const litter = NEW ? streetLitter(c, ox, oz, P, solid.map((v, k) => v - (k % 3 === 0 ? ox : k % 3 === 1 ? oz : 0)), shops) : null;
  return {
    litter,
    props: P.mesh(),
    glows, spots: Float32Array.from(spots), scooters, wires, signs, stops, cars, lamps, brackets, signals: signalsOf(c, ox, oz), solid: Float32Array.from(solid), doors: Float32Array.from(P.doors), seats: Float32Array.from(P.seats), grills: Float32Array.from(grills), cafes: places(cafes), hatches: places(hatches),
  };
}

function transfers(o, out = []) {
  if (!o || typeof o !== 'object') return out;
  if (ArrayBuffer.isView(o)) {
    if (!out.includes(o.buffer)) out.push(o.buffer);
  } else if (o instanceof ImageBitmap) out.push(o);
  else for (const v of Object.values(o)) transfers(v, out);
  return out;
}

const heights = (b) => Float32Array.from(new Int16Array(b), (h) => h / 10);
let there = null; // how high the ground is in the south, while that is here
let told = 0; // which way to the server the page last told us of
let letters = null, written; // when the letters for the signs are here, or nobody waits for them any longer
/** What city.js asks for. post(message, what goes along instead of being copied): the answer. */
export async function work(data, post) {
  if (data.type === 'init') {
    const here = makeHeight(heights(data.height));
    H = (x, z) => (!there || central(x, z) ? here(x, z) : there(x, z));
    NEW = data.look;
    FINE = !!data.fine;
    FEW = !!data.few;
    SQUARES = data.squares || 1;
    SUMMER = !!data.summer;
    if (data.letters) letters = new Promise((ok) => ((written = ok), setTimeout(ok, 6000)));
    return post({ up: true });
  }
  if (data.type === 'letters') return openLetters(data.data).catch(() => {}).then(written);
  if (data.type === 'south') return void (there = data.height && makeHeight(heights(data.height), SOUTH));
  const { i, j, type, from, way = 0 } = data;
  if (way !== told) arriving.way = told = way;
  try {
    const c = await load(i, j, from);
    if (type !== 'base') await letters;
    const r = type === 'base' ? base(c, i, j) : detail(c, i, j);
    c.list = null;
    post({ i, j, type, from, r }, transfers(r));
  } catch (e) {
    post({ i, j, type, from, error: `${e?.message || e}\n${e?.stack || ''}` }); // Safari's stack does not say what went wrong
  }
}
// Where no worker starts, the page calls work() by itself.
if (typeof WorkerGlobalScope !== 'undefined') self.onmessage = ({ data }) => work(data, (m, along) => self.postMessage(m, along));
