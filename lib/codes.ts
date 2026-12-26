// Access codes: whoever types one in is in the city at once, without the queue, for as long as it is good. Those who pay get one (lib/pay.ts), and /admin gives them to friends for nothing.
import { randomBytes } from 'node:crypto';
import { and, desc, eq, getTableColumns, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { passes } from '../db/schema';
import { db, rows } from './db';
import { FINER, alone, lay, own, put, row } from './hours';
import { KINDS, SPANS, type Kind } from './kinds';
import { answer, kept } from './money';
import { SITE } from './site';

export { KINDS, SPANS, type Kind };

const SIGNS = 'AEHKMNPTXYZ34679'; // sixteen that are not taken for each other, and whose letters a Greek keyboard has as well
const LATIN: Record<string, string> = { Α: 'A', Ε: 'E', Η: 'H', Κ: 'K', Μ: 'M', Ν: 'N', Ρ: 'P', Π: 'P', Τ: 'T', Χ: 'X', Υ: 'Y', Ζ: 'Z' };
const LONG = 8; // four thousand million of them: nobody finds one by trying

export const make = () => [...randomBytes(LONG)].map((b) => SIGNS[b & 15]).join('');
export const shown = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
/** What somebody has typed, in Greek or Latin letters, small or capital, with or without the dash. Null if it cannot be a code. */
export function read(text: string) {
  const s = [...text.normalize('NFD').toUpperCase()].map((c) => LATIN[c] || c).join('').replace(/[^A-Z0-9]/g, '');
  return s.length === LONG && [...s].every((c) => SIGNS.includes(c)) ? s : null;
}
/** Types the code in for whoever opens it. */
export const link = (code: string) => `${SITE}/?code=${shown(code)}`;

/** Makes some for nothing. name: who they are for, which only /admin shows. fine: of the finer kind, also while that is not for sale. */
export async function give({ kind, name, hours, fine = false, n = 1 }: { kind: Exclude<Kind, 'paid'>; name: string; hours: number; fine?: boolean; n?: number }) {
  const made = Array.from({ length: n }, () => ({ id: `c_${randomBytes(12).toString('hex')}`, code: make(), kind, fine, name, hours, cents: 0 }));
  await (await db()).insert(passes).values(made);
  return made.map((m) => m.code);
}
/** Takes one back, or makes the same one good again. Meanwhile its hours go on, and those of the others that its player has are not touched. The city looks at once: whoever drives with nothing else loses the licence. Those that were paid for end at Stripe, together with the money. Says whether there is such a code. */
export async function allow(id: string, to: boolean): Promise<boolean> {
  return alone(async (t, now) => {
    const [p] = await t.select({ ...getTableColumns(passes), fine: FINER }).from(passes).where(and(eq(passes.id, id), ne(passes.kind, 'paid')));
    if (!p || !p.refundedAt === to) return !!p; // that is how it is
    const has = await row(t, p.playerId, now), it = has.find((o) => o.id === id), left = p.until ? +p.until - now : 0;
    await t.update(passes).set({ refundedAt: to ? null : new Date(now), ...(it && { until: new Date(now + it.left) }) }).where(eq(passes.id, id));
    if (!to) await lay(t, p.playerId, has.filter((o) => o !== it), now);
    else if (left > 0) await lay(t, p.playerId, put(has, own(p, left)), now, has);
    return true;
  });
}
/** For good. Only one that nobody has typed in, or whose time is over: until then a browser may hold it, and the city asks us which are taken back. */
export const drop = async (id: string) => (await (await db()).delete(passes).where(and(eq(passes.id, id), ne(passes.kind, 'paid'), or(isNull(passes.until), lt(passes.until, sql`now()`)))).returning({ id: passes.id })).length > 0;

export type Code = { id: string; code: string | null; kind: Kind; fine: boolean; name: string | null; hours: number; cents: number; player: string | null; at: Date; until: Date | null; said: number; cost: number; profit: number; is: 'new' | 'good' | 'over' | 'gone' };
/** All that are good or could still be, and of the others the last ones. The newest first. said: answers of passengers so far. cost: what these answers took, in euros, at what an answer costs these days (lib/money.ts). profit: what is kept of the price after VAT and Stripe, without that cost; one that nobody paid for, or whose money went back, keeps nothing. Both are estimates. only: those of one kind alone, so that the last ones are the last of that kind, not what is left of the last of all. */
export async function everyCode(most = 500, only?: Kind): Promise<Code[]> {
  const d = await db(), order = [desc(passes.createdAt), desc(passes.id)], those = only && eq(passes.kind, only), last = d.select({ id: passes.id }).from(passes).where(those).orderBy(...order).limit(most);
  return priced(await d.select({ ...getTableColumns(passes), fine: FINER }).from(passes).where(and(those, or(isNull(passes.until), gt(passes.until, sql`now()`), inArray(passes.id, last)))).orderBy(...order), answer());
}
/** All that one player has or had, the newest first, also those that are over or went back. each: what an answer costs: whoever asks often keeps it for a while. */
export const owned = async (player: string, each: Promise<number | null> = answer()): Promise<Code[]> =>
  priced(await (await db()).select({ ...getTableColumns(passes), fine: FINER }).from(passes).where(eq(passes.playerId, player)).orderBy(desc(passes.createdAt), desc(passes.id)), each);
/** With the answers that each had, what these cost and what is left of its price. */
async function priced(list: (Omit<typeof passes.$inferSelect, 'fine'> & { fine: boolean })[], price: Promise<number | null>): Promise<Code[]> {
  const pots = list.flatMap((p) => [`paid:${p.id}:turn`, `friend:${p.id}:turn`]);
  const [used, each] = await Promise.all([pots.length ? rows<{ key: string; n: number }>(sql`select key, sum(n)::int as n from usage where ${inArray(sql`key`, pots)} group by key`) : [], price]), said = new Map(used.map((u) => [u.key.split(':')[1], u.n]));
  return list.map((p) => {
    const n = said.get(p.id) || 0, cost = n * (each || 0);
    return {
      id: p.id, code: p.code, kind: p.kind as Kind, fine: p.fine, name: p.name, hours: p.hours, cents: p.cents, player: p.playerId, at: p.createdAt, until: p.until, said: n, cost, profit: (p.kind === 'paid' && !p.refundedAt ? kept(p.cents) : 0) - cost,
      is: p.refundedAt ? 'gone' : !p.until ? 'new' : +p.until > Date.now() ? 'good' : 'over',
    };
  });
}

/** What a player drives with. kind, name, fine, until: of the pass they are using now; without one they drive for nothing. bought: the cents they have paid for passes so far, also for those that are over, without what went back to them. */
export type Holder = { now: { kind: Kind; name: string | null; fine: boolean; until: number } | null; bought: number; free: Kind[] }; // bought: cents. free: the kinds of code that nobody paid for and that they have or had
/** Of these players, those who have or had one. */
export async function holders(players: string[]): Promise<Map<string, Holder>> {
  const all = new Map<string, Holder>();
  if (!players.length) return all;
  const list = await (await db()).select({ ...getTableColumns(passes), fine: FINER }).from(passes).where(and(inArray(passes.playerId, players), isNull(passes.refundedAt))).orderBy(passes.until);
  for (const p of list) {
    const h = all.get(p.playerId!) || { now: null, bought: 0, free: [] }, until = +(p.until || 0), kind = p.kind as Kind;
    if (kind === 'paid') h.bought += p.cents;
    else if (!h.free.includes(kind)) h.free.push(kind);
    if (!h.now && until > Date.now()) h.now = { kind, name: p.name, fine: p.fine, until }; // they stand one after the other, and the first that is not over is the one in use
    all.set(p.playerId!, h);
  }
  return all;
}
