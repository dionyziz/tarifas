// Street shadows are drawn in three rings around the player: up to 26, 110 and 420 metres. Drawing everything into each
// of them is the dearest part of a picture, so whatever cannot reach a ring stays out of it.
import * as THREE from 'three';

export const CLOSE = 1, MIDDLE = 2, WIDE = 4;
let now = CLOSE | MIDDLE | WIDE;
const waiting = [];
/** f is called before each ring is drawn. By then it is settled what the picture itself will show. */
export const beforeRings = (f) => void waiting.push(f);

export function watchRings(csm) {
  csm.lights.forEach(({ shadow }, i) => {
    thrifty(shadow);
    const set = shadow.updateMatrices; // the renderer calls this right before it walks through the scene for one ring
    shadow.updateMatrices = function (...a) {
      now = 1 << i;
      for (const f of waiting) f();
      return set.apply(this, a);
    };
  });
}

/** Lets a mesh cast its shadow into these rings only. */
export function casts(mesh, rings) {
  return Object.defineProperty(mesh, 'castShadow', { get: () => (rings & now) !== 0, set() {}, configurable: true, enumerable: true });
}

/** With the depths that a shadow is read from, three.js draws a picture of four bytes to a dot, which nobody looks at. It cannot do without one, but one byte is enough:
    on a phone that is 3 MB less for each of its four shadows, to keep and to write. This is called once the picture is there and before anything is drawn into it. */
export function thrifty(shadow) {
  const set = shadow.updateMatrices;
  shadow.updateMatrices = function (...a) {
    this.map.texture.format = THREE.RedFormat;
    return set.apply(this, a);
  };
}
