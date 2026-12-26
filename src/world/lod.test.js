import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Lod, Sight } from './lod.js';

const near = new THREE.BoxGeometry(2, 3, 2), afar = new THREE.BoxGeometry(2, 3, 2), mat = new THREE.MeshBasicMaterial(), m = new THREE.Matrix4(), v = new THREE.Vector3();
/** Four chunks round a crossing, with things all over them, each of its own colour. */
function town(steps = [[near, 40, 60]], extras = { color: 3 }) {
  const scene = new THREE.Scene(), lod = new Lod(scene, steps, mat, extras), chunks = [], all = [];
  for (const [ox, oz] of [[0, 0], [-250, 0], [0, -250], [-250, -250]]) {
    const n = 90, mesh = new THREE.InstancedMesh(afar, mat, n), group = new THREE.Group();
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    for (let k = 0; k < n; k++) {
      const x = ((k * 97 + ox) % 250 + 250) % 250, z = (k * 61 + 13) % 250, id = all.length;
      mesh.setMatrixAt(k, m.makeScale(1 + (k % 3) / 4, 1, 1).setPosition(x, 1, z)), mesh.instanceColor.setXYZ(k, id, 0, 0);
      all.push({ id, x: x + ox, z: z + oz });
    }
    mesh.computeBoundingSphere();
    group.position.set(ox, 0, oz), group.add(mesh), scene.add(group);
    chunks.push({ mesh, ox, oz, drop: lod.add(mesh, ox, oz, extras.color ? { color: mesh.instanceColor.array } : {}) });
  }
  return { lod, chunks, all, sight: new Sight([lod]) };
}
const eye = (x, z, yaw, { pitch = 0, fov = 60, aspect = 0.5, far = 420 } = {}) => {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, far);
  c.position.set(x, 1.3, z), c.lookAt(x + Math.cos(yaw), 1.3 + Math.tan(pitch), z + Math.sin(yaw)), c.updateMatrixWorld();
  return c;
};
/** What the n first of a mesh are, as the card would draw them. */
const drawn = ({ lod, chunks }, n) => [...chunks.map((c) => [c.mesh, c.ox, c.oz]), ...lod.steps.map((s) => [s.mesh, 0, 0])].flatMap(([mesh, ox, oz]) =>
  Array.from({ length: mesh.visible ? n(mesh) : 0 }, (_, k) => ({ id: mesh.instanceColor.getX(k), x: mesh.instanceMatrix.array[k * 16 + 12] + ox, z: mesh.instanceMatrix.array[k * 16 + 14] + oz })));
const seen = (camera, { x, z }) => { v.set(x, 1, z).applyMatrix4(camera.matrixWorldInverse); const d = -v.z; v.applyMatrix4(camera.projectionMatrix); return d > 0 && d < camera.far && Math.abs(v.x) < 1; };
const street = (mesh) => (mesh.onBeforeRender(), mesh.count), shade = (mesh) => (mesh.onBeforeShadow(), mesh.count);

test('all that is in the picture is drawn, once and where it stands, and most of the rest is not', () => {
  const t = town(), mirror = { fov: 17, aspect: 3.3, far: 240 };
  let most = 0;
  for (let k = 0; k < 160; k++) {
    // round the crossing and up and down, with the cab now fast and now slow
    const x = Math.sin(k / 9) * 60, z = k * 1.3 - 100, yaw = k * 0.05 + Math.sin(k / 5), front = eye(x, z, yaw, { pitch: Math.sin(k) * 0.2, aspect: k % 40 > 30 ? 2 : 0.5 }), rear = eye(x, z, yaw + Math.PI, mirror);
    t.lod.update(x, z), t.sight.look(front, rear);
    const now = drawn(t, street), ids = new Set(now.map((o) => o.id));
    assert.equal(ids.size, now.length, 'one of them twice');
    for (const o of now) assert.ok(Math.abs(o.x - t.all[o.id].x) + Math.abs(o.z - t.all[o.id].z) < 1e-3, 'somebody else’s colour');
    for (const o of t.all) assert.ok(!seen(front, o) || ids.has(o.id), `${o.id} is missing at ${k}`);
    if (k % 40 < 30) most = Math.max(most, now.length);
    t.sight.mirror(true);
    const back = new Set(drawn(t, street).map((o) => o.id));
    for (const o of t.all) assert.ok(!seen(rear, o) || back.has(o.id), `${o.id} is missing in the mirror at ${k}`);
    t.sight.mirror(false), assert.equal(drawn(t, street).length, now.length);
    t.sight.shadows(), assert.equal(new Set(drawn(t, shade).map((o) => o.id)).size, t.all.length, 'everything throws its shadow');
  }
  assert.ok(most < t.all.length * 0.45, `${most} of ${t.all.length}`);
});
test('nothing is sent to the card while the cab stands, and a chunk that goes takes its own away', () => {
  const t = town(), a = eye(0, 0, 0), b = eye(0, 0, Math.PI), sent = () => [...t.chunks.map((c) => c.mesh), t.lod.steps[0].mesh].reduce((n, q) => n + q.instanceMatrix.version, 0);
  t.lod.update(0, 0), t.sight.look(a, b);
  const was = sent();
  for (let k = 0; k < 9; k++) t.lod.update(k / 4, 0), t.sight.look(eye(k / 4, 0, k / 100), eye(k / 4, 0, Math.PI + k / 100));
  assert.equal(sent(), was);
  assert.ok(t.lod.steps[0].mesh.upTo[2] > 0);
  t.chunks.shift().drop(), t.lod.update(1, 0), t.sight.look(a, b);
  for (const o of drawn(t, street)) assert.ok(o.id >= 90);
});
test('without better models there is only the order, and whoever looks at the sky has everything in view', () => {
  const t = town([]);
  t.lod.update(0, 0), t.sight.look(eye(0, 0, 0, { far: 1000 }), eye(0, 0, 3));
  assert.ok(drawn(t, street).length < 200);
  t.sight.look(eye(0, 0, 0, { pitch: 1.3, far: 1000 }), eye(0, 0, 3));
  assert.equal(drawn(t, street).length, t.all.length);
});
