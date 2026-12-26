// Streams 250 m chunks of the city around the player.
import * as THREE from 'three';
import { CITY } from '#here';
import { LOOK } from '#look';
import { beforeRings, casts, CLOSE, MIDDLE, WIDE } from './rings.js';
import { X0, Z0, CHUNK, CELL, CENTRE, COAST, SOUTH, WHOLE, central, makeHeight, Hash, behind, TINTS, yard } from '../../tools/geo.mjs';
import { treeKinds, lampGeometry, bracketGeometry, signalGeometry, distantScooter, tombGeometry } from './props.js';
import { scooterGeometry } from './scooters.js';
import { FRESH, U, lamplight } from './materials.js';
import { LampLight } from './lamplight.js';
import { Lod, Sight, STRIDE } from './lod.js';
import { Runs } from './runs.js';
import { NEW } from '../look.js';
import { KEEN, LEAN, LIGHT, SMALL } from '../level.js';
import { parkedPaint } from '../actors/vehicles.js';
import { COP } from './grounds.js';
import { ambient } from './ambient.js';
import { arriving, load, whole } from '../files.js';
import { breathe, inSteps } from '../breathe.js';
import { coarser, metres, normals } from './heights.js';
import { empty, fit, spent } from './photo.js';
import { Boats } from './boats.js';
import { bare, hot } from '../game/season.js';
import { Afar, Far, quarters } from './far.js';
import { Hills, thinner } from './hills.js';
import { Sea } from './sea.js';
import { shelter, waves } from './waves.js';
import { mirrored } from './round.js';
import { between } from './between.js';
import { buildMaterial } from './build.js';

/** Who builds the pieces. They are asked for as soon as the page runs, before the files: only the browser can fetch them, and where a connection falls silent it goes on waiting
    for half a minute, while files.js takes another one. */
const hands = Array.from({ length: Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 4)) }, start);
function start() {
  const h = {};
  try {
    h.W = CITY.worker();
    h.W.onerror = (e) => (h.why = e.message || 'did not load');
  } catch (e) {
    h.why = e.message;
  }
  return h;
}

const attr = (a, n, norm = false) => new THREE.BufferAttribute(a, n, norm);
/** The same, for what nobody reads again once the graphics card has it. */
const gone = (...a) => attr(...a).onUpload(function () { this.array = null; });
/** Nothing in here moves again: three.js need not work out for every picture where it stands. */
const still = (group) => group.traverse((o) => (o.updateMatrix(), (o.matrixAutoUpdate = false)));

/** Squares of the whole map, both sheets of it, as the shaders ask for them. */
const spot = (i, j) => (j - WHOLE.j0) * WHOLE.ni + i - WHOLE.i0;
const IN = `- vec2(${WHOLE.x0}., ${WHOLE.z0}.)) / vec2(${WHOLE.ni * CHUNK}., ${WHOLE.nj * CHUNK}.)`;
const OPEN_SEA = 7; // in cover.bin
const LATE = 30; // metres: so much nearer than the pieces come are the first trees seen. At 30 m/s a piece takes that long to be built
const TRUNKS = LEAN ? 380 : 560; // metres: further away a trunk is thinner than a pixel
const COMES = 0.8; // seconds: how long the details of a piece take to appear
const AFAR = [null, 0x0b0c0e, 0x2b2e32, 0x5f6568, 0x16281f, 0x33503a].map((c) => c && new THREE.Color(c)), WHITE = new THREE.Color(0xffffff); // cars have their own paint; then windows, scooters, posts, traffic lights, big bins

/** How far it is from a place to a square of the map, 0 inside. */
const apart = (i, j, x, z) => Math.hypot(Math.max(X0 + i * CHUNK - x, 0, x - X0 - (i + 1) * CHUNK), Math.max(Z0 + j * CHUNK - z, 0, z - Z0 - (j + 1) * CHUNK));

export class City {
  constructor(scene, mats, quality, moment = Date.now()) {
    this.scene = scene;
    this.m = mats;
    this.q = quality;
    this.moment = moment; // the time of the year is that of this moment, for as long as the page is open
    this.chunks = new Map();
    this.ready = [];
    this.trees = treeKinds(!this.q.close, bare(moment), LOOK.privet); // four times the triangles for round fruit
    this.lamp = lampGeometry(LOOK.bent);
    this.bracket = bracketGeometry();
    this.signal = signalGeometry(LOOK.bent);
    this.scooter = distantScooter();
    const close = this.q.close || 62 * KEEN;
    this.treeLods = this.trees.map((t) => new Lod(scene, [[t.near, close, 420]], this.m.leaves[t.leaf], {}, this.m.leafShades[t.leaf]));
    U.crown.value.set(0, 0, close * 0.4, close - STRIDE - 0.5); // whoever changes models has the form from afar already, and nobody sees it
    // one in three is an Italian one, but not on weak cards: they would have to draw twice
    const near = this.q.near || 42 * KEEN, kinds = LEAN ? [['CITY']] : [['CITY', (n) => n % 3], ['ROUND', (n) => n % 3 === 0]];
    this.scooterLod = new Lod(scene, [false, true].flatMap((lite) => kinds.map(([kind, fits]) => [scooterGeometry({ kind, lite }), lite ? near * 2.2 : near + 6, lite ? 260 : 160, fits])), this.m.gloss, { color: 3 });
    this.tombs = [0, 1, 2, 3].map((k) => tombGeometry(k, true));
    this.tombLods = [0, 1].map((k) => new Lod(scene, [[tombGeometry(k), near + 6, 260]], this.m.stone));
    this.wood = new Lod(scene, [], this.m.bark);
    this.lods = [...this.treeLods, this.wood, this.scooterLod, ...this.tombLods];
    this.eyes = new Sight(this.lods); // which of all these are in the picture
    beforeRings(() => this.eyes.shadows());
    this.built = 0; // pieces put in their place so far
    this.pieces = 0; // bumped whenever one comes or goes
    this.sight = quality.radius; // how far trees are seen, see EDGE in materials.js
    this.box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.box.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.box.attributes.position.count * 3).fill(255), 3, true));
    this.box.setIndex([...this.box.index.array].filter((_, i) => i < 18 || i > 23)); // nobody sees the bottoms
    this.version = 0; // bumped whenever street lights come or go
    this.wireMat = new THREE.LineBasicMaterial({ color: 0x17181a, transparent: true, opacity: 0.8 });
    this.wireMat.onBeforeCompile = (s) => {
      s.uniforms.uFresh = U.fresh;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying float vHere;\n${FRESH}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvHere = shown();');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHere;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vHere;');
    };
    this.signals = new Map(); // chunk key -> list
    this.mask = new Uint8Array(WHOLE.ni * WHOLE.nj);
    this.maskTex = new THREE.DataTexture(this.mask, WHOLE.ni, WHOLE.nj, THREE.RedFormat);
    this.rocks = new Hash(12); // what stops a cab and is not in the map, see `wall`
    this.dressing = { glows: [] }; // what shines without being in a piece, and whatever else its squares have (src/cities/<id>/dress.js)
    this.lampHead = new THREE.MeshBasicMaterial({ color: 0xffd6a0 });
  }

  async init() {
    const get = (f, as) => load('map/' + f, as);
    // the houses of all the city beyond the streets: one can drive before they are here
    const far = Promise.all([load('pieces/far.json', 'json'), load('pieces/far.bin')]);
    far.catch(() => {});
    const [hb, index, cover] = await Promise.all([get('height.bin'), get('index.json', 'json'), get('cover.bin')]);
    this.grid = Float32Array.from(new Int16Array(hb), (h) => h / 10);
    const here = makeHeight(this.grid);
    this.H = (x, z) => (!this.south || central(x, z) ? here(x, z) : this.south.H(x, z));
    this.exists = new Map(index.map(([i, j]) => [i + '_' + j, 'map'])); // and which sheet has it
    this.first = { type: 'init', height: hb, look: NEW, squares: this.q.squares, fine: !SMALL, few: LIGHT, letters: true, summer: hot(this.moment) };
    this.workers = [];
    for (const h of hands) this.hire(h);
    // for the shop signs. Without them there are signs too, so nobody hears of it if they do not come
    whole(new URL('./fonts/signs.bin', import.meta.url).href).then((b) => b.arrayBuffer()).catch(() => null).then((data) => { this.letters = { type: 'letters', data }; for (const w of this.workers) w.say(this.letters); });
    await breathe();
    await this.addTerrain(new Uint8Array(cover), this.grid, CENTRE);
    if (CITY.sea) {
      const boats = await get('boats.json', 'json');
      await this.flood(new Uint8Array(cover), boats);
      this.coast.boats = new Boats(this.scene, this.m, boats);
    }
    this.hills = new Hills(this.scene, this.m.lit, (x, z) => this.H(x, z), (e) => this.onMissed?.(e));
    await breathe();
    this.far = this.addSkyline();
    far.then((all) => this.far.begin(...all)).catch((e) => this.onMissed?.(e.message));
  }

  /** A wall that the map does not have: from x, z to x, z, and how high its top is. */
  wall(w) {
    this.rocks.insert(Math.min(w[0], w[2]), Math.min(w[1], w[3]), Math.max(w[0], w[2]), Math.max(w[1], w[3]), w);
  }
  /** The sea off the coast, and what floats on it. cover: cover.bin of the sheet that has it, boats: its boats.json. */
  async flood(cover, boats) {
    const wet = (x, z) => cover[Math.round((z - COAST.z0) / CELL) * COAST.nx + Math.round((x - COAST.x0) / CELL)] === OPEN_SEA;
    const sea = new Sea(this.q, this.sky, ambient.tCity, await inSteps(waves()), await inSteps(shelter(cover, OPEN_SEA, COAST, boats)), wet);
    await this.prepare?.(sea.mesh);
    this.scene.add(sea.mesh);
    this.coast = { sea, boats: null };
    await breathe();
  }

  // ---------------------------------------------------------------- the southern suburbs, see ../south.js
  /** The files of the south are here: its hills, its houses far away, and where its pieces are. */
  async join({ height, index, cover, houses, boats }) {
    const grid = await inSteps(metres(new Int16Array(height)));
    const south = { grid, H: makeHeight(grid, SOUTH), meshes: [], was: [], message: { type: 'south', height } };
    for (const w of this.workers) w.say(south.message);
    this.south = south;
    for (const [i, j] of index) this.sheet(i + '_' + j, 'south');
    await breathe();
    const had = this.scene.children.length;
    await this.addTerrain(new Uint8Array(cover), grid, SOUTH);
    await this.flood(new Uint8Array(cover), boats);
    south.meshes.push(...this.scene.children.slice(had).filter((o) => o.userData.south));
    south.houses = await this.far.begin(...houses);
    await this.hills.settle(true);
    this.coast.boats = new Boats(this.scene, this.m, boats);
    this.sx = undefined; // which of them are seen from here
  }
  part() {
    const { south } = this;
    if (!south) return;
    this.south = null;
    for (const w of this.workers) w.say({ type: 'south' });
    for (const [k, was] of south.was) this.sheet(k, was);
    for (const m of south.meshes) this.scene.remove(m), m.geometry.dispose();
    if (south.houses) this.far.leave(south.houses);
    this.coast?.boats?.drop();
    this.coast?.sea.drop();
    this.coast = null;
    void this.hills.settle(false);
  }
  /** From now on another sheet has this piece, or none. */
  sheet(k, from) {
    const was = this.exists.get(k), c = this.chunks.get(k);
    if (this.south) this.south.was.push([k, was]);
    from ? this.exists.set(k, from) : this.exists.delete(k);
    if (!c || was === from) return;
    this.ready = this.ready.filter((m) => m.i + '_' + m.j !== k); // built from the other sheet, and not put up yet
    if (c.base === 'on') this.unload(k, c);
    else this.chunks.delete(k); // what is on its way is for nobody
  }

  // ---------------------------------------------------------------- who builds the pieces
  /** again: in the place of one whose connection broke. It counts once it is there. */
  hire({ W, why }, again) {
    const w = { W, asked: new Map(), most: 3 };
    if (!again) this.workers.push(w);
    if (why) return this.fire(w, why);
    W.onmessage = (e) => this.hear(w, e.data);
    W.onerror = (e) => {
      if (w.up) this.onMissed?.(`worker: ${e.message}`);
      else if (this.workers.includes(w)) this.fire(w, e.message || 'did not load');
      else if (!again) setTimeout(() => this.hire(start(), true), 5e3);
    };
    w.say = (m) => W.postMessage(m);
    w.say(this.first);
    // the page may have been busy all this time, with the answer waiting: one more moment
    setTimeout(() => setTimeout(() => w.up || this.fire(w, 'silent'), 1000), 20e3);
  }
  /** It never started: some blockers do not let a page have workers. What it was asked for goes to the others, and if there are none the page builds the city by itself. That is slower, but there is a city.
      One that is only silent may still be coming over a slow line: it is not stopped, or all that it has loaded is lost. */
  fire(w, why) {
    if (!this.workers.includes(w)) return;
    if (why !== 'silent') w.W?.terminate();
    this.onMissed?.(`worker: ${why}`);
    this.workers.splice(this.workers.indexOf(w), 1);
    for (const a of w.asked.values()) this.again(a);
    w.asked.clear();
    if (!this.workers.length) this.self ??= this.alone();
  }
  /** It has come after all, and hears what it has missed. The page finishes what it has begun, and has better things to do from then on. */
  late(w) {
    for (const o of this.workers) if (o.page) o.most = 0;
    w.say(this.south?.message ?? { type: 'south' });
    if (this.letters) w.say(this.letters);
    this.workers.push(w);
  }
  /** Over and over: without anybody who builds it the start would never end. */
  async alone(wait = 3e3) {
    for (; !this.workers.length; wait = Math.min(2 * wait, 30e3)) {
      try {
        const { work } = await CITY.alone(), w = { page: true, asked: new Map(), most: 1 };
        if (this.workers.length) return;
        w.say = (m) => setTimeout(() => work(m, (a) => this.hear(w, a)));
        w.say(this.first);
        if (this.south) w.say(this.south.message);
        if (this.letters) w.say(this.letters);
        this.workers.push(w);
      } catch (e) {
        this.onMissed?.(`no workers: ${e.message}`);
        await new Promise((ok) => setTimeout(ok, wait));
      }
    }
  }
  /** For the log, in ms after the page was opened: when the first worker was there, and when the first square and its first details were asked for (0), had come (1) and stood (2). */
  mark(what, n) {
    ((this.when ??= {})[what] ??= [])[n] ??= Math.round(performance.now());
  }
  hear(w, m) {
    if (m.up) return (w.up = true), this.mark('up', 0), this.workers.includes(w) || this.late(w);
    if (!w.asked.delete(m.type + m.i + '_' + m.j)) return; // somebody else was asked for it meanwhile
    if (m.from !== this.exists.get(m.i + '_' + m.j)) return; // from the other sheet
    if (m.error) return this.missed(m);
    this.mark(m.type, 1);
    this.ready.push(m);
  }

  /** Is there a square of the map at this place? */
  knows(x, z) {
    return this.exists.has(Math.floor((x - X0) / CHUNK) + '_' + Math.floor((z - Z0) / CHUNK));
  }
  /** Is there a street below the ground at this place, with a roof over it? */
  roofed(x, z) {
    const u = x - X0, v = z - Z0, c = this.chunks.get(Math.floor(u / CHUNK) + '_' + Math.floor(v / CHUNK));
    return !!c?.roof?.[Math.floor(v % CHUNK) * CHUNK + Math.floor(u % CHUNK)];
  }
  normal(x, z, out) {
    const e = CELL / 2, H = this.H;
    return out.set(H(x - e, z) - H(x + e, z), CELL, H(x, z - e) - H(x, z + e)).normalize();
  }

  // ---------------------------------------------------------------- far scenery
  async addTerrain(cover, grid, { x0, z0, nx, nz }) {
    const n = nx * nz, south = grid !== this.grid, wet = south || CITY.sea;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const pal = { 0: 0x8d8678, 1: 0x6d7348, 2: 0x59643a, 3: 0x6f7a55, 4: 0x3d5a63, 5: 0x948b7a, 6: 0x737a55, 8: 0x8c7f66, 9: 0x7a7a52, [OPEN_SEA]: 0xa79c86 };
    const c = new THREE.Color();
    for (let j = 0, k = 0; j < nz; j++, await breathe())
      for (let i = 0; i < nx; i++, k++) {
        pos.set([x0 + i * CELL, cover[k] === OPEN_SEA ? Math.min(grid[k], -3) : grid[k] - 0.55, z0 + j * CELL], k * 3);
        c.set((!cover[k] && yard(x0 + i * CELL, z0 + j * CELL) ? 0x6c665b : pal[cover[k]]) ?? pal[0]).toArray(col, k * 3);
      }
    // in blocks, so that only what lies ahead is drawn
    const B = 50, blocks = [], rough = new Map();
    for (let v = 0; v < nz - 1; v += B, await breathe())
      for (let u = 0; u < nx - 1; u += B) {
        const nu = Math.min(B, nx - 1 - u), nv = Math.min(B, nz - 1 - v);
        let q = 0, lo = 1e9, hi = -1e9, sea = 0, cut = false;
        for (let j = v; j <= v + nv; j++) for (let i = u; i <= u + nu; i++) (lo = Math.min(lo, grid[j * nx + i])), (hi = Math.max(hi, grid[j * nx + i])), (sea += cover[j * nx + i] === OPEN_SEA);
        const s = LEAN && hi - lo < 60 && !sea && !(nu % 2 || nv % 2) ? 2 : 1, idx = new Uint32Array((nu * nv * 6) / s ** 2); // every second point will do where there is no hill
        for (let j = v; j < v + nv; j += s)
          for (let i = u; i < u + nu; i += s) {
            const a = j * nx + i, b = a + s, d = a + s * nx;
            // nobody sees the bottom of the sea, nor the south under the centre
            if (wet && sea && [a, b, d, d + s].every((k) => cover[k] === OPEN_SEA)) continue;
            if (south && central(x0 + i * CELL, z0 + j * CELL) && central(x0 + (i + s) * CELL, z0 + (j + s) * CELL)) { cut = true; continue; }
            idx.set([a, d, b, b, d, d + s], q), (q += 6);
          }
        if (!q) continue;
        blocks.push(q < idx.length ? idx.slice(0, q) : idx);
        if (LEAN && !cut) rough.set(blocks.at(-1), [2, 5, 10].filter((t) => t > s && t % s === 0).map((t) => coarser(pos, v * nx + u, nx, nu, nv, t, wet && sea ? (k) => cover[k] === OPEN_SEA : undefined))); // and from far away far fewer
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', attr(pos, 3));
    g.setAttribute('color', attr(col, 3));
    await breathe();
    if (wet) await this.trim(g, blocks, [...rough.values()].flat()); // half of its points are in the sea
    g.setAttribute('normal', attr(await inSteps(normals(g.attributes.position.array, blocks)), 3));
    // under the chunks that are there it sinks, or one would see it in the stairs of the metro
    const mat = (this.near ??= this.m.lit('terrain-near', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, color: new THREE.Color(0.5, 0.52, 0.5) }), (s) => { // one sees it between houses far away, where little light gets to it
      thinner(s);
      s.uniforms.tMask = { value: this.maskTex };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D tMask;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 at = position.xz;
        transformed.y -= 8. * min(min(texture2D(tMask, (at + 1. ${IN}).r, texture2D(tMask, (at - 1. ${IN}).r), min(texture2D(tMask, (at + vec2(1., -1.) ${IN}).r, texture2D(tMask, (at + vec2(-1., 1.) ${IN}).r));`);
    })), v = new THREE.Vector3(), span = new THREE.Box3();
    const index = new Uint32Array([...blocks, ...[...rough.values()].flat().map((l) => l.idx)].reduce((n, b) => n + b.length, 0)), parts = [], ball = new THREE.Sphere();
    let from = 0;
    for (const idx of blocks) {
      index.set(idx, from);
      span.makeEmpty();
      for (const i of idx) span.expandByPoint(v.fromBufferAttribute(g.attributes.position, i));
      span.getBoundingSphere(ball);
      parts.push([from, idx.length, ...ball.center, ball.radius]);
      from += idx.length;
      for (const l of rough.get(idx) ?? []) index.set(l.idx, from), (parts.at(-1)[6] ??= []).push([from, l.idx.length, Math.max(this.q.radius + 100, l.off * 800)]), (from += l.idx.length);
      await breathe();
    }
    const m = new Runs(g.setIndex(attr(index, 1)), mat, parts);
    m.receiveShadow = true;
    m.userData.south = south;
    this.scene.add(m);
  }

  /** Leaves only the points that somebody uses. */
  async trim(g, blocks, rough) {
    const to = new Int32Array(g.attributes.position.count).fill(-1), used = [];
    for (const idx of [...blocks, ...rough.map((l) => l.idx)]) for (let k = 0; k < idx.length; k++) idx[k] = to[idx[k]] < 0 ? (to[idx[k]] = used.push(idx[k]) - 1) : to[idx[k]];
    await breathe();
    for (const n of ['position', 'color']) {
      const was = g.attributes[n].array, now = new Float32Array(used.length * 3);
      used.forEach((v, k) => { for (let q = 0; q < 3; q++) now[k * 3 + q] = was[v * 3 + q]; });
      g.setAttribute(n, attr(now, 3));
      await breathe();
    }
  }

  /** What comes back puts them there. Until then one lies under the ground, so that their shader is ready with the others. */
  addSkyline() {
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const mat = this.m.lit('skyline', new THREE.MeshStandardMaterial({ roughness: 0.85 }), (s) => {
      s.uniforms.tMask = { value: this.maskTex };
      s.uniforms.uTints = { value: TINTS.map((t) => new THREE.Color(t)) };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 iA; attribute vec4 iB; uniform sampler2D tMask; uniform vec3 uTints[${TINTS.length}];
          varying vec3 vC; varying vec3 vL; varying vec3 vNo; varying float vS;`)
        .replace('#include <beginnormal_vertex>', `
          float ca = cos(iB.x * .001), sa = sin(iB.x * .001);
          vec3 objectNormal = vec3(normal.x * ca - normal.z * sa, normal.y, normal.x * sa + normal.z * ca);`)
        .replace('#include <begin_vertex>', `
          vec2 ctr = iA.xy * .2; vec2 sz = iA.zw * .1;
          vec2 ch = (ctr ${IN};
          float gone = texture2D(tMask, ch).r > .5 && ch == clamp(ch, 0., 1.) ? 0. : 1.; // beyond the map nothing takes their place
          vec2 q = position.xz * sz;
          vec3 transformed = vec3(ctr.x + q.x * ca - q.y * sa, iB.z * .1 - .5 + position.y * iB.y * .1, ctr.y + q.x * sa + q.y * ca) * vec3(1., 1., 1.);
          if (gone < .5) transformed = vec3(0., -900., 0.);
          vC = uTints[int(iB.w + .5)]; vNo = normal; vS = fract(ctr.x * .137 + ctr.y * .071);
          vL = vec3(position.x * sz.x + position.z * sz.y, position.y * iB.y * .1, 0.);`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uNight; varying vec3 vC; varying vec3 vL; varying vec3 vNo; varying float vS;')
        .replace('#include <map_fragment>', `
          vec2 w = vec2(vL.x / 3.1, vL.y / 3.1);
          float win = step(.28, fract(w.x)) * step(fract(w.x), .74) * step(.2, fract(w.y)) * step(fract(w.y), .78);
          float side = 1. - step(.5, vNo.y);
          float fade = clamp(1.6 - max(fwidth(w.x), fwidth(w.y)) * 2.2, 0., 1.);
          diffuseColor.rgb = vC * mix(.62 + vS * .15, mix(.74, mix(.95, .36, win), fade), side);
          float on = step(.66, fract(sin(dot(floor(w) + vS * 91., vec2(12.98, 78.23))) * 43758.5));`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1., .68, .36) * uNight * side * mix(.09, win * on * .85, fade);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .25, side * win * fade);');
    });
    const sides = new THREE.BufferAttribute(box.index.array.filter((_, i) => i < 18 || i > 23), 1); // nobody sees the bottoms
    const shape = (A, B, stays) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(sides);
      g.setAttribute('position', box.attributes.position);
      g.setAttribute('normal', box.attributes.normal);
      for (const [k, a] of [['iA', A], ['iB', B]]) g.setAttribute(k, stays ? new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage) : new THREE.InstancedBufferAttribute(a, 4).onUpload(function () { this.array = null; }));
      return g;
    };
    const one = new THREE.Mesh(shape(new Float32Array(4), new Float32Array([0, 1, -9000, 0])), mat);
    one.geometry.instanceCount = 1;
    one.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -900, 0), 1);
    this.scene.add(one);
    const drop = ({ all }) => { for (const m of all) { const g = m.geometry; this.scene.remove(m); for (const k of ['position', 'normal']) g.deleteAttribute(k); g.setIndex(null).dispose(); } }; // those belong to all
    const far = new Far((s) => {
      if (s.g) drop(s.g);
      const parts = s.files.length < 3 ? [s] : quarters(s.A, s.B); // close by, where all of a square's houses are drawn, most of them are not in the picture
      const all = parts.map((p) => {
        const mesh = new THREE.Mesh(shape(p.A, p.B), mat);
        mesh.geometry.boundingSphere = p.ball ? new THREE.Sphere(new THREE.Vector3(...p.ball), p.ball[3]) : new THREE.Sphere(new THREE.Vector3(s.x, this.H(s.x, s.z), s.z), s.r + 120);
        this.scene.add(mesh);
        return mesh;
      });
      s.g = {
        all,
        /** So many of the largest. */
        set instanceCount(n) { all.forEach((m, k) => (m.visible = (m.geometry.instanceCount = parts[k].upTo?.(n) ?? n) > 0)); },
      };
    });
    far.onGone = (s) => s.g && drop(s.g);
    far.onMissed = (e) => this.onMissed?.(e);
    if (LEAN) this.lods.push(new Afar(far, (A, B) => { const m = new THREE.Mesh(shape(A, B, true), mat); m.frustumCulled = false; this.scene.add(m); return m; }, (m) => drop({ all: [m] })));
    far.onMore = () => (this.sx = undefined); // how much of it is seen from here
    return far;
  }

  // ---------------------------------------------------------------- streaming
  /** A piece did not come, after three tries: it is asked for again in a while. */
  missed({ i, j, type, error }) {
    console.error('chunk', i, j, error);
    this.onMissed?.(error);
    const c = this.chunks.get(i + '_' + j);
    setTimeout(() => this.again({ i, j, type, c }), 8000);
  }
  again({ i, j, type, c }) {
    const k = i + '_' + j;
    if (c && this.chunks.get(k) === c && c[type] === 'loading') type === 'base' ? this.chunks.delete(k) : (c.detail = undefined);
  }
  request(i, j, type, c) {
    const w = this.workers.reduce((a, b) => (b.asked.size >= b.most || (a && a.asked.size <= b.asked.size) ? a : b), null);
    if (!w) return false;
    w.asked.set(type + i + '_' + j, { i, j, type, c });
    c[type] = 'loading';
    this.mark(type, 0);
    w.say({ type, i, j, from: this.exists.get(i + '_' + j), way: arriving.way });
    return true;
  }

  /** Asks for the squares that are missing round a place, the nearest first, and says how many there were. */
  ask(x, z) {
    const ci = Math.floor((x - X0) / CHUNK), cj = Math.floor((z - Z0) / CHUNK);
    const R = this.q.radius, D = this.q.detail, n = Math.ceil(R / CHUNK);
    const want = [];
    for (let i = ci - n; i <= ci + n; i++)
      for (let j = cj - n; j <= cj + n; j++) {
        const d = apart(i, j, x, z);
        const k = i + '_' + j;
        if (d > R || !this.exists.has(k)) continue;
        const c = this.chunks.get(k);
        if (!c) want.push([d, i, j, 'base', k]);
        else if (d < D && c.base === 'on' && !c.detail) want.push([d - 100, i, j, 'detail', k]);
      }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, type, k] of want) {
      let c = this.chunks.get(k);
      if (!c) c = { i, j, group: new THREE.Group(), own: [] };
      if (!this.request(i, j, type, c)) break;
      this.chunks.set(k, c);
    }
    return want.length;
  }
  /** The first squares while the rest of the start is being made: the workers have nothing else to do then. Nothing here needs the graphics card. */
  pave(x, z) {
    this.ask(x, z);
    if (this.ready.length) this.mount(this.ready.shift());
  }

  update(x, z, dt, budget = 1) {
    const R = this.q.radius, D = this.q.detail;
    if (!(Math.hypot(x - this.sx, z - this.sz) < 40)) { // the first time as well, when there is no last place yet
      Object.assign(this, { sx: x, sz: z });
      this.far?.look(x, z, this.q.skyline, this.q.share);
      this.landmarks?.look(x, z, this.q.skyline);
      this.coast?.boats?.update(x, z, Math.min(this.q.skyline, LEAN ? 400 : 900));
    }
    const missing = this.ask(x, z);
    this.lampHead.color.setRGB(0.55, 0.55, 0.52).lerp(this.hot ??= new THREE.Color().setRGB(11, 7.4, 4), U.night.value);
    this.dressing.bulbs?.color.setRGB(0.8, 0.79, 0.74).lerp(this.warm ??= new THREE.Color().setRGB(4.6, 3.5, 2.2), U.night.value);
    (U.crown.value.x = x), (U.crown.value.y = z);
    for (const l of this.lods) l.update(x, z);
    Object.assign(Runs.from, { x, z });
    this.coast?.sea.update(x, z);
    this.sight += Math.max(-80 * dt, Math.min(80 * dt, R - this.sight)); // whoever sees further or less far from now on does not see all of it come or go at once
    U.edge.value.set(x, z, (this.sight - LATE) * 0.7, this.sight - LATE);
    U.trunk.value.set(x, z, TRUNKS * 0.75, TRUNKS);
    for (const f of U.fresh.value) f.z = Math.min(1, f.z + dt / COMES);
    if (U.night.value > 0.01) {
      const H = (this.high ??= (x, z) => this.H(x, z));
      lamplight.update(x, z, [...this.around(x, z, 150), { d: this.dressing }, { d: this.south }], this.version, H);
      lamplight.further(x, z, () => [...this.chunks.values()].map((c) => c.lights).filter(Boolean), this.pieces, H, this.sight - LATE);
    }
    this.pending = missing + this.ready.length + this.workers.reduce((s, w) => s + w.asked.size, 0);
    for (let b = 0; b < budget && this.ready.length; b++) this.mount(this.ready.shift());
    for (const [k, c] of this.chunks) {
      const d = apart(c.i, c.j, x, z);
      c.trunks?.forEach((m) => (m.away = d >= TRUNKS));
      if (c.d?.bits) c.d.bits.visible = this.q.bits !== 0;
      if (d > Math.max(R, this.sight) + 200 && c.base === 'on' && c.detail !== 'loading') this.unload(k, c);
      else if (c.detail === 'on' && d > D + 130) this.dropDetail(k, c);
    }
  }

  mount({ i, j, type, r }) {
    this.built++;
    const k = i + '_' + j;
    const c = this.chunks.get(k);
    if (!c) return void [r.signs, r.stops].forEach((S) => S && empty(S.image));
    const ox = X0 + i * CHUNK, oz = Z0 + j * CHUNK;
    if (type === 'base') {
      c.group.position.set(ox, 0, oz);
      this.scene.add(c.group);
      const mk = (geo, mat, cast) => {
        geo.computeBoundingSphere();
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = cast;
        m.receiveShadow = true;
        c.group.add(m);
        c.own.push(geo);
        return m;
      };
      let g = new THREE.BufferGeometry();
      g.setAttribute('position', attr(r.surf.pos, 3));
      g.setAttribute('normal', gone(r.surf.nrm, 4, true));
      g.setAttribute('layer', attr(r.surf.lay, 1));
      if (NEW) g.setAttribute('turn', gone(r.surf.turn, 1, true)), ambient.put(i, j, r.rast);
      g.setIndex(attr(r.surf.idx, 1));
      mirrored(mk(g, this.m.ground, false));
      if (r.decks) {
        const { built, dark } = r.decks;
        g = new THREE.BufferGeometry();
        g.setAttribute('position', attr(built.pos, 3));
        g.setAttribute('normal', attr(built.nrm, 4, true));
        g.setAttribute('color', attr(built.col, 4, true));
        g.setAttribute('info', attr(built.info, 4));
        g.setIndex(attr(built.idx, 1));
        mirrored(casts(mk(g, (this.m.built ??= buildMaterial(this.m, null)), true), CLOSE | MIDDLE | WIDE));
        if (dark.length) c.roof = new Uint8Array(CHUNK * CHUNK);
        for (let q = 0; q < dark.length; q += 3) c.roof[dark[q + 1] * CHUNK + dark[q]] = 1;
      }
      for (const rails of [r.decks?.rails, r.bars]) for (let q = 0; q < rails?.length; q += 6) {
        const [ax, az, bx, bz, from, to] = rails.subarray(q, q + 6);
        (c.rails ??= new Hash(12)).insert(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), [ax, az, bx, bz, to, from]);
      }
      if (r.marks.idx.length) {
        g = new THREE.BufferGeometry();
        g.setAttribute('position', gone(r.marks.pos, 3));
        g.setAttribute('normal', gone(Int8Array.from({ length: (r.marks.pos.length / 3) * 4 }, (_, q) => (q % 4 === 1 ? 127 : 0)), 4, true));
        g.setAttribute('kind', gone(r.marks.typ, 1));
        g.setIndex(gone(r.marks.idx, 1));
        mk(g, this.m.paint, false);
      }
      if (r.bld.idx.length) {
        g = new THREE.BufferGeometry();
        g.setAttribute('position', gone(r.bld.pos, 3));
        g.setAttribute('normal', gone(r.bld.nrm, 4, true));
        g.setAttribute('uv', gone(r.bld.uv, 2));
        g.setAttribute('info', gone(r.bld.info, 4));
        g.setAttribute('bal', gone(r.bld.bal, 4));
        g.setAttribute('tint', gone(r.bld.tint, 4, true));
        g.setAttribute('ware', gone(r.bld.ware, 4));
        g.setIndex(gone(r.bld.idx, 1));
        mirrored(mk(g, this.m.building, true));
      }
      c.lod = [];
      r.trees.forEach((mat, kind) => {
        if (!mat.length) return;
        const t = this.trees[kind], n = mat.length / 16;
        for (const [geo, material] of [[t.far, this.m.leaves[t.leaf]], [t.wood, this.m.bark]]) {
          if (!geo) continue;
          const mesh = new THREE.InstancedMesh(geo, material, 0);
          mesh.instanceMatrix = new THREE.InstancedBufferAttribute(geo === t.far ? mat : mat.slice(), 16);
          mesh.count = n;
          mesh.computeBoundingSphere();
          casts(mesh, geo === t.far ? (t.wood ? MIDDLE | WIDE : 0) : CLOSE | MIDDLE).receiveShadow = true;
          if (geo === t.far) mesh.customDepthMaterial = this.m.leafShades[t.leaf];
          c.group.add(mesh);
          c.lod.push((geo === t.far ? this.treeLods[kind] : this.wood).add(mesh, ox, oz));
          if (geo !== t.far) (c.trunks ??= []).push(mesh);
        }
      });
      r.tombs.forEach((mat, kind) => {
        if (!mat.length) return;
        const mesh = new THREE.InstancedMesh(this.tombs[kind], this.m.stone, 0);
        mesh.instanceMatrix = new THREE.InstancedBufferAttribute(mat, 16);
        mesh.count = mat.length / 16;
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        if (kind > 1) casts(mesh, CLOSE | MIDDLE); // the low ones only when they are near, from the shared pool
        else c.lod.push(this.tombLods[kind].add(mesh, ox, oz));
        c.group.add(mesh);
      });
      this.stand(c, r.afar, ox, oz);
      // collision data in 12 m cells
      c.walls = new Hash(12);
      const W = r.bld.col, all = [];
      for (let q = 0; q < W.length; q += 5) {
        const s = [W[q], W[q + 1], W[q + 2], W[q + 3], W[q + 4]];
        c.walls.insert(Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3]), s);
        all.push(s);
      }
      let n = 0;
      c.houses = Array.from(r.bld.homes, (k) => all.slice(n, (n += k)));
      c.solid = r.solid;
      still(c.group);
      c.base = 'on';
      this.mark(type, 2);
      this.mask[spot(i, j)] = 255;
      this.maskTex.needsUpdate = true;
      this.pieces++;
      return;
    }
    // ---- detail
    const d = (c.d = { group: new THREE.Group(), own: [], lod: [] });
    c.group.add(d.group);
    const P = r.props;
    if (P.idx.length) {
      const g = new THREE.BufferGeometry().setIndex(gone(P.idx, 1)), all = { position: gone(P.pos, 3), normal: gone(P.nrm, 4, true), uv: gone(P.uv, 2), layer: gone(P.lay, 1), tint: gone(P.col, 4, true) };
      for (const k in all) g.setAttribute(k, all[k]);
      d.built = { pos: P.pos, nrm: P.nrm, lay: P.lay }; // until places.js has read the balconies. All of P is the largest thing a phone keeps
      const m = casts(new Runs(g, this.m.prop, P.cells, () => this.q.nearby), CLOSE | MIDDLE);
      m.receiveShadow = true;
      d.group.add(m);
      d.own.push(g);
    }
    if (r.litter?.idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', gone(r.litter.pos, 3));
      g.setAttribute('normal', gone(r.litter.nrm, 4, true));
      g.setAttribute('uv', gone(r.litter.uv, 2));
      g.setIndex(gone(r.litter.idx, 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.m.litter);
      m.receiveShadow = true;
      m.renderOrder = 1;
      d.group.add((d.bits = m));
      d.own.push(g);
    }
    for (const S of [r.signs, r.stops]) if (S) {
      const t = spent(new THREE.Texture(fit(S.image)));
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false;
      t.anisotropy = 8;
      t.needsUpdate = true;
      const g = new THREE.BufferGeometry();
      const uv = S.uv;
      for (let q = 1; q < uv.length; q += 2) uv[q] = 1 - uv[q]; // bitmaps upload unflipped
      g.setAttribute('position', gone(S.pos, 3));
      g.setAttribute('normal', gone(S.nrm, 4, true));
      g.setAttribute('uv', gone(uv, 2));
      g.setAttribute('glow', gone(S.glow, 1));
      g.setIndex(gone(S.idx, 1));
      g.computeBoundingSphere(); // now: the start hands shapes over before it asks how large they are
      const mat = this.m.sign(t);
      d.group.add(new THREE.Mesh(g, mat));
      d.own.push(g, t, { dispose: () => (this.m.csm.shaders.delete(mat), mat.dispose(), empty(t.image)) });
    }
    if (r.scooters.length) {
      const n = r.scooters.length / 16, mesh = new THREE.InstancedMesh(this.scooter, this.m.gloss, 0), tint = new THREE.Color();
      mesh.instanceMatrix = new THREE.InstancedBufferAttribute(r.scooters, 16);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      const paints = [0xb7bcc0, 0x15171a, 0x8e1b20, 0x1f3f77, 0xe8e6df, 0x2c4a3c, 0x4b4f55, 0xc98a1d];
      for (let q = 0; q < n; q++) tint.set(paints[Math.abs(Math.floor(r.scooters[q * 16 + 12] * 7.3 + q * 3)) % paints.length]).toArray(mesh.instanceColor.array, q * 3);
      mesh.count = n;
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true; // near ones cast theirs from the shared pool
      d.group.add(mesh);
      d.lod.push(this.scooterLod.add(mesh, ox, oz, { color: mesh.instanceColor.array }));
    }
    if (r.wires.length) {
      const g = new THREE.BufferGeometry().setAttribute('position', attr(r.wires, 3));
      d.group.add(new THREE.LineSegments(g, this.wireMat));
      d.own.push(g);
    }
    if (this.parked) d.own.push(...this.parked(d, r.cars, ox, oz));
    for (const [at, lamp, shade] of [[r.lamps, this.lamp, true], [r.brackets, this.bracket, false]]) {
      if (!at.length) continue;
      const im = new THREE.InstancedBufferAttribute(at, 16);
      for (const [geo, mat, cast] of [[lamp.metal, this.m.metal, shade], [lamp.head, this.lampHead, false]]) {
        const mesh = new THREE.InstancedMesh(geo, mat, 0);
        mesh.instanceMatrix = im;
        mesh.count = at.length / 16;
        mesh.computeBoundingSphere();
        if (cast) casts(mesh, CLOSE | MIDDLE);
        d.group.add(mesh);
      }
    }
    if (ox || oz) U.fresh.value.sort((a, b) => b.z - a.z)[0].set(ox, oz, 0); // in place of the one that is there already. At 0, 0 stands whatever has no place of its own
    if (c.afar) c.afar.visible = false;
    if (r.signals.length) this.signals.set(k, r.signals.map((s) => [s[0] + ox, s[1], s[2] + oz, ...s.slice(3)]));
    d.glows = LampLight.ofChunk(r.lamps, r.glows, ox, oz);
    this.version++;
    d.solid = r.solid;
    d.spots = r.spots;
    d.doors = r.doors;
    d.seats = r.seats;
    d.grills = r.grills;
    d.cafes = r.cafes;
    d.hatches = r.hatches;
    still(d.group);
    c.detail = 'on';
    this.mark(type, 2);
  }

  /** Cars, posts and lights of a piece from afar. The boxes are there until its details are. */
  stand(c, { boxes, count, ids, lights, signals }, ox, oz) {
    for (let k = 0; k < lights.length; k += 7) (lights[k] += ox), (lights[k + 2] += oz);
    c.lights = lights;
    c.signals = [];
    for (const [x, y, z, a, cl, ph, , arm] of signals) {
      const cs = Math.cos(a), sn = Math.sin(a), one = { x: x + ox, y, z: z + oz, cs, sn, key: cl * 4 + ph };
      c.signals.push(one);
      if (arm) c.signals.push({ ...one, x: one.x - sn * (arm - 0.1), y: y + this.signal.lift, z: one.z + cs * (arm - 0.1) });
    }
    const n = boxes.length / 16;
    if (!n) return;
    const mesh = new THREE.InstancedMesh(this.box, this.m.gloss, 0), tint = new Float32Array(n * 3);
    let q = 0;
    count.forEach((many, kind) => { for (let i = 0; i < many; i++) (AFAR[kind] ?? (ids[i] === COP ? WHITE : parkedPaint(ids[i]))).toArray(tint, q++ * 3); });
    const once = (a, n) => new THREE.InstancedBufferAttribute(a, n).onUpload(function () { this.array = null; });
    mesh.instanceMatrix = once(boxes, 16);
    mesh.instanceColor = once(tint, 3);
    mesh.count = n;
    mesh.computeBoundingSphere();
    c.group.add((c.afar = mesh));
  }

  dropDetail(k, c) {
    if (c.afar) c.afar.visible = true;
    c.group.remove(c.d.group);
    c.d.group.traverse((o) => o.isInstancedMesh && o.dispose());
    for (const drop of c.d.lod) drop();
    for (const o of c.d.own) o.dispose();
    this.signals.delete(k);
    c.d = null;
    c.detail = null;
    this.version++;
  }

  unload(k, c) {
    ambient.drop(k);
    if (c.detail === 'on') this.dropDetail(k, c);
    c.group.traverse((o) => o.isInstancedMesh && o.dispose());
    this.scene.remove(c.group);
    for (const drop of c.lod) drop();
    for (const o of c.own) o.dispose();
    this.mask[spot(c.i, c.j)] = 0;
    this.maskTex.needsUpdate = true;
    this.chunks.delete(k);
    this.pieces++;
  }

  /** Loaded chunks overlapping a circle. */
  around(x, z, r) {
    const found = []; // a list and not a generator: Safari loses track of those while it compiles them
    for (let i = Math.floor((x - r - 20 - X0) / CHUNK); i <= Math.floor((x + r + 20 - X0) / CHUNK); i++)
      for (let j = Math.floor((z - r - 20 - Z0) / CHUNK); j <= Math.floor((z + r + 20 - Z0) / CHUNK); j++) {
        const c = this.chunks.get(i + '_' + j);
        if (c?.base === 'on') found.push(c);
      }
    return found;
  }
  /** Is this place inside a house? No street leads there. */
  housed(x, z) { return this.around(x, z, 170).some(({ houses }) => houses?.some((walls) => behind(walls, x, z))); } // a house belongs to the square its middle is in
  /** Does a rail run between two places, such as the one down the middle of an avenue? */
  barred(ax, az, bx, bz) {
    return this.around((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2).some(({ rails }) => rails && between(rails, ax, az, bx, bz));
  }
}
