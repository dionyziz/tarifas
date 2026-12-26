// The taxi seen from the driver's seat. Car space: x forward, y up, z right; origin on the road under the car.
import * as THREE from 'three';
import { LOOK } from '#look';
import { SMALL } from '../level.js';
import { spent } from '../world/photo.js';
import { thrifty } from '../world/rings.js';
import { U } from '../world/materials.js';
import { buildBack } from './back.js';
import { buildBody } from './body.js';
import { WIPE } from './glass.js';
import { driver } from '../game/driver.js';
import { BOTH } from '../game/flow.js';
import { drink } from './cup.js';
import { Dirt } from './dirt.js';
import * as clay from './clay/index.js';
import { buildHands, clothe, Fingers } from './fingers.js';
import { FOREARM, WRIST } from './hands.js';
import { BARE, canvas, curve, felt, frame, hide, lerp, oval, pane, panel, puff, rbox, sheer, skin, sm, sown, stuff, sweep, textured, tube, V, weave } from './kit.js';
import { packing } from './pack.js';
import { paintMaterial } from './paint.js';
import { MERCEDES, SKODA, badge } from '../actors/makes.js';
import { Sleeve, Watch } from './sleeve.js';
import { Soap } from './soap.js';

const FLESH = { buildHands, clothe, Fingers, Sleeve, Watch };
export const EYE = new THREE.Vector3(-0.24, 1.2, -0.37);
export const WING = 0.18; // where the outside mirrors look: so far outwards from straight behind (radians), the middle of what mirrorMaterial cuts out for them
const DZ = -0.37; // the driver's centre line

// ---------------------------------------------------------------- shapes that dress.js needs as well
const ends = (z) => 0.1 * sm(0.56, 0.78, Math.abs(z)) ** 1.5;
const stackOut = (z) => sm(0.21, 0.12, Math.abs(z)) * 0.03;
export const well = (z) => sm(0.208, 0.186, Math.abs(z - DZ)); // where the instruments sit
const upper = new THREE.CatmullRomCurve3([[1.075, 0.9], [0.93, 0.906], [0.8, 0.913], [0.68, 0.915], [0.6, 0.911], [0.562, 0.899], [0.548, 0.882], [0.55, 0.868], [0.562, 0.861]].map((p) => V(...p, 0)), false, 'centripetal');
/** A place on the top of the dashboard: t from the glass (0) over its front edge (1), z across the car. */
export function onDash(t, z) {
  const { x, y } = upper.getPoint(t), k = sm(0.2, 0.8, t), dip = well(z) * sm(0.7, 0.6, x);
  // a shallow tray in front of the passenger and a crown across the car
  const tray = 0.012 * sm(0.2, 0.26, z) * sm(0.62, 0.56, z) * sm(0.88, 0.84, x) * sm(0.63, 0.67, x);
  return [x - z * z * 0.14 * (1 - k) - ends(z) * k - stackOut(z) * k + dip * 0.012, y - z * z * 0.035 - tray - dip * 0.082, z];
}
export const RIM = 0.183; // the steering wheel: from its middle to that of its rim ...
/** ... and how thick that is, where the hands hold it a little more. a: round the wheel, from its right side. */
const swell = (a) => Math.exp(-(((Math.abs(Math.atan2(Math.sin(a), Math.abs(Math.cos(a)))) - 0.62) / 0.2) ** 2)) * (Math.sin(a) > 0 ? 1 : 0.3);
/** Its surface. b: round the rim, out: metres above the leather. */
export function onRim(a, b, out = 0) {
  const grip = swell(a), q = RIM + Math.cos(b) * (0.0158 + grip * 0.0022 * (0.4 + Math.max(0, -Math.cos(b))) + out);
  return [Math.cos(a) * q, Math.sin(a) * q, Math.sin(b) * (0.0152 + grip * 0.001 + out)];
}

/** Fore-and-aft slots in black plastic, one per tile. */
const slats = () => {
  const { g, t } = canvas(64, 128);
  g.fillStyle = '#26272a';
  g.fillRect(0, 0, 64, 128);
  g.fillStyle = '#34363a';
  g.fillRect(15, 6, 4, 116);
  g.fillStyle = '#030303';
  g.beginPath();
  g.roundRect(18, 6, 40, 116, 14);
  g.fill();
  t.wrapS = THREE.RepeatWrapping;
  return t;
};

const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };
/** Slanted LED digits, unlit segments just visible. */
function digits(g, text, right, y, h, color) {
  const w = h * 0.54, t = h * 0.115, step = w * 1.36;
  let x = right;
  for (const ch of [...text].reverse()) {
    if (ch === '.') {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x - w * 0.18 - step * 0.1, y + h - t * 0.2, t * 0.72, 0, 7);
      g.fill();
      x -= step * 0.2;
      continue;
    }
    x -= step;
    g.save();
    g.translate(x + h * 0.1, y);
    g.transform(1, 0, -0.1, 1, 0, 0);
    const bar = (a, b, len, vert) => {
      g.beginPath();
      const q = t / 2;
      if (vert) g.moveTo(a, b), g.lineTo(a + q, b + q), g.lineTo(a + q, b + len - q), g.lineTo(a, b + len), g.lineTo(a - q, b + len - q), g.lineTo(a - q, b + q);
      else g.moveTo(a, b), g.lineTo(a + q, b - q), g.lineTo(a + len - q, b - q), g.lineTo(a + len, b), g.lineTo(a + len - q, b + q), g.lineTo(a + q, b + q);
      g.fill();
    };
    const e = t * 0.12;
    for (const s of 'abcdefg') {
      g.fillStyle = SEG[ch]?.includes(s) ? color : 'rgba(255,60,30,.05)';
      if (s === 'a') bar(e, 0, w - 2 * e, false);
      if (s === 'g') bar(e, h / 2, w - 2 * e, false);
      if (s === 'd') bar(e, h, w - 2 * e, false);
      if (s === 'f') bar(0, e, h / 2 - 2 * e, true);
      if (s === 'b') bar(w, e, h / 2 - 2 * e, true);
      if (s === 'e') bar(0, h / 2 + e, h / 2 - 2 * e, true);
      if (s === 'c') bar(w, h / 2 + e, h / 2 - 2 * e, true);
    }
    g.restore();
  }
}

export class Cabin {
  constructor(view) {
    this.view = view;
  }
  /** Everything in it, in steps. Nothing else of it may be used before. hand: from flesh.js, or nothing for the hands of before (HANDS in level.js). lit(): its lights are there, and refreshEnv may be called. */
  *build(hand, lit) {
    const { view } = this;
    const { buildHands, Sleeve, Watch } = (this.hold = hand ? FLESH : clay);
    const S = (this.scene = new THREE.Scene());
    this.camera = new THREE.PerspectiveCamera(view.camera.fov, 1, 0.03, 12);
    this.camera.rotation.order = 'YXZ';
    view.cabin = S;
    view.cabinCamera = this.camera;
    this.hideRear = []; // glass and mirrors: not drawn in the mirror's own picture

    const T = { hide: yield* hide(), weave: yield* weave(), felt: yield* felt() };
    const std = (o, tx) => textured(new THREE.MeshStandardMaterial(o), { tex: T.hide, joins: true, ...tx });
    const phys = (o, tx) => textured(new THREE.MeshPhysicalMaterial({ clearcoat: BARE, ...o }), { tex: T.felt, size: 0.03, amount: 0, ...tx });
    const smooth = (o) => std(o, { tex: T.felt, amount: 0, smudge: 0 }); // no grain: a small part that costs no call of its own
    const M = (this.mat = {
      dash: std({ color: 0x2b2a29, roughness: 0.7 }, { size: 0.045, amount: 0.34, dust: 0.03 }),
      lower: std({ color: 0x4b4842, roughness: 0.7 }, { size: 0.045, amount: 0.3 }),
      plastic: std({ color: 0x242527, roughness: 0.5 }, { tex: T.felt, size: 0.02, amount: 0.1 }),
      rubber: std({ color: 0x141414, roughness: 0.85 }, { tex: T.felt, size: 0.03, amount: 0.12 }),
      void: smooth({ color: 0x050505, roughness: 1 }),
      gloss: phys({ color: 0x08090a, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 }, { smudge: 0.18 }),
      satin: std({ color: 0x9a9da0, roughness: 0.34, metalness: 0.92 }, { tex: T.felt, size: 0.012, amount: 0.05, smudge: 0.1 }),
      chrome: phys({ color: 0xd4d7da, roughness: 0.12, metalness: 1 }, { smudge: 0.08 }),
      wood: phys({ color: 0x43301f, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }, { smudge: 0, figure: 1 }),
      leather: std({ color: 0x232222, roughness: 0.56 }, { size: 0.034, amount: 0.42, smudge: 0.4 }),
      pillar: std({ color: 0x9c988f, roughness: 0.95 }, { tex: T.felt, size: 0.03, amount: 0.3, joins: false }), // these two follow the light, see refreshEnv
      roof: std({ color: 0xaea89d, roughness: 1 }, { tex: T.felt, size: 0.03, amount: 0.34, joins: false }),
      carpet: std({ color: 0x201f1e, roughness: 1 }, { tex: T.felt, size: 0.06, amount: 0.9 }),
      cloth: std({ color: 0x5a564f, roughness: 0.96 }, { tex: T.weave, size: 0.075, amount: 0.5 }),
      seat: std({ color: 0x403f3e, roughness: 0.96 }, { tex: T.weave, size: 0.075, amount: 0.5 }),
      seatSide: std({ color: 0x262524, roughness: 0.62 }, { size: 0.04, amount: 0.4 }),
      thread: stuff({ color: 0x9b9488, roughness: 0.9 }),
      belt: std({ color: 0x1a1b1d, roughness: 0.7 }, { tex: T.weave, size: 0.028, amount: 0.4 }),
      sleeve: std({ color: 0x5e6670, roughness: 0.96 }, { tex: T.weave, size: 0.03, amount: 0.5 }),
      jeans: std({ color: 0x262e3b, roughness: 0.98 }, { tex: T.weave, size: 0.03, amount: 0.6 }),
      paint: paintMaterial(view, this.camera),
      cowl: std({ color: 0x1b1c1e, roughness: 0.72 }, { tex: T.felt, size: 0.03, amount: 0.2 }),
      grille: sheer({ map: slats(), roughness: 0.75 }),
      wiper: std({ color: 0x0c0c0d, roughness: 0.5 }, { tex: T.felt, size: 0.03, amount: 0.06 }),
      glassSeal: std({ color: 0x101011, roughness: 0.8 }, { tex: T.felt, size: 0.03, amount: 0.1 }),
    });
    const add = (geo, mat, x = 0, y = 0, z = 0, parent = S) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    /** Group whose local x points right and local z towards the driver, leaning back by tilt. */
    const facing = (x, y, z, tilt = 0, turn = 0, parent = S) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.set(0, -Math.PI / 2 - turn, 0, 'YXZ');
      g.rotateX(-tilt);
      parent.add(g);
      return g;
    };

    yield;
    // ---------------------------------------------------------------- light
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(SMALL ? 1024 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -1.8, right: 1.8, top: 1.8, bottom: -1.8, near: 0.5, far: 12 });
    this.sun.shadow.bias = -0.0016;
    this.sun.shadow.normalBias = 0.014;
    this.sun.shadow.radius = 2.5;
    thrifty(this.sun.shadow);
    this.sun.target.position.set(0.1, 0.95, 0);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a7f70, 0.2);
    this.lamp = { p: V(0.44, 0.98, DZ), c: new THREE.Color(0xffd9b8), d: 1.2, k: 0.05 }; // where the light of the dials comes from at night, its colour, how far it goes and how bright it is
    this.glow = null; // one that takes its place, see dress.js
    this.dashGlow = new THREE.PointLight(this.lamp.c, 0, this.lamp.d, 2);
    this.street = new THREE.PointLight(0xffdfc2, 0, 6, 1.6);
    this.street.position.set(0.6, 2.2, 0.9);
    S.add(this.sun, this.sun.target, this.hemi, this.dashGlow, this.street);
    this.buildEnv();
    lit?.();

    yield;
    // ---------------------------------------------------------------- dashboard
    const Z = Array.from({ length: 121 }, (_, i) => lerp(-0.765, 0.765, i / 120));
    add(skin(Array.from({ length: 34 }, (_, r) => Z.map((z) => onDash(r / 33, z)))), M.dash);
    // stitched seam along the pad, broken where the instruments sit
    for (const s of [-1, 1]) this.stitch(Z.filter((z) => (z - DZ) * s > 0 && well(z) < 0.01 && Math.abs(z) < 0.73).map((z) => [0.588 - ends(z) - stackOut(z), 0.9125 - z * z * 0.035, z]));
    const band = [[0.566, 0.862], [0.556, 0.858], [0.549, 0.846], [0.546, 0.826], [0.547, 0.808], [0.554, 0.799]];
    const strip = (z0, z1, n = 50) => skin(curve(band, 14).map(([x, y]) => Array.from({ length: n }, (_, i) => {
      const z = lerp(z0, z1, i / (n - 1));
      return [x - ends(z) - stackOut(z), y - z * z * 0.035, z];
    })));
    add(strip(-0.765, -0.565), M.wood);
    add(strip(-0.178, 0.765, 90), M.wood);
    // bright line under the wood
    add(tube(Z.filter((_, i) => i % 3 === 0).map((z) => [0.549 - ends(z) - stackOut(z), 0.7975 - z * z * 0.035, z]), 0.0022, 120, false, 6), M.satin);
    const low = curve([[0.556, 0.799], [0.545, 0.786], [0.54, 0.76], [0.545, 0.7], [0.57, 0.63], [0.62, 0.56], [0.7, 0.48], [0.78, 0.4]], 24);
    add(skin(low.map(([x, y]) => Z.map((z) => [x - ends(z) - stackOut(z) * sm(0.55, 0.7, y), y - z * z * 0.035 * sm(0.5, 0.75, y), z]))), M.lower);
    // glovebox: its cut line and latch
    const gx = (y) => curve(low, 60).reduce((a, q) => (Math.abs(q[1] - y) < Math.abs(a[1] - y) ? q : a))[0];
    const rr = (cz, cy, w, h, r) => {
      const s = frame(w, h, r, 0.0016), p = s.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const z = p.getX(i) + cz, y = p.getY(i) + cy;
        p.setXYZ(i, gx(y) - ends(z) - 0.0005 + p.getZ(i), y - z * z * 0.035, z);
      }
      return s;
    };
    add(rr(0.45, 0.69, 0.44, 0.165, 0.02), M.void);
    add(rbox(0.012, 0.018, 0.075, 0.005), M.plastic, gx(0.745) - 0.004, 0.738, 0.45);
    add(rr(DZ, 0.68, 0.34, 0.15, 0.03), M.void);

    // defroster vents along the foot of the glass, and the light sensor between them
    for (const k of [-1, 1]) {
      const g = skin([0.062, 0.078, 0.095].map((d) => Array.from({ length: 16 }, (_, i) => {
        const z = k * lerp(0.035, 0.625, i / 15), x = 1.03 - z * z * 0.19 - d;
        return [x, 0.908 - z * z * 0.035 + (d - 0.062) * 0.05, z];
      })));
      for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setX(i, g.attributes.uv.getX(i) * 46);
      add(g, M.grille).castShadow = false;
    }
    add(puff(0.011, 0.005, 0.011, 0.7, 1, 20, 10), M.gloss, 0.94, 0.9085, 0);
    const ab = canvas(256, 48);
    ab.g.font = '600 32px Arial';
    ab.g.textAlign = 'center';
    ab.g.fillStyle = '#fff';
    ab.g.fillText('ΑΕΡΟΣΑΚΟΣ', 128, 36);
    const abm = add(new THREE.PlaneGeometry(0.062, 0.0116), pane({ color: 0x77777a, map: ab.t, roughness: 0.6 }), 0.5655, 0.905, 0.62);
    abm.rotation.set(0, -Math.PI / 2 - 0.2, 0, 'YXZ');
    abm.rotateX(-0.95);
    abm.castShadow = false;

    yield;
    // ---------------------------------------------------------------- air vents
    const vent = (x, y, z, w, h, turn = 0) => {
      const g = facing(x, y, z, 0.05, turn);
      add(rbox(w + 0.012, h + 0.012, 0.03, 0.012, 4), M.plastic, 0, 0, -0.0125, g);
      add(panel(w - 0.002, h - 0.002, 0.009), M.void, 0, 0, 0.0031, g).castShadow = false;
      add(frame(w, h, 0.01, 0.0021), M.chrome, 0, 0, 0.0035, g);
      for (let i = 0; i < 4; i++) {
        const b = add(rbox(w - 0.006, 0.0024, 0.013, 0.0011), M.plastic, 0, (i - 1.5) * (h / 4.3), 0.0045, g);
        b.rotation.x = 0.42;
      }
      add(rbox(0.009, 0.011, 0.009, 0.002), M.satin, w * 0.12, (-0.5 * h) / 4.3, 0.011, g);
    };
    vent(0.502, 0.814, -0.655, 0.1, 0.044, -0.34);
    vent(0.502, 0.814, 0.655, 0.1, 0.044, 0.34);
    vent(0.512, 0.83, -0.066, 0.115, 0.046);
    vent(0.512, 0.83, 0.066, 0.115, 0.046);

    yield;
    // ---------------------------------------------------------------- instruments
    const arch = [[0.84, 0.13, 0.03], [0.76, 0.165, 0.052], [0.68, 0.188, 0.082], [0.6, 0.2, 0.102], [0.54, 0.206, 0.112], [0.512, 0.2075, 0.1145], [0.503, 0.205, 0.1125], [0.5, 0.2005, 0.108], [0.503, 0.1965, 0.104], [0.53, 0.191, 0.098], [0.6, 0.176, 0.082]];
    add(skin(curve(arch, 40).map(([x, w, h]) => Array.from({ length: 56 }, (_, i) => {
      const a = lerp(-0.06, Math.PI + 0.06, i / 55), c = Math.cos(a), s = Math.sin(a);
      return [x, 0.862 + h * Math.sign(s) * Math.abs(s) ** 0.62, DZ - w * Math.sign(c) * Math.abs(c) ** 0.72];
    }))), M.dash);
    this.stitch(Array.from({ length: 40 }, (_, i) => {
      const a = lerp(0.12, Math.PI - 0.12, i / 39), c = Math.cos(a), s = Math.sin(a);
      return [0.53, 0.8635 + 0.1135 * s ** 0.62, DZ - 0.2075 * Math.sign(c) * Math.abs(c) ** 0.72];
    }));
    const cl = facing(0.588, 0.884, DZ, 0.27);
    add(panel(0.37, 0.17, 0.05), M.void, 0, -0.008, -0.004, cl);
    this.dial = canvas(1536, 640);
    this.dialMat = stuff({ color: 0x3a3a3a, roughness: 0.55, map: this.dial.t, emissive: 0xffffff, emissiveMap: this.dial.t, emissiveIntensity: 0.6 });
    add(new THREE.PlaneGeometry(0.336, 0.14), this.dialMat, 0, 0, 0, cl).castShadow = false;
    // The small screen between the dials is a picture of its own. Its clock moves on every second, and the dials are 5 MB to send to the graphics card.
    this.info = canvas(172, 268);
    this.infoMat = this.dialMat.clone();
    this.infoMat.map = this.infoMat.emissiveMap = this.info.t;
    add(panel((172 / 1536) * 0.336, (268 / 640) * 0.14, (12 / 1536) * 0.336), this.infoMat, 0, (-10 / 640) * 0.14, 0.0004, cl).castShadow = false;
    const needleMat = sheer({ color: 0xd22a10, roughness: 0.4, emissive: 0xff3a12, emissiveIntensity: 0.5 });
    this.needleMat = needleMat;
    this.needles = [-0.0875, 0.0875].map((x) => {
      const bez = add(new THREE.TorusGeometry(0.0615, 0.0026, 10, 72), M.chrome, x, 0, 0.004, cl);
      bez.scale.z = 1.6;
      const funnel = new THREE.CylinderGeometry(0.0612, 0.056, 0.006, 64, 1, true).rotateX(Math.PI / 2);
      add(funnel, M.void, x, 0, 0.003, cl);
      const n = new THREE.Group();
      n.position.set(x, 0, 0.0045);
      cl.add(n);
      const blade = skin([[-0.012, 0.0017], [0.02, 0.0014], [0.051, 0.0006]].map(([l, w]) => [[l, -w, 0], [l, 0, 0.0009], [l, w, 0]]));
      add(blade, needleMat, 0, 0, 0, n);
      add(new THREE.CylinderGeometry(0.0082, 0.0095, 0.006, 32).rotateX(Math.PI / 2), M.gloss, 0, 0, 0.0005, n);
      return n;
    });
    // the arrows of the indicators, drawn on their own: the dials are not sent again twice a second
    const arrow = new THREE.Shape([[-0.0085, 0], [0, 0.007], [0, 0.003], [0.0075, 0.003], [0.0075, -0.003], [0, -0.003], [0, -0.007]].map((p) => new THREE.Vector2(...p)));
    const flashes = new THREE.Group(), green = stuff({ color: 0x04140a, roughness: 0.5, emissive: 0x18e858, emissiveIntensity: 1 });
    cl.add(flashes);
    this.hideRear.push(flashes);
    this.arrows = [-1, 1].map((s) => {
      const m = add(new THREE.ShapeGeometry(arrow), green, s * 0.03, 0.0455, 0.0008, flashes);
      if (s > 0) m.rotation.z = Math.PI;
      m.castShadow = m.visible = false;
      m.userData.loose = true;
      return m;
    });
    const lens = add(panel(0.36, 0.158, 0.045), pane({ color: 0x000000, opacity: 0.06, roughness: 0.04, specularIntensity: 1 }), 0, -0.004, 0.019, cl);
    lens.castShadow = lens.receiveShadow = false;
    lens.rotation.x = 0.16;

    yield;
    // ---------------------------------------------------------------- steering wheel
    const col = (this.column = facing(0.36, 0.855, DZ, 0.42));
    const wheel = (this.wheel = new THREE.Group());
    col.add(wheel);
    const ring = Array.from({ length: 145 }, (_, i) => Array.from({ length: 21 }, (_, k) => onRim((i / 144) * Math.PI * 2, (k / 20) * Math.PI * 2)));
    add(skin(ring), M.leather, 0, 0, 0, wheel);
    for (const a of [0.98, Math.PI - 0.98, -0.42, Math.PI + 0.42]) {
      const s = add(new THREE.TorusGeometry(0.0158, 0.0009, 6, 32), M.void, Math.cos(a) * RIM, Math.sin(a) * RIM, 0, wheel);
      s.rotation.set(Math.PI / 2, 0, 0);
      s.rotation.set(0, 0, 0);
      s.lookAt(0, 0, 0);
      s.quaternion.setFromUnitVectors(V(0, 0, 1), V(-Math.sin(a), Math.cos(a), 0));
    }
    // baseball stitching round the inside of the rim
    const q0 = new THREE.Quaternion(), stitches = [];
    for (let i = 0; i < 230; i++) for (const s of [0, 1]) {
      const a = (i / 230) * Math.PI * 2, r = RIM - 0.0163;
      q0.setFromEuler(new THREE.Euler(s ? 0.95 : -0.95, 0, a, 'ZYX')).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0));
      stitches.push(new THREE.Matrix4().compose(V(Math.cos(a) * r, Math.sin(a) * r, s ? 0.0016 : -0.0016), q0, V(1, 1, 1)));
    }
    wheel.add(new THREE.Mesh(sown(new THREE.CapsuleGeometry(0.00055, 0.0042, 1, 5), stitches), M.thread));
    // spokes: a broad pair at the sides and a split one below
    const spoke = (a, w0, w1, r0 = 0.055, r1 = RIM - 0.008) => skin(Array.from({ length: 22 }, (_, i) => {
      const t = i / 21, r = lerp(r0, r1, t), w = lerp(w0, w1, sm(0, 1, t)) + 0.012 * sm(0.75, 1, t), dip = Math.sin(t * Math.PI) * 0.007;
      return [...oval(w, 0.0075, 22, 0.6), oval(w, 0.0075, 22, 0.6)[0]].map(([u, v]) => {
        const c = Math.cos(a), s = Math.sin(a);
        return [c * r - s * u, s * r + c * u, v - 0.004 - dip];
      });
    }));
    for (const a of [-0.06, Math.PI + 0.06]) add(spoke(a, 0.034, 0.02), M.plastic, 0, 0, 0, wheel);
    for (const a of [-Math.PI / 2 - 0.3, -Math.PI / 2 + 0.3]) add(spoke(a, 0.013, 0.009), M.satin, 0, 0, -0.002, wheel);
    const pod = canvas(256, 256);
    pod.g.fillStyle = '#0a0b0c';
    pod.g.fillRect(0, 0, 256, 256);
    pod.g.strokeStyle = '#000';
    pod.g.lineWidth = 5;
    pod.g.beginPath();
    pod.g.moveTo(0, 128);
    pod.g.lineTo(256, 128);
    pod.g.stroke();
    pod.g.fillStyle = '#dfe3e6';
    pod.g.font = '700 74px Arial';
    pod.g.textAlign = 'center';
    pod.g.fillText('+', 128, 90);
    pod.g.fillText('–', 128, 214);
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s * 0.108, -0.006, 0.0005);
      g.rotation.set(0, s * -0.1, s * -0.06);
      wheel.add(g);
      add(rbox(0.044, 0.044, 0.008, 0.01, 4), M.satin, 0, 0, -0.0015, g);
      add(panel(0.038, 0.038, 0.008), stuff({ map: pod.t, emissive: 0xffffff, emissiveMap: pod.t, emissiveIntensity: 0.15, roughness: 0.3, clearcoat: 0.6 }), 0, 0, 0.0029, g);
    }
    add(puff(0.079, 0.06, 0.026, 0.55, 0.62, 64, 36), M.dash, 0, -0.004, -0.004, wheel);
    const crease = (a, b, z, r) => {
      const pts = oval(a, b, 60, 0.6).map(([x, y]) => [x, y - 0.004, z - (x * x) * 1.1]);
      return tube(pts, r, 120, true, 6);
    };
    add(crease(0.0655, 0.0475, 0.0165, 0.0008), M.void, 0, 0, 0, wheel);
    add(new THREE.TorusGeometry(0.0135, 0.0015, 10, 40), M.chrome, 0, 0.001, 0.0222, wheel);
    add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.002, 36).rotateX(Math.PI / 2), M.gloss, 0, 0.001, 0.0212, wheel);
    this.badge = add(new THREE.CircleGeometry(0.0125, 36), stuff({ map: this.paintBadge(SKODA), metalness: 0.6, roughness: 0.25 }), 0, 0.001, 0.0224, wheel);
    this.badge.castShadow = false;
    // column shroud, stalks, key
    add(puff(0.056, 0.05, 0.1, 0.5, 0.45), M.plastic, 0, -0.012, -0.12, col);
    for (const s of [-1, 1]) {
      const path = curve([[s * 0.045, 0.004, -0.068], [s * 0.085, 0.012, -0.066], [s * 0.125, 0.026, -0.056], [s * 0.16, 0.042, -0.046]], 24);
      add(sweep(path, (t) => oval(lerp(0.0055, 0.0085, sm(0.35, 0.9, t)), lerp(0.0055, 0.0068, t) * (t > 0.96 ? 0.6 : 1), 14, 0.8), [0, 0, 1]), M.plastic, 0, 0, 0, col);
      add(sweep(path.slice(17, 19), () => oval(0.0086, 0.0071, 14, 0.8), [0, 0, 1]), M.satin, 0, 0, 0, col);
    }
    const key = new THREE.Group();
    key.position.set(0.058, -0.03, -0.11);
    key.rotation.set(0.2, 1.1, 0.1);
    col.add(key);
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 32).rotateX(Math.PI / 2), M.chrome, 0, 0, 0, key);
    add(rbox(0.02, 0.034, 0.008, 0.004), M.rubber, 0, 0, 0.024, key);
    add(new THREE.TorusGeometry(0.011, 0.0008, 6, 30), M.chrome, 0, -0.026, 0.024, key);

    yield;
    // ---------------------------------------------------------------- hands, sleeves, watch
    const grip = (this.grip = new THREE.Group());
    col.add(grip);
    this.hands = (yield* buildHands(hand, T.hide)).map((g, i) => {
      const s = i ? 1 : -1, a = s > 0 ? 0.36 : Math.PI - 0.36;
      g.position.set(Math.cos(a) * RIM, Math.sin(a) * RIM, 0);
      g.rotation.z = s > 0 ? a : a - Math.PI;
      const w = new THREE.Object3D();
      w.position.set(s * (WRIST.x + FOREARM.x * 0.055), WRIST.y + FOREARM.y * 0.055, WRIST.z + FOREARM.z * 0.055);
      g.add(w);
      Object.assign(g.userData, { s, wrist: w, rest: g.rotation.z });
      grip.add(g);
      return g;
    });
    this.watch = new Watch(M, (geo, mat, to) => add(geo, mat, 0, 0, 0, to));
    this.hands[0].add(this.watch.group);
    this.sleeves = [-1, 1].map((s) => new Sleeve(s, DZ, SMALL));
    for (const { geometry, still = [] } of this.sleeves) {
      for (const g of still) add(g, M.sleeve);
      const m = add(geometry, M.sleeve);
      m.frustumCulled = false;
      m.userData.loose = true; // bent around the elbow every time the wheel moves
    }
    for (const s of [-1, 1]) {
      add(sweep(curve([[-0.34, 0.6, DZ + s * 0.09], [-0.05, 0.655, DZ + s * 0.12], [0.2, 0.63, DZ + s * 0.13], [0.27, 0.55, DZ + s * 0.13], [0.36, 0.32, DZ + s * 0.12]], 30), (t) => oval(lerp(0.085, 0.058, t), lerp(0.082, 0.056, t), 22)), M.jeans);
    }
    // the driver's belt, from the pillar over the shoulder
    add(sweep(curve([[-0.437, 1.127, -0.667], [-0.42, 1.112, -0.6], [-0.4, 1.098, -0.53], [-0.33, 0.99, -0.46], [-0.275, 0.82, -0.36], [-0.235, 0.66, -0.25], [-0.26, 0.56, -0.17]], 26), () => oval(0.0235, 0.0011, 10, 0.4), [0.55, 0.5, -0.65]), M.belt);
    add(sweep(curve([[-0.36, 0.58, DZ], [-0.4, 0.8, DZ], [-0.47, 1.0, DZ]], 14), (t) => oval(lerp(0.17, 0.19, t), 0.115, 24, 0.8), [1, 0, 0]), M.sleeve);

    yield;
    // ---------------------------------------------------------------- centre stack
    const stack = facing(0.509, 0.712, 0, 0.1);
    add(rbox(0.262, 0.182, 0.05, 0.016, 5), M.plastic, 0, 0, -0.026, stack);
    add(frame(0.248, 0.168, 0.012, 0.0015), M.satin, 0, 0, 0.0002, stack);
    const print = canvas(1024, 694);
    this.paintStack(print.g), spent(print.t);
    this.stackMat = stuff({ map: print.t, roughness: 0.24, clearcoat: 0.8, clearcoatRoughness: 0.12, emissive: 0xffffff, emissiveMap: print.t, emissiveIntensity: 0.05 });
    add(panel(0.246, 0.1667, 0.011), this.stackMat, 0, 0, 0.0004, stack);
    this.radio = canvas(640, 160);
    this.radioMat = stuff({ color: 0x050505, roughness: 0.12, clearcoat: 1, emissive: 0xffffff, emissiveMap: this.radio.t, emissiveIntensity: 0.95 });
    add(panel(0.148, 0.037, 0.004), this.radioMat, 0, 0.054, 0.0012, stack);
    const knob = (x, y, r, h) => {
      const g = new THREE.Group();
      g.position.set(x, y, 0);
      stack.add(g);
      const p = [];
      for (let i = 0; i <= 64; i++) p.push(i);
      add(skin([[r * 1.02, 0], [r, h * 0.2], [r * 0.95, h * 0.8], [r * 0.88, h], [0.0001, h]].map(([q, z]) => p.map((i) => {
        const a = (i / 64) * Math.PI * 2, k = q > r * 0.9 ? 1 + 0.018 * Math.cos(a * 32) : 1;
        return [Math.cos(a) * q * k, Math.sin(a) * q * k, z];
      }))), M.plastic, 0, 0, 0, g);
      add(new THREE.TorusGeometry(r * 0.93, r * 0.055, 8, 48), M.chrome, 0, 0, h * 0.9, g);
      add(rbox(r * 0.1, r * 0.55, 0.0008, 0.0003), M.thread, 0, r * 0.5, h + 0.0003, g);
      g.rotation.z = Math.sin(x * 90 + y * 40) * 0.9;
      return g;
    };
    this.volume = knob(-0.099, 0.054, 0.0115, 0.013);
    this.tuner = knob(0.099, 0.054, 0.0115, 0.013);
    for (let i = 0; i < 6; i++) add(rbox(0.0205, 0.0125, 0.006, 0.0022), M.plastic, -0.0615 + i * 0.0246, 0.0195, 0.0008, stack);
    for (const x of [-0.078, 0, 0.078]) knob(x, -0.041, 0.0195, 0.017);
    const hz = add(rbox(0.019, 0.015, 0.006, 0.003), stuff({ color: 0x8c0f0a, roughness: 0.35, clearcoat: 0.6 }), 0.0985, 0.0195, 0.0008, stack);
    void hz;

    yield;
    // ---------------------------------------------------------------- tunnel, gear lever, coffee
    add(skin(curve([[0.56, 0.6], [0.5, 0.555], [0.38, 0.525], [0.2, 0.515], [0, 0.53], [-0.12, 0.6], [-0.2, 0.625], [-0.5, 0.625], [-0.62, 0.6], [-0.64, 0.4]], 40).map(([x, y]) =>
      [[-0.125, y - 0.3], [-0.12, y - 0.03], [-0.108, y - 0.006], [-0.09, y], [-0.05, y - 0.001], [0, y - 0.001], [0.05, y - 0.001], [0.09, y], [0.108, y - 0.006], [0.12, y - 0.03], [0.125, y - 0.3]].map(([z, h]) => [x, h, z]))), M.lower);
    add(rbox(0.32, 0.05, 0.15, 0.02, 4), M.leather, -0.35, 0.64, 0);
    const gear = new THREE.Group();
    gear.position.set(0.24, 0.515, 0);
    gear.rotation.z = 0.12;
    S.add(gear);
    add(skin(Array.from({ length: 20 }, (_, i) => {
      const t = i / 19, r = lerp(0.052, 0.012, t ** 0.7) + Math.sin(t * 26) * 0.0022 * (1 - t);
      return Array.from({ length: 33 }, (_, k) => [Math.cos((k / 32) * 6.2832) * r * 1.15, t * 0.1, Math.sin((k / 32) * 6.2832) * r]);
    })), M.leather, 0, 0, 0, gear);
    add(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 14), M.chrome, 0, 0.12, 0, gear);
    add(puff(0.022, 0.029, 0.021, 0.8, 0.9), M.leather, 0, 0.17, 0, gear);
    add(new THREE.CylinderGeometry(0.0125, 0.0135, 0.004, 28), M.chrome, 0, 0.197, 0, gear);
    const cup = (this.cup = new THREE.Group());
    cup.position.set(0.4, 0.522, 0.045);
    S.add(cup);
    const freddo = canvas(8, 256);
    const gr = freddo.g.createLinearGradient(0, 0, 0, 256);
    [[0, '#efe3cf'], [0.26, '#e3cda9'], [0.36, '#9c6b41'], [0.55, '#4a2814'], [1, '#2a140a']].forEach(([o, c0]) => gr.addColorStop(o, c0));
    freddo.g.fillStyle = gr;
    freddo.g.fillRect(0, 0, 8, 256);
    cup.liquid = drink(freddo.t);
    cup.liquid.position.y = 0.006;
    cup.liquid.castShadow = cup.liquid.receiveShadow = cup.liquid.userData.loose = true;
    cup.add(cup.liquid);
    // one looks through both of its walls: nothing is written into the depth, and pack() gives the inside
    const plastic = (opacity) => Object.assign(pane({ color: 0xffffff, opacity, roughness: 0.08, clearcoat: 1, depthWrite: false }), { userData: { sheer: true } }), clear = plastic(0.2);
    add(new THREE.CylinderGeometry(0.0378, 0.0273, 0.111, 40, 1, true), plastic(0.04), 0, 0.0605, 0, cup).castShadow = false;
    add(new THREE.SphereGeometry(0.0385, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.72, 1), clear, 0, 0.116, 0, cup).castShadow = false;
    add(new THREE.TorusGeometry(0.0392, 0.0018, 8, 40).rotateX(Math.PI / 2), clear, 0, 0.116, 0, cup).castShadow = false;
    add(new THREE.CylinderGeometry(0.003, 0.003, 0.17, 12), M.rubber, 0.004, 0.125, 0.006, cup).rotation.z = -0.1;

    yield;
    // ---------------------------------------------------------------- taxi fittings
    this.meter = canvas(1024, 352);
    const box = facing(0.66, 0.952, -0.055, 0.12, 0.34);
    add(rbox(0.176, 0.066, 0.046, 0.009, 4), M.plastic, 0, 0, 0, box);
    add(rbox(0.05, 0.03, 0.03, 0.006), M.plastic, 0, -0.042, -0.004, box);
    this.meterMat = stuff({ color: 0x060404, roughness: 0.1, clearcoat: 1, emissive: 0xffffff, emissiveMap: this.meter.t, emissiveIntensity: 1.35 });
    add(panel(0.134, 0.046, 0.004), this.meterMat, -0.0145, 0.003, 0.0232, box).castShadow = false;
    [0x1f8a45, 0xa31d14, 0xc9ccd0, 0xc9ccd0].forEach((c0, i) => add(rbox(0.018, 0.0085, 0.005, 0.0025), smooth({ color: c0, roughness: 0.45 }), 0.0705, 0.019 - i * 0.0115, 0.0235, box));
    this.drawMeter(0, 1, false);
    this.drawRadio(null);

    // a small gilded icon, as in every other Athens cab
    const icon = canvas(256, 330);
    this.paintIcon(icon.g), spent(icon.t);
    const ic = facing(0.72, 0.946, 0.155, 0.2, 0.42);
    add(rbox(0.052, 0.066, 0.007, 0.002), M.wood, 0, 0, 0, ic);
    add(panel(0.044, 0.0567, 0.001), stuff({ map: icon.t, roughness: 0.32, metalness: 0.35 }), 0, 0, 0.0038, ic);
    add(frame(0.0455, 0.058, 0.001, 0.0011), smooth({ color: 0xc9983c, metalness: 1, roughness: 0.3 }), 0, 0, 0.004, ic);
    // licence card
    const card = (this.card = canvas(512, 330));
    this.paintCard(card.g), spent(card.t);
    const cd = facing(0.553, 0.873, 0.36, 0.5, 0.12);
    add(panel(0.074, 0.0477, 0.003), sheer({ map: card.t, roughness: 0.4, clearcoat: 0.9 }), 0, 0.02, 0.012, cd);

    // a notice for the passengers, faded by many summers, right where the driver holds his cigarette
    const ban = canvas(768, 256);
    this.paintBan(ban.g), spent(ban.t);
    const bn = facing(0.655, 0.937, -0.612, 0.3, -0.1);
    add(rbox(0.128, 0.0445, 0.0026, 0.0012), M.plastic, 0, 0, -0.0017, bn);
    add(panel(0.125, 0.0417, 0.004), stuff({ map: ban.t, roughness: 0.55 }), 0, 0, 0, bn).castShadow = false;

    yield;
    // ---------------------------------------------------------------- glass, pillars, doors, roof, bonnet
    this.glass = {
      tWorld: { value: null }, time: U.time, rain: U.rain, wet: U.wet, night: U.night, wiper: { value: new THREE.Vector4(0, 1, 0, 0) },
      sunView: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, dashLit: { value: new THREE.Color() }, speed: { value: 0 }, tNoise: U.noise,
      tDirt: { value: null }, dirt: { value: 0 }, dirtLit: { value: new THREE.Color() },
    };
    yield* buildBody(this, { add, facing });
    this.soap = new Soap(this, view);
    this.dirt = new Dirt(this.glass);

    yield;
    // ---------------------------------------------------------------- seats
    this.seat(add, M, -0.13, 0.37, 0.5);
    this.seat(add, M, -0.13, DZ, 0.5);
    this.seat(add, M, -1.02, 0, 1.24);
    this.nod = buildBack(this, add, M);

    yield;
    // ---------------------------------------------------------------- mirror, beads and glass eye
    const mir = (this.mirror = facing(0.325, 1.338, -0.045, -0.1, 0.3));
    this.hideRear.push(mir);
    const mshape = puff(0.131, 0.0385, 0.019, 0.5, 0.42, 72, 28);
    {
      // slightly deeper in the middle, like the real thing
      const p = mshape.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1.05 - 0.16 * (p.getX(i) / 0.131) ** 2));
    }
    add(mshape, M.plastic, 0, 0, -0.0062, mir);
    const mgl = panel(0.244, 0.062, 0.017);
    {
      const p = mgl.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1.05 - 0.16 * (p.getX(i) / 0.131) ** 2));
    }
    add(mgl, this.mirrorMaterial(0), 0, 0, 0.0138, mir).castShadow = false;
    add(new THREE.SphereGeometry(0.0125, 20, 14), M.plastic, 0, 0.008, -0.03, mir);
    add(tube([[0.352, 1.352, -0.045], [0.375, 1.372, -0.045], [0.395, 1.378, -0.044]], 0.0065, 12), M.plastic);
    add(rbox(0.05, 0.03, 0.055, 0.01), M.plastic, 0.41, 1.362, -0.044).rotation.z = -0.55;
    this.charm = new THREE.Group();
    this.charm.position.set(0.338, 1.302, -0.045);
    S.add(this.charm);
    this.hideRear.push(this.charm);
    add(new THREE.CylinderGeometry(0.0008, 0.0008, 0.05, 5), M.thread, 0, -0.025, 0, this.charm);
    const amber = stuff({ color: 0xb5560c, roughness: 0.1, clearcoat: 1, emissive: 0x6a2600, emissiveIntensity: 0.25 });
    for (let i = 0; i < 17; i++) {
      const a = (i / 17) * Math.PI * 2;
      add(new THREE.SphereGeometry(0.0046, 16, 12), amber, Math.sin(a) * 0.006, -0.083 + Math.cos(a) * 0.034, Math.sin(a) * 0.0145, this.charm);
    }
    const eye = new THREE.Group();
    eye.position.y = -0.142;
    eye.rotation.y = -Math.PI / 2 - 0.3;
    this.charm.add(eye);
    add(puff(0.0165, 0.0165, 0.0042, 0.9, 1), stuff({ color: 0x0c2a9c, roughness: 0.05, clearcoat: 1 }), 0, 0, 0, eye);
    [[0.0108, 0xf4f6f8, 0.0032], [0.0074, 0x58aee6, 0.0038], [0.0038, 0x05060a, 0.0043]].forEach(([r, c0, z]) =>
      add(puff(r, r, 0.0012, 0.9, 1, 32, 12), stuff({ color: c0, roughness: 0.06, clearcoat: 1 }), 0, 0, z, eye));
    this.swing = { a: 0, va: 0, b: 0, vb: 0 };

    this.sew(M);
    yield* packing([S, col, wheel, grip, cup, ...this.hands, ...this.needles, mir, this.charm, ...this.hideRear.filter((o) => o.isGroup && o !== mir && o !== this.charm)]);
    S.traverse((m) => (m.material === M.chrome || m.material === M.thread) && (m.castShadow = false)); // too thin for a shadow anyone sees
    // half of the dashboard's corners were worked out for the mirror, which looks the other way
    const room = new THREE.Box3();
    for (const m of S.children) if (m.isMesh && !this.hideRear.includes(m) && room.setFromObject(m).min.x > -0.04) this.hideRear.push(m);
    this.dress(driver.woman);
    this.wipePhase = 0;
    this.lightLevel = 1;
    this.tmp = { v: V(), q: new THREE.Quaternion(), c: new THREE.Color() };
  }

  /** Whose hands are on the wheel. */
  dress(woman) {
    void this.hold.clothe(this.hands, woman);
  }

  /** A line of short thread stitches lying on a surface; sewn all together at the end. */
  stitch(pts, step = 0.0085) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'centripetal'), n = Math.floor(c.getLength() / step), up = V(0, 1, 0), q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) (this.thread ??= []).push(new THREE.Matrix4().compose(c.getPointAt((i + 0.5) / n), q.setFromUnitVectors(up, c.getTangentAt((i + 0.5) / n)), V(1, 1, 1)));
  }
  sew(M) {
    const m = new THREE.Mesh(sown(new THREE.CapsuleGeometry(0.0007, 0.00425, 1, 5), this.thread), M.thread);
    m.receiveShadow = true;
    this.scene.add(m);
  }

  /** Bolstered seat: cushion and back with piped seams. */
  seat(add, M, x, z, w) {
    const H = w / 2, bench = w > 1;
    const slab = (len, thick, bol, place) => {
      const rows = Array.from({ length: 30 }, (_, i) => {
        const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / 29), e = Math.min(t, 1 - t), k = Math.min(1, Math.sqrt(1 - (1 - Math.min(1, e / 0.12)) ** 2) + 0.02);
        return Array.from({ length: 57 }, (_, j) => {
          const a = (j / 56) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
          const u = Math.sign(c) * Math.abs(c) ** 0.42, v = Math.sign(s) * Math.abs(s) ** 0.62;
          const front = v > 0 ? 1 : 0;
          const roll = bol * sm(0.52, 0.8, Math.abs(u)) * sm(1.02, 0.86, Math.abs(u)) * front;
          const flute = bench ? 0 : front * 0.0035 * Math.cos(t * Math.PI * 14) * sm(0.55, 0.48, Math.abs(u));
          return place(u * H * (0.95 + 0.05 * k), t * len, (v * thick * 0.5 + roll + flute) * k);
        });
      });
      const g = skin(rows);
      add(g, M.seat);
      for (const s of [-1, 1]) add(tube(Array.from({ length: 14 }, (_, i) => place(s * H * 0.53, len * (0.07 + (0.86 * i) / 13), thick * 0.5 + 0.002)), 0.0026, 40), M.seatSide);
    };
    slab(0.52, 0.15, 0.028, (u, l, d) => [x + 0.27 - l, 0.475 + d + l * -0.09, z + u]);
    slab(0.64, 0.13, 0.04, (u, l, d) => [x - 0.24 - l * 0.3 + d * 0.95, 0.5 + l * 0.95 + d * 0.3, z + u * (1 - 0.12 * (bench ? 0 : l / 0.64))]);
  }

  mirrorMaterial(side) {
    // Reversed left-right like a real mirror; the wing mirrors show the road from straight behind to 20 degrees out on their side.
    const [x, w, y, h] = side === 0 ? [0, 1, 0, 1] : [side < 0 ? 0.5 : 0.12, 0.38, 0.2, 0.75];
    return new THREE.ShaderMaterial({
      uniforms: { t: { value: this.view.rear.texture }, c: { value: this.view.rearCab.texture } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D t, c; varying vec2 u; void main(){
        vec2 e = min(u, 1. - u); float b = smoothstep(0., .03, min(e.x * 3., e.y));
        vec2 q = vec2(${(x + w).toFixed(3)} - u.x * ${w.toFixed(3)}, ${y.toFixed(3)} + u.y * ${h.toFixed(3)});
        vec3 col = texture2D(t, q).rgb; ${side ? '' : 'vec4 k = texture2D(c, q); col = mix(col, k.rgb, k.a);'}
        gl_FragColor = vec4(col * vec3(.84, .87, .88) * mix(.8, 1., b), 1.); }`,
    });
  }

  // ---------------------------------------------------------------- daylight through the windows
  /** What the cabin's surfaces see around them: bright windows, dark floor, pale roof. */
  buildEnv() {
    this.envU = { sky: { value: new THREE.Color() }, low: { value: new THREE.Color() }, ground: { value: new THREE.Color() }, k: { value: 1 } };
    this.envScene = new THREE.Scene();
    const m = new THREE.Mesh(new THREE.SphereGeometry(5, 64, 40), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: this.envU,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `
        uniform vec3 sky, low, ground; uniform float k; varying vec3 d;
        float band(float x, float a, float b, float s){ return smoothstep(a - s, a + s, x) * smoothstep(b + s, b - s, x); }
        void main(){
          vec3 n = normalize(d);
          float el = degrees(asin(n.y)), az = degrees(atan(n.z, n.x)), a = abs(az);
          float w = band(a, -90., 41., 2.) * band(el, -7., 34., 1.5) * smoothstep(2., 4., abs(a - 47.));
          w = max(w, band(a, 53., 103., 1.5) * band(el, -9., 31., 1.5));
          w = max(w, band(a, 111., 142., 1.5) * band(el, -6., 27., 1.5));
          w = max(w, band(a, 157., 200., 1.5) * band(el, 0., 19., 1.5));
          vec3 out_ = mix(ground, low, smoothstep(-6., 2., el));
          out_ = mix(out_, sky, smoothstep(9., 24., el));
          // walls of the cabin, lit softly by the windows
          vec3 fill = (low * .6 + sky * .4);
          vec3 in_ = fill * (n.y > 0. ? mix(.12, .2, smoothstep(.45, .9, n.y)) : mix(.05, .022, smoothstep(0., .6, -n.y)));
          gl_FragColor = vec4(mix(in_, out_, w) * k, 1.);
        }`,
    }));
    this.envScene.add(m);
    this.pmrem = new THREE.PMREMGenerator(this.view.renderer);
  }
  refreshEnv(sky) {
    const u = this.envU, fog = this.view.scene.fog.color, z = sky.uniforms.zenith.value, c = sky.cover;
    u.sky.value.copy(z).lerp(fog, 0.6 + 0.4 * c);
    const grey = u.sky.value.r * 0.3 + u.sky.value.g * 0.55 + u.sky.value.b * 0.15;
    u.sky.value.lerp(new THREE.Color(grey, grey, grey), 0.5).multiplyScalar(1.1); // facades across the street warm it
    u.low.value.copy(fog).lerp(new THREE.Color(0.72, 0.62, 0.5).multiplyScalar(0.25 + sky.day * 0.75), 0.5 * sky.day);
    u.ground.value.setRGB(0.3, 0.29, 0.27).multiplyScalar(0.05 + 0.75 * sky.day * (1 - 0.45 * c));
    // the glow of the city after dark
    const n = U.night.value;
    for (const [k, r, g, b] of [['low', 0.075, 0.05, 0.03], ['ground', 0.05, 0.032, 0.018], ['sky', 0.012, 0.012, 0.016]]) u[k].value.add(new THREE.Color(r * n, g * n, b * n));
    const old = this.env;
    this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 20, { size: 128 });
    this.scene.environment = this.env.texture;
    old?.dispose();
    this.mat.roof.envMap = this.mat.pillar.envMap = this.env.texture;
    this.mat.paint.envMap = this.view.scene.environment;
    this.mat.paint.envMapIntensity = 0.7;
  }

  // ---------------------------------------------------------------- printed and lit surfaces
  paintStack(g) {
    g.fillStyle = '#0b0c0d';
    g.fillRect(0, 0, 1024, 694);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const X = (x) => 512 + (x / 0.246) * 1024, Y = (y) => 347 - (y / 0.1667) * 694;
    g.fillStyle = '#d6dade';
    g.font = '600 22px Arial';
    for (let i = 0; i < 6; i++) g.fillText(String(i + 1), X(-0.0615 + i * 0.0246), Y(0.0085));
    g.font = '600 20px Arial';
    g.fillText('ΕΝΤΑΣΗ', X(-0.099), Y(0.036));
    g.fillText('ΣΤΑΘΜΟΣ', X(0.099), Y(0.036));
    g.strokeStyle = '#25282b';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(30, Y(-0.004));
    g.lineTo(994, Y(-0.004));
    g.stroke();
    const arc = (cx, a, b, col, w = 9) => {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      g.arc(X(cx), Y(-0.041), 104, a, b);
      g.stroke();
    };
    for (let i = 0; i < 14; i++) arc(-0.078, 2.5 + i * 0.29, 2.5 + i * 0.29 + 0.27, `hsl(${i < 7 ? 208 : 6} ${30 + Math.abs(i - 6.5) * 9}% ${52}%)`);
    g.fillStyle = '#d6dade';
    for (let i = 0; i <= 4; i++) {
      const a = 2.5 + i * 0.98;
      g.font = '600 25px Arial';
      g.fillText(String(i), X(0) + Math.cos(a) * 108, Y(-0.041) + Math.sin(a) * 108);
    }
    ['↑', '↗', '→', '↘', '↓'].forEach((q, i) => {
      const a = 2.5 + i * 0.98;
      g.font = '700 30px Arial';
      g.fillText(q, X(0.078) + Math.cos(a) * 108, Y(-0.041) + Math.sin(a) * 108);
    });
    g.font = '700 21px Arial';
    g.fillText('ΨΥΞΗ', X(-0.039), Y(-0.074));
    g.fillText('ΠΙΣΩ', X(0.039), Y(-0.074));
  }

  paintIcon(g) {
    const gold = g.createRadialGradient(128, 120, 10, 128, 150, 230);
    gold.addColorStop(0, '#f3d27a');
    gold.addColorStop(0.6, '#c9973a');
    gold.addColorStop(1, '#8a5f1f');
    g.fillStyle = gold;
    g.fillRect(0, 0, 256, 330);
    g.fillStyle = '#6d1a1f'; // robe
    g.beginPath();
    g.moveTo(28, 330);
    g.quadraticCurveTo(40, 190, 92, 150);
    g.quadraticCurveTo(100, 70, 136, 66);
    g.quadraticCurveTo(176, 72, 178, 150);
    g.quadraticCurveTo(222, 200, 230, 330);
    g.fill();
    g.fillStyle = '#27406e';
    g.fillRect(112, 178, 46, 152);
    g.fillStyle = '#b98455';
    g.beginPath();
    g.ellipse(137, 122, 25, 34, 0, 0, 7);
    g.fill();
    g.beginPath();
    g.ellipse(88, 222, 17, 21, 0, 0, 7);
    g.fill();
    g.fillStyle = '#d9a441';
    g.fillRect(66, 242, 46, 60);
    g.fillStyle = '#3a2413';
    for (const [x, y] of [[127, 118], [148, 118]]) g.fillRect(x - 5, y, 10, 3.5);
    g.fillRect(136, 122, 3, 14);
    g.fillRect(130, 143, 14, 2.5);
    g.strokeStyle = '#7d5210';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(137, 118, 62, 0, 7);
    g.stroke();
    g.beginPath();
    g.arc(88, 220, 32, 0, 7);
    g.stroke();
  }

  paintBadge(make) {
    const { g, t } = canvas(128, 128);
    g.fillStyle = '#08090a', g.fillRect(0, 0, 128, 128);
    badge(g, make, 64, 64, 54);
    return spent(t);
  }
  /** Which car this is: the finer cab is of another make. */
  make(fine) {
    const { material: m } = this.badge, old = m.map;
    m.map = this.paintBadge(fine ? MERCEDES : SKODA);
    old.dispose();
  }
  /** The number that the others see on the roof: «Ποιο ταξί είμαι;» is what drivers asked each other. On the meter while nobody is in the back, and on the card. */
  carry(licence) {
    if (!this.card || licence === this.licence) return;
    this.licence = licence;
    const { c, g, t } = this.card;
    (c.width = 512), (c.height = 330); // it was let go of when the graphics card had it
    this.paintCard(g, licence), (spent(t).needsUpdate = true);
    if (!this.metered) this.drawMeter();
  }
  paintCard(g, licence = '') {
    g.fillStyle = '#f3efe2';
    g.fillRect(0, 0, 512, 330);
    g.fillStyle = '#1b4a97';
    g.fillRect(0, 0, 512, 76);
    g.fillStyle = '#fff';
    g.font = '700 62px Arial';
    g.fillText(`ΤΑΞΙ ${licence}`, 24, 60);
    g.fillStyle = '#b9b2a2';
    g.fillRect(24, 88, 120, 150);
    g.fillStyle = '#6d5a49';
    g.beginPath();
    g.arc(84, 145, 34, 0, 7);
    g.fill();
    g.fillRect(40, 186, 88, 52);
    g.fillStyle = '#26241f';
    g.font = '600 25px Arial';
    ['ΣΗΜΑΙΑ  1,80 €', 'ΤΑΡΙΦΑ 1  0,90 €/χλμ', 'ΤΑΡΙΦΑ 2  1,25 €/χλμ', 'ΕΛΑΧΙΣΤΟ  4,00 €'].forEach((t, i) => g.fillText(t, 168, 116 + i * 40));
    g.fillStyle = '#8b8472';
    g.font = '500 20px Arial';
    g.fillText(LOOK.town, 24, 292);
  }

  paintBan(g) {
    g.fillStyle = '#d9d3bf';
    g.fillRect(0, 0, 768, 256);
    g.lineCap = 'round';
    g.strokeStyle = '#4b4a46'; // the cigarette and its smoke
    g.fillStyle = '#4b4a46';
    g.fillRect(66, 138, 92, 17);
    g.fillRect(163, 138, 14, 17);
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(170, 122), g.bezierCurveTo(168, 98, 142, 108, 146, 78);
    g.stroke();
    g.strokeStyle = '#b4574a';
    g.lineWidth = 21;
    g.beginPath();
    g.arc(124, 128, 92, 0, 7);
    g.moveTo(61, 65), g.lineTo(187, 191);
    g.stroke();
    g.fillStyle = '#5a5650';
    g.textAlign = 'center';
    g.font = '700 63px Arial';
    g.fillText('ΑΠΑΓΟΡΕΥΕΤΑΙ', 492, 112, 490);
    g.fillText('ΤΟ ΚΑΠΝΙΣΜΑ', 492, 190, 490);
    // sun, a thumb, and somebody who tried to peel it off
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(233,226,205,${0.05 + 0.12 * Math.abs(Math.sin(i * 7.3))})`;
      g.fillRect(768 * Math.abs(Math.sin(i * 12.9)), 256 * Math.abs(Math.sin(i * 4.1)), 3 + 40 * Math.abs(Math.sin(i * 2.7)), 1.5);
    }
    g.fillStyle = '#26272a';
    g.beginPath();
    g.moveTo(768, 256), g.lineTo(716, 256), g.lineTo(738, 236), g.lineTo(742, 222), g.lineTo(768, 206);
    g.fill();
  }

  drawMeter(fare, tariff, on) {
    const { g, t } = this.meter, { licence } = this;
    this.metered = !!on;
    g.fillStyle = '#070303';
    g.fillRect(0, 0, 1024, 352);
    if (on) {
      digits(g, fare.toFixed(2), 930, 96, 196, '#ff4320');
      g.fillStyle = '#ff6a45';
      g.font = '700 38px Arial';
      g.fillText('€', 945, 130);
      g.fillText('ΤΑΡΙΦΑ', 40, 62);
      digits(g, String(tariff), 100, 100, 82, '#ff4320');
    } else {
      g.fillStyle = '#3fe07a';
      g.font = '700 138px Arial';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('ΕΛΕΥΘΕΡΟ', 512, licence ? 122 : 184);
      if (licence) (g.font = '700 108px Arial'), g.fillText(`ΤΑΞΙ ${licence}`, 512, 268);
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
    }
    t.needsUpdate = true;
  }

  /** st: { name, fm }, for the cassette { name, by }, or null; state 'tuning' while the stream is on its way, 'ad' during an advert. volume: from 0 to 10, on the display and on its knob. */
  drawRadio(st, state, volume = 7) {
    this.volume.rotation.z = 2.4 - volume * 0.48;
    const { g, t } = this.radio;
    g.fillStyle = st ? '#061019' : '#030506';
    g.fillRect(0, 0, 640, 160);
    g.fillStyle = st ? '#8fd8ff' : '#24343e';
    g.textAlign = 'left';
    g.font = '600 58px Arial';
    g.fillText(!st ? 'ΚΛΕΙΣΤΟ' : state === 'ad' ? 'ΔΙΑΦΗΜΙΣΗ' : st.name, 28, 72);
    if (st) {
      g.font = '600 38px Arial';
      g.fillText(st.by || `FM ${st.fm}`, 28, 130);
      g.textAlign = 'right';
      g.font = '600 26px Arial';
      if (state === 'tuning') g.fillText('ΣΥΝΤΟΝΙΣΜΟΣ…', 612, 128);
      else for (let i = 0; i < 10; i++) {
        const h = 10 + i * 4.6;
        g.fillStyle = i < volume ? '#8fd8ff' : '#1c3442';
        g.fillRect(452 + i * 16, 130 - h, 10, h);
      }
      g.textAlign = 'left';
    }
    t.needsUpdate = true;
  }

  /** The needles move every frame; the printed face is redrawn only when its text changes. */
  drawDials(speed, rpm, fuel, flags) {
    const a0 = Math.PI * 0.75, span = Math.PI * 1.5;
    this.needles[0].rotation.z = -(a0 + span * Math.min(rpm / 7, 1));
    this.needles[1].rotation.z = -(a0 + span * Math.min(speed / 200, 1));
    if (flags.gear + flags.clock !== this.infoKey) (this.infoKey = flags.gear + flags.clock), this.drawInfo(flags), this.watch.set(flags.clock);
    const key = '' + flags.lights + flags.brake;
    if (key === this.dialKey) return;
    this.dialKey = key;
    const { g, t } = this.dial, W = 1536, H = 640, px = W / 0.336;
    g.fillStyle = '#070809';
    g.fillRect(0, 0, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const face = (cx, max, step, minor, label, red) => {
      const R = 0.056 * px, bg = g.createRadialGradient(cx, H / 2, R * 0.15, cx, H / 2, R * 1.05);
      bg.addColorStop(0, '#1d2023');
      bg.addColorStop(0.62, '#0c0d0f');
      bg.addColorStop(1, '#16181a');
      g.fillStyle = bg;
      g.beginPath();
      g.arc(cx, H / 2, R * 1.08, 0, 7);
      g.fill();
      if (red) {
        g.strokeStyle = '#c2281a';
        g.lineWidth = 13;
        g.beginPath();
        g.arc(cx, H / 2, R - 9, a0 + span * (red / max), a0 + span);
        g.stroke();
      }
      for (let k = 0; k <= max + 1e-6; k += minor) {
        const a = a0 + (span * k) / max, big = Math.abs(k / step - Math.round(k / step)) < 1e-6, l = big ? 34 : 18;
        g.strokeStyle = big ? '#f2f4f5' : '#9aa2a7';
        g.lineWidth = big ? 6 : 3;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * (R - 3), H / 2 + Math.sin(a) * (R - 3));
        g.lineTo(cx + Math.cos(a) * (R - 3 - l), H / 2 + Math.sin(a) * (R - 3 - l));
        g.stroke();
        if (!big) continue;
        g.fillStyle = '#f2f4f5';
        g.font = `600 ${max > 20 ? 34 : 42}px "Helvetica Neue", Arial`;
        g.fillText(String(k), cx + Math.cos(a) * (R - 66), H / 2 + Math.sin(a) * (R - 66));
      }
      g.fillStyle = '#9aa2a7';
      g.font = '500 24px "Helvetica Neue", Arial';
      g.fillText(label, cx, H / 2 + R * 0.62);
    };
    face(W / 2 - 0.0875 * px, 7, 1, 0.25, 'στροφές x1000', 6);
    face(W / 2 + 0.0875 * px, 200, 20, 10, 'χλμ/ώ');
    if (flags.lights) {
      g.fillStyle = '#36d67c';
      g.strokeStyle = '#36d67c';
      g.lineWidth = 6;
      g.beginPath();
      g.arc(W / 2 - 34, 130, 19, -1.57, 1.57);
      g.fill();
      for (const y of [-14, 0, 14]) g.beginPath(), g.moveTo(W / 2 - 46, 130 + y), g.lineTo(W / 2 - 74, 130 + y + 5), g.stroke();
    }
    if (flags.brake) {
      g.strokeStyle = g.fillStyle = '#ff3a28';
      g.lineWidth = 6;
      g.beginPath();
      g.arc(W / 2 + 42, 130, 24, 0, 7);
      g.stroke();
      g.font = '700 32px Arial';
      g.fillText('P', W / 2 + 43, 132);
    }
    void fuel;
    t.needsUpdate = true;
  }

  drawInfo({ gear, clock }) {
    const { g, t } = this.info;
    g.clearRect(0, 0, 172, 268);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#0b1116';
    g.beginPath();
    g.roundRect(0, 0, 172, 268, 12);
    g.fill();
    g.fillStyle = '#e9f1f5';
    g.font = '600 88px "Helvetica Neue", Arial';
    g.fillText(gear, 86, 72);
    g.font = '500 44px "Helvetica Neue", Arial';
    g.fillText(clock, 86, 164);
    g.fillStyle = '#87939a';
    g.font = '500 26px "Helvetica Neue", Arial';
    g.fillText(`${(LOOK.degrees?.[new Date().getMonth()] ?? 21.5).toFixed(1).replace('.', ',')} °C`, 86, 228);
    t.needsUpdate = true;
  }

  /** The right hand is off the wheel. */
  get rightBusy() {
    return !!(this.crosser?.on || this.drinker?.on || this.eater?.on || this.tuning?.on || this.palms?.[1].on);
  }
  get leftBusy() {
    return !!(this.smoker?.on || this.palms?.[0].on);
  }
  /** After a hand has moved. */
  poseArms(from = 0, to = 2) {
    for (let k = from; k < to; k++) this.sleeves[k].pose(this.hands[k].userData.wrist);
  }

  /** s: car state for this frame. */
  update(dt, s, sky) {
    const T = this.tmp;
    this.camera.updateMatrixWorld();
    this.mat.paint.userData.car.value.multiplyMatrices(this.view.camera.matrixWorld, this.camera.matrixWorldInverse);
    this.wheel.rotation.z = -s.wheelAngle;
    // past half a turn the hands let the rim slide through
    this.grip.rotation.z = -Math.tanh(s.wheelAngle * 0.8) * 0.62;
    this.column.updateWorldMatrix(true, true);
    if (Math.abs(s.wheelAngle - (this.posed ?? 9)) > 0.002) (this.posed = s.wheelAngle), this.poseArms(this.leftBusy ? 1 : 0, this.rightBusy ? 1 : 2); // a hand that is busy looks after its own sleeve
    // beads and glass eye: a small pendulum pushed around by the car. It hangs straight down, whichever way the car leans
    const w = this.swing, nose = T.v.set(1, 0, 0).applyQuaternion(s.quat).y, side = T.v.set(0, 0, 1).applyQuaternion(s.quat).y;
    w.va += (-(w.a + nose) * 62 - w.va * 1.5 - s.accel * 4.5) * dt;
    w.vb += (-(w.b - side) * 62 - w.vb * 1.5 + s.lateral * 4.5) * dt;
    w.a = THREE.MathUtils.clamp(w.a + w.va * dt, -0.9, 0.9);
    w.b = THREE.MathUtils.clamp(w.b + w.vb * dt, -0.9, 0.9);
    this.charm.rotation.set(w.b, 0, w.a);
    this.nod(dt, s);

    // wipers: phase in seconds of a cosine sweep
    const foam = this.soap.update(dt, this.swung || 0, s.speed, !s.film), period = s.rain > 0.55 || foam ? 1.15 : 1.9, want = s.rain > 0.04 || foam;
    const rest = s.rain > 0.3 || foam ? 0 : 2.4; // pause between strokes in light rain
    if (want || this.wipePhase > 0) {
      this.wipePhase += dt;
      if (this.wipePhase >= period + rest) this.wipePhase = want ? this.wipePhase - period - rest : 0;
    }
    this.dirt.update(s.film ? 0 : dt, { speed: s.speed, rain: s.rain, foam: this.soap.left > 0 && !this.soap.done });
    const ph = Math.min(this.wipePhase, period);
    if (this.wipePhase > 0 && this.wipePhase - dt <= 0) s.onWipe?.();
    this.wipers.pose((this.swung = (WIPE.sweep * (1 - Math.cos((ph / period) * Math.PI * 2))) / 2));
    this.glass.wiper.value.set(ph, period, Math.max(0, this.wipePhase - period) + (want ? 0 : 60 * (1 - s.rain * 25)), 0);

    // light: direction in car space, dimmed when a building shades the car
    const dir = T.v.copy(this.view.csm.lightDirection).negate().applyQuaternion(T.q.copy(s.quat).invert());
    this.sun.position.copy(dir).multiplyScalar(6).add(this.sun.target.position);
    const L0 = this.view.csm.lights[0];
    this.lightLevel += (s.sunlit - this.lightLevel) * Math.min(1, dt * 9);
    this.sun.color.copy(L0.color);
    this.sun.intensity = L0.intensity * this.lightLevel;
    if (this.worldEnv !== this.view.scene.environment) (this.worldEnv = this.view.scene.environment), this.refreshEnv(sky);
    this.hemi.color.copy(sky.hemi.color).lerp(sky.bounce.color, 0.55);
    this.hemi.intensity = sky.hemi.intensity * 0.16 + sky.bounce.intensity * 0.3 * (0.6 + this.lightLevel);
    this.scene.environmentIntensity = 0.95 + 0.35 * this.lightLevel;
    if (this.view.eyes) {
      // between tall houses less sky comes in through the glass
      const k = 0.16 + 0.6 * this.view.eyes.open;
      (this.hemi.intensity *= k), (this.scene.environmentIntensity *= k);
    }
    // light thrown up from seats, dashboard and street reaches the lining, which looks down at all of it
    this.mat.roof.envMapIntensity = this.scene.environmentIntensity * 1.6;
    this.mat.roof.emissive.copy(this.envU.low.value).multiplyScalar(0.6).add(T.c.copy(this.envU.sky.value).multiplyScalar(0.4)).multiply(this.mat.roof.color).multiplyScalar(0.17 * this.scene.environmentIntensity);
    this.mat.pillar.envMapIntensity = this.scene.environmentIntensity * 1.35;
    // how bright the top of the dashboard is, for its image in the glass
    this.glass.dashLit.value.copy(this.hemi.color).multiplyScalar(2.2 * this.hemi.intensity).add(T.c.copy(this.sun.color).multiplyScalar(this.sun.intensity * Math.max(0, dir.y))).multiplyScalar(0.03 / Math.PI);
    // and how bright the sky and the sun make foam and dirt on it, or at night the lamps
    this.glass.dirtLit.value.copy(sky.hemi.color).multiplyScalar(0.95 * sky.hemi.intensity).add(T.c.copy(L0.color).multiplyScalar(0.27 * L0.intensity * this.lightLevel * Math.max(0, dir.y))).multiplyScalar(1 / Math.PI).add(T.c.setRGB(0.06, 0.05, 0.039).multiplyScalar(U.night.value));
    const n = U.night.value;
    this.dialMat.emissiveIntensity = this.infoMat.emissiveIntensity = 0.55 - 0.1 * n;
    this.needleMat.emissiveIntensity = 0.45 + 0.5 * n;
    this.stackMat.emissiveIntensity = 0.03 + 0.4 * n;
    this.arrows.forEach((m, i) => (m.visible = s.flash === BOTH || s.flash === (i ? 1 : -1)));
    const { p, c, d, k } = this.glow ?? this.lamp;
    this.dashGlow.position.copy(p), this.dashGlow.color.copy(c), (this.dashGlow.distance = d), (this.dashGlow.intensity = k * n);
    this.street.intensity = n * (0.9 + 1.4 * Math.pow(0.5 + 0.5 * Math.sin(s.travel * 0.23), 6)); // street lamps sweeping past
    this.glass.sunCol.value.copy(sky.uniforms.sunCol.value).multiplyScalar(sky.uniforms.glow.value * L0.intensity * this.lightLevel);
    this.glass.sunView.value.copy(sky.sun).transformDirection(this.view.camera.matrixWorldInverse);
    this.glass.speed.value = s.speed;
  }
}
