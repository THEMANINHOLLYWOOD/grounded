// Grounded: what a seat costs from a city, and where the rings put each place. The fares are averages of a whole season (tools/fares.mjs:
// US Department of Transportation), one way, on the airline that was cheapest on that route: a guide to what is cheap, never today's price.
import { gcKm } from './geo.js';
const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const cityAt = (F, code) => F.cities.findIndex((c) => c[1].split(' ').includes(code));
// the season a day belongs to: the same three months in the newest year there is
export const seasonOf = (F, day) => { const q = Math.ceil(+day.slice(5, 7) / 3); let k = F.q.length - 1; F.q.forEach((s, i) => { if (+s.slice(5) === q) k = i; }); return k; };
export const saySeason = (F, k) => { const [y, q] = F.q[k].split('-'); return `${['January to March', 'April to June', 'July to September', 'October to December'][q - 1]} ${y}`; };
export function bearing(a, b) { const y = Math.sin((b[1] - a[1]) * RAD) * Math.cos(b[0] * RAD), x = Math.cos(a[0] * RAD) * Math.sin(b[0] * RAD) - Math.sin(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.cos((b[1] - a[1]) * RAD); return Math.atan2(y, x); }
// everywhere there is a fare to, cheapest first. `where(code)` gives an airport's [lat, lon]
export function reach(F, code, day, where) {
  const i = cityAt(F, code), A = where(code), k = seasonOf(F, day); if (i < 0 || !A) return []; const L = [];
  for (const p of F.pairs) { if (p[0] !== i && p[1] !== i) continue; const low = p[2 + k * 3], avg = p[3 + k * 3]; if (!low) continue; const [name, ports] = F.cities[p[0] === i ? p[1] : p[0]], to = ports.split(' ').find((c) => where(c)); if (!to) continue; const B = where(to), km = gcKm(A[0], A[1], B[0], B[1]); if (km < 60) continue; L.push({ name, code: to, low, avg, al: p[4 + k * 3], km, dir: bearing(A, B), at: B }); }
  return L.sort((a, b) => a.low - b.low);
}
// the scale of the rings: from a little under the cheapest to where all but the dearest few are in
export function scale(L) { if (!L.length) return null; const p0 = Math.floor((L[0].low - 1) / 50) * 50, p1 = Math.max(p0 + 100, Math.ceil(L[Math.floor((L.length - 1) * 0.92)].low / 50) * 50), step = p1 - p0 > 300 ? 100 : 50, rings = []; for (let p = p0 + step; p <= p1; p += step) rings.push(p); return { p0, p1, rings, r: (p) => 0.16 + 0.84 * (p - p0) / (p1 - p0), p: (r) => clamp(p0 + (r - 0.16) / 0.84 * (p1 - p0), p0, p1) }; }
// where home stands in a box, and how long the longest price may be, so that everything is as large as it can be: from a coast all of it lies to one side
export function fit(L, S, w, h, m = 26) {
  let best = { x: w / 2, y: h / 2, R: 10 }; const P = L.filter((c) => c.low <= S.p1).map((c) => [Math.sin(c.dir) * S.r(c.low), -Math.cos(c.dir) * S.r(c.low)]);
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const x = m + (w - 2 * m) * i / 12, y = m + (h - 2 * m) * j / 12; let R = 1e9; for (const [a, b] of P) { if (a > 0.01) R = Math.min(R, (w - m - x) / a); if (a < -0.01) R = Math.min(R, (x - m) / -a); if (b > 0.01) R = Math.min(R, (h - m - y) / b); if (b < -0.01) R = Math.min(R, (y - m) / -b); } if (R < 1e9 && R > best.R * 1.001) best = { x, y, R }; }
  return best;
}
// how good a price is for how far it goes: a short hop costs about 90 dollars before it goes anywhere
export const worth = (c) => (90 + c.km * 0.055) / c.low;
