'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Desk } from '@/src/game/desk.js';
import type { BASE } from '@/src/game/wire.js';
import { onAsked, plays } from './hears';
import { Who } from './player';

type Now = { on: boolean; up: boolean; silent: boolean; opening: boolean; asking: boolean; theirs: number | typeof BASE | null; why?: string; mine: number | false; ears: number; note: string };
const FIRST: Now = { on: false, up: false, silent: false, opening: false, asking: false, theirs: null, mine: false, ears: 0, note: '' }; // until its code is here
const FIELD = 'input:not([type=checkbox], [type=radio]), textarea, select'; // where a C is a letter
const READ = 8000; // milliseconds for a note: after that it says again who speaks
const LATELY = 120_000; // milliseconds: a number goes on to another driver, so after a while it may not be who spoke any more
const AT = 'tarifas-air'; // which city's drivers, kept from one visit to the next
const voice = async () => {
  const r = await fetch('/admin/voice', { cache: 'no-store' });
  return r.ok ? r.text() : null;
};

/** What the drivers of one city say to each other, live, and it goes on from one page of /admin to the next, also where the browser loads that one anew. Nothing of it is kept. Whoever holds the button, or C as in the game, speaks to all of them.
    Every city has a channel of its own. Which one this is on does not follow the page: it is chosen here, and stays. */
export function Listen({ cities }: { cities: { id: string; name: string }[] }) {
  const [city, be] = useState<string | null>(null), go = useRef(false); // go: it was on in the city before, so it is in this one
  useEffect(() => be(cities.find((c) => c.id === localStorage.getItem(AT))?.id || cities[0].id), [cities]); // not before the page is there: the server does not know
  const move = (to: string, on: boolean) => ((go.current = on), localStorage.setItem(AT, to), be(to));
  useEffect(() => onAsked((c) => void (c && c !== city && move(c, true)))); // from a button on the page. The one for the city that is on is heard below
  return city && <Air key={city} city={city} go={go}>{(on) => cities.length > 1 && <select aria-label="Ο ασύρματος ποιας πόλης" value={city} onChange={(e) => move(e.target.value, on)}>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Air>;
}
function Air({ city, go, children }: { city: string; go: { current: boolean }; children: (on: boolean) => React.ReactNode }) {
  const router = useRouter(), set = useRef<Desk>(null), [now, tell] = useState<Now | null>(null), [last, keep] = useState<number | null>(null), [fell, fall] = useState(false), theirs = now?.theirs;
  useEffect(() => {
    let left = false;
    void import('@/src/game/desk.js').then(({ Desk }) => { // not above: it wants the address of the page, and the server has none
      if (left) return;
      const l = (set.current ??= new Desk(voice, city)) as Desk & Now;
      l.show = () => (tell({ on: l.on, up: l.up, silent: l.silent, opening: l.opening, asking: l.asking, theirs: l.theirs, why: l.why, mine: l.mine, ears: l.ears, note: l.note }), typeof l.theirs === 'number' && keep(l.theirs), plays(l.on ? city : ''));
      l.gone = () => router.refresh(); // somebody has switched it off
      if (go.current) (go.current = false), void l.turn(true);
      else l.back();
      l.show();
    }).catch((e) => (console.error(e), fall(true)));
    let c = false; // is down
    const let_go = () => ((c = false), void set.current?.release()); // of the button, wherever the finger is by then
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return void (c && let_go()); // ⌘C copies. And as long as ⌘ is down a Mac does not say that another key was let go
      if (e.code !== 'KeyC' || (e.target as Element).closest?.(FIELD)) return;
      e.preventDefault();
      if (!e.repeat) (c = true), void set.current?.press();
    };
    const up = (e: KeyboardEvent) => e.code === 'KeyC' && c && let_go();
    const wake = () => set.current?.wake(), leave = () => set.current?.leave();
    addEventListener('blur', let_go);
    addEventListener('keydown', key), addEventListener('keyup', up);
    addEventListener('click', wake, true), addEventListener('keydown', wake, true);
    addEventListener('pagehide', leave);
    const deaf = onAsked((c) => void ((!c || c === city) && set.current?.turn(!!c)));
    return () => {
      left = true;
      deaf();
      removeEventListener('blur', let_go);
      removeEventListener('keydown', key), removeEventListener('keyup', up);
      removeEventListener('click', wake, true), removeEventListener('keydown', wake, true);
      removeEventListener('pagehide', leave);
      set.current?.turn(false);
    };
  }, [router, city, go]);
  useEffect(() => {
    if (theirs || !last) return;
    const t = setTimeout(() => keep(null), LATELY);
    return () => clearTimeout(t);
  }, [theirs, last]);
  const note = now?.note;
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => set.current?.say(''), READ);
    return () => clearTimeout(t);
  }, [note]);
  if (fell) return <div className="listen" data-now="off"><p role="alert">Ο ασύρματος δεν φόρτωσε</p><button type="button" onClick={() => location.reload()}>Φορτώστε ξανά τη σελίδα</button></div>;
  const { on, up, silent, opening, asking, why, mine, ears } = now || FIRST, speak = asking && up, press = () => void set.current?.press(), release = () => void set.current?.release();
  const says = !now ? 'Φορτώνει…' : mine ? (ears ? `Σας ακούν ${ears}` : 'Δεν σας ακούει κανείς') : speak ? 'Μιλήστε' : opening ? 'Ανοίγει το μικρόφωνο…' : note || (!on ? why : !up ? 'Συνδεόμαστε…' : silent ? 'Πατήστε οπουδήποτε για να ακούσετε' : typeof theirs === 'string' ? 'Μιλάει το κέντρο' : last ? <>{theirs ? 'Μιλάει' : 'Τελευταίο μίλησε'} το <Who licence={last} city={city}>ταξί {last}</Who></> : 'Τώρα δεν μιλάει κανείς');
  return (
    <div className="listen" data-now={mine || speak ? 'mine' : !on ? 'off' : theirs ? 'theirs' : 'on'}>
      {says && <p role="status">{says}</p>}
      {children(on)}
      <button type="button" disabled={!now} onClick={() => set.current?.turn(!on)}>{on ? 'Σταματήστε' : 'Ακούστε τον ασύρματο'}</button>
      <button
        type="button" className="hold" disabled={!now} aria-keyshortcuts="C" title="Σας ακούν όλοι οι οδηγοί με ανοιχτό ασύρματο. Στο παιχνίδι γράφει «Κέντρο»."
        onPointerDown={(e) => e.button || (e.currentTarget.setPointerCapture(e.pointerId), press())} onPointerUp={release} onPointerCancel={release} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), e.repeat || press())} onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && release()} onBlur={release}
      ><kbd>C</kbd>Κρατήστε και μιλήστε</button>
    </div>
  );
}
