'use client';
// A player, the same wherever they stand in /admin: <Who> is their number plate or name, which opens <Card>, the panel at the side with all there is to know about them, and <Acts> is what an admin can do to them.
import Link from 'next/link';
import { unstable_isUnrecognizedActionError as gone, useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { KINDS, SPANS } from '@/lib/kinds';
import type { Pass, Player } from '@/lib/player';
import { FIRST, SIGNS } from '@/src/cities/signs.js';
import { EVER, TERMS, type Term, until } from '@/lib/terms';
import { NAME } from '@/src/game/fine.js';
import { ban, expel, silence } from '../actions';
import { Columns, Gauge } from './charts';
import { CLOCK, at, cents, dayName, n1 } from './say';

type Asked = { id?: string; licence?: number | null; city?: string; sought?: boolean }; // sought: somebody typed it, so there may never have been such a player
const OPEN = 'player', EVERY = 10_000; // milliseconds between two looks at somebody whose card is open
const when = (t: number) => at(t, { day: 'numeric', month: 'short', ...CLOCK }), ends = (t: number) => (t >= EVER ? 'για πάντα' : `ως ${when(t)}`), date = (t: number) => at(t, { day: 'numeric', month: 'short' });
/** Euros that came or went, with their sign. */
const signed = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toLocaleString('el', { style: 'currency', currency: 'EUR', signDisplay: 'exceptZero' });
/** So long, in the largest of minutes, hours and days that says it. */
const lasts = (ms: number) => { const m = Math.max(1, Math.round(ms / 60_000)), h = Math.round(m / 60), d = Math.round(h / 24); return m < 90 ? (m === 1 ? '1 λεπτό' : `${m} λεπτά`) : h < 36 ? `${h} ώρες` : `${d} μέρες`; };
const many = (n: number, one: string, more: string) => `${n1(n)} ${n === 1 ? one : more}`;
const SHOWN = 4, LONG = 7200; // passes that the card lists, and seconds in a day from which its chart counts in hours
const TASKS = ['quiet', 'banned', 'out'] as const;
type Task = (typeof TASKS)[number];
const ASK: Record<Task, string> = { quiet: 'Για πόσο να μη μιλάει στον ασύρματο;', banned: 'Για πόσο να μην μπαίνει στην πόλη;', out: 'Χάνει το ταξί τώρα. Μπορεί να ξαναμπεί από την ουρά.' };

/** The number of a taxi, or with words in it a name: whoever presses it sees the player. id: who. Without it, whoever drives that taxi now in that city: each has a taxi 7. Without a city either, in the first city that has such a taxi. */
export function Who({ id, licence, city, look = 'free', children }: Asked & { look?: string; children?: ReactNode }) {
  return (
    <button type="button" className={children ? 'whom' : `plate ${look}`} title="Δείτε τον παίκτη" aria-haspopup="dialog" onClick={(e) => (e.preventDefault(), dispatchEvent(new CustomEvent(OPEN, { detail: { id, licence, city, from: e.currentTarget } })))}>
      {children ?? licence ?? '–'}
    </button>
  );
}

/** The box that finds somebody: by the number of a taxi that is being driven now, or by the first eight letters of a player's code, as the card and the lists show it. city: in which city the taxi drives. Without it, the first city in which somebody drives that number. */
export function Find({ city }: { city?: string }) {
  return (
    <form className="find" role="search" onSubmit={(e) => {
      e.preventDefault();
      const box = e.currentTarget.elements.namedItem('who') as HTMLInputElement, said = box.value.trim().toLowerCase();
      if (said) dispatchEvent(new CustomEvent(OPEN, { detail: { ...(/^\d{1,3}$/.test(said) ? { licence: +said, city } : { id: said }), sought: true, from: box } }));
    }}>
      <input name="who" placeholder="Βρείτε παίκτη: αριθμός ταξί ή κωδικός" aria-label="Βρείτε παίκτη με τον αριθμό του ταξί ή τον κωδικό του" autoComplete="off" enterKeyHint="search" />
    </form>
  );
}

/** What can be done to a player, in a row or on a card. licence: the taxi that they drive now, if they do. quiet, banned: until when they may not speak or come in, or 0. only: one thing alone, for a list of those to whom it has been done. done: is called afterwards; the page is asked for anew in any case. */
type Done = { id: string; licence?: number | null; quiet?: number; banned?: number; only?: 'quiet' | 'banned'; done?: () => void };
export const Acts = (p: Done) => <Buttons key={p.id} {...p} />;
function Buttons({ id, licence, only, done, ...said }: Done) {
  const router = useRouter(), [asks, ask] = useState<Task | null>(null), [over, set] = useState<{ quiet?: number; banned?: number; out?: boolean }>({}), [wrong, tell] = useState('');
  const server = `${said.quiet || 0} ${said.banned || 0} ${licence}`, [was, see] = useState(server);
  if (was !== server) see(server), set({}); // it knows by now, and better
  const quiet = over.quiet ?? said.quiet ?? 0, banned = over.banned ?? said.banned ?? 0, drives = !!licence && !over.out && !banned;
  /** Shows it at once, and takes it back if it did not work. */
  async function act(task: Task, term: Term | null) {
    const before = over;
    ask(null), tell(''), set({ ...over, ...(task === 'out' ? { out: true } : { [task]: term ? until(term) : 0 }) });
    const r = await (task === 'quiet' ? silence(id, term) : task === 'banned' ? ban(id, term) : expel(id)).catch((e) => ({ error: gone(e) ? 'Δεν έγινε: βγήκε νέα έκδοση. Ανανεώστε τη σελίδα.' : 'Δεν έγινε. Δοκιμάστε ξανά.' }));
    if (r?.error) return set(before), tell(r.error);
    router.refresh();
    done?.();
  }
  return (
    <div className="acts">
      {!only && !!quiet && <p className="mute">Δεν μιλάει στον ασύρματο {ends(quiet)}.</p>}
      {!only && !!banned && <p className="mute">Δεν μπαίνει στην πόλη {ends(banned)}.</p>}
      {asks ? (
        <fieldset className="act">
          <legend>{ASK[asks]}</legend>
          {asks === 'out' ? <button type="button" className="plain danger" onClick={() => act('out', null)}>Πάρτε την άδεια</button>
            : (Object.keys(TERMS) as Term[]).map((t, i) => <button key={t} type="button" className="plain danger" autoFocus={!i} onClick={() => act(asks, t)}>{TERMS[t]}</button>)}
          <button type="button" className="plain" autoFocus={asks === 'out'} onClick={() => ask(null)}>Άκυρο</button>
        </fieldset>
      ) : (
        <div className="act">
          {only !== 'banned' && (quiet ? <button type="button" className="plain" onClick={() => act('quiet', null)}>Να ξαναμιλάει</button> : <button type="button" className="plain" onClick={() => ask('quiet')}>Κόψτε τον ασύρματο</button>)}
          {only !== 'quiet' && (banned ? <button type="button" className="plain" onClick={() => act('banned', null)}>Να ξαναμπαίνει</button> : <button type="button" className="plain danger" onClick={() => ask('banned')}>Αποκλείστε</button>)}
          {!only && drives && <button type="button" className="plain" onClick={() => ask('out')}>Πάρτε την άδεια</button>}
        </div>
      )}
      <p className="note bad" role="status">{wrong}</p>
    </div>
  );
}

/** In the layout, once: it stays open from one page to the next, and what is behind it can still be used. many: there is more than one city, so it says in which one they drive. */
export function Card({ many }: { many: boolean }) {
  const [who, set] = useState<Asked | null>(null), [p, tell] = useState<Player | null>(null), [none, miss] = useState(''), box = useRef<HTMLElement>(null), from = useRef<HTMLElement | null>(null), now = useRef(0);
  const close = useCallback(() => (set(null), from.current?.focus({ preventScroll: true })), []);
  /** The number goes on to somebody else when its driver leaves, so it is only asked for once. */
  const look = useCallback(async ({ id, licence, city, sought }: Asked) => {
    const turn = ++now.current, r = await fetch(`/admin/player?${id ? `id=${id}` : `taxi=${licence}${city ? `&city=${city}` : ''}`}`, { cache: 'no-store' }).catch(() => null), found = r?.ok ? ((await r.json()) as Player) : null;
    if (turn !== now.current) return; // another one has been opened meanwhile
    if (found) return tell(found), miss(''), id || set({ id: found.id, licence: found.taxi });
    miss(r?.status === 404 ? (sought ? (id ? 'Δεν βρέθηκε παίκτης με αυτόν τον κωδικό.' : 'Κανείς δεν οδηγεί τώρα αυτό το ταξί.') : id ? 'Δεν υπάρχει πια.' : 'Δεν οδηγεί πια.') : r?.status === 401 ? 'Μπείτε ξανά με τον κωδικό σας.' : 'Δεν απαντάει ο διακομιστής.');
  }, []);
  useEffect(() => {
    const open = (e: Event) => {
      const { from: button, ...asked } = (e as CustomEvent<Asked & { from: HTMLElement }>).detail;
      (from.current = button), tell(null), miss(''), set(asked);
      requestAnimationFrame(() => box.current?.focus({ preventScroll: true }));
    };
    addEventListener(OPEN, open);
    return () => removeEventListener(OPEN, open);
  }, []);
  useEffect(() => {
    if (!who) return;
    const again = () => void look(who), key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    again();
    const t = setInterval(() => document.hidden || again(), EVERY);
    addEventListener('keydown', key);
    return () => (clearInterval(t), removeEventListener('keydown', key));
  }, [who, look, close]);
  if (!who) return null;
  const taxi = p?.taxi ?? who.licence, small = () => matchMedia('(max-width: 620px)').matches && close(); // there it covers the page that the link leads to
  return (
    <aside className="player" role="dialog" aria-label="Παίκτης" tabIndex={-1} ref={box}>
      <div className="top">
        {taxi && <span className={`plate ${p && !p.here ? '' : p?.here?.ride ? 'ride' : 'free'}`}>{taxi}</span>}
        <h2>{taxi ? `Ταξί ${taxi}` : 'Παίκτης'}{p && <small>{p.id.slice(0, 8)}{p.touch !== null && (p.touch ? ' · κινητό' : ' · υπολογιστής')}</small>}</h2>
        <button type="button" onClick={close} aria-label="Κλείσιμο">×</button>
      </div>
      {!p ? <p className="soft" role="status">{none || 'Φορτώνει…'}</p> : <About p={p} many={many} none={none} small={small} again={() => look(who)} />}
    </aside>
  );
}

/** What the card says once it knows who it is: where they are now, in a few words whether they pay, how long they have been coming and whether there was trouble, their numbers, their passes with what each cost and left, the last two weeks day by day, and the rest below. */
function About({ p, many: towns, none, small, again }: { p: Player; many: boolean; none: string; small: () => void; again: () => void }) {
  const now = Date.now(), today = p.byDay.at(-1), played = p.byDay.filter((d) => d.seconds > 0).length, fresh = p.first !== null && date(p.first) === date(now), brief = p.seconds < 5400;
  const state = p.here ? [p.here.away ? 'Χάθηκε η σύνδεση' : p.here.ride ? 'Οδηγεί τώρα, με πελάτη' : 'Οδηγεί τώρα', towns && SIGNS[p.here.city].is, p.here.street, `από τις ${at(p.here.since, CLOCK)}`].filter(Boolean).join(', ') : `Δεν οδηγεί τώρα${p.last ? `. Τελευταία φορά ${when(p.last)}` : ''}`;
  const comes = !p.shifts ? 'Δεν έχει οδηγήσει' : p.days >= 3 ? `Τακτικός, ${p.days} μέρες` : p.days === 2 ? 'Ξαναήρθε, 2 μέρες' : fresh ? 'Νέος, από σήμερα' : 'Ήρθε μία μέρα';
  const hours = Math.max(...p.byDay.map((d) => d.seconds)) >= LONG, about = (d: Player['byDay'][number]) => [d.shifts > 0 && many(d.shifts, 'βάρδια', 'βάρδιες'), d.rides > 0 && many(d.rides, 'κούρσα', 'κούρσες')].filter(Boolean).join(', ') || undefined;
  const days = p.byDay.map((d, i) => (i === p.byDay.length - 1 ? `${dayName(d.day)}, σήμερα` : dayName(d.day))), foot = [0, Math.floor((p.byDay.length - 1) / 2), p.byDay.length - 1].map((i) => (i === p.byDay.length - 1 ? 'σήμερα' : dayName(p.byDay[i].day).replace(/^\S+ /, '')));
  return (
    <>
      <p className="doing"><i className={p.here ? (p.here.away ? 'dot bad' : 'dot') : 'dot off'} />{state}.{none && ` ${none}`}</p>
      <ul className="tags">
        {p.bought > 0 ? <li className="pill">Πλήρωσε {cents(p.bought / 100)}</li> : !p.free.length && <li className="pill off">Δεν έχει πληρώσει</li>}
        {p.free.length > 0 && <li className="pill pass">Δωρεάν κωδικός: {p.free.map((k) => KINDS[k]).join(', ')}</li>}
        <li className={fresh && p.days < 2 ? 'pill warn' : 'pill off'}>{comes}</li>
        {p.strikes > 0 && <li className="pill bad">{many(p.strikes, 'προειδοποίηση', 'προειδοποιήσεις')}</li>}
        {p.banned > 0 && <li className="pill bad">Αποκλεισμένος</li>}
        {p.quiet > 0 && <li className="pill warn">Χωρίς ασύρματο</li>}
      </ul>
      <dl className="nums">
        <div><dt>{brief ? 'Λεπτά' : 'Ώρες'}</dt><dd>{brief ? n1(Math.round(p.seconds / 60)) : n1(p.seconds / 3600)}</dd>{p.days > 1 && today && today.seconds > 0 && <small>σήμερα {brief ? n1(Math.round(today.seconds / 60)) : n1(today.seconds / 3600)}</small>}</div>
        <div><dt>Κούρσες</dt><dd>{n1(p.rides)}</dd>{p.days > 1 && p.today > 0 && <small>σήμερα {n1(p.today)}</small>}</div>
        <div><dt>Μέρες</dt><dd>{n1(p.days)}</dd>{p.first && <small>από {date(p.first)}</small>}</div>
        <div><dt>Αστέρια</dt><dd>{p.stars === null ? '–' : n1(p.stars)}</dd>{p.stars !== null && <small>μέσος όρος</small>}</div>
      </dl>
      {p.passes.length > 0 && <section className="pay">
        <h3>Πάσα{Math.abs(p.profit) >= 0.005 && <i className={p.profit < 0 ? 'down' : 'up'} title="Ό,τι μένει από όσα πλήρωσε μετά τον ΦΠΑ και τη Stripe, χωρίς το κόστος των απαντήσεων. Εκτίμηση.">{p.profit < 0 ? 'ζημιά' : 'κέρδος'} {signed(p.profit)}</i>}</h3>
        <ul>{p.passes.slice(0, SHOWN).map((c, i) => <Owned key={i} c={c} now={now} />)}</ul>
        {p.passes.length > SHOWN && <p className="soft small">Και {many(p.passes.length - SHOWN, 'παλιότερο', 'παλιότερα')}.</p>}
      </section>}
      {played > 1 && <section className="lately">
        <h3>Οι τελευταίες {p.byDay.length} μέρες</h3>
        <h4>{hours ? 'Ώρες' : 'Λεπτά'} στο τιμόνι</h4>
        <Columns data={p.byDay.map((d, i) => ({ at: days[i], n: hours ? Math.round(d.seconds / 360) / 10 : Math.round(d.seconds / 60), more: about(d) }))} unit={hours ? ['ώρα', 'ώρες'] : ['λεπτό', 'λεπτά']} ends={[]} tall={76} wide={14} lines={2} />
        <h4>Κούρσες</h4>
        <Columns data={p.byDay.map((d, i) => ({ at: days[i], n: d.rides }))} unit={['κούρσα', 'κούρσες']} ends={foot} tall={46} wide={14} lines={2} />
      </section>}
      {p.said.length > 0 && <section>
        <h3>Τελευταία στον ασύρματο</h3>
        <ul>{p.said.map((l) => <li key={l.id} className={l.strike ? 'bad' : undefined}><span className="soft">{at(l.at, CLOCK)}</span> {l.text || 'Δεν γράφτηκε.'}</li>)}</ul>
      </section>}
      {p.known.near.length > 0 && <section>
        <h3>Από την ίδια διεύθυνση ({n1(p.known.of)})</h3>
        <p className="soft">Μπορεί να είναι ο ίδιος, μπορεί και άγνωστοι: ένα δίκτυο κινητής το μοιράζονται πολλοί.</p>
        <ul>{p.known.near.map((o) => <li key={o.id} className={o.banned ? 'bad' : undefined}><Who id={o.id}>Παίκτης {o.id.slice(0, 8)}</Who>, {o.banned ? 'έχει αποκλειστεί' : when(o.last)}</li>)}</ul>
      </section>}
      <dl className="sheet">
        {p.first && <><dt>Πρώτη φορά</dt><dd>{when(p.first)}</dd></>}
        <dt>Βάρδιες</dt><dd>{n1(p.shifts)}{p.km >= 1 && `, ${n1(Math.round(p.km))} χλμ`}</dd>
        {p.cities.some((c) => c.city !== FIRST) && <><dt>{p.cities.length > 1 ? 'Πόλεις' : 'Πόλη'}</dt><dd>{p.cities.map((c) => `${SIGNS[c.city].is}${p.cities.length > 1 ? ` ${n1(c.shifts)}` : ''}`).join(', ')}</dd></>}
        {p.answers > 0 && <><dt>Κουβέντες</dt><dd>{many(p.answers, 'απάντηση', 'απαντήσεις')} σε πελάτες</dd></>}
        <dt>Κωδικός παίκτη</dt><dd>{p.id.slice(0, 8)}</dd>
        {p.known.addresses.length > 0 && <><dt>Διεύθυνση IP</dt><dd>{p.known.addresses.map((a) => a.ip).join(', ')}</dd></>}
      </dl>
      <p className="links">
        {p.lines > 0 && <Link href={`/admin/wireless/said?player=${p.id}#log`} onClick={small}>Όλα στον ασύρματο ({n1(p.lines)})</Link>}
        {p.rides > 0 && <Link href={`/admin/stories?player=${p.id}`} onClick={small}>Κουβέντες με πελάτες</Link>}
        {p.here && <Link href={`/admin/city/${p.here.city}#taxi-${p.taxi}`} onClick={small}>Στον χάρτη</Link>}
      </p>
      <Acts id={p.id} licence={p.here && p.taxi} quiet={p.quiet} banned={p.banned} done={again} />
    </>
  );
}
/** One of their passes: what it is, what it left, since when and until when, and how much of its time is still to come. */
function Owned({ c, now }: { c: Pass; now: number }) {
  const good = c.is === 'good' && c.until !== null, what = [c.kind === 'paid' ? cents(c.cents / 100) : KINDS[c.kind], c.fine ? NAME : c.kind === 'paid' && 'Απλό', SPANS[c.hours as keyof typeof SPANS] || `${c.hours} ώρες`].filter(Boolean).join(' · ');
  const is = c.is === 'gone' ? (c.kind === 'paid' ? 'τα χρήματα γύρισαν πίσω' : 'τον πήρατε πίσω') : c.is === 'new' ? 'δεν έχει χρησιμοποιηθεί' : good ? `ως ${when(c.until!)}` : `έληξε ${when(c.until!)}`;
  return (
    <li className={good ? undefined : 'off'}>
      <b>{what}</b>{Math.abs(c.profit) >= 0.005 && <i className={c.profit < 0 ? 'minus' : undefined}>{signed(c.profit)}</i>}
      <small>{c.kind !== 'paid' && c.name ? `${c.name}, ` : ''}{date(c.at)}, {is}{c.said > 0 && ` · ${many(c.said, 'απάντηση', 'απαντήσεις')}, κόστος ${cents(c.cost)}`}</small>
      {good && <><Gauge part={(c.until! - now) / (c.hours * 3600e3)} /><small>Μένουν {lasts(c.until! - now)}.</small></>}
    </li>
  );
}
