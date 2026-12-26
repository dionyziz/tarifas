// «Μπλόκο στην Αθηνάς; Πείτε το: +1 αστέρι». Now and then the button of the wireless lights up, a moment after the driver has come by something that colleagues would want to know: an alcohol check, a closed street, a jam.
// It is seldom, it never talks over anybody, and whoever does not feel like it is left alone for the day. The star is given by the city (server/reports.ts), which has seen for itself that they were there, and also to those who tell of it without having been asked.
// What counts here is a little stricter than there: what the button promises they get.
import { bare } from '../ui/bits.js';

const S = 1000, STORE = 'tarifas-told';
export const T = {
  look: S / 2, // how often it looks around
  after: 4 * S, late: 50 * S, // it speaks up so long after they have left the place, and not later than that
  still: 10 * S, // so long nobody has said anything on the wireless
  lit: 25 * S,
  apart: 20 * 60 * S, // from one to the next, and from a star that came without one
  jam: 75 * S, // a red light is half as long
};
const MISSED = 2; // times in a row that they let it pass: then that was it for today
const CHECK = 30, SHUT = 20; // metres at which one has come by it: a little less than in server/traffic.ts
const CRAWL = 55, SLOW = 1.5, AROUND = 32, QUEUE = 4, MOST = 0.7, SAME = 220; // the same for a jam: see server/reports.ts
const BEFORE = 160; // metres before a check or a closed street: what stands there is its queue, and in a moment they see why
const LONG = 24; // letters: a longer name would not fit on the button of a phone

const VOWEL = /^[αεηιουωκπτξψ]|^(γκ|μπ|ντ)/i;
/** «στην Αθηνάς», «στη Σταδίου». */
export function at(name) {
  const short = bare(name).replace('Βασιλίσσης Αμαλίας', 'Αμαλίας').replace(/^Βασιλ(έως|ίσσης)(?= )/, 'Βασ.'), [, road] = /^(\S+) Οδός$/.exec(short) || [];
  if (!short || /[A-Za-z&]| - /.test(short)) return 'εδώ';
  const s = road ? `${road} Οδό` : short.replace(/^Πλατεία(?= )/, 'πλατεία').replace(/^Λεωφόρος(?= )/, 'λεωφόρο').replace(/^Πάροδος(?= )/, 'πάροδο');
  const says = `στη${VOWEL.test(s.normalize('NFD').replace(/\p{M}/gu, '')) ? 'ν' : ''} ${s}`;
  return says.length > LONG ? 'εδώ' : says;
}
const HEAD = { check: 'Μπλόκο', market: 'Λαϊκή', march: 'Πορεία', jam: 'Κίνηση' };

export class Nudge {
  /** air: the Wireless. */
  constructor(air, now = () => performance.now(), today = () => Date.now()) {
    Object.assign(this, { air, g: air.g, now, today, met: null, lit: null, looked: 0, trail: [], silent: 0, shut: 0 });
  }
  get kept() {
    try {
      const was = JSON.parse(localStorage.getItem(STORE)) || {};
      return was.day === this.day ? was : { at: was.at };
    } catch {
      return {};
    }
  }
  get day() {
    return new Date(this.today()).toDateString();
  }
  keep(more) {
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...this.kept, day: this.day, ...more }));
    } catch {}
  }
  /** Whether a colleague has told of it already. */
  known({ id, x, z }) {
    return !!this.air.marks?.some((m) => m.id === id || (id === 'jam' && m.what === 'jam' && Math.hypot(m.x - x, m.z - z) < SAME));
  }
  /** What they have come by last. */
  see(now) {
    const { nav, car, traffic } = this.g, near = (o, far) => Math.hypot(o.x - car.x, o.z - car.z) < far, checks = [...nav.checks.lines.values()];
    let there = null;
    for (const c of checks) if (near(c, CHECK)) there = { id: `check ${c.id}`, what: 'check', head: HEAD.check, where: at(c.name) };
    for (const o of nav.shut.on) if (Math.hypot(o.mid.x - car.x, o.mid.z - car.z) < o.len / 2 + SHUT && nav.nearest(car.x, car.z, SHUT, (e) => o.edges.has(e))) there ??= { id: `closed ${o.id}`, what: 'closed', head: HEAD[o.kind], where: o.where.split(',')[0] };
    const slow = (c) => Math.abs(c.v) < SLOW && Math.abs(c.x - car.x) < AROUND && Math.abs(c.z - car.z) < AROUND, { trail } = this;
    trail.push({ at: now, x: car.x, z: car.z, held: Math.abs(car.v) < SLOW && traffic.cars.filter(slow).length >= QUEUE }); // not the other cabs: they stand together where nobody is in a jam
    while (now - trail[0].at > T.jam) trail.shift();
    const why = checks.some((c) => near(c, BEFORE)) || nav.shut.on.some((o) => near(o.mid, o.len / 2 + BEFORE));
    if (!there && !why && now - trail[0].at > T.jam - 2 * T.look && trail.every((p) => near(p, CRAWL)) && trail.filter((p) => p.held).length > trail.length * MOST) there = { id: 'jam', what: 'jam', head: HEAD.jam, where: at(nav.called(car.x, car.z)) };
    if (there) this.met = { ...there, x: car.x, z: car.z, at: now };
    else if (this.met && now - this.met.at > T.late) this.met = null;
  }
  /** Nobody speaks, nothing else is on the screen, and somebody would hear it. */
  get quiet() {
    const { air, g: { fares, hud, sound } } = this;
    return air.on && air.seat.ears > 0 && !air.theirs && !air.mine && !air.asking && fares.done > 0 && !hud.busy && !fares.talk.busy && !(fares.hush > 0) && !fares.asking && !fares.queue.length && fares.state !== 'paying' && fares.state !== 'leaving' && !(sound.left > 0.1);
  }
  /** Every frame. */
  update() {
    const now = this.now(), { air, lit } = this;
    if (now - this.looked < T.look) return;
    if (now - this.looked > 5 * S) this.trail.length = 0; // the page was asleep
    this.looked = now;
    if (air.theirs || air.mine) this.silent = now;
    if (!air.marks) return lit ? this.out() : undefined; // it brings nothing: nobody writes down what is said
    this.see(now);
    if (lit) return air.mine ? this.out(true) : now > lit.until ? (this.keep({ missed: (this.kept.missed || 0) + 1 }), this.out()) : this.known(lit) || !air.on ? this.out() : undefined;
    const { met } = this, left = met && now - met.at;
    if (!met || this.known(met) || (met.what === 'jam' ? left > T.after : left < T.after) || now < this.shut || now - this.silent < T.still || !this.quiet) return;
    const { at = 0, missed = 0 } = this.kept;
    if (missed >= MISSED || Math.abs(this.today() - at) < T.apart) return;
    this.lit = { ...met, until: now + T.lit };
    this.met = null;
    this.keep({ at: this.today() });
    this.g.record.note('nudge', { what: met.what });
    if (this.g.tips) this.g.tips.wait = Math.max(this.g.tips.wait, (T.lit + T.after) / S); // one thing at a time
    air.show();
  }
  /** They take it up, or it is over. */
  out(taken) {
    if (taken) this.keep({ missed: 0 }), (this.took = this.now());
    this.lit = null;
    this.air.show();
  }
  /** They have got a star, asked or not: not again for a while. Says whether they had been asked. */
  star() {
    this.keep({ at: this.today(), missed: 0 });
    this.met = null;
    const asked = this.now() - (this.took ?? -Infinity) < 120 * S;
    this.took = undefined;
    return asked;
  }
}
