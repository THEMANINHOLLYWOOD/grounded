// puffs.js (in the worker, skyland.js): what clouds are made of (skies.js). 64 points to a side, repeating: heaps (soft noise pressed up by cells) and three sizes
// of puffs. The smaller sizes are the largest one read twice and four times as fast, so only one of them has to be worked out.
export function puffs(n = 64) {
  let s = 90210; const next = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }, k = 4, P = Float32Array.from({ length: k * k * k * 3 }, next), Q = Float32Array.from({ length: k * k * k }, next), big = new Float32Array(n * n * n), soft = new Float32Array(n * n * n), e = n / k;
  for (let c = 0; c < k; c++) for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) {
    const px = [], py = [], pz = []; for (let l = -1; l < 2; l++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const o = (((c + l + k) % k) * k * k + ((b + j + k) % k) * k + (a + i + k) % k) * 3; px.push(i + P[o]); py.push(j + P[o + 1]); pz.push(l + P[o + 2]); }
    const g = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => Q[(((c + (q >> 2)) % k) * k + (b + ((q >> 1) & 1)) % k) * k + (a + (q & 1)) % k]);
    for (let z = 0; z < e; z++) for (let y = 0; y < e; y++) for (let x = 0; x < e; x++) { const u = x / e, v = y / e, w = z / e; let m = 9; for (let q = 0; q < 27; q++) { const X = px[q] - u, Y = py[q] - v, Z = pz[q] - w, d = X * X + Y * Y + Z * Z; if (d < m) m = d; }
      const o = ((c * e + z) * n + b * e + y) * n + a * e + x, f = u * u * (3 - 2 * u), h = v * v * (3 - 2 * v), i = w * w * (3 - 2 * w), A = g[0] + (g[1] - g[0]) * f, B = g[2] + (g[3] - g[2]) * f, C = g[4] + (g[5] - g[4]) * f, D = g[6] + (g[7] - g[6]) * f, E = A + (B - A) * h, F = C + (D - C) * h; big[o] = 1 - Math.min(1, Math.sqrt(m)); soft[o] = E + (F - E) * i; } }
  const out = new Uint8Array(n * n * n * 4), M = n - 1, to = (v) => 255 * Math.min(1, Math.max(0, v)); let o = 0; for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const at = (r) => (((z * r) & M) * n + ((y * r) & M)) * n + ((x * r) & M), i = at(1), j = at(2), l = at(4), a = big[i], b = big[j], c = big[l], p = soft[i] * 0.55 + soft[j] * 0.3 + soft[l] * 0.15, w = a * 0.62 + b * 0.26 + c * 0.12; out[o++] = to((p * 0.55 + w * 0.75 - 0.22) * 1.25); out[o++] = to(w * 1.15); out[o++] = to((b * 0.65 + c * 0.35) * 1.1); out[o++] = to(c); }
  return out;
}
