import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, test } from 'node:test';

const asked = {};
const server = createServer((req, res) => {
  const path = req.url.split('?')[0].slice(1), n = (asked[path] = (asked[path] || 0) + 1);
  if (path === 'silent') return res.writeHead(200), void res.write('one'); // and never another word
  if (path === 'slow') {
    res.writeHead(200);
    for (let k = 0; k < 6; k++) setTimeout(() => (res.write('x'), k === 5 && res.end()), k * 60);
    return;
  }
  if (path === 'last') return void setTimeout(() => res.end('here'), 320); // its turn comes after the slow one
  if (path === 'broken.json') return res.end(n === 1 ? '{"a":' : '{"a":1}');
  if (path === 'ahead.json') return res.end('{"b":2}');
  if (path === 'short.bin') return res.end(Buffer.from(n === 1 ? [1, 2] : [1, 2, 3, 4]));
  res.writeHead(path.startsWith('down') ? 503 : 404).end();
});
await new Promise((ok) => server.listen(0, ok));
process.env.NEXT_PUBLIC_FILES = `http://localhost:${server.address().port}`;
const { arriving, early, load, sure, whole } = await import('../files.js'), at = (p) => `${process.env.NEXT_PUBLIC_FILES}/${p}`;
after(() => (server.closeAllConnections(), server.close()));

test('a connection that goes silent counts as broken', async () => {
  await assert.rejects(whole(at('silent'), {}, 150), /silent for 0.15 s/);
});
test('a slow one does not, as long as something comes', async () => {
  assert.equal(await (await whole(at('slow'), {}, 150)).text(), 'xxxxxx');
});
test('then the other way to the server is taken, by all that comes after', async () => {
  const { way, turns } = arriving;
  await Promise.all([1, 2, 3].map(() => assert.rejects(whole(at('silent'), {}, 150), /silent/)));
  assert.deepEqual([arriving.way, arriving.turns], [1 - way, turns + 1]); // three files on one connection are one that is broken
  assert.equal(await (await whole(at('slow'), {}, 150)).text(), 'xxxxxx');
  assert.equal(arriving.turns, turns + 1);
});
test('at www the third way is the name without it, and only for our files', async () => {
  const { fetch, location } = globalThis, went = [];
  globalThis.location = { origin: 'https://www.taxi.gr' };
  globalThis.fetch = (url, { credentials, signal }) => (went.push([url, credentials]), url.startsWith('https://taxi.gr/') ? Promise.resolve(new Response('here')) : new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))));
  try {
    const { arriving, whole } = await import('../files.js?www');
    for (const path of ['/map/c/1_1.bin?v=2', 'https://www.taxi.gr/_next/static/a.avif']) await assert.rejects(whole(path, {}, 50), /silent/);
    assert.equal(await (await whole('/map/c/1_1.bin?v=2', {}, 50)).text(), 'here');
    assert.equal(await (await whole('https://www.taxi.gr/_next/static/a.avif', {}, 50)).text(), 'here');
    await assert.rejects(whole('/talk', {}, 50), /silent/);
    assert.deepEqual(went.map((w) => w[0]), ['/map/c/1_1.bin?v=2', 'https://www.taxi.gr/_next/static/a.avif', 'https://taxi.gr/map/c/1_1.bin?v=2', 'https://taxi.gr/_next/static/a.avif', '/talk']);
    assert.deepEqual(went.map((w) => w[1]), [undefined, 'omit', 'omit', 'omit', 'omit']);
    assert.equal(arriving.way, 0); // and round again
  } finally {
    Object.assign(globalThis, { fetch, location });
  }
});
test('nor does one that has to wait for the others', async () => {
  const [, last] = await Promise.all([whole(at('slow'), {}, 150), whole(at('last'), {}, 150)]);
  assert.equal(await last.text(), 'here');
});
test('what was asked for ahead is not asked for twice', async () => {
  early(['ahead.json', 'ahead.json', 'gone.too']);
  assert.ok(arriving.share < 1);
  assert.deepEqual(await load('ahead.json', 'json'), { b: 2 });
  assert.equal(asked['ahead.json'], 1);
  await assert.rejects(load('gone.too'), /HTTP 404/);
  assert.equal(asked['gone.too'], 1);
  assert.equal(arriving.share, 1);
});
test('a file that is broken is asked for again', async () => {
  assert.deepEqual(await load('broken.json', 'json'), { a: 1 });
  assert.deepEqual([...(await load('short.bin', 'arrayBuffer', (b) => new Int16Array(b, 2, 1)))], [0x0403]);
  assert.equal(asked['short.bin'], 2);
});
test('after three tries it says which file and why', async () => {
  await assert.rejects(load('down.bin'), /down.bin: HTTP 503/);
  assert.equal(asked['down.bin'], 3);
});
test('one that the server does not have is asked for once', async () => {
  await assert.rejects(load('gone.bin'), (e) => e.status === 404 && /gone.bin: HTTP 404/.test(e.message));
  assert.equal(asked['gone.bin'], 1);
});
test('what one can drive without is tried until it is there, or known to be nowhere', async () => {
  const missed = [], fails = (n, status) => async () => { if (missed.length < n) throw Object.assign(new Error('no'), { status }); return 'here'; };
  assert.equal(await sure(fails(3), (e) => missed.push(e), 1), 'here');
  assert.equal(missed.length, 3);
  assert.equal(await sure(fails(9, 404), (e) => missed.push(e), 1), undefined);
  assert.equal(missed.length, 4);
});
