// GET /api/og?code=UA1880&date=2026-11-20 : the share image for one flight (1200 x 630 PNG): the flight number, the route and
// the map with the path, drawn the way the page draws it. Rendered with @vercel/og (satori + resvg) and cached hard at the CDN.
// It never reads anything but the flight number, the date and, when the route was not in the recordings, the two airports (&r=SXM-EWR).
import { ImageResponse } from '@vercel/og';
import { parseCode, validDate, lookup, givenRoute, kmBetween, fmtDate, spaced } from './_flight.js';
import { build, town } from '../flat.js';
import { paper, paperImg } from './_paper.js';
const h = (type, style, ...children) => ({ type, props: { style, children: children.length === 1 ? children[0] : children } });
// the one flight as flat.js wants it: airport rows of code, name, city, country, latitude, longitude
const legs = (r) => { const row = (a) => [a.code, a.name, a.city, a.country || '', a.lat, a.lon], M = r ? new Map([[r.o.code, row(r.o)], [r.d.code, row(r.d)]]) : new Map(); return build(r ? [{ o: r.o.code, d: r.d.code }] : [], (c) => M.get(c)); };
export function card(f, date, r) {
  const label = { fontSize: 22, letterSpacing: 6, color: 'rgba(22,25,29,.5)', textTransform: 'uppercase' };
  const left = h('div', { display: 'flex', flexDirection: 'column', width: 470, padding: '64px 0 56px 64px', justifyContent: 'space-between' },
    h('div', { display: 'flex', flexDirection: 'column' },
      h('div', label, 'Grounded · a flight'),
      h('div', { fontSize: !f || spaced(f.code).length <= 5 ? 112 : spaced(f.code).length <= 7 ? 92 : 74, fontWeight: 700, letterSpacing: -2, marginTop: 34, color: '#16191d', lineHeight: 1, whiteSpace: 'nowrap' }, f ? spaced(f.code) : 'Your flight'), // one line, however long the number
      r ? h('div', { display: 'flex', alignItems: 'center', fontSize: 52, marginTop: 26, color: '#16191d' }, r.o.code, h('div', { color: '#ff6b4a', margin: '0 18px', display: 'flex' }, '→'), r.d.code) : h('div', { fontSize: 30, marginTop: 26, color: 'rgba(22,25,29,.55)' }, 'route to be confirmed'),
      r ? h('div', { fontSize: 24, marginTop: 14, color: 'rgba(22,25,29,.55)' }, `${town([0, r.o.name, r.o.city])} to ${town([0, r.d.name, r.d.city])}`) : ''),
    h('div', { display: 'flex', flexDirection: 'column' },
      date ? h('div', { fontSize: 28, color: '#16191d' }, fmtDate(date)) : '',
      r ? h('div', { fontSize: 22, marginTop: 8, color: 'rgba(22,25,29,.5)' }, `${Math.round(kmBetween([r.o.lat, r.o.lon], [r.d.lat, r.d.lon])).toLocaleString('en-US')} km · about ${Math.floor(r.dur / 60)} h ${String(r.dur % 60).padStart(2, '0')} m`) : '',
      h('div', { fontSize: 20, marginTop: 22, color: 'rgba(22,25,29,.4)' }, 'grounded.inchipala.com')));
  return h('div', { display: 'flex', width: 1200, height: 630, background: '#fff', fontFamily: 'sans-serif', position: 'relative' }, paperImg(paper(legs(r), { plane: true })), left);
}
export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams, f = parseCode(q.get('code')), date = validDate(q.get('date')), r = f ? givenRoute(f, q.get('r')) || lookup(f).route : null;
  try {
    const img = new ImageResponse(card(f, date, r), { width: 1200, height: 630 }), buf = Buffer.from(await img.arrayBuffer());
    res.statusCode = 200; res.setHeader('content-type', 'image/png'); res.setHeader('cache-control', 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800, immutable'); res.end(buf);
  } catch (e) { res.statusCode = 500; res.setHeader('cache-control', 'no-store'); res.end('could not draw this flight'); }
}
