// The live sky of the whole world and its history: the 140 circles and the order they are asked in, the row an aircraft becomes, what one
// circle does to the sky, /api/live from the outside, two instances sharing one sky, the snapshots and /api/history. No network: fetch
// serves circles shaped like adsb.fi's answer. usage: node test/live.test.mjs
import assert from 'node:assert/strict';
import { store, call } from './mock.mjs';
import { pack, unpack, ahead, lasts, between } from '../packed.js'; import zlib from 'node:zlib';
import { CELLS, OLD, row, merge, urgent, share, km, america } from '../api/_sky.js';
const ok = (m) => console.log('ok  ' + m), t00 = Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const S = store(), port = await S.listen();
process.env.KV_REST_API_URL = `http://127.0.0.1:${port}`; process.env.KV_REST_API_TOKEN = 'test-token';

// ================= many aircraft in few bytes
{ const now = 1797782702000, R = [['a2bbc6', 'UAL1930', 36.386, -91.848, 32000, 407, 265, 'B39M', now - 4000], ['7c6b2d', 'QFA1', -33.95, 151.18, -1, 12, 340, '', now], ['c82f01', 'ANZ5', -17.2, 179.9, 38000, 480, 90, 'B789', now - 61000], ['4ca123', 'EIN105', 53.4, -6.3, 1225, 180, 100, 'A320', now - 1000]];
  const p = pack(R, now), U = unpack(JSON.parse(JSON.stringify(p))), by = (L) => [...L].sort((a, b) => (a[0] < b[0] ? -1 : 1)); assert.deepEqual(by(U), by(R)); assert.equal(p.n, 4); assert.deepEqual(unpack(pack([], now)), []); assert.deepEqual(unpack(null), []); assert.deepEqual(unpack({ ac: [1] }), [1], 'rows from an older page pass through');
  const [la, lo] = ahead(R[2], now + 3600e3); assert.ok(Math.abs(la + 17.2) < 1e-9 && lo > -172 && lo < -171, 'an hour east of 179.9 is on the other side: ' + lo); assert.deepEqual(ahead(R[1], now + 1e7), [-33.95, 151.18], 'one on the ground stays'); assert.ok(ahead(['', '', 88.9, 0, 30000, 500, 0, '', now], now + 9e6)[0] <= 89);
  ok('packed and unpacked: the same rows; flown on over the date line'); }

// ================= between two recordings: who is only in the first leaves, who is only in the second comes, each at a moment of its own
{ const tA = 1798069418000, hex = (i) => (0xa00000 + i * 7).toString(16), part = ([a, b], t) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  // 24 December's longest gap: 4,959 planes counted, then 4,758; 2,832 of them are in both
  const both = 2832, goes = 4959 - both, comes = 4758 - both;
  for (const min of [1, 5, 12, 30, 40]) { const tB = tA + min * 60000, G = Array.from({ length: goes }, (_, i) => between(hex(i), tA, tB)), C = Array.from({ length: comes }, (_, i) => between(hex(i + goes), tA, tB)), done = (L, t) => L.reduce((s, w) => s + part(w, t), 0);
    assert.ok([...G, ...C].every(([a, b]) => a >= tA && b <= tB && b > a), min + ' min: all of it between the two, nothing hops at either');
    let last = 0; for (let u = 0; u <= 1.0001; u += 0.05) { const t = tA + u * (tB - tA), up = both + goes - done(G, t) + done(C, t), share = done(G, t) / goes; assert.ok(up > 4758 * 0.98 && up < 4959 * 1.02, `${min} min: ${up.toFixed(0)} planes up after ${(u * 100).toFixed(0)}% of the time`); assert.ok(share - last < 0.1, `${min} min: ${((share - last) * 100).toFixed(0)}% of them go within a twentieth of the time`); last = share; } }
  for (const h of ['a2bbc6', '~2b1f04', '']) { assert.deepEqual(between(h, tA, tA + 3e5), between(h, tA, tA + 3e5)); assert.ok(between(h, tA, tA + 3e5).every(Number.isFinite), 'any address: ' + h); }
  ok('between two recordings the planes come and go one by one, as many at a time as were counted'); }

// ================= the circles
{ assert.equal(CELLS.length, 140); assert.equal(new Set(CELLS.map((c) => c[0] + ',' + c[1])).size, 140); const w = CELLS.reduce((s, c) => s + c[2], 0); assert.ok(w > 850 && w <= 1000, 'a share of a thousand: ' + w); assert.ok(CELLS.every(([a, b, c], i) => Math.abs(a) <= 70 && Math.abs(b) <= 180 && (!i || c <= CELLS[i - 1][2])));
  const seen = new Float64Array(140), order = urgent(seen, 1e12, 5); assert.deepEqual(order, [0, 1, 2, 3, 4], 'at first the busiest');
  // an hour of going around, one circle a second: everybody gets a turn, the busiest often
  let t = 1e12; seen.fill(t); const n = new Uint16Array(140), late = new Float64Array(140); for (let s = 0; s < 3600; s++) { t += 1100; const [i] = urgent(seen, t, 1); late[i] = Math.max(late[i], t - seen[i]); seen[i] = t; n[i]++; } assert.ok(late[0] < 75000, 'the busiest: every ' + late[0] / 1000 + ' s'); assert.ok(Math.max(...late) < 9.5 * 60000, 'the quietest: ' + Math.max(...late) / 60000 + ' min'); assert.ok(Math.min(...n) >= 6);
  assert.ok(share(seen, t, 7 * 60000) > 0.9); assert.equal(share(new Float64Array(140), t, 1000), 0); ok('140 circles: the busiest about once a minute, nobody left out'); }

// ================= one aircraft
const now = Date.now();
// the aircraft of the research sample (UA 1930 over Missouri), as adsb.fi sends it, owner and all
const FULL = { hex: 'a2bbc6', type: 'adsb_icao', flight: 'UAL1930 ', r: 'N27520', t: 'B39M', desc: 'BOEING 737 MAX 9', ownOp: 'WILMINGTON TRUST CO TRUSTEE', year: '2020', alt_baro: 32000, alt_geom: 32475, gs: 406.5, ias: 283, tas: 454, mach: 0.78,
  wd: 275, ws: 48, oat: -50, tat: -23, track: 265.06, baro_rate: 0, squawk: '6720', emergency: 'none', category: 'A3', nav_qnh: 1013.6, nav_altitude_mcp: 32000, nav_altitude_fms: 32000, lat: 36.386114, lon: -91.848216, seen_pos: 0.116, seen: 0.1, rssi: -15.4 };
const BARE = { hex: 'a00001', flight: 'SWA745', alt_baro: 11025, gs: 301.2, track: 91.4, lat: 33.5, lon: -112.1, seen_pos: 2 }; // nothing but the basics
const GROUND = { hex: 'a41722', flight: 'UAL444  ', r: 'N36272', t: 'B738', alt_baro: 'ground', gs: 0, true_heading: 28, lat: 37.6189, lon: -122.3839, seen_pos: 1 }, ABROAD = { hex: '400a11', flight: 'BAW1', alt_baro: 38000, gs: 480, track: 270, lat: 52, lon: -20, seen_pos: 1 };
{ const r = row(FULL, now); // [hex, callsign, lat, lon, alt, gs, track, type, t, registration, climb rate, squawk, year, wind speed, wind direction, outside temperature, mach, selected altitude]
  assert.deepEqual(r, ['a2bbc6', 'UAL1930', 36.3861, -91.8482, 32000, 407, 265, 'B39M', now - 116, 'N27520', 0, '6720', 2020, 48, 275, -50, 0.78, 32000]); assert.ok(!JSON.stringify(r).includes('WILMINGTON'), 'never the owner');
  assert.deepEqual(row(BARE, now), ['a00001', 'SWA745', 33.5, -112.1, 11025, 301, 91, '', now - 2000, '', null, '', null, null, null, null, null, null]); assert.ok(row(ABROAD, now), 'anywhere in the world'); assert.equal(row(GROUND, now), null); assert.deepEqual(row(GROUND, now, true).slice(0, 7), ['a41722', 'UAL444', 37.6189, -122.3839, -1, 0, 28]);
  for (const bad of [{ ...FULL, flight: 'N123AB' }, { ...FULL, flight: undefined }, { ...FULL, seen_pos: 300 }, { ...FULL, lat: null }, { ...FULL, hex: '~2bbc6a' }, { ...FULL, alt_baro: undefined }]) assert.equal(row(bad, now), null, 'private, stale and half-heard aircraft are left out'); ok('one aircraft: 18 columns, nulls where the feed is silent, never the owner'); }

// ================= one circle worked into the sky
{ const by = new Map(), C = [36, -91.8], at = (hex, lat, lon, t, o = {}) => by.set(hex, row({ ...BARE, hex, lat, lon, gs: 0, seen_pos: 0, ...o }, t)); merge(by, C, [FULL, BARE, GROUND], now); assert.equal(by.size, 2);
  merge(by, C, [{ ...FULL, seen_pos: 9, lat: 36.3 }], now); assert.equal(by.get('a2bbc6')[2], 36.3861, 'the newer sighting wins');
  at('b00001', 36.2, -91.5, now - 90000); at('b00002', 39.9, -91.8, now - 90000); at('b00003', 36.2, -91.5, now - 20000); at('b00004', 10, 10, now - 90000); at('b00005', 10, 10, now - OLD - 1); at('b00006', 36.1, -91.8, now - 5000); merge(by, C, [FULL, { ...GROUND, hex: 'b00006' }], now);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((i) => by.has('b0000' + i)), [false, true, true, true, false, false], 'gone from the middle: landed; at the rim, just heard, or elsewhere: kept; too old or on the ground: dropped'); assert.ok(Math.abs(km(51.47, -0.45, 40.64, -73.78) - 5540) < 15); ok('a circle worked in: newer wins, the landed go');
  const CR = { alt_baro: 37000, gs: 450, track: 90, baro_rate: 0 }; at('c00001', 10, 10, now - OLD - 60000, CR); at('c00002', 10, 10, now - 2 * OLD - 1, CR); at('c00003', 10, 10, now - OLD - 60000, { ...CR, baro_rate: -1800 }); at('c00004', 10, 10, now - OLD - 60000, { ...CR, alt_baro: 21000 }); merge(by, C, [FULL], now);
  assert.deepEqual([1, 2, 3, 4].map((i) => by.has('c0000' + i)), [true, false, false, false], 'high, fast and level: flown on twice as long'); assert.equal(lasts(37000, 450), 2 * OLD, 'also when nothing is known about its climb'); at('c00005', C[0], C[1] - 2.2, now - OLD - 60000, CR); merge(by, C, [FULL], now); assert.equal(by.has('c00005'), false, 'but not where a circle now looks and sees nothing'); ok('a cruising flight is kept while nobody looks'); }

// ================= /api/live
const asked = []; let fail = () => false, sky = () => [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  u = String(u); if (u.includes('127.0.0.1')) return realFetch(u, o); let m;
  if ((m = /^https:\/\/opendata\.adsb\.fi\/api\/v3\/lat\/(-?[\d.]+)\/lon\/(-?[\d.]+)\/dist\/250$/.exec(u))) { asked.push(m[1] + ',' + m[2]); assert.ok(o.signal); const how = fail(asked.length); if (how === 'throw') throw new Error('down'); if (how) return new Response('{}', { status: how }); return new Response(JSON.stringify({ now: Date.now(), ac: sky(+m[1], +m[2]) })); }
  if (/^https:\/\/api\.adsb\.lol\/v2\/lat\//.test(u)) { asked.push('lol'); return new Response(JSON.stringify({ now: Date.now(), ac: [{ ...FULL, hex: 'aaaaaa' }] })); }
  throw new Error('no network in tests: ' + u);
};
// two flights in every circle, near its middle
sky = (la, lo) => { const i = CELLS.findIndex((c) => c[0] === la && c[1] === lo), h = (k) => (0x100000 + i * 2 + k).toString(16); return i < 0 ? [FULL, GROUND] : [{ ...FULL, hex: h(0), lat: la, lon: lo }, { ...BARE, hex: h(1), lat: la + 0.5, lon: lo, seen_pos: 1 }]; };
const L = await import('../api/live.js'), H = await import('../api/_hist.js'), hist = (await import('../api/history.js')).default, get = (qs = '?w=1') => call(L.default, { url: '/api/live' + qs }), still = async () => { for (let i = 0; i < 400 && L.walking(); i++) await wait(5); assert.equal(L.walking(), false); };
assert.deepEqual(L._tune(), { gap: 1100, backoff: 2500, go: 36 }, 'the pace in production is untouched'); L._tune({ gap: 0, backoff: 0 });
{ let r = await get(); assert.equal(r.status, 200); assert.match(r.headers['cache-control'], /s-maxage=12/); assert.equal(r.json.of, 140); assert.equal(r.json.source, 'adsb.fi'); assert.ok(r.json.n > 0); await still();
  assert.equal(asked.length, 36); assert.equal(new Set(asked).size, 36, 'each circle once'); assert.deepEqual(asked.slice(0, 2), ['40,-78.2', '48,8.3']); r = await get(); assert.equal(asked.length, 36, 'nothing is asked again while it is fresh'); assert.equal(r.json.cells, 36); assert.equal(unpack(r.json).length, 72); assert.ok(!/WILMINGTON|N27520/.test(r.text), 'the world comes without details');
  ok('one go: the 36 busiest circles, answered at once, asked once'); }
// the next instance starts from what the first one knows, and goes on where it stopped
{ await wait(5); const M = await import('../api/live.js?two'); M._tune({ gap: 0, backoff: 0 }); const s = await M.snapshot(); assert.equal(asked.length, 36, 'read from the store'); assert.equal(s.ac.length, 72); assert.equal(s.cells, 36); assert.equal(s.ac[0].length, 18);
  assert.equal(await M.keepUp(), false, 'the clock leaves a fresh sky alone'); await wait(3); assert.equal(await M.keepUp(0, 50), true); assert.equal(asked.length, 86); assert.equal(new Set(asked).size, 86, 'the ones not yet looked at'); L._tune({ gap: 0 });
  const two = [L._tune({ forget: true }), await Promise.all([L.snapshot(), L.snapshot()])][1]; assert.equal(asked.length, 86); assert.equal(two[0].ac.length, 172); ok('two instances, one sky; the clock keeps it going when nobody watches'); }
// nobody watching: the clock strikes every three minutes, up to one late, and a look round the world takes about two. Whenever the first visitor comes, no flight
// on its way up or down may have been forgotten since the last look (those are kept the shortest; a position is up to a minute old when it is heard)
{ let worst = 0, soonest = 99; for (const j0 of [0, 0.5, 1]) for (const j of [0, 0.5, 1]) for (const w of [1.5, 1.8, 2.2]) { let at = 3; while (at + j < j0 + w || (at + j - j0 - w) * 60000 < L.QUIET) at += 3; worst = Math.max(worst, at + j - j0 + 1); soonest = Math.min(soonest, at + j - j0); }
  assert.ok(worst * 60000 <= lasts(9000, 250, 1800), `a position gets ${worst} minutes old between two looks`); assert.ok(soonest >= 10, `no more than six looks an hour, for the feed's sake: ${soonest}`); ok(`quiet times: the sky is looked at so often that nobody falls out of it (oldest position ${worst} min)`); }
// a quiet quarter of an hour: the map still has everyone who was cruising, the alerts and the older pages count only on what was heard
{ const R = (hex, min, ft, kt) => [hex, 'UAL' + parseInt(hex, 16) % 1000, 40, -100, ft, kt, 90, 'B738', Date.now() - min * 60000], now = Date.now(), b = zlib.gzipSync(JSON.stringify({ ...pack([R('d00001', 20, 37000, 460), R('d00002', 20, 9000, 250), R('d00003', 2, 9000, 250), R('d00004', 29, 37000, 460)], now), seen: CELLS.map(() => Math.round(now / 1000) - 1200) })).toString('base64');
  await realFetch(process.env.KV_REST_API_URL + '/pipeline', { method: 'POST', headers: { authorization: 'Bearer test-token' }, body: JSON.stringify([['SET', 'g:sky', b], ['SET', 'g:sky:t', String(now)]]) }); const Q = await import('../api/live.js?three'), n = asked.length, ask = (qs) => call(Q.default, { url: '/api/live' + qs }), ids = (l) => l.map((r) => r[0]).sort(); Q._tune({ gap: 0, backoff: 0 });
  assert.deepEqual(ids(unpack((await ask('?w=1')).json)), ['d00001', 'd00003']); assert.deepEqual(ids((await ask('')).json.ac), ['d00003']); assert.deepEqual(ids((await Q.snapshot()).ac), ['d00003']); assert.deepEqual([...(await Q.known()).values()].map((r) => r[0]), ['d00003']); assert.equal(asked.length, n, 'nobody was asked'); ok('a quiet quarter of an hour does not empty the sky'); }
// ... and only one walks at a time
{ L._tune({ forget: true }); S.m.delete('g:sky:t'); await realFetch(process.env.KV_REST_API_URL + '/pipeline', { method: 'POST', headers: { authorization: 'Bearer test-token' }, body: JSON.stringify([['SET', 'g:sky:lock', '1', 'NX', 'PX', '60000']]) }); const n = asked.length; L._tune({ go: 3 }); const r = await Promise.race([get(), wait(400).then(() => null)]); assert.equal(asked.length, n, 'somebody else is walking'); S.m.delete('g:sky:lock'); if (r) assert.equal(r.status, 503); L._tune({ go: 36 }); ok('one walker at a time'); }
// circles that fail: a 429 and a dead one are skipped, the rest still answer; nothing at all is a 503 that no cache keeps
{ await wait(20); for (const k of [...S.m.keys()]) S.m.delete(k); L._tune({ forget: true }); asked.length = 0; fail = (i) => (i === 3 ? 429 : i === 4 ? 'throw' : i === 5 ? 500 : false); let r = await get(); assert.equal(r.status, 200); await still(); r = await get(); assert.equal(r.json.cells, 33); assert.equal(asked.length, 36);
  for (const k of [...S.m.keys()]) S.m.delete(k); L._tune({ forget: true }); fail = () => 'throw'; r = await get(); assert.equal(r.status, 503); assert.equal(r.headers['cache-control'], 'no-store'); assert.equal(r.json.of, 140); fail = () => false; await still(); ok('failed circles are skipped; no sky at all is said and not kept'); }
// ================= one place, close up
{ asked.length = 0; let r = await get('?at=37.61,-122.38'); assert.equal(r.status, 200); assert.deepEqual(asked, ['38,-122']); assert.deepEqual(r.json.at, [38, -122]); assert.deepEqual(r.json.ac.map((a) => [a[1], a[4], a[9]]), [['UAL1930', 32000, 'N27520'], ['UAL444', -1, 'N36272']], 'with details, and the ones on the ground'); await get('?at=38.2,-121.9'); assert.equal(asked.length, 1, 'neighbours share one question');
  for (const bad of ['?at=', '?at=99,0', '?at=x,y', '?at=10', '?at=10,999']) { r = await get(bad); assert.equal(r.status, 400, bad); } fail = () => 429; r = await get('?at=10,10'); assert.equal(r.json.source, 'adsb.lol'); assert.equal(r.json.ac[0][0], 'aaaaaa');
  let n = asked.length; r = await get('?at=11,11'); assert.equal(asked.length, n + 1, 'the other feed is rationed'); assert.equal(r.status, 502, 'nothing known there'); await get(); await still(); fail = () => false; await wait(5); L._tune({ go: 36 }); for (let i = 0; i < 3; i++) { await wait(3100); await get(); await still(); if ((await get()).json.n > 30) break; } fail = () => 429; r = await get('?at=41,-78'); assert.equal(r.status, 200); assert.ok(r.json.ac.length >= 2 && r.json.ac.every((a) => a.length === 18), 'both are busy: what the sky holds there'); fail = () => false;
  // a crowd looking at many places does not make a queue that never ends
  L._tune({ gap: 1000 }); n = asked.length; const t0 = Date.now(), all = await Promise.all(Array.from({ length: 12 }, (_, i) => get(`?at=${30 + i},-90`))); assert.ok(Date.now() - t0 < 6500, 'nobody waits long'); assert.ok(asked.length - n <= 7); assert.ok(all.filter((x) => x.status === 200).length >= 8); L._tune({ gap: 0 }); ok('one place: details, aircraft on the ground, the other feed when the first is busy, the sky itself when both are'); }
// ================= the pages of the older map: America alone, in rows, as they have always had it
{ await wait(1100); const r = await get(''); assert.equal(r.status, 200); assert.ok(Array.isArray(r.json.ac) && r.json.ac.length > 20); for (const a of r.json.ac) { assert.equal(a.length, 18); assert.ok(america(a[2], a[3]) && /^[0-9a-f]{6}$/.test(a[0]) && typeof a[8] === 'number'); } assert.ok(r.json.of > 30 && r.json.of < 60 && r.json.cells > 5); assert.ok(r.json.now > Date.now() - 5000); assert.ok(america(40.6, -73.8) && america(61.2, -150) && america(21.3, -157.9) && !america(51.5, -0.1) && !america(19.4, -99.1)); await still(); ok('the older pages get America in rows'); }

// ================= the last day
{ for (const k of [...S.m.keys()]) S.m.delete(k); S.zs.clear(); H._forget(); L._tune({ forget: true, go: 80 }); asked.length = 0; const from = Date.now() / 1000; await get(); await still(); let r = await call(hist, { url: '/api/history?w=1' }); assert.equal(r.json.on, true); assert.equal(r.json.every, 300); assert.equal(r.json.idx.length, 1, 'one snapshot'); const [t, n] = r.json.idx[0]; assert.equal(n, 160); assert.ok(t >= from - 1 && t <= Date.now() / 1000 + 1, 'taken just now');
  r = await call(hist, { url: '/api/history?w=1&t=' + t }); assert.equal(r.status, 200); assert.match(r.headers['cache-control'], /immutable/); const U = unpack(r.json); assert.equal(U.length, 160); assert.ok(U.every((x) => x.length === 9 && x[8] === t * 1000), 'every flight at that moment'); assert.ok(!r.text.includes('N27520'));
  { const a = (await call(hist, { url: '/api/history' })).json.idx[0], b = (await call(hist, { url: '/api/history?t=' + t })).json; assert.equal(a[0], t); assert.ok(a[1] > 40 && a[1] < 100); assert.equal(b.t, t); assert.equal(b.ac.length, a[1], 'the older pages: America alone, in rows'); assert.ok(b.ac.every((x) => x.length === 8 && america(x[2], x[3]))); }
  H._forget(); assert.equal(await H.record(U, Date.now()), false, 'not twice in five minutes'); S.m.delete('g:lock'); H._forget(); assert.equal(await H.record([], Date.now()), false); assert.equal(await H.record(U, Date.now() + 300e3), true); assert.equal((await H.index()).length, 2); assert.equal((await H.snapshot(t)).ac.length, 160);
  for (const bad of ['1', 'x', '99999999999999', String(t + 1)]) { r = await call(hist, { url: '/api/history?w=1&t=' + bad }); assert.equal(r.status, 404, bad); assert.equal(r.headers['cache-control'], 'no-store'); }
  // a small part of the world is not the sky: no picture is taken of it
  for (const k of [...S.m.keys()]) S.m.delete(k); S.zs.clear(); H._forget(); L._tune({ forget: true, go: 5 }); await get(); await still(); assert.equal((await H.index()).length, 0); L._tune({ go: 36 }); ok('the last day: a snapshot every five minutes, whole or not at all'); }
S.close(); assert.ok(Date.now() - t00 < 20000, 'fast'); console.log('live: all good');
