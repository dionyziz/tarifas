// What stands and walks in a street that is closed (src/game/shut.js): one printed sheet, one batch of things and one crowd
// for the market (market.js) and the march (march.js). Where everything is follows from the city's clock, so all see the same;
// only how people step aside for a cab is worked out here. Nothing appears where a cab or a car stands: it waits until there is room.
import * as THREE from 'three';
import { walk } from '../actors/gait.js';
import { flush, pool, write } from '../actors/people.js';
import { MIDDLE } from '../world/rings.js';
import { plain, posed } from '../actors/body.js';
import { Kit, streetMaterial, Things } from './kit.js';
import { Market, marketModels } from './market.js';
import { March, marchModels } from './march.js';
import { NOTICE, sheet } from './paper.js';

const FACES = { ultra: 50, high: 40, medium: 28, low: 14, phone: 12, light: 6, least: 4, bare: 3 }; // how many people have one: the rest are the simpler ones that are otherwise far away
const AHEAD = 0.8; // seconds: that far in front of a moving cab people get out of its way

/** A light barrier across the street, with the reason on it. */
const barrier = (pic) => {
  const k = new Kit(), o = { rough: -0.45 };
  k.rod([[0, 0.12, -0.98], [0, 0.98, -0.98], [0, 1.06, -0.9], [0, 1.06, 0.9], [0, 0.98, 0.98], [0, 0.12, 0.98]], 0.019, 0xb9bec2, o, 14, 5).tube([0, 0.2, -0.98], [0, 0.2, 0.98], 0.014, 0.014, 0xb9bec2, o, 5);
  for (let z = -0.8; z < 0.9; z += 0.2) k.tube([0, 0.2, z], [0, 1.06, z], 0.007, 0.007, 0xb9bec2, o, 4);
  for (const z of [-0.75, 0.75]) k.box(0.5, 0.03, 0.05, 0, 0.0, z, 0x9aa0a4, o).tube([0, 0.02, z], [0, 0.2, z], 0.014, 0.014, 0x9aa0a4, o, 5);
  for (const s of [1, -1]) k.add(new THREE.PlaneGeometry(1.1, 0.55).rotateY((s * Math.PI) / 2).translate(s * 0.03, 0.72, 0), 0xffffff, { pic, rough: 0.6 });
  return k.done();
};

/** From one heading towards another, a part of the way. */
export const turn = (a, b, part) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, part);

// ---------------------------------------------------------------- people
const deep = (k) => 8 + 18 * k; // metres: whoever is further away is one of many, and simpler still. Phones have the smaller picture
/** Those far down the street. Each keeps a place in the pool, so that not all of them have to be written again for each picture. */
export class Throng {
  constructor(geo, mat, max) { Object.assign(this, { pool: pool(plain(geo), mat, max, MIDDLE, false), max, who: [] }); }
  put(p, y, now) {
    if (p.nth === undefined) {
      if (this.who.length >= this.max) return;
      p.nth = this.who.push(p) - 1;
    }
    p.drawn = now;
    write(this.pool, p.nth, p, y);
  }
  /** The last one takes the place that becomes free. */
  drop(p) {
    const { who, pool: { mesh, a } } = this, last = who.pop(), to = p.nth;
    p.nth = undefined;
    if (last === p) return;
    who[to] = last;
    for (const { array, itemSize: n } of [mesh.instanceMatrix, ...Object.values(a)]) array.copyWithin(to * n, last.nth * n, last.nth * n + n);
    last.nth = to;
  }
  /** Whoever has not been drawn for a while has gone. */
  end(now) {
    for (let i = this.who.length - 1; i >= 0; i--) if (now - this.who[i].drawn > 4) this.drop(this.who[i]);
    if (this.who.length || this.pool.mesh.count) flush(this.pool, this.who.length);
  }
}
class Crowd {
  constructor(scene, people, k, faces) {
    const near = people.pool.mesh, far = people.lite.mesh, arms = [[0.55, 1.25, 0.2], [0.55, 1.25, 0.2]], most = Math.round(290 * k + 40);
    // both hands on a pole, and only the legs move
    const still = (g) => { const l = g.attributes.limb; for (let i = 0; i < l.count; i++) if (l.getX(i) > 2.5 && l.getX(i) < 4.5) l.setX(i, 0); return g; }, held = still(posed(far.geometry, arms));
    this.pools = [pool(near.geometry, near.material, faces), pool(still(posed(near.geometry, arms)), near.material, faces), pool(far.geometry, far.material, most, MIDDLE), pool(held, far.material, most, MIDDLE)];
    this.max = [faces, faces, most, most];
    this.deep = [far.geometry, held].map((g, i) => new Throng(g, far.material, Math.round((i ? 300 : 620) * k ** 1.2) + 40));
    for (const p of this.meshes) scene.add(p);
    Object.assign(this, { n: [0, 0, 0, 0], faces, close: 22, far: deep(k) ** 2, want: 0, now: 0 });
  }
  get meshes() { return [...this.pools, ...this.deep.map((t) => t.pool)].map((p) => p.mesh); }
  begin() { this.n.fill(0), (this.want = 0), this.now++; }
  /** d2: how far it is from whoever looks, squared. */
  draw(p, y, d2) {
    const throng = this.deep[p.hold ? 1 : 0];
    if (d2 > this.far) return throng.put(p, y, this.now);
    if (p.nth !== undefined) throng.drop(p);
    const near = d2 < this.close ** 2 && this.want++ < this.faces, i = (near ? 0 : 2) + (p.hold ? 1 : 0);
    if (this.n[i] < this.max[i]) write(this.pools[i], this.n[i]++, p, y);
  }
  end() {
    // in a dense crowd only those right in front of whoever looks have a face, and not the first ones in the list
    this.close = Math.max(5, Math.min(22, this.close * (this.want > this.faces ? 0.96 : this.want < this.faces * 0.8 ? 1.02 : 1)));
    this.pools.forEach((p, i) => (this.n[i] || p.mesh.count) && flush(p, this.n[i]));
    for (const t of this.deep) t.end(this.now);
  }
}

export class Closed {
  constructor(street, quality) {
    const { g, k } = street;
    Object.assign(this, { st: street, g, k, nav: g.nav, city: g.city, quality });
  }
  /** In steps, before anything else. */
  *build() {
    const { g, k, quality } = this, models = { ...(yield* marketModels(k)), ...(yield* marchModels()), barrier0: barrier(NOTICE[0]), barrier1: barrier(NOTICE[1]) };
    this.things = new Things(g.scene, streetMaterial(g.mats, sheet()), models, Math.round(420 * k) + 60, g.vehicles.blobMat, g.city);
    yield;
    this.crowd = new Crowd(g.scene, g.people, k, FACES[quality] ?? 40);
    this.reach = Math.min(170, 90 + 80 * k); // metres: further away nothing of it is there
    this.solid = []; // what the cab bumps into: [{ x, z, h, len, hw }], those around it
    this.shows = [new Market(this), new March(this)];
    this.frame = 0;
    this.met = new Set(); // what has been noted
  }
  /** Whoever drives near here: our own cab, the others, and the cars that have not got out in time. */
  movers(x, z) {
    const { car, traffic } = this.g, out = [];
    for (const l of [[car], traffic.cabs ?? [], traffic.cars]) for (const c of l) if (c && (c !== car || l.length === 1) && Math.abs(c.x - x) < this.reach && Math.abs(c.z - z) < this.reach) out.push(c);
    return out;
  }
  /** Is there room for something of this length and half width? */
  free(x, z, h, len, hw, more = 0.7) {
    const c = Math.cos(h), s = Math.sin(h);
    for (const m of this.near) {
      const L = (m.len || 4.6) / 2, dx = m.x - x, dz = m.z - z;
      if (Math.abs(dx) > len + L || Math.abs(dz) > len + L) continue;
      // three points along the other one
      for (const o of [-L * 0.7, 0, L * 0.7]) { const px = dx + Math.cos(m.h) * o, pz = dz + Math.sin(m.h) * o; if (Math.abs(px * c + pz * s) < len / 2 + more + 0.9 && Math.abs(-px * s + pz * c) < hw + more + 0.5) return false; }
    }
    return true;
  }
  /** Does the driver see this place right now? What is taken away from under somebody's eyes looks like a mistake. */
  seen(x, z, far = 70) {
    const { car } = this.g, dx = x - car.x, dz = z - car.z, d = Math.hypot(dx, dz), a = car.gaze ?? car.h;
    return this.playing && d < far && (d < 6 || (dx * Math.cos(a) + dz * Math.sin(a)) / d > 0.35);
  }
  /** Lets a person walk to where they belong, or as near to it as the cars let them. (x, z): where they would be. w: how far from the middle of the closed street they may go to make room, 0 for anywhere. held: by a banner, which goes to the side with them. */
  person(p, x, z, h, dt, o, w, held) {
    if (p.cx === undefined || Math.hypot(p.cx - x, p.cz - z) > 12) (p.cx = x), (p.cz = z);
    let tx = x, tz = z, hurry = 2.4;
    for (const m of this.near) {
      const dx = tx - m.x, dz = tz - m.z, v = m.v || 0;
      if (dx * dx + dz * dz > (9 + Math.abs(v)) ** 2) continue;
      const c = Math.cos(m.h), s = Math.sin(m.h), L = (m.len || 4.6) / 2, a = dx * c + dz * s, b = -dx * s + dz * c;
      const f = L + 0.55 + Math.max(0, v) * AHEAD, r = L + 0.55 + Math.max(0, -v) * AHEAD, side = (m.hw || 0.9) + 0.5;
      if (a > f || a < -r || Math.abs(b) > side) continue;
      let best = 1e9, bx = tx, bz = tz;
      for (const [qa, qb] of [[a, side], [a, -side], [L + 0.6, b], [-L - 0.6, b]]) {
        const qx = m.x + c * qa - s * qb, qz = m.z + s * qa + c * qb;
        let d = Math.hypot(qx - p.cx, qz - p.cz) + (qa === a ? 0 : 1.5 + Math.abs(v) * 4); // nobody runs away in front of it
        if (w) { const e = this.edge(o, qx, qz); if (e > w) d += (e - w) * 9; }
        if (d < best) (best = d), (bx = qx), (bz = qz);
      }
      (tx = bx), (tz = bz), (hurry = Math.max(hurry, 3 + Math.abs(v) * 0.7));
      if (Math.abs(v) > 4 && !p.scared && Math.hypot(p.cx - m.x, p.cz - m.z) < L + 5) (p.scared = 8), this.g.people.onScare?.(p);
    }
    p.scared = Math.max(0, (p.scared || 0) - dt);
    const gx = tx - p.cx, gz = tz - p.cz, l = Math.hypot(gx, gz), k = l > hurry * dt ? (hurry * dt) / l : 1;
    (p.x = p.cx += gx * k), (p.z = p.cz += gz * k);
    p.off = Math.abs(p.x - x) + Math.abs(p.z - z) > 0.05;
    // who has to hurry looks where they are going, unless they hold a banner
    const runs = l > 0.3 + 2 * dt && !held;
    p.h = turn(p.h ?? h, runs ? Math.atan2(gz, gx) : h, runs || p.ran ? dt * 9 : 1);
    p.ran = runs || (p.ran && Math.abs(turn(0, h - p.h, 1)) > 0.05);
    walk(p, dt);
  }
  /** How far a place is from the middle of the closed street. */
  edge(o, x, z) { return this.nav.nearest(x, z, 24, (e) => o.edges.has(e))?.d ?? 24; }
  draw(p) {
    const { car } = this.g, d2 = (p.x - car.x) ** 2 + (p.z - car.z) ** 2;
    if (d2 > this.reach ** 2) return;
    if (p.off || p.up === undefined) p.up = this.nav.offRoad(p.x, p.z) ? 0.14 : 0;
    this.crowd.draw(p, this.city.H(p.x, p.z) + p.up, d2);
  }
  /** A barrier wherever there is room for one, with a way through beside it. show: whose they are. */
  bars(show, o, on) {
    const { car } = this.g;
    show.barriers ??= [o.first, o.last].flatMap((n, end) => {
      let cross = 4;
      for (const e of this.nav.nodes[n].all) if (!o.edges.has(e)) cross = Math.max(cross, e.hw);
      const q = o.at(end ? o.len - cross - 3 : cross + 3), hw = q.e.hw, count = Math.max(1, Math.floor((2 * hw - 2.7) / 2.1)), out = [];
      for (let k = 0; k < count; k++) { const v = -hw + 1.05 + k * 2.1; out.push({ x: q.x - q.dz * v, z: q.z + q.dx * v, h: Math.atan2(q.dz, q.dx) }); }
      show.gaps ??= [];
      const v = (-hw + count * 2.1 + hw) / 2;
      show.gaps.push({ x: q.x - q.dz * v, z: q.z + q.dx * v, h: Math.atan2(q.dz, q.dx) + (end ? 0 : Math.PI), end, q: { ...q }, hw });
      return out;
    });
    for (const b of show.barriers) {
      const near = Math.hypot(b.x - car.x, b.z - car.z) < this.reach;
      if (b.it && (!on || !near)) this.things.drop(b.it), (b.it = null);
      else if (!b.it && on && near && this.free(b.x, b.z, b.h + Math.PI / 2, 2, 0.1)) b.it = this.things.put('barrier' + (o.kind === 'march' ? 1 : 0), b.x, this.city.H(b.x, b.z), b.z, b.h, { far: this.reach, lean: true });
      // whoever is late drives through where it stands: somebody puts it aside
      if (b.it && this.frame % 6 === 0 && this.near.some((m) => m !== car && Math.abs(m.v) > 0.5 && !m.licence && Math.hypot(m.x - b.x, m.z - b.z) < 4)) this.things.drop(b.it), (b.it = null);
      if (b.it) this.block(b.x, b.z, b.h + Math.PI / 2, 2, 0.06);
    }
  }
  /** Something the cab cannot drive through, if it is near enough to try. */
  block(x, z, h, len, hw) {
    const { car } = this.g;
    if (Math.abs(x - car.x) < 14 && Math.abs(z - car.z) < 14) this.solid.push({ x, z, h, len, hw, is: 'parked' });
  }
  update(playing) {
    const { shut } = this.nav, { car } = this.g, ms = shut.now, dt = Math.min(Math.max((ms - this.last) / 1000 || 0, 0), 1); // by the city's clock, so that nobody falls behind where pictures are slow
    this.last = ms;
    this.playing = playing;
    this.solid.length = 0;
    this.frame++;
    this.crowd.begin();
    for (const show of this.shows) {
      const o = shut.today.find((o) => o.kind === show.kind && ms >= o.shut && ms < o.clean && Math.hypot(o.mid.x - car.x, o.mid.z - car.z) < o.len / 2 + this.reach) ?? null;
      if (show.o === o) continue;
      show.leave(), (show.o = o);
      if (o) show.enter(o);
    }
    const on = this.shows.filter((show) => show.o), [market] = this.shows, park = market.away.length > 0 && this.frame % 20 === 0;
    if (on.length || park) this.near = this.movers(car.x, car.z);
    for (const show of on) show.update(dt, ms), playing && this.frame % 15 === 0 && this.note(show.o, ms);
    if (park) market.park(ms);
    this.crowd.end();
    if (on.length && this.frame % 15 === 0) this.things.cull(car.x, car.z, 1);
    if (this.frame > 4) this.things.mesh.visible = on.length > 0;
    if (!on.length) this.things.blob.visible = false;
  }
  /** Who comes by a closed street, and who drives into it: each is noted once. */
  note(o, ms) {
    const { car, record } = this.g, hit = ms > o.set && ms < o.open && this.nav.nearest(car.x, car.z, 24, (e) => o.edges.has(e));
    if (!hit) return;
    const [, , dx, dz] = this.nav.at(hit.e, hit.s), along = hit.d < hit.e.hw && Math.abs(dx * Math.cos(car.h) + dz * Math.sin(car.h)) > 0.8; // and not only across it
    for (const way of along ? ['near', 'in'] : ['near']) {
      const key = way + o.id;
      if (!this.met.has(key)) this.met.add(key), record.note('closed', { kind: o.kind, ...(way === 'in' && { in: true }) });
    }
  }
  /** See Street.warm. */
  warm(on) {
    for (const m of [this.things.blob, ...this.crowd.meshes]) {
      if (on) m.count ||= 1;
      else m.count = 0;
      m.visible = on;
    }
    this.things.mesh.visible = on;
  }
}
