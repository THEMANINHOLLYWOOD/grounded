// Grounded: what is above the planes. Every Starlink satellite where it is this second, the northern lights, lightning as the weather
// satellites see it, and the bumpy air: areas forecast to be rough, warnings, and what pilots just reported. All of it is for now, so it
// shows on the live map only. The data comes from /api/sky (sources named there); everything below is worked out on this device.
// The first part is plain arithmetic, with no page and no 3D in it, so the tests can run it.

const R = Math.PI / 180, MU = 398600.4418, RE = 6378.137, J2 = 1.08262668e-3;

// ---- orbits. Each satellite's published mean elements are carried forward with the steady drift the Earth's bulge gives them, which
// for these near-circular orbits stays within some kilometres over the hours between updates
export function readSats(buf) {
  const base = new Float64Array(buf.slice(0, 8))[0], f = new Float32Array(buf, 8), n = f.length / 8 | 0, S = { n, base, id: new Float64Array(n), ep: new Float64Array(n), si: new Float64Array(n), ci: new Float64Array(n), O: new Float64Array(n), dO: new Float64Array(n), w: new Float64Array(n), dw: new Float64Array(n), M: new Float64Array(n), nn: new Float64Array(n), e: new Float64Array(n), a: new Float64Array(n) };
  for (let i = 0; i < n; i++) { const [id, ep, inc, O, e, w, M, mm] = f.subarray(i * 8, i * 8 + 8), nn = mm * 2 * Math.PI / 86400, a = Math.cbrt(MU / (nn * nn)), p = a * (1 - e * e), k = 1.5 * J2 * (RE / p) ** 2 * nn, ci = Math.cos(inc * R);
    S.id[i] = id; S.ep[i] = base + ep; S.si[i] = Math.sin(inc * R); S.ci[i] = ci; S.O[i] = O * R; S.dO[i] = -k * ci; S.w[i] = w * R; S.dw[i] = k * (2 - 2.5 * S.si[i] ** 2); S.M[i] = M * R; S.nn[i] = nn; S.e[i] = e; S.a[i] = a; }
  return S;
}
export const gmst = (t) => { const d = t / 86400 + 2440587.5 - 2451545; return ((280.46061837 + 360.98564736629 * d) % 360) * R; };
// where satellite i is at t (unix seconds): latitude, longitude, height above the ground in km
export function satAt(S, i, t, out, g = gmst(t)) {
  const dt = t - S.ep[i], e = S.e[i], M = S.M[i] + S.nn[i] * dt, nu = M + 2 * e * Math.sin(M) + 1.25 * e * e * Math.sin(2 * M), u = S.w[i] + S.dw[i] * dt + nu, r = S.a[i] * (1 - e * e) / (1 + e * Math.cos(nu)), O = S.O[i] + S.dO[i] * dt;
  const cu = Math.cos(u), su = Math.sin(u), x = Math.cos(O) * cu - Math.sin(O) * su * S.ci[i], y = Math.sin(O) * cu + Math.cos(O) * su * S.ci[i], z = su * S.si[i], gc = Math.asin(z), lat = Math.atan(Math.tan(gc) / 0.99330562);
  let lon = Math.atan2(y, x) - g; lon -= 2 * Math.PI * Math.round(lon / (2 * Math.PI)); out[0] = lat / R; out[1] = lon / R; out[2] = r - RE * (1 - 0.00335281 * Math.sin(gc) ** 2); return out;
}
// the sun: where it is straight overhead, and how high it stands (degrees) over a place
export function sunAt(t) { const d = t / 86400 + 2440587.5 - 2451545, g = (357.529 + 0.98560028 * d) * R, L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, ob = 23.439 * R, dec = Math.asin(Math.sin(ob) * Math.sin(L)), ra = Math.atan2(Math.cos(ob) * Math.sin(L), Math.cos(L)); let lon = (ra - gmst(t)) / R; lon -= 360 * Math.round(lon / 360); return { lat: dec / R, lon }; }
export const sunUp = (s, lat, lon) => Math.asin(Math.sin(lat * R) * Math.sin(s.lat * R) + Math.cos(lat * R) * Math.cos(s.lat * R) * Math.cos((lon - s.lon) * R)) / R;
const km = (a, b, c, d) => { const h = Math.sin((c - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin((d - b) * R / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); };
export function inRing(r, la, lo) { let inside = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i] > la) !== (r[j] > la) && lo < (r[j + 1] - r[i + 1]) * (la - r[i]) / (r[j] - r[i]) + r[i + 1]) inside = !inside; return inside; }

// ---- the ride: along a flight's path (points with lat, lon, alt in feet and t in ms), how rough the air is forecast to be. Forecast
// areas come every three hours and reach 12 hours ahead; warnings and pilots' reports count for the time around them. `timed` is false
// when the flight's times are not known: then it is the air on its route right now.
export function ride(pts, T, nowMs, timed = true) {
  const now = nowMs / 1000, P = pts.filter((p) => p.lat != null), out = { level: 0, min: 0, storm: 0, seg: [], when: 'ok', reports: 0, smooth: 0, cover: 0 }; if (P.length < 2 || !T) return null;
  const t0 = P[0].t / 1000, t1 = P[P.length - 1].t / 1000; if (timed && t1 < now) return { ...out, when: 'over' }; if (timed && t0 > now + 12 * 3600) return { ...out, when: 'early', opens: t0 - 12 * 3600 };
  let cur = null, covered = 0; const seen = new Set(), N = Math.min(240, Math.max(60, P.length)), at = (f) => { const x = f * (P.length - 1), i = Math.min(P.length - 2, Math.floor(x)), k = x - i, a = P[i], b = P[i + 1]; return { lat: a.lat + (b.lat - a.lat) * k, lon: a.lon + (b.lon - a.lon) * k, alt: a.alt + (b.alt - a.alt) * k, t: a.t + (b.t - a.t) * k }; };
  const step = (t1 - t0) / N / 60;
  for (let q = 0; q <= N; q++) {
    const p = at(q / N), t = timed ? p.t / 1000 : now; if (timed && t < now - 600) continue; let lv = 0, why = '';
    if (p.lat > 22 && p.lat < 51 && p.lon > -128 && p.lon < -62) covered++;
    for (const a of T.area) if (a.s > lv && Math.abs(a.v - t) <= 5400 && p.alt >= a.b - 500 && p.alt <= a.h + 500 && inRing(a.r, p.lat, p.lon)) { lv = a.s; why = 'area'; }
    for (const w of T.warn) if (t >= w.a - 1800 && t <= w.e + 1800 && p.alt <= w.h + 2000 && p.alt >= w.b - 1000 && (w.k === 'storm' ? p.alt > 3000 : true) && inRing(w.r, p.lat, p.lon)) { if (w.k === 'storm') { out.storm += step; if (lv < 2) { lv = 2; why = 'storm'; } } else if (w.s > lv) { lv = w.s; why = 'warning'; } }
    for (let i = 0; i < T.rep.length; i++) { const r = T.rep[i]; if (Math.abs(r[3] - t) > 2.5 * 3600 || Math.abs(r[2] - p.alt) > 4000 || Math.abs(r[0] - p.lat) > 1.4 || km(r[0], r[1], p.lat, p.lon) > 130) continue; if (!seen.has(i)) { seen.add(i); if (r[4] > 0) out.reports++; else out.smooth++; } if (r[4] > lv) { lv = Math.min(3, r[4]); why = 'pilots'; } }
    if (lv >= 2) out.min += step; if (lv > out.level) out.level = lv;
    if (cur && cur.lv === lv) { cur.t1 = p.t; cur.b = p; } else { if (cur) cur.b = p; cur = { lv, why, a: p, b: p, t0: p.t, t1: p.t }; if (lv) out.seg.push(cur); }
  }
  out.cover = covered / (N + 1); return out;
}
export function rideText(r, where = () => '', timed = true) {
  if (!r) return null; if (r.when === 'over') return null;
  if (r.when === 'early') return { lv: -1, head: 'The ride', text: 'The turbulence forecast opens 12 hours before departure.' };
  const now = timed ? '' : ' right now', worst = r.seg.slice().sort((a, b) => b.lv - a.lv || (b.t1 - b.t0) - (a.t1 - a.t0))[0], m = Math.max(5, Math.round(r.min / 5) * 5), over = worst ? where((worst.a.lat + worst.b.lat) / 2, (worst.a.lon + worst.b.lon) / 2) : '', w = over ? `, mostly over ${over}` : '';
  const rep = r.reports ? ` ${r.reports} pilot${r.reports === 1 ? '' : 's'} near the route reported bumps in the last hours.` : r.smooth ? ` ${r.smooth} pilot${r.smooth === 1 ? '' : 's'} near the route reported smooth air.` : '';
  const st = r.storm > 2 ? ' Thunderstorms are near the route; pilots go around them, which can add time.' : '', part = r.cover < 0.5 ? ' Outside the US only severe warnings are included.' : '';
  if (r.level >= 3) return { lv: 3, head: 'Rough air likely', text: `A severe turbulence warning touches this route${now}, about ${m} min${w}.${rep}${st}${part}` };
  if (r.level === 2) return { lv: 2, head: 'Some bumps likely', text: `Moderate turbulence is forecast${now} for about ${m} min${w}.${rep}${st}${part}` };
  if (r.level === 1) return { lv: 1, head: 'Mostly smooth', text: `Only light bumps reported${now}${w}.${st}${part}` };
  return { lv: 0, head: 'Smooth ride expected', text: `No turbulence is forecast on this route${now}.${rep}${st}${part}` };
}
// ---- the northern lights from a window: at night, looking toward the pole. Good for the next hour or two from the nowcast; for the next
// three days from the Kp forecast, which says how far south the lights reach
const POLE = [80.8, -72.8], gmLat = (la, lo) => 90 - km(la, lo, POLE[0], POLE[1]) / 111.195;
export function auroraSeen(pts, A, nowMs) {
  if (!A || !pts || pts.length < 2) return null; let best = null;
  for (let q = 0; q <= 60; q++) { const p = pts[Math.min(pts.length - 1, Math.round(q / 60 * (pts.length - 1)))], n = pts[Math.min(pts.length - 1, Math.round(q / 60 * (pts.length - 1)) + 1)]; if (p.lat == null || p.t < nowMs - 600000 || p.alt < 18000 || p.lat < 35) continue;
    const t = p.t / 1000; if (sunUp(sunAt(t), p.lat, p.lon) > -10) continue; let s = 0;
    if (t < A.t + 5400) { for (let d = 0; d <= 6; d++) s = Math.max(s, auroraP(A, p.lat + d, p.lon) * (1 - d * 0.07)); s = s >= 12 ? Math.min(1, s / 45) : 0; }
    else { const k = A.kp.find((x) => t >= x[0] && t < x[0] + 10800); if (!k) continue; const edge = 66.5 - 2.05 * k[1], g = gmLat(p.lat, p.lon); s = g > edge - 5 ? Math.min(0.9, 0.3 + (g - edge + 5) * 0.06 + (k[1] >= 5 ? 0.2 : 0)) : 0; }
    if (s > (best ? best.s : 0.2)) { const east = ((n.lon - p.lon + 540) % 360) - 180; best = { s, t: p.t, lat: p.lat, lon: p.lon, side: Math.abs(east) < 1e-6 ? '' : east > 0 ? 'left' : 'right' }; } }
  return best;
}
export function auroraP(A, la, lo) { if (la < 35 || la > 89) return 0; const g = A.grid, x = ((lo % 360) + 360) % 360, i = Math.floor(x), j = Math.floor(la - 35), u = x - i, v = la - 35 - j, at = (a, b) => g[b * 360 + a % 360] || 0; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }

// ================================================================ the drawing
export const SKY_LAYERS = [['light', 'Lightning', '#6d5cff'], ['aurora', 'Northern lights', '#22b98a'], ['turb', 'Rough air', '#e0881c'], ['sat', 'Starlink satellites', '#3355cc']];
export default function init(G) {
  // the map goes round the world without a seam: `near` gives the copy of a place that is on the screen, and the shaders do the same (lap)
  const { THREE, scene, camera, HZ, placeLL, vz, coarse, isLive, renderLayers, focus, KMU, near: lapX, seen: onScreen, view } = G, hzW = (la, lo) => { const [x, y] = placeLL(la, lo); return [x, -y]; };
  const MW = 128, uX = { value: 0 }, LAP = 'uniform float uX; float lap(float x) { return uX + mod(x - uX + 64.0, 128.0) - 64.0; }', round1 = (d) => d - MW * Math.round(d / MW);
  const SK = { sats: null, satN: 0, over: 0, aurora: null, light: [], turb: null, busy: {}, next: {}, err: {} };
  // one fetch at a time for each kind, again after `every` ms, and half a minute after a failure
  function want(k, every, take, bin) { const t = performance.now(); if (SK.busy[k] || t < (SK.next[k] || 0) || document.hidden) return; SK.busy[k] = true;
    fetch('/api/sky?k=' + k).then((r) => { if (!r.ok) throw new Error(r.status); return bin ? r.arrayBuffer() : r.json(); }).then((j) => { take(j); SK.err[k] = false; SK.next[k] = performance.now() + every; }).catch(() => { SK.err[k] = k === 'light' ? SK.lightN == null : !SK[k]; SK.next[k] = performance.now() + 30000; }).finally(() => { SK.busy[k] = false; renderLayers(); }); }
  const getTurb = () => want('turb', 300000, (j) => { SK.turb = j; buildTurb(); }), getAurora = () => want('aurora', 300000, (j) => { const raw = (t) => { const b = atob(t || ''), g = new Uint8Array(360 * 56); for (let i = 0; i < b.length; i++) g[i] = b.charCodeAt(i); return g; }, g = raw(j.g), both = new Uint8Array(360 * 112); both.set(auroraSmooth(g)); both.set(auroraSmooth(raw(j.s)), 360 * 56); SK.aurora = { t: j.t, max: Math.max(j.max, j.maxS || 0), kp: j.kp || [], grid: g }; aurTex.image = { data: both, width: 360, height: 112 }; aurTex.needsUpdate = true; });

  // ---- satellites: each one's place now and 20 seconds on are worked out a slice at a time, and the graphics card slides it between them
  const NS = 14000, SPAN = 20, sg = new THREE.BufferGeometry(), A = new Float32Array(NS * 3), B = new Float32Array(NS * 4), PH = new Float32Array(NS);
  sg.setAttribute('position', new THREE.BufferAttribute(A, 3).setUsage(THREE.DynamicDrawUsage)); sg.setAttribute('to', new THREE.BufferAttribute(B, 4).setUsage(THREE.DynamicDrawUsage)); sg.setAttribute('t0', new THREE.BufferAttribute(PH, 1).setUsage(THREE.DynamicDrawUsage)); sg.setDrawRange(0, 0);
  const satU = { uX, uT: { value: 0 }, uPx: { value: 4 }, uA: { value: 0 }, uSpan: { value: SPAN } };
  const satM = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: satU, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 to; attribute float t0; uniform float uT, uPx, uSpan; varying float vA, vS; ${LAP} void main() { float k = (uT - t0) / uSpan; vec3 d = to.xyz - position; d.x -= 128.0 * floor(d.x / 128.0 + 0.5); vec3 p = position + d * k; p.x = lap(p.x); vS = to.w;
      vA = 1.0 - smoothstep(61.0, 64.0, abs(p.x - uX)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx * (0.8 + 0.4 * vS); if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    // a small spacecraft: a body and one long solar panel, blue where the sun is on it, grey in the Earth's shadow
    fragmentShader: `uniform float uPx, uA; varying float vA, vS; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float a; if (uPx < 7.0) a = 1.0 - smoothstep(0.55, 0.95, length(q)); else { q = vec2(q.x * 0.82 - q.y * 0.57, q.x * 0.57 + q.y * 0.82); float body = step(max(abs(q.x), abs(q.y) * 1.2), 0.2), pan = step(abs(q.x), 0.13) * step(abs(q.y), 0.92) * step(0.28, abs(q.y)); a = max(body, pan); }
      if (a < 0.02) discard; vec3 c = mix(vec3(0.30, 0.36, 0.56), vec3(0.13, 0.30, 0.90), vS); gl_FragColor = vec4(c, a * vA * uA * mix(0.72, 0.95, vS)); }` })); satM.frustumCulled = false; satM.visible = false; satM.renderOrder = 6; scene.add(satM);
  let cursor = 0, passes = 0, inBox = 0; const T0 = Date.now() / 1000, o1 = [0, 0, 0], o2 = [0, 0, 0];
  function slice(n) {
    const S = SK.sats, now = Date.now() / 1000, g0 = gmst(now), g1 = gmst(now + SPAN), sun = sunAt(now), sl = [Math.cos(sun.lat * R) * Math.cos(sun.lon * R), Math.cos(sun.lat * R) * Math.sin(sun.lon * R), Math.sin(sun.lat * R)], from = cursor;
    for (let q = 0; q < n; q++) { const i = cursor; satAt(S, i, now, o1, g0); satAt(S, i, now + SPAN, o2, g1); const [x, z] = hzW(o1[0], o1[1]), [x2, z2] = hzW(o2[0], o2[1]), y = o1[2] / KMU, far = Math.abs(round1(x2 - x)) + Math.abs(z2 - z) > 9;
      const r = 1 + o1[2] / RE, cl = Math.cos(o1[0] * R), px = r * cl * Math.cos(o1[1] * R), py = r * cl * Math.sin(o1[1] * R), pz = r * Math.sin(o1[0] * R), al = px * sl[0] + py * sl[1] + pz * sl[2], lit = al > 0 || r * r - al * al > 1 ? 1 : 0;
      A[i * 3] = x; A[i * 3 + 1] = far ? -99 : y; A[i * 3 + 2] = z; B[i * 4] = x2; B[i * 4 + 1] = o2[2] / KMU; B[i * 4 + 2] = z2; B[i * 4 + 3] = lit; PH[i] = now - T0;
      if (onScreen(lapX(x), y, z)) inBox++; if (++cursor >= S.n) { cursor = 0; passes++; SK.over = inBox; inBox = 0; } }
    sg.attributes.position.needsUpdate = sg.attributes.to.needsUpdate = sg.attributes.t0.needsUpdate = true; void from;
  }
  // the satellites a plane can see best from where it is: three thin lines up to the nearest ones
  const beam = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3)).setAttribute('color', new THREE.BufferAttribute(new Float32Array(24), 4)), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })); beam.frustumCulled = false; beam.visible = false; beam.renderOrder = 5; scene.add(beam);
  const satPos = (i, v) => { const k = (Date.now() / 1000 - T0 - PH[i]) / SPAN; return v.set(lapX(A[i * 3] + round1(B[i * 4] - A[i * 3]) * k), A[i * 3 + 1] + (B[i * 4 + 1] - A[i * 3 + 1]) * k, A[i * 3 + 2] + (B[i * 4 + 2] - A[i * 3 + 2]) * k); };
  let near3 = [], nearAt = 0; const _s = new THREE.Vector3();
  function stepBeam(now) {
    const f = SK.sats && passes ? focus() : null; beam.visible = !!f; if (!f) return;
    if (now - nearAt > 1.5) { nearAt = now; const L = []; for (let i = 0; i < SK.sats.n; i++) { const dx = round1(A[i * 3] - f.x), dz = A[i * 3 + 2] - f.z, d = dx * dx + dz * dz; if (d < 16) L.push([d, i]); } near3 = L.sort((a, b) => a[0] - b[0]).slice(0, 3).map((x) => x[1]); }
    const p = beam.geometry.attributes.position.array, c = beam.geometry.attributes.color.array; for (let q = 0; q < 3; q++) { const i = near3[q], on = i != null; if (on) satPos(i, _s); else _s.copy(f); p.set([f.x, f.y, f.z, _s.x, _s.y, _s.z], q * 6); const a = on ? 0.3 + 0.25 * Math.sin(now * 3 + q * 2) : 0; c.set([0.05, 0.1, 0.6, a + 0.2, 0.05, 0.1, 0.6, a * 0.5], q * 8); }
    beam.geometry.attributes.position.needsUpdate = beam.geometry.attributes.color.needsUpdate = true;
  }

  // ---- the northern lights, and the southern: the forecast draped over both ends of the world in thin sheets, one above another, that
  // ripple like curtains. The sheets are laid out around the middle of the view, so they go round with it
  const auroraSmooth = (g) => { const o = new Uint8Array(g.length); for (let j = 0; j < 56; j++) for (let i = 0; i < 360; i++) { let s = 0, w = 0; for (let b = -1; b <= 1; b++) for (let a = -2; a <= 2; a++) { const y = j + b; if (y < 0 || y > 55) continue; const k = 3 - Math.abs(a) * 0.8 - Math.abs(b); s += g[y * 360 + (i + a + 360) % 360] * k; w += k; } o[j * 360 + i] = Math.min(255, s / w * 2.5); } return o; };
  const aurTex = new THREE.DataTexture(new Uint8Array(360 * 112), 360, 112, THREE.RedFormat); aurTex.minFilter = aurTex.magFilter = THREE.LinearFilter; aurTex.wrapS = THREE.RepeatWrapping; aurTex.needsUpdate = true;
  const LAYN = coarse ? 7 : 12, aurU = { uMid: { value: 0 }, map: { value: aurTex }, uT: { value: 0 }, uA: { value: 0 }, uSun: { value: new THREE.Vector3() }, uN: { value: LAYN } };
  const aur = (() => { const X = coarse ? 120 : 180, Y = 22, pos = [], uv = [], idx = []; for (const s of [1, -1]) { const o = pos.length / 3; for (let j = 0; j <= Y; j++) for (let i = 0; i <= X; i++) { const la = s * (42 + 40 * j / Y); pos.push((i / X - 0.5) * MW, 0, hzW(la, 0)[1]); uv.push(0, la); }
    for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const a = o + j * (X + 1) + i, b = a + 1, c = a + X + 1, d = c + 1; idx.push(a, b, c, b, d, c); } }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.setAttribute('lay', new THREE.InstancedBufferAttribute(Float32Array.from({ length: LAYN }, (_, i) => i / (LAYN - 1)), 1)); g.instanceCount = LAYN;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: aurU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute float lay; uniform vec3 uSun; uniform float uMid; varying vec2 vL; varying float vH, vE, vN; void main() { vH = lay; vec3 p = position; p.x += uMid; vL = vec2(p.x * 2.8125, uv.y); p.y = 0.42 + lay * 0.95; float la = radians(vL.y), lo = radians(vL.x); vN = smoothstep(0.02, -0.16, dot(vec3(cos(la) * cos(lo), cos(la) * sin(lo), sin(la)), uSun));
        vE = smoothstep(42.0, 48.0, abs(uv.y)) * (1.0 - smoothstep(75.0, 82.0, abs(uv.y))); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform float uT, uA, uN; varying vec2 vL; varying float vH, vE, vN;
        float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() { float fold = n(vec2(vL.x * 0.16 + uT * 0.05, vL.y * 0.35)) * 2.2 - 1.1; vec2 q = vec2(vL.x + 1.4 * sin(vL.y * 0.6 + uT * 0.21), vL.y + fold);
          float p = texture2D(map, vec2((q.x + 0.5) / 360.0, (abs(q.y) - 34.5 + (q.y < 0.0 ? 56.0 : 0.0)) / 112.0)).r * 102.0; if (p < 2.0) discard;
          float band = pow(1.0 - abs(2.0 * fract(q.y * 0.36 + 0.35 * n(vec2(q.x * 0.22 - uT * 0.07, 3.0))) - 1.0), 2.2), ray = 0.45 + 0.75 * n(vec2(q.x * 3.2 + uT * 0.5, q.y * 0.25)); float a = smoothstep(2.0, 34.0, p) * (0.25 + band * ray) * (1.0 - vH * 0.75) * vE * uA * mix(0.25, 1.0, vN);
          vec3 c = mix(vec3(0.04, 0.72, 0.47), vec3(0.42, 0.28, 0.86), smoothstep(0.25, 0.95, vH + band * 0.15)); gl_FragColor = vec4(c, clamp(a * 2.6 / uN * 2.1, 0.0, 0.6)); }` }));
    m.frustumCulled = false; m.visible = false; m.renderOrder = 5; scene.add(m); return m; })();

  // ---- lightning: each flash the satellites saw is struck again where it happened, a bit over a minute later, and leaves a small mark
  const LN = 220, quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3)); quad.setIndex([0, 1, 2, 1, 3, 2]); const lp = new THREE.InstancedBufferAttribute(new Float32Array(LN * 4), 4).setUsage(THREE.DynamicDrawUsage); quad.setAttribute('at', lp); quad.instanceCount = LN; for (let i = 0; i < LN; i++) lp.array[i * 4 + 2] = -99;
  const ltU = { uX, uT: { value: 0 }, uR: { value: new THREE.Vector3(1, 0, 0) }, uZ: { value: 1 }, uA: { value: 0 } };
  const bolt = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: ltU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 at; uniform float uT, uZ; uniform vec3 uR; varying vec2 vP; varying float vAge, vSeed; ${LAP} void main() { vP = position.xy; vAge = uT - at.z; vSeed = at.w; vec3 p = vec3(lap(at.x), 0.004, at.y) + uR * position.x * 0.62 * uZ + vec3(0.0, position.y * 0.95 * uZ, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); if (vAge < 0.0 || vAge > 0.8) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `uniform float uA; varying vec2 vP; varying float vAge, vSeed; float h(float x) { return fract(sin(x * 91.7 + vSeed * 17.3) * 43758.5); } float jag(float y, float f) { float i = floor(y * f), u = fract(y * f); return mix(h(i + f), h(i + 1.0 + f), u) - 0.5; }
      void main() { float y = vP.y, x = vP.x, c = jag(y, 7.0) * 0.42 * (0.3 + y) + jag(y, 19.0) * 0.12, d = abs(x - c), fork = abs(x - c - (0.55 - y) * (h(3.0) - 0.5) * 1.5) + step(0.55, y) * 9.0;
        float flick = max(exp(-vAge * 9.0), exp(-abs(vAge - 0.16) * 16.0) * 0.8 + exp(-abs(vAge - 0.31) * 14.0) * 0.45), core = 1.0 - smoothstep(0.006, 0.022, min(d, fork * 1.6)), glow = exp(-d * 15.0) * 0.5; float a = max(core, glow) * flick * smoothstep(1.0, 0.9, y); if (a < 0.01) discard;
        gl_FragColor = vec4(mix(vec3(0.40, 0.33, 1.0), vec3(1.5, 1.45, 2.2), core * 0.55), a * uA); }` })); bolt.frustumCulled = false; bolt.visible = false; bolt.renderOrder = 6; scene.add(bolt);
  const mark = new THREE.Mesh(new THREE.InstancedBufferGeometry().copy(quad), new THREE.ShaderMaterial({ uniforms: ltU, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 at; uniform float uT, uZ; varying vec2 vP; varying float vAge; ${LAP} void main() { vP = vec2(position.x * 2.0, position.y * 2.0 - 1.0); vAge = uT - at.z; float s = (vAge < 0.5 ? 0.16 : 0.032) * uZ; vec3 p = vec3(lap(at.x) + vP.x * s, 0.0042, at.y - vP.y * s); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); if (vAge < 0.0 || vAge > 90.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `uniform float uA; varying vec2 vP; varying float vAge; void main() { float r = length(vP), a = vAge < 0.5 ? exp(-r * 3.0) * exp(-vAge * 6.0) : (1.0 - smoothstep(0.6, 1.0, r)) * (1.0 - vAge / 90.0) * 0.75; if (a < 0.01) discard; gl_FragColor = vec4(0.40, 0.33, 1.0, a * uA); }` })); mark.geometry.setAttribute('at', lp); mark.geometry.instanceCount = LN; mark.frustumCulled = false; mark.visible = false; mark.renderOrder = 2; scene.add(mark);
  let lat0 = 0, li = 0, struck = 0; const DELAY = 78000, seen = new Set();
  function takeLight(j) { for (const f of j.f) { const k = f.join(); if (seen.has(k)) continue; seen.add(k); const at = f[2] + DELAY; if (at < Date.now() - 1500) { if (f[2] > Date.now() - 170000) SK.light.push([f, Date.now() + Math.random() * 1500]); continue; } SK.light.push([f, at]); } SK.light.sort((a, b) => a[1] - b[1]); if (seen.size > 9000) { const a = [...seen].slice(-4000); seen.clear(); a.forEach((x) => seen.add(x)); } SK.lightN = j.f.length; }
  function strike(f, now) { const [x, z] = hzW(f[0], f[1]); lp.array.set([x, z, now, (f[0] * 7.13 + f[1] * 3.7) % 10], li * 4); li = (li + 1) % LN; struck++; lp.needsUpdate = true; mark.geometry.attributes.at.needsUpdate = true; }

  // ---- rough air: the areas in the forecast nearest to now, the warnings, and a small mark at each pilot's report
  const TC = ['#5aa27c', '#c9a227', '#e0881c', '#d9482b', '#b3202a'];
  const tFill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uX, uA: { value: 0 }, uT: { value: 0 }, uZ: { value: 1 } },
    vertexShader: `attribute float mid; varying vec3 vC; varying vec2 vP; ${LAP} void main() { vC = color; vP = position.xz; vec3 p = position; p.x += lap(mid) - mid; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uA, uT, uZ; varying vec3 vC; varying vec2 vP; void main() { vec2 p = vP / uZ; float w = sin(p.y * 26.0 + sin(p.x * 9.0 + uT * 1.4) * 1.5), l = smoothstep(0.55, 0.95, w); gl_FragColor = vec4(vC, uA * (0.08 + 0.30 * l)); }` }));
  const tLine = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ vertexColors: true, transparent: true, depthWrite: false, uniforms: { uX, uA: { value: 0 } }, vertexShader: `attribute float mid; varying vec3 vC; ${LAP} void main() { vC = color; vec3 p = position; p.x += lap(mid) - mid; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uA; varying vec3 vC; void main() { gl_FragColor = vec4(vC, uA * 0.7);
      #include <colorspace_fragment>
    }` })), PN = 500;
  const rep = new THREE.InstancedMesh((() => { const s = new THREE.Shape(); s.moveTo(-1, -0.62); s.lineTo(0, 0.85); s.lineTo(1, -0.62); s.lineTo(0.62, -0.62); s.lineTo(0, 0.28); s.lineTo(-0.62, -0.62); s.closePath(); return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); })(), new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false, side: THREE.DoubleSide }), PN); rep.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PN * 3), 3);
  for (const m of [tFill, tLine, rep]) { m.frustumCulled = false; m.visible = false; m.renderOrder = 1; scene.add(m); }
  const _c = new THREE.Color(), _m = new THREE.Matrix4();
  function areasNow() { const T = SK.turb; if (!T) return []; const now = Date.now() / 1000; let v = null; for (const a of T.area) if (v == null || Math.abs(a.v - now) < Math.abs(v - now)) v = a.v; return [...T.area.filter((a) => a.v === v), ...T.warn.filter((w) => w.k === 'turb' && w.a <= now && w.e >= now)]; }
  function buildTurb() {
    const fp = [], fc = [], fm = [], lpv = [], lc = [], lm = []; for (const a of areasNow()) { _c.set(TC[a.s] || TC[2]).convertLinearToSRGB(); const L = new THREE.Color(TC[a.s] || TC[2]), pts = []; for (let i = 0; i < a.r.length; i += 2) { let [x, z] = hzW(a.r[i], a.r[i + 1]); if (pts.length) x = pts[pts.length - 1].x + round1(x - pts[pts.length - 1].x); if (pts.length && Math.hypot(pts[pts.length - 1].x - x, pts[pts.length - 1].y + z) < 1e-4) continue; pts.push(new THREE.Vector2(x, -z)); } if (pts.length > 2 && pts[0].distanceTo(pts[pts.length - 1]) < 1e-4) pts.pop(); if (pts.length < 3) continue; const mid = pts.reduce((q, p) => q + p.x, 0) / pts.length; a.w = pts; // (its outline on the map, for the pointer)
      const y = a.k === 'lo' ? 0.0052 : 0.0056; for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) for (const k of t) { fp.push(pts[k].x, y, -pts[k].y); fc.push(_c.r, _c.g, _c.b); fm.push(mid); } for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; lpv.push(p.x, y, -p.y, q.x, y, -q.y); lc.push(L.r, L.g, L.b, L.r, L.g, L.b); lm.push(mid, mid); } }
    for (const [m, p, c, q] of [[tFill, fp, fc, fm], [tLine, lpv, lc, lm]]) { m.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('mid', new THREE.Float32BufferAttribute(q, 1)); m.geometry = g; }
    SK.repW = SK.turb.rep.map((r) => { const [x, z] = hzW(r[0], r[1]); return { x, z, r }; }).sort((a, b) => a.r[4] - b.r[4]).slice(-PN);
  }

  let vA = { light: 0, aurora: 0, turb: 0, sat: 0 }, last = 0;
  function step(dt, now) {
    const live = isLive() && !HZ.hide, e = Math.min(1, dt * 4), on = (k) => live && HZ.on[k]; for (const k in vA) vA[k] += ((on(k) ? 1 : 0) - vA[k]) * e; const zs = 1 / Math.pow(vz(), 0.62), at = view(), wide = 1 - Math.min(1, Math.max(0, (at.Z - 6.4) / 1.8)); uX.value = at.x;
    if (on('sat')) { want('sats', 3 * 3600e3, (b) => { SK.sats = readSats(b); cursor = passes = inBox = 0; sg.setDrawRange(0, 0); }, true); if (SK.sats) { SK.sats.n = Math.min(SK.sats.n, NS); const per = passes ? Math.max(60, Math.ceil(SK.sats.n / (SPAN * 0.8) * Math.min(dt, 0.1))) : coarse ? 500 : 1200; slice(per); sg.setDrawRange(0, passes ? SK.sats.n : cursor); } }
    satM.visible = vA.sat > 0.01 && !!SK.sats; if (satM.visible) { satU.uT.value = Date.now() / 1000 - T0; satU.uA.value = vA.sat; satU.uPx.value = Math.min(26, Math.max(2.4, 4.6 * Math.pow(vz(), 0.55))) * G.pr(); } if (satM.visible) stepBeam(now); else beam.visible = false;
    if (on('aurora')) getAurora(); aur.visible = vA.aurora * wide > 0.01 && !!SK.aurora && SK.aurora.max > 2; // (its cells are a hundred kilometres wide: nothing to see over a city)
    if (aur.visible) { aurU.uT.value = now % 5000; aurU.uA.value = vA.aurora * wide * (0.42 + 0.58 * Math.min(1, Math.max(0, (at.Z - 2.4) / 2.4))); /* (fainter over the whole world, where it lies next to everything else) */ aurU.uMid.value = uX.value; const s = sunAt(Date.now() / 1000); aurU.uSun.value.set(Math.cos(s.lat * R) * Math.cos(s.lon * R), Math.cos(s.lat * R) * Math.sin(s.lon * R), Math.sin(s.lat * R)); }
    if (on('light')) { want('light', 20000, takeLight); const t = Date.now(); while (SK.light.length && SK.light[0][1] <= t) strike(SK.light.shift()[0], now - lat0); }
    bolt.visible = mark.visible = vA.light > 0.01; ltU.uT.value = now - lat0; ltU.uA.value = vA.light; ltU.uZ.value = Math.max(0.12, zs); ltU.uR.value.setFromMatrixColumn(camera.matrixWorld, 0);
    if (on('turb')) { getTurb(); if (now - last > 600) { last = now; if (SK.turb) buildTurb(); } } const tv = vA.turb > 0.01 && !!SK.turb; tFill.visible = tLine.visible = rep.visible = tv;
    if (tv) { tFill.material.uniforms.uA.value = vA.turb; tFill.material.uniforms.uT.value = now; tFill.material.uniforms.uZ.value = Math.max(0.05, zs * 1.6); tLine.material.uniforms.uA.value = vA.turb; let n = 0; const c = rep.instanceColor.array; for (const q of SK.repW || []) { const s = 0.05 * zs * vA.turb; _m.makeScale(s, 1, s).setPosition(lapX(q.x), 0.006, q.z); rep.setMatrixAt(n, _m); _c.set(TC[q.r[4]]); c[n * 3] = _c.r; c[n * 3 + 1] = _c.g; c[n * 3 + 2] = _c.b; n++; } rep.count = n; rep.instanceMatrix.needsUpdate = rep.instanceColor.needsUpdate = true; }
  }
  const NAME = ['Smooth air', 'Light bumps', 'Moderate turbulence', 'Severe turbulence', 'Extreme turbulence'];
  function pick(near, ground) { // near(x, z, y, what) keeps the closest; ground() is the point on the map under the pointer
    if (!isLive()) return null; const ago = (s) => { const m = Math.max(1, Math.round((Date.now() / 1000 - s) / 60)); return m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
    if (HZ.on.turb && SK.repW) for (const q of SK.repW) near(q.x, q.z, 0, () => `${NAME[q.r[4]]}<em>a pilot at ${q.r[2] ? q.r[2].toLocaleString() + ' ft' : 'an unknown height'} · ${ago(q.r[3])}</em>`);
    if (HZ.on.sat && SK.sats && passes) for (let i = 0; i < SK.sats.n; i++) { satPos(i, _s); if (!onScreen(_s.x, _s.y, _s.z)) continue; near(_s.x, _s.z, _s.y, () => `Starlink ${SK.sats.id[i] || ''}<em>${Math.round(_s.y * 0 + A[i * 3 + 1] * KMU)} km up · ${B[i * 4 + 3] ? 'in sunlight' : 'in the Earth’s shadow'}</em>`); }
    return () => { const g = ground(); if (!g) return ''; const hit = HZ.on.turb ? areasNow().filter((a) => { if (!a.w) return false; const P = a.ring || (a.ring = a.w.flatMap((p) => [p.y, p.x])); return inRing(P, -g.z, P[1] + round1(g.x - P[1])); }).sort((a, b) => b.s - a.s)[0] : null; return hit ? `${NAME[hit.s]} forecast<em>${hit.b ? hit.b.toLocaleString() : 'the ground'} to ${hit.h.toLocaleString()} ft</em>` : ''; };
  }
  function note(k) {
    if (!isLive()) return 'live only'; if (SK.err[k === 'sat' ? 'sats' : k]) return 'not loading';
    if (k === 'sat') return SK.sats ? passes ? `${SK.sats.n.toLocaleString()} up, ${SK.over.toLocaleString()} in view` : 'placing them' : 'loading';
    if (k === 'aurora') return SK.aurora ? SK.aurora.max >= 50 ? 'strong tonight' : SK.aurora.max >= 15 ? 'active' : 'faint' : 'loading';
    if (k === 'light') return SK.lightN != null ? `${SK.lightN.toLocaleString()} flashes a minute` : 'loading';
    if (k === 'turb') return SK.turb ? `${SK.turb.rep.filter((r) => r[4] >= 2 && r[3] > Date.now() / 1000 - 7200).length} rough reports in 2 h` : 'loading'; return '';
  }
  return { step, pick, note, state: SK, turb: () => { getTurb(); return SK.turb; }, aurora: () => { getAurora(); return SK.aurora; }, struck: () => struck };
}
