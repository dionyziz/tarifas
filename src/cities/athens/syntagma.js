// The heart of the map gets extra care: the fountain and lamps of Syntagma, and the Unknown Soldier.
import * as THREE from 'three';
import { STONE as MASONRY, WEAVE } from '../../world/grain.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { U, white } from '../../world/materials.js';
import { SMALL } from '../../level.js';
import { place, TOMB } from '../../street/drill.js';
import { monument } from './tomb.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ROUND = SMALL ? [8, 6] : [12, 8]; // a globe the size of a football, a hundred times: every shift begins in front of them

/** Collects simple solids with a colour each, in a frame turned by `yaw` around (x, z). */
class Kit {
  constructor() { this.parts = []; }
  add(g, colour, m) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    if (m) g.applyMatrix4(m);
    const c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.parts.push(g);
  }
  box(w, h, d, x, y, z, c, m) { this.add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), c, m); }
  tube(a, b, r0, r1, c, m, seg = 10) {
    const d = V(...b).sub(V(...a)), len = d.length();
    this.add(new THREE.CylinderGeometry(r1, r0, len, seg).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), c, m);
  }
  ball(x, y, z, sx, sy, sz, c, m) { this.add(new THREE.SphereGeometry(1, 14, 10).scale(sx, sy, sz).translate(x, y, z), c, m); }
  lathe(profile, c, m, seg = 48) { this.add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), c, m); }
  mesh(mat) {
    const mesh = new THREE.Mesh(mergeGeometries(this.parts), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

function flagMaterial(mats) {
  const c = document.createElement('canvas');
  c.width = 540, c.height = 360;
  const g = c.getContext('2d');
  for (let i = 0; i < 9; i++) (g.fillStyle = i % 2 ? '#f4f5f7' : '#1257a8'), g.fillRect(0, i * 40, 540, 40);
  g.fillStyle = '#1257a8', g.fillRect(0, 0, 200, 200);
  g.fillStyle = '#f4f5f7', g.fillRect(80, 0, 40, 200), g.fillRect(0, 80, 200, 40);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return mats.solid('flag', { roughness: 0.8 }, [WEAVE, 0.12, 0.3, 0.2], map);
}

/** In steps: see breathe.js. */
export function* dressSyntagma(scene, city, mats) {
  const H = (x, z) => city.H(x, z) + 0.14, stone = mats.solid('smooth', { roughness: 0.62 }, [MASONRY, 0.8, 0.22, 0.35]);
  const glows = [], globes = [];
  const MARBLE = 0xddd6c8, IRON = 0x23292a;

  // ---- fountain: a wide basin, two bowls, jets
  const fx = 8, fz = -7, fy = H(fx, fz), f = new Kit();
  f.lathe([[6.6, 0], [6.6, 0.5], [6.75, 0.5], [6.75, 0.62], [6.1, 0.62], [6.1, 0.12], [0, 0.12]], MARBLE);
  f.lathe([[0.9, 0.1], [0.7, 0.5], [0.42, 0.9], [0.45, 1.35], [1.5, 1.62], [2.2, 1.95], [2.28, 2.02], [2.1, 2.02], [1.2, 1.75], [0, 1.72]], MARBLE);
  f.lathe([[0.3, 1.7], [0.2, 2.2], [0.24, 2.7], [0.8, 2.86], [1.1, 3.06], [1.02, 3.08], [0, 2.92]], MARBLE);
  const fountain = f.mesh(stone);
  fountain.position.set(fx, fy, fz);
  scene.add(fountain);
  const water = new THREE.Group();
  const pond = mats.solid('pond', { color: 0x2c5558, roughness: 0.06, metalness: 0.1 });
  for (const [r, y] of [[6.1, 0.48], [2.1, 1.98], [1.0, 3.05]]) {
    const m = new THREE.Mesh(white(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2)), pond);
    m.position.y = y;
    m.receiveShadow = true;
    water.add(m);
  }
  const N = 2600, a = new Float32Array(N * 4), p0 = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const kind = i % 10 < 3 ? 0 : i % 10 < 6 ? 1 : 2, t = (Math.floor(Math.random() * (kind === 2 ? 14 : 24)) / (kind === 2 ? 14 : 24)) * 6.2832 + Math.random() * 0.03;
    a.set([kind, t, Math.random(), Math.random()], i * 4);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p0, 3)).setAttribute('a', new THREE.BufferAttribute(a, 4));
  g.boundingSphere = new THREE.Sphere(V(0, 2, 0), 8);
  const jets = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: U.time, uDay: U.day, uNight: U.night },
    vertexShader: /* glsl */ `attribute vec4 a; uniform float uTime; varying float vA;
      void main(){
        float t = fract(a.z + uTime * (a.x < .5 ? .85 : a.x < 1.5 ? 1.15 : .62)), c = cos(a.y), s = sin(a.y); vec3 p;
        if (a.x < .5) p = vec3(c * (1.1 + t * .75), 3.05 - t * t * 1.05, s * (1.1 + t * .75));          // upper bowl spills into the lower
        else if (a.x < 1.5) p = vec3(c * (2.28 + t * .6), 2.0 - t * t * 1.5, s * (2.28 + t * .6));      // lower bowl into the basin
        else { float r = 5.5 - t * 2.9; p = vec3(c * r, .5 + 9.2 * t * (1. - t), s * r); }               // jets from the rim
        p += (fract(vec3(a.w * 37., a.w * 71., a.w * 113.)) - .5) * (.05 + .16 * t);
        vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v;
        gl_PointSize = clamp(projectionMatrix[1][1] * 26. * (.7 + a.w) / -v.z, 1., 14.); vA = smoothstep(1., .8, t) * .5;
      }`,
    fragmentShader: /* glsl */ `uniform float uDay, uNight; varying float vA;
      void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(.95, .98, 1.) * (.9 * uDay + .06) + vec3(1., .86, .62) * .55 * uNight, vA * smoothstep(.5, .15, d)); }`,
  }));
  water.add(jets);
  water.position.copy(fountain.position);
  scene.add(water);
  glows.push(fx, fy, fz, 4.5, 4.2, 3.6, 2.6);

  yield;

  // ---- old-style lamps: three globes on an iron post
  const L = new Kit(), post = (x, z) => {
    const y = H(x, z), m = new THREE.Matrix4().makeTranslation(x, y, z);
    L.lathe([[0.22, 0], [0.22, 0.2], [0.12, 0.42], [0.075, 0.6], [0.06, 3.3], [0.1, 3.4], [0.04, 3.55], [0, 4.0]], IRON, m, 12);
    for (let k = 0; k < 3; k++) {
      const t = k * 2.094, c = Math.cos(t) * 0.5, s = Math.sin(t) * 0.5;
      L.tube([0, 3.25, 0], [c, 3.42, s], 0.02, 0.02, IRON, m, 6);
      globes.push(new THREE.SphereGeometry(0.17, ...ROUND).translate(x + c, y + 3.6, z + s));
    }
    globes.push(new THREE.SphereGeometry(0.19, ...ROUND).translate(x, y + 4.12, z));
    glows.push(x, y, z, 3.9, 5.2, 3.9, 2.4);
  };
  for (let k = 0; k < 10; k++) post(fx + Math.cos(k * 0.628 + 0.3) * 15, fz + Math.sin(k * 0.628 + 0.3) * 15);
  for (const x of [-42, -26, 38, 54]) for (const z of [-15, 1]) post(x, z);
  for (const x of [-30, -8, 18, 40]) for (const z of [-46, 32]) post(x, z);

  // ---- the Unknown Soldier: see tomb.js (u = towards the Parliament, v = along the wall). His guards are in street/evzones.js
  yield;
  const W = new Kit(), my = H(TOMB.x - 2, TOMB.z), at = (u, v, y = 0) => new THREE.Matrix4().makeRotationY(-TOMB.yaw).setPosition(TOMB.x, my, TOMB.z).multiply(new THREE.Matrix4().makeTranslation(u, y, v));
  for (const [u, v, far] of yield* monument(W, at)) { const [x, z] = place(TOMB, u, v); glows.push(x, my, z, far, 5.4, 4.4, 2.8); }
  yield;
  const wall = W.mesh(stone);
  scene.add(L.mesh(stone), wall);
  const flag = white(new THREE.PlaneGeometry(2.7, 1.8, 18, 6).translate(1.4, 0, 0)), fm = flagMaterial(mats);
  const fly = (pos, k = 1) => {
    const m = new THREE.Mesh(flag, fm);
    m.position.copy(pos);
    m.rotation.y = 0.9;
    m.scale.setScalar(k);
    m.castShadow = true;
    scene.add(m);
  };
  for (const s of [-1, 1]) fly(V(0, 0, 0).applyMatrix4(at(7.45, s * 13.5, 9.2)));
  const bulbs = new THREE.Mesh(mergeGeometries(globes), new THREE.MeshBasicMaterial());
  scene.add(bulbs);
  return { glows, bulbs: bulbs.material };
}
