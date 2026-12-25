// The public sources /api/route and /api/info read, each behind one helper that never throws, has a timeout and a small in-memory
// cache (per instance), and says who is asking. Nothing here needs a key, and nothing about owners, crew or passengers is read.
//   VRS standing data (routes per callsign)  CC0 1.0  github.com/vradarserver/standing-data, and adsb.lol's per-callsign mirror of it
//   adsb.fi open data (live aircraft)         personal, non-commercial, credit adsb.fi with a link; 1 request per second
//   adsb.lol (live aircraft, day-long trace)  ODbL 1.0, credit adsb.lol; 500 requests a day per address without a key
//   airplanes.live (aircraft at one airport)  non-commercial, one request a second, no key; asked only while someone is inside an airport
//   adsbdb (aircraft facts)                   aircraft data credited to PlaneBase; its route data is not used (may not be republished)
//   planespotters.net (one photo)             their photo API terms: see photo() below
//   FAA NAS Status, aviationweather.gov       US Government works, public domain
import AIRPORTS from './_airports.json' with { type: 'json' };
import { iataOf, airportOut, kmBetween } from './_flight.js';

export const UA = 'grounded-viewer (non-commercial; +https://grounded.inchipala.com)';
const MIN = 60000, HOUR = 3600000, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// one GET: { s: the HTTP status (0: no answer, or an answer that could not be read), body: the JSON, the text, or null }
export async function get(url, ms, as = 'json') {
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: as === 'json' ? 'application/json' : as === 'xml' ? 'application/xml' : '*/*' }, signal: AbortSignal.timeout(ms) });
    if (!r.ok) return { s: r.status, body: null, ...(r.status === 429 ? { wait: +r.headers.get('retry-after') || 0 } : {}) }; // wait: how many seconds it says
    const t = await r.text(); if (as !== 'json') return { s: r.status, body: t };
    try { return { s: r.status, body: t.trim() ? JSON.parse(t) : null }; } catch { return { s: 0, body: null }; }
  } catch { return { s: 0, body: null }; }
}
// key -> value for a while; the oldest goes when it is full. keep() also shares one request among callers that ask at the same moment.
const ALL = [];
function cache(max) {
  const m = new Map(), c = {
    get(k) { const e = m.get(k); if (!e) return undefined; if (e[0] <= Date.now()) { m.delete(k); return undefined; } return e[1]; },
    set(k, v, ttl) { if (!m.has(k) && m.size >= max) m.delete(m.keys().next().value); m.set(k, [Date.now() + ttl, v]); return v; },
    async keep(k, fn, ttl) { const hit = c.get(k); if (hit !== undefined) return hit; const p = fn(); c.set(k, p, 30000); const v = await p; c.set(k, v, ttl(v)); return v; },
    clear() { m.clear(); } };
  ALL.push(c); return c;
}

// ---------- routes: the VRS standing data (CC0) ----------
// what flies under a callsign now, every leg in order: { ok: true, stops: [{ icao, iata, ap }] }, { ok: false } when the data has no
// such callsign, { ok: null } when it could not be asked. Read from adsb.lol's mirror, one small file per callsign.
const VRS = cache(4000);
export function vrsRoute(cs) {
  return VRS.keep(cs, async () => {
    const { s, body } = await get(`https://vrs-standing-data.adsb.lol/routes/${cs.slice(0, 2)}/${cs}.json`, 2500);
    if (s === 404) return { ok: false, stops: [] }; if (s !== 200 || !body || typeof body !== 'object') return { ok: null, stops: [] };
    const theirs = new Map((Array.isArray(body._airports) ? body._airports : []).filter((a) => a && a.icao).map((a) => [String(a.icao).toUpperCase(), a]));
    const ic = String(body.airport_codes || '').toUpperCase().split('-').filter(Boolean), ia = String(body._airport_codes_iata || '').toUpperCase().split('-').filter(Boolean), n = ic.length || ia.length, stops = [];
    for (let i = 0; i < n; i++) {
      const icao = /^[A-Z0-9]{3,4}$/.test(ic[i] || '') ? ic[i] : '', t = theirs.get(icao), iata = iataOf(icao) || (/^[A-Z0-9]{3}$/.test((ia.length === n && ia[i]) || '') ? ia[i] : '') || (t && /^[A-Z0-9]{3}$/i.test(t.iata || '') ? String(t.iata).toUpperCase() : '');
      let ap = airportOut(iata); // the site's own airport when it has it, so names read the same everywhere; else as the data gives it
      if (!ap && t && Number.isFinite(+t.lat) && Number.isFinite(+t.lon) && (iata || icao)) ap = { code: iata || icao, name: String(t.name || '').slice(0, 80), city: String(t.location || '').slice(0, 60), region: '', lat: +t.lat, lon: +t.lon, country: String(t.countryiso2 || '').slice(0, 2) };
      stops.push({ icao, iata, ap });
    }
    return stops.length > 1 ? { ok: true, stops } : { ok: false, stops: [] };
  }, (v) => (v.ok ? 6 * HOUR : v.ok === false ? HOUR : 30000));
}
// one airline's whole table, from the upstream repository (the file the mirror is built from): lines of
// "UAL444,UAL,444,UAL,KSFO-KSAN-KIAD-KBDL". Kept as: airport pair "IAD-SAN" -> [[callsign, number, letters after it, "RSW-IAD-SAN"]], and
// the plain numbers it holds. { ok: false } when the airline has no file or it could not be read.
const CSV = cache(40), CS = /^([A-Z]{3})(\d{1,4})([A-Z]{0,2})$/;
export function parseRoutes(text) {
  const pairs = new Map(), nums = new Set(); let i = text.charCodeAt(0) === 0xfeff ? 1 : 0, rows = 0;
  while (i < text.length) { // line by line: the file is a few hundred KB
    let j = text.indexOf('\n', i); if (j < 0) j = text.length; const line = text.slice(i, j).trim(); i = j + 1;
    const a = line.indexOf(','), b = line.lastIndexOf(','); if (a < 1 || b <= a) continue;
    const m = CS.exec(line.slice(0, a)); if (!m) continue; // (the header fails this too)
    const codes = line.slice(b + 1).toUpperCase().split('-'); if (codes.length < 2) continue; rows++;
    if (!m[3]) nums.add(m[2]);
    const ia = codes.map(iataOf), chain = codes.map((c, k) => ia[k] || c).join('-');
    for (let k = 0; k + 1 < ia.length; k++) { if (!ia[k] || !ia[k + 1] || ia[k] === ia[k + 1]) continue; const key = ia[k] + '-' + ia[k + 1], L = pairs.get(key); if (L) { if (!L.some((x) => x[0] === m[0])) L.push([m[0], m[2], m[3], chain]); } else pairs.set(key, [[m[0], m[2], m[3], chain]]); }
  }
  return { ok: rows > 0, pairs, nums };
}
export function vrsAirline(icao) {
  return CSV.keep(icao, async () => {
    const { s, body } = await get(`https://raw.githubusercontent.com/vradarserver/standing-data/main/routes/schema-01/${icao[0]}/${icao}-all.csv`, 3500, 'text');
    return s === 200 && body ? { ...parseRoutes(body), s } : { ok: false, pairs: new Map(), nums: new Set(), s };
  }, (v) => (v.ok ? 12 * HOUR : v.s === 404 ? HOUR : MIN));
}

// ---------- live aircraft: adsb.fi first, adsb.lol when it has nothing ----------
// adsb.fi allows one request per second: calls made here are spaced 1.1 s apart (they wait their turn). When the line is already
// several seconds long, when adsb.fi said 429 a moment ago, or while this instance is walking the whole sky for /api/live (which
// keeps its own pace), the call is not made and the caller asks adsb.lol.
let FI_GAP = 1100, FI_LINE = 5000, fiNext = 0, fiOff = 0, lolOff = 0, fiHold = () => false;
export const holdFiWhile = (fn) => { fiHold = fn; };
async function fi(path) {
  const now = Date.now(), at = Math.max(now, fiNext); if (fiHold() || now < fiOff || at - now > FI_LINE) return { s: 0, body: null };
  fiNext = at + FI_GAP; if (at > now) await sleep(at - now);
  const r = await get('https://opendata.adsb.fi/api' + path, 4000); if (r.s === 429) fiOff = Date.now() + 30000; return r;
}
async function lol(path, ms = 4000) { // 500 a day without a key, and not too many at once: after a 429, leave it alone for as long as it says, else for ten minutes
  if (Date.now() < lolOff) return { s: 429, body: null };
  const r = await get('https://api.adsb.lol' + path, ms); if (r.s === 429) lolOff = Date.now() + (r.wait > 0 ? Math.min(3600, Math.max(20, r.wait)) * 1000 : 10 * MIN); return r;
}
const ms = (now) => (typeof now === 'number' && now > 0 ? (now < 1e11 ? now * 1000 : now) : Date.now()); // "now" comes in ms; seconds are read too
// ---------- the aircraft on and around one airport: asked only while someone is looking at it ----------
// airplanes.live first (non-commercial, one request a second, its own line here), then adsb.fi, then adsb.lol. One answer serves
// everyone looking at that airport for four seconds.
let alNext = 0, alOff = 0;
async function al(path) {
  const now = Date.now(), at = Math.max(now, alNext); if (now < alOff || at - now > 4000) return { s: 0, body: null };
  alNext = at + 1100; if (at > now) await sleep(at - now);
  const r = await get('https://api.airplanes.live' + path, 4000); if (r.s === 429) alOff = Date.now() + 30000; else if (r.s === 401 || r.s === 403) alOff = Date.now() + HOUR; /* (it asks for a key at times) */ return r;
}
let NEAR = null;
export function nearField(lat, lon, nm) {
  NEAR = NEAR || cache(300);
  return NEAR.keep(`${lat},${lon},${nm}`, async () => {
    const p = `/${(+lat).toFixed(4)}/${(+lon).toFixed(4)}/${nm}`, ok = (r) => r.s === 200 && r.body && Array.isArray(r.body.ac);
    let r = await al('/v2/point' + p); if (ok(r)) return { ac: r.body.ac, now: ms(r.body.now), src: 'airplanes.live' };
    r = await fi(`/v3/lat/${(+lat).toFixed(4)}/lon/${(+lon).toFixed(4)}/dist/${nm}`); if (ok(r)) return { ac: r.body.ac, now: ms(r.body.now), src: 'adsb.fi' };
    r = await lol('/v2/point' + p); if (ok(r)) return { ac: r.body.ac, now: ms(r.body.now), src: 'adsb.lol' };
    return { ac: null, now: Date.now(), src: '' };
  }, (v) => (v.ac ? 4000 : 8000));
}
// the aircraft flying under a callsign right now (callsigns come padded with spaces): the one heard most recently
const pick = (body, cs) => (body && Array.isArray(body.ac) ? body.ac : []).filter((a) => a && String(a.flight || '').trim() === cs).sort((a, b) => (a.lat == null) - (b.lat == null) || (a.seen_pos ?? 1e9) - (b.seen_pos ?? 1e9))[0] || null;
const LIVE = cache(600), LOLCS = cache(600), HEX = cache(600);
// { a: the aircraft as the feed gives it, or null; now: the feed's clock in ms; src; ok: at least one feed answered }
export function liveCs(cs) {
  return LIVE.keep(cs, async () => {
    const f = await fi('/v2/callsign/' + encodeURIComponent(cs)), fa = f.s === 200 ? pick(f.body, cs) : null;
    if (fa) return { a: fa, now: ms(f.body.now), src: 'adsb.fi', ok: true };
    const l = await LOLCS.keep(cs, async () => { const r = await lol('/v2/callsign/' + encodeURIComponent(cs)); return { s: r.s, a: r.s === 200 ? pick(r.body, cs) : null, now: ms(r.body && r.body.now) }; }, (v) => (v.a ? 8000 : v.s === 200 ? 2 * MIN : 20000)); // "not flying" is remembered for two minutes: the fallback is rationed
    if (l.a) return { a: l.a, now: l.now, src: 'adsb.lol', ok: true };
    return { a: null, now: Date.now(), src: f.s === 200 ? 'adsb.fi' : 'adsb.lol', ok: f.s === 200 || l.s === 200 };
  }, () => 4000);
}
// the same from adsb.fi alone, for the alerts (_watch.js), which ask every few minutes: the fallback is rationed. Somebody else may be
// using up the one question a second, so it is asked up to three times
export async function askFi(cs, tries = 3) {
  for (let i = 1; ; i++) { const now = Date.now(), at = Math.max(now, fiNext); fiNext = at + FI_GAP; if (at > now) await sleep(at - now);
    const r = await get('https://opendata.adsb.fi/api/v2/callsign/' + encodeURIComponent(cs), 4000), ok = r.s === 200 && !!r.body && Array.isArray(r.body.ac); if (ok || i >= tries) return { ok, a: ok ? pick(r.body, cs) : null, now: ms(r.body && r.body.now) }; await sleep(FI_GAP * (0.4 + Math.random())); }
}
// one airframe by its 24-bit address, when it is transmitting: { s, a }
export const liveHex = (hex) => HEX.keep(hex, async () => { const r = await fi('/v2/hex/' + hex), a = r.s === 200 && r.body && Array.isArray(r.body.ac) ? r.body.ac.find((x) => x && String(x.hex || '').toLowerCase() === hex) || null : null; return { s: r.s, a }; }, (v) => (v.a ? MIN : 20000));

// ---------- one airframe: facts and a photo ----------
// adsbdb: type, maker, registration and the operator's code. The registered owner is not read (often a bank trust, sometimes a person).
const DB = cache(600);
export const adsbdb = (hex) => DB.keep(hex, async () => { const r = await get('https://api.adsbdb.com/v0/aircraft/' + hex, 5000), a = r.s === 200 && r.body && r.body.response && typeof r.body.response.aircraft === 'object' ? r.body.response.aircraft : null; return { s: r.s, a }; }, (v) => (v.a ? 24 * HOUR : v.s === 404 ? HOUR : MIN));
// planespotters.net, one photo per airframe. Their terms (planespotters.net/photo/api): the visitor's browser loads the image from
// their address (never copied or proxied here), the photographer's name is shown next to it, the image links to `link`, the caller
// names itself in the User-Agent, and this answer is kept for at most 24 hours: `at` is when it was read, so /api/info can count.
const PHOTO = cache(600), https = (u, host) => { try { const x = new URL(String(u)); return x.protocol === 'https:' && (!host || x.hostname === host || x.hostname.endsWith('.' + host)) ? x.href : ''; } catch { return ''; } };
export const photo = (hex) => PHOTO.keep(hex, async () => {
  const r = await get('https://api.planespotters.net/pub/photos/hex/' + hex, 5000), p = r.s === 200 && r.body && Array.isArray(r.body.photos) ? r.body.photos[0] : null;
  const im = p && ((p.thumbnail_large && p.thumbnail_large.src && p.thumbnail_large) || (p.thumbnail && p.thumbnail.src && p.thumbnail)) || null, thumb = im ? https(im.src) : '', link = p ? https(p.link, 'planespotters.net') : '';
  return { s: r.s, at: Date.now(), photo: thumb && link ? { thumb, w: (im.size && +im.size.width) || null, h: (im.size && +im.size.height) || null, link, by: String(p.photographer || '').slice(0, 80) } : null };
}, (v) => (v.s === 200 ? 6 * HOUR : MIN));

// ---------- what an aircraft did in about the last day: adsb.lol's trace (readsb format, ODbL) ----------
// airports on a one-degree grid, so the nearest one is found by looking at nine cells
let GRID = null;
const cell = (i, j) => i * 400 + (((j % 360) + 360) % 360);
export function nearest(lat, lon, maxKm) {
  if (!GRID) { GRID = new Map(); for (const A of AIRPORTS) { const k = cell(Math.floor(A[4]), Math.floor(A[5])), L = GRID.get(k); if (L) L.push(A); else GRID.set(k, [A]); } }
  let best = null, bd = maxKm; const la = Math.floor(lat), lo = Math.floor(lon);
  for (let i = la - 1; i <= la + 1; i++) for (let j = lo - 1; j <= lo + 1; j++) for (const A of GRID.get(cell(i, j)) || []) { const d = kmBetween([lat, lon], [A[4], A[5]]); if (d <= bd) { bd = d; best = A; } }
  return best ? best[0] : null;
}
// A way thinned to its shape: the point furthest off the line so far is put back, again and again, until `most` points stand or none is more
// than about 150 metres off (measured on the map it is drawn on). Where nobody heard the plane for ten minutes and 100 km, both ends stay.
const mercY = (lat) => Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * Math.PI / 180)) * 180 / Math.PI;
export function thin(P, most, unheard = () => false, off = 0.0014) {
  if (P.length < 3) return P.map((_, i) => i); const X = [], Y = P.map((p) => mercY(p[0])); let px = P[0][1]; for (const p of P) X.push(px = px + ((((p[1] - px + 540) % 360) + 360) % 360) - 180);
  const far = (a, b) => { const dx = X[b] - X[a], dy = Y[b] - Y[a], l = dx * dx + dy * dy || 1e-12; let m = 0, at = -1; for (let i = a + 1; i < b; i++) { const t = Math.max(0, Math.min(1, ((X[i] - X[a]) * dx + (Y[i] - Y[a]) * dy) / l)), d = (X[i] - X[a] - dx * t) ** 2 + (Y[i] - Y[a] - dy * t) ** 2; if (d > m) { m = d; at = i; } } return [m, at, a, b]; };
  const ends = [0]; for (let i = 1; i < P.length; i++) if (unheard(P[i - 1], P[i])) ends.push(i - 1, i); ends.push(P.length - 1); const K = new Set(ends), E = [...K], S = []; for (let i = 1; i < E.length; i++) S.push(far(E[i - 1], E[i]));
  while (K.size < most) { let w = 0; for (let i = 1; i < S.length; i++) if (S[i][0] > S[w][0]) w = i; const [m, at, a, b] = S[w]; if (at < 0 || m < off * off) break; K.add(at); S[w] = far(a, at); S.push(far(at, b)); }
  return [...K].sort((a, b) => a - b);
}
function wayOf(W, most) {
  const P = W.map((q) => [q.lat, q.lon, q.ground ? 0 : q.alt, q.t]), gap = (a, b) => b[3] - a[3] > 600 && kmBetween(a, b) > 100, t0 = P[0][3];
  return thin(P, most, gap).map((i) => [+P[i][0].toFixed(3), +P[i][1].toFixed(3), P[i][2] == null ? 0 : Math.round(P[i][2]), Math.round(P[i][3] - t0), ...(i && gap(P[i - 1], P[i]) ? [1] : [])]);
}
// The trace, cut into flights. A point is [seconds after `timestamp`, lat, lon, feet or "ground", knots, track, flags, climb rate,
// aircraft object or null (it carries the callsign as `flight`), ...]. On the ground: altitude "ground", or slower than 40 kt and
// no more than 500 ft above the lowest altitude of that stay (field elevation is not in the trace). A flight also ends where readsb
// marks a new leg (flag bit 2) after more than 15 minutes of silence. One pass; airports are only looked up at the ends.
// path: how many points of each flight's way are kept as well (`ways`, one beside each flight): [lat, lon, feet, seconds after it left], and a 1
// at the end where nobody heard the plane on the stretch before that point.
export function traceLegs(tr, { path = 0 } = {}) {
  const base = +tr.timestamp || 0, P = Array.isArray(tr.trace) ? tr.trace : [], legs = [], ways = [], pos = (p) => [+p.lat.toFixed(4), +p.lon.toFixed(4)], low = (p) => p.ground || (typeof p.alt === 'number' && p.alt < 6000);
  let leg = null, cs = '', floor = null, prev = null, first = null;
  const close = (q, landed) => {
    if (landed) leg.km += kmBetween([leg.last.lat, leg.last.lon], [q.lat, q.lon]);
    const to = landed || low(q) ? nearest(q.lat, q.lon, 12) : null, L = { cs: leg.cs, from: leg.from, to, t0: Math.round(leg.t0), t1: Math.round(q.t), km: Math.round(leg.km), maxAlt: leg.maxAlt };
    if (!leg.from) L.fromAt = leg.fromAt; if (!to) L.toAt = pos(q); if (!landed) L.lost = true; // lost: the receivers stopped hearing it in the air; t1 is when
    if (!(landed && L.t1 - L.t0 < 120 && L.km < 10)) { legs.push(L); if (path) { if (landed) leg.way.push(q); ways.push(wayOf(leg.way, path)); } } // (a hop of a few seconds is noise, not a flight)
    leg = null;
  };
  for (const p of P) {
    if (!Array.isArray(p) || typeof p[1] !== 'number' || typeof p[2] !== 'number') continue;
    const alt = p[3], gs = p[4], slow = typeof gs === 'number' && gs < 40, f = p[8] && typeof p[8].flight === 'string' ? p[8].flight.trim() : '';
    const ground = alt === 'ground' ? !(leg && typeof gs === 'number' && gs >= 200) : typeof alt === 'number' ? slow && alt < (floor ?? alt) + 500 : slow || !leg;
    const q = { t: base + (+p[0] || 0), lat: p[1], lon: p[2], alt: typeof alt === 'number' ? alt : null, ground };
    if (!first) first = q;
    if (leg && prev && (p[6] & 2) && q.t - prev.t > 900) close(prev, false);
    if (ground) { if (leg) close(q, true); if (q.alt != null) floor = Math.min(floor ?? q.alt, q.alt); if (f) cs = f; }
    else {
      if (f) cs = f;
      if (!leg) { const g = prev && prev.ground && kmBetween([prev.lat, prev.lon], [q.lat, q.lon]) < 60 ? prev : null, at = g || q, from = g || low(q) ? nearest(at.lat, at.lon, 12) : null; // left from where it last stood, when that is where it still was
        leg = { cs, from, fromAt: pos(at), t0: q.t, km: g ? kmBetween([g.lat, g.lon], [q.lat, q.lon]) : 0, maxAlt: 0, last: q, way: g ? [g, q] : [q] }; }
      else { leg.km += kmBetween([leg.last.lat, leg.last.lon], [q.lat, q.lon]); leg.last = q; if (path) leg.way.push(q); if (f) leg.cs = f; }
      if (q.alt != null && q.alt > leg.maxAlt) leg.maxAlt = q.alt; floor = null;
    }
    prev = q;
  }
  if (leg) { const L = { cs: leg.cs, from: leg.from, to: null, t0: Math.round(leg.t0), t1: null, km: Math.round(leg.km), maxAlt: leg.maxAlt }; if (!leg.from) L.fromAt = leg.fromAt; legs.push(L); if (path) ways.push(wayOf(leg.way, path)); } // still flying
  return { ...(path ? { ways } : {}), legs, now: prev ? { ground: prev.ground, lat: +prev.lat.toFixed(4), lon: +prev.lon.toFixed(4), alt: prev.ground ? 0 : prev.alt, at: Math.round(prev.t), ap: prev.ground ? nearest(prev.lat, prev.lon, 5) : null } : null, from: first ? Math.round(first.t) : null };
}
const TRACE = cache(200);
// { s: 200 with the flights, 404 when adsb.lol has no trace, 429 when it says slow down, 0 when it could not be read }
export const trace = (hex) => TRACE.keep(hex, async () => {
  const r = await lol('/1/trace/full/' + hex, 6000); if (r.s !== 200) return { s: r.s === 404 ? 404 : r.s === 429 ? 429 : 0 };
  const b = r.body; if (!b || !Array.isArray(b.trace) || !b.trace.length) return { s: 404 };
  return { s: 200, r: String(b.r || ''), t: String(b.t || ''), desc: String(b.desc || ''), year: +b.year || null, ...traceLegs(b, { path: 140 }) }; // (ownOp, the registered owner, is not passed on)
}, (v) => (v.s === 200 ? 2 * MIN : v.s === 404 ? MIN : 5000));

// ---------- airports: what the FAA says is slowing them, and the weather ----------
// The FAA's NAS status page as XML. The reading and the sentences are the ones api/_watch.js sends as alerts (kept the same on purpose),
// with the parts kept apart as well, and closure notices added (worded as notices: most close an airport to some aircraft only).
const tag = (s, t) => { const m = s.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)); return m ? m[1].replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : ''; };
const why = (s) => s.replace(/^([A-Za-z]+)\s*:\s*/, (_, c) => (({ WX: 'weather, ', VOL: 'volume, ', RWY: 'runway, ', STAFF: 'staffing, ', EQ: 'equipment, ' })[c.toUpperCase()] || '')).toLowerCase().replace(/[^a-z0-9 ,/().-]/g, ' ').replace(/\s+/g, ' ').trim();
const FAA_AP = /^[A-Z0-9]{3,4}$/;
export function parseFaaFull(xml) {
  const out = {}, add = (ap, x) => { if (FAA_AP.test(ap)) (out[ap] = out[ap] || []).push({ k: x.k, text: x.text, reason: x.reason || '', min: x.min || '', max: x.max || '', avg: x.avg || '', until: x.until || '', trend: x.trend || '' }); };
  const each = (name, fn) => { for (const m of String(xml || '').matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g'))) fn(m[1]); }, tail = (r) => (r ? ': ' + r : '');
  each('Program', (s) => { const ap = tag(s, 'ARPT'), until = tag(s, 'End_Time'), reason = why(tag(s, 'Reason')); add(ap, { k: 'stop', text: `Flights to ${ap} are being held at their gates${until ? ' until ' + until : ''}${tail(reason)}.`, reason, until }); });
  each('Ground_Delay', (s) => { const ap = tag(s, 'ARPT'), avg = tag(s, 'Avg'), reason = why(tag(s, 'Reason')); add(ap, { k: 'gdp', text: `Flights to ${ap} are being held on the ground${avg ? ', ' + avg + ' on average' : ''}${tail(reason)}.`, reason, avg, max: tag(s, 'Max') }); });
  each('Delay', (s) => { const ap = tag(s, 'ARPT'), reason = why(tag(s, 'Reason'));
    for (const m of s.matchAll(/<Arrival_Departure\s+Type="(\w+)"\s*>([\s\S]*?)<\/Arrival_Departure>/g)) { const dep = /^dep/i.test(m[1]), min = tag(m[2], 'Min'), max = tag(m[2], 'Max'), span = min && max && min !== max ? `${min} to ${max}` : max || min;
      add(ap, { k: dep ? 'dep' : 'arr', text: `${dep ? 'Departures from' : 'Arrivals into'} ${ap} are running${span ? ' ' + span : ''} late${tail(reason)}.`, reason, min, max, trend: tag(m[2], 'Trend').toLowerCase() }); } });
  each('Airport', (s) => { const ap = tag(s, 'ARPT'), until = tag(s, 'Reopen'), reason = tag(s, 'Reason').replace(/[^A-Za-z0-9 ,/().:!-]/g, ' ').replace(/\s+/g, ' ').trim(); add(ap, { k: 'closed', text: `The FAA lists a closure notice for ${ap}${until ? ', until ' + until : ''}${tail(reason)}.`, reason, until }); });
  return out;
}
let FAA = null;
// { ok, ap: { ORD: [...] } }, read at most every 90 seconds; ok: false when the FAA could not be read
export async function faa() {
  if (FAA && Date.now() - FAA.t < 90000) return FAA;
  const r = await get('https://nasstatus.faa.gov/api/airport-status-information', 6000, 'xml');
  if (r.s === 200 && /AIRPORT_STATUS_INFORMATION/i.test(r.body || '')) FAA = { t: Date.now(), ok: true, ap: parseFaaFull(r.body) };
  else if (!(FAA && FAA.ok && Date.now() - FAA.t < 10 * MIN)) return { t: Date.now(), ok: false, ap: {} }; // (a recent reading stands in for a failed one)
  return FAA;
}
// METAR codes in plain words
const COVER = { FEW: 'few clouds', SCT: 'scattered clouds', BKN: 'broken clouds', OVC: 'overcast' }, feet = (n) => Math.round(n).toLocaleString('en-US') + ' ft';
export function skyWords(clouds) {
  const L = (Array.isArray(clouds) ? clouds : []).filter((c) => c && c.cover).map((c) => ({ cover: String(c.cover).toUpperCase(), base: Number.isFinite(+c.base) && c.base !== null && c.base !== '' ? +c.base : null }));
  if (!L.length) return ''; const vv = L.find((c) => c.cover === 'VV' || c.cover === 'OVX'); if (vv) return 'sky obscured' + (vv.base != null ? ', ' + feet(vv.base) + ' up' : '');
  const layers = L.filter((c) => COVER[c.cover]).sort((a, b) => (a.base ?? 1e9) - (b.base ?? 1e9)), c = layers.find((x) => x.cover === 'BKN' || x.cover === 'OVC') || layers[0]; // the ceiling when there is one, else the lowest layer
  return c ? COVER[c.cover] + (c.base != null ? ' at ' + feet(c.base) : '') : L.some((x) => /^(CLR|SKC|CAVOK|NSC|NCD)$/.test(x.cover)) ? 'clear' : '';
}
const WX = { DZ: 'drizzle', RA: 'rain', SN: 'snow', SG: 'snow grains', IC: 'ice crystals', PL: 'ice pellets', GR: 'hail', GS: 'small hail', UP: 'precipitation', BR: 'mist', FG: 'fog', FU: 'smoke', VA: 'volcanic ash', DU: 'dust', SA: 'sand', HZ: 'haze', PY: 'spray', PO: 'dust whirls', SQ: 'squalls', FC: 'funnel cloud', SS: 'sandstorm', DS: 'dust storm' };
export function wxWords(s) {
  const out = [];
  for (const tok of String(s || '').toUpperCase().split(/\s+/).filter(Boolean)) {
    const m = tok.match(/^(\+|-|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)*)$/); if (!m || (!m[2] && !m[3])) continue;
    const what = (m[3].match(/../g) || []).map((c) => WX[c]).join(' and '), d = m[2];
    let w = d === 'TS' ? 'thunderstorm' + (what ? ' with ' + what : '') : d === 'SH' ? (what ? what + ' showers' : 'showers') : d === 'FZ' ? 'freezing ' + what : d === 'BL' ? 'blowing ' + what : d === 'DR' ? 'drifting ' + what : d === 'MI' ? 'shallow ' + what : d === 'BC' ? 'patches of ' + what : d === 'PR' ? 'partial ' + what : what;
    w = w.trim(); if (!w) continue; if (m[1] === '+') w = 'heavy ' + w; else if (m[1] === '-') w = 'light ' + w; else if (m[1] === 'VC') w += ' nearby';
    if (!out.includes(w)) out.push(w);
  }
  return out.join(', ');
}
const n_ = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(parseFloat(v)) ? parseFloat(v) : null);
// one METAR as the aviationweather.gov Data API gives it (field names read loosely), in the words a traveller uses
export function metarOut(m) {
  const vis = n_(m.visib), clouds = m.clouds, cover = String(m.cover || '').toUpperCase(), at = n_(m.obsTime) ?? (m.reportTime ? Date.parse(String(m.reportTime).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(m.reportTime) ? '' : 'Z')) / 1000 : null);
  const sky = skyWords(clouds) || (/^(CLR|SKC|CAVOK|NSC|NCD)$/.test(cover) || (Array.isArray(clouds) && clouds.some((c) => c && /^(CLR|SKC|CAVOK|NSC|NCD)$/i.test(c.cover || ''))) ? 'clear' : '');
  let cat = String(m.fltCat || m.flightCategory || m.flight_category || m.fltcat || '').toUpperCase(); if (!/^(VFR|MVFR|IFR|LIFR)$/.test(cat)) cat = '';
  if (!cat && (vis != null || Array.isArray(clouds))) { // the usual rule, from the ceiling and the visibility
    const ceil = (Array.isArray(clouds) ? clouds : []).filter((c) => c && /^(BKN|OVC|VV|OVX)$/i.test(c.cover || '') && n_(c.base) != null).reduce((a, c) => Math.min(a, n_(c.base)), Infinity), v = vis ?? 99;
    cat = ceil < 500 || v < 1 ? 'LIFR' : ceil < 1000 || v < 3 ? 'IFR' : ceil <= 3000 || v <= 5 ? 'MVFR' : 'VFR'; }
  return { temp_c: n_(m.temp), wind_kt: n_(m.wspd), wind_dir: typeof m.wdir === 'number' ? m.wdir : /^\d+$/.test(String(m.wdir ?? '')) ? +m.wdir : null, gust_kt: n_(m.wgst), vis_sm: vis, sky, wx: wxWords(m.wxString || m.wx_string || ''), cat, raw: String(m.rawOb || m.raw_text || '').slice(0, 300), at: at != null && Number.isFinite(at) ? Math.round(at > 1e11 ? at / 1000 : at) : null };
}
const MET = cache(100);
// METARs by ICAO ident: { ok, by: { KIAD: {...} } } (an empty answer is an answer: no station reported)
export const metars = (icaos) => MET.keep(icaos.join(','), async () => {
  const r = await get('https://aviationweather.gov/api/data/metar?ids=' + icaos.join(',') + '&format=json', 5000), by = {};
  if (r.s !== 200 && r.s !== 204) return { ok: false, by };
  for (const m of Array.isArray(r.body) ? r.body : []) { const id = m && String(m.icaoId || m.station_id || '').toUpperCase(); if (id && !by[id]) by[id] = metarOut(m); } // the newest comes first
  return { ok: true, by };
}, (v) => (v.ok ? 2 * MIN : 15000));

// for the tests: forget everything, and set the pace of the adsb.fi line
export const _reset = () => { for (const c of ALL) c.clear(); FAA = null; fiNext = 0; fiOff = 0; lolOff = 0; alNext = 0; alOff = 0; };
export const _tune = (o = {}) => { if (o.fiGap != null) FI_GAP = o.fiGap; if (o.fiLine != null) FI_LINE = o.fiLine; return { fiGap: FI_GAP, fiLine: FI_LINE }; };
