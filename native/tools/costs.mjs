// Two profiles side by side, what each function took itself in ms for a second: node costs.mjs <app's profile.json> [Chrome's] [how many]
import { readFileSync } from 'node:fs';
const [, , a, b, many = 45] = process.argv;
const read = (f) => {
  const j = JSON.parse(readFileSync(f, 'utf8')), p = (j.result ?? j).profile ?? j, by = new Map(p.nodes.map((n) => [n.id, n])), own = new Map(), secs = (p.endTime - p.startTime) / 1e6;
  p.samples.forEach((id, i) => { const { functionName: n, lineNumber: l } = by.get(id).callFrame, k = `${n || '(no name)'}:${l + 1}`; own.set(k, (own.get(k) ?? 0) + p.timeDeltas[i] / 1e3 / secs); });
  return own;
};
const A = read(a), B = b ? read(b) : new Map(), all = [...new Set([...A.keys(), ...B.keys()])].map((k) => [k, A.get(k) ?? 0, B.get(k) ?? 0]);
const sum = (i) => all.filter(([k]) => !/^\((idle|program)\)/.test(k)).reduce((s, r) => s + r[i], 0);
console.log(`at work: ${sum(1).toFixed(0)} and ${sum(2).toFixed(0)} ms a second`);
for (const [k, x, y] of all.sort((p, q) => Math.abs(q[1] - q[2]) - Math.abs(p[1] - p[2])).slice(0, +many)) console.log(`${x.toFixed(1).padStart(7)} ${y.toFixed(1).padStart(7)}  ${k}`);
