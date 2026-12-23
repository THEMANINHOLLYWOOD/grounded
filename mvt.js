// Vector map tiles, read directly: OpenFreeMap's planet (OpenStreetMap data, OpenMapTiles schema). A tile is a protocol buffer.
//   tile(z, x, y, layers) -> { layer: [{ t: 1 point | 2 line | 3 area, p: properties, g: [[x, y, x, y, ...] in 0..1 of the tile] }] }
let base = null;
const source = () => (base ||= fetch('https://tiles.openfreemap.org/planet').then((r) => r.json()).then((j) => j.tiles[0]).catch((e) => { base = null; throw e; }));
export function decode(b, want) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), td = new TextDecoder(), out = {};
  const read = (i, end, on) => { const vi = () => { let v = 0, m = 1, c; do { c = b[i++]; v += (c & 127) * m; m *= 128; } while (c & 128); return v; }; while (i < end) { const t = vi(), f = t >>> 3, w = t & 7; if (w === 0) on(f, vi(), 0); else if (w === 2) { const n = vi(); on(f, i, i + n); i += n; } else if (w === 5) { on(f, dv.getFloat32(i, true), 0); i += 4; } else if (w === 1) { on(f, dv.getFloat64(i, true), 0); i += 8; } else return; } };
  const ints = (i, end) => { const o = []; while (i < end) { let v = 0, m = 1, c; do { c = b[i++]; v += (c & 127) * m; m *= 128; } while (c & 128); o.push(v); } return o; }, zz = (v) => (v % 2 ? -(v + 1) / 2 : v / 2);
  read(0, b.length, (f, s, e) => { if (f !== 3) return; let name = '', ext = 4096; const keys = [], vals = [], feats = []; read(s, e, (g, a, z) => { if (g === 1) name = td.decode(b.subarray(a, z)); else if (g === 2) feats.push([a, z]); else if (g === 3) keys.push(td.decode(b.subarray(a, z))); else if (g === 4) { let v = null; read(a, z, (h, x, y) => { v = h === 1 ? td.decode(b.subarray(x, y)) : h === 6 ? zz(x) : h === 7 ? !!x : x; }); vals.push(v); } else if (g === 5) ext = a; });
    if (want && !want.includes(name)) return; const L = out[name] = [];
    for (const [a, z] of feats) { let t = 0, tags = [], geo = []; read(a, z, (g, x, y) => { if (g === 2) tags = ints(x, y); else if (g === 3) t = x; else if (g === 4) geo = ints(x, y); }); const p = {}; for (let i = 0; i + 1 < tags.length; i += 2) p[keys[tags[i]]] = vals[tags[i + 1]];
      const G = []; let cur = null, x = 0, y = 0, i = 0; while (i < geo.length) { const c = geo[i++], id = c & 7, n = c >>> 3; if (id === 7) { if (cur) cur.push(cur[0], cur[1]); continue; } for (let k = 0; k < n; k++) { x += zz(geo[i++]); y += zz(geo[i++]); if (id === 1) { cur = []; G.push(cur); } cur.push(x / ext, y / ext); } } L.push({ t, p, g: G }); } });
  return out;
}
export async function tile(z, x, y, want, signal) { const u = (await source()).replace('{z}', z).replace('{x}', x).replace('{y}', y), r = await fetch(u, { signal }); if (!r.ok) throw new Error('tile ' + r.status); return decode(new Uint8Array(await r.arrayBuffer()), want); }
