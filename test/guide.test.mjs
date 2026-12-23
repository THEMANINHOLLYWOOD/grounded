// The city guide: reading Wikivoyage's listings (api/guide.js) and the ticket and event searches (guide.js): node test/guide.test.mjs
import assert from 'node:assert/strict';
import { listings, districts, plain } from '../api/guide.js';
import { tickets, near, meets, beds } from '../guide.js';
const T = `==See==\n* {{see\n| name=Old [[Castle|Fort]] | url=https://fort.example | lat=38.71 | long=-9.13 | price={{EUR|10}}\n| content=A fort {{convert|3|km}} away, with a view. <ref>x</ref> | lastedit=2025-02-01\n}}\n==Eat==\n===Budget===\n* {{eat | name=Café [https://x.example Um] | content=Good.}}\n* {{listing | type=eat | name=Dois | content='''Bold''' food}}\n* {{eat | name=Gone | content=Permanently closed.}}\n==Sleep==\n* {{listing | name=The Inn | price=$90 | content=${'Long words here. '.repeat(20)}}}\n==Connect==\n* {{listing | name=Library}}`, L = listings(T);
assert.deepEqual(L.map((x) => [x.kind, x.name]), [['do', 'Old Fort'], ['eat', 'Café Um'], ['eat', 'Dois'], ['sleep', 'The Inn']]);
assert.equal(L[0].price, '€10'); assert.deepEqual(L[0].ll, [38.71, -9.13]); assert.equal(L[1].sub, 'budget'); assert.ok(L[3].note.length <= 171 && L[3].note.endsWith('.')); assert.equal(plain("''a'' {{x|y}} [[b]]"), 'a b');
assert.deepEqual(districts('Lisbon', '[[Lisbon/Baixa|B]] [[Lisbon/Alfama]] [[Lisbon/Alfama|x]] [[Porto]]'), ['Lisbon/Alfama', 'Lisbon/Baixa']); assert.deepEqual(districts('New York City', '| region1name=[[Manhattan]]\n| region2name=[[Brooklyn]]'), ['Manhattan', 'Brooklyn']);
const t = tickets('ATL', 'LIS', '2027-01-13', '2027-01-17', 2).map((x) => x[2]); assert.ok(t[1].endsWith('/atl/lis/270113/270117/?adultsv2=2')); assert.ok(t[2].endsWith('/ATL-LIS/2027-01-13/2027-01-17/2adults?sort=price_a')); assert.ok(tickets('ATL', 'LIS', '2027-01-13', '')[2][2].endsWith('/ATL-LIS/2027-01-13?sort=price_a')); for (const [, , u] of [...tickets('ATL', 'LIS', '2027-01-13'), ...beds('São Paulo', '2027-01-13', '2027-01-15'), ...meets('AI', 'Austin', 'US', 'TX')]) assert.equal(new URL(u).protocol, 'https:');
assert.deepEqual(near('SFO'), ['OAK', 'SJC']); assert.deepEqual(near('ATL'), []);
assert.match(meets('AI', 'Lisbon', 'PT', '11')[1][2], /portugal--lisbon\/ai\/$/); assert.match(meets('AI', 'New York', 'US', 'NY')[0][2], /us--ny--New%20York/);
console.log('guide: all good');
