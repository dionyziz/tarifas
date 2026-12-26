import test from 'node:test';
import assert from 'node:assert/strict';
import { Stood } from '../stood.js';

test('what is long is told by the stage it happened in, the longest of each', () => {
  const s = new Stood();
  for (const t of [100, 200, 1700, 1800]) s.beat('page', t);
  s.beat('picture', 300);
  s.next('life', 2000);
  s.beat('page', 9000);
  s.beat('page', 11000);
  s.next('street', 11500);
  assert.deepEqual(s.tell(), { stood: { page: { pictures: 1500, life: 7000 }, picture: { pictures: 1700, life: 9500 } } });
});

test('a quick start says nothing, and neither does a page in the background', () => {
  const s = new Stood();
  for (let t = 0; t < 5000; t += 100) s.beat('page', t), s.beat('picture', t);
  s.forget(60000);
  s.beat('page', 60100), s.beat('picture', 60100);
  assert.deepEqual(s.tell(), {});
});
