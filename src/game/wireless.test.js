import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

globalThis.location ??= new URL('http://localhost/?q=light'); // the line asks for it at once
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} }); // and the rides ask whether there are fingers
const { default: Wireless, Listener, asks } = await import('./wireless.js');
const { KEYS } = await import('../ui/bits.js'), { BASE } = await import('./wire.js'), { Queue } = await import('./adpcm.js');

test('the passenger and the radio come back only when the last word on the wireless has been heard', async () => {
  const said = [], w = { on: true, mine: false, theirs: 7, speaker: { next: 10.05 }, g: { sound: { ctx: { currentTime: 10 }, wireless: (on) => said.push(on) } } }, hush = () => w.hush();
  Object.setPrototypeOf(w, Wireless.prototype);
  hush();
  w.theirs = null, hush();
  assert.deepEqual(said, [true]); // what they said is still on its way
  w.theirs = 8, hush(); // and somebody answers at once
  await new Promise((ok) => setTimeout(ok, 90));
  assert.deepEqual(said, [true, true]);
  w.theirs = null, hush();
  await new Promise((ok) => setTimeout(ok, 90));
  assert.deepEqual(said, [true, true, false]);
  w.mine = 1, hush(); // the driver's own turn as well
  w.mine = false, w.speaker = null, hush();
  w.theirs = 7, w.on = false, hush(); // the set is off: nothing to hear
  assert.deepEqual(said, [true, true, false, true, false, false]);
});
test('who only listens hears that it has been switched off, once, and is off the line by then', () => {
  const did = [], w = { on: true, up: true, theirs: 7, line: { stop: () => did.push('line') }, A: { close: () => did.push('sound') }, show: () => did.push(w.on), gone: () => did.push('gone') };
  Object.setPrototypeOf(w, Listener.prototype);
  w.hear({ t: 'set', licences: 20, radio: 1 });
  assert.deepEqual([did.splice(0), w.theirs], [[true], 7]); // only a word now and then: whoever speaks goes on
  w.hear({ t: 'set', licences: 20 });
  assert.deepEqual([did, w.theirs], [['line', 'sound', false, 'gone'], null]);
});
test('how a voice got through is noted: by whoever spoke, and by whoever heard holes', () => {
  const notes = [], used = [], queue = { holes: 0 };
  const w = { on: true, theirs: null, mine: false, seat: { number: 3 }, speaker: { next: 0, queue, fresh() {} }, show() {}, click() {}, drop() { this.spoke = { secs: 4, page: 130, lost: 0 }, this.mine = false; }, g: { sound: { ctx: { currentTime: 1, state: 'running' } }, record: { note: (...n) => notes.push(n), use: (id) => used.push(id) } } };
  Object.setPrototypeOf(w, Wireless.prototype);
  w.mine = 1, w.hear({ t: 'air', licence: null, late: 640 });
  assert.deepEqual(notes.splice(0), [['air', { secs: 4, page: 130, lost: 0, city: 640 }]]);
  w.theirs = 7, w.hear({ t: 'air', licence: null, late: 100 });
  assert.deepEqual([notes, used.splice(0)], [[], ['air heard']]);
  Object.assign(queue, { holes: 2, silent: 0.4321, need: 0.6 }), (w.theirs = 7), w.hear({ t: 'air', licence: null });
  assert.deepEqual(notes, [['rough', { licence: 7, holes: 2, silent: 0.4, late: 600 }]]);
  used.length = 0, (w.g.sound.ctx.state = 'interrupted'), (w.theirs = 7), w.hear({ t: 'air', licence: null });
  assert.deepEqual(used, ['air unheard']); // a call came in: the phone keeps the page silent
});
test('how uneven somebody has been lately is known before their first word, at the wheel and on the menu', () => {
  const waits = [], speaker = { fresh: (late) => waits.push(late) };
  const w = { on: true, theirs: null, seat: { number: 3, started: true }, speaker, show() {}, click() {}, g: {} }, l = { on: true, theirs: null, speaker, show() {} };
  Object.setPrototypeOf(w, Wireless.prototype), Object.setPrototypeOf(l, Listener.prototype);
  for (const who of [w, l]) who.hear({ t: 'air', licence: 7, late: 700 }), who.hear({ t: 'air', licence: 8 });
  assert.deepEqual(waits, [700, undefined, 700, undefined]);
});
test('whoever is quicker at the key is heard as whole as anybody else', () => {
  const queue = new Queue(), did = [], w = { on: true, theirs: null, mine: false, asking: true, kept: [1], seat: { number: 3, started: true }, speaker: { queue, fresh: (late) => queue.fresh(late) }, show() {}, click: (secs) => did.push(secs), g: { hud: { toast: () => did.push('busy') }, fares: { talk: { air: (to) => did.push(to) } } } };
  Object.setPrototypeOf(w, Wireless.prototype);
  for (let i = 0; i < 9; i++) queue.put(0.1, 10 + i / 10); // somebody spoke, a minute ago
  w.hear({ t: 'air', licence: 8 }), w.hear({ t: 'busy' });
  assert.deepEqual([w.asking, w.theirs, w.kept, did], [false, 8, [], [null, 0.12, 'busy']]);
  const { at } = queue.put(0.1, 70);
  assert.deepEqual([+(at - 70).toFixed(2), queue.holes], [0.4, 0]);
  assert.ok(queue.need < 0.01);
});
test('what nobody can hear now is not kept, to be told all at once later', () => {
  const played = [], ctx = { state: 'interrupted' }, w = { on: true, theirs: 7, speaker: { play: (p) => played.push(p) }, g: { sound: { ctx } } };
  Object.setPrototypeOf(w, Wireless.prototype);
  w.sound('a'), (ctx.state = 'running'), w.sound('b');
  assert.deepEqual(played, ['b']);
});
test('the finer copy goes out only if the city asks for it, and never at the cost of what the others hear', () => {
  const sent = [], line = { waiting: 0, send: (b) => sent.push(b) }, w = { on: true, seat: { number: 3, line }, show() {}, g: { hud: {} } };
  Object.setPrototypeOf(w, Wireless.prototype);
  const begin = (fine) => (Object.assign(w, { asking: true, kept: [['a', 'A'], ['b', 'B']] }), w.hear({ t: 'air', licence: 3, ...(fine && { fine }) }), sent.splice(0).join(''));
  assert.equal(begin(false), 'ab');
  assert.equal(begin(true), 'aAbB');
  line.waiting = 20_000, w.send(['c', 'C']);
  line.waiting = 0, w.send(['d', 'D']); // half of it is of no use to anybody
  assert.equal(sent.splice(0).join(''), 'cd');
  assert.equal(begin(true), 'aAbB');
});
test('who is thanked sees it shine, gets half a star on their worst ride and hears it', async () => {
  const { Fares } = await import('./fares.js'), { Licence } = await import('./licence.js');
  const did = [], span = { append: (b) => did.push(b.textContent) }, hud = { to: { firstChild: span, classList: { add: (c) => did.push(c) } }, toast: (text) => did.push(text), stats: (f) => did.push(f.rating) };
  const fares = Object.assign(Object.create(Fares.prototype), { stars: [5, 1, 4, 1.5], g: { hud }, save: () => did.push('saved') }), real = globalThis.document;
  const w = Object.assign(Object.create(Wireless.prototype), { show() {}, g: { hud, fares, sound: { cash: () => did.push('sound') }, record: { note: (...n) => did.push(n) } } });
  const seat = Object.assign(Object.create(Licence.prototype), { extra: w, more() {}, g: {} });
  globalThis.document = { createElement: () => ({}) };
  try {
    seat.hear({ t: 'set', licences: 20, radio: 1 });
    assert.deepEqual(did, []);
    seat.hear({ t: 'set', licences: 20, radio: 1, thanks: true });
    assert.deepEqual([fares.stars, did.splice(0)], [[5, 1.5, 4, 1.5], ['saved', 3, 'Ευχαριστούμε που μιλάτε με τους συναδέλφους ταρίφες.', 'thanks', '+½ αστέρι', 'sound', ['thanks', { stars: 0.5, rating: 3 }]]]);
    fares.stars = [1, ...Array(29).fill(5), 4.9]; // the first one is not kept any more
    seat.hear({ t: 'set', licences: 20, radio: 1, thanks: true });
    assert.deepEqual([fares.stars[0], fares.stars.at(-1)], [1, 5]);
    did.length = 0, seat.hear({ t: 'set', licences: 20, radio: 1, thanks: true });
    assert.deepEqual(did, ['Ευχαριστούμε που μιλάτε με τους συναδέλφους ταρίφες.', 'thanks', 'sound', ['thanks', { stars: 0, rating: +fares.rating.toFixed(2) }]], 'nothing to add: only a good word');
  } finally {
    globalThis.document = real;
  }
});
test('who tells of the street first reads how many have heard it, and gets a whole star', async () => {
  const { Fares } = await import('./fares.js'), { Licence } = await import('./licence.js');
  const did = [], hud = { to: { firstChild: { append: (b) => did.push(b.textContent) }, classList: { add() {} } }, toast: (text) => did.push(text), stats() {} }, map = {};
  const fares = Object.assign(Object.create(Fares.prototype), { stars: [5, 1, 4, 5], g: { hud }, save() {} }), real = globalThis.document;
  const w = Object.assign(Object.create(Wireless.prototype), { show() {}, nudge: { star: () => true }, g: { hud, map, fares, sound: { cash() {} }, record: { note: (...n) => did.push(n) } } });
  const seat = Object.assign(Object.create(Licence.prototype), { extra: w, more() {}, g: {} }), say = (more) => (seat.hear({ t: 'set', licences: 20, radio: 1, ...more }), did.splice(0));
  globalThis.document = { createElement: () => ({}) };
  try {
    assert.deepEqual(say({ told: { what: 'check', ears: 12 } }), ['Το είπατε σε 12 συναδέλφους.', '+1 αστέρι', ['told', { what: 'check', stars: 1, asked: true, rating: 4 }]]);
    assert.deepEqual(fares.stars, [5, 2, 4, 5]);
    fares.stars = [5, 4.5], say({ told: { what: 'jam', ears: 1 } }), assert.deepEqual(fares.stars, [5, 5]);
    assert.deepEqual(say({ told: { what: 'jam', ears: 1 } }), ['Το είπατε σε έναν συνάδελφο.', ['told', { what: 'jam', stars: 0, asked: true, rating: 5 }]]);
    say({ marks: [{ id: 'check 1' }] }), assert.equal(map.marks.length, 1);
    say({ ears: 3 }), assert.equal(map.marks.length, 1);
    say({ marks: null }), assert.equal(map.marks, null);
  } finally {
    globalThis.document = real;
  }
});
test('on a phone that is held upright the button names the street only if there is room before the pedals', () => {
  const was = [globalThis.innerWidth, globalThis.innerHeight], at = (w, h, where, touch = {}) => (([globalThis.innerWidth, globalThis.innerHeight] = [w, h]), asks({ head: 'Πορεία', where }, touch));
  assert.deepEqual([at(390, 844, 'στη Σταδίου'), at(390, 844, 'στην Πανεπιστημίου'), at(320, 568, 'στη Σταδίου'), at(844, 390, 'στην Πανεπιστημίου'), at(390, 844, 'στην Πανεπιστημίου', false)], ['Πορεία στη Σταδίου;', 'Πορεία;', 'Πορεία;', 'Πορεία στην Πανεπιστημίου;', 'Πορεία στην Πανεπιστημίου;']);
  [globalThis.innerWidth, globalThis.innerHeight] = was;
});
test('while it is worth a star the button says so, covers ✕, and ✕ comes back asleep', async () => {
  const wide = [], parts = {}, part = (q) => (parts[q] ??= {}), e = { offsetWidth: 170, dataset: {}, style: { setProperty: (name, v) => wide.push(name + ' ' + v) }, querySelector: part }, fares = { done: 1, lacks: true };
  const w = Object.setPrototypeOf({ e, on: true, nudge: {}, key: { offsetWidth: 120, querySelector: part }, hush() {}, seat: { ears: 12, air() {} }, g: { fares } }, Wireless.prototype);
  w.show(), (w.nudge.lit = { head: 'Μπλόκο', where: 'στην Αθηνάς' }), w.show(), (w.key.offsetWidth = 210);
  assert.deepEqual([e.dataset.now, parts.span.textContent, parts.small.textContent, parts['.off'].hidden, wide.splice(0)], ['lit', 'Μπλόκο στην Αθηνάς;', 'Πείτε το: +1 αστέρι', true, ['--row 170px', '--wide 120px']]);
  fares.lacks = false, w.show(), assert.equal(parts.small.textContent, 'Πείτε το στους άλλους');
  w.theirs = 7, w.show(), assert.deepEqual([e.dataset.now, wide], ['theirs', []]);
  w.theirs = null, w.show(), (w.mine = 1), (w.nudge.lit = null), w.show(), assert.deepEqual(wide, ['--wide 210px'], 'as wide as it was under the finger');
  w.mine = false, w.show(), assert.deepEqual([e.dataset.now, parts['.off'].hidden, parts['.off'].disabled], ['free', false, true]);
  await new Promise((ok) => setTimeout(ok, 1250)), assert.equal(parts['.off'].disabled, false);
});
test('an admin is «Κέντρο» wherever the number of a cab would be, and cannot be muted', () => {
  const look = (theirs) => {
    const parts = {}, part = (q) => (parts[q] ??= {}), w = { e: { dataset: {}, querySelector: part }, on: true, theirs, key: { querySelector: part }, hush() {}, seat: { air() {} }, g: { fares: { done: 1 } } };
    Object.setPrototypeOf(w, Wireless.prototype);
    w.show();
    return [parts.span.textContent, parts['.mute'].hidden, w.waiting.live];
  };
  assert.deepEqual(look(7), ['Ταξί 7', false, 'Μιλάει το ταξί 7']);
  assert.deepEqual(look(BASE), ['Κέντρο', true, 'Μιλάει το κέντρο']);
});
test('the button says how many would hear it, and nothing as long as nobody knows', () => {
  const look = (ears, more = {}) => {
    const parts = {}, part = (q) => (parts[q] ??= {}), w = { e: { dataset: {}, querySelector: part }, on: true, key: { querySelector: part }, hush() {}, seat: { ears, number: 23, air() {} }, g: { fares: { done: 1 } }, ...more };
    Object.setPrototypeOf(w, Wireless.prototype);
    w.show();
    return [parts.span.textContent, parts.small.textContent].join('|');
  };
  assert.deepEqual([null, 0, 1, 12].map((n) => look(n)), ['ταξί 23', 'ταξί 23 · κανείς άλλος', 'ταξί 23 · 1 ακούει', 'ταξί 23 · 12 ακούν'].map((s) => `Ασύρματος|${s}`)); // and which cab they are, for whoever wants to find them
  assert.deepEqual([null, 0, 12].map((n) => look(n, { on: false, asked: true })), ['κλειστός', 'κλειστός', 'κλειστός · 12 ακούν'].map((s) => `Ασύρματος|${s}`)); // whoever has never opened it does not wait to hear something
  assert.deepEqual([look(12, { theirs: 7 }), look(12, { on: false, g: { touch: {}, fares: { done: 1 } } })], ['Ταξί 7|', 'Ασύρματος|']); // but not beside the number of a cab, nor when it is closed
  assert.deepEqual([null, 0, 1, 12].map((n) => look(n, { mine: 1 })), ['στον αέρα', 'στον αέρα', 'σας ακούει 1', 'σας ακούν 12'].map((s) => `Είστε το ταξί 23|${s}`));
});
test('the button stays as wide as it was when somebody comes on: a finger on its way there finds neither ✕ nor «Σίγαση»', () => {
  const wide = [], part = () => ({}), e = { dataset: {}, style: { setProperty: (name, v) => wide.push(name + ' ' + v) }, querySelector: part };
  const w = Object.setPrototypeOf({ e, on: true, key: { offsetWidth: 123, querySelector: part }, hush() {}, seat: { ears: 12, air() {} }, g: { fares: { done: 1 } } }, Wireless.prototype);
  w.show(), w.show();
  assert.deepEqual(wide, []);
  w.theirs = 7, w.show(), (w.key.offsetWidth = 94), w.show();
  assert.deepEqual(wide, ['--wide 123px']);
});
test('«Σίγαση» asks once more, and forgets it when somebody else speaks', () => {
  const said = [], parts = {}, part = (q) => (parts[q] ??= {}), text = () => parts['.mute'].textContent;
  const w = Object.setPrototypeOf({ e: { dataset: {}, style: { setProperty() {} }, querySelector: part }, on: true, theirs: 7, key: { querySelector: part }, hush() {}, seat: { air() {}, line: { say: (m) => said.push(m) } }, g: { fares: { done: 1 }, record: { use() {} }, hud: { toast() {} } } }, Wireless.prototype);
  w.show(), assert.equal(text(), 'Σίγαση');
  w.mute(), assert.deepEqual([text(), said], ['Σίγαση στο 7;', []]);
  w.theirs = null, w.show(), (w.theirs = 7), w.show(), assert.equal(text(), 'Σίγαση');
  w.mute(), (w.theirs = 9), w.show(), w.mute(), assert.deepEqual([text(), said], ['Σίγαση στο 9;', []]);
  w.mute(), assert.deepEqual([said, w.theirs], [[{ t: 'mute', licence: 9, on: true }], null]);
});
test('whoever has closed it can open it again, with thumbs too', () => {
  const look = (touch, on, asked, done) => {
    const parts = {}, part = (q) => (parts[q] ??= {}), e = { dataset: {}, querySelector: part }, w = { e, on, asked, key: { querySelector: part }, hush() {}, seat: { air() {} }, g: { touch, fares: { done } } };
    Object.setPrototypeOf(w, Wireless.prototype);
    w.show();
    return [!e.hidden, !parts['.off'].hidden, w.key.ariaLabel];
  };
  assert.deepEqual(look({}, false, false, 0), [true, false, 'Ανοίξτε τον ασύρματο']);
  assert.equal(look(null, false, false, 3)[0], false); // at a keyboard it is L
  assert.deepEqual(look({}, true, false, 0), [true, true, null]);
  assert.deepEqual([look({}, false, true, 0)[0], look({}, false, true, 1)[0]], [false, true]); // before the first fare nothing of it is there
});
test('no key does two things: the wireless listens for its own, beside those of the game', () => {
  const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8'), codes = (text) => new Set([...text.matchAll(/code === '(\w+)'/g)].map((m) => m[1]));
  const game = codes(read('../main.js')), ours = codes(read('./wireless.js'));
  assert.ok(game.has('KeyX') && ours.has('KeyC'));
  assert.deepEqual([...ours].filter((c) => game.has(c)), []);
  const said = [...KEYS.flatMap(([k]) => k.split(' ')), ...[...read('./wireless.js').matchAll(/<span><kbd>(\w)<\/kbd>/g)].map((m) => m[1])];
  assert.deepEqual(said.filter((k, i) => said.indexOf(k) !== i), [], 'nor is it twice in the list');
});
test('the page before the first word promises nothing about recording: an admin may have what is said written down', () => {
  const page = (touch) => Object.setPrototypeOf({ g: { touch } }, Wireless.prototype).page.says.join(' ');
  for (const touch of [null, {}]) assert.match(page(touch), /ζωντανά/), assert.doesNotMatch(page(touch), /ηχογραφ|κείμενο|AI/);
});
test('a strike says for how long, what it was for and what the next one brings', () => {
  const said = [], signs = [], w = { drop() {}, scold: (text) => signs.push(text), g: { record: { use() {} }, hud: { toast: (text) => said.push(text) } } };
  w.hear = Wireless.prototype.hear;
  for (const [secs, next] of [[300, 3600], [3600, 86400], [86400, 86400]]) w.hear({ t: 'quiet', secs, next, kind: 'attack' });
  assert.deepEqual([signs, said], [[
    'Για 5 λεπτά ακούτε τον ασύρματο, αλλά δεν μιλάτε. Λόγος: επίθεση σε άλλον παίκτη. Την επόμενη φορά: μία ώρα.',
    'Για μία ώρα ακούτε τον ασύρματο, αλλά δεν μιλάτε. Λόγος: επίθεση σε άλλον παίκτη. Την επόμενη φορά: 24 ώρες.',
    'Για 24 ώρες ακούτε τον ασύρματο, αλλά δεν μιλάτε. Λόγος: επίθεση σε άλλον παίκτη.',
  ], []]);
  const kinds = readFileSync(new URL('../../lib/talk/referee.ts', import.meta.url), 'utf8').match(/enum: \['none', ([^\]]+)\]/)[1].match(/\w+/g);
  for (const kind of kinds) signs.length = 0, w.hear({ t: 'quiet', secs: 300, next: 3600, kind }), assert.match(signs[0], /Λόγος: [α-ωά-ώ ]+\. Την/, kind); // each one that the referee knows has its word here
  w.hear({ t: 'quiet', secs: 7 * 86400 }), w.hear({ t: 'quiet', secs: 86400 }), w.hear({ t: 'quiet', secs: 600 });
  assert.deepEqual(said.map((s) => s.match(/για ([^.]+)\./)[1]), ['7 μέρες', '24 ώρες', '10 λεπτά']);
  w.hear({ t: 'quiet', secs: 600, mutes: true });
  assert.match(said.pop(), /^Δέκα συνάδελφοι .* για 10 λεπτά\. Ακούτε/); // or they look for what they have said wrong
  w.hear({ t: 'quiet', secs: 70 * 365 * 86400 });
  assert.match(said.pop(), /ασύρματο\. Ακούτε/); // for good: nobody counts the days
  w.sign = {}, w.hear({ t: 'quiet', secs: 7 * 86400 });
  assert.equal(said.length, 3); // the sign says it already
});
