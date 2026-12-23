// Which time zone an airport is in, and how far it is from UTC at a moment. Shared by the live map and the year page.
// ---- local time at an airport: its time zone from its country and state or province, with daylight saving from the browser's own
// time-zone data; where neither is known, an offset estimated from its longitude
const TZ_US = { CT: 'New_York', DE: 'New_York', DC: 'New_York', FL: 'New_York', GA: 'New_York', ME: 'New_York', MD: 'New_York', MA: 'New_York', NH: 'New_York', NJ: 'New_York', NY: 'New_York', NC: 'New_York', OH: 'New_York', PA: 'New_York', RI: 'New_York', SC: 'New_York', VT: 'New_York', VA: 'New_York', WV: 'New_York', MI: 'Detroit', IN: 'Indiana/Indianapolis', KY: 'Kentucky/Louisville',
  AL: 'Chicago', AR: 'Chicago', IL: 'Chicago', IA: 'Chicago', LA: 'Chicago', MN: 'Chicago', MS: 'Chicago', MO: 'Chicago', OK: 'Chicago', WI: 'Chicago', TX: 'Chicago', KS: 'Chicago', NE: 'Chicago', SD: 'Chicago', ND: 'Chicago', TN: 'Chicago',
  AZ: 'Phoenix', CO: 'Denver', ID: 'Boise', MT: 'Denver', NM: 'Denver', UT: 'Denver', WY: 'Denver', CA: 'Los_Angeles', NV: 'Los_Angeles', OR: 'Los_Angeles', WA: 'Los_Angeles', AK: 'Anchorage', HI: '!Pacific/Honolulu' };
const TZ_CA = { ON: 'Toronto', QC: 'Toronto', BC: 'Vancouver', AB: 'Edmonton', MB: 'Winnipeg', SK: 'Regina', NS: 'Halifax', NB: 'Moncton', PE: 'Halifax', NL: 'St_Johns', YT: 'Whitehorse', NT: 'Yellowknife', NU: 'Iqaluit' };
const TZ_AU = { NSW: 'Sydney', ACT: 'Sydney', VIC: 'Melbourne', QLD: 'Brisbane', WA: 'Perth', SA: 'Adelaide', NT: 'Darwin', TAS: 'Hobart' };
const TZ_MX = { BCN: 'America/Tijuana', BCS: 'America/Mazatlan', SIN: 'America/Mazatlan', NAY: 'America/Mazatlan', SON: 'America/Hermosillo', CHH: 'America/Chihuahua', ROO: 'America/Cancun' };
const TZ_C = { PR: 'America/Puerto_Rico', VI: 'America/St_Thomas', GU: 'Pacific/Guam', MP: 'Pacific/Saipan', AS: 'Pacific/Pago_Pago', GB: 'Europe/London', IE: 'Europe/Dublin', FR: 'Europe/Paris', DE: 'Europe/Berlin', NL: 'Europe/Amsterdam', BE: 'Europe/Brussels', LU: 'Europe/Luxembourg', ES: 'Europe/Madrid', IT: 'Europe/Rome', CH: 'Europe/Zurich', AT: 'Europe/Vienna', DK: 'Europe/Copenhagen', SE: 'Europe/Stockholm', NO: 'Europe/Oslo', FI: 'Europe/Helsinki', IS: 'Atlantic/Reykjavik', PL: 'Europe/Warsaw', CZ: 'Europe/Prague', HU: 'Europe/Budapest', GR: 'Europe/Athens', TR: 'Europe/Istanbul', IL: 'Asia/Jerusalem', AE: 'Asia/Dubai', QA: 'Asia/Qatar', SA: 'Asia/Riyadh', IN: 'Asia/Kolkata', JP: 'Asia/Tokyo', KR: 'Asia/Seoul', CN: 'Asia/Shanghai', HK: 'Asia/Hong_Kong', TW: 'Asia/Taipei', SG: 'Asia/Singapore', PH: 'Asia/Manila', TH: 'Asia/Bangkok', VN: 'Asia/Ho_Chi_Minh', NZ: 'Pacific/Auckland', FJ: 'Pacific/Fiji', CO: 'America/Bogota', PE: 'America/Lima', CL: 'America/Santiago', AR: 'America/Argentina/Buenos_Aires', EC: 'America/Guayaquil', PA: 'America/Panama', CR: 'America/Costa_Rica', GT: 'America/Guatemala', SV: 'America/El_Salvador', HN: 'America/Tegucigalpa', NI: 'America/Managua', BZ: 'America/Belize', JM: 'America/Jamaica', DO: 'America/Santo_Domingo', BS: 'America/Nassau', TT: 'America/Port_of_Spain', BB: 'America/Barbados', CU: 'America/Havana', HT: 'America/Port-au-Prince', AW: 'America/Aruba', CW: 'America/Curacao', SX: 'America/Lower_Princes', MF: 'America/Marigot', BQ: 'America/Kralendijk', KY: 'America/Cayman', TC: 'America/Grand_Turk', BM: 'Atlantic/Bermuda', LC: 'America/St_Lucia', AG: 'America/Antigua', KN: 'America/St_Kitts', VG: 'America/Tortola', AI: 'America/Anguilla', MS: 'America/Montserrat', GP: 'America/Guadeloupe', MQ: 'America/Martinique', DM: 'America/Dominica', GD: 'America/Grenada', VC: 'America/St_Vincent', GY: 'America/Guyana', SR: 'America/Paramaribo', EG: 'Africa/Cairo', ZA: 'Africa/Johannesburg', MA: 'Africa/Casablanca', ET: 'Africa/Addis_Ababa', KE: 'Africa/Nairobi', NG: 'Africa/Lagos', GH: 'Africa/Accra', SN: 'Africa/Dakar', PT: '' };
export function apZone(a) {
  if (!a) return ''; const c = a.country || '', r = a.region || '', lon = a.lon, lat = a.lat; let z = '';
  if (c === 'US') { z = TZ_US[r] || ''; // the states the zones split
    if (r === 'FL' && lon < -85.0) z = 'Chicago'; else if (r === 'TN' && lon > -85.6) z = 'New_York'; else if (r === 'KY' && lon < -86.5) z = 'Chicago'; else if (r === 'IN' && lon < -87.0) z = 'Chicago'; else if (r === 'MI' && lat > 45.4 && lon < -87.6) z = 'Menominee';
    else if (r === 'TX' && lon < -104.9) z = 'Denver'; else if ((r === 'SD' && lon < -100.5) || (r === 'NE' && lon < -101.4) || (r === 'ND' && lon < -101.5) || (r === 'KS' && lon < -101.4)) z = 'Denver'; else if (r === 'ID' && lat > 45.4) z = 'Los_Angeles'; else if (r === 'AK' && lon < -169) z = 'Adak';
    return z ? (z[0] === '!' ? z.slice(1) : 'America/' + z) : ''; }
  if (c === 'CA') return TZ_CA[r] ? 'America/' + TZ_CA[r] : ''; if (c === 'AU') return TZ_AU[r] ? 'Australia/' + TZ_AU[r] : ''; if (c === 'MX') return TZ_MX[r] || 'America/Mexico_City';
  if (c === 'PT') return lon < -20 ? 'Atlantic/Azores' : 'Europe/Lisbon'; if (c === 'BR') return lon > -50 ? 'America/Sao_Paulo' : ''; return TZ_C[c] || '';
}
const tzFmt = new Map();
// minutes ahead of UTC at an airport, at a moment
export function offMin(a, ms) {
  const z = apZone(a);
  if (z) { try { let f = tzFmt.get(z); if (!f) tzFmt.set(z, f = new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }));
    const p = {}; for (const x of f.formatToParts(ms)) p[x.type] = +x.value; return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - Math.floor(ms / 60000) * 60000) / 60000); } catch { /* an unknown zone: estimate */ } }
  return Math.round(a.lon / 15) * 60;
}
export const REC_DAY = Date.UTC(2026, 10, 14, 12); // the recordings' times of day are UTC on Nov 13-14 2026; airlines keep local times across daylight saving

// ---- which day did the plane in the air leave? A red-eye seen after midnight left yesterday, and the reader may be in another time zone.
// legs: what the number flies ({ o, d, tods }), p: where it is now ({ lat, lon, gs in knots }). -> { o, d, date: 'YYYY-MM-DD' at the airport it left }
const far = (a, b) => { const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); };
const dayAt = (a, ms) => new Date(ms + offMin(a, ms) * 60000).toISOString().slice(0, 10);
export function leftOn(legs, p, now) {
  const L = (legs || []).filter((l) => l && l.o && l.d && l.o.lat != null && l.d.lat != null).map((l) => ({ l, off: far(l.o, p) + far(p, l.d) - far(l.o, l.d) })).sort((a, b) => a.off - b.off)[0];
  if (!L || L.off > 500) return { o: null, d: null, date: dayAt({ lat: p.lat, lon: p.lon }, now - 2 * 3600000) }; // no route that passes here: the day it was two hours ago, under the plane
  const { o, d, tods } = L.l, up = now - (far(o, p) / Math.max(380, (p.gs || 0) * 1.852 * 0.92) + 0.15) * 3600000, min = new Date(up + offMin(o, up) * 60000), m = min.getUTCHours() * 60 + min.getUTCMinutes();
  // it belongs to the day it was meant to leave: one planned for 11:50 PM that left at 12:20 is still last night's flight
  const late = (tods || []).map((t) => (((m - (t + offMin(o, REC_DAY))) % 1440) + 1440) % 1440).sort((a, b) => a - b)[0];
  return { o, d, date: dayAt(o, late != null && late < 300 && late > m ? up - (m + 1) * 60000 : up) };
}
