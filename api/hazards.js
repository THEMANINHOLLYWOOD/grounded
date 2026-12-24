// GET /api/hazards?k=KIND&... : what the ground is doing under the planes, for the time on screen. All public data, re-served
// small and cached at the CDN, so every visitor at the same moment shares one fetch.
//   k=quakes&w=1&day=2026-11-13  every earthquake that UTC day (USGS ComCat): M1.5+ in the US, M2.5+ elsewhere -> [lat, lon, depthKm, mag, unixSec, place]
//                            (without w=1 only the US, as pages opened before the map covered the world expect)
//   k=warn&t=UNIX            storm-based NWS warnings in force at t (Iowa Environmental Mesonet archive) -> polygons
//   k=fire&t=UNIX            wildfires of 100+ acres burning at t (NIFC WFIGS, this year)            -> [lat, lon, acres, name, contained%]
//   k=volc                   US volcanoes above normal right now (USGS HANS)                         -> [lat, lon, name, colour, level]
//   k=radar&t=UNIX           the NEXRAD base reflectivity mosaic at t (IEM WMS-T), a 1600 x 708 PNG over lon -126..-65, lat 23..50
// and for the whole world (_weather.js):
//   k=rain&h=HOUR            how hard it rained in that hour (unix time / 3600), from radars and satellites, a byte a pixel; without h: now
//   k=fires&day=2026-11-13   the places that burned that UTC day                                    -> [lat, lon, megawatts, unixSec]
//   k=volc&w=1               the volcanoes that are active, with the US ones' alert levels          -> [lat, lon, name, colour, level, country, 1 new]
//   k=storms&t=UNIX          hurricanes, typhoons and cyclones around t                             -> [name, [[unixSec, lat, lon, knots], ...]]
// &debug=1 returns what the upstream answered instead of the parsed result.
import * as W from './_weather.js';
import { keep } from './_keep.js';
const UA = { 'user-agent': 'grounded-viewer (non-commercial)', accept: '*/*' };
const DAY = 86400;
const iso = (s) => new Date(s * 1000).toISOString().slice(0, 19);
const r3 = (v) => Math.round(v * 1000) / 1000;
const past = (t, slack) => Date.now() / 1000 - t > slack; // old enough that the answer can never change

async function get(url, as = 'json', ms = 12000) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return as === 'json' ? r.json() : as === 'buf' ? Buffer.from(await r.arrayBuffer()) : r.text();
}

// the US and its waters: the lower 48, Alaska with the Aleutians, Hawaii, Puerto Rico
const inUS = (la, lo) => (la > 24 && la < 50 && lo > -126 && lo < -66) || (la > 51 && la < 72 && (lo < -129 || lo > 170)) || (la > 18 && la < 23 && lo > -161 && lo < -154) || (la > 17.5 && la < 19 && lo > -68 && lo < -65);

async function quakes(day, world) {
  const t0 = Date.parse(day + 'T00:00:00Z') / 1000; if (!Number.isFinite(t0)) throw new Error('bad day');
  const base = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&eventtype=earthquake&minmagnitude=1.5&orderby=time-asc&limit=6000&starttime=${iso(t0)}&endtime=${iso(t0 + DAY)}`;
  // two boxes, because the Aleutians run past 180
  const none = () => ({ features: [] }), [a, b, c] = await Promise.all([get(base + '&minlatitude=17&maxlatitude=72&minlongitude=-180&maxlongitude=-64'), get(base + '&minlatitude=50&maxlatitude=56&minlongitude=170&maxlongitude=180').catch(none), world ? get(base.replace('minmagnitude=1.5', 'minmagnitude=2.5')) : none()]);
  const out = [], all = [...(a.features || []), ...(b.features || [])].map((f) => [f, true]); for (const f of c.features || []) all.push([f, false]);
  for (const [f, us] of all) {
    const [lo, la, dp] = f.geometry?.coordinates || [], p = f.properties || {};
    if (la == null || p.mag == null || inUS(la, lo) !== us) continue; // each quake once: the US ones come from the finer lists
    out.push([r3(la), r3(lo), Math.round(dp ?? 0), Math.round(p.mag * 10) / 10, Math.round(p.time / 1000), String(p.place || '').slice(0, 60)]);
  }
  out.sort((x, y) => x[4] - y[4]); return { day, n: out.length, q: out, ttl: past(t0 + DAY, 6 * 3600) ? 31536000 : 300 };
}

// storm-based warnings only: they come with their own polygon. TO tornado, SV severe thunderstorm, FF flash flood, FA areal flood,
// FL river flood, MA special marine, SQ snow squall, EW extreme wind, DS dust storm
const KEEP = new Set(['TO', 'SV', 'FF', 'FA', 'FL', 'MA', 'SQ', 'EW', 'DS']);
function simplify(ring) { // drop points that barely move the outline, round to ~100 m
  const o = []; let px = 1e9, py = 1e9;
  for (const [lo, la] of ring) { if (Math.abs(lo - px) + Math.abs(la - py) < 0.004) continue; o.push(r3(la), r3(lo)); px = lo; py = la; }
  return o;
}
async function warn(t) {
  const ts = new Date(t * 1000).toISOString().slice(0, 16) + 'Z';
  const j = await get(`https://mesonet.agron.iastate.edu/geojson/sbw.py?ts=${ts}`);
  const out = [];
  for (const f of j.features || []) {
    const p = f.properties || {}, g = f.geometry; if (!g || !KEEP.has(p.phenomena) || (p.significance && p.significance !== 'W')) continue;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) { const ring = simplify(poly[0] || []); if (ring.length >= 6) out.push({ p: p.phenomena, w: p.wfo || '', e: p.expire ? Math.round(Date.parse(p.expire) / 1000) : 0, r: ring }); }
  }
  return { t, n: out.length, w: out, ttl: past(t, 2 * DAY) ? 31536000 : 120 };
}

async function fire(t) {
  const at = new Date(t * 1000).toISOString().slice(0, 19).replace('T', ' ');
  const where = `IncidentSize >= 100 AND IncidentTypeCategory = 'WF' AND FireDiscoveryDateTime <= TIMESTAMP '${at}' AND (FireOutDateTime IS NULL OR FireOutDateTime > TIMESTAMP '${at}')`;
  const url = 'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_YearToDate/FeatureServer/0/query?f=json&returnGeometry=true&outSR=4326&resultRecordCount=2000'
    + '&outFields=IncidentName,IncidentSize,PercentContained,FireDiscoveryDateTime,ContainmentDateTime&where=' + encodeURIComponent(where);
  const j = await get(url);
  if (j.error) throw new Error('arcgis: ' + (j.error.message || 'error'));
  const out = [];
  for (const f of j.features || []) {
    const a = f.attributes || {}, g = f.geometry || {}; if (g.y == null || !inUS(g.y, g.x)) continue;
    if (a.PercentContained == null && a.FireDiscoveryDateTime && t - a.FireDiscoveryDateTime / 1000 > 45 * DAY) continue; // never closed out, long over
    if ((a.PercentContained ?? 0) >= 100 && (!a.ContainmentDateTime || a.ContainmentDateTime / 1000 <= t)) continue; // fully contained by t
    out.push([r3(g.y), r3(g.x), Math.round(a.IncidentSize), String(a.IncidentName || 'Fire').slice(0, 40), a.PercentContained == null ? -1 : Math.round(a.PercentContained)]);
  }
  out.sort((a, b) => b[2] - a[2]);
  return { t, n: out.length, f: out.slice(0, 400), ttl: past(t, 3 * DAY) ? 31536000 : 1800 };
}

// HANS lists which volcanoes are above normal but gives no position, so the US volcanoes that tend to be on it are placed here
// (Smithsonian GVP summit positions, to ~1 km). One not in the table is looked up on the USGS volcano status feed.
const VPOS = {
  'great sitkin': [52.076, -176.13], kilauea: [19.421, -155.287], 'mauna loa': [19.475, -155.608], shishaldin: [54.756, -163.97],
  cleveland: [52.825, -169.944], pavlof: [55.417, -161.894], semisopochnoi: [51.93, 179.58], korovin: [52.381, -174.166],
  spurr: [61.299, -152.251], trident: [58.236, -155.1], aniakchak: [56.88, -158.17], veniaminof: [56.17, -159.38],
  okmok: [53.43, -168.13], makushin: [53.891, -166.923], bogoslof: [53.927, -168.034], redoubt: [60.485, -152.742],
  augustine: [59.363, -153.43], iliamna: [60.032, -153.09], martin: [58.172, -155.361], chiginagak: [57.135, -156.99],
  takawangha: [51.873, -178.006], gareloi: [51.79, -178.794], kanaga: [51.923, -177.168], tanaga: [51.885, -178.146],
  'little sitkin': [51.95, 178.543], 'mount st. helens': [46.2, -122.18], 'st. helens': [46.2, -122.18], yellowstone: [44.43, -110.67],
  'lassen volcanic center': [40.492, -121.508], 'mount rainier': [46.853, -121.76], 'mount baker': [48.777, -121.813],
};
async function volc() {
  const j = await get('https://volcanoes.usgs.gov/hans-public/api/volcano/getElevatedVolcanoes');
  const list = Array.isArray(j) ? j : j.volcanoes || j.data || [];
  let status = null, out = [], miss = [];
  for (const v of list) {
    const name = String(v.volcano_name || v.vName || 'Volcano').trim();
    let pos = VPOS[name.toLowerCase()];
    if (!pos) {
      status = status || await get('https://volcanoes.usgs.gov/vsc/api/volcanoApi/vhpstatus').catch(() => []);
      const s = (Array.isArray(status) ? status : status.features || []).map((x) => x.properties || x).find((x) => String(x.vnum) === String(v.vnum) || String(x.vName || '').toLowerCase() === name.toLowerCase());
      const la = +(s?.lat ?? s?.latitude), lo = +(s?.long ?? s?.longitude);
      if (Number.isFinite(la) && Number.isFinite(lo)) pos = [la, lo];
    }
    if (!pos) { miss.push(name); continue; }
    out.push([r3(pos[0]), r3(pos[1]), name.slice(0, 40), String(v.color_code || v.colorCode || '').toUpperCase(), String(v.alert_level || v.alertLevel || '').toUpperCase()]);
  }
  return { n: out.length, v: out, ttl: 1800, raw: { listed: list.length, miss } };
}
// the whole world's: the weekly report, and for the American ones the level their observatory gives today. One source alone is better than none
async function volcWorld(patience = 2500) { // (once one of the two lists is there, the other one gets this many ms more)
  const both = [keep('w:volc:us', 1800000, 3 * DAY * 1000, async () => ({ v: (await volc()).v })), W.volcanoes()], one = Promise.any(both).catch(() => {}).then(() => new Promise((r) => setTimeout(r, patience)));
  const [us, all] = await Promise.allSettled(both.map((p) => Promise.race([p, one.then(() => { throw new Error('slow'); })]))); if (all.status !== 'fulfilled' && us.status !== 'fulfilled') throw all.reason;
  const v = us.status === 'fulfilled' ? us.value.v.map((r) => [...r, 'United States', 0]) : [];
  for (const [la, lo, nm, cc, fresh] of all.status === 'fulfilled' ? all.value : []) { const had = v.find((r) => Math.abs(r[0] - la) < 0.3 && Math.abs(r[1] - lo) < 0.4); if (had) { had[6] = fresh; continue; } v.push([la, lo, nm, fresh ? 'ORANGE' : 'YELLOW', '', cc, fresh]); }
  return { n: v.length, v, ttl: us.status === all.status ? 1800 : 300 };
}

export const RADAR = { w: 1600, h: 708, west: -126, east: -65, south: 23, north: 50 };
async function radar(t) {
  const { w, h, west, east, south, north } = RADAR;
  const url = 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q-t.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=nexrad-n0q-wmst&STYLES=&FORMAT=image/png&TRANSPARENT=true'
    + `&SRS=EPSG:4326&BBOX=${west},${south},${east},${north}&WIDTH=${w}&HEIGHT=${h}&TIME=${iso(t)}Z`;
  return get(url, 'buf', 15000);
}

export default async function handler(req, res) {
  const q = req.query || {}, k = String(q.k || ''), debug = q.debug != null;
  const tq = Math.floor(+q.t || Date.now() / 1000);
  try {
    if (k === 'radar') {
      const t = Math.floor(tq / 300) * 300, png = await radar(t);
      res.setHeader('content-type', 'image/png');
      res.setHeader('cache-control', `public, max-age=300, s-maxage=${past(t, 3600) ? 31536000 : 240}, stale-while-revalidate=600`);
      res.setHeader('access-control-allow-origin', '*');
      return res.status(200).send(png);
    }
    if (k === 'rain') {
      const h = Math.floor(+q.h || 0), f = await W.rain(h); if (!f) { res.setHeader('cache-control', 'public, s-maxage=120'); return res.status(404).json({ error: 'no rain picture for that hour' }); }
      res.setHeader('content-type', 'application/octet-stream'); res.setHeader('content-encoding', 'gzip');
      res.setHeader('cache-control', h && past(h * 3600, 4 * 3600) ? 'public, max-age=86400, s-maxage=31536000, immutable' : 'public, max-age=120, s-maxage=300, stale-while-revalidate=3600');
      return res.status(200).send(f);
    }
    let out;
    if (k === 'quakes') out = await quakes(String(q.day || new Date().toISOString().slice(0, 10)).slice(0, 10), q.w === '1');
    else if (k === 'warn') out = await warn(Math.floor(tq / 600) * 600);
    else if (k === 'fire') out = await fire(Math.floor(tq / DAY) * DAY + DAY / 2);
    else if (k === 'volc') out = q.w === '1' ? await volcWorld() : await volc();
    else if (k === 'fires') { const day = String(q.day || '').slice(0, 10), t0 = Date.parse(day + 'T00:00:00Z') / 1000; if (!Number.isFinite(t0)) throw new Error('bad day'); const f = await W.fires(day); out = { day, n: f.length, f, ttl: past(t0 + DAY, DAY) ? 31536000 : 1200 }; }
    else if (k === 'storms') { const t = Math.floor(tq / 3600) * 3600, s = await W.storms(t); out = { t, n: s.length, s, ttl: past(t, 14 * DAY) ? 31536000 : 1200 }; }
    else return res.status(400).json({ error: 'k must be quakes, warn, fire, fires, volc, storms, rain or radar' });
    const { ttl, raw, ...body } = out;
    res.setHeader('cache-control', `public, max-age=60, s-maxage=${ttl}, stale-while-revalidate=3600`);
    if (debug) body.debug = { ttl, raw };
    return res.status(200).json(body);
  } catch (e) {
    res.setHeader('cache-control', 'public, s-maxage=60');
    return res.status(502).json({ error: String(e.message || e) });
  }
}
