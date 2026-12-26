import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inSight, posts } from '../../tools/posts.mjs';
import { X0, Z0, CHUNK } from '../../tools/geo.mjs';
import { FOLDERS, inPublic, lit, sheet, whole } from '../../tools/whole.mjs';
import { Flow } from './flow.js';
import { Nav, lightState } from './nav.js';

/** Streets from a few lines: nodes [x, z, group of lights], edges [from, to, class, one-way, half width], swap: see nav.js. */
const town = (nodes, edges, swap) => new Nav().read({
  names: [['', '']], boundary: [], swap,
  nodes: nodes.map(([x, z, cl]) => (cl ? [x * 10, z * 10, cl, 0] : [x * 10, z * 10])),
  edges: edges.map(([a, b, cls = 3, one = 0, hw = 4]) => [a, b, cls, 0, one, hw * 10, 50, 1, 0, [nodes[a], nodes[b]].flatMap(([x, z]) => [x * 10, z * 10]), 15, 0, 0]),
});
const where = (nav) => nav.stops.map((s) => `${s.e.a}-${s.e.b}${s.dir > 0 ? '>' : '<'} ${s.s.toFixed(1)}`).sort();
const turned = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test('at a crossroads everybody waits before the zebra, and the two streets take turns', () => {
  const nav = town([[0, 0, 1], [-100, 0], [100, 0], [0, -100], [0, 100]], [[1, 0], [2, 0], [3, 0], [0, 4, 3, 1]]);
  assert.deepEqual(where(nav), ['1-0> 89.6', '2-0> 89.6', '3-0> 89.6']); // not in the street that only leads away
  assert.deepEqual(nav.stops.map((s) => s.ph), [0, 0, 1]);
  for (let t = 0; t < 46; t++) assert.ok(lightState(1, 0, t) === 2 || lightState(1, 1, t) === 2, 'both open');
});
test('two streets that cross each other take turns, though they point the same way', () => {
  // one turns to the north over the way of the other, which goes on to the west: as at the port of Piraeus
  const nav = town([[0, 0, 1], [100, 0], [-100, 6], [0, -100], [-100, -12]], [[1, 0, 3, 1], [2, 0, 3, 1], [0, 3, 3, 1], [0, 4, 3, 1]]), [over, turns] = nav.stops, west = nav.edges[3];
  assert.deepEqual([over.ph, turns.ph], [1, 0]);
  for (let t = 0; t < 46; t++) assert.ok(nav.signal(over.e, 1, t) === 2 || nav.signal(turns.e, 1, t) === 2, 'both open'), assert.ok(nav.signal(over.e, 1, t) !== 0 || nav.signal(west, -1, t) !== 2, 'and nobody on foot walks into those who come across');
  // where people go over a road with cars both ways, both have to have red at the same time
  assert.deepEqual(town([[0, 0, 1], [-100, 0], [100, 0], [0, -100]], [[1, 0], [2, 0], [0, 3, 3, 1]]).stops.map((s) => s.ph), [0, 0]);
});
test('by hand one of two streets side by side gets the other green, and people on foot mind it too', () => {
  // two avenues come from the east and go on into the same one, which has cars towards them: nobody can tell their lights apart, so nothing happens by itself
  const nodes = [[0, 0, 1], [100, -12], [100, 12], [-100, 0], [0, 100]], edges = [[1, 0, 1], [2, 0, 1], [0, 3, 1], [4, 0]], nav = town(nodes, edges);
  assert.deepEqual(nav.stops.map((s) => s.ph), [0, 0, 0, 1]);
  const other = town(nodes, edges, [[1, 1]]), [north, south, west] = other.edges, all = Array.from({ length: 46 }, (_, t) => t);
  assert.deepEqual([north, south].map((e) => e.stop[1].ph), [0, 1]);
  assert.ok(all.every((t) => other.signal(north, 1, t) === 2 || other.signal(south, 1, t) === 2), 'they take turns');
  assert.ok(all.some((t) => nav.walk(nav.edges[2], -1, t)) && all.every((t) => !other.walk(west, -1, t) || other.signal(south, 1, t) === 2), 'nobody walks into those who come across');
});
test('an avenue with a strip down the middle: nobody waits in between', () => {
  const nav = town([[0, -7, 1], [0, 7, 1], [-100, -7], [100, -7], [-100, 7], [100, 7], [0, -90], [0, 90]], [[3, 0, 1, 1], [0, 2, 1, 1], [4, 1, 1, 1], [1, 5, 1, 1], [6, 0], [0, 1], [1, 7]]);
  assert.deepEqual(where(nav), ['1-7< 72.6', '3-0> 89.6', '4-1> 89.6', '6-0> 72.6']);
});
test('where the last bit of a street is too short, the line is on the one before it', () => {
  const nav = town([[0, 0, 1], [-6, 0], [-100, 0], [100, 0], [0, -100]], [[2, 1], [1, 0], [3, 0], [4, 0]]), s = nav.stops.find((s) => s.e.a === 2);
  assert.ok(!nav.edges[1].stop && s.node === 0 && Math.abs(s.s - 93.1) < 0.01, `${s.s}`);
  // and where a side street comes in just there, that one needs lights too
  assert.deepEqual([...town([[0, 0, 1], [-9, 0], [-100, 0], [100, 0], [0, -100], [-9, 60]], [[2, 1], [1, 0], [3, 0], [4, 0], [5, 1]]).tight], [1]);
});
test('at a crossing in the middle of a block cars wait for people, though not for long', () => {
  const nav = town([[-150, 0], [0, 0, 1], [150, 0]], [[0, 1], [1, 2]]);
  assert.deepEqual(where(nav), ['0-1> 144.8', '1-2< 144.8']);
  assert.ok(nav.stops.every((s) => s.ph === 2));
  const f = new Flow(nav, 0);
  let waited = 0, passed = 0;
  for (let run = 0; run < 12; run++) {
    f.clear();
    const L = f.lane(nav.edges[0], 1, 0), c = f.make(L, 60 + run * 3, { think: 0 });
    f.plan(c), f.add(c), (f.time = run * 4);
    for (let k = 0, was = 0; k < 600 && f.cars.length; k++) {
      f.time += 0.1;
      f.step(0.1, [{ x: 0, z: 0, h: 0, has: 0 }], 0);
      const front = c.route[c.i] === L ? c.s + c.len / 2 - L.sig.s : 99;
      if (front > 0.2 && was <= 0.2) passed++, assert.notEqual(f.state(L), 2, 'went over the line on red');
      if (c.v === 0 && front < 0.5) waited++;
      was = front;
    }
  }
  assert.ok(passed === 12 && waited > 50, `${passed} got across, somebody waited for ${waited / 10} s`);
});
test('a light stands on the pavement, and the first in the line can see one', () => {
  // two streets of 8 metres, and houses from 3 metres behind the kerb
  const roadDist = (x, z, R) => Math.min(R, Math.min(Math.abs(x), Math.abs(z)) - 4), inB = (x, z) => Math.min(Math.abs(x), Math.abs(z)) > 7;
  const stop = { id: 0, pts: [[-100, 0], [0, 0]], s: 89.6, m: 4, zebra: true, cross: false, cl: 1, ph: 0, hw: 4, one: 0, cls: 3, lanes: [2] };
  const out = posts([stop, { ...stop, id: 1, pts: [[0, 100], [0, 0]], ph: 1 }], { roadDist, inB, H: () => 0 });
  for (const p of out) assert.ok(roadDist(p.x, p.z, 9) >= 0.3 && !inB(p.x, p.z), JSON.stringify(p));
  const mine = out.filter((p) => p.stop === 0);
  assert.ok(mine.some((p) => p.kind === 'near' && p.z > 4 && p.x > -13 && p.x < -4), 'on the right, by the line');
  assert.ok(mine.some((p) => inSight(p.x + 10.4 + 2.54, p.z - 2 + 0.37, 2.3)), 'in sight');
});

/** What the posts of the city show: group of lights * 4 + which green -> where they stand and where they look. */
const shown = (files) => {
  const lights = new Map();
  for (const [f, path] of files) {
    const b = readFileSync(path), n = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n)), [i, j] = f.split(/[_.]/).map(Number);
    if (!h.s.signals) continue;
    const at = b.byteOffset + 4 + n + h.s.signals[1], S = new Int16Array(b.buffer.slice(at, at + h.s.signals[2] * 2));
    for (let k = 0; k < S.length; k += 5) {
      const key = S[k + 3] * 4 + (S[k + 4] & 3);
      if (!lights.has(key)) lights.set(key, []);
      lights.get(key).push({ x: X0 + i * CHUNK + S[k] / 50, z: Z0 + j * CHUNK + S[k + 1] / 50, a: S[k + 2] / 1000 });
    }
  }
  return lights;
};
/** The places where somebody waits for a light that nobody has put up. */
const without = (nav, stops, lights) => stops.filter((s) => {
  const [x, z, dx, dz] = nav.at(s.e, s.s, s.dir);
  return !lights.get(s.cl * 4 + s.ph)?.some((l) => Math.hypot(l.x - x, l.z - z) < 50 && turned(l.a, Math.atan2(-dz, -dx)) < 0.8);
}).map((s) => [nav.nodes[s.node].x, nav.nodes[s.node].z]);
const pieces = (folder) => readdirSync(inPublic(`${folder}/c`)).map((f) => [f, inPublic(`${folder}/c/${f}`)]);

const centre = sheet('map'), nav = new Nav().read(centre.graph, null);
test('nobody in the centre waits for a light that is not there', { skip: !nav.nodes.some((n) => n.cl && n.deg === 2) && 'the map is from before tools/lights.mjs: npm run map' }, () => {
  assert.ok(nav.stops.length > 2000);
  assert.deepEqual(without(nav, nav.stops, shown(pieces('map'))), []);
});
const all = whole(), city = new Nav().read(all.graph, all.places), seen = shown(new Map(FOLDERS.toReversed().flatMap(pieces))); // of two pieces for the same place the one that people see
test('lights that nobody can see do not count, neither past the edge of the map nor down in an underpass', () => {
  assert.deepEqual([...new Set(city.stops.map((s) => s.cl)).difference(lit())], [], 'node tools/relight.mjs, for each city');
  assert.ok(city.stops.length > 4000 && without(city, city.stops, seen).length < 5, `${without(city, city.stops, seen)}`);
});
test('where a light has its green with others now, its posts say so', () => {
  const where = new Set(city.stops.filter((s) => s.swapped).map((s) => s.cl)), moved = city.stops.filter((s) => where.has(s.cl)); // and those of the others there still say what they did
  assert.ok(moved.length, 'see untangle in nav.js');
  assert.deepEqual(without(city, moved, seen), [], 'node tools/relight.mjs, for each city');
});
