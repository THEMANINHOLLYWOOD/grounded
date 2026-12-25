// When a flight usually leaves and lands, and what a clock at an airport says. The times of day come from the recordings (two days in
// November 2026), as local time at the airport; the pages that show them say "about". Used by the link page (link.js) and by the server
// (api/_trip.js). A place is { country, region, lat, lon }, a leg { o, d, dur, tods, arrs } as /api/route gives it.
import { offMin, REC_DAY } from './tz.js';
import { gcKm } from './geo.js';
export const MIN = 60000, HOUR = 3600000, DAY = 86400000;
export const kmOf = (a, b) => gcKm(a.lat, a.lon, b.lat, b.lon);
export const minutesOf = (l) => l.dur || Math.round(kmOf(l.o, l.d) / 13.2 + 22);
// a time of day from the recordings (minutes after 00:00 UTC then) on another date at that airport, in ms
export function momentOn(date, a, tod) { const [y, m, d] = date.split('-').map(Number), noon = Date.UTC(y, m - 1, d, 12), local = (((tod + offMin(a, REC_DAY)) % 1440) + 1440) % 1440; return Date.UTC(y, m - 1, d) + (local - offMin(a, noon)) * MIN; }
// { t0, t1 }: when this leg usually leaves and lands on a date (the date at the airport it leaves from), or null when no time of day is known.
// `near`: of several recorded times, the one closest to this moment
export function usual(date, l, near = null) {
  if (!date || !l || !l.o || !l.d) return null; const m = minutesOf(l) * MIN, T = l.tods && l.tods.length ? l.tods : null, A = l.arrs && l.arrs.length ? l.arrs : null; if (!T && !A) return null;
  let all = T ? T.map((t, i) => { const t0 = momentOn(date, l.o, t); return { t0, t1: t0 + m }; }) : A.map((t) => { let t1 = momentOn(date, l.d, t), t0 = t1 - m; const at = dayAt(t0, l.o); if (at !== date) { const k = at < date ? DAY : -DAY; t0 += k; t1 += k; } return { t0, t1 }; }); // (a flight that lands the day after it left)
  if (near != null) all = all.slice().sort((a, b) => Math.abs(a.t0 - near) - Math.abs(b.t0 - near)); return all[0];
}
// the date, and the time of day, at an airport
export const dayAt = (ms, a) => new Date(ms + offMin(a, ms) * MIN).toISOString().slice(0, 10);
export const clockAt = (ms, a) => new Date(ms + offMin(a, ms) * MIN).toLocaleTimeString('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).replace(/[ \u202f](AM|PM)\b/g, '\u00a0$1');
export const addDays = (date, n) => new Date(Date.parse(date + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
// when a plane in the air lands, from where it is, how fast it goes and what is left: { lat, lon, alt in feet, gs in knots } and the airport it
// flies to. On the way up it is not yet as fast as it will be. In ms
export function landsAt(p, d, now) { const left = kmOf(p, d), v = p.alt > 24000 ? Math.max(p.gs || 0, 250) : Math.max(p.gs || 0, left > 500 ? 430 : left > 250 ? 360 : left > 60 ? 260 : 160); return now + (left / (v * 1.852 / 60) + (left > 150 ? 6 : 2)) * MIN; }
