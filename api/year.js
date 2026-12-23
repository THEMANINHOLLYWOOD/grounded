// A shared year of flights (see /globe.js for what is in the link: airports, months and airlines, nothing else; nothing is stored).
//   GET /y/<link> (rewritten here as ?t=<link>) -> the year page, with this year's title and picture in its head
//   GET /api/year?img=<link> -> the preview picture, 1200 x 630
import fs from 'node:fs';
import { ImageResponse } from '@vercel/og';
import { origin } from './_kv.js';
import AIRPORTS from './_airports.json' with { type: 'json' };
import WORLD_ from '../world.json' with { type: 'json' };
import { YEAR, build, unpack, unpackWorld, frame, lens, num, plural, pt } from '../globe.js';
import { markSvg } from '../marks.js';
const BY = new Map(AIRPORTS.map((a) => [a[0], a])), ap = (c) => BY.get(c); let WORLD = null, PAGE = null;
async function page(req) {
  if (PAGE) return PAGE;
  for (const f of [new URL('../year.html', import.meta.url), process.cwd() + '/year.html']) { try { PAGE = fs.readFileSync(f, 'utf8'); break; } catch { /* next */ } }
  if (!PAGE) { const r = await fetch(origin(req) + '/year.html'); if (!r.ok) throw new Error('page'); PAGE = await r.text(); } return PAGE;
}
const attr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function globe(Y) {
  WORLD = WORLD || unpackWorld(WORLD_); const W = 760, H = 630, pts = Y.legs.length ? Y.legs.flatMap((l) => l.pts) : null, v = pts ? frame(pts, W - 130, H - 130, true) : frame([pt(39, -97)], W, H), R = pts ? v.R : 300, L = lens(v.c, v.tilt, R, W / 2, H / 2), f = (n) => n.toFixed(1);
  const ring = (r) => { let s = '', any = false, pen = false; for (let i = 0; i < r.f.length; i += 5) { const p = [r.f[i], r.f[i + 1], r.f[i + 2]]; let [x, y, z] = L.to(p); if (z < 0) { if (r.line) { pen = false; continue; } const u = x - L.px, w = y - L.py, k = R / (Math.hypot(u, w) || 1); x = L.px + u * k; y = L.py + w * k; } else any = true; s += (pen ? 'L' : 'M') + f(x) + ' ' + f(y); pen = true; } return any ? s + (r.line ? '' : 'Z') : ''; };
  const land = WORLD.land.map(ring).join(''), st = R > 500 ? WORLD.lines.map(ring).join('') : '', arch = Y.legs.map((l) => { let s = '', pen = false; for (const p of l.pts) { const q = L.to(p); if (q[3]) { pen = false; continue; } s += (pen ? 'L' : 'M') + f(q[0]) + ' ' + f(q[1]); pen = true; } return s; }).join('');
  const stand = [], used = []; for (const p of Y.places.slice().sort((a, b) => b.n - a.n)) { const q = L.to(p.v), r = [q[0] - 42, q[1] - 84, q[0] + 42, q[1] + 6]; if (q[2] < 0.06 || r[1] < 4 || r[2] > W - 4 || stand.length >= 7 || used.some((o) => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1])) continue; used.push(r); stand.push([p, q]); } stand.sort((a, b) => a[1][1] - b[1][1]);
  const dots = Y.places.filter((p) => !stand.some((s) => s[0] === p)).map((p) => L.to(p.v)).filter((q) => q[2] > 0.02).map((q) => `<circle cx="${f(q[0])}" cy="${f(q[1])}" r="6" fill="#f29a1f" stroke="#fff" stroke-width="2.5"/>`).join('') + stand.map(([p, q]) => markSvg(p.code, q[0], q[1], 82)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><circle cx="${f(L.px)}" cy="${f(L.py)}" r="${f(R)}" fill="#fbfaf8"/><path d="${land}" transform="translate(0 5)" fill="#dedbd3"/><path d="${land}" fill="#eeece6" stroke="#fff" stroke-width="1.2"/><path d="${st}" fill="none" stroke="#fff" stroke-width="1"/><path d="${arch}" fill="none" stroke="#ff6b4a" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>${dots}</svg>`;
}
const h = (style, ...children) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children } });
function card(Y) {
  const n = Y.legs.length, grey = 'rgba(22,25,29,.58)';
  return h({ width: 1200, height: 630, background: '#fff', position: 'relative', color: '#16191d' }, { type: 'img', props: { src: 'data:image/svg+xml;base64,' + Buffer.from(globe(Y)).toString('base64'), width: 760, height: 630, style: { position: 'absolute', right: 0, top: 0 } } },
    h({ flexDirection: 'column', justifyContent: 'space-between', width: 460, padding: '64px 0 56px 64px' }, h({ flexDirection: 'column' }, h({ fontSize: 22, letterSpacing: 6, color: grey }, `GROUNDED ${YEAR}`), h({ fontSize: n ? 150 : 76, lineHeight: 1, marginTop: 30, letterSpacing: -4 }, n ? String(n) : 'Your year in the air'), n ? h({ fontSize: 44, marginTop: 4 }, plural(n, 'flight')) : ''),
      h({ flexDirection: 'column', fontSize: 28 }, n ? h({}, `${num(Y.mi)} miles`) : '', n ? h({ color: grey, marginTop: 6 }, `${Y.cities} ${plural(Y.cities, 'city', 'cities')}${Y.countries > 1 ? `, ${Y.countries} countries` : ''}`) : '', h({ fontSize: 20, marginTop: 22, color: grey }, `grounded.inchipala.com/${YEAR}`))));
}
export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  try {
    if (q.has('img')) { const Y = build(unpack(q.get('img')), ap), b = Buffer.from(await new ImageResponse(card(Y), { width: 1200, height: 630 }).arrayBuffer()); res.statusCode = 200; res.setHeader('content-type', 'image/png'); res.setHeader('cache-control', 'public, max-age=86400, s-maxage=31536000'); res.end(b); return; }
    const token = (q.get('t') || '').replace(/[^\w-]/g, ''), Y = build(unpack(token), ap), n = Y.legs.length, host = origin(req); let html = await page(req);
    if (n) { const title = `${n} ${plural(n, 'flight')} in ${YEAR}`, desc = `${num(Y.mi)} miles and ${Y.cities} ${plural(Y.cities, 'city', 'cities')}, on one globe. Watch it, then make yours.`, meta = (k, v) => { html = html.replace(new RegExp(`(<meta (?:name|property)="${k}" content=")[^"]*"`), (_, a) => `${a}${attr(v)}"`); };
      html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${attr(title)} · Grounded</title>`); meta('description', desc); meta('og:title', title); meta('og:description', desc); meta('og:image', `${host}/api/year?img=${token}`); meta('og:url', `${host}/y/${token}`); }
    html = html.replace('<head>', () => '<head>\n<meta name="robots" content="noindex, nofollow">');
    res.statusCode = 200; res.setHeader('content-type', 'text/html; charset=utf-8'); res.setHeader('x-robots-tag', 'noindex, nofollow'); res.setHeader('cache-control', 'public, max-age=0, s-maxage=300'); res.end(html);
  } catch (e) { console.error('year', e.message); res.statusCode = 500; res.setHeader('cache-control', 'no-store'); res.end('could not open this year'); }
}
