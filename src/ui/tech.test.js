import assert from 'node:assert/strict';
import test from 'node:test';

const nothing = () => null;
Object.assign(globalThis, { matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: { getItem: nothing, setItem() {} }, sessionStorage: { getItem: nothing, setItem() {}, removeItem() {} }, location: { search: '?q=medium' }, document: { createElement: () => ({ getContext: nothing, classList: { toggle() {} }, setAttribute() {} }) } });
const { Tech, parts, speed } = await import('./tech.js'), { LEVELS, WHY } = await import('../level.js');
const size = (width, height, more) => ({ width, height, ...more });
const view = () => ({ q: { ...LEVELS.medium }, air: { beams: {} }, blur: {}, rebuild: {}, round: {}, scale: 0.85, pace: { screen: 16.7, every: 1 }, cab: size(1000, 500, { samples: 4 }), current: size(820, 410), renderer: { domElement: size(2000, 1000) } });

test('pictures a second, and the slowest of them', () => {
  const { fps, worst } = speed([10, 10, 30, 10]);
  assert.ok(Math.abs(fps - 1000 / 15) < 1e-9 && worst === 30);
  assert.deepEqual(speed([]), { fps: 0, worst: 0 });
});
test('it says what is on now, also after the machine has let go of some', () => {
  const v = view(), on = () => parts(v).filter((p) => p[1]).map((p) => p[0]);
  assert.ok(on().includes('Θόλωμα κίνησης') && !on().includes('Τοίχοι από φωτογραφίες'));
  v.blur = null, v.q.contact = 0;
  assert.ok(!on().includes('Θόλωμα κίνησης') && !on().includes('Λεπτές σκιές επαφής'));
});
test('it writes only while it is open, and what comes from outside as text', () => {
  const t = new Tech({ append() {} }, { view: view(), stats: { page: 4, calls: 300, triangles: 900 }, card: 'a <b> card', about: () => 'low' });
  t.frame(1000, 16);
  assert.equal(t.e.innerHTML, '');
  t.toggle(), t.frame(1000, 20);
  assert.match(t.e.innerHTML, /<strong>50<\/strong>/);
  assert.match(t.e.innerHTML, /Μεσαία, ο δρόμος χαμηλά/);
  assert.ok(WHY === 'asked' && t.e.innerHTML.includes('?q') && t.e.innerHTML.includes('a &lt;b&gt; card'));
});
