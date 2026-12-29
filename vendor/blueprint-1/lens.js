// Where a drawing is looked at from. A camera that draws back while its angle closes sees less and less perspective, until
// there is none: that is how a drawing is made. An ordinary camera would have to stand endlessly far away for it, and the
// numbers of a graphics chip do not reach that far. Here everything is counted from the middle of what is looked at, and of
// the camera's distance only its inverse is used, which simply becomes nought.
//   yaw, pitch: radians, from which side; at: [x, y, z], what is in the middle; bend: 1 / metres to the camera, 0 without any perspective;
//   scale: [x, y], how much of the picture (2 from edge to edge) a metre takes there; shift: [x, y], where in the picture that is;
//   near, far: metres before and behind it that are drawn; layer: [from, to], which part of all the depth there is it gets: of
//   several drawings on one sheet the one with the smaller numbers hides the others
export function lens({ yaw, pitch, at, bend = 0, scale, shift = [0, 0], near = 6, far = 8, layer: [from, to] = [0, 1] }) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), k = bend, [sx, sY] = scale, [cx, cY] = shift;
  const d = [sy * cp, sp, cy * cp], r = [cy, 0, -sy], u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]], dot = (a) => a[0] * at[0] + a[1] * at[1] + a[2] * at[2];
  const n = Math.min(near, k > 0 ? 0.96 / k : near), a = -(2 - k * (n - far)) / (n + far), b = -(1 - k * n) - a * n, w0 = 1 + k * dot(d), see = new Float64Array(16);
  // (rows: across, up, how deep, and what everything is divided by; a store of numbers for the chip goes column by column)
  const part = to - from, up = from + to - 1, A = a * part - k * up, B = b * part + up;
  const rows = [r.map((v, i) => sx * v - cx * k * d[i]), u.map((v, i) => sY * v - cY * k * d[i]), d.map((v) => A * v), d.map((v) => -k * v)], last = [-sx * dot(r) + cx * w0, -sY * dot(u) + cY * w0, B - A * dot(d), w0];
  for (let i = 0; i < 4; i++) { for (let j = 0; j < 3; j++) see[j * 4 + i] = rows[i][j]; see[12 + i] = last[i]; }
  return { see, eye: [d[0] + k * at[0], d[1] + k * at[1], d[2] + k * at[2], k], deep: [A, B, k], right: r, up: u, to: d, near: n, far };
}
// a point as it is seen: [across, up] in the picture, -1 to 1
export const seen = ({ see: m }, [x, y, z]) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]; };
// A camera of three.js, put where the lens looks from, for whatever is painted: gloss, reflections and fog ask where the eye is,
// and with the matrix of the lens alone (`see`) it is nowhere. look: what lens() was given. Without any perspective a camera would
// have to stand endlessly far away; it goes no further than 4000 units, from where it sees the same to a third of a pixel.
export function stand(camera, { yaw, pitch, at, bend = 0, scale: [sx, sy], shift: [x, y] = [0, 0], near = 6, far = 8 }) {
  const { right: r, up: u, to: d } = lens({ yaw, pitch, at, scale: [sx, sy] }), k = Math.max(bend, 1 / 4000), away = 1 / k, e = at.map((v, i) => v + d[i] * away), n = Math.max(away - near, away * 0.04), f = away + far;
  camera.matrix.set(r[0], u[0], d[0], e[0], r[1], u[1], d[1], e[1], r[2], u[2], d[2], e[2], 0, 0, 0, 1).decompose(camera.position, camera.quaternion, camera.scale); camera.near = n; camera.far = f;
  camera.projectionMatrix.set(sx * away, 0, -x, 0, 0, sy * away, -y, 0, 0, 0, -(f + n) / (f - n), (-2 * f * n) / (f - n), 0, 0, -1, 0); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); camera.updateMatrixWorld(true); return camera;
}
