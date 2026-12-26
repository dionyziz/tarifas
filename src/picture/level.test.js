import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(globalThis, { matchMedia: () => ({ matches: false }), location: { search: '?q=low' } });
const { after, BELOW, byCard, byChip, LEVELS } = await import('../level.js');

test('weak phones begin with less to draw, the others do not', () => {
  for (const name of ['ANGLE (Qualcomm, Adreno (TM) 618, OpenGL ES 3.2)', 'Adreno (TM) 540, or similar', 'ANGLE (ARM, Mali-G68, OpenGL ES 3.2)', 'Mali-G57 MC2', 'Mali-G615 MC2', 'Mali-T880', 'PowerVR Rogue GE8320']) assert.equal(byChip(name), 'light', name);
  for (const name of ['ANGLE (Qualcomm, Adreno (TM) 750, OpenGL ES 3.2)', 'Adreno (TM) 650', 'Adreno (TM) 830', 'Mali-G715 MC7', 'Mali-G710', 'Mali-G610 MC6', 'ANGLE (Samsung Electronics Co. Ltd., ANGLE (Samsung Xclipse 920) on Vulkan 1.3.231, OpenGL', 'Brave', null]) assert.equal(byChip(name), 'phone', String(name));
});
test('and computers go by their card', () => {
  assert.equal(byCard('ANGLE (Intel, Mesa Intel(R) UHD Graphics 770 (ADL-S GT1), OpenGL ES 3.2)'), 'low');
  assert.equal(byCard('ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)'), 'high');
  assert.equal(byCard(null), 'high');
  const windows = (maker, name) => `ANGLE (${maker}, ${name} (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)`;
  for (const [level, ...names] of [
    ['ultra', 'NVIDIA GeForce RTX 3060', 'NVIDIA GeForce RTX 4070 SUPER', 'NVIDIA GeForce RTX 5060 Laptop GPU', 'NVIDIA GeForce RTX 2070 with Max-Q Design', 'NVIDIA GeForce GTX 1080 Ti', 'AMD Radeon RX 6700 XT', 'AMD Radeon RX 7800 XT', 'AMD Radeon RX 9070 XT', 'Apple M3 Pro', 'Apple M4 Max'],
    ['high', 'NVIDIA GeForce RTX 3050', 'NVIDIA GeForce GTX 1660 Ti', 'NVIDIA GeForce GTX 1050', 'AMD Radeon RX 580 Series', 'AMD Radeon R9 200 Series', 'AMD Radeon(TM) R7 360 Series', 'Apple M1', 'Intel(R) Arc(TM) B580 Graphics'],
    ['medium', 'NVIDIA GeForce GT 1030', 'NVIDIA GeForce MX150', 'AMD Radeon 780M Graphics', 'AMD Radeon(TM) 890M Graphics', 'Intel(R) Arc(TM) Graphics', 'Intel(R) Graphics'],
    ['low', 'AMD Radeon(TM) Graphics', 'AMD Radeon (TM) Graphics', 'AMD RadeonT 610M', 'AMD Radeon 740M Graphics', 'AMD Radeon(TM) Vega 8 Graphics', 'AMD Radeon R7 Graphics', 'AMD Radeon(TM) R5 M330', 'Intel(R) Iris(R) Xe Graphics'],
  ]) for (const name of names) assert.equal(byCard(windows(name.split(' ')[0], name)), level, name);
});
test('from every level there is a way down, and each has less to draw than the one above', () => {
  for (const top of ['high', 'phone']) { let l = top, n = 0; while (BELOW[l]) { const [q, less] = [LEVELS[l], LEVELS[BELOW[l]]]; for (const k of ['radius', 'detail', 'cars', 'traffic', 'people', 'skyline', 'most']) assert.ok(less[k] <= q[k] || l === 'low' || !q[k], `${k}: ${BELOW[l]}, ${l}`); l = BELOW[l], n++; } assert.deepEqual([l, n], ['bare', top === 'high' ? 5 : 3]); }
});
test('a phone that closed the game for want of memory comes back with less, a computer does not', () => {
  const now = { after: 137, ago: 7 };
  assert.deepEqual(['phone', 'light', 'least', 'high', 'low'].map((l) => after(l, now)), ['light', 'least', 'least', 'high', 'low']);
  assert.equal(after('phone', null), 'phone');
  assert.equal(after('phone', { after: 137, ago: 9000 }), 'phone', 'the battery was empty, perhaps');
});
test('every machine begins with all of it, and goes without what it lost its graphics with', async () => {
  let n = 0, kept = {}, once = {};
  const opens = async (search = '', what) => ((location.search = '?q=phone' + search), Object.defineProperty(globalThis, 'navigator', { value: { vendor: 'Apple Computer, Inc.', platform: 'iPhone', userAgent: 'CPU iPhone OS 18_7 like Mac OS X Version/27.1', maxTouchPoints: 5, ...what }, configurable: true }), import('../level.js?without' + n++));
  const store = (all) => ({ getItem: (k) => all[k] ?? null, setItem: (k, v) => void (all[k] = String(v)), removeItem: (k) => delete all[k] }), later = (days) => (kept = Object.fromEntries(Object.entries(kept).map(([k, v]) => [k, v.replace(/\d{13}/g, (t) => t - days * 86400e3)])));
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    globalThis.localStorage = { getItem: (k) => store(kept).getItem(k), setItem: (k, v) => store(kept).setItem(k, v) };
    globalThis.sessionStorage = store(once);
    let p = await opens();
    assert.deepEqual([p.without, p.PLATES, p.HANDS, p.spent], [[], true, true, false]);
    assert.equal(p.shed(false), undefined, 'later on it was the memory');
    p = await opens();
    assert.deepEqual([p.without, p.spent], [[], true]);
    assert.equal(p.shed(true), 'plates');
    p = await opens();
    assert.deepEqual([p.PLATES, p.HANDS], [false, true], 'and nothing else');
    assert.equal(p.shed(true), 'hands');
    p = await opens();
    assert.deepEqual([p.PLATES, p.HANDS, p.shed(true)], [false, false, undefined], 'now it can only be drawn with less of everything');
    assert.deepEqual([(await opens('&without=')).without, (await opens('&without=hands')).without], [[], ['hands']]);
    later(1);
    p = await opens();
    assert.deepEqual([p.without, p.spent], [['plates', 'hands'], false]);
    later(30);
    assert.deepEqual((await opens()).without, [], 'after a month it may try again');
    kept = { 'tarifas-elder': String(Date.now()) };
    assert.deepEqual((await opens()).without, ['plates'], 'the mark of the evening of 25 Dec 2026');

    kept = {}; // for now older iPhones begin without
    const now = async (userAgent, what) => (await opens('', { userAgent, ...what })).without.length;
    for (const old of ['CPU iPhone OS 17_6 like Mac OS X CriOS/148.0', 'CPU iPhone OS 18_7 like Mac OS X Version/26.4', 'CPU iPhone OS 26_6 like Mac OS X CriOS/159.0']) assert.equal(await now(old), 2, old);
    assert.equal(await now('Macintosh; Intel Mac OS X 10_15_7 Version/26.0', { platform: 'MacIntel' }), 2, 'an iPad');
    assert.equal(await now('CPU iPhone OS 27_2 like Mac OS X CriOS/159.0'), 0);
    assert.equal(await now('Linux; Android 14 Chrome/159.0', { vendor: 'Google Inc.', platform: 'Linux armv8l' }), 0);
    assert.deepEqual((await opens('&without=', { userAgent: 'CPU iPhone OS 17_6' })).without, []);

    globalThis.location.reload = () => {};
    p.restart('card', true);
    p = await opens();
    assert.deepEqual([p.restarted, p.goesOn], ['card', true]);
    p = await opens();
    assert.deepEqual([p.restarted, p.goesOn], [null, false], 'once');
    globalThis.localStorage = { getItem: () => { throw new Error('not allowed'); }, setItem: () => { throw new Error('not allowed'); } };
    p = await opens();
    assert.deepEqual([p.without, p.shed(true)], [[], undefined], 'where nothing can be kept it is no use to start over with less');
  } finally {
    delete globalThis.localStorage, delete globalThis.sessionStorage;
    if (was) Object.defineProperty(globalThis, 'navigator', was);
    location.search = '?q=low';
  }
});
test('what somebody has chosen stays, and a strong card has to show that it is one', async () => {
  let n = 0, kept = {}, once = {};
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), card = (name) => (globalThis.document = { createElement: () => ({ getContext: () => ({ RENDERER: 1, getParameter: () => name, getExtension: () => null }) }) });
  const opens = async (what = {}, search = '') => ((location.search = search), Object.defineProperty(globalThis, 'navigator', { value: { vendor: '', platform: 'Win32', userAgent: 'Chrome', maxTouchPoints: 0, ...what }, configurable: true }), import('../level.js?chosen' + n++)), level = () => kept['tarifas-level'] && JSON.parse(kept['tarifas-level']).level;
  const store = (all) => ({ getItem: (k) => all()[k] ?? null, setItem: (k, v) => void (all()[k] = String(v)), removeItem: (k) => delete all()[k] }), PHONE = { platform: 'MacIntel', maxTouchPoints: 5 };
  try {
    globalThis.localStorage = store(() => kept), globalThis.sessionStorage = store(() => once);
    card('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x00002786) Direct3D11 vs_5_0 ps_5_0, D3D11)');
    let p = await opens();
    assert.deepEqual([p.LEVEL, p.TRIAL, p.chosen, p.found()], ['ultra', true, null, false]);
    assert.equal(p.lower(), 'high', 'its processor cannot follow');
    p = await opens();
    assert.deepEqual([p.LEVEL, p.TRIAL, p.higher()], ['high', false, false], 'not on the same day');
    kept = {};
    (await opens()).settle();
    p = await opens();
    assert.deepEqual([p.LEVEL, p.TRIAL, p.found()], ['ultra', false, true]);

    assert.equal(p.choose('low'), true);
    p = await opens();
    assert.deepEqual([p.LEVEL, p.chosen, p.TRIAL, p.higher()], ['low', 'low', false, false]);
    assert.equal(level(), 'ultra', 'what it can do is still known');
    assert.equal((await opens({}, '?q=medium')).LEVEL, 'medium');
    p.choose(null);
    assert.deepEqual([(await opens()).LEVEL, (await opens()).chosen], ['ultra', null]);
    p.choose('high');
    p = await opens();
    assert.deepEqual([p.LEVEL, p.lower(true), p.chosen], ['high', 'medium', null], 'without its graphics nobody plays');
    assert.equal((await opens()).LEVEL, 'medium');

    kept = { 'tarifas-graphics': 'phone', 'tarifas-level': JSON.stringify({ level: 'light', at: Date.now() }) };
    assert.deepEqual([(await opens(PHONE)).LEVEL, (await opens()).chosen], ['phone', null], 'and that of a phone is none for a computer');
    once = { 'tarifas-open': JSON.stringify({ since: Date.now() - 60e3, at: Date.now() - 5e3 }) };
    p = await opens(PHONE);
    assert.deepEqual([p.LEVEL, p.chosen, level()], ['light', null, 'light'], 'nor what made it close the page');

    globalThis.localStorage = { getItem: () => null, setItem: () => { throw new Error('not allowed'); }, removeItem: () => { throw new Error('not allowed'); } };
    p = await opens();
    assert.deepEqual([p.choose('low'), p.chosen], [false, null]);
  } finally {
    delete globalThis.localStorage, delete globalThis.sessionStorage, delete globalThis.document;
    if (was) Object.defineProperty(globalThis, 'navigator', was);
    location.search = '?q=low';
  }
});
test('half of the players are in a trial, always the same ones, also where the browser keeps nothing', async () => {
  let n = 0, kept = {};
  const drawn = async (search = '') => {
    location.search = '?q=low' + search;
    return (await import('../level.js?half' + n++)).half('trial');
  };
  try {
    globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => void (kept[k] = v) };
    const first = await drawn();
    assert.equal(kept['tarifas-trial'], first ? '1' : '0');
    for (let k = 0; k < 5; k++) assert.equal(await drawn(), first);
    assert.deepEqual([await drawn('&trial'), await drawn(), await drawn('&trial=0'), await drawn()], [true, true, false, false]);
    for (const store of [globalThis.localStorage, { getItem: () => { throw new Error('not allowed'); } }]) {
      globalThis.localStorage = store;
      const seen = new Set();
      for (let k = 0; k < 40; k++) (kept = {}), seen.add(await drawn());
      assert.equal(seen.size, 2);
    }
  } finally {
    delete globalThis.localStorage;
    location.search = '?q=low';
  }
});

test('a phone climbs back as well, but not once it has lost its graphics or closed the page', async () => {
  let n = 0, kept = {}, once = {};
  const KEY = 'tarifas-level', was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), phone = { vendor: 'Apple Computer, Inc.', platform: 'iPad', userAgent: 'CPU iPhone OS 18_7 like Mac OS X Version/27.1', maxTouchPoints: 5 };
  const opens = async () => ((location.search = ''), Object.defineProperty(globalThis, 'navigator', { value: phone, configurable: true }), import('../level.js?phones' + n++)), begins = (level, more) => (kept = { [KEY]: JSON.stringify({ level, at: Date.now(), ...more }) });
  const media = globalThis.matchMedia;
  try {
    globalThis.matchMedia = () => ({ matches: true });
    globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => void (kept[k] = String(v)), removeItem: (k) => delete kept[k] };
    globalThis.sessionStorage = { getItem: (k) => once[k] ?? null, setItem: (k, v) => void (once[k] = String(v)), removeItem: (k) => delete once[k] };
    begins('least', { waits: 0 });
    for (const to of ['light', 'phone']) {
      assert.equal((await opens()).higher(), to);
      const p = await opens();
      assert.deepEqual([p.LEVEL, p.TRIAL, p.settle()], [to, true, to]);
    }
    assert.equal((await opens()).higher(), false, 'there is none above');
    assert.equal((await opens()).lower(), 'light');
    assert.equal((await opens()).higher(), false, 'not on the same day');
    begins('light', { waits: 0, lost: true });
    assert.equal((await opens()).higher(), false, 'it lost its graphics');
    for (const [level, then] of [['phone', 'light'], ['least', 'least']]) {
      begins(level, { waits: 0 }), (once['tarifas-open'] = JSON.stringify({ since: Date.now() - 3e5, at: Date.now() - 5e3 }));
      let p = await opens();
      assert.deepEqual([p.LEVEL, p.higher()], [then, false], 'the phone has just closed it');
      delete once['tarifas-open'];
      p = await opens();
      assert.deepEqual([p.LEVEL, p.higher()], [then, false], 'and may do so again');
    }
  } finally {
    delete globalThis.localStorage, delete globalThis.sessionStorage;
    globalThis.matchMedia = media;
    if (was) Object.defineProperty(globalThis, 'navigator', was);
  }
});
test('a computer climbs back a level at a time, and one that it cannot take is left alone for longer every time', async () => {
  let n = 0, kept = {};
  const KEY = 'tarifas-level', was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), mac = { vendor: '', platform: 'MacIntel', userAgent: 'Firefox', maxTouchPoints: 0 };
  const opens = async (search = '', what) => ((location.search = search), Object.defineProperty(globalThis, 'navigator', { value: { ...mac, ...what }, configurable: true }), import('../level.js?climbs' + n++)), later = (days) => (kept[KEY] = kept[KEY].replace(/\d{13}/, (t) => t - days * 86400e3));
  const begins = (level, more) => (kept = { [KEY]: JSON.stringify({ level, at: Date.now(), ...more }) });
  try {
    globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => void (kept[k] = String(v)) };
    begins('low'); // as it was kept before there was a way back
    let p = await opens();
    assert.deepEqual([p.LEVEL, p.TRIAL, p.higher()], ['low', false, 'medium']);
    p = await opens();
    assert.deepEqual([p.LEVEL, p.TRIAL], ['medium', true]);
    assert.deepEqual([p.settle(), p.higher()], ['medium', 'high'], 'the same visit may show that it can, and has time for more');
    p = await opens();
    assert.deepEqual([p.LEVEL, p.TRIAL, p.higher(), p.settle()], ['high', true, 'ultra', 'high']);
    p = await opens();
    assert.deepEqual([p.LEVEL, p.TRIAL], ['high', false]);
    later(40);
    assert.equal((await opens()).LEVEL, 'high', 'whatever its card is called');

    for (const days of [1, 2, 4, 8]) {
      assert.equal(p.lower(), 'medium');
      p = await opens();
      assert.deepEqual([p.LEVEL, p.TRIAL, p.higher()], ['medium', false, false], 'not on the same day');
      later(days - 0.1);
      assert.equal((await opens()).higher(), false, 'nor before ' + days);
      later(0.2);
      assert.equal((await opens()).higher(), 'high');
      p = await opens();
    }
    begins('medium');
    assert.equal((await opens()).lower(), 'low');
    assert.equal((await opens()).higher(), 'medium', 'something else was running, perhaps: it did not climb there');

    begins('high');
    assert.equal((await opens()).lower(true), 'medium');
    p = await opens();
    assert.deepEqual([p.higher(), p.lower()], [false, 'low'], 'it lost its graphics there');
    later(13);
    assert.equal((await opens()).higher(), false);

    begins('low');
    assert.equal((await opens('?q=low')).higher(), false, 'whoever asks for a level gets that one');
    begins('light');
    assert.equal((await opens('', { maxTouchPoints: 5 })).higher(), 'phone', 'an iPad that says it is a Mac');
    globalThis.localStorage = { getItem: () => kept[KEY], setItem: () => { throw new Error('not allowed'); } };
    begins('low');
    assert.equal((await opens()).higher(), false, 'nothing can be kept');
  } finally {
    delete globalThis.localStorage;
    if (was) Object.defineProperty(globalThis, 'navigator', was);
    location.search = '?q=low';
  }
});
