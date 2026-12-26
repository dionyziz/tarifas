// What still stands of the Temple of Zeus (and a Parthenon, should the map data lack its own).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toX, toZ, rnd, noise } from '../../../tools/geo.mjs';
import { ROCKS } from './rocks.js';
import { mirrored } from '../../world/round.js';
import { STONE } from '../../world/grain.js';
import { white } from '../../world/materials.js';

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
/** A fluted column: narrow facets, slight taper, square capital. */
function column(h, r, x, z, y = 0) {
  const g = new THREE.CylinderGeometry(r * 0.78, r, h - r * 0.9, 20, 5).translate(x, y + (h - r * 0.9) / 2, z).toNonIndexed();
  g.computeVertexNormals();
  const cap = new THREE.CylinderGeometry(r * 1.2, r * 0.8, r * 0.5, 20).translate(x, y + h - r * 0.65, z).toNonIndexed();
  return [g, cap, box(r * 2.5, r * 0.4, r * 2.5, x, y + h - r * 0.2, z)];
}

function parthenon() {
  const p = [];
  const L = 69.5, W = 30.9, H = 10.4, R = 0.95;
  for (let i = 0; i < 3; i++) p.push(box(L + 1.4 * (2 - i), 0.55, W + 1.4 * (2 - i), 0, 0.28 + i * 0.55, 0));
  p.push(box(L + 6, 9, W + 6, 0, -4.5, 0));
  const y = 1.65, x0 = L / 2 - 1.2, z0 = W / 2 - 1.2;
  const at = (n, k, half) => -half + (2 * half * k) / (n - 1);
  for (let k = 0; k < 8; k++) for (const s of [-1, 1]) p.push(...column(H, R, s * x0, at(8, k, z0), y));
  for (let k = 1; k < 16; k++) for (const s of [-1, 1]) p.push(...column(H, R, at(17, k, x0), s * z0, y));
  // entablature
  for (const s of [-1, 1]) p.push(box(L - 0.8, 3.2, 2, 0, y + H + 1.6, s * z0), box(2, 3.2, W - 0.8, s * x0, y + H + 1.6, 0));
  for (const s of [-1, 1]) p.push(box(L, 0.45, 2.7, 0, y + H + 3.4, s * z0), box(2.7, 0.45, W, s * x0, y + H + 3.4, 0));
  // broken pediments: the west one nearly whole, the east only its corners
  const tri = (x, from, to) => {
    const s = new THREE.Shape(), top = (z) => 3.9 * (1 - Math.abs(z) / (W / 2));
    s.moveTo(from, 0);
    s.lineTo(from, Math.max(0.05, top(from)));
    if (from < 0 && to > 0) s.lineTo(0, top(0));
    s.lineTo(to, Math.max(0.05, top(to)));
    s.lineTo(to, 0);
    return new THREE.ExtrudeGeometry(s, { depth: 1.4, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x - 0.7, y + H + 3.6, 0);
  };
  p.push(tri(-x0, -W / 2, W / 2), tri(x0, -W / 2, -W / 5), tri(x0, W / 4, W / 2));
  // what is left of the inner building
  for (const s of [-1, 1]) p.push(box(26, 8.5, 1.2, -13, y + 4.25, s * 10), box(11, 5, 1.2, 14, y + 2.5, s * 10));
  p.push(box(1.2, 9, 20, -26, y + 4.5, 0));
  for (let k = 0; k < 6; k++) for (const s of [-1, 1]) p.push(...column(H * 0.93, 0.82, s * 29, at(6, k, 9), y));
  return p;
}

function zeus() {
  const p = [box(108, 2.4, 42, 0, -0.6, 0)];
  const H = 17.2, R = 1.0;
  // thirteen columns together at the south-east corner, two standing alone
  const spots = [];
  for (let c = 0; c < 3; c++) for (let k = 0; k < 5; k++) if (!(c === 0 && k > 3) && !(c === 2 && k > 3)) spots.push([50 - k * 5.5, 17 - c * 6.2]);
  spots.push([6, 17], [-6, 17]);
  for (const [x, z] of spots) p.push(...column(H, R, x, z, 0.6));
  p.push(box(18, 1.7, 1.9, 42, 0.6 + H + 0.85, 17), box(1.9, 1.7, 13, 50, 0.6 + H + 0.85, 11));
  // the column a storm brought down in 1852, its drums spilled like sliced bread
  for (let k = 0; k < 11; k++) p.push(new THREE.CylinderGeometry(R, R, 1.2, 20).rotateZ(Math.PI / 2 - 0.3).translate(-10 - k * 1.45, 1.5, 14).toNonIndexed());
  return p;
}

/** A crag with a wall round its level top: steep and broken at first, running out into scree. */
function crag({ ring, top, wall, reach, tone }, H, walls) {
  const step = 2.4, edge = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) edge.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  const N = edge.length, area = edge.reduce((s, p, i) => s + p[0] * edge[(i + 1) % N][1] - edge[(i + 1) % N][0] * p[1], 0), out = edge.map((p, i) => {
    // outwards, averaged over a few metres so that corners fan open
    const a = edge[(i + N - 4) % N], b = edge[(i + 4) % N], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) * Math.sign(area);
    return [dz / l, -dx / l];
  });
  const pos = [], col = [], glow = [], c1 = new THREE.Color(tone[0]), c2 = new THREE.Color(tone[1]), masonry = new THREE.Color(0xcdb68e), earth = new THREE.Color(0x8d8560), c = new THREE.Color();
  const put = (p, q, g) => (pos.push(...p), col.push(q.r, q.g, q.b), glow.push(g));
  const quad = (a, b, d, e, q, g) => (put(a, q, g), put(b, q, g), put(d, q, g), put(a, q, g), put(d, q, g), put(e, q, g));
  // nine rings of rock under the wall; every vertex is pushed about so that ledges and clefts come out
  const rows = 10, foot = edge.map((p) => top - wall * (0.75 + 0.5 * noise(p[0], p[1], 26, 3)));
  const V = Array.from({ length: rows }, (_, j) => edge.map((p, i) => {
    const t = j / (rows - 1), rough = j && j < rows - 1 ? 1 : 0, r = reach * (0.8 + 0.5 * noise(p[0], p[1], 40, 5)), cleft = noise(p[0], p[1], 9, 7) - 0.5;
    const d = 0.7 + r * (t < 0.7 ? (0.42 * t) / 0.7 : 0.42 + (0.58 * (t - 0.7)) / 0.3) + rough * (cleft * 5 * (1 - Math.abs(2 * t - 0.9)) + (rnd(i, j, 1) - 0.5) * 1.5);
    const low = Math.min(H(p[0] + out[i][0] * (r + 0.7), p[1] + out[i][1] * (r + 0.7)) - 1.2, foot[i] - 2), fall = t < 0.7 ? (0.84 * t) / 0.7 : 0.84 + (0.16 * (t - 0.7)) / 0.3;
    return [p[0] + out[i][0] * d, foot[i] + (low - foot[i]) * fall + rough * (rnd(i, j, 2) - 0.5) * 1.6, p[1] + out[i][1] * d];
  }));
  for (let i = 0; i < N; i++) {
    const k = (i + 1) % N, a = edge[i], b = edge[k], up = top + 1.1;
    c.copy(masonry).multiplyScalar(0.92 + 0.14 * rnd(i >> 2, 9));
    quad([a[0], up, a[1]], [b[0], up, b[1]], V[0][k], V[0][i], c, 0.85);
    for (let j = 1; j < rows; j++) {
      const t = j / (rows - 1);
      c.copy(c1).lerp(c2, Math.min(1, Math.max(0, noise(a[0] + j * 3, a[1], 14, 11) * 1.5 - 0.3 + (rnd(i, j, 4) - 0.5) * 0.35)));
      if (t > 0.72) c.lerp(earth, (t - 0.72) * 2.2 * (0.5 + 0.5 * rnd(i, j, 6)));
      quad(V[j - 1][i], V[j - 1][k], V[j][k], V[j][i], c, 0.6 * (1 - t * 0.8));
    }
    walls.push([V[7][i][0], V[7][i][2], V[7][k][0], V[7][k][2], top]);
  }
  // the level top, trodden stone
  c.set(0xc9bb9d);
  for (const f of THREE.ShapeUtils.triangulateShape(edge.map((p) => new THREE.Vector2(...p)), [])) for (const i of area > 0 ? [f[0], f[2], f[1]] : f) put([edge[i][0], top, edge[i][1]], c, 0.15);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
  g.computeVertexNormals();
  return g;
}

function addRocks(scene, city, mats) {
  const rock = mats.solid('rock', { roughness: 0.95 }, [STONE, 2.6, 0.9, 0.2]);
  for (const r of Object.values(ROCKS)) {
    const segs = [], m = new THREE.Mesh(crag(r, city.H, segs), rock);
    m.castShadow = m.receiveShadow = true;
    scene.add(mirrored(m));
    segs.forEach((w) => city.wall(w)); // the car cannot drive into them
  }
}

export function addMonuments(scene, city, mats, modelled) {
  const mat = mats.solid('marble', { color: 0xe2cfa8, roughness: 0.85, shadowSide: THREE.BackSide }, [STONE, 1.1, 0.3, 0.3]); // its shadow as of a thing with one side
  const put = (parts, lon, lat, yaw) => {
    parts = parts.map((g) => (g.deleteAttribute('uv'), g.index ? g.toNonIndexed() : g));
    const m = new THREE.Mesh(white(mergeGeometries(parts)), mat);
    const x = toX(lon), z = toZ(lat);
    let y = -1e9;
    for (const dx of [-25, 0, 25]) for (const dz of [-10, 0, 10]) y = Math.max(y, city.H(x + dx, z + dz));
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.castShadow = m.receiveShadow = true;
    scene.add(mirrored(m));
    return m;
  };
  if (!modelled.some((m) => m.name === 'Παρθενών')) put(parthenon(), 23.72664, 37.97153, 0.215);
  put(zeus(), 23.73315, 37.96931, 0.16);
  addRocks(scene, city, mats);
}
