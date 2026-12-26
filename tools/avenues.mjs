// What is painted and hung for whoever drives along a wide street: arrows on the lanes before the lights, which of the blue boards hang over the lanes and not beside them, and what else they say, and where one more is needed. And where the cinemas are.
// All of it is worked out from the map as it is, so the map stays as it is, or everybody would download it again:  node tools/avenues.mjs
// Writes src/cities/<id>/avenues-map.js; src/world/avenues.js and cinema.js put it into the pieces of the map as they come in.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CENTRE, CHUNK, SOUTH, toX, toZ, X0, Z0 } from './geo.mjs';
import { CELL, Hash, pointInRing } from './grid.mjs';
import { SHEETS } from '../src/game/sheets.js';
import { liftAt } from '../src/game/decks.js';
import { Way } from '../src/game/way.js';
import { ROADS } from '#here';
import { PLACE } from './cities/index.mjs';
import { arrows as leaning } from './delta-signs.mjs';
import { everything } from './dividers.mjs';
import { houses } from './more.mjs';
import { inCity, inPublic } from './whole.mjs';

const { abs, atan2, cos, hypot, max, min, round, sin } = Math;
const ROWS = [3.5, 27]; // metres from the front of the first car that waits back to the middle of an arrow: one just before the lights, one where people choose their lane
const JUNCTION = 26; // metres: a shorter street between two junctions belongs to them, as between the two sides of an avenue
export const LEFT = 1, AHEAD = 2, RIGHT = 4;

/** Which ways [x, z] lead out of the junction at a node for whoever comes from the street `from`. */
function exits(nav, node, from, seen = new Set()) {
  if (seen.has(node) || seen.size > 6) return [];
  seen.add(node);
  return nav.nodes[node].out.filter(({ e }) => e !== from && e.cls <= 5).flatMap(({ e, dir, to }) => {
    if (e.len < JUNCTION && nav.nodes[to].deg > 2) return exits(nav, to, e, seen);
    return [nav.at(e, Math.min(e.len / 2, 12), dir).slice(2, 4)];
  });
}
/** Rows of arrows: [x, z of the one on the left in dm, the way they point in thousandths of a radian, cm from one lane to the next, one figure per lane,
    and if the same row is painted a second time straight behind, how many dm further back]. */
export function arrows(nav) {
  const rows = [];
  for (const { e, dir, s, node, way } of nav.stops) {
    let lanes = dir > 0 ? e.fwd : e.bwd;
    if (dir > 0 && e.contra !== null) lanes = lanes.slice(1); // buses come the other way there
    if (e.cls > 2 || lanes.length < 2 || nav.nodes[node].deg < 3) continue;
    const [, , dx, dz] = nav.at(e, s, dir), n = lanes.length;
    let ways = 0;
    for (const [x, z] of exits(nav, node, way.at(-1)?.[0] || e)) {
      const a = (atan2(dx * z - dz * x, dx * x + dz * z) * 180) / Math.PI;
      ways |= abs(a) <= 45 ? AHEAD : abs(a) < 150 ? (a > 0 ? RIGHT : LEFT) : 0;
    }
    if (!(ways & (LEFT | RIGHT))) continue; // where all go straight on nobody paints any
    const kinds = lanes.map((_, k) => {
      if (ways & AHEAD) return AHEAD | (k === 0 ? ways & LEFT : 0) | (k === n - 1 ? ways & RIGHT : 0);
      return ways === (LEFT | RIGHT) ? (k < n / 2 ? LEFT : RIGHT) : ways;
    });
    const first = rows.length;
    for (const back of ROWS) {
      const d = s + 3 - back;
      if (d < 8 || (e.up && [d - 3, d + 3].some((q) => abs(liftAt(e, dir > 0 ? q : e.len - q)) > 0.05))) continue; // not on bridges
      const [x, z, u, v] = nav.at(e, d, dir);
      for (let k = 0; k < n; ) {
        const gap = k + 1 < n ? round((lanes[k + 1] - lanes[k]) * 100) : 0;
        let m = k + 1;
        while (m < n && round((lanes[m] - lanes[m - 1]) * 100) === gap) m++;
        rows.push([round((x - v * lanes[k]) * 10), round((z + u * lanes[k]) * 10), round(atan2(v, u) * 1000), gap, kinds.slice(k, m).join('')]);
        k = m;
      }
    }
    // mostly the street is straight, and one row says where both are
    const [one, two, more] = rows.slice(first), far = round((ROWS[1] - ROWS[0]) * 10);
    if (two && !more && hypot(one[0] - far * cos(one[2] / 1000) - two[0], one[1] - far * sin(one[2] / 1000) - two[1]) < 3 && abs(one[2] - two[2]) < 30) rows.pop(), one.push(far);
  }
  return [...rows, ...leaning(nav)]; // and those before the forks at the end of Συγγρού, 8 and 9: keep left, keep right
}
/** Boards that stand beside three lanes and more: by where their post is, dm from there to the middle of the road, and half its width. */
export function over(nav) {
  const out = {};
  let boards = 0;
  for (const [head, i, j] of pieces()) {
    for (const [sx, sz, a, on] of head.traffic || []) {
      if (on[0][0] !== 10) continue;
      const x = X0 + i * CHUNK + sx / 50, z = Z0 + j * CHUNK + sz / 50, near = nav.nearest(x, z, 14, (e) => e.cls <= 2 && e.fwd.length > 2);
      boards++;
      if (!near) continue;
      const [px, pz, dx, dz] = nav.at(near.e, near.s, 1);
      if (abs(dx * cos(a / 1000) + dz * sin(a / 1000)) < 0.9 || (near.e.up && abs(liftAt(near.e, near.s)) > 0.3)) continue;
      out[spot(x, z)] = [round(hypot(px - x, pz - z) * 10), round(near.e.hw * 10)];
    }
  }
  return { out, boards };
}
// The districts that the boards of the map (tools/signs.mjs) do not know, of a city that has got larger since: PLACE.districts.
const DISTRICTS = (PLACE.districts || []).map(([greek, latin, lon, lat]) => ({ greek, latin, x: toX(lon), z: toZ(lat) })), ACROSS = PLACE.across || {};
const SOON = [40, 380], CLOSE = [500, 2700], LINES = 3, ROUND = [1.7, 400], BEHIND = -0.1; // metres: from the board to where one turns off, and to the district. How many lines a board has room for. And no longer a way there than so many times the straight line, and so much. BEHIND: the cosine from which on it lies behind the driver, where a board would only puzzle
/** What else a board has to say: the districts for which one leaves the avenue to the right soon after it, by the shortest way. By where its post is, lines as in tools/signs.mjs. */
export function ways(nav) {
  const out = {}, goals = DISTRICTS.map((d) => ({ ...d, to: nav.nearest(d.x, d.z, 250, (e) => e.main) }));
  for (const [head, i, j] of pieces()) for (const [sx, sz, a, on] of head.traffic || []) {
    if (on[0][0] !== 10 || on[0][1].length >= LINES || on[0][1].some(([way]) => way === 'r')) continue;
    const x = X0 + i * CHUNK + sx / 50, z = Z0 + j * CHUNK + sz / 50, u = cos(a / 1000), v = sin(a / 1000), from = nav.nearest(x, z, 14, (e) => e.cls <= 2 && abs(((q) => q[2] * u + q[3] * v)(nav.at(e, e.len / 2, 1))) > 0.8);
    if (!from) continue;
    const near = goals.filter((d) => d.to && !on[0][1].some((l) => l[1] === d.greek)).flatMap((d) => {
      const far = hypot(d.x - x, d.z - z), only = ACROSS[spot(x, z)] === d.greek, way = far > CLOSE[0] && far < CLOSE[1] && ((d.x - x) * u + (d.z - z) * v) / far > (only ? -1 : BEHIND) && nav.route(from, a / 1000, d.to);
      if (!way || (!only && way.dist > far * ROUND[0] + ROUND[1])) return [];
      let gone = 0;
      for (const [k, { e, dir }] of way.legs.entries()) {
        if (k) {
          const [, , p, q] = nav.at(e, Math.min(e.len / 2, 12), dir), turn = (atan2(u * q - v * p, u * p + v * q) * 180) / Math.PI;
          if (abs(turn) > 30 || e.cls > from.e.cls + 2) return turn > 8 && turn < 150 && gone > SOON[0] && gone < SOON[1] ? [{ d, far: only ? 0 : far }] : [];
        }
        gone += k ? e.len : dir > 0 ? e.len - from.s : from.s;
        if (gone > SOON[1]) return [];
      }
      return [];
    }).sort((p, q) => p.far - q.far).slice(0, LINES - on[0][1].length);
    if (near.length) out[spot(x, z)] = near.map(({ d }) => ['r', d.greek, d.latin]);
  }
  return out;
}
// Where one has to turn off to get to Piraeus, and no board of the map says so: whoever only follows the boards goes past there.
const GUIDES = PLACE.guides || [], TURN = [35, 150], WARNED = 350, KERB = [45, 50, 40, 55, 35, 60, 30, 65, 25, 70, 20], HALF = 1.1, OFTEN = 3; // degrees; metres back from a turn on which a board of the map counts; metres from the turn to the board, the best first; half its width. OFTEN: from how many of the places one comes that way
/** Boards of our own: [x, z in dm, the way of those who read it in thousandths of a radian, lines as in tools/signs.mjs]. At the right kerb, and at the left one where one turns left out of a one-way street. */
export async function guides(nav) {
  if (!GUIDES.length) return [];
  const posts = [...pieces()].flatMap(([head, i, j]) => (head.traffic || []).map(([sx, sz, a, on]) => ({ x: X0 + i * CHUNK + sx / 50, z: Z0 + j * CHUNK + sz / 50, a: a / 1000, on }))), boards = posts.filter(({ on }) => on[0][0] === 10).map(({ x, z, a, on }) => ({ x, z, u: cos(a), v: sin(a), says: on[0][1].map((l) => l[1]) }));
  const places = [...ROADS.spawns.map(([, x, z]) => [x, z]), ...DISTRICTS.map((d) => [d.x, d.z]), ...(PLACE.outskirts || []).map(([lon, lat]) => [toX(lon), toZ(lat)])], from = places.map(([x, z]) => nav.nearest(x, z, 300, (e) => e.main && e.cls <= 3)).filter(Boolean);
  const known = new Way(nav), turns = new Map(), beside = (e, x, z, by) => e.pts.some(([a, b]) => hypot(a - x, b - z) < e.len + by) && nav.nearest(x, z, by, (o) => o === e);
  known.heed((await ROADS.bans()).BANS);
  for (const [greek, latin, lon, lat, least, most] of GUIDES) for (const start of from) {
    const [tx, tz] = [toX(lon), toZ(lat)], to = nav.nearest(tx, tz, 250, (e) => e.main && e.cls <= 3), [x, z, u, v] = nav.at(start.e, start.s, 1), way = (hypot(x - tx, z - tz) > least && known.route(start, atan2(v, u), to)) || [], legs = way.map((l, k) => ({ ...l, k })).filter((l) => l.e.len >= JUNCTION);
    for (const [k, { e, dir, k: at }] of legs.entries()) {
      const next = legs[k + 1], node = nav.nodes[dir > 0 ? e.b : e.a], far = hypot(node.x - tx, node.z - tz);
      if (!next || way.slice(at + 1, next.k).reduce((m, l) => m + l.e.len, 0) > SOON[0] || e.cls > 3 || !nav.names[e.name][0] || next.e.cls > 3 || node.deg < 3 || far < least || far > most) continue;
      const [, , p, q] = nav.at(e, e.len - 1, dir), [, , c, d] = nav.at(next.e, min(next.e.len / 2, 12), next.dir), turn = (atan2(p * d - q * c, p * c + q * d) * 180) / Math.PI;
      if (abs(turn) < TURN[0] || abs(turn) > TURN[1]) continue;
      let told = false;
      for (let m = at, back = 0; m >= 0 && back < WARNED && !told; back += way[m--].e.len) told = boards.some((b) => b.says.includes(greek) && beside(way[m].e, b.x, b.z, 22) && (([, , f, g]) => f * b.u + g * b.v > 0.7)(nav.at(way[m].e, way[m].e.len / 2, way[m].dir)));
      if (told) continue;
      const key = `${e.i} ${dir} ${greek}`, one = turns.get(key) || { e, dir, before: way.slice(0, at + 1).reverse(), line: [turn > 0 ? 'r' : 'l', greek, latin], often: 0 };
      one.often++, turns.set(key, one);
    }
  }
  const hash = new Hash(25), streets = nav.edges.filter((e) => e && e.cls <= 5), inside = (x, z) => [...hash.query(x - 1, z - 1, x + 1, z + 1)].some((h) => pointInRing(x, z, h.rings[0])), room = (x, z, e, s) => (!e.up || abs(liftAt(e, s)) < 0.3) && !inside(x, z) && !streets.some((o) => o !== e && (beside(o, x, z, 12)?.d ?? 99) < o.hw + 0.3);
  for (const sheet of SHEETS) for (const f of fs.readdirSync(inPublic(`${sheet}/c`))) for (const h of houses(inPublic(`${sheet}/c/${f}`), ...f.split(/[_.]/).map(Number))) { const [x, z] = [0, 1].map((k) => h.rings[0].map((p) => p[k])); hash.insert(min(...x), min(...z), max(...x), max(...z), h); }
  const out = [];
  for (const { e, dir, before, line, often } of turns.values()) {
    if (often < OFTEN) continue;
    let found = null;
    for (const side of e.one ? (line[0] === 'l' ? [-1, 1] : [1, -1]) : [1]) for (const d of found ? [] : KERB) {
      let k = 0, back = d;
      while (before[k + 1] && back > before[k].e.len - 3) back -= before[k++].e.len; // the street has crossed others since
      const leg = before[k], s = leg.e.len - back, [x, z, u, v] = nav.at(leg.e, max(s, 0), leg.dir), [, , p, q] = nav.at(e, e.len - 1, dir), off = leg.e.hw + 0.35 + HALF;
      if (back < 3 || s < 3 || u * p + v * q < 0.9 || (side < 0 && !leg.e.one)) continue;
      const at = [x - v * off * side, z + u * off * side];
      if (posts.some((o) => hypot(o.x - at[0], o.z - at[1]) < HALF + 2) || ![-HALF, 0, HALF].every((w) => room(at[0] - v * w, at[1] + u * w, leg.e, leg.dir > 0 ? s : leg.e.len - s))) continue;
      found = [...at.map((q) => round(q * 10)), round(atan2(v, u) * 1000), [line]];
      break;
    }
    if (found) out.push(found);
    else console.log('no room for a board', line[1], nav.names[e.name][0], nav.at(e, e.len, dir).slice(0, 2).map(round).join());
  }
  return out;
}
// Where an avenue leaves the map: so many metres before that whoever drives there is told, on boards at the kerb. In the centre they stop a little before the edge.
const TOLD = 110, NEAR = 260, STRAIGHT = 40; // NEAR: metres from there to the edge at most. STRAIGHT: degrees, what still is the same road behind a junction
const SIDES = [CENTRE, SOUTH].filter(Boolean).map(({ x0, z0, nx, nz }) => [x0, z0, x0 + (nx - 1) * CELL, z0 + (nz - 1) * CELL]), mapped = (x, z, by = 0) => SIDES.some(([w, n, e, s]) => x >= w + by && x <= e - by && z >= n + by && z <= s - by);
/** [x, z of the board in dm, the way of those who read it in thousandths of a radian]. One at the right kerb, and where nobody comes the other way one at the left too. */
export function ends(nav) {
  const out = new Map(), streets = nav.edges.filter((e) => e && e.cls <= 5);
  /** Is there room for two legs, on the ground and in no other street? */
  const fits = (e, s, x, z) => (!e.up || abs(liftAt(e, s)) < 0.3) && !streets.some((q) => q !== e && q.pts.some(([a, b]) => hypot(a - x, b - z) < q.len + 20) && (({ d } = {}) => d < q.hw + 0.4)(nav.nearest(x, z, 12, (o) => o === q) || {}));
  /** Back along the road from d metres on a street, as whoever drives there came. */
  const back = (e, dir, d, left, seen) => {
    if (d >= left) {
      for (const side of e.one ? [1, -1] : [1]) for (const more of [0, 12, -12, 24, -24, 36, -36, 48]) {
        const s = d - left - more;
        if (s < 0 || s > e.len) continue;
        const [x, z, u, v] = nav.at(e, s, dir), at = [x - v * (e.hw + 0.9) * side, z + u * (e.hw + 0.9) * side];
        if (!fits(e, dir > 0 ? s : e.len - s, ...at)) continue;
        out.set(spot(...at), [...at.map((q) => round(q * 10)), round(atan2(v, u) * 1000)]);
        break;
      }
      return;
    }
    const [, , u, v] = nav.at(e, 1, dir), node = dir > 0 ? e.a : e.b;
    if (seen.has(node)) return;
    seen.add(node);
    for (const q of nav.edges) {
      if (!q || q === e || q.cls > 2) continue;
      for (const way of q.one ? [1] : [1, -1]) {
        if ((way > 0 ? q.b : q.a) !== node) continue;
        const [, , p, w] = nav.at(q, q.len - 1, way);
        if ((abs(atan2(p * v - w * u, p * u + w * v)) * 180) / Math.PI < STRAIGHT) back(q, way, q.len, left - d, seen);
      }
    }
  };
  for (const e of nav.edges) {
    if (!e || e.cls > 2) continue;
    for (const dir of e.one ? [1] : [1, -1]) {
      for (let d = 2; d <= e.len; d += 2) {
        const [x, z] = nav.at(e, d - 2, dir), [p, q] = nav.at(e, d, dir);
        if (mapped(x, z) && !mapped(p, q)) back(e, dir, d - 1, TOLD, new Set());
      }
      const [x, z] = nav.at(e, e.len, dir);
      if (nav.nodes[dir > 0 ? e.b : e.a].deg < 2 && mapped(x, z) && !mapped(x, z, NEAR)) back(e, dir, e.len, TOLD, new Set());
    }
  }
  return [...out.values()].filter(([x, z]) => mapped(x / 10, z / 10));
}
/** Every cinema of the map: [x, z in dm, name, 1 if it is an open-air one]. Many are among the shops too, and those stand at the right wall. */
export function cinemas() {
  const shops = [];
  for (const [head, i, j] of pieces()) for (const [sx, sz, , , name] of head.shops || []) shops.push([X0 + i * CHUNK + sx / 50, Z0 + j * CHUNK + sz / 50, name]);
  return SHEETS.flatMap((sheet) => JSON.parse(fs.readFileSync(inPublic(`${sheet}/places.json`), 'utf8')).landmarks.filter((l) => l[2] === 'cinema').map(([name, , , , x, z]) => {
    const [px, pz] = shops.filter((s) => s[2] === name && hypot(s[0] - x / 10, s[1] - z / 10) < 25)[0] || [x / 10, z / 10];
    return [round(px * 10), round(pz * 10), name, PLACE.openAir.includes(name) ? 1 : 0];
  }));
}
/** What the pieces of the map say about themselves, and where they are. */
function* pieces() {
  for (const sheet of SHEETS) for (const f of fs.readdirSync(inPublic(`${sheet}/c`))) {
    const b = fs.readFileSync(inPublic(`${sheet}/c/${f}`));
    yield [JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0))), ...f.split('.')[0].split('_').map(Number)];
  }
}
export const spot = (x, z) => `${round(x)} ${round(z)}`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const nav = everything(), rows = arrows(nav), { out, boards } = over(nav), films = cinemas(), more = ways(nav), last = ends(nav), own = await guides(nav);
  fs.writeFileSync(inCity('avenues-map.js'), `// Written by tools/avenues.mjs, which says what the numbers mean.
export const ARROWS = ${JSON.stringify(rows)};
export const OVER = ${JSON.stringify(out)};
export const CINEMAS = ${JSON.stringify(films)};
export const WAYS = ${JSON.stringify(more)};
export const ENDS = ${JSON.stringify(last)};
export const GUIDES = ${JSON.stringify(own)};
`);
  console.log(rows.reduce((s, r) => s + r[4].length * (r[5] ? 2 : 1), 0), 'arrows in', rows.length, 'rows;', Object.keys(out).length, 'of', boards, 'boards hang over the lanes;', films.length, 'cinemas;', Object.keys(more).length, 'boards name a district;', own.length, 'more of our own');
}
