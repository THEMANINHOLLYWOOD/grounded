// Grounded: the world's land as shapes ready to draw, out of d/w1/world.json (whose coasts are kept once each, as small steps). There is
// no page and no three.js in here: it runs in opener.js, off the page's own thread, and in the tests.
//   shapes(J) -> { top, side, lake, line } points and triangles · fall: the soft shadow · ring: every piece's outline, for pieceAt()
import { W, HALF } from './geo.js';
import { earcut } from './tess.js';
import { LINE as L } from './tiles.js';

export function shapes(J) {
  const q = 1 / J.q, run = (a, from = 0) => { const o = new Float64Array(a.length - from); let x = 0, y = 0; for (let i = from; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; o[i - from] = x * q; o[i - from + 1] = y * q; } return o; }, arcs = J.arcs.map((a) => run(a));
  // tops
  const pos = [], idx = [], ring = [], at = [0], box = [];
  for (const p of J.polys) { const d = [], holes = []; p.forEach((r, ri) => { if (ri) holes.push(d.length / 2); for (const a of r) { const A = arcs[a < 0 ? ~a : a], n = A.length / 2; for (let i = 0; i < n - 1; i++) { const k = (a < 0 ? n - 1 - i : i) * 2; d.push(A[k], A[k + 1]); } } });
    const from = pos.length / 2; for (const v of d) pos.push(v); for (const i of earcut(d, holes)) idx.push(i + from); const m = holes.length ? holes[0] * 2 : d.length; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < m; i += 2) { const x = d[i], y = d[i + 1]; ring.push(x, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } at.push(ring.length); box.push(x0, x1, y0, y1); }
  const n = pos.length / 2, P = new Float32Array(n * 3), N = new Int8Array(n * 4), UV = new Float32Array(n * 2); for (let i = 0; i < n; i++) { P[i * 3] = pos[i * 2]; P[i * 3 + 2] = -pos[i * 2 + 1]; N[i * 4 + 1] = 127; UV[i * 2] = pos[i * 2] * 0.8; UV[i * 2 + 1] = pos[i * 2 + 1] * 0.8; }
  for (let i = 0; i < idx.length; i += 3) { const a = idx[i], b = idx[i + 1], c = idx[i + 2]; if ((pos[b * 2] - pos[a * 2]) * (pos[c * 2 + 1] - pos[a * 2 + 1]) - (pos[c * 2] - pos[a * 2]) * (pos[b * 2 + 1] - pos[a * 2 + 1]) < 0) { idx[i + 1] = c; idx[i + 2] = b; } }
  // sides: along the coasts (the land lies to the left of each), and around the big lakes
  const sp = [], sn = [], si = [], sb = [], wall = (ax, ay, bx, by, big = 9) => { const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); if (l < 1e-6) return; const k = sp.length / 3, nx = Math.round(dy / l * 127), nz = Math.round(dx / l * 127); sp.push(ax, 0, -ay, bx, 0, -by, bx, -1, -by, ax, -1, -ay); for (let e = 0; e < 4; e++) { sn.push(nx, 0, nz, 0); sb.push(big); } si.push(k, k + 3, k + 1, k + 1, k + 3, k + 2); };
  const size = new Float32Array(J.coast).fill(9); J.polys.forEach((p, i) => { const b = Math.sqrt((box[i * 4 + 1] - box[i * 4]) * (box[i * 4 + 3] - box[i * 4 + 2])); const K = p[0].map((a) => (a < 0 ? ~a : a)); if (K.every((k) => k < J.coast)) for (const k of K) size[k] = b; }); // (how big an island is, if it is all one country's: the tiny ones get a lower edge)
  for (let i = 0; i < J.coast; i++) { const A = arcs[i]; for (let k = 0; k + 3 < A.length; k += 2) wall(A[k], A[k + 1], A[k + 2], A[k + 3], size[i]); }
  const lp = [], li = []; { const S = 8, B = 0.125, rim = (v) => { const m = ((v % S) + S) % S; return Math.min(Math.abs(m - B), Math.abs(m - (S - B))) < 0.004; }, same = (a, b) => Math.abs(a - b) < 0.003 && rim(a); let cur = null; // (rings are thinned pieces of tiles 8 units wide: their straight edges on the tile's rim are no shore)
    const flush = () => { if (!cur) return; const from = lp.length / 2; for (const v of cur.d) lp.push(v); for (const i of earcut(cur.d.map((v, i) => (i % 2 ? -v : v)), cur.h)) li.push(i + from); cur = null; };
    for (const r of J.lake) { const A = run(r, 1), m = A.length - 2; if (!r[0] || !cur) { flush(); cur = { d: [], h: [] }; } else cur.h.push(cur.d.length / 2); for (let i = 0; i < m; i += 2) cur.d.push(A[i], -A[i + 1]); for (let i = 0; i + 3 < A.length; i += 2) if (!same(A[i], A[i + 2]) && !same(A[i + 1], A[i + 3])) wall(A[i], A[i + 1], A[i + 2], A[i + 3]); } flush(); }
  // borders of countries, and of the states of the US
  const seg = [], inf = [], put = (A, k) => { for (let i = 0; i + 3 < A.length; i += 2) { seg.push(A[i], -A[i + 1], A[i + 2], -A[i + 3]); inf.push(k, 0, 0, 0); } }; for (let i = J.coast; i < J.coast + J.border; i++) put(arcs[i], L.border); for (const s of J.st) put(run(s), L.state);
  const O = Float32Array.from(ring), A = Int32Array.from(at);
  return { top: { pos: P, nor: N, uv: UV, idx: Uint32Array.from(idx) }, side: { pos: Float32Array.from(sp), nor: Int8Array.from(sn), big: Float32Array.from(sb), idx: Uint32Array.from(si) }, lake: { pos: Float32Array.from(lp), idx: Uint32Array.from(li) }, line: { seg: Float32Array.from(seg), inf: Float32Array.from(inf) }, fall: fall(O, A), ring: { o: O, at: A, box: Float32Array.from(box) }, cc: J.cc, left: J.left, lab: J.lab };
}

// the soft shadow the slab throws on the page: the land filled in, 1024 by 512 for the whole map, and smoothed three times
export function fall(O, at, w = 1024, h = 512, y1 = 52, y0 = -34) {
  let a = new Float32Array(w * h), b = new Float32Array(w * h); const sx = w / W, sy = h / (y1 - y0), rows = Array.from({ length: h }, () => []);
  for (let p = 0; p + 1 < at.length; p++) { let r0 = h, r1 = -1;
    for (let i = at[p], j = at[p + 1] - 2; i < at[p + 1]; j = i, i += 2) { let ax = O[j], ay = (O[j + 1] - y0) * sy, bx = O[i], by = (O[i + 1] - y0) * sy; if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay]; const from = Math.max(0, Math.ceil(ay - 0.5)), to = Math.min(h - 1, Math.ceil(by - 0.5) - 1); for (let r = from; r <= to; r++) { rows[r].push((ax + (bx - ax) * (r + 0.5 - ay) / (by - ay) + HALF) * sx); if (r < r0) r0 = r; if (r > r1) r1 = r; } }
    for (let r = r0; r <= r1; r++) { const X = rows[r].sort((u, v) => u - v); for (let i = 0; i + 1 < X.length; i += 2) for (let x = Math.ceil(X[i] - 0.5); x < X[i + 1] - 0.5; x++) a[r * w + ((x % w) + w) % w] = 255; X.length = 0; } }
  const R = 7, clamp = (v) => (v < 0 ? 0 : v >= h ? h - 1 : v);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -R; x <= R; x++) s += a[y * w + (x + w) % w]; for (let x = 0; x < w; x++) { b[y * w + x] = s / (2 * R + 1); s += a[y * w + (x + R + 1) % w] - a[y * w + (x - R + w) % w]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -R; y <= R; y++) s += b[clamp(y) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * R + 1); s += b[clamp(y + R + 1) * w + x] - b[clamp(y - R) * w + x]; } } }
  const px = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = a[i]; px[i * 4 + 3] = 255; } return { px, w, h, y0, y1 };
}
