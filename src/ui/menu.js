// The first page: a poster over the street outside. What stands on it depends on who comes: for the first time, with a shift to go on with, or with a pass.
import { CITY } from '#here';
import { LOOK } from '#look';
import { FIRST, SIGNS, cameFrom, depart, onwards, passed, way } from '../cities/signs.js';
import { called, driver } from '../game/driver.js';
import { INSTAGRAM, PAGE } from '../game/follow.js';
import { lasts } from '../game/lasts.js';
import { fell, restarted } from '../level.js';
import { sketch } from '../street/onward.js';
import { CREST, bare, buttonList, cap, el, esc, euro, keyList } from './bits.js';
import { put } from './cabs.js';
import { codePage } from './code.js';
import { because, buy, early, euros, till } from './pay.js';
import { Sheets } from './sheet.js';
import { TOUCH } from './touch.js';
import { DEAF, beforehand, chrome, elsewhere, leave, posted, sentWord } from './where.js';
import { CAN, turn, whole } from './whole.js';

/** Whose game it is, at the foot of it. */
const MAIL = 'hello@tarifas.cab', TWITTER = 'christosporios';
/** It drives along the start button while the game loads. When it is there, the sign on its roof lights up. */
const CAB = '<svg aria-hidden="true" viewBox="0 0 92 36"><rect class="lamp" x="41" width="15" height="6" rx="1.4"/><path fill-rule="evenodd" d="M3 28c-1.6-7 .6-10.5 5.5-11.6L24 13.8C30 8 36 5.5 45 5.5h8c8.5 0 13.5 3 18.5 8.6l12 2.2c4.5 1 6 4 6 8.2 0 1.8-.5 3.5-1.5 3.5H80a9 9 0 0 0-17 0H31a9 9 0 0 0-17 0H3ZM31 14.3h13V9c-6 .2-9.5 1.8-13 5.3Zm17 0h18.5C63 10.6 59 9 53 9h-5v5.3Z"/><circle cx="22.5" cy="29.7" r="6.3"/><circle cx="71.5" cy="29.7" r="6.3"/></svg><small aria-hidden="true"></small>';
const WORN = 'Τα γραφικά ζορίστηκαν και ξαναφόρτωσαν πιο ελαφριά.';
/** What the cab has in tow, once there is room behind it: our Instagram. With thumbs only its name: a link would take them away from a page that is still loading. */
const TOW = `${TOUCH ? '<span' : `<a href="${PAGE}" target="_blank" rel="me noopener"`} class="tow" aria-label="Instagram: @${INSTAGRAM}"><svg viewBox="0 0 16 16"><rect x="1" y="1" width="14" height="14" rx="4"/><circle cx="8" cy="8" r="3.3"/><path d="M11.9 4.1h.01"/></svg>@${INSTAGRAM}</${TOUCH ? 'span' : 'a'}>`, ROOM = 0.5;

const BLANK = '<button class="tick"><span><b>&nbsp;</b><i>&nbsp;<br>&nbsp;</i></span><em></em></button>'; // keeps the room until the server has said what there is
const HOW = `<div class="page"><h2>Πώς παίζεται</h2><ol>
  <li>Κάποιος σηκώνει το χέρι στο πεζοδρόμιο; Σταματήστε κοντά του και θα μπει.</li>
  <li class="with-talk"><span class="for-keys">Κρατήστε το <kbd>Space</kbd></span><span class="for-pad">Κρατήστε το ${cap('lb')}</span><span class="for-touch">Πατήστε «Μιλήστε»</span> και πείτε του μια ιστορία. Όσο πιο τρελή, τόσο μεγαλύτερο το τιπ.</li>
  <li class="no-talk">Με πάσο του μιλάτε στο μικρόφωνο και σας απαντάει. Ο ασύρματος είναι για τους άλλους ταρίφες, δωρεάν.</li>
  <li>Τον πάτε εκεί που λέει, από τις ταμπέλες και από μνήμης. GPS δεν έχει.</li>
  <li>Χαθήκατε; <span class="with-talk">Ρωτήστε τον, ή πατήστε</span><span class="no-talk">Πατήστε</span> <span class="for-keys"><kbd>T</kbd></span><span class="for-pad">${cap('up')}</span><span class="for-touch">«Βέλος ως εκεί»</span>, με μισή κούρσα. Το βέλος δείχνει πού είναι, όχι από ποιον δρόμο. Στην πρώτη είναι δωρεάν.</li></ol>
  <p class="all for-keys">${keyList()}</p><p class="all for-pad">${buttonList()}</p>
  <p class="for-keys">Παίζεται και με χειριστήριο: το συνδέετε και πατάτε ένα κουμπί του.</p></div>`;
const NEWS = '<div class="page"><h2>Τα νέα</h2><div></div><p class="small" hidden><a href="/nea" target="_blank">Όλα τα νέα</a></p></div>';
const OWN = `<div class="page"><h2>Δικά σας κλειδιά</h2><form class="own" method="post" action="/talk/keys">
  <div class="enter"><p>Οι πελάτες σάς απαντούν με τα δικά σας credits. Θέλει λογαριασμό στην Anthropic και στην ElevenLabs. Πληρώνετε εκεί όσα λέτε: γύρω στο 1,5 σεντ η απάντηση, συν τη φωνή.</p>
  <label for="k-anthropic">Κλειδί Anthropic</label> <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">Πού το βρίσκω</a>
  <input id="k-anthropic" name="anthropic" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" required>
  <label for="k-eleven">Κλειδί ElevenLabs</label> <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">Πού το βρίσκω</a>
  <input id="k-eleven" name="eleven" type="password" autocomplete="off" spellcheck="false" placeholder="sk_…" required>
  <button class="save">Αποθήκευση</button></div>
  <button type="button" class="drop">Βγάλτε τα κλειδιά μου</button>
  <p role="status"></p>
  <p class="small">Μένουν κρυπτογραφημένα στον browser σας για 30 μέρες. Εμείς δεν τα κρατάμε.</p></form></div>`;

/** What is wrong with a key, and what to do about it. */
function wrongKey({ error, why }) {
  const name = { anthropic: 'της Anthropic', eleven: 'της ElevenLabs' }[error];
  if (!name) return error === 'enough' ? 'Πολλές δοκιμές για σήμερα. Ξαναδοκιμάστε αύριο.' : 'Δεν μπορέσαμε να τα δοκιμάσουμε. Ξαναπροσπαθήστε σε λίγο.';
  if (why === 'credit') return `Ο λογαριασμός ${name} δεν έχει credits.`;
  if (why === 'plan') return `Η συνδρομή ${name} δεν επιτρέπει τις φωνές των πελατών.`;
  return `Το κλειδί ${name} δεν δουλεύει. Δείτε αν το αντιγράψατε ολόκληρο${error === 'eleven' ? ' και αν επιτρέπει Text to Speech και Speech to Text' : ''}.`;
}
/** The last shift: what was earned, and where it stopped. */
function old({ money, stars, rank, spot }) {
  const mean = stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : 5, { ride } = spot || {};
  const where = spot?.street ? `${spot.street}.` : '', rider = ride ? ` Μέσα περιμένει ${ride.p.woman ? 'μια πελάτισσα' : 'ένας πελάτης'} για ${bare(ride.dest.el)}.` : '';
  return `<div class="old"><p><b>Η βάρδια σας</b><strong>${euro(money)}</strong><span>★ ${mean.toFixed(1).replace('.', ',')}</span><span class="rank">${esc(rank)}</span></p>
    ${where || rider ? `<p>${esc((where + rider).trim())}</p>` : ''}
    <p class="wipe">Ξεκινάτε από την αρχή. Η παλιά βάρδια σβήνεται μόλις πατήσετε το κουμπί.</p></div>`;
}

/** Where else one can drive: road signs over the street outside, one for each city. A link like any other: whoever wants it in a new tab gets it. The post stands in the street: street/onward.js. */
function signs() {
  const open = onwards(CITY.id, document.documentElement.dataset.cities);
  if (!open.length) return '';
  return `<nav class="signs" aria-label="Άλλη πόλη">${open.map(({ id, km }) => `<a href="${SIGNS[id].path}" data-city="${id}"><b>${SIGNS[id].sign}</b> <i lang="en">${SIGNS[id].latin}</i> <em>${km}</em><svg viewBox="-29 -44 58 88"><path d="M-14 14 14-14M-8-14H14V8"/></svg></a>`).join('')}</nav>`;
}

const READ = 1000; // milliseconds in which nobody has read why there is no microphone
export class Menu {
  /** hud: what the game has given it to call, onAllow and the others. was: the shift to go back to, or null. start(again). */
  constructor(hud, start, was) {
    Object.assign(this, { hud, start, again: !!was, fit: false, going: false, may: false, can: null });
    const from = cameFrom(); // on the way here from another city: then the page counts the kilometres that are left
    this.trip = from && way(from, CITY.id);
    const last = JSON.parse(document.documentElement.dataset.news || 'null'); // what is new in the game: app/(game)/layout.tsx
    const m = (this.e = el('div', 'menu', `
      <div class="panel">
        <div class="about"><h1 aria-label="Ταρίφας"><span>ΤΑΡΙ</span><span>ΦΑΣ</span></h1>
        <p class="lead"><span>Οδηγείτε ταξί στην αληθινή ${SIGNS[CITY.id].is}, χωρίς GPS.</span> <span>Τα άλλα ταξί τα οδηγούν παίκτες.</span></p>
        ${last?.fresh ? `<a class="fresh" href="/nea" data-page="news"><b>Νέο</b><span>${esc(last.title)}</span>${last.more ? ` <em><span>+ ${last.more} <i>${last.more > 1 ? 'αλλαγές' : 'αλλαγή'} </i>ακόμα<i> το τελευταίο 24ωρο</i></span></em>` : ''}</a>` : ''}</div>
        <div class="set">
        <p class="pal" role="status"></p>
        <section class="pass" hidden></section>
        ${was ? old(was) : ''}
        ${DEAF ? `<a class="chrome with-talk" href="${esc(chrome())}">Άνοιγμα στον Chrome</a>` : ''}
        <div class="begin"><div class="road">${this.trip ? '<span class="via"></span>' : hud.follows ? TOW : ''}${CAB}</div><button class="start"></button>${was ? '<button class="other" disabled></button>' : ''}${signs()}</div>
        <button class="dumb" hidden>Οδηγήστε χωρίς κουβέντα</button>
        <p class="need" role="status"></p>
        <p class="nokeys">Η κουβέντα είναι κλειστή προς το παρόν. Μπορείτε όμως να οδηγήσετε.</p>
        <section class="offer"><div class="tickets two">${BLANK}${BLANK}</div></section>
        <nav class="more"><a href="/odigos" data-page="how">Πώς παίζεται</a>${last ? '<a href="/nea" data-page="news">Τα νέα</a>' : ''}<button data-page="code">Έχω κωδικό</button><button data-page="own" hidden>Τα κλειδιά σας</button><button class="who"></button></nav>
        <p class="foot"><a href="https://x.com/${TWITTER}" target="_blank" rel="me noopener">Twitter</a> <a class="insta" href="${PAGE}" target="_blank" rel="me noopener">Instagram</a> <a href="/diafimistite" target="_blank">Διαφημιστείτε</a> <a href="/aporrito" target="_blank">Τι κρατάμε</a> <a href="/oroi" target="_blank">Όροι</a> <a href="mailto:${MAIL}">${MAIL}</a></p></div>
      </div>
      <div class="corner">${CAN ? '<button class="help whole"></button>' : ''}</div>
      <div class="city"><figure class="others" hidden><figcaption></figcaption><div class="athens"></div></figure></div>`));
    if (CITY.poster) m.classList.add('painted'), m.setAttribute('style', Object.entries(CITY.poster).map(([k, v]) => `--${k}: ${v}`).join('; '));
    this.links = [...m.querySelectorAll('.signs a')];
    this.links.forEach((a) => (a.onclick = (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      depart(CITY.id, a.dataset.city);
      a.classList.add('past'); // one drives under it, until the other page is there
      hud.onUse?.('to ' + a.dataset.city);
    }));
    hud.root.append(m);
    if (this.links.length) this.sketch(), (this.sized = new ResizeObserver(() => this.sketch())), this.sized.observe(m), this.sized.observe(this.at('h1')); // the name grows when its letters have come
    this.sheets = new Sheets(hud.root, m, () => this.leave());
    this.need = this.at('.need');
    if (DEAF) this.at('.lead').after(this.need); // the first thing to know
    this.at('.start').onclick = () => this.press();
    this.at('.dumb').onclick = () => this.dumb();
    if (was) this.at('.other').onclick = () => {
      this.again = !this.again;
      this.fit = false;
      this.progress(0);
      hud.onAgain?.(this.again);
    };
    for (const b of m.querySelectorAll('[data-page]')) b.onclick = (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return; // «Πώς παίζεται» and «Τα νέα» are links, so that search engines find the pages behind them: whoever wants one in a new tab gets it
      e.preventDefault();
      this.page(b.dataset.page, b);
    };
    this.at('.insta').onclick = () => hud.onFollow?.('foot');
    if (this.at('a.tow')) this.at('a.tow').onclick = () => hud.onFollow?.('load');
    this.at('.who').onclick = () => {
      driver.woman = !driver.woman;
      this.who();
      hud.onDriver?.(driver.woman);
      if (was) this.at('.old .rank').textContent = was.rank;
    };
    if (CAN) this.whole();
    this.at('.corner').prepend(hud.graphics.button('help'));
    this.at('.more').append(hud.graphics.button('level')); // where there is no room for the corner
    this.who();
    this.progress(0);
    void this.others();
  }
  at(s) {
    return this.e.querySelector(s);
  }

  /** Who is at the wheel, and one press for the other. The hands behind the menu show it as well. */
  who() {
    this.at('.who').textContent = called('Οδηγεί ταξιτζής', 'Οδηγεί ταξιτζού');
  }

  /** The whole screen, on and off. */
  whole() {
    const b = this.at('.whole'), says = () => (b.innerHTML = `<kbd class="for-keys">U</kbd>${whole() ? 'Έξοδος από πλήρη οθόνη' : 'Πλήρης οθόνη'}`);
    b.onclick = () => (b.blur(), this.hud.onUse?.('full screen'), void turn());
    document.addEventListener('fullscreenchange', says);
    says();
  }

  // ---- the way in
  /** What the button says. Whoever has a pass is not told that they play for nothing. */
  label() {
    const { again, fit, going, can } = this, b = this.at('.start'), other = this.at('.other'), pays = can?.paid || can?.own;
    this.e.classList.toggle('again', again);
    b.classList.toggle('fit', fit);
    b.classList.toggle('going', going);
    b.textContent = going ? (!fit ? 'Μπαίνετε μόλις φορτώσει' : can?.think ? 'Περιμένει το μικρόφωνο…' : 'Μια στιγμή…') : again ? (pays ? 'Συνέχεια' : 'Συνεχίστε δωρεάν') : pays ? 'Ξεκινήστε τη βάρδια' : 'Παίξτε δωρεάν';
    if (other) (other.textContent = again ? 'Νέο παιχνίδι' : 'Παλιά βάρδια'), (other.disabled = !fit || going);
  }
  /** It works from the first moment: whoever presses it early goes in as soon as there is a street to drive on.
      Without a microphone it says what to do. Whoever has had time to read that and presses again goes in and drives without talking: on 25 Dec 2026 somebody with a new pass pressed it 36 times in five minutes, and then paid for another one in Safari.
      self: nobody has pressed it, the page has started over in the middle of a shift. */
  async press(self) {
    if (this.going) return;
    const read = performance.now() - this.no > READ;
    this.going = true;
    if (!self) this.hud.onPress?.(this.fit);
    this.label();
    await this.hud.heard;
    const why = await this.hud.onAllow?.();
    if (why && read) return this.dumb();
    this.may = !why;
    if (why) {
      this.going = false;
      this.no ??= performance.now();
      this.need.textContent = why;
      this.need.classList.add('no');
      this.at('.dumb').hidden = false;
      this.label();
      this.out();
    }
    this.leave();
  }
  /** They drive without talking, for now: the button in the cab asks for the microphone again. */
  dumb() {
    this.hud.onQuiet?.();
    this.may = true;
    this.leave();
  }
  /** Another browser may have the microphone, and their pass goes along. */
  out() {
    const to = elsewhere(this.can?.paid?.code), b = this.at('button.chrome') || el('button', 'chrome');
    if (!to?.code) return void b.remove();
    b.textContent = `Άνοιγμα ${to.name}, με το πάσο σας`;
    b.onclick = () => (this.hud.onUse?.('to browser'), leave(to, (how) => (this.need.textContent = how)));
    this.need.after(b);
  }
  /** Nobody leaves before there is a game to go to: they would sit in the dark, with buttons that work. And nobody is taken away from a page that they are reading. */
  leave() {
    if (!this.fit || !this.may || this.sheets.e || this.gone) return;
    this.gone = true;
    this.hud.graphics.open(null);
    this.e.classList.add('off');
    setTimeout(() => this.e.remove(), 700);
    this.hud.root.classList.add('playing');
    this.start(this.again);
  }
  /** How many pixels on the left are taken by the name of the game, for what hangs in the street beside it. null: the poster covers the street (style.css says the same of .signs). */
  get room() {
    if (matchMedia('(max-height: 520px), (min-width: 721px) and (max-aspect-ratio: 11/10)').matches) return null;
    return innerWidth > 720 ? Math.round(this.at('h1').getBoundingClientRect().right) : 0;
  }
  /** The signs are there from the first moment, while the street is still a picture: where they will hang in it, and with their post drawn into it. */
  sketch() {
    const { room } = this, { boards, post } = room === null ? { boards: [], post: [] } : sketch(this.links.length, room, LOOK.lean, LOOK.kerb), into = document.querySelector('#still .post');
    this.hang(boards);
    if (into) into.innerHTML = `<svg>${post.map(([dark, at]) => `<polygon${dark ? ' class="dark"' : ''} points="${at.map((p) => p.map((v) => v.toFixed(1)).join()).join(' ')}"/>`).join('')}</svg>`;
  }
  /** The street has come out, and says from now on where they are. */
  signs(at) {
    this.sized?.disconnect();
    this.hang(at);
  }
  /** at: { left, right, top, bottom, turn } for each, in pixels of the picture, which is moved up on upright phones. */
  hang(at) {
    const up = matchMedia('(max-width: 720px) and (min-height: 521px)').matches ? innerHeight * 0.21 : 0, key = at.map((b) => Object.values(b).map((v) => v.toFixed(1))).join() + up;
    if (key === this.hung || this.links.some((a) => a.matches('.past'))) return;
    this.hung = key;
    this.links.forEach((a, k) => {
      const b = at[k];
      a.classList.toggle('up', !!b);
      if (!b) return a.removeAttribute('style');
      const wide = b.right - b.left;
      a.style.cssText = `left: ${b.left}px; top: ${b.top - up}px; width: ${wide}px; height: ${b.bottom - b.top}px; font-size: ${wide / 33.6}px; --turn: ${b.turn}rad; --x: ${(b.left + b.right - innerWidth) / 2}px; --y: ${(b.top + b.bottom) / 2 - innerHeight * 0.44}px`; // --x, --y: from where the road ends
    });
  }
  progress(p) {
    if (this.fit) return;
    this.at('.begin').style.setProperty('--done', p.toFixed(3));
    this.at('.road small').textContent = this.trip ? `${Math.round(this.trip.km * (1 - p))} χλμ.` : `${Math.round(p * 100)}%`;
    if (this.trip) this.at('.via').textContent = passed(this.trip, p);
    const tow = this.at('.tow:not(.on)');
    if (tow && p >= ROOM) tow.classList.add('on'), this.hud.onFollows?.();
    this.label();
  }
  ready() {
    this.fit = true;
    for (const e of this.e.querySelectorAll('.tow, .via')) e.remove();
    this.label();
    if (!this.sheets.e && document.activeElement === document.body) this.at('.start').focus({ preventScroll: true });
    this.leave();
  }
  /** Loading stands still. It may still get on, so this only says what may help. */
  slow(on) {
    if (!on) return void this.held?.remove();
    this.at('.begin').after((this.held ??= el('p', 'held', 'Κάτι κρατάει τη φόρτωση. Αν δεν προχωρήσει, κλείστε VPN και ad blocker για αυτή τη σελίδα ή δοκιμάστε από άλλο δίκτυο, και ξαναφορτώστε την.')));
  }

  // ---- what the server says
  /** The page that is open next to the picture of the street; a small screen has no room for both. */
  get shown() {
    return this.sheets.e && innerWidth > 720 && this.sheets.kind;
  }
  /** Whether they talk to the passengers, and with whose keys. passes: what it costs to be in at once, by how long that lasts. fine: the dearer pass, if they can have it. paid: { until, code, link, free, and of the dearer one fine (until when) and name }. told: what went wrong with a payment or a code.
      plain: they have none of that and drive for nothing, and the menu offers them the rest. */
  talks(can) {
    const { think, own, paid, told, air, plain } = (this.can = can), m = this.e;
    m.classList.add('told');
    m.classList.toggle('mute', !think && !plain);
    m.classList.toggle('mine', !!own);
    this.hud.onAir?.(air, m);
    this.pass(paid, think);
    this.offer(can);
    this.at('.pal').textContent = paid ? '' : told || sentWord();
    this.at('[data-page=code]').hidden = !!paid || DEAF;
    if (DEAF) this.at('.chrome').href = chrome();
    this.at('[data-page=own]').hidden = !own; // whoever has none yet finds the way on the page for codes
    if (!this.need.classList.contains('no')) this.need.textContent = [fell && !paid && 'Το κινητό έκλεισε τη σελίδα πριν πληρώσετε. Αν ξαναδοκιμάσετε, ανοίγει κατευθείαν η σελίδα της Stripe.', { card: WORN, late: WORN, map: 'Ο χάρτης ανανεώθηκε.', update: 'Έχετε τη νέα έκδοση.' }[restarted], think && beforehand(!!paid || own)].filter(Boolean).join(' ');
    this.label();
    this.letter(paid);
  }
  /** Somebody has opened the link in the letter with their code: the page for it, where one press brings the pass here. Not if it is here already. */
  letter(paid) {
    const code = posted();
    if (!code || DEAF) return; // there the way to Chrome takes it along
    history.replaceState(history.state, '', location.pathname + location.search);
    if (!this.gone && !this.sheets.e && paid?.code !== code) this.page('code', this.at('.start'), code);
  }
  /** What they have paid for, or were given: until when, and the code that brings it to another device. */
  pass(paid, think) {
    const e = this.at('.pass');
    e.hidden = !paid;
    if (!paid) return;
    const { name, code, until, fine } = paid;
    e.classList.toggle('fine', !!name);
    e.innerHTML = `<p><b>${name ? CREST + esc(name) : think ? 'Παίζετε με κουβέντα' : 'Παίζετε χωρίς ουρά'}</b><span>ως ${till(name ? fine : until)}</span></p>
      ${name && until - fine > 60e3 ? `<p class="then">Μετά συνεχίζετε με το απλό πάσο, ως ${till(until)}.</p>` : ''}
      ${code ? `<div><span>Κωδικός για άλλη συσκευή</span><strong>${esc(code)}</strong><button>Αντιγραφή</button></div>` : ''}`;
    const b = e.querySelector('button');
    if (b) b.onclick = async () => {
      if (!(await navigator.clipboard?.writeText(code).then(() => true, () => false))) return void prompt('Ο κωδικός σας:', code);
      b.textContent = 'Αντιγράφηκε';
      setTimeout(() => (b.textContent = 'Αντιγραφή'), 3000);
    };
  }
  /** What one can buy from here, as tickets. Each grows into the page about it, which is fetched only now, with the one for paying behind it: whoever has nothing to buy never hears of them. */
  offer({ passes, fine, paid, plain, drove }) {
    const shown = passes && (passes.find((p) => p.was) || passes[0]); // the page behind it has the other one too. Whoever has driven for two hours gets the month for less, and in the middle of a ride nobody reads of it
    const list = DEAF ? [] : [
      passes && { kind: 'talk', name: plain ? 'Με κουβέντα' : 'Χωρίς ουρά', says: drove ? because(drove) : plain ? 'Τους μιλάτε, σας απαντούν.' : 'Μπαίνετε αμέσως.', price: shown.cents, was: shown.was, hours: lasts(shown.hours) },
      fine && { kind: 'fine', name: fine.name.replace(/^Ταρίφας /, ''), says: `${paid ? 'Από τώρα και' : passes ? 'Τα ίδια,' : 'Κουβέντα,'} ${fine.brief}.`, price: fine.cents, hours: `${paid ? '+' : ''}${lasts(fine.hours)}` },
    ].filter(Boolean), e = this.at('.offer'), into = e.lastChild;
    e.hidden = !list.length;
    into.className = 'tickets ' + (list.length === 1 ? 'one' : 'two');
    into.innerHTML = list.map((t) => `<button class="tick ${t.kind}"><span><b>${t.kind === 'fine' ? CREST : ''}${esc(t.name)}</b><i>${esc(t.says)}</i></span><em><strong>${euros(t.price)}</strong><small>${t.was ? `<s>${euros(t.was)}</s>` : ''}${t.hours}</small></em></button>`).join('');
    if (!list.length) return;
    this.shop ??= import('./sale.js').catch(() => (this.shop = null)); // the next press tries again
    void this.shop.then(early);
    for (const b of into.children) b.onclick = async () => {
      b.classList.add('opens');
      const { sale } = (await (this.shop ??= import('./sale.js').catch(() => (this.shop = null)))) || {};
      b.classList.remove('opens');
      sale?.(b.classList.contains('fine') ? 'fine' : 'talk', b, this.sheets, this.can, (id) => this.hud.onUse?.(id), (what, from) => buy(this.hud, what, from, this.sheets));
    };
  }

  // ---- the pages behind the small buttons
  page(kind, from, code) {
    const { hud } = this;
    hud.onUse?.(code ? 'code from a letter' : 'menu ' + kind);
    if (kind === 'how') return void this.sheets.show('how', from, HOW);
    if (kind === 'news') return void this.news(this.sheets.show('news', from, NEWS));
    if (kind === 'own') return this.own(this.sheets.show('own', from, OWN));
    const e = codePage(this.sheets, from, async (text) => (await hud.heard, hud.onCode(text)), code);
    e.querySelector('.page').append(el('p', 'small', 'Οι πελάτες απαντούν και με δικά σας κλειδιά Anthropic και ElevenLabs. <button type="button">Βάλτε τα εδώ</button>'));
    e.querySelector('.small button').onclick = () => this.page('own', from);
  }
  /** What is new in the game. The whole list has a page of its own, app/(text)/nea. */
  async news(e) {
    const list = await fetch('updates').then((r) => r.json()).catch(() => null), into = e.querySelector('.page > div');
    into.innerHTML = list?.map((u) => `<article${u.pinned ? ' class="pinned"><b>Καρφιτσωμένο</b' : ''}><time>${u.day}</time><h3>${esc(u.title)}</h3>${u.html}</article>`).join('') || '<p>Δεν ήρθαν. Ξαναδοκιμάστε σε λίγο.</p>';
    for (const a of into.querySelectorAll('a')) a.target = '_blank'; // nobody leaves a page that is still loading
    into.nextSibling.hidden = !(list?.length >= 8); // here are the last eight
  }
  /** The form for the driver's own keys. */
  own(e) {
    const f = e.querySelector('form'), says = f.querySelector('[role=status]'), b = f.querySelector('.save');
    e.classList.toggle('mine', !!this.can?.own);
    const send = async (keys, button) => {
      const was = button.textContent;
      button.disabled = true;
      button.textContent = keys ? 'Δοκιμάζονται…' : 'Βγαίνουν…';
      await this.hud.heard;
      const wrong = await this.hud.onKeys(keys);
      button.disabled = false;
      button.textContent = was;
      says.textContent = wrong ? wrongKey(wrong) : '';
      if (wrong) return f.elements[wrong.error]?.focus();
      this.sheets.back();
    };
    for (const t of ['keydown', 'keyup']) f.addEventListener(t, (k) => k.key !== 'Escape' && k.stopPropagation()); // letters, and not the wheel
    f.onsubmit = (ev) => {
      ev.preventDefault();
      send({ anthropic: f.anthropic.value.trim(), eleven: f.eleven.value.trim() }, b);
    };
    f.querySelector('.drop').onclick = (ev) => send(null, ev.currentTarget);
  }
  /** The key for the list of keys: on and off again. */
  help(on) {
    if (this.sheets.e) this.sheets.back();
    else if (on !== false) this.page('how', this.at('[data-page=how]'));
  }
  /** Who else is driving, as long as the menu is there. The server keeps it to itself while they are only one or two. */
  async others() {
    if (!document.hidden) {
      const { n, cabs, now } = await fetch(CITY.id === FIRST ? 'live' : `live?city=${CITY.id}`).then((r) => r.json()).catch(() => ({ n: 0, cabs: [] })), f = this.at('.others');
      if (now) this.hud.onTime?.(now);
      f.hidden = !n;
      f.firstChild.textContent = `Παίζουν τώρα ${n} ταρίφες`;
      put(f.lastChild, cabs, CITY.small);
    }
    setTimeout(() => this.e.isConnected && this.others(), 30_000);
  }
}
