import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Clock } from '../game/clock.js';
import { delay, easing, heard, settle, where } from './track.js';

/** A car in stop-and-go traffic round a bend, and how far from where it was it is drawn, in metres, at worst. every: milliseconds between two steps of the city. waits: whether we look at how far apart they are. */
function off(every, waits) {
  let ms = 0, lag = 0, late = 0, last, s = 0, most = 0;
  const clock = new Clock(() => ms, 5000), c = { track: [], ex: 0, ez: 0, eh: 0 }, was = [], v = (t) => 7 + 6 * Math.sin(t / 500), place = (s) => ({ x: 30 * Math.cos(s / 30), z: 30 * Math.sin(s / 30), h: s / 30 + Math.PI / 2 });
  for (; ms < 20_000; ms++) {
    const t = ms + 5000;
    s += v(t) / 1000, was.push(s);
    if (ms >= 70 && (ms - 70) % every === 0) { // each step is told 70 milliseconds later
      const at = t - 70, l = delay(clock, at, waits ? last : undefined), p = { t: at, ...place(was[ms - 70]), v: v(at) };
      if (last === undefined) lag = l, c.track.push(p);
      else heard(c, p, clock.frame - lag);
      late = Math.max(l, late - 1.5), (last = at);
    }
    if (ms % 16 || last === undefined) continue;
    clock.tick(0.016, ms);
    lag = easing(lag, late, 0.016);
    settle(c, where(c.track, clock.frame - lag), 0.016);
    const true_ = place(was[Math.round(clock.frame - lag - 5000)] ?? 0);
    if (ms > 6000) most = Math.max(most, Math.hypot(c.x - true_.x, c.z - true_.z));
  }
  return most;
}
test('when the city takes twice as long over a step, the cars are drawn later and not in the wrong place', () => {
  const usual = off(100, true), long = off(200, true), guessed = off(200, false);
  assert.equal(usual, off(100, false)); // nothing changes as long as it keeps time
  assert.ok(long < guessed / 2, `${long.toFixed(2)} m, and ${guessed.toFixed(2)} m if we do not wait`);
});
test('one long step does not leave them behind for good', () => {
  const clock = { now: 10_000 };
  assert.deepEqual([delay(clock, 9950), delay(clock, 9950, 9850), delay(clock, 9950, 9750), delay(clock, 9950, 9000), delay(clock, 9950, 9940)], [110, 110, 210, 310, 110]);
});
