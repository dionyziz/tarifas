// Nobody is stuck far from the centre of Thessaloniki, and everybody there finds somebody who knows where to go. As src/game/far.test.js for Athens.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

process.env.CITY_ID = 'thessaloniki';
globalThis.location = new URL('http://localhost/?q=light');
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { everything } = await import('../../../tools/dividers.mjs'), { inPublic } = await import('../../../tools/whole.mjs'), only = { skip: !existsSync(inPublic('map/graph.json')) && 'its map is not here yet' };
const { Fares, RANKS } = await import('../../game/fares.js'), { Way } = await import('../../game/way.js');

test('from Καλαμαριά, Χαριλάου, Σταυρούπολη and the airport the third passenger at the latest goes to the centre', only, () => {
  const nav = everything(), known = nav.places.famous.map((f) => [f[0], f[1], f[2] / 10, f[3] / 10]), ways = new Way(nav, known);
  for (const { from: good } of RANKS.slice(1)) for (const [name, x, z] of [['Καλαμαριά', 734, 6438], ['Χαριλάου', 2452, 3269], ['Σταυρούπολη', 1690, -4665], ['the airport', 3135, 12033], ['far in the east', 7841, 4562]]) for (let k = 0; k < 25; k++) {
    const f = Object.assign(Object.create(Fares.prototype), { good, done: good, t: 100, lately: [], outside: 0, known, ways, p: { voice: 'stavros' }, g: { car: { x, z, h: 0, v: 0 }, nav, clock: { hour: 13 }, sound: { recorded: () => true, learn() {}, preload() {} } } });
    let n = 1;
    for (; n < 9; n++) {
      const to = f.destination();
      assert.ok(to, `${name}: nowhere to go`);
      f.leaves(to);
      if (Math.hypot(to.x, to.z) < 3000) break;
    }
    assert.ok(n <= 3, `${name}: ${n} passengers`);
  }
});
