import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Nudge, T, at } from './nudge.js';

const S = 1000, MIN = 60 * S, kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
beforeEach(() => kept.clear());
/** A cab on a straight street with a check at 0, and a wireless that is on. */
function drive(more = {}) {
  let t = 1e6;
  const notes = [], shown = [], checks = new Map([[1, { id: 5, name: 'Αθηνάς', x: 0, z: 0 }]]), car = { x: -300, z: 0, v: 10 }, fares = { done: 3, hush: -1, queue: [], state: 'ride', talk: { busy: false } }, traffic = { cars: [] };
  const g = { car, fares, traffic, hud: { busy: false }, sound: { left: 0 }, tips: { wait: 0 }, record: { note: (...n) => notes.push(n) }, nav: { checks: { lines: checks }, shut: { on: [] }, called: () => 'Λεωφόρος Συγγρού', nearest: () => null } };
  const air = { g, on: true, marks: [], seat: { ears: 9 }, theirs: null, mine: false, show: () => shown.push(n.lit?.what ?? null) }, n = new Nudge(air, () => t, () => 1.8e12 + t);
  Object.assign(air, more);
  const wait = (secs, v = 0) => { for (let i = 0; i < secs * 2; i++) (t += S / 2), (car.x += v / 2), (car.v = v), n.update(); };
  const again = () => { n.met = null, (car.x = -300), wait(60, 10); }; // past it once more
  return { g, air, n, car, fares, traffic, checks, notes, shown, wait, again, pass: (ms) => void ((t += ms), n.update()) };
}

test('it says where, with the right article, or only here if there is no room or no name for it', () => {
  for (const [name, is] of [['Αθηνάς', 'στην Αθηνάς'], ['Σταδίου', 'στη Σταδίου'], ['Ερμού', 'στην Ερμού'], ['Χαλκοκονδύλη', 'στη Χαλκοκονδύλη'], ['Μπουμπουλίνας', 'στην Μπουμπουλίνας'], ['Βασιλίσσης Σοφίας', 'στη Βασ. Σοφίας'], ['Βασιλίσσης Αμαλίας', 'στην Αμαλίας'], ['Βασιλέως Γεωργίου Β΄', 'στη Βασ. Γεωργίου Β΄'], ['3ης Σεπτεμβρίου', 'στη 3ης Σεπτεμβρίου'],
    ['Ιερά Οδός', 'στην Ιερά Οδό'], ['Λεωφόρος Συγγρού', 'στη λεωφόρο Συγγρού'], ['Πλατεία Βικτωρίας', 'στην πλατεία Βικτωρίας'], ['Πατριάρχου Γρηγορίου Ε΄ της Σμύρνης', 'εδώ'], ['Kitsou Tzavella', 'εδώ'], ['', 'εδώ']]) assert.equal(at(name), is, name);
});
test('a few seconds after a check the button lights up, for a while, and not again for twenty minutes', () => {
  const d = drive();
  d.wait(33, 10); // 30 metres past it
  assert.deepEqual(d.shown, []);
  d.wait(6, 10);
  assert.deepEqual([d.shown, d.n.lit.head, d.n.lit.where, d.notes, d.g.tips.wait > 20], [['check'], 'Μπλόκο', 'στην Αθηνάς', [['nudge', { what: 'check' }]], true]);
  d.wait(T.lit / S + 1, 10), assert.deepEqual(d.shown, ['check', null]);
  d.again(), assert.equal(d.shown.length, 2);
  d.pass(20 * MIN), d.again(), assert.equal(d.shown[2], 'check');
  d.pass(26 * MIN), d.pass(S), d.again(), assert.deepEqual(d.shown, ['check', null, 'check', null], 'let pass twice in a row: no more today');
  d.pass(24 * 60 * MIN), d.again(), assert.equal(d.shown[4], 'check', 'and tomorrow again');
});
test('whoever takes it up is asked again later, and a star that nobody asked for counts as well', () => {
  const d = drive();
  d.wait(40, 10), (d.air.mine = 1), d.wait(3, 10), (d.air.mine = false);
  assert.deepEqual([d.shown, d.n.star(), d.n.star(), d.n.kept.missed], [['check', null], true, false, 0]);
  const e = drive();
  kept.clear(), e.n.star(), e.wait(60, 10), assert.deepEqual(e.shown, []);
});
test('it never talks over anybody, and only where it is of use', () => {
  for (const [why, set] of Object.entries({
    'nobody has paid yet': (d) => (d.fares.done = 0), 'nobody would hear it': (d) => (d.air.seat.ears = 0), 'nobody writes down what is said': (d) => (d.air.marks = null), 'it is off': (d) => (d.air.on = false), 'somebody speaks': (d) => (d.air.theirs = 7),
    'the passenger speaks': (d) => (d.fares.hush = 2), 'they talk to the passenger': (d) => (d.fares.talk.busy = true), 'a hint is there': (d) => (d.g.hud.busy = true), 'they may not speak': (d) => (d.n.shut = 1e9), 'a colleague has told it': (d) => (d.air.marks = [{ id: 'check 5', what: 'check' }]), 'there is none': (d) => d.checks.clear(),
  })) {
    const d = drive();
    set(d), d.wait(60, 10), assert.deepEqual(d.shown, [], why);
  }
  const d = drive();
  d.air.theirs = 7, d.wait(34, 10), (d.air.theirs = null), d.wait(8, 10), assert.deepEqual(d.shown, [], 'somebody has just spoken');
  d.wait(5, 10), assert.deepEqual(d.shown, ['check']);
  d.air.marks = [{ id: 'check 5', what: 'check' }], d.wait(1, 10), assert.deepEqual([d.shown, d.n.kept.missed ?? 0], [['check', null], 0], 'a colleague was quicker');
});
test('a jam is more than a red light, and not the queue of a check', () => {
  const jam = (cars, secs, at) => { const d = drive(); d.car.x = at, (d.traffic.cars = Array.from({ length: cars }, (_, i) => ({ x: at + i * 6, z: 0, v: 0 }))), d.wait(secs); return d; };
  assert.deepEqual([jam(5, 60, 900).shown, jam(2, 120, 900).shown, jam(5, 120, 120).shown], [[], [], []]);
  const d = jam(5, 80, 900);
  assert.deepEqual([d.shown, d.n.lit.where], [['jam'], 'στη λεωφόρο Συγγρού']);
  d.air.marks = [{ id: 'jam 1', what: 'jam', x: 1000, z: 0 }], d.wait(1), assert.deepEqual(d.shown, ['jam', null]);
});
test('a closed street is one that they have come by', () => {
  const d = drive(), edge = {}, o = { id: 8, kind: 'march', where: 'στην Εγνατία, στα Δικαστήρια', mid: { x: 0, z: 0 }, len: 100, edges: new Set([edge]) };
  d.checks.clear(), d.g.nav.shut.on.push(o), (d.g.nav.nearest = (x, z, far, ok) => (Math.abs(x) < 20 && ok(edge) ? { e: edge } : null));
  d.wait(40, 10), assert.deepEqual([d.shown, d.n.lit.id, d.n.lit.head, d.n.lit.where], [['closed'], 'closed 8', 'Πορεία', 'στην Εγνατία']);
});
