// GET /api/world?k=KIND : the whole world, for the globe, the flat map and the city models. All open data, made small here and kept at
// the CDN and in the store, so that a city is looked up once and not once per visitor.
//   k=planes             every aircraft being received right now, anywhere (OpenSky Network) -> binary, see packPlanes(); when OpenSky
//                      turns this server away, {parts: n}, and k=planes&p=0..n-1 gives the busiest skies from adsb.lol and adsb.fi
//   k=lines&lat=&lon=    a city's metro, light rail, trams, commuter trains, funiculars, cable cars and ferries (OpenStreetMap)
//   k=bus&lat=&lon=      the bus routes through the middle of it (OpenStreetMap)
//   k=veh&lat=&lon=      where its buses, trams and trains are now, where the city publishes that (GTFS Realtime feeds in the Mobility Database)
//   k=spots&lat=&lon=    what can be booked or rented nearby: skydiving, diving, karting, boats, cars, scooters (OpenStreetMap)
//   k=find&q=            a place by name (Open-Meteo geocoding, from GeoNames)
import zlib from 'node:zlib';
import { kv, kvOn } from './_kv.js';
const UA = { 'user-agent': 'grounded-viewer (non-commercial)' }, DAY = 864e5;
async function get(url, as = 'buf', ms = 15000, o = {}) {
  const r = await fetch(url, { ...o, headers: { ...UA, ...o.headers }, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return as === 'json' ? r.json() : as === 'text' ? r.text() : Buffer.from(await r.arrayBuffer());
}
// ---- a thing looked up once: in memory, then the store, then the source. Old copies are used while a source is down
const MEM = new Map();
async function keep(key, fresh, stale, make) {
  let c = MEM.get(key); if (!c && kvOn()) { try { const [raw] = await kv([['GET', key]]); if (raw) { const i = raw.indexOf(':'); c = { t: +raw.slice(0, i), v: JSON.parse(zlib.gunzipSync(Buffer.from(raw.slice(i + 1), 'base64')).toString()) }; } } catch { /* ask the source */ } }
  if (c && Date.now() - c.t < fresh) { MEM.set(key, c); return c.v; }
  try { const v = await make(); c = { t: Date.now(), v }; if (MEM.size > 60) MEM.delete(MEM.keys().next().value); MEM.set(key, c);
    if (kvOn()) { const z = zlib.gzipSync(JSON.stringify(v)).toString('base64'); if (z.length < 900000) await kv([['SET', key, c.t + ':' + z, 'EX', String(Math.round(stale / 1000))]]).catch(() => {}); } return v;
  } catch (e) { if (c && Date.now() - c.t < stale) return c.v; throw e; }
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---- aircraft: a float64 time (seconds), then 18 bytes each: latitude and longitude (int16, whole turn = 65536), height / 50 m (uint8),
// speed / 2 m/s (uint8), heading (uint8, whole turn = 256), age in seconds (uint8), call sign (8 characters), two spare
export function packPlanes(time, states) {
  const L = states.filter((s) => s[5] != null && s[6] != null && !s[8] && (s[9] || 0) > 25), b = Buffer.alloc(8 + L.length * 18); b.writeDoubleLE(time, 0);
  L.forEach((s, i) => { const o = 8 + i * 18; b.writeInt16LE(Math.round(s[6] / 180 * 32767), o); b.writeInt16LE(Math.round(s[5] / 180 * 32767), o + 2); b[o + 4] = clamp(Math.round((s[7] ?? s[13] ?? 0) / 50), 0, 255); b[o + 5] = clamp(Math.round((s[9] || 0) / 2), 0, 255); b[o + 6] = Math.round((s[10] || 0) / 360 * 256) & 255; b[o + 7] = clamp(Math.round(time - (s[3] || time)), 0, 255); b.write(String(s[1] || '').trim().slice(0, 8).padEnd(8), o + 8, 'latin1'); });
  return b;
}
// OpenSky lets an address without an account ask about 100 times a day, so one answer is shared by everyone for 15 minutes; the page moves
// each aircraft along its heading in between, and says how old the positions are
// OpenSky turns some cloud servers away. Then: circles of 250 nautical miles over the busiest skies, from the two open feeds, a request a second to each
export const SKIES = [[51, 0], [50, 8], [41, 2], [42, 13], [47, 18], [56, 12], [39, 28], [53, -7], [25, 53], [22, 41], [28, 77], [19, 73], [13, 79], [14, 101], [2, 104], [-6, 107], [23, 113], [31, 121], [39, 117], [30, 104], [36, 128], [35, 138], [14, 121], [-34, 150], [-37, 174], [-26, 28], [30, 31], [-23, -46], [5, -74], [20, -99], [41, -74], [27, -81], [41, -88], [33, -97], [35, -118], [46, -122]];
export const states = (ac, now) => ac.filter((a) => a.hex && a.lat != null && a.alt_baro !== 'ground').map((a) => [a.hex, a.flight || '', '', Math.round(now - (a.seen_pos || 0)), Math.round(now), a.lon, a.lat, (+a.alt_baro || +a.alt_geom || 0) * 0.3048, false, (a.gs || 0) * 0.514444, a.track || 0]);
// The page asks for them in PARTS small answers, spread around the globe, so the first planes show within a second or two and no visitor waits for all
export const PARTS = 9;
const part = (p) => keep(`g:w:sky:${p}`, 12 * 60e3, 45 * 60e3, async () => { const H = ['https://api.adsb.lol/v2', 'https://opendata.adsb.fi/api/v3'], by = new Map(), now = Date.now() / 1000, Q = SKIES.filter((_, i) => i % PARTS === p); let ok = 0;
  const ask = async (h, [la, lo]) => { const j = await get(`${h}/lat/${la}/lon/${lo}/dist/250`, 'json', 7000); for (const s of states(j.ac || j.aircraft || [], Date.now() / 1000)) by.set(s[0], s); ok++; }, rest = (ms) => new Promise((r) => setTimeout(r, ms));
  await Promise.all(H.map(async (h, i) => { for (const c of Q.filter((_, n) => n % 2 === i)) { await ask(h, c).catch(async () => { await rest(1100); await ask(H[1 - i], c).catch(() => {}); }); await rest(1100); } }));
  if (!ok) throw new Error('no aircraft just now'); return packPlanes(Math.round(now), [...by.values()]).toString('base64'); });
let shut = 0; // when OpenSky last turned this server away: it is not asked again for an hour
const planes = async () => { if (Date.now() < shut) return ''; try { return await keep('g:w:planes', 15 * 60e3, 45 * 60e3, async () => { const j = await get('https://opensky-network.org/api/states/all', 'json', 6000); if (!j.states || j.states.length < 500) throw new Error('no aircraft just now'); return packPlanes(j.time, j.states).toString('base64'); }); } catch { shut = Date.now() + 3600e3; return ''; } };

// ---- OpenStreetMap
let calm = 0;
async function osm(q, ms = 45000) {
  if (Date.now() < calm) throw new Error('the open map is busy'); let err;
  for (const u of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) { try { const raw = await get(u, 'text', ms, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'content-type': 'application/x-www-form-urlencoded' } }); if (raw[0] !== '{') throw new Error('the open map is busy'); const j = JSON.parse(raw); if (j.remark && /error|timed out/i.test(j.remark) && !j.elements.length) throw new Error('the open map ran out of time'); return j.elements || []; } catch (e) { err = e; if (/^429/.test(e.message)) calm = Date.now() + 20000; } }
  throw err;
}
const M = 111320, box = (lat, lon, km) => { const a = km / 111.32, o = a / Math.max(0.2, Math.cos(lat * Math.PI / 180)); return [lat - a, lon - o, lat + a, lon + o].map((v) => v.toFixed(4)).join(','); };
// the pieces of a route joined into as few long lines as they make
export function stitch(ways) {
  const near = (a, b) => Math.abs(a[0] - b[0]) < 2e-5 && Math.abs(a[1] - b[1]) < 2e-5, out = []; let cur = null;
  for (const w of ways) { if (w.length < 2) continue; if (cur) { const e = cur[cur.length - 1], s = cur[0]; if (near(e, w[0])) { cur.push(...w.slice(1)); continue; } if (near(e, w[w.length - 1])) { cur.push(...w.slice(0, -1).reverse()); continue; }
    if (!cur.joined && near(s, w[0])) { cur.reverse(); cur.push(...w.slice(1)); cur.joined = true; continue; } if (!cur.joined && near(s, w[w.length - 1])) { cur.reverse(); cur.push(...w.slice(0, -1).reverse()); cur.joined = true; continue; } } cur = w.slice(); out.push(cur); }
  return out;
}
export function thin(L, tol) { // Douglas-Peucker, in metres
  if (L.length < 3) return L; const kx = Math.cos(L[0][0] * Math.PI / 180) * M, on = new Uint8Array(L.length), st = [[0, L.length - 1]]; on[0] = on[L.length - 1] = 1;
  while (st.length) { const [a, b] = st.pop(), ax = L[a][1] * kx, ay = L[a][0] * M, dx = L[b][1] * kx - ax, dy = L[b][0] * M - ay, l = dx * dx + dy * dy || 1; let m = 0, at = -1; for (let i = a + 1; i < b; i++) { const px = L[i][1] * kx - ax, py = L[i][0] * M - ay, t = clamp((px * dx + py * dy) / l, 0, 1), d = Math.hypot(px - t * dx, py - t * dy); if (d > m) { m = d; at = i; } } if (m > tol) { on[at] = 1; st.push([a, at], [at, b]); } }
  return L.filter((_, i) => on[i]);
}
const flat = (L) => { const o = []; let x = 0, y = 0; for (const [la, lo] of L) { const a = Math.round(la * 1e5), b = Math.round(lo * 1e5); o.push(a - y, b - x); y = a; x = b; } return o; }; // steps of 0.00001 degree: [lat, lon, dlat, dlon, ...]
const span = (L) => { let s = 0; for (let i = 1; i < L.length; i++) s += Math.hypot((L[i][0] - L[i - 1][0]) * M, (L[i][1] - L[i - 1][1]) * M * Math.cos(L[i][0] * Math.PI / 180)); return s; };
const NAMED = { red: '#d9413a', blue: '#2f6fc4', green: '#2f9d5c', yellow: '#e8b92e', orange: '#ee8130', purple: '#7d4fa8', violet: '#7d4fa8', brown: '#8a5a3c', pink: '#e07aa5', black: '#33383f', grey: '#8d939b', gray: '#8d939b', silver: '#a7adb5', gold: '#c9a23a', cyan: '#35a7c4', magenta: '#c43f8e', lime: '#9ac43a', navy: '#2b4a80', teal: '#2f8f8b', maroon: '#8b3038', turquoise: '#3dbdb0', white: '' };
const colour = (c) => { c = String(c || '').trim().toLowerCase(); return /^#?[0-9a-f]{6}$/.test(c) ? '#' + c.replace('#', '') : /^#?[0-9a-f]{3}$/.test(c) ? '#' + [...c.replace('#', '')].map((x) => x + x).join('') : NAMED[c] || ''; };
export const mins = (t) => { const s = String(t || ''); const m = /^(\d+):(\d+)(?::(\d+))?$/.exec(s); const v = m ? +m[1] * 60 + +m[2] + (+m[3] || 0) / 60 : parseFloat(s); return v > 0 && v < 240 ? Math.round(v * 10) / 10 : 0; };
const link = (t) => { const u = t.website || t['contact:website'] || t.url || ''; return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u.slice(0, 200) : ''; };
export function routes(els, tol = 7) {
  const by = new Map(); for (const r of els) { if (r.type !== 'relation') continue; const t = r.tags || {}, kind = t.route, parts = [], stops = [];
    for (const m of r.members || []) { if (m.type === 'way' && m.geometry && !/platform|stop/.test(m.role || '')) { let seg = []; for (const p of m.geometry) { if (p) seg.push([p.lat, p.lon]); else { if (seg.length > 1) parts.push(seg); seg = []; } } if (seg.length > 1) parts.push(seg); } else if (m.type === 'node' && /stop/.test(m.role || '') && m.lat != null) stops.push([m.lat, m.lon]); }
    const L = stitch(parts).filter((x) => span(x) > 120); if (!L.length) continue; const len = L.reduce((s, x) => s + span(x), 0), ref = String(t.ref || t.short_name || '').slice(0, 12), key = `${kind}|${t.network || t.operator || ''}|${ref || t.name || r.id}`, one = { kind, ref, name: String(t['name:en'] || t.name || ref).slice(0, 90), net: String(t.network || t.operator || '').slice(0, 60), from: String(t['from:en'] || t.from || '').slice(0, 50), to: String(t['to:en'] || t.to || '').slice(0, 50), c: colour(t.colour), every: mins(t.interval || t.headway), url: link(t), len, L, stops };
    const o = by.get(key); if (!o || len > o.len * 1.05) by.set(key, { ...one, c: one.c || (o ? o.c : ''), every: one.every || (o ? o.every : 0) }); else { o.c = o.c || one.c; o.every = o.every || one.every; } }
  return [...by.values()].map(({ L, stops, len, ...r }) => ({ ...r, km: Math.round(len / 100) / 10, p: L.map((x) => flat(thin(x, tol))), s: flat(stops) }));
}
export const lines = (lat, lon) => keep(`g:w:lines2:${lat},${lon}`, 30 * DAY, 120 * DAY, async () => {
  const B = box(lat, lon, 19), els = await osm(`[out:json][timeout:40][maxsize:134217728];(relation[type=route][route~"^(subway|light_rail|monorail|tram|funicular|ferry)$"](${B});relation[type=route][route=train][service~"commuter|urban|regional|airport"](${B}););out geom(${B});way[aerialway~"^(cable_car|gondola)$"](${B});out geom;node[railway~"^(station|halt)$"][name](${B});out;node[railway=tram_stop][name](${B});out 900;`);
  const L = routes(els); for (const w of els) if (w.type === 'way' && w.geometry) { const g = w.geometry.map((p) => [p.lat, p.lon]); if (span(g) > 250) L.push({ kind: 'aerial', ref: '', name: String(w.tags['name:en'] || w.tags.name || 'Cable car').slice(0, 90), net: String(w.tags.operator || '').slice(0, 60), from: '', to: '', c: colour(w.tags.colour), every: 0, url: link(w.tags), km: Math.round(span(g) / 100) / 10, p: [flat(g)], s: [] }); }
  const rank = { subway: 0, light_rail: 1, monorail: 1, tram: 2, train: 3, funicular: 4, aerial: 4, ferry: 5 }; L.sort((a, b) => rank[a.kind] - rank[b.kind] || b.km - a.km);
  const st = new Map(); for (const n of els) if (n.type === 'node') { const t = n.tags, name = String(t['name:en'] || t.name).slice(0, 48), k = t.railway === 'tram_stop' ? 2 : t.station === 'subway' || t.subway === 'yes' ? 0 : 1, id = name + '|' + Math.round(n.lat * 200) + '|' + Math.round(n.lon * 200); const o = st.get(id); if (!o || k < o[2]) st.set(id, [Math.round(n.lat * 1e5) / 1e5, Math.round(n.lon * 1e5) / 1e5, k, name]); }
  return { lines: L.slice(0, 420), st: [...st.values()].slice(0, 2600), src: 'OpenStreetMap contributors' };
});
const bus = (lat, lon) => keep(`g:w:bus2:${lat},${lon}`, 30 * DAY, 120 * DAY, async () => ({ lines: routes(await osm(`[out:json][timeout:40][maxsize:134217728];relation[type=route][route~"^(bus|trolleybus|share_taxi)$"](around:1800,${lat},${lon});out geom(${box(lat, lon, 9)}) 260;`), 12).sort((a, b) => b.km - a.km).slice(0, 170), src: 'OpenStreetMap contributors' }));

// ---- live vehicles: GTFS Realtime, read directly (a protocol buffer: field numbers and wire types, no library)
export function pb(b, on, i = 0, end = b.length) { const vi = () => { let v = 0, m = 1, c; do { c = b[i++]; v += (c & 127) * m; m *= 128; } while (c & 128 && i < end); return v; };
  while (i < end) { const t = vi(), f = Math.floor(t / 8), w = t & 7; if (w === 0) on(f, vi()); else if (w === 1) { on(f, b.readDoubleLE(i)); i += 8; } else if (w === 5) { on(f, b.readFloatLE(i)); i += 4; } else if (w === 2) { const n = vi(); on(f, b.subarray(i, Math.min(end, i + n))); i += n; } else break; } }
export function vehicles(b) {
  const out = []; pb(b, (f, e) => { if (f !== 2 || !Buffer.isBuffer(e)) return; const v = { id: '', route: '', label: '', lat: null, lon: null, hdg: -1, v: -1, t: 0 };
    pb(e, (g, x) => { if (g === 1) v.id = x.toString(); if (g !== 4) return; pb(x, (h, y) => { if (h === 1) pb(y, (k, z) => { if (k === 5) v.route = z.toString(); }); else if (h === 2) pb(y, (k, z) => { if (k === 1) v.lat = z; else if (k === 2) v.lon = z; else if (k === 3) v.hdg = z; else if (k === 5) v.v = z; }); else if (h === 5) v.t = y; else if (h === 8) pb(y, (k, z) => { if (k === 1) v.id = z.toString(); else if (k === 2) v.label = z.toString(); }); }); });
    if (v.lat && v.lon) out.push(v); }); return out;
}
export function csv(t) { const out = []; let row = [], q = false, s = ''; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { s += '"'; i++; } else q = false; } else s += c; } else if (c === '"') q = true; else if (c === ',') { row.push(s); s = ''; } else if (c === '\n') { row.push(s.replace(/\r$/, '')); out.push(row); row = []; s = ''; } else s += c; } if (s || row.length) { row.push(s); out.push(row); } return out; }
export function feeds(text) { // the open feeds with live positions: [address, who, south, north, west, east]
  const [h, ...R] = csv(text), at = (n) => h.indexOf(n), id = at('id'), by = new Map(R.map((r) => [r[id], r])), B = ['minimum_latitude', 'maximum_latitude', 'minimum_longitude', 'maximum_longitude'].map((n) => at('location.bounding_box.' + n)), F = { ty: at('data_type'), en: at('entity_type'), au: at('urls.authentication_type'), st: at('status'), re: at('static_reference'), u: at('urls.direct_download'), who: at('provider') }, out = [];
  for (const r of R) { if (r[F.ty] !== 'gtfs_rt' || !/\bvp\b/.test(r[F.en] || '') || !/^0?$/.test(r[F.au] || '') || /deprecated|inactive/.test(r[F.st] || '') || !/^https:\/\//.test(r[F.u] || '')) continue; let b = null; for (const s of [r, ...String(r[F.re] || '').split('|').map((x) => by.get(x))]) { if (!s || !s[B[0]]) continue; const q = B.map((i) => +s[i]); if (!q.every(Number.isFinite)) continue; b = b ? [Math.min(b[0], q[0]), Math.max(b[1], q[1]), Math.min(b[2], q[2]), Math.max(b[3], q[3])] : q; } if (b) out.push([r[F.u], String(r[F.who] || '').slice(0, 60), ...b.map((v) => Math.round(v * 100) / 100)]); }
  return out;
}
const catalogue = () => keep('g:w:feeds', DAY, 30 * DAY, async () => feeds(await get('https://files.mobilitydatabase.org/feeds_v2.csv', 'text', 30000))), LIVE = new Map();
async function feed(u) { const c = LIVE.get(u); if (c && Date.now() - c.t < 12000) return c.v; const v = get(u, 'buf', 7000).then((b) => vehicles(b[0] === 31 ? zlib.gunzipSync(b) : b)).catch(() => []); LIVE.set(u, { t: Date.now(), v }); if (LIVE.size > 80) LIVE.delete(LIVE.keys().next().value); return v; }
async function veh(lat, lon) {
  const kx = Math.cos(lat * Math.PI / 180), size = (f) => (f[3] - f[2]) * (f[5] - f[4]), m = 0.1, F = (await catalogue()).filter((f) => lat > f[2] - m && lat < f[3] + m && lon > f[4] - m && lon < f[5] + m).sort((a, b) => size(a) - size(b)).slice(0, 9), now = Date.now() / 1000, seen = new Set(), v = [], who = [];
  const all = await Promise.all(F.map((f) => feed(f[0]))); all.forEach((L, i) => { let n = 0; for (const x of L) { if (Math.hypot(x.lat - lat, (x.lon - lon) * kx) > 0.19 || (x.t && now - x.t > 900)) continue; const id = i + ':' + (x.id || x.label); if (seen.has(id)) continue; seen.add(id); if (v.length < 3500) { v.push([id, Math.round(x.lat * 1e5) / 1e5, Math.round(x.lon * 1e5) / 1e5, Math.round(x.hdg), x.v >= 0 ? Math.round(x.v * 10) / 10 : -1, x.route.slice(0, 24), x.t ? Math.round(now - x.t) : -1, i]); n++; } } if (n) who.push([i, F[i][1], n]); });
  return { t: Math.round(now), v, who, feeds: F.length };
}

// ---- things to book and rent. What each is, from its tags
const RULES = [['sky', /parachuting|skydiving/], ['glide', /paragliding|hang_gliding|free_flying|gliding|ballooning/], ['bungee', /bungee/], ['dive', /scuba_diving|snorkel/], ['surf', /surfing|kitesurfing|windsurfing|wakeboarding|water_ski/], ['kart', /karting/], ['quad', /motocross|quad|atv|buggy|off_road/], ['paddle', /canoe|kayak|rafting/], ['sail', /sailing|yachting/], ['ride', /equestrian|horse_riding/], ['climb', /climbing_adventure|via_ferrata/]];
export function spot(e) {
  const t = e.tags || {}, la = e.lat ?? (e.center && e.center.lat), lo = e.lon ?? (e.center && e.center.lon), name = String(t['name:en'] || t.name || t.brand || t.operator || '').slice(0, 70); if (la == null) return null;
  const s = `${t.sport || ''};${t.shop || ''};${t.leisure || ''};${t.club || ''}`, say = `${name} ${t.rental || ''} ${t.motorcycle || ''} ${t.description || ''}`.toLowerCase(); let k = '';
  if (t.aerialway === 'zip_line' || /zip.?lin|canopy tour/.test(say)) k = 'zip'; else if (/\b(atv|quads?|buggy|buggies|dune)\b/.test(say)) k = 'quad'; else if (t.amenity === 'car_rental') k = /\b(van|camper|rv|motorhome|truck)/.test(say) ? 'van' : 'car'; else if (t.amenity === 'motorcycle_rental') k = 'moto'; else if (t.amenity === 'bicycle_rental') k = 'bike'; else if (t.amenity === 'boat_rental') k = 'boat'; else if (t.amenity === 'dive_centre') k = 'dive'; else if (t.leisure === 'water_park') k = 'water'; else if (t.tourism === 'theme_park') k = 'park'; else for (const [n, re] of RULES) if (re.test(s)) { k = n; break; }
  if (!k || !name) return null; return [k, name, Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5, link(t), String(t.phone || t['contact:phone'] || '').split(';')[0].replace(/[^\d+() -]/g, '').slice(0, 24), String(t.opening_hours || '').slice(0, 60)];
}
export const spots = (lat, lon) => keep(`g:w:spots:${lat},${lon}`, 21 * DAY, 90 * DAY, async () => {
  const F = `(${box(lat, lon, 42)})`, C = `(${box(lat, lon, 14)})`, N = '[name~"zip.?lin|canopy tour|sky.?div|quad|buggy|buggies",i]', els = await osm(`[out:json][timeout:40];(nwr[sport~"parachuting|skydiving|paragliding|hang_gliding|free_flying|bungee|scuba_diving|kitesurfing|windsurfing|surfing|karting|motocross|rafting|climbing_adventure"][name]${F};nwr[aerialway=zip_line][name]${F};nwr[tourism=attraction]${N}${F};nwr[leisure]${N}${F};nwr[office=travel_agent]${N}${F};nwr[shop]${N}${C};nwr[shop=scuba_diving][name]${F};nwr[amenity=dive_centre][name]${F};nwr[leisure=water_park][name]${F};nwr[tourism=theme_park][name]${F};nwr[amenity~"^(car_rental|motorcycle_rental|boat_rental)$"]${C};nwr[amenity=bicycle_rental][shop][name]${C};);out center tags 1600;`);
  const n = {}, seen = new Set(), L = [], d = (x) => Math.hypot(x[2] - lat, (x[3] - lon) * Math.cos(lat * Math.PI / 180)), all = els.map(spot).filter(Boolean).sort((a, b) => (b[4] ? 1 : 0) - (a[4] ? 1 : 0) || d(a) - d(b));
  for (const x of all) { const id = x[0] + x[1].toLowerCase() + Math.round(x[2] * 100); if (seen.has(id) || (n[x[0]] || 0) >= 40) continue; seen.add(id); n[x[0]] = (n[x[0]] || 0) + 1; L.push(x); } return { spots: L, src: 'OpenStreetMap contributors' };
});
const find = async (q) => { const j = await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=en&format=json`, 'json', 8000); return { r: (j.results || []).map((x) => [x.name, x.admin1 || '', x.country_code || '', Math.round(x.latitude * 1e4) / 1e4, Math.round(x.longitude * 1e4) / 1e4, x.population || 0]) }; };

export default async function handler(req, res) {
  const u = new URL(req.url, 'http://x').searchParams, k = u.get('k') || '', head = (c, type, cache) => { res.statusCode = c; res.setHeader('content-type', type); res.setHeader('cache-control', cache); }, bad = (m) => { head(400, 'application/json', 'no-store'); res.end(JSON.stringify({ error: m })); };
  try {
    if (k === 'planes') { const p = u.get('p'), air = (b) => { head(200, 'application/octet-stream', 'public, max-age=60, s-maxage=300, stale-while-revalidate=900'); return res.end(Buffer.from(b, 'base64')); };
      if (p != null) { if (!/^\d$/.test(p) || +p >= PARTS) return bad('p is 0 to ' + (PARTS - 1)); return air(await part(+p)); }
      const b = await planes(); if (b) return air(b); head(200, 'application/json', 'public, max-age=60, s-maxage=1800, stale-while-revalidate=3600'); return res.end(JSON.stringify({ parts: PARTS })); }
    if (k === 'find') { const q = (u.get('q') || '').trim().slice(0, 60); if (q.length < 2) return bad('q is too short'); const o = await find(q); head(200, 'application/json', 'public, max-age=3600, s-maxage=604800'); return res.end(JSON.stringify(o)); }
    const fn = { lines, bus, veh, spots }[k]; if (!fn) return bad('k must be planes, lines, bus, veh, spots or find');
    const lat = Math.round(parseFloat(u.get('lat')) * 100) / 100, lon = Math.round(parseFloat(u.get('lon')) * 100) / 100; if (!(Math.abs(lat) <= 80) || !(Math.abs(lon) <= 180)) return bad('lat and lon are needed');
    const o = await fn(lat, lon); head(200, 'application/json', k === 'veh' ? 'public, max-age=5, s-maxage=12, stale-while-revalidate=30' : 'public, max-age=3600, s-maxage=1209600, stale-while-revalidate=2592000'); return res.end(JSON.stringify(o));
  } catch (e) { head(502, 'application/json', 'public, s-maxage=15'); return res.end(JSON.stringify({ error: String(e.message || e) })); }
}
