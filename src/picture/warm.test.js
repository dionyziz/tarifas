import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

globalThis.location ??= { search: '?q=light' };
globalThis.matchMedia ??= () => ({ matches: false });
// the real one keeps the test from ever ending
globalThis.MessageChannel = class {
  port1 = {};
  port2 = { postMessage: () => setImmediate(() => this.port1.onmessage()) };
};
const { ahead, bring, foremost, handEarly, SLOWLY } = await import('../warm.js'), { Quad, quads } = await import('./quad.js');

test('the shaders of a scene are asked for once, at the right target, and what comes later by itself', async () => {
  const scene = new THREE.Scene(), camera = new THREE.Camera(), target = {}, asked = [];
  let at = null;
  const renderer = { setRenderTarget: (t) => (at = t), compile: (list, c, s) => list.traverse((o) => asked.push([o, at, c, s])) };
  const add = (n) => Array.from({ length: n }, () => new THREE.Mesh()).map((m) => (scene.add(m), m));
  const first = add(14);
  scene.add(new THREE.Group(), new THREE.AmbientLight());
  await Promise.all([ahead(renderer, target, scene, camera), ahead(renderer, target, scene, camera)]);
  assert.deepEqual(asked.map((a) => a[0]), first);
  assert.ok(asked.every((a) => a[1] === target && a[2] === camera && a[3] === scene));
  assert.equal(at, null);
  const [more] = add(1);
  await ahead(renderer, target, scene, camera);
  assert.equal(asked.length, 15), assert.equal(asked[14][0], more);
});

test('the largest shaders of the street are asked for before it has any things, in its light, and then what is worked out on the picture', async () => {
  const scene = new THREE.Scene(), camera = new THREE.Camera(), target = {}, asked = [], ground = new THREE.Material(), house = new THREE.Material();
  let at, before; // and how many had been asked for when the card was asked whether it is through
  const gl = { TIMEOUT_EXPIRED: 1, fenceSync: () => ((before = asked.length), {}), flush() {}, deleteSync() {}, isContextLost: () => false, clientWaitSync: () => 0 };
  const renderer = { getContext: () => gl, setRenderTarget: (t) => (at = t), compile: (list, c, s) => list.traverse((o) => asked.push([o.material, at, s === scene, Object.keys(o.geometry.attributes).slice(0, 2)])) };
  const glow = new Quad(new THREE.Material()), screen = new Quad(new THREE.Material(), true), late = new Quad(new THREE.Material());
  try {
    await foremost(renderer, target, scene, camera, [ground, house]);
    const corners = ['position', 'normal'];
    assert.deepEqual(asked.map((a) => a.slice(0, 3)), [[ground, target, true], [house, target, true], [glow.material, target, false], [late.material, target, false], [screen.material, null, false]]);
    assert.ok(asked.slice(0, 2).every((a) => corners.every((n, i) => a[3][i] === n)), 'without a normal it would be another shader');
    assert.equal(scene.children.length, 0), assert.equal(at, null);
    assert.equal(before, 5, 'it ends when the card has all of them');
  } finally {
    quads.length = 0;
  }
});

test('the first picture does without what moves and what is out of sight, and it all comes afterwards', async () => {
  const { spare } = await import('../warm.js');
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100), box = new THREE.BoxGeometry();
  const put = (name, z, more = {}) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ name }));
    m.position.z = z;
    m.material.userData = more;
    scene.add(m);
    return m;
  };
  const house = put('house', -5), behind = put('behind', 5), cab = put('cab', -4, { moves: true }), guest = put('guest', -3);
  guest.visible = false; // nobody sits there yet
  assert.deepEqual(spare([[null, scene, camera]]).map((m) => m.name), ['cab', 'behind', 'guest']);
  house.material.customProgramCacheKey = () => 'hill';
  assert.deepEqual(spare([[null, scene, camera]], ['hill']).map((m) => m.name), ['house', 'cab', 'behind', 'guest'], 'what the houses hide comes first of all');
  guest.material.customProgramCacheKey = () => 'paint';
  assert.deepEqual(spare([[null, scene, camera]], ['paint', 'hill']).map((m) => m.name), ['guest', 'house', 'cab', 'behind'], 'and what the list names first comes first');
  assert.ok([house, behind, cab, guest].every((o) => o.material.visible), 'only looking hides nothing');
});

test('what the start does not wait for is not asked for ahead of it', async () => {
  const scene = new THREE.Scene(), asked = [], renderer = { setRenderTarget() {}, compile: (list) => list.traverse((o) => asked.push(o.material.name)) };
  const put = (name, moves) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ name }));
    m.material.userData = { moves };
    m.material.customProgramCacheKey = () => name;
    scene.add(m);
  };
  put('house'), put('cab', true), put('hill');
  await ahead(renderer, null, scene, null, ['hill']);
  assert.deepEqual(asked, ['house']);
  await ahead(renderer, null, scene, null);
  assert.deepEqual(asked, ['house', 'cab', 'hill'], 'whoever waits for all of them gets them all');
});

test('where the picture stops for each shader only what is named comes later: nobody drives into a car that is not there yet', async () => {
  const { spare } = await import('../warm.js'), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100), asked = [];
  const put = (name, more) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ name }));
    m.position.z = 5; // behind the camera
    m.material.userData = { ...more };
    m.material.customProgramCacheKey = () => name;
    scene.add(m);
    return m;
  };
  put('sign'), put('car', { moves: true }), put('house').visible = false, put('paint');
  assert.deepEqual(spare([[null, scene, camera]], SLOWLY).map((m) => m.name), ['paint', 'sign']);
  await ahead({ setRenderTarget() {}, compile: (list) => list.traverse((o) => asked.push(o.material.name)) }, null, scene, null, SLOWLY);
  assert.deepEqual(asked, ['car', 'house'], 'and the rest is made before the start, in sight or not');
});

test('and it comes one after the other, each when the cab stands, unless it needs no new shader', async () => {
  const scene = new THREE.Scene(), said = [], programs = [], gl = { TIMEOUT_EXPIRED: 1, fenceSync: () => ({}), flush() {}, deleteSync() {}, isContextLost: () => false, clientWaitSync: () => 0 };
  const renderer = {
    info: { programs }, extensions: { has: () => false }, getContext: () => gl, getRenderTarget: () => null, setRenderTarget() {}, properties: { get: () => ({}) },
    compile: (list) => list.traverse(({ material: m }) => (said.push('make ' + m.name), programs.some((p) => p.cacheKey === 'x,' + m.name) || programs.push({ cacheKey: 'x,' + m.name }))),
  };
  const all = ['paint', 'sign', 'sign'].map((name) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ name }));
    m.material.customProgramCacheKey = () => name, m.material.visible = false;
    scene.add(m);
    return m.material;
  });
  const { made } = await bring(renderer, () => [[null, scene, null]], new Set(all), async (again) => said.push(again ? 'again' : 'stand', all.filter((m) => m.visible).length));
  assert.deepEqual(said, ['stand', 0, 'make paint', 'stand', 1, 'make sign', 'again', 2, 'make sign']);
  assert.ok(all.every((m) => m.visible));
  assert.equal(made.n, 2), assert.deepEqual(made.long.map(([name]) => name).sort(), ['paint', 'sign']);
});

test('while nobody sees the picture there is nothing of it but a dot, whatever the window does', async () => {
  const { View } = await import('../view.js'), made = [], renderer = { setPixelRatio() {}, setSize: (...a) => made.push(a.slice(0, 2)) };
  Object.assign(globalThis, { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3 });
  const v = Object.assign(Object.create(View.prototype), { renderer, q: { pixelRatio: 1, msaa: 2 }, pace: { scale: 1, upTo() {} }, sharpen: { material: { uniforms: { k: {} } } }, targets: (...a) => made.push(a) });
  v.resize();
  const whole = made.splice(0);
  v.rest(false), v.resize(), assert.deepEqual(made.splice(0), whole);
  v.rest(true), v.rest(true), v.resize();
  assert.deepEqual(made.splice(0), [[8, 8], [8, 8, 8, 8]]);
  v.rest(false), assert.deepEqual(made, whole, 'and then all of it again');
});

test('a large picture goes to the card layer by layer, the next one when the last was taken, and is let go at the end', async () => {
  const N = 1024, t = new THREE.DataArrayTexture(new Uint8Array(N * N * 4 * 3), N, N, 3), did = [];
  let busy = 3; // so many times the card says that it is not through
  const gl = {
    TIMEOUT_EXPIRED: 1, fenceSync: () => ({}), flush() {}, deleteSync() {}, isContextLost: () => false,
    clientWaitSync: () => (busy-- > 0 ? 1 : (did.push('taken'), 0)), generateMipmap: () => did.push('smaller ones'),
  };
  const renderer = {
    getContext: () => gl, state: { bindTexture: (kind, x) => did.push(x), unbindTexture() {} }, properties: { get: () => ({ __webglTexture: 'its own' }) },
    initTexture(x) { did.push([...x.layerUpdates]), x.clearLayerUpdates(), x.onUpdate?.(x); },
  };
  t.generateMipmaps = true, t.onUpdate = () => did.push('let go');
  await handEarly(renderer, [null, Promise.resolve([t])]);
  assert.deepEqual(did, [[0], 'taken', [1], 'taken', [2], 'taken', 'its own', 'smaller ones', 'let go', 'taken']);
  assert.equal(t.mipmapsAutoUpdate, false, 'or the smaller ones are made after every layer');
});
