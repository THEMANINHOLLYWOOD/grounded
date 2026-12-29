// planes.js: the aircraft, as matte miniatures (clay.js). One unit is a plane's own length; the nose is at +x, y is up. Eight kinds, each with a
// light body for a sky full of them (`fine` false) and a full one for close up. Far off a plane is one dark shape, so that it can be seen on the pale
// land; as it comes near it turns into what it is: white, with its fin, engines and wing tips in its own colour (livery).
import { MATTE, detail, painted, moulded, hullX, wing, both, ball, drum, rbox, loft, put } from './clay.js';
export const LIGHT = 0, ROTOR = 1, TPROP = 2, BIZ = 3, REGIONAL = 4, NARROW = 5, WIDE = 6, JUMBO = 7;
const turnX = Math.PI / 2, S2 = [1, -1];
// Each part knows what it is (`of`: the numbers in paint.js), for a plane that is painted part by part (ownGeometry)
const BODY = 0, WINGS = 1, TAIL = 2, ENGINES = 3, TIPS = 4, BARE = 11;
export function classGeometry(THREE, cl, fine = true, own = false) {
  let of = BODY; const as = (k, f) => (...a) => { const was = of; of = k; const r = f(...a); of = was; return r; };
  const P = [], add = (...p) => { p.of = p[1] === 'glass' || p[1] === 'dark' || p[1] === 'rubber' ? BARE : of === BODY && p[1] === 'tint' ? TIPS : of; return P.push(p); }, s = fine ? 3 : 1, n = fine ? 18 : 8;
  // a round body along the plane, r its half width: the tail drawn out and up, the nose blunt and a little low
  const body = (r, { h = 1, tail = 0.36, nose = 0.17, up = 0.6, end = 0.24 } = {}) => { const k = r * 2, o = (x, q, y) => [x, k * q, k * q * h, y * r, k * q * h / 2], T = fine ? [o(-0.5, end * 0.55, up * 0.92), o(-0.492, end, up * 0.86), o(-0.5 + tail * 0.25, 0.52, up * 0.55), o(-0.5 + tail * 0.55, 0.8, up * 0.24), o(-0.5 + tail * 0.8, 0.95, up * 0.06), o(-0.5 + tail, 1, 0), o(0.5 - nose, 1, 0), o(0.5 - nose * 0.66, 0.965, -0.02), o(0.5 - nose * 0.36, 0.83, -0.07), o(0.5 - nose * 0.15, 0.61, -0.12), o(0.5 - nose * 0.035, 0.32, -0.16), o(0.5, 0.05, -0.17)] : [o(-0.5, end, up * 0.86), o(-0.5 + tail * 0.5, 0.74, up * 0.3), o(-0.5 + tail, 1, 0), o(0.5 - nose, 1, 0), o(0.5 - nose * 0.36, 0.83, -0.07), o(0.5, 0.2, -0.15)]; add(hullX(T, s, 0), 'white'); };
  // the pilots' window, wrapped around the nose, and the row of small ones: a dark line that stops where the nose begins
  // (it lies on the hull itself, a hand's breadth proud of it, so its edge is clean however near one looks)
  const NOSE = [[0.15, 0.61, -0.12], [0.36, 0.83, -0.07], [0.66, 0.965, -0.02], [1, 1, 0]], screen = (r, nose, h) => { const hull = (t) => { const i = t < 0.36 ? 0 : t < 0.66 ? 1 : 2, a = NOSE[i], b = NOSE[i + 1], k = (t - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }, R = [];
    for (let i = 0; i <= 16; i++) { const v = i / 8 - 1, a = v * 1.18, side = Math.abs(v), end = Math.sqrt(Math.max(0, 1 - ((side - 0.86) / 0.14) ** 2)), half = 0.135 * (side < 0.86 ? 1 : 0.35 + 0.65 * end), mid = 0.36 + 0.17 * v * v, T = Array.from({ length: 6 }, (_, j) => mid + half * (j / 2.5 - 1)), at = (t, up) => { const [q, y] = hull(t); return [0.5 - nose * t, r * y + Math.cos(a) * (r * q * h + up), Math.sin(a) * (r * q + up)]; };
      R.push([...T.map((t, j) => at(t, j === 0 || j === 5 ? 0.003 : 0.0065)), ...T.reverse().map((t) => at(t, -0.012))]); } return loft(R); };
  const panes = (r, nose, y = 0.3, h = 1) => { if (!fine) return; add(screen(r, nose, h), 'glass'); for (const z of S2) add(rbox(1 - nose * 1.25 - 0.36, r * 0.17, r * 0.12, r * 0.07, 2), 'glass', 0.5 - nose * 1.25 - (1 - nose * 1.25 - 0.36) / 2, r * y, z * r * (Math.sqrt(1 - y * y) - 0.029)); };
  const wings = as(WINGS, (T, c = 'white') => both(T, fine).forEach((g) => add(g, c))), tips = as(TIPS, (z, x, y, h = 0.06, k = 0.06) => { if (fine) for (const q of S2) add(wing([[0, 0, k, 0.012], [h, -h * 0.75, k * 0.5, 0.007]], true), 'tint', x, y, z * q, -turnX + q * 0.22); });
  const fin = as(TAIL, (x, y, h, c, back, k = 0.028) => add(wing([[0, x, c, k], [h, x - back, c * 0.52, k * 0.62]], fine), 'tint', 0, y, 0, -turnX)), tail = (x, y, w, c, back, col = 'white') => wings([[0, x, c, 0.022, y], [w, x - back, c * 0.5, 0.011, y + 0.004]], col);
  const engine = as(ENGINES, (x, y, z, l, r, c = 'tint') => { if (fine) { add(put(loft([[0.42, -0.5], [0.66, -0.47], [0.86, -0.2], [1, 0.12], [1, 0.36], [0.93, 0.47], [0.82, 0.5], [0.74, 0.47], [0.7, 0.36]].map(([q, h]) => Array.from({ length: n - 2 }, (_, i) => [Math.cos(i / (n - 2) * Math.PI * 2) * q * r, h * l, Math.sin(i / (n - 2) * Math.PI * 2) * q * r]))), 0, 0, 0, 0, 0, -turnX), c, x, y, z); add(drum(r * 0.76, l * 0.03, 14), 'dark', x + l * 0.4, y, z, 0, 0, turnX); } else add(hullX([[-l / 2, r * 1.1, r * 1.1, 0, r], [-l * 0.1, r * 2, r * 2, 0, r], [l / 2, r * 1.8, r * 1.8, 0, r]], 1, 0), c, x, y, z); });
  // blades that turn: about `at`, about y (2) or x (3)
  const blades = (k, l, w, at, axis) => { for (let i = 0; i < k; i++) { const a = i / k * Math.PI * (k === 2 ? 2 : 2), g = put(wing([[0, w * 0.5, w, w * 0.22], [l, w * 0.38, w * 0.8, w * 0.14]], fine && axis === 2), 0, 0, 0, 0, a); add(axis === 2 ? g : put(g, 0, 0, 0, 0, 0, turnX), 'dark', ...at, 0, 0, 0, 1, [...at, axis]); } };
  if (cl === LIGHT) { // a small high-wing plane: struts, wheels, a propeller
    const r = 0.075; add(hullX(fine ? [[-0.5, 0.02, 0.05, 0.035, 0.01], [-0.44, 0.04, 0.07, 0.028, 0.02], [-0.18, 0.1, 0.13, 0.012, 0.04], [0, 0.145, 0.19, 0.02, 0.05], [0.16, 0.15, 0.19, 0.02, 0.05], [0.24, 0.14, 0.14, -0.004, 0.05], [0.4, 0.125, 0.125, -0.008, 0.05], [0.45, 0.09, 0.09, -0.008, 0.045]] : [[-0.5, 0.03, 0.06, 0.035, 0.01], [-0.02, 0.145, 0.19, 0.02, 0.05], [0.2, 0.15, 0.17, 0.01, 0.05], [0.45, 0.1, 0.1, -0.008, 0.04]], fine ? 3 : 1, 0), 'white'); if (fine) { add(hullX([[0.02, 0.152, 0.075, 0.066, 0.03], [0.165, 0.152, 0.075, 0.066, 0.03], [0.232, 0.13, 0.04, 0.06, 0.02]], 3, 0.006), 'glass'); for (const z of S2) add(put(rbox(0.02, 0.25, 0.016, 0.008, 1), 0, 0, 0, z * -1.02), 'paper', 0.07, 0.02, z * 0.17); }
    wings([[0, 0.17, 0.2, 0.04, 0.118], [0.4, 0.165, 0.19, 0.032, 0.124], [0.66, 0.12, 0.12, 0.018, 0.13]]); if (fine) for (const z of S2) add(rbox(0.16, 0.02, 0.05, 0.01, 2), 'tint', 0.06, 0.135, z * 0.6); tail(-0.36, 0.045, 0.21, 0.13, 0.03); fin(-0.33, 0.04, 0.19, 0.17, 0.09); if (fine) add(rbox(0.6, 0.028, 0.154, 0.012, 2), 'tint', 0.08, -0.03);
    add(ball(0.035, n - 6, 5, 1.4), 'tint', 0.455, -0.008); blades(2, 0.17, 0.035, [0.475, -0.008, 0], 3); if (fine) for (const [x, z] of [[0.06, 0.13], [0.06, -0.13], [0.36, 0]]) { add(drum(0.042, 0.032, 12), 'rubber', x, -0.13, z, turnX); if (z) add(put(rbox(0.02, 0.11, 0.014, 0.006, 1), 0, 0, 0, z > 0 ? -0.7 : 0.7), 'paper', x, -0.09, z * 0.65); else add(rbox(0.014, 0.07, 0.014, 0.006, 1), 'paper', x, -0.09, 0); } void r;
  } else if (cl === ROTOR) { // a round cabin, a thin boom, two rotors that turn, skids
    add(hullX(fine ? [[-0.12, 0.06, 0.07, 0.05, 0.03], [-0.07, 0.15, 0.17, 0.02, 0.07], [0.04, 0.23, 0.25, 0, 0.11], [0.18, 0.25, 0.25, -0.005, 0.12], [0.29, 0.215, 0.205, -0.02, 0.1], [0.36, 0.13, 0.12, -0.04, 0.06], [0.385, 0.03, 0.03, -0.05, 0.014]] : [[-0.12, 0.06, 0.07, 0.05, 0.03], [0.04, 0.23, 0.25, 0, 0.11], [0.22, 0.24, 0.24, -0.01, 0.1], [0.38, 0.06, 0.06, -0.045, 0.03]], s, 0), 'white'); if (fine) { add(ball(1, 16, 10, 0.15, 0.108, 0.118), 'glass', 0.232, 0.012); add(rbox(0.3, 0.03, 0.258, 0.014, 2), 'tint', 0.07, -0.05); }
    add(hullX([[-0.55, 0.026, 0.03, 0.062, 0.013], [-0.1, 0.07, 0.08, 0.05, 0.035]], s, 0), 'white'); of = ENGINES; add(rbox(0.2, 0.06, 0.1, 0.028, s), 'tint', 0.08, 0.135); of = BODY; fin(-0.47, 0.05, 0.14, 0.12, 0.08, 0.02); wings([[0, -0.38, 0.08, 0.014, 0.06], [0.12, -0.39, 0.06, 0.01, 0.06]]);
    add(drum(0.018, 0.07, 8), 'dark', 0.08, 0.185); blades(4, 0.56, 0.042, [0.08, 0.222, 0], 2); blades(2, 0.085, 0.02, [-0.53, 0.09, 0.03], 3); P.slice(-2).forEach((q) => { q[0] = put(q[0], 0, 0, 0, 0, turnX); q[9] = [0, 0, 0, 1]; }); if (fine) for (const z of S2) { add(rbox(0.4, 0.018, 0.018, 0.008, 2), 'dark', 0.12, -0.19, z * 0.12); for (const x of [0.02, 0.2]) add(rbox(0.016, 0.09, 0.016, 0.006, 1), 'dark', x, -0.14, z * 0.1, z * -0.35); }
  } else if (cl === TPROP) { // a high straight wing, two propellers, a T-tail
    const r = 0.06; body(r, { tail: 0.34, nose: 0.16, up: 0.9 }); panes(r, 0.16); wings([[0, 0.13, 0.145, 0.03, 0.062], [0.2, 0.13, 0.145, 0.028, 0.064], [0.52, 0.1, 0.075, 0.014, 0.07]]); if (fine) add(rbox(0.2, 0.045, 0.08, 0.02, 3), 'white', 0.05, 0.05); for (const z of S2) { of = ENGINES; add(hullX([[-0.12, 0.03, 0.03, 0.01, 0.015], [0, 0.066, 0.07, 0, 0.03], [0.13, 0.07, 0.074, 0, 0.034], [0.17, 0.05, 0.05, 0, 0.025]], s, 0), 'tint', 0.06, 0.036, z * 0.19); add(ball(0.02, n - 6, 5, 1.6), 'paper', 0.235, 0.036, z * 0.19); of = BODY; blades(fine ? 6 : 3, 0.105, 0.02, [0.245, 0.036, z * 0.19], 3); }
    fin(-0.31, 0.06, 0.185, 0.17, 0.12); tail(-0.42, 0.24, 0.19, 0.09, 0.03); if (fine) add(ball(0.02, 10, 6, 2.6), 'white', -0.46, 0.242);
  } else if (cl === BIZ) { // engines beside the tail, a T-tail, wing tips turned up
    const r = 0.058; body(r, { tail: 0.4, nose: 0.2, up: 0.75 }); panes(r, 0.2); wings([[0, 0.1, 0.24, 0.032, -0.04], [0.15, 0.0, 0.15, 0.024, -0.034], [0.46, -0.16, 0.07, 0.012, -0.014]]); tips(0.47, -0.17, -0.014, 0.075, 0.065); for (const z of S2) { engine(-0.24, 0.036, z * 0.1, 0.19, 0.037); if (fine) add(rbox(0.09, 0.014, 0.06, 0.006, 1), 'white', -0.25, 0.034, z * 0.055); } fin(-0.27, 0.05, 0.18, 0.18, 0.15); tail(-0.4, 0.226, 0.17, 0.1, 0.07);
  } else { // the airliners: how wide, how swept, how many engines
    const [r, w, back, z1, ex, el, er, th] = cl === WIDE ? [0.08, 0.49, 0.32, [0.185], 0.13, 0.17, 0.05, 0.23] : cl === JUMBO ? [0.085, 0.48, 0.33, [0.17, 0.325], 0.13, 0.145, 0.04, 0.23] : cl === REGIONAL ? [0.065, 0.43, 0.24, [0.155], 0.13, 0.155, 0.04, 0.21] : [0.071, 0.48, 0.29, [0.175], 0.125, 0.165, 0.043, 0.22], low = -r * 0.62, up = 0.055;
    body(r, { h: cl === JUMBO ? 1.08 : 1, tail: 0.38, nose: cl === JUMBO ? 0.17 : 0.15 }); panes(r, cl === JUMBO ? 0.17 : 0.15, cl === JUMBO ? 0.1 : 0.3, cl === JUMBO ? 1.08 : 1); if (cl === JUMBO) { add(hullX(fine ? [[0.0, 0.03, 0.02, 0.0, 0.01], [0.07, 0.09, 0.07, 0, 0.034], [0.3, 0.1, 0.08, 0, 0.04], [0.4, 0.085, 0.06, -0.012, 0.03], [0.44, 0.03, 0.02, -0.03, 0.01]] : [[0, 0.03, 0.02, 0, 0.01], [0.07, 0.09, 0.07, 0, 0.034], [0.36, 0.09, 0.07, 0, 0.034], [0.44, 0.03, 0.02, -0.03, 0.01]], s, 0), 'white', 0, 0.075); if (fine) for (const z of S2) add(rbox(0.24, 0.011, 0.008, 0.004, 1), 'glass', 0.24, 0.088, z * 0.049); }
    const at = (z) => { const k = z / w; return [0.17 - back * k, low + up * k]; }; wings(fine ? [[0, 0.19, 0.31, 0.05, low], [r, 0.16, 0.28, 0.046, low], [w * 0.36, at(w * 0.36)[0], 0.165, 0.03, at(w * 0.36)[1]], [w, at(w)[0], 0.068, 0.013, at(w)[1]]] : [[0, 0.18, 0.3, 0.045, low], [w * 0.36, at(w * 0.36)[0], 0.165, 0.028, at(w * 0.36)[1]], [w, at(w)[0], 0.068, 0.013, at(w)[1]]]); tips(w + 0.008, at(w)[0] - 0.012, at(w)[1], cl === WIDE ? 0.05 : 0.075, 0.062);
    if (fine) add(ball(1, 16, 8, 0.2, r * 0.42, r * 0.86), 'white', 0.04, -r * 0.72); for (const z of z1) for (const q of S2) { const [x, y] = at(z), k = z > 0.3 ? 0.9 : 1; engine(x + 0.025, y - er * 1.05, q * z, el * k, er * k); if (fine) add(rbox(0.1, er * 0.9, 0.012, 0.005, 1), 'white', x - 0.02, y - er * 0.35, q * z); }
    fin(-0.29, r * 0.55, th, 0.2, 0.17); tail(-0.36, r * 0.42, 0.19, 0.125, 0.1); void ex;
  }
  if (own) for (const p of P) if (p.of !== BARE) p[1] = 'tint'; // (its colour comes later: only the shade is baked in)
  return moulded(THREE, P, { ground: false, spin: true, cells: 38, soft: fine, own });
}
// ---- somebody's own plane: every part in the colour they gave it (paint.js). `part` says what a point belongs to, `piece` which of the separate bodies.
// The belly is a line drawn across the body: how low it lies at the middle, and from where it follows the tail up, for each kind
export const ownGeometry = (THREE, cl) => classGeometry(THREE, cl, true, true);
const BELLY = [[-0.022, 0.3], [-0.045, 0], [-0.016, 0.92], [-0.016, 0.8], [-0.019, 0.62], [-0.021, 0.62], [-0.024, 0.62], [-0.028, 0.62]], RAD = [0.075, 0.12, 0.06, 0.058, 0.065, 0.071, 0.08, 0.085];
// uA, uB: the colours before and now, uW: how far the new ones have come along the plane, from the nose. scale: how large the model is made
export const coat = (THREE, d) => { const L = () => Array.from({ length: 6 }, (_, i) => new THREE.Color('#' + d.c[i])); return { uA: { value: L() }, uB: { value: L() }, uW: { value: -9 }, uHot: { value: new THREE.Vector2(-1, 0) }, uBelly: { value: new THREE.Vector4(...BELLY[d.cl], RAD[d.cl], 1) } }; };
export const coatKind = (u, cl) => u.uBelly.value.set(...BELLY[cl], RAD[cl], 1);
export function wear(THREE, coat, o = {}, apart = null) {
  const m = new THREE.MeshStandardMaterial({ ...MATTE, color: 0xffffff, ...o, vertexColors: true });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, coat, { uTurn: LIV.t }, apart || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float part; varying float vOwn; varying vec3 vOn; ${apart ? 'attribute vec3 home; attribute float piece; uniform vec3 uGo[64]; uniform float uApart;' : `attribute vec4 spin; uniform float uTurn;
      vec3 spun(vec3 p) { float a = uTurn * (spin.w > 2.5 ? 17.0 : 9.0), c = cos(a), s = sin(a); return spin.w > 2.5 ? vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c) : vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s); }`}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${apart ? '' : 'if (spin.w > 1.5) objectNormal = spun(objectNormal);'}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOwn = part; ${apart ? 'vOn = home; transformed += uGo[int(piece + 0.5)] * uApart;' : 'vOn = position; if (spin.w > 1.5) transformed = spin.xyz + spun(transformed - spin.xyz);'}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vOwn; varying vec3 vOn; uniform vec3 uA[6], uB[6]; uniform float uW; uniform vec2 uHot; uniform vec4 uBelly;`).replace('#include <color_fragment>', `diffuseColor.rgb *= vColor; { int i = int(vOwn + 0.5); if (i < 6) {
        float low = uBelly.x + uBelly.z * uBelly.y * pow(clamp((-0.1 - vOn.x) / 0.4, 0.0, 1.0), 1.4), over = vOn.y - low, w = max(fwidth(over), 1e-5), up = i == 0 ? smoothstep(-w, w, over) : 1.0;
        vec3 now = mix(uB[5], uB[i], up), was = mix(uA[5], uA[i], up); diffuseColor.rgb *= mix(was, now, smoothstep(uW - 0.05, uW + 0.05, vOn.x)); int h = i == 0 && up < 0.5 ? 5 : i; if (h == int(uHot.x + 0.5) && uHot.x > -0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.55, 0.42), uHot.y); } }`); };
  m.customProgramCacheKey = () => (apart ? 'wear-apart' : 'wear'); return m;
}
// how far under its middle each one stands
export const FOOT = [0.172, 0.199, 0.075, 0.075, 0.115, 0.13, 0.14, 0.135];
// an airport's own van: x from -0.5 to 0.5, on the ground
export function vanGeometry(THREE) { const was = detail(0.5), g = moulded(THREE, [[hullX([[-0.5, 0.42, 0.33, 0.235, 0.07], [0.18, 0.42, 0.33, 0.235, 0.07], [0.34, 0.41, 0.2, 0.17, 0.06], [0.5, 0.38, 0.15, 0.145, 0.06]], 2, 0.04), 'tint'], [rbox(0.5, 0.1, 0.43, 0.03), 'glass', -0.12, 0.31], ...[-0.3, 0.3].flatMap((x) => S2.map((s) => [drum(0.085, 0.07, 12), 'rubber', x, 0.085, s * 0.18, turnX]))]); detail(was); return g; }
export { painted, MATTE };
// your own plane: an airliner like the others, in full
export const heroGeometry = (THREE) => classGeometry(THREE, NARROW, true);
// everyone's own little cargo jet: round and stout, a high wing, four engines. It wears its person's colour all over
export function jetGeometry(THREE) {
  const P = [], add = (...p) => P.push(p); add(hullX([[-0.54, 0.03, 0.03, 0.09, 0.014], [-0.48, 0.08, 0.08, 0.075, 0.038], [-0.33, 0.17, 0.17, 0.035, 0.08], [-0.18, 0.235, 0.235, 0, 0.115], [0.2, 0.24, 0.24, 0, 0.118], [0.32, 0.215, 0.21, -0.008, 0.1], [0.4, 0.15, 0.145, -0.022, 0.07], [0.435, 0.05, 0.05, -0.03, 0.024]], 3, 0), 'tint');
  add(ball(1, 14, 8, 0.055, 0.045, 0.098), 'glass', 0.345, 0.055); both([[0, 0.17, 0.25, 0.055, 0.105], [0.2, 0.13, 0.2, 0.042, 0.102], [0.5, 0.05, 0.12, 0.022, 0.092]]).forEach((g) => add(g, 'white')); add(rbox(0.3, 0.07, 0.17, 0.032, 3), 'tint', 0.05, 0.09); both([[0, -0.4, 0.15, 0.026, 0.27], [0.21, -0.45, 0.085, 0.014, 0.274]]).forEach((g) => add(g, 'white')); add(wing([[0, -0.28, 0.2, 0.036], [0.19, -0.4, 0.13, 0.026]]), 'tint', 0, 0.075, 0, -turnX);
  for (const z of [-0.36, -0.2, 0.2, 0.36]) { add(hullX([[-0.07, 0.03, 0.03, 0, 0.014], [-0.02, 0.07, 0.07, 0, 0.034], [0.07, 0.076, 0.076, 0, 0.037]], 3, 0.01), 'white', 0.13, 0.06, z); add(drum(0.026, 0.006, 12), 'dark', 0.2, 0.06, z, 0, 0, turnX); }
  return moulded(THREE, P, { ground: false, spin: true });
}
// The paint. LIV.ppu: how many dots one unit of the map is on the screen (a very large number: always near); LIV.t: seconds, for what turns.
// The colour of the plane is the instance's, times the material's own
export const LIV = { ppu: { value: 1 }, t: { value: 0 } };
export function livery(THREE, o = {}, { near = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ ...MATTE, color: 0xffffff, ...o, vertexColors: true }), ppu = near ? { value: 1e9 } : LIV.ppu;
  m.onBeforeCompile = (s) => { s.uniforms.uPpu = ppu; s.uniforms.uTurn = LIV.t;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float tint; attribute vec4 spin; uniform float uPpu, uTurn; uniform vec3 diffuse;
      vec3 spun(vec3 p) { float a = uTurn * (spin.w > 2.5 ? 17.0 : 9.0), c = cos(a), s = sin(a); return spin.w > 2.5 ? vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c) : vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s); }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (spin.w > 1.5) objectNormal = spun(objectNormal);').replace('#include <begin_vertex>', '#include <begin_vertex>\nif (spin.w > 1.5) transformed = spin.xyz + spun(transformed - spin.xyz);')
      .replace('#include <color_vertex>', `vec3 who = diffuse;\n#ifdef USE_INSTANCING_COLOR\nwho *= instanceColor.xyz;\n#endif\n#ifdef USE_INSTANCING\nfloat big = length(instanceMatrix[0].xyz) * uPpu;\n#else\nfloat big = 1e6;\n#endif
      vColor = mix(who * mix(0.8 + 0.2 * color.g, color.g, tint), mix(color, who * color, tint), smoothstep(17.0, 34.0, big));`);
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = vColor;'); };
  m.customProgramCacheKey = () => 'livery'; return m;
}
