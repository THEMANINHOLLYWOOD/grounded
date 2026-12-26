// Alerts for a flight someone asked to be told about. A browser subscribes (Web Push) and names its flights; every few minutes
// tick() asks where each one is and looks at the FAA's airport status, and sends what changed: a delay program at its airports, not in
// the air well after its usual departure, in the air (and how late), about half an hour from landing, landed.
// Times are the "usual" ones from the recordings, so a message says "usual time", never "scheduled"; and receivers do not hear every
// corner of the world, so "not seen in the air" is only ever said about a departure from the United States, where they do.
import { kv, kvOn } from './_kv.js';
import { goodSub, subId, vapid, signer, push } from './_push.js';
import { parseCode, validDate, airport, lookup, kmBetween, spaced } from './_flight.js';
import { askFi } from './_src.js';
import { row } from './_sky.js';
import { known } from './live.js';
import { ahead } from '../packed.js';
import { tell } from './_tally.js';

const MIN = 60000, HOUR = 3600000, ABOUT = 'https://grounded.inchipala.com';
const kDoc = (id) => 'g:w:' + id, SET = 'g:ws', MAX_FL = 60, MAX_SUBS = 20000;
const CS = /^[A-Z]{3}\d[0-9A-Z]{0,4}$/;
const covered = (a) => !!a && ((a.lat > 23 && a.lat < 50.5 && a.lon > -128 && a.lon < -64) || (a.lat > 51 && (a.lon < -129 || a.lon > 170)) || (a.lat > 17 && a.lat < 24.5 && a.lon > -162.5 && a.lon < -153));
// a clock time where the plane lands: the offset from UTC there was worked out by the browser that subscribed
const clock = (ms, off) => { const d = new Date(ms + (off | 0) * MIN), h = d.getUTCHours(), m = d.getUTCMinutes(); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const mins = (n) => { n = Math.round(n); return n < 60 ? `${n} min` : `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, '0')} min`; };

// ---- the FAA's airport status (free, no key): which airports are holding or delaying flights right now
const tag = (s, t) => { const m = s.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)); return m ? m[1].replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : ''; };
const why = (s) => { const w = s.replace(/^([A-Za-z]+)\s*:\s*/, (_, c) => (({ WX: 'weather, ', VOL: 'volume, ', RWY: 'runway, ', STAFF: 'staffing, ', EQ: 'equipment, ' })[c.toUpperCase()] || '')).toLowerCase().replace(/[^a-z0-9 ,/().-]/g, ' ').replace(/\s+/g, ' ').trim(); return w ? ': ' + w : ''; };
const AP = /^[A-Z0-9]{3,4}$/;
export function parseFaa(xml) {
  const out = {}, add = (ap, x) => { if (AP.test(ap)) (out[ap] = out[ap] || []).push(x); };
  const each = (name, fn) => { for (const m of String(xml || '').matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g'))) fn(m[1]); };
  each('Program', (s) => { const ap = tag(s, 'ARPT'), end = tag(s, 'End_Time'); add(ap, { k: 'stop', title: `Ground stop for ${ap}`, text: `Flights to ${ap} are being held at their gates${end ? ' until ' + end : ''}${why(tag(s, 'Reason'))}.` }); });
  each('Ground_Delay', (s) => { const ap = tag(s, 'ARPT'), avg = tag(s, 'Avg'); add(ap, { k: 'gdp', title: `Delays into ${ap}`, text: `Flights to ${ap} are being held on the ground${avg ? ', ' + avg + ' on average' : ''}${why(tag(s, 'Reason'))}.` }); });
  each('Delay', (s) => { const ap = tag(s, 'ARPT'), r = why(tag(s, 'Reason'));
    for (const m of s.matchAll(/<Arrival_Departure\s+Type="(\w+)"\s*>([\s\S]*?)<\/Arrival_Departure>/g)) { const dep = /^dep/i.test(m[1]), lo = tag(m[2], 'Min'), hi = tag(m[2], 'Max'), span = lo && hi && lo !== hi ? `${lo} to ${hi}` : hi || lo;
      add(ap, { k: dep ? 'dep' : 'arr', title: dep ? `Departure delays at ${ap}` : `Arrival delays at ${ap}`, text: `${dep ? 'Departures from' : 'Arrivals into'} ${ap} are running${span ? ' ' + span : ''} late${r}.` }); } });
  return out;
}
let FAA = null;
export async function delays() {
  const now = Date.now(); if (FAA && now - FAA.t < 90000) return FAA;
  if (kvOn()) { try { const [raw] = await kv([['GET', 'g:faa']]); const c = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : null; if (c && now - c.t < 120000) return (FAA = c); } catch { /* ask the FAA */ } }
  try {
    const r = await fetch('https://nasstatus.faa.gov/api/airport-status-information', { headers: { accept: 'application/xml', 'user-agent': 'grounded-viewer (non-commercial)' }, signal: AbortSignal.timeout(7000) });
    if (!r.ok) throw new Error('faa ' + r.status);
    const xml = await r.text(); if (!/AIRPORT_STATUS_INFORMATION/i.test(xml)) throw new Error('faa shape');
    FAA = { t: now, ok: true, ap: parseFaa(xml) };
    if (kvOn()) kv([['SET', 'g:faa', JSON.stringify(FAA), 'EX', '600']]).catch(() => {});
  } catch { FAA = FAA && now - FAA.t < 20 * MIN ? FAA : { t: now, ok: false, ap: {} }; }
  return FAA;
}

// ---- a subscription's flights
export function cleanWatch(q, link) {
  if (!q || typeof q !== 'object') return null;
  const f = parseCode(String(q.code || '').slice(0, 40)), date = validDate(String(q.date || '')), o = airport(q.o), d = airport(q.d), now = Date.now(); if (!f || !date || !o || !d || o.code === d.code) return null;
  const t0 = Math.round(+q.t0), t1 = Math.round(+q.t1); if (!(t0 > now - 36 * HOUR && t0 < now + 400 * 86400000 && t1 > t0 + 10 * MIN && t1 < t0 + 24 * HOUR) || t1 < now - 6 * HOUR) return null;
  const cs = new Set(); if (f.cs) cs.add(f.cs); const as = lookup(f).as; if (as) cs.add(as); if (CS.test(String(q.as || ''))) cs.add(q.as); if (!cs.size) return null;
  const zd = Math.max(-720, Math.min(840, Math.round(+q.zd) || 0));
  const url = link && /^[A-Za-z0-9_-]{16,40}$/.test(link) ? '/t/' + link : `/f/${f.code}/${date}?r=${o.code}-${d.code}`;
  return { code: f.code, date, o: o.code, d: d.code, t0, t1, zd, sch: q.sch === true, cs: [...cs].slice(0, 3), url, st: {} };
}
const sameW = (a, b) => a.code === b.code && a.date === b.date;

export async function subscribe(body) {
  const sub = goodSub(body && body.sub); if (!sub) return { error: 'bad' };
  const id = subId(sub), [raw, n] = await kv([['GET', kDoc(id)], ['SCARD', SET]]);
  let doc = null; try { doc = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : null; } catch { doc = null; }
  if (!doc && (n | 0) >= MAX_SUBS) return { error: 'full' };
  doc = { s: sub, fl: doc && Array.isArray(doc.fl) ? doc.fl : [] }; const fresh = [];
  for (const q of Array.isArray(body.del) ? body.del.slice(0, MAX_FL) : []) { const i = doc.fl.findIndex((x) => x.code === String(q && q.code) && x.date === String(q && q.date)); if (i >= 0) doc.fl.splice(i, 1); }
  for (const q of Array.isArray(body.add) ? body.add.slice(0, MAX_FL) : []) { const w = cleanWatch(q, body.k); if (!w) continue; const i = doc.fl.findIndex((x) => sameW(x, w)); if (i >= 0) { w.st = doc.fl[i].st || {}; doc.fl[i] = w; } else if (doc.fl.length < MAX_FL) { doc.fl.push(w); fresh.push(w); } }
  if (!doc.fl.length) { await kv([['DEL', kDoc(id)], ['SREM', SET, id]]); return { ok: true, fl: [] }; }
  await save(id, doc);
  if (fresh.length && body.hello !== false) { // a first message, so the person knows it works
    try { const k = await vapid(), w = fresh[0], more = fresh.length - 1; await push(sub, { title: `Alerts are on for ${spaced(w.code)}${more ? ` and ${more} more` : ''}`, body: 'You will hear if it is held up, when it takes off, and when it is about to land.', tag: 'hello', url: w.url }, signer(k), ABOUT, 600); } catch { /* the first alert will say */ }
  }
  return { ok: true, fl: doc.fl.map((w) => ({ code: w.code, date: w.date })) };
}
export async function unsubscribe(body) {
  const ep = body && typeof body.endpoint === 'string' ? body.endpoint : body && body.sub && body.sub.endpoint; if (typeof ep !== 'string' || ep.length > 1000) return { error: 'bad' };
  const id = subId({ endpoint: ep }); await kv([['DEL', kDoc(id)], ['SREM', SET, id]]); return { ok: true, fl: [] };
}
const save = (id, doc) => { const last = Math.max(...doc.fl.map((w) => w.t1)), ex = Math.max(86400, Math.round((last - Date.now()) / 1000) + 12 * 3600); return kv([['SET', kDoc(id), JSON.stringify(doc), 'EX', String(ex)], ['SADD', SET, id]]); };

// ---- what to say about one flight now. Changes w.st; returns the messages to send.
export function step(w, ctx) {
  const st = w.st || (w.st = {}), out = [], { now } = ctx, name = spaced(w.code), dep = airport(w.o), arr = airport(w.d); if (st.done || !dep || !arr) return out;
  const say = (title, body) => out.push({ title, body, tag: `${w.code}-${w.date}`, url: w.url });
  if (now > w.t1 + 6 * HOUR) { st.done = 1; return out; }
  const row = now > w.t0 - 75 * MIN && now < w.t1 + 5 * HOUR ? w.cs.map((c) => ctx.live.get(c)).find(Boolean) : null;
  // the airports: a hold or a delay program that bears on this flight, told once each (not once it is already flying)
  if (!st.air && !row && ctx.faa && now > w.t0 - 4 * HOUR && now < w.t0 + 5 * HOUR) {
    const told = st.f || (st.f = []);
    for (const [ap, kinds] of [[w.o, ['dep']], [w.d, ['stop', 'gdp']]]) for (const it of (ctx.faa[ap] || [])) { const key = it.k + ':' + ap; if (!kinds.includes(it.k) || told.includes(key)) continue; told.push(key); say(`${name}: ${it.title.toLowerCase().replace(ap.toLowerCase(), ap)}`, it.text); }
  }
  if (row) {
    const [, , lat, lon, alt, gs] = row, left = kmBetween([lat, lon], [arr.lat, arr.lon]), eta = now + (left / (Math.max(gs, 200) * 1.852 / 60) + 6) * MIN;
    if (!st.air) { st.air = now;
      const gone = kmBetween([dep.lat, dep.lon], [lat, lon]) / 12.5, late = Math.round((now - gone * MIN - w.t0) / MIN), how = !w.sch ? '' : late > 15 ? `It left about ${mins(late)} after its usual time. ` : late < -15 ? `It left about ${mins(-late)} ahead of its usual time. ` : 'It left on its usual time. ';
      if (left > 60) say(`${name} is in the air`, `${how}Landing at ${w.d} around ${clock(eta, w.zd)}.`); }
    st.last = [now, +lat.toFixed(2), +lon.toFixed(2), alt, gs]; st.miss = 0;
    if (!st.soon && left < 420 && eta - now <= 33 * MIN) { st.soon = 1; say(`${name} lands in about ${mins(Math.max(5, (eta - now) / MIN))}`, `Around ${clock(eta, w.zd)} at ${w.d}${arr.city ? ` (${arr.city})` : ''}.`); }
  } else if (st.air && ctx.liveOk) {
    const L = st.last; st.miss = (st.miss | 0) + 1;
    if (L && now - L[0] > 3 * MIN && kmBetween([L[1], L[2]], [arr.lat, arr.lon]) < 90 && L[3] < 14000) { st.done = 1; say(`${name} has landed`, `Down at ${w.d}${arr.city ? ` (${arr.city})` : ''} around ${clock(L[0] + 5 * MIN, w.zd)}.`); }
    else if (L && now - L[0] > 100 * MIN) st.done = 1; // lost beyond the receivers: nothing true to say
  } else if (!st.air && w.sch && ctx.liveOk && covered(dep)) {
    const late = (now - w.t0) / MIN;
    if (late >= 25 && late < 55 && !st.late) { st.late = 25; say(`${name} is not in the air yet`, `It is ${mins(late)} past its usual departure from ${w.o}, and it has not been seen taking off.`); }
    else if (late >= 60 && late < 180 && (st.late | 0) < 60) { st.late = 60; say(`${name} is running at least an hour late`, `Still not seen in the air, ${mins(late)} after its usual departure from ${w.o}.`); }
  }
  return out;
}

// ---- where the flights people asked about are right now, each asked for by its callsign, a question a second. When that gets no answer, the
// sky as the live map last had it may still know. What there is no time for in one run waits for the next (a long list is begun further
// on every time), and nothing is said about a flight nobody could look for
const same = (w) => w.cs.join(), ROUND = 30;
export async function find(ws, ask = askFi, ms = 42000, sky = known) {
  let map = null; const live = new Map(), sure = new Set(), all = [...new Map(ws.map((w) => [same(w), w.cs])).values()], end = Date.now() + ms, from = all.length > ROUND ? Math.floor(Date.now() / (3 * MIN)) * ROUND % all.length : 0;
  for (let i = 0; i < all.length && Date.now() < end; i++) { const cs = all[(from + i) % all.length]; let ok = true;
    for (const c of cs) { const r = await ask(c).catch(() => null), q = r && r.ok && r.a ? row(r.a, r.now) : null; if (q) { live.set(c, q); ok = true; break; } if (!r || !r.ok) ok = false; }
    if (ok) { sure.add(cs.join()); continue; } map = map || await sky().catch(() => new Map()); const t = Date.now(), k = cs.map((c) => map.get(c)).find((x) => x && t - x[8] < 6 * MIN); if (k) live.set(k[1], [k[0], k[1], ...ahead(k, t), ...k.slice(4)]); }
  return { live, sure };
}
// ---- every few minutes: look, and tell. One run at a time (a lock in the store), and never more often than every 50 seconds.
export async function tick(opt = {}) {
  if (!kvOn()) return { on: false };
  const now = Date.now(), [lock] = await kv([['SET', 'g:wl', String(now), 'NX', 'EX', '50']]); if (lock !== 'OK') return { on: true, skipped: true };
  const [ids] = await kv([['SMEMBERS', SET]]); if (!ids || !ids.length) return { on: true, subs: 0, sent: 0 };
  const docs = []; for (let i = 0; i < ids.length; i += 200) { const part = ids.slice(i, i + 200), [vals] = await kv([['MGET', ...part.map(kDoc)]]); part.forEach((id, j) => { let d = null; try { d = vals && vals[j] ? (typeof vals[j] === 'string' ? JSON.parse(vals[j]) : vals[j]) : null; } catch { d = null; } docs.push([id, d]); }); }
  const near = docs.some(([, d]) => d && d.fl.some((w) => !(w.st && w.st.done) && now > w.t0 - 4 * HOUR && now < w.t1 + 6 * HOUR));
  let got = { live: new Map(), sure: new Set() }, faa = null;
  if (near) {
    const due = docs.flatMap(([, d]) => (d && d.fl) || []).filter((w) => !(w.st && w.st.done) && now > w.t0 - 75 * MIN && now < w.t1 + 5 * HOUR); // (the hours in which step() wants to know)
    const [g, f] = await Promise.all([find(due, opt.ask), delays().catch(() => null)]); got = g; faa = f && f.ok ? f.ap : null;
  }
  const at = Date.now();
  const jobs = [], dead = [], writes = [];
  for (const [id, doc] of docs) {
    if (!doc || !doc.s || !Array.isArray(doc.fl)) { dead.push(id); continue; }
    const before = JSON.stringify(doc.fl), msgs = [];
    for (const w of doc.fl) msgs.push(...step(w, { now: at, live: got.live, liveOk: got.sure.has(same(w)), faa }));
    doc.fl = doc.fl.filter((w) => !(w.st && w.st.done));
    if (msgs.length) jobs.push({ id, doc, msgs }); else if (!doc.fl.length) dead.push(id); else if (JSON.stringify(doc.fl) !== before) writes.push([id, doc]);
  }
  let sent = 0;
  if (jobs.length) {
    const k = await vapid(), sign = signer(k), send = opt.push || push;
    for (let i = 0; i < jobs.length; i += 12) await Promise.all(jobs.slice(i, i + 12).map(async (j) => { let gone = false;
      for (const m of j.msgs.slice(0, 4)) { const r = await send(j.doc.s, m, sign, ABOUT); if (r === 'ok') sent++; else if (r === 'gone') { gone = true; break; } }
      if (gone || !j.doc.fl.length) dead.push(j.id); else writes.push([j.id, j.doc]); }));
  }
  for (const [id, doc] of writes) await save(id, doc);
  if (dead.length) await kv([['DEL', ...dead.map(kDoc)], ['SREM', SET, ...dead]]);
  if (sent) await tell('alerts sent', { alerts: sent, devices: docs.length });
  return { on: true, subs: docs.length, sent, looked: near };
}
