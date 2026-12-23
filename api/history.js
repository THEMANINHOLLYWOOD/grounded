// GET /api/history?w=1          -> { on, every, idx: [[t, planes], ...] } the snapshots of the last 25 hours (see _hist.js)
// GET /api/history?w=1&t=<unix> -> one snapshot, in columns (packed.js; every flight at that moment). It never changes and is cached for a year
// Without w=1 both say what flew over America alone, the snapshot in rows: for the pages of the older map (air.html, classic.html)
import { histOn, index, stored, snapshot, EVERY } from './_hist.js';
import { america } from './_sky.js';

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json');
  try {
    const q = new URL(req.url, 'http://x').searchParams, t = q.get('t'), world = q.get('w') === '1';
    if (t != null) {
      let s = /^\d{9,11}$/.test(t) ? await (world ? stored : snapshot)(+t) : null; if (s && !world) s = JSON.stringify({ t: s.t, ac: s.ac.filter((r) => america(r[2], r[3])).map((r) => r.slice(0, 8)) });
      if (!s) { res.statusCode = 404; res.setHeader('cache-control', 'no-store'); res.end('{"error":"no such snapshot"}'); return; }
      res.setHeader('cache-control', 'public, max-age=31536000, s-maxage=31536000, immutable'); res.end(s); return;
    }
    const idx = (await index()).map((x) => [x[0], world ? x[1] : x[2]]);
    res.setHeader('cache-control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=300');
    res.end(JSON.stringify({ on: histOn(), every: EVERY, idx }));
  } catch (e) {
    res.statusCode = 502; res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify({ error: 'history unavailable', on: histOn(), idx: [] }));
  }
}
