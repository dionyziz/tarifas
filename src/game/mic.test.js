// Asking for the microphone in the middle of a shift, in a browser that takes its time. This one says that it is Chrome on an iPhone, which is Safari inside.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const page = { fullscreenElement: null, exitFullscreen: async () => void (page.fullscreenElement = null) };
let ask;
const box = { connect: (to) => to, disconnect() {} };
Object.assign(globalThis, { location: new URL('http://localhost/'), localStorage: { getItem: () => null, setItem() {} }, document: page });
Object.assign(globalThis, { BiquadFilterNode: function () { return { ...box }; }, AudioWorkletNode: function () { return { ...box, port: { postMessage() {} } }; } });
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'iPhone CriOS/159.0 Mobile Safari', vendor: 'Apple Computer, Inc.', mediaDevices: { getUserMedia: (o) => ask(o) } } });
const { Mic, Talk } = await import('./talk.js');

const stream = () => { const t = { stop() { t.stopped = true; } }; return { t, getTracks: () => [t], getAudioTracks: () => [t] }; };
const soon = () => new Promise((ok) => setImmediate(ok));
/** Somebody with a pass who has no microphone yet. module: what comes of loading the part that listens. */
function set({ module = async () => {} } = {}) {
  const told = [], notes = [], ctx = { audioWorklet: { addModule: () => module() }, createMediaStreamSource: () => ({ ...box }) }, t = Object.create(Talk.prototype);
  const g = { sound: { ctx }, hud: { toast: (text) => told.push(text), deaf: (shut, out, no) => shut && told.push([out.to, no]) }, record: { note: (...n) => notes.push(n.join(' ')) } };
  Object.assign(t, { g, f: { ride: { person: {} } }, can: { think: true, hear: true }, mic: new Mic(), next: {}, state: 'idle' });
  return { t, told, notes, mic: t.mic };
}

test('Safari asks where one can see it, and the screen is filled again afterwards', async () => {
  const { t, mic, told } = set(), s = stream(), seen = [];
  mic.wide = () => seen.push('wide');
  page.fullscreenElement = {};
  ask = async () => (seen.push(page.fullscreenElement ? 'behind the page' : 'in sight'), s);
  await t.asks('ok');
  assert.deepEqual([seen, told, !!mic.node], [['in sight', 'wide'], ['ok'], true]);
});
test('a question without an answer is said, and does not swallow the presses after it', async (c) => {
  c.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  c.mock.method(performance, 'now', () => now);
  const { t, mic, told, notes } = set(), first = stream(), second = stream(), answers = [], n = () => answers.length;
  ask = () => new Promise((ok) => answers.push(ok));
  t.press(), t.press();
  await soon();
  c.mock.timers.tick(1500);
  assert.deepEqual([n(), told.length, notes], [1, 2, ['mic waits: permission']]);
  assert.match(told[0], /άδειά σας/);
  now = 5000;
  t.press();
  await soon();
  assert.equal(n(), 2);
  answers[1](second);
  await soon(), await soon();
  assert.ok(mic.node && !second.t.stopped);
  assert.deepEqual([told.length, notes.at(-1)], [3, 'mic ok']);
  answers[0](first);
  await soon(), await soon();
  assert.deepEqual([first.t.stopped, second.t.stopped, notes.length], [true, undefined, 2], 'one is enough');
});
test('nor does a module that never loads', async (c) => {
  let now = 0, tries = 0;
  c.mock.method(performance, 'now', () => now);
  const { t, mic } = set({ module: () => (tries++ ? Promise.resolve() : new Promise(() => {})) });
  ask = async () => stream();
  void t.asks('ok');
  await soon();
  assert.deepEqual([mic.waits, mic.node], ['module', undefined]);
  now = 5000;
  await t.asks('ok');
  assert.ok(mic.node);
});
test('another microphone, chosen while the first one is awaited, is the one that opens', async () => {
  const { t, mic } = set(), first = stream(), second = stream(), answers = [];
  ask = () => new Promise((ok) => answers.push(ok));
  void t.asks('ok');
  await soon();
  const other = mic.change(t.g.sound.ctx, 'usb');
  answers[0](first), answers[1](second);
  await other, await soon();
  assert.deepEqual([first.t.stopped, second.t.stopped, mic.tracks], [true, undefined, [second.t]]);
});
test('an iPhone whose microphone gives nothing gets the others that it has, each of them once, and at the end the usual one anew', async () => {
  const { t, mic, told, notes } = set(), asked = [];
  t.g.touch = true;
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'ears' }, { kind: 'videoinput', deviceId: 'eye' }, { kind: 'audioinput', deviceId: 'phone' }];
  ask = async ({ audio }) => {
    const s = stream(), id = audio.deviceId;
    asked.push(id);
    return Object.assign(s.t, { getSettings: () => ({ deviceId: id || 'ears', sampleRate: 48000 }) }), s;
  };
  await t.asks('ok');
  assert.deepEqual([await t.another(), await t.another(), await t.another()], [true, true, false]);
  assert.deepEqual(asked, [undefined, 'phone', undefined]);
  assert.deepEqual([!!mic.node, told.length, notes.length], [true, 3, 4]);
  mic.tracks[0].onended(); // the headset has gone: from here on it may be any of them again
  assert.equal(mic.tried, null);
});
test('a microphone that was closed says nothing more: its silence would stand between the pieces of what the next one hears', async () => {
  const taps = [], sources = [], heard = [], { t, mic } = set(), { AudioWorkletNode } = globalThis;
  t.g.touch = true;
  t.g.sound.ctx.createMediaStreamSource = () => (sources.push({ ...box, disconnect() { this.off = true; } }), sources.at(-1));
  globalThis.AudioWorkletNode = function () { return taps.push({ ...box, port: { told: [], postMessage(m) { this.told.push(m); } } }), taps.at(-1); };
  ask = async () => { const s = stream(); return Object.assign(s.t, { getSettings: () => ({ deviceId: 'phone' }) }), s; };
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'phone' }];
  const says = (n, level) => taps[n].port.onmessage?.({ data: { pcm: new Int16Array(1600), level } });
  await t.asks('ok');
  mic.air = ({ level }) => heard.push(level);
  says(0, 0.5);
  assert.equal(await t.another(), true); // the phone has taken it away
  says(0, 0), says(1, 0.4), says(0, 0), says(1, 0.3);
  assert.deepEqual([heard, sources.map((s) => !!s.off), taps.map((n) => n.port.told)], [[0.5, 0.4, 0.3], [true, false], [['over'], []]]);
  assert.equal(await t.another(), true, 'this one worked, so it may be opened anew when the phone takes it away again');
  assert.equal(await t.another(), false, 'and one that never gave anything only once');
  globalThis.AudioWorkletNode = AudioWorkletNode;
});
test('on a computer nobody opens another microphone than the one that was switched off', async () => {
  const { t, mic } = set();
  ask = async () => stream();
  await t.asks('ok');
  const { tracks } = mic;
  assert.equal(await t.another(), false);
  assert.equal(mic.tracks, tracks);
});
test('Chrome on an iPhone that keeps the microphone from it: the way to Safari for whoever has a pass, a line for the others', async () => {
  const { t, told, notes } = set();
  ask = () => Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' }));
  await t.asks('ok');
  t.can.paid = { code: 'AEHK-3479' };
  await t.asks('ok');
  assert.deepEqual([told.length, told[1][0], told[0] === told[1][1], notes], [2, 'x-safari-http://localhost/?code=AEHK-3479&app=Chrome', true, ['mic NotAllowedError', 'mic NotAllowedError']]);
  assert.match(told[0], /iPhone.*Chrome.*Ρυθμίσεις.*Safari/);
});
test('whoever has said no to the question themselves is told to load the page again, and gets the settings only once that has not helped', async (c) => {
  let now = 0;
  c.mock.method(performance, 'now', () => now);
  const { t, told } = set(), no = () => Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' }));
  t.can.paid = { code: 'AEHK-3479' };
  ask = () => ((now += 2500), no()); // they have read it first
  await t.asks('ok');
  ask = no; // and from then on the browser answers for them
  await t.asks('ok');
  assert.deepEqual([told.length, told[0], told[1]], [2, told[1], 'Η κουβέντα θέλει μικρόφωνο. Ανανεώστε τη σελίδα, πατήστε ξανά το κουμπί και μετά «Να επιτρέπεται».']);
  ask = async () => stream();
  await t.asks('ok');
  t.mic.drop(), (t.mic.asked = null);
  ask = no; // as on a page that was loaded again, where the phone says no at once
  await t.asks('ok');
  assert.deepEqual([told[2], told[3][0].slice(0, 9)], ['ok', 'x-safari-']);
});
