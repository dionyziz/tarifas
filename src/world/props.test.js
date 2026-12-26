// A tree far away is the same tree as close by: node --test src/world/props.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { treeKinds } from './props.js';

const winter = treeKinds(true, true);
const NAMES = ['bitter orange', 'mulberry', 'pine', 'cypress', 'palm', 'plane', 'oleander', 'laurel', 'Washington palm', 'mulberry in winter', 'plane in winter', 'privet'];
const kinds = [...treeKinds(true), winter[1], winter[5], treeKinds(true, false, true)[8]];

/** What the shader makes of a near crown at its furthest: the triangles that are still there, each as a line of text. */
function movedAway({ index, attributes: { aFar, aFarN, color, uv } }) {
  const out = [], P = aFar.array, at = (i) => [P[i * 4], P[i * 4 + 1], P[i * 4 + 2]];
  for (let k = 0; k < index.count; k += 3) {
    const I = [0, 1, 2].map((m) => index.getX(k + m)), [a, b, c] = I.map(at), u = b.map((x, m) => x - a[m]), v = c.map((x, m) => x - a[m]);
    if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) < 1e-5) continue;
    out.push(I.map((i) => [...at(i), aFarN.getX(i), aFarN.getY(i), aFarN.getZ(i), color.getX(i) * aFar.getW(i), uv.getX(i), uv.getY(i)].map((x) => x.toFixed(3).replace('-0.000', '0.000')).join()).join(' '));
  }
  return out.sort();
}
const plain = ({ index, attributes: { position: p, normal: n, color, uv } }) => Array.from({ length: index.count / 3 }, (_, k) => [0, 1, 2].map((m) => {
  const i = index.getX(k * 3 + m);
  return [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), color.getX(i), uv.getX(i), uv.getY(i)].map((x) => x.toFixed(3).replace('-0.000', '0.000')).join();
}).join(' ')).sort();

test('the near crown, moved all the way, is the far one: nobody sees when they are exchanged', () => {
  kinds.forEach((t, k) => {
    if (k === 4) return; // the palm has the same feathers in twice as many steps: below
    assert.deepEqual(movedAway(t.near), plain(t.far), NAMES[k]);
  });
});

/** Seen from the side: how wide the crown is at every height, in cells of 5 cm, from several sides together. moved: in its form from afar. */
function outline(g, moved) {
  const rows = new Map(), a = moved ? g.attributes.aFar : g.attributes.position;
  for (const turn of [0, 0.7, 1.4, 2.1]) {
    const cells = new Set(), at = (i) => [(a.getX(i) * Math.cos(turn) + a.getZ(i) * Math.sin(turn)) / 0.05, a.getY(i) / 0.05];
    for (let k = 0; k < g.index.count; k += 3) {
      const [[ax, ay], [bx, by], [cx, cy]] = [0, 1, 2].map((m) => at(g.index.getX(k + m))), d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(d) < 1e-3) continue;
      for (let y = Math.floor(Math.min(ay, by, cy)); y <= Math.max(ay, by, cy); y++) for (let x = Math.floor(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
        const u = ((x + 0.5 - ax) * (cy - ay) - (cx - ax) * (y + 0.5 - ay)) / d, v = ((bx - ax) * (y + 0.5 - ay) - (x + 0.5 - ax) * (by - ay)) / d;
        if (u >= 0 && v >= 0 && u + v <= 1) cells.add(x + ' ' + y);
      }
    }
    for (const c of cells) { const y = +c.split(' ')[1]; rows.set(y, (rows.get(y) || 0) + 1); }
  }
  const least = 0.15 * Math.max(...rows.values()), all = [...rows.values()].reduce((s, n) => s + n, 0), seen = [...rows].filter(([, n]) => n > least).map(([y]) => y * 0.05);
  return { foot: Math.min(...seen), top: Math.max(...seen), middle: ([...rows].reduce((s, [y, n]) => s + y * n, 0) / all) * 0.05, size: all };
}

test('no crown rises, sinks or grows as the cab comes closer', () => {
  kinds.forEach((t, k) => {
    const near = outline(t.near), far = outline(t.near, true), told = `${NAMES[k]}: ${JSON.stringify([near, far])}`;
    for (const what of ['foot', 'top', 'middle']) assert.ok(Math.abs(near[what] - far[what]) < 0.2, `${what} of ${told}`);
    assert.ok(Math.abs(far.size / near.size - 1) < 0.12, told);
    const same = outline(t.far);
    for (const what of ['foot', 'top', 'middle']) assert.ok(Math.abs(same[what] - far[what]) < 0.06, `the far model of ${told}`);
  });
});

test('there are thousands of far ones, so they stay light', () => {
  assert.deepEqual(kinds.map((t) => t.far.index.count / 3).map((n, k) => n <= [96, 70, 52, 48, 264, 92, 34, 80, 48, 70, 92, 80][k]), Array(12).fill(true));
  for (const t of kinds) assert.equal(t.wood === undefined, [t.near.index.count, t.far.index.count].every(Number) && !t.wood);
});

test('in winter mulberries and planes are lighter than in summer, and all others stay as they are', () => {
  const heavy = (t) => t.near.index.count + t.far.index.count;
  for (const k of [1, 5]) assert.ok(heavy(winter[k]) < heavy(kinds[k]) * 0.75, NAMES[k]);
  for (const k of [0, 2, 3, 4, 6, 7, 8]) assert.deepEqual(winter[k].near.attributes.color.array, kinds[k].near.attributes.color.array, NAMES[k]);
});
