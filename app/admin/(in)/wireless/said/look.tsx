'use client';
// How to find something in all that was said: by a word, by kind, and by when it was.
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { CLOCK, at as say, n1 } from '../../say';
import { to } from '../to';

type Asked = Record<string, string | number>;
const REST = 350; // milliseconds without another letter, and it looks for what is there

/** look: what somebody looks for already. kinds: which lines one can ask for, by what they are called. */
export function Look({ look, kinds }: { look: Asked; kinds: [key: string, name: string][] }) {
  const router = useRouter(), q = String(look.q || ''), [text, write] = useState(q), asked = useRef(q), [busy, go] = useTransition(), later = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { if (q !== asked.current) (asked.current = q), write(q); }, [q]); // from elsewhere, like the way back
  useEffect(() => () => clearTimeout(later.current), []);
  const find = (o: Asked) => (clearTimeout(later.current), go(() => router.replace(to({ ...look, q: asked.current, ...o }), { scroll: false }))), seek = (words: string) => { if (words.trim() !== asked.current) find({ q: (asked.current = words.trim()), at: 0 }); };
  return (
    <form className="look" role="search" data-busy={busy ? '' : undefined} onSubmit={(e) => (e.preventDefault(), seek(text))}>
      <input type="search" value={text} maxLength={80} placeholder="Βρείτε μια λέξη" aria-label="Βρείτε μια λέξη" enterKeyHint="search" onChange={(e) => { const words = e.target.value; write(words), clearTimeout(later.current), (later.current = setTimeout(() => seek(words), REST)); }} />
      <select value={String(look.only || '')} aria-label="Ποιες γραμμές" onChange={(e) => find({ only: e.target.value })}><option value="">Όλες οι γραμμές</option>{kinds.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>
    </form>
  );
}

/** The hours that are kept, as high as so much was said: a press goes there. since: when the first piece of it began, each is so many milliseconds long. look: what is shown now, and so what these are counts of. */
export function Tape({ since, each, lines, look }: { since: number; each: number; lines: number[]; look: Asked }) {
  const router = useRouter(), [over, point] = useState<number | null>(null), [busy, go] = useTransition(), n = lines.length, top = Math.max(...lines, 1), then = +look.at ? Math.floor((+look.at - since) / each) : -1;
  const spot = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))); };
  const open = (i: number) => go(() => router.push(to({ ...look, at: i === n - 1 ? 0 : since + i * each }), { scroll: false })), from = (i: number) => since + i * each, hour = (i: number) => say(from(i), CLOCK);
  const says = (i: number) => (i === n - 1 ? 'Τώρα' : `${say(from(i), { weekday: 'long', ...CLOCK })} · ${lines[i] === 1 ? '1 γραμμή' : `${n1(lines[i])} γραμμές`}`), shape = (list: [number, number][]) => list.map(([v, i]) => (v ? `M${i + 0.12} 40v-${(2 + (v / top) * 38).toFixed(1)}h.76V40z` : '')).join('');
  const at = over ?? (then >= 0 ? then : n - 1), ends = lines.flatMap((_, i) => (/^(00|06|12|18):00$/.test(hour(i)) ? [i] : []));
  return (
    <div
      className="tape" role="slider" tabIndex={0} aria-label="Πηγαίνετε σε μια ώρα" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={at} aria-valuetext={says(at)} data-busy={busy ? '' : undefined}
      onPointerMove={(e) => point(spot(e))} onPointerDown={(e) => point(spot(e))} onPointerLeave={() => point(null)} onPointerCancel={() => point(null)} onClick={(e) => open(spot(e as unknown as React.PointerEvent))} onBlur={() => point(null)}
      onKeyDown={(e) => { const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -4, PageUp: 4 }[e.key]; if (step) e.preventDefault(), point(Math.max(0, Math.min(n - 1, at + step))); else if (e.key === 'Enter') open(at); }}
    >
      <svg viewBox={`0 0 ${n} 40`} preserveAspectRatio="none" aria-hidden="true"><path d={shape(lines.map((v, i) => [v, i]))} />{over !== null && <path className="over" d={shape([[Math.max(lines[over], 0.01), over]])} />}</svg>
      {then >= 0 && <i className="then" style={{ left: `${((then + 0.5) / n) * 100}%` }} />}
      {over !== null && <b style={{ '--at': (over + 0.5) / n } as React.CSSProperties}>{says(over)}</b>}
      <div aria-hidden="true">{ends.map((i) => <span key={i} data-day={hour(i) === '00:00' ? '' : undefined} style={{ left: `${(i / n) * 100}%` }}>{hour(i) === '00:00' ? say(from(i), { weekday: 'long' }) : hour(i)}</span>)}</div>
    </div>
  );
}
