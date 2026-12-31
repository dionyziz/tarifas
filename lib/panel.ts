// What an admin can do and see, for the pages in /admin (app/admin/actions.ts) and for Claude (lib/mcp.ts). Both come through here, so that one can never do it differently from the other.
// What is said about it is in Greek, as the panel shows it. Whatever has a whole file of its own (codes, posters, radio) checks what comes in there.
import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, exists, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { answers, prompts, rides, sessions, type Line } from '../db/schema';
import { GIVES } from '../src/game/bought.js';
import { MOMENTS } from '../src/game/moments.js';
import { EVERY } from '../src/game/onair.js';
import { MOST as PANELS } from '../src/world/posters.js';
import { divide, hangUp } from './ads';
import { type Id, broadcast, built, cityOf, headcount } from './city';
import { KINDS, SPANS, give, shown, type Kind } from './codes';
import { db } from './db';
import type { Doors } from './doors';
import { generate } from './generate';
import { hand } from './gift';
import { count } from './guard';
import { key } from './keys';
import { EVERY as FRESH, latest, refresh, state, wanted } from './news';
import { pardon } from './moderate';
import { owe } from './owed';
import { type Change as Wrap, type What, instant, keepPack, putIn } from './packs';
import { keep, type Change } from './radio';
import { FIRST, SIGNS, the } from '../src/cities/signs.js';
import { MOST, hold, settle, settled, type Mode, type Settings } from './settings';
import { shelter } from './terms';
import { heard, trouble } from './spoken';
import { questions } from './stats';
import { bill } from './talk/prices';

export type Told = { ok?: string; error?: string } | null;
export const GONE = 'Δεν υπάρχει πια.';
const id = (kind = 'q') => kind + randomBytes(6).toString('hex');

// ---- what passengers bring up
export type Question = { el: string; en: string; startEl: string; startEn: string; moment: string; old: boolean; tourist: boolean; city: string | null };
/** A new one, which is in the game at once, or with an id other words for one that is there. The news write themselves: those can only be switched. Whoever calls this has them recorded afterwards (voiced in lib/prompts.ts). */
export async function saveQuestion(q: Question, was?: string): Promise<Told & { id?: string }> {
  if (!q.el) return { error: 'Γράψτε την ερώτηση στα ελληνικά.' };
  if (q.tourist && !q.en) return { error: 'Ο τουρίστας μιλάει αγγλικά: γράψτε την ερώτηση και στα αγγλικά.' };
  const d = await db(), set = { ...q, moment: Object.hasOwn(MOMENTS, q.moment) ? q.moment : 'any' };
  if (was) return (await d.update(prompts).set({ ...set, updatedAt: sql`now()` }).where(and(eq(prompts.id, was), ne(prompts.source, 'news'))).returning({ id: prompts.id })).length ? { ok: 'Αποθηκεύτηκε.', id: was } : { error: GONE };
  const made = id();
  await d.insert(prompts).values({ id: made, ...set, source: 'own', status: 'on' });
  return { ok: 'Μπήκε στο παιχνίδι.', id: made };
}
/** These say whether there was one. */
export const turnQuestion = async (id: string, on: boolean) => (await (await db()).update(prompts).set({ status: on ? 'on' : 'off', updatedAt: sql`now()` }).where(eq(prompts.id, id)).returning({ id: prompts.id })).length > 0;
/** The ones the game came with can only be switched off: the next update would bring them back. And what is in the game has to be taken out first. */
export const dropQuestion = async (id: string) => (await (await db()).delete(prompts).where(and(eq(prompts.id, id), ne(prompts.source, 'game'), ne(prompts.status, 'on'))).returning({ id: prompts.id })).length > 0;
/** Those of this city, and those of all of them. */
const heardIn = (city: Id) => or(isNull(prompts.city), eq(prompts.city, city));
/** Has new ones written, which wait for somebody to read them. */
export async function invent({ n, theme, tourist, city = FIRST }: { n: number; theme: string; tourist: boolean; city?: Id }, by = generate): Promise<Told & { ids?: string[] }> {
  const d = await db();
  const existing = (await d.select({ el: prompts.el, en: prompts.en, tourist: prompts.tourist, source: prompts.source }).from(prompts).where(heardIn(city))).filter((p) => p.tourist === tourist && p.source !== 'news').map((p) => (tourist ? p.en : p.el));
  try {
    const found = await by({ count: Math.min(15, Math.max(1, Math.round(n) || 6)), theme, tourist, city, existing, spent: (u) => count(Object.fromEntries(Object.entries(bill(u, 'claude', 'questions')).map(([k, n]) => ['used:' + k, n]))) });
    if (!found.length) return { error: 'Δεν ήρθε καμία ερώτηση. Δοκιμάστε με άλλο θέμα.' };
    const made = found.map((q) => ({ id: id(), el: q.el.trim(), en: q.en.trim(), startEl: q.start_el.trim(), startEn: q.start_en.trim(), moment: q.moment, old: q.old, tourist, city, status: 'draft' as const, source: 'ai' as const }));
    await d.insert(prompts).values(made);
    return { ok: found.length === 1 ? 'Ήρθε 1 ερώτηση. Διαβάστε την πριν μπει στο παιχνίδι.' : `Ήρθαν ${found.length} ερωτήσεις. Διαβάστε τες πριν μπουν στο παιχνίδι.`, ids: made.map((m) => m.id) };
  } catch (e) {
    console.warn('[admin] generate:', (e as Error).message);
    return { error: 'Το AI δεν απάντησε. Δοκιμάστε ξανά, ή ελέγξτε το ANTHROPIC_API_KEY.' };
  }
}
/** All but the news that passengers in this city may bring up, with how each does and where to listen to it. No city: all of them. bad: why some have no recording. */
export async function everyQuestion(city?: Id) {
  const [all, asked, bad] = await Promise.all([(await db()).select().from(prompts).where(and(ne(prompts.source, 'news'), city && heardIn(city))).orderBy(desc(prompts.createdAt), asc(prompts.id)), questions(3650), trouble()]), said = await heard(all);
  return { all, does: new Map(asked.map((q) => [q.id, q])), voices: new Map(all.map((p, i) => [p.id, said[i]])), bad };
}

/** Reads the headlines now, without waiting for the three hours to pass. */
export async function headlines(by = refresh): Promise<Told> {
  const s = await by({ force: true });
  return !s ? { error: 'Γράφονται ήδη. Ξαναδείτε τη σελίδα σε ένα λεπτό.' } : s.error ? { error: `Δεν βγήκαν καινούργιες, και έμειναν οι προηγούμενες. (${s.error})` } : { ok: 'Έτοιμες, και μπήκαν στο παιχνίδι.' };
}
const time = (ms: number) => new Date(ms).toLocaleString('el', { timeZone: 'Europe/Athens', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** What passengers say about the news: now, and those before it from the last three days. told: how the last time went. */
export async function newsroom() {
  const d = await db(), [now, s, asked, driven, bad] = await Promise.all([latest(), state(), questions(30), wanted(), trouble()]), voices = await heard(now), since = now[0]?.createdAt;
  const past = await d.select().from(prompts).where(and(eq(prompts.source, 'news'), since ? sql`created_at < ${since.toISOString()}::timestamptz` : sql`true`, sql`created_at > now() - interval '3 days'`)).orderBy(desc(prompts.createdAt), prompts.id);
  const told = !key('ANTHROPIC_API_KEY') ? 'Χρειάζεται το ANTHROPIC_API_KEY: χωρίς αυτό δεν γράφονται.' : !driven ? 'Δεν γράφονται καινούργιες: τις τελευταίες τρεις ώρες δεν οδήγησε κανείς.' : s.error ? `Την τελευταία φορά, ${time(s.at!)}, δεν βγήκαν καινούργιες (${s.error}). Ξαναδοκιμάζει μόνο του.` : s.made ? `Γράφτηκαν ${time(s.made)}. Οι επόμενες μετά τις ${time(s.made + FRESH)}.` : 'Οι πρώτες γράφονται σε λίγα λεπτά.';
  return { now, past, voices, does: new Map(asked.map((q) => [q.id, q])), told: told + (s.failed ? ` Δεν απάντησαν: ${s.failed}.` : '') + (bad ? ` Κάποιες δεν ηχογραφήθηκαν (${bad}). Ξαναδοκιμάζει μόνο του σε μία ώρα.` : '') };
}

// ---- what drivers have told them
const PAGE = 30;
/** Rides with something said in them, the last ones or the best ones first. q: words in them, prompt: a question they answered, player: only theirs, id: only that ride. about: the question in words. */
export async function stories({ best = false, q = '', prompt = '', player = '', page = 0, id = '', most = PAGE }: { best?: boolean; q?: string; prompt?: string; player?: string; page?: number; id?: string; most?: number }) {
  const d = await db(), like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const said = d.select({ one: sql`1` }).from(answers).where(and(eq(answers.rideId, rides.id), prompt ? eq(answers.promptId, prompt) : undefined, q ? or(ilike(answers.text, like), ilike(rides.title, like)) : undefined));
  const list = await d.select().from(rides).where(and(exists(said), id ? eq(rides.id, id) : undefined, player ? eq(rides.playerId, player) : undefined)).orderBy(...(best ? [sql`${rides.score} desc nulls last`] : []), desc(rides.startedAt)).limit(most + 1).offset(page * most);
  const seen = list.slice(0, most), ids = seen.map((r) => r.id);
  const [told, cities] = !ids.length ? [[], []] : await Promise.all([
    d.select().from(answers).where(inArray(answers.rideId, ids)).orderBy(asc(answers.createdAt)),
    d.select({ ride: rides.id, city: sessions.city }).from(rides).innerJoin(sessions, eq(sessions.id, rides.sessionId)).where(inArray(rides.id, ids)),
  ]);
  return {
    about: prompt ? (await d.select({ el: prompts.el }).from(prompts).where(eq(prompts.id, prompt)))[0]?.el : undefined, further: list.length > most,
    list: seen.map((r) => {
      const mine = told.filter((a) => a.rideId === r.id);
      // the headline is one question and its answer: the one that was searched for, or the first
      const has = (a: (typeof mine)[number]) => (!prompt || a.promptId === prompt) && (!q || a.text.toLocaleLowerCase('el').includes(q.toLocaleLowerCase('el')));
      // the whole conversation arrives at the end of the ride; until then, what the server heard
      const lines: Line[] = r.transcript.length ? r.transcript : mine.flatMap((a): Line[] => [{ who: 'p', text: a.asked }, { who: 'd', text: a.text }, { who: 'p', text: a.reply }]).filter((l, i, all) => l.text && l.text !== all[i - 1]?.text);
      return { r, city: cityOf(cities.find((c) => c.ride === r.id)?.city), top: mine.find(has) || mine[0], more: mine.length - 1, lines, paid: (r.fare || 0) + (r.tip || 0) + (r.story || 0) - (r.cut || 0) };
    }),
  };
}
export const eraseRide = async (id: string) => (await (await db()).delete(rides).where(eq(rides.id, id)).returning({ id: rides.id })).length > 0;

// ---- who gets in for nothing
/** Codes that let somebody in at once, for nothing. skip: and no more than that. */
export async function giveCodes({ kind, name, hours, fine, skip = false, n, things = [] }: { kind: string; name: string; hours: number; fine: boolean; skip?: boolean; n: number; things?: string[] }): Promise<Told & { codes?: string[] }> {
  if (!name) return { error: 'Γράψτε για ποιον είναι.' };
  if (!Object.hasOwn(KINDS, kind) || kind === 'paid' || kind === 'referral' || kind === 'rider' || !Object.hasOwn(SPANS, hours) || !(n >= 1 && n <= 50) || (fine && skip) || !things.every((t) => GIVES.includes(t))) return { error: 'Κάτι δεν πάει καλά με τη φόρμα. Από 1 ως 50 κωδικούς τη φορά.' };
  const codes = await give({ kind: kind as Exclude<Kind, 'paid'>, name, hours, fine, skip, n, things });
  return { ok: n === 1 ? `Έτοιμο, για: ${name}.` : `Έτοιμοι ${n}, για: ${name}.`, codes: codes.map(shown) };
}
/** A plain pass, straight into the cab of one player, who reads in the game that they have it. */
export async function givePass(player: string, hours: number): Promise<Told> {
  if (!Object.hasOwn(SPANS, hours)) return { error: 'Δεν δίνεται για τόσες ώρες.' };
  const is = await hand(player, hours);
  if (typeof is === 'string') return { error: { has: 'Έχει ήδη πάσο. Δεν άλλαξε τίποτα.', gone: 'Έχει πάει σε άλλη συσκευή, με άλλον κωδικό παίκτη.', banned: 'Δεν μπαίνει στην πόλη, οπότε το πάσο θα πήγαινε χαμένο.' }[is] };
  return { ok: `Έχει πάσο ως ${new Date(is).toLocaleString('el', { timeZone: 'Europe/Athens', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })}.` };
}

// ---- the city
/** How many drive there at the same time, with and without a pass. */
export async function license(n: number, city: string = FIRST): Promise<Told> {
  if (!(Number.isInteger(n) && n >= 1 && n <= MOST)) return { error: `Γράψτε έναν αριθμό από 1 ως ${MOST}.` };
  await settle({ licences: n }, city);
  return { ok: n === 1 ? 'Η πόλη έχει τώρα 1 άδεια.' : `Η πόλη έχει τώρα ${n} άδειες συνολικά.` };
}
/** Not before there is a server for it: nobody would get a licence. */
export async function openCity(id: Id, to: Doors): Promise<Told> {
  const { open } = await settled(), city = the(id);
  if (id === FIRST) return { error: `${city} είναι πάντα ανοιχτή.` };
  if (to !== 'off' && !(built().includes(id) && (await headcount(id)))) return { error: 'Ο διακομιστής της πόλης δεν απαντάει, οπότε δεν θα έμπαινε κανείς.' };
  if (to !== 'all') await settle({ members: true }, id); // first: at no moment is it there for all. And a closed one gives no licences without a pass either, or whoever stands at its door would get in the moment it closes
  await settle({ open: to === 'off' ? open.filter((o) => o !== id) : [...new Set([...open, id])] });
  if (to === 'all') await settle({ members: false }, id);
  return { ok: to === 'all' ? `${city} άνοιξε για όλους.` : to === 'pass' ? `${city} άνοιξε για όσους έχουν πάσο.` : `${city} έκλεισε. Όσοι οδηγούν εκεί συνεχίζουν ως το τέλος της βάρδιας.` };
}
/** Whether the pages of one city call its own machine, at its own name (lib/straight.ts), or the front as before. It counts for whoever calls from then on; who is driving stays on the line that they have. */
export async function ownDoor(id: Id, on: boolean): Promise<Told> {
  const { direct } = await settled(), { is } = SIGNS[id];
  await settle({ direct: on ? [...new Set([...direct, id])] : direct.filter((o) => o !== id) });
  return { ok: on ? `${is}: όποιος συνδέεται από τώρα καλεί τον δικό της διακομιστή, και τον κεντρικό μόνο αν εκείνος δεν απαντήσει.` : `${is}: όλοι συνδέονται ξανά μέσω του κεντρικού διακομιστή.` };
}
/** Whether the traffic of one city runs the newer code (quick in lib/settings.ts). */
export async function quickTraffic(id: Id, on: boolean): Promise<Told> {
  const { quick } = await settled(), { is } = SIGNS[id];
  await settle({ quick: on ? [...new Set([...quick, id])] : quick.filter((o) => o !== id) });
  return { ok: `${is}: ${on ? 'ο καινούργιος' : 'ο παλιός'} κώδικας της κίνησης ισχύει από την επόμενη επανεκκίνηση της πόλης.` };
}
/** Who may speak on the drivers' wireless in one city. It counts at once, also for whoever is speaking (server/city.ts), and everybody goes on hearing it. */
export async function speaks(to: Mode, city: string = FIRST): Promise<Told> {
  await settle({ speak: to }, city);
  return { ok: `${SIGNS[cityOf(city)].is}: ${{ open: 'στον ασύρματο μιλάει όποιος οδηγεί', paid: 'στον ασύρματο μιλάει μόνο όποιος έχει πάσο που αγόρασε', closed: 'στον ασύρματο δεν μιλάει κανένας οδηγός' }[to]}. Τον ακούν όλοι.` };
}
/** fine: whether the finer of the two passes is for sale; those that are out there stay good. radio: the one between drivers, for the whole city. moderate: whether what is said there is written down and checked (lib/moderate.ts). tape: whether its sound is kept as long as the words (lib/tapes.ts). thanks: whether those who talk like cabbies there are thanked (lib/thanks.ts). guard: whether it looks after children and after one whom several go for (lib/shield.ts). second: whether there is a second channel (server/turns.ts). third: whether those who have driven for long have one of their own (lib/veterans.ts). friends, rewards: whether players can bring three friends for a pass, and how many of these there are in a day (lib/friends.ts). tastes: how many answers in a day those who are new get without a pass (lib/taste.ts). tutorial, tutorialShare, tutorialAnswers: the passenger who says how things are done (lib/tutorial.ts). gifts: how many passes for two hours a passenger leaves in a day (lib/gift.ts). refundDays: from how long without the wireless or outside of the city the money goes back (lib/owed.ts). */
export async function change({ radio, ...rest }: { fine?: boolean; radio?: boolean; moderate?: boolean; tape?: boolean } & Partial<Pick<Settings, 'thanks' | 'guard' | 'courting' | 'ramming' | 'first' | 'second' | 'third' | 'friends' | 'mates' | 'rewards' | 'tastes' | 'gifts' | 'refundDays' | 'cap' | 'perAddress' | 'tutorial' | 'tutorialShare' | 'tutorialAnswers' | 'story' | 'storyFor' | 'storyShare' | 'storyReadings'>>) {
  const set: Partial<Settings> = rest;
  if (radio !== undefined && radio !== !!(await settled()).radio) set.radio = radio ? Date.now() : 0; // the time says since when: another one, and everybody is asked again
  if (Object.keys(set).length) await settle(set);
}
/** Takes one player off the air until then, or with 0 lets them speak again, with no strikes left. protect: they may be a child. They read kind words, and keep their pass. */
export async function silence(who: string, until: number, protect = false) {
  if (!until) return pardon(who);
  await hold('quiet', who, protect ? shelter(until) : until);
  if (protect) return;
  await owe('quiet', [who], until);
}
export { ban } from './bans';

// ---- adverts
/** One for the bus shelters, new or changed. */
export async function poster(ad: Parameters<typeof hangUp>[0]): Promise<Told & { id?: string }> {
  const r = await hangUp(ad);
  if ('error' in r) return r;
  return { ok: ad.id ? 'Αποθηκεύτηκε.' : ad.pack ? 'Μπήκε στο πακέτο.' : r.on ? 'Μπήκε στις στάσεις.' : `Αποθηκεύτηκε σβηστή: ως ${PANELS} μαζί. Βγάλτε πρώτα μία.`, id: r.id };
}
/** The percentages of the shelters. null: takes turns with the others. */
export async function shares(parts: Parameters<typeof divide>[0]): Promise<Told> {
  const error = await divide(parts);
  return error ? { error } : { ok: 'Αποθηκεύτηκε. Οι παίκτες το βλέπουν όταν ξανανοίξουν το παιχνίδι.' };
}
/** One for the car radio, new or changed. */
export async function radioAd(ad: Change): Promise<Told> {
  const error = await keep(ad);
  return error ? { error } : { ok: ad.id ? 'Αποθηκεύτηκε.' : 'Ανέβηκε, και είναι σβηστή. Ακούστε την και ανάψτε την.' };
}
/** A package of adverts, new or changed. starts, ends: as somebody in Athens writes a moment, empty or null for none. */
export async function savePack({ starts, ends, ...to }: Omit<Wrap, 'starts' | 'ends'> & { starts?: string | null; ends?: string | null }): Promise<Told & { id?: string }> {
  const at = (s: string | null | undefined) => (s === undefined ? undefined : s ? instant(s) ?? NaN : null), [from, until] = [at(starts), at(ends)];
  if (Number.isNaN(from) || Number.isNaN(until)) return { error: 'Γράψτε ημέρα και ώρα, π.χ. 2027-01-04 09:00.' };
  const r = await keepPack({ ...to, ...(from !== undefined && { starts: from }), ...(until !== undefined && { ends: until }) });
  return 'error' in r ? r : { ok: to.id ? 'Αποθηκεύτηκε.' : to.on ? 'Έτοιμο και αναμμένο. Βάλτε μέσα τις διαφημίσεις.' : 'Έτοιμο, και είναι σβηστό. Βάλτε μέσα τις διαφημίσεις και ανάψτε το.', id: r.id };
}
/** Puts something into a package, or with null takes it out of its own. */
export async function fillPack(what: What, id: string, pack: string | null): Promise<Told> {
  const error = await putIn(what, id, pack);
  return error ? { error } : { ok: pack ? 'Μπήκε στο πακέτο.' : what === 'guest' ? 'Βγήκε από το πακέτο.' : 'Βγήκε από το πακέτο, και είναι σβηστή.' };
}
/** Minutes of music between two breaks. */
export async function breaks(n: number): Promise<Told> {
  if (!(Number.isInteger(n) && n >= EVERY[0] && n <= EVERY[1])) return { error: `Γράψτε έναν αριθμό από ${EVERY[0]} ως ${EVERY[1]}.` };
  await settle({ breaks: n });
  return { ok: 'Αποθηκεύτηκε.' };
}
/** By hand: on every radio that is on, whatever the clock says. */
export async function playNow(id: string): Promise<Told> {
  const r = await broadcast(id).catch((e) => (console.warn('[admin] radio:', (e as Error).message), undefined));
  if (!r) return { error: r === null ? GONE : 'Ο διακομιστής της πόλης δεν απαντάει. Δοκιμάστε ξανά σε λίγο.' };
  return r.radios ? { ok: `Παίζει σε ${r.secs} δευτερόλεπτα, σε ${r.radios === 1 ? '1 ραδιόφωνο' : `${r.radios} ραδιόφωνα`}.` } : { error: 'Κανείς δεν έχει ανοιχτό το ραδιόφωνο αυτή τη στιγμή.' };
}
