import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { BUS, COACH, Flow, HALF, LENS, MOTO, POLICE, TROLLEY, USUAL } from './flow.js';
import { Nav, lightState } from './nav.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../../public/map/${f}.json`, import.meta.url), 'utf8'));
const nav = new Nav().read(read('graph'), null).serve(read('stops')), wired = nav.edges.some((e) => e.wire);
// the same run every time
let seed = 1;
before(() => (Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647));

/** Do two vehicles stand in the same place? A hand's breadth does not count. */
function touch(a, b, less = 0.15) {
  const dx = b.x - a.x, dz = b.z - a.z, La = a.len / 2 - less, Lb = b.len / 2 - less, wa = a.hw - less, wb = b.hw - less;
  if (dx * dx + dz * dz > (La + Lb + 2) ** 2) return false;
  const ca = Math.cos(a.h), sa = Math.sin(a.h), cb = Math.cos(b.h), sb = Math.sin(b.h), c = Math.abs(ca * cb + sa * sb), s = Math.abs(ca * sb - sa * cb);
  return Math.abs(dx * ca + dz * sa) < La + Lb * c + wb * s && Math.abs(dz * ca - dx * sa) < wa + Lb * s + wb * c && Math.abs(dx * cb + dz * sb) < Lb + La * c + wa * s && Math.abs(dz * cb - dx * sb) < wb + La * s + wa * c;
}
/** Traffic around somebody who stands at the kerb and looks around. */
function stand(x, z, hour, secs, each) {
  seed = 7;
  const flow = new Flow(nav, USUAL), at = nav.nearest(x, z, 200, (e) => e.main && e.cls < 4), me = { x: at.x, z: at.z, h: 0, v: 0, fresh: true };
  for (let k = 1; k <= secs * 10; k++) (flow.time = 1000 + k / 10), (me.h = k * 0.005), flow.fill([me], hour), flow.step(0.1, [me], 0), each(flow, k);
  return flow;
}

test('buses in a crossroads without lights: nobody runs into them, and nobody waits for ever', () => {
  // two streets with two lanes each way, and others that join their ends: a bus does not go where there is no way on
  const N = [[0, 0], [-160, 0], [160, 0], [0, -160], [0, 160], [-160, -160], [160, -160], [160, 160], [-160, 160]], town = new Nav().read({
    names: [['', '']], boundary: [], nodes: N.map(([x, z]) => [x * 10, z * 10]),
    edges: [[1, 0], [0, 2], [3, 0], [0, 4], [1, 5], [5, 3], [3, 6], [6, 2], [2, 7], [7, 4], [4, 8], [8, 1]].map(([a, b]) => [a, b, 1, 0, 0, 74, 50, 1, 4, [N[a], N[b]].flatMap(([x, z]) => [x * 10, z * 10]), 15, 0, 0]),
  });
  for (const first of [2, 3, 5]) {
    seed = first;
    const flow = new Flow(town, 0);
    let through = 0, touched = 0;
    for (let k = 0; k < 6000; k++) {
      if (k % 25 === 0) {
        const e = town.edges[Math.floor(Math.random() * 4)], dir = e.a === 0 ? -1 : 1, L = flow.lane(e, dir, Math.floor(Math.random() * 2)), kind = [BUS, BUS, 6, 0][Math.floor(Math.random() * 4)];
        const c = flow.make(L, LENS[kind] / 2, { kind, think: 0, free: true });
        if (!L.cars.some((o, i) => L.on[i] < 30)) c.v = 8, flow.plan(c), flow.add(c);
      }
      flow.time += 0.1;
      flow.step(0.1, [{ x: 0, z: 0, h: 0, has: 0, want: 0 }], 0);
      for (const c of [...flow.cars]) {
        if (c.route[c.i].lane && c.route[c.i].node !== 0 && c.s > c.route[c.i].len - 20) through++, flow.remove(c);
        if (c.stuck > 60) assert.fail(`${c.kind} waits for ${c.why}`);
      }
      flow.cars.forEach((a, i) => { for (let q = 0; q < i; q++) if (touch(a, flow.cars[q], 0.4)) touched++; }); // a bus that turns brushes those beside it, though not for long
      // whoever is in the junction with any part of it still has the right to be there
      for (const c of flow.cars) for (const s of [c.len / 2 - 1, 1 - c.len / 2]) { const [x, z] = flow.along(c, s, [0, 0, 0, 0]); if (Math.hypot(x, z) < 4) assert.ok(flow.boxes.get(0).has(c), 'somebody else was let in behind the middle of a bus'); }
    }
    assert.ok(through > 100 && touched < 30, `${through} got through, ${touched} times two of them were in the same place`);
  }
});

test('buses keep to streets they fit on, trolleys to their wires, and the others out of the bus lanes', { timeout: 120_000 }, () => {
  const seen = { [BUS]: new Set(), [TROLLEY]: new Set(), [COACH]: new Set() };
  let contra = 0, without = 0, under = 0;
  for (const [x, z] of [[-114, -483], [66, 6], [-1200, -3000]]) stand(x, z, 12, 90, (flow, k) => {
    if (k % 10) return;
    for (const c of flow.cars) {
      const P = c.route[c.i];
      if (!P.lane) continue;
      const { own, lo } = flow.lanes(P.e, P.dir), against = P.dir < 0 && P.e.one;
      if (c.kind >= BUS) {
        seen[c.kind].add(c);
        assert.ok(flow.fits(P.e, P.dir, false) || flow.fits(P.e, P.dir, true), `${c.kind} in ${nav.names[P.e.name][0]}`);
        if (against) contra++;
        if (c.kind === TROLLEY) P.e.wire ? under++ : without++;
      } else {
        assert.ok(!against, 'an ordinary car against the traffic');
        if (!c.free) assert.ok(P.k !== own && P.k >= lo, 'in the lane of the buses');
      }
    }
  });
  assert.ok(seen[BUS].size > 8, `${seen[BUS].size} buses`);
  if (wired) assert.ok(seen[TROLLEY].size > 4 && without < under * 0.05, `${seen[TROLLEY].size} trolleys, ${without} of ${under} times without wires`);
});

test('at Κηφισίας and Αλεξάνδρας nobody waits all evening: who stops at red leaves the junction to those who have green', () => {
  const since = new Map();
  let longest = 0, kept = 0;
  stand(2363, -1252, 18, 480, (flow, k) => {
    if (k % 10) return;
    for (const c of flow.cars) {
      const L = c.route[c.i], was = since.get(c), d = L.sig ? L.sig.s - c.s - c.len / 2 : -9;
      if (d > 0 && c.v < 0.1 && flow.state(L) === 2 && c.boxes?.some(([, T]) => c.route.indexOf(T) > c.i)) kept++;
      if (!was || c.halt || Math.hypot(c.x - was.x, c.z - was.z) > 6) since.set(c, { k, x: c.x, z: c.z });
      else longest = Math.max(longest, (k - was.k) / 10);
    }
  });
  assert.equal(kept, 0);
  assert.ok(longest < 240, `somebody has waited for ${longest} s`);
});
test('round a full square somebody gives up and turns off, and who has waited for long gets into a stream that never ends', { timeout: 120_000 }, () => {
  for (const [name, x, z, most] of [['Πλατεία Βαρνάβα', 756, 1099, 4], ['Συγγρού and Διάκου', -277, 744, 4]]) {
    const since = new Map(), long = new Set();
    stand(x, z, 18, 420, (flow, k) => {
      if (k % 10) return;
      for (const c of flow.cars) {
        const was = since.get(c);
        if (!was || c.halt || Math.hypot(c.x - was.x, c.z - was.z) > 6) since.set(c, { k, x: c.x, z: c.z });
        else if (k - was.k > 1800) long.add(c);
      }
    });
    assert.ok(long.size <= most, `${name}: ${long.size} have waited for three minutes`);
  }
});
test('an avenue does not stop for whoever comes out of a small street', { timeout: 120_000 }, () => {
  let all = 0, small = 0, late = 0;
  const held = new Set();
  for (const [x, z] of [[2830, -2006], [26, -3638]]) { // Λασκαρίδου into Κηφισίας, Αμοργού into Πατησίων
    const N = nav.nodes.findIndex((N) => N?.deg > 2 && Math.hypot(N.x - x, N.z - z) < 3), here = new Map();
    assert.ok(N >= 0, 'that crossroads is somewhere else now');
    stand(x, z, 14.5, 260, (flow, k) => {
      for (const c of flow.cars) {
        const L = c.route[c.i], at = L.lane && c.route[c.i + 1]?.node === N && L;
        if (at) here.set(c, { avenue: L.e.cls < 3, t: (here.get(c)?.t || 0) + (c.v < 1.5 ? 0.1 : 0) });
        else if (here.has(c)) {
          const { avenue, t } = here.get(c);
          here.delete(c), avenue ? all++ : (small++, t > 60 && late++);
        }
        if (at && L.e.cls < 3 && c.v < 0.7 && L.len - c.s < 14 && c.why.startsWith('junction')) held.add(c);
      }
    });
  }
  assert.ok(all > 60 && held.size < all * 0.12, `${held.size} of ${all} have stopped there`);
  assert.ok(small > 8 && late < small * 0.3, `${late} of ${small} in the small streets have waited for more than a minute`);
});
test('it flows at the busiest hour, where the queues are longest', { timeout: 240_000 }, () => {
  for (const [name, x, z] of [['Σύνταγμα', 66, 6], ['Πανεπιστημίου', -114, -483], ['Αλεξάνδρας', 1160, -1387], ['Περσεφόνης', -1838, -127]]) {
    let v = 0, n = 0, over = 0, touched = 0;
    const still = new Map();
    stand(x, z, 18, 240, (flow, k) => {
      for (const c of flow.cars) still.set(c, c.v < 0.3 ? (still.get(c) || 0) + 0.1 : 0);
      if (k % 10 || k < 300) return;
      for (const c of flow.cars) {
        (v += c.v), n++;
        if (still.get(c) > 60) over++;
        if (flow.around(c.x, c.z).some((o) => o !== c && o.kind !== MOTO && c.kind !== MOTO && touch(c, o))) touched++;
      }
    });
    assert.ok((v / n) * 3.6 > 8 && over < n * 0.12 && touched < n * 0.01, `${name}: ${((v / n) * 3.6).toFixed(1)} km/h, ${((100 * over) / n).toFixed(1)}% have stood for a minute, ${((100 * touched) / n).toFixed(2)}% inside another`);
  }
});

test('the city works out less often whoever stands or is far away, and they drive as well as the others', { timeout: 240_000 }, () => {
  // in four places: one queue more or less in one of them says nothing
  const run = (thrift) => {
    let way = 0, all = 0, done = 0, stuck = 0, longest = 0;
    for (const [x, z] of [[66, 6], [-114, -483], [1160, -1387], [-1838, -127]]) stand(x, z, 18, 120, (flow, k) => {
      flow.thrift = thrift;
      if (k > 300) for (const c of flow.cars) (way += c.v), all++, (done += c.beat === flow.beat), (stuck += c.stuck > 20), (longest = Math.max(longest, c.beat ? flow.beat - c.beat : 0));
    });
    return { v: way / all, done: done / all, stuck: stuck / all, longest };
  };
  const every = run(false), some = run(true);
  assert.deepEqual([every.done, every.longest], [1, 0]);
  assert.ok(some.done < 0.8 && some.longest === 3, JSON.stringify(some));
  assert.ok(Math.abs(some.v / every.v - 1) < 0.15 && some.stuck < every.stuck + 0.01, JSON.stringify([every, some]));
});

test('a bus never gets to where it cannot go on, and finds a way out if it is there already', () => {
  const flow = new Flow(nav, 0);
  for (const wired of [false, true]) for (const e of nav.edges) if (e.main && e.cls < 5) for (const dir of [1, -1]) {
    if (!flow.reach(e, dir, wired)) continue;
    const [, , dx, dz] = nav.at(e, e.len - 0.1, dir);
    assert.ok(flow.onward(e, dir).some((o) => o.e !== e && flow.reach(o.e, o.dir, wired) && (([, , x, z]) => dx * x + dz * z)(nav.at(o.e, 0.1, o.dir)) > -0.4), `${nav.names[e.name][0]} #${e.i} leads a bus into a trap`);
  }
  // in a street too narrow for them, which only leads to others of that kind: as when the city falls silent and the page goes on alone
  seed = 5;
  let moved = 0, tried = 0;
  for (const e of nav.edges) {
    if (tried === 12) break;
    if (!e.main || e.cls > 4 || e.len < 60 || e.i % 7 || flow.reach(e, 1, false) || !flow.lanes(e, 1).n || !flow.leads(e, 1)) continue;
    tried++, flow.clear();
    const c = flow.make(flow.lane(e, 1, 0), 10, { kind: BUS, think: 0 }), was = c.route[0];
    flow.plan(c), flow.add(c);
    for (let k = 0; k < 900 && flow.cars.length; k++) (flow.time += 0.1), flow.step(0.1, [{ x: c.x, z: c.z + 30, h: 0, has: 0, y: 0 }], 0), assert.ok(c.stuck < 60, `it stands in ${nav.names[c.route[c.i].e?.name]?.[0]} for ${c.why}`);
    moved += !c.route.includes(was) || c.route[c.i] !== was;
  }
  assert.ok(tried > 8 && moved === tried, `${moved} of ${tried} got away`);
});

test('two lights in a row: the longest bus finds a moment at which both let it go', () => {
  const flow = new Flow(nav, 0);
  let pairs = 0;
  for (const e of nav.edges) if (e.main && e.cls < 5) for (const dir of [1, -1]) {
    if (!flow.reach(e, dir, false)) continue;
    const { n, own } = flow.lanes(e, dir), A = flow.lane(e, dir, own < 0 ? n - 1 : own);
    if (nav.nodes[A.node].deg <= 2) continue;
    for (const o of flow.onward(e, dir)) {
      if (o.e === e || !flow.reach(o.e, o.dir, false)) continue;
      const m = flow.lanes(o.e, o.dir), B = flow.lane(o.e, o.dir, m.own < 0 ? m.n - 1 : m.own);
      if (!B.sig || B.sig.s > LENS[BUS] + 1.5) continue; // it fits in between
      let both = 0;
      for (let t = 0; t < 46; t++) both += (!A.sig || lightState(A.sig.cl, A.sig.ph, t) === 0) && lightState(B.sig.cl, B.sig.ph, t) === 0;
      assert.ok((pairs++, both >= 3), `${nav.names[e.name][0]} #${e.i} to ${nav.names[o.e.name][0]} #${o.e.i}: ${both} s`);
    }
  }
  assert.ok(pairs > 50, `${pairs}`);
});

const half = LENS[BUS] / 2, isBus = (c) => c.kind === BUS || c.kind === TROLLEY;
test('nearly every stop has a place for a bus: out of the junctions, before the lights, and not on the tracks', () => {
  const flow = new Flow(nav, 0);
  let all = 0, places = 0, wires = 0;
  for (const [key, list] of nav.halts) {
    const dir = key < 0 ? -1 : 1, e = nav.edges[key < 0 ? -1 - key : key], { n } = flow.lanes(e, dir);
    if (!n || !(flow.reach(e, dir, false) || flow.reach(e, dir, true))) continue;
    all += list.length;
    for (let k = 0; k < n; k++) for (const q of flow.quays(flow.lane(e, dir, k))) {
      const P = q.on, where = `${nav.names[e.name][0]} #${e.i}`;
      places++, (wires += q.wired && !q.bus);
      assert.equal(k, n - 1, `not by the kerb in ${where}`);
      assert.ok(q.s >= half && q.s + half < P.len && (!P.sig || q.s + half < P.sig.s || q.s - half > P.sig.s + 4), `${q.s} of ${P.len} m in ${where}`);
      assert.ok(!P.tracks?.some((g) => q.s + half > g.from && q.s - half < g.to), `on the tracks in ${where}`);
      const [x, z, tx, tz] = P.at(q.s, [0, 0, 0, 0]), along = (q.x - x) * tx + (q.z - z) * tz, right = (q.z - z) * tx - (q.x - x) * tz - q.berth;
      assert.ok(along > -8 && along < 9 && right > 1.2 && right < 9, `the stop is ${along.toFixed(1)} m ahead and ${right.toFixed(1)} m to the right in ${where}`);
    }
  }
  assert.ok(all > 600 && places > all * 0.9 && wires > 10, `${places} of ${all}, ${wires} for trolleys only`);
});
/** A street of so many metres with a stop in the middle, a way round at each end, and cars that never come into being by themselves. */
function lineOf(lanes, stops, len = 300, one = 1) {
  const N = [[0, 0], [len, 0], [len, 200], [0, 200]];
  return new Nav().read({
    names: [['', '']], boundary: [], nodes: N.map(([x, z]) => [x * 10, z * 10]),
    edges: [[0, 1], [1, 2], [2, 3], [3, 0]].map(([a, b]) => [a, b, 1, 0, one, lanes * 16.5 + 5, 50, 1, lanes, [N[a], N[b]].flatMap(([x, z]) => [x * 10, z * 10]), 15, 0, 0, 4]),
  }, null).serve(stops);
}
/** Steps until `ready`, or fails. */
function until(flow, secs, ready, what, each) {
  for (let k = 0; k < secs * 10; k++) {
    flow.time += 0.1, flow.step(0.1, [{ x: 0, z: 0, h: 0, has: 0, want: 99 }], 0), each?.();
    if (ready()) return k / 10;
  }
  assert.fail(what);
}
const put = (flow, e, k, s, kind, dir = 1) => { const L = flow.lane(e, dir, k), c = flow.make(L, s, { kind, think: 0, free: true }); return flow.plan(c), flow.add(c), c; };
test('a bus blinks right, stands at its stop, blinks left and drives on', () => {
  const town = lineOf(2, [[0, 1, 1500, 1500, 60, 1, 'A', '222'], [0, 1, 2500, 2500, 60, 0, 'B', '5*'], [0, 1, 1620, 1620, 60, 0, 'A', '230']]), flow = new Flow(town, 0);
  for (const kind of [BUS, TROLLEY]) {
    flow.clear();
    const c = put(flow, town.edges[0], 1, 20, kind), at = kind === BUS ? 150 : 250, seen = new Set(), watch = () => seen.add(c.halt + ':' + c.blink);
    until(flow, 60, () => c.halt === 2, 'it did not stop', watch);
    assert.ok(Math.abs(c.x + 4.78 - (at + 2.75)) < 1.5 && c.side > 0.2, `its first door is at ${c.x + 4.78}, the pole at ${at + 2.75}, ${c.side} m to the side`);
    assert.ok(seen.has('1:1') && !seen.has('1:-1'), 'it did not blink to the right');
    const stood = until(flow, 40, () => c.halt === 0, 'it stays there', watch);
    assert.ok(stood > 9 && stood < 24 && seen.has('3:-1') && !seen.has('2:2'), `${stood} s`);
    // the next pole of the same stop is no reason to stop again, nor is one where only the others call
    until(flow, 40, () => c.route[c.i].e !== town.edges[0], 'it does not get away', () => assert.equal(c.halt, 0));
  }
});
test('a bus that is not by the kerb drives past, and so do coaches', () => {
  const town = lineOf(2, [[0, 1, 1500, 1500, 60, 1, 'A', '222']]), flow = new Flow(town, 0);
  for (const [k, kind] of [[0, BUS], [1, COACH], [1, 0]]) {
    flow.clear();
    const c = put(flow, town.edges[0], k, 20, kind);
    until(flow, 60, () => c.route[c.i].e !== town.edges[0], 'it does not get there', () => assert.equal(c.halt, 0));
  }
});
test('the second bus stops behind the first one, the third does not, and a car goes round them or waits', () => {
  const at = [[0, 1, 1500, 1500, 60, 1, 'A', '']];
  for (const lanes of [1, 2]) {
    seed = 5;
    const town = lineOf(lanes, at), flow = new Flow(town, 0), [d, c, b, a] = [[0, 8], [BUS, 26], [BUS, 46], [BUS, 66]].map(([kind, s]) => put(flow, town.edges[0], lanes - 1, s, kind)), out = new Set(), stood = [];
    const watch = () => { for (const o of [a, b, c, d]) if (o.route[o.i].e !== town.edges[0]) out.add(o); for (const [i, o] of [a, b, c, d].entries()) if (o.halt === 2) stood[i] = o.x; flow.cars.forEach((p, i) => { for (const q of flow.cars.slice(0, i)) assert.ok(!touch(p, q, 0.3), `${p.kind} and ${q.kind} are in the same place at ${p.x}`); }); };
    until(flow, 150, () => out.size === 4, 'somebody waits for ever', watch);
    assert.ok(stood[0] > 145 && stood[1] < stood[0] - LENS[BUS] && stood[1] > stood[0] - 20 && !(stood[2] < stood[0] - 20) && stood[3] === undefined, `they stood at ${stood}`);
  }
});
test('two buses do not stand nose to nose on both sides of a narrow street', () => {
  const town = lineOf(2, [[0, 1, 1400, 1400, 36, 1, 'A', ''], [0, -1, 1660, 1660, -36, 1, 'B', '']], 300, 0), flow = new Flow(town, 0), [e] = town.edges;
  for (const [west, east] of [[60, 100], [100, 60], [90, 90], [100, 20]]) {
    flow.clear();
    const buses = [put(flow, e, 0, west, BUS), put(flow, e, 0, east, BUS, -1)], all = [...buses, put(flow, e, 0, west - 12, 0), put(flow, e, 0, east - 12, 0, -1), put(flow, e, 0, west - 18, 3), put(flow, e, 0, 2, 3, -1)], out = new Set();
    let stood = 0;
    until(flow, 90, () => out.size === all.length, `somebody does not get past, from ${west} and ${east}`, () => {
      for (const c of all) if (c.route[c.i].e !== e) out.add(c);
      const there = buses.filter((c) => c.halt > 1);
      assert.ok(there.length < 2, 'both stand there'), (stood += there.length);
    });
    assert.ok(stood > 80, 'neither of them stopped');
  }
});
test('in town they stop wherever they come past, leave again, and nobody waits behind them for ever', { timeout: 240_000 }, () => {
  let made = 0, missed = 0, behind = 0, stops = 0;
  for (const [x, z] of [[73, 40], [1160, -1387], [-114, -483]]) {
    const since = new Map(), last = new Map(), been = new Set();
    stand(x, z, 9, 260, (flow, k) => {
      assert.ok(flow.called.every(isBus) && flow.halts.every((c) => !isBus(c)));
      for (const c of flow.cars) {
        if (c.why === 'cab' && c.v < 0.1) behind++, assert.ok(c.stuck < 100, `has waited for ${c.stuck.toFixed(0)} s`);
        if (!isBus(c)) continue;
        const P = c.route[c.i], w = since.get(c);
        if (c.halt > 1) {
          if (!w) {
            made++, since.set(c, { k, x: c.x, z: c.z });
            assert.ok(P.lane && P.k === flow.lanes(P.e, P.dir).n - 1 && c.s - half > -0.1 && (!P.sig || c.s + half < P.sig.s + 0.3 || c.s - half > P.sig.s) && c.quay.s - c.s > -1.5 && c.quay.s - c.s < 22, `${c.s} of ${P.len} m, and the place is at ${c.quay.s}`);
            assert.ok(!last.get(c) || Math.hypot(c.quay.x - last.get(c).x, c.quay.z - last.get(c).z) >= 60, 'twice at the same stop'), last.set(c, c.quay), been.add(c.quay);
          } else assert.ok(k - w.k < 700, `has been there for ${(k - w.k) / 10} s`);
        } else if (w) since.delete(c);
        if (P.lane && !c.halt) for (const q of flow.quays(P)) if (c.v > 2 && Math.abs(c.s - q.s) < 0.5 * c.v * 0.1 && (c.kind === TROLLEY ? q.wired : q.bus) && !(last.get(c) && Math.hypot(q.x - last.get(c).x, q.z - last.get(c).z) < 60)) missed++;
      }
    });
    assert.ok(been.size > 2, `${been.size} stops around ${x} ${z}`), (stops += been.size); // by the second place there are only four
  }
  assert.ok(stops > 12, `${stops} stops in all`);
  assert.ok(made > 40 && missed < made / 6 && behind > 100, `${made} stops, ${missed} passed by, somebody waited for ${behind / 10} s`);
});
test('a car turns no faster than it drives, takes its time to change lanes, and sets off softly', () => {
  const town = lineOf(2, [], 150), flow = new Flow(town, 0), c = put(flow, town.edges[0], 1, 20, 0), swing = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  let was = { ...c }, tilt = 0;
  const corners = new Set();
  const watch = () => {
    const go = Math.hypot(c.x - was.x, c.z - was.z), by = swing(c.h - was.h);
    assert.ok(by < go / 2.4 + 0.01, `${by.toFixed(2)} radians within ${go.toFixed(2)} m`);
    assert.ok(c.v - was.v < 0.24 && c.v - 2 * was.v + (was.before ?? was.v) < 0.09, `from ${was.v} to ${c.v} m/s in a tenth of a second`);
    if (!c.route[c.i].lane) corners.add(c.route[c.i].key);
    was = { ...c, before: was.v };
  };
  until(flow, 160, () => corners.size > 3, 'it does not get round', watch);
  // somebody slow in front, and nobody in the lane to the left
  flow.clear();
  const slow = put(flow, town.edges[0], 1, 60, 0), quick = put(flow, town.edges[0], 1, 25, 0), from = quick.route[0], x = quick.z;
  (slow.eager = 0.25), (quick.v = 9);
  const before = until(flow, 20, () => quick.route[0] !== from, 'it stays behind'), took = until(flow, 20, () => quick.slope === 0 && Math.abs(quick.side) < 0.2, 'it does not get there', () => (tilt = Math.max(tilt, swing(quick.h - quick.way))));
  assert.ok(Math.abs(quick.z - x) > 2.5 && took > 2.4 && took < 8 && tilt < 0.25, `after ${before} s, in ${took} s, ${tilt.toFixed(2)} radians aslant`);
});
test('a motorcycle rides past those who have stopped at a zebra, but waits for whoever is on it', () => {
  const road = new Nav().read({ names: [['', '']], boundary: [], nodes: [[0, 0], [6000, 0]], edges: [[0, 1, 1, 0, 0, 74, 50, 1, 4, [0, 0, 6000, 0], 15, 0, 0]] });
  let between = 0;
  for (let gap = 8; gap <= 30; gap++) {
    const flow = new Flow(road, 0), L = flow.lane(road.edges[0], 1, 0), [car, bike] = [[150, 0], [150 - gap, MOTO]].map(([s, kind]) => Object.assign(flow.make(L, s, { kind, think: 0 }), { v: 9 }));
    for (const c of [car, bike]) flow.plan(c), flow.add(c);
    const [x, z] = flow.along(car, 24, [0, 0, 0, 0]);
    flow.people = { walkers: [{ x, z, h: 0, v: 0, on: true }] };
    for (let k = 0; k < 150; k++) {
      flow.time += 0.1;
      flow.step(0.1, [{ x: 150, z: 60, h: 0, has: 0, want: 0 }], 0);
      if (bike.v > 1) assert.ok(Math.hypot(bike.x - x, bike.z - z) > 2.3, `the one from ${gap} m behind brushes past them`);
    }
    if (bike.x > car.x && bike.x < x) between++;
  }
  assert.ok(between > 0, 'none of them waits in front of the car');
});
test('no taxis drive by: every one in town is a player', () => {
  const flow = new Flow(nav, 0), e = nav.edges.find((e) => e.main && e.cls === 2 && !e.one), p = { x: 0, z: 0, long: 0, want: 80 }, looks = new Map();
  for (const hour of [1, 8, 13, 21]) for (let k = 0; k < 2000; k++) { const { look, taxi } = flow.kind(e, 1, hour, p); assert.ok(!taxi); looks.set(look, (looks.get(look) || 0) + 1); }
  assert.deepEqual([...looks.keys()].sort(), [POLICE, undefined]);
  assert.ok(looks.get(POLICE) < 160, 'and they are not all police instead');
});

test('every kind has a length and a width', () => {
  assert.equal(LENS.length, HALF.length);
  assert.ok(LENS[COACH] > 10);
});
test('whoever drives fast along an avenue has cars ahead of them as well', { timeout: 120_000 }, () => {
  // Kifisias northwards. A cab at 90 is through the last bit it cannot see in two seconds
  const way = [], start = nav.nearest(2326, -1215, 400, (e) => e.main && e.cls < 2 && nav.names[e.name]?.includes('Κηφισίας'));
  for (let { e } = start, dir = nav.at(e, 1, 1)[3] < 0 ? 1 : -1; way.length < 2500; ) {
    for (let s = 0; s < e.len; s++) way.push([...nav.at(e, s, dir)]);
    const [, , x, z] = nav.at(e, e.len - 0.1, dir), on = nav.nodes[dir > 0 ? e.b : e.a].out.filter((o) => o.e !== e && o.e.main).map((o) => [o, (([, , a, b]) => a * x + b * z)(nav.at(o.e, 0.1, o.dir)) + (o.e.name === e.name ? 0.5 : 0)]).sort((a, b) => b[1] - a[1])[0];
    ({ e, dir } = on[0]);
  }
  const count = (v) => {
    seed = 7;
    const flow = new Flow(nav, USUAL), me = { x: 0, z: 0, h: 0, v: 0, fresh: true };
    let n = 0, k = 0;
    for (let s = 700; k < 320; k++) {
      if (k > 80) (me.v = v), (s += v / 10);
      const [x, z, dx, dz] = way[Math.floor(s)];
      Object.assign(me, { x, z, h: Math.atan2(dz, dx) }), (flow.time = 1000 + k / 10), flow.fill([me], 13), flow.step(0.1, [me], 0);
      if (k >= 220) n += flow.cars.filter((c) => { const a = c.x - x, b = c.z - z, d = Math.hypot(a, b); return d < 250 && a * dx + b * dz > d * 0.9; }).length / 100;
    }
    return n;
  };
  const still = count(0), fast = count(25);
  assert.ok(still > 8 && fast > still * 0.5, `${still.toFixed(1)} ahead of somebody who stands, ${fast.toFixed(1)} at 90 km/h`);
});
