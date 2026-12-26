// Detailed models only where they can be seen: instances near the player move from their chunk's light mesh
// into shared pools of better models, and back again as the player drives on.
// And of all of them only those are drawn that are in the picture: a phone held upright shows a sixth of what stands round the cab, and its card worked on every corner of the rest.
import * as THREE from 'three';
import { casts, CLOSE, MIDDLE } from './rings.js';

/** So many metres the player drives before we look again who is near. */
export const STRIDE = 4;
const TURN = 0.14; // and so far, in radians, the eyes turn before we look again who is in the picture

const v = new THREE.Vector3(), round = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
/** What a camera has in view, seen from above: where it is, where it looks, and how far to each side. Somewhat more than that, so that it stays true until it has gone STRIDE metres or turned by TURN. */
export function view({ position, quaternion, projectionMatrix: { elements: e }, far }) {
  v.set(0, 0, -1).applyQuaternion(quaternion);
  const yaw = Math.atan2(v.z, v.x);
  let half = 0;
  for (const i of [-1, 1]) for (const j of [-1, 1]) v.set(i / e[0], j / e[5], -1).applyQuaternion(quaternion), (half = Math.max(half, round(Math.atan2(v.z, v.x) - yaw)));
  const wide = half + TURN > 1.5; // nearly half of the world or more, or it looks at the sky or its feet: then all of it counts
  return { x: position.x, z: position.z, yaw, half, far: wide ? 1e9 : far / Math.cos(half), fx: Math.cos(yaw), fz: Math.sin(yaw), sin: wide ? 0 : Math.sin(half + TURN), cos: wide ? 0 : Math.cos(half + TURN) };
}
/** Whether `was` is still true for that camera. */
const holds = (was, now) => Math.hypot(was.x - now.x, was.z - now.z) + Math.max(0, now.far - was.far) < STRIDE && round(was.yaw - now.yaw) + Math.max(0, now.half - was.half) < TURN;
/** Metres from the nearer edge of what it has in view, inwards. All that is above -(how wide a thing is + STRIDE) may be in the picture. */
export function inside(o, x, z) {
  const u = x - o.x, w = z - o.z, ahead = u * o.fx + w * o.fz;
  return Math.min(ahead * o.sin - Math.abs(w * o.fx - u * o.fz) * o.cos, o.far - Math.hypot(u, w));
}

// In what order the instances of a mesh lie: those in the picture, then those in the mirror, then those that only throw a shadow into it, and last those that a better model stands in for.
// So each of these pictures needs only as many of them, from the first one on.
const FRONT = 0, REST = 2, OUT = 3;
export const REAR = 1;
let picture = FRONT;
function drawn() { this.count = this.upTo[picture]; }
function shaded() { this.count = this.upTo[REST]; }
function lies(mesh) {
  mesh.upTo = [mesh.count, mesh.count, mesh.count];
  mesh.onBeforeRender = drawn;
  mesh.onBeforeShadow = shaded;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
}
/** How far the corners of a shape are from its middle. */
const wide = (g) => (g.boundingSphere || g.computeBoundingSphere(), g.boundingSphere.radius + g.boundingSphere.center.length());

/** All the Lods of the city, as the pictures of one moment want them. */
export class Sight {
  constructor(lods) {
    this.lods = lods;
    this.was = [];
  }
  /** Before each picture. front, rear: the cameras of the driver and of the mirror. */
  look(front, rear) {
    const now = [view(front), view(rear)], moved = !this.was.length || now.some((o, k) => !holds(this.was[k], o));
    if (moved) this.was = now;
    for (const l of this.lods) l.sort?.(this.was, moved);
    this.show(FRONT);
  }
  /** Which picture is next. An empty mesh would cost a call. */
  show(which) {
    picture = which;
    for (const l of this.lods) l.show?.(which);
  }
  mirror(on) { this.show(on ? REAR : FRONT); }
  /** The shadows of a picture are drawn once it is clear what will be in it. */
  shadows() { for (const l of this.lods) l.show?.(REST); }
}

export class Lod {
  /** steps: [model, how far it reaches, how many at most, for which of them], the best one first. The last is asked with a number for each, and is not needed when a model is for all.
      A step can have a number and a material of its own, [..., { of, mat }]: then add() is told for every instance which of the numbers it is, and only those steps are for it. Their models are not copied: somebody may still give them a finer shape.
      None at all: there is only what each chunk has.
      extras: per-instance attributes and their sizes; `color` means the mesh's own instance colour. shade: what draws their shadows, if not the usual. */
  constructor(scene, steps, mat, extras = {}, shade) {
    const best = Math.min(...steps.map((s) => s[1]));
    Object.assign(this, { reach: Math.max(...steps.map((s) => s[1])), extras: Object.entries(extras), groups: new Set(), dirty: true, stale: true, x: 1e9, z: 1e9 });
    this.steps = steps.map(([geo, radius, cap, fits, { of = 0, mat: own = mat } = {}]) => {
      const g = own === mat ? geo.clone() : geo, mesh = new THREE.InstancedMesh(g, own, cap);
      const more = this.extras.map(([name, size]) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size).setUsage(THREE.DynamicDrawUsage);
        if (name === 'color') mesh.instanceColor = a;
        else g.setAttribute(name, a);
        return { name, size, a };
      });
      mesh.count = 0;
      lies(mesh);
      mesh.frustumCulled = false;
      casts(mesh, radius > best ? MIDDLE : CLOSE | MIDDLE).receiveShadow = true;
      mesh.customDepthMaterial = shade;
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, more, cap, fits, of, R2: radius * radius, n: 0, at: [0, 0, 0] };
    });
    this.wide = Math.max(0, ...this.steps.map((s) => wide(s.mesh.geometry)));
    this.sorts = [];
    for (const s of this.steps) (this.sorts[s.of] ??= []).push(s);
  }

  /** mesh: light version standing in a chunk whose corner is (ox, oz); data: its values for each extra. From now on its instances lie in whatever order is best: where they are is in `src`, which stays as it was. */
  add(mesh, ox, oz, data = {}, which = null) {
    const src = mesh.instanceMatrix.array.slice(), n = src.length / 16;
    let most = 0;
    for (let k = 0; k < src.length; k += 16) most = Math.max(most, Math.hypot(src[k], src[k + 1], src[k + 2]), Math.hypot(src[k + 4], src[k + 5], src[k + 6]));
    // to: which step stands in for it, from 1 on. in: in which of the pictures it is
    const g = { mesh, ox, oz, which, src, hid: false, stale: true, to: new Uint8Array(n), in: new Uint8Array(n), all: -1, r: Math.max(this.wide, wide(mesh.geometry)) * most + STRIDE, ball: mesh.boundingSphere,
      more: this.extras.map(([name, size]) => ({ name, size, src: data[name].slice(), a: name === 'color' ? mesh.instanceColor : mesh.geometry.attributes[name] })) };
    lies(mesh);
    for (const { a } of g.more) a.setUsage(THREE.DynamicDrawUsage);
    this.groups.add(g);
    this.dirty = true;
    return () => (this.groups.delete(g), (this.dirty = true));
  }

  /** Who gets a better model, from where the cab is now. */
  update(x, z) {
    if (!this.dirty && Math.hypot(x - this.x, z - this.z) < STRIDE) return;
    Object.assign(this, { dirty: false, stale: true, x, z });
    const R = this.reach;
    for (const s of this.steps) s.n = 0;
    for (const g of this.groups) {
      const u = x - g.ox, w = z - g.oz, S = g.src, close = u > -R && w > -R && u < 250 + R && w < 250 + R;
      if (!close && !g.hid) continue;
      g.hid = false;
      g.stale = true;
      for (let k = 0, i = 0; i < S.length; k++, i += 16) {
        const d2 = (S[i + 12] - u) ** 2 + (S[i + 14] - w) ** 2, to = close && (g.which ? this.sorts[g.which[k]] : this.steps).find((s) => d2 < s.R2 && s.n < s.cap && (!s.fits || s.fits(k + Math.floor(S[i + 12]))));
        g.to[k] = to ? this.steps.indexOf(to) + 1 : 0;
        if (to) to.n++, (g.hid = true);
      }
    }
  }

  /** Puts them in order for what the driver and the mirror have in view. moved: they see something else than the last time. */
  sort(eyes, moved) {
    if (!moved && !this.stale) return;
    this.stale = false;
    for (const s of this.steps) s.at.fill(0);
    for (const g of this.groups) {
      const { src: S, in: where, ball, r } = g, n = where.length;
      let all = -1, news = g.stale;
      if (moved || news) {
        if (ball) { // mostly the whole chunk is in a picture, or none of it
          const [a, b] = eyes.map((o) => inside(o, ball.center.x + g.ox, ball.center.z + g.oz));
          all = a > ball.radius ? FRONT : a > -ball.radius - r ? -1 : b > ball.radius ? REAR : b > -ball.radius - r ? -1 : REST;
        }
        if (all < 0) for (let k = 0; k < n; k++) {
          const x = S[k * 16 + 12] + g.ox, z = S[k * 16 + 14] + g.oz, to = inside(eyes[0], x, z) > -r ? FRONT : inside(eyes[1], x, z) > -r ? REAR : REST;
          if (to !== where[k]) (where[k] = to), (news = true);
        }
        else if (all !== g.all) where.fill(all), (news = true);
        g.all = all;
      }
      if (g.hid) for (let k = 0; k < n; k++) if (g.to[k]) this.steps[g.to[k] - 1].at[where[k]]++;
      if (news) this.lay(g);
    }
    for (const { mesh, at } of this.steps) {
      const [a, b, c] = at;
      mesh.upTo = [a, a + b, a + b + c];
      (at[0] = 0), (at[1] = a), (at[2] = a + b); // where the next one of each goes
    }
    for (const g of this.groups) if (g.hid) for (let k = 0; k < g.to.length; k++) if (g.to[k]) {
      const { mesh, more, at } = this.steps[g.to[k] - 1], n = at[g.in[k]]++, out = mesh.instanceMatrix.array, i = k * 16;
      for (let q = 0; q < 16; q++) out[n * 16 + q] = g.src[i + q];
      (out[n * 16 + 12] += g.ox), (out[n * 16 + 14] += g.oz);
      for (const [j, { size, a }] of more.entries()) for (let q = 0; q < size; q++) a.array[n * size + q] = g.more[j].src[k * size + q];
    }
    for (const { mesh, more } of this.steps) if (mesh.upTo[REST]) for (const a of [mesh.instanceMatrix, ...more.map((m) => m.a)]) a.needsUpdate = true;
  }
  /** The instances of one chunk, those of each picture together. */
  lay(g) {
    const { mesh, src, more, to, in: where } = g, out = mesh.instanceMatrix.array, at = [0, 0, 0, 0];
    g.stale = false;
    for (let k = 0; k < to.length; k++) at[to[k] ? OUT : where[k]]++;
    for (let n = 0, q = 0; q < 4; q++) [at[q], n] = [n, n + at[q]];
    mesh.upTo = [at[REAR], at[REST], at[OUT]];
    for (let k = 0; k < to.length; k++) {
      const n = at[to[k] ? OUT : where[k]]++;
      for (let q = 0; q < 16; q++) out[n * 16 + q] = src[k * 16 + q];
      for (const { size, src: from, a } of more) for (let q = 0; q < size; q++) a.array[n * size + q] = from[k * size + q];
    }
    for (const a of [mesh.instanceMatrix, ...more.map((m) => m.a)]) a.needsUpdate = true;
  }

  show(which) {
    for (const { mesh } of this.steps) mesh.visible = mesh.upTo[which] > 0;
    for (const { mesh } of this.groups) mesh.visible = mesh.upTo[which] > 0 && !mesh.away;
  }
}
