// Alerts and delays (see _watch.js and _push.js).
//   GET  /api/alerts?do=key     -> { key }: this site's public key, which a browser needs to subscribe
//   POST /api/alerts?do=sub     { sub, add:[{code,date,o,d,t0,t1,zd,sch,as?}], del:[{code,date}], k? } -> { ok, fl }: the flights this browser hears about
//   POST /api/alerts?do=unsub   { endpoint } -> forget this browser
//   GET  /api/alerts?do=delays  -> { t, ok, ap: { ATL: [{ k, title, text }] } }: airports the FAA says are holding or delaying flights
//   GET  /api/alerts?do=tick    -> look at the flights people asked about and send what changed (a scheduled job calls this; so does an open page)
import { kvOn, allow, readBody, send } from './_kv.js';
import { vapid } from './_push.js';
import { subscribe, unsubscribe, delays, tick } from './_watch.js';

export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams, what = q.get('do') || '';
  try {
    if (what === 'delays') { const d = await delays(); return send(res, 200, { t: d.t, ok: d.ok, ap: d.ap }, d.ok ? 'public, max-age=30, s-maxage=120, stale-while-revalidate=600' : 'public, max-age=0, s-maxage=20'); }
    if (!kvOn()) return send(res, 503, { error: 'off' });
    if (what === 'key') { const k = await vapid(); return send(res, 200, { key: k.pub }, 'public, max-age=300, s-maxage=86400'); }
    if (what === 'tick') { const r = await tick(req); return send(res, 200, { ok: true, subs: r.subs || 0, sent: r.sent || 0 }, 'public, max-age=0, s-maxage=45'); }
    if (req.method !== 'POST') { res.setHeader('allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
    const body = await readBody(req); if (!body) return send(res, 400, { error: 'bad' });
    if (!(await allow(req, 'al', 120, 3600))) return send(res, 429, { error: 'slow' });
    const r = what === 'sub' ? await subscribe(body) : what === 'unsub' ? await unsubscribe(body) : { error: 'bad' };
    return send(res, r.error ? (r.error === 'full' ? 503 : 400) : 200, r);
  } catch (e) {
    return send(res, 502, { error: 'store' });
  }
}
