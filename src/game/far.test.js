// How far passengers go, and that nobody is stuck far from the centre: what drivers asked for on the wireless, 26 Dec 2026.
import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.location = new URL('http://localhost/?q=light');
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { everything } = await import('../../tools/dividers.mjs'), { Fares, RANKS } = await import('./fares.js'), { Way } = await import('./way.js'), { SPAWNS } = await import('../cities/athens/roads.js');

const nav = everything(), known = nav.places.famous.map((f) => [f[0], f[1], f[2] / 10, f[3] / 10]), ways = new Way(nav, known), middle = (p) => Math.hypot(p.x, p.z), VOICES = ['anna', 'stavros', 'chrysa', 'miltiadis'];
/** A driver with so many good rides who looks for somebody at x, z. */
const driver = (good, x, z) => Object.assign(Object.create(Fares.prototype), { good, done: good, t: 100, lately: [], outside: 0, known, ways, p: { voice: 'anna' }, g: { car: { x, z, h: 0, v: 0 }, nav, clock: { hour: 13 }, sound: { recorded: () => true, learn() {}, preload() {} } } });
/** A shift of so many rides, each from near where the last one ended: [metres by road, from, to]. */
function shift(f, rides) {
  const all = [];
  for (let k = 0; k < rides; k++) {
    f.p = { voice: VOICES[k % 4] };
    const { car } = f.g, to = f.destination(), from = { x: car.x, z: car.z }, a = Math.random() * 6.28;
    all.push([ways.plan(car, to)?.dist ?? Infinity, from, to]), f.leaves(to);
    const next = nav.nearest(to.x + Math.cos(a) * 200, to.z + Math.sin(a) * 200, 400, (e) => e.main && e.cls < 5) || nav.nearest(to.x, to.z, 400, (e) => e.main);
    (car.x = next.x), (car.z = next.z);
  }
  return all;
}
const shifts = (good, n, rides) => Array.from({ length: n }, (_, k) => shift(driver(good, ...SPAWNS[k % SPAWNS.length].slice(1)), rides));
const PLACES = [['Αργυρούπολη', 967, 8044], ['Άλιμος', 832, 6371], ['Πειραιάς', -7600, 3700], ['Γλυφάδα', 1712, 12628], ['Κολιάτσου', 32, -3870]];

test('from the second rank on more than half of the rides are long, and there are still short ones', () => {
  const all = shifts(RANKS[1].from + 1, 60, 10).flat(), part = (ok) => all.filter(([d]) => ok(d)).length / all.length, long = part((d) => d > 3000), short = part((d) => d < 2300);
  assert.ok(long > 0.48 && long < 0.67, `${long} over three kilometres`);
  assert.ok(short > 0.17, `${short} under 2.3`);
});

test('whoever is far from the centre is taken back to it, by the third passenger at the latest', () => {
  for (const { from: good } of RANKS.slice(1)) for (const [name, x, z] of PLACES) {
    let first = 0;
    for (let k = 0; k < 40; k++) {
      const f = driver(good + 1, x, z);
      let n = 1;
      for (; n < 9; n++) {
        const to = f.destination();
        f.leaves(to); // and is looking for the next one in the same place again
        if (middle(to) < 3000) break;
        assert.equal(f.outside, n);
      }
      assert.ok(n <= 3, `${name}: ${n} passengers`);
      assert.equal(f.outside, 0);
      first += n === 1;
    }
    assert.ok(first > 6, `${name}: ${first} of 40 at once`);
  }
});

test('a beginner is taken back in short steps', () => {
  for (const [name, x, z] of [PLACES[1], PLACES[2], PLACES[4]]) for (let k = 0; k < 30; k++) {
    const to = Object.assign(driver(2, x, z), { outside: 2 }).destination();
    assert.ok(middle(to) < Math.hypot(x, z) - 500, `${name}: ${to.el} is no nearer`);
    assert.ok(Math.hypot(to.x - x, to.z - z) < 3000, `${name}: ${to.el} is far`);
  }
});

test('the first ride of all is as short as ever, also from far out', () => {
  for (const [, x, z] of [...SPAWNS, PLACES[4]]) for (let k = 0; k < 12; k++) {
    const f = driver(0, x, z), to = f.destination();
    assert.equal(f.outward().share, 0);
    assert.ok(Math.hypot(to.x - x, to.z - z) < 1900, to.el);
  }
});
