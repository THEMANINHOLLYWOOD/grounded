// ships.js: the ships of one map tile, fetched and read in the background (a module worker, so that the map never waits for it).
// The positions are the ships' own AIS reports, collected by Open Waters (https://openwaters.io/ais) and its sources. The page asks for
// them straight from each visitor's browser: their terms do not allow passing the raw positions on.
//   in  { id, z, x, y }     out  { id, ok, now, n, d: Float64Array of n x 11, names: [...], flags: '..' x n }
//   a row of d: mmsi, x, y (map units, y to the north), knots, course, heading (-1 unknown), age in s, length, beam, type (AIS code), class (0 A, 1 B)
import { decode } from './mvt.js';
import { W, HALF } from './geo.js';
export const COLS = 11, SHIPS = 'https://ais.openwaters.io/v1/vessels/tiles/';
export function read(buf, z, x, y) {
  const L = (decode(buf, ['vessels']).vessels || []).filter((f) => f.t === 1 && f.p.mmsi && (!f.p.kind || f.p.kind === 'vessel')), s = W / 2 ** z, d = new Float64Array(L.length * COLS), names = []; let flags = '';
  L.forEach((f, i) => { const p = f.p, [u, v] = f.g[0], o = i * COLS, num = (q, no) => (Number.isFinite(q) ? q : no); d[o] = p.mmsi; d[o + 1] = -HALF + (x + u) * s; d[o + 2] = HALF - (y + v) * s; d[o + 3] = num(p.sog, 0) > 60 ? 0 : num(p.sog, 0); d[o + 4] = num(p.cog, num(p.hdg, 0)); d[o + 5] = num(p.hdg, num(p.cog, -1)); d[o + 6] = num(p.age_s, 0); d[o + 7] = num(p.length, 0); d[o + 8] = num(p.beam, 0); d[o + 9] = num(p.type, 0); d[o + 10] = p.class === 'B' ? 1 : 0;
    names.push(String(p.name || '').replace(/[^\p{L}\p{N} .,'&/+()-]/gu, '').trim().slice(0, 28)); flags += /^[A-Z]{2}$/.test(p.flag || '') ? p.flag : '--'; });
  return { n: L.length, d, names, flags };
}
export async function load(z, x, y) { const r = await fetch(`${SHIPS}${z}/${x}/${y}?kind=vessel&max_age=30m`, { signal: AbortSignal.timeout(15000) }); if (r.status === 204 || r.status === 404) return { n: 0, d: new Float64Array(0), names: [], flags: '' }; if (!r.ok) throw new Error('ships ' + r.status); const b = new Uint8Array(await r.arrayBuffer()); return b.length ? read(b, z, x, y) : { n: 0, d: new Float64Array(0), names: [], flags: '' }; }
if (typeof document === 'undefined' && typeof self !== 'undefined' && typeof self.postMessage === 'function') self.onmessage = async (e) => { const { id, z, x, y } = e.data; try { const o = await load(z, x, y); self.postMessage({ id, ok: true, now: Date.now(), ...o }, [o.d.buffer]); } catch (err) { self.postMessage({ id, ok: false, why: String(err.message || err) }); } };
