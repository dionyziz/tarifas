// What the map says about a street beyond its shape: its trees, its bus lanes, its trolley wires.
import { PLACE } from './cities/index.mjs';
import * as G from './geo.mjs';

/** Kinds of tree, as in src/world/props.js. */
export const ORANGE = 0, MULBERRY = 1, PINE = 2, CYPRESS = 3, PALM = 4, PLANE = 5, OLEANDER = 6, PRIVET = 8;

/** How far up the dice go for a plane and for a mulberry; the rest are bitter oranges. On avenues, on main streets, on small ones, and for a single tree of which the map does not say what it is. */
const { avenue: AVENUE = [0.7, 1], main: MAIN = [0.3, 0.65], small: LITTLE = [0.08, 0.4], single: SINGLE = [0.4, 0.75] } = PLACE.trees || {};
const grown = ([plane, mulberry], r) => (r < plane ? PLANE : r < mulberry ? MULBERRY : ORANGE);

/** A number for the dice of a street that stays the same whatever other names come to the map or go. */
const steady = (name) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 32749, 7);
/** The number that decides whether a street is leafy and has cars along it. Athens goes by the place of its name in the list (n), so that nothing there moves; with PLACE.steady a corrected name moves the trees of its own street only. */
export const dieOf = (name, n, i) => (PLACE.steady && name ? steady(name) : n || i);

/** One street has one kind of tree: tall ones on the avenues, bitter oranges in the small streets. Null: it has none. */
export function treeOf(name, cls, i) {
  if (PLACE.tall.test(name)) return PLANE;
  if (PLACE.treeless?.test(name)) return null;
  if (PLACE.evergreen?.test(name)) return PRIVET;
  return grown(cls <= 2 ? AVENUE : cls === 3 ? MAIN : LITTLE, G.rnd(name ? steady(name) : i, 17));
}

/** A single tree that somebody has mapped. */
export function treeKind(t, r) {
  const what = [t.genus, t.species, t.taxon, t.leaf_type].join(' ');
  if (/Arecaceae|palm|Phoenix|Washingtonia/i.test(what)) return PALM;
  if (/Cupressus/i.test(what)) return CYPRESS;
  if (/Pinus|needleleaved/i.test(what)) return PINE;
  if (/Citrus/i.test(what)) return ORANGE;
  if (/Olea/i.test(what)) return MULBERRY;
  return grown(SINGLE, r);
}

/** The kind of a row of trees, and its trees: [x, z, kind, how far from others they have to be]. */
export const rowKind = (t, id) => (/needleleaved/.test(t.leaf_type) && !t.genus && !t.species ? (G.rnd(id, 9) < 0.6 ? CYPRESS : PINE) : treeKind(t, G.rnd(id, 8)));
export function row(line, kind) {
  const step = kind === CYPRESS ? 3.6 : kind === PLANE || kind === PINE ? 8 : 6.5, out = [];
  let to = step / 2; // metres to the next one
  for (let k = 1; k < line.length; k++) {
    const [ax, az] = line[k - 1], [bx, bz] = line[k], l = Math.hypot(bx - ax, bz - az);
    for (; to < l; to += step) out.push([ax + ((bx - ax) * to) / l, az + ((bz - az) * to) / l, kind, step * 0.6]);
    to -= l;
  }
  return out;
}

/** Bus lanes (PLACE.psv: also where the map only says how many; PLACE.shared: those the mappers have not drawn): 1 along the right-hand kerb, 2 along the left-hand one, where the buses come the other way. */
export function busLanes(t) {
  const last = (v) => /(^|\|)designated$/.test(v || '');
  const right = /^(lane|right_lane)$/.test(t['busway:right'] || t.busway || '') || last(t['bus:lanes']) || last(t['bus:lanes:forward']) || last(t['psv:lanes']) || last(t['psv:lanes:forward']) || (PLACE.psv && t.oneway === 'yes' && +t['lanes:psv'] > 0);
  const left = /^(lane|opposite_lane|opposite_way)$/.test(t['busway:left'] || '') || t.busway === 'opposite_lane' || last(t['bus:lanes:backward']) || last(t['psv:lanes:backward']) || +t['lanes:bus:backward'] > 0 || +t['lanes:psv:backward'] > 0;
  return (right ? 1 : 0) | (left ? 2 : 0) | (PLACE.shared?.(t) || 0);
}

// Whose buses they are, painted in the lane: strokes in a box one wide and one high.
const LETTERS = { Ο: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]], Α: [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.22, 0.36, 0.78, 0.36]], Σ: [[1, 1, 0, 1], [0, 1, 0.55, 0.5], [0.55, 0.5, 0, 0], [0, 0, 1, 0]] };
LETTERS.Θ = [...LETTERS.Ο, [0.28, 0.5, 0.72, 0.5]];
/** Its strokes in metres, across the lane (from the middle) and along it, to be read by who drives over them. */
export const BUSES = [...PLACE.buses].flatMap((letter, k) => LETTERS[letter].map(([a, b, c, d]) => [(k - 1.5) * 0.66 + (a - 0.5) * 0.46, b * 2.4, (k - 1.5) * 0.66 + (c - 0.5) * 0.46, d * 2.4]));
