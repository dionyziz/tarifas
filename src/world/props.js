// Shared small geometry: trees, street lamps, traffic lights.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** A crown in two forms at once. Every corner knows where it is when seen close by and where it goes when seen from afar: most cards shrink to
    nothing there, and those that stay grow to fill their place. The shader moves the corners from one to the other as the cab comes closer
    (NEARER in materials.js), so a tree never turns into another one. finish() gives both models; near, moved all the way, is far. */
class Both {
  p = []; n = []; uv = []; col = []; // close by
  P = []; N = []; // from afar: place and shade, which is how much darker or lighter it is there; and normal
  idx = []; kept = []; // triangles, and those of them that are still there from afar
  get size() { return this.p.length / 3; }
  corner(p, n, uv, col, P, N, shade = 1) {
    this.p.push(...p), this.n.push(...n), this.uv.push(...uv), this.col.push(...col), this.P.push(...P, shade), this.N.push(...N);
  }
  faces(list, kept) {
    this.idx.push(...list);
    if (kept) this.kept.push(...list);
  }
  finish() {
    const shape = (idx, all) => {
      const g = new THREE.BufferGeometry();
      for (const [name, a, k] of all) g.setAttribute(name, new THREE.Float32BufferAttribute(a, k));
      return g.setIndex(idx);
    };
    const { p, n, uv, col, P, N } = this, far = [[], [], [], [], []], at = new Map();
    const idx = this.kept.map((i) => {
      if (!at.has(i)) {
        at.set(i, at.size);
        const place = P.slice(i * 4, i * 4 + 3);
        far[0].push(...place), far[1].push(...N.slice(i * 3, i * 3 + 3)), far[2].push(uv[i * 2], uv[i * 2 + 1]), far[3].push(...col.slice(i * 3, i * 3 + 3).map((c) => c * P[i * 4 + 3])), far[4].push(...place, 1);
      }
      return at.get(i);
    });
    return {
      near: shape(this.idx, [['position', p, 3], ['normal', n, 3], ['uv', uv, 2], ['color', col, 3], ['aFar', P, 4], ['aFarN', N, 3]]),
      far: shape(idx, [['position', far[0], 3], ['normal', far[1], 3], ['uv', far[2], 2], ['color', far[3], 3], ['aFar', far[4], 4], ['aFarN', far[1], 3]]),
    };
  }
}
/** Which i of n are still there when only m are, evenly spread. pick: the first of them, 0 to 1 on the way to the next. */
const stays = (i, n, m, pick) => Math.floor(((i + 1) * m) / n + pick) > Math.floor((i * m) / n + pick);
const CARD = [[-1, -1, 0.09, 0.09], [1, -1, 0.91, 0.09], [1, 1, 0.91, 0.91], [-1, 1, 0.09, 0.91]];
const quad = (k) => [k, k + 1, k + 2, k, k + 2, k + 3];

/** Foliage from leaf cards whose normals point away from the crown centre. cards and size: close by and from afar. fruit: how many, and how many of them can still be told from afar, each a small square on the outside there.
    fine: near ones are round.
    pick and pull: which cards stay, and how far in the larger ones stand. Chosen for each species so that the outline is the same in both forms (props.test.js).
    hues: colours of single sprays in autumn, over the green of their picture, each with how many of a hundred have it or one before it. twigs: see branches(). */
function crown(blobs, cards, size, seed, { fruit = [0, 0], ripe = [0.95, 0.27, 0.012], thick = 0.054, dot = 0.085, fine = true, pick, pull, hues, twigs }) {
  const r = rng(seed), out = new Both();
  const total = blobs.reduce((s, b) => s + b[3] * b[3], 0);
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion();
  let lo = 1e9, hi = -1e9;
  for (const [, y, , rad, squash = 1] of blobs) (lo = Math.min(lo, y - rad * squash)), (hi = Math.max(hi, y + rad * squash));
  for (const [cx, cy, cz, rad, squash = 1] of blobs) {
    const count = Math.round((cards[0] * rad * rad) / total), few = Math.round((cards[1] * rad * rad) / total);
    /** Normal and shade of a corner. */
    const lit = (x, y, z) => {
      const nx = x - cx, ny = (y - cy) / squash + rad * 0.35, nz = z - cz, l = Math.hypot(nx, ny, nz) || 1;
      const depth = Math.min(1, Math.hypot(x - cx, (y - cy) / squash, z - cz) / rad);
      return [[nx / l, ny / l, nz / l], (0.34 + 0.66 * Math.min(1, Math.max(0, (y - lo) / (hi - lo)))) * (0.3 + 0.7 * depth * depth)];
    };
    for (let i = 0; i < count; i++) {
      const u = r() * 2 - 1, t = r() * 6.283, s = Math.sqrt(1 - u * u);
      v.set(s * Math.cos(t), u, s * Math.sin(t));
      // an uneven outline: some sprays reach further out than others
      const reach = 0.86 + 0.2 * Math.sin(t * 3 + cx) * Math.cos(u * 4 + seed) + 0.08 * r();
      const d = rad * (0.5 + 0.42 * Math.sqrt(r())) * reach;
      q.setFromEuler(new THREE.Euler(r() * 6.28, r() * 6.28, r() * 6.28));
      a.set(1, 0, 0).applyQuaternion(q);
      b.set(0, 1, 0).applyQuaternion(q);
      const f = 0.75 + 0.5 * r(), h = size[0] * f, stay = stays(i, count, few, pick), H = stay ? size[1] * f : 0;
      const D = Math.max(0, d - Math.max(0, H - h) * pull); // a larger one stands further in, so that the outline stays where it is
      const at = (d, h, i1, j1) => [cx + v.x * d + (a.x * i1 + b.x * j1) * h, cy + v.y * d * squash + (a.y * i1 + b.y * j1) * h, cz + v.z * d + (a.z * i1 + b.z * j1) * h];
      const k = out.size, dye = hues && r() * 100, hue = hues?.find(([most]) => dye < most)[1] || WHITE;
      for (const [i1, j1, ...uv] of CARD) {
        const p = at(d, h, i1, j1), P = at(D, H, i1, j1), [n, g] = lit(...p), [N, G] = stay ? lit(...P) : [n, g];
        out.corner(p, n, uv, hue.map((c) => c * g), P, N, G / g);
      }
      out.faces(quad(k), stay);
    }
    // oranges hang just inside the skin of the crown
    const many = Math.round((fruit[0] * rad * rad) / total), seen = Math.round((fruit[1] * rad * rad) / total);
    for (let i = 0; i < many; i++) {
      const u = r() * 1.5 - 0.85, t = r() * 6.283, s = Math.sqrt(Math.max(0, 1 - u * u)), d = rad * (0.8 + 0.13 * r()), D = rad * (0.93 + 0.12 * ((i * 0.618) % 1));
      const o = new THREE.IcosahedronGeometry(thick, fine && thick > 0.05 ? 1 : 0), op = o.attributes.position, tone = 0.8 + 0.3 * r(), hue = ripe.map((v) => v * tone);
      const X = s * Math.cos(t), Z = s * Math.sin(t), c = [cx + X * d, cy + u * d * squash, cz + Z * d], C = [cx + X * D, cy + u * D * squash, cz + Z * D], k = out.size;
      for (let j = 0; j < op.count; j++) {
        const n = [op.getX(j), op.getY(j), op.getZ(j)], N = n.map((x) => x / thick);
        out.corner(c.map((x, m) => x + n[m]), N, [0.02, 0.98], hue, C, N);
        out.faces([k + j]);
      }
      if (!stays(i, many, seen, 0)) continue;
      const ax = -Math.sin(t) * dot, az = Math.cos(t) * dot, e = out.size; // to the side; up is across that and outwards
      for (const [f, g] of [[-1, 0], [0, -1], [1, 0], [0, 1]]) out.corner(c, [X, u, Z], [0.02, 0.98], hue, [C[0] + ax * f - u * Math.cos(t) * dot * g, C[1] + s * dot * g, C[2] + az * f - u * Math.sin(t) * dot * g], [X, u, Z]);
      out.faces(quad(e), true);
    }
  }
  if (twigs) branches(out, blobs, twigs, r);
  return out.finish();
}
const WHITE = [1, 1, 1];

/** What a crown without its leaves is made of: boughs from the foot of each of its parts to the outside, twigs on them, and the last leaves on those, every one a thin triangle.
    boughs: to a part of the crown. twigs: to a bough. rare: from afar one twig of so many is there, and thicker. bark: the colour. last: the colours of leaves, one on every other twig. */
function branches(out, blobs, { boughs, twigs, rare, bark, last }, r) {
  const v = (x, y, z) => new THREE.Vector3(x, y, z), any = () => v(r() - 0.5, r() - 0.5, r() - 0.5);
  blobs.forEach(([x, y, z, rad, squash = 1], part) => {
    const heart = v(x, y - rad * squash * 0.7, z), middle = v(x, y, z);
    /** From a, where it is as wide as twice `half`, to the point b. From afar `far` instead, and `long` times as long; or nothing. */
    const sliver = (a, b, half, far, ink, long = 1) => {
      const n = b.clone().sub(middle).normalize().add(v(0, 0.35, 0)).normalize().toArray(), way = b.clone().sub(a), side = way.clone().cross(any()).normalize(), k = out.size, g = 0.75 + 0.5 * r(), col = ink.map((c) => c * g);
      const at = (t, e) => a.clone().addScaledVector(way, t).addScaledVector(side, e).toArray();
      for (const [t, e] of [[0, 1], [0, -1], [1, 0]]) out.corner(at(t, e * half), n, [0.02, 0.98], col, far ? at(t * long, e * far) : a.toArray(), n);
      out.faces([k, k + 1, k + 2], far > 0);
    };
    for (let i = 0; i < boughs; i++) {
      const az = i * 2.39996 + part, up = 0.05 + 0.85 * ((i + r()) / boughs), l = rad * (0.74 + 0.18 * r()), flat = Math.sqrt(1 - up * up);
      const tip = v(x + Math.cos(az) * flat * l, y + up * l * squash, z + Math.sin(az) * flat * l), way = tip.clone().sub(heart), long = way.length();
      sliver(heart, tip, 0.03, 0.05, bark), way.normalize();
      for (let j = 0; j < twigs; j++) {
        const a = heart.clone().addScaledVector(way, long * (0.25 + (0.7 * (j + r())) / twigs)), stay = !((i * twigs + j + 1) % rare);
        const b = way.clone().addScaledVector(any(), 1.7).add(v(0, 0.3, 0)).normalize().multiplyScalar(rad * (0.28 + 0.3 * r())).add(a);
        sliver(a, b, 0.017, stay ? 0.055 : 0, bark);
        if (last && (j % 2 || stay)) sliver(b, any().add(v(0, -0.25, 0)).normalize().multiplyScalar(0.15).add(b), 0.05, stay ? 0.13 : 0, last[Math.floor(r() * last.length)], 2);
      }
    }
  });
}

/** A cypress: one dense dark flame from the ground to the tip, its sprays lying close against it. hw and hh (half as wide and high as a spray): close by and from afar.
    From afar only every sixth is there: those stand 105 degrees apart. With every fifth they would wind round the trunk like a snake. */
function flame(high, wide, count, hw, hh, seed) {
  const r = rng(seed), out = new Both();
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count, girth = wide * Math.min(1, 0.55 + t * 3) * (1 - t ** 2.4) ** 0.8, foot = 0.35 - hh[0];
    const az = i * 2.39996 + r() * 0.5, c = Math.cos(az), s = Math.sin(az), deep = i % 4 ? 0.62 + 0.34 * r() : 0.25, roll = (r() - 0.5) * 0.7, lean = 0.1 + 0.25 * t, g = 0.4 + 0.45 * deep, stay = i % 6 === 2;
    const at = (far, a, b) => {
      const H = hh[far], y = foot + H + (high - H * 2 - foot) * t ** (far ? 1.04 : 0.92), w = hw[far] * (1 - 0.55 * t * t), k = far && !stay ? 0 : 1; // the lowest and the highest end where they did
      const u = (a * w * Math.cos(roll) - b * H * Math.sin(roll)) * k, v = (a * w * Math.sin(roll) + b * H * Math.cos(roll)) * k, d = girth * (far ? Math.max(0.5, deep - 0.12) : deep) - v * lean;
      return [c * d - s * u, y + v, s * d + c * u];
    };
    const k = out.size;
    for (const [a, b, ...uv] of CARD) {
      const nx = c - s * a * 0.5, nz = s + c * a * 0.5, l = Math.hypot(nx, 0.3, nz), tone = g * (0.72 + 0.14 * b), n = [nx / l, 0.3 / l, nz / l];
      out.corner(at(0, a, b), n, uv, [tone * 0.8, tone * 0.86, tone * 0.8], at(1, a, b), n);
    }
    out.faces(quad(k), stay);
  }
  return out.finish();
}

/** The head of a date palm: feathers that rise from the top of the trunk and bend over, the oldest hanging down. From afar every other one, broader and in half the steps. */
function fronds(top, count, steps, seed) {
  const r = rng(seed), out = new Both();
  for (let i = 0; i < count; i++) {
    const old = (i + 0.5) / count, az = i * 2.39996, c = Math.cos(az), s = Math.sin(az), len = 2.5 + 0.7 * r(), v0 = 0.1 + 0.5 * r(), stay = i % 2 === 0, first = out.size, rows = [];
    let e = 1.35 - 1.75 * old, x = 0.12, y = top;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, wide = 0.46 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.8)), g = (0.45 + 0.55 * t) * (1 - 0.35 * old);
      // left edge, rib, right edge: the leaflets hang a little to both sides
      rows.push([[-1, 0.03], [0, 0.17], [1, 0.31]].map(([q, side]) => {
        const nx = -Math.sin(e) * c * 0.5 - s * q * 0.5, nz = -Math.sin(e) * s * 0.5 + c * q * 0.5, l = Math.hypot(nx, 0.8, nz), at = (w) => [c * x - s * w * q, y - Math.abs(q) * w * 0.42, s * x + c * w * q];
        return { p: at(wide), n: [nx / l, 0.8 / l, nz / l], uv: [0.12 + 0.76 * t, v0 + side], g, P: at(stay ? wide * 2 : 0) };
      }));
      (x += (Math.cos(e) * len) / steps), (y += (Math.sin(e) * len) / steps), (e -= 1.5 / steps);
    }
    rows.forEach((row, k) => row.forEach((o, q) => {
      // a step that is left out from afar lies on the straight line between the two beside it
      const half = (what) => o[what].map((_, m) => (rows[k - 1][q][what][m] + rows[k + 1][q][what][m]) / 2);
      out.corner(o.p, o.n, o.uv, [o.g, o.g, o.g], k % 2 ? half('P') : o.P, k % 2 ? half('n') : o.n);
    }));
    for (let k = 0; k < steps; k++) for (const q of [0, 1]) { const a = first + k * 3 + q; out.faces([a, a + 1, a + 4, a, a + 4, a + 3]); }
    if (stay) for (let k = 0; k < steps; k += 2) for (const q of [0, 1]) { const a = first + k * 3 + q; out.kept.push(a, a + 1, a + 7, a, a + 7, a + 6); }
  }
  return out.finish();
}

function limb(x0, y0, z0, x1, y1, z1, r0, r1, colour) {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const g = new THREE.CylinderGeometry(r1, r0, len, 7, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0).normalize());
  g.applyQuaternion(q).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const c = new THREE.Color(colour);
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  return g;
}

/** The head of a fan palm: stiff leaves like open hands, all round and close together. From afar every other one, and broader. */
function fan(top, count, seed) {
  const r = rng(seed), out = new Both();
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count, az = i * 2.39996, e = 1.25 - 2.05 * t, c = Math.cos(az), s = Math.sin(az), ce = Math.cos(e), se = Math.sin(e), k = out.size, len = 1.95 + 0.6 * r(), w = 0.85 + 0.25 * r(), g = 0.42 + 0.5 * (1 - t), stay = i % 2 === 1;
    for (const [a, b, ...uv] of [[0.25, -0.35, 0.3, 0.1], [1, -1, 0.05, 0.9], [1, 1, 0.95, 0.9], [0.25, 0.35, 0.7, 0.1]]) {
      const d = 0.2 + a * len, n = [c * 0.4, 0.8, s * 0.4], at = (w) => [c * ce * d - s * b * w * a, top + se * d - (a > 0.5 ? 0.16 : 0), s * ce * d + c * b * w * a];
      out.corner(at(w), n, uv, [g, g, g * 0.92], at(stay ? w * 1.5 : 0), n);
    }
    out.faces(quad(k), stay);
  }
  return out.finish();
}

const DARK = [0.72, 0.8, 0.74]; // over the green of the picture of leaves, as the three below
const BROWN = [1.35, 0.6, 0.75], OCHRE = [2.05, 0.98, 0.75], PALE = [1.15, 1, 0.8]; // over the green of the picture of leaves
const TWIG = [0.11, 0.087, 0.061], LAST = [[0.1, 0.052, 0.02], [0.2, 0.12, 0.035], [0.14, 0.08, 0.025]];
/** Nine species: bitter orange, mulberry, Aleppo pine, cypress, palm, the tall planes of the avenues, the oleanders on their medians, and what old gardens have. Each has its crown in two forms, `near` and `far`, see Both. fine: see crown().
    bare: it is winter. The mulberries have lost nearly all of their leaves, those of the planes are brown and half of them are gone; the others are evergreen.
    privet: the city has no fan palms, the ninth is what stands along its streets instead (`privet` in src/cities/<id>/look.js). */
export function treeKinds(fine, bare = false, privet = false) {
  const pine = [[0, 6.6, 0, 1.9, 0.62], [1.3, 5.7, 0.6, 1.5, 0.6], [-1.2, 5.9, -0.7, 1.5, 0.6], [0.2, 7.6, -0.2, 1.3, 0.7]];
  const mul = [[0, 4.9, 0, 2.0, 0.85], [1.2, 4.3, 0.4, 1.4], [-1.1, 4.4, 0.6, 1.4], [0.1, 4.3, -1.2, 1.4]];
  // nerantzia: a dense round head on a short trunk, whitewashed up to the waist
  const ner = [[0, 3.25, 0, 1.12, 0.95], [0.42, 2.95, 0.3, 0.86, 0.9], [-0.4, 3.0, -0.28, 0.88, 0.9], [-0.12, 3.75, 0.2, 0.78, 0.85]];
  // plane: a high, broad head that shades half the street, clear of the buses below
  const tall = [[0, 7.0, 0, 2.2, 0.85], [1.5, 6.3, 0.5, 1.6, 0.85], [-1.4, 6.5, 0.7, 1.6, 0.85], [0.2, 6.2, -1.5, 1.55, 0.85], [-0.2, 8.4, 0.1, 1.6, 0.85]];
  const thick = [[0, 3.1, 0, 2.7, 1.1], [2, 2.2, 0.7, 2, 1.05], [-1.9, 2.4, -0.8, 2.1, 1.05], [0.4, 5.3, -0.4, 1.9, 0.9], [-0.6, 1.5, 1.7, 1.7, 0.9]];
  const green = [[0, 4.5, 0, 1.75, 1.05], [0.85, 3.9, 0.45, 1.3], [-0.85, 4.05, -0.4, 1.35], [-0.1, 3.8, 0.95, 1.15], [0.1, 5.7, -0.1, 1.25, 0.95]];
  const bush = [[0, 0.62, 0, 0.62, 1.05], [0.38, 0.46, 0.2, 0.48, 1], [-0.34, 0.48, -0.22, 0.5, 1], [0.05, 1.05, 0.05, 0.42, 1]];
  return [
    { leaf: 0, ...crown(ner, [190, 30], [0.36, 0.65], 5, { pick: 0, pull: 0.6, fruit: [26, 18], fine }), wood: [
      limb(0, 0, 0, 0.02, 1.15, 0.01, 0.1, 0.08, 0xe9e6dc), limb(0.02, 1.15, 0.01, 0.05, 2.0, 0, 0.078, 0.066, 0x5b5040),
      limb(0.05, 1.95, 0, 0.5, 2.9, 0.32, 0.05, 0.02, 0x4e4436), limb(0.05, 1.95, 0, -0.42, 2.95, -0.3, 0.05, 0.02, 0x4e4436), limb(0.05, 1.95, 0, -0.1, 3.4, 0.22, 0.05, 0.02, 0x4e4436),
      new THREE.CylinderGeometry(0.62, 0.62, 0.07, 4).rotateY(Math.PI / 4).toNonIndexed(),
    ] },
    { leaf: 1, ...(bare ? crown(mul, [0, 0], [0, 0], 23, { twigs: { boughs: 6, twigs: 7, rare: 8, bark: TWIG, last: LAST } }) : crown(mul, [210, 34], [0.52, 0.95], 7, { pick: 0.3, pull: 0.8 })), wood: [limb(0, 0, 0, 0.1, 3.0, 0, 0.17, 0.12, 0x57493b), limb(0.1, 2.8, 0, 1.1, 4.3, 0.4, 0.09, 0.04, 0x57493b), limb(0.1, 2.8, 0, -1.0, 4.4, 0.5, 0.09, 0.04, 0x57493b)] },
    { leaf: 2, ...crown(pine, [170, 26], [0.6, 0.98], 9, { pick: 0.5, pull: 0.8 }), wood: [limb(0, 0, 0, 0.35, 3.4, 0.1, 0.2, 0.15, 0x6a5240), limb(0.35, 3.4, 0.1, 0.1, 6.6, 0, 0.15, 0.07, 0x6a5240), limb(0.35, 3.4, 0.1, 1.3, 5.5, 0.6, 0.09, 0.04, 0x6a5240)] },
    { leaf: 2, ...flame(9.2, 0.92, 130, [0.4, 0.68], [0.62, 1.1], 11), wood: [limb(0, 0, 0, 0, 1.2, 0, 0.13, 0.1, 0x5b4a3a)] },
    { leaf: 2, ...fronds(6.9, 44, 6, 13), wood: [limb(0, 0, 0, 0, 6.4, 0, 0.3, 0.24, 0x6b5a45), limb(0, 6.3, 0, 0, 7.05, 0, 0.36, 0.2, 0x5d4a30)] },
    { leaf: 1, ...(bare ? crown(tall, [190, 24], [0.5, 1.1], 15, { pick: 0.5, pull: 1, hues: [[55, BROWN], [90, OCHRE], [100, PALE]], twigs: { boughs: 5, twigs: 4, rare: 7, bark: TWIG } }) : crown(tall, [400, 46], [0.52, 1.14], 15, { pick: 0.5, pull: 1.2 })), wood: [limb(0, 0, 0, 0.12, 4.2, 0.05, 0.24, 0.17, 0x6d6353), limb(0.12, 4.1, 0.05, 0, 7.4, 0, 0.15, 0.07, 0x6d6353), limb(0.12, 4.1, 0.05, 1.4, 6.2, 0.5, 0.11, 0.05, 0x6d6353), limb(0.12, 4.1, 0.05, -1.3, 6.4, 0.6, 0.11, 0.05, 0x6d6353), limb(0.12, 4.1, 0.05, 0.2, 6.1, -1.4, 0.1, 0.05, 0x6d6353)] },
    { leaf: 1, ...crown(bush, [90, 16], [0.26, 0.47], 17, { pick: 1, pull: 1, fruit: [34, 0], ripe: [0.9, 0.36, 0.46], thick: 0.032 }) }, // its stems are never seen
    // laurel, holm oak and whatever else has grown together: leaves from the ground up, for the edges of old gardens
    { leaf: 1, ...crown(thick, [330, 40], [0.62, 1.58], 19, { pick: 0.7, pull: 0.8 }) },
    // privet: evergreen, dense and dark, cut so that one can walk below it
    privet ? { leaf: 1, ...crown(green, [330, 38], [0.42, 0.92], 29, { pick: 0.4, pull: 0.9, hues: [[100, DARK]] }), wood: [limb(0, 0, 0, 0.05, 2.5, 0.03, 0.15, 0.11, 0x6a6156), limb(0.05, 2.4, 0.03, 0.8, 4, 0.4, 0.08, 0.03, 0x6a6156), limb(0.05, 2.4, 0.03, -0.75, 4.1, -0.4, 0.08, 0.03, 0x6a6156), limb(0.05, 2.4, 0.03, 0, 5, 0, 0.08, 0.03, 0x6a6156)] } :
    // the Washington palms of the National Garden, planted in 1842 and over twenty metres tall by now
    { leaf: 2, ...fan(21, 46, 21), wood: [limb(0, 0, 0, 0.1, 9, 0.05, 0.38, 0.23, 0x6f5f4c), limb(0.1, 9, 0.05, 0, 20.6, 0, 0.23, 0.16, 0x75644f), limb(0, 18.3, 0, 0, 20.5, 0, 0.42, 0.6, 0x8a7550)] },
  ].map((t) => ({
    ...t,
    wood: t.wood && mergeGeometries(t.wood.map((g) => {
      if (!g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count * 3 }, (_, i) => [0.075, 0.055, 0.038][i % 3]), 3)); // soil
      return g.index ? g.toNonIndexed() : g;
    })),
  }));
}

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** White in every corner: it is the material that has the colour. */
const plain = (g) => g.setAttribute('color', new THREE.Uint8BufferAttribute(new Uint8Array(g.attributes.position.count * 3).fill(255), 3, true));

/** Lamp: arm reaches along +x over the road. */
/** A tube through some points [along, up], with a radius at each. flat: how much thinner it is across the arm of a traffic light, which is drawn out to its length. */
const tube = (points, sides, flat = 0) => mergeGeometries(points.slice(1).map(([x1, y1, r1], k) => {
  const [x0, y0, r0] = points[k], g = new THREE.CylinderGeometry(r1, r0, Math.hypot(x1 - x0, y1 - y0) * 1.03, sides, 1, true).rotateZ(Math.atan2(x0 - x1, y1 - y0)), p = g.attributes.position;
  if (flat) for (let i = 0; i < p.count; i++) { const t = p.getY(i) * (y1 - y0) + p.getX(i) * (x1 - x0) > 0 ? 1 : -1, x = (t * (x1 - x0)) / 2; p.setX(i, x + (p.getX(i) - x) * flat); }
  return g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
}));

/** bent: pipes that bend over the road, as they are in Thessaloniki, and not an arm on a post. */
export function lampGeometry(bent = false) {
  if (bent) {
    const pole = tube([[0, 0, 0.085], [0, 6.25, 0.055], [0.1, 6.7, 0.05], [0.42, 7.02, 0.045], [0.9, 7.17, 0.04], [1.6, 7.22, 0.035]], 7), short = tube([[0, 6.4, 0.04], [-0.12, 6.75, 0.036], [-0.4, 6.95, 0.032]], 5);
    return { metal: plain(mergeGeometries([pole, short, box(0.66, 0.07, 0.2, 1.8, 7.21, 0)])), head: box(0.5, 0.03, 0.16, 1.82, 7.165, 0) };
  }
  const pole = new THREE.CylinderGeometry(0.05, 0.085, 7, 8).translate(0, 3.5, 0);
  const arm = new THREE.CylinderGeometry(0.035, 0.045, 1.7, 6).rotateZ(-Math.PI / 2 + 0.16).translate(0.8, 7.1, 0);
  return { metal: plain(mergeGeometries([pole, arm, box(0.62, 0.1, 0.24, 1.8, 7.22, 0)])), head: box(0.5, 0.03, 0.18, 1.8, 7.155, 0) };
}

/** The same light on the wall of a narrow street, clear of the balconies. */
export function bracketGeometry() {
  const arm = new THREE.CylinderGeometry(0.026, 0.034, 1.62, 6).rotateZ(-Math.PI / 2 + 0.14).translate(0.8, 5.62, 0);
  return { metal: plain(mergeGeometries([arm, box(0.03, 0.34, 0.12, 0.015, 5.5, 0), box(0.5, 0.09, 0.2, 1.72, 5.74, 0)])), head: box(0.4, 0.03, 0.15, 1.72, 5.68, 0) };
}

/** Traffic lights facing +x (towards arriving drivers), in the grey and dark green of Athens. The arm reaches one metre along +z and is
    stretched to its length; the head on it is the same as the one on the post, `lift` metres higher. */
export function signalGeometry(bent = false) {
  const coloured = (g, colour) => {
    const c = new THREE.Color(colour);
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    return g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  };
  const GREEN = 0x1d3a30, BLACK = 0x0d1110, Y = [3.25, 2.95, 2.65], X = 0.2;
  // a hood over every light: open at the bottom, and seen from inside as well
  const hood = (y) => {
    const g = new THREE.CylinderGeometry(0.142, 0.142, 0.2, 10, 1, true, -Math.PI * 0.72, Math.PI * 1.44).rotateZ(-Math.PI / 2).toNonIndexed(), inner = g.clone();
    for (const a of Object.values(inner.attributes)) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) {
      const p = i * a.itemSize + k, q = (i + 2) * a.itemSize + k, v = a.array[p];
      (a.array[p] = a.array[q]), (a.array[q] = v);
    }
    for (let i = 0; i < inner.attributes.normal.array.length; i++) inner.attributes.normal.array[i] *= -1;
    return [coloured(g.translate(X + 0.2, y, 0), GREEN), coloured(inner.translate(X + 0.2, y, 0), BLACK)];
  };
  const lens = (y) => new THREE.CircleGeometry(0.125, 16).rotateY(Math.PI / 2).translate(X + 0.108, y, 0);
  return {
    post: plain(mergeGeometries([new THREE.CylinderGeometry(0.052, 0.06, 3.48, 8).translate(0, 1.74, 0), new THREE.CylinderGeometry(0.085, 0.1, 0.3, 8).translate(0, 0.15, 0)])),
    mast: plain(mergeGeometries([bent ? new THREE.CylinderGeometry(0.075, 0.1, 4.75, 8).translate(0, 2.375, 0) : new THREE.CylinderGeometry(0.075, 0.105, 5.9, 8).translate(0, 2.95, 0), new THREE.CylinderGeometry(0.13, 0.15, 0.35, 8).translate(0, 0.17, 0)])),
    arm: plain(bent
      ? tube([[0, 4.7, 0.075], [0.022, 5.1, 0.072], [0.085, 5.42, 0.07], [0.19, 5.64, 0.066], [0.32, 5.72, 0.062], [1, 5.72, 0.048]], 7, 0.22).rotateY(-Math.PI / 2)
      : new THREE.CylinderGeometry(0.045, 0.065, 1, 7).rotateX(Math.PI / 2).translate(0, 5.72, 0.5)),
    head: mergeGeometries([
      coloured(box(0.18, 0.94, 0.33, X, 2.95, 0), GREEN), coloured(box(0.01, 0.9, 0.29, X + 0.093, 2.95, 0), BLACK),
      ...[2.52, 3.38].map((y) => coloured(box(X, 0.05, 0.06, X / 2, y, 0), 0x5f6568)), ...Y.flatMap(hood),
    ]),
    lens: Y.map(lens),
    lift: 5.72 - 3.38,
  };
}

/** A scooter some way down the street: the same outline and colours in a hundred triangles. */
export function distantScooter() {
  const parts = [
    ...[-0.62, 0.62].map((x) => [new THREE.CylinderGeometry(0.25, 0.25, 0.1, 7).rotateX(Math.PI / 2).translate(x, 0.25, 0), 0x17181a]),
    [box(0.16, 0.6, 0.3, 0.46, 0.7, 0), 0xffffff], [box(0.46, 0.07, 0.3, 0.12, 0.33, 0), 0x17181a],
    [new THREE.SphereGeometry(1, 5, 3).scale(0.47, 0.2, 0.17).translate(-0.42, 0.55, 0), 0xffffff], [box(0.7, 0.09, 0.25, -0.27, 0.77, 0), 0x17181a],
    [box(0.04, 0.04, 0.64, 0.36, 1.04, 0), 0x17181a], [box(0.34, 0.27, 0.36, -0.8, 0.98, 0), 0x17181a],
  ];
  return mergeGeometries(parts.map(([g, colour]) => {
    g = g.toNonIndexed();
    g.deleteAttribute('uv');
    const c = new THREE.Color(colour);
    return g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  }));
}

/** Tombs, their heads along +x: a slab with a cross, a slab with a headstone, a column on a pedestal, a small temple (see tools/cemetery.mjs). `lite`: what is left of them from thirty metres. */
export function tombGeometry(kind, lite = false) {
  const p = [], n = [], c = [], col = new THREE.Color();
  const face = (q, colour) => {
    const [A, B, C] = q.map((v) => new THREE.Vector3(...v)), m = B.clone().sub(A).cross(C.clone().sub(A)).normalize();
    col.set(colour);
    for (const i of q.length > 3 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) p.push(...q[i]), n.push(m.x, m.y, m.z), c.push(col.r, col.g, col.b);
  };
  /** Never seen from below. */
  const block = (x0, x1, y0, y1, w, colour = 0xffffff, z = 0) => {
    const a = z - w / 2, b = z + w / 2;
    face([[x0, y1, b], [x1, y1, b], [x1, y1, a], [x0, y1, a]], colour);
    face([[x0, y0, b], [x1, y0, b], [x1, y1, b], [x0, y1, b]], colour), face([[x1, y0, a], [x0, y0, a], [x0, y1, a], [x1, y1, a]], colour);
    face([[x1, y0, b], [x1, y0, a], [x1, y1, a], [x1, y1, b]], colour), face([[x0, y0, a], [x0, y0, b], [x0, y1, b], [x0, y1, a]], colour);
  };
  const GREY = 0xb9b5ab, EARTH = 0x6b5c48, IRON = 0x2b2b29;
  if (kind < 2) {
    block(-1, 1, -0.4, 0.34, 0.96);
    if (!lite) {
      block(-0.86, 0.5, 0.34, 0.352, 0.7, kind ? GREY : EARTH);
      // what the living bring: a vase of flowers and an oil lamp
      block(-0.62, -0.5, 0.35, 0.56, 0.12, GREY, 0.2), block(-0.68, -0.44, 0.56, 0.74, 0.24, kind ? 0xb8485a : 0xd9c65a, 0.2);
      block(0.28, 0.42, 0.34, 0.6, 0.14, IRON, -0.26);
    }
  }
  if (kind === 0) {
    block(0.62, 0.98, 0.3, 0.72, 0.6);
    if (lite) for (const x of [0.76, 0.84]) for (const [z, h, y] of [[0.06, 1.72, 0.7], [0.33, 1.42, 1.28]]) face(x > 0.8 ? [[x, y, z], [x, y, -z], [x, h, -z], [x, h, z]] : [[x, y, -z], [x, y, z], [x, h, z], [x, h, -z]], 0xffffff);
    else block(0.74, 0.86, 0.72, 1.72, 0.13), block(0.745, 0.855, 1.28, 1.41, 0.66);
  } else if (kind === 1) {
    block(0.74, 0.94, 0.3, 1.34, 0.78);
    if (!lite) block(0.68, 0.98, 1.34, 1.44, 0.9), block(0.72, 0.75, 0.62, 1.1, 0.5, GREY);
  } else if (kind === 2) {
    block(-0.95, 0.95, -0.4, 0.3, 1.5), block(-0.45, 0.45, 0.3, 1.45, 0.9), block(-0.55, 0.55, 1.45, 1.6, 1.1);
    const ring = Array.from({ length: 7 }, (_, i) => [Math.cos(i * 1.0472), Math.sin(i * 1.0472)]), turn = (r0, y0, r1, y1) => { for (let i = 0; i < 6; i++) { const [a, b] = [ring[i], ring[i + 1]]; face([[b[0] * r0, y0, b[1] * r0], [a[0] * r0, y0, a[1] * r0], [a[0] * r1, y1, a[1] * r1], [b[0] * r1, y1, b[1] * r1]], 0xffffff); } };
    turn(0.24, 1.6, 0.18, 3), turn(0.1, 3, 0.26, 3.3), turn(0.26, 3.3, 0.02, 3.62);
  } else if (kind === 3) {
    block(-2.1, 2.1, -0.6, 0.32, 3.4), block(-1.1, 1.8, 0.32, 3, 2.7), block(-1.13, -1.05, 0.32, 2.3, 0.95, 0x3b463e);
    for (const z of [-1.15, 1.15]) block(-1.95, -1.68, 0.32, 3, 0.27, 0xffffff, z);
    block(-2.05, 1.95, 3, 3.42, 3.1);
    const e = 1.72, y = 3.42, t = 4.35;
    face([[-2.15, y, e], [2.05, y, e], [2.05, t, 0], [-2.15, t, 0]], 0xf1eee6), face([[2.05, y, -e], [-2.15, y, -e], [-2.15, t, 0], [2.05, t, 0]], 0xf1eee6);
    face([[-2.15, y, -e], [-2.15, y, e], [-2.15, t, 0]], 0xffffff), face([[2.05, y, e], [2.05, y, -e], [2.05, t, 0]], 0xffffff);
    block(-0.08, 0.08, t, t + 0.75, 0.08, GREY), block(-0.07, 0.07, t + 0.42, t + 0.52, 0.42, GREY);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, a] of [['position', p], ['normal', n], ['color', c]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, 3));
  return g;
}
