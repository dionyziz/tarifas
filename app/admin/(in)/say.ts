// How the pages of the panel say numbers, amounts and times.
export const n1 = (v: number) => v.toLocaleString('el', { maximumFractionDigits: 1 });
/** Whole euros without cents, as on the scale of a chart. */
export const euro = (v: number) => v.toLocaleString('el', { style: 'currency', currency: 'EUR', minimumFractionDigits: Number.isInteger(v) ? 0 : 2 });
/** The same in a column, where they stand under one another. */
export const cents = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toLocaleString('el', { style: 'currency', currency: 'EUR' });
export const dayName = (iso: string) => new Date(iso + 'T12:00Z').toLocaleDateString('el', { weekday: 'short', day: 'numeric', month: 'short' });
export const at = (t: number, how: Intl.DateTimeFormatOptions) => new Date(t).toLocaleString('el', { timeZone: 'Europe/Athens', ...how });
export const CLOCK = { hour: '2-digit', minute: '2-digit', hour12: false } as const, DAY = { weekday: 'short', day: 'numeric', month: 'numeric' } as const;
/** Of the pages that can go back further. */
export const pick = (asked: unknown, of: readonly number[], or: number) => (of.includes(+(asked as string)) ? +(asked as string) : or);
/** So many seconds, in the two largest of days, hours and minutes that it has. */
export function long(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60)), h = Math.floor(m / 60), d = Math.floor(h / 24), hours = (n: number) => (n === 1 ? '1 ώρα' : `${n} ώρες`);
  if (d) return `${d === 1 ? '1 μέρα' : `${d} μέρες`}${h % 24 ? ` και ${hours(h % 24)}` : ''}`;
  return h ? `${hours(h)}${m % 60 ? ` και ${m % 60}΄` : ''}` : m === 1 ? '1 λεπτό' : `${m} λεπτά`;
}
/** How long ago, from so many milliseconds. */
export const ago = (ms: number) => (ms < 60_000 ? 'λίγα δευτερόλεπτα' : long(ms / 1000));
