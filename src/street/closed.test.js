// The market and the march without a picture: the whole of a closing is played through, with a cab in the middle of it.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { streets } from '../../server/traffic';
import { dayAt, momentOf } from '../game/clock.js';
import { CAUSES, MARCHES, MARKETS } from '../game/shut.js';

const nothing = () => null;
Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: { getItem: nothing, setItem() {} }, document: { createElement: () => ({ getContext: nothing }) }, window: globalThis });
globalThis.location = { search: '?q=high', href: 'http://x/', protocol: 'http:', host: 'x' };
const { Closed, Throng } = await import('./closed.js'), { Market, marketModels } = await import('./market.js'), { March, marchModels, squeeze } = await import('./march.js');

const { far } = await import('../actors/body.js'), { look } = await import('../actors/people.js'), { dice, MARCH } = await import('./paper.js');

const nav = streets(), TODAY = dayAt(Date.UTC(2026, 0, 2)), all = new Map();
for (let day = TODAY; day < TODAY + 60; day++) { nav.shut.set(momentOf(day, 12)); for (const o of nav.shut.today) if (!all.has(o.kind + o.n)) all.set(o.kind + o.n, o); }
const markets = [...all.values()].filter((o) => o.kind === 'market'), marches = [...all.values()].filter((o) => o.kind === 'march');

/** Everything that has a shape. What has none stops the picture. */
const made = (g) => { for (;;) { const { done, value } = g.next(); if (done) return Object.keys(value); } }, shapes = new Set([...made(marketModels(1)), ...made(marchModels()), 'barrier0', 'barrier1']);

/** The drawing part with nothing to draw on. */
function stage(k = 1, cars = []) {
  const items = new Set(), puffs = new Set(), heard = [], drawn = [], notes = [], cl = Object.create(Closed.prototype), car = { x: 0, z: 0, h: 0, v: 0, len: 4.6 };
  const things = { items, mesh: { setGeometryIdAt() {} }, blob: {}, ids: {}, set() {}, cull() {}, put: (name, x, y, z, h, o) => { assert.ok(shapes.has(name), `there is no ${name}`); const it = { name, x, y, z, h, ...o }; items.add(it); return it; }, drop: (it) => items.delete(it) };
  Object.assign(cl, { k, nav, things, solid: [], near: [], reach: 170, frame: 0, met: new Set(), g: { car, record: { note: (...n) => notes.push(n) }, traffic: { cars, cabs: [car] }, people: { path: () => [0, 1, 0, 2], onScare() {} } }, st: { places: { clear: () => true, cats: [] }, sounds: new Proxy({}, { get: (_, k) => (k === 'rally' ? { hear: (w) => heard.push(w) } : () => {}) }), puffs: { from: puffs, add: (...p) => { const e = { p }; puffs.add(e); return e; }, drop: (e) => puffs.delete(e), lay() {} }, shout() {}, things } });
  // the city in its pieces, without parked cars
  const town = [-2, -1, 0, 1, 2].flatMap((i) => [-2, -1, 0, 1, 2].map((j) => ({ detail: 'on', d: { solid: [], group: { children: [] } }, group: { get position() { const { x, z } = nav.shut.today[0].mid; return { x: (Math.floor(x / 250) + i) * 250, z: (Math.floor(z / 250) + j) * 250 }; } } })));
  cl.city = { H: () => 0, chunks: new Map(town.map((c, k) => [k + 1, c])), around: () => [...cl.city.chunks.values()] };
  cl.g.vehicles = { material: [], lods: [] };
  cl.crowd = { begin: () => (drawn.length = 0), end() {}, draw: (p) => drawn.push(p) };
  cl.shows = [new Market(cl), new March(cl)];
  return { cl, car, items, puffs, heard, drawn, notes, at: (ms) => (nav.shut.set(ms), cl.update(true)) };
}
const put = (car, o, s, side = 0) => { const q = o.at(s); Object.assign(car, { x: q.x - q.dz * side, z: q.z + q.dx * side, h: Math.atan2(q.dz, q.dx), v: 0 }); };
/** How deep a place is inside a car. */
const inside = (m, x, z, more = 0) => { const c = Math.cos(m.h), s = Math.sin(m.h), dx = x - m.x, dz = z - m.z; return Math.min(m.len / 2 + more - Math.abs(dx * c + dz * s), (m.hw ?? 0.9) + more - Math.abs(-dx * s + dz * c)); };

test('between the stalls there is room for a cab, and none of them stands in a crossing', () => {
  assert.equal(markets.length, MARKETS.length);
  for (const o of markets) {
    const { cl } = stage(), m = cl.shows[0];
    m.enter(o);
    assert.ok(m.slots.length > 40, `${o.where}: only ${m.slots.length} stalls`);
    for (const a of m.slots) {
      const front = (s) => s.hw - (s.isVan ? 0.76 + 0.86 : 0.545 + 0.5);
      for (const b of m.slots) if (b.g !== a.g && Math.abs(a.s - b.s) < (a.long + b.long) / 2 - 0.3) assert.ok(front(a) + front(b) > 2.45, `${o.where}: ${(front(a) + front(b)).toFixed(2)} m at ${Math.round(a.s)}`);
      for (const [n, s] of o.nodes) if (nav.nodes[n].deg > 2) for (const e of nav.nodes[n].all) if (!o.edges.has(e)) assert.ok(Math.abs(s - a.s) > e.hw + a.long / 2, `${o.where}: in the way at ${Math.round(s)}`);
      assert.ok(a.on >= o.set && a.on < o.full && a.off >= o.pack && a.off < o.open - 5000 && a.gone > o.open && a.gone <= o.clean);
    }
  }
});
test('it is noted once who comes by a closed street, and once who drives into it', () => {
  for (const o of [markets[0], marches[0]]) {
    const { car, notes, at } = stage(), stay = (from) => { for (let t = from; t < from + 6000; t += 100) at(t); }, { kind } = o, came = ['closed', { kind }];
    put(car, o, o.len / 2);
    stay(o.shut - 7000);
    assert.deepEqual(notes, [], 'nothing is there yet');
    car.h += Math.PI / 2; // only across it
    stay(o.set + 1000);
    assert.deepEqual(notes, [came]);
    car.h -= Math.PI / 2;
    stay(o.set + 8000), stay(o.set + 15000);
    assert.deepEqual(notes, [came, ['closed', { kind, in: true }]]);
  }
  const o = markets[0], { car, notes, at } = stage();
  put(car, o, o.len / 2, 60);
  for (let t = o.set; t < o.set + 6000; t += 100) at(t);
  assert.deepEqual(notes, [], 'a street further on');
});
test('everybody sees the same market and the same march', () => {
  for (const o of [markets[0], marches[0]]) {
    const [a, b] = [stage(), stage()].map(({ cl }) => { const s = cl.shows[o.kind === 'march' ? 1 : 0]; s.enter(o); return JSON.stringify([s.slots, s.folk, s.rows?.map((r) => r.name)]); });
    assert.equal(a, b);
  }
});
test('a market comes and goes in its time and leaves nothing behind', () => {
  const o = markets[0], { car, items, at } = stage(), n = (r) => [...items].filter((i) => r.test(i.name)).length;
  put(car, o, o.len / 2);
  for (let t = o.shut - 5000; t < o.set - 9000; t += 200) at(t), assert.equal(items.size, 0, 'too early');
  for (let t = o.set; t < o.full + 2000; t += 100) at(t);
  assert.ok(n(/stall|fine/) > 30 && n(/barrier/) >= 2);
  for (let t = o.pack; t < o.open; t += 100) at(t);
  assert.equal(n(/stall|fine|van|barrier|trolley/), 0, 'stalls among the cars');
  assert.ok(n(/leaves/) > 5);
  for (let t = o.open; t < o.clean + 1000; t += 100) at(t);
  assert.equal(items.size, 0);
});
test('the parked cars are gone while the market is there, and back afterwards, also if one has driven away', () => {
  const o = markets[0], { cl, car, at } = stage(), q = o.at(o.len / 2), ox = Math.floor(q.x / 250) * 250, oz = Math.floor(q.z / 250) * 250, M = new Float32Array(32), S = new Float32Array(6), material = {};
  // one in the street of the market and one round the corner
  for (const [k, x, z] of [[0, q.x - q.dz * 2, q.z + q.dx * 2], [1, q.x - q.dz * 40, q.z + q.dx * 40]]) (M[k * 16 + 12] = x - ox), (M[k * 16 + 14] = z - oz), S.set([x, z, 0], k * 3);
  const mesh = { isInstancedMesh: true, material, instanceMatrix: { array: M } }, blob = { instanceMatrix: { array: M.slice() } }, src = M.slice(), was = [M.slice(), S.slice()];
  cl.city.chunks.set(13, { detail: 'on', group: { position: { x: ox, z: oz } }, d: { solid: S, group: { children: [mesh, blob] } } });
  cl.g.vehicles = { material: [material], lods: [{ groups: new Set([{ mesh, src }]) }] };
  put(car, o, o.len / 2 + 20);
  for (let t = o.shut; t < o.set; t += 100) at(t);
  assert.ok(src[13] < -100 && blob.instanceMatrix.array[13] < -100 && S[0] > 1e6, 'it still stands there'); // lod.js puts what is in src into the mesh, in its own order
  assert.ok(src[29] === 0 && S[3] === was[1][3], 'the wrong one');
  put(car, o, o.len / 2 + 20), (car.x += 400);
  for (let t = o.set; t < o.clean + 3000; t += 100) at(t);
  for (const [i, a] of [src, S].entries()) assert.ok(a.every((v, k) => Math.abs(v - was[i][k]) < 1e-3), `${a}`);
});
test('with the real cars one Lod holds the parked cars of every kind, and they leave just the same', () => {
  const o = markets[0], { cl, car, at } = stage(), q = o.at(o.len / 2), ox = Math.floor(q.x / 250) * 250, oz = Math.floor(q.z / 250) * 250, M = new Float32Array(16), material = [{}, {}, {}];
  (M[12] = q.x - q.dz * 2 - ox), (M[14] = q.z + q.dx * 2 - oz);
  const mesh = { isInstancedMesh: true, material: material[2], instanceMatrix: { array: M } }, src = M.slice(), lod = { groups: new Set([{ mesh, src }]) };
  cl.city.chunks.set(13, { detail: 'on', group: { position: { x: ox, z: oz } }, d: { solid: new Float32Array([q.x - q.dz * 2, q.z + q.dx * 2, 0]), group: { children: [mesh] } } });
  cl.g.vehicles = { material, lods: [lod] };
  put(car, o, o.len / 2 + 20);
  for (let t = o.shut; t < o.set; t += 100) at(t);
  assert.ok(src[13] < -100 && lod.dirty, 'it still stands there');
});
test('no stall appears before the parked cars around it are known', () => {
  const o = markets[0], { cl, car, items, at } = stage();
  put(car, o, o.len / 2);
  for (const c of cl.city.chunks.values()) c.detail = 'loading';
  for (let t = o.full; t < o.full + 8000; t += 100) at(t);
  assert.equal([...items].filter((i) => /stall|fine|van/.test(i.name)).length, 0);
  for (const c of cl.city.chunks.values()) c.detail = 'on';
  for (let t = o.full + 8000; t < o.full + 20_000; t += 100) at(t);
  assert.ok([...items].filter((i) => /stall|fine|van/.test(i.name)).length > 30);
});
test('no stall is put on top of a cab, and the way out stays open', () => {
  const o = markets[0], { cl, car, items, at } = stage();
  put(car, o, o.len / 2, 1.4);
  for (let t = o.shut; t < o.full + 5000; t += 100) {
    at(t);
    for (const b of cl.solid) { const c = Math.cos(b.h), s = Math.sin(b.h); for (let u = -b.len / 2; u <= b.len / 2; u += 0.2) for (const v of [-b.hw, b.hw]) assert.ok(inside(car, b.x + c * u - s * v, b.z + s * u + c * v) < 0, 'a stall in the cab'); }
  }
  assert.ok(items.size > 30);
});
test('a march walks round a cab that stands in its way, and nobody ends up inside it', () => {
  assert.equal(marches.length, MARCHES.length);
  for (const o of marches) {
    const { cl, car, drawn, items, at } = stage(), m = cl.shows[1], [, head] = o.span(o.go);
    put(car, o, head + 40, 0.8);
    let most = 0, deep = 0;
    for (let t = o.set - 100; t < o.open + 200; t += 50) {
      at(t);
      most = Math.max(most, drawn.length);
      for (const p of drawn) deep = Math.max(deep, inside(car, p.x, p.z));
      for (const r of m.rows) if (r.it) {
        // the cloth
        const c = Math.cos(r.it.h), s = Math.sin(r.it.h), w = (5.6 * r.it.s[2]) / 2;
        for (let v = -w; v <= w; v += 0.3) assert.ok(inside(car, r.it.x - s * v, r.it.z + c * v) < 0.35, `${o.where}: a banner in the cab, ${inside(car, r.it.x - s * v, r.it.z + c * v).toFixed(2)} m`);
      }
    }
    assert.ok(most > 110, `${o.where}: only ${most} people`);
    assert.ok(deep < 0.25, `${o.where}: somebody ${deep.toFixed(2)} m inside the cab`);
    assert.equal(items.size + drawn.length, 0, `${o.where}: something is left`);
  }
});
test('people get out of the way of a cab that drives slowly through the crowd', () => {
  const o = marches[0], { cl, car, drawn, at } = stage(), start = o.go + 60_000, [tail] = o.span(start);
  put(car, o, tail - 20);
  let bad = 0, n = 0, s = tail - 20;
  for (let t = start; t < start + 40_000; t += 33) {
    s += 0.033 * 3.5, put(car, o, s), (car.v = 3.5), at(t);
    for (const p of drawn) n++, (bad += inside(car, p.x, p.z) > 0.1 ? 1 : 0);
  }
  assert.ok(n > 50_000 && bad / n < 0.002, `${bad} of ${n}`);
});
test('whoever walks there takes steps as long as the way they come, and looks where they go', () => {
  for (const [o, from] of [[marches[0], marches[0].set + 500], [marches[0], marches[0].go + 40_000], [markets[0], markets[0].full + 20_000]]) {
    const { car, drawn, at } = stage(), was = new Map(), sum = new Map();
    put(car, o, o.len / 2, 40);
    for (let t = from; t < from + 20_000; t += 33) {
      at(t);
      for (const p of drawn) {
        const w = was.get(p), d = w ? Math.hypot(p.x - w.x, p.z - w.z) : 0, s = sum.get(p) ?? { way: 0, steps: 0, aside: 0 };
        if (w && t > from + 2000) (s.way += d), (s.steps += (Math.abs(p.phase - w.phase) / (2 * Math.PI)) * p.reach * p.look.size), (s.aside += Math.abs((p.z - w.z) * Math.cos(p.h) - (p.x - w.x) * Math.sin(p.h)));
        was.set(p, { x: p.x, z: p.z, phase: p.phase }), sum.set(p, s);
      }
    }
    const l = [...sum.values()].filter((s) => s.way > 3), all = (k) => l.reduce((n, s) => n + s[k], 0) / l.reduce((n, s) => n + s.way, 0);
    assert.ok(l.length > 12, `${o.where}: only ${l.length} people walk`);
    assert.ok(Math.abs(all('steps') - 1) < 0.06 && l.every((s) => Math.abs(s.steps / s.way - 1) < 0.2), `${o.where}: ${all('steps').toFixed(3)} of the way in steps`);
    assert.ok(all('aside') < 0.12, `${o.where}: ${(all('aside') * 100).toFixed(0)} % of the way sideways`);
  }
});
test('in a throng everybody keeps their own place, however many come and go', () => {
  const t = new Throng(far(), new THREE.MeshBasicMaterial(), 42), folk = Array.from({ length: 70 }, (_, i) => ({ x: i, z: 0, h: 0, phase: 0, stride: 0, look: look(dice(i)) })), m = new THREE.Matrix4();
  let was = 0;
  for (let now = 1; now < 80; now++) {
    folk.forEach((p, i) => { if ((i * 7 + now) % 70 < 40) t.put(p, 0, now); else if (p.nth !== undefined && i % 2) t.drop(p); });
    t.end(now);
    assert.equal(t.pool.mesh.count, t.who.length), assert.ok(t.who.length <= 42);
    t.who.forEach((p, i) => { assert.equal(p.nth, i), t.pool.mesh.getMatrixAt(i, m), assert.equal(m.elements[12], p.x, 'somebody else stands there'); });
    was = Math.max(was, t.who.length);
  }
  assert.equal(was, 42);
  for (let now = 80; now < 90; now++) t.end(now);
  assert.equal(t.who.length, 0), assert.ok(folk.every((p) => p.nth === undefined));
});
test('there is a way past the barriers, wide enough for a cab', () => {
  for (const o of all.values()) {
    const { cl } = stage(), show = cl.shows[o.kind === 'march' ? 1 : 0];
    show.enter(o), cl.bars(show, o, true);
    for (const g of show.gaps) for (const b of show.barriers) {
      const c = Math.cos(b.h + Math.PI / 2), s = Math.sin(b.h + Math.PI / 2);
      for (const u of [-1, 0, 1]) assert.ok(Math.hypot(b.x + c * u - g.x, b.z + s * u - g.z) > 1.3, `${o.where}: no way through`);
    }
  }
});
test('a banner goes where there is room, and folds when there is little', () => {
  assert.deepEqual(squeeze(4, []), [0, 5.6]);
  for (const gap of [[-1.4, 1.4], [-3, 0], [0.5, 3.4], [-9, 2]]) { const [v, w] = squeeze(4, [gap]); assert.ok(v - w / 2 >= -4.01 && v + w / 2 <= 4.01 && (v + w / 2 <= gap[0] + 0.01 || v - w / 2 >= gap[1] - 0.01), `${gap}`); }
  assert.ok(squeeze(4, [[-9, 9]])[1] <= 0.5);
});
test('for every cause there is something to carry, and to shout if they do', () => {
  for (const all of [MARCH.banners, MARCH.placards, MARCH.bigs]) assert.equal(all.length, CAUSES.length);
  assert.ok(MARCH.flags.length >= CAUSES.length && MARCH.flags.length <= 8, 'more do not fit on the sheet');
  assert.ok([0, CAUSES.length].includes(MARCH.tapes.length), 'a tape for each, or none and only the drum');
  for (const tape of MARCH.tapes) assert.ok(existsSync(new URL(`../../public/voices/street/${tape}.mp3`, import.meta.url)), tape);
  for (const [i, n] of [[0, 3], [1, 4]]) for (const l of [MARCH.banners, MARCH.placards][i]) assert.equal(l.length, n);
});
