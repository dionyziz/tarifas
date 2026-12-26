import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hold, place, roomiest } from './towns.js';

test('the city with the most room, and none that is nearly full', () => {
  assert.deepEqual(roomiest({ athens: 0, thessaloniki: 14 }, 'athens'), { id: 'thessaloniki', free: 14 });
  assert.deepEqual(roomiest({ athens: 9, thessaloniki: 0 }, 'thessaloniki'), { id: 'athens', free: 9 }, 'and the other way round');
  assert.equal(roomiest({ athens: 0, thessaloniki: 2 }, 'athens'), null, 'the last seats are gone by the time they get there');
  assert.equal(roomiest({ athens: 30 }, 'athens'), null, 'the one they are in is none');
  assert.equal(roomiest({ atlantis: 30 }, 'athens'), null, 'one that this page does not know');
  assert.equal(roomiest(null, 'athens'), null, 'nobody answered');
});

test('a place in the queue of another city is there for ten minutes', () => {
  const kept = new Map();
  globalThis.sessionStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  assert.equal(place(Date.now(), 'thessaloniki'), null);
  hold('athens');
  assert.deepEqual(place(Date.now() + 9 * 60e3, 'thessaloniki'), { id: 'athens', kept: true });
  assert.equal(place(Date.now() + 11 * 60e3, 'thessaloniki'), null, 'the city has given it away');
  assert.equal(place(Date.now(), 'athens'), null, 'they are back');
  hold(null);
  assert.equal(place(Date.now(), 'thessaloniki'), null, 'they drive');
});
