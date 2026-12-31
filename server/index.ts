// The city server: one WebSocket for each player at /city. Next to it, not in it, runs the web: `npm run city`, port 5181.
// There is one for each city, and it knows only its own: CITY_ID=thessaloniki npm run city, port 5191, and its pages call /city/thessaloniki. What they share is in the database.
import { CITY } from '#here';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { warn } from '../lib/alarm';
import { came, newcomers, played, seen, shut } from '../lib/bans';
import { passed } from '../lib/straight';
import { PLAYER, count as use, reopened, seal, signed } from '../lib/guard';
import { lent, look as machine, meter, pulse, stroll, ticks, whole } from '../lib/box';
import { opened } from '../lib/changes';
import { type Brief, DESK, FRESH, type OnAir, RUNS, WEB, stamp } from '../lib/city';
import { note as credits } from '../lib/credits';
import { key, secret } from '../lib/keys';
import { circle } from '../lib/mates';
import { Moderator, prune } from '../lib/moderate';
import { park, secs, times } from '../lib/rams';
import { lastBreak, spots, wasHeard, wasOpened, wentOut } from '../lib/radio';
import { newest, tooOld } from '../lib/releases';
import { settled } from '../lib/settings';
import { credit } from '../lib/spent';
import { services } from '../lib/talk/services';
import { drove, isFor, recent } from '../lib/updates';
import { veterans } from '../lib/veterans';
import { why } from '../lib/why';
import { Adverts } from './adverts';
import { Cabs, older } from './cabs';
import { Doorstep } from './doorstep';
import { EVERY as LOOKS, Jams, type SavedJams } from './jams';
import { type Bought, type Cab, City, type Saved, type ToPlayer, telling } from './city';
import { lately, out, spent, tells, timed } from './parts';
import { books, fares, minute, remember, returned, shifts } from './past';
import { beats, Quarters, quarters, steps, threads } from './quarters';
import { says } from './top';
import { Streets, streets } from './traffic';
import type { Channel } from './turns';
import { FIRST, SIGNS, doorOf, mapOf } from '../src/cities/signs.js';
import { isFine } from '../src/game/adpcm.js';
import { BASE, KNOWN, SOUND } from '../src/game/wire.js';

const DOOR = doorOf(CITY.id), PORT = +(process.env.CITY_PORT || DOOR.port), HOST = process.env.CITY_HOST || 'localhost';
const CROWD = 3000, EACH = 6; // connections, and those of one player
const EARS = 500; // of those connections, for people on the menu who only listen to the radio: the others are for players
const SHY = 10_000; // milliseconds: who has not said what they want by then may go
const RATE = 45, BURST = 90; // messages a second from one page: ten places, ten pieces of sound, as many finer ones, and whatever is pressed
const SLOW = 128 * 1024; // bytes nobody has fetched yet: this one gets no more places until they have
const PIECE = 500, FINER = 900; // bytes: a tenth of a second of the radio is 404, and 804 in the copy that only we get
const SILENCE = 20_000;
const TOP = 10_000; // milliseconds: how often the leaderboard is made up
const VOICE = Buffer.from([SOUND]);
process.env.DB_POOL ||= '3'; // connections to the database, and one more that listens (at the end of this file). The web has 5 in each copy (lib/db.ts). While all cities start anew both servers of each are connected: with 4 here and six cities that took 86 of the 97 that there are, on 30 December 2026, and a seventh would have made it 96


if (!secret()) throw new Error('SESSION_SECRET is not set: the city could not tell who anybody is');
const nap = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
type Line = { ws: WebSocket; player: string; from: string; joined: boolean; tokens: number; heard: boolean; near?: boolean; k?: number; high?: boolean; still?: boolean; channel?: Channel }; // near: the page knows that a list of cabs may be only those nearby. k: and their short form (server/cabs.ts), and says at which beat this one hears of all of them. high: and any number that a cab can have (KNOWN in src/game/wire.js). still: see `watch` below. channel: of the radio, for one of the `ears` who has chosen another than the first
let open = false, closing = false; // open: this is the city. There is never more than one: a new one waits until it has taken over from the one before
let calls = 0; // since we began: whoever calls first hears first of all the cabs, and so on
const lines = new Map<WebSocket, Line>(), here = new Map<string, Line>(); // every connection, and the one each player is in the city with
const ears = new Set<Line>(); // who only listens to the radio: no place in the queue, no licence, and nobody in the city knows of them
let apps: Awaited<ReturnType<typeof newest>> = {}; // the lowest version of each of our own apps that gets in, among other things
let doors = new Map<string, number>(); // the addresses from which nobody new gets in, and until when
const doorstep = new Doorstep(() => city.settings.perAddress ?? 0); // how many are here from one address
let desk: Line | null = null; // the one of them on which an admin speaks, or was the last to
/** Which channel somebody on the menu or in /admin hears: the first as long as there is no other. Who only watches another sees nothing then, because they watch the first as well. */
const chosen = (l: Line, n: unknown): Channel => ((n === 2 && (city.two || l.still)) || (n === 3 && (city.third || l.still)) ? (n as number) : 1), tuned = (l: Line) => chosen(l, l.channel);
/** They have just come, or gone over to the other one: how things are there, and who speaks. That it is nobody only matters to whoever may have heard somebody on the one they left. */
const onto = (l: Line, over = true) => [city.set(undefined, tuned(l)), city.speaks(tuned(l)) ?? (over && ({ t: 'air', licence: null } satisfies ToPlayer))].forEach((m) => m && post(l, JSON.stringify(m)));
const post = (l: Line | undefined, text: string) => void (l?.ws.readyState === 1 && l.ws.send(text));

/** Which streets these are, if the build has written it down. */
const MAP = (() => { try { return JSON.parse(readFileSync(new URL('../public/maps.json', import.meta.url), 'utf8'))[mapOf(CITY.id)]?.streets as string | undefined; } catch {} })();

/** What tickets are signed for: they are good in this city only. That of the first is as it was before there were others. */
const HERE = CITY.id === FIRST ? 'city ' : `city ${CITY.id} `;
let rammed = new Map<string, number>(); // how often somebody was put out in the last days for driving into others (lib/rams.ts)
let look: (() => Promise<void>) | null = null; // into the settings, now
const city = new City({
  now: Date.now,
  send: (id, m) => post(here.get(id), JSON.stringify(m)),
  sound: (ids, bytes) => {
    const what = Buffer.concat([VOICE, bytes]);
    for (const id of ids) {
      const ws = here.get(id)?.ws;
      if (ws?.readyState === 1 && ws.bufferedAmount < SLOW) ws.send(what);
    }
  },
  outside: (m, channel) => {
    const what = m instanceof Uint8Array ? Buffer.concat([VOICE, m]) : JSON.stringify(m), self = m instanceof Uint8Array && city.speaks(channel || 1)?.licence === BASE ? desk : null; // nobody hears themselves
    for (const l of ears) if (l.ws.readyState === 1 && l.ws.bufferedAmount < SLOW && l !== self && (!channel || channel === tuned(l))) l.ws.send(what);
  },
  ears: (channel): number => new Set([...ears].flatMap((l) => (l.still || city.people.has(l.player) || tuned(l) !== channel ? [] : [l.player]))).size, // people, not pages
  close: (id) => {
    const l = here.get(id);
    here.delete(id);
    adverts.dial(id, false);
    l?.ws.close(1000);
  },
  seal: (what, id) => seal(what, HERE + id + ' '),
  open: (ticket, id) => signed(ticket, HERE + id + ' '),
  spoke: (what) => void moderator.heard(what).then(() => { // it is written down by now, or there was nothing in it
    for (const l of ears) if (l.still && (!what.channel || what.channel === tuned(l))) post(l, JSON.stringify({ t: 'said', licence: what.licence, now: Date.now() } satisfies ToPlayer));
  }),
  waited: (place, eta, minutes) => void (key('DATABASE_URL') && remember(place, eta, minutes).catch((e) => console.warn('[city] waited:', why(e)))),
  closed: (x, z) => traffic.closed(x, z),
  street: (x, z) => traffic.street(x, z),
  blame: (a, b) => traffic.blame(a, b),
  tally: (what) => void (key('DATABASE_URL') && use({ [`rams:${what}`]: 1 }).catch(() => {})),
  warned: (id) => secs((rammed.get(id) || 0) + 1),
  rammed: (what) => {
    if (!key('DATABASE_URL')) { // at home
      const n = (rammed.get(what.id) || 0) + +!what.mild;
      rammed.set(what.id, n);
      return what.mild ? undefined : void setTimeout(() => city.change({ ...city.settings, parked: { ...city.settings.parked, [what.id]: Date.now() + secs(n) * 1000 } }));
    }
    void park(what, CITY.id).then((n) => (n && rammed.set(what.id, n), look?.())).catch((e) => console.warn('[city] rams:', why(e)));
  },
  there: (x, z) => traffic.there(x, z),
  standing: (x, z) => traffic.standing(x, z),
  lost: (m) => { for (const l of ears) post(l, JSON.stringify({ ...city.set(undefined, tuned(l)), ...m } satisfies ToPlayer)); },
});

const moderator = new Moderator({
  city: CITY.id,
  ears: services(key, (what, n) => void use({ ['used:' + what]: n }).catch(() => {}), CITY.air, undefined, credit),
  alarm: (what, at) => void warn(what, CITY.id, at),
  told: (id, strike) => 'swap' in strike ? post(here.get(id), JSON.stringify({ ...city.set(id), swap: strike.next } satisfies ToPlayer)) : (city.struck(id, strike.secs, 'kind' in strike ? (strike.press ? 'press' : strike.kind) : 'extreme' in strike ? 'extreme' : undefined), post(here.get(id), JSON.stringify({ t: 'quiet', ...strike } satisfies ToPlayer))),
  thank: (id) => post(here.get(id), JSON.stringify({ ...city.set(id), thanks: true } satisfies ToPlayer)),
  report: (said, text) => city.told(said, text),
  held: (id, nothing, secs) => city.held(id, nothing, secs),
  two: () => !!city.two,
  roomy: (id, again) => city.roomy(id, again),
  free: (ids) => city.free(ids),
  company: (ids) => city.company(ids),
});
const aside = (id: string, m: object) => post(here.get(id), JSON.stringify(m)), many = quarters();
const quick = !!process.env.CITY_QUICK || (!!key('DATABASE_URL') && (await settled().then((s) => s.quick.includes(CITY.id), () => false))); // without an answer the older code: a city has to start all the same
let traffic: Streets | Quarters; // who drives the other cars: we do, or several threads on a machine that has the processors for it
if (many > 1) {
  const starting = threads(many, quick), nav = streets(), { crews, sheets } = await starting; // all of them read the map at the same time
  traffic = new Quarters(nav, crews, sheets, aside);
} else (traffic = new Streets(streets(), aside)).flow.quick = quick;
const jams = new Jams(traffic.nav); // where the cars stand still
const adverts = new Adverts({
  now: Date.now,
  tell: (id, m) => post(here.get(id), JSON.stringify(m)),
  aired: (a) => void wentOut(a, CITY.id).catch((e) => console.warn('[city] advert:', why(e))),
  heard: (at, id) => void wasHeard(at, id).catch((e) => console.warn('[city] advert:', why(e))),
  opened: (at, id) => void wasOpened(at, id).catch((e) => console.warn('[city] advert:', why(e))),
});
/** What /admin has set up. Without a database there are none: at home the only one is open in the web. */
const plan = async (every = adverts.every) => void (key('DATABASE_URL') && adverts.plan(...(await Promise.all([spots(CITY.id), lastBreak(CITY.id)])), every));

// ---- from one city to the next. deploy/up.sh starts the new one next to the old one, sends the pages there from now on (Caddy), and tells it to begin.
type Handed = { v: number; city: Saved; traffic: Awaited<ReturnType<typeof traffic.save>>; jams?: SavedJams };
const HAND = 1; // one more when what is handed over no longer fits: then people come back with their tickets, as after a restart
const KEPT = 10_000; // milliseconds that it can be asked for once more, by a new city that has stumbled. After that the tickets know better
const BACK = 2000; // and that the cars wait at most for those who are on their way here: to work out where they drive would hold up the calls of everybody
const ALONE = 10_000; // and that pages wait for a city that does not manage to take over: then it opens all the same
let before = process.env.CITY_FROM, handed = ''; // before: the city that was online when this one was started, http://city-blue:5181
const gone = new AbortController(); // whoever has stopped it says so: from here one that has just been stopped looks like one that takes its time
async function all() {
  const cars = await traffic.save();
  return JSON.stringify({ v: HAND, city: city.save(), traffic: cars, jams: jams.save() } satisfies Handed);
}
let handing: Promise<string> | null = null;
const handOver = () => (handing ??= open ? leave() : null) ?? handed;
/** The old one: from this moment on it does nothing any more, and everybody is told to call again. Those who drive first, or a long queue would be in their way. */
async function leave() {
  open = false, closing = true;
  handed = await all().catch((e) => (console.warn('[city] nothing to hand over:', why(e)), '')); // then they come back with their tickets, as after a restart
  for (const l of lines.values()) setTimeout(() => l.ws.close(1012), ears.has(l) || city.people.get(l.player)?.state === 'wait' ? 300 + Math.random() * 700 : 0);
  setTimeout(() => (handed = '', handing = null), KEPT);
  return handed;
}
/** The new one asks the old one. Null if there is none, or it has nothing. Throws if it is there and does not know how. */
async function ask(what: 'look' | 'hand'): Promise<Handed | null> {
  for (let k = 0; before && k < 3; k++, await nap(100)) {
    const r = await fetch(`${before}/city/${what}`, { method: 'POST', headers: { authorization: stamp() }, signal: AbortSignal.any([gone.signal, AbortSignal.timeout(5000)]) }).catch((e) => {
      if (e.name === 'TimeoutError') throw new Error('the city before does not answer');
    });
    if (r?.status === 204) return null;
    if (r && !r.ok) throw new Error(`the city before cannot hand over: ${r.status}`);
    if (r) return (await r.json()) as Handed;
  }
  return null;
}
/** Does it, or says what was wrong with it. */
const fine = async (what: () => unknown) => { try { return await what(), true; } catch (e) { return console.warn('[city] does not fit:', why(e)), false; } };
/** Takes over. Where there is nothing to take it opens as after a restart. */
async function takeOver() {
  // first with a copy, while the old one goes on: then the streets are known and everything has run once when it counts, and what does not fit is known as well
  const copy = await ask('look'), trial = new City({ now: Date.now, send() {}, close() {}, seal: () => '', open: () => null }, city.settings);
  const people = copy?.v === HAND && (await fine(() => trial.load(copy.city)));
  let cars = people && (await fine(() => traffic.load(copy.traffic)));
  for (let k = 0; cars && k < 30; k++, await nap(0)) cars = await fine(() => (trial.tick(), traffic.tick(copy!.traffic.last + k * 100, trial.wheels())));
  const from = performance.now(), was = copy && (await ask('hand'));
  if (!was || !people || !(await fine(() => city.load(was.city)))) city.begin();
  if (!was || !cars || !(await fine(() => traffic.load(was.traffic)))) await traffic.empty();
  else await fine(() => jams.load(was.jams));
  open = true, city.took = performance.now() - from, away = Date.now() + BACK;
  console.log(was ? `Taken over in ${Math.round(performance.now() - from)} ms: ${JSON.stringify(city.counts)}, ${traffic.state.cars} cars.` : 'Open. Nobody was here before.');
  if (key('DATABASE_URL')) void opened(CITY.id, RUNS.commit, was ? city.handover : null).catch((e) => console.warn('[city] changes:', why(e)));
}
let taking: Promise<void> | null = null;
const begin = async () => void (open || closing || (await (taking ??= takeOver().finally(() => (taking = null)))));
const alone = () => ((before = ''), gone.abort());
/** Whoever a page or the web calls is the city from now on, also if nobody has told it yet. */
async function ready() {
  for (const from = Date.now(); !open && !closing; ) {
    if (Date.now() - from > ALONE) alone();
    await begin().catch((e) => (console.warn('[city]', why(e)), nap(200)));
  }
}

function player(req: IncomingMessage) {
  const jar = Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
  return signed(jar[PLAYER], 'player');
}
/** Only our own pages. The port may differ: at home the page is on another one. */
function ours(req: IncomingMessage) {
  const from = req.headers.origin || '', host = `http://${req.headers.host}`;
  return URL.canParse(from) && URL.canParse(host) && new URL(from).hostname === new URL(host).hostname;
}

/** At our own name the page is one of the game's all the same. */
function home(req: IncomingMessage) {
  const from = req.headers.origin || '', site = process.env.SITE_URL || '';
  return URL.canParse(from) && URL.canParse(site) && new URL(from).origin === new URL(site).origin;
}

/** The web knows who has paid (lib/pay.ts), with which payment, until when their cab is a finer one, and whether it was money. A page that was opened before 26 Dec 2026 does not say the last: then we know at the next look into the books. */
function bought(paid: unknown, id: string): Bought | null {
  const [until, which, fine, at, money] = ((typeof paid === 'string' && signed(paid, `paid ${id} `)) || '').split(' ');
  return +until > Date.now() && which ? { until: +until, which, ...(+fine > Date.now() && { fine: +fine }), ...(money === '1' && { bought: true as const }), at: +at || 0 } : null;
}

/** Whether it says that they go in front of those who wait, this once: they are new, and a friend has sent them (place() in lib/pay.ts). */
const early = (first: unknown, id: string) => +((typeof first === 'string' && signed(first, `first ${id} `)) || 0) > Date.now();

/** Whether they were at the wheel a moment ago, before the city was started anew. */
function atWheel(ticket: unknown, id: string) {
  const [state, , , at] = ((typeof ticket === 'string' && signed(ticket, HERE + id + ' ')) || '').split(' ');
  return state === 'drive' && Date.now() - +at < 180_000;
}

/** Whether the web has signed this for /admin, a moment ago. */
function web(stamp: unknown, what = WEB) {
  const until = +((typeof stamp === 'string' && signed(stamp, what)) || 0), now = Date.now();
  return until > now && until <= now + FRESH + 1000;
}
const server = createServer(async (req, res) => {
  const say = (code: number, what: object = {}) => res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(what));
  if (req.url === '/city') return say(200, { ...city.counts, open });
  if (req.url === '/city/open') return say(open && !closing ? 200 : 503); // for a door on another machine (deploy/caddy/Caddyfile, `far`), which sends people to whichever of several is the city. Asking changes nothing: one that waits goes on waiting
  if (req.url?.startsWith('/city/begin') && req.socket.remoteAddress?.endsWith('127.0.0.1')) { // only from in here: deploy/up.sh
    if (req.url === '/city/begin/alone') alone(), await taking?.catch(() => {}); // a try that was on its way may still fail because of the one that has been stopped
    return begin().then(() => say(200), (e) => (console.warn('[city]', why(e)), say(503)));
  }
  if (!web(req.headers.authorization)) return say(404);
  if (req.url === '/city/look' || req.url === '/city/hand') {
    const what = await (req.url === '/city/hand' ? handOver() : handed || (open && all()));
    return what ? void res.writeHead(200, { 'content-type': 'application/json' }).end(what) : void res.writeHead(204).end();
  }
  await ready();
  if (req.url === '/city/drivers') return say(200, { ...city.counts, address: doorstep.most(city.guests, [...lines.values()].map((l) => l.from)), drivers: city.drivers, ranks: city.ranks, second: city.two, fill: city.fill, handover: city.handover, traffic: { ...traffic.state, jams: jams.lasting } });
  if (req.url === '/city/brief') return say(200, brief());
  if (req.url === '/city/traffic') return say(200, jams.state(Date.now()));
  if (req.url === '/city/streets') return say(200, Object.fromEntries(city.drivers.flatMap((d) => (d.at ? [[d.licence, traffic.street(...d.at)]] : []))));
  if (req.url === '/city/radio') return say(200, { radios: adverts.dials.size, air: adverts.air, next: adverts.next } satisfies OnAir);
  if (!['/city/out', '/city/till', '/city/ad', '/city/whom', '/city/holds'].includes(req.url || '') || req.method !== 'POST') return say(404);
  try {
    let text = '';
    for await (const some of req) if ((text += some).length > 1000) return say(413), void req.destroy();
    const { id: who, licence, ago } = JSON.parse(text), id = String(who);
    if (req.url === '/city/whom') return say(200, { is: city.whom(id, +licence, Math.max(0, +ago || 0)) });
    if (req.url === '/city/holds') return say(200, { has: city.holds(id) });
    if (req.url === '/city/till') return say(200, { room: city.reserve(id) });
    if (req.url === '/city/ad') return await plan(), say(200, { out: adverts.play(id) }); // it may have been uploaded a second ago
    say(200, { out: city.out(id, 'admin') });
  } catch {
    say(400);
  }
});
let own = 0; // of the open lines, those that did not come by the front
/** Several may ask at the same time, and looking through all who are here is only worth it once. */
let told: { at: number; what: Brief } | null = null;
function brief() {
  if (told && Date.now() - told.at < 2000) return told.what;
  const next = city.next, { cars, thin } = traffic.state;
  return (told = { at: Date.now(), what: { ...city.counts, paid: next.paid, cars, thin, next, lines: { all: lines.size, own }, blocks: jams.blocks.size, runs: RUNS } }).what;
}
const sockets = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
server.on('upgrade', async (req, socket, head) => {
  socket.on('error', () => socket.destroy());
  const refuse = (why: string) => socket.end(`HTTP/1.1 ${why}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  // by the front with the cookie of the game, or at our own name with a pass from the web in its place (lib/straight.ts)
  const { pathname, searchParams } = new URL(req.url || '/', 'http://city'), shown = searchParams.get('who');
  let id: string | null = null;
  try {
    id = shown === null ? player(req) : passed(shown);
  } catch {} // a cookie that cannot be read is none
  if (pathname !== DOOR.path || (shown === null && req.url !== DOOR.path)) return refuse('404 Not Found');
  if (!(shown === null ? ours(req) : home(req)) || !id) return refuse('403 Forbidden');
  if (!open) await ready();
  if (socket.destroyed) return;
  const from = came(String(req.headers['x-forwarded-for'] || ''));
  if (!doorstep.calls(from, [...lines.values()].map((l) => l.from))) return refuse('503 Service Unavailable');
  if (closing || lines.size >= CROWD || [...lines.values()].filter((l) => l.player === id).length >= EACH) return refuse('503 Service Unavailable');
  sockets.handleUpgrade(req, socket, head, (ws) => {
    if (shown !== null) own++, ws.once('close', () => own--);
    connected(ws, id, String(req.headers['x-forwarded-for'] || ''));
  });
});

function connected(ws: WebSocket, id: string, ip: string) {
  const l: Line = { ws, player: id, from: came(ip), joined: false, tokens: BURST, heard: true };
  lines.set(ws, l);
  setTimeout(() => l.joined || ws.terminate(), SHY);
  ws.on('pong', () => (l.heard = true));
  ws.on('error', () => {});
  ws.on('close', () => {
    lines.delete(ws);
    ears.delete(l);
    if (l === desk) city.over(BASE), (desk = null);
    if (closing || here.get(id) !== l) return; // they are in from another page by now, or not at all
    here.delete(id);
    adverts.dial(id, false);
    city.lost(id);
  });
  ws.on('message', timed('words', (data, binary) => {
    l.heard = true;
    if (closing) return;
    if (l.tokens-- < 1) return ws.close(1008, 'too much');
    const who = l === desk ? BASE : here.get(id) === l && id;
    if (binary) return void (who && (data as Buffer).length <= (isFine(data) ? FINER : PIECE) && city.sound(who, data as Buffer));
    let m: unknown;
    try {
      m = JSON.parse(String(data));
    } catch {}
    if (Array.isArray(m)) return void (here.get(id) === l && city.at(id, m)); // where the cab is: the only thing that comes often
    const { t, ticket, paid, first, near, cabs, stands, top, mates, voice, on, two, licence, car, n, mean, back, at, way, three, force, seen: saw, from, to, name, rules, garage, fit, rooms, make, code, app } = (m || {}) as Record<'ticket' | 'paid' | 'first' | 'near' | 'cabs' | 'stands' | 'top' | 'mates' | 'voice' | 'on' | 'two' | 'licence' | 'car' | 'n' | 'mean' | 'back' | 'at' | 'way' | 'three' | 'force' | 'seen' | 'from' | 'to' | 'name' | 'rules' | 'rooms' | 'make' | 'code' | 'garage' | 'fit' | 'app', unknown> & { t?: string };
    if (t === 'join' && !l.joined) {
      const other = here.get(id);
      l.joined = true;
      l.near = near === true;
      if (cabs === 1 || cabs === 2) (l.k = calls++), (l.high = cabs === 2);
      here.set(id, l);
      if (MAP) post(l, JSON.stringify({ t: 'map', streets: MAP } satisfies ToPlayer));
      traffic.forget(id);
      adverts.dial(id, false); // the other page's: this one says so itself
      if (other) post(other, JSON.stringify({ t: 'out', why: 'elsewhere' } satisfies ToPlayer)), other.ws.close(1000);
      if (key('DATABASE_URL')) void seen(id, ip).catch((e) => console.warn('[city] address:', why(e))); // also of whoever is kept out: that is how we know them again
      const until = doors.get(came(ip)) || 0, pass = bought(paid, id), come = () => (doorstep.in(id, l.from), city.join(id, typeof ticket === 'string' ? ticket : undefined, pass, stands === true, early(first, id), top === true, mates === true, garage === true, tooOld(apps, app)));
      if (!pass && !city.barred(id) && !city.people.has(id) && !atWheel(ticket, id) && !doorstep.room(l.from, city.guests)) return city.refuse(id, undefined, 'crowd');
      if (until < Date.now() || pass || city.barred(id) || city.people.has(id)) return come();
      return void played(id).catch(() => true).then((yes) => {
        if (closing || here.get(id) !== l) return;
        if (yes) return come();
        city.refuse(id, until);
        void use({ turned: 1 }).catch(() => {});
      });
    }
    // watch: the same for /admin/wireless/said, which shows who speaks and plays nothing. No driver is told that one more hears them, and it learns when the words are there to read
    if ((t === 'listen' || t === 'watch') && !l.joined) {
      l.joined = true;
      l.still = t === 'watch';
      if (!city.settings.radio || ears.size >= EARS) return post(l, JSON.stringify(city.settings.radio ? { t: 'out', why: 'crowd' } : city.set())), ws.close(1000);
      ears.add(l);
      l.channel = chosen(l, n);
      return onto(l, false);
    }
    if (ears.has(l) && t === 'channel') return (l.channel = chosen(l, n)), onto(l);
    if (ears.has(l) && t === 'talk' && web(voice, DESK)) {
      const to = n === 0 ? 0 : n === undefined ? tuned(l) : chosen(l, n); // 0: all. A page from before 29 Dec 2026 says nothing: then it is the one that they hear
      if (to !== (n ?? to)) return post(l, JSON.stringify({ t: 'busy' } satisfies ToPlayer)), onto(l); // it has closed a moment ago, and those on the first are not whom they meant
      const many = city.base(to);
      if (many === null) return post(l, JSON.stringify({ t: 'busy' } satisfies ToPlayer));
      desk = l;
      return post(l, JSON.stringify({ t: 'mine', ears: many + [...ears].filter((o) => o !== l && !o.still && (!to || tuned(o) === to)).length, ...(city.settings.moderate && { fine: true }) } satisfies ToPlayer));
    }
    if (l === desk && t === 'over') return city.over(BASE);
    if (here.get(id) !== l) return;
    if (t === 'take') city.take(id);
    else if (t === 'alive') city.alive(id);
    else if (t === 'again') city.again(id);
    else if (t === 'leave') city.leave(id);
    else if (t === 'pay') city.pay(id, typeof on === 'boolean' ? on : undefined);
    else if (t === 'radio') city.radio(id, on === true, Number.isInteger(rules) && (rules as number) < 1000 ? (rules as number) : undefined, two === true, three === true, rooms === true);
    else if (t === 'room') city.apart(id, { open: make === true, code });
    else if (t === 'talk') city.talk(id);
    else if (t === 'want') city.want(id);
    else if (t === 'channel') city.channel(id, n);
    else if (t === 'over') city.over(id);
    else if (t === 'mute' && typeof licence === 'number') city.mute(id, licence, on === true);
    else if (t === 'hit' && typeof car === 'number') traffic.hit(id, car);
    else if (t === 'bump' && typeof licence === 'number' && typeof force === 'number') city.bump(id, Math.abs(licence), way, force, Number.isFinite(saw) ? (saw as number) : undefined);
    else if (t === 'ride') city.ride(id, from, to, name);
    else if (t === 'fit') city.fit(id, fit);
    else if (t === 'stars') city.stars(id, says(n, mean));
    else if (t === 'walk') traffic.walk(id, at);
    else if (t === 'dial') adverts.dial(id, on === true);
    else if (t === 'heard') adverts.heard(id, at as number);
    else if (t === 'opened') adverts.opened(id, at as number);
    else if (t === 'tail') Number.isFinite(back) && Number.isFinite(n) ? traffic.tail(id, n as number, back as number) : traffic.dismiss(id);
  }));
}

// ten times a second to those who drive, once a second to those who wait. Who drives hears of the cabs far away once a second as well: they are only on the map
const STEP = 100, health = pulse(STEP, undefined, undefined, lately);
// the threads have to be done with a step before the pages hear of it
const go = steps((now) => traffic.tick(now, city.wheels()), () => {
  if (!open) return;
  if (many > 1) health.step();
  const to = new Map([...here].filter(([, l]) => l.ws.readyState === 1 && l.ws.bufferedAmount <= SLOW));
  // it comes a moment later: whoever is there from another page by then has heard nothing yet, and begins with the next one
  void traffic.tell([...to.keys()], (id, cars) => { if (open && here.get(id) === to.get(id) && to.get(id)!.ws.readyState === 1) to.get(id)!.ws.send(cars), out('cars', cars.length); });
});
const places = new Cabs();
let beat = 0, away = 0; // away: until when most of those who drive may still be on their way here from the city before
beats(STEP, () => {
  if (!open) return;
  beat++;
  if (many < 2) health.step();
  for (const l of lines.values()) l.tokens = Math.min(BURST, l.tokens + RATE / 10);
  // first the cabs: they are never late because there are many cars
  const from = performance.now(), now = Date.now(), cabs = city.cabs(), trams = traffic.trams(now), on = [...here].filter(([, l]) => l.ws.readyState === 1 && l.ws.bufferedAmount <= SLOW);
  // a page from before 30 Dec 2026, or an app, hears it in words. There are fewer of them from day to day, and with none left nothing is written for them
  const plain = older(cabs), short = (l: Line) => l.k !== undefined && (l.high || plain === cabs);
  let all = '', some: ReturnType<typeof telling> | null = null;
  const others = (list: Cab[], p?: { licence: number }) => (p && p.licence > KNOWN ? list.filter((c) => c[0] !== -p.licence) : list); // such a page would not know its own cab with the minus, and draw it over itself
  const text = (p?: { licence: number }) => { const list = others(plain, p), one = () => JSON.stringify({ t: 'cabs', now, cabs: list, trams }); return list === plain ? (all ||= one()) : one(); };
  const few = (id: string, p: { licence: number }) => (some ??= telling({ t: 'cabs', now, near: true, trams }, plain))(others(city.nearby(id, plain), p));
  if (on.some(([, l]) => short(l))) places.set(beat, now, cabs, trams);
  for (const [id, l] of on) {
    const p = city.people.get(id), drives = p?.state === 'drive', said = short(l) ? places.tell(drives ? p.at : null, l.k!, drives) : beat % 10 === 0 ? text(p) : drives ? (l.near ? few(id, p) : text(p)) : '';
    if (said) l.ws.send(said), out('cabs', said.length);
  }
  spent('cabs', from);
  const then = performance.now();
  city.turns();
  if (beat % 5 === 0 && (now >= away || city.together)) city.queues();
  spent('queue', then);
  if (now < away && !city.together) return;
  go(now);
});
setInterval(timed('jams', () => { if (open && Date.now() >= away) jams.look(Date.now(), traffic.streetsOf(), city.drivers.flatMap(({ id, licence, at, idle, away }) => (at && !idle && !away ? [{ id, licence, x: at[0], z: at[1] }] : []))), city.pass(jams.blocks); }), LOOKS);
setInterval(timed('second', () => { if (open) city.tick(), adverts.tick(); }), 1000);
setInterval(() => { // a word now and then, so that they know the line is good, and whether there still is a radio
  for (const l of ears) if (l.channel && l.channel !== tuned(l)) (l.channel = 1), onto(l); // it has closed. When there is one again they are not taken there without having asked
  for (const l of ears) if (post(l, JSON.stringify(city.set(undefined, tuned(l)))), !city.settings.radio) ears.delete(l), l.ws.close(1000);
}, 3000);
setInterval(() => {
  for (const l of lines.values()) {
    if (!l.heard) l.ws.terminate();
    l.heard = false;
    l.ws.ping();
  }
}, SILENCE);

// Without a database, at home, the city runs as if nobody had ever changed anything. CITY_LICENCES=1 npm run city: to try the queue alone. CITY_RADIO=1: with the radio. CITY_MEMBERS=1: only whoever has a pass drives. CITY_RAMMING=1: with what comes of driving into others. CITY_ADDRESS=2: so many without a pass from one address. CITY_VETERANS=1: all who drive have the third channel of the radio. CITY_RAMMING=1: whoever keeps driving into others is put out (server/rams.ts). CITY_TELLS=10: says every ten seconds how it is doing (server/parts.ts). CITY_HOUR=18.5, CITY_FULL=1: the traffic of that hour all the time, and none of it left out however late the city is (server/traffic.ts).
tells(() => { const { each, step, cars, busy } = traffic.since(); return { driving: city.counts.driving, waiting: city.counts.waiting, cars, thin: Math.round(traffic.state.thin * 100) / 100, step, each, busy }; });
const { CITY_LICENCES, CITY_RADIO, CITY_MEMBERS, CITY_VETERANS, CITY_RAMMING, CITY_ADDRESS } = process.env;
if (CITY_LICENCES || CITY_RADIO || CITY_MEMBERS || CITY_RAMMING || CITY_ADDRESS) city.change({ ...city.settings, ...(CITY_RAMMING && { ramming: 'on' as const }), licences: +CITY_LICENCES! || city.settings.licences, radio: +CITY_RADIO! || 0, members: !!CITY_MEMBERS, perAddress: +CITY_ADDRESS! || 0 });
if (CITY_VETERANS) setInterval(() => city.veterans(city.younger), 1000);
if (key('DATABASE_URL')) {
  let last = Promise.resolve(), next: Promise<void> | null = null; // however many ask while one look goes on, one more is enough for all of them
  let whose = '', asked = 0; // for whom we last looked who is new at their address, and when
  let silent: Record<string, number> | null = null; // who was off the wireless when we last looked: whoever is new there has just been taken off it
  let meeting = false; // on its own, so that it cannot keep a ban from getting here, and one after the other
  const meet = () => {
    if (closing || meeting) return;
    meeting = true;
    void circle([...city.people.keys()]).then(timed('friends', (c) => { if (!closing) city.mates(c); })).catch((e) => console.warn('[city] friends:', why(e))).finally(() => (meeting = false));
  };
  const see = () => (next ??= last = last.then(async () => {
    next = null;
    const of = await books(new Map([...city.people.values()].flatMap((p) => (p.paid ? [[p.id, p.paid] as const] : [])))), back = await returned(), now = await settled(CITY.id), news = await recent();
    const been = await drove([...city.people.keys()], [...new Set(news.flatMap((n) => (n.city && (n.past || n.city !== CITY.id) ? [n.city] : [])))]);
    const from = performance.now();
    if (!closing) city.books(back, of), city.change(now), city.tell(news, (id, n) => isFor(n, been.get(id), CITY.id)); // who has handed over changes nothing any more
    if (silent && !closing) for (const [id, until] of Object.entries(now.quiet)) if (until > Date.now() && until > (silent[id] || 0)) city.silenced(id, until);
    silent = now.quiet;
    spent('news', from);
    meet();
    await plan(now.breaks);
    apps = await newest();
    doors = await shut();
    // every shift that is bought and every word of news calls all cities here, several times a second on a busy evening. Who is new changes with whoever comes, and nobody calls us for that: so every 3 seconds is as good as ever
    const off = JSON.stringify(now.quiet);
    if (off !== whose || Date.now() - asked > 2900) (city.waits = await newcomers(now.quiet)), (whose = off), (asked = Date.now());
  }).catch((e) => console.warn('[city] settings:', why(e))));
  look = see;
  const { default: postgres } = await import('postgres');
  if (CITY.id !== FIRST) city.change({ ...city.settings, members: true }); // until the database has said whether it is open to everybody: it may be silent for a while
  await see();
  const past = () => (void prune().catch((e) => console.warn('[city] wireless:', why(e))), shifts().then((l) => void (city.shifts = l)).catch((e) => console.warn('[city] shifts:', why(e))));
  void past();
  setInterval(past, 600_000);
  const busy = meter(), walk = stroll(), ours = () => { const all = health.since(), cars = traffic.since(); return { ...all, ...cars, main: all.busy, busy: Math.max(all.busy, cars.busy ?? 0) }; }; // busy: the busiest thread, for that is the one which cannot do more
  const again = () => times().then((all) => void (rammed = all)).catch((e) => console.warn('[city] rams:', why(e)));
  await again();
  let minutes = 0, was = await ticks();
  setInterval(() => {
    if (!open || closing) return;
    const paid = city.drivers.filter((d) => d.paid).length, { driving, waiting } = city.counts;
    const far = city.drivers.flatMap((d) => (d.at && !d.away ? [Math.hypot(...d.at)] : []));
    const how = Promise.all([machine(), ticks()]).then(([b, is]) => { const { memory, swap, disk } = b, now = { cpu: busy(), memory, swap, disk, ...ours(), lent: lent(is, was), walk: walk(), whole: whole(b) }; return (was = is), now; });
    void how.catch((e) => (console.warn('[city] machine:', why(e)), null)).then((how) => minute({ free: driving - paid, paid, waiting }, far, how)).catch((e) => console.warn('[city] minute:', why(e)));
    void again();
    void reopened().then((yes) => yes && city.anew()).catch((e) => console.warn('[city] reopened:', why(e)));
    if (CITY.id === FIRST && minutes++ % 15 === 0) void credits().catch((e) => console.warn('[city] credits:', why(e)));
  }, 60_000);
  setInterval(see, 3000); // word of a change can get lost
  setInterval(() => { // not each time: whoever calls a thousand times a second would have us write as often
    const n = doorstep.turned(city.people);
    if (n) void use({ 'address:full': n }).catch(() => {});
  }, 10_000);
  let ranking = false; // one after the other, however slow the database is
  setInterval(() => {
    if (!open || closing || ranking) return;
    ranking = true;
    const young = city.younger;
    if (young.length) void veterans(young).then(timed('veterans', (those) => { if (open) city.veterans(those); })).catch((e) => console.warn('[city] veterans:', why(e)));
    void fares(city.playing.map((p) => p.id)).then(timed('ranks', (all) => { if (open) city.rank(all); })).catch((e) => console.warn('[city] top:', why(e))).finally(() => (ranking = false));
  }, TOP);
  postgres(key('DATABASE_URL'), { max: 1 }).listen('city', see, see).catch((e) => console.warn('[city] listen:', why(e)));
}

if (key('ANTHROPIC_API_KEY')) await import('@anthropic-ai/sdk'); // for the wireless. It takes a second to load, and all cabs and cars would stand still if that came with the first word somebody has to be asked about

// If there is a city already, this one waits to be told. Otherwise, after a crash for example, it is the one.
// The one before may stand behind a door on another machine (`outpost` in deploy/up.sh). That door answers also when nobody is behind it, with 502 or 503: then there is nobody to take over from or to wait for.
// It answers that only after it has tried for a while (lb_try_duration in deploy/caddy/Caddyfile, 4 s): whoever stopped listening sooner took the silence for a city, and waited for good.
const KNOCK = 6000;
const there = before ? await fetch(`${before}/city`, { signal: AbortSignal.timeout(KNOCK) }).catch((e) => e.name === 'TimeoutError') : false;
if (typeof there === 'object' && [502, 503].includes(there.status)) alone();
if (!before || !there) await begin();
server.listen(PORT, HOST, () => console.log(`${SIGNS[CITY.id as keyof typeof SIGNS].is}: the city ${open ? 'is open' : 'waits'} at ${HOST}:${PORT}, with ${city.settings.licences} licences.`));
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => {
  open = false, closing = true;
  for (const l of lines.values()) l.ws.close(1012); // «back in a moment»: the pages call again, with their tickets
  setTimeout(() => process.exit(0), 300);
});
