// What a day brings and costs, with numbers that anybody can add up.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { sql } from 'drizzle-orm';

Object.assign(process.env, { LOCAL_DB: 'memory://', DATABASE_URL: '' });
const { db } = await import('./db'), { answers, passes, players, rides, sessions, usage } = await import('../db/schema'), { COPIES, PLAN, RATE, SERVER, answer, kept, machine, money, spent, total, voiced } = await import('./money'), { everyCode } = await import('./codes');
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.005, `${a} is not ${b}`);

before(async () => {
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  await migrate((await db()) as never, { migrationsFolder: 'db/migrations' });
});

test('without anything written down there is nothing to say, not even what the machine costs', async () => {
  const { list, since } = await money(7);
  assert.deepEqual([list.length, since, list.every((d) => d.profit === 0 && d.server === 0 && d.voice === 0)], [7, null, true]);
  assert.equal(await answer(), null); // and nobody has been answered
});
test('what is left of a price after VAT and Stripe', () => {
  for (const [cents, left] of [[290, 1.94], [430, 3], [690, 4.97]]) near(kept(cents), left);
});
test('dollars from what was used', () => {
  assert.deepEqual(spent({}), { claude: 0, voice: 0 });
  const { claude, voice } = spent({ 'used:claude-in': 1e6, 'used:claude-out': 1e5, 'used:haiku-in': 1e6, 'used:voice-letters': 5e5, 'used:answers': 1e9 });
  near(claude, 4 + 2 + 0.1);
  near(spent({ 'used:claude-write': 1e6, 'used:claude-keep': 1e6, 'used:claude-read': 1e6 }).claude, 5 + 8 + 0.2); // five minutes in the cache, an hour, and out of it again
  near(voice, 20);
  near(spent({ 'said:letters': 14 * 3600 * 10 }).voice, 5.2); // ten hours of listening, twice
  near(spent({ 'used:air-ms': 10 * 3600e3 }).voice, 2.5); // and of the wireless, once
});
test('the plan at ElevenLabs is the least that a day of voice costs, and is not added to what was used', () => {
  near(voiced(PLAN.since, 0) * 365, (PLAN.month * 12) / RATE);
  near(voiced(PLAN.since, 1), voiced(PLAN.since, 0));
  near(voiced(PLAN.since, 20), 20 / RATE);
  near(voiced('2026-12-24', 1), 1 / RATE); // before it was bought
});
test('a day is what was paid, without VAT, Stripe and what was used', async () => {
  const d = await db(), day = (back: number) => sql`(now() at time zone 'Europe/Athens')::date - ${back}::int` as never, noon = (back: number) => sql`((now() at time zone 'Europe/Athens')::date - ${back}::int + interval '12 hours') at time zone 'Europe/Athens'` as never;
  await d.insert(usage).values([{ day: day(2), key: 'used:voice-letters', n: 250_000 }, { day: day(1), key: 'used:claude-in', n: 1_000_000 }, { day: day(1), key: 'ip:somebody', n: 5 }]);
  await d.insert(passes).values([
    { id: 'a', cents: 550, createdAt: noon(2) }, { id: 'b', cents: 120, createdAt: noon(2) },
    { id: 'c', cents: 550, createdAt: noon(1), refundedAt: noon(1) }, { id: 'd', kind: 'friend', cents: 0, createdAt: noon(1) }, // paid back, and never paid
  ]);
  const id = '00000000-0000-4000-8000-000000000001', said = { rideId: id, playerId: id, createdAt: noon(2) };
  await d.insert(players).values({ id });
  const [{ session }] = await d.insert(sessions).values({ playerId: id }).returning({ session: sessions.id });
  await d.insert(rides).values({ id, sessionId: session, playerId: id, passenger: 'Άννα', destination: 'Θησείο' } as never);
  await d.insert(answers).values([{ ...said, text: 'α'.repeat(14 * 3600 * 10) }, { ...said, text: 'typed, so nobody had to listen', typed: true }]);
  const { list, since } = await money(7), [before, first, second, now] = list.slice(-4);
  assert.deepEqual([since, first.sold, second.sold, before.server, before.profit], [first.day, 2, 0, 0, 0]);
  near(first.paid, 6.7);
  near(first.vat, 1.3); // 6.70 has 24% in it
  near(first.stripe, 0.5 + 0.335);
  near(first.voice, (10 + 5.2) / RATE); // more than the plan's part of a day
  assert.equal(first.server, machine(first.day));
  near(machine('2026-12-24') * 365, (SERVER.was * 12) / RATE);
  near(machine(COPIES.since) * 365, ((SERVER.was + COPIES.month) * 12) / RATE);
  near(machine(SERVER.since) * 365, ((SERVER.month + COPIES.month) * 12) / RATE);
  near(first.profit, first.paid - first.vat - first.stripe - first.voice - first.server);
  near(second.voice, voiced(second.day, 0));
  near(second.profit, -4 / RATE - second.voice - second.server);
  assert.ok(now.profit < 0 && now.server > 0); // the machine runs also when nobody plays, and the plan is paid
  const sum = total(list);
  assert.equal(sum.sold, 2);
  near(sum.profit, first.profit + second.profit + now.profit);
});
test('an answer costs what Claude and ElevenLabs took these days, by the answers of these days, and a code what its answers did', async () => {
  const d = await db(), each = (await answer())!, day = (back: number) => sql`(now() at time zone 'Europe/Athens')::date - ${back}::int` as never;
  near(each, (4 + 10 + 5.2) / RATE / 2); // of the day before yesterday and of yesterday, for the two answers above
  await d.insert(usage).values([{ day: day(2), key: 'paid:a:turn', n: 3 }, { day: day(1), key: 'paid:c:turn', n: 1 }, { day: day(1), key: 'friend:d:turn', n: 2 }, { day: day(0), key: 'friend:d:turn', n: 1 }, { day: day(0), key: 'player:somebody:turn', n: 9 }]);
  const all = await everyCode(), of = (id: string) => all.find((c) => c.id === id)!;
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => of(id).said), [3, 0, 1, 3]);
  near(of('a').cost, 3 * each);
  near(of('a').profit, kept(550) - 3 * each); // paid for
  assert.deepEqual([of('b').cost, of('b').profit], [0, kept(120)]); // and never talked
  near(of('c').profit, -each); // the money went back: only what it cost is left
  near(of('d').profit, -3 * each); // nobody paid for it: a free one is counted day by day
  await d.delete(answers);
  assert.deepEqual([await answer(), (await everyCode()).find((c) => c.id === 'a')!.profit], [null, kept(550)]); // nobody knows what an answer costs: it counts as nothing
});
