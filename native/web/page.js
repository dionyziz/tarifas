// In the system's web view, clear over the street: does what web/mirror.js says and tells it what is pressed and written. Nothing of the game is in here.
{
  // what the game puts into its head comes after the looks that page.html has already
  const nodes = new Map([[1, document.documentElement], [2, document.body], [3, document.documentElement.appendChild(Object.assign(document.createElement('div'), { hidden: true }))]]), number = new WeakMap([[document.documentElement, 1], [document.body, 2]]), watched = new Map(), SVG = 'http://www.w3.org/2000/svg';
  let out = [];
  const say = (...m) => out.push(m), post = () => { if (out.length) app.tell('page ' + JSON.stringify(out)), (out = []); };
  /** A film that has been made here comes with the page's own words. As an address of its own the web view can also jump in it. Its 1080 dots would push the page apart here. */
  const film = (e, v) => Object.assign(e, { src: URL.createObjectURL(new Blob([Uint8Array.fromBase64(v.slice(v.indexOf(',') + 1))], { type: 'video/mp4' })), controls: true, loop: true, playsInline: true, autoplay: true, style: 'contain: size' });
  const names = (e, k, v) => (k === 'src' && e.localName === 'video' && v?.startsWith('data:') ? film(e, v) : v === null ? e.removeAttribute(k) : e.setAttribute(k, v));
  const looks = (e, k, v) => (k.includes('-') ? (v === '' ? e.style.removeProperty(k) : e.style.setProperty(k, v)) : (e.style[k] = v));
  const make = (d, svg) => {
    if (d.length === 2) { const t = document.createTextNode(d[1]); return nodes.set(d[0], t), number.set(t, d[0]), t; }
    const [n, tag, attrs, styles, typed, kids] = d, inside = svg || tag === 'svg', e = inside ? document.createElementNS(SVG, tag) : document.createElement(tag);
    nodes.set(n, e), number.set(e, n);
    for (const k in attrs) try { names(e, k, attrs[k]); } catch { /* a name that only a loose reader of html lets through */ }
    for (const k in styles) looks(e, k, styles[k]);
    for (const c of kids) e.append(make(c, inside && tag !== 'foreignObject'));
    if (typed !== null) e.value = typed;
    return e;
  };
  const lose = (e) => { const n = number.get(e); nodes.delete(n), watched.delete(n); for (const c of e.childNodes) lose(c); };
  const box = (e) => { const r = e.getBoundingClientRect?.(); return r ? [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100) : [0, 0, 0, 0]; };
  /** `now 12 clipPath`: how it looks at this moment, which the other side cannot know. */
  const real = (v) => (typeof v === 'string' && v.startsWith('now ') ? getComputedStyle(nodes.get(+v.split(' ')[1]) ?? document.body)[v.split(' ')[2]] : v);
  const DO = {
    k(n, kids) {
      const e = nodes.get(n);
      if (!e) return;
      const all = kids.map((c) => (typeof c === 'number' ? nodes.get(c) : make(c, e.namespaceURI === SVG))).filter(Boolean), stay = new Set(all);
      for (const c of [...e.childNodes]) if (!stay.has(c) && number.has(c)) c.remove();
      all.forEach((c, k) => { if (e.childNodes[k] !== c) e.insertBefore(c, e.childNodes[k] ?? null); });
    },
    d(n) { const e = nodes.get(n); if (e) lose(e); },
    a(n, k, v) { const e = nodes.get(n); if (e) names(e, k, v); }, s(n, k, v) { const e = nodes.get(n); if (e) looks(e, k, v); }, t(n, v) { const e = nodes.get(n); if (e) e.data = v; },
    p(n, k, v) { const e = nodes.get(n); if (e && e[k] !== v) e[k] = v; },
    r(n) { watched.set(n, ''); },
    f(n) { const e = nodes.get(n); e?.focus(); if (/^(input|textarea)$/i.test(e?.tagName)) app.tell('keys to the page'); }, b(n) { nodes.get(n)?.blur(); }, i(n, how) { nodes.get(n)?.scrollIntoView(how); },
    m(n, steps, how) { const f = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v.map(real) : real(v)])); nodes.get(n)?.animate(Array.isArray(steps) ? steps.map(f) : f(steps), how); },
    c(n, w, h, png) { const e = nodes.get(n), i = new Image(); i.onload = () => { if (e.width !== w || e.height !== h) (e.width = w), (e.height = h); const g = e.getContext('2d'); g.clearRect(0, 0, w, h), g.drawImage(i, 0, 0); }; i.src = 'data:image/png;base64,' + png; },
  };
  globalThis.got = (list) => { for (const [what, ...a] of list) try { DO[what](...a); } catch (e) { app.tell(`fault ${what} ${a.slice(0, 3).join(' ').slice(0, 60)} ${e.message}`); } look(); };
  function look() {
    const r = [];
    for (const [n, was] of watched) { const e = nodes.get(n), now = e ? box(e) : null; if (now && now.join() !== was) watched.set(n, now.join()), r.push([n, ...now]); }
    if (r.length) say('r', r), post();
  }
  setInterval(look, 100);

  // ---- what is heard (web/sound.js)
  let A, nodes_ = new Map();
  const hear = (...m) => (say('h', ...m), post()), numbers = (s) => new Int16Array(Uint8Array.fromBase64(s).buffer), text = (d) => new Uint8Array(Int16Array.from(d, (v) => Math.max(-1, Math.min(1, v)) * 32767).buffer).toBase64();
  const get = (n) => (n === 0 ? A.destination : nodes_.get(n));
  const sound = (b) => {
    if (typeof b === 'number') return nodes_.get(b);
    const s = A.createBuffer(b.d.length, b.length, b.rate);
    b.d.forEach((d, k) => s.copyToChannel(Float32Array.from(numbers(d), (v) => v / 32768), k)), nodes_.set(b.n, s);
    return s;
  };
  /** For the log: does something pile up on this side? */
  globalThis.grown = () => `${document.getElementsByTagName('*').length} elements, ${nodes.size} known, ${nodes_.size} sounds, ${watched.size} watched`;
  // Windows: the program fetches the mp3 of a station and hands it over piece by piece, src/radio.rs says why
  const stations = new Map(), WINDOWS = /Win/.test(navigator.platform), LINUX = /Linux/.test(navigator.platform);
  const tune = (n, e, url) => { e.comes = new Promise((set) => stations.set(n, { e, url, set, came: [] })), app.tell(`radio ${n} ${url}`); };
  const hush = (n) => stations.delete(n) && app.tell(`hush ${n}`);
  // The player has little room, and once it is full it takes nothing more: it gets half a minute, and the rest waits. While the radio is paused the station goes on, and nobody wants to hear all that later
  const pour = (s) => {
    const { b, m, e, came } = s;
    if (came.length > 500) came.splice(0, came.length - 100);
    if (!b || b.updating || m.readyState !== 'open' || !came.length) return;
    if (b.buffered.length) {
      const from = b.buffered.start(0), at = Math.max(e.currentTime, from);
      if (at - from > 40) return b.remove(0, at - 10);
      if (b.buffered.end(b.buffered.length - 1) - at > 30) return;
    }
    const d = came.shift();
    if (d) b.appendBuffer(d); else m.endOfStream();
  };
  globalThis.station = (n, kind, d) => {
    const s = stations.get(n);
    if (!s) return;
    if (kind === null) return s.came.push(d && Uint8Array.fromBase64(d)), pour(s);
    if (kind !== 'audio/mpeg') return stations.delete(n), (s.e.src = s.url), s.set();
    s.m = new MediaSource(), (s.e.src = URL.createObjectURL(s.m)), s.set();
    s.m.onsourceopen = () => { URL.revokeObjectURL(s.e.src), (s.b = s.m.addSourceBuffer(kind)), (s.b.onupdateend = s.e.ontimeupdate = () => pour(s)), pour(s); };
  };
  const SOUND = {
    open(sampleRate) { (A = new AudioContext({ sampleRate })), (A.onstatechange = () => hear('time', A.currentTime, A.state)), setInterval(() => hear('time', A.currentTime, A.state), 250); },
    // the sound of a film, faster than it can be heard
    aside(n, to, many, length, rate) { const o = new OfflineAudioContext(many, length, rate); nodes_.set(n, o), nodes_.set(to, o.destination); },
    render(n, of, to) { nodes_.get(of).startRendering().then((b) => hear('mixed', n, { length: b.length, rate: b.sampleRate, d: Array.from({ length: b.numberOfChannels }, (_, k) => new Uint8Array(b.getChannelData(k).buffer).toBase64()) }), (e) => hear('mixed', n, null, e.message)).finally(() => (nodes_.delete(of), nodes_.delete(to))); },
    new(n, kind, how, _, of) {
      const A_ = of ? nodes_.get(of) : A;
      for (const k of ['curve']) if (how[k]) how[k] = Float32Array.from(how[k]);
      for (const k of ['mediaStream', 'mediaElement']) if (how[k]) how[k] = nodes_.get(how[k]);
      const e = kind === 'AudioWorkletNode' ? new AudioWorkletNode(A_, how.name, how) : new globalThis[kind](A_, how);
      if (e.port) e.port.onmessage = ({ data: { pcm, ...more } }) => hear('port', n, { ...more, pcm: new Uint8Array(pcm.buffer).toBase64() });
      nodes_.set(n, e);
      if (e.start) e.onended = () => (nodes_.delete(n), hear('ended', n));
      if (kind === 'AnalyserNode' && !of) { const w = new Float32Array(e.fftSize); let still = false; setInterval(() => { e.getFloatTimeDomainData(w); const none = w.every((v) => Math.abs(v) < 0.004); if (!none || !still) hear('wave', n, Array.from(w, (v) => Math.round(v * 127))); still = none; }, 40); }
    },
    set(n, k, v) { const e = get(n); if (e) e[k].value = v; }, put(n, k, v) {
      const e = get(n);
      // a tape of our own: the hand-over of files (src/page) cannot do pieces, and a player asks for pieces
      if (k === 'src' && e && v.startsWith('/')) { e.dataset.of = v; const at = fetch(v).then((r) => r.blob()).then((b) => { if (e.dataset.of === v) e.src = URL.createObjectURL(b); }); e.comes = at; return; }
      if (k === 'src' && e && WINDOWS && /^https?:/.test(v)) return tune(n, e, v);
      // Linux: by way of the program, which src/page/station.rs says why
      if (k === 'src' && LINUX && /^https?:/.test(v)) v = '/_r/' + v;
      if (k === 'src' && e) e.comes = null; if (e) e[k] = k === 'curve' && v ? Float32Array.from(v) : v; },
    at(n, k, what, a) { const e = get(n); if (what === 'setValueCurveAtTime') a[0] = Float32Array.from(a[0]); e?.[k][what](...a); },
    join(n, to, out, into) { const [a, b] = [get(n), get(to)]; if (a && b) typeof into === 'string' ? a.connect(b[into], out) : a.connect(b, out, into); },
    part(n, to) { const e = get(n), t = to === undefined ? null : get(to); if (e) t ? e.disconnect(t) : to === undefined && e.disconnect(); },
    buffer(n, b) { const s = sound(b), e = get(n); if (e) e.buffer = s; }, wave(n, r, i) { get(n)?.setPeriodicWave(A.createPeriodicWave(Float32Array.from(r), Float32Array.from(i))); },
    call(n, what, a) { if (what === 'removeAttribute') hush(n); get(n)?.[what](...a); }, drop(n) { hush(n), nodes_.delete(n); },
    resume() { void A.resume(); }, suspend() { void A.suspend(); },
    read(n, d) { A.decodeAudioData(Uint8Array.fromBase64(d).buffer).then((b) => (nodes_.set(n, b), hear('read', n, { length: b.length, rate: b.sampleRate, d: Array.from({ length: b.numberOfChannels }, (_, k) => text(b.getChannelData(k))) })), () => hear('read', n, null)); },
    radio(n) { const e = new Audio(); nodes_.set(n, e); for (const k of ['playing', 'error', 'ended', 'pause', 'waiting', 'timeupdate']) e.addEventListener(k, () => hear('radio', n, k, e.currentTime)); },
    module(n, text) { const u = URL.createObjectURL(new Blob([text], { type: 'text/javascript' })); A.audioWorklet.addModule(u).then(() => hear('done', n, ''), (e) => hear('done', n, e.name)); },
    mic(n, how) {
      Promise.resolve().then(() => navigator.mediaDevices.getUserMedia(how)).then((s) => {
        const [t] = s.getTracks();
        nodes_.set(n, s), (t.onended = () => (nodes_.delete(n), hear('gone', n))), hear('done', n, '', { n, label: t.label, deviceId: t.getSettings().deviceId });
      }).catch((e) => hear('done', n, e.name));
    },
    mics(n) { navigator.mediaDevices.enumerateDevices().then((all) => hear('done', n, '', all.map(({ deviceId, kind, label }) => ({ deviceId, kind, label })))); },
    track(n, on) { for (const t of get(n)?.getTracks() ?? []) on === null ? (t.stop(), nodes_.delete(n)) : (t.enabled = on); }, port(n, d) { get(n)?.port.postMessage(d); },
    play(n) { const e = get(n); Promise.resolve(e?.comes).then(() => e?.play()).then(() => hear('played', n, ''), (e) => hear('played', n, e.name)); },
  };
  DO.A = (what, ...a) => SOUND[what](...a);

  // ---- what is pressed
  const writes = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !/^(checkbox|radio|range|button)$/.test(document.activeElement.type);
  const of = (t) => { while (t && !number.has(t)) t = t.parentNode; return t ? number.get(t) : 2; };
  const PARTS = ['clientX', 'clientY', 'offsetX', 'offsetY', 'movementX', 'movementY', 'button', 'buttons', 'pointerType', 'pointerId', 'isPrimary', 'detail', 'deltaX', 'deltaY', 'deltaMode', 'ctrlKey', 'metaKey', 'shiftKey', 'altKey'];
  const tell = (e, more = {}) => {
    const r = [];
    for (let k = e.target; k && k.nodeType === 1 && r.length < 6; k = k.parentNode) r.push(box(k));
    say('e', e.type, of(e.target), { ...Object.fromEntries(PARTS.filter((k) => k in e).map((k) => [k, e[k]])), ...more }, r), post();
  };
  let held = false;
  for (const k of ['pointerdown', 'pointerup', 'pointermove', 'contextmenu', 'wheel']) addEventListener(k, (e) => { if (k === 'pointerdown') held = true; if (k === 'pointerup') held = false; if (k === 'contextmenu' && !e.target.matches?.('input, textarea')) e.preventDefault(); tell(e); }, { capture: true, passive: k !== 'contextmenu' });
  addEventListener('click', (e) => { if (e.target.closest?.('a')) e.preventDefault(); tell(e); if (!writes()) app.tell('keys to the street'); }, true);
  addEventListener('submit', (e) => { e.preventDefault(), tell(e, { by: of(e.submitter) }); }, true);
  for (const k of ['input', 'change']) addEventListener(k, (e) => { say('v', of(e.target), e.target.value, !!e.target.checked), tell(e); }, true);
  addEventListener('toggle', (e) => { say('w', of(e.target), !!e.target.open), post(); }, true);
  addEventListener('scroll', (e) => { if (e.target.nodeType === 1) say('o', of(e.target), e.target.scrollTop, e.target.scrollHeight), post(); }, true);
  for (const k of ['keydown', 'keyup']) addEventListener(k, (e) => { if (e.code === 'F8' || (e.code === 'KeyN' && e.shiftKey && !writes())) return void (k === 'keydown' && !e.repeat && app.tell('numbers')); if (!writes() && /^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault(); say('k', k, e.code, e.key, e.repeat, { ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey }, writes() ? of(e.target) : 0), post(); }, true);
  // controllers and wheels: the system tells the web view of them, whole and in the order that the game knows
  let pads = 0;
  const steer = () => { const all = navigator.getGamepads().filter(Boolean); if (all.length || pads) say('g', all.map((p) => ({ id: p.id, index: p.index, mapping: p.mapping, connected: true, timestamp: p.timestamp, axes: p.axes.map((v) => Math.round(v * 1e4) / 1e4), buttons: p.buttons.map(({ pressed, touched, value }) => ({ pressed, touched, value })) }))), post(); pads = all.length; };
  setInterval(() => pads && steer(), 16), addEventListener('gamepadconnected', steer), addEventListener('gamepaddisconnected', steer);
  /** Whether what lies there is for pressing, or the street shows through. */
  let over;
  globalThis.at = (x, y) => {
    const e = document.elementFromPoint(x, y), now = held || (!!e && e !== document.body && e !== document.documentElement && !e.matches('#ui, #view, #still, #still *'));
    if (now !== over) app.tell((over = now) ? 'taken 0,0,100000,100000' : 'taken ');
  };
  globalThis.numbers = (t) => {
    let e = document.getElementById('numbers');
    if (!t) return e?.remove();
    if (!e) (e = document.createElement('div')), (e.id = 'numbers'), (e.style.cssText = 'position:fixed;left:0;bottom:0;z-index:99999;padding:3px 8px;font:12px ui-monospace,monospace;color:#fff;background:#000a;pointer-events:none'), document.documentElement.append(e);
    e.textContent = t;
  };
  addEventListener('mousemove', (e) => at(e.clientX, e.clientY), true);
  addEventListener('error', (e) => app.tell('fault ' + e.message));
  say('here'), post();
}
