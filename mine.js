// A person's flights in time (the one that counts now, the next ones, the ones flown), and the short address of a single flight. Used by the
// pages behind a link (link.js), by the app (index.html) and by the server (api/_name.js).
// A flight: { code, date, o, d }: number, day it leaves (or only the month, "2026-05"), airports. What the server knows of it (known() in
// api/_trip.js) sits beside it: u: [leaves, lands], its usual times, and x: what it did, [off, on, about, to, aircraft, km, way, from], all in seconds
import { HOUR, DAY } from './when.js';
export const goes = (q) => [(q.x && q.x[7]) || q.o, (q.x && q.x[3]) || q.d]; // where it really left from and landed, once that is known
export const idOf = (q) => `${q.code || ''}|${q.date || ''}|${q.o || ''}-${q.d || ''}`;
// a wish without a day is met by a flight of that number, or on that route when it names no number: it is no wish any more
export const meets = (w, f) => !w.date && !!f.date && (w.code ? w.code === f.code && (!w.o || !f.o || (w.o === f.o && w.d === f.d)) : !!w.o && w.o === f.o && w.d === f.d);

// from when until when: { a, b } in ms; `sure` when a time of day is known, `real` when it is what happened
export function span(q) {
  if (q.x && q.x[0]) return { a: q.x[0] * 1000, b: (q.x[1] || q.x[0] + (q.u ? q.u[1] - q.u[0] : 4 * 3600)) * 1000, sure: true, real: true };
  if (q.u) return { a: q.u[0] * 1000, b: q.u[1] * 1000, sure: true }; const m = /^(\d{4})-(\d\d)(?:-(\d\d))?$/.exec(q.date || ''); if (!m) return null;
  return m[3] ? { a: Date.UTC(+m[1], m[2] - 1, +m[3]), b: Date.UTC(+m[1], m[2] - 1, +m[3]) + 30 * HOUR } : { a: Date.UTC(+m[1], m[2] - 1, 1), b: Date.UTC(+m[1], m[2] - 1, 1), month: true }; // (only the month known: a flight somebody remembers, so it is flown)
}
// { cur, next, flown }: the flight that counts now (from six hours before it leaves to three after it landed; when nobody saw it land, for ten), the ones
// to come, the soonest first, and the ones behind, the latest first
export function sortMine(list, now = Date.now()) {
  const L = list.map((q) => ({ q, s: span(q) })).filter((e) => e.s), open = L.filter(({ s }) => !s.month && now >= s.a - (s.sure ? 6 * HOUR : 0) && now <= s.b + (s.real ? 3 : s.sure ? 10 : 0) * HOUR);
  const off = ({ s }) => (now < s.a ? s.a - now : now > s.b ? (now - s.b) * 1.5 : s.sure ? 0 : HOUR), cur = open.sort((p, q) => off(p) - off(q) || q.s.a - p.s.a)[0] || null;
  return { cur: cur && cur.q, next: L.filter((e) => e !== cur && !e.s.month && e.s.a > now).sort((p, q) => p.s.a - q.s.a).map((e) => e.q), flown: L.filter((e) => e !== cur && (e.s.month || e.s.a <= now)).sort((p, q) => q.s.a - p.s.a).map((e) => e.q) };
}

// ---- the short address of one flight: /dl401-dec25, and /dl401-dec25-dfw-atl for a number that flies several legs a day. It holds the flight itself,
// so nobody has to take it. The year is left out: it is the one that brings the day closest
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], SHORT = /^([a-z0-9]{2}|[a-z]{3})(\d{1,4}[a-z]{0,2})-(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(\d{1,2})(?:-([a-z]{3})-([a-z]{3}))?$/;
export function shortOf(q, legs = 1, now = Date.now()) { // empty where it would lead somewhere else: another year, or a sign that is no flight number
  if (!q.code || !/^\d{4}-\d\d-\d\d$/.test(q.date || '')) return ''; const s = `${q.code.toLowerCase()}-${MON[+q.date.slice(5, 7) - 1]}${+q.date.slice(8)}${legs !== 1 && q.o && q.d ? `-${q.o}-${q.d}`.toLowerCase() : ''}`, b = readShort(s, now); return b && b.code === q.code.toUpperCase() && b.date === q.date ? s : '';
}
// the path of a flight's page, the short one where there is one
export const pageOf = (q, legs = 1) => { const s = shortOf(q, legs); return s ? '/' + s : `/f/${q.code}${q.date ? '/' + q.date : ''}${q.o && q.d ? `?r=${q.o}-${q.d}` : ''}`; };
export function readShort(s, now = Date.now()) {
  const m = SHORT.exec(String(s || '').toLowerCase()); if (!m) return null; const Y = new Date(now).getUTCFullYear(), mo = MON.indexOf(m[3]), all = [Y - 1, Y, Y + 1].map((y) => Date.UTC(y, mo, +m[4], 12)).filter((t) => new Date(t).getUTCMonth() === mo && new Date(t).getUTCDate() === +m[4]).sort((a, b) => Math.abs(a - now) - Math.abs(b - now));
  return all.length ? { code: (m[1] + m[2]).toUpperCase(), date: new Date(all[0]).toISOString().slice(0, 10), r: m[5] && m[5] !== m[6] ? `${m[5]}-${m[6]}`.toUpperCase() : '' } : null;
}
// where the page asks what happens with a flight; the server writes the same address into the page, so that the answer is under way before the script is
export const tripUrl = (q) => `/api/info?do=trip&code=${q.code}&date=${q.date || ''}${q.o && q.d ? `&r=${q.o}-${q.d}` : ''}`;
