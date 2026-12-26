import assert from 'node:assert/strict';
import { test } from 'node:test';
import { momentOf } from '../src/game/clock.js';
import { Reports, type Thing, about } from './reports';
import { type Car, standing, streets, there } from './traffic';

const S = 1000, MIN = 60 * S, CHECK: Thing = { id: 'check 1', what: 'check', x: 0, z: 0, until: 1e9 };
/** A street with a check at 0, 0 and as many cars that stand as we say. */
function street(things: Thing[] = [CHECK]) {
  let t = 1e6;
  const o = { cars: 0 }, r = new Reports({ now: () => t, there: (x, z) => things.filter((c) => Math.hypot(c.x - x, c.z - z) < 40), standing: () => o.cars });
  const drive = (id: string, x: number, secs: number, v = 0) => { for (let i = 0; i < secs; i++) (t += S), r.at(id, x + v * i, 0, v); };
  return { r, o, drive, pass: (secs: number) => void (t += secs * S), say: (id: string, text: string, ago = 5, licence = id.charCodeAt(0)) => r.heard({ id, licence, at: t - ago * S }, text), get t() { return t; } };
}

test('what a line could be about, however they put it', () => {
  for (const [text, what] of [
    ['Παιδιά προσοχή, έχει μπλόκο στην Αθηνάς', ['check']], ['Μας σταματάνε για αλκοτέστ στη Ρηγίλλης', ['check']], ['Αστυνομία στην Πειραιώς', ['check']], ['ΤΡΟΧΑΙΑ στην Ερμού', ['check']],
    ['Κλειστή η Σταδίου, έχει πορεία', ['closed']], ['Έχει λαϊκή στην Καλλιδρομίου', ['closed']], ['Την έκλεισαν την Πανεπιστημίου', ['closed']],
    ['Μεγάλη κίνηση στη Συγγρού', ['jam']], ['Δεν προχωράει τίποτα εδώ', ['jam']], ['Έχω κολλήσει στην Πατησίων', ['jam']], ['Μποτιλιάρισμα στην Κηφισίας', ['jam']], ['Έχει ουρά ως την Ομόνοια', ['jam']],
    ['Έλα κολλητέ, τι κάνεις;', []], ['Τι ωραίος ουρανός σήμερα', []], ['Είμαι κουρασμένος', []], ['Καλημέρα συνάδελφοι', []], ['', []],
  ] as const) assert.deepEqual(about(text), what, text);
});
test('the first who tells of a check they have come by gets a star, once, and the others see it for as long as it lasts', () => {
  const s = street([{ ...CHECK, until: 1e6 + 5 * MIN }]);
  s.drive('a', 0, 3), s.drive('b', 0, 3), s.drive('c', 500, 3);
  assert.deepEqual([s.say('c', 'μπλόκο στην Αθηνάς'), s.say('a', 'καλημέρα σε όλους'), s.say('a', 'πορεία στη Σταδίου'), s.r.marks()], [null, null, null, []], 'who was not there, and what is not there');
  assert.deepEqual(s.say('a', 'έχει μπλόκο στην Ερμού'), { what: 'check', star: true }, 'the street they name is not asked for');
  assert.deepEqual(s.r.marks(), [{ id: 'check 1', what: 'check', x: 0, z: 0, licence: 97 }]);
  assert.deepEqual([s.say('a', 'μπλόκο'), s.say('b', 'μπλόκο')], [null, null], 'they know it already');
  assert.deepEqual([s.r.marks(new Set(['a'])), s.r.marks(new Set(['b'])).length], [[], 1], 'nor on the map of whoever does not want to hear them');
  s.pass(5 * 60);
  assert.deepEqual(s.r.marks(), []);
});
test('it can be told for two minutes after they were there, and by when they began to speak', () => {
  for (const [secs, ago, yes] of [[100, 5, true], [130, 5, false], [130, 20, true], [300, 5, false]] as const) {
    const s = street();
    s.drive('a', 0, 3), s.drive('a', 900, secs, 9);
    assert.equal(!!s.say('a', 'μπλόκο', ago), yes, `${secs} ${ago}`);
  }
  const s = street();
  s.drive('a', 900, 3), s.drive('a', 0, 3);
  assert.equal(s.say('a', 'μπλόκο', 40), null, 'they had not seen it yet');
});
test('not two stars within ten minutes, but it is on the map all the same', () => {
  const s = street([CHECK, { ...CHECK, id: 'check 2', x: 300 }, { ...CHECK, id: 'check 3', x: 600 }]);
  s.drive('a', 0, 3), assert.equal(s.say('a', 'μπλόκο')?.star, true);
  s.drive('a', 300, 3), assert.deepEqual([s.say('a', 'μπλόκο'), s.r.marks().length], [{ what: 'check', star: false }, 2]);
  s.pass(600), s.drive('a', 600, 3), assert.equal(s.say('a', 'μπλόκο')?.star, true);
});
test('a jam is a minute in one place between cars that stand, and one jam is told of once', () => {
  const s = street([]);
  s.o.cars = 6, s.drive('a', 0, 40), assert.equal(s.say('a', 'κίνηση εδώ'), null, 'a red light');
  s.drive('a', 0, 25), s.drive('b', 60, 70), assert.deepEqual([s.say('a', 'καλημέρα'), s.say('a', 'μεγάλη κίνηση στη Συγγρού')], [null, { what: 'jam', star: true }]);
  assert.deepEqual([s.say('b', 'κίνηση'), s.r.marks().map((m) => [m.what, m.x, m.licence])], [null, [['jam', 0, 97]]], 'sixty metres further it is the same one');
  s.pass(240), assert.deepEqual(s.r.marks(), []);
  const alone = street([]);
  alone.o.cars = 1, alone.drive('a', 0, 90), assert.equal(alone.say('a', 'κίνηση'), null, 'who stands at the kerb is in no jam');
  alone.o.cars = 9, alone.drive('b', 0, 90, 4), assert.equal(alone.say('b', 'κίνηση'), null, 'nor who drives');
});
test('the next city knows all of it, and one from before knew nothing', () => {
  const s = street(), next = street();
  s.drive('a', 0, 3), s.drive('b', 0, 3), s.say('a', 'μπλόκο');
  next.pass(3), next.r.load(JSON.parse(JSON.stringify(s.r.save())));
  assert.deepEqual([next.r.marks(), next.say('b', 'μπλόκο')], [s.r.marks(), null]);
  next.r.load(undefined), assert.deepEqual(next.r.marks(), []);
});
test('nothing is kept of those who have left, nor of what is long over', () => {
  const s = street([{ ...CHECK, until: 1e6 + 30 * S }]);
  s.drive('a', 0, 3), s.say('a', 'μπλόκο'), s.r.forget(() => true), assert.equal(s.r.save().told.length, 1);
  s.pass(660), s.r.forget(() => false), assert.deepEqual(s.r.save(), { been: [], stars: [], told: [] });
});
test('on the map of the city: one sees a check while cars are stopped there, and a closed street from its corners', () => {
  const nav = streets(), day = 88_000;
  nav.tell(momentOf(day, 21.5));
  const [c] = nav.checks.on, seen = there(nav, c.x + 20, c.z);
  assert.deepEqual([nav.checks.on.length > 3, seen.map((t) => [t.id, t.what, t.until]), there(nav, c.x + 80, c.z)], [true, [[`check ${c.id}`, 'check', c.to]], []]);
  nav.tell(momentOf(day, 19.9)), assert.deepEqual(there(nav, c.x, c.z), []);
  nav.tell(momentOf(day, 12));
  const [o] = nav.shut.on, end = o.at(1);
  assert.deepEqual([there(nav, end.x, end.z).map((t) => [t.id, t.what, t.until]), there(nav, end.x + 5000, end.z)], [[[`closed ${o.id}`, 'closed', o.open]], []]);
  const car = (x: number, v: number) => ({ x, z: 0, v }) as Car;
  assert.equal(standing([car(0, 0), car(30, 0.2), car(-35, 5), car(60, 0)], 0, 0), 2);
});
