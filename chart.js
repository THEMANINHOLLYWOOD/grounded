// The map behind the words of a link page (link.js): the paper land, and on it an aircraft's flights as threads that lie where it really flew. A drawn
// line was heard, a dotted one was not (or not yet). The picture stands still until something moves; only then is it drawn again.
import { clamp, mix, soft, ease, INK, CORAL, WINGS, bend, lens, tilt, look, fit, seat, rig, run, turns, gap, unpackWorld, drawLand, drawStop, drawNames, net, paperWorld } from './flat.js';
import { W as ROUND, near, placeLL } from './geo.js';
import { fillWay } from './way.js';
const RAD = Math.PI / 180, ink = (a) => `rgba(29,31,35,${a})`;

// points [lat, lon, 1 when nobody heard the plane on the stretch before it] -> a line on the map, shaped like the flights of flat.js, but flat on the land
export function track(P) {
  const Q = fillWay(P);
  const n = Q.length - 1, pts = new Float64Array(n * 2 + 2), way = new Float64Array(n + 1), parts = []; let px = null, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  Q.forEach((p, i) => { let [x, y] = placeLL(p[0], p[1]); if (px != null) x = near(x, px); px = x; y = bend(y); pts[i * 2] = x; pts[i * 2 + 1] = y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (!i) return;
    way[i] = way[i - 1] + Math.hypot(x - pts[i * 2 - 2], y - pts[i * 2 - 1]); const hole = !!p[2], l = parts[parts.length - 1]; if (l && l.hole === hole) l.b = i / n; else parts.push({ a: (i - 1) / n, b: i / n, hole }); });
  return { n, pts, way, parts, len: way[n], hump: new Float64Array(n + 1), x0, x1, y0, y1, nx: 0, ny: -1, again: 0, a: { x: pts[0], y: pts[1] }, b: { x: pts[n * 2], y: pts[n * 2 + 1] } };
}
// the same line, bowed to its left by a share of its length: the way there and the way back stand side by side
export function bow(t, k) {
  const n = t.n, P = t.pts, dx = P[n * 2] - P[0], dy = P[n * 2 + 1] - P[1]; t.x0 = t.y0 = 1e9; t.x1 = t.y1 = -1e9; for (let i = 0; i <= n; i++) { const u = t.len ? t.way[i] / t.len : 0, s = 4 * u * (1 - u) * k; P[i * 2] -= dy * s; P[i * 2 + 1] += dx * s; t.x0 = Math.min(t.x0, P[i * 2]); t.x1 = Math.max(t.x1, P[i * 2]); t.y0 = Math.min(t.y0, P[i * 2 + 1]); t.y1 = Math.max(t.y1, P[i * 2 + 1]); }
  for (let i = 1; i <= n; i++) t.way[i] = t.way[i - 1] + Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]); t.len = t.way[n]; return t;
}
export const direct = (a, b) => track([[a.lat, a.lon], [b.lat, b.lon, 1]]);
// the place in the list of points (0..1) where this share of the length is done, and the point there with the way it points
const index = (t, s) => { const w = clamp(s) * t.len; let a = 0, b = t.n; while (b - a > 1) { const m = (a + b) >> 1; if (t.way[m] <= w) a = m; else b = m; } return (a + clamp((w - t.way[a]) / (t.way[b] - t.way[a] || 1))) / t.n; };
const pointAt = (t, f) => { const q = clamp(f) * t.n, i = Math.min(t.n - 1, Math.floor(q)), k = q - i, P = t.pts, dx = P[i * 2 + 2] - P[i * 2], dy = P[i * 2 + 3] - P[i * 2 + 1]; return [P[i * 2] + dx * k, P[i * 2 + 1] + dy * k, Math.atan2(-dy, dx)]; };
// a place this many kilometres on, in a direction
const onward = (lat, lon, trk, km) => { const d = km / 6371, a = lat * RAD, b = trk * RAD, la = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(b)); return [la / RAD, lon + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(la)) / RAD]; };

const STYLE = { flown: { c: CORAL, w: 1.9, a: 0.82 }, wish: { c: ink(1), w: 2.2, a: 0.32, dots: 7.5 }, last: { c: ink(1), w: 1.9, a: 0.24 }, was: { c: ink(1), w: 2.1, a: 0.36 }, next: { c: ink(1), w: 2.1, a: 0.36 }, plan: { c: ink(1), w: 2.3, a: 0.36, dots: 7 }, ahead: { c: CORAL, w: 2.7, a: 0.92, dots: 7.5 }, now: { c: CORAL, w: 3, a: 1 }, ride: { c: INK, w: 3.2, a: 0.9 } }, ORDER = Object.keys(STYLE);

// o: { land, cv, jet (elements), box() (where the flights may be on the screen), names() (where names may be), moved(bool), tap(id or null), calm, coarse }
export function chart(o) {
  const { cv, jet, calm, coarse } = o, g = cv.getContext('2d'); let W = 0, H = 0, dpr = 1, WORLD = null, E = null, born = 0, cam = null, hand = null, goal = null, key = '', cut = 0, wheel = null, vel = [0, 0, 0], raf = 0, nap = 0, prev = 0, until = 0, age = 0, on = false, asked = false, layer = null;
  let LEGS = [], STOPS = [], GONE = [], LEFT = [], JET = null, FOC = null, FRAME = null, LENS = null, NET = null, MID = 0, rest = 0, end = 0; const SEEN = new Map(), jx = { a: null, s: 0.6, x: 0, y: 0 }; jet.querySelectorAll('path').forEach((p) => { p.setAttribute('d', WINGS); p.setAttribute('fill', INK); });
  const wake = () => { clearTimeout(nap); if (!raf) raf = requestAnimationFrame(tick); }, stay = (ms) => { until = Math.max(until, performance.now() + ms); wake(); }, landDpr = () => Math.min(devicePixelRatio || 1, coarse ? 1.75 : 2, Math.sqrt(6.2e6 / (W * H)));
  const grown = (l) => (calm ? 1 : ease((age - l.at - (l.wait || 0)) / (l.time || 0.6)));

  function size() { W = innerWidth; H = innerHeight; dpr = Math.max(1, Math.min(devicePixelRatio || 1, coarse ? 2.5 : 2, Math.sqrt(9e6 / (W * H)))); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); if (E) E.size(W, H, landDpr()); aim(); }
  const aim = () => { goal = null; cut++; stay(300); };

  // ---- where the camera is and what it wants to see
  const idle = () => { const s = Math.max(W / 124, H * 0.62 / 74), el = tilt(s), b = o.box(); return { x: -(new Date().getTimezoneOffset() || 0) / 4 / 180 * 64, y: 12 + (b.y - H / 2) / (s * Math.sin(el)), s, el }; };
  const sees = () => { const f = FOC || FRAME, L = f ? LEGS.filter((l) => f.includes(l.id)) : LEGS; return L.length ? L : LEGS; };
  // (a drive through town is seen from close by, a flight from far off; one place alone with the country around it)
  const spotOn = (p) => ({ kind: 'spot', t: track([[p.lat - 0.3, p.lon - 0.36], [p.lat + 0.3, p.lon + 0.36]]) }), view = (L, k = 1) => { const b = o.box(), v = L.every((l) => l.kind === 'ride') ? seat(fit(L.map((l) => l.t), b, { u: 1 }, high(), 40), b, W, H) : look(L.map((l) => l.t), W, H, { u: 1, box: b }, 24, 96); if (k !== 1) { v.s *= k; v.el = tilt(v.s); } return v; };
  function want() { if (hand) return ['hand', hand]; if (!goal) goal = LEGS.length ? view(sees()) : STOPS.length ? view([spotOn(STOPS[0])]) : idle(); return ['go' + cut, goal]; }

  // ---- hands: one finger moves the map and it keeps some of the push, two bring it closer, a tap picks a flight
  const P = new Map(); let pinch = 0, down = null, lastTap = 0; const low = () => W / 130, high = () => (E && !E.lost ? 4 * 2 ** 18.2 : 420);
  const hold = () => { if (!hand) { hand = cam.take(); hand.y0 = hand.y; key = 'hand'; o.moved(true); } wake(); return hand; }, bound = (h) => { const half = H / 2 / (h.s * Math.sin(h.el)); h.y = clamp(h.y, Math.min(9, -40 + half * 0.7, h.y0), Math.max(9, 56 - half * 0.7, h.y0)); };
  const pan = (dx, dy) => { const h = hold(); h.x -= dx / h.s; h.y += dy / (h.s * Math.sin(h.el)); bound(h); };
  const zoom = (k, x, y) => { const h = hold(), a = lens(h, W, H).from(x, y), s = clamp(h.s * k, Math.min(h.s, low()), high()); h.el += tilt(s) - tilt(h.s); h.s = s; const b = lens(h, W, H).from(x, y); h.x += a[0] - b[0]; h.y += a[1] - b[1]; bound(h); }; // what is under the fingers stays there
  const toward = (k, x, y) => { const s = (wheel ? wheel.s : hold().s) * k; hold(); vel = [0, 0, 0]; wheel = { s: clamp(s, Math.min(hand.s, low()), high()), x, y }; };
  const hit = (x, y, r) => { if (!LENS) return null; let best = null, bd = r; for (const l of LEGS) { if (l.kind === 'last') continue; const d = gap(LENS, l.t, x, y, 1); if (d < bd) { bd = d; best = l; } } return best; };
  cv.addEventListener('pointerdown', (e) => { try { cv.setPointerCapture(e.pointerId); } catch { /* gone already */ } P.set(e.pointerId, [e.clientX, e.clientY]); vel = [0, 0, 0]; wheel = null; pinch = 0; down = P.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), far: false } : null; });
  cv.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!p) { cv.classList.toggle('on', !!hit(e.clientX, e.clientY, 10)); return; } const dx = e.clientX - p[0], dy = e.clientY - p[1];
    if (P.size === 2) { const [a0, b0] = [...P.values()], x0 = (a0[0] + b0[0]) / 2, y0 = (a0[1] + b0[1]) / 2; P.set(e.pointerId, [e.clientX, e.clientY]); const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; pan(x - x0, y - y0); if (pinch) zoom(d / pinch, x, y); pinch = d; return; }
    P.set(e.pointerId, [e.clientX, e.clientY]); if (down && !down.far && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8) return; if (down && !down.far) { down.far = true; pan(e.clientX - down.x, e.clientY - down.y); return; } pan(dx, dy); const t = performance.now(), dt = Math.max(4, t - (vel[2] || t - 16)) / 1000; vel = [vel[0] * 0.6 + dx / dt * 0.4, vel[1] * 0.6 + dy / dt * 0.4, t]; });
  for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, (e) => { if (!P.delete(e.pointerId)) return; pinch = 0; if (performance.now() - (vel[2] || 0) > 70) vel = [0, 0, 0]; const d = down; down = null; wake(); if (n === 'pointerup' && d && !d.far && !P.size && performance.now() - d.t < 600) { const t = performance.now(), twice = t - lastTap < 320, l = hit(e.clientX, e.clientY, 22); lastTap = t; if (twice && !l) toward(2.2, e.clientX, e.clientY); else o.tap(l ? l.id : null); } });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); toward(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 24 : 1), -240, 240) * (e.ctrlKey ? 0.012 : 0.0024)), e.clientX, e.clientY); }, { passive: false });

  // ---- the plane: where it was heard last, flown on by its own speed and heading for a little over a minute. While the thread is still being drawn it flies along it
  function plane(now) {
    const j = JET; if (!j) return null; const l = j.on ? LEGS.find((q) => q.id === j.on) : null, k = l ? grown(l) : 1; if (l && k < 1) { const p = pointAt(l.t, index(l.t, k)); return { x: p[0], y: p[1], a: p[2], up: Math.min(soft(0, 0.12, k), j.ground ? soft(0, 0.12, 1 - k) : 1), k }; }
    const km = j.ground || j.trk == null ? 0 : j.gs * 1.852 / 3600 * clamp((now - j.ts) / 1000, 0, 75), [la, lo] = km ? onward(j.lat, j.lon, j.trk, km) : [j.lat, j.lon], [x, y] = placeLL(la, lo); return { x, y: bend(y), a: j.trk == null ? (l ? pointAt(l.t, 1)[2] : 0) : (j.trk - 90) * RAD, up: j.ground ? 0 : 1, k: 1 };
  }
  function lines(L, J, dt) {
    const by = new Map(), e = calm ? 1 : 1 - Math.exp(-dt * 7); let busy = false;
    for (const l of GONE.length ? [...GONE, ...LEGS] : LEGS) { const S = STYLE[l.kind], to = l.gone ? 0 : FOC && !FOC.includes(l.id) ? 0.3 : 1, k = grown(l) * (l.min ? soft(l.min * 0.5, l.min, L.s) : 1), c = l.c || S.c; l.fade = l.fade == null ? to : l.fade + (to - l.fade) * e; if (Math.abs(l.fade - to) > 0.01) busy = true; else l.fade = to; if (k <= 0) continue;
      let far = S.dots ? 1 : index(l.t, k); if (l.back && J && J.k >= 1 && !l.gone) far = index(l.t, 1 - Math.min(0.98, Math.hypot(near(J.x, l.t.b.x) - l.t.b.x, J.y - l.t.b.y) / (l.t.len || 1))); // (the dots run from the end back to the plane, so that they lie still while it eats them up)
      for (const p of l.t.parts) { if (p.a >= far) continue; const dots = S.dots || (p.hole ? 7.5 : 0), a = Math.round(S.a * l.fade * (S.dots ? k : p.hole ? 0.7 : 1) * 25) / 25, id = `${l.kind}|${dots}|${a}${l.c || ''}`; if (!by.has(id)) by.set(id, { S, c, dots, a, z: ORDER.indexOf(l.kind) + (dots ? 0 : 0.5), L: [] }); by.get(id).L.push([l.t, p.a, Math.min(p.b, far)]); }
      if (J && JET.on === l.id && J.k >= 1 && !l.gone) { const id = `${l.kind}|0|${Math.round(S.a * l.fade * 25) / 25}${l.c || ''}`; if (by.has(id)) by.get(id).tip = [l.t.b, J]; } }
    g.lineCap = g.lineJoin = 'round'; for (const G of [...by.values()].sort((a, b) => a.z - b.z)) { g.beginPath(); for (const [t, a, b] of G.L) for (const dx of turns(L, t)) run(g, L, t, a, b, dx, 1, false); if (G.tip) { const [a, b] = G.tip, p = L.to(near(a.x, MID), a.y), q = L.to(near(b.x, MID), b.y); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }
      if (!G.dots) { g.save(); g.translate(0.8, 2); g.globalAlpha = G.a; g.strokeStyle = ink(0.05); g.lineWidth = G.S.w + 3.4; g.stroke(); g.strokeStyle = ink(0.07); g.lineWidth = G.S.w + 1; g.stroke(); g.restore(); } g.setLineDash(G.dots ? [0.01, G.dots] : []); g.globalAlpha = G.a; g.strokeStyle = G.c; g.lineWidth = G.dots ? Math.max(2.2, G.S.w) : G.S.w; g.stroke(); } g.setLineDash([]); g.globalAlpha = 1; if (GONE.length) GONE = GONE.filter((l) => l.fade > 0.02); return busy;
  }
  const NAMES = new Map(); function stops(L, J, dt) {
    const list = [], e = calm ? 1 : 1 - Math.exp(-dt * 7); let busy = false; for (const s of LEFT.length ? [...LEFT, ...STOPS] : STOPS) { s.fade = s.gone ? (s.fade == null ? 1 : s.fade) * (1 - e) : s.fade == null ? 1 : s.fade + (1 - s.fade) * e; if (s.gone || s.fade < 0.98) busy = true; const [x, y] = placeLL(s.lat, s.lon), q = L.to(near(x, MID), bend(y)), lit = (calm ? 1 : clamp((age - s.at - (s.wait || 0)) / 0.45)) * (s.min ? soft(s.min * 0.5, s.min, L.s) : 1), st = NAMES.get(s.code) || NAMES.set(s.code, {}).get(s.code); if (lit <= 0) continue; if (lit < 1) busy = true; const a = (FOC && s.of && !s.of.some((id) => FOC.includes(id)) ? 0.4 : 1) * s.fade; drawStop(g, q[0], q[1], lit, s.n || 1, 1, a); if (W / L.s > ROUND * 0.9) for (const d of [-ROUND, ROUND]) { const x2 = q[0] + d * L.s; if (x2 > -20 && x2 < W + 20) drawStop(g, x2, q[1], lit, s.n || 1, 1, a); } list.push({ x: q[0], y: q[1], n: s.n || 1, name: s.name, a: lit * a, hot: s.hot ? 2 : 0, h: 0, up: 0, st }); }
    if (LEFT.length) LEFT = LEFT.filter((q) => q.fade > 0.02); const used = []; if (J) { const q = L.to(near(J.x, MID), J.y); used.push([q[0] - 15, q[1] - 13, q[0] + 15, q[1] + 13]); for (const s of list) { const to = JET.ground && J.k >= 1 && Math.hypot(s.x - q[0], s.y - q[1]) < 14 ? 9 : 0; s.st.pad = (s.st.pad || 0) + (to - (s.st.pad || 0)) * e; if (Math.abs(to - s.st.pad) > 0.1) busy = true; s.pad = s.st.pad; } } /* (a plane that stands there: the name makes room for it) */ const was = list.map((q) => q.st.show || 0); drawNames(g, list, o.names(), used, 1.09, dt, calm, NET && NET.busy); list.forEach((q, i) => { if (Math.abs((q.st.show || 0) - was[i]) > 0.004) busy = true; }); return busy;
  }
  function place(J, L, dt) {
    jet.classList.toggle('on', !!J); if (!J) { jx.a = null; return false; } const e = calm || jx.a == null ? 1 : 1 - Math.exp(-dt * 9), to = 0.6 + 0.36 * J.up, da = jx.a == null ? 0 : Math.atan2(Math.sin(J.a - jx.a), Math.cos(J.a - jx.a)); jx.a = jx.a == null ? J.a : jx.a + da * e; jx.s += (to - jx.s) * (calm ? 1 : 1 - Math.exp(-dt * 6));
    const q = L.to(near(J.x, MID), J.y); jet.style.transform = `translate(${q[0].toFixed(2)}px, ${q[1].toFixed(2)}px) scale(${jx.s.toFixed(3)}, ${(jx.s * L.sn).toFixed(3)})`; jet.style.setProperty('--a', jx.a.toFixed(4) + 'rad'); jet.classList.toggle('low', J.up < 0.3); jet.classList.toggle('live', !!JET.live && J.k >= 1); jet.classList.toggle('dim', !!JET.dim && J.k >= 1); return Math.abs(to - jx.s) > 0.004 || Math.abs(da) > 0.01;
  }
  function plain(a, v) { if (a >= 1) { drawLand(g, v, W, H, WORLD); return; } if (!layer || layer.width !== cv.width || layer.height !== cv.height) { layer = document.createElement('canvas'); layer.width = cv.width; layer.height = cv.height; } const q = layer.getContext('2d'); q.setTransform(dpr, 0, 0, dpr, 0, 0); drawLand(q, v, W, H, WORLD); g.globalAlpha = a; g.drawImage(layer, 0, 0, W, H); g.globalAlpha = 1; }

  function tick(now) {
    raf = 0; if (document.hidden || !W || !WORLD || !cam) { prev = 0; return; } const dt = prev ? Math.min(0.05, (now - prev) / 1000) : 0.016; prev = now; if (on) age += dt;
    if (!P.size && Math.abs(vel[0]) + Math.abs(vel[1]) > 4) { pan(vel[0] * dt, vel[1] * dt); const k = Math.exp(-dt * 2.8); vel[0] *= k; vel[1] *= k; } if (wheel) { const k = 1 - Math.exp(-dt * 15), q = Math.log(wheel.s / hold().s); zoom(Math.exp(q * k), wheel.x, wheel.y); if (Math.abs(q) < 0.002) wheel = null; } if (hand) hand.el += (tilt(hand.s) - hand.el) * (1 - Math.exp(-dt * 3));
    const was = cam.get(), [name, v] = want(); if (name !== key) { if (!key || calm) cam.jump(!key && !calm && LEGS.length ? view(LEGS, 0.72) : v); if (key || !calm) cam.leave(v, W); key = name; } const c = cam.step(v, dt, hand ? 12 : 2.1, W), shift = Math.abs(near(c.x, was.x) - was.x) * c.s + Math.abs(c.y - was.y) * c.s + Math.abs(Math.log(c.s / was.s)) * W;
    if (E && !E.lost) { E.draw(c, W, H, dt, { far: c.s < 262 }); born++; } const land = E && !E.lost ? 1 - soft(6, 56, born) : 1; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); if (land > 0.004) plain(land, c); else layer = null;
    LENS = lens(c, W, H); MID = LENS.from(o.box().x, H / 2)[0]; rest = shift < 0.2 ? rest + dt : 0; const at = rest > 0.25 || calm ? [Math.round(c.x * c.s), Math.round(c.y * c.s), Math.round(Math.log(c.s) * W), W, H, ...LEGS.map((l) => l.id)].join() : ''; if (!at) NET = null; else if (!NET || NET.at !== at) NET = { at, busy: net(LENS, LEGS.map((l) => l.t), 1.09) }; // (once it stands still, a name goes to the side where the fewest lines pass)
    const J = plane(Date.now()), a = lines(LENS, J, dt), b = stops(LENS, J, dt), d = place(J, LENS, dt); if (shift > 0.05 || a || b || d) until = Math.max(until, now + 900); // (the paper land gets finer for a moment after the camera has come to rest)
    if (raf) { /* the hand asked for the next one already: never two for one frame */ } else if (P.size || wheel || Math.abs(vel[0]) + Math.abs(vel[1]) > 4 || (on && age < end) || (E && !E.lost && (born < 60 || E.busy())) || now < until) { raf = requestAnimationFrame(tick); } else { prev = 0; if (JET && !JET.ground && JET.trk != null && Date.now() - JET.ts < 75000) { const px = JET.gs * 1.852 / 3600 / 312 * c.s; nap = setTimeout(wake, clamp(250 / Math.max(px, 0.001), 16, 5000)); } } // (as often as the plane has moved a quarter of a point)
    if (!asked && (calm || !on || age > Math.max(end, 1.2))) { asked = true; paper(); }
  }
  // the finer land from the graphics chip, once the page has drawn itself: not where data is being saved
  function paper() { const c = navigator.connection; if ((c && c.saveData) || !window.WebGL2RenderingContext) return; (window.requestIdleCallback || setTimeout)(() => { paperWorld(o.land, { coarse }).then((e) => { E = e; E.size(W, H, landDpr()); wake(); setTimeout(() => { if (!E.lost) E.warm(); }, 1500); }).catch((e) => console.warn('land', e.message)); }, { timeout: 900 }); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { prev = 0; wake(); } });

  return { size, wake, aim,
    begin(world) { WORLD = unpackWorld(world); size(); if (!cam) cam = rig(idle()); wake(); },
    // the flights and places on the map, the plane, and which flights the camera shows (null: all). What was there before stays as it is; what is new draws
    // itself, what is gone fades. The camera only sets off when there is something else to see
    set(legs, st, j, frame = null) {
      const had = LEGS.length, old = new Map(LEGS.map((l) => [l.id, l])), oldS = new Map(STOPS.map((q) => [q.code, q])), now = new Set(legs.map((l) => l.id)), nowS = new Set(st.map((q) => q.code));
      for (const l of legs) { if (!SEEN.has(l.id)) SEEN.set(l.id, had ? age : 0); l.at = SEEN.get(l.id); const o = old.get(l.id) || GONE.find((q) => q.id === l.id); if (o) { l.fade = o.fade; l.wait = o.wait; } } for (const l of LEGS) if (!now.has(l.id) && !calm) { l.gone = true; GONE.push(l); SEEN.delete(l.id); } GONE = GONE.filter((l) => !now.has(l.id));
      for (const q of st) { const id = 'stop ' + q.code; if (!SEEN.has(id)) SEEN.set(id, had ? age : 0); q.at = SEEN.get(id); const o = oldS.get(q.code) || LEFT.find((x) => x.code === q.code); if (o) { q.fade = o.fade; q.wait = o.wait; } } for (const q of STOPS) if (!nowS.has(q.code) && !calm) { q.gone = true; LEFT.push(q); SEEN.delete('stop ' + q.code); } LEFT = LEFT.filter((q) => !nowS.has(q.code));
      LEGS = legs; STOPS = st; JET = j; FRAME = frame && frame.length ? frame : null; if (FOC && !FOC.some((id) => now.has(id))) FOC = null; end = Math.max(0, ...legs.map((l) => l.at + (l.wait || 0) + (l.time || 0.6)), ...st.map((q) => q.at + (q.wait || 0) + 0.5)); if (legs.length || st.length) on = true;
      if (W && goal && LEGS.length && !hand) { const v = view(sees()); if (Math.hypot(near(v.x, goal.x) - goal.x, (v.y - goal.y) * v.el) * v.s > 14 || Math.abs(Math.log(v.s / goal.s)) > 0.05) aim(); } else if (W && !LEGS.length && !hand && String([...nowS]) !== String([...oldS.keys()])) aim(); wake();
    },
    focus(ids) { const f = ids && ids.length ? ids : null; if (String(f) === String(FOC) && !hand) return; FOC = f; hand = null; wheel = null; vel = [0, 0, 0]; o.moved(false); aim(); },
    // how high the land is on the screen when these flights are as wide as the room: with the whole world in view there is no more of it above and below
    room(w) { if (!LEGS.length) return 1e9; const v = look(sees().map((l) => l.t), W || innerWidth, H || innerHeight, { u: 1, box: { x0: 0, x1: w, w, x: w / 2, y0: 0, y1: 1e4, h: 1e4, y: 5e3 } }, 24, 96); return 74 * v.s * Math.sin(v.el); },
    home() { hand = null; wheel = null; vel = [0, 0, 0]; o.moved(false); aim(); }, focused: () => FOC, state: () => ({ age, end, raf: !!raf, born, paper: !!E, lost: !!(E && E.lost), cam: cam && cam.get(), legs: LEGS.map((l) => ({ id: l.id, kind: l.kind, n: l.t.n, k: grown(l) })), jet: JET && plane(Date.now()), hand: !!hand }) };
}
