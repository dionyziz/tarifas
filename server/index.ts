// The city server: one WebSocket for each player at /city. Next to it, not in it, runs the web: `npm run city`, port 5181.
// There is one for each city, and it knows only its own: CITY_ID=thessaloniki npm run city, port 5191, and its pages call /city/thessaloniki. What they share is in the database.
import { CITY } from '#here';
import { createServer, type IncomingMessage } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { came, played, seen, shut } from '../lib/bans';
import { PLAYER, count as use, reopened, seal, signed } from '../lib/guard';
import { lent, look as machine, meter, pulse, stroll, ticks } from '../lib/box';
import { DESK, FRESH, type OnAir, WEB, stamp } from '../lib/city';
import { note as credits } from '../lib/credits';
import { key, secret } from '../lib/keys';
import { Moderator, prune } from '../lib/moderate';
import { lastBreak, spots, wasHeard, wasOpened, wentOut } from '../lib/radio';
import { settled } from '../lib/settings';
import { services } from '../lib/talk/services';
import { drove, isFor, recent } from '../lib/updates';
import { why } from '../lib/why';
import { Adverts } from './adverts';
import { type Bought, City, type Saved, type ToPlayer, telling } from './city';
import { books, minute, remember, returned, shifts } from './past';
import { Quarters, quarters, threads } from './quarters';
import { Streets, streets } from './traffic';
import { FIRST, SIGNS, doorOf } from '../src/cities/signs.js';
import { isFine } from '../src/game/adpcm.js';
import { BASE, SOUND } from '../src/game/wire.js';

const DOOR = doorOf(CITY.id), PORT = +(process.env.CITY_PORT || DOOR.port), HOST = process.env.CITY_HOST || 'localhost';
const CROWD = 3000, EACH = 6; // connections, and those of one player
const EARS = 500; // of those connections, for people on the menu who only listen to the radio: the others are for players
const SHY = 10_000; // milliseconds: who has not said what they want by then may go
const RATE = 45, BURST = 90; // messages a second from one page: ten places, ten pieces of sound, as many finer ones, and whatever is pressed
const SLOW = 128 * 1024; // bytes nobody has fetched yet: this one gets no more places until they have
const PIECE = 500, FINER = 900; // bytes: a tenth of a second of the radio is 404, and 804 in the copy that only we get
const SILENCE = 20_000;
const VOICE = Buffer.from([SOUND]);


if (!secret()) throw new Error('SESSION_SECRET is not set: the city could not tell who anybody is');
const nap = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
type Line = { ws: WebSocket; player: string; joined: boolean; tokens: number; heard: boolean; near?: boolean; still?: boolean }; // near: the page knows that a list of cabs may be only those nearby. still: see `watch` below
let open = false, closing = false; // open: this is the city. There is never more than one: a new one waits until it has taken over from the one before
const lines = new Map<WebSocket, Line>(), here = new Map<string, Line>(); // every connection, and the one each player is in the city with
const ears = new Set<Line>(); // who only listens to the radio: no place in the queue, no licence, and nobody in the city knows of them
let doors = new Map<string, number>(); // the addresses from which nobody new gets in, and until when
let desk: Line | null = null; // the one of them on which an admin speaks, or was the last to
const post = (l: Line | undefined, text: string) => void (l?.ws.readyState === 1 && l.ws.send(text));

/** What tickets are signed for: they are good in this city only. That of the first is as it was before there were others. */
const HERE = CITY.id === FIRST ? 'city ' : `city ${CITY.id} `;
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
  outside: (m) => {
    const what = m instanceof Uint8Array ? Buffer.concat([VOICE, m]) : JSON.stringify(m), self = m instanceof Uint8Array && city.voice === BASE ? desk : null; // nobody hears themselves
    for (const l of ears) if (l.ws.readyState === 1 && l.ws.bufferedAmount < SLOW && l !== self) l.ws.send(what);
  },
  ears: (): number => new Set([...ears].flatMap((l) => (l.still || city.people.has(l.player) ? [] : [l.player]))).size, // people, not pages
  close: (id) => {
    const l = here.get(id);
    here.delete(id);
    adverts.dial(id, false);
    l?.ws.close(1000);
  },
  seal: (what, id) => seal(what, HERE + id + ' '),
  open: (ticket, id) => signed(ticket, HERE + id + ' '),
  spoke: (what) => void moderator.heard(what).then(() => { // it is written down by now, or there was nothing in it
    for (const l of ears) if (l.still) post(l, JSON.stringify({ t: 'said', licence: what.licence, now: Date.now() } satisfies ToPlayer));
  }),
  waited: (place, eta, minutes) => void (key('DATABASE_URL') && remember(place, eta, minutes).catch((e) => console.warn('[city] waited:', why(e)))),
  closed: (x, z) => traffic.closed(x, z),
  street: (x, z) => traffic.street(x, z),
  there: (x, z) => traffic.there(x, z),
  standing: (x, z) => traffic.standing(x, z),
});

const moderator = new Moderator({
  city: CITY.id,
  ears: services(key, (what, n) => void use({ ['used:' + what]: n }).catch(() => {}), CITY.air),
  told: (id, strike) => post(here.get(id), JSON.stringify({ t: 'quiet', ...strike } satisfies ToPlayer)),
  thank: (id) => post(here.get(id), JSON.stringify({ ...city.set(), thanks: true } satisfies ToPlayer)),
  report: (said, text) => city.told(said, text),
});
const aside = (id: string, m: object) => post(here.get(id), JSON.stringify(m)), many = quarters();
let traffic: Streets | Quarters; // who drives the other cars: we do, or several threads on a machine that has the processors for it
if (many > 1) {
  const starting = threads(many), nav = streets(), { crews, sheets } = await starting; // all of them read the map at the same time
  traffic = new Quarters(nav, crews, sheets, aside);
} else traffic = new Streets(streets(), aside);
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
type Handed = { v: number; city: Saved; traffic: Awaited<ReturnType<typeof traffic.save>> };
const HAND = 1; // one more when what is handed over no longer fits: then people come back with their tickets, as after a restart
const KEPT = 10_000; // milliseconds that it can be asked for once more, by a new city that has stumbled. After that the tickets know better
const BACK = 2000; // and that the cars wait at most for those who are on their way here: to work out where they drive would hold up the calls of everybody
const ALONE = 10_000; // and that pages wait for a city that does not manage to take over: then it opens all the same
let before = process.env.CITY_FROM, handed = ''; // before: the city that was online when this one was started, http://city-blue:5181
const gone = new AbortController(); // whoever has stopped it says so: from here one that has just been stopped looks like one that takes its time
async function all() {
  const cars = await traffic.save();
  return JSON.stringify({ v: HAND, city: city.save(), traffic: cars } satisfies Handed);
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
  open = true, city.took = performance.now() - from, away = Date.now() + BACK;
  console.log(was ? `Taken over in ${Math.round(performance.now() - from)} ms: ${JSON.stringify(city.counts)}, ${traffic.state.cars} cars.` : 'Open. Nobody was here before.');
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

/** The web knows who has paid (lib/pay.ts), with which payment, and until when their cab is a finer one. */
function bought(paid: unknown, id: string): Bought | null {
  const [until, which, fine, at] = ((typeof paid === 'string' && signed(paid, `paid ${id} `)) || '').split(' ');
  return +until > Date.now() && which ? { until: +until, which, ...(+fine > Date.now() && { fine: +fine }), at: +at || 0 } : null;
}

/** Whether the web has signed this for /admin, a moment ago. */
function web(stamp: unknown, what = WEB) {
  const until = +((typeof stamp === 'string' && signed(stamp, what)) || 0), now = Date.now();
  return until > now && until <= now + FRESH + 1000;
}
const server = createServer(async (req, res) => {
  const say = (code: number, what: object = {}) => res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(what));
  if (req.url === '/city') return say(200, { ...city.counts, open });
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
  if (req.url === '/city/drivers') return say(200, { ...city.counts, drivers: city.drivers, handover: city.handover, traffic: traffic.state });
  if (req.url === '/city/streets') return say(200, Object.fromEntries(city.drivers.flatMap((d) => (d.at ? [[d.licence, traffic.street(...d.at)]] : []))));
  if (req.url === '/city/radio') return say(200, { radios: adverts.dials.size, air: adverts.air, next: adverts.next } satisfies OnAir);
  if (!['/city/out', '/city/till', '/city/ad'].includes(req.url || '') || req.method !== 'POST') return say(404);
  try {
    let text = '';
    for await (const some of req) if ((text += some).length > 1000) return say(413), void req.destroy();
    const id = String(JSON.parse(text).id);
    if (req.url === '/city/till') return say(200, { room: city.reserve(id) });
    if (req.url === '/city/ad') return await plan(), say(200, { out: adverts.play(id) }); // it may have been uploaded a second ago
    say(200, { out: city.out(id, 'admin') });
  } catch {
    say(400);
  }
});
const sockets = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
server.on('upgrade', async (req, socket, head) => {
  socket.on('error', () => socket.destroy());
  const refuse = (why: string) => socket.end(`HTTP/1.1 ${why}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  let id: string | null = null;
  try {
    id = player(req);
  } catch {} // a cookie that cannot be read is none
  if (req.url !== DOOR.path) return refuse('404 Not Found');
  if (!ours(req) || !id) return refuse('403 Forbidden');
  if (!open) await ready();
  if (socket.destroyed) return;
  if (closing || lines.size >= CROWD || [...lines.values()].filter((l) => l.player === id).length >= EACH) return refuse('503 Service Unavailable');
  sockets.handleUpgrade(req, socket, head, (ws) => connected(ws, id, String(req.headers['x-forwarded-for'] || '')));
});

function connected(ws: WebSocket, id: string, ip: string) {
  const l: Line = { ws, player: id, joined: false, tokens: BURST, heard: true };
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
  ws.on('message', (data, binary) => {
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
    const { t, ticket, paid, near, voice, on, licence, car, n, back, at, way, force, from, to, name } = (m || {}) as Record<'ticket' | 'paid' | 'near' | 'voice' | 'on' | 'licence' | 'car' | 'n' | 'back' | 'at' | 'way' | 'force' | 'from' | 'to' | 'name', unknown> & { t?: string };
    if (t === 'join' && !l.joined) {
      const other = here.get(id);
      l.joined = true;
      l.near = near === true;
      here.set(id, l);
      traffic.forget(id);
      adverts.dial(id, false); // the other page's: this one says so itself
      if (other) post(other, JSON.stringify({ t: 'out', why: 'elsewhere' } satisfies ToPlayer)), other.ws.close(1000);
      if (key('DATABASE_URL')) void seen(id, ip).catch((e) => console.warn('[city] address:', why(e))); // also of whoever is kept out: that is how we know them again
      const until = doors.get(came(ip)) || 0, pass = bought(paid, id), come = () => city.join(id, typeof ticket === 'string' ? ticket : undefined, pass);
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
      for (const m of [city.set(), city.speaker]) if (m) post(l, JSON.stringify(m));
      return;
    }
    if (ears.has(l) && t === 'talk' && web(voice, DESK)) {
      const n = city.base();
      if (n === null) return post(l, JSON.stringify({ t: 'busy' } satisfies ToPlayer));
      desk = l;
      return post(l, JSON.stringify({ t: 'mine', ears: n + [...ears].filter((o) => o !== l && !o.still).length, ...(city.settings.moderate && { fine: true }) } satisfies ToPlayer));
    }
    if (l === desk && t === 'over') return city.over(BASE);
    if (here.get(id) !== l) return;
    if (t === 'take') city.take(id);
    else if (t === 'alive') city.alive(id);
    else if (t === 'leave') city.leave(id);
    else if (t === 'pay') city.pay(id, typeof on === 'boolean' ? on : undefined);
    else if (t === 'radio') city.radio(id, on === true);
    else if (t === 'talk') city.talk(id);
    else if (t === 'over') city.over(id);
    else if (t === 'mute' && typeof licence === 'number') city.mute(id, licence, on === true);
    else if (t === 'hit' && typeof car === 'number') traffic.hit(id, car);
    else if (t === 'bump' && typeof licence === 'number' && typeof force === 'number') city.bump(id, licence, way, force);
    else if (t === 'ride') city.ride(id, from, to, name);
    else if (t === 'walk') traffic.walk(id, at);
    else if (t === 'dial') adverts.dial(id, on === true);
    else if (t === 'heard') adverts.heard(id, at as number);
    else if (t === 'opened') adverts.opened(id, at as number);
    else if (t === 'tail') Number.isFinite(back) && Number.isFinite(n) ? traffic.tail(id, n as number, back as number) : traffic.dismiss(id);
  });
}

// ten times a second to those who drive, once a second to those who wait. Who drives hears of the cabs far away once a second as well: they are only on the map
const STEP = 100, health = pulse(STEP);
let beat = 0, away = 0; // away: until when most of those who drive may still be on their way here from the city before
setInterval(() => {
  if (!open) return;
  beat++;
  if (many < 2) health.step();
  for (const l of lines.values()) l.tokens = Math.min(BURST, l.tokens + RATE / 10);
  // first the cabs: they are never late because there are many cars
  const now = Date.now(), cabs = city.cabs(), trams = traffic.trams(now), text = JSON.stringify({ t: 'cabs', now, cabs, trams }), on = [...here].filter(([, l]) => l.ws.readyState === 1 && l.ws.bufferedAmount <= SLOW);
  const few = beat % 10 ? telling({ t: 'cabs', now, near: true, trams }, cabs) : null;
  for (const [id, l] of on) {
    if (!few) post(l, text);
    else if (city.people.get(id)?.state === 'drive') post(l, l.near ? few(city.nearby(id, cabs)) : text);
  }
  if (now < away && !city.together) return;
  const tell = () => {
    for (const [id, l] of on) {
      const cars = l.ws.readyState === 1 && traffic.frame(id);
      if (cars) l.ws.send(cars);
    }
  };
  const done = traffic.tick(now, city.wheels());
  if (done) void done.then((yes) => yes && open && (health.step(), tell())); // the threads have to be done with it first
  else tell();
}, STEP);
setInterval(() => open && (city.tick(), adverts.tick()), 1000);
setInterval(() => { // a word now and then, so that they know the line is good, and whether there still is a radio
  const text = JSON.stringify(city.set());
  for (const l of ears) if (post(l, text), !city.settings.radio) ears.delete(l), l.ws.close(1000);
}, 3000);
setInterval(() => {
  for (const l of lines.values()) {
    if (!l.heard) l.ws.terminate();
    l.heard = false;
    l.ws.ping();
  }
}, SILENCE);

// Without a database, at home, the city runs as if nobody had ever changed anything. CITY_LICENCES=1 npm run city: to try the queue alone. CITY_RADIO=1: with the radio. CITY_MEMBERS=1: only whoever has a pass drives.
const { CITY_LICENCES, CITY_RADIO, CITY_MEMBERS } = process.env;
if (CITY_LICENCES || CITY_RADIO || CITY_MEMBERS) city.change({ ...city.settings, licences: +CITY_LICENCES! || city.settings.licences, radio: +CITY_RADIO! || 0, members: !!CITY_MEMBERS });
if (key('DATABASE_URL')) {
  let last = Promise.resolve(), next: Promise<void> | null = null; // however many ask while one look goes on, one more is enough for all of them
  const look = () => (next ??= last = last.then(async () => {
    next = null;
    const of = await books(new Map([...city.people.values()].flatMap((p) => (p.paid ? [[p.id, p.paid] as const] : [])))), back = await returned(), now = await settled(CITY.id), news = await recent();
    const been = await drove([...city.people.keys()], [...new Set(news.flatMap((n) => (n.city && (n.past || n.city !== CITY.id) ? [n.city] : [])))]);
    if (!closing) city.books(back, of), city.change(now), city.tell(news, (id, n) => isFor(n, been.get(id), CITY.id)); // who has handed over changes nothing any more
    await plan(now.breaks);
    doors = await shut();
  }).catch((e) => console.warn('[city] settings:', why(e))));
  const { default: postgres } = await import('postgres');
  if (CITY.id !== FIRST) city.change({ ...city.settings, members: true }); // until the database has said whether it is open to everybody: it may be silent for a while
  await look();
  const past = () => (void prune().catch((e) => console.warn('[city] wireless:', why(e))), shifts().then((l) => void (city.shifts = l)).catch((e) => console.warn('[city] shifts:', why(e))));
  void past();
  setInterval(past, 600_000);
  const busy = meter(), walk = stroll(), ours = () => { const all = health.since(), cars = traffic.since(); return { ...all, ...cars, busy: Math.max(all.busy, cars.busy ?? 0) }; }; // busy: the busiest thread, for that is the one which cannot do more
  let minutes = 0, was = await ticks();
  setInterval(() => {
    if (!open || closing) return;
    const paid = city.drivers.filter((d) => d.paid).length, { driving, waiting } = city.counts;
    const far = city.drivers.flatMap((d) => (d.at && !d.away ? [Math.hypot(...d.at)] : []));
    const how = Promise.all([machine(), ticks()]).then(([{ memory, swap, disk }, is]) => { const now = { cpu: busy(), memory, swap, disk, ...ours(), lent: lent(is, was), walk: walk() }; return (was = is), now; });
    void how.catch((e) => (console.warn('[city] machine:', why(e)), null)).then((how) => minute({ free: driving - paid, paid, waiting }, far, how)).catch((e) => console.warn('[city] minute:', why(e)));
    void reopened().then((yes) => yes && city.anew()).catch((e) => console.warn('[city] reopened:', why(e)));
    if (CITY.id === FIRST && minutes++ % 15 === 0) void credits().catch((e) => console.warn('[city] credits:', why(e)));
  }, 60_000);
  setInterval(look, 3000); // word of a change can get lost
  postgres(key('DATABASE_URL'), { max: 1 }).listen('city', look, look).catch((e) => console.warn('[city] listen:', why(e)));
}

if (key('ANTHROPIC_API_KEY')) await import('@anthropic-ai/sdk'); // for the wireless. It takes a second to load, and all cabs and cars would stand still if that came with the first word somebody has to be asked about

// If there is a city already, this one waits to be told. Otherwise, after a crash for example, it is the one.
if (!before || !(await fetch(`${before}/city`, { signal: AbortSignal.timeout(2000) }).catch((e) => e.name === 'TimeoutError'))) await begin();
server.listen(PORT, HOST, () => console.log(`${SIGNS[CITY.id as keyof typeof SIGNS].is}: the city ${open ? 'is open' : 'waits'} at ${HOST}:${PORT}, with ${city.settings.licences} licences.`));
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => {
  open = false, closing = true;
  for (const l of lines.values()) l.ws.close(1012); // «back in a moment»: the pages call again, with their tickets
  setTimeout(() => process.exit(0), 300);
});
