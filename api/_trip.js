// What really happens with one flight on one day: where its aircraft is, when it took off and landed, the way it flew, what that aircraft
// flew before, and where it goes next. For the link page (link.js), the profile (name.js) and the flight view of the map.
//   GET /api/info?do=trip&code=UA1880&date=2026-12-25[&r=EWR-IAD]
// Everything here was received from the aircraft, or is said to be something else:
//   usual    the times this number usually keeps (the recordings of November 2026)
//   plan     on a leg: where it is going according to the public route list, not something that was seen
//   about    on a time: nobody heard the wheels leave or touch the ground, so it is worked out from the first or last sighting
// What is not known is left out. An aircraft is only named once it has sent this flight's number.
// Sources: adsb.fi (live), adsb.lol (an aircraft's last day, ODbL), this site's own notes (which aircraft flew a number, _hist.js; what a flight
// did, kept below), the VRS route list (CC0). adsb.lol gives a day of one aircraft at a time, 500 a day: read rarely, shared through the store.
import zlib from 'node:zlib';
import { kv, kvOn } from './_kv.js';
import { parseCode, validDate, lookup, airportOut, estMin, airlineName, kmBetween } from './_flight.js';
import { vrsRoute, liveCs, liveHex, trace, nearest, thin } from './_src.js';
import { flown, note } from './_hist.js';
import { known as sky } from './live.js';
import { typeName } from './_types.js';
import { whereIs } from './_near.js';
import { packWay, unpackWay } from '../way.js';
import { usual, dayAt, addDays, landsAt, MIN, HOUR, DAY } from '../when.js';
import { leftOn, offMin } from '../tz.js';

const place = (code) => (code ? airportOut(code) : null), km = (a, b) => kmBetween([a.lat, a.lon], [b.lat, b.lon]), num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const codeOf = (cs) => { const f = /^[A-Z]{3}\d/.test(cs || '') ? parseCode(cs) : null; return f ? f.code : ''; };

// ---- what a number flies: its legs in flying order (the route list as it is now; else the recorded ones), the one that is meant, and the
// callsigns it may be flying under
async function routeOf(f, r, date) {
  const base = lookup(f), first = (l) => { const u = usual(date, l); return u ? u.t0 : 0; }, whole = base.legs.filter((l) => l.o && l.d).sort((a, b) => first(a) - first(b)), v = f.cs ? await vrsRoute(f.cs) : { ok: false, stops: [] }, css = new Set([f.cs, base.as].filter(Boolean)), now = [];
  if (v.ok) for (let i = 0; i + 1 < v.stops.length; i++) { const o = v.stops[i].ap, d = v.stops[i + 1].ap; if (!o || !d || o.code === d.code) continue; const rec = whole.find((l) => l.o.code === o.code && l.d.code === d.code); now.push({ o, d, dur: (rec && rec.dur) || estMin(o, d), tods: rec ? rec.tods : null, arrs: rec ? rec.arrs : null }); }
  const legs = now.length ? now : whole, m = /^([A-Z]{3})-([A-Z]{3})$/.exec(String(r || '').toUpperCase()), O = m && m[1] !== m[2] ? place(m[1]) : null, D = m ? place(m[2]) : null; let leg = null;
  let listed = false; if (O && D) { const is = (l) => l.o && l.d && l.o.code === O.code && l.d.code === D.code; leg = legs.find(is) || whole.find(is); listed = !!leg;
    if (!leg) { const p = base.partners.find((q) => q.legs.some(is)); if (p) { css.add(p.cs); leg = p.legs.find(is); } } // a regional partner flies this number on this very route
    leg = leg || { o: O, d: D, dur: estMin(O, D), tods: null, arrs: null }; }
  return { legs, given: !!(O && D), listed, leg, css: [...css] };
}

// ---- the last day of one aircraft: its flights and the way of each. One copy serves everybody; it is read again only when what is wanted is
// not in it, and the more was read today the longer that takes
const DAYS = new Map(), GOING = new Map(), kDay = (hex) => 'g:tr:' + hex, kSpent = () => 'g:trn:' + new Date(Date.now()).toISOString().slice(0, 10); let SPENT = { k: '', n: 0, at: 0 };
const zip = (o) => zlib.gzipSync(JSON.stringify(o)).toString('base64'), unzip = (s) => { try { return JSON.parse(zlib.gunzipSync(Buffer.from(s, 'base64')).toString()); } catch { return null; } };
async function spent() { const k = kSpent(); if (!kvOn()) return SPENT.k === k ? SPENT.n : 0; if (SPENT.k !== k || Date.now() - SPENT.at > MIN) { const [n] = await kv([['GET', k]]).catch(() => [0]); SPENT = { k, n: +n || 0, at: Date.now() }; } return SPENT.n; }
async function count() { const k = kSpent(); SPENT = { k, n: (SPENT.k === k ? SPENT.n : 0) + 1, at: SPENT.at }; if (kvOn()) await kv([['INCR', k], ['EXPIRE', k, '172800']]).catch(() => {}); }
async function read(hex) {
  await count(); const r = await trace(hex); if (r.s !== 200) return null;
  const c = { t: Date.now(), r: r.r, ty: r.t, desc: r.desc, legs: mend(r.legs), ways: (r.ways || []).map((w) => packWay(w.map((p) => [p[0], p[1], p[4]]))), now: r.now };
  if (DAYS.size > 200) DAYS.delete(DAYS.keys().next().value); DAYS.set(hex, c); if (kvOn()) await kv([['SET', kDay(hex), c.t + ':' + zip(c), 'EX', '108000']]).catch(() => {}); return c;
}
// enough(copy): whether the copy there is says what is wanted
export async function dayOf(hex, enough = () => false) {
  let c = DAYS.get(hex) || null; if (!(c && enough(c)) && kvOn()) { const [raw] = await kv([['GET', kDay(hex)]]).catch(() => [null]); if (raw && !(c && c.t >= +raw.slice(0, raw.indexOf(':')))) { const x = unzip(raw.slice(raw.indexOf(':') + 1)); if (x) DAYS.set(hex, c = x); } }
  if (c && enough(c)) return c; const n = await spent(), age = c ? Date.now() - c.t : Infinity; if (n >= 470 || (c && (n >= 420 || age < (n < 150 ? 8 : n < 300 ? 20 : 45) * MIN))) return c;
  let p = GOING.get(hex); if (!p) GOING.set(hex, p = read(hex).finally(() => GOING.delete(hex))); return (await p.catch(() => null)) || c;
}
// Where a plane was heard since: [[lat, lon, ms], ...], a point a minute. Every look at a flight adds to it, so while somebody follows it its day does not
// have to be read again, and the way still reaches to the plane
const TAILS = new Map(), kTail = (hex) => 'g:tl:' + hex;
async function tail(hex, at) {
  let P = TAILS.get(hex) || []; if (kvOn()) { const [s] = await kv([['GET', kTail(hex)]]).catch(() => [null]), Q = String(s || '').split(';').map((x) => x.split(',').map(Number)).filter((x) => x.length === 3 && x.every(Number.isFinite)).map(([a, b, t]) => [a, b, t * 1000]); if (Q.length && (!P.length || Q[Q.length - 1][2] >= P[P.length - 1][2])) P = Q; }
  const l = P[P.length - 1]; if (l && at.ts - l[2] < 50000) return P; P = [...P.filter((x) => at.ts - x[2] < 5 * HOUR), [+at.lat.toFixed(3), +at.lon.toFixed(3), Math.round(at.ts / 1000) * 1000]].slice(-300); if (TAILS.size > 300) TAILS.delete(TAILS.keys().next().value); TAILS.set(hex, P);
  if (kvOn()) await kv([['SET', kTail(hex), P.map(([a, b, t]) => `${a},${b},${t / 1000}`).join(';'), 'EX', '21600']]).catch(() => {}); return P;
}
// from this moment to that one, was it heard every few minutes?
const whole = (P, t, end) => { for (const p of P) { if (p[2] <= t) continue; if (p[2] >= end) break; if (p[2] - t > 8 * MIN) return false; t = p[2]; } return end - t < 8 * MIN; };
// Receivers do not stand at every airport. An aircraft that was last heard near a place, and next heard leaving from it, landed there; one
// first heard near the place it had landed at left from it.
export function mend(legs) {
  const L = legs.map((l) => ({ ...l })), near = (at, code) => { const a = place(code); return !!(at && a) && kmBetween(at, [a.lat, a.lon]) < 400; };
  for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1], gap = b.t0 - (a.t1 || b.t0); if (!a.to && a.lost && b.from && gap > 900 && near(a.toAt, b.from)) a.to = b.from; else if (!b.from && a.to && gap > 900 && near(b.fromAt, a.to)) { b.from = a.to; b.first = true; } }
  return L;
}

// ---- what a flight did, kept for good: one record a number and day, { "DFW-ATL": fact }. The newest of a number on a route is kept as well
const FACT = 400 * 86400, kFact = (code, date) => `g:fx:${code}:${date}`, kLast = (cs, o, d) => `g:fl:${cs}:${o}-${d}`, kAway = (code, date) => `g:aw:${code}:${date}`;
const parse = (s) => { try { return s ? (typeof s === 'string' ? JSON.parse(s) : s) : null; } catch { return null; } };
// a flight as a record: airports, times in seconds, the aircraft, the way; b and a: the flights before and after, [callsign, from, to, left, landed, way]
const small = (l) => (l ? [l.cs || '', l.from ? l.from.code : '', l.to ? l.to.code : '', l.t0 ? Math.round(l.t0 / 1000) : 0, l.t1 ? Math.round(l.t1 / 1000) : 0, l.way || '', l.plan ? 1 : 0] : null);
const large = (x) => (x ? { cs: x[0], code: codeOf(x[0]), from: place(x[1]), to: place(x[2]), t0: x[3] ? x[3] * 1000 : null, t1: x[4] ? x[4] * 1000 : null, way: x[5] || '', ...(x[6] ? { plan: true } : {}) } : null);
const factOf = (T) => ({ o: T.o.code, d: T.d.code, to: T.to ? T.to.code : T.d.code, off: T.off ? Math.round(T.off / 1000) : 0, on: T.on ? Math.round(T.on / 1000) : 0, ab: (T.offAbout ? 1 : 0) + (T.onAbout ? 2 : 0), cs: T.cs, hex: T.plane.hex, r: T.plane.r, t: T.plane.t, km: T.km || 0, w: T.way || '', b: small(T.before), a: small(T.after), at: Math.round(Date.now() / 1000) });
const factIn = (q, raw) => { const m = parse(raw), all = m ? Object.values(m).sort((x, y) => x.off - y.off) : []; return !m ? null : !q.o || !q.d ? all[0] || null : m[`${q.o}-${q.d}`] || (all.length === 1 && elsewhere(q, all[0], q.legs) ? all[0] : null); };
export const factsOf = async (list) => { if (!kvOn() || !list.length) return list.map(() => null); const [v] = await kv([['MGET', ...list.map((q) => kFact(q.code, q.date))]]); return list.map((q, i) => factIn(q, v && v[i])); };
// where the flight of a day really went, as far as that is known without looking it up, for its title and its picture: { o, d } once it has landed, and { o }
// while it flies from a place no list has for its number (look() below leaves a note of that). leg: the route its link names
export async function really(f, date, leg = null) {
  if (!kvOn() || !f || !date) return null; const [v] = await kv([['MGET', kFact(f.code, date), kAway(f.code, date)]]), x = factIn({ ...(leg ? { o: leg.o.code, d: leg.d.code } : {}), legs: lookup(f).legs }, v && v[0]); if (x) return { o: place(x.o), d: place(x.to || x.d) };
  const o = place(v && v[1]); return o && (!leg || (await routeOf(f, `${leg.o.code}-${leg.d.code}`, date)).listed) ? { o, d: null } : null;
}
const TOLD = new Set(), away = (code, date, o) => { const k = `${code}:${date}:${o}`; if (!kvOn() || TOLD.has(k)) return null; if (TOLD.size > 500) TOLD.clear(); TOLD.add(k); return kv([['SET', kAway(code, date), o, 'EX', String(3 * 86400)]]).catch(() => TOLD.delete(k)); };
// The lists are sometimes behind: an airline gives a number to another route, for a season or for a holiday. When the aircraft of that day left from a
// place no list has for its number, and this was not the leg before or after the one asked for, then that is what the number flew
function elsewhere(q, x, legs = []) { const a = place(x.o), b = place(q.o), to = x.to || x.d; return !!a && !!b && km(a, b) > 60 && x.o !== q.d && to !== q.o && !legs.some((l) => l.o && l.o.code === x.o); }
async function keepFact(code, date, x) {
  if (!kvOn()) return; const [raw, last] = await kv([['GET', kFact(code, date)], ['GET', kLast(x.cs, x.o, x.d)]]), m = parse(raw) || {}, k = `${x.o}-${x.d}`, L = parse(last), cmds = []; m[k] = x;
  cmds.push(['SET', kFact(code, date), JSON.stringify(m), 'EX', String(FACT)]); if (!L || L.off < x.off) cmds.push(['SET', kLast(x.cs, x.o, x.d), JSON.stringify({ ...x, date, b: null, a: null }), 'EX', String(60 * 86400)]); await kv(cmds);
}

// the time of day it left last time, on another date at that airport
const again = (t0, o, date) => { const back = Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(dayAt(t0, o) + 'T12:00:00Z')) / DAY); return t0 + back * DAY + (offMin(o, t0) - offMin(o, t0 + back * DAY)) * MIN; };
// what is known of several flights at once, for a page that lists them, in seconds: u: [leaves, lands], the times they usually keep (or, when those
// were never recorded, kept the last time), and x: what they did, [off, on, about, landed at, aircraft, km, way, and left from when that is not the airport asked for]. Nothing is looked up for it
export async function known(list) {
  const F = await factsOf(list.map((q) => { const f = q.code && q.o && q.d ? parseCode(q.code) : null; return f ? { ...q, legs: lookup(f).legs } : q; })).catch(() => list.map(() => null)), sec = (t) => Math.round(t / 1000), out = list.map((q, i) => { const f = q.code && validDate(q.date) ? parseCode(q.code) : null, x = F[i], k = {}; if (!f) return k;
    const l = lookup(f).legs.filter((e) => e.o && e.d && (!q.o || (e.o.code === q.o && e.d.code === q.d))), u = l.length && (q.o || l.length === 1) ? usual(q.date, l[0], x ? x.off * 1000 : null) : null; if (u) k.u = [sec(u.t0), sec(u.t1)]; if (x) k.x = [x.off, x.on, x.ab, x.to, typeName(x.t), x.km, x.w, ...(x.o !== q.o ? [x.o] : [])]; return k; });
  const N = list.map((q, i) => [q, i]).filter(([q, i]) => !out[i].u && !out[i].x && q.o && q.d && validDate(q.date) && parseCode(q.code)); if (!N.length || !kvOn()) return out;
  const [L] = await kv([['MGET', ...N.map(([q]) => kLast(parseCode(q.code).cs, q.o, q.d))]]).catch(() => [null]); N.forEach(([q, i], j) => { const x = parse(L && L[j]), o = place(q.o), d = place(q.d); if (!x || !o || !d) return; const t = again(x.off * 1000, o, q.date); out[i].u = [sec(t), sec(t + (x.on ? (x.on - x.off) * 1000 : estMin(o, d) * MIN))]; }); return out;
}

// ---- one leg of the aircraft's day, as it is sent
// the way as far as the plane has come: that of its day, then where it was heard since (P), then where it is. Between two of these it counts as heard, unless
// more than twenty minutes lie between: { way, km (more than before) }
const DEAF = (a, b) => b[2] - a[2] > 22 * MIN && kmBetween(a, b) > 100;
function upTo(way, end, at, P = []) {
  const W = unpackWay(way), q = W[W.length - 1]; if (!q || at.ts <= end) return { way, km: 0 }; const N = [[q[0], q[1], end], ...P.filter((p) => p[2] > end && p[2] < at.ts - 1000), [at.lat, at.lon, at.ts]]; let d = 0; for (let i = 1; i < N.length; i++) d += kmBetween(N[i - 1], N[i]); if (d < 2) return { way, km: 0 };
  return { way: packWay([...W, ...thin(N, 70, DEAF).slice(1).map((i) => (DEAF(N[i - 1], N[i]) ? [N[i][0], N[i][1], 1] : [N[i][0], N[i][1]]))]), km: Math.round(d) };
}
const legOut = (l, way) => ({ cs: l.cs, code: codeOf(l.cs), from: place(l.from), to: place(l.to), t0: l.t0 * 1000, t1: l.t1 != null && !l.lost ? l.t1 * 1000 : null, way: way || '', ...(l.first ? { first: true } : {}), ...(l.lost ? { heard: { lat: l.toAt ? l.toAt[0] : null, lon: l.toAt ? l.toAt[1] : null, ts: l.t1 * 1000 } } : {}) });
// where a flight that is on its way, or about to leave, is going: from the route list
async function goesTo(cs, from) { const v = /^[A-Z]{3}\d/.test(cs || '') && from ? await vrsRoute(cs) : { ok: false }; if (!v.ok) return null; const i = v.stops.findIndex((s) => s.iata === from); return i >= 0 && v.stops[i + 1] ? v.stops[i + 1].ap : null; }
const planeOf = (hex, a, c) => { const t = (a && a.t) || (c && c.ty) || '', r = (a && a.r) || (c && c.r) || ''; return { hex, r, t, name: typeName(t, (a && a.desc) || (c && c.desc) || '') }; };

// is a plane in the air on this leg, by where it is and which way it flies: towards the end of it, or still turning out of its first airport
const RAD = Math.PI / 180, bearing = (a, b) => Math.atan2(Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD), Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD)) / RAD;
const astray = (l, p) => (p.trk == null ? 0 : Math.abs(((bearing(p, l.d) - p.trk + 540) % 360) - 180)), along = (l, p) => km(p, l.d) < 150 || km(p, l.o) < 100 || (astray(l, p) < 75 && km(p, l.o) + km(p, l.d) < km(l.o, l.d) * 1.35 + 200);

// an aircraft heard under this number is noted here as well: soon it may be out over the sea, where nobody hears it, and it is still this flight
const NOTED = new Set(), seenAs = (hex, cs, now) => { const k = `${cs}:${Math.floor(now / HOUR)}:${hex}`; if (NOTED.has(k) || !/^[0-9a-f]{6}$/.test(hex)) return; if (NOTED.size > 2000) NOTED.clear(); NOTED.add(k); return note([[hex, cs]], now).catch(() => NOTED.delete(k)); };
// the sky as the map shows it (live.js), for when the feeds have no answer about one flight: they are asked in turn and only so often. Looked at once a minute at most
let SKY = { t: 0, p: null }; async function onMap(css) { if (!SKY.p || Date.now() - SKY.t > MIN) SKY = { t: Date.now(), p: sky(false).catch(() => new Map()) }; const m = await SKY.p; for (const cs of css) { const r = m.get(cs); if (r && num(r[2]) != null) return { cs, now: r[8], a: { hex: r[0], flight: cs, lat: r[2], lon: r[3], alt_baro: r[4], gs: r[5], track: r[6], t: r[7], seen_pos: 0 } }; } return null; }
const HOT = new Map(); // the same question within a few seconds has the same answer
export function trip(q) {
  if (!q.date) return current(q); const k = [q.code, q.date, q.r || '', q.alone ? 1 : ''].join('|'), c = HOT.get(k); if (c && Date.now() - c.t < 6000) return c.p; if (HOT.size > 300) HOT.delete(HOT.keys().next().value);
  const p = look(q); HOT.set(k, { t: Date.now(), p }); p.catch(() => HOT.delete(k)); return p;
}
// no day named: the flight that counts now. Today's, by the clock where it leaves; yesterday's while that one is still on its way or has only just landed
async function current(q) {
  const f = parseCode(q.code); if (!f) return null; const now = Date.now(), utc = new Date(now).toISOString().slice(0, 10), W = await routeOf(f, q.r || '', utc), o = (W.leg || W.legs[0] || {}).o, day = o ? dayAt(now, o) : utc, T = await trip({ ...q, date: day }); if (!T || !['ahead', 'unseen', 'past'].includes(T.st)) return T;
  const P = await trip({ ...q, date: addDays(day, -1), alone: true }); return P && (P.st === 'air' || P.st === 'quiet' || P.st === 'gate' || (P.st === 'down' && P.on && now - P.on < 3 * HOUR)) ? P : T;
}
async function look({ code, date, r = '', alone = false }) { // alone: without asking when it last flew
  const f = parseCode(code); if (!f || !validDate(date)) return null; const now = Date.now(), W = await routeOf(f, r, date); let given = W.given, leg = W.leg || W.legs[0] || null; // (several legs and none named: the one being flown is looked for below)
  const T = { t: now, code: f.code, cs: f.cs, al: airlineName(f.iata), date, o: null, d: null, legs: W.legs.length, usual: null, st: 'ahead', off: null, on: null, to: null, km: 0, plane: null, at: null, way: '', before: null, after: null, last: null, next: null };
  const setLeg = (l) => { leg = l; T.o = l ? l.o : null; T.d = l ? l.d : null; T.usual = l ? usual(date, l) : null; }; setLeg(leg);
  // the hours that count: that whole day at the first airport, and the night after it for one that left late
  const day0 = T.o ? Date.UTC(...date.split('-').map((x, i) => +x - (i === 1 ? 1 : 0))) - offMin(T.o, Date.parse(date + 'T12:00:00Z')) * MIN : Date.parse(date + 'T00:00:00Z') - 14 * HOUR, from = day0 - 4 * HOUR, ends = T.o ? day0 + 24 * HOUR : day0 + 50 * HOUR, till = T.o ? day0 + 30 * HOUR : ends; // (no airport known: that date anywhere on earth)
  // which day's flight a leg is: the day it left, by the clock there; but one that left in the small hours, long before its usual time, is the
  // late one of the evening before, and one that left just before midnight is that of the next day when it usually leaves just after
  const belongs = (l) => { const at = l.t0 * 1000, a = place(l.from) || (l.fromAt && { lat: l.fromAt[0], lon: l.fromAt[1], country: '' }); if (!a) return false; const D = dayAt(at, a), R = W.legs.find((x) => x.o.code === l.from && (!l.to || x.d.code === l.to)) || (given && leg), u = R ? usual(date, R) : null, night = +new Date(at + offMin(a, at) * MIN).getUTCHours() < 5;
    if (D === date) return !(u && ((night && at < u.t0 - 6 * HOUR) || at > u.t0 + 21 * HOUR)); return !!u && (D > date ? night && at < u.t0 + 18 * HOUR : at >= u.t0 - 3 * HOUR); };
  const fits = (l) => !given || !leg || ((!l.from || l.from === leg.o.code) && (l.from || !l.to || l.to === leg.d.code) && (l.from || !l.fromAt || kmBetween(l.fromAt, [leg.o.lat, leg.o.lon]) < km(leg.o, leg.d)));

  // 1. it is over, and what it did is known
  const kept = (await factsOf([{ code: f.code, date, ...(given ? { o: leg.o.code, d: leg.d.code, legs: W.legs } : {}) }]).catch(() => [null]))[0]; if (kept && given && kept.o !== leg.o.code) given = false;
  if (kept) { const o = place(kept.o), d = place(kept.d); if (o && d) setLeg(W.legs.find((l) => l.o.code === kept.o && l.d.code === kept.d) || { o, d, dur: estMin(o, d) });
    Object.assign(T, { st: 'down', cs: kept.cs, off: kept.off * 1000 || null, on: kept.on * 1000 || null, to: place(kept.to), km: kept.km, way: kept.w, plane: { hex: kept.hex, r: kept.r, t: kept.t, name: typeName(kept.t) }, before: large(kept.b), after: large(kept.a) }); if (kept.ab & 1) T.offAbout = true; if (kept.ab & 2) T.onAbout = true;
    const over = kept.on ? kept.on * 1000 : kept.off * 1000; if ((T.after && T.after.t1) || now - over > 24 * HOUR) return T; } // (what it flew next is looked for as long as its last day reaches back)

  // 2. now: is its number in the air, or at a gate, and which aircraft was last heard under it
  let live = null, src = null; if (!kept && now > from && now < till + 14 * HOUR) for (const cs of W.css) { const L = await liveCs(cs); src = L; if (L.a && num(L.a.lat) != null) { live = { ...L, cs }; break; } }
  if (src && !live) live = await onMap(W.css);
  const A = live && live.a, ground = !!A && (A.alt_baro === 'ground' || (num(A.gs) != null && A.gs < 40 && num(A.alt_baro) != null && A.alt_baro < 1500)), ts = A ? Math.round(live.now - (num(A.seen_pos) || 0) * 1000) : 0;
  const at = A ? { lat: +A.lat.toFixed(4), lon: +A.lon.toFixed(4), alt: ground ? 0 : num(A.alt_baro) ?? num(A.alt_geom) ?? 0, gs: Math.round(num(A.gs) || 0), trk: num(A.track) ?? num(A.true_heading), ts, ground, ap: ground ? nearest(A.lat, A.lon, 8) : null } : null, hexA = A ? String(A.hex || '').toLowerCase() : ''; if (A) await seenAs(hexA, live.cs, now); const since = at && !ground && now - ts < 4 * MIN && /^[0-9a-f]{6}$/.test(hexA) ? await tail(hexA, at) : [];
  const seen = kept ? [{ hex: kept.hex }] : now > from ? [...(/^[0-9a-f]{6}$/.test(hexA) ? [{ hex: hexA }] : []), ...(await flown(W.css, from, Math.min(now, till + 2 * HOUR)).catch(() => ({ list: [] }))).list] : [], hexes = [...new Set(seen.map((x) => x.hex))].slice(0, 4);

  // 3. that aircraft's day: this flight in it, the one before and the one after
  let C = null, hex = '', i = -1; const find = async () => { for (const h of hexes) {
    const mine = (c) => { const all = c.legs.map((l, j) => [l, j]).filter(([l]) => (kept ? Math.abs(l.t0 - kept.off) < 1500 : W.css.includes(l.cs) && belongs(l) && fits(l))); if (!all.length) return -1; const up = all.find(([l]) => l.t1 == null), late = all.filter(([l]) => l.t1 != null && now - l.t1 * 1000 < 45 * MIN).pop(); return (up || late || (given || all.length < 2 ? all[0] : all[all.length - 1]))[1]; };
    const c = await dayOf(h, (x) => { const j = mine(x), l = x.legs[j], age = now - x.t; if (j < 0) return ground && h === hexA ? age < 12 * MIN : false; if (l.t1 == null) return !ground && (age < 10 * MIN || (age < 3 * HOUR && h === hexA && !!since.length && !!x.now && whole(since, x.now.at * 1000, ts))); if (l.lost && !kept) return age < 12 * MIN; const n = x.legs[j + 1]; return n ? n.t1 != null || age < 30 * MIN : age < 25 * MIN; });
    const j = c ? mine(c) : -1; if (j >= 0) { C = c; hex = h; i = j; return true; } if (h === hexA && !C) { C = c; hex = h; } } return false; };
  if (!(await find()) && given && W.listed) { const was = [C, hex]; given = false; const l = (await find()) ? C.legs[i] : null; if (!l || !l.from || l.first || !elsewhere({ o: leg.o.code, d: leg.d.code }, { o: l.from, to: l.to }, W.legs)) { given = true; i = -1; [C, hex] = was; } }
  const L = C && i >= 0 ? C.legs[i] : null;
  if (L) {
    if (!kept) { const same = W.legs.find((l) => (l.o.code === L.from || !L.from) && (!L.to || l.d.code === L.to)); if (!given && same) setLeg(same); else if (!given && L.from && (!T.o || T.o.code !== L.from)) { const o = place(L.from), d = place(L.to) || await goesTo(L.cs, L.from); if (o && d) setLeg({ o, d, dur: estMin(o, d) }); else if (o && (!T.o || km(o, T.o) > 60)) { setLeg(null); T.o = o; } } } // (it left from a place the lists do not have for this number: where it is going is not known until it lands)
    T.cs = L.cs; T.plane = planeOf(hex, A && hexA === hex ? A : null, C); const w = C.ways[i] || ''; if (w) T.way = w; T.km = L.km;
    if (!kept) { T.off = L.t0 * 1000; if (!L.from || L.first) { const away = T.o && L.fromAt ? kmBetween(L.fromAt, [T.o.lat, T.o.lon]) : 1e9; T.offAbout = true; if (away < 150) T.off -= Math.round(away / 7.5 * MIN); else if (away > 400) T.off = null; } }
    if (!kept && T.off && leg) T.usual = usual(date, leg, T.off); // (a number may keep two times: the one it kept today)
    const p = C.legs[i - 1], n = C.legs[i + 1]; if (p && L.t0 - (p.t1 || 0) < 36 * 3600 && !(kept && T.before)) T.before = legOut(p, C.ways[i - 1]);
    if (n) { T.after = legOut(n, C.ways[i + 1]); if (!T.after.to && !n.lost) { const d = await goesTo(n.cs, n.from); if (d) Object.assign(T.after, { to: d, plan: true }); } }
    if (T.before && !T.before.to && T.o && T.before.heard && kmBetween([T.before.heard.lat, T.before.heard.lon], [T.o.lat, T.o.lon]) < 400) T.before.to = T.o; // nobody heard it land, but this flight left from there
    const end = L.t1 != null && !L.lost ? L.t1 : null, now_ = !n && C.now ? C.now : null, near = T.d;
    if (end != null) { T.st = 'down'; T.on = end * 1000; T.to = place(L.to) || null; }
    else if (n) { T.st = 'down'; T.to = place(L.to || n.from) || null; T.on = null; } // it has left again since, so it landed; nobody heard when
    else { const heard = at && hexA === hex && !ground && ts > (now_ ? now_.at * 1000 : 0) ? at : now_ ? { lat: now_.lat, lon: now_.lon, alt: now_.alt || 0, gs: 0, trk: null, ts: now_.at * 1000, ground: !!now_.ground, ap: now_.ap } : at;
      if (at && hexA === hex && ground) { T.st = 'down'; T.at = at; T.on = null; T.to = place(at.ap); if (now - ts < 4 * MIN) { T.on = ts; T.onAbout = true; } } // on the ground, and the day's record has not caught up yet
      else { T.at = heard; T.st = heard && now - heard.ts < 4 * MIN ? 'air' : 'quiet'; const by = near || (heard && heard.alt < 5000 && T.o && km(heard, T.o) > 80 ? place(nearest(heard.lat, heard.lon, 30)) : null); // (where it goes is not known: the airport it was last heard low beside)
        if (T.st === 'quiet' && heard && by && km(heard, by) < 90 && heard.alt < 14000) { T.st = 'down'; T.to = by; T.d ||= by; T.on = heard.ts + Math.round(km(heard, by) / 6.5 + 2) * MIN; T.onAbout = true; if (T.on > now) T.on = now; T.at = null; } // it went out of hearing on its way down, just before the runway
        else if (T.st === 'quiet' && heard && near && now > landsAt({ ...heard, gs: Math.max(heard.gs, 400) }, near, heard.ts) + 2 * HOUR) T.st = 'lost';
        if (T.at && now_ && !now_.ground && T.way) { const u = upTo(T.way, now_.at * 1000, T.at, since); T.way = u.way; T.km += u.km; } } }
  } else if (A) { // its number is being sent, and its day could not be read, or does not hold this flight yet
    T.plane = planeOf(hexA, A, C); T.cs = live.cs; T.at = at;
    if (ground) { const here = T.o && (at.ap === T.o.code || km(at, T.o) < 8), there = T.d && (at.ap === T.d.code || km(at, T.d) < 8);
      if (here && now > from) { T.st = 'gate'; const p = C && C.legs.filter((l) => l.t1 != null).pop(); if (p) T.before = legOut(p, C.ways[C.legs.indexOf(p)]); } else if (there && !here && T.usual && now > T.usual.t0) { T.st = 'down'; T.to = T.d; } else { T.plane = T.at = null; T.st = 'ahead'; } }
    else { const day = C && C.legs.at(-1), other = day && day.t1 == null && W.css.includes(day.cs) && !(belongs(day) && fits(day)), on = (given ? [leg] : W.legs).filter((l) => along(l, at)), w = leftOn(on, { lat: at.lat, lon: at.lon, gs: at.gs }, now); // (on its way under this number, but on another leg of it, or on another day's flight)
      if (!other && (on.length || !leg) && !(given && W.legs.some((l) => l.o.code !== leg.o.code && along(l, at) && astray(l, at) < astray(leg, at) - 40)) && w.date === date && (!given || w.o || !leg)) { if (!given && w.o) { const l = W.legs.find((x) => x.o.code === w.o.code && x.d.code === w.d.code); if (l) setLeg(l); } T.st = now - ts < 4 * MIN ? 'air' : 'quiet'; } else T.plane = T.at = null; }
  }
  if (T.st === 'ahead' && !T.plane && now > (T.usual ? T.usual.t0 + 25 * MIN : ends)) T.st = now < (T.usual ? Math.max(T.usual.t0 + 16 * HOUR, ends) : till) ? 'unseen' : 'past';
  // the same number on its way to where this flight begins
  if (T.st === 'ahead' && T.o && W.legs.length > 1) { const k = W.legs.findIndex((l) => l.o.code === T.o.code && l.d.code === T.d.code); if (k > 0 && now > from - 8 * HOUR) for (const h of (await flown(W.css, from - 8 * HOUR, now).catch(() => ({ list: [] }))).list.slice(0, 2).map((x) => x.hex)) { const c = await dayOf(h, (x) => now - x.t < 12 * MIN), l = c && c.legs.filter((x) => W.css.includes(x.cs)).pop(); if (l && l.from === W.legs[k - 1].o.code && (l.t1 == null || (l.to === T.o.code && now - l.t1 * 1000 < 5 * HOUR))) { T.st = 'inbound'; T.before = legOut(l, c.ways[c.legs.indexOf(l)]); if (!T.before.to) Object.assign(T.before, { to: T.o, plan: true }); T.at = l.t1 == null && c.now ? { lat: c.now.lat, lon: c.now.lon, alt: c.now.alt || 0, gs: 0, trk: null, ts: c.now.at * 1000, ground: false, ap: null } : null; break; } } }

  // 4. landed, and nothing flown since: a new number sent at the gate says where it goes next; so does the route list, when this number flies on
  if (T.st === 'down' && !T.after && T.plane && now - (T.on || T.off || 0) < 12 * HOUR) { const h = await liveHex(T.plane.hex), a = h.a, cs = a ? String(a.flight || '').trim() : ''; if (a && num(a.lat) != null && a.alt_baro === 'ground') { T.at = { lat: +a.lat.toFixed(4), lon: +a.lon.toFixed(4), alt: 0, gs: Math.round(num(a.gs) || 0), trk: num(a.track) ?? num(a.true_heading), ts: now - Math.round((num(a.seen_pos) || 0) * 1000), ground: true, ap: nearest(a.lat, a.lon, 8) }; }
    if (cs && cs !== T.cs && T.to) { const d = await goesTo(cs, T.to.code); if (d) T.after = { cs, code: codeOf(cs), from: T.to, to: d, t0: null, t1: null, way: '', plan: true }; } }
  if (T.o && T.d && W.legs.length > 1) { const k = W.legs.findIndex((l) => l.o.code === T.o.code && l.d.code === T.d.code), n = k >= 0 ? W.legs[k + 1] : null; if (n && n.o.code === T.d.code) T.next = { o: n.o, d: n.d }; }
  if (T.o && T.st === 'down' && T.to && T.d && T.to.code !== T.d.code) T.other = true; // it came down somewhere else
  if (T.at) Object.assign(T.at, whereIs(T.at.lat, T.at.lon));
  if (T.at && T.d && !T.at.ground && (T.st === 'air' || T.st === 'quiet')) T.eta = landsAt({ ...T.at, gs: T.at.gs || 440 }, T.d, T.at.ts);

  if (T.plane && T.o && !T.d) await away(f.code, date, T.o.code);

  // 5. it is over: keep what it did
  if (T.st === 'down' && T.plane && T.off && (T.on || now - T.off > 6 * HOUR) && L && T.o && T.d && !(T.onAbout && now - (T.on || 0) < 20 * MIN)) { const x = factOf(T), was = kept; if (!was || was.on !== x.on || (!was.a && x.a) || (was.a && x.a && (was.a[4] !== x.a[4] || was.a[2] !== x.a[2]))) await keepFact(f.code, date, x).catch(() => {}); }

  // 6. nothing of today's is known: when this number last flew, and how
  if (!alone && !T.plane && T.o && T.d && T.st !== 'down') T.last = await lastRun(f, W.css, leg, date, now).catch(() => null);
  if (T.st === 'ahead' && !T.usual && T.last && T.last.t0) { const t0 = again(T.last.t0, T.o, date); T.about = { t0, ...(T.last.t1 ? { t1: t0 + T.last.t1 - T.last.t0 } : {}) }; } // no usual time is known: about when it left last time, and as long as it took then
  if (T.st === 'ahead' && T.about && now > T.about.t0 + 45 * MIN) T.st = 'unseen';
  if (src && !src.ok && !T.plane) T.deaf = true; // the live feeds did not answer: nothing is said about not having seen it
  return T;
}

// the last time this number flew this route: as kept, else that day looked up like any other, from the notes of the last two days
async function lastRun(f, css, leg, date, now) {
  if (!kvOn()) return null; const o = leg.o.code, d = leg.d.code, out = (x) => (x ? { date: x.date, cs: x.cs, t0: x.off * 1000, t1: x.on * 1000 || null, ab: x.ab, km: x.km, way: x.w, plane: { hex: x.hex, r: x.r, t: x.t, name: typeName(x.t) } } : null);
  const c = (await kv([['MGET', ...css.map((cs) => kLast(cs, o, d))]]))[0].map(parse).filter((x) => x && x.date < date).sort((a, b) => b.off - a.off)[0] || null; if (c && now - c.off * 1000 < 34 * HOUR) return out(c);
  const days = [...new Set((await flown(css, now - 34 * HOUR, now)).list.map((x) => dayAt(x.t + 30 * MIN, leg.o)))].filter((x) => x < date && !(c && x <= c.date)).slice(0, 2);
  for (const x of days) { const P = await trip({ code: f.code, date: x, r: `${o}-${d}`, alone: true }); if (P && P.st === 'down' && P.off && P.plane) return { date: x, cs: P.cs, t0: P.off, t1: P.on, ab: (P.offAbout ? 1 : 0) + (P.onAbout ? 2 : 0), km: P.km, way: P.way, plane: P.plane }; }
  return out(c);
}

// ---- flights somebody keeps on a page of their own: looked at once they should be over, whether or not anybody has the page open, so that what
// they did is kept. A list by time of the next look; the schedule (tick.js) works it off
const DUE = 'g:due', mark = (q) => [q.code, q.date, q.o && q.d ? `${q.o}-${q.d}` : ''].join('|');
export async function remember(list) {
  if (!kvOn()) return 0; const now = Date.now(), put = []; for (const q of list) { const f = parseCode(q.code), o = place(q.o), d = place(q.d); if (!f || !f.cs || !validDate(q.date)) continue;
    const l = o && d ? { ...(lookup(f).legs.find((x) => x.o && x.d && x.o.code === q.o && x.d.code === q.d) || { tods: null, arrs: null, dur: estMin(o, d) }), o, d } : null, u = l ? usual(q.date, l) : null, t = u ? u.t1 + 40 * MIN : Date.parse(q.date + 'T12:00:00Z') + 14 * HOUR; if (t > now - 20 * HOUR && t < now + 400 * DAY) put.push(String(Math.round(Math.max(t, now + 2 * MIN) / 1000)), mark(q)); }
  if (put.length) await kv([['ZADD', DUE, ...put]]); return put.length / 2;
}
export async function catchUp(most = 4, ask = trip) {
  if (!kvOn()) return 0; const now = Date.now(), [L] = await kv([['ZRANGEBYSCORE', DUE, '-inf', String(Math.floor(now / 1000)), 'LIMIT', '0', String(most)]]); let n = 0;
  for (const m of (L || []).slice(0, most)) { const [code, date, r] = m.split('|'), T = await ask({ code, date, r }).catch(() => null), old = now - Date.parse(date + 'T12:00:00Z') > 44 * HOUR; n++;
    if (!T || old || (T.st === 'down' && (T.on || now - (T.off || 0) > 20 * HOUR))) await kv([['ZREM', DUE, m]]); else { const wait = T.st === 'air' && T.eta ? Math.max(T.eta - now + 15 * MIN, 15 * MIN) : T.st === 'past' ? 6 * HOUR : HOUR; await kv([['ZADD', DUE, String(Math.round((now + wait) / 1000)), m]]); } }
  return n;
}
export const _forget = () => { DAYS.clear(); HOT.clear(); NOTED.clear(); TOLD.clear(); TAILS.clear(); SKY = { t: 0, p: null }; SPENT = { k: '', n: 0, at: 0 }; };
