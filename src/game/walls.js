// Where the houses stand, as roughly as the city server needs it: a square is taken if a house covers all of it, so whoever looks across one sees nothing of what is behind.
// tools/pieces.mjs draws it from the houses of the map, for the city server alone (server/traffic.ts). A page never loads it.
export const CELL = 8; // metres

export class Walls {
  /** file: x and z of the first square, how many there are from west to east and from north to south, and a bit for each. */
  constructor(file) {
    const head = new DataView(file.buffer, file.byteOffset, 16);
    [this.x, this.z, this.w, this.h] = [0, 4, 8, 12].map((at) => head.getInt32(at, true));
    this.bits = file.subarray(16);
  }
  at(x, z) {
    const i = Math.floor((x - this.x) / CELL), j = Math.floor((z - this.z) / CELL), n = j * this.w + i;
    return i >= 0 && j >= 0 && i < this.w && j < this.h && (this.bits[n >> 3] >> (n & 7)) & 1;
  }
  /** Is there a house between the two places? */
  between(ax, az, bx, bz) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL / 2)), dx = (bx - ax) / n, dz = (bz - az) / n;
    for (let k = 1; k < n; k++) if (this.at(ax + dx * k, az + dz * k)) return true;
    return false;
  }
}

/** The file. rings: the outlines of the houses, each [[x, z], ...]. */
export function drawn(rings) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of rings) for (const [x, z] of r) (x0 = Math.min(x0, x)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (z1 = Math.max(z1, z));
  if (!rings.length) x0 = z0 = x1 = z1 = 0;
  (x0 = Math.floor(x0 / CELL)), (z0 = Math.floor(z0 / CELL));
  // First which points lie in a house, line by line and twice as close as the squares, and then the squares that have all nine of them. Two houses wall to wall are one here, and two with a lane in between are not.
  const w = Math.ceil(x1 / CELL) - x0 + 1, h = Math.ceil(z1 / CELL) - z0 + 1, W = 2 * w + 1, step = CELL / 2, inside = new Uint8Array(W * (2 * h + 1)), file = new Uint8Array(16 + Math.ceil((w * h) / 8)), head = new DataView(file.buffer);
  for (const r of rings) {
    let from = Infinity, to = -Infinity;
    for (const [, z] of r) (from = Math.min(from, z)), (to = Math.max(to, z));
    for (let j = Math.ceil(from / step); j * step <= to; j++) {
      const cuts = [];
      for (let k = 0, l = r.length - 1; k < r.length; l = k++) {
        const [ax, az] = r[l], [bx, bz] = r[k], z = j * step;
        if (az > z !== bz > z) cuts.push(ax + ((z - az) / (bz - az)) * (bx - ax));
      }
      cuts.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k += 2) for (let i = Math.ceil(cuts[k] / step); i * step <= cuts[k + 1]; i++) inside[(j - 2 * z0) * W + i - 2 * x0] = 1;
    }
  }
  [x0 * CELL, z0 * CELL, w, h].forEach((v, k) => head.setInt32(k * 4, v, true));
  const row = (n) => inside[n] && inside[n + 1] && inside[n + 2];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const n = j * w + i, m = 2 * j * W + 2 * i;
    if (row(m) && row(m + W) && row(m + 2 * W)) file[16 + (n >> 3)] |= 1 << (n & 7);
  }
  return file;
}
