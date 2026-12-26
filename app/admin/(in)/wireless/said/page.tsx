import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { requireAdmin } from '@/lib/admin';
import { built, cityOf, state } from '@/lib/city';
import { KEEP, ONLY, type Look as Asked, QUARTER, chatter, quarters, transcript, wireless } from '@/lib/moderate';
import { SIGNS } from '@/src/cities/signs.js';
import { Fresh } from '../../fresh';
import { Head } from '../../head';
import { at, n1 } from '../../say';
import { Line, when } from '../lines';
import { Airs, Live, Stream, type Town, Up } from '../live';
import { one, to } from '../to';
import { Look, Tape } from './look';

export const metadata: Metadata = { title: 'Τι ειπώθηκε στον ασύρματο' };
const WHICH: Record<NonNullable<Asked['only']>, string> = { strikes: 'Με προειδοποίηση', unchecked: 'Χωρίς έλεγχο', thanked: 'Με ευχαριστώ', in_role: 'Σαν ταρίφες', not_in_role: 'Όχι σαν ταρίφες', marked_wrong: 'Σημειωμένα λάθος' };
const day = (t: number) => at(t, { weekday: 'long', day: 'numeric', month: 'long' }), PAUSE = 5 * 60e3; // after so long it is another conversation

/** All that the drivers said in the last 48 hours, in every city or in one, as they say it: by word, by kind, by player, from a moment on (at), or around a line (at and on). */
export default async function Page({ searchParams }: PageProps<'/admin/wireless/said'>) {
  await requireAdmin();
  const p = await searchParams, from = Date.now(), asked = one(p.player), player = /^[\da-f-]{36}$/.test(asked) ? asked : '', page = Math.max(0, Math.floor(+one(p.page)) || 0), q = one(p.q).trim().slice(0, 80), on = one(p.on);
  const ids = built(), many = ids.length > 1, city = many && one(p.city) && ids.includes(cityOf(one(p.city))) ? cityOf(one(p.city)) : '', only = ONLY.find((o) => o === one(p.only)), look = { q, only: only || '', player, city };
  const then = +one(p.at) > 0 && +one(p.at) < 1e14 ? +one(p.at) : undefined, gone = then !== undefined && then < from - KEEP * 3600e3, those = { city: city || undefined, player, text: q, only };
  const [w, log, tape, said48, ...now] = await Promise.all([wireless(), transcript({ ...those, at: then, page }), quarters(those), chatter(), ...ids.map((id) => state(id))]), first = then && !on ? log.talks.findIndex((t) => t.at >= then) : 0, said = first < 0 ? [] : log.talks.slice(first), looking = !!(q || only || player), latest = !page && !then;
  const towns = ids.map((id, i): Town => { const t = said48.find((c) => c.city === id); return { id, name: SIGNS[id].is, to: to({ ...look, city: id }), lines: t?.lines || 0, hour: t?.hour || 0, last: t?.last || 0, on: now[i] && now[i].drivers.filter((d) => d.radio).length }; });
  const cut = !then || !on || gone || said.some((t) => t.id === on) ? -1 : said.filter((t) => t.at <= then).length, mark = then && <li id="here" className="day here">{when(then)}</li>; // where that moment lies between the lines
  const taxi = player && said.find((t) => t.player === player)?.licence, live = latest && !looking, today = day(from), names = many && !city ? Object.fromEntries(ids.map((id) => [id, SIGNS[id].is])) : undefined;
  return (
    <Live cities={w.radio ? ids : []} from={from} written={w.on} looks={latest}>
      {w.on && latest && <Fresh every={20} from={from} />}
      <Head title="Ασύρματος" />
      <Airs towns={towns} here={city} all={to({ ...look, city: '' })} />
      <section id="log">
        <header>
          <h2>Τι ειπώθηκε</h2>{city && <span className="sign">{SIGNS[city].is}</span>}
          <span className="soft" role="status">{then ? `${on ? 'γύρω από' : 'από'} ${when(then)}${on ? '' : ' και μετά'}, με τη σειρά που ειπώθηκαν` : log.of === 1 ? 'μία γραμμή' : <>{n1(log.of!)} γραμμές<i>, οι τελευταίες πρώτες</i></>}{player && `, μόνο ${taxi ? `το ταξί ${taxi}` : 'ένας παίκτης'}`}</span>
          <span className="right">{(looking || !latest) && <Link className="plain" href={to({ city })} scroll={false}>{latest ? 'Δείξτε τα όλα' : 'Πίσω στο τώρα'}</Link>}{live && w.radio && <Up />}</span>
        </header>
        <Tape since={tape.since} each={QUARTER} lines={tape.lines} look={{ ...look, at: then || 0 }} />
        <Look look={{ ...look, at: then || 0 }} kinds={ONLY.map((o) => [o, WHICH[o]])} />
        {!w.on && <p className="soft">{w.radio ? 'Γράφεται μόνο όσο ο έλεγχος με AI είναι ενεργός, και τώρα δεν είναι.' : 'Ο ασύρματος είναι κλειστός.'}</p>}
        {gone && <p id="here">Το κείμενο από τότε έχει σβηστεί. Κρατιέται {KEEP} ώρες.</p>}
        {then && !gone && (log.sooner || first) && log.talks.length > 0 && <p className="more"><Link href={to({ ...look, at: log.talks[0].at })}>Πιο πριν</Link></p>}
        {!said.length && !gone && (looking || then || w.on) && <p className="soft">{looking || then ? 'Δεν βρέθηκε τίποτα.' : 'Κανείς δεν έχει μιλήσει ακόμα.'}</p>}
        <Stream key={JSON.stringify([look, then, page])} day={live ? today : undefined} city={city || undefined} town={names}>{said.map((t, i) => {
          const last = said[i - 1], next = last ? day(last.at) === day(t.at) : live && day(t.at) === today;
          return (
            <Fragment key={t.id}>
              {!next && <li className="day">{day(t.at)}</li>}
              {i === cut && mark}
              <Line t={t} q={q} here={t.id === on} apart={!!last && next && !looking && Math.abs(t.at - last.at) > PAUSE} all={only === 'not_in_role'} town={names?.[t.city]} />
            </Fragment>
          );
        })}{said.length > 0 && cut === said.length && mark}</Stream>
        {then ? log.later && <p className="more"><Link href={to({ ...look, at: said[said.length - 1].at })}>Πιο μετά</Link></p>
          : (log.later || log.sooner) && <nav className="pick">{log.later && <Link href={to({ ...look, page: page - 1 })}>Νεότερα</Link>}{log.sooner && <Link href={to({ ...look, page: page + 1 })}>Παλιότερα</Link>}</nav>}
      </section>
    </Live>
  );
}
