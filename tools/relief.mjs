// Makes the picture of the planet's heights that relief.js shows from afar: node tools/relief.mjs out.png
// From Terrain Tiles on AWS (Mapzen; SRTM, GMTED2010, ETOPO1 and others). Kept in the site as /d/w1/relief.webp, lossless (cwebp -lossless).
import zlib from 'node:zlib'; import fs from 'node:fs';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u); return Buffer.from(await r.arrayBuffer()); };
// A PNG in, a PNG out, with nothing but zlib
function unpng(b) {
  let p = 8, w = 0, h = 0, type = 2; const z = []; while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8); if (t === 'IHDR') { w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12); type = b[p + 17]; } else if (t === 'IDAT') z.push(b.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const c = type === 6 ? 4 : type === 2 ? 3 : 1, s = zlib.inflateSync(Buffer.concat(z)), row = w * c, o = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) { const f = s[y * (row + 1)]; for (let x = 0; x < row; x++) { const v = s[y * (row + 1) + 1 + x], a = x >= c ? o[y * row + x - c] : 0, u = y ? o[(y - 1) * row + x] : 0, d = x >= c && y ? o[(y - 1) * row + x - c] : 0; let q = 0;
    if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1; else if (f === 4) { const e = a + u - d, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - d); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : d; } o[y * row + x] = v + q; } }
  return { w, h, c, d: o };
}
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function png(w, h, d) { // 8-bit grey
  const raw = Buffer.alloc((w + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w + 1)] = 4; for (let x = 0; x < w; x++) { const a = x ? d[y * w + x - 1] : 0, u = y ? d[(y - 1) * w + x] : 0, c = x && y ? d[(y - 1) * w + x - 1] : 0, e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); raw[y * (w + 1) + 1 + x] = d[y * w + x] - (pa <= pb && pa <= pc ? a : pb <= pc ? u : c); } }
  const chunk = (t, b) => { const o = Buffer.alloc(12 + b.length); o.writeUInt32BE(b.length, 0); o.write(t, 4, 'latin1'); b.copy(o, 8); let c = 0xffffffff; for (let i = 4; i < 8 + b.length; i++) c = CRC[(c ^ o[i]) & 255] ^ (c >>> 8); o.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + b.length); return o; };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// metres -> a byte: 96 is the shore; below it depth, above it height, both finer near the shore (relief.js undoes this)
const toByte = (m) => (m < 0 ? Math.round(95 - 95 * Math.sqrt(Math.min(1, -m / 8000))) : Math.round(96 + 159 * Math.sqrt(Math.min(1, m / 6500))));
async function relief() {
  const Z = 3, N = 1 << Z, S = N * 256, H = new Float32Array(S * S), todo = Array.from({ length: N * N }, (_, i) => i);
  await Promise.all(Array.from({ length: 12 }, async () => { for (let i; (i = todo.pop()) !== undefined;) { const x = i % N, y = (i / N) | 0, u = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`; let b; try { b = await get(u); } catch { b = await get(u); } const { w, c, d } = unpng(b); for (let r = 0; r < 256; r++) for (let q = 0; q < 256; q++) { const j = (r * w + q) * c; H[(y * 256 + r) * S + x * 256 + q] = d[j] * 256 + d[j + 1] + d[j + 2] / 256 - 32768; } } }));
  const W = 2048, V = 1024, o = Buffer.alloc(W * V), SOUTH = -66 * Math.PI / 180, NORTH = 85.2 * Math.PI / 180; for (let y = 0; y < V; y++) { const lat = (90 - (y + 0.5) * 180 / V) * Math.PI / 180, m = (1 - Math.asinh(Math.tan(clamp(lat, -1.4844, 1.4844))) / Math.PI) / 2 * S - 0.5, a = clamp(Math.floor(m), 0, S - 1), b = Math.min(S - 1, a + 1), k = clamp(m - a, 0, 1); for (let x = 0; x < W; x++) o[y * W + x] = lat < SOUTH || lat > NORTH ? 88 : Math.max(88, toByte(H[a * S + x] * (1 - k) + H[b * S + x] * k)); } // (the sea is flat: only the land's shape is shown, and nothing beyond the map's edge)
  return png(W, V, o);
}
fs.writeFileSync(process.argv[2], await relief());
