// Grounded: the pass as a real thing. A thin card in 3D with foil in it: turn it, or move the light, and its fine lines run through the colours
// of the rainbow, the way they do on an identity card.
//   const H = holo(host, { calm })     null where there is no WebGL 2: the flat card stays
//   H.face('front' | 'back', { ink, foil, slot }), H.photo(canvas | null), H.route(bearing, km), H.lean(x, y), H.spin(dx), H.drop(), H.turn(), H.snap(width)
// The colours are worked out, not painted: a grating of lines d apart sends the wavelength d·|sin in + sin out| / n to the eye. The lines are the
// ellipses and hyperbolas around two points, which lie as far apart and in the direction that the two airports do: no two routes look alike.
// It draws only while something moves.
export const CW = 360, CH = 228, ROUND = 20; // the card, in its own units (the shape of a bank card)
const HW = 0.5, HH = CH / CW / 2, THICK = 0.0075, EYE = 3.1, ROOM = [1.3, 1.46]; // half its size, half its thickness, how far the eye is, how much air the canvas has around it
const VERT = `#version 300 es
in vec3 aPos; in vec3 aNor; uniform mat3 uR; uniform vec2 uFit; out vec3 vW, vN; out vec2 vP; out float vSide;
void main() { vec3 w = uR * aPos; vW = w; vN = uR * aNor; vP = vec2(aPos.x + .5, ${HH.toFixed(5)} - aPos.y) * ${CW}.; vSide = aNor.z; gl_Position = vec4(w.xy * uFit * ${EYE.toFixed(2)}, -w.z * .5, ${EYE.toFixed(2)} - w.z); }`;
const FRAG = `#version 300 es
precision highp float; in vec3 vW, vN; in vec2 vP; in float vSide; out vec4 o;
uniform mat3 uR; uniform vec3 uL; uniform vec4 uFoci, uSlot; uniform float uPic; uniform sampler2D tInkF, tFoilF, tInkB, tFoilB, tPic;
vec3 wave(float w) { vec3 a = (vec3(w) - vec3(612., 545., 458.)) / vec3(50., 44., 34.); vec3 c = exp(-a * a); c.r += .3 * exp(-pow((w - 425.) / 26., 2.)); return c; }
// t: across the lines, in the world; d: nanometres from line to line
vec3 grating(vec3 t, vec3 L, vec3 V, float d) { float u = abs(dot(L, t) + dot(V, t)) * d; vec3 c = vec3(0); for (int n = 1; n < 5; n++) c += wave(u / float(n)) / (.72 + .28 * float(n)); return c; }
// light on the lines: the colour where one comes back, the bare line where none does
vec3 lit(vec3 bare, vec3 c) { float m = max(c.r, max(c.g, c.b)); return mix(bare, .24 + .72 * c / max(m, 1.), smoothstep(.04, .55, m)); }
float line(float x, float w) { float a = max(fwidth(x), 1e-4), f = abs(fract(x) - .5); return mix(1. - smoothstep(w - a * .7, w + a * .7, f), w * 2., smoothstep(.3, .62, a)); }
float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main() {
  bool back = vSide < -.5, edge = abs(vSide) < .5; vec2 p = vP; if (back) p.x = ${CW}. - p.x; // read from its own side
  float cut = box(vP - vec2(${CW / 2}., ${CH / 2}.), vec2(${CW / 2}., ${CH / 2}.), ${ROUND}.);
  vec3 N = normalize(vN), V = normalize(vec3(0, 0, ${EYE.toFixed(2)}) - vW), L = normalize(uL - vW), X = uR[0], Y = -uR[1]; if (back) X = -X;
  if (edge) { float s = .5 + .5 * dot(N, L); o = vec4(mix(vec3(.80, .83, .86), vec3(1.), s) , 1.); return; }
  vec2 a = p - uFoci.xy, b = p - uFoci.zw; float da = length(a), db = length(b); vec2 ga = a / max(da, .01), gb = b / max(db, .01);
  float e = da + db, h = da - db, wob = sin(h * .085) * 5.; // around both, and between them
  float l1 = line((e + wob) / 4.6, .17), l2 = line(h / 5.2, .15); vec2 s1 = ga + gb, s2 = ga - gb, g1 = normalize(s1 + 1e-3), g2 = normalize(s2 + 1e-3); l1 *= smoothstep(.1, .5, length(s1)); l2 *= smoothstep(.35, 1., length(s2));
  float band = smoothstep(-.25, .55, sin(e * .021 + 1.1)), band2 = smoothstep(.1, .8, sin(h * .03 + e * .012));
  vec4 ink = back ? texture(tInkB, p / vec2(${CW}., ${CH}.)) : texture(tInkF, p / vec2(${CW}., ${CH}.)), foil = back ? texture(tFoilB, p / vec2(${CW}., ${CH}.)) : texture(tFoilF, p / vec2(${CW}., ${CH}.));
  vec3 c1 = grating(X * g1.x + Y * g1.y, L, V, 2000.), c2 = grating(X * g2.x + Y * g2.y, L, V, 1700.), c3 = grating(normalize(X + Y * .55), L, V, 1750. + 420. * sin(p.y * .021 + p.x * .008));
  float nv = max(dot(N, V), 0.), gl = max(dot(reflect(-L, N), V), 0.);
  // the paper: white, with the breath of a film over it
  vec3 film = .5 + .5 * cos(6.2832 * (vec3(0., .33, .67) + 1.5 * dot(L, X) + .9 * dot(L, Y) + p.x * .0016 - p.y * .0012)); vec3 c = vec3(.972, .978, .986) * mix(vec3(1.), .885 + .14 * film, .75);
  float k1 = l1 * (.26 + .5 * band), k2 = l2 * .62 * band2; float quiet = mix(1., .42, smoothstep(12., -26., box(p - (back ? vec2(268., 116.) : vec2(uSlot.x + uSlot.z + 104., 128.)), vec2(92., 66.), 30.))); k1 *= quiet; k2 *= quiet; vec3 pale = vec3(.78, .83, .885);
  c = mix(c, lit(pale, c1), k1); c = mix(c, lit(pale, c2), k2);
  if (!back && uPic > 0.) { vec2 q = p - uSlot.xy, s = uSlot.zw; float in_ = 1. - smoothstep(-.5, .5, box(q - s * .5, s * .5, 13.)); if (in_ > 0.) {
      float t = texture(tPic, clamp(q / s, .002, .998)).r, m = 1. - t, ph = q.y / 1.9 + sin(q.x * .055) * .9 + t * 1.15, w = .06 + .40 * m; // engraved: one line after the other, thick where it is dark
      float ln = line(ph, w); vec3 dark = vec3(.10, .13, .20) + .26 * c3 * (.35 + .65 * m), tone = mix(dark + .20, vec3(.965, .975, .99), smoothstep(.02, .95, t));
      vec3 pic = mix(tone, dark, ln * (.24 + .46 * m)); pic += (c3 - .28) * .17 * smoothstep(.35, .95, t); pic = mix(pic, mix(pic, c1, .5), l1 * .30 * band); c = mix(c, pic, in_ * uPic); } }
  vec3 shine = lit(vec3(.97, .47, .33), c3 * smoothstep(.02, .5, length(vN.xy) * 2.2 + .55 * smoothstep(.2, 1.4, abs(uL.x)))) * .95; c = mix(c, shine, foil.r * .92); c = mix(c, .52 + .5 * lit(vec3(.7, .78, .88), c3), foil.g * 1.6 * (1. - foil.r));
  c = mix(c, ink.rgb / max(ink.a, .001), ink.a); if (back) c = mix(c, mix(c, .1 + .8 * c3, .5), foil.b);
  c += (.20 * pow(gl, 14.) + .26 * pow(gl, 90.)) * (1. - .75 * ink.a); c *= .955 + .045 * nv; float al = 1. - smoothstep(-.6, .15, cut); o = vec4(min(c, 1.), 1.) * al;
}`;
const sh = (g, t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(g.getShaderInfoLog(x)); return x; };
function solid() { // two faces and the rim between them
  const n = 12, P = [], r = ROUND / CW, out = []; for (const [cx, cy, a0] of [[HW - r, HH - r, 0], [r - HW, HH - r, 1], [r - HW, r - HH, 2], [HW - r, r - HH, 3]]) for (let i = 0; i <= n; i++) { const a = (a0 + i / n) * Math.PI / 2; P.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); }
  const v = (x, y, z, nx, ny, nz) => out.push(x, y, z, nx, ny, nz); for (const z of [1, -1]) for (const [x, y] of z > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] : [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) v(x * HW, y * HH, z * THICK, 0, 0, z);
  P.forEach((a, i) => { const b = P[(i + 1) % P.length]; for (const [q, z] of [[a, 1], [a, -1], [b, -1], [a, 1], [b, -1], [b, 1]]) v(q[0], q[1], z * THICK, q[2], q[3], 0); }); return new Float32Array(out);
}
// where the two points lie: the way from one airport to the other, longer for a longer flight
export function foci(deg, km) { const a = (deg - 90) * Math.PI / 180, r = 46 + 74 * Math.min(1, Math.sqrt(Math.max(0, km) / 12000)), x = Math.cos(a) * r, y = Math.sin(a) * r * 0.8; return [226 - x, 118 - y, 226 + x, 118 + y]; }
// one step of a spring that does not ring on: [place, speed] towards `to`
export function spring([x, v], to, dt, k = 120, c = 17) { for (let n = Math.ceil(dt / 0.008), h = dt / n; n > 0; n--) { v += (k * (to - x) - c * v) * h; x += v * h; } return [x, v]; }
export function holo(host, { calm = false } = {}) {
  const cv = document.createElement('canvas'); let g; try { g = cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true }); } catch { /* none */ } if (!g) return null; let U, T, live = true, raf = 0, last = 0;
  const NAMES = ['tInkF', 'tFoilF', 'tInkB', 'tFoilB', 'tPic'], src = {};
  function build() {
    const pr = g.createProgram(); g.attachShader(pr, sh(g, g.VERTEX_SHADER, VERT)); g.attachShader(pr, sh(g, g.FRAGMENT_SHADER, FRAG)); g.bindAttribLocation(pr, 0, 'aPos'); g.bindAttribLocation(pr, 1, 'aNor'); g.linkProgram(pr); g.useProgram(pr); U = Object.fromEntries(['uR', 'uFit', 'uL', 'uFoci', 'uSlot', 'uPic', ...NAMES].map((n) => [n, g.getUniformLocation(pr, n)]));
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, solid(), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.enableVertexAttribArray(1); g.vertexAttribPointer(0, 3, g.FLOAT, false, 24, 0); g.vertexAttribPointer(1, 3, g.FLOAT, false, 24, 12); g.enable(g.DEPTH_TEST); g.enable(g.CULL_FACE); g.clearColor(0, 0, 0, 0);
    T = NAMES.map((n, i) => { const t = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t); g.uniform1i(U[n], i); return t; }); NAMES.forEach((n) => put(n, src[n] || null));
  }
  function put(n, c) { src[n] = c; const i = NAMES.indexOf(n); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, T[i]); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); if (c) { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); } else { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); } g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); }
  try { build(); } catch (e) { console.warn('pass', e); return null; }
  const S = { rx: [0, 0], ry: [calm ? 0 : -1.15, 0], lx: [calm ? 0 : -1.5, 0], ly: [calm ? 0.35 : 1.1, 0], pic: [0, 0], to: { rx: 0, ry: 0, lx: -0.32, ly: 0.45, pic: 0 }, held: false, half: 0, foci: foci(270, 3000), slot: [22, 50, 110, 152] };
  const mat = (rx, ry) => { const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry); return [c, b * d, -a * d, 0, a, b, d, -b * c, a * c]; };
  function draw(w, h, fit, rx, ry, lx, ly, pic) { g.viewport(0, 0, w, h); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.uniformMatrix3fv(U.uR, false, mat(rx, ry)); g.uniform2f(U.uFit, ...fit); g.uniform3f(U.uL, lx, ly, 1.25); g.uniform4f(U.uFoci, ...S.foci); g.uniform4f(U.uSlot, ...S.slot); g.uniform1f(U.uPic, pic); g.drawArrays(g.TRIANGLES, 0, 12 + 6 * 52); }
  const fit = (rx, ry) => [2 / ROOM[0], 2 / (ROOM[1] * 2 * HH)];
  function size() { const r = host.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2.6), w = Math.round(host.clientWidth * ROOM[0] * d), h = Math.round(host.clientWidth * CH / CW * ROOM[1] * d); if (w && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; } return r.width > 0; }
  function frame(t) {
    raf = 0; if (!live || g.isContextLost()) return; const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t; let busy = false;
    for (const k of ['rx', 'ry', 'lx', 'ly', 'pic']) { const s = k[0] === 'l', to = S.to[k]; S[k] = calm && !S.held ? [to, 0] : spring(S[k], to, dt, S.held ? 260 : s ? 34 : k === 'ry' ? 74 : 90, S.held ? 30 : s ? 11 : 13.5); if (Math.abs(S[k][0] - to) > 4e-4 || Math.abs(S[k][1]) > 4e-3) busy = true; else S[k] = [to, 0]; }
    if (size()) draw(cv.width, cv.height, fit(), S.rx[0], S.ry[0], S.lx[0], S.ly[0], S.pic[0]); if (busy) raf = requestAnimationFrame(frame); else last = 0;
  }
  const wake = () => { if (!raf && live) raf = requestAnimationFrame(frame); };
  cv.addEventListener('webglcontextlost', (e) => e.preventDefault()); cv.addEventListener('webglcontextrestored', () => { try { build(); wake(); } catch { /* the card stays as it was */ } });
  Object.assign(cv.style, { position: 'absolute', left: `${(1 - ROOM[0]) * 50}%`, top: `${(1 - ROOM[1]) * 50}%`, width: `${ROOM[0] * 100}%`, height: `${ROOM[1] * 100}%`, pointerEvents: 'none' }); host.append(cv); const ro = new ResizeObserver(wake); ro.observe(host); wake();
  const home = () => S.half * Math.PI;
  return {
    canvas: cv, wake, get back() { return Math.abs(S.half % 2) === 1; }, get state() { return { rx: S.rx[0], ry: S.ry[0], busy: !!raf, half: S.half }; },
    face(side, { ink, foil, slot }) { const s = side === 'back' ? 'B' : 'F'; put('tInk' + s, ink); put('tFoil' + s, foil); if (slot) S.slot = slot; wake(); },
    photo(c) { if (c) put('tPic', c); S.to.pic = c ? 1 : 0; wake(); }, route(deg, km) { S.foci = foci(deg, km); wake(); },
    lean(x, y, f = 1) { S.to.rx = (y - 0.5) * 0.5 * f; S.to.ry = home() + (x - 0.5) * 0.62 * f; S.to.lx = (x - 0.5) * 2.5; S.to.ly = (0.5 - y) * 2.1; wake(); }, // x, y: 0 to 1 across the card
    spin(dx, dy) { S.held = true; S.to.ry += dx; S.to.rx = Math.max(-0.75, Math.min(0.75, S.to.rx + dy)); S.to.lx = Math.sin(S.to.ry * 2) * 1.1 - 0.32; S.to.ly = 0.45 - S.to.rx * 1.8; wake(); },
    drop() { const v = S.ry[1]; S.held = false; S.half = Math.round((S.ry[0] + Math.max(-1.3, Math.min(1.3, v * 0.16))) / Math.PI); this.rest(); return this.back; }, rest() { S.to.rx = 0; S.to.ry = home(); S.to.lx = -0.32; S.to.ly = 0.45; wake(); },
    turn() { S.half += 1; this.rest(); S.lx[1] += 7; return this.back; },
    // the front as it looks lying in the light, w pixels across, for the picture that is sent
    snap(w) { const c = document.createElement('canvas'), h = Math.round(w * CH / CW), W = cv.width, H = cv.height; c.width = cv.width = w; c.height = cv.height = h; const z = (EYE - THICK) / EYE; draw(w, h, [2 * z, z / HH], 0, 0, 0.42, 0.62, S.to.pic); c.getContext('2d').drawImage(cv, 0, 0); cv.width = W; cv.height = H; draw(W, H, fit(), S.rx[0], S.ry[0], S.lx[0], S.ly[0], S.pic[0]); return c; },
    stop() { live = false; cancelAnimationFrame(raf); ro.disconnect(); g.getExtension('WEBGL_lose_context')?.loseContext(); cv.remove(); },
  };
}
// ---- the photo: made small, grey and even in its light, here on the phone; it is sent nowhere
export const frameOf = (w, h) => { const r = w / h, W = r > 1.12 ? 146 : 110, H = Math.round(Math.max(98, Math.min(152, W / r))); return [22, Math.round(126 - H / 2), W, H]; }; // a wide photo keeps everybody in it
export async function readPhoto(file) {
  const u = URL.createObjectURL(file); try { const i = new Image(); i.src = u; await i.decode(); const w = i.naturalWidth, h = i.naturalHeight, k = Math.min(1, 640 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.84); } finally { URL.revokeObjectURL(u); }
}
export async function engrave(url) {
  const i = new Image(); i.src = url; await i.decode(); const slot = frameOf(i.naturalWidth, i.naturalHeight), W = slot[2] * 4, H = slot[3] * 4, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }), k = Math.max(W / i.naturalWidth, H / i.naturalHeight), w = i.naturalWidth * k, h = i.naturalHeight * k; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(i, (W - w) / 2, (H - h) * 0.3, w, h);
  const d = g.getImageData(0, 0, W, H); even(d.data, W, H); g.putImageData(d, 0, 0); return { canvas: c, slot };
}
// each part of the picture gets the whole way from dark to light, so that a face in the shade is a face
export function even(px, W, H, N = 6) {
  const L = new Float32Array(W * H), hist = new Uint32Array(256); for (let i = 0; i < L.length; i++) { L[i] = px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114; hist[L[i] | 0]++; }
  const at = (q) => { let s = 0; for (let i = 0; i < 256; i++) { s += hist[i]; if (s >= q * L.length) return i; } return 255; }, lo = at(0.01), hi = Math.max(lo + 24, at(0.985)), M = new Float32Array((N + 1) * (N + 1)), C = new Float32Array(M.length);
  for (let i = 0; i < L.length; i++) { const v = Math.max(0, Math.min(1, (L[i] - lo) / (hi - lo))); L[i] = v; const a = Math.round((i % W) / W * N) + Math.round((i / W | 0) / H * N) * (N + 1); M[a] += v; C[a]++; } for (let i = 0; i < M.length; i++) M[i] /= C[i] || 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const fx = x / W * N, fy = y / H * N, a = fx | 0, b = fy | 0, u = fx - a, v = fy - b, n = N + 1, m = (M[a + b * n] * (1 - u) + M[a + 1 + b * n] * u) * (1 - v) + (M[a + (b + 1) * n] * (1 - u) + M[a + 1 + (b + 1) * n] * u) * v, i = y * W + x, q = Math.max(0, Math.min(1, L[i] + (0.56 - m) * 0.5)), s = q * q * (3 - 2 * q); px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = Math.round(255 * (0.35 * q + 0.65 * s)); px[i * 4 + 3] = 255; }
}
