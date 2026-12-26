import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { BLACK } from '../src/game/flow.js';
import { unpack } from '../src/game/wire.js';
import { Part } from './quarter';
import { Quarters, quarters, threads, together } from './quarters';
import { type Driver, Streets, streets } from './traffic';

const START = Date.UTC(2026, 0, 1, 19), json = <T>(o: T): T => JSON.parse(JSON.stringify(o));
const nav = streets(), navs = [streets(), streets(), streets()]; // each quarter has a map of its own, as each thread has
const at = (x: number, z: number) => { const { x: a, z: b } = nav.nearest(x, z, 400, (e: { main: boolean; cls: number }) => e.main && e.cls < 4)!; return { x: a, z: b }; };
const driver = (id: string, x: number, z: number): Driver => ({ id, ...at(x, z), h: 0, v: 0, here: true });
const town = [[73, 40], [-610, -984], [150, 2050], [600, -300], [1160, -1387]].map(([x, z], i) => driver('abcde'[i], x, z));
/** What a page knows, which must never be told anything that does not fit. */
function page() {
  const cars = new Map<number, any>();
  return { cars, hear(b: Uint8Array | null) {
    if (!b) return;
    const { gone, fresh, moved } = unpack(b.buffer as ArrayBuffer);
    for (const id of gone) assert.ok(cars.delete(id), 'gone, but never there');
    for (const f of fresh) assert.ok(!cars.has(f.id), 'twice'), cars.set(f.id, { ...f });
    for (const m of moved) assert.ok(cars.has(m.id), 'moves, but never came'), Object.assign(cars.get(m.id)!, m);
  } };
}
/** So many quarters, one after the other in this thread. */
function city(many: number, drivers: Driver[]) {
  const { all, sheets, crews } = together(navs.slice(0, many)), said: [string, any][] = [], s = new Quarters(nav, crews, sheets, (id, m) => said.push([id, m])), pages = drivers.map(page);
  let now = START;
  const go = async (secs: number, each: () => void = () => {}) => {
    for (let k = 0; k < Math.round(secs * 10); k++) await s.tick((now += 100), drivers), drivers.forEach((d, i) => pages[i].hear(s.frame(d.id))), each();
  };
  return { s, all, said, pages, go, cars: () => all.flatMap((q, at) => (q.flow.cars as any[]).map((c) => Object.assign(c, { at }))) };
}

test('as many quarters as there are processors to spare, and one where there are only two', () => assert.deepEqual([1, 2, 3, 4, 6, 16].map((n) => quarters(n)), [1, 1, 1, 2, 4, 4]));

test('three quarters: every car is there once, goes over the borders without a jump and without waiting, and the pages notice nothing', { timeout: 180_000 }, async () => {
  const { s, all, go, cars, pages } = city(3, town), was = new Map<number, any>(), whose = new Map<number, number>(), waited = new Map<number, number>();
  const many: number[] = [], alone: number[] = [], usual = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1]; // once in a hundred minutes a street jams, and for a while there are more
  let over = 0;
  await go(1); // the very first step is a long one
  await go(60, () => {
    (s as any).thin = 1; // or on a slow machine the streets become emptier, and here not as much as with the one below
    const told = (s as any).cars as any[], now = cars();
    for (const all of [told, now]) assert.equal(new Set(all.map((c) => c.n)).size, all.length, 'somebody is there twice');
    for (const c of now) {
      const P = c.route[c.i], { e, dir } = P.lane ? P : P.from, w = was.get(c.n), t = (s as any).seen.get(c.n);
      assert.ok(((all[c.at].flow as any).part as Part).mine(e as never, dir) || c.boxes?.length, 'it is in the wrong quarter');
      if (w && whose.get(c.n) !== c.at) over++, assert.ok(Math.hypot(w.x - t.x, w.z - t.z) < Math.max(w.v, t.v, 1) * 0.45 + 2.5, `it has jumped from ${w.x}, ${w.z} to ${t.x}, ${t.z}`);
      const n = c.v < 0.5 && c.why === 'junction border' ? (waited.get(c.n) || 0) + 1 : 0;
      waited.set(c.n, n), whose.set(c.n, c.at), assert.ok(n < 50, 'nobody lets it over the border');
    }
    many.push(now.length), was.clear();
    for (const { n, x, z, v } of told) was.set(n, { x, z, v });
  });
  assert.ok(over > 20, `${over} went over a border`);
  assert.ok(all.every((q) => q.flow.cars.length > 40) && all.reduce((n, q) => n + q.flow.guests.length, 0) > 60, all.map((q) => `${q.flow.cars.length} and ${q.flow.guests.length} guests`).join(', '));
  const one = new Streets(nav);
  (one as any).spare = () => {};
  for (let k = 1; k <= 300; k++) one.tick(START + k * 100, town), alone.push(one.flow.cars.length);
  assert.ok(Math.abs(usual(many) / usual(alone) - 1) < 0.15, `${usual(many)} cars, and ${usual(alone)} where one drives them all`);
  for (const [i, p] of pages.entries()) assert.ok([...p.cars.values()].filter((c) => Math.hypot(c.x - town[i].x, c.z - town[i].z) < 250).length > 15);
});

test('the border moves to whoever has less to do, and takes the cars along', async () => {
  const { s, all, go } = city(2, town), [z] = [s.borders];
  assert.deepEqual(z, []);
  await go(10);
  const [from] = s.borders, n = all[0].flow.cars.length, side = s as unknown as { balance(done: object[], a: number, b: number): void };
  for (let k = 0; k < 200; k++) side.balance([{ spent: 40 }, { spent: 10 }], 0, 0);
  const [to] = s.borders;
  assert.ok(to < from - 300, `from ${from} to ${to}`);
  await go(6);
  assert.ok(all[0].flow.cars.length < n * 0.9 && (all[0].flow.cars as any[]).every((c) => c.boxes?.length || c.z < s.borders[0] + 900), `${all[0].flow.cars.length} of ${n}`);
});

test('what several quarters leave behind one can go on with, and the other way round', async () => {
  const { s, go } = city(3, town);
  await go(30);
  const was = json(await s.save()), one = new Streets(nav);
  assert.ok(one.load(was));
  const now = (cars: any[]) => new Map(cars.map((c) => [c.id, c])), a = now((s as any).cars), b = now(one.flow.cars as any[]);
  assert.ok(a.size > 100 && !b.has(undefined as never));
  assert.deepEqual([...b.keys()].sort(), [...a.keys()].sort());
  for (const [id, c] of a) assert.ok(Math.hypot(b.get(id).x - c.x, b.get(id).z - c.z) < 0.02 && b.get(id).kind === c.kind && b.get(id).look === c.look, `${id}`);
  for (let k = 1; k < 50; k++) one.tick(was.last + k * 100, town);
  assert.equal(new Set((one.flow.cars as any[]).map((c) => c.n)).size, one.flow.cars.length); // the new ones have numbers of their own
  // and on to two
  const back = json(one.save()), two = city(2, town);
  assert.ok(await two.s.load(back));
  assert.deepEqual([two.s.state.cars, two.cars().length], [back.cars.length, back.cars.length]);
  await two.s.tick(back.last + 100, town);
  const c = now((two.s as any).cars), kept = back.cars.filter((o: any) => c.has(o.id));
  assert.ok(kept.length > back.cars.length * 0.9 && kept.every((o: any) => Math.hypot(c.get(o.id).x - o.x, c.get(o.id).z - o.z) < 8 && c.get(o.id).look === o.look), `${kept.length} of ${back.cars.length}`);
  await two.go(0);
  assert.equal(new Set(two.cars().map((c) => c.n)).size, two.cars().length);
});

test('whoever runs into a car stops it, whichever quarter it is in', async () => {
  const { s, go, cars } = city(3, town);
  await go(10);
  for (const at of [0, 1, 2]) {
    const near = () => town.map((d) => ({ d, c: cars().find((c) => c.at === at && c.v > 3 && Math.hypot(c.x - d.x, c.z - d.z) < 90) })).find((o) => o.c); // one that is further from everybody may be taken away in the meantime
    for (let k = 0; k < 60 && !near(); k++) await go(0.5);
    const d = near()!, { x, z } = d.d;
    Object.assign(s.pages.get(d.d.id)!, { x: d.c.x + 3, z: d.c.z });
    const seen = (s as any).seen.get(d.c.n), { v } = d.c;
    s.hit(d.d.id, seen.id);
    await go(1.5);
    const c = [...cars(), ...(s as any).come.flat()].find((c) => c.n === d.c.n); // one that goes over a border just now is with neither of the two
    assert.ok(c.struck > 0 && c.v < Math.max(1, v - 10), `${at}: ${c.struck}, from ${v} to ${c.v}`); // 9 m/s less in a second
    Object.assign(d.d, { x, z });
  }
});

test('the black saloon follows across a border, and the page hears of it all the way', { timeout: 120_000 }, async () => {
  const d = driver('a', 73, 40), { s, all, said, go, cars } = city(2, [d]);
  const side = s as unknown as { balance(): void; borders: number[] };
  side.balance = () => {}; // or on a slow machine the streets become emptier, and the border moves
  await go(1);
  s.tail('a', 1, 62);
  await go(0.2);
  assert.deepEqual(said.splice(0), [['a', { t: 'tail', n: 1, gone: true }]], 'nobody has been anywhere yet');
  const own = (all[0].flow as any), P = own.lane(nav.nearest(73, 40, 400, (e: { main: boolean; cls: number }) => e.main && e.cls < 4)!.e, 1, 0), car = own.make(own.lane(navs[0].edges![P.e.i], 1, 0), 0, {});
  own.plan(car);
  const onTheWay = () => (s as any).come.flatMap((cars: any[], at: number) => cars.map((c) => ({ ...c, at }))); // between two steps a car that changes over is in neither of them
  const black = () => [...cars(), ...onTheWay()].filter((c) => c.look === BLACK && c.tail);
  const drive = (secs: number) => go(secs, () => {
    if (black().some((c) => Math.hypot(c.x - d.x, c.z - d.z) > 90)) return void (d.v = 0); // it has to stop at red lights, and would lose sight of us
    car.s += 0.7;
    while (car.s >= car.route[car.i].len) car.s -= car.route[car.i++].len;
    own.plan(car), own.pose(car), Object.assign(d, { x: car.x, z: car.z, h: car.h, v: 7 });
  });
  await drive(40);
  let n = 1;
  for (; n < 30 && !said.some(([, m]) => m.car !== undefined); await drive(1)) s.tail('a', ++n, 62);
  const { car: id } = said.findLast(([, m]) => m.car !== undefined)![1];
  assert.equal(black().length, 1);
  assert.equal((s as any).seen.get(black()[0].n).id, id);
  // now the other one looks after all of it
  const first = black()[0].at;
  s.borders = [first ? 1e5 : -1e5], said.splice(0);
  for (let k = 0; k < 60 && !cars().some((c) => c.look === BLACK && c.at !== first); k++) await drive(0.5); // it goes as soon as it is out of the junction
  assert.deepEqual(black().map((c) => c.at), [1 - first]);
  const [c] = black(), { hops } = c;
  c.hops = (hops ?? 0) + 5; // as if it had come into other streets. Not counted yet, if you have only just turned: and 5 more than nothing is no number
  await go(0.5);
  assert.ok(said.length && said.every(([, m]) => m.car === id && !m.gone), JSON.stringify({ said, hops: `${hops}, ${c.hops}`, here: cars().includes(c), known: all.map((q) => (q as any).pages.get('a')?.tail?.said) }));
  // it is still the same after a change of city, and goes when it is told to
  const was = json(await s.save()), one = new Streets(nav);
  one.load(was);
  assert.equal((one.pages.get('a')!.tail?.c as any)?.look, BLACK);
  s.dismiss('a');
  await drive(1);
  assert.equal(black().length, 0);
});

test('with a thread for each it is the same', { timeout: 120_000 }, async () => {
  const { crews, sheets } = await threads(2), s = new Quarters(nav, crews, sheets), pages = town.map(page);
  after(() => s.end());
  for (let k = 1; k <= 100; k++) {
    const step = s.tick(START + k * 100, town);
    if (k === 50) assert.equal(await s.tick(START + k * 100, town), false); // the one before is not done yet
    assert.equal(await step, true);
    town.forEach((d, i) => pages[i].hear(s.frame(d.id)));
  }
  assert.ok(s.state.cars > 150 && s.since().busy! > 0, `${s.state.cars} cars`);
  await assert.rejects(crews[0].ask('take', { was: null as never, borders: [] })); // what goes wrong over there is heard of here
  const was = await s.save();
  assert.equal(was.cars.length, s.state.cars);
  s.end();
});
