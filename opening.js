// Grounded: how the live map opens. The whole world, turned to where the visitor is; then the day so far, every flight on Earth, in three
// seconds; then one long coast toward them, leaning over the map, as the live planes take their places. A touch hurries it along.
// The place is the city of the network address (/api/where), or failing that the middle of the time zone. The three seconds are the
// typical day (days.js), not today's own tracks, and the page says so; what it lands on is the live sky.
import { placeLL, circle, near, W } from './geo.js';
import { route, from as starts, to as ends } from './days.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const glide = (a, b, t) => { t = clamp((t - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); }; // still at both ends, in speed and in pull
export const DAY = 3, HOLD = 0.9, COAST = 3.1, END = HOLD + DAY + COAST - 0.5; // seconds: the wide shot, the day, the coast (which begins just before the day is done)
// how far through the day it is, t seconds in: away gently, and slowing all the way into now
export const dayAt = (t) => { const u = clamp((t - HOLD) / DAY), a = 0.16; return u < a ? (u * u) / a * 0.5 / (0.5 * a + (1 - a) / 2) : (0.5 * a + (1 - a) / 2 * (1 - (1 - (u - a) / (1 - a)) ** 2)) / (0.5 * a + (1 - a) / 2); };
// from the visitor's own midnight; before six in the morning that is hardly a day, so then it is the last twenty-four hours
export function span(now = new Date()) { const m = new Date(now); m.setHours(0, 0, 0, 0); return now - m < 6 * 3600e3 ? { from: now - 24 * 3600e3, midnight: false } : { from: +m, midnight: true }; }
const ZONES = { New_York: [40.7, -74], Detroit: [42.3, -83], Chicago: [41.9, -87.7], Denver: [39.7, -105], Boise: [43.6, -116.2], Phoenix: [33.4, -112], Los_Angeles: [34, -118.2], Anchorage: [61.2, -149.9], Honolulu: [21.3, -157.9], Toronto: [43.7, -79.4], Vancouver: [49.3, -123.1], Edmonton: [51, -114.1], Winnipeg: [49.9, -97.1], Halifax: [44.6, -63.6], Mexico_City: [19.4, -99.1], Tijuana: [32.5, -117], Monterrey: [25.7, -100.3], Cancun: [21.2, -86.8], Havana: [23.1, -82.4], Nassau: [25, -77.3],
  Bogota: [4.7, -74.1], Lima: [-12, -77], Santiago: [-33.4, -70.7], Buenos_Aires: [-34.6, -58.4], Sao_Paulo: [-23.6, -46.6], Lisbon: [38.7, -9.1], London: [51.5, -0.1], Dublin: [53.3, -6.3], Madrid: [40.4, -3.7], Paris: [48.9, 2.3], Brussels: [50.8, 4.4], Amsterdam: [52.4, 4.9], Zurich: [47.4, 8.5], Berlin: [52.5, 13.4], Rome: [41.9, 12.5], Vienna: [48.2, 16.4], Prague: [50.1, 14.4], Warsaw: [52.2, 21], Copenhagen: [55.7, 12.6], Oslo: [59.9, 10.8], Stockholm: [59.3, 18.1], Helsinki: [60.2, 24.9], Athens: [38, 23.7], Istanbul: [41, 29], Moscow: [55.8, 37.6], Cairo: [30, 31.2], Lagos: [6.5, 3.4], Nairobi: [-1.3, 36.8], Johannesburg: [-26.2, 28], Casablanca: [33.6, -7.6], Jerusalem: [31.8, 35.2], Riyadh: [24.7, 46.7], Dubai: [25.2, 55.3],
  Karachi: [24.9, 67], Kolkata: [22.6, 80], Calcutta: [22.6, 80], Dhaka: [23.8, 90.4], Bangkok: [13.8, 100.5], Ho_Chi_Minh: [10.8, 106.7], Saigon: [10.8, 106.7], Jakarta: [-6.2, 106.8], Kuala_Lumpur: [3.1, 101.7], Singapore: [1.35, 103.8], Manila: [14.6, 121], Hong_Kong: [22.3, 114.2], Taipei: [25, 121.5], Shanghai: [31.2, 121.5], Seoul: [37.6, 127], Tokyo: [35.7, 139.7], Perth: [-31.9, 115.9], Adelaide: [-34.9, 138.6], Brisbane: [-27.5, 153], Sydney: [-33.9, 151.2], Melbourne: [-37.8, 145], Auckland: [-36.8, 174.8] };
export const zoneAt = (z) => ZONES[String(z || '').split('/').pop()] || null;
export async function whereabouts(ms = 1500) {
  try { const r = await fetch('/api/where', { signal: AbortSignal.timeout(ms) }), j = r.ok ? await r.json() : {}; if (j.lat != null) return j; } catch { /* the time zone, then */ }
  const z = zoneAt(Intl.DateTimeFormat().resolvedOptions().timeZone); return z ? { lat: z[0], lon: z[1], city: '' } : null;
}

// the flights of a stretch of time, from the typical day, in the order they leave: which one (e), when it leaves (t, seconds after
// `from`) and how long it takes (d)
export function flights(S, from, to, every = 1) {
  const day0 = Math.floor(from / 864e5) * 86400, f0 = from / 1000, len = (to - from) / 1000, e = [], t = [], d = [];
  for (let i = 0; i < S.n; i++) { if (S.idle[i] || (every > 1 && i % every)) continue; for (let k = -1; k <= 1; k++) { const at = day0 + k * 86400 + S.dep[i] - f0; if (at < len && at + S.dur[i] > 0) { e.push(i); t.push(at); d.push(S.dur[i]); } } }
  const n = e.length, order = Float64Array.from(t, (v, i) => Math.round(v + 1e6) * 1048576 + i).sort(), pick = (from_, To) => { const o = new To(n); for (let i = 0; i < n; i++) o[i] = from_[order[i] % 1048576]; return o; };
  return { n, e: pick(e, Int32Array), t: pick(t, Float32Array), d: pick(d, Int32Array) };
}
// ... and their ways over the map, as lines: every point knows when its flight passes it, and every line where its middle is, so that it can
// be drawn on the copy of the world that is in view. Short hops need two points, long ones up to twenty (and those go the way flights
// really take, around closed airspace). They come in parts of up to 60,000 points, earliest flights first, so that the graphics card can be
// handed one part a frame (or fewer, and a new part at each of `cuts`). (a generator, for a page that must do this itself; as a rule opener.js does it in the background)
const HIGH = (alt, f, dur) => { const c = Math.min(0.42, 1300 / Math.max(1, dur)), k = Math.min(1, f / c, (1 - f) / c); return 0.02 + alt / 40000 * k * k * (3 - 2 * k); };
export function* weave(S, F, max = 60000, cuts = null) {
  const ways = new Map(), first = new Int32Array(F.n + 1), W_ = new Array(F.n); let pts = 0;
  for (let i = 0; i < F.n; i++) { const e = F.e[i], known = S.o[e] >= 0 && S.d[e] >= 0, key = known ? S.o[e] * 4096 + S.d[e] : -1 - e; let w = ways.get(key);
    if (!w) { const a = starts(S, e), b = ends(S, e), c = circle(a[0], a[1], b[0], b[1]);
      if (c.km > 2200) { const r = route(S, e), n = r.length / 2, m = Math.min(20, n); w = new Float32Array(m * 2); for (let j = 0; j < m; j++) { const q = Math.round(j / (m - 1) * (n - 1)) * 2; w[j * 2] = r[q]; w[j * 2 + 1] = r[q + 1]; } }
      else { const m = c.km < 350 ? 2 : c.km < 900 ? 3 : 5; w = new Float32Array(m * 2); for (let j = 0; j < m; j++) { const [la, lo] = c(j / (m - 1)), [x, y] = placeLL(la, lo); w[j * 2] = j ? near(x, w[j * 2 - 2]) : x; w[j * 2 + 1] = y; } }
      ways.set(key, w); }
    W_[i] = w; first[i] = pts; pts += w.length / 2; if ((i & 255) === 0) yield; }
  first[F.n] = pts; const pos = new Float32Array(pts * 3), at = new Float32Array(pts), mid = new Float32Array(pts), index = new Uint16Array((pts - F.n) * 2), parts = []; let q = 0, base = 0, q0 = 0;
  for (let i = 0; i < F.n; i++) { const w = W_[i], m = w.length / 2, o = first[i], alt = S.alt[F.e[i]], c = w[(m >> 1) * 2]; if (o > base && (o + m - base > max || (cuts && cuts.has(i)))) { parts.push(base, o, q0, q); base = o; q0 = q; }
    for (let j = 0; j < m; j++) { const f = j / (m - 1), p = o + j; pos[p * 3] = w[j * 2]; pos[p * 3 + 1] = m < 4 && j && j < m - 1 ? HIGH(alt, 0.5, F.d[i]) : HIGH(alt, f, F.d[i]); pos[p * 3 + 2] = -w[j * 2 + 1]; at[p] = F.t[i] + f * F.d[i]; mid[p] = c; if (j) { index[q++] = p - 1 - base; index[q++] = p - base; } } if ((i & 1023) === 0) yield; }
  if (pts > base) parts.push(base, pts, q0, q); return { pos, at, mid, index, first, parts: Int32Array.from(parts) };
}

export default function make({ THREE, scene, camera, controls, HOME, LIVE, coarse, esc, done, tall, warm }) {
  const el = Object.assign(document.createElement('div'), { id: 'open' }), st = Object.assign(document.createElement('style'), { textContent: `#open { position: fixed; z-index: 8; left: max(24px, env(safe-area-inset-left)); top: calc(max(20px, env(safe-area-inset-top)) + 14px); right: 24px; pointer-events: none; color: var(--ink); opacity: 0; transform: translateY(8px); transition: opacity .7s ease, transform 1.1s cubic-bezier(.2,.8,.2,1); }
#open.on { opacity: 1; transform: none; } #open h2 { margin: 0; font-weight: 200; font-size: clamp(38px, 9vw, 68px); line-height: 1.04; letter-spacing: -.028em; text-wrap: balance; text-shadow: 0 0 22px #fff, 0 0 8px #fff; } #open p { margin: 8px 0 0; font-size: clamp(13px, 4vw, 15px); white-space: nowrap; color: var(--mid); font-variant-numeric: tabular-nums; text-shadow: 0 0 10px #fff, 0 0 4px #fff; } #open p b { color: var(--ink); font-weight: 600; } #open small { display: block; margin-top: 2px; font-size: 11.5px; color: var(--muted); }
#open i { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #ff6b4a; margin-right: 7px; vertical-align: 1px; }
body.opening #addBtn, body.opening #exBtn, body.opening #bar, body.opening #who, body.opening #menu, body.opening #liveInfo, body.opening #tip, body.opening #cursors, body.opening #toast { opacity: 0 !important; pointer-events: none !important; } #addBtn, #exBtn, #bar, #who { transition: opacity 1s ease; } body.opening #fade > div { opacity: 0; transition: opacity .3s; }` });
  document.head.append(st); document.body.append(el); document.body.classList.add('opening');
  const O = { on: true, cam: true, t: 0, k: 0, swap: 0, hush: true, rate: 1, from: 0, to: 0, at: null, plan: null, city: '' }, U = { uX: { value: 0 }, uT: { value: 0 }, uA: { value: 0 }, uTail: { value: 3600 } }, H = W / 2;
  let lines = null, made = 0, L = null, F = null, last = '', waited = 0, start = 0, lo = 0, counted = 0;
  controls.enabled = false; const hurry = (e) => { if (e.type === 'keydown' && /^(Shift|Control|Alt|Meta)$/.test(e.key)) return; O.rate = 4; }; for (const n of ['pointerdown', 'wheel', 'keydown']) addEventListener(n, hurry, { passive: true });
  // where it is going: the visitor's city, or the middle of their time zone
  function aim(place) { const ok = place && Math.abs(place.lat) < 78, [x, y] = ok ? placeLL(place.lat, place.lon) : [HOME.target.x, -HOME.target.z]; O.at = new THREE.Vector3(x, 0, -y); O.home = !ok; O.city = ok ? place.city || '' : ''; pose(0); }
  function pose(t) { // one move from the first frame to the last: every part of it eases on its own, longer than the next, so nothing starts or stops together
    const T = tall(), go = glide(HOLD + DAY * 0.55, END, t), lean = glide(HOLD + DAY * 0.4, END, t), a = lerp(1.24, 0.72, lean), yaw = lerp(-0.16, 0.12, glide(-1.2, END, t)), out = T ? 0.78 : 0.92, end = O.home ? 1.12 : T ? 1.5 : 1.3;
    const z = HOME.zoom * Math.exp(lerp(lerp(Math.log(out), Math.log(out * 1.1), glide(-0.6, HOLD + DAY + 0.4, t)), Math.log(end), go));
    controls.target.set(O.at.x, 0, lerp(HOME.target.z, lerp(HOME.target.z, O.at.z, O.home ? 0 : 0.72), go)); camera.position.set(Math.sin(yaw) * Math.cos(a), Math.sin(a), Math.cos(yaw) * Math.cos(a)).multiplyScalar(HOME.dist / z).add(controls.target); camera.zoom = z; camera.updateProjectionMatrix(); camera.lookAt(controls.target); U.uX.value = controls.target.x;
  }
  // the lines' own material, made ready before there are any: the first of them would hold the picture up otherwise
  O.skip = coarse ? 2 : 1; const ink = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: 'attribute float at, mid; uniform float uX; varying float vAt; void main() { vAt = at; vec3 p = position; p.x += uX + mod(mid - uX + 64.0, 128.0) - 64.0 - mid; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: `uniform float uT, uA, uTail; varying float vAt; void main() { float age = uT - vAt; if (age < 0.0) discard; float hot = exp(-age / uTail); vec3 c = mix(vec3(0.86, 0.47, 0.36), vec3(1.0, 0.40, 0.27), hot); gl_FragColor = vec4(c, uA * (${(0.017 * O.skip).toFixed(3)} + ${coarse ? '0.62' : '0.55'} * hot * hot)); }` });
  if (warm) { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['at', 1], ['mid', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(2 * n), n)); warm(new THREE.Group().add(new THREE.LineSegments(g, ink))); }
  async function sky(ask) { // ask({ from, to, skip }) -> that stretch of the typical day, drawn as lines (flights() and weave(), above)
    const sp = span(); O.from = sp.from; O.to = Date.now(); O.midnight = sp.midnight; const r = await ask({ from: O.from, to: O.to, skip: O.skip }); if (!O.on) return; F = r.F; L = r.L; made = 0;
    lines = new THREE.Group(); scene.add(lines); O.plan = true;
  }
  function part() { // the next part of the lines goes to the graphics card
    if (!L || made * 4 >= L.parts.length) return; const [a, b, i, j] = L.parts.subarray(made * 4, made * 4 + 4), g = new THREE.BufferGeometry(), put = (k, v, n) => g.setAttribute(k, new THREE.BufferAttribute(v.subarray(a * n, b * n), n)); made++;
    put('position', L.pos, 3); put('at', L.at, 1); put('mid', L.mid, 1); g.setIndex(new THREE.BufferAttribute(L.index.subarray(i, j), 1)); g.boundingSphere = new THREE.Sphere(); /* (or it would go through every point to find one) */ const e = new THREE.LineSegments(g, ink); e.frustumCulled = false; e.renderOrder = 3; lines.add(e);
  }
  // the planes of the moment, handed to the map's own drawing: put(n, x, y, z, dx, dz, grow)
  O.fill = (put, cap) => {
    if (!O.plan) return 0; const T = U.uT.value, g = (1 - O.swap) * glide(HOLD * 0.6, HOLD + 0.5, O.t), P = L.pos, mx = U.uX.value; if (g <= 0.01) return 0; let n = 0; while (lo < F.n && F.t[lo] + 72000 < T) lo++;
    for (let i = lo; i < F.n && n < cap; i++) { const t = F.t[i]; if (t > T) break; const f = (T - t) / F.d[i]; if (f <= 0 || f >= 1) continue; const o = L.first[i], m = L.first[i + 1] - o, q = f * (m - 1), j = Math.min(m - 2, q | 0), u = q - j, r = (o + j) * 3, x0 = P[r], z0 = P[r + 2], dx = P[r + 3] - x0, dz = P[r + 5] - z0, l = Math.hypot(dx, dz) || 1, x = x0 + dx * u;
      put(n++, mx + ((x - mx + H) % W + W) % W - H, P[r + 1] + (P[r + 4] - P[r + 1]) * u, z0 + dz * u, dx / l, dz / l, g * Math.min(1, f * 14, (1 - f) * 14)); }
    return n; };
  const say = (h) => { if (h !== last) { last = h; el.innerHTML = h; } }, clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  O.step = (dt) => {
    if (!O.on) return; if (!O.at) { waited += dt; if (waited < 1.7) return; aim(null); } if (!start) { start = 1; el.classList.add('on'); }
    const rate = O.rate; if (!O.plan && O.t > HOLD * 0.8 && waited < 5) { waited += dt; dt *= 0.12; } /* the day is still on its way: it lingers rather than stops */ O.t += Math.min(dt, 0.05) * rate; const t = O.t; if (O.cam) pose(t);
    if (O.plan) { part(); U.uT.value = (O.to - O.from) / 1000 * dayAt(t); U.uA.value = glide(HOLD * 0.7, HOLD + 0.3, t) * (1 - glide(HOLD + DAY * 0.97, HOLD + DAY + 1.5, t)); U.uTail.value = lerp(3600, 1500, dayAt(t)); while (counted < F.n && F.t[counted] <= U.uT.value) counted++; }
    const landed = t > HOLD + DAY * 0.9; if (landed && (LIVE.list.length || !O.plan || t > END + 9)) O.sw = (O.sw || 0) + dt * Math.min(2, rate); O.swap = glide(0, 1.3, O.sw || 0); O.k = O.swap; O.hush = t < HOLD + DAY + 0.7; // the live sky takes over once it is here: until then the day's own planes stay up
    const T = O.plan ? U.uT.value : 0, head = `<h2>${esc(O.city || (O.home ? 'The world' : 'Today'))}</h2>`; if (O.plan) { const n = Math.round(counted * O.skip / 100) * 100;
      say(t < HOLD + DAY * 0.985 || !LIVE.list.length ? `${head}<p><b>${clock.format(O.from + Math.floor(T / 600) * 600e3)}</b> · ${n.toLocaleString('en-US')} flights${innerWidth < 600 ? '' : ' worldwide'} ${O.midnight ? 'since midnight' : 'in 24 hours'}<small>a typical day, modeled</small></p>` : `${head}<p><i></i><b>Live</b> · ${clock.format(Date.now())}</p>`); } else say(`${head}<p><b>${clock.format(Date.now())}</b></p>`);
    if (t > END - 1.25) el.classList.remove('on'); if (t > END - 0.7) document.body.classList.remove('opening'); if (t >= END) { release(); if (O.swap >= 1) O.end(); } };
  // the camera is the visitor's again
  function release() { if (!O.cam) return; O.cam = false; O.hush = false; controls.enabled = true; controls.update(); for (const n of ['pointerdown', 'wheel', 'keydown']) removeEventListener(n, hurry); document.body.classList.remove('opening'); el.classList.remove('on'); setTimeout(() => el.remove(), 900); }
  O.end = () => { if (!O.on) return; release(); O.on = false; O.k = 1; if (lines) { scene.remove(lines); for (const e of lines.children) e.geometry.dispose(); lines = null; } ink.dispose(); F = L = null; O.plan = null; if (done) done(); };
  O.stop = () => O.end(); O.aim = aim; O.sky = sky; O.pose = pose; return O;
}
