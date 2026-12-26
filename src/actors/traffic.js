// The other cars: in the city they are the same for everybody and the city says where they are, in the menu and without a connection they are our own.
import * as THREE from 'three';
import { BLACK, BOTH, COACH, Flow, HALF, LENS, LORRY, MOTO, POLICE, REFUSE, spun, TROLLEY, VAN } from '../game/flow.js';
import { fromBits } from '../game/decks.js';
import { DECK, LIT } from '../game/wire.js';
import { Hazards } from './hazard.js';
import { POLES, says } from './heavy.js';
import { pack, SPRUNG, STIFF, sway } from './sway.js';
import { delay, easing, heard, settle, turn, where } from './track.js';
import { CAB, POLICE as FORCED, PRIVATE, mount, plate } from './plates.js';
import { paintOf } from './vehicles.js';
import { PLATES } from '../level.js';

const _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _s = new THREE.Matrix4(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3(), _d = new THREE.Vector3();
const SALOON = new THREE.Color(0x060607), WHITE = new THREE.Color(0xf0f0ec), PLAIN = [VAN, LORRY, REFUSE]; // those that are white as a rule
const paint = ({ look, kind }) => (look === BLACK ? SALOON : look === POLICE || (PLAIN.includes(kind) && look % 9) ? WHITE : paintOf(look));
const FORCE = 127; // what a police car has in place of a licence
const FINE = 32 * Math.PI; // sixteen turns of a wheel: the same place, and the shader can tell
const STYLE = { [TROLLEY]: 1, [COACH]: 2, [LORRY]: 3, [REFUSE]: 4 };
const HERE = 45; // metres: whoever is as near as that is drawn even behind one's back, for their shadow and for a quick look round
const CUT = 2.5; // seconds without news, as far as this page has been awake: from then on they drive by themselves
const ZEBRA = 60; // metres: our walkers on a crossing, for whom the city's cars should stop
const STILL = 450; // milliseconds: whoever we have not heard of for so long has been standing there

export class Traffic extends Flow {
  /** count: how many of our own around us at an ordinary hour. most: to draw at once, besides the cabs of the other players. camera: what it does not see need not be drawn. */
  constructor(scene, city, nav, vehicles, clock, count, most, others = 0, camera = null) {
    super(nav, count);
    Object.assign(this, { city, clock, most, camera });
    this.vehicles = vehicles;
    this.pools = vehicles.pool(scene, most + 2 + others);
    this.shade = vehicles.shade(scene, most + 2 + others);
    this.hazards = new Hazards(scene);
    this.posts = []; // police cars at an alcohol test, half on the pavement: src/street/check.js puts them there
    this.me = {};
    this.shared = false;
    this.byId = new Map(); // the city's, by its number
    this.lag = this.late = 0;
  }

  // ---------------------------------------------------------------- the city's cars
  /** What the city has just said: see game/wire.js. */
  hear({ now, all, gone, fresh, moved }) {
    const late = delay(this.clock, now, this.shared ? this.heardOf : now);
    this.heardOf = now;
    const knew = all && this.shared ? this.byId : new Map(); // after a cut they are mostly the ones we know, and drive on
    if (all) this.byId = new Map();
    if (!this.shared) this.clear(), (this.shared = true), (this.lag = this.late = late);
    this.quiet = 0;
    this.late = Math.max(late, this.late - 1.5);
    for (const id of gone) this.byId.delete(id);
    for (const { id, kind, look } of fresh) this.byId.set(id, knew.get(id)?.kind === kind && knew.get(id).look === look ? knew.get(id) : {
      id, kind, look, len: LENS[kind], hw: HALF[kind], track: [], ex: 0, ez: 0, eh: 0, x: 0, z: 0, h: 0, v: 0, spin: 0, roll: 0, brake: 0, blink: 0, struck: 0, said: 0,
    });
    for (const { id, x, z, h, v, lit } of moved) {
      const c = this.byId.get(id), last = c?.track.at(-1), place = { t: now, x, z, h, v };
      if (!c) continue;
      c.level = fromBits(lit >> DECK);
      c.brake = lit & LIT.brake ? 1 : 0;
      c.blink = (lit & LIT.left && lit & LIT.right) ? BOTH : lit & LIT.left ? -1 : lit & LIT.right ? 1 : 0;
      if (lit & LIT.horn && !c.horn) this.onHonk?.(c);
      c.horn = lit & LIT.horn;
      if (!last) {
        c.track.push(place), Object.assign(c, { x, z, h, v });
        continue;
      }
      if (last.v < 0.3 && now - last.t > STILL) c.track.push({ ...last, t: now - 100 });
      heard(c, place, this.clock.frame - this.lag);
    }
    this.cars = [...this.byId.values()];
  }
  glide(dt) {
    this.lag = easing(this.lag, this.late, dt);
    const at = this.clock.frame - this.lag, now = performance.now();
    for (const c of this.cars) {
      const h = c.h;
      settle(c, where(c.track, at), dt);
      c.deck = this.nav.decks ? this.nav.decks.follow(c, c.level) : 0;
      c.spin -= spun(c, c.v * dt);
      // motorcycles tip into the bend, as far as speed and curve ask for
      if (c.kind === MOTO && dt > 0) c.roll += (Math.max(-0.42, Math.min(0.42, Math.atan((c.v * turn(c.h - h)) / dt / 9.8))) - c.roll) * Math.min(1, dt * 4);
      if (c.struck && now - c.said > 400) (c.said = now), this.tell?.({ t: 'hit', car: c.id });
      c.struck = 0;
    }
    if (now - (this.walked || 0) < 250) return;
    this.walked = now;
    const { x, z } = this.playerAt, on = [...(this.people?.walkers || []), ...(this.people?.others || [])].filter((w) => w.on && Math.hypot(w.x - x, w.z - z) < ZEBRA).slice(0, 8);
    if (on.length || this.walking) this.tell?.({ t: 'walk', at: on.map((w) => [+w.x.toFixed(1), +w.z.toFixed(1), +w.h.toFixed(2), +w.v.toFixed(1)]) });
    this.walking = on.length > 0;
  }
  /** On our own again. keep: the cars around us stay and drive on by themselves. */
  alone(keep) {
    if (!this.shared) return;
    const cars = this.cars;
    this.shared = false;
    this.cars = [];
    this.started = !!keep;
    this.sort();
    if (keep) for (const c of cars) this.adopt(c);
  }
  /** Finds the lane a car is in. */
  adopt({ kind, look, x, z, h, v, blink, deck }) {
    const { nav } = this, hit = nav.under({ x, z, deck }, 12, (e) => e.main && e.cls < 6);
    if (!hit) return;
    const { e, s } = hit, [cx, cz, dx, dz] = nav.at(e, s, 1), dir = dx * Math.cos(h) + dz * Math.sin(h) > 0 ? 1 : -1, all = dir > 0 || !e.one ? (dir > 0 ? e.fwd : e.bwd) : e.contra === null ? [] : [e.contra], off = dir * ((z - cz) * dx - (x - cx) * dz);
    if (!all.length) return;
    const k = all.reduce((b, l, i) => (Math.abs(l - off) < Math.abs(all[b] - off) ? i : b), 0), L = this.lane(e, dir, k), free = kind >= VAN || kind === MOTO || look >= BLACK;
    const c = this.make(L, Math.max(0, Math.min(L.len, (dir > 0 ? s : e.len - s) - this.trim(e, dir > 0 ? e.a : e.b))), { kind, look, v, free, side: Math.max(-2, Math.min(2, off - all[k])) });
    if (this.around(c.x, c.z).some((o) => Math.hypot(o.x - c.x, o.z - c.z) < (o.route[o.i] === L ? (o.len + c.len) / 2 : 2))) return;
    this.plan(c);
    this.add(c);
    if (blink === BOTH && L.len - c.s > 5) this.halts.push(Object.assign(c, { halt: 2, spot: c.s, berth: c.side, left: 10 + Math.random() * 30 })); // stands at the kerb for a little longer
  }

  // ---------------------------------------------------------------- one picture
  /** Somewhere else altogether: everybody new, already on their way. */
  anew() {
    if (this.shared) return; // the city sees where we are
    this.clear();
    this.started = false;
  }
  /** time: the city's, in seconds. The lights go by it. others: the cabs of the other players. */
  update(dt, player, wet, night, hour, time, others = []) {
    this.time = time;
    this.others = others;
    this.playerAt = player;
    this.cabs = [player, ...others.filter((o) => !o.idle && Math.hypot(o.x - player.x, o.z - player.z) < 420)];
    if (this.shared && (this.quiet += dt) > CUT) this.alone(true); // the city's numbers stay known, in case it was only us
    if (this.shared) this.glide(dt);
    else {
      const me = Object.assign(this.me, { x: player.x, z: player.z, h: player.h, gaze: player.gaze }), drivers = [me];
      if (!this.started) (me.fresh = true), (me.tried = 0), (this.early = 240);
      this.started = true;
      // at first only some of them in each picture, and then the twelve seconds that they have been driving already: all at once would hold the page up
      (this.rush = 100), (this.turns = 40), (this.until = me.fresh ? performance.now() + 20 : Infinity);
      this.fill(drivers, hour);
      if (!me.fresh) for (const end = performance.now() + 20; this.early > 0 && performance.now() < end; this.early--) (this.time = time - this.early / 20), this.step(1 / 20, drivers, wet);
      this.time = time;
      this.step(dt, drivers, wet);
    }
    const lit = night > 0.25 || wet > 0.4 ? 1 : 0;
    for (const o of others) o.deck = this.nav.decks ? this.nav.decks.follow(o) : 0;
    for (const list of [this.cars, others]) for (const c of list) (c.lights = lit), (c.paint ||= paint(c)), (c.plate ??= plate(c.licence || c.id || c.n || 0, c.taxi ? CAB : c.look === POLICE ? FORCED : PRIVATE));
    this.draw(dt);
  }

  /** A picture with other cars than those that are there now (src/clip). */
  show(cars, dt, player) {
    const { others, playerAt } = this, now = this.cars;
    for (const c of cars) c.spin -= spun(c, c.v * dt);
    Object.assign(this, { cars, others: [], playerAt: player });
    this.draw(dt);
    Object.assign(this, { cars: now, others, playerAt });
  }
  /** Whoever the camera or a mirror can see, or no more than this computer can draw of them: the nearest. */
  choose(eye) {
    const { camera, cars, most } = this, seen = (this.seenNow ??= []);
    seen.length = 0;
    if (!eye) return cars;
    const from = camera?.position ?? eye, wide = camera ? Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, camera.aspect) + 0.15 : 9, cs = Math.cos(eye.h), sn = Math.sin(eye.h);
    if (camera) camera.getWorldDirection(_d);
    const flat = camera ? Math.hypot(_d.x, _d.z) : 0, fx = _d.x / flat, fz = _d.z / flat;
    for (const c of cars) {
      const dx = c.x - eye.x, dz = c.z - eye.z;
      c.far = dx * dx + dz * dz;
      if (c.far > HERE * HERE && flat > 0.3) {
        const x = c.x - from.x, z = c.z - from.z, u = x * fx + z * fz, back = -(dx * cs + dz * sn);
        if (Math.abs(z * fx - x * fz) > u * wide + 12) {
          if (Math.abs(dz * cs - dx * sn) > back * 0.55 + 6) continue;
          c.far *= 3; // small, in a mirror
        }
      }
      seen.push(c);
    }
    if (seen.length > most) seen.sort((a, b) => a.far - b.far).length = most;
    return seen;
  }
  /** How far a trolley has to turn its poles to reach the wires. */
  reachUp(c) {
    if (!(c.seek-- > 0)) {
      c.seek = 12;
      const x = c.x + Math.cos(c.h) * (POLES.x - POLES.long), z = c.z + Math.sin(c.h) * (POLES.x - POLES.long), hit = this.nav.nearest(x, z, 11, (e) => e.wire);
      c.swing = 0;
      if (hit) {
        const { e, s } = hit, [cx, cz, dx, dz] = this.nav.at(e, s, 1), way = dx * Math.cos(c.h) + dz * Math.sin(c.h), at = e.one ? e.hw * 0.3 : Math.sign(way) * e.hw * 0.45;
        if (Math.abs(way) > 0.6) c.swing = Math.asin(Math.max(-0.7, Math.min(0.7, (Math.sign(way) * (at - ((z - cz) * dx - (x - cx) * dz))) / POLES.long)));
      }
    }
    return (c.poles = (c.poles ?? c.swing) + (c.swing - (c.poles ?? c.swing)) * 0.06);
  }

  /** How high the road is at x, z for c. */
  road(c, x, z) { return this.city.H(x, z) + (this.nav.decks?.at(x, z, c.deck) || 0); }

  draw(dt = 0) {
    const all = (this.lists ??= [...new Set(this.pools.flatMap((p) => (p.list ? [...p.list, ...(p.box || [])] : [])))]);
    for (const p of all) p.n = 0;
    let shades = 0;
    const eye = this.playerAt, on = (this.time * 1.5) % 1 < 0.5;
    for (const list of [this.choose(eye), this.others, this.posts]) for (const c of list) {
      if (c.pool === undefined || c.finer !== c.fine) (c.finer = c.fine), (c.pool = this.vehicles.poolOf(c)), (c.paint = this.vehicles.paintOf(c));
      const full = this.pools[c.pool], cs = Math.cos(c.h), sn = Math.sin(c.h);
      if (!full) continue;
      this.city.normal(c.x, c.z, _u);
      let y = this.city.H(c.x, c.z);
      _f.set(cs, 0, sn);
      if (c.len > 5 || this.nav.decks?.near(c.x, c.z)) {
        // a long one stands on its axles, and not on the ground under its middle
        const l = c.len * 0.28, a = this.road(c, c.x + cs * l, c.z + sn * l), b = this.road(c, c.x - cs * l, c.z - sn * l);
        (_f.y = (a - b) / (2 * l)), (y = (a + b) / 2);
        _r.set(-sn, -(-sn * _u.x + cs * _u.z) / _u.y, cs).normalize();
        _f.normalize();
        _u.crossVectors(_r, _f).normalize();
      } else {
        _f.y = -(cs * _u.x + sn * _u.z) / _u.y;
        _f.normalize();
      }
      _r.crossVectors(_f, _u);
      _m.makeBasis(_f, _u, _r).setPosition(c.x, y + (c.post ? 0.07 : 0), c.z);
      if (c.post) _m.multiply(_t.makeRotationX(c.post)); // two wheels on the kerb
      c.stands?.copy(_m); // for an arm out of its window: street/palms.js
      if (full.place) {
        full.place(c, _m); // drawn by somebody else
        continue;
      }
      const d = eye ? Math.hypot(c.x - eye.x, c.z - eye.z) : 0, moto = c.kind === MOTO;
      let l = 0;
      while (l < full.to.length && d > full.to[l]) l++;
      const p = (moto && c.look % 2 ? full.box : full.list)[l], i = p.n;
      if (i === p.most) continue;
      p.n++;
      c.paint.toArray(p.paint.array, i * 3);
      if (moto) {
        p.mesh.setMatrixAt(i, _m.multiply(_t.makeRotationX(c.roll || 0)));
        p.mesh.before(i, c);
        continue;
      }
      if (PLATES) mount(p.paint.array, i * 3, c.plate || 0);
      p.mesh.setMatrixAt(i, _m);
      p.mesh.before(i, c);
      if (on && c.blink === BOTH) this.hazards.add(c, _m);
      if (c.post) this.hazards.flash(_m, this.time);
      this.shade.setMatrixAt(shades++, c.len > 5 ? _t.copy(_m).multiply(_s.makeScale((c.len + 0.5) / 5.1, 1, (c.hw * 2 + 0.7) / 2.5)) : _m);
      // the third: how far the wheels have turned, and sixteen turns more for the finer cab. Last number: 1 for a taxi, which is always another player's, plus 2 or 4 while the left or right indicator is lit, or both. For another player: 8 while one can drive through it, 16 while it is taken, and 32 times its licence
      const own = c.look === POLICE ? 1 + 32 * FORCE : (c.taxi ? 1 : 0) + (c.licence ? (c.ghost ? 8 : 0) + (c.busy ? 16 : 0) + 32 * c.licence : 0);
      const { steer, dip, roll } = d < SPRUNG ? sway(c, dt) : ((c.body = undefined), STIFF), [lights, brake] = pack(c.lights, c.brake, steer, dip, roll);
      p.state.array.set([lights, brake, (c.spin % 6.2832) + (c.fine ? FINE : 0), own + (on ? (c.blink === BOTH ? 6 : c.blink < 0 ? 2 : c.blink > 0 ? 4 : 0) : 0)], i * 4);
      if (p.more) {
        const style = STYLE[c.kind] || 0;
        p.more.array.set([style, says(style, c.look), c.kind === TROLLEY ? this.reachUp(c) : 0], i * 3);
      }
    }
    for (const p of all) {
      p.mesh.count = p.n;
      p.mesh.visible = p.n > 0;
      if (!p.n) continue;
      p.mesh.instanceMatrix.needsUpdate = p.paint.needsUpdate = true;
      if (p.state) p.state.needsUpdate = true;
      if (p.more) p.more.needsUpdate = true;
    }
    this.hazards.show();
    this.shade.count = shades;
    this.shade.visible = shades > 0;
    this.shade.instanceMatrix.needsUpdate = true;
  }
}
