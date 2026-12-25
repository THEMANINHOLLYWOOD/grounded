// The page side of live links (share.js), run against the real server functions with a stand-in store and a stand-in page.
// Needs jsdom, which the site itself does not use: JSDOM_FROM=/path/to/a/folder/with/jsdom node test/share.test.mjs
import assert from 'node:assert/strict'; import os from 'node:os';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { store as kvStore, call } from './mock.mjs';
const { JSDOM } = createRequire(process.env.JSDOM_FROM ? pathToFileURL(process.env.JSDOM_FROM + '/x.js') : import.meta.url)('jsdom');
const S = kvStore(), port = await S.listen();
process.env.KV_REST_API_URL = `http://127.0.0.1:${port}`; process.env.KV_REST_API_TOKEN = 'test-token';
const planApi = (await import('../api/plan.js')).default, alertsApi = (await import('../api/alerts.js')).default, nameApi = (await import('../api/name.js')).default, { pageOf } = await import('../mine.js');
const pushed = [];
const SLOW = Math.min(12, Math.max(1, os.loadavg()[0] / os.cpus().length)); // (a machine with more to do than it can gets that much longer)
const ok = (m) => console.log('ok  ' + m), wait = (ms) => new Promise((r) => setTimeout(r, ms > 100 ? ms * SLOW : ms)), until = async (f, ms = 6000 * SLOW) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await wait(20); };
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10), D1 = day(1), D2 = day(2);
const realFetch = globalThis.fetch, realInterval = globalThis.setInterval;
let FAA = { ATL: [{ k: 'stop', title: 'Ground stop for ATL', text: 'Flights to ATL are being held at their gates until 5:30 PM.' }], SFO: [{ k: 'dep', title: 'Departure delays at SFO', text: 'Departures from SFO are running 31 to 45 minutes late.' }] };
const posts = [];
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url); if (u.startsWith('http://127.0.0.1')) return realFetch(url, opt);
  const path = u.replace(/^https?:\/\/[^/]+/, '');
  const mk = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => JSON.parse(body) });
  if (path.startsWith('/api/plan')) { if (opt.method === 'POST') posts.push(JSON.parse(opt.body)); const r = await call(planApi, { method: opt.method || 'GET', url: path, body: opt.body ? JSON.parse(opt.body) : undefined }); return mk(r.status, r.text); }
  if (path.startsWith('/api/name')) { const r = await call(nameApi, { method: opt.method || 'GET', url: path, body: opt.body ? JSON.parse(opt.body) : undefined }); return mk(r.status, r.text); }
  if (u.startsWith('https://fcm.googleapis.com/')) { pushed.push({ u, h: opt.headers, n: opt.body ? opt.body.length : 0 }); return { ok: true, status: 201, text: async () => '' }; }
  if (path.startsWith('/api/alerts?do=key') || path.startsWith('/api/alerts?do=sub') || path.startsWith('/api/alerts?do=unsub')) { const r = await call(alertsApi, { method: opt.method || 'GET', url: path, body: opt.body ? JSON.parse(opt.body) : undefined }); return mk(r.status, r.text); }
  if (path.startsWith('/api/alerts?do=delays')) return mk(200, JSON.stringify({ t: Date.now(), ok: true, ap: FAA }));
  if (path.startsWith('/api/alerts?do=tick')) return mk(200, '{"ok":true}');
  throw new Error('unexpected fetch ' + u);
};
const AP = { SFO: { code: 'SFO', country: 'US', region: 'CA' }, EWR: { code: 'EWR', country: 'US', region: 'NJ' }, ATL: { code: 'ATL', country: 'US', region: 'GA' }, LIS: { code: 'LIS', country: 'PT', region: '' } };
const ROUTES = { UA1880: ['SFO', 'EWR'], DL5: ['SFO', 'ATL'], TP202: ['EWR', 'LIS'], AA100: ['EWR', 'ATL'] };
let shareN = 0;
// one browser: a page with the flight panel, the page's own functions as the real page has them, and share.js loaded into it
async function browser(path, saved = [], push = null) {
  const dom = new JSDOM(`<!doctype html><body><div id="flight" class="panel"><button id="flightX"></button><div class="k">Your flight</div><form id="flForm"><input id="flCode"><input id="flDate"><button id="flGo"></button></form><div class="flUp"><button id="flGroup"></button></div><div id="flNote"></div><div id="flOut"><div id="flStatus"></div><div id="flAct"><button id="flShare">share</button></div></div><ul id="flLog" hidden></ul></div></body>`, { url: 'https://grounded.inchipala.com' + path });
  const w = dom.window, timers = [];
  for (const k of ['window', 'document', 'location', 'history', 'navigator', 'localStorage']) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
  globalThis.matchMedia = () => ({ matches: false }); globalThis.requestAnimationFrame = (f) => setTimeout(f, 0); globalThis.setInterval = (fn) => { timers.push(fn); return 0; };
  const copied = []; Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  if (push) { w.PushManager = function () {}; w.Notification = push.N; globalThis.Notification = push.N; Object.defineProperty(w.navigator, 'serviceWorker', { value: push.sw, configurable: true }); } else delete globalThis.Notification;
  w.localStorage.setItem('grounded.flights', JSON.stringify(saved));
  const $ = (id) => w.document.getElementById(id), esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const store = { get: (k) => w.localStorage.getItem(k) || '', set: (k, v) => w.localStorage.setItem(k, v) };
  const LOG = { list: [], shared: false, ver: 0 }, JR = { on: false }, FV = {}, SH = {}; let renders = 0;
  const entryResolve = async (q) => { const r = ROUTES[q.code]; if (!r) return null; const o = q.o || r[0], d = q.d || r[1], t0 = Date.parse(q.date + 'T18:00:00Z');
    return { code: q.code, date: q.date, t: q.t | 0, f: { code: q.code, cs: q.code }, route: { o: AP[o], d: AP[d], tods: [1] }, src: q.src || 'schedule', o, d, plan: { t0, t1: t0 + 5 * 3600000 } }; };
  const logSave = () => { if (SH.save && SH.save()) return; if (!LOG.shared) store.set('grounded.flights', JSON.stringify(LOG.list.map(({ code, date, o, d, t }) => ({ code, date, o, d, t })))); };
  const logRender = () => { renders++; let html = '', prevT = null; LOG.list.slice().sort((a, b) => (a.t | 0) - (b.t | 0)).forEach((e) => { if (SH.who && (prevT == null || (e.t | 0) !== prevT)) html += SH.who(e.t | 0); prevT = e.t | 0; html += `<li>${e.code}</li>`; }); $('flLog').innerHTML = html; };
  const logLoad = async () => { const a = JSON.parse(store.get('grounded.flights') || '[]'), list = []; for (const q of a) { const e = await entryResolve({ ...q, src: 'saved' }); if (e) list.push(e); } LOG.list = list; LOG.shared = false; LOG.ver++; logRender(); };
  const flUrl = () => { if (SH.url && SH.url()) return; w.history.replaceState(null, '', JR.on && JR.f ? `/f/${JR.f.code}/${JR.date}` : '/'); };
  const flOpen = async (code, date, hint, opt = {}) => { const e = await entryResolve({ code, date, o: hint && hint.o, d: hint && hint.d, src: hint && hint.src, t: opt.t ?? 0 }); if (!e) return false;
    Object.assign(JR, { on: true, f: e.f, e, date: e.date, t: e.t, route: e.route, pts: [1], t0: e.plan.t0, t1: e.plan.t1, live: null, gone: false, seenAt: 0, polled: 0, delay: 0 });
    if (opt.keep !== false) { const i = LOG.list.findIndex((q) => q.code === e.code && q.date === e.date && (q.t | 0) === (e.t | 0)); if (i >= 0) LOG.list[i] = e; else LOG.list.push(e); LOG.ver++; logSave(); } flUrl(); logRender(); return true; };
  const flClose = async () => { if (SH.close) SH.close(); JR.on = false; if (LOG.shared) await logLoad(); else logRender(); };
  const remove = (code) => { const i = LOG.list.findIndex((e) => e.code === code); LOG.list.splice(i, 1); LOG.ver++; logSave(); logRender(); };
  const m = await import('../share.js?b=' + (++shareN)), OWN = { M: null, load: async () => OWN.M || (OWN.M = await import('../me.js?b=' + shareN)) }; await OWN.load(); // (the page's own flights and names, me.js, as the real one)
  const flLink = () => { const q = { code: JR.f.code, date: JR.date, o: JR.route.o.code, d: JR.route.d.code }, name = OWN.M.linkOf(q); return { q, name, path: name ? '/' + name : pageOf(q) }; };
  m.default({ $, esc, store, LOG, JR, FV, SH, OWN, flLink, flTitle: () => JR.f.code, toast: () => {}, coarse: false, flOpen, flToggle: () => {}, flUrl, entryResolve, logLoad, logRender, spacedCode: (c) => c.replace(/^([A-Z0-9]{2,3}?)(\d)/, '$1 $2'), fmtSpan: (ms) => Math.round(ms / 60000) + ' m', shareFlight: async () => 'copied', offMin: () => -300 });
  const click = async (sel, n = 60) => { const el = w.document.querySelector(sel); assert.ok(el, 'no ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await wait(n); };
  return { w, $, LOG, JR, SH, OWN, store, copied, timers, flOpen, flClose, remove, logLoad, click, st: () => w.__share.state(), poll: () => w.__share.poll(), path: () => w.location.pathname, body: () => w.document.body.className, use() { for (const k of ['window', 'document', 'location', 'history', 'navigator', 'localStorage']) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true }); return this; } };
}
const server = async (k) => (await call(planApi, { url: '/api/plan?k=' + k })).json;

// ---- a flight has a link of its own at once; typed over it is called anything that is free, and so is the person's page
{ const F = await browser('/', []); await F.flOpen('UA1880', D1); F.SH.sheet(); const field = () => F.$('shIn'), type = async (v) => { const was = F.$('shHint').textContent; field().value = v; field().dispatchEvent(new F.w.Event('input', { bubbles: true })); await until(() => F.$('shHint').textContent !== was); }, said = () => F.$('shHint').textContent, names = () => [...S.m.keys()].filter((k) => k.startsWith('g:n:')).sort(), first = field().value;
  assert.equal('/' + first, pageOf({ code: 'UA1880', date: D1, o: 'SFO', d: 'EWR' })); assert.match(first, /^ua1880-[a-z]{3}\d+/); await F.click('#shBox [data-a="give"]'); assert.deepEqual(F.copied, ['https://grounded.inchipala.com/' + first]); assert.deepEqual(names(), [], 'nothing had to be made for it');
  await type('Delta'); assert.ok(F.$('shHint').classList.contains('no'), said()); assert.match(said(), /airline/i); const tries = [...F.w.document.querySelectorAll('#shHint [data-a="try"]')].map((b) => b.dataset.n); assert.ok(tries.length >= 2, 'a few that are free'); await F.click('#shBox [data-a="give"]', 250); assert.equal(F.copied.length, 1, 'a name that is not theirs is not sent'); assert.deepEqual(names(), []);
  await type('Newark run'); assert.match(said(), /newark-run is free/); await F.click('#shBox [data-a="give"]', 300); assert.equal(F.copied.at(-1), 'https://grounded.inchipala.com/newark-run'); assert.deepEqual(names(), ['g:n:newark-run']); assert.equal(field().value, 'newark-run'); assert.match(said(), /Copied/);
  const got = (await call(nameApi, { url: '/api/name?n=newark-run' })).json; assert.deepEqual([got.k, got.fl[0].code, got.fl[0].date, got.over], ['l', 'UA1880', D1, false]);
  await F.click('#shBox [data-a="which"][data-w="me"]'); assert.equal(field().value, ''); assert.match(said(), /One link to all your flights/); await F.click('#shBox [data-a="give"]'); assert.match(said(), /Type the name you want/); await type('newark-run'); assert.ok(F.$('shHint').classList.contains('no'), 'a flight has it'); await type('ana'); await F.click('#shBox [data-a="give"]', 300); assert.equal(F.copied.at(-1), 'https://grounded.inchipala.com/ana');
  const page = (await call(nameApi, { url: '/api/name?n=ana' })).json; assert.equal(page.k, 'p'); assert.deepEqual(page.fl.map((q) => q.code), ['UA1880'], 'the flight is on it'); assert.ok(!JSON.stringify(page).includes(JSON.parse(F.store.get('grounded.me')).k), 'the key stays in the browser');
  F.SH.sheet(); F.SH.sheet(); assert.equal(field().value, 'newark-run', 'the next time it is there'); assert.match(said(), /It ends a day after the flight/); for (const k of [...S.m.keys()]) if (/^g:n/.test(k)) S.m.delete(k); ok('a flight\u2019s own link, named by typing over it; the page of a person; a taken name says why'); }

// ---- the owner makes a live link from one flight
const A = await browser('/', [{ code: 'AA100', date: D2, o: 'EWR', d: 'ATL', t: 0 }]); await A.logLoad();
assert.equal(A.st().on, false); assert.equal(A.$('shBox').hidden, true); assert.equal(A.$('plHead').hidden, true);
await A.flOpen('UA1880', D1); assert.equal(A.LOG.list.length, 2); assert.equal(A.path(), `/f/UA1880/${D1}`);
A.SH.sheet(); assert.equal(A.$('shBox').hidden, false); assert.match(A.st().sheet, /^This flight ?My page/); assert.ok(!A.w.document.querySelector('#shBox .shSw, #shBox [data-a="make"]'), 'one link and one button, the rest only on a tap'); await A.click('#shBox [data-a="more"]'); assert.match(A.st().sheet, /All 2 flights.*A group trip.*A private link/);
await A.click('#shBox [data-a="make"][data-w="one"]', 250); await until(() => A.st().on); A.$('plTitle').value = 'Newark run'; A.$('plTitle').dispatchEvent(new A.w.Event('change', { bubbles: true })); await until(() => A.st().title === 'Newark run'); await wait(400);
let a = A.st(); assert.equal(a.on, true); assert.equal(a.role, 'o'); assert.deepEqual(a.links.sort(), ['edit', 'own', 'view']); assert.equal(a.title, 'Newark run');
assert.deepEqual(a.fl, [{ code: 'UA1880', date: D1, o: 'SFO', d: 'EWR', t: 0 }]); assert.deepEqual(a.acc, { view: true, edit: false, pub: false });
const rec = Object.values(JSON.parse(A.store.get('grounded.plans')))[0], OWN = rec.k, VIEW = rec.view; assert.equal(rec.role, 'o'); assert.notEqual(OWN, VIEW);
assert.equal(A.path(), '/t/' + VIEW, 'the address shows the view link, never the owner link'); assert.ok(!A.w.document.body.innerHTML.includes(OWN), 'the owner link is not written into the page');
assert.deepEqual(A.copied, [`https://grounded.inchipala.com/t/${VIEW}`]); assert.match(a.msg, /copied/i); assert.equal(A.LOG.shared, true); assert.equal(A.LOG.list.length, 1);
assert.equal(JSON.parse(A.store.get('grounded.flights')).length, 2, 'the flights kept on this device are untouched'); assert.match(a.head, /Newark run \| You own this, anyone with the link can view/); assert.ok(!A.w.document.querySelector('#shBox .shSw'), 'the switches wait behind Settings'); assert.equal(A.body(), 'pl');
ok('owner: one flight becomes a private live link; the address and the clipboard carry the view link only');

// ---- the owner adds a second flight, on a second traveller
await A.flOpen('DL5', D1, null, { t: 1 }); await wait(500); a = A.st(); assert.equal(a.fl.length, 2); assert.equal((await server(VIEW)).plan.fl.length, 2); assert.equal(A.path(), '/t/' + VIEW);
assert.equal(JSON.parse(A.store.get('grounded.flights')).length, 2); ok('owner: a flight looked up in the plan joins the plan, not the device list');

// ---- someone opens the view link in another browser
const B = await browser('/t/' + VIEW); assert.equal(await B.SH.boot(), true); let b = B.st();
assert.equal(b.role, 'v'); assert.deepEqual(b.links, ['view']); assert.equal(b.fl.length, 2); assert.equal(B.LOG.list.length, 2); assert.equal(B.body(), 'pl plv'); assert.equal(B.JR.on, true); assert.match(b.head, /Newark run \| View only/);
assert.equal(B.$('plTitle').readOnly, true); assert.ok(!B.store.get('grounded.plans').includes(OWN));
B.SH.sheet(); assert.match(B.st().sheet, /View only/); assert.ok(!B.w.document.querySelector('#shBox .shSw'), 'no switches for a viewer'); B.SH.sheet();
const before = posts.length; await B.flOpen('TP202', D2); await wait(500); assert.equal(B.LOG.list.length, 2, 'put back'); assert.equal(posts.length, before, 'a viewer sends nothing'); assert.match(B.$('flNote').textContent, /view only/);
assert.equal((await server(VIEW)).plan.fl.length, 2); ok('viewer: sees both flights live, cannot change anything, never holds the owner link');

// ---- the owner switches the edit link on and reads it
A.use(); A.SH.sheet(); A.SH.sheet(); if (A.$('shBox').hidden) A.SH.sheet(); await A.click('#shBox [data-a="more"]');
await A.click('#shBox [data-key="edit"]', 250); await until(() => A.st().acc.edit === true && /edit link works/i.test(A.st().msg)); a = A.st(); assert.equal(a.acc.edit, true); assert.match(a.msg, /edit link works/i);
await A.click('#shBox [data-a="copy"][data-l="edit"]'); const EDIT = A.copied.at(-1).split('/t/')[1]; assert.ok(EDIT && EDIT !== VIEW && EDIT !== OWN);
ok('owner: switches the edit link on');

// ---- a co-planner opens the edit link
const C = await browser('/t/' + EDIT); assert.equal(await C.SH.boot(), true); let c = C.st(); assert.equal(c.role, 'e'); assert.deepEqual(c.links.sort(), ['edit', 'view']); assert.equal(C.body(), 'pl');
assert.equal(C.path(), '/t/' + VIEW, 'the address falls back to the view link, so a screenshot or a copied address gives away no edit rights');
await C.flOpen('TP202', D2, null, { t: 1 }); await wait(500); assert.equal((await server(VIEW)).plan.fl.length, 3);
C.remove('DL5'); await wait(500); let sv = await server(VIEW); assert.deepEqual(sv.plan.fl.map((q) => q.code).sort(), ['TP202', 'UA1880']);
assert.match(C.$('flLog').innerHTML, /data-a="who"/); await C.click('#flLog [data-a="who"][data-t="1"]'); const inp = C.w.document.querySelector('#flLog li.who input'); inp.value = 'Maya'; inp.dispatchEvent(new C.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(300);
sv = await server(VIEW); assert.equal(sv.plan.names[1], 'Maya'); assert.match(C.$('flLog').innerHTML, />Maya</);
C.SH.sheet(); assert.ok(!C.w.document.querySelector('#shBox .shSw'), 'an editor cannot change who has access'); assert.ok(!C.w.document.querySelector('#shBox [data-a="delete"]'));
const C2 = await browser('/t/' + VIEW); C2.store.set('grounded.plans', C.store.get('grounded.plans')); assert.equal(await C2.SH.boot(), true); assert.equal(C2.st().role, 'e', 'the same browser keeps its edit rights when it comes back by the view link');
ok('editor: adds, removes, names a traveller; cannot share wider or delete; the address never carries the edit link');

// ---- everyone else sees the change without reloading
B.use(); await B.poll(); b = B.st(); assert.deepEqual(b.fl.map((q) => q.code).sort(), ['TP202', 'UA1880']); assert.equal(b.names[1], 'Maya'); assert.equal(B.LOG.list.length, 2);
A.use(); await A.poll(); assert.equal(A.st().fl.length, 2); ok('viewer and owner: the plan updates in place');

// ---- late and held: the lines under the status
await A.flOpen('UA1880', D1, { o: 'SFO', d: 'EWR' }, { keep: false }); Object.assign(A.JR, { t0: Date.now() - 50 * 60000, t1: Date.now() + 4 * 3600000, polled: Date.now() });
A.timers.forEach((f) => f()); await wait(80); A.timers.forEach((f) => f()); assert.match(A.st().delay, /Departures from SFO are running 31 to 45 minutes late/);
Object.assign(A.JR, { live: { lat: 1 }, seenAt: Date.now(), delay: 42 * 60000 }); A.timers.forEach((f) => f()); assert.match(A.st().delay, /Running late: about 42 m behind its usual time/); assert.ok(!/Departures from SFO/.test(A.st().delay), 'once it is flying, the departure delay no longer matters');
Object.assign(A.JR, { delay: 3 * 60000 }); A.timers.forEach((f) => f()); assert.equal(A.st().delay, ''); ok('delays: late against its usual time, and FAA holds at its airports');

// ---- alerts: a browser that cannot do them says so and switches nothing on
assert.equal(A.st().push, false); await A.click('#flBell'); assert.match(A.$('flAlert').textContent, /cannot show alerts/); assert.deepEqual(A.st().alerts.fl, []); ok('alerts: no support, no pretending');

// ---- the owner makes it public, then switches the link off
await A.click('#shBox [data-key="pub"]', 250); await until(() => A.st().acc.pub === true); assert.equal(A.st().acc.pub, true); assert.match(A.st().head, /public/);
await A.click('#shBox [data-key="view"]', 250); await until(() => A.st().acc.view === false); a = A.st(); assert.equal(a.acc.view, false); assert.equal(a.acc.pub, false, 'off means not public either'); assert.match(a.head, /link switched off/);
B.use(); await B.poll(); assert.equal(B.st().on, true, 'one miss is not enough'); await B.poll(); b = B.st(); assert.equal(b.on, false); assert.match(B.$('flNote').textContent, /no longer shared/); assert.equal(B.path(), `/f/UA1880/${D1}`); assert.equal(B.LOG.shared, false); assert.equal(B.store.get('grounded.plans'), '{}');
A.use(); await A.poll(); assert.equal(A.st().on, true, 'the owner still has it'); await A.click('#shBox [data-key="view"]', 250); await until(() => A.st().acc.view === true); assert.equal(A.st().acc.view, true);
ok('owner: public on and off, link off shuts viewers out and back on lets them in');

// ---- new links: the old ones die
await A.click('#shBox [data-a="reset"]'); assert.match(A.st().sheet, /Make new links\?/); await A.click('#shBox [data-a="cancel"]'); assert.ok(!/Make new links\?/.test(A.st().sheet));
await A.click('#shBox [data-a="reset"]'); await A.click('#shBox [data-a="reset2"]', 250); const VIEW2 = Object.values(JSON.parse(A.store.get('grounded.plans')))[0].view; assert.notEqual(VIEW2, VIEW); assert.equal(A.path(), '/t/' + VIEW2);
assert.equal((await call(planApi, { url: '/api/plan?k=' + VIEW })).status, 404); assert.equal((await call(planApi, { url: '/api/plan?k=' + EDIT })).status, 404); assert.equal((await server(VIEW2)).role, 'v');
C.use(); await C.poll(); await C.poll(); assert.equal(C.st().on, false); ok('owner: reset makes new links and the old view and edit links stop working');

// ---- closing a plan brings back the flights kept on this device; the plan stays listed to reopen
A.use(); await A.flClose(); assert.equal(A.st().on, false); assert.equal(A.path(), '/'); assert.equal(A.LOG.shared, false); assert.deepEqual(A.LOG.list.map((e) => e.code).sort(), ['AA100', 'UA1880']); assert.equal(A.body(), '');
await wait(20); assert.equal(A.$('plList').hidden, false); assert.match(A.$('plList').textContent, /Newark run/); assert.match(A.$('plList').textContent, /yours/);
await A.click('#plList [data-a="plan"]', 300); assert.equal(A.st().on, true); assert.equal(A.st().role, 'o'); assert.equal(A.$('plList').hidden, true); ok('owner: close and reopen from the list of live links');

// ---- delete: gone for everyone
A.SH.sheet(); if (A.$('shBox').hidden) A.SH.sheet(); await A.click('#shBox [data-a="more"]'); await A.click('#shBox [data-a="delete"]'); assert.match(A.st().sheet, /Delete this plan for everyone\?/); await A.click('#shBox [data-a="delete2"]', 300);
assert.equal(A.st().on, false); assert.equal(A.store.get('grounded.plans'), '{}'); assert.equal((await call(planApi, { url: '/api/plan?k=' + VIEW2 })).status, 404); assert.equal((await call(planApi, { url: '/api/plan?k=' + OWN })).status, 404); assert.match(A.$('flNote').textContent, /deleted/);
assert.deepEqual(A.LOG.list.map((e) => e.code).sort(), ['AA100', 'UA1880']); ok('owner: delete removes the plan and every link to it');

// ---- a whole trip at once, and a dead link
await A.flOpen('UA1880', D1); A.SH.sheet(); if (A.$('shBox').hidden) A.SH.sheet(); await A.click('#shBox [data-a="more"]'); await A.click('#shBox [data-a="make"][data-w="all"]', 300); assert.equal(A.st().fl.length, 2); assert.equal(A.LOG.list.length, 2);
const D = await browser('/t/' + 'Z'.repeat(22)); assert.equal(await D.SH.boot(), false); assert.match(D.$('flNote').textContent, /no longer shared/); assert.equal(D.st().on, false);
ok('all flights become one plan; a dead link says so and shows nothing');
// ---- alerts, in a browser that can do them: nothing is asked or sent until the button is tapped
{ const { createECDH, randomBytes } = await import('node:crypto'); const ec = createECDH('prime256v1'); ec.generateKeys();
  const subJson = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123', keys: { p256dh: ec.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
  let asked = 0, answer = 'denied', current = null, registered = [], keyGiven = null;
  const N = { permission: 'default', requestPermission: async () => { asked++; N.permission = answer; return answer; } };
  const reg = { pushManager: { getSubscription: async () => current, subscribe: async (o) => { keyGiven = o; current = { toJSON: () => subJson, endpoint: subJson.endpoint }; return current; } } };
  const sw = { register: async (u) => { registered.push(u); return reg; }, ready: Promise.resolve(reg) };
  const E = await browser('/', [], { N, sw }); await E.flOpen('UA1880', D1); assert.equal(E.st().push, true); assert.equal(asked, 0); assert.equal(registered.length, 0, 'nothing is registered before a tap');
  await E.click('#flBell', 150); assert.equal(asked, 1); assert.match(E.$('flAlert').textContent, /Nothing was switched on/); assert.deepEqual(E.st().alerts.fl, []); assert.equal(current, null);
  N.permission = 'default'; answer = 'granted'; await E.click('#flBell', 400); await until(() => keyGiven); assert.equal(asked, 2); assert.deepEqual(registered, ['/sw.js']); assert.equal(keyGiven.userVisibleOnly, true); assert.equal(keyGiven.applicationServerKey.length, 65);
  assert.deepEqual(E.st().alerts.fl, [{ code: 'UA1880', date: D1 }]); assert.match(E.$('flAlert').textContent, /Alerts are on/); assert.equal(E.$('flBell').textContent, 'alerts on'); assert.equal(pushed.length, 1, 'a first alert says they are on'); assert.match(pushed[0].h.Authorization || pushed[0].h.authorization, /^vapid /);
  assert.equal(S.sets.get('g:ws').size, 1);
  // in a plan, every flight of the plan is watched, and the alert opens the plan
  E.SH.sheet(); await E.click('#shBox [data-a="more"]'); await E.click('#shBox [data-a="make"][data-w="one"]', 300); await E.flOpen('DL5', D1, null, { t: 1 }); await wait(600); assert.equal(E.st().fl.length, 2);
  await E.click('#flBell', 300); assert.match(E.$('flAlert').textContent, /Alerts are on/); assert.deepEqual(E.st().alerts.fl.map((q) => q.code).sort(), ['DL5', 'UA1880']); assert.equal(E.st().alerts.pid, E.st().id);
  const subRec = [...S.m.entries()].find(([k, v]) => k.startsWith('g:w') && String(v).includes('fcm.googleapis.com')); assert.ok(subRec, 'the subscription is stored'); assert.match(subRec[1], new RegExp('/t/' + Object.values(JSON.parse(E.store.get('grounded.plans')))[0].view));
  await E.flOpen('TP202', D2, null, { t: 0 }); await wait(900); assert.deepEqual(E.st().alerts.fl.map((q) => q.code).sort(), ['DL5', 'TP202', 'UA1880'], 'a flight added to the plan is watched too');
  await E.flOpen('DL5', D1, { o: 'SFO', d: 'ATL' }, { t: 1, keep: false }); await E.click('#flBell', 300); assert.match(E.$('flAlert').textContent, /Alerts are off/); assert.deepEqual(E.st().alerts.fl, []); assert.equal(E.$('flBell').textContent, 'alerts');
  ok('alerts: asked only on a tap, a no switches nothing on, a yes watches the flight (or the whole plan), off forgets them'); }
// ---- a group trip: made empty, joined by the invite link, each person's flight under their own name
{ const G = await browser('/', []); G.$('flGroup').click(); await wait(60); const set = (n, v) => { G.w.document.querySelector(`#grpBox [name=${n}]`).value = v; }; set('title', 'Lisbon in May'); set('who', 'Ana'); G.w.document.querySelector('#grpBox form').dispatchEvent(new G.w.Event('submit', { bubbles: true, cancelable: true })); await wait(400);
  assert.equal(G.st().grp, true); assert.equal(G.st().me, 0); assert.equal(G.$('shBox').hidden, false, 'what comes next is asking people along'); assert.match(G.st().sheet, /Copy the invite link/); assert.ok(!G.w.document.querySelector('#shBox .shSw')); assert.deepEqual(G.st().names, ['Ana']); const own = Object.values(JSON.parse(G.store.get('grounded.plans')))[0].k, inv = (await server(own)).links.edit; assert.ok(inv); await G.click('#shBox [data-a="invite"]'); assert.equal(G.copied.at(-1), 'https://grounded.inchipala.com/t/' + inv);
  const H = await browser('/t/' + inv); assert.equal(await H.SH.boot(), true); assert.equal(H.st().me, null); H.w.document.querySelector('#grpBox [name=who]').value = 'Sam'; H.w.document.querySelector('#grpBox form').dispatchEvent(new H.w.Event('submit', { bubbles: true, cancelable: true })); await wait(400);
  assert.equal(H.st().me, 1); await H.flOpen('DL5', D1, null, { t: 1 }); await wait(500); const g = (await server(inv)).plan; assert.deepEqual(g.names, ['Ana', 'Sam']); assert.deepEqual(g.fl.map((q) => [q.code, q.t]), [['DL5', 1]]);
  ok('group trip: started empty, joined by link, the flight sits under the person who added it'); }
globalThis.setInterval = realInterval; S.close(); console.log('PASS share'); process.exit(0);
