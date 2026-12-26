// The wide streets: arrows on the lanes before the lights, and blue boards on an arm over the lanes. Where they go: tools/avenues.mjs, which writes avenues-map.js.
import { CHUNK } from '../../tools/grid.mjs';
import { GROUND } from '#ground';

const Q = 1 / 50, IRON = 0x9a9fa1;
export const POINT = 2; // in the last number of a marking: it ends in a point
/** The strokes of an arrow five metres long: from and to (metres along the lane, and to the right of it), how wide in cm, whether it ends in a point. */
const AHEAD = [[-2.5, 0, 1, 0, 30, 0], [0.9, 0, 2.5, 0, 150, POINT]];
const SIDE = (s) => [[-2.5, 0, 0.55, 0, 30, 0], [0.4, -0.02 * s, 1.05, 0.5 * s, 30, 0], [0.92, 0.42 * s, 1.05, 1.35 * s, 128, POINT]];
const LEAN = (s) => [[-2.5, -0.35 * s, -0.4, -0.35 * s, 30, 0], [-0.55, -0.4 * s, 1.15, 0.3 * s, 30, 0], [0.85, 0.17 * s, 2.2, 0.75 * s, 140, POINT]]; // one keeps to that side
const ALSO = (s) => [[-0.9, 0, -0.35, 0.45 * s, 30, 0], [-0.45, 0.36 * s, -0.3, 1.2 * s, 124, POINT]];
/** By the figures of avenues-map.js: 1 left + 2 straight on + 4 right; 8 and 9 keep to the left and to the right. */
export const KINDS = [[], SIDE(-1), AHEAD, [...AHEAD, ...ALSO(-1)], SIDE(1), [...SIDE(1), ...SIDE(-1)], [...AHEAD, ...ALSO(1)], [...AHEAD, ...ALSO(1), ...ALSO(-1)], LEAN(-1), LEAN(1)];

let rows; // by piece of the map
function sorted() {
  const by = {};
  for (const [X, Z, a, gap, kinds, again] of GROUND.arrows) {
    const u = Math.cos(a / 1000), v = Math.sin(a / 1000);
    for (const back of again ? [0, again / 10] : [0]) [...kinds].forEach((kind, k) => {
      const x = X / 10 - (v * k * gap) / 100 - u * back, z = Z / 10 + (u * k * gap) / 100 - v * back;
      (by[`${Math.floor(x / CHUNK)} ${Math.floor(z / CHUNK)}`] ??= []).push([x, z, u, v, +kind]);
    });
  }
  return by;
}
/** The arrows of the piece of the map whose corner is ox, oz: x, z, the way they point, what sort. */
export const arrowsIn = (ox, oz) => (rows ??= sorted())[`${Math.floor((ox + 1) / CHUNK)} ${Math.floor((oz + 1) / CHUNK)}`] || [];
/** Puts them with the other markings of a piece as it comes in. */
export function arrows(c, ox, oz) {
  const mark = [];
  for (const [x, z, u, v, kind] of arrowsIn(ox, oz)) for (const [s0, w0, s1, w1, wide, end] of KINDS[kind]) {
    for (const [s, w] of [[s0, w0], [s1, w1]]) mark.push(Math.round((x - ox + u * s - v * w) / Q), Math.round((z - oz + v * s + u * w) / Q));
    mark.push(wide, end);
  }
  if (mark.length) c.s.mark = Int16Array.from([...(c.s.mark || []), ...mark]);
}

/** Boards that the map itself does not have, with the traffic signs of a piece as it comes in: where an avenue leaves the map, for nobody sees from behind the wheel that there is nothing further on,
    and blue ones where one turns off for a place that everybody asks for. */
export function last(c, ox, oz) {
  for (const [X, Z, a, lines] of [...GROUND.ends, ...GROUND.guides]) {
    const x = X / 10 - ox, z = Z / 10 - oz;
    if (x >= 0 && x < CHUNK && z >= 0 && z < CHUNK) (c.traffic ||= []).push([Math.round(x / Q), Math.round(z / Q), a, [lines ? [BOARD, lines] : [END]]]);
  }
}
export const BOARD = 10; // the number of a blue board among the traffic signs (tools/signs.mjs)
export const END = 11; // the number of such a board among the traffic signs (tools/signs.mjs)

/** Does the board whose post stands here hang over the lanes? [metres from the post to the middle of the road, half its width]. */
export const hangs = (x, z) => GROUND.over[`${Math.round(x)} ${Math.round(z)}`]?.map((v) => v / 10);
/** All that the board with this post says: what the map has, and the districts for which one turns off after it. */
export const says = (x, z, lines) => [...lines, ...(GROUND.ways[`${Math.round(x)} ${Math.round(z)}`] || [])];
/** One tall post at the kerb and an arm over the road. at: its foot; r: to the right of whoever reads it; f: towards them.
    panel(lines, middle, half its width) hangs one: what lies straight ahead over the middle of the road, what turns off to the right nearer to the kerb, and never one in front of the other. */
export function gantry(P, L, at, r, f, [middle, half], lines, panel) {
  const over = (s, up, o = 0) => [at[0] - r[0] * s + f[0] * o, at[1] + up, at[2] - r[1] * s + f[1] * o];
  const on = lines.filter(([way]) => way !== 'r'), off = lines.filter(([way]) => way === 'r'), aside = Math.max(1.6, middle - half * 0.8), ahead = off.length ? Math.max(middle, aside + 3.7) : middle, reach = on.length ? ahead + half * 0.25 : aside + 1.2;
  P.box(over(0, -0.1), r, f, 0.13, 0.13, 7.5, L.plain, IRON);
  for (const up of [6.35, 7.15]) P.box(over(reach / 2, up), r, f, reach / 2, 0.055, 0.11, L.plain, IRON);
  for (let s = 1.2; s < reach; s += 1.5) P.box(over(s, 6.4), r, f, 0.03, 0.03, 0.8, L.plain, IRON);
  if (on.length) panel(on, over(ahead, 6.75, 0.12), 2.15);
  if (off.length) panel(off, over(aside, 6.75, 0.12), 1.45);
}
