// Whether tools/unchanged.mjs notices everything that would make another map: a wrong «nothing has changed» puts an old one online, and nobody sees why.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { run, unchanged } from '../../tools/unchanged.mjs';

const UNCHANGED = new URL('../../tools/unchanged.mjs', import.meta.url).href;
/** A small tool in a folder of its own, that depends on something of every kind. */
function place(t, more = '') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'unchanged-'))), at = (f) => join(dir, f), put = (f, v) => writeFileSync(at(f), v);
  t.after(() => rmSync(dir, { recursive: true }));
  for (const f of ['src', 'squares', 'node_modules/kit']) mkdirSync(at(f), { recursive: true });
  put('package.json', '{ "type": "module", "imports": { "#here": "./src/here.js" } }');
  put('src/here.js', "export { deep } from './deep.js';"), put('src/deep.js', 'export const deep = 1;'), put('src/there.js', 'export const deep = 7;');
  put('node_modules/kit/package.json', '{ "main": "index.cjs" }'), put('node_modules/kit/index.cjs', "module.exports = require('./more.cjs');"), put('node_modules/kit/more.cjs', 'module.exports = 2;');
  put('map.json', '[3]'), put('far.bin', Buffer.from([0, 255, 128])), put('squares/0_0.bin', '');
  put('tool.mjs', `import fs, { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
    import { done } from '${UNCHANGED}';
    const at = (f) => new URL(f, import.meta.url), { deep } = await import('#here'), kit = (await import('kit')).default, out = import.meta.dirname + '/out';
    const more = existsSync(at('src/more.js')) ? (await import('./src/more.js')).more : 0;
    ${more}
    mkdirSync(out + '/in', { recursive: true });
    writeFileSync(out + '/all.json', JSON.stringify([deep, kit, more, JSON.parse(readFileSync(at('map.json'), 'utf8')), [...fs.readFileSync(at('far.bin'))], readdirSync(at('squares')), process.env.TOWN]));
    writeFileSync(out + '/in/some.bin', Buffer.from('some'));
    done(out);`);
  const mark = at('marks/one.json'), env = { ...process.env, TOWN: 'a' };
  return { at, put, env, mark, make: () => run(at('tool.mjs'), mark, env), same: (e = env) => unchanged(mark, e), made: () => readFileSync(at('out/all.json'), 'utf8') };
}

test('what has not changed is not made again, and everything that has is noticed', async (t) => {
  const { at, put, env, mark, make, same, made } = place(t);
  assert.equal(same(), false, 'never made');
  await make();
  assert.equal(made(), '[1,2,0,[3],[0,255,128],["0_0.bin"],"a"]');
  assert.equal(same(), true);
  const inputs = { 'tool.mjs': '//', 'package.json': '{ "type": "module", "imports": { "#here": "./src/there.js" } }', 'src/here.js': '//', 'src/deep.js': '//', 'node_modules/kit/package.json': '{}', 'node_modules/kit/index.cjs': '//', 'node_modules/kit/more.cjs': '//', 'map.json': '[4]', 'far.bin': Buffer.from([0, 254, 128]), 'out/all.json': '', 'out/in/some.bin': 'same' };
  for (const [f, v] of Object.entries(inputs)) {
    const was = readFileSync(at(f));
    put(f, v), assert.equal(same(), false, `${f} is another one`);
    rmSync(at(f)), assert.equal(same(), false, `${f} is gone`);
    put(f, was), assert.equal(same(), true, `${f} is as it was`);
  }
  for (const f of ['src/more.js', 'src/package.json', 'squares/0_1.bin', 'out/stray.json']) {
    put(f, 'export const more = 5;'), assert.equal(same(), false, `${f} is new`);
    rmSync(at(f)), assert.equal(same(), true);
  }
  assert.equal(same({ ...env, TOWN: 'b' }), false, 'a variable that it asked for');
  assert.equal(same({ ...env, OTHER: 'b' }), true, 'one that it did not');
  put('marks/one.json', readFileSync(mark, 'utf8').slice(0, 99)), assert.equal(same(), false, 'half a mark');
  put('map.json', '[4]'), await make();
  assert.match(made(), /\[4\]/), assert.equal(same(), true);
});
test('there is no mark of a run that failed, nor of one that read what cannot be watched', async (t) => {
  for (const more of ["fs.statSync(at('map.json'));", "fs.readSync(fs.openSync(at('map.json')), Buffer.alloc(1));", "await fs.promises.readFile(at('map.json'));", '({ ...process.env });', "(await import('node:child_process')).execFileSync('true');"]) {
    const { make, same } = place(t, more);
    await make();
    assert.equal(same(), false, more);
  }
  const { put, make, same } = place(t);
  await make(), assert.equal(same(), true);
  put('map.json', '['), await assert.rejects(make());
  put('map.json', '[3]'), assert.equal(same(), false);
});
