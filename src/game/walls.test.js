// Where the houses stand, for the city server: a car may come into being behind one, and never where somebody at the wheel would see it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inPublic } from '../../tools/whole.mjs';
import { houses } from '../../tools/more.mjs';
import { Flow, USUAL } from './flow.js';
import { Nav } from './nav.js';
import { CELL, drawn, Walls } from './walls.js';

const box = (x, z, w, h) => [[x, z], [x + w, z], [x + w, z + h], [x, z + h]];

test('a house hides what is behind it, a street and a gap do not', () => {
  // two houses wall to wall north of a street of ten metres, and one alone to the south
  const w = new Walls(drawn([box(-100, -45, 50, 40), box(-50, -45, 43, 40), box(20, 5, 40, 40)]));
  assert.ok(w.between(-80, -80, -80, 0) && w.between(-50, -80, -50, 0), 'also where two of them meet');
  assert.ok(!w.between(-200, 0, 200, 0) && !w.between(-200, 4, 200, 4) && !w.between(-200, -4, 200, -4), 'along the street');
  assert.ok(!w.between(0, -80, 0, 80), 'past the end of the row');
  assert.ok(w.between(-30, -80, 45, 80));
  const lane = new Walls(drawn([box(-60, 0, 58, 80), box(4, 0, 58, 80)]));
  assert.ok(!lane.between(1, -40, 1, 120), 'down a lane of six metres');
  assert.ok(lane.between(-40, -40, -40, 120));
  assert.ok(!w.at(-9999, 0) && !w.at(0, 9999) && !new Walls(drawn([])).between(-50, 0, 50, 0), 'where the map has nothing');
});

test('no square is taken that a house does not cover', () => {
  const L = [[0, 0], [60, 0], [60, 20], [20, 20], [20, 60], [0, 60]], w = new Walls(drawn([L.map(([x, z]) => [x * 0.8 - z * 0.6, x * 0.6 + z * 0.8])])); // at an angle
  const E = 1e-6, inside = (x, z) => { const u = x * 0.8 + z * 0.6, v = z * 0.8 - x * 0.6; return u > -E && v > -E && u < 60 + E && v < 60 + E && (u < 20 + E || v < 20 + E); };
  let n = 0;
  for (let x = -80; x < 80; x += CELL) for (let z = -24; z < 120; z += CELL) if (w.at(x + 1, z + 1)) n++, assert.ok([[0, 0], [CELL, 0], [0, CELL], [CELL, CELL]].every(([a, b]) => inside(x + a, z + b)), `${x},${z}`);
  assert.ok(n > 8);
});

const read = (f) => JSON.parse(readFileSync(inPublic(`map/${f}.json`), 'utf8'));
test('in the centre of Athens no car comes into being in sight of a cab that waits at the lights', () => {
  const rings = readdirSync(inPublic('map/c')).flatMap((f) => { const [i, j] = f.split(/[_.]/).map(Number); return [...houses(inPublic(`map/c/${f}`), i, j)].map((h) => h.rings[0]); });
  const nav = new Nav().read(read('graph'), null).serve(read('stops')), walls = (nav.walls = new Walls(drawn(rings)));
  assert.ok(!walls.between(-95, 20, 75, 20), 'across the square of Syntagma');
  assert.ok(walls.between(-150, -40, -150, 60) && walls.between(150, -120, 300, -260), 'through a block of houses');
  const was = Math.random;
  let seed = 11, born = 0, behind = 0;
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  try {
    const flow = new Flow(nav, USUAL), at = nav.nearest(80, 0, 200, (e) => e.main && e.cls < 4), me = { x: at.x, z: at.z, h: 1.4, v: 0, fresh: true }, add = flow.add;
    for (let k = 1; k <= 600; k++) {
      flow.time = 1000 + k / 10;
      if (k === 50) flow.add = (c) => {
        const dx = c.x - me.x, dz = c.z - me.z, d = Math.hypot(dx, dz), ahead = dx * Math.cos(me.h) + dz * Math.sin(me.h) > d * 0.35, open = !walls.between(me.x, me.z, c.x, c.z);
        born++, open || behind++;
        assert.ok(!open || d > (ahead ? 300 : 170), `${Math.round(d)} m away, ${ahead ? 'ahead' : 'behind or to the side'}`);
        add.call(flow, c);
      };
      flow.fill([me], 14), flow.step(0.1, [me], 0);
    }
    assert.ok(born > 40 && behind > 20, `${born} came, ${behind} of them behind houses`);
  } finally {
    Math.random = was;
  }
});
