// A thing looked up once: in memory, then in the store, then at its source. Whoever asks for it while it is being looked up waits for the
// same answer. Old copies are used while a source is down.
import zlib from 'node:zlib';
import { kv, kvOn } from './_kv.js';
const MEM = new Map(), GOING = new Map();
async function lookUp(key, stale, make, share) {
  const v = await make(), t = Date.now(); if (MEM.size > 60) MEM.delete(MEM.keys().next().value); MEM.set(key, { t, v });
  if (share && kvOn()) { const z = zlib.gzipSync(JSON.stringify(v)).toString('base64'); if (z.length < 900000) await kv([['SET', key, t + ':' + z, 'EX', String(Math.round(stale / 1000))]]).catch(() => {}); } return v;
}
export async function keep(key, fresh, stale, make, share = true) {
  let c = MEM.get(key); if (!(c && Date.now() - c.t < fresh) && share && kvOn()) { try { const [raw] = await kv([['GET', key]]); if (raw) { const i = raw.indexOf(':'), t = +raw.slice(0, i); if (!c || t > c.t) c = { t, v: JSON.parse(zlib.gunzipSync(Buffer.from(raw.slice(i + 1), 'base64')).toString()) }; } } catch { /* ask the source */ } }
  if (c && Date.now() - c.t < fresh) { MEM.set(key, c); return c.v; }
  let p = GOING.get(key); if (!p) GOING.set(key, p = lookUp(key, stale, make, share).finally(() => GOING.delete(key)));
  try { return await p; } catch (e) { if (c && Date.now() - c.t < stale) return c.v; throw e; }
}
export const _forget = () => MEM.clear();
