// Small things that happen on the road: children with carols, an alcohol test, a street market in the way. The notes of a shift tell of them (lib/log.ts).
// Here each gets a row of its own as the notes come in, so that /admin can say how many met them without reading any notes again.
import { sql } from 'drizzle-orm';
import { events, type Note } from '../db/schema';
import { db, rows } from './db';
import { today } from './guard';

/** What there is to meet. Each: what /admin calls it, what get_stats calls it, and what people made of it, as far as that is worth telling. */
export const KINDS = {
  kalanta: ['Κάλαντα στο παράθυρο', 'carols', { coin: 'έδωσαν κέρμα', free: 'δεν είχαν ψιλά', no: 'είπαν όχι ή τίποτα', left: 'έφυγαν στη μέση', gone: 'έφυγαν πριν απαντήσουν' }],
  seller: ['Πλανόδιος στο φανάρι', 'street_seller', { tree: 'πήραν δεντράκι', magnet: 'πήραν μαγνητάκι', dog: 'πήραν σκυλάκι', fringe: 'πήραν κρόσσια', leopard: 'πήραν τιμόνι λεοπάρ', lights: 'πήραν μπλε φωτάκια', doily: 'πήραν σεμεδάκι', nuts: 'πήραν κάστανα', souvlaki: 'πήραν σουβλάκι', coffee: 'πήραν φρέντο', no: 'είπαν όχι ή τίποτα', left: 'έφυγαν πριν απαντήσουν' }],
  washer: ['Τζαμάς στο φανάρι', 'windscreen_washer', { paid: 'έδωσαν το ευρώ', no: 'είπαν όχι ή τίποτα', left: 'έφυγαν με τους αφρούς' }],
  repair: ['Πελάτης με συνεργείο', 'mechanic', { brakes: 'έφτιαξαν φρένα', tyres: 'έβαλαν λάστιχα', yes: 'είπαν ναι', no: 'είπαν όχι ή τίποτα' }],
  gps: ['Πελάτης που πουλάει GPS', 'gps_dealer', { yes: 'το αγόρασαν', no: 'είπαν όχι ή τίποτα', soon: 'δεν είχαν αρκετά, το άκουσαν μόνο' }],
  check: ['Αλκοτέστ', 'alcohol_test', { blew: 'φύσηξαν', again: 'πέρασαν με ένα νεύμα', left: 'έφυγαν στη μέση', ran: 'δεν σταμάτησαν' }],
  market: ['Λαϊκή', 'street_market', { in: 'μπήκαν μέσα' }],
  march: ['Πορεία', 'march', { in: 'μπήκαν μέσα' }],
  // all of them by name: with one alone under it, the number of the row was read as the number of that one
  omen: ['Παράξενα στον δρόμο, 12 είδη μαζί', 'strange_sights', {
    aliens: 'ιπτάμενος δίσκος ή τρία φώτα', ghosts: 'φαντάσματα', agents: 'πράκτορες', moustache: 'ο μουστάκιας με την εφημερίδα', cats: 'γάτες', birds: 'περιστέρια', under: 'κάτι στο φρεάτιο', phones: 'πιάτα και καρτοτηλέφωνα',
    power: 'λάμπες και διακόπτης', money: 'λεφτά στον δρόμο', football: 'διαιτητής', spray: 'αεροπλάνα',
  }],
  air: ['Ασύρματος', 'wireless', { spoke: 'μίλησαν', heard: 'άκουσαν' }],
  thanks: ['Ευχαριστώ για τον ασύρματο', 'thanked_on_wireless', { star: 'πήραν μισό αστέρι', full: 'είχαν παντού πέντε' }],
  nudge: ['Το κουμπί του ασυρμάτου ζήτησε νέα του δρόμου', 'asked_for_news', { check: 'για μπλόκο', closed: 'για κλειστό δρόμο', jam: 'για κίνηση' }],
  told: ['Είπαν πρώτοι νέα του δρόμου', 'told_the_news', { asked: 'αφού το ζήτησε το κουμπί', check: 'μπλόκο', closed: 'κλειστό δρόμο', jam: 'κίνηση' }],
  refuse: ['«Δεν πάω»', 'ride_refused', { left: 'ο πελάτης κατέβηκε', deal: 'έδωσε παραπάνω και πήγαν' }],
  smoke: ['Τσιγάρο', 'cigarette', {}],
  freddo: ['Φρέντο', 'freddo', {}],
  palm: ['Μούντζα', 'open_palm', {}],
  cross: ['Σταυρός έξω από εκκλησία', 'crossed_themselves', {}],
  fireworks: ['Πυροτεχνήματα της Πρωτοχρονιάς', 'fireworks', {}],
} as const satisfies Record<string, readonly [string, string, Record<string, string>]>;
export type Kind = keyof typeof KINDS;
/** The same for whoever reads get_stats. */
export const DID = {
  carols: 'coin: let them sing and paid. free: let them sing and had no money yet. no: said no, or nothing. left: let them sing and drove off in the middle. gone: drove off while they asked; until 24 Dec 2026, 20:30 a few of these are under left', alcohol_test: 'blew: took it. again: waved through, they had just been at another one. left: drove off in the middle. ran: did not stop',
  street_seller: 'comes at a red light once the driver can pay for something they do not have. tree, magnet, dog, and since 25 Dec 2026 fringe, leopard (a cover for the wheel), lights and doily (over the dashboard): bought it, with the money of the game. nuts: chestnuts, from somebody with a fire on the pavement beside whom they stopped. souvlaki: from a grill with its spit outside, beside which they stopped. coffee: a new freddo, brought out of a café before which they stopped. no: said no, or nothing. left: drove off while he asked',
  windscreen_washer: 'comes at a red light and washes in any case. paid: gave him a euro of the game. no: said no, or nothing. left: drove off before he was done, with foam on the glass',
  mechanic: 'a passenger who owns a workshop. yes, no: what the driver said to the offer; no is also nothing. brakes, tyres: paid for at the end of that ride, so each of these is one of the yes',
  gps_dealer: 'a passenger who sells a GPS for 90 € of the game, to whoever has them. yes: bought it. no: said no, or nothing. soon: had less, and only heard that there is one',
  ride_refused: 'left: the driver would not go there and the passenger got out. deal: they promised more and the driver took them',
  thanked_on_wireless: 'saw the message because they had talked like real cabbies. star: and got half a star on the worst of their last 30 rides. full: all of these had five already',
  asked_for_news: 'the button of the wireless lit up after they had come by something that others would want to know, at most once in 20 minutes: check, closed or jam. told_the_news of these with asked: told it',
  told_the_news: 'were the first to tell of it on the wireless, it was true, and it brought them a star. asked: within two minutes of the button lighting up; those are under check, closed or jam as well',
  street_market: 'near: came by. in: and drove into it', march: 'near: came by. in: and drove into it', strange_sights: 'players and times of the whole are of all twelve kinds together. By the theme of the story that they prove; only aliens are flying saucers, or three lights at night',
};
const MOST = 40; // rows from one report. Half a minute of driving has two or three
const word = (v: unknown) => (typeof v === 'string' && /^[a-z]{1,20}$/.test(v) ? v : 'other');

type Row = { t: number; what: Kind; how: string; secs?: number };
/** What a report tells of them. 0023_events.sql did the same for the notes from before. */
export function found(items: Note[]): Row[] {
  const out: Row[] = [];
  for (const [t, what, more] of items) {
    const m = (more && typeof more === 'object' ? more : {}) as Record<string, unknown>, add = (kind: Kind, how: string, secs?: number) => out.push({ t: Math.min(Math.max(t, 0), 1e6), what: kind, how, ...(secs !== undefined && { secs }) });
    if (what === 'kalanta') add('kalanta', m.left ? (m.yes ? 'left' : 'gone') : !m.yes ? 'no' : Number(m.coin) > 0 ? 'coin' : 'free');
    else if (what === 'seller') add('seller', m.left ? 'left' : m.yes ? word(m.ware) : 'no');
    else if (what === 'washer') m.missed || add('washer', m.left ? 'left' : m.yes ? 'paid' : 'no');
    else if (what === 'mechanic') add('repair', m.yes ? 'yes' : 'no');
    else if (what === 'repaired') add('repair', word(m.part));
    else if (what === 'dealer') add('gps', m.soon ? 'soon' : m.yes ? 'yes' : 'no');
    else if (what === 'check') add('check', m.ran ? 'ran' : m.left ? 'left' : m.again ? 'again' : 'blew', typeof m.secs === 'number' ? Math.round(Math.min(Math.max(m.secs, 0), 3600)) : undefined);
    else if (what === 'closed') add(m.kind === 'march' ? 'march' : 'market', m.in ? 'in' : 'near');
    else if (what === 'omen') add('omen', word(m.theme));
    else if (what === 'fireworks') add('fireworks', 'saw');
    else if (what === 'air') add('air', 'spoke');
    else if (what === 'thanks') add('thanks', m.stars ? 'star' : 'full');
    else if (what === 'nudge') add('nudge', word(m.what));
    else if (what === 'told') add('told', word(m.what)), m.asked && add('told', 'asked');
    else if (what === 'refused' || what === 'deal') add('refuse', what === 'deal' ? 'deal' : 'left');
    else if (what === 'used') {
      if (m['air heard']) add('air', 'heard');
      if (m.smoke) add('smoke', 'lit');
      if (m.freddo) add('freddo', 'sipped');
      if (m.palm) add('palm', 'given');
      if (m.cross) add('cross', 'made');
    }
  }
  return out.slice(0, MOST);
}
export async function note(visit: string, items: Note[]) {
  const list = found(items);
  if (list.length) await (await db()).insert(events).values(list.map((e) => ({ visit, ...e }))).onConflictDoNothing(); // the same report may come twice
}

export type Met = { what: Kind; players: number; times: number; wait: number | null; since: number; how: { how: string; players: number; times: number }[]; days: { day: string; players: number; times: number }[] };
/** How many met each of them in the last days, today included. since: the first time in those days. wait: seconds, for half of them it was less. */
export async function met(days: number): Promise<Met[]> {
  const list = await rows<{ what: Kind; how: string | null; day: string | null; players: number; times: number; wait: number | null; since: number }>(sql`
    with e as (
      select e.what, e.how, e.secs, e.at, s.player_id as who, to_char(e.at at time zone 'Europe/Athens', 'YYYY-MM-DD') as day from events e join sessions s on s.visit = e.visit
      where e.at >= ((${today} - ${days - 1}::int)::timestamp at time zone 'Europe/Athens'))
    select what, how, day, count(distinct who)::int as players, count(*)::int as times, (percentile_cont(0.5) within group (order by secs))::float as wait, (extract(epoch from min(at)) * 1000)::float8 as since
    from e group by grouping sets ((what), (what, how), (what, day)) order by day desc, players desc`);
  return (Object.keys(KINDS) as Kind[]).flatMap((what) => {
    const mine = list.filter((r) => r.what === what), all = mine.find((r) => r.how === null && r.day === null);
    if (!all) return [];
    const { players, times, wait, since } = all, few = (r: { players: number; times: number }) => ({ players: r.players, times: r.times });
    return [{ what, players, times, wait, since, how: mine.flatMap((r) => (r.how === null ? [] : [{ how: r.how, ...few(r) }])), days: mine.flatMap((r) => (r.day === null ? [] : [{ day: r.day, ...few(r) }])) }];
  });
}

/** Who speaks on the wireless. people: different ones, times: how often somebody pressed the key, minutes: of the five-minute stretches in which two or more spoke, so that somebody was answered. back: of the people of a day, those who had spoken on a day before it. since: when the first of all was noted. again: how many of `people` spoke on more than one day. */
export type Talk = { since: number | null; people: number; heard: number; again: number; days: { day: string; people: number; back: number; times: number; minutes: number }[]; hours: { at: number; people: number; times: number }[] };
/** The last days, today included, and the last 24 hours one by one. A report brings what was said in the half minute before it, so the times are that exact. */
export async function talk(days: number): Promise<Talk> {
  const said = sql`select e.how, e.at, e.at at time zone 'Europe/Athens' as t, s.who from events e join lateral (select player_id as who from sessions where visit = e.visit limit 1) s on true where e.what = 'air'`, start = sql`((${today} - ${days - 1}::int)::timestamp at time zone 'Europe/Athens')`;
  const [byDay, hours, [all], [first]] = await Promise.all([
    rows<Talk['days'][number]>(sql`
      with e as (${said} and e.how = 'spoke' and e.at >= ${start}), five as (select t::date as d, floor(extract(epoch from t) / 300) as n from e group by 1, 2 having count(distinct who) > 1),
           f as (select who, min(t::date) as d from (${said} and e.how = 'spoke') a group by 1)
      select to_char(g.d, 'YYYY-MM-DD') as day, count(distinct e.who)::int as people, count(distinct e.who) filter (where f.d < g.d::date)::int as back, count(e.who)::int as times, (select count(*) * 5 from five where five.d = g.d::date)::int as minutes
      from generate_series(${today} - ${days - 1}::int, ${today}, interval '1 day') g(d) left join e on e.t::date = g.d::date left join f on f.who = e.who group by g.d order by g.d`),
    rows<Talk['hours'][number]>(sql`
      with e as (${said} and e.how = 'spoke' and e.at > now() - interval '25 hours')
      select (extract(epoch from h) * 1000)::float8 as at, count(distinct who)::int as people, count(who)::int as times
      from generate_series(date_trunc('hour', now()) - interval '23 hours', date_trunc('hour', now()), interval '1 hour') h left join e on date_trunc('hour', e.at) = h group by h order by h`),
    rows<{ people: number; heard: number; again: number }>(sql`
      with e as (${said} and e.at >= ${start}), p as (select who, bool_or(how = 'heard') as heard, count(distinct t::date) filter (where how = 'spoke') as days from e group by who)
      select count(*) filter (where days > 0)::int as people, count(*) filter (where heard)::int as heard, count(*) filter (where days > 1)::int as again from p`),
    rows<{ since: number | null }>(sql`select (extract(epoch from min(at)) * 1000)::float8 as since from events where what = 'air'`),
  ]);
  return { ...first, ...all, days: byDay, hours };
}
