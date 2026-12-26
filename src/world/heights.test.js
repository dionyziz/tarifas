import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CENTRE, central, makeHeight, SOUTH } from '../../tools/geo.mjs';
import { readHeights } from '../../tools/gentle.mjs';
import { atOnce } from '../breathe.js';
import { coarser, metres, normals } from './heights.js';

test('heights come out of the file in metres', () => {
  assert.deepEqual([...atOnce(metres(Int16Array.of(0, 15, -20)))], [0, 1.5, -2]);
});

test('normals made in steps are those that three.js makes in one go', () => {
  const n = 9, at = new Float32Array(n * n * 3), lists = [[], []];
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) at.set([i * 25, 40 * Math.sin(i * 1.3) * Math.cos(j * 0.7), j * 25], k * 3);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 2; i++) { const a = j * n + i; lists[j % 2].push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } // the last points belong to no triangle
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setIndex(lists.flat());
  g.computeVertexNormals();
  const three = g.attributes.normal.array;
  atOnce(normals(at, lists)).forEach((v, k) => assert.ok(Math.abs(v - three[k]) < 1e-6, `${k}: ${v}, ${three[k]}`));
});

test('a coarser ground has its corners on the real one, covers the same square and says how far off it is', () => {
  const nx = 15, first = 1 * nx + 2, at = (y) => Float32Array.from({ length: nx * nx * 3 }, (_, k) => (k % 3 === 1 ? y(Math.floor(k / 3) % nx, Math.floor(k / 3 / nx)) : 0)), plane = (x, z) => 3 * x - 2 * z, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, `${a}, ${b}`);
  const covers = (idx) => { const p = [...idx].map((k) => [(k % nx) - 2, Math.floor(k / nx) - 1]); let area = 0; for (let k = 0; k < p.length; k += 3) { const [a, b, c] = p.slice(k, k + 3), one = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]); assert.ok(one > 0, 'they all look up'), (area += one / 2); } return [idx.length / 3, area, Math.max(...p.map(([x]) => x)), Math.max(...p.map(([, z]) => z))]; };
  const flat = coarser(at(plane), first, nx, 12, 10, 5), hill = at((x, z) => plane(x, z) + (x === 6 && z === 4 ? 7 : 0)); // none of the points that stay
  assert.deepEqual(covers(flat.idx), [12, 120, 12, 10]), near(flat.off, 0);
  near(coarser(hill, first, nx, 12, 10, 5).off, 7);
  const coast = coarser(at((x, z) => (x === 14 ? -50 : plane(x, z))), first, nx, 12, 10, 5, (k) => k % nx > 6); // the sea begins in the middle
  assert.deepEqual(covers(coast.idx), [4, 50, 5, 10]), near(coast.off, 0);
});

test('there is no step in the ground where one map takes over from the other', () => {
  const [here, there] = [['map', CENTRE], ['south', SOUTH]].map(([name, of]) => makeHeight(readHeights(new URL(`../../public/${name}/height.bin`, import.meta.url).pathname), of));
  const H = (x, z) => (central(x, z) ? here : there)(x, z), near = (a, b, at) => assert.ok(Math.abs(a - b) < 0.2, `${at}: ${a}, ${b}`);
  for (let z = CENTRE.z0; z <= SOUTH.z0 + 2500; z += 5) near(H(CENTRE.x0 - 0.1, z), H(CENTRE.x0 + 0.1, z), `west, ${z}`);
  for (let x = CENTRE.x0; x <= CENTRE.x0 + 9750; x += 5) near(H(x, SOUTH.z0 + 2499.9), H(x, SOUTH.z0 + 2500.1), `south, ${x}`);
});

test('a street that leaves the south to the north, where no map is, does not fall off the edge of it', () => {
  const [here, there] = [['map', CENTRE], ['south', SOUTH]].map(([name, of]) => makeHeight(readHeights(new URL(`../../public/${name}/height.bin`, import.meta.url).pathname), of)), H = (x, z) => (central(x, z) ? here : there)(x, z);
  let steep = 0;
  for (let x = SOUTH.x0; x < CENTRE.x0; x += 5) { const [inn, out] = [H(x, SOUTH.z0 + 0.1), H(x, SOUTH.z0 - 0.1)], over = [20, 60, 250].map((d) => Math.abs(H(x, SOUTH.z0 - d) - inn)); assert.ok(Math.abs(out - inn) < 1.5 && Math.max(...over) < 3, `${x}: ${inn}, ${out}, ${over}`); steep = Math.max(steep, Math.abs(here(x, SOUTH.z0) - inn)); }
  assert.ok(steep > 60, 'the edge of the centre lies far below Korydallos, and that is where they fell to');
});
