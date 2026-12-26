// Modelling tools for the cabin: lofts, sweeps, soft solids, blended shapes and surface textures.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { U } from '../world/materials.js';
import { atOnce } from '../breathe.js';

export const lerp = (a, b, t) => a + (b - a) * t;
export const sm = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Averages normals where vertices share a place, unless the edge is meant to be sharp. */
export function soften(g, crease = 0.5) {
  const p = g.attributes.position, n = g.attributes.normal, map = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
    map.has(k) ? map.get(k).push(i) : map.set(k, [i]);
  }
  const src = n.array.slice();
  for (const l of map.values()) {
    if (l.length < 2) continue;
    for (const i of l) {
      let x = 0, y = 0, z = 0;
      for (const j of l) {
        const d = src[i * 3] * src[j * 3] + src[i * 3 + 1] * src[j * 3 + 1] + src[i * 3 + 2] * src[j * 3 + 2];
        if (d > crease) (x += src[j * 3]), (y += src[j * 3 + 1]), (z += src[j * 3 + 2]);
      }
      const L = Math.hypot(x, y, z) || 1;
      n.setXYZ(i, x / L, y / L, z / L);
    }
  }
  return g;
}

/** Smooth skin over a grid of points, rows by columns. */
export function skin(rows) {
  const R = rows.length, C = rows[0].length, p = [], t = [], idx = [];
  rows.forEach((row, r) => row.forEach((q, c) => (p.push(...q), t.push(c / (C - 1), r / (R - 1)))));
  for (let r = 0; r < R - 1; r++)
    for (let c = 0; c < C - 1; c++) {
      const a = r * C + c, d = a + C;
      idx.push(a, a + 1, d, a + 1, d + 1, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return soften(g);
}

/** Catmull-Rom through points given as arrays, resampled to n. */
export function curve(points, n, closed = false) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => V(p[0], p[1], p[2] || 0)), closed, 'centripetal');
  return Array.from({ length: n }, (_, i) => c.getPoint(i / (n - (closed ? 0 : 1))).toArray());
}

/** Carries a closed cross-section along a path. section(t) gives [side, up] pairs. */
export function sweep(path, section, up = [0, 1, 0]) {
  const P = path.map((p) => V(...p)), n = P.length, hint = V(...up);
  return skin(P.map((p, i) => {
    const T = P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
    const S = T.clone().cross(hint).normalize(), W = S.clone().cross(T);
    const s = section(i / (n - 1));
    return [...s, s[0]].map(([a, b]) => [p.x + S.x * a + W.x * b, p.y + S.y * a + W.y * b, p.z + S.z * a + W.z * b]);
  }));
}
export const oval = (a, b, n = 14, e = 1) => Array.from({ length: n }, (_, i) => {
  const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
  return [Math.sign(c) * Math.abs(c) ** e * a, Math.sign(s) * Math.abs(s) ** e * b];
});
export const tube = (pts, r, seg = 48, closed = false, sides = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), closed, 'centripetal'), seg, r, sides, closed);

/** Soft solid between an ellipsoid and a box; e near 0 is boxy, 1 is round. */
export function puff(a, b, c, e1 = 0.4, e2 = 0.4, nu = 48, nv = 28) {
  const f = (w, e) => Math.sign(w) * Math.abs(w) ** e, p = [], n = [], t = [], idx = [];
  for (let j = 0; j <= nv; j++) {
    const v = (j / nv - 0.5) * Math.PI, cv = Math.max(Math.cos(v), 1e-5), sv = Math.sin(v);
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u);
      p.push(a * f(cv, e1) * f(cu, e2), b * f(sv, e1), c * f(cv, e1) * f(su, e2));
      const N = V((f(cv, 2 - e1) * f(cu, 2 - e2)) / a, f(sv, 2 - e1) / b, (f(cv, 2 - e1) * f(su, 2 - e2)) / c).normalize();
      n.push(N.x, N.y, N.z);
      t.push(i / nu, j / nv);
    }
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const q = j * (nu + 1) + i;
      idx.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  g.setIndex(idx);
  return g;
}
export const rbox = (w, h, d, r = 0.006, s = 3) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01));

export function rrShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
/** Flat rounded panel in the XY plane with 0-1 texture coordinates. */
export function panel(w, h, r) {
  const g = new THREE.ShapeGeometry(rrShape(w, h, r), 8), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}
/** Thin frame following a rounded rectangle. */
export function frame(w, h, r, t) {
  const pts = rrShape(w, h, r).getSpacedPoints(72).slice(0, -1).map((q) => [q.x, q.y, 0]);
  return tube(pts, t, 96, true, 8);
}

// ---------------------------------------------------------------- blended solids
/** Turns a distance function into a smooth mesh (surface nets). */
export const polygonise = (...what) => atOnce(carve(...what));
/** The same in small steps, for a mesh that is made while the game runs. */
export function* carve(sdf, lo, hi, h, paint) {
  const N = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / h) + 1), [nx, ny, nz] = N;
  const F = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k);
  // blocks of 3x3x3 points: one look at the middle tells when the surface cannot be near, and then only the sign matters
  for (let K = 0; K < nz; K += 3) for (let J = 0; J < ny; J += 3, yield) for (let I = 0; I < nx; I += 3) {
    const m = sdf(lo[0] + (I + 1) * h, lo[1] + (J + 1) * h, lo[2] + (K + 1) * h), far = Math.abs(m) > h * 3.5;
    for (let k = K; k < K + 3 && k < nz; k++) for (let j = J; j < J + 3 && j < ny; j++) for (let i = I; i < I + 3 && i < nx; i++) F[at(i, j, k)] = far ? m : sdf(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  }
  const id = new Int32Array(F.length).fill(-1), P = [], Nn = [], C = [], idx = [];
  const grad = (x, y, z) => {
    const e = h * 0.4, g = V(sdf(x + e, y, z) - sdf(x - e, y, z), sdf(x, y + e, z) - sdf(x, y - e, z), sdf(x, y, z + e) - sdf(x, y, z - e));
    return g.normalize();
  };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++, yield) for (let i = 0; i < nx - 1; i++) {
    let n = 0, x = 0, y = 0, z = 0;
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2, b = e & 3, o = [0, 0, 0], q = [0, 0, 0];
      o[(ax + 1) % 3] = q[(ax + 1) % 3] = b & 1;
      o[(ax + 2) % 3] = q[(ax + 2) % 3] = b >> 1;
      q[ax] = 1;
      const f0 = F[at(i + o[0], j + o[1], k + o[2])], f1 = F[at(i + q[0], j + q[1], k + q[2])];
      if (f0 < 0 === f1 < 0) continue;
      const t = f0 / (f0 - f1);
      n++;
      x += o[0] + (q[0] - o[0]) * t;
      y += o[1] + (q[1] - o[1]) * t;
      z += o[2] + (q[2] - o[2]) * t;
    }
    if (!n) continue;
    let px = lo[0] + (i + x / n) * h, py = lo[1] + (j + y / n) * h, pz = lo[2] + (k + z / n) * h, g;
    for (let r = 0; r < 2; r++) {
      g = grad(px, py, pz);
      const d = sdf(px, py, pz) * 0.8;
      px -= g.x * d;
      py -= g.y * d;
      pz -= g.z * d;
    }
    id[at(i, j, k)] = P.length / 3;
    P.push(px, py, pz);
    Nn.push(g.x, g.y, g.z);
    C.push(...paint(px, py, pz));
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    if (i === 1 && j === 1) yield;
    const a = F[at(i, j, k)] < 0;
    const quad = (b, q) => {
      if (a === b) return;
      const [A, B, D, E] = q;
      a ? idx.push(A, B, D, A, D, E) : idx.push(A, D, B, A, E, D);
    };
    quad(F[at(i + 1, j, k)] < 0, [id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)]]);
    quad(F[at(i, j + 1, k)] < 0, [id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)]]);
    quad(F[at(i, j, k + 1)] < 0, [id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- surface textures
let seed = 11;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Stores the slope of a repeating height field, so grain catches light from any side. */
function* slopes(size, height, k) {
  const H = new Float32Array(size * size), d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++, yield) for (let x = 0; x < size; x++) H[y * size + x] = height(x, y);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++, yield)
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4, c = (v) => Math.min(255, Math.max(0, 127.5 + v * k * 127));
      d[o] = c(at(x + 1, y) - at(x - 1, y));
      d[o + 1] = c(at(x, y + 1) - at(x, y - 1));
      d[o + 2] = Math.min(255, Math.max(0, H[y * size + x] * 255));
      d[o + 3] = 255;
    }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
/** Pebbled hide: raised cells with soft creases between them. */
export function* hide(size = 512, cells = 36) {
  const j = Array.from({ length: cells * cells }, () => [rand(), rand(), rand()]), s = size / cells;
  return yield* slopes(size, (x, y) => {
    const cx = Math.floor(x / s), cy = Math.floor(y / s);
    let a = 9, b = 9, lift = 0;
    for (let v = -1; v < 2; v++)
      for (let u = -1; u < 2; u++) {
        const q = j[((cy + v + cells) % cells) * cells + ((cx + u + cells) % cells)];
        const d = Math.hypot(cx + u + q[0] - x / s, cy + v + q[1] - y / s);
        d < a ? ((b = a), (a = d), (lift = q[2])) : d < b && (b = d);
      }
    return sm(0, 0.3, b - a) * (0.7 + 0.3 * lift);
  }, 1.5);
}
/** A picture to be painted: g to draw with, t what a material shows. */
export const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { c, g: c.getContext('2d'), t };
};
export const weave = (size = 256, n = 32) => {
  const fuzz = Array.from({ length: size * size }, () => rand());
  return slopes(size, (x, y) => {
    const s = size / n, u = x / s, v = y / s, over = (Math.floor(u) + Math.floor(v)) % 2;
    const a = Math.sin((u % 1) * Math.PI), b = Math.sin((v % 1) * Math.PI);
    return (over ? a * (0.55 + 0.45 * b) : b * (0.55 + 0.45 * a)) * 0.8 + fuzz[y * size + x] * 0.2;
  }, 0.9);
};
export const felt = (size = 256) => {
  const f = Array.from({ length: size * size }, () => rand());
  const at = (x, y) => f[((y + size) % size) * size + ((x + size) % size)];
  return slopes(size, (x, y) => (at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x - 1, y - 1)) / 4, 1.3);
};

const WHITE = new THREE.DataTexture(new Uint8Array(4).fill(255), 1, 1);
WHITE.needsUpdate = true;
export const BARE = 1e-4; // as much lacquer as nobody sees
/** What a small part of the cab is made of. They all wear one shader, also those with no picture on them, no light in them and no lacquer:
    on a phone every further shader makes the first visit wait longer, and there used to be a dozen for these alone. */
export const stuff = (o) => new THREE.MeshPhysicalMaterial({ map: WHITE, emissiveMap: WHITE, clearcoat: BARE, ...o });
/** The same for a thin part that one sees from both sides. Asking the card for that would take a shader of its own: pack() gives the part a second side instead. */
export const sheer = (o) => Object.assign(stuff(o), { userData: { sheer: true } });
/** The same shape once more, turned inside out: of any two sides the card draws the one that faces us. When fewer triangles do (lean.js), it is the shape itself that gets thinner, and then the inside again. */
export function lined(g) {
  const n = g.attributes.position.count, out = new THREE.BufferGeometry();
  const both = (at) => Uint32Array.from({ length: at.length * 2 }, (_, i) => (i < at.length ? at[i] : at[i - at.length + [0, 1, -1][i % 3]] + n));
  for (const [k, { array, itemSize }] of Object.entries(g.attributes)) {
    const all = new Float32Array(array.length * 2);
    all.set(array), all.set(k === 'normal' ? array.map((v) => -v) : array, array.length);
    out.setAttribute(k, new THREE.BufferAttribute(all, itemSize));
  }
  out.userData = { shape: g, both };
  return out.setIndex(new THREE.BufferAttribute(both(g.index?.array ?? Array.from({ length: n }, (_, i) => i)), 1));
}
/** One small shape in many places as a single thing. An InstancedMesh would need a shader of its own. */
export const sown = (g, places) => Object.assign(mergeGeometries(places.map((m) => g.clone().applyMatrix4(m))), { userData: { whole: true } }); // stitches are millimetres long, see lean.js
/** And for a pane one looks through. The first picture of the drive can do without it, see BEHIND in warm.js. */
export const pane = (o) => Object.assign(stuff({ transparent: true, ...o }), { customProgramCacheKey: () => 'cab-pane' });

/** A part of the cab that comes later than the rest. */
export function mesh(geo, mat, parent, shade = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shade;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
/** Hands such parts to the graphics card, out of sight and without holding up the picture. */
export async function compiled({ renderer, cab }, cabin, parts) {
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(cab);
  const done = Promise.all(parts.map((o) => renderer.compileAsync(o, cabin.camera, cabin.scene)));
  renderer.setRenderTarget(was);
  await done;
}

// the trim band and the buttons wear one shader
const FIGURE = `
        if (gMix.z > 0.) {
          float w = texture2D(tNoise, vec2(vOP.z * .55, vOP.y * 2.6)).r, k = texture2D(tNoise, vec2(vOP.z * 1.3 + .3, vOP.y * 9.)).g;
          float ring = .5 + .5 * sin((vOP.y * 420. + w * 46.) + k * 5.);
          diffuseColor.rgb *= mix(vec3(.42, .36, .32), vec3(1.7, 1.45, 1.2), ring * .7 + k * .35) * (.8 + .5 * w);
        }`;
const FINEST = 0.01; // metres: no grain repeats sooner
/** The grain of the materials whose parts may be joined with those of others. */
export const GRAIN = new WeakMap();
/** Adds real-scale grain, smudges and a little dust to a cabin material. figure: that of wood, in what is lacquered.
    joins: what sets it apart may stand in the corners of a part instead (`worn`), so that pack() can make one thing of parts of many materials. */
export function textured(m, { tex, size = 0.05, amount = 0.4, smudge = 0.25, dust = 0, figure = 0, joins = false }) {
  m.side = THREE.DoubleSide;
  if (joins) GRAIN.set(m, { tex, size, amount, smudge, dust });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tGrain: { value: tex }, gScale: { value: 1 / size }, gAmt: { value: amount }, tNoise: U.noise, gMix: { value: new THREE.Vector3(smudge, dust, figure) } });
    // a part without these corners reads 1 at the end of the first: then the material says it
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aTone, aFeel; uniform vec3 diffuse, gMix; uniform float roughness, metalness, gScale, gAmt; varying vec3 vOP, vON; varying vec4 vTone, vFeel;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vOP = position; vON = objectNormal;
        if (aTone.w > .999) vTone = vec4(diffuse, gScale), vFeel = vec4(roughness, metalness, gAmt, gMix.x);
        else vTone = vec4(aTone.rgb, aTone.w * ${(1 / FINEST).toFixed(1)}), vFeel = aFeel;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tGrain, tNoise; uniform vec3 gMix; varying vec3 vOP, vON; varying vec4 vTone, vFeel;\n#ifndef USE_NORMALMAP_OBJECTSPACE\nuniform mat3 normalMatrix;\n#endif')
      .replace('#include <color_fragment>', `diffuseColor.rgb = vTone.rgb;
        #include <color_fragment>
        float gAmt = vFeel.z;
        vec3 gW = pow(abs(normalize(vON)), vec3(4.)); gW /= gW.x + gW.y + gW.z;
        vec3 gP = vOP * vTone.w;
        vec3 gA = texture2D(tGrain, gP.zy).rgb, gB = texture2D(tGrain, gP.xz).rgb, gC = texture2D(tGrain, gP.xy).rgb;
        float gH = gA.b * gW.x + gB.b * gW.y + gC.b * gW.z;
        float gN = texture2D(tNoise, vOP.xz * 1.7 + vOP.y * 1.3).g * .6 + texture2D(tNoise, vOP.zy * 5.1 + vOP.x).r * .4;
        diffuseColor.rgb *= mix(1., .78 + .4 * gH, min(gAmt * 1.4, .8));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.33, .30, .25), gMix.y * gW.y * smoothstep(.35, .8, gN));` + (m.clearcoat ? FIGURE : ''))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vFeel.x + (gN - .5) * vFeel.w, .05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFeel.y;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        gA = gA * 2. - 1.; gB = gB * 2. - 1.; gC = gC * 2. - 1.;
        vec3 gG = gW.x * vec3(0., gA.y, gA.x) + gW.y * vec3(gB.x, 0., gB.y) + gW.z * vec3(gC.x, gC.y, 0.);
        normal = normalize(normal - normalMatrix * gG * gAmt);`)
      // only the lining of the roof has any light in it: thrown up from seats and street, most of it close to the glass
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= (.8 + .4 * gH) * (.5 + 1.1 * exp(-3.2 * max(0., .26 - vOP.x)) + .6 * smoothstep(.25, .6, abs(vOP.z)));');
  };
  return m;
}

/** What a material is, written into every corner of a part: the parts can then share one. Light as numbers of 16 bits, or the darkest would all be black. */
export function worn(g, m) {
  const n = g.attributes.position.count;
  g.deleteAttribute('uv'); // the grain goes by the place in the cab
  g.setAttribute('aTone', new THREE.BufferAttribute(new Uint16Array(n * 4), 4, true));
  g.setAttribute('aFeel', new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true));
  return wear(g, m, 0, n);
}
/** The same again for `count` corners of it, when the material has changed. */
export function wear(g, m, from, count) {
  const { aTone, aFeel } = g.attributes, { color, roughness, metalness } = m, grain = GRAIN.get(m), tone = [color.r, color.g, color.b, FINEST / grain.size].map((v) => Math.round(v * 65535)), feel = [roughness, metalness, grain.amount, grain.smudge].map((v) => Math.round(v * 255));
  for (let i = from; i < from + count; i++) aTone.array.set(tone, i * 4), aFeel.array.set(feel, i * 4);
  aTone.needsUpdate = aFeel.needsUpdate = true;
  return g;
}
