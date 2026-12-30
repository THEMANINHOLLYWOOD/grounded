// The page behind every shared link (link.html), with what this link is about in its head, so that a message shows it, and with its first data
// inside, so that it does not have to ask. The page is shipped with the functions that serve it (vercel.json includeFiles).
import fs from 'node:fs';
import { origin } from './_kv.js';
import { fmtDate, spaced } from './_flight.js';
import { town } from '../flat.js';
import { sortMine, tripUrl, goes } from '../mine.js';
let PAGE = null;
async function shell(req) {
  if (PAGE) return PAGE; for (const f of [new URL('../link.html', import.meta.url), new URL('../../link.html', import.meta.url), process.cwd() + '/link.html']) { try { PAGE = fs.readFileSync(f, 'utf8'); return PAGE; } catch { /* the next */ } }
  const r = await fetch(origin(req) + '/link.html'); if (!r.ok) throw new Error('page'); return (PAGE = await r.text());
}
const attr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// about: { title, desc, img (a path on this site), path, boot, say and sub (the words that stand there until the script has come), ask (what the script will ask for first), status, cache, list: may search engines list it }
export async function linkPage(req, res, { title, desc, img = '', path = '/', boot = null, say = '', sub = '', ask = '', status = 200, cache = 'public, max-age=0, s-maxage=60, stale-while-revalidate=600', list = false }) {
  const host = origin(req), t = attr(title), d = attr(desc), pic = attr(img ? host + img : host + '/og-sky.jpg'), html = await shell(req);
  const head = `<title>${t} | Grounded</title>\n<meta name="description" content="${d}">\n<meta property="og:title" content="${t}">\n<meta property="og:description" content="${d}">\n<meta property="og:image" content="${pic}">\n<meta property="og:url" content="${attr(host + path)}">\n<meta name="twitter:title" content="${t}">\n<meta name="twitter:description" content="${d}">\n<meta name="twitter:image" content="${pic}">${ask ? `\n<link rel="preload" as="fetch" crossorigin="anonymous" href="${attr(ask)}">` : ''}${list ? '' : '\n<meta name="robots" content="noindex, nofollow">'}`;
  const out = html.replace(/<!--about-->[\s\S]*?<!--\/about-->/, () => head).replace(/(<script type="application\/json" id="boot">)[\s\S]*?(<\/script>)/, (_, a, b) => a + JSON.stringify(boot).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ') + b)
    .replace('<!--say--><!--/say-->', () => attr(say)).replace('<!--sub--><!--/sub-->', () => attr(sub));
  res.statusCode = status; res.setHeader('content-type', 'text/html; charset=utf-8'); res.setHeader('referrer-policy', 'no-referrer'); if (!list) res.setHeader('x-robots-tag', 'noindex, nofollow'); res.setHeader('cache-control', cache); res.end(out);
}
export const nameOf = (a) => town([a.code, a.name, a.city]); const day = (d) => fmtDate(d).replace(/^\w+, |, \d{4}$/g, '');
// the words that stand on a page of several flights until the script has come: the flight that counts now, else whose page it is; and what will be asked first
export function first({ fl = [], ap = {}, over = false }, who = '', one = false) {
  const { cur, next, flown } = sortMine(fl), q = cur || (one ? next[0] || flown[0] : null), nm = (c) => (ap[c] ? town(ap[c]) : c), [o, d] = q ? goes(q) : []; if (!o || !d) return { say: who || '' }; const s = q.code ? `${spaced(q.code)}, ` : '';
  const way = `${nm(o)} to ${nm(d)}`, ask = q.code && q.date.length === 10 ? tripUrl(q) : ''; if (over) return { say: fl.length > 1 ? 'These flights are over' : 'This flight is over', sub: `${s}${way}, ${day(q.date)}.`, ask };
  return { say: way, sub: q.date.length === 10 ? `${s}${day(q.date)}` : '', ask };
}
// how a flight is called in a message: "UA 1880, Philipsburg to Newark, Dec 25"
export const flightSaid = (f, r, date, from = null) => ({ title: `${spaced(f.code)}${r ? `, ${nameOf(r.o)} to ${nameOf(r.d)}` : from ? ` from ${nameOf(from)}` : ''}${date ? `, ${day(date)}` : ''}`, desc: 'Where the plane really is, where it came from and when it lands.' });
// the route of a flight in one of these lists, as rows of its airports name them: the one it flew, once that is known
export const routeIn = (q, ap) => { const [o, d] = goes(q).map((c) => { const a = ap[c]; return a ? { code: a[0], name: a[1], city: a[2] } : c ? { code: c, name: c, city: '' } : null; }); return o && d ? { o, d } : null; };
// (from: it left from there on a route no list has, so the picture names none)
export const flightPic = (f, r, date, from = null) => `/api/og?code=${encodeURIComponent(f.code)}${date ? '&date=' + date : ''}${r && /^[A-Z0-9]{3}$/.test(r.o.code) && /^[A-Z0-9]{3}$/.test(r.d.code) ? `&r=${r.o.code}-${r.d.code}` : from ? '&r=none' : ''}&c=2`;
