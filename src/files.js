import { CITY } from '#here';
import { group } from './version.js';

/** The address of a file in public/: the map, the pictures, the voices. When the game is built each of them gets a version (next.config.ts), so that
    browsers can keep them for good. NEXT_PUBLIC_FILES can point to a copy of the three folders somewhere else. */
const versions = JSON.parse(process.env.FILE_VERSIONS || '{}'), OWN = ['map', 'levels', 'south', 'pieces']; // folders that each city has for itself
export const file = (path) => {
  if (path instanceof URL) return path.href; // it lies beside the code that wants it, and has its version already
  const folder = path.split('/')[0], city = OWN.includes(folder) ? CITY.files : '', v = versions[city + group(path)];
  return `${process.env.NEXT_PUBLIC_FILES || ''}/${city}${path}${v ? '?v=' + v : ''}`;
};

/** There are two ways to the server: whatever is asked for without cookies gets a connection of its own. A connection can go silent without breaking, and a browser goes on
    asking over it for half a minute and more, so that a second try gets no further than the first. Then we take the other way, with all that comes after.
    With HTTP/3 both can be silent for minutes while the line itself is well (26 Dec 2026: no street for 2:40, and the wireless as clear as ever). So at www there is a third way:
    the name without it. It has the same files, and never offers HTTP/3 (deploy/caddy/Caddyfile). */
const HERE = globalThis.location?.origin || '', BARE = HERE.replace('//www.', '//'), SHARED = /^\/(_next\/static|map|levels|south|pieces|photo|voices|cars|thessaloniki)\//; // the same list as there
const WAYS = [{}, { credentials: 'omit' }, ...(BARE === HERE ? [] : [{ credentials: 'omit', from: BARE }])], heard = WAYS.map(() => 0); // and when a byte last came over each, of anything
let way = 0, turns = 0;
/** Where a file is on one of the ways. */
const over = ({ from }, url) => { const path = url.startsWith(HERE) ? url.slice(HERE.length) : url; return from && SHARED.test(path) ? from + path : url; };
/** All of what is at an address. After so many ms without a byte we give up: fetch would wait for ever.
    On a slow line the files wait for one another, sixty of them at the start of the game, and one that has not had its turn is not silent: as long as something
    comes the same way, whatever it belongs to, we wait. Not for ever: a file can also be stuck alone. */
export async function whole(url, how = {}, silence = 8e3) {
  const stop = new AbortController(), parts = [], by = way;
  let t, own = performance.now();
  const wait = (ms) => {
    const due = performance.now() + ms;
    t = setTimeout(() => {
      const now = performance.now(), last = Math.max(own, heard[by]);
      if (now - due > 1000) return wait(silence); // the page was asleep or busy, and what has come meanwhile has not been looked at
      const left = Math.min(last + silence, own + 8 * silence) - now;
      if (left > 0) return wait(left);
      if (way === by && now - last >= silence) (way = (by + 1) % WAYS.length), turns++;
      stop.abort();
    }, ms);
  };
  try {
    wait(silence);
    const { credentials } = WAYS[by], r = await fetch(over(WAYS[by], url), { ...(credentials && { credentials }), ...how, signal: stop.signal });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    for (const from = r.body.getReader(); ; ) {
      const { done, value } = await from.read();
      if (done) return new Blob(parts, { type: r.headers.get('content-type') || '' });
      parts.push(value), (own = heard[by] = performance.now());
    }
  } catch (e) {
    throw stop.signal.aborted ? new Error(`silent for ${silence / 1000} s`) : e;
  } finally {
    clearTimeout(t);
  }
}

/** How it goes: when a byte last came, how much of what was asked for ahead is here, 0 to 1, how many times a connection went silent, and which way we go now. A worker is told
    the way that the page has found. */
export const arriving = { get at() { return Math.max(...heard); }, get share() { return sent ? come / sent : 1; }, get turns() { return turns; }, get way() { return way; }, set way(w) { way = w; } };

const ahead = new Map(), line = [], MOST = 10; // at a time, so that on a slow line the first ones do come first
let busy = 0, sent = 0, come = 0;
/** Asks for files before anybody needs them, the first ones first. load() then finds them on their way, or here. now: before all that is still waiting. */
export function early(paths, now) {
  for (const path of now ? [...paths].reverse() : paths) if (!ahead.has(path)) {
    const got = new Promise((ok, no) => line[now ? 'unshift' : 'push'](() => whole(file(path)).then(ok, no).finally(() => (busy--, come++, more()))));
    sent++;
    got.catch(() => {}); // load() hears of it, and tries again
    ahead.set(path, got);
  }
  more();
}
function more() {
  while (busy < MOST && line.length) busy++, line.shift()();
}

const AS = { blob: (b) => b, arrayBuffer: (b) => b.arrayBuffer(), json: async (b) => JSON.parse(await b.text()) };
/** One of those files, read. A connection that breaks for a moment is no reason to wait for ever: three tries, further apart each time. What the server
    does not have it will not have in three seconds either: whoever asked finds a 404 in `status` of the error. as: arrayBuffer, json or blob.
    open: makes something of it. If it cannot, the file is broken, and the browser may have kept it like that: after the first try we go past what it has kept. */
export async function load(path, as = 'arrayBuffer', open = (v) => v, how = {}) {
  const coming = ahead.get(path);
  ahead.delete(path);
  for (let k = 0; ; k++) {
    try {
      return await open(await AS[as](await (!k && coming ? coming : whole(file(path), k ? { ...how, cache: 'reload' } : how))));
    } catch (e) {
      if (k === 2 || e.status === 404) throw Object.assign(new Error(`${path.pathname ?? path}: ${e.message}`), { status: e.status });
      await new Promise((ok) => setTimeout(ok, 700 * 3 ** k));
    }
  }
}
/** For what somebody can drive without, but should not have to all evening: once more and once more, later each time, unless there is no such file. missed: hears why it did not come. */
export async function sure(work, missed, wait = 5e3) {
  for (; ; wait = Math.min(2 * wait, 120e3)) {
    try {
      return await work();
    } catch (e) {
      missed(e.message);
      if (e.status === 404) return;
      await new Promise((ok) => setTimeout(ok, wait));
    }
  }
}
