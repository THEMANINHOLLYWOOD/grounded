// What foam and gusts are cut from: one small picture that repeats without a seam, made once. Fresh foam is a sheet; as it
// ages holes open in it, and in the end only the threads between them are left. So the picture holds, for every place, how
// long it stays white (red: a web of large and small cells; alpha: another one, drawn out along x, as wind lays foam in
// rows), and how much foam there is says from which value on it is drawn. Every value is as common as every other, so that
// "a fifth of it white" is a fifth. Green: broad soft patches, for the wind. Blue: single bubbles.
import * as THREE from 'three';
import { dice } from './spectrum.js';

const S = 256, ALL = S * S;
// In a grid of `across` by `high` that wraps, a point in each, and every place of the picture drawn a little aside (`bend`): how far it is from the
// nearest point (`each` gets that) and how much farther from the next.
function cells(across, high, next, bend, each) {
  const W = across + 2, x = Float32Array.from({ length: across * high }, next), y = Float32Array.from({ length: across * high }, next), px = new Float32Array(W * (high + 2)), py = new Float32Array(px.length);
  for (let j = 0; j < high + 2; j++) for (let i = 0; i < W; i++) { const k = ((j + high - 1) % high) * across + ((i + across - 1) % across); px[j * W + i] = i + x[k]; py[j * W + i] = j + y[k]; }
  for (let o = 0; o < ALL; o++) {
    let u = (((o & 255) + (bend ? bend[0][o] : 0)) / S) * across, v = (((o >> 8) + (bend ? bend[1][o] : 0)) / S) * high; u -= Math.floor(u / across) * across; v -= Math.floor(v / high) * high;
    const i = Math.min(across - 1, u | 0), j = Math.min(high - 1, v | 0); u++; v++; let a = 9, b = 9;
    for (let q = j * W + i, r = 0; r < 3; r++, q += W) for (let k = q; k < q + 3; k++) { const dx = px[k] - u, dy = py[k] - v, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    a = Math.sqrt(a); each(o, a, Math.sqrt(b) - a);
  }
}
// Soft shapes on a grid that wraps, several sizes of them.
function soft(first, next, octaves) {
  const out = new Float32Array(ALL), from = new Uint8Array(S), to = new Uint8Array(S), part = new Float32Array(S); let much = 1;
  for (let k = 0, n = first; k < octaves; k++, n *= 2, much *= 0.5) {
    const at = Float32Array.from({ length: n * n }, next); for (let x = 0; x < S; x++) { const u = (x / S) * n, i = u | 0, a = u - i; from[x] = i; to[x] = (i + 1) % n; part[x] = a * a * (3 - 2 * a); }
    for (let y = 0, o = 0; y < S; y++) { const j = from[y] * n, l = to[y] * n, w = part[y]; for (let x = 0; x < S; x++, o++) { const i = from[x], m = to[x], q = part[x], a = at[j + i] + (at[j + m] - at[j + i]) * q, b = at[l + i] + (at[l + m] - at[l + i]) * q; out[o] += much * (a + (b - a) * w - 0.5); } }
  }
  return out;
}
// Every value for its rank among all of them, into every fourth byte of `out`.
function level(field, out, plane) {
  let lo = Infinity, hi = -Infinity; for (let o = 0; o < ALL; o++) { const v = field[o]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const count = new Uint32Array(8193), by = 8191 / (hi - lo); for (let o = 0; o < ALL; o++) count[((field[o] - lo) * by | 0) + 1]++; for (let k = 1; k < count.length; k++) count[k] += count[k - 1];
  for (let o = 0; o < ALL; o++) out[o * 4 + plane] = (count[(field[o] - lo) * by | 0] * 256) / ALL;
}

let data = null;
function drawn() {
  if (data) return data; const { next } = dice(20261), bend = [soft(5, next, 3), soft(5, next, 3)], patch = soft(4, next, 5); for (const f of bend) for (let o = 0; o < ALL; o++) f[o] *= 34;
  const web = (list) => { const f = patch.map((v) => v * 0.5); for (const [across, high, much, wide] of list) cells(across, high, next, bend, (o, near, rim) => { f[o] += much * Math.exp(-rim / wide); }); return f; };
  const out = new Uint8Array(ALL * 4), dots = new Float32Array(ALL);
  level(web([[9, 9, 1, 0.16], [21, 21, 0.72, 0.17], [47, 47, 0.42, 0.2]]), out, 0); level(patch, out, 1); cells(90, 90, next, null, (o, near) => { dots[o] = -near; }); level(dots, out, 2);
  level(web([[4, 13, 1, 0.16], [10, 29, 0.7, 0.18], [26, 61, 0.4, 0.2]]), out, 3); return (data = out);
}
export function laceTexture(sharp = 4) {
  const t = new THREE.DataTexture(drawn(), S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = sharp; t.needsUpdate = true; return t;
}
