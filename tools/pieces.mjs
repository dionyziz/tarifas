// Cuts the map of public/map into the pieces that a page loads while somebody drives: src/game/pieces.js says which there are. Before the site is built, and before `npm run dev`.
// The whole map stays where it is: this, the city server, the tests and the big map in /admin read it from there, and whoever makes it need not know of any pieces.
// The centre and the southern suburbs (public/south) are one map here. Only the houses far away are apart, those of the south in notia/: they come when a cab gets near (src/south.js).
//   usage: [CITY_ID=thessaloniki] node tools/pieces.mjs [all: this city, and then every other one that has a map]
// A city of which nothing has changed since the last time stays as it is (tools/unchanged.mjs). To have it made all the same: rm -r .data/pieces
import { createHash } from 'node:crypto';
import { existsSync, globSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { done, run, unchanged, watched } from './unchanged.mjs';

if (process.argv[1] === import.meta.filename && !watched) { // before anything of the game is loaded, which alone takes longer than to see that nothing has changed. Each city has a process of its own, as each loads what is said of itself
  const root = new URL('..', import.meta.url), others = process.argv[2] === 'all' ? globSync('public/*/map/graph.json', { cwd: root }).map((f) => f.split(/[\\/]/)[1]) : [];
  for (const id of new Set([process.env.CITY_ID || 'athens', ...others])) {
    const env = { ...process.env, CITY_ID: id }, mark = fileURLToPath(new URL(`.data/pieces/${id}.json`, root));
    if (unchanged(mark, env)) console.log(`${id}: the pieces are those of this map already`);
    else await run(import.meta.filename, mark, env);
  }
  process.exit();
}

Object.assign(globalThis, { localStorage: { getItem: () => null, setItem() {} }, matchMedia: () => ({ matches: false }), location: new URL('http://localhost/?q=light') }); // some of what is read here thinks it is in a page
const { Flow } = await import('../src/game/flow.js'), { LONG, square, toSteps } = await import('../src/game/pieces.js'), { Nav } = await import('../src/game/nav.js');
const { FOLDERS, inCity, inPublic, says, whole } = await import('./whole.mjs'), { RIM = {} } = await says('rim-map.js'), { CENTRE, fromSteps, SOUTH } = await import('./geo.mjs'), { FAR = [], FAR_SOUTH = [] } = await says('gone.js'), { LOW = [] } = await says('known.js'), { pack: packed, large, upTo } = await import('../src/world/far.js');
const { CITY } = await import('#here'), { border } = await import('../src/game/south.js');
const { asksDoor, asksPlace, goes, named: words, town } = await import('../src/game/doors.js'), { called } = await import('../src/game/way.js');
const { dressed } = await import('../src/street/xmas.js'), { closing } = await import('../src/game/shut.js'), { SPOTS } = await import('../src/game/check.js');

const raw = (f, sheet = 'map') => readFileSync(inPublic(`${sheet}/${f}`)), read = (f, sheet) => JSON.parse(raw(`${f}.json`, sheet)), own = (f) => existsSync(inCity(f)) && readFileSync(inCity(f));
const dm = (v) => Math.round(v * 10), mm = (v) => Math.round(v * 1000) / 1000;
const MADE = JSON.parse(CITY.files ? own('asked.json') || '{}' : readFileSync(new URL('../lib/asked-made.json', import.meta.url), 'utf8')); // tools/street-voices.ts; that of Athens was there before there were other cities
/** A list by whatever `key` says about each. */
function by(list, key) {
  const out = new Map();
  for (const v of list) { const k = key(v); out.has(k) ? out.get(k).push(v) : out.set(k, [v]); }
  return out;
}

/** Puts a file with the others, and what is in it into its name: a page that was open before the map changed finds what it knows of, or nothing, but never something else. Returns that part of the name. */
function put(files, name, v) {
  const mark = createHash('sha1').update(v instanceof Uint8Array ? v : JSON.stringify(v)).digest('hex').slice(0, 6);
  files.set(`${name}.${mark}`, v);
  return mark;
}

/** The files, by name. nav: all of the map, as Nav reads it. g, p, halts: graph.json, places.json and stops.json. made: what is recorded of the places in it, by voice and words, as [recording, seconds]. */
export function cut(g, p, halts, made = MADE) {
  const nav = new Nav().read(g, p).serve(halts), flow = new Flow(nav, 0), files = new Map(), of = (n) => nav.names[n]?.[0];
  flow.leads(nav.edges[0], 1), flow.reach(nav.edges[0], 1); // works them out for all
  const numbers = (l) => [...new Set(l)].sort((a, b) => a - b), named = (l) => { const all = numbers(l); return [toSteps(all), all.map((n) => nav.names[n][0]), all.map((n) => nav.names[n][1])]; };
  const bits = (e, has) => (has(e.i) ? 1 : 0) + (has(-1 - e.i) ? 2 : 0);

  /** Some of the streets, in columns. */
  const pack = (list) => {
    const nodes = numbers(list.flatMap((e) => [e.a, e.b])), at = new Map(nodes.map((n, k) => [n, k])), N = nodes.map((n) => nav.nodes[n]);
    const names = numbers(list.map((e) => e.name)), raw = list.map((e) => g.edges[e.i]), sides = list.map((e, k) => e.sides.map((P, m) => P && raw[k][12].slice(m * 4, m * 4 + 4)));
    const col = (f) => list.map((e, k) => f(e, raw[k]));
    return {
      names: named(names),
      n: toSteps(nodes), x: toSteps(N.map((n) => dm(n.x))), z: toSteps(N.map((n) => dm(n.z))), w: N.map((n) => dm(n.hw)), deg: N.map((n) => n.deg || 0),
      lights: N.flatMap((n, k) => (n.cl ? [[k, n.cl, n.axis, n.cross ? 1 : 0, ...(n.split ? [n.split] : [])]] : [])),
      i: toSteps(list.map((e) => e.i)), a: col((e) => at.get(e.a)), b: col((e) => at.get(e.b) - at.get(e.a)), cls: col((e) => e.cls), name: col((e) => names.indexOf(e.name)), one: col((e) => e.one), hw: col((e, r) => r[5]),
      speed: col((e) => e.speed), main: col((e) => e.main), lanes: col((e) => e.lanes), walk: col((e, r) => r[10] ?? 15), park: col((e, r) => r[11] || 0), own: col((e, r) => r[13] || 0),
      bends: col((e, r) => r[9].length / 2 - 2), p: raw.flatMap((r) => r[9].slice(2, -2).map((v, k) => v - r[9][k])),
      has: sides.map(([a, b]) => (a ? 1 : 0) + (b ? 2 : 0)), sides: sides.flat(2).filter((v) => v !== null),
      up: list.flatMap((e, k) => (e.up ? [[k, ...e.up.map((v) => Math.round(v * 100))]] : [])),
      stops: list.flatMap((e, k) => Object.entries(e.stop || {}).map(([dir, o]) => [k, +dir, mm(o.s), o.cl, o.ph])),
      after: list.flatMap((e, k) => Object.entries(e.after || {}).map(([dir, ph]) => [k, +dir, ph])), // of a street, at one end of it at most
      ...(list.some((e) => e.wary) && { wary: list.flatMap((e, k) => Object.entries(e.wary || {}).map(([dir, ph]) => [k, +dir, ph])) }),
      open: col((e) => bits(e, (k) => flow.open.has(k))),
      far: flow.far.map((far) => { const all = list.flatMap((e, k) => [e.i, -1 - e.i].flatMap((key, back) => (far.get(key) ? [[k, back, Math.ceil(far.get(key))]] : []))); return [toSteps(all.map((r) => r[0])), all.map((r) => r[1]), all.map((r) => r[2])]; }),
      halts: list.flatMap((e, k) => [e.i, -1 - e.i].flatMap((key, back) => (nav.halts.get(key) || []).map((h) => [k, back, dm(back ? e.len - h.s : h.s), dm(h.x), dm(h.z), (h.bus ? 1 : 0) + (h.wired ? 2 : 0)]))),
    };
  };

  // what is known by its number or its name, wherever the cab is
  const first = new Set([...closing(nav), ...dressed(nav), ...SPOTS.map((_, n) => nav.checks.place(0, n, 0, 0)?.e).filter(Boolean)]), at = [];
  for (const { rail } of nav.trams?.lines || []) for (let s = 0; s < rail.len; s += 2) { // its poles stand clear of these (src/world/tram.js), all along the line
    const [x, z] = rail.at(s, at);
    for (const { e } of nav.hash.query(x - 24, z - 24, x + 24, z + 24)) if (e.cls < 5 && !first.has(e) && nav.nearest(x, z, e.hw + 12, (q) => q === e)) first.add(e);
  }
  const mid = (e) => nav.at(e, e.len / 2), wide = (e) => e.cls < 4 || e.len > LONG, rest = nav.edges.filter((e) => !first.has(e)), index = {};
  for (const [kind, list] of [['wide', rest.filter(wide)], ['side', rest.filter((e) => !wide(e))]]) {
    const all = by(list, (e) => square(kind, ...mid(e)));
    index[kind] = [...all].map(([k, l]) => [k, put(files, `${kind}/${k}`, pack(l))]);
  }
  // [name, number, x, z, street, x and z of the door], those in through streets first: beginners are not sent into the side streets. Only what is recorded, by voice
  const heard = Object.entries(made), said = new Map(nav.places.addresses.map((a) => [a, words(asksDoor(nav.names[a[0]][0], a[1], town(nav.towns?.[a[8]], a[2] / 10, a[3] / 10)?.[1]))]));
  index.doors = Object.fromEntries(heard.flatMap(([who, clips]) => {
    const l = nav.places.addresses.filter((a) => clips[said.get(a)]);
    if (!l.length) return [];
    const [big, small] = [true, false].map((v) => l.filter((a) => nav.edges[a[4]].cls < 4 === v)), all = [...big, ...small], names = numbers(all.map((a) => a[0]));
    const clip = all.map((a) => clips[said.get(a)]), mark = put(files, `doors/${who}`, { names: named(names), big: big.length, name: all.map((a) => names.indexOf(a[0])), no: all.map((a) => a[1]), x: toSteps(all.map((a) => a[2])), z: toSteps(all.map((a) => a[3])), e: toSteps(all.map((a) => a[4])), px: all.map((a) => a[5] - a[2]), pz: all.map((a) => a[6] - a[3]), ...(all.some((a) => a.length > 8) && { town: all.map((a) => a[8] ?? -1) }), id: clip.map((c) => c[0]), secs: clip.map((c) => c[1]) });
    return [[who, mark]];
  }));
  const landmarks = p.landmarks.map((l) => { const text = words(asksPlace(l[0], called(nav.names[l[3]])[0])); return goes(l) ? [...l.slice(0, 7), Object.fromEntries(heard.flatMap(([who, clips]) => (clips[text] ? [[who, clips[text]]] : [])))] : l; });
  const sights = put(files, 'sights', { names: named(p.landmarks.map((l) => l[3])), landmarks, churches: p.churches });
  files.set('first', {
    edges: nav.edges.length, nodes: nav.nodes.length, named: new Set(nav.edges.filter((e) => e.main && e.name > 0 && e.cls < 5).map((e) => e.name)).size,
    index, sights, boundary: g.boundary, tram: nav.tram, famous: nav.places.famous, towns: nav.towns, streets: pack([...first].sort((a, b) => a.i - b.i)),
  });
  return files;
}

/** The famous buildings: those of the map, those that came after it (tools/more.mjs) in place of one of the same name, and those of the southern suburbs. */
export function famous(old, more, south = []) {
  const near = (a, b) => a.name === b.name && Math.hypot(a.x - b.x, a.z - b.z) < 60, all = [...old.filter((l) => !more.some((m) => near(m, l))), ...more, ...south.map(there)], files = new Map();
  return files.set('landmarks', all.map((l, k) => [l.name, l.x, l.y, l.z, l.win, l.seen || (l.y > 140 || l.name === 'Χίλτον' ? 9999 : 0), l.solid, l.signs, put(files, `landmarks/${k}`, l.parts)]));
}
const WITH = 1200; // metres from the border within which the ground, the houses and the sea of the south are there on any computer: src/south.js
/** A building of the south is not seen from where nothing else is there. */
const there = (l) => { const most = Math.round(border(l) + WITH); return { ...l, seen: most < (l.seen || 2200) ? most : l.seen }; };
/** The houses far away: src/world/far.js. all, groups: far.bin and far.json. sheet: of the map, each counts in its own way. */
export function houses(all, groups, sheet = CENTRE) {
  const files = new Map(), first = [], index = [], high = new Map(), out = new Set(sheet === SOUTH ? FAR_SOUTH : FAR); // out: famous buildings stand there now
  if (sheet !== SOUTH) for (let i = 0, k = 0; i < LOW.length; i += 2) high.set((k += LOW[i]), LOW[i + 1] * 10);
  const { at } = sheet; // to fifths of a metre from the middle of the city, as the centre of Athens has them
  if (at[0] || at[1] || at[2] !== 5) all = Float64Array.from(all, (v, i) => (i % 8 < 2 ? Math.round((v / at[2] + at[i % 8]) * 5) : v));
  for (const [k, [from, count]] of groups.entries()) {
    const list = Array.from({ length: count }, (_, i) => from + i).filter((i) => !out.has(i)).map((i) => Object.assign([...all.subarray(i * 8, i * 8 + 8)], high.has(i) && { 5: high.get(i) })), n = list.length;
    const [xs, zs] = [0, 1].map((j) => list.map((b) => b[j])), [x0, x1] = [Math.min(...xs), Math.max(...xs)], [z0, z1] = [Math.min(...zs), Math.max(...zs)];
    for (const b of list) (b[0] -= x0), (b[1] -= z0);
    list.sort((a, b) => large(b) - large(a));
    const [some, ...more] = [0, 1, 2].map((l) => packed(list.slice(upTo(n, l - 1), upTo(n, l))));
    first.push(some);
    index.push([x0, z0, x1, z1, n, ...more.map((v, l) => put(files, `far/${k}_${l + 1}`, v))]);
  }
  return files.set('far', index).set('far.bin', Buffer.concat(first));
}
/** Those round the map (tools/beyond.mjs), after the others: nobody sees them from the middle of the city, so all their files come only when somebody is near. sheet: 0 is the centre, 1 the south. */
export function round(files, all, squares, sheet) {
  let from = 0;
  for (const [of, x0, z0, n] of squares) {
    const list = Array.from({ length: n }, (_, i) => [...all.subarray((from + i) * 8, (from + i) * 8 + 8)]).sort((a, b) => large(b) - large(a)), index = files.get('far'), k = index.length;
    from += n;
    if (of !== sheet) continue;
    const ends = [0, 1].map((j) => list.reduce((m, b) => Math.max(m, b[j]), 0));
    index.push([x0, z0, x0 + ends[0], z0 + ends[1], n, ...[0, 1, 2].map((l) => put(files, `far/${k}_${l}`, packed(list.slice(upTo(n, l - 1), upTo(n, l)))))]);
  }
  return files;
}

if (watched && process.argv[1] === import.meta.filename) {
  const began = performance.now(), to = pathToFileURL(inPublic('pieces/')), [more, moreSouth, squares] = ['more', 'more-south', 'beyond'].map((n) => JSON.parse(own(`${n}.json`) || '[]'));
  for (const l of [...more, ...moreSouth]) for (const p of l.parts) p[8].forEach(fromSteps);
  const numbers = (b) => new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), beyond = squares.length ? numbers(own('beyond.bin')) : [], { graph, places, stops } = whole();
  const far = (name, sheet) => round(houses(numbers(raw('far.bin', name)), read('far', name), sheet), beyond, squares, sheet === SOUTH ? 1 : 0);
  const files = new Map([...cut(graph, places, stops), ...famous(read('landmarks'), more, SOUTH ? [...read('landmarks', 'south'), ...moreSouth] : []), ...far('map', CENTRE)]);
  if (SOUTH) for (const [k, v] of far('south', SOUTH)) files.set(/^far(\.bin)?$/.test(k) ? `notia/${k}` : k, v); // the folder keeps its name: pages that are open ask for it
  const rim = own('rim.bin'); // houses that the map was made without: tools/rim.mjs
  for (const [k, [from, n]] of Object.entries(RIM)) files.set(`rim/${k}`, rim.subarray(from * 2, (from + n) * 2));
  const { squares: wood } = await import('./poles.mjs'), rows = wood(numbers(own('poles.bin') || Buffer.alloc(0)));
  for (const k of new Set(FOLDERS.flatMap((f) => readdirSync(inPublic(`${f}/c`))).map((f) => f.split(/[_.]/, 2).map((n) => n >> 3).join('_')))) files.set(`poles/${k}`, Buffer.from(Int16Array.from(rows.get(k) || []).buffer)); // also where there are none, or a page would ask for nothing
  const { houses: standing } = await import('./more.mjs'), { drawn } = await import('../src/game/walls.js'), { SHEETS } = await import('../src/game/sheets.js');
  files.set('walls.bin', drawn(SHEETS.flatMap((f) => readdirSync(inPublic(`${f}/c`)).flatMap((c) => [...standing(inPublic(`${f}/c/${c}`), ...c.split(/[_.]/, 2).map(Number))].map((h) => h.rings[0]))))); // for the city server alone
  rmSync(to, { recursive: true, force: true });
  let sum = 0;
  for (const [name, v] of files) {
    const plain = v instanceof Uint8Array, path = new URL(name + (!plain ? '.json' : name.endsWith('.bin') ? '' : '.bin'), to), what = plain ? v : JSON.stringify(v);
    mkdirSync(new URL('.', path), { recursive: true });
    writeFileSync(path, what);
    sum += what.length;
  }
  console.log(`${files.size} pieces, ${Math.round(sum / 1024)} KB, in ${((performance.now() - began) / 1000).toFixed(1)} s`);
  done(fileURLToPath(to));
}
