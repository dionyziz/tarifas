// How long it takes to find a passenger.
import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.location = new URL('http://localhost/?q=light');
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { Fares, RANKS } = await import('./fares.js');

/** An empty cab on a plain where a street is wherever one looks for it. done: rides so far. */
function cab(done, state = 'free') {
  const none = () => {}, car = { x: 0, z: 0, h: 0, v: 0, travel: 500 }, people = { actors: [], side: (e) => [e.x, e.z, 1, 0] };
  const nav = { nearest: (x, z) => ({ e: { x, z, len: 100, one: 1, name: 1 }, s: 50, x, z }), names: {} };
  const f = Object.assign(Object.create(Fares.prototype), { t: 10, state, stopFor: 0, stars: [], done, good: done, hail: [], empty: 0, unseen: 0, wait: 99, bound: null, shift: 0, lately: ['Syntagma'], answers: {}, detour: { update: none }, converse: none, riding: none, expect: none });
  f.g = { car, nav, people, hud: { prompt: none }, sound: { say: none }, weather: { rain: 0 }, cabin: {}, record: { note: none }, first: { on: false } };
  return f;
}
/** So many seconds in which nobody comes into sight. Returns when somebody new stood close by. */
function pass(f, secs) {
  const at = [];
  for (let t = 0.05; t < secs; t += 0.05) {
    f.update(0.05);
    for (const p of [...f.hail]) if (Math.hypot(p.x, p.z) < 175 && !p.old) (p.old = true), Math.abs(p.z) < p.x && at.push(t), f.drop(p);
  }
  return at;
}
const alone = (f) => ((f.waving = function (p, ahead, d, dt) { this.unseen += dt; }), f); // whoever is there is not seen

test('few people look for a cab, but many for the first passenger of somebody new', () => {
  const most = (done, state) => { const f = cab(done, state); let n = 0; for (let k = 0; k < 400; k++) f.t += 0.01, f.unseen = 0, f.update(0.001), (n = Math.max(n, f.hail.length)); return n; };
  assert.deepEqual([[0, 'free'], [0, 'ride'], [1, 'free'], [1, 'ride'], [20, 'free']].map((a) => most(...a)), [7, 3, 3, 2, 3]);
});
test('somebody new soon finds one ahead, everybody else only after a while', () => {
  const next = (done) => { const f = alone(cab(done)); f.addHailer = ((add) => function (min, ...o) { return min === 80 ? add.call(this, min, ...o) : null; })(f.addHailer); return pass(f, 260)[0]; };
  assert.ok(next(0) < 8, 'the first one');
  for (const r of RANKS) { const t = next(r.from || 1); assert.ok(t > r.quiet && t < r.quiet + 8, `${r.el}: ${t} s`); }
});
test('nor does somebody wait who has driven for long, but never here', () => {
  const first = (o) => { const f = alone(Object.assign(cab(40), o)); f.addHailer = ((add) => function (min, ...o) { return min === 80 ? add.call(this, min, ...o) : null; })(f.addHailer); return pass(f, 30)[0]; };
  assert.ok(first({ lately: [] }) < 8, 'the first one in a new city');
  assert.equal(first({ lately: [], shift: 1 }), undefined, 'the second one');
  assert.equal(first({}), undefined, 'where they have driven before');
});
test('those left over from the first search do not make the second one easy', () => {
  const f = cab(0, 'ride');
  for (const x of [100, 200, 300, 350, 400, 450, 500]) f.hail.push({ x, z: 0, h: 0, wave: 0 });
  f.update(0.05);
  assert.deepEqual(f.hail.map((p) => p.x), [100, 200, 500], 'only as many as there should be, or near enough to be seen');
});
test('the yellow «Ταξί!» stands over whoever waves, at every rank', () => {
  const camera = { position: { x: 0, y: 1.4, z: 0 }, matrixWorld: { elements: [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0] }, projectionMatrix: { elements: [1, 0, 0, 0, 0, 1] } }; // it looks along x, as the cab does
  for (const { from, el } of RANKS) {
    const f = cab(from), at = [];
    Object.assign(f.g, { city: { H: () => 0 }, map: { open: false } });
    Object.assign(f.g.hud, { arrow() {}, flag: (x) => at.push(x !== null) });
    f.sees = { x: 40, z: 3 };
    f.point(camera);
    f.g.map.open = true, f.point(camera);
    f.g.map.open = false, f.state = 'ride', f.ride = {}, f.point(camera);
    assert.deepEqual(at, [true, false, false], el);
  }
});
