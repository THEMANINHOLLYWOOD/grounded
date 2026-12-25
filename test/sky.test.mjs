// The sky's arithmetic (sky.js) and its feed (api/sky.js), with made-up data: node test/sky.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSats, satAt, sunAt, sunUp, inRing, ride, rideText, gmst } from '../sky.js';
import { packSats, RATE } from '../api/sky.js';
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} is not ${b}`);
// orbits: height, inclination and period of a 53 degree, 15.06 a day orbit
{ const S = readSats(packSats([{ OBJECT_NAME: 'STARLINK-1234', EPOCH: '2026-12-23T00:00:00.000000', INCLINATION: 53, RA_OF_ASC_NODE: 10, ECCENTRICITY: 0.0001, ARG_OF_PERICENTER: 90, MEAN_ANOMALY: 270, MEAN_MOTION: 15.06 }])), t0 = Date.UTC(2026, 11, 23) / 1000, o = [0, 0, 0]; let top = 0;
  assert.equal(S.n, 1); assert.equal(S.id[0], 1234); satAt(S, 0, t0, o); near(o[0], 0, 0.05, 'starts at the equator'); near(o[2], 547, 12, 'height');
  for (let t = 0; t < 5740; t += 10) { satAt(S, 0, t0 + t, o); top = Math.max(top, o[0]); } near(top, 53.1, 0.4, 'highest latitude'); satAt(S, 0, t0 + 86400 / 15.06, o); near(o[0], 0, 0.6, 'back at the equator after one turn'); }
// the sun: over the Tropic of Capricorn at the December solstice, near the Greenwich meridian at noon there; night in Denver at 07:00 UTC
{ const s = sunAt(Date.UTC(2026, 11, 21, 12) / 1000); near(s.lat, -23.44, 0.1); near(s.lon, 0, 2); assert.ok(sunUp(sunAt(Date.UTC(2026, 11, 23, 7) / 1000), 39.7, -105) < -30); near(gmst(946728000) * 180 / Math.PI, 280.46, 0.01); }
assert.ok(inRing([0, 0, 0, 10, 10, 10, 10, 0], 5, 5)); assert.ok(!inRing([0, 0, 0, 10, 10, 10, 10, 0], 15, 5));
assert.deepEqual(['NEG', 'LGT', 'LGT-MOD', 'MOD-SEV', 'EXTM', ''].map(RATE), [0, 1, 2, 3, 4, -1]);
// the ride: a two-hour flight west along 40 N at 35,000 ft
const now = Date.UTC(2026, 11, 23, 12), H = 3600e3, path = (t0) => Array.from({ length: 61 }, (_, i) => ({ lat: 40, lon: -80 - i * 0.4, alt: i < 6 ? i * 6000 : i > 54 ? (60 - i) * 6000 : 35000, t: t0 + i / 60 * 2 * H })), none = { area: [], warn: [], rep: [] };
const box = (a, b) => [38, a, 42, a, 42, b, 38, b];
assert.equal(ride(path(now + H), none, now).level, 0); assert.match(rideText(ride(path(now + H), none, now)).head, /Smooth/);
{ const T = { ...none, area: [{ k: 'hi', v: now / 1000 + 7200, b: 18000, h: 40000, s: 2, r: box(-95, -89) }] }, r = ride(path(now + H), T, now); assert.equal(r.level, 2); near(r.min, 30, 4, 'minutes in the area'); assert.match(rideText(r, () => 'Iowa').text, /30 min, over Iowa\./); assert.match(rideText(r, (la, lo) => (lo > -92 ? 'Illinois' : 'Iowa')).text, /30 min, between Illinois and Iowa\./); assert.match(rideText(r).text, /30 min\./);
  { const two = ride(path(now + H), { ...none, area: [T.area[0], { ...T.area[0], r: box(-103, -98.6) }] }, now); assert.ok(two.min > 45, two.min); assert.match(rideText(two, () => 'Iowa').text, /50 min, the worst of it over Iowa\.|55 min, the worst of it over Iowa\./, 'only a part of those minutes is there'); }
  assert.equal(ride(path(now + H), { ...none, area: [{ ...T.area[0], b: 0, h: 15000 }] }, now).level, 0, 'an area far below does not count'); assert.equal(ride(path(now + 9 * H), T, now).level, 0, 'nor one forecast for another time'); }
assert.equal(ride(path(now + 13 * H), none, now).when, 'early'); assert.equal(ride(path(now - 5 * H), none, now).when, 'over'); assert.equal(rideText(ride(path(now - 5 * H), none, now)), null);
{ const r = ride(path(now + H), { ...none, warn: [{ k: 'storm', a: now / 1000, e: now / 1000 + 3 * 3600, b: 0, h: 40000, s: 3, r: box(-92, -88) }] }, now); assert.equal(r.level, 2); assert.match(rideText(r).text, /Thunderstorms/); }
{ const r = ride(path(now + H), { ...none, rep: [[40.2, -90, 34000, now / 1000 - 1800, 1, 'A320'], [40.2, -90, 8000, now / 1000 - 1800, 3, 'C172']] }, now); assert.equal(r.level, 1, 'a report far below does not count'); assert.equal(r.reports, 1); }
// the northern lights are gone from the map, its layers and its feed: they covered half the world
{ const m = await import('../sky.js'), here = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'); assert.deepEqual(Object.keys(m).filter((k) => /auror/i.test(k)), []);
  for (const f of ['sky.js', 'index.html', 'README.md', 'api/sky.js']) assert.ok(!/auror|northern lights|borealis/i.test(here(f)), f + ' still speaks of the northern lights'); }
console.log('sky: all good');
