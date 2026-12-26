// The base of the wireless: an admin speaks to all drivers, over the line on which they listen to them (app/admin/(in)/listen.tsx). No player downloads this.
import { Coder } from './adpcm.js';
import { Mic } from './talk.js';
import { Listener } from './wireless.js';

const SLOW = 12_000; // bytes that wait to go out, as for the drivers (wireless.js): from here on the line is kept for what the others hear
const KEPT = 30; // pieces of a tenth of a second that wait until the city lets them through
const STORE = 'tarifas-desk', AWHILE = 60_000; // when the page went away with the wireless on, and for how many milliseconds the next one takes it from there
const PATIENCE = 4000; // milliseconds for the city to answer. Without this a word that is lost would leave the button dead
const LONGEST = 58_000; // milliseconds: about when the city ends it (`base` in server/city.ts). Sooner than that it was something else
const NO = { NotFoundError: 'Δεν βρέθηκε μικρόφωνο', NotReadableError: 'Το μικρόφωνο το κρατάει άλλο πρόγραμμα' };

export class Desk extends Listener {
  /** voice(): what the city wants to see before an admin may speak, or null if whoever is here is none any more. city: whose drivers. */
  constructor(voice, city) {
    super(city);
    Object.assign(this, { voice, mic: new Mic(), held: false, opening: false, asking: false, mine: false, ears: 0, note: '' });
  }
  turn(on, why) {
    if (on === this.on) return;
    if (!on) this.drop(), this.mic.drop(), (this.mic.asked = null), (this.opening = false);
    this.note = '';
    super.turn(on, why);
    if (on) this.A.onstatechange = () => this.show();
  }

  // ---- the page is loaded anew: the first click after every release does that, whatever it was on
  leave() {
    sessionStorage.setItem(STORE, this.on ? Date.now() : 0);
  }
  back() {
    if (Date.now() - sessionStorage.getItem(STORE) < AWHILE) this.turn(true);
  }
  /** On, but the browser wants a press on this page first. Safari does each time, Chrome only if nobody had pressed anything on the one before. */
  get silent() {
    return this.on && this.A.state !== 'running';
  }
  /** Somebody has pressed something, anywhere. */
  wake() {
    if (this.silent) this.A.resume().catch(() => {});
  }
  hear(m) {
    if (m.t === 'busy') return this.mine || this.drop('Μιλάει ήδη άλλος από το κέντρο');
    if (m.t === 'mine') return this.go(m.ears, m.fine);
    if (m.t === 'down' && (this.mine || this.asking)) this.drop('Η γραμμή κόπηκε. Πατήστε ξανά');
    if (m.t === 'air' && m.licence === null && this.mine) this.drop(performance.now() - this.mine > LONGEST ? 'Ως ένα λεπτό τη φορά. Πατήστε ξανά' : 'Η γραμμή κόπηκε. Πατήστε ξανά'); // the city has ended it
    super.hear(m);
    if (m.t === 'up' && this.mine) (this.mine = false), (this.asking = true), (this.kept = []); // a new city has taken over, and does not know that we speak
    if (m.t === 'up' && this.asking) void this.ask();
  }

  // ---- hold to talk
  async press() {
    this.held = true;
    this.note = '';
    if (!this.on) this.turn(true); // in the press itself, or it stays silent
    this.wake();
    if (this.mine || this.asking) return;
    if (!this.mic.node) {
      const { A } = this;
      this.opening = true;
      this.show();
      try {
        await this.mic.allow(A);
      } catch (e) {
        if (A !== this.A || !this.on) return; // switched off meanwhile
        this.opening = false;
        return this.say(NO[e.name] || 'Δώστε άδεια για το μικρόφωνο από τις ρυθμίσεις του browser');
      }
      if (A !== this.A || !this.on) return;
      this.opening = false;
      this.wake(); // Safari lets a page be heard once it may listen
      if (!this.held) return this.say('Έτοιμο. Κρατήστε το κουμπί και μιλήστε'); // the browser has asked them, and that took the finger away
      if (this.mine || this.asking) return;
    }
    const coder = new Coder(), finer = new Coder(true);
    this.asking = true;
    this.kept = [];
    this.mic.air = ({ pcm }) => {
      if (!pcm.length) return;
      const pieces = [coder.code(pcm), finer.code(pcm)];
      if (this.mine) this.send(pieces);
      else this.kept = [...this.kept, pieces].slice(-KEPT);
    };
    this.mic.open(true);
    this.show(); // they can speak: what they say now is kept
    if (this.up) void this.ask(); // or as soon as we are through to the city
  }
  async ask() {
    clearTimeout(this.late);
    this.late = setTimeout(() => this.asking && this.drop('Δεν απάντησε κανείς. Πατήστε ξανά'), PATIENCE);
    const voice = await this.voice().catch(() => null);
    if (!this.asking) return;
    if (!voice) return this.drop('Δεν γίνεται τώρα. Φορτώστε ξανά τη σελίδα');
    this.line.say({ t: 'talk', voice });
  }
  /** Everybody hears us from here on, and what was said while we asked. */
  go(ears, fine) {
    if (!this.asking) return this.line.say({ t: 'over' });
    clearTimeout(this.late);
    Object.assign(this, { asking: false, mine: performance.now(), ears, fine: !!fine, theirs: null });
    this.speaker.cut(); // not into this microphone
    for (const pieces of this.kept.splice(0)) this.send(pieces);
    this.show();
    if (!this.held) void this.release(); // they had let go already
  }
  /** What they hear, and the same once more in better sound for whoever writes it down, if the city asks for that and the line can take it. */
  send([piece, finer]) {
    this.line.send(piece);
    if ((this.fine &&= this.line.waiting < SLOW)) this.line.send(finer);
  }
  async release() {
    this.held = false;
    if (this.asking && !this.up) return this.drop();
    if (!this.mine || this.ending) return;
    this.ending = true;
    await new Promise((ok) => setTimeout(ok, 150)); // the last syllable often comes after the finger
    if (this.mic.node) await this.mic.flush();
    this.ending = false;
    if (!this.mine) return;
    this.line.say({ t: 'over' });
    this.drop();
    if (this.held) void this.press(); // and have pressed again meanwhile
  }
  /** Off the air, whoever ended it. */
  drop(note = '') {
    clearTimeout(this.late);
    this.mine = this.asking = false;
    this.kept = [];
    this.mic.air = null;
    this.mic.open(false);
    this.say(note);
  }
  say(note) {
    this.note = note;
    this.show();
  }
}
