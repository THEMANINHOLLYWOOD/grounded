// GET /api/live?w=1          every airline flight being received anywhere in the world right now, in columns (packed.js)
// GET /api/live?at=lat,lon   the same within 250 nautical miles of a place, a few seconds old, with each aircraft's details and the ones on
//                            the ground: for a page that is zoomed in there. Rows as in _sky.js.
// GET /api/live              the flights over America alone, in rows: for the pages of the older map (air.html, classic.html)
// Both from the adsb.fi open data API (https://adsb.fi, personal non-commercial use, one request a second). The world is put together
// from 140 circles (_sky.js): while anyone watches, one instance keeps going around them, a request every 1.1 s, and shares what it has
// through the store; every answer is what is known at that moment, at once. A page moves each plane along its heading in between.
import zlib from 'node:zlib';
import { CELLS, OLD, lost, merge, row, urgent, share, km, america } from './_sky.js';
import { pack, unpack } from '../packed.js';
import { kv, kvOn } from './_kv.js';
import { record, note } from './_hist.js';
const UA = { 'user-agent': 'grounded-viewer (non-commercial)' }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let GAP = 1100, BACKOFF = 2500, GO = 36; // ms between requests, the pause after a 429, circles in one go (the tests change them through _tune)
const S = { t: 0, by: new Map(), seen: new Float64Array(CELLS.length) }; // the sky as this instance knows it: when a circle was last added, the flights, when each circle was last asked
let running = null, nextAt = 0, looked = 0, saved = 0, told = new Set(); // told: the flights the shared sky holds, each of which has been noted (_hist.js)
const tag = (r) => r[1] + r[0];
const turn = async () => { const now = Date.now(), at = Math.max(now, nextAt); nextAt = at + GAP; if (at > now) await sleep(at - now); };
async function circle(la, lo, line = Infinity) { // line: how long a question may wait for its turn, in ms
  if (nextAt - Date.now() > line) throw new Error('a long line'); await turn(); const r = await fetch(`https://opendata.adsb.fi/api/v3/lat/${la}/lon/${lo}/dist/250`, { headers: UA, signal: AbortSignal.timeout(8000) });
  if (r.status === 429) nextAt = Math.max(nextAt, Date.now() + BACKOFF); if (!r.ok) throw new Error('adsb.fi ' + r.status); const d = await r.json(); return { ac: d.ac || [], now: d.now || Date.now(), src: 'adsb.fi' };
}
// ---- shared between instances: the sky, and one walker at a time
let loading = null; const load = () => loading || (loading = read().finally(() => { loading = null; })); // (whoever comes in while it is being read waits for it too)
async function read() {
  if (!kvOn() || Date.now() - looked < 4000) return; looked = Date.now(); const [t] = await kv([['GET', 'g:sky:t']]); if (!(+t > S.t + 3000)) return;
  const [b] = await kv([['GET', 'g:sky']]); if (!b) return; const d = JSON.parse(zlib.gunzipSync(Buffer.from(b, 'base64')).toString());
  const all = unpack(d); told = new Set(all.map(tag)); for (const r of all) { const o = S.by.get(r[0]); if (!o || o[8] < r[8] - 1500) S.by.set(r[0], o ? [...r, ...o.slice(9)] : [...r, '', null, '', null, null, null, null, null, null]); }
  d.seen.forEach((v, i) => { if (v * 1000 > S.seen[i]) S.seen[i] = v * 1000; }); S.t = Math.max(S.t, d.now);
}
// (a flight nobody had heard before is noted first, with the aircraft that flies it: a flight page asks for it by its number after it has landed)
async function save() { if (!kvOn()) return; saved = Date.now(); const L = rows(), was = told, fresh = L.filter((r) => !was.has(tag(r))); told = new Set(L.map(tag)); if (fresh.length) await note(fresh, saved).catch(() => { told = was; }); const now = S.t, b = zlib.gzipSync(JSON.stringify({ ...pack(L, now), seen: Array.from(S.seen, (v) => Math.round(v / 1000)) })).toString('base64'); await kv([['SET', 'g:sky', b, 'EX', '86400'], ['SET', 'g:sky:t', String(now), 'EX', '86400']]); }
const rows = (sure) => { const now = Date.now(), L = []; for (const r of S.by.values()) if (sure ? now - r[8] < OLD : !lost(r, now)) L.push(r); return L; }; // sure: only those heard in the last 14 minutes
async function walk(n) {
  const most = Math.round(n * GAP * 1.4 + 9000), end = Date.now() + most; if (kvOn()) { try { const [ok] = await kv([['SET', 'g:sky:lock', String(Date.now()), 'NX', 'PX', String(most)]]); if (ok !== 'OK') return; await load(); } catch { /* the store is away: walk anyway */ } }
  let ok = 0; for (const i of urgent(S.seen, Date.now(), n)) { if (Date.now() > end) break; // (a slow feed: the lock is about to open)
    try { const d = await circle(CELLS[i][0], CELLS[i][1]); merge(S.by, CELLS[i], d.ac, d.now); S.seen[i] = S.t = Date.now(); ok++; } catch { S.seen[i] += 20000; /* one circle missing is fine: its turn comes again */ }
    if (ok && Date.now() - saved > 14000) save().catch(() => {}); }
  try { if (ok) { await save(); if (share(S.seen, Date.now(), 7 * 60000) > 0.7) await record(rows(), Date.now()); } } catch { /* the history misses one snapshot */ } finally { if (kvOn()) kv([['DEL', 'g:sky:lock']]).catch(() => {}); }
}
const go = (n) => { if (!running) running = walk(n).catch(() => {}).finally(() => { running = null; }); return running; };
// work that goes on after the answer is sent: the platform is told to keep the instance awake for it
const later = (p) => { try { const c = globalThis[Symbol.for('@vercel/request-context')], x = c && c.get && c.get(); if (x && x.waitUntil) { x.waitUntil(p); return true; } } catch { /* not there */ } return !process.env.VERCEL; };

// the sky as it is known, for /api/info; walked first when there is none
export async function snapshot() { await load().catch(() => {}); if (!S.by.size || Date.now() - S.t > 20 * 60000) await go(Math.min(20, GO)); const ac = rows(true); return { now: Date.now(), cells: ac.length ? S.seen.filter((t) => t > 0).length : 0, of: CELLS.length, source: 'adsb.fi', ac }; }
// what is known without asking anybody, by callsign: for the alerts (_watch.js), when a flight cannot be asked for by name. Not sure: with the ones last
// heard longer ago that the map still flies on, for a page that says when that was (_trip.js)
export async function known(sure = true) { await load().catch(() => {}); return new Map(rows(sure).map((r) => [r[1], r])); }
export const walking = () => !!running;
// for the schedule (tick.js): when nobody has watched for a while, look around once, so that the last day has no holes and the next visitor finds a sky
// (soon enough that no flight on its way up or down, kept 14 minutes, falls out in between: the clock strikes every three minutes, up to one late, and
// a look takes about two, so 8.5 minutes after the last one makes it one every twelve)
export const QUIET = 8.5 * 60000;
export async function keepUp(ms = QUIET, n = 80) { if (!kvOn()) return false; await load(); if (Date.now() - S.t < ms) return false; await go(n); return true; }
export const _tune = (o = {}) => { if (o.gap != null) GAP = o.gap; if (o.backoff != null) BACKOFF = o.backoff; if (o.go != null) GO = o.go; if (o.forget) { S.t = 0; S.by.clear(); S.seen.fill(0); looked = saved = nextAt = 0; told = new Set(); AREA.clear(); lolAt = 0; } return { gap: GAP, backoff: BACKOFF, go: GO }; };

// ---- one place
const AREA = new Map(); let lolAt = 0; // "lat,lon" -> { t, p }: one question serves everyone looking there for five seconds
// adsb.fi; when it does not answer, adsb.lol, which takes 500 questions a day; else what the sky holds there, so that many people looking at
// many places at once get older positions rather than none
function area(la, lo) {
  const k = la + ',' + lo, c = AREA.get(k); if (c && Date.now() - c.t < 5000) return c.p; if (AREA.size > 60) AREA.delete(AREA.keys().next().value);
  const lol = async () => { if (Date.now() - lolAt < 180000) throw new Error('rationed'); lolAt = Date.now(); const r = await fetch(`https://api.adsb.lol/v2/lat/${la}/lon/${lo}/dist/250`, { headers: UA, signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error('adsb.lol ' + r.status); const j = await r.json(); return { ac: j.ac || [], now: j.now || Date.now(), src: 'adsb.lol' }; };
  const p = (async () => { const d = await circle(la, lo, 4500).catch(lol).catch(() => null);
    if (!d) { await load().catch(() => {}); const ac = rows(true).filter((r) => Math.abs(r[2] - la) < 4.2 && km(la, lo, r[2], r[3]) < 463); if (!ac.length) throw new Error('nothing known there'); return { now: Date.now(), at: [la, lo], km: 463, source: 'adsb.fi', ac }; }
    merge(S.by, [la, lo], d.ac, d.now); return { now: Date.now(), at: [la, lo], km: 463, source: d.src, ac: d.ac.map((a) => row(a, d.now, true)).filter(Boolean) }; })();
  AREA.set(k, { t: Date.now(), p }); p.catch(() => AREA.delete(k)); return p;
}

export default async function handler(req, res) {
  const out = (code, o, cache) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache); res.end(JSON.stringify(o)); };
  try {
    const q = new URL(req.url, 'http://x').searchParams, at = q.get('at');
    if (at != null) { const [la, lo] = at.split(',').map((v) => Math.round(parseFloat(v))); if (!(Math.abs(la) <= 85) || !(Math.abs(lo) <= 180)) return out(400, { error: 'at is lat,lon' }, 'no-store'); return out(200, await area(la, lo), 'public, max-age=3, s-maxage=6, stale-while-revalidate=20'); }
    await load().catch(() => {}); let p = Date.now() - S.t > 3000 ? go(GO) : null; if (!rows().length) { const t0 = Date.now(); while (running && Date.now() - t0 < 14000 && (S.by.size < 1500 || !S.t)) await sleep(Math.min(300, GAP + 5)); }
    if (p && !later(p)) await p; const L = rows(); p = null;
    if (!L.length) return out(503, { error: 'the live feed is busy', cells: 0, of: CELLS.length }, 'no-store');
    if (q.get('w') !== '1') { const at = CELLS.map(([la, lo], i) => (america(la, lo) ? S.seen[i] : -1)).filter((t) => t >= 0); return out(200, { now: Date.now(), cells: at.filter((t) => t > Date.now() - 8 * 60000).length, of: at.length, source: 'adsb.fi', ac: rows(true).filter((r) => america(r[2], r[3])) }, 'public, max-age=5, s-maxage=12, stale-while-revalidate=900'); }
    return out(200, { ...pack(L, Date.now()), cells: S.seen.filter((t) => t > Date.now() - 8 * 60000).length, of: CELLS.length, source: 'adsb.fi' }, 'public, max-age=5, s-maxage=12, stale-while-revalidate=900');
  } catch { return out(502, { error: 'live feed unavailable' }, 'no-store'); }
}
