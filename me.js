// What this browser keeps of somebody's own flights, for the app (index.html, share.js) and for the pages behind a link (link.js, own.js): the flights
// that are theirs, the ones they wish for, the name of their page with its key, and the addresses they gave to single flights. There is no account: who
// has the key can change the page. Once there is a name, every change goes to the store as well (api/name.js), and only the change: two phones with the
// same key add up. What the app's list of flights and the year page hold is taken over by itself (gather), so nobody enters a flight twice.
import { idOf, meets } from './mine.js';
const count = (n, p) => globalThis.tally?.(n, p), refused = (what, r) => { count('name refused', { what, why: String(r.error) }); return r; }; // (tally.js: that a name was taken, never the name)
const KEY = 'grounded.me', LINKS = 'grounded.links', LOG = 'grounded.flights', YEAR = 'grounded.year.2026', arr = (a) => (Array.isArray(a) ? a : []);
const jget = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const alike = (a, b) => a.code === b.code && a.date === b.date && ((a.o === b.o && a.d === b.d) || (!!a.code && (!a.o || !b.o))); // the same flight, with or without its airports (as in api/_name.js)
const bare = (q) => ({ code: String(q.code || ''), date: String(q.date || ''), o: q.o && q.d ? String(q.o) : '', d: q.o && q.d ? String(q.d) : '', ...(q.al && !q.code ? { al: String(q.al) } : {}) }), whole = (q) => q && typeof q === 'object' && (q.code || (q.o && q.d));
export const read = () => { const m = jget(KEY) || {}; return { n: m.n || '', k: m.k || '', nm: m.nm || '', pub: m.pub !== false, v: m.v | 0, fl: arr(m.fl).filter(whole), wish: arr(m.wish).filter(whole), put: arr(m.put).filter(whole), cut: arr(m.cut), got: m.got && typeof m.got === 'object' && !Array.isArray(m.got) ? m.got : {} }; };
const write = (m) => { jset(KEY, m); return m; }, fresh = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');

// ---- changes. Each is made here at once and waits in `put` and `cut` until the store has it
function set(m, q, wish) { // onto one list and off the other. A flight that is theirs does not become a wish by being looked at again
  const f = bare(q), to = wish ? m.wish : m.fl, other = wish ? m.fl : m.wish, i = to.findIndex((x) => alike(x, f)), j = other.findIndex((x) => alike(x, f)); if (i >= 0 && j < 0 && (to[i].o || !f.o)) return false;
  if (!wish && i < 0) for (const x of m.wish.filter((x) => meets(x, f))) drop(m, idOf(x));
  if (j >= 0) other.splice(j, 1); if (i >= 0) to[i] = f; else to.push(f); m.cut = m.cut.filter((id) => id !== idOf(f)); m.put = m.put.filter((x) => !alike(x, f)); m.put.push({ ...f, ...(wish ? { w: 1 } : {}) }); return true;
}
function drop(m, id) { let hit = false; for (const L of [m.fl, m.wish]) { const i = L.findIndex((x) => idOf(x) === id); if (i >= 0) { L.splice(i, 1); hit = true; } } m.put = m.put.filter((x) => idOf(x) !== id); if (hit && m.n && !m.cut.includes(id)) m.cut.push(id); return hit; }
let soon = 0; const later = () => { clearTimeout(soon); soon = setTimeout(() => sync().catch(() => 0), 1200); };
export function add(q) { const m = read(); if (whole(q) && q.date && set(m, q, false)) { write(m); later(); } return m; }
export function wish(q) { const m = read(), f = bare(q); if (whole(q) && !m.fl.some((x) => x.code && x.code === f.code && (!x.o || !f.o || (x.o === f.o && x.d === f.d))) && set(m, q, true)) { write(m); later(); } return m; }
export function move(q, toWish) { const m = read(), id = idOf(bare(q)); drop(m, id); set(m, toWish ? { ...q, date: '' } : q, toWish); m.cut = m.cut.filter((x) => !m.fl.concat(m.wish).some((y) => idOf(y) === x)); write(m); later(); return m; }
// off the page for good: also out of the app's list and the year, where it may have come from
export function remove(q) { const m = read(), id = idOf(bare(q)); for (const k of [LOG, YEAR]) { const L = arr(jget(k)), n = L.filter((x) => !(whole(x) && idOf(bare(x)) === id)); if (n.length !== L.length) jset(k, n); } drop(m, id); write(m); later(); return m; }
// the flights of the app's list and of the year page are theirs. The app forgets a flight a few days after it landed; here it stays. One that was
// taken out of the year is taken out here as well
export function gather() {
  const m = read(), here = new Set(); let n = 0; for (const [k, s] of [[LOG, 'a'], [YEAR, 'y']]) for (const q of arr(jget(k))) { if (!whole(q) || !q.date || q.t > 0) continue; /* (another traveller's) */ const id = idOf(bare(q)); here.add(id); if (m.got[id]) continue; m.got[id] = s; set(m, q, false); n++; }
  for (const id of Object.keys(m.got)) if (m.got[id] === 'y' && !here.has(id)) { delete m.got[id]; drop(m, id); n++; } if (n) { write(m); later(); } return m;
}

// ---- the store
export async function post(b) { const r = await fetch('/api/name', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }), j = await r.json().catch(() => ({})); return r.ok ? j : { error: j.error || 'store', say: j.say || 'That did not reach the server. Try again.', ...j }; }
export const free = async (n) => { const r = await fetch('/api/name?free=' + encodeURIComponent(n)); return r.ok ? r.json() : { n, free: null }; };
const same = (a, b) => idOf(a) === idOf(b) && !a.w === !b.w;
// the list as the store has it, with what has not been sent yet put on top
function adopt(v, sent = { put: [], cut: [] }) {
  const m = read(); m.put = m.put.filter((x) => !sent.put.some((y) => same(x, y))); m.cut = m.cut.filter((x) => !sent.cut.includes(x)); m.fl = arr(v.fl).map(bare); m.wish = arr(v.wish).map(bare); m.nm = v.nm || ''; m.pub = v.pub !== false; m.v = v.v | 0;
  const wait = m.put; m.put = []; for (const id of m.cut.slice()) drop(m, id); for (const q of wait) set(m, q, !!q.w); return write(m);
}
let going = null;
export function sync() {
  if (going) return going.then(sync, sync); const m = read(); if (!m.n || !m.k || !(m.put.length || m.cut.length)) return Promise.resolve(m); const put = m.put.slice(0, 500), cut = m.cut.slice(0, 500);
  going = post({ a: 'save', n: m.n, key: m.k, put, cut }).then((r) => { if (!r.error) return adopt(r, { put, cut }); if (r.error === 'gone' || r.error === 'forbidden') { const x = read(); x.n = ''; return write(x); } return read(); }).finally(() => { going = null; }); return going;
}
export async function pull() { await sync().catch(() => 0); const m = read(); if (!m.n) return { m }; const v = await post({ a: 'open', n: m.n, key: m.k }); if (v.error === 'gone' || v.error === 'forbidden') { const x = read(); x.n = ''; write(x); } return v.error ? { m: read(), error: v.error } : { m: adopt(v), v }; }
// a name for one's page: everything there is goes with it
export async function name(n, nm = '') { const m = read(), key = m.k || fresh(), put = [...m.fl, ...m.wish.map((q) => ({ ...q, w: 1 }))], pl = (() => { try { return localStorage.getItem('grounded.plane') || ''; } catch { return ''; } })(), r = await post(m.n ? { a: 'move', n: m.n, key, to: n } : { a: 'take', k: 'p', n, key, nm: nm || m.nm, put, ...(pl ? { pl } : {}) }); if (r.error) return refused('page', r); count(m.n ? 'page renamed' : 'page named', { flights: m.fl.length, wishes: m.wish.length }); const x = read(); x.n = r.n; x.k = key; write(x); adopt(r, { put, cut: [] }); return r; }
export async function save(b) { const m = read(), r = await post({ a: 'save', n: m.n, key: m.k, ...b }); if (!r.error) { adopt(r); if ('nm' in b) count('page title changed'); if ('pub' in b) count(b.pub ? 'page made public' : 'page made private'); } return r; }
export async function leave() { const m = read(), r = await post({ a: 'drop', n: m.n, key: m.k }); if (!r.error || r.error === 'gone') { count('page deleted'); const x = read(); x.n = ''; x.k = ''; x.put = []; x.cut = []; write(x); return {}; } return r; }
// the same page on another phone: its key came with the address (#k=…). What this phone has is added to it
export async function join(n, key) { const v = await post({ a: 'open', n, key }); if (v.error) return v; count('page joined'); const m = read(); if (m.n && m.n !== v.n) { const L = links(); L[v.n] = { k: key, p: 1 }; jset(LINKS, L); return v; } const mine = [...m.fl, ...m.wish.map((q) => ({ ...q, w: 1 }))]; m.n = v.n; m.k = key; m.cut = []; m.put = m.put.concat(mine.filter((q) => !m.put.some((x) => same(x, q)))); write(m); adopt(v); await sync(); return v; }

// ---- addresses somebody gave to single flights: name -> its key and what it is for. A month after the flight the address is anybody's again (_name.js)
export const links = () => { const L = jget(LINKS); return L && typeof L === 'object' && !Array.isArray(L) ? Object.fromEntries(Object.entries(L).filter(([, x]) => x && (x.p || !(Date.now() - Date.parse(x.date) > 30 * 86400000)))) : {}; };
export const linkOf = (q) => { const L = links(); return Object.keys(L).find((n) => !L[n].p && L[n].code === q.code && L[n].date === q.date && (!L[n].o || !q.o || (L[n].o === q.o && L[n].d === q.d))) || ''; };
export async function link(n, q) { const was = linkOf(q), L = links(), key = was ? L[was].k : fresh(), r = await post(was ? { a: 'move', n: was, key, to: n } : { a: 'take', k: 'l', n, key, fl: [bare(q)] }); if (r.error) return refused('flight', r); count(was ? 'link renamed' : 'link named'); const x = links(); if (was) delete x[was]; x[r.n] = { k: key, code: q.code, date: q.date, o: q.o || '', d: q.d || '' }; jset(LINKS, x); return r; }
export async function relink(n, to) { const L = links(), r = L[n] ? await post({ a: 'move', n, key: L[n].k, to }) : { error: 'gone' }; if (!r.error) { const x = links(); x[r.n] = x[n]; if (r.n !== n) delete x[n]; jset(LINKS, x); count('link renamed'); } else refused('flight', r); return r; }
export async function unlink(n) { const L = links(), r = L[n] ? await post({ a: 'drop', n, key: L[n].k }) : {}; if (!r.error || r.error === 'gone') { const x = links(); delete x[n]; jset(LINKS, x); count('link ended'); return {}; } return r; }
export const keyOf = (n) => { const m = read(); return m.n && m.n === n ? m.k : (links()[n] || {}).k || ''; };
if (typeof addEventListener === 'function') addEventListener('pagehide', () => { const m = read(); if (!m.n || !(m.put.length || m.cut.length)) return; const b = JSON.stringify({ a: 'save', n: m.n, key: m.k, put: m.put.slice(0, 300), cut: m.cut.slice(0, 300) }); if (b.length < 60000) fetch('/api/name', { method: 'POST', headers: { 'content-type': 'application/json' }, body: b, keepalive: true }).catch(() => {}); });
