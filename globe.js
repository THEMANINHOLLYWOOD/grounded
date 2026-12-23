// Grounded: the globe of the year page. Plain maths and a 2D canvas, so it opens at once on any phone; the detailed Earth (earth.js,
// WebGL) slides in underneath when it has loaded.
// Shared by the page (year.js: the screen, the picture, the video) and the server (api/year.js: the link's preview).
// Every flight is an arch: a small plane flies it from the first airport to the next and leaves the line behind it. Every airport is a
// candle, taller each visit, and its city's landmark (marks.js) springs up when the plane lands. The same scene can unroll into a flat map.
import { mark, HUES } from './marks.js';
export const YEAR = 2026, KM = 6371, MI = 0.621371;
const D = Math.PI / 180, TAU = Math.PI * 2;
export const INK = '#16191d', CORAL = '#ff6b4a', FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (t) => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); }, out = (t) => 1 - (1 - clamp(t)) ** 3;
export const vec = (lat, lon) => { const c = Math.cos(lat * D); return [c * Math.cos(lon * D), c * Math.sin(lon * D), Math.sin(lat * D)]; };
const merc = (lat) => Math.asinh(Math.tan(clamp(lat, -84, 84) * D)), FLAT = 0.8; // the flat map: one turn of the globe is FLAT * R * 2pi wide
export const pt = (lat, lon) => [...vec(lat, lon), lon * D, merc(lat)]; // a place on both: on the ball, and on the flat map
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const angle = (a, b) => Math.acos(clamp(dot(a, b), -1, 1));
const slerp = (a, b, t, w = angle(a, b)) => { if (w < 1e-6) return a; const s = Math.sin(w) || 1e-6, p = Math.sin((1 - t) * w) / s, q = Math.sin(t * w) / s; return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q]; };

// ---- a year in a link: per flight the two airports, the month (0: not said) and the airline, nine letters each. No days, no flight
// numbers, nothing about who. "SFOJFK3UA" is San Francisco to New York in March on United
export const pack = (fl) => fl.map((f) => f.o + f.d + (f.date ? (+f.date.slice(5, 7)).toString(36) : '0') + (/^[A-Z0-9]{2}$/.test(f.al || '') ? f.al : '--')).join('');
export const MAX = 200;
export function unpack(t) { const s = String(t || '').slice(0, MAX * 9), out = []; for (const m of s.matchAll(/([A-Z]{3})([A-Z]{3})([0-9a-c])([A-Z0-9]{2}|--)/gy)) { const mo = parseInt(m[3], 36); if (m[1] !== m[2]) out.push({ o: m[1], d: m[2], date: mo ? `${YEAR}-${String(mo).padStart(2, '0')}` : '', al: m[4] === '--' ? '' : m[4] }); } return out; }

// ---- flights -> what is drawn and counted. ap(code) gives [code, name, city, country, lat, lon]
export const town = (a) => (a[2] || a[1]).replace(/\s*\(.*\)$/, ''); // "Sydney (Mascot)" is Sydney
export function build(fl, ap) {
  const V = new Map(), seen = new Map(), legs = [], at = (c) => { if (!V.has(c)) { const a = ap(c); V.set(c, { code: c, city: town(a), country: a[3], v: pt(a[4], a[5]), n: 0, first: 0 }); } return V.get(c); };
  for (const f of fl) { if (!f.o || !f.d || f.o === f.d || !ap(f.o) || !ap(f.d)) continue;
    const a = at(f.o), b = at(f.d), w = angle(a.v, b.v), k = [f.o, f.d].sort().join(''), again = seen.get(k) || 0; seen.set(k, again + 1);
    const h = Math.min(0.36, 0.035 + w * 0.3) * (1 + Math.min(again, 5) * 0.16), N = Math.max(18, Math.min(72, Math.round(w * 50))), pts = []; // the same route again: the next arch stands a little higher
    for (let i = 0; i <= N; i++) { const t = i / N, p = slerp(a.v, b.v, t, w), r = 1 + h * Math.sin(Math.PI * t) ** 0.85; pts.push([p[0] * r, p[1] * r, p[2] * r, 0, 0]); }
    { let lo = a.v[3]; for (const p of pts) { const q = Math.atan2(p[1], p[0]); lo += Math.atan2(Math.sin(q - lo), Math.cos(q - lo)); p[3] = lo; p[4] = Math.asinh(p[2] / (Math.hypot(p[0], p[1]) || 1e-6)); } } // unbroken across the date line
    const i = legs.length; for (const q of [a, b]) { if (!q.n) q.first = i; q.n++; } legs.push({ a, b, w, km: w * KM, pts, date: f.date || '', al: f.al || '' }); }
  const km = legs.reduce((s, l) => s + l.km, 0), P = [...V.values()], top = P.slice().sort((x, y) => y.n - x.n)[0], als = {}; for (const l of legs) if (l.al) als[l.al] = (als[l.al] || 0) + 1;
  return { legs, places: P, km, mi: km * MI, cities: new Set(P.map((p) => p.city + p.country)).size, countries: new Set(P.map((p) => p.country)).size, hours: legs.reduce((s, l) => s + 0.5 + l.km / 830, 0), top, long: legs.slice().sort((x, y) => y.w - x.w)[0] || null };
}

// ---- the land: rings of steps in tenths of a degree (world.json) -> points on the ball, long edges filled in so they follow their parallel
export function unpackWorld(w) {
  const ring = (q, line) => { let x = q[0], y = q[1]; const L = [[x, y]]; for (let i = 2; i < q.length; i += 2) { x += q[i]; y += q[i + 1]; L.push([x, y]); }
    const o = []; for (let i = 0; i < L.length; i++) { const [ax, ay] = L[i]; o.push(pt(ay / 10, ax / 10)); const nx = L[i + 1]; if (!nx) continue; const n = Math.floor(Math.max(Math.abs(nx[0] - ax), Math.abs(nx[1] - ay) / 2) / 25); for (let k = 1; k <= n; k++) o.push(pt((ay + (nx[1] - ay) * k / (n + 1)) / 10, (ax + (nx[0] - ax) * k / (n + 1)) / 10)); }
    const c = norm(o.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0])), f = new Float32Array(o.length * 5), b = [9, 9, -9, -9]; let r = 0; o.forEach((p, i) => { f.set(p, i * 5); r = Math.max(r, angle(c, p)); b[0] = Math.min(b[0], p[3]); b[1] = Math.min(b[1], p[4]); b[2] = Math.max(b[2], p[3]); b[3] = Math.max(b[3], p[4]); }); return { f, c, r, b, line }; };
  // the same coasts with less detail, for when the ball is small or unrolling: a step nobody can see is not drawn
  const land = w.land.map((q) => ring(q)), less = (t) => land.filter((q) => q.r > t * 0.7).map((q) => { const F = q.f, o = []; let x = 9, y = 9, z = 9; for (let i = 0; i < F.length; i += 5) if (Math.hypot(F[i] - x, F[i + 1] - y, F[i + 2] - z) > t || i === F.length - 5) { x = F[i]; y = F[i + 1]; z = F[i + 2]; o.push(x, y, z, F[i + 3], F[i + 4]); } return { ...q, f: new Float32Array(o) }; });
  return { land, soft: [[0.005, less(0.005)], [0.012, less(0.012)]], lines: w.states.map((q) => ring(q, true)) };
}

// ---- the camera: a place on the ball held at (x, y) on the screen, how far it leans back, and the ball's radius in pixels
// m: 0 is the globe, 1 the flat map, and anything between is the one unrolling into the other. The flat map repeats sideways, so it has no edge
export function lens(c, tilt, R, x, y, m = 0) {
  const lat = Math.asin(clamp(c[2], -1, 1)), lon = Math.atan2(c[1], c[0]), la = lat - tilt, e = [-Math.sin(lon), Math.cos(lon), 0], f = [Math.cos(la) * Math.cos(lon), Math.cos(la) * Math.sin(lon), Math.sin(la)], n = [-Math.sin(la) * Math.cos(lon), -Math.sin(la) * Math.sin(lon), Math.cos(la)];
  const px = x, py = y + Math.sin(tilt) * R, S = R * FLAT, my = merc(lat / D), near = (lo) => -Math.round((lo - lon) / TAU);
  const to = (p, k = null) => { const z = dot(p, f), u = dot(p, e), v = dot(p, n), h = u * u + v * v, back = z < 0 && h < 1; if (!m) return [px + u * R, py - v * R, z, back];
    let s = 1; if (z < 0 && h < 1) s = 1 / (Math.sqrt(h) || 1); const up = Math.max(0, Math.hypot(p[0], p[1], p[2]) - 1), fx = x + (p[3] + (k ?? near(p[3])) * TAU - lon) * S, fy = y - (p[4] - my) * S - up * R * 0.62;
    return [(px + u * s * R) * (1 - m) + fx * m, (py - v * s * R) * (1 - m) + fy * m, z + (1 - z) * m, back && m < 0.04]; };
  return { e, n, f, R, S, m, lon, lat, my, px, py, x, y, near, to };
}
const leanFor = (w) => (34 - 24 * clamp(w / 2.1)) * D;
// the camera that shows all of these points inside a w by h box
export function frame(points, w, h, whole = false) {
  const s = norm(points.reduce((q, p) => [q[0] + p[0], q[1] + p[1], q[2] + p[2]], [0, 0, 0])); let c = s; const far = points.reduce((m, p) => Math.max(m, angle(norm(p), s)), 0) * 2;
  // the middle of what is spread out, not of where most points are
  if (far > 0.02) { let a = points[0], b = points[0], m = -1; const P = points.length > 60 ? points.filter((_, i) => i % Math.ceil(points.length / 60) === 0) : points; for (const p of P) for (const q of P) { const g = angle(norm(p), norm(q)); if (g > m) { m = g; a = p; b = q; } } const mid = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; if (Math.hypot(...mid) > 0.5) c = norm([norm(mid)[0] * 2 + s[0], norm(mid)[1] * 2 + s[1], norm(mid)[2] * 2 + s[2]]); }
  const tilt = leanFor(far), L = lens(c, tilt, 1, 0, 0), small = Math.min(w, h); let mx = 1e-3, my = 1e-3, hidden = false; for (const p of points) { const [x, y, z] = L.to(p); mx = Math.max(mx, Math.abs(x)); my = Math.max(my, Math.abs(y)); if (z < 0.05) hidden = true; }
  const R = clamp(Math.min(w / 2 / mx, h / 2 / my), small * 0.47, small * (whole ? 7 : 9)); return { c, tilt, R: hidden ? small * 0.47 : R, hidden };
}
// the same on the flat map: cut the world where the widest empty stretch is, and fit what is left
export function frameFlat(points, w, h, whole = false) {
  const wrap = (v) => ((v % TAU) + TAU) % TAU, lo = points.map((p) => wrap(p[3])).sort((a, b) => a - b); let g = -1, at = 0; lo.forEach((v, i) => { const n = i + 1 < lo.length ? lo[i + 1] : lo[0] + TAU; if (n - v > g) { g = n - v; at = i + 1 < lo.length ? lo[i + 1] : lo[0]; } });
  const width = Math.max(0.02, TAU - g), x = at + width / 2, y0 = Math.min(...points.map((p) => p[4])), y1 = Math.max(...points.map((p) => p[4])), small = Math.min(w, h), arch = Math.min(0.2, width * 0.16);
  const S = clamp(Math.min(w / width, h / (y1 - y0 + arch)), small * 0.2, small * (whole ? 6 : 8)), la = Math.atan(Math.sinh((y0 + y1 + arch) / 2)) / D; return { c: vec(la, x / D), tilt: 0, R: S / FLAT, hidden: false };
}
// a camera with weight: it is pulled toward where it should be and never jumps, so one flight runs into the next
export function rig(start) {
  const s = [...start.c, start.tilt, Math.log(start.R), start.x, start.y], v = s.map(() => 0);
  return { get: () => ({ c: norm([s[0], s[1], s[2]]), tilt: s[3], R: Math.exp(s[4]), x: s[5], y: s[6] }), jump(t) { [t.c[0], t.c[1], t.c[2], t.tilt, Math.log(t.R), t.x, t.y].forEach((q, i) => { s[i] = q; v[i] = 0; }); },
    step(t, dt, k = 3) { const g = [...t.c, t.tilt, Math.log(t.R), t.x, t.y]; const cur = norm([s[0], s[1], s[2]]); if (dot(cur, t.c) < -0.8) { g[0] += cur[1]; g[1] -= cur[0]; } // the far side: go round, not through
      for (let n = Math.ceil(dt / 0.008), h = dt / n, j = 0; j < n; j++) for (let i = 0; i < 7; i++) { v[i] += (k * k * (g[i] - s[i]) - 2 * k * v[i]) * h; s[i] += v[i] * h; }
      const l = Math.hypot(s[0], s[1], s[2]); if (l > 0.01) { s[0] /= l; s[1] /= l; s[2] /= l; } } };
}

// ---- drawing
function trace(g, L, r, W, H, k = 0) {
  const { e, n, f, R, px, py, m, S, lon, my } = L, cz = dot(r.c, f), P = r.f; let seen = false, pen = false;
  if (!m) { if (cz < -Math.sin(Math.min(1.57, r.r))) return false; const cx = px + dot(r.c, e) * R, cy = py - dot(r.c, n) * R, rr = Math.min(1, 2 * Math.sin(Math.min(Math.PI, r.r) / 2)) * R + 4; if (r.r < 1 && (cx + rr < 0 || cx - rr > W || cy + rr < 0 || cy - rr > H)) return false; }
  else { const o = k * TAU - lon, x0 = L.x + (r.b[0] + o) * S, x1 = L.x + (r.b[2] + o) * S, y0 = L.y - (r.b[3] - my) * S, y1 = L.y - (r.b[1] - my) * S; if (m === 1 ? x1 < 0 || x0 > W || y1 < 0 || y0 > H : r.line && cz < 0 && m < 0.5) return false; }
  const o = k * TAU - lon, q = 1 - m;
  for (let i = 0; i < P.length; i += 5) { let x, y; if (m === 1) { x = L.x + (P[i + 3] + o) * S; y = L.y - (P[i + 4] - my) * S; seen = true; } else {
      const a = P[i], b = P[i + 1], c = P[i + 2], z = a * f[0] + b * f[1] + c * f[2]; let u = a * e[0] + b * e[1], v = a * n[0] + b * n[1] + c * n[2];
      if (z < 0) { if (r.line && !m) { pen = false; continue; } const w = 1 / (Math.hypot(u, v) || 1); u *= w; v *= w; } else seen = true;
      x = px + u * R; y = py - v * R; if (m) { x = x * q + (L.x + (P[i + 3] + o) * S) * m; y = y * q + (L.y - (P[i + 4] - my) * S) * m; seen = true; } }
    if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; } }
  if (!r.line) g.closePath(); return seen;
}
export function drawLand(g, L, world, W, H, u = 1) {
  // where the graphics chip can, the land is the paper Earth (earth.js); the plain one below stands in until that has loaded, and wherever it cannot
  const E = world.earth, born = E && E.ready ? clamp((performance.now() - E.ready) / 700) : 0, sun = [0.2, L.lon - 0.95]; if (born === 1 && E.onto(g, L, W, H, u, { night: 0.5, sun })) return;
  landPlain(g, L, world, W, H, u); if (born > 0) { g.globalAlpha = born; E.onto(g, L, W, H, u, { night: 0.5, sun }); g.globalAlpha = 1; }
}
function landPlain(g, L, world, W, H, u) {
  const all = L.R < Math.hypot(W, H) && L.m < 1, ks = L.m ? [-1, 0, 1] : [0]; if (all) { g.globalAlpha = (1 - L.m) ** 2; const s = g.createRadialGradient(L.px, L.py - L.R * 0.25, L.R * 0.2, L.px, L.py, L.R); s.addColorStop(0, '#ffffff'); s.addColorStop(0.8, '#fcfbf9'); s.addColorStop(1, '#f3f1ec'); g.fillStyle = s; g.beginPath(); g.arc(L.px, L.py, L.R * (1 + L.m), 0, TAU); g.fill(); g.globalAlpha = 1; }
  let coast = world.land; for (const [t, l] of world.soft || []) if (t * L.R < (L.m > 0 && L.m < 1 ? 4.5 : 0.9)) coast = l;
  // while it unrolls, the far side fades in where it will lie
  const half = L.m > 0 && L.m < 1, behind = (r) => dot(r.c, L.f) < Math.min(0.1, r.r < 1 ? 0 : -0.6), late = clamp((L.m - 0.45) / 0.55) ** 2;
  if (half && late > 0) { g.beginPath(); for (const k of ks) for (const r of coast) if (k !== L.near(Math.atan2(r.c[1], r.c[0])) || behind(r)) trace(g, L, r, W, H, k); g.globalAlpha = late; g.fillStyle = '#eeece6'; g.fill(); g.globalAlpha = 1; }
  g.beginPath(); for (const k of ks) for (const r of coast) if (!half || (k === L.near(Math.atan2(r.c[1], r.c[0])) && !behind(r))) trace(g, L, r, W, H, k);
  // a thin side under the land, as on the map: one shape drawn twice, a little apart
  if (!half || L.m < 0.3 || L.m > 0.7) { g.save(); g.globalAlpha = half ? Math.abs(1 - 2 * L.m) * 2.5 - 1 : 1; g.translate(0, 2.4 * u); g.fillStyle = '#dedbd3'; g.fill(); g.restore(); } g.fillStyle = '#eeece6'; g.fill(); g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineWidth = 0.8 * u; if (!half) g.stroke();
  const k = clamp((L.R / Math.min(W, H) - 0.7) / 0.8) * (half ? Math.abs(1 - 2 * L.m) ** 3 : 1); if (k > 0.02) { g.beginPath(); for (const j of ks) for (const r of world.lines) trace(g, L, r, W, H, j); g.globalAlpha = k; g.lineWidth = 0.7 * u; g.stroke(); g.globalAlpha = 1; }
}
const on = (P, t) => { const N = P.length - 1, f = clamp(t) * N, i = Math.min(N - 1, Math.floor(f)), k = f - i, p = P[i], q = P[i + 1]; return [0, 1, 2, 3, 4].map((j) => p[j] + (q[j] - p[j]) * k); };
const ground = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l, v[3], v[4]]; };
function run(g, L, P, a, b, k, flat) { // the part of an arch from a to b (0..1), on the k-th copy of the map
  const N = P.length - 1, at = (t) => { const v = on(P, t); return L.to(flat ? ground(v) : v, k); };
  let pen = false; const put = (q) => { if (q[3]) { pen = false; return; } if (pen) g.lineTo(q[0], q[1]); else { g.moveTo(q[0], q[1]); pen = true; } };
  put(at(a)); for (let i = Math.ceil(a * N + 1e-6); i < b * N; i++) put(at(i / N)); const end = at(b); put(end); return end;
}
const copies = (L, l) => { const k = L.near(l.pts[l.pts.length >> 1][3]); return L.m ? [k, k - 1, k + 1] : [0]; };
export function drawLeg(g, L, l, grow, strong, u = 1, a = 1) {
  if (grow <= 0) return; g.lineCap = 'round'; g.lineJoin = 'round';
  copies(L, l).forEach((k, i) => { const f = a * (i ? L.m ** 6 : 1); if (f < 0.02) return; g.globalAlpha = f;
    g.strokeStyle = `rgba(22,25,29,${0.05 + 0.05 * strong})`; g.lineWidth = 2 * u; g.beginPath(); run(g, L, l.pts, 0, grow, k, true); g.stroke(); // its shadow on the ground
    g.strokeStyle = CORAL; g.globalAlpha = f * (0.5 + 0.5 * strong); g.lineWidth = (1.5 + 1.1 * strong) * u; g.beginPath(); run(g, L, l.pts, 0, grow, k); g.stroke(); });
  g.globalAlpha = 1;
}
// the plane, from above, nose to the right, about 26 long
let PLANE = null; const plane = () => PLANE || (PLANE = new Path2D('M14 0C14 -1.5 11.5 -2 9 -2L4.6 -2L-2.2 -12.6L-5 -12.6L-1.6 -2L-7.6 -1.7L-10.2 -5.2L-12.2 -5.2L-10.9 0L-12.2 5.2L-10.2 5.2L-7.6 1.7L-1.6 2L-5 12.6L-2.2 12.6L4.6 2L9 2C11.5 2 14 1.5 14 0Z'));
export function drawPlane(g, L, l, t, u = 1, size = 1, a = 1) {
  const k = copies(L, l)[0], p = on(l.pts, t), q = L.to(p, k); if (q[3] || a <= 0) return null; const A = L.to(on(l.pts, t - 0.012), k), B = L.to(on(l.pts, t + 0.012), k), G = L.to(ground(p), k), dx = B[0] - A[0], dy = B[1] - A[1], ang = Math.atan2(dy, dx), up = Math.sin(Math.PI * clamp(t));
  const s = u * size * (0.42 + 0.58 * clamp(up * 2.2)) * (1 + 0.16 * up), bank = 0.9 - 0.12 * Math.sin(t * Math.PI * 2), put = (x, y, k2, fill, line) => { g.save(); g.translate(x, y); g.rotate(ang); g.scale(s * k2, s * k2 * bank); if (line) { g.lineJoin = 'round'; g.lineWidth = 4.2; g.strokeStyle = '#fff'; g.stroke(plane()); } g.fillStyle = fill; g.fill(plane()); g.restore(); };
  g.globalAlpha = a * 0.13; put(G[0], G[1] + 3 * u, 0.82, INK); g.globalAlpha = a; put(q[0], q[1], 1, INK, true); g.globalAlpha = 1; return q;
}
// a landmark standing on (x, y), h high, k from 0 to 1 (and a little past it as it springs up)
const PATHS = new Map(); export function drawMark(g, code, x, y, h, k, lean = 0) {
  if (k <= 0.01) return; const M = mark(code); let A = PATHS.get(M.key); if (!A) PATHS.set(M.key, A = M.art.map(([c, d]) => [c, new Path2D(d)]));
  const s = h / 66; g.save(); g.translate(x, y); g.globalAlpha = clamp(k * 2.5); g.fillStyle = 'rgba(22,25,29,.1)'; g.beginPath(); g.ellipse(0, 1.5 * s, 30 * s * k, 4.5 * s * k, 0, 0, TAU); g.fill(); g.rotate(lean); g.scale(s * (1 + (k - 1) * 0.55), s * k); g.lineJoin = 'round'; g.lineCap = 'round';
  g.strokeStyle = '#fff'; g.lineWidth = 6; for (const [, d] of A) g.stroke(d);
  for (const [c, d] of A) if (c === 'l' || c === 'k') { g.strokeStyle = c === 'k' ? HUES.c : HUES.i; g.lineWidth = 1.3; g.stroke(d); } else { g.fillStyle = HUES[c]; g.fill(d); g.strokeStyle = 'rgba(22,25,29,.3)'; g.lineWidth = 0.7; g.stroke(d); }
  g.restore(); g.globalAlpha = 1;
}
export const pace = (F, t) => (t > F.end - 0.35 ? 2.1 : t < 1.8 ? 3.4 : clamp(9 / F.L, 3.2, 4.6)); // how closely the camera follows
export const spring = (t) => (t <= 0 ? 0 : t >= 1.6 ? 1 : 1 - Math.exp(-6.2 * t) * Math.cos(t * 9.5)); // up, a little too far, and back
export function spark(g, x, y, k, u = 1, r = 30) { if (k <= 0 || k >= 1) return; g.strokeStyle = CORAL; g.globalAlpha = (1 - k) ** 1.5 * 0.7; g.lineWidth = 1.4 * u; g.beginPath(); g.ellipse(x, y, (3 + r * out(k)) * u, (3 + r * out(k)) * u * 0.62, 0, 0, TAU); g.stroke(); g.globalAlpha = 1; } // a landing: one ring on the ground
const tall = (n) => 5 + 4.2 * Math.sqrt(n);
export function drawCandle(g, x, y, lit, n, t, u = 1) {
  const s = out(lit), h = tall(n) * s * u, w = 3.4 * u; if (s <= 0) return; g.globalAlpha = clamp(lit * 3);
  g.fillStyle = 'rgba(22,25,29,.13)'; g.beginPath(); g.ellipse(x, y + 0.6 * u, 4.6 * u, 1.9 * u, 0, 0, TAU); g.fill();
  g.fillStyle = '#fffaf0'; g.strokeStyle = 'rgba(22,25,29,.2)'; g.lineWidth = 0.7 * u; g.beginPath(); g.rect(x - w / 2, y - h, w, h); g.fill(); g.stroke();
  const fl = 1 + 0.07 * Math.sin(t * 9 + x) + 0.05 * Math.sin(t * 15.7 + y), fh = 8.4 * u * s * fl, fy = y - h - 0.6 * u, glow = g.createRadialGradient(x, fy - fh * 0.4, 0, x, fy - fh * 0.4, 13 * u * s + 0.01); glow.addColorStop(0, 'rgba(242,154,31,.36)'); glow.addColorStop(1, 'rgba(242,154,31,0)'); g.fillStyle = glow; g.beginPath(); g.arc(x, fy - fh * 0.4, 13 * u, 0, TAU); g.fill();
  g.fillStyle = '#f29a1f'; g.beginPath(); g.moveTo(x, fy - fh); g.bezierCurveTo(x + 3.6 * u, fy - fh * 0.45, x + 2.6 * u, fy, x, fy); g.bezierCurveTo(x - 2.6 * u, fy, x - 3.6 * u, fy - fh * 0.45, x, fy - fh); g.fill();
  g.fillStyle = '#fff3cf'; g.beginPath(); g.ellipse(x, fy - fh * 0.27, 1.2 * u, fh * 0.2, 0, 0, TAU); g.fill(); g.globalAlpha = 1;
}
// airport codes beside their candles: the most visited first, and only where there is room. Two names never touch
export function drawNames(g, list, box, u = 1) {
  const used = list.map((q) => (q.h ? [q.x - q.h * 0.5, q.y - q.h, q.x + q.h * 0.5, q.y + 2 * u] : [q.x - 4 * u, q.y - (tall(q.n) + 9) * u, q.x + 4 * u, q.y + 3 * u])); g.font = `600 ${11 * u}px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  for (const q of list.slice().sort((a, b) => !!b.h - !!a.h || b.hot - a.hot || b.n - a.n)) { const w = g.measureText(q.name).width, own = used[list.indexOf(q)];
    for (const [x, y] of q.h ? [[q.x - w / 2, q.y + 10 * u], [q.x + q.h * 0.46 + 5 * u, q.y - 6 * u], [q.x - q.h * 0.46 - 5 * u - w, q.y - 6 * u]] : [[q.x + 7 * u, q.y - 4 * u], [q.x - 7 * u - w, q.y - 4 * u], [q.x - w / 2, q.y + 10 * u]]) { const r = [x - 2 * u, y - 7 * u, x + w + 2 * u, y + 7 * u]; if (r[0] < box[0] || r[2] > box[2] || r[1] < box[1] || r[3] > box[3] || used.some((o) => o !== own && r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1])) continue;
      used.push(r); g.globalAlpha = q.a; g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 3.4 * u; g.strokeText(q.name, x, y); g.fillStyle = INK; g.fillText(q.name, x, y); g.globalAlpha = 1; break; } }
}

// ---- the film of a year: when each flight grows, and one picture of it at any moment. Used for the screen, the still and the video
export function film(Y) { const n = Y.legs.length, L = clamp(23 / Math.max(1, n), 0.34, 2.7), G = L * 0.8, at = (i) => 1.8 + i * L, end = at(Math.max(0, n - 1)) + G + 0.95; return { n, L, G, at, end, total: end + 5, near: Math.max(1, Math.round(1.5 / L)), grow: (i, t) => { const k = clamp((t - at(i)) / G); return k * k * (3 - 2 * k); }, now: (t) => clamp(Math.floor((t - 1.8 + L * 0.1) / L), 0, n - 1) }; }
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const num = (n) => Math.round(n).toLocaleString('en-US'), plural = (n, one, many = one + 's') => (n === 1 ? one : many);
// where the globe may be on the screen, between the words above and the words below
export const stage = (W, H, o) => { const u = o.u, x0 = 26 * u, y0 = o.top + 146 * u, y1 = H - o.bottom - 92 * u; return { x: W / 2, y: (y0 + y1) / 2, w: W - x0 * 2, h: Math.max(120, y1 - y0) }; };
export function aim(Y, F, t, box, flat = false) { // where the camera should be looking at t
  const fit = flat ? frameFlat : frame, size = box.w + 'x' + box.h + flat; let f; if (!Y.aims) Y.aims = new Map(); const keep = (k, fn) => { const q = k + ':' + size; if (!Y.aims.has(q)) Y.aims.set(q, fn()); return Y.aims.get(q); };
  if (t >= F.end - 0.35 || !F.n) f = keep('all', () => fit(Y.legs.flatMap((l) => l.pts.filter((_, i, a) => i % 6 === 0 || i === a.length - 1)), box.w, box.h, true));
  else { const i = F.now(t); f = keep(i, () => fit(Y.legs.slice(i, i + F.near).flatMap((l) => l.pts), box.w * 0.86, box.h * 0.72));
    // it leans after the plane, and moves in a little as it lands
    if (F.L > 0.8) { const k = F.grow(i, t), p = ground(on(Y.legs[i].pts, k)), w = 0.3 + 0.25 * k; f = { ...f, c: flat ? f.c : norm([f.c[0] + (p[0] - f.c[0]) * w, f.c[1] + (p[1] - f.c[1]) * w, f.c[2] + (p[2] - f.c[2]) * w]), R: f.R * (1 + 0.1 * ease((k - 0.5) * 2)) }; } }
  return { ...f, x: box.x, y: box.y };
}
// before the first flight the globe is small and turned away, and swings in
export const far = (a) => { const la = Math.asin(a.c[2]) / D, lo = Math.atan2(a.c[1], a.c[0]) / D; return { ...a, c: vec(la * 0.4, lo + 100), tilt: 0.2, R: a.R * 0.2 }; };
const words = (g, s, x, y, w, px, weight, color, align = 'left') => { let p = px; do { g.font = `${weight} ${p}px ${FONT}`; p *= 0.94; } while (g.measureText(s).width > w && p > px * 0.45); g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); return g.measureText(s).width; }; // always fits its room
const label = (g, s, x, y, u, color = 'rgba(22,25,29,.5)', align = 'left') => { g.font = `500 ${9.5 * u}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; try { g.letterSpacing = `${2.2 * u}px`; } catch { /* an older browser: plain spacing */ } g.fillText(s, x, y); try { g.letterSpacing = '0px'; } catch { /* same */ } };
// o: u the unit, top and bottom room, m the flat map (0..1), sel the city or flight being looked at, still: one picture, nothing eases in, calm: less motion was asked for
export function paint(g, W, H, Y, F, t, clock, cam, world, o) {
  const u = o.u, m = o.m || 0, L = lens(cam.c, cam.tilt, cam.R, cam.x, cam.y, m), done = ease((t - F.end) / 1.1), sel = o.sel || null; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); drawLand(g, L, world, W, H, u);
  const hot = (i) => 1 - ease((t - F.at(i) - F.G) / 0.9), names = [], cur = F.now(t), mine = (l) => !sel || sel === l || sel === l.a || sel === l.b, playing = t < F.end;
  for (let i = 0; i < F.n; i++) { const k = F.grow(i, t); if (k <= 0) break; const l = Y.legs[i]; drawLeg(g, L, l, k, sel ? (mine(l) ? 1 : 0) : Math.max(hot(i), done * 0.45), u, mine(l) ? 1 : 0.22); }
  const inside = (q, r) => q[0] > -r && q[0] < W + r && q[1] > -r && q[1] < H + r;
  for (const p of Y.places) { const lit = (t - F.at(p.first) + 0.6) / 0.6; p.at = null; if (lit <= 0) { p.k = 0; continue; } const c = L.m ? L.near(p.v[3]) : 0, q = L.to(p.v, c); if (q[2] < 0.04 || !inside(q, 90 * u)) continue;
    let n = 0, h = 0, up = 0; for (let i = 0; i < F.n; i++) { const l = Y.legs[i]; if (l.a !== p && l.b !== p) continue; const land = F.at(i) + F.G * 0.9, k = clamp((t - (l.a === p ? F.at(i) - 0.6 : land)) / 0.5); if (k <= 0) break; n += out(k); h = Math.max(h, hot(i));
      // it stands from the landing until the plane is well on its way to the next place
      const go = i + 1 < F.n ? F.at(i + 1) + F.G * 0.5 : 1e9; if (l.b === p) up = Math.max(up, spring((t - land) / 0.62) * (1 - ease((t - go) / 0.4))); if (!i && l.a === p) up = Math.max(up, spring((t - F.at(0) + 0.6) / 0.62) * (1 - ease((t - F.at(0) - F.G * 0.55) / 0.4)));
      if (l.b === p) spark(g, q[0], q[1], (t - land) / 0.9, u); }
    p.at = q; names.push({ p, x: q[0], y: q[1], n: Math.max(1, n), name: p.code, a: clamp(lit), hot: done ? 0 : Math.round(h * 4), lit, up, dim: sel && sel !== p && !Y.legs.some((l) => (l === sel || (sel === l.a || sel === l.b)) && (l.a === p || l.b === p)) }); }
  // once it is over, the most visited cities keep their landmark standing, as many as there is room for
  if (done > 0 || sel) { const used = []; for (const q of names.slice().sort((a, b) => (b.p === sel) - (a.p === sel) || (b.p.end || 0) - (a.p.end || 0) || b.p.n - a.p.n)) { const s = q.p === sel ? 74 * u : 38 * u, r = [q.x - s * 0.5, q.y - s, q.x + s * 0.5, q.y + 4 * u], ok = (q.p === sel || done > 0) && !used.some((o2) => r[0] < o2[2] && r[2] > o2[0] && r[1] < o2[3] && r[3] > o2[1]); q.p.end = ok ? 1 : 0; if (ok) used.push(r); q.want = ok ? s / (60 * u) : 0; } }
  for (const q of names) { const p = q.p, goal = playing && !sel ? q.up : Math.max(q.want || 0, 0); // while it plays it follows the film exactly; after, it eases
    if (o.still || (playing && !sel)) p.k = goal; else { const d = goal - (p.k || 0); p.kv = ((p.kv || 0) + d * 0.11) * 0.72; p.k = (p.k || 0) + p.kv; } q.h = p.k > 0.12 ? 60 * u * p.k : 0; }
  names.sort((a, b) => a.y - b.y);
  for (const q of names) { g.globalAlpha = 1; if (!q.h) drawCandle(g, q.x, q.y, q.lit * (q.dim ? 0.3 : 1), q.n, clock, u); }
  for (const q of names) if (q.h) drawMark(g, q.name, q.x, q.y, 60 * u * Math.max(0.5, Math.min(1.25, playing && !sel ? 1 : q.p.k)), playing && !sel ? q.p.k : Math.min(1.12, q.p.k / 0.6), playing || o.calm ? 0 : 0.012 * Math.sin(clock * 1.7 + q.x));
  if (playing && t > F.at(0) - 0.6) { const l = Y.legs[cur], k = F.grow(cur, t), a = clamp((t - F.at(cur) + 0.2) / 0.2) * (1 - clamp((t - F.at(cur) - F.G) / 0.25)); drawPlane(g, L, l, k, u, 1.05, a); }
  // and then the whole year flies at once, over and over
  if (!playing && F.n && !o.calm) { const list = sel && sel.pts ? [sel] : Y.legs, step = Math.max(1, Math.ceil(list.length / 40)); for (let i = 0; i < list.length; i += step) { const l = list[i]; if (!mine(l)) continue; const T2 = 3.2 + l.w * 4.5, k = ((clock + i * 1.37) % T2) / T2, a = clamp(k * 9) * clamp((1 - k) * 9) * clamp((t - F.end) / 1.4); drawPlane(g, L, l, k, u, sel === l ? 1 : 0.6, a); } }
  const X = 24 * u, T = o.top, B = H - o.bottom; drawNames(g, names, [4 * u, T + 128 * u, W - 4 * u, B - 78 * u], u);
  // the words stand on white that fades out, so nothing on the globe ever runs under them
  for (const [y0, y1] of [[T + 158 * u, T + 104 * u], [B - 112 * u, B - 70 * u]]) { const s = g.createLinearGradient(0, y0, 0, y1); s.addColorStop(0, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(255,255,255,.96)'); g.fillStyle = s; if (y1 < y0) g.fillRect(0, 0, W, y0); else g.fillRect(0, y0, W, H - y0); }
  if (!F.n || o.bare) return L; const i = F.now(t), l = Y.legs[i], w = W - X * 2, inn = clamp((t - 0.25) / 0.5) * (1 - clamp((t - F.end + 0.35) / 0.35)); label(g, `GROUNDED ${YEAR}`, X, T + 22 * u, u);
  if (inn > 0) { // while it plays: the month, the flight, the miles so far
    const born = F.at(i) - F.L * 0.12, sw = i ? clamp((t - born) / Math.min(0.3, F.L * 0.5)) : 1, mi = Y.legs.reduce((s, q, j) => s + q.km * F.grow(j, t), 0) * MI, mo = l.date ? MONTHS[+l.date.slice(5, 7) - 1] : '', pm = i && Y.legs[i - 1].date ? MONTHS[+Y.legs[i - 1].date.slice(5, 7) - 1] : '', a = mo === pm ? 1 : sw;
    g.globalAlpha = inn * a; words(g, mo || `Flight ${i + 1}`, X, T + (68 + 5 * (1 - a)) * u, w, 42 * u, 200, INK);
    g.globalAlpha = inn; words(g, `${i + 1} of ${F.n}`, X, T + 92 * u, w, 13 * u, 400, 'rgba(22,25,29,.55)');
    g.globalAlpha = inn * (0.15 + 0.85 * sw); words(g, `${l.a.city} → ${l.b.city}`, X, B - 38 * u, w, 19 * u, 500, INK);
    g.globalAlpha = inn; words(g, `${num(mi)} miles so far`, X, B - 16 * u, w, 13 * u, 400, 'rgba(22,25,29,.55)'); g.globalAlpha = 1; }
  if (done > 0) { // and at the end: every flight, and what it came to
    const k = (d) => ease((t - F.end - d) / 0.8), n = Math.round(F.n * out((t - F.end) / 1.1)); g.globalAlpha = done; const nw = words(g, String(Math.max(1, n)), X, T + (80 + 6 * (1 - done)) * u, w * 0.6, 62 * u, 200, INK); words(g, plural(F.n, 'flight'), X + nw + 9 * u, T + (80 + 6 * (1 - done)) * u, w - nw - 9 * u, 24 * u, 300, INK);
    g.globalAlpha = k(0.15); words(g, Y.km > 36000 ? `${(Y.km / 40075).toFixed(1)} times around the Earth.` : `${Math.max(1, Math.round(Y.km / 400.75))}% of the way around the Earth.`, X, T + 106 * u, w, 14 * u, 400, 'rgba(22,25,29,.62)');
    const S = [[num(Y.mi * out((t - F.end) / 1.6)), plural(Math.round(Y.mi), 'mile')], [String(Y.cities), plural(Y.cities, 'city', 'cities')], Y.countries > 1 ? [String(Y.countries), 'countries'] : [`${num(Y.hours)}`, plural(Math.round(Y.hours), 'hour up', 'hours up')]], cw = [0.46, 0.25, 0.29]; let x = X;
    S.forEach(([a, b], j) => { g.globalAlpha = k(0.25 + j * 0.12); words(g, a, x, B - 34 * u, w * cw[j] - 10 * u, 25 * u, 300, INK); words(g, b, x, B - 16 * u, w * cw[j] - 10 * u, 12 * u, 400, 'rgba(22,25,29,.55)'); x += w * cw[j]; }); g.globalAlpha = 1; }
  if (o.foot) label(g, o.foot, X, H - o.bottom + 24 * u, u); return L;
}

// ---- tapping your flights in: the airports you can touch, what you have so far, and the flight being drawn. s: { dots, at, legs, fresh, age }
export function paintTap(g, W, H, cam, world, s, clock, o) {
  const u = o.u, L = lens(cam.c, cam.tilt, cam.R, cam.x, cam.y, o.m || 0), z = L.R / Math.min(W, H); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); drawLand(g, L, world, W, H, u);
  const many = z < 0.7 ? 70 : z < 1.2 ? 150 : z < 2.2 ? 320 : z < 4 ? 800 : 4000, seen = new Set(), names = []; s.hits = [];
  for (const l of s.legs) if (l !== s.fresh) drawLeg(g, L, l, 1, 0.1, u, 0.5);
  if (s.fresh) drawLeg(g, L, s.fresh, ease(s.age / 1.5), 1, u);
  g.fillStyle = 'rgba(22,25,29,.42)'; s.dots.forEach((d, i) => { const own = s.lit.get(d.code); if (i >= many && !own && d.code !== s.at) return; const q = L.to(d.v); if (q[2] < 0.08 || q[0] < -9 || q[0] > W + 9 || q[1] < -9 || q[1] > H + 9) return; s.hits.push([q[0], q[1], d.code, i]); seen.add(d.code);
    if (!own && d.code !== s.at) { g.beginPath(); g.arc(q[0], q[1], (i < 60 ? 2.5 : i < 320 ? 2 : 1.6) * u, 0, TAU); g.fill(); } if (own || i < many * 0.45 || z > 6) names.push({ x: q[0], y: q[1] + (own ? 0 : 3 * u), n: own || 0.01, name: d.code, a: own ? 1 : 0.62, hot: d.code === s.at ? 9 : own ? 2 : 1 - i / 5000, own, h: d.code === s.at ? 60 * u : 0 }); });
  names.sort((a, b) => a.y - b.y); for (const q of names) if (q.own && !q.h) drawCandle(g, q.x, q.y, 1, q.own, clock, u);
  const at = names.find((q) => q.h); if (at) { const k = (clock % 2.2) / 2.2; spark(g, at.x, at.y, k, u, 26); drawMark(g, s.at, at.x, at.y, 60 * u, spring((s.age - (s.fresh ? 1.25 : 0)) / 0.62)); if (s.fresh && s.age < 1.35) at.h = 0; }
  const veil = g.createLinearGradient(0, 0, 0, o.top + 120 * u); veil.addColorStop(0, 'rgba(255,255,255,.96)'); veil.addColorStop(0.62, 'rgba(255,255,255,.88)'); veil.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = veil; g.fillRect(0, 0, W, o.top + 120 * u); // room for the question
  drawNames(g, names, [4 * u, o.top + 100 * u, W - 4 * u, H - 40 * u], u); if (s.fresh && s.age < 1.7) drawPlane(g, L, s.fresh, ease(s.age / 1.5), u, 1.05, clamp((1.7 - s.age) / 0.2)); return L;
}

