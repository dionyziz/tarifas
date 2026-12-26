import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { requireAdmin } from '@/lib/admin';
import { built, cityOf, state } from '@/lib/city';
import type { Given } from '@/lib/strikes';
import { KINDS } from '@/lib/strikes';
import { transcript, wireless } from '@/lib/moderate';
import { SIGNS } from '@/src/cities/signs.js';
import { Change, Columns, Key } from '../charts';
import { Fresh } from '../fresh';
import { Head } from '../head';
import { arrived, spoke, struck } from '../kept';
import { CLOCK, at, dayName, n1, pick } from '../say';
import { Line, Quiet } from './lines';

export const metadata: Metadata = { title: 'Ασύρματος' };
const DAYS = [7, 14, 30, 90], LAST = 6;
const FOR: Record<(typeof KINDS)[number], [string, string]> = { attack: ['επίθεση', 'επιθέσεις'], hate: ['μίσος', 'μίσος'], filth: ['χυδαιότητα', 'χυδαιότητες'], contact: ['στοιχεία', 'στοιχεία'] };
const drivers = (n: number) => `${n1(n)} ${n === 1 ? 'οδηγός' : 'οδηγοί'}`, part = (n: number, of: number) => (of ? `${n1(Math.round((n / of) * 100))}%` : '0%');
/** The date of a moment, as in the lists by day. */
const day = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Athens' });
/** What there is to say about the strikes of a day: who got them, and for what. */
export const what = (d: Given['days'][number]) => [d.drivers && drivers(d.drivers), ...KINDS.map((k) => d.of[k] && `${n1(d.of[k])} ${FOR[k][d.of[k] === 1 ? 0 : 1]}`), d.void && `${n1(d.void)} δεν ${d.void === 1 ? 'μετράει' : 'μετράνε'}`].filter(Boolean).join(', ') || undefined;

/** Whether the drivers talk to each other: how many do, whether they come back to it, what is being said now, and how often somebody had to be cut off. */
export default async function Page({ searchParams }: PageProps<'/admin/wireless'>) {
  await requireAdmin();
  const p = await searchParams, days = pick(p.days, DAYS, 14), ids = built(), city = ids.includes(cityOf(p.city)) ? cityOf(p.city) : ids[0];
  const [t, g, came, w, log, ...airs] = await Promise.all([spoke(days), struck(days), arrived(days), wireless(), transcript({ city }), ...ids.map((id) => state(id))]), on = airs.map((s) => s && s.drivers.filter((d) => d.radio).length); // how many drivers hear it
  const first = t.since && day(t.since), counted = (d: string) => !!first && d >= first, today = t.days.at(-1)!, before = t.days.at(-2), week = t.days.at(-8), struckNow = g.days.at(-1)!, players = came.now.players;
  const hour = (h: number) => `${at(h, CLOCK)}–${at(h + 3600e3, CLOCK)}`, to = (o: { days?: number; city?: string }) => `/admin/wireless?${new URLSearchParams({ days: String(o.days || days), ...(ids.length > 1 && { city: o.city || city }) })}`;
  return (
    <>
      {w.radio && <Fresh every={20} from={Date.now()} />}
      <Head title="Ασύρματος" when={<span className={w.radio ? (w.on ? 'pill' : 'pill warn') : 'pill off'}><i className={w.radio ? (w.on ? 'dot' : 'dot warn') : 'dot off'} />{!w.radio ? 'Κλειστός' : `Ανοιχτός${ids.length > 1 ? ' σε όλες τις πόλεις' : ''}${w.on ? '' : ', χωρίς έλεγχο'}`}</span>}>
        {ids.length > 1 && <span className="sign all">Όλες οι πόλεις</span>}
        <nav className="pick" aria-label="Διάστημα">{DAYS.map((d) => <Link key={d} href={to({ days: d })} aria-current={d === days ? 'true' : undefined}>{d} μέρες</Link>)}</nav>
      </Head>
      <div className="board">
        <div className="tiles t5">
          <div className="tile"><span>Μίλησαν</span><b>{n1(t.people)}</b><small>{part(t.people, players)} των παικτών</small></div>
          <div className="tile"><span>Ξαναμίλησαν άλλη μέρα</span><b>{n1(t.again)}</b><small>{part(t.again, t.people)} όσων μίλησαν</small></div>
          <div className="tile"><span>Άκουσαν άλλους οδηγούς</span><b>{n1(t.heard)}</b><small>{part(t.heard, players)} των παικτών</small></div>
          <div className="tile"><span>Λεπτά με διάλογο σήμερα</span><b>{n1(today.minutes)}</b><small>{before && counted(before.day) ? <><Change now={today.minutes} was={before.minutes} />χθες {n1(before.minutes)}</> : 'πεντάλεπτα με δύο ή περισσότερους'}</small></div>
          <Link className="tile" href="/admin/wireless/strikes"><span>Προειδοποιήσεις σήμερα</span><b>{n1(struckNow.n)}</b><small>{struckNow.n ? what(struckNow) : `${n1(w.off.length)} δεν μιλάνε τώρα`}</small></Link>
        </div>
        <section className="c7">
          <header><h2>Οδηγοί που μίλησαν, ανά ημέρα</h2></header>
          <p className="lead">Σήμερα <b>{n1(today.back)} από τους {n1(today.people)}</b> είχαν ξαναμιλήσει άλλη μέρα.{week && counted(week.day) && ` Πριν από μία εβδομάδα ήταν ${n1(week.back)} από τους ${n1(week.people)}.`}</p>
          <Key of={[['Πρώτη φορά', 'var(--data)'], ['Είχαν ξαναμιλήσει', 'var(--ink)']]} />
          <Columns tall={250} colors={['var(--data)', 'var(--ink)']} tops={[t.days.length - 1]} unit={['οδηγός', 'οδηγοί']} ends={t.days.map((d) => dayName(d.day).split(' ').slice(0, 2).join(' '))}
            data={t.days.map((d) => ({ at: dayName(d.day), n: counted(d.day) ? [d.people - d.back, d.back] : null, more: d.times ? `${n1(d.back)} είχαν ξαναμιλήσει, ${n1(d.times)} φορές, ${n1(d.minutes)} λεπτά με διάλογο` : undefined }))} />
          {first && first > t.days[0].day && <p className="under">Μετράμε από {at(t.since!, { day: 'numeric', month: 'long', ...CLOCK })}.</p>}
        </section>
        <section className="c5">
          <header><h2>Τώρα στον αέρα</h2>{ids.length > 1 && <nav className="pick right" aria-label="Πόλη">{ids.map((id) => <Link key={id} href={to({ city: id })} scroll={false} aria-current={id === city ? 'true' : undefined}>{SIGNS[id].is}</Link>)}</nav>}</header>
          {log.talks.length ? <ul className="log">{log.talks.slice(0, LAST).map((l) => <Line key={l.id} t={l} brief />)}</ul> : <p className="soft">{w.on ? 'Κανείς δεν μίλησε τις τελευταίες 48 ώρες.' : 'Ό,τι λένε γράφεται μόνο όσο ο έλεγχος με AI είναι ενεργός.'}</p>}
          <p className="under"><Link className="onward" href={`/admin/wireless/said${ids.length > 1 ? `?city=${city}` : ''}`}>Όλα όσα ειπώθηκαν →</Link>{ids.map((id, i) => id === city && on[i] !== null && <Fragment key={id}> · {n1(on[i]!)} {on[i] === 1 ? 'οδηγός έχει' : 'οδηγοί έχουν'} τον ασύρματο ανοιχτό</Fragment>)}</p>
        </section>
        <section className="c7">
          <header><h2>Προειδοποιήσεις, ανά ώρα</h2><span className="soft">το τελευταίο 24ωρο</span></header>
          <Columns tall={236} wide={14} colors={['var(--bad)']} unit={['προειδοποίηση', 'προειδοποιήσεις']} tops={g.hours.at(-1)!.n ? [g.hours.length - 1] : []} ends={[0, 6, 12, 18, 23].map((i) => at(g.hours[i].at, CLOCK))}
            data={g.hours.map((h) => ({ at: hour(h.at), n: g.since && day(h.at) >= g.since ? h.n : null, more: h.n ? drivers(h.drivers) : undefined }))} />
        </section>
        <section className="c5">
          <header><h2>Δεν μιλάνε τώρα</h2><span className="soft">{w.off.length > 0 && w.off.length}</span></header>
          {w.off.length ? <Quiet off={w.off} /> : <p className="soft">Όλοι μπορούν να μιλήσουν.</p>}
        </section>
      </div>
    </>
  );
}
