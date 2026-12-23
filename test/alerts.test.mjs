import assert from 'node:assert/strict';
import { store, call } from './mock.mjs';
const S = store(), port = await S.listen();
process.env.KV_REST_API_URL = `http://127.0.0.1:${port}`; process.env.KV_REST_API_TOKEN = 'test-token';
const XML = `<AIRPORT_STATUS_INFORMATION><Update_Time>Sun Dec 13 21:05:45 2026 GMT</Update_Time><Dtd_File>x</Dtd_File>
<Delay_type><Name>Ground Stop Programs</Name><Ground_Stop_List><Program><ARPT>ORD</ARPT><Reason>thunderstorms</Reason><End_Time>12:30 pm CST</End_Time></Program></Ground_Stop_List></Delay_type>
<Delay_type><Name>Ground Delay Programs</Name><Ground_Delay_List><Ground_Delay><ARPT>SFO</ARPT><Reason>WX:Low Ceilings</Reason><Avg>1 hour and 6 minutes</Avg><Max>2 hours</Max></Ground_Delay></Ground_Delay_List></Delay_type>
<Delay_type><Name>General Arrival/Departure Delay Info</Name><Arrival_Departure_Delay_List><Delay><ARPT>EWR</ARPT><Reason>VOL:Multi-taxi</Reason><Arrival_Departure Type="Departure"><Min>31 minutes</Min><Max>45 minutes</Max><Trend>Increasing</Trend></Arrival_Departure></Delay>
<Delay><ARPT>MIA</ARPT><Reason>weather &amp; <b>wind</b></Reason><Arrival_Departure Type="Arrival"><Min>16 minutes</Min><Max>30 minutes</Max><Trend>Decreasing</Trend></Arrival_Departure></Delay></Arrival_Departure_Delay_List></Delay_type>
<Delay_type><Name>Airport Closures</Name><Airport_Closure_List><Airport><ARPT>LAS</ARPT><Reason>!LAS 12/024 LAS AD AP CLSD TO NON SKED TRANSIENT GA ACFT</Reason><Start>x</Start><Reopen>y</Reopen></Airport></Airport_Closure_List></Delay_type></AIRPORT_STATUS_INFORMATION>`;
const realFetch = globalThis.fetch; let faaCalls = 0, faaDown = false;
globalThis.fetch = (u, o) => (String(u).includes('nasstatus.faa.gov') ? (faaCalls++, faaDown ? Promise.reject(new Error('down')) : Promise.resolve(new Response(XML, { status: 200 }))) : String(u).includes('127.0.0.1') ? realFetch(u, o) : Promise.reject(new Error('no network in tests: ' + u)));
const W = await import('../api/_watch.js'), alerts = (await import('../api/alerts.js')).default, crypto = await import('node:crypto');
const ok = (m) => console.log('ok  ' + m), MIN = 60000, HOUR = 3600000;

// ---- the FAA's page, read
const F = W.parseFaa(XML);
assert.deepEqual(Object.keys(F).sort(), ['EWR', 'MIA', 'ORD', 'SFO']); // routine closure notices are left out
assert.equal(F.ORD[0].k, 'stop'); assert.equal(F.ORD[0].text, 'Flights to ORD are being held at their gates until 12:30 pm CST: thunderstorms.');
assert.equal(F.SFO[0].text, 'Flights to SFO are being held on the ground, 1 hour and 6 minutes on average: weather, low ceilings.');
assert.equal(F.EWR[0].k, 'dep'); assert.equal(F.EWR[0].text, 'Departures from EWR are running 31 minutes to 45 minutes late: volume, multi-taxi.');
assert.equal(F.MIA[0].k, 'arr'); assert.ok(!/[<>&]/.test(F.MIA[0].text)); assert.deepEqual(W.parseFaa('<html>oops</html>'), {}); assert.deepEqual(W.parseFaa(''), {}); ok('FAA status read into plain sentences');
let r = await call(alerts, { url: '/api/alerts?do=delays' }); assert.equal(r.status, 200); assert.equal(r.json.ok, true); assert.equal(r.json.ap.ORD[0].k, 'stop'); assert.match(r.headers['cache-control'], /s-maxage=120/); ok('delays endpoint');

// ---- one flight through its day
const today = new Date().toISOString().slice(0, 10), now0 = Date.now();
const mk = (o = {}) => W.cleanWatch({ code: 'UA 300', date: today, o: 'EWR', d: 'ORD', t0: now0 + 3 * HOUR, t1: now0 + 5.4 * HOUR, zd: -360, sch: true, ...o }, o.link);
let w = mk(); assert.deepEqual(w.cs, ['UAL300']); assert.equal(w.url, `/f/UA300/${today}?r=EWR-ORD`); assert.equal(mk({ link: 'abcdefghijklmnopqrstuv' }).url, '/t/abcdefghijklmnopqrstuv'); assert.equal(mk({ link: 'x"><script>' }).url, `/f/UA300/${today}?r=EWR-ORD`);
for (const bad of [{ code: 'nope' }, { o: 'XXX9' }, { d: 'EWR' }, { t1: now0 + 2 * HOUR }, { t0: now0 - 9 * 86400000, t1: now0 - 9 * 86400000 + HOUR }, { t1: now0 + 60 * HOUR }, { date: '13/12' }]) assert.equal(mk(bad), null, JSON.stringify(bad));
ok('a watched flight is checked before it is kept');
const live = (rows) => new Map(rows.map((a) => [a[1], a])), none = live([]), at = (ms, extra) => ({ now: ms, live: none, liveOk: true, faa: null, ...extra });
// four hours out: nothing. Then the FAA holds flights into ORD and delays departures from EWR: told once each.
assert.deepEqual(W.step(w, at(now0 - 2 * HOUR, { faa: F })), []);
let m = W.step(w, at(now0, { faa: F })); assert.equal(m.length, 2); assert.equal(m[0].title, 'UA 300: departure delays at EWR'); assert.match(m[0].body, /^Departures from EWR are running/); assert.equal(m[1].title, 'UA 300: ground stop for ORD'); assert.equal(m[0].url, w.url);
assert.deepEqual(W.step(w, at(now0 + 5 * MIN, { faa: F })), [], 'not said twice'); ok('delay programs at its airports: told once');
// 30 minutes past its usual departure, not seen: said once; an hour: once more
assert.deepEqual(W.step(w, at(w.t0 + 10 * MIN)), []); m = W.step(w, at(w.t0 + 30 * MIN)); assert.equal(m.length, 1); assert.equal(m[0].title, 'UA 300 is not in the air yet'); assert.match(m[0].body, /30 min past its usual departure from EWR/);
assert.deepEqual(W.step(w, at(w.t0 + 40 * MIN)), []); m = W.step(w, at(w.t0 + 65 * MIN)); assert.equal(m[0].title, 'UA 300 is running at least an hour late'); assert.deepEqual(W.step(w, at(w.t0 + 80 * MIN)), []);
assert.deepEqual(W.step(mk(), at(w.t0 + 30 * MIN, { liveOk: false })), [], 'never when the live feed is not whole'); assert.deepEqual(W.step(mk({ sch: false }), at(w.t0 + 30 * MIN)), [], 'never without a known usual time');
assert.deepEqual(W.step(mk({ o: 'LHR', d: 'EWR', code: 'UA 15', t0: now0 + 3 * HOUR, t1: now0 + 11 * HOUR }), at(now0 + 3.5 * HOUR)), [], 'never for a departure the receivers cannot see'); ok('not seen in the air: only when that can be known');
// it takes off 70 minutes late: in the air, with how late and when it lands
const up = w.t0 + 75 * MIN; m = W.step(w, at(up, { live: live([['a1', 'UAL300', 40.75, -75.0, 9000, 300, 270]]) })); assert.equal(m.length, 1); assert.equal(m[0].title, 'UA 300 is in the air'); assert.match(m[0].body, /^It left about 1 h \d\d min after its usual time\. Landing at ORD around \d+:\d\d [AP]M\.$/); console.log('    ' + m[0].body);
assert.deepEqual(W.step(w, at(up + 10 * MIN, { live: live([['a1', 'UAL300', 40.9, -78.0, 34000, 450, 270]]) })), []);
// near Chicago: about half an hour out, once
m = W.step(w, at(up + 80 * MIN, { live: live([['a1', 'UAL300', 41.7, -84.6, 30000, 440, 270]]) })); assert.equal(m.length, 1); assert.match(m[0].title, /^UA 300 lands in about \d+ min$/); assert.match(m[0].body, /at ORD \(Chicago\)/); console.log('    ' + m[0].title + ' | ' + m[0].body);
assert.deepEqual(W.step(w, at(up + 100 * MIN, { live: live([['a1', 'UAL300', 41.95, -87.6, 3000, 160, 270]]) })), []);
// gone from the sky by the airport: landed, and done
assert.deepEqual(W.step(w, at(up + 102 * MIN)), [], 'one missed look is not a landing'); m = W.step(w, at(up + 105 * MIN)); assert.equal(m[0].title, 'UA 300 has landed'); assert.equal(w.st.done, 1); assert.deepEqual(W.step(w, at(up + 110 * MIN)), []); ok('took off late, half an hour out, landed: one message each');
// on time; and lost mid-way is never called a landing
w = mk(); m = W.step(w, at(w.t0 + 12 * MIN, { live: live([['a1', 'UAL300', 40.72, -74.9, 8000, 280, 270]]) })); assert.match(m[0].body, /^It left on its usual time\./);
assert.deepEqual(W.step(w, at(w.t0 + 30 * MIN)), []); assert.deepEqual(W.step(w, at(w.t0 + 3 * HOUR)), []); assert.equal(w.st.done, 1); ok('lost far from its airport: silence, not a made-up landing');
w = mk(); assert.deepEqual(W.step(w, at(w.t1 + 7 * HOUR)), []); assert.equal(w.st.done, 1);

// ---- subscribe, tick, unsubscribe through the endpoint
const ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123', keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
r = await call(alerts, { url: '/api/alerts?do=key' }); assert.equal(r.status, 200); const key = Buffer.from(r.json.key, 'base64url'); assert.equal(key.length, 65); assert.equal(key[0], 4);
r = await call(alerts, { url: '/api/alerts?do=key' }); assert.equal(Buffer.from(r.json.key, 'base64url').equals(key), true); assert.ok(!r.text.includes(JSON.parse(S.m.get('g:vapid')).priv)); ok('one key pair, made once; the private half never leaves');
const fl = { code: 'UA300', date: today, o: 'EWR', d: 'ORD', t0: now0 + 20 * MIN, t1: now0 + 2.6 * HOUR, zd: -360, sch: true };
r = await call(alerts, { method: 'POST', url: '/api/alerts?do=sub', body: { sub, add: [fl, { code: 'bad' }], hello: false } }); assert.equal(r.status, 200); assert.deepEqual(r.json.fl, [{ code: 'UA300', date: today }]); assert.equal(S.sets.get('g:ws').size, 1);
r = await call(alerts, { method: 'POST', url: '/api/alerts?do=sub', body: { sub: { ...sub, endpoint: 'https://evil.example/hook' }, add: [fl] } }); assert.equal(r.status, 400); assert.equal(S.sets.get('g:ws').size, 1); ok('subscribe: kept; an address that is not a push service is refused');
const sentTo = []; let answer = 'ok'; const asked = []; const opt = (rows) => ({ ask: async (cs) => { asked.push(cs); const r = rows.find((x) => x[1] === cs); return { ok: true, now: Date.now(), a: r ? { hex: 'a1b2c3', flight: r[1] + '  ', lat: r[2], lon: r[3], alt_baro: r[4], gs: r[5], track: r[6], seen_pos: 2 } : null }; }, push: async (s, msg) => { sentTo.push([s.endpoint, msg]); return answer; } });
let t = await W.tick(opt([['a1', 'UAL300', 40.75, -75.0, 9000, 300, 270]])); assert.equal(t.sent, 1); assert.equal(sentTo.length, 1); assert.equal(sentTo[0][1].title, 'UA 300 is in the air', 'already flying: the airport delays are beside the point'); assert.equal(sentTo[0][0], sub.endpoint);
t = await W.tick(opt([])); assert.equal(t.skipped, true, 'one run at a time'); S.m.delete('g:wl');
t = await W.tick(opt([['a1', 'UAL300', 40.9, -78, 34000, 450, 270]])); assert.equal(t.sent, 0); assert.equal(sentTo.length, 1); assert.ok(JSON.parse(S.m.get([...S.m.keys()].find((k) => k.startsWith('g:w:')))).fl[0].st.air); assert.deepEqual([...new Set(asked)], ['UAL300'], 'the flight is asked for by its callsign'); ok('tick: sends what changed, remembers what it said');
// looking for the flights: on the ground is not in the air, a feed that does not answer says nothing, a long list takes turns
{ const ws = (n, k = 1) => Array.from({ length: n }, (_, i) => ({ cs: Array.from({ length: k }, (_, j) => `UAL${i + 1}${j || ''}`) })), up = (cs, o) => ({ hex: 'a1b2c3', flight: cs, lat: 40, lon: -75, alt_baro: 9000, gs: 300, track: 90, seen_pos: 1, ...o }); let r = await W.find(ws(3), async (c) => (c === 'UAL1' ? { ok: true, now: Date.now(), a: up(c) } : c === 'UAL2' ? { ok: true, now: Date.now(), a: up(c, { alt_baro: 'ground' }) } : { ok: false, a: null })); assert.deepEqual([[...r.live.keys()], [...r.sure]], [['UAL1'], ['UAL1', 'UAL2']]);
  r = await W.find(ws(1, 2), async (c) => (c === 'UAL1' ? { ok: false } : { ok: true, now: Date.now(), a: up(c) })); assert.ok(r.sure.has('UAL1,UAL11') && r.live.get('UAL11'), 'found under its other callsign'); let n = 0; r = await W.find([...ws(500), ...ws(500)], async () => { n++; await new Promise((q) => setTimeout(q, 10)); return { ok: true, now: Date.now(), a: null }; }, 200); assert.ok(n > 0 && n < 40 && r.sure.size === n, 'what there is no time for waits'); /* (some 15 of the 1,000 on an idle computer, a few on a busy one) */ const sky = async () => new Map([['UAL1', ['a1b2c3', 'UAL1', 40, -75, 30000, 480, 90, 'B738', Date.now() - 120000]], ['UAL2', ['a1b2c4', 'UAL2', 40, -75, 30000, 480, 90, 'B738', Date.now() - 600000]]]); r = await W.find(ws(3), async () => { throw new Error('down'); }, 1000, sky); assert.equal(r.sure.size, 0, 'nothing is said of a flight that is not there'); assert.deepEqual([...r.live.keys()], ['UAL1'], 'the live map saw it two minutes ago'); assert.ok(r.live.get('UAL1')[3] > -74.7 && r.live.get('UAL1')[3] < -74.5, 'flown on since'); ok('looking for flights by name'); }
// through the endpoint itself the answer says nothing about anyone
S.m.delete('g:wl'); r = await call(alerts, { url: '/api/alerts?do=tick' }); assert.equal(r.status, 200); assert.deepEqual(Object.keys(r.json).sort(), ['ok', 'sent', 'subs']);
// the browser dropped the subscription: forgotten
S.m.delete('g:wl'); answer = 'gone'; const doc = JSON.parse(S.m.get([...S.m.keys()].find((k) => k.startsWith('g:w:')))); doc.fl[0].st = {}; S.m.set([...S.m.keys()].find((k) => k.startsWith('g:w:')), JSON.stringify(doc));
t = await W.tick(opt([['a1', 'UAL300', 40.9, -78, 34000, 450, 270]])); assert.equal(S.sets.get('g:ws').size, 0); assert.ok(![...S.m.keys()].some((k) => k.startsWith('g:w:'))); ok('a dropped subscription is forgotten');
// add two, remove one, unsubscribe
answer = 'ok'; r = await call(alerts, { method: 'POST', url: '/api/alerts?do=sub', body: { sub, add: [fl, { ...fl, code: 'DL5', o: 'JFK', d: 'LHR', t1: now0 + 7 * HOUR }], hello: false, k: 'abcdefghijklmnopqrstuv' } }); assert.equal(r.json.fl.length, 2);
r = await call(alerts, { method: 'POST', url: '/api/alerts?do=sub', body: { sub, del: [{ code: 'UA300', date: today }], hello: false } }); assert.deepEqual(r.json.fl, [{ code: 'DL5', date: today }]);
r = await call(alerts, { method: 'POST', url: '/api/alerts?do=unsub', body: { endpoint: sub.endpoint } }); assert.deepEqual(r.json.fl, []); assert.equal(S.sets.get('g:ws').size, 0); ok('add, remove one, unsubscribe');
r = await call(alerts, { url: '/api/alerts?do=sub' }); assert.equal(r.status, 405); r = await call(alerts, { method: 'POST', url: '/api/alerts?do=else', body: {} }); assert.equal(r.status, 400);
// nobody subscribed: a tick asks the store twice and nothing else
S.m.delete('g:wl'); const c0 = S.calls(), f0 = faaCalls; t = await W.tick({ ask: async () => { throw new Error('must not be asked'); } }); assert.equal(t.subs, 0); assert.equal(S.calls() - c0, 2); assert.equal(faaCalls, f0); ok('with nobody subscribed a tick costs two store calls and no feed walk');
S.close(); console.log('alerts: all good');
