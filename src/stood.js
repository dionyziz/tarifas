// How long the start stood still, for the log: on a phone whose graphics are busy with the shaders the page may wait for them, or the browser may show no
// picture for many seconds, and no computer at home does the same. Only what is long is told, by the stage it happened in.
const LONG = 1000; // ms

export class Stood {
  constructor(now = 0) {
    this.last = { page: now, picture: now };
    this.most = { page: {}, picture: {} };
    this.stage = 'pictures';
  }
  /** The page had a moment, or the browser a picture. */
  beat(what, now) {
    const ms = Math.round(now - this.last[what]), most = this.most[what];
    this.last[what] = now;
    if (ms >= LONG && ms > (most[this.stage] || 0)) most[this.stage] = ms;
  }
  /** The next stage begins: what has gone on until now belongs to the one before. */
  next(stage, now) {
    for (const what in this.last) this.beat(what, now);
    this.stage = stage;
  }
  /** Nobody looks, or somebody has begun to again: a page in the background has no pictures, and that says nothing. */
  forget(now) {
    for (const what in this.last) this.last[what] = now;
  }
  tell() {
    const long = Object.entries(this.most).filter(([, by]) => Object.keys(by).length);
    return long.length ? { stood: Object.fromEntries(long) } : {};
  }
}

/** Watches the page that is loading. The start says with `next` where it is, and `end` when it is through. */
export function observe() {
  const s = new Stood(performance.now());
  let on = true;
  const seen = (what) => (document.hidden ? s.forget(performance.now()) : s.beat(what, performance.now()));
  const timer = setInterval(() => seen('page'), 100);
  const picture = () => on && (seen('picture'), requestAnimationFrame(picture));
  requestAnimationFrame(picture);
  const back = () => s.forget(performance.now());
  document.addEventListener('visibilitychange', back);
  return {
    next: (stage) => s.next(stage, performance.now()),
    tell: () => s.tell(),
    /** ms since the browser last had a picture */
    blind: () => performance.now() - s.last.picture,
    end() {
      on = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
    },
  };
}
