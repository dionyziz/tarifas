import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(globalThis, { location: new URL('http://localhost/'), localStorage: { getItem: () => null, setItem() {} } });
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: '', vendor: '' } });
const { Desk } = await import('./desk.js'), { isFine } = await import('./adpcm.js');

const soon = () => new Promise((ok) => setImmediate(ok)), PCM = new Int16Array(1600);
/** An admin who listens, with a microphone. said: what goes to the city, a piece of sound as «~», and of the finer copy as «≈». */
function desk({ voice = async () => 'signed', up = true, node = {} } = {}) {
  const said = [], d = Object.create(Desk.prototype);
  Object.assign(d, { on: true, up, theirs: null, voice, held: false, asking: false, mine: false, ears: 0, note: '', A: { state: 'running' }, kept: [], show() {}, speaker: { cut: () => said.push('cut'), fresh() {}, hiss() {} } });
  d.mic = { node, air: null, open() {}, drop() {}, flush: async () => {}, allow: async () => void (d.mic.node = {}) };
  d.line = { waiting: 0, say: (m) => said.push(m.t), send: (p) => said.push(isFine(p) ? '≈' : '~'), stop() {} };
  return { d, said, speak: (n = 1) => { for (let i = 0; i < n; i++) d.mic.air?.({ pcm: PCM }); } };
}

test('what is said while the city is asked goes out first, and nothing after the button is let go', async () => {
  const { d, said, speak } = desk();
  void d.press(), speak(3);
  await soon();
  assert.deepEqual(said, ['talk']);
  d.hear({ t: 'air', licence: 'Κέντρο' }), d.hear({ t: 'mine', ears: 12 }), speak();
  assert.deepEqual([said.splice(0), d.ears, d.theirs], [['talk', 'cut', '~', '~', '~', '~'], 12, null]);
  await d.release(), speak(2);
  d.hear({ t: 'air', licence: null });
  assert.deepEqual([said, d.mine, d.note], [['over'], false, '']);
});
test('where it is written down a finer copy goes along, for as long as the line can take both', async () => {
  const { d, said, speak } = desk();
  void d.press(), speak(2), await soon();
  d.hear({ t: 'mine', ears: 1, fine: true }), speak();
  assert.deepEqual(said.splice(0), ['talk', 'cut', '~', '≈', '~', '≈', '~', '≈']);
  d.line.waiting = 20_000, speak(), (d.line.waiting = 0), speak();
  assert.deepEqual(said, ['~', '~']); // half of it is of no use to anybody
});
test('pressed before the line is there it waits for it, and let go before that it says nothing', async () => {
  const { d, said, speak } = desk({ up: false });
  void d.press(), speak(50);
  await soon();
  assert.deepEqual([said, d.kept.length], [[], 30]);
  d.hear({ t: 'up' }), await soon();
  assert.deepEqual(said.splice(0), ['talk']);
  d.drop(), (d.up = false);
  void d.press(), speak(), void d.release();
  d.hear({ t: 'up' }), await soon();
  assert.deepEqual([said, d.asking], [[], false]);
});
test('a short press still ends, although the city has answered after it', async () => {
  const { d, said, speak } = desk();
  void d.press(), speak(), void d.release();
  await soon();
  d.hear({ t: 'mine', ears: 0 });
  await new Promise((ok) => setTimeout(ok, 200));
  assert.deepEqual([said, d.mine], [['talk', 'cut', '~', 'over'], false]);
});
test('whoever cannot speak reads why', async () => {
  const why = async (o, then = () => {}) => { const { d, said } = desk(o); void d.press(), await soon(), then(d); return [d.note, d.asking || !!d.mine, said.includes('over')]; };
  assert.match((await why({ voice: async () => null }))[0], /Φορτώστε ξανά/); // not signed in any more
  assert.match((await why({ voice: async () => { throw new Error('offline'); } }))[0], /Φορτώστε ξανά/);
  assert.deepEqual(await why({}, (d) => d.hear({ t: 'busy' })), ['Μιλάει ήδη άλλος από το κέντρο', false, false]);
  assert.match((await why({}, (d) => (d.hear({ t: 'mine', ears: 1 }), d.hear({ t: 'down' }))))[0], /κόπηκε/);
  assert.match((await why({}, (d) => (d.hear({ t: 'mine', ears: 1 }), (d.mine -= 60_000), d.hear({ t: 'air', licence: null }))))[0], /ένα λεπτό/);
  const { d } = desk({ node: null });
  void d.press(), (d.held = false), await soon();
  assert.match(d.note, /^Έτοιμο/); // the browser has asked, and that took the finger off the button
});
test('a page that is loaded anew goes on listening, if the one before did and a moment ago', () => {
  const kept = {};
  globalThis.sessionStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => void (kept[k] = String(v)) };
  const next = () => { const { d } = desk(); let on = false; d.turn = (to) => (on = to), d.back(); return on; };
  const { d } = desk();
  assert.equal(next(), false); // the first of all
  d.leave();
  assert.equal(next(), true);
  for (const k in kept) kept[k] = String(kept[k] - 120_000); // a tab that comes back the next day
  assert.equal(next(), false);
  d.leave(), (d.on = false), d.leave();
  assert.equal(next(), false); // it had been switched off
});
test('where the browser wants a press first, any will do', () => {
  const { d } = desk();
  let asked = 0;
  d.A = { state: 'suspended', resume: async () => void (asked++, (d.A.state = 'running')) };
  assert.equal(d.silent, true);
  d.wake(), d.wake();
  assert.deepEqual([asked, d.silent], [1, false]);
  (d.A.state = 'closed'), (d.on = false), d.wake();
  assert.equal(asked, 1);
});
test('a city that does not answer leaves no dead button behind', async (c) => {
  c.mock.timers.enable({ apis: ['setTimeout'] });
  const { d, said } = desk();
  void d.press(), void d.release();
  await soon();
  c.mock.timers.tick(4000);
  assert.deepEqual([d.asking, said.splice(0)], [false, ['talk']]);
  assert.match(d.note, /Πατήστε ξανά/);
  void d.press(), await soon();
  d.hear({ t: 'mine', ears: 3 });
  c.mock.timers.tick(4000);
  assert.deepEqual([!!d.mine, d.note, said], [true, '', ['talk', 'cut']]);
});
test('a new city that takes over in the middle of it is asked again, and nothing is lost', async () => {
  const { d, said, speak } = desk();
  void d.press(), await soon(), d.hear({ t: 'mine', ears: 3 });
  said.length = 0;
  d.hear({ t: 'up' }), speak(2), await soon();
  assert.deepEqual([said.splice(0), d.mine], [['talk'], false]);
  d.hear({ t: 'mine', ears: 3 });
  assert.deepEqual([said, !!d.mine], [['cut', '~', '~'], true]);
});
test('it says so while the microphone opens, and switched off meanwhile it stays off', async () => {
  let open;
  const { d } = desk({ node: null });
  d.mic.allow = () => new Promise((ok) => (open = () => ((d.mic.node = {}), ok())));
  void d.press();
  assert.deepEqual([d.opening, d.asking], [true, false]);
  open(), await soon();
  assert.deepEqual([d.opening, d.asking], [false, true]);
  d.drop(), (d.mic.node = null);
  void d.press(), (d.on = false), open(), await soon();
  assert.equal(d.asking, false);
});
