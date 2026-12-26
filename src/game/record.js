// Tells our own server how a shift goes: how long, which rides, what was said. See app/play. The game never waits for it, except
// that nobody can talk before the shift has been written down (`ready`), and nothing goes wrong here if it fails.
import { CITY } from '#here';
import { killed, LEVEL, OPEN } from '../level.js';
import { APP, came } from '../ui/where.js';

const uuid = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));
const send = async (what, data) => {
  const r = await fetch('play/' + what, { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  if (!r.ok) throw new Error(what + ' ' + r.status);
  return r.json();
};
const quiet = (p) => void p.catch((e) => console.warn('[record]', e.message));
/** Left behind only by a page that was killed: see level.js. */
const write = (what) => {
  try {
    what ? sessionStorage.setItem(OPEN, JSON.stringify(what)) : sessionStorage.removeItem(OPEN);
  } catch {}
};
const EVERY = 30e3; // ms between two reports
const ROUTINE = new Set(['trail', 'used', 'speed']); // notes that come by the clock: nothing has happened
const MOST = 3000, BATCH = 500, LETTERS = 14e3; // notes in a shift; notes and letters in a report
/** On an iPhone or iPad: what it says about its iOS, and whether its Safari, which draws for every browser there, is one from before 26. Some of them say less than they are, so it is asked what it can do, too. On 25 Dec 2026 older iPhones
    lost their picture at every start, and nobody could tell from Chrome's number which ones those were. */
const ios = (ua) => / OS \d+_\d+/.test(ua) && { ios: ua.match(/ OS (\d+_\d+)/)[1].replace('_', '.'), ...(!globalThis.CSS?.supports?.('anchor-name', '--a') && { elder: true }) };
/** Which browser, roughly: enough to see where the game does not work. */
function browser() {
  const ua = navigator.userAgent, name = ['Edg', 'OPR', 'SamsungBrowser', 'FxiOS', 'Firefox', 'CriOS', 'Chrome', 'Version'].find((n) => ua.includes(n + '/')) || '?';
  return {
    browser: `${name === 'Version' ? 'Safari' : name} ${ua.split(name + '/')[1]?.match(/^\d+/)?.[0] || ''}`.trim(), system: ['Windows', 'Android', 'iPhone', 'iPad', 'Macintosh', 'CrOS', 'Linux'].find((n) => ua.includes(n)) || '?',
    ...ios(ua), app: APP, net: performance.getEntriesByType('navigation')[0]?.nextHopProtocol, size: [innerWidth, innerHeight, +devicePixelRatio.toFixed(2)], from: document.referrer && new URL(document.referrer).host,
  };
}

export class Record {
  constructor(stats) {
    this.stats = stats;
    this.ready = new Promise((ok) => (this.go = ok));
    this.secs = this.km = this.at = 0;
    this.thinned = {}; // of these seconds, those on a lower level of detail than the shift began with
    this.input = performance.now(); // when somebody last touched anything
    this.visit = uuid(); // this one time that the page is open
    this.log = []; // what happened and has not been sent yet
    this.uses = {};
    this.trail = [];
    this.notes = this.slow = this.trailAt = 0;
    this.known = new Set(); // what has gone wrong so far
    this.hitAt = -9;
    this.total = 0;
    this.since = Date.now();
    const by = came();
    quiet(send('open', by));
    this.note('open', { build: process.env.BUILD, ...browser(), ...(by.sent && { sent: true }), ...(by.via && { via: by.via }), ...(by.left && { left: by.app }) });
    if (killed) this.note('killed', killed);
    this.alive();
    addEventListener('error', (e) => this.fault('page', `${e.message} ${e.filename?.split('?')[0].split('/').pop() || ''}:${e.lineno}:${e.colno}`));
    addEventListener('unhandledrejection', (e) => this.fault('page', e.reason));
    for (const n of ['pointerdown', 'pointermove', 'keydown', 'touchstart']) addEventListener(n, () => (this.input = performance.now()), { passive: true });
    // the last chance to say anything, also when a phone puts the page away
    document.addEventListener('visibilitychange', () => {
      const away = document.visibilityState === 'hidden';
      this.note(away ? 'away' : 'back', away ? this.look?.() : undefined);
      if (away) this.beat(true);
      away ? this.mark(null) : this.alive(); // out of sight a phone may close what it likes
    });
    matchMedia('(orientation: portrait)').addEventListener?.('change', (e) => this.note('turned', { up: e.matches, size: [innerWidth, innerHeight] }));
    addEventListener('pagehide', () => {
      this.note('gone', this.look?.());
      this.beat(true);
      if (this.ride) this.end(this.ride, 'left', null, true);
      this.mark(null);
    });
  }
  /** Still here, and how full: see killed in level.js. Whoever is killed cannot say any more what it was. */
  alive() {
    if (document.hidden) return;
    const { stage, rides } = this.look?.() ?? {};
    this.mark({ since: this.since, build: process.env.BUILD, level: LEVEL, stage, rides, ...this.full?.() });
  }
  mark(what) {
    this.marked = what;
    write(what && { ...what, at: Date.now(), last: this.last });
  }

  // ---- notes for whoever tunes the game. lib/log.ts says what each one means. Never what somebody said: that has its own place.
  /** Something happened. */
  note(what, more = null) {
    if (this.notes++ < MOST) this.log.push([Math.round(performance.now() / 100) / 10, what, more]);
    if (ROUTINE.has(what)) return;
    this.last = more?.is ? `${what} ${more.is}` : what; // how far they were with paying
    if (this.marked) this.mark(this.marked); // only the time is new: in the middle of something is no moment to ask the game how it is
  }
  /** Something went wrong. */
  fault(where, e) {
    const why = String(e?.message || e);
    if (where !== 'page') console.warn(`[${where}]`, why);
    if (this.known.has(why)) return this.use('again: ' + why.slice(0, 60)); // sixty times a second is still one thing
    this.known.add(why);
    if (this.known.size <= 40) this.note('fault', { where, why: why.slice(0, 200) });
  }
  /** From here on there is less in the picture: about what this level has. */
  thin(to, scale) {
    this.level = to;
    this.note('thin', { to, scale: Math.round(scale * 100) / 100 });
  }
  /** A button or key, counted. */
  use(id) {
    this.uses[id] = (this.uses[id] || 0) + 1;
  }
  /** A bump, once however long it scrapes. */
  hit({ force, kind, way, was, them }, car, input) {
    const now = this.total + this.secs;
    if (force < 1.6 || now - this.hitAt < 3) return;
    this.hitAt = now;
    const kmh = (v) => Math.round(Math.abs(v) * 3.6), round = (a) => Math.round((Math.atan2(Math.sin(a), Math.cos(a)) * 18) / Math.PI) * 10;
    this.note('hit', {
      kind, force: +force.toFixed(1), kmh: kmh(car.v),
      ...(way && { was: kmh(was), at: round(Math.atan2(way[1], way[0]) - car.h), foot: input.brake > 0.2 ? 'brake' : input.gas > 0.2 ? 'gas' : '', wheel: Math.round(input.steer * 10) / 10 }),
      ...(them && { them: [kmh(them.v || 0), round((them.h || 0) - car.h)] }),
    });
  }
  /** The next report: as many of the notes as fit. */
  pack() {
    if (this.trail.length) this.note('trail', this.trail.splice(0));
    if (Object.keys(this.uses).length) this.note('used', this.uses), (this.uses = {});
    if (this.secs > 5) this.note('speed', { ms: Math.round(this.stats.ms * 10) / 10, slow: this.slow, scale: Math.round(this.stats.scale * 100) / 100, page: [this.stats.page, this.stats.draw, this.stats.calls, this.stats.triangles].map(Math.round), ...(this.stats.every > 1 && { every: this.stats.every }), ...(this.stats.card > 0 && { card: [this.stats.card, this.stats.dots].map((ms) => Math.round(ms * 10) / 10) }) }), (this.slow = 0);
    let size = 0, n = 0;
    while (n < Math.min(this.log.length, BATCH) && size < LETTERS) size += JSON.stringify(this.log[n++]).length;
    return n ? { visit: this.visit, items: this.log.splice(0, n) } : undefined;
  }
  /** car: where it is goes along with every word about the shift. */
  async start(data, car) {
    this.car = car;
    this.note('start', { hour: data.hour, weather: data.weather });
    for (const pause of [1000, 3000, 0]) {
      try {
        this.session = (await send('start', { ...data, ...this.place, city: CITY.id, visit: this.visit, by: came() })).session;
        break;
      } catch (e) {
        console.warn('[record]', e.message);
        if (/ 4(03|29)$/.test(e.message)) break; // no use asking again
        await new Promise((ok) => setTimeout(ok, pause));
      }
    }
    this.at = performance.now() - EVERY + 3e3; // soon the first time: some pages are gone within half a minute, and without a word
    this.go(!!this.session);
  }
  /** Whether somebody has touched anything lately. */
  get there() {
    return performance.now() - this.input <= 180e3;
  }
  /** Every frame of a shift. Only time that somebody is really there counts. */
  tick(dt, metres) {
    const now = performance.now();
    if (!this.there) return;
    this.secs += dt;
    if (this.level) this.thinned[this.level] = (this.thinned[this.level] || 0) + dt;
    this.km += metres / 1000;
    if (dt > 0.05) this.slow++;
    if (now - this.trailAt > 5e3) (this.trailAt = now), this.trail.push([Math.round(now / 1000), Math.round(this.car.x), Math.round(this.car.z), Math.round(Math.abs(this.car.v) * 3.6)]), this.alive();
    if (now - this.at > EVERY) this.beat();
  }
  beat(last) {
    this.at = performance.now();
    if (!this.session && !last) return;
    const log = this.pack();
    if (!this.session) return void (log && this.pass('log', log, last)); // somebody who never got to play
    if (last && this.secs < 1 && !log) return;
    const data = { session: this.session, seconds: this.secs, km: this.km, frameMs: this.stats.ms, ...(this.level && { thinned: this.thinned }), ...this.place, log };
    this.total += this.secs;
    this.secs = this.km = 0;
    this.thinned = {};
    this.pass('beat', data, last);
  }
  get place() {
    return { x: this.car.x, z: this.car.z };
  }
  pass(what, data, last) {
    if (last && navigator.sendBeacon?.('play/' + what, new Blob([JSON.stringify(data)], { type: 'application/json' }))) return;
    quiet(send(what, data));
  }

  // ---- a ride. R.key is its name on the server, R.talk what was said.
  board(R) {
    this.ride = R;
    R.key = uuid();
    R.from = { t: R.t, km: R.km, lines: R.talk.length }; // a ride that goes on after a break: what came before has been sent
    this.ready.then((on) => on && quiet(send('board', { session: this.session, ride: R.key, passenger: R.person?.name || '', voice: R.p.voice || '', tourist: !!R.tourist, destination: R.dest.el })));
  }
  end(R, outcome, paid, last) {
    this.ride = null;
    if (!this.session || !R.key) return;
    const { t, km, lines } = R.from;
    this.pass('ride', { session: this.session, ride: R.key, outcome, seconds: R.t - t, km: R.km - km, talk: R.talk.slice(lines).slice(-200), ...(paid && { paid }) }, last);
  }
}
