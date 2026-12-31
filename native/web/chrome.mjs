// The same game.js, measured by the same measure.js, in the Chrome of this machine: node native/web/chrome.mjs <folder of bundle.mjs>. HOUR, RAIN, SECS, FILL, SCALE and PIC as in src/play.rs, CHROME where the program is.
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
const repo = new URL('../../', import.meta.url), out = process.argv[2], { HOUR = '13', RAIN, SECS = '30', FILL = '20', SCALE = '0', PIC, W = '1920', H = '1080' } = process.env;
const CHROME = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome'].find(existsSync);
const TYPES = { html: 'text/html', js: 'text/javascript', avif: 'image/avif', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', json: 'application/json', woff2: 'font/woff2' };
const server = createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  const at = p === '/' ? join(out, 'chrome.html') : p.startsWith('/_o/') ? join(out, basename(p)) : /worker\.js$/.test(p) ? join(out, basename(p)) : p.startsWith('/_a/') ? new URL('.' + p.slice(3), repo) : new URL('./public' + p, repo);
  let d; try { d = readFileSync(at); } catch { return r.writeHead(404).end(); }
  r.writeHead(200, { 'content-type': TYPES[String(at).split('.').at(-1)] ?? 'application/octet-stream' }).end(d);
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const own = mkdtempSync(join(tmpdir(), 'trial-')), from = Date.now();
const chrome = spawn(CHROME, [`--user-data-dir=${own}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--mute-audio', '--force-device-scale-factor=1', `--window-size=${W},${+H + 120}`, '--disable-gpu-vsync', '--disable-frame-rate-limit', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
let port; for (let k = 0; k < 300 && !port; k++) { await wait(100); try { port = readFileSync(join(own, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not up yet */ } }
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'), ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map();
let ids = 0, done; const over = new Promise((ok) => (done = ok));
await new Promise((ok) => (ws.onopen = ok));
const ask = (method, params = {}) => new Promise((ok) => (waiting.set(++ids, ok), ws.send(JSON.stringify({ id: ids, method, params }))));
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) return waiting.get(m.id)?.(m.result ?? m.error);
  if (m.method === 'Runtime.exceptionThrown') console.log('[page]', m.params.exceptionDetails.exception?.description?.slice(0, 400));
  if (m.method !== 'Runtime.consoleAPICalled') return;
  const t = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
  if (t.startsWith('TRIAL ')) { console.log(t.slice(6)); if (t.includes('"measured"')) done(); } else console.log(`[${m.params.type}]`, t.slice(0, 300));
};
await ask('Runtime.enable'), await ask('Page.enable');
await ask('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 1, mobile: false });
const go = Date.now();
await ask('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?alone&q=high` });
await ask('Runtime.evaluate', { expression: `(async()=>{while(!globalThis.measure)await new Promise(r=>setTimeout(r,20));measure({hour:${HOUR},rain:${!!RAIN},secs:${SECS},fill:${FILL},scale:${SCALE},tell:(m)=>console.log('TRIAL '+m)})})()` });
await Promise.race([over, wait((+process.env.LIVES || 240) * 1000).then(() => console.log('too long'))]);
console.log('chrome was up after', go - from, 'ms');
if (PIC) writeFileSync(PIC, Buffer.from((await ask('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
if (process.platform !== 'win32') { let sum = 0; for (const l of execSync(`pgrep -f ${own}`, { encoding: 'utf8' }).trim().split('\n')) try { sum += process.platform === 'linux' ? /Pss: +(\d+)/.exec(readFileSync(`/proc/${l}/smaps_rollup`, 'utf8'))[1] / 1024 : +(/phys_footprint: ([\d.]+) MB/.exec(execSync(`footprint ${l} 2>/dev/null`, { encoding: 'utf8' }))?.[1] ?? 0); } catch { /* gone */ } console.log('memory', Math.round(sum), 'MB'); }
else console.log('memory', execSync(`powershell -c "(Get-CimInstance Win32_Process | ? { $_.CommandLine -like '*${basename(own)}*' } | % { (Get-Process -Id $_.ProcessId).PrivateMemorySize64 } | Measure-Object -Sum).Sum / 1MB"`, { encoding: 'utf8' }).trim(), 'MB');
chrome.kill();
await wait(1500);
server.close(), rmSync(own, { recursive: true, force: true, maxRetries: 5 });
process.exit(0);
