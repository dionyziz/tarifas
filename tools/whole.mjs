// The whole map of the city as its files have it, all sheets in one, for the tools. Which city: CITY_ID, see src/here/page.js.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CITY } from '#here';
import { both, SHEETS } from '../src/game/sheets.js';

/** Where a file of the city is that players download: map/graph.json. */
export const inPublic = (f) => fileURLToPath(new URL(`../public/${CITY.files}${f}`, import.meta.url));
/** And one that says something about it: narrow.js. */
export const inCity = (f) => fileURLToPath(new URL(`../src/cities/${CITY.id}/${f}`, import.meta.url));
const read = (f) => JSON.parse(readFileSync(inPublic(f), 'utf8'));
/** What a file of its folder in src/cities has, by the names in it. A city that has no such file has nothing to say about it. */
export const says = async (f) => (existsSync(inCity(f)) ? import(pathToFileURL(inCity(f)).href) : {});
/** One sheet as it is. */
export const sheet = (name) => ({ graph: read(`${name}/graph.json`), places: read(`${name}/places.json`), stops: read(`${name}/stops.json`) });
/** The folders with pieces of the map, the one that people see first: where the centre of Athens meets the south both have a piece, and then come those with bridges made apart. */
export const FOLDERS = ['south', 'levels', 'map'].filter((name) => existsSync(inPublic(`${name}/c`)));
/** { graph, places, stops } of all there is. */
export const whole = () => both(...SHEETS.map(sheet));
/** The groups of traffic lights that have a post somewhere, in the pieces of the map that people see. */
export function lit() {
  const groups = new Set();
  for (const file of new Map(FOLDERS.toReversed().flatMap((folder) => readdirSync(inPublic(`${folder}/c`)).map((f) => [f, `${folder}/c/${f}`]))).values()) {
    const b = readFileSync(inPublic(file)), n = b.readUInt32LE(0), { signals } = JSON.parse(b.subarray(4, 4 + n)).s;
    for (let k = 0; k < (signals?.[2] || 0); k += 5) groups.add(b.readInt16LE(4 + n + signals[1] + k * 2 + 6));
  }
  return groups;
}
