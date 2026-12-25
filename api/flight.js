// GET /f/<code>/<date> (rewritten here by vercel.json): the page of one flight (link.html), with this flight's title and picture in its head. Only
// the flight number and the date ever appear in the address, and the two airports (?r=EWR-IAD) when the route was read from a pass or typed by hand.
import { parseCode, validDate, lookup, givenRoute, airportOut } from './_flight.js';
import { vrsRoute } from './_src.js';
import { really } from './_trip.js';
import { linkPage, flightSaid, flightPic, nameOf } from './_page.js';
import { said, short } from '../tell.js';
import { tripUrl } from '../mine.js';
// The route in the title is the one the number flies now (the public route list), not the one it flew when the recordings were made.
// A number with several legs a day names no route: which leg is meant is only known on the page.
export async function nowRoute(f) {
  const v = f.cs ? await vrsRoute(f.cs).catch(() => ({ ok: null, stops: [] })) : { ok: null, stops: [] }; if (!v.ok) return { r: lookup(f).route, vrs: false };
  const legs = []; for (let i = 0; i + 1 < v.stops.length; i++) { const o = v.stops[i].ap, d = v.stops[i + 1].ap; if (o && d && o.code !== d.code) legs.push({ o, d }); }
  return { r: legs.length === 1 ? legs[0] : null, vrs: legs.length === 1 };
}
// the page of a flight, whatever address led to it. What the aircraft of that day is known to have done goes before the lists
export async function flightPage(req, res, { code, date = '', r = '', path = '' }) {
  const f = parseCode(code); if (!f) return linkPage(req, res, { title: 'A flight', desc: 'Where the plane really is, where it came from and when it lands.', boot: { k: 'none' }, status: 404, path: path || '/' });
  const given = givenRoute(f, r), [cur, did] = await Promise.all([given ? null : nowRoute(f), date ? really(f, date, given).catch(() => null) : null]), R = did ? (did.d ? did : null) : given || (cur && cur.r) || null, from = did && !did.d ? did.o : null;
  const pair = given ? `${given.o.code}-${given.d.code}` : '', ap = {}; if (R) for (const x of [R.o, R.d]) { const a = airportOut(x.code) || x; ap[a.code] = [a.code, a.name, a.city, a.country, a.lat, a.lon, a.region || '']; }
  return linkPage(req, res, { ...flightSaid(f, R, date, from), img: flightPic(f, did || given || (cur && cur.vrs) ? R : null, date, from), path: path || `/f/${f.code}${date ? '/' + date : ''}${pair ? '?r=' + pair : ''}`, ask: tripUrl({ code: f.code, date, ...(given ? { o: given.o.code, d: given.d.code } : {}) }), say: R ? `${nameOf(R.o)} to ${nameOf(R.d)}` : said(f.code), sub: R && date ? `${said(f.code)}, ${short(date)}` : '',
    boot: { k: 'f', code: f.code, date, r: pair, ...(R ? { o: R.o.code, d: R.d.code } : {}), ap }, list: true, cache: 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400' });
}
export default async function handler(req, res) {
  const u = new URL(req.url, 'http://x'), parts = u.pathname.split('/').filter(Boolean), q = u.searchParams;
  return flightPage(req, res, { code: q.get('code') || (parts[0] === 'f' ? parts[1] : ''), date: validDate(q.get('date') || (parts[0] === 'f' ? parts[2] : '')), r: q.get('r') || '' });
}
