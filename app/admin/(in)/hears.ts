// Which city's wireless the bar at the foot plays (listen.tsx), for buttons elsewhere on the page that switch it on or off.
import { useSyncExternalStore } from 'react';

const ASK = 'hear';
let now = ''; // the city, or nothing while it is off
const all = new Set<() => void>(), join = (f: () => void) => (all.add(f), () => void all.delete(f));
export const plays = (city: string) => { if (city !== now) (now = city), all.forEach((f) => f()); };
export const useHears = () => useSyncExternalStore(join, () => now, () => '');
/** Plays that city, or with nothing no city. */
export const hear = (city: string) => void dispatchEvent(new CustomEvent(ASK, { detail: city }));
export function onAsked(f: (city: string) => void) {
  const asked = (e: Event) => f((e as CustomEvent<string>).detail);
  addEventListener(ASK, asked);
  return () => removeEventListener(ASK, asked);
}
