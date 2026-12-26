import { CITY } from '#here';
import { SIDES, bare, buttonList, cap, el, esc, euro, keyList, partOf, sideOf } from './bits.js';
import { Graphics } from './graphics.js';
import { Menu } from './menu.js';
import { TOUCH, hold } from './touch.js';
import { SYSTEM, leave } from './where.js';
import { signed } from '../game/doors.js';
import { PAGE } from '../game/follow.js';
import { brief } from '../game/onair.js';
import { pageOf } from '../game/updates.js';
import { APPLE } from '../level.js';

export const FONT = 'Commissioner, "Helvetica Neue", Arial, sans-serif'; // --text of style.css
const BROKEN = {
  much: 'Η συσκευή σας δεν τα βγάζει πέρα με τα γραφικά. Κλείστε άλλες καρτέλες και εφαρμογές και ξαναδοκιμάστε, ή παίξτε από υπολογιστή.',
  flat: 'Ο browser σας δεν δείχνει τρισδιάστατα γραφικά. Ανοίξτε την «επιτάχυνση υλικού» (hardware acceleration) στις ρυθμίσεις του και ξαναδοκιμάστε, ή παίξτε από άλλον browser.',
  spent: 'Η συσκευή σας κουράστηκε και πήρε πίσω τα γραφικά. Σε λίγα δευτερόλεπτα ξαναδοκιμάζουμε μόνοι μας.',
  lost: 'Η συσκευή σας κουράστηκε και πήρε πίσω τα γραφικά. Μείνετε εδώ: γυρίζουν μόνα τους σε λίγο, και κρατάμε τη θέση σας.',
  none: 'Το κινητό σας δεν δίνει γραφικά σε αυτή τη σελίδα. Κλείστε τελείως την εφαρμογή που τη δείχνει, και από τις πρόσφατες, και ξαναμπείτε.',
  shy: 'Ο browser κρύβει από τις σελίδες τι μπορεί η κάρτα γραφικών σας, για να μη σας αναγνωρίζουν. Με όσο μένει, η πόλη δεν ζωγραφίζεται. Παίξτε από άλλον browser, ή κλείστε το privacy.resistFingerprinting στη σελίδα about:config.',
  net: 'Η πόλη δεν φορτώνει. Δείτε αν έχετε σύνδεση και ξαναδοκιμάστε.',
};
/** Where the way to the switch is known. to: its address. */
const FLAT = (to) => `<p>Ο browser σας δεν χρησιμοποιεί την κάρτα γραφικών, και χωρίς αυτήν το ταξί δεν κινείται.</p>
  <ol><li>Ανοίξτε σε νέα καρτέλα τη διεύθυνση<button><b>${to}</b><span>Αντιγραφή</span></button></li>
  <li>Ενεργοποιήστε εκεί την επιτάχυνση γραφικών (graphics acceleration).</li>
  <li>Κλείστε όλα τα παράθυρα του browser και ξαναμπείτε. Αν ήταν ήδη ενεργή, φτάνει αυτό.</li></ol>`;

const LOUD = '<svg class="loud" viewBox="0 0 20 16" aria-hidden="true"><path class="box" d="M1 5.5h3L8.5 1.5v13L4 10.5H1Z"/><path d="M11.5 5q2.2 3 0 6"/><path d="M14.5 2.7q4 5.3 0 10.6"/></svg>';
export class Hud {
  constructor(root) {
    this.root = root;
    this.heard = new Promise((ok) => (this.hears = ok)); // the menu is up long before the game listens to it (main.js)
    root.innerHTML = '';
    this.sub = el('div', 'sub');
    this.pr = el('div', 'prompt');
    this.st = el('div', 'stats');
    this.rc = el('div', 'receipt');
    this.graphics = new Graphics(root, (level) => this.onGraphics?.(level));
    this.kb = el('div', 'keys', `<div class="corner"><button class="help" aria-expanded="false">${cap('menu', '?')}<span class="for-keys">Πλήκτρα</span><span class="for-pad">Κουμπιά</span></button></div><a class="onair insta update" target="_blank" hidden></a><a class="onair" target="_blank" rel="noopener" hidden></a>` +
      `<a class="onair insta" href="${PAGE}" target="_blank" rel="me noopener" hidden><kbd>O</kbd><i>Ακολουθήστε αυτό το ταξί στο <span>Instagram</span></i></a><div class="hint"></div>`);
    this.hint = this.kb.lastChild;
    this.hp = el('div', 'allkeys', `<div class="for-keys">${keyList()}</div><div class="for-pad">${buttonList()}</div>`);
    const help = this.kb.querySelector('.help');
    help.onclick = () => (help.blur(), this.help());
    help.before(this.graphics.button('help level', true));
    this.hp.onclick = () => this.help(false);
    this.credit = el('div', 'credit', 'Χάρτης © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, Microsoft, ESA WorldCover');
    this.jb = el('div', 'job'); // the passenger's note: where to, and the button for the lost
    this.ar = el('div', 'arrow', '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 2 86 44H63V98H37V44H14Z"/></svg><b></b>');
    this.note = el('button', 'note');
    this.new = el('button', 'new', `${cap('up', 'T')}<span><b>Βέλος ως εκεί</b><i>μισή κούρσα</i></span>`);
    this.ch = el('div', 'choices');
    this.plate = el('div', 'plate');
    this.fl = el('div', 'flag', '<i>Ταξί!</i>');
    this.new.onclick = () => (this.new.blur(), this.onArrow?.());
    this.tk = el('div', 'talkbar', `<button class="hold">${cap('lb')}<b></b><em aria-label="Τι αξίζει η κουβέντα ως τώρα"></em></button><button class="off" hidden>Οι φωνές είναι κλειστές. <u>Ανοίξτε τες</u></button>`);
    this.tk.lastChild.onclick = () => (this.tk.lastChild.blur(), this.onVoices?.());
    this.ad = el('div', 'advice');
    root.append(this.fl, this.tk, this.ad, this.sub, this.pr, this.st, this.rc, this.kb, this.hp, this.credit, this.jb, this.ar, this.ch, this.plate);
    this.jb.append(this.note, this.new);
  }
  /** under: the same in the player's language. */
  subtitle(text, who, secs, under) {
    this.sub.dataset.who = who || '';
    this.sub.textContent = text;
    if (under) this.sub.append(el('small', '', esc(under)));
    this.sub.classList.add('on');
    clearTimeout(this.subT);
    this.subT = setTimeout(() => this.sub.classList.remove('on'), secs ? secs * 1000 : 3200 + text.length * 55);
  }
  // ---- talking
  /** Nobody answers the passengers: whatever has to do with talking to them is gone from the page, .with-talk and .no-talk in style.css. */
  plain(on) {
    this.root.classList.toggle('plain', on);
  }
  /** What the talk key does now. key: Space, or Tap on a phone. «στον πελάτη» stands there for whoever has not talked to one yet: many took the wireless for it. */
  mic(state, key, loud = 0) {
    if (key === 'Tap' && this.pad?.on) key = 'Space'; // with a controller at a phone the button is held
    this.tk.classList.toggle('on', !!state);
    if (!state) return (this.micOn = null);
    if (state === 'listening') this.tk.style.setProperty('--loud', loud.toFixed(2));
    if (this.micOn === state + key) return;
    this.micOn = state + key;
    this.tk.dataset.state = state;
    const tap = key === 'Tap', new_ = !this.spoken; // spelled out until it has been done once
    this.spoken ||= state === 'answering';
    const say = { unpaid: 'Μιλήστε στον πελάτη <i>με πάσο</i>', new: tap ? 'Μιλήστε στον πελάτη' : 'Κρατήστε και μιλήστε στον πελάτη', asked: tap ? 'Απαντήστε στον πελάτη' : 'Κρατήστε και απαντήστε', quiet: 'Δώστε μικρόφωνο', listening: new_ ? (tap ? 'Σας ακούει, πατήστε στο τέλος' : 'Σας ακούει, αφήστε το στο τέλος') : 'Σας ακούει', thinking: '…' }[state] || (!new_ || tap ? 'Μιλήστε' : 'Κρατήστε και μιλήστε');
    this.tk.querySelector('kbd').textContent = key;
    this.tk.querySelector('.hold b').innerHTML = say;
  }
  /** In the same place, for somebody whom no passenger hears: what it takes, and one press opens the page about it (game/shop.js). price: null when the moment is over, asked: the passenger has just brought something up. */
  offers(price, asked) {
    this.mic(price ? 'pass' : null, 'Enter');
    if (price) this.tk.querySelector('.hold b').innerHTML = `${asked ? 'Απαντήστε' : 'Μιλήστε'} με πάσο, από ${price}`;
  }
  /** What there is to buy with the Enter key, and how it is counted: whatever says so on the page at this moment. Null for nothing.
      Whoever has shut that page at once twice in this shift gets the price in the button first, and only the next press opens it: some opened it by mistake ten times. */
  get shop() {
    const { state } = this.tk.dataset;
    if (this.micOn && (state === 'pass' || (state === 'unpaid' && !(this.glances >= 2)))) return [this.tk.firstChild, state === 'pass' ? 'cab' : 'button'];
    const b = this.rc.classList.contains('on') && this.rc.querySelector('.charge button');
    return b ? [b, 'receipt'] : null;
  }
  /** While the voices are off it says so for as long as there is somebody to talk to. */
  voices(on) {
    this.tk.querySelector('.off').hidden = on;
  }
  /** How many times the fare the conversation is worth so far. */
  thirst(times) {
    const e = this.tk.querySelector('em');
    e.textContent = times ? `×${times.toFixed(1).replace('.', ',')}` : '';
    e.classList.toggle('top', times >= 2.5);
  }
  /** A word from an older driver. go: a way to begin. */
  advice(line, go) {
    clearTimeout(this.adT);
    this.ad.classList.toggle('on', !!(line || go));
    if (!line && !go) return;
    this.ad.innerHTML = `${line ? `<b>${esc(line[0])}</b>` : ''}${go ? `<p>«${esc(go[0])}»</p>` : ''}`;
    this.adT = setTimeout(() => this.ad.classList.remove('on'), go ? 16000 : 9000);
  }
  /** What the server says about talking and about passes (menu.js). */
  talks(can) {
    this.plain(!!can.plain);
    this.mn?.talks(can);
  }
  /** Where the passenger wants to go, on a sticky note, with the button for the lost. */
  job(dest, lost, free, extra) {
    this.jb.classList.toggle('on', !!dest);
    if (!dest) return;
    this.note.innerHTML = `<b>${esc(bare(dest.el))}</b>`;
    if (extra) this.promise(extra);
    this.new.hidden = !lost;
    this.new.querySelector('i').textContent = free ? 'δωρεάν στην πρώτη' : 'μισή κούρσα';
  }
  /** What the passenger pays on top of everything, on their note. */
  promise(extra) {
    (this.note.querySelector('i') || this.note.appendChild(el('i', ''))).textContent = `+${extra} €`;
  }
  /** Points at the destination, and says it in a word: up alone could be ahead or behind. angle: from straight ahead, to the right, or null for no arrow. */
  arrow(angle) {
    const on = angle !== null;
    if (on !== this.arOn) this.ar.classList.toggle('on', (this.arOn = on));
    if (!on) return;
    this.ar.firstChild.style.rotate = `${angle.toFixed(3)}rad`;
    const side = sideOf(angle, this.side);
    if (side !== this.side) this.ar.lastChild.textContent = SIDES[(this.side = side)];
  }
  /** Over somebody's head. x and y: where on the screen, from -1 to 1. At the edges it stays in view, to say which way to look. */
  flag(x, y) {
    const on = x !== null;
    if (on !== this.flOn) this.fl.classList.toggle('on', (this.flOn = on));
    if (!on) return;
    const k = Math.max(-0.94, Math.min(0.94, x)), j = Math.max(-0.2, Math.min(0.62, y));
    this.fl.style.transform = `translate(${((k + 1) * 50).toFixed(2)}vw, ${((1 - j) * 50).toFixed(2)}vh)`;
  }
  /** The two things the driver could answer, or null: see game/answers.js. silent: which of them it is if they say nothing, 0 or 1, if either. */
  choices(says, silent) {
    this.ch.classList.toggle('on', !!says);
    if (!says) return;
    this.ch.innerHTML = '';
    this.runs(0);
    says.forEach((text, i) => {
      const b = el('button', '', `${cap('ab'[i], i + 1)}<b>${esc(text)}</b>${i === silent ? '<i></i>' : ''}`);
      b.onpointerup = (e) => e.isPrimary || this.onAnswer?.(i); // with a thumb on the wheel there is no click
      b.onclick = () => (b.blur(), this.onAnswer?.(i));
      this.ch.append(b);
    });
  }
  /** How much of the time for it has gone, from 0 to 1: a line along the foot of the one that it will be then. */
  runs(gone) {
    this.ch.style.setProperty('--gone', gone.toFixed(3));
  }
  /** The blue street plate, shown when you turn into a street. */
  street(name) {
    if (name === this.on) return;
    this.on = name;
    this.plate.classList.toggle('on', !!name);
    if (!name) return;
    this.plate.innerHTML = `<b>${esc(name[0])}</b>`;
  }
  /** The year turns: the last ten seconds one after the other, 0 for the wish, null for nothing. */
  turn(n) {
    this.tn ??= this.root.appendChild(el('div', 'turn'));
    if (n !== null) (this.tn.textContent = n || 'Καλή χρονιά!'), this.tn.classList.toggle('wish', !n);
    this.tn.classList.toggle('on', n !== null);
  }
  toast(text, secs = 2.6) {
    this.to ??= this.root.appendChild(el('div', 'toast', '<span></span>'));
    this.to.firstChild.textContent = text;
    this.to.classList.remove('tuner', 'thanks');
    this.to.classList.add('on');
    clearTimeout(this.toT);
    this.toT = setTimeout(() => {
      this.to.classList.remove('on');
      this.toT = setTimeout(() => (this.to.firstChild.textContent = ''), 600);
    }, secs * 1000);
  }
  /** What the car's radio plays, and how loud: bars to slide over, with any finger or the mouse. onVolume gets where they stop. fixed: only the buttons of the device change that. And a button that switches it off, onSilence. */
  radio(text, volume, most, fixed) {
    this.toast(text, 4);
    this.vo ??= this.to.appendChild(this.knob(most));
    if (!this.shut) {
      this.shut = this.to.appendChild(el('button', 'shut', `✕<kbd class="for-keys">0</kbd><span class="for-pad">${cap('b')}</span>`));
      this.shut.ariaLabel = 'Κλείστε το ραδιόφωνο';
      this.shut.onclick = () => (this.shut.blur(), this.onSilence?.()); // or Enter would press it again
    }
    this.vo.hidden = fixed;
    this.vo.firstChild.setAttribute('aria-valuenow', volume);
    this.vo.querySelectorAll('i').forEach((bar, i) => bar.classList.toggle('on', i < volume));
    this.to.classList.add('tuner');
  }
  /** Whether that is what stands there now. */
  get tuner() {
    return !!this.to && ['on', 'tuner'].every((c) => this.to.classList.contains(c));
  }
  knob(most) {
    const e = el('div', 'volume', `<div role="slider" aria-label="Ένταση ραδιοφώνου" aria-valuemin="0" aria-valuemax="${most}">${LOUD}<p>${Array.from({ length: most }, (_, i) => `<i style="--n:${i}"></i>`).join('')}</p></div><kbd class="for-keys">−</kbd><kbd class="for-keys">+</kbd>`);
    const slide = e.firstChild, bars = slide.lastChild;
    let finger = null, at = null;
    const to = (ev) => {
      const { left, width } = bars.getBoundingClientRect(), v = Math.min(most, Math.max(0, Math.ceil(((ev.clientX - left) / width) * most))); // on the loudspeaker: nothing
      if (v !== at) this.onVolume?.((at = v));
    };
    slide.addEventListener('pointerdown', (ev) => (ev.preventDefault(), hold(slide, ev), (finger = ev.pointerId), (at = null), to(ev)));
    slide.addEventListener('pointermove', (ev) => ev.pointerId === finger && to(ev));
    for (const n of ['pointerup', 'pointercancel']) slide.addEventListener(n, (ev) => ev.pointerId === finger && (finger = null));
    return e;
  }
  /** Nobody has touched anything and others wait: secs until the licence is gone, or null. */
  warn(secs) {
    clearInterval(this.warnT);
    this.wn ??= this.root.appendChild(el('div', 'warn'));
    this.wn.classList.toggle('on', secs !== null);
    if (secs === null) return;
    const end = performance.now() + secs * 1000, tick = () => (this.wn.innerHTML = `<b>Είστε εκεί;</b> Περιμένει κόσμος. Αν δεν αγγίξετε κάτι, σε ${Math.max(0, Math.round((end - performance.now()) / 1000))}″ η άδεια περνάει στον επόμενο.`);
    this.warnT = setInterval(tick, 500);
    tick();
  }
  /** The line to the city is cut: one drives on, alone. */
  cut(on) {
    if (!on && !this.lone) return;
    this.lone = on;
    this.toast(on ? 'Χάθηκαν οι άλλοι οδηγοί. Ξανασυνδεόμαστε…' : 'Οι άλλοι οδηγοί είναι ξανά εδώ.', on ? 6 : 2.6);
  }
  prompt(t) {
    if (t === this.last) return;
    this.last = t;
    if (t) this.pr.innerHTML = `<b>${esc(t)}</b>`;
    this.pr.classList.toggle('on', !!t);
  }
  /** What the shift has brought. Nothing before the first passenger has paid. */
  stats(f) {
    this.st.hidden = !f.done;
    this.st.innerHTML = `<b>${euro(f.money)}</b><span>★ ${f.rating.toFixed(1).replace('.', ',')}</span>`;
  }
  /** Whose advert the car radio plays, for as long as it does: one line that opens their page. what: { name, link }, or nothing. */
  advert(what) {
    const a = this.kb.children[2];
    a.hidden = !what;
    if (!what) return this.lines();
    const site = brief(what.link);
    a.href = what.link;
    a.innerHTML = `<kbd>O</kbd>${LOUD}${site === what.name ? '' : `<b>${esc(what.name)}</b>`}<span>${esc(site)}</span>`;
    a.setAttribute('aria-label', `Διαφήμιση: ${what.name}. Ανοίγει το ${site} σε νέα καρτέλα`);
    this.lines();
    this.opens(a, () => this.onVisit?.());
  }
  /** Our Instagram, after a long drive: a line like that, and the same key. on: whether it stands there. */
  follow(on) {
    const a = this.kb.children[3];
    a.hidden = !on;
    this.lines();
    this.opens(a, () => this.onFollow?.('drive'));
  }
  /** What is new in the game, in the same place, and above an advert that is on (game/updates.js). late: this page was open before that and has to be loaded again to have it, which is what one press does. Otherwise it opens the page about it. */
  update(what) {
    const a = this.kb.children[1];
    a.hidden = !what;
    if (!what) return this.lines();
    a.classList.toggle('late', what.late);
    a.innerHTML = `<kbd>O</kbd><i><b>Νέο</b> ${what.late ? `${esc(what.title)}<br><span>Ανανεώστε τη σελίδα</span>. Η βάρδια σας μένει.` : `<span>${esc(what.title)}</span>`}</i>`;
    this.lines();
    if (!what.late) return (a.href = pageOf(what)), this.opens(a, () => this.onUpdate?.());
    a.removeAttribute('href');
    a.onclick = () => this.onUpdate?.();
    a.onpointerup = (e) => e.isPrimary || this.onUpdate?.(); // see opens
  }
  /** How much room these lines take: on a phone a message stands below them (style.css). */
  lines() {
    this.root.style.setProperty('--said', `${[...this.kb.querySelectorAll('.onair:not([hidden])')].reduce((n, a) => n + a.offsetHeight + 8, 0)}px`);
  }
  opens(a, then) {
    a.onclick = () => (a.blur(), then());
    // with the other thumb on the wheel or the gas there is no click
    a.onpointerup = (e) => e.isPrimary || (then(), window.open(a.href, '_blank', 'noopener'));
  }
  /** Their key: that of the first one, if there are two. */
  visit() {
    this.kb.querySelector('.onair:not([hidden])')?.click();
  }
  /** Something worth knowing, under the key for the list. pad: the button of a controller, for whoever drives with one. */
  tip(key, text, pad) {
    this.hint.innerHTML = `<span>${pad ? cap(pad, key) : key ? `<kbd>${key}</kbd>` : ''}<i>${text}</i></span>`;
    this.hint.classList.add('on');
    clearTimeout(this.hintT);
    this.hintT = setTimeout(() => this.hint.classList.remove('on'), 9000);
  }
  /** Whether the list of keys is there. */
  get helps() {
    return this.hp.classList.contains('on');
  }
  /** Every key, over the road, until the same key or Esc. */
  help(on = !this.helps) {
    if (this.mn) return this.mn.help();
    this.hp.classList.toggle('on', on);
    this.kb.querySelector('.help:not(.level)').setAttribute('aria-expanded', on);
  }
  /** Something else is there to be read. */
  get busy() {
    return this.hint.classList.contains('on') || this.full;
  }
  /** And more than a hint in the corner. */
  get full() {
    return [this.hp, this.ad, this.ch, this.rc].some((e) => e.classList.contains('on')) || !!this.wr || !!this.card;
  }
  receipt(r) {
    this.rc.classList.toggle('on', !!r);
    if (!r) return;
    const row = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
    const { story } = r, x = (n) => '×' + n.toFixed(1).replace('.', ',');
    this.rc.innerHTML = `<span class="shut"><button aria-label="Κλείσιμο">×</button></span><h2>ΑΠΟΔΕΙΞΗ</h2><p>${esc(r.to)}</p><hr>
      ${row(r.tour ? 'Κούρσα, χωρίς τις βόλτες' : 'Κούρσα', euro(r.fare))}${r.tip ? row('Τιπ', euro(r.tip)) : ''}${r.extra ? row('Παζάρι', euro(r.extra)) : ''}${story?.sum ? row(`Ιστορίες ${x(story.times)}`, euro(story.sum)) : ''}${r.cut ? row('Ρωτήσατε τον δρόμο', '−' + euro(r.cut)) : ''}${r.bumps ? row('Τρακαρίσματα', '−' + euro(r.bumps)) : ''}${r.half ? row('Το βέλος', '−' + euro(r.half)) : ''}
      <div class="total"><span>ΣΥΝΟΛΟ</span><span>${euro(r.fare + r.tip + (r.extra || 0) + (story?.sum || 0) - r.cut - (r.bumps || 0) - r.half)}</span></div>
      <p class="stars" aria-label="${r.stars} στα 5">${'★'.repeat(Math.floor(r.stars))}${r.stars % 1 ? '½' : ''}</p>
      ${r.rank ? `<p class="rank"><b>${r.rank.el}</b><br>${r.rank.what}</p>` : ''}${story?.el ? `<div class="tale"><b>«${esc(story.el)}»</b>${story.remark ? `<i>${esc(story.remark)}</i>` : ''}</div>` : r.remark ? `<div class="tale"><b>«${esc(r.remark)}»</b></div>` : ''}
      ${!r.rank && r.next?.fares === 1 ? `<p class="next">Μία καλή κούρσα ακόμη για «${r.next.el}»</p>` : ''}${r.deal ? `<p class="charge deal">Δύο ώρες στο τιμόνι. Πάσο ${r.deal.days} ημερών για εσάς: <b>${r.deal.price}</b> αντί για ${r.deal.was}. <button>${cap('lb', 'Enter')}Δείτε το</button></p>` : r.pass ? `<p class="charge">Η κουβέντα χρεώνεται χωριστά. <button>${cap('lb', 'Enter')}Πάσο από ${r.pass}</button></p>` : ''}${r.sends ? `<button><kbd>P</kbd>${r.sends === 'clip' ? 'Στείλτε το βίντεο της κούρσας' : 'Στείλτε την σε φίλο'}</button>` : ''}`;
    const b = this.rc.querySelector(':scope > button'), pass = this.rc.querySelector('.charge button');
    if (b) b.onclick = () => (b.blur(), this.onSend?.());
    if (b) this.onSoon?.(r.sends === 'clip');
    this.rc.querySelector('.shut button').onclick = () => this.receipt(null); // on a phone it lies over the middle of the street
    if (pass) pass.onclick = () => this.onShop?.([pass, 'receipt']);
  }

  /** They have pressed the receipt's button, and what opens its page is still on its way: the button says so, and the receipt does not go away (fares.js). */
  loads(on) {
    this.awaits = on;
    const b = this.rc.querySelector(':scope > button');
    if (!b || b.disabled === on) return;
    b.disabled = on;
    if (on) (b.says = b.lastChild.textContent), (b.lastChild.textContent = 'Φορτώνεται…');
    else b.lastChild.textContent = b.says;
  }

  /** The first page. was: the shift to go back to, or null. start(again). */
  menu(start, was) {
    this.mn = new Menu(this, (again) => ((this.mn = null), start(again)), was);
  }
  progress(p) {
    this.mn?.progress(p);
  }
  ready() {
    this.readyAt ??= Math.round(performance.now());
    this.mn?.ready();
  }
  slow(on) {
    this.mn?.slow(on);
  }
  /** The microphone gives no sound: a card with room for the bar that shows it. Null when it is over. shut: they close it themselves. out: the way to another browser that may have it, and whether their pass goes along. no: why this one gives none at all. */
  deaf(shut, out, no) {
    this.df?.remove();
    this.df = null;
    if (!shut) return;
    this.df = el('div', 'deaf', `<button aria-label="Κλείσιμο">×</button><b>Το μικρόφωνο ${no ? 'είναι κλειστό' : 'δεν δίνει ήχο'}</b><div></div><p></p>`);
    const says = this.df.lastChild;
    says.textContent = no || (document.body.classList.contains('touch') ? 'Αν έχετε ακουστικά ή αυτοκίνητο στο Bluetooth, αποσυνδέστε τα.' : 'Δείτε αν είναι κλειστό, στο ίδιο, στο πληκτρολόγιο ή στις ρυθμίσεις ήχου.');
    if (out && !no) says.append(` Αλλιώς ανοίξτε το παιχνίδι ${out.name}${out.code ? ', το πάσο σας έρχεται μαζί' : ''}.`);
    if (out) (this.df.appendChild(el('button', 'chrome', `Άνοιγμα ${out.name}${no ? ', με το πάσο σας' : ''}`)).onclick = () => (this.onUse?.('to browser'), leave(out, (how) => (says.textContent = how))));
    this.df.firstChild.onclick = () => (shut(), this.deaf(null));
    document.pointerLockElement && document.exitPointerLock(); // the mouse is needed here
    this.root.append(this.df);
    return this.df.children[2];
  }
  /** The game cannot go on. why: too much for the machine, not even the lightest way, or no 3D graphics at all or a browser that hides what the card can do, or no city. */
  broken(why = 'much') {
    // The page may be loaded again as often as one likes, it stays without the card until the whole browser starts anew: on 25 Dec 2026 somebody tried twelve times in ten minutes
    const how = why === 'flat' && SYSTEM, b = el('div', 'broken', how ? FLAT(how) : `<p>${BROKEN[why]}</p><button class="go">Ξανά</button>`), press = b.querySelector('button');
    if (press) press.onclick = how ? async () => (press.lastChild.textContent = (await navigator.clipboard?.writeText(how).then(() => true, () => false)) ? 'Αντιγράφηκε' : 'Γράψτε την εσείς') : () => location.reload();
    this.root.append(b);
  }
  /** The same for a while, and no button: it goes on by itself, and until then a new page would not have them either. why: spent while the page loads, lost in the middle of a shift, or nothing once that is over. */
  waits(why) {
    this.wt?.remove();
    this.wt = why && el('div', 'broken', `<p>${BROKEN[why]}</p>`);
    if (why) this.root.append(this.wt);
  }
}

export const SMALL = 0.17, TINY = 0.05; // pixels to a metre: with fewer the map has no side streets, and with fewer than that only the avenues and the main streets
/** The streets of a part of the city on paper, with the names that have room there. view: { x, z, k } its middle and how many pixels a metre gets. known: streets in red. shut: closed ones. taken: where
    no name should stand, [x, y, how far around it] in pixels, for a place that is given as { X, Z }. Returns where a place is on it: { X(x), Z(z) }. Also at the end of a film of a ride (src/clip/paint.js). */
export function chart(g, nav, { x, z, k }, [W, H], { sea, known = [], shut = [], taken = () => [] }) {
  g.fillStyle = '#efe6cf';
  g.fillRect(0, 0, W, H);
  const X = (a) => (a - x) * k + W / 2, Z = (b) => (b - z) * k + H / 2;
  if (sea) {
    g.beginPath();
    for (const ring of sea) for (let i = 0; i < ring.length; i += 2) i ? g.lineTo(X(ring[i]), Z(ring[i + 1])) : g.moveTo(X(ring[i]), Z(ring[i + 1]));
    g.fillStyle = '#c9dbd9';
    g.fill('evenodd');
    g.strokeStyle = '#93b3b3';
    g.lineWidth = 1.2;
    g.stroke();
  }
  g.beginPath();
  nav.boundary.forEach(([a, b], i) => (i ? g.lineTo(X(a), Z(b)) : g.moveTo(X(a), Z(b))));
  g.closePath();
  g.fillStyle = '#f7f1e1';
  g.fill();
  g.strokeStyle = '#b06a5a';
  g.setLineDash([9, 5]);
  g.lineWidth = 1.5;
  g.stroke();
  g.setLineDash([]);
  g.lineJoin = g.lineCap = 'round';
  const max = k > 0.55 ? 6 : k > SMALL ? 5 : k > TINY ? 4 : 3;
  const seen = (e) => e.pts.some(([a, b]) => X(a) > -80 && X(a) < W + 80 && Z(b) > -80 && Z(b) < H + 80);
  const list = nav.edges.filter((e) => e && e.cls < max && seen(e)).sort((a, b) => b.cls - a.cls);
  const width = (e) => Math.max([5.5, 5, 3.8, 2.8, 1.1, 0.8, 0.6][e.cls], e.hw * 2 * k * 0.8);
  for (const pass of [0, 1])
    for (const e of list) {
      if (!pass && e.cls > 3) continue;
      g.beginPath();
      e.pts.forEach(([a, b], i) => (i ? g.lineTo(X(a), Z(b)) : g.moveTo(X(a), Z(b))));
      g.lineWidth = width(e) + (pass ? 0 : 1.6);
      g.strokeStyle = pass ? ['#e2934a', '#eeb055', '#f5d27a', '#fffbe9', '#cfc4a8', '#d8cfb8', '#ddd5c0'][e.cls] : '#a58e63';
      g.stroke();
    }
  // where they have driven, as far as the last passenger who paid
  g.strokeStyle = '#c8261b';
  g.lineWidth = Math.max(2.4, Math.min(4.5, k * 7));
  for (const e of known) {
    if (!e || !seen(e)) continue;
    g.beginPath(); // for each street: a line with thousands of corners has stopped Safari (WebKit bug 231157)
    e.pts.forEach(([a, b], i) => (i ? g.lineTo(X(a), Z(b)) : g.moveTo(X(a), Z(b))));
    g.stroke();
  }
  // closed streets, as they are on a real one: red and white, with the reason
  for (const o of shut) for (const [ink, dash, more] of [['#b3261e', [], 3], ['#fff', [7, 9], 0]]) {
    g.beginPath();
    for (const { e, dir } of o.way) (dir > 0 ? e.pts : [...e.pts].reverse()).forEach(([a, b]) => g.lineTo(X(a), Z(b)));
    g.strokeStyle = ink;
    g.lineCap = 'butt';
    g.setLineDash(dash);
    g.lineWidth = Math.max(5, width(o.way[0].e)) + more;
    g.stroke();
    g.setLineDash([]);
  }
  // street names along their longest visible piece, important ones first
  const best = new Map();
  for (const e of list) if (e.name && (e.cls < 4 || k > 0.32)) {
    const b = best.get(e.name);
    if (!b || e.len > b.len) best.set(e.name, e);
  }
  const boxes = taken({ X, Z });
  for (const { mid, title } of shut) boxes.push([X(mid.x), Z(mid.z) - 24, title.length * 4.5]); // see below
  const free = (cx, cy, r) => boxes.every((b) => Math.hypot(b[0] - cx, b[1] - cy) > b[2] + r) && boxes.push([cx, cy, r]);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 13px ${FONT}`;
  for (const f of nav.places.famous) {
    const a = X(f[5] / 10), b = Z(f[6] / 10), t = signed(f[0]), w = g.measureText(t).width;
    if (a < 0 || a > W || b < 0 || b > H || !free(a, b, w * 0.42)) continue;
    g.fillStyle = '#a02c22';
    g.beginPath();
    g.arc(a, b, 3.4, 0, 7);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#f7f1e1';
    g.strokeText(t, a, b - 11);
    g.fillText(t, a, b - 11);
  }
  g.font = `600 11.5px ${FONT}`;
  for (const e of [...best.values()].sort((a, b) => a.cls - b.cls || b.len - a.len)) {
    const [mx, mz, dx, dz] = nav.at(e, e.len / 2, 1), a = X(mx), b = Z(mz), t = nav.names[e.name][0], w = g.measureText(t).width;
    if (a < 10 || a > W - 10 || b < 10 || b > H - 10 || !free(a, b, w * 0.42)) continue;
    let r = Math.atan2(dz, dx);
    if (Math.abs(r) > Math.PI / 2) r += Math.PI;
    g.save();
    g.translate(a, b);
    g.rotate(r);
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(247,241,225,.85)';
    g.strokeText(t, 0, 0);
    g.fillStyle = '#3d3423';
    g.fillText(t, 0, 0);
    g.restore();
  }
  return { X, Z };
}
/** The cab, larger than life, the way it is standing. */
function cab(g, a, b, h, size = 1) {
  g.save();
  g.translate(a, b);
  g.scale(size, size);
  g.fillStyle = 'rgba(218,46,28,.18)';
  g.beginPath();
  g.arc(0, 0, 46, 0, 7);
  g.fill();
  g.rotate(h);
  g.fillStyle = '#da2e1c';
  g.strokeStyle = '#fff';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(21, 0), g.lineTo(-13, 14), g.lineTo(-7, 0), g.lineTo(-13, -14);
  g.closePath();
  g.stroke();
  g.fill();
  g.restore();
}
/** Where it has been folded. */
export function folds(g, W, H) {
  for (let i = 1; i < 6; i++) {
    const fx = (W * i) / 6, gr = g.createLinearGradient(fx - 14, 0, fx + 14, 0);
    gr.addColorStop(0, 'rgba(90,70,30,0)');
    gr.addColorStop(0.5, `rgba(90,70,30,${i % 2 ? 0.16 : 0.09})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(fx - 14, 0, 28, H);
  }
}

/** A cab as it is drawn on a map, in the colours of its city, and what is written on it. */
export const PLATE = CITY.poster ?? { cab: '#ffc400', ink: '#16150f' };

const TOLD = '#1b3f94', PEN = '#1d3fae', TAP = 7, FINGER = 24; // what is written on it, and in pixels: how far a tap may slip, and how exact it is
/** Pixels to a metre: nobody can take the map further away than that. All of it fits on a screen then. */
export const LEAST = 0.02;
/** Computers and iPhones draw it without the graphics card (that is what the word does): all the streets at once can stop an Intel card for seconds, and then Windows takes the picture of the game away. On 25 Dec 2026 that had
    happened just after the map was opened in 10 of 11 cases, and a day later on iPhones in 4 of 5. Their browser draws every canvas and the game in one process, so what stops that takes the game's graphics too. */
const WITHOUT = { willReadFrequently: !TOUCH || APPLE };
/** A fold-out paper map. It shows where the others are, and the two ends of a ride. Where you are it says only once, when a shift begins.
    from: { x, z, el }, mark: { x, z, el } where the passenger goes, here: { x, z, h } you, as long as the first page is open. */
export class PaperMap {
  /** car: whose map it is. The one in /admin is nobody's. */
  constructor(root, nav, pieces, car) {
    this.nav = nav;
    this.pieces = pieces; // who has the whole map, as the one in /admin does, has none
    this.car = car;
    this.c = el('canvas', 'map');
    this.g = this.c.getContext('2d', WITHOUT);
    this.spot = el('div', 'spot', '<p></p><b></b><p></p><button>Πάμε</button>');
    this.spot.setAttribute('role', 'dialog');
    this.shut = el('button', 'fold', `✕ Κλείσιμο${cap('b', 'M')}`);
    // at the touch: with another finger on the pedals phones never make a click of it
    for (const b of [this.spot.lastChild, this.shut]) b.onclick = b.onpointerdown = () => this.toggle(false);
    root.append(this.c, this.spot, this.shut);
    this.view = null;
    this.cabsAt = 0;
    this.guide = null; // the GPS, for whoever has bought one: see game/gps.js
    let tap = null; // where a finger went down that has not moved since
    const down = (this.fingers = new Map()); // or the mouse
    const grip = () => {
      const [a, b = a] = [...down.values()];
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1])];
    };
    this.c.addEventListener('pointerdown', (e) => (down.set(e.pointerId, [e.clientX, e.clientY]), (tap = down.size > 1 ? null : [e.clientX, e.clientY]), hold(this.c, e)));
    this.c.addEventListener('pointerup', (e) => tap && down.has(e.pointerId) && this.pin(e.clientX, e.clientY));
    this.c.addEventListener('pointermove', (e) => {
      if (!down.has(e.pointerId)) return;
      if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > TAP) tap = null;
      const [x, y, far] = grip();
      down.set(e.pointerId, [e.clientX, e.clientY]);
      const [u, v, now] = grip(), { view } = this, box = this.c.getBoundingClientRect(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      // what was under the fingers stays under them
      const wx = view.x + (x - cx) / view.k, wz = view.z + (y - cy) / view.k;
      if (far > 20 && now > 20) view.k = Math.min(1.6, Math.max(LEAST, (view.k * now) / far));
      view.x = wx - (u - cx) / view.k;
      view.z = wz - (v - cy) / view.k;
      this.moved();
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) this.c.addEventListener(n, (e) => down.delete(e.pointerId));
    this.c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom(Math.exp(-e.deltaY * 0.0014), e);
      this.moved();
    }, { passive: false });
  }
  /** So many times as large. */
  zoom(by) {
    this.view.k = Math.min(1.6, Math.max(LEAST, this.view.k * by));
  }
  toggle(on = !this.open) {
    this.open = on;
    this.rested = false; // see free
    this.fingers.clear();
    clearTimeout(this.later);
    this.c.classList.toggle('on', on);
    if (this.pieces) this.pieces.ms = on ? 8 : 2; // who looks at the map waits for its streets, and does not drive
    if (!on && this.here) (this.here = null), this.spot.classList.remove('on');
    if (!on) return;
    if (this.pinned?.el) this.pinned = null; // that no street goes there they have read
    if (this.car && !this.mark) this.turn();
    this.view ??= this.mark ? this.both() : { ...this.part, k: Math.min(innerWidth, innerHeight) / 6200 };
    this.draw();
    this.onOpen?.();
  }
  /** With the sticks of a controller. x and y: pixels over the paper. by: so many times as large. */
  push(x, y, by) {
    this.view.x += x / this.view.k;
    this.view.z += y / this.view.k;
    this.zoom(by);
    this.moved();
  }
  /** Without a ride it opens on the part of the city they are in. As long as they stay in it, it stays as they left it. */
  turn() {
    const { part: was } = this, part = (this.part = partOf(this.car, CITY.heart));
    if (!this.here && was && (part.x !== was.x || part.z !== was.z)) this.view = null;
  }
  /** Whoever steps on the gas, or steers, has seen enough of the map. What was already held down when it opened does not count. */
  free(driving) {
    if (!driving) this.rested = true;
    else if (this.rested) this.toggle(false);
  }
  /** Dragged or resized. Drawing all the streets takes a phone a tenth of a second: until the fingers rest, the paper moves as it is. */
  moved() {
    if (this.asked) return;
    this.asked = requestAnimationFrame(() => {
      this.asked = 0;
      if (!this.open) return;
      clearTimeout(this.later);
      if (this.cost < 10) return this.draw();
      this.over();
      this.later = setTimeout(() => this.draw(), 140);
    });
  }
  /** A tap on the paper. With a GPS and nobody in the back that is where it leads to, and a tap on the pin takes it out again. */
  pin(u, v) {
    const { guide, view } = this, box = this.c.getBoundingClientRect(), x = view.x + (u - box.x - box.width / 2) / view.k, z = view.z + (v - box.y - box.height / 2) / view.k;
    if (!guide?.free) return;
    if (guide.goal && Math.hypot(guide.goal.px - x, guide.goal.pz - z) * view.k < FINGER) return guide.clear(), this.draw();
    const mine = (this.pinned = { x, z, el: '' }); // at once: its streets may take a while
    this.draw();
    void guide.set(x, z, FINGER / view.k).then((ok) => {
      if (this.pinned !== mine) return;
      this.pinned = ok ? null : { x, z, el: 'Εκεί δεν πάει δρόμος' };
      if (this.open) this.draw();
    });
  }
  about({ x, z }) {
    return { x, z, k: Math.max(0.24, Math.min(innerWidth, innerHeight) / 2600) };
  }
  /** Sends for the streets of a part of it. The promise says whether any have come. */
  async fetch({ x, z, k }) {
    if (!this.pieces) return false;
    const { nav } = this, was = nav.grown, W = this.c.clientWidth || innerWidth * 0.86, H = this.c.clientHeight || innerHeight * 0.86;
    return this.pieces.hold('map', [{ x, z, w: W / 2 / k, h: H / 2 / k, wide: 60, ...(k > SMALL && { side: 60 }) }]).catch(() => {}).then(() => nav.grown !== was); // also when one square does not come
  }
  /** The sea comes the first time that the map is drawn. */
  async shore() {
    const { SEA } = await (this.coming ??= CITY.coast()).catch(() => ({ SEA: (this.coming = null) })); // the next time it is drawn it tries again
    if (!SEA || this.sea) return;
    this.sea = SEA;
    if (this.open) this.draw();
  }
  /** Where the shift began, unless there is a ride on it already. */
  start({ x, z, h }) {
    this.from ||= { x, z, h, el: 'Ξεκινήσατε εδώ' };
  }
  /** The first thing of a shift: the map lies open and says where the cab stands. */
  begin(here, [head, place, more]) {
    this.here = here;
    this.start(here);
    const [a, b, c, go] = this.spot.children;
    (a.textContent = head), (b.textContent = place), (c.textContent = more);
    this.spot.classList.add('on');
    this.view = this.about(here);
    this.toggle(true);
    go.focus({ preventScroll: true });
  }
  /** A ride: its two ends. The next time the map opens, both are on it. */
  ride(from, mark) {
    Object.assign(this, { from: from && { ...from, el: 'Αφετηρία' }, mark: mark && { ...mark, el: 'Προορισμός' } });
    if (mark) this.view = null, from && void this.fetch(this.both());
    if (this.open) this.toggle(true);
  }
  both() {
    const { from: a, mark: b } = this, W = (this.c.clientWidth || innerWidth * 0.86) - 150, H = (this.c.clientHeight || innerHeight * 0.86) - 150;
    const k = Math.min(0.7, Math.max(LEAST, Math.min(W / Math.abs(a.x - b.x || 1), H / Math.abs(a.z - b.z || 1))));
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 - 28 / k, k }; // a little lower than the middle: the button that closes the map is at the top
  }
  /** A word on the map that has to be read before the street names around it. */
  label(g, t, a, b, ink) {
    g.font = `800 15px ${FONT}`;
    const w = g.measureText(t).width + 18;
    g.fillStyle = ink;
    g.beginPath();
    g.roundRect(a - w / 2, b - 13, w, 26, 4);
    g.fill();
    g.fillStyle = '#fff';
    g.fillText(t, a, b + 1);
  }
  /** What a colleague has told of on the wireless, where it is: see server/reports.ts. */
  tells({ what, licence }, a, b) {
    const { g } = this;
    (g.fillStyle = TOLD), (g.strokeStyle = '#fff'), (g.lineWidth = 3);
    g.beginPath(), g.arc(a, b, 8, 0, 7), g.fill(), g.stroke();
    this.label(g, `${what === 'check' ? 'Μπλόκο' : 'Κίνηση'} · ταξί ${licence}`, a, b - 27, TOLD);
  }
  /** The other players' cabs, a few times a second while the map is open. */
  update(cabs) {
    const now = performance.now();
    if (!this.open || now - this.cabsAt < 300) return;
    this.cabsAt = now;
    this.cabs = cabs;
    if (this.turned !== this.nav.shut.turn || this.led !== this.guide?.routes) this.draw(); // a street has closed or opened meanwhile, or the GPS has another way
    this.over();
  }
  over() {
    const { g } = this, { x, z, k } = this.view, W = this.c.width / this.pr, H = this.c.height / this.pr, { drawn } = this, by = k / drawn.k;
    if (x !== drawn.x || z !== drawn.z || k !== drawn.k) (g.fillStyle = '#efe6cf'), g.fillRect(0, 0, W, H);
    g.drawImage(this.paper, (drawn.x - x) * k + (W / 2) * (1 - by), (drawn.z - z) * k + (H / 2) * (1 - by), W * by, H * by);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const m of this.marks || []) if (m.what !== 'closed') this.tells(m, (m.x - x) * k + W / 2, (m.z - z) * k + H / 2); // a closed street is on it already
    g.font = `800 13px ${FONT}`;
    for (const c of this.cabs?.values() || []) {
      const a = (c.x - x) * k + W / 2, b = (c.z - z) * k + H / 2;
      g.fillStyle = PLATE.cab;
      g.strokeStyle = '#16150f';
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(a - 13, b - 10, 26, 20, 5);
      g.fill();
      g.stroke();
      g.fillStyle = PLATE.ink;
      g.fillText(c.licence, a, b + 1);
    }
    if (this.guide && !this.here) cab(g, (this.car.x - x) * k + W / 2, (this.car.z - z) * k + H / 2, this.car.h, 0.7); // it knows where it is
  }
  /** What the GPS has in mind, in pen: the way, and the pin that the driver has put there. */
  way(g, X, Z) {
    const { guide } = this, line = guide.line(), pin = this.pinned || (guide.goal && { x: guide.goal.px, z: guide.goal.pz, el: guide.goal.street });
    g.strokeStyle = PEN;
    g.lineWidth = 4.5;
    g.globalAlpha = 0.8;
    g.beginPath();
    for (let i = 0; i < line.length; i += 2) g.lineTo(X(line[i]), Z(line[i + 1]));
    g.stroke();
    g.globalAlpha = 1;
    if (!pin || !guide.free) return;
    const a = X(pin.x), b = Z(pin.z);
    g.beginPath(), g.moveTo(a, b), g.lineTo(a, b - 24), g.stroke();
    g.fillStyle = PEN;
    g.beginPath(), g.arc(a, b - 28, 9, 0, 7), g.fill();
    g.fillStyle = '#fff';
    g.beginPath(), g.arc(a - 2.5, b - 31, 2.6, 0, 7), g.fill();
    if (pin.el) this.label(g, pin.el, a, b - 54, PEN);
  }
  draw() {
    const began = performance.now(), pr = (this.pr = Math.min(devicePixelRatio, 2)), W = this.c.clientWidth || innerWidth * 0.86, H = this.c.clientHeight || innerHeight * 0.86;
    this.c.width = W * pr;
    this.c.height = H * pr;
    const { g } = this, { x, z, k } = this.view;
    g.scale(pr, pr);
    if (!this.sea) void this.shore();
    this.turned = this.nav.shut.turn;
    const { X, Z } = chart(g, this.nav, this.view, [W, H], { sea: this.sea, known: [...this.known.on.values()], shut: this.nav.shut.on });
    for (const { mid, title } of this.nav.shut.on) this.label(g, title, X(mid.x), Z(mid.z) - 24, '#b3261e');
    this.led = this.guide?.routes;
    if (this.guide) this.way(g, X, Z);
    if (this.mark) {
      // the passenger circles the place in pen
      const a = X(this.mark.x), b = Z(this.mark.z);
      g.strokeStyle = PEN;
      g.lineWidth = 3;
      g.beginPath();
      for (let i = 0; i <= 44; i++) {
        const t = (i / 44) * 7.1, q = 20 + Math.sin(t * 1.7) * 1.6 + i * 0.09;
        g.lineTo(a + Math.cos(t) * q * 1.12, b + Math.sin(t) * q);
      }
      g.stroke();
      this.label(g, this.mark.el, a, b - 42, PEN);
    }
    if (this.from && !this.here && (this.mark || !this.guide)) {
      const a = X(this.from.x), b = Z(this.from.z), under = this.mark && Math.abs(X(this.mark.x) - a) < 130 && Math.abs(Z(this.mark.z) - b) < 80; // two ends close together
      g.fillStyle = '#fff';
      g.strokeStyle = '#16150f';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(a, b, 7.5, 0, 7);
      g.fill();
      g.stroke();
      this.label(g, this.from.el, a, b + (under ? 30 : -28), '#16150f');
    }
    if (this.here) {
      const a = X(this.here.x), b = Z(this.here.z);
      cab(g, a, b, this.here.h);
      this.label(g, 'Είστε εδώ', a, b + 38, '#da2e1c'); // below: the name of the place is above
    }
    folds(g, W, H);
    g.fillStyle = 'rgba(61,52,35,.7)';
    g.textAlign = 'left';
    g.font = `500 12px ${FONT}`;
    g.fillText('© OpenStreetMap contributors', 16, H - 16);
    // on a touch screen the pedals stand over the lower edge, so it is said under the button that closes the map
    const touch = document.body.classList.contains('touch'), say = (t, low, colour) => {
      g.font = `700 14px ${FONT}`;
      g.lineWidth = 6;
      g.strokeStyle = '#f7f1e1';
      g.strokeText(t, 16, low);
      g.fillStyle = colour;
      g.fillText(t, 16, low);
    };
    if (this.guide?.free && !this.guide.goal && !this.pinned) say('Πατήστε όπου θέλετε να σας πάει το GPS', touch ? 108 : H - 59, PEN);
    // many wait for themselves to show up on it, because the others do. Whoever looks at the one in /admin is not on it
    if (this.car && !this.guide && !this.here) say('Ο χάρτης δεν δείχνει πού είστε', touch ? 108 : H - 59, '#16150f');
    if (this.known.on.size && this.known.ready) {
      const { n, of } = this.known;
      const many = n === 1 ? 'ένας δρόμος' : `${n} δρόμοι`;
      const says = touch ? `Με κόκκινο, όσα ξέρετε: ${many}` : `Με κόκκινο, όπου έχετε οδηγήσει: ${many} από τους ${of.toLocaleString('el')}`;
      say(says, touch ? 84 : H - 37, '#b3261e');
    }
    // the map stays as it is until it is moved; the cabs on top of it do not
    const { paper } = (this.paper ??= document.createElement('canvas'), this);
    paper.width = this.c.width;
    paper.height = this.c.height;
    paper.getContext('2d', WITHOUT).drawImage(this.c, 0, 0);
    this.drawn = { x, z, k };
    void this.fetch(this.view).then((more) => more && this.open && this.draw());
    this.cost = performance.now() - began;
    this.over();
  }
}
