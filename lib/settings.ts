// What an admin can change while the city runs. Written by /admin, read by the city server, which hears of every change at once.
import { inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { settings } from '../db/schema';
import { FIRST } from '../src/cities/signs.js';
import { EVERY } from '../src/game/onair.js';
import { CABS } from '../src/game/wire.js';
import { wrote } from './changes';
import { type Db, db, early, rows } from './db';
import { handy } from './handy';
import { GUARDS } from './shield';

export const FREE = 20; // how many licences a city has, until an admin says otherwise
export const MOST = 1000; // 200 until 30 Dec 2026, and the most that an admin can say. A city server or a website from before takes any higher number for none at all and gives FREE licences, so nobody may say one before all of them are newer, nor go back to an older version after that. The numbers above it are for those with a pass, who get in also when all licences are taken
export const LAST = CABS; // the highest number there is in any city
const SPARE = 20, SHARE = 0.1, ROOM = 170;
/** How many a city holds in any case, with and without a pass, which is also its highest number: 170, as since 28 Dec 2026, and more only where an admin gives more licences than 150, because then its machine has the room: twenty more than those, or a tenth where that is more. */
export const holds = (licences: number) => Math.min(LAST, Math.max(ROOM, licences + Math.max(SPARE, Math.ceil(licences * SHARE))));
export const STANDS = ['on', 'ending', 'off'] as const; // of three friends for a pass
export const DAILY = 200; // the most passes in a day that friends can bring
export const TASTES = 20000; // the most answers in a day that an admin can give away to those who are new. Each costs about 0.6 cents
export const TUTORIALS = ['off', 'trial', 'all'] as const;
export const SONNETS = ['off', 'trial', 'all'] as const;
export const STORIES = ['off', 'trial', 'all'] as const;
export const READINGS = 20000; // the most readings of the storyteller in a day that an admin can allow. Each costs about 2 cents
export const HOLDERS = 100000; // the most that an admin can say for `cap`
export const GIFTS = 500; // the most passes in a day that a passenger can leave
export const MONTHS = 365; // the most that an admin can say for `refundDays`
export const LEAST = 2; // and the fewest, if it is not 0: the money goes back a day after somebody was cut off, and by then it has to be known whether that still holds
export const ADDRESS = 1000; // the most that an admin can say for `perAddress`
export const MODES = ['open', 'paid', 'closed'] as const;
export type Mode = (typeof MODES)[number];
export const SECONDS = ['auto', 'on', 'off'] as const;
export const THIRDS = ['on', 'off'] as const;
export const Settings = z.object({
  licences: z.number().int().min(1).max(MOST).catch(FREE), // how many drive in this city at the same time, with and without a pass. With as many at the wheel only whoever has a pass still gets in, and nobody is put out (server/city.ts). Until 27 Dec 2026 it counted only those without one
  fine: z.boolean().catch(true), // whether the finer pass is for sale (src/game/fine.js). Whoever has one keeps it
  radio: z.number().catch(0), // when it was switched on, or 0: everybody is asked again after each time
  speak: z.enum(MODES).catch('open'), // who may speak on it in this city: everybody who drives, only who drives with a pass that was paid for, or nobody but an admin. Everybody hears it all the same (server/city.ts)
  second: z.enum(SECONDS).catch('auto'), // whether there is a second channel on it: only while the first is full (server/turns.ts), always, or never
  third: z.enum(THIRDS).catch('on'), // whether those who have driven for long have a channel of their own on it (lib/veterans.ts): always, or never
  moderate: z.boolean().catch(false), // whether what is said on it is written down and checked (lib/moderate.ts)
  tape: z.boolean().catch(false), // whether the sound of it is kept for 48 hours as well (lib/tapes.ts), which needs the check
  thanks: z.enum(['off', 'on']).catch('on'), // whether drivers who talk like cabbies on it are thanked (lib/thanks.ts), which needs the check
  guard: z.enum(GUARDS).catch('watch'), // whether it also looks after children and after one whom several go for (lib/shield.ts), which needs the check
  courting: z.enum(GUARDS).catch('on'), // the same for one part of that alone, whoever goes on courting a driver who does not want it: it never does more than guard
  first: z.enum(GUARDS).catch('watch'), // whether the small Claude looks first where the large one is asked most (lib/talk/first.ts). off: the large one is asked every time. watch: both are, and it is only counted what the small one would have missed. on: only if the small one finds something
  friends: z.enum(STANDS).catch('on'), // three friends, a pass (lib/friends.ts). ending: nobody new gets a link, and those that are out there still count. off: nobody hears of it any more; passes that were earned stay good in all three
  mates: z.enum(THIRDS).catch('on'), // whether drivers can be friends in the game (lib/mates.ts). off: nobody sees anything of it, those who are friends stay so, and whoever is blocked too
  rewards: z.number().int().min(0).max(DAILY).catch(10), // and how many of these passes there are in a day, for all together. Whoever comes later gets theirs the next day
  tastes: z.number().int().min(0).max(TASTES).catch(3000), // how many answers there are in a day, for all together, from the first passengers of those who are new and have no pass (lib/taste.ts). 0: none, and nobody hears of it
  tutorial: z.enum(TUTORIALS).catch('off'), // the first passenger of somebody new says how things are done (lib/tutorial.ts). off: nobody's. trial: that of one half of those in the trial, and it is counted how both go on. all: everybody's
  tutorialShare: z.number().int().min(1).max(100).catch(100), // how many in a hundred of the new ones are in that trial. With more of them everybody who was in it stays where they were
  tutorialAnswers: z.number().int().min(0).max(TASTES).catch(2000), // and how many answers there are in a day from all these passengers together. With none left nobody new gets one until the next day
  sonnet: z.enum(SONNETS).catch('off'), // whether Sonnet writes what the passengers say, in place of Opus (lib/writer.ts). off: for nobody. trial: for one half of those who talk to them, and it is counted how both go on. all: for everybody
  story: z.enum(STORIES).catch('off'), // whether passengers take up what the driver made up on earlier rides (lib/story.ts). off: nobody's. trial: those of one half of the players in it (storyShare), and it is counted how both go on. all: everybody's
  storyShare: z.number().int().min(1).max(100).catch(6), // how many in a hundred of those who talk to passengers are in that trial, half of them with the story and half without. A larger share moves nobody who is in it already
  storyFor: z.array(z.string()).catch([]), // and players who have it in any case, to try it: they are in neither half
  storyReadings: z.number().int().min(0).max(READINGS).catch(3000), // how often the storyteller reads in a day, for all together. After that nothing new is left until midnight
  gifts: z.number().int().min(0).max(GIFTS).catch(10), // how many passes for two hours one of the rare passengers leaves in a day, for all together (lib/gift.ts). 0: none, and he says nothing of it
  refundDays: z.number().int().min(0).max(MONTHS).catch(0), // from how many days without the wireless, or outside of the city, whoever has paid for a pass gets the money for what is left of it back, by itself (lib/owed.ts). 0: nobody does, until an admin says so
  cap: z.number().int().min(0).max(HOLDERS).catch(0), // with that many players holding a pass that is good, of any kind, no more are sold until there are fewer again (sold() in lib/pay.ts). Whoever has one keeps it, and can buy more hours. 0: no limit
  perAddress: z.number().int().min(0).max(ADDRESS).catch(100), // how many without a pass may be in one city at the same time from one address, waiting or at the wheel (server/doorstep.ts). Strangers share one on a mobile network. 0: no limit
  open: z.array(z.string()).catch([]), // the cities that everybody may see, besides the first (lib/cities.ts)
  direct: z.array(z.string()).catch([]), // the cities whose pages call the city's own machine, at its own name (lib/straight.ts), and the front only if that fails. Its machine has to answer there first
  quick: z.array(z.string()).catch([]), // the cities whose traffic runs the newer code (Flow.quick in src/game/flow.js), so that it can be tried in a small one first. A city looks when it starts, and the cars go over with it: on and off both take a restart of that city
  members: z.boolean().catch(false), // only whoever has a pass drives in this one, for the first hours of a new city: nobody else gets a licence (server/city.ts). The others see it, and are offered a pass at its door
  breaks: z.number().int().min(EVERY[0]).max(EVERY[1]).catch(15), // minutes of music between two breaks on the cars' radios (server/adverts.ts)
  quiet: z.record(z.string(), z.number()).catch({}), // players that an admin, or a strike, has taken off the air, and until when. In the database there are passes among them, by their ids: see through()
  banned: z.record(z.string(), z.number()).catch({}), // and those that an admin keeps out of the city
  parked: z.record(z.string(), z.number()).catch({}), // and those who have no cab for a while because they went on driving into others (lib/rams.ts). Not a ban: no money goes back for it
  ramming: z.enum(GUARDS).catch('watch'), // whether the city does something about that (server/rams.ts). off: nothing. watch: two who keep crashing drive through each other, and it is only written down who would have been put out. on: they are warned and put out
});
export type Settings = z.infer<typeof Settings>;
/** What each city has for itself. All the rest is the same everywhere: whoever is kept out of one is kept out of all of them. */
const OWN: readonly string[] = ['licences', 'members', 'speak'];
/** Under which name it is written down. That of the first city is as it was before there were others. */
const named = (key: string, city: string) => (city === FIRST || !OWN.includes(key) ? key : `${key}@${city}`);
export const DEFAULTS: Settings = Settings.parse({});

export async function settled(city: string = FIRST): Promise<Settings> {
  const l = await rows<{ key: string; value: unknown }>(sql`select key, value from settings`), all = Object.fromEntries(l.map((r) => [r.key, r.value]));
  const s = Settings.parse({ ...all, ...Object.fromEntries(OWN.map((key) => [key, all[named(key, city)]])) });
  // A city that is not open gives no licence without a pass, also one that no admin has ever opened or closed: its server may run before that, and whoever finds its line would drive there
  return { ...s, members: s.members || (city !== FIRST && !s.open.includes(city)), quiet: await through(s.quiet) };
}
const PLAYER = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/;
/** Which passes are good, and whose they are. */
export const GOOD = sql`refunded_at is null and until > now()`;
/** A pass that somebody took to another browser while they were off the air is in the list too (follow() in lib/strikes.ts), and means whoever has it now, and nobody who had it before. */
async function through(list: Settings['quiet']) {
  const [people, those] = [true, false].map((is) => Object.entries(list).filter(([k]) => PLAYER.test(k) === is)), out = Object.fromEntries(people);
  if (those.length) for (const p of await rows<{ id: string; player: string }>(sql`select id, player_id as player from passes where ${inArray(sql`id`, those.map(([k]) => k))} and player_id is not null and ${GOOD}`)) out[p.player] = Math.max(out[p.player] || 0, list[p.id]);
  return out;
}
/** The same for the pages that everybody opens. */
export const current = handy('settings', settled, DEFAULTS);
export async function settle(change: Partial<Settings>, city: string = FIRST) {
  const d = await db(), all = Object.entries(change), before = new Map((await rows<{ key: string; value: unknown }>(sql`select key, value from settings where ${inArray(sql`key`, ['', ...all.map(([what]) => named(what, city))])}`)).map((r) => [r.key, r.value]));
  for (const [what, value] of all) {
    const key = named(what, city);
    await d.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: sql`now()` } });
  }
  await rows(sql`select pg_notify('city', '')`);
  await wrote(all.map(([what, to]) => ({ what, city: OWN.includes(what) ? city : null, from: before.get(named(what, city)) ?? null, to })));
}
/** Puts a player on one of these lists until then, or with 0 takes them off it. Whose time is over goes with them, and so do the passes that this player has: what is said now replaces what came with those. on: in a transaction. */
export async function hold(list: 'quiet' | 'banned' | 'parked', who: string, until: number, on?: Pick<Db, 'execute'>) {
  const now = Date.now(), one = JSON.stringify(until > now ? { [who]: until } : {});
  // since when, for whoever comes from the same address after that: see newcomers() in lib/bans.ts. If they are off the air already, it began then
  if (list === 'quiet' && until > now && PLAYER.test(who)) await rows(sql`
    update addresses set cut_at = now() where player_id = ${who}::uuid and last_at > now() - interval '1 day'
    and (cut_at is null or not exists (select from settings where key = 'quiet' and (value ->> ${who}::text)::float8 > ${now}::float8)) returning ip`, on).catch((e) => { if (on || !early(e)) throw e; }); // without that column they are still taken off: the migration that brings it looks at who is
  // in one step: two at the same moment, an admin and the AI for example, would each write down a list without the other's
  await rows(sql`
    insert into settings as s (key, value) values (${list}, ${one}::jsonb)
    on conflict (key) do update set value = coalesce((select jsonb_object_agg(k, t) from jsonb_each(s.value) as l (k, t) where k <> ${who} and t > to_jsonb(${now}::float8) and not exists (select from passes where id = k and player_id::text = ${who})), '{}'::jsonb) || excluded.value, updated_at = now()
    returning key`, on);
  await rows(sql`select pg_notify('city', '')`, on);
}
