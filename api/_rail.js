// Where trains between towns are right now, from the railways that say so openly. Each source is read here into one kind of row:
//   [id, lat, lon, km/h (-1 unknown), heading (-1 unknown), age in s, name, source]
// A source that is slow or down is left out of that answer, and its last one is used for a few minutes.
const UA = 'grounded-viewer (non-commercial)', r5 = (v) => Math.round(v * 1e5) / 1e5, tidy = (s, n = 40) => String(s ?? '').replace(/<[^>]*>|&[#\w]+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n), age = (t, now) => { const v = typeof t === 'number' ? t : Date.parse(t); return Number.isFinite(v) ? Math.max(0, Math.round((now - v) / 1000)) : -1; };
const WIND = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
export const RAIL = [
  { id: 'fi', who: 'Fintraffic / digitraffic.fi, CC BY 4.0', url: 'https://www.digitraffic.fi/en/', every: 15e3, at: 'https://rata.digitraffic.fi/api/v1/train-locations/latest', o: { headers: { 'digitraffic-user': 'grounded-viewer' } },
    read: (j, now) => j.map((t) => [t.trainNumber, t.location.coordinates[1], t.location.coordinates[0], t.speed ?? -1, -1, age(t.timestamp, now), 'Train ' + t.trainNumber]) },
  { id: 'no', who: 'Data made available by Entur, NLOD', url: 'https://entur.org', every: 20e3, at: 'https://api.entur.io/realtime/v2/vehicles/graphql', o: { method: 'POST', headers: { 'content-type': 'application/json', 'et-client-name': 'grounded-viewer' }, body: JSON.stringify({ query: '{ vehicles(mode: RAIL) { vehicleId lastUpdated bearing location { latitude longitude } line { publicCode } destinationName } }' }) },
    read: (j, now) => j.data.vehicles.filter((t) => t.location).map((t) => [t.vehicleId, t.location.latitude, t.location.longitude, -1, t.bearing ?? -1, age(t.lastUpdated, now), tidy(`${(t.line && t.line.publicCode) || 'Train'}${t.destinationName ? ' to ' + t.destinationName : ''}`)]) },
  { id: 'es', who: 'Renfe, CC BY 4.0', url: 'https://data.renfe.com', every: 30e3, at: 'https://gtfsrt.renfe.com/vehicle_positions_LD.json', read: (j) => renfe(j, (v) => 'Renfe ' + (+v.vehicle.label || v.vehicle.label)) },
  { id: 'ec', who: 'Renfe, CC BY 4.0', url: 'https://data.renfe.com', every: 30e3, at: 'https://gtfsrt.renfe.com/vehicle_positions.json', read: (j) => renfe(j, (v) => 'Cercanías ' + String(v.vehicle.label).split('-')[0]) },
  { id: 'ie', who: 'Irish Rail', url: 'https://api.irishrail.ie/realtime/', every: 30e3, text: true, at: 'http://api.irishrail.ie/realtime/realtime.asmx/getCurrentTrainsXML',
    read: (x) => x.split('<objTrainPositions>').slice(1).map((b) => { const f = (n) => (new RegExp(`<${n}>([^<]*)`).exec(b) || [])[1] || ''; return f('TrainStatus') === 'R' ? [f('TrainCode').trim(), +f('TrainLatitude'), +f('TrainLongitude'), -1, -1, 0, tidy((f('PublicMessage').split('\\n')[1] || 'Train ' + f('TrainCode')).replace(/^.* - /, '').replace(/\(.*$/, ''))] : null; }).filter(Boolean) },
  { id: 'us', who: 'Amtrak, Brightline and VIA Rail through Amtraker', url: 'https://amtraker.com', every: 60e3, at: 'https://api-v3.amtraker.com/v3/trains',
    read: (j, now) => Object.values(j).flat().filter((t) => t && t.lat && t.trainState !== 'Predeparture' && t.trainState !== 'Completed').map((t) => [t.trainID, t.lat, t.lon, Math.round((t.velocity || 0) * 1.609), WIND[t.heading] ?? -1, age(t.lastValTS, now), tidy(`${t.routeName} ${t.trainNumRaw || t.trainNum}`)]) },
];
const renfe = (j, name) => j.entity.filter((e) => e.vehicle && e.vehicle.position && e.vehicle.position.latitude).map(({ id, vehicle: v }) => [id.replace(/^VP_/, ''), v.position.latitude, v.position.longitude, v.currentStatus === 'STOPPED_AT' ? 0 : -1, -1, 0, tidy(name(v))]);
const MEM = new Map();
async function one(s, now) {
  const c = MEM.get(s.id); if (c && now - c.t < s.every) return c.v;
  const make = async () => { const r = await fetch(s.at, { ...s.o, headers: { 'user-agent': UA, 'accept-encoding': 'gzip', ...((s.o && s.o.headers) || {}) }, signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error(`${r.status} from ${s.id}`); const v = s.read(s.text ? await r.text() : await r.json(), now); const L = v.filter((t) => Math.abs(t[1]) <= 85 && Math.abs(t[2]) <= 180 && (t[1] || t[2]) && t[5] < 1200); MEM.set(s.id, { t: now, v: L }); return L; };
  try { return await make(); } catch (e) { if (c && now - c.t < 300e3) return c.v; throw e; }
}
export async function trains(now = Date.now()) {
  const got = await Promise.allSettled(RAIL.map((s) => one(s, now))), v = [], src = [], n = {}; got.forEach((g, i) => { src.push([RAIL[i].who, RAIL[i].url]); if (g.status !== 'fulfilled') return; n[RAIL[i].id] = g.value.length; const seen = new Set(); for (const t of g.value) if (!seen.has(t[0]) && seen.add(t[0])) v.push([RAIL[i].id + t[0], r5(t[1]), r5(t[2]), Math.round(t[3]), Math.round(t[4]), t[5], t[6], i]); });
  if (!Object.keys(n).length) throw new Error('no railway answered'); return { t: Math.round(now / 1000), v, src, n };
}
export const _forget = () => MEM.clear();
