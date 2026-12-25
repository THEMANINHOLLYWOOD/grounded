// The live sky over the last day: a snapshot of every airline flight in the world, at most every 5 minutes, taken as the sky is walked
// (live.js: while anyone watches, and every twelve minutes when nobody does), kept for 25 hours in the small store (_kv.js).
// Without the store nothing is recorded and the history is empty. A snapshot is in columns (packed.js), every flight moved to its moment.
import zlib from 'node:zlib';
import { kv, kvOn } from './_kv.js';
import { pack, unpack, ahead } from '../packed.js';
import { america } from './_sky.js';
export const histOn = kvOn;
export const EVERY = 300, KEEP = 25 * 3600; // seconds between snapshots, and how long one is kept

let lastTry = 0;
// one instance (the one holding the lock) writes the snapshot
export async function record(rows, now) {
  if (!kvOn() || !rows || rows.length < 1 || Date.now() - lastTry < 60000) return false; lastTry = Date.now();
  const t = Math.floor(now / 1000), [lock] = await kv([['SET', 'g:lock', String(t), 'NX', 'EX', String(EVERY - 15)]]); if (lock !== 'OK') return false;
  const L = rows.map((r) => { const [la, lo] = ahead(r, t * 1000); return [r[0], r[1], la, lo, r[4], r[5], r[6], r[7], t * 1000]; }), o = pack(L, t * 1000); delete o.ag; o.t = t;
  await kv([['SET', 'g:h:' + t, zlib.gzipSync(JSON.stringify(o), { level: 9 }).toString('base64'), 'EX', String(KEEP)], ['ZADD', 'g:hidx', String(t), `${t}:${L.length}:${L.filter((r) => america(r[2], r[3])).length}`], ['ZREMRANGEBYSCORE', 'g:hidx', '0', String(t - KEEP)]]);
  return true;
}
export const _forget = () => { lastTry = 0; }; // (for the tests)

// ---- which aircraft flies under a number. A parked plane is silent, and a day's trace is asked for by aircraft, so every flight is noted the
// moment it is first heard (live.js): one hash a day (UTC), "DAL401:14" (callsign and hour) -> the aircraft's address. Kept a little over two days.
const HOUR = 3600000, dayKey = (ms) => 'g:ci:' + new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
export const NOTED = 50 * HOUR; // how far back it goes
export async function note(list, now) { // [[aircraft, callsign], ...]
  if (!kvOn() || !list.length) return 0; const k = dayKey(now), h = new Date(now).getUTCHours(), cmds = [];
  for (let i = 0; i < list.length; i += 3000) cmds.push(['HSET', k, ...list.slice(i, i + 3000).flatMap(([hex, cs]) => [`${cs}:${h}`, hex])]);
  await kv([...cmds, ['EXPIRE', k, String(Math.round((NOTED + 24 * HOUR) / 1000))], ['SET', 'g:ci0', String(now), 'NX']]); return list.length;
}
// the aircraft heard under these callsigns between two moments, the latest first: [{ hex, cs, t }] (t: the start of the hour in which it was first heard).
// `since`: when the noting began, as far as it matters (nothing is known from before)
export async function flown(css, from, to) {
  const now = Date.now(), a = Math.floor(Math.max(from, now - NOTED) / HOUR) * HOUR, b = Math.min(to, now), days = new Map(); if (!kvOn() || !css.length || b < a) return { list: [], since: now };
  for (let t = a; t <= b; t += HOUR) { const k = dayKey(t), L = days.get(k) || []; days.set(k, L); for (const cs of css) L.push([`${cs}:${new Date(t).getUTCHours()}`, cs, t]); }
  const K = [...days], R = await kv([...K.map(([k, L]) => ['HMGET', k, ...L.map((x) => x[0])]), ['GET', 'g:ci0']]), list = [];
  K.forEach(([, L], i) => { (Array.isArray(R[i]) ? R[i] : []).forEach((hex, j) => { if (/^[0-9a-f]{6}$/.test(hex || '')) list.push({ hex, cs: L[j][1], t: L[j][2] }); }); });
  return { list: list.sort((x, y) => y.t - x.t), since: +R[K.length] || now };
}

// [[t, planes, planes over America], ...] over the last 25 hours, oldest first
export async function index() {
  if (!kvOn()) return []; const [r] = await kv([['ZRANGEBYSCORE', 'g:hidx', String(Math.floor(Date.now() / 1000) - KEEP), '+inf']]);
  return (r || []).map((m) => m.split(':').map(Number)).filter((x) => x.length === 3 && x.every(Number.isFinite));
}
// a snapshot as it is kept (text), and as rows: { t, ac: [[hex, callsign, lat, lon, ft, kt, track, type, ms], ...] }
export async function stored(t) { if (!kvOn()) return null; const [b] = await kv([['GET', 'g:h:' + (t | 0)]]); return b ? zlib.gunzipSync(Buffer.from(b, 'base64')).toString() : null; }
export async function snapshot(t) { const s = await stored(t); if (!s) return null; const o = JSON.parse(s); return { t: o.t, ac: unpack(o) }; }
// once: the notes of which aircraft flew what (above), for the day before there were any, out of the pictures of the sky that are kept
export async function fillIn() {
  if (!kvOn()) return 0; const [ok] = await kv([['SET', 'g:ci1', String(Date.now()), 'NX']]); if (ok !== 'OK') return 0; const T = (await index()).map((x) => x[0]); let was = new Set(), n = 0;
  for (const t of T) { const s = await snapshot(t).catch(() => null); if (!s) continue; n += await note(s.ac.filter((r) => !was.has(r[1] + r[0])), t * 1000); was = new Set(s.ac.map((r) => r[1] + r[0])); } if (T.length) await kv([['SET', 'g:ci0', String(T[0] * 1000)]]); return n;
}
