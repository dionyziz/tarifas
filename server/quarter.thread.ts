// One quarter of the city in a thread of its own: see server/quarters.ts, which starts it and asks it.
import { parentPort, workerData } from 'node:worker_threads';
import { why } from '../lib/why';
import { answers, Quarter } from './quarter';
import { Sheet } from './sheet';
import { streets } from './traffic';

const { at, memory, quick } = workerData as { at: number; memory: SharedArrayBuffer[]; quick: boolean };
const quarter = new Quarter(streets(), at, memory.map((m) => new Sheet(m))), answer = answers(quarter);
quarter.flow.quick = quick;
parentPort!.on('message', ([what, arg]) => {
  try {
    const said = answer(what, arg);
    parentPort!.postMessage({ said }, what === 'tell' ? [said.bytes.buffer] : []);
  } catch (e) {
    parentPort!.postMessage({ wrong: e instanceof Error ? e.stack : why(e) });
  }
});
parentPort!.postMessage({ said: null }); // it knows the streets now
