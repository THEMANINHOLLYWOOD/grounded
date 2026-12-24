// Grounded: the weather that lies on the map. Rain and snow over the whole world in one cool ink, from the weather radars and satellites
// (/api/hazards?k=rain), with the sharper picture of the American radars over the lower 48 states; and the hurricanes, typhoons and cyclones, as small
// paper wheels that turn the way their wind does, the way they came behind them. All of it follows the clock of the page: live it is now, in the past
// it is what the radars and satellites saw at that hour. The first part is plain arithmetic, so the tests can run it.
import { placeLL } from './geo.js';

// ---- the world's picture as it arrives: when the satellites' hour began, when the radars looked (unix seconds, 0: not in it), then a byte a pixel, on the
// map's own projection: 16 pixels to a unit of the map, from its row row0
export function open(buf) { const v = new DataView(buf), w = v.getUint16(8, true), h = v.getUint16(10, true); if (buf.byteLength !== 16 + w * h || w !== 2048) throw new Error('an unusual rain picture'); return { sat: v.getUint32(0, true), radar: v.getUint32(4, true), w, h, row0: v.getUint16(12, true), px: new Uint8Array(buf, 16) }; }
// ---- the American picture covers a box; what counts of it is what its radars can see. 0 to 255, soft at the edge, from the south west corner
export const US = [-126, -65, 23, 50];
const REACH = [-126, 49.3, -95, 49.4, -89.5, 48.9, -84.5, 47.6, -82.3, 46, -78, 45.2, -75, 46, -71, 46.6, -68.5, 48.2, -66, 46, -66.2, 43.4, -68.5, 41, -71.2, 39.4, -73.6, 37, -73.8, 34.6, -76.4, 32.4, -79.2, 30.4, -78.6, 27.4, -79.2, 24, -82.8, 23.6, -84, 26, -85.6, 27.8, -88, 28.2, -92, 27.8, -95.3, 26.8, -96.2, 24.8, -98.6, 24.9, -100.6, 26.8, -102.6, 28, -104.6, 28.4, -106.9, 30.4, -111, 30.2, -114.6, 31.2, -118.2, 31.8, -121.8, 33.4, -124, 36.4, -125.7, 40, -125.9, 44];
export function reach(w = 122, h = 54) {
  const out = new Uint8Array(w * h), P = REACH, n = P.length; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = US[0] + (US[1] - US[0]) * (i + 0.5) / w, y = US[2] + (US[3] - US[2]) * (j + 0.5) / h; let inside = false, d = 9;
    for (let a = 0, b = n - 2; a < n; b = a, a += 2) { const x0 = P[b], y0 = P[b + 1], ex = P[a] - x0, ey = P[a + 1] - y0; if ((P[a + 1] > y) !== (y0 > y) && x < ex * (y - y0) / ey + x0) inside = !inside; const u = Math.max(0, Math.min(1, ((x - x0) * ex + (y - y0) * ey) / (ex * ex + ey * ey))); d = Math.min(d, Math.hypot((x - x0 - ex * u) * 0.78, y - y0 - ey * u)); }
    const k = inside ? Math.min(1, d / 1.3) : 0; out[j * w + i] = Math.round(255 * k * k * (3 - 2 * k)); } return out;
}
// ---- where a storm is at t (unix seconds), between two of its fixes [t, lat, lon, knots]; null: not there yet, or long gone
export function whereAt(P, t) {
  const a = P[0], b = P[P.length - 1]; if (t <= a[0]) return t > a[0] - 21600 ? { lat: a[1], lon: a[2], kn: a[3], old: 0, i: 0 } : null; if (t >= b[0]) return t < b[0] + 108000 ? { lat: b[1], lon: b[2], kn: b[3], old: t - b[0], i: P.length - 1 } : null;
  let i = 1; while (P[i][0] < t) i++; const p = P[i - 1], q = P[i], u = (t - p[0]) / (q[0] - p[0]); let d = q[2] - p[2]; d -= 360 * Math.round(d / 360); return { lat: p[1] + (q[1] - p[1]) * u, lon: p[2] + d * u, kn: Math.round(p[3] + (q[3] - p[3]) * u), old: 0, i: i - 1 };
}
// ---- the outline of the wheel: a body, two arms that trail, a hole for the eye. Turning clockwise, as south of the equator
export function wheel(n = 14) {
  const at = (r, a) => [r * Math.cos(a), r * Math.sin(a)], out = [], B = 0.5; for (const base of [0, -Math.PI]) { for (let i = 0; i <= n; i++) { const u = i / n; out.push(at(1 - (1 - B) * Math.pow(u, 0.72), base - u * 0.92 * Math.PI)); } for (let i = 1; i < 6; i++) out.push(at(B, base - (0.92 + 0.36 * i / 6) * Math.PI)); for (let i = 0; i < 8; i++) { const u = 1 - i / 8; out.push(at(1 - (1 - B) * Math.pow(u, 1.25), base - Math.PI - u * 0.28 * Math.PI)); } } return out;
}

const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// o: what the page has: THREE, scene, HZ (which layers are on), near(x) (the copy of a place that is on the screen), here() (the middle of the view, x),
// wide() (half of what the view spans), zoom(), px() (a pixel, in units), now() (the clock, unix seconds), live(), small(), card (paper), land (its colour), say (a time)
export default function weather({ THREE, scene, HZ, near, here, wide, zoom, px, now: clock, live, small, card, land, reduce, coarse, say, ago, esc, changed = () => {} }) {
  // ---- rain
  const byte = (w, h, d) => { const t = new THREE.DataTexture(d, w, h, THREE.RedFormat); t.colorSpace = THREE.NoColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const none = byte(1, 1, new Uint8Array(1)), blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true; const [ux] = placeLL(0, US[0]), [vx] = placeLL(0, US[1]);
  const U = { wA: { value: none }, wB: { value: none }, uA: { value: blank }, uB: { value: blank }, uM: { value: byte(122, 54, reach()) }, wMix: { value: 1 }, uMix: { value: 1 }, uCut: { value: 0 }, op: { value: 0 }, fine: { value: 0 }, at: { value: 0 }, rows: { value: new THREE.Vector2(364, 1090) } };
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3)); geo.setIndex([0, 1, 2, 2, 1, 3]);
  const lay = (row0, h) => { const p = geo.attributes.position, y0 = 64 - row0 / 16, y1 = 64 - (row0 + h) / 16; [[-128, y1], [128, y1], [-128, y0], [128, y0]].forEach(([x, y], i) => p.setXYZ(i, x, 0.0015, -y)); p.needsUpdate = true; U.rows.value.set(row0, h); }; lay(364, 1090);
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: 'uniform float at; varying vec2 vP; void main(){ vP = vec2(position.x + at, -position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', // (its place on the map, not in the scene: that has its origin elsewhere close up)
    fragmentShader: `uniform sampler2D wA, wB, uA, uB, uM; uniform float wMix, uMix, uCut, op, fine; uniform vec2 rows; varying vec2 vP;
      // close up, sixteen pixels of the picture make one of these (a B-spline, in four looks), so no pixel shows
      vec4 cubic(float v){ vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v, s = n * n * n; float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x; return vec4(x, y, z, 6.0 - x - y - z) / 6.0; }
      float world(sampler2D t, vec2 uv){ if (fine < 0.5) return texture2D(t, uv).r; vec2 size = vec2(2048.0, rows.y), p = uv * size - 0.5, f = fract(p); p -= f; vec4 x = cubic(f.x), y = cubic(f.y), c = p.xxyy + vec2(-0.5, 1.5).xyxy, s = vec4(x.xz + x.yw, y.xz + y.yw), o = (c + vec4(x.yw, y.yw) / s) / size.xxyy; vec2 g = vec2(s.x / (s.x + s.y), s.z / (s.z + s.w));
        return mix(mix(texture2D(t, o.yw).r, texture2D(t, o.xw).r, g.x), mix(texture2D(t, o.yz).r, texture2D(t, o.xz).r, g.x), g.y); }
      // the American picture is in the colours of its radars: cyan and blue light, green moderate, yellow to red heavy, magenta hail
      float echo(vec4 c){ if (c.a < 0.1) return -1.0; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), d = mx - mn; if (mx < 0.08) return -1.0;
        float h = 0.0; if (d > 0.0) { if (mx == c.r) h = mod((c.g - c.b) / d, 6.0); else if (mx == c.g) h = (c.b - c.r) / d + 2.0; else h = (c.r - c.g) / d + 4.0; } h *= 60.0;
        if (h > 270.0) return 1.0; if (h > 150.0) return 0.12; return clamp(0.25 + (130.0 - h) / 130.0 * 0.7, 0.2, 0.95); }
      void main(){ vec2 w = vec2(vP.x / 128.0 + 0.5, ((64.0 - vP.y) * 16.0 - rows.x) / rows.y); float s = world(wB, w); if (wMix < 1.0) s = mix(world(wA, w), s, wMix); float on = smoothstep(0.012, 0.07, s);
        if (uCut > 0.0) { float x = vP.x - 128.0 * floor(vP.x / 128.0 + 0.5); vec2 q = vec2((x - ${ux.toFixed(5)}) / ${(vx - ux).toFixed(5)}, (degrees(atan(sinh(vP.y * ${(Math.PI / 64).toFixed(9)}))) - ${US[2].toFixed(1)}) / ${(US[3] - US[2]).toFixed(1)});
          if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { float m = texture2D(uM, q).r * uCut; if (m > 0.0) { float b = echo(texture2D(uB, q)), e = b < 0.0 ? 0.0 : 1.0; b = max(b, 0.0); if (uMix < 1.0) { float a = echo(texture2D(uA, q)); b = mix(max(a, 0.0), b, uMix); e = mix(a < 0.0 ? 0.0 : 1.0, e, uMix); } s = mix(s, b, m); on = mix(on, e, m); } } }
        if (on < 0.01) discard; gl_FragColor = vec4(mix(vec3(0.62, 0.72, 0.88), vec3(0.13, 0.25, 0.55), s), on * op * (0.22 + 0.6 * s)); }` }));
  mesh.frustumCulled = false; mesh.renderOrder = 0; mesh.visible = false; scene.add(mesh);
  const W = { key: null, seen: null, since: 0, busy: false, retry: 0, got: 0, fade: 0, t: 0, radar: 0 }, A = { key: -1, busy: false, miss: new Map(), fade: 0, on: 0 }, loader = new THREE.TextureLoader(), secs = () => performance.now() / 1000;
  function rainFrame(now, dt, t, isLive) {
    const want = HZ.on.radar && !HZ.hide, Z = zoom(), late = W.key == null || (!isLive && Math.abs(t - W.t - 1800) > 9000); // (a picture of another time of day is not shown)
    U.op.value += ((want && !late ? 1 - smooth(6.8, 8.6, Z) : 0) - U.op.value) * Math.min(1, dt * 4); mesh.visible = U.op.value > 0.01; /* its pixels are kilometres wide: over streets it would only be a stain */ if (!want) return;
    U.at.value = mesh.position.x = here(); U.fine.value = Z > 2.4 ? 1 : 0; U.wMix.value = Math.min(1, (now - W.fade) / 0.7); U.uMix.value = Math.min(1, (now - A.fade) / 0.7); if (Z > 9 && W.key != null) return;
    // the world: live every ten minutes; in the past each hour has its picture, asked for when the clock has stopped rushing through them
    const key = isLive ? 'now' : Math.floor(t / 3600); if (key !== W.seen) { W.seen = key; W.since = now; }
    if (!W.busy && now > W.retry && now - W.fade > 0.8 && t < Date.now() / 1000 + 600 && (key !== W.key ? isLive || now - W.since > 0.25 : isLive && Date.now() - W.got > 6e5)) { W.busy = true;
      fetch('/api/hazards?k=rain' + (isLive ? '' : '&h=' + key)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).then((b) => { const p = open(b), old = U.wA.value; let tex = old; if (old === none || old.image.height !== p.h) { if (old !== none) old.dispose(); tex = byte(p.w, p.h, p.px); tex.wrapS = THREE.RepeatWrapping; } else tex.image.data = p.px; tex.needsUpdate = true;
        U.wA.value = U.wB.value; U.wB.value = tex; lay(p.row0, p.h); const from = W.key == null; W.fade = from ? -9 : secs(); W.key = key; W.t = p.sat || p.radar - 1800; W.radar = p.radar; W.got = Date.now(); if (isLive && Date.now() / 1000 - (p.radar || p.sat + 3600) > 1700) W.got -= 57e4; // (an old copy: the new one is being made, look again in half a minute)
        HZ.err.radar = false; HZ.shown.radar = isLive ? 'now' : say(key * 3600); changed(); }).catch(() => { W.retry = secs() + 30; HZ.err.radar = W.key == null; changed(); }).finally(() => { W.busy = false; }); }
    // the American one, when it is in the view and close enough to tell the difference: live the last finished five minutes, in the past every fifteen
    const mid = (ux + vx) / 2, seen = Z > 1 && Math.abs(near(mid) - here()) < wide() + (vx - ux) / 2, k = isLive ? Math.floor((Date.now() / 1000 - 300) / 300) * 300 : Math.floor(t / 900) * 900; A.on += ((A.key > 0 && seen && Math.abs(t - A.key) < 3600 ? 1 : 0) - A.on) * Math.min(1, dt * 3); U.uCut.value = A.on < 0.004 ? 0 : A.on * smooth(1, 2.2, Z);
    if (!seen || k === A.key || A.busy || (A.miss.get(k) || 0) > now || t > Date.now() / 1000 + 600) return; A.busy = true;
    loader.load('/api/hazards?k=radar&t=' + k, (tex) => { tex.colorSpace = THREE.NoColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; const old = U.uA.value; U.uA.value = U.uB.value; U.uB.value = tex; if (old !== blank && old !== U.uA.value) old.dispose(); A.fade = secs(); A.key = k; A.busy = false; }, undefined, () => { A.busy = false; if (A.miss.size > 200) A.miss.clear(); A.miss.set(k, secs() + 30); });
  }

  // ---- storms
  const N = 16, DOTS = 640, INK = new THREE.Color('#3b55a6'), DEEP = new THREE.Color('#1f3270'), col = new THREE.Color(), M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P3 = new THREE.Vector3(), S3 = new THREE.Vector3();
  const paper = (south) => { const pts = wheel().map(([x, y]) => new THREE.Vector2(x, south ? y : -y)); if (!south) pts.reverse(); const s = new THREE.Shape(pts), eye = new THREE.Path(); eye.absarc(0, 0, 0.19, 0, Math.PI * 2, true); s.holes.push(eye); const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false, curveSegments: 20 }); g.rotateX(-Math.PI / 2); return g; };
  const color = (m, n) => { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; scene.add(m); return m; };
  const mat = card({ color: 0xffffff }), wheels = [false, true].map((south) => { const m = color(new THREE.InstancedMesh(paper(south), mat, N), N); m.castShadow = true; m.renderOrder = 2; return m; });
  const dots = color(new THREE.InstancedMesh((() => { const g = new THREE.CircleGeometry(1, 14); g.rotateX(-Math.PI / 2); return g; })(), new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false }), DOTS), DOTS); dots.renderOrder = 1;
  const T = { list: null, key: null, busy: false, retry: 0, got: 0, seen: null, since: 0, vis: [], turn: 0 };
  function stormFrame(now, dt, t, isLive) {
    T.vis.length = 0; dots.count = wheels[0].count = wheels[1].count = 0; if (!HZ.on.storm || HZ.hide) { HZ.shown.storm = 0; return; }
    const key = isLive ? 'now' : Math.floor(t / 86400); if (key !== T.seen) { T.seen = key; T.since = now; }
    if (!T.busy && now > T.retry && t < Date.now() / 1000 + 600 && (key !== T.key ? isLive || now - T.since > 0.25 : isLive && Date.now() - T.got > 12e5)) { T.busy = true; const at = isLive ? Date.now() / 1000 : key * 86400 + 43200;
      fetch('/api/hazards?k=storms&t=' + Math.floor(at / 3600) * 3600).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((j) => { T.list = j.s; T.key = key; T.got = Date.now(); HZ.err.storm = false; changed(); }).catch(() => { T.retry = secs() + 15; HZ.err.storm = !T.list; }).finally(() => { T.busy = false; }); }
    if (!T.list) return; if (!reduce) T.turn += Math.min(dt, 0.1) * 0.9; const u = px(), fade = 1 - smooth(8.5, 10, zoom()); if (fade < 0.01) return; let n = 0; const c = dots.instanceColor.array, at = [0, 0];
    for (const [name, P] of T.list) { const w = whereAt(P, t); if (!w) continue; const south = w.lat < 0 ? 1 : 0, m = wheels[south], [x, y] = placeLL(w.lat, w.lon), X = near(x), s = (14 + 0.09 * w.kn) * u * fade; if (at[south] >= N) continue; T.vis.push({ name: name.replace(/^(?:Severe |Super )?Tropical Cyclone /, 'Cyclone '), x, z: -y, s, kn: w.kn, old: w.old, px: s / u });
      Qt.setFromAxisAngle(UP, (south ? -1 : 1) * T.turn * (0.7 + w.kn / 130)); m.setMatrixAt(at[south], M.compose(P3.set(X, 0.004 * small(), -y), Qt, S3.setScalar(s))); m.setColorAt(at[south]++, col.copy(INK).lerp(DEEP, smooth(50, 110, w.kn)));
      // the way it came: a dot for each place it was reported at, every six hours, fainter the longer ago
      for (let i = w.i; i >= 0 && n < DOTS; i--) { const [ft, la, lo, kn] = P[i], a = 1 - (t - ft) / 691200; if (a <= 0) break; const [dx, dy] = placeLL(la, lo), r = (1.5 + 0.016 * kn) * u * fade; if (Math.hypot(near(dx) - X, dy - y) < s * 1.05) continue; dots.setMatrixAt(n, M.makeScale(r, 1, r).setPosition(near(dx), 0.0032 * small(), -dy)); col.copy(land).lerp(INK, 0.25 + 0.6 * a); c[n * 3] = col.r; c[n * 3 + 1] = col.g; c[n * 3 + 2] = col.b; n++; } }
    dots.count = n; dots.instanceMatrix.needsUpdate = dots.instanceColor.needsUpdate = n > 0; wheels.forEach((m, i) => { m.count = at[i]; if (at[i]) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }); HZ.shown.storm = T.vis.length;
  }
  return { meshes: [mesh, ...wheels, dots], U, W, A, T,
    frame(now, dt) { const t = clock(), l = live(); rainFrame(now, dt, t, l); stormFrame(now, dt, t, l); },
    // their names, on the sheet of names (names.js)
    extra(Z) { return Z > 0.8 && Z < 9.5 ? T.vis.map((s) => ({ k: 'storm', s: s.name, x: s.x, z: s.z, p: -40, dy: s.px * 0.9 + 9 })) : []; },
    // what is under the pointer (hit: the page's test, a point and what to say)
    pick(hit) { for (const s of T.vis) for (const [a, b] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) hit(s.x + a * s.s, s.z + b * s.s, 0, () => `${esc(s.name)}<em>${s.kn ? `wind ${Math.round(s.kn * 1.852)} km/h · ${Math.round(s.kn * 1.151)} mph` : 'tropical storm'}${s.old > 5400 ? ' · ' + ago(s.old) : ''}</em>`); },
    note(k) { if (k === 'storm') return T.list ? (T.vis.length ? T.vis.length + (T.vis.length === 1 ? ' storm' : ' storms') : 'none right now') : 'loading'; return W.key == null ? 'loading' : live() ? 'live' : 'as of ' + HZ.shown.radar; } };
}
