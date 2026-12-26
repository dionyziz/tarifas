// How finely the picture is drawn, and how often: as well as this machine can while it still runs smoothly. All it knows is the time from
// one picture to the next. That never says how much faster things could go, so the way up is by trying.

/** How often the screen takes a picture, in ms: where most of the times between two lie, or lower down if enough of them lie there too.
    One that comes early because the last was late does not count. */
export function rhythm(gaps) {
  let g = [...gaps].sort((a, b) => a - b), beat = 0;
  const few = g.length * 0.12;
  do {
    // where they lie closest together, and then the middle of all that is near
    let most = -1;
    for (let i = 0, j = 0; j < g.length; j++) {
      while (g[j] - g[i] > 2) i++;
      if (j - i > most) (most = j - i), (beat = (g[i] + g[j]) / 2);
    }
    for (let k = 0; k < 3; k++) {
      const near = g.filter((x) => x > beat * 0.75 && x < beat * 1.25);
      beat = near.reduce((a, b) => a + b, 0) / near.length;
    }
    g = g.filter((x) => x < beat * 0.7);
  } while (g.length > few);
  return beat;
}

/** On a screen that takes 120 a second or more: every how many of them make an even 60 or so. 1 where nothing does. */
export function even(beat) {
  const n = Math.round(16.7 / beat);
  return n > 1 && n * beat < 18.5 ? n : 1;
}

/** The share of the time from which on it is our own code that holds a phone up, and not its graphics card. On 26 Dec 2026 that was so for a third of all Androids: they made their even 30 a second with half
    the width and height as with four fifths of it, or missed it with both, and nobody could read the dials any more. */
const OWN = 0.55;

export class Pace {
  /** q: the level, see level.js. scale: how fine to begin with; 1 is what the level says. on: rescale() after the scale has changed,
      keep(scale) for the next visit, lower() when this level is too much for the machine, thin() when there should be less in the picture right now, and then less again,
      higher() when it could do with more, from the next visit on. tried: this visit is to show whether it can, and settle() says that it does.
      warn(): it is far too slow, and somebody has chosen the level, see hold(). */
  constructor(q, scale, on, tried = false) {
    Object.assign(this, { q, scale, on });
    Object.assign(this, { proves: tried, starts: 15, fits: 0, spare: 0 }); // judgements to sit out, those for and against this level, and for and against the next one up
    this.most = 1; // how far up the scale may go: as many pixels as the screen has
    this.every = 1; // 2: every second picture that the screen could show
    // ms between two that the screen could show: taken for 60 a second at least, until it is clear that this one shows fewer, as some do to save power
    Object.assign(this, { screen: 16.7, slowest: 16.7, gaps: [], seen: 0, drawn: 0 });
    Object.assign(this, { times: [], span: 0 }); // pictures since the last judgement
    Object.assign(this, { rest: 6, good: 0, bad: 0, hard: 0 }); // judgements to sit out, and good and bad ones in a row
    // good ones before the next step up, how large it is, where the last one came from, what share of the pictures was late there, and where the way down began
    Object.assign(this, { wait: 6, step: 1.16, tried: 0, before: 0, from: null });
    Object.assign(this, { calm: 3, trial: 0, miss: 0 }); // the same for every picture the screen could show, instead of every second
    Object.assign(this, { last: [], least: q.least || 0.67 }); // up to eight judgements at this scale, and how far down it may go
    Object.assign(this, { doubt: 0, doubts: 40 }); // judgements during which it is not our own code after all, see OWN, and how many the last time
    Object.assign(this, { tired: -4, heavy: 0 }); // slow ones in a row: for a phone, see cools(), and for less in the picture. The first seconds are slow for other reasons
  }

  /** Somebody has chosen this level, and gets all that belongs to it, however slowly: neither fewer pixels nor less in the picture. on: false when it is ours to find again. */
  hold(on) {
    Object.assign(this, { held: on, from: null, check: null, tried: 0 });
    if (on && this.scale < 1) this.rescale(1);
  }
  /** How far up it may go now: the window has another size. */
  upTo(most) {
    this.most = Math.max(1, most);
    this.scale = Math.min(this.scale, this.most);
  }
  /** For each picture that the screen could show: is this one drawn? */
  due(now) {
    const gap = now - this.seen;
    this.seen = now;
    if (gap > 0 && gap < 1000 && this.gaps.push(gap) > 500) this.gaps.shift();
    if (this.every > 1 && now - this.drawn < (this.every - 0.5) * this.screen) return false;
    this.drawn = now;
    return true;
  }

  /** ms: since the last picture was drawn, page: how many of them our own code takes, drives: they are at the wheel, dots: how many the card takes for what is worked out for every pixel once the street stands (picture/timer.js), 0 where nobody knows.
      Judged every 0.7 s by all but the slowest tenth, so that a hitch costs nothing. */
  adapt(ms, page = 0, drives = true, dots = 0) {
    if (ms > 1000) return this.forget();
    this.times.push(ms);
    if ((this.span += ms) < 700) return;
    const t = this.times.sort((a, b) => a - b), n = Math.ceil(t.length * 0.9), mean = t.slice(0, n).reduce((a, b) => a + b, 0) / n;
    this.times = [];
    this.span = 0;
    if (this.gaps.length > 40) {
      const beat = rhythm(this.gaps);
      if (this.every > 1 && !this.q.slow && beat > this.screen * 1.4) this.every = 1; // another screen, or it misses every second one by itself
      if (beat < 17.5) this.slowest = 16.7;
      this.screen = Math.min(beat, this.slowest);
    }
    if (this.q.slow) this.cools(mean);
    // ten seconds more of this than of anything better, with all that was tried meanwhile, and the next visit is too far away: people leave. After that
    // twice as long, to see what it did. An even 30 a second is 33 ms, and one that now makes it and now misses it is at 40 or so and never slow for long
    this.heavy += this.held ? -this.heavy : mean > 38 ? 1 : this.heavy > 0 ? -1 : 0;
    // and half the width and height is better than ten pictures a second, see coarser()
    if (this.heavy === 15) this.on.thin?.(), (this.heavy = -15), (this.least = Math.min(this.least, 0.5)), this.gives();
    if (this.check) this.recheck(mean);
    if (this.rest-- > 0) return;
    if (this.last.push(mean) > 8) this.last.shift();
    // twenty seconds more of this than of anything better: next time with less in it
    this.hard = Math.max(0, this.hard + (mean > (this.q.slow ? 50 : 40) ? 1 : -1));
    if (this.hard === 30) this.held ? this.on.warn?.() : this.on.lower(), (this.proves = false), (this.spare = NaN);
    const late = t.filter((x) => x > this.screen * this.every * 1.4).length / t.length;
    if (drives && !this.held) this.weigh(mean, late, page); // a cab that stands behind the menu says little about a street that goes by
    if (this.turns(late)) return;
    this.own = !!this.q.slow && page > mean * OWN && --this.doubt < 0;
    if (this.own && this.scale < 0.79 && this.last.length === 8) {
      // so it gets back what it gave up for nothing, if that is what it was
      const was = this.last.reduce((a, b) => a + b, 0) / 8, { scale } = this;
      this.rescale(0.8);
      return void Object.assign(this, { check: { scale, mean: was, sum: 0, n: 0, own: true }, from: null, tried: 0, rest: 12 });
    }
    // The card waits for our own code, and pixels cost next to nothing. On 26 Dec 2026 a third of all strong computers had fewer than they could, some for good: the way down had gained them nothing, and the way up was
    // taken for the reason when the next street was a fuller one. Our own time alone does not prove it, as a card that is behind can hold that up too: what the pixels cost has to be little as well, also if there were all of them. Nor does this go for phones, where both get hot together.
    // And it has to be half of the time at least: a laptop with an Intel UHD kept a sixth more pixels than it was asked for at 120 ms a picture, 24 of them our own, as its card is slow with the street and not with what `dots` measures
    const waits = !this.q.slow && dots > 0 && page > Math.max(mean * 0.5, Math.min(mean * 0.7, this.goal(1) * 0.8)) && dots < mean * 0.1 * Math.min(1, this.scale) ** 2;
    // finer than the level asks for only while hardly any picture comes late, and no step up may make more of them late than before
    if (!waits && (mean > this.goal(this.scale) || late > (this.scale > 1 ? 0.07 : this.tried ? this.before + 0.07 : 1))) this.coarser(mean);
    else this.finer(mean, late, waits);
  }
  /** Is this level the right one? Only the next visit gets another: to change all that stands in the streets takes as long as to load the page. */
  weigh(mean, late, page) {
    const { scale } = this, usual = Math.max(18.7, this.goal(0.7));
    if (this.proves) {
      // the better picture must not cost what the lesser one had: half a minute more of that than of anything else and it goes back, a minute more of the other and it stays
      if (this.starts-- > 0) return;
      // on a fast screen every second picture is what the lesser one had too, if it is our own code that cannot do more
      // and a phone an even 30, as below
      this.fits += mean < (this.q.slow ? this.goal(1) : usual * 1.15) && scale >= (this.q.full || 0.8) && (this.every === 1 || this.q.slow || page > this.screen * 0.7) ? 1 : -1;
      if (this.fits === -40) this.gives();
      if (this.fits === 85) this.on.settle?.(), (this.proves = false);
      return;
    }
    // Two minutes of this, and each moment of anything else takes back two. As quick as the screen, or 60 a second, and still that with every pixel there is, or with so many more than the level asks for that they take half as long again.
    // Where our own code takes most of the time more to draw is more for that as well. A phone held to 30 (see cools) never shows what it could do: there it is four minutes of an even 30 with every pixel. On 26 Dec 2026
    // that was so for a third of the phones on the lowest level, put there for two weeks by one bad street
    const quick = (this.q.slow && this.every > 1 ? mean < this.screen * this.every * 1.07 : mean <= usual) && late < 0.07 && page < 12, more = scale >= this.most - 0.01 || (scale ** 1.5 * 16.7) / mean > 1.4;
    this.spare = Math.max(0, this.spare + (quick && more ? 1 : -2));
    if (this.spare === (this.q.slow ? 340 : 170)) this.on.higher?.(), (this.spare = NaN);
  }
  /** Too much after all: back to the level before, and no more trying today. */
  gives() {
    if (this.proves) this.on.lower();
    this.proves = false;
    this.spare = NaN;
  }
  /** Nothing was drawn for a while, or nobody looked. */
  forget() {
    this.times.length = this.gaps.length = this.span = 0;
  }

  /** Whether there is a choice between all that a fast screen takes and every second one: only where time is worth pixels. */
  get choice() {
    return this.q.sharp && even(this.screen) > 1 && (this.every > 1 || this.scale !== 1 || this.most > 1);
  }
  /** A fast screen gets every picture it takes, if the machine can. If not, every second one looks smoother than now one and now the other,
      and leaves more time for each. True: enough for this time. */
  turns(late) {
    if (this.every > 1 || !this.choice) return false;
    const calm = () => {
      Object.assign(this, { every: even(this.screen), calm: Math.min(640, this.calm * 2), trial: 0, miss: 0, good: 0, bad: 0, tried: 0 });
      return true;
    };
    if (late < 0.15) {
      this.miss = 0;
      return this.trial > 0 && this.trial-- > 0;
    }
    if (this.trial) return calm();
    if (this.scale > 1) return false; // that comes first
    return ++this.miss < 3 || calm();
  }

  /** A phone that draws as fast as it can does not keep that up. On 24 Dec 2026 iPhones went from 60 pictures a second to between 15 and 25 within a
      minute, wherever they were, most likely from the heat, and those that never show more than 30 kept their 30 for the whole shift. So at the first
      sign of it an even 30 or so until the page closes, which leaves time to rest in between. To begin with 30 did them no more good: half of the iPhones tried it that night. */
  cools(mean) {
    const n = Math.floor(34 / this.screen);
    if (this.every === 1) {
      this.tired = mean > 19 ? this.tired + 1 : 0;
      if (n > 1 && this.tired === 4) Object.assign(this, { every: n, good: 0, bad: 0, tried: 0 });
      return;
    }
    this.every = Math.max(2, n); // the screen may have been taken for a slower one
  }

  /** Milliseconds a picture may take. Down to four fifths nobody misses the pixels, so there the aim is 70 pictures a second, or all that
      the screen can show; below that, 54. */
  goal(scale) {
    const beat = this.screen * this.every * 1.12;
    if (this.q.slow) return Math.max(this.q.slow, this.every > 1 ? beat : 0);
    return this.choice ? beat : Math.max(beat, scale > 0.8 ? 14.5 : 18.6);
  }
  rescale(scale) {
    Object.assign(this, { scale, good: 0, bad: 0, rest: 1, last: [] });
    this.on.rescale();
  }
  coarser(mean) {
    this.good = 0;
    if (this.held && this.scale <= 1) return;
    if (++this.bad < 2) return;
    const back = this.tried || (this.scale > 1 && Math.max(1, this.scale / 1.16));
    if (back) {
      // the last step up was too much, or the streets have become fuller since
      this.wait = Math.min(this.q.slow ? 40 : back < 1 ? 160 : 640, this.wait * 2);
      this.step = 1.08;
      this.tried = 0;
      return this.rescale(back);
    }
    const usual = this.last.reduce((a, b) => a + b, 0) / this.last.length; // one alone says little: from one street to the next it can be half or double
    if (!this.from) this.from = { scale: this.scale, mean: usual };
    else if (!this.sure && !this.from.judged && this.scale < this.from.scale * 0.85 && this.last.length === 8) {
      this.from.judged = true;
      if (usual > this.from.mean * 0.95) {
        // it is not the picture that holds things up, or so it seems
        this.check = { scale: this.scale, mean: usual, sum: 0, n: 0 };
        this.rescale(this.from.scale);
        this.from = null;
        this.rest = 90;
        this.slowest = 40;
        return;
      }
    }
    // less than two thirds only where that is still far too slow
    const goal = this.goal(this.scale), least = this.scale > 0.8 || this.own ? Math.min(this.scale, 0.8) : mean > goal * 1.4 ? this.least : this.q.least || 0.67, step = Math.min(0.95, Math.max(0.8, Math.sqrt(goal / mean)));
    const next = Math.max(least, this.scale * step);
    if (next < this.scale - 0.01) this.rescale(next);
  }
  /** Back at all the pixels, because fewer did not help. But a street that fills up, or a phone that gets hot, looks just the same: on 24 Dec 2026 14 of 16
      slow machines took a fifth longer or more for a picture with all the pixels than with fewer. So: is it as fast as it was before? */
  recheck(mean) {
    const c = this.check;
    if (++c.n < 3) return; // the first ones after a change are slow anyway
    c.sum += mean;
    if (c.n < 8) return;
    this.check = null;
    if (c.sum / 6 < c.mean * 1.1) return;
    Object.assign(this, c.own ? { doubt: (this.doubts *= 2) } : { sure: true, slowest: 16.7 });
    this.rescale(c.scale);
  }
  /** waits: the card does, so all that the level says can be had at once. */
  finer(mean, late, waits) {
    this.bad = 0;
    if (waits && this.scale < 1) return void (this.last.length > 2 && (Object.assign(this, { from: null, check: null, tried: 0 }), this.rescale(1)));
    if (++this.good === 6) {
      if (this.q.slow && this.tried) this.wait = Math.max(6, this.wait / 2); // that went well
      this.tried = 0;
      this.from = null;
      if (!this.held) this.on.keep(this.scale); // the next visit starts from here
    }
    if (this.every > 1 && !this.q.slow && this.scale >= 1 && this.good >= this.calm) return (this.every = 1), (this.trial = 2);
    const was = this.scale, sharp = this.q.sharp;
    let up = was * (sharp ? this.step : 1.08);
    for (const to of [1, this.most]) if (was < to && up > to * (sharp ? 0.96 : 1)) up = to;
    if (was >= this.most || this.good < this.wait || mean > this.goal(up) * 0.93 || (up > 1 && late > 0.05)) return;
    this.rescale(up);
    this.tried = was;
    this.before = late;
  }
}
