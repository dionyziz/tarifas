import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/admin';
import type { Level } from '@/lib/levels';
import { Head } from '../../head';
import { sums } from '../../kept';
import { n1, pick } from '../../say';
import { tabs } from '../tabs';

export const metadata: Metadata = { title: 'Συσκευές και εικόνα' };
const DAYS = [7, 14, 30, 90];
/** The levels of detail of src/level.js, and who gets them. */
const LEVEL: Record<Level, [string, string]> = {
  ultra: ['Πολύ υψηλή', 'δυνατές κάρτες γραφικών'], high: ['Υψηλή', 'Mac και ξεχωριστές κάρτες γραφικών'], medium: ['Μεσαία', 'καινούργια γραφικά Intel'], low: ['Χαμηλή', 'παλιά ή ενσωματωμένα γραφικά'],
  phone: ['Κινητού', 'κινητά και τάμπλετ'], light: ['Ελαφριά', 'αδύναμα κινητά, και όσα κόλλησαν πιο πάνω'], least: ['Ελάχιστη', 'όσα κόλλησαν και στην ελαφριά'], bare: ['Γυμνή', 'όσα κόλλησαν και στην ελάχιστη'],
};
const part = (v: number | null) => (v ? (v < 0.005 ? '<1%' : Math.round(v * 100) + '%') : '–');

/** On what they play and how it runs there: computers beside phones, and how much of the time was played on each level of detail. */
export default async function Page({ searchParams }: PageProps<'/admin/players/devices'>) {
  await requireAdmin();
  const days = pick((await searchParams).days, DAYS, 14), [s, more] = await Promise.all([sums(days), tabs()]), { levels, fell, hours } = s.quality, most = Math.max(...levels.map((l) => l.of[0] || 0), 0.01), all = s.machines.reduce((n, m) => n + m.shifts, 0);
  return (
    <>
      <Head title="Παίκτες" more={more}>
        <span className="sign all">Όλες οι πόλεις</span>
        <nav className="pick" aria-label="Διάστημα">{DAYS.map((d) => <Link key={d} href={`/admin/players/devices?days=${d}`} aria-current={d === days ? 'true' : undefined}>{d} μέρες</Link>)}</nav>
      </Head>
      <div className="board">
        <section className="c5">
          <header><h2>Συσκευές</h2><span className="soft">η μεσαία βάρδια σε καθεμία</span></header>
          <div className="wide"><table>
            <thead><tr><th /><th className="n">Βάρδιες</th><th className="n">Λεπτά</th><th className="n">Φόρτωση</th><th className="n">Καρέ το δευτ.</th></tr></thead>
            <tbody>{s.machines.map((m) => <tr key={String(m.touch)}><td>{m.touch ? 'Κινητό ή τάμπλετ' : 'Υπολογιστής'}{all > 0 && <><br /><span className="soft small">{part(m.shifts / all)} των βαρδιών</span></>}</td><td className="n">{n1(m.shifts)}</td><td className="n">{n1(m.minutes)}</td><td className="n">{m.load ? n1(m.load) + '″' : '–'}</td><td className="n">{m.ms ? Math.round(1000 / m.ms) : '–'}</td></tr>)}</tbody>
          </table></div>
          <p className="under">Φόρτωση: δευτερόλεπτα ώσπου να μπορεί να παίξει. Καρέ: πόσες εικόνες το δευτερόλεπτο ζωγραφίζει η συσκευή όσο οδηγεί.</p>
        </section>
        <section className="c7" id="quality">
          <header><h2>Ποιότητα εικόνας</h2><span className="soft">μέρος του χρόνου που παίχτηκε σε κάθε επίπεδο</span></header>
          <div className="wide"><table className="levels">
            <thead><tr><th /><th /><th className="n">Όλοι</th><th className="n">Υπολογιστές</th><th className="n">Κινητά</th></tr></thead>
            <tbody>{levels.map(({ level, of }) => <tr key={level}><td>{LEVEL[level][0]} <span className="soft small">{level}<br />{LEVEL[level][1]}</span></td><td>{!!of[0] && <i style={{ width: `${(of[0] / most) * 100}%` }} />}</td>{of.map((v, i) => <td key={i} className="n">{part(v)}</td>)}</tr>)}</tbody>
            <tfoot>
              <tr><td>Αφού κόλλησε και κατέβηκε επίπεδο στη μέση της βάρδιας</td><td />{fell.map((v, i) => <td key={i} className="n">{part(v)}</td>)}</tr>
              <tr><td>Ώρες παιχνιδιού</td><td />{hours.map((h, i) => <td key={i} className="n">{n1(h)}</td>)}</tr>
            </tfoot>
          </table></div>
        </section>
      </div>
    </>
  );
}
