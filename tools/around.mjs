// What the map has round a place, for the tools that put something at a kerb or on a wall: metro-posts.mjs, egnatia.mjs.
import { existsSync, readFileSync } from 'node:fs';
import { CHUNK, X0, Z0 } from './geo.mjs';
import { inPublic } from './whole.mjs';

const Q = 1 / 50, hyp = Math.hypot;

/** What stands round a place: houses (high: metres), kerbs, the carriageway, and things with how much room each takes. zebras: the stripes of crossings. */
export function around(x, z) {
  const out = { houses: [], kerbs: [], road: [], things: [], zebras: [] }, i0 = Math.floor((x - X0) / CHUNK), j0 = Math.floor((z - Z0) / CHUNK);
  for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
    const f = inPublic(`map/c/${i}_${j}.bin`), ox = X0 + i * CHUNK, oz = Z0 + j * CHUNK;
    if (!existsSync(f)) continue;
    const b = readFileSync(f), n = b.readUInt32LE(0), head = JSON.parse(b.subarray(4, 4 + n)), T = { i2: Int16Array, u2: Uint16Array, u4: Uint32Array };
    const get = (k) => { const at = head.s[k]; if (!at) return []; const from = b.byteOffset + 4 + n + at[1], A = T[at[0]]; return new A(b.buffer.slice(from, from + at[2] * A.BYTES_PER_ELEMENT)); };
    const B = get('bld'), K = get('kerb'), P = get('asphaltP'), I = get('asphaltI');
    for (let p = 0; p < B.length; ) { const high = B[p + 2] / 10; let rings = B[p + 5]; for (p += 6; rings--; ) { const ring = []; for (let k = B[p++]; k--; p += 3) ring.push([ox + B[p] * Q, oz + B[p + 1] * Q]); out.houses.push(Object.assign(ring, { high })); } }
    for (let k = 0; k + 3 < K.length; k += 4) out.kerbs.push([ox + K[k] * Q, oz + K[k + 1] * Q, ox + K[k + 2] * Q, oz + K[k + 3] * Q]);
    for (let k = 0; k + 2 < I.length; k += 3) out.road.push([0, 1, 2].map((q) => [ox + P[I[k + q] * 2] * Q, oz + P[I[k + q] * 2 + 1] * Q]));
    const M = get('mark');
    for (let k = 0; k + 5 < M.length; k += 6) if (M[k + 4] === 50 && !(M[k + 5] & 1)) out.zebras.push([ox + M[k] * Q, oz + M[k + 1] * Q, ox + M[k + 2] * Q, oz + M[k + 3] * Q]);
    const put = (list, step, r) => { for (let k = 0; k + 1 < list.length; k += step) out.things.push([ox + list[k] * Q, oz + list[k + 1] * Q, r]); };
    put(get('trees'), 4, 1.7), put(get('lamps'), 4, 0.9), put(get('stuff'), 4, 1.3);
    for (const k of head.kiosks || []) out.things.push([ox + k[0] * Q, oz + k[1] * Q, 3]);
    for (const k of head.halts || []) out.things.push([ox + k[0] * Q, oz + k[1] * Q, 6]);
    for (const k of [...(head.traffic || []), ...(head.signs || [])]) out.things.push([ox + k[0] * Q, oz + k[1] * Q, 1]);
  }
  return out;
}
/** Is x, z inside a ring of corners? */
export const within = (x, z, ring) => { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) odd = !odd; } return odd; };
/** Metres from x, z to the line from a to b. */
export const off = (x, z, [ax, az, bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return hyp(ax + dx * t - x, az + dz * t - z); };
