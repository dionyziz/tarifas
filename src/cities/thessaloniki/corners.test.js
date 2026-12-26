// Railings, walls, hedges and cubes at the large junctions: on the pavement, clear of the streets, of houses and of crossings, and the bicycle lane on the asphalt.
import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.CITY_ID = 'thessaloniki'; // before anything asks which city it is: every test file is a process of its own
const [{ around, off, within }, { CHUNK, X0, Z0 }, { build, tend, walls }, { FOUND }, { HOARDING, RIMS, SCULPTURE, TREES }, { default: SIGNS }] = await Promise.all(['../../../tools/around.mjs', '../../../tools/geo.mjs', './corners.js', './corners-map.js', './corners-plan.js', './metro-posts.js'].map((f) => import(f)));

const near = new Map(), about = (x, z) => { const key = `${Math.round(x / 60)} ${Math.round(z / 60)}`; if (!near.has(key)) near.set(key, around(x, z)); return near.get(key); };
const middle = (o) => (o.length > 2 ? [(o[0] + o[2]) / 2, (o[1] + o[3]) / 2] : o), lines = (r) => Array.from({ length: Math.max(0, r.length / 2 - 1) }, (_, k) => r.slice(2 * k, 2 * k + 4));
/** What stops a cab or stands in its way. */
const SOLID = [...['rail', 'wall', 'hedge', 'bed', 'post', 'stub', 'cube'].flatMap((k) => FOUND[k]), ...[HOARDING, ...RIMS.map((r) => r.ring)].flatMap(lines), SCULPTURE];
const PIECES = [...new Set([...SOLID, ...FOUND.lane].map((o) => { const [x, z] = middle(o); return `${Math.floor((x - X0) / CHUNK)},${Math.floor((z - Z0) / CHUNK)}`; }))].map((k) => k.split(',').map(Number));

test('it stands on the pavement: not in a street, a house or a crossing', () => {
  assert.ok(FOUND.rail.length > 300 && FOUND.cube.length > 80 && FOUND.wall.length > 60 && FOUND.lane.length > 150);
  for (const o of SOLID) for (const [x, z] of o.length > 2 ? [o.slice(0, 2), middle(o), o.slice(2)] : [o]) {
    const { houses, road, zebras } = about(x, z), at = `${x.toFixed(1)} ${z.toFixed(1)}`;
    assert.ok(!road.some((t) => within(x, z, t)), `${at} stands in the street`), assert.ok(!houses.some((r) => within(x, z, r)), `${at} stands in a house`), assert.ok(!zebras.some((s) => off(x, z, s) < 0.8), `${at} stands in a crossing`);
  }
});
test('the bicycle lane lies on the asphalt and stops at the crossings', () => {
  for (const o of FOUND.lane) { const [x, z] = middle(o), { road, zebras } = about(x, z); assert.ok(road.some((t) => within(x, z, t)), `${x} ${z} is no street`), assert.ok(!zebras.some((s) => off(x, z, s) < 0.6), `${x} ${z} runs over a crossing`); }
});
test('each piece builds its own part, once, and every face looks the way it says', () => {
  let faces = 0, stops = 0;
  const P = {
    quad(a, b, c, d, n) {
      const [u, v, w] = [b, c, d].map((q) => q.map((x, k) => x - a[k])), cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], e = cross(u, v), f = cross(v, w), g = e.map((x, k) => x + f[k]), l = Math.hypot(...g);
      faces++, assert.ok([a, b, c, d, n].flat().every(Number.isFinite)), assert.ok(l > 1e-6 && g.reduce((s, x, k) => s + x * n[k], 0) / l > 0.5, `turned the wrong way: ${a.map((x) => x.toFixed(1))}`);
      return this;
    },
    part() {},
    box(o, r, n, ...half) { faces += 5, assert.ok([o, r, n].flat().concat(half.slice(0, 3)).every(Number.isFinite)), assert.ok(Math.abs(r[0] * n[1] - r[1] * n[0]) > 0.9); },
  };
  for (const [i, j] of PIECES) {
    const before = faces, { glows, spots } = build(P, i, j, () => 1, true), fine = faces - before;
    assert.ok(glows.length % 7 === 0 && spots.length % 3 === 0 && [...glows, ...spots].every(Number.isFinite)), (stops += walls(i, j).length), assert.ok(walls(i, j).flat().every(Number.isFinite));
    build(P, i, j, () => 1, false), assert.ok(faces - before - fine <= fine, 'no more for weak machines');
  }
  const all = ['rail', 'wall', 'hedge', 'bed'].reduce((n, k) => n + FOUND[k].length, 0);
  assert.ok(stops > all && stops < all + FOUND.cube.length + 80);
  const [before] = [faces]; build(P, 8, 27, () => 1, true), assert.equal(faces, before); // and nothing in Κορδελιό
});
test('no tree hides the sign of a station, and the trees of our own are planted once', () => {
  const [[x, z]] = SIGNS['Βενιζέλου'], i = Math.floor((x - X0) / CHUNK), j = Math.floor((z - Z0) / CHUNK), ox = X0 + i * CHUNK, oz = Z0 + j * CHUNK, at = (dx) => [Math.round((x + dx - ox) * 50), Math.round((z - oz) * 50), 8, 100];
  const c = { ox, oz, s: { trees: Int16Array.of(...at(5), ...at(-10), ...at(20)) } };
  tend(c), assert.deepEqual([...c.s.trees.slice(0, 4)], at(20));
  const own = new Set(TREES.map(([u, w]) => `${Math.floor((u - X0) / CHUNK)},${Math.floor((w - Z0) / CHUNK)}`));
  let planted = 0;
  for (const k of own) { const [a, b] = k.split(',').map(Number), d = { ox: X0 + a * CHUNK, oz: Z0 + b * CHUNK, s: {} }; tend(d), (planted += d.s.trees.length / 4); }
  assert.equal(planted, TREES.length);
});
