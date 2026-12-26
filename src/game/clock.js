// The city's clock. The hour and the weather are worked out from it alone, so every page has the same ones without being told.
const HOUR = 50_000; // milliseconds: an hour of the day passes in fifty seconds. The sun is up for ten minutes and down for ten
const FIRST = 17; // the hour in the city when any real hour begins: at seven, when people come, it is a late afternoon

export const hourAt = (ms) => (ms / HOUR + FIRST) % 24;
/** The days of the city, twenty minutes each, counted from midnight to midnight, and the moment of an hour on one of them. */
export const dayAt = (ms) => Math.floor((ms / HOUR + FIRST) / 24);
export const momentOf = (day, hour) => (day * 24 + hour - FIRST) * HOUR;

const ROUND = 1020, WAVE = 437; // seconds: 17 and 7.3 minutes

/** Clouds and rain. Two slow waves that never meet the same way twice. Once in every round of the slower one the clouds are thick enough for a shower of up to three minutes. Only every other time it comes, the rest just drift by: it rains a fourteenth of the time. */
export function skyAt(ms) {
  const s = ms / 1000, t = s * 2 * Math.PI, w = Math.sin(t / ROUND) + 0.7 * Math.sin(t / WAVE + 1);
  return w > 1.05 && Math.floor(s / ROUND) % 2 ? { cover: 1, rain: Math.min(1, 0.35 + (w - 1.05)) } : { cover: Math.min(0.7, Math.max(0.05, 0.32 + w * 0.42)), rain: 0 };
}

/** How thick the air is, 1 as over Athens. Where a city has `airs` (LOOK.airs) it is another one every day: whether one sees the mountains is then the first thing to look for in the morning. */
export function airAt(ms, airs) {
  if (!airs) return 1;
  const h = hourAt(ms), day = dayAt(ms) - (h < 4 ? 1 : 0), of = (d) => airs[(Math.imul(d ^ 0x5bd1, 0x9e3779b1) >>> 7) % airs.length], t = h - 4;
  return t >= 0 && t < 1 ? of(day - 1) + (of(day) - of(day - 1)) * t : of(day); // the change takes the hour before the first light
}

const TURN = 0.05; // how much faster or slower it may run while it is being set
const FAR = 2000; // off by more than this it jumps

export class Clock {
  constructor(local = () => performance.now(), first = Date.now()) {
    this.local = local;
    this.off = this.best = first - local(); // until the city says better, this computer's own
    this.told = false;
    this.moved = 0; // hours, for tests only
    this.frame = this.now; // the moment that is being drawn
  }
  /** Milliseconds, the same everywhere. Never runs backwards, unless it was far off. */
  get now() {
    return this.local() + this.off;
  }
  /** The city has said what time it is. What came quickest is nearest to the truth; its advantage wears off, because no two clocks run alike. */
  heard(now) {
    const off = now - this.local();
    if (!this.told) (this.told = true), (this.best = off);
    this.best = Math.max(off, this.best - 0.02);
  }
  /** Once for each picture. at: its moment, by the browser. True if the clock had to jump. */
  tick(dt, at) {
    const d = this.best - this.off, most = dt * 1000 * TURN, jump = Math.abs(d) > FAR;
    this.off += jump ? d : Math.max(-most, Math.min(most, d));
    this.frame = at + this.off;
    return jump;
  }
  get hour() {
    return (hourAt(this.frame) + this.moved + 24) % 24;
  }
  /** The moment that is being drawn, with the hours that a test has moved it by. */
  get moment() {
    return this.frame + this.moved * HOUR;
  }
  set hour(h) {
    this.moved = h - hourAt(this.frame);
  }
}
