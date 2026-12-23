// The live sky over the last day: a snapshot of every airline flight in the world, at most every 5 minutes, taken as the sky is walked
// (live.js: while anyone watches, and every quarter of an hour when nobody does), kept for 25 hours in the small store (_kv.js).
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

// [[t, planes, planes over America], ...] over the last 25 hours, oldest first
export async function index() {
  if (!kvOn()) return []; const [r] = await kv([['ZRANGEBYSCORE', 'g:hidx', String(Math.floor(Date.now() / 1000) - KEEP), '+inf']]);
  return (r || []).map((m) => m.split(':').map(Number)).filter((x) => x.length === 3 && x.every(Number.isFinite));
}
// a snapshot as it is kept (text), and as rows: { t, ac: [[hex, callsign, lat, lon, ft, kt, track, type, ms], ...] }
export async function stored(t) { if (!kvOn()) return null; const [b] = await kv([['GET', 'g:h:' + (t | 0)]]); return b ? zlib.gunzipSync(Buffer.from(b, 'base64')).toString() : null; }
export async function snapshot(t) { const s = await stored(t); if (!s) return null; const o = JSON.parse(s); return { t: o.t, ac: unpack(o) }; }
