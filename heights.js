// heights.js (a worker): one square of the world's height map in, metres out, as half floats the graphics card can read.
// Terrain Tiles on AWS (Mapzen), "terrarium" pictures: metres = red * 256 + green + blue / 256 - 32768
let pen = null; const f = new Float32Array(1), u = new Uint32Array(f.buffer), stop = new Map();
const half = (v) => { f[0] = v; const x = u[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112; return e <= 0 ? s : s | (e << 10) | ((x >>> 13) & 1023); };
onmessage = async ({ data: d }) => {
  if (d.stop) { const c = stop.get(d.stop); if (c) c.abort(); return; } const c = new AbortController(); stop.set(d.id, c);
  try {
    const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${d.z}/${d.x}/${d.y}.png`, { signal: c.signal }); if (!r.ok) throw new Error(r.status); const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    pen ||= new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true }); pen.drawImage(b, 0, 0); b.close(); const p = pen.getImageData(0, 0, 256, 256).data, o = new Uint16Array(65536); let top = 0;
    for (let i = 0; i < 65536; i++) { const m = p[i * 4] * 256 + p[i * 4 + 1] + p[i * 4 + 2] / 256 - 32768; o[i] = half(m < -60 ? -60 : m); if (m > top) top = m; } postMessage({ id: d.id, o, top }, [o.buffer]);
  } catch (e) { postMessage({ id: d.id, err: String(e && e.message || e) }); } finally { stop.delete(d.id); }
};
