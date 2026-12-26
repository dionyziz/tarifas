// Room in another city, for whoever waits in the queue of this one (the owner's word of 26 Dec 2026: «offer subtly in the queue»). One quiet line under what a pass costs (ui/door.js),
// and one press. The city server keeps the place in this queue meanwhile, as for a phone that sleeps, so nobody loses anything if the last seat there is gone by the time they arrive.
import { CITY } from '#here';
import { isCity } from '../cities/signs.js';

const EVERY = 10_000; // milliseconds between two looks
const ENOUGH = 3; // free seats. With fewer the last one may be taken while the other city loads
const KEPT = 600_000; // how long a place in the queue is kept (T.nap in server/city.ts)
const STORE = 'tarifas-place'; // in which city they had one, and when they left it

/** Where to go: { id, free }, the city with the most room, or null. free: how many could drive there at once, by city (app/live/free). */
export function roomiest(free, here = CITY.id) {
  const [best] = Object.entries(free || {}).filter(([id, n]) => id !== here && isCity(id) && n >= ENOUGH).sort((a, b) => b[1] - a[1]);
  return best ? { id: best[0], free: best[1] } : null;
}
/** The place that somebody still has in another queue: { id, kept }, or null. */
export function place(now = Date.now(), here = CITY.id) {
  try {
    const { id, at } = JSON.parse(sessionStorage.getItem(STORE)) || {};
    return isCity(id) && id !== here && now - at < KEPT ? { id, kept: true } : null;
  } catch {
    return null;
  }
}
/** Off to another city with a place in this queue, or with null: they drive, and need none any more. */
export function hold(id) {
  try {
    if (id) sessionStorage.setItem(STORE, JSON.stringify({ id, at: Date.now() }));
    else sessionStorage.removeItem(STORE);
  } catch {}
}

export class Towns {
  /** waiting(): whether they stand in the queue right now. on(to): there is another city to speak of than a moment ago, or none any more. */
  constructor(waiting, on) {
    Object.assign(this, { waiting, on });
    this.to = null;
  }
  /** For as long as they wait. A tab that nobody looks at does not ask. */
  async watch() {
    if (this.watching) return;
    this.watching = true;
    while (this.waiting()) {
      if (!document.hidden) this.say(place() || roomiest(await fetch('/live/free').then((r) => (r.ok ? r.json() : null)).catch(() => null)));
      await new Promise((ok) => setTimeout(ok, EVERY));
    }
    this.watching = false;
    this.say(null);
  }
  say(to) {
    const same = to?.id === this.to?.id && to?.kept === this.to?.kept;
    this.to = to;
    if (!same) this.on(to);
  }
}
