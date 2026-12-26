import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

globalThis.location ??= { search: '?q=high' }, (globalThis.localStorage ??= { getItem: () => null, setItem() {} }), (globalThis.matchMedia ??= () => ({ matches: false }));
const { LEVELS } = await import('../level.js');

test('brick and mosaic are for the strongest computers alone, and there is little of them to download', () => {
  assert.deepEqual(Object.keys(LEVELS).filter((l) => LEVELS[l].walls), ['ultra', 'high']);
  const dir = new URL('./walls/', import.meta.url), files = fs.readdirSync(dir), code = fs.readFileSync(new URL('./photo.js', import.meta.url), 'utf8');
  for (const f of files) assert.ok(code.includes(`./walls/${f}`), `${f} is not used`);
  assert.equal(files.length, 12), assert.ok(files.reduce((n, f) => n + fs.statSync(new URL(f, dir)).size, 0) < 450e3);
});
