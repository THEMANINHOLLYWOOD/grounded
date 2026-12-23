// Shared plans (see _plan.js).
//   POST /api/plan                {title?, names?, group?, fl:[{code,date,o?,d?,t?}]}  -> a new plan (a group trip may start with no flights); the answer carries its three links
//   GET  /api/plan?k=<link>       -> {role, plan, links}: the plan as this link may see it
//   POST /api/plan?k=<link>       {ops:[...]} -> the plan after the changes (add, del, thread, title, name, join; the owner also access, reset, delete)
//   GET  /t/<link> (rewritten here as ?page=<link>) -> the page itself; a view link's preview shows the flights, an owner or edit
//        link's never does, and only a plan the owner made public may be listed by search engines
import fs from 'node:fs';
import { kvOn, allow, readBody, send, origin } from './_kv.js';
import { create, load, change, shown, TOKEN_RE } from './_plan.js';
import { parseCode, lookup, givenRoute, fmtDate, spaced } from './_flight.js';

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
  let html = await page(req), found = null;
  if (kvOn() && TOKEN_RE.test(token)) { try { found = await load(token); } catch { found = null; } }
  const host = origin(req), set = (re, rep) => { html = html.replace(re, rep); };
  const invited = found && found.role === 'e' && found.rec.grp; // an invitation says what it is for, and nothing about who is going
  const rich = found && found.role === 'v' && token === found.rec.k.view && found.rec.fl.length; // only the view link describes the plan
  let title = 'A flight shared with you', desc = 'Open it to follow the flight live on Grounded: where it is now, and whether it is running late.', img = '';
  if (rich) {
    const P = found.rec, today = new Date().toISOString().slice(0, 10), fl = P.fl.slice().sort((a, b) => a.date.localeCompare(b.date)), main = fl.find((q) => q.date >= today) || fl[fl.length - 1], m = routeOf(main);
    const one = (q) => { const x = routeOf(q); return x ? `${spaced(x.f.code)}${x.r ? ` ${x.r.o.code} → ${x.r.d.code}` : ''} ${short(q.date)}` : ''; };
    if (fl.length === 1 && m) {
      title = `${P.title ? P.title + ' · ' : ''}${spaced(m.f.code)}${m.r ? ` · ${m.r.o.code} → ${m.r.d.code}` : ''} · ${short(main.date)}`;
      desc = m.r ? `Follow ${spaced(m.f.code)} from ${m.r.o.city || m.r.o.name} to ${m.r.d.city || m.r.d.name} on ${fmtDate(main.date)}, live: where it is now, and whether it is running late.` : `Follow ${spaced(m.f.code)} on ${fmtDate(main.date)}, live on Grounded.`;
    } else {
      title = `${P.title || 'A trip'} · ${fl.length} flights`;
      desc = `${fl.slice(0, 6).map(one).filter(Boolean).join(' · ')}${fl.length > 6 ? ` · and ${fl.length - 6} more` : ''}. Follow each one live on Grounded.`;
    }
    if (m) img = `${host}/api/og?code=${encodeURIComponent(m.f.code)}&date=${main.date}${m.given ? `&r=${m.r.o.code}-${m.r.d.code}` : ''}`;
  }
  if (invited) { title = `Join ${found.rec.title || 'a group trip'}`; desc = 'Add your flight and see everyone on one live map: who is in the air, who is late, who has landed.'; }
  set(/<title>[^<]*<\/title>/, `<title>${attr(title)} · Grounded</title>`);
  set(/(<meta name="description" content=")[^"]*"/, `$1${attr(desc)}"`);
  set(/(<meta property="og:title" content=")[^"]*"/, `$1${attr(title)}"`); set(/(<meta name="twitter:title" content=")[^"]*"/, `$1${attr(title)}"`);
  set(/(<meta property="og:description" content=")[^"]*"/, `$1${attr(desc)}"`); set(/(<meta name="twitter:description" content=")[^"]*"/, `$1${attr(desc)}"`);
  if (img) { set(/(<meta property="og:image" content=")[^"]*"/, `$1${attr(img)}"`); set(/(<meta name="twitter:image" content=")[^"]*"/, `$1${attr(img)}"`); }
  set(/(<meta property="og:url" content=")[^"]*"/, `$1${attr(host + (rich ? '/t/' + token : '/'))}"`); // an owner or edit link is never written into the page
  set(/\n?<meta property="og:video[^>]*>/g, '');
  const pub = !!(rich && found.rec.acc.pub);
  const head = `<head>\n${html.includes('<base href=') ? '' : '<base href="/">\n'}<meta name="referrer" content="same-origin">${pub ? '' : '\n<meta name="robots" content="noindex, nofollow">'}`;
  html = html.replace('<head>', head);
  res.statusCode = 200; res.setHeader('content-type', 'text/html; charset=utf-8'); res.setHeader('referrer-policy', 'same-origin');
  if (!pub) res.setHeader('x-robots-tag', 'noindex, nofollow');
  res.setHeader('cache-control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=120'); res.end(html);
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
