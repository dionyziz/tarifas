import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CALL, FAULTS, rank, system } from './rank';

test('a cab is free once its file has an address, and nothing but an address is one', () => {
  const free = (files: Record<string, string>) => rank(Object.fromEntries(Object.entries(files).map(([app, url]) => [app, { url, version: '0.2.0' }]))).filter((c) => c.file).map((c) => c.id);
  assert.deepEqual([free({}), free({ mac: 'https://example.com/a.dmg' }), free({ mac: '' }), free({ mac: 'javascript:alert(1)', linux: 'http://example.com/a' })], [[], ['mac'], [], []]);
  assert.equal(rank({ mac: { url: 'https://example.com/a.dmg', version: '0.2.0' } })[0].version, '0.2.0');
  assert.deepEqual(rank({}).map((c) => c.id), ['mac', 'windows', 'linux', 'android', 'ios']);
});

test('the first opening is explained where nobody has checked the file, and on the Mac when an admin says so', () => {
  const of = { url: 'https://example.com/a', version: '0.2.1' }, told = (mac: boolean) => rank({ mac: { ...of, unchecked: mac }, windows: of, linux: of, android: of }).filter((c) => c.unchecked).map((c) => c.id);
  assert.deepEqual([told(true), told(false)], [['mac', 'windows', 'linux'], ['windows', 'linux']]);
  assert.deepEqual(rank({}).filter((c) => c.unchecked), []);
});

test('the letters go to us with their lines apart', () => {
  for (const l of [CALL, FAULTS]) assert.match(l, /^mailto:hello@tarifas\.cab\?subject=[^&]+&body=.*%0D%0A/);
});

test('the page knows which of them it is looked at with', () => {
  const agents = { windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', android: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)', linux: 'Mozilla/5.0 (X11; Linux x86_64)' };
  for (const [is, agent] of Object.entries(agents)) assert.equal(system(agent), is);
  assert.deepEqual([system(null), system('curl/8.0')], [null, null]);
});
