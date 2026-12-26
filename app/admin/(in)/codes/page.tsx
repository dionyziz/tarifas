import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/admin';
import { KINDS, SPANS, everyCode, link, shown, type Code, type Kind } from '@/lib/codes';
import { LATELY, answer } from '@/lib/money';
import { sells, testing } from '@/lib/pay';
import { NAME } from '@/src/game/fine.js';
import { allowCode, dropCode } from '../../actions';
import { Head } from '../head';
import { Who } from '../player';
import { Sure } from '../stories/sure';
import { Copy, Give } from './forms';

export const metadata: Metadata = { title: 'Πάσα και κωδικοί' };

const MANY: Record<Kind, string> = { paid: 'Πληρωμένοι', friend: 'Φίλοι', press: 'Δημοσιογράφοι', gift: 'Δώρα', prize: 'Για τον πρώτο', test: 'Δοκιμές' };
const euro = (cents: number) => (cents / 100).toLocaleString('el', { style: 'currency', currency: 'EUR' });
const time = (d: Date) => d.toLocaleString('el', { timeZone: 'Europe/Athens', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const span = (hours: number) => SPANS[hours as keyof typeof SPANS] || `${hours} ώρες`;
/** Euros that came or went, with their sign. whole: without cents, where there is little room. */
const signed = (v: number, whole = false) => v.toLocaleString('el', { style: 'currency', currency: 'EUR', signDisplay: 'exceptZero', maximumFractionDigits: whole ? 0 : 2 });
const NEAR = 0.005; // euros: less than that is nothing

function state(c: Code) {
  if (c.is === 'gone') return c.kind === 'paid' ? 'Τα χρήματα γύρισαν πίσω' : 'Τον πήρατε πίσω';
  if (c.is === 'new') return `Δεν έχει χρησιμοποιηθεί. Ισχύει ${span(c.hours)} από την πρώτη φορά`;
  return c.is === 'good' ? `Ισχύει ως ${time(c.until!)}` : `Έληξε ${time(c.until!)}`;
}

function Row({ c }: { c: Code }) {
  const free = c.kind !== 'paid', name = c.name || (free ? '' : euro(c.cents));
  return (
    <tr className={c.is === 'gone' || c.is === 'over' ? 'off' : undefined}>
      <td><b className="key">{c.code ? shown(c.code) : 'Χωρίς κωδικό'}</b></td>
      <td><span className={`kind ${c.kind}`}>{KINDS[c.kind] || c.kind}</span>{c.fine && <span className="kind fine">{NAME}</span>}</td>
      <td>{name}<span className="soft small">{time(c.at)}</span>{c.player && <span className="small"><Who id={c.player}>Ο παίκτης</Who></span>}</td>
      <td>{state(c)}</td>
      <td className="n">{c.said}</td>
      <td className="n">{c.cost < NEAR ? '–' : (c.cost).toLocaleString('el', { style: 'currency', currency: 'EUR' })}</td>
      <td className={c.profit <= -NEAR ? 'n bad' : 'n'}>{Math.abs(c.profit) < NEAR ? '–' : <b>{signed(c.profit)}</b>}</td>
      <td><div className="act">
        {c.code && (c.is === 'new' || c.is === 'good') && <><Copy text={shown(c.code)}>Αντιγραφή</Copy><Copy text={link(c.code)}>Σύνδεσμος</Copy></>}
        {free && c.is !== 'over' && <form action={allowCode}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value={c.is === 'gone' ? 'on' : 'off'} /><button className={c.is === 'gone' ? 'plain' : 'plain danger'}>{c.is === 'gone' ? 'Να ισχύει ξανά' : 'Πάρτε τον πίσω'}</button></form>}
        {free && c.is !== 'new' && (!c.until || +c.until < Date.now()) && <form action={dropCode}><input type="hidden" name="id" value={c.id} /><Sure ask={`Να σβηστεί οριστικά ο κωδικός για «${name}»;`}>Σβήστε τον</Sure></form>}
      </div></td>
    </tr>
  );
}

export default async function Page({ searchParams }: PageProps<'/admin/codes'>) {
  await requireAdmin();
  const [all, each, { kind }] = await Promise.all([everyCode(), answer(), searchParams]), kinds = Object.keys(KINDS) as Kind[];
  const only = kinds.find((k) => k === kind), list = only ? all.filter((c) => c.kind === only) : all;
  return (
    <>
      <Head title="Χρήματα" />
      <p className="soft" style={{ maxWidth: '86ch' }}>Όποιος γράψει έναν κωδικό μπαίνει αμέσως στην πόλη, χωρίς ουρά, και μιλάει με τους πελάτες και όταν οι υπόλοιποι δεν μπορούν. Κάθε κωδικός παίζει σε έναν browser τη φορά. Ο κωδικός για {NAME} δουλεύει και όσο δεν πουλιέται.</p>
      <Give />
      <section>
        <h2>Πάσα και κωδικοί</h2>
        <p className="soft small" style={{ maxWidth: '64ch', margin: '4px 0 14px' }}>{sells() ? `Όσοι πληρώνουν στη Stripe παίρνουν τον δικό τους μόνοι τους${testing() ? '. Τώρα με δοκιμαστικό κλειδί, χωρίς αληθινά χρήματα' : ''}.` : 'Οι πληρωμές είναι κλειστές, επειδή λείπουν τα κλειδιά της Stripe. Οι δωρεάν κωδικοί δουλεύουν κανονικά.'}</p>
        {only === 'paid' && <p className="soft small" style={{ marginBottom: 10 }}>Για επιστροφή χρημάτων πηγαίνετε στη σελίδα της Stripe. Όταν επιστρέψετε όλο το ποσό, παύει να ισχύει και ο κωδικός.</p>}
        <nav className="sift">{[undefined, ...kinds].map((k) => {
          const those = k ? all.filter((c) => c.kind === k) : all, n = those.length, profit = those.reduce((sum, c) => sum + c.profit, 0);
          return (!k || n > 0) && <Link key={k || 'all'} href={k ? `/admin/codes?kind=${k}` : '/admin/codes'} aria-current={k === only ? 'page' : undefined}>{k ? MANY[k] : 'Όλοι'} <span>{n}</span>{Math.abs(profit) >= 0.5 && <i className={profit < 0 ? 'down' : 'up'} title="Κέρδος κατά προσέγγιση">{signed(profit, true)}</i>}</Link>;
        })}</nav>
        <p className="soft small" style={{ maxWidth: '86ch', marginBottom: 12 }}>{each
          ? `Κόστος και κέρδος είναι εκτίμηση. Κάθε απάντηση πελάτη μετράει ${each.toLocaleString('el', { style: 'currency', currency: 'EUR', minimumFractionDigits: 4 })}: τόσο κόστισε κατά μέσο όρο τις τελευταίες ${LATELY} μέρες στο Claude και στην ElevenLabs. Κέρδος είναι ό,τι μένει από την τιμή μετά τον ΦΠΑ και τη Stripe, χωρίς αυτό το κόστος. Ένας δωρεάν κωδικός έχει μόνο κόστος. Ο διακομιστής δεν μετράει εδώ.`
          : `Κανείς δεν πήρε απάντηση τις τελευταίες ${LATELY} μέρες, οπότε δεν ξέρουμε πόσο κοστίζει μία. Το κέρδος είναι ό,τι μένει από την τιμή μετά τον ΦΠΑ και τη Stripe.`}</p>
        {list.length > 0 ? (
          <div className="wide"><table className="codes">
            <thead><tr><th>Κωδικός</th><th>Είδος</th><th>Για ποιον</th><th>Κατάσταση</th><th className="n">Απαντήσεις</th><th className="n">Κόστος</th><th className="n">Κέρδος</th><th /></tr></thead>
            <tbody>{list.map((c) => <Row key={c.id} c={c} />)}</tbody>
          </table></div>
        ) : <p className="soft">Δεν υπάρχει κανένας ακόμη.</p>}
      </section>
    </>
  );
}
