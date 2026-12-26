import test from 'node:test';
import assert from 'node:assert/strict';
import { CENTRE, CHUNK, SOUTH, X0, Z0 } from '../../tools/geo.mjs';
import { arrows as rows, ends, guides, over, ways } from '../../tools/avenues.mjs';
import { everything } from '../../tools/dividers.mjs';
import { arrows, arrowsIn, BOARD, END, gantry, hangs, KINDS, last, says } from './avenues.js';
import { ARROWS, ENDS, GUIDES, OVER, WAYS } from '../cities/athens/avenues-map.js';
import { NAMES, roofNames, width, write } from './roofnames.js';

const nav = everything();

test('what tools/avenues.mjs wrote belongs to the streets as they are: if not, run it again', async () => {
  assert.deepEqual(ARROWS, rows(nav));
  assert.deepEqual(OVER, over(nav).out);
  assert.deepEqual(WAYS, ways(nav));
  assert.deepEqual(ENDS, ends(nav));
  assert.deepEqual(GUIDES, await guides(nav));
});

const PIECES = [...new Set(ARROWS.map(([x, z]) => `${Math.floor((x / 10 - X0) / CHUNK)} ${Math.floor((z / 10 - Z0) / CHUNK)}`))].map((k) => k.split(' ').map((n, m) => [X0, Z0][m] + n * CHUNK));
test('arrows lie on a street, point along it, and stay in the piece of the map that they are drawn with', () => {
  let n = 0;
  for (const [ox, oz] of PIECES) for (const [x, z, u, v, kind] of arrowsIn(ox, oz)) {
    n++;
    assert.ok(x >= ox && x < ox + CHUNK && z >= oz && z < oz + CHUNK && KINDS[kind].length, `${x} ${z}`);
    if (n % 9) continue;
    const { e, s } = nav.nearest(x, z, 20, (e) => { const [, , a, b] = nav.at(e, nav.nearest(x, z, 20, (q) => q === e)?.s ?? 0, 1); return Math.abs(a * u + b * v) > 0.95; }), [a, b] = nav.at(e, s, 1);
    assert.ok(Math.hypot(a - x, b - z) < e.hw - 0.5, `${x} ${z}`);
  }
  assert.ok(n > 4000 && n < 6000, `${n}`);
});
test('they join the markings of their piece, and nothing is lost', () => {
  const [ox, oz] = PIECES[0], c = { s: { mark: Int16Array.from([1, 2, 3, 4, 12, 1]) } };
  arrows(c, ox, oz);
  const M = c.s.mark;
  assert.deepEqual([...M.slice(0, 6)], [1, 2, 3, 4, 12, 1]);
  assert.equal(M.length, 6 + 6 * arrowsIn(ox, oz).reduce((s, a) => s + KINDS[a[4]].length, 0));
  for (let k = 6; k < M.length; k += 6) assert.ok(M[k + 4] > 0 && (M[k + 5] & 1) === 0); // white
});

test('where an avenue leaves the map a board says so in time, at the kerb and for those who drive out', () => {
  assert.ok(ENDS.length > 50 && ENDS.length < 90, `${ENDS.length}`);
  for (const [X, Z, a] of ENDS) {
    const x = X / 10, z = Z / 10, u = Math.cos(a / 1000), v = Math.sin(a / 1000), n = nav.nearest(x, z, 25, (e) => {
      const me = e.cls <= 2 && nav.nearest(x, z, 25, (o) => o === e), [, , p, q] = me ? nav.at(e, me.s, 1) : [];
      return me && Math.abs(p * u + q * v) > 0.95 && me.d > e.hw + 0.3 && me.d < e.hw + 1.6;
    });
    assert.ok(n, `${x} ${z}`);
    const further = (m) => [CENTRE, SOUTH].every((s) => x + u * m < s.x0 + 200 || x + u * m > s.x0 + (s.ni * CHUNK) - 200 || z + v * m < s.z0 + 200 || z + v * m > s.z0 + (s.nj * CHUNK) - 200);
    assert.ok([90, 110, 130, 160, 200, 300, 400].some((m) => further(m) || !nav.nearest(x + u * m, z + v * m, 25, (e) => e.cls <= 2)), `the road goes on behind ${x} ${z}`);
  }
  // north on Κηφισού, where most of those who left the map did (26 Dec 2026)
  assert.ok(ENDS.some(([x, z]) => Math.hypot(x / 10 + 5012, z / 10 - 843) < 30));
});
test('it joins the traffic signs of its piece of the map, also where there are none', () => {
  const [X, Z, a] = ENDS[0], ox = X0 + Math.floor((X / 10 - X0) / CHUNK) * CHUNK, oz = Z0 + Math.floor((Z / 10 - Z0) / CHUNK) * CHUNK, c = {}, had = { traffic: [[1, 2, 3, [[4]]]] };
  last(c, ox, oz), last(had, ox, oz), last((c.far = {}), 0, 0);
  assert.deepEqual([c.traffic[0].slice(2), had.traffic.length, c.far.traffic], [[a, [[END]]], c.traffic.length + 1, undefined]);
  assert.ok(Math.abs(ox + c.traffic[0][0] / 50 - X / 10) < 0.05);
});

test('a board over the lanes hangs higher than a bus and reaches the middle of the road', () => {
  const [spot] = Object.keys(OVER), [x, z] = spot.split(' ').map(Number), at = hangs(x, z), hung = [], boxes = [], P = { box: (o, r, n, hr, hn, h) => boxes.push([...o, hr, h]) };
  gantry(P, { plain: 0 }, [0, 0, 0], [1, 0], [0, 1], at, [['a', 'Κηφισιά', 'Kifisia'], ['r', 'Λαμία', 'Lamia']], (lines, o, half) => hung.push([lines.length, ...o, half]));
  assert.equal(hung.length, 2);
  for (const [n, , y, , half] of hung) assert.ok(y - (half * (n * 80 + 10)) / 280 > 4.8);
  assert.ok(Math.abs(hung[0][1]) === at[0] && boxes.flat().every(Number.isFinite));
});

test('on a narrow street the board to the right does not hang in front of the one straight ahead', () => {
  for (const [spot, lines] of Object.entries(WAYS)) {
    const [x, z] = spot.split(' ').map(Number), at = hangs(x, z), hung = [];
    if (at) gantry({ box() {} }, { plain: 0 }, [0, 0, 0], [1, 0], [0, 1], at, [['u', 'Γλυφάδα', 'Glyfada'], ...lines], (_, [far], half) => hung.push([-far, half]));
    if (at) assert.ok(hung[0][0] - hung[0][1] > hung[1][0] + hung[1][1], spot);
  }
});

test('the boards of Syngrou name the districts beside it, and none gets too long to read', () => {
  assert.deepEqual(says(-2128, 2587, [['u', 'Πειραιάς', 'Pireas']]).map((l) => l[1]), ['Πειραιάς', 'Καλλιθέα', 'Ν. Σμύρνη']);
  assert.equal(says(-2800, 3248, [])[0][1], 'Ν. Σμύρνη'); // the last way across
  assert.deepEqual(says(0, 0, [['u', 'Κέντρο', 'Centre']]), [['u', 'Κέντρο', 'Centre']]);
  assert.ok(Object.keys(WAYS).length > 20);
  for (const [spot, lines] of Object.entries(WAYS)) assert.ok(lines.length < 3 && lines.every(([way, greek, latin]) => way === 'r' && greek && latin), spot);
});

test('every letter of the names on the roofs is known, and they fit their frame', () => {
  for (const [words] of NAMES) {
    let far = 0, n = 0;
    write(words, 1, (...c) => { n++; for (const [x, y] of c) assert.ok(x > -0.1 && y > -0.1 && y < 1.1), (far = Math.max(far, x)); });
    assert.ok(Math.abs(far - width(words)) < 0.1 && n < 110, `${words} ${far} ${n}`);
    assert.doesNotMatch(words, /[A-ZΆ-Ώ]/, words); // Greek capitals without accents, and no Latin ones that look alike
  }
});
test('tall blocks on avenues have one, no two alike side by side, and none a low house or a school', () => {
  const house = (seed, levels, style, busy = 3) => ({ seed, levels, style, up: [], top: 30, parapet: 1, rings: [[[0, 0, 1, busy], [0, 24, 0, 0], [20, 24, 0, 0], [20, 0, 0, 0]]] });
  let quads = 0;
  const P = { quad: (...a) => (quads++, assert.ok(a.slice(0, 4).flat().every(Number.isFinite))), box() {} }, L = { globe: 14, plain: 0 }, count = (list) => ((quads = 0), roofNames(P, list, L), quads);
  assert.ok(count(Array.from({ length: 12 }, (_, k) => house(k + 1, 8, 2))) > 300);
  for (const b of [[4, 2], [8, 5], [8, 2, 1]]) assert.equal(count(Array.from({ length: 12 }, (_, k) => house(k + 1, ...b))), 0);
});
test('where one turns off for Piraeus a board says so, on the pavement and in time', () => {
  assert.ok(GUIDES.length > 5 && GUIDES.length < 20, `${GUIDES.length}`);
  for (const [X, Z, a, [[way, greek, latin]]] of GUIDES) {
    const x = X / 10, z = Z / 10, u = Math.cos(a / 1000), v = Math.sin(a / 1000), n = nav.nearest(x, z, 12, (e) => e.cls <= 3);
    assert.ok('lr'.includes(way) && greek && latin && n.d > n.e.hw + 1 && n.d < n.e.hw + 2, `${x} ${z}`);
    // somebody can turn that way within the next metres
    const turn = (m, w) => nav.nearest(x + u * m + (way === 'r' ? -v : v) * w, z + v * m + (way === 'r' ? u : -u) * w, 15, (e) => { const [, , p, q] = nav.at(e, e.len / 2, 1); return e.cls <= 3 && Math.abs(p * u + q * v) < 0.82; });
    assert.ok([20, 30, 40, 50, 60, 70, 80].some((m) => turn(m, 12) || turn(m, 25)), `${greek} ${x} ${z}`);
  }
  // from Ομόνοια down Μενάνδρου, where drivers asked the others the way (26 Dec 2026)
  const [X, Z, a, lines] = GUIDES.find(([x, z]) => Math.hypot(x / 10 + 857, z / 10 + 845) < 30), c = {};
  last(c, X0 + Math.floor((X / 10 - X0) / CHUNK) * CHUNK, Z0 + Math.floor((Z / 10 - Z0) / CHUNK) * CHUNK);
  assert.ok(c.traffic.some(([, , b, on]) => b === a && on[0][0] === BOARD && on[0][1] === lines));
});
