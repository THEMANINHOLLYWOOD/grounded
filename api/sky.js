// GET /api/sky?k=KIND : what is above the planes right now. All public data, re-served small and cached at the CDN, so every visitor
// at the same moment shares one fetch.
//   k=sats    every Starlink satellite's orbit (CelesTrak, from US Space Force tracking) -> binary, 8 float32 each (see sats())
//   k=aurora  the aurora forecast for the next hour or so (NOAA SWPC, OVATION) and the Kp index forecast for three days
//   k=light   every lightning flash two weather satellites saw in the last minute (NOAA GOES-18 and GOES-19, GLM) -> [lat, lon, ms]
//   k=turb    turbulence: the forecast areas (G-AIRMET Tango, 0 to 12 hours), warnings (SIGMET), and what pilots just reported (PIREP)
import { File } from 'jsfive';
import { kv, kvOn } from './_kv.js';
const UA = { 'user-agent': 'grounded-viewer (non-commercial)' };
async function get(url, as = 'json', ms = 14000) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  if (as === 'json') { const t = await r.text(); return t.trim() ? JSON.parse(t) : []; }
  return as === 'buf' ? r.arrayBuffer() : r.text();
}
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;

// ---- satellites: a float64 base time, then for each one its number, epoch (seconds from the base), inclination, ascending node,
// eccentricity, argument of perigee, mean anomaly (degrees), mean motion (revolutions a day)
export function packSats(list) {
  const L = list.filter((s) => s && s.MEAN_MOTION > 10 && s.EPOCH), T = L.map((s) => Date.parse(s.EPOCH.replace(/(\.\d{3})\d*$/, '$1') + 'Z') / 1000), base = Math.floor(Math.max(...T) / 3600) * 3600;
  const buf = new ArrayBuffer(8 + L.length * 32), f = new Float32Array(buf, 8); new Float64Array(buf, 0, 1)[0] = base;
  L.forEach((s, i) => { f.set([+(/(\d+)\s*$/.exec(s.OBJECT_NAME) || [0, 0])[1], T[i] - base, s.INCLINATION, s.RA_OF_ASC_NODE, s.ECCENTRICITY, s.ARG_OF_PERICENTER, s.MEAN_ANOMALY, s.MEAN_MOTION], i * 8); });
  return buf;
}
// CelesTrak lets each address download a list once per update, so the last good copy is kept in the store: it is served while it is
// under three hours old, and for up to four days if CelesTrak cannot be reached (after that the orbits have drifted too far to draw)
let SATS = null; const K_SATS = 'g:sats', FRESH = 3 * 3600e3, STALE = 4 * 864e5;
async function sats() {
  if (!SATS && kvOn()) { try { const [raw] = await kv([['GET', K_SATS]]); const o = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : null; if (o && o.b) SATS = { t: o.t, b: Buffer.from(o.b, 'base64') }; } catch { /* ask CelesTrak */ } }
  if (SATS && Date.now() - SATS.t < FRESH) return SATS.b;
  for (const u of ['gp.php?GROUP=starlink&FORMAT=json', 'supplemental/sup-gp.php?FILE=starlink&FORMAT=json', 'gp.php?NAME=STARLINK&FORMAT=json']) {
    try { const b = Buffer.from(packSats(await get('https://celestrak.org/NORAD/elements/' + u, 'json', 25000))); if (b.length < 32 * 3000) continue; SATS = { t: Date.now(), b };
      if (kvOn()) await kv([['SET', K_SATS, JSON.stringify({ t: SATS.t, b: b.toString('base64') }), 'EX', '400000']]).catch(() => {}); return b; } catch { /* the next list, then the copy */ }
  }
  if (SATS && Date.now() - SATS.t < STALE) return SATS.b; throw new Error('no orbits just now');
}

// ---- the aurora: how likely it is overhead (0 to 100), one byte for each degree of longitude (0 to 359) and latitude (g: 35 to 90 north, s: the same south)
async function aurora() {
  const [a, k] = await Promise.all([get('https://services.swpc.noaa.gov/json/ovation_aurora_latest.json'), get('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json').catch(() => [])]);
  const g = Buffer.alloc(360 * 56), s = Buffer.alloc(360 * 56); let max = 0, maxS = 0; for (const [lo, la, p] of a.coordinates || []) { const j = Math.abs(la) - 35; if (j < 0 || j > 55) continue; (la > 0 ? g : s)[j * 360 + ((lo % 360) + 360) % 360] = p; if (la > 0) max = Math.max(max, p); else maxS = Math.max(maxS, p); }
  const rows = (Array.isArray(k) ? k : []).map((r) => (Array.isArray(r) ? { time_tag: r[0], kp: +r[1] } : r)).filter((r) => r && Number.isFinite(+r.kp)).map((r) => [Date.parse(String(r.time_tag).replace(' ', 'T') + 'Z') / 1000, r2(+r.kp)]).filter((r) => r[0] > Date.now() / 1000 - 10800);
  return { t: Date.parse(a['Forecast Time']) / 1000, max, maxS, g: g.toString('base64'), s: s.toString('base64'), kp: rows, ttl: 300 };
}

// ---- lightning: the last three 20-second files from each satellite. East of 106 W is GOES-19's, west of it GOES-18's
const day3 = (d) => String(Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5)).padStart(3, '0');
const hour = (ms) => { const d = new Date(ms); return `GLM-L2-LCFA/${d.getUTCFullYear()}/${day3(d)}/${String(d.getUTCHours()).padStart(2, '0')}/`; };
const startOf = (key) => { const m = /_s(\d{4})(\d{3})(\d{2})(\d{2})(\d{2})(\d)/.exec(key); return m ? Date.UTC(+m[1], 0, +m[2], +m[3], +m[4], +m[5]) + m[6] * 100 : 0; };
export function readFlashes(buf, start, keep) {
  const f = new File(buf, 'glm'), la = f.get('flash_lat').value, lo = f.get('flash_lon').value, to = f.get('flash_time_offset_of_first_event').value, out = [];
  for (let i = 0; i < la.length; i++) if (keep(la[i], lo[i])) out.push([r2(la[i]), r2(lo[i]), Math.round(start + ((to[i] & 65535) * 0.0003814756 - 5) * 1000)]);
  return out;
}
async function light() {
  const now = Date.now(), all = [];
  const one = async (sat, keep) => {
    const b = `https://noaa-goes${sat}.s3.amazonaws.com/`, keys = new Set();
    for (const p of new Set([hour(now - 110000), hour(now)])) for (const m of (await get(`${b}?list-type=2&prefix=${p}`, 'text')).matchAll(/<Key>([^<]+)<\/Key>/g)) keys.add(m[1]);
    const last = [...keys].sort((x, y) => startOf(x) - startOf(y)).slice(-3).filter((k) => now - startOf(k) < 6 * 60000);
    await Promise.all(last.map(async (k) => { all.push(...readFlashes(await get(b + k, 'buf'), startOf(k), keep)); })); return last.length;
  };
  const box = (la, lo) => la > 8 && la < 60 && lo > -172 && lo < -48;
  const n = await Promise.all([one(19, (la, lo) => box(la, lo) && lo >= -106).catch(() => 0), one(18, (la, lo) => box(la, lo) && lo < -106).catch(() => 0)]);
  if (!n[0] && !n[1]) throw new Error('no lightning files');
  return { t: now, sat: n, f: all.sort((x, y) => x[2] - y[2]).slice(-3000), ttl: 15 };
}

// ---- turbulence. Heights in feet. Rings are [lat, lon, lat, lon, ...]
const sec = (v) => (typeof v === 'number' ? v : Math.round(Date.parse(v) / 1000)), ringOf = (c) => (Array.isArray(c) ? c.flatMap((p) => [r2(+p.lat), r2(+p.lon)]).filter(Number.isFinite) : []);
const ftOf = (v, d) => (v == null || v === '' ? d : /^SFC$/i.test(v) ? 0 : +v * 100);
export const RATE = (s) => { const t = String(s || '').toUpperCase(); return /EXTM|EXTREME/.test(t) ? 4 : /SEV/.test(t) ? 3 : /MOD/.test(t) ? 2 : /LGT|LIGHT/.test(t) ? 1 : /NEG|SMTH|SMOOTH/.test(t) ? 0 : -1; };
async function turb() {
  const A = 'https://aviationweather.gov/api/data/', now = Date.now() / 1000;
  const [g, s, i, p] = await Promise.all([Promise.all([0, 3, 6, 9, 12].map((h) => get(`${A}gairmet?format=json&type=tango&fore=${h}`).catch(() => []))), get(A + 'airsigmet?format=json').catch(() => null), get(A + 'isigmet?format=json').catch(() => null), get(A + 'pirep?format=json&bbox=10,-175,72,-50&age=3').catch(() => null)]);
  const seen = new Set(), area = [];
  for (const x of g.flat()) { if (!x || !/^TURB/.test(x.hazard || '')) continue; const r = ringOf(x.coords), v = sec(x.validTime), key = `${x.tag}|${x.hazard}|${v}|${r.slice(0, 4)}`; if (r.length < 6 || seen.has(key)) continue; seen.add(key); area.push({ k: x.hazard === 'TURB-HI' ? 'hi' : 'lo', v, b: ftOf(x.base, 0), h: ftOf(x.top, 60000), s: Math.max(2, RATE(x.severity)), r }); }
  if (!area.length && !s && !i && !p) throw new Error('no turbulence data');
  const warn = [];
  for (const x of s || []) { const k = /CONV/.test(x.hazard) ? 'storm' : /TURB/.test(x.hazard) ? 'turb' : ''; const r = ringOf(x.coords); if (k && r.length >= 6) warn.push({ k, a: sec(x.validTimeFrom), e: sec(x.validTimeTo), b: x.altitudeLow1 || 0, h: x.altitudeHi2 || x.altitudeHi1 || 60000, s: 3, r }); }
  for (const x of i || []) { const k = /^TS/.test(x.hazard || '') ? 'storm' : /TURB/.test(x.hazard || '') ? 'turb' : ''; const r = ringOf(x.coords); if (k && r.length >= 6 && sec(x.validTimeTo) > now) warn.push({ k, a: sec(x.validTimeFrom), e: sec(x.validTimeTo), b: x.base || 0, h: x.top || 60000, s: 3, r }); }
  const rep = []; for (const x of p || []) { const v = Math.max(RATE(x.tbInt1), RATE(x.tbInt2)); if (v < 0 || x.lat == null) continue; rep.push([r3(+x.lat), r3(+x.lon), (x.fltLvl || x.tbBas1 / 100 || 0) * 100, sec(x.obsTime), v, String(x.acType || '').slice(0, 4)]); }
  return { t: Math.round(now), area, warn, rep, ttl: 300 };
}

export default async function handler(req, res) {
  const k = new URL(req.url, 'http://x').searchParams.get('k') || '';
  const head = (code, type, cache) => { res.statusCode = code; res.setHeader('content-type', type); res.setHeader('cache-control', cache); };
  try {
    if (k === 'sats') { const b = await sats(); head(200, 'application/octet-stream', 'public, max-age=3600, s-maxage=10800, stale-while-revalidate=86400, stale-if-error=172800'); return res.end(b); }
    const fn = { aurora, light, turb }[k]; if (!fn) { head(400, 'application/json', 'no-store'); return res.end('{"error":"k must be sats, aurora, light or turb"}'); }
    const { ttl, ...body } = await fn(); head(200, 'application/json', `public, max-age=${Math.min(ttl, 60)}, s-maxage=${ttl}, stale-while-revalidate=${ttl * 4}`); return res.end(JSON.stringify(body));
  } catch (e) { head(502, 'application/json', 'public, s-maxage=20'); return res.end(JSON.stringify({ error: String(e.message || e) })); }
}
