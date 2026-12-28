// POST /api/ride : an address, and the drive between two places, for a group trip (crew.js). Asked with a body, so that nobody's address stands in
// an address or in a log. Nothing here is a price: that is Uber's or Lyft's to say, once their app is open.
//   { q, lat?, lon? }       -> { r: [{ n, a, lat, lon, h? }] }   places by that name, the ones near lat, lon first (Photon, over OpenStreetMap). h: a plain address
//   { from: [lat, lon], to: [lat, lon] } -> { s, m, p }          the drive: seconds with the roads free, metres, and the way (OSRM, over OpenStreetMap)
import crypto from 'node:crypto';
import { allow, readBody, send } from './_kv.js';
import { keep } from './_keep.js';
import { thin } from './world.js';
const UA = { 'user-agent': 'grounded-viewer (non-commercial)' }, DAY = 864e5, get = async (u, ms = 8000) => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
const ll = (a) => (Array.isArray(a) && a.length === 2 && a.every((v) => typeof v === 'number' && Number.isFinite(v)) && Math.abs(a[0]) <= 85 && Math.abs(a[1]) <= 180 ? a.map((v) => Math.round(v * 1e4) / 1e4) : null), far = (a, b) => { const k = Math.cos(a[0] * Math.PI / 180); return Math.hypot(a[0] - b[0], (a[1] - b[1]) * k) * 111.32; };
export function said(f) { // one answer of the place search, as somebody would write it
  const p = f && f.properties, c = f && f.geometry && f.geometry.coordinates; if (!p || !c) return null; const street = [p.housenumber, p.street].filter(Boolean).join(' '), n = p.name || street || p.city; if (!n) return null; const home = !p.name;
  return { n: String(n).slice(0, 80), a: [...new Set([!home && street !== n ? street : '', p.city || p.town || p.village || p.district || p.county, p.state || p.country].filter((x) => x && x !== n))].join(', ').slice(0, 60), lat: Math.round(c[1] * 1e5) / 1e5, lon: Math.round(c[0] * 1e5) / 1e5, ...(home ? { h: 1 } : {}) };
}
async function find(q, near) {
  const j = await get(`https://photon.komoot.io/api/?limit=8&lang=en${near ? `&lat=${near[0].toFixed(2)}&lon=${near[1].toFixed(2)}` : ''}&q=${encodeURIComponent(q)}`), seen = new Set(), r = [];
  for (const f of j.features || []) { const p = said(f), k = p && p.n.toLowerCase() + '|' + p.a; if (!p || seen.has(k)) continue; seen.add(k); r.push(p); } if (near) r.sort((x, y) => (far(near, [x.lat, x.lon]) > 150) - (far(near, [y.lat, y.lon]) > 150)); return r.slice(0, 5);
}
async function drive(a, b) {
  const at = `${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`; let j = null; for (const h of ['https://router.project-osrm.org/route/v1/driving/', 'https://routing.openstreetmap.de/routed-car/route/v1/driving/']) { try { j = await get(h + at); if (j.code === 'Ok') break; } catch { j = null; } }
  const w = j && j.code === 'Ok' && j.routes && j.routes[0]; if (!w) throw new Error('no way'); const P = w.geometry.coordinates.map(([x, y]) => [Math.round(y * 1e5) / 1e5, Math.round(x * 1e5) / 1e5]); return { s: Math.round(w.duration), m: Math.round(w.distance), p: thin(P, Math.max(6, w.distance / 3000)) };
}
export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('allow', 'POST'); return send(res, 405, { error: 'method' }); }
  try {
    const b = await readBody(req, 2048); if (!b) return send(res, 400, { error: 'bad' });
    if (typeof b.q === 'string') { const q = b.q.replace(/\s+/g, ' ').trim().slice(0, 120); if (q.length < 3) return send(res, 400, { error: 'short' }); if (!(await allow(req, 'pf', 500, 3600))) return send(res, 429, { error: 'slow' }); return send(res, 200, { r: await find(q, ll([b.lat, b.lon])) }); }
    const from = ll(b.from), to = ll(b.to); if (!from || !to) return send(res, 400, { error: 'bad' }); if (far(from, to) > 400) return send(res, 400, { error: 'far' }); if (!(await allow(req, 'dr', 200, 3600))) return send(res, 429, { error: 'slow' });
    const key = 'g:dr2:' + crypto.createHash('sha256').update(JSON.stringify([from, to])).digest('base64url').slice(0, 24); return send(res, 200, await keep(key, 30 * DAY, 90 * DAY, () => drive(from, to)));
  } catch { return send(res, 502, { error: 'unavailable' }); }
}
