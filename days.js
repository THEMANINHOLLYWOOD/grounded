// Grounded: the sky at any moment, worked out in place.
//
// d/w1/day.json is one typical day of the whole world's airline flights (94,707 of them, made from two days of real tracks:
// grounded-data/build-world-sched.mjs). readDay() opens it. build() turns it into the flights of any stretch of time: the typical day
// repeated, held or cut by an event if there is one, and, where a day was recorded, the recording in its place. Nothing is stored minute
// by minute except a recording: where a modeled flight is comes from its route (the great circle, or the way flights really take around
// closed airspace) and the clock, so a whole new day takes a few milliseconds and is the same on every screen.
//
//   const S = readDay(json), sky = build(S, t0, minutes, { rule, rec });   sky.at(k, minutes after its first one, out) -> out.x, out.y, out.z
//   await softly(building(S, ...)) does the same a few milliseconds at a time, so that a page that is moving does not stumble; warming(sky, m)
//   then works out the ways of the flights in the air at minute m (they are otherwise worked out when first asked for)
//
// x and z are the map's (z = -y; a flight over the date line runs on past the edge of the map). y is the height: 0.02 + feet / 40,000.
import { placeLL, unplaceXY, near, circle, gcKm, fromOld, kmXY } from './geo.js';

export const HIGH = (ft) => 0.02 + ft / 40000, FEET = (y) => Math.max(0, (y - 0.02) * 40000);
const usual = (km) => Math.round(km / 13.6 + 24); // minutes a flight of that length usually takes (the file holds the difference)
const soft = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const run = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
export async function softly(g, ms = 5) { let t = performance.now(); for (;;) { const r = g.next(); if (r.done) return r.value; if (performance.now() - t > ms) { await new Promise((f) => setTimeout(f, 0)); t = performance.now(); } } }
export const build = (...a) => run(building(...a)), openRec = (...a) => run(openingRec(...a));
export function* warming(sky, m) { const { FS, FN, BI, F, way, S } = sky; for (let k = 0, q = 0; k < F; k++) { if (FS[k] > m + 45) break; if (BI[k] < 0 || way[k] || FS[k] + FN[k] < m - 5) continue; way[k] = route(S, BI[k]); if ((++q & 31) === 0) yield; } }

export function readDay(J) {
  const n = J.dep.length, airports = J.airports.map(([code, name, city, region, big, cc, lat, lon]) => { const [x, y] = placeLL(lat, lon); return [code, name, city, region, x, y, big, cc, lat, lon]; });
  const S = { n, na: airports.length, airports, types: J.types, curve: J.curve, cs: J.cs.split(' '), ty: Uint16Array.from(J.ty), o: Int16Array.from(J.o), d: Int16Array.from(J.d), dep: new Int32Array(n), dur: new Int32Array(n), alt: new Int32Array(n), end: new Int32Array(n), ends: J.ends, idle: new Uint8Array(n), routes: new Map() };
  let e = 0; for (let i = 0; i < n; i++) { S.end[i] = e; e += (S.o[i] < 0 ? 2 : 0) + (S.d[i] < 0 ? 2 : 0); S.dep[i] = J.dep[i] * 60; S.alt[i] = J.alt[i] * 2000; const a = from(S, i), b = to(S, i), km = gcKm(a[0], a[1], b[0], b[1]); S.dur[i] = (J.dur[i] + usual(km)) * 60; if (km < 60 || km / S.dur[i] < 0.036) S.idle[i] = 1; } // (round trips and circlers: from one end to the other they would hardly move, so they are left out)
  // a route's real way round, as [lat, lon] in quarter degrees
  S.via = new Map(Object.entries(J.via).map(([k, v]) => { const [o, d] = k.split(',').map(Number); return [o * 4096 + d, v]; }));
  return S;
}
// ... and for the way from the worker that read it to the page: flat arrays, and the callsigns as the one long text they came in
export function packDay(S, cs) { const k = [...S.via.keys()], at = new Int32Array(k.length + 1), v = []; k.forEach((q, i) => { v.push(...S.via.get(q)); at[i + 1] = v.length; }); return { ...S, cs, routes: null, ends: Int16Array.from(S.ends), via: { k: Int32Array.from(k), at, v: Int16Array.from(v) } }; }
export function unpackDay(m) { const { k, at, v } = m.via, ix = new Map(), text = m.cs; k.forEach((q, i) => ix.set(q, i)); let cs = null; return Object.defineProperty({ ...m, routes: new Map(), via: { get: (q) => { const i = ix.get(q); return i === undefined ? undefined : v.subarray(at[i], at[i + 1]); } } }, 'cs', { get: () => cs || (cs = text.split(' ')) }); }
// where flight i begins and ends: at its airport, or where receivers first and last heard it
export const from = (S, i) => { if (S.o[i] >= 0) { const A = S.airports[S.o[i]]; return [A[8], A[9]]; } const e = S.end[i]; return [S.ends[e] / 5, S.ends[e + 1] / 5]; };
export const to = (S, i) => { if (S.d[i] >= 0) { const A = S.airports[S.d[i]]; return [A[8], A[9]]; } const e = S.end[i] + (S.o[i] < 0 ? 2 : 0); return [S.ends[e] / 5, S.ends[e + 1] / 5]; };

// a way over the map through a few places: points at equal distances along it, x running on without a jump
export function way(P) {
  const legs = []; let km = 0; for (let i = 1; i < P.length; i++) { const c = circle(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]); legs.push(c); km += c.km; }
  const n = km < 500 ? 8 : km < 1600 ? 14 : km < 5000 ? 24 : 40, pt = new Float64Array(n * 2); let px = null, q = 0, done = 0;
  for (let i = 0; i < n; i++) { const at = i / (n - 1) * km; while (q < legs.length - 1 && at > done + legs[q].km) done += legs[q++].km; const c = legs[q], [la, lo] = c(c.km > 0 ? Math.min(1, (at - done) / c.km) : 0); let [x, y] = placeLL(la, lo); if (px != null) x = near(x, px); px = x; pt[i * 2] = x; pt[i * 2 + 1] = y; }
  if (legs.length > 1) for (let r = 0; r < 4; r++) for (let i = 1; i < n - 1; i++) for (const k of [0, 1]) pt[i * 2 + k] = pt[i * 2 + k] * 0.5 + (pt[i * 2 - 2 + k] + pt[i * 2 + 2 + k]) * 0.25; // (its corners, rounded)
  const R = Float32Array.from(pt); R.km = km; return R;
}
export function route(S, i) {
  const o = S.o[i], d = S.d[i], known = o >= 0 && d >= 0, key = known ? o * 4096 + d : -1 - i; let r = S.routes.get(key); if (r) return r;
  const P = [from(S, i)], v = known ? S.via.get(key) : null; if (v) for (let k = 0; k < v.length; k += 2) P.push([v[k] / 4, v[k + 1] / 4]); P.push(to(S, i)); r = way(P); S.routes.set(key, r); return r;
}

// how far along its way a flight is, 0 to 1, tt seconds after it left: slower in its first and last minutes when they are at an airport
const RAMP = 780, SLOW = 0.35, MEAN = (1 + SLOW) / 2;
export function along(tt, dur, g0, g1) {
  const r = Math.min(RAMP, dur * 0.28), a = g0 ? r : 0, b = g1 ? r : 0, L = dur - (a + b) * (1 - MEAN); if (tt <= 0) return 0; if (tt >= dur) return 1;
  if (tt < a) return (SLOW * tt + (1 - SLOW) * tt * tt / (2 * a)) / L; const u = dur - tt; if (u < b) return 1 - (SLOW * u + (1 - SLOW) * u * u / (2 * b)) / L; return (a * MEAN + tt - a) / L;
}
// and how high, in feet: up at about 2,000 feet a minute, down at 1,800; a flight first heard high up is there already
export function height(tt, dur, top, a0, a1) {
  const up = top - a0, dn = top - a1, k = Math.min(1, dur * 0.92 / (up / 36 + dn / 30 || 1)), tc = up / 36 * k, td = dn / 30 * k, peak = k < 1 ? Math.max(a0, a1) + (top - Math.max(a0, a1)) * k : top;
  if (tt < tc) return a0 + (peak - a0) * soft(tt / tc); if (tt > dur - td) return a1 + (peak - a1) * soft((dur - tt) / td); return peak;
}

// ---------- a stretch of time ----------
// o.rule(i, t, dur, day) -> false (it does not fly), { t } (it leaves at t), { cut } (it must land that many seconds after leaving)
// o.rec: a recording for exactly this stretch, from openRec(); the modeled flights it has, and those leaving the US, step aside for it
export function* building(S, t0, ns, o = {}) {
  const TM = (ns - 1) * 60, day0 = Math.floor(t0 / 86400) * 86400, AP = o.rec ? o.rec.airports : S.airports, R = o.rec, us = (k) => k >= 0 && AP[k][7] === 'US', cuts = new Map();
  const bi = [], bt = [], bd = [], bs = [], be = [];
  for (let i = 0; i < S.n; i++) { if ((i & 1023) === 0) yield; if (S.idle[i] || (R && (R.has.has(S.cs[i]) || us(S.o[i])))) continue; const dur0 = S.dur[i];
    for (let k = -1; k <= 1; k++) { let t = day0 + k * 86400 + S.dep[i] - t0, dur = dur0, cut = 0; if (o.rule) { const r = o.rule(i, t, dur, k); if (r === false) continue; if (r) { if (r.t != null) t = r.t; if (r.cut) { cut = r.cut; dur = cut; } } }
      if (t >= TM || t + dur <= 0) continue; const a = Math.max(0, Math.ceil(t / 60)), b = Math.min(ns - 1, Math.floor((t + dur) / 60)); if (b <= a) continue; if (cut) cuts.set(bi.length, dur0); bi.push(i); bt.push(t); bd.push(dur); bs.push(a); be.push(b); } }
  const M = bi.length, RN0 = R ? R.n : 0, F = M + RN0, order = new Float64Array(F); for (let m = 0; m < M; m++) order[m] = bs[m] * 2097152 + m; for (let r = 0; r < RN0; r++) order[M + r] = R.s[r] * 2097152 + M + r; yield; order.sort(); yield;
  const i32 = () => new Int32Array(F), sky = { S, t0, ns, step: 60, F, airports: AP, rec: R || null, TMAX: TM, FS: i32(), FN: i32(), FOR: i32(), FDE: i32(), FST: new Int8Array(F), FLAND: i32(), FTOFF: i32(), FFL: new Uint8Array(F), BI: i32(), T0: i32(), DU: i32(), cut: new Map(), way: new Array(F) }, { FS, FN, FOR, FDE, FST, FLAND, FTOFF, FFL, BI, T0, DU } = sky;
  const cnt = new Int32Array(ns + 1), home = new Int32Array(ns + 1);
  for (let k = 0; k < F; k++) { const q = order[k] % 2097152; if ((k & 2047) === 0) yield;
    if (q < M) { const i = bi[q]; BI[k] = i; FS[k] = bs[q]; FN[k] = be[q] - bs[q] + 1; T0[k] = bt[q]; DU[k] = bd[q]; FOR[k] = S.o[i]; FDE[k] = S.d[i]; const end = bt[q] + bd[q]; FTOFF[k] = S.o[i] >= 0 ? Math.round(bt[q]) : -1; const lands = (S.d[i] >= 0 || cuts.has(q)) && end <= TM; FST[k] = lands ? 1 : end > TM ? 0 : 2; FLAND[k] = lands ? Math.round(end) : -1; FFL[k] = (S.o[i] < 0 && bt[q] > -60 ? 1 : 0) | (S.d[i] < 0 && end < TM + 60 && !cuts.has(q) ? 2 : 0); if (cuts.has(q)) sky.cut.set(k, { full: cuts.get(q) }); }
    else { const r = q - M; BI[k] = -1 - r; FS[k] = R.s[r]; FN[k] = R.k[r]; FOR[k] = R.o[r]; FDE[k] = R.d[r]; FST[k] = R.st[r]; FLAND[k] = R.land[r]; FTOFF[k] = R.off[r]; FFL[k] = R.fade[r]; }
    const near1 = BI[k] < 0 || us(FOR[k]) || us(FDE[k]); cnt[FS[k]]++; cnt[FS[k] + FN[k] - 1]--; if (near1) { home[FS[k]]++; home[FS[k] + FN[k] - 1]--; } }
  for (let s = 1; s <= ns; s++) { cnt[s] += cnt[s - 1]; home[s] += home[s - 1]; } sky.cnt = cnt; sky.home = home; // in the air each minute: everywhere, and of those the ones that begin or end in the US (or were recorded)
  // ordered down: it leaves its route over its last minutes and lands at the airport nearest to where it was
  let nc = 0; for (const [k, c] of sky.cut) { if ((++nc & 15) === 0) yield; const i = BI[k], w = route(S, i), f = along(DU[k], c.full, S.o[i] >= 0, S.d[i] >= 0) * (w.length / 2 - 1), q = Math.min(w.length / 2 - 2, f | 0), g = f - q, x = w[q * 2] + (w[q * 2 + 2] - w[q * 2]) * g, y = w[q * 2 + 1] + (w[q * 2 + 3] - w[q * 2 + 1]) * g; let bd2 = 1e9, best = -1; for (let a = 0; a < AP.length; a++) { const ax = near(AP[a][4], x), d = (ax - x) ** 2 + (AP[a][5] - y) ** 2; if (d < bd2) { bd2 = d; best = a; } }
    c.x = near(AP[best][4], x); c.y = AP[best][5]; const hi = height(DU[k], c.full, S.alt[i], 0, 0); c.td = Math.min(DU[k] * 0.7, Math.max(300, hi / 30)); FDE[k] = best; }
  sky.at = (k, r, out) => place(sky, k, r, out); sky.cs = (k) => (BI[k] >= 0 ? S.cs[BI[k]] : R.flights[-1 - BI[k]][0]); sky.reg = (k) => (BI[k] >= 0 ? '' : R.flights[-1 - BI[k]][1]); sky.type = (k) => (BI[k] >= 0 ? S.types[S.ty[BI[k]]] : R.flights[-1 - BI[k]][2]); sky.modeled = (k) => BI[k] >= 0;
  return sky;
}

function onWay(w, f, out) { const n = w.length / 2 - 1, q = f * n, i = q >= n ? n - 1 : q | 0, g = q - i, j = i * 2; out.x = w[j] + (w[j + 2] - w[j]) * g; out.z = -(w[j + 1] + (w[j + 3] - w[j + 1]) * g); return out; }
// where flight k is, r minutes after its first one here
export function place(sky, k, r, out) {
  const b = sky.BI[k];
  if (b >= 0) { const S = sky.S, w = sky.way[k] || (sky.way[k] = route(S, b)), tt = (sky.FS[k] + r) * 60 - sky.T0[k], g0 = S.o[b] >= 0, g1 = S.d[b] >= 0, c = sky.cut.size ? sky.cut.get(k) : null, dur = c ? c.full : sky.DU[k], top = S.alt[b], a0 = g0 ? 0 : top, a1 = g1 ? 0 : top;
    onWay(w, along(tt, dur, g0, g1), out); let ft = height(tt < 0 ? 0 : tt, dur, top, a0, a1); if (c && tt > sky.DU[k] - c.td) { const u = soft((tt - sky.DU[k] + c.td) / c.td); out.x += (c.x - out.x) * u; out.z += (-c.y - out.z) * u; ft *= 1 - u; } out.y = HIGH(ft); return out; }
  const R = sky.rec, q = -1 - b, s = R.h[q], n = R.m[q]; // its way in from beyond the recording's reach, the recorded minutes, and its way on
  if (r < s) { const h = R.head.get(q); return leg(h, (r - s) * 60 + h.dur, out); } if (r > s + n - 1 && R.tail.has(q)) return leg(R.tail.get(q), (r - s - n + 1) * 60, out);
  const v = clamp(r - s, 0, n - 1), i = Math.min(n - 2, v | 0), f = v - i, o = R.at[q] + i, { PX, PY, PZ } = R; out.x = PX[o] + (PX[o + 1] - PX[o]) * f; out.y = PY[o] + (PY[o + 1] - PY[o]) * f; out.z = PZ[o] + (PZ[o + 1] - PZ[o]) * f; return out;
}
const leg = (h, tt, out) => { tt = clamp(tt, 0, h.dur); onWay(h.w, along(tt, h.dur, h.g0, h.g1), out); out.x += h.dx; out.y = HIGH(height(tt, h.dur, h.top, h.a0, h.a1)); return out; };

// ---------- a recording ----------
// J, X, Y, A: the stored day (positions on the first map, a sample a minute). It covers North America and the ocean around it; a flight
// that runs off its edge is carried on along its real route, to where the typical day says it was going (and from where it came).
export function* openingRec(J, X, Y, A, S, lift = (y) => y) {
  const n = X.length, to2 = fromOld(J.box), b = J.box, PX = new Float32Array(n), PY = new Float32Array(n), PZ = new Float32Array(n), N = J.flights.length;
  for (let i = 0; i < n; i++) { if ((i & 8191) === 0) yield; const p = to2(b.x0 + X[i] / 65535 * (b.x1 - b.x0), b.y0 + Y[i] / 65535 * (b.y1 - b.y0)); PX[i] = p[0]; PZ[i] = -p[1]; PY[i] = lift(HIGH(A[i] * 200)); }
  // one list of airports for every sky: the recording's own ones are looked up in it, or added at its end
  const airports = S.airports, key = new Map(airports.map((a, i) => [a[0] + a[7], i])), map = J.airports.map((a) => { const k = a[0] + a[7]; if (!key.has(k)) { const [x, y] = placeLL(a[8], a[9]); key.set(k, airports.length); airports.push([a[0], a[1], a[2], a[3], x, y, a[6], a[7], a[8], a[9]]); } return key.get(k); });
  const i32 = () => new Int32Array(N), R = { n: N, flights: J.flights, airports, PX, PY, PZ, at: i32(), m: i32(), h: i32(), s: i32(), k: i32(), o: i32(), d: i32(), st: new Int8Array(N), land: i32(), off: i32(), fade: new Uint8Array(N), head: new Map(), tail: new Map(), has: new Set(J.flights.map((f) => f[0])) };
  const by = new Map(); for (let i = 0; i < S.n; i++) if (R.has.has(S.cs[i])) (by.get(S.cs[i]) || by.set(S.cs[i], []).get(S.cs[i])).push(i); const p = { x: 0, y: 0, z: 0 }, day0 = Math.floor(J.t0 / 86400) * 86400; let off = 0;
  // the typical day's flight of the same number that was near this point at this time
  const same = (cs, t, x, y) => { let best = null, bd = 1400; for (const i of by.get(cs) || []) for (let k = -1; k <= 1; k++) { const tt = t - (day0 - J.t0 + k * 86400 + S.dep[i]); if (tt < -1800 || tt > S.dur[i] + 1800) continue; onWay(route(S, i), along(tt, S.dur[i], true, true), p); const d = kmXY(near(p.x, x), -p.z, x, y); if (d < bd) { bd = d; best = { i, tt: clamp(tt, 0, S.dur[i]) }; } } return best; };
  const far = (w, km, left) => (km / Math.max(60, left) * 3600 > 480 && km / Math.max(60, left) * 3600 < 1080 ? left : km / 850 * 3600 + 420);
  for (let q = 0; q < N; q++) { if ((q & 255) === 0) yield; const f = J.flights[q], [cs, , , o, d, st, s, m, toff, land, fade = 0] = f; R.at[q] = off; R.m[q] = m; R.s[q] = s; R.k[q] = m; R.o[q] = o >= 0 ? map[o] : -1; R.d[q] = d >= 0 ? map[d] : -1; R.st[q] = st; R.land[q] = land == null ? -1 : land; R.off[q] = toff == null ? -1 : toff; R.fade[q] = fade; const a = off, z = off + m - 1; off += m;
    if (fade & 1 && m > 1) { const g = same(cs, s * 60, PX[a], -PZ[a]), P = g && from(S, g.i); if (g) { const [la, lo] = unplaceXY(PX[a], -PZ[a]), km = gcKm(P[0], P[1], la, lo), seen = S.o[g.i] >= 0; if (km > 120 && km < 12000) { const w = way([P, [la, lo]]), dur = far(w, km, g.tt), ft = FEET(PY[a]), mins = Math.min(s, Math.floor(dur / 60)); R.head.set(q, { w, dur, g0: seen, g1: false, top: ft, a0: seen ? 0 : ft, a1: ft, dx: near(w[w.length - 2], PX[a]) - w[w.length - 2] }); R.h[q] = mins; R.s[q] = s - mins; R.k[q] += mins; if (seen && R.o[q] < 0) R.o[q] = S.o[g.i]; if (mins * 60 >= dur - 60 && seen) R.off[q] = Math.round(s * 60 - dur); R.fade[q] &= seen || s - mins === 0 ? 2 : 3; } } }
    if (fade & 2 && m > 1) { const g = same(cs, (s + m - 1) * 60, PX[z], -PZ[z]), P = g && to(S, g.i); if (g) { const [la, lo] = unplaceXY(PX[z], -PZ[z]), km = gcKm(la, lo, P[0], P[1]), seen = S.d[g.i] >= 0, left = J.ns - 1 - (s + m - 1); if (km > 120 && km < 12000 && left > 0) { const w = way([[la, lo], P]), dur = far(w, km, S.dur[g.i] - g.tt), ft = FEET(PY[z]), mins = Math.min(left, Math.floor(dur / 60)); R.tail.set(q, { w, dur, g0: false, g1: seen, top: ft, a0: ft, a1: seen ? 0 : ft, dx: near(w[0], PX[z]) - w[0] }); R.k[q] += mins; const down = seen && mins < left; if (seen && R.d[q] < 0) R.d[q] = S.d[g.i]; if (down) { R.st[q] = 1; R.land[q] = Math.round((s + m - 1) * 60 + dur); } else if (mins === left) R.st[q] = 0; R.fade[q] &= seen || mins === left ? 1 : 3; } } } }
  return R;
}
