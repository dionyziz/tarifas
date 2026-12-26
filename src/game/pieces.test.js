// The map in pieces: put together again it is the same map, and with a part of it one finds the same way.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cut } from '../../tools/pieces.mjs';
import { momentOf } from './clock.js';
import { asksDoor, asksPlace, goes, named, town } from './doors.js';
import { Nav } from './nav.js';
import { Pieces, ROUND, START, THERE } from './pieces.js';
import { Way, called } from './way.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../../public/map/${f}.json`, import.meta.url), 'utf8')), g = read('graph'), p = read('places'), halts = read('stops');
const files = cut(g, p, halts), whole = new Nav().read(g, p).serve(halts), asked = [];
const get = async (k) => (asked.push(k), JSON.parse(JSON.stringify(files.get(k))));
const start = async (spot) => { const pieces = new Pieces(new Nav(), get); await pieces.begin(spot); return pieces; };
const quiet = async (pieces) => { while (pieces.work.length || [...pieces.here.values()].some((q) => !q.in)) await new Promise((go) => setTimeout(go, 1)); };

/** A street or a junction as text, without what others have worked out about it. */
const street = (e) => JSON.stringify([e.i, e.a, e.b, e.cls, e.name, e.one, e.hw, e.speed, e.main, e.lanes, e.pts, e.cum, e.walk, e.kerbside, e.sides, e.up, e.bus, e.wire, e.len, e.fwd, e.bwd, e.contra, e.free, e.after, e.wary, ...[1, -1].map((d) => e.stop?.[d] && [e.stop[d].s.toFixed(3), e.stop[d].cl, e.stop[d].ph])]);
const junction = (n) => JSON.stringify([n.x, n.z, n.cl, n.axis, n.hw, n.deg || 0, n.cross ?? false, n.split ?? 0, ...[n.out, n.buses].map((l) => (l?.length ? l.map((o) => [o.e.i, o.dir, o.to]) : 0)), n.all.map((e) => e.i)]);
const squares = (nav) => new Map([...nav.hash.m].map(([k, l]) => [k, l.map((v) => `${v.e.i}:${v.k}`).join()]));
const decks = (nav) => [...nav.decks.cells].map(([k, l]) => `${k} ${l.map((e) => e.i).sort((a, b) => a - b)}`).sort(); // where something runs over something else

test('all the pieces together are the whole map', async () => {
  const pieces = await start({ x: 0, z: 0, w: 2e4, h: 2e4, wide: 0, side: 0 }), { nav } = pieces;
  assert.equal(nav.edges.filter(Boolean).length, whole.edges.length);
  whole.edges.forEach((e, i) => assert.equal(street(nav.edges[i]), street(e)));
  whole.nodes.forEach((n, i) => assert.equal(junction(nav.nodes[i]), junction(n)));
  assert.deepEqual(squares(nav), squares(whole)); // in the same order too
  assert.deepEqual(decks(nav), decks(whole));
  assert.deepEqual(nav.halts, whole.halts);
  for (const e of whole.edges) if (e.name) assert.deepEqual(nav.names[e.name], whole.names[e.name]);
  for (const f of [(n) => n.places.famous, (n) => n.boundary, (n) => [...n.trams.gates].map(String)]) assert.deepEqual(f(nav), f(whole));
  await pieces.rest();
  assert.deepEqual([nav.places.landmarks.map((l) => l.slice(0, 7)), nav.churches], [p.landmarks, p.churches]);
  for (const l of nav.places.landmarks) assert.deepEqual(nav.names[l[3]], whole.names[l[3]]);
});

test('a place that not everybody knows comes with its recordings, and an address only to a voice that has it', async () => {
  const [name, , , at] = p.landmarks.find(goes), door = p.addresses.find((a) => whole.names[a[0]][0] === 'Σόλωνος' && !town(whole.towns?.[a[8]], a[2] / 10, a[3] / 10));
  const made = { anna: { [named(asksDoor('Σόλωνος', door[1]))]: ['a', 1.2] }, stavros: { [named(asksPlace(name, called(whole.names[at])[0]))]: ['b', 2.1] } }, some = cut(g, p, halts, made);
  const pieces = new Pieces(new Nav(), async (k) => JSON.parse(JSON.stringify(some.get(k)))), { nav } = pieces;
  await pieces.begin({ x: 0, z: 0, wide: 500, side: 0 }), await pieces.rest();
  assert.deepEqual(nav.places.landmarks.filter((l) => Object.keys(l[7] || {}).length).map((l) => [l[0], l[7]]), [[name, { stavros: ['b', 2.1] }]]);
  const doors = await pieces.doors('anna');
  assert.deepEqual(doors.map((d) => [nav.names[d[0]][0], ...d.slice(1, 7), d[9]]), [['Σόλωνος', ...door.slice(1, 7), ['a', 1.2]]]);
  assert.deepEqual([await pieces.doors('stavros'), await pieces.doors('sloane')], [[], []]);
});

test('what has come and gone again leaves nothing behind', async () => {
  const at = (x, z) => ({ x, z, wide: 900, side: 900 }), way = [at(73, 40), at(-1400, -1700), at(2200, -2600), at(-3200, 1500)];
  const one = await start(way[0]);
  for (const s of [...way.slice(1), way[1], way[0]]) one.hold('start', [s]), Math.random() < 0.5 && (await quiet(one)); // also in the middle of it
  one.hold('start', [way[0]]), await quiet(one);
  for (const s of [way[2], way[0]]) one.hold('start', [s]), await quiet(one);
  const two = await start(way[0]), all = (nav) => [nav.edges.filter(Boolean).map(street), nav.nodes.map((n) => n && junction(n)), [...squares(nav)].sort(([a], [b]) => a - b), decks(nav), [nav.open, nav.halts, ...nav.far].map((m) => m.size)];
  for (const k of two.here.keys()) assert.ok(one.here.has(k));
  one.hold('start', [{ ...way[0], wide: 200, side: 200 }]), two.hold('start', [{ ...way[0], wide: 200, side: 200 }]), await quiet(one), await quiet(two);
  assert.deepEqual([...one.here.keys()].sort(), [...two.here.keys()].sort());
  assert.deepEqual(all(one.nav), all(two.nav));
});

test('a piece whose streets have changed has another name, and the others keep theirs', () => {
  const e = g.edges.findIndex((r) => r[2] === 5), at = [...files.keys()], now = [...cut({ ...g, edges: g.edges.with(e, g.edges[e].with(6, g.edges[e][6] + 5)) }, p, halts).keys()], gone = at.filter((k) => !now.includes(k));
  assert.equal(gone.length, 1, String(gone));
  assert.equal(now.filter((k) => !at.includes(k))[0].split('.')[0], gone[0].split('.')[0]);
  assert.ok(at.every((k) => k === 'first' || /\.[0-9a-f]{6}$/.test(k)));
});

test('a piece that does not come is asked for again, but one that is of a newer map only once, and the cab hears of it when it gets there', async () => {
  let status = 503, old = 0;
  const bad = (k) => k.startsWith('wide/1_0.') || k.startsWith('side/2_0.'), tried = [], missed = [];
  const pieces = new Pieces(new Nav(), async (k) => { if (bad(k)) throw tried.push(k), Object.assign(new Error(k), { status }); return get(k); });
  Object.assign(pieces, { onMissed: (e) => missed.push(e), onOld: () => old++ });
  const quiet = () => new Promise((go) => setTimeout(go, 20)), drive = async (x) => (pieces.update({ x, z: 0 }, false), await quiet());
  await pieces.begin({ x: -600, z: 0, wide: 300, side: 300 });
  await drive(-600), await drive(-500);
  assert.deepEqual([tried.length, missed.length, old], [2, 2, 0]); // the avenue's square is within reach of both
  status = 404;
  await drive(-400), await drive(-300), await drive(-200);
  assert.deepEqual([tried.length, missed.length, old], [3, 3, 0]);
  await drive(1000);
  assert.ok(old > 0 && tried.length === 4);
  await assert.rejects(pieces.stand({ x: 1500, z: 0, wide: 900, side: 500 }), (e) => e.status === 404);
});

test('one square that does not come takes nothing from the others', async () => {
  const bad = (k) => (k.startsWith('side/0_0.') ? 404 : k.startsWith('side/1_0.') ? 503 : 0), pieces = new Pieces(new Nav(), async (k) => { if (bad(k)) throw Object.assign(new Error(k), { status: bad(k) }); await new Promise((go) => setTimeout(go, 5)); return get(k); });
  await pieces.begin({ x: -3000, z: 0, wide: 300, side: 300 });
  const was = pieces.nav.grown;
  await assert.rejects(pieces.hold('map', [{ x: 500, z: 0, w: 900, h: 900, wide: 0, side: 0 }]), (e) => e.status === 404);
  assert.ok(pieces.nav.grown - was >= 6 && [...pieces.here.values()].every((q) => q.in || q.none));
});

test('what is needed at the start stays small, however large the map gets', async () => {
  asked.length = 0;
  await start({ x: 73, z: 40, ...START });
  assert.ok(asked.length < 12, String(asked));
  assert.ok(asked.reduce((s, k) => s + JSON.stringify(files.get(k)).length, 0) < 520_000);
});

test('the streets that are closed at times are always known, and nobody gets near them unprepared', async () => {
  const { nav } = await start({ x: 4000, z: -4000, ...START }), of = (n, ms) => (n.tell(ms), [n.shut.today.map((o) => [o.id, o.len, o.way.map((l) => [l.e.i, l.dir])]), n.checks.on.map((c) => [c.id, c.e.i, c.s])]);
  for (let day = 20800; day < 20840; day++) for (const h of [12, 21, 23.9]) assert.deepEqual(of(nav, momentOf(day, h)), of(whole, momentOf(day, h)));
});

test('a passenger is led the same way as with the whole map', async () => {
  const known = whole.places.famous.map((f) => [f[0], f[1], f[2] / 10, f[3] / 10]), all = new Way(whole, known), doors = whole.places.addresses;
  let same = 0, n = 0, longer = 0;
  for (let k = 0; k < 24; k++) {
    const A = doors[(k * 7919) % doors.length], x = A[2] / 10, z = A[3] / 10, at = whole.nearest(x, z, 60, (e) => e.main && e.cls < 5), B = doors.find((_, i) => { const b = doors[(i * 104729 + k * 31) % doors.length], d = Math.hypot(b[2] / 10 - x, b[3] / 10 - z); return d > 900 && d < 6500; });
    if (!at || !B) continue;
    const [cx, cz, dx, dz] = whole.at(at.e, at.s, 1), car = { x: cx, z: cz, h: Math.atan2(dz, dx) }, to = (nav) => { const e = nav.edges[B[4]], hit = nav.nearest(B[2] / 10, B[3] / 10, 25, (q) => q === e); return { x: B[2] / 10, z: B[3] / 10, px: B[5] / 10, pz: B[6] / 10, e, s: hit ? hit.s : e.len / 2, en: '' }; };
    const pieces = await start({ x: cx, z: cz, ...ROUND }), here = new Way(pieces.nav, known), first = (await pieces.hold('ride', [{ ...to(whole), ...THERE }]), here.route(here.here(car), car.h, to(pieces.nav)));
    await pieces.hold('ride', pieces.along({ ...to(whole) }, first));
    const a = all.plan(car, to(whole)), b = here.plan(car, to(pieces.nav));
    assert.equal(!a, !b);
    if (!a) continue;
    n++, (longer = Math.max(longer, b.dist / a.dist)), (same += a.legs.map((l) => l.e.i).join() === b.legs.map((l) => l.e.i).join());
  }
  assert.ok(n > 15 && same / n > 0.9 && longer < 1.15, `${same} of ${n}, up to ${longer} times as long`);
});
