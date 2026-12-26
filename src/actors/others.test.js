import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Clock, hourAt, skyAt } from '../game/clock.js';
import { BOTH } from '../game/flow.js';
import { FLAG, Others } from './others.js';

let seed = 3;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const US = { x: 0, z: 0 };

/** Another driver goes round a bend of 40 metres at 50 km/h; we hear of it through a connection that is now quick, now slow. each(c, ms, truth): every picture. */
function ride({ secs = 20, slow = () => 25 + rnd() * 40, flags = () => 0, away = false, me = US, radius = 40, speed = 14, silent = () => false }, each) {
  let ms = 0;
  const clock = new Clock(() => ms, 5000), others = new Others(clock, { len: 4.6 }), post = [], truth = (t) => ({ x: radius * Math.cos((t / 1000) * (speed / radius)), z: radius * Math.sin((t / 1000) * (speed / radius)) });
  others.start(1);
  let last = null;
  for (; ms < secs * 1000; ms++) {
    const t = ms + 5000; // the city's time
    if (ms % 100 === 0) last = { t, ...truth(t), h: (t / 1000) * (speed / radius) + Math.PI / 2 }; // the other page writes down where it is
    if (ms % 100 === 37 && !silent(ms)) post.push([ms + slow(), { now: t, cabs: [[2, last.x, last.z, last.h, speed, flags(ms), t - last.t]] }]); // and the city passes it on
    while (post.length && post[0][0] <= ms) { const [, m] = post.shift(); clock.heard(m.now), others.hear(m); }
    if (ms % 16) continue;
    clock.tick(0.016, ms);
    others.update(0.016, me, away);
    each(others.all.get(2), ms, truth(clock.frame - (others.all.get(2)?.lag || 0)), others);
  }
}

test('another cab moves smoothly and is where it was a moment ago', () => {
  let was = null, jerk = 0, off = 0, lag = 0;
  ride({}, (c, ms, truth) => {
    if (!c || ms < 3000) return void (was = null);
    if (was) jerk = Math.max(jerk, Math.abs(Math.hypot(c.x - was.x, c.z - was.z) - 14 * 0.016));
    off = Math.max(off, Math.hypot(c.x - truth.x, c.z - truth.z)), (lag = Math.max(lag, c.lag));
    was = { x: c.x, z: c.z };
  });
  assert.ok(off < 0.35, `off by ${off.toFixed(2)} m`);
  assert.ok(jerk < 0.08, `a picture ${jerk.toFixed(3)} m too long or too short`);
  assert.ok(lag < 260, `${lag.toFixed()} ms behind`);
});
test('a connection that stops for a moment throws nobody about', () => {
  let was = null, most = 0;
  ride({ silent: (ms) => ms > 6000 && ms < 6800 }, (c, ms) => {
    if (!c || ms < 3000) return;
    if (was) most = Math.max(most, Math.hypot(c.x - was.x, c.z - was.z));
    was = { x: c.x, z: c.z };
  });
  assert.ok(most < 1.2, `jumped ${most.toFixed(2)} m`); // half a second blind in a bend, and then back where it belongs within a few pictures
});
test('whoever has just started, or left the wheel, is in nobody\'s way', () => {
  const at = {};
  ride({ secs: 9, speed: 0.001, me: { x: 40, z: 3 }, flags: (ms) => (ms > 8000 ? FLAG.idle : 0) }, (c, ms, _, o) => void (at[Math.round(ms / 16)] = [c?.ghost, o.solid.length]));
  assert.deepEqual([at[125], at[437], at[552]], [[true, 0], [false, 1], [true, 0]]); // after 2, 7 and 8.8 seconds
});
test('two who push each other for long go through each other, until they are apart', () => {
  const me = { x: 40, z: 3 }, seen = [];
  ride({ secs: 17, speed: 0.001, me }, (c, ms) => {
    if (c && ms < 11_000) c.struck = 2.5;
    if (ms > 14_000) me.z = 9;
    if (ms % 2000 === 0) seen.push(c?.ghost);
  });
  assert.deepEqual([seen[3], seen[7], seen[8]], [true, true, false]); // after three seconds of it, still inside each other, and apart
});
test('a horn is heard once, and somebody who leaves fades away', () => {
  let toots = 0, left = 0;
  const clock = new Clock(() => 0, 1000), o = new Others(clock, { len: 4.6 });
  o.onHorn = () => toots++;
  o.hear({ now: 1000, cabs: [[2, 0, 0, 0, 0, 0, 0]] });
  for (const [t, f] of [[1100, 16], [1200, 16], [1300, 0], [1400, 16]]) o.hear({ now: t, cabs: [[2, 0, 0, 0, 0, f, 0]] });
  assert.equal(toots, 2);
  o.hear({ now: 1500, cabs: [] });
  o.update(0.3, US), (left = o.near.length), o.update(0.4, US), o.update(0.1, US);
  assert.deepEqual([left, o.near.length], [1, 0]);
});
test('an open palm is seen once, and not from somebody who has been muted', () => {
  const seen = [], o = new Others(new Clock(() => 0, 1000), { len: 4.6 }), cab = (n, f) => [n, 0, 0, 0, 0, f, 0];
  o.onPalm = (c) => seen.push(c.licence);
  o.hear({ now: 1000, cabs: [cab(2, 0), cab(3, 0)] });
  o.mute(3), o.mute(99);
  for (const [t, f] of [[1100, 32], [1200, 33], [1300, 1], [1400, 32]]) o.hear({ now: t, cabs: [cab(2, f), cab(3, f)] });
  assert.deepEqual(seen, [2, 2]);
  assert.equal(FLAG.palm & (FLAG.fine - 1), FLAG.palm, 'the city passes it on');
});
test('a list of those nearby says nothing about the others, a whole one does', () => {
  const o = new Others(new Clock(() => 0, 1000), { len: 4.6 }), far = [3, 2000, 0, 0, 0, 0, 0], close = [2, 50, 0, 0, 0, 0, 0], there = () => (o.update(0.4, US), o.update(0.4, US), [...o.all.keys()]);
  o.hear({ now: 1000, cabs: [close, far] });
  o.hear({ now: 1100, near: true, cabs: [close] });
  assert.deepEqual(there(), [2, 3]);
  o.hear({ now: 1200, cabs: [close] });
  assert.deepEqual(there(), [2]);
});
test('every page has the same hour and the same weather, and it rains now and then', () => {
  assert.equal(hourAt(Date.UTC(2026, 11, 22, 17)), 17); // seven in the evening in Athens
  assert.equal(hourAt(Date.UTC(2026, 11, 22, 17, 5)), 23); // five minutes later it is night
  assert.equal(hourAt(Date.UTC(2026, 11, 22, 17, 20)), 17);
  let wet = 0, n = 0, dry = 0, longest = 0, showers = 0;
  for (let t = 0; t < 7 * 86400; t += 10, n++) {
    const { cover, rain } = skyAt(Date.UTC(2026, 11, 22) + t * 1000);
    assert.ok(cover >= 0 && cover <= 1 && rain >= 0 && rain <= 1);
    if (rain && dry) showers++;
    rain ? (wet++, (dry = 0)) : (longest = Math.max(longest, (dry += 10)));
  }
  assert.ok(wet / n > 0.05 && wet / n < 0.09, `rains ${wet / n}`);
  assert.ok(longest < 70 * 60, `${longest / 60} minutes dry`);
  assert.ok((wet * 10) / showers > 2 * 60, `${(wet * 10) / showers} seconds of rain at a time`); // seldom, but not just a few drops
});
test('the clock is set by whatever came quickest, and never runs backwards', () => {
  let ms = 0, was = 0;
  const c = new Clock(() => ms, 1_000_000 - 400);
  for (; ms < 60_000; ms += 16) {
    if (ms % 96 === 0) c.heard(1_000_000 + ms - (20 + rnd() * 200));
    c.tick(0.016, ms);
    assert.ok(c.frame > was);
    was = c.frame;
  }
  assert.ok(Math.abs(c.frame - (1_000_000 + ms)) < 60, `off by ${c.frame - 1_000_000 - ms}`);
});
test('both indicators of another cab at once are its hazard lights, as on the cars of the traffic', () => {
  const seen = [], says = [0, FLAG.left, FLAG.right, FLAG.left | FLAG.right];
  ride({ secs: 8, flags: (ms) => says[Math.floor(ms / 2000)] }, (c, ms) => ms % 2000 === 1600 && seen.push(c.blink));
  assert.deepEqual(seen, [0, -1, 1, BOTH]);
});
