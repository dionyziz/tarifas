'use client';
// The frame of /admin: the rail at the side with what is about the whole game on top and the cities below it, on a phone the five that matter at the foot, and the pages of a part in a row under its name.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Doors } from '@/lib/doors';
import type { Town } from '@/lib/towns';
import { hourAt, skyAt } from '@/src/game/clock.js';
import { leave } from '../actions';
import { euro, n1 } from './say';

/** What the rail says beside its names, asked for again and again while the panel is open (app/admin/live/route.ts). players, paid: of today. heed: how many things want to be looked at. at: the server's clock when it answered, which the time in the game goes by. */
export type Glance = { towns: Town[]; players: number; paid: number; heed: number; at: number };
type Part = { key: string; name: string; pages: [to: string, name: string][] };
/** The parts about the whole game, each with its pages. The first one opens with the part. What a new page shows and does gets a tool in lib/mcp.ts in the same pull request, see README.md. */
const PARTS: Part[] = [
  { key: 'players', name: 'Παίκτες', pages: [['/admin/players', 'Ποιοι έρχονται'], ['/admin/players/top', 'Οι πρώτοι'], ['/admin/players/road', 'Τι κάνουν στον δρόμο'], ['/admin/players/devices', 'Συσκευές και εικόνα'], ['/admin/players/barred', 'Αποκλεισμένοι']] },
  { key: 'money', name: 'Χρήματα', pages: [['/admin/money', 'Έσοδα και κέρδος'], ['/admin/money/sales', 'Όλες οι αγορές'], ['/admin/codes', 'Πάσα και κωδικοί'], ['/admin/money/prices', 'Τιμές']] },
  { key: 'talk', name: 'Κουβέντες', pages: [['/admin/stories', 'Ιστορίες'], ['/admin/questions', 'Ερωτήσεις']] },
  { key: 'wireless', name: 'Ασύρματος', pages: [['/admin/wireless', 'Κοινότητα'], ['/admin/wireless/said', 'Τι ειπώθηκε'], ['/admin/wireless/strikes', 'Προειδοποιήσεις'], ['/admin/wireless/settings', 'Ρυθμίσεις']] },
  { key: 'content', name: 'Περιεχόμενο', pages: [['/admin/updates', 'Νέα του παιχνιδιού'], ['/admin/ads', 'Στάσεις'], ['/admin/radio', 'Ραδιόφωνο']] },
  { key: 'system', name: 'Σύστημα', pages: [['/admin/system', 'Υγεία'], ['/admin/claude', 'Claude και άλλα προγράμματα']] },
];
const ICONS: Record<string, string> = {
  now: 'M3 12h4l2.5-6 4 12 2.5-6H21',
  players: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M21 19v-1a4 4 0 0 0-3-3.85M15.5 4.15a3 3 0 0 1 0 5.7',
  money: 'M17.5 6.6a6.6 6.6 0 1 0 0 10.8M4 10.4h9M4 13.6h8',
  talk: 'M4 5h16v11H10l-5 4v-4H4z',
  wireless: 'M4.5 9a10.5 10.5 0 0 1 15 0M7.6 12.2a6.2 6.2 0 0 1 8.8 0M12 16.4h.01',
  content: 'M4 10v4h3l6 4V6l-6 4zM16.5 9a4 4 0 0 1 0 6',
  system: 'M4 5h16v6H4zM4 13h16v6H4zM7.5 8h.01M7.5 16h.01',
  towns: 'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  day: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  night: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  all: 'M5 12h.01M12 12h.01M19 12h.01',
};
const Icon = ({ of }: { of: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[of]} /></svg>;
const EVERY = 15_000, PAUSE = 60; // milliseconds between two looks, and that the mouse has to stay
const DOORS: Record<Doors, string> = { off: 'κλειστή', pass: 'μόνο με πάσο', all: '' }, DOT: Record<Doors, string> = { off: 'dot off', pass: 'dot pass', all: 'dot' };
const drive = (t: Town) => (t.now ? t.now.free + t.now.paid : 0), part = (at: string) => PARTS.find((p) => p.pages.some(([to]) => to === at));
/** How a city is doing, in a few words. */
export const brief = (t: Town) => (!t.now ? 'ο διακομιστής δεν απαντάει' : [`${n1(drive(t))} ${drive(t) === 1 ? 'οδηγεί' : 'οδηγούν'}`, t.doors === 'all' ? t.now.waiting > 0 && `${n1(t.now.waiting)} στην ουρά` : DOORS[t.doors]].filter(Boolean).join(' · '));

/** Fetches its page as soon as the mouse or a finger is on it, so that most of the time it is there by the press. */
function To({ to, on, className, onClick, children }: { to: string; on?: boolean; className?: string; onClick?: () => void; children: React.ReactNode }) {
  const [near, come] = useState(false), t = useRef<ReturnType<typeof setTimeout>>(undefined), away = () => (clearTimeout(t.current), come(false));
  useEffect(() => () => clearTimeout(t.current), []);
  return <Link href={to} className={className} aria-current={on ? 'page' : undefined} prefetch={near && !on ? true : null} onClick={onClick} onPointerEnter={() => (t.current = setTimeout(() => come(true), PAUSE))} onPointerDown={() => come(true)} onFocus={() => come(true)} onPointerLeave={away} onBlur={away}>{children}</Link>;
}

/** The sun is up for half of the day there. */
const night = (hour: number) => hour < 6 || hour >= 18;
/** The time in the game, running by itself. It is the same in every city, and a day there takes twenty minutes (src/game/clock.js). off: how many milliseconds the server's clock is ahead of this computer's. */
function Hour({ off }: { off: number }) {
  const [minute, tick] = useState<number | null>(null); // of the day there. Nothing until it runs in the browser: what the server knew is old by then
  useEffect(() => {
    const look = () => tick(Math.floor(hourAt(Date.now() + off) * 60)), t = setInterval(look, 200); // one of its minutes takes less than a second
    look();
    return () => clearInterval(t);
  }, [off]);
  if (minute === null) return <span className="hour" />;
  const rain = skyAt(Date.now() + off).rain > 0;
  return <span className="hour" role="timer" title="Η ώρα στο παιχνίδι, ίδια σε όλες τις πόλεις. Μια μέρα εκεί κρατάει 20 λεπτά."><Icon of={night(minute / 60) ? 'night' : 'day'} /><b>{Math.floor(minute / 60)}:{String(minute % 60).padStart(2, '0')}</b><span>στο παιχνίδι{rain && ' · βρέχει'}</span></span>;
}

/** The rail, the bar that a phone has in its place, and the five at its foot. Of those, «Πόλεις» and «Όλα» open the rail over the page. */
export function Frame({ first }: { first: Glance }) {
  const at = usePathname(), [now, set] = useState(first), [open, show] = useState<'towns' | 'all' | null>(null), here = part(at)?.key, town = at.match(/^\/admin\/city\/([\w-]+)/)?.[1];
  const [off, sync] = useState(0), quickest = useRef(Infinity); // until the server has answered once, this computer's own clock
  useEffect(() => {
    const t = setInterval(async () => {
      const sent = Date.now(), r = document.hidden ? null : await fetch('/admin/live', { cache: 'no-store' }).catch(() => null); // no line for a moment: the last numbers stay
      if (!r?.ok) return;
      const got: Glance = await r.json(), took = Date.now() - sent;
      set(got);
      if (took < quickest.current) (quickest.current = took), sync(Math.round(got.at - sent - took / 2)); // the answer that came quickest is nearest to the truth
    }, EVERY);
    return () => clearInterval(t);
  }, []);
  useEffect(() => show(null), [at]);
  const driving = now.towns.reduce((n, t) => n + drive(t), 0), says = `${n1(driving)} ${driving === 1 ? 'οδηγεί' : 'οδηγούν'}`, close = () => show(null);
  const hint: Record<string, React.ReactNode> = { players: now.players > 0 && `${n1(now.players)} σήμερα`, money: now.paid > 0 && euro(now.paid), system: now.heed > 0 && <i className="dot warn" title="Κάτι θέλει προσοχή" /> };
  const foot: [key: string, name: string, to?: string][] = [['now', 'Τώρα', '/admin'], ['towns', 'Πόλεις', now.towns.length === 1 ? `/admin/city/${now.towns[0].id}` : undefined], ['players', 'Παίκτες', '/admin/players'], ['money', 'Χρήματα', '/admin/money'], ['all', 'Όλα']];
  const lit = open || (at === '/admin' ? 'now' : town ? 'towns' : here === 'players' || here === 'money' ? here : 'all');
  return (
    <>
      <header className="bar"><b>ΤΑΡΙΦΑΣ</b><Hour off={off} /><em><i className={driving ? 'dot' : 'dot off'} />{says}</em></header>
      <nav className="rail" data-open={open || undefined} aria-label="Διαχείριση">
        <div className="brand"><b>ΤΑΡΙΦΑΣ</b><span>διαχείριση</span></div>
        <Hour off={off} />
        <To to="/admin" on={at === '/admin'} onClick={close}><Icon of="now" />Τώρα<em>{says}</em></To>
        <h2>Όλο το παιχνίδι</h2>
        {PARTS.map((p) => <To key={p.key} to={p.pages[0][0]} on={p.key === here} onClick={close}><Icon of={p.key} />{p.name}{hint[p.key] && <em>{hint[p.key]}</em>}</To>)}
        <h2 className="towns">Πόλεις</h2>
        {now.towns.map((t) => <To key={t.id} to={`/admin/city/${t.id}`} className="town" on={t.id === town} onClick={close}><span className="sign">{t.is}</span><em><i className={t.now ? DOT[t.doors] : 'dot bad'} />{brief(t)}</em></To>)}
        <form action={leave}><button className="out">Έξοδος</button></form>
      </nav>
      <nav className="dock" aria-label="Τα βασικά">
        {foot.map(([key, name, to]) => to
          ? <To key={key} to={to} on={lit === key} onClick={close}><Icon of={key} />{name}</To>
          : <button key={key} type="button" aria-current={lit === key ? 'page' : undefined} aria-expanded={open === key} onClick={() => show(open === key ? null : (key as 'towns' | 'all'))}><Icon of={key} />{name}</button>)}
      </nav>
    </>
  );
}

/** The pages of the part that is open, if it has more than one. more: what stands beside a name, by its address. */
export function Sub({ more = {} }: { more?: Record<string, React.ReactNode> }) {
  const at = usePathname(), pages = part(at)?.pages || [];
  return pages.length > 1 && <nav className="sub">{pages.map(([to, name]) => <To key={to} to={to} on={to === at}>{name}{more[to] !== undefined && <span className="soft"> {more[to]}</span>}</To>)}</nav>;
}
