// A tenth of a second of somebody's voice in 404 bytes: 8 kHz, 4 bits for each sample (IMA ADPCM). Every piece can be played without the one before.
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const TURN = [-1, -1, -1, -1, 2, 4, 6, 8];
export const RATE = 8000;
export const FINE = 16000; // of the finer copy
const QUIET = 0.03; // the loudest moment of the quietest microphone. Below that it is only the room
const HEAD = 4; // bytes: where the voice was, how large the steps were, and whether the last byte is only half used, or 2 more if it is a finer one
/** A piece of the finer copy. Nobody is to hear it. */
export const isFine = (piece) => !!(piece[3] & 2);

/** One step of either side: the value that four bits stand for. */
function next(s, bits) {
  const step = STEP[s.k], d = (step >> 3) + (bits & 4 && step) + (bits & 2 && step >> 1) + (bits & 1 && step >> 2);
  s.v = Math.max(-32768, Math.min(32767, bits & 8 ? s.v - d : s.v + d));
  s.k = Math.max(0, Math.min(88, s.k + TURN[bits & 7]));
  return s.v;
}
// what 8 kHz cannot hold has to go before every second sample is dropped
const TAPS = 31, MID = (TAPS - 1) / 2, CUT = 3400 / 16000;
const FIR = Float32Array.from({ length: TAPS }, (_, i) => (i === MID ? 2 * CUT : Math.sin(2 * Math.PI * CUT * (i - MID)) / (Math.PI * (i - MID))) * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (TAPS - 1))));

/** fine: all that the microphone hears, up to 8 kHz, in 804 bytes. Only for whoever writes the words down (lib/moderate.ts): what is left of an «σ» in the other one is hardly told from an «φ». As loud as it comes: that is evened out there, all of it at once. */
export class Coder {
  constructor(fine = false) {
    this.fine = fine;
    this.s = { v: 0, k: 0 };
    this.old = new Float32Array(TAPS - 1);
    this.peak = QUIET;
  }
  /** pcm: 16 kHz, 16 bits. Quiet microphones are made as loud as the others. */
  code(pcm) {
    const { s, fine } = this, x = new Float32Array(this.old.length + pcm.length), n = fine ? pcm.length : pcm.length >> 1, out = new Uint8Array(HEAD + ((n + 1) >> 1));
    x.set(this.old), x.set(pcm, this.old.length);
    this.old = x.slice(-(TAPS - 1));
    for (const v of pcm) this.peak = Math.max(this.peak, Math.abs(v) / 32768);
    const gain = 0.7 / this.peak;
    this.peak = Math.max(QUIET, this.peak * 0.97);
    const head = new DataView(out.buffer);
    head.setInt16(0, s.v), (out[2] = s.k), (out[3] = (n & 1) | (fine ? 2 : 0));
    for (let i = 0; i < n; i++) {
      let v = 0;
      if (fine) v = pcm[i];
      else for (let j = 0; j < TAPS; j++) v += x[i * 2 + j] * FIR[j] * gain;
      const d = Math.max(-32768, Math.min(32767, v)) - s.v, step = STEP[s.k], a = Math.abs(d);
      const bits = (d < 0 ? 8 : 0) | Math.min(7, Math.floor((a * 4) / step));
      next(s, bits);
      out[HEAD + (i >> 1)] |= i & 1 ? bits << 4 : bits;
    }
    return out;
  }
}
/** Back to samples between -1 and 1. */
export function decode(buffer) {
  const b = new Uint8Array(buffer), s = { v: new DataView(b.buffer, b.byteOffset).getInt16(0), k: Math.min(88, b[2]) }, n = (b.length - HEAD) * 2 - (b[3] & 1), out = new Float32Array(Math.max(0, n));
  for (let i = 0; i < n; i++) out[i] = next(s, i & 1 ? b[HEAD + (i >> 1)] >> 4 : b[HEAD + (i >> 1)] & 15) / 32768;
  return out;
}
/** Between the words there is only the room, and evening out the voice would make it as loud: it goes down there. What counts as a word depends on how loud this one speaks. */
export class Gate {
  constructor() {
    this.reset();
  }
  /** Somebody else speaks. */
  reset() {
    this.voice = 0;
    this.g = 1;
  }
  /** Changes x itself: a hundredth of a second at a time, open before the word begins and slowly shut after it. */
  through(x) {
    const N = RATE / 100, loud = [], want = [];
    for (let i = 0; i < x.length; i += N) {
      let e = 0;
      const part = x.subarray(i, i + N);
      for (const v of part) e += v * v;
      loud.push(Math.sqrt(e / part.length));
    }
    this.voice = Math.max(this.voice * 0.99, ...loud);
    const word = Math.max(0.003, this.voice * 0.07);
    for (const l of loud) want.push(Math.min(1, (l / word) ** 2));
    want.forEach((w, k) => {
      const from = this.g, to = (this.g = Math.max(w, want[k + 1] ?? w, from * 0.93));
      for (let i = k * N, n = 0; n < N && i < x.length; i++, n++) x[i] *= from + ((to - from) * n) / N;
    });
    return x;
  }
}
/** To the rate of the loudspeaker, without a seam between one piece and the next. */
export class Stretch {
  constructor(rate) {
    this.by = RATE / rate;
    this.at = 0;
    this.last = 0;
  }
  more(x) {
    const out = new Float32Array(Math.max(0, Math.ceil((x.length - this.at) / this.by)) + 1);
    let n = 0;
    for (; this.at < x.length; this.at += this.by) {
      const i = Math.floor(this.at), a = i ? x[i - 1] : this.last;
      out[n++] = a + (x[i] - a) * (this.at - i);
    }
    this.at -= x.length;
    this.last = x[x.length - 1] ?? this.last;
    return out.subarray(0, n);
  }
}
const LEAST = 0.4, MOST = 1.2, SPARE = 0.1; // seconds between a sound's arrival and its turn: on a good line, on the worst, and on top of what the line has needed
/** When each piece is to be heard. A line is never even, the speaker's or ours: whoever waits a little before the first word does not run out in the middle of it. How long is learned from what came late, here from anybody, and from this speaker at the city. */
export class Queue {
  constructor() {
    this.end = 0; // when what we have so far ends
    this.need = 0; // how late a piece has come lately
    this.fresh();
  }
  /** Somebody comes on. What the ones before needed counts, but less each time. theirs: the longest pause between two pieces of this one lately, in milliseconds, says the city: a slow computer, or their own line. */
  fresh(theirs = 0) {
    this.need = Math.min(MOST, this.need) * 0.9; // a line that was gone for a minute says nothing about the next hour
    this.theirs = Math.max(0, theirs - 100) / 1000; // a piece is 100 long
    this.due = Infinity; // when the next piece would be here if all took as long as the quickest
    this.holes = this.silent = 0; // where nothing was left to play, and seconds of that
  }
  /** A piece is here, so many seconds long: when its turn is. first: it does not go on from the one before. */
  put(secs, now) {
    const start = this.due === Infinity;
    this.due = Math.min(this.due, now);
    this.need = Math.max(this.need, now - this.due);
    const dry = this.end < now + 0.02, first = start || dry, at = first ? Math.max(now + SPARE, this.end, this.due + Math.min(MOST, Math.max(LEAST, this.need + SPARE, this.theirs + SPARE))) : this.end;
    if (dry && !start) this.holes++, (this.silent += at - this.end);
    this.due += secs;
    this.end = at + secs;
    return { at, first };
  }
}
