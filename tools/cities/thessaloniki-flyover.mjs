// The FlyOver: the high road that is being built beside and over the ring road, to open in May 2027. Where its two finished stretches lie is from OpenStreetMap (what stood there when
// somebody drew it); which spans are cast, and the cranes, are a guess at how it was in December 2026.
import { SLABS, circle, range } from '../site.mjs';
import { YELLOW, crane } from '../elliniko.mjs';
import { lerp, pace } from './shapes.mjs';

const RAW = 0xbdb8ac, FRESH = 0xd2cec3, FORMS = 0x8a6a3e, STEEL = 0x5b6f7c, RUST = 0x7d4a33, ORANGE = 0xdf6a1c, RED = 0xb23a30, PALE = 0xe6e3da;
const SPAN = 41, DEEP = 2.3;
/** The edges of the two decks, on the side of the ring road and on the other, and that lane of the ring road which is next to it. */
export const SOUTH = {
  west: [[2180, -2419], [2177, -2387], [2174, -2340], [2173, -2294], [2173, -2249], [2175, -2204], [2178, -2168]], near: [[2301, -2908], [2255, -2744], [2241, -2701], [2231, -2668], [2222, -2634], [2210, -2589], [2200, -2546], [2192, -2500]],
  east: [[2322, -2904], [2265, -2694], [2256, -2660], [2247, -2625], [2235, -2583], [2225, -2540], [2216, -2496], [2205, -2417], [2200, -2383], [2199, -2339], [2198, -2249], [2201, -2204], [2207, -2169]],
  road: [[2292.2, -2893.5], [2253, -2759.7], [2222.2, -2650.7], [2211.7, -2618.5], [2183.9, -2455.1], [2178, -2407.4], [2173.3, -2352.8], [2170.9, -2301.3], [2170.4, -2247.3], [2175.1, -2186.8], [2178.5, -2160]],
};
export const NORTH = {
  west: [[2125, -3490], [2161, -3461], [2180, -3441], [2204, -3416], [2222, -3393], [2247, -3357], [2267, -3324], [2286, -3288], [2292, -3269]],
  east: [[2149, -3516], [2217, -3450], [2230, -3434], [2238, -3423], [2252, -3404], [2266, -3380], [2288, -3346], [2300, -3327], [2312, -3301], [2320, -3280]],
  // its two lanes, between which the piers stand
  lanes: [[[2134.5, -3491.5], [2159.4, -3470.6], [2184.1, -3447.9], [2209, -3423.5], [2224.8, -3405.9], [2236.4, -3390.6], [2250.7, -3372.3], [2264.9, -3349.9], [2276.3, -3329.3], [2291.7, -3300.9], [2304.5, -3269.4]],
    [[2147.6, -3506.7], [2170.1, -3483.8], [2193.9, -3460.9], [2219, -3435.4], [2241.3, -3409.5], [2257.4, -3385.1], [2268, -3369.8], [2282.4, -3350.9], [2291.7, -3332.5], [2304.1, -3308.7], [2317.9, -3275.1]]],
};
/** The point of a line that is nearest to p. */
export function nearest(p, line) {
  let best = null, d = 1e9;
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1], v = [line[k][0] - a[0], line[k][1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2))), q = [a[0] + v[0] * t, a[1] + v[1] * t], far = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (far < d) (d = far), (best = q);
  }
  return best;
}
/** Along the middle of two lines: places `step` metres apart, each with the way it goes on (d), what is to its right (n) and half the width. */
export function middle(a, b, step) {
  const P = pace(pace(a, 8).map((p) => { const q = nearest(p, b); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.hypot(p[0] - q[0], p[1] - q[1]) / 2]; }), step);
  return P.map((p, k) => { const o = P[Math.max(0, k - 1)], q = P[Math.min(P.length - 1, k + 1)], l = Math.hypot(q[0] - o[0], q[1] - o[1]), d = [(q[0] - o[0]) / l, (q[1] - o[1]) / l]; return { p, d, n: [-d[1], d[0]] }; });
}

/** Everything on one stretch. y(k): how high the road lies at place k, in metres over the sea; there is a place every half span. */
function stretch(S, A, y) {
  S.settle([A[0].p]), (S.up = 0); // so that heights count from the lowest ground from now on
  const put = (k, v, h) => { const { p, n } = A[k]; return [p[0] + n[0] * v, h - S.y, p[1] + n[1] * v]; };
  const flat = (k, u, v) => { const { p, d, n } = A[k]; return [p[0] + d[0] * u + n[0] * v, p[1] + d[1] * u + n[1] * v]; }, quad = (k, u0, u1, v0, v1) => [flat(k, u0, v0), flat(k, u1, v0), flat(k, u1, v1), flat(k, u0, v1)];
  const run = (ks, ring, col) => S.skin(ks.map((k) => ring.map(([v, h]) => put(k, v, y(k) + h))), col, { flood: 0.03, whole: true });
  return {
    put, flat, quad,
    /** A hollow girder of concrete and the road on it, w metres wide, with a parapet on either side. */
    deck(ks, v, w) {
      const h = w / 2;
      run(ks, [[v - h, 0], [v + h, 0], [v + h, -0.32], [v + h * 0.5, -0.75], [v + h * 0.42, -DEEP], [v - h * 0.42, -DEEP], [v - h * 0.5, -0.75], [v - h, -0.32]], RAW);
      for (const s of [-1, 1]) run(ks, [[v + s * h, -0.05], [v + s * (h - 0.42), -0.05], [v + s * (h - 0.24), 0.95], [v + s * h, 0.95]], FRESH);
    },
    /** Where the next span is being cast: boards on a wood of props, and an orange net along the edge. most: how far out the props may stand, for the deck hangs over the road that is in use. */
    forms(ks, v, w, most = 99) {
      const h = w / 2 + 0.5, [a, b] = [ks[0], ks.at(-1)], long = Math.hypot(A[b].p[0] - A[a].p[0], A[b].p[1] - A[a].p[1]), at = (u) => a + Math.min(b - a, Math.floor(((b - a) * u) / long));
      run(ks, [[v - h, -DEEP], [v + h, -DEEP], [v + h, -DEEP - 0.35], [v - h, -DEEP - 0.35]], FORMS);
      for (const s of [-1, 1]) run(ks, [[v + s * h, -DEEP], [v + s * h, -0.5], [v + s * (h - 0.12), -0.5], [v + s * (h - 0.12), -DEEP]], FORMS), run(ks, [[v + s * (h + 0.05), -0.4], [v + s * (h + 0.05), 0.75], [v + s * (h + 0.01), 0.75], [v + s * (h + 0.01), -0.4]], ORANGE);
      for (const u of range(2.5, long - 2.5, 9)) {
        const k = at(u), off = u - (k - a) * (long / (b - a));
        for (const e of range(v - h + 0.6, Math.min(most, v + h - 0.6), 4)) { const c = flat(k, off, e); S.prism(circle(...c, 0.09, 4), S.H(...c) - S.y - 0.2, y(k) - DEEP - 0.35 - S.y, STEEL, { flood: 0.03 }); }
        const g = S.H(...flat(k, off, v)) - S.y, top = y(k) - DEEP - S.y;
        for (let f = g + 2.2; f < top - 0.6; f += 2.2) S.prism(quad(k, off - 0.06, off + 0.06, v - h + 0.5, Math.min(most, v + h - 0.5)), f, f + 0.12, STEEL, { flood: 0.03 });
      }
    },
    /** A pier on its foot: oval, with a head as wide as what lies on it. done: is there a deck on it? Else the iron of the next pour stands out of it. */
    pier(k, v, wide, done, thick = 1.15) {
      const c = flat(k, 0, v), g = S.H(...c) - S.y, top = y(k) - DEEP - S.y, oval = Array.from({ length: 14 }, (_, i) => { const t = (i / 14) * 2 * Math.PI; return flat(k, thick * Math.cos(t), v + wide * 0.23 * Math.sin(t)); });
      if (k) S.prism(quad(k, -2.2, 2.2, v - wide * 0.28, v + wide * 0.28), g - 1.5, g + 0.35, RAW, { flood: 0.03 }); // the foot of the first one would lie on the way up to the ring road
      S.prism(oval, g, top - 1.2, RAW, { flood: 0.03, pat: [SLABS, 40, 3] });
      S.skin([-1.05, 1.05].map((u) => [[-0.25, -1.9], [0.25, -1.9], [0.44, -0.55], [0.44, 0], [-0.44, 0], [-0.44, -0.55]].map(([e, h]) => { const [x, z] = flat(k, u, v + e * wide); return [x, top + h, z]; })), RAW, { flood: 0.03, whole: true });
      if (!done) for (const e of range(-0.38, 0.38, 6)) for (const u of [-0.8, 0.8]) S.prism(circle(...flat(k, u, v + e * wide), 0.05, 3), top, top + 1.5 + 0.5 * Math.abs(Math.sin(k * 7 + e * 31)), RUST, { flood: 0.03 });
    },
  };
}
/** Along the edge of the ring road, on the side of the site: places and the way from the road to the site. */
export const barrier = (step, off = 4.5) => pace(SOUTH.road, step).map((p, k, P) => {
  const o = P[Math.max(0, k - 1)], q = P[Math.min(P.length - 1, k + 1)], l = Math.hypot(q[0] - o[0], q[1] - o[1]), s = q[1] > o[1] ? 1 : -1, n = [((q[1] - o[1]) / l) * s, (-(q[0] - o[0]) / l) * s];
  return { p: [p[0] + n[0] * off, p[1] + n[1] * off], n };
});
const count = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);

/** Beside the ring road, above Συκιές: two decks on two rows of piers. */
export function south(S) {
  const A = middle([...SOUTH.near, ...SOUTH.west], SOUTH.east, SPAN / 2), last = A.length - 1, y = (k) => 197 + (6 * k) / last, T = stretch(S, A, y), w = 10.4, spans = Math.floor(last / 2);
  // [which side, spans that are cast, the one being cast]
  for (const [v, from, to, next] of [[5.5, 0, 8, 9], [-5.5, 3, 13, 14]]) {
    T.deck(count(from * 2, to * 2), v, w);
    if (next <= spans) T.forms(count(next * 2 - 2, next * 2), v, w, 7.9);
    for (let k = 0; k <= spans; k++) T.pier(k * 2, v, w, k >= from && k <= to);
  }
  for (const [k, u, v, ...how] of [[20, 6, 0, 38, 40, 2.1, YELLOW], [30, 0, 0, 34, 36, 4.4, PALE]]) { const c = T.flat(k, u + SPAN / 4, v); S.settle([c]), crane(S, c, ...how); }
  S.up = 0;
  // blocks of concrete between the site and those who drive by, red and white in turn
  const edge = barrier(6);
  for (let k = 1; k < edge.length; k++) {
    const ring = ({ p, n }) => { const g = S.H(...p) - S.y; return [[-0.3, -0.2], [-0.3, 0.2], [-0.1, 0.85], [0.1, 0.85], [0.3, 0.2], [0.3, -0.2]].map(([e, h]) => [p[0] + n[0] * e, g + h, p[1] + n[1] * e]); };
    S.skin([ring(edge[k - 1]), ring(edge[k])], k % 2 ? RED : PALE, { flood: 0.1 });
  }
  S.block(edge.filter((_, k) => k % 5 === 0 || k === edge.length - 1).map(({ p }) => p), false);
}

/** Over the ring road, below the hospitals: one row of piers between the lanes, whose heads carry both decks. */
export function north(S) {
  const A = middle(NORTH.west, NORTH.east, SPAN / 2), last = A.length - 1, y = (k) => 156.6 + (20.4 * k) / last, T = stretch(S, A, y), w = 12.4, spans = Math.floor(last / 2);
  for (const v of [-6.6, 6.6]) T.deck(count(0, v < 0 ? spans * 2 : spans * 2 - 2), v, w);
  for (let k = 0; k <= spans; k++) {
    const { p, n } = A[k * 2], c = NORTH.lanes.map((l) => nearest(p, l)).reduce((a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), v = (c[0] - p[0]) * n[0] + (c[1] - p[1]) * n[1], g = S.H(...c) - S.y, top = y(k * 2) - DEEP - S.y;
    S.prism(T.quad(k * 2, -1.7, 1.7, v - 1.1, v + 1.1), g - 1, top - 1.6, RAW, { flood: 0.03, pat: [SLABS, 40, 3] });
    S.skin([-1.2, 1.2].map((u) => [[v - 1.3, -3], [v + 1.3, -3], [11.2, -1.1], [11.2, 0], [-11.2, 0], [-11.2, -1.1]].map(([e, h]) => { const [x, z] = T.flat(k * 2, u, e); return [x, top + h, z]; })), RAW, { flood: 0.03, whole: true });
    S.block(T.quad(k * 2, -1.8, 1.8, v - 1.2, v + 1.2));
  }
  const c = T.flat(last, 16, -23); // between the ring road and Ιπποδρομίου
  S.settle([c]), crane(S, c, 36, 38, 3.6, YELLOW), (S.up = 0);
}
/** Its foundations, as the outline that a famous building has. */
const outline = ({ west, near = [], east }) => [...near, ...west, ...east.slice().reverse()];
export { outline };
export const FLYOVER = [
  ['FlyOver, πάνω από τις Συκιές', outline(SOUTH), south, 1600],
  ['FlyOver, πάνω από την Περιφερειακή', outline(NORTH), north, 1400],
];
