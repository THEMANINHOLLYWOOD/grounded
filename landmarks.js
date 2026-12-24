// landmarks.js: the famous landmarks as paper models, each in its true place (spots.js says where; monuments.js what it looks like). Over a town
// they are drawn larger than they are, to be told apart, and the lesser ones make room for the greater; further in each comes down to its real size
// and stands among the real streets. The shapes are made in the background, each when it is first near, and a few dozen are kept.
//   const L = landmarks({ THREE, G, group, material, coarse, reduce })     group: drawn around G.org (what is close to the ground)
//   L.frame(camera, dt, { on }) every frame, after G.frame · L.extra(Z) their names · L.pick(px, py, camera) -> one of them · L.hop(it) · L.get(id)
//   L.view(it, w, h, el) -> where to look at it from: { x, z, pxu }
import { kmAt, near, placeLL } from './geo.js';
import { SPOTS } from './spots.js';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), out = (t) => 1 - (1 - clamp(t)) ** 3, back = (t) => { t = clamp(t); const c = 1.3; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
export const FROM = 10.2, UP = 12; // the zoom they begin at; how much larger than life one may be
// what is said of one instead of its height
const SAY = { brooklyn: '486 m from tower to tower', goldengate: '1,280 m from tower to tower', harbour: '503 m in a single arch', hollywood: 'letters 14 m tall', menkaure: '61 m tall', moai: '15 statues in a row', stonehenge: '', griffith: '', maracana: '', basil: '', watarun: '', shwedagon: '' };
export const say = (s) => (s.id in SAY ? SAY[s.id] : `${s.h.toLocaleString('en')} m tall · ${Math.round(s.h / 0.3048).toLocaleString('en')} ft`);

// a finished piece, measured: how far it reaches at each height (to be touched), and how far its foot comes toward you (for its name)
export function measure(pos, top, ry, n = 16) {
  const W = new Float32Array(n), D = new Float32Array(n), has = new Uint8Array(n), c = Math.cos(ry), s = Math.sin(ry); let foot = 0;
  for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2], b = clamp(Math.floor(y / top * n), 0, n - 1); has[b] = 1; if (Math.abs(x) > W[b]) W[b] = Math.abs(x); if (Math.abs(z) > D[b]) D[b] = Math.abs(z); if (y < top * 0.3) foot = Math.max(foot, z * c - x * s); }
  for (let b = 0, a = -1; b < n; b++) if (has[b]) { for (let k = a + 1; k < b; k++) { const t = a < 0 ? 1 : (k - a) / (b - a); W[k] = a < 0 ? W[b] : W[a] + (W[b] - W[a]) * t; D[k] = a < 0 ? D[b] : D[a] + (D[b] - D[a]) * t; } a = b; } // (a straight wall has corners only at its foot and its top)
  return { W, D, foot };
}

const LOAD = () => Promise.all([import('./monuments.js'), import('./papercraft.js')]);
export default function landmarks({ THREE, G, group, material, coarse = false, reduce = false, load = LOAD, rest = 5000 }) {
  const BIG = (coarse ? 44 : 52), LESS = [0, 1, 0.9, 0.8], KEEP = coarse ? 18 : 32, L = { meshes: [], born: null };
  const list = Object.entries(SPOTS).map(([id, [name, place, when, lat, lon, az, h, w, rank]]) => { const [x, y] = placeLL(lat, lon); return { id, name, place, when, lat, lon, h, w, rank, x, z: -y, mu: 1 / (kmAt(lat) * 1000), ry: (90 - az) * Math.PI / 180, size: Math.max(h, 0.7 * w), big: BIG * LESS[rank], on: false, t: 0, wait: 0, hop: 9, S: 1, X: x, m: null, shape: null, seen: 0, no: false, sx: 0, sy: 0, px: 0, ref: { x, y: 0, z: -y } }; }).sort((a, b) => a.rank - b.rank || b.size - a.size), by = Object.fromEntries(list.map((s) => [s.id, s]));
  // ------------------------------------------------------------------------------------------------ their shapes
  const shape = (d) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(d.col, 4, true)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, d.top / 2, 0), Math.hypot(d.wide / 2, d.top / 2)); return g; };
  const body = (d) => { const q = new THREE.Mesh(shape(d), material); q.castShadow = q.receiveShadow = true; q.visible = false; q.renderOrder = 7.5; group.add(q); return q; }; // (after the lines of the metro, which show faintly through ordinary houses: not through these. For that the material says it is transparent)
  L.meshes.push(body({ pos: new Float32Array(9), nor: new Int8Array(12), col: new Uint8Array(12), top: 1, wide: 1 })); // (never seen: with it the shaders are ready before the first of them is)
  let W = null, busy = '', line = [], clock = 0, look = 0, any = false, tired = 0;
  const got = (d) => { const s = by[d.key]; if (busy === d.key) busy = ''; if (!s || s.m) return next(); if (!d.pos) { s.no = true; console.warn('landmark', d.key, d.why); return next(); } s.m = body(d); s.shape = measure(d.pos, d.top, s.ry); s.shape.top = d.top; s.seen = clock; if (L.born) L.born(s.m); next(); };
  // without a worker they are made on the page; and when the shapes' own files did not come through (a tunnel, a lift), a new worker asks again a little later
  const here = (key) => load().then(([{ MODELS }, { kit }]) => { const k = kit(); try { MODELS[key](k); got({ key, ...k.done() }); } catch (e) { got({ key, why: e.message }); } }, () => { W = null; busy = ''; tired = performance.now() + rest; });
  function next() {
    if (busy || !line.length || performance.now() < tired) return; busy = line.shift();
    if (W === null) { try { const w = W = new Worker('/monuments.js', { type: 'module' }); w.onmessage = (e) => got(e.data); w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); if (W !== w) return; w.terminate(); W = false; if (busy) here(busy); }; } catch { W = false; } }
    if (W) W.postMessage(busy); else here(busy);
  }
  const let1 = (s) => { if (s.m) { group.remove(s.m); s.m.geometry.dispose(); if (L.gone) L.gone(s.m); s.m = s.shape = null; } };
  // ------------------------------------------------------------------------------------------------ which of them are seen
  const R = new THREE.Vector3(), U = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  function choose(camera, on) {
    const w2 = innerWidth / 2, h2 = innerHeight / 2, pxu = G.pxu, seen = []; any = false; line = []; R.set(1, 0, 0).applyQuaternion(camera.quaternion); U.set(0, 1, 0).applyQuaternion(camera.quaternion); clock++;
    for (const s of list) {
      const X = near(s.x, G.x), dx = X - G.x, dz = s.z + G.y, px = s.size * s.mu * pxu, want = Math.max(px, Math.min(s.big, px * UP)), k = want / px * s.mu * pxu, r = s.w * 0.62 * k + 60, sx = (dx * R.x + dz * R.z) * pxu, sy = (dx * U.x + dz * U.z) * pxu;
      let ok = on && !s.no && want > (s.on ? 20 : 24) && Math.abs(sx) < w2 + r && sy < h2 + r && sy + s.h * k * U.y > -h2 - r;
      if (ok && want > px * 1.04) for (const q of seen) if (Math.hypot(sx - q.sx, sy - q.sy) < (want + Math.min(q.px, 90)) * (s.on ? 0.36 : 0.48)) { ok = false; break; }
      if (ok) { s.sx = sx; s.sy = sy; s.px = want; seen.push(s); s.seen = clock; any = true; if (!s.on) s.wait = reduce ? 0 : 0.05 + 0.3 * clamp((sx / w2 + 1) / 2); if (!s.m) line.push(s); }
      s.on = ok;
    }
    line = line.sort((a, b) => a.rank - b.rank || Math.hypot(a.sx, a.sy) - Math.hypot(b.sx, b.sy)).map((s) => s.id).filter((k) => k !== busy); next();
    const kept = list.filter((s) => s.m); if (kept.length > KEEP) for (const s of kept.filter((q) => !q.on && q.t <= 0).sort((a, b) => a.seen - b.seen).slice(0, kept.length - KEEP)) let1(s);
  }
  // ------------------------------------------------------------------------------------------------ every frame
  L.frame = (camera, dt, { on = true } = {}) => {
    if (!G.ready) return; const now = on && G.Z > FROM; look -= dt; if (look < 0 || (!now && any)) { if (now || any) choose(camera, now); look = 0.22; } dt = Math.min(dt, 0.1);
    for (const s of list) { const m = s.m; if (!m) continue; if (!s.on && s.t <= 0) { m.visible = false; continue; }
      if (reduce) s.t = s.on ? 1 : 0; else if (!s.on) s.t = Math.max(0, s.t - dt / 0.3); else if (s.wait > 0) s.wait -= dt; else s.t = Math.min(1, s.t + dt / 0.95);
      const px = s.size * s.mu * G.pxu, k = s.mu * (s.S = clamp(s.big / px, 1, UP)); s.hop += dt; const j = s.hop < 1.2 && !reduce ? Math.sin(s.hop * 15) * Math.exp(-s.hop * 4.6) * 0.1 : 0, a = k * out(s.t * 1.8) * (1 - j * 0.5), b = k * Math.max(0.001, back(s.t)) * (1 + j);
      s.X = near(s.x, G.x); m.visible = s.t > 0; m.position.set(s.X - G.org.x, 0, s.z - G.org.z); m.rotation.y = s.ry; m.scale.set(a, b, a); s.ref.x = s.X; s.ref.z = s.z + Math.min(s.shape.foot, 260) * k; }
  };
  // ------------------------------------------------------------------------------------------------ to read, to touch
  L.extra = (Z) => { const o = []; for (const s of list) if (s.on && s.m && s.t > 0.5 && (Z > 11.3 + s.rank * 0.4 || s === L.hot)) o.push({ k: 'spot', s: s.name, x: s.ref.x, z: s.ref.z, p: s === L.hot ? 0 : 1.5 + s.rank * 2, dy: 9, id: s, ref: s.ref }); return o; };
  // where they stand on the screen, for the names to keep clear of: [{ x0, y0, x1, y1, parts: four boxes from the foot to the top }]
  L.boxes = () => { const o = [], w2 = innerWidth / 2, h2 = innerHeight / 2, el = -U.z || 0.76, n = 16; for (const s of list) { if (!s.on || !s.m || s.t < 0.3) continue; const k = s.mu * s.S * G.pxu, dx = s.X - G.x, dz = s.z + G.y, x = w2 + (dx * R.x + dz * R.z) * G.pxu, y = h2 - (dx * U.x + dz * U.z) * G.pxu, c = Math.abs(Math.cos(s.ry)), q = Math.abs(Math.sin(s.ry)), { W: w, D: d, top } = s.shape, parts = [];
      for (let i = 0; i < 4; i++) { let a = 0, b = 0; for (let j = i * n / 4; j < (i + 1) * n / 4; j++) { a = Math.max(a, w[j] * c + d[j] * q); b = Math.max(b, w[j] * q + d[j] * c); } parts.push([x - a * k, y - (i + 1) / 4 * top * k * U.y - b * k * el * 0.7, x + a * k, y - i / 4 * top * k * U.y + b * k * el * 0.7]); }
      o.push({ x0: Math.min(...parts.map((p) => p[0])), y0: Math.min(...parts.map((p) => p[1])), x1: Math.max(...parts.map((p) => p[2])), y1: Math.max(...parts.map((p) => p[3])), parts }); } return o; };
  L.pick = (px, py, camera) => {
    A.set(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2, -1).unproject(camera); B.set(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2, 1).unproject(camera).sub(A); if (B.y > -1e-9) return null; let hit = null, far = Infinity;
    for (const s of list) { if (!s.on || !s.m || s.t < 0.4) continue; const k = s.mu * s.S, pad = (coarse ? 11 : 4) / G.pxu / k, c = Math.cos(s.ry), n = Math.sin(s.ry), { W: w, D: d, top } = s.shape;
      for (let i = w.length - 1; i >= 0; i--) { const f = ((i + 0.5) / w.length * top * k - A.y) / B.y, x = (A.x + B.x * f - s.X) / k, z = (A.z + B.z * f - s.z) / k; if (Math.abs(x * c - z * n) < w[i] + pad && Math.abs(x * n + z * c) < d[i] + pad) { if (f < far) { far = f; hit = s; } break; } } }
    return hit;
  };
  L.hop = (s) => { if (s) s.hop = 0; }; L.hot = null; L.get = (id) => by[id] || null; L.list = list;
  // all of it in view, standing a little above the middle when a card lies under it
  L.view = (s, w, h, el, low = 0) => { const tall = s.h * Math.cos(el), pxm = Math.min(h * 0.46 / Math.max(tall, s.w * 0.8), w * 0.6 / s.w), pxu = pxm / s.mu; return { x: s.x, z: s.z - s.h * 0.5 * s.mu * Math.cos(el) / Math.sin(el) + low / pxu / Math.sin(el), pxu }; };
  L.stats = () => ({ made: list.filter((s) => s.m).map((s) => s.id), on: list.filter((s) => s.on).map((s) => s.id), worker: W === null ? 'not asked' : !!W, line: line.length, tri: list.reduce((n, s) => n + (s.m && s.m.visible ? s.m.geometry.attributes.position.count / 3 : 0), 0) });
  return L;
}
