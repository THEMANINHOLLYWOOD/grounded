// GET /api/airport?id=SAN           one airport's layout: runways, taxiways, aprons, terminals and gates, in whole metres from the
//                                   airport's reference point (x east, y north). Asked only when someone goes into that airport;
//                                   built once from OpenStreetMap (ODbL, through the Overpass API) and kept, so the public
//                                   Overpass servers hear about an airport once in a long while. Where OpenStreetMap has nothing,
//                                   the runways alone come from OurAirports (public domain) and the answer says so.
// GET /api/airport?id=SAN&do=live   the aircraft on and around it right now (airplanes.live, adsb.fi or adsb.lol; see _src.js),
//                                   asked only while someone is looking, and shared by everyone looking for four seconds
// GET /api/airport?id=SAN&fmt=svg   the layout as a picture (for checking, and for cards)
// Nothing here is invented: a part the sources do not have is simply absent.
import AIRPORTS from './_airports.json' with { type: 'json' };
import FIELDS from './_fields.json' with { type: 'json' };
import { UA, nearField } from './_src.js';
import { kv, kvOn, send } from './_kv.js';

const BY = new Map(AIRPORTS.map((a) => [a[0], a]));
const rad = Math.PI / 180;
// metres per degree at a latitude (WGS84 series), so the page can turn metres back into the same degrees
export const scaleAt = (lat) => { const p = lat * rad; return { mlat: 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p), mlon: 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) }; };
const inPoly = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) { const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
const segDist = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
const edgeDist = (x, y, P) => { let d = Infinity; for (let i = 0; i + 3 < P.length; i += 2) d = Math.min(d, segDist(x, y, P[i], P[i + 1], P[i + 2], P[i + 3])); return d; };
// Douglas-Peucker on a flat [x, y, ...] line
function thin(p, tol) {
  const n = p.length / 2; if (n < 3) return p; const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
  while (st.length) { const [a, b] = st.pop(); let m = -1, md = tol; for (let i = a + 1; i < b; i++) { const d = segDist(p[2 * i], p[2 * i + 1], p[2 * a], p[2 * a + 1], p[2 * b], p[2 * b + 1]); if (d > md) { md = d; m = i; } } if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); } }
  const o = []; for (let i = 0; i < n; i++) if (keep[i]) o.push(p[2 * i], p[2 * i + 1]); return o;
}
const numTag = (v) => { const m = /^\s*(\d+(?:\.\d+)?)\s*(m|ft|')?\s*$/i.exec(v || ''); return m ? +m[1] * (m[2] && m[2] !== 'm' ? 0.3048 : 1) : 0; };
const clean = (s, n) => String(s || '').replace(/[^\p{L}\p{N} .,/&()'-]/gu, '').trim().slice(0, n);

// the airport as the page draws it, from Overpass elements (`out tags geom`) or, with none, from the OurAirports runways
export function layout(id, els) {
  const A = BY.get(id), F = FIELDS[id] || [null, '', []], lat0 = A[4], lon0 = A[5], { mlat, mlon } = scaleAt(lat0);
  const X = (lon) => (lon - lon0) * mlon, Y = (lat) => (lat - lat0) * mlat;
  const flat = (g) => { const o = []; for (const q of g || []) if (q && typeof q.lat === 'number') o.push(Math.round(X(q.lon)), Math.round(Y(q.lat))); return o; };
  const mid = (p) => { const i = (p.length >> 2) << 1; return [p[i], p[i + 1]]; }, closed = (p) => p.length >= 8 && p[0] === p[p.length - 2] && p[1] === p[p.length - 1];
  const own = F[2].map((r) => ({ ref: `${r[0]}/${r[1]}`, w: Math.round((r[6] || 150) * 0.3048), p: [Math.round(X(r[3])), Math.round(Y(r[2])), Math.round(X(r[5])), Math.round(Y(r[4]))] }));
  const reach = Math.max(1800, ...own.map((r) => Math.max(Math.hypot(r.p[0], r.p[1]), Math.hypot(r.p[2], r.p[3])) + 900));
  const out = { id, name: A[1], city: A[2], lat: lat0, lon: lon0, mlat, mlon, ele: F[0], icao: F[1], src: 'ourairports', rw: own, tw: [], ap: [], tm: [], gt: [], pk: [], bd: [] };
  if (!Array.isArray(els) || !els.length) return finish(out);
  // rings of a way or of a relation's outer members (stitched end to end)
  const rings = (e) => {
    if (e.type === 'way') return [flat(e.geometry)];
    const parts = (e.members || []).filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => flat(m.geometry)).filter((p) => p.length >= 4), done = [];
    while (parts.length) { let r = parts.shift(), go = true;
      while (go && !closed(r)) { go = false; for (let i = 0; i < parts.length; i++) { const q = parts[i], ex = r[r.length - 2], ey = r[r.length - 1];
        if (q[0] === ex && q[1] === ey) { r = r.concat(q.slice(2)); parts.splice(i, 1); go = true; break; }
        if (q[q.length - 2] === ex && q[q.length - 1] === ey) { const rev = []; for (let k = q.length - 2; k >= 0; k -= 2) rev.push(q[k], q[k + 1]); r = r.concat(rev.slice(2)); parts.splice(i, 1); go = true; break; } } }
      done.push(r); }
    return done;
  };
  const tag = (e, k) => (e.tags && e.tags[k]) || '';
  // which aerodrome outline is this airport's: by its codes, else the one around the reference point, else none
  const dromes = els.filter((e) => tag(e, 'aeroway') === 'aerodrome' && e.type !== 'node').map((e) => ({ e, r: rings(e).filter(closed) })).filter((d) => d.r.length);
  const mine = dromes.find((d) => tag(d.e, 'iata') === id || (F[1] && tag(d.e, 'icao') === F[1])) || dromes.find((d) => d.r.some((r) => inPoly(0, 0, r)));
  const others = dromes.filter((d) => d !== mine);
  const inside = (x, y, slack) => (mine ? mine.r.some((r) => inPoly(x, y, r) || edgeDist(x, y, r) < slack) : Math.hypot(x, y) < reach && !others.some((d) => d.r.some((r) => inPoly(x, y, r))));
  if (mine) out.bd = mine.r.map((r) => thin(r, 6));
  const rw = [];
  for (const e of els) {
    const k = tag(e, 'aeroway'); if (!k || k === 'aerodrome') continue;
    if (e.type === 'node') { const x = Math.round(X(e.lon)), y = Math.round(Y(e.lat)); if (!inside(x, y, 150)) continue;
      if (k === 'gate' && out.gt.length < 1500) out.gt.push([x, y, clean(tag(e, 'ref'), 8)]); else if (k === 'parking_position' && out.pk.length < 3000) out.pk.push([x, y]); continue; }
    for (const p of rings(e)) {
      if (p.length < 4) continue; const [mx, my] = mid(p); if (!inside(mx, my, k === 'runway' ? 400 : 150)) continue;
      if (k === 'runway') { if (closed(p) || tag(e, 'runway') === 'blast_pad' || tag(e, 'area') === 'yes') continue; rw.push({ ref: clean(tag(e, 'ref'), 12), w: Math.round(numTag(tag(e, 'width'))) || 0, p: thin(p, 1) }); }
      else if (k === 'taxiway' || k === 'taxilane') { if (closed(p) && tag(e, 'area') === 'yes') continue; if (out.tw.length < 5000) out.tw.push({ ref: clean(tag(e, 'ref'), 6), w: Math.round(numTag(tag(e, 'width'))) || (k === 'taxilane' ? 12 : 23), p: thin(p, 1) }); }
      else if (k === 'apron') { if (closed(p) && out.ap.length < 600) out.ap.push(thin(p, 2)); }
      else if (k === 'terminal') { if (closed(p) && out.tm.length < 200) out.tm.push({ n: clean(tag(e, 'name'), 40), p: thin(p, 1.5) }); }
      else if (k === 'parking_position') { if (out.pk.length < 3000) out.pk.push(mid(p)); }
    }
  }
  if (rw.length) { // OpenStreetMap's runways, with a width from OurAirports where the map gives none
    for (const r of rw) if (!r.w) { const o = own.find((q) => q.ref === r.ref || q.ref.split('/').reverse().join('/') === r.ref); r.w = o ? o.w : 45; }
    out.rw = rw; out.src = 'osm';
  } else if (out.tw.length || out.ap.length || out.tm.length) out.src = 'osm+ourairports';
  return finish(out);
}
function finish(o) { // how far it reaches, for the camera
  let r = 600; const see = (p) => { for (let i = 0; i < p.length; i += 2) r = Math.max(r, Math.hypot(p[i], p[i + 1])); };
  o.rw.forEach((x) => see(x.p)); o.tw.forEach((x) => see(x.p)); o.ap.forEach(see); o.tm.forEach((x) => see(x.p)); o.r = Math.round(r); return o;
}

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
export const query = (lat, lon, R) => `[out:json][timeout:25];(way["aeroway"~"^(runway|taxiway|taxilane|apron|terminal|aerodrome|parking_position)$"](around:${R},${lat},${lon});relation["aeroway"~"^(aerodrome|terminal|apron)$"](around:${R},${lat},${lon});node["aeroway"~"^(gate|parking_position)$"](around:${R},${lat},${lon}););out tags geom qt;`;
async function osm(id) {
  const A = BY.get(id), F = FIELDS[id] || [null, '', []], { mlat, mlon } = scaleAt(A[4]);
  const far = Math.max(0, ...F[2].flatMap((r) => [Math.hypot((r[3] - A[5]) * mlon, (r[2] - A[4]) * mlat), Math.hypot((r[5] - A[5]) * mlon, (r[4] - A[4]) * mlat)]));
  const body = 'data=' + encodeURIComponent(query(A[4], A[5], Math.round(Math.min(9000, Math.max(3000, far + 1500)))));
  const tried = [];
  for (const u of OVERPASS) {
    const host = new URL(u).host;
    try { const r = await fetch(u, { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body, signal: AbortSignal.timeout(13000) });
      if (!r.ok) { tried.push([host, r.status]); continue; } const j = await r.json(); if (j && Array.isArray(j.elements) && !/error|timed out/i.test(j.remark || '')) return { els: j.elements, tried };
      tried.push([host, 'remark: ' + String((j && j.remark) || 'no elements').slice(0, 80)]); } catch (e) { tried.push([host, String((e && e.name) || 'error')]); }
  }
  return { els: null, tried };
}
const MEM = new Map(); // per instance
async function field(id) {
  if (MEM.has(id)) return MEM.get(id);
  const key = 'g:apt:2:' + id;
  if (kvOn()) { try { const [v] = await kv([['GET', key]]); if (v) { const o = JSON.parse(v); MEM.set(id, o); return o; } } catch { /* build it */ } }
  const { els, tried } = await osm(id), o = layout(id, els); o.at = Date.now(); o.fresh = !!els; if (!els) o.tried = tried;
  if (els) { MEM.set(id, o); if (MEM.size > 60) MEM.delete(MEM.keys().next().value); if (kvOn()) { try { await kv([['SET', key, JSON.stringify(o), 'EX', String(45 * 86400)]]); } catch { /* next time */ } } }
  return o;
}

// one aircraft is a row: [0 hex, 1 callsign, 2 x and 3 y in metres from the reference point, 4 feet above the field (0 on the ground),
// 5 knots over the ground, 6 the way it is moving, 7 the way it points, 8 type, 9 registration, 10 seconds since that position,
// 11 on the ground (1) or not (0), 12 climb rate ft/min, 13 a ground vehicle (1), 14 its ADS-B size class (A1 light ... A5 heavy, A7 helicopter)]
export function rows(ac, id) {
  const A = BY.get(id), F = FIELDS[id] || [null], { mlat, mlon } = scaleAt(A[4]), ele = F[0] || 0, out = [], n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  for (const a of ac || []) {
    if (!a || n(a.lat) == null || n(a.lon) == null || (n(a.seen_pos) ?? 99) > 40) continue;
    const x = Math.round((a.lon - A[5]) * mlon), y = Math.round((a.lat - A[4]) * mlat), d = Math.hypot(x, y), g = a.alt_baro === 'ground', alt = g ? 0 : n(a.alt_baro) ?? n(a.alt_geom);
    if (d > 18000 || (!g && (alt == null || alt - ele > 7000))) continue;
    const cat = String(a.category || ''), veh = /^C[12]$/.test(cat); if (/^C[3-7]$/.test(cat)) continue;
    const trk = n(a.track) ?? n(a.true_heading) ?? n(a.mag_heading), hdg = n(a.true_heading) ?? n(a.mag_heading) ?? trk;
    out.push([String(a.hex || '').toLowerCase().replace(/[^0-9a-f~]/g, '').slice(0, 7), clean(a.flight, 8), x, y, g ? 0 : Math.max(0, Math.round(alt - ele)), Math.round(n(a.gs) ?? 0), trk == null ? null : Math.round(trk), hdg == null ? null : Math.round(hdg),
      clean(a.t, 4), clean(a.r, 8), Math.round(n(a.seen_pos) ?? 0), g ? 1 : 0, n(a.baro_rate) == null ? null : Math.round(a.baro_rate), veh ? 1 : 0, /^[A-C][0-7]$/.test(cat) ? cat : '']);
    if (out.length >= 400) break;
  }
  return out;
}

export function svg(o) {
  const R = o.r + 150, S = 900 / (2 * R), P = (p) => { let s = ''; for (let i = 0; i < p.length; i += 2) s += `${i ? 'L' : 'M'}${((p[i] + R) * S).toFixed(1)} ${((R - p[i + 1]) * S).toFixed(1)}`; return s; };
  let h = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 900" width="900" height="900"><rect width="900" height="900" fill="#fff"/>`;
  for (const b of o.bd) h += `<path d="${P(b)}Z" fill="none" stroke="#d5d8dd" stroke-dasharray="4 4"/>`;
  for (const a of o.ap) h += `<path d="${P(a)}Z" fill="#f1f2f4"/>`;
  for (const t of o.tw) h += `<path d="${P(t.p)}" fill="none" stroke="#c9cdd3" stroke-width="${Math.max(0.8, t.w * S).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  for (const r of o.rw) h += `<path d="${P(r.p)}" fill="none" stroke="#8b9098" stroke-width="${Math.max(1.5, r.w * S).toFixed(1)}"/>`;
  for (const t of o.tm) h += `<path d="${P(t.p)}Z" fill="#fff" stroke="#23272e" stroke-width="1"/>`;
  for (const g of o.gt) h += `<circle cx="${((g[0] + R) * S).toFixed(1)}" cy="${((R - g[1]) * S).toFixed(1)}" r="1.4" fill="#f4623a"/>`;
  return h + `<text x="14" y="26" font-family="system-ui,sans-serif" font-size="15" font-weight="600" fill="#16181d">${o.id} · ${o.src}</text><text x="14" y="44" font-family="system-ui,sans-serif" font-size="11" fill="#6b7078">${o.rw.length} runways · ${o.tw.length} taxiways · ${o.ap.length} aprons · ${o.tm.length} terminals · ${o.gt.length} gates · ${(2 * R / 1000).toFixed(1)} km across</text></svg>`;
}

export default async function handler(req, res) {
  try {
    const q = new URL(req.url, 'http://x').searchParams, id = String(q.get('id') || '').toUpperCase();
    if (!/^[A-Z0-9]{3}$/.test(id) || !BY.has(id)) return send(res, 404, { error: 'no such airport' }, 'public, max-age=300');
    if (q.get('do') === 'live') {
      const A = BY.get(id), L = await nearField(A[4], A[5], 10);
      return send(res, 200, { id, now: L.now, src: L.src, ok: !!L.ac, ac: rows(L.ac, id) }, 'public, max-age=2, s-maxage=4, stale-while-revalidate=15');
    }
    const o = await field(id), cc = o.fresh === false ? 'public, max-age=60, s-maxage=600' : 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=2592000';
    if (q.get('fmt') === 'svg') { res.statusCode = 200; res.setHeader('content-type', 'image/svg+xml'); res.setHeader('cache-control', cc); res.setHeader('x-robots-tag', 'noindex'); return res.end(svg(o)); }
    return send(res, 200, o, cc);
  } catch { return send(res, 502, { error: 'lookup failed' }); }
}
