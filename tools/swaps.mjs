// Which lights get the other green by hand: where big streets come in nearly side by side, src/game/nav.js gives them their green together, and some of these junctions stand still for it
// all day. PLACE.swaps names those (found by trying it out in the traffic model), and this writes them into graph.json by the numbers that the streets have in this map. After every new map:
// node tools/swaps.mjs, then relight.mjs, pieces.mjs and avenues.mjs, each with CITY_ID of the city.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Nav } from '../src/game/nav.js';
import { PLACE } from './cities/index.mjs';
import { inPublic, sheet } from './whole.mjs';

/** list: [x, z, name of the street], where its first car waits. Gives [number of the street, direction] of each. */
export function swaps({ graph, places }, list) {
  const nav = new Nav().read({ ...graph, swap: [] }, places), far = (s, x, z) => { const [u, v] = nav.at(s.e, s.s, s.dir); return Math.hypot(u - x, v - z); };
  return list.map(([x, z, name]) => {
    const mine = nav.stops.filter((s) => s.ph < 2 && nav.names[s.e.name][0] === name && far(s, x, z) < 15).sort((a, b) => far(a, x, z) - far(b, x, z))[0];
    if (!mine) throw new Error(`no light of ${name} near ${x}, ${z}`);
    return [mine.e.i, mine.dir];
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const it = sheet('map'), swap = swaps(it, PLACE.swaps || []);
  if (swap.length || it.graph.swap) fs.writeFileSync(inPublic('map/graph.json'), JSON.stringify({ ...it.graph, swap }));
  console.log(`${swap.length} lights get the other green`);
}
