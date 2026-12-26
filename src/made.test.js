import test from 'node:test';
import assert from 'node:assert/strict';
import { called, Made } from './made.js';

const program = (key, more) => ({ cacheKey: 'STANDARD,1,2,' + key, name: 'MeshStandardMaterial', ready: false, isReady() { return this.ready; }, ...more });

test('a shader goes by the name of its material, or by the kind of it', () => {
  assert.equal(called(program('ground')), 'ground');
  assert.equal(called(program('terrain-near')), 'terrain-near');
  assert.equal(called(program('(s) => { s.uniforms.a = b; }')), 'Standard');
  assert.equal(called({ cacheKey: 'x,', type: 'ShaderMaterial' }), 'Shader');
});

test('each shader says when it is ready, counted from when it was asked for, and once', () => {
  const info = { programs: [program('ground'), program('building')] }, m = new Made({ info }), [ground, building] = info.programs;
  m.look(0), m.beat(100);
  assert.deepEqual(m.tell(), {});
  building.ready = true, m.beat(200);
  info.programs.push(program('prop', { ready: true })), m.look(850);
  ground.ready = true, m.beat(900), m.beat(1000);
  assert.deepEqual(m.tell(), { made: { n: 3, long: [['ground', 900], ['building', 200], ['prop', 50]] } });
});
