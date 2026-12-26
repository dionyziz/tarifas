// How long the graphics card itself takes, where the browser says so: Chrome and its relatives on most computers. The time from one picture to the next never does, and neither does our own.
// Asked only now and then, and read a few pictures later, when the card has got that far: nobody waits for it.
const EVERY = 8; // pictures

export class Timer {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.ms = { all: 0, dots: 0 }; // 0: not known
    this.n = 0;
    this.open = null;
    this.asked = [];
  }
  /** what: 'all' of a picture, with every pause in which the card waits for us, or its 'dots': what is worked out for every pixel once the street stands. Only one of them can be asked at a time, so they take turns. */
  from(what) {
    if (!this.ext || this.open || this.asked.length > 3) return;
    if (what === 'all') this.n++;
    if (this.n % EVERY || (this.n / EVERY) % 2 !== (what === 'all' ? 0 : 1)) return;
    const q = this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.open = { q, what };
  }
  to(what) {
    if (this.open?.what !== what) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.asked.push(this.open);
    this.open = null;
  }
  /** What has come back since. */
  read() {
    const { gl, ext, asked, ms } = this;
    if (!asked.length || !gl.getQueryParameter(asked[0].q, gl.QUERY_RESULT_AVAILABLE)) return;
    const { q, what } = asked.shift(), t = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6, broken = gl.getParameter(ext.GPU_DISJOINT_EXT); // the card has changed its speed, or was away, in between
    gl.deleteQuery(q);
    if (!broken && t > 0 && t < 500) ms[what] += (t - ms[what]) * (ms[what] ? 0.25 : 1);
  }
}
