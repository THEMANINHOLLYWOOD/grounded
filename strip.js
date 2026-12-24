// strip.js: time, along the bottom of the page. One endless line: the moment on screen is always under the playhead, which rests near the
// right end while the map is live and glides to the middle in the past. Drag or flick the line, pull the live
// mark back, tap a place, or draw the line back (scroll, pinch) until days, weeks and months are on it. It draws itself from what the page
// tells it and knows nothing about planes:
//   A.busy()  the bar shows something else now          A.now(), A.moment(), A.live()   unix seconds; is the moment now?
//   A.level(t)  0..1, how full the sky is               A.recorded()  [[t0, t1]] that were recorded, not modeled
//   A.bands()  [{ a, b, label }]  A.events()  [{ t, id, name }]     A.off(t)  seconds the clock on the wall is ahead of UTC
//   A.loop()  null, or { t }: the last day goes round by itself, and is at t: the line stands with that whole day on it, the mark walks
//   A.clock(t, k, loop), A.say(t)  texts    A.key()  changes when any of these would     A.drag(t), A.settle(t), A.tap(t), A.event(id)
import { voyage } from './geo.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, f) => a + (b - a) * f, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HOUR = 3600, DAY = 86400, TOP = 18, BOT = 15, FACE = 'ui-sans-serif, system-ui, sans-serif', INK = '22,25,29', STOP = '217,72,43', LIVE = '31,157,107', REST = 0.86;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MINK = 0.06, MAXK = 240; // px an hour: two years across a desktop, down to a few hours
export const restK = (W) => clamp(W / 21, 15, 50); // at rest: most of a day
const hourName = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`;

// the marks on the line between two moments at k px an hour: { t, a (strength of the tick), h (its height), s (label), b (bold), l (strength of the label) }
export function ticks(t0, t1, k, off) {
  const out = [], hr = k > 1.5; let day = Math.floor((t0 + off(t0)) / DAY) - 1; const end = Math.floor((t1 + off(t1)) / DAY) + 1, dp = k * 24;
  // one way to write a day leaves before the next one comes: both stand at the same place, and the line may come to rest anywhere in between
  const far = smooth(89, 94, dp), mid = smooth(46, 51, dp) * (1 - smooth(83, 88, dp)), old = 1 - smooth(40, 45, dp), near = smooth(19, 25, dp) * old, mp = dp * 30.4;
  for (; day <= end; day++) {
    const u = new Date(day * DAY * 1000), d = u.getUTCDate(), m = u.getUTCMonth(), noon = day * DAY + 43200, o = off(noon - off(noon)), t = day * DAY - off(day * DAY - o); // its midnight on that wall clock
    if (t >= t0 && t <= t1) { const first = d === 1, jan = first && m === 0;
      if (dp > 38 && !(first && old > 0.01)) out.push({ t, a: 0.2 + 0.3 * smooth(38, 50, dp), h: 5 + far, s: '', b: false, l: 0 });
      if (far > 0.01) out.push({ t, a: 0, h: 0, s: `${WD[u.getUTCDay()]}, ${MON[m]} ${d}`, b: true, l: far });
      if (mid > 0.01) out.push({ t, a: 0, h: 0, s: `${MON[m]} ${d}`, b: first, l: mid });
      if (near > 0.01 && !first) out.push({ t, a: dp > 38 ? 0 : 0.3 * near, h: 4, s: String(d), b: false, l: near });
      if (first && old > 0.01) out.push({ t, a: 0.55, h: jan ? 7 : 5, s: jan ? String(u.getUTCFullYear()) : MON[m], b: true, l: old * (jan ? 1 : smooth(30, 42, mp)) });
      else if (!first && dp < 25) out.push({ t, a: 0.22 * smooth(4, 9, dp) * (1 - near), h: 3, s: '', b: false, l: 0 }); }
    if (!hr) continue;
    for (let h = 1; h < 24; h++) { const lv = h % 12 === 0 ? 12 : h % 6 === 0 ? 6 : h % 3 === 0 ? 3 : 1, a = smooth(4, 11, lv * k); if (a < 0.01) continue;
      const w = day * DAY + h * HOUR, q = w - off(w - o); if (q < t0 || q > t1) continue; out.push({ t: q, a: (lv > 1 ? 0.3 : 0.14) * a, h: lv > 1 ? 4 : 2, s: hourName(h), b: false, l: smooth(46, 62, lv * k) * (lv === 1 ? smooth(50, 64, k) : 1) }); }
  }
  return out;
}

// how full the sky was, for the curve over the line. Planes that were counted (I: [t, n], oldest first) and planes that are modeled (m(t)) are two measures:
// the feeds do not see all there is. And the counts waver, and stand minutes apart, now and then hours. Drawn as they are, the line would hop. So it runs
// through the counts, evened out over half an hour to either side, straight on over a gap, and from their ends it leans over to the model
export function curve(I, m, { even = 1800, gap = 3 * HOUR, lean = 3 * HOUR } = {}) {
  const n = I.length; if (!n) return m;
  const E = I.map(([t, c], i) => { let s = c, w = 1; for (const d of [-1, 1]) for (let j = i + d; I[j] && Math.abs(I[j][0] - t) < even; j += d) { const q = 1 - Math.abs(I[j][0] - t) / even; s += I[j][1] * q; w += q; } return s / w; });
  const r = E.map((e, i) => e / Math.max(1, m(I[i][0]))), R = Math.max(0.05, r.reduce((a, b) => a + b, 0) / n); // the share of them all that is counted, on the whole
  return (t) => { let lo = 0, b = n; while (lo < b) { const q = (lo + b) >> 1; if (I[q][0] <= t) lo = q + 1; else b = q; } const a = b - 1;
    if (a >= 0 && b < n && I[b][0] - I[a][0] <= gap) return lerp(E[a], E[b], (t - I[a][0]) / (I[b][0] - I[a][0])) / R;
    const pull = (i) => (i >= 0 && i < n ? (r[i] / R - 1) * (1 - smooth(0, lean, Math.abs(t - I[i][0]))) : 0); return m(t) * (1 + pull(a) + pull(b)); };
}

export default function strip({ el, canvas, read, A, coarse = false, reduce = false }) {
  const g = canvas.getContext('2d'), P = new Map(), S = { t: 0, k: 0, kw: 0, h: null, v: 0, want: null, held: false, hover: null, glide: null, last: '', wheel: 0, tap: null, pinch: 0, trail: [], grip: null, walk: 0, edge: REST, fit: false }; // walk: how far behind now the mark is while the day goes round; edge: where now stands meanwhile
  const width = () => el.clientWidth || 1, hx = () => width() * (S.h ?? REST), pps = () => (S.k || restK(width())) / HOUR, at = (x) => S.t + (x - hx()) / pps(), xOf = (t) => hx() + (t - S.t) * pps();
  const px = (e) => e.clientX - el.getBoundingClientRect().left; let hideT = 0;
  const lim = (t) => { const n = A.now(); return S.free || t <= n ? t : n + (t - n) / (1 + (t - n) * pps() / 14); }; // the line gives a little beyond now, and springs back
  function readout(t, x, stay) { read.innerHTML = A.say(t); read.style.left = clamp(x, 72, width() - 72) + 'px'; read.classList.add('on'); document.body.classList.add('tlr'); clearTimeout(hideT); if (!stay) hideT = setTimeout(hush, 1300); }
  function hush() { clearTimeout(hideT); read.classList.remove('on'); document.body.classList.remove('tlr'); }
  function begin() { if (!S.held) { if (A.start) A.start(); S.held = true; S.v = 0; S.glide = null; if (!S.walk) S.t = A.moment(); S.walk = 0; S.fit = false; S.want = S.t; S.free = S.t > A.now() + 30; } }
  function done() { S.held = false; S.want = null; S.v = 0; S.grip = null; const n = A.now(), t = Math.abs(S.t - n) * pps() < 9 ? n : S.free ? S.t : Math.min(S.t, n); A.settle(t); if (S.hover == null) { clearTimeout(hideT); hideT = setTimeout(hush, 900); } }
  el.addEventListener('pointerdown', (e) => {
    if (A.busy() || (e.button && e.button !== 0)) return; const x = px(e); P.set(e.pointerId, x); try { el.setPointerCapture(e.pointerId); } catch { /* already up */ }
    if (P.size === 2) { const [a, b] = [...P.values()]; S.pinch = Math.max(12, Math.abs(a - b)); S.k0 = S.k || restK(width()); S.tap = S.grip = null; begin(); return; }
    S.grip = null; S.tap = { x, y: e.clientY, walk: S.walk > 0, mark: !S.held && A.live() && Math.abs(x - hx()) < (coarse || e.pointerType !== 'mouse' ? 30 : 12) }; S.v = 0; S.trail = [[performance.now(), x]]; if (S.held) S.want = S.t; A.press && A.press(); });
  el.addEventListener('pointermove', (e) => {
    if (A.busy()) return; const x = px(e), touch = coarse || e.pointerType !== 'mouse';
    if (!P.has(e.pointerId)) { if (!touch) { S.hover = x; if (!S.held) readout(at(x), x, true); } return; }
    const was = P.get(e.pointerId); P.set(e.pointerId, x);
    if (P.size === 2) { const [a, b] = [...P.values()]; S.k = S.kw = clamp(S.k0 * Math.max(12, Math.abs(a - b)) / S.pinch, MINK, MAXK); return; }
    if (S.tap && Math.abs(x - S.tap.x) < (touch ? 7 : 4)) return; if (S.tap) { const t = S.tap; S.tap = null; begin(); if (t.mark && (t.walk || x < t.x)) S.grip = hx() - S.t * pps(); S.want -= (x - t.x) / pps() * (S.grip == null ? 1 : -1); } else if (S.held) S.want -= (x - was) / pps() * (S.grip == null ? 1 : -1); // (the live mark pulled back: it goes with the finger, and the line stays)
    S.trail.push([performance.now(), x]); while (S.trail.length > 2 && S.trail[S.trail.length - 1][0] - S.trail[0][0] > 90) S.trail.shift(); });
  const up = (e) => {
    if (!P.has(e.pointerId)) return; P.delete(e.pointerId); if (P.size) { const x = [...P.values()][0]; S.trail = [[performance.now(), x]]; return; } if (A.busy()) { S.tap = null; return; }
    if (S.tap && e.type === 'pointerup') { const x = S.tap.x, held = S.held; S.tap = null; if (held) { done(); return; } const ev = near(x); if (ev) { A.event(ev.id); return; } let t = at(x); if (Math.abs(x - xOf(A.now())) < 12) t = A.now(); A.tap(t); if (coarse || e.pointerType !== 'mouse') readout(t, x); return; }
    S.tap = null; if (!S.held) return; const T = S.trail, a = T[0], b = T[T.length - 1], ms = b && a ? performance.now() - a[0] : 0; S.v = S.grip == null && ms > 12 && performance.now() - b[0] < 70 ? clamp((b[1] - a[1]) / ms, -4, 4) : 0; if (reduce || Math.abs(S.v) < 0.06) { S.v = 0; if (Math.abs(S.want - S.t) * pps() < 2) done(); } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => { S.hover = null; if (!S.held && !P.size) hush(); });
  el.addEventListener('wheel', (e) => { if (A.busy()) return; e.preventDefault(); const f = e.deltaMode === 1 ? 16 : 1; if (!e.ctrlKey && (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey)) { begin(); S.want += (e.deltaX || e.deltaY) * f / pps(); S.wheel = 0.16; } else S.kw = clamp((S.kw || S.k || restK(width())) * Math.exp(-e.deltaY * f * (e.ctrlKey ? 0.012 : 0.0028)), MINK, MAXK); }, { passive: false });
  el.tabIndex = 0; el.setAttribute('role', 'slider'); el.setAttribute('aria-label', 'Time');
  el.addEventListener('keydown', (e) => { if (A.busy() || e.metaKey || e.ctrlKey || e.altKey) return; const h = { ArrowLeft: -600, ArrowRight: 600, PageUp: -DAY, PageDown: DAY }[e.key], t = S.glide ? S.glide.t1 : A.moment(); if (h) A.tap(t + h * (e.shiftKey ? 6 : 1)); else if (e.key === 'End' || e.key === 'Home') A.tap(A.now()); else if (e.key === '+' || e.key === '=') zoom(1.6); else if (e.key === '-') zoom(1 / 1.6); else return; e.preventDefault(); e.stopPropagation(); });
  function zoom(f) { S.kw = clamp((S.kw || S.k || restK(width())) * f, MINK, MAXK); }
  function near(x) { let best = null, bd = coarse ? 16 : 10; const k = pps() * HOUR; if (k > 12) return null; for (const ev of A.events()) { const d = Math.abs(xOf(ev.t) - x); if (d < bd) { bd = d; best = ev; } } return best; }
  // to another moment: the line travels there (far away, weeks fly by under it). Tells the page how long that takes
  function glide(t0, t1) { if (S.walk) { t0 = S.t; S.walk = 0; S.fit = false; } const k = pps(), rest = restK(width()) / HOUR, k1 = Math.max(k, Math.min(rest, k * 40)), v = voyage(width() / k, width() / Math.max(k1, rest * 0.6), Math.abs(t1 - t0), 1.3), dur = reduce ? 0.01 : clamp(0.4 + v.S * 0.36, 0.5, 2.6); S.glide = { t0, t1, v, W: width(), t: 0, dur }; S.held = false; S.want = null; S.v = 0; return dur; }

  function frame(dt) {
    if (A.busy()) { S.last = ''; return; } const W = width(), rest = restK(W); if (!S.k) S.k = rest; if (S.h == null) S.h = A.live() ? REST : 0.5; const lp = S.held || S.glide || !A.loop ? null : A.loop();
    if (S.held) {
      if (S.wheel > 0) { S.wheel -= dt; if (S.wheel <= 0 && Math.abs(lim(S.want) - S.t) * pps() > 1) S.wheel = 0.05; }
      if (S.v) { S.want -= S.v * dt * 1000 / pps(); S.v *= Math.exp(-dt * 3.4); if (Math.abs(S.v) < 0.02 || (!S.free && S.want > A.now())) S.v = 0; }
      const goal = P.size || S.wheel > 0 ? lim(S.want) : S.free ? S.want : Math.min(S.want, A.now()); S.t += (goal - S.t) * (reduce ? 1 : 1 - Math.exp(-dt * 26)); if (S.grip != null) S.h = clamp((S.grip + S.t * pps()) / W, 0.04, 0.97); A.drag(S.free ? S.t : Math.min(S.t, A.now()));
      readout(S.free ? S.t : Math.min(S.t, A.now()), hx(), true); if (!P.size && !S.v && !(S.wheel > 0) && Math.abs(goal - S.t) * pps() < 0.6) done();
    } else if (S.glide) { const q = S.glide; q.t = Math.min(1, q.t + dt / q.dur); const e = q.t < 0.5 ? 4 * q.t ** 3 : 1 - (2 - 2 * q.t) ** 3 / 2, [u, w] = q.v.at(e * q.v.S); S.t = q.t >= 1 ? q.t1 : q.t0 + (q.t1 - q.t0) * u; S.k = S.kw = clamp(q.W / w * HOUR, MINK, MAXK); if (q.t >= 1) S.glide = null; }
    else if (lp || S.walk) { const now = A.now(); if (lp && S.fit !== W && W > 60) { S.fit = W; S.kw = (clamp((W - 64) / W, 0.6, REST) * W - 12) / 24; if (!S.walk) S.edge = S.h; }
      if (lp) { if (!P.size || !S.walk) S.walk = Math.max(1, now - lp.t); } else if (!P.size) { S.walk *= Math.exp(-dt * (reduce ? 99 : 9)); if (S.fit) { S.fit = false; S.kw = rest; } if (S.walk * pps() < 0.4) S.walk = 0; } S.t = now - S.walk; }
    else S.t = A.moment();
    if (S.kw && Math.abs(S.kw / S.k - 1) > 0.002) S.k *= Math.pow(S.kw / S.k, 1 - Math.exp(-dt * 12));
    if (S.walk) { const goal = lp || P.size ? clamp((W - 64) / W, 0.6, REST) : REST; S.edge += (goal - S.edge) * (reduce ? 1 : 1 - Math.exp(-dt * 5)); S.h = S.edge - S.walk * pps() / W; }
    else if (!P.size && !S.held) { const goal = A.live() ? REST : 0.5; S.h = Math.abs(goal - S.h) < 0.0008 || reduce ? goal : S.h + (goal - S.h) * (1 - Math.exp(-dt * 5)); }
    draw(W);
  }
  function draw(W) {
    const H = el.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2), now = A.now(), loop = S.walk > 0, live = A.live() && !loop, key = [W, H, dpr, (S.t * pps() * 4) | 0, S.k.toFixed(3), S.h.toFixed(4), S.hover == null || S.held ? '' : S.hover | 0, (now * pps() * 2) | 0, live, loop, A.key(), (S.t / 60) | 0].join(); if (!H || key === S.last) return; S.last = key;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    const p = pps(), k = S.k, h0 = hx(), tL = S.t - h0 / p, tR = S.t + (W - h0) / p, X = (t) => h0 + (t - S.t) * p, base = H - BOT, hgt = base - TOP, full = smooth(1.1, 3.6, k), Y = (t) => base - clamp(A.level(t), 0, 1.04) * hgt * 0.95 * full;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.lineJoin = 'round';
    // when no departures were allowed: hatched
    const bands = A.bands().filter((b) => b.b > tL && b.a < tR); for (const b of bands) { const x0 = X(b.a), x1 = Math.max(x0 + 2, X(b.b)), a = Math.max(-8, x0), z = Math.min(W + 8, x1); g.fillStyle = `rgba(${STOP},.07)`; g.fillRect(a, TOP - 5, z - a, hgt + 5);
      if (x1 - x0 > 14) { g.save(); g.beginPath(); g.rect(a, TOP - 5, z - a, hgt + 5); g.clip(); g.strokeStyle = `rgba(${STOP},.22)`; g.lineWidth = 1; g.beginPath(); for (let x = x0 - hgt + Math.max(0, Math.floor((a - x0) / 5)) * 5; x < z + 6; x += 5) { g.moveTo(x, base); g.lineTo(x + hgt + 5, TOP - 5); } g.stroke(); g.restore(); }
      g.fillStyle = `rgba(${STOP},.75)`; g.fillRect(x0 - 0.5, TOP - 5, 1, hgt + 5); g.fillRect(x1 - 0.5, TOP - 5, 1, hgt + 5); }
    // how full the sky is: stronger up to the moment shown, and where it was recorded rather than modeled
    const rec = A.recorded().map(([a, b]) => [Math.max(-4, X(a)), Math.min(W + 4, X(b))]).filter(([a, b]) => b > a);
    if (full > 0.01) { const ds = Math.max(60, 2.5 / p), n = Math.ceil((tR - tL) / ds) + 3, s0 = Math.floor(tL / ds) * ds, line = new Path2D(), area = new Path2D(); let x = 0; area.moveTo(X(s0), base); for (let i = 0; i < n; i++) { const t = s0 + i * ds, y = Y(t); x = X(t); i ? line.lineTo(x, y) : line.moveTo(x, y); area.lineTo(x, y); } area.lineTo(x, base); area.closePath();
      const part = (x0, x1, fa, la, lw) => { if (x1 <= x0) return; g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0, base + 1); g.clip(); g.fillStyle = `rgba(${INK},${fa * full})`; g.fill(area); g.strokeStyle = `rgba(${INK},${la * full})`; g.lineWidth = lw; g.stroke(line); g.restore(); };
      const end = live ? W + 4 : W - 12; /* (away from now the way back to it lies over the end of the line: the curve ends under it) */ part(-4, Math.min(h0, end), 0.055, 0.42, 1.1); part(h0, end, 0.025, 0.2, 1); for (const [a, b] of rec) { part(a, Math.min(b, h0, end), 0.075, 0.5, 1.5); part(Math.max(a, h0), Math.min(b, end), 0.035, 0.3, 1.3); } }
    else for (const [a, b] of rec) { g.fillStyle = `rgba(${INK},.5)`; g.fillRect(a, base - 3, Math.max(2, b - a), 3); }
    g.fillStyle = `rgba(${INK},.14)`; g.fillRect(0, base, W, 1);
    // hours, days, months, years
    for (const m of ticks(tL, tR, k, A.off)) { const x = X(m.t); if (m.a > 0.01) { g.fillStyle = `rgba(${INK},${m.a})`; g.fillRect(x - 0.5, base + 1, 1, m.h); } if (m.l > 0.02 && x > -30 && x < W + 30) { g.font = `${m.b ? 600 : 500} 9.5px ${FACE}`; g.fillStyle = `rgba(${INK},${(m.b ? 0.7 : 0.45) * m.l})`; const w = g.measureText(m.s).width / 2; g.fillText(m.s, x < w ? w + Math.min(0, x) : x > W - w ? W - w + Math.max(0, x - W) : x, H - 1); } } // (a label at the edge waits there until its mark has left)
    // what is written over the line, first come first served
    const used = [], write = (s, x, y, col, font = `600 9.5px ${FACE}`, must) => { g.font = font; const w = g.measureText(s).width / 2 + 5; x = clamp(x, w - 3, W - w + 3); if (!must && used.some(([a, b]) => x - w < b && x + w > a)) return false; used.push([x - w, x + w]); g.fillStyle = col; g.fillText(s, x, y); return true; };
    const X0 = h0, clock = A.clock(S.t, k, loop), head = live ? LIVE : loop ? STOP : INK; write((live ? 'live ' : '') + clock, X0, 9, `rgb(${head})`, `600 10px ${FACE}`, true);
    const xn = X(now); if (!live && !loop && xn > -20 && xn < W + 20) write('now', xn, 9, `rgb(${LIVE})`);
    for (const b of bands) if (b.label) { const x0 = Math.max(0, X(b.a)), x1 = Math.min(W, X(b.b)); if (x1 - x0 > 8 || k < 12) write(b.label, (x0 + x1) / 2, 9, `rgb(${STOP})`); }
    if (k < 12) { const f = 1 - smooth(8, 12, k); for (const ev of A.events()) { const x = X(ev.t); if (x < -6 || x > W + 6) continue; g.fillStyle = `rgba(${STOP},${0.9 * f})`; g.beginPath(); g.arc(x, base - 5, 2.6, 0, 7); g.fill(); if (x > 4 && x < W - 4) write(ev.name, x, 9, `rgba(${INK},${0.6 * f})`, `500 9.5px ${FACE}`); } }
    if (S.hover != null && !S.held && !P.size) { const t = at(S.hover), y = full > 0.5 ? Y(t) : base; g.fillStyle = `rgba(${INK},.3)`; g.fillRect(S.hover - 0.5, TOP - 5, 1, hgt + 5); g.fillStyle = '#fff'; g.strokeStyle = `rgb(${INK})`; g.lineWidth = 1.2; g.beginPath(); g.arc(S.hover, y, 2.6, 0, 7); g.fill(); g.stroke(); }
    if (!live && xn > -4 && xn < W + 4) { g.fillStyle = `rgba(${LIVE},.8)`; g.fillRect(xn - 0.5, TOP - 5, 1, hgt + 5); g.beginPath(); g.arc(xn, full > 0.5 ? Y(now) : base, 2.4, 0, 7); g.fill(); }
    g.fillStyle = `rgb(${loop ? '255,107,74' : head})`; g.fillRect(X0 - 0.75, TOP - 5, 1.5, hgt + 6); g.beginPath(); g.arc(X0, full > 0.5 ? Y(S.t) : base, 3.1, 0, 7); g.fill();
    const say = loop ? 'the last day, playing' : (live ? 'live, ' : '') + clock; if (say !== S.said) { S.said = say; el.setAttribute('aria-valuetext', say); el.setAttribute('aria-valuenow', Math.round(loop ? now : S.t)); }
  }
  return { frame, glide, zoom, hush, S, at, xOf, get held() { return S.held; }, get down() { return P.size > 0; }, get moving() { return S.held || !!S.glide; }, stop: () => { S.held = false; S.glide = null; S.v = 0; S.walk = 0; S.fit = false; S.want = S.grip = null; }, redraw: () => { S.last = ''; }, set: (k) => { S.k = S.kw = k; } };
}
