// Grounded: where a place is on the map. One flat map of the whole world (Web Mercator, the projection street maps and their tiles use,
// so a map tile of zoom z is a square of 128 / 2^z units). x runs east from the Greenwich meridian, y north from the equator; in the
// 3D scene z is -y. The world is 128 units around and has no edge: x and x + 128 are the same place.
// At 43 degrees north one unit is 230 km; elsewhere kmAt() says.
export const W = 128, HALF = 64, K = HALF / Math.PI, EARTH = 6371, RAD = Math.PI / 180, TOP = 85.05;
export const lonNear = (lon) => ((lon + 540) % 360 + 360) % 360 - 180;
export const placeLL = (lat, lon) => { const l = Math.min(TOP, Math.max(-TOP, lat)) * RAD; return [lonNear(lon) / 180 * HALF, K * Math.asinh(Math.tan(l))]; };
export const unplaceXY = (x, y) => [Math.atan(Math.sinh(y / K)) / RAD, lonNear(x / HALF * 180)];
export const kmAt = (lat) => EARTH * Math.cos(lat * RAD) / K; // kilometres in one unit, at a latitude
export const kmY = (y) => EARTH / (K * Math.cosh(y / K)); //      the same, from the map's own y
export const near = (x, at) => x + W * Math.round((at - x) / W); // the copy of x closest to `at`
export const gcKm = (a, b, c, d) => { const h = Math.sin((c - a) * RAD / 2) ** 2 + Math.cos(a * RAD) * Math.cos(c * RAD) * Math.sin((d - b) * RAD / 2) ** 2; return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h))); };
// how far apart two points of the map really are
export const kmXY = (x0, y0, x1, y1) => { const a = unplaceXY(x0, y0), b = unplaceXY(x1, y1); return gcKm(a[0], a[1], b[0], b[1]); };
// the great circle between two places: at(f) -> [lat, lon]
export function circle(la0, lo0, la1, lo1) {
  const v = (la, lo) => [Math.cos(la * RAD) * Math.cos(lo * RAD), Math.cos(la * RAD) * Math.sin(lo * RAD), Math.sin(la * RAD)], a = v(la0, lo0), b = v(la1, lo1), om = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))), so = Math.sin(om);
  const at = (f) => { const p = om > 1e-6 && so > 1e-9 ? Math.sin((1 - f) * om) / so : 1 - f, q = om > 1e-6 && so > 1e-9 ? Math.sin(f * om) / so : f, x = p * a[0] + q * b[0], y = p * a[1] + q * b[1], z = p * a[2] + q * b[2]; return [Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD]; }; at.km = om * EARTH; return at;
}
// the same line on the map: n points, x running on without a jump where it crosses the date line
export function arc(la0, lo0, la1, lo1, n, out = new Float32Array(n * 2)) { const at = circle(la0, lo0, la1, lo1); let px = null; for (let i = 0; i < n; i++) { const [la, lo] = at(i / (n - 1)); let [x, y] = placeLL(la, lo); if (px != null) x = near(x, px); px = x; out[i * 2] = x; out[i * 2 + 1] = y; } return out; }

// ---- the projection before this one (an Albers map of the United States): some stored pictures and tracks are still laid out on it
const p1 = 29.5 * RAD, p2 = 45.5 * RAD, p0 = 37.5 * RAD, l0 = -96 * RAD, n = (Math.sin(p1) + Math.sin(p2)) / 2, C = Math.cos(p1) ** 2 + 2 * n * Math.sin(p1), rho0 = Math.sqrt(C - 2 * n * Math.sin(p0)) / n, KO = 27.7, C0 = [39.5, -97.5], R0 = 0.44, TURN = 0.3, sC = Math.sin(C0[0] * RAD), cC = Math.cos(C0[0] * RAD), sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const project = (lat, lon) => { const rho = Math.sqrt(Math.max(0, C - 2 * n * Math.sin(lat * RAD))) / n, th = n * (lon * RAD - l0); return [KO * rho * Math.sin(th), KO * (rho0 - rho * Math.cos(th))]; };
const unproject = (x, y) => { const xs = x / KO, ys = y / KO, rho = Math.hypot(xs, rho0 - ys), th = Math.atan2(xs, rho0 - ys); return [Math.asin(Math.min(1, Math.max(-1, (C - (rho * n) ** 2) / (2 * n)))) / RAD, (l0 + th / n) / RAD]; };
export function oldPlace(lat, lon) {
  const sp = Math.sin(lat * RAD), cp = Math.cos(lat * RAD), dl = (lon - C0[1]) * RAD, d = Math.acos(Math.max(-1, Math.min(1, sC * sp + cC * cp * Math.cos(dl)))); if (d <= R0) return project(lat, lon);
  const b = Math.atan2(Math.sin(dl) * cp, cC * sp - sC * cp * Math.cos(dl)), sq = sC * Math.cos(R0) + cC * Math.sin(R0) * Math.cos(b), qlat = Math.asin(sq), qlon = C0[1] * RAD + Math.atan2(Math.sin(b) * Math.sin(R0) * cC, Math.cos(R0) - sC * sq), cq = Math.cos(qlat);
  const dq = lon * RAD - qlon, a = Math.atan2(Math.sin(dq) * cp, cq * sp - sq * cp * Math.cos(dq)), lean = n * (qlon - l0), e = d - R0, r = a - lean * (1 - sm(e / TURN)), [qx, qy] = project(qlat / RAD, qlon / RAD); return [qx + KO * e * Math.sin(r), qy + KO * e * Math.cos(r)];
}
export function oldLL(x, y) { // its inverse, by Newton's method
  let [la, lo] = unproject(x, y); la = Math.min(85, Math.max(-60, la));
  for (let i = 0; i < 12; i++) { const [px, py] = oldPlace(la, lo), ex = x - px, ey = y - py; if (ex * ex + ey * ey < 1e-12) break; const h = 1e-3, [ax, ay] = oldPlace(la + h, lo), [bx, by] = oldPlace(la, lo + h), j11 = (ax - px) / h, j21 = (ay - py) / h, j12 = (bx - px) / h, j22 = (by - py) / h, det = j11 * j22 - j12 * j21; if (!det) break;
    let dla = (ex * j22 - ey * j12) / det, dlo = (ey * j11 - ex * j21) / det; const m = Math.max(Math.abs(dla), Math.abs(dlo)) / 8; if (m > 1) { dla /= m; dlo /= m; } la = Math.min(89, Math.max(-80, la + dla)); lo += dlo; }
  return [la, lonNear(lo)];
}
// a whole picture or day of old points at once: worked out exactly on a grid and read between its lines. -> (x, y) => [x, y] on this map
export function fromOld(b, nx = 160, ny = 110) { // b: { x0, x1, y0, y1 } in the old units
  const g = new Float64Array((nx + 1) * (ny + 1) * 2); for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const [la, lo] = oldLL(b.x0 + (b.x1 - b.x0) * i / nx, b.y0 + (b.y1 - b.y0) * j / ny), [x, y] = placeLL(la, lo), q = (j * (nx + 1) + i) * 2; g[q] = near(x, -34); g[q + 1] = y; }
  return (x, y) => { const u = Math.min(nx - 1e-6, Math.max(0, (x - b.x0) / (b.x1 - b.x0) * nx)), v = Math.min(ny - 1e-6, Math.max(0, (y - b.y0) / (b.y1 - b.y0) * ny)), i = u | 0, j = v | 0, s = u - i, t = v - j, q = (j * (nx + 1) + i) * 2, r = q + (nx + 1) * 2, f = (k) => (g[q + k] * (1 - s) + g[q + 2 + k] * s) * (1 - t) + (g[r + k] * (1 - s) + g[r + 2 + k] * s) * t; return [f(0), f(1)]; };
}

// the smoothest way from one view to another (van Wijk and Nuij): over a long way it draws back, travels and comes in again, and always
// looks equally fast. w0, w1: how much is in view at either end; d: how far apart they are, in the same units. Gives the path's length S
// and at(s) = [share of the way done, how much is in view]
export function voyage(w0, w1, d, R = 1.25) {
  if (d < 1e-6 * Math.min(w0, w1)) { const r = Math.log(w1 / w0) / R, S = Math.abs(r), g = Math.sign(r) * R; return { S, at: (s) => [S ? s / S : 1, w0 * Math.exp(g * s)] }; }
  const r2 = R * R, b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d * d) / (2 * w0 * r2 * d), b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d * d) / (2 * w1 * r2 * d), a = -Math.asinh(b0), S = (-Math.asinh(b1) - a) / R, c = Math.cosh(a), h = Math.sinh(a);
  return { S, at: (s) => [w0 / r2 * (c * Math.tanh(R * s + a) - h) / d, w0 * c / Math.cosh(R * s + a)] };
}
