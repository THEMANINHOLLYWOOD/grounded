// The small store shared by plans and alerts: Upstash Redis over REST (the Vercel Marketplace integration, which sets
// KV_REST_API_URL / KV_REST_API_TOKEN; the same store the live history uses). Without those variables kvOn() is false and
// sharing and alerts answer "not available" rather than failing.
import crypto from 'node:crypto';
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
export const kvOn = () => !!(URL_ && TOKEN);
// a pipeline of commands, as the store answers them: [{ result } | { error }, ...]
export async function kvRaw(cmds) {
  const r = await fetch(URL_.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(cmds), signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('kv ' + r.status);
  return r.json();
}
// the same, results only (a command that failed gives null)
export const kv = async (cmds) => (await kvRaw(cmds)).map((x) => (x && 'result' in x ? x.result : null));
// who is asking, as a short hash (the address itself is never stored)
export const who = (req) => { const h = (req && req.headers) || {}, ip = String(h['x-real-ip'] || h['x-forwarded-for'] || '').split(',')[0].trim() || 'x'; return crypto.createHash('sha256').update('g:' + ip).digest('base64url').slice(0, 16); };
// at most `max` of something per `secs` from one address; true while under it (and when the store cannot be asked: never lock people out on a hiccup)
export async function allow(req, what, max, secs) {
  try { const k = `g:rl:${what}:${who(req)}`, [n, ttl] = await kv([['INCR', k], ['TTL', k]]); if (ttl == null || ttl < 0) await kv([['EXPIRE', k, String(secs)]]); return (n | 0) <= max; } catch { return true; }
}
// the body of a POST as an object (the platform may have parsed it already), or null; never more than `max` bytes
export async function readBody(req, max = 64 * 1024) {
  try {
    if (req.body !== undefined && req.body !== null) { if (Buffer.isBuffer(req.body)) return req.body.length > max ? null : JSON.parse(req.body.toString('utf8') || '{}'); if (typeof req.body === 'string') return req.body.length > max ? null : JSON.parse(req.body || '{}'); return typeof req.body === 'object' ? req.body : null; }
    const chunks = []; let n = 0; for await (const c of req) { n += c.length; if (n > max) return null; chunks.push(c); }
    const o = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); return o && typeof o === 'object' ? o : null;
  } catch { return null; }
}
export const send = (res, code, obj, cache = 'no-store') => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache); res.setHeader('x-robots-tag', 'noindex'); res.end(JSON.stringify(obj)); };
// the site's own address, for links and for asking its other endpoints (never a host someone made up)
export const origin = (req) => { const h = String((req && req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || '').toLowerCase(); return /^([a-z0-9-]+\.)*inchipala\.com$|^[a-z0-9-]+\.vercel\.app$/.test(h) ? 'https://' + h : /^(localhost|127\.0\.0\.1):\d+$/.test(h) ? 'http://' + h : 'https://grounded.inchipala.com'; };
