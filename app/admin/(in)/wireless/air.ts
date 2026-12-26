'use client';
// Who speaks on the wireless of a city at this moment, and how loud, for a page that shows it. It plays nothing: that is the bar's (../listen.tsx), which can be on another city.
import type { Line } from '@/src/game/line.js';
import { BASE } from '@/src/game/wire.js';

/** One press of the key. voice: how loud each tenth of a second was, 0 to 1. secs: how long it was, once they have let go. said: when their words were ready to be read, by the server's clock. */
export type Turn = { key: number; city: string; who: number | typeof BASE; from: number; voice: number[]; secs?: number; said?: number };
type Word = { t: string; licence?: number | typeof BASE | null; radio?: number; now?: number };
const LOST = 40_000; // milliseconds after which nobody waits for the words any more. A strike takes the longest, and is there within half of that
const LOUD = 0.22; // about the loudest that a tenth of a second of somebody becomes: every microphone is brought to the same (Coder in src/game/adpcm.js)
let turns = 0;

export class Air {
  up = false;
  turns: Turn[] = []; // the last one speaks, if it has no secs yet. Of the others the words are not there yet
  private line: Promise<Line>;
  private stay = false;
  /** changed: is called each time anything here has. */
  constructor(readonly city: string, private changed: () => void) {
    this.line = Promise.all([import('@/src/game/line.js'), import('@/src/game/adpcm.js')]).then(([{ Line }, { decode }]) => // not above: it wants the address of the page, and the server has none
      new Line((m: Word) => this.hear(m), (b: ArrayBuffer) => this.loud(decode(b.slice(1))), 'watch', city));
  }
  /** The line itself is never thrown away: it looks after itself for as long as the page is there, so there is one for each city (airOf). */
  turn(on: boolean) {
    this.stay = on;
    void this.line.then((l) => {
      if (this.stay) return l.join();
      l.stop(), (this.up = false), (this.turns = []);
    }).catch((e) => console.error(e));
  }
  get speaks() {
    const last = this.turns.at(-1);
    return last?.secs === undefined ? last : undefined;
  }
  private hear(m: Word) {
    if (['up', 'down', 'out'].includes(m.t)) (this.up = m.t === 'up'), (this.turns = []); // another city server does not know what this one was about to say
    else if (m.t === 'air') this.over(), m.licence && this.turns.push({ key: ++turns, city: this.city, who: m.licence, from: performance.now(), voice: [] });
    else if (m.t === 'said') {
      const t = this.turns.find((t) => t.who === m.licence && t.secs !== undefined && !t.said);
      if (t) t.said = m.now;
    } else if (m.t === 'set' && !m.radio) this.turn(false); // switched off
    else return;
    this.changed();
  }
  private loud(sound: Float32Array) {
    const t = this.speaks;
    if (!t) return;
    t.voice.push(Math.min(1, Math.sqrt(sound.reduce((sum, v) => sum + v * v, 0) / (sound.length || 1)) / LOUD));
    this.changed();
  }
  /** Whoever spoke has let go. Without a sound, or from the base, nobody writes it down. */
  private over() {
    const t = this.speaks;
    if (!t) return;
    t.secs = (performance.now() - t.from) / 1000;
    const drop = () => (this.turns = this.turns.filter((o) => o !== t));
    if (!t.voice.length || t.who === BASE) drop();
    else setTimeout(() => (drop(), this.changed()), LOST);
  }
}

const airs = new Map<string, Air>(), eyes = new Set<() => void>();
export const airOf = (city: string) => airs.get(city) ?? airs.set(city, new Air(city, () => eyes.forEach((f) => f()))).get(city)!;
/** Watches some cities until what it gives back is called. One page at a time does. */
export function watch(cities: string[], changed: () => void) {
  eyes.add(changed), cities.forEach((c) => airOf(c).turn(true));
  return () => (eyes.delete(changed), cities.forEach((c) => airOf(c).turn(false)));
}
