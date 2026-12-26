// What comes with the finer pass, seen from the driver's seat: a packet on the dash, golden beads at the mirror, a star at the end of the bonnet, leather and a gold line.
// Fetched by src/cab/better.js for those who have it. It wears the shaders the cab has already, so nothing has to be compiled for it.
import * as THREE from 'three';
import { bought } from '../game/bought.js';
import { NAME, PICTURE } from '../game/fine.js';
import { SMALL } from '../level.js';
import { TOUCH } from '../ui/touch.js';
import { U } from '../world/materials.js';
import { deck } from './body.js';
import { compiled, lerp, mesh, skin, sm, stuff, tube, V } from './kit.js';
import { again, pack } from './pack.js';

const W = 0.0857, H = 0.086, D = 0.017; // the packet, in metres: a flat, wide case for two rows of ten. The picture is as wide as it is high, almost
const LID = 0.0057; // the whole wide face is its lid, this thick. It opens like a book, so the seam runs round the narrow sides and never over the picture
const LEAN = 0.72; // how far it lies back
const NAVY = '#17185a', GOLD = '#b9975a', CREAM = '#e9dfbd'; // as on the picture, and the card underneath
/** Of the same shader as m, and another colour. */
function like(m, more) {
  const c = new m.constructor().copy(m);
  c.onBeforeCompile = m.onBeforeCompile;
  c.setValues(more);
  return c;
}
const lathe = (points, n) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), n);

// ---------------------------------------------------------------- the packet
const AXES = ['x', 'y', 'z'];
/** A box of folded card, from z0 to z1 of the depth. less: how much narrower than the lid. Its front wears the left square of the sheet, its left and right the strip next to that, its top and bottom the one below. */
function carton(z0, z1, less) {
  const s = 2, r = 0.0004, size = [W - less, H - less, z1 - z0], g = new THREE.BoxGeometry(...size, s * 2, s * 2, s * 2), { position: p, normal: n, uv } = g.attributes, q = V(), c = V();
  // the inner points of each side go to where the fold begins
  const ease = (v, half) => Math.sign(v) * [0, half - r, half][Math.round((Math.abs(v) / half) * s)];
  for (let i = 0; i < p.count; i++) {
    const to = [n.getX(i), n.getY(i), n.getZ(i)], side = to.findIndex((v) => Math.abs(v) > 0.5);
    [p.getX(i), p.getY(i), p.getZ(i)].forEach((v, k) => (q[AXES[k]] = k === side ? (Math.sign(to[k]) * size[k]) / 2 : ease(v, size[k] / 2)));
    AXES.forEach((k, j) => (c[k] = Math.min(Math.max(q[k], r - size[j] / 2), size[j] / 2 - r)));
    q.sub(c).normalize();
    n.setXYZ(i, q.x, q.y, q.z);
    q.multiplyScalar(r).add(c);
    q.z += (z0 + z1) / 2;
    p.setXYZ(i, q.x, q.y, q.z);
    const x = q.x / W + 0.5, y = 0.25 + (q.y / H + 0.5) * 0.75, z = q.z / D + 0.5;
    if (side === 1) uv.setXY(i, x * 0.75, 0.02 + z * 0.21);
    else if (side === 2) uv.setXY(i, x * 0.75, y);
    else uv.setXY(i, 0.77 + z * 0.21, y);
  }
  return g;
}
/** What it lies on: a wedge behind it, narrower, of the dark corner of the sheet. */
function stand() {
  const g = new THREE.CylinderGeometry(1, 1, 0.062, 3, 1).toNonIndexed(), p = g.attributes.position, up = 0.056, to = [[-0.001, 0.0015], [Math.sin(LEAN) * up, Math.cos(LEAN) * up - 0.001], [Math.sin(LEAN) * up + 0.014, 0]];
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(((Math.atan2(p.getX(i), p.getZ(i)) + Math.PI * 2) / (Math.PI * 2)) * 3) % 3, mid = Math.hypot(p.getX(i), p.getZ(i)) < 0.5, [z, y] = mid ? [0, 1].map((j) => (to[0][j] + to[1][j] + to[2][j]) / 3) : to[k];
    p.setXYZ(i, p.getY(i), y, -z);
    g.attributes.uv.setXY(i, 0.9, 0.12);
  }
  g.computeVertexNormals();
  return g;
}
/** The picture as it is, and next to it the narrow sides, which it does not show: the edge of the lid in the same blue with a gold line, the shadow under it, and cream card. */
function sheet(img) {
  const S = SMALL ? 256 : 512, F = S * 0.75, room = S * 0.01, all = S * 0.21, seam = (1 - LID / D) * all, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = S;
  g.fillStyle = '#1d1512';
  g.fillRect(0, 0, S, S);
  g.imageSmoothingQuality = 'high';
  for (const more of [room, 0]) g.drawImage(img, 0, 0, F + more, F + more); // its edge goes on a little: from further away it runs into what is next to it
  // from the back to the front
  const side = (fill) => [[CREAM, -room, seam + room], ['#33291f', seam - S * 0.008, S * 0.008], [NAVY, seam, all - seam + room], [GOLD, seam + (all - seam) * 0.34, S * 0.011]].forEach(([k, at, w]) => ((g.fillStyle = k), fill(at, w)));
  side((at, w) => g.fillRect(S * 0.77 + at, 0, w, F));
  side((at, w) => g.fillRect(0, S * 0.98 - at - w, F, w));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** It stands on the lower edge of its back, which is where its place is. */
function packet(cabin, map) {
  const p = new THREE.Group(), lies = new THREE.Group(), mat = like(cabin.stackMat, { map, emissiveMap: map, roughness: 0.42, specularIntensity: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.12, emissiveIntensity: 0 });
  lies.position.set(0, (Math.cos(LEAN) * H) / 2 + (Math.sin(LEAN) * D) / 2, (Math.cos(LEAN) * D) / 2 - (Math.sin(LEAN) * H) / 2);
  lies.rotation.x = -LEAN;
  p.add(lies);
  mesh(carton(-D / 2, D / 2 - LID - 0.0002, 0.001), mat, lies);
  mesh(carton(D / 2 - LID, D / 2, 0), mat, lies);
  mesh(stand(), mat, p);
  p.userData.mat = mat;
  pack([p]);
  return p;
}

// ---------------------------------------------------------------- the beads
/** What polished gold sees in here, made once: by day the windows between their pillars, by night a street with its lamps, all the way round, so that they can stream past. x: ahead, y: up, z: right. */
function mirrored(cabin, night) {
  const scene = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(5, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d;
      float in2(float x, float a, float b, float s){ return smoothstep(a - s, a + s, x) * smoothstep(b + s, b - s, x); }
      void main(){
        vec3 n = normalize(d), c; ${night ? `
        float a = atan(n.y, n.x) * 4. / 3.14159, k = abs(fract(a) - .5), side = abs(n.z); // eight pairs of lamps
        c = vec3(.008, .009, .016) + vec3(.035, .021, .01) * in2(side, .35, .9, .2);
        c += vec3(9., 5.2, 2.1) * smoothstep(.13, .03, length(vec2(k, (side - .42 - .1 * sin(floor(a) * 2.4)) * 1.9)));
        c += vec3(1.5, 1.1, .7) * in2(side, .72, .8, .015) * in2(k, .1, .3, .02) * step(.4, fract(sin(floor(a) * 12.98) * 43.7)); // and a lit window here and there` : `
        float az = atan(n.z, n.x), side = abs(az), up = n.y; // 0: ahead, a half turn: behind
        float glass = in2(up, -.12 - .1 * cos(side), .5, .025) * (1. - in2(side, .92, 1.12, .02)) * (1. - in2(side, 1.82, 1.96, .02)) * (1. - in2(side, 2.42, 2.72, .02));
        vec3 out_ = mix(vec3(1.05, .9, .72), vec3(1.75, 1.9, 2.1), smoothstep(.0, .34, up)); // houses, then sky
        out_ = mix(vec3(.4, .37, .33), out_, smoothstep(-.06, .03, up)); // and the street
        c = mix(vec3(.05, .036, .026) + vec3(.2, .185, .165) * smoothstep(.35, .8, up), out_, glass);
        c += vec3(1.1, .62, .08) * in2(up, -.34, -.2, .02) * smoothstep(.75, .5, side); // its own yellow, ahead`}
        gl_FragColor = vec4(c, 1.);
      }`,
  }));
  scene.add(ball);
  const { texture } = cabin.pmrem.fromScene(scene, 0, 0.1, 20, { size: 128 }); // as large as the cabin's own: of the same shader
  ball.geometry.dispose(), ball.material.dispose();
  return texture;
}
const N = 9, R = 0.0051, PITCH = 0.0102; // on either side
/** Two strands of silk from the mirror, golden beads on both, and where they meet a shield and a tassel. x: to the driver's right, z: towards the driver. */
function beads(cabin) {
  const M = cabin.mat, all = new THREE.Group(), tail = new THREE.Group(), few = SMALL;
  const gold = like(M.chrome, { color: new THREE.Color(1, 0.67, 0.25), roughness: 0.06 });
  const silk = like(M.thread, { color: 0x101a60, emissive: 0x040828, roughness: 0.5 }), thread = like(M.thread, { color: 0xd9ab4e, roughness: 0.4 });
  const enamel = stuff({ color: 0x0a1c80, emissive: 0x030b3c, roughness: 0.06, clearcoat: 1 });
  // each bead is turned: a ball with a small collar where the silk goes in
  const k = few ? 7 : 17, ball = Array.from({ length: k }, (_, i) => lerp(-1.12, 1.12, i / (k - 1))).map((a) => [Math.cos(a) * R, Math.sin(a) * R]);
  const bead = lathe([[0.0012, -R], [0.0019, -R * 0.985], [0.002, -R * 0.93], ...ball, [0.002, R * 0.93], [0.0019, R * 0.985], [0.0012, R]], few ? 12 : 30), up = V(0, 1, 0);
  for (const s of [-1, 1]) {
    const line = [[0, 0.004, 0], [s * 0.0022, -0.008, 0], [s * 0.0105, -0.03, s * 0.001], [s * 0.0172, -0.06, s * 0.002], [s * 0.0166, -0.086, s * 0.0018], [s * 0.0092, -0.108, s * 0.001], [s * 0.0012, -0.1205, 0]];
    const c = new THREE.CatmullRomCurve3(line.map((q) => V(...q)), false, 'centripetal'), L = c.getLength();
    mesh(tube(line, 0.0008, few ? 18 : 40, false, few ? 4 : 6), silk, all, false);
    for (let i = 0; i < N; i++) {
      const t = 1 - (0.0075 + (i + 0.5) * PITCH) / L, b = mesh(bead, gold, all);
      b.position.copy(c.getPointAt(t));
      b.quaternion.setFromUnitVectors(up, c.getTangentAt(t));
    }
  }
  mesh(new THREE.TorusGeometry(0.0031, 0.0008, few ? 5 : 8, few ? 14 : 28), gold, all).position.y = 0.002; // the ring it hangs by
  // «παπάς»: the one that does not run, and holds both ends
  mesh(lathe([[0.0008, -0.006], [0.0022, -0.0058], [0.0026, -0.005], [0.0021, -0.0043], [0.0034, -0.0032], [0.0044, -0.0012], [0.0044, 0.0012], [0.0034, 0.0032], [0.0021, 0.0043], [0.0026, 0.005], [0.0024, 0.0058], [0.0008, 0.0062]], few ? 14 : 30), gold, all).position.y = -0.1225;
  // the shield, blue enamel in a golden rim, and on it a steering wheel
  tail.position.y = -0.1285;
  all.add(tail);
  const shield = (k) => {
    const o = new THREE.Shape(), a = 0.0122 * k, t = 0.0098 * k, b = 0.0162 * k;
    o.moveTo(0, t * 1.12);
    o.quadraticCurveTo(-a * 0.5, t * 0.86, -a, t);
    o.bezierCurveTo(-a * 1.02, -b * 0.25, -a * 0.72, -b * 0.62, 0, -b);
    o.bezierCurveTo(a * 0.72, -b * 0.62, a * 1.02, -b * 0.25, a, t);
    o.quadraticCurveTo(a * 0.5, t * 0.86, 0, t * 1.12);
    return o;
  };
  const cy = -0.0125, wy = cy - 0.0012, wz = 0.0024, round = few ? 6 : 16;
  mesh(new THREE.ExtrudeGeometry(shield(0.9), { depth: 0.0016, bevelThickness: 0.0009, bevelSize: 0.0012, bevelSegments: few ? 2 : 5, curveSegments: round }).translate(0, cy, -0.0008), gold, tail);
  mesh(new THREE.ExtrudeGeometry(shield(0.76), { depth: 0.0001, bevelThickness: 0.0005, bevelSize: 0.0006, bevelSegments: few ? 1 : 3, curveSegments: round }).translate(0, cy, 0.0014), enamel, tail, false);
  mesh(new THREE.TorusGeometry(0.0058, 0.0008, few ? 5 : 10, few ? 20 : 44), gold, tail).position.set(0, wy, wz);
  mesh(new THREE.SphereGeometry(0.0017, few ? 8 : 16, few ? 6 : 10).scale(1, 1, 0.6), gold, tail).position.set(0, wy, wz);
  for (const a of [0.12, Math.PI - 0.12, -Math.PI / 2]) {
    const s = mesh(new THREE.CylinderGeometry(0.0005, 0.0008, 0.005, few ? 5 : 8).rotateZ(-Math.PI / 2).translate(0.0032, 0, 0), gold, tail);
    s.position.set(0, wy, wz);
    s.rotation.z = a;
  }
  // the tassel: a golden cap, blue silk that opens downwards, and a few golden threads among it
  const top = cy - 0.0178, LONG = 0.03, n = few ? 48 : 120, rows = few ? 4 : 8, threads = few ? 0 : 14;
  mesh(lathe([[0.0036, -0.0046], [0.0043, -0.0044], [0.0044, -0.0036], [0.0038, -0.003], [0.0036, -0.0008], [0.0026, 0.001], [0.0011, 0.002], [0.0014, 0.0028], [0.0006, 0.0034]], few ? 14 : 30).translate(0, top, 0), gold, tail);
  mesh(skin(Array.from({ length: rows + 1 }, (_, i) => {
    const t = i / rows, r = lerp(0.0036, 0.0066, sm(0, 1, t) * 0.75 + t * 0.25);
    return Array.from({ length: n + 1 }, (_, j) => {
      const a = (j / n) * Math.PI * 2, f = r * (1 + (0.05 + 0.09 * t) * Math.cos(a * (few ? 12 : 24)) + 0.03 * Math.sin(a * 5 + 1));
      return [Math.cos(a) * f, top - 0.0042 - t * (LONG + 0.0011 * Math.sin(a * 7)), Math.sin(a) * f];
    });
  })), silk, tail, false);
  for (let i = 0; i < threads; i++) {
    const a = (i / threads) * Math.PI * 2 + 0.2, at = (t, r) => [Math.cos(a + t * 0.12) * r, top - 0.004 - t * LONG * 0.985, Math.sin(a + t * 0.12) * r];
    mesh(tube([at(0, 0.0038), at(0.5, 0.0058), at(1, 0.0073)], 0.00032, 8, false, 3), thread, tail, false);
  }
  pack([all, tail]);
  return { all, tail, gold, enamel, silk };
}

// ---------------------------------------------------------------- the star at the end of the bonnet
/** Three points in a ring, upright on a small foot. x: ahead, y: up from the paint, z: right. It is seen from behind, two metres and a half away. */
function star(cabin) {
  const g = new THREE.Group(), few = SMALL, R = 0.046, FOOT = 0.013, mid = FOOT + R, mat = like(cabin.mat.chrome, { roughness: 0.07 });
  // an arm is a ridge that falls off to both sides and runs out in the ring; between two of them it goes in almost to the middle
  const at = (r, a) => V(0, mid + Math.cos(a) * r, Math.sin(a) * r), p = [], turn = Math.PI / 3;
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
    const three = [V(s * 0.0068, mid, 0), at(k % 2 ? R * 0.2 : R, k * turn), at(k % 2 ? R : R * 0.2, (k + 1) * turn)];
    for (const q of s < 0 ? three : three.reverse()) p.push(q.x, q.y, q.z);
  }
  const arms = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  arms.computeVertexNormals(); // no corner is shared, so every face stays flat
  mesh(arms, mat, g, false);
  mesh(new THREE.TorusGeometry(R, 0.0031, few ? 6 : 12, few ? 32 : 72).rotateY(Math.PI / 2).translate(0, mid, 0), mat, g, false);
  mesh(lathe([[0.0001, -0.003], [0.0135, -0.003], [0.0135, 0.0012], [0.0125, 0.0024], [0.0075, 0.0042], [0.005, 0.0075], [0.0046, FOOT]], few ? 12 : 28), mat, g, false);
  pack([g]);
  g.position.set(2.06, deck(2.06, 0), 0);
  return { star: g, chrome: mat };
}

// ---------------------------------------------------------------- all of it
const FACE = -Math.PI / 2 - 0.42; // the shield looks at the driver
const hold = (v, most) => Math.max(-most, Math.min(most, v));

export class Extras {
  over = `Το ${NAME} τελείωσε. Πίσω στο γνωστό ταξί.`;
  constructor(cabin) {
    this.cabin = cabin;
    const M = cabin.mat;
    // what is there already gets another colour: leather on the dash, golden seams, and the bright line under the wood in gold
    this.dyed = [[M.dash, 0x43271a, 0.52], [M.thread, 0xd2a552, 0.6], [M.satin, 0xbfa06c, 0.3]].map(([m, color, roughness]) => [m, { color: new THREE.Color(color), roughness }, { color: m.color.clone(), roughness: m.roughness }]);
    this.at = { z: 0, a: 0, va: 0, b: 0, vb: 0, w: 0, vw: 0 };
  }
  /** Everything made and handed to the card, out of sight. */
  async ready({ renderer, cab }) {
    const { cabin } = this, img = new Image();
    img.src = PICTURE;
    await img.decode();
    const map = sheet(img);
    renderer.initTexture(map);
    const hung = beads(cabin), { all } = hung, seat = new THREE.Group(), box = packet(cabin, map);
    Object.assign(this, hung, star(cabin), { box, seat, day: mirrored(cabin, false), night: mirrored(cabin, true) });
    seat.add(box);
    seat.visible = all.visible = this.star.visible = false;
    this.chrome.envMap = cabin.mat.paint.envMap;
    this.old = [...cabin.charm.children];
    cabin.scene.add(seat, this.star);
    cabin.charm.add(all);
    await compiled({ renderer, cab }, cabin, [seat, all, this.star]);
    return this;
  }
  show(on) {
    this.cabin.make(on);
    for (const o of this.old) o.visible = !on;
    this.seat.visible = this.all.visible = this.star.visible = on;
    for (const [m, to, was] of this.dyed) m.color.copy((on ? to : was).color), (m.roughness = (on ? to : was).roughness), again(m);
  }
  update(dt, { lateral, accel, travel }) {
    const { at, box, seat, cabin } = this, d = Math.min(dt, 0.033), slip = Math.sign(lateral) * Math.max(0, Math.abs(lateral) - 2);
    const left = TOUCH || cabin.camera.aspect < 1, dog = !left && bought.has.has('dog');
    if (left !== this.left || dog !== this.dog) {
      // it lies in the tray to the right of the icon. A phone held upright does not see that far, and on its side the pedals are there: then it leans against the notice that nobody smokes here
      this.dog = dog;
      const [x, y, z, turn] = (this.left = left) ? [0.616, 0.901, -0.615, 0.02] : [0.72, 0.9, dog ? 0.355 : 0.3, -0.26]; // and makes room for the dog of trinkets.js
      seat.position.set(x, y, z);
      seat.rotation.y = turn - Math.PI / 2;
    }
    // it slides a little in a bend, and turns with it
    at.z += (hold(-slip * 0.005, left ? 0.007 : 0.014) - at.z) * Math.min(1, d * 5);
    box.position.x = at.z;
    box.rotation.y = at.z * 9;
    box.userData.mat.emissiveIntensity = 0.05 + 0.03 * U.night.value; // a little comes back from the driver's side
    // what the gold sees: more of it in the sun than between tall houses, and at night the lamps, which pass overhead as fast as the street does
    const n = U.night.value, dark = n > 0.5, light = cabin.scene.environmentIntensity;
    for (const m of [this.gold, this.enamel]) {
      m.envMap = dark ? this.night : this.day;
      m.envMapIntensity = dark ? n : light * (1 - 1.7 * n);
      m.envMapRotation.z = dark ? (travel * 0.045) % (Math.PI * 2) : 0;
    }
    // the star stands outside, in the same light as the paint around it, and at night under the same lamps
    this.chrome.envMap = dark ? this.night : cabin.mat.paint.envMap;
    this.chrome.envMapIntensity = dark ? n * 3 : 2.2;
    this.chrome.envMapRotation.z = dark ? this.gold.envMapRotation.z : 0;
    this.enamel.emissiveIntensity = this.silk.emissiveIntensity = 0.12 + light * (1 - n);
    // what hangs from the beads comes after them, and all of it turns on its silk
    const { a, b } = cabin.swing;
    at.va += ((a - at.a) * 170 - at.va * 5) * d, (at.a += at.va * d);
    at.vb += ((b - at.b) * 170 - at.vb * 5) * d, (at.b += at.vb * d);
    at.vw += (-at.w * 11 - at.vw * 0.9 + lateral * 0.5 - accel * 0.35) * d, (at.w = hold(at.w + at.vw * d, 0.6));
    this.all.rotation.y = FACE + at.w;
    // the tail hangs in a frame that has been turned towards the driver
    this.tail.rotation.set(-(at.a - a) * 0.95, 0, (at.b - b) * 0.95);
  }
}
