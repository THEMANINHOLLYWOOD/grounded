// GET /api/history          -> { on, every, idx: [[t, planes], ...] } the snapshots of the last 25 hours (see _hist.js)
// GET /api/history?t=<unix> -> { t, ac: [[hex, callsign, lat, lon, ft, kt, track, type], ...] } one snapshot (never changes, cached for a year)
import { histOn, index, snapshot, EVERY } from './_hist.js';

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json');
  try {
    const t = new URL(req.url, 'http://x').searchParams.get('t');
    if (t != null) {
      const s = /^\d{9,11}$/.test(t) ? await snapshot(+t) : null;
      if (!s) { res.statusCode = 404; res.setHeader('cache-control', 'no-store'); res.end('{"error":"no such snapshot"}'); return; }
      res.setHeader('cache-control', 'public, max-age=31536000, s-maxage=31536000, immutable'); res.end(JSON.stringify(s)); return;
    }
    const idx = await index();
    res.setHeader('cache-control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=300');
    res.end(JSON.stringify({ on: histOn(), every: EVERY, idx }));
  } catch (e) {
    res.statusCode = 502; res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify({ error: 'history unavailable', on: histOn(), idx: [] }));
  }
}
