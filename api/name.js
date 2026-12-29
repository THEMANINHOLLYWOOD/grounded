// Names (see _name.js).
//   GET  /<name> (rewritten here as ?page=<name>, after every other address of the site) -> the page behind it
//   GET  /api/name?n=<name>       -> what is on it: a person's flights and wishes, or the flights of a link; { pub: false } when it is private
//   GET  /api/name?free=<name>    -> { n, free: true }, or why not and a few that are
//   POST /api/name {a, n, key, …} -> take (k: 'p' with put, nm; k: 'l' with fl), save, open (the owner's own view), move (to), drop
import { kvOn, allow, readBody, send } from './_kv.js';
import { parseCode, spaced } from './_flight.js';
import { slug, refuse, look, take, save, move, drop, find, load, owns, places, flightOf, SAY } from './_name.js';
import { known, remember } from './_trip.js';
import { linkPage, flightSaid, flightPic, routeIn, first } from './_page.js';
import { flightPage } from './flight.js';
import { readShort } from '../mine.js';

// when a flight's own link is over: a day after it landed (when nobody saw it land, a day and a half after it usually does)
const endOf = (q) => (q.x && q.x[1] ? q.x[1] + 86400 : q.u ? q.u[1] + 129600 : Date.parse(q.date + 'T12:00:00Z') / 1000 + 60 * 3600) * 1000;
export async function view(rec, owner = false) {
  if (rec.k === 'p' && !rec.pub && !owner) return { n: rec.n, k: 'p', pub: false }; const kn = await known(rec.fl), fl = rec.fl.map((q, i) => ({ ...q, ...kn[i] }));
  if (rec.k === 'l') { const end = Math.max(...fl.map(endOf)); return { n: rec.n, k: 'l', v: rec.v, fl, end, over: Date.now() > end, ap: places(fl) }; }
  return { n: rec.n, k: 'p', nm: rec.nm || '', pub: rec.pub, v: rec.v, ...(rec.pl ? { pl: rec.pl } : {}), fl, wish: rec.wish, ap: places([...fl, ...rec.wish]) };
}
const said = { title: 'Flights', desc: 'The flight now, the next one, and every one before.' };
async function page(req, res, raw) {
  const n = slug(raw), S = readShort(n), F = S ? null : flightOf(n); if (S || F) return flightPage(req, res, { code: S ? S.code : F.code, date: S ? S.date : '', r: S ? S.r : '', path: '/' + n });
  const rec = kvOn() ? await find(n) : null; if (rec && rec.n !== n) { res.statusCode = 307; res.setHeader('location', '/' + rec.n); res.setHeader('cache-control', 'public, max-age=0, s-maxage=60'); return res.end(); }
  if (!rec) { const why = refuse(n); return linkPage(req, res, { title: why ? 'Nothing here' : 'Nobody has this address', desc: 'Where planes really are, on one map.', path: '/', boot: { k: 'free', n, ...(why ? { why, say: SAY[why] || '' } : {}) }, status: 404, cache: 'public, max-age=0, s-maxage=5' }); }
  const V = await view(rec), cache = 'public, max-age=0, s-maxage=10, stale-while-revalidate=60'; if (V.pub === false) return linkPage(req, res, { title: 'A private page', desc: 'Whoever it belongs to keeps it to themself.', path: '/' + n, boot: V, cache: 'public, max-age=0, s-maxage=10' });
  if (V.k === 'p') return linkPage(req, res, { title: V.nm || V.n, desc: said.desc, img: `/api/og?n=${V.n}&v=${V.v}`, path: '/' + n, boot: V, cache, ...first(V, V.nm || V.n) });
  const q = V.fl[0], f = parseCode(q.code), R = routeIn(q, V.ap); return linkPage(req, res, { ...(V.fl.length === 1 ? flightSaid(f, R, q.date) : { title: `${spaced(f.code)} and ${V.fl.length - 1} more`, desc: said.desc }), img: flightPic(f, R, q.date), path: '/' + n, boot: V, cache, ...first(V, '', true) });
}
const code = { bad: 400, over: 400, forbidden: 403, gone: 404, busy: 409 };
const soon = (rec) => remember(rec.fl.filter((q) => q.code && q.date.length === 10 && Date.parse(q.date) > Date.now() - 2 * 86400000).slice(-60)).catch(() => 0); // looked at once they should be over (_trip.js)
export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  try {
    if (q.has('page')) return await page(req, res, q.get('page') || ''); if (!kvOn()) return send(res, 503, { error: 'off' });
    if (req.method === 'GET') {
      if (q.has('free')) { if (!(await allow(req, 'nf', 600, 600))) return send(res, 429, { error: 'slow' }); return send(res, 200, await look(q.get('free') || '')); }
      const rec = await find(slug(q.get('n'))); if (!rec) return send(res, 404, { error: 'gone' }, 'public, max-age=0, s-maxage=5'); return send(res, 200, await view(rec), 'public, max-age=0, s-maxage=8, stale-while-revalidate=30');
    }
    if (req.method !== 'POST') { res.setHeader('allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
    const b = await readBody(req, 256 * 1024); if (!b || !['take', 'save', 'open', 'move', 'drop'].includes(b.a)) return send(res, 400, { error: 'bad' });
    if (!(await allow(req, b.a === 'take' || b.a === 'move' ? 'nt' : 'ns', b.a === 'take' || b.a === 'move' ? 40 : 900, 3600))) return send(res, 429, { error: 'slow', say: 'Too many at once. Try again in an hour.' });
    if (b.a === 'open') { const n = slug(b.n), rec = await find(n), r = rec || (await load(n)); return !r ? send(res, 404, { error: 'gone' }) : !owns(r, String(b.key || '')) ? send(res, 403, { error: 'forbidden' }) : send(res, 200, await view(r, true)); }
    const r = await { take, save, move, drop }[b.a](b); if (r.error) { const { error, say, n } = r; return send(res, code[error] || 409, { error, ...(say ? { say } : {}), ...(n ? { n } : {}), ...(r.try ? { try: r.try } : {}) }); }
    if (r.gone) return send(res, 200, { gone: true }); if (b.a !== 'move') await soon(r.rec); return send(res, 200, { ...(await view(r.rec, true)), ...(r.full ? { full: true } : {}) });
  } catch (e) { console.error('name', e.message); if (q.has('page')) return linkPage(req, res, { ...said, path: '/', boot: { k: 'down' }, status: 503, cache: 'no-store' }); return send(res, 502, { error: 'store' }); }
}
