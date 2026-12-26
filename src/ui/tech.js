// What the graphics are doing, over the picture: «Λεπτομέρειες» in the list of graphics.js opens it, and so do the key left of the 1 and ?tech.
import { chosen, HANDS, LEAN, LEVEL, PLATES, REAL_CARS, WHY } from '../level.js';
import { NEW } from '../look.js';
import { el, esc } from './bits.js';
import { name, small } from './graphics.js';

const EVERY = 500; // ms between two readings: faster than that nobody can read them
const WHYS = { chosen: 'το διαλέξατε', asked: 'από τη διεύθυνση (?q)', fell: 'ένα κάτω, η σελίδα έκλεισε από μόνη της', known: 'από την προηγούμενη φορά', guess: 'από την κάρτα γραφικών' };
const n = (v, digits = 0) => v.toFixed(digits).replace('.', ',');

/** What is switched on now, and not what the level began with: a machine that cannot follow loses some of it on the way (View.thin). */
export const parts = (view) => [
  ['Ομαλές ακμές από πολλά καρέ', view.rebuild], ['Θόλωμα κίνησης', view.blur], ['Λεπτές σκιές επαφής', view.q.contact], ['Ακτίνες ήλιου στον αέρα', view.air.beams], ['Τα σπίτια καθρεφτίζονται', view.round],
  ['Τοίχοι από φωτογραφίες', NEW && view.q.walls], ['Αληθινά μοντέλα αυτοκινήτων', REAL_CARS], ['Πινακίδες και σήματα', PLATES], ['Καινούργια χέρια', HANDS], ['Όλα τα τρίγωνα', !LEAN],
].map(([name, on]) => [name, !!on]);
/** times: ms of every picture since the last reading. */
export function speed(times) {
  const all = times.reduce((a, b) => a + b, 0);
  return all ? { fps: (1000 * times.length) / all, worst: Math.max(...times) } : { fps: 0, worst: 0 };
}

export class Tech {
  /** about(): the level that the street is down to by now. */
  constructor(root, { view, stats, card, about }) {
    Object.assign(this, { view, stats, card, about, times: [], next: 0 });
    this.e = el('div', 'tech');
    this.e.setAttribute('aria-hidden', 'true'); // twice a second it would talk over everything else
    root.append(this.e);
  }
  toggle(on = !this.on) {
    this.on = on;
    this.times.length = this.next = 0;
    this.e.classList.toggle('on', on);
  }
  /** After each picture. ms: since the one before. */
  frame(now, ms) {
    if (!this.on) return;
    this.times.push(ms);
    if (now < this.next) return;
    this.next = now + EVERY;
    this.write(speed(this.times));
    this.times.length = 0;
  }
  write({ fps, worst }) {
    const { view, stats } = this, { q, pace, cab, current } = view, { width, height } = view.renderer.domElement, about = this.about(), row = (a, b) => `<span>${a}</span><b>${esc(b)}</b>`;
    this.e.innerHTML = `<p><strong>${n(fps)}</strong> fps</p>
      <div>${row('Επίπεδο', about === LEVEL ? name(LEVEL) : `${name(LEVEL)}, ο δρόμος ${small(about)}`)}${row('Γιατί', WHYS[chosen && WHY !== 'asked' ? 'chosen' : WHY])}${row('Κάρτα', this.card)}
      ${row('Πιο αργό καρέ', `${n(worst)} ms`)}${row('Επεξεργαστής', `${n(stats.page, 1)} ms ανά καρέ`)}${stats.card ? row('Χρόνος κάρτας', `${n(stats.card, 1)} ms ανά καρέ`) : ''}${row('Οθόνη', `${n(1000 / pace.screen)} Hz${pace.every > 1 ? `, ένα καρέ στα ${pace.every}` : ''}`)}
      ${row('Σχεδιάζονται', `${n(stats.calls)} κομμάτια, ${n(stats.triangles)} χιλ. τρίγωνα`)}
      ${row('Σελίδα', `${width}×${height}`)}${row('Καμπίνα', `${cab.width}×${cab.height}, MSAA ${cab.samples || 'όχι'}`)}${row('Δρόμος', `${current.width}×${current.height}, ανάλυση ${n((view.scale / (pace.most || 1)) * 100)}%`)}
      ${row('Σκιές', `${q.shadow}×${q.shadow}`)}${row('Δρόμοι ως', `${q.radius} m, ορίζοντας ${q.skyline} m`)}</div>
      <ul>${parts(view).map(([name, on]) => `<li class="${on ? 'yes' : 'no'}"><i>${on ? 'ON' : 'OFF'}</i>${name}</li>`).join('')}</ul>`;
  }
}
