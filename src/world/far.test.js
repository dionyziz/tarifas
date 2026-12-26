// The houses far away and the famous buildings, cut into pieces by tools/pieces.mjs: together they are still those of the map.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FAR } from '../cities/athens/gone.js';
import { LOW } from '../cities/athens/known.js';

const raw = readFileSync(new URL('../../public/map/far.bin', import.meta.url)), all = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2), read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')), groups = read('../../public/map/far.json');
const { famous, houses } = await import('../../tools/pieces.mjs'), { Afar, Far, quarters } = await import('./far.js'), { Landmarks } = await import('./landmarks.js');

const files = houses(all, groups), bytes = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const settle = async (far, see) => { for (let k = 0; k < 40; k++) see(), await new Promise((go) => setTimeout(go)); };
const start = async (missing = () => false) => {
  const seen = new Map(), asked = [], far = new Far((s) => { seen.set(s.k, [s.A, s.B]); s.g = {}; }, async (f) => { asked.push(f); if (missing(f)) throw new Error('gone'); return bytes(files.get(`far/${f}`)); });
  await far.begin(files.get('far'), bytes(files.get('far.bin')));
  return { far, seen, asked };
};

test('with all its files a square has the same houses as the map, the largest first', async () => {
  const { far, seen } = await start(), high = new Map();
  for (let i = 0, k = 0; i < LOW.length; i += 2) high.set((k += LOW[i]), LOW[i + 1] * 10);
  far.calm = true;
  await settle(far, () => far.look(0, 0, 1e5));
  for (const [k, [from, count]] of groups.entries()) {
    const [A, B] = seen.get(k), got = [], due = [], size = (b) => b[2] * b[3] * b[5] ** 2;
    for (let i = 0; i < A.length; i += 4) got.push([...A.subarray(i, i + 4), ...B.subarray(i, i + 4)]);
    for (let i = from; i < from + count; i++) if (!FAR.includes(i)) due.push([...all.subarray(i * 8, i * 8 + 8)].with(5, high.get(i) ?? all[i * 8 + 5]));
    assert.ok(got.every((b, i) => !i || size(b) <= size(got[i - 1])), `square ${k}`);
    assert.deepEqual(got.map(String).sort(), due.map(String).sort());
  }
});

test('in four, a square has the same houses, and as many of the largest', async () => {
  const { far, seen } = await start();
  far.calm = true;
  await settle(far, () => far.look(0, 0, 1e5));
  for (const [A, B] of [...seen.values()].filter(([A]) => A.length > 2000).slice(0, 5)) {
    const parts = quarters(A, B), n = A.length / 4, row = (a, b, i) => [...a.subarray(i * 4, i * 4 + 4), ...b.subarray(i * 4, i * 4 + 4)].join();
    assert.equal(parts.length, 4);
    for (const most of [0, 1, Math.floor(n / 7), n - 1, n]) {
      const got = parts.flatMap((p) => Array.from({ length: p.upTo(most) }, (_, i) => row(p.A, p.B, i))), due = Array.from({ length: most }, (_, i) => row(A, B, i));
      assert.deepEqual(got.sort(), due.sort());
    }
    for (const { A: a, B: b, ball: [x, y, z, r] } of parts) for (let i = 0; i < a.length; i += 4) for (const up of [-0.5, b[i + 1] / 10 - 0.5]) {
      assert.ok(Math.hypot(a[i] / 5 - x, b[i + 2] / 10 + up - y, a[i + 1] / 5 - z) + Math.hypot(a[i + 2], a[i + 3]) / 20 < r * 1.45 && Math.hypot(a[i] / 5 - x, b[i + 2] / 10 + up - y, a[i + 1] / 5 - z) <= r + 1e-3, 'a house outside its ball');
    }
  }
});

test('the few houses of the squares far away are drawn together, those in the picture', () => {
  // the test runs as a computer, where they stay with their squares: this is what a phone's list looks like
  const square = (x, z, many) => ({ x, z, r: 700, many, first: [new Float32Array(400).fill(x), new Float32Array(400).fill(z)] }), few = [square(3000, 0, 30), square(-3000, 0, 40), square(3000, 900, 5)], made = [], gone = [];
  const far = { few, news: 1 }, all = new Afar(far, (A, B) => { const m = { A, geometry: { attributes: { iA: attribute(A), iB: attribute(B) } } }; made.push(m); return m; }, (m) => gone.push(m)), attribute = (array) => ({ array, ranges: [], clearUpdateRanges() { this.ranges = []; }, addUpdateRange(from, n) { this.ranges.push([from, n]); } });
  const ahead = { x: 0, z: 0, fx: 1, fz: 0, sin: 0.5, cos: 0.87, far: 1e5 };
  all.sort([ahead], true), all.show(0);
  assert.ok(made.length === 1 && made[0].visible && made[0].geometry.instanceCount === 35);
  assert.deepEqual([made[0].A[0], made[0].A[34 * 4], made[0].A[35 * 4]], [3000, 3000, 0]);
  assert.deepEqual(made[0].geometry.attributes.iA.ranges, [[0, 140]]);
  all.show(1), assert.ok(!made[0].visible, 'the mirror has them');
  few.push(square(2500, 0, 90)), all.sort([ahead], false), assert.equal(made[0].geometry.instanceCount, 35);
  far.news++, all.sort([ahead], false), assert.ok(made.length === 2 && gone[0] === made[0] && made[1].geometry.instanceCount === 125);
  all.sort([{ ...ahead, fz: 1, fx: 0 }], true), all.show(0);
  assert.equal(made[1].geometry.instanceCount, 0), assert.ok(!made[1].visible);
});

test('a phone has only what it sees, gets more where it drives, and lets go of the rest', async () => {
  const { far, asked } = await start(), whole = () => far.squares.reduce((n, s) => n + s.n, 0), have = () => far.squares.reduce((n, s) => n + s.have, 0);
  far.look(73, 40, 900);
  assert.equal(asked.length, 0); // not before somebody drives
  far.calm = true;
  await settle(far, () => far.look(73, 40, 900));
  const first = have();
  assert.ok(first < 0.5 * whole(), `${first} of ${whole()}`);
  for (const s of far.squares) if (Math.hypot(s.x - 73, s.z - 40) - s.r < 900) assert.equal(s.g.instanceCount, s.n);
  await settle(far, () => far.look(-3000, 3000, 900));
  for (const s of far.squares) assert.ok(s.g.instanceCount <= s.have && (Math.hypot(s.x + 3000, s.z - 3000) - s.r > 900 || s.g.instanceCount === s.n));
  assert.ok(Math.abs(have() - first) < 0.3 * whole());
  far.look(-3000, 3000, 900, 0.4);
  for (const s of far.squares) assert.ok(s.g.instanceCount <= Math.ceil(s.n * 0.4), 'the lowest level sees the largest ones only');
});

test('a file that does not come is asked for again, and nothing else waits for it', async () => {
  let bad = true;
  const { far } = await start((f) => bad && /_1\./.test(f)), said = [];
  far.onMissed = (e) => said.push(e), (far.calm = true);
  await settle(far, () => far.look(0, 0, 900));
  assert.ok(said.length && far.busy === 0);
  bad = false;
  await settle(far, () => far.look(0, 0, 900));
  assert.ok(far.squares.some((s) => s.files.length === 3));
});

test('what goes while more is on its way leaves no hole', async () => {
  let go;
  const { far, seen } = await start(), s = far.squares.reduce((a, b) => (b.n > a.n ? b : a)), get = far.get, near = () => far.look(s.x, s.z, 100), away = () => { for (const q of far.squares) q.g.instanceCount = 0; far.look(s.x + 9000, s.z, 100); };
  const { k } = s, square = () => far.squares.find((q) => q.k === k);
  far.calm = true;
  far.get = (f) => (f.startsWith(`${k}_2`) ? new Promise((ok) => (go = () => get(f).then(ok))) : get(f));
  for (let n = 0; n < 40 && !go; n++) near(), await new Promise((ok) => setTimeout(ok));
  assert.equal(square().files.length, 2);
  for (let n = 0; n < 40 && square().files.length > 1; n++) far.calm = false, away();
  assert.equal(square().files.length, 1);
  await go(), await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(square().files.length, 1); // and not the third in the place of the second
  far.get = get, far.calm = true;
  await settle(far, near);
  assert.equal(square().have, square().n);
  assert.equal(seen.get(k)[0].length, square().n * 4);
});

test('what has to stand where a cab is going stays, also while the cab is still elsewhere', async () => {
  const l = new Landmarks(famous(read('../../public/map/landmarks.json'), read('../cities/athens/more.json')).get('landmarks')), here = [-1500, -1500, 900], there = { x: 73, z: 40 }, gone = [];
  Object.assign(l, { bring: async (L) => { if (L.name === 'Παρθενών') throw new Error('HTTP 503'); L.mesh = { visible: false, geometry: { dispose() {} } }; l.look(...l.at); }, scene: { remove: (m) => gone.push(m) } });
  l.look(...here);
  await l.stand(there, 900); // one that does not come keeps nobody from going there
  const due = l.near(there.x, there.z, 900).filter((L) => L.name !== 'Παρθενών');
  assert.ok(due.length > 10 && due.every((L) => L.mesh) && !gone.length);
  l.look(there.x + 40, there.z, 900), assert.ok(due.every((L) => L.mesh.visible) && !l.due);
  l.look(...here), assert.ok(gone.length > 5);
});

test('every famous building is in the pieces once, with its shape', () => {
  const old = read('../../public/map/landmarks.json'), more = read('../cities/athens/more.json'), cut = famous(old, more), rows = cut.get('landmarks'), l = new Landmarks(rows);
  assert.equal(new Set(rows.map((r) => `${r[0]} ${r[1]} ${r[2]}`)).size, rows.length);
  for (const m of [...old, ...more]) assert.ok(rows.some((r, k) => r[0] === m.name && Math.hypot(r[1] - m.x, r[3] - m.z) < 60 && cut.get(`landmarks/${k}.${r[8]}`).length), m.name);
  const near = l.near(73, 40, 900).map((o) => o.name), far = l.near(-4000, 4000, 900).map((o) => o.name);
  assert.ok(near.includes('Παρθενών') && far.includes('Παρθενών') && near.includes('Βουλή των Ελλήνων') && !far.includes('Βουλή των Ελλήνων') && far.length < near.length);
});
