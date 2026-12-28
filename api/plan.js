// Shared plans (see _plan.js).
//   POST /api/plan                {title?, names?, group?, home?, spot?, days?, fl:[{code,date,o?,d?,t?}]}  -> a new plan (a group trip may start with no flights); the answer carries its three links
//   GET  /api/plan?k=<link>       -> {role, plan, links}: the plan as this link may see it
//   POST /api/plan?k=<link>       {ops:[...]} -> the plan after the changes (add, del, thread, title, name, join, place, days; the owner also access, reset, delete)
//   GET  /t/<link> (rewritten here as ?page=<link>) -> the page itself; a view link's preview shows the flights, an owner or edit
//        link's never does, and only a plan the owner made public may be listed by search engines
import fs from 'node:fs';
import { kvOn, allow, readBody, send, origin } from './_kv.js';
import { create, load, change, shown, placesFor, TOKEN_RE } from './_plan.js';
import { parseCode, lookup, givenRoute, fmtDate, spaced } from './_flight.js';
import { linkPage, flightSaid, flightPic, routeIn, first } from './_page.js';
import { places } from './_name.js';
import { known } from './_trip.js';

let PAGE = null;
async function page(req) {
  if (PAGE) return PAGE;
  try { PAGE = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'); } catch { /* not shipped alongside */ }
  if (!PAGE) for (const f of [new URL('../../index.html', import.meta.url), process.cwd() + '/index.html']) { try { PAGE = fs.readFileSync(f, 'utf8'); break; } catch { /* next */ } }
  if (!PAGE) PAGE = await (await fetch(origin(req) + '/index.html')).text();
  return PAGE;
}
const attr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const routeOf = (q) => { const f = parseCode(q.code); if (!f) return null; const r = (q.o && q.d ? givenRoute(f, q.o + '-' + q.d) : null) || lookup(f).route; return { f, r, given: !!(q.o && q.d && r) }; };
const short = (d) => fmtDate(d).replace(/, \d{4}$/, '');

async function sharePage(req, res, token) {
  let found = null; if (kvOn() && TOKEN_RE.test(token)) { try { found = await load(token); } catch { found = null; } }
  if (token === 'new') return linkPage(req, res, { title: 'Plan a group trip', desc: 'Everyone\u2019s flights, the rides and the way back, on one map with one link.', path: '/trip', list: true, cache: 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400', boot: { k: 'new' }, say: 'Where are you all going?' });
  // a group trip has one page, for those who look and for those who add to it. With a key that can change it, the page says only what the trip is called
  if (found && found.rec.grp && found.role !== 'v') return linkPage(req, res, { title: `Join ${found.rec.title || 'a group trip'}`, desc: 'Add your flight and see everyone on one map: who is in the air, who has landed, and the ride from there.', path: '/', cache: 'private, no-store', boot: { k: 't', grp: true, nm: found.rec.title || '', v: 0, fl: [], ap: {} }, say: found.rec.title || 'Group trip' });
  if (found && found.role === 'v' && token === found.rec.k.view && (found.rec.fl.length || found.rec.grp)) return viewPage(req, res, token, found.rec); // only the view link describes the plan
  // an owner or edit link opens the app, says nothing about the flights and is never written into the page
  let html = await page(req); const host = origin(req), set = (re, rep) => { html = html.replace(re, rep); };
  const title = 'A flight shared with you', desc = 'Open it to follow the flight live on Grounded: where it is now, and whether it is running late.';
  set(/<title>[^<]*<\/title>/, () => `<title>${attr(title)} | Grounded</title>`); const meta = (k, v) => set(new RegExp(`(<meta (?:name|property)="${k}" content=")[^"]*"`), (_, a) => `${a}${attr(v)}"`);
  meta('description', desc); meta('og:title', title); meta('twitter:title', title); meta('og:description', desc); meta('twitter:description', desc); meta('og:url', host + '/'); set(/\n?<meta property="og:video[^>]*>/g, '');
  // (the address holds a key: no request from this page says it, not even to this site, where /in/ goes on to PostHog)
  html = html.replace(/<meta name="referrer"[^>]*>\n?/g, '').replace('<head>', () => `<head>\n${html.includes('<base href=') ? '' : '<base href="/">\n'}<meta name="referrer" content="no-referrer">\n<meta name="robots" content="noindex, nofollow">`);
  res.statusCode = 200; res.setHeader('content-type', 'text/html; charset=utf-8'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('x-robots-tag', 'noindex, nofollow');
  res.setHeader('cache-control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=120'); res.end(html);
}
async function viewPage(req, res, token, P) {
  const more = P.grp ? { grp: true, ...placesFor(P, 'v') } : {}, kept = 'public, max-age=0, s-maxage=30, stale-while-revalidate=120';
  if (!P.fl.length) return linkPage(req, res, { title: P.title || 'A group trip', desc: 'Everyone\u2019s flights, on one map.', path: '/t/' + token, cache: kept, boot: { k: 't', key: token, nm: P.title || '', who: P.names, v: P.v, fl: [], ap: {}, ...more }, say: P.title || 'Group trip' });
  const today = new Date().toISOString().slice(0, 10), fl = P.fl.slice().sort((a, b) => a.date.localeCompare(b.date)), main = fl.find((q) => q.date >= today) || fl[fl.length - 1], m = routeOf(main), kn = await known(fl).catch(() => fl.map(() => ({}))), pub = !!P.acc.pub;
  const L = fl.map((q, i) => { const x = routeOf(q); return { ...q, ...(x && x.r && !q.o ? { o: x.r.o.code, d: x.r.d.code } : {}), ...kn[i] }; }), ap = places(L), R = routeIn(L[fl.indexOf(main)], ap), F = flightSaid(m.f, R, main.date);
  const one = (q) => { const x = routeOf(q), r = x && routeIn(q, ap); return x ? `${spaced(x.f.code)}${r ? ` ${r.o.code} to ${r.d.code}` : ''}, ${short(q.date).replace(/^\w+, /, '')}` : ''; };
  const about = fl.length === 1 ? { title: P.title ? `${P.title}: ${F.title}` : F.title, desc: F.desc } : { title: `${P.title || 'A trip'}, ${fl.length} flights`, desc: `${L.slice(0, 6).map(one).filter(Boolean).join('; ')}${fl.length > 6 ? `; and ${fl.length - 6} more` : ''}.` };
  return linkPage(req, res, { ...about, img: flightPic(m.f, R, main.date), path: '/t/' + token, list: pub, cache: kept, boot: { k: 't', key: token, nm: P.title || '', who: P.names, v: P.v, fl: L, ap, ...more }, ...(P.grp ? { say: P.title || 'Group trip' } : first({ fl: L, ap }, P.title, true)) });
}

export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  try {
    if (q.has('page')) return await sharePage(req, res, q.get('page') || '');
    if (!kvOn()) return send(res, 503, { error: 'off' });
    const k = q.get('k') || '';
    if (req.method === 'GET') {
      if (!TOKEN_RE.test(k)) return send(res, 400, { error: 'bad' });
      const cur = await load(k); if (!cur) return send(res, 404, { error: 'gone' }, 'public, max-age=0, s-maxage=5');
      return send(res, 200, shown(cur.rec, cur.role), 'public, max-age=0, s-maxage=8, stale-while-revalidate=20');
    }
    if (req.method !== 'POST') { res.setHeader('allow', 'GET, POST'); return send(res, 405, { error: 'method' }); }
    const body = await readBody(req); if (!body) return send(res, 400, { error: 'bad' });
    if (!k) {
      if (!(await allow(req, 'pc', 30, 3600))) return send(res, 429, { error: 'slow' });
      const rec = await create(body); if (!rec) return send(res, 400, { error: 'bad' });
      return send(res, 200, shown(rec, 'o'));
    }
    if (!TOKEN_RE.test(k)) return send(res, 400, { error: 'bad' });
    if (!(await allow(req, 'po', 600, 3600))) return send(res, 429, { error: 'slow' });
    const r = await change(k, body.ops);
    if (r.gone) return send(res, 200, { gone: true });
    if (r.error) return send(res, r.error === 'gone' ? 404 : r.error === 'forbidden' ? 403 : r.error === 'busy' ? 409 : 400, { error: r.error });
    return send(res, 200, { ...shown(r.rec, r.role), ...(r.me == null ? {} : { me: r.me }) });
  } catch (e) {
    return send(res, 502, { error: 'store' });
  }
}
