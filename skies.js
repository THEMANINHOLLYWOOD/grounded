// skies.js: the air one flies through (fly.js). The light is worked out from what air, haze and ozone do to sunlight, for the hour, the height and how far one can
// see just now; clouds are volumes of drops, as many and as high as the forecast has them; the sea is a spectrum of real waves (water/) for the wind and the swell of
// the moment. Everything asks one sky (skyAt): what is seen, what is mirrored, what lies in the haze.
//   numbers: light as a white sheet of paper throws it back: 1.25 in full sun outside the air. Metres; the eye is near the nought of the scene, `up` metres over the sea.
import { Waves, WAVES_GLSL } from './water/waves.js';
import { seaOf, squares } from './water/spectrum.js';
import { laceTexture } from './water/lace.js';
const { sin, cos, tan, asin, acos, atan2, exp, sqrt, min, max, abs, PI } = Math, RAD = PI / 180, R = 6371000, clamp = (v, a = 0, b = 1) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const AIRB = [5.802e-6, 13.558e-6, 33.1e-6], OZ = [0.650e-6, 1.881e-6, 0.085e-6], HR = 8000, HM = 1300, SUN = 1.25, W = 32, H = 32, STEPS = 16;
// how many times as much air as straight up lies towards a light z degrees from there
const thick = (z) => (z < 91 ? 1 / (cos(z * RAD) + 0.50572 * (96.07995 - z) ** -1.6364) : 38 + (z - 91) * 60);
// what is left of sunlight at the height h, the sun `alt` radians over the level
export function left(h, alt, haze, out = [0, 0, 0]) { const z = 90 - alt / RAD, deep = alt < 0 ? (R + h) * cos(alt) - R : h; if (deep < -2000) return out.fill(0); const m = thick(min(96, z)), dust = min(1, exp(deep / 900)), r = HR * exp(-max(0, h) / HR) * m, d = HM * exp(-max(0, h) / HM) * m, o = 15000 * min(m, 12); for (let k = 0; k < 3; k++) out[k] = dust * exp(-AIRB[k] * r - haze * 1.1 * d - OZ[k] * o); return out; }
// Where the moon stands (to about half a degree) and how much of it is lit
export function moon(lat, lon, ms) { const n = ms / 864e5 - 10957.5, L = (218.316 + 13.176396 * n) * RAD, a = (134.963 + 13.064993 * n) * RAD, f = (93.272 + 13.22935 * n) * RAD, l = L + 6.289 * RAD * sin(a), b = 5.128 * RAD * sin(f), e = 23.439 * RAD, ra = atan2(sin(l) * cos(e) - tan(b) * sin(e), cos(l)), dec = asin(sin(b) * cos(e) + cos(b) * sin(e) * sin(l)), h = ((18.697374558 + 24.06570982441908 * n) * 15 + lon) * RAD - ra, p = lat * RAD, alt = asin(sin(p) * sin(dec) + cos(p) * cos(dec) * cos(h)), az = atan2(-sin(h), tan(dec) * cos(p) - sin(p) * cos(h)), s = (280.46 + 0.9856474 * n) * RAD; return { alt: alt / RAD, az: ((az / RAD) % 360 + 360) % 360, lit: (1 - cos(l - s)) / 2 }; }

export const SKY = `
  uniform sampler2D skyMap; uniform vec3 sun, sunLight, skyLight, moonDir, hazeR; uniform float hazeM, up, dip, night, expo, time;
  vec3 skyAt(vec3 d) { float el = asin(clamp(d.y, -1.0, 1.0)), v = sqrt(clamp((el + dip) / (1.5708 + dip), 0.0, 1.0)); vec2 a = d.xz / max(length(d.xz), 1e-5), b = sun.xz / max(length(sun.xz), 1e-5); return texture2D(skyMap, vec2(acos(clamp(dot(a, b), -1.0, 1.0)) / 3.14159265 * 0.96875 + 0.015625, v * 0.96875 + 0.015625)).rgb; }
  float along(float y, float d, float H) { float a = exp(-max(up, 0.0) / H), b = exp(-max(up + y, 0.0) / H); return abs(y) < 1.0 ? d * a : d * (a - b) * H / y; }
  // (the ground bends away: the air is as thick as the height over the ground there says. And from high up the eye sees through the blue, as it does out of a real window)
  vec3 through(vec3 p) { float d = length(p), y = p.y + dot(p.xz, p.xz) / 12742000.0, k = mix(1.0, 0.34, smoothstep(1500.0, 8000.0, up)); return exp(-hazeR * k * along(y, d, 8000.0) - hazeM * along(y, d, 1300.0)); }
  // far off, the land goes over into just that sky it ends at, which from high up lies under the level of the eye
  vec3 air(vec3 c, vec3 p) { vec3 t = through(p); float d = length(p), far = smoothstep(0.25, 0.95, d / max(dip * 6371000.0, 20000.0)), e = mix(0.006, 0.003 - dip, far); vec3 a = skyAt(normalize(vec3(p.xz, 0.0).xzy + vec3(0.0, max(p.y, d * e), 0.0))); a = mix(a, vec3(dot(a, vec3(0.30, 0.55, 0.15))) * mix(0.62, 1.0, far), 0.45 * (1.0 - far) * smoothstep(1500.0, 8000.0, up)) * mix(1.0, mix(0.72, 1.0, far), smoothstep(1500.0, 8000.0, up)); return c * t * mix(1.0, 1.22, smoothstep(3000.0, 9000.0, up)) + a * (1.0 - t); }`;
// where the clouds are: `at` in metres along the ground, from the forecast's grid and one pattern in which every value is as common as every other
export const COVER = `
  uniform sampler2D lace, grid; uniform vec4 cloudAt, layer; uniform vec2 gridAt;
  vec4 forecast(vec2 p) { return texture2D(grid, (p + gridAt) / 200000.0 + 0.5); }
  float patchy(vec2 q) { return texture2D(lace, q / 31000.0).g * 0.62 + texture2D(lace, q.yx / 9300.0 + 0.37).g * 0.38; }
  float share(float v, float c) { return smoothstep(1.0 - c - 0.10, 1.0 - c + 0.16, mix(v, 0.5 + (v - 0.5) * 1.35, 1.0)) * smoothstep(0.0, 0.06, c); }
  float shade(vec3 p) { float h = max(0.0, layer.x + 250.0 - up - p.y); vec2 q = p.xz + sun.xz / max(sun.y, 0.12) * h; float c = share(patchy(q + cloudAt.xy), forecast(q).r), hi = up + p.y > layer.y ? 0.0 : c; float m = up + p.y > layer.z ? 0.0 : forecast(q).g; return (1.0 - 0.86 * hi) * (1.0 - 0.55 * m) * (1.0 - 0.25 * forecast(q).b); }
  float grey(vec3 p) { vec4 f = forecast(p.xz); return clamp(f.r * step(up + p.y, layer.y) + 0.6 * f.g * step(up + p.y, layer.z), 0.0, 1.0); }`;
// What the light does to something matt there. c: its colour as a photograph shows it
export const LIT = `
  vec3 real(vec3 c) { return c * c * (0.35 + 0.65 * c); }
  vec3 lit(vec3 c, vec3 n, vec3 p, float relief) { float s = shade(p), g = grey(p), f = max(0.0, mix(sun.y, dot(n, sun), relief)); return c * (sunLight * f * s + skyLight * (0.75 + 0.25 * n.y) * mix(1.0, 0.8, g) + sunLight * sun.y * (1.0 - s) * 0.30); }`;
const TONE = `
  vec3 shown(vec3 c) { c *= expo; c = max(vec3(0.0), c); vec3 a = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); return pow(a, vec3(1.0 / 2.2)); }`;
export const hash = `float dice(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;

// The sea, for the ground's shader: wet, how near the shore (0 far out, 1 at it), the colour that comes up out of it
export const seaGLSL = (waves) => `
  ${WAVES_GLSL(waves)}
  uniform vec2 seaWay, seaAt; uniform float seaHigh, seaBreaks, rain;
  vec3 seaLook(vec3 p, vec3 body, float near, float calm, float surf) {
    vec3 v = -normalize(p); float far = length(p), s = shade(p), g = grey(p); vec2 at = p.xz + seaAt, across = vec2(-seaWay.y, seaWay.x), u = vec2(dot(at, seaWay), dot(at, across));
    float gust = texture2D(lace, (u - time * vec2(5.5, 0.6)) / vec2(830.0, 610.0)).g, lane = texture2D(lace, (u - time * vec2(0.7, 0.0)) / vec2(520.0, 74.0) + 0.71).g, blow = 1.0 + 0.7 * (gust - 0.5) + 0.5 * (lane - 0.5);
    vec2 m = vec2(0.0), rough = waveRest * blow * blow * calm; float white = 0.0;
    for (int j = 0; j < ${waves.count}; j++) { float k = (j == 0 ? 1.0 : j == 1 ? mix(1.0, blow, 0.45) : blow) * calm * (j == 0 ? 1.0 - 0.5 * near : 1.0); vec4 w = waveSlopeAt(u, j); m += k * w.xy; rough += k * k * max(w.zw - w.xy * w.xy, vec2(0.0)); if (j < ${waves.count - 1}) white += k * k * waveFoamAt(u, j); }
    float r = max(0.5 * (rough.x + rough.y) + 0.004 * rain, 1e-4); vec2 lean = -(m.x * seaWay + m.y * across);
    // of the faces of a rough sea one sees those that lean this way: far off it mirrors the sky from some way up, and never like a sheet of metal
    vec2 to = v.xz / max(length(v.xz), 1e-4); float steep = v.y / max(length(v.xz), 1e-4), wide = sqrt(r), x = (steep + dot(lean, to)) / wide, mid = x >= 0.0 ? inversesqrt(x * x + 0.6366) : 1.0 / (0.798 - 0.307 * x) - x; vec2 l = lean + to * wide * max(mid, 0.12 - x);
    vec3 n = normalize(vec3(l.x, 1.0, l.y)), q = reflect(-v, n); q.y = abs(q.y); float c = clamp(dot(n, v), 0.0, 1.0), F = 0.02 + 0.98 * pow(1.0 - c, 5.0);
    vec3 sky = skyAt(q), under = (skyLight * 0.55 + sunLight * 0.10) * mix(1.0, 0.65, g); sky = mix(sky, under, clamp(g * 1.1 * smoothstep(0.0, 0.10, q.y), 0.0, 0.92));
    vec3 day = sunLight * max(sun.y, 0.0) * s + skyLight; vec3 light = body * day * (1.0 - F) + sky * F;
    // the sun's path
    vec3 h = normalize(sun + v); if (h.y > 0.0 && sun.y > 0.0) { vec2 z = h.xz / h.y - lean; float hx = max(0.5 * (x + sqrt(x * x + 0.6366)) * wide * length(v.xz), 0.012), P = exp(-0.5 * dot(z, z) / r) / (6.2832 * r); float path = P * (0.02 + 0.98 * pow(1.0 - clamp(dot(h, sun), 0.0, 1.0), 5.0)) / (4.0 * hx * h.y * h.y * h.y * h.y) * s; light += sunLight * 3.14159 * min(path, 24.0); }
    // light through the tops of the waves
    float crest = clamp(length(m) * 2.2 - 0.12, 0.0, 1.0) * (1.0 - smoothstep(500.0, 2600.0, far)); light += vec3(0.010, 0.060, 0.052) * crest * day * calm;
    // surf: rows that run up the beach and break, and the white they leave
    if (surf > 0.0 && near > 0.02) { float e = texture2D(lace, at / 190.0).g, wave = near * 5.2 - time * 0.115 + e * 1.3, f = fract(wave), row = smoothstep(0.72, 0.98, f) * (1.0 - smoothstep(0.98, 1.0, f)) + 0.45 * smoothstep(0.55, 0.0, f); white += surf * row * smoothstep(0.16, 0.44, near) * (0.55 + 0.9 * texture2D(lace, at / 77.0).g) + surf * 0.7 * smoothstep(0.50, 0.56, near); light += surf * vec3(0.02, 0.075, 0.07) * smoothstep(0.05, 0.5, near) * day; }
    if (white > 0.004) { float sm = clamp(log2(max(length(dFdx(u)), length(dFdy(u))) * 60.0) * 0.2, 0.0, 1.0), web = mix(texture2D(lace, u / 7.3).r, texture2D(lace, u / vec2(13.0, 11.0) + 0.4).a, 0.4) * 0.7 + 0.3 * texture2D(lace, u / 41.0).r, cover = 1.0 - exp(-1.6 * white), lies = smoothstep(1.0 - cover - 0.1 - 0.5 * sm, 1.0 - cover + 0.16 + 0.5 * sm, web * 0.8 + 0.1); light = mix(light, 0.78 * day * (0.8 + 0.3 * web), clamp(lies * min(1.0, 0.35 + 1.2 * white), 0.0, 0.94)); }
    return light;
  }`;

const PASS = 'varying vec2 vS; void main() { vS = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export class Skies {
  // noise: 64 x 64 x 64 x 4 numbers out of the worker (heaps, and three sizes of puffs), or null as long as it is not there
  constructor(THREE, renderer, { low = false } = {}) {
    Object.assign(this, { THREE, renderer, low, scale: low ? 0.34 : 0.5, steps: low ? 60 : 104, fine: 1, turn: 0, was: null, row: 0, base: 1500, top: 2400, haze: 2e-5, rough: null });
    const half = (w, h, d) => { const t = new THREE.DataTexture(new Uint16Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    this.map = half(W, H); this.lace = laceTexture(low ? 2 : 6); this.grid = new THREE.DataTexture(new Uint8Array(7 * 7 * 4), 7, 7, THREE.RGBAFormat); this.grid.minFilter = this.grid.magFilter = THREE.LinearFilter; this.grid.needsUpdate = true;
    const n = new THREE.Data3DTexture(new Uint8Array(4).fill(128), 1, 1, 1); n.format = THREE.RGBAFormat; n.wrapS = n.wrapT = n.wrapR = THREE.RepeatWrapping; n.minFilter = THREE.LinearMipmapLinearFilter; n.magFilter = THREE.LinearFilter; n.needsUpdate = true; this.noise = n;
    const v3 = () => ({ value: new THREE.Vector3() }), f = (v = 0) => ({ value: v });
    this.U = { skyMap: { value: this.map }, sun: v3(), sunLight: v3(), skyLight: v3(), moonDir: v3(), hazeR: { value: new THREE.Vector3(...AIRB) }, hazeM: f(2e-5), up: f(1000), dip: f(0.01), night: f(0), expo: f(1), time: f(0), lace: { value: this.lace }, grid: { value: this.grid }, cloudAt: { value: new THREE.Vector4() }, layer: { value: new THREE.Vector4(1500, 2400, 4300, 9800) }, gridAt: { value: new THREE.Vector2() }, seaWay: { value: new THREE.Vector2(1, 0) }, seaAt: { value: new THREE.Vector2() }, seaHigh: f(1), seaBreaks: f(1), rain: f(0) };
    this.work = new Float32Array(W * H * 3); this.sums = [0, 0, 0]; this.S = [1, 1, 1]; this.A = [0.2, 0.25, 0.3]; this.sunAlt = 0.7; this.lamp = 1; this.sea = null;
    const T = THREE, tri = new T.BufferGeometry(); tri.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.flat = new T.Mesh(tri); this.flat.frustumCulled = false; this.one = new T.Scene(); this.one.add(this.flat); this.eye = new T.Camera();
    const mat = (frag, u) => new T.ShaderMaterial({ vertexShader: PASS, fragmentShader: 'precision highp sampler3D;\n' + frag, uniforms: { ...this.U, ...u }, depthTest: false, depthWrite: false });
    this.cu = { depth: { value: null }, noise: { value: n }, before: { value: null }, beforeD: { value: null }, inv: { value: new T.Matrix4() }, prev: { value: new T.Matrix4() }, moved: v3(), near: f(1), farP: f(1e5), turn: f(0), keepIt: f(0), eye: v3(), px: { value: new T.Vector2() } };
    this.cloudMat = mat(`uniform sampler2D depth, before, beforeD; uniform sampler3D noise; uniform mat4 inv, prev; uniform vec3 moved, eye; uniform float near, farP, turn, keepIt; uniform vec2 px; varying vec2 vS; layout(location = 1) out highp vec4 outD;
      ${SKY}${COVER}${hash}
      float grain = 0.0, open = 0.0; vec4 nz(vec3 q, float s) { return textureLod(noise, q, max(0.0, grain - s)); }
      float remap(float v, float a, float b) { return (v - a) / (b - a); }
      // how thick it is: p.y over the sea, p.xz from the eye
      float cloud(vec3 p, bool fine) {
        vec4 f = forecast(p.xz); vec2 g = p.xz + cloudAt.xy; float d = 0.0; if (fine) open = 1.0;
        if (p.y > layer.x && p.y < layer.y && f.r > 0.01) { float h = (p.y - layer.x) / (layer.y - layer.x), cv = share(patchy(g), f.r); if (cv > 0.0) { if (fine) open = 0.0; float grad = smoothstep(0.0, 0.10, h) * smoothstep(0.30 + 0.75 * cv, 0.10 + 0.45 * cv, h); vec3 q = vec3(g.x, p.y, g.y); vec4 n = nz(q / vec3(3900.0, 2300.0, 3900.0), 5.9); d = clamp(remap((n.r * 0.72 + n.g * 0.28) * grad, 1.0 - cv * 0.68, 1.0), 0.0, 1.0); if (fine && d > 0.0) { vec4 e = nz(q / 640.0 + 0.3, 3.3); float er = mix(e.b, 1.0 - e.b, clamp(h * 4.0, 0.0, 1.0)); d = clamp(d - er * 0.34 * (1.0 - d), 0.0, 1.0); } d *= 1.0 + 0.8 * f.a; } }
        else if (p.y > layer.z && p.y < layer.z + 650.0 && f.g > 0.02) { float h = (p.y - layer.z) / 650.0; vec2 a = p.xz + cloudAt.zw; float v = patchy(a.yx * 0.7 + 5000.0) * 0.55 + texture2D(lace, a / 5200.0).r * 0.45, cv = share(v, f.g); if (cv > 0.0) { if (fine) open = 0.0; vec4 n = nz(vec3(a.x, p.y, a.y) / vec3(1500.0, 1100.0, 1500.0), 4.5); d = 0.38 * clamp(cv * sin(3.14159 * h) - n.g * 0.55 * (1.0 - 0.6 * cv), 0.0, 1.0); } }
        return d;
      }
      float hg(float m, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * m, 1.5) * 0.25; }
      float ice(vec2 p) { vec4 f = forecast(p); vec2 a = p + cloudAt.zw; mat2 r = mat2(0.8, 0.6, -0.6, 0.8); a = r * a; float s = texture2D(lace, a / vec2(140000.0, 38000.0)).a * 0.5 + texture2D(lace, a / vec2(43000.0, 13000.0) + 0.3).g * 0.5; return smoothstep(1.0 - f.b * 0.9 - 0.12, 1.25 - f.b * 0.5, s) * smoothstep(0.0, 0.1, f.b) * 0.55; }
      void main() {
        vec4 a = inv * vec4(vS * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(a.xyz / a.w - eye); float z = texture2D(depth, vS).r, lies = 1e9; if (z < 1.0) { float n = z * 2.0 - 1.0; vec4 c = inv * vec4(vS * 2.0 - 1.0, n, 1.0); lies = length(c.xyz / c.w - eye); }
        float y0 = up + eye.y, jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + turn * 0.61803399), mu = dot(d, sun);
        float ph = mix(hg(mu, 0.62), hg(mu, -0.18), 0.34), phM = mix(hg(mu, 0.25), 0.25, 0.5) ; vec3 col = vec3(0.0), amb = skyLight; float tr = 1.0, mean = 0.0, sum = 0.0;
        // the high ice: a thin sheet, near end or far end of the ray
        float ti = (layer.w - y0) / (abs(d.y) < 1e-4 ? 1e-4 : d.y); ti = ti > 0.0 ? ti * (1.0 - clamp(ti / 1.9e7 / max(abs(d.y), 0.02), 0.0, 0.5)) : -1.0; float il = ti > 0.0 && ti < min(lies, 2.6e5) ? ice(d.xz * ti + eye.xz) * smoothstep(2.6e5, 9e4, ti) : 0.0; vec3 ic = air((sunLight * (0.35 + 1.3 * hg(mu, 0.5)) + amb) * 0.8, d * max(ti, 1.0));
        if (il > 0.0 && y0 > layer.w) { col += ic * il; tr *= 1.0 - il; }
        float lo = layer.x, hi = max(layer.y, layer.z + 650.0), t = 0.0, end = min(lies, 1.1e5);
        // (the Earth falls away under a ray: y = y0 + t dy + t^2 / 2R)
        if (y0 < lo) t = d.y > 0.0 || y0 > 0.0 ? (-d.y + sqrt(max(d.y * d.y + 2.0 * (lo - y0) / 6371000.0, 0.0))) * 6371000.0 : 1e9; if (y0 > hi) { float q = d.y * d.y - 2.0 * (y0 - hi) / 6371000.0; t = d.y < 0.0 && q > 0.0 ? (-d.y - sqrt(q)) * 6371000.0 : 1e9; }
        float grow = ${low ? '0.046' : '0.030'}; t += jit * max(${low ? '45.0' : '28.0'}, t * grow); float leap = 0.0; int calm = 0;
        for (int i = 0; i < ${this.steps}; i++) {
          if (t > end || tr < 0.012) break; float dt = max(${low ? '45.0' : '28.0'}, t * grow), y = y0 + t * d.y + t * t / 12742000.0; if ((y > hi && d.y > 0.0) || (y < lo && d.y < 0.0)) break;
          if (y > layer.y && y < layer.z && abs(d.y) > 0.01) { float jump = (d.y > 0.0 ? layer.z - y : y - layer.y) / abs(d.y); if (jump > dt * 1.5) { t += jump; continue; } }
          grain = log2(t * 0.0030 + 0.001); vec3 p = vec3(d.x * t + eye.x, y, d.z * t + eye.z); float den = cloud(p, true);
          // (a stride has come down inside a cloud: back, and on in short steps, or its edge would lie in rows)
          if (open < 0.5 && leap > 0.0) { t -= leap; leap = 0.0; calm = 4; continue; } if (calm > 0) { calm--; open = 0.0; }
          if (den > 0.002) { float od = 0.0, l = ${low ? '90.0' : '60.0'}; vec3 q = p; for (int k = 0; k < ${low ? 3 : 4}; k++) { q += sun * l; od += cloud(q, false) * l; l *= 1.9; } od *= 0.042; float ex = den * 0.042, h = clamp((y - layer.x) / (layer.y - layer.x), 0.0, 1.0);
            float ms = exp(-od) * ph * 2.1 + exp(-od * 0.30) * phM * 1.35 + exp(-od * 0.08) * 0.10, pow1 = 1.0 - exp(-den * 7.0); vec3 L = sunLight * 1.75 * ms * mix(0.45, 1.0, pow1) + amb * (0.55 + 0.75 * h) * mix(1.0, 0.75, den) + sunLight * 0.05; vec3 wh = through(d * t); L = L * wh + skyAt(normalize(vec3(d.x, max(d.y, 0.006), d.z))) * (1.0 - wh);
            float s = exp(-ex * dt), w = tr * (1.0 - s); col += L * w; mean += t * w; sum += w; tr *= s; }
          leap = dt * 2.0 * open; t += dt + leap;
        }
        if (il > 0.0 && y0 <= layer.w) { col += tr * ic * il; tr *= 1.0 - il; }
        float dist = sum > 0.01 ? mean / sum : 3e4; vec4 now = vec4(col, tr);
        if (keepIt > 0.0) { vec4 c = prev * vec4(eye + d * dist + moved, 1.0); vec2 s = c.xy / c.w * 0.5 + 0.5; if (c.w > 0.0 && s.x > 0.0 && s.x < 1.0 && s.y > 0.0 && s.y < 1.0) { vec4 o = texture2D(before, s); float od = texture2D(beforeD, s).r; float ld = min(lies, 6.0e4), same = 1.0 - smoothstep(0.1, 0.5, abs(od - ld) / max(min(od, ld), 1.0)); now = mix(now, o, keepIt * same); } }
        if (any(isnan(now))) now = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = now; outD = vec4(min(lies, 6.0e4), 0.0, 0.0, 1.0); /* (a half float ends at 65504) */
      }`, this.cu);
    this.cloudMat.glslVersion = null;
    this.pu = { pic: { value: null }, clouds: { value: null }, inv: this.cu.inv, eye: this.cu.eye };
    this.post = mat(`uniform sampler2D pic, clouds; uniform vec3 eye; varying vec2 vS; ${SKY}${TONE}${hash} void main() { vec2 q = 0.75 / vec2(textureSize(clouds, 0)); vec4 c = 0.28 * texture2D(clouds, vS) + 0.18 * (texture2D(clouds, vS + vec2(q.x, 0.4 * q.y)) + texture2D(clouds, vS - vec2(q.x, 0.4 * q.y)) + texture2D(clouds, vS + vec2(-0.4 * q.x, q.y)) + texture2D(clouds, vS - vec2(-0.4 * q.x, q.y))); vec3 p = texture2D(pic, vS).rgb * c.a + c.rgb; vec3 o = shown(p); gl_FragColor = vec4(o + (dice(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); }`, this.pu);
    this.dome = new T.Mesh(tri, new T.ShaderMaterial({ depthTest: true, depthWrite: false, uniforms: { ...this.U, inv: this.cu.inv, eye: this.cu.eye }, vertexShader: 'varying vec2 vS; void main() { vS = position.xy; gl_Position = vec4(position.xy, 0.9999999, 1.0); }', fragmentShader: `uniform mat4 inv; uniform vec3 eye; varying vec2 vS; ${SKY}${hash}
      void main() { vec4 a = inv * vec4(vS, 1.0, 1.0); vec3 d = normalize(a.xyz / a.w - eye); vec3 c = skyAt(d); float mu = dot(d, sun); c += sunLight * (pow(max(mu, 0.0), 900.0) * 0.5 + smoothstep(0.99994, 0.99997, mu) * 14.0) * step(-dip, d.y);
        if (night > 0.0 && d.y > -dip) { vec3 q = d * 190.0, f = floor(q); float s = dice(f.xy + f.z * 57.0); if (s > 0.985) { vec3 r = fract(q) - 0.5; float w = max(length(fwidth(q)), 0.12); c += night * 0.022 * pow((s - 0.985) / 0.015, 4.0) * smoothstep(w, 0.0, length(r)) * smoothstep(-dip, 0.25, d.y); } float m = dot(d, moonDir); c += night * vec3(0.5, 0.52, 0.55) * (smoothstep(0.99996, 0.99998, m) * 0.6 + pow(max(m, 0.0), 700.0) * 0.012); }
        gl_FragColor = vec4(c, 1.0); }` })); this.dome.frustumCulled = false; this.dome.renderOrder = 5;
  }
  size(w, h) {
    const T = this.THREE; this.w = w; this.h = h; const cw = max(8, Math.round(w * this.scale * this.fine)), ch = max(8, Math.round(h * this.scale * this.fine)); if (this.pic && this.pic.width === w && this.pic.height === h && this.a.width === cw) return;
    if (!this.pic || this.pic.width !== w || this.pic.height !== h) { if (this.pic) { this.pic.depthTexture.dispose(); this.pic.dispose(); } this.pic = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: this.low ? 2 : 4, depthTexture: new T.DepthTexture(w, h, T.UnsignedIntType) }); }
    for (const k of ['a', 'b']) { if (this[k]) this[k].dispose(); this[k] = new T.WebGLRenderTarget(cw, ch, { type: T.HalfFloatType, depthBuffer: false, count: 2 }); for (const t of this[k].textures) { t.minFilter = t.magFilter = T.LinearFilter; } this[k].textures[1].minFilter = this[k].textures[1].magFilter = T.NearestFilter; } this.was = null;
  }
  puffs(data) { const n = this.noise; n.dispose(); n.image = { data, width: 64, height: 64, depth: 64 }; n.generateMipmaps = true; n.needsUpdate = true; }
  // the weather: where = metres of the grid's middle from the eye (east, south); cells = 7 x 7 of [low, middle, high, rain] 0..1, 28.6 km apart
  weather({ cells, base, thick: tall = 900, see = 40000, rain = 0 }) { const p = this.grid.image.data; for (let i = 0; i < 49; i++) for (let k = 0; k < 4; k++) p[i * 4 + k] = 255 * clamp(cells[i][k]); this.grid.needsUpdate = true; this.U.gridAt.value.set(0, 0); this.base = base; this.top = base + tall; this.U.layer.value.set(base, base + tall, max(4200, base + tall + 500), max(9800, base + tall + 2500)); this.haze = clamp(3.0 / clamp(see, 14000, 90000), 2.2e-5, 1.2e-3); this.U.rain.value = rain; this.was = null; }
  // the sea of a wind (metres a second; way: where it blows to, east and south) and of the swell that is running
  blow({ wind = 5, way = [1, 0], swell = 0.6, period = 9, from = null }) {
    const l = Math.hypot(...way) || 1, a = atan2(way[1], way[0]), old = this.sea, s = seaOf({ wind: clamp(wind, 1.2, 24), fetch: 90000, depth: 60, swell: clamp(swell, 0, 6), swellLength: clamp(1.56 * period * period, 30, 260), swellWay: from === null ? 0.5 : from - a, seed: 7 }); this.U.seaWay.value.set(way[0] / l, way[1] / l); this.U.seaHigh.value = s.stands;
    this.sea = new Waves(squares(s, { n: this.low ? 128 : 256, sizes: this.low ? [420, 50, 6.1] : [560, 54, 5.3] }), { ticks: 30, sharp: this.low ? 4 : 8 }); if (old) { for (const [k, v] of Object.entries(this.sea.uniforms)) this.rough[k].value = v.value; old.dispose(); } else this.rough = this.sea.uniforms;
  }
  // the light for a sun (and a moon) there. dir: x east, y up, z south
  light(alt, az, m, y) { const a = alt * RAD, z = az * RAD, u = this.U; this.sunAlt = a; const day = alt > -5; this.day = smooth(-7, 6, alt); u.night.value = 1 - smooth(-14, -5, alt); u.moonDir.value.set(sin(m.az * RAD) * cos(m.alt * RAD), sin(m.alt * RAD), -cos(m.az * RAD) * cos(m.alt * RAD));
    const d = u.sun.value.set(sin(z) * cos(a), sin(a), -cos(z) * cos(a)); left(y, a, this.haze, this.S); this.moonlit = 0; if (!day && m.alt > 3) { d.copy(u.moonDir.value); this.moonlit = 0.012 * m.lit; } u.sunLight.value.set(...this.S.map((s, k) => SUN * s * smooth(-3.5, 0.5, alt) + this.moonlit * [0.75, 0.88, 1.1][k])); this.row = 0; }
  // the picture of the sky, some rows of it at a time (all: the whole of it now)
  paint(y, all) {
    const { work, sunAlt } = this, h0 = max(2, y), dip = acos(R / (R + h0)), hz = this.haze, T = this.THREE, t0 = [0, 0, 0], u = this.U; if (this.row === 0) { this.h0 = h0; this.dip = dip; this.sums.fill(0); }
    const sa = sin(sunAlt), ca = cos(sunAlt), g = 0.76, floor = [0.0012, 0.0019, 0.0038];
    for (let n = all ? H : 3; n > 0 && this.row < H; n--, this.row++) { const v = this.row / (H - 1), el = -this.dip + v * v * (PI / 2 + this.dip), se = sin(el), ce = cos(el), y1 = this.h0; const far = min(9e5, -R * se - y1 * se + sqrt(max(0, ((R + y1) * se) ** 2 + (6e4 + R) ** 2 - (R + y1) ** 2)));
      for (let i = 0; i < W; i++) { const az = i / (W - 1) * PI, mu = se * sa + ce * ca * cos(az), pr = 0.0596831 * (1 + mu * mu), pm = 0.1193662 * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5), L = [0, 0, 0], od = [0, 0, 0]; let s0 = 0;
        for (let k = 0; k < STEPS; k++) { const s1 = far * ((k + 1) / STEPS) ** 2, s = (s0 + s1) / 2, ds = s1 - s0; s0 = s1; const r = sqrt((R + y1) ** 2 + s * s + 2 * (R + y1) * s * se), h = max(0, r - R), up = ((R + y1) * sa + s * mu) / r, dr = exp(-h / HR), dm = exp(-h / HM) * hz, oz = max(0, 1 - abs(h - 25000) / 15000); left(h, asin(clamp(up, -1, 1)), hz, t0);
          for (let c = 0; c < 3; c++) { const b = AIRB[c] * dr, e = (b + dm * 1.1 + OZ[c] * oz) * ds, tr = exp(-od[c] - e / 2); L[c] += tr * ds * PI * SUN * ((b * pr + dm * pm) * t0[c] + (b + dm) * 0.0796 * 0.55 * (0.7 * t0[c] + 0.3 * max(this.S[c], t0[c]) * smooth(-0.14, 0.1, sunAlt))); od[c] += e; } }
        const o = (this.row * W + i) * 3; for (let c = 0; c < 3; c++) { work[o + c] = L[c] + floor[c] * (1 + 1.6 * (1 - v)) * (1 + 30 * this.moonlit); if (el > 0) this.sums[c] += work[o + c] * se * ce * (2 * v * (PI / 2 + this.dip) / (H - 1)) * (2 * PI / W) / PI; } } }
    if (this.row < H) return; const p = this.map.image.data, half = T.DataUtils.toHalfFloat; for (let i = 0; i < W * H; i++) { for (let c = 0; c < 3; c++) p[i * 4 + c] = half(work[i * 3 + c]); p[i * 4 + 3] = 15360; } this.map.needsUpdate = true; u.dip.value = this.dip; this.A = this.sums.slice(); u.skyLight.value.set(...this.A.map((v) => v * 1.15)); this.row = 0;
    // how wide the eye opens: less than the light falls, so that evening is evening and one still sees at night
    const e = u.sunLight.value, bright = 0.4 * (e.x + e.y + e.z) / 3 * max(0.12, u.sun.value.y) * 1.7 + (this.A[0] + this.A[1] + this.A[2]) / 3; this.bright = bright; this.expoTo = 1.15 * (0.62 / (bright + (this.night || 0.0035))) ** 0.7; if (all) u.expo.value = this.expoTo;
  }
  get cloudy() { const p = this.grid.image.data; return p[24 * 4] / 255; }
  // dt; drift: how the air has moved under the eye since, metres east and south; go: the same for the ground
  step(dt, go, wind, high, y) { const u = this.U; u.time.value += dt; u.up.value = y; u.hazeM.value = this.haze; const c = u.cloudAt.value; c.x += go[0] - wind[0] * dt; c.y += go[1] - wind[1] * dt; c.z += go[0] - high[0] * dt; c.w += go[1] - high[1] * dt; u.gridAt.value.x += go[0]; u.gridAt.value.y += go[1]; u.seaAt.value.x += go[0]; u.seaAt.value.y += go[1]; if (this.expoTo) u.expo.value += (this.expoTo - u.expo.value) * (1 - exp(-dt / 0.8)); }
  // the picture: world, then the clouds before and behind it, then on to the screen
  draw(world, camera, go, wet, to = null) {
    const r = this.renderer, c = this.cu, auto = r.autoClear; if (this.sea && (wet || this.sea.now < 0)) this.sea.update(r, this.U.time.value);
    camera.updateMatrixWorld(); c.eye.value.setFromMatrixPosition(camera.matrixWorld); const vp = (this.vp ||= new this.THREE.Matrix4()).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); c.inv.value.copy(vp).invert();
    r.setRenderTarget(this.pic); r.autoClear = true; r.render(world, camera); r.autoClear = false;
    c.depth.value = this.pic.depthTexture; c.before.value = this.b.textures[0]; c.beforeD.value = this.b.textures[1]; c.keepIt.value = this.was ? 0.86 : 0; if (this.was) c.prev.value.copy(this.was); c.moved.value.set(go[0], go[2] || 0, go[1]); c.turn.value = this.turn = (this.turn + 1) % 64; this.flat.material = this.cloudMat; r.setRenderTarget(this.a); r.render(this.one, this.eye);
    this.pu.pic.value = this.pic.texture; this.pu.clouds.value = this.a.textures[0]; this.flat.material = this.post; r.setRenderTarget(to); r.render(this.one, this.eye); r.autoClear = auto; [this.a, this.b] = [this.b, this.a]; (this.was ||= new this.THREE.Matrix4()).copy(vp);
  }
  dispose() { for (const t of [this.pic, this.a, this.b, this.map, this.lace, this.grid, this.noise, this.cloudMat, this.post, this.dome.material, this.sea]) if (t) t.dispose(); if (this.pic) this.pic.depthTexture.dispose(); }
}
