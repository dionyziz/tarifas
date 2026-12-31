// The older and the newer code of the traffic (`quick` in src/game/flow.js) held against each other, for as long as there are both.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ready } from '../src/game/ready.js';
import { Quarters, together } from './quarters';
import { type Driver, streets } from './traffic';

const START = Date.UTC(2026, 11, 29, 16, 30), MANY = 3, chance = Math.random; // half past six in the evening
/** The same row of numbers every time. */
const row = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
afterEach(() => void (Math.random = chance));
const nav = ready(streets()) as any;
/** Drivers who go up and down their street, some fast enough for the traffic ahead of them to be filled in, and some who stand. */
const drivers = (n: number) => {
  const r = row(7), all = Array.from({ length: n }, (_, i) => {
    for (;;) { const hit = nav.nearest((r() - 0.5) * 4000, (r() - 0.5) * 4000, 200, (e: any) => e.main && e.cls < 4 && e.len > 60); if (hit) return { id: `d${i}`, e: hit.e, pace: i % 4 ? 3 + r() * 11 : 0, from: r() * 100 }; }
  });
  return (secs: number): Driver[] => all.map(({ id, e, pace, from }) => {
    const way = (from + pace * secs) % (2 * e.len), dir = way < e.len ? 1 : -1, [x, z, dx, dz] = nav.at(e, way < e.len ? way : way - e.len, dir);
    return { id, x, z, h: Math.atan2(dz, dx), v: pace, here: true };
  });
};
async function drive(quick: boolean, steps: number, each: (k: number, cars: any[]) => void) {
  Math.random = row(1);
  const { all, sheets, crews } = together(Array.from({ length: MANY }, () => ready(streets())) as never), s = new Quarters(nav, crews, sheets), who = drivers(24);
  for (const q of all) q.flow.quick = quick;
  (s as any).balance = () => {}; // it moves the borders by how long a step took
  for (let k = 1; k <= steps; k++) await s.tick(START + k * 100, who(k / 10)), each(k, all.flatMap((q) => q.flow.cars));
}

test('the newer code of the traffic has every car in the same place as the older, to the last bit', { timeout: 300_000 }, async () => {
  const was: number[][] = [], of = (cars: any[]) => cars.flatMap((c) => [c.n, c.x, c.z, c.h, c.v, c.s, c.side, c.a, c.route[c.i].e?.i ?? -1]);
  await drive(false, 400, (k, cars) => void (was[k] = of(cars)));
  assert.ok(was[400].length / 9 > 500, `${was[400].length / 9} cars`);
  await drive(true, 400, (k, cars) => { const is = of(cars), at = is.findIndex((v, i) => !Object.is(v, was[k][i])); assert.ok(at < 0 && is.length === was[k].length, `step ${k}, car ${Math.floor(at / 9)} of ${cars.length}, number ${at % 9}: ${was[k][at]} is now ${is[at]}`); });
});

for (const quick of [true, false]) test(`a city goes on with the same cars when it starts again with the ${quick ? 'newer' : 'older'} code`, { timeout: 300_000 }, async () => {
  const who = drivers(24), city = (quick: boolean) => {
    const { all, sheets, crews } = together(Array.from({ length: MANY }, () => ready(streets())) as never);
    for (const q of all) q.flow.quick = quick;
    const s = new Quarters(nav, crews, sheets);
    return { s, cars: () => new Map([...all.flatMap((q) => q.flow.cars as any[]), ...((s as any).come.flat() as any[])].map((c) => [c.n, c])) }; // those that are just going over a border are in none of the quarters
  };
  Math.random = row(1);
  const a = city(!quick), b = city(quick);
  for (let k = 1; k <= 200; k++) await a.s.tick(START + k * 100, who(k / 10));
  assert.equal(await b.s.load(JSON.parse(JSON.stringify(await a.s.save()))), true);
  const was = a.cars(), is = b.cars();
  assert.ok(was.size > 400 && is.size > was.size * 0.99, `${is.size} of ${was.size}`);
  for (const [n, c] of is) { const o = was.get(n); assert.ok(o && Math.hypot(o.x - c.x, o.z - c.z) < 0.11 && o.v === c.v && o.kind === c.kind, `car ${n}`); }
  for (let k = 201; k <= 300; k++) await b.s.tick(START + k * 100, who(k / 10));
  const later = b.cars(), left = [...is.keys()].filter((n) => later.has(n)).length;
  assert.ok(left > is.size / 2, `${left} of ${is.size} are still there ten seconds later`);
  assert.ok([...later.values()].filter((c) => { const o = was.get(c.n); return o && Math.hypot(o.x - c.x, o.z - c.z) > 5; }).length > 100, 'they drive on');
});
