// The places to fly from, and the sentences that lead there: node test/launch.test.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import { flightFrom, fits, kmTo } from '../launch.js'; import { flySaid } from '../say.js';
const L = JSON.parse(fs.readFileSync(new URL('../launch.json', import.meta.url), 'utf8')); assert.ok(L.length > 4000);
for (const [n, la, lo, k, f] of L) { assert.ok(n && typeof n === 'string' && n.length <= 40 && !/<\w/.test(n), n); assert.ok(Math.abs(la) < 80 && Math.abs(lo) <= 180, n); assert.ok([0, 1, 2, 3].includes(k) && f >= -1 && f <= 360, n); }
for (const k of [0, 1, 2, 3]) assert.ok(L.some((q) => q[3] === k));
assert.ok(Math.abs(kmTo({ lat: 40.64, lon: -73.78 }, { lat: 51.47, lon: -0.45 }) - 5540) < 30);
const at = (kind, face = -1) => ({ name: 'X', lat: 1, lon: 2, kind, face }); assert.equal(flightFrom('para', at(0, 270)).from, 'edge'); assert.equal(flightFrom('para', at(0, 0)).hdg, 0); assert.equal(flightFrom('suit', at(1, 90)).from, 'edge'); assert.equal(flightFrom('suit', at(2)).from, 'air'); assert.equal(flightFrom('sail', at(3)).from, 'air'); assert.equal(flightFrom('wide', at(5)).from, 'runway');
assert.ok(fits('para', 0) && !fits('para', 1) && fits('suit', 2) && fits('jumbo', 5) && !fits('light', 0));
const S = { 'paraglide in interlaken': ['para', 'interlaken'], 'fly a helicopter over new york': ['heli', 'new york'], 'take off from jfk': ['', 'jfk'], wingsuit: ['suit', ''], 'i want to fly a plane': ['', ''], 'skydive in dubai': ['suit', 'dubai'], 'fly a jumbo from lax': ['jumbo', 'lax'] }; for (const [t, [c, q]] of Object.entries(S)) { const a = flySaid(t); assert.deepEqual([a.craft, a.q], [c, q], t); }
for (const t of ['fly to miami', 'fly from jfk to london', 'fly me to paris', 'flights to rome', 'a plane ticket to lima']) assert.equal(flySaid(t), null, t);
console.log(`ok launch: ${L.length} places, and the sentences that lead there`);
