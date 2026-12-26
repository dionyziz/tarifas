/** Which triangles of a shape hide something from an eye: as few as cover `share` of all that they cover together, the largest first. Rounded edges and small parts are most of the triangles and hide next to nothing.
    p: corners, i: index, eye: [x, y, z]. Returns a shorter index. */
export function cover(p, i, eye, share) {
  const n = i.length / 3, size = new Float32Array(n), a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  let all = 0;
  for (let k = 0; k < n; k++) {
    for (let q = 0; q < 3; q++) (a[q] = p[i[k * 3] * 3 + q] - eye[q]), (b[q] = p[i[k * 3 + 1] * 3 + q] - eye[q]), (c[q] = p[i[k * 3 + 2] * 3 + q] - eye[q]);
    // how much of the view it takes up (van Oosterom and Strackee): the volume that it spans with the eye, over what the three distances say
    const A = Math.hypot(...a), B = Math.hypot(...b), C = Math.hypot(...c), dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const six = a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    all += size[k] = Math.abs(Math.atan2(Math.abs(six), A * B * C + dot(a, b) * C + dot(a, c) * B + dot(b, c) * A)) || 0;
  }
  const order = Uint32Array.from(size, (_, k) => k).sort((u, v) => size[v] - size[u]), out = [];
  for (let k = 0, got = 0; k < n && got < all * share; k++) (got += size[order[k]]), out.push(i[order[k] * 3], i[order[k] * 3 + 1], i[order[k] * 3 + 2]);
  return Uint32Array.from(out);
}
