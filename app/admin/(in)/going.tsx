'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

const LONGEST = 15_000; // milliseconds

/** The line at the top that says a press has arrived, also where only the days or the filter change and the page stays as it is until the new one is there. */
export function Going() {
  const here = `${usePathname()}?${useSearchParams()}`, [to, go] = useState('');
  useEffect(() => go(''), [here]);
  useEffect(() => {
    const press = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a');
      if (!a?.href || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const u = new URL(a.href);
      if (u.origin === location.origin && u.pathname.startsWith('/admin') && u.pathname + u.search !== location.pathname + location.search) go(a.href);
    };
    const send = ({ target: f }: SubmitEvent) => (f as HTMLFormElement).method === 'get' && (f as HTMLFormElement).hasAttribute('action') && go('form'); // a form without an address, such as the box that finds a player, deals with the press itself and goes nowhere
    document.addEventListener('click', press, true), document.addEventListener('submit', send, true);
    return () => (document.removeEventListener('click', press, true), document.removeEventListener('submit', send, true));
  }, []);
  useEffect(() => {
    if (!to) return;
    const t = setTimeout(() => go(''), LONGEST); // the same search once more changes no address
    return () => clearTimeout(t);
  }, [to]);
  return <div className="going" data-on={to ? '' : undefined} aria-hidden="true" />;
}
