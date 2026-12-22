// Grounded: the globe of the year page. Plain maths and a 2D canvas, no WebGL, so it opens at once and runs smoothly on any phone.
// Shared by the page (year.js: the screen, the picture, the video) and the server (api/year.js: the link's preview).
// Every flight is an arch: it grows out of both cities at once and closes in the middle. Every airport is a candle, taller each visit.
export const YEAR = 2026, KM = 6371, MI = 0.621371;
const D = Math.PI / 180, TAU = Math.PI * 2;
export const INK = '#16191d', CORAL = '#ff6b4a', FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (t) => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); }, out = (t) => 1 - (1 - clamp(t)) ** 3;
export const vec = (lat, lon) => { const c = Math.cos(lat * D); return [c * Math.cos(lon * D), c * Math.sin(lon * D), Math.sin(lat * D)]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const angle = (a, b) => Math.acos(clamp(dot(a, b), -1, 1));
const slerp = (a, b, t, w = angle(a, b)) => { if (w < 1e-6) return a; const s = Math.sin(w) || 1e-6, p = Math.sin((1 - t) * w) / s, q = Math.sin(t * w) / s; return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q]; };

// ---- a year in a link: per flight the two airports, the month (0: not said) and the airline, nine letters each. No days, no flight
// numbers, nothing about who. "SFOJFK3UA" is San Francisco to New York in March on United
export const pack = (fl) => fl.map((f) => f.o + f.d + (f.date ? (+f.date.slice(5, 7)).toString(36) : '0') + (/^[A-Z0-9]{2}$/.test(f.al || '') ? f.al : '--')).join('');
export const MAX = 200;
export function unpack(t) { const s = String(t || '').slice(0, MAX * 9), out = []; for (const m of s.matchAll(/([A-Z]{3})([A-Z]{3})([0-9a-c])([A-Z0-9]{2}|--)/gy)) { const mo = parseInt(m[3], 36); if (m[1] !== m[2]) out.push({ o: m[1], d: m[2], date: mo ? `${YEAR}-${String(mo).padStart(2, '0')}` : '', al: m[4] === '--' ? '' : m[4] }); } return out; }

// ---- flights -> what is drawn and counted. ap(code) gives [code, name, city, country, lat, lon]
export function build(fl, ap) {
  const V = new Map(), seen = new Map(), legs = [], at = (c) => { if (!V.has(c)) { const a = ap(c); V.set(c, { code: c, city: a[2] || a[1], country: a[3], v: vec(a[4], a[5]), n: 0, first: 0 }); } return V.get(c); };
  for (const f of fl) { if (!f.o || !f.d || f.o === f.d || !ap(f.o) || !ap(f.d)) continue;
    const a = at(f.o), b = at(f.d), w = angle(a.v, b.v), k = [f.o, f.d].sort().join(''), again = seen.get(k) || 0; seen.set(k, again + 1);
    const h = Math.min(0.36, 0.035 + w * 0.3) * (1 + Math.min(again, 5) * 0.16), N = Math.max(18, Math.min(72, Math.round(w * 50))), pts = []; // the same route again: the next arch stands a little higher
    for (let i = 0; i <= N; i++) { const t = i / N, p = slerp(a.v, b.v, t, w), r = 1 + h * Math.sin(Math.PI * t) ** 0.85; pts.push([p[0] * r, p[1] * r, p[2] * r]); }
    const i = legs.length; for (const q of [a, b]) { if (!q.n) q.first = i; q.n++; } legs.push({ a, b, w, km: w * KM, pts, date: f.date || '', al: f.al || '' }); }
  const km = legs.reduce((s, l) => s + l.km, 0), P = [...V.values()], top = P.slice().sort((x, y) => y.n - x.n)[0], als = {}; for (const l of legs) if (l.al) als[l.al] = (als[l.al] || 0) + 1;
  return { legs, places: P, km, mi: km * MI, cities: new Set(P.map((p) => p.city + p.country)).size, countries: new Set(P.map((p) => p.country)).size, hours: legs.reduce((s, l) => s + 0.5 + l.km / 830, 0), top, long: legs.slice().sort((x, y) => y.w - x.w)[0] || null };
}

// ---- the land: rings of steps in tenths of a degree (world.json) -> points on the ball, long edges filled in so they follow their parallel
export function unpackWorld(w) {
  const ring = (q, line) => { let x = q[0], y = q[1]; const L = [[x, y]]; for (let i = 2; i < q.length; i += 2) { x += q[i]; y += q[i + 1]; L.push([x, y]); }
    const o = []; for (let i = 0; i < L.length; i++) { const [ax, ay] = L[i]; o.push(vec(ay / 10, ax / 10)); const nx = L[i + 1]; if (!nx) continue; const n = Math.floor(Math.max(Math.abs(nx[0] - ax), Math.abs(nx[1] - ay) / 2) / 25); for (let k = 1; k <= n; k++) o.push(vec((ay + (nx[1] - ay) * k / (n + 1)) / 10, (ax + (nx[0] - ax) * k / (n + 1)) / 10)); }
    const c = norm(o.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0])), f = new Float32Array(o.length * 3); let r = 0; o.forEach((p, i) => { f.set(p, i * 3); r = Math.max(r, angle(c, p)); }); return { f, c, r, line }; };
  return { land: w.land.map((q) => ring(q)), lines: w.states.map((q) => ring(q, true)) };
}

// ---- the camera: a place on the ball held at (x, y) on the screen, how far it leans back, and the ball's radius in pixels
export function lens(c, tilt, R, x, y) {
  const lat = Math.asin(clamp(c[2], -1, 1)), lon = Math.atan2(c[1], c[0]), la = lat - tilt, e = [-Math.sin(lon), Math.cos(lon), 0], f = [Math.cos(la) * Math.cos(lon), Math.cos(la) * Math.sin(lon), Math.sin(la)], n = [-Math.sin(la) * Math.cos(lon), -Math.sin(la) * Math.sin(lon), Math.cos(la)];
  const px = x, py = y + Math.sin(tilt) * R; return { e, n, f, R, px, py, to: (p) => { const z = dot(p, f), u = dot(p, e), v = dot(p, n); return [px + u * R, py - v * R, z, z < 0 && u * u + v * v < 1]; } };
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
// a camera with weight: it is pulled toward where it should be and never jumps, so one flight runs into the next
export function rig(start) {
  const s = [...start.c, start.tilt, Math.log(start.R), start.x, start.y], v = s.map(() => 0);
  return { get: () => ({ c: norm([s[0], s[1], s[2]]), tilt: s[3], R: Math.exp(s[4]), x: s[5], y: s[6] }), jump(t) { [t.c[0], t.c[1], t.c[2], t.tilt, Math.log(t.R), t.x, t.y].forEach((q, i) => { s[i] = q; v[i] = 0; }); },
    step(t, dt, k = 3) { const g = [...t.c, t.tilt, Math.log(t.R), t.x, t.y]; const cur = norm([s[0], s[1], s[2]]); if (dot(cur, t.c) < -0.8) { g[0] += cur[1]; g[1] -= cur[0]; } // the far side: go round, not through
      for (let n = Math.ceil(dt / 0.008), h = dt / n, j = 0; j < n; j++) for (let i = 0; i < 7; i++) { v[i] += (k * k * (g[i] - s[i]) - 2 * k * v[i]) * h; s[i] += v[i] * h; }
      const l = Math.hypot(s[0], s[1], s[2]); if (l > 0.01) { s[0] /= l; s[1] /= l; s[2] /= l; } } };
}

// ---- drawing
function trace(g, L, r, W, H) {
  const { e, n, f, R, px, py } = L, cz = dot(r.c, f); if (cz < -Math.sin(Math.min(1.57, r.r))) return false;
  const cx = px + dot(r.c, e) * R, cy = py - dot(r.c, n) * R, rr = Math.min(1, 2 * Math.sin(Math.min(Math.PI, r.r) / 2)) * R + 4; if (r.r < 1 && (cx + rr < 0 || cx - rr > W || cy + rr < 0 || cy - rr > H)) return false;
  const P = r.f; let seen = false, pen = false;
  for (let i = 0; i < P.length; i += 3) { const a = P[i], b = P[i + 1], c = P[i + 2], z = a * f[0] + b * f[1] + c * f[2]; let u = a * e[0] + b * e[1], v = a * n[0] + b * n[1] + c * n[2];
    if (z < 0) { if (r.line) { pen = false; continue; } const k = 1 / (Math.hypot(u, v) || 1); u *= k; v *= k; } else seen = true;
    const x = px + u * R, y = py - v * R; if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; } }
  if (!r.line) g.closePath(); return seen;
}
export function drawLand(g, L, world, W, H, u = 1) {
  const all = L.R < Math.hypot(W, H);
  if (all) { const s = g.createRadialGradient(L.px, L.py - L.R * 0.25, L.R * 0.2, L.px, L.py, L.R); s.addColorStop(0, '#ffffff'); s.addColorStop(0.8, '#fcfbf9'); s.addColorStop(1, '#f3f1ec'); g.fillStyle = s; g.beginPath(); g.arc(L.px, L.py, L.R, 0, TAU); g.fill(); }
  const R = []; g.beginPath(); for (const r of world.land) if (trace(g, L, r, W, H)) R.push(r);
  // a thin side under the land, as on the map: one shape drawn twice, a little apart
  g.save(); g.translate(0, 2.4 * u); g.fillStyle = '#dedbd3'; g.fill(); g.restore(); g.fillStyle = '#eeece6'; g.fill(); g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineWidth = 0.8 * u; g.stroke();
  const k = clamp((L.R / Math.min(W, H) - 0.7) / 0.8); if (k > 0) { g.beginPath(); for (const r of world.lines) trace(g, L, r, W, H); g.globalAlpha = k; g.lineWidth = 0.7 * u; g.stroke(); g.globalAlpha = 1; }
}
function run(g, L, P, a, b, flat) { // the part of an arch from a to b (0..1)
  const N = P.length - 1, at = (t) => { const f = clamp(t) * N, i = Math.min(N - 1, Math.floor(f)), k = f - i, p = P[i], q = P[i + 1]; let v = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]; if (flat) v = norm(v); return L.to(v); };
  let pen = false; const put = (q) => { if (q[3]) { pen = false; return; } if (pen) g.lineTo(q[0], q[1]); else { g.moveTo(q[0], q[1]); pen = true; } };
  put(at(a)); for (let i = Math.ceil(a * N + 1e-6); i < b * N; i++) put(at(i / N)); const end = at(b); put(end); return end;
}
export function drawLeg(g, L, l, grow, strong, u = 1) {
  if (grow <= 0) return; const half = grow / 2; g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = `rgba(22,25,29,${0.05 + 0.05 * strong})`; g.lineWidth = 2 * u; g.beginPath(); run(g, L, l.pts, 0, half, true); run(g, L, l.pts, 1 - half, 1, true); g.stroke(); // its shadow on the ground
  g.strokeStyle = CORAL; g.globalAlpha = 0.5 + 0.5 * strong; g.lineWidth = (1.5 + 1.1 * strong) * u; g.beginPath(); const p = run(g, L, l.pts, 0, half), q = run(g, L, l.pts.slice().reverse(), 0, half); g.stroke(); g.globalAlpha = 1;
  if (grow < 1) for (const t of [p, q]) if (!t[3]) { g.fillStyle = CORAL; g.beginPath(); g.arc(t[0], t[1], 2.7 * u, 0, TAU); g.fill(); }
}
export function spark(g, L, l, k, u = 1) { if (k <= 0 || k >= 1) return; const q = L.to(l.pts[l.pts.length >> 1]); if (q[3]) return; g.strokeStyle = CORAL; g.globalAlpha = (1 - k) ** 1.5 * 0.8; g.lineWidth = 1.4 * u; g.beginPath(); g.arc(q[0], q[1], (3 + 17 * out(k)) * u, 0, TAU); g.stroke(); g.globalAlpha = 1; } // the two halves meet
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
  const used = list.map((q) => [q.x - 4 * u, q.y - (tall(q.n) + 9) * u, q.x + 4 * u, q.y + 3 * u]); g.font = `600 ${11 * u}px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  for (const q of list.slice().sort((a, b) => b.hot - a.hot || b.n - a.n)) { const w = g.measureText(q.name).width, own = used[list.indexOf(q)];
    for (const [x, y] of [[q.x + 7 * u, q.y - 4 * u], [q.x - 7 * u - w, q.y - 4 * u], [q.x - w / 2, q.y + 10 * u]]) { const r = [x - 2 * u, y - 7 * u, x + w + 2 * u, y + 7 * u]; if (r[0] < box[0] || r[2] > box[2] || r[1] < box[1] || r[3] > box[3] || used.some((o) => o !== own && r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1])) continue;
      used.push(r); g.globalAlpha = q.a; g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 3.4 * u; g.strokeText(q.name, x, y); g.fillStyle = INK; g.fillText(q.name, x, y); g.globalAlpha = 1; break; } }
}

// ---- the film of a year: when each flight grows, and one picture of it at any moment. Used for the screen, the still and the video
export function film(Y) { const n = Y.legs.length, L = clamp(17 / Math.max(1, n), 0.34, 1.9), G = Math.max(L * 0.92, 0.85), at = (i) => 0.9 + i * L, end = at(Math.max(0, n - 1)) + G + 0.45; return { n, L, G, at, end, total: end + 4.2, near: Math.max(1, Math.round(1.5 / L)), grow: (i, t) => ease((t - at(i)) / G), now: (t) => clamp(Math.floor((t - 0.9 + L * 0.12) / L), 0, n - 1) }; }
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const num = (n) => Math.round(n).toLocaleString('en-US'), plural = (n, one, many = one + 's') => (n === 1 ? one : many);
// where the globe may be on the screen, between the words above and the words below
export const stage = (W, H, o) => { const u = o.u, x0 = 26 * u, y0 = o.top + 146 * u, y1 = H - o.bottom - 92 * u; return { x: W / 2, y: (y0 + y1) / 2, w: W - x0 * 2, h: Math.max(120, y1 - y0) }; };
export function aim(Y, F, t, box) { // where the camera should be looking at t
  let f; if (t >= F.end - 0.25 || !F.n) { f = Y.all && Y.allBox === box.w + 'x' + box.h ? Y.all : (Y.all = frame(Y.legs.flatMap((l) => l.pts.filter((_, i, a) => i % 6 === 0 || i === a.length - 1)), box.w, box.h, true)); Y.allBox = box.w + 'x' + box.h; }
  else { const i = F.now(t), key = i + ':' + box.w + 'x' + box.h; if (!Y.aims) Y.aims = new Map(); f = Y.aims.get(key); if (!f) { f = frame(Y.legs.slice(i, i + F.near).flatMap((l) => l.pts), box.w * 0.88, box.h * 0.84); Y.aims.set(key, f); } }
  return { ...f, x: box.x, y: box.y };
}
const words = (g, s, x, y, w, px, weight, color, align = 'left') => { let p = px; do { g.font = `${weight} ${p}px ${FONT}`; p *= 0.94; } while (g.measureText(s).width > w && p > px * 0.45); g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); return g.measureText(s).width; }; // always fits its room
const label = (g, s, x, y, u, color = 'rgba(22,25,29,.5)', align = 'left') => { g.font = `500 ${9.5 * u}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; try { g.letterSpacing = `${2.2 * u}px`; } catch { /* an older browser: plain spacing */ } g.fillText(s, x, y); try { g.letterSpacing = '0px'; } catch { /* same */ } };
export function paint(g, W, H, Y, F, t, clock, cam, world, o) {
  const u = o.u, L = lens(cam.c, cam.tilt, cam.R, cam.x, cam.y), done = ease((t - F.end) / 1.1); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); drawLand(g, L, world, W, H, u);
  const hot = (i) => 1 - ease((t - F.at(i) - F.G) / 0.9), names = [];
  for (let i = 0; i < F.n; i++) { const k = F.grow(i, t); if (k <= 0) break; drawLeg(g, L, Y.legs[i], k, Math.max(hot(i), done * 0.45), u); }
  for (let i = Math.max(0, F.now(t) - 6); i < F.n; i++) spark(g, L, Y.legs[i], (t - F.at(i) - F.G * 0.86) / 0.8, u);
  for (const p of Y.places) { const lit = (t - F.at(p.first) + 0.35) / 0.6; if (lit <= 0) continue; const q = L.to(p.v); if (q[2] < 0.04) continue;
    let n = 0, h = 0; for (let i = 0; i < F.n; i++) { const l = Y.legs[i]; if (l.a !== p && l.b !== p) continue; const k = clamp((t - F.at(i) + 0.35) / 0.6); if (k <= 0) break; n += out(k); h = Math.max(h, hot(i)); } names.push({ x: q[0], y: q[1], n: Math.max(1, n), name: p.code, a: clamp(lit), hot: done ? 0 : Math.round(h * 4), lit }); }
  names.sort((a, b) => a.y - b.y); for (const q of names) drawCandle(g, q.x, q.y, q.lit, q.n, clock, u);
  const X = 24 * u, T = o.top, B = H - o.bottom; drawNames(g, names, [4 * u, T + 128 * u, W - 4 * u, B - 78 * u], u);
  // the words stand on white that fades out, so nothing on the globe ever runs under them
  for (const [y0, y1] of [[T + 158 * u, T + 104 * u], [B - 112 * u, B - 70 * u]]) { const s = g.createLinearGradient(0, y0, 0, y1); s.addColorStop(0, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(255,255,255,.96)'); g.fillStyle = s; if (y1 < y0) g.fillRect(0, 0, W, y0); else g.fillRect(0, y0, W, H - y0); }
  if (!F.n) return; const i = F.now(t), l = Y.legs[i], w = W - X * 2, inn = clamp((t - 0.25) / 0.5) * (1 - clamp((t - F.end + 0.35) / 0.35)); label(g, `GROUNDED ${YEAR}`, X, T + 22 * u, u);
  if (inn > 0) { // while it plays: the month, the flight, the miles so far
    const born = F.at(i) - F.L * 0.12, sw = i ? clamp((t - born) / Math.min(0.3, F.L * 0.5)) : 1, mi = Y.legs.reduce((s, q, j) => s + q.km * F.grow(j, t), 0) * MI, mo = l.date ? MONTHS[+l.date.slice(5, 7) - 1] : '', pm = i && Y.legs[i - 1].date ? MONTHS[+Y.legs[i - 1].date.slice(5, 7) - 1] : '', a = mo === pm ? 1 : sw;
    g.globalAlpha = inn * a; words(g, mo || `Flight ${i + 1}`, X, T + (68 + 5 * (1 - a)) * u, w, 42 * u, 200, INK);
    g.globalAlpha = inn; words(g, `${i + 1} of ${F.n}`, X, T + 92 * u, w, 13 * u, 400, 'rgba(22,25,29,.55)');
    g.globalAlpha = inn * (0.15 + 0.85 * sw); words(g, `${l.a.city} → ${l.b.city}`, X, B - 38 * u, w, 19 * u, 500, INK);
    g.globalAlpha = inn; words(g, `${num(mi)} miles so far`, X, B - 16 * u, w, 13 * u, 400, 'rgba(22,25,29,.55)'); g.globalAlpha = 1; }
  if (done > 0) { // and at the end: every flight, and what it came to
    const k = (d) => ease((t - F.end - d) / 0.8), n = Math.round(F.n * out((t - F.end) / 1.1)); g.globalAlpha = done; const nw = words(g, String(Math.max(1, n)), X, T + (80 + 6 * (1 - done)) * u, w * 0.6, 62 * u, 200, INK); words(g, plural(F.n, 'flight'), X + nw + 9 * u, T + (80 + 6 * (1 - done)) * u, w - nw - 9 * u, 24 * u, 300, INK);
    g.globalAlpha = k(0.15); words(g, o.shared ? `One year of flights, on one globe.` : `Every flight you took in ${YEAR}.`, X, T + 106 * u, w, 14 * u, 400, 'rgba(22,25,29,.62)');
    const S = [[num(Y.mi * out((t - F.end) / 1.6)), plural(Math.round(Y.mi), 'mile')], [String(Y.cities), plural(Y.cities, 'city', 'cities')], Y.countries > 1 ? [String(Y.countries), 'countries'] : [`${num(Y.hours)}`, plural(Math.round(Y.hours), 'hour up', 'hours up')]], cw = [0.46, 0.25, 0.29]; let x = X;
    S.forEach(([a, b], j) => { g.globalAlpha = k(0.25 + j * 0.12); words(g, a, x, B - 34 * u, w * cw[j] - 10 * u, 25 * u, 300, INK); words(g, b, x, B - 16 * u, w * cw[j] - 10 * u, 12 * u, 400, 'rgba(22,25,29,.55)'); x += w * cw[j]; }); g.globalAlpha = 1; }
  if (o.foot) label(g, o.foot, X, H - o.bottom + 24 * u, u);
}
