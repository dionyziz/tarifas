// The controller on machines that do not exist: a page, a graphics card and a screen, each with its own speed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pace, even, rhythm } from './pace.js';

const HIGH = { sharp: 8.3e6 }, PHONE = { slow: 34 }, PLAIN = {}; // the last asks for no more pixels than it has, as a phone's levels
/** What the card needs for one picture: a part that is always the same, the street's own pixels, and what is done to every pixel of the whole. */
const card = (always, street, all) => (scale) => always + street * scale ** 0.8 + all * scale * scale;
const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** beat: ms between two pictures that the screen can show. page: ms that the page needs for one. shake: how wrong the times are that it is told. hot: how many times slower a card gets that is given no rest. fuller: the same for everybody, in the course of the first minute. jumpy: how much more or less it is from one second to the next, as streets go by, and uneven: the same for the page. built: ms more for the page in one of eight moments of three seconds, as when houses are built. dots: what the card says of itself, if it does. held: somebody has chosen the level. Gives the last minute of three, or of so many `minutes`. */
function drive({ q = HIGH, scale = 1, most = 1.333, beat, page = 4, needs, shake = 0, hot = 1, fuller = 1, jumpy = 1, uneven = 1, built = 0, dots = () => 0, held, seed = 1, tried, drives, minutes = 3 }) {
  let own = page;
  const kept = [], said = [], pace = new Pace(q, scale, { rescale: () => (extra = 60), keep: (k) => kept.push(k), lower: () => (said.push('lower'), (lowered = true)), thin: () => thinned++, higher: () => said.push('higher'), settle: () => said.push('settle'), warn: () => said.push('warn') }, tried), rnd = dice(seed), quarter = dice(seed + 7), street = dice(seed + 99), site = dice(seed + 8), done = [0, 0], log = [];
  let t = 0, free = 0, ready = 0, then = 0, extra = 0, lowered = false, thinned = 0, heat = 0, turn = 0, much = 1, busy = 1, next = 0, more = 0;
  pace.upTo(most);
  if (held) pace.hold(true);
  while (t < minutes * 6e4) {
    // the page is ready for the next one, and the card is not more than two behind
    t = Math.ceil(Math.max(t + beat / 2, free, done[0]) / beat - 1e-6) * beat;
    const now = t + (rnd() + rnd() - 1) * shake;
    if (!pace.due(now)) { free = t + 0.1; continue; }
    if (then) pace.adapt(now - then, (own += (page * busy + more - own) * 0.05), drives, dots(pace.scale) * much), log.push({ t, ms: now - then, scale: pace.scale });
    then = now;
    if (t > next) (next = t + 3000), (more = site() < 0.125 ? built : 0);
    const p = (page * busy + more) * (0.9 + 0.2 * rnd()) + extra;
    extra = 0;
    free = t + p;
    if (t > turn) (turn = t + 1000), (much = jumpy ** (street() * 2 - 1)), Math.floor(t / 6000) !== Math.floor((t - 1000) / 6000) && (busy = uneven ** (quarter() * 2 - 1));
    const from = Math.max(t + p * 0.4, ready), work = much * needs(pace.scale) * (0.95 + 0.1 * rnd()) * (1 + (fuller - 1) * Math.min(1, t / 6e4)) * (1 + (hot - 1) * Math.min(1, Math.max(0, heat * 4 - 2.4)));
    heat += (work / (from + work - ready) - heat) * (1 - Math.exp((ready - from - work) / 2e4)); // the share of the last twenty seconds or so in which it had work
    ready = from + work;
    done.push(ready), done.shift();
  }
  const last = log.filter((l) => l.t > (minutes - 1) * 6e4), typical = pace.screen * pace.every;
  return {
    scale: last.reduce((a, l) => a + l.scale, 0) / last.length, fps: (last.length * 1000) / last.reduce((a, l) => a + l.ms, 0),
    late: last.filter((l) => l.ms > typical * 1.4).length / last.length, every: pace.every, highest: Math.max(...log.map((l) => l.scale)), kept, said, lowered, thinned, sharp: log.filter((l) => l.t > 3e4 && l.scale > 0.9).length / log.filter((l) => l.t > 3e4).length,
  };
}
const between = (x, a, b, what) => assert.ok(x >= a && x <= b, `${what}: ${x}, not from ${a} to ${b}`);

test('a card with time to spare draws every pixel of the screen, also where the browser shakes the times', () => {
  for (const shake of [0, 4]) {
    const r = drive({ beat: 16.67, needs: card(3, 2, 3), shake });
    between(r.scale, 1.33, 1.34, 'scale'), between(r.fps, 59, 61, 'fps'), between(r.late, 0, 0.01, 'late');
    assert.ok(r.kept.at(-1) > 1.3, 'and the next visit begins there');
  }
});

test('one that is just quick enough stays near what the level says, and smooth', () => {
  const r = drive({ beat: 16.67, needs: card(6, 4.5, 5) });
  between(r.scale, 1, 1.17, 'scale'), between(r.fps, 59, 61, 'fps'), between(r.late, 0, 0.03, 'late');
});

test('one that is too slow gives up pixels, as far down as the level allows', () => {
  const r = drive({ q: PLAIN, most: 1, beat: 16.67, needs: card(10, 8, 6) }), worse = drive({ q: { least: 0.4 }, most: 1, beat: 16.67, needs: card(20, 40, 40) });
  between(r.scale, 0.67, 0.8, 'scale'), between(r.fps, 50, 61, 'fps');
  between(worse.scale, 0.4, 0.45, 'scale');
  assert.equal(drive({ q: PLAIN, beat: 16.67, most: 1, needs: card(80, 40, 10) }).lowered, true, 'and next time there is less to draw');
});

test('a fast screen gets all its pictures if the card can, and else every second one: now and then two in a row looks worse', () => {
  const all = drive({ beat: 8.33, page: 3, needs: card(2, 1.5, 1.5) }), half = drive({ beat: 8.33, needs: card(4, 3, 3) }), third = drive({ beat: 6.94, page: 3, needs: card(4, 3, 3) });
  assert.deepEqual([all.every, half.every, third.every], [1, 2, 2]);
  between(all.fps, 118, 121, 'all'), between(half.fps, 59, 61, 'every second of 120'), between(third.fps, 71, 73, 'every second of 144');
  for (const r of [all, half, third]) between(r.scale, 1.3, 1.34, 'scale'), between(r.late, 0, 0.02, 'late');
});

test('a step up that makes pictures late is taken back', () => {
  const r = drive({ beat: 8.33, page: 5, needs: card(6, 5, 7), scale: 0.8 });
  between(r.scale, 0.9, 1, 'scale'), between(r.fps, 58, 61, 'fps'), between(r.late, 0, 0.05, 'late');
});

test('where the page is what takes long, or the screen shows only 30 a second, no pixels are given up for nothing', () => {
  for (const how of [{ beat: 16.67, page: 26 }, { beat: 33.3 }]) {
    const r = drive({ q: PLAIN, most: 1, needs: card(3, 2, 3), ...how }), sharp = drive({ needs: card(3, 2, 3), ...how });
    between(r.scale, 0.99, 1, 'scale'), between(r.fps, 29.5, 31, 'fps');
    between(sharp.scale, 1.3, 1.34, 'and a card that waits anyway draws them all'), between(sharp.fps, 29.5, 31, 'fps');
  }
});

test('a strong card behind a slow processor keeps its pixels, however the streets are, and one that is behind itself does not', () => {
  // as on 26 Dec 2026: an RTX 3050 at 0.81 with 13 of 15 ms our own, a GTX 1660 Ti with 19 of 20
  for (const page of [14, 17, 20]) for (const seed of [1, 2, 3, 4, 5]) {
    const how = { beat: 16.67, most: 1, page, uneven: 1.35, needs: card(2, 1.5, 2), seed }, r = drive({ ...how, dots: (k) => 1.2 * k * k });
    between(r.sharp, 0.98, 1, `share of the time with all its pixels, page ${page}, streets ${seed}`);
    assert.ok(r.kept.every((k) => k > 0.99));
    between(drive({ ...how, dots: (k) => 1.2 * k * k, scale: 0.67 }).scale, 0.99, 1, 'and gets back those that it has given up on an earlier visit');
  }
  const slow = { beat: 16.67, most: 1, page: 24, needs: card(10, 12, 18) };
  between(drive({ ...slow, dots: (k) => 9 * k * k }).scale, 0.66, 0.81, 'our own code seems to take most of it, but only because it waits for the card');
  // as on 26 Dec 2026: an Intel UHD at 1.16 with 24 of 120 ms our own, whose dots are cheap once the street stands
  const weak = { beat: 16.67, most: 1.35, scale: 1.16, page: 24, needs: card(20, 45, 40), dots: (k) => 4 * k * k };
  between(drive(weak).scale, 0.49, 0.67, 'a card that takes four times as long as we do waits for nobody');
});

test('a level that somebody has chosen is drawn with all that belongs to it, and they hear of it once when that is far too slow', () => {
  const how = { q: { least: 0.4 }, most: 1, beat: 16.67, needs: card(30, 40, 40), scale: 0.6, held: true }, r = drive(how);
  between(r.scale, 1, 1, 'scale');
  assert.deepEqual([r.thinned, r.lowered, r.kept.length, [...new Set(r.said)]], [0, false, 0, ['warn']]);
  const fine = drive({ beat: 16.67, needs: card(3, 2, 3), held: true });
  between(fine.scale, 1.33, 1.34, 'and with more if there is time'), assert.deepEqual(fine.said, []);
  assert.equal(drive({ q: PHONE, most: 1, beat: 16.67, needs: card(5, 5, 5), hot: 2.2, held: true }).every, 2, 'a phone still gets its rest');
});

test('the highest level stays only where it costs nothing', () => {
  const q = { sharp: 8.3e6, full: 0.95 }, tried = true;
  assert.ok(drive({ q, tried, most: 1, beat: 16.67, needs: card(3, 3, 3) }).said.includes('settle'));
  assert.deepEqual(drive({ q, tried, most: 1, beat: 16.67, needs: card(8, 8, 8) }).said, ['lower'], 'it needs fewer pixels for it');
  assert.ok(drive({ q, tried, most: 1, beat: 6.94, page: 7, needs: card(3, 2, 2) }).said.includes('settle'), 'our own code takes every second picture away, at any level');
  assert.deepEqual(drive({ q, tried, most: 1.3, beat: 6.94, page: 3, needs: card(4, 3, 3) }).said, ['lower'], 'here it is the card');
});

test('where the streets fill up while it gives up pixels, it does not take them all back', () => {
  for (const q of [PLAIN, { slow: 34 }]) {
    const r = drive({ q, most: 1, beat: 16.67, needs: card(14, 10, 14), fuller: 2.2 });
    between(r.sharp, 0, 0.1, 'share of the time at full sharpness, after the first half minute');
  }
});

test('nor where the streets are now full and now empty', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const r = drive({ q: { slow: 34 }, most: 1, beat: 16.67, needs: card(30, 30, 90), jumpy: 1.6, seed });
    between(r.sharp, 0, 0.1, 'share of the time at full sharpness, after the first half minute');
  }
});

test('a slow card is not taken for a slow screen', () => {
  const r = drive({ q: { least: 0.5 }, most: 1, beat: 16.67, needs: card(6, 12, 15) }); // 33 ms each to begin with, always
  between(r.scale, 0.5, 0.75, 'scale'), between(r.fps, 48, 61, 'fps');
});

test('a level that does not ask for more never gets it', () => {
  const r = drive({ q: PLAIN, most: 1.6, beat: 16.67, needs: card(1, 1, 1) });
  assert.equal(drive({ q: PLAIN, most: 1, beat: 8.33, needs: card(4, 4, 4) }).every, 1);
  between(r.highest, 1, 1.6, 'only what upTo allows: view.js says 1 there');
});

test('a smaller window has no use for more than its own pixels', () => {
  const pace = new Pace(HIGH, 1, { rescale() {}, keep() {}, lower() {} });
  pace.upTo(1.5), (pace.scale = 1.4), pace.upTo(1.2);
  assert.equal(pace.scale, 1.2);
  pace.upTo(0.7);
  assert.equal(pace.scale, 1, 'but all that the level says');
});

test('how often the screen takes a picture is read off the times between two', () => {
  const rnd = dice(7), gaps = (beat, late, shake) => Array.from({ length: 300 }, () => beat * (rnd() < late ? 2 : 1) + (rnd() - 0.5) * shake);
  between(rhythm(gaps(16.67, 0.1, 1)), 16.3, 17, '60 Hz'), between(rhythm(gaps(8.33, 0.4, 0.5)), 8.1, 8.6, '120 Hz, many late'), between(rhythm(gaps(16.67, 0, 6)), 15.7, 17.7, 'shaken');
  assert.deepEqual([16.67, 11.1, 10, 8.33, 6.94, 6.06, 4.17].map(even), [1, 1, 1, 2, 2, 3, 4]);
});

test('a phone that gets hot is held to an even 30, and so it does not get as slow as one that goes on', () => {
  const r = drive({ q: PHONE, most: 1, beat: 16.67, needs: card(8, 3, 2), hot: 2.5 });
  assert.equal(r.every, 2), between(r.fps, 29, 31, 'fps'), between(r.late, 0, 0.05, 'late'), between(r.scale, 0.99, 1, 'scale'), assert.equal(r.thinned, 0);
});
test('one that stays cool keeps its 60, or its 120', () => {
  for (const beat of [16.67, 8.33]) {
    const r = drive({ q: PHONE, most: 1, beat, page: 3, needs: card(2, 1.5, 1), hot: 4 });
    assert.equal(r.every, 1), between(r.fps, 58, 121, 'fps');
  }
});
test('30 a second on a screen with 90 or 120 as well', () => {
  for (const beat of [11.11, 8.33]) between(drive({ q: PHONE, most: 1, beat, page: 3, needs: card(8, 3, 2), hot: 2.5 }).fps, 29, 31, 'fps');
});
test('whoever does not get near 30 has less to draw, and then less again, and nobody else', () => {
  for (const q of [PHONE, PLAIN, HIGH]) {
    const often = (needs) => drive({ q, most: 1, beat: 16.67, needs }).thinned;
    assert.ok(often(card(50, 10, 8)) > 1), assert.equal(often(card(20, 8, 8)), 0);
  }
});
test('nor is one left alone that makes 30 a second only every other time, as some laptops did for whole shifts', () => {
  for (const q of [PHONE, PLAIN, HIGH]) for (const seed of [1, 2, 3]) {
    const often = (needs) => drive({ q, most: 1, beat: 16.67, needs, jumpy: 1.3, seed }).thinned;
    assert.ok(often(card(34, 8, 8)) > 0), assert.equal(often(card(24, 6, 6)), 0);
  }
});
test('a phone that shows no more than 30 by itself loses nothing', () => {
  const r = drive({ q: PHONE, most: 1, beat: 33.3, needs: card(10, 6, 4) });
  between(r.fps, 29.5, 30.5, 'fps'), between(r.scale, 0.99, 1, 'scale'), assert.equal(r.thinned, 0);
});

test('a computer with time to spare gets the next level on the next visit: smooth, with all the pixels of its screen or with many more than the level asks for', () => {
  for (const how of [{ beat: 16.67, needs: card(3, 2, 3) }, { beat: 8.33, page: 3, needs: card(2, 1.5, 1.5) }, { beat: 16.67, needs: card(2, 1, 6), most: 2 }, { q: { slow: 34 }, most: 1, beat: 16.67, needs: card(4, 3, 3), minutes: 6 }])
    assert.deepEqual(drive(how).said, ['higher'], JSON.stringify(how));
});
test('and nobody else: just quick enough, too slow, held to 30, a slow page, or streets that are now empty and now full', () => {
  const slow = { q: { slow: 34 }, most: 1, beat: 16.67 };
  for (const how of [{ beat: 16.67, needs: card(6, 4.5, 5) }, { beat: 16.67, needs: card(10, 8, 6) }, { ...slow, needs: card(18, 14, 12) }, { ...slow, page: 15, needs: card(12, 8, 6) }, { beat: 16.67, page: 13, needs: card(3, 2, 3) }, { beat: 33.3, page: 13, needs: card(3, 2, 3) }])
    assert.deepEqual(drive(how).said.filter((x) => x !== 'lower'), [], JSON.stringify(how));
  for (const seed of [1, 2, 3, 4]) assert.deepEqual(drive({ beat: 16.67, needs: card(7, 5, 5), jumpy: 1.5, seed }).said, [], 'seed ' + seed);
});
test('a phone held to 30 a second gets the next level after four minutes of an even 30 with every pixel, and keeps it if that is even as well', () => {
  const q = { slow: 34 }, how = { q, most: 1, beat: 16.67 }, long = { ...how, minutes: 6 };
  assert.deepEqual(drive({ ...how, needs: card(12, 8, 6) }).said, [], 'not after three');
  for (const seed of [1, 2, 3]) {
    assert.deepEqual(drive({ ...long, needs: card(12, 8, 6), seed }).said, ['higher'], 'seed ' + seed);
    assert.deepEqual(drive({ ...long, needs: card(12, 8, 6), jumpy: 1.8, seed }).said, [], 'streets that are now empty and now full, seed ' + seed);
  }
  for (const [needs, said] of [[card(12, 8, 6), 'settle'], [card(18, 14, 12), 'lower'], [card(30, 20, 10), 'lower']]) assert.equal(drive({ ...how, needs, tried: true }).said[0], said, String(needs(1)));
});
test('what it does behind the menu says nothing about the next level, nor about one that is only tried', () => {
  assert.deepEqual(drive({ beat: 16.67, needs: card(3, 2, 3), drives: false }).said, []);
  assert.deepEqual(drive({ beat: 16.67, needs: card(6, 4.5, 5), tried: true, drives: false }).said, []);
});
test('a level that is only tried stays if it runs as smoothly as the one before, and otherwise goes back at once', () => {
  for (const [needs, said] of [[card(6, 4.5, 5), 'settle'], [card(5, 4, 4), 'settle'], [card(12, 9, 8), 'lower'], [card(20, 12, 10), 'lower'], [card(50, 20, 10), 'lower']])
    assert.equal(drive({ beat: 16.67, needs, tried: true }).said[0], said, String(needs(1)));
  assert.deepEqual(drive({ beat: 16.67, needs: card(20, 12, 10), tried: true }).said, ['lower'], 'and says so once');
  assert.deepEqual(drive({ beat: 16.67, needs: card(20, 12, 10) }).said, [], 'one that began there may be that slow: it has fewer pixels, and nothing better to go back to');
});

test('a phone that our own code holds up, and not its graphics card, gets back the pixels that it gave up for nothing', () => {
  const q = { slow: 34, least: 0.5 }, own = { q, most: 1, scale: 0.5, beat: 16.67 };
  for (const page of [24, 29]) {
    const r = drive({ ...own, page, needs: card(8, 4, 6) });
    between(r.scale, 0.79, 1, 'scale'), between(r.fps, 29, 31, 'fps'), assert.equal(r.thinned, 0);
  }
  between(drive({ ...own, page: 48, needs: card(8, 4, 6) }).scale, 0.79, 1, 'also where it does not get near 30');
});
test('and where they are what takes long after all, it stays with few', () => {
  const q = { slow: 34, least: 0.5 }, card24 = card(4, 4, 80);
  for (const page of [8, 21]) {
    const r = drive({ q, most: 1, scale: 0.5, beat: 16.67, page, needs: card24 });
    between(r.scale, 0.5, 0.66, 'scale'), between(r.fps, 27, 31, 'fps');
  }
});

test('after a bad moment a phone has its pixels again soon, not after minutes', () => {
  for (const how of [{ page: 24, needs: card(12, 6, 6) }, { page: 9, needs: card(12, 6, 9) }]) {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => drive({ q: { slow: 34, least: 0.5 }, most: 1, beat: 16.67, built: 26, jumpy: 1.5, seed, ...how }).scale);
    between(seeds.reduce((a, b) => a + b, 0) / 8, 0.8, 1, 'scale');
  }
});
