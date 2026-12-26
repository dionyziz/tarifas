// Builds the landmarks that OpenStreetMap describes part by part: prisms with colours and shaped roofs.
import * as THREE from 'three';
import earcut from 'earcut';
import { LOOK } from '#look';
import { early, load } from '../files.js';
import { fit, spent } from './photo.js';
import { mirrored } from './round.js';
import { STONE } from './grain.js';
import { LEAN, PLATES, SMALL } from '../level.js';
import { ladder, once } from './lean.js';
import { gently, inSteps } from '../breathe.js';
import { casts, CLOSE, MIDDLE } from './rings.js';

const linear = new Float32Array(256).map((_, i) => Math.round(255 * Math.min(1, new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r)));

/** One bench for all buildings: numbers go straight into arrays of the card's kind, and each building takes a copy of its part. Half the time of ordinary arrays. */
let room = 1 << 16, P = new Float32Array(room * 3), N = new Int8Array(room * 4), C = new Uint8Array(room * 4), W = new Float32Array(room * 3);
function widen() {
  const more = (a) => { const b = new a.constructor(a.length * 2); b.set(a); return b; };
  (room *= 2), (P = more(P)), (N = more(N)), (C = more(C)), (W = more(W));
}
class Solid {
  constructor() {
    this.size = 0; // corners so far
    this.flood = 255; // how brightly it is lit up at night
    this.own = 0;
  }
  /** w: [bays along, floors up, pattern] for walls; the pattern of `own` for everything else. */
  vert(q, n, c, w) {
    if (this.size === room) widen();
    const k = this.size++, i = k * 3, j = k * 4;
    (P[i] = q[0]), (P[i + 1] = q[1]), (P[i + 2] = q[2]);
    (N[j] = n[0] * 127), (N[j + 1] = n[1] * 127), (N[j + 2] = n[2] * 127), (N[j + 3] = 0);
    (C[j] = linear[c >> 16]), (C[j + 1] = linear[(c >> 8) & 255]), (C[j + 2] = linear[c & 255]), (C[j + 3] = this.flood);
    (W[i] = w ? w[0] : 0), (W[i + 1] = w ? w[1] : 0), (W[i + 2] = w ? w[2] : this.own);
  }
  /** Triangle facing its normals, whichever way round the corners come. */
  tri(a, b, c, na, nb, nc, col, wa, wb, wc) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const f = (uy * vz - uz * vy) * na[0] + (uz * vx - ux * vz) * na[1] + (ux * vy - uy * vx) * na[2];
    this.vert(a, na, col, wa);
    if (f >= 0) this.vert(b, nb, col, wb), this.vert(c, nc, col, wc);
    else this.vert(c, nc, col, wc), this.vert(b, nb, col, wb);
  }
  flat(rings, y, up, col) {
    const flat = rings.flat(2), holes = [];
    let k = 0;
    for (const r of rings.slice(0, -1)) holes.push((k += r.length));
    const id = earcut(flat, holes.length ? holes : null), n = [0, up, 0], at = (i) => [flat[i * 2], y, flat[i * 2 + 1]];
    for (let i = 0; i < id.length; i += 3) this.tri(at(id[i]), at(id[i + 1]), at(id[i + 2]), n, n, n, col);
  }
}

/** The part of a ring where lo <= v <= hi. */
function strip(ring, val, lo, hi) {
  for (const [lim, s] of [[lo, 1], [hi, -1]]) {
    const out = [];
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], da = (val(a) - lim) * s, db = (val(b) - lim) * s;
      if (da >= 0) out.push(a);
      if (da * db < 0) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    });
    ring = out;
    if (ring.length < 3) return ring;
  }
  return ring;
}

const PROFILE = {
  1: [(t) => 1 - Math.abs(2 * t - 1), [0.5]],
  3: [(t) => 1 - t, []],
  4: [(t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)), [0.03, 0.12, 0.26, 0.5, 0.74, 0.88, 0.97]],
  7: [(t) => Math.sqrt(Math.max(0, 1 - t * t)), [0.4, 0.7, 0.88, 0.97]],
};

/** A skin over cross-sections, each a list of as many points [x, y, z] round it: the bodies and wings of aeroplanes, the bars of a crane, heaps of earth. smooth: round, not in facets.
    cols: a colour for each of its sides, or one for all. seen: the sides with windows in them, see `look` below. */
function skin(S, sections, smooth, cols, seen, [kind, bay, , , , lit]) {
  const R = sections.map((f) => Array.from({ length: f.length / 3 }, (_, i) => [f[i * 3] / 100, f[i * 3 + 1] / 100, f[i * 3 + 2] / 100])), n = R[0].length, mid = R.map((r) => [0, 1, 2].map((c) => r.reduce((s, p) => s + p[c], 0) / n));
  const sum = R.map((r) => r.map(() => [0, 0, 0])), way = [], unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); }, less = (a, b) => a.map((v, c) => v - b[c]), at = (k) => (k + 1) % n, col = (k) => cols[k] ?? cols;
  for (let i = 1; i < R.length; i++) for (let k = 0; k < n; k++) {
    const [a, b, c, d] = [R[i - 1][k], R[i - 1][at(k)], R[i][at(k)], R[i][k]], u = less(c, a), v = less(d, b), out = less(a.map((_, e) => (a[e] + b[e] + c[e] + d[e]) / 4), mid[i].map((m, e) => (m + mid[i - 1][e]) / 2));
    let w = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    if (w[0] * out[0] + w[1] * out[1] + w[2] * out[2] < 0) w = w.map((c) => -c);
    way.push(w);
    for (const p of [sum[i - 1][k], sum[i - 1][at(k)], sum[i][at(k)], sum[i][k]]) for (let e = 0; e < 3; e++) p[e] += w[e];
  }
  const N = smooth ? sum.map((r) => r.map(unit)) : null;
  let from = 0;
  for (let i = 1; i < R.length; i++) {
    const far = from + Math.hypot(...less(mid[i], mid[i - 1])) / (bay / 100);
    for (let k = 0; k < n; k++) {
      const [a, b, c, d] = [R[i - 1][k], R[i - 1][at(k)], R[i][at(k)], R[i][k]], w = way[(i - 1) * n + k], [na, nb, nc, nd] = N ? [N[i - 1][k], N[i - 1][at(k)], N[i][at(k)], N[i][k]] : [w, w, w, w], up = a[1] > b[1] ? 1 : 0;
      const g = seen.includes(k) ? [[from, up], [from, 1 - up], [far, 1 - up], [far, up]].map((q) => [...q, kind + 0.05 + (lit / 100) * 0.9]) : [];
      S.tri(a, b, c, na, nb, nc, col(k), g[0], g[1], g[2]), S.tri(a, c, d, na, nc, nd, col(k), g[0], g[2], g[3]);
    }
    from = far;
  }
  if (n > 4) for (const [r, m, other] of [[R[0], mid[0], mid[1]], [R.at(-1), mid.at(-1), mid.at(-2)]]) { const w = unit(less(m, other)); for (let k = 0; k < n; k++) S.tri(m, r[k], r[at(k)], w, w, w, col(k)); }
}
const SKIN = 9, WHOLE = 2; // instead of one of the roofs; and one of its marks: it keeps all its bars, however far away

function part(S, [min, top, shape, rh, dir, across, wall, roof, flat, look], win) {
  // site.mjs says what is drawn on the walls: pattern, bay, floor, first floor's height, floodlight, share of lit windows
  // (and for a slanting bar: how much higher its far end lies)
  const [kind, bay, floor, from, flood, lit, skew = 0] = look || [];
  S.flood = look ? Math.min(255, Math.round(flood * 2.55)) : 255;
  S.own = look ? 12.05 : 0;
  if (shape === SKIN) return skin(S, flat, across & 1, wall, roof, look);
  let y0 = min / 100;
  const y1 = top / 100, eave = (top - rh) / 100, rings = flat.map((f) => Array.from({ length: f.length / 2 }, (_, i) => [f[i * 2] / 100, f[i * 2 + 1] / 100]));
  if (y0 < 0.4) y0 -= 3; // foundations, where the ground falls away
  const outer = rings[0];
  let high = () => 0, breaks = [], val = null;
  if (PROFILE[shape] || skew) {
    let d;
    if (dir >= 0) d = [Math.sin((dir * Math.PI) / 180), -Math.cos((dir * Math.PI) / 180)];
    else {
      let best = 1e18;
      outer.forEach((a, i) => {
        const b = outer[(i + 1) % outer.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l < 0.05) return;
        const e = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], u = outer.map((p) => p[0] * e[0] + p[1] * e[1]), v = outer.map((p) => p[0] * -e[1] + p[1] * e[0]);
        const U = Math.max(...u) - Math.min(...u), V = Math.max(...v) - Math.min(...v);
        if (U * V < best - 1e-6) (best = U * V), (d = U > V !== !!across ? [-e[1], e[0]] : e);
      });
    }
    const v = outer.map((p) => p[0] * d[0] + p[1] * d[1]), lo = Math.min(...v), span = Math.max(...v) - lo || 1, [f, b] = PROFILE[shape] || [(t) => t, []];
    val = (p) => (p[0] * d[0] + p[1] * d[1] - lo) / span;
    high = (p) => (f(Math.min(1, Math.max(0, val(p)))) * (skew || rh)) / 100;
    breaks = b;
  }
  // walls, following the roof line; round columns get smooth shading
  for (const ring of rings) {
    const n = ring.length, nor = ring.map((a, i) => {
      const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l, l];
    });
    const mix = (a, b) => {
      if (a[0] * b[0] + a[2] * b[2] < 0.8) return null;
      const x = a[0] + b[0], z = a[2] + b[2], l = Math.hypot(x, z);
      return [x / l, 0, z / l];
    };
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n], N = nor[i], na = mix(nor[(i + n - 1) % n], N) || N, nb = mix(N, nor[(i + 1) % n]) || N;
      const cuts = [0, 1];
      if (val) for (const k of breaks) {
        const va = val(a), vb = val(b);
        if ((va - k) * (vb - k) < 0) cuts.push((k - va) / (vb - va));
      }
      cuts.sort((p, q) => p - q);
      // no window on a wall too narrow for one
      const panes = look ? (kind > 12 && N[3] < bay / 230 ? 12.05 : kind + 0.05 + (lit / 100) * 0.9) : win && N[3] > 3.2 && eave - Math.max(y0, 0) > 3 ? win : 0, bays = Math.max(1, Math.round(N[3] / (look ? bay / 100 : win === 2 ? 4.5 : 3.7)));
      for (let k = 1; k < cuts.length; k++) {
        const P = [cuts[k - 1], cuts[k]].map((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        const [A, B] = P, ya = eave + high(A), yb = eave + high(B), w = (t, y) => [t * bays, look ? ((y * 100 - from) / floor) : y, panes];
        const A0 = [A[0], skew ? y0 + high(A) : y0, A[1]], B0 = [B[0], skew ? y0 + high(B) : y0, B[1]], A1 = [A[0], ya, A[1]], B1 = [B[0], yb, B[1]];
        const [ta, tb] = [cuts[k - 1], cuts[k]], [ma, mb] = [ta === 0 ? na : N, tb === 1 ? nb : N];
        if (yb > B0[1]) S.tri(A0, B0, B1, ma, mb, mb, wall, w(ta, y0), w(tb, y0), w(tb, yb));
        if (ya > A0[1]) S.tri(A0, B1, A1, ma, mb, ma, wall, w(ta, y0), w(tb, yb), w(ta, ya));
      }
    }
  }
  if (min > 50 && !skew) S.flat(rings, y0, -1, wall);
  else if (min > 50) {
    const id = earcut(outer.flat()), n = [0, -1, 0], at = (i) => [outer[i][0], y0 + high(outer[i]), outer[i][1]];
    for (let i = 0; i < id.length; i += 3) S.tri(at(id[i]), at(id[i + 1]), at(id[i + 2]), n, n, n, wall);
  }
  if (shape === 0 && !skew) return S.flat(rings, y1, 1, roof);
  const face = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(...n) * (n[1] < 0 ? -1 : 1);
    if (Math.abs(l) < 1e-7) return;
    n = n.map((q) => q / l);
    S.tri(a, b, c, n, n, n, roof);
  };
  if (val) {
    const cut = [0, ...breaks, 1];
    for (let k = 1; k < cut.length; k++) {
      const r = strip(outer, val, cut[k - 1] - (k === 1 ? 1 : 0), cut[k] + (k === cut.length - 1 ? 1 : 0));
      if (r.length < 3) continue;
      const id = earcut(r.flat()), at = (i) => [r[i][0], eave + high(r[i]), r[i][1]];
      for (let i = 0; i < id.length; i += 3) face(at(id[i]), at(id[i + 1]), at(id[i + 2]));
    }
    return;
  }
  const x0 = Math.min(...outer.map((p) => p[0])), x1 = Math.max(...outer.map((p) => p[0])), z0 = Math.min(...outer.map((p) => p[1])), z1 = Math.max(...outer.map((p) => p[1]));
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, R = rh / 100;
  if (shape === 5) {
    const M = 8, at = (p, k) => {
      const t = (k / M) * (Math.PI / 2), c = Math.cos(t), dx = p[0] - mx, dz = p[1] - mz, l = Math.hypot(dx, dz) || 1;
      return [[mx + dx * c, eave + R * Math.sin(t), mz + dz * c], [(dx / l) * c, Math.sin(t), (dz / l) * c]];
    };
    outer.forEach((a, i) => {
      const b = outer[(i + 1) % outer.length];
      for (let k = 0; k < M; k++) {
        const [p, np] = at(a, k), [q, nq] = at(b, k), [r, nr] = at(b, k + 1), [s, ns] = at(a, k + 1);
        S.tri(p, q, r, np, nq, nr, roof);
        if (k < M - 1) S.tri(p, r, s, np, nr, ns, roof);
      }
    });
    return;
  }
  // hipped roofs on four-sided plans keep a ridge; anything else rises to a point
  if (shape === 2 && outer.length === 4) {
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), q = d(outer[0], outer[1]) >= d(outer[1], outer[2]) ? outer : [...outer.slice(1), outer[0]];
    const L = d(q[0], q[1]), W = d(q[1], q[2]), k = Math.min(0.5, W / 2 / L), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const e0 = mid(q[3], q[0]), e1 = mid(q[1], q[2]), r0 = [lerp(e0[0], e1[0], k), y1, lerp(e0[1], e1[1], k)], r1 = [lerp(e0[0], e1[0], 1 - k), y1, lerp(e0[1], e1[1], 1 - k)];
    const Q = q.map((p) => [p[0], eave, p[1]]);
    face(Q[0], Q[1], r1), face(Q[0], r1, r0), face(Q[1], Q[2], r1), face(Q[2], Q[3], r0), face(Q[2], r0, r1), face(Q[3], Q[0], r0);
    return;
  }
  outer.forEach((a, i) => {
    const b = outer[(i + 1) % outer.length];
    face([a[0], eave, a[1]], [b[0], eave, b[1]], [mx, y1, mz]);
  });
}
const lerp = (a, b, t) => a + (b - a) * t;

/** The names on the famous buildings: one picture with all the words, one small quad each. */
function lettering(signs, mats) {
  const W = 2048, R = 96, rows = [], can = document.createElement('canvas'), g = can.getContext('2d'), font = (s) => (s ? '600 66px Georgia, "Times New Roman", serif' : '700 66px "Helvetica Neue", Arial, sans-serif'), seen = new Map();
  let x = 0, y = 0;
  for (const [, s] of signs) {
    const key = s[0] + s[6] + s[8];
    if (seen.has(key)) continue;
    g.font = font(s[8]);
    const w = Math.min(W, Math.ceil(g.measureText(s[0]).width) + 24);
    if (x + w > W) (x = 0), (y += R);
    seen.set(key, [x, y, w]);
    rows.push([s, x, y, w]);
    x += w;
  }
  const tall = 2 ** Math.ceil(Math.log2(y + R)); // kept, because fit() below may empty the canvas
  can.width = W;
  can.height = tall;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [s, u, v, w] of rows) {
    const c = '#' + s[6].toString(16).padStart(6, '0');
    // the colour reaches past the letters, so that they do not get a dark rim in the distance. alphaTest below leaves it out, or white letters stand in a pale box at night
    g.fillStyle = c + '03';
    g.fillRect(u, v, w, R);
    g.fillStyle = c;
    g.font = font(s[8]);
    g.fillText(s[0], u + w / 2, v + R / 2 + 4, W - 24);
  }
  const map = spent(new THREE.CanvasTexture(fit(can)));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const p = [], n = [], uv = [], glow = [], idx = [];
  for (const [L, s] of signs) {
    const [u, v, w] = seen.get(s[0] + s[6] + s[8]), c = Math.cos(s[4] / 1000), d = Math.sin(s[4] / 1000), h = (s[5] / 100) * (R / 66), half = (h * w) / R / 2, i = p.length / 3;
    for (const [a, b] of [[-1, -0.5], [1, -0.5], [1, 0.5], [-1, 0.5]]) {
      p.push(L.x + s[1] / 100 + d * a * half, L.y + s[2] / 100 + b * h, L.z + s[3] / 100 - c * a * half);
      n.push(c, 0, d);
      uv.push((u + ((a + 1) / 2) * w) / W, 1 - (v + (0.5 - b) * R) / tall);
      glow.push(s[7]);
    }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, mats.thin({ map, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, { shine: 1 }));
  m.name = 'lettering';
  m.receiveShadow = true;
  return m;
}

/** The wall kind SHOP of tools/site.mjs, only where a city has it (LOOK.windows): the others need not wait for a longer shader. A machine that has lost its graphics just after a start gets a plain pane: this goes with the first part that it gives up (PARTS in level.js). */
const PANE = `} else if (kind > 16.5) {
            inW = (1. - smoothstep(.46, .46 + w.x, abs(f.x - .5))) * smoothstep(.08, .1, f.y); inW = mix(inW, .85, far); diffuseColor.rgb = mix(vec3(.1, .095, .09), vec3(.3, .26, .2), inW); fShop = vec3(.3, .24, .16) * inW;
          `;
const SHOPS = !LOOK.windows ? '' : !PLATES ? PANE : `} else if (kind > 16.5) { // a shop window that one looks into, in metres: shelves at the back, things on show in front, lamps on all day; three panes to a shop
            vec3 N = normalize(vNo), T = vec3(-N.z, 0., N.x), V = -vViewPosition * mat3(viewMatrix);
            float al = dot(vM, T);
            vec2 m = vec2(length(vec2(dFdx(al), dFdy(al))), length(vec2(dFdx(vM.y), dFdy(vM.y)))) / (vec2(length(vec2(dFdx(vW.x), dFdy(vW.x))), length(vec2(dFdx(vW.y), dFdy(vW.y)))) + 1e-7);
            vec2 into = vec2(dot(V, T), V.y) / max(.12 * length(V), -dot(V, N)), p = vec2(f.x - .5, f.y) * m;
            float px = max(w.x * m.x, w.y * m.y), shop = floor(al - (vW.x - 3. * floor(vW.x / 3.) - 1.5) * m.x + .5), look = cellHash(vec2(shop, 3.7)), blur = smoothstep(.08, .3, px);
            vec3 paint = mix(vec3(.74, .69, .6), .45 + .35 * cos(6.283 * (cellHash(vec2(shop, 1.3)) + vec3(0., .33, .67))), .16);
            vec2 r = p + into * 2.3; // where one's look meets the back of the shop
            vec3 back = paint * mix(.62, .95, clamp(r.y / m.y, 0., 1.));
            if (r.y > m.y) { // the ceiling, with a row of lamps
              float t = (m.y - p.y) / max(into.y, 1e-3), l = length(vec2(fract((al + into.x * t) / 1.1) - .5, (t - 1.3) / 1.1));
              back = mix(vec3(.62, .59, .54), vec3(2.6, 2.3, 1.8), 1. - smoothstep(.1, .1 + px * 2., l));
            } else if (r.y < 0.) back = paint * vec3(.42, .38, .34);
            else {
              vec2 s = vec2((al + into.x * 2.3) / mix(.24, .5, look), r.y / mix(.62, .4, look)), id = floor(s), g = fract(s);
              float what = cellHash(id + shop), thing = step(abs(g.x - .5), .3 + .16 * what) * step(g.y, .4 + .45 * cellHash(id + shop + 5.1)) * step(r.y, 2.3) * step(.12, what);
              vec3 ware = mix(vec3(.62, .56, .48), .5 + .42 * cos(6.283 * (what * 3.1 + look + vec3(0., .33, .67))), .34) * (.4 + .75 * cellHash(id + 2.2));
              float board = step(.9, g.y) * step(r.y, 2.5);
              if (look > .6) { // clothes on a rail
                float n = (al + into.x * 2.) / .13, c = cellHash(vec2(floor(n), shop));
                thing = step(.05, abs(fract(n) - .5) * -1. + .5) * step(.62 + .35 * c, r.y) * step(r.y, 1.72) * step(.35, cellHash(vec2(floor(n / 9.), shop)));
                board = step(abs(r.y - 1.78), .02), ware = mix(vec3(.5, .46, .42), .5 + .42 * cos(6.283 * (floor(c * 5.) * .21 + look + vec3(0., .33, .67))), .3) * (.2 + 1.1 * cellHash(vec2(floor(n), 4.4)));
              }
              back = mix(back, mix(ware, vec3(.2, .15, .11), board), max(thing, board) * (1. - blur));
              back = mix(back, paint * .72, blur * step(r.y, 2.3));
            }
            vec2 q = p + into * .5; // what stands right behind the glass, on a low step
            float at = (al + into.x * .5) / .72, who = cellHash(vec2(floor(at), shop)), tall = .5 + .95 * who, wide = mix(.34, .13, step(.62, who));
            float shown = step(.3, who) * (1. - smoothstep(wide, wide + px * 1.4, abs(fract(at) - .5))) * (1. - smoothstep(tall, tall + px, q.y));
            back = mix(back, mix(vec3(.6, .55, .5), .5 + .4 * cos(6.283 * (who * 5. + look + vec3(0., .33, .67))), .3) * (.45 + .4 * smoothstep(0., 1.4, q.y)), shown * (1. - blur * .6));
            back = mix(back, paint * .5, 1. - step(.34, q.y));
            edge = vW.y < 0. ? 1. : max(1. - smoothstep(.035, .035 + px, m.x * .5 - abs(p.x)), max(1. - smoothstep(.1, .1 + px, p.y), 1. - smoothstep(.03, .03 + px, min(abs(p.y - 2.35), m.y - p.y))));
            inW = 1. - edge;
            float lamp = mix(.75, 1.15, cellHash(vec2(shop, 8.8))) * step(cellHash(vec2(shop, 6.1)), some);
            diffuseColor.rgb = mix(mix(vec3(.07, .065, .06), vec3(.33, .32, .3), step(.5, look)), back * .5, inW);
            fShop = back * vec3(1., .86, .66) * inW * mix(.05, 1., lamp);
            fLit = 0.; inW *= .45; // panes in the shade of an arcade mirror no sky
          `;
const stone = (mats) => mats.lit('landmark', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 wall; varying vec3 vW; varying vec3 vM; varying vec3 vNo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = position; vW = wall; vNo = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tNoise; uniform float uNight, uWet; varying vec3 vW; varying vec3 vM; varying vec3 vNo; float fPane, fLit;' + (SHOPS && ' vec3 fShop;') + '\nfloat cellHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n// how far p is outside an opening (half width, sill, top): a rectangle, or an arch springing from the top\nfloat hole(vec2 p, vec3 o, float square) { return square < .5 && p.y > o.z ? length(p - vec2(0., o.z)) - o.x : max(abs(p.x) - o.x, max(o.y - p.y, square * (p.y - o.z))); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        fPane = 0.; fLit = 1.;${SHOPS && ' fShop = vec3(0.);'}
        // marble and plaster are never paper white
        diffuseColor.rgb *= vW.z > 3.5 ? vec3(.82, .805, .775) : vec3(.80, .765, .70);
        vec2 q = abs(vNo.y) > .6 ? vM.xz : vec2(vM.x + vM.z, vM.y);
        vec3 n1 = texture2D(tNoise, q * .06).rgb, n2 = texture2D(tNoise, vec2(q.x * .4, q.y * .03)).rgb;
        diffuseColor.rgb *= mix(vec3(.80, .75, .68), vec3(1.06), smoothstep(.22, .72, n1.r * .6 + n1.b * .4)) * (.88 + .2 * n2.g);
        diffuseColor.rgb *= mix(.78, 1., smoothstep(-.2, 2.2, vM.y));
        if (vW.z > 3.5) { // see site.mjs
          float kind = floor(vW.z), some = (vW.z - kind - .05) / .9;
          vec2 cell = floor(vW.xy), f = fract(vW.xy), w = fwidth(vW.xy) + 1e-4;
          float far = smoothstep(.4, 1.1, max(w.x, w.y)), edge = 0., inW = 0.; // too small to draw: only the average is left
          vec2 near = min(f, 1. - f);
          // every lit room has its own lamp, and is darker towards the floor
          float room = cellHash(cell + floor(vNo.xz * 3.));
          fLit = step(room, some) * mix(.35, 1.15, cellHash(cell + 7.3)) * mix(.75, 1.1, n1.g);
          vec3 wall = diffuseColor.rgb;
          if (kind < 4.5) { // glass between thin bars
            edge = max(1. - smoothstep(.022, .022 + w.x, near.x), 1. - smoothstep(.03, .03 + w.y, near.y));
            inW = 1. - edge; diffuseColor.rgb = mix(wall, vec3(.42, .43, .43), edge * .8);
            fLit *= .3 + .7 * smoothstep(.1, .95, f.y);
          } else if (kind < 5.5) { // windows in a row
            inW = (1. - smoothstep(.33, .33 + w.x, abs(f.x - .5))) * smoothstep(.27, .27 + w.y, f.y) * (1. - smoothstep(.80, .80 + w.y, f.y));
            inW *= 1. - .8 * (1. - smoothstep(.0, .02 + w.x, abs(f.x - .5)));
            inW = mix(inW, .34, far); diffuseColor.rgb = mix(wall, vec3(.035, .045, .055), inW);
          } else if (kind < 6.5) { // stone slabs
            edge = max(1. - smoothstep(.0, .012 + w.x, near.x), 1. - smoothstep(.0, .018 + w.y, near.y));
            diffuseColor.rgb *= (1. - .34 * edge * (1. - far)) * (.94 + .1 * cellHash(cell));
          } else if (kind < 7.5) { // rough blocks or bricks
            vec2 r = vec2(vW.x + .5 * mod(cell.y, 2.), vW.y), rc = floor(r), rn = min(fract(r), 1. - fract(r));
            edge = max(1. - smoothstep(.03, .05 + w.x, rn.x), 1. - smoothstep(.05, .09 + w.y, rn.y));
            diffuseColor.rgb *= (1. - .38 * edge * (1. - far)) * mix(.76 + .42 * cellHash(rc), .97, far);
          } else if (kind < 8.5) { // louvres
            diffuseColor.rgb *= mix(mix(.34, 1.05, smoothstep(.25, .55, f.y)), .8, far);
          } else if (kind < 9.5) { // tall window, white frame, shutters
            vec2 a = vec2((f.x - .5), f.y - .50);
            float d = max(abs(a.x) / .175, abs(a.y) / .29);
            float rim = (1. - smoothstep(1.32, 1.36, max(abs(a.x) / .185, abs(a.y) / .285)));
            inW = 1. - smoothstep(1., 1.03 + w.x * 3., d);
            diffuseColor.rgb = mix(wall, vec3(.80, .78, .73), rim * .95);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.035, .045, .055), vec3(.55, .54, .50), max(1. - smoothstep(.0, .012 + w.x, abs(a.x)), 1. - smoothstep(.0, .012 + w.y, abs(a.y - .1)))), inW);
          } else if (kind < 10.5) { // open arches
            vec2 a = vec2((f.x - .5) / .30, (f.y - .08) / .52);
            float d = a.y > 1. ? length(vec2(a.x, (a.y - 1.) * 1.7)) : max(abs(a.x), a.y < 0. ? 2. : 0.);
            inW = 1. - smoothstep(1., 1.06, d); diffuseColor.rgb *= 1. - .84 * inW; fLit = 0.; inW *= .01;
          } else if (kind < 11.5) { // narrow upright slits
            inW = (1. - smoothstep(.10, .10 + w.x, abs(f.x - .5))) * smoothstep(.08, .1, f.y) * (1. - smoothstep(.9, .92, f.y));
            inW = mix(inW, .2, far); diffuseColor.rgb = mix(wall, vec3(.035, .045, .055), inW);
          ${SHOPS}} else if (kind > 12.5) { // openings with depth, in metres: 13 arched windows, 14 plain ones in ashlar, 15 an open arcade, 16 like 14 with green shutters
            vec3 N = normalize(vNo), T = vec3(-N.z, 0., N.x), V = -vViewPosition * mat3(viewMatrix);
            float al = dot(vM, T);
            vec2 m = vec2(length(vec2(dFdx(al), dFdy(al))), length(vec2(dFdx(vM.y), dFdy(vM.y)))) / (vec2(length(vec2(dFdx(vW.x), dFdy(vW.x))), length(vec2(dFdx(vW.y), dFdy(vW.y)))) + 1e-7);
            vec2 into = vec2(dot(V, T), V.y) / max(.06 * length(V), -dot(V, N)), p = vec2(f.x - .5, f.y) * m;
            float px = max(w.x * m.x, w.y * m.y), arch = kind > 15.5 ? 1. : step(abs(kind - 14.), .5), deep = .22; // a pixel in metres
            vec3 o = arch > .5 ? vec3(.165 * m.x, .2 * m.y, .72 * m.y) : kind < 13.5 ? vec3(.2 * m.x, .13 * m.y, .86 * m.y - .2 * m.x) : vec3(.41 * m.x, -.1, .94 * m.y - .41 * m.x);
            if (abs(kind - 15.) < .5) deep = .5;
            float d = vW.y < 0. ? 9. : hole(p, o, arch), shut = cellHash(cell + 3.1 + floor(N.xz * 3.));
            inW = 1. - smoothstep(0., px, d);
            if (arch > .5) {
              vec2 j = vec2(al / 1.25 + .5 * mod(floor(vM.y / .6), 2.), vM.y / .6), jn = min(fract(j), 1. - fract(j)) * vec2(1.25, .6);
              wall *= 1. - .17 * (1. - smoothstep(.012, .012 + px, min(jn.x, jn.y))) * (1. - smoothstep(.03, .12, px));
              wall *= 1. - .3 * step(abs(p.x), o.x + .24) * step(abs(p.y - o.y + .26), .07);
              diffuseColor.rgb = mix(wall, diffuseColor.rgb * 1.12, 1. - smoothstep(.17, .17 + px, d));
            } else diffuseColor.rgb = mix(wall, vec3(.80, .78, .73), 1. - smoothstep(.2, .2 + px, d));
            vec3 side = diffuseColor.rgb * .72;
            vec2 g = p + into * deep; // the same point on the pane, behind the thickness of the wall
            float pane = 1. - smoothstep(0., px, hole(g, o, arch));
            vec3 back;
            if (abs(kind - 15.) > .5) {
              back = mix(vec3(.035, .045, .055), vec3(.5, .49, .45), max(1. - smoothstep(.035, .035 + px, abs(g.x)), 1. - smoothstep(.035, .035 + px, abs(g.y - mix(o.y, o.z, arch > .5 ? .68 : 1.)))) * (1. - far));
              float blind = step(shut, .55) * step(shut < .4 ? o.y : mix(o.y, o.z, .55), g.y);
              back = mix(back, (kind > 15.5 ? vec3(.09, .22, .20) : vec3(.235, .225, .20)) * (.86 + .14 * step(.5, fract(g.y * 7.))), blind * .95);
              pane *= inW; inW = pane * (1. - blind * .85);
            } else {
              vec2 r = p + into * 2.6; // the wall at the back of the arcade, with its doors
              float door = step(abs(fract(vW.x + into.x * 2.6 / m.x) - .5) * m.x, .7) * step(r.y, .6 * m.y);
              back = r.y > m.y * .97 ? wall * .5 : r.y < 0. ? wall * .42 : mix(wall * mix(.42, .3, r.y / m.y), vec3(.03, .035, .04), door * .9);
              back = mix(back, wall * .3, far);
              pane *= inW; inW *= .01; fLit = 0.;
            }
            diffuseColor.rgb = mix(diffuseColor.rgb, side, 1. - smoothstep(0., px, d));
            diffuseColor.rgb = mix(diffuseColor.rgb, back, pane);
          }
          fPane = inW * step(.05, inW);
        } else if (vW.z > .5) {
          vec2 f = vec2(fract(vW.x) - .5, 0.); float inW = 0., rim = 0.;
          if (vW.z > 2.5) { // glass bands
            f = vec2(fract(vW.x * 2.) - .5, fract(vW.y / 4.6));
            inW = step(.12, f.y) * step(f.y, .93) * step(abs(f.x), .48) * step(0., vW.y);
          } else if (vW.z > 1.5) { // arched church lights
            float y = mod(vW.y - 2.6, 5.4); vec2 a = vec2(f.x * 4.5, y);
            float d = max(abs(a.x) - .38, max(-a.y, a.y - 1.7)); d = min(d, length(a - vec2(0., 1.7)) - .38);
            inW = step(d, 0.) * step(2.6, vW.y); rim = step(d, .14) * step(2.4, vW.y);
          } else { // tall windows with a surround
            float y = mod(vW.y - 1.1, 5.2); vec2 a = vec2(f.x * 3.7, y - 1.35);
            float d = max(abs(a.x) - .58, abs(a.y) - 1.3);
            inW = step(d, 0.) * step(abs(abs(a.x) - .02), .54) * step(1.1, vW.y); rim = step(d, .2) * step(1.1, vW.y);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.18, rim * (1. - inW));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035, .045, .055), inW); fPane = inW;
        }
        diffuseColor.rgb *= 1. - .3 * uWet;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.82, .45, uWet), .08, fPane);')
      // floodlit after dark
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += (diffuseColor.rgb * vec3(1., .74, .42) * vColor.a * (vW.z > 3.5 ? .62 : max(0., .75 - .018 * vM.y)) + fPane * fLit * (vW.z > 3.5 ? vec3(.34, .215, .095) : vec3(.5, .34, .16))) * uNight' + (SHOPS && ' + fShop * mix(.2, .62, uNight)') + ';');
    s.grainLess = '1. - fPane';
  }, { relief: [STONE, 1.1, 0.3, 0.3] });

const EVER = 9999, AHEAD = 300, AFTER = 900, THERE = 500; // metres: seen from all over the city; further than one sees them, at which they come, and go; from a place to which somebody moves, at which they have arrived
/** The famous buildings of the whole map, of which only those are built that are in sight. pieces/landmarks.json has all but their shapes: [name, x, y, z, windows, from how far they
    are seen, walls that stop a cab, signs, the mark in the name of its file]. A palace goes with the houses round it (0); a tower, or what stands on a hill, is seen from everywhere; of the newer ones we know from how far. */
export class Landmarks {
  constructor(all) {
    this.all = all.map(([name, x, y, z, win, seen, solid, signs, mark], k) => ({ file: `pieces/landmarks/${k}.${mark}.json`, name, x, y, z, win, seen, solid, signs, mesh: null, coming: null }));
    this.last = Promise.resolve();
    this.calm = false; // somebody drives
    this.due = null; // the place to which the cab will move, and what has to stand there by then
    this.onMissed = () => {}; // (why)
  }
  /** full: metres up to which one sees all houses. */
  near(x, z, full, more = 0) {
    return this.all.filter((L) => Math.hypot(L.x - x, L.z - z) < (L.seen === EVER ? EVER : Math.min(full, L.seen || full)) + more);
  }
  /** The names on them are there from the start: a few letters each, and one picture for all. */
  enter(scene, mats) {
    Object.assign(this, { scene, stone: stone(mats) });
    const signs = this.all.flatMap((L) => (L.signs || []).map((s) => [L, s]));
    if (signs.length) scene.add(lettering(signs, mats));
  }
  /** Asks for the shapes of those in sight from a place, before anybody needs them. */
  ask({ x, z }, full) {
    early(this.near(x, z, full).map((L) => L.file), true);
  }
  /** Before somebody moves to a place. The promise is kept when all in sight from there stand. One that does not come keeps nobody from driving: `look` asks for it again. */
  stand({ x, z }, full) {
    const all = this.near(x, z, full);
    this.due = { x, z, all: new Set(all) };
    return Promise.allSettled(all.map((L) => this.bring(L)));
  }
  /** Which of them one sees from there, which should come, and which can go. */
  look(x, z, full) {
    this.at = [x, z, full];
    if (this.due && Math.hypot(this.due.x - x, this.due.z - z) < THERE) this.due = null;
    const seen = new Set(this.near(x, z, full)), stay = new Set(this.near(x, z, full, AFTER));
    if (this.calm) for (const L of this.near(x, z, full, AHEAD)) this.bring(L).catch(() => {});
    for (const L of this.all) if (L.mesh) (L.mesh.visible = seen.has(L)), stay.has(L) || this.due?.all.has(L) || this.drop(L);
  }
  bring(L) {
    return (L.coming ??= load(L.file, 'json').then((parts) => (this.last = this.last.catch(() => {}).then(() => (this.calm ? gently : inSteps)(this.build(L, parts))))).catch((e) => {
      if (e.status !== 404) L.coming = null; // whoever drives on asks for it again
      this.onMissed(e.message);
      throw e;
    }));
  }
  /** One after the other, never two at a time: they all go through one bench. */
  *build(L, parts) {
    const S = new Solid();
    for (const p of parts) part(S, p, L.win), yield;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P.slice(0, S.size * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N.slice(0, S.size * 4), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(C.slice(0, S.size * 4), 4, true));
    g.setAttribute('wall', new THREE.BufferAttribute(W.slice(0, S.size * 3), 3));
    g.computeBoundingSphere();
    const m = (L.mesh = new THREE.Mesh(g, this.stone));
    m.position.set(L.x, L.y, L.z);
    m.name = L.name;
    m.receiveShadow = true;
    if (SMALL && L.seen && L.seen < EVER) casts(m, CLOSE | MIDDLE); // a phone does without the shadows of small ones far away
    else m.castShadow = true;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    this.scene.add(mirrored(m));
    if (this.at) this.look(...this.at);
    if (LEAN && !parts.some((p) => p[2] === SKIN && p[5] & WHOLE)) this.thin = Promise.resolve(this.thin).then(() => L.mesh === m && ladder(m)); // one after the other: a copy of them all would be large
    else once(g);
  }
  drop(L) {
    this.scene.remove(L.mesh);
    L.mesh.geometry.dispose();
    L.mesh = L.coming = null;
  }
}
