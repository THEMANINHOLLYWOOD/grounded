// The flight finder: what a sentence means, which question comes next, and where the sun stands outside the window
import assert from 'node:assert/strict'; import fs from 'node:fs';
import { fresh, hear, rows, fits, next, habitOf } from '../find.js'; import { sun, sky, heading } from '../seat.js';
const ctx = { airports: JSON.parse(fs.readFileSync(new URL('../d/04e4d0457a/airports.json', import.meta.url))), events: [], now: Date.parse('2026-12-28T20:00:00Z'), tz: 'America/Los_Angeles' }, o = { day: '2026-12-28', home: 'SAN' };
const say = (...L) => L.reduce((K, t) => hear(K, t, ctx, o).K, fresh());
let K = say('im flying home from new york on friday'); assert.deepEqual(K.d, ['SAN']); assert.ok(K.o.includes('JFK') && K.o.includes('EWR')); assert.equal(K.date, '2027-01-01'); assert.equal(next(K, null).ask, 'list');
K = say('flight to miami'); assert.equal(next(K, null).ask, 'o'); K = hear(K, 'boston', ctx, { ...o, asked: 'o' }).K; assert.deepEqual(K.o, ['BOS']); assert.equal(next(K, null).ask, 'day');
K = say('new york to london dec 20', 'not newark', 'the last one'); assert.equal(K.date, '2026-12-20', 'the nearest one'); assert.ok(!K.o.includes('EWR')); assert.equal(K.end, 'last');
assert.equal(say('i flew united from sfo to tokyo in march').date, '2026-03'); assert.equal(say('i flew to denver last friday').date, '2026-12-25'); assert.equal(say('to vegas next weekend').days.length, 3); assert.deepEqual(say('lax to seattle tomorrow, not delta').no.al, ['DL']);
const c = hear(fresh(), 'DL 401 on Jan 5', ctx, o); assert.equal(c.code, 'DL401'); assert.equal(c.date, '2027-01-05'); assert.equal(hear(fresh(), 'um idk', ctx, o).new, false);
// the narrowing: twelve flights of three airlines, one without a known time
const F = []; for (let i = 0; i < 12; i++) F.push({ code: ['DL', 'UA', 'AA'][i % 3] + (100 + i), airline: ['DL', 'UA', 'AA'][i % 3], name: ['Delta', 'United', 'American'][i % 3], o: i < 9 ? 'JFK' : 'EWR', d: 'SAN', dur: 330, tods: i === 11 ? null : [420 + i * 70], src: 'both' });
const L = rows(F, (x) => x); assert.equal(L.length, 12); K = { ...fresh(), o: ['JFK', 'EWR'], d: ['SAN'], date: '2027-01-01' }; let q = next(K, L); assert.equal(q.ask, 'al'); assert.equal(q.groups.length, 3);
assert.equal(next(K, L, habitOf([{ code: 'UA1' }, { code: 'UA2' }])).groups[0][0], 'UA', 'what they usually fly stands first');
K.al = ['DL']; q = next(K, L); assert.equal(q.ask, 'flight'); assert.equal(q.left.length, 4); assert.ok(q.left.every((f) => f.al === 'DL')); K.end = 'first'; assert.equal(next(K, L).left[0].code, 'DL100'); assert.equal(next(K, L).ask, 'done');
K.end = ''; K.min = 630; assert.ok(fits(K, L).every((f) => Math.abs(f.min - 630) <= 100)); K.al = ['B6']; K.min = null; assert.equal(next(K, L).ask, 'none');
// every path down the tree ends, at a real flight, within a few questions
for (const f of L) { let k = { ...fresh(), o: ['JFK', 'EWR'], d: ['SAN'], date: '2027-01-01' }, n = 0; for (;;) { const a = next(k, L); if (a.ask === 'done' || a.ask === 'flight') { assert.ok(a.left.some((x) => x.code === f.code), f.code + ' was lost'); break; } if (++n > 5) assert.fail('too many questions'); if (a.ask === 'al') k.al = [f.al]; else if (a.ask === 'oa') k.o = [f.o]; else k.skip.push(a.ask); } }
// the sun: noon and sunset in San Diego, midsummer in London
const at = (a, b, t) => sun(a, b, Date.parse(t)); assert.ok(Math.abs(at(32.7, -117.2, '2026-12-28T20:00:00Z').alt - 34) < 1); const s = at(32.7, -117.2, '2026-12-29T00:51:00Z'); assert.ok(Math.abs(s.alt + 0.8) < 1 && Math.abs(s.az - 242) < 2); assert.ok(Math.abs(at(51.5, 0, '2026-06-21T12:00:00Z').alt - 62) < 1); assert.ok(Math.abs(heading([0, 0], [0, 10]) - 90) < 0.01); for (const a of [-40, -8, 0, 20, 80]) assert.ok(sky(a).flat().every((v) => v >= 0 && v <= 255));
console.log('find: ok');
