// names.js: every name on the map, on one sheet over it: countries, cities, airports, water, stations, streets, and whatever the page
// adds (things to do, a ship). One rule for all of them: the most important first, and nothing may touch what is already there. A name
// fades in when it has room and out when it has not; where the names go is worked out a few times a second, where they are every frame.
//
//   const N = names({ canvas, G, coarse });   N.frame(camera, dt, { extra, keep, off })
//     extra(Z) -> [{ k: style, s: text, x, z (map), y (height), p (importance: low first), id, dy, dot (a small dot of that many px on the place itself), ref: { x, y, z } it moves with }]
//     keep [[x0, y0, x1, y1]] px kept free · solid() -> [{ x0, y0, x1, y1, parts }] what stands on the map: no name lies across it, and a city's steps aside
//   N.hit(x, y) -> the name under a point: { k, s, x, z, id } · N.spot(x, y, r, 'air:') -> the nearest of those whose id begins so: its name (with `pad` px around it), or its dot within r px
const FACE = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif', soft = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// style: [weight, px, colour, alpha, capitals with px between letters, italic, room kept free around it (px across, down)]
const ST = {
  country: [600, 11, '22,25,29', 0.5, 1.6, 0, 26, 16], state: [600, 9.5, '22,25,29', 0.34, 1.2, 0, 26, 14],
  city1: [600, 14, '22,25,29', 0.92, 0, 0, 20, 12], city2: [600, 12.5, '22,25,29', 0.86, 0, 0, 18, 10], city3: [600, 11.5, '22,25,29', 0.78, 0, 0, 16, 9],
  town: [500, 11, '22,25,29', 0.68, 0, 0, 16, 9], area: [600, 9.5, '22,25,29', 0.42, 0.9, 0, 18, 12], water: [500, 11, '74,116,150', 0.85, 0.3, 1, 24, 14], river: [500, 11, '74,116,150', 0.85, 0.6, 1, 24, 14],
  road1: [600, 10, '64,70,78', 0.8, 0, 0, 30, 6], road2: [500, 9.5, '64,70,78', 0.68, 0, 0, 30, 5], place: [700, 11, '22,25,29', 0.96, 0, 0, 8, 5], stop: [600, 10, '22,25,29', 0.72, 0, 0, 10, 6], air: [700, 10, '22,25,29', 0.82, 0.4, 0, 8, 5], spot: [600, 10.5, '22,25,29', 0.86, 0, 0, 8, 5], ship: [600, 10, '46,92,128', 0.9, 0, 0, 8, 5], train: [600, 10, '30,104,90', 0.95, 0, 0, 8, 5], bus: [700, 9.5, '77,91,154', 0.95, 0, 0, 6, 4],
  storm: [700, 11, '47,68,148', 0.96, 0, 0, 0, 8, 5],
  plane: [600, 10, '46,52,60', 0.86, 0, 0, 6, 4], plane1: [700, 11, '22,25,29', 1, 0, 0, 6, 4], rwy: [700, 10.5, '22,25,29', 0.5, 0.8, 0, 8, 5], gate: [600, 9, '190,82,52', 0.85, 0, 0, 4, 2], here: [600, 11.5, '255,107,74', 1, 0, 0, 8, 5],
};
const SHORT = { "People's Republic of China": 'China', 'United States of America': 'United States', 'Turkish Republic of Northern Cyprus': 'Northern Cyprus', 'Democratic Republic of the Congo': 'DR Congo', 'Republic of the Congo': 'Congo', 'United Arab Emirates': 'UAE', 'The Gambia': 'Gambia', 'The Bahamas': 'Bahamas', 'Federated States of Micronesia': 'Micronesia', 'Falkland Islands / Malvinas': 'Falkland Islands' };

export default function names({ canvas, G, coarse = false, reduce = false }) {
  const g = canvas.getContext('2d'), SP = new Map(), M = new Float64Array(16); let on = [], W = 0, H = 0, dpr = 1, wait = 0, still = '', drawn = false, lastV = -1;
  // ---- how big a name is (asked of every candidate), and the name as a picture, drawn once it has a place
  const pen = document.createElement('canvas').getContext('2d'), SZ = new Map(), set = (x, k) => { const [w, px, , , sp, it] = ST[k] || ST.town; x.font = `${it ? 'italic ' : ''}${w} ${px}px ${FACE}`; if ('letterSpacing' in x) x.letterSpacing = (sp || 0) + 'px'; return px; };
  function size(k, s) {
    const id = k + '\n' + s; let q = SZ.get(id); if (q) return q; const T = k === 'country' || k === 'state' || k === 'area' ? s.toUpperCase() : s;
    // long names of places break in two
    const lines = []; if (T.length > 17 && T.includes(' ') && !/^(road|stop|spot|ship|train|bus|place|plane|storm)/.test(k)) { const m = T.length / 2; let best = -1; for (let i = T.indexOf(' '); i >= 0; i = T.indexOf(' ', i + 1)) if (best < 0 || Math.abs(i - m) < Math.abs(best - m)) best = i; lines.push(T.slice(0, best), T.slice(best + 1)); } else lines.push(T);
    const px = set(pen, k), lh = px * 1.16; q = { id, lines, lh, w: Math.ceil(Math.max(...lines.map((l) => pen.measureText(l).width)) + 8), h: Math.ceil(lh * lines.length + 7) }; if (SZ.size > 6000) SZ.clear(); SZ.set(id, q); return q;
  }
  function sprite(k, s) {
    const m = size(k, s); let q = SP.get(m.id); if (q) { SP.delete(m.id); SP.set(m.id, q); return q; } const [, , col, , sp] = ST[k] || ST.town, c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = Math.ceil(m.w * dpr); c.height = Math.ceil(m.h * dpr); x.setTransform(dpr, 0, 0, dpr, 0, 0); set(x, k); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    m.lines.forEach((l, i) => { const y = m.h / 2 + (i - (m.lines.length - 1) / 2) * m.lh + 0.5, X = m.w / 2 + sp / 2; x.strokeStyle = 'rgba(255,255,255,.86)'; x.lineWidth = 3.2; x.strokeText(l, X, y); x.fillStyle = `rgb(${col})`; x.fillText(l, X, y); });
    q = { c, w: m.w, h: m.h }; if (SP.size >= 600) { let n = 100; for (const key of SP.keys()) { if (!n--) break; SP.delete(key); } } SP.set(m.id, q); return q; // (the ones not used for longest go first)
  }
  const put = (o, x, y, z) => { const w = M[3] * x + M[7] * y + M[11] * z + M[15]; o.sx = ((M[0] * x + M[4] * y + M[8] * z + M[12]) / w * 0.5 + 0.5) * W; o.sy = (0.5 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w * 0.5) * H; return w > 0; };
  const T_ = { sx: 0, sy: 0 };
  // ---- what could be written here
  function choices(o) {
    const Z = G.Z, L = [], lab = (k, s, x, z, p, a = {}) => { L.push({ k, s, x, y: 0, z, p, ...a }); };
    if (Z > 2.2 && G.data && G.data.lab && Z < 7.4) for (const [n, x, y, a, b] of G.data.lab) if (Z + 1 >= a && Z + 1 <= Math.min(b, 8.2)) lab('country', SHORT[n] || n, x, -y, -20 + a);
    if (G.shown && Z > 4.6) for (const t of G.under && G.under.length ? [...G.shown, ...G.under] : G.shown) { if (!t.lab) continue;
      for (const r of t.lab) { const [k, rank, n, u, v, cap, line] = r; if (t.below && G.hid(t, line ? line[(line.length >> 2) * 2] : u, line ? line[(line.length >> 2) * 2 + 1] : v)) continue; let x = t.X + u * t.s, z = t.Y + v * t.s;
        if (k === 'road') { if (Z < 13.6 || (rank > 4 && Z < 14.8)) continue; lab(rank < 4 ? 'road1' : 'road2', n, x, z, 30 + rank, { line, t }); }
        else if (k === 'water') { if (Z > 4.7 && (rank < 6 || Z > 9) && !(cap && cap * t.s * G.pxu < 46)) lab('water', n, x, z, 14 + rank * 0.5); }
        else if (k === 'river') { if (Z > (rank === 1 ? 7.5 : 12.5)) lab('river', n, x, z, 13 + rank * 2, { line, t, same: r[7] }); }
        else if (k === 'air') { if (Z > 11) continue; } // (the page writes the airports itself)
        else if (k === 'stop') { if (Z > 13.4 + (rank > 3 ? 1.2 : 0)) lab('stop', n, x, z, 22 + rank); }
        else if (k === 'state' || k === 'province') { if (Z > 4.7 && Z < 7) lab('state', n, x, z, 2 + rank * 0.5); }
        else if (k === 'city') { if (Z < 13.5) lab(rank <= 4 || cap === 2 ? 'city1' : rank <= 8 ? 'city2' : 'city3', n, x, z, (cap === 2 ? -4 : 0) + rank); }
        else if (k === 'town') { if (Z > 7 && Z < 14.5) lab('town', n, x, z, 11 + rank * 0.5); }
        else if (k === 'village' || k === 'hamlet' || k === 'isolated_dwelling') { if (Z > (k === 'village' ? 9.6 : 12)) lab('town', n, x, z, 20 + rank * 0.5); }
        else if (k === 'suburb' || k === 'quarter' || k === 'neighbourhood') { if (Z > (k === 'suburb' ? 10.6 : 12.4) && Z < 16.6) lab('area', n, x, z, 17 + rank * 0.4); }
        else if (k === 'island' && Z > 8) lab('area', n, x, z, 19 + rank * 0.4); } }
    if (o.extra) for (const e of o.extra(Z)) L.push({ y: 0, p: 20, ...e });
    return L;
  }
  // a street's name lies on its longest straight stretch, or rather on the part of that which is on the screen. It is a point of the ground (c.pu,
  // c.pv in the tile) and a direction (c.du, c.dv), so it moves with the street, and it stays there for as long as it fits
  function along(c, w) { const t = c.t, g_ = c.line, n = g_.length / 2, X = G.near(t.X + t.s / 2) - t.s / 2, half = size(c.k, c.s).w / 2 + 7, at = (u, v) => { put(T_, X + u * t.s, 0, t.Y + v * t.s); return [T_.sx, T_.sy]; };
    if (w && w.t === t && w.a0 != null) { const [x, y] = at(w.pu, w.pv), [a, b] = at(w.a0, w.a1), [d, e] = at(w.b0, w.b1); if (x > 24 && x < W - 24 && y > 24 && y < H - 24 && Math.hypot(a - x, b - y) > half - 3 && Math.hypot(d - x, e - y) > half - 3) { for (const k of ['pu', 'pv', 'a0', 'a1', 'b0', 'b1']) c[k] = w[k]; lay(c); return true; } }
    let best = half * 2, on = false, s = 0, dir = 0; const P = []; for (let i = 0; i < n; i++) P.push(at(g_[i * 2], g_[i * 2 + 1]));
    for (let i = 1; i <= n; i++) { const a = i < n ? Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]) : 9; if (i === s + 1 && i < n) { dir = a; continue; } if (i < n && Math.abs(Math.atan2(Math.sin(a - dir), Math.cos(a - dir))) < 0.16) continue;
      // from corner s to corner i - 1 it is straight: the part of that inside the screen
      const p = P[s], q = P[i - 1], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); if (l > best) { let t0 = 0, t1 = 1; for (const [m, d] of [[dx, p[0] - 30], [-dx, W - 30 - p[0]], [dy, p[1] - 30], [-dy, H - 30 - p[1]]]) { if (Math.abs(m) < 1e-6) { if (d < 0) t1 = -1; } else if (m > 0) t0 = Math.max(t0, -d / m); else t1 = Math.min(t1, -d / m); }
        if ((t1 - t0) * l > best) { best = (t1 - t0) * l; on = true; const m = (t0 + t1) / 2, j = i - 1; c.a0 = g_[s * 2]; c.a1 = g_[s * 2 + 1]; c.b0 = g_[j * 2]; c.b1 = g_[j * 2 + 1]; c.pu = c.a0 + (c.b0 - c.a0) * m; c.pv = c.a1 + (c.b1 - c.a1) * m; } }
      s = i - 1; dir = a; }
    if (on) lay(c); return on; }
  function lay(c) { const t = c.t, X = G.near(t.X + t.s / 2) - t.s / 2; put(T_, X + c.a0 * t.s, 0, t.Y + c.a1 * t.s); const x = T_.sx, y = T_.sy; put(T_, X + c.b0 * t.s, 0, t.Y + c.b1 * t.s); let a = Math.atan2(T_.sy - y, T_.sx - x); if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI; put(c, X + c.pu * t.s, 0, t.Y + c.pv * t.s); c.rot = a; }
  // a river's name lies between two points of its line that the river itself never strays far from, and holds on to them while they will do
  const RX = [], RY = [];
  function ride(c, w) { const t = c.t, g_ = c.line, n = g_.length / 2, X = G.near(t.X + t.s / 2) - t.s / 2, need = size(c.k, c.s).w + 12; for (let i = 0; i < n; i++) { put(T_, X + g_[i * 2] * t.s, 0, t.Y + g_[i * 2 + 1] * t.s); RX[i] = T_.sx; RY[i] = T_.sy; }
    const stray = (i, j) => { const dx = RX[j] - RX[i], dy = RY[j] - RY[i], l = Math.hypot(dx, dy) || 1, mx = (RX[i] + RX[j]) / 2, my = (RY[i] + RY[j]) / 2; if (mx < 30 || mx > W - 30 || my < 30 || my > H - 30) return 1e9; let d = 0; for (let k = i + 1; k < j; k++) d = Math.max(d, Math.abs((RX[k] - RX[i]) * dy - (RY[k] - RY[i]) * dx) / l); return d; };
    if (w && w.t === t && w.i1 < n) { const l = Math.hypot(RX[w.i1] - RX[w.i0], RY[w.i1] - RY[w.i0]); if (l > need * 0.8 && l < need * 3 && stray(w.i0, w.i1) < 13) { c.i0 = w.i0; c.i1 = w.i1; lie(c); return true; } }
    let best = 9; c.i1 = 0; for (let i = 0; i < n - 1; i++) { let j = i + 1; while (j < n && Math.hypot(RX[j] - RX[i], RY[j] - RY[i]) < need) j++; if (j >= n) break; const d = stray(i, j); if (d < best) { best = d; c.i0 = i; c.i1 = j; } } if (c.i1) lie(c); return c.i1 > 0; }
  function lie(c) { const t = c.t, g_ = c.line, X = G.near(t.X + t.s / 2) - t.s / 2; put(T_, X + g_[c.i0 * 2] * t.s, 0, t.Y + g_[c.i0 * 2 + 1] * t.s); const x = T_.sx, y = T_.sy; put(T_, X + g_[c.i1 * 2] * t.s, 0, t.Y + g_[c.i1 * 2 + 1] * t.s); let a = Math.atan2(T_.sy - y, T_.sx - x); if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI; c.sx = (x + T_.sx) / 2; c.sy = (y + T_.sy) / 2; c.rot = a; }
  // ---- who gets to stay
  function plan(o) {
    const C = choices(o), max = coarse ? 46 : W > 1100 ? 90 : 64, taken = (o.keep || []).map((r) => r.slice()), kept = [], by = new Map(), was = new Map(); for (const l of on) { const k = l.k + l.s; (was.get(k) || was.set(k, []).get(k)).push(l); }
    for (const c of C) { if (c.line) { const w = (was.get(c.k + c.s) || []).find((l) => l.t === c.t); if (!(c.k === 'river' ? ride(c, w) : along(c, w))) { c.skip = 1; continue; } } else { c.X = G.near(c.x); if (!put(c, c.X, c.y, c.z) || c.sx < -40 || c.sx > W + 40 || c.sy < -20 || c.sy > H + 20) { c.skip = 1; continue; } }
      const w = was.get(c.k + c.s); if (w) for (const l of w) if (Math.hypot(l.sx - c.sx, l.sy - c.sy) < (c.line ? 10 : 60)) { c.old = l; c.p -= 1.2; break; } }
    C.sort((a, b) => a.p - b.p); const S = o.solid ? o.solid() : []; let n = 0; for (const l of on) l.want = 0;
    for (const c of C) { if (c.skip) continue; if (n >= max) break; const q = size(c.k, c.s), st = ST[c.k] || ST.town, [, , , , , , rx, ry] = st; let cy = c.sy + (c.dy || 0), hw = q.w / 2 + rx / 2, hh = q.h / 2 + ry / 2;
      if (c.line) { const cs = Math.abs(Math.cos(c.rot)), sn = Math.abs(Math.sin(c.rot)); [hw, hh] = [q.w / 2 * cs + q.h / 2 * sn + 5, q.w / 2 * sn + q.h / 2 * cs + 3]; }
      const x0 = c.sx - hw, x1 = c.sx + hw; if (S.length && !c.must && !/^(spot|place|here|plane|storm)/.test(c.k)) { const b = over(S, c.sx - q.w / 2, cy - q.h / 2, c.sx + q.w / 2, cy + q.h / 2); if (b) { if (!/^city/.test(c.k)) continue; const up = b.y0 - q.h / 2 - 3 - c.sy, down = b.y1 + q.h / 2 + 18 - c.sy; c.dy = -up < 90 ? up : down; cy = c.sy + c.dy; } }
      const y0 = cy - hh, y1 = cy + hh; if (!c.must && taken.some((r) => x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1])) continue;
      const one = c.same || (c.k === 'stop' && c.s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')) || c.s, same = by.get(one); if (same && same.some((s) => Math.hypot(s[0] - c.sx, s[1] - cy) < (c.same ? 520 : c.line ? 340 : c.k === 'stop' ? 420 : 170))) continue; (same || by.set(one, []).get(one)).push([c.sx, cy]);
      taken.push([x0, y0, x1, y1]); n++; const l = c.old && !c.old.want ? c.old : { a: 0 }; Object.assign(l, { k: c.k, s: c.s, x: c.x, y: c.y, z: c.z, line: c.line, t: c.t, i0: c.i0, i1: c.i1, a0: c.a0, a1: c.a1, b0: c.b0, b1: c.b1, pu: c.pu, pv: c.pv, id: c.id, dot: c.dot || 0, ref: c.ref || null, to: c.dy || 0, dy: l.dy ?? (c.dy || 0), rot: c.rot || 0, sx: c.sx, sy: c.sy, want: 1, q: sprite(c.k, c.s), al: (c.a ?? 1) * st[3] }); if (!c.old) on.push(l); kept.push(l); }
    if (c0(on)) on = on.filter((l) => l.want || l.a > 0.02);
  }
  const c0 = (L) => L.length > 0, over = (S, x0, y0, x1, y1) => S.find((s) => x0 < s.x1 && x1 > s.x0 && y0 < s.y1 && y1 > s.y0 && s.parts.some((r) => x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1]));

  function frame(camera, dt, o = {}) {
    const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(devicePixelRatio || 1, 2); if (w !== W || h !== H || r !== dpr) { W = w; H = h; if (r !== dpr) SP.clear(); dpr = r; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); wait = 0; still = ''; }
    if (o.off || !W) { if (drawn) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); drawn = false; on = []; } return; }
    { const a = camera.projectionMatrix.elements, b = camera.matrixWorldInverse.elements; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let v = 0; for (let k = 0; k < 4; k++) v += a[k * 4 + j] * b[i * 4 + k]; M[i * 4 + j] = v; } }
    wait -= dt; let sum = 0; for (let i = 0; i < 16; i++) sum += M[i] * (i + 1); const moved = Math.abs(sum - lastV) > 1e-9; lastV = sum;
    if (wait <= 0) { wait = moved ? 0.16 : 0.5; plan(o); }
    let busy = moved; for (const l of on) { const r = l.ref; if (r && (r.x !== l.x || r.y !== l.y || r.z !== l.z)) { l.x = r.x; l.y = r.y; l.z = r.z; busy = true; } }
    for (const l of on) if (l.to !== l.dy) { busy = true; l.dy = reduce || Math.abs(l.to - l.dy) < 0.3 ? l.to : l.dy + (l.to - l.dy) * (1 - Math.exp(-dt * 8)); }
    for (const l of on) if (Math.abs(l.want - l.a) > 0.004) { busy = true; l.a += (l.want - l.a) * (reduce ? 1 : 1 - Math.exp(-dt * (l.want ? 7 : 11))); if (Math.abs(l.want - l.a) < 0.01) l.a = l.want; }
    if (!busy && drawn) return; drawn = true; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    for (const l of on) { if (l.a < 0.01) continue; if (l.i1) lie(l); else if (l.line) lay(l); else { put(l, G.near(l.x), l.y, l.z); } const q = l.q; g.globalAlpha = l.a * l.al;
      if (l.dot) { g.beginPath(); g.arc(l.sx * dpr, l.sy * dpr, l.dot * dpr, 0, 6.2832); g.lineWidth = 2 * dpr; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke(); g.fillStyle = 'rgb(22,25,29)'; g.fill(); }
      if (l.rot) { const c = Math.cos(l.rot) , s = Math.sin(l.rot); g.setTransform(c, s, -s, c, l.sx * dpr, l.sy * dpr); g.drawImage(q.c, -q.c.width / 2, -q.c.height / 2); g.setTransform(1, 0, 0, 1, 0, 0); }
      else { const x = l.sx * dpr - q.c.width / 2, y = (l.sy + l.dy) * dpr - q.c.height / 2; g.drawImage(q.c, moved ? x : Math.round(x), moved ? y : Math.round(y)); } }
    g.globalAlpha = 1;
  }
  const hit = (x, y) => { for (let i = on.length - 1; i >= 0; i--) { const l = on[i]; if (l.a < 0.4 || l.line) continue; if (Math.abs(x - l.sx) < l.q.w / 2 + 2 && Math.abs(y - l.sy - l.dy) < l.q.h / 2 + 2) return { k: l.k, s: l.s, x: l.x, z: l.z, id: l.id }; } return null; };
  const spot = (x, y, r, pre, pad = 2) => { let best = null, bd = 1e9; for (const l of on) { if (l.a < 0.4 || l.line || !String(l.id || '').startsWith(pre)) continue; const d = Math.hypot(x - l.sx, y - l.sy), w = Math.max(0, Math.abs(x - l.sx) - l.q.w / 2), h = Math.max(0, Math.abs(y - l.sy - l.dy) - l.q.h / 2), m = Math.min(d > r ? 1e9 : d, w + h > pad ? 1e9 : 3 + d * 0.2); if (m < bd) { bd = m; best = l; } } return best && { k: best.k, s: best.s, x: best.x, z: best.z, id: best.id }; };
  return { frame, hit, spot, get list() { return on.filter((l) => l.a > 0.3).map((l) => [l.k, l.s, Math.round(l.sx), Math.round(l.sy)]); }, again: () => { wait = 0; } };
}
