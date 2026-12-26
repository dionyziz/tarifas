'use client';
// The page of all that was said, as it is being said: who speaks opens a line of their own, which draws their voice until they let go and turns into their words when those are there.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, createContext, useContext, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { BASE } from '@/src/game/wire.js';
import { hear, useHears } from '../hears';
import { Who } from '../player';
import { ago, n1 } from '../say';
import { type Turn, airOf, watch } from './air';

type Seen = { up: boolean; turns: Turn[]; from: number };
const Now = createContext<Seen>({ up: false, turns: [], from: 0 });

/** cities: whose wireless is on. from: when the server began to make this page. What was ready before that is among its lines, or had not a word in it. written: whether anybody writes the words down. looks: whether new lines belong on this page. */
export function Live({ cities, from, written, looks, children }: { cities: string[]; from: number; written: boolean; looks: boolean; children: ReactNode }) {
  const router = useRouter(), [, changed] = useReducer((n: number) => n + 1, 0), [here, come] = useState(false), all = cities.join(' ');
  useEffect(() => (come(true), watch(all.split(' ').filter(Boolean), changed)), [all]);
  const airs = here ? cities.map(airOf) : [], turns = airs.flatMap((a) => a.turns).filter((t) => t.secs === undefined || (written && !(t.said && t.said < from))).sort((a, b) => b.from - a.from), last = Math.max(0, ...airs.flatMap((a) => a.turns.map((t) => t.said || 0)));
  useEffect(() => { if (looks && last > from && !document.hidden) router.refresh(); }, [router, looks, last, from]);
  return <Now value={{ up: !!airs.length && airs.every((a) => a.up), turns, from }}>{children}</Now>;
}

/** A voice, a tenth of a second in each stroke. last: only so many of them. */
function Wave({ of, last = 1e4 }: { of: number[]; last?: number }) {
  const skip = Math.max(0, of.length - last);
  return <span className="wave" aria-hidden="true">{of.slice(skip).map((v, i) => <i key={i + skip} style={{ '--v': v.toFixed(2) } as React.CSSProperties} />)}</span>;
}
const long = (t: Turn) => `${Math.max(1, Math.round(t.secs ?? (performance.now() - t.from) / 1000))}″`;
const Plate = ({ of: { who, city } }: { of: Turn }) => (typeof who === 'number' ? <Who licence={who} city={city} /> : <span className="plate base">{BASE}</span>);

export type Town = { id: string; name: string; to: string; lines: number; hour: number; last: number; on: number | null }; // last: when somebody was last heard. on: how many drivers have it on, if the city answers
const lines = (n: number) => `${n1(n)} ${n === 1 ? 'γραμμή' : 'γραμμές'}`;
/** The cities, each with its sign, to choose from, and what is on its air. here: the one that is chosen, or nothing for all. */
export function Airs({ towns, here, all }: { towns: Town[]; here: string; all: string }) {
  const { turns, from } = useContext(Now), plays = useHears(), now = useClock(from), sum = (of: 'lines' | 'hour') => towns.reduce((n, t) => n + t[of], 0);
  return (
    <nav className="airs" aria-label="Πόλη">
      {towns.length > 1 && (
        <div className="every" data-on={here ? undefined : ''}>
          <Link href={all} scroll={false} aria-current={here ? undefined : 'true'}>Όλες οι πόλεις</Link>
          <p>{lines(sum('hour'))} την τελευταία ώρα</p>
          <p className="is">{lines(sum('lines'))} σε 48 ώρες</p>
        </div>
      )}
      {towns.map((t) => {
        const [turn] = turns.filter((o) => o.city === t.id), speaks = turn && turn.secs === undefined, on = plays === t.id;
        return (
          <div key={t.id} data-on={here === t.id ? '' : undefined} data-city={t.id} data-air={speaks ? '' : undefined}>
            <Link href={t.to} scroll={false} aria-current={here === t.id ? 'true' : undefined}>{t.name}</Link>
            <p>{t.on !== null && `${n1(t.on)} ${t.on === 1 ? 'ακούει' : 'ακούν'} · `}{lines(t.hour)} την ώρα</p>
            <div className="is">{speaks ? <><Plate of={turn} />μιλάει<Wave of={turn.voice} last={40} /><span className="long">{long(turn)}</span></> : turn ? <><Plate of={turn} />μόλις μίλησε</> : !t.last ? 'Κανείς δεν έχει μιλήσει' : now - t.last < 60e3 ? 'Μόλις μίλησαν' : <span>Ησυχία <i>εδώ και </i>{ago(now - t.last)}</span>}</div>
            <button type="button" className="hear" aria-pressed={on} title={on ? 'Σταματήστε τον ήχο' : 'Ακούστε τη ζωντανά'} aria-label={`${on ? 'Σταματήστε' : 'Ακούστε'} τον ασύρματο: ${t.name}`} onClick={() => hear(on ? '' : t.id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />{on ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}</svg>
            </button>
          </div>
        );
      })}
    </nav>
  );
}
/** The time by the server's clock, which nobody sees change by less than a few seconds. */
function useClock(from: number) {
  const [now, set] = useState(from);
  useEffect(() => {
    const ahead = from - Date.now(), t = setInterval(() => set(Date.now() + ahead), 5000);
    set(from);
    return () => clearInterval(t);
  }, [from]);
  return now;
}

/** Whether we hear of it at once. */
export function Up() {
  const { up } = useContext(Now);
  return <span className={up ? 'pill beat' : 'pill off'}><i className={up ? 'dot' : 'dot off'} />{up ? 'Ζωντανά' : 'Συνδεόμαστε…'}</span>;
}

const SLIDE = { duration: 380, easing: 'cubic-bezier(.2, .8, .2, 1)' }, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The lines, those that are being said above the others. day: today, which they stand under; not given where the latest is not what somebody looks at, and then they are left out. town: also says in which city each is. city: only of this one. */
export function Stream({ day, city, town, children }: { day?: string; city?: string; town?: Record<string, string>; children: ReactNode }) {
  const seen = useContext(Now), turns = day ? seen.turns.filter((t) => !city || t.city === city) : [], box = useRef<HTMLUListElement>(null), were = useRef(new Map<Element, number>()), [missed, miss] = useState(0), said = turns.map((t) => t.key).join(' ');
  useLayoutEffect(() => { // what is there already moves to its new place, and what is new is written into it
    const ul = box.current!, old = were.current, top = ul.getBoundingClientRect().top, seen = top >= 0, still = calm();
    let shift = 0, fresh = 0;
    were.current = new Map([...ul.children].map((li) => [li, (li as HTMLElement).offsetTop]));
    if (!old.size) return;
    for (const [li, y] of were.current) {
      const was = old.get(li);
      if (was !== undefined) shift ||= y - was;
      else if (li.matches('.line:not(.now)')) fresh++;
      if (still || !seen || top + y > innerHeight * 1.5) continue;
      if (was !== undefined) y !== was && li.animate([{ transform: `translateY(${was - y}px)` }, { transform: 'none' }], { ...SLIDE, composite: 'add' });
      else if (li.matches('.line:not(.now)')) {
        li.animate([{ backgroundColor: '#fdf0c4' }, { backgroundColor: '#fdf0c400' }], { duration: 2600, easing: 'ease-in' });
        li.querySelector('.words')?.animate([{ clipPath: 'inset(-2px 100% -2px 0)' }, { clipPath: 'inset(-2px 0 -2px 0)' }], { duration: 700, easing: 'cubic-bezier(.3, .1, .3, 1)' });
      }
    }
    if (seen) return;
    if (fresh) miss((n) => n + fresh);
    if (shift && !CSS.supports('overflow-anchor: auto')) scrollBy(0, shift); // whoever reads further down goes on reading. The others do that by themselves
  }, [children, said]);
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => e.isIntersecting && miss(0));
    o.observe(box.current!.closest('section')!.querySelector('header')!);
    return () => o.disconnect();
  }, []);
  return (
    <>
      <div className="newer" role="status">{day && missed > 0 && <button type="button" onClick={() => document.getElementById('log')?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' })}>↑ {missed === 1 ? 'Μία νέα γραμμή' : `${missed} νέες γραμμές`}</button>}</div>
      <ul className="log talk" ref={box} data-towns={town ? '' : undefined}>
        {day && <li className="day">{day}</li>}
        {turns.map((t) => (
          <li key={t.key} className="line now" data-city={t.city} data-wait={t.secs !== undefined ? '' : undefined}>
            <span className="time"><i className="dot" />{t.secs === undefined ? 'τώρα' : 'μόλις'}</span>
            {town && <span className="sign">{town[t.city]}</span>}
            <Plate of={t} />
            <div className="words"><Wave of={t.voice} />{t.secs !== undefined && <span className="soft">γράφεται…</span>}</div>
            <span className="secs"><span className="long">{long(t)}</span></span>
          </li>
        ))}
        {children}
      </ul>
    </>
  );
}
