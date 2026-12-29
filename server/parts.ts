// What the main thread of the city spends its time on, for lib/box.ts, which notes the longest standstill of every minute: Node's memory and the processors alone did not explain those of 300 to 800 ms (29 Dec 2026).
// And where the time of a step goes, for whoever tries a full city at home: CITY_TELLS=10 npm run city says it every ten seconds, with CITY_LICENCES=200 and `npm run robots` beside it.
import { performance, PerformanceObserver } from 'node:perf_hooks';

let parts: Record<string, number> = {}; // since `lately` was last asked
/** That has taken all the time since `from`. */
export const spent = (what: string, from: number) => {
  const ms = performance.now() - from;
  (parts[what] = (parts[what] || 0) + ms), took(what, ms);
};
/** The same for all that f does. */
export const timed = <A extends unknown[]>(what: string, f: (...a: A) => void) => (...a: A) => {
  const from = performance.now();
  try { f(...a); } finally { spent(what, from); }
};
/** What it did, or waited for (threads), since this was last asked, in milliseconds. */
export const lately = () => {
  const was = parts;
  parts = {};
  return Object.fromEntries(Object.entries(was).filter(([, ms]) => ms >= 20).map(([k, ms]) => [k, Math.round(ms)]));
};

const EVERY = +(process.env.CITY_TELLS || 0);
let all: Record<string, { ms: number; most: number }> = {}, sent: Record<string, number> = {}, gaps: number[] = [], last = 0;
/** Only for the trial: so many milliseconds went into that, on whatever thread. */
export const took = (what: string, ms: number) => {
  if (!EVERY) return;
  const p = (all[what] ??= { ms: 0, most: 0 });
  (p.ms += ms), (p.most = Math.max(p.most, ms));
};
/** So many bytes went out. */
export const out = (what: string, bytes: number) => void (EVERY && (sent[what] = (sent[what] || 0) + bytes));
/** A step has begun. */
export const began = () => {
  const now = performance.now();
  if (EVERY && last && now - last < 1000) gaps.push(now - last);
  last = now;
};
/** says: whatever else there is to say about those seconds. driving: how many, for the bytes of each. */
export function tells(says: () => { driving: number }) {
  if (!EVERY) return;
  let clearing: number[] = [], loop = performance.eventLoopUtilization();
  new PerformanceObserver((l) => void clearing.push(...l.getEntries().map((e) => e.duration))).observe({ entryTypes: ['gc'] });
  setInterval(() => {
    const now = says(), used = performance.eventLoopUtilization(), g = gaps.sort((a, b) => a - b), n = Math.max(1, g.length), r = (x: number, by = 10) => Math.round(x * by) / by, at = (q: number) => r(g[Math.min(g.length - 1, Math.floor(g.length * q))] ?? 0);
    console.log('TELLS ' + JSON.stringify({
      ...now, steps: r(g.length / EVERY), pace: { mean: r(g.reduce((a, b) => a + b, 0) / n), half: at(0.5), p99: at(0.99), most: at(1) },
      parts: Object.fromEntries(Object.entries(all).map(([k, p]) => [k, [r(p.ms / n, 100), r(p.most)]])), // for a step on average, and the longest at once
      kb: Object.fromEntries(Object.entries(sent).map(([k, b]) => [k, r(b / 1024 / EVERY / Math.max(1, now.driving))])), // a second to each driver
      main: r(performance.eventLoopUtilization(used, loop).utilization, 100), clearing: { ms: r(clearing.reduce((a, b) => a + b, 0) / EVERY), most: r(Math.max(0, ...clearing)) }, rss: Math.round(process.memoryUsage.rss() / 2 ** 20),
    }));
    (all = {}), (sent = {}), (gaps = []), (clearing = []), (loop = used);
  }, EVERY * 1000);
}
