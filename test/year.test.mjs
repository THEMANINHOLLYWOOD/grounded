// the year page: the link, the numbers, the camera, the preview. usage: node test/year.test.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import { call } from './mock.mjs';
import { pack, unpack, build, film, frame, rig, aim, stage } from '../globe.js'; import year from '../api/year.js';
const by = new Map(JSON.parse(fs.readFileSync(new URL('../airports.json', import.meta.url))).map((a) => [a[0], a])), ap = (c) => by.get(c), ok = (m) => console.log('ok  ' + m);
const fl = [{ o: 'SFO', d: 'JFK', date: '2026-03-03', al: 'UA', code: 'UA523' }, { o: 'JFK', d: 'LHR', date: '2026-12', al: '' }, { o: 'LHR', d: 'SFO', date: '', al: 'B6' }], t = pack(fl);
assert.equal(t, 'SFOJFK3UAJFKLHRc--LHRSFO0B6'); assert.deepEqual(unpack(t).map((f) => f.date), ['2026-03', '2026-12', '']); assert.ok(!t.includes('523')); ok('a link carries airports, month and airline, never a day or a flight number');
assert.deepEqual(unpack('<script>'), []); assert.equal(unpack('SFOSFO3UA').length, 0); assert.equal(unpack('SFOJFK3UA'.repeat(500)).length, 200); ok('a broken, silly or endless link is harmless');
const Y = build(fl, ap); assert.equal(Y.cities, 3); assert.equal(Y.countries, 2); assert.ok(Math.abs(Y.legs[0].km - 4150) < 40, String(Y.legs[0].km)); ok('distances and counts');
for (const list of [fl, [{ o: 'SFO', d: 'OAK' }], [{ o: 'SYD', d: 'LHR' }, { o: 'SCL', d: 'HKG' }, { o: 'AKL', d: 'MAD' }], [{ o: 'SFO', d: 'SIN' }], Array(200).fill({ o: 'LAX', d: 'JFK' })]) for (const [W, H] of [[320, 568], [390, 844], [1440, 900]]) {
  const y = build(list, ap), F = film(y), box = stage(W, H, { u: 1, top: 14, bottom: 90 }), cam = rig(aim(y, F, 0, box)); let last = null, jump = 0;
  for (let s = 0; s < F.total; s += 1 / 60) { cam.step(aim(y, F, s, box), 1 / 60, 3.2); const c = cam.get(); assert.ok([...c.c, c.R, c.x, c.y].every(Number.isFinite)); if (last) jump = Math.max(jump, Math.hypot(c.c[0] - last.c[0], c.c[1] - last.c[1], c.c[2] - last.c[2]) * c.R); last = c; }
  assert.ok(jump < Math.max(W, H) * 0.12, `the camera jumps ${jump.toFixed(0)}px at ${W}`); assert.ok(F.total < 80); } ok('the camera never jumps: one hop, half the world, 200 flights, small and large screens');
let r = await call(year, { url: '/api/year?t=' + t }); assert.equal(r.status, 200); assert.match(r.text, /<title>3 flights in 2026/); assert.ok(r.text.includes('/api/year?img=' + t)); assert.match(r.headers['x-robots-tag'], /noindex/);
r = await call(year, { url: '/api/year?t=' + encodeURIComponent('"><script>alert(1)</script>') }); assert.ok(!r.text.includes('alert(1)')); ok('a shared page names its flights and lets nothing through'); console.log('all good');
