// People hail you, tell you where they are going, and you have to know the way.
import { ROADS } from '#here';
import { TALK } from '#talk';
import { Answers } from './answers.js';
import { bought } from './bought.js';
import { called } from './driver.js';
import { walk } from '../actors/gait.js';
import { look } from '../actors/people.js';
import { atOnce } from '../breathe.js';
import { ENOUGH, HEAVY, KEPT, LAST, LIGHT, STOP, UNSEEN, feel } from './bumps.js';
import { nextTalk } from './chat.js';
import { voiceFor } from './audio.js';
import { Detour } from './detour.js';
import { SIGHTS, asks, asksDoor, asksEn, asksPlace, beside, goes, named, town, unrecorded } from './doors.js';
import { kept } from './kept.js';
import { told } from './local.js';
import { HALT, PUTOUT } from './out.js';
import { remark, words } from './remarks.js';
import { Refusal } from './refuse.js';
import { hot } from './season.js';
import { Talk } from './talk.js';
import { Tape } from './tape.js';
import { PARTING, PAYING, worth } from './tales.js';
import { raised } from './decks.js';
import { away, border } from './south.js';
import { FINE, PASSED, WRONG, Way, bare, bareEn, called as street, metres } from './way.js';
import { Workshop } from './workshop.js';
import { Admire } from './admire.js';
import { Treat } from './chestnuts.js';
import { Smell } from './souvlaki.js';
import { TAKES } from '../world/halfup.js';
import { dressed, quarter, theirs } from '../world/quarters.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const cap = (s) => s[0].toUpperCase() + s.slice(1), side = (s) => s[0].toLowerCase() + s.slice(1);
const plain = (s) => s.toLocaleUpperCase('el').normalize('NFD').replace(/\u0301/g, '').normalize('NFC');

// A rank is earned with good fares, those of three stars or more, and each one asks more of the driver.
//   free, cost  questions about the way: how many are free on a ride, and what part of the tip each further one takes
//   lead        for how many turns a passenger sees you through once you have asked
//   pace        the speed that counts as on time, in m/s, without red lights and queues
//   stray       metres of detour before anybody complains
//   dent        stars lost for a crash
//   ear         how easily a story impresses: below one is easy
//   call        seconds without a passenger before the dispatcher helps out
//   quiet       seconds without anybody in sight, since the last passenger, before somebody stands a little further down the road
//   reach       metres from which people come over to a cab that has stopped
//   out         the part of them who go far out in any case, see FAR and LONG. The others may as well, once they go all over town
export const RANKS = [
  { from: 0, el: 'Πρωτάρης', her: 'Πρωτάρα', what: 'Μέρη που τα ξέρουν όλοι', free: 2, cost: 0.1, lead: 3, pace: 5.5, stray: 700, dent: 0.4, ear: 0.75, call: 36, quiet: 32, reach: 22, out: 0.3 },
  { from: 4, el: 'Του κέντρου', what: 'Μουσεία, νοσοκομεία, θέατρα', free: 1, cost: 0.15, lead: 2, pace: 6.3, stray: 600, dent: 0.5, ear: 0.9, call: 60, quiet: 180, reach: 17, out: 0.2 },
  { from: 9, el: 'Παλιός', her: 'Παλιά', what: 'Νούμερα στις μεγάλες λεωφόρους', free: 0, cost: 0.15, lead: 2, pace: 7, stray: 500, dent: 0.6, ear: 1, call: 90, quiet: 190, reach: 13, out: 0.1 },
  { from: 15, el: 'Ταρίφας', her: 'Ταρίφισσα', what: TALK.ranks.any, free: 0, cost: 0.2, lead: 1, pace: 7.6, stray: 450, dent: 0.7, ear: 1.15, call: 120, quiet: 200, reach: 11, out: 0 },
];
/** What a rank is called. */
export const title = (r) => called(r.el, r.her ?? r.el);
const MOST = 0.6; // of the tip, however much was asked
const ARROW = 0.5; // of the fare, for the arrow that shows the way
// The first ride of all is a lesson: the arrow is free and comes by itself, the passenger gives the first turn unasked, and a wrong way is put right early and costs no stars.
const EARLY = { reach: 36, stray: 200, sure: 2.5, moan: 20, lead: 3, most: 2 }; // metres from which the first passenger comes over, metres of detour, seconds off the way before a word, seconds between two, turns seen through after one, how many in all
// One has to look for a passenger. Only somebody new finds the first of all at once.
//   free, ride  how many wait somewhere around an empty cab, and around one with a passenger
//   quiet       as in RANKS
//   again       seconds until yet another one stands there, if that one was not seen either
//   start       metres ahead of the cab where the first ones of a shift are
const SPARSE = { free: 3, ride: 2, again: 8, start: [110, 220] }, FIRST = { free: 7, ride: 3, quiet: 3, again: 0, start: [45, 95] };
const GONE = 250; // metres: those further off have left when there are too many
// Whoever likes to drive around does so in peace: a passenger says a few things, less and less often, and then looks out of the window.
const SMALL = [17, 40, 80], MOANS = 2, MISSED = 3, TWICE = 25; // seconds before each bit of small talk, complaints about the way, turns not taken before they stop telling, seconds within which asking the way again means that the answer was no help

export const OUCH = [
  ['Προσέχετε, άνθρωπέ μου!', 'Watch it, man!'],
  ['Παναγία μου!', 'Good Lord!'],
  ['Σιγά! Θα μας σκοτώσετε!', "Slow down! You'll get us killed!"],
];

// Getting out. Whoever stops a little short of the place has arrived as well, unless it is only a red light.
const SHORT = 60, HINT = 260; // metres past the circle round the destination where they still get out; metres from it at which they say how far it is
const REST = 9, WALLET = 5; // seconds: the longest that a passenger goes on talking in a cab that has arrived, and that they wait for the verdict on a story
const CLOSE = 150, ORDER = 60, AGAIN = 12; // metres from the destination within which whoever is told to get out pays; seconds until such a word is forgotten, and until a passenger who wants to get out says so again
const PAPER = 8; // seconds that a receipt stays for whoever goes on standing there, once the next passenger may come
const SOON = 60, LATER = 200; // seconds: nobody waits in a street that closes that soon, or wants to go to one
const LATELY = kept('tarifas-lately'), REMEMBER = 24; // destinations
const AROUND = 400; // metres that a cab may have moved on, and the next passenger still goes where it was settled
const CLOSER = 70; // ... and by how much closer it may get to that by then
const SOUTHWARD = 1 / 12; // one passenger in so many goes to the southern suburbs, a long ride
// Whoever looks for passengers far from the centre is not stuck there: out from OUTSKIRTS on, in metres, so many of them want to go back to it, to within CORE. The first one out there, the second if the first went on around there, and at the latest the third.
// For a beginner that would be too long a ride. They get there in steps, each at least STEP metres nearer.
const OUTSKIRTS = 3000, CORE = 2500, HOMEWARD = [0.4, 0.6, 1], STEP = 600, WORTH = 1500; // WORTH: metres that a ride back has at least
const NEXT = 1200; // metres: from so near the border they go across it like anywhere else
const TRIES = 6; // destinations looked at for a beginner
const FAR = [2300, 3300]; // metres as the crow flies: such a ride is mostly three to five kilometres by road (of longer ones beginners finished one in three). Never the first ride of all
const LONG = [2600, 4200]; // the same for whoever is no beginner: three to six kilometres
export const { extra: EXTRA, towards: TOWARDS, middle: MIDDLE } = ROADS;
const RATES = { 1: 0.9, 2: 1.25 }, WAITING = 20; // euros for a kilometre and for an hour of waiting, as in app/(text)/tarifes/fares.ts: the double tariff, from midnight to five, is not quite double

const middle = (p) => Math.hypot(p.x, p.z); // metres from the middle of the city

export class Fares {
  constructor(game) {
    this.g = game;
    this.hail = [];
    this.ride = null;
    this.state = 'free';
    const s = JSON.parse(localStorage.getItem('tarifas') || '{}');
    this.money = s.money || 0;
    this.done = s.done || 0;
    this.good = s.good ?? this.done; // fares of three stars or more
    this.stars = s.stars || [];
    this.t = 0;
    this.stopFor = 0;
    this.queue = [];
    this.hush = 0;
    this.heard = [];
    this.empty = this.unseen = 0; // seconds without anybody in sight: lately, and since the last passenger got out
    this.detour = new Detour(this);
    this.slip = null; // the receipt that is there to be read: { ride, line, clip }, and clip is what its film would be made of
    this.freeAt = this.shift = 0; // since when there is no passenger, and how many rides on this shift
    this.bound = null; // where the next one goes, see `expect`: { tourist, voice, x, z, until, to }
    this.outside = 0; // passengers in a row who got in far from the centre and did not go back to it, see HOMEWARD
    this.lately = JSON.parse(localStorage.getItem(LATELY) || '[]'); // where the last passengers went, newest last
    this.known = [...game.nav.places.famous.filter((f) => !unrecorded(f[1])).map((f) => [f[0].split(',')[0], f[1], f[2] / 10, f[3] / 10]), ...EXTRA];
    this.ways = new Way(game.nav, this.known, game.city);
    this.tape = new Tape();
    this.answers = new Answers(this);
    this.refusal = new Refusal(this);
    this.workshop = new Workshop(this);
    this.treat = new Treat(this);
    this.admire = new Admire(this);
    this.smell = new Smell(this);
    this.talk = new Talk(this);
  }
  save() {
    localStorage.setItem('tarifas', JSON.stringify({ money: this.money, done: this.done, good: this.good, stars: this.stars.slice(-30) }));
  }
  get rank() {
    return RANKS.filter((r) => this.good >= r.from).length - 1;
  }
  /** Back to the first day. */
  reset() {
    this.money = this.done = this.good = 0;
    this.stars = [];
    this.talk.forget();
    bought.clear();
    this.save();
  }
  /** Pays for something out of what has been earned. The city's books hold rides only, so nothing there has to be put right. False if there is not enough. */
  buy(id, name) {
    const { hud } = this.g, euros = bought.price(id);
    if (this.money < euros) return false;
    this.money -= euros;
    this.save();
    bought.add(id);
    hud.stats(this);
    hud.toast(`${name}: −${euros} €`, 4);
    return true;
  }
  /** Whether any of the rides that are kept has less than five stars. */
  get lacks() {
    return Math.min(...this.stars.slice(-30)) < 5;
  }
  /** Half a star more on the worst of the rides that are kept, or so many halves, each on the one that is the worst then. False if there is none below five. */
  lift(halves = 1) {
    if (!this.lacks) return false;
    while (halves-- > 0 && this.lacks) {
      const kept = this.stars.slice(-30), low = Math.min(...kept);
      this.stars[this.stars.length - kept.length + kept.lastIndexOf(low)] = Math.min(5, low + 0.5);
    }
    this.save();
    this.g.hud.stats(this);
    return true;
  }
  /** The first two passengers speak Greek: there is enough to learn already. */
  get fresh() {
    return this.done < 2;
  }
  /** Nobody has got in yet in this city: neither on a first shift nor, for somebody who knows another city well, on the first one here. The first passenger comes soon then. */
  get stranger() {
    return !this.done || (!this.shift && !this.lately.length);
  }
  /** What is left until the next rank. */
  get next() {
    const r = RANKS[this.rank + 1];
    return r && { el: title(r), fares: r.from - this.good };
  }
  get level() {
    return RANKS[this.rank];
  }
  /** Does p come over if the cab stops here? Nobody knows at first how near that has to be: one newcomer in ten stopped 22 to 36 metres off and waited in vain. So the first passenger runs a little further,
      along the same street and not through the houses at its corner, and only once the cab has been driven at all. */
  comes(p, metres) {
    if (metres < this.level.reach) return true;
    const { car, nav } = this.g;
    return !this.done && car.travel > EARLY.reach && metres < EARLY.reach && nav.nearest(car.x, car.z, 20, (e) => e.name === p.street) !== null;
  }
  /** Is the first passenger still ahead of the cab? They come from so far away that one newcomer in nine drove on towards them. */
  nears(p) {
    const { car } = this.g;
    return !this.done && ((p.x - car.x) * Math.cos(car.h) + (p.z - car.z) * Math.sin(car.h)) * Math.sign(car.v) > 3;
  }
  get rating() {
    return this.stars.length ? this.stars.reduce((a, b) => a + b, 0) / this.stars.length : 5;
  }

  /** How a ride is going, for the record. */
  progress(R) {
    const n = (v) => Math.round(v || 0);
    return {
      ride: R.key, t: n(R.t), stuck: n(R.held), expected: n(R.expect), km: +R.km.toFixed(2), metres: n(R.dist), left: n(R.left), astray: R.lost || 0, hits: R.hits, asked: R.asks, arrow: !!R.arrow, stories: R.turns || 0,
    };
  }
  /** What the driver is in the middle of. */
  get now() {
    return { state: this.state, rides: this.shift, alone: Math.round(this.t - this.freeAt), ...(this.ride && this.progress(this.ride)) };
  }

  /** Says something at once. who: 'me' is the driver, 'base' the dispatcher, otherwise the passenger. aside: not part of the conversation. */
  /** keep: a list that gets its sound. Returns how many seconds it takes. */
  say(el, en, who, aside, prompt, keep) {
    const R = who ? null : this.ride;
    if (R) [el, en] = told([el, en], R);
    if (who === 'me') this.g.sound.hushNow();
    const secs = R ? this.g.sound.say(R.tourist ? en : el, R.p.voice, undefined, (!aside && this.tape.says(el, prompt)) || keep) : 0;
    this.show(el, who, R?.tourist && en);
    this.hush = Math.max(this.hush, secs + 0.4);
    if (who !== 'base' && !aside) this.talk.note(who === 'me' ? 'd' : 'p', this.ride?.tourist ? en : el, prompt);
    return secs;
  }
  /** The same for a film (tape.js): the line as it is written, with its sound. how: says it, into the list that it is given, and returns the seconds. */
  kept(line, how) {
    const [el, en] = told(line, this.ride), sound = [];
    return { who: 'p', text: this.ride.tourist ? en : el, sound, gap: 0.1, secs: how(sound) || 0 };
  }
  /** The words alone. */
  /** en: what is really said, by a tourist. The Greek goes under it. */
  show(el, who, en) {
    this.g.hud.subtitle(en || el, who, 0, en && el);
    this.hush = 1.1 + (en || el).length * 0.066;
  }
  /** Lines that wait their turn. */
  tell(lines, who, keep) {
    for (const [el, en, , , prompt] of lines) this.queue.push([el, en, who, keep, prompt]);
  }
  /** Something that matters more than small talk. keep: as in say. */
  cut(el, en, cry, keep) {
    if (this.talk.on && (this.talk.busy || this.hush > 0.2)) {
      // never talk over a good story: a cry slips in between, directions go on the street sign
      if (cry) return this.g.sound.say(told([el, en], this.ride)[this.ride.tourist ? 1 : 0], this.ride.p.voice, 'soft', keep);
      return void this.sign(el);
    }
    this.hold();
    return this.say(el, en, undefined, true, undefined, keep);
  }
  /** The blue sign over the road. */
  sign(el, secs = 6) {
    this.g.hud.prompt(el);
    this.signFor = secs;
  }
  /** Drops the small talk that was still to come. What they want a yes or a no to (yesNo in workshop.js) is more than that, and waits.
      talks: the driver is about to say something, which may be the answer to it. all: they get out, and nothing waits any more. */
  hold(talks, all) {
    const { ride: R } = this;
    this.queue = this.queue.filter((q) => q[3]);
    if (R && (all || !R.ask?.hears)) R.ask = null;
    if (talks && R?.ask) this.asks();
    if (this.asking && (all || !this.asking.hears)) this.answers.lapse(this.asking);
    if (all) this.answers.gone = null; // nor does a word that comes too late buy anything
  }

  // ---------------------------------------------------------------- conversation
  scene() {
    const { car, weather, clock } = this.g;
    return {
      hour: clock.hour, rain: weather.rain, hot: hot(clock.now), speed: Math.abs(car.v), stopped: this.stopFor, tourist: this.ride?.tourist, old: this.ride?.p.old, gps: bought.has.has('gps'),
      near: (re) => Math.min(...this.known.filter((k) => re.test(k[1])).map((k) => Math.hypot(k[2] - car.x, k[3] - car.z)), 1e9),
    };
  }
  startTalk() {
    const R = this.ride, talk = nextTalk(this.scene(), this.heard);
    if (!talk) return;
    this.heard.push(talk.id);
    if (this.heard.length > 26) this.heard.shift();
    this.tell(talk.say);
    R.ask = (!this.talk.plain && talk.ask) || null;
  }
  /** The passenger has asked, and now the driver can answer: R.ask has [what the driver says, what the passenger says to that, what it does to their mood, what comes of it] for each of the two answers. */
  asks() {
    const R = this.ride, { ask } = R;
    R.ask = null;
    this.asking = this.answers.ask({
      to: ask.to || 'small talk', says: ask.map(([mine]) => mine[0]), hears: ask.hears, late: ask.late,
      give: (i, by) => {
        this.asking = null;
        if (i === null || this.ride !== R) return;
        const [mine, reply, mood, then] = ask[i];
        if (by !== 'voice') this.say(...mine, 'me');
        this.tell(reply);
        R.mood += mood;
        then?.();
      },
    });
  }
  converse(dt) {
    this.hush -= dt;
    const left = this.g.sound.left; // on a slow connection a line is heard later than it is read
    if (left) this.hush = Math.max(this.hush, left + 0.3);
    this.answers.update(dt);
    if (this.hush > 0 || this.talk.busy) return;
    if (this.queue.length) {
      const q = this.queue.shift();
      return q.way ? this.direct(q.way()) : this.say(...q);
    }
    if (this.ride?.ask) this.asks();
  }

  // ---------------------------------------------------------------- people looking for a cab
  addHailer(min, max, ahead) {
    const { nav, car } = this.g;
    for (let k = 0; k < 10; k++) {
      const a = ahead ? car.h + (Math.random() - 0.5) * 0.7 : Math.random() * 6.283, d = min + Math.random() * (max - min);
      const hit = nav.nearest(car.x + Math.cos(a) * d, car.z + Math.sin(a) * d, 60, (e) => e.main && e.cls <= 4 && e.name && e.len > 24 && !nav.shut.off(e, SOON));
      if (!hit || raised(hit.e, hit.x, hit.z)) continue; // nobody waits in a tunnel or on a bridge
      const e = hit.e, s = Math.min(Math.max(hit.s, 9), e.len - 9);
      let sgn = Math.random() < 0.5 ? 1 : -1;
      if (e.one) sgn = e.kerbside === TAKES && e.sides[1] ? -1 : 1; // where cars stand half on the pavement, on the other one, to be seen
      else if (this.rank < 2) {
        // newcomers find them on their own side of the street
        const [, , ex, ez] = nav.at(e, s, 1);
        sgn = ex * Math.cos(car.h) + ez * Math.sin(car.h) > 0 ? 1 : -1;
      }
      const [x, z, dx, dz] = this.g.people.side(e, s, sgn, 0.38);
      if (this.hail.some((h) => Math.hypot(h.x - x, h.z - z) < 60) || Math.hypot(x - car.x, z - car.z) < min * 0.6 || this.g.city?.barred(car.x, car.z, x, z) || this.g.street?.night?.near(x, z)) continue;
      const p = { x, z, h: Math.atan2(-dx * sgn, dz * sgn), look: dressed(look(), quarter(x, z), theirs(x, z).wear), wave: 0, phase: 0, stride: 0, umbrella: false, hail: true, street: e.name };
      this.hail.push(p);
      this.g.people.actors.push(p);
      return p;
    }
  }
  drop(p) {
    this.hail = this.hail.filter((q) => q !== p);
    this.g.people.actors = this.g.people.actors.filter((q) => q !== p);
  }

  /** Of the places within reach those where nobody has gone lately, so that a driver does not hear the same few all evening. Are there hardly any, then a little further off too,
      and if all of them were asked for, the ones longest ago. */
  seldom(near, wide, name) {
    const when = (f) => this.lately.lastIndexOf(name(f)), never = (l) => l.filter((f) => when(f) < 0), n = never(near);
    if (n.length > 2) return n;
    const w = never(wide);
    return w.length ? w : [...near].sort((a, b) => when(a) - when(b)).slice(0, Math.ceil(near.length / 3));
  }
  /** For a beginner: one of them that is near by road as well. Between one-way streets the place round the corner may be two kilometres away. most: metres. */
  short(all, most) {
    let best, least = Infinity;
    for (const f of all) {
      const [, en, x, z, i, px, pz] = f, e = this.g.nav.edges[i], hit = this.g.nav.nearest(x / 10, z / 10, 25, (q) => q === e);
      const d = this.ways.plan(this.g.car, { x: x / 10, z: z / 10, px: px / 10, pz: pz / 10, e, s: hit ? hit.s : e.len / 2, en })?.dist ?? Infinity;
      if (d < most) return f;
      if (d < least || !best) (best = f), (least = d);
    }
    return best;
  }
  /** Somebody goes from here to there. */
  leaves(to) {
    this.outside = middle(this.g.car) > OUTSKIRTS && middle(to) > OUTSKIRTS ? this.outside + 1 : 0;
  }
  went(name) {
    this.lately = [...this.lately.filter((n) => n !== name), name].slice(-REMEMBER);
    localStorage.setItem(LATELY, JSON.stringify(this.lately));
  }
  /** Where somebody goes who gets in now: at once, among the streets that are here. On a page those are the ones nearby (pieces.js), so there `expect` has settled it before. */
  destination() {
    return this.asked(atOnce(this.choosing(false, this.tourist, this.p?.voice, this.p)));
  }
  /** The recording of a place that few know comes with the place itself. */
  learn({ ask, clip: [who, id, secs] = [] }) {
    if (who) this.g.sound.learn(who, named(ask[0]), { url: `spoken/${id}.mp3`, secs });
  }
  /** They have got in, and say it. Where the name of a well-known place is not recorded yet, the greeting at least is heard. */
  asked(to) {
    if (!to) return null;
    const { forms, seen, ...dest } = to, heard = forms?.filter((f) => this.g.sound.recorded(f, this.p?.voice));
    if (forms) dest.ask = [heard.length ? pick(heard) : forms[0], asksEn(dest.en)];
    if (seen) this.went(seen);
    return dest;
  }
  /** How many of those who get in here go far out in any case, and how far as the crow flies, in metres. p: the passenger. */
  outward(p) {
    return { share: this.done > 0 ? this.level.out : 0, reach: this.rank ? LONG : FAR };
  }
  /** The same in steps. far: also to where no streets are yet. Then it hands out what has to come before it can go on: the places, as { x, z }, or { doors }, for which it wants addresses.
      voice: whose. Of the places that not everybody knows each voice has some recorded, and asks for no others: whoever drives has to hear where to. */
  *choosing(far, tourist, voice, p) {
    const { nav, car } = this.g, P = nav.places, r = this.rank, outward = this.outward(p);
    const span = [this.least + (far ? CLOSER : 0), Math.min(6500, 900 + this.good * 380)]; // close by at first, all over town in the end
    const open = (i) => (nav.edges[i] ? !nav.shut.off(nav.edges[i], LATER) : far), here = !away(car), near = border(car) < NEXT; // here: in the south
    const ok = (x, z, i, more = 1, [from, to] = span) => {
      const d = Math.hypot(x / 10 - car.x, z / 10 - car.z);
      return d > from && d < to * more && open(i) && !raised(nav.edges[i], x / 10, z / 10) && (near || !away({ x: x / 10, z: z / 10 }) === here);
    };
    const mk = (x, z, i, el, en, radius, ask, px, pz) => {
      const e = nav.edges[i], hit = nav.nearest(x / 10, z / 10, 25, (q) => q === e);
      return { x: x / 10, z: z / 10, px: (px ?? x) / 10, pz: (pz ?? z) / 10, e, s: hit ? hit.s : e.len / 2, el, en, radius, ask };
    };
    const known = ([to, en, x, z, i, px, pz, off = 80, walk]) => ({ ...mk(x, z, i, to, en, off, null, px, pz), walk, forms: asks(to), seen: en });
    // each of these says which it may be, what becomes of the one that it is, and where in a row x, z and the street stand
    const famous = () => {
      const all = P.famous.filter((f) => !SIGHTS.includes(f[1])), l = this.seldom(all.filter((f) => ok(f[2], f[3], f[4])), all.filter((f) => ok(f[2], f[3], f[4], 1.6)), (f) => f[1]);
      if (!l.length) {
        // nothing that well known within reach: the nearest one that is a ride at all
        const from = (f) => Math.hypot(f[2] / 10 - car.x, f[3] / 10 - car.z), next = all.filter((f) => from(f) > span[0] && open(f[4]) && f[1] !== this.lately.at(-1) && !raised(nav.edges[f[4]], f[2] / 10, f[3] / 10)).sort((a, b) => from(a) - from(b))[0];
        if ((r && !tourist) || !next) return null;
        l.push(next);
      }
      return [l, known, 2];
    };
    // a long ride, over the border: rather to somewhere near it than to its far end
    const over = () => {
      const all = P.famous.filter((f) => !away({ x: f[2] / 10, z: f[3] / 10 }) && !SIGHTS.includes(f[1]) && open(f[4])), l = this.seldom(all, all, (f) => f[1]);
      const odds = l.map((f) => 1 / Math.max(1000, Math.hypot(f[2] / 10 - car.x, f[3] / 10 - car.z)));
      let n = Math.random() * odds.reduce((a, b) => a + b, 0), i = 0;
      while (i < l.length - 1 && (n -= odds[i]) > 0) i++;
      return [l.slice(i, i + 1), known, 2];
    };
    // back to the centre, or a beginner some way towards it
    const back = () => {
      const from = middle(car), nearer = (f) => middle({ x: f[2] / 10, z: f[3] / 10 }) < (r ? CORE : from - STEP);
      const all = P.famous.filter((f) => nearer(f) && !SIGHTS.includes(f[1]) && (r ? open(f[4]) && Math.hypot(f[2] / 10 - car.x, f[3] / 10 - car.z) > WORTH : ok(f[2], f[3], f[4], 1.6)));
      return [this.seldom(all, all, (f) => f[1]), known, 2];
    };
    // to somewhere well known on the outskirts
    const outer = () => {
      const all = P.famous.filter((f) => Math.hypot(f[2], f[3]) / 10 > MIDDLE && !SIGHTS.includes(f[1]) && ok(f[2], f[3], f[4], 1, outward.reach));
      return [this.seldom(all, all, (f) => f[1]), known, 2];
    };
    // to where a city goes at this hour, from a good way off too: ROADS.haunts, [english name, from, to, one ride in how many]
    const haunt = () => {
      const on = (ROADS.haunts || []).filter(([en, from, to, one]) => (this.g.clock.hour > from || this.g.clock.hour < to) && this.lately.at(-1) !== en && Math.random() * one < 1).map(([en]) => en);
      return [on.length ? P.famous.filter((f) => on.includes(f[1]) && ok(f[2], f[3], f[4], 1, [span[0], Math.max(span[1] * 1.6, this.done && FAR[1])])) : [], known, 2];
    };
    const landmark = () => {
      const all = P.landmarks.filter((f) => goes(f) && (!f[7] || f[7][voice]) && ok(f[4], f[5], f[6])), l = this.seldom(all, all, (f) => f[0]);
      return [l, ([name, en, kind, si, x, z, i, clips]) => {
        const what = { museum: 'museum', hotel: 'hotel', theatre: 'theatre', cinema: 'cinema', hospital: 'hospital', university: 'university', stadium: 'stadium' }[kind];
        const st = nav.names[si];
        return { ...mk(x, z, i, name, en || name, 60, [asksPlace(name, street(st)[0]), `${en || name} (${what}), please. It's on ${st[1] || st[0]}.`]), seen: name, ...(clips && { clip: [voice, ...clips[voice]] }) };
      }, 4];
    };
    const address = (all, max) => {
      for (let k = 0; k < 400 && all?.length; k++) {
        const a = pick(all);
        if (!ok(a[2], a[3], a[4]) || (nav.edges[a[4]]?.cls ?? a[7]) > max) continue; // see `doors` in pieces.js
        const st = nav.names[a[0]], el = `${st[0]} ${a[1]}`, en = `${st[1] || st[0]} ${a[1]}`;
        const [name, at, latin] = town(nav.towns?.[a[8]], a[2] / 10, a[3] / 10) || []; // in the south, where there are streets of the same name in every town
        const there = (...of) => ({ ...mk(a[2], a[3], a[4], ...of, 34, [asksDoor(st[0], a[1], at), `${en}${latin ? ', in ' + latin : ''}, please.`], a[5], a[6]), ...(a[9] && { clip: [voice, ...a[9]] }) });
        return [[a], () => (name ? there(`${el}, ${name}`, `${en}, ${latin}`) : there(el, en)), 2];
      }
      return null;
    };
    const q = Math.random(), BIG = 3, ANY = 5; // an address in a through street, or in any
    const order = [[famous], q < 0.45 ? [famous, landmark] : [landmark, famous], q < 0.7 ? [BIG, landmark] : [landmark, famous], q < 0.8 ? [ANY] : [landmark]][r];
    const home = this.done > 0 && middle(car) > OUTSKIRTS && Math.random() < HOMEWARD[Math.min(this.outside, HOMEWARD.length - 1)];
    const long = ROADS.south && nav.towns && !here && r && Math.random() < SOUTHWARD;
    const out = Math.random() < outward.share;
    for (const f of [haunt, ...(home ? [back] : []), ...(long ? [over] : []), ...(out ? [outer] : []), ...(tourist ? [] : order), famous, ANY, back]) { // tourists go where everybody goes: their voice has nothing else recorded. The last one for whoever is where nothing is near
      const [l, make, at] = (f > 0 ? address(far ? yield { doors: voice } : P.addresses, f) : f()) || [];
      if (!l?.length) continue;
      const some = !r && (f === famous || f === back) ? [...l].sort(() => Math.random() - 0.5).slice(0, TRIES) : [pick(l)];
      yield some.map((o) => ({ x: o[at] / 10, z: o[at + 1] / 10 }));
      const one = some.length > 1 ? this.short(some, span[1] * 1.1) : some[0];
      if (open(one[at + 2])) return make(one);
    }
  }
  /** The shortest ride, in metres as the crow flies: close by at first. */
  get least() {
    return Math.min(900, 350 + this.good * 60);
  }
  /** Whether somebody who gets in now can still go there. The cab may have come closer since that was settled, and the street may have closed. */
  still({ x, z, e }) {
    const { car, nav } = this.g;
    return Math.hypot(x - car.x, z - car.z) > this.least && !nav.shut.off(e, LATER);
  }
  /** Somebody waves, and the cab slows down. Where they want to go is settled now, for the streets there have to come first. It holds for whoever gets in around here, unless only this voice can say it. */
  async expect(p) {
    const { car, pieces } = this.g, { bound } = this;
    if (!pieces) return;
    voiceFor(p, this.fresh);
    if (bound && bound.tourist === !!p.tourist && (bound.voice === p.voice || !bound.to?.clip) && this.t < bound.until && Math.hypot(bound.x - car.x, bound.z - car.z) < AROUND && (!bound.to || this.still(bound.to))) return;
    const mine = (this.bound = { tourist: !!p.tourist, voice: p.voice, x: car.x, z: car.z, until: Infinity, to: null }), work = this.choosing(true, mine.tourist, p.voice, p);
    try {
      for (let given; this.bound === mine; ) {
        const { done, value } = work.next(given);
        if (done) {
          if (value) await pieces.hold('ride', pieces.along(value, this.ways.plan(car, value)?.legs));
          if (value?.clip) this.learn(value), this.g.sound.preload([value.ask[0]], p.voice); // so that it is here when they get in
          return void (mine.to = value);
        }
        given = await (value.doors ? pieces.doors(value.doors) : pieces.hold('ride', value.flatMap((o) => pieces.along(o))));
      }
    } catch {
      mine.until = this.t + 3; // the line is bad: once more, a little later
    }
  }

  // ---------------------------------------------------------------- one tick
  update(dt) {
    const { car, nav, people, hud, sound, weather, cabin, clock } = this.g;
    this.t += dt;
    this.converse(dt);
    if (!this.ride && this.answers.now?.window) this.talk.update(dt, 0); // somebody at the window of an empty cab
    this.detour.update(dt);
    const speed = Math.abs(car.v);
    this.stopFor = speed < 0.6 ? this.stopFor + dt : 0;
    const wetNow = weather.rain > 0.12;
    if (this.bound && Math.hypot(this.bound.x - car.x, this.bound.z - car.z) > 2 * AROUND) this.bound = null;

    const W = this.stranger ? FIRST : SPARSE, quiet = this.stranger ? FIRST.quiet : this.level.quiet, free = this.state === 'free', few = free ? W.free : W.ride;
    for (const p of [...this.hail]) {
      const d = Math.hypot(p.x - car.x, p.z - car.z);
      p.umbrella = wetNow;
      p.wave += ((this.state === 'free' && d < 120 ? 1 : 0) - p.wave) * Math.min(1, dt * 4);
      if (p.wave > 0.5) p.h += Math.atan2(Math.sin(Math.atan2(car.z - p.z, car.x - p.x) - p.h), Math.cos(Math.atan2(car.z - p.z, car.x - p.x) - p.h)) * Math.min(1, dt * 2);
      if (d > (!free && this.hail.length > few ? GONE : 560) || (p.away && (d > 90 || (p.x - car.x) * Math.cos(car.h) + (p.z - car.z) * Math.sin(car.h) < 0))) this.drop(p);
    }
    // whoever has seen nobody for long enough finds somebody a little further down the road
    if (free && this.unseen > quiet && this.hail.length < 10 && Math.random() < 0.1) {
      if (this.addHailer(80, 170, true)) this.unseen = quiet - W.again;
    } else if (this.hail.length < few) this.t < 2 ? this.addHailer(...W.start, true) : this.addHailer(150, 430, Math.random() < 0.4);

    if (this.state === 'free') {
      let near = null, bd = 130;
      for (const p of this.hail) {
        const d = Math.hypot(p.x - car.x, p.z - car.z);
        if (d < bd && !this.g.city?.barred(car.x, car.z, p.x, p.z)) (bd = d), (near = p); // nobody climbs over the rail of an avenue
      }
      if (near && speed < 10 && bd < 70) void this.expect(near);
      const ahead = near && (near.x - car.x) * Math.cos(car.h) + (near.z - car.z) * Math.sin(car.h) > -5;
      this.waving(near, ahead, bd, dt);
      if (this.stopFor > 2.5 && this.stopFor - dt <= 2.5 && bd < 80) this.g.record.note('nobody', { metres: Math.round(bd) });
      if (near && speed < 0.6 && this.comes(near, bd)) {
        this.state = 'boarding';
        this.p = near;
        this.hail = this.hail.filter((q) => q !== near);
        near.wave = 0;
        this.wait = 0;
        hud.prompt('Περιμένετε, έρχεται');
      }
      if (!this.shout && near && bd < 34) {
        this.shout = near;
        const voice = voiceFor(near, this.fresh);
        sound.say(near.tourist ? 'Taxi!' : 'Ταξί!', voice, true);
      } else if (this.shout && this.shout !== near) this.shout = null;
    } else if (this.state === 'boarding') {
      const c = Math.cos(car.h), s = Math.sin(car.h);
      const [tx, tz] = [car.x - c * 0.75 - s * 1.35, car.z - s * 0.75 + c * 1.35];
      const p = this.p, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      void this.expect(p);
      if (speed > 2.5) {
        p.stride = 0;
        if (this.nears(p)) return; // only wants to stop closer to them: they stand still until it has
        // drove off: they stay on the pavement
        this.hail.push(p);
        this.state = 'free';
        this.g.record.note('drove off', { metres: Math.round(d) });
        return;
      }
      this.wait += dt;
      if (d > 0.35 && this.wait < 12) {
        const v = Math.min(4.4, Math.max(1.9, d / 3)) * dt; // from further away they run
        p.x += (dx / d) * Math.min(v, d);
        p.z += (dz / d) * Math.min(v, d);
        p.h = Math.atan2(dz, dx);
        walk(p, dt);
      } else if (!this.g.pieces || this.bound?.to || this.wait > 14) this.board(p); // the way there is not here yet: they stand at the door for a moment
    } else if (this.state === 'ride') this.riding(dt, speed);
    else if (this.state === 'paying') this.paying(dt, speed);
    else if (this.state === 'leaving') {
      this.wait -= dt;
      if (this.wait <= 0) (this.state = 'free'), (this.paper = PAPER);
    }
    if (this.paper > 0 && ((this.paper -= hud.awaits ? 0 : dt) <= 0 || speed > 3 || this.state !== 'free')) (this.paper = 0), (this.slip = null), hud.receipt(null);

    // someone walking away after paying
    if (this.gone) {
      const p = this.gone;
      p.t -= dt;
      p.x += Math.cos(p.h) * 1.3 * dt;
      p.z += Math.sin(p.h) * 1.3 * dt;
      walk(p, dt);
      p.umbrella = wetNow;
      if (p.t < 0) this.drop(p), (this.gone = null);
    }
    cabin.riderSway = car.lateral;
    void clock, nav, people;
  }

  /** Where the raised hand is; and, after a while without one, a call from the dispatcher. */
  waving(p, ahead, d, dt) {
    const { hud, car, first, nav } = this.g, here = p && this.comes(p, d);
    this.sees = p && (ahead || here) ? p : null;
    if (this.sees) {
      const at = -(p.x - car.x) * Math.sin(car.h) + (p.z - car.z) * Math.cos(car.h) > 0 ? 'δεξιά' : 'αριστερά';
      this.empty = 0;
      return hud.prompt(first.on ? first.line(here ? 'here' : at) : here ? 'Σταματήστε εδώ. Θα έρθει ο πελάτης' : `Κάποιος κάνει νόημα ${at}`);
    }
    hud.prompt(first.on ? first.line('') : '');
    this.empty += dt;
    this.unseen += dt;
    if (this.empty < this.level.call || !this.hail.length) return;
    this.empty = -this.level.call / 2;
    const h = [...this.hail].sort((a, b) => Math.hypot(a.x - car.x, a.z - car.z) - Math.hypot(b.x - car.x, b.z - car.z))[0];
    const e = nav.nearest(h.x, h.z, 30, (q) => q.main && q.name)?.e, st = e && nav.names[e.name];
    if (!st) return;
    const [k] = this.closest(h.x, h.z), rel = this.bearing(h.x, h.z);
    this.say(`Κέντρο: πελάτης ${bare(st[0])}, κοντά ${k[0]}. ${rel[0]}.`, `Dispatch: passenger on ${bareEn(st[1] || st[0])}, near ${k[1]}. ${rel[1]}.`, 'base');
  }
  /** A shift begins: the map says where the cab stands. Not to somebody new, who has nowhere to go yet: for them it is only marked on it. */
  whereabouts() {
    const { car, first, map, nav } = this.g;
    if (first.on) return map.start(car);
    const [k, d] = this.closest(car.x, car.z), at = nav.under(car, 40, (e) => e.main && e.name), st = at && nav.names[at.e.name][0];
    const known = d < 900 || !st;
    map.begin({ x: car.x, z: car.z, h: car.h }, ['Είστε', known ? `${d < 150 ? '' : 'κοντά '}${k[0]}` : `στην οδό ${bare(st)}`, known && st ? `στην οδό ${bare(st)}` : '']);
  }
  closest(x, z, not) {
    return this.known.filter((k) => k[1] !== not).map((k) => [k, Math.hypot(k[2] - x, k[3] - z)]).sort((a, b) => a[1] - b[1])[0];
  }
  /** Ahead, behind, left or right of the driver, in words. */
  bearing(x, z) {
    const { car } = this.g, a = Math.atan2(z - car.z, x - car.x) - car.h, u = Math.cos(a), v = Math.sin(a);
    return Math.abs(u) > Math.abs(v) ? (u > 0 ? ['Ευθεία μπροστά σας', 'Straight ahead of you'] : ['Πίσω σας', 'Behind you']) : v > 0 ? ['Στα δεξιά σας', 'To your right'] : ['Στα αριστερά σας', 'To your left'];
  }

  /** was: the same ride, before the page was closed. */
  board(p, was) {
    const { car, sound, hud, people, weather } = this.g;
    voiceFor(p, this.fresh);
    this.tourist = p.tourist;
    const dest = was?.dest || this.asked(this.bound?.to) || this.destination();
    if (!dest) return void (this.wait = 10); // nothing around here either: in a few seconds once more
    this.learn(dest);
    if (!was) this.leaves(dest);
    this.bound = null;
    this.drop(p);
    people.setRider(p);
    if (!was) sound.door();
    if (sound.mute) hud.toast('Οι φωνές είναι κλειστές. Με το K ανοίγουν.');
    this.state = 'ride';
    if (was) this.detour.turn = -1; // meanwhile a street may have closed
    const plan = this.ways.plan(car, dest), dist = plan ? plan.dist : Math.hypot(dest.x - car.x, dest.z - car.z) * 1.4;
    this.g.pieces?.hold('ride', this.g.pieces.along(dest, plan?.legs)); // also when it is not where they first wanted to go
    this.ride = {
      p, dest, plan, dist, left: dist, best: dist, expect: dist / this.level.pace + 35, t: 0, held: 0, km: 0, wait: 0, hits: 0, hurt: 0, asks: 0, help: 0, lead: 0, mood: 0, tourist: this.tourist,
      moan: 0, chat: SMALL[0] + Math.random() * 8, chats: 0, missed: 0, guide: 3, said: new Set(), travel: car.travel, wet: weather.rain > 0.1,
    };
    this.queue.length = 0;
    this.tape.clear();
    this.hush = 0.7;
    this.tell([dest.ask]);
    this.ride.first = !this.done;
    const soon = (lines) => this.g.sound.preload(lines.map((l) => l[p.tourist ? 1 : 0]), p.voice), first = plan ? this.ways.now(plan).slice(0, 2) : [];
    soon([dest.ask, ...first]);
    this.talk.streets(p.voice).then(() => soon(first)); // the same with the names of the streets
    if (this.ride.first && plan && !was) this.queue.push(Object.assign([], { 3: true, way: () => this.unasked() }));
    hud.job(dest, !was?.arrow && !bought.guided, this.ride.first, was?.extra);
    hud.prompt('');
    const from = (this.ride.start = was?.start || { x: car.x, z: car.z });
    this.g.map.ride(from, { x: dest.px, z: dest.pz });
    if (!was) this.workshop.board(this.ride), this.smell.board(this.ride);
    this.talk.board(this.ride, was);
    if (was?.quits) (this.queue.length = 0), (this.ride.out = this.t || 0.01); // they were about to get out, and still are
    if (!this.ride.first && !was) this.refusal.begin(); // the first of all is a lesson
    if (this.tape.short && (this.tape.on || this.tape.flat)) hud.onSoon?.(true); // it has the whole ride to come
    this.g.record.board(this.ride);
    this.g.record.note('board', { ride: this.ride.key, metres: Math.round(dist), rank: this.rank, tourist: !!p.tourist, alone: Math.round(this.t - this.freeAt), ...(was && { again: true }) });
  }

  riding(dt, speed) {
    const R = this.ride, { car, hud, sound, cabin, clock, weather } = this.g;
    R.t += dt;
    const step = Math.abs(car.travel - R.travel) / 1000;
    R.travel = car.travel;
    R.km += step;
    if (speed < 3) R.wait += dt;
    const tariff = clock.hour < 5 ? 2 : 1;
    R.way = (R.way ?? (R.km - step) * RATES[tariff]) + step * RATES[tariff]; // each kilometre at the tariff of its own hour: what has been driven gets no dearer at midnight, and no cheaper at five
    const still = 1.8 + (R.wait / 3600) * WAITING, fare = still + R.way;
    R.most = still + R.way * Math.min(1, (R.dist * 1.4 + 200) / 1000 / (R.km || 1)); // nobody pays for a tour of the city
    const shown = Math.floor(fare * 20) / 20;
    if (shown !== R.shown || tariff !== R.tariff) {
      if (R.shown !== undefined) sound.meter();
      Object.assign(R, { shown, tariff });
      cabin.drawMeter(shown, tariff, true);
    }
    const d = Math.min(Math.hypot(R.dest.x - car.x, R.dest.z - car.z), Math.hypot(R.dest.px - car.x, R.dest.pz - car.z));
    if (d < R.dest.radius && !R.told && !R.quits) {
      R.told = true;
      const side = this.bearing(R.dest.px, R.dest.pz);
      this.cut(`Εδώ είμαστε! ${side[0]}. Σταματήστε όπου μπορείτε.`, `Here we are! ${side[1]}. Stop anywhere you can.`);
    } else if (d > R.dest.radius * 2.2) R.told = false;
    if (d < 200) this.talk.weigh(); // so that the verdict is there when the cab stops
    this.refusal.update(dt);
    if (R.out && !R.quits && this.t - R.out > ORDER) R.out = 0;
    if (R.out && this.stopFor > 0.2 && (R.quits || d > this.close(R))) return this.putOut();
    const short = d > R.dest.radius && d < R.dest.radius + SHORT;
    if (R.out ? this.stopFor > 0.2 : d < R.dest.radius ? this.stopFor > 0.9 : short && this.stopFor > 2 && !this.stuck()) {
      hud.prompt('');
      this.signFor = 0;
      if (!R.turns && !/listening|air/.test(this.talk.state)) return this.talk.stop(), this.arrive(fare);
      this.state = 'paying';
      R.fare = fare;
      R.marks = null;
      R.rest = 0;
      return;
    }
    // stopped nearly there, and wondering why nobody gets out
    if (d < HINT && this.stopFor > 2.5 && this.stopFor - dt <= 2.5 && !this.stuck()) this.sign(`Λίγο ακόμα: ${Math.round(d / 10) * 10} μέτρα, ${side(this.bearing(R.dest.px, R.dest.pz)[0])}`, 7);
    if (this.signFor > 0 && (this.signFor -= dt) <= 0) hud.prompt('');
    this.talk.update(dt, d);
    if (R.quits) {
      // the way and the small talk are over
      if (!this.talk.busy && (R.quits.again -= dt) < 0) (R.quits.again = AGAIN), this.say(...(R.quits.halt || HALT), undefined, true);
      return;
    }

    R.moan -= dt;
    if (R.first) this.early(R, dt);
    else if ((R.lost || 0) < MOANS && R.left > R.best + this.level.stray && R.moan < 0) {
      R.moan = 45;
      R.best = R.left;
      R.lost = (R.lost || 0) + 1;
      this.g.record.note('astray', { left: Math.round(R.left) });
      this.cut(...pick([['Μα πού πάμε; Απομακρυνόμαστε.', "Where are we going? We're getting further away."], ['Μήπως πήρατε λάθος δρόμο;', 'Did you take a wrong turn?'], ['Από εδώ πάτε εσείς;', 'This is the way you go?']]));
    }
    if (speed < 1 && this.stuck()) R.held += dt;
    this.bump(R, dt);
    if (R.quits) return;
    this.workshop.update(R, d);
    this.treat.update(R, d);
    this.smell.update(R, d);
    this.admire.update(R, d);
    // the driver has nothing to say: first the passenger brings something up, after that it is only small talk
    if (R.chats < SMALL.length && this.hush < -1.5 && !this.asking && !this.queue.length && !this.talk.on && (R.chat -= dt) < 0 && !this.turning && !this.refusal.step && !R.quits && !this.g.onair?.soon && !this.workshop.waits(R, d)) {
      if (d > 260) {
        if (R.chats || !this.talk.bring(R)) this.startTalk();
        R.chats++;
      }
      R.chat = (SMALL[R.chats] || 0) + Math.random() * 15;
    }
    if ((R.guide -= dt) < 0) {
      R.guide = R.lead ? 0.4 : 1.2;
      this.guide(R, d, speed);
    }
  }
  /** The cab has run into something: it costs a part of the tip, and after too many they get out. Not on the first ride of all, and not when they are nearly there. */
  bump(R, dt) {
    const { car, hud, record } = this.g, b = feel(R, car.hits, dt, R.first || this.here);
    if (!b) return;
    if (b.says === 'enough') return this.quit(pick(ENOUGH), 'had enough', 'Ο πελάτης κατέβηκε χωρίς να πληρώσει', STOP);
    const { busy } = this.talk;
    let line = null;
    if (b.says === 'last') {
      record.note('last warning', { hits: R.hits, hurt: Math.round(R.hurt * 100) / 100 });
      this.hold();
      const says = pick(LAST);
      if (busy) this.sign('Άλλο ένα τέτοιο και ο πελάτης κατεβαίνει'); // this has to be read, whatever is being said
      else line = this.kept(says, (to) => this.say(...says, undefined, true, undefined, to));
    } else if (b.says === 'heavy' || (b.says && !busy)) {
      const says = pick(b.says === 'heavy' ? [...OUCH, ...HEAVY, ...(b.car ? UNSEEN : [])] : LIGHT);
      line = this.kept(says, (to) => this.cut(...says, true, to));
    }
    this.tape.moment(b.ago, { worth: (line ? 2 : 1) + b.v / 100, force: b.v, line, meter: [R.shown, R.tariff] });
    if (!R.first && R.hurt - b.cost < 0.99) hud.toast(R.hurt > 0.99 ? 'Το τιπ πάει, το χάσατε' : `Το τρακάρισμα κόβει ${Math.round(b.cost * 100)}% από το τιπ`);
  }
  /** The same on the first ride: sooner, with the way back, and no harm done. */
  early(R, dt) {
    R.off = R.left > R.best + EARLY.stray ? (R.off || 0) + dt : 0;
    const w = R.off > EARLY.sure && R.moan < 0 && (R.warned || 0) < EARLY.most && this.way(R);
    if (!w) return;
    R.warned = (R.warned || 0) + 1;
    R.moan = EARLY.moan;
    R.best = R.left;
    R.off = 0;
    R.lead = EARLY.lead;
    this.g.record.note('astray', { left: Math.round(R.left), early: true });
    this.arrow(true);
    this.follow(R, w);
    this.guideTo(R, w, pick([['Μήπως πήρατε λάθος δρόμο;', 'Did you take a wrong turn?'], ['Μα πού πάμε; Απομακρυνόμαστε.', "Where are we going? We're getting further away."]]));
  }
  /** How near to the destination it counts as having brought them there. */
  close(R) {
    return Math.max(CLOSE, R.dest.radius + SHORT);
  }
  /** Whether the destination is close enough for that. */
  get here() {
    const R = this.ride, { car } = this.g;
    return !!R && Math.min(Math.hypot(R.dest.x - car.x, R.dest.z - car.z), Math.hypot(R.dest.px - car.x, R.dest.pz - car.z)) < this.close(R);
  }
  /** The driver has told them to get out. They do as soon as the cab stands, and pay only if they are where they wanted to go. */
  out() {
    const R = this.ride;
    if (!R || (this.state !== 'ride' && this.state !== 'paying')) return;
    this.g.record.note('out', { near: this.here, left: Math.round(R.left) });
    this.leaving(R, !this.here);
  }
  /** The passenger wants to get out, whatever the driver says: as soon as the cab stands, wherever that is, and without paying. It is never forgotten.
      line: what they say as they go, what: its name in the log, toast: what the driver reads then, if anything, halt: what they say while it still moves. */
  quit(line, what, toast, halt) {
    const R = this.ride;
    if (!R || this.state !== 'ride' || R.quits) return;
    R.quits = { line, what, toast, halt, again: AGAIN };
    this.leaving(R, !!toast, halt);
  }
  /** Nothing else is said or done any more, except that they ask for the cab to stop. unpaid: and the driver reads what that means. */
  leaving(R, unpaid, halt = HALT) {
    this.refusal.end(); // whatever they were haggling about
    this.talk.stop();
    this.hold(false, true);
    this.g.sound.hushNow();
    this.queue.length = 0;
    this.hush = 0;
    R.out = this.t || 0.01;
    if (this.stopFor > 0.2) return;
    this.say(...halt, undefined, true);
    if (unpaid) this.g.hud.toast('Μόλις σταματήσετε, ο πελάτης κατεβαίνει χωρίς να πληρώσει', 5);
  }
  /** Far from where they wanted to go: they leave, and keep their money. */
  putOut() {
    const R = this.ride, { hud, record } = this.g, { line, what, toast } = R.quits || { line: pick(PUTOUT), what: 'put out', toast: 'Ο πελάτης κατέβηκε χωρίς να πληρώσει' };
    record.note(what, this.progress(R));
    this.freeAt = this.t;
    record.end(R, 'left');
    this.say(...line);
    hud.prompt('');
    this.signFor = 0;
    if (toast) hud.toast(toast, 5);
    this.goodbye(R);
    this.wait = 4;
  }
  /** At the kerb: let a story finish, find the wallet, hear what the ride was worth. But they have arrived, and nobody sits there for long. */
  paying(dt, speed) {
    const R = this.ride;
    if (speed > 3) return (this.state = 'ride'), (R.purse = false);
    this.talk.update(dt, 0);
    if (this.talk.busy) {
      // the driver may talk for as long as they like. The passenger only finishes what they were saying
      R.rest = /listening|air/.test(this.talk.state) ? 0 : R.rest + dt;
      R.purse = false;
      R.marks = null;
      if (R.rest < REST) return;
      this.talk.stop();
      this.g.sound.hushNow();
      this.hush = 0;
    }
    if (!R.marks) {
      const m = (R.marks = { t: 0 }); // what the whole conversation was worth: asked for while the last words are still in the air
      Promise.resolve(this.talk.weigh()).then((v) => (m.is = v || null));
    }
    R.marks.t += dt;
    if (this.hush > 0) return;
    if (R.marks.is !== undefined || R.marks.t > (R.out ? 1.5 : WALLET)) return this.arrive(R.fare, R.marks.is);
    if (R.purse || R.out) return;
    R.purse = true;
    this.queue.length = 0;
    this.say(...pick(PAYING), undefined, true);
  }

  repeat() {
    if (this.state !== 'ride') return;
    this.talk.stop();
    this.say(...this.ride.dest.ask, undefined, true);
  }

  /** Waiting at a red light, behind others or for the police is nobody's fault. */
  stuck() {
    const { car, traffic, street } = this.g, c = Math.cos(car.h), s = Math.sin(car.h);
    if (street?.police?.holds) return true;
    if ([...traffic.cars, ...traffic.cabs].some((o) => { const x = o.x - car.x, z = o.z - car.z, u = x * c + z * s; return u > 2 && u < 10 + (o.len || 4.4) / 2 && Math.abs(z * c - x * s) < 2.4; })) return true;
    return this.red();
  }
  /** The light ahead is red, and will still be so many seconds from now. */
  red(secs = 0) {
    const { car, nav, traffic } = this.g, h = this.ways.here(car);
    if (!h) return false;
    const [, , dx, dz] = nav.at(h.e, h.s, 1), dir = dx * Math.cos(car.h) + dz * Math.sin(car.h) >= 0 ? 1 : -1, left = dir > 0 ? h.e.len - h.s : h.s;
    return left < 45 && nav.signal(h.e, dir, traffic.time) > 0 && nav.signal(h.e, dir, traffic.time + secs) > 0;
  }

  /** A guided turn is close: no time to start a conversation. */
  get turning() {
    const R = this.ride;
    return !!(R?.lead && R.next && R.plan?.turns[0]?.at < 130);
  }

  // ---------------------------------------------------------------- asking the way
  /** What the next question costs, as a part of the tip. Nothing while the passenger is still leading you. */
  price(R) {
    return R.lead || R.asks < this.level.free ? 0 : Math.max(0, Math.min(this.level.cost, MOST - R.help));
  }
  /** The button for the lost: an arrow over the road until the cab gets there, for half the fare. On the first ride it is free, and comes by itself after a wrong turn. given: it did. */
  arrow(given = false) {
    const R = this.ride;
    if (this.state !== 'ride' || R.arrow || (bought.guided && !given)) return; // nobody pays half a ride for what the GPS says anyway
    R.arrow = true;
    R.given = given;
    this.g.record.note('arrow', { ...(given && { given }), t: Math.round(R.t), left: Math.round(R.left) });
    this.g.hud.job(R.dest, false, false, R.extra || this.refusal.offer); // the arrow needs no words, and the note has said what it costs
  }
  /** The GPS has gone off, or on: only without it is there an arrow to pay for. */
  guided() {
    const R = this.ride;
    if (this.state === 'ride' && !R.arrow) this.g.hud.job(R.dest, !bought.guided, R.first, R.extra || this.refusal.offer);
  }
  /** Turns the arrow, once the camera has: it goes by what is on the screen, also when the driver looks aside. */
  point(camera) {
    const R = this.ride;
    this.flag(camera, this.state === 'free' && !this.g.map.open ? this.sees : null);
    if (this.state !== 'ride' || !R.arrow) return this.g.hud.arrow(null);
    const m = camera.matrixWorld.elements, x = R.dest.x - camera.position.x, z = R.dest.z - camera.position.z;
    const right = x * m[0] + z * m[2], ahead = -x * m[8] - z * m[10];
    this.g.hud.arrow(Math.atan2(right, ahead));
  }
  /** A «Ταξί!» over the head of whoever is waving, at every rank: a raised arm is easy to miss among the people walking by. */
  flag(camera, p) {
    const { hud, city } = this.g;
    if (!p) return hud.flag(null);
    const m = camera.matrixWorld.elements, lens = camera.projectionMatrix.elements;
    const x = p.x - camera.position.x, y = city.H(p.x, p.z) + 2.35 - camera.position.y, z = p.z - camera.position.z;
    const ahead = -(x * m[8] + y * m[9] + z * m[10]);
    if (ahead < 1) return hud.flag(null);
    hud.flag(((x * m[0] + y * m[1] + z * m[2]) / ahead) * lens[0], ((x * m[4] + y * m[5] + z * m[6]) / ahead) * lens[5]);
  }
  /** A question about the way. kind: place, turn, right (am I going right?), far or again. */
  ask(kind) {
    const R = this.ride;
    if (this.state !== 'ride') return;
    R.ask = null;
    const which = kind !== 'far' && kind !== 'again', plain = which && kind !== 'place' && R.t - R.askedAt < TWICE; // they did not follow, or did not know the streets
    if (which) R.askedAt = R.t;
    this.g.record.note('way', { kind, cost: which ? this.price(R) : 0, ...(plain && { plain }) });
    if (kind === 'again') return this.repeat();
    if (which) this.charge(R);
    const lines = Object.assign([], { 3: true, way: () => this.lines(R, kind, plain) });
    this.queue.unshift(lines);
  }
  charge(R) {
    const cost = this.price(R);
    R.missed = 0;
    if (cost) this.g.hud.toast(`Η ερώτηση κόβει ${Math.round(cost * 100)}% από το τιπ`);
    R.help += cost;
    if (!R.lead || R.unasked) R.asks++, (R.lead = this.level.lead), (R.unasked = false); // asking again while being led does not start it over
    const w = this.way(R);
    if (w) this.follow(R, w);
  }
  /** The first turn, before anybody has asked for it. */
  unasked() {
    const R = this.ride, w = this.way(R);
    R.lead = 1;
    R.unasked = true;
    this.follow(R, w);
    return this.ways.now(w).slice(0, w.back ? 2 : 1);
  }
  lines(R, kind, plain) {
    const w = this.way(R);
    if (!w) return [["Ούτε κι εγώ ξέρω από εδώ...", "I don't know from here either..."]];
    if (kind === 'far') return [[`Έχουμε ακόμα ${metres(w.dist)[0]}.`, `We still have ${metres(w.dist)[1]}.`]];
    const now = plain ? this.ways.plain(w) : this.ways.now(w);
    this.follow(R, w);
    if (kind === 'place') return [...this.where(R, w), ...(this.rank < 2 ? now.slice(0, w.back ? 2 : 1) : [])];
    if (kind === 'right') return [w.back || w.dist > R.best + 250 ? WRONG : FINE, ...now];
    return now;
  }
  /** The way, in the passenger's own voice, with the next move on the sign as well. */
  direct(lines) {
    this.sign(lines.find((l) => /δεξιά|αριστερά|αναστροφή|απέναντι/.test(l[0]))?.[0] || lines[0][0], 9);
    if (!this.talk.speak(lines)) this.queue.unshift(...lines.map(([el, en]) => [el, en, undefined, true]));
  }
  way(R) {
    return (R.plan = this.ways.plan(this.g.car, R.dest, R.plan) || R.plan);
  }
  facts(R) {
    const w = this.way(R);
    return w ? this.ways.facts(w, R.dest) : '';
  }

  /** The way a passenger explains a place: what it is near, which side of town, which avenues lead there. */
  where(R, w) {
    const { nav, car } = this.g, D = R.dest, out = [];
    const [k, d] = this.closest(D.px, D.pz, D.en);
    const st = nav.names[D.e.name] || [''];
    let corner = null;
    for (const n of D.s < D.e.len / 2 ? [D.e.a, D.e.b] : [D.e.b, D.e.a])
      corner ??= nav.nodes[n].out.map((o) => o.e).filter((e) => e.name && e.name !== D.e.name && e.cls < 5).sort((a, b) => a.cls - b.cls)[0];
    const c = corner && nav.names[corner.name];
    const spot = beside(k[0], k[1])[d < 170 ? 0 : d < 650 ? 1 : 2];
    if (this.known.some((q) => q[1] === D.en)) out.push([`${spot[0]}.`, `${spot[1]}.`]);
    else out.push([`${spot[0]}${st[0] ? `, στην οδό ${bare(st[0])}` : ''}${c ? `, γωνία με ${bare(c[0])}` : ''}.`, `${spot[1]}${st[0] ? `, on ${bareEn(st[1] || st[0])}` : ''}${c ? `, corner of ${bareEn(c[1] || c[0])}` : ''}.`]);
    const t = TOWARDS[(Math.round(Math.atan2(D.pz - car.z, D.px - car.x) / (Math.PI / 4)) + 8) % 8];
    out.push(w.dist < 600 ? [`Πολύ κοντά είμαστε, ${t[0]}.`, `We're very close, ${t[1]}.`] : [`${cap(metres(w.dist)[0])} από εδώ, ${t[0]}.`, `${cap(metres(w.dist)[1])} from here, ${t[1]}.`]);
    const roads = this.ways.roads(w);
    if (roads) out.push(roads);
    return out;
  }

  /** Once asked, a passenger sees you through: a word before the turn, then the next one, and no fuss if you miss it. */
  follow(R, w) {
    const t = w.turns[0];
    R.next = t ? { exit: t.exit, left: w.dist, told: t.at < 45 } : null;
    if (t) this.g.sound.preload([this.ways.remind(w), ...w.turns.slice(1, 2).map((u) => this.ways.act(u))].map((l) => l[R.tourist ? 1 : 0]), R.p.voice);
    else R.lead = 0;
  }
  guide(R, d, speed) {
    const { car } = this.g, w = this.way(R);
    if (!w) return;
    R.left = w.dist;
    if (!w.back) R.best = Math.min(R.best, w.dist);
    if (d < R.dest.radius) return;
    if (this.rank < 2 && R.t > 8) {
      // a beginner hears it when things go well
      const once = (k, el, en) => !R.said.has(k) && !this.queue.length && (R.said.add(k), this.tell([[el, en]]));
      if (d < 420) once('near', 'Πλησιάζουμε. Λίγο ακόμα.', "We're getting close. Just a bit more.");
      else if (w.dist < R.dist * 0.45 && w.dist < R.best + 30) once('half', 'Ωραία, καλά πάμε.', 'Good, we are on the right track.');
    }
    if (!R.lead || !R.next || this.queue.some((q) => q[3])) return;
    const t = w.turns[0], N = R.next, other = !t || t.exit[0] !== N.exit[0];
    if (N.exit.includes(w.from.e.i) || (w.kept && other)) {
      // that one is done
      if (--R.lead > 0 && t) (R.next = null), this.follow(R, w), t.at < 25 + speed * 3.4 ? this.nudge(R, w) : this.guideTo(R, w);
      else (R.lead = 0), (R.next = null);
    } else if (other) {
      // another street than the one that was meant: just as good, or a small detour
      const longer = w.back || w.dist > N.left + 30;
      if (longer) this.g.record.note('missed');
      if (longer && R.first) this.arrow(true);
      if (++R.missed > MISSED) return void ((R.lead = 0), (R.next = null)); // they go where they like, and can ask
      if (R.first) R.best = w.dist; // this is the word about it
      this.follow(R, w);
      this.guideTo(R, w, longer && PASSED);
    } else if (!N.told && Math.abs(car.v) > 0.5 && t.at < 22 + speed * 3.4) t.at > 8 ? this.nudge(R, w) : (N.told = true);
    N.left = Math.min(N.left, w.dist);
  }
  /** Right before the turn. */
  nudge(R, w) {
    R.next.told = true;
    this.way1([this.ways.remind(w)]);
  }
  guideTo(R, w, first) {
    this.way1([...(first ? [first] : []), ...this.ways.now(w).slice(0, w.back ? 2 : 1)]);
  }
  /** Directions that nobody asked for just now: never over a story, those only go on the sign. */
  way1(lines) {
    if (this.talk.busy) return this.sign(lines.at(-1)[0], 7);
    this.hold();
    this.direct(lines);
  }

  /** How much of a story's worth reaches the tip: newcomers have an easy audience, old hands are expected to deliver. */
  thrill(w) {
    return 3 * (Math.min(3, w) / 3) ** this.level.ear;
  }

  /** The same, as it is written: ×1,4. */
  shown(w) {
    return Math.round(this.thrill(w) * 10) / 10;
  }

  arrive(fare, verdict) {
    const R = this.ride, { hud, sound } = this.g;
    this.refusal.settle(true); // a short way: they were still waiting for an answer, and here they are
    const tour = fare > R.most + 0.4;
    fare = Math.max(4, Math.min(fare, R.most));
    const late = Math.max(0, (R.t - R.held) / R.expect - 1), { dent } = this.level;
    const round = (n) => Math.max(1, Math.min(5, Math.round(n * 2) / 2)), way = 5 - Math.min(2, late * 1.6) - (R.lost || 0) * 0.4 + Math.max(-0.5, Math.min(0.5, R.mood * 0.25));
    const stars = round(way - R.hits * dent), kept = round(way); // crashes cost stars too, but what they cost of the tip stands on the receipt by itself
    const tip = Math.round(fare * Math.max(0, (kept - 2.5) / 2.5) * (0.22 + Math.random() * 0.12) * (R.wet ? 1.3 : 1) * (1 + Math.max(-0.3, Math.min(0.6, R.mood * 0.15))) * 10) / 10;
    // the story is paid for on its own, however late they are
    let times = R.worth || 0;
    if (verdict) times = verdict.mean ? 0 : Math.max(worth(verdict), (worth(verdict) + times) / 2);
    times = this.shown(times);
    const story = Math.round(fare * times * 10) / 10;
    const cut = Math.round((tip + story) * R.help * 10) / 10; // what the questions about the way cost
    const bumps = Math.round((tip + story - cut) * Math.min(1, R.hurt || 0) * 10) / 10;
    const half = R.arrow && !R.first ? Math.round(fare * ARROW * 10) / 10 : 0;
    if (R.turns) this.talk.keep(verdict, times);
    const before = this.rank, extra = R.extra || 0; // promised when the driver would not go there
    this.money += fare + tip + story + extra - cut - bumps - half;
    this.done++;
    if (stars >= 3) this.good++;
    this.g.record.note('paid', { ...this.progress(R), fare, tip, story, cut, ...(R.hurt && { bumps, hurt: Math.round(R.hurt * 100) / 100 }), half, ...(extra && { extra }), tour, stars, times, ...(R.turns && !verdict && { unmarked: true }) });
    this.shift++;
    this.freeAt = this.t;
    this.g.record.end(R, 'paid', { fare, tip: tip + extra, story, cut: Math.round((cut + bumps + half) * 10) / 10, stars, times });
    this.stars.push(stars);
    this.save();
    this.g.streets?.settle();
    const done = this.workshop.arrive(R);
    const bye = done ? done : times >= 0.8 && R.hurt > 0.6 ? KEPT : times >= 2 ? pick(PARTING.great) : times >= 0.8 ? pick(PARTING.good) : stars >= 4.5 ? pick([['Ευχαριστώ πολύ, κρατήστε τα ρέστα!', 'Thank you, keep the change!'], ...(R.arrow || bought.guided ? [] : [['Τέλεια, ούτε GPS δεν χρειαστήκατε!', "Perfect, you didn't even need GPS!"]])]) : stars >= 3 ? [['Ευχαριστώ, καλή συνέχεια.', 'Thanks, have a good one.']][0] : [['Επιτέλους. Αντίο.', 'Finally. Goodbye.']][0], last = this.kept(bye, (to) => this.say(...bye, undefined, undefined, undefined, to));
    // what the passenger writes on it when no story was told, and the ride by its name on the server, for whoever wants to send it to a friend
    const line = remark({ hits: R.hits, tour, late, lost: R.lost, arrow: R.arrow, asks: R.asks, wet: R.wet, tourist: R.tourist, stars, talked: !!R.turns }, this.wrote);
    this.wrote = [...(this.wrote || []), line].slice(-6);
    this.paper = 0;
    const deal = this.talk.tells(), pass = !deal && this.shift === 1 && this.talk.price; // on the first one of a shift
    if (pass) this.g.record.note('pass', { at: 'receipt' });
    if (verdict?.mean) this.tape.mark(0, true);
    const film = this.tape.cut() ?? this.tape.quick(last), paper = { remark: words(line, TALK), to: plain(R.dest.el.replace(/^(στ[ηο]ν?|στους|στις|στα) /, '')), fare, tour, tip, extra, cut, bumps, half, stars, story: R.turns ? { sum: story, times, el: verdict?.title, remark: verdict?.remark } : null };
    this.slip = this.g.record.session ? { ride: R.key, line, clip: film && { ...film, paper, mark: { x: R.dest.px, z: R.dest.pz }, meter: film.peak?.meter ?? [R.shown, R.tariff], who: R.p, mood: film.peak?.force ? Math.min(-1, R.mood) : R.mood } } : null;
    if (this.slip?.clip) this.g.record.note('film', { of: film.lines ? 'talk' : film.flat ? 'map' : film.peak.force ? 'crash' : 'speed' });
    hud.receipt({ ...paper, pass, deal, sends: this.slip && (film ? 'clip' : 'slip'), next: this.next, rank: this.rank > before ? { ...this.level, el: title(this.level) } : null });
    sound.cash();
    this.goodbye(R, R.dest.walk);
    this.wait = R.turns ? 10 : 5.5;
  }
  /** They get out and walk away, and the cab is free. to: the way to the door, if it is known. */
  goodbye(R, to) {
    const { car, people, cabin, hud, sound } = this.g;
    sound.door();
    people.setRider(null);
    const c = Math.cos(car.h), s = Math.sin(car.h);
    const p = Object.assign(R.p, { x: car.x - c * 0.75 - s * 1.45, z: car.z - s * 0.75 + c * 1.45, h: car.h + Math.PI / 2, wave: 0, stride: 0, phase: 0, t: 3 });
    if (to && this.g.city?.barred(car.x, car.z, ...to[0])) to = null; // not through the rail of an avenue
    // to the door of the house if the way there is known; if that is on the other side of the road, round behind the cab
    const over = to && (to[0][1] - car.z) * c - (to[0][0] - car.x) * s < 1.5;
    // or on to the pavement by the door, and away like anybody else
    const near = !to && this.g.nav.nearest(p.x, p.z, 30, (e) => e.cls < 5 && (people.path(e, 1) || people.path(e, -1)));
    const [ex, ez, dx, dz] = near ? this.g.nav.at(near.e, near.s, 1) : [0, 0, 1, 0], sgn = (p.z - ez) * dx - (p.x - ex) * dz > 0 ? 1 : -1, P = near && people.path(near.e, sgn);
    if (to) people.send(p, [...(over ? [1.6, -1.7].map((v) => [car.x - c * 3.6 - s * v, car.z - s * 3.6 + c * v]) : []), ...to], over ? 3 : 0);
    else if (P) {
      Object.assign(p, { lane: Math.random(), shy: 0, v: 1.25, dodge: 0, brolly: true, held: 0 });
      people.enter(p, near.e, sgn, Math.min(Math.max(near.s, P[0]), P[1]), dx * c + dz * s > 0 ? 1 : -1);
      people.walkers.push(p);
    } else people.actors.push((this.gone = p));
    this.queue.length = 0;
    this.tape.clear();
    this.hold(false, true);
    this.refusal.end();
    this.workshop.end(R);
    this.g.map.ride(null, null);
    hud.job(null);
    this.empty = this.unseen = 0;
    cabin.drawMeter(0, 1, false);
    hud.stats(this);
    this.talk.leave();
    this.ride = null;
    this.state = 'leaving';
  }
}
