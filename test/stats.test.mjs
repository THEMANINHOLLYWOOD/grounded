// node test/stats.test.mjs
// Live statistics: a made-up sky of about sixty aircraft with known leaders, read with the real d/k1/cabins.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { liveStats } from '../stats.js';

const cab = JSON.parse(readFileSync(new URL('../d/k1/cabins.json', import.meta.url), 'utf8'));
const ok = (m) => console.log('ok  ' + m);
const NOW = Date.parse('2026-12-20T16:00:00Z');

// ---------------------------------------------------------------- the sky
let seq = 0;
const ac = (cs, type, o = {}) => ({ hex: 'a' + String(++seq).padStart(5, '0'), cs, type, alt: 35000, gs: 450, trk: 90, lat: 39, lon: -98, br: 0, sq: '1200', r: 'N' + (100 + seq) + 'GD', year: 2015, ws: 40, wd: 270, oat: -50, mach: 0.78, goneT: 0, ...o });
const sky = [
  ac('UAL857', 'B77W', { gs: 642, alt: 37000, lat: 39.5, lon: -117, year: 2017 }), // fastest; most people (350 seats x 82.2%)
  ac('GTI8032', 'B748', { gs: 480, year: 2012 }), // biggest by weight, a freighter
  ac('N650GD', 'GLF6', { alt: 47000, gs: 500, year: 2021 }), // highest
  ac('DAL30', 'A359', { oat: -71, ws: 163, wd: 265, alt: 41000, lat: 38.5, lon: -98.2 }), // coldest air, strongest wind (from the west)
  ac('AAL12', 'B738', { br: 6400, alt: 9000, gs: 290 }), // steepest climb
  ac('N172SP', 'C172', { br: -5200, alt: 4000, gs: 110, year: 1967, cs: 'N172SP' }), // steepest descent, oldest
  ac('SWA4', 'B38M', { year: 2026 }), // newest
  ac('FDX1400', 'MD11', { year: 1993 }), // cargo: crew only
  ac('UPS2710', 'B763', { year: 1998 }), // cargo airline on a type that also flies passengers
  ac('BAW287', 'A388', { gs: 520 }), // foreign airline, no layout on file: typical seats x the US average
  ac('SKW5432', 'E75L', {}), // regional: first layout on file (76 seats)
  ac('ASA12', 'B739', {}),
  ac('JBU1', 'A320', {}),
  ac('UAL1930', 'B39M', { lat: 38.9, lon: -77.4 }),
  ac('UAL5', 'B772', { gs: 900, alt: 3000 }), // fast but below 10,000 ft: not counted for speed
  ac('AAL100', 'B77W', { gs: 5000, alt: 38000 }), // a glitch of a speed: not counted
  ac('DAL5', 'B739', { goneT: 1700000000 }), // gone from the sky: not counted at all
  ac('', 'B738', { cs: '', r: 'N737XX' }), // no callsign: shown by its registration
  ac('XYZ99', '', {}), // unknown airline, no type
  ac('SWA100', 'B737', { type: 'B737' }),
];
for (let i = 0; i < 14; i++) sky.push(ac('SWA' + (200 + i), 'B738', { gs: 430 + i, alt: 33000 + i * 10, br: i % 2 ? 300 : -300 })); // Southwest: most aircraft up; B738 the most common type
for (let i = 0; i < 9; i++) sky.push(ac('DAL' + (400 + i), 'A321', { gs: 440 + i }));
for (let i = 0; i < 7; i++) sky.push(ac('AAL' + (600 + i), 'A21N', {}));
for (let i = 0; i < 6; i++) sky.push(ac('UAL' + (800 + i), 'B739', {}));
for (let i = 0; i < 5; i++) sky.push(ac('N' + (900 + i) + 'PV', 'C56X', { alt: 41000, gs: 400 }));
const live = sky.filter((a) => !a.goneT);
assert.ok(sky.length >= 58 && sky.length <= 64, 'about sixty aircraft: ' + sky.length);

const where = (lat, lon) => (lon < -114 ? 'over Nevada' : lon < -95 ? 'over Kansas' : 'over Virginia');
const ctx = { cab, names: { UAL: 'United', SWA: 'Southwest', DAL: 'Delta', AAL: 'American' }, typeNames: { B77W: 'Boeing 777-300ER' }, where, now: NOW,
  apTraffic: [{ code: 'ATL', n: 214 }, { code: 'DFW', n: 190 }, { code: 'DEN', n: 171 }, { code: 'ORD', n: 160 }, { code: 'LAX', n: 150 }, { code: 'CLT', n: 120 }],
  longest: [{ hex: sky[9].hex, cs: 'BAW287', hours: 9.5, from: 'London' }, { hex: sky[0].hex, cs: 'UAL857', hours: 11.25, from: 'Shanghai' }, { hex: sky[1].hex, cs: 'GTI8032', hours: 0.5, from: 'Anchorage' }] };
const S = liveStats(sky, ctx), by = Object.fromEntries(S.map((s) => [s.id, s]));

// ---------------------------------------------------------------- shape
const IDS = ['total', 'fastest', 'highest', 'biggest', 'people', 'longest', 'busiest', 'airline', 'common', 'climb', 'wind', 'coldest', 'oldest', 'newest'];
assert.deepEqual(S.map((s) => s.id), IDS, 'fixed order, no emergency when nobody squawks one');
for (const s of S) {
  assert.deepEqual(Object.keys(s).sort(), ['ap', 'est', 'hex', 'id', 'note', 'sub', 'title', 'top', 'value']);
  assert.ok(s.title.length > 0 && s.title.length <= 28, s.id + ' title: ' + s.title); assert.ok(s.value.length > 0 && s.value.length <= 26, s.id + ' value: ' + s.value);
  assert.ok(typeof s.sub === 'string' && s.sub.length > 0 && !s.sub.includes('\n') && s.sub.length <= 110, s.id + ' sub: ' + s.sub);
  assert.equal(typeof s.est, 'boolean'); assert.equal(typeof s.note, 'string'); assert.equal(s.est, s.note !== '', s.id + ': a note exactly when it is an estimate');
  assert.ok(Array.isArray(s.top) && s.top.length <= 5);
  for (const t of s.top) { assert.ok(typeof t.label === 'string' && t.label.length > 0); assert.ok(typeof t.value === 'string' && t.value.length > 0); assert.ok(t.hex === null || typeof t.hex === 'string'); }
  for (const txt of [s.title, s.value, s.sub, s.note, ...s.top.flatMap((t) => [t.label, t.value])]) assert.ok(!/undefined|NaN|null|\[object/.test(txt), s.id + ' leaks a bad value: ' + txt);
  if (s.hex) assert.ok(live.some((a) => a.hex === s.hex), s.id + ' points at an aircraft that is in the sky');
}
ok('shape: fourteen stats in a fixed order, every field filled, titles within 28 characters');

// ---------------------------------------------------------------- each leader
assert.equal(by.total.value, live.length + ' aircraft'); assert.equal(by.total.est, true); assert.match(by.total.sub, /^about [\d,]+ people aboard$/); assert.match(by.total.note, /estimate: seats × the airline's average load; 1 aircraft of unknown type not counted/);
{ // the people total is the sum of every aircraft's own estimate
  const m = /about ([\d,]+) people/.exec(by.total.sub), n = +m[1].replace(/,/g, ''); assert.ok(n > 6500 && n < 9500, 'people in the air: ' + n);
}
assert.equal(by.fastest.hex, sky[0].hex); assert.equal(by.fastest.value, '739 mph'); assert.equal(by.fastest.sub, 'UA 857 · Boeing 777-300ER · 642 kt · over Nevada'); assert.equal(by.fastest.est, false);
assert.deepEqual(by.fastest.top[0], { hex: sky[0].hex, label: 'UA 857', value: '739 mph' }); assert.equal(by.fastest.top.length, 5); assert.equal(by.fastest.top[1].label, 'BA 287');
assert.ok(!by.fastest.top.some((t) => t.label === 'AA 100' || t.label === 'UA 5'), 'a glitch and a low flier are not the fastest');
assert.equal(by.highest.hex, sky[2].hex); assert.equal(by.highest.value, '47,000 ft'); assert.equal(by.highest.sub, 'N650GD · Gulfstream G650 / G650ER · over Kansas');
assert.equal(by.biggest.hex, sky[9].hex); assert.equal(by.biggest.value, 'Airbus A380-800'); assert.match(by.biggest.sub, /^BA 287 · 262 ft wingspan · 525 seats · [\d,]+ lb at takeoff$/);
assert.equal(by.biggest.top[1].label, 'Boeing 747-8'); assert.match(by.biggest.top[1].value, /^[\d,]+ lb$/); assert.equal(new Set(by.biggest.top.map((t) => t.label)).size, by.biggest.top.length, 'one row for each type');
assert.equal(by.people.title, 'Most people aboard'); assert.equal(by.people.est, true); assert.equal(by.people.note, "estimate: seats × the airline's average load");
{ // the A380 of an airline with no layout on file: its typical seats times the US average
  const seats = cab.types.A388.typical_seats, lf = cab.load['*'].pct, n = Math.round((seats * lf) / 100);
  assert.equal(by.people.hex, sky[9].hex); assert.equal(by.people.value, 'about ' + n); assert.equal(by.people.sub, `BA 287 · Airbus A380-800 · ${seats} seats, ${Math.round(lf)}% full on average`);
  const ua = Math.round((cab.configs['UAL:B77W'][0].seats * cab.load.UAL.pct) / 100); assert.equal(cab.configs['UAL:B77W'][0].seats, 350);
  assert.ok(by.people.top.some((t) => t.label === 'UA 857' && t.value === 'about ' + ua), 'United 777-300ER: its own 350 seats times its own load factor'); assert.equal(ua, 288);
  assert.ok(!by.people.top.some((t) => /^(GTI|5Y|FX|5X|N)/.test(t.label)), 'freighters and private jets never lead on people');
}
assert.equal(by.longest.hex, sky[0].hex); assert.equal(by.longest.value, '11 h 15 min'); assert.equal(by.longest.sub, 'UA 857 · Boeing 777-300ER · from Shanghai'); assert.deepEqual(by.longest.top.map((t) => t.value), ['11 h 15 min', '9 h 30 min', '30 min']);
assert.equal(by.busiest.value, 'ATL'); assert.equal(by.busiest.ap, 'ATL'); assert.equal(by.busiest.hex, null); assert.equal(by.busiest.sub, '214 flights right now'); assert.equal(by.busiest.top.length, 5); assert.equal(by.busiest.top[4].label, 'LAX');
assert.equal(by.airline.value, 'Southwest'); assert.match(by.airline.sub, /^16 aircraft in the air, \d+% of everything flying$/); assert.deepEqual(by.airline.top.slice(0, 4).map((t) => [t.label, t.value]), [['Southwest', '16'], ['Delta', '10'], ['United', '9'], ['American', '9']]); // a tie keeps the order they were first seen
assert.equal(by.common.value, 'Boeing 737-800'); assert.match(by.common.sub, /^16 in the air right now/); assert.equal(by.common.top[1].label, 'Airbus A321-200');
assert.equal(by.climb.title, 'Steepest climb'); assert.equal(by.climb.hex, sky[4].hex); assert.equal(by.climb.value, '+6,400 ft/min'); assert.equal(by.climb.sub, 'AA 12 · Boeing 737-800 · over Kansas · steepest descent −5,200 ft/min (N172SP)');
assert.equal(by.climb.top[0].value, '+6,400 ft/min'); assert.ok(by.climb.top.some((t) => t.value === '−5,200 ft/min'));
assert.equal(by.wind.hex, sky[3].hex); assert.equal(by.wind.value, '163 kt from the west'); assert.equal(by.wind.sub, 'measured by DL 30 · at 41,000 ft · over Kansas');
assert.equal(by.coldest.hex, sky[3].hex); assert.equal(by.coldest.value, '−96°F'); assert.equal(by.coldest.sub, '−71°C outside DL 30 · at 41,000 ft · over Kansas');
assert.equal(by.oldest.hex, sky[5].hex); assert.equal(by.oldest.value, 'built 1967'); assert.equal(by.oldest.sub, 'N172SP · Cessna 172 Skyhawk · 59 years old · over Kansas');
assert.equal(by.newest.hex, sky[6].hex); assert.equal(by.newest.value, 'built 2026'); assert.match(by.newest.sub, /^WN 4 · Boeing 737 MAX 8 · new this year/);
ok('leaders: fastest, highest, biggest, people, longest, busiest, airline, common, climb, wind, coldest, oldest, newest');

// ---------------------------------------------------------------- wind directions, emergencies
for (const [wd, word] of [[0, 'north'], [44, 'northeast'], [90, 'east'], [135, 'southeast'], [180, 'south'], [225, 'southwest'], [270, 'west'], [315, 'northwest'], [350, 'north'], [-90, 'west'], [450, 'east']])
  assert.equal(liveStats([ac('UAL1', 'B738', { ws: 99, wd })], ctx).find((s) => s.id === 'wind').value, `99 kt from the ${word}`);
assert.equal(liveStats([ac('UAL1', 'B738', { ws: 99, wd: null })], ctx).find((s) => s.id === 'wind').value, '99 kt');
{
  const one = liveStats([...sky, ac('UAL77', 'B738', { sq: '7700', lat: 39, lon: -117 })], ctx);
  assert.equal(one[0].id, 'emergency'); assert.equal(one[0].value, 'UA 77'); assert.equal(one[0].sub, 'squawking 7700 (general emergency) · Boeing 737-800 · over Nevada'); assert.equal(one[0].est, false); assert.equal(one[0].top.length, 1);
  const three = liveStats([...sky, ac('UAL77', 'B738', { sq: '7700' }), ac('DAL9', 'A321', { sq: '7600' }), ac('N1', 'C172', { sq: '7500', cs: 'N1' })], ctx)[0];
  assert.equal(three.value, '3 aircraft'); assert.equal(three.sub, 'N1 squawking 7500 (unlawful interference) · and 2 more'); assert.deepEqual(three.top.map((t) => t.value), ['7500', '7700', '7600']);
  assert.equal(liveStats([ac('DAL9', 'A321', { sq: '7600' })], ctx)[0].sub, 'squawking 7600 (radio failure) · Airbus A321-200 · over Kansas');
  assert.ok(!liveStats([ac('DAL9', 'A321', { sq: '7700', goneT: 5 })], ctx).length, 'an aircraft that has gone is not an emergency');
}
ok('wind from eight directions; emergency squawks in plain words, only when present');

// ---------------------------------------------------------------- people: the rules
{
  const one = (cs, type) => { const s = liveStats([ac(cs, type)], { cab }); return { people: s.find((x) => x.id === 'people'), total: s.find((x) => x.id === 'total') }; };
  const want = (seats, pct) => 'about ' + Math.round((seats * pct) / 100);
  assert.equal(one('UAL1', 'B39M').people.value, want(cab.configs['UAL:B39M'][0].seats, cab.load.UAL.pct)); // the airline's own layout and load
  assert.equal(one('SKW1', 'E75L').people.value, want(cab.configs['SKW:E75L'][0].seats, cab.load.SKW.pct)); // a regional airline: its most common layout
  assert.equal(one('SKW1', 'E175').people.value, want(cab.configs['SKW:E75L'][0].seats, cab.load.SKW.pct)); // a look-alike type code
  assert.equal(one('NKS1', 'A320').people.value, want(cab.configs['NKS:A320'][0].seats, cab.load.NKS.pct));
  assert.equal(one('DLH400', 'B748').people.value, want(cab.types.B748.typical_seats, cab.load['*'].pct)); // no layout: typical seats, US average
  for (const [cs, type] of [['FDX1', 'B763'], ['UPS1', 'B748'], ['GTI1', 'B744'], ['ABX1', 'B763'], ['ATN1', 'B763'], ['CKS1', 'B744'], ['UAL1', 'MD11'], ['EJA1', 'C56X'], ['N1AB', 'B738'], ['N2', 'C172']]) {
    const r = one(cs, type); assert.equal(r.people, undefined, cs + ' ' + type + ' has no passenger estimate');
    assert.match(r.total.sub, /^about [12] people aboard$/, cs + ' ' + type + ': only the pilots are counted: ' + r.total.sub);
  }
  assert.equal(one('UAL1', 'ZZZZ').total.sub, 'aircraft on screen right now'); assert.equal(one('UAL1', 'ZZZZ').total.est, false); assert.equal(one('UAL1', 'ZZZZ').total.note, '');
}
ok('people: own layout, regional, look-alike type, typical seats; cargo, private and unknown types never guessed');

// ---------------------------------------------------------------- missing data
assert.deepEqual(liveStats([], ctx), []); assert.deepEqual(liveStats(null, ctx), []); assert.deepEqual(liveStats(undefined), []); assert.deepEqual(liveStats([null, undefined, 5, 'x'], ctx), []);
assert.deepEqual(liveStats(sky.map((a) => ({ ...a, goneT: 123 })), ctx), [], 'nothing current: nothing to say');
{
  const bare = liveStats([{ hex: 'abc123' }, { hex: 'def456', cs: null, type: null, alt: null, gs: null, br: null, sq: null, year: null, ws: null, wd: null, oat: null }, {}], {});
  assert.deepEqual(bare.map((s) => s.id), ['total']); assert.equal(bare[0].value, '3 aircraft'); assert.equal(bare[0].est, false);
  const noCab = liveStats(sky, {}); // no cabin data at all: the stats that need it drop out, the rest still stand
  assert.deepEqual(noCab.map((s) => s.id), ['total', 'fastest', 'highest', 'airline', 'common', 'climb', 'wind', 'coldest', 'oldest', 'newest']);
  assert.equal(noCab.find((s) => s.id === 'fastest').sub, 'UAL 857 · B77W · 642 kt'); assert.equal(noCab.find((s) => s.id === 'airline').value, 'SWA'); assert.equal(noCab.find((s) => s.id === 'common').value, 'B738');
  const odd = liveStats([ac('UAL1', 'B738', { gs: NaN, alt: 'high', br: Infinity, year: 'old', ws: -5, oat: 999, lat: null, lon: undefined, sq: 7700 }), ac('  ual2 ', 'b738', { year: 3000, br: 99999 })], { ...ctx, where: () => { throw new Error('no map'); }, fmtCode: () => { throw new Error('no'); } });
  assert.deepEqual(odd.map((s) => s.id), ['emergency', 'total', 'fastest', 'highest', 'biggest', 'people', 'longest', 'busiest', 'airline', 'common', 'wind', 'coldest']); // no believable climb rate or build year: those two drop out
  assert.equal(odd.find((s) => s.id === 'fastest').top.length, 1); assert.equal(odd.find((s) => s.id === 'airline').value, 'United'); assert.equal(odd.find((s) => s.id === 'common').sub.startsWith('2 in the air'), true);
  assert.equal(odd[0].value, 'UA 1'); // a squawk given as a number still reads
  const mine = liveStats(sky, { ...ctx, fmtCode: (cs) => 'flight ' + cs.toLowerCase() }); assert.equal(mine.find((s) => s.id === 'fastest').top[0].label, 'flight ual857');
  const few = liveStats([ac('UAL1', 'B738', { br: -900 })], ctx).find((s) => s.id === 'climb'); assert.equal(few.title, 'Steepest descent'); assert.equal(few.value, '−900 ft/min');
  const before = JSON.stringify(sky); liveStats(sky, ctx); assert.equal(JSON.stringify(sky), before, 'the list is not changed');
}
ok('missing data: empty and broken lists, no cabin file, bad numbers, a throwing helper');
console.log('PASS stats');
