// Where railings, low walls, hedges, posts, stone cubes and the bicycle lane go at the large junctions of Thessaloniki: along which streets says src/cities/thessaloniki/corners-plan.js, what is built of it corners.js beside it.
//   usage: CITY_ID=thessaloniki node tools/corners.mjs   (after a new map, and after tools/egnatia.mjs)
import { writeFileSync } from 'node:fs';
import { ALONG } from '../src/cities/thessaloniki/corners-plan.js';
import { around, off, within } from './around.mjs';
import { inCity, whole } from './whole.mjs';

const { Nav } = await import('../src/game/nav.js');
const nav = new Nav().read(whole().graph, null), hyp = Math.hypot, cm = (v) => Math.round(v * 100) / 100;
const near = new Map(), about = (x, z) => { const key = `${Math.round(x / 60)} ${Math.round(z / 60)}`; if (!near.has(key)) near.set(key, around(x, z)); return near.get(key); };
/** How long a piece is, how many follow each other and then how wide the gap is, how much room it needs, and how far it stays from a crossing. */
const HOW = {
  rail: { long: 1.6, row: 7, gap: 2.2, room: 0.35, zebra: 0.7, behind: 1.3 },
  wall: { long: 3, row: 1e9, gap: 0, room: 0.6, zebra: 2, behind: 0 },
  hedge: { long: 3, row: 1e9, gap: 0, room: 0.8, zebra: 2, behind: 0 },
  bed: { long: 3, row: 1e9, gap: 0, room: 0.5, zebra: 1, behind: 0 },
  post: { long: 0, row: 1e9, gap: 1.7, room: 0.35, zebra: 0.3, behind: 0 },
  stub: { long: 0, row: 1e9, gap: 1.8, room: 0.35, zebra: 0.3, behind: 0 },
  cube: { long: 0, row: 1e9, gap: 2.2, room: 0.5, zebra: 0.3, behind: 0 },
  lane: { long: 4, row: 1e9, gap: 0, room: 0, zebra: 0, behind: 0 },
};
const out = Object.fromEntries(Object.keys(HOW).map((k) => [k, []]));

/** Is there room for it at x, z, `back` metres behind the kerb? */
function free(x, z, back, { room, zebra, behind }, n) {
  const { road, kerbs, things, houses, zebras } = about(x, z);
  if (zebras.some((s) => off(x, z, s) < zebra + 0.6 + Math.max(0, back))) return false;
  if (back < 0) return road.some((t) => within(x, z, t));
  if (road.some((t) => within(x, z, t)) || Math.min(...kerbs.map((k) => off(x, z, k))) < Math.min(back - 0.12, 2)) return false;
  const deep = (u) => houses.some((r) => within(x + n[0] * u, z + n[1] * u, r));
  if (deep(0) || deep(room) || (behind && deep(behind))) return false;
  return !things.some(([tx, tz, r]) => hyp(tx - x, tz - z) < (r > 2 ? r : r === 1.3 ? room + 0.5 : room + 0.12)); // kiosks and bus stops, benches and scooters, posts and trees
}
for (const [what, street, [x0, z0, x1, z1], side, back, way] of ALONG) {
  const how = HOW[what], had = out[what].length;
  for (const e of nav.edges) {
    if (nav.names[e.name]?.[0] !== street || (way && (e.pts.at(-1)[0] - e.pts[0][0]) * way < 0)) continue;
    for (const s of side ? [side] : [1, -1]) {
      let run = 0;
      const step = how.long || how.gap;
      for (let d = step / 2; d < e.len; ) {
        const [px, pz, dx, dz] = nav.at(e, d, 1), n = [-dz * s, dx * s], x = px + n[0] * (e.hw + back), z = pz + n[1] * (e.hw + back), h = how.long / 2, ends = [[x - dx * h, z - dz * h], [x + dx * h, z + dz * h]];
        if (px < x0 || px > x1 || pz < z0 || pz > z1) { d += step; continue; }
        if (!(how.long ? [...ends, [x, z]] : [[x, z]]).every(([u, w]) => free(u, w, back, how, n))) { (d += step / 2), (run = 0); continue; }
        // the ground side is always on the right of a piece
        const [a, b] = s > 0 ? ends : ends.reverse();
        out[what].push((how.long ? [...a, ...b] : [x, z]).map(cm));
        d += step;
        if (++run % how.row === 0) d += how.gap;
      }
    }
  }
  console.log(what, street, out[what].length - had);
}
const list = (rows) => rows.reduce((t, r, k) => t + (k % 8 ? ' ' : '\n  ') + JSON.stringify(r) + ',', '[') + '\n]';
writeFileSync(inCity('corners-map.js'), `// Made by tools/corners.mjs.\n/** Pieces [ax, az, bx, bz] with the houses on their right, posts and cubes [x, z]. */\nexport const FOUND = {\n${Object.entries(out).map(([k, v]) => `${k}: ${list(v)},`).join('\n')}\n};\n`);
