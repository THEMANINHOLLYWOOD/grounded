// Grounded: left alone, the map plays a day. A plane crosses about a dot of the screen a minute in real time, so from afar the live sky looks
// like a still; here the typical day (days.js) goes round and round instead, a little over a minute each time, until someone takes hold of
// something. Every flight comes once a day, at the same hour each day, so the day has no beginning and no end: past midnight they fly on.
import { W } from './geo.js';
import { run } from './days.js';
import { weave } from './opening.js';
import { sunAt } from './sky.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, glide = (t) => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); };
const D = 86400, mod = (v) => ((v % D) + D) % D;
export const LAP = 72, WAIT = 2.5, HOME = 1.1; // seconds: a day, the moment of peace before it starts, the mark's way back along the timeline
export const pace = (Z) => Math.min(1, 2 ** ((2.6 - Z) * 0.85)); // closer by, time slows down, so that the planes go over the screen about as fast

// ---- the flights, once each (or every `skip`th): short ones, longer ones, long ones, each in the order they leave
const KINDS = [9000, 21600, 1e9];
export function lap(S, skip = 1) {
  const e = [], g = (i) => KINDS.findIndex((v) => S.dur[i] <= v); for (let i = 0; i < S.n; i++) if (!S.idle[i] && !(skip > 1 && i % skip)) e.push(i);
  const t = new Map(e.map((i) => [i, g(i) * 1e6 + mod(S.dep[i])])); e.sort((a, b) => t.get(a) - t.get(b));
  const F = { n: e.length, e: Int32Array.from(e), t: Float32Array.from(e, (i) => mod(S.dep[i])), d: Int32Array.from(e, (i) => S.dur[i]) }, G = []; let a = 0;
  for (let k = 0; k < KINDS.length; k++) { let b = a, d = 0; while (b < F.n && g(e[b]) === k) d = Math.max(d, F.d[b++]); if (b > a) G.push({ a, b, d }); a = b; } return { F, G };
}
// ... and their lines, in small parts. Each point knows when its flight left (dep) and how long after that it passes here (off); each part
// from when to when there may be something of it to see (span). All of it plain numbers: opener.js does this in the background
export function spin(S, o = {}) {
  const { F, G } = lap(S, o.skip || 1), L = run(weave(S, F, 16000, new Set(G.map((g) => g.a)))), off = new Float32Array(L.at.length), dep = new Float32Array(L.at.length), span = new Float32Array(L.parts.length / 2); let i = 0;
  for (let k = 0; k < L.parts.length / 4; k++) { const end = L.parts[k * 4 + 1]; let a = 1e9, b = 0, d = 0; for (; i < F.n && L.first[i] < end; i++) { const p0 = L.first[i], m = L.first[i + 1] - p0; for (let j = 0; j < m; j++) { off[p0 + j] = j / (m - 1) * F.d[i]; dep[p0 + j] = F.t[i]; } a = Math.min(a, F.t[i]); b = Math.max(b, F.t[i]); d = Math.max(d, F.d[i]); } span[k * 2] = a; span[k * 2 + 1] = b + d; }
  return { F, G, L: { pos: L.pos, mid: L.mid, index: L.index, first: L.first, parts: L.parts, off, dep, span } };
}
export const shows = (J, k, T, tail) => { const a = J.L.span[k * 2], b = J.L.span[k * 2 + 1] + tail; T = mod(T); return (T >= a && T < b) || T + D < b; };

// the planes in the air at T: put(n, i, x, y, z, dx, dz, grow), on the copy of the world nearest mx. They turn as they go: at a corner of its
// line a plane already heads halfway to the next stretch
export function inAir(J, T, mx, put, cap) {
  const { F, G, L } = J, P = L.pos, H = W / 2, find = (a, b, v) => { while (a < b) { const m = (a + b) >> 1; if (F.t[m] <= v) a = m + 1; else b = m; } return a; }; let n = 0; T = mod(T);
  for (const g of G) for (let s = T; s < T + D + 1; s += D) { if (s - g.d > D) continue; const end = find(g.a, g.b, s);
    for (let i = find(g.a, end, s - g.d); i < end && n < cap; i++) { const go = s - F.t[i], left = F.d[i] - go; if (go <= 0 || left <= 0 || (s > T && go >= D)) continue;
      const o = L.first[i], m = L.first[i + 1] - o, q = go / F.d[i] * (m - 1), j = Math.min(m - 2, q | 0), u = q - j, r = (o + j) * 3, x0 = P[r], z0 = P[r + 2]; let ax = P[r + 3] - x0, az = P[r + 5] - z0, l = Math.hypot(ax, az) || 1; const x = x0 + ax * u, z = z0 + az * u; ax /= l; az /= l; let bx = ax, bz = az, cx = ax, cz = az;
      if (j) { const vx = x0 - P[r - 3], vz = z0 - P[r - 1], v = Math.hypot(vx, vz) || 1; bx += vx / v; bz += vz / v; l = Math.hypot(bx, bz) || 1; bx /= l; bz /= l; } if (j < m - 2) { const vx = P[r + 6] - P[r + 3], vz = P[r + 8] - P[r + 5], v = Math.hypot(vx, vz) || 1; cx += vx / v; cz += vz / v; l = Math.hypot(cx, cz) || 1; cx /= l; cz /= l; }
      let dx = bx + (cx - bx) * u, dz = bz + (cz - bz) * u; l = Math.hypot(dx, dz); if (l > 1e-6) { dx /= l; dz /= l; } else { dx = 1; dz = 0; }
      put(n++, i, mx + ((x - mx + H) % W + W) % W - H, P[r + 1] + (P[r + 4] - P[r + 1]) * u, z, dx, dz, smooth(0, 600, go) * smooth(0, 600, left)); } }
  return n;
}

// ---- when it plays, and what time it is there. T is the sky's own clock and only ever runs on; `shown` is the moment under the timeline's
// mark, always within the last twenty-four hours: it walks up to now, glides back a day, and walks again
export function clock() {
  const C = { k: 0, on: false, off: false, T: 0, lap: 0, shown: 0, home: 1, idle: 0, soon: () => { C.idle = 1e9; } };
  C.step = (dt, { rest, ready, now, Z = 2, hold = false }) => {
    C.idle = rest && !C.off ? C.idle + dt : 0; const was = C.on; C.on = rest && ready && !C.off && (C.on || C.idle >= WAIT); if (C.on && !was && !C.k) { C.T = now; C.lap = 0; C.home = 0; }
    C.k = clamp(C.k + (C.on ? dt / 1.4 : -dt / 0.45)); if (!C.k) return C; if (!hold) { C.T += dt * D / LAP * pace(Z) * (0.02 + 0.98 * smooth(0, 1, C.k)); C.home = Math.min(1, C.home + dt / HOME); }
    let l = mod(C.T - now); if (l > D - 60 && C.lap < 60) l = 0; if (l < C.lap - D / 2) C.home = 0; C.lap = l; C.shown = Math.min(now, now - D + l + D * (1 - glide(C.home))); return C; };
  return C;
}

export default function make({ THREE, scene, controls, coarse, ask, warm }) {
  const C = clock(), U = { uX: { value: 0 }, uT: { value: 0 }, uA: { value: 0 }, uTail: { value: 2600 }, uSun: { value: new THREE.Vector3(0, 0, 1) }, uBox: { value: new THREE.Vector3(0, 0, 1e9) }, uOut: { value: 0 } }, TAIL = 8600, O = { C, k: 0, skip: coarse ? 3 : 2, on: false, ready: false, box: U.uBox.value, out: U.uOut, get lines() { return lines; } }; let J = null, lines = null, made = 0, asked = 0, tries = 0;
  const ink = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: 'attribute float dep, off, mid; uniform float uX, uT; varying float vAge; varying vec2 vP; void main() { vAge = mod(uT - dep, 86400.0) - off; vec3 p = position; p.x += uX + mod(mid - uX + 64.0, 128.0) - 64.0 - mid; vP = p.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    // (uBox: only within a square of the map, and uOut: straight to the screen; both for the first flight round the page, journey.js)
    fragmentShader: `uniform float uA, uTail, uOut; uniform vec3 uBox; varying float vAge; varying vec2 vP; void main() { vec2 d = abs(vP - uBox.xy); if (vAge < 0.0 || max(d.x, d.y) > uBox.z) discard; float hot = exp(-vAge / uTail); vec3 c = vec3(1.0, 0.42, 0.29); gl_FragColor = vec4(mix(c, vec3(1.0, 0.68, 0.576), uOut), uA * 0.52 * hot * hot); }` });
  // night, as a breath of shade that crosses the map with the hours (and thins out before the map ends, near the poles)
  const shade = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: 'varying vec2 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = vec2(w.x, -w.z) * 0.0490873852; gl_Position = projectionMatrix * viewMatrix * w; }', // (2 pi over the map's width of 128)
    fragmentShader: 'uniform float uA; uniform vec3 uSun; varying vec2 vP; void main() { float c = 1.0 / cosh(vP.y), s = tanh(vP.y); float up = dot(vec3(c * cos(vP.x), c * sin(vP.x), s), uSun); gl_FragColor = vec4(0.10, 0.14, 0.24, uA * 0.085 * smoothstep(0.10, -0.24, up) * smoothstep(3.02, 2.3, abs(vP.y))); }' });
  const night = new THREE.Mesh(new THREE.PlaneGeometry(384, 128).rotateX(-Math.PI / 2), shade); night.position.y = 0.012; night.renderOrder = 2; night.frustumCulled = false; night.visible = false; scene.add(night);
  const thread = (m) => { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['dep', 1], ['off', 1], ['mid', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(2 * n), n)); return new THREE.LineSegments(g, m); }; O.like = () => thread(ink.clone()); // (one line that stands in for them all, to have their shader made: here for the map, by journey.js for its sheet)
  if (warm) warm(new THREE.Group().add(thread(ink), new THREE.Mesh(night.geometry, shade)));
  O.load = () => { if (J || asked || tries > 2 || C.off) return; asked = 1; tries++; ask({ skip: O.skip }).then((r) => { J = r; lines = new THREE.Group(); lines.visible = false; scene.add(lines); }).catch(() => { setTimeout(() => { asked = 0; }, 15000); }); };
  function part() { const L = J.L, [a, b, i, j] = L.parts.subarray(made * 4, made * 4 + 4), g = new THREE.BufferGeometry(), put = (k, v, n) => g.setAttribute(k, new THREE.BufferAttribute(v.subarray(a * n, b * n), n)); made++; put('position', L.pos, 3); put('dep', L.dep, 1); put('off', L.off, 1); put('mid', L.mid, 1); g.setIndex(new THREE.BufferAttribute(L.index.subarray(i, j), 1)); g.boundingSphere = new THREE.Sphere(); const e = new THREE.LineSegments(g, ink); e.frustumCulled = false; e.renderOrder = 3; lines.add(e); }
  // every frame. rest: nobody holds, reads or follows anything; hold: a finger is on the timeline
  O.step = (dt, { rest, now, Z, hold }) => {
    if (rest && C.idle > 0.6) O.load(); if (J && !O.ready) { if (rest) part(); if (made * 4 >= J.L.parts.length) O.ready = true; } // (one part of the lines a frame goes to the graphics card)
    C.step(dt, { rest, ready: O.ready, now, Z, hold }); O.on = C.on; O.k = smooth(0, 1, C.k); const up = O.k > 0; if (lines) lines.visible = up; night.visible = up; if (!up) return;
    const T = mod(C.T), sun = sunAt(now - D + C.lap), la = sun.lat * Math.PI / 180, lo = sun.lon * Math.PI / 180; U.uX.value = controls.target.x; U.uT.value = T; U.uA.value = O.k * O.k; U.uSun.value.set(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)); night.position.x = controls.target.x; if (lines) for (let k = 0; k < lines.children.length; k++) lines.children[k].visible = shows(J, k, T, TAIL); };
  O.fill = (put, cap) => (J && O.k > 0 ? inAir(J, C.T, controls.target.x, (n, i, x, y, z, dx, dz, g) => { const r = (i * 0.618034) % 1 * 0.42; put(n, x, y, z, dx, dz, g * smooth(r, r + 0.58, O.k), i); }, cap) : 0);
  O.flight = (i) => (J ? J.F.e[i] : -1);
  // one flight's whole way as it lies on the map just now, how long it takes (d, seconds) and how much of it is done (u); and where the plane is
  O.way = (i) => { const { F, L } = J, a = L.first[i], p = L.pos.slice(a * 3, L.first[i + 1] * 3), m = L.mid[a], x = controls.target.x, s = x + (((m - x + W / 2) % W) + W) % W - W / 2 - m; for (let k = 0; k < p.length; k += 3) p[k] += s; return { p, d: F.d[i], u: mod(C.T - F.t[i]) / F.d[i] }; };
  O.where = (i, v) => { const w = O.way(i); if (w.u >= 1) return null; const n = w.p.length / 3 - 1, q = w.u * n, j = Math.min(n - 1, q | 0) * 3, u = q - j / 3, p = w.p; return v.set(p[j] + (p[j + 3] - p[j]) * u, p[j + 1] + (p[j + 4] - p[j + 1]) * u, p[j + 2] + (p[j + 5] - p[j + 2]) * u); }; return O;
}
