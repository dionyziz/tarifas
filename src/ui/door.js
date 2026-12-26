// The black screen between the menu and the street: who else is out there, the place in the queue, and why somebody was put out.
import { called } from '../game/driver.js';
import { CITY } from '#here';
import { FIRST, SIGNS } from '../cities/signs.js';
import { esc } from './bits.js';
import { put } from './cabs.js';
import { codeForm } from './code.js';
import { lasts } from '../game/lasts.js';
import { pageOf } from '../game/updates.js';
import { TICKET, finer } from './finer.js';
import { euros, till } from './pay.js';

const OUT = {
  idle: ['Η άδειά σας πέρασε στον επόμενο.', 'Λείπατε, και περίμενε κόσμος.'],
  late: ['Η σειρά σας πέρασε.', 'Η άδεια σάς περίμενε, αλλά δεν την πήρατε.'],
  elsewhere: ['Συνεχίζετε σε άλλη καρτέλα.', 'Κάθε παίκτης έχει μία άδεια, και την πήρατε εκεί.'],
  admin: ['Σας πήραν την άδεια.', 'Το αποφάσισε ο διαχειριστής του παιχνιδιού.'],
  refund: ['Τα χρήματά σας επιστράφηκαν.', 'Το πάσο σας σταμάτησε. Μπορείτε να ξαναμπείτε από την ουρά.'],
  code: ['Ο κωδικός σας δεν ισχύει πια.', 'Τον πήρε πίσω όποιος σας τον έδωσε. Μπορείτε να ξαναμπείτε από την ουρά.'],
  banned: ['Σας έχουμε αποκλείσει από την πόλη.', 'Αν πιστεύετε ότι έγινε λάθος, γράψτε μας στο <a href="mailto:hello@tarifas.cab">hello@tarifas.cab</a>.'],
  near: ['Δεν μπαίνουν καινούργιοι παίκτες από το δίκτυό σας.', 'Από εκεί έπαιζε κάποιος που έχουμε αποκλείσει. Αν δεν είστε εσείς, γράψτε μας στο <a href="mailto:hello@tarifas.cab">hello@tarifas.cab</a> και θα σας βάλουμε.'],
  crowd: ['Μπήκαν πάρα πολλοί από το δίκτυό σας.', 'Δεν δεχόμαστε άλλους καινούργιους παίκτες από εκεί για σήμερα. Δοκιμάστε από άλλο δίκτυο, ή αύριο.'],
  lost: ['Χάθηκε η σύνδεση.', 'Λείψατε πάνω από ένα λεπτό και η άδειά σας δόθηκε αλλού.'],
};

/** eta: minutes, [from, to]. */
const span = ([from, to]) => (from ? `σε ${from} με ${to} λεπτά` : `σε λιγότερο από ${to} λεπτά`);

export class Door {
  constructor(root) {
    this.e = document.createElement('div');
    this.e.className = 'door';
    this.e.setAttribute('role', 'dialog');
    this.e.innerHTML = '<div><p class="sign"></p><h2 role="status"></h2><div class="says"></div><div class="ear"></div><button class="go"></button><div class="now" hidden></div>' + TICKET + '<button class="also"><span><b></b><small></small></span></button><button class="town" hidden></button><button class="back"></button><div class="athens"></div></div>';
    root.append(this.e);
    const at = (s) => this.e.querySelector(s);
    Object.assign(this, { sign: at('.sign'), head: at('h2'), text: at('.says'), ear: at('.ear'), map: at('.athens'), go: at('.go'), now: at('.now'), also: at('.also'), other: at('.also b'), live: at('.also small'), back: at('.back'), towns: at('.town') });
    this.go.onclick = () => this.onGo?.(false);
    this.also.onclick = () => this.onGo?.(true);
    at('.fine').onclick = () => this.onBuy?.({ fine: true, cents: this.fine?.cents });
    this.towns.onclick = () => this.onTown?.();
    this.back.onclick = () => this.onBack?.(this.to);
    this.back.before((this.code = codeForm((text) => this.onCode?.(text))));
    this.open = false;
  }
  /** look: which of the parts are there. to: another city, to which the last button leads. */
  show(look, { sign = '', head, says = [], go = '', also = '', back = '', to = '' }) {
    if (!this.open) this.title = document.title;
    this.open = true;
    this.e.dataset.look = look;
    this.e.classList.add('on');
    this.sign.textContent = sign;
    if (this.head.textContent !== head) this.head.textContent = head;
    this.text.innerHTML = says.filter(Boolean).map((s) => `<p>${s}</p>`).join('');
    this.go.hidden = !go;
    this.second(also);
    this.town(null);
    this.buy(null);
    this.back.hidden = !back;
    this.label = go;
    this.back.textContent = back;
    this.to = to;
    this.done = undefined;
    this.ready(true);
    if (look !== 'offer' && look !== 'choice') this.call(false); // it is not their turn any more, or they have come
  }
  /** The other button. live: what there is to say about it at this moment, in the button itself. Its parts stay the same ones, or a press would be lost when they change under it. */
  second(text = '', live = '', on = false) {
    this.also.hidden = !text;
    this.also.classList.toggle('live', on);
    if (this.other.textContent !== text) this.other.textContent = text;
    if (this.live.textContent !== live) this.live.textContent = live;
  }
  /** What there is to hear while somebody waits. Nothing else on the page moves when somebody begins to speak, or stops. */
  air(extra) {
    if (this.e.dataset.look === 'waiting') this.second(extra?.button, extra?.live, extra?.on);
  }
  /** to: another city with room for them, { id }, or where a place in the queue is kept for them, { id, kept }. The button stays the same one, or a press would be lost. */
  town(to) {
    const text = to ? `${SIGNS[to.id].is}: ${to.kept ? 'κρατάμε τη θέση σας' : 'οδηγείτε τώρα, χωρίς ουρά'}` : '';
    this.towns.hidden = !to;
    if (this.towns.textContent !== text) this.towns.textContent = text;
  }
  /** What gets them in at once: a button for each length of the plain pass, of which the longest is the one that we suggest and the others are quiet, and the ticket of the finer one. */
  buy(sale) {
    const { passes = [], busy } = sale || {};
    this.now.hidden = !passes.length;
    this.now.innerHTML = passes.map((p, i) => `<button data-hours="${p.hours}"${passes[i + 1] ? ' class="quiet"' : ''}${busy ? ' disabled' : ''}><b>${lasts(p.hours)}</b>${p.was ? `<s>${euros(p.was)}</s>` : ''}<span>${busy?.hours === p.hours ? 'Ανοίγει…' : euros(p.cents)}</span></button>`).join('');
    for (const b of this.now.querySelectorAll('button')) b.onclick = () => this.onBuy?.(passes.find((p) => p.hours === +b.dataset.hours));
    finer(this.e, (this.fine = sale?.fine), !!busy?.fine);
    this.e.querySelector('.fine').disabled = !!busy;
  }
  /** Where the page to pay grows out of. The buttons for the plain pass are new ones by then. */
  till(what) {
    return what.fine ? this.e.querySelector('.fine') : this.now;
  }
  close() {
    this.open = false;
    this.e.classList.remove('on');
    setTimeout(() => {
      if (!this.open) for (const e of [this.sign, this.head, this.text, this.go, this.other, this.live]) e.textContent = '';
    }, 800); // nothing stays behind of what has been switched off
    this.call(false);
  }
  /** The street outside is still loading. The button works all the same. */
  progress(p) {
    this.done = p;
    this.go.textContent = `${this.label} (φορτώνει ο δρόμος, ${Math.round(p * 100)}%)`;
    this.go.style.setProperty('--done', `${Math.round(p * 100)}%`);
  }
  /** The same, once the licence is theirs. */
  loading(p) {
    this.text.textContent = `Φορτώνει ο δρόμος, ${Math.round(p * 100)}%`;
  }
  ready(quiet) {
    this.go.disabled = this.also.disabled = false;
    this.go.textContent = this.label;
    this.go.style.removeProperty('--done');
    if (!quiet && !document.body.classList.contains('touch')) this.go.focus({ preventScroll: true });
  }

  calling(late) {
    this.show('calling', { head: late ? 'Η πόλη δεν απαντάει.' : 'Μπαίνουμε στην πόλη…', says: [late && 'Ξαναδοκιμάζουμε μόνοι μας, μην κλείσετε τη σελίδα.'], back: late ? 'Πίσω στο μενού' : '' });
  }
  /** sale: { passes, fine, plain, busy, wrong }, if one can pay to get in at once. passes: the plain one, by how long it lasts. fine: the dearer pass, if it is there. plain: the passengers do not talk to them yet. held: they have a pass already, and all its licences are taken. news: something new in the game that they have not heard of (game/updates.js). to: see town(). */
  waiting({ place, soon, eta, pass }, extra, sale, held, news, to) {
    if (soon) return this.show('calling', { head: 'Η πόλη μόλις ξανάνοιξε.', says: ['Όσοι οδηγούσαν παίρνουν πρώτοι πίσω τα ταξί τους. Μπαίνετε σε λίγα δευτερόλεπτα.'], back: 'Πίσω στο μενού' });
    this.code.hidden = held;
    const told = news && `<b>Νέο:</b> <a href="${pageOf(news)}" target="_blank">${esc(news.title)}</a>`;
    // a new city, in its first hours: the queue does not move, so there is no place in it to speak of
    if (pass) this.show('waiting', {
      head: 'Εδώ οδηγούν προς το παρόν μόνο όσοι έχουν πάσο.',
      says: [told, 'Σύντομα ανοίγει για όλους.', sale && `<b>Με πάσο μπαίνετε τώρα</b>${sale.plain ? ' και μιλάτε με τους πελάτες' : ''}. <a href="/oroi" target="_blank">Όροι</a>`, sale?.wrong && `<b>${sale.wrong}</b>`],
      back: `Οδηγήστε στην ${SIGNS[FIRST].is}`, to: FIRST, // the menu behind has nothing for them that is not here as well
    });
    else this.show('waiting', {
      sign: place, head: place === 1 ? `Είστε ${called('ο επόμενος', 'η επόμενη')} στην ουρά.` : `Είστε στη θέση ${place} της ουράς.`,
      says: held ? [told, 'Η πόλη δεν χωράει άλλο ταξί αυτή τη στιγμή. Μπαίνετε μόλις βγει ένα.']
        : [told, `${eta ? `<b>Μάλλον ${span(eta)}.</b> ` : ''}Όταν έρθει η σειρά σας κορνάρουμε, ακόμη κι αν είστε σε άλλη καρτέλα.`, sale && `<b>Με πάσο μπαίνετε πάντα χωρίς ουρά</b>${sale.plain ? ' και μιλάτε με τους πελάτες' : ''}. <a href="/oroi" target="_blank">Όροι</a>`, sale?.wrong && `<b>${sale.wrong}</b>`],
      back: 'Βγαίνω από την ουρά',
    });
    this.air(extra);
    this.town(pass ? null : to);
    this.buy(sale);
  }
  /** The licence, for whoever comes with a pass or out of the queue. until: when their pass ends, and the code of it. plain: they do not talk to the passengers. short: they have read it before. */
  offer(licence, until, code, plain, short) {
    this.show('offer', {
      sign: licence, head: until ? `Η άδειά σας είναι η ${licence}, ως ${till(until)}.` : `Ήρθε η σειρά σας. Η άδειά σας είναι η ${licence}.`,
      says: [
        until ? !short && 'Μένει δική σας και αν λείψετε.' : 'Αν λείψετε 3 λεπτά και περιμένει κόσμος, περνάει στον επόμενο.',
        !plain && !short && 'Όσα λέτε στους πελάτες δεν τα ακούν οι άλλοι οδηγοί.',
        until && code && `Ο κωδικός σας είναι <b>${code}</b>. Με αυτόν παίζετε και από άλλη συσκευή.`,
      ],
      go: 'Πάμε',
    });
  }
  /** A page with a choice on it, of whatever has been switched on. */
  choice(page) {
    this.show('choice', page);
  }
  /** secs: until the licence goes to the next one, or null while nobody wants it. */
  hurry(secs) {
    const e = this.text.querySelector('.hurry') || this.text.appendChild(Object.assign(document.createElement('p'), { className: 'hurry' }));
    e.textContent = secs === null ? '' : `Περιμένει κόσμος. Η άδεια μένει δική σας για ${secs}″ ακόμη.`;
  }
  /** until: an admin does not let them in before that. A time that is years away is for good. near: it is not them that we keep out, and we do not say until when. */
  out(why, until) {
    const near = why === 'near', [head, says] = OUT[until && !near ? 'banned' : why], ends = until && !near && until - Date.now() < 366 * 86400e3 && `Μπορείτε να ξαναμπείτε ${till(until)}.`;
    this.show('out', { head, says: [ends, says], go: until ? '' : why === 'elsewhere' ? 'Να συνεχίσω εδώ' : 'Ξανά στην πόλη', back: 'Πίσω στο μενού' });
  }
  /** The other cabs, while somebody waits. */
  cabs(list) {
    if (this.e.dataset.look !== 'waiting') return;
    put(this.map, list.map(([, x, z]) => [x, z]), CITY.small);
  }
  /** It is their turn, and they may be looking at something else. */
  call(on) {
    clearInterval(this.blink);
    if (this.title) document.title = this.title;
    if (!on) return;
    let k = 0;
    this.blink = setInterval(() => (document.title = k++ % 2 ? this.title : 'Η σειρά σας!'), 900);
  }
}
