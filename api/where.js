// GET /api/where : roughly where the visitor is, so that the map can open on their part of the country. It is the city the network
// address belongs to, as the platform already works it out for every request: nothing is looked up, asked for or kept, and the
// position is rounded to about ten kilometres. Empty where it is not known (and in local previews).
export function where(h) {
  const n = (k) => { const v = parseFloat(h['x-vercel-ip-' + k]); return Number.isFinite(v) ? Math.round(v * 10) / 10 : null; }, lat = n('latitude'), lon = n('longitude'); let city = String(h['x-vercel-ip-city'] || ''); try { city = decodeURIComponent(city); } catch { /* as it came */ }
  return lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180 ? {} : { lat, lon, city: city.replace(/[<>&"]/g, '').slice(0, 48), country: String(h['x-vercel-ip-country'] || '').slice(0, 2) };
}
export default function handler(req, res) { res.statusCode = 200; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'private, no-store'); res.end(JSON.stringify(where(req.headers || {}))); }
