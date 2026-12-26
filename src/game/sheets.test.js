import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { momentOf } from './clock.js';
import { central } from '../../tools/geo.mjs';
import { cut } from '../../tools/pieces.mjs';
import { drawn } from '../../tools/south.mjs';
import { LIFTS } from '../cities/athens/lifts.js';
import { BUS, Flow, TROLLEY } from './flow.js';
import { FROM, LINES } from './lines.js';
import { Nav } from './nav.js';
import { Pieces, START, THERE } from './pieces.js';
import { Shut, MARCHES, MARKETS } from './shut.js';
import { both } from './sheets.js';
import { away } from './south.js';
import { DOORS, PLACES, SOUTHERN } from './doors.js';
import { EVERY, LONG, PARTS, Trams } from './tram.js';
import { Way } from './way.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../../public/${f}.json`, import.meta.url), 'utf8')), sheet = (n) => ({ graph: read(`${n}/graph`), places: read(`${n}/places`), stops: read(`${n}/stops`) });
const C = sheet('map'), D = sheet('south'), G = C.graph, S = D.graph, network = ({ graph, places, stops }) => new Nav().read(graph, places).serve(stops), centre = () => network(C), joined = () => network(both(C, D));
/** Is that street, or its junction, not as it is without the south? */
const other = (nav) => { const now = new Set(S.now.nodes.map(([i]) => i)), streets = new Set(S.now.edges.map(([i]) => i)); return (e) => e.i >= G.edges.length || streets.has(e.i) || [e.a, e.b].some((n) => now.has(n) || nav.nodes[n].all.some((o) => o.i >= G.edges.length || streets.has(o.i))); };

/** Everything a network knows, without the objects that point at each other. */
function facts(nav) {
  const stop = (s) => s && `${s.e.i} ${s.dir} ${s.s.toFixed(3)} ${s.node} ${s.cl} ${s.ph} ${s.m.toFixed(2)} ${s.zebra} ${s.way.map(([e, d]) => e.i * d).join()}`, o = (l) => l?.map((q) => `${q.e.i} ${q.dir} ${q.to}`).join();
  return {
    names: nav.names,
    nodes: nav.nodes.map((n) => [n.x, n.z, n.cl, n.axis, n.hw, n.deg, n.cross, n.split, o(n.out), n.all?.map((e) => e.i).join(), o(n.buses)].join('|')),
    edges: nav.edges.map((e) => JSON.stringify({ ...e, ways: undefined, stop: [stop(e.stop?.[1]), stop(e.stop?.[-1])] })),
    stops: nav.stops.map(stop).sort(),
    cells: [...nav.hash.m].map(([k, l]) => `${k}: ${l.map((v) => `${v.e.i}.${v.k}`).join(' ')}`).sort(),
    halts: [...nav.halts].map(([k, l]) => k + JSON.stringify(l)).sort(),
    places: Object.entries(nav.places).map(([k, l]) => k + l.length), churches: nav.churches,
  };
}
test('the south was made for the centre that is here', () => {
  assert.deepEqual(S.after, [G.names.length, G.nodes.length, G.edges.length]);
});

test('nobody is sent to a place in the south where nothing is drawn', () => {
  const { edges } = joined(), out = new Set(edges.slice(G.edges.length).filter((e) => !e.pts.every((p) => drawn(...p))));
  assert.ok(out.size > 500, 'the data reaches further than the map');
  assert.deepEqual([...out].filter((e) => e.main), []);
  assert.deepEqual(D.stops.filter(([e]) => out.has(edges[e])), []);
  assert.deepEqual(D.places.addresses.filter((a) => out.has(edges[a[4]])), []);
});

test('no stop of a bus is there twice, also not on a street that both sheets have', () => {
  const all = both(C, D).stops.map(([e, side, d]) => [e, side, d].join());
  assert.equal(new Set(all).size, all.length);
});

test('away from the border the centre is what it was: lights, lanes, corners, closed streets', () => {
  const a = centre(), b = joined(), is = other(b), A = facts(a), B = facts(b);
  let seen = 0;
  for (const e of b.edges.slice(0, a.edges.length)) {
    const [x, z] = e.pts[0];
    if (is(e)) { assert.ok(x < -4000 || z > 2800, `${e.i} at ${x}, ${z}`); continue; }
    assert.equal(A.edges[e.i], B.edges[e.i]), seen++;
  }
  assert.ok(seen > a.edges.length - 700, `${seen} of ${a.edges.length}`);
  const closed = (nav) => { const all = []; for (let day = 9000; day < 9060; day++) { const s = new Shut(nav); s.set(momentOf(day, 6)); all.push(...s.today.map((o) => o.where + [...o.edges].map((e) => e.i))); } return [...new Set(all)].sort(); };
  assert.deepEqual(closed(a), closed(b));
  assert.ok(closed(a).length === MARKETS.length + MARCHES.length);
});

test('there is a way from Syntagma to Piraeus and to Glyfada, and back', () => {
  const nav = joined(), ways = new Way(nav, []), at = ([x, z]) => nav.nearest(x, z, 200, (e) => e.main && e.cls < 5), S = [60, 20];
  for (const [there, km] of [[[-8020, 2950], 11], [[1050, 12300], 15]]) for (const [from, to] of [[S, there], [there, S]]) {
    const a = at(from), b = at(to), legs = ways.route(a, 0, { ...b, x: b.x, z: b.z }), long = legs.reduce((s, l) => s + l.e.len, 0) / 1000;
    assert.ok(Math.abs(long - km) < 3, `${long} km`);
  }
});

const KNOWN = [['στο Σύνταγμα', 'Syntagma', 79, 1], ['στην Ομόνοια', 'Omonia', -610, -984]];
/** Somebody at the wheel, in a city with or without the south, who drives well. */
async function driver(nav, x, z, more) {
  const kept = {};
  globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => (kept[k] = v) };
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
  globalThis.location ??= new URL('http://localhost/?q=light');
  const { Fares } = await import('./fares.js'), h = nav.nearest(x, z, 200, (e) => e.main && e.cls < 4), [cx, cz, dx, dz] = nav.at(h.e, h.s, 1), car = { x: cx, z: cz, h: Math.atan2(dz, dx) };
  return Object.assign(Object.create(Fares.prototype), { g: { nav, car, sound: { recorded: () => false } }, ways: new Way(nav, KNOWN), p: { voice: 'anna' }, done: 40, good: 40, stars: [5, 5, 5], lately: [], outside: 0, tourist: false }, more);
}

test('the traffic goes over the border', () => {
  const nav = joined(), flow = new Flow(nav, 40), me = { x: -3500, z: 3300, h: 0, v: 0, fresh: true };
  let crossed = 0;
  for (let k = 0; k < 900; k++) (flow.time += 0.1), flow.fill([me], 13), flow.step(0.1, [me], 0), (me.fresh = false), (crossed += flow.cars.some((c) => c.route[c.i].e?.i >= G.edges.length));
  assert.ok(flow.cars.length > 15 && crossed > 100, `${flow.cars.length} cars, ${crossed}`);
});
test('the bridges are those that are switched on', () => {
  const nav = joined(), up = nav.edges.filter((e) => e.up).map((e) => e.i);
  assert.deepEqual(up.filter((i) => i < G.edges.length).length, new Set(LIFTS.map(([i]) => i)).size);
  assert.ok(up.filter((i) => i >= G.edges.length).length > 150);
  assert.equal(centre().edges.filter((e) => e.up).length, LIFTS.length);
});

test('all the well-known places of the south are there, and a cab gets to them from Syntagma and back', () => {
  const nav = joined(), ways = new Way(nav, KNOWN), here = nav.nearest(73, 40, 100, (e) => e.main && e.cls < 4), back = { x: here.x, z: here.z, px: here.x, pz: here.z, e: here.e, s: here.s, en: '' }, list = nav.places.famous.slice(centre().places.famous.length);
  assert.deepEqual(list.map((f) => f[1]), SOUTHERN.map((f) => f[1]));
  assert.equal(new Set([...DOORS, ...PLACES, ...SOUTHERN].map((f) => f[1])).size, DOORS.length + PLACES.length + SOUTHERN.length);
  for (const [, en, x, z, i, px, pz] of list) {
    const D = { x: x / 10, z: z / 10, px: px / 10, pz: pz / 10, e: nav.edges[i], en }, s = nav.nearest(D.x, D.z, 5, (e) => e === D.e).s, [, , dx, dz] = nav.at(D.e, s, 1), far = Math.hypot(D.x - here.x, D.z - here.z), [, , ex, ez] = nav.at(here.e, here.s, 1);
    assert.equal(away(D), 0, en);
    assert.ok(Math.hypot(D.px - D.x, D.pz - D.z) < 82, `${en}: the door is far from the cab`);
    for (const w of [ways.plan({ x: here.x, z: here.z, h: Math.atan2(ez, ex) }, { ...D, s }), ways.plan({ x: D.x, z: D.z, h: Math.atan2(dz, dx) }, back)]) assert.ok(w && w.dist < far * 1.35 + 1800, `${en}: ${w?.dist} for ${far}`);
  }
});

test('the hospitals of the south are where the buses stop for them', () => {
  const nav = joined();
  for (const [en, name] of [['Asklipieio Hospital', 'ΝΟΣΟΚΟΜΕΙΟ'], ['Tzaneio Hospital', 'ΤΖΑΝΕΙΟ']]) {
    const [, , x, z] = nav.places.famous.find((f) => f[1] === en);
    assert.ok(D.stops.some((s) => s[6] === name && Math.hypot(s[3] - x, s[4] - z) < 200), `${en} is not at the stop ${name}`); // in decimetres: 20 m
  }
});

test('a passenger for the south is a rare one, and never one of a beginner', async () => {
  const nav = joined(), ends = async (n, x, z, more) => { const f = await driver(nav, x, z, more); return Array.from({ length: n }, () => f.destination()); };
  const down = (await ends(3600, 73, 40)).filter((d) => !away(d)), share = down.length / 3600;
  assert.ok(share > 0.065 && share < 0.102, `${share} of those in the centre`);
  assert.ok(down.every((d) => SOUTHERN.some((s) => s[1] === d.en)) && new Set(down.map((d) => d.en)).size > 25);
  assert.ok((await ends(400, 73, 40, { done: 1, good: 1 })).every((d) => away(d)));
  const up = (await ends(300, -7600, 3700)).filter((d) => away(d) > 0).length;
  assert.ok(up > 60 && up < 150, `${up} of 300 go back to the centre`);
});

test('an address in the south says which town it is in', async () => {
  const nav = joined(), f = await driver(nav, -2300, 3600), asked = Array.from({ length: 1200 }, () => f.destination()).filter((d) => /, \D/.test(d.el)), towns = new Set(asked.map((d) => d.el.split(', ')[1]));
  assert.ok(towns.has('Καλλιθέα') && towns.has('Νέα Σμύρνη') && towns.has('Παλαιό Φάληρο'), [...towns].join());
  assert.ok(asked.some((d) => /, στ(ην|ον|η|ο|ου) [Α-Ω]/.test(d.ask[0])) && asked.every((d) => !/undefined/.test(d.ask.join() + d.el + d.en)));
  assert.ok(nav.places.addresses.every((a) => (a[8] === undefined ? central(a[2] / 10, a[3] / 10) : nav.towns[a[8]])));
});

const now = 1.75e9, rails = () => { const T = new Trams(G.tram); for (const _ of T.add(S.tram)); return T; }; // seconds, as the clock of the city has them
const drive = (T, t, secs, cars, each) => { for (const end = t + secs; t < end; ) T.drive((t += 0.1), { cabs: [], cars: cars(t), around: () => cars(t) }), each?.(t); return t; };

test('the trams of the centre are where they are without the south, and go on from there', () => {
  const a = new Trams(G.tram), b = rails(), lines = b.lines.map((l) => [l.to, l.stops.length]);
  assert.deepEqual(lines, [['ΣΥΝΤΑΓΜΑ', 8], ['ΠΙΚΡΟΔΑΦΝΗ', 8], ['ΠΙΚΡΟΔΑΦΝΗ', 10], ['ΣΥΝΤΑΓΜΑ', 10], ['ΑΣΚΛΗΠΙΕΙΟ ΒΟΥΛΑΣ', 37], ['ΑΚΤΗ ΠΟΣΕΙΔΩΝΟΣ', 37]]);
  for (let t = now; t < now + EVERY; t += 7.3) {
    const inTown = (T) => T.at(t).filter((o) => o.line < 2 && !o.rest).map((o) => `${o.id} ${o.line} ${o.s.toFixed(3)} ${o.v.toFixed(3)}`).sort();
    assert.deepEqual(inTown(b), inTown(a));
  }
  const [x, z] = b.lines[1].rail.at(b.lines[1].rail.len), [u, w] = b.lines[2].rail.at(LONG);
  assert.ok(Math.hypot(x - u, z - w) < 1, `${x}, ${z} and ${u}, ${w}`);
});
test('no two of them are ever in the same place in the south, and each waits at every stop', () => {
  const T = rails(), waits = new Map();
  for (let t = now; t < now + EVERY; t += 1) {
    const all = T.at(t);
    for (const o of all) if (o.stop) waits.set(o.line + o.stop.name, (waits.get(o.line + o.stop.name) || 0) + 1);
    const parts = all.map((o) => T.parts(o));
    parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => a.forEach(([x, z, h], m) => b.forEach(([u, w, g], n) => {
      if (Math.hypot(u - x, w - z) > 8) return;
      const side = Math.abs(-(u - x) * Math.sin(h) + (w - z) * Math.cos(h)), along = Math.abs((u - x) * Math.cos(h) + (w - z) * Math.sin(h));
      assert.ok(side > 2.4 || along > (PARTS[m] + PARTS[n]) / 2 || Math.abs(Math.sin(h - g)) > 0.5, `${side} m apart at ${x}, ${z}`);
    }))));
  }
  T.lines.forEach((line, l) => line.stops.forEach((s, i) => {
    const long = waits.get(l + s.name) + (i ? 0 : waits.get((l ^ 1) + s.name) || 0); // where a line begins it has been standing since it came
    assert.ok(long >= 14, `${line.to}: ${s.name} ${long}`);
  }));
});
test('with nobody in the way the trams of the south keep to the timetable', () => {
  const T = rails();
  drive(T, now, 1200, () => [], () => assert.equal(T.late.size, 0));
});
test('a tram that was held up in the south is late, does not run into another one, and is on time again later', () => {
  for (const [line, far] of [[2, 2400], [4, 5000], [5, 9000]]) {
    const T = rails(), { rail } = T.lines[line], a = T.at(now).filter((o) => o.line === line && o.s < far - 60).sort((p, q) => q.s - p.s)[0], [x, z, tx, tz] = rail.at(far), car = { x, z, h: Math.atan2(tz, tx) + 1.2, v: 0, len: 4.6, hw: 0.9 };
    let late = 0;
    const apart = (t) => {
      late = Math.max(late, T.late.size);
      if (Math.round(t * 10) % 20) return;
      const all = T.at(t).map((o) => [o, T.parts(o)]);
      all.forEach(([p, a], i) => all.slice(i + 1).forEach(([q, b]) => { for (const [x, z] of a) for (const [u, w] of b) assert.ok(Math.hypot(u - x, w - z) > 2.4, `${p.line} at ${p.s} and ${q.line} at ${q.s} met`); }));
    };
    const t = drive(T, now, 560, () => [car], apart), o = T.at(t).find((o) => o.id === a.id);
    assert.ok(o.line === line && o.s < far, `it is at ${o.s} of line ${o.line}, and the car at ${far}`);
    assert.ok(late > 1, 'those behind it wait too');
    drive(T, t, 3600, () => [], apart);
    assert.equal(T.late.size, 0, `line ${line}: still late`);
  }
});

test('a bus in the south shows a line that stops nearby, and one in the centre none of those', () => {
  const nav = joined(), flow = new Flow(nav, 0), rows = D.stops, seen = new Set(), away = [], all = (n) => rows.filter((r) => r[7].split(' ').includes(n)).map((r) => [r[3] / 10, r[4] / 10]);
  assert.ok(LINES.length <= 32, 'there is no room for more of them on the picture (src/actors/heavy.js)');
  const where = new Map(LINES.map((l) => [l, all(l.split(' ')[0])]));
  for (const [l, at] of where) assert.ok(at.length > 3, `${l} has no stops`);
  for (const [kind, wired] of [[BUS, false], [TROLLEY, true]]) for (const e of nav.edges) for (const dir of [1, -1]) {
    if (!(e.i % 3) || !flow.fits(e, dir, wired)) continue;
    const [x, z] = nav.at(e, e.len / 2), look = flow.looks(kind, x, z, 777);
    if (central(x, z)) { assert.ok(look < FROM); continue; }
    const line = LINES[look - FROM], far = Math.min(...where.get(line).map(([a, b]) => Math.hypot(a - x, b - z)));
    assert.equal(line.split(' ')[0].endsWith('*'), wired), seen.add(line);
    away.push(far);
  }
  away.sort((p, q) => p - q);
  assert.ok(away[Math.floor(away.length * 0.9)] < 500 && away.at(-1) < 2000, `${away[Math.floor(away.length * 0.9)]} and up to ${away.at(-1)} m from its stops`);
  assert.ok(seen.size > LINES.length - 4, `${seen.size} of ${LINES.length}: not ${LINES.filter((l) => !seen.has(l))}`);
  assert.equal(new Flow(centre(), 0).looks(BUS, -3000, 2000, 777), 777 % FROM);
});

test('a passenger still knows the way when the driver takes them to the other end of the map instead', async () => {
  const T = both(C, D), whole = network(T), files = cut(T.graph, T.places, T.stops), known = whole.places.famous.map((f) => [f[0], f[1], f[2] / 10, f[3] / 10]);
  const spot = (nav, [x, z]) => { const h = nav.nearest(x, z, 1500, (e) => e.main && e.cls < 6); return { x: h.x, z: h.z, px: h.x, pz: h.z, e: h.e, s: h.s, en: '' }; };
  for (const [from, to, instead] of [[[-857, -1011], [700, 1300], [2811, 13454]], [[-600, -4000], [1500, -6500], [2811, 13454]]]) {
    const pieces = new Pieces(new Nav(), async (k) => structuredClone(files.get(k))), here = new Way(pieces.nav, known), quiet = async () => { while (pieces.work.length || [...pieces.here.values()].some((q) => !q.in)) await new Promise((go) => setTimeout(go, 0)); };
    const A = spot(whole, from), [, , dx, dz] = whole.at(A.e, A.s, 1), car = { x: A.x, z: A.z, h: Math.atan2(dz, dx) };
    await pieces.begin({ x: A.x, z: A.z, ...START }), pieces.update(car, true), await quiet(), await pieces.hold('ride', [{ x: to[0], z: to[1], ...THERE }]);
    const dest = spot(pieces.nav, to);
    let plan = here.plan(car, dest), n = 0;
    await pieces.hold('ride', pieces.along(dest, plan.legs));
    for (const { e, dir } of new Way(whole, known).route(A, car.h, spot(whole, instead))) for (let s = 0; s < e.len; s += 60) {
      const [x, z, c, d] = whole.at(e, s, dir);
      Object.assign(car, { x, z, h: Math.atan2(d, c) }), pieces.update(car, true);
      if (n++ % 2) await quiet();
      plan = here.plan(car, dest, plan); // it used to stop here, at a junction of the old way that the page had let go of
      assert.ok(plan, `no way back from ${Math.round(x)}, ${Math.round(z)}`);
    }
  }
});
