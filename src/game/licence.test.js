import assert from 'node:assert/strict';
import { test } from 'node:test';

const went = [];
Object.assign(globalThis, {
  location: { protocol: 'https:', host: 'x', reload: () => went.push('again'), set href(to) { went.push(to); } }, addEventListener() {},
  document: { cookie: '', addEventListener() {} }, setInterval: () => 0,
});
const { Licence } = await import('./licence.js');

test('the last button of the black screen loads the page again, or leads to another city', () => {
  const door = {}, used = [];
  new Licence({ traffic: {}, hud: { onUse: (what) => used.push(what) } }, door, {});
  door.onBack('');
  assert.deepEqual([went.splice(0), document.cookie, used], [['again'], '', []]);
  door.onBack('athens');
  assert.deepEqual([went, used], [['/'], ['to athens']]);
  assert.match(document.cookie, /^tarifas_city=athens;/); // the start page opens there from now on
});

test('out of the queue and to another city: they drive there without another press, and their place here is kept', () => {
  const door = { town: (to) => (door.shown = to) }, said = [], noted = [], kept = new Map();
  globalThis.sessionStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  went.length = 0;
  const l = new Licence({ traffic: {}, hud: {}, record: { note: (...a) => noted.push(a) } }, door, {});
  l.line.say = (m) => said.push(m);
  Object.assign(l, { state: 'wait', last: { place: 7 } });
  door.onTown();
  assert.deepEqual(went, [], 'there is nowhere to go yet');
  l.towns.say({ id: 'thessaloniki', free: 14 });
  assert.deepEqual(door.shown, { id: 'thessaloniki', free: 14 });
  l.towns.say({ id: 'thessaloniki', free: 13 });
  assert.equal(noted.length, 1, 'they see the same line');
  l.paying = {};
  door.onTown();
  assert.deepEqual(went, [], 'not while the page to pay is open');
  l.paying = null;
  door.onTown();
  assert.deepEqual([went, said], [['/thessaloniki'], []], 'the city does not hear that they leave: then it would give their place away');
  assert.equal(kept.get('tarifas-going'), '1');
  assert.equal(JSON.parse(kept.get('tarifas-place')).id, 'athens');
  assert.deepEqual(noted, [['other city', { to: 'thessaloniki', place: 7, free: 14 }], ['other city', { to: 'thessaloniki', place: 7, went: true }]]);
  delete globalThis.sessionStorage;
});
