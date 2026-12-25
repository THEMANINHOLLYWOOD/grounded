// /api/info: every lookup, with its upstreams failing in each way. No network: fetch is a stand-in that serves fixtures copied
// from the samples in research/flight-data.md (2b live aircraft, 2c adsbdb, 2d planespotters, 2e FAA and METAR, 2f trace) and notes
// every address asked and when.
import assert from 'node:assert/strict';
import { call } from './mock.mjs';
const ok = (m) => console.log('ok  ' + m), t00 = Date.now();
const J = (o, status = 200) => new Response(JSON.stringify(o), { status }), dead = () => { throw new Error('unreachable'); };

// ---- fixtures
const NOW = 1797782702002; // 2026-12-20 16:05:02 UTC, the clock in the research sample
const UA1930 = { hex: 'a2bbc6', type: 'adsb_icao', flight: 'UAL1930', r: 'N27520', t: 'B39M', desc: 'BOEING 737 MAX 9', ownOp: 'WILMINGTON TRUST CO TRUSTEE', year: '2020', alt_baro: 32000, alt_geom: 32475, gs: 406.5, ias: 283, tas: 454, mach: 0.780,
  wd: 275, ws: 48, oat: -50, tat: -23, track: 265.06, track_rate: 0.03, roll: 0.00, mag_heading: 266.84, true_heading: 266.06, baro_rate: 0, geom_rate: 0, squawk: '6720', emergency: 'none', category: 'A3', nav_qnh: 1013.6,
  nav_altitude_mcp: 32000, nav_altitude_fms: 32000, nav_heading: 269.30, lat: 36.386114, lon: -91.848216, nic: 8, rc: 186, seen_pos: 0.116, version: 2, nic_baro: 1, nac_p: 10, nac_v: 2, sil: 3, sil_type: 'perhour', gva: 2, sda: 2, alert: 0, spi: 0, mlat: [], tisb: [], messages: 128283, seen: 0.1, rssi: -15.4 };
const fiAns = (...ac) => ({ now: NOW, total: ac.length, msg: 'No error', ac });
const UA444 = { hex: 'a41722', type: 'adsb_icao', flight: 'UAL444', r: 'N36272', t: 'B738', desc: 'BOEING 737-800', ownOp: 'UNITED AIRLINES INC', year: '2001', alt_baro: 'ground', gs: 0, true_heading: 298.1, squawk: '2013', emergency: 'none', lat: 37.6189, lon: -122.3839, seen_pos: 4.2, seen: 0.3 };
const LOL1930 = { hex: 'a2bbc6', type: 'adsb_icao', flight: 'UAL1930 ', r: 'N27520', t: 'B39M', alt_baro: 32000, alt_geom: 32475, gs: 406.5, track: 265.06, baro_rate: 0, squawk: '6720', emergency: 'none', lat: 36.386114, lon: -91.848216, seen_pos: 1.5, seen: 0.2 }; // adsb.lol pads the callsign and has no desc/year on the live call
const PHOTO = { photos: [{ id: '1981115', thumbnail: { src: 'https://t.plnspttrs.net/02127/1981115_b091172010_t.jpg', size: { width: 200, height: 133 } }, thumbnail_large: { src: 'https://t.plnspttrs.net/02127/1981115_b091172010_280.jpg', size: { width: 420, height: 280 } },
  link: 'https://www.planespotters.net/photo/1981115/n27520-united-airlines-boeing-737-9-max?utm_source=api', photographer: 'A Photographer' }] };
const ADSBDB = { response: { aircraft: { type: '737MAX 9', icao_type: 'B39M', manufacturer: 'Boeing', mode_s: 'A2BBC6', registration: 'N27520', registered_owner_country_iso_name: 'US', registered_owner_country_name: 'United States', registered_owner_operator_flag_code: 'UAL', registered_owner: 'United Airlines',
  url_photo: 'https://image.airport-data.com/aircraft/001809271.jpg', url_photo_thumbnail: 'https://airport-data.com/images/aircraft/thumbnails/001/809/001809271.jpg' } } };
// the FAA's page as it stood at the research (a delay program at ASE, departure delays at FLL, PHL, TEB), plus a ground stop and a closure notice
const FAA = `<?xml version="1.0" encoding="UTF-8"?><AIRPORT_STATUS_INFORMATION><Update_Time>Sun Dec 20 16:05:50 2026 GMT</Update_Time><Dtd_File>http://www.fly.faa.gov/AirportStatus.dtd</Dtd_File>
<Delay_type><Name>Ground Delay Programs</Name><Ground_Delay_List><Ground_Delay><ARPT>ASE</ARPT><Reason>WX:Low Ceilings</Reason><Avg>33 minutes</Avg><Max>1 hour and 50 minutes</Max></Ground_Delay></Ground_Delay_List></Delay_type>
<Delay_type><Name>Ground Stop Programs</Name><Ground_Stop_List><Program><ARPT>ORD</ARPT><Reason>thunderstorms</Reason><End_Time>12:30 pm CST</End_Time></Program></Ground_Stop_List></Delay_type>
<Delay_type><Name>General Arrival/Departure Delay Info</Name><Arrival_Departure_Delay_List><Delay><ARPT>FLL</ARPT><Reason>VOL:Volume</Reason><Arrival_Departure Type="Departure"><Min>16 minutes</Min><Max>30 minutes</Max><Trend>Increasing</Trend></Arrival_Departure></Delay>
<Delay><ARPT>PHL</ARPT><Reason>VOL:Multi-taxi</Reason><Arrival_Departure Type="Departure"><Min>16 minutes</Min><Max>30 minutes</Max><Trend>Decreasing</Trend></Arrival_Departure><Arrival_Departure Type="Arrival"><Min>31 minutes</Min><Max>45 minutes</Max><Trend>Increasing</Trend></Arrival_Departure></Delay>
<Delay><ARPT>TEB</ARPT><Reason>weather &amp; <b>wind</b></Reason><Arrival_Departure Type="Departure"><Min>31 minutes</Min><Max>45 minutes</Max><Trend>Increasing</Trend></Arrival_Departure></Delay></Arrival_Departure_Delay_List></Delay_type>
<Delay_type><Name>Airspace Flow Programs</Name><Airspace_Flow_List><Airspace_Flow><CTL_Element>FCAJX7</CTL_Element><Reason>WX:Thunderstorms</Reason><AFP_StartTime>202612201500</AFP_StartTime><AFP_EndTime>202612210200</AFP_EndTime><Avg>12 minutes</Avg></Airspace_Flow></Airspace_Flow_List></Delay_type>
<Delay_type><Name>Airport Closures</Name><Airport_Closure_List><Airport><ARPT>LAS</ARPT><Reason>!LAS 12/024 LAS AD AP CLSD TO NON SKED TRANSIENT GA ACFT</Reason><Start>Dec 20 at 08:00 UTC.</Start><Reopen>Dec 21 at 02:00 UTC.</Reopen></Airport></Airport_Closure_List></Delay_type></AIRPORT_STATUS_INFORMATION>`;
// KIAD 15:52Z: 200 at 7 kt, 10 SM, BKN250, 2.8 C, VFR. KSAN 15:51Z: calm, 10 SM, FEW009, 12.2 C, VFR (the research's reading)
const METAR = [{ icaoId: 'KIAD', receiptTime: '2026-12-20 15:56:21', obsTime: 1797781920, reportTime: '2026-12-20 16:00:00', temp: 2.8, dewp: -6.1, wdir: 200, wspd: 7, wgst: null, visib: '10+', altim: 1021.3, wxString: null, rawOb: 'KIAD 201552Z 20007KT 10SM BKN250 03/M06 A3016 RMK AO2 SLP214 T00281061', clouds: [{ cover: 'BKN', base: 25000 }], fltCat: 'VFR', name: 'Washington/Dulles Intl, VA, US' },
  { icaoId: 'KSAN', obsTime: 1797781860, reportTime: '2026-12-20 16:00:00', temp: 12.2, dewp: 8.9, wdir: 0, wspd: 0, visib: '10+', rawOb: 'KSAN 201551Z 00000KT 10SM FEW009 12/09 A3009 RMK AO2 SLP189 T01220089', clouds: [{ cover: 'FEW', base: 900 }], fltCat: 'VFR', name: 'San Diego Intl, CA, US' },
  { icaoId: 'KASE', reportTime: '2026-12-20 15:53:00', temp: -3, wdir: 'VRB', wspd: 4, wgst: 18, visib: 0.75, wxString: '-SN BR', rawOb: 'KASE 201553Z VRB04G18KT 3/4SM -SN BR FEW004 OVC008 M03/M04 A3001', clouds: [{ cover: 'FEW', base: 400 }, { cover: 'OVC', base: 800 }] }]; // no category sent: worked out
// one aircraft's day, readsb trace format: three flights, the callsign changed at the gate, one stay on the ground reported as an
// altitude (not "ground"), one mid-air "ground" glitch, and a night of silence before the third
const T0 = 1797695330.906, P = (dt, lat, lon, alt, gs, flags = 0, flight = null) => [dt, lat, lon, alt, gs, 180.0, flags, null, flight ? { type: 'adsb_icao', flight, alt_geom: 100 } : null, 'adsb_icao', null, null, null, null];
const TRACE = { icao: 'a2bbc6', r: 'N27520', t: 'B39M', desc: 'BOEING 737 MAX 9', ownOp: 'WILMINGTON TRUST CO TRUSTEE', year: '2020', dbFlags: 0, timestamp: T0, version: 'readsb 3.16.15 05df27d', trace: [
  P(0.00, 28.424610, -81.318323, 'ground', 18.5, 1), P(3.4, 28.4247, -81.3183, 'ground', 18.0, 0, 'UAL486  '), P(300, 28.43, -81.31, 'ground', 140), P(330, 28.45, -81.31, 700, 165), P(900, 30.0, -81.4, 18000, 380), P(2400, 34.0, -81.6, 35000, 450),
  P(3000, 35.5, -81.65, 'ground', 452), P(6551.23, 39.074179, -81.919250, 32875, 393.8), P(7819, 41.12, -81.74, 9775, 290), P(8300, 41.38, -81.83, 1500, 140), P(8400, 41.41, -81.85, 'ground', 120), P(8460, 41.412, -81.852, 'ground', 30),
  P(12000, 41.412, -81.852, 'ground', 0, 0, 'UAL1211 '), P(13000, 41.412, -81.85, 800, 12), P(13060, 41.41, -81.84, 800, 150), P(13200, 41.2, -81.5, 5000, 250), P(14500, 40.0, -79.5, 24000, 420), P(15800, 39.0, -77.6, 1900, 150), P(16000, 38.95, -77.46, 325, 35), P(16100, 38.946, -77.452, 300, 5),
  P(60000, 38.946, -77.452, 'ground', 0, 2, 'UAL1930 '), P(61000, 38.95, -77.46, 'ground', 20), P(61100, 38.95, -77.5, 900, 170), P(62000, 38.7, -80.0, 20000, 400), P(66000, 36.386114, -91.848216, 32000, 406.5)] };
// another: first heard at cruise, lost for half an hour (a new leg by readsb's flag), down at SFO, a few seconds of nonsense, parked
const TRACE2 = { icao: 'a41722', r: 'N36272', t: 'B738', desc: 'BOEING 737-800', ownOp: 'UNITED AIRLINES INC', year: '2001', timestamp: T0, trace: [
  P(0, 35.5, -97.5, 36000, 440, 0, 'UAL217  '), P(3000, 36.0, -110.0, 36000, 445), P(5000, 37.2, -119.5, 20000, 380, 2), P(5600, 37.6189, -122.3839, 'ground', 100), P(5700, 37.619, -122.384, 'ground', 5), P(5710, 37.619, -122.385, 100, 55), P(5730, 37.619, -122.386, 'ground', 10),
  ['bad'], P(9000, 37.6189, -122.3839, 'ground', 0, 0, 'UAL444  ')] };

// ---- the stand-in network: one handler per upstream, swapped by the tests
const net = {}, asked = [], when = [];
const reset = () => Object.assign(net, { fiCs: (cs) => J(fiAns(...(cs === 'UAL1930' ? [UA1930] : cs === 'UAL444' ? [UA444] : []))), lolCs: (cs) => J({ ac: cs === 'UAL1930' ? [LOL1930] : [], msg: 'No error', now: NOW, total: cs === 'UAL1930' ? 1 : 0, ctime: NOW, ptime: 0 }),
  fiHex: (hex) => J(fiAns(...(hex === 'a2bbc6' ? [UA1930] : []))), db: (hex) => (hex === 'a2bbc6' ? J(ADSBDB) : J({ response: 'unknown aircraft' }, 404)), photo: (hex) => J(hex === 'a2bbc6' ? PHOTO : { photos: [] }),
  trace: (hex) => (hex === 'a2bbc6' ? J(TRACE) : hex === 'a41722' ? J(TRACE2) : new Response('Not Found', { status: 404 })), faa: () => new Response(FAA, { status: 200 }), metar: () => J(METAR), circle: () => J({ now: Date.now(), ac: [] }) });
reset();
globalThis.fetch = async (u, o) => {
  u = String(u); asked.push(u); when.push(Date.now()); assert.ok(o.signal, 'every request has a timeout');
  if (/^https:\/\/opendata\.adsb\.fi\/api\/v3\/lat\/[-\d.]+\/lon\/[-\d.]+\/dist\/250$/.test(u)) return net.circle(u); // the walk in live.js, which names itself its own way
  assert.equal(o.headers['user-agent'], 'grounded-viewer (non-commercial; +https://grounded.inchipala.com)', u);
  let m;
  if ((m = u.match(/^https:\/\/opendata\.adsb\.fi\/api\/v2\/callsign\/([A-Z0-9]+)$/))) return net.fiCs(m[1]);
  if ((m = u.match(/^https:\/\/api\.adsb\.lol\/v2\/callsign\/([A-Z0-9]+)$/))) return net.lolCs(m[1]);
  if ((m = u.match(/^https:\/\/opendata\.adsb\.fi\/api\/v2\/hex\/([0-9a-f]{6})$/))) return net.fiHex(m[1]);
  if ((m = u.match(/^https:\/\/api\.adsbdb\.com\/v0\/aircraft\/([0-9a-f]{6})$/))) return net.db(m[1]);
  if ((m = u.match(/^https:\/\/api\.planespotters\.net\/pub\/photos\/hex\/([0-9a-f]{6})$/))) return net.photo(m[1]);
  if ((m = u.match(/^https:\/\/api\.adsb\.lol\/1\/trace\/full\/([0-9a-f]{6})$/))) return net.trace(m[1]);
  if (u === 'https://nasstatus.faa.gov/api/airport-status-information') return net.faa();
  if ((m = u.match(/^https:\/\/aviationweather\.gov\/api\/data\/metar\?ids=([A-Z0-9,]+)&format=json$/))) return net.metar(m[1]);
  throw new Error('no network in tests: ' + u);
};
const S = await import('../api/_src.js'), L = await import('../api/live.js'), F = await import('../api/_flight.js'), info = (await import('../api/info.js')).default;
assert.deepEqual(S._tune(), { fiGap: 1100, fiLine: 5000 }, 'in production: 1.1 s between calls to adsb.fi'); assert.deepEqual(L._tune(), { gap: 1100, backoff: 2500, go: 36 });
S._tune({ fiGap: 120 }); L._tune({ gap: 0, backoff: 0 });
const get = (qs) => call(info, { url: '/api/info?' + qs }), since = (n) => asked.slice(n), fresh = () => { S._reset(); reset(); return asked.length; };
const noOwner = (r) => assert.ok(!/ownOp|WILMINGTON|registered_owner|United Airlines|UNITED AIRLINES INC/i.test(r.text), 'the registered owner is never passed on');

// ================= do=flight
let n = fresh(), r = await get('do=flight&cs=UAL1930'), j = r.json;
assert.equal(r.status, 200); assert.deepEqual(since(n), ['https://opendata.adsb.fi/api/v2/callsign/UAL1930']); assert.equal(r.headers['cache-control'], 'public, max-age=5, s-maxage=12, stale-while-revalidate=60');
assert.deepEqual(j, { cs: 'UAL1930', found: true, src: 'adsb.fi', ac: { hex: 'a2bbc6', r: 'N27520', t: 'B39M', desc: 'BOEING 737 MAX 9', year: 2020, lat: 36.386114, lon: -91.848216, alt: 32000, ground: false, gs: 406.5, trk: 265.06, br: 0, sq: '6720', emergency: 'none',
  ias: 283, tas: 454, mach: 0.78, ws: 48, wd: 275, oat: -50, navAlt: 32000, seen: 0.116, ts: NOW - 116 } }); noOwner(r);
n = asked.length; r = await get('do=flight&cs=ual1930'); assert.equal(r.json.found, true); assert.equal(since(n).length, 0, 'asked again within seconds: answered from memory');
r = await get('do=flight&cs=UA%201930'); assert.equal(r.json.cs, 'UAL1930', 'a ticket code is read as its callsign'); ok('flight: the research sample, field for field; owner left out');
// on the ground: altitude 0 with ground true, heading in place of track
n = fresh(); r = await get('do=flight&cs=UAL444'); j = r.json; assert.equal(j.found, true); assert.equal(j.ac.ground, true); assert.equal(j.ac.alt, 0); assert.equal(j.ac.gs, 0); assert.equal(j.ac.trk, 298.1); assert.equal(j.ac.br, null); assert.equal(j.ac.year, 2001); assert.equal(j.ac.seen, 4.2); assert.equal(j.ac.ts, NOW - 4200); assert.equal(j.ac.mach, null); noOwner(r);
ok('flight: "ground" becomes alt 0, ground true');
// adsb.fi has nothing: adsb.lol is asked, its padded callsign matched
n = fresh(); net.fiCs = () => J(fiAns()); r = await get('do=flight&cs=UAL1930'); j = r.json; assert.deepEqual(since(n), ['https://opendata.adsb.fi/api/v2/callsign/UAL1930', 'https://api.adsb.lol/v2/callsign/UAL1930']);
assert.equal(j.found, true); assert.equal(j.src, 'adsb.lol'); assert.equal(j.ac.r, 'N27520'); assert.equal(j.ac.desc, ''); assert.equal(j.ac.year, null); assert.equal(j.ac.ts, NOW - 1500);
// adsb.fi fails (an error, a 429, no answer, not JSON): the same
for (const how of [() => J({}, 500), () => J({}, 429), dead, () => new Response('<html>', { status: 200 })]) { fresh(); net.fiCs = how; r = await get('do=flight&cs=UAL1930'); assert.equal(r.json.src, 'adsb.lol'); assert.equal(r.json.found, true); }
// after a 429 adsb.fi is left alone for a while
fresh(); net.fiCs = () => J({}, 429); await get('do=flight&cs=UAL1930'); n = asked.length; r = await get('do=flight&cs=UAL444'); assert.equal(since(n).some((u) => u.includes('adsb.fi')), false, 'no call to adsb.fi right after it said 429'); assert.equal(r.json.found, false); assert.equal(r.json.src, 'adsb.lol');
ok('flight: adsb.lol stands in when adsb.fi has nothing or fails');
// nobody has it: found false, kept a little longer; adsb.lol's "no" is remembered so the fallback is not asked every time
n = fresh(); r = await get('do=flight&cs=DAL9999'); assert.equal(r.status, 200); assert.deepEqual(r.json, { cs: 'DAL9999', found: false, src: 'adsb.fi', ac: null }); assert.match(r.headers['cache-control'], /s-maxage=30/); assert.equal(since(n).length, 2);
// a wrong callsign in the answer is not ours
fresh(); net.fiCs = () => J(fiAns({ ...UA1930, flight: 'UAL19301' })); net.lolCs = () => J({ ac: [], now: NOW }); r = await get('do=flight&cs=UAL1930'); assert.equal(r.json.found, false);
// both down: an error, never cached
fresh(); net.fiCs = dead; net.lolCs = () => J({}, 503); r = await get('do=flight&cs=UAL1930'); assert.equal(r.status, 502); assert.ok(r.json.error); assert.equal(r.headers['cache-control'], 'no-store');
for (const bad of ['do=flight', 'do=flight&cs=', 'do=flight&cs=A', 'do=flight&cs=WAYTOOLONGCALLSIGN', 'do=flight&cs=%3Cscript%3E']) { r = await get(bad); assert.equal(r.status, 400, bad); assert.ok(r.json.error); assert.equal(r.headers['cache-control'], 'no-store'); }
ok('flight: not flying is an answer; both feeds down is a 502; nonsense is a 400');
// one request per second to adsb.fi: calls wait their turn (the gap is shortened here), they are not dropped
n = fresh(); const w0 = when.length; await Promise.all(['AAL1', 'AAL2', 'AAL3'].map((c) => get('do=flight&cs=' + c)));
const fiTimes = asked.map((u, i) => [u, when[i]]).slice(w0).filter(([u]) => u.includes('opendata.adsb.fi')).map(([, t]) => t); assert.equal(fiTimes.length, 3); assert.ok(fiTimes[1] - fiTimes[0] >= 85 && fiTimes[2] - fiTimes[0] >= 225, 'spaced: ' /* (a timer may fire a little late on a busy computer, which shortens the next wait) */ + fiTimes.map((t) => t - fiTimes[0]));
// when the line is already too long the call goes to adsb.lol instead of waiting for ever
fresh(); S._tune({ fiGap: 120, fiLine: 150 }); n = asked.length; await Promise.all(['AAL4', 'AAL5', 'AAL6'].map((c) => get('do=flight&cs=' + c))); assert.equal(since(n).filter((u) => u.includes('opendata.adsb.fi')).length, 2); assert.equal(since(n).filter((u) => u.includes('adsb.lol')).length, 3); S._tune({ fiGap: 0, fiLine: 5000 });
ok('flight: calls to adsb.fi are spaced, and a long line spills to adsb.lol');

// ================= do=plane
n = fresh(); r = await get('do=plane&hex=A2BBC6'); j = r.json; assert.equal(r.status, 200);
assert.deepEqual(since(n).sort(), ['https://api.planespotters.net/pub/photos/hex/a2bbc6', 'https://opendata.adsb.fi/api/v2/hex/a2bbc6']);
assert.deepEqual(j, { hex: 'a2bbc6', r: 'N27520', t: 'B39M', desc: 'BOEING 737 MAX 9', maker: 'Boeing', year: 2020, age: new Date().getUTCFullYear() - 2020, op: 'UAL',
  photo: { thumb: 'https://t.plnspttrs.net/02127/1981115_b091172010_280.jpg', w: 420, h: 280, link: 'https://www.planespotters.net/photo/1981115/n27520-united-airlines-boeing-737-9-max?utm_source=api', by: 'A Photographer' }, src: ['adsb.fi', 'planespotters.net'] });
assert.equal(r.headers['cache-control'], 'public, s-maxage=86400'); noOwner(r); ok('plane: transmitting, facts from adsb.fi, the photo passed through with its credit and link');
// an hour later the photo answer is an hour old: the CDN may keep this one 23 hours, so no copy outlives a day
const realNow = Date.now; Date.now = () => realNow() + 3600e3; n = asked.length; r = await get('do=plane&hex=a2bbc6'); Date.now = realNow;
assert.deepEqual(since(n), ['https://opendata.adsb.fi/api/v2/hex/a2bbc6'], 'the photo is not asked for again'); assert.match(r.headers['cache-control'], /^public, s-maxage=828\d\d$/); ok('plane: the photo answer is never kept past 24 hours');
// not transmitting: adsbdb, without the owner; no year there
n = fresh(); net.fiHex = () => J(fiAns()); r = await get('do=plane&hex=a2bbc6'); j = r.json; assert.ok(since(n).includes('https://api.adsbdb.com/v0/aircraft/a2bbc6'));
assert.deepEqual({ ...j, photo: null }, { hex: 'a2bbc6', r: 'N27520', t: 'B39M', desc: '737MAX 9', maker: 'Boeing', year: null, age: null, op: 'UAL', photo: null, src: ['adsbdb', 'planespotters.net'] }); assert.ok(j.photo); noOwner(r);
// no photo; the small thumbnail when there is no large one; a link that is not theirs is not passed on
fresh(); net.photo = () => J({ photos: [] }); r = await get('do=plane&hex=a2bbc6'); assert.equal(r.json.photo, null); assert.deepEqual(r.json.src, ['adsb.fi']); assert.equal(r.headers['cache-control'], 'public, s-maxage=86400');
fresh(); net.photo = () => J({ photos: [{ ...PHOTO.photos[0], thumbnail_large: undefined }] }); r = await get('do=plane&hex=a2bbc6'); assert.deepEqual([r.json.photo.thumb, r.json.photo.w, r.json.photo.h], ['https://t.plnspttrs.net/02127/1981115_b091172010_t.jpg', 200, 133]);
for (const link of ['javascript:alert(1)', 'http://www.planespotters.net/photo/1', 'https://planespotters.net.evil.example/photo/1']) { fresh(); net.photo = () => J({ photos: [{ ...PHOTO.photos[0], link }] }); r = await get('do=plane&hex=a2bbc6'); assert.equal(r.json.photo, null, link); }
// upstreams failing: what is known is still said, and the answer is kept only briefly
fresh(); net.photo = dead; r = await get('do=plane&hex=a2bbc6'); assert.equal(r.status, 200); assert.equal(r.json.r, 'N27520'); assert.equal(r.json.photo, null); assert.equal(r.headers['cache-control'], 'public, s-maxage=300');
fresh(); net.fiHex = dead; net.db = () => J({}, 500); r = await get('do=plane&hex=a2bbc6'); assert.equal(r.status, 200); assert.equal(r.json.r, ''); assert.ok(r.json.photo); assert.deepEqual(r.json.src, ['planespotters.net']); assert.equal(r.headers['cache-control'], 'public, s-maxage=300');
fresh(); r = await get('do=plane&hex=abcdef'); assert.deepEqual(r.json, { hex: 'abcdef', r: '', t: '', desc: '', maker: '', year: null, age: null, op: '', photo: null, src: [] }); assert.equal(r.headers['cache-control'], 'public, s-maxage=3600');
for (const bad of ['do=plane', 'do=plane&hex=xyz', 'do=plane&hex=a2bbc6ff', 'do=plane&hex=../etc']) { r = await get(bad); assert.equal(r.status, 400, bad); }
ok('plane: adsbdb when silent, no photo, a bad link, failing upstreams, unknown airframe, bad input');

// ================= do=trace
n = fresh(); r = await get('do=trace&hex=a2bbc6'); j = r.json; assert.equal(r.status, 200); assert.deepEqual(since(n), ['https://api.adsb.lol/1/trace/full/a2bbc6']); assert.equal(r.headers['cache-control'], 'public, s-maxage=300, stale-while-revalidate=3600');
assert.deepEqual([j.hex, j.r, j.t, j.desc, j.year, j.src, j.from], ['a2bbc6', 'N27520', 'B39M', 'BOEING 737 MAX 9', 2020, 'adsb.lol', Math.round(T0)]); noOwner(r);
const at = (s) => Math.round(T0 + s); assert.equal(j.legs.length, 3);
assert.deepEqual(j.legs.map((l) => [l.cs, l.from, l.to, l.t0, l.t1, l.maxAlt]), [['UAL486', 'MCO', 'CLE', at(330), at(8400), 35000], ['UAL1211', 'CLE', 'IAD', at(13060), at(16000), 24000], ['UAL1930', 'IAD', null, at(61100), null, 32000]]);
const gc = (a, b) => F.kmBetween([F.airport(a).lat, F.airport(a).lon], [F.airport(b).lat, F.airport(b).lon]);
assert.ok(j.legs[0].km >= gc('MCO', 'CLE') && j.legs[0].km < gc('MCO', 'CLE') * 1.05, 'km flown ' + j.legs[0].km); assert.ok(Math.abs(j.legs[1].km - gc('CLE', 'IAD')) < 40, 'km ' + j.legs[1].km); assert.ok(j.legs[2].km > 1200 && j.legs[2].km < 1400);
for (const l of j.legs) assert.deepEqual(Object.keys(l), ['cs', 'from', 'to', 't0', 't1', 'km', 'maxAlt']);
assert.deepEqual(j.now, { ground: false, lat: 36.3861, lon: -91.8482, alt: 32000, at: at(66000), ap: null }); ok('trace: three flights, the callsign changed at the gate, the last still flying');
r = await get('do=trace&hex=a41722'); j = r.json; assert.equal(j.legs.length, 2, 'a hop of a few seconds is not a flight');
assert.deepEqual(j.legs[0], { cs: 'UAL217', from: null, to: null, t0: at(0), t1: at(3000), km: j.legs[0].km, maxAlt: 36000, fromAt: [35.5, -97.5], toAt: [36, -110], lost: true }); assert.ok(j.legs[0].km > 1050 && j.legs[0].km < 1200);
assert.deepEqual(j.legs[1], { cs: 'UAL217', from: null, to: 'SFO', t0: at(5000), t1: at(5600), km: j.legs[1].km, maxAlt: 20000, fromAt: [37.2, -119.5] }); assert.deepEqual(j.now, { ground: true, lat: 37.6189, lon: -122.3839, alt: 0, at: at(9000), ap: 'SFO' }); noOwner(r);
ok('trace: first heard at cruise, lost and found again, parked at SFO');
n = asked.length; await get('do=trace&hex=a2bbc6'); assert.equal(since(n).length, 0, 'kept for a moment');
// nothing known; an empty trace; slow down; unreachable
r = await get('do=trace&hex=abcdef'); assert.equal(r.status, 404); assert.deepEqual(r.json, { hex: 'abcdef', legs: [], src: 'adsb.lol' });
fresh(); net.trace = () => J({ icao: 'a2bbc6', trace: [] }); r = await get('do=trace&hex=a2bbc6'); assert.equal(r.status, 404); assert.deepEqual(r.json.legs, []);
n = fresh(); net.trace = () => new Response('Too Many Requests', { status: 429, headers: { 'retry-after': '60' } }); r = await get('do=trace&hex=a2bbc6'); assert.equal(r.status, 503); assert.deepEqual(r.json, { error: 'busy' }); assert.equal(r.headers['cache-control'], 'no-store');
r = await get('do=trace&hex=a41722'); assert.equal(r.status, 503); assert.equal(since(n).length, 1, 'after a 429 adsb.lol is left alone for a while');
{ const real = Date.now; Date.now = () => real() + 58000; r = await get('do=trace&hex=a41723'); assert.equal(since(n).length, 1, 'not before it said'); Date.now = () => real() + 62000; r = await get('do=trace&hex=a41724'); assert.equal(since(n).length, 2, 'as long as it said, no longer'); Date.now = real; }
for (const how of [dead, () => J({}, 500), () => new Response('{"trace":', { status: 200 })]) { fresh(); net.trace = how; r = await get('do=trace&hex=a2bbc6'); assert.equal(r.status, 502); assert.ok(r.json.error); assert.equal(r.headers['cache-control'], 'no-store'); }
r = await get('do=trace&hex=zz'); assert.equal(r.status, 400); assert.deepEqual(S.traceLegs({}), { legs: [], now: null, from: null }); ok('trace: nothing known is a 404 with no legs, a 429 is "busy", anything else a 502');

// ================= do=airports
n = fresh(); r = await get('do=airports&ids=IAD,san,ASE,FLL,PHL,ORD,LAS'); j = r.json; assert.equal(r.status, 200); assert.equal(r.headers['cache-control'], 'public, s-maxage=120, stale-while-revalidate=600');
assert.deepEqual(since(n).sort(), ['https://aviationweather.gov/api/data/metar?ids=KASE,KFLL,KIAD,KLAS,KORD,KPHL,KSAN&format=json', 'https://nasstatus.faa.gov/api/airport-status-information']);
assert.deepEqual(j.src, ['FAA NAS Status', 'aviationweather.gov']); assert.deepEqual(Object.keys(j.ap), ['ASE', 'FLL', 'IAD', 'LAS', 'ORD', 'PHL', 'SAN']); assert.ok(Math.abs(j.t - Date.now()) < 5000);
assert.deepEqual(j.ap.IAD, { faa: [], wx: { temp_c: 2.8, wind_kt: 7, wind_dir: 200, gust_kt: null, vis_sm: 10, sky: 'broken clouds at 25,000 ft', wx: '', cat: 'VFR', raw: 'KIAD 201552Z 20007KT 10SM BKN250 03/M06 A3016 RMK AO2 SLP214 T00281061', at: 1797781920 } });
assert.deepEqual(j.ap.SAN.faa, []); assert.deepEqual([j.ap.SAN.wx.temp_c, j.ap.SAN.wx.wind_kt, j.ap.SAN.wx.sky, j.ap.SAN.wx.cat, j.ap.SAN.wx.at], [12.2, 0, 'few clouds at 900 ft', 'VFR', 1797781860]);
assert.deepEqual(j.ap.ASE.faa, [{ k: 'gdp', text: 'Flights to ASE are being held on the ground, 33 minutes on average: weather, low ceilings.', reason: 'weather, low ceilings', min: '', max: '1 hour and 50 minutes', avg: '33 minutes', until: '', trend: '' }]);
assert.deepEqual(j.ap.ASE.wx, { temp_c: -3, wind_kt: 4, wind_dir: null, gust_kt: 18, vis_sm: 0.75, sky: 'overcast at 800 ft', wx: 'light snow, mist', cat: 'LIFR', raw: METAR[2].rawOb, at: Date.parse('2026-12-20T15:53:00Z') / 1000 });
assert.deepEqual(j.ap.FLL.faa, [{ k: 'dep', text: 'Departures from FLL are running 16 minutes to 30 minutes late: volume, volume.', reason: 'volume, volume', min: '16 minutes', max: '30 minutes', avg: '', until: '', trend: 'increasing' }]); assert.equal(j.ap.FLL.wx, null, 'no report for that airport');
assert.deepEqual(j.ap.PHL.faa.map((x) => [x.k, x.min, x.max, x.trend]), [['dep', '16 minutes', '30 minutes', 'decreasing'], ['arr', '31 minutes', '45 minutes', 'increasing']]); assert.equal(j.ap.PHL.faa[1].text, 'Arrivals into PHL are running 31 minutes to 45 minutes late: volume, multi-taxi.');
assert.deepEqual(j.ap.ORD.faa, [{ k: 'stop', text: 'Flights to ORD are being held at their gates until 12:30 pm CST: thunderstorms.', reason: 'thunderstorms', min: '', max: '', avg: '', until: '12:30 pm CST', trend: '' }]);
assert.deepEqual(j.ap.LAS.faa, [{ k: 'closed', text: 'The FAA lists a closure notice for LAS, until Dec 21 at 02:00 UTC.: !LAS 12/024 LAS AD AP CLSD TO NON SKED TRANSIENT GA ACFT.', reason: '!LAS 12/024 LAS AD AP CLSD TO NON SKED TRANSIENT GA ACFT', min: '', max: '', avg: '', until: 'Dec 21 at 02:00 UTC.', trend: '' }]);
// the same sentences the alerts send (api/_watch.js), so the two never disagree
const W = await import('../api/_watch.js'), mine = S.parseFaaFull(FAA), theirs = W.parseFaa(FAA); for (const ap of Object.keys(theirs)) assert.deepEqual(mine[ap].filter((x) => x.k !== 'closed').map((x) => [x.k, x.text]), theirs[ap].map((x) => [x.k, x.text]), ap);
assert.deepEqual(Object.keys(mine).sort(), ['ASE', 'FLL', 'LAS', 'ORD', 'PHL', 'TEB']); assert.ok(!/[<>&]/.test(mine.TEB[0].text)); assert.deepEqual(S.parseFaaFull('<html>oops</html>'), {});
n = asked.length; await get('do=airports&ids=SAN,IAD,ASE,FLL,PHL,ORD,LAS'); assert.equal(since(n).length, 0, 'kept for a moment, whatever the order asked'); ok('airports: the FAA page and the METARs of the research, in plain words');
// METAR words
assert.equal(S.wxWords('+TSRA'), 'heavy thunderstorm with rain'); assert.equal(S.wxWords('-RA BR'), 'light rain, mist'); assert.equal(S.wxWords('FZFG'), 'freezing fog'); assert.equal(S.wxWords('VCSH'), 'showers nearby'); assert.equal(S.wxWords('SHSN BLSN'), 'snow showers, blowing snow'); assert.equal(S.wxWords('-FZRASN HZ'), 'light freezing rain and snow, haze'); assert.equal(S.wxWords('??'), ''); assert.equal(S.wxWords(null), '');
assert.equal(S.skyWords([{ cover: 'CLR' }]), 'clear'); assert.equal(S.skyWords([{ cover: 'SCT', base: 4000 }, { cover: 'BKN', base: 12000 }]), 'broken clouds at 12,000 ft'); assert.equal(S.skyWords([{ cover: 'OVC', base: 1200 }]), 'overcast at 1,200 ft'); assert.equal(S.skyWords([{ cover: 'VV', base: 200 }]), 'sky obscured, 200 ft up'); assert.equal(S.skyWords(undefined), '');
assert.equal(S.metarOut({ icaoId: 'KXXX', visib: 2, clouds: [{ cover: 'BKN', base: 2500 }] }).cat, 'IFR'); assert.equal(S.metarOut({ visib: '6+', clouds: [{ cover: 'SCT', base: 2500 }], cover: 'SCT' }).cat, 'VFR'); assert.equal(S.metarOut({ visib: 4, clouds: [] }).cat, 'MVFR'); assert.equal(S.metarOut({}).cat, ''); assert.equal(S.metarOut({ clouds: [], cover: 'CLR' }).sky, 'clear'); assert.equal(S.metarOut({ flightCategory: 'ifr', wdir: '270', obsTime: 1797781920000 }).cat, 'IFR');
assert.deepEqual([S.metarOut({ wdir: '270' }).wind_dir, S.metarOut({ obsTime: 1797781920000 }).at], [270, 1797781920]); ok('METAR codes read loosely, said plainly');
// either source down: the other still answers, the missing one is not named, and the answer is kept only briefly
fresh(); net.faa = dead; r = await get('do=airports&ids=IAD,ASE'); assert.equal(r.status, 200); assert.deepEqual(r.json.src, ['aviationweather.gov']); assert.deepEqual(r.json.ap.ASE.faa, []); assert.equal(r.json.ap.IAD.wx.temp_c, 2.8); assert.equal(r.headers['cache-control'], 'public, s-maxage=20');
fresh(); net.faa = () => new Response('<html>maintenance</html>', { status: 200 }); r = await get('do=airports&ids=ASE'); assert.deepEqual(r.json.src, ['aviationweather.gov']);
fresh(); net.metar = () => J({}, 500); r = await get('do=airports&ids=IAD,ASE'); assert.deepEqual(r.json.src, ['FAA NAS Status']); assert.equal(r.json.ap.IAD.wx, null); assert.equal(r.json.ap.ASE.faa[0].k, 'gdp'); assert.equal(r.headers['cache-control'], 'public, s-maxage=20');
fresh(); net.metar = () => new Response(null, { status: 204 }); r = await get('do=airports&ids=IAD'); assert.deepEqual(r.json.src, ['FAA NAS Status', 'aviationweather.gov']); assert.equal(r.json.ap.IAD.wx, null);
fresh(); net.faa = dead; net.metar = dead; r = await get('do=airports&ids=IAD'); assert.equal(r.status, 200); assert.deepEqual(r.json.ap, { IAD: { faa: [], wx: null } }); assert.deepEqual(r.json.src, []);
for (const bad of ['do=airports', 'do=airports&ids=', 'do=airports&ids=QQQ', 'do=airports&ids=A,B', 'do=airports&ids=IAD,SAN,JFK,LAX,ORD,DFW,DEN,SFO,SEA']) { r = await get(bad); assert.equal(r.status, 400, bad); assert.ok(r.json.error); }
ok('airports: one source down leaves the other standing; bad input refused');

// ================= do=longest
const row = (hex, flight, lat, lon, alt) => ({ hex, flight, lat, lon, alt_baro: alt, gs: 440, track: 270, seen_pos: 1, t: 'B738' });
const SKY = [row('a2bbc6', 'UAL1930', 36.386114, -91.848216, 32000), // IAD-SAN, 1,270 km out
  row('aaaaa1', 'AAL1', 35.2, -111.0, 36000), // JFK-LAX, over Arizona: the longest
  row('aaaaa2', 'AAL1', 40.7, -74.5, 9000), // the same number, still climbing out: below 10,000 ft
  row('aaaaa3', 'UAL444', 39.0, -95.0, 35000), // recorded as SFO-SAN, but this one is over Kansas: another leg of the number
  row('aaaaa4', 'UAL2163', 45.0, -93.0, 34000), // recorded as IAD-LAX, far north of that line
  row('aaaaa5', 'DAL99999', 35.0, -100.0, 35000), row('aaaaa6', 'ZZZ1', 35.0, -100.0, 35000), // numbers the recordings never saw
  row('aaaaa7', 'UAL2054', 33.0, -79.9, 31000)]; // RSW-IAD, half way
n = fresh(); L._tune({ forget: true }); let circles = 0; net.circle = () => J({ now: Date.now(), ac: circles++ ? [] : SKY });
r = await get('do=longest'); j = r.json; assert.equal(r.status, 200); assert.equal(since(n).length, 20, 'with no sky yet: the twenty busiest circles'); assert.equal(r.headers['cache-control'], 'public, s-maxage=60, stale-while-revalidate=300');
assert.equal(j.est, true); assert.equal(j.how, 'distance flown from the origin recorded for this flight number in Nov 2026, at typical speed'); assert.ok(Math.abs(j.t - Date.now()) < 5000);
assert.deepEqual(j.list.map((x) => x.cs), ['AAL1', 'UAL1930', 'UAL2054']); assert.deepEqual(j.list[0], { hex: 'aaaaa1', cs: 'AAL1', hours: j.list[0].hours, from: 'JFK', to: 'LAX', city: 'New York' });
const hrs = (a, lat, lon) => +(F.kmBetween([F.airport(a).lat, F.airport(a).lon], [lat, lon]) / 13.2 / 60).toFixed(1); assert.equal(j.list[0].hours, hrs('JFK', 35.2, -111.0)); assert.equal(j.list[1].hours, hrs('IAD', 36.386114, -91.848216)); assert.ok(j.list[0].hours > 4 && j.list[0].hours < 4.6); assert.equal(j.list[1].hours, 1.6);
n = asked.length; await get('do=longest'); assert.equal(since(n).length, 0, 'the walk is shared with /api/live while fresh');
// more than eight: the top eight
L._tune({ forget: true }); circles = 0; net.circle = () => J({ now: Date.now(), ac: circles++ ? [] : Array.from({ length: 12 }, (_, i) => row('bbbb' + String(i).padStart(2, '0'), 'AAL1', 40.0 - i * 0.4, -80 - i * 2.5, 36000)) }); r = await get('do=longest'); assert.equal(r.json.list.length, 8); assert.ok(r.json.list.every((x, i, a) => !i || a[i - 1].hours >= x.hours));
// the live feed down: 503, not kept
L._tune({ forget: true }); net.circle = dead; r = await get('do=longest'); assert.equal(r.status, 503); assert.ok(r.json.error); assert.equal(r.headers['cache-control'], 'no-store');
ok('longest: by distance from the recorded origin, only on that route\'s line and above 10,000 ft');
// while this instance walks the sky, lookups leave adsb.fi alone
L._tune({ forget: true, gap: 15 }); fresh(); circles = 0; net.circle = () => J({ now: Date.now(), ac: [] }); n = asked.length; const walk = get('do=longest'); await new Promise((res) => setTimeout(res, 30)); assert.equal(L.walking(), true);
r = await get('do=flight&cs=UAL1930'); assert.equal(r.json.src, 'adsb.lol'); assert.equal(since(n).some((u) => u.includes('/v2/callsign/') && u.includes('adsb.fi')), false); await walk; L._tune({ gap: 0 });
ok('the walk and the lookups never ask adsb.fi at once');

// ================= anything else
for (const bad of ['', 'do=', 'do=owner', 'do=FLIGHT']) { r = await get(bad); assert.equal(r.status, 400, bad); assert.ok(r.json.error); assert.equal(r.headers['content-type'], 'application/json'); }
assert.ok(Date.now() - t00 < 5000, 'fast: ' + (Date.now() - t00)); console.log('info: all good');
