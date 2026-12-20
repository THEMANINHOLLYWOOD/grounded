// /api/live: one walk of the 26 circles, the row an aircraft becomes (with and without the newer columns), and that the history
// recorder still stores only its eight columns. No network: fetch serves circles shaped like adsb.fi's answer (flight-data.md, 2b).
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { store, call } from './mock.mjs';
const ok = (m) => console.log('ok  ' + m), t00 = Date.now();
const S = store(), port = await S.listen();
process.env.KV_REST_API_URL = `http://127.0.0.1:${port}`; process.env.KV_REST_API_TOKEN = 'test-token';

// the aircraft of the research sample (UA 1930 over Missouri), as adsb.fi sends it, owner and all
const FULL = { hex: 'a2bbc6', type: 'adsb_icao', flight: 'UAL1930 ', r: 'N27520', t: 'B39M', desc: 'BOEING 737 MAX 9', ownOp: 'WILMINGTON TRUST CO TRUSTEE', year: '2020', alt_baro: 32000, alt_geom: 32475, gs: 406.5, ias: 283, tas: 454, mach: 0.78,
  wd: 275, ws: 48, oat: -50, tat: -23, track: 265.06, baro_rate: 0, squawk: '6720', emergency: 'none', category: 'A3', nav_qnh: 1013.6, nav_altitude_mcp: 32000, nav_altitude_fms: 32000, lat: 36.386114, lon: -91.848216, seen_pos: 0.116, seen: 0.1, rssi: -15.4 };
const BARE = { hex: 'a00001', flight: 'SWA745', alt_baro: 11025, gs: 301.2, track: 91.4, lat: 33.5, lon: -112.1, seen_pos: 2 }; // nothing but the basics
const LEAVE_OUT = [{ hex: 'a41722', flight: 'UAL444  ', r: 'N36272', t: 'B738', alt_baro: 'ground', gs: 0, lat: 37.6189, lon: -122.3839, seen_pos: 1 }, // on the ground
  { hex: 'a00002', flight: 'N123AB', alt_baro: 5000, gs: 120, lat: 40, lon: -100, seen_pos: 1 }, // not an airline callsign
  { hex: 'a00003', flight: 'DAL5', alt_baro: 30000, gs: 450, lat: 40, lon: -100, seen_pos: 300 }, // a stale position
  { hex: 'a00004', flight: 'BAW1', alt_baro: 38000, gs: 480, lat: 52, lon: -20, seen_pos: 1 }]; // outside the US
const asked = []; let fail = () => false, now = 1797782702002;
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  u = String(u); if (u.includes('127.0.0.1')) return realFetch(u, o);
  const m = u.match(/^https:\/\/opendata\.adsb\.fi\/api\/v3\/lat\/(-?[\d.]+)\/lon\/(-?[\d.]+)\/dist\/250$/); if (!m) throw new Error('no network in tests: ' + u);
  asked.push(u); assert.ok(o.signal); const i = asked.length, how = fail(i);
  if (how === 'throw') throw new Error('down'); if (how) return new Response('{}', { status: how });
  return new Response(JSON.stringify({ now, total: 6, msg: 'No error', ac: i % 26 === 1 ? [FULL, BARE, ...LEAVE_OUT] : i % 26 === 2 ? [{ ...FULL, seen_pos: 9, lat: 36.3 }, { ...BARE, seen_pos: 0.5, lat: 33.6, baro_rate: -1216, squawk: '1234', r: 'N8501V', t: 'B38M', year: '', ws: 12.4, wd: 181.6, oat: -3.5, mach: 0.5124, nav_altitude_mcp: 4992 }] : [] }), { status: 200 });
};
const L = await import('../api/live.js'), H = await import('../api/_hist.js');
assert.deepEqual(L._tune(), { gap: 1200, backoff: 2500 }, 'the pace in production is untouched'); L._tune({ gap: 0, backoff: 0 });

let r = await call(L.default, { url: '/api/live' }), d = r.json;
assert.equal(r.status, 200); assert.equal(asked.length, 26); assert.equal(new Set(asked).size, 26, 'each circle once'); assert.equal(d.cells, 26); assert.equal(d.of, 26); assert.equal(d.source, 'adsb.fi'); assert.match(r.headers['cache-control'], /s-maxage=30/);
assert.deepEqual(d.ac.map((a) => a[1]).sort(), ['SWA745', 'UAL1930'], 'ground, private, stale and far-away aircraft are left out');
const ua = d.ac.find((a) => a[0] === 'a2bbc6'), sw = d.ac.find((a) => a[0] === 'a00001');
// [hex, callsign, lat, lon, alt, gs, track, type, t, registration, climb rate, squawk, year, wind speed, wind direction, outside temperature, mach, selected altitude]
assert.deepEqual(ua, ['a2bbc6', 'UAL1930', 36.3861, -91.8482, 32000, 407, 265, 'B39M', now - 116, 'N27520', 0, '6720', 2020, 48, 275, -50, 0.78, 32000]); assert.equal(ua.length, 18);
assert.deepEqual(sw, ['a00001', 'SWA745', 33.6, -112.1, 11025, 301, 91, 'B38M', now - 500, 'N8501V', -1216, '1234', null, 12, 182, -4, 0.512, 4992], 'the newer of two sightings wins; numbers are rounded; a blank year is null');
assert.ok(!r.text.includes('WILMINGTON') && !r.text.includes('ownOp'), 'never the owner'); ok('one walk: 26 circles, 18 columns a row, the new six filled');

// the same aircraft when the feed sends none of the newer fields
L._tune({ forget: true }); asked.length = 0;
const realFull = { ...FULL }; for (const k of ['year', 'ws', 'wd', 'oat', 'mach', 'nav_altitude_mcp', 'r', 't', 'squawk', 'baro_rate']) delete FULL[k];
d = (await call(L.default, { url: '/api/live' })).json; const bare = d.ac.find((a) => a[0] === 'a2bbc6');
assert.deepEqual(bare, ['a2bbc6', 'UAL1930', 36.3861, -91.8482, 32000, 407, 265, '', now - 116, '', null, '', null, null, null, null, null, null]); assert.equal(bare.length, 18); Object.assign(FULL, realFull); ok('without them: nulls, same length');

// snapshot(): the same walk, shared; nothing asked again while it is fresh
let n = asked.length; const snap = await L.snapshot(); assert.equal(asked.length, n); assert.deepEqual(snap, d); assert.equal(L.walking(), false);
L._tune({ forget: true }); const [a, b] = [L.snapshot(), L.snapshot()]; assert.equal(L.walking(), true); assert.equal(await a, await b); assert.equal(asked.length, n + 26, 'two callers, one walk'); ok('snapshot() hands out the cached walk');

// circles that fail: a 429 and a dead one are skipped, the rest still answer; nothing at all is a 503 that no cache keeps
L._tune({ forget: true }); asked.length = 0; fail = (i) => (i === 3 ? 429 : i === 4 ? 'throw' : i === 5 ? 500 : false);
r = await call(L.default, { url: '/api/live' }); assert.equal(r.status, 200); assert.equal(r.json.cells, 23); assert.equal(asked.length, 26);
L._tune({ forget: true }); fail = () => 'throw'; r = await call(L.default, { url: '/api/live' }); assert.equal(r.status, 503); assert.equal(r.headers['cache-control'], 'no-store'); assert.equal(r.json.cells, 0);
ok('failed circles are skipped');

// the history: still eight columns a row (hex, callsign, lat, lon, ft, kt, track, type), whatever the live row carries
const keys = [...S.m.keys()].filter((k) => k.startsWith('g:s:')); assert.equal(keys.length, 1, 'one snapshot recorded');
const rec = JSON.parse(zlib.gunzipSync(Buffer.from(S.m.get(keys[0]), 'base64')).toString()); assert.equal(rec.ac.length, 2); for (const row of rec.ac) assert.equal(row.length, 8);
assert.deepEqual(rec.ac.find((x) => x[0] === 'a2bbc6'), ['a2bbc6', 'UAL1930', 36.386, -91.848, 32000, 407, 265, 'B39M']); assert.equal(H.histOn(), true); ok('history rows unchanged: eight columns');
S.close(); assert.ok(Date.now() - t00 < 5000, 'fast'); console.log('live: all good');
