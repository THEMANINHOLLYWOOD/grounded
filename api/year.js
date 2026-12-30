// A shared year of flights (see /flat.js for what is in the link: airports, months and airlines, nothing else; nothing is stored).
//   GET /y/<link> (rewritten here as ?t=<link>) -> the year page, with this year's title and picture in its head
//   GET /api/year?img=<link> -> the preview picture, 1200 x 630
import fs from 'node:fs';
import { ImageResponse } from '@vercel/og';
import { origin } from './_kv.js';
import AIRPORTS from './_airports.json' with { type: 'json' };
import { YEAR, build, unpack, num, plural } from '../flat.js';
import { paper, paperImg } from './_paper.js';
const BY = new Map(AIRPORTS.map((a) => [a[0], a])), ap = (c) => BY.get(c); let PAGE = null;
async function page(req) {
  if (PAGE) return PAGE;
  for (const f of [new URL('../year.html', import.meta.url), process.cwd() + '/year.html']) { try { PAGE = fs.readFileSync(f, 'utf8'); break; } catch { /* next */ } }
  if (!PAGE) { const r = await fetch(origin(req) + '/year.html'); if (!r.ok) throw new Error('page'); PAGE = await r.text(); } return PAGE;
}
const attr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const h = (style, ...children) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children } });
function card(Y) {
  const n = Y.legs.length, grey = 'rgba(22,25,29,.58)';
  return h({ width: 1200, height: 630, background: '#f6f7f8', position: 'relative', color: '#16191d' }, paperImg(paper(Y)),
    h({ flexDirection: 'column', justifyContent: 'space-between', width: 460, padding: '64px 0 56px 64px' }, h({ flexDirection: 'column' }, h({ fontSize: 22, letterSpacing: 6, color: grey }, `GROUNDED ${YEAR}`), h({ fontSize: n ? 150 : 76, lineHeight: 1, marginTop: 30, letterSpacing: -4 }, n ? String(n) : 'Your year in the air'), n ? h({ fontSize: 44, marginTop: 4 }, plural(n, 'flight')) : ''),
      h({ flexDirection: 'column', fontSize: 28 }, n ? h({}, `${num(Y.mi)} miles`) : '', n ? h({ color: grey, marginTop: 6 }, `${Y.cities} ${plural(Y.cities, 'city', 'cities')}${Y.countries > 1 ? `, ${Y.countries} countries` : ''}`) : '', h({ fontSize: 20, marginTop: 22, color: grey }, `grounded.inchipala.com/${YEAR}`))));
}
export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  try {
    if (q.has('img')) { const Y = build(unpack(q.get('img')), ap), b = Buffer.from(await new ImageResponse(card(Y), { width: 1200, height: 630 }).arrayBuffer()); res.statusCode = 200; res.setHeader('content-type', 'image/png'); res.setHeader('cache-control', 'public, max-age=86400, s-maxage=31536000'); res.end(b); return; }
    const token = (q.get('t') || '').replace(/[^\w-]/g, ''), Y = build(unpack(token), ap), n = Y.legs.length, host = origin(req); let html = await page(req);
    if (n) { const title = `${n} ${plural(n, 'flight')} in ${YEAR}`, desc = `${num(Y.mi)} miles and ${Y.cities} ${plural(Y.cities, 'city', 'cities')}, on one map. Watch it, then make yours.`, meta = (k, v) => { html = html.replace(new RegExp(`(<meta (?:name|property)="${k}" content=")[^"]*"`), (_, a) => `${a}${attr(v)}"`); };
      html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${attr(title)} · Grounded</title>`); meta('description', desc); meta('og:title', title); meta('og:description', desc); meta('og:image', `${host}/api/year?img=${token}`); meta('og:url', `${host}/y/${token}`); }
    html = html.replace('<head>', () => '<head>\n<meta name="robots" content="noindex, nofollow">');
    res.statusCode = 200; res.setHeader('content-type', 'text/html; charset=utf-8'); res.setHeader('x-robots-tag', 'noindex, nofollow'); res.setHeader('cache-control', 'public, max-age=0, s-maxage=300'); res.end(html);
  } catch (e) { console.error('year', e.message); res.statusCode = 500; res.setHeader('cache-control', 'no-store'); res.end('could not open this year'); }
}
