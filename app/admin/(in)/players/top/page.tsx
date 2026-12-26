import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/admin';
import { KINDS } from '@/lib/codes';
import { ORDERS, top, type Order } from '@/lib/player';
import { Head } from '../../head';
import { Find, Who } from '../../player';
import { CLOCK, at, cents, n1 } from '../../say';
import { tabs } from '../tabs';

export const metadata: Metadata = { title: 'Οι πρώτοι' };
const MOST = 20, BY: Record<Order, [name: string, most: string]> = { hours: ['Ώρες', 'τις περισσότερες ώρες στο τιμόνι'], rides: ['Κούρσες', 'τις περισσότερες κούρσες'], days: ['Μέρες', 'τις περισσότερες μέρες'] };

/** The twenty players with the most hours, rides or days, in all cities together and since the first day: on how many different days each drove, how many rides they brought to their end, how long they were at the wheel and whether they paid. A line opens the player's card. */
export default async function Page({ searchParams }: PageProps<'/admin/players/top'>) {
  await requireAdmin();
  const asked = (await searchParams).by, by = ORDERS.find((o) => o === asked) || 'hours', [list, more] = await Promise.all([top(by, MOST), tabs()]);
  const lit = (o: Order) => (o === by ? 'n lit' : 'n');
  return (
    <>
      <Head title="Παίκτες" more={more}>
        <Find />
        <nav className="pick" aria-label="Σειρά">{ORDERS.map((o) => <Link key={o} href={`/admin/players/top?by=${o}`} aria-current={o === by ? 'true' : undefined}>{BY[o][0]}</Link>)}</nav>
      </Head>
      <div className="board">
        <section>
          <header><h2>Οι {MOST} με {BY[by][1]}</h2><span className="soft">όλες οι πόλεις μαζί, από την πρώτη μέρα</span></header>
          {list.length ? (
            <div className="wide"><table className="ranks">
              <thead><tr><th className="n">#</th><th>Παίκτης</th><th className={lit('days')}>Μέρες</th><th className={lit('rides')}>Κούρσες</th><th className={lit('hours')}>Ώρες</th><th>Πλήρωσε</th><th>Τελευταία φορά</th></tr></thead>
              <tbody>
                {list.map((p, i) => (
                  <tr key={p.id}>
                    <td className="n soft">{i + 1}</td>
                    <td><Who id={p.id}>{p.id.slice(0, 8)}</Who></td>
                    <td className={lit('days')}>{n1(p.days)}</td>
                    <td className={lit('rides')}>{n1(p.rides)}</td>
                    <td className={lit('hours')}>{n1(p.seconds / 3600)}</td>
                    <td>{p.bought > 0 && <b>{cents(p.bought / 100)}</b>}{p.free.map((k) => <span key={k} className="kind">{KINDS[k] || k}</span>)}{!p.bought && !p.free.length && <span className="soft">Όχι</span>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{at(p.last, { day: 'numeric', month: 'short', ...CLOCK })}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          ) : <p className="soft">Κανείς δεν έχει οδηγήσει ακόμη.</p>}
          <p className="under">Μέρες: διαφορετικές μέρες με βάρδια. Κούρσες: όσες έφτασαν στο τέλος. Πλήρωσε: τα πάσα που αγόρασε, χωρίς όσα γύρισαν πίσω· δίπλα, οι δωρεάν κωδικοί που είχε. Παίκτης είναι ένα πρόγραμμα περιήγησης: όποιος σβήσει τα cookies μετράει ως καινούργιος.</p>
        </section>
      </div>
    </>
  );
}
