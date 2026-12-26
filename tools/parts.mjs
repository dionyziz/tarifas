// Whether the jobs of .github/workflows/tests.yml run every test that there is, each once: a new file in a folder that no job knows would otherwise never run, and nobody would notice.
import { globSync, readFileSync } from 'node:fs';

const jobs = [...readFileSync('.github/workflows/tests.yml', 'utf8').matchAll(/\bfiles: "([^"$]+)"/gi)].map(([, glob]) => glob);
const home = JSON.parse(readFileSync('package.json', 'utf8')).scripts.test.split(' ').filter((w) => w.includes('*')).flatMap((glob) => globSync(glob));
const there = globSync('**/*.test.*', { exclude: ['node_modules', '.next*', 'public'] }), run = jobs.map((glob) => globSync(glob));
let bad = 0;
const say = (file, what) => (bad++, console.error(`${file}: ${what}`));
for (const f of new Set([...there, ...home, ...run.flat()])) {
  const n = run.filter((l) => l.includes(f)).length;
  if (n !== 1) say(f, n ? `${n} jobs run it` : 'no job runs it');
  if (!home.includes(f)) say(f, '`npm test` does not run it');
}
run.forEach((l, k) => l.length || say(jobs[k], 'there is no such test'));
console.log(`${there.length} test files in ${jobs.length} jobs: ${run.map((l) => l.length).join(' + ')}`);
process.exitCode = bad ? 1 : 0;
