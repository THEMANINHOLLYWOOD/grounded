// One tile of the paper, which fits to itself on every side: [fibres, wash] for every point, 0 to 255. It is worked out in
// numbers and not painted, so it can be made beside the page and is still there when a browser has taken its graphics away.
export const TILE = 512;
export function tile(size = TILE, seed = 10) {
  let s = seed; const dice = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const fibre = new Float32Array(size * size), out = new Uint8Array(size * size * 2), wrap = (v) => ((v % size) + size) % size;
  // the fibres: short threads that bend a little, some lighter and some darker than the rest, each as fine as a point
  for (let n = 0; n < size * 9; n++) {
    let x = dice() * size, y = dice() * size, a = dice() * Math.PI * 2; const long = 8 + dice() * 34, bend = (dice() - 0.5) * 0.12, much = (dice() - 0.5) * 1.5;
    for (let i = 0; i < long; i++) {
      const u = Math.floor(x), v = Math.floor(y), fx = x - u, fy = y - v, k = much * Math.sin((Math.PI * (i + 0.5)) / long), x0 = wrap(u), x1 = wrap(u + 1), y0 = wrap(v) * size, y1 = wrap(v + 1) * size;
      fibre[y0 + x0] += k * (1 - fx) * (1 - fy); fibre[y0 + x1] += k * fx * (1 - fy); fibre[y1 + x0] += k * (1 - fx) * fy; fibre[y1 + x1] += k * fx * fy; x += Math.cos(a); y += Math.sin(a); a += bend;
    }
  }
  // the wash: soft clouds in three sizes
  const cloud = [[3, 0.55], [7, 0.3], [17, 0.15]].map(([cells, much]) => { const at = Float32Array.from({ length: cells * cells }, () => dice() - 0.5); return (x, y) => { const u = (x / size) * cells, v = (y / size) * cells, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), p = (m, n) => at[(n % cells) * cells + (m % cells)]; return much * ((p(i, j) * (1 - a) + p(i + 1, j) * a) * (1 - b) + (p(i, j + 1) * (1 - a) + p(i + 1, j + 1) * a) * b); }; });
  let mean = 0, wide = 0; for (const v of fibre) mean += v / fibre.length; for (const v of fibre) wide += (v - mean) ** 2 / fibre.length; wide = Math.sqrt(wide) || 1;
  const byte = (v) => Math.max(0, Math.min(255, Math.round(128 + v)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = y * size + x; out[i * 2] = byte(((fibre[i] - mean) / wide) * 34 + (dice() - 0.5) * 26); out[i * 2 + 1] = byte(cloud.reduce((n, f) => n + f(x, y), 0) * 255); }
  return out;
}
