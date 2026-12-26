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
