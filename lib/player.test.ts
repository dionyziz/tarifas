// Who is first among the players: by the hours at the wheel, the rides and the days.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';

Object.assign(process.env, { LOCAL_DB: 'memory://', DATABASE_URL: '' });
const { db } = await import('./db'), s = await import('../db/schema'), { top } = await import('./player'), { eq } = await import('drizzle-orm');
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, [A, B, C, D, E] = [1, 2, 3, 4, 5].map(id), DAY = 86400e3, HOUR = 3600e3, noon = (days: number) => new Date(Date.UTC(2026, 11, 20 + days, 10)); // noon in Athens, so that no shift here is near midnight

before(async () => {
  const d = await db(), { migrate } = await import('drizzle-orm/pglite/migrator');
  await migrate(d as never, { migrationsFolder: 'db/migrations' });
  await d.insert(s.players).values([A, B, C, D, E].map((p) => ({ id: p })));
  // A: three shifts on two days, two hours in all. B: one long shift. C: four short ones on four days. D: as long as A on one day. E has only opened the page
  const shifts: [number, string, number, number, number?][] = [[10, A, 0, 3000], [11, A, 0, 600, 1], [12, A, 1, 3600], [13, B, 2, 9000], [14, C, 0, 60], [15, C, 1, 60], [16, C, 2, 60], [17, C, 3, 60], [18, D, 3, 7200]];
  await d.insert(s.sessions).values(shifts.map(([n, p, day, seconds, hours = 0]) => ({ id: id(n), playerId: p, seconds, city: n === 12 ? 'thessaloniki' : 'athens', visit: id(500 + n), startedAt: new Date(+noon(day) + hours * HOUR), seenAt: new Date(+noon(day) + hours * HOUR + seconds * 1000) })));
  const rides: [number, string, string][] = [[10, A, 'paid'], [10, A, 'paid'], [12, A, 'left'], [13, B, 'paid'], [14, C, 'paid'], [15, C, 'paid'], [16, C, 'paid'], [17, C, 'riding']];
  await d.insert(s.rides).values(rides.map(([n, p, outcome], i) => ({ id: id(100 + i), sessionId: id(n), playerId: p, outcome: outcome as 'paid', startedAt: noon(0) })));
  const soon = new Date(Date.now() + DAY), over = new Date(Date.now() - DAY);
  await d.insert(s.passes).values([
    { id: 'a1', playerId: A, cents: 290, until: over }, { id: 'a2', playerId: A, cents: 690, until: soon, fine: true }, { id: 'a3', playerId: A, kind: 'prize', cents: 0, until: over }, // bought twice, and won one before
    { id: 'b1', playerId: B, cents: 430, until: soon, refundedAt: new Date() }, // the money went back
    { id: 'c1', playerId: C, kind: 'friend', cents: 0, until: soon }, { id: 'c2', playerId: C, kind: 'friend', cents: 0, until: over }, { id: 'c3', playerId: C, kind: 'gift', cents: 0, until: over },
  ]);
});

test('the first by hours, by rides and by days, each with what they paid', async () => {
  const [hours, rides, days] = await Promise.all([top(), top('rides'), top('days')]), names = (list: typeof hours) => list.map((p) => p.id);
  assert.deepEqual([names(hours), names(rides), names(days)], [[B, A, D, C], [C, A, B, D], [C, A, B, D]]); // A and D drove as long: then by the name. B and D with a day each: then by the hours
  const [b, a, , c] = hours;
  assert.deepEqual([a.days, a.shifts, a.seconds, a.rides, a.bought, a.free, a.pass?.kind, a.pass?.fine], [2, 3, 7200, 2, 980, ['prize'], 'paid', true]);
  assert.deepEqual([b.days, b.rides, b.bought, b.free, b.pass], [1, 1, 0, [], null]);
  assert.deepEqual([c.days, c.shifts, c.rides, c.bought, c.free.slice().sort(), c.pass?.kind, c.last], [4, 4, 3, 0, ['friend', 'gift'], 'friend', +noon(3) + 60e3]);
  assert.deepEqual([names(await top('hours', 2)), (await top('days', 1))[0].days], [[B, A], 4]);
  const d = await db();
  await d.update(s.passes).set({ refundedAt: new Date() }).where(eq(s.passes.id, 'a2'));
  await d.insert(s.sessions).values({ id: id(19), playerId: D, seconds: 9999, city: 'athens', visit: id(519), startedAt: noon(4) });
  const again = await top(); // within the minute the count is the one from before, and what was paid is of now
  assert.deepEqual([names(again), again[1].bought, again[1].pass], [[B, A, D, C], 290, null]);
});
test('one player: the days they came, the last of them one by one, and what their passes cost and leave', async () => {
  const d = await db(), { player, DAYS } = await import('./player'), { answer, kept } = await import('./money'), { sql } = await import('drizzle-orm'), F = id(6);
  const today = new Date().toLocaleDateString('sv', { timeZone: 'Europe/Athens' }), at = (back: number, hours = 0) => new Date(Date.parse(`${today}T10:00Z`) - back * DAY + hours * HOUR), day = (back: number) => sql`(now() at time zone 'Europe/Athens')::date - ${back}::int` as never;
  await d.insert(s.players).values([{ id: F }, { id: id(7) }]);
  // long ago in the other city, twice the day before yesterday, and today on a phone
  const shifts = [[20, 20, 300, 0], [21, 2, 1200, 0], [22, 2, 1800, 1], [23, 0, 600, 0]];
  await d.insert(s.sessions).values(shifts.map(([n, back, seconds, hours]) => ({ id: id(n), playerId: F, seconds, km: 2, touch: n === 23, city: n === 20 ? 'thessaloniki' : 'athens', visit: id(500 + n), startedAt: at(back, hours), seenAt: at(back, hours + 1) })));
  const rides: [number, string, number | null][] = [[21, 'paid', 5], [22, 'paid', null], [22, 'left', 1], [23, 'paid', 4]]; // one of them without stars, and one that got out on the way
  await d.insert(s.rides).values(rides.map(([n, outcome, stars], i) => ({ id: id(200 + i), sessionId: id(n), playerId: F, outcome: outcome as 'paid', stars, startedAt: at(shifts.find(([m]) => m === n)![1]) })));
  await d.insert(s.answers).values([0, 1, 2].map(() => ({ rideId: id(200), playerId: F, text: 'Κάτι', createdAt: at(0, -6) })));
  await d.insert(s.usage).values([{ day: day(0), key: 'used:claude-in', n: 1_000_000 }, { day: day(2), key: 'paid:f1:turn', n: 100 }, { day: day(0), key: 'friend:f2:turn', n: 10 }, { day: day(0), key: 'friend:f3:turn', n: 7 }]);
  await d.insert(s.passes).values([
    { id: 'f1', playerId: F, cents: 290, hours: 24, createdAt: at(2), until: at(1) }, { id: 'f2', playerId: F, kind: 'gift', name: 'Κλήρωση', cents: 0, hours: 720, createdAt: at(0, -6), until: new Date(Date.now() + DAY) }, // bought one that is over, and won one
    { id: 'f3', playerId: A, kind: 'gift', cents: 0, until: at(1) }, // of somebody else
  ]);
  const p = (await player(F))!, each = (await answer())!, near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  assert.deepEqual([p.shifts, p.seconds, p.km, p.days, p.rides, p.today, p.touch, p.stars, p.answers], [4, 3900, 8, 3, 3, 1, true, 4.5, 3]);
  assert.deepEqual(p.cities, [{ city: 'athens', shifts: 3 }, { city: 'thessaloniki', shifts: 1 }]);
  assert.deepEqual(p.byDay.filter((d) => d.shifts), [{ day: at(2).toISOString().slice(0, 10), seconds: 3000, shifts: 2, rides: 2 }, { day: today, seconds: 600, shifts: 1, rides: 1 }]); // the one of twenty days ago is in the days, but not among the last
  assert.deepEqual([p.byDay.length, p.byDay.at(-1)!.day, p.bought, p.free, p.pass?.kind], [DAYS, today, 290, ['gift'], 'gift']);
  assert.ok(each > 0);
  assert.deepEqual(p.passes.map((c) => [c.kind, c.name, c.hours, c.cents, c.said, c.is, c.at, c.until && c.until > Date.now()]), [['gift', 'Κλήρωση', 720, 0, 10, 'good', +at(0, -6), true], ['paid', null, 24, 290, 100, 'over', +at(2), false]]); // the newest first, and only their own
  near(p.passes[0].profit, -10 * each), near(p.passes[1].cost, 100 * each), near(p.cost, 110 * each), near(p.profit, kept(290) - 110 * each);
  assert.deepEqual(await player(id(7)).then((p) => p && [p.shifts, p.days, p.byDay.length, p.byDay.at(-1), p.touch, p.stars, p.passes, p.profit]), [0, 0, DAYS, { day: today, seconds: 0, shifts: 0, rides: 0 }, null, null, [], 0]); // has only opened the page
});
