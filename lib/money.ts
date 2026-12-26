// What came in and what it cost, day by day, for /admin. Days are Athens days, amounts are euros. Nothing here is from the books of a bank: it follows from what was sold and used, and from the prices below.
import { sql } from 'drizzle-orm';
import { rows } from './db';
import { today } from './guard';

/** Dollars per million tokens. claude is Opus 5.6, sonnet is Sonnet 5.6 (only tried so far), haiku is Haiku 5.5; write and keep are what goes into the cache, for five minutes or for an hour, and read is what comes out of it. */
const PRICE = {
  'claude-in': 4, 'claude-write': 5, 'claude-keep': 8, 'claude-read': 0.2, 'claude-out': 20,
  'sonnet-in': 2, 'sonnet-write': 2.5, 'sonnet-keep': 4, 'sonnet-read': 0.1, 'sonnet-out': 10,
  'haiku-in': 0.1, 'haiku-write': 0.125, 'haiku-keep': 0.2, 'haiku-read': 0.01, 'haiku-out': 0.5,
};
const VOICE = 40; // dollars per million letters, for eleven_v4_turbo
/** Dollars for an hour of listening: every answer is written down twice, by scribe_v3_live and by scribe_v3, both with words to look out for. How long somebody spoke is only in the notes, so it follows from what they said: 14 letters for a second with the key down, measured on 24 December 2026. */
const EAR = 0.22 + 0.2 + 2 * 0.05, PACE = 14;
/** And for an hour of the drivers' wireless, written down once by scribe_v3, also with words to look out for, while it is being checked (lib/moderate.ts). */
const AIR = 0.2 + 0.05;
/** Dollars a month for the machine that everything runs on, and for the bucket at DigitalOcean Spaces with the nightly copies of its database (deploy/backup.sh): one price for up to 250 GB. was: before it became the larger one, with 4 processors and 8 GB. */
export const SERVER = { month: 64, since: '2026-12-26', was: 32 }, COPIES = { month: 5, since: '2026-12-25' };
/** And for the plan at ElevenLabs. Its credits come to about the same as VOICE and EAR, so it is not added to what was used: it is the least that a day costs, because credits that nobody uses are paid for too. */
export const PLAN = { month: 100, since: '2026-12-25' };
/** Dollars for one euro. The European Central Bank had 1.0695 on 24 December 2026. */
export const RATE = 1.07;
/** Of every payment: the VAT that is in the price, which Stripe pays for us (that of Greece: hardly anybody buys from elsewhere), and what Stripe keeps, 1.5% for the card and 3.5% for being the seller (lib/pay.ts). */
export const VAT = 0.24, FEE = { each: 0.25, part: 0.05 };

/** What is left of a payment, in euros, after the VAT in it and what Stripe keeps. */
export const kept = (cents: number) => cents / 100 / (1 + VAT) - FEE.each - (cents / 100) * FEE.part;

/** The letters that drivers said, by day, to go with the counts in `usage`. */
export const heard = sql`select (created_at at time zone 'Europe/Athens')::date as day, 'said:letters' as key, sum(length(text))::int as n from answers where not typed group by 1`;
/** What Claude and ElevenLabs took, in dollars. used: the counts of a day, by key. */
export const spent = (used: Record<string, number>) => ({
  claude: Object.entries(PRICE).reduce((sum, [what, price]) => sum + ((used['used:' + what] || 0) * price) / 1e6, 0),
  voice: ((used['used:voice-letters'] || 0) * VOICE) / 1e6 + ((used['said:letters'] || 0) / PACE / 3600) * EAR + ((used['used:air-ms'] || 0) / 3600e3) * AIR,
});

/** Over how many days, today included, the price of an answer is taken. */
export const LATELY = 7;
/** What one answer of a passenger costs, in euros: all that Claude and ElevenLabs took in the last days, at the prices above, by the answers of those days. The questions from the news and the wireless between drivers are in it as well: nobody counts them apart, and they are little. Null: nobody has been answered in those days. */
export async function answer(): Promise<number | null> {
  const used = await rows<{ key: string; n: number }>(sql`
    select key, sum(n)::float8 as n from (select day, key, n from usage where key like 'used:%' union all ${heard} union all select (created_at at time zone 'Europe/Athens')::date, 'said', count(*)::int from answers group by 1) u
    where day > ${today} - ${LATELY}::int group by key`);
  const u = Object.fromEntries(used.map((r) => [r.key, r.n])), { claude, voice } = spent(u);
  return u.said ? (claude + voice) / RATE / u.said : null;
}

/** A day's part of what is paid by the month, in euros. */
const part = (month: number) => (month * 12) / 365 / RATE;
/** What the machine and the copies cost on a day, in euros. */
export const machine = (day: string) => part((day >= SERVER.since ? SERVER.month : SERVER.was) + (day >= COPIES.since ? COPIES.month : 0));
/** What ElevenLabs costs on a day, in euros. dollars: what was used. */
export const voiced = (day: string, dollars: number) => Math.max(dollars / RATE, day >= PLAN.since ? part(PLAN.month) : 0);

/** paid: what players paid, without what went back to them. voice: ElevenLabs, for speaking and for listening, at least the plan's part of the day. server: with the copies. */
export type Day = { day: string; sold: number; paid: number; vat: number; stripe: number; claude: number; voice: number; server: number; profit: number };
/** since: the first day of which we know anything. Those before it cost nothing here, but only because nobody has counted. */
export async function money(days: number): Promise<{ list: Day[]; since: string | null }> {
  const [sales, used, [{ since }]] = await Promise.all([
    rows<{ day: string; sold: number; cents: number }>(sql`
      select to_char(d, 'YYYY-MM-DD') as day, count(p.id)::int as sold, coalesce(sum(p.cents), 0)::int as cents from generate_series(${today} - ${days - 1}::int, ${today}, interval '1 day') d
      left join passes p on p.kind = 'paid' and p.refunded_at is null and (p.created_at at time zone 'Europe/Athens')::date = d::date group by d order by d`),
    rows<{ day: string; key: string; n: number }>(sql`select to_char(day, 'YYYY-MM-DD') as day, key, n from (select day, key, n from usage where key like 'used:%' union all ${heard}) u where day > ${today} - ${days}::int`),
    rows<{ since: string | null }>(sql`
      select to_char(least((select min(day) from usage where key like 'used:%'), (select min((created_at at time zone 'Europe/Athens')::date) from passes where kind = 'paid')), 'YYYY-MM-DD') as since`),
  ]);
  const by = Map.groupBy(used, (u) => u.day);
  return {
    since,
    list: sales.map(({ day, sold, cents }) => {
      const dollars = spent(Object.fromEntries((by.get(day) || []).map((u) => [u.key, u.n]))), paid = cents / 100;
      const vat = paid - paid / (1 + VAT), stripe = sold * FEE.each + paid * FEE.part, claude = dollars.claude / RATE, known = since && day >= since, voice = known ? voiced(day, dollars.voice) : dollars.voice / RATE, server = known ? machine(day) : 0;
      return { day, sold, paid, vat, stripe, claude, voice, server, profit: paid - vat - stripe - claude - voice - server };
    }),
  };
}
/** All of them together. */
export const total = (list: Day[]) => list.reduce((a, b) => (Object.fromEntries(Object.entries(a).map(([k, v]) => [k, k === 'day' ? '' : +v + +b[k as keyof Day]])) as Day), { day: '', sold: 0, paid: 0, vat: 0, stripe: 0, claude: 0, voice: 0, server: 0, profit: 0 });
