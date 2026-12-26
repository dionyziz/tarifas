// What a page tells an iPhone about its sounds, so that its silent switch does not take the voices away.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const said = [], set = { now: 'auto', get type() { return this.now; }, set type(t) { said.push((this.now = t)); } };
let look;
const page = { hidden: false, fullscreenElement: null, addEventListener: (what, f) => what === 'visibilitychange' && (look = f) };
const box = { connect: (to) => to, disconnect() {} }, stream = () => ({ getTracks: () => [], getAudioTracks: () => [{ stop() {} }] });
let ask;
Object.assign(globalThis, { document: page, location: new URL('http://localhost/'), localStorage: { getItem: () => null, setItem() {} } });
Object.assign(globalThis, { BiquadFilterNode: function () { return { ...box }; }, AudioWorkletNode: function () { return { ...box, port: { postMessage() {} } }; } });
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'iPhone Safari', vendor: 'Apple Computer, Inc.', audioSession: set, mediaDevices: { getUserMedia: () => ask() } } });
const { aloud } = await import('./aloud.js'), { Mic } = await import('./talk.js');
const ctx = { audioWorklet: { addModule: async () => {} }, createMediaStreamSource: () => ({ ...box }) };

test('whoever has switched on the radio or the wireless hears them with the silent switch on, and nobody else', () => {
  assert.equal(set.type, 'auto');
  aloud('wireless', true), aloud('radio', true), aloud('wireless', false);
  assert.equal(set.type, 'playback');
  aloud('radio', false);
  assert.deepEqual(said.splice(0), ['playback', 'auto']); // and it is not told the same twice
});
test('the microphone is only to be had while the page does not say so', async () => {
  aloud('wireless', true);
  const mic = new Mic(), then = [];
  ask = async () => (then.push(set.type), Promise.reject(new Error('no')));
  await mic.allow(ctx).catch(() => {});
  assert.deepEqual([then, set.type], [['auto'], 'playback'], 'refused: as before');
  ask = async () => (then.push(set.type), stream());
  await mic.allow(ctx);
  aloud('radio', true), look();
  assert.deepEqual([then[1], set.type], ['auto', 'auto'], 'as long as it is open');
  await mic.change(ctx, 'other');
  assert.deepEqual([then[2], set.type], ['auto', 'auto']);
  mic.drop();
  assert.equal(set.type, 'playback');
  aloud('radio', false);
});
test('out of sight it is as quiet as it was', () => {
  page.hidden = true, look();
  assert.equal(set.type, 'auto');
  page.hidden = false, look();
  assert.equal(set.type, 'playback');
  aloud('wireless', false);
});
