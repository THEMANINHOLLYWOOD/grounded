// The live sky over the last day: a snapshot of every airline flight over the US, at most every 5 minutes, taken whenever someone is
// watching live (the walk in live.js runs only then), kept for 25 hours in Upstash Redis (the Vercel Marketplace integration, which
// sets KV_REST_API_URL / KV_REST_API_TOKEN). Without those variables nothing is recorded and the history is empty.
import zlib from 'node:zlib';

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
export const histOn = () => !!(URL_ && TOKEN);
export const EVERY = 300, KEEP = 25 * 3600; // seconds between snapshots, and how long one is kept

async function kv(cmds) { // a pipeline of commands; returns their results
  const r = await fetch(URL_.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(cmds), signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('kv ' + r.status);
  const out = await r.json(); return out.map((x) => x.result);
}

let lastTry = 0;
// called after a fresh walk: one instance (the one holding the lock) writes the snapshot
export async function record(d) {
  if (!histOn() || !d || !d.cells || !d.ac || !d.ac.length || d.cells < d.of * 0.6) return false; // not a partial sky
  if (Date.now() - lastTry < 60000) return false; lastTry = Date.now();
  const t = Math.floor(d.now / 1000);
  const [lock] = await kv([['SET', 'g:lock', String(t), 'NX', 'EX', String(EVERY - 15)]]); if (lock !== 'OK') return false;
  const rows = d.ac.map((a) => [a[0], a[1], +a[2].toFixed(3), +a[3].toFixed(3), a[4], a[5], a[6], a[7]]); // hex, callsign, lat, lon, ft, kt, track, type
  const blob = zlib.gzipSync(JSON.stringify({ t, ac: rows }), { level: 9 }).toString('base64');
  await kv([['SET', 'g:s:' + t, blob, 'EX', String(KEEP)], ['ZADD', 'g:idx', String(t), `${t}:${rows.length}`], ['ZREMRANGEBYSCORE', 'g:idx', '0', String(t - KEEP)]]);
  return true;
}

// [[t, planes], ...] over the last 25 hours, oldest first
export async function index() {
  if (!histOn()) return [];
  const [r] = await kv([['ZRANGEBYSCORE', 'g:idx', String(Math.floor(Date.now() / 1000) - KEEP), '+inf']]);
  return (r || []).map((m) => m.split(':').map(Number)).filter((x) => x.length === 2 && x.every(Number.isFinite));
}

export async function snapshot(t) {
  if (!histOn()) return null;
  const [b] = await kv([['GET', 'g:s:' + (t | 0)]]); if (!b) return null;
  return JSON.parse(zlib.gunzipSync(Buffer.from(b, 'base64')).toString());
}
