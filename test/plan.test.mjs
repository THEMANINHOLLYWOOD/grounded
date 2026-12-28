import assert from 'node:assert/strict';
import { store, call } from './mock.mjs';
const S = store(), port = await S.listen();
process.env.KV_REST_API_URL = `http://127.0.0.1:${port}`; process.env.KV_REST_API_TOKEN = 'test-token';
const plan = (await import('../api/plan.js')).default, { TOKEN_RE } = await import('../api/_plan.js');
const ok = (m) => console.log('ok  ' + m);
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10), later = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

// ---- make a plan
let r = await call(plan, { method: 'POST', url: '/api/plan', body: { title: '  Lisbon   trip <b>', fl: [{ code: 'ua 1880', date: tomorrow }, { code: 'UAL1880', date: tomorrow }, { code: 'nonsense', date: tomorrow }, { code: 'DL5', date: 'soon' }] } });
assert.equal(r.status, 200); assert.equal(r.json.role, 'o'); const P = r.json, { own, edit, view } = P.links;
for (const t of [own, edit, view]) assert.match(t, TOKEN_RE); assert.equal(new Set([own, edit, view]).size, 3);
assert.deepEqual(P.plan.fl, [{ code: 'UA1880', date: tomorrow, o: '', d: '', t: 0 }]); assert.equal(P.plan.title, 'Lisbon trip <b>'); assert.deepEqual(P.plan.acc, { view: true, edit: false, pub: false });
assert.ok(!JSON.stringify(P.plan).includes(own)); ok('create: one clean flight, three different links, private by default');
r = await call(plan, { method: 'POST', url: '/api/plan', body: { fl: [] } }); assert.equal(r.status, 400);
r = await call(plan, { method: 'POST', url: '/api/plan', raw: '{not json' }); assert.equal(r.status, 400); ok('create: nothing to share is refused');

// ---- who sees what
r = await call(plan, { url: '/api/plan?k=' + view }); assert.equal(r.json.role, 'v'); assert.deepEqual(r.json.links, { view }); assert.ok(!r.text.includes(own) && !r.text.includes(edit));
r = await call(plan, { url: '/api/plan?k=' + edit }); assert.equal(r.json.role, 'v', 'edit link is off at first: it only views'); assert.ok(!r.text.includes(own));
r = await call(plan, { url: '/api/plan?k=' + own }); assert.equal(r.json.role, 'o'); assert.deepEqual(r.json.links, { own, edit, view });
r = await call(plan, { url: '/api/plan?k=' + 'A'.repeat(22) }); assert.equal(r.status, 404);
r = await call(plan, { url: '/api/plan?k=../../etc' }); assert.equal(r.status, 400); ok('read: a view link never learns the owner or edit link');

// ---- a viewer cannot change anything
const post = (k, ops) => call(plan, { method: 'POST', url: '/api/plan?k=' + k, body: { ops } });
r = await post(view, [{ op: 'add', code: 'DL5', date: tomorrow }]); assert.equal(r.status, 403);
r = await post(edit, [{ op: 'add', code: 'DL5', date: tomorrow }]); assert.equal(r.status, 403, 'edit link off');
r = await post(view, [{ op: 'access', pub: true }]); assert.equal(r.status, 403); r = await post(view, [{ op: 'delete' }]); assert.equal(r.status, 403); ok('view link: every change refused');

// ---- the owner turns the edit link on
r = await post(own, [{ op: 'access', edit: true }]); assert.equal(r.json.plan.acc.edit, true); assert.equal(r.json.plan.v, 2);
r = await post(edit, [{ op: 'add', code: 'DL5', date: later, o: 'jfk', d: 'LHR', t: 1 }, { op: 'title', title: 'Team offsite' }, { op: 'name', t: 1, name: 'Maya' }]);
assert.equal(r.status, 200); assert.equal(r.json.role, 'e'); assert.equal(r.json.plan.fl.length, 2); assert.deepEqual(r.json.plan.fl[1], { code: 'DL5', date: later, o: 'JFK', d: 'LHR', t: 1 }); assert.deepEqual(r.json.plan.names, ['', 'Maya']); assert.equal(r.json.plan.title, 'Team offsite');
assert.deepEqual(r.json.links, { edit, view });
r = await post(edit, [{ op: 'thread', code: 'UA1880', date: tomorrow, t: 0, to: 2 }]); assert.equal(r.json.plan.fl[0].t, 2);
r = await post(edit, [{ op: 'del', code: 'UA1880', date: tomorrow }]); assert.equal(r.json.plan.fl.length, 1);
for (const bad of [[{ op: 'access', pub: true }], [{ op: 'reset' }], [{ op: 'delete' }], [{ op: 'add', code: 'DL5', date: later }, { op: 'access', edit: true }]]) { r = await post(edit, bad); assert.equal(r.status, 403); }
r = await call(plan, { url: '/api/plan?k=' + own }); assert.equal(r.json.plan.fl.length, 1, 'a refused batch changes nothing'); ok('edit link: flights, title and names, never access, reset or delete');
r = await post(edit, [{ op: 'nope' }]); assert.equal(r.status, 400); r = await post(edit, []); assert.equal(r.status, 400); r = await post(edit, 'x'); assert.equal(r.status, 400);

// ---- full plan
const many = []; for (let i = 1; i <= 70; i++) many.push({ op: 'add', code: 'AA' + i, date: later });
r = await post(own, many.slice(0, 59)); assert.equal(r.json.plan.fl.length, 60); r = await post(own, [many[60]]); assert.equal(r.status, 400); assert.equal(r.json.error, 'full'); ok('a plan holds 60 flights, no more');
r = await post(own, many.slice(0, 59).map((q) => ({ ...q, op: 'del' }))); assert.equal(r.json.plan.fl.length, 1);

// ---- public mode, and switching sharing off
r = await post(own, [{ op: 'access', pub: true }]); assert.deepEqual(r.json.plan.acc, { view: true, edit: true, pub: true });
r = await post(own, [{ op: 'access', view: false, edit: false }]); assert.deepEqual(r.json.plan.acc, { view: false, edit: false, pub: false });
r = await call(plan, { url: '/api/plan?k=' + view }); assert.equal(r.status, 404); r = await call(plan, { url: '/api/plan?k=' + edit }); assert.equal(r.status, 404);
r = await call(plan, { url: '/api/plan?k=' + own }); assert.equal(r.status, 200); ok('sharing off: both links stop, public goes with it, the owner still gets in');
r = await post(own, [{ op: 'access', view: true, edit: true }]);

// ---- reset: the old links are dead, the new ones work
r = await post(own, [{ op: 'reset' }]); const L2 = r.json.links; assert.equal(L2.own, own); assert.notEqual(L2.edit, edit); assert.notEqual(L2.view, view);
r = await call(plan, { url: '/api/plan?k=' + view }); assert.equal(r.status, 404); r = await post(edit, [{ op: 'title', title: 'x' }]); assert.equal(r.status, 404);
r = await call(plan, { url: '/api/plan?k=' + L2.view }); assert.equal(r.json.role, 'v'); r = await post(L2.edit, [{ op: 'title', title: 'After reset' }]); assert.equal(r.json.plan.title, 'After reset');
r = await post(own, [{ op: 'reset', all: true }]); const L3 = r.json.links; assert.notEqual(L3.own, own); assert.equal(r.json.role, 'o');
r = await call(plan, { url: '/api/plan?k=' + own }); assert.equal(r.status, 404); r = await call(plan, { url: '/api/plan?k=' + L3.own }); assert.equal(r.json.role, 'o'); ok('reset: old links stop working at once');

// ---- two people at once: nothing is lost
const A = await Promise.all([post(L3.own, [{ op: 'add', code: 'B61', date: later }]), post(L3.edit, [{ op: 'add', code: 'WN2', date: later }]), post(L3.edit, [{ op: 'add', code: 'AS3', date: later }]), post(L3.own, [{ op: 'name', t: 0, name: 'Andres' }])]);
assert.ok(A.every((x) => x.status === 200)); r = await call(plan, { url: '/api/plan?k=' + L3.view });
assert.deepEqual(r.json.plan.fl.map((f) => f.code).sort(), ['AS3', 'B61', 'DL5', 'WN2']); assert.deepEqual(r.json.plan.names, ['Andres', 'Maya']); assert.equal(r.json.plan.v, A.reduce((m, x) => Math.max(m, x.json.plan.v), 0)); ok('four changes at the same moment all land');
// ---- the same with a store that has no scripts (last write wins, still works)
S.noEval(true); r = await post(L3.own, [{ op: 'title', title: 'No scripts' }]); assert.equal(r.json.plan.title, 'No scripts'); S.noEval(false); ok('works without scripts in the store');

// ---- the page behind a link
const meta = (html, p) => (html.match(new RegExp(`<meta (?:property|name)="${p}" content="([^"]*)"`)) || [])[1];
r = await post(L3.own, [{ op: 'title', title: 'Offsite "Q1" <script>' }]);
r = await call(plan, { url: '/api/plan?page=' + L3.view }); assert.equal(r.status, 200); assert.match(r.headers['content-type'], /text\/html/);
assert.match(r.text, /<base href="\/">/); assert.match(r.text, /<meta name="robots" content="noindex, nofollow">/); assert.equal(r.headers['x-robots-tag'], 'noindex, nofollow'); assert.equal(r.headers['referrer-policy'], 'no-referrer'); assert.deepEqual(r.text.match(/<meta name="referrer"[^>]*>/g), ['<meta name="referrer" content="no-referrer">'], 'the address holds a key: no request says it, not even to this site (/in/ goes on to PostHog)');
assert.match(meta(r.text, 'og:title'), /^Offsite &quot;Q1&quot; &lt;script&gt;, 4 flights$/); assert.ok(!r.text.includes('<script>, 4')); assert.match(meta(r.text, 'og:description'), /DL 5 JFK to LHR/); assert.match(meta(r.text, 'og:image'), /^https:\/\/grounded\.inchipala\.com\/api\/og\?code=/);
assert.equal(meta(r.text, 'og:url'), 'https://grounded.inchipala.com/t/' + L3.view); assert.ok(!r.text.includes(L3.own) && !r.text.includes(L3.edit)); ok('view link page: describes the trip, escaped, not listed by search engines');
for (const k of [L3.own, L3.edit, 'A'.repeat(22), view]) { r = await call(plan, { url: '/api/plan?page=' + k }); assert.equal(r.status, 200); assert.equal(meta(r.text, 'og:title'), 'A flight shared with you'); assert.ok(!r.text.includes(k), 'the link is not written into the page'); assert.match(r.text, /noindex/); assert.ok(!/DL 5|Offsite/.test(meta(r.text, 'og:description'))); }
ok('owner, edit, dead and unknown links: a page that says nothing about the plan');
r = await post(L3.own, [{ op: 'access', pub: true }]); r = await call(plan, { url: '/api/plan?page=' + L3.view }); assert.ok(!/noindex/.test(r.text)); assert.equal(r.headers['x-robots-tag'], undefined); ok('public: may be listed');
r = await call(plan, { url: '/api/plan?page=' + L3.view, host: 'evil.example' }); assert.equal(meta(r.text, 'og:url'), 'https://grounded.inchipala.com/t/' + L3.view); ok('a made-up host never reaches the page');
// one flight
r = await call(plan, { method: 'POST', url: '/api/plan', body: { fl: [{ code: 'UA1880', date: tomorrow }] }, ip: '1.1.1.1' }); const one = r.json.links;
r = await call(plan, { url: '/api/plan?page=' + one.view }); assert.match(meta(r.text, 'og:title'), /^UA 1880(, [A-Z][\w .-]+ to [A-Z][\w .-]+)?, \w{3} \d+$/); console.log('    one flight reads: ' + meta(r.text, 'og:title') + ' | ' + meta(r.text, 'og:description'));

// ---- delete
r = await post(L3.own, [{ op: 'delete' }]); assert.deepEqual(r.json, { gone: true }); for (const k of Object.values(L3)) { r = await call(plan, { url: '/api/plan?k=' + k }); assert.equal(r.status, 404); }
assert.ok(![...S.m.keys()].some((k) => k.includes(P.plan.id))); ok('delete: the plan and all its links are gone from the store');

// ---- a group trip: empty at first, eight places, each person gets one and keeps it
{ let g = await call(plan, { method: 'POST', url: '/api/plan', body: { title: 'Lisbon', group: true, fl: [], names: ['Ana'] } }); assert.equal(g.status, 200); const e = g.json.links.edit; assert.ok(e); assert.equal(g.json.plan.grp, true);
  const join = async (name) => call(plan, { method: 'POST', url: '/api/plan?k=' + e, body: { ops: [{ op: 'join', name }] } }); let j = await join('Sam'); assert.equal(j.status, 200); const sam = j.json.me; j = await join('Sam'); assert.equal(j.json.me, sam, 'the same name keeps its place');
  const places = new Set([sam]); for (let i = 0; i < 9; i++) { j = await join('P' + i); if (j.status === 200) places.add(j.json.me); } assert.notEqual(j.status, 200, 'a full group says so'); assert.equal(places.has(0), false, 'nobody takes the place of the person who made it'); assert.equal(places.size, 7);
  assert.notEqual((await call(plan, { method: 'POST', url: '/api/plan?k=' + g.json.links.view, body: { ops: [{ op: 'join', name: 'Eve' }] } })).status, 200, 'the view link cannot join'); ok('group trip: join, keep your place, full at eight'); }

// ---- a group trip with its places: who has the link that changes things sees the address, nobody else and no page ever does
{ const home = { n: '14 Quiet Lane', a: 'San Diego, California', lat: 32.7500001, lon: -117.13, h: 1 }, spot = { n: 'Petco Park', a: 'San Diego', lat: 32.70719, lon: -117.15691 };
  const g = (await call(plan, { method: 'POST', url: '/api/plan', body: { title: 'Proper 2026', group: true, fl: [{ code: 'UA1626', date: tomorrow, o: 'EWR', d: 'SAN', t: 0 }], names: ['Maya'], home, spot, days: { a: tomorrow, b: later } }, ip: '3.3.3.3' })).json, L = g.links; assert.equal(g.plan.home.n, '14 Quiet Lane'); assert.equal(g.plan.home.lat, 32.75); assert.deepEqual(g.plan.days, { a: tomorrow, b: later });
  const get = async (k) => (await call(plan, { url: '/api/plan?k=' + k })), page = async (k) => (await call(plan, { url: '/api/plan?page=' + k })); assert.equal((await get(L.edit)).json.plan.home.n, '14 Quiet Lane'); const v = await get(L.view); assert.equal(v.json.plan.home, null); assert.equal(v.json.plan.spot.n, 'Petco Park'); assert.ok(!/Quiet|32\.75/.test(v.text));
  for (const k of Object.values(L)) { const x = await page(k); assert.equal(x.status, 200); assert.ok(!/Quiet Lane|32\.75|117\.13/.test(x.text), 'no page holds the address'); } for (const k of [L.own, L.edit]) { const x = await page(k); assert.ok(!x.text.includes(k), 'nor the key'); assert.match(x.text, /Join Proper 2026/); assert.match(x.headers['cache-control'], /no-store/); assert.match(x.text, /noindex/); assert.ok(!/Maya|UA1626/.test(x.text)); }
  const op = async (k, ...ops) => call(plan, { method: 'POST', url: '/api/plan?k=' + k, body: { ops } }); assert.notEqual((await op(L.view, { op: 'place', k: 'home', p: home })).status, 200, 'who looks changes nothing'); assert.notEqual((await op(L.edit, { op: 'place', k: 'attic', p: home })).status, 200); assert.notEqual((await op(L.edit, { op: 'place', k: 'home', p: { n: 'x', lat: 'a', lon: 1 } })).status, 200); assert.notEqual((await op(L.edit, { op: 'days', a: later, b: tomorrow })).status, 200);
  assert.equal((await op(L.edit, { op: 'place', k: 'spot', p: { ...home, n: 'Zoe\u2019s house' } })).json.plan.spot.n, 'Zoe\u2019s house'); assert.equal((await get(L.view)).json.plan.spot, null, 'a plain address is kept back also as the place to go to'); const z = await op(L.edit, { op: 'place', k: 'home', p: null }, { op: 'days' }); assert.equal(z.json.plan.home, null); assert.equal(z.json.plan.days, null);
  const n = await page('new'); assert.match(n.text, /Where are you all going\?/); assert.ok(!/noindex/.test(n.text)); ok('group trip: places and days; the address only for who can change the trip'); }

// ---- too many from one address
let last = 0; for (let i = 0; i < 40; i++) last = (await call(plan, { method: 'POST', url: '/api/plan', body: { fl: [{ code: 'UA1', date: tomorrow }] }, ip: '7.7.7.7' })).status; assert.equal(last, 429); ok('one address cannot make plans without end');
r = await call(plan, { method: 'DELETE', url: '/api/plan?k=' + one.own }); assert.equal(r.status, 405);
S.close(); console.log('plans: all good');
