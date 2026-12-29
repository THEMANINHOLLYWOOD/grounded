// Builds d/f1/fares.json: what people really paid to fly between US cities, by season.
//   node tools/fares.mjs <folder with the downloaded quarters: t6/YYYY-Q.json (city pairs), YYYY-Q.json (airport pairs)> [out]
// Source: US Department of Transportation, Consumer Airfare Report, tables 6 and 1a (public domain): the average one-way fare of a
// quarter, taxes included, over everybody who flew, and the average on the airline that was cheapest there. Never a price of today.
import fs from 'node:fs'; import path from 'node:path';
const [dir, out = 'd/f1/fares.json'] = process.argv.slice(2), read = (f) => JSON.parse(fs.readFileSync(f, 'utf8')), A = read('airports.json').filter((a) => a[3] === 'US' || a[3] === 'PR');
const qs = fs.readdirSync(path.join(dir, 't6')).filter((f) => /^\d{4}-\d\.json$/.test(f)).sort().map((f) => f.slice(0, 6)), plain = (s) => s.replace(/\(.*?\)/g, '').replace(/^(New York) City$/, '$1').trim(), metro = new Map();
for (const q of qs) for (const r of read(path.join(dir, q + '.json'))) for (const n of [1, 2]) { const m = metro.get(r['city' + n]) || new Map(), c = r['airport_' + n]; m.set(c, (m.get(c) || 0) + (+r.passengers || 0)); metro.set(r['city' + n], m); }
const by = new Map(), lost = new Set(), key = (s) => s.toLowerCase().replace(/^saint /, 'st. ').replace(/[^a-z]/g, '');
for (const a of A) { const k = key(a[2] || '') + '|' + String(a[6] || '').replace(/^US-/, ''); if (!by.has(k)) by.set(k, []); by.get(k).push(a[0]); }
function ports(city) { // the airports that a city of the report stands for, the busiest first
  const m = metro.get(city); if (m && m.size) return [...m].sort((a, b) => b[1] - a[1]).map((x) => x[0]).slice(0, 5);
  const [names, st] = city.replace(/\(.*?\)/g, '').trim().split(/,\s*(?=[A-Z]{2}$)/); for (const n of names.split('/')) { const h = by.get(key(plain(n)) + '|' + st); if (h) return h.slice(0, 2); } return null;
}
const C = [], ix = new Map(), at = (city) => { if (ix.has(city)) return ix.get(city); const p = ports(city); if (!p) { lost.add(city); ix.set(city, -1); return -1; } ix.set(city, C.length); C.push([plain(city.split(',')[0].replace(/\/.*/, '')), p.join(' ')]); return C.length - 1; };
const P = new Map(); qs.forEach((q, i) => { for (const r of read(path.join(dir, 't6', q + '.json'))) { if (!r.fare_low || !r.fare) continue; let a = at(r.city1), b = at(r.city2); if (a < 0 || b < 0 || a === b) continue; if (a > b) [a, b] = [b, a]; const k = a + ',' + b, o = P.get(k) || P.set(k, [a, b, ...Array(12).fill(0)]).get(k); o[2 + i * 3] = Math.round(+r.fare_low); o[3 + i * 3] = Math.round(+r.fare); o[4 + i * 3] = r.carrier_low; } });
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify({ q: qs, cities: C, pairs: [...P.values()] }));
console.log(qs.join(' '), C.length, 'cities', P.size, 'pairs', (fs.statSync(out).size / 1024 | 0) + ' KB', 'not placed:', lost.size, [...lost].join('; '));
