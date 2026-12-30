// Grounded: the map of the year page. The flat paper world of the live map, with a year of flights laid over it: a small plane flies each
// one from the first airport to the next and leaves a red line behind it, every airport is a dot, a little larger each visit, and its city's
// landmark (marks.js) stands up when the plane lands.
// There are two layers. The land comes from the graphics chip (paperWorld, at the end; ground.js and render.js do the work). The flights,
// the landmarks and the words are painted over it on a plain 2D canvas, so they stay sharp at any zoom, and one painter makes the screen,
// the picture and the video. For the first moment on any device, and for good where there is no WebGL 2 or data is being saved, the land
// is 2D as well (drawLand). Everything before paperWorld is plain maths that node can run too (test/year.test.mjs).
import { mark, HUES } from './marks.js';
import { W as ROUND, HALF, placeLL, near, arc, gcKm } from './geo.js'; import { off } from './off.js';
export const YEAR = 2026, MI = 0.621371, MAX = 200, INK = '#16191d', CORAL = '#ff6b4a', FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2, ink = (a) => `rgba(22,25,29,${a})`;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, soft = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, ease = (t) => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); }, out = (t) => 1 - (1 - clamp(t)) ** 3;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const num = (n) => Math.round(n).toLocaleString('en-US'), plural = (n, one, many = one + 's') => (n === 1 ? one : many);

// ---- a year in a link: per flight the two airports, the month (0: not said) and the airline, nine letters each. No days, no flight
// numbers, nothing about who. "SFOJFK3UA" is San Francisco to New York in March on United. (the server reads the same line in api/year.js)
export const pack = (fl) => fl.map((f) => f.o + f.d + (f.date ? (+f.date.slice(5, 7)).toString(36) : '0') + (/^[A-Z0-9]{2}$/.test(f.al || '') ? f.al : '--')).join('');
export function unpack(t) { const s = String(t || '').slice(0, MAX * 9), o = []; for (const m of s.matchAll(/([A-Z]{3})([A-Z]{3})([0-9a-c])([A-Z0-9]{2}|--)/gy)) { const mo = parseInt(m[3], 36); if (m[1] !== m[2]) o.push({ o: m[1], d: m[2], date: mo ? `${YEAR}-${String(mo).padStart(2, '0')}` : '', al: m[4] === '--' ? '' : m[4] }); } return o; }

// ---- flights -> what is drawn and counted. ap(code) gives [code, name, city, country, lat, lon]
// what people call the place an airport serves. The list of airports has the town the runway lies in: "Sepang" for Kuala Lumpur, "Sydney (Mascot)", "Raleigh/Durham"
const SAY = Object.fromEntries('IAD:Washington DFW:Dallas HNL:Honolulu LIH:Kauai OGG:Maui STL:St._Louis TTN:Trenton MBS:Saginaw GRK:Killeen VPS:Destin CMI:Champaign AVP:Scranton NRT:Tokyo NGO:Nagoya OKA:Okinawa KUL:Kuala_Lumpur TPE:Taipei DPS:Bali LOP:Lombok CXR:Nha_Trang SPN:Saipan JNH:Hangzhou PTY:Panama_City AUA:Aruba CUR:Curaçao SXM:St._Maarten ANU:Antigua BGI:Barbados GCM:Grand_Cayman MXP:Milan LIN:Milan BGY:Milan VCE:Venice NAP:Naples TRS:Trieste ATH:Athens CFU:Corfu JTR:Santorini BRU:Brussels KRK:Krakow OTP:Bucharest ZAG:Zagreb LJU:Ljubljana LUG:Lugano BHX:Birmingham LTN:London TIA:Tirana SKP:Skopje SAW:Istanbul FRA:Frankfurt CGN:Cologne BSL:Basel LYS:Lyon MRS:Marseille RNS:Rennes TLN:Toulon LPA:Gran_Canaria ACE:Lanzarote FNC:Madeira PMI:Palma OVD:Oviedo MLA:Malta EDI:Edinburgh IOM:Isle_of_Man ILY:Islay LSI:Shetland KOI:Orkney HUY:Humberside VST:Stockholm'.split(' ').map((x) => x.replace(/_/g, ' ').split(':')));
export const town = (a) => SAY[a[0]] || String(a[2] || a[1]).replace(/\s*\(.*\)$/, '').split(/\s*[/,]\s*/)[0];
const CAP = 45.9, GIVE = 6; export const bend = (y) => (Math.abs(y) > CAP ? Math.sign(y) * (CAP + GIVE * Math.tanh((Math.abs(y) - CAP) / GIVE)) : y); // beyond 78 degrees, where hardly any land is left, a line is pressed down a little: a flight over the pole stays on the map
function great(A, B) { // the great circle between two airports, as points that lie the same way apart on the map
  const km = gcKm(A[4], A[5], B[4], B[5]), n = clamp(Math.round(km / 110), 20, 96), m = n * 4, d = arc(A[4], A[5], B[4], B[5], m + 1, new Float64Array(m * 2 + 2)), way = new Float64Array(m + 1), pts = new Float64Array(n * 2 + 2), hump = new Float64Array(n + 1);
  // a flight right over the pole leaves a map like this one at the top: it goes past the pole in one soft arch instead
  let top = 0; for (let i = 1; i <= m * 2 + 1; i += 2) if (Math.abs(d[i]) > Math.abs(top)) top = d[i]; const w = soft(CAP, 58, Math.abs(top)), xa = d[0], ya = d[1], xb = d[m * 2], yb = d[m * 2 + 1], high = Math.sign(top) * (CAP + 2) - (ya + yb) / 2;
  for (let i = 0; i <= m; i++) { if (w > 0) { const t = i / m; d[i * 2] = mix(d[i * 2], mix(xa, xb, t), w); d[i * 2 + 1] = mix(d[i * 2 + 1], mix(ya, yb, t) + high * Math.max(0, Math.sin(Math.PI * t)) ** 0.8, w); } d[i * 2 + 1] = bend(d[i * 2 + 1]); if (i) way[i] = way[i - 1] + Math.hypot(d[i * 2] - d[i * 2 - 2], d[i * 2 + 1] - d[i * 2 - 1]); }
  for (let i = 0, j = 0; i <= n; i++) { const w = way[m] * i / n; while (j < m - 1 && way[j + 1] < w) j++; const f = clamp((w - way[j]) / (way[j + 1] - way[j] || 1)); pts[i * 2] = mix(d[j * 2], d[j * 2 + 2], f); pts[i * 2 + 1] = mix(d[j * 2 + 1], d[j * 2 + 3], f); hump[i] = Math.sin(Math.PI * i / n) ** 0.9; }
  hump[n] = 0; return { km, n, pts, hump, len: way[m] };
}
export function build(fl, ap) {
  const V = new Map(), seen = new Map(), legs = []; let px = null;
  const at = (c) => { if (!V.has(c)) { const a = ap(c), [x, y] = placeLL(a[4], a[5]); V.set(c, { code: c, city: town(a), country: a[3], x, y: bend(y), n: 0, first: 0 }); } return V.get(c); };
  for (const f of fl) { if (!f.o || !f.d || f.o === f.d || !ap(f.o) || !ap(f.d)) continue;
    const a = at(f.o), b = at(f.d), l = great(ap(f.o), ap(f.d)), k = [f.o, f.d].sort().join(''), again = seen.get(k) || 0, P = l.pts, N = P.length; seen.set(k, again + 1);
    // every flight starts on the copy of the map where the last one ended, so the whole year is one way, however often it goes round the world
    const dx = px == null ? 0 : near(P[0], px) - P[0]; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < N; i += 2) { P[i] += dx; x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); } px = P[N - 2];
    // the same route again runs beside the first one, always on the upper side
    let nx = -(P[N - 1] - P[1]) * 0.85, ny = -(P[N - 2] - P[0]); { const q = Math.hypot(nx, ny) || 1, s = ny > 0.02 * q ? -1 : 1; nx *= s / q; ny *= s / q; }
    const i = legs.length; for (const q of [a, b]) { if (!q.n) q.first = i; q.n++; } legs.push({ ...l, a, b, x0, x1, y0, y1, nx, ny, again: Math.min(again, 6), date: f.date || '', al: f.al || '' }); }
  const km = legs.reduce((s, l) => s + l.km, 0), P = [...V.values()];
  return { legs, places: P, km, mi: km * MI, cities: new Set(P.map((p) => p.city + p.country)).size, countries: new Set(P.map((p) => p.country)).size, hours: legs.reduce((s, l) => s + 0.5 + l.km / 830, 0), top: P.slice().sort((x, y) => y.n - x.n)[0], long: legs.slice().sort((x, y) => y.km - x.km)[0] || null };
}

// ---- the film of a year: when each flight takes off and how long it takes. A long one gets more time than a short one
export function film(Y) {
  const n = Y.legs.length, L = clamp(24 / Math.max(1, n), 0.34, 2.9), w = Y.legs.map((l) => 0.66 + 0.68 * Math.min(1, l.km / 10000) ** 0.7), k = L * n / (w.reduce((a, b) => a + b, 0) || 1), st = []; let t0 = 1.8; for (const q of w) { st.push(t0); t0 += q * k; }
  const at = (i) => st[i] ?? 1.8, dur = (i) => (w[i] || 1) * k * 0.8, end = at(Math.max(0, n - 1)) + dur(Math.max(0, n - 1)) + 0.95;
  return { n, L, at, dur, end, total: end + 5, near: Math.max(1, Math.round(1.5 / L)), grow: (i, t) => { const q = clamp((t - at(i)) / dur(i)); return q * q * (3 - 2 * q); }, now: (t) => { let a = 0, b = Math.max(0, n - 1); t += L * 0.1; while (a < b) { const m = (a + b + 1) >> 1; if (st[m] <= t) a = m; else b = m - 1; } return a; } };
}

// ---- the camera. A view is the point of the map in the middle of the screen (x, y), the pixels in one map unit (s) and how steeply one
// looks down (el, a right angle is straight down). x has no end: 128 further on is the same place
export const tilt = (s) => { const z = Math.log2(Math.max(s, 0.1) / 4); return 1.02 - 0.2 * soft(0.6, 5.4, z) - 0.09 * soft(8, 14, z); }; // from far off almost a plan, closer in more from the side
export function lens(v, W, H) { const { x, y, s, el } = v, sn = Math.sin(el), cx = W / 2, cy = H / 2; return { x, y, s, el, sn, W, H, cx, cy, to: (X, Y) => [cx + (X - x) * s, cy - (Y - y) * s * sn], from: (a, b) => [x + (a - cx) / s, y - (b - cy) / (s * sn)] }; }
// where the flights may be on the screen. On a wide one the words stand in a column on the left, on a tall one above and below
export const roomy = (W, H) => W >= 560 && W > H * 1.15;
export const stage = (W, H, o) => { const u = o.u, x0 = (o.wide ? 300 : 36) * u, x1 = W - 36 * u, y0 = o.top + (o.wide ? 12 : 112) * u, y1 = Math.max(H - o.bottom - (o.wide ? 14 : 84) * u - (o.card || 0), y0 + 120); return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, x: (x0 + x1) / 2, y: (y0 + y1) / 2 }; };
const rise = (l, s, u) => Math.min(l.len * s * 0.07, 30 * u); // how far the middle of a line stands above the land, in pixels
// the view that shows these flights inside a box: the world is cut where its widest empty stretch is. The point it gives belongs in the middle of the box
export function fit(legs, box, o, most, tall = 64) {
  const u = o.u, k = o.k || 1, R = legs.map((l) => { const a = ((l.x0 % ROUND) + ROUND) % ROUND; return [a, a + Math.min(l.x1 - l.x0, ROUND)]; }).sort((p, q) => p[0] - q[0]); let end = Math.max(...R.map((r) => r[1])) - ROUND, gap = -1, at = R[0][0]; for (const r of R) { if (r[0] - end > gap) { gap = r[0] - end; at = r[0]; } end = Math.max(end, r[1]); }
  const wide = Math.max(ROUND - Math.max(gap, 0), 1e-3), S = []; for (const l of legs) { const st = Math.max(1, Math.floor(l.n / 10)); for (let i = 0; i < l.n; i += st) S.push([l.pts[i * 2 + 1], l.hump[i], l]); }
  const span = (s) => { const q = s * Math.sin(tilt(s / k)); let lo = 1e9, hi = -1e9; for (const [y, h, l] of S) { lo = Math.min(lo, y * q); hi = Math.max(hi, y * q + h * (rise(l, s, u) + l.again * 4 * u)); } for (const l of legs) for (const p of [l.a, l.b]) { lo = Math.min(lo, p.y * q); hi = Math.max(hi, p.y * q + tall * u); } return [lo, hi]; };
  let a = Math.log(k), b = Math.log(Math.max(most, k * 1.01)); for (let i = 0; i < 24; i++) { const m = (a + b) / 2, s = Math.exp(m), [lo, hi] = span(s); if (wide * s <= box.w && hi - lo <= box.h) a = m; else b = m; }
  const s = Math.exp(a), [lo, hi] = span(s); return { x: at + wide / 2, y: (lo + hi) / 2 / (s * Math.sin(tilt(s / k))), s };
}
export const seat = (a, box, W, H, k = 1) => { const el = tilt(a.s / k); return { x: a.x - (box.x - W / 2) / a.s, y: a.y + (box.y - H / 2) / (a.s * Math.sin(el)), s: a.s, el }; };
// from one view to another the way an eye does it: what both have in common stays where it is, and the rest opens up or closes in around it
export const glide = (A, B, k) => { const x = near(B.x, A.x); k = clamp(k); const q = Math.log(B.s / A.s), l = Math.abs(q) < 1e-4 ? k : Math.expm1(-k * q) / Math.expm1(-q); return { x: mix(A.x, x, l), y: mix(A.y, B.y, l), s: A.s * Math.exp(k * q) }; };
const even = (A, r) => { let B = A; for (let p = 0; p < 3; p++) { const C = new Float64Array(B.length), g = (i) => B[clamp(i, 0, B.length - 1)]; let s = 0; for (let j = -r; j <= r; j++) s += g(j); for (let i = 0; i < B.length; i++) { C[i] = s / (2 * r + 1); s += g(i + r + 1) - g(i - r); } B = C; } return B; }; // three running means: very nearly a bell, the same both ways in time
const least = (A, r) => { const B = new Float64Array(A.length), q = []; for (let i = 0, j = 0; i < A.length; i++) { for (; j < Math.min(A.length, i + r + 1); j++) { while (q.length && A[q[q.length - 1]] >= A[j]) q.pop(); q.push(j); } while (q[0] < i - r) q.shift(); B[i] = A[q[0]]; } return B; };
// the film's camera, worked out before it starts. Where it would like to be at every moment is softened in both directions of time: it is on
// its way before the plane turns, it never jumps, and it opens up in time wherever the plane would otherwise leave the screen
function route(Y, F, W, H, o) {
  const box = stage(W, H, o), u = o.u, k = o.k || 1, HZ = 30, N = Math.ceil((F.end + 2.2) * HZ) + 2, X = new Float64Array(N), V = new Float64Array(N), S = new Float64Array(N), most = Math.min(Math.min(box.w, box.h) / 1.5, 240 * k), r = Math.round(clamp(F.L * 1.15, 1.6, 2.9) * HZ / 6);
  const fr = Y.legs.map((l, i) => { const f = fit(Y.legs.slice(i, i + F.near), box, o, most); f.x = near(f.x, (l.x0 + l.x1) / 2); return f; }), P = [], w = F.near > 1 ? 0.25 : 0.42;
  for (let i = 0; i < N; i++) { const t = i / HZ, c = F.now(t), f = fr[c], p = on(Y.legs[c], F.grow(c, t)); P.push(p); X[i] = mix(f.x, p[0], w); V[i] = mix(f.y, p[1], w); S[i] = Math.log(f.s * 1.06); }
  const x = even(X, r), y = even(V, r), hw = box.w / 2 - 12 * u, up = box.h / 2 - 66 * u, dn = box.h / 2 - 6 * u; for (let i = 0; i < N; i++) { const dx = Math.abs(P[i][0] - x[i]), dy = (P[i][1] - y[i]) * 0.86; S[i] = Math.min(S[i], Math.log(hw / Math.max(dx, 1e-6)), Math.log((dy > 0 ? Math.max(up, box.h * 0.2) : dn) / Math.max(Math.abs(dy), 1e-6))); }
  const s = even(least(S, r * 3 + 3), r), all = fit(Y.legs, box, o, Math.min(most, 150 * k)), f0 = fr[0], open = { x: mix(f0.x, x[0], 0.5), y: mix(f0.y, 12, 0.5), s: Math.min(f0.s * 0.62, Math.max(W / ROUND, box.h / 76)) };
  const cub = (A, q) => { const i = clamp(Math.floor(q), 0, N - 2), f = clamp(q - i), a = A[Math.max(0, i - 1)], b = A[i], c = A[i + 1], d = A[Math.min(N - 1, i + 2)]; return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
  return (t) => { const q = t * HZ; let v = { x: cub(x, q), y: cub(y, q), s: Math.exp(cub(s, q)) }; if (t < 2.4) v = glide(open, v, ease(t / 2.4)); const e = ease((t - F.end + 0.9) / 2.9); if (e > 0) v = glide(v, all, e); return seat(v, box, W, H, k); };
}
export function aim(Y, F, t, W, H, o) { const q = [W, H, o.u, o.top, o.bottom, o.wide].join(); if (!Y.routes) Y.routes = new Map(); let f = Y.routes.get(q); if (!f) { if (Y.routes.size > 5) Y.routes.clear(); Y.routes.set(q, f = route(Y, F, W, H, o)); } return f(t); }
// the view of these flights alone; tall: the landmarks' height, most: no closer than this
export const look = (legs, W, H, o, tall, most = 1e9) => { const b = o.box || stage(W, H, o), k = o.k || 1; return seat(fit(legs, b, o, Math.min(Math.min(b.w, b.h) / 1.4, 260 * k, most), tall), b, W, H, k); };
// a camera with weight. Told to show something else, it sets off from where it is at the speed it has, opens up while there is a way to go,
// and settles softly. Once it is there it follows without any lag
export function rig(v) {
  let c = { ...v }; const D = [0, 0, 0, 0], Q = [0, 0, 0, 0], U = [0, 0, 0, 0]; // what is still missing (x, y, ln s, el), how fast that shrinks, and the camera's own speed
  const s = (g, W) => 1 / (1 / g.s + Math.hypot(D[0], D[1]) / W);
  return { get: () => c, jump(g) { c = { ...g }; D.fill(0); Q.fill(0); U.fill(0); }, take() { D.fill(0); Q.fill(0); return { ...c }; },
    leave(g, W) { D[0] = c.x - near(g.x, c.x); D[1] = c.y - g.y; D[2] = Math.log(c.s / s(g, W)); D[3] = c.el - g.el; for (let i = 0; i < 4; i++) Q[i] = U[i]; },
    step(g, dt, k, W) { const e = Math.exp(-k * dt); for (let i = 0; i < 4; i++) { const b = Q[i] + k * D[i]; D[i] = (D[i] + b * dt) * e; Q[i] = (Q[i] - k * b * dt) * e; } const n = { x: g.x + D[0], y: g.y + D[1], s: s(g, W) * Math.exp(D[2]), el: g.el + D[3] };
      if (dt > 0) { U[0] = (near(n.x, c.x) - c.x) / dt; U[1] = (n.y - c.y) / dt; U[2] = Math.log(n.s / c.s) / dt; U[3] = (n.el - c.el) / dt; } c = n; return c; } };
}

// ---- the plain land: rings of steps in tenths of a degree (world.json) -> shapes on the map, with less detail for when they are small
export function unpackWorld(w) {
  const ring = (q) => { let x = q[0], y = q[1]; const o = []; for (let i = 0; i < q.length; i += 2) { if (i) { x += q[i]; y += q[i + 1]; } o.push(x / 1800 * HALF, placeLL(clamp(y / 10, -84, 84), 0)[1]); } return o; }, land = w.land.map(ring).filter((o) => { for (let i = 1; i < o.length; i += 2) if (o[i] > -26) return true; return false; }); // (all but Antarctica)
  const less = (t) => land.map((P) => { const o = []; let x = 1e9, y = 1e9; for (let i = 0; i < P.length; i += 2) if (Math.hypot(P[i] - x, P[i + 1] - y) > t) o.push(x = P[i], y = P[i + 1]); return o; }).filter((o) => o.length > 6), shape = (R, open) => { const p = new Path2D(); for (const o of R) { for (let i = 0; i < o.length; i += 2) p[i ? 'lineTo' : 'moveTo'](o[i], o[i + 1]); if (!open) p.closePath(); } return p; };
  const L = [[0.13, less(0.13)], [0.06, less(0.06)], [0, land]].map(([t, R]) => ({ t, R, p: null })), lines = w.states.map(ring); let st = null; return { land: L, path: (s) => { const l = L.find((q) => q.t * s < 0.8) || L[2]; return l.p || (l.p = shape(l.R)); }, states: () => st || (st = shape(lines, true)) };
}
export function drawLand(g, v, W, H, world, o = {}) {
  const k = o.k || 1, L = lens(v, W, H), z = Math.log2(v.s / k / 4), th = (z < 3.6 ? mix(6, 14, clamp((z - 1) / 2.6)) : 13) * 0.8 * k * Math.cos(v.el), path = world.path(v.s / k * 1.4), h = W / 2 / v.s, a = Math.ceil((v.x - h - HALF) / ROUND), b = Math.floor((v.x + h + HALF) / ROUND);
  g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, W, H); const lay = (dx, dy, color) => { g.fillStyle = color; for (let i = a; i <= b; i++) { g.save(); g.translate(L.cx + (i * ROUND - v.x) * v.s + dx, L.cy + v.y * v.s * L.sn + dy); g.scale(v.s, -v.s * L.sn); g.fill(path); g.restore(); } };
  for (const q of [1.7, 1.25]) lay(th * 0.3 * q, th * q, 'rgba(122,92,52,.045)'); const n = Math.max(2, Math.ceil(th / (2 * k))); for (let i = n; i > 0; i--) lay(0, th * i / n, '#dccdab'); lay(0, 0, '#f5ead2');
  const q = soft(2.4, 3.6, z); if (q > 0.02) { g.globalAlpha *= q; g.strokeStyle = '#fbf6ea'; for (let i = a; i <= b; i++) { g.save(); g.translate(L.cx + (i * ROUND - v.x) * v.s, L.cy + v.y * v.s * L.sn); g.scale(v.s, -v.s * L.sn); g.lineWidth = 0.8 * k / v.s; g.stroke(world.states()); g.restore(); } g.globalAlpha /= q; }
}

// ---- lines and planes
const on = (l, t) => { const f = clamp(t) * l.n, i = Math.min(l.n - 1, Math.floor(f)), k = f - i, P = l.pts; return [mix(P[i * 2], P[i * 2 + 2], k), mix(P[i * 2 + 1], P[i * 2 + 3], k), mix(l.hump[i], l.hump[i + 1], k)]; };
export const turns = (L, l) => { const h = (L.cx + 50) / L.s, o = []; for (let k = Math.ceil((L.x - h - l.x1) / ROUND), e = Math.floor((L.x + h - l.x0) / ROUND); k <= e; k++) o.push(k * ROUND); return o; }; // the copies of a flight that can be on the screen
const SHX = 0.43, SHY = -0.55; // where the shadow of something 1 above the land falls: the sun stands in the south-west
// the way of a flight on the screen, dx along on the map: [x, y] of the line, and of its shadow on the land
const spot = (L, l, t, dx, u) => { const p = on(l, t), r = p[2] * rise(l, L.s, u), e = p[2] * l.again * 4 * u, x = L.cx + (p[0] + dx - L.x) * L.s + l.nx * e, y = L.cy - (p[1] - L.y) * L.s * L.sn + l.ny * e; return [x, y - r, x + SHX * r, y + SHY * r, r]; };
export function run(g, L, l, a, b, dx, u, shade) { // the part from a to b (0..1), kept to what is on the screen, so that it holds at any zoom
  const P = l.pts, n = l.n, R = rise(l, L.s, u), E = l.again * 4 * u, kx = l.nx * E + (shade ? SHX * R : 0), ky = l.ny * E + (shade ? SHY * R : -R), m = 60, X1 = L.W + m, Y1 = L.H + m; let px = 0, py = 0, pen = false, any = false;
  const to = (x, y, h) => { const qx = L.cx + (x + dx - L.x) * L.s + kx * h, qy = L.cy - (y - L.y) * L.s * L.sn + ky * h;
    if (any) { if ((px < -m && qx < -m) || (px > X1 && qx > X1) || (py < -m && qy < -m) || (py > Y1 && qy > Y1)) pen = false;
      else if (Math.max(Math.abs(px), Math.abs(py), Math.abs(qx), Math.abs(qy)) < 6000) { if (!pen) g.moveTo(px, py); g.lineTo(qx, qy); pen = true; }
      else { let e = 0, f = 1; const vx = qx - px, vy = qy - py; for (const [d, w] of [[-vx, px + m], [vx, X1 - px], [-vy, py + m], [vy, Y1 - py]]) { if (!d) { if (w < 0) f = -1; } else if (d < 0) e = Math.max(e, w / d); else f = Math.min(f, w / d); } if (e < f) { if (!pen || e > 0) g.moveTo(px + vx * e, py + vy * e); g.lineTo(px + vx * f, py + vy * f); pen = f === 1; } else pen = false; } }
    any = true; px = qx; py = qy; };
  const A = on(l, a), B = on(l, b); to(A[0], A[1], A[2]); for (let i = Math.floor(a * n) + 1; i < b * n; i++) to(P[i * 2], P[i * 2 + 1], l.hump[i]); to(B[0], B[1], B[2]);
}
// how far a point of the screen is from a flight's line, in pixels
export function gap(L, l, x, y, u) { let m = 1e9; for (const dx of turns(L, l)) { let a = spot(L, l, 0, dx, u); for (let i = 1; i <= l.n; i++) { const b = spot(L, l, i / l.n, dx, u), vx = b[0] - a[0], vy = b[1] - a[1], t = clamp(((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1)); m = Math.min(m, Math.hypot(a[0] + vx * t - x, a[1] + vy * t - y)); a = b; } } return m; }
// list: [flight, how much of it is there (0..1)]. All of them in one stroke, first the soft shadows, then the lines
export function drawLegs(g, L, list, strong, u, a = 1) {
  if (!list.length || a < 0.01) return; g.lineCap = g.lineJoin = 'round'; const all = (shade) => { g.beginPath(); for (const [l, k] of list) if (k > 0) for (const dx of turns(L, l)) run(g, L, l, 0, k, dx, u, shade); };
  all(true); g.globalAlpha = a; g.strokeStyle = ink(0.035 + 0.02 * strong); g.lineWidth = (4.4 + 1.6 * strong) * u; g.stroke(); g.strokeStyle = ink(0.06 + 0.035 * strong); g.lineWidth = (1.9 + 0.8 * strong) * u; g.stroke();
  all(false); g.strokeStyle = CORAL; g.globalAlpha = a * (0.62 + 0.38 * strong); g.lineWidth = (1.35 + 1.05 * strong) * u; g.stroke(); g.globalAlpha = 1;
}
// the plane, from above, nose to the right, 27 long. It lies on the leaning map, so it is drawn as flat as the land is seen
export const WINGS = 'M14 0C14-1.1 12.5-1.85 10.2-1.85L5-1.85L2.74-4.9L4-4.9C5-4.9 5-6.6 4-6.6L1.47-6.6L-3.2-12.9C-3.5-13.4-4-13.6-4.5-13.6L-5.6-13.6L-1.9-5.4L-1.6-1.85L-8-1.45L-10.9-5.3C-11.1-5.6-11.4-5.7-11.8-5.7L-12.8-5.7L-11.6-0.9L-12.6 0L-11.6 0.9L-12.8 5.7L-11.8 5.7C-11.4 5.7-11.1 5.6-10.9 5.3L-8 1.45L-1.6 1.85L-1.9 5.4L-5.6 13.6L-4.5 13.6C-4 13.6-3.5 13.4-3.2 12.9L1.47 6.6L4 6.6C5 6.6 5 4.9 4 4.9L2.74 4.9L5 1.85L10.2 1.85C12.5 1.85 14 1.1 14 0Z';
let PLANE = null; const plane = () => PLANE || (PLANE = new Path2D(WINGS));
export function drawPlane(g, L, l, t, u = 1, size = 1, a = 1) {
  if (a <= 0) return; const e = clamp(t, 0.0125, 0.9875), low = soft(0, 0.15, Math.min(t, 1 - t)), s = u * size * (0.46 + 0.54 * low), bank = 1 - 0.1 * Math.sin(t * TAU) ** 2;
  for (const dx of turns(L, l)) { const p = spot(L, l, t, dx, u); if (p[0] < -40 * u || p[0] > L.W + 40 * u || p[1] < -40 * u || p[1] > L.H + 40 * u) continue; const A = spot(L, l, e - 0.0125, dx, u), B = spot(L, l, e + 0.0125, dx, u), ang = Math.atan2((B[1] - A[1]) / L.sn, B[0] - A[0]);
    const put = (x, y, k) => { g.save(); g.translate(x, y); g.scale(s * k, s * k * L.sn); g.rotate(ang); g.scale(1, bank); }, hi = low * 4 * u; g.fillStyle = INK; for (const [k, f] of [[1.14, 0.03], [1.04, 0.045], [0.94, 0.06]]) { put(p[2] + hi * 0.7, p[3] + hi, k); g.globalAlpha = a * f; g.fill(plane()); g.restore(); }
    g.globalAlpha = a; put(p[0], p[1], 1); g.lineJoin = 'round'; g.lineWidth = 3.4; g.strokeStyle = '#fbf6ea'; g.stroke(plane()); g.fill(plane()); g.restore(); g.globalAlpha = 1; }
}
export function spark(g, x, y, k, u = 1, r = 30, sn = 0.8) { if (k <= 0 || k >= 1) return; g.strokeStyle = CORAL; g.globalAlpha = (1 - k) ** 1.6 * 0.6; g.lineWidth = 1.3 * u; g.beginPath(); g.ellipse(x, y, (3 + r * out(k)) * u, (3 + r * out(k)) * u * sn, 0, 0, TAU); g.stroke(); g.globalAlpha = 1; } // a landing: one ring on the land

// ---- what stands on the map: landmarks and airports, and the names beside them
const PATHS = new Map(), cut = (code) => { const M = mark(code); let A = PATHS.get(M.key); if (!A) { const all = new Path2D(); A = { all, art: M.art.map(([c, d]) => { const p = new Path2D(d); if (c !== 'l' && c !== 'k') all.addPath(p); return [c, p]; }) }; PATHS.set(M.key, A); } return A; };
// a landmark standing on (x, y), h high, k from 0 to 1 (and a little past it) as it rises
export function drawMark(g, code, x, y, h, k, lean = 0) {
  if (k <= 0.01) return; const A = cut(code), s = h / 66, a = clamp(k * 2); g.save(); g.translate(x, y); g.lineJoin = g.lineCap = 'round';
  g.globalAlpha = a; g.fillStyle = ink(0.075); g.save(); g.scale(s, s); g.transform(1, 0, -0.36 * k, 0.4 * k, 0, 0); g.fill(A.all); g.restore(); g.fillStyle = ink(0.09); g.beginPath(); g.ellipse(1.5 * s, 0.6 * s, 29 * s * Math.min(1, k), 4 * s * k, 0, 0, TAU); g.fill(); // its shadow, on the land behind it
  g.rotate(lean); g.scale(s * (0.72 + 0.28 * k), s * k); g.strokeStyle = '#fbf6ea'; g.lineWidth = 5.4; for (const [, d] of A.art) g.stroke(d);
  for (const [c, d] of A.art) if (c === 'l' || c === 'k') { g.strokeStyle = c === 'k' ? HUES.c : HUES.i; g.lineWidth = 1.3; g.stroke(d); } else { g.fillStyle = HUES[c]; g.fill(d); g.strokeStyle = ink(0.28); g.lineWidth = 0.7; g.stroke(d); }
  g.restore(); g.globalAlpha = 1;
}
// an airport: a dot lying on the land, a little larger each visit
const dotR = (n) => Math.min(5, 2.3 + 0.55 * Math.sqrt(n));
export function drawStop(g, x, y, lit, n, u = 1, a = 1) {
  const r = dotR(n) * out(lit) * u; if (r <= 0.05 || a <= 0.01) return; g.globalAlpha = a * clamp(lit * 3); g.beginPath(); g.arc(x, y, r, 0, TAU); g.lineWidth = 2.4 * u; g.strokeStyle = '#fbf6ea'; g.stroke(); g.fillStyle = INK; g.fill(); g.globalAlpha = 1;
}
const over = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
// where the lines run in a picture that stands still, in small squares: how many of them lie under a name
export const net = (L, legs, u) => { const c = 5 * u, w = Math.ceil(L.W / c), h = Math.ceil(L.H / c), on = new Uint8Array(w * h);
  for (const l of legs) for (const dx of turns(L, l)) { let a = spot(L, l, 0, dx, u); for (let i = 1; i <= l.n; i++) { const b = spot(L, l, i / l.n, dx, u), vx = b[0] - a[0], vy = b[1] - a[1], out = Math.max(a[0], b[0]) < 0 || Math.min(a[0], b[0]) > L.W || Math.max(a[1], b[1]) < 0 || Math.min(a[1], b[1]) > L.H, m = out ? 0 : Math.min(400, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy)) / c)); for (let j = 0; j < m; j++) { const x = Math.floor((a[0] + vx * j / m) / c), y = Math.floor((a[1] + vy * j / m) / c); if (x >= 0 && x < w && y >= 0 && y < h) on[y * w + x] = 1; } a = b; } }
  return (r) => { let n = 0; for (let y = Math.max(0, Math.floor(r[1] / c)), y1 = Math.min(h - 1, Math.floor(r[3] / c)); y <= y1; y++) for (let x = Math.max(0, Math.floor(r[0] / c)), x1 = Math.min(w - 1, Math.floor(r[2] / c)); x <= x1; x++) n += on[y * w + x]; return n; }; };
// airport codes: the most visited first, and only where there is room. Two names never touch: one that has found its side keeps it, one that
// has to give way fades where it stood, and the next one waits until that place is empty. When the picture stands still (then busy says how many
// lines pass somewhere) each goes to the side where the fewest do
// q: { x, y, n, name, a (how visible), hot, h (its landmark's height, or 0), up (the height it is about to have), st: where what is remembered between frames is kept }
export function drawNames(g, list, box, used, u, dt, still, busy) {
  g.font = `600 ${11 * u}px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round'; const own = new Map(), old = [], rect = (q, x, y, w) => [q.x + x - 2 * u, q.y + y - 7 * u, q.x + x + w + 2 * u, q.y + y + 7 * u];
  for (const q of list) { const h = Math.max(q.h, q.up || 0), r = h ? [q.x - h * 0.46, q.y - h, q.x + h * 0.46, q.y + 2 * u] : [q.x - 5 * u, q.y - 5 * u, q.x + 5 * u, q.y + 5 * u], st = q.st; own.set(q, r); used.push(r); q.w = g.measureText(q.name).width; if (!still && st.show > 0.06 && st.slot != null) old.push([q, rect(q, st.nx, st.ny, q.w)]); }
  for (const q of list.slice().sort((a, b) => !!b.h - !!a.h || b.hot - a.hot || b.n - a.n)) { const st = q.st, w = q.w, m = q.h * 0.46 + 5 * u, e = q.pad || 0, mid = Math.max(4 * u - w, Math.min(-4 * u, Math.max(box[0] - q.x + 2.1 * u, Math.min(-w / 2, box[2] - q.x - w - 2.1 * u)))) /* below it, and at the edge of the picture as far to the side as it takes to stay inside */, S = q.h ? [[mid, 14 * u], [m, -5 * u], [-m - w, -5 * u]] : [[8 * u + e, 0], [-8 * u - w - e, 0], [mid, 13 * u + e]], base = q.h ? 3 : 0;
    const free = (i) => { const r = rect(q, S[i][0], S[i][1], w); return r[0] >= box[0] && r[2] <= box[2] && r[1] >= box[1] && r[3] <= box[3] && !used.some((o) => o !== own.get(q) && over(r, o)); }, was = st.slot != null && st.slot >= base && st.slot < base + 3 ? st.slot - base : -1;
    let pick = -1, few = 1e9; for (const i of was < 0 ? [0, 1, 2] : [was, ...[0, 1, 2].filter((k) => k !== was)]) if (free(i)) { const c = busy ? busy(rect(q, S[i][0], S[i][1], w)) : 0; if (c < few) { few = c; pick = i; } if (!few) break; } const at = pick < 0 ? null : base + pick; if (pick >= 0) used.push(rect(q, S[pick][0], S[pick][1], w));
    if (still) { st.slot = at; st.show = at == null ? 0 : 1; } else { if (at !== st.slot && !(st.show > 0.06)) { st.slot = at; st.show = 0; } const wait = at != null && !(st.show > 0.06) && old.some(([o, r]) => o !== q && over(r, rect(q, S[pick][0], S[pick][1], w))); st.show = mix(st.show || 0, at != null && at === st.slot && !wait ? 1 : 0, 1 - Math.exp(-dt * (at === st.slot ? 9 : 24))); }
    if (st.slot == null) continue; if (at === st.slot) { st.nx = S[pick][0]; st.ny = S[pick][1]; } if (st.show < 0.02) continue; g.globalAlpha = q.a * st.show; g.strokeStyle = 'rgba(251,246,234,.92)'; g.lineWidth = 3.2 * u; g.strokeText(q.name, q.x + st.nx, q.y + st.ny); g.fillStyle = INK; g.fillText(q.name, q.x + st.nx, q.y + st.ny); } g.globalAlpha = 1;
}
const spring = (p, goal, dt) => { let k = p.k || 0, v = p.kv || 0; for (let n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n, i = 0; i < n; i++) { v += (112 * (goal - k) - 17 * v) * h; k += v * h; } p.k = Math.max(0, k); p.kv = k < 0 ? 0 : v; }; // up without a jolt, a hair too far, and still

// ---- words. Always as large as their room allows
const fits = (g, s, w, px, weight) => { let p = px; do { g.font = `${weight} ${p}px ${FONT}`; p *= 0.94; } while (g.measureText(s).width > w && p > px * 0.45); };
const words = (g, s, x, y, w, px, weight, color) => { fits(g, s, w, px, weight); g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); return g.measureText(s).width; };
const count = (g, s, x, y, w, px, weight, color) => { fits(g, s, w, px, weight); g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; const d = g.measureText('0').width; let q = x; for (const c of s.match(/\d|\D+/g) || []) { const own = g.measureText(c).width, num = /\d/.test(c); g.fillText(c, q + (num ? (d - own) / 2 : 0), y); q += num ? d : own; } return q - x; }; // running numbers: every digit as wide as the next, so nothing trembles
const label = (g, s, x, y, u, color = ink(0.5)) => { g.font = `500 ${9.5 * u}px ${FONT}`; g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; try { g.letterSpacing = `${2.2 * u}px`; } catch { /* an older browser: plain spacing */ } g.fillText(s, x, y); try { g.letterSpacing = '0px'; } catch { /* same */ } };
const veil = (s) => { for (let i = 0; i <= 6; i++) { const t = i / 6; s.addColorStop(t, `rgba(251,246,234,${(0.95 * (1 - t * t * (3 - 2 * t))).toFixed(3)})`); } return s; }; // white that ends softly
export function veilTop(g, W, y0, y1) { g.fillStyle = veil(g.createLinearGradient(0, y0, 0, y1)); g.fillRect(0, 0, W, y1); }
function veils(g, W, H, T, B, u, wide, one) { // the words stand on white that fades out, so nothing on the map ever runs under them
  if (!wide) { veilTop(g, W, T + 88 * u, T + 160 * u); g.fillStyle = veil(g.createLinearGradient(0, B - 62 * u, 0, B - 124 * u)); g.fillRect(0, B - 124 * u, W, H); return; }
  if (one) { corner(g, T + 88 * u, 420 * u, 0.5); return; } corner(g, T + 50 * u, 400 * u, 0.46); corner(g, B - 26 * u, 420 * u, 0.32);
}
const corner = (g, y, r, flat) => { g.save(); g.translate(0, y); g.scale(1, flat); g.fillStyle = veil(g.createRadialGradient(0, 0, r * 0.34, 0, 0, r)); g.fillRect(0, -r, r, r * 2); g.restore(); };

// ---- one picture of the film at any moment, everything but the land. Used for the screen, the still and the video
// o: u the size of things, k pixels in a point, top and bottom room, wide the words on the left, sel the city or flight being looked at,
// still: one picture, nothing eases in, calm: less motion was asked for, dt: since the last picture
export function paint(g, W, H, Y, F, t, clock, view, o) {
  const u = o.u, L = lens(view, W, H), dt = o.dt ?? 0.016, done = ease((t - F.end) / 1.1), sel = o.sel || null, playing = t < F.end, X = 24 * u, T = o.top, side = (W - 440) / 2 - X - 14, one = o.wide && side < 230 * u, /* (no room beside the controls: all the words stand at the top) */ B = one ? T + 170 * u : o.wide ? H - (o.gap || 14) - 4 * u : H - o.bottom, cw = one ? 262 * u : o.wide ? Math.min(300 * u, side) : Math.min(W - X * 2, 440 * u), cur = F.now(t), mine = (l) => !sel || sel === l || sel === l.a || sel === l.b, midX = L.from(stage(W, H, o).x, 0)[0];
  // what the words and the controls cover
  const keep = one ? [[0, 0, X + cw, B + 6 * u], [0, H - o.bottom + 8 * u, W, H], [(W - 440) / 2, H - o.bottom, (W + 440) / 2, H]] : o.wide ? [[0, 0, X + 280 * u, T + 116 * u], [0, B - 62 * u, X + cw, H], [(W - 440) / 2, H - o.bottom, (W + 440) / 2, H]] : [[0, 0, W, T + 104 * u], [0, B - 60 * u, W, H]]; if (sel) keep.push([(W - 440) / 2, H - o.bottom - 74, (W + 440) / 2, H]);
  // the lines: what is over lies thin on the map, the newest stands out
  const hot = (i) => 1 - ease((t - F.at(i) - F.dur(i)) / 1.1), calmL = [], rest = [], lit = []; for (let i = 0; i < F.n; i++) { const k = F.grow(i, t); if (k <= 0) break; const l = Y.legs[i], h = sel ? 0 : hot(i); if (h > 0.01) lit.push([l, k, h]); else (mine(l) ? calmL : rest).push([l, k]); }
  drawLegs(g, L, rest, 0, u, 0.2); drawLegs(g, L, calmL, sel ? 1 : done * 0.4, u); for (const [l, k, h] of lit) drawLegs(g, L, [[l, k]], Math.max(h, done * 0.4), u);
  // the airports: how often each was there by now, and since when its landmark may stand (from a landing until the plane is well on its way again)
  for (const p of Y.places) { p.c = p.hot = 0; p.since = -1; p.at = null; }
  for (let i = 0; i < F.n; i++) { const l = Y.legs[i], a = F.at(i), d = F.dur(i), land = a + d * 0.93; if (t < a - 0.8) break; l.a.c += out((t - a + 0.6) / 0.5); l.b.c += out((t - land) / 0.5); const h = hot(i); l.a.hot = Math.max(l.a.hot, h); l.b.hot = Math.max(l.b.hot, h); if (t >= land && (i + 1 >= F.n || t < F.at(i + 1) + F.dur(i + 1) * 0.4)) l.b.since = land; if (!i && t < a + d * 0.45) l.a.since = a - 0.8; }
  const near1 = new Set(); if (sel && !sel.pts) for (const l of Y.legs) if (l.a === sel || l.b === sel) { near1.add(l.a); near1.add(l.b); } if (sel && sel.pts) { near1.add(sel.a); near1.add(sel.b); }
  const here = []; for (const p of Y.places) { const on = (t - F.at(p.first) + 0.6) / 0.6; if (on <= 0) { p.k = p.kv = 0; continue; } const q = L.to(near(p.x, midX), p.y); if (q[0] < -90 * u || q[0] > W + 90 * u || q[1] < -30 * u || q[1] > H + 90 * u) { p.k = p.kv = 0; continue; } p.at = q; here.push({ p, x: q[0], y: q[1], lit: on, dim: sel ? !near1.has(p) : false }); }
  // landmarks. While it plays the city just reached, afterwards the most visited ones, as many as have room. The one that matters more stands,
  // and it waits until whatever stood in its place has gone down. While the camera pulls back they move closer: they make room in good time
  const rush = dt > 0 && Y.ls ? clamp(Math.log(Y.ls / L.s) / dt, 0, 2.5) * 16 : 0; Y.ls = L.s;
  const big = (p) => (sel ? (p === sel ? 76 : 40) : playing ? 60 : 40), box = (q, h) => [q.x - h * 0.5 * u, q.y - h * u, q.x + h * 0.5 * u, q.y + 21 * u], up = []; for (const q of here.slice().sort((a, b) => (b.p === sel) - (a.p === sel) || (playing && !sel ? b.p.since - a.p.since : (b.p.want || 0) - (a.p.want || 0) || b.p.n - a.p.n))) { const p = q.p, r = box(q, big(p) + rush - (p.want ? 5 : 0)); let ok = sel ? p === sel || (sel.pts && near1.has(p)) : playing ? p.since >= 0 : done > 0.02; if (ok) ok = !keep.some((z) => over(z, r)) && !up.some((z) => over(z, r)); q.want = ok ? 1 : 0; if (ok) up.push(r); }
  for (const q of here) { const p = q.p; if (q.want && (p.k || 0) < 0.05 && !o.still && here.some((z) => z !== q && (z.p.k || 0) > 0.25 && over(box(z, (z.p.size || 60) - 5), box(q, big(p))))) q.want = 0; }
  for (const q of here) { const p = q.p, s = big(p); p.want = q.want; if (o.still) { p.k = q.want; p.kv = 0; p.size = s; } else { if ((p.k || 0) < 0.03) p.size = s; else p.size = mix(p.size || s, s, 1 - Math.exp(-dt * 7)); spring(p, q.want, dt); } q.h = p.k > 0.12 ? p.size * u * Math.min(1, p.k) : 0; }
  here.sort((a, b) => a.y - b.y); const copies = W / L.s > ROUND * 0.9; for (const q of here) { const a = (q.dim ? 0.28 : 1) * (1 - clamp(q.p.k * 3)), n = Math.max(1, q.p.c); drawStop(g, q.x, q.y, q.lit, n, u, a); if (copies) for (const d of [-ROUND, ROUND]) { const x = q.x + d * L.s; if (x > -20 && x < W + 20) drawStop(g, x, q.y, q.lit, n, u, q.dim ? 0.28 : 1); } }
  // when it is over the whole year flies at once, over and over
  if (!playing && F.n && !o.calm) { const list = (sel && sel.pts ? [sel] : Y.legs).filter((l) => mine(l) && l.len * L.s > 44 * u), step = Math.max(1, Math.ceil(list.length / 36)), size = 0.58 * clamp(0.5 + L.s / 17 / u, 0.74, 1); for (let i = 0; i < list.length; i += step) { const l = list[i], T2 = 4.4 + l.km / 1300, k = ((clock + i * 1.37) % T2) / T2; drawPlane(g, L, l, k, u, sel === l ? 1 : size, soft(0, 0.1, k) * (1 - soft(0.9, 1, k)) * clamp((t - F.end) / 1.6)); } }
  for (let i = Math.max(0, cur - 3); i <= cur && i < F.n; i++) { const b = Y.legs[i].b; if (b.at) spark(g, b.at[0], b.at[1], (t - F.at(i) - F.dur(i) * 0.93) / 1.1, u, 30, L.sn); }
  for (const q of here) if (q.p.k > 0.01) drawMark(g, q.p.code, q.x, q.y, q.p.size * u, q.p.k, playing || o.calm ? 0 : 0.01 * Math.sin(clock * 1.6 + q.p.x));
  const was = Y.view; Y.calm = was && (Math.abs(view.x - was.x) + Math.abs(view.y - was.y)) * view.s + Math.abs(Math.log(view.s / was.s)) * W < 0.2 ? (Y.calm || 0) + dt : 0; const stands = done >= 1 && (o.still || Y.calm > 0.35), key = stands && [Math.round(view.x * view.s), Math.round(view.y * view.s), Math.round(Math.log(view.s) * W), W, H, Y.legs.filter(mine).length, sel && (sel.code || sel.a.code + sel.b.code)].join(); Y.view = { x: view.x, y: view.y, s: view.s }; if (stands && (!Y.net || Y.net.key !== key)) Y.net = { key, busy: net(L, Y.legs.filter(mine), u) };
  drawNames(g, here.map((q) => ({ x: q.x, y: q.y, n: Math.max(1, q.p.c), name: q.p.code, a: clamp(q.lit) * (q.dim ? 0.3 : 1), hot: done ? 0 : Math.round(q.p.hot * 4), h: q.h, up: q.want ? q.p.size * u : 0, st: q.p })), [4 * u, 4 * u, W - 4 * u, H - 4 * u], keep.slice(), u, dt, !!o.still, stands ? Y.net.busy : null);
  if (playing) { const d = F.dur(cur), a = F.at(cur); drawPlane(g, L, Y.legs[cur], F.grow(cur, t), u, 1.05, soft(-0.25, 0, t - a) * (1 - soft(0, 0.3, t - a - d))); }
  veils(g, W, H, T, B, u, o.wide, one); if (!F.n) return L; const i = cur, l = Y.legs[i], inn = soft(0.2, 0.9, t) * (1 - soft(-0.5, 0, t - F.end)); label(g, `GROUNDED ${YEAR}`, X, T + 22 * u, u);
  if (inn > 0) { // while it plays: the month, the flight, the miles so far. What changes gives way softly to what follows
    const sw = i ? clamp((t - F.at(i) + F.L * 0.1) / Math.min(0.55, F.L * 0.6)) : 1, mi = Y.legs.reduce((s, q, j) => s + q.km * F.grow(j, t), 0) * MI, name = (j) => (j < 0 ? '' : Y.legs[j].date ? MONTHS[+Y.legs[j].date.slice(5, 7) - 1] : `Flight ${j + 1}`), way = (j) => (j < 0 ? '' : `${Y.legs[j].a.city} → ${Y.legs[j].b.city}`);
    const pass = (was, is, y, px, weight) => { if (was && was !== is && sw < 1) { g.globalAlpha = inn * (1 - soft(0, 0.5, sw)); words(g, was, X, y - 7 * u * soft(0, 0.5, sw), cw, px, weight, INK); g.globalAlpha = inn * soft(0.35, 1, sw); words(g, is, X, y + 7 * u * (1 - soft(0.35, 1, sw)), cw, px, weight, INK); } else { g.globalAlpha = inn; words(g, is, X, y, cw, px, weight, INK); } };
    pass(name(i - 1), name(i), T + 68 * u, 42 * u, 200); g.globalAlpha = inn; count(g, `${i + 1} of ${F.n}`, X, T + 91 * u, cw, 13 * u, 400, ink(0.56)); pass(way(i - 1), way(i), B - 38 * u, 19 * u, 500); g.globalAlpha = inn; count(g, `${num(mi)} miles so far`, X, B - 16 * u, cw, 13 * u, 400, ink(0.56)); g.globalAlpha = 1; }
  if (done > 0) { // and at the end: every flight, and what it came to
    const k = (d) => ease((t - F.end - d) / 0.9), n = Math.round(F.n * out((t - F.end) / 1.2)), y = T + (80 + 6 * (1 - done)) * u; g.globalAlpha = done; const nw = words(g, String(Math.max(1, n)), X, y, cw * 0.6, 62 * u, 200, INK); words(g, plural(F.n, 'flight'), X + nw + 9 * u, y, cw - nw - 9 * u, 24 * u, 300, INK);
    g.globalAlpha = k(0.15); words(g, Y.km > 36000 ? `${(Y.km / 40075).toFixed(1)} times around the Earth.` : `${Math.max(1, Math.round(Y.km / 400.75))}% of the way around the Earth.`, X, T + 104 * u, cw, 14 * u, 400, ink(0.62));
    const S = [[num(Y.mi * out((t - F.end) / 1.7)), plural(Math.round(Y.mi), 'mile')], [String(Y.cities), plural(Y.cities, 'city', 'cities')], Y.countries > 1 ? [String(Y.countries), 'countries'] : [num(Y.hours), plural(Math.round(Y.hours), 'hour up', 'hours up')]], part = [0.46, 0.25, 0.29]; let x = X;
    S.forEach(([a, b], j) => { g.globalAlpha = k(0.25 + j * 0.12); (j ? words : count)(g, a, x, B - 34 * u, cw * part[j] - 10 * u, 25 * u, 300, INK); words(g, b, x, B - 16 * u, cw * part[j] - 10 * u, 12 * u, 400, ink(0.56)); x += cw * part[j]; }); g.globalAlpha = 1; }
  if (o.foot) label(g, o.foot, X, H - o.bottom + 24 * u, u); return L;
}

// ---- tapping your flights in: the airports you can touch, what you have so far, and the flight being drawn
// list: { code, x, y }, the busiest first. How far each is from the nearest busier one says from which zoom on there is room for it
export function spread(list) { for (let i = 0; i < list.length; i++) { const p = list[i]; let m = 1e9; for (let j = 0; j < i; j++) { const q = list[j]; let dx = Math.abs(p.x - q.x); if (dx > HALF) dx = ROUND - dx; const dy = (p.y - q.y) * 0.85, d = dx * dx + dy * dy; if (d < m) m = d; } p.room = Math.sqrt(m); } return list; }
// s: { dots, at (where you are), legs, fresh (the one being drawn), lit (code -> visits), age, hits (filled in: what can be touched) }
export function paintTap(g, W, H, view, s, clock, o) {
  const u = o.u, L = lens(view, W, H), T = o.top, keep = [[0, 0, W, T + 66 * u], [(W - 440) / 2, H - o.card, (W + 440) / 2, H]], own = [], tags = [], fly = s.fresh ? ease(s.age / 1.6) : 1; s.hits = []; drawLegs(g, L, s.legs.filter((l) => l !== s.fresh).map((l) => [l, 1]), 0, u, 0.8); if (s.fresh) drawLegs(g, L, [[s.fresh, fly]], 1, u);
  s.dots.forEach((d, i) => { const n = s.lit.get(d.code) || 0, me = n || d.code === s.at, r = d.room * L.s * (i < 60 ? 1.45 : i < 320 ? 1 : 0.5), a = me ? 1 : soft(12 * u, 18 * u, r); if (a < 0.05) return; const q = L.to(near(d.x, L.x), d.y); if (q[0] < -9 || q[0] > W + 9 || q[1] < -9 || q[1] > H + 70 * u) return; if (a > 0.35) s.hits.push([q[0], q[1], d.code, i]);
    if (me) own.push({ x: q[0], y: q[1], n: Math.max(1, n), name: d.code, a: 1, hot: d.code === s.at ? 9 : 2, h: 0, st: (d.st ||= {}), d }); else { g.globalAlpha = a * 0.46; g.fillStyle = INK; g.beginPath(); g.arc(q[0], q[1], (i < 60 ? 2.7 : i < 320 ? 2.2 : 1.8) * u, 0, TAU); g.fill(); const b = soft(42 * u, 56 * u, r); if (b > 0.02 || d.tag > 0.02) tags.push([q[0], q[1], d, b * 0.68]); } });
  g.globalAlpha = 1; own.sort((a, b) => a.y - b.y); const at = own.find((q) => q.name === s.at), land = !s.fresh || s.age > 1.5; if (at) { spring(at.st, land ? 1 : 0, o.dt ?? 0.016); at.h = at.st.k > 0.12 ? 60 * u * Math.min(1, at.st.k) : 0; at.up = land ? 60 * u : 0; } for (const q of own) { if (q !== at) q.st.k = q.st.kv = 0; drawStop(g, q.x, q.y, 1, q.n, u, q === at ? 1 - clamp(q.st.k * 3) : 1); }
  if (at && land) spark(g, at.x, at.y, (clock % 2.4) / 2.4, u, 26, L.sn); if (at) drawMark(g, s.at, at.x, at.y, 60 * u, at.st.k);
  const used = keep.slice(); drawNames(g, own, [4 * u, 4 * u, W - 4 * u, H - 4 * u], used, u, o.dt ?? 0.016, false); g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `600 ${10.5 * u}px ${FONT}`; const e = 1 - Math.exp(-(o.dt ?? 0.016) * 11); for (const [x, y, d, a] of tags) { const r = [x + 4 * u, y - 7 * u, x + 33 * u, y + 7 * u], ok = a > 0.02 && !used.some((z) => over(z, r)); if (ok) used.push(r); d.tag = mix(d.tag || 0, ok ? a : 0, e); if (d.tag < 0.03) continue; g.globalAlpha = d.tag; g.strokeStyle = 'rgba(251,246,234,.9)'; g.lineWidth = 3 * u; g.strokeText(d.code, x + 6 * u, y); g.fillStyle = INK; g.fillText(d.code, x + 6 * u, y); } g.globalAlpha = 1;
  if (s.fresh) drawPlane(g, L, s.fresh, fly, u, 1.05, 1 - soft(1.6, 1.9, s.age));
  if (o.wide) corner(g, T + 26 * u, 400 * u, 0.4); else veilTop(g, W, T + 46 * u, T + 118 * u); return L; // room for the question
}

// ---- the land from the graphics chip: the same sheet, light and shadows as the live map, close-up tiles included
//   const E = await paperWorld(canvas); E.size(W, H, dpr); E.draw(view, W, H, dt)     a view as above, in the pixels of a W by H picture
export async function paperWorld(canvas, { coarse = false } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true }); if (!gl) throw new Error('no graphics chip'); // asked before anything is loaded. Where the browser would only imitate one, the plain land is the smoother map
  const land = off('land', '/d/w1/world.json'), rest = () => new Promise((r) => setTimeout(r, 0)); land.catch(() => {});
  const [THREE, { studio, balance, paper, Finish }, { default: ground }] = await Promise.all([import('three'), import('./render.js'), import('./ground.js')]);
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true }); renderer.setClearColor(0xffffff, 1); renderer.debug.checkShaderErrors = false; const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400), target = new THREE.Vector3(), SUN = new THREE.Vector3(-8, 30, 13), sun = new THREE.DirectionalLight(0xffffff, 1); sun.position.copy(SUN); scene.add(sun, sun.target);
  await rest(); const ENV = studio(THREE, renderer); await rest(); const BAL = balance(THREE, renderer, ENV, SUN); scene.environment = ENV; scene.environmentIntensity = BAL.env; sun.intensity = BAL.sun; const PAPER = paper(THREE); await rest();
  const FIN = new Finish(THREE, renderer, { level: 2, share: (window.devicePixelRatio || 1) > 1 }); FIN.blur = 0; FIN.paper = [251 / 255, 246 / 255, 234 / 255]; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; sun.castShadow = true; const SH = sun.shadow; SH.mapSize.setScalar(coarse ? 1024 : 2048); SH.radius = coarse ? 2.2 : 3.2;
  const card = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, normalMap: PAPER[0], roughnessMap: PAPER[1], normalScale: new THREE.Vector2(0.34, 0.34), ...o }), G = ground({ THREE, scene, card, BAL, sun, coarse, grain: PAPER[0] }); BAL.done(); await rest(); await G.load(land); await rest();
  let was = '', idle = 0, close = true;
  function place(v, W, H) { const a = W / H, hh = Math.max(7.8, 11.9 / a), z = cam.zoom = v.s * 2 * hh / H, d = 90 / z, x = near(v.x, 0), c = Math.cos(v.el), n = Math.sin(v.el); cam.left = -hh * a; cam.right = hh * a; cam.top = hh; cam.bottom = -hh; cam.near = 1 / z; cam.far = 200 / z;
    const jump = x - target.x; if (Math.abs(jump) > HALF) FIN.shift(-ROUND * Math.sign(jump), 0, 0); // round the world: the middle moved to another copy of the same place, and the frame before with it
    target.set(x, 0, -v.y); cam.position.set(x, n * d, -v.y + c * d); cam.lookAt(target); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    let half = Math.min(110, hh / z * Math.max(1, a) * 1.25 + 0.5 / z); half = 2 ** (Math.ceil(Math.log2(half) * 2) / 2); const s = SH.camera; s.left = s.bottom = -half; s.right = s.top = half; s.near = 1 / z; s.far = 90 / z; s.updateProjectionMatrix(); const st = half * 2 / SH.mapSize.x * 8; sun.target.position.set(Math.round(x / st) * st, 0, Math.round(-v.y / st) * st); sun.position.copy(sun.target.position).addScaledVector(SUN, 1 / z); SH.bias = -0.0006; SH.normalBias = 0.004 / z; SH.intensity = 0.2 + 0.6 * clamp((z - 1.2) / 5.8); return z; }
  const E = { canvas, lost: false,
    size(W, H, dpr) { renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); was = ''; FIN.fresh = true; },
    // far: no close-up tiles. high: the picture's height in points, which line widths and tiles go by. Nothing is drawn while nothing changes
    draw(v, W, H, dt, { far = false, high = H, tick = true, force = false } = {}) {
      if (E.lost) return false; const key = [v.x, v.y, v.s, v.el, W, H].join(), st = G.stats(); if (force || key !== was || st.busy || st.queue || st.due || (G.close && G.Z > 9.4 && G.Z < 15.3)) idle = 0; else if (++idle > 48) return false; was = key;
      const z = place(v, W, H); G.frame(cam, target, dt, { flat: far, height: high }); if (G.moved) { FIN.shift(G.moved[0], 0, G.moved[1]); G.moved = null; } renderer.shadowMap.needsUpdate = G.close || close; close = G.close; // (from far off nothing throws a hard shadow)
      const O = G.org, k = FIN.k; if (force) FIN.k = 1; /* (a picture to keep is drawn whole, whatever the pace) */ scene.position.set(-O.x, 0, -O.z); cam.position.sub(O); cam.updateMatrixWorld(); FIN.render(scene, cam, { focus: 90 / z, sun: SUN, dt, tick }); if (force) FIN.k = k; cam.position.add(O); scene.position.set(0, 0, 0); return true; },
    busy: () => { const s = G.stats(); return s.busy + s.queue > 0; }, warm: () => G.warm((g) => FIN.warm(g, cam, scene)) };
  canvas.addEventListener('webglcontextlost', () => { E.lost = true; }); // (the 2D land takes over again)
  // its shaders are made ready in the background, so that the first picture comes without a hitch
  place({ x: 0, y: 9, s: 8, el: 1 }, 800, 600); G.frame(cam, target, 0.016, { flat: true, height: 600 }); try { await FIN.warm(scene, cam); } catch { /* then they are made on the first frame */ }
  return E;
}
