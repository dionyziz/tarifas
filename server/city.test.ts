import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type Cab, City, FLAG, T, telling, type ToPlayer, type Word } from './city';
import { FREE, LAST } from '../lib/settings';
import type { Spoken } from '../lib/moderate';
import { SPAWNS, spawn } from './spawns';
import { FLAG as PALM } from '../src/actors/others.js';
import { BASE } from '../src/game/wire.js';

/** A city with a clock we turn by hand. got: everything it told each player. */
function open(licences = 2, from = 0, ready = true, more: Partial<ConstructorParameters<typeof City>[0]> = {}) {
  let t = from;
  const got: Record<string, ToPlayer[]> = {}, hung: string[] = [], heard: string[] = [], out: (ToPlayer | Uint8Array)[] = [], spoken: Spoken[] = [];
  const city = new City({
    now: () => t, send: (id, m) => void (got[id] ??= []).push(m), close: (id) => void hung.push(id), chance: () => 0, sound: (ids) => void heard.push(ids.join('')), outside: (m) => void out.push(m), spoke: (what) => void spoken.push(what),
    seal: (what, id) => `${what}|${id}`, open: (k, id) => (k.endsWith(`|${id}`) ? k.slice(0, k.lastIndexOf('|')) : null), ...more,
  }, { licences, radio: 0, moderate: false, quiet: {} });
  const wait = (secs: number) => { for (let i = 0; i < secs; i++) (t += 1000), city.tick(); };
  if (ready) wait(T.grace / 1000);
  const last = <K extends ToPlayer['t']>(id: string, k: K) => got[id]?.findLast((m) => m.t === k) as Extract<ToPlayer, { t: K }> | undefined;
  return { city, got, hung, heard, out, spoken, wait, skip: (ms: number) => (t += ms), last, state: (id: string) => city.people.get(id)?.state, drive: (...ids: string[]) => ids.forEach((id) => (city.join(id), city.take(id))), get t() { return t; } };
}

test('whoever comes to a full city waits, and gets the first licence that comes free', () => {
  const c = open();
  c.drive('a', 'b');
  c.city.join('c'), c.city.join('d'), c.wait(1);
  assert.deepEqual([c.last('c', 'wait'), c.last('d', 'wait')], [{ t: 'wait', place: 1, of: 2 }, { t: 'wait', place: 2, of: 2 }]);
  c.city.leave('a');
  assert.deepEqual(c.last('c', 'offer'), { t: 'offer', licence: 1, secs: 45, spawn: SPAWNS[0] }); // d wants it too
  assert.deepEqual(c.last('d', 'wait'), { t: 'wait', place: 1, of: 1 });
  c.city.take('c');
  assert.equal(c.last('c', 'seat')?.licence, 1);
});
test('an offer runs out only while somebody else waits', () => {
  const c = open(1);
  c.city.join('a');
  assert.equal(c.last('a', 'offer')?.secs, null);
  c.wait(200);
  assert.equal(c.state('a'), 'offer');
  c.city.join('b');
  assert.equal(c.last('a', 'offer')?.secs, 45); // the 45 seconds start now, not 200 seconds ago
  c.wait(44);
  assert.equal(c.state('a'), 'offer');
  c.wait(2);
  assert.deepEqual([c.last('a', 'out')?.why, c.state('b')], ['late', 'offer']);
  c.city.leave('b'), c.city.join('e');
  c.wait(301);
  assert.equal(c.last('e', 'out')?.why, 'late'); // not for ever either
});
test('nobody is put out for having driven long, only for being away while others wait', () => {
  const c = open(1);
  c.drive('a');
  c.city.join('b');
  for (let i = 0; i < 6 * 60; i++) c.wait(60), c.city.alive('a'); // six hours
  assert.equal(c.state('a'), 'drive');
  c.wait(181);
  assert.equal(c.last('a', 'warn')?.secs, 30);
  c.city.alive('a');
  assert.equal(c.last('a', 'warn')?.secs, null);
  c.wait(181 + 31);
  assert.deepEqual([c.last('a', 'out')?.why, c.state('b')], ['idle', 'offer']);
});
test('with nobody waiting an idle driver stays, and a warning is taken back when the queue empties', () => {
  const c = open(1);
  c.drive('a');
  c.wait(3600);
  assert.equal(c.state('a'), 'drive');
  c.city.join('b'), c.wait(1);
  assert.equal(c.last('a', 'warn')?.secs, 30);
  c.city.leave('b'), c.wait(1);
  assert.equal(c.last('a', 'warn')?.secs, null);
});
test('a lost connection keeps its place for a minute', () => {
  const c = open(1);
  c.drive('a');
  c.city.at('a', [80, 45, 1, 3, 0, c.t]);
  c.city.join('b'), c.city.join('c');
  c.city.lost('a'), c.wait(50);
  assert.deepEqual(c.city.cabs(), []); // the others do not see it meanwhile
  c.city.join('a');
  assert.deepEqual(c.last('a', 'back'), { t: 'back', licence: 1, at: [80, 45, 1, 3, 0] });
  c.city.lost('b'), c.city.leave('a');
  assert.equal(c.state('c'), 'offer'); // nobody can be offered anything on a dead line
  c.city.join('b');
  assert.equal(c.last('b', 'wait')?.place, 1);
  c.city.lost('c'), c.wait(62);
  assert.equal(c.state('b'), 'offer');
});
test('a phone that sleeps keeps its place in the queue for ten minutes, and nobody waits for it', () => {
  const c = open(1);
  c.drive('a');
  c.city.join('b'), c.city.join('c'), c.city.join('d'), c.wait(1);
  c.city.lost('b'), c.wait(30);
  assert.equal(c.last('c', 'wait')?.place, 2); // may be back in a moment
  c.wait(31);
  assert.deepEqual([c.last('c', 'wait'), c.last('d', 'wait')], [{ t: 'wait', place: 1, of: 2 }, { t: 'wait', place: 2, of: 2 }]);
  assert.equal(c.city.counts.waiting, 2);
  c.city.leave('a');
  assert.equal(c.state('c'), 'offer');
  c.city.take('c');
  for (let i = 0; i < 4; i++) c.wait(100), c.city.alive('c');
  c.city.join('b');
  assert.deepEqual([c.last('b', 'wait')?.place, c.last('d', 'wait')?.place], [1, 2]);
  c.city.lost('b'), c.wait(601);
  assert.equal(c.state('b'), undefined);
});
test('an offer to somebody who is gone passes on after ten seconds, and they are first when they come back', () => {
  const c = open(1);
  c.drive('a');
  c.city.join('b'), c.city.join('c');
  c.city.leave('a');
  assert.equal(c.state('b'), 'offer');
  c.city.lost('b'), c.wait(5);
  assert.equal(c.state('b'), 'offer'); // has only loaded the page again
  c.wait(6);
  assert.deepEqual([c.state('b'), c.state('c')], ['wait', 'offer']);
  c.city.join('d'), c.city.join('b');
  assert.deepEqual([c.last('b', 'wait')?.place, c.last('d', 'wait')?.place], [1, 2]);
});
test('hundreds who come at once are not news for each other every time', () => {
  const c = open(1);
  c.drive('a');
  c.city.shifts = Array.from({ length: 300 }, (_, i) => 5 + (i % 40));
  for (let i = 0; i < 400; i++) c.city.join('p' + i);
  c.wait(1);
  const words = Object.values(c.got).flat().filter((m) => m.t === 'wait').length;
  assert.ok(words <= 3 * 400, `${words} for 400 people`);
  assert.deepEqual([c.last('p0', 'wait')?.of, c.last('p399', 'wait')?.place], [400, 400]);
});
test('a restart loses nobody and lets nobody past the queue', () => {
  const c = open();
  c.drive('a', 'b');
  c.wait(5), c.city.join('c'), c.wait(5), c.city.join('d'), c.wait(100);
  const tickets = Object.fromEntries(['a', 'b', 'c', 'd'].map((id) => [id, c.last(id, 'ticket')!.ticket]));
  const n = open(2, c.t + 4000, false);
  n.city.join('new');
  n.wait(3);
  n.city.join('d', tickets.d), n.city.join('b', tickets.b), n.city.join('c', tickets.c), n.city.join('a', tickets.a);
  assert.deepEqual([n.last('a', 'back')?.licence, n.last('b', 'back')?.licence], [1, 2]);
  assert.deepEqual(['c', 'd', 'new'].map((id) => n.last(id, 'wait')?.place), [1, 2, 3]);
  n.wait(30);
  assert.deepEqual(n.city.counts, { licences: 2, driving: 2, offered: 0, waiting: 3 });
});
test('an offer that nobody has answered yet survives a restart as well', () => {
  const c = open(1);
  c.city.join('a'), c.city.join('b'), c.wait(1);
  const n = open(1, c.t + 2000, false);
  n.city.join('b', c.last('b', 'ticket')!.ticket), n.city.join('a', c.last('a', 'ticket')!.ticket);
  assert.deepEqual([n.last('a', 'offer'), n.last('b', 'wait')?.place], [{ t: 'offer', licence: 1, secs: 45, spawn: SPAWNS[0] }, 1]);
  n.city.take('a');
  assert.equal(n.last('a', 'seat')?.licence, 1);
});
test('after a restart whoever is late still has their place in the queue, and their licence if nobody else has it', () => {
  const c = open(3);
  c.drive('a', 'b', 'e');
  c.wait(5), c.city.join('c'), c.wait(5), c.city.join('d'), c.wait(60);
  const k = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((id) => [id, c.last(id, 'ticket')!.ticket])), n = open(3, c.t + 2000, false);
  n.city.join('a', k.a), n.city.join('d', k.d), n.city.join('new');
  n.wait(25); // the licences of b and e are given out: to d and to the new one
  assert.deepEqual([n.state('d'), n.state('new'), n.city.counts.driving], ['offer', 'offer', 1]);
  for (const id of ['x', 'y']) n.wait(1), n.city.join(id);
  n.city.join('b', k.b); // is too late for the licence, but comes before all who are new
  assert.deepEqual(['b', 'x', 'y'].map((id) => n.last(id, 'wait')?.place), [1, 2, 3]);
  n.city.take('d'), n.city.take('new'), n.wait(120);
  n.city.join('c', k.c); // a phone that slept through it all
  assert.ok(n.last('c', 'wait')!.place < n.last('y', 'wait')!.place);
  n.city.leave('c'), n.city.join('c', k.c); // the same ticket again
  assert.equal(n.last('c', 'wait')!.place, n.city.counts.waiting);
  const m = open(3, c.t + 2000, false);
  m.city.join('a', k.a), m.wait(25), m.city.join('e', k.e); // nobody else wants it
  assert.equal(m.last('e', 'back')?.licence, 3);
  m.wait(60), m.city.join('b', k.b);
  assert.deepEqual([m.last('b', 'back'), m.state('b')], [undefined, 'offer']);
});
test('a ticket is worth nothing later, for somebody else, or in the life of the server that gave it', () => {
  const c = open(1);
  c.drive('a'), c.wait(70);
  const k = c.last('a', 'ticket')!.ticket;
  const late = open(1, c.t + 1000);
  late.city.join('z'), late.city.join('a', k);
  assert.equal(late.state('a'), 'wait');
  const other = open(1, c.t + 1000, false);
  other.city.join('thief', k);
  assert.equal(other.state('thief'), 'wait');
  const old = open(1, c.t + T.ticket + 60_000, false);
  old.city.join('a', k);
  assert.equal(old.state('a'), 'wait');
});
test('fewer licences throw nobody out', () => {
  const c = open(3);
  c.drive('a', 'b', 'c');
  c.city.join('d');
  c.city.change({ licences: 1, radio: 0, moderate: false, quiet: {} });
  c.city.leave('a'), c.city.leave('b');
  assert.deepEqual(c.city.counts, { licences: 1, driving: 1, offered: 0, waiting: 1 });
  c.city.leave('c');
  assert.equal(c.state('d'), 'offer');
});
const DAY = 86400_000;
test('whoever has paid is in at once, and takes nothing from those who wait', () => {
  const c = open(1), until = c.t + DAY;
  c.drive('a');
  c.city.join('b'), c.city.join('p', undefined, { until, which: 'x' });
  assert.deepEqual([c.last('p', 'offer')?.licence, c.last('p', 'offer')?.until, c.last('p', 'offer')?.secs], [21, until, null]); // nobody else can have number 21
  c.city.take('p');
  assert.equal(c.last('b', 'wait')?.place, 1);
  c.city.leave('a');
  assert.deepEqual([c.state('b'), c.last('b', 'offer')?.licence], ['offer', 1]);
  c.city.take('b'), c.city.join('d'), c.city.leave('p');
  assert.equal(c.state('d'), 'wait'); // nor does it go to the queue afterwards
});
test('a city for those with a pass alone lets nobody else in, says so to whoever waits, and opens for them when an admin says so', () => {
  const c = open(3), rules = { licences: 3, radio: 0, moderate: false, quiet: {} }, paid = { until: c.t + 90_000, which: 'x' };
  c.city.change({ ...rules, members: true });
  c.city.join('a'), c.city.join('p', undefined, paid), c.city.join('b'), c.wait(20);
  assert.deepEqual([c.state('a'), c.state('b'), c.last('a', 'wait'), c.last('b', 'wait')], ['wait', 'wait', { t: 'wait', place: 1, of: 2, pass: true }, { t: 'wait', place: 2, of: 2, pass: true }]); // and nobody guesses how long it will take
  assert.deepEqual([c.state('p'), c.last('p', 'offer')?.secs, c.city.counts.licences], ['offer', null, 0]); // nobody is after their number
  c.city.take('p'), c.wait(100); // the pass is over at the wheel: they drive on, as everywhere
  for (let i = 0; i < 10; i++) c.wait(60), c.city.alive('p');
  assert.deepEqual([c.state('p'), c.last('p', 'warn'), c.state('a')], ['drive', undefined, 'wait']);
  c.wait(400); // and may even be away: nobody else can have the cab
  assert.equal(c.state('p'), 'drive');
  c.city.change(rules); // open for everybody: p is one of the three now
  assert.deepEqual([c.state('a'), c.state('b'), c.last('a', 'offer')?.licence, c.city.counts.licences], ['offer', 'offer', 1, 3]);
  c.city.join('d'), c.wait(1);
  assert.deepEqual(c.last('d', 'wait'), { t: 'wait', place: 1, of: 1 });
});
test('whoever has paid is never put out for being away', () => {
  const c = open(1), paid = { until: c.t + DAY, which: 'x' };
  c.drive('a');
  c.city.join('p', undefined, paid);
  c.city.take('p'), c.city.join('b'), c.city.join('q', undefined, { until: c.t + DAY, which: 'y' }), c.city.take('q');
  c.wait(3600);
  assert.deepEqual([c.state('p'), c.state('q'), c.last('p', 'warn'), c.last('a', 'out')?.why], ['drive', 'drive', undefined, 'idle']); // whoever plays for nothing is
  c.city.lost('p'), c.wait(500); // a long tunnel
  c.city.join('p', undefined, paid);
  assert.equal(c.last('p', 'back')?.licence, 21);
});
test('when passengers answer again, those with a pass who drive hear of it, and nobody else', () => {
  const c = open(2);
  c.drive('a');
  for (const id of ['p', 'q']) c.city.join(id, undefined, { until: c.t + DAY, which: id }), c.city.take(id);
  c.city.lost('q');
  c.city.anew();
  assert.deepEqual([c.last('p', 'back')?.licence, c.last('q', 'back'), c.last('a', 'back')], [21, undefined, undefined]);
});
test('after the 24 hours they drive on, in one of the free places', () => {
  const c = open(1);
  c.city.join('p', undefined, { until: c.t + 60_000, which: 'x' }), c.city.take('p');
  const backs = () => c.got.p.filter((m) => m.t === 'back').length;
  c.wait(70);
  assert.equal(backs(), 0); // who is talking has heard it first
  c.wait(30);
  assert.deepEqual([c.state('p'), backs()], ['drive', 1]); // the page is told to ask what it has now, once
  c.city.join('b'), c.city.join('d'), c.wait(1);
  assert.deepEqual([c.state('b'), c.last('b', 'wait')?.place], ['wait', 1]);
  c.wait(100); // the three minutes begin when the pass is over
  assert.equal(c.state('p'), 'drive');
  c.wait(90);
  assert.deepEqual([c.last('p', 'out')?.why, c.state('b'), c.state('d')], ['idle', 'offer', 'wait']);
});
test('whoever types in a code while driving leaves the free place to the next one', () => {
  const c = open(1);
  c.drive('a');
  c.city.join('b'), c.city.join('a', undefined, { until: c.t + DAY, which: 'x' });
  assert.deepEqual([c.last('a', 'back')?.licence, c.last('b', 'offer')?.licence], [1, 2]); // the number stays on the roof
  c.city.take('b'), c.city.join('d');
  assert.equal(c.state('d'), 'wait');
});
test('there is an end to them too, because of the machine: then whoever has paid is first in the queue', () => {
  const c = open(1);
  c.drive('a');
  for (let i = 0; i < LAST - FREE; i++) assert.ok(c.city.room), c.city.join(`p${i}`, undefined, { until: c.t + DAY, which: `x${i}` }), c.city.take(`p${i}`);
  assert.equal(c.city.room, false);
  c.city.join('b'), c.city.join('late', undefined, { until: c.t + DAY, which: 'z' });
  assert.deepEqual([c.last('late', 'wait')?.place, c.last('b', 'wait')?.place], [1, 2]);
  c.city.leave('a');
  assert.deepEqual([c.state('late'), c.last('b', 'offer')?.licence], ['wait', 1]); // the free places stay free
  c.city.leave('p7');
  assert.equal(c.last('late', 'offer')?.licence, 28);
  assert.equal(new Set([...c.city.people.values()].map((p) => p.licence)).size, LAST - FREE + 1);
});
test('with fifty free licences the numbers still go to the last one there is and no further', () => {
  const c = open(50), pass = (which: string) => ({ until: c.t + DAY, which });
  for (let i = 0; i < 60; i++) c.city.join(`f${i}`), c.city.take(`f${i}`);
  assert.deepEqual([c.city.counts.driving, c.city.counts.waiting], [50, 10]);
  for (let i = 0; i < LAST - 50; i++) assert.ok(c.city.room, `${i}`), c.city.join(`p${i}`, undefined, pass(`x${i}`)), c.city.take(`p${i}`);
  assert.equal(c.city.room, false);
  assert.deepEqual([...c.city.people.values()].filter((p) => p.state === 'drive').map((p) => p.licence).sort((a, b) => a - b), [...Array(LAST).keys()].map((i) => i + 1));
  c.city.change({ licences: 20, radio: 0, moderate: false, quiet: {} }); // throws nobody out, and those who are still there keep their numbers
  c.city.leave('f0');
  assert.deepEqual([c.city.counts.driving, c.city.room], [LAST - 1, true]);
});
test('a city for those with a pass alone holds as many of them as there are numbers', () => {
  const c = open(20);
  c.city.change({ licences: 20, radio: 0, moderate: false, quiet: {}, members: true });
  for (let i = 0; i < LAST; i++) assert.ok(c.city.room, `${i}`), c.city.join(`p${i}`, undefined, { until: c.t + DAY, which: `x${i}` }), c.city.take(`p${i}`);
  assert.equal(c.city.room, false);
  assert.equal(new Set(c.city.drivers.map((d) => d.licence)).size, LAST);
});
test('nobody pays for a place that others are about to pay for, of whom one in five does', () => {
  const c = open(1), pass = (which: string) => ({ until: c.t + DAY, which });
  for (let i = 2; i < LAST - FREE; i++) c.city.join(`p${i}`, undefined, pass(`x${i}`)), c.city.take(`p${i}`);
  const at = [...Array(10).keys()].map((i) => `a${i}`);
  assert.deepEqual([...at, 'c', 'a0'].map((id) => c.city.reserve(id)), [...at.map(() => true), false, true]);
  c.city.join('a0', undefined, pass('a')); // has paid
  assert.deepEqual([c.state('a0'), c.city.reserve('c')], ['offer', false]);
  c.city.take('a0');
  c.wait(31 * 60 + 1); // the others have thought better of it
  assert.equal(c.city.reserve('c'), true);
  c.city.join('d', undefined, pass('d')), c.city.take('d');
  assert.deepEqual([c.state('d'), c.city.reserve('e')], ['drive', false]);
});
/** What the books say of one of them, as if they had been asked just now. */
const word = (c: ReturnType<typeof open>, id: string, now: Word['now']) => new Map([[id, { was: c.city.people.get(id)!.paid!, now }]]);
test('when the money goes back, so does the licence that came with it', () => {
  const c = open(1), pass = (which: string) => ({ until: c.t + DAY, which });
  c.drive('a');
  c.city.join('b'), c.city.join('p', undefined, pass('x')), c.city.take('p'), c.city.join('q', undefined, pass('y')), c.city.take('q');
  c.city.books(['x'], word(c, 'p', 'refund'));
  assert.deepEqual([c.last('p', 'out')?.why, c.state('q'), c.state('a')], ['refund', 'drive', 'drive']);
  c.city.join('p', undefined, pass('x')); // the page still has what it was given
  assert.equal(c.last('p', 'wait')?.place, 2);
});
test('whoever has other hours left when one payment goes back drives on with those, and the page hears of it', () => {
  const c = open(1), until = c.t + DAY, more = { until: until + 2 * DAY, which: 'fine', fine: until + 2 * DAY }, backs = () => c.got.p.filter((m) => m.t === 'back').length;
  c.drive('a'), c.city.join('b');
  c.city.join('p', undefined, more), c.city.take('p');
  c.city.books([], word(c, 'p', { ...more }));
  assert.equal(backs(), 0); // nothing new
  c.city.books(['fine'], word(c, 'p', { until, which: 'plain' }));
  assert.deepEqual([c.state('p'), c.city.people.get('p')?.paid, backs(), c.last('p', 'out')], ['drive', { until, which: 'plain' }, 1, undefined]);
  c.city.at('p', [80, 45, 0, 3, 0, c.t]);
  assert.equal(c.city.cabs().find((cab) => cab[0] === 21)![5] & FLAG.fine, 0);
  c.city.books(['fine', 'other'], word(c, 'p', { until: until + 1000, which: 'plain' })); // or they have bought more meanwhile
  assert.deepEqual([c.city.people.get('p')?.paid?.until, backs()], [until + 1000, 2]);
  c.city.books(['fine', 'plain'], word(c, 'p', 'refund')); // that one as well
  assert.deepEqual([c.last('p', 'out')?.why, c.state('a'), c.state('b')], ['refund', 'drive', 'wait']);
});
test('a pass that somebody has typed in elsewhere is good there, and lets nobody stay here', () => {
  // the friend's code for a year goes to a browser with a pass of its own, so the two do not come in with the same one
  const c = open(1), year = { until: c.t + 365 * DAY, which: 'year' };
  c.drive('a'), c.city.join('b');
  c.city.join('p', undefined, year), c.city.take('p');
  c.city.join('q', undefined, { until: c.t + 366 * DAY, which: 'day' }), c.city.take('q');
  assert.deepEqual([c.state('p'), c.state('q')], ['drive', 'drive']);
  c.city.books(['year'], new Map()); // nothing is known of them: nobody loses anything by that
  assert.equal(c.state('p'), 'drive');
  const asked = word(c, 'p', 'elsewhere');
  c.city.join('p', undefined, { until: c.t + DAY, which: 'new' }); // meanwhile they have come in with another one
  c.city.books([], asked);
  assert.deepEqual([c.state('p'), c.city.people.get('p')?.paid?.which], ['drive', 'new']);
  c.city.books([], word(c, 'p', 'elsewhere'));
  assert.deepEqual([c.last('p', 'out')?.why, c.state('q')], ['elsewhere', 'drive']);
  // one that is only over is no reason to stop: they are like everybody else from then on
  const backs = () => c.got.q.filter((m) => m.t === 'back').length, before = backs();
  c.wait(400); // has not touched the wheel for a long time, which was theirs to do
  c.city.join('d'), c.city.books([], word(c, 'q', 'over'));
  assert.deepEqual([c.state('q'), c.city.people.get('q')?.paid, c.last('q', 'out'), backs() - before], ['drive', null, undefined, 1]); // and the page is told, so that it can say so and sell another one
  c.wait(60);
  assert.equal(c.state('q'), 'drive', 'the minutes that they have to move begin now');
});
test('a phone that has slept does not take the pass back from the computer that it has moved to', () => {
  const c = open(1), pass = (at?: number) => ({ until: c.t + DAY, which: 'x', ...(at && { at }) }), asleep = pass(1000);
  c.drive('a'), c.city.join('b');
  c.city.join('phone', undefined, asleep), c.city.take('phone');
  c.city.join('computer', undefined, pass(5000)), c.city.take('computer'); // they have typed the code in there
  assert.deepEqual([c.last('phone', 'out')?.why, c.state('computer')], ['elsewhere', 'drive']);
  c.city.join('phone', undefined, asleep); // it wakes up, and has heard nothing of that
  assert.deepEqual([c.state('phone'), c.city.people.get('phone')?.paid, c.state('computer')], ['wait', null, 'drive']);
  c.city.join('phone', undefined, pass(9000)); // they have typed it in there again
  assert.deepEqual([c.last('computer', 'out')?.why, c.city.people.get('phone')?.paid?.at], ['elsewhere', 9000]);
  // from pages of an older version, which do not say when they heard: whoever comes last has it, as before
  const d = open(1), old = () => ({ until: d.t + DAY, which: 'x' });
  d.city.join('p', undefined, old()), d.city.join('q', undefined, old());
  assert.deepEqual([d.last('p', 'out')?.why, !!d.city.people.get('q')?.paid], ['elsewhere', true]);
});
test('a line that is cut while the books are asked costs nobody the hours they have left', () => {
  const c = open(1), until = c.t + DAY, both = { until: until + DAY, which: 'two', at: 1000 };
  c.drive('a');
  c.city.join('p', undefined, { ...both }), c.city.take('p');
  const asked = word(c, 'p', { until, which: 'one', at: 2000 });
  c.city.lost('p'), c.city.join('p', undefined, { ...both, at: 1500 }); // back in the same moment, with the seat of before
  c.city.books(['two'], asked);
  assert.deepEqual([c.state('p'), c.last('p', 'out')], ['drive', undefined]);
  c.city.books(['two'], word(c, 'p', { until, which: 'one', at: 3000 })); // the next time
  assert.deepEqual([c.state('p'), c.city.people.get('p')?.paid?.which], ['drive', 'one']);
  // and what the books have said counts more than the seat that a page still has
  c.city.lost('p'), c.city.join('p', undefined, { until: until + 9 * DAY, which: 'three', at: 1500 });
  assert.deepEqual(c.city.people.get('p')?.paid, { until, which: 'one', at: 3000 });
});
test('a page that was opened before they had a pass does not take it away', () => {
  const c = open(1), paid = { until: c.t + DAY, which: 'x' };
  c.drive('a');
  c.city.join('p', undefined, paid), c.city.take('p');
  c.city.join('p'); // the other tab
  c.city.join('q', undefined, paid); // and the code is still in one cab only
  assert.deepEqual([c.last('p', 'out')?.why, c.state('q'), c.city.people.size], ['elsewhere', 'offer', 2]);
  c.city.take('q'), c.city.join('q');
  c.city.lost('q'), c.wait(120);
  c.city.join('q');
  assert.notEqual(c.state('q'), 'wait');
});
test('one pass is not in two cabs', () => {
  const c = open(1), paid = { until: c.t + DAY, which: 'x' };
  c.city.join('p', undefined, paid), c.city.take('p');
  c.city.join('friend', undefined, paid);
  assert.deepEqual([c.last('p', 'out')?.why, c.state('friend'), c.city.people.size], ['elsewhere', 'offer', 1]);
});
test('whoever goes to pay keeps the place for ten minutes, and after paying is in', () => {
  const c = open(1);
  c.drive('a');
  c.city.join('b'), c.city.join('d'), c.city.pay('b'), c.city.lost('b');
  c.wait(400);
  c.city.join('b'); // thought better of it
  assert.equal(c.last('b', 'wait')?.place, 1);
  c.city.pay('b'), c.city.lost('b'), c.wait(100), c.city.join('b', undefined, { until: c.t + DAY, which: 'x' });
  assert.equal(c.last('b', 'offer')?.licence, 21);
  c.city.pay('d'), c.city.lost('d'), c.wait(601);
  assert.equal(c.state('d'), undefined);
});
test('whoever pays on our own page is not offered anything behind it, and is first again when they come back', () => {
  const c = open(1);
  c.drive('a');
  c.city.join('b'), c.city.join('d'), c.city.pay('b', true), c.city.leave('a');
  assert.deepEqual([c.state('b'), c.state('d')], ['wait', 'offer']);
  c.wait(60);
  c.city.pay('b', false), c.city.leave('d');
  assert.equal(c.state('b'), 'offer');
  c.city.take('b'), c.city.join('e'), c.city.pay('e', true), c.wait(601), c.city.leave('b'); // has fallen asleep over it
  assert.equal(c.state('e'), 'offer');
});
test('whoever fell asleep at the till and drives after all has a free licence like any other, and keeps it for a minute', () => {
  const c = open(1);
  c.drive('a');
  c.city.join('b'), c.city.pay('b', true), c.wait(601), c.city.leave('a');
  c.city.take('b'), c.city.pay('b', false), c.city.join('d'); // the page tells of it too late
  assert.equal(c.state('b'), 'drive');
  c.city.lost('b'), c.wait(62);
  assert.deepEqual([c.state('b'), c.state('d')], [undefined, 'offer']);
});
test('those who never pay do not close the till for the others, and whoever has a pass needs no other place', () => {
  const c = open(1);
  for (let i = 0; i < 2000; i++) c.city.reserve(`x${i}`);
  assert.equal(c.city.reserve('p'), true);
  for (let i = 0; i < LAST - FREE; i++) c.city.join(`p${i}`, undefined, { until: c.t + DAY, which: `w${i}` });
  assert.deepEqual([c.city.reserve('q'), c.city.reserve('p0')], [false, true]);
});
test('while the radio is off nothing that is sent mentions it', () => {
  const c = open();
  c.drive('a', 'b'), c.city.join('c'), c.wait(100), c.city.leave('a');
  assert.ok(!/radio|air|talk/i.test(JSON.stringify(c.got)));
  c.city.change({ licences: 2, radio: 5, moderate: false, quiet: {} });
  assert.deepEqual(c.last('b', 'set'), { t: 'set', licences: 2, radio: 5 });
});
test('impossible jumps are not passed on, but a cab may be put back on the road', () => {
  const c = open();
  c.drive('a');
  const at = () => c.city.cabs()[0].slice(1, 3);
  c.city.at('a', [80, 45, 0, 3, 255, c.t]);
  assert.deepEqual(c.city.cabs()[0], [1, 80, 45, 0, 3, 63, 0]); // the page cannot say it is a ghost, or a finer cab
  c.city.at('a', [900, 900, 0, 0, 0, c.t]);
  assert.deepEqual(at(), [80, 45]);
  for (let i = 0; i < 9; i++) c.city.at('a', [900, 900, 0, 0, 0, c.t]);
  assert.deepEqual(at(), [900, 900]);
  for (const bad of [null, [1, 2], [NaN, 0, 0, 0, 0, 0], ['1', 2, 3, 4, 5, 6], [1e9, 0, 0, 0, 0, 0]]) c.city.at('a', bad);
  assert.deepEqual(at(), [900, 900]);
  c.wait(4);
  assert.equal(c.city.cabs()[0][5] & FLAG.idle, FLAG.idle);
});
test('a driver hears of the cabs nearby, and of all of them until we know where that driver is', () => {
  const c = open(3), who = () => c.city.nearby('a', c.city.cabs()).map((cab) => cab[0]);
  c.drive('a', 'b', 'c');
  c.city.at('b', [700, 0, 0, 0, 0, c.t]), c.city.at('c', [900, 0, 0, 0, 0, c.t]);
  assert.deepEqual(who(), [2, 3]);
  c.city.at('a', [0, 0, 0, 0, 0, c.t]);
  assert.deepEqual(who(), [1, 2]);
});
test('what is said about some of the cabs reads like any other list, also when there is none and no tram is late', () => {
  const cabs: Cab[] = [[1, 0, 0.25, -1.5, 3, 1, 40], [2, 700, 0, 0, 0, 0, 9999]], rest = { t: 'cabs', now: 5, near: true, trams: [[3, 512, 8.2, 14]] };
  for (const some of [cabs, cabs.slice(1), []]) assert.deepEqual(JSON.parse(telling(rest, cabs)(some)), { ...rest, cabs: some });
  assert.deepEqual(JSON.parse(telling({ t: 'cabs', trams: undefined }, cabs)(cabs)), { t: 'cabs', cabs });
});
test('a cab is seen by the others wherever there is a street, also at the far end of the southern suburbs', () => {
  const nodes: [number, number][] = ['map', 'south'].flatMap((of) => JSON.parse(readFileSync(new URL(`../public/${of}/graph.json`, import.meta.url), 'utf8')).nodes);
  const last = (k: 0 | 1, way: 1 | -1) => nodes.reduce((a, b) => (b[k] * way > a[k] * way ? b : a)).map((n) => Math.round(n / 10)); // the files have tenths of a metre
  for (const [x, z] of [last(0, 1), last(0, -1), last(1, 1), last(1, -1)]) {
    const c = open();
    c.drive('a', 'b');
    c.city.at('a', [x, z, 0, 0, 0, c.t]), c.city.at('b', [x + 4, z, 0, 0, 0, c.t]);
    assert.deepEqual(c.city.cabs().map((cab) => cab.slice(1, 3)), [[x, z], [x + 4, z]], `at ${x}, ${z}`);
    assert.deepEqual(c.city.drivers.map((d) => d.at), [[x, z], [x + 4, z]]);
  }
});
test('an open palm goes through to the others as it came', () => {
  const c = open();
  c.drive('a', 'b');
  c.city.at('a', [80, 45, 0, 3, PALM.palm | FLAG.ride, c.t]);
  assert.equal(c.city.cabs()[0][5], PALM.palm | FLAG.ride);
});
test('the others see a finer cab for as long as the web says, and the next city knows it too', () => {
  const c = open(), fine = () => c.city.cabs().map((cab) => !!(cab[5] & FLAG.fine)), at = () => (c.city.at('a', [80, 45, 0, 3, 0, c.t]), c.city.at('b', [90, 45, 0, 3, 64, c.t]));
  c.city.join('a', undefined, { until: c.t + 48 * 3600e3, which: 'x', fine: c.t + 60e3 }), c.city.take('a');
  c.city.join('b', undefined, { until: c.t + 48 * 3600e3, which: 'y' }), c.city.take('b');
  at();
  assert.deepEqual(fine(), [true, false]);
  const next = open();
  next.city.load(JSON.parse(JSON.stringify(c.city.save())));
  assert.deepEqual(next.city.cabs().map((cab) => cab[5] & FLAG.fine), [64, 0]);
  c.wait(61), at();
  assert.deepEqual([fine(), c.state('a')], [[false, false], 'drive']); // the hours of the other one go on
});
test('a place comes with its age, whatever the page says about the time', () => {
  const c = open(), age = (when: number) => (c.city.at('a', [80, 45, 0, 0, 0, when]), c.city.cabs()[0][6]);
  c.drive('a');
  assert.deepEqual([age(c.t - 70), age(c.t + 5000), age(c.t - 60_000), age(0)], [70, 0, 1000, 1000]);
});
test('two who are offered a cab at the same time do not start on top of each other', () => {
  const c = open(3);
  c.city.join('a'), c.city.join('b');
  assert.notDeepEqual(c.last('a', 'offer')?.spawn, c.last('b', 'offer')?.spawn);
  c.city.take('a'), c.city.join('d');
  assert.equal(new Set(['a', 'b', 'd'].map((id) => c.last(id, 'offer')?.spawn[0])).size, 3); // a has not said yet where it is
});
test('a new driver starts near somebody, but not on top of anybody', () => {
  const place = (name: string): [number, number] => { const [, x, z] = SPAWNS.find((s) => s[0] === name)!; return [x, z]; };
  assert.equal(spawn([place('Ψυρρή')], () => 0)[0], 'Ομόνοια'); // Psyrri itself is taken
  assert.notEqual(spawn([place('Ομόνοια'), place('Ομόνοια'), place('Ομόνοια'), place('Ομόνοια')], () => 0)[0], 'Ψυρρή'); // enough of them there
  assert.equal(spawn([], () => 0.999)[0], SPAWNS.at(-1)![0]);
  assert.ok(spawn(SPAWNS.map(([, x, z]) => [x, z])));
});
test('starting places are round the centre, not in it, and fill up evenly', () => {
  for (const [name, x, z] of SPAWNS) assert.ok(Math.hypot(x, z) > 700 && Math.hypot(x, z) < 2600, name);
  const cabs: [number, number][] = [], seen = new Map<string, number>();
  for (let k = 0; k < 48; k++) { const [name, x, z] = spawn(cabs, () => (k * 0.618) % 1); seen.set(name, (seen.get(name) || 0) + 1), cabs.push([x + 60 + k, z]); } // each has driven off a little when the next one comes
  assert.ok(seen.size > SPAWNS.length - 3 && Math.max(...seen.values()) < 7, [...seen].join(' '));
});
test('a whole evening: never too many, never two with the same licence, first come first served', () => {
  const c = open(20);
  let n = 0, seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, asked: string[] = [], came: string[] = [], until = new Map<string, number>();
  for (let s = 0; s < 6 * 3600; s++) {
    if (rnd() < 1 / 40) { const id = `p${n++}`; asked.push(id), c.city.join(id); }
    for (const p of [...c.city.people.values()]) {
      if (p.state === 'offer') c.city.take(p.id), came.push(p.id), until.set(p.id, s + 300 + rnd() * 2400);
      else if (p.state === 'drive') s > until.get(p.id)! ? c.city.leave(p.id) : s % 60 || c.city.alive(p.id);
    }
    c.wait(1);
    const held = [...c.city.people.values()].filter((p) => p.state !== 'wait').map((p) => p.licence);
    assert.ok(held.length <= 20 && new Set(held).size === held.length && held.every((l) => l >= 1 && l <= 20));
  }
  assert.ok(came.length > 100 && c.city.counts.waiting > 0);
  assert.deepEqual(came, asked.slice(0, came.length));
});
test('an admin sees who drives and can take a licence away, which goes to the next one', () => {
  const c = open(2), since = c.t;
  c.drive('a', 'b');
  c.city.join('d');
  c.wait(60), c.city.alive('b'), c.city.at('b', [812.345, -90.6, 1, 8.3, FLAG.ride, c.t]), c.wait(121), c.city.lost('b');
  assert.equal(c.city.drivers[1].away, false); // everybody is, for a moment, when a new version of the city takes over
  c.wait(4);
  assert.deepEqual(c.city.drivers, [{ id: 'a', licence: 1, since, at: null, h: 0, v: 0, ride: false, trip: null, idle: true, away: false, paid: false, radio: false, quiet: 0 }, { id: 'b', licence: 2, since, at: [812, -91], h: 1, v: 8.3, ride: true, trip: null, idle: false, away: true, paid: false, radio: false, quiet: 0 }]);
  c.city.out('a', 'admin');
  assert.deepEqual([c.last('a', 'out')?.why, c.last('d', 'offer')?.licence, c.city.drivers.length], ['admin', 1, 1]);
  c.city.out('nobody', 'admin'); // gone already
  assert.equal(c.city.drivers.length, 1);
});
test('an admin sees where a passenger got in and where they want to go, for as long as they are in the cab', () => {
  const c = open(2), trip = () => c.city.drivers[0].trip, at = (flags: number) => c.city.at('a', [10, 20, 0, 5, flags, c.t]), to = 'στο Θησείο';
  (c.city as unknown as { io: { street: unknown } }).io.street = (x: number, z: number) => `street at ${x} ${z}`;
  c.city.ride('a', [1, 2], [3, 4], to); // not here yet
  c.drive('a'), at(0), c.city.ride('a', [10.4, 19.6], [-1700.2, 300], to);
  assert.equal(trip(), null); // and the cab says that it is empty
  at(FLAG.ride);
  assert.deepEqual(trip(), { from: [10, 20], to: [-1700, 300], street: 'street at 10 20', name: to });
  const next = open(2);
  next.city.load(JSON.parse(JSON.stringify(c.city.save())));
  assert.deepEqual(next.city.drivers[0].trip, trip()); // a new version of the city knows it as well
  c.city.ride('a', undefined, undefined, undefined);
  assert.equal(trip(), null);
  for (const [from, to] of [[[1, 2], [3]], [['1', 2], [3, 4]], [[1, 2], [3, 1e9]], ['12', { 0: 1, 1: 2 }]]) c.city.ride('a', from, to, 'x'), assert.equal(trip(), null);
  c.city.ride('a', [1, 2], [3, 4], { no: 'name' }), assert.equal(trip()?.name, '');
  c.city.ride('a', [1, 2], [3, 4], 'x'.repeat(999)), assert.equal(trip()?.name.length, 120);
});
test('the queue is told how long it will take, and afterwards we know whether it was true', () => {
  const c = open(1), waited: unknown[] = [];
  (c.city as unknown as { io: { waited: unknown } }).io.waited = (...a: unknown[]) => waited.push(a);
  c.drive('a');
  c.city.join('b');
  assert.equal(c.last('b', 'wait')?.eta, undefined); // no past shifts to go by
  c.city.leave('b');
  c.city.shifts = Array.from({ length: 300 }, () => 8);
  c.wait(3), c.city.join('b');
  assert.deepEqual(c.last('b', 'wait')?.eta, [5, 10]);
  for (let i = 0; i < 7; i++) c.wait(60), c.city.alive('a');
  assert.deepEqual(c.last('b', 'wait')?.eta, [0, 5]);
  c.city.leave('a');
  assert.deepEqual(waited, [[1, [5, 10], 7]]);
  c.city.take('b'), c.city.leave('b'), c.city.join('e');
  assert.equal(waited.length, 1); // walked straight in
});

/** a and b drive, d waits, and all three want to hear the radio. */
function radio() {
  const c = open(3);
  c.city.change({ licences: 3, radio: 5, moderate: false, quiet: {} });
  c.drive('a', 'b', 'c');
  c.city.join('d');
  for (const id of 'abd') c.city.radio(id, true);
  return { ...c, air: (id: string) => c.last(id, 'air')?.licence };
}
const SOME = new Uint8Array(404);
/** Others who wait and listen. */
const crowd = (c: ReturnType<typeof radio>, ids: string) => { for (const id of ids) c.city.join(id), c.city.radio(id, true); };
test('one speaks at a time, to those who want to hear it, the queue included', () => {
  const c = radio();
  c.city.talk('a');
  assert.deepEqual([c.air('a'), c.air('b'), c.air('c'), c.air('d')], [1, 1, undefined, 1]); // c never asked for it
  c.city.talk('b'), c.city.sound('b', SOME), c.city.sound('a', SOME);
  assert.deepEqual([c.last('b', 'busy'), c.heard], [{ t: 'busy' }, ['bd']]);
  c.city.over('b'); // not b's to end
  assert.equal(c.air('b'), 1);
  c.city.over('a');
  assert.deepEqual([c.air('a'), c.air('d')], [null, null]);
  c.city.talk('d'), c.city.talk('c');
  assert.deepEqual([c.air('b'), c.air('d')], [null, null]); // who waits only listens, and who has it off does not speak
  c.city.talk('b');
  assert.equal(c.air('a'), 2);
  c.city.radio('b', false);
  assert.equal(c.air('a'), null); // switched it off in the middle of a sentence
});
test('who drives is told how many others would hear them, once a second at most and only if it has changed', () => {
  const c = radio(), ears = (id: string) => c.last(id, 'set')?.ears, told = () => c.got.a.filter((m) => m.t === 'set' && m.ears !== undefined).length;
  assert.equal(ears('a'), undefined);
  c.wait(1);
  assert.deepEqual([ears('a'), ears('b'), ears('c'), ears('d')], [2, 2, 3, undefined]); // c has it off, but would be heard by three. d waits, and cannot speak
  assert.deepEqual(c.last('a', 'set'), { t: 'set', licences: 3, radio: 5, ears: 2 }); // all of it: a page from before reads the rest as ever
  c.city.radio('a', false), c.wait(5);
  assert.deepEqual([ears('a'), ears('b'), told()], [2, 1, 1]); // nothing new for a
  c.city.radio('a', true), c.city.mute('b', 1, true), c.wait(1);
  assert.deepEqual([ears('a'), ears('b')], [1, 2]); // b does not hear a any more
  c.city.lost('b'), c.wait(1);
  assert.deepEqual([ears('a'), ears('c')], [1, 2]);
  c.city.join('b'), c.wait(1);
  assert.equal(ears('b'), 2); // the page may be a new one: it hears it again
  for (let i = 0; i < 4; i++) c.wait(50), c.city.alive('a'), c.city.alive('c');
  assert.equal(ears('c'), 2); // b has not touched anything for minutes, and would not answer
  (c.city as unknown as { io: { ears: unknown } }).io.ears = () => 4;
  c.wait(1);
  assert.deepEqual([ears('a'), ears('c')], [5, 6]); // and those on the menu
  const next = open(3);
  next.city.load(JSON.parse(JSON.stringify(c.city.save()))), next.city.change({ licences: 3, radio: 5, moderate: false, quiet: {} }), next.city.join('a'), next.wait(1);
  assert.equal(next.last('a', 'set')?.ears, 0); // the others are still on their way
});
test('those who only listen, from the menu, hear all of it, and are not in the city', () => {
  const c = radio(), n = c.city.people.size;
  assert.equal(c.city.speaker, null);
  c.city.talk('a');
  assert.deepEqual(c.city.speaker, { t: 'air', licence: 1 });
  c.city.sound('a', SOME), c.city.over('a');
  assert.deepEqual([c.out, c.city.speaker, c.city.people.size], [[{ t: 'air', licence: 1 }, SOME, { t: 'air', licence: null }], null, n]);
  c.city.change({ licences: 3, radio: 0, moderate: false, quiet: {} });
  c.city.talk('a'), c.city.sound('a', SOME);
  assert.equal(c.out.length, 3);
});
test('who tells of a check gets a star, and those who listen find it on their map', () => {
  const check = { id: 'check 1', what: 'check' as const, x: 0, z: 0, until: 1e9 }, mark = { id: 'check 1', what: 'check', x: 0, z: 0, licence: 1 };
  const c = open(9, 0, true, { there: (x) => (x < 40 ? [check] : []) }), on = (o: object) => c.city.change({ ...c.city.settings, radio: 1, ...o }), at = (id: string, x: number) => c.city.at(id, [x, 0, 0, 0, 0, c.t]), marks = (id: string) => c.got[id].filter((m) => m.t === 'set' && 'marks' in m).map((m) => (m as { marks: unknown }).marks);
  on({}), c.drive('a', 'b', 'c', 'd'), at('a', 0), at('b', 900), at('c', 900);
  for (const id of ['a', 'b', 'c']) c.city.radio(id, true);
  c.wait(3);
  assert.deepEqual([marks('a'), c.city.told({ id: 'a', licence: 1, at: c.t }, 'έχει μπλόκο')], [[], false], 'nobody writes down what is said: then it brings nothing');
  on({ moderate: true }), c.wait(3);
  assert.deepEqual([marks('a'), marks('b'), marks('d')], [[[]], [[]], []], 'now it does, for those who have it on');
  c.city.mute('c', 1, true), c.wait(1);
  assert.deepEqual([c.city.told({ id: 'b', licence: 2, at: c.t }, 'έχει μπλόκο'), c.city.told({ id: 'a', licence: 1, at: c.t }, 'έχει μπλόκο'), c.city.told({ id: 'a', licence: 1, at: c.t }, 'έχει μπλόκο')], [false, true, false]);
  assert.deepEqual(c.got.a.at(-1), { t: 'set', licences: 9, radio: 1, told: { what: 'check', ears: 1 } });
  c.wait(1);
  assert.deepEqual([marks('a').at(-1), marks('b').at(-1), marks('c')], [[mark], [mark], [[]]], 'whoever does not want to hear them sees nothing of it');
  const next = open(9, 0, false);
  next.city.load(JSON.parse(JSON.stringify(c.city.save()))), next.city.change(c.city.settings), next.city.join('b'), next.wait(1);
  assert.deepEqual(next.got.b.filter((m) => m.t === 'set' && 'marks' in m).at(-1), { t: 'set', licences: 9, radio: 1, marks: [mark] }, 'the next city says it anew');
  const { reports, ...old } = c.city.save();
  assert.ok(reports), open(9, 0, false).city.load(old);
  on({ moderate: true, thanks: 'off' }), c.wait(1);
  assert.deepEqual(marks('b').at(-1), null);
});
test('nobody keeps the radio: not by speaking on, by letting go without a word, or by leaving', () => {
  const c = radio();
  c.city.talk('a');
  for (let i = 0; i < 14; i++) c.city.sound('a', SOME), c.wait(1);
  assert.equal(c.air('b'), 1);
  c.city.sound('a', SOME), c.wait(1), c.city.sound('a', SOME), c.wait(1);
  assert.equal(c.air('b'), null);
  c.city.talk('a');
  assert.deepEqual(c.got.a.at(-1), { t: 'busy' }); // let others have a chance
  c.wait(2), c.city.talk('a');
  assert.equal(c.air('b'), 1);
  c.wait(2);
  assert.equal(c.air('b'), null);
  c.wait(2), c.city.talk('a'), c.city.lost('a');
  assert.equal(c.air('b'), null);
  c.city.talk('b'), c.city.leave('b');
  assert.equal(c.air('d'), null);
});
test('at the end of it the city says how uneven it came in', () => {
  const c = radio();
  c.city.talk('a'), c.wait(1); // the first word may take its time
  c.city.sound('a', SOME), c.city.sound('a', SOME), c.wait(1), c.city.sound('a', SOME), c.city.over('a');
  assert.deepEqual(c.last('b', 'air'), { t: 'air', licence: null, late: 1000 });
});
test('and when the same one speaks again it says so before the first word, also after a new version, until it has gone well for a while', () => {
  const c = radio(), says = (c: Pick<ReturnType<typeof open>, 'city' | 'wait' | 'skip' | 'last'>, gap: number) => {
    c.wait(3), c.city.talk('a');
    const m = c.last('b', 'air') as { late?: number };
    c.city.sound('a', SOME), c.skip(gap), c.city.sound('a', SOME), c.city.over('a');
    return m.late;
  };
  assert.deepEqual([says(c, 700), says(c, 100), says(c, 100)], [undefined, 700, 665]);
  c.wait(3), c.city.talk('b');
  assert.deepEqual(c.last('a', 'air'), { t: 'air', licence: 2 }); // nobody else pays for it
  c.city.over('b'), c.wait(3), c.city.talk('a'), c.city.radio('b', false), c.city.radio('b', true);
  assert.deepEqual([c.last('b', 'air'), c.city.speaker], [{ t: 'air', licence: 1, late: 632 }, { t: 'air', licence: 1, late: 632 }]); // to whoever begins to listen in the middle as well
  c.city.over('a');
  const next = open(3, c.skip(1000), false);
  next.city.load(JSON.parse(JSON.stringify(c.city.save()))), next.city.change({ licences: 3, radio: 5, moderate: false, quiet: {} });
  for (const id of ['a', 'b']) next.city.join(id), next.city.radio(id, true);
  assert.equal(says(next, 100), 600);
  for (let i = 0; i < 60; i++) says(next, 100);
  assert.equal(says(next, 1450), 100);
  assert.equal(says(next, 100), 1200); // as long as anybody waits
});
test('a blow is passed on to the cab that was hit, if it stands right there', () => {
  const c = open();
  c.drive('a', 'b');
  const at = (id: string, x: number) => c.city.at(id, [x, 0, 0, 0, 0, c.t]);
  at('a', 0), at('b', 4.7);
  c.city.bump('a', 2, [3, 0], 99);
  assert.deepEqual(c.last('b', 'bump'), { t: 'bump', licence: 1, way: [1, 0], force: 30 });
  c.city.bump('a', 2, [1, 0], 5); // too soon
  c.wait(1), at('a', 0), at('b', 14);
  c.city.bump('a', 2, [1, 0], 5), c.city.bump('a', 1, [1, 0], 5), c.city.bump('a', 2, 'x', 5), c.city.bump('a', 2, [0, 0], 5), c.city.bump('zz', 2, [1, 0], 5);
  assert.equal(c.got.b.filter((m) => m.t === 'bump').length, 1);
  assert.equal(c.last('a', 'bump'), undefined);
});
test('whoever is muted by one is not heard by that one, and by ten is off the air for ten minutes', () => {
  const c = radio();
  c.city.radio('c', true);
  c.city.mute('b', 1, true), c.city.talk('a'), c.city.sound('a', SOME);
  assert.deepEqual([c.air('b'), c.air('d'), c.heard.at(-1)], [undefined, 1, 'cd']);
  crowd(c, 'efghijk');
  for (const id of 'bbcdefghij') c.city.mute(id, 1, true); // twice the same one is one
  assert.equal(c.air('k'), 1);
  c.city.mute('k', 1, true);
  assert.deepEqual([c.last('a', 'air')?.licence, c.last('a', 'quiet')], [null, { t: 'quiet', secs: 600, mutes: true }]);
  const drive = (secs: number) => { for (let i = 0; i < secs; i += 50) c.wait(50), ['a', 'b', 'c'].forEach((id) => c.city.alive(id)); };
  drive(300), c.city.talk('a');
  assert.deepEqual(c.last('a', 'quiet'), { t: 'quiet', secs: 300, mutes: true });
  drive(350), c.city.mute('b', 1, false), c.city.talk('a');
  assert.deepEqual([c.air('a'), c.air('b')], [1, 1]);
});
test('whoever has muted somebody and left does not count any more, and nothing of it is handed on for ever', () => {
  const c = radio(), kept = () => { const { enough, quiet } = c.city.save(); return [enough.map(([whom, who]) => [whom, who.join('')]), quiet.length]; };
  c.city.radio('c', true);
  crowd(c, 'efghijk');
  for (const id of 'bcdefghij') c.city.mute(id, 1, true);
  c.city.lost('b'), c.wait(30);
  assert.deepEqual(kept(), [[['a', 'bcdefghij']], 0]); // may be back in a moment
  c.wait(31), c.city.mute('k', 1, true); // nine who are here, and one who was
  assert.deepEqual([kept(), c.last('a', 'quiet')], [[[['a', 'cdefghijk']], 0], undefined]);
  for (const id of 'cdefghijk') c.city.mute(id, 1, false);
  c.city.mute('d', 3, false), c.wait(1);
  assert.deepEqual(kept(), [[], 0]);
  c.city.join('b'), c.city.radio('b', true);
  for (const id of 'bcdefghijk') c.city.mute(id, 1, true);
  assert.deepEqual([kept(), c.last('a', 'quiet')?.secs], [[[], 1], 600]);
  c.wait(601);
  assert.deepEqual(kept(), [[], 0]);
});
test('an admin keeps somebody out of the city: at once, whatever they have paid, and until the time is over', () => {
  const c = radio(), set = { licences: 3, radio: 5, moderate: false, quiet: {} }, until = c.t + 3600_000, why = { t: 'out', why: 'admin', until };
  c.city.talk('a');
  c.city.change({ ...set, banned: { a: until, z: until } });
  assert.deepEqual([c.last('a', 'out'), c.air('b'), c.city.drivers.map((d) => d.id)], [why, null, ['b', 'c']]);
  c.city.join('a'), c.city.join('z', undefined, { until: c.t + 86400e3, which: 'p1' });
  assert.deepEqual([c.last('a', 'out'), c.last('z', 'out'), c.city.counts.waiting, c.city.reserve('z'), c.city.reserve('y')], [why, why, 0, false, true]);
  c.wait(3601), c.city.join('a'); // nobody has to let them in again
  assert.equal(c.last('a', 'offer')?.t, 'offer');
  c.city.change({ ...set, banned: { a: c.t + 3600_000 } }), c.city.change(set), c.city.join('a');
  assert.equal(c.last('a', 'offer')?.t, 'offer');
  c.city.out('b', 'admin');
  assert.deepEqual(c.last('b', 'out'), { t: 'out', why: 'admin' }); // only their licence is gone
  c.city.refuse('new', until);
  assert.deepEqual([c.last('new', 'out'), c.city.people.has('new')], [{ t: 'out', why: 'near', until }, false]); // from the address of such a one
});
test('an admin takes one driver off the air, or all of them, at once', () => {
  const c = radio();
  c.city.talk('a');
  c.city.change({ licences: 3, radio: 5, moderate: false, quiet: { a: c.t + 3600_000 } });
  assert.equal(c.air('b'), null);
  c.wait(3), c.city.talk('a');
  assert.ok(c.last('a', 'quiet')!.secs > 3000), assert.equal(c.last('a', 'quiet')!.mutes, undefined); // an admin, not the others
  c.city.talk('b');
  c.city.change({ licences: 3, radio: 0, moderate: false, quiet: {} });
  assert.deepEqual([c.air('d'), c.last('d', 'set')], [null, { t: 'set', licences: 3 }]);
  const before = JSON.stringify(c.got);
  c.city.radio('a', true), c.city.talk('a'), c.city.sound('a', SOME), c.city.mute('a', 2, true), c.city.over('a');
  assert.equal(JSON.stringify(c.got), before); // as if there had never been one
});
test('an admin speaks before everybody else, a minute at most, and nobody can mute it', () => {
  const c = radio(), air = (id: string) => c.got[id].flatMap((m) => (m.t === 'air' ? [m.licence] : []));
  c.city.change({ licences: 3, radio: 5, moderate: true, quiet: {} });
  c.city.talk('a'), c.city.sound('a', SOME);
  assert.equal(c.city.base(), 3); // a, b and d: c has it off
  assert.deepEqual([air('a'), air('b'), c.spoken.length], [[1, null, BASE], [1, null, BASE], 1]); // whoever was speaking hears that they do not any more
  assert.equal(c.city.base(), null); // another admin
  c.city.mute('a', BASE as never, true), c.city.mute('b', BASE as never, true), c.city.mute('d', BASE as never, true);
  c.city.talk('b'), c.city.sound('a', SOME), c.city.sound(BASE, SOME);
  assert.deepEqual([c.last('b', 'busy'), c.heard, c.city.voice], [{ t: 'busy' }, ['bd', 'abd'], BASE]);
  for (let i = 0; i < T.base / 1000; i++) c.city.sound(BASE, SOME), c.wait(1);
  assert.equal(c.city.voice, BASE);
  c.city.sound(BASE, SOME), c.wait(1);
  assert.deepEqual([c.city.voice, c.air('b'), c.spoken.map((s) => [s.licence, s.pieces.length])], [null, null, [[1, 1], [BASE, 62]]]); // and it is written down as well
  assert.equal(c.city.base(), 3); // at once again
  for (let i = 0; i < 700; i++) c.city.sound(BASE, SOME);
  c.city.over(BASE);
  assert.equal(c.spoken.at(-1)!.pieces.length, 610); // all of a minute
  c.city.change({ licences: 3, radio: 5, moderate: false, quiet: {} }), c.city.base(), c.city.sound(BASE, SOME), c.city.over(BASE);
  assert.equal(c.spoken.length, 3); // but only while the drivers' words are
  c.city.base();
  c.city.change({ licences: 3, radio: 0, moderate: false, quiet: {} });
  assert.deepEqual([c.city.voice, c.city.base()], [null, null]);
});
test('whoever is checked sends a finer copy too: it is written down, and nobody hears it', () => {
  const c = radio(), set = { licences: 3, radio: 5, quiet: {} }, fine = (i: number) => Uint8Array.of(0, 0, 0, 2, i), said = () => c.spoken.at(-1)!.pieces.map((p) => p.at(-1));
  const say = (n: number, finer: number) => { c.wait(3), c.city.talk('a'); for (let i = 0; i < n; i++) { c.city.sound('a', Uint8Array.of(i)); if (i < finer) c.city.sound('a', fine(50 + i)); } };
  say(2, 2);
  assert.deepEqual([c.last('b', 'air'), c.heard.length], [{ t: 'air', licence: 1 }, 2]); // not asked for
  c.city.over('a'), c.city.change({ ...set, moderate: true });
  say(3, 3);
  assert.deepEqual([c.last('a', 'air'), c.heard.length], [{ t: 'air', licence: 1, fine: true }, 5]);
  c.city.over('a');
  assert.deepEqual(said(), [50, 51, 52]);
  say(3, 2), c.city.over('a'); // the line was too thin for both
  assert.deepEqual(said(), [0, 1, 2]);
  c.wait(3), c.city.talk('a'), c.city.sound('a', fine(1)), c.city.over('a'); // only what nobody has heard
  assert.equal(c.spoken.length, 2);
});
test('while it is checked, all that somebody says goes on to be written down, and otherwise nothing', () => {
  const c = radio(), set = { licences: 3, radio: 5, quiet: {} }, say = (id: string, n: number) => { c.city.talk(id); for (let i = 0; i < n; i++) c.city.sound(id, Uint8Array.of(i)); };
  say('a', 5), c.city.over('a');
  assert.equal(c.spoken.length, 0);
  c.wait(3), say('a', 2); // in the middle of it an admin switches it on: only from their next word on
  c.city.change({ ...set, moderate: true });
  c.city.sound('a', SOME), c.city.over('a');
  assert.equal(c.spoken.length, 0);
  c.wait(3), say('a', 3), c.city.over('a');
  say('b', 1000), c.wait(T.speech / 1000 + 1); // and whoever does not let go is cut off
  c.wait(3), c.city.talk('a'), c.city.over('a'); // not a sound
  assert.deepEqual(c.spoken.map((s) => [s.id, s.licence, s.pieces.length, [...s.pieces.at(-1)!]]), [['a', 1, 3, [2]], ['b', 2, 160, [159]]]);
  c.wait(3), say('a', 3), c.city.change({ ...set, moderate: false }), c.city.over('a'); // or off
  assert.equal(c.spoken.length, 2);
});
test('something new in the game reaches everybody at once, at the wheel and in the queue, and whoever comes later when they come', () => {
  const c = open(1), u = (id: string, at: number) => ({ id, title: id, reload: false, at }), news = (id: string) => c.got[id].flatMap((m) => (m.t === 'new' ? [m.list.map((n) => [n.id, n.ago])] : []));
  c.drive('a'), c.city.join('b'), c.wait(5);
  assert.deepEqual([c.state('a'), c.state('b'), news('a'), news('b')], ['drive', 'wait', [], []]);
  const one = [u('x', c.t - 2000)];
  c.city.tell(one), assert.deepEqual([news('a'), news('b')], [[[['x', 2000]]], [[['x', 2000]]]]);
  c.city.tell([...one]), c.wait(3), assert.deepEqual([news('a').length, news('b').length], [1, 1]); // it looks every three seconds
  c.city.join('c'), assert.deepEqual(news('c'), [[['x', 5000]]]);
  c.city.tell([]), assert.deepEqual(['a', 'b', 'c'].map((id) => news(id).at(-1)), [[], [], []]); // taken back
});
test('news for one city are heard only by those whom they concern, also when it turns out later that they do', () => {
  const c = open(3), been = new Set(['a']), u = (id: string, city?: 'thessaloniki') => ({ id, title: id, reload: false, at: c.t, ...(city && { city }) }), news = (id: string) => c.got[id].flatMap((m) => (m.t === 'new' ? [m.list.map((n) => n.id)] : [])), theirs = () => { const now = new Set(been); return (id: string, n: { city?: string }) => n.city === 'thessaloniki' && now.has(id); };
  c.drive('a', 'b');
  const list = [u('s', 'thessaloniki'), u('x')];
  c.city.tell([list[1]], theirs()), c.city.tell(list, theirs());
  assert.deepEqual([news('a'), news('b')], [[['x'], ['s', 'x']], [['x']]]); // to the others nothing has happened
  c.city.join('d'), assert.deepEqual(news('d'), [['x']]);
  been.add('d'), c.city.tell(list, theirs()), c.city.tell(list, theirs());
  assert.deepEqual([news('a').length, news('b').length, news('d')], [2, 1, [['x'], ['s', 'x']]]); // the books are asked every three seconds
  c.city.tell([list[1]], theirs()), assert.deepEqual([news('a').at(-1), news('b').length], [['x'], 1]); // taken back
  c.city.tell([list[0]], theirs()), c.city.join('e'), assert.equal(news('b').at(-1)!.length, 0);
  assert.ok(!c.got.e.some((m) => m.t === 'new'));
});
