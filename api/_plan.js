// A shared plan: one flight or a whole trip, kept on the server so the people it is shared with see it change. No accounts: three
// unguessable links carry the access. The owner link (kept by the browser that made the plan) can do everything, the edit link can
// change the flights, the title, the places and the traveller names, and the view link only looks (and never learns a home address: placesFor). The owner switches the view and edit links
// on and off, resets them (the old ones stop working) and deletes the plan. Nothing is public unless the owner says so.
import crypto from 'node:crypto';
import { kv, kvRaw } from './_kv.js';
import { parseCode, validDate, airport } from './_flight.js';

export const MAX_FL = 60, TTL = 400 * 86400; // a plan nobody has changed for 400 days is forgotten
export const TOKEN_RE = /^[A-Za-z0-9_-]{16,40}$/;
const tok = (n) => crypto.randomBytes(n).toString('base64url');
const text = (s, n) => String(s == null ? '' : s).replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const ap = (c) => { const a = /^[A-Za-z0-9]{3,4}$/.test(String(c || '')) ? airport(c) : null; return a ? a.code : ''; };
const same = (a, b) => a.code === b.code && a.date === b.date && (a.t | 0) === (b.t | 0);

// one flight as a plan keeps it: the number as written on a ticket, the date, the two airports when they were given, whose thread
export function cleanFlight(q) {
  if (!q || typeof q !== 'object') return null;
  const f = parseCode(String(q.code || '').slice(0, 40)), date = validDate(String(q.date || '')); if (!f || !date) return null;
  let o = ap(q.o), d = ap(q.d); if (!o || !d || o === d) o = d = '';
  return { code: f.code, date, o, d, t: Math.min(7, Math.max(0, q.t | 0)) };
}
const cleanList = (a) => { const out = []; for (const q of Array.isArray(a) ? a.slice(0, MAX_FL * 2) : []) { const f = cleanFlight(q); if (f && !out.some((x) => same(x, f)) && out.length < MAX_FL) out.push(f); } return out; };
const cleanNames = (a) => { const out = []; for (let i = 0; i < 8; i++) out.push(text(Array.isArray(a) ? a[i] : '', 24)); while (out.length && !out[out.length - 1]) out.pop(); return out; };

// the two places of a group trip: where everybody stays (home) and what they came for (spot). n: what it is called, a: the town, h: 1 for a plain address
export function cleanPlace(p) {
  if (!p || typeof p !== 'object') return null; const n = text(p.n, 80), lat = +p.lat, lon = +p.lon; if (!n || p.lat == null || p.lon == null || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
  return { n, a: text(p.a, 60), lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5, ...(p.h ? { h: 1 } : {}) };
}
// the days it is about, first and last: { a, b }, two months at most
export function cleanDays(a, b) { a = validDate(String(a || '')); b = validDate(String(b || '')) || a; const n = (Date.parse(b) - Date.parse(a)) / 86400000; return a && n >= 0 && n <= 62 ? { a, b } : null; }
// somebody who only looks learns what they came for, never where they sleep, nor any other plain address
export const placesFor = (rec, role) => { const at = rec.at || {}, all = role === 'o' || role === 'e'; return { home: all ? at.home || null : null, spot: all || !(at.spot && at.spot.h) ? at.spot || null : null, days: rec.days || null }; };

export function fresh(body) {
  const grp = !!(body && body.group === true), fl = cleanList(body && body.fl); if (!fl.length && !grp) return null; const now = Date.now(); // (a group trip may start empty: everyone adds their own flight)
  return { id: tok(9), v: 1, title: text(body.title, 60), names: cleanNames(body.names), fl, grp, ...(grp ? { at: { home: cleanPlace(body.home), spot: cleanPlace(body.spot) }, days: body.days ? cleanDays(body.days.a, body.days.b) : null } : {}), acc: { view: true, edit: grp, pub: false }, k: { own: tok(18), edit: tok(16), view: tok(16) }, ct: now, ut: now };
}
// what this link may do: 'o' owner, 'e' edit, 'v' view, '' nothing (the link was switched off or reset)
export const roleOf = (rec, token) => (!rec || !token ? '' : token === rec.k.own ? 'o' : token === rec.k.edit ? (rec.acc.edit ? 'e' : rec.acc.view ? 'v' : '') : token === rec.k.view ? (rec.acc.view ? 'v' : '') : '');
// what is sent to a browser: the plan, and only the links this role may hand on
export function shown(rec, role) {
  const links = role === 'o' ? { own: rec.k.own, edit: rec.k.edit, view: rec.k.view } : role === 'e' ? { edit: rec.k.edit, view: rec.k.view } : { view: rec.k.view };
  return { role, plan: { id: rec.id, v: rec.v, title: rec.title, grp: !!rec.grp, names: rec.names, fl: rec.fl, ...(rec.grp ? placesFor(rec, role) : {}), acc: rec.acc, ut: rec.ut }, links };
}

// apply a list of changes; returns { rec, gone, old } or { error }
export function apply(rec0, role, ops) {
  if (!Array.isArray(ops) || !ops.length || ops.length > 80) return { error: 'bad' };
  if (role !== 'o' && role !== 'e') return { error: 'forbidden' };
  const rec = JSON.parse(JSON.stringify(rec0)); let gone = false, me = null; const old = [];
  for (const op of ops) {
    if (!op || typeof op !== 'object') return { error: 'bad' };
    const find = () => { const f = cleanFlight(op); return f ? rec.fl.findIndex((x) => x.code === f.code && x.date === f.date && (op.t == null || (x.t | 0) === f.t)) : -1; };
    switch (op.op) {
      case 'add': { const f = cleanFlight(op); if (!f) return { error: 'bad' }; const i = rec.fl.findIndex((x) => same(x, f)); if (i >= 0) rec.fl[i] = f; else { if (rec.fl.length >= MAX_FL) return { error: 'full' }; rec.fl.push(f); } break; }
      case 'del': { const i = find(); if (i >= 0) rec.fl.splice(i, 1); break; }
      case 'thread': { const i = find(), to = Math.min(7, Math.max(0, op.to | 0)); if (i >= 0 && !rec.fl.some((x, j) => j !== i && x.code === rec.fl[i].code && x.date === rec.fl[i].date && (x.t | 0) === to)) rec.fl[i].t = to; break; }
      case 'place': { if (op.k !== 'home' && op.k !== 'spot') return { error: 'bad' }; const p = op.p == null ? null : cleanPlace(op.p); if (op.p != null && !p) return { error: 'bad' }; rec.at = { ...rec.at, [op.k]: p }; break; }
      case 'days': { const d = op.a ? cleanDays(op.a, op.b) : null; if (op.a && !d) return { error: 'bad' }; rec.days = d; break; }
      case 'title': rec.title = text(op.title, 60); break;
      case 'name': { const t = op.t | 0; if (t < 0 || t > 7) return { error: 'bad' }; const n = rec.names.slice(); while (n.length <= t) n.push(''); n[t] = text(op.name, 24); rec.names = cleanNames(n); break; }
      // someone joins a group trip: the first place nobody has taken, by name or by a flight. Coming back under the same name keeps the place.
      case 'join': { const n = text(op.name, 24); if (!n) return { error: 'bad' }; const names = rec.names.slice(); while (names.length < 8) names.push('');
        let t = names.findIndex((x) => x.toLowerCase() === n.toLowerCase()); if (t < 0) t = names.findIndex((x, i) => !x && !rec.fl.some((q) => (q.t | 0) === i)); if (t < 0) return { error: 'crowded' };
        names[t] = n; rec.names = cleanNames(names); rec.grp = true; me = t; break; }
      case 'access': { if (role !== 'o') return { error: 'forbidden' };
        for (const key of ['view', 'edit', 'pub']) if (typeof op[key] === 'boolean') rec.acc[key] = op[key];
        if (op.pub === true) rec.acc.view = true; if (!rec.acc.view) rec.acc.pub = false; break; }
      case 'reset': { if (role !== 'o') return { error: 'forbidden' }; old.push(rec.k.edit, rec.k.view); rec.k.edit = tok(16); rec.k.view = tok(16); if (op.all === true) { old.push(rec.k.own); rec.k.own = tok(18); } break; }
      case 'delete': if (role !== 'o') return { error: 'forbidden' }; gone = true; break;
      default: return { error: 'bad' };
    }
  }
  rec.v = rec0.v + 1; rec.ut = Date.now();
  return { rec, gone, old, me };
}

// ---- the store
const kRec = (id) => 'g:pl:' + id, kVer = (id) => 'g:pv:' + id, kTok = (t) => 'g:pk:' + t;
// write the record only if nobody else has since: the version beside it must still be the one that was read
export const CAS = "local v = redis.call('GET', KEYS[2]) if (v == ARGV[1]) or ((not v) and ARGV[1] == '') then redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[4]) redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[4]) return 1 end return 0";
async function write(rec, was) {
  const body = JSON.stringify(rec), ttl = String(TTL);
  let ok = null;
  try { const [r] = await kvRaw([['EVAL', CAS, '2', kRec(rec.id), kVer(rec.id), was ? String(was) : '', body, String(rec.v), ttl]]); if (r && 'result' in r) ok = r.result === 1; } catch { /* below */ }
  if (ok === null) { await kv([['SET', kRec(rec.id), body, 'EX', ttl], ['SET', kVer(rec.id), String(rec.v), 'EX', ttl]]); ok = true; } // a store without scripts: the last write wins
  if (ok) await kv(Object.values(rec.k).map((t) => ['SET', kTok(t), rec.id, 'EX', ttl]));
  return ok;
}
export async function create(body) { const rec = fresh(body || {}); if (!rec) return null; await write(rec, 0); return rec; }
export async function load(token) {
  if (!TOKEN_RE.test(token || '')) return null;
  const [id] = await kv([['GET', kTok(token)]]); if (!id) return null;
  const [raw] = await kv([['GET', kRec(id)]]); if (!raw) return null;
  let rec = null; try { rec = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; }
  const role = roleOf(rec, token); return role ? { rec, role } : null;
}
// read, change, write; again if someone else wrote in between
export async function change(token, ops) {
  for (let i = 0; i < 5; i++) {
    const cur = await load(token); if (!cur) return { error: 'gone' };
    const r = apply(cur.rec, cur.role, ops); if (r.error) return r;
    if (r.gone) { await kv([['DEL', kRec(cur.rec.id), kVer(cur.rec.id), ...Object.values(cur.rec.k).map(kTok)]]); return { gone: true }; }
    if (await write(r.rec, cur.rec.v)) { if (r.old.length) await kv([['DEL', ...r.old.map(kTok)]]); return { rec: r.rec, role: roleOf(r.rec, token) || cur.role, me: r.me, token: r.old.includes(token) ? r.rec.k.own : token }; }
  }
  return { error: 'busy' };
}
