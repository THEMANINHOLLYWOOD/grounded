// Many aircraft in few bytes: columns instead of rows, each a list of whole numbers, positions as steps from the one before. The world's
// flights (about 8,000) are some 130 KB on the wire this way. Used by the page, by api/live.js and by the recorded history (api/_hist.js).
//   a row: [hex, callsign, lat, lon, feet, knots, track, type, ms of the position, ...details]     feet is -1 on the ground
export function pack(rows, now) {
  const L = [...rows].sort((a, b) => Math.round(a[2] / 3) - Math.round(b[2] / 3) || a[3] - b[3]), T = new Map(), o = { v: 2, now, n: L.length, hex: '', cs: '', types: [], ty: [], la: [], lo: [], al: [], gs: [], tr: [], ag: [] }, cs = []; let pa = 0, po = 0;
  for (const r of L) { const la = Math.round(r[2] * 1000), lo = Math.round(r[3] * 1000), ty = r[7] || ''; if (!T.has(ty)) { T.set(ty, T.size); o.types.push(ty); }
    o.hex += r[0]; cs.push(r[1]); o.ty.push(T.get(ty)); o.la.push(la - pa); o.lo.push(lo - po); pa = la; po = lo; o.al.push(r[4] < 0 ? -1 : Math.round(r[4] / 25)); o.gs.push(r[5]); o.tr.push(r[6]); o.ag.push(Math.max(0, Math.round((now - r[8]) / 1000))); }
  o.cs = cs.join(' '); return o;
}
export function unpack(o) {
  if (!o || o.v !== 2) return (o && o.ac) || []; const cs = o.n ? o.cs.split(' ') : [], out = new Array(o.n); let la = 0, lo = 0;
  for (let i = 0; i < o.n; i++) { la += o.la[i]; lo += o.lo[i]; out[i] = [o.hex.slice(i * 6, i * 6 + 6), cs[i], la / 1000, lo / 1000, o.al[i] < 0 ? -1 : o.al[i] * 25, o.gs[i], o.tr[i], o.types[o.ty[i]], o.now - (o.ag ? o.ag[i] * 1000 : 0)]; }
  return out;
}
// how long a flight nobody hears any more is still flown on, in ms: 14 minutes; one that was cruising, high, fast and level, twice as long,
// because it goes on in a straight line. (So the sky is full the moment somebody opens the map, also after a quiet quarter of an hour.)
export const lasts = (feet, knots, climb) => (feet >= 28000 && knots > 300 && Math.abs(climb || 0) < 700 ? 28 : 14) * 60000;
// where an aircraft is at another moment, flown on along its heading at its speed: [lat, lon]
export function ahead(r, ms) { const k = r[4] < 0 ? 0 : r[5] * (ms - r[8]) / 216e6, t = r[6] * Math.PI / 180, lo = r[3] + Math.sin(t) * k / Math.max(0.05, Math.cos(r[2] * Math.PI / 180)); return [Math.max(-89, Math.min(89, r[2] + Math.cos(t) * k)), lo > 180 ? lo - 360 : lo < -180 ? lo + 360 : lo]; }
// one that is in only one of two recordings goes, or comes, somewhere between them: when, from its address (always the same moment, and everybody's spread
// evenly, so that in between as many are up as were counted). [from, to] in ms, as long as it takes to fade
export function between(hex, tA, tB) { let h = 0x2F6E2B1; for (let i = 0; i < hex.length; i++) h = Math.imul(h ^ hex.charCodeAt(i), 0x9E3779B1); h = Math.imul(h ^ (h >>> 15), 0x85EBCA6B); const f = Math.min(120000, (tB - tA) / 4), a = tA + ((h ^ (h >>> 13)) >>> 0) / 4294967296 * (tB - tA - f); return [a, a + f]; }
