// Turns raw OpenStreetMap + elevation data into game-ready files in public/map/.
//   height.bin        Int16 terrain grid (dm)
//   graph.json        drivable road graph with street names
//   places.json       real street addresses and landmarks passengers can ask for
//   stops.json        bus stops on streets one can drive along: [edge, side (1 = on the right for who goes along it, -1 = on the left), dm along it, x dm, z dm, has a shelter, name, lines]; * is a trolleybus
//   c/<cx>_<cz>.bin   one 250 m chunk: surfaces, kerbs, buildings, trees, cars, signs
// With --south the same for the southern suburbs, into public/south/: only what the centre does not have. See south.mjs.
// With CITY_ID=thessaloniki another city, from data/raw/thessaloniki/ into public/thessaloniki/map/: one sheet, with the sea in it. What the tools know about a city: cities/.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import pngjs from 'pngjs';
import { Decks, liftAt, onLevel } from '../src/game/decks.js';
import { crossings, floorOf, lift } from './bridges.mjs';
import { lampsOf } from './decks.mjs';
import { gentle, streetsOf } from './gentle.mjs';
import * as G from './geo.mjs';
import { landmarks as modelled, MODELLED } from './landmarks.mjs';
import { famous as recognisable } from './famous.mjs';
import { BERTHS, SEASIDE } from './seaside.mjs';
import { boats } from './boats.mjs';
import { busLanes, dieOf, row, rowKind, treeKind, treeOf } from './streets.mjs';
import { corrected, sort } from './known.mjs';
import { floors, old as ancient, tall } from './floors.mjs';
import { lights } from './lights.mjs';
import { middle, spared } from './middle.mjs';
import { passable } from './passable.mjs';
import { unmapped } from './unmapped.mjs';
import { greenery, infill, kindAt } from './infill.mjs';
import { churches } from './churches.mjs';
import { signs, SPEED } from './signs.mjs';
import { delta, forWorker, onRamp } from './delta.mjs';
import { corners } from './kiosks.mjs';
import { segDist, walls } from './cemetery.mjs';
import { PLACE } from './cities/index.mjs';
import { CEILING, sand, sea, shore, soak, water as waters } from './coast.mjs';
import { covered, finish as metro, gone, open as cuttings, railway, stations, unnamed } from './rail.mjs';
import { southern, tram } from './tram.mjs';
import { lay } from '../src/game/tram.js';
import { Nav, ZEBRA } from '../src/game/nav.js';
import { beside, number, places, stops } from './stops.mjs';
import * as S from './south.mjs';
import { segments, wild, within } from './wild.mjs';
import { PORT, quarter } from '../src/world/quarters.js';
import { CITY } from '#here';

const SOUTH = process.argv.includes('--south'), RAW = path.resolve('data/raw', CITY.files), RAWS = SOUTH ? [RAW, path.join(RAW, 'south')] : [RAW];
if (SOUTH && !G.SOUTH) throw new Error(`${CITY.id} has no south`);
/** Is there a sea on this sheet: then its small streets go down the middle, its bridges are up from the start, and empty land is a field. The centre of Athens is older than all that. */
const SEA = SOUTH || !G.SOUTH;
const OUT = path.resolve(process.env.MAP_OUT || (SOUTH ? 'public/south' : `public/${CITY.files}map`));
const MAP = path.resolve('public/map'), was = (f) => JSON.parse(fs.readFileSync(path.join(MAP, f), 'utf8')); // the centre, as players have it
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);

// ---------------------------------------------------------------- load
const els = new Map();
const tiles = RAWS.flatMap((dir) => fs.readdirSync(dir).filter((f) => /^tile_(\w_)?\d_\d\.json$/.test(f)).map((f) => path.join(dir, f)));
for (const f of tiles)
  for (const e of JSON.parse(fs.readFileSync(f, 'utf8')).elements) if (!SOUTH || !els.has(e.type[0] + e.id)) els.set(e.type[0] + e.id, e); // the centre's own first
/** Something that was asked for in one go, for every part of the map. */
const asked = (f) => {
  const all = new Map();
  for (const dir of RAWS) if (fs.existsSync(path.join(dir, f))) for (const e of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).elements) if (!SOUTH || !all.has(e.type + e.id)) all.set(e.type + e.id, e);
  return [...all.values()];
};
// what the first download of Athens did not ask for (see fetch-osm.mjs): the outlines of three cemeteries, and what stands beside the streets
if (CITY.id === 'athens') {
  const { elements, nodes } = JSON.parse(fs.readFileSync(new URL('./osm-extra.json', import.meta.url), 'utf8'));
  for (const [what, list] of Object.entries(nodes)) {
    const [kind, value] = what.split('=');
    for (const [id, lat, lon, dir] of list)
      elements.push({ type: 'node', id, lat, lon, tags: { ...(value ? { traffic_sign: kind, maxspeed: value } : { highway: kind }), ...(kind === 'crossing' && { crossing: 'marked' }), ...(dir && { direction: dir > 0 ? 'forward' : 'backward' }) } });
  }
  for (const e of elements) if (!els.has(e.type[0] + e.id)) els.set(e.type[0] + e.id, e);
}
log(`${tiles.length} tiles, ${els.size} elements`);
const P = (p) => [G.toX(p.lon), G.toZ(p.lat)];

// Joins way fragments into closed rings.
function stitch(parts) {
  const segs = parts.map((g) => g.map((p) => [p.lon, p.lat]));
  const key = (p) => p[0].toFixed(7) + ',' + p[1].toFixed(7);
  const rings = [];
  while (segs.length) {
    let ring = segs.shift();
    let grew = true;
    while (key(ring[0]) !== key(ring[ring.length - 1]) && grew) {
      grew = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i], end = key(ring[ring.length - 1]);
        if (key(s[0]) === end) ring = ring.concat(s.slice(1));
        else if (key(s[s.length - 1]) === end) ring = ring.concat(s.slice(0, -1).reverse());
        else continue;
        segs.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring.length > 3 && key(ring[0]) === key(ring[ring.length - 1]))
      rings.push(ring.slice(0, -1).map(([lon, lat]) => [G.toX(lon), G.toZ(lat)]));
  }
  return rings;
}
const boundaryRel = JSON.parse(fs.readFileSync(path.join(RAW, 'boundary.json'), 'utf8')).elements[0]; // Athens itself, or the first town of several
const boundary = stitch(boundaryRel.members.filter((m) => m.type === 'way' && m.role === 'outer').map((m) => m.geometry))
  .sort((a, b) => Math.abs(G.ringArea(b)) - Math.abs(G.ringArea(a)))[0];
log('municipality area km2', (Math.abs(G.ringArea(boundary)) / 1e6).toFixed(2));
const GRID = SOUTH ? S.WHOLE : G.CENTRE, { x0: GX, z0: GZ, nx: HNX, nz: HNZ } = GRID;
/** Which chunks are made. */
const made = SOUTH ? S.ours : (i, j) => i >= 0 && j >= 0 && i < G.NCX && j < G.NCZ;
const chunkOf = (x, z) => [Math.floor((x - G.X0) / G.CHUNK), Math.floor((z - G.Z0) / G.CHUNK)];
const coast = SEA && sea(RAWS.at(-1), P);

// ---------------------------------------------------------------- terrain
const Z = 13;
const dem = new Map();
const GROUND = path.join(RAW, 'ground.bin'), bare = !SOUTH && fs.existsSync(GROUND) && new Float32Array(new Uint8Array(fs.readFileSync(GROUND)).buffer); // already on our grid, and without the roofs: tools/planet/heights.py
for (const f of bare ? [] : fs.readdirSync(path.join(RAW, 'dem'))) {
  const [, x, y] = f.match(/^13_(\d+)_(\d+)\.png$/) || [];
  if (x) dem.set(x + '_' + y, pngjs.PNG.sync.read(fs.readFileSync(path.join(RAW, 'dem', f))));
}
function demAt(lon, lat) {
  const n = 256 * 2 ** Z;
  const r = (lat * Math.PI) / 180;
  const px = ((lon + 180) / 360) * n - 0.5;
  const py = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n - 0.5;
  const get = (i, j) => {
    const t = dem.get((i >> 8) + '_' + (j >> 8));
    if (!t && SOUTH) return 0; // the corner that belongs to neither sheet
    if (!t) throw new Error(`no DEM tile for ${lon},${lat}`);
    const o = ((j & 255) * 256 + (i & 255)) * 4;
    return t.data[o] * 256 + t.data[o + 1] + t.data[o + 2] / 256 - 32768;
  };
  const i = Math.floor(px), j = Math.floor(py), u = px - i, v = py - j;
  return (get(i, j) * (1 - u) + get(i + 1, j) * u) * (1 - v) + (get(i, j + 1) * (1 - u) + get(i + 1, j + 1) * u) * v;
}
const N = HNX * HNZ;
const raw = new Float32Array(N), wet = SEA && soak(coast, GRID);
for (let j = 0; j < HNZ; j++)
  for (let i = 0; i < HNX; i++) raw[j * HNX + i] = bare ? bare[j * HNX + i] : demAt(G.toLon(GX + i * G.CELL), G.toLat(GZ + j * G.CELL));
function blur(src, sigma) {
  if (!wet) return blurred(src, sigma);
  // only the land counts, and it goes on a little into the sea, so that a quay is as high as what lies behind it
  const a = blurred(src.map((v, k) => (wet[k] ? 0 : v)), sigma), b = blurred(Float32Array.from(wet, (w) => +!w), sigma);
  return a.map((v, k) => (b[k] > 1e-3 ? v / b[k] : 0));
}
function blurred(src, sigma) {
  const r = Math.ceil(sigma * 3);
  const k = [];
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  const pass = (s, dx, dz) => {
    const o = new Float32Array(N);
    for (let j = 0; j < HNZ; j++)
      for (let i = 0; i < HNX; i++) {
        let a = 0;
        for (let q = -r; q <= r; q++) {
          const ii = Math.min(Math.max(i + q * dx, 0), HNX - 1);
          const jj = Math.min(Math.max(j + q * dz, 0), HNZ - 1);
          a += s[jj * HNX + ii] * k[q + r];
        }
        o[j * HNX + i] = a / sum;
      }
    return o;
  };
  return pass(pass(src, 1, 0), 0, 1);
}
// The source is a surface model, so rooftops make flat districts lumpy. Smooth hard
// where the land is flat and lightly on real hills (Lycabettus, Acropolis).
const soft = blur(raw, 3.2);
const fine = blur(raw, 0.55);
const heights = new Float32Array(N);
for (let j = 0; j < HNZ; j++)
  for (let i = 0; i < HNX; i++) {
    const k = j * HNX + i;
    const gx = soft[j * HNX + Math.min(i + 1, HNX - 1)] - soft[j * HNX + Math.max(i - 1, 0)];
    const gz = soft[Math.min(j + 1, HNZ - 1) * HNX + i] - soft[Math.max(j - 1, 0) * HNX + i];
    const slope = Math.hypot(gx, gz) / (2 * G.CELL);
    let t = Math.min(Math.max((slope - 0.1) / 0.18, 0), 1);
    t = t * t * (3 - 2 * t);
    heights[k] = Math.round((soft[k] * (1 - t) + fine[k] * t) * 10) / 10;
  }
PLACE.land(heights, GRID);
if (SEA) shore(heights, { grid: GRID, wet, coast, mounds: PLACE.mounds, flats: PLACE.flats, ...(SOUTH && { inland: CEILING }) });
if (SOUTH) S.meet(heights, GRID, new Int16Array(fs.readFileSync(path.join(MAP, 'height.bin')).buffer.slice(0)));
else heights.forEach((h, k) => (heights[k] = Math.round(h * 10) / 10));
if (SEA) sand(heights, { grid: GRID, wet, coast });
const H = G.makeHeight(heights, GRID);
log('terrain:', PLACE.peaks.map(([name, lat, lon]) => `${name} ${H(G.toX(lon), G.toZ(lat)).toFixed(0)} m`).join(', '));

// ---------------------------------------------------------------- buildings
const NO_WALLS = new Set(['roof', 'column', 'ruins', 'construction', 'greenhouse', 'no', 'carport', 'canopy', 'ship', 'submarine']);
const buildings = [], kiosks = [], GONE = gone(PLACE.metro);
// an outline with roofs over a road in it: the parts of it that have walls, each a building with the tags of the whole
const walled = (e) => PLACE.walled?.[e.type[0] + e.id]?.map((id) => ({ ...els.get(id), tags: e.tags })) || [e];
for (const e of [...els.values()].flatMap(walled)) {
  const t = e.tags || {};
  if (!t.building || e.type === 'node' || NO_WALLS.has(t.building) || GONE.has(e.type[0] + e.id) || PLACE.sunk?.(t)) continue;
  if (PLACE.unbuilt.test(t.name || '') && !t.shop && t.tourism !== 'hotel') continue; // custom models
  let rings;
  if (e.type === 'way') {
    if (!e.geometry || e.geometry.length < 4) continue;
    rings = [e.geometry.slice(0, -1).map(P)];
  } else {
    const ways = (e.members || []).filter((m) => m.type === 'way' && m.geometry);
    const outer = stitch(ways.filter((m) => m.role !== 'inner').map((m) => m.geometry));
    const inner = stitch(ways.filter((m) => m.role === 'inner').map((m) => m.geometry));
    if (!outer.length) continue;
    outer.sort((a, b) => Math.abs(G.ringArea(b)) - Math.abs(G.ringArea(a)));
    rings = [outer[0], ...inner.filter((r) => G.pointInRing(r[0][0], r[0][1], outer[0]))];
  }
  rings = rings.map(PLACE.round ? G.tidyRing : G.cleanRing).filter((r) => r.length >= 3);
  if (!rings.length) continue;
  const area = Math.abs(G.ringArea(rings[0]));
  if (area < 9 || rings[0].length > 400) continue;
  if ((t.building === 'kiosk' || t.shop === 'kiosk') && area < 48) {
    // a periptero, not a house: keep its place, size and direction
    const r = rings[0], cx = r.reduce((s, p) => s + p[0], 0) / r.length, cz = r.reduce((s, p) => s + p[1], 0) / r.length;
    let best = 0, a = 0;
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l > best) (best = l), (a = Math.atan2(q[1] - p[1], q[0] - p[0]));
    });
    kiosks.push({ x: cx, z: cz, name: '', kind: 3, a, w: Math.min(Math.max(best, 2.4), 4.6) });
    continue;
  }
  // Outer ring has positive (x,z) shoelace area, so outward normal = (dz, -dx); holes are reversed.
  rings = rings.map((r, i) => (G.ringArea(r) > 0 === (i === 0) ? r : r.slice().reverse()));
  let cx = 0, cz = 0;
  for (const p of rings[0]) (cx += p[0]), (cz += p[1]);
  cx /= rings[0].length;
  cz /= rings[0].length;
  const seed = Number(e.id % 32749);
  const r1 = G.rnd(seed, 1);
  // style: 0 apartment block, 1 neoclassical / old house, 2 office, 3 industrial, 4 church, 5 public
  const b = t.building;
  let style = 0;
  if (/^(church|chapel|cathedral|monastery)$/.test(b) || t.amenity === 'place_of_worship') style = 4;
  else if (/^(industrial|warehouse|garage|garages|hangar|shed|service|train_station)$/.test(b)) style = 3;
  else if (/^(office|commercial|hotel|retail)$/.test(b) || t.tourism === 'hotel' || t.office) style = 2;
  else if (/^(school|university|hospital|public|civic|government|museum|college)$/.test(b) || t.tourism === 'museum') style = 5;
  if (style === 0 && PLACE.shed?.(cx, cz)) style = 3;
  const old = PLACE.old(cx, cz) || t.historic || ancient(cx, cz, seed);
  if (style === 0 && old && area < 420) style = 1;
  if (PLACE.grand(t.name || '', area, cx, cz, style, r1)) style = 7;
  let levels = parseFloat(t['building:levels']);
  let height = parseFloat(t.height);
  if (!(levels > 0 && levels < 40)) levels = floors({ cx, cz, area, seed, style, flats: /apartments|office|hotel/.test(b) });
  levels = Math.max(1, Math.round(levels));
  if (PLACE.low(cx, cz)) (levels = 1), (height = NaN);
  if (!(height > 2 && height < 130)) height = tall(levels, style);
  // what known.mjs corrects in the centre of Athens, whose map was out already
  const said = SEA && sort(t, area, seed);
  if (said) {
    const [s, lower] = corrected({ style, height }, t, said);
    style = s;
    if (lower) (height = lower), (levels = Math.max(1, Math.round((lower - 1) / 3.1)));
  }
  buildings.push({ id: e.type[0] + e.id, rings, cx, cz, area, seed, style, levels, height, name: t.name || '' });
}
log('buildings', buildings.length);
const bHash = new G.Hash(40);
for (const b of buildings) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const [x, z] of b.rings[0]) (x0 = Math.min(x0, x)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (z1 = Math.max(z1, z));
  b.bb = [x0, z0, x1, z1];
  bHash.insert(x0, z0, x1, z1, b);
}
const insideBuilding = (x, z, except) => {
  for (const b of bHash.query(x, z, x, z))
    if (b !== except && x >= b.bb[0] && x <= b.bb[2] && z >= b.bb[1] && z <= b.bb[3] && G.pointInRing(x, z, b.rings[0])) return b;
  return null;
};

// ---------------------------------------------------------------- roads -> graph
const CLASS = {
  motorway: [0, 6.5, 90], trunk: [0, 6.5, 80], primary: [1, 5.2, 60], secondary: [2, 4.6, 50], tertiary: [3, 4.0, 50],
  unclassified: [4, 3.4, 40], residential: [4, 3.4, 40], living_street: [5, 2.8, 20], service: [6, 2.2, 20], road: [4, 3.2, 40],
};
const ways = [];
const peds = [];
const spelt = (name = '') => PLACE.spelt?.[name.trim()] ?? name.trim(); // as it is written on the street
const nodeUse = new Map();
// streets that were widened on one side only: their corners go so many metres to the right, and with them what meets them there
const shifted = new Map();
for (const [id, { aside }] of Object.entries(PLACE.newer || {})) {
  const e = aside && els.get('w' + id), p = e && e.geometry.map(P);
  p?.forEach(([x, z], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; shifted.set(e.nodes[i], [x - ((b[1] - a[1]) / l) * aside, z + ((b[0] - a[0]) / l) * aside]); });
}
for (const e of els.values()) {
  const now = PLACE.newer?.[e.id], t = { ...e.tags, ...now?.tags };
  if (e.type !== 'way' || !t.highway || !e.geometry || !e.nodes) continue;
  const cls = CLASS[t.highway.replace(/_link$/, '')];
  const pts = e.geometry.map((g, i) => shifted.get(e.nodes[i]) || P(g));
  if (!cls) {
    if (/^(pedestrian|footway|path|steps|cycleway|track)$/.test(t.highway) && !/^(sidewalk|crossing)$/.test(t.footway || '') && t.tunnel !== 'yes' && t.indoor !== 'yes')
      peds.push({ pts, kind: t.highway, area: t.area === 'yes' && pts.length > 3, main: t.highway === 'pedestrian' || /asphalt|concrete|paving|paved/.test(t.surface || '') });
    continue;
  }
  if (t.area === 'yes' || t.tunnel === 'yes' && t.highway === 'service') continue;
  let one = /^(yes|1|true)$/.test(t.oneway || '') || t.junction === 'roundabout' || /motorway|trunk/.test(t.highway) && t.oneway !== 'no' ? 1 : 0;
  let nodes = e.nodes;
  let p = pts;
  if (t.oneway === '-1') {
    one = 1;
    nodes = nodes.slice().reverse();
    p = p.slice().reverse();
  }
  let lanes = parseInt(t.lanes) || 0;
  let hw = cls[1];
  if (lanes) hw = Math.max((lanes * 3.15 + (cls[0] >= 3 ? 2.2 : 0.8)) / 2, cls[0] >= 5 ? 2 : 2.9);
  else if (one && cls[0] <= 2) hw = 3.6;
  if (/_link$/.test(t.highway)) hw = Math.min(hw, 3);
  if (now?.hw) ({ hw } = now);
  const lined = lanes > 1 && cls[0] <= 2 && !!PLACE.lined?.test(spelt(t.name)); // as wide as two lanes, but cars stand along the kerb
  if (lined) lanes = one ? 1 : 2;
  ways.push({
    nodes, pts: p, cls: cls[0], speed: parseInt(t.maxspeed) || cls[2], hw, one, lanes, lined,
    name: spelt(t.name), en: PLACE.latin ? PLACE.latin(spelt(t.name), (t['name:en'] || t.int_name || '').trim()) : (t['name:en'] || t.int_name || '').trim(),
    tags: t,
    priv: /^(private|no)$/.test(t.access || t.motor_vehicle || ''), wire: t.trolley_wire === 'yes' ? 1 : 0, bus: t.oneway === '-1' ? 0 : busLanes(t),
  });
  nodes.forEach((n, i) => nodeUse.set(n, (nodeUse.get(n) || 0) + (i === 0 || i === nodes.length - 1 ? 2 : 1)));
}
let names = [['', '']];
const nameIdx = new Map([['', 0]]);
let gNodes = [];
const gNodeOf = new Map();
let edges = [];
const nodeId = (osm, p) => {
  let i = gNodeOf.get(osm);
  if (i === undefined) {
    i = gNodes.length;
    gNodeOf.set(osm, i);
    gNodes.push({ x: p[0], z: p[1], e: [] });
  }
  return i;
};
for (const w of ways) {
  let ni = nameIdx.get(w.name);
  if (ni === undefined) {
    ni = names.length;
    nameIdx.set(w.name, ni);
    names.push([w.name, w.en]);
  } else if (w.en && !names[ni][1]) names[ni][1] = w.en;
  let start = 0;
  for (let i = 1; i < w.nodes.length; i++) {
    if (nodeUse.get(w.nodes[i]) < 2 && i !== w.nodes.length - 1) continue;
    const pts = w.pts.slice(start, i + 1);
    let len = 0;
    for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    if (len > 0.3) {
      const a = nodeId(w.nodes[start], pts[0]), b = nodeId(w.nodes[i], pts[pts.length - 1]);
      const ed = { i: edges.length, a, b, pts, len, cls: w.cls, name: ni, one: w.one, lanes: w.lanes, hw: w.hw, speed: w.speed, priv: w.priv, wire: w.wire, bus: w.bus, lined: w.lined, tags: w.tags };
      edges.push(ed);
      gNodes[a].e.push(ed);
      gNodes[b].e.push(ed);
    }
    start = i;
  }
}
log('graph nodes', gNodes.length, 'edges', edges.length, 'km', (edges.reduce((s, e) => s + e.len, 0) / 1000).toFixed(0));

// Fit each road to the real gap between the buildings on both sides.
const KERB = 3.1, PLANTED = 1.7; // metres: half of a small street that has a row of parked cars, and a pavement with a tree on it
function along(pts, d) {
  for (let k = 1; k < pts.length; k++) {
    const dx = pts[k][0] - pts[k - 1][0], dz = pts[k][1] - pts[k - 1][1];
    const l = Math.hypot(dx, dz);
    if (d <= l || k === pts.length - 1) {
      const t = Math.min(d / (l || 1), 1);
      return [pts[k - 1][0] + dx * t, pts[k - 1][1] + dz * t, dx / (l || 1), dz / (l || 1)];
    }
    d -= l;
  }
}
/** trees: does a small street with room for it leave a pavement where a tree fits, and still cars along the kerb? */
function fit(e, trees = false) {
  const gaps = [], full = (e.full ??= e.hw); // as wide as such a street is where nothing is in the way
  const n = Math.max(2, Math.min(8, Math.round(e.len / 12)));
  for (let k = 0; k < n; k++) {
    const [x, z, dx, dz] = along(e.pts, (e.len * (k + 0.5)) / n);
    let gap = 14;
    for (const s of [-1, 1])
      for (let d = 1; d < gap; d += 0.4)
        if (insideBuilding(x - dz * d * s, z + dx * d * s)) {
          gap = d;
          break;
        }
    gaps.push(gap);
  }
  gaps.sort((a, b) => a - b);
  e.gap = gaps[Math.floor(gaps.length * 0.3)];
  const walk = e.cls >= 5 ? 0.3 : 1.3;
  let hw = Math.min(full, e.gap - walk);
  // A quiet street with room gets kerbside parking on both sides.
  if (!e.lanes && e.cls === 4 && e.gap > 7) hw = Math.min(4.3, e.gap - 2.2);
  else if (trees && e.cls === 4 && e.gap >= KERB + 1.2) hw = Math.max(KERB, e.lanes > 1 ? hw : Math.min(hw, e.gap - PLANTED));
  e.hw = Math.max(Math.round(hw * 10) / 10, e.cls >= 5 ? 1.8 : 2.4);
  e.walk = Math.min(Math.max(e.gap - e.hw, 1.2), e.cls <= 2 ? 3.6 : 2.4);
  // Along a motorway nobody walks, waits or leaves a scooter: there is a kerb, and then the grass
  if (PLACE.fast?.(e.tags || {})) (e.fast = true), (e.walk = 0.6);
  // Narrow one-way streets have cars left along the right-hand side, nearly everywhere: metres they take.
  e.park = e.one && !(e.lanes > 1) && !e.priv && e.cls >= 3 && e.cls <= 5 && e.hw >= 2.5 && e.hw < 3.1 && e.len > 18 && G.rnd(dieOf(names[e.name][0], e.name, e.i), 71) < 0.8 ? 1.9 : 0;
  if (e.lined && e.one && e.hw >= 3 && e.len > 18) e.park = 2;
}
for (const e of edges) fit(e);

// Largest strongly connected component: everywhere in it is reachable while obeying one-ways. Without the streets that leave the map (out): nobody is sent to where nothing is drawn.
function reachable() {
const out = gNodes.map(() => []);
const rev = gNodes.map(() => []);
for (const e of edges) {
  if (e.priv || e.out) continue;
  out[e.a].push(e.b);
  rev[e.b].push(e.a);
  if (!e.one) {
    out[e.b].push(e.a);
    rev[e.a].push(e.b);
  }
}
const flood = (adj, s) => {
  const seen = new Uint8Array(gNodes.length);
  const st = [s];
  seen[s] = 1;
  while (st.length) for (const v of adj[st.pop()]) if (!seen[v]) (seen[v] = 1), st.push(v);
  return seen;
};
let best = null, bestN = 0;
for (let s = 0; s < gNodes.length && bestN < gNodes.length * 0.4; s += 97) {
  const f = flood(out, s), r = flood(rev, s);
  let n = 0;
  const m = f.map((v, i) => (v && r[i] ? (n++, 1) : 0));
  if (n > bestN) (best = m), (bestN = n);
}
for (const e of edges) e.main = (!e.priv && !e.out && best[e.a] && best[e.b]) || e.wasMain ? 1 : 0;
log('connected nodes', bestN, 'of', gNodes.length);
}
reachable();

let eHash;
const hashEdges = () => {
  eHash = new G.Hash(50);
  for (const e of edges)
    for (let k = 1; k < e.pts.length; k++) {
      const [ax, az] = e.pts[k - 1], [bx, bz] = e.pts[k];
      eHash.insert(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), { e, k });
    }
};
hashEdges();
const LEVEL = 0.3; // metres from the ground: more is a bridge or an underpass, where nobody lives and no bus stops
const onGround = (e, k, t) => !e.up || Math.abs(liftAt(e, e.cum[k - 1] + (e.cum[k] - e.cum[k - 1]) * t)) < LEVEL;
function nearestEdge(x, z, R, ok) {
  let bd = R, hit = null;
  for (const s of eHash.query(x - R, z - R, x + R, z + R)) {
    if (ok && !ok(s.e)) continue;
    const [ax, az] = s.e.pts[s.k - 1], [bx, bz] = s.e.pts[s.k];
    const dx = bx - ax, dz = bz - az;
    const t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0), 1);
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < bd && onGround(s.e, s.k, t)) (bd = d), (hit = { e: s.e, k: s.k, t, d, x: ax + dx * t, z: az + dz * t });
  }
  return hit;
}

/** Metres from a place to the nearest kerb, less than nothing on the asphalt; 12 if none is near. */
const kerb = (x, z) => [...eHash.query(x - 12, z - 12, x + 12, z + 12)].reduce((m, { e, k }) => Math.min(m, segDist(x, z, e.pts[k - 1], e.pts[k]) - e.hw), 12);

// ---------------------------------------------------------------- traffic signals
for (const n of gNodes) n.deg = n.e.filter((e) => e.cls < 6).length;
const dm = (v) => Math.round(v * 10);
const graph = (sides) => ({
  names,
  nodes: gNodes.map((n) => (n.sig ? [dm(n.x), dm(n.z), n.cl, +n.axis.toFixed(2)] : [dm(n.x), dm(n.z)])),
  // a, b, class, name, oneway, half-width dm, speed, main, lanes, [x,z,...], pavement dm, parked cars dm, where people walk (see sides), bus lanes (see streets.mjs) plus 4 under trolley wires
  edges: edges.map((e) => [e.a, e.b, e.cls, e.name, e.one, dm(e.hw), e.speed, e.main, e.lanes, e.pts.flatMap((p) => [dm(p[0]), dm(p[1])]), dm(e.walk), dm(e.park), e.keeps ?? (sides?.[e.i] || 0), ...(e.bus || e.wire ? [e.bus + 4 * e.wire] : [])]),
  boundary: boundary.flatMap((p) => [dm(p[0]), dm(p[1])]),
  ...(trams && { tram: trams.data }),
});
let trams = null;
let nav = lights({ els, nodes: gNodes, edges, P, nearestEdge, graph, unlit: PLACE.unlit, log });
const base = SOUTH && was('graph.json');
if (SEA) {
  if (SOUTH) ({ names, nodes: gNodes, edges } = S.join({ base, names, nodes: gNodes, edges, log }));
  // the small streets that no other sheet has: into the middle between their houses, and then as wide as there is room now
  // Those round bridges, underpasses and tracks stay. So do the quays of the port: src/cities/athens/port.js knows where they are
  for (const e of edges) e.floor = floorOf(e.tags);
  const central = (e) => PLACE.central?.(names[e.name][0], e.one), old = SOUTH ? base.edges.length : 0, lines = asked('rail.json').filter((r) => r.geometry && /^(rail|tram|light_rail|subway)$/.test(r.tags?.railway) && !r.tags.tunnel && !r.tags.covered).map((r) => r.geometry.map(P)), near = spared(edges, crossings(edges), lines);
  const tied = new Set(edges.filter((e) => e.i < old || (e.cls <= 2 && !central(e)) || near.has(e) || (e.bus && !central(e)) || e.wire || /^(?!no$)./.test(e.tags.bridge || e.tags.tunnel || '') || +e.tags.layer || (SOUTH && (!e.pts.every((p) => S.isOurs(...p)) || (e.cls === 6 && e.pts.every((p) => quarter(...p) === PORT))))));
  const moved = middle({ nodes: gNodes, edges, houses: buildings, inside: insideBuilding, lines, still: (e) => tied.has(e), held: (i) => SOUTH && i < base.nodes.length });
  for (const e of edges) if (!tied.has(e)) fit(e, true);
  if (PLACE.passable) {
    const drawn = new Set(PLACE.landmarks.flatMap(([, ids]) => ids)), level = edges.filter((e) => !/^(?!no$)./.test(e.tags.bridge || e.tags.tunnel || '') && !+e.tags.layer), { streets, done } = passable({ edges: level, hash: bHash, at: insideBuilding, keep: (b) => drawn.has(b.id) });
    for (const [b, rings] of done) {
      if (rings) (b.rings = rings), (b.area = Math.abs(G.ringArea(rings[0])));
      else buildings.splice(buildings.indexOf(b), 1), bHash.remove(...b.bb, (v) => v === b);
    }
    for (const e of streets) fit(e, !tied.has(e));
    log('streets a cab could not get through', streets.size, 'houses cut back', done.size, 'gone', [...done.values()].filter((r) => !r).length);
  }
  log('forks of the coast road', delta(edges, gNodes, (e) => names[e.name][0]).length);
  log('streets moved to the middle', moved.size, 'of', edges.length - old);
  const drawn = SOUTH ? S.drawn : (x, z) => made(...chunkOf(x, z));
  for (const e of edges) e.out = !e.wasMain && !e.pts.every((p) => drawn(...p));
  reachable();
  nav = new Nav().read(graph());
}
hashEdges(); // some streets are in two now
const { want: signposts, zebras } = signs({ els, nodes: gNodes, edges, P, nearestEdge, log });
// the tram: where its tracks fit, and what waits for it
const rails = asked('rail.json'), HALTS = asked('stops.json');
if (!HALTS.length) log('no stops.json, so no bus stops: npm run fetch');
const alongside = { near: (x, z, R) => nav.hash.query(x - R, z - R, x + R, z + R), inB: insideBuilding, nodes: nav.nodes }, railLines = railway(rails, alongside), centreLines = railLines.length;
const onCentre = (x, z) => x > G.X0 + 10 && z > G.Z0 + 10 && x < G.X0 + G.NCX * G.CHUNK - 10 && z < G.Z0 + G.NCZ * G.CHUNK - 10;
if (SOUTH) railLines.push(...railway(rails, { ...alongside, on: (x, z) => !onCentre(x, z) && made(...S.chunkOf(x, z)) }));
trams = CITY.id === 'athens' ? tram(SOUTH ? JSON.parse(fs.readFileSync(path.join(RAW, 'rail.json'), 'utf8')).elements : rails, alongside) : null;
if (trams && !SOUTH) lay(trams.data, nav), log('tram', trams.data.lines.map((l) => `${l.to} ${l.stops.length} stops`).join(', '), 'tracks moved by up to', trams.moved.toFixed(1), 'm');
/** Where one road runs over another, or over the tram. The streets of the centre of Athens stay as they are. */
const raise = (tracks) => { for (const [e, up] of lift(edges, { fixed: (e) => SOUTH && e.i < base.edges.length, tracks, names, log })) e.up = nav.edges[e.i].up = up; };
if (SEA && !SOUTH) raise([]);
if (SOUTH) {
  // the centre's as players have it, and what goes on from there
  const more = southern(rails, { ...alongside, raise }, base.tram);
  lay({ ...base.tram, south: more.data }, nav);
  trams = { data: more.data, strips: [...trams.strips, ...more.strips] };
  log('tram in the south', more.data.lines.map((l) => `${l.to} ${l.stops.length} stops`).join(', '), 'tracks moved by up to', more.moved.toFixed(1), 'm');
}

// ---------------------------------------------------------------- places
const towns = SEA ? S.towns(RAWS.at(-1), stitch) : [], townOf = (p) => towns.findIndex((t) => t.rings.some((r) => G.pointInRing(...p, r)));
const inTown = (x, z) => (SEA ? townOf([x, z]) >= 0 : G.pointInRing(x, z, boundary));
const streets = new Map();
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ς/g, 'σ').replace(/[^\p{L}\p{N}]/gu, '');
names.forEach((n, i) => n[0] && streets.set(norm(n[0]), i));
const addresses = [];
const seenAddr = new Set();
for (const el of els.values()) {
  const t = el.tags;
  if (!t?.['addr:housenumber'] || !t['addr:street']) continue;
  const num = t['addr:housenumber'].split(/[;,]/)[0].trim();
  if (!/^\d{1,3}[\p{L}]?$/u.test(num)) continue;
  const si = streets.get(norm(spelt(t['addr:street'])));
  if (si === undefined) continue;
  const p = el.type === 'node' ? P(el) : el.geometry ? P(el.geometry[0]) : null;
  if (!p || !inTown(...p)) continue;
  const town = SEA ? [townOf(p)] : [], key = [si, num, ...town].join('|'); // half the suburbs have the same streets
  if (seenAddr.has(key)) continue;
  const n = nearestEdge(p[0], p[1], 45, (e) => e.main && !e.fast && e.cls < 6 && e.name === si);
  if (!n) continue;
  seenAddr.add(key);
  addresses.push([si, num, Math.round(n.x * 10), Math.round(n.z * 10), n.e.i, Math.round(p[0] * 10), Math.round(p[1] * 10), ...town]);
}
const landmarks = [];
const seenName = new Set();
for (const el of els.values()) {
  const t = el.tags;
  if (!t?.name) continue;
  let kind = null;
  if (t.tourism === 'museum') kind = 'museum';
  else if (t.tourism === 'hotel') kind = 'hotel';
  else if (t.amenity === 'theatre') kind = 'theatre';
  else if (t.amenity === 'cinema') kind = 'cinema';
  else if (t.amenity === 'hospital') kind = 'hospital';
  else if (t.amenity === 'university') kind = 'university';
  else if (t.railway === 'station') kind = 'station';
  else if (t.leisure === 'stadium') kind = 'stadium';
  if (!kind || seenName.has(t.name)) continue;
  const p = el.type === 'node' ? P(el) : el.geometry ? P(el.geometry[0]) : null;
  if (!p || !inTown(...p)) continue;
  const street = (e) => e.main && !e.fast && e.cls < 6 && e.name, n = nearestEdge(p[0], p[1], 90, street) || (nearestEdge(p[0], p[1], 90, (e) => e.verge && e.name) && nearestEdge(p[0], p[1], 200, street)); // the Opera is beside a ramp of the coast road: nobody gets out there
  if (!n) continue;
  seenName.add(t.name);
  landmarks.push([spelt(t.name), t['name:en'] || '', kind, n.e.name, Math.round(n.x * 10), Math.round(n.z * 10), n.e.i, ...(SEA ? [townOf(p)] : [])]);
}
const famous = [], missing = [];
for (const [name, kind, to, en, about, entrance] of SOUTH ? [] : PLACE.famous) {
  // `about` (lat, lon) settles names that several places share, or that the map data lacks
  const near = about && P({ lat: about[0], lon: about[1] });
  let hit = null;
  for (const el of els.values()) {
    const t = el.tags;
    if (t?.name !== name || (kind && ![t.railway, t.tourism, t.leisure].includes(kind))) continue;
    if (t.tourism === 'hotel' || t.shop || t.amenity === 'restaurant') continue;
    const g = el.geometry || (el.members || []).flatMap((m) => m.geometry || []);
    const p = el.type === 'node' ? P(el) : g.length ? g.map(P).reduce((a, q) => [a[0] + q[0] / g.length, a[1] + q[1] / g.length], [0, 0]) : null;
    if (p && inTown(...p) && (!near || Math.hypot(p[0] - near[0], p[1] - near[1]) < 400)) {
      hit = p;
      break;
    }
  }
  hit ??= near;
  // drop off at the entrance when it is given, not at the middle of the grounds
  const door = entrance ? P({ lat: entrance[0], lon: entrance[1] }) : hit;
  const n = door && (nearestEdge(door[0], door[1], 260, (e) => e.main && !e.fast && e.cls < 5 && e.name) || (entrance && nearestEdge(door[0], door[1], 60, (e) => e.main && e.cls < 5))); // the roads of an airport have no names
  if (!n) missing.push(name);
  else famous.push([to, en, Math.round(n.x * 10), Math.round(n.z * 10), n.e.i, Math.round(hit[0] * 10), Math.round(hit[1] * 10)]);
}
log('addresses', addresses.length, 'landmarks', landmarks.length, 'famous', famous.length, 'missing', missing.join(', ') || 'none');

// ---------------------------------------------------------------- landscape
const parks = [];
for (const e of els.values()) {
  const t = e.tags || {};
  let kind = null;
  if (/^(park|garden|playground)$/.test(t.leisure) || /^(grass|village_green|recreation_ground|cemetery|meadow)$/.test(t.landuse)) kind = 1;
  if (/^(wood|scrub)$/.test(t.natural) || t.landuse === 'forest') kind = 2;
  if (/^(pitch)$/.test(t.leisure)) kind = 3;
  if (t.natural === 'water') kind = 4;
  if (t.natural === 'bare_rock') kind = 5;
  if (t.landuse === 'cemetery') kind = 6;
  if (!kind || t.building) continue;
  const rings = e.type === 'way' ? (e.geometry?.length > 3 ? [e.geometry.map(P)] : []) : stitch((e.members || []).filter((m) => m.type === 'way' && m.geometry && m.role !== 'inner').map((m) => m.geometry));
  for (const r of rings) if (Math.abs(G.ringArea(r)) > 20) parks.push({ ring: r, kind });
}
// cemeteries: narrow paths, small low houses, a wall round everything
const resting = parks.filter((p) => p.kind === 6), atRest = (x, z) => resting.some((p) => G.pointInRing(x, z, p.ring));
for (const p of peds) if (!p.main && !p.area && p.kind !== 'steps' && atRest(...p.pts[p.pts.length >> 1])) p.kind = 'path';
for (const b of buildings) if (b.style === 0 && atRest(b.cx, b.cz)) (b.style = 1), (b.levels = 1), (b.height = Math.min(b.height, 4.5));
for (const pts of PLACE.courts) peds.push({ pts, kind: 'pedestrian', area: true, main: true });
if (SEA) for (const { pts, area } of coast.piers) peds.push({ pts, kind: 'footway', area, main: true });
const fences = walls({ parks, peds, edges, inside: insideBuilding, low: [...els.values()].filter((e) => e.type === 'way' && e.tags?.barrier === 'wall' && e.geometry).map((e) => e.geometry.map(P)), log });
const trees = [];
for (const e of els.values()) if (e.type === 'node' && e.tags?.natural === 'tree') trees.push([...P(e), treeKind(e.tags, G.rnd(Number(e.id % 32749), 8))]);
// and whole rows of them, which are drawn as a line: one kind each
if (PLACE.rows) for (const e of els.values()) if (e.type === 'way' && e.tags?.natural === 'tree_row' && e.geometry) trees.push(...row(e.geometry.map(P), rowKind(e.tags, e.id % 32749)));

// Business signs, placed on the nearest wall.
const pois = [];
for (const e of els.values()) {
  const t = e.tags;
  if (e.type !== 'node' || !t?.name || !(t.shop || t.amenity || t.tourism)) continue;
  if (/^(bench|parking|bicycle_parking|post_box|atm|drinking_water|fountain|waste_basket|telephone|parking_entrance|artwork|information|attraction|viewpoint)$/.test(t.amenity || t.tourism || '')) continue;
  const p = P(e);
  const kind = t.amenity === 'pharmacy' ? 1 : /^(cafe|bar|pub|restaurant|fast_food)$/.test(t.amenity || '') ? 2 : t.shop === 'kiosk' ? 3 : t.amenity === 'bank' ? 4 : t.tourism === 'hotel' ? 5 : 0;
  pois.push({ x: p[0], z: p[1], name: t.name.slice(0, 26), kind });
}
if (PLACE.kiosks) kiosks.push(...corners({ edges, nodes: gNodes, along, inside: insideBuilding, kerb, known: [...kiosks, ...pois.filter((p) => p.kind === 3)], stops: asked('stops.json').map(P), ...PLACE.kiosks, log }));
pois.push(...kiosks);
// the houses that OpenStreetMap does not have, now that the streets are as wide as they are going to be: those on aerial pictures, and those that nobody has
const houses = path.join(RAWS.at(-1), 'houses.json'), satellite = path.join(RAWS.at(-1), 'satellite.png');
if (SEA) {
  const spot = ([x, z]) => [[x, z], [x + 0.1, z]], ours = (x, z) => made(...chunkOf(x, z)) && !(SOUTH && G.central(x, z)), add = (more) => { for (const b of more) buildings.push(b), bHash.insert(...b.bb, b); };
  const ways = [...peds.filter((p) => !p.area).map((p) => [p.pts, 1.5]), ...railLines.map((r) => [r, 5]), ...(trams?.strips || []).map((r) => [r, 2]), ...[coast.ring, ...coast.islands].map((r) => [r, 6]), ...[...trees, ...pois.filter((p) => p.kind === 3).map((p) => [p.x, p.z])].map((p) => [spot(p), 1.5]), ...rails.filter((e) => e.type === 'node' && /entrance/.test(e.tags?.railway)).map((e) => [spot(P(e)), 6])];
  const grounds = [...parks.map((p) => p.ring), ...peds.filter((p) => p.area).map((p) => p.pts), ...coast.beaches];
  if (fs.existsSync(houses)) {
    const more = unmapped(houses, { houses: bHash, streets: eHash, ours, ways, grounds });
    add(more.houses), log('houses from Microsoft', more.houses.length, 'left out:', JSON.stringify(more.count));
  }
  if (SOUTH && fs.existsSync(satellite)) {
    // the stops of the buses and the stairs of the metro, where players know them: they are placed after the houses, and would step aside
    const file = (f) => { const at = path.resolve('public/south', f); return fs.existsSync(at) ? JSON.parse(fs.readFileSync(at, 'utf8')) : null; }, known = [...(file('stops.json') || []).filter((s) => s[5]).map((s) => [spot([s[3] / 10, s[4] / 10]), 5]), ...(file('rail.json')?.stations || []).flatMap((s) => s.ents.map((e) => [spot(e), 9]))];
    const all = [...els.values()], more = infill({
      edges, houses: bHash, streets: eHash, ours, kind: kindAt, green: greenery(satellite),
      ways: [...ways, ...known, ...[coast.ring, ...coast.islands].map((r) => [r, 40]), ...all.filter((e) => e.type === 'node' && /^(fuel|parking|marketplace|bus_station)$/.test(e.tags?.amenity)).map((e) => [spot(P(e)), 14])],
      grounds: [...grounds, ...all.filter((e) => e.type === 'way' && e.geometry?.length > 3 && !e.tags?.building && (e.tags?.place === 'square' || /^(sports_centre|stadium|common|golf_course)$/.test(e.tags?.leisure) || /^(greenfield|brownfield|construction)$/.test(e.tags?.landuse))).map((e) => e.geometry.map(P))],
    });
    add(more.houses), log('houses that are made up', more.houses.length, 'not built:', JSON.stringify(more.count));
  }
}
// where the map says nothing and nothing stands: the centre of Athens has no such places. It reaches a little under the pavements, which are cut out of it later
let fields = [];
if (SEA) {
  const ways = peds.filter((p) => !p.area), squares = peds.filter((p) => p.area);
  const lines = [
    ...edges.flatMap((e) => segments(e.pts, e.hw + e.walk - 2)),
    ...ways.flatMap((p) => segments(p.pts, 1)),
    ...[coast.ring, ...coast.islands].flatMap((r) => segments(r, 16)),
    ...(trams?.strips || []).flatMap((r) => segments(r, 7)),
  ];
  fields = wild({ x0: GX, z0: GZ, wide: (HNX - 1) * G.CELL, deep: (HNZ - 1) * G.CELL }, {
    lines, boxes: buildings.map((b) => b.bb), rings: [...parks.map((p) => p.ring), ...squares.map((p) => p.pts), ...coast.beaches],
    wet: (x, z) => wet[Math.round((z - GZ) / G.CELL) * HNX + Math.round((x - GX) / G.CELL)], ...PLACE.wild,
  });
}
log('parks', parks.length, 'trees', trees.length, 'pois', pois.length, 'fields', fields.length);

// the streets as they are written below, in decimetres: that alone can take one over into the next cell
log('streets that were too steep:', gentle(heights, streetsOf(graph()), { sheet: GRID, still: SOUTH ? S.ofCentre(GRID) : undefined }), 'points of the ground moved');

// ---------------------------------------------------------------- write shared files
const quick = process.argv.includes('--famous'); // only landmarks.json, while working on a recipe
if (!quick) fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'c'), { recursive: true });
/** The part of a grid over everything that belongs to this sheet. */
const part = (grid) => (SOUTH ? S.part(grid, GRID) : grid);
fs.writeFileSync(path.join(OUT, 'height.bin'), Buffer.from(Int16Array.from(part(heights), (h) => Math.round(h * 10)).buffer));
if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, JSON.stringify(buildings.map((b) => [b.id, b.rings[0].flat().map((v) => +v.toFixed(1)), +b.height.toFixed(1), +H(b.cx, b.cz).toFixed(1)])));
// a city with recipes for all of its famous buildings has no need of what mappers modelled part by part
if (!PLACE.landmarks) modelled(els, buildings, { stitch, P, H, file: path.join(OUT, 'landmarks.json'), log });
// some of them are no houses for whoever mapped them: an arch, a castle, a stadium. Those have an outline all the same
const plain = (id) => {
  const e = els.get(id), rings = e && (e.type === 'way' ? [e.geometry.slice(0, -1).map(P)] : stitch(e.members.filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry))).map(G.tidyRing);
  return e ? [{ id, rings: rings.sort((a, b) => Math.abs(G.ringArea(b)) - Math.abs(G.ringArea(a))).slice(0, 1).map((r) => (G.ringArea(r) > 0 ? r : r.reverse())) }] : [];
};
const housed = new Set(buildings.map((b) => b.id)), unhoused = (PLACE.landmarks || []).flatMap(([, ids]) => (Array.isArray(ids[0]) ? [] : ids)).filter((id) => !housed.has(id)).flatMap(plain);
recognisable([...buildings, ...unhoused], { H, file: path.join(OUT, 'landmarks.json'), log, list: SOUTH ? SEASIDE : PLACE.landmarks || undefined, only: !!PLACE.landmarks });
if (SOUTH) S.others(path.join(OUT, 'landmarks.json'), was('landmarks.json'), log);
if (quick) process.exit(0);
const fresh = SOUTH ? ((there) => ([x, z]) => !there.some((c) => Math.hypot(c[0] - x, c[1] - z) < 60))(was('places.json').churches) : () => true;
fs.writeFileSync(path.join(OUT, 'places.json'), JSON.stringify({ addresses, landmarks, famous, churches: churches(els, P).filter(fresh), ...(SEA && { towns: towns.map((t) => [t.name, t.en]) }) }));

// Every building as a simple box for the distant skyline, grouped by square kilometre.
{
  const SUP = 4; // chunks per side of a group
  const groups = new Map(), [FX, FZ, FINE] = (SOUTH ? G.SOUTH : G.CENTRE).at; // the middle, and steps to the metre: they have to fit 16 bits
  const before = SOUTH && new Set(S.idsOf(RAW));
  for (const b of buildings) {
    const ci = Math.floor((b.cx - G.X0) / G.CHUNK), cj = Math.floor((b.cz - G.Z0) / G.CHUNK);
    if (!made(ci, cj) || b.area < 25 || b.style === MODELLED) continue;
    if (SOUTH && ci >= 0 && cj < G.NCZ && before.has(b.id)) continue; // in the skyline of the centre already
    let bl = 0, ang = 0;
    const r = b.rings[0];
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l > bl) (bl = l), (ang = Math.atan2(q[1] - p[1], q[0] - p[0]));
    });
    const c = Math.cos(ang), s = Math.sin(ang);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, z] of r) {
      const u = x * c + z * s, v = -x * s + z * c;
      (u0 = Math.min(u0, u)), (u1 = Math.max(u1, u)), (v0 = Math.min(v0, v)), (v1 = Math.max(v1, v));
    }
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    const x = um * c - vm * s, z = um * s + vm * c;
    // Shrink the box so its area matches the true footprint.
    const k = Math.sqrt(Math.min(1, b.area / ((u1 - u0) * (v1 - v0))));
    const key = Math.floor(ci / SUP) + '_' + Math.floor(cj / SUP);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(Math.round((x - FX) * FINE), Math.round((z - FZ) * FINE), Math.round((u1 - u0) * k * 10), Math.round((v1 - v0) * k * 10), Math.round(ang * 1000), Math.round(b.height * 10), Math.round(H(b.cx, b.cz) * 10), G.tintIndex(b.seed, b.style));
  }
  const flat = [], idx = [];
  for (const [, v] of groups) {
    idx.push([flat.length / 8, v.length / 8]);
    for (const n of v) flat.push(n);
  }
  fs.writeFileSync(path.join(OUT, 'far.bin'), Buffer.from(Int16Array.from(flat).buffer));
  if (flat.some((v) => Math.abs(v) > 32767)) throw new Error('a house too far away for far.bin');
  fs.writeFileSync(path.join(OUT, 'far.json'), JSON.stringify(idx));
}
// Land cover on the terrain grid, for ground seen from far away.
{
  const cover = new Uint8Array(N);
  for (const p of parks) {
    const xs = p.ring.map((q) => q[0]), zs = p.ring.map((q) => q[1]);
    const i0 = Math.max(0, Math.ceil((Math.min(...xs) - GX) / G.CELL)), i1 = Math.min(HNX - 1, Math.floor((Math.max(...xs) - GX) / G.CELL));
    const j0 = Math.max(0, Math.ceil((Math.min(...zs) - GZ) / G.CELL)), j1 = Math.min(HNZ - 1, Math.floor((Math.max(...zs) - GZ) / G.CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) if (G.pointInRing(GX + i * G.CELL, GZ + j * G.CELL, p.ring)) cover[j * HNX + i] = p.kind;
  }
  for (const { kind, rings, bb } of fields)
    for (let j = Math.ceil((bb[1] - GZ) / G.CELL); j <= (bb[3] - GZ) / G.CELL; j++)
      for (let i = Math.ceil((bb[0] - GX) / G.CELL); i <= (bb[2] - GX) / G.CELL; i++) if (within(rings, GX + i * G.CELL, GZ + j * G.CELL)) cover[j * HNX + i] = kind;
  if (wet) wet.forEach((w, k) => w && (cover[k] = 7)); // the sea
  fs.writeFileSync(path.join(OUT, 'cover.bin'), part(cover));
}

// ---------------------------------------------------------------- chunks (parallel)
const M = 30; // margin around a chunk so shapes match across seams
const bins = new Map();
const inWater = SEA && waters(coast);
if (SEA) fs.writeFileSync(path.join(OUT, 'boats.json'), JSON.stringify(boats(coast, inWater, SOUTH ? BERTHS : PLACE.berths || [], PLACE.boats)));
const water = (i, j) => inWater(G.X0 + i * G.CHUNK - M, G.Z0 + j * G.CHUNK - M, G.X0 + (i + 1) * G.CHUNK + M, G.Z0 + (j + 1) * G.CHUNK + M);
const bin = (x0, z0, x1, z1, field, v) => {
  for (let i = Math.floor((x0 - M - G.X0) / G.CHUNK); i <= Math.floor((x1 + M - G.X0) / G.CHUNK); i++)
    for (let j = Math.floor((z0 - M - G.Z0) / G.CHUNK); j <= Math.floor((z1 + M - G.Z0) / G.CHUNK); j++) {
      if (!made(i, j)) continue;
      const k = i + '_' + j;
      let c = bins.get(k);
      if (!c) bins.set(k, (c = { i, j, edges: [], buildings: [], peds: [], parks: [], trees: [], pois: [], nodes: [], lights: [], stopLines: [], crossings: [], fences: [], signposts: [], holes: [], clear: [], halts: [], high: [], ...(SEA && { fields: [], water: water(i, j), sand: coast.beaches }) }));
      c[field].push(v);
    }
};
const bbOf = (pts) => pts.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
for (const e of edges) {
  // Clear distance needed at each end so markings and parking stop before the junction.
  const trim = (n) => {
    if (n.deg < 3) return n.sig ? 6 : 0;
    let m = 0;
    for (const o of n.e) if (o !== e) m = Math.max(m, o.hw);
    return m + 1.6;
  };
  const a = gNodes[e.a], b = gNodes[e.b];
  bin(...bbOf(e.pts), 'edges', {
    i: e.i, pts: e.pts, cls: e.cls, hw: e.hw, walk: e.walk, one: e.one, lanes: e.lanes, len: e.len, gap: e.gap, park: e.park,
    ta: e.opens?.[0] ? 0 : trim(a), tb: e.opens?.[1] ? 0 : trim(b), sa: +(a.sig && a.deg > 2), sb: +(b.sig && b.deg > 2), name: e.name, da: a.deg, db: b.deg, bus: e.bus, wire: e.wire, tree: treeOf(names[e.name][0], e.cls, e.i), leafy: !!PLACE.leafy?.test(names[e.name][0]), die: dieOf(names[e.name][0], e.name, e.i),
    ...(e.fast && { fast: true }), ...(e.up && { up: e.up, roof: !!e.tags?.tunnel && e.tags.tunnel !== 'no' }), ...forWorker(e, edges),
  });
}
for (const b of buildings) bin(...b.bb, 'buildings', b);
for (const p of peds) bin(...bbOf(p.pts), 'peds', p);
for (const p of parks) bin(...bbOf(p.ring), 'parks', p);
for (const p of fields) bin(...p.bb, 'fields', p);
for (const p of trees) bin(p[0], p[1], p[0], p[1], 'trees', p);
for (const f of fences) bin(Math.min(f[0], f[2]), Math.min(f[1], f[3]), Math.max(f[0], f[2]), Math.max(f[1], f[3]), 'fences', f);
for (const p of pois) bin(p.x, p.z, p.x, p.z, 'pois', p);
// on bridges and in underpasses there are no signs, no zebra crossings, and nobody on foot
const decks = new Decks(nav), raisedAt = (p) => Math.abs(decks.find(p.x, p.z, Math.atan2(p.dz, p.dx))) > LEVEL, raisedNode = (n, id) => n.e.some((e) => Math.abs(liftAt(e, e.a === id ? 0 : e.len)) > LEVEL);
const ramp = onRamp(edges); // these have signs of their own: delta-signs.mjs
for (const p of signposts) if (!raisedAt(p) && (p.s[0][0] === SPEED || !ramp(p))) bin(p.x, p.z, p.x, p.z, 'signposts', p);
for (const p of zebras) if (!raisedAt(p)) bin(p.x, p.z, p.x, p.z, 'crossings', p);
gNodes.forEach((n, id) => {
  if (n.deg < 3 || raisedNode(n, id)) return;
  const arms = n.e.filter((e) => e.cls < 6).map((e) => {
    const p = e.a === id ? e.pts : e.pts.slice().reverse();
    const [x, z] = along(p, Math.min(8, e.len));
    return { ang: Math.atan2(z - n.z, x - n.x), hw: e.hw, len: e.len, name: names[e.name], cls: e.cls };
  });
  bin(n.x, n.z, n.x, n.z, 'nodes', { id, x: n.x, z: n.z, arms });
});
gNodes.forEach((n, id) => {
  if (!n.sig || n.deg > 2 || raisedNode(n, id)) return;
  const e = n.e.find((e) => e.cls < 6), [, , dx, dz] = along(gNodes[e.a] === n ? e.pts : e.pts.slice().reverse(), 0.1);
  bin(n.x, n.z, n.x, n.z, 'crossings', { x: n.x, z: n.z, dx, dz, hw: Math.min(...n.e.filter((e) => e.cls < 6).map((e) => e.hw)) });
});

for (const l of lampsOf(nav.edges.filter((e) => e.up && edges[e.i].up))) bin(l[0], l[1], l[0], l[1], 'high', l);

const pool = Array.from({ length: Math.min(8, os.cpus().length - 1) }, () => new Worker(new URL('./chunk-worker.mjs', import.meta.url), { workerData: { heights, sheet: GRID, out: path.join(OUT, 'c') } }));
/** Shares out the jobs; each is made only when somebody is free for it. */
const share = (jobs, make, each) => Promise.all(pool.map((w) => new Promise((resolve, reject) => {
  const next = () => (jobs.length ? w.postMessage(make(jobs.pop())) : resolve());
  w.removeAllListeners();
  w.on('message', (m) => (each(m), next()));
  w.on('error', reject);
  next();
})));

// the lights first, one junction at a time: they have to know the streets for some way around, and the trees have to know about them
const byLight = new Map(), liftOf = (s) => liftAt(edges[s.e.i], s.dir > 0 ? s.s : s.e.len - s.s); // how high the road is at a stop line
nav.stops.forEach((s) => byLight.has(s.cl) ? byLight.get(s.cl).push(s) : byLight.set(s.cl, [s]));
const placed = [], tracks = (trams?.strips || []).map((ring) => ({ rings: [ring], bb: bbOf(ring) })); // no post may stand on the tracks of the tram
for (const t of tracks) bin(...t.bb, 'clear', t);
await share([...byLight.values()], (list) => {
  const stops = list.map((s) => {
    const e = edges[s.e.i], pts = s.way.flatMap(([q, d], k) => (d > 0 ? edges[q.i].pts : edges[q.i].pts.slice().reverse()).slice(k ? 1 : 0)), n = nav.nodes[s.node];
    return { id: nav.stops.indexOf(s), pts, s: s.s, m: s.m, zebra: s.zebra, cross: n.deg < 3, cl: s.cl, ph: s.ph, hw: e.hw, one: e.one, cls: e.cls, lanes: s.dir > 0 ? s.e.fwd : s.e.bwd };
  });
  const [x0, z0, x1, z1] = bbOf(stops.flatMap((s) => [along(s.pts, s.s), s.pts.at(-1)])).map((v, i) => v + (i < 2 ? -60 : 60));
  const lifts = list.map(liftOf), raised = lifts.some((up) => Math.abs(up) > LEVEL);
  const beside = [...new Set([...eHash.query(x0, z0, x1, z1)].map((s) => s.e))];
  return { stops, raised, edges: raised ? beside.filter((e) => list.some((s, k) => onLevel(e, ...nav.at(s.e, s.s, s.dir).slice(0, 2), lifts[k]))) : beside, buildings: [...bHash.query(x0, z0, x1, z1), ...tracks.filter(({ bb }) => bb[0] < x1 && bb[2] > x0 && bb[1] < z1 && bb[3] > z0)] };
}, (m) => placed.push(...m.lights));
for (const l of SEA ? placed : []) {
  const up = liftOf(nav.stops[l.stop]);
  if (Math.abs(up) > LEVEL) l.up = decks.at(l.x, l.z, up);
}
for (const l of placed) bin(...bbOf([l.sight.slice(0, 2), l.sight.slice(2)]), 'lights', l);
for (const s of nav.stops) {
  // the line itself, across the half of the street that leads to the lights
  const [x, z, dx, dz] = nav.at(s.e, s.s + 0.7, s.dir), l0 = s.e.one ? 0.3 - s.e.hw : 0.1, l1 = s.e.hw - 0.3;
  bin(x, z, x, z, 'stopLines', [x - dz * l0, z + dx * l0, x - dz * l1, z + dx * l1]);
}
const kinds = {}, blind = new Set(nav.stops.map((_, i) => i));
for (const l of placed) (kinds[l.kind] = (kinds[l.kind] || 0) + 1), blind.delete(l.stop);
log('lights', placed.length, 'on', placed.filter((l) => !l.bare).length, 'posts,', placed.filter((l) => l.arm).length, 'with an arm', JSON.stringify(kinds), 'places that go by the light of another lane:', blind.size);

// the stairs of the metro next: they keep clear of the lights, and whatever else stands on the pavement keeps clear of them
const deep = [], under = [];
const shareStations = (list, to) => share(list, (station) => {
  const [x0, z0, x1, z1] = bbOf(station.mid || [...station.ents, ...station.lifts].map((e) => [e.x, e.z])).map((v, i) => v + (i < 2 ? -70 : 70)), here = (p) => p[0] > x0 && p[0] < x1 && p[1] > z0 && p[1] < z1;
  return { station, edges: [...new Set([...eHash.query(x0, z0, x1, z1)].map((s) => s.e))], buildings: [...bHash.query(x0, z0, x1, z1)], posts: placed.map((l) => [l.x, l.z]).filter(here), shut: [...deep.flatMap(([S, at]) => covered(S, at, 1)), ...(trams?.strips || [])].filter((r) => r.some(here)) };
}, (m) => to.push([m.station, m.at]));
await shareStations(cuttings(rails, els.values(), PLACE.metro), deep);
{
  const known = stations(rails, els.values(), PLACE.metro);
  await shareStations([...known, ...unnamed(known, deep)], under);
  const all = metro([...deep, ...under].sort((a, b) => a[0].x - b[0].x), bin, railLines);
  if (SOUTH) S.newRails(all, was('rail.json'), centreLines);
  const sum = (k) => all.stations.reduce((s, o) => s + o[k].length, 0);
  fs.writeFileSync(path.join(OUT, 'rail.json'), JSON.stringify(all));
  log('metro', all.stations.length, 'stations,', sum('ents'), 'stairs,', sum('lifts'), 'lifts,', sum('signs'), 'signs, in the open', all.open.map((o) => o.name + ' ' + o.runs.map((r) => (r[1] - r[0]) * 4 + 'm').join('+')).join(', '), 'and', railLines.reduce((n, r) => n + r.length - 1, 0) * 8, 'm of railway');
}
// then the stops of the buses, clear of those stairs and of the tram. Trees, lamps and all the rest have to leave room for them
let calling; // what stops.json says
{
  const near = beside(eHash), laid = new Map([...bins.values()].flatMap((c) => c.edges.map((e) => [e.i, e]))), areas = new Map(), halts = [];
  const ends = ({ i }) => { const e = laid.get(i), z = e.len > ZEBRA; return [e.ta + (e.sa && z ? 4.8 : 0.8), e.tb + (e.sb && z ? 4.8 : 0.8)]; };
  const asked = stops(HALTS, near);
  for (const s of asked) {
    const k = Math.floor((s.x - G.X0) / G.CHUNK) + '_' + Math.floor((s.z - G.Z0) / G.CHUNK);
    if (bins.has(k)) areas.has(k) ? areas.get(k).push(s) : areas.set(k, [s]);
  }
  await share([...areas], ([k, list]) => {
    const c = bins.get(k), by = (x0, z0, x1, z1, m) => list.some((s) => x0 < s.x + m && x1 > s.x - m && z0 < s.z + m && z1 > s.z - m);
    return { ...c, edges: c.edges.filter((e) => by(...bbOf(e.pts), 70)), buildings: [...c.buildings, ...c.clear].filter((b) => by(...b.bb, 40)), ask: list.map((s) => ({ id: s.id, name: s.name, lines: s.lines, roof: s.roof, places: places(s, near, ends, along) })) };
  }, (m) => halts.push(...m.halts));
  halts.sort((a, b) => a.id - b.id);
  const roofs = number(halts, (i) => edges[i].name);
  if (SOUTH) for (const s of halts) if (s.roof) s.n += S.SHELTERS; // the centre has fewer than that
  for (const s of halts) bin(s.x, s.z, s.x, s.z, 'halts', s);
  const reach = halts.filter((s) => edges[s.e].main);
  calling = reach.map((s) => [s.e, s.side, dm(s.d), dm(s.x), dm(s.z), +s.roof, s.name, s.lines.join(' ')]);
  log('bus stops', halts.length, 'of', asked.length, 'with a shelter', roofs, 'of', asked.filter((s) => s.roof).length, 'on streets one can drive along', reach.length);
}

const jobs = [...bins.values()].filter((c) => c.edges.length || c.buildings.length);
const total = jobs.length;
const index = [];
const stats = {}, paths = edges.map(() => null);
await share(jobs, (c) => c, (m) => {
  index.push([m.i, m.j]);
  for (const k in m.stats) stats[k] = (stats[k] || 0) + m.stats[k];
  for (let q = 0; q < m.paths.length; q += 4) ((paths[m.paths[q]] ??= { 1: [], [-1]: [] })[m.paths[q + 1]][m.paths[q + 2]] = m.paths[q + 3]);
});
for (const w of pool) w.terminate();
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index.sort((a, b) => a[0] - b[0] || a[1] - b[1])));
log('chunks', total, JSON.stringify(stats));

// The longest unbroken stretch of pavement on each side: from, to (along the street), nearest and furthest distance from the kerb, all in dm.
let walkable = 0, wanted = 0;
const sides = paths.map((P, i) => {
  if (edges[i].cls < 5) wanted += 2 * edges[i].len;
  if (!P) return 0;
  const out = [];
  for (const s of [1, -1]) {
    let best = null, run = null;
    for (let k = 0; k <= P[s].length; k++) {
      const m = P[s][k] || 0;
      if (run && run.mask & m) (run.mask &= m), (run.to = k);
      else {
        if (run && (!best || run.to - run.from > best.to - best.from)) best = run;
        run = m ? { from: k, to: k, mask: m } : null;
      }
    }
    if (!best || best.to - best.from < 3) { out.push(0, 0, 0, 0); continue; }
    let lo = 0;
    while (!((best.mask >> lo) & 1)) lo++;
    let hi = lo;
    while ((best.mask >> (hi + 1)) & 1) hi++;
    if (edges[i].cls < 5) walkable += (best.to - best.from) * G.STRIDE;
    out.push(dm((best.from + 0.5) * G.STRIDE), dm(Math.min((best.to + 0.5) * G.STRIDE, edges[i].len)), dm(G.STEPS[lo]), dm(G.STEPS[hi]));
  }
  return out[1] || out[5] ? out : 0;
});
log('pavement for people', (walkable / wanted * 100).toFixed(1) + '% of street sides');
const whole = graph(sides);
const said = SEA ? { ...(SOUTH ? S.sheetOf(whole, base) : whole), lifts: edges.filter((e) => e.up).map((e) => [e.i, e.up.map((v) => Math.round(v * 100))]) } : whole;
fs.writeFileSync(path.join(OUT, 'graph.json'), JSON.stringify(said));
fs.writeFileSync(path.join(OUT, 'stops.json'), JSON.stringify(SOUTH ? S.newStops(calling, was('stops.json'), said) : calling));
if (SOUTH) log('of the centre, different now:', said.now.edges.length, 'streets,', said.now.nodes.length, 'junctions');

