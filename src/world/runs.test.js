import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Runs } from './runs.js';

/** Six parts in a row along x, ten metres apart and three triangles each. */
function row() {
  const g = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(new Uint32Array(54), 1)), m = new Runs(g, new THREE.MeshBasicMaterial(), Array.from({ length: 6 }, (_, k) => [k * 9, 9, k * 10, 0, 0, 2]));
  m.position.set(100, 0, 0), m.updateMatrixWorld();
  return m;
}
/** All between two places along x. */
const sight = (a, b) => new THREE.Frustum(new THREE.Plane(new THREE.Vector3(1, 0, 0), -a), new THREE.Plane(new THREE.Vector3(-1, 0, 0), b), ...Array.from({ length: 4 }, () => new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6)));
const card = () => { const said = []; return { said, info: { render: { triangles: 0 } }, getContext: () => ({ TRIANGLES: 4, UNSIGNED_INT: 5125, UNSIGNED_SHORT: 5123, drawElements: (...a) => said.push(a) }) }; };
/** What the card is told, as [first corner, how many]. */
const drawn = (m, r = card()) => (m.onBeforeRender(), m.onAfterRender(r), [[m.geometry.drawRange.start, m.geometry.drawRange.count], ...r.said.map(([mode, n, type, at]) => (assert.deepEqual([mode, type], [4, 5125]), [at / 4, n]))]);

test('only the parts in the picture are drawn, and those side by side in one go', () => {
  const m = row();
  assert.equal(m.intersectsFrustum(sight(500, 600)), false);
  assert.ok(m.intersectsFrustum(sight(109, 131)));
  assert.deepEqual(drawn(m), [[9, 27]]);
  m.parts.splice(2, 1);
  assert.ok(m.intersectsFrustum(sight(0, 600)));
  const r = card();
  assert.deepEqual(drawn(m, r), [[0, 18], [27, 27]]);
  assert.equal(r.info.render.triangles, 9);
  assert.ok(m.geometry.boundingSphere.containsPoint(new THREE.Vector3(51, 0, 0)) && m.geometry.boundingSphere.containsPoint(new THREE.Vector3(-1, 0, 0)));
});
test('what its shadows want does not change what the picture wants', () => {
  const m = row(), r = card();
  m.intersectsFrustum(sight(119, 121));
  for (const [a, b, due] of [[99, 111, [0, 18]], [300, 400], [139, 151, [36, 18]]]) {
    if (!m.intersectsFrustum(sight(a, b))) { assert.ok(!due); continue; }
    m.onBeforeShadow(), assert.deepEqual([m.geometry.drawRange.start, m.geometry.drawRange.count], due), m.onAfterShadow(r);
  }
  assert.deepEqual(drawn(m), [[18, 9]]);
});
test('what is far away is drawn with fewer triangles, or not at all', () => {
  const m = row();
  m.parts[4].push([[54, 6, 20], [60, 3, 35]]);
  const at = (x) => ((Runs.from.x = x), m.intersectsFrustum(sight(0, 600)), drawn(m).at(-1));
  assert.deepEqual([at(130), at(117), at(100)], [[0, 54], [45, 9], [45, 9]]);
  assert.deepEqual((m.intersectsFrustum(sight(139, 141)), drawn(m)), [[60, 3]]);
  Runs.from.x = 115, m.intersectsFrustum(sight(139, 141)), assert.deepEqual(drawn(m), [[54, 6]]);
  const far = 20;
  m.reach = () => far, m.intersectsFrustum(sight(0, 600)), assert.deepEqual(drawn(m), [[0, 36]]);
  Runs.from.x = 0;
});
