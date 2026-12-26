// Keeps the drivers' wireless bearable, while an admin has this switched on (moderate in lib/settings.ts). Whatever somebody has said is written down, Jev says whether it could be anything, and if so Claude decides whether it is a strike: first the small one, and then the large one has the last word.
// Swear words are none: it is about attacks on others, hatred, extreme obscenity, and contacts asked for or given out (lib/talk/referee.ts). Every strike takes them off the air at once, the next one in the same week for longer. The city server runs this (server/index.ts), and /admin/wireless shows it.
// What an admin says from the base is written down between their lines, because they answer it, and judged by nobody.
// No sound is ever kept. The words are deleted after 48 hours, whether this is on or not, and they are in no copy of the database (deploy/backup.sh).
import { FIRST } from '../src/cities/signs.js';
import { sql } from 'drizzle-orm';
import { FINE, RATE, decode, isFine } from '../src/game/adpcm.js';
import { BASE } from '../src/game/wire.js';
import { rows } from './db';
import { holds } from './find';
import { hold, settled } from './settings';
import { retire } from './strikes';
import { type Heard, ROLE, type Ruling } from './talk/referee';
import type { Services } from './talk/services';
import { ENOUGH, type Outcome, due, tally } from './thanks';
import { why } from './why';

export const CUTS = [{ mins: 5, is: '5 λεπτά' }, { mins: 60, is: '1 ώρα' }, { mins: 24 * 60, is: '1 μέρα' }]; // how long a strike takes them off the air: the first one, the second, and the third and all after it ...
export const SPAN = 7; // ... in so many days
const cut = (n: number) => CUTS[Math.min(n, CUTS.length) - 1];
export const KEEP = 48; // hours that the words are kept
export const DOUBT = 0.15; // of Jev, from 0 to 1: from here on Claude is asked, first the small one ...
export const SURE = 0.4; // ... and from here on the large one at once: the worst is what has to end first
const TALK = 180_000, LINES = 6; // how far back Claude is told what others said, and how much of it
const LATE = 120_000; // when something was wrong for a while: a warning that comes later than this is about nothing any more
const LEAST = 0.4; // seconds: a slip of the finger

export type Kind = Exclude<Ruling['verdict'], 'none'>;
/** What somebody has just said, as it came from their page: a tenth of a second in each piece, all of them as the others heard it or all of them finer. licence: BASE if it was an admin. */
export type Spoken = { id: string; licence: Heard['licence']; at: number; pieces: Uint8Array[] };
/** secs: so long they are off the air. next: and so long the next time. */
export type Strike = { secs: number; next: number; kind: Kind };
/** city: whose channel it is. report: they have said this, which may be news of the street. True if that has brought them a star (server/reports.ts). */
type Outside = { city?: string; ears: Pick<Services, 'words' | 'doubt' | 'referee' | 'appeal'>; told: (id: string, s: Strike) => void; thank?: (id: string) => void; report?: (said: { id: string; licence: number; at: number }, text: string) => boolean; now?: () => number };

const FULL = 0.7, FAINT = 0.02; // how loud the loudest moment is made, and the faintest that is taken for a voice
/** As a file that anybody can read. */
export const wav = (pieces: Uint8Array[]) => sheet(pieces.filter((p) => p.length > 4).map((p) => decode(p) as Float32Array), pieces.some(isFine) ? FINE : RATE);
/** The same from samples between -1 and 1. Some microphones are very quiet: all of it is made louder at once, so that nothing jumps in the middle of a word. */
export function sheet(sound: Float32Array[], rate: number) {
  let peak = FAINT;
  for (const s of sound) for (const x of s) peak = Math.max(peak, Math.abs(x));
  const gain = FULL / peak, n = sound.reduce((sum, s) => sum + s.length, 0), out = new Uint8Array(44 + n * 2), v = new DataView(out.buffer);
  const word = (at: number, text: string) => [...text].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF'), v.setUint32(4, 36 + n * 2, true), word(8, 'WAVEfmt '), v.setUint32(16, 16, true), v.setUint16(20, 1, true), v.setUint16(22, 1, true);
  v.setUint32(24, rate, true), v.setUint32(28, rate * 2, true), v.setUint16(32, 2, true), v.setUint16(34, 16, true), word(36, 'data'), v.setUint32(40, n * 2, true);
  let at = 44;
  for (const s of sound) for (const x of s) v.setInt16(at, Math.round(x * gain * 32767), true), (at += 2);
  return { file: out, secs: n / rate };
}

/** Whether Claude has to say the last word. doubt: the highest of Jev's, or null if it did not answer. small: what the small one thinks, who is not asked when Jev is as good as sure. */
export const grave = (doubt: number | null, small: Ruling['verdict'] | null) => (doubt !== null && doubt >= SURE) || (small !== null && small !== 'none');

/** Listens. Several at once, but what one of them says in the order in which they said it, and each line knows what was said before it. */
export class Moderator {
  private before: (Heard & { at: number })[] = [];
  private order: Promise<unknown> = Promise.resolve();
  private turns = new Map<string, Promise<void>>(); // the last thing that each of them has said, for as long as it takes. In a quarrel one waited for the lines of all the others
  constructor(private o: Outside) {}
  heard(s: Spoken): Promise<void> {
    const { file, secs } = wav(s.pieces), last = this.turns.get(s.id);
    if (secs < LEAST) return last ?? Promise.resolve();
    const words = this.o.ears.words(file, secs).then((text) => ({ text, trouble: null }), (e) => ({ text: '', trouble: why(e) }));
    const before = (this.order = this.order.then(() => words).then((w) => this.note(s, w.text))) as Promise<Heard[]>;
    const turn = Promise.all([words, before, last]).then(([w, b]) => this.weigh(s, file, secs, w, b)).catch((e) => console.warn('[wireless]', why(e)));
    this.turns.set(s.id, turn);
    return turn.then(() => void (this.turns.get(s.id) === turn && this.turns.delete(s.id)));
  }
  /** Keeps it for those who speak next, and gives what was said just before. */
  private note({ licence, at }: Spoken, text: string): Heard[] {
    const before = this.before.filter((b) => at - b.at < TALK).slice(-LINES);
    if (text) this.before = [...before, { licence, text, at }];
    return before;
  }
  /** Whether it is a strike. Without Jev Claude hears all of it. Before anybody is cut off it is written down once more, without a hint of what to expect, and the large one decides on both: nobody gets a strike for a word that was misheard. role: how much it sounds like a real cabbie, if we want to know and Jev has said. */
  private async rule(said: Heard, before: Heard[], cabbies: boolean, again: () => Promise<string>): Promise<Ruling & { role: number | null }> {
    const { ears } = this.o, none = { verdict: 'none', why: '' } as const;
    const jev = await ears.doubt(said.text, cabbies).catch((e) => console.warn('[wireless] Jev:', why(e).slice(0, 40))); // no more of it: it could have the words in it
    const role = jev?.role ?? null, doubt = jev ? Math.max(...Object.values(jev.doubt)) : null;
    if (doubt !== null && doubt < DOUBT) return { ...none, role };
    if (!grave(doubt, grave(doubt, null) ? null : (await ears.referee(said, before)).verdict)) return { ...none, role };
    const text = await again();
    return { ...(text ? await ears.appeal(said, text, before) : none), role };
  }
  private async weigh({ id, licence, at }: Spoken, file: Uint8Array<ArrayBuffer>, secs: number, { text, trouble }: { text: string; trouble: string | null }, before: Heard[]) {
    if (!text && !trouble) return; // only noise
    const city = this.o.city ?? FIRST, then = sql`${new Date(at).toISOString()}::timestamptz`;
    if (licence === BASE) return void (await rows(sql`insert into talks (city, at, secs, text, trouble) values (${city}, ${then}, ${secs}::real, ${text}, ${trouble}) returning id`));
    const now = this.o.now?.() ?? Date.now(), { thanks } = await settled();
    let r: Ruling & { role: number | null } = { verdict: 'none', why: '', role: null };
    if (text && now - at > LATE) trouble = 'Άργησε, και δεν ελέγχθηκε.';
    else if (text) r = await this.rule({ licence, text }, before, thanks === 'on', () => this.o.ears.words(file, secs, { terms: [] })).catch((e) => ((trouble = why(e)), r));
    const kind = r.verdict === 'none' ? null : r.verdict, had = kind ? await strikes(id) : [], counts = !kind || !((await settled()).quiet[id] > at); // what they said before they were cut off for the last one is still the same outburst
    const role = kind ? null : r.role, told = !kind && !!text && thanks === 'on' && !!this.o.report?.({ id, licence, at }, text); // whoever attacks somebody is not thanked for the traffic report that came with it
    const good = told ? { outcome: 'told' as const, first: false } : role !== null && role >= ENOUGH ? await due(id, at) : null;
    const [kept] = await rows(sql`
      insert into talks (city, player_id, licence, at, secs, text, strike, why, counts, trouble, role, thanks) select ${city}, id, ${licence}::int, ${then}, ${secs}::real, ${text}, ${kind}, ${kind ? r.why : ''}, ${counts}, ${trouble}, ${role}::real, ${good && good.outcome}
      from players where id = ${id} returning id`); // whoever has had everything about them deleted is not there any more
    if (!kept) return;
    if (good?.outcome === 'sent') this.o.thank?.(id);
    if (role !== null || told) await tally(good && good.outcome, !!good?.first);
    if (!kind || !counts) return;
    const n = had.length + 1, { mins } = cut(n);
    await quieten(id, (this.o.now?.() ?? Date.now()) + mins * 60e3); // the city hears of it at once, and if they speak at this moment it ends there
    this.o.told(id, { secs: mins * 60, next: cut(n + 1).mins * 60, kind });
  }
}

/** When the strikes were that still count for somebody, the last one first. */
export const strikes = async (player: string) => (await rows<{ at: number }>(sql`select (extract(epoch from at) * 1000)::float8 as at from talks where player_id = ${player} and strike is not null and counts and at > now() - make_interval(days => ${SPAN}) order by at desc`)).map((r) => r.at);

/** The last quarrel: at least MANY strikes with not more than NEAR minutes from the first to the last of any MANY of them, whoever got them, in the same city: each has a channel of its own. Null: there was none in the last hours. */
const MANY = 3, NEAR = 10;
export async function quarrel(hours = 6) {
  const every = await rows<{ player: string; at: number; city: string }>(sql`select player_id as player, (extract(epoch from at) * 1000)::float8 as at, city from talks where strike is not null and counts and at > now() - make_interval(hours => ${hours}) order by at`);
  return [...new Set(every.map((t) => t.city))].flatMap((city) => last(every.filter((t) => t.city === city)) ?? []).sort((a, b) => b.to - a.to)[0] ?? null;
}
function last(all: { player: string; at: number; city: string }[]) {
  const close = (i: number) => i >= MANY - 1 && all[i].at - all[i - MANY + 1].at <= NEAR * 60e3, end = all.findLastIndex((_, i) => close(i));
  if (end < 0) return null;
  let from = end;
  while (close(from - 1)) from--;
  const those = all.slice(from - MANY + 1, end + 1);
  return { city: those[0].city, strikes: those.length, drivers: new Set(those.map((t) => t.player)).size, from: those[0].at, to: all[end].at };
}

/** Off the air until then, or longer if they were already, or with 0 back on it. */
export async function quieten(who: string, until: number) {
  await hold('quiet', who, until && Math.max(until, (await settled()).quiet[who] || 0));
}
/** An admin lets them speak again: they start anew. */
export async function pardon(who: string) {
  await rows(sql`update talks set counts = false where player_id = ${who} and strike is not null and counts returning id`);
  await quieten(who, 0);
}
/** When somebody is back on the air at the latest, if it was the nth strike that cut them off. Longer than that is the word of an admin. */
const back = (n: number, at: number) => at + LATE + cut(n).mins * 60e3;
/** An admin takes one strike back, and if they are off the air for that one they may speak again. False: there is none, or it does not count anyway. */
export async function forgive(strike: string) {
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(strike)) return false;
  const [r] = await rows<{ player: string; at: number }>(sql`update talks set counts = false where id = ${strike} and strike is not null and counts returning player_id as player, (extract(epoch from at) * 1000)::float8 as at`);
  if (!r) return false;
  const [others, { quiet }] = await Promise.all([strikes(r.player), settled()]);
  if (!(others[0] > r.at) && quiet[r.player] <= back(others.length + 1, r.at)) await quieten(r.player, 0);
  return true;
}

/** Deletes what is old. */
export async function prune() {
  const old = sql`at < now() - make_interval(hours => ${KEEP})`;
  await rows(sql`delete from talks where ${old} and strike is null returning id`), await retire(SPAN);
  await rows(sql`update talks set text = '', why = '', trouble = null where ${old} and (text <> '' or why <> '' or trouble is not null) returning id`);
}

/** player, licence: null if it was an admin. */
export type Talk = { id: string; city: string; player: string | null; licence: number | null; at: number; secs: number; text: string; strike: Kind | null; why: string; counts: boolean; trouble: string | null; role: number | null; thanks: Outcome | null; amiss: boolean };
/** in_role: also those that brought nothing, because the driver had been thanked shortly before, or often enough. */
export const ONLY = ['strikes', 'unchecked', 'thanked', 'in_role', 'not_in_role', 'marked_wrong'] as const;
const THOSE = { strikes: sql`t.strike is not null`, unchecked: sql`t.trouble is not null`, thanked: sql`t.thanks = 'sent'`, in_role: sql`t.thanks is not null`, not_in_role: sql`t.role is not null and t.thanks is null`, marked_wrong: sql`t.amiss` };
/** What an admin looks for in what was said. at: around that moment. minutes: only the last so many. page: further back, from the last thing said. */
export type Look = { city?: string; player?: string; text?: string; only?: (typeof ONLY)[number]; at?: number; minutes?: number; page?: number };
const PAGE = 100, AROUND = 40; // before that moment, and as many after it
const talk = sql`t.id, t.city, t.player_id as player, t.licence, (extract(epoch from t.at) * 1000)::float8 as at, t.secs, t.strike, t.counts, t.role, t.thanks, t.amiss`, fresh = sql`t.at > now() - make_interval(hours => ${KEEP})`;

const from = ({ city, player, text = '', only, minutes }: Look) => sql`from talks t where ${fresh} and ${holds(sql`t.text`, text)} ${city ? sql`and t.city = ${city}` : sql``} ${player ? sql`and t.player_id = ${player}` : sql``} ${only ? sql`and ${THOSE[only]}` : sql``} ${minutes ? sql`and t.at > now() - make_interval(mins => ${minutes})` : sql``}`;

/** What was said in the last 48 hours. The latest first, or around a moment in the order in which it was said. sooner, later: there is more on that side. of: how much there is, not known around a moment. */
export async function transcript({ at, page = 0, ...look }: Look = {}) {
  const those = from(look), what = sql`${talk}, t.text, t.why, t.trouble`;
  if (at !== undefined) {
    const then = sql`${new Date(at).toISOString()}::timestamptz`;
    const [past, next] = await Promise.all([rows<Talk>(sql`select ${what} ${those} and t.at <= ${then} order by t.at desc, t.id limit ${AROUND + 1}`), rows<Talk>(sql`select ${what} ${those} and t.at > ${then} order by t.at, t.id desc limit ${AROUND + 1}`)]);
    return { talks: [...past.slice(0, AROUND).reverse(), ...next.slice(0, AROUND)], sooner: past.length > AROUND, later: next.length > AROUND, of: null };
  }
  const [list, [{ of }]] = await Promise.all([rows<Talk>(sql`select ${what} ${those} order by t.at desc, t.id limit ${PAGE} offset ${page * PAGE}`), rows<{ of: number }>(sql`select count(*)::int as of ${those}`)]);
  return { talks: list, sooner: of > (page + 1) * PAGE, later: page > 0, of };
}

export const QUARTER = 15 * 60e3;
/** When it was said: how many lines there are in each quarter of an hour that is kept, the last one being the one that has just begun. since: when the first of them began. */
export async function quarters(look: Look = {}) {
  const now = Math.floor(Date.now() / QUARTER), n = (KEEP * 3600e3) / QUARTER, lines = Array<number>(n).fill(0);
  for (const r of await rows<{ q: number; n: number }>(sql`select floor(extract(epoch from t.at) * 1000 / ${QUARTER}::int)::int as q, count(*)::int as n ${from(look)} group by 1`)) if (r.q > now - n && r.q <= now) lines[n - 1 - (now - r.q)] = r.n;
  return { since: (now - n + 1) * QUARTER, lines };
}
/** How much is said in each city: lines that are kept, those of the last hour, and when somebody was last heard. */
export const chatter = () => rows<{ city: string; lines: number; hour: number; last: number }>(sql`select t.city, count(*)::int as lines, (count(*) filter (where t.at > now() - interval '1 hour'))::int as hour, (extract(epoch from max(t.at + make_interval(secs => t.secs))) * 1000)::float8 as last from talks t where ${fresh} group by t.city`);

/** One of the drivers with strikes. at: of those that count, the first one first. since: what they have said after the first one that was no strike, as far as it is still kept. */
export type Struck = { player: string; licence: number; at: number[]; kinds: Kind[]; since: number };
/** For /admin/wireless. strikes: all of the last week, also those that do not count, without the words once those are gone; nth: which one of theirs it is, 0 if it does not count, and for how long that one took them off the air. And in off who may not speak now, and whether it was the AI. */
export async function wireless() {
  const [bad, after, { quiet, radio, moderate, thanks }] = await Promise.all([
    rows<Talk & { player: string; licence: number }>(sql`select ${talk}, case when ${fresh} then t.text else '' end as text, case when ${fresh} then t.why else '' end as why, null as trouble from talks t where t.strike is not null and t.at > now() - make_interval(days => ${SPAN}) order by t.at desc limit 200`),
    rows<{ player: string; n: number }>(sql`
      select t.player_id as player, count(*)::int as n from talks t join (select player_id, min(at) as first from talks where strike is not null and counts and at > now() - make_interval(days => ${SPAN}) group by player_id) f
      on f.player_id = t.player_id and t.at > f.first where t.strike is null and ${fresh} group by t.player_id`),
    settled(),
  ]), now = Date.now(), drivers = new Map<string, Struck>(), nth = new Map<string, number>();
  for (const t of bad.filter((t) => t.counts).reverse()) {
    const d = drivers.get(t.player) || { player: t.player, licence: t.licence, at: [], kinds: [], since: after.find((a) => a.player === t.player)?.n || 0 };
    d.at.push(t.at), d.kinds.push(t.strike!), (d.licence = t.licence), drivers.set(t.player, d), nth.set(t.id, d.at.length);
  }
  const off = Object.entries(quiet).filter(([, until]) => until > now).map(([who, until]) => {
    const at = drivers.get(who)?.at || [];
    return { player: who, until, licence: bad.find((t) => t.player === who)?.licence ?? null, strikes: at.length, ai: !!at.length && until <= back(at.length, at[at.length - 1]) };
  });
  return { on: !!radio && moderate, radio: !!radio, moderate, thanks, strikes: bad.map((t) => { const n = nth.get(t.id) || 0; return { ...t, nth: n, off: n ? cut(n).is : '' }; }), drivers: [...drivers.values()], off };
}
