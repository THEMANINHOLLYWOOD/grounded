// The first flight round the page (journey.js): its length, the sheets that rise from the map and settle again, that all of it stays on the
// screen on every phone and desk, and the plane's way: no jumps, no kinks.  node test/journey.test.mjs
import assert from 'node:assert/strict';
import { END as OPENING } from '../opening.js';
import { LAYERS, N, AT, STOPS, LENGTH, WORDS, ease, cap, heights, seen, fit, plane, lens, onScreen, sweep, ENTER, leg, bow, wake, state, rank, turn } from '../journey.js';

const every = (from, to, fn, step = 1 / 60) => { for (let t = from; t <= to; t += step) fn(t); };

// ---- about half a minute, from the first white picture to "your turn"
assert.ok(OPENING + LENGTH > 27 && OPENING + LENGTH < 32, `half a minute, not ${OPENING + LENGTH}`);
assert.equal(STOPS.at(-1).until, LENGTH); for (let i = 1; i < STOPS.length; i++) assert.equal(STOPS[i].go, STOPS[i - 1].until, 'one stop after the other'); for (const s of STOPS) assert.ok(s.until - s.go - s.fly >= 0.75, `${s.k}: long enough to read`);
assert.deepEqual(STOPS.map((s) => s.k), ['day', 'tap', 'add', 'explore', 'menu', 'you']);
// few words, plain ones, and a finger does not click
for (const touch of [true, false]) { const w = WORDS(touch); for (const k of ['plane', 'layers', 'start', ...STOPS.map((s) => s.k)]) { assert.ok(w[k] && w[k].length <= 36, `${k}: "${w[k]}"`); assert.ok(/^[A-Z][^A-Z]*\.$/.test(w[k]), `a plain sentence: ${w[k]}`); } assert.equal(/click/i.test(Object.values(w).join()), !touch); }

// ---- the ceiling the plane pulls up behind it: up once, a while at the top, down once, never with a jerk
assert.equal(N, LAYERS.length - 1); assert.equal(cap(0), 0); assert.ok(cap(AT.dive[0]) > N + 0.5); assert.ok(cap(AT.dive[1]) < 1e-9);
{ let a = cap(0), v = 0, up = true; every(1 / 60, LENGTH, (t) => { const b = cap(t), w = b - a; if (w < -1e-9) up = false; assert.ok(up || w <= 1e-9, 'up, then down'); assert.ok(Math.abs(w) < 0.09, 'no jump at ' + t); assert.ok(Math.abs(w - v) < 0.008, `no jerk at ${t.toFixed(2)}: ${(w - v).toFixed(4)}`); a = b; v = w; }); }
{ let a = 0; every(0, 1, (u) => { const b = ease(u, 0.2); assert.ok(b >= a - 1e-12); a = b; }, 0.001); assert.equal(ease(0), 0); assert.equal(ease(1), 1); assert.ok(Math.abs(ease(0.5) - 0.5) < 1e-9); }

// ---- the sheets: all on the ground at first, none passes another, each stops at its own height
assert.deepEqual(heights(0), Array(N + 1).fill(0)); { const h = heights(N + 0.7); h.forEach((v, i) => assert.ok(Math.abs(v - i) < 1e-9, `sheet ${i} at ${v}`)); }
every(0, N + 0.7, (c) => { const h = heights(c); assert.equal(h[0], 0); for (let i = 1; i <= N; i++) { assert.ok(h[i] >= h[i - 1] - 1e-9, 'in their order'); assert.ok(h[i] <= Math.min(i, c) + 1e-9, 'under the plane'); assert.ok(h[i] >= -1e-9); } }, 0.01);
// what a layer shows comes when it parts from the one below, one layer after the other
for (let i = 1; i <= N; i++) assert.equal(seen(heights(0), i), 0); for (let i = 1; i <= N; i++) assert.ok(seen(heights(N + 0.7), i) > 0.999); { const h = heights(1.6); assert.ok(seen(h, 1) > 0.95 && seen(h, 2) < 0.9 && seen(h, 3) === 0, 'one at a time'); }

// ---- on every screen: the whole stack is on it, under the words, and its sheets stand apart
for (const [w, h] of [[320, 568], [360, 640], [375, 667], [390, 664], [390, 844], [430, 932], [600, 960], [768, 1024], [820, 1180], [844, 390], [1024, 768], [1280, 720], [1366, 768], [1440, 860], [1920, 1080], [2560, 1300], [3440, 1440]]) {
  const F = fit(w, h), k = `${w} by ${h}: ${JSON.stringify(F)}`, sin = Math.sin(F.el), high = F.d * sin; assert.ok(F.x0 - F.d / 2 >= 8 && F.x0 + F.d / 2 <= w - 8, 'across ' + k); assert.ok(F.y0 + high / 2 <= h - 14, 'the bottom ' + k);
  const top = F.y0 - F.gap * N - high / 2; assert.ok(top >= (F.tall ? F.words : 14), `the top (${top.toFixed(0)}) ` + k); assert.ok(F.gap >= F.d * 0.17, 'apart ' + k); assert.ok(F.tag > 9 && 17 + F.tag * 0.56 * Math.max(...LAYERS.map((s) => s.length)) < F.d / Math.SQRT2, `the longest name stays on its sheet (${F.tag.toFixed(1)} px) ` + k); assert.ok(F.gap < F.d * 0.42, 'but not too far ' + k); if (F.tall) assert.ok(F.d >= Math.min(w - 60, 230), 'large enough ' + k); else assert.ok(F.x0 - F.d / 2 > w * 0.2, 'room for the words on the left ' + k);
}

// ---- the plane up there: always over the topmost sheet, never far above it, close around the stack, without a kink
{ let p = plane(ENTER), v = null; every(ENTER, AT.dive[0], (t) => { const q = plane(t), d = q.map((a, i) => a - p[i]), h = heights(cap(t)); assert.ok(q[1] > h[N] + 0.2, `over the sheets at ${t.toFixed(2)}`); assert.ok(q[1] < h[N] + 1.1, 'and close to them'); assert.ok(Math.hypot(q[0], q[2]) < 1.3 && Math.hypot(q[0], q[2]) > 0.5, 'round them'); if (v) assert.ok(Math.hypot(...d.map((a, i) => a - v[i])) < 0.006, `no kink at ${t.toFixed(2)}`); if (t > ENTER + 0.02) v = d; p = q; }); }
// ---- and its way over the screen, on every one of them: in from the left, then never off it nor over the words, and no turn that would look like a jerk
const views = [[320, 568, 9], [360, 640, 9.6], [375, 667, 10], [390, 664, 9.6], [390, 844, 10.9], [430, 932, 11.9], [600, 960, 12.6], [768, 1024, 13.4], [820, 1180, 14], [844, 390, 8.4], [1024, 768, 14.8], [1280, 720, 13.8], [1366, 768, 14.8], [1440, 860, 16.4], [1920, 1080, 20.6], [2560, 1300, 25], [3440, 1440, 30]];
for (const [w, h, px] of views) { const F = fit(w, h), from = { x: 0, z: 2, yaw: 0, el: 0.86, zoom: 1 }, way = sweep(from, F, w, h, h / px), k = `${w} by ${h}`, m = 16, top = F.tall ? 30 + (F.words - 38) / 2 + 8 : 8; let a = way(0), b = null, most = 0, tight = Infinity; assert.ok(a[0] < -40, 'from beyond the edge ' + k);
  every(1 / 60, AT.dive[0], (t) => { const c = way(t), v = [(c[0] - a[0]) * 60, (c[1] - a[1]) * 60]; if (t > 0.45) assert.ok(c[0] > m && c[0] < w - m && c[1] > top && c[1] < h - 40, `on the screen at ${t.toFixed(2)}: ${c.map(Math.round)} ${k}`); if (b) { const pull = Math.abs(v[0] * b[1] - v[1] * b[0]) * 60; most = Math.max(most, Math.hypot(v[0] - b[0], v[1] - b[1]) * 60); if (t > 0.4) tight = Math.min(tight, Math.hypot(...v) ** 3 / Math.max(pull, 1e-6)); } a = c; b = v; }); assert.ok(most < (w + h) * 0.95, `no jerk (${Math.round(most)}) ${k}`); assert.ok(tight > Math.min(w, h) * 0.05, `no tight turn (${Math.round(tight)} px) ${k}`);
  { const e = 1e-5, l = way(ENTER - e), r = way(ENTER + e), s = way(ENTER - 0.004), u = way(ENTER + 0.004); assert.ok(Math.hypot(l[0] - r[0], l[1] - r[1]) < 0.05, 'in one piece ' + k); assert.ok(Math.hypot((l[0] - s[0]) - (u[0] - r[0]), (l[1] - s[1]) - (u[1] - r[1])) < 0.1, 'and as fast on both sides ' + k); }
  { const [x, y] = way(0.6); assert.ok(x > 24 && x < w * 0.6 && y > 60 && y < h * 0.42, `soon there, under the words: ${Math.round(x)}, ${Math.round(y)} ${k}`); } assert.ok(way(AT.dive[0])[0] < F.x0 - F.d * 0.15, 'it dives from the left ' + k); }
// ---- the numbers for the view: untouched at first, the stack in its place at the end
{ const F = fit(390, 844), from = { x: 3, z: 2, yaw: 0.2, el: 0.86, zoom: 0.5 }, A = lens(0, 1, from, F, 844, 40), B = lens(1, 5, from, F, 844, 40), near1 = (a, b) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 0.01), `${a} is not ${b}`); assert.equal(A.zoom, 0.5); near1([A.yaw, A.el], [0.2, 0.86]); near1(onScreen(A, [3, 0, 2], from, F, 390, 844, 40), [195, 422]); near1(onScreen(B, [0, 0, 0], from, F, 390, 844, 40), [F.x0, F.y0]);
  const c = Math.SQRT1_2 * 27 * 2, [x] = onScreen({ ...B, yaw: 0 }, [c, 0, 0], from, F, 390, 844, 40); assert.ok(Math.abs(x - F.x0 - F.d / 2) < 0.01, 'a sheet as wide as fit() has it'); }

// ---- a stretch over the screen: starts where and as fast as the plane was, ends at rest where it should
{ const P = leg([10, 20], [300, -40], [400, 700], 1.2, 0), Q = leg([10, 20], [300, -40], [400, 700], 1.2, 1), e = 1e-4, R = leg([10, 20], [300, -40], [400, 700], 1.2, e), S = leg([10, 20], [300, -40], [400, 700], 1.2, 1 - e); assert.deepEqual(P.map(Math.round), [10, 20]); assert.deepEqual(Q.map(Math.round), [400, 700]);
  assert.ok(Math.abs((R[0] - P[0]) / (e * 1.2) - 300) < 3 && Math.abs((R[1] - P[1]) / (e * 1.2) + 40) < 3, 'as fast as it was'); { const f = (u) => leg([10, 20], [300, -40], [400, 700], 1.2, u, 0.1, [50, 0])[1], pull = (u) => (f(u + e) - 2 * f(u) + f(u - e)) / (e * e); assert.ok(Math.abs(pull(2 * e)) < 40 && Math.abs(pull(1 - 2 * e)) < 40, 'without a pull at either end'); } assert.ok(Math.hypot(Q[0] - S[0], Q[1] - S[1]) / (e * 1.2) < 3, 'and at rest'); }

// the bend it takes keeps it on the screen, wherever the day's hand is; and is the wished one where there is room
{ for (const w of [320, 390, 430]) for (const x of [70, 95, 150, 220, 300]) { if (x > w - 40) continue; const p = [w * 0.29, 170], v = [-85, 40], q = [x, 800], b = bow(p, v, q, 2.3, w, 0.06); for (let u = 0.05; u < 1; u += 0.01) { const [a] = leg(p, v, q, 2.3, u, b); assert.ok(a > 26 && a < w - 26, `${w}, to ${x}: ${a.toFixed(0)} at ${u.toFixed(2)}`); } } assert.equal(bow([700, 100], [-100, 40], [1000, 800], 2.3, 1440, 0.12), 0.12); assert.equal(bow([10, 10], [0, 0], [300, 10], 1, 320, 0.1), 0.1); }

// its trail: as long on a fast screen as on a slow one, never more points than there is room for, and still there when time stands still
for (const hz of [20, 60, 120, 240]) { const L = []; let c = 0; for (let i = 0; i < hz * 4; i++) { c += 1 / hz; wake(L, [i, 0, 0, c], 1.8); } assert.ok(L.length <= 148 && c - L[0][3] > 1.7 && c - L[0][3] <= 1.81, `${hz} Hz: ${L.length} points, ${(c - L[0][3]).toFixed(2)} s`); assert.equal(L[L.length - 1][0], hz * 4 - 1, 'up to the plane'); const n = L.length, a = L[0][3]; for (let i = 0; i < 500; i++) wake(L, [1e4 + i, 0, 0, c], 1.8); assert.ok(L.length <= n + 1 && L[0][3] === a, 'held still'); assert.equal(L[L.length - 1][0], 10499); }

// ---- the sheets are filled one a frame, and rather in a quick one; but on a phone that has no quick ones they are all filled as well, in good time
for (const hz of [8, 15, 24, 30, 60, 120]) { const held = { t: 0 }; const dt = Math.min(1 / hz, 0.05); let n = 0, t = 0; while (t < 1) { t += dt; if (turn(held, dt)) n++; } assert.ok(n >= 5, `${hz} pictures a second: only ${n} of 5 sheets in a second of the flight`); }
{ const held = { t: 0 }; assert.equal(turn(held, 1 / 60), true); assert.equal(turn(held, 0.045), false, 'not in a slow one'); assert.equal(turn(held, 1 / 60), true); }

// ---- the picture at any moment, and when someone taps to go on in the middle of it: from just there back to the map, without a jump
{ const on = state(5); assert.ok(on.lean === 1 && on.hole === 1 && on.cap > 2); const off = state(AT.done); assert.ok(off.lean === 0 && off.hole === 0 && off.cap === 0); assert.deepEqual(state(0), { lean: 0, hole: 0, cap: 0 });
  const mid = state(3.1), then = state(AT.dive[0], mid); for (const k of ['lean', 'hole', 'cap']) assert.ok(Math.abs(mid[k] - then[k]) < 1e-9, k); every(AT.dive[0], AT.done, (t) => { const s = state(t, mid); for (const k of ['lean', 'hole', 'cap']) assert.ok(s[k] <= mid[k] + 1e-9 && s[k] >= 0); }); assert.deepEqual(state(AT.done, mid), { lean: 0, hole: 0, cap: 0 });
  // while the white is open the sheets lie on the map: nothing stands in the air over the whole world
  every(0, LENGTH, (t) => { const s = state(t); if (s.cap > 0.02) assert.ok(s.hole > 0.55, `at ${t.toFixed(2)}: ${JSON.stringify(s)}`); }); }

// ---- the plane it taps: well on its way, a flight long enough to see, all of it on the screen, near the place that was wished for
{ const box = [20, 60, 370, 700], want = [195, 400], good = { at: [200, 390], from: [80, 420], to: [320, 380], u: 0.4 }; assert.ok(rank(good, want, box) < Infinity);
  assert.equal(rank({ ...good, u: 0.97 }, want, box), Infinity, 'nearly there'); assert.equal(rank({ ...good, to: [500, 380] }, want, box), Infinity, 'goes off the screen'); assert.equal(rank({ ...good, from: [190, 395], to: [230, 380] }, want, box), Infinity, 'too short'); assert.ok(rank(good, want, box) < rank({ ...good, at: [120, 300] }, want, box), 'the nearer one'); }
console.log('journey: all good');
