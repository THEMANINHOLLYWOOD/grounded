// Grounded: the day as it moves. A plane crosses about a dot of the screen a minute in real time, so from afar the live sky looks like a still.
// Here the typical day (days.js) is drawn as lines that know the time. The page opens with them (opening.js), the first flight round the
// page lifts them off the map as arcs (journey.js), and left alone the map plays them round and round, a little over a minute a day, until
// someone takes hold of something. Every flight comes once a day, at the same hour each day, so the day has no beginning and no end.
import { W, HALF, K, RAD, circle, lonNear, near } from './geo.js';
import { run, route, from as starts, to as ends } from './days.js';
import { sunAt } from './sky.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, glide = (t) => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); };
const D = 86400, mod = (v) => ((v % D) + D) % D;
export const LAP = 72, WAIT = 2.5, HOME = 1.1; // seconds: a day, the moment of peace before it starts, the mark's way back along the timeline
export const STAND = 4; // how high the arcs stand over the map while it goes round, in the map's units
export const pace = (Z) => Math.min(1, 2 ** ((2.6 - Z) * 0.85)); // closer by, time slows down, so that the planes go over the screen about as fast

// ---- the flights, once each (or every `skip`th): short ones, longer ones, long ones, each in the order they leave
const KINDS = [9000, 21600, 1e9];
export function lap(S, skip = 1) {
  const e = [], g = (i) => KINDS.findIndex((v) => S.dur[i] <= v); for (let i = 0; i < S.n; i++) if (!S.idle[i] && !(skip > 1 && i % skip)) e.push(i);
  const t = new Map(e.map((i) => [i, g(i) * 1e6 + mod(S.dep[i])])); e.sort((a, b) => t.get(a) - t.get(b));
  const F = { n: e.length, e: Int32Array.from(e), t: Float32Array.from(e, (i) => mod(S.dep[i])), d: Int32Array.from(e, (i) => S.dur[i]) }, G = []; let a = 0;
  for (let k = 0; k < KINDS.length; k++) { let b = a, d = 0; while (b < F.n && g(e[b]) === k) d = Math.max(d, F.d[b++]); if (b > a) G.push({ a, b, d }); a = b; } return { F, G };
}
// ---- their ways over the map, as lines. Every line knows where its middle is, so that it can be drawn on the copy of the world that is in
// view; long ones go the way flights really take, around closed airspace. A way's m points lie closer together toward its ends, where an arc
// bends most: spot(j, m) is the share of the way at point j, upto(f, m) the other way round. tall: how high the arc of a flight stands when
// they are lifted off the map, next to the highest. They come in parts, so that the graphics card can be handed one a frame
export const spot = (j, m) => (1 - Math.cos(Math.PI * j / (m - 1))) / 2, upto = (f, m) => Math.acos(clamp(1 - 2 * f, -1, 1)) / Math.PI * (m - 1), tall = (km) => Math.min(1, km / 9000) ** 0.6;
export const arch = (f, bow = 2) => 1 - Math.abs(2 * f - 1) ** bow; // 0 at both ends, 1 in the middle; the higher `bow`, the flatter on top
const many = (km) => (km < 350 ? 3 : km < 900 ? 5 : km < 2200 ? 8 : 22), climb = (alt, f, dur) => { const c = Math.min(0.42, 1300 / Math.max(1, dur)), k = Math.min(1, f / c, (1 - f) / c); return 0.02 + alt / 40000 * k * k * (3 - 2 * k); };
// how far a line of straight pieces strays from a round one, in the map's units. And the point at share f of a way r that has bends: round through all of them
const stray = (w) => { let s = 0; for (let j = 2; j < w.length - 2; j += 2) { const a = w[j] - w[j - 2], b = w[j + 1] - w[j - 1], c = w[j + 2] - w[j], d = w[j + 3] - w[j + 1]; s = Math.max(s, Math.min(Math.hypot(a, b), Math.hypot(c, d)) * Math.abs(Math.atan2(a * d - b * c, a * c + b * d)) / 8); } return s; };
const through = (r, f, w, j) => { const n = r.length / 2 - 1, q = f * n, k = Math.min(n - 1, q | 0), u = q - k, a = Math.max(0, k - 1), d = Math.min(n, k + 2); for (let i = 0; i < 2; i++) { const A = r[a * 2 + i], B = r[k * 2 + i], C = r[k * 2 + 2 + i], E = r[d * 2 + i]; w[j * 2 + i] = B + u / 2 * (C - A + u * (2 * A - 5 * B + 4 * C - E + u * (3 * (B - C) + E - A))); } };
// how far up the map a latitude is. The map ends at 85 degrees: a flight that passes closer to the pole than that is rounded off below its edge instead of being cut off flat at it
const high = (la) => { const y = K * Math.asinh(Math.tan(la * RAD)), r = 14, a = Math.abs(y) - (HALF - r); return a > 0 ? Math.sign(y) * (HALF - r + r * Math.tanh(a / r)) : y; };
export function* weave(S, F, max = 60000, cuts = null) {
  const ways = new Map(), first = new Int32Array(F.n + 1), W_ = new Array(F.n); let pts = 0;
  for (let i = 0; i < F.n; i++) { const e = F.e[i], known = S.o[e] >= 0 && S.d[e] >= 0, key = known ? S.o[e] * 4096 + S.d[e] : -1 - e; let w = ways.get(key);
    if (!w) { const a = starts(S, e), b = ends(S, e), c = circle(a[0], a[1], b[0], b[1]), r = known && S.via.get(key) ? route(S, e) : null; let m = many(c.km);
      for (;;) { w = new Float32Array(m * 2);
        if (r) for (let j = 0; j < m; j++) through(r, spot(j, m), w, j);
        else for (let j = 0; j < m; j++) { const [la, lo] = c(spot(j, m)), x = lonNear(lo) / 180 * HALF; w[j * 2] = j ? near(x, w[j * 2 - 2]) : x; w[j * 2 + 1] = high(la); }
        if (m >= 240 || stray(w) < 0.05) break; m = Math.min(240, Math.ceil(m * 1.6)); } // (around closed airspace, and near the poles, where the map stretches a way so much, it takes more points to stay round)
      w.tall = tall(c.km); ways.set(key, w); }
    W_[i] = w; first[i] = pts; pts += w.length / 2; if ((i & 255) === 0) yield; }
  first[F.n] = pts; const pos = new Float32Array(pts * 3), arc = new Float32Array(pts * 2), mid = new Float32Array(pts), index = new Uint16Array((pts - F.n) * 2), parts = []; let q = 0, base = 0, q0 = 0;
  for (let i = 0; i < F.n; i++) { const w = W_[i], m = w.length / 2, o = first[i], alt = S.alt[F.e[i]], c = w[(m >> 1) * 2]; if (o > base && (o + m - base > max || (cuts && cuts.has(i)))) { parts.push(base, o, q0, q); base = o; q0 = q; }
    for (let j = 0; j < m; j++) { const f = spot(j, m), p = o + j; pos[p * 3] = w[j * 2]; pos[p * 3 + 1] = climb(alt, f, F.d[i]); pos[p * 3 + 2] = -w[j * 2 + 1]; arc[p * 2] = f; arc[p * 2 + 1] = w.tall; mid[p] = c; if (j) { index[q++] = p - 1 - base; index[q++] = p - base; } } if ((i & 1023) === 0) yield; }
  if (pts > base) parts.push(base, pts, q0, q); return { pos, arc, mid, index, first, parts: Int32Array.from(parts) };
}
// Each point knows when its flight left (dep) and how long after that it passes here (off); each part from when to when there may be something
// of it to see (span). All of it plain numbers: opener.js does this in the background
export function spin(S, o = {}) {
  const { F, G } = lap(S, o.skip || 1), L = run(weave(S, F, 16000, new Set(G.map((g) => g.a)))), off = new Float32Array(L.mid.length), dep = new Float32Array(L.mid.length), span = new Float32Array(L.parts.length / 2); let i = 0;
  for (let k = 0; k < L.parts.length / 4; k++) { const end = L.parts[k * 4 + 1]; let a = 1e9, b = 0, d = 0; for (; i < F.n && L.first[i] < end; i++) { const p0 = L.first[i], m = L.first[i + 1] - p0; for (let j = 0; j < m; j++) { off[p0 + j] = L.arc[(p0 + j) * 2] * F.d[i]; dep[p0 + j] = F.t[i]; } a = Math.min(a, F.t[i]); b = Math.max(b, F.t[i]); d = Math.max(d, F.d[i]); } span[k * 2] = a; span[k * 2 + 1] = b + d; }
  return { F, G, L: { pos: L.pos, arc: L.arc, mid: L.mid, index: L.index, first: L.first, parts: L.parts, off, dep, span } };
}
export const shows = (J, k, T, tail) => { const a = J.L.span[k * 2], b = J.L.span[k * 2 + 1] + tail; T = mod(T); return (T >= a && T < b) || T + D < b; };
// the first of a stretch of flights that leaves after v
const after = (F, a, b, v) => { while (a < b) { const m = (a + b) >> 1; if (F.t[m] <= v) a = m + 1; else b = m; } return a; };
// how many leave in the `long` seconds up to T
export function left({ F, G }, T, long) { if (long <= 0) return 0; if (long >= D) return F.n; T = mod(T); const s = mod(T - long); let n = 0; for (const g of G) { const a = after(F, g.a, g.b, s), b = after(F, g.a, g.b, T); n += s <= T ? b - a : g.b - a + b - g.a; } return n; }

// the planes in the air at T: put(n, i, x, y, z, dx, dz, grow, rise), on the copy of the world nearest mx. They turn as they go: at a corner of
// its line a plane already heads halfway to the next stretch. lift: how high the arcs stand, bow: their shape, even: how much alike in height
// they are (0 to 1); rise: how steeply it climbs
export function inAir(J, T, mx, put, cap, { lift = 0, bow = 2, even = 0 } = {}) {
  const { F, G, L } = J, P = L.pos, A = L.arc, H = W / 2, find = (a, b, v) => after(F, a, b, v); let n = 0; T = mod(T);
  for (const g of G) for (let s = T; s < T + D + 1; s += D) { if (s - g.d > D) continue; const end = find(g.a, g.b, s);
    for (let i = find(g.a, end, s - g.d); i < end && n < cap; i++) { const go = s - F.t[i], left = F.d[i] - go; if (go <= 0 || left <= 0 || (s > T && go >= D)) continue;
      const o = L.first[i], m = L.first[i + 1] - o, f = go / F.d[i], j = Math.min(m - 2, upto(f, m) | 0), e = (o + j) * 2, u = clamp((f - A[e]) / (A[e + 2] - A[e])), r = (o + j) * 3, x0 = P[r], z0 = P[r + 2]; let ax = P[r + 3] - x0, az = P[r + 5] - z0, l = Math.hypot(ax, az) || 1; const x = x0 + ax * u, z = z0 + az * u; ax /= l; az /= l; let bx = ax, bz = az, cx = ax, cz = az;
      if (j) { const vx = x0 - P[r - 3], vz = z0 - P[r - 1], v = Math.hypot(vx, vz) || 1; bx += vx / v; bz += vz / v; l = Math.hypot(bx, bz) || 1; bx /= l; bz /= l; } if (j < m - 2) { const vx = P[r + 6] - P[r + 3], vz = P[r + 8] - P[r + 5], v = Math.hypot(vx, vz) || 1; cx += vx / v; cz += vz / v; l = Math.hypot(cx, cz) || 1; cx /= l; cz /= l; }
      let dx = bx + (cx - bx) * u, dz = bz + (cz - bz) * u; l = Math.hypot(dx, dz); if (l > 1e-6) { dx /= l; dz /= l; } else { dx = 1; dz = 0; }
      let y = P[r + 1] + (P[r + 4] - P[r + 1]) * u, rise = 0; if (lift) { const h = lift * (A[e + 1] + (1 - A[e + 1]) * even), y0 = h * arch(A[e], bow), y1 = h * arch(A[e + 2], bow); y += y0 + (y1 - y0) * u; rise = (y1 - y0) / (Math.hypot(P[r + 3] - x0, P[r + 5] - z0) || 1); }
      put(n++, i, mx + ((x - mx + H) % W + W) % W - H, y, z, dx, dz, smooth(0, 600, go) * smooth(0, 600, left), rise); } }
  return n;
}

// ---- when it plays, and what time it is there. T is the sky's own clock and only ever runs on; `shown` is the moment under the timeline's
// mark, always within the last twenty-four hours: it walks up to now, glides back a day, and walks again
export function clock() {
  const C = { k: 0, on: false, off: false, T: 0, lap: 0, shown: 0, home: 1, idle: 0, soon: () => { C.idle = 1e9; }, take: (T, now) => { Object.assign(C, { k: 1, on: true, T, lap: mod(T - now), home: 0, idle: 1e9 }); } };
  C.step = (dt, { rest, ready, now, Z = 2, hold = false }) => {
    C.idle = rest && !C.off ? C.idle + dt : 0; const was = C.on; C.on = rest && ready && !C.off && (C.on || C.idle >= WAIT); if (C.on && !was && !C.k) { C.T = now; C.lap = 0; C.home = 0; }
    C.k = clamp(C.k + (C.on ? dt / 1.4 : -dt / 0.45)); if (!C.k) return C; if (!hold) { C.T += dt * D / LAP * pace(Z) * (0.02 + 0.98 * smooth(0, 1, C.k)); C.home = Math.min(1, C.home + dt / HOME); }
    let l = mod(C.T - now); if (l > D - 60 && C.lap < 60) l = 0; if (l < C.lap - D / 2) C.home = 0; C.lap = l; C.shown = Math.min(now, now - D + l + D * (1 - glide(C.home))); return C; };
  return C;
}

export default function make({ THREE, scene, controls, coarse, ask, warm }) {
  const C = clock(), num = (value) => ({ value }), TAIL = 8600, SOFT = 2600; // (seconds of the day: how far back a line is drawn at all, and how fast it pales)
  const U = { uX: num(0), uT: num(0), uA: num(0), uTail: num(SOFT), uBase: num(0), uSince: num(1e9), uLift: num(0), uBow: num(2), uEven: num(0), uLong: num(0), uN: num(0), uSun: num(new THREE.Vector3(0, 0, 1)), uBox: num(new THREE.Vector4(0, 0, 1e9, 1)), uOut: num(0) };
  // led: whoever leads the day just now says what is seen of it, every frame: T (the time, seconds), since (how much of the day before it),
  // a (how strong), base and tail (how much of an old line stays, how fast a new one pales), night, sun (the moment, for where it is night).
  // lift, bow, even: how the ways stand up from the map (inAir); long: how much longer the far ones stay visible than the short ones (0 to 1). They
  // come to rest by themselves unless somebody leads the day or holds them (own)
  const O = { C, k: 0, skip: coarse ? 3 : 2, on: false, ready: false, led: null, own: false, lift: STAND, bow: 2, even: 0, long: STAND / 13, box: U.uBox.value, out: U.uOut, get lines() { return lines; } }; let J = null, lines = null, made = 0, asked = 0, tries = 0, dusk = 0;
  const ink = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: `attribute float dep, off, mid; attribute vec2 arc; uniform float uX, uT, uLift, uBow, uEven, uTail, uLong; varying float vAge, vHot; varying vec2 vP;
      void main() { vAge = mod(uT - dep, 86400.0) - off; vHot = exp(-vAge / (uTail * mix(1.0, 0.35 + 3.4 * arc.y * arc.y, uLong))); vec3 p = position; p.x += uX + mod(mid - uX + 64.0, 128.0) - 64.0 - mid; vP = p.xz; p.y += uLift * mix(arc.y, 1.0, uEven) * (1.0 - pow(abs(2.0 * arc.x - 1.0), uBow)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    // (uBox: only within a circle of the map, x, z, how wide, and how much is gone beyond it; uOut: straight to the screen. Both for the first flight round the page, journey.js)
    fragmentShader: `uniform float uA, uBase, uSince, uOut; uniform vec4 uBox; varying float vAge, vHot; varying vec2 vP;
      void main() { if (vAge < 0.0 || vAge > uSince) discard; float hot = min(vHot, 1.0), a = uA * (uBase + 0.52 * hot * hot) * (1.0 - uBox.w * smoothstep(uBox.z * 0.96, uBox.z, length(vP - uBox.xy))); if (a < 0.0015) discard; vec3 c = mix(vec3(0.86, 0.47, 0.36), vec3(1.0, 0.42, 0.29), hot); gl_FragColor = vec4(mix(c, pow(c, vec3(0.4545)), uOut), a); }` });
  // where the sun is going down or coming up: a thin line of pearly light that crosses the map with the hours. The night itself is not darkened: a shade over a white map looks like dirt
  const shade = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: 'varying vec2 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = vec2(w.x, -w.z) * 0.0490873852; gl_Position = projectionMatrix * viewMatrix * w; }', // (2 pi over the map's width of 128)
    fragmentShader: 'uniform float uN; uniform vec3 uSun; varying vec2 vP; void main() { float c = 1.0 / cosh(vP.y), s = tanh(vP.y); float up = dot(vec3(c * cos(vP.x), c * sin(vP.x), s), uSun); float d = (up + 0.02) / 0.055, g = exp(-d * d); gl_FragColor = vec4(mix(vec3(0.86, 0.88, 0.93), vec3(1.0, 0.74, 0.62), smoothstep(-0.9, 0.7, d)), uN * 0.17 * g * (1.0 - smoothstep(1.7, 2.7, abs(vP.y)))); }' });
  const night = new THREE.Mesh(new THREE.PlaneGeometry(384, 128).rotateX(-Math.PI / 2), shade); night.position.y = 0.012; night.renderOrder = 2; night.frustumCulled = false; night.visible = false; scene.add(night);
  const FIELDS = [['pos', 'position', 3], ['dep', 'dep', 1], ['off', 'off', 1], ['mid', 'mid', 1], ['arc', 'arc', 2]], thread = (m) => { const g = new THREE.BufferGeometry(); for (const [, k, n] of FIELDS) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(2 * n), n)); return new THREE.LineSegments(g, m); }; O.like = () => thread(ink.clone()); // (one line that stands in for them all, to have their shader made: here for the map, by journey.js for its own picture)
  if (warm) warm(new THREE.Group().add(thread(ink), new THREE.Mesh(night.geometry, shade)));
  O.load = (now = false) => { if (J || asked || tries > 2 || (C.off && !now)) return; asked = 1; tries++; ask({ skip: O.skip }).then((r) => { J = r; lines = new THREE.Group(); lines.visible = false; scene.add(lines); }).catch(() => { setTimeout(() => { asked = 0; }, 15000); }); };
  function part() { const L = J.L, [a, b, i, j] = L.parts.subarray(made * 4, made * 4 + 4), g = new THREE.BufferGeometry(); made++; for (const [f, k, n] of FIELDS) g.setAttribute(k, new THREE.BufferAttribute(L[f].subarray(a * n, b * n), n)); g.setIndex(new THREE.BufferAttribute(L.index.subarray(i, j), 1)); g.boundingSphere = new THREE.Sphere(); /* (or it would go through every point to find one) */ const e = new THREE.LineSegments(g, ink); e.frustumCulled = false; e.renderOrder = 3; lines.add(e); }
  // every frame. rest: nobody holds, reads or follows anything; hold: a finger is on the timeline
  O.step = (dt, { rest, now, Z, hold }) => {
    const q = O.led; if (rest && C.idle > 0.6) O.load(); if (J && !O.ready) { if (rest || q) part(); if (made * 4 >= J.L.parts.length) O.ready = true; } // (one part of the lines a frame goes to the graphics card)
    let T, a, dark, sunny; if (q) { O.on = false; O.k = 0; T = q.T; a = O.ready ? q.a : 0; dark = q.night || 0; sunny = q.sun; U.uTail.value = q.tail; U.uBase.value = q.base; U.uSince.value = q.since; }
    else { C.step(dt, { rest, ready: O.ready, now, Z, hold }); O.on = C.on; O.k = smooth(0, 1, C.k); T = C.T; a = O.k * O.k; dark = O.own ? 0 : O.k; sunny = now - D + C.lap; const e = 1 - Math.exp(-dt * 2.4); U.uTail.value += (SOFT - U.uTail.value) * e; U.uBase.value *= 1 - e; if (U.uBase.value < 4e-4) { U.uBase.value = 0; U.uSince.value = 1e9; } else U.uSince.value += dt * D / LAP; } // (whoever led it lets go of it gently)
    if (!q && !O.own) { const e = 1 - Math.exp(-dt * 1.7); O.lift += (STAND - O.lift) * e; O.long += (STAND / 13 - O.long) * e; O.bow += (2 - O.bow) * e; O.even -= O.even * e; } dusk = dark > dusk ? Math.min(dark, dusk + dt / 1.6) : Math.max(dark, dusk - dt / 0.45); /* (night comes gently, whoever leads) */ if (lines) lines.visible = a > 0; night.visible = dusk > 0; if (!(a > 0) && !(dusk > 0)) return; T = mod(T); const s = sunAt(sunny), la = s.lat * Math.PI / 180, lo = s.lon * Math.PI / 180, far = U.uBase.value ? Math.min(D, U.uSince.value) : TAIL;
    U.uX.value = controls.target.x; U.uT.value = T; U.uA.value = a; U.uN.value = dusk; U.uLong.value = O.long; U.uLift.value = O.lift; U.uBow.value = O.bow; U.uEven.value = O.even; U.uSun.value.set(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)); night.position.x = controls.target.x; if (lines) for (let k = 0; k < lines.children.length; k++) lines.children[k].visible = shows(J, k, T, far); };
  // its planes, for the map's own drawing: put(n, x, y, z, dx, dz, grow, i, rise)
  const up = (T, put, cap, size) => inAir(J, T, controls.target.x, (n, i, x, y, z, dx, dz, g, rise) => put(n, x, y, z, dx, dz, g * size(i), i, rise), cap, O);
  O.fill = (put, cap) => (J && O.k > 0 ? up(C.T, put, cap, (i) => { const r = (i * 0.618034) % 1 * 0.42; return smooth(r, r + 0.58, O.k); }) : 0);
  O.sky = (T, size, put, cap) => (J && O.ready ? up(T, put, cap, () => size) : 0); O.left = (T, long) => (J ? left(J, T, long) * O.skip : 0);
  O.flight = (i) => (J ? J.F.e[i] : -1);
  // one flight's whole way as it lies on the map just now, at which share of it each point is (f), how long it takes (d, seconds) and how much of
  // it is done (u); and where the plane is
  O.way = (i) => { const { F, L } = J, a = L.first[i], b = L.first[i + 1], p = L.pos.slice(a * 3, b * 3), f = Array.from({ length: b - a }, (_, k) => L.arc[(a + k) * 2]), m = L.mid[a], x = controls.target.x, s = x + (((m - x + W / 2) % W) + W) % W - W / 2 - m; for (let k = 0; k < p.length; k += 3) { p[k] += s; p[k + 1] += O.lift * lerp(L.arc[a * 2 + 1], 1, O.even) * arch(f[k / 3], O.bow); } return { p, f, d: F.d[i], u: mod(C.T - F.t[i]) / F.d[i] }; };
  O.where = (i, v) => { const w = O.way(i); if (w.u >= 1) return null; const m = w.f.length, k = Math.min(m - 2, upto(w.u, m) | 0), u = clamp((w.u - w.f[k]) / (w.f[k + 1] - w.f[k])), j = k * 3, p = w.p; return v.set(p[j] + (p[j + 3] - p[j]) * u, p[j + 1] + (p[j + 4] - p[j + 1]) * u, p[j + 2] + (p[j + 5] - p[j + 2]) * u); }; return O;
}
