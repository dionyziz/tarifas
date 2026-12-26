// The graphics: what is on now, on a small button, and behind it a short list to choose from. Left alone, the game finds the best level by itself and says which one that is.
import { CHOICES, LEVEL, byCard, chosen } from '../level.js';
import { el } from './bits.js';
import { TOUCH } from './touch.js';

const PHONE = CHOICES[0] === 'phone';
/** What the levels are called here: the best one of a phone is less than half of what a computer gets, and still its best. */
const NAMES = PHONE ? { phone: 'Υψηλά', light: 'Μεσαία', least: 'Χαμηλά' } : { ultra: 'Πολύ υψηλά', high: 'Υψηλά', medium: 'Μεσαία', low: 'Χαμηλά', light: 'Πολύ χαμηλά', least: 'Ελάχιστα' };
export const name = (level) => NAMES[level] ?? (PHONE ? 'Πολύ χαμηλά' : 'Ελάχιστα'), small = (level) => name(level).toLocaleLowerCase('el');

/** A graphics card as its owner knows it, out of all that the browser says about it. */
export function plain(card = '') {
  if (/SwiftShader|llvmpipe|Basic Render/.test(card)) return ''; // none at all
  const [, maker, inside] = /^ANGLE \(([^,]*), (.*)\)$/.exec(card) || [];
  return (inside ?? card)
    .replace(/^.*Renderer: /, '').replace(/^Mesa /, '')
    .replace(/,? ?(\(0x\w+\)|Direct3D.*|D3D\d.*|Unspecified Version|OpenGL.*|Vulkan.*|or similar).*$/, '').replace(/\/PCIe.*$/, '')
    .replace(/ ?\((R|TM)\)|(?<=Radeon)T\b/g, '').replace(/ +\([A-Z\d -]+\)$/, '').replace(/ GPU$/, (gpu) => (maker === 'NVIDIA' || /Laptop/.test(card) ? '' : gpu)).replace(/^(\w+) \1\b/, '$1').trim();
}
/** Laptops with a second, stronger card: Chrome on Windows takes the first one, whatever a page asks for, and only Windows can change that. */
const second = (card) => !PHONE && /Win/.test(navigator.platform) && /Intel|AMD|Radeon/.test(card) && /low|medium/.test(byCard(card));

export class Graphics {
  /** root: where the list goes. choose(level): what happens then, null for the best that is found. details(): shows all the rest (tech.js), once the game is there. */
  constructor(root, choose) {
    Object.assign(this, { root, choose, buttons: [], e: null, card: '', details: null });
  }
  /** What there is on the screen: { level, share: of all the pixels that it could have, from 0 to 1, fps }. The game puts its own here once it draws. */
  now() {
    return { level: LEVEL };
  }
  /** One of the buttons for it. short: only what is on, for the street and the map. */
  button(cls, short) {
    const b = el('button', cls);
    b.setAttribute('aria-expanded', false);
    b.onclick = (e) => (b.blur(), this.open(this.e?.from === b ? null : b, !e.detail));
    this.buttons.push({ b, short });
    this.says();
    return b;
  }
  /** What stands on them. */
  says() {
    const { level } = this.now(), what = small(level);
    for (const { b, short } of this.buttons) {
      const text = short ? `Γραφικά: ${what}` : `Γραφικά: ${chosen ? name(level) : `Αυτόματα (${what})`}`;
      if (b.textContent !== text) b.textContent = text;
    }
  }
  /** from: the button it grows out of, or null to close it. keys: they came with the keyboard. */
  open(from, keys) {
    this.shut?.abort();
    this.e?.remove();
    this.e = null;
    for (const { b } of this.buttons) b.setAttribute('aria-expanded', b === from);
    if (!from) return;
    const e = (this.e = el('div', 'graphics')), { signal } = (this.shut = new AbortController());
    e.from = from;
    e.setAttribute('role', 'dialog');
    e.setAttribute('aria-label', 'Γραφικά');
    const { short } = this.buttons.find((o) => o.b === from);
    e.innerHTML = [null, ...CHOICES].map((l) => `<button aria-pressed="${l === chosen}"><b>${l ? name(l) : 'Αυτόματα'}</b>${l ? '' : '<em>προτείνεται</em><i></i>'}</button>`).join('') + `<p><span></span>${short && this.details ? '<button>Λεπτομέρειες</button>' : ''}</p>`
      + (second(this.card) ? '<p>Έχει ο υπολογιστής και δεύτερη κάρτα γραφικών; Στα Windows, στις Ρυθμίσεις, Οθόνη, Γραφικά, δώστε στον browser σας την υψηλή απόδοση.</p>' : '')
      + `<p>Η αλλαγή ξαναφορτώνει τη σελίδα.${short ? ' Η\u00a0βάρδια σας μένει.' : ''}</p>`;
    [...e.querySelectorAll(':scope > button')].forEach((b, i) => (b.onclick = () => (this.open(null), this.pick(i ? CHOICES[i - 1] : null))));
    e.querySelector('p button')?.addEventListener('click', () => (this.open(null), this.details()));
    this.root.append(e);
    const at = from.getBoundingClientRect(), { offsetWidth: w, offsetHeight: h } = e, room = 8, below = at.bottom + room + h < innerHeight - room;
    e.style.left = `${Math.max(room, Math.min(innerWidth - w - room, at.left + at.width / 2 > innerWidth / 2 ? at.right - w : at.left))}px`;
    e.style.top = `${below ? at.bottom + room : Math.max(room, at.top - room - h)}px`;
    this.tell();
    const beat = setInterval(() => this.tell(), 500);
    signal.addEventListener('abort', () => clearInterval(beat));
    if (keys) e.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
    // Esc closes this and nothing else (whole.js, sheet.js, main.js)
    addEventListener('keydown', (k) => k.key === 'Escape' && (k.preventDefault(), k.stopImmediatePropagation(), this.open(null)), { signal, capture: true });
    addEventListener('pointerdown', (p) => e.contains(p.target) || from.contains(p.target) || this.open(null), { signal, capture: true });
    addEventListener('resize', () => this.open(null), { signal });
  }
  /** What changes while it is open. */
  tell() {
    const { level, share = 1, fps } = this.now(), i = this.e.querySelector('i'), p = this.e.querySelector('p');
    i.textContent = chosen ? '' : `Τώρα: ${small(level)}${share < 0.95 ? `, ανάλυση ${Math.round(share * 100)}%` : ''}`;
    p.firstChild.textContent = [!PHONE && plain(this.card), fps && `${Math.round(fps)} fps`].filter(Boolean).join(' · ');
    p.hidden = !p.textContent;
    this.says();
  }
  pick(level) {
    if (level !== chosen) this.choose(level);
    this.says();
  }
}
/** What to say to somebody who has chosen more than the machine can do. */
export const TOO_MUCH = `Με αυτά τα γραφικά το παιχνίδι κολλάει. ${TOUCH ? 'Πατήστε' : 'Πατήστε πάνω δεξιά'} «Γραφικά» και βάλτε «Αυτόματα».`;
