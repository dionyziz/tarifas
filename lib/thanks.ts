// Says thank you to drivers who talk on the wireless like real cabbies: about work, traffic, the weather or a customer. A message and half a star, not often, and nothing at all for those who talk of something else: they never hear of it.
// Whatever the moderation writes down (lib/moderate.ts), Jev says in the same breath how much it is in role (ROLE in lib/talk/referee.ts). So it only works while that is on. /admin/wireless shows what came of every line.
import { sql } from 'drizzle-orm';
import { rows } from './db';
import { count, today } from './guard';

export const ENOUGH = 0.65; // of Jev, from 0 to 1: from here on it is in role. Scraps of a sentence that could be anything lie around 0.5
export const APART = 15; // minutes between two of them for the same driver
export const DAILY = 3; // and so many in a day of Athens
/** What came of a line that is in role. sent: they were thanked. soon: the last time was not long ago. most: they have had all of today's. told: they have told of a check, a closed street or a jam, and got a whole star for that instead (server/reports.ts). */
export type Outcome = 'sent' | 'soon' | 'most' | 'told';

/** at: when it was said. first: no other today. */
export async function due(player: string, at: number): Promise<{ outcome: Outcome; first: boolean }> {
  const said = sql`${new Date(at).toISOString()}::timestamptz`, day = (t: ReturnType<typeof sql>) => sql`(${t} at time zone 'Europe/Athens')::date`;
  const [{ n, soon }] = await rows<{ n: number; soon: boolean }>(sql`
    select count(*) filter (where thanks = 'sent' and ${day(sql`at`)} = ${day(said)})::int as n, coalesce(bool_or(at > ${said} - make_interval(mins => ${APART})), false) as soon
    from talks where player_id = ${player} and thanks in ('sent', 'told') and at > ${said} - interval '25 hours'`);
  return { outcome: soon ? 'soon' : n >= DAILY ? 'most' : 'sent', first: !n };
}
/** By day and for good, because the lines are gone after 48 hours. Nothing in it says who. */
export const tally = (outcome: Outcome | null, first: boolean) => count({ 'thanks:lines': 1, ...(outcome && { 'thanks:role': 1, [`thanks:${outcome}`]: 1 }), ...(outcome === 'sent' && first && { 'thanks:drivers': 1 }) });

/** An admin says that Jev was wrong about a line, or takes that back. id: of the line, or how it begins. False: there is none, or that is what it says already. */
export async function correct(id: string, wrong: boolean) {
  if (!/^[\da-f]{8}[\da-f-]{0,28}$/.test(id)) return false;
  const [r] = await rows(sql`
    with t as (update talks set amiss = ${wrong} where id::text like ${id + '%'} and role is not null and amiss <> ${wrong} returning at, thanks)
    insert into usage (day, key, n) select (at at time zone 'Europe/Athens')::date, case when thanks is null then 'thanks:missed' else 'thanks:wrong' end, count(*) * ${wrong ? 1 : -1}::int from t group by 1, 2
    on conflict (day, key) do update set n = greatest(0, usage.n + excluded.n) returning n`);
  return !!r;
}

export type Thanked = { day: string; lines: number; role: number; sent: number; soon: number; most: number; told: number; drivers: number; wrong: number; missed: number };
/** The last days on which somebody spoke, today first. lines: judged. role: of those, in role. sent: thanked. soon, most: not again yet, or not again that day. told: got a star for what they told of the street. drivers: how many different ones that was. wrong, missed: what an admin has marked, in role but should not be, and the other way round. */
export async function thanked(days = 7): Promise<Thanked[]> {
  const list = await rows<{ day: string; key: string; n: number }>(sql`select to_char(day, 'YYYY-MM-DD') as day, substr(key, 8) as key, n from usage where key like 'thanks:%' and day > ${today} - ${days}::int order by day desc`);
  return [...Map.groupBy(list, (r) => r.day)].map(([day, those]) => ({ day, lines: 0, role: 0, sent: 0, soon: 0, most: 0, told: 0, drivers: 0, wrong: 0, missed: 0, ...Object.fromEntries(those.map((r) => [r.key, r.n])) }));
}
