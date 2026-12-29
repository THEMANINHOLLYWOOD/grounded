// Comments made while trying the page out at /intro (../intro.js). Only for whoever has the tester's link: the key in it is not kept here, only its hash.
//   GET -> { notes }   GET ?shot=<id> -> { shot } (the map as it looked)   POST { text, ... } -> { note }   POST { id, state, reply } -> { note } (what became of it)
import crypto from 'node:crypto';
import { allow, kvOn, kvRaw, readBody, send } from './_kv.js';
const HASH = process.env.INTRO_HASH || '73001da5f06d4114494d1de758545c87a4642db50bb676919a3aa2cec9f8a79e', KEY = 'g:intro', KEEP = 60 * 86400, MOST = 300, STATES = ['new', 'doing', 'done', 'no'];
const may = (req) => { const k = String((req.headers || {})['x-key'] || ''); return !!k && k.length < 100 && crypto.timingSafeEqual(crypto.createHash('sha256').update(k).digest(), Buffer.from(HASH, 'hex')); };
const must = async (cmds) => (await kvRaw(cmds)).map((x) => { if (!x || !('result' in x)) throw new Error((x && x.error) || 'store'); return x.result; }); // (what was not kept is never said to be)
const line = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n), num = (v) => (Number.isFinite(+v) ? Math.round(+v * 10) / 10 : 0);
export default async function handler(req, res) {
  if (!may(req)) { const ok = await allow(req, 'introkey', 30, 3600); return send(res, ok ? 403 : 429, { error: 'no' }); }
  if (!kvOn()) return send(res, 503, { error: 'off' });
  try {
    if (req.method === 'GET') { const id = new URL(req.url, 'http://x').searchParams.get('shot'); if (id) { const [shot] = await must([['GET', `${KEY}:shot:${id | 0}`]]); return send(res, 200, { shot: shot || '' }); } const [L] = await must([['HVALS', KEY]]); return send(res, 200, { notes: (L || []).map((x) => JSON.parse(x)).sort((a, b) => a.id - b.id) }); }
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    const b = await readBody(req, 160 * 1024); if (!b) return send(res, 400, { error: 'body' }); let n;
    if (b.id) {
      const [was] = await must([['HGET', KEY, String(b.id | 0)]]); if (!was) return send(res, 404, { error: 'gone' }); if (!STATES.includes(b.state)) return send(res, 400, { error: 'state' });
      n = { ...JSON.parse(was), state: b.state, reply: line(b.reply, 200) };
    } else {
      const text = line(b.text, 1000); if (!text) return send(res, 400, { error: 'text' }); const [size] = await must([['HLEN', KEY]]); if ((size | 0) >= MOST) return send(res, 409, { error: 'full' });
      const [id] = await must([['INCR', KEY + ':n']]), p = b.at && typeof b.at === 'object' ? b.at : null;
      n = { id, state: 'new', reply: '', made: Date.now(), text, secs: num(b.secs), w: num(b.w), h: num(b.h), at: p ? { x: num(p.x), y: num(p.y), el: line(p.el, 200), says: line(p.says, 120) } : null, on: line(b.on, 200), url: line(b.url, 200), errs: (Array.isArray(b.errs) ? b.errs : []).slice(0, 5).map((e) => line(e, 200)) };
      if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,120000}$/.test(b.shot || '')) await must([['SET', `${KEY}:shot:${id}`, b.shot, 'EX', String(KEEP)]]);
    }
    await must([['HSET', KEY, String(n.id), JSON.stringify(n)], ['EXPIRE', KEY, String(KEEP)]]); return send(res, 200, { note: n });
  } catch (e) { console.error('intro', e.message); return send(res, 502, { error: 'store' }); }
}
