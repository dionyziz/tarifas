// The posts of the traffic lights are in the pieces of the map (public/*/c) and each knows which green it shows. When src/game/nav.js changes its mind about who has their green
// together, this tells the posts, without making the whole map again: node tools/relight.mjs, and once more with CITY_ID=thessaloniki. `npm run map` does it by itself.
// And it writes down in src/cities/*/dark.js where there are lights without a single post, past the edge of the map or down in an underpass: whoever drives there would stop for nothing, so they do not count.
import fs from 'node:fs';
import { CHUNK, X0, Z0 } from './geo.mjs';
import { FOLDERS, inCity, inPublic, lit, whole } from './whole.mjs';
import { Nav } from '../src/game/nav.js';

const all = whole(), nav = new Nav().read(all.graph, all.places), groups = Map.groupBy(nav.stops, (s) => s.cl), turned = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
let seen = 0, changed = 0, lost = 0;
for (const folder of FOLDERS) for (const name of fs.readdirSync(inPublic(`${folder}/c`))) {
  const file = inPublic(`${folder}/c/${name}`), b = fs.readFileSync(file), n = b.readUInt32LE(0), { s } = JSON.parse(b.subarray(4, 4 + n)), [i, j] = name.split(/[_.]/).map(Number);
  if (!s.signals) continue;
  let touched = false;
  for (let k = 0, at = 4 + n + s.signals[1]; k < s.signals[2]; k += 5, at += 10) {
    const [x, z] = [X0 + i * CHUNK + b.readInt16LE(at) / 50, Z0 + j * CHUNK + b.readInt16LE(at + 2) / 50], a = b.readInt16LE(at + 4) / 1000, what = b.readInt16LE(at + 8);
    // whose light it is: they look at those who wait there
    const [mine] = (groups.get(b.readInt16LE(at + 6)) || []).map((stop) => { const [sx, sz, dx, dz] = nav.at(stop.e, stop.s, stop.dir); return { stop, d: Math.hypot(sx - x, sz - z), off: turned(a, Math.atan2(-dz, -dx)) }; }).filter((o) => o.d < 60 && o.off < 0.8).sort((p, q) => p.d + p.off * 30 - q.d - q.off * 30);
    seen++;
    if (!mine) { lost++; continue; }
    if (!mine.stop.swapped || (what & 3) !== 1 - mine.stop.ph) continue;
    b.writeInt16LE((what & ~3) | mine.stop.ph, at + 8), (touched = true), changed++;
    if (process.env.V) console.log(folder, name, x.toFixed(0), z.toFixed(0), 'group', mine.stop.cl, 'of', nav.names[mine.stop.e.name][0], `${mine.d.toFixed(0)} m`, what & 3, '>', mine.stop.ph);
  }
  if (touched && !process.env.DRY) fs.writeFileSync(file, b);
}
console.log(`${seen} lights, ${changed} show another green now, ${lost} belong to nobody`);
const there = lit(), dark = [...new Set(all.graph.nodes.map(([, , cl]) => cl))].filter((cl) => cl && !there.has(cl)).sort((a, b) => a - b);
if (!process.env.DRY) fs.writeFileSync(inCity('dark.js'), `// Written by tools/relight.mjs: groups of lights that the map has and that nobody sees, because none of their posts is in the pieces of the map.\nexport const DARK = [${dark}];\n`);
console.log(`${dark.length} groups without a post do not count`);
