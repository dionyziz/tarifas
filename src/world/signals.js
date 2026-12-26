import * as THREE from 'three';
import { casts, CLOSE, MIDDLE } from './rings.js';
import { U } from './materials.js';
import { lightState } from '../game/nav.js';

const ON = [new THREE.Color(0.08, 5, 1.5), new THREE.Color(6, 2.4, 0.05), new THREE.Color(7, 0.1, 0.04)];
const OFF = [new THREE.Color(0.002, 0.012, 0.006), new THREE.Color(0.016, 0.009, 0.001), new THREE.Color(0.02, 0.002, 0.001)];
const MOST = 360; // drawn at once: only round Omonoia there are ever more within reach

/** Traffic lights near the player. */
export class Signals {
  constructor(scene, city, mats) {
    this.city = city;
    const g = city.signal, mesh = (geo, mat, max = MOST) => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
      return m;
    };
    this.lift = g.lift;
    this.post = mesh(g.post, mats.metal);
    this.mast = mesh(g.mast, mats.metal);
    this.arm = mesh(g.arm, mats.metal);
    this.head = mesh(g.head, mats.lamps, MOST * 2);
    this.head.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 6).fill(1), 3);
    // lens order in the geometry: red, amber, green
    this.lens = g.lens.map((geo) => {
      const m = mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), MOST * 2);
      m.setColorAt(0, ON[0]);
      return m;
    });
    for (const m of [this.post, this.mast, this.arm]) casts(m, CLOSE | MIDDLE);
    casts(this.head, CLOSE);
    this.key = '';
  }
  /** Puts them where they stand: the nearest ones, should there ever be too many. */
  build(x, z) {
    const all = [...this.city.signals.values()].flat();
    this.full = all.length > MOST;
    this.at = [x, z];
    if (this.full) all.sort((a, b) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z)).length = MOST;
    const m = new THREE.Matrix4(), long = new THREE.Matrix4(), kinds = new Map();
    const add = (mesh, m) => mesh.setMatrixAt(mesh.count++, m);
    for (const q of [this.post, this.mast, this.arm, this.head, ...this.lens]) q.count = 0;
    this.shows = []; // which of the kinds below every head shows
    this.heads = []; // and where it hangs: x, y, z, which way it looks, and the ground under it
    const head = (kind) => {
      for (const q of [this.head, ...this.lens]) add(q, m);
      this.shows.push(kind);
      this.heads.push([m.elements[12], m.elements[13], m.elements[14], facing, foot]);
    };
    let facing = 0, foot = 0;
    for (const [px, y, pz, a, cl, ph, bare, arm] of all) {
      const key = cl * 4 + ph, kind = kinds.get(key) ?? (kinds.set(key, kinds.size), kinds.size - 1);
      m.makeRotationY(-a).setPosition(px, y, pz);
      (facing = a), (foot = y);
      if (!bare) add(arm ? this.mast : this.post, m);
      head(kind);
      if (!arm) continue;
      add(this.arm, long.copy(m).scale(new THREE.Vector3(1, 1, arm)));
      m.setPosition(px - Math.sin(a) * (arm - 0.1), y + this.lift, pz + Math.cos(a) * (arm - 0.1));
      head(kind);
    }
    for (const q of [this.post, this.mast, this.arm, this.head, ...this.lens]) q.instanceMatrix.needsUpdate = true;
    this.kinds = [...kinds.keys()].map((k) => [k >> 2, k & 3]);
    this.last = null;
  }
  /** Tells of every light within r metres that looks towards (x, z): place, ground, and 0 green, 1 amber, 2 red. */
  lit(x, z, r, tell) {
    this.heads?.forEach(([px, py, pz, a, foot], i) => {
      const dx = x - px, dz = z - pz, cs = Math.cos(a), sn = Math.sin(a), state = this.now?.[this.shows[i]];
      if (Math.abs(dx) > r || Math.abs(dz) > r || dx * cs + dz * sn < 2 || !(state >= 0 && state < 3)) return;
      tell(px + cs * 0.35, py + 2.65 + state * 0.3, pz + sn * 0.35, foot, state);
    });
  }
  update(time, x, z) {
    const key = [...this.city.signals.keys()].join();
    if (key !== this.key || (this.full && Math.hypot(x - this.at[0], z - this.at[1]) > 30)) (this.key = key), this.build(x, z);
    if (!this.kinds?.length) return;
    for (const q of this.lens) q.material.color.setScalar(0.4 + 0.6 * U.night.value); // as bright as at night they would be white by day
    const now = (this.now = this.kinds.map(([cl, ph]) => lightState(cl, ph, time))), said = now.join('');
    if (said === this.last) return;
    this.last = said;
    for (let k = 0; k < 3; k++) {
      const st = 2 - k; // lens 0 is red (state 2)
      this.shows.forEach((kind, i) => this.lens[k].setColorAt(i, now[kind] === st ? ON[st] : OFF[st]));
      this.lens[k].instanceColor.needsUpdate = true;
    }
  }
}
