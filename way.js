import { gcKm, circle } from './geo.js';
// The way a plane really flew, as a short text: steps of a thousandth of a degree in letters, digits, "-" and "_". A "." stands before a point
// when nobody heard the plane on the stretch before it. A point is [lat, lon, 1 when unheard]; longitudes run on past 180 where the way does.
const C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', V = new Map([...C].map((c, i) => [c, i]));
export function packWay(P) {
  let s = '', a = 0, b = 0; const put = (n) => { n = n < 0 ? -2 * n - 1 : 2 * n; while (n > 31) { s += C[32 + n % 32]; n = Math.floor(n / 32); } s += C[n]; };
  (P || []).forEach((p) => { const la = Math.round(p[0] * 1000), lo = Math.round(p[1] * 1000); let d = lo - b; d -= 360000 * Math.round(d / 360000); if (p[2]) s += '.'; put(la - a); put(d); a = la; b += d; }); return s;
}
export function unpackWay(s) {
  const out = []; let i = 0, a = 0, b = 0; s = String(s || '');
  const get = () => { let n = 0, k = 1; while (i < s.length) { const v = V.get(s[i++]); if (v === undefined) return NaN; n += (v % 32) * k; k *= 32; if (v < 32) return n % 2 ? -(n + 1) / 2 : n / 2; } return NaN; }; // (a text cut short: the points before the cut)
  while (i < s.length) { const gap = s[i] === '.'; if (gap) i++; a += get(); b += get(); if (!Number.isFinite(a + b)) break; out.push(gap ? [a / 1000, b / 1000, 1] : [a / 1000, b / 1000]); } return out;
}
// the same points ready to be drawn: a long stretch that nobody heard follows the direct way, and the corners that thinning the way has left are rounded
// over a few kilometres (an aircraft turns in a bow, not on a point)
const near360 = (x, at) => x + 360 * Math.round((at - x) / 360), mix = (a, b, t) => a + (b - a) * t;
export function fillWay(P) {
  const Q = []; P.forEach((p, i) => { const a = P[i - 1], km = a ? gcKm(a[0], a[1], p[0], p[1]) : 0; if (p[2] && km > 250) { const at = circle(a[0], a[1], p[0], p[1]), n = Math.min(64, Math.ceil(km / 110)); for (let j = 1; j < n; j++) Q.push([...at(j / n), 1]); } Q.push(p); }); if (Q.length === 1) Q.push(Q[0]);
  for (let i = Q.length - 2; i > 0; i--) { const a = Q[i - 1], b = Q[i], c = Q[i + 1]; if (b[2] || c[2]) continue; const u = gcKm(a[0], a[1], b[0], b[1]), v = gcKm(b[0], b[1], c[0], c[1]), r = Math.min(16, u * 0.42, v * 0.42); if (r < 1.5) continue;
    const f = 1 - r / u, h = r / v, p = [mix(a[0], b[0], f), mix(a[1], near360(b[1], a[1]), f)], q = [mix(b[0], c[0], h), mix(b[1], near360(c[1], b[1]), h)], m = [0.25 * p[0] + 0.5 * b[0] + 0.25 * q[0], 0.25 * near360(p[1], b[1]) + 0.5 * b[1] + 0.25 * near360(q[1], b[1])]; Q.splice(i, 1, p, m, q); }
  return Q;
}
