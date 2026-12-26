// The radio between the drivers. Only downloaded while an admin has it switched on (licence.js), with its texts and its looks: until then
// nothing on the page knows about it.
import { NOTHING, aloud } from './aloud.js';
import { Coder, Gate, Queue, RATE, Stretch, decode } from './adpcm.js';
import { Line } from './line.js';
import { Nudge } from './nudge.js';
import { BASE } from './wire.js';
import { cap } from '../ui/bits.js';

const STORE = 'tarifas-air-2'; // { since, on }: what they chose, and which time that it was switched on this was about
const SOFT = 0.008; // seconds in which a sound comes and goes where nothing joins it: cut in the middle of a word it would click
const LOUD = 1.35; // like the passenger, or a little more: whoever speaks here is only heard once
const LONGEST = 15; // seconds at a time, as in server/city.ts
const SLOW = 12_000; // bytes that wait to go out, a second of both copies: from here on the line is kept for what the others hear
const WRONG = { attack: 'επίθεση σε άλλον παίκτη', hate: 'μίσος για ανθρώπους', filth: 'χυδαιότητες', contact: 'στοιχεία επικοινωνίας' }; // what a warning can be for (lib/moderate.ts)
const STAR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='-6 -6 112 112'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%23fffbe0'/%3E%3Cstop offset='.45' stop-color='%23ffd52e'/%3E%3Cstop offset='1' stop-color='%23f08c00'/%3E%3C/linearGradient%3E%3C/defs%3E%3Cpath d='M50 4 63.8 34.5 97 38.3 72.4 61 79 93.8 50 77.4 21 93.8 27.6 61 3 38.3 36.2 34.5Z' fill='url(%23g)' stroke='%231b1a17' stroke-width='7' stroke-linejoin='round' paint-order='stroke'/%3E%3Cpath d='M50 17 58 38 40 44 22 43 41 39Z' fill='%23fff' opacity='.8'/%3E%3C/svg%3E")`;
const LOOKS = `
.air { position: absolute; right: 22px; bottom: 34px; display: flex; align-items: stretch; gap: 6px; font-size: 15px; font-weight: 700; }
.air[hidden], .air [hidden] { display: none; }
body:not(.touch) .playing:has(> .air:not([hidden])) > .toast { bottom: 84px; } /* a message, or the car radio with its volume: above the button, never over it */
:not(.playing) > .air { visibility: hidden; }
.air button { font: inherit; color: #fff; background: var(--panel); border: 0; border-radius: 4px; padding: 9px 13px; cursor: pointer; pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none; }
.air button:hover { background: #0a0e16; }
.air .key { position: relative; overflow: hidden; display: flex; align-items: center; gap: 9px; }
.air p { display: flex; gap: 9px; margin: 0; white-space: nowrap; }
.air small { font-size: inherit; color: #ffc400; }
.air small:empty { display: none; }
.air .key::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: #6d7480; }
.air[data-now=theirs] .key { background: #ffc400; color: #16150f; }
.air[data-now=theirs] .key::before { background: #16150f; }
.air[data-now=mine] .key { background: #c8261b; }
.air[data-now=mine] .key::before { background: #fff; }
.air[data-now=mine] small { color: #fff; font-weight: 500; }
.air[data-now=shut] .key { opacity: .7; }
.air[data-now=shut] .key span { text-decoration: line-through; } /* in words it would lie over the brake of a small phone */
.air .key i { position: absolute; left: 0; bottom: 0; height: 3px; width: calc(var(--left, 0) * 100%); background: #fff; }
.air kbd { font: inherit; padding: 0 7px; border-radius: 3px; background: rgba(255,255,255,.2); }
.air:is([data-now=theirs], [data-now=mine]) .key { min-width: var(--wide, 0); } /* as wide as it was: whoever reaches for it when somebody comes on finds it, and neither ✕ nor «Σίγαση» */
.air .mute { order: -1; white-space: nowrap; }
/* there is something to tell the others, and it is worth a star (nudge.js). It covers ✕ and its own place, so that nothing else moves */
.air[data-now=lit] .key { min-width: var(--row, 0); padding-left: 52px; border-radius: 8px; color: #1b1a17; background: linear-gradient(165deg, #ffe98f, #ffc400 48%, #ffae00); box-shadow: 0 0 0 2.5px #fff6cf, 0 0 30px rgba(255,196,0,.75); animation: lit .5s cubic-bezier(.2,1.7,.4,1); }
.air[data-now=lit] .key::before { position: absolute; left: 10px; top: 50%; width: 34px; height: 34px; margin-top: -18px; border-radius: 0; background: ${STAR} center / contain no-repeat; animation: star .9s cubic-bezier(.2,1.6,.4,1); }
.air[data-now=lit] small { color: #1b1a17; font-size: 16px; font-weight: 850; }
.air[data-now=lit] kbd { background: rgba(0,0,0,.16); }
@keyframes lit { from { transform: scale(.86); } }
@media (prefers-reduced-motion: reduce) { .air[data-now=lit] .key, .air[data-now=lit] .key::before { animation: none; } }
.touch .air { right: auto; left: 24px; bottom: 100px; }
.touch .air .mute { position: absolute; left: calc(100% + 12px); height: 100%; } /* before the others it would push them away from under the thumb */
.touch .air .off { margin-left: 6px; }
@media (orientation: portrait) {
  .touch .air { bottom: 118px; } /* above the brake: whoever braked at its top used to switch this off */
  .touch .air .mute { left: 0; bottom: calc(100% + 8px); }
}
.touch .air kbd { display: none; }
.touch .air button { min-height: 44px; }
.touch .air .key { padding-block: 5px; }
.touch .air p { flex-direction: column; gap: 1px; align-items: flex-start; line-height: 1.15; } /* one below the other: beside it is the brake */
.touch .air small { font-size: 13px; }
.touch .air[data-now=lit] small { font-size: 16px; }
.touch .air[data-now=lit] .key { padding-block: 3px; } /* no higher than before: above it is the button for the passenger */
.allkeys.on ~ .air { visibility: hidden; }
.door[data-look=choice] .sign { padding: .2em .5em .24em; border-radius: 5px; background: #d3281c; color: #fff; font-size: 34px; letter-spacing: .02em; box-shadow: 0 0 60px rgba(211,40,28,.65); }
.door[data-look=choice] .says b { color: #ff8a7d; }
@media (max-height: 520px) { .door[data-look=choice] .sign { font-size: 21px; } }
/* thank you, for a word between colleagues: the one message that shines. It stands where the others do, and the next one takes its looks away (ui/hud.js) */
.toast.thanks { padding: 13px 20px 14px 86px; border-radius: 13px; color: #1b1a17; font: 650 16px/1.3 Commissioner, var(--text); text-wrap: balance; background: linear-gradient(105deg, transparent 42%, rgba(255,255,255,.9) 50%, transparent 58%) 120% 0 / 300% 100% no-repeat, linear-gradient(165deg, #ffe98f, #ffc400 48%, #ffae00); box-shadow: 0 0 0 2.5px #fff6cf, 0 0 34px rgba(255,196,0,.7), 0 8px 22px rgba(0,0,0,.4); }
.toast.thanks b { display: block; margin-top: 1px; font-size: 23px; line-height: 1.15; font-weight: 850; letter-spacing: -.01em; }
.toast.thanks::before, .toast.thanks::after { content: ''; position: absolute; left: 10px; top: 50%; width: 64px; height: 64px; margin-top: -34px; background: ${STAR} center / contain no-repeat; }
.toast.thanks::after { left: 0; width: 84px; height: 84px; margin-top: -42px; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='%23fffbe0' stroke='%23f7a600' stroke-width='1.2'%3E%3Cpath d='M12 9Q12 20 23 20Q12 20 12 31Q12 20 1 20Q12 20 12 9Z'/%3E%3Cpath d='M88 6Q88 14 96 14Q88 14 88 22Q88 14 80 14Q88 14 88 6Z'/%3E%3Cpath d='M93 70Q93 80 103 80Q93 80 93 90Q93 80 83 80Q93 80 93 70Z'/%3E%3Cpath d='M20 83Q20 90 27 90Q20 90 20 97Q20 90 13 90Q20 90 20 83Z'/%3E%3C/svg%3E"); }
.toast.thanks.on { animation: thanks .5s cubic-bezier(.2,1.7,.4,1), shine 2.4s .45s ease-in-out 2 backwards; }
.toast.thanks.on::before { animation: star .9s cubic-bezier(.2,1.6,.4,1); }
.toast.thanks.on::after { animation: twinkle 1.1s .25s ease-in-out infinite alternate backwards; }
.playing:has(.toast.thanks.on b) .stats span { color: #ffd23c; transform-origin: 0 60%; animation: lift 1.1s .5s cubic-bezier(.2,1.6,.4,1) backwards; }
@keyframes thanks { from { transform: translateY(14px) scale(.8); } }
@keyframes shine { from { background-position: 120% 0, 0 0; } to { background-position: -20% 0, 0 0; } }
@keyframes star { from { transform: rotate(-200deg) scale(0); } }
@keyframes twinkle { from { opacity: 0; transform: scale(.72) rotate(-14deg); } }
@keyframes lift { 40% { transform: scale(1.7); } }
@media (prefers-reduced-motion: reduce) { .toast.thanks.on, .toast.thanks.on::before, .toast.thanks.on::after, .playing:has(.toast.thanks.on b) .stats span { animation: none; } }
/* a strike: a sign as in the old buses, over most of the street */
.scold { position: fixed; inset: 0; z-index: 18; display: grid; place-items: center; padding: max(14px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left)); background: rgba(10,14,22,.62); }
.scold > div { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: clamp(12px, 3.4vmin, 34px); width: min(1180px, 100%); height: min(760px, 100%); padding: clamp(18px, 5vmin, 56px); border: clamp(5px, 1.1vmin, 11px) solid #fffdf4; border-radius: 20px; outline: 3px solid #16150f; background: #d3281c; color: #fff; font-family: Commissioner, "Helvetica Neue", Arial, sans-serif; text-align: center; animation: scold .22s cubic-bezier(.2,1.5,.4,1); }
.scold h2 { margin: 0; font-size: clamp(30px, min(11.4vw, 13vh), 104px); line-height: 1.06; font-weight: 800; letter-spacing: -.015em; text-wrap: balance; }
.scold p { margin: 0; max-width: 46em; font-size: clamp(14px, 2.5vmin, 21px); line-height: 1.4; font-weight: 600; text-wrap: balance; }
.scold button { min-height: 46px; padding: 10px 30px 11px; border: 0; border-radius: 5px; background: #fffdf4; color: #16150f; font: inherit; font-size: 18px; font-weight: 700; cursor: pointer; transition: opacity .2s; }
.scold button:disabled { opacity: .35; cursor: default; }
.scold button:focus-visible { outline: 3px solid #ffc400; outline-offset: 3px; }
@keyframes scold { from { transform: scale(.9); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .scold > div { animation: none; } }
.menu .ear-to button { position: relative; display: flex; align-items: center; gap: 8px; padding: 7px 13px 8px 11px; border: 0; background: rgba(10,14,22,.84); color: #fff; font-size: 14px; line-height: 1.15; font-weight: 700; white-space: nowrap; cursor: pointer; transition: background .15s, color .15s; }
.menu .ear-to button::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: #8a919d; }
.menu .ear-to button::after { content: ''; position: absolute; inset: -9px; } /* small to look at, not for a thumb */
@media (hover: hover) { .menu .ear-to button:hover { background: #0a0e16; } }
.menu .ear-to button:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
.menu .ear-to:not([data-now=off]) span::after { content: '✕'; margin-left: 9px; opacity: .8; } /* pressed again it is off */
@media (max-width: 720px), (max-height: 520px) { .menu .ear-to { display: none; } } /* where there is no room for it. In the queue one can listen all the same */
.menu .ear-to[data-now=on] button::before { background: #ffc400; }
.menu .ear-to[data-now=theirs] button { background: #ffc400; color: #16150f; }
.menu .ear-to[data-now=theirs] button::before { background: #d3281c; animation: on-air .7s ease-in-out infinite alternate; }
@keyframes on-air { to { transform: scale(1.5); } }
@media (prefers-reduced-motion: reduce) { .menu .ear-to button::before { animation: none !important; } }
`;
const READ = 1200; // milliseconds before the sign can be put away: a key or a thumb was perhaps already on its way down
/** So many seconds, in words. */
const long = (secs) => (secs > 129600 ? `${Math.round(secs / 86400)} μέρες` : secs > 5400 ? `${Math.round(secs / 3600)} ώρες` : secs > 3540 ? 'μία ώρα' : secs > 90 ? `${Math.ceil(secs / 60)} λεπτά` : 'ένα λεπτό');
/** The small line on the sign. */
export const strike = ({ kind, secs, next }) => `Για ${long(secs)} ακούτε τον ασύρματο, αλλά δεν μιλάτε. Λόγος: ${WRONG[kind]}.${next > secs ? ` Την επόμενη φορά: ${long(next)}.` : ''}`;
const saved = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE)) || {};
  } catch {
    return {};
  }
};

/** «Ακούει κανείς;» is what they ask on it. n: how many others, or null as long as the city has not said it. */
export const hearing = (n) => (n == null ? '' : n ? `${n} ${n === 1 ? 'ακούει' : 'ακούν'}` : 'κανείς άλλος');
/** What the button asks. Held upright a phone has the pedals beside it: there the street is only named if it is a short one. */
export const asks = ({ head, where }, touch) => {
  const says = `${head} ${where};`, most = !touch || innerWidth > innerHeight ? 99 : innerWidth < 360 ? 0 : 21;
  return says.length > most ? `${head};` : says;
};
/** Who speaks, in a sentence. */
export const whom = (licence) => (licence === BASE ? 'το κέντρο' : `το ταξί ${licence}`);

/** A small loudspeaker in a dashboard. */
class Speaker {
  constructor(A, to) {
    const node = (type, frequency, Q = 0.7, gain = 0) => new BiquadFilterNode(A, { type, frequency, Q, gain });
    this.A = A;
    this.to = to;
    this.queue = new Queue();
    this.playing = new Set();
    this.stretch = new Stretch(A.sampleRate);
    this.gate = new Gate();
    this.into = A.createGain();
    this.edge = new GainNode(A);
    this.edge.connect(this.into);
    const bend = new WaveShaperNode(A, { curve: Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 1.6)) });
    // evened out and kept under the ceiling, as the passenger is (audio.js): everybody has another microphone, and some whisper
    const even = new DynamicsCompressorNode(A, { threshold: -34, knee: 12, ratio: 5, attack: 0.004, release: 0.25 });
    const cap = new DynamicsCompressorNode(A, { threshold: -6, knee: 0, ratio: 20, attack: 0.001, release: 0.08 });
    this.into.connect(node('highpass', 330)).connect(even).connect(bend).connect(node('peaking', 2000, 0.9, 5)).connect(node('lowpass', 3300)).connect(cap).connect(new GainNode(A, { gain: LOUD })).connect(to);
  }
  /** When what we have so far ends. */
  get next() {
    return this.queue.end;
  }
  /** The next tenth of a second of somebody. */
  play(piece, loud = 1) {
    const x = this.stretch.more(this.gate.through(decode(piece)));
    if (!x.length) return;
    this.into.gain.setTargetAtTime(loud, this.A.currentTime, 0.04);
    const { at, first } = this.queue.put(x.length / this.A.sampleRate, this.A.currentTime);
    this.put(x, at, first);
  }
  put(x, at, first) {
    const { A, playing, edge: { gain } } = this, buffer = A.createBuffer(1, x.length, A.sampleRate), s = A.createBufferSource(), end = at + x.length / A.sampleRate;
    buffer.copyToChannel(x, 0);
    s.buffer = buffer;
    s.connect(this.edge);
    s.onended = () => playing.delete(s);
    playing.add(s);
    if (first) gain.setValueAtTime(0, at), gain.linearRampToValueAtTime(1, at + SOFT);
    else gain.cancelScheduledValues(at - SOFT); // the one before is not the last after all
    gain.setValueAtTime(1, end - SOFT), gain.linearRampToValueAtTime(0, end);
    s.start(at);
  }
  /** Somebody comes on. The last words of the one before are still heard. late: how uneven this one has been (city.ts). */
  fresh(late) {
    this.queue.fresh(late);
    this.gate.reset();
  }
  /** Not another word. */
  cut() {
    for (const s of this.playing) s.stop();
    this.playing.clear();
    this.edge.gain.cancelScheduledValues(0);
    this.queue.end = 0;
  }
  /** The noise at the end of it. */
  hiss(secs) {
    const at = Math.max(this.next, this.A.currentTime + 0.02);
    this.put(Float32Array.from({ length: secs * this.A.sampleRate }, (_, i, n = secs * this.A.sampleRate) => (Math.random() * 2 - 1) * 0.015 * (1 - i / n)), at, true);
    this.queue.end = at + secs;
  }
}

/** Only to hear it: on the menu (Ear), and in /admin (app/admin/(in)/listen.tsx). It has nothing to do with the microphone, and the city does not count them: no licence, no place in the queue. */
export class Listener {
  /** city: whose channel, if it is not that of this page. */
  constructor(city) {
    Object.assign(this, { on: false, up: false, theirs: null });
    this.line = new Line((m) => this.hear(m), (b) => this.on && this.theirs && this.A.state === 'running' && this.speaker.play(b.slice(1)), 'listen', city); // while it has to be silent nothing piles up
  }
  /** Something has changed. */
  show() {}
  /** There is no radio any more. */
  gone() {}
  turn(on, why) {
    if (on === this.on) return;
    this.on = on;
    this.up = false;
    this.theirs = null;
    this.why = why;
    aloud('ear', on);
    if (on) {
      this.A = new AudioContext(); // in the click itself, or it stays silent
      this.speaker = new Speaker(this.A, new GainNode(this.A, { gain: 0.7 })); // as loud as in the game
      this.speaker.to.connect(this.A.destination);
      this.line.join();
    } else {
      this.line.stop();
      this.A.close();
    }
    this.show();
  }
  hear(m) {
    if (m.t === 'out') return this.turn(false, 'Ακούνε ήδη πολλοί');
    if (m.t === 'set' && !m.radio) return this.turn(false), this.gone();
    if (m.t === 'up' || m.t === 'down') (this.up = m.t === 'up'), (this.theirs = null);
    if (m.t === 'air') {
      if (this.theirs && !m.licence) this.speaker.hiss(0.18);
      else if (m.licence !== this.theirs) this.speaker.fresh(m.late);
      this.theirs = m.licence;
    }
    this.show();
  }
}
export class Ear extends Listener {
  constructor(menu, record, gone) {
    super();
    this.record = record;
    this.gone = () => (this.close(), gone());
    this.css = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: LOOKS }));
    this.e = Object.assign(document.createElement('div'), { className: 'ear-to', innerHTML: '<button><span aria-live="polite"></span></button>' });
    menu.querySelector('.city').append(this.e);
    this.e.querySelector('button').onclick = () => this.turn(!this.on);
    this.show();
  }
  turn(on, why) {
    if (on && !this.on) this.record.use('air ear');
    super.turn(on, why);
  }
  close() {
    this.turn(false);
    this.e.remove(), this.css.remove();
  }
  show() {
    const { e, on } = this, b = e.firstChild, says = b.firstChild;
    const now = !on ? this.why || 'Ακούστε τον ασύρματο' : !this.up ? 'Συνδεόμαστε…' : this.theirs ? `Μιλάει ${whom(this.theirs)}` : 'Τώρα δεν μιλάει κανείς';
    e.dataset.now = !on ? 'off' : this.theirs ? 'theirs' : 'on';
    b.title = on ? 'Κλείστε τον ασύρματο' : 'Οι οδηγοί μεταξύ τους, ζωντανά';
    if (says.textContent !== now) says.textContent = now;
  }
}

export default class Wireless {
  /** seat: the Licence. since: when an admin switched it on. */
  constructor(seat, since) {
    Object.assign(this, { seat, g: seat.g, since, on: false, asked: true, sign: null, marks: null });
    this.nudge = new Nudge(this);
    const was = saved();
    if (was.since === since) (this.asked = false), (this.want = was.on);
    this.css = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: LOOKS }));
    const e = (this.e = document.createElement('div'));
    e.className = 'air';
    e.innerHTML = `<button class="key">${cap('y', 'C')}<p><span></span><small></small></p><i></i></button><button class="off" aria-label="Κλείστε τον ασύρματο">✕</button><button class="mute" hidden></button>`;
    this.g.hud.root.append(e);
    this.key = e.querySelector('.key');
    this.help = document.createElement('div');
    this.help.style.display = 'contents';
    this.help.innerHTML = `<div class="for-keys"><span><kbd>C</kbd>Ασύρματος, σας ακούν όλοι</span><span><kbd>L</kbd>Ασύρματος, ανοιχτός ή κλειστός</span></div><div class="for-pad"><span>${cap('y')}Ασύρματος, σας ακούν όλοι</span></div>`;
    this.g.hud.hp.append(this.help);
    this.life = new AbortController();
    const listen = (what, f, on = window) => on.addEventListener(what, f, { signal: this.life.signal });
    listen('keydown', (ev) => {
      if (ev.repeat || ev.target.closest?.('input, textarea') || !seat.started) return;
      if (ev.code === 'KeyC') this.press();
      if (ev.code === 'KeyL') this.turn(!this.on); // beside K, which does the same for the passenger's voice. On X, where it was, the indicator is
    });
    listen('keyup', (ev) => ev.code === 'KeyC' && this.release());
    window.addEventListener('keydown', (ev) => this.sign && ev.stopImmediatePropagation(), { signal: this.life.signal, capture: true }); // while the sign is there no key does anything in the game
    listen('blur', () => this.release());
    listen('pointerdown', (ev) => (ev.preventDefault(), (this.finger = ev.pointerId), this.press()), this.key);
    for (const up of ['pointerup', 'pointercancel']) listen(up, (ev) => ev.pointerId === this.finger && ((this.finger = null), this.release()));
    listen('contextmenu', (ev) => ev.preventDefault(), this.key);
    e.querySelector('.off').onclick = () => this.turn(false);
    e.querySelector('.mute').onclick = () => this.mute();
    this.show();
  }
  /** An admin has switched it off. */
  close() {
    this.stop();
    this.life.abort();
    for (const e of [this.e, this.css, this.help, this.sign]) e?.remove();
    this.sign = null;
    aloud('wireless', false);
    this.speaker?.into.disconnect();
    this.mark(null);
  }

  // ---- before one starts: nobody is on the air without having read this
  get page() {
    const { touch, pad } = this.g, how = pad?.on ? `κρατάτε το ${pad.names.y}` : touch ? 'κρατάτε το κουμπί του ασυρμάτου' : 'κρατάτε το C';
    return {
      sign: 'ΣΤΟΝ ΑΕΡΑ', head: 'Στον ασύρματο σας ακούνε αληθινοί άνθρωποι.',
      says: [`Όσο ${how}, <b>η φωνή σας μεταδίδεται ζωντανά</b> σε όλους τους οδηγούς της πόλης, σε όσους περιμένουν στην ουρά και σε όποιον τον ανοίξει από την αρχική σελίδα.`, 'Μη δίνετε και μη ζητάτε τηλέφωνα, διευθύνσεις ή Instagram. Δεν ξέρουμε ποιος ακούει.', `Όποιον δεν θέλετε να ακούτε τον βάζετε σε σίγαση. Τον ασύρματο τον κλείνετε εντελώς όποτε θέλετε${this.g.touch ? '' : ', με το L'}.`],
      go: 'Με ασύρματο', also: 'Χωρίς ασύρματο',
    };
  }
  choose(on) {
    this.want = on;
    this.asked = false;
    try {
      localStorage.setItem(STORE, JSON.stringify({ since: this.since, on }));
    } catch {}
  }
  /** The shift begins, or goes on after the line was cut. */
  begin() {
    if (this.asked) return this.show(); // switched on in the middle of a shift: they have to read it first
    this.tune(this.want);
  }
  /** The line was cut: the city has forgotten nothing, but it may be another one. */
  again() {
    this.stop();
    this.mark(null); // it says so itself, once it knows that we listen
    if (this.on) this.seat.line.say({ t: 'radio', on: true });
  }
  tune(on) {
    if (!on) this.stop(), this.mark(null);
    this.on = on;
    aloud('wireless', on);
    this.seat.line.say({ t: 'radio', on });
    this.show();
  }
  turn(on) {
    if (on && this.asked) return this.seat.explain();
    if (on === this.on) return;
    this.choose(on);
    this.tune(on);
    this.g.record.use(on ? 'air on' : 'air off');
    this.g.hud.toast(on ? 'Ο ασύρματος είναι ανοιχτός' : this.g.touch ? 'Ο ασύρματος έκλεισε' : 'Ο ασύρματος έκλεισε. Με L ανοίγει ξανά');
  }
  /** In the queue: only to hear, and only if they ask for it. */
  get waiting() {
    const { on, theirs } = this;
    return { button: on ? 'Κλείστε τον ασύρματο' : 'Ακούστε τον ασύρματο', live: !on ? 'Οι οδηγοί μεταξύ τους' : theirs ? `Μιλάει ${whom(theirs)}` : 'Δεν μιλάει κανείς', on: !!(on && theirs) };
  }

  // ---- what the city says
  hear(m) {
    const { hud } = this.g;
    if (m.t === 'busy') return this.drop(), this.click(0.12), hud.toast('Μιλάει άλλος. Περιμένετε να τελειώσει.', 2.2);
    if (m.t === 'quiet' && this.nudge) this.nudge.shut = performance.now() + m.secs * 1000;
    if (m.t === 'quiet') return this.drop(), m.kind ? this.scold(strike(m)) : this.sign || hud.toast(`${m.mutes ? 'Δέκα συνάδελφοι σας έβαλαν σε σίγαση' : 'Σας έκλεισαν τον ασύρματο'}${m.secs > 366 * 86400 ? '' : ` για ${long(m.secs)}`}. Ακούτε, αλλά δεν μιλάτε.`, 7);
    if (m.licence === null) {
      if (this.mine) this.drop(true);
      else if (this.theirs) this.click(0.18, this.left), this.heard();
      this.theirs = null;
      this.spoken(m.late || 0);
    } else if (this.asking && m.licence === this.seat.number) {
      this.asking = false;
      this.mine = performance.now();
      this.fine = !!m.fine;
      for (const pieces of this.kept) this.send(pieces);
      this.kept = [];
      if (this.gone) return void this.release(); // they had let go already
    } else if (m.licence !== this.seat.number || !this.seat.started) {
      if (this.asking) this.drop(); // somebody was quicker: `busy` is on its way, and makes a noise of its own
      else this.click(0.1);
      this.theirs = m.licence;
      this.speaker?.fresh(m.late);
    }
    this.show();
  }
  /** What the others hear, and for whoever writes it down the same once more in better sound, if the city asks for it and the line can take it. */
  send([piece, finer]) {
    const { line } = this.seat;
    line.send(piece);
    if ((this.fine &&= line.waiting < SLOW)) line.send(finer);
  }
  /** Over most of the screen, until they have put it away. They were driving, and now they see nothing: the cab stands at once, and stays where it is (main.js asks for `sign`). A cab that stands runs into nobody. */
  scold(text) {
    const { car, record } = this.g;
    record.use('air strike');
    void this.release();
    this.sign?.remove();
    Object.assign(car, { v: 0, side: 0, yaw: 0 });
    const e = (this.sign = Object.assign(document.createElement('div'), { className: 'scold', innerHTML: '<div role="alertdialog" aria-modal="true" aria-labelledby="scold" aria-describedby="scold-why"><h2 id="scold">Παρακαλώ να μιλάτε όμορφα στους συναδέλφους</h2><p id="scold-why"></p><button disabled>Εντάξει</button></div>' }));
    const b = e.querySelector('button');
    e.querySelector('p').textContent = text;
    b.onclick = () => (e.remove(), (this.sign = null));
    document.body.append(e);
    if (document.pointerLockElement) document.exitPointerLock(); // the mouse is needed here
    this.click(0.3);
    setTimeout(() => ((b.disabled = false), b.focus()), READ);
  }
  /** They have spoken like a colleague, says the city (lib/moderate.ts): a good word, and half a star for the ride that needs it most. */
  thanks() {
    const { fares, record } = this.g, more = fares.lift();
    this.shine('Ευχαριστούμε που μιλάτε με τους συναδέλφους ταρίφες.', more && '+½ αστέρι');
    record.note('thanks', { stars: more ? 0.5 : 0, rating: +fares.rating.toFixed(2) });
  }
  /** They were the first to tell the others of a check, a closed street or a jam, and it is true. ears: how many have heard it. */
  told({ what, ears }) {
    const { fares, record } = this.g, asked = this.nudge.star(), more = fares.lift(2);
    this.shine(`Το είπατε σε ${ears === 1 ? 'έναν συνάδελφο' : `${ears} συναδέλφους`}.`, more && '+1 αστέρι');
    record.note('told', { what, stars: more ? 1 : 0, ...(asked && { asked }), rating: +fares.rating.toFixed(2) });
  }
  shine(text, star) {
    const { hud, sound } = this.g;
    hud.toast(text, 6);
    hud.to.classList.add('thanks');
    if (star) hud.to.firstChild.append(Object.assign(document.createElement('b'), { textContent: star }));
    sound.cash();
  }
  /** What colleagues have told of, for the map. Null: nobody writes down what is said, so that it brings nothing either. */
  mark(marks) {
    this.marks = marks;
    if (this.g.map) this.g.map.marks = marks;
  }
  /** A tenth of a second of somebody. */
  sound(piece) {
    const { sound } = this.g;
    if (!this.on || !this.theirs || sound.ctx.state !== 'running') return; // after a call an iPhone waits for the next touch: until then nothing piles up, to be told all at once
    this.speaker ??= new Speaker(sound.ctx, sound.master);
    this.speaker.play(piece, sound.listening ? 0 : 1); // not into the driver's own microphone
  }
  /** Seconds of somebody that are still to be heard. */
  get left() {
    return this.speaker ? Math.max(0, this.speaker.next - this.g.sound.ctx.currentTime) : 0;
  }
  /** For the notes: how well somebody was heard ... */
  heard() {
    const { record, sound } = this.g, { holes, silent, need } = this.speaker?.queue || {};
    record.use(sound.ctx.state === 'running' ? 'air heard' : 'air unheard');
    if (holes) record.note('rough', { licence: this.theirs, holes, silent: +silent.toFixed(1), late: Math.round(need * 1000) });
  }
  /** ... and how the driver's own words got there. city: the longest pause between two pieces when they arrived. None: the line was cut before we heard. */
  spoken(city) {
    if (this.spoke) this.g.record.note('air', { ...this.spoke, city });
    this.spoke = null;
  }
  /** The noise a set makes when somebody comes on or goes. */
  click(secs, later = 0) {
    const { sound } = this.g;
    setTimeout(() => this.on && !sound.listening && sound.burst(2100, 1.1, secs, 0.12), later * 1000);
  }
  /** Asks once more: the button comes up under fingers that want something else, and most of the mutes were made by accident. */
  mute() {
    const licence = this.theirs;
    if (!licence) return;
    if (this.sure !== licence) return (this.sure = licence), this.show();
    this.seat.line.say({ t: 'mute', licence, on: true });
    this.g.others?.mute(licence);
    this.g.record.use('air mute');
    this.theirs = null;
    this.speaker?.cut();
    this.g.hud.toast(`Δεν θα ξανακούσετε το ταξί ${licence} όσο κρατάει η βάρδια του`);
    this.show();
  }

  // ---- hold to talk
  async press() {
    const { hud, fares, sound } = this.g, { talk } = fares;
    this.gone = false;
    if (this.asked) return this.seat.explain();
    if (!this.on) return this.turn(true);
    if (this.mine || this.asking || talk.state === 'listening') return;
    if (this.theirs || this.left) return this.hear({ t: 'busy' }); // their last words would go into this microphone
    if (!talk.mic.node) {
      try {
        await talk.mic.allow(sound.ctx);
      } catch (e) {
        return hud.toast(e.name === 'NotFoundError' ? 'Δεν βρέθηκε μικρόφωνο' : 'Ο ασύρματος χρειάζεται το μικρόφωνό σας. Δώστε άδεια από τις ρυθμίσεις του browser.', 7);
      }
      return hud.toast(this.g.touch ? 'Έτοιμο. Κρατήστε το κουμπί και μιλήστε' : 'Έτοιμο. Κρατήστε το C και μιλήστε');
    }
    this.asking = true;
    this.kept = [];
    const coder = new Coder(), finer = new Coder(true), out = (this.out = { secs: 0, page: 0, lost: 0 }); // seconds of sound, the longest pause between two pieces in milliseconds, and seconds that never came out of the microphone
    let from, last;
    this.top = 0; // how loud it was at its loudest
    talk.air(({ pcm, level }) => {
      if (!pcm.length) return;
      this.top = Math.max(this.top, level);
      const pieces = [coder.code(pcm), finer.code(pcm)], now = performance.now(), secs = pcm.length / (2 * RATE);
      if (last) (out.page = Math.max(out.page, Math.round(now - last))), (out.lost = +Math.max(0, (now - from) / 1000 - out.secs).toFixed(1));
      else from = now - secs * 1000;
      last = now;
      out.secs = +(out.secs + secs).toFixed(1);
      if (this.mine) this.send(pieces);
      else this.kept = [...this.kept, pieces].slice(-8);
    });
    this.seat.line.say({ t: 'talk' });
    this.g.record.use('air');
  }
  async release() {
    this.gone = true;
    if (!this.mine || this.ending) return;
    this.ending = true;
    const { talk } = this.g.fares, { mic } = talk;
    await new Promise((ok) => setTimeout(ok, 150)); // the last syllable often comes after the finger
    if (mic.node) await mic.flush();
    this.ending = false;
    if (!this.mine) return;
    this.seat.line.say({ t: 'over' });
    this.drop(true);
    if (this.top < NOTHING && this.out.secs > 0.5 && !(await talk.another())) this.g.hud.toast('Το μικρόφωνό σας δεν δίνει ήχο. Δεν σας άκουσε κανείς.', 6);
  }
  /** Off the air, whoever ended it. */
  drop(over) {
    if (!this.mine && !this.asking) return;
    if (this.mine) this.spoke = { ...this.out, ...(this.fine && { fine: true }) };
    this.mine = this.asking = false;
    this.kept = [];
    this.g.fares.talk.air(null);
    if (over) this.click(0.18);
    this.show();
  }
  stop() {
    this.drop();
    this.spoken();
    this.theirs = null;
    this.speaker?.cut();
    this.show();
  }

  /** While somebody is on the air the passenger and the radio are turned down, until the last of it has been heard. */
  hush() {
    const { sound } = this.g;
    clearTimeout(this.after);
    if (this.on && (this.mine || this.theirs)) return sound.wireless(true);
    const { left } = this;
    if (left) this.after = setTimeout(() => sound.wireless(false), left * 1000);
    else sound.wireless(false);
  }

  /** What the button says. In the queue a button of the black screen says it. «Ποιο ταξί είμαι;» is what they asked on it: whoever speaks reads there what the others read. */
  show() {
    this.hush();
    const shut = !this.on && !this.asked, { ears, number } = this.seat, lit = this.nudge?.lit, now = shut ? 'shut' : this.mine ? 'mine' : this.theirs ? 'theirs' : lit ? 'lit' : 'free', { e } = this, was = e.dataset.now, mute = e.querySelector('.mute'), off = e.querySelector('.off');
    // One thing at a time: somebody new first learns to drive. From then on it says that it is off: with only a number and «12 ακούν» on it they took it for on, and heard nothing.
    // Whoever has closed it finds it with the L key, and with thumbs there is only this button to open it again
    e.hidden = shut ? !this.g.touch : !this.on && !this.g.fares.done;
    if (now === 'lit' && was === 'free') e.style.setProperty('--row', `${e.offsetWidth}px`);
    if ((was === 'free' && now !== 'free') || (was === 'lit' && now === 'mine')) e.style.setProperty('--wide', `${this.key.offsetWidth}px`);
    if (was === 'lit') this.grown = true;
    if (now === 'free' && this.grown) (this.grown = false), (off.disabled = true), setTimeout(() => (off.disabled = false), READ); // it comes back where the button was a moment ago, and perhaps a thumb is on its way there
    e.dataset.now = now;
    this.key.querySelector('span').textContent = { mine: `Είστε το ταξί ${number}`, theirs: this.theirs === BASE ? BASE : `Ταξί ${this.theirs}`, free: 'Ασύρματος', shut: 'Ασύρματος', lit: lit && asks(lit, this.g.touch) }[now];
    this.key.querySelector('small').textContent = now === 'lit' ? (this.g.fares.lacks ? 'Πείτε το: +1 αστέρι' : 'Πείτε το στους άλλους') : now === 'free' ? [this.on ? number && `ταξί ${number}` : 'κλειστός', (this.on || ears) && hearing(ears)].filter(Boolean).join(' · ') : now === 'mine' ? (ears ? `σας ${ears === 1 ? 'ακούει' : 'ακούν'} ${ears}` : 'στον αέρα') : '';
    this.key.ariaLabel = shut ? 'Ανοίξτε τον ασύρματο' : null;
    off.hidden = this.asked || shut || now === 'mine' || now === 'lit';
    mute.hidden = now !== 'theirs' || this.theirs === BASE;
    if (this.sure !== this.theirs) this.sure = null;
    mute.textContent = this.sure ? `Σίγαση στο ${this.sure};` : 'Σίγαση';
    this.seat.air();
  }
  update() {
    if (this.rides !== this.g.fares.done) (this.rides = this.g.fares.done), this.show();
    this.nudge.update();
    if (this.mine) this.key.style.setProperty('--left', Math.max(0, 1 - (performance.now() - this.mine) / 1000 / LONGEST).toFixed(3));
    else if (this.key.style.length) this.key.removeAttribute('style');
  }
}
