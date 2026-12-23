// Grounded: the Earth, cut from paper. Mountains and sea floor are stacked sheets, each one casting a small shadow on the one below;
// the coast is raised over the sea; light falls from the upper left; night is a cooler shade that moves with the real sun. It is drawn on
// the graphics chip through the same lens as everything else (globe.js), so it turns, leans, zooms and unrolls into the flat map with
// whatever is drawn on top. Heights come from /d/w/relief.webp (tools/relief.mjs), coasts from world.json, borders from the open map.
import { tile } from './mvt.js';
const D = Math.PI / 180, TAU = Math.PI * 2;
// the lens of globe.js, for the graphics chip: a place (radians, and how far above the ground, in Earth radii) -> clip space
export const LENS = `uniform vec3 uE, uN, uF; uniform vec4 uPos; uniform vec4 uMap; uniform vec2 uWH; uniform float uM;
vec3 ball(float lat, float lon) { float c = cos(lat); return vec3(c * cos(lon), c * sin(lon), sin(lat)); }
float merc(float lat) { lat = clamp(lat, -1.4660766, 1.4660766); return log(tan(0.7853982 + lat * 0.5)); }
// uPos: px, py, x, y · uMap: lon, my, R, S · turn: which copy of the flat map
vec3 lensPx(float lat, float lon, float up, float turn) { vec3 q = ball(lat, lon) * (1.0 + up); float z = dot(q, uF), u = dot(q, uE), v = dot(q, uN), h = u * u + v * v; vec2 g = uPos.xy + vec2(u, -v) * uMap.z; if (uM <= 0.0) return vec3(g, z);
  float s = z < 0.0 && h < 1.0 ? 1.0 / max(sqrt(h), 1e-4) : 1.0; g = uPos.xy + vec2(u, -v) * s * uMap.z; float o = lon - uMap.x; o -= floor(o / 6.2831853 + 0.5) * 6.2831853; vec2 f = vec2(uPos.z + (o + turn * 6.2831853) * uMap.w, uPos.w - (merc(lat) - uMap.y) * uMap.w - up * uMap.z * 0.62); return vec3(mix(g, f, uM), mix(z, 1.0, uM)); }
vec4 clipOf(vec3 p, float lift) { return vec4(p.x / uWH.x * 2.0 - 1.0, 1.0 - p.y / uWH.y * 2.0, clamp(-p.z * 0.45 - lift, -0.999, 0.999), 1.0); }
// east, north and up at a place, as directions on the screen
mat3 lay(float lat, float lon) { vec3 u = ball(lat, lon), e = vec3(-sin(lon), cos(lon), 0.0), n = cross(u, e); mat3 g = mat3(dot(e, uE), dot(e, uN), dot(e, uF), dot(n, uE), dot(n, uN), dot(n, uF), dot(u, uE), dot(u, uN), dot(u, uF)); return uM <= 0.0 ? g : mat3(mix(g[0], vec3(1.0, 0.0, 0.0), uM), mix(g[1], vec3(0.0, 1.0, 0.0), uM), mix(g[2], vec3(0.0, 0.0, 1.0), uM)); }
`;
export const lensUniforms = (THREE) => ({ uE: { value: new THREE.Vector3() }, uN: { value: new THREE.Vector3() }, uF: { value: new THREE.Vector3() }, uPos: { value: new THREE.Vector4() }, uMap: { value: new THREE.Vector4() }, uWH: { value: new THREE.Vector2() }, uM: { value: 0 } });
export function setLens(U, L, W, H) { U.uE.value.set(...L.e); U.uN.value.set(...L.n); U.uF.value.set(...L.f); U.uPos.value.set(L.px, L.py, L.x, L.y); U.uMap.value.set(L.lon, L.my, L.R, L.S); U.uWH.value.set(W, H); U.uM.value = L.m; }
// where the sun stands overhead at a moment: latitude and longitude in radians (good to a fraction of a degree)
export function sunOver(ms) { const d = ms / 864e5 - 10957.5, g = (357.529 + 0.98560028 * d) * D, q = 280.459 + 0.98564736 * d, l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D, e = 23.439 * D, dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), gm = (280.46061837 + 360.98564736629 * d) * D; let lon = ra - gm; lon -= Math.round(lon / TAU) * TAU; return [dec, lon]; }

const FS = `precision highp float; varying vec2 vAt; varying float vZ; uniform sampler2D tH, tL; uniform float uRise, uHave, uPx, uNight, uLines, uDpr; uniform vec3 uSun;
float ht(vec2 u) { return texture2D(tH, vec2(u.x, clamp(u.y, 0.034, 0.966))).r * 255.0; }
vec2 at(vec2 p) { return vec2(p.y / 6.2831853 + 0.5, p.x / 3.1415927 + 0.5); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
void main() { vec2 u = at(vAt); float lat = vAt.x, c = max(0.06, cos(lat)); mat3 B = lay(lat, vAt.y);
  // how big a pixel is here, in texture steps, kept steady across the seam at 180 degrees
  vec2 du = dFdx(u), dv = dFdy(u); if (abs(du.x) > 0.5) du.x -= sign(du.x); if (abs(dv.x) > 0.5) dv.x -= sign(dv.x);
  vec4 M = textureGrad(tL, u, du, dv); float w = max(0.02, (abs(dFdx(M.r)) + abs(dFdy(M.r))) * 0.8), land = smoothstep(0.5 - w, 0.5 + w, M.r);
  vec3 L = normalize(vec3(-0.52, 0.62, 0.6)); vec2 s = vec2(1.0 / 2048.0, 1.0 / 1024.0) * 1.0; float h = ht(u), hx = ht(u + vec2(s.x, 0.0)) - ht(u - vec2(s.x, 0.0)), hy = ht(u + vec2(0.0, s.y)) - ht(u - vec2(0.0, s.y)); vec2 g = vec2(hx / c, hy) * uHave;
  // light, in the plane of the sheet: which way it comes from here (east, north)
  vec2 lp = vec2(dot(B[0], L), dot(B[1], L)); float ll = length(lp); vec2 ld = ll > 1e-3 ? lp / ll : vec2(-0.7, 0.7);
  float t = clamp((h - 96.0) / 159.0, 0.0, 1.0), d = clamp((95.0 - h) / 95.0, 0.0, 1.0), ice = smoothstep(-1.02, -1.12, lat) + smoothstep(1.03, 1.12, lat) * step(0.42, t);
  // the sheets
  float v = land > 0.5 ? t * 8.0 : (1.0 - d) * 6.0, fw = max(1e-4, length(vec2(dFdx(v), dFdy(v)))), f = fract(v), up = smoothstep(1.0, 0.25, fw) * uHave; vec2 gd = length(g) > 1e-3 ? normalize(g) : vec2(0.0);
  float facing = dot(gd, ld); // a step that rises toward the light throws its shadow down at us
  float below = (1.0 - f) / fw / uDpr, above = f / fw / uDpr, shade = exp(-below * 0.36) * (0.45 + 0.55 * smoothstep(-0.2, 0.9, facing)), lip = exp(-above * above * 1.4);
  vec3 paperC = mix(vec3(0.905, 0.898, 0.868), vec3(0.985, 0.982, 0.972), smoothstep(0.0, 0.85, floor(v) / 8.0 + 0.10)), seaC = mix(vec3(0.735, 0.825, 0.89), vec3(0.905, 0.945, 0.965), clamp((floor(v) + 0.5) / 5.6, 0.0, 1.0));
  paperC = mix(paperC, vec3(0.985, 0.99, 1.0), clamp(ice, 0.0, 1.0)); vec3 col = mix(mix(vec3(0.89, 0.93, 0.955), seaC, uHave), mix(vec3(0.93, 0.925, 0.90), paperC, uHave), land);
  col *= 1.0 - up * shade * mix(0.12, 0.26, land); col += up * lip * mix(0.03, 0.045, land);
  // relief between the sheets
  vec3 n = normalize(vec3(-g * (land > 0.5 ? 0.020 : 0.007) * uRise, 1.0)), N = normalize(B * n); float up0 = max(0.0, dot(normalize(B[2]), L)), li = max(0.0, dot(N, L)); col *= clamp(1.0 + (li - up0) * mix(0.32, 0.62, land), 0.62, 1.16);
  // the coast: raised, with a white cut edge and a shadow on the water
  float q = uPx * uDpr; vec2 o = vec2(ld.x / c / 6.2831853, ld.y / 3.1415927) * q; float sh = 0.0; for (int i = 1; i <= 6; i++) sh += textureGrad(tL, u + o * float(i) * 1.15, du * 1.6, dv * 1.6).r * (1.0 - float(i) * 0.12); col *= 1.0 - (1.0 - land) * min(1.0, sh * 0.24) * 0.30;
  float edge = 1.0 - smoothstep(0.0, 1.0, abs(M.r - 0.5) / (w * 1.5)); col = mix(col, vec3(1.0), edge * 0.62);
  col = mix(col, vec3(1.0), clamp(M.b * 1.25, 0.0, 1.0) * land * 0.85 * uLines); // borders
  vec2 gr = abs(fract(vec2(lat, vAt.y) / 0.2617994 - 0.5) - 0.5) / max(vec2(1e-5), vec2(abs(dFdx(lat)) + abs(dFdy(lat)), (abs(du.x) + abs(dv.x)) * 6.2831853) / 0.2617994); col = mix(col, vec3(1.0), (1.0 - land) * (1.0 - smoothstep(0.3 * uDpr, 1.1 * uDpr, min(gr.x, gr.y))) * 0.34);
  // paper grain, and a sheen on the sea
  col *= 1.0 + (noise(u * vec2(2600.0, 1300.0)) - 0.5) * 0.030 + (noise(u * vec2(700.0, 350.0)) - 0.5) * 0.018; vec3 Hv = normalize(L + vec3(0.0, 0.0, 1.0)); float spec = pow(max(0.0, dot(normalize(B[2] + vec3(noise(u * 900.0) - 0.5, noise(u * 900.0 + 7.0) - 0.5, 0.0) * 0.05), Hv)), 60.0) * (1.0 - uM); col += (1.0 - land) * spec * 0.16;
  // the ball itself: rounder toward its edge, with air around the rim
  float rim = 1.0 - clamp(vZ, 0.0, 1.0), ball0 = 1.0 - uM; col *= mix(1.0, 0.80 + 0.26 * max(0.0, dot(normalize(B[2]), L)) , ball0); col = mix(col, vec3(0.86, 0.93, 1.0), ball0 * pow(rim, 3.2) * 0.62);
  float day = dot(ball(lat, vAt.y), uSun), dark = smoothstep(0.12, -0.24, day) * uNight; col = mix(col, col * vec3(0.70, 0.725, 0.79), dark); col += vec3(0.10, 0.045, 0.0) * uNight * exp(-pow((day + 0.02) / 0.07, 2.0)) * 0.45;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0); }`;

export class Earth {
  // `redraw` is called when the relief or the borders have arrived
  constructor(THREE, { coarse = false, canvas = document.createElement('canvas'), redraw = () => {}, relief = '/d/w/relief.webp' } = {}) {
    this.T = THREE; this.canvas = canvas; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }); r.setPixelRatio(1); r.setClearColor(0xffffff, 1); r.autoClear = false; this.w = this.h = 0; this.redraw = redraw; this.lost = false; canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; redraw(); });
    const X = coarse ? 300 : 480, Y = X / 2, g = new THREE.InstancedBufferGeometry(), a = new Float32Array((X + 1) * (Y + 1) * 3), ix = new Uint32Array(X * Y * 6); let k = 0; for (let y = 0; y <= Y; y++) for (let x = 0; x <= X; x++) a.set([(y / Y - 0.5) * Math.PI * 0.99999, (x / X - 0.5) * TAU, 0], (y * (X + 1) + x) * 3); for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) { const i = y * (X + 1) + x; ix.set([i, i + 1, i + X + 1, i + 1, i + X + 2, i + X + 1], k); k += 6; }
    g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.setAttribute('turn', new THREE.InstancedBufferAttribute(new Float32Array([0, -1, 1]), 1)); this.step = TAU / X;
    const grey = (v) => { const t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1); t.needsUpdate = true; return t; };
    this.U = { ...lensUniforms(THREE), tH: { value: grey(100) }, tL: { value: grey(0) }, uRise: { value: 1 }, uHave: { value: 0 }, uPx: { value: 0 }, uNight: { value: 1 }, uLines: { value: 1 }, uDpr: { value: 1 }, uSun: { value: new THREE.Vector3(0, 0, 1) }, uL0: { value: 0 }, uLift: { value: 0.016 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.U, side: THREE.DoubleSide, vertexShader: LENS + `attribute float turn; uniform float uL0, uLift, uHave; uniform sampler2D tH; varying vec2 vAt; varying float vZ;
      void main() { float lat = position.x, a = position.y, lon = uL0 + a; vec2 u = vec2(lon / 6.2831853 + 0.5, clamp(lat / 3.1415927 + 0.5, 0.034, 0.966)); float h = texture2D(tH, u).r * 255.0, up = pow(clamp((h - 96.0) / 159.0, 0.0, 1.0), 1.6) * uLift * uHave; vec3 q = lensPx(lat, lon, up, 0.0); if (uM > 0.0) { // (the grid's own edge is the edge of the map, so no triangle runs across it)
          vec2 f = vec2(uPos.z + (a + uL0 - uMap.x + turn * 6.2831853) * uMap.w, uPos.w - (merc(lat) - uMap.y) * uMap.w - up * uMap.z * 0.62); vec3 b = ball(lat, lon) * (1.0 + up); float z = dot(b, uF), x = dot(b, uE), y = dot(b, uN), r2 = x * x + y * y, s = z < 0.0 && r2 < 1.0 ? 1.0 / max(sqrt(r2), 1e-4) : 1.0; q = vec3(mix(uPos.xy + vec2(x, -y) * s * uMap.z, f, uM), mix(z, 1.0, uM) + (turn == 0.0 ? 0.0 : -0.5 * (1.0 - uM))); }
        vAt = vec2(lat, lon); vZ = dot(ball(lat, lon), uF); gl_Position = clipOf(q, 0.0); if (turn != 0.0 && uM < 0.9) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`, fragmentShader: LENS + FS })); this.mesh.frustumCulled = false; g.instanceCount = 1;
    // the air around the ball and its shadow on the page
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.U, depthTest: false, depthWrite: false, transparent: true, vertexShader: 'varying vec2 vP; void main() { vP = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 vP; uniform vec4 uPos, uMap; uniform vec2 uWH; uniform float uM; void main() { vec2 p = vec2(vP.x, 1.0 - vP.y) * uWH - uPos.xy; float R = uMap.z, r = length(p) / R, k = max(0.0, 1.0 - uM * 2.5); if (k <= 0.0 || r < 0.996) discard; float air = exp(-max(0.0, r - 1.0) * 17.0) * 0.55, s = length((p - vec2(R * 0.05, R * 1.16)) / vec2(R * 0.80, R * 0.105)), sh = exp(-s * s * 1.7) * 0.20; vec3 c = mix(vec3(0.30, 0.34, 0.42), vec3(0.70, 0.84, 1.0), air / (air + sh + 1e-4)); gl_FragColor = vec4(c, max(air, sh) * k); }` })); this.halo.frustumCulled = false; this.halo.renderOrder = -5;
    this.scene = new THREE.Scene(); this.scene.add(this.halo, this.mesh); this.cam = new THREE.Camera(); this.coarse = coarse; this.rise = 0;
    fetch(relief).then((q) => (q.ok ? q.blob() : Promise.reject(q.status))).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' })).then((b) => { const t = new THREE.Texture(b); t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; this.U.tH.value = t; this.got = performance.now(); redraw(); }).catch(() => { /* flat sheets, no relief */ });
  }
  // coasts (world.json) and, when they come, borders, as one picture: red is land, blue is a line
  land(world) {
    const T = this.T, cap = this.r.capabilities.maxTextureSize, W = Math.min(cap, this.coarse ? 4096 : 8192), H = W / 2, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), k = W / 3600; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#f00'; g.beginPath();
    const path = (q) => { let x = q[0], y = q[1]; g.moveTo((x + 1800) * k, (900 - y) * k); for (let i = 2; i < q.length; i += 2) { x += q[i]; y += q[i + 1]; g.lineTo((x + 1800) * k, (900 - y) * k); } }; for (const q of world.land) { path(q); g.closePath(); } g.fill('nonzero');
    g.globalCompositeOperation = 'lighter'; g.strokeStyle = '#00007a'; g.lineWidth = Math.max(1, W / 5200); g.lineJoin = 'round'; g.beginPath(); for (const q of world.states || []) path(q); g.stroke();
    const t = new T.CanvasTexture(c); t.colorSpace = T.NoColorSpace; t.wrapS = T.RepeatWrapping; t.anisotropy = this.coarse ? 2 : 8; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; this.U.tL.value = t; this.ready = performance.now(); this.redraw();
    // borders between countries
    const Z = 2, N = 1 << Z, jobs = []; for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) jobs.push(tile(Z, x, y, ['boundary']).then((q) => [x, y, q]).catch(() => null));
    Promise.all(jobs).then((L) => { g.strokeStyle = '#0000ff'; g.lineWidth = Math.max(1.4, W / 3400); g.beginPath(); for (const q of L) { if (!q) continue; const [tx, ty, o] = q; for (const f of o.boundary || []) { if (f.p.admin_level !== 2 || f.p.maritime) continue; for (const r of f.g) { let was = null; for (let i = 0; i < r.length; i += 2) { const u = (tx + r[i]) / N, m = (ty + r[i + 1]) / N, la = Math.atan(Math.sinh(Math.PI * (1 - 2 * m))) / Math.PI, X = u * W, Y = (0.5 - la) * H; if (was !== null) g.lineTo(X, Y); else g.moveTo(X, Y); was = X; } } } } g.stroke(); t.needsUpdate = true; this.redraw(); });
  }
  get settling() { return !!this.got && this.U.uHave.value < 1; }
  // the same onto a 2D canvas W by H points, whatever its scale: the year page, its picture and its video. False if it cannot be drawn
  onto(g, L, W, H, u = 1, o = {}) {
    if (this.lost || !this.ready) return false; const k = g.getTransform().a || 1, cap = this.r.capabilities.maxTextureSize, w = Math.min(cap, Math.round(W * k)), h = Math.min(cap, Math.round(H * k)), q = { ...L, px: L.px * k, py: L.py * k, x: L.x * k, y: L.y * k, R: L.R * k, S: L.S * k };
    if (!this.draw(q, w, h, u * k, o)) return false; g.drawImage(this.canvas, 0, 0, W, H); return true;
  }
  // draw through lens L on a picture W by H; `u` is how many pixels make one point
  draw(L, W, H, u = 1, { night = 1, when = Date.now(), sun = null, clear = true } = {}) {
    if (this.lost) return false; const U = this.U; if (W !== this.w || H !== this.h) { this.r.setSize(W, H, false); this.w = W; this.h = H; } setLens(U, L, W, H); U.uDpr.value = u; U.uPx.value = 1 / (L.m ? L.R + (L.S - L.R) * L.m : L.R); U.uL0.value = Math.round(L.lon / this.step) * this.step; U.uNight.value = night; const [la, lo] = sun || sunOver(when); U.uSun.value.set(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la));
    if (this.got) { const k = Math.min(1, (performance.now() - this.got) / 1400); U.uHave.value = k * k * (3 - 2 * k); } U.uLines.value = Math.min(1, Math.max(0.25, (L.R / Math.min(W, H) - 0.3) * 1.6)); this.mesh.geometry.instanceCount = L.m > 0.9 ? 3 : 1; this.halo.visible = L.m < 0.4; if (clear) this.r.clear(); this.r.render(this.scene, this.cam); return true;
  }
}
