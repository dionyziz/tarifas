import assert from 'node:assert/strict';
import { before, test } from 'node:test';

Object.assign(process.env, { LOCAL_DB: 'memory://', DATABASE_URL: '', SESSION_SECRET: 'x'.repeat(40), STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '' });
const { db } = await import('./db'), { passes } = await import('../db/schema'), { allow, drop, everyCode, give, holders, make, read, shown } = await import('./codes');
const { claim, grant, sales } = await import('./pay'), { held } = await import('./hours'), { GIVEN, closed, limited } = await import('./guard');

before(async () => {
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  await migrate((await db()) as never, { migrationsFolder: 'db/migrations' });
});
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((x) => `00000000-0000-4000-8000-00000000000${x}`), HOUR = 3600_000;
const left = async (who: string) => {
  const until = (await held(who))?.until;
  return until ? Math.round((until - Date.now()) / HOUR) : 0; // the clock is read once: a millisecond later, nothing would be -0
};

test('a code is read however it is typed, and nothing else is one', () => {
  for (let i = 0; i < 200; i++) { const c = make(); assert.equal(read(shown(c)), c); }
  assert.equal(shown('AEHK3479'), 'AEHK-3479');
  for (const s of ['AEHK-3479', ' aehk 3479 ', 'ΑΕΗΚ-3479', 'αεηκ3479', 'άέήκ–3479']) assert.equal(read(s), 'AEHK3479', s);
  assert.equal(read('ΡΤΧΥ-ΖΜΝ7'), 'PTXYZMN7');
  assert.equal(read('πτχυζμν7'), 'PTXYZMN7'); // the key with the P on it, on a Greek keyboard
  for (const s of ['', 'AEHK-347', 'AEHK-34799', 'BCDF-0000', "' or 1=1 --"]) assert.equal(read(s), null, s);
});
test('a free code works without Stripe, and its hours begin with the first who types it in', async () => {
  const [code] = await give({ kind: 'friend', name: 'Μαρία', hours: 72 });
  assert.equal((await everyCode())[0].is, 'new');
  assert.deepEqual([await left(A), await claim(shown(code).toLowerCase(), A), await left(A)], [0, 'ok', 72]);
  const { until } = (await held(A))!;
  assert.equal(await claim(code, B), 'ok');
  assert.deepEqual([await held(A), (await held(B))!.until], [null, until]); // it moves, and does not begin anew
  assert.equal(await claim('AAAA-AAAA', B), 'unknown');
  assert.equal((await sales()).n, 0); // nobody has paid for it
});
test('one that is taken back is good for nothing, until it is given again', async () => {
  const [code] = await give({ kind: 'gift', name: 'Κλήρωση', hours: 24 }), id = async () => (await everyCode()).find((c) => c.code === code)!;
  await claim(code, C);
  await drop((await id()).id);
  assert.equal((await id()).is, 'good', 'nobody deletes one that is in use');
  await allow((await id()).id, false);
  assert.deepEqual([await held(C), await claim(code, C), (await id()).is], [null, 'over', 'gone']);
  await allow((await id()).id, true);
  assert.equal(await left(C), 24);
  await allow((await id()).id, false);
  await drop((await id()).id);
  assert.equal((await id()).is, 'gone', 'a browser may still hold it, and the city has to know');
  const [never] = await give({ kind: 'gift', name: 'Κλήρωση', hours: 24 }), other = async () => (await everyCode()).find((c) => c.code === never);
  await drop((await other())!.id);
  assert.equal(await other(), undefined);
});
test('several at once are all different', async () => {
  const codes = await give({ kind: 'press', name: 'Εφημερίδα', hours: 168, n: 50 });
  assert.equal(new Set(codes).size, 50);
});
test('whoever pays gets a code as well, and only Stripe ends it', async () => {
  await grant({ id: 'cs_test_somepayment1', payment_status: 'paid', client_reference_id: A, metadata: { what: 'tarifas-24h' }, amount_total: 200, payment_intent: 'pi_1' } as never);
  const pass = (await held(A))!, row = async () => (await everyCode()).find((c) => c.id === pass.id)!;
  assert.deepEqual([(await row()).kind, (await row()).cents, pass.free, read(pass.code!)], ['paid', 200, false, pass.code]);
  await allow(pass.id, false), await drop(pass.id);
  assert.equal((await row()).is, 'good');
  assert.equal(await claim(pass.code!, D), 'ok');
  assert.deepEqual([await held(A), await left(D)], [null, 24]);
});
test('with a free code one is answered, up to so many times a day', async () => {
  const from = (n: number) => new Headers({ 'x-forwarded-for': `1.2.3.${n}` }), pass = (await held(B))!;
  assert.deepEqual([await closed(null), await closed(pass)], ['off', null]);
  for (let i = 0; i < 5; i++) assert.equal(await limited('turn', B, from(2), { paid: pass }), null);
  assert.equal((await everyCode()).find((c) => c.id === pass.id)!.said, 5);
  let n = 5; // one after the other, two players use up what the code is good for in a day
  for (const who of [B, C, D]) while (n < GIVEN + 9 && (await limited('turn', who, from(3), { paid: pass })) === null) n++;
  assert.equal(n, GIVEN);
});
test('who has paid, and who only has a code', async () => {
  const [P, Q, R, S, T] = [1, 2, 3, 4, 5].map((n) => `00000000-0000-4000-8000-0000000001${n}0`), soon = (hours: number) => new Date(Date.now() + hours * HOUR), pass = (id: string, playerId: string, until: Date, more: object = {}) => ({ id, playerId, until, cents: 270, ...more });
  await (await db()).insert(passes).values([
    pass('p1', P, soon(-5), { cents: 120 }), pass('p2', P, soon(4)), pass('p3', P, soon(90), { cents: 550, fine: true }), // one is over, one in use, one waits
    pass('q1', Q, soon(9), { kind: 'gift', name: 'Κλήρωση', cents: 0, fine: true }), pass('q2', Q, soon(-9)), // bought one before, and drives with a present
    pass('r1', R, soon(3), { refundedAt: new Date() }), // the money went back
    pass('s1', S, soon(-1)),
  ]);
  const all = await holders([P, Q, R, S, T]), [p, q, s] = [P, Q, S].map((x) => all.get(x)!);
  assert.deepEqual([p.bought, p.now?.kind, p.now?.fine], [940, 'paid', false]);
  assert.deepEqual([q.bought, q.now?.kind, q.now?.name, q.now?.fine], [270, 'gift', 'Κλήρωση', true]);
  assert.deepEqual([p.free, q.free, s.free], [[], ['gift'], []]); // what nobody paid for is told apart from what was bought
  assert.deepEqual([s.bought, s.now, all.has(R), all.has(T)], [270, null, false, false]);
  assert.equal((await holders([])).size, 0);
});
test('the last of one kind are the last of that kind, however many of the others came after them', async () => {
  const old = (id: string, days: number, kind: string) => ({ id, kind, hours: 24, cents: kind === 'paid' ? 290 : 0, createdAt: new Date(Date.now() - days * 24 * HOUR), until: new Date(Date.now() - (days - 1) * 24 * HOUR) });
  await (await db()).insert(passes).values([old('z-paid-1', 90, 'paid'), old('z-paid-2', 80, 'paid'), ...[70, 60, 50].map((d) => old(`z-gift-${d}`, d, 'gift'))]);
  const paid = (await everyCode(1e6)).filter((c) => c.kind === 'paid').length, mine = await everyCode(paid, 'paid');
  assert.ok(!(await everyCode(paid)).some((c) => c.id === 'z-paid-1'), 'among so many of every kind the oldest payment is not');
  assert.deepEqual(mine.map((c) => c.id).slice(-2), ['z-paid-2', 'z-paid-1']);
  assert.ok(mine.length === paid && mine.every((c) => c.kind === 'paid'));
});
