// Everything about one player at one glance, for the card that opens in /admin from wherever they stand (app/admin/(in)/player.tsx), and for Claude.
// A player is a browser, not a person: whoever deletes the cookie is somebody new.
import { sql } from 'drizzle-orm';
import { FIRST } from '../src/cities/signs.js';
import { around } from './bans';
import { cityOf, everywhere, type Id, streets } from './city';
import { holders, type Holder, type Kind } from './codes';
import { rows } from './db';
import { strikes, transcript, type Talk } from './moderate';
import { settled } from './settings';
import { done } from './stats';

export type Player = {
  id: string;
  /** taxi: the one they drive, or the last one we know of. */
  taxi: number | null; here: { city: Id; since: number; street: string; ride: boolean; away: boolean } | null;
  quiet: number; banned: number; // until when they may not speak on the radio, and not come in, or 0
  first: number | null; last: number | null; shifts: number; seconds: number; km: number; rides: number; today: number;
  cities: { city: Id; shifts: number }[]; // where they have driven, the one with the most shifts first
  pass: Holder['now']; bought: number; // cents
  known: Awaited<ReturnType<typeof around>>; // their addresses, and who else came from there
  strikes: number; said: Pick<Talk, 'id' | 'at' | 'text' | 'strike' | 'trouble'>[]; lines: number; // the last things they said on it, and how many there are
};
const WHOLE = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/, SHORT = /^[\da-f]{8}$/, LAST = 5;

/** The whole id of somebody by its first eight letters, which is how they are called where people and Claude read it. */
export async function named(name: string): Promise<string | null> {
  if (WHOLE.test(name)) return name;
  if (!SHORT.test(name)) return null;
  const known = await rows<{ id: string }>(sql`select id from players where id between ${`${name}-0000-0000-0000-000000000000`}::uuid and ${`${name}-ffff-ffff-ffff-ffffffffffff`}::uuid limit 2`);
  return known.length === 1 ? known[0].id : null;
}
/** who: an id, its first eight letters, or the number of a taxi that is being driven now, in the city `at`: every city has a number 7. Null: there is nobody by that name. By a whole id there always is: of somebody who has only just come, or had everything about them deleted, we know nothing else. */
export async function player(who: string | number, at: Id = FIRST): Promise<Player | null> {
  const here = (await everywhere()).flatMap(({ city, now }) => now.drivers.map((d) => ({ ...d, city }))).find((d) => (typeof who === 'number' ? d.city === at && d.licence === who : d.id.startsWith(who))), id = here?.id || (typeof who === 'string' && (await named(who)));
  if (!id) return null;
  const now = Date.now(), [[p], shifts, rode, has, bad, talks, { quiet, banned }, street, known] = await Promise.all([
    rows<{ first: number; last: number }>(sql`select (extract(epoch from created_at) * 1000)::float8 as first, (extract(epoch from seen_at) * 1000)::float8 as last from players where id = ${id}`),
    rows<{ city: string; shifts: number; seconds: number; km: number }>(sql`select city, count(*)::int as shifts, coalesce(sum(seconds), 0)::int as seconds, coalesce(sum(km), 0)::float8 as km from sessions where player_id = ${id} group by city order by shifts desc, city`),
    done([id]), holders([id]), strikes(id), transcript({ player: id }), settled(), here ? streets(here.city) : null, around(id),
  ]);
  const sum = (what: 'shifts' | 'seconds' | 'km') => shifts.reduce((n, s) => n + s[what], 0), still = (t = 0) => (t > now ? t : 0), mine = rode.get(id), pass = has.get(id);
  return {
    id, taxi: here?.licence ?? talks.talks[0]?.licence ?? null, here: here ? { city: here.city, since: here.since, street: street?.[here.licence] || '', ride: here.ride, away: here.away } : null,
    quiet: still(quiet[id]), banned: still(banned[id]),
    first: p?.first ?? null, last: p?.last ?? null, shifts: sum('shifts'), seconds: sum('seconds'), km: sum('km'), cities: shifts.map((s) => ({ city: cityOf(s.city), shifts: s.shifts })), rides: mine?.all || 0, today: mine?.today || 0, pass: pass?.now || null, bought: pass?.bought || 0, known,
    strikes: bad.length, said: talks.talks.slice(0, LAST).map(({ id, at, text, strike, trouble }) => ({ id, at, text, strike, trouble })), lines: talks.of || 0,
  };
}
export const ORDERS = ['hours', 'rides', 'days'] as const;
export type Order = (typeof ORDERS)[number];
const COLUMN: Record<Order, string> = { hours: 'seconds', rides: 'rides', days: 'days' };
/** days: different ones on which they began a shift, by the calendar of Athens. rides: brought to their end. last: when they were last at the wheel. bought: cents for passes, without what went back. free: the kinds of code that nobody paid for and that they have or had. */
export type Top = { id: string; days: number; shifts: number; seconds: number; rides: number; last: number; pass: Holder['now']; bought: number; free: Kind[] };
type Row = Pick<Top, 'id' | 'days' | 'shifts' | 'seconds' | 'rides' | 'last'>;
const FRESH = 60_000, counted = new Map<string, { at: number; is: Promise<Row[]> }>(); // milliseconds. The count goes over every shift there ever was, and get_stats is asked often: whoever asks for the same within a minute gets the same
/** The players with the most hours at the wheel, rides or days, in all cities together and since the first day, the first of them first. Who is level in rides or days comes by the hours. What they paid is read anew every time: an admin can change it. */
export async function top(by: Order = 'hours', most = 20): Promise<Top[]> {
  const key = `${by} ${most}`, was = counted.get(key), now = was && Date.now() - was.at < FRESH ? was : { at: Date.now(), is: rows<Row>(sql`
    select * from (
      select s.player_id as id, count(distinct (s.started_at at time zone 'Europe/Athens')::date)::int as days, count(*)::int as shifts, coalesce(sum(s.seconds), 0)::int as seconds, coalesce(max(r.n), 0)::int as rides, (extract(epoch from max(s.seen_at)) * 1000)::float8 as last
      from sessions s left join (select player_id, count(*)::int as n from rides where outcome = 'paid' group by player_id) r on r.player_id = s.player_id group by s.player_id
    ) p order by ${sql.raw(COLUMN[by] || COLUMN.hours)} desc, seconds desc, id limit ${most}`) };
  if (now !== was) counted.set(key, now), now.is.catch(() => counted.get(key) === now && counted.delete(key));
  const list = await now.is, has = await holders(list.map((p) => p.id));
  return list.map((p) => { const h = has.get(p.id); return { ...p, pass: h?.now || null, bought: h?.bought || 0, free: h?.free || [] }; });
}
/** Who is kept out of the city now, whoever comes back last at the end. */
export async function barred() {
  const now = Date.now();
  return Object.entries((await settled()).banned).filter(([, until]) => until > now).map(([player, until]) => ({ player, until })).sort((a, b) => a.until - b.until);
}
