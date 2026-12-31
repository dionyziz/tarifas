// The cabs of the rank at /app, in the order in which they leave it.
import type { Release } from '@/lib/releases';
import { MAIL } from '@/lib/site';
import { secure } from '@/src/apps.js';

export type Stand = { id: string; name: string; says: string; file?: string; version?: string; needs?: string; unchecked?: boolean };

/** out: the newest version of each app (lib/releases.ts). One that has none waits, and so does one whose address is no https: that is no button to download. */
export const rank = (out: Partial<Record<string, Pick<Release, 'version' | 'url'> & { unchecked?: boolean }>> = {}): Stand[] => ([
  { id: 'mac', name: 'Mac', says: 'Πρώτο στη σειρά', needs: 'Για Mac με M1 ή νεότερο και macOS 14 ή νεότερο. Κατεβαίνει 1,1\u00a0GB.' },
  { id: 'windows', name: 'Windows', says: 'Στο συνεργείο' },
  { id: 'linux', name: 'Linux', says: 'Στο πλυντήριο' },
  { id: 'android', name: 'Android', says: 'Κολλημένο στην Κηφισίας' },
  { id: 'ios', name: 'iPhone', says: 'Περιμένει στο ΚΤΕΟ' },
] satisfies Stand[]).map((s) => { const of = out[s.id]; return of && secure(of.url) ? { ...s, file: of.url, version: of.version, unchecked: !!of.unchecked } : s; });

/** Which of them somebody looks at the page with, as far as the browser says: an iPad calls itself a Mac. */
export function system(agent: string | null) {
  const [is] = ([['ios', /iPhone|iPad|iPod/], ['android', /Android/], ['windows', /Windows/], ['mac', /Macintosh/], ['linux', /Linux/]] as const).find(([, says]) => says.test(agent || '')) || [null]; // Android says Linux too
  return is;
}
const mail = (subject: string, ...lines: string[]) => `mailto:${MAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\r\n'))}`;
export const FAULTS = mail('Βλάβη στην εφαρμογή', 'Τι έκανα:', 'Τι έγινε:', '', 'Υπολογιστής ή κινητό:');
export const CALL = mail('Θέλω την εφαρμογή για Mac', 'Πείτε μου όταν βγει.', '', 'Mac:', 'Κούρσες που έχω κάνει:');
