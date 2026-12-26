// How long the card takes for the shaders, for the log. No computer at home does it as those of the players do, and which of them is worth a shorter one can only be told from there.
const MOST = 12; // so many are told, the longest first

/** A name for a program: what its material goes by (`lit` in materials.js), or the kind of material that it is. */
export function called({ cacheKey = '', name, type }) {
  const own = cacheKey.slice(cacheKey.lastIndexOf(',') + 1);
  return /^[a-z][\w-]{1,20}$/i.test(own) ? own : (name || type || '?').replace(/^Mesh|Material$/g, '');
}
export const longest = (list) => [...list].sort((a, b) => b[1] - a[1]).slice(0, MOST);

/** Where the browser says when a shader is ready (KHR_parallel_shader_compile): how long after it was asked for that was. Several are made at a time, so this tells which are waited for in the end. */
export class Made {
  constructor(renderer) {
    Object.assign(this, { renderer, seen: new WeakSet(), waits: [], took: [] });
  }
  /** Something has just been asked for: what is new in it? */
  look(now) {
    for (const p of this.renderer.info.programs) if (!this.seen.has(p)) this.seen.add(p), this.waits.push([p, now]);
  }
  /** Which are ready by now? */
  beat(now) {
    this.waits = this.waits.filter(([p, from]) => !p.isReady() || !this.took.push([called(p), Math.round(now - from)]));
  }
  tell() {
    return this.took.length ? { made: { n: this.took.length, long: longest(this.took) } } : {};
  }
}

/** Watches the shaders until `end`. */
export function watch(renderer) {
  const m = new Made(renderer), timer = setInterval(() => m.beat(performance.now()), 100);
  return { look: () => m.look(performance.now()), tell: () => m.tell(), end: () => clearInterval(timer) };
}
