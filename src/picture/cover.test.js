import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cover } from './cover.js';

test('of a wall with many small parts on it, the wall is what hides', () => {
  const p = [-1, -1, -2, 1, -1, -2, 1, 1, -2, -1, 1, -2], i = [0, 1, 2, 0, 2, 3];
  for (let k = 0; k < 200; k++) { // each a centimetre wide, just before it, and one large one seen from its edge
    const n = p.length / 3, x = (k % 20) / 10 - 1, y = Math.floor(k / 20) / 5 - 1;
    p.push(x, y, -1.99, x + 0.01, y, -1.99, x, y + 0.01, -1.99), i.push(n, n + 1, n + 2);
  }
  p.push(0, 0, -1, 0, 0, -9, 0, 0, -5), i.push(p.length / 3 - 3, p.length / 3 - 2, p.length / 3 - 1);
  assert.deepEqual([...cover(p, i, [0, 0, 0], 0.98)].sort(), [0, 0, 1, 2, 2, 3]);
  assert.equal(cover(p, i, [0, 0, 0], 2).length, i.length, 'all of it, if that is what is wanted');
  assert.equal(cover(p, i, [0, 0, 5], 0.98).length, 6, 'from further away as well');
});
