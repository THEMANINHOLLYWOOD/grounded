// The live sky, put together from circles. adsb.fi answers one question a second: what is flying within 250 nautical miles of a point.
// These 140 points, busiest first, take in about 95% of the world's airline flights that anyone receives (worked out from a typical day;
// the third number is a circle's share of them, in thousandths). A circle is asked again the sooner the more flights are in it: the
// busiest about every 50 seconds, the quietest every six minutes, and the page flies every plane on between two sightings.
export const CELLS = [
  [40, -78.2, 53], [48, 8.3, 51], [38, -88.6, 41], [32, -83.3, 39], [36, -115.7, 31], [52, -1.3, 30], [32, -95.1, 28], [42, 0.3, 27], [46, 18.7, 26], [38, -103.9, 25],
  [40, 26.3, 19], [36, 136.4, 18], [42, -93.9, 17], [24, 115.6, 16], [54, 13.9, 16], [26, -79.9, 14], [34, 128.8, 14], [38, -7.4, 14], [34, 114.3, 13], [42, 11.1, 13],
  [46, -119.5, 12], [26, 53.6, 12], [44, -71.6, 12], [44, -85.5, 12], [4, 102.7, 11], [18, 76.6, 11], [34, -107.6, 11], [38, 35.7, 10], [14, 104.4, 10], [26, 124.9, 9],
  [40, -120, 9], [42, -110, 9], [-22, -46.3, 9], [46, -4.4, 9], [36, -78.6, 8], [26, 78.1, 8], [34, -98, 7], [20, 109.5, 7], [32, -14.9, 7], [22, -100.2, 7],
  [24, 84.9, 7], [30, -87.6, 7], [60, 12, 6], [48, -99.3, 6], [-4, 108.7, 6], [-34, 148.1, 6], [50, -111.5, 6], [30, 46.3, 6], [34, 32.3, 5], [38, 18, 5],
  [38, 119.5, 5], [48, -60.4, 5], [48, 23.2, 5], [42, 43.4, 5], [12, 79.7, 5], [24, 58.6, 5], [40, 143.7, 5], [16, 119.6, 4], [32, 107.7, 4], [30, 117.9, 4],
  [8, 108.8, 4], [54, -6.5, 4], [56, 23.9, 4], [-28, 150.7, 4], [-40, 172.5, 3], [16, 98.8, 3], [44, 31.3, 3], [60, -152, 3], [22, 70.2, 3], [32, 39.3, 3],
  [28, -103, 3], [30, 131.8, 3], [50, 3.6, 3], [30, -110.7, 3], [42, -99.3, 3], [8, -77, 3], [20, -69.3, 3], [8, 98.7, 3], [-28, -50.9, 3], [-36, 141.4, 3],
  [18, 85, 3], [52, -124.8, 3], [-16, -42.7, 3], [24, -155.9, 2], [16, 111.3, 2], [50, -92.9, 2], [-28, 26.1, 2], [30, 74, 2], [58, -138.5, 2], [-12, -77.8, 2],
  [50, -52.4, 2], [-32, -59.7, 2], [48, -78.4, 2], [0, 106, 2], [10, 120.6, 2], [16, -78.1, 2], [24, -94.6, 2], [44, 50.8, 2], [60, -168, 2], [-30, 117.9, 2],
  [32, -73.9, 2], [38, 2.7, 2], [-10, -37.8, 2], [58, 4.9, 2], [64, 20.7, 2], [54, 37.8, 2], [22, 117.7, 2], [6, 115.6, 2], [34, 25.1, 2], [22, 102.6, 2],
  [50, -68, 2], [14, 71.5, 2], [20, 92.4, 2], [50, 16, 2], [2, -75.9, 1], [34, -124.5, 1], [46, -10.1, 1], [18, -93.8, 1], [62, -22.4, 1], [22, -76.5, 1],
  [34, 124, 1], [-22, 147.9, 1], [-32, 20.5, 1], [58, -112.1, 1], [28, 109.9, 1], [-32, -69.2, 1], [14, -62.5, 1], [36, -93.5, 1], [18, -22.3, 1], [-32, 136, 1],
  [24, -105.6, 1], [42, 113.3, 1], [42, -64.3, 1], [48, -105.3, 1], [38, 45.9, 1], [54, 82, 1], [34, -6.3, 1], [36, 10.4, 1], [-18, -51.7, 1], [-8, 112.8, 1],
];
import { ahead, lasts } from '../packed.js';
const AIRLINE = /^[A-Z]{3}\d[0-9A-Z]{0,4}$/, RAD = Math.PI / 180;
export const OLD = 14 * 60000; // a flight nobody has heard for this long is not counted on: for the alerts and for a flight somebody asks about
export const lost = (r, now) => now - r[8] > lasts(r[4], r[5], r[10]); // on the map it is flown on a little longer (packed.js)
const num = (v, dp = 0) => (typeof v === 'number' && Number.isFinite(v) ? +v.toFixed(dp) : null);
// one aircraft of the feed as a row: [0 hex, 1 callsign, 2 lat, 3 lon, 4 feet (-1 on the ground), 5 knots, 6 track, 7 type, 8 ms of the position,
// 9 registration, 10 climb rate ft/min, 11 squawk, 12 year built, 13 wind speed kt and 14 direction the aircraft measures, 15 outside air
// temperature C, 16 Mach, 17 the altitude dialled into the autopilot (ft)]; null where the feed sends nothing. Never owner or operator.
export function row(a, now, ground = false) {
  const cs = (a.flight || '').trim(), gnd = a.alt_baro === 'ground'; if (!a.hex || a.hex.length !== 6 || !AIRLINE.test(cs) || a.lat == null || a.lon == null || (gnd ? !ground : typeof a.alt_baro !== 'number') || (a.seen_pos ?? 99) > 60) return null;
  return [a.hex, cs, +a.lat.toFixed(4), +a.lon.toFixed(4), gnd ? -1 : Math.max(0, Math.round(a.alt_baro)), Math.round(a.gs || 0), Math.round(a.track ?? a.true_heading ?? 0), a.t || '', Math.round(now - (a.seen_pos || 0) * 1000), a.r || '', typeof a.baro_rate === 'number' ? Math.round(a.baro_rate) : null, a.squawk || '',
    +a.year > 1900 ? +a.year : null, num(a.ws), num(a.wd), num(a.oat), num(a.mach, 3), num(a.nav_altitude_mcp)];
}
export const km = (a, b, c, d) => { const s = Math.sin((c - a) * RAD / 2), t = Math.sin((d - b) * RAD / 2); return 12742 * Math.asin(Math.min(1, Math.sqrt(s * s + Math.cos(a * RAD) * Math.cos(c * RAD) * t * t))); };
// what one circle says, worked into the sky: newer sightings win, and a flight that should be well inside it but is not there has landed
export function merge(by, [la, lo], ac, now) {
  const here = new Set(); let n = 0; for (const a of ac) { const r = row(a, now); if (!r) { if (a.hex && a.alt_baro === 'ground') by.delete(a.hex); continue; } here.add(r[0]); const old = by.get(r[0]); if (!old || old[8] < r[8]) by.set(r[0], r); n++; }
  for (const [hex, r] of by) { if (here.has(hex)) continue; if (lost(r, now)) { by.delete(hex); continue; } if (now - r[8] < 45000 || Math.abs(r[2] - la) > 6) continue; const [a, b] = ahead(r, now); if (km(la, lo, a, b) < 420) by.delete(hex); }
  return n;
}
// the circles to ask next, most urgent first
export const urgent = (seen, now, n) => CELLS.map(([, , w], i) => [Math.min(3600e3, now - seen[i]) * Math.sqrt(w), i]).sort((a, b) => b[0] - a[0]).slice(0, n).map((x) => x[1]);
// the America of the older pages (air.html, classic.html): the lower 48, Alaska and Hawaii, with a rim of sea
export const america = (la, lo) => (la >= 23 && la <= 50.5 && lo >= -128 && lo <= -64) || (la > 51 && (lo < -129 || lo > 170)) || (la > 17 && la < 24.5 && lo > -162.5 && lo < -153);
// how much of the traffic has been looked at in the last ms, 0 to 1
export const share = (seen, now, ms) => { let a = 0, b = 0; CELLS.forEach(([, , w], i) => { b += w; if (now - seen[i] < ms) a += w; }); return a / b; };
