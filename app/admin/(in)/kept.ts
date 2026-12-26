import { afar } from '@/lib/afar';
import { came, cohorts, reach, week } from '@/lib/back';
import type { Range } from '@/lib/crowd';
import { met, talk } from '@/lib/events';
import { money } from '@/lib/money';
import { heed, sofar } from '@/lib/sofar';
import { bought, buyers, queues } from '@/lib/sold';
import { byCity, stats } from '@/lib/stats';
import { given } from '@/lib/strikes';
import { towns } from '@/lib/towns';
import { FIRST } from '@/src/cities/signs.js';
import type { Glance } from './nav';

const FRESH = 60_000; // milliseconds

/** Whoever asks for the same within a minute gets the same answer. */
function kept<A extends (string | number | undefined)[], T>(ask: (...of: A) => Promise<T>) {
  const known = new Map<string, { at: number; is: Promise<T> }>();
  return (...of: A): Promise<T> => {
    const key = JSON.stringify(of), was = known.get(key);
    if (was && Date.now() - was.at < FRESH) return was.is;
    const now = { at: Date.now(), is: ask(...of) };
    known.set(key, now);
    now.is.catch(() => known.get(key) === now && known.delete(key));
    return now.is;
  };
}
/** The sums over many days, which are much work and change little. Never what an admin can change. */
export const sums = kept(stats), earned = kept(money), spoke = kept(talk), struck = kept(given), small = kept(met), apart = kept(byCity), spread = kept((days: Range, city: string = FIRST) => afar(days, city));
export const soon = kept(sofar), arrived = kept(came), again = kept(cohorts), weekly = kept(week), far = kept(reach), sales = kept(bought), waits = kept(queues), payers = kept(buyers);

/** What the rail says beside its names. The cities are asked each time, the day's numbers at most once a minute. */
export async function glance(): Promise<Glance> {
  const [all, { now }] = await Promise.all([towns(), soon()]);
  return { towns: all.list, players: now.players, paid: now.paid, heed: (await heed(all)).length, at: Date.now() };
}
