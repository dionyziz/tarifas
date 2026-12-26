// Small streets of the south go down the middle between the houses. OpenStreetMap draws streets and houses from different pictures, so many a street runs along one side of its gap:
// a wall stood in the road there, and across from it was a pavement of four metres. Here the junctions and the bends move a little, until there is the same room left and right.
// Every street and every junction keeps its number. Avenues, tracks, bridges, tunnels and all that the centre has stay where they are.
import * as G from './geo.mjs';

const OPEN = 12; // metres: how far to each side we look for a wall, more is nothing in the way
const ROOM = [0, 0, 0, 6, 5, 4, 3]; // metres to the wall that are enough, by class of street: with more on both sides it stays where it is
const TIGHT = 1.8, WALK = 3.6; // metres of pavement: an avenue with less than the first on one side moves until it has the second there, or as much as on the other
const STEP = 4, ENDS = 5; // metres: from one place that we measure at to the next, and how far from a junction the first one is
const REACH = 42, MOUTH = 10; // metres: where a street may bend, and how soon after a junction that does not move
const MOST = 2.6; // metres that anything moves in one round
const STIFF = 60, LAZY = 0.03, ROUNDS = 2, STEPS = 160;
const PLAIN = 0.12; // metres: a bend smaller than that is left out again

const length = (pts) => pts.reduce((s, p, k) => (k ? s + Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]) : 0), 0);

/** Without the points that hardly change the line. */
function plain(pts) {
  if (pts.length < 3) return pts;
  const [ax, az] = pts[0], [bx, bz] = pts.at(-1), l2 = (bx - ax) ** 2 + (bz - az) ** 2;
  let far = 0, at = 0;
  for (let k = 1; k < pts.length - 1; k++) {
    const [x, z] = pts[k], t = l2 ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)) : 0, d = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
    if (d > far) (far = d), (at = k);
  }
  return far < PLAIN ? [pts[0], pts.at(-1)] : [...plain(pts.slice(0, at + 1)).slice(0, -1), ...plain(pts.slice(at))];
}

/** A line as places at most `step` metres apart. */
function* walk(pts, step) {
  yield pts[0];
  for (let k = 1; k < pts.length; k++) {
    const [ax, az] = pts[k - 1], [bx, bz] = pts[k], n = Math.ceil(Math.hypot(bx - ax, bz - az) / step);
    for (let i = 1; i <= n; i++) yield [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n];
  }
}
/** The streets that come near a crossing on two levels or tracks on the ground: how long a ramp gets, and when a tram is where, can hang on a few centimetres there. */
export function spared(edges, crossings, tracks) {
  const hash = new G.Hash(150), out = new Set(), put = (x, z, r) => hash.insert(x - r, z - r, x + r, z + r, [x, z, r]);
  for (const { x, z } of crossings) put(x, z, 150);
  for (const l of tracks) for (const [x, z] of walk(l, 6)) put(x, z, 24);
  for (const e of edges) for (const [x, z] of walk(e.pts, 8)) if ([...hash.query(x, z, x, z)].some(([u, w, r]) => Math.hypot(u - x, w - z) < r)) { out.add(e); break; }
  return out;
}

/** nodes, edges: as in build-map.mjs, changed in place. still: does this street stay? inside: the house at x, z. held: and this junction, by its number? lines: what nothing may come nearer to, such as railways: lists of points.
    Gives the streets that have moved. */
export function middle({ nodes, edges, houses, inside, still, held = () => false, lines = [] }) {
  const walls = new G.Hash(12), put = (a, b, e) => walls.insert(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), [a[0], a[1], b[0], b[1], e]);
  for (const b of houses) for (const r of b.rings) r.forEach((p, k) => put(p, r[(k + 1) % r.length]));
  for (const l of lines) for (let k = 1; k < l.length; k++) put(l[k - 1], l[k]);
  const loose = edges.filter((e) => !still(e)), fixed = new Set(edges.filter(still).flatMap((e) => [e.a, e.b])), moved = new Set();

  /** Metres to the first wall to the right and to the left of x, z, less than none if a house stands on it. Another street beside this one counts as a wall at its kerb. */
  const clear = (x, z, dx, dz, e, roads, open = OPEN) => {
    const FAR = open + 1;
    const out = [[], []], cross = ([ax, az, bx, bz]) => {
      const ex = bx - ax, ez = bz - az, D = -dz * ez - dx * ex; // our normal is -dz, dx
      if (Math.abs(D) < 1e-9) return null;
      const q = ((ax - x) * dx + (az - z) * dz) / D;
      return q < 0 || q > 1 ? null : ((ax - x) * ez - (az - z) * ex) / D;
    };
    for (const w of walls.query(x - FAR, z - FAR, x + FAR, z + FAR)) { const t = cross(w); if (t !== null && Math.abs(t) < FAR) out[t > 0 ? 0 : 1].push(Math.abs(t)); }
    for (const w of roads.query(x - FAR, z - FAR, x + FAR, z + FAR)) {
      const o = w[4];
      if (o === e || o.a === e.a || o.a === e.b || o.b === e.a || o.b === e.b) continue;
      const l = Math.hypot(w[2] - w[0], w[3] - w[1]) || 1, t = Math.abs(((w[2] - w[0]) * dx + (w[3] - w[1]) * dz) / l) > 0.7 ? cross(w) : null;
      if (t !== null && Math.abs(t) < FAR) out[t > 0 ? 0 : 1].push(Math.max(0.5, Math.abs(t) - o.hw - 0.5));
    }
    const side = out.map((l) => l.sort((a, b) => a - b));
    if (!inside(x, z)) return side.map((l) => Math.min(open, l[0] ?? open));
    // a house stands here: out on the nearer side, and there up to the next wall
    const near = (side[0][0] ?? FAR) <= (side[1][0] ?? FAR) ? 0 : 1, free = Math.min(open, side[near][1] ?? open), room = [0, 0];
    (room[near] = free), (room[1 - near] = -(side[near][0] ?? 0));
    return room;
  };

  for (let round = 0; round < ROUNDS; round++) {
    const roads = new G.Hash(20);
    for (const e of edges) for (let k = 1; k < e.pts.length; k++) { const [a, b] = [e.pts[k - 1], e.pts[k]]; roads.insert(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), [...a, ...b, e]); }
    const joints = nodes.map((n, i) => ({ x: 0, z: 0, fixed: fixed.has(i) || held(i) })), rods = [], pulls = [], shapes = [];
    for (const e of loose) {
      // where it may bend: at its own points, and every so often between them
      const pts = [], at = [];
      let gone = 0;
      const len = length(e.pts), mouths = len > 3 * MOUTH ? [joints[e.a].fixed && MOUTH, joints[e.b].fixed && len - MOUTH].filter(Boolean) : [];
      e.pts.forEach((p, k) => {
        if (k) {
          const q = e.pts[k - 1], l = Math.hypot(p[0] - q[0], p[1] - q[1]), n = Math.ceil(l / REACH), cuts = [...Array.from({ length: n - 1 }, (_, i) => (l * (i + 1)) / n), ...mouths.map((d) => d - gone).filter((d) => d > 2 && d < l - 2)].sort((a, b) => a - b);
          for (const d of cuts) pts.push([q[0] + ((p[0] - q[0]) * d) / l, q[1] + ((p[1] - q[1]) * d) / l]), at.push(gone + d);
          gone += l;
        }
        pts.push([...p]), at.push(gone);
      });
      const own = pts.map((_, k) => (k === 0 ? joints[e.a] : k === pts.length - 1 ? joints[e.b] : { x: 0, z: 0 }));
      shapes.push({ e, pts, own });
      const half = e.full ?? e.hw, room = e.cls < 3 ? half + WALK : ROOM[e.cls] || 3, open = Math.max(OPEN, e.cls < 3 ? room + WALK : 0);
      for (let k = 1; k < pts.length; k++) {
        const [ax, az] = pts[k - 1], l = at[k] - at[k - 1];
        if (l < 0.05) { rods.push([own[k - 1], own[k], 0, 0, 1]); continue; }
        const dx = (pts[k][0] - ax) / l, dz = (pts[k][1] - az) / l, stiff = STIFF / l;
        rods.push([own[k - 1], own[k], dx, dz, stiff]);
        for (let d = STEP / 2; d < l; d += STEP) {
          const s = at[k - 1] + d;
          if (len > 2 * ENDS + STEP ? s < ENDS || s > len - ENDS : Math.abs(s - len / 2) > STEP / 2) continue;
          const [R, L] = clear(ax + dx * d, az + dz * d, dx, dz, e, roads, open), D = Math.min((L + R) / 2, room);
          if ((L >= D && R >= D && L + R >= 2 * open) || (e.cls < 3 && Math.min(L, R) >= half + TIGHT)) continue;
          pulls.push([own[k - 1], own[k], d / l, -dz, dx, D - L, R - D, 1 / Math.max(2, D)]);
        }
      }
    }
    // everything gives way a little, again and again, until nothing pulls any more
    const add = (o, x, z, w) => ((o.fx += x * w), (o.fz += z * w), (o.w += w));
    const all = new Set([...joints, ...shapes.flatMap((s) => s.own)]);
    for (let n = 0; n < STEPS; n++) {
      for (const o of all) (o.fx = o.fz = 0), (o.w = LAZY);
      for (const [a, b, dx, dz, w] of rods) {
        // side by side as they were: only across the street, along it a point may go where it likes, unless the piece is short
        const x = b.x - a.x, z = b.z - a.z, across = -dz * x + dx * z, along = (dx * x + dz * z) * Math.min(1, w / 8), ux = -dz * across + dx * along, uz = dx * across + dz * along;
        add(a, a.x + ux, a.z + uz, w), add(b, b.x - ux, b.z - uz, w);
      }
      for (const [a, b, t, nx, nz, lo, hi, w] of pulls) {
        const now = (a.x * nx + a.z * nz) * (1 - t) + (b.x * nx + b.z * nz) * t, want = Math.max(lo, Math.min(hi, now)), d = want - now;
        for (const [o, share] of [[a, 1 - t], [b, t]]) add(o, o.x + nx * d, o.z + nz * d, w * share * 4);
      }
      for (const o of all) {
        if (o.fixed) continue;
        o.x = o.fx / o.w, o.z = o.fz / o.w;
        const far = Math.hypot(o.x, o.z);
        if (far > MOST) (o.x *= MOST / far), (o.z *= MOST / far);
      }
    }
    nodes.forEach((n, i) => (n.x += joints[i].x, n.z += joints[i].z));
    for (const { e, pts, own } of shapes) {
      if (own.every((o) => Math.hypot(o.x, o.z) < 0.05)) continue;
      e.pts = plain(pts.map(([x, z], k) => [x + own[k].x, z + own[k].z]));
      moved.add(e);
    }
  }
  // junctions and the ends of their streets stay one place, to the last digit
  for (const e of moved) (e.pts[0] = [nodes[e.a].x, nodes[e.a].z]), (e.pts[e.pts.length - 1] = [nodes[e.b].x, nodes[e.b].z]), (e.len = length(e.pts));
  return moved;
}
