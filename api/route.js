// GET /api/route?code=UA1880 : the legs flown under a flight number. Two sources, said apart:
//   - the recordings (Nov 13-14 2026, adsb.lol, ODbL): every leg seen under the number, whole or in part, with its usual minutes and
//     departure times, and, when nothing flew under its own callsign, the same number flown by one of the airline's regional partners
//     (offered for the person to confirm, never assumed);
//   - the VRS standing data (Virtual Radar Server, CC0, read through adsb.lol's per-callsign mirror): the legs the number flies NOW, in
//     flying order. Numbers cover several legs a day and are handed to other routes at every schedule change, so this is what says which
//     recorded legs still hold (`cur`), and it fills in the legs the two recorded days never saw (`now`).
//   `route` is the most often seen recorded whole leg; when the current data answers and that leg is no longer flown, the first current leg.
//   `vrs`: true (it answered), false (it does not know the callsign), null (it could not be reached: everything else is as before).
// GET /api/route?o=IAD&d=SAN&al=UA : every flight number known on an airport pair (o and d may be lists: o=JFK,LGA,EWR), from the
//   recordings and from the VRS table of each airline asked (the one named, else those recorded on the pair and the large US airlines).
// adsbdb and hexdb are not used for routes: their route data may not be republished, and it was stale when checked (Dec 2026).
import { parseCode, lookup, routes, airport, airportOut, estMin, airlineName, IATA_ICAO, ICAO_IATA } from './_flight.js';
import { vrsRoute, vrsAirline } from './_src.js';

const json = (res, code, obj, cache) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache); res.end(JSON.stringify(obj)); };
const same = (a, b) => a.o.code === b.o.code && a.d.code === b.d.code;

async function byCode(f, res) {
  const base = lookup(f), whole = base.legs.filter((l) => l.o && l.d);
  let v = { ok: false, stops: [] }, under = '';
  if (f.cs) { v = await vrsRoute(f.cs); under = f.cs; if (v.ok === false && f.sfx) { const plain = f.cs.slice(0, -f.sfx.length), w = await vrsRoute(plain); if (w.ok !== false) { v = w; under = plain; } } } // "UAL1880A": the number without its letters, as with the recordings
  const now = [];
  if (v.ok) for (let i = 0; i + 1 < v.stops.length; i++) {
    const o = v.stops[i].ap, d = v.stops[i + 1].ap; if (!o || !d || o.code === d.code) continue;
    const rec = whole.find((l) => l.o.code === o.code && l.d.code === d.code);
    now.push({ o, d, dur: (rec && rec.dur) || estMin(o, d), tods: rec ? rec.tods : null, arrs: rec ? rec.arrs : null, rec: !!rec, n: rec ? rec.n : 0 });
  }
  let legs = base.legs.map((l) => ({ ...l, cur: !!(l.o && l.d && now.some((c) => same(c, l))) })), as = base.as, route = base.route;
  if (!legs.length && now.length) { legs = now.map((c) => ({ o: c.o, d: c.d, dur: c.dur, tods: [], arrs: [], n: 0, src: 'vrs', cur: true })); as = under; } // never recorded: the current legs stand in
  if (now.length && !(route && now.some((c) => same(c, route)))) { const c = now[0]; route = { o: c.o, d: c.d, dur: c.dur, tods: c.tods, src: 'vrs' }; }
  // an unknown flight is an answer too (route: null, legs: []), not an error; an answer made without the current data is kept only briefly
  json(res, 200, { ...f, known: !!f.cs, route, legs, as, partners: base.partners, now, vrs: v.ok }, v.ok === null ? 'public, max-age=60, s-maxage=300' : 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
}

// the recordings turned around: "IAD-SAN" -> [[callsign, minutes, departure minutes, arrival minutes, times seen], ...] (whole legs only)
let BY = null;
function recorded(key) {
  if (!BY) { BY = new Map(); const R = routes(), A = R.airports; for (const cs in R.r) for (const x of R.r[cs]) { if (x[0] < 0 || x[1] < 0) continue; const k = A[x[0]][0] + '-' + A[x[1]][0], L = BY.get(k); if (L) L.push([cs, x[2], x[3], x[4], x[5]]); else BY.set(k, [[cs, x[2], x[3], x[4], x[5]]]); } }
  return BY.get(key) || [];
}
const CS = /^([A-Z]{3})(\d{1,4})([A-Z]{0,2})$/, BIG = ['UAL', 'AAL', 'DAL', 'SWA', 'ASA', 'JBU', 'FFT', 'AAY', 'SCX', 'MXY'];
const list = (s) => { const L = [...new Set(String(s || '').toUpperCase().split(',').map((x) => x.trim()).filter(Boolean))]; return L.length && L.length <= 6 && L.every((c) => /^[A-Z0-9]{3}$/.test(c) && airport(c)) ? L : null; };

async function byPair(q, res) {
  const O = list(q.get('o')), D = list(q.get('d')), alq = String(q.get('al') || '').toUpperCase().trim();
  const al = !alq ? '' : /^[A-Z]{3}$/.test(alq) && ICAO_IATA[alq] ? alq : IATA_ICAO[alq] || null;
  const pairs = O && D ? O.flatMap((o) => D.filter((d) => d !== o).map((d) => [o, d])) : [];
  if (!pairs.length || al === null) return json(res, 400, { error: al === null && pairs.length ? 'unknown airline' : 'o and d must be airport codes, like o=IAD&d=SAN' }, 'public, s-maxage=86400');
  // which airlines' current tables to read: the one asked for; else those recorded on the pair (most seen first), then the large ones; ten at most
  const seen = new Map(); for (const [o, d] of pairs) for (const r of recorded(o + '-' + d)) { const m = CS.exec(r[0]); if (m) seen.set(m[1], (seen.get(m[1]) || 0) + r[4]); }
  const want = al ? [al] : [...new Set([...[...seen].sort((a, b) => b[1] - a[1]).map((x) => x[0]), ...BIG])].slice(0, 10);
  const tables = await Promise.all(want.map(vrsAirline)), T = new Map(want.map((c, i) => [c, tables[i]])), R = routes().r;
  const found = new Map(); // callsign + pair -> flight
  for (const [o, d] of pairs) {
    const key = o + '-' + d, A = airportOut(o), B = airportOut(d);
    const put = (cs, chain, rec) => {
      const m = CS.exec(cs); if (!m || (al && m[1] !== al)) return;
      if (m[3] && (R[m[1] + m[2]] || (T.get(m[1]) && T.get(m[1]).nums.has(m[2])))) return; // letters after a number that also exists plain: a callsign variant, not a number on a ticket
      const k = cs + ' ' + key, ia = ICAO_IATA[m[1]] || '', have = found.get(k);
      if (have) { if (chain && have.src === 'rec') { have.src = 'both'; have.chain = chain; } return; }
      found.set(k, { code: (ia || m[1]) + m[2] + m[3], cs, airline: ia, name: airlineName(ia), o, d, dur: (rec && rec[1]) || estMin(A, B), tods: rec && rec[2] && rec[2].length ? rec[2] : null, arrs: rec && rec[3] && rec[3].length ? rec[3] : null, src: rec ? (chain ? 'both' : 'rec') : 'vrs', chain: chain || key });
    };
    for (const r of recorded(key)) put(r[0], '', r);
    for (const t of tables) for (const x of (t.ok && t.pairs.get(key)) || []) put(x[0], x[3], null);
  }
  // in the order they leave (local time at the origin, near enough from its longitude), then those with no known time, by number
  const loc = (f) => (((f.tods[0] + Math.round(airport(f.o).lon / 15) * 60) % 1440) + 1440) % 1440;
  const flights = [...found.values()].sort((a, b) => (!a.tods - !b.tods) || (a.tods ? loc(a) - loc(b) : 0) || a.airline.localeCompare(b.airline) || parseInt(a.cs.slice(3), 10) - parseInt(b.cs.slice(3), 10) || a.cs.localeCompare(b.cs));
  const checked = want.filter((c) => T.get(c).ok), missed = want.filter((c) => !T.get(c).ok);
  json(res, 200, { o: O, d: D, flights, checked, missed }, missed.length ? 'public, max-age=60, s-maxage=300' : 'public, s-maxage=21600, stale-while-revalidate=604800');
}

export default async function handler(req, res) {
  try {
    const q = new URL(req.url, 'http://x').searchParams;
    if (q.has('o') || q.has('d')) return await byPair(q, res);
    const f = parseCode(q.get('code') || q.get('cs'));
    if (!f) return json(res, 400, { error: 'not a flight code' }, 'public, s-maxage=86400');
    return await byCode(f, res);
  } catch { return json(res, 502, { error: 'route lookup failed' }, 'no-store'); }
}
