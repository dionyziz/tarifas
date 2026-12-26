// Builds one 250 m chunk file. All coordinates are relative to the chunk corner, in units of 2 cm.
import fs from 'node:fs';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import ClipperLib from 'clipper-lib';
import { PLACE } from './cities/index.mjs';
import * as G from './geo.mjs';
import { CLOSED, ctDifference, ctIntersection, ctUnion, offset, op, OPEN, orient, ribbons, SC, slice, toC, tree, triangles } from './clip.mjs';
import { decksOf, onGround } from './decks.mjs';
import { BUSES, MULBERRY, OLEANDER, ORANGE, PALM, PLANE, PRIVET } from './streets.mjs';
import { posts } from './posts.mjs';
import { graves } from './cemetery.mjs';
import { BOARD } from './signs.mjs';
import { fitted, place } from './rail.mjs';
import { keepsClear, stand } from './stops.mjs';
import { EARTH, GRASS } from './wild.mjs';
import { liftAt, onStreet } from '../src/game/decks.js';
import { ZEBRA } from '../src/game/nav.js';

const Q = 50; // stored units per metre
const FOOT = 25, FLAT = 0.3; // metres before a ramp where nobody parks, and how much higher or lower the street has to be to count as one
const RIM = 0.3, VERGE = 7; // metres: the kerb of a road without a pavement, and the grass beside it. Between two of them there is grass up to twice as far as that
const { grove: GROVE = [0.24, 0.36, 0.42, 0.6, 0.78] } = PLACE.trees || {}; // how far up the dice go in a park for a pine, a cypress, a palm, a plane and a bitter orange; the rest are mulberries
const SLIM = PLACE.trees?.slim ?? ORANGE; // what stands where a crown has no room before the balconies
const FIELDS = { forest: EARTH, grass: GRASS }; // what is drawn where nothing was built
const gridSlice = (polys) =>
  slice(slice(slice(polys, (p) => p[0], G.CELL), (p) => p[1], G.CELL), (p) => p[0] + p[1], G.CELL);

function triangulate(exPolys) {
  const map = new Map();
  const pos = [], idx = [];
  const vert = (p) => {
    const x = Math.round(p[0] * Q), z = Math.round(p[1] * Q);
    const k = x * 65536 + z;
    let i = map.get(k);
    if (i === undefined) {
      i = pos.length / 2;
      map.set(k, i);
      pos.push(x, z);
    }
    return i;
  };
  for (const ex of exPolys) {
    const metres = (r) => r.map((p) => [p.X / SC, p.Y / SC]);
    for (const poly of gridSlice(triangles(metres(ex.outer), ex.holes.map(metres)))) {
      const ids = poly.map(vert);
      for (let i = 2; i < ids.length; i++) {
        let [a, b, c] = [ids[0], ids[i - 1], ids[i]];
        if (a === b || b === c || a === c) continue;
        // Front face up: with z pointing south that means negative (x,z) shoelace.
        const cr = (pos[b * 2] - pos[a * 2]) * (pos[c * 2 + 1] - pos[a * 2 + 1]) - (pos[b * 2 + 1] - pos[a * 2 + 1]) * (pos[c * 2] - pos[a * 2]);
        if (!cr) continue;
        if (cr > 0) [b, c] = [c, b];
        idx.push(a, b, c);
      }
    }
  }
  return { pos, idx };
}

function along(pts, d) {
  for (let k = 1; k < pts.length; k++) {
    const dx = pts[k][0] - pts[k - 1][0], dz = pts[k][1] - pts[k - 1][1];
    const l = Math.hypot(dx, dz) || 1e-6;
    if (d <= l || k === pts.length - 1) {
      const t = Math.min(d / l, 1);
      return [pts[k - 1][0] + dx * t, pts[k - 1][1] + dz * t, dx / l, dz / l];
    }
    d -= l;
  }
}
const segDist = (x, z, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.min(Math.max(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0), 1);
  return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
};

/** Is a point inside a house? */
function houses(buildings) {
  const bh = new G.Hash(20);
  for (const b of buildings) bh.insert(...b.bb, b);
  return (x, z, except) => {
    for (const b of bh.query(x, z, x, z))
      if (b !== except && x >= b.bb[0] && x <= b.bb[2] && z >= b.bb[1] && z <= b.bb[3] && G.pointInRing(x, z, b.rings[0])) return true;
    return false;
  };
}
const low = ({ whole: e, ...part }, end) => { e ??= part; return !e.up || Math.abs(e.up.at(end ? -1 : 0)) < 0.3; }; // is this end of a street on the ground?
/** The asphalt of some streets, the islands in it, and how far a point is from it as it is really drawn; negative = on it. */
function paved(edges, ox, oz) {
  const lines = edges.map((e) => [toC(e.pts, ox, oz), e]);
  let asphalt = ribbons(lines.map(([p, e]) => [p, e.hw]));
  const more = edges.flatMap((e) => (e.more || []).filter(({ end }) => low(e, end)).map(({ ring }) => orient(toC(ring, ox, oz)))); // where a road parts: see delta.mjs
  if (more.length) asphalt = op(ctUnion, asphalt, more);
  let islands = [];
  if (asphalt.length) {
    const closed = offset(offset(asphalt, 2, CLOSED), -2, CLOSED); // rounds the kerb at corners
    // ... but the strip between the two sides of an avenue stays a kerbed island
    const gaps = offset(op(ctDifference, closed, asphalt), -0.32, CLOSED);
    islands = gaps.length ? offset(gaps, 0.32, CLOSED).filter((r) => Math.abs(ClipperLib.Clipper.Area(r)) > 7 * SC * SC) : [];
    asphalt = islands.length ? op(ctDifference, closed, islands) : op(ctUnion, closed);
  }
  const kerbLines = new G.Hash(8), rows = new Map();
  for (const ring of asphalt)
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], s = [a.X / SC + ox, a.Y / SC + oz, b.X / SC + ox, b.Y / SC + oz];
      kerbLines.insert(Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3]), s);
      for (let k = Math.floor(Math.min(s[1], s[3]) / 4); k <= Math.floor(Math.max(s[1], s[3]) / 4); k++) rows.has(k) ? rows.get(k).push(s) : rows.set(k, [s]);
    });
  const roadDist = (x, z, R = 3) => {
    let d = R, inside = false;
    for (const s of kerbLines.query(x - R, z - R, x + R, z + R)) d = Math.min(d, segDist(x, z, [s[0], s[1]], [s[2], s[3]]));
    for (const s of rows.get(Math.floor(z / 4)) || []) if (s[1] > z !== s[3] > z && x < ((s[2] - s[0]) * (z - s[1])) / (s[3] - s[1]) + s[0]) inside = !inside;
    return inside ? -d : d;
  };
  return { lines, asphalt, islands, roadDist, more };
}
/** The strips between the two directions of an avenue: what is left of the ground where its two sides come close, less the places where people cross. */
function medians(c, lines, not, ox, oz) {
  const streets = new Map(), out = [], disc = (x, z, r) => offset([toC([[x, z], [x + 0.02, z]], ox, oz)], r, OPEN);
  for (const l of lines) if (l[1].one && l[1].cls <= 2 && l[1].name) streets.has(l[1].name) ? streets.get(l[1].name).push(l) : streets.set(l[1].name, [l]);
  for (const list of streets.values()) {
    const ways = list.map(([, { pts: p }]) => Math.atan2(p[p.length - 1][1] - p[0][1], p[p.length - 1][0] - p[0][0]));
    if (!ways.some((a) => ways.some((b) => Math.cos(a - b) < -0.8))) continue;
    const both = offset(offset(ribbons(list.map(([p, e]) => [p, e.hw])), 11, CLOSED), -11, CLOSED);
    let less = not.concat(c.buildings.map((b) => orient(toC(b.rings[0], ox, oz))));
    for (const [, e] of list) for (const [on, d] of [[e.sa, e.ta + 1.6], [e.sb, e.len - e.tb - 1.6]]) if (on && e.len > ZEBRA) less = less.concat(disc(...along(e.pts, d).slice(0, 2), e.hw + 4));
    for (const { x, z, hw } of c.crossings) less = less.concat(disc(x, z, hw + 4));
    const left = op(ctDifference, both, op(ctUnion, less));
    if (left.length) out.push(...offset(offset(left, -0.95, CLOSED), 0.5, CLOSED).filter((r) => Math.abs(ClipperLib.Clipper.Area(r)) > 14 * SC * SC));
  }
  return out;
}
const H = G.makeHeight(workerData.heights, workerData.sheet);

function build(c) {
  const ox = G.X0 + c.i * G.CHUNK, oz = G.Z0 + c.j * G.CHUNK;
  const S = G.CHUNK;
  const mine = (x, z) => x >= ox && x < ox + S && z >= oz && z < oz + S;
  const rel = (v, o) => Math.round((v - o) * Q);
  const q3 = (a) => Math.round(Math.atan2(Math.sin(a), Math.cos(a)) * 1000);
  const square = [[{ X: 0, Y: 0 }, { X: S * SC, Y: 0 }, { X: S * SC, Y: S * SC }, { X: 0, Y: S * SC }]];
  // the stairs of the metro go down through the ground, and so do roads that pass under others. Ramps stand on it
  const decks = decksOf(c, ox, oz, H), holes = c.holes.map((r) => orient(toC(r, ox, oz))).concat(decks?.holes || []), rect = holes.length ? op(ctDifference, square, holes) : square;
  const streets = decks ? onGround(c.edges) : c.edges, ground = streets.filter((e) => !e.high);
  if (decks) c.clear.push(...decks.clear);
  const raised = c.lights.filter((l) => l.up); // these are out of the way of whatever stands on the ground
  if (raised.length) c.lights = c.lights.filter((l) => !l.up);

  let inB = houses(c.buildings.concat(c.clear)); // nothing is put where the metro's entrances are, as if they were houses too
  const rh = new G.Hash(20);
  for (const e of streets)
    for (let k = 1; k < e.pts.length; k++) {
      const a = e.pts[k - 1], b = e.pts[k];
      rh.insert(Math.min(a[0], b[0]) - 14, Math.min(a[1], b[1]) - 14, Math.max(a[0], b[0]) + 14, Math.max(a[1], b[1]) + 14, { e, a, b });
    }
  // Distance from a point to the nearest kerb of any (other) road; negative = on asphalt.
  const kerbDist = (x, z, except) => {
    let d = 14;
    for (const s of rh.query(x, z, x, z)) if (s.e !== except && !s.e.high) d = Math.min(d, segDist(x, z, s.a, s.b) - s.e.hw);
    return d;
  };

  // ---- surfaces: an exact partition of the chunk, so nothing overlaps or flickers
  const { lines, asphalt, islands, roadDist, more } = paved(ground, ox, oz);
  let walks = ribbons(lines.map(([p, e]) => [p, e.hw + e.walk]));
  if (more.length) walks = op(ctUnion, walks, offset(more, RIM, CLOSED));
  if (islands.length) walks = op(ctUnion, walks.concat(islands));
  const pedW = { pedestrian: 3.6, footway: 1.1, path: 0.8, steps: 1.3, cycleway: 1.2, track: 1.4 };
  const ped = ribbons(c.peds.filter((p) => !p.area).map((p) => [toC(p.pts, ox, oz), pedW[p.kind]]))
    .concat(c.peds.filter((p) => p.area).map((p) => orient(toC(p.pts, ox, oz))));
  const road = op(ctUnion, asphalt, walks);
  const layers = {};
  let used = op(ctUnion, road, ped);
  // big islands are planted, and so are the strips between the two directions of an avenue; a kerb's width around them is paved
  const beds = islands.filter((r) => Math.abs(ClipperLib.Clipper.Area(r)) > 70 * SC * SC), strips = medians(c, lines, asphalt.concat(ped), ox, oz);
  const median = beds.length || strips.length ? op(ctUnion, beds.length ? op(ctDifference, offset(beds, -0.45, CLOSED), asphalt) : [], strips) : [];
  if (median.length) used = op(ctUnion, used, median);
  // the sea is no surface of the chunk: nothing is laid there, and one sheet of water shows from below. Piers count as places to walk
  const sea = c.water?.length ? op(ctDifference, c.water.map((r) => toC(r, ox, oz)), used) : [];
  layers.asphalt = tree(ctIntersection, asphalt, rect);
  layers.walk = tree(ctIntersection, op(ctDifference, walks, asphalt.concat(median)), rect);
  layers.ped = tree(ctIntersection, op(ctDifference, op(ctUnion, ped), road), rect);
  if (sea.length) used = op(ctUnion, used, sea);
  for (const [name, kinds] of [...(sea.length ? [['sand', []]] : []), ['water', [4]], ['pitch', [3]], ['rock', [5]], ['forest', [2, 6]], ['grass', [1]]]) {
    const ps = name === 'sand' ? (c.sand || []).map((r) => orient(toC(r, ox, oz))) : c.parks.filter((p) => kinds.includes(p.kind)).map((p) => orient(toC(p.ring, ox, oz)));
    const fields = (c.fields || []).filter((p) => p.kind === FIELDS[name]).flatMap((p) => p.rings.map((r) => toC(r, ox, oz))); // these have holes
    if (!ps.length && !fields.length) continue;
    const shape = op(ctDifference, op(ctUnion, op(ctUnion, ps), op(ctUnion, fields)), used);
    layers[name] = tree(ctIntersection, shape, rect);
    used = op(ctUnion, used, shape);
  }
  if (median.length) layers.grass = (layers.grass || []).concat(tree(ctIntersection, median, rect));
  if (decks?.roofed.length) {
    const lawn = tree(ctIntersection, offset(offset(op(ctDifference, decks.roofed, used), -0.8, CLOSED), 0.8, CLOSED), rect); // over a tunnel, where no street is
    if (lawn.length) (layers.grass = (layers.grass || []).concat(lawn)), (used = op(ctUnion, used, lawn.flatMap(({ outer, holes }) => [outer, ...holes])));
  }
  // beside the ramps of a junction, and between them, the ground is grass, and bare earth where they pass overhead
  const take = (name, area) => { if (area.length) (layers[name] = (layers[name] || []).concat(tree(ctIntersection, area, rect))), (used = op(ctUnion, used, area)); };
  const ramped = streets.filter((e) => e.verge).map((e) => [toC(e.pts, ox, oz), e]), over = ramped.filter(([, e]) => e.high), verge = [];
  if (over.length) take('forest', op(ctDifference, ribbons(over.map(([p, e]) => [p, e.hw])), used));
  if (ramped.length) verge.push(...op(ctDifference, offset(offset(ribbons(ramped.map(([p, e]) => [p, e.hw + VERGE])), VERGE, CLOSED), -VERGE, CLOSED), used)), take('grass', verge);
  layers.ground = tree(ctDifference, rect, used);

  const sections = {};
  let tris = 0;
  for (const [name, ex] of Object.entries(layers)) {
    if (!ex.length) continue;
    const { pos, idx } = triangulate(ex);
    if (!idx.length) continue;
    tris += idx.length / 3;
    sections[name + 'P'] = Int16Array.from(pos);
    sections[name + 'I'] = pos.length / 2 > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx);
  }

  // ---- kerb walls (split at terrain facets so they hug the ground)
  const kerb = [];
  const edgeOf = (p, q) => {
    const m = S * SC - 1;
    return (p.X <= 1 && q.X <= 1) || (p.Y <= 1 && q.Y <= 1) || (p.X >= m && q.X >= m) || (p.Y >= m && q.Y >= m);
  };
  const cut = (a, b) => {
    const ts = [0, 1];
    for (const f of [(p) => p[0], (p) => p[1], (p) => p[0] + p[1]]) {
      const u = f(a), v = f(b);
      for (let k = Math.floor(Math.min(u, v) / G.CELL) + 1; k * G.CELL < Math.max(u, v); k++) ts.push((k * G.CELL - u) / (v - u));
    }
    ts.sort((x, y) => x - y);
    for (let i = 1; i < ts.length; i++) {
      if (ts[i] - ts[i - 1] < 1e-5) continue;
      const P = (t) => [Math.round((a[0] + (b[0] - a[0]) * t) * Q), Math.round((a[1] + (b[1] - a[1]) * t) * Q)];
      kerb.push(...P(ts[i - 1]), ...P(ts[i]));
    }
  };
  const atHole = (x, z) => decks.holes.some((r) => r.some((p, k) => { const o = r[(k + 1) % r.length]; return segDist(x, z, [p.X / SC, p.Y / SC], [o.X / SC, o.Y / SC]) < 0.03; }));
  const outline = (ex) => {
    for (const { outer, holes } of ex)
      for (const r of [outer, ...holes])
        for (let i = 0; i < r.length; i++) {
          const p = r[i], q = r[(i + 1) % r.length];
          if (edgeOf(p, q)) continue;
          const a = [p.X / SC, p.Y / SC], b = [q.X / SC, q.Y / SC];
          if (decks && atHole((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue; // the road goes on there, or it has a wall
          cut(a, b);
        }
  };
  outline(layers.asphalt); // everything except asphalt sits one kerb higher
  sections.kerb = Int16Array.from(kerb);
  if (sea.length) {
    // the edge of the land, for a wall down into the water: the land is on the same side as the pavement is of a kerb
    kerb.length = 0;
    outline(tree(ctIntersection, sea, rect));
    sections.quay = Int16Array.from(kerb);
  }

  // ---- where people can walk: every few metres on both sides of a street, how far out from the kerb there is pavement
  const paths = [];
  for (const e of ground) {
    if (e.cls >= 6 || e.fast) continue;
    for (let k = Math.max(0, Math.ceil((e.from || 0) / G.STRIDE - 0.5)), d = (k + 0.5) * G.STRIDE - (e.from || 0); d < e.len; k++, d += G.STRIDE) {
      const [x, z, dx, dz] = along(e.pts, d);
      if (!mine(x, z)) continue;
      for (const s of [1, -1]) {
        const at = (o) => [x - dz * s * (e.hw + o), z + dx * s * (e.hw + o)];
        let mask = 0, first = 0;
        G.STEPS.forEach((o, i) => {
          if (i && o > e.walk - 0.25) return;
          const q = at(o);
          if (roadDist(...q) >= 0.3 && !inB(...q)) (mask |= 1 << i), (first ||= o);
        });
        // a strip with traffic on its far side as well is a median, not a pavement
        if (mask) for (let o = first + 0.6; o < first + 8; o += 0.6) {
          const q = at(o);
          if (inB(...q)) break;
          if (roadDist(...q, 1) < 0) { mask = 0; break; }
        }
        if (mask) paths.push(e.i, s, k, mask);
      }
    }
  }

  // ---- markings, parked cars, street trees, lamps
  const mark = [], markHigh = [], cars = [], trees = [], lamps = [], lampAt = new G.Hash(8);
  const lampNear = (x, z, r = 4.5) => [...lampAt.query(x - r, z - r, x + r, z + r)].find((l) => Math.hypot(l[0] - x, l[1] - z) < r);
  /** Where along a street its lamps stand. Under trolley wires the rows of both carriageways of an avenue are in line, so that one post between them serves both. */
  const lampRows = (e) => {
    const out = [], from = Math.max(e.ta, 2) + (e.wire ? 2 : 5), a = e.pts[0], b = e.pts[e.pts.length - 1];
    if (!e.wire) for (let d = from; d < e.len - 4; d += 27) out.push([d, out.length]);
    else {
      const t = (Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) / Math.PI) * 8) * Math.PI) / 8, side = t <= 0 ? t + Math.PI : t, row = (d) => { const p = along(e.pts, d); return Math.floor((p[0] * Math.cos(side) + p[1] * Math.sin(side)) / 27); };
      for (let d = from, was = row(d); d < e.len - Math.max(e.tb, 2) - 1; d += 0.5) { const now = row(d); if (now !== was) out.push([d, out.length]); was = now; }
    }
    return out;
  };
  /** up: how high the road is there, if it is not on the ground. */
  const line = (x0, z0, x1, z1, w, type, up) => {
    if (!mine((x0 + x1) / 2, (z0 + z1) / 2)) return;
    (up ? markHigh : mark).push(rel(x0, ox), rel(z0, oz), rel(x1, ox), rel(z1, oz), Math.round(w * 100), type);
    if (up) markHigh.push(Math.round(up(x0, z0) * 100), Math.round(up(x1, z1) * 100));
  };
  const upOn = (e) => e.high && ((x, z) => decks.up(e.whole, x, z));
  const onZebra = (x, z, r) => c.crossings.some((q) => Math.abs((x - q.x) * q.dx + (z - q.z) * q.dz) < r && Math.abs((x - q.x) * q.dz - (z - q.z) * q.dx) < q.hw + 0.5);
  const runLine = (e, off, from, to, dash, gap, w, type) => {
    for (let d = from; d < to - 0.4; d += dash + gap) {
      const a = along(e.pts, d), b = along(e.pts, Math.min(d + dash, to));
      if (onZebra((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1.7 + dash / 2)) continue;
      line(a[0] - a[3] * off, a[1] + a[2] * off, b[0] - b[3] * off, b[1] + b[2] * off, w, type, upOn(e));
    }
  };
  /** The same where another road comes out of this one or into it: nothing across the lanes of the other, or, along the lanes of the one that goes on, short pieces (see `mates` in delta.mjs). edge: a line at the edge of the road. */
  const partLine = (e, off, from, to, dash, gap, w, edge) => {
    if (!e.mates) return runLine(e, off, from, to, dash, gap, w, 0);
    const over = (d) => { const [x, z, dx, dz] = along(e.pts, d), px = x - dz * off, pz = z + dx * off; return e.mates.find((m) => m.pts.some((p, k) => k && segDist(px, pz, m.pts[k - 1], p) < m.hw - 0.15)); };
    for (let d = from, was = over(from), since = from; d <= to; d += 1) {
      const now = d + 1 > to ? null : over(d);
      if (now === was && d + 1 <= to) continue;
      if (!was) runLine(e, off, since, d + 1 > to ? to : d, dash, gap, w, 0);
      else if (was.lead && edge) runLine(e, off, since, d, 1.5, 1.5, 0.2, 0);
      else if (was.lead) runLine(e, off, since, d, dash, gap, w, 0);
      (was = now), (since = d);
    }
  };
  /** The stripes between two roads that part or meet, before the nose. */
  const stripes = (e, { end, rows }) => {
    const high = e.up && !low(e, end) && ((x, z) => decks.up(e, x, z));
    for (let k = 0; k < rows.length; k += 3) {
      const [ax, az, bx, bz] = rows[k], wide = Math.hypot(bx - ax, bz - az), to = rows[Math.min(rows.length - 1, k + Math.round(wide * 0.6))];
      if (wide < 0.7 || k + wide * 0.6 > rows.length) continue;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      line(mx, mz, to[0], to[1], 0.4, 0, high), line(mx, mz, to[2], to[3], 0.4, 0, high);
    }
  };
  for (const e of c.edges) for (const g of e.gores || []) stripes(e, g);
  const planted = new G.Hash(8), atStop = keepsClear(c.halts);
  // the head of a small tree hangs just where a light is looked for: none by a post, nor on the last bit of the way to it
  const views = new G.Hash(8);
  for (const { sight: [x, z, u, w] } of c.lights) {
    const v = [x + (u - x) * 0.45, z + (w - z) * 0.45, u, w];
    views.insert(Math.min(v[0], u) - 1.5, Math.min(v[1], w) - 1.5, Math.max(v[0], u) + 1.5, Math.max(v[1], w) + 1.5, v);
  }
  const plant = (x, z, gap, head = 1.4) => {
    for (const v of views.query(x - 1.5, z - 1.5, x + 1.5, z + 1.5)) if (segDist(x, z, [v[0], v[1]], [v[2], v[3]]) < head) return false;
    if (lampNear(x, z, 1.2) || postNear(x, z, 1.1)) return false;
    if (atStop(x, z, 0.8)) return false;
    for (const t of planted.query(x - gap, z - gap, x + gap, z + gap)) if (Math.hypot(t[0] - x, t[1] - z) < gap) return false;
    planted.insert(x, z, x, z, [x, z]);
    return true;
  };
  // street lamps first, so that the trees can keep clear of them
  for (const e of ground) {
    if ((e.walk < 1.4 && !e.fast && !e.leafy) || e.cls > 4) continue;
    for (const [d, k] of lampRows(e)) for (const s of e.wire ? [1, -1] : [k % 2 ? 1 : -1]) { // trolley wires hang between pairs of posts
      const [x, z, dx, dz] = along(e.pts, d);
      const off = s * (e.hw + (e.verge ? 1.1 : 0.35));
      const px = x - dz * off, pz = z + dx * off;
      if (inB(px, pz) || kerbDist(px, pz) < 0.2 || roadDist(px, pz) < 0.18 || c.lights.some((l) => Math.hypot(l.x - px, l.z - pz) < 0.9)) continue;
      if (lampNear(px, pz) || atStop(px, pz, 0.4)) continue;
      lampAt.insert(px, pz, px, pz, [px, pz]);
      if (mine(px, pz)) lamps.push(rel(px, ox), rel(pz, oz), q3(Math.atan2(-dx * s, dz * s)), e.cls <= 2 ? 1 : 0);
    }
  }
  // then the traffic signs, near where they are wanted: on the pavement, clear of houses, lamps and the way to a traffic light
  const traffic = [], postAt = new G.Hash(8), postNear = (x, z, r) => [...postAt.query(x - r, z - r, x + r, z + r)].find((p) => Math.hypot(p.x - x, p.z - z) < r);
  for (const s of c.signposts.sort((a, b) => b.w - a.w)) {
    const [u, v] = [s.dx, s.dz], big = s.s[0][0] === BOARD, half = big ? 1.15 : 0.36, out = s.left ? -1 : 1;
    const fits = (x, z) => {
      if (atStop(x, z, half + 0.3)) return false;
      if (inB(x, z) || lampNear(x, z, big ? 1.5 : 0.6) || postNear(x, z, big ? 3 : 1.2)) return false;
      for (const k of [-half, half]) if (inB(x - v * k, z + u * k) || roadDist(x - v * k, z + u * k) < (s.nose ? 0.02 : -0.12)) return false;
      if (c.fences.some((f) => segDist(x, z, [f[0], f[1]], [f[2], f[3]]) < half + 0.15)) return false;
      return !c.lights.some((l) => Math.hypot(l.x - x, l.z - z) < half + 0.6 || segDist(x, z, [l.sight[0], l.sight[1]], [l.sight[2], l.sight[3]]) < half + 0.4);
    };
    let at = null;
    if (s.nose) for (let d = 1.5; d < s.nose && !at; d += 0.4) { const p = [s.x + u * d, s.z + v * d]; if (roadDist(...p) > 0.42) { if (fits(...p)) at = p; break; } }
    else {
      const other = big ? null : postNear(s.x - v * out * 0.4, s.z + u * out * 0.4, 2.6);
      if (other && other.u * u + other.v * v > 0.9 && other.s.length < 2 && other.s[0][0] !== BOARD && !other.s.some((q) => q[0] === s.s[0][0])) { other.s.push(...s.s); continue; }
      for (const d of [0, -0.8, 0.8, -1.6, 1.6, -2.6, 2.6, -4, 4, -6]) {
        for (const o of big ? [1.45, 1.8] : [0.42, 0.62, 0.9]) {
          const p = [s.x + u * d - v * out * o, s.z + v * d + u * out * o];
          if (roadDist(...p) > 0.2 && fits(...p)) { at = p; break; }
        }
        if (at) break;
      }
    }
    if (!at) continue;
    const [x, z] = at, p = { x, z, u, v, s: [...s.s] };
    postAt.insert(x, z, x, z, p);
    if (mine(x, z)) traffic.push(p);
    if (s.w > 2) { const w = [x - u * 9 + v * out * 2, z - v * 9 - u * out * 2, x, z]; views.insert(Math.min(w[0], x) - 1.5, Math.min(w[1], z) - 1.5, Math.max(w[0], x) + 1.5, Math.max(w[1], z) + 1.5, w); }
  }
  for (const e of streets) {
    if (e.cls >= 6) continue;
    const wide = e.hw * 2;
    let parkR = 0, parkL = 0;
    if (e.cls === 4) (parkR = wide >= 6.2 ? 1 : 0), (parkL = wide >= 8.2 ? 1 : 0);
    else if (e.cls === 3 && !e.lanes) (parkR = wide >= 7.6 ? 1 : 0), (parkL = 0);
    const walked = !e.high && e.len > ZEBRA, zebraA = e.sa && walked, zebraB = e.sb && walked; // nobody is on foot on a bridge
    const from = e.ta + (zebraA ? 4.6 : 0), to = e.len - e.tb - (zebraB ? 4.6 : 0);
    if (e.cls <= 3 && to - from > 6) {
      const free = wide - (parkR + parkL) * 2;
      const shift = (parkL - parkR) * 1;
      if (e.one) {
        const n = Math.max(1, e.lanes || Math.floor(free / 3.1));
        const lw = Math.min(free / n, 3.6);
        for (let k = 1; k < n; k++) if (!(n > 1 && ((e.bus & 1 && k === n - 1) || (e.bus & 2 && k === 1)))) partLine(e, shift + (k - n / 2) * lw, from, to, 3, 4.5, 0.12);
      } else if (e.cls <= 1) {
        for (const s of [-0.13, 0.13]) runLine(e, shift + s, from, to, 6, 0, 0.1, 0);
      } else runLine(e, shift, from, to, 3, 3, 0.12, 0);
      if (e.cls <= 1) for (const s of [-1, 1]) partLine(e, s * (e.hw - 0.3), from, to, 6, 0, 0.12, true);
      // the lanes on either side of the double line, up to the bus lane if there is one
      if (PLACE.laned && !e.one && e.cls <= 1) for (const s of [1, -1]) {
        const bus = e.bus & (s > 0 ? 1 : 2) ? 1 : 0, n = (e.lanes >> 1) - bus, side = e.hw - 3.3 * bus;
        for (let k = 1; k < n; k++) runLine(e, (s * side * k) / n, from, to, 3, 4.5, 0.12, 0);
      }
      // a bus lane is parted from the others by a broken yellow line, and says whose it is
      for (const s of [1, -1]) {
        if (!(e.bus & (s > 0 ? 1 : 2)) || (e.one && e.lanes === 1)) continue;
        const n = Math.max(2, e.lanes || Math.floor(free / 3.1)), side = e.one ? (n / 2 - 1) * Math.min(free / n, 3.6) : e.hw - 3.3, mid = (side + e.hw) / 2;
        if (!e.one && side < 1.5) continue;
        runLine(e, s * side, from, to, 3, 1.5, 0.22, 1);
        for (let d = from + 14; d < to - 8; d += 95) {
          const [x, z, dx, dz] = along(e.pts, d);
          for (const [a, b, u, v] of BUSES) line(x - dz * s * mid + s * (dx * b - dz * a), z + dx * s * mid + s * (dz * b + dx * a), x - dz * s * mid + s * (dx * v - dz * u), z + dx * s * mid + s * (dz * v + dx * u), 0.13, 1, upOn(e));
        }
      }
    }
    for (const [on, node] of [[zebraA, e.ta], [zebraB, e.len - e.tb]]) {
      if (!on) continue;
      const dir = node === e.ta ? 1 : -1;
      const [x, z, dx, dz] = along(e.pts, node + dir * 1.6);
      for (let l = -e.hw + 0.5; l <= e.hw - 0.4; l += 1)
        line(x - dz * l - dx * 1.4, z + dx * l - dz * 1.4, x - dz * l + dx * 1.4, z + dx * l + dz * 1.4, 0.5, 0, upOn(e));
    }
    if (e.high) continue; // nobody parks there, and nothing grows
    // parked cars
    for (const [on, s] of [[parkR, 1], [parkL, -1]]) {
      if (!on) continue;
      const busy = 0.55 + 0.4 * G.rnd(e.i, 3);
      for (let d = Math.max(e.ta, 1) + 5.5, k = 0; d < e.len - Math.max(e.tb, 1) - 5.5; d += 5.3, k++) {
        const r = G.rnd(e.i, k, s + 7);
        if (r > busy) continue;
        const [x, z, dx, dz] = along(e.pts, d + (r - 0.3) * 0.5);
        const off = s * (e.hw - 1.0 - r * 0.12);
        const px = x - dz * off, pz = z + dx * off;
        if (!mine(px, pz) || kerbDist(px, pz, e) < 2.6 || inB(px, pz) || onZebra(px, pz, 4.3)) continue;
        const back = s < 0 && !e.one ? Math.PI : 0;
        cars.push(rel(px, ox), rel(pz, oz), q3(Math.atan2(dz, dx) + back + (r - 0.3) * 0.06), Math.floor(G.rnd(e.i, k, s + 90) * 1000));
      }
    }
    if (e.park) {
      // cars left along the right-hand kerb of narrow one-way streets
      for (let d = Math.max(from, 1) + 3.4, k = 0; d < to - 4.4; k++) {
        const r = G.rnd(e.i, k, 61), r2 = G.rnd(e.i, k, 62), [x, z, dx, dz] = along(e.pts, d), off = e.hw - 0.98 - r * 0.06, px = x - dz * off, pz = z + dx * off;
        d += 4.75 + r2 * 0.9;
        if (G.rnd(e.i, k, 63) < 0.17 || !mine(px, pz) || kerbDist(px, pz, e) < 2.6 || inB(px, pz) || onZebra(px, pz, 4.3)) continue;
        cars.push(rel(px, ox), rel(pz, oz), q3(Math.atan2(dz, dx) + (r2 - 0.5) * 0.03 + (G.rnd(e.i, k, 64) < 0.1 ? Math.PI : 0)), Math.floor(G.rnd(e.i, k, 65) * 1000));
      }
    }
    // street trees: some streets are leafy, some bare
    if ((e.walk >= 1.4 || e.leafy) && e.cls <= 4 && e.tree !== null) {
      const leafy = e.leafy ? 0.96 : G.rnd(e.die, 11) * 0.6 + (e.cls <= 3 ? 0.35 : 0.12);
      for (const s of [-1, 1])
        for (let d = Math.max(e.ta, 2) + 3, k = 0; d < e.len - Math.max(e.tb, 2) - 3; d += e.tree === ORANGE ? 7.5 : e.tree === PLANE ? 9.5 : e.tree === PRIVET ? 6.8 : 8.5, k++) {
          const r = G.rnd(e.i, k, s + 30);
          if (r > leafy) continue;
          const [x, z, dx, dz] = along(e.pts, d);
          let off = s * (e.hw + 0.7), px = x - dz * off, pz = z + dx * off;
          const across = kerbDist(px, pz, e);
          if (across > -0.6 && across < 3.4) (off += (s * (across - 0.7)) / 2), (px = x - dz * off), (pz = z + dx * off); // one row down the middle of an island
          if (!mine(px, pz) || inB(px, pz) || inB(px - dz * s * 0.9, pz + dx * s * 0.9) || kerbDist(px, pz) < 0.45 || roadDist(px, pz) < 0.42) continue;
          // a crown needs room before the balconies
          const room = [2.4, 1.7].findIndex((r) => !inB(px - dz * s * r, pz + dx * s * r)), kind = e.tree === PLANE && room ? (room === 1 ? MULBERRY : SLIM) : e.tree === MULBERRY && room === -1 ? SLIM : e.tree;
          if (!plant(px, pz, across < 3.4 ? 5.5 : 3.2, kind === PLANE ? 2.6 : 1.4)) continue;
          trees.push(rel(px, ox), rel(pz, oz), kind, Math.round((0.75 + 0.45 * G.rnd(e.i, k, 31)) * (e.gap < 5.5 || kind === PRIVET && e.tree !== PRIVET ? 0.72 : 1) * 100));
        }
    }
  }
  // nobody parks where the bus pulls in, nor just before a street goes up or down: whoever comes off the ramp would see the car too late
  const ramps = decks ? c.edges.filter((e) => e.up) : [], foot = (x, z) => ramps.some((e) => {
    const [off, s] = onStreet(e, x, z), end = s < 0.1 || s > e.len - 0.1, reach = FOOT - (end ? off : 0); // on the street before it as well
    if (!end && off > e.hw + 1.6) return false;
    for (let d = -reach; d <= reach; d += 5) if (Math.abs(liftAt(e, s + d)) >= FLAT) return true;
    return false;
  });
  for (let k = cars.length - 4; k >= 0; k -= 4) { const x = ox + cars[k] / Q, z = oz + cars[k + 1] / Q; if (c.halts.some((s) => Math.hypot(s.x - x, s.z - z) < 9) || foot(x, z)) cars.splice(k, 4); }
  for (const { x, z, dx, dz, hw } of c.crossings)
    for (let l = -hw + 0.5; l <= hw - 0.4; l += 1) line(x - dz * l - dx * 1.5, z + dx * l - dz * 1.5, x - dz * l + dx * 1.5, z + dx * l + dz * 1.5, 0.5, 0);
  for (const l of c.stopLines) line(...l, 0.4, 0, decks?.across(l));
  const open = c.parks.filter((p) => p.kind === 3 || p.kind === 4), bare = (x, z) => open.some((p) => G.pointInRing(x, z, p.ring)); // water, playing fields
  for (const [x, z, kind, apart = 2.2] of c.trees)
    if (mine(x, z) && !inB(x, z) && roadDist(x, z) > 0.3 && !bare(x, z) && plant(x, z, apart)) trees.push(rel(x, ox), rel(z, oz), kind, 80 + Math.round(50 * G.rnd(Math.round(x), Math.round(z), 5)));
  // oleanders on the medians
  if (median.length) {
    const low = ClipperLib.Clipper.CleanPolygons(median, 5).filter((r) => r.length > 2).map((r) => r.map((p) => [p.X / SC + ox, p.Y / SC + oz]));
    for (const ring of low) {
      if (Math.abs(G.ringArea(ring)) > 2500) continue;
      const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
      for (let gx = Math.floor(Math.min(...xs) / 1.7); gx * 1.7 < Math.max(...xs); gx++)
        for (let gz = Math.floor(Math.min(...zs) / 1.7); gz * 1.7 < Math.max(...zs); gz++) {
          const x = (gx + 0.2 + 0.6 * G.rnd(gx, gz, 21)) * 1.7, z = (gz + 0.2 + 0.6 * G.rnd(gx, gz, 22)) * 1.7;
          if (!mine(x, z) || G.rnd(gx, gz, 23) > 0.72 || low.reduce((n, r) => n + G.pointInRing(x, z, r), 0) % 2 === 0 || inB(x, z) || roadDist(x, z) < 0.9) continue;
          if (plant(x, z, 1.15, 0.5)) trees.push(rel(x, ox), rel(z, oz), OLEANDER, Math.round((0.7 + 0.45 * G.rnd(gx, gz, 24)) * 100));
        }
    }
  }
  // bushes in the grass between the ramps, in groups and well away from the road, where nobody has to look past them
  if (verge.length) {
    const green = verge.map((r) => r.map((p) => [p.X / SC + ox, p.Y / SC + oz])), step = 1.9;
    for (let gx = Math.floor(ox / step); gx * step < ox + S; gx++) for (let gz = Math.floor(oz / step); gz * step < oz + S; gz++) {
      const x = (gx + 0.2 + 0.6 * G.rnd(gx, gz, 41)) * step, z = (gz + 0.2 + 0.6 * G.rnd(gx, gz, 42)) * step;
      if (!mine(x, z) || G.rnd(Math.floor(gx / 5), Math.floor(gz / 5), 43) > 0.4 || G.rnd(gx, gz, 44) > 0.6 || roadDist(x, z) < 2.4 || green.reduce((n, r) => n + G.pointInRing(x, z, r), 0) % 2 === 0 || inB(x, z)) continue;
      if (plant(x, z, 1.4, 0.5)) trees.push(rel(x, ox), rel(z, oz), OLEANDER, Math.round((0.6 + 0.4 * G.rnd(gx, gz, 45)) * 100));
    }
  }
  // cemeteries: x, z, direction, kind and size (see cemetery.mjs) of every tomb, and the walls round them
  const tombs = [], fences = [], resting = c.parks.filter((p) => p.kind === 6), atRest = (x, z) => resting.some((p) => G.pointInRing(x, z, p.ring));
  graves(c, [ox, oz, ox + S, oz + S], {
    width: pedW, inB, roadDist, plant,
    tree: (x, z, kind, size) => mine(x, z) && trees.push(rel(x, ox), rel(z, oz), kind, Math.round(size * 100)),
    tomb: (x, z, a, kind, size) => mine(x, z) && tombs.push(rel(x, ox), rel(z, oz), q3(a), kind * 1000 + Math.round(size * 100)),
  });
  for (const [ax, az, bx, bz, h, gate] of c.fences) if (mine((ax + bx) / 2, (az + bz) / 2)) fences.push(rel(ax, ox), rel(az, oz), rel(bx, ox), rel(bz, oz), Math.round(h * 10), gate);
  // park and hillside trees on a jittered lattice
  const step = 7;
  const parks = c.parks.filter((p) => p.kind === 1 || p.kind === 2).map((p) => ({ ...p, area: Math.abs(G.ringArea(p.ring)) }));
  if (parks.length)
    for (let gx = Math.floor(ox / step); gx * step < ox + S; gx++)
      for (let gz = Math.floor(oz / step); gz * step < oz + S; gz++) {
        const x = (gx + 0.15 + 0.7 * G.rnd(gx, gz, 1)) * step, z = (gz + 0.15 + 0.7 * G.rnd(gx, gz, 2)) * step;
        if (!mine(x, z)) continue;
        const p = parks.find((p) => G.pointInRing(x, z, p.ring));
        if (!p) continue;
        const r = G.rnd(gx, gz, 3);
        if (r > (p.kind === 2 ? 0.8 : p.area > 20000 ? 0.62 : 0.42)) continue;
        if (inB(x, z) || bare(x, z) || atRest(x, z) || roadDist(x, z) < 1.2 || !plant(x, z, 2.6)) continue;
        let onPath = false;
        for (const f of c.peds) {
          if (f.area) onPath = G.pointInRing(x, z, f.pts);
          else for (let k = 1; k < f.pts.length && !onPath; k++) onPath = segDist(x, z, f.pts[k - 1], f.pts[k]) < pedW[f.kind] + 0.8;
          if (onPath) break;
        }
        if (onPath) continue;
        const t = G.rnd(gx, gz, 6);
        const kind = p.kind === 2 ? (t < 0.8 ? 2 : t < 0.92 ? 3 : 1) : t < GROVE[0] ? 2 : t < GROVE[1] ? 3 : t < GROVE[2] ? PALM : t < GROVE[3] ? PLANE : t < GROVE[4] ? ORANGE : MULBERRY;
        trees.push(rel(x, ox), rel(z, oz), kind, Math.round((0.75 + 0.6 * G.rnd(gx, gz, 7)) * 100));
      }

  // ---- junctions: signals and street name signs
  const signals = [], signalUp = [], signs = [];
  // what it shows, whether it hangs on a post that is there already, and how long its arm is in quarters of a metre
  let astray = 0;
  const signal = (l) => signals.push(rel(l.x, ox), rel(l.z, oz), q3(l.a), l.cl, l.ph + (l.bare ? 4 : 0) + l.arm * 4 * 8);
  for (const l of c.lights) if (mine(l.x, l.z)) (astray += roadDist(l.x, l.z) < 0.1 || inB(l.x, l.z) ? 1 : 0), signal(l);
  for (const l of raised) if (mine(l.x, l.z)) signal(l), signalUp.push(Math.round(l.up * 100));
  for (const n of c.nodes) {
    if (!mine(n.x, n.z)) continue;
    const arms = n.arms.slice().sort((a, b) => a.ang - b.ang);
    let placed = 0;
    for (let i = 0; i < arms.length && placed < 2; i++) {
      const a = arms[i], b = arms[(i + 1) % arms.length];
      if (!a.name[0] || !b.name[0] || a.name[0] === b.name[0]) continue;
      const th = (b.ang - a.ang + Math.PI * 2) % (Math.PI * 2);
      if (th < 0.7 || th > 2.7) continue;
      let x = 0, z = 0, ok = false;
      for (let o = 0.7; o < 2.4 && !ok; o += 0.15) {
        const wa = (a.hw + o) / Math.sin(th), wb = (b.hw + o) / Math.sin(th);
        (x = n.x + Math.cos(a.ang) * wb + Math.cos(b.ang) * wa), (z = n.z + Math.sin(a.ang) * wb + Math.sin(b.ang) * wa), (ok = roadDist(x, z) > 0.25 && !postNear(x, z, 0.9));
        if (inB(x, z)) break;
      }
      if (!ok || inB(x, z)) continue;
      signs.push([rel(x, ox), rel(z, oz), q3(a.ang), a.name[0], a.name[1], q3(b.ang), b.name[0], b.name[1]]);
      placed++;
    }
  }

  // ---- buildings owned by this chunk
  const shut = inB;
  inB = houses(c.buildings);
  const bld = [];
  let nb = 0;
  const walls = [];
  for (const b of c.buildings) {
    const own = mine(b.cx, b.cz);
    const recs = [];
    for (const r of b.rings) {
      recs.push(r.length);
      for (let i = 0; i < r.length; i++) {
        const p = r[i], q = r[(i + 1) % r.length];
        const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
        const nx = dz / l, nz = -dx / l;
        const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
        let flag = 2, on = null;
        if (inB(mx + nx * 0.6, mz + nz * 0.6, b)) flag = 0;
        else {
          for (const s of rh.query(mx, mz, mx, mz)) {
            if (s.e.cls >= 6) continue;
            const sx = s.b[0] - s.a[0], sz = s.b[1] - s.a[1], sl = Math.hypot(sx, sz) || 1;
            if (Math.abs((nx * sx + nz * sz) / sl) > 0.75) continue; // wall is side-on to this street
            const side = (s.a[0] + sx / 2 - mx) * nx + (s.a[1] + sz / 2 - mz) * nz;
            if (side > 0 && segDist(mx, mz, s.a, s.b) < s.e.hw + 9 && !inB(mx + nx * 2.5, mz + nz * 2.5, b)) {
              (flag = 1), (on = s.e);
              break;
            }
          }
        }
        // fronts across a square or a wide pavement, with nothing in between
        if (flag === 2 && l > 3) {
          for (const s of rh.query(mx - 22, mz - 22, mx + 22, mz + 22)) {
            if (s.e.cls >= 5) continue;
            const sx = s.b[0] - s.a[0], sz = s.b[1] - s.a[1];
            const t = Math.min(Math.max(((mx - s.a[0]) * sx + (mz - s.a[1]) * sz) / (sx * sx + sz * sz || 1), 0), 1);
            const ex = s.a[0] + sx * t - mx, ez = s.a[1] + sz * t - mz, d = Math.hypot(ex, ez);
            if (d > s.e.hw + 34 || (ex * nx + ez * nz) / d < 0.75) continue;
            let open = true;
            for (let k = 1.5; k < d && open; k += 2) open = !inB(mx + (ex / d) * k, mz + (ez / d) * k);
            if (open) {
              (flag = 1), (on = s.e);
              break;
            }
          }
        }
        // how busy the street is, from 0 to 3, by its class and by the shops the map knows nearby: that many shops get a sign
        let busy = 0;
        if (flag === 1) {
          walls.push({ p, dx: dx / l, dz: dz / l, l, nx, nz, used: [], h: b.height, own, b });
          const n = c.pois.reduce((s, q) => s + (Math.hypot(q.x - mx, q.z - mz) < 45), 0);
          busy = Math.min(3, Math.max(on.cls <= 2 ? 2 : on.cls === 3 ? 1 : 0, n >= 8 ? 3 : n >= 4 ? 2 : n ? 1 : 0) + (on.cls <= 2 && n > 2));
        }
        recs.push(rel(p[0], ox), rel(p[1], oz), flag + busy * 4 + (b.own?.wall === i && r === b.rings[0] ? (1 + Math.round(b.own.back * 10)) * 16 : 0)); // the front of a house that is made up (infill.mjs) says so, and how deep its yard is, in decimetres
      }
    }
    if (!own) continue;
    nb++;
    bld.push(b.style, b.levels, Math.round(b.height * 10), b.seed, Math.min(Math.round(b.area), 32000), b.rings.length, ...recs);
  }

  // ---- narrow pavements have no room for posts: there the lamps hang from the walls, where two houses meet and no balcony is in the way
  const corners = new Map();
  for (const w of walls) {
    if (w.l < 2.5 || w.h < 7) continue;
    for (const t of [0.06, w.l - 0.06]) {
      const x = w.p[0] + w.dx * t, z = w.p[1] + w.dz * t;
      let best = null;
      for (const { e, a, b } of rh.query(x, z, x, z)) {
        if (e.cls > 5 || e.walk >= 1.4 || e.high) continue;
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, u = ((x - a[0]) * dx + (z - a[1]) * dz) / l, side = ((z - a[1]) * dx - (x - a[0]) * dz) / l;
        // it must look across this street, from close by
        if (u < 0 || u > l || Math.abs(side) > e.hw + 3.2 || (w.nx * -dz + w.nz * dx) * side > -0.8 * l * Math.abs(side)) continue;
        if (!best || Math.abs(side) < Math.abs(best.side)) best = { e, side, d: e.pts.slice(1, e.pts.indexOf(b)).reduce((s, p, k) => s + Math.hypot(p[0] - e.pts[k][0], p[1] - e.pts[k][1]), u), x, z, w };
      }
      if (best) corners.has(best.e) ? corners.get(best.e).push(best) : corners.set(best.e, [best]);
    }
  }
  for (const [e, list] of corners) {
    list.sort((a, b) => a.d - b.d || a.side - b.side);
    for (let last = -9, s = 0, k = 0; k < list.length; k++) {
      if (list[k].d < last + 19) continue;
      // the other side of the street next, if it has a place not much further on
      const c = list.slice(k).find((o) => o.d < list[k].d + 9 && Math.sign(o.side) === -s) || list[k];
      (last = c.d), (s = Math.sign(c.side));
      if (mine(c.x, c.z) && !inB(c.x + c.w.nx * 1.6, c.z + c.w.nz * 1.6)) lamps.push(rel(c.x, ox), rel(c.z, oz), q3(Math.atan2(c.w.nz, c.w.nx)), 2);
    }
  }

  inB = shut;

  // ---- shop signs
  const shops = [], kiosks = [];
  for (const p of c.pois) {
    if (p.kind === 3) {
      if (!mine(p.x, p.z)) continue;
      const near = kiosks.some((k) => Math.hypot(k[0] - rel(p.x, ox), k[1] - rel(p.z, oz)) < 5 * Q);
      if (!near && !inB(p.x, p.z) && roadDist(p.x, p.z) > (p.w ? 0.4 : 1)) kiosks.push([rel(p.x, ox), rel(p.z, oz), q3(p.a ?? G.rnd(p.x, p.z) * 3), Math.round((p.w ?? 2.8) * 100)]);
      continue;
    }
    let bd = 14, hit = null;
    for (const w of walls) {
      if (w.l < 2.6) continue;
      const t = Math.min(Math.max((p.x - w.p[0]) * w.dx + (p.z - w.p[1]) * w.dz, 0), w.l);
      const d = Math.hypot(w.p[0] + w.dx * t - p.x, w.p[1] + w.dz * t - p.z);
      if (d < bd) (bd = d), (hit = { w, t });
    }
    // shops go with the house they are in; a modelled building has no place for a board
    if (!hit || !hit.w.own || hit.w.b.style === 6 || hit.w.b.style === 4) continue;
    const { w } = hit;
    const width = Math.min(Math.max(p.name.length * 0.27, 1.8), 4.6, w.l - 0.4);
    const half = width / 2 + 0.15;
    let spot = null;
    for (let s = 0; s < w.l && spot === null; s += 0.5)
      for (const t of [hit.t + s, hit.t - s])
        if (t >= half && t <= w.l - half && w.used.every((u) => Math.abs(u[0] - t) > u[1] + half)) {
          spot = t;
          break;
        }
    if (spot === null) continue;
    w.used.push([spot, half]);
    shops.push([rel(w.p[0] + w.dx * spot, ox), rel(w.p[1] + w.dz * spot, oz), q3(Math.atan2(w.nz, w.nx)), Math.round(width * 100), p.name, p.kind]);
  }

  // ---- what stands about on Athenian pavements
  // 0 scooter, 1 wheelie bins, 2 planter, 3 telecom cabinet, 5 bench, 6 bollard, 7 litter bin
  const stuff = [], wires = [], taken = new G.Hash(6);
  const spot = (x, z, r) => taken.insert(x - r, z - r, x + r, z + r, [x, z, r]);
  for (let k = 0; k < trees.length; k += 4) spot(ox + trees[k] / Q, oz + trees[k + 1] / Q, 0.45);
  for (let k = 0; k < lamps.length; k += 4) spot(ox + lamps[k] / Q, oz + lamps[k + 1] / Q, 0.3);
  for (let k = 0; k < signals.length - signalUp.length * 5; k += 5) spot(ox + signals[k] / Q, oz + signals[k + 1] / Q, 0.5);
  for (const p of traffic) spot(p.x, p.z, 0.3);
  for (const k of kiosks) spot(ox + k[0] / Q, oz + k[1] / Q, 2.6);
  const put = (x, z, a, type, r, kerb = r) => {
    if (!mine(x, z) || inB(x, z) || roadDist(x, z) < kerb) return false;
    if (atStop(x, z, r + 0.3)) return false;
    for (const t of taken.query(x - r, z - r, x + r, z + r)) if (Math.hypot(t[0] - x, t[1] - z) < t[2] + r) return false;
    for (let k = 0; k < 6; k++) if (inB(x + Math.cos(k * 1.05) * (r + 0.25), z + Math.sin(k * 1.05) * (r + 0.25))) return false;
    stuff.push(rel(x, ox), rel(z, oz), q3(a), type);
    spot(x, z, r);
    return true;
  };
  for (const e of ground) {
    if (e.cls >= 6 || e.walk < 1.1) continue;
    const parked = e.cls === 4 && e.hw * 2 >= 6.2;
    for (const s of [-1, 1])
      for (let d = Math.max(e.ta, 2) + 5, k = 0; d < e.len - Math.max(e.tb, 2) - 5; d += 5.5, k++) {
        const r = G.rnd(e.i, k, s + 80);
        const at = (dd, o) => {
          const [x, z, dx, dz] = along(e.pts, dd);
          return [x - dz * s * (e.hw + o), z + dx * s * (e.hw + o), Math.atan2(dz, dx)];
        };
        const busy = e.cls <= 3 ? 1.25 : 1;
        if (r < 0.15 * busy) {
          for (let q = 0; q < 1 + Math.floor(r * 20); q++) {
            const [x, z, a] = at(d + q * 0.85, e.walk > 1.8 ? 1.0 : 0.72);
            put(x, z, a + s * (e.walk > 1.8 ? 1.15 : 0.25) + (G.rnd(e.i, k, q + 5) - 0.5) * 0.3, 0, 0.36, 0.3);
          }
        } else if (r < 0.19 && e.cls >= 3 && !(parked && s > 0)) {
          for (let q = 0; q < 2; q++) {
            const [x, z, a] = at(d + q * 1.45, 0.62);
            put(x, z, a + (s > 0 ? 0 : Math.PI) + (G.rnd(e.i, k, q) - 0.5) * 0.25, 1, 0.6, 0.05);
          }
        } else if (r < 0.215) {
          const [x, z, a] = at(d, e.walk - 0.35);
          put(x, z, a + (s > 0 ? 0 : Math.PI), 3, 0.28, 0.5);
        } else if (r < 0.25 && e.walk > 2.2) {
          const [x, z, a] = at(d, 0.75);
          put(x, z, a, 2, 0.6, 0.2);
        } else if (r < 0.31 && e.cls >= 3) {
          for (let q = 0; q < 4; q++) {
            const [x, z, a] = at(d + q * 1.35, 0.3);
            put(x, z, a, 6, 0.1, 0.12);
          }
        } else if (r < 0.345) {
          const [x, z, a] = at(d, 0.45);
          put(x, z, a + (s > 0 ? 0 : Math.PI), 7, 0.25, 0.2);
        }
      }
  }
  // trolleybus wires, where the trolleys really run, hung between lamp posts or from the walls
  for (const e of ground) {
    if (!e.wire) continue;
    const rows = e.one ? [e.hw * 0.3 - 0.25, e.hw * 0.3 + 0.25] : [e.hw * 0.45 - 0.25, e.hw * 0.45 + 0.25, -e.hw * 0.45 - 0.25, -e.hw * 0.45 + 0.25];
    const n = Math.max(1, Math.round(e.len / 13));
    for (let k = 0; k < n; k++) {
      const a = along(e.pts, (e.len * k) / n), b = along(e.pts, (e.len * (k + 1)) / n);
      if (!mine((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
      for (const o of rows) wires.push(rel(a[0] - a[3] * o, ox), rel(a[1] + a[2] * o, oz), 56, rel(b[0] - b[3] * o, ox), rel(b[1] + b[2] * o, oz), 56);
    }
    for (const [d] of lampRows(e)) {
      const [x, z, dx, dz] = along(e.pts, d);
      if (!mine(x, z)) continue;
      const ends = [1, -1].map((s) => {
        const at = (o) => [x - dz * s * o, z + dx * s * o], post = lampNear(...at(e.hw + 0.35));
        if (post) return post;
        for (let o = e.hw + 0.4; o < e.hw + 5; o += 0.2) if (inB(...at(o))) return at(o);
      });
      if (ends[0] && ends[1]) for (const p of ends) wires.push(rel(p[0], ox), rel(p[1], oz), 66, rel(x, ox), rel(z, oz), 58);
    }
  }
  // benches and planters along the paths of squares and parks
  for (const f of c.peds) {
    if (f.area || !/^(footway|pedestrian)$/.test(f.kind) || atRest(...f.pts[f.pts.length >> 1])) continue;
    let len = 0;
    for (let k = 1; k < f.pts.length; k++) len += Math.hypot(f.pts[k][0] - f.pts[k - 1][0], f.pts[k][1] - f.pts[k - 1][1]);
    for (let d = 5, k = 0; d < len - 4; d += 9, k++) {
      const [x, z, dx, dz] = along(f.pts, d), r = G.rnd(Math.round(x), Math.round(z), 60), s = r * 40 % 2 < 1 ? 1 : -1, o = pedW[f.kind] + 0.1;
      if (r < 0.22) put(x - dz * s * o, z + dx * s * o, Math.atan2(dz, dx) + (s > 0 ? 0 : Math.PI), 5, 0.8, 1.6);
      else if (r < 0.3) put(x - dz * s * o, z + dx * s * o, Math.atan2(dz, dx), 2, 0.6, 1.6);
      if (k % 2 === 0 && Math.hypot(x - 8, z + 7) > 75) put(x + dz * s * o, z - dx * s * o, 0, 8, 0.25, 1);
    }
  }
  sections.stuff = Int16Array.from(stuff);
  sections.tombs = Int16Array.from(tombs);
  sections.fences = Int16Array.from(fences);
  sections.wires = Int16Array.from(wires);
  sections.mark = Int16Array.from(mark);
  if (decks) {
    sections.markHigh = Int16Array.from(markHigh);
    sections.deckP = Int16Array.from(decks.pos), sections.deckI = decks.pos.length / 4 > 65535 ? Uint32Array.from(decks.idx) : Uint16Array.from(decks.idx), sections.rails = Int16Array.from(decks.rails);
    sections.dark = Int16Array.from(decks.dark);
  }
  const onRoad = (x, z) => decks?.filled.reduce((n, r) => n + G.pointInRing((x - ox) * SC, (z - oz) * SC, r.map((p) => [p.X, p.Y])), 0) % 2 === 1; // where a road is wider than its lanes
  for (const [x, z, a, up] of c.high) if (mine(x, z) && !onRoad(x, z)) lamps.push(rel(x, ox), rel(z, oz), q3(a), 10 + Math.round(up * Q));
  sections.cars = Int16Array.from(cars);
  sections.trees = Int16Array.from(trees);
  sections.lamps = Int16Array.from(lamps);
  sections.signals = Int16Array.from(signals);
  if (signalUp.length) sections.signalUp = Int16Array.from(signalUp); // of the last ones, in cm
  sections.bld = Int16Array.from(bld);

  // ---- write
  const head = { s: {}, nb, signs, shops, kiosks, traffic: traffic.map((p) => [rel(p.x, ox), rel(p.z, oz), q3(Math.atan2(p.v, p.u)), p.s]) };
  head.halts = c.halts.filter((s) => mine(s.x, s.z)).map((s) => [rel(s.x, ox), rel(s.z, oz), q3(s.a), s.roof ? s.n : -1, s.name, s.lines.join(' ')]);
  let off = 0;
  const parts = [];
  for (const [k, a] of Object.entries(sections)) {
    if (!a.length) continue;
    head.s[k] = [a.BYTES_PER_ELEMENT === 4 ? 'u4' : a instanceof Uint16Array ? 'u2' : 'i2', off, a.length];
    const buf = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
    const pad = (4 - (buf.length % 4)) % 4;
    parts.push(buf, Buffer.alloc(pad));
    off += buf.length + pad;
  }
  let json = Buffer.from(JSON.stringify(head), 'utf8');
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(json.length);
  const file = Buffer.concat([len, json, ...parts]);
  fs.writeFileSync(path.join(workerData.out, `${c.i}_${c.j}.bin`), file);
  return [{
    MB: file.length / 1e6, buildings: nb, surfaceTris: tris, kerbs: sections.kerb.length / 4, ...(sections.quay && { quays: sections.quay.length / 4 }), ...(decks && { deckTris: decks.idx.length / 3, rails: decks.rails.length / 6 }), marks: mark.length / 6, cars: cars.length / 4,
    trees: trees.length / 4, lamps: lamps.length / 4, signals: signals.length / 5, astray, signs: signs.length, traffic: traffic.length, shops: shops.length, kiosks: kiosks.length, stuff: stuff.length / 4, tombs: tombs.length / 4, wires: wires.length / 6,
  }, paths];
}

parentPort.on('message', (c) => {
  if (c.stops) {
    // the lights of one junction. Measured from the corner of a chunk, or the kerbs would come out a hair different from the ones that are drawn
    const [x, z] = [G.X0, G.Z0].map((o, i) => o + Math.floor((c.stops[0].pts[0][i] - o) / G.CHUNK) * G.CHUNK);
    return parentPort.postMessage({ lights: posts(c.stops, { ...paved(c.edges, x, z), inB: houses(c.buildings), H, raised: c.raised }) });
  }
  if (c.station) {
    const [x, z] = [G.X0, G.Z0].map((o, i) => o + Math.floor(((i ? c.station.z : c.station.x) - o) / G.CHUNK) * G.CHUNK);
    return parentPort.postMessage({ station: c.station, at: (c.station.open ? fitted : place)(c.station, { edges: c.edges, lights: c.posts, shut: c.shut, posts: PLACE.metro.posts, ...paved(c.edges, x, z), inB: houses(c.buildings) }) });
  }
  if (c.ask) {
    const { roadDist } = paved(c.edges, G.X0 + c.i * G.CHUNK, G.Z0 + c.j * G.CHUNK), stalls = c.pois.filter((p) => p.kind === 3);
    const free = (x, z, r, roof) => !stalls.some((p) => Math.hypot(p.x - x, p.z - z) < 2.6 + r) && !c.crossings.some((q) => Math.abs((x - q.x) * q.dx + (z - q.z) * q.dz) < 2.2 + r && Math.hypot(x - q.x, z - q.z) < q.hw + 6)
      && !c.lights.some((l) => Math.hypot(l.x - x, l.z - z) < 0.5 + r || (roof && segDist(x, z, l.sight.slice(0, 2), l.sight.slice(2)) < r));
    return parentPort.postMessage({ halts: stand(c.ask, { kerb: roadDist, inB: houses(c.buildings), free }) });
  }
  const [stats, paths] = build(c);
  parentPort.postMessage({ i: c.i, j: c.j, stats, paths });
});
