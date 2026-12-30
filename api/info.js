// GET /api/info?do=... : small read-only lookups about one flight, in one function. Every answer is JSON; a lookup that fails says
// { error } (never a stack), and each upstream is asked with a timeout (see _src.js for the sources, their licences and their limits).
//   do=flight&cs=UAL1930   where one callsign is right now (adsb.fi, credit required, non-commercial; adsb.lol, ODbL, when adsb.fi has nothing)
//   do=plane&hex=a2bbc6    one airframe: registration, type, year built, the operator's code, and a photo (planespotters.net: the page
//                          must load the image from `thumb` itself, show `by` next to it and link it to `link`)
//   do=trace&hex=a2bbc6    what that aircraft flew in about the last day (adsb.lol trace, ODbL)
//   do=airports&ids=IAD,SAN  what the FAA says is slowing each airport, and its weather (FAA NAS Status, aviationweather.gov: public domain)
//   do=tail&cs=UAL444      the aircraft flying this number today, also while it is parked and silent: looked for live first, then in
//                          this site's own record of the sky (the last hours, see _hist.js), then its last day from the receivers' trace
//   do=status&code=UA444&date=2026-12-20   the airline's own times for a flight (scheduled, revised and actual, gate, terminal, cancelled),
//                          only when the site has a key for a flight-status feed (AERODATABOX_KEY, AeroDataBox through RapidAPI).
//                          Without a key the answer is { on: false }: nothing is made up in its place.
//   do=trip&code=UA1880&date=2026-12-25[&r=EWR-IAD]   what really happens with one flight on one day: its aircraft and where it is, when it took off and
//                          landed, the way it flew, the flight before and the one after (_trip.js). No date: the one that counts now
//   do=facts&q=DL401.2026-12-25.DFW-ATL,...   what is known of up to 80 flights: their usual times, and what they did when that was kept
//   do=longest             the flights over the US that have probably been in the air longest (an estimate, said as one)
// Never passed on: the registered owner (`ownOp`, `registered_owner`: often a bank trust, sometimes a private person), crew, passengers.
import { parseCode, routes, airport, icaoOf, kmBetween } from './_flight.js';
import { send, allow, origin } from './_kv.js';
import { ics } from '../late.js';
import { liveCs, liveHex, adsbdb, photo, trace, faa, metars, holdFiWhile, nearest } from './_src.js';
import { snapshot, walking } from './live.js';
import { histOn, index as histIndex, snapshot as histSnap, flown } from './_hist.js';
import { trip, known, remember } from './_trip.js';
import { places } from './_name.js';
holdFiWhile(walking); // one request per second to adsb.fi from this instance: while it walks the sky for `longest`, lookups go to adsb.lol

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bad = (res, error) => send(res, 400, { error });

async function flight(q, res) {
  const given = String(q.get('cs') || q.get('code') || '').toUpperCase().trim(), raw = /^[A-Z0-9 -]{3,12}$/.test(given) ? given.replace(/[ -]/g, '') : '', f = /^[A-Z]{3}\d[0-9A-Z]{0,4}$/.test(raw) ? null : parseCode(raw), cs = f && f.cs ? f.cs : raw; // a callsign as it is; "UA1930" is read as UAL1930
  if (!/^[A-Z0-9]{3,8}$/.test(cs)) return bad(res, 'not a callsign');
  const L = await liveCs(cs), a = L.a;
  if (!a && !L.ok) return send(res, 502, { error: 'live feeds unavailable' });
  const ground = !!a && a.alt_baro === 'ground', seen = a ? num(a.seen_pos) : null, lat = a ? num(a.lat) : null;
  send(res, 200, { cs, found: !!a, src: L.src, ac: a ? { hex: String(a.hex || '').toLowerCase(), r: a.r || '', t: a.t || '', desc: a.desc || '', year: +a.year > 1900 ? +a.year : null, lat, lon: num(a.lon),
    alt: ground ? 0 : num(a.alt_baro) ?? num(a.alt_geom), ground, gs: num(a.gs), trk: num(a.track) ?? num(a.true_heading), br: num(a.baro_rate) ?? num(a.geom_rate), sq: a.squawk || '', emergency: a.emergency || '',
    ias: num(a.ias), tas: num(a.tas), mach: num(a.mach), ws: num(a.ws), wd: num(a.wd), oat: num(a.oat), navAlt: num(a.nav_altitude_mcp), seen, ts: lat != null ? Math.round(L.now - (seen || 0) * 1000) : null } : null },
  a ? 'public, max-age=5, s-maxage=12, stale-while-revalidate=60' : 'public, max-age=5, s-maxage=30, stale-while-revalidate=60'); // not flying: asked again less often
}

// the maker, from a description like "BOEING 737 MAX 9"
const maker = (d) => { const w = String(d || '').trim().split(/\s+/), two = /^(DE HAVILLAND|MCDONNELL DOUGLAS|BRITISH AEROSPACE)\b/.exec(String(d || '').toUpperCase()); return two ? two[1].toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace('Mcd', 'McD') : /^[A-Za-z]{3,}$/.test(w[0] || '') ? w[0][0].toUpperCase() + w[0].slice(1).toLowerCase() : ''; };
async function plane(q, res) {
  const hex = String(q.get('hex') || '').toLowerCase(); if (!/^[0-9a-f]{6}$/.test(hex)) return bad(res, 'not an aircraft address');
  const [ph, live] = await Promise.all([photo(hex), liveHex(hex)]), out = { hex, r: '', t: '', desc: '', maker: '', year: null, age: null, op: '', photo: ph.photo, src: [] };
  let whole = ph.s === 200 || ph.s === 404;
  if (live.a && (live.a.r || live.a.t)) { // transmitting now: as adsb.fi's own database has it
    const a = live.a, cs = String(a.flight || '').trim(); Object.assign(out, { r: a.r || '', t: a.t || '', desc: a.desc || '', maker: maker(a.desc), year: +a.year > 1900 ? +a.year : null, op: /^[A-Z]{3}\d/.test(cs) ? cs.slice(0, 3) : '' }); out.src.push('adsb.fi');
  } else { const db = await adsbdb(hex), a = db.a; if (db.s !== 200 && db.s !== 404) whole = false;
    if (a) { Object.assign(out, { r: String(a.registration || ''), t: String(a.icao_type || ''), desc: String(a.type || ''), maker: String(a.manufacturer || ''), op: /^[A-Z0-9]{3}$/.test(a.registered_owner_operator_flag_code || '') ? a.registered_owner_operator_flag_code : '' }); out.src.push('adsbdb'); } }
  if (out.year) out.age = Math.max(0, new Date().getUTCFullYear() - out.year);
  if (out.photo) out.src.push('planespotters.net');
  // a day at most, counted from when the photo answer was read (their terms); briefly when something could not be asked
  const left = Math.round(86400 - (Date.now() - ph.at) / 1000);
  send(res, 200, out, !whole ? 'public, s-maxage=300' : !out.src.length ? 'public, s-maxage=3600' : `public, s-maxage=${Math.max(60, Math.min(86400, left))}`);
}

async function day(q, res) {
  const hex = String(q.get('hex') || '').toLowerCase(); if (!/^[0-9a-f]{6}$/.test(hex)) return bad(res, 'not an aircraft address');
  const T = await trace(hex);
  if (T.s === 429) return send(res, 503, { error: 'busy' });
  if (T.s === 404) return send(res, 404, { hex, legs: [], src: 'adsb.lol' }, 'public, s-maxage=120');
  if (T.s !== 200) return send(res, 502, { error: 'trace unavailable' });
  send(res, 200, { hex, r: T.r, t: T.t, desc: T.desc, year: T.year, legs: T.legs, now: T.now, from: T.from, src: 'adsb.lol' }, 'public, s-maxage=300, stale-while-revalidate=3600');
}

// Which aircraft is flying this number today, and where is it? A parked plane sends nothing, so when the live feeds have no such
// callsign the site's notes say which aircraft last flew it (_hist.js), and before there were notes its snapshots of the sky, back eight hours.
async function tail(q, res) {
  const given = String(q.get('cs') || '').toUpperCase().replace(/[ -]/g, ''), f = /^[A-Z]{3}\d[0-9A-Z]{0,4}$/.test(given) ? null : parseCode(given), cs = f && f.cs ? f.cs : given;
  if (!/^[A-Z0-9]{3,8}$/.test(cs)) return bad(res, 'not a callsign');
  const L = await liveCs(cs), a = L.a; let hex = a ? String(a.hex || '').toLowerCase() : '', seen = null;
  const N = !hex && histOn() ? await flown([cs], Date.now() - 30 * 3600000, Date.now()).catch(() => null) : null; if (N && N.list.length) hex = N.list[0].hex;
  if (!hex && histOn() && !(N && N.since < Date.now() - 8 * 3600000)) {
    const ts = (await histIndex().catch(() => [])).map((x) => x[0]).sort((x, y) => y - x).slice(0, 96);
    for (let i = 0; i < ts.length && !hex; i += 8) { const part = await Promise.all(ts.slice(i, i + 8).map((t) => histSnap(t).catch(() => null)));
      for (const s of part) { const row = s && Array.isArray(s.ac) ? s.ac.find((r) => r[1] === cs) : null; if (row) { hex = String(row[0]).toLowerCase(); seen = { at: s.t, lat: row[2], lon: row[3], ft: row[4], kt: row[5], trk: row[6], type: row[7] || '' }; break; } } }
  }
  if (!/^[0-9a-f]{6}$/.test(hex)) return send(res, 200, { cs, found: false, hist: histOn() }, 'public, max-age=10, s-maxage=45, stale-while-revalidate=120');
  const T = await trace(hex), ground = !!a && a.alt_baro === 'ground';
  send(res, 200, { cs, found: true, hex, r: (a && a.r) || (T.s === 200 ? T.r : '') || '', t: (a && a.t) || (T.s === 200 ? T.t : '') || (seen ? seen.type : ''), desc: (a && a.desc) || (T.s === 200 ? T.desc : '') || '',
    live: a && num(a.lat) != null ? { ground, lat: num(a.lat), lon: num(a.lon), alt: ground ? 0 : num(a.alt_baro) ?? num(a.alt_geom), gs: num(a.gs), trk: num(a.track) ?? num(a.true_heading), ap: ground ? nearest(a.lat, a.lon, 6) : null } : null,
    seen, legs: T.s === 200 ? T.legs.slice(-5) : [], now: T.s === 200 ? T.now : null, src: T.s === 200 ? 'adsb.lol' : '' }, 'public, max-age=10, s-maxage=40, stale-while-revalidate=120');
}

// one flight on one day (_trip.js). Kept at the edge for as long as nothing much can change
const KEPT = new Set(); // asked about here already
async function one(q, res, req) {
  const T = await trip({ code: q.get('code'), date: q.get('date'), r: q.get('r') || '' }); if (!T) return bad(res, 'a flight number, and the day it leaves: code=UA1880&date=2026-12-25');
  if (q.get('ics')) { const c = ics(T, `${origin(req)}/f/${T.code}/${T.date}${T.o && T.d ? `?r=${T.o.code}-${T.d.code}` : ''}`); if (!c) return bad(res, 'its times are not known'); res.statusCode = 200; res.setHeader('content-type', 'text/calendar; charset=utf-8'); res.setHeader('content-disposition', `inline; filename="${T.code}.ics"`); res.setHeader('cache-control', 'public, max-age=60'); res.setHeader('x-robots-tag', 'noindex'); return res.end(c); }
  // whoever asked will want to know what it did once it is over: it is looked at then, and kept
  const id = `${T.code}|${T.date}`; if (T.o && T.d && T.st !== 'down' && T.st !== 'past' && T.st !== 'lost' && !KEPT.has(id)) { if (KEPT.size > 4000) KEPT.clear(); KEPT.add(id); if (await allow(req, 'keep', 80, 3600)) await remember([{ code: T.code, date: T.date, o: T.o.code, d: T.d.code }]).catch(() => 0); }
  const near = T.usual ? Math.abs(T.t - T.usual.t0) < 5 * 3600000 : true, s = T.st === 'air' || T.st === 'inbound' ? 12 : T.st === 'gate' || T.st === 'quiet' ? 20 : T.st === 'down' ? (T.t - (T.on || T.off || 0) > 26 * 3600000 ? 86400 : 60) : T.st === 'past' ? 3600 : near ? 40 : 300;
  send(res, 200, T, `public, max-age=${Math.min(20, s)}, s-maxage=${s}, stale-while-revalidate=${Math.min(600, s * 5)}`);
}

// several flights (known() in _trip.js), and the airports in them
async function facts(q, res) {
  const L = (q.get('q') || '').split(',').slice(0, 80).map((s) => /^([A-Za-z0-9]{3,8})?\.(\d{4}-\d\d(?:-\d\d)?)?(?:\.([A-Za-z]{3})-([A-Za-z]{3}))?$/.exec(s)); if (!L.length || L.some((m) => !m || !(m[1] || m[3]))) return bad(res, 'q, like q=DL401.2026-12-25.DFW-ATL');
  const list = L.map((m) => ({ code: (m[1] && parseCode(m[1]) || { code: '' }).code, date: m[2] || '', o: (m[3] || '').toUpperCase(), d: (m[4] || '').toUpperCase() })), kn = await known(list); send(res, 200, { kn, ap: places(list.map((x, i) => ({ ...x, ...kn[i] }))) }, 'public, max-age=30, s-maxage=60, stale-while-revalidate=300');
}

// The airline's own picture of one flight number on one day: every leg it flies, with the times as scheduled, as revised, and as they
// happened. Asked of the feed at most every five minutes around the flight and every half hour otherwise (each ask is paid for).
const adbTime = (x) => { const u = x && (x.utc || x.local), t = u ? Date.parse(String(u).replace(' ', 'T')) : NaN; return Number.isFinite(t) ? t : null; };
const adbEnd = (e) => (e && typeof e === 'object' ? { ap: (e.airport && (e.airport.iata || e.airport.icao)) || '', s: adbTime(e.scheduledTime), e: adbTime(e.revisedTime) ?? adbTime(e.predictedTime), a: adbTime(e.runwayTime), gate: String(e.gate || '').slice(0, 8), term: String(e.terminal || '').slice(0, 8), belt: String(e.baggageBelt || '').slice(0, 8) } : null);
export function adbLegs(body) {
  return (Array.isArray(body) ? body : []).map((F) => { const dep = adbEnd(F && F.departure), arr = adbEnd(F && F.arrival); if (!dep || !arr || !dep.ap || !arr.ap) return null;
    const st = String((F && F.status) || '').toLowerCase(); return { o: dep.ap, d: arr.ap, st, cancelled: /cancel/.test(st), diverted: /divert/.test(st), dep, arr, reg: String((F.aircraft && F.aircraft.reg) || '').slice(0, 10), model: String((F.aircraft && F.aircraft.model) || '').slice(0, 40) }; }).filter(Boolean);
}
async function status(q, res) {
  const key = process.env.AERODATABOX_KEY || ''; if (!key) return send(res, 200, { on: false }, 'public, max-age=600, s-maxage=3600');
  const f = parseCode(String(q.get('code') || '').toUpperCase()), date = String(q.get('date') || ''); if (!f || !f.code || !/^\d{4}-\d\d-\d\d$/.test(date)) return bad(res, 'code and date');
  let body = null, s = 0;
  try { const r = await fetch(`https://aerodatabox.p.rapidapi.com/flights/number/${encodeURIComponent(f.code)}/${date}`, { headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': 'aerodatabox.p.rapidapi.com' }, signal: AbortSignal.timeout(8000) }); s = r.status; if (r.ok && s !== 204) body = await r.json(); } catch { s = 0; }
  if (s === 204 || s === 404) return send(res, 200, { on: true, code: f.code, date, legs: [], src: 'AeroDataBox' }, 'public, max-age=120, s-maxage=1800');
  if (!body) return send(res, 502, { on: true, error: 'status feed unavailable' });
  const legs = adbLegs(body), now = Date.now(), near = legs.some((l) => { const a = (l.dep.e ?? l.dep.s) || 0, b = (l.arr.a ?? l.arr.e ?? l.arr.s) || 0; return a && now > a - 3 * 3600000 && now < (b || a + 8 * 3600000) + 1800000; });
  send(res, 200, { on: true, code: f.code, date, legs, src: 'AeroDataBox' }, near ? 'public, max-age=60, s-maxage=300, stale-while-revalidate=120' : 'public, max-age=300, s-maxage=1800');
}

async function airports(q, res) {
  const ids = [...new Set(String(q.get('ids') || '').toUpperCase().split(',').map((x) => x.trim()).filter((c) => /^[A-Z0-9]{3}$/.test(c) && airport(c)))].sort();
  if (!ids.length || ids.length > 8) return bad(res, 'ids must be one to eight airport codes, like ids=IAD,SAN');
  const ic = ids.map(icaoOf), [F, M] = await Promise.all([faa(), ic.some(Boolean) ? metars(ic.filter(Boolean)) : { ok: true, by: {} }]), ap = {}, src = [];
  ids.forEach((id, i) => { ap[id] = { faa: (F.ok && F.ap[id]) || [], wx: (M.ok && ic[i] && M.by[ic[i]]) || null }; });
  if (F.ok) src.push('FAA NAS Status'); if (M.ok) src.push('aviationweather.gov'); // a source that could not be read is not named: its part is empty, not "all clear"
  send(res, 200, { t: Date.now(), ap, src }, F.ok && M.ok ? 'public, s-maxage=120, stale-while-revalidate=600' : 'public, s-maxage=20');
}

// in the air longest: for each airliner in the live sky whose number has a recorded route, how far it is from that route's origin, at
// the usual speed. Only above 10,000 ft and within 400 km of the line between the two airports, so that another leg under the same
// number is not counted. An estimate: the feed does not say when anything took off.
const R_ = Math.PI / 180, vec = (la, lo) => [Math.cos(la * R_) * Math.cos(lo * R_), Math.cos(la * R_) * Math.sin(lo * R_), Math.sin(la * R_)], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function offLine(o, d, p) { // km from p to the great circle through o and d, and whether p lies between them (give or take 400 km)
  const A = vec(o[0], o[1]), B = vec(d[0], d[1]), P = vec(p[0], p[1]), n = cross(A, B), len = Math.hypot(...n); if (len < 1e-9) return { km: kmBetween(o, p), between: true };
  const N = n.map((x) => x / len), slack = 400 / 6371;
  return { km: 6371 * Math.abs(Math.asin(Math.max(-1, Math.min(1, dot(N, P))))), between: dot(cross(A, P), N) > -slack && dot(cross(P, B), N) > -slack };
}
async function longest(res) {
  const d = await snapshot(); if (!d || !d.cells || !Array.isArray(d.ac)) return send(res, 503, { error: 'live feed unavailable' });
  const R = routes(), list = [];
  for (const a of d.ac) {
    if (!(a[4] > 10000)) continue; const x = R.r[a[1]], w = x && x.find((l) => l[0] >= 0 && l[1] >= 0); if (!w) continue; // the most often seen whole leg
    const O = R.airports[w[0]], D = R.airports[w[1]], o = [O[4], O[5]], p = [a[2], a[3]], off = offLine(o, [D[4], D[5]], p); if (off.km > 400 || !off.between) continue;
    list.push({ hex: a[0], cs: a[1], hours: +(kmBetween(o, p) / 13.2 / 60).toFixed(1), from: O[0], to: D[0], city: O[2] });
  }
  list.sort((a, b) => b.hours - a.hours);
  send(res, 200, { t: d.now, list: list.slice(0, 8), est: true, how: 'distance flown from the origin recorded for this flight number in Nov 2026, at typical speed' }, 'public, s-maxage=60, stale-while-revalidate=300');
}

export default async function handler(req, res) {
  try {
    const q = new URL(req.url, 'http://x').searchParams, what = q.get('do') || '';
    if (what === 'flight') return await flight(q, res);
    if (what === 'plane') return await plane(q, res);
    if (what === 'trace') return await day(q, res);
    if (what === 'airports') return await airports(q, res);
    if (what === 'longest') return await longest(res);
    if (what === 'tail') return await tail(q, res);
    if (what === 'status') return await status(q, res);
    if (what === 'trip') return await one(q, res, req);
    if (what === 'facts') return await facts(q, res);
    return bad(res, 'do must be flight, plane, trace, tail, trip, facts, status, airports or longest');
  } catch { return send(res, 502, { error: 'lookup failed' }); }
}
