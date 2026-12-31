// Every page of the game in the app and in Chrome, side by side: node native/tools/same/same.mjs <Tarifas.app, Tarifas.exe, or tarifas on Linux> <bundle folder> <folder for pictures and list> [only,these] , from the top of the repository, with the web's server (SERVER, plain http) running. SIZE=640x420: a window of that size.
import { spawn } from 'node:child_process'; import { createServer } from 'node:http'; import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { homedir, tmpdir } from 'node:os'; import { basename, join, resolve } from 'node:path';
const [app, bundle, to, only] = process.argv.slice(2), out = resolve(to), here = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), { SERVER, SIZE = '' } = process.env;
mkdirSync(out, { recursive: true });
const pages = here('pages.js') + (only ? `\nPAGES = PAGES.filter(([n]) => ${JSON.stringify(only.split(','))}.includes(n) || n === 'menu' || n === 'street');\n` : '');

// ---- the app
const WINDOWS = process.platform === 'win32', LINUX = process.platform === 'linux';
const kept = WINDOWS ? join(process.env.LOCALAPPDATA, 'cab.tarifas.desktop') : LINUX ? join(homedir(), '.local/share/cab.tarifas.desktop') : join(homedir(), 'Library/Application Support/cab.tarifas.desktop'), own = join(kept, 'web.json'), log = WINDOWS ? join(kept, 'log.txt') : LINUX ? join(homedir(), '.local/state/cab.tarifas.desktop/log.txt') : join(homedir(), 'Library/Logs/cab.tarifas.desktop/log.txt');
rmSync(own, { force: true }), rmSync(log, { force: true });
writeFileSync(join(out, 'try.js'), `globalThis.SHOTS = ${JSON.stringify(out.replaceAll('\\', '/'))};\nhost.wish('page ' + ${JSON.stringify(here('boxes.js').replace(/^\/\/.*$/gm, ''))});\n${pages}\n${here('app.js')}`);
// by `open`, or the system lets nobody take a picture of the screen for it
const vars = Object.entries({ SERVER, SIZE, TRY: join(out, 'try.js') }).filter(([, v]) => v);
const a = WINDOWS || LINUX ? spawn(resolve(app), { stdio: 'ignore', env: { ...process.env, ...Object.fromEntries(vars), LOG: '1' } }) : spawn('open', ['-n', '-W', ...vars.flatMap(([k, v]) => ['--env', `${k}=${v}`]), resolve(app)], { stdio: 'ignore' });
const over = new Promise((ok) => a.on('exit', ok));
await Promise.race([over, wait(300_000)]), a.kill();
const seen = new Map();
for (const l of readFileSync(log, 'utf8').split('\n')) { const m = /\[page\] same (\S+) (\{.*)/.exec(l); if (m) seen.set(m[1], JSON.parse(m[2])); }
const { wide, high, dense } = seen.values().next().value ?? {};
if (!wide) throw new Error('the app said nothing: see ' + log);

// ---- the web
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', avif: 'image/avif', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', json: 'application/json', woff2: 'font/woff2' };
let cookie = '';
const web = createServer(async (q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (/^\/(talk|live|updates|pay|log|note|nea|top|moves|career|play|r)\b/.test(p)) {
    const body = []; for await (const d of q) body.push(d);
    const w = await fetch(SERVER + q.url, { method: q.method, headers: { cookie, 'content-type': q.headers['content-type'] ?? 'text/plain' }, ...(body.length && { body: Buffer.concat(body) }) });
    cookie ||= w.headers.get('set-cookie')?.split(';')[0] ?? '';
    return r.writeHead(w.status, { 'content-type': w.headers.get('content-type') ?? 'application/json', ...(cookie && { 'set-cookie': cookie + '; Path=/' }) }).end(Buffer.from(await w.arrayBuffer()));
  }
  const at = p === '/' ? join(bundle, 'page.html') : p.startsWith('/_o/') || /worker\.js$/.test(p) ? join(bundle, basename(p)) : p.startsWith('/_a/') ? '.' + p.slice(3) : 'public' + p;
  let d; try { d = readFileSync(at); } catch { return r.writeHead(404).end(); }
  if (p === '/') d = `<!doctype html>${/<html[^>]*>/.exec(await (await fetch(SERVER + '/', { headers: { accept: 'text/html' } })).text())?.[0] ?? '<html lang="el">'}<meta charset="utf-8"><link rel="stylesheet" href="/_a/src/ui/style.css"><body><canvas id="view"></canvas><div id="ui"></div><script src="/_o/game.js"></script></body></html>`;
  r.writeHead(200, { 'content-type': TYPES[at.split('.').at(-1)] ?? 'application/octet-stream' }).end(d);
}).listen(5989);
const place = mkdtempSync(join(tmpdir(), 'same-'));
const chrome = spawn(WINDOWS ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : LINUX ? 'google-chrome' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [`--user-data-dir=${place}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', 'about:blank'], { stdio: 'ignore' });
const end = async (code) => { chrome.kill(); await wait(1200); rmSync(place, { recursive: true, force: true, maxRetries: 5 }); process.exit(code); };
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => end(1));
let port; for (let k = 0; k < 300 && !port; k++) { await wait(100); try { port = readFileSync(join(place, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not yet */ } }
const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'), ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(); let n = 0;
await new Promise((ok) => (ws.onopen = ok));
const ask = (method, params = {}) => new Promise((ok) => (waiting.set(++n, ok), ws.send(JSON.stringify({ id: n, method, params }))));
ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) waiting.get(m.id)?.(m.result ?? m.error); };
const run = async (expression) => { const r = await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); return r.exceptionDetails ? { fault: r.exceptionDetails.exception?.description?.split('\n')[0] ?? 'fault' } : r.result?.value; };
await ask('Page.enable'), await ask('Emulation.setDeviceMetricsOverride', { width: wide, height: high, deviceScaleFactor: dense, mobile: false }), await ask('Page.navigate', { url: 'http://localhost:5989/' }), await wait(3000);
for (let k = 0; k < 300 && !(await run('!!globalThis.dbg')); k++) await wait(200);
await run(here('boxes.js')), await run(pages + '; 0');
const names = await run('PAGES.map(([n, , ms]) => [n, ms])'), there = new Map();
for (const [k, [name, ms]] of names.entries()) {
  const r = await run(`(async () => { await PAGES[${k}][1](); return ''; })()`);
  await wait(ms), there.set(name, { fault: r?.fault ?? '', ...(await run('boxes()')) });
  writeFileSync(`${out}/web-${name}.png`, Buffer.from((await ask('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
}

// ---- side by side
// the same thing, as the two write it: quotes, the seventh digit, left for start
const plain = (s) => String(s).replace(/"/g, '').replace(/\d+\.\d+/g, (n) => String(Math.round(n * 10) / 10)).replace(/^start$/, 'left').replace(/^clip$/, 'visible').replace(/localhost:\d+|tarifas:\/\/[^/"]*/g, 'here').replace(/url\([^)]*\/([^/")]+)"?\)/g, 'url($1)'), num = (s) => s.replace(/\d+([.,:]\d+)*/g, '0'), lines = [];
let many = 0;
for (const [name] of names) {
  const A = seen.get(name), W = there.get(name), say = [];
  if (!A || A.fault || W.fault) say.push(`  not reached: app ${A ? A.fault || 'yes' : 'no'}, web ${W.fault || 'yes'}`);
  if (A && W.all) {
    const of = (l) => new Map(l.map((e) => [e.key, e])), a = of(A.all), w = of(W.all), top = (all, o) => all.filter((e) => !o.has(e.key) && !all.some((p) => p !== e && !o.has(p.key) && e.key.startsWith(p.key + '/')));
    for (const e of top(W.all, a)) say.push(`  only on the web: ${e.key} «${e.says.slice(0, 50)}» ${e.box}`);
    for (const e of top(A.all, w)) say.push(`  only in the app: ${e.key} «${e.says.slice(0, 50)}» ${e.box}`);
    for (const [key, e] of w) {
      const o = a.get(key), d = [];
      if (!o) continue;
      // against what it lies in, or one line too high would count for all that comes below it
      const up = key.slice(0, key.lastIndexOf('/')), [p, q] = [w.get(up)?.box ?? e.box, a.get(up)?.box ?? o.box], off = e.box.map((v, i) => Math.abs(v - o.box[i] - (i < 2 && up ? p[i] - q[i] : 0)));
      if (off.some((v) => v > 1.5)) d.push(`box ${o.box} for ${e.box}`);
      if (num(e.says) !== num(o.says)) d.push(`says «${o.says.slice(0, 60)}» for «${e.says.slice(0, 60)}»`);
      for (const part of ['looks', 'before', 'after']) for (const k in e[part]) {
        if (part !== 'looks' && e[part].content === 'none' && o[part].content === 'none') continue;
        if (k === 'cursor' && o[part][k] === 'auto') continue; // the one says what stands in the rules, the other what the hand will be
        const [x, y] = [plain(o[part][k] ?? ''), plain(e[part][k] ?? '')];
        if (x !== y) d.push(`${part === 'looks' ? '' : part + ' '}${k} ${x.slice(0, 90)} for ${y.slice(0, 90)}`);
      }
      if (d.length) say.push(`  ${key}\n      ${d.join('\n      ')}`);
    }
    const f = A.fonts.filter((x) => !W.fonts.includes(x)).concat(W.fonts.filter((x) => !A.fonts.includes(x)).map((x) => 'web: ' + x));
    if (f.length) say.push(`  fonts: ${f.join(', ')}`);
  }
  many += say.length, lines.push(`${name}: ${say.length || 'the same'}`, ...say);
}
writeFileSync(join(out, 'list.txt'), lines.join('\n') + '\n'), writeFileSync(join(out, 'all.json'), JSON.stringify({ app: [...seen], web: [...there] }));
console.log(lines.filter((l) => !l.startsWith('  ')).join('\n')), console.log(`${many} differences at ${wide}x${high}: ${join(out, 'list.txt')}`);
await end(0);
