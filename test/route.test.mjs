// /api/route: the recorded legs of a flight number merged with what the VRS standing data says it flies now, and the search by
// airport pair. No network: fetch is a stand-in that serves fixtures shaped like the real answers (see research/flight-data.md, 2a)
// and notes every address asked.
import assert from 'node:assert/strict';
import { call } from './mock.mjs';
const ok = (m) => console.log('ok  ' + m);

// ---- the stand-in network
const AP = { KSFO: ['SFO', 'San Francisco International Airport', 37.619, -122.375, 'San Francisco'], KSAN: ['SAN', 'San Diego International Airport', 32.7336, -117.19, 'San Diego'], KIAD: ['IAD', 'Washington Dulles International Airport', 38.9445, -77.4558, 'Washington'],
  KBDL: ['BDL', 'Bradley International Airport', 41.9389, -72.6832, 'Hartford'], KRSW: ['RSW', 'Southwest Florida International Airport', 26.5362, -81.7552, 'Fort Myers'], KJFK: ['JFK', 'John F Kennedy International Airport', 40.6398, -73.7789, 'New York'], EGLL: ['LHR', 'London Heathrow Airport', 51.4706, -0.4619, 'London'],
  ZZQQ: ['', 'A strip the site has never heard of', 10.5, 20.5, 'Nowhere'] };
// one callsign as adsb.lol's mirror of the VRS data gives it
const vrs = (cs, codes) => ({ callsign: cs, number: cs.slice(3), airline_code: cs.slice(0, 3), airport_codes: codes, _airport_codes_iata: codes.split('-').map((c) => AP[c][0] || c).join('-'),
  _airports: codes.split('-').map((c) => ({ icao: c, iata: AP[c][0], name: AP[c][1], lat: AP[c][2], lon: AP[c][3], alt_feet: 13, alt_meters: 4, location: AP[c][4], countryiso2: 'US' })) });
const VRS = { UAL444: vrs('UAL444', 'KSFO-KSAN-KIAD-KBDL'), UAL1930: vrs('UAL1930', 'KIAD-KSAN'), UAL2163: vrs('UAL2163', 'KIAD-KSAN'), UAL2054: vrs('UAL2054', 'KRSW-KIAD-KSAN'), DAL1: vrs('DAL1', 'KJFK-EGLL'), AAL77: vrs('AAL77', 'KJFK-ZZQQ') };
// one airline's table as the upstream repository has it (byte order mark, header, then rows copied from the real UAL and ASA files)
const CSV = { UAL: '\ufeffCallsign,Code,Number,AirlineCode,AirportCodes\nUAL1,UAL,1,UAL,KSFO-WSSS\nUAL10,UAL,10,UAL,KLAX-KIAD\nUAL1930,UAL,1930,UAL,KIAD-KSAN\nUAL1930T,UAL,1930T,UAL,KIAD-KSAN\nUAL2054,UAL,2054,UAL,KRSW-KIAD-KSAN\nUAL2163,UAL,2163,UAL,KIAD-KSAN\nUAL444,UAL,444,UAL,KSFO-KSAN-KIAD-KBDL\nUAL9001,UAL,9001,UAL,KTKI-KSAN\nnot,a,row\n\n',
  ASA: '\ufeffCallsign,Code,Number,AirlineCode,AirportCodes\r\nASA2,ASA,2,ASA,KSEA-KDCA\r\nASA506,ASA,506,ASA,KSAN-KIAD-KSAN\r\nASA77,ASA,77,ASA,KDCA-KSAN\r\n' };
const asked = []; let down = false;
globalThis.fetch = async (u, o) => {
  u = String(u); asked.push(u); assert.match(o.headers['user-agent'], /^grounded-viewer \(non-commercial; \+https:\/\/grounded\.inchipala\.com\)$/); assert.ok(o.signal, 'every request has a timeout');
  if (down) throw new Error('unreachable');
  let m = u.match(/^https:\/\/vrs-standing-data\.adsb\.lol\/routes\/([A-Z0-9]{2})\/([A-Z0-9]+)\.json$/);
  if (m) { assert.equal(m[1], m[2].slice(0, 2), 'the folder is the first two letters of the callsign'); return VRS[m[2]] ? new Response(JSON.stringify(VRS[m[2]]), { status: 200 }) : new Response('Not Found', { status: 404 }); }
  m = u.match(/^https:\/\/raw\.githubusercontent\.com\/vradarserver\/standing-data\/main\/routes\/schema-01\/([A-Z])\/([A-Z]{3})-all\.csv$/);
  if (m) { assert.equal(m[1], m[2][0]); return CSV[m[2]] ? new Response(CSV[m[2]], { status: 200 }) : new Response('404: Not Found', { status: 404 }); }
  throw new Error('no network in tests: ' + u);
};
const F = await import('../api/_flight.js'), S = await import('../api/_src.js'), route = (await import('../api/route.js')).default;
const get = (qs) => call(route, { url: '/api/route?' + qs }), pair = (l) => (l.o ? l.o.code : '?') + '-' + (l.d ? l.d.code : '?'), since = (n) => asked.slice(n);

// ---- Avelo flies as VXP; airports by ICAO ident
assert.equal(F.parseCode('XP 101').cs, 'VXP101'); assert.equal(F.parseCode('Avelo 101').cs, 'VXP101'); assert.equal(F.parseCode('VXP101').code, 'XP101'); assert.equal(F.IATA_ICAO.UA, 'UAL');
assert.equal(F.iataOf('KIAD'), 'IAD'); assert.equal(F.iataOf('egll'), 'LHR'); assert.equal(F.iataOf('ZZQQ'), ''); assert.equal(F.icaoOf('SAN'), 'KSAN');
assert.deepEqual(F.airportOut('IAD'), { code: 'IAD', name: 'Washington Dulles International Airport', city: 'Dulles', region: 'VA', lat: 38.9445, lon: -77.4558, country: 'US' }); assert.equal(F.airportOut('LHR').country, 'GB'); assert.equal(F.airportOut('QQQ'), null);
ok('Avelo is VXP; ICAO idents map to the site\'s airports');

// ---- UA 444: three legs today; the two recorded days only know SFO-SAN
let r = await get('code=UA444'), j = r.json, old = F.lookup(F.parseCode('UA444'));
assert.equal(r.status, 200); assert.equal(j.vrs, true); assert.deepEqual(j.now.map(pair), ['SFO-SAN', 'SAN-IAD', 'IAD-BDL']);
assert.deepEqual([j.code, j.cs, j.iata, j.icao, j.num, j.known, j.as], ['UA444', 'UAL444', 'UA', 'UAL', '444', true, 'UAL444']); assert.deepEqual(j.partners, []);
assert.deepEqual(j.route, old.route, 'the recorded leg is still flown: route is as before'); assert.equal(j.route.src, 'schedule'); assert.equal(pair(j.route), 'SFO-SAN');
assert.equal(j.legs.length, 1); assert.equal(j.legs[0].cur, true); const { cur, ...was } = j.legs[0]; assert.deepEqual(was, old.legs[0], 'a recorded leg keeps every field it had');
assert.deepEqual(j.now[0], { o: old.legs[0].o, d: old.legs[0].d, dur: 66, tods: [1037, 1257], arrs: [1102, 1324], rec: true, n: 2 });
assert.deepEqual(j.now[1].o, F.airportOut('SAN')); assert.deepEqual(j.now[1].d, F.airportOut('IAD')); assert.deepEqual(Object.keys(j.now[1].o), ['code', 'name', 'city', 'region', 'lat', 'lon', 'country']);
assert.equal(j.now[1].rec, false); assert.equal(j.now[1].tods, null); assert.equal(j.now[1].arrs, null); assert.equal(j.now[1].n, 0);
assert.equal(j.now[1].dur, Math.round(F.kmBetween([32.7336, -117.1897], [38.9445, -77.4558]) / 13.2 + 22)); assert.ok(j.now[1].dur > 250 && j.now[1].dur < 320); assert.ok(j.now[2].dur > 60 && j.now[2].dur < 90);
assert.match(r.headers['cache-control'], /s-maxage=86400/); assert.deepEqual(since(0), ['https://vrs-standing-data.adsb.lol/routes/UA/UAL444.json']);
ok('UA 444: SFO-SAN, SAN-IAD, IAD-BDL in flying order; the recorded leg marked current');

// ---- UA 1930: both agree
r = await get('code=ua%201930'); j = r.json; assert.equal(j.vrs, true); assert.deepEqual(j.now.map(pair), ['IAD-SAN']); assert.deepEqual(j.now[0], { o: j.route.o, d: j.route.d, dur: 293, tods: [853], arrs: [1146], rec: true, n: 1 });
assert.deepEqual(j.route, F.lookup(F.parseCode('UA1930')).route); assert.equal(j.legs[0].cur, true); ok('UA 1930: IAD-SAN, recorded and current');

// ---- UA 2163 was IAD-LAX in November and is IAD-SAN now: route follows the current data, the old leg stays listed, not current
r = await get('code=UAL2163'); j = r.json; assert.deepEqual(j.legs.map(pair), ['IAD-LAX']); assert.equal(j.legs[0].cur, false);
assert.equal(pair(j.route), 'IAD-SAN'); assert.equal(j.route.src, 'vrs'); assert.equal(j.route.tods, null); assert.equal(j.route.dur, j.now[0].dur); assert.equal(j.now[0].rec, false); assert.equal(j.as, 'UAL2163');
ok('UA 2163: the number moved to another route; route is the current first leg, src vrs, minutes estimated');

// ---- UA 2054: RSW-IAD recorded whole, IAD onward only seen in part; both legs current
r = await get('code=UA2054'); j = r.json; assert.deepEqual(j.now.map(pair), ['RSW-IAD', 'IAD-SAN']); assert.deepEqual(j.now.map((l) => l.rec), [true, false]); assert.equal(j.now[0].dur, 147);
assert.deepEqual(j.legs.map((l) => l.cur), [true, false]); assert.equal(j.legs[1].d, null); assert.ok(j.legs[1].near.length, 'a leg seen in part is passed on as before'); assert.equal(pair(j.route), 'RSW-IAD'); assert.equal(j.route.src, 'schedule');
ok('UA 2054: two current legs, one of them recorded');

// ---- a callsign the current data does not know: exactly the old answer
let n = asked.length; r = await get('code=AA1'); j = r.json; old = F.lookup(F.parseCode('AA1'));
assert.equal(j.vrs, false); assert.deepEqual(j.now, []); assert.deepEqual(j.route, old.route); assert.equal(pair(j.route), 'JFK-LAX'); assert.deepEqual(j.legs, old.legs.map((l) => ({ ...l, cur: false }))); assert.equal(j.as, old.as); assert.deepEqual(j.partners, old.partners);
assert.deepEqual(since(n), ['https://vrs-standing-data.adsb.lol/routes/AA/AAL1.json']); assert.match(r.headers['cache-control'], /s-maxage=86400/);
// a mainline number only a regional partner flew: partners offered as before
r = await get('code=UA5432'); j = r.json; old = F.lookup(F.parseCode('UA5432')); assert.equal(j.vrs, false); assert.deepEqual(j.legs, []); assert.equal(j.route, null); assert.equal(j.as, ''); assert.deepEqual(j.partners, old.partners); assert.equal(j.partners[0].cs, 'SKW5432');
// an airline the site has no callsign for: nothing asked
n = asked.length; r = await get('code=ZZ123'); j = r.json; assert.equal(r.status, 200); assert.equal(j.known, false); assert.equal(j.vrs, false); assert.deepEqual(j.now, []); assert.equal(since(n).length, 0);
ok('unknown to the current data: the recordings answer alone, unchanged');

// ---- known only to the current data: legs filled from it
r = await get('code=DL1'); j = r.json; assert.equal(j.vrs, true); assert.equal(j.known, true); assert.equal(j.as, 'DAL1');
assert.deepEqual(j.legs, [{ o: F.airportOut('JFK'), d: F.airportOut('LHR'), dur: j.now[0].dur, tods: [], arrs: [], n: 0, src: 'vrs', cur: true }]); assert.equal(j.route.src, 'vrs'); assert.equal(pair(j.route), 'JFK-LHR'); assert.ok(j.route.dur > 400 && j.route.dur < 470);
// an airport the site does not have: taken as the data gives it
r = await get('code=AA77'); j = r.json; assert.deepEqual(j.now[0].d, { code: 'ZZQQ', name: 'A strip the site has never heard of', city: 'Nowhere', region: '', lat: 10.5, lon: 20.5, country: 'US' });
// letters after the number: asked as given, then without them
n = asked.length; r = await get('code=UAL1930A'); j = r.json; assert.equal(j.cs, 'UAL1930A'); assert.equal(j.vrs, true); assert.deepEqual(j.now.map(pair), ['IAD-SAN']); assert.equal(j.as, 'UAL1930'); assert.deepEqual(since(n), ['https://vrs-standing-data.adsb.lol/routes/UA/UAL1930A.json']);
ok('known only to the current data: its legs stand in (src vrs, n 0)');

// ---- kept in memory: six hours for an answer, an hour for "unknown"
n = asked.length; for (const c of ['UA444', 'UAL1930', 'AA1', 'DL1', 'UA2054']) await get('code=' + c); assert.equal(since(n).length, 0); ok('a second look asks nobody');

// ---- the mirror cannot be reached: the old answer, vrs null, and not kept long
S._reset(); down = true; r = await get('code=UA444'); j = r.json; old = F.lookup(F.parseCode('UA444'));
assert.equal(r.status, 200); assert.equal(j.vrs, null); assert.deepEqual(j.now, []); assert.deepEqual(j.route, old.route); assert.deepEqual(j.legs, old.legs.map((l) => ({ ...l, cur: false }))); assert.equal(j.as, 'UAL444'); assert.match(r.headers['cache-control'], /s-maxage=300/); assert.ok(!/86400/.test(r.headers['cache-control']));
r = await get('code=UA2163'); assert.equal(pair(r.json.route), 'IAD-LAX'); assert.equal(r.json.vrs, null);
down = false; const real = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).includes('UAL1071') ? (asked.push(String(u)), new Response('<html>busy</html>', { status: 200 })) : real(u, o));
r = await get('code=UA1071'); assert.equal(r.json.vrs, null, 'an answer that is not JSON counts as no answer'); assert.equal(pair(r.json.route), 'SAN-IAD'); globalThis.fetch = real;
ok('mirror down or talking nonsense: vrs null, everything else as before');
r = await get('code=hello'); assert.equal(r.status, 400); assert.ok(r.json.error); r = await get(''); assert.equal(r.status, 400); ok('not a flight code: 400');

// ---- find my flight by route
S._reset(); n = asked.length; r = await get('o=IAD&d=SAN&al=UA'); j = r.json; assert.equal(r.status, 200);
assert.deepEqual(since(n), ['https://raw.githubusercontent.com/vradarserver/standing-data/main/routes/schema-01/U/UAL-all.csv']);
assert.deepEqual(j.o, ['IAD']); assert.deepEqual(j.d, ['SAN']); assert.deepEqual(j.checked, ['UAL']); assert.deepEqual(j.missed, []);
assert.deepEqual(j.flights.map((f) => f.code), ['UA1930', 'UA2054', 'UA2163'], 'the one with a known time first, then by number; UAL1930T is a callsign variant, not a ticket number');
assert.deepEqual(j.flights[0], { code: 'UA1930', cs: 'UAL1930', airline: 'UA', name: 'United', o: 'IAD', d: 'SAN', dur: 293, tods: [853], arrs: [1146], src: 'both', chain: 'IAD-SAN' });
assert.deepEqual(j.flights[1], { code: 'UA2054', cs: 'UAL2054', airline: 'UA', name: 'United', o: 'IAD', d: 'SAN', dur: j.flights[2].dur, tods: null, arrs: null, src: 'vrs', chain: 'RSW-IAD-SAN' }); assert.equal(j.flights[2].chain, 'IAD-SAN'); assert.equal(j.flights[2].src, 'vrs');
assert.equal(r.headers['cache-control'], 'public, s-maxage=21600, stale-while-revalidate=604800');
n = asked.length; r = await get('o=iad&d=san&al=ual'); assert.deepEqual(r.json.flights.map((f) => f.code), ['UA1930', 'UA2054', 'UA2163']); assert.equal(since(n).length, 0); ok('IAD to SAN on United: UA 1930, UA 2054 (from Fort Myers), UA 2163; the table is read once');
// the other way, a leg in the middle of a chain, and a recorded flight the current table no longer has
r = await get('o=SAN&d=IAD&al=UA'); j = r.json; assert.deepEqual(j.flights.map((f) => [f.code, f.src, f.chain]), [['UA1071', 'rec', 'SAN-IAD'], ['UA444', 'vrs', 'SFO-SAN-IAD-BDL']]); assert.deepEqual(j.flights[0].tods, [974]);
// an airport the site does not know keeps its ICAO ident in the chain and makes no leg
assert.deepEqual(S.parseRoutes(CSV.UAL).pairs.get('IAD-SAN').map((x) => x[0]), ['UAL1930', 'UAL1930T', 'UAL2054', 'UAL2163']); assert.equal([...S.parseRoutes(CSV.UAL).pairs.values()].flat().find((x) => x[0] === 'UAL9001'), undefined); assert.equal(S.parseRoutes('').ok, false);
// no airline named: those recorded on the pair, then the large ones; at most ten files, all asked at once
S._reset(); n = asked.length; r = await get('o=IAD,DCA&d=SAN'); j = r.json; const files = since(n).map((u) => u.match(/([A-Z]{3})-all\.csv$/)[1]);
assert.deepEqual(files, ['ASA', 'UAL', 'AAL', 'DAL', 'SWA', 'JBU', 'FFT', 'AAY', 'SCX', 'MXY']); assert.deepEqual(j.checked, ['ASA', 'UAL']); assert.deepEqual(j.missed, ['AAL', 'DAL', 'SWA', 'JBU', 'FFT', 'AAY', 'SCX', 'MXY']);
assert.deepEqual(j.o, ['IAD', 'DCA']); assert.deepEqual(j.flights.map((f) => f.code + ' ' + f.o + ' ' + f.src), ['UA1930 IAD both', 'AS506 IAD both', 'AS77 DCA vrs', 'UA2054 IAD vrs', 'UA2163 IAD vrs']);
assert.deepEqual(j.flights[1], { code: 'AS506', cs: 'ASA506', airline: 'AS', name: 'Alaska', o: 'IAD', d: 'SAN', dur: 297, tods: [205], arrs: [502], src: 'both', chain: 'SAN-IAD-SAN' }, 'an evening departure sorts after a morning one, though its UTC minute is smaller');
assert.match(r.headers['cache-control'], /s-maxage=300/, 'an answer with tables missing is not kept for hours');
n = asked.length; r = await get('o=IAD&d=SAN&al=AS'); assert.deepEqual(r.json.flights.map((f) => f.code), ['AS506']); assert.equal(since(n).length, 0); ok('lists of airports, no airline named, the airline filter, tables that cannot be read');
// what cannot be answered
for (const bad of ['o=IAD', 'd=SAN', 'o=IAD&d=IAD', 'o=XX&d=SAN', 'o=IAD&d=QQQ', 'o=IAD&d=SAN&al=ZZ', 'o=IAD&d=SAN&al=QQQ', 'o=A,B,C,D,E,F,G&d=SAN', 'o=&d=', 'o=IAD;DROP&d=SAN']) { r = await get(bad); assert.equal(r.status, 400, bad); assert.ok(r.json.error, bad); }
down = true; S._reset(); r = await get('o=IAD&d=SAN&al=UA'); assert.equal(r.status, 200); assert.deepEqual(r.json.flights.map((f) => [f.code, f.src]), [['UA1930', 'rec']]); assert.deepEqual(r.json.missed, ['UAL']); down = false;
ok('bad input is refused; with GitHub down the recordings still answer');
console.log('route: all good');
