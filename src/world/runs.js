// One shape in many parts, of which only those are drawn that are in the picture. As a mesh each, every one of them would cost what a mesh costs: three.js looks up its material, its lights and its place
// before it draws, and for some phones all of that together is most of a picture's time. Here that happens once, and then the card is told part by part.
import * as THREE from 'three';

const ball = new THREE.Sphere();
export class Runs extends THREE.Mesh {
  static from = { x: 0, z: 0 }; // where the cab is
  /** parts: [first corner in the index, how many, x, y, z and radius of what holds it] for each, in the order they have in the index. And if it has the same with fewer triangles, a list of those: [first corner, how many, metres from the cab beyond which they will do], the coarsest last. reach(): metres from the cab up to which they are drawn, if not all of them are. */
  constructor(geometry, material, parts, reach = () => undefined) {
    super(geometry, material);
    const { array } = geometry.index;
    Object.assign(this, { parts, reach });
    this.bytes = array.BYTES_PER_ELEMENT; // the index itself may be the card's alone by the time it is drawn
    this.runs = this.held = [0, geometry.index.count];
    const all = (geometry.boundingSphere = new THREE.Sphere().makeEmpty());
    for (const [, , x, y, z, r] of parts) all.union(ball.set(ball.center.set(x, y, z), r));
  }
  /** three.js asks this before it draws, for the picture and then for each of its shadows. What is wanted for the picture waits meanwhile in `held`. */
  intersectsFrustum(sight) {
    const runs = [], reach = this.reach() ?? Infinity, { x: X, z: Z } = Runs.from;
    for (const part of this.parts) {
      const [, , x, y, z, r, rough] = part;
      ball.set(ball.center.set(x, y, z), r).applyMatrix4(this.matrixWorld);
      const far = Math.hypot(ball.center.x - X, ball.center.z - Z) - r;
      if (far > reach || !sight.intersectsSphere(ball)) continue;
      const k = runs.length, [from, n] = rough?.findLast(([, , beyond]) => far > beyond) ?? part;
      if (k && runs[k - 2] + runs[k - 1] === from) runs[k - 1] += n; // side by side: in one go
      else runs.push(from, n);
    }
    if (!runs.length) return false;
    this.held = this.runs;
    this.runs = runs;
    return true;
  }
  onBeforeRender() { this.geometry.setDrawRange(this.runs[0], this.runs[1]); }
  /** All is set for the first of them: the others need nothing else. */
  onAfterRender(renderer) {
    const { runs, bytes } = this, gl = renderer.getContext(), type = bytes === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    for (let k = 2; k < runs.length; k += 2) gl.drawElements(gl.TRIANGLES, runs[k + 1], type, runs[k] * bytes), (renderer.info.render.triangles += runs[k + 1] / 3);
  }
  onBeforeShadow() { this.onBeforeRender(); }
  onAfterShadow(renderer) {
    this.onAfterRender(renderer);
    this.runs = this.held;
  }
}
