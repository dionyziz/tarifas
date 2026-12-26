// What drivers said on the wireless, a line each: for every page that shows some of it.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { found } from '@/lib/find';
import { KEEP, type Talk } from '@/lib/moderate';
import { EVER } from '@/lib/terms';
import { DAILY, ENOUGH, type Outcome } from '@/lib/thanks';
import { BASE } from '@/src/game/wire.js';
import { forgive, mark as correct } from '../../actions';
import { Acts, Who } from '../player';
import { CLOCK, at } from '../say';
import { KIND } from '../words';
import { to } from './to';

const CAME: Record<Outcome, string> = { sent: 'Πήρε ευχαριστώ', soon: 'Σαν ταρίφας, αλλά είχε πάρει ευχαριστώ πριν από λίγο', most: `Σαν ταρίφας, αλλά είχε πάρει ήδη ${DAILY} σήμερα`, told: 'Είπε πρώτος τι γίνεται στον δρόμο, και πήρε ένα αστέρι' };
export const when = (t: number) => at(t, { day: 'numeric', month: 'short', ...CLOCK });
/** What everybody said before and after it, in its city: each has a channel of its own. */
const around = (t: Talk) => to({ at: t.at, on: t.id, city: t.city });

/** What Jev made of a line, and a button for when it was wrong. all: these are the lines to go through, so the button is there without a mouse on it. */
function Role({ t, all }: { t: Talk; all?: boolean }) {
  return (
    <span className={all ? 'role all' : 'role'}>
      {t.thanks && (t.thanks === 'sent' || t.thanks === 'told' ? <b>★ {CAME[t.thanks]}</b> : <span title={CAME[t.thanks]} aria-label={CAME[t.thanks]}>★</span>)}{t.amiss && <span>Σημειωμένο λάθος</span>}
      <form action={correct}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="to" value={t.amiss ? 'off' : 'on'} /><button>{t.amiss ? 'Τελικά σωστό' : t.thanks ? 'Λάθος' : 'Λάθος, μιλάει σαν ταρίφας'}</button></form>
    </span>
  );
}

/** Something that somebody said, on one line. The time leads to what was said around it, the number of the cab to the player, and from there to all that they said. An admin has neither. brief: without what Jev made of it. town: the city's name, where lines of several stand together. */
export function Line({ t, q = '', here, apart, all, brief, town, children }: { t: Talk; q?: string; here?: boolean; apart?: boolean; all?: boolean; brief?: boolean; town?: string; children?: ReactNode }) {
  return (
    <li id={here ? 'here' : undefined} className={['line', t.strike && t.counts && 'struck', here && 'here', apart && 'apart'].filter(Boolean).join(' ')} data-city={t.city}>
      <Link className="time" href={around(t)} title="Τι ειπώθηκε πριν και μετά">{children ? when(t.at) : <>{at(t.at, CLOCK)}<span>{at(t.at, { second: 'numeric' }).padStart(3, ':0')}</span></>}</Link>
      {town && <span className="sign">{town}</span>}
      {t.player ? <Who id={t.player} licence={t.licence!} /> : <span className="plate base">{BASE}</span>}
      <div className="words">
        {t.text ? <span className="text">{found(t.text, q).map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s))}</span> : <span className="soft">{t.trouble ? `Δεν γράφτηκε: ${t.trouble}` : `Το κείμενο και η κουβέντα έχουν σβηστεί, κρατιούνται ${KEEP} ώρες.`}</span>}
        {t.text && t.trouble && <span className="soft"> Χωρίς απόφαση: {t.trouble}</span>}
        {t.strike && <span className="why"><b>{KIND[t.strike]}</b> {t.why}{!t.counts && ' Δεν μετράει.'}</span>}
        {brief ? (t.thanks === 'sent' || t.thanks === 'told') && <span className="role"><b>★ {CAME[t.thanks]}</b></span> : (t.thanks || t.amiss || (all && t.role !== null)) && <Role t={t} all={all} />}
        {children}
      </div>
      {!brief && <span className="secs">{t.role !== null && <span className={t.thanks ? 'score yes' : 'score'} title={`Πόσο μιλάει σαν ταρίφας, από 0 ως 1. Μετράει από ${ENOUGH.toLocaleString('el')}`}>{t.role.toLocaleString('el', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>}<span className="long">{Math.max(1, Math.round(t.secs))}″</span></span>}
    </li>
  );
}

/** Strikes, each with which one of theirs it was, the way to what was said around it, and the button that takes it back. town: says in which city each was, where there is more than one. */
export const Strikes = ({ list, town }: { list: (Talk & { nth: number; off: string })[]; town?: (id: string) => string }) => (
  <ul className="log strikes">{list.map((t) => (
    <Line key={t.id} t={t}>
      <span className="act">
        {t.nth > 0 && <span className="soft">{t.nth}η, {t.off}</span>}{town && <span className="soft">{town(t.city)}</span>}
        {t.text && <Link href={around(t)}>Η κουβέντα</Link>}
        {t.counts && <form action={forgive}><input type="hidden" name="id" value={t.id} /><button>Πάρτε την πίσω</button></form>}
      </span>
    </Line>
  ))}</ul>
);

/** Who may not speak on the wireless now, until when and why, each with the button that lets them speak again. */
export const Quiet = ({ off }: { off: { player: string; licence: number | null; until: number; ai: boolean; strikes: number }[] }) => (
  <ul className="list">{off.map((o) => (
    <li key={o.player} className="item">
      <p>{o.licence ? <Who id={o.player} licence={o.licence} look="" /> : <Who id={o.player}>Παίκτης {o.player.slice(0, 8)}</Who>} {o.until >= EVER ? 'Για πάντα' : `Ως ${when(o.until)}`}<span className="soft small"> {o.ai ? `για την ${o.strikes}η προειδοποίηση` : 'από διαχειριστή'}</span></p>
      <Acts id={o.player} quiet={o.until} only="quiet" />
    </li>
  ))}</ul>
);
