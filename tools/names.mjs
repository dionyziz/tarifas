// npm run names: whether src/ uses a name that does not exist. Its types are not checked, so nobody else would notice before a player presses that very button (PR 411: a button that threw an error, and passed every test).
import { readdirSync, readFileSync } from 'node:fs';
import { API } from 'typescript-native/sync'; // version 7, a native program: version 5 takes ten seconds for the same. It has the types of node_modules/@types only if one asks

const NONE = new Set([2304, 2552, 18004, 2580, 2581, 2582, 2583, 2584, 2591, 2592, 2593]); // «Cannot find name», the same with a guess, a short { name } of something that is not there, and the names for which it recommends a package or a library (process, $, test, Promise)
const KNOWN = new Set(['dbg', 'WorkerGlobalScope']); // of the tests in the console, and of a worker, which has a world of its own
const files = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js')).map((f) => 'src/' + f);
const api = new API({ cwd: process.cwd() }), { options, errors } = api.parseConfigFile('tsconfig.json');
if (errors.length) throw new Error(errors[0].text);
const program = api.createProgram(files, { ...options, checkJs: true, incremental: false, plugins: [], types: ['*'] });
const name = ({ fileName, startPosition: { line, character }, endPosition }) => readFileSync(fileName, 'utf8').split('\n')[line].slice(character, endPosition.character);
const bad = program.getSemanticDiagnostics().filter((d) => d.fileName && !d.fileName.includes('node_modules') && NONE.has(d.code) && !KNOWN.has(name(d)));
for (const { fileName, startPosition, text } of bad) console.error(`${fileName}:${startPosition.line + 1}: ${text}`);
console.log(`${files.length} files, ${bad.length} names that do not exist`);
process.exitCode = bad.length ? 1 : 0;
api.close();
