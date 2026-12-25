// GET /api/og?code=UA1880&date=2026-11-20 : the picture of one flight, for the message a link is sent in (1200 x 630): its number, the two
// cities and the way between them on the map. &r=SXM-EWR names the airports when the route was not in the recordings, &r=none says that its route is not known.
// GET /api/og?n=<name>&v=<version> : the picture of a person's page: their name and everywhere they have flown.
// Drawn with @vercel/og (satori + resvg) and kept at the edge; it never reads anything else.
import { ImageResponse } from '@vercel/og';
import { parseCode, validDate, lookup, givenRoute, fmtDate, spaced } from './_flight.js';
import { find, slug, places } from './_name.js';
import { known } from './_trip.js';
import { goes } from '../mine.js';
import { build, town, plural } from '../flat.js';
import { paper, paperImg } from './_paper.js';
const h = (type, style, ...children) => ({ type, props: { style, children: children.length === 1 ? children[0] : children } });
// the one flight as flat.js wants it: airport rows of code, name, city, country, latitude, longitude
const legs = (r) => { const row = (a) => [a.code, a.name, a.city, a.country || '', a.lat, a.lon], M = r ? new Map([[r.o.code, row(r.o)], [r.d.code, row(r.d)]]) : new Map(); return build(r ? [{ o: r.o.code, d: r.d.code }] : [], (c) => M.get(c)); };
const INK = '#16191d', GREY = 'rgba(22,25,29,.58)', SITE = 'grounded.inchipala.com', col = (style, ...c) => h('div', { display: 'flex', flexDirection: 'column', ...style }, ...c);
const size = (words, big) => { const n = Math.max(...words.map((w) => w.length)); return Math.round(Math.min(big, 440 / (n * 0.54))); }; // one line for each word, however long
const frame = (Y, top, low) => h('div', { display: 'flex', width: 1200, height: 630, background: '#fff', color: INK, position: 'relative' }, paperImg(paper(Y)), col({ width: 520, padding: '60px 0 56px 64px', justifyContent: 'space-between' }, col({}, ...top), col({ fontSize: 26, color: GREY }, ...low)));
export function card(f, date, r) {
  const a = r && town([r.o.code, r.o.name, r.o.city]), b = r && town([r.d.code, r.d.name, r.d.city]), px = r ? size([a, b], 84) : 84;
  return frame(legs(r), r ? [h('div', { fontSize: px, lineHeight: 1.08, letterSpacing: -px * 0.03 }, a), h('div', { display: 'flex', fontSize: px, lineHeight: 1.08, letterSpacing: -px * 0.03 }, b)] : [h('div', { fontSize: 84, lineHeight: 1.08, letterSpacing: -2.5 }, f ? spaced(f.code) : 'A flight')],
    [h('div', { color: INK, fontSize: 30 }, [r && f ? spaced(f.code) : '', date ? fmtDate(date).replace(/, \d{4}$/, '') : ''].filter(Boolean).join(', ') || ' '), h('div', { marginTop: 8 }, SITE)]);
}
function person(V) {
  const Y = build(V.fl.map((q) => { const [o, d] = goes(q); return { ...q, o, d }; }).filter((q) => q.o && q.d).slice(0, 200), (c) => V.ap[c]), n = V.fl.length, nm = V.nm || V.n, px = size(nm.split(/\s+/), 104);
  return frame(Y, nm.split(/\s+/).slice(0, 3).map((w) => h('div', { fontSize: px, lineHeight: 1.06, letterSpacing: -px * 0.03 }, w)), [h('div', { color: INK, fontSize: 30 }, n ? `${n} ${plural(n, 'flight')}, ${Y.cities} ${plural(Y.cities, 'city', 'cities')}` : 'Flights'), h('div', { marginTop: 8 }, `${SITE}/${V.n}`)]);
}
async function draw(res, tree, cache) {
  const buf = Buffer.from(await new ImageResponse(tree, { width: 1200, height: 630 }).arrayBuffer()); res.statusCode = 200; res.setHeader('content-type', 'image/png'); res.setHeader('cache-control', cache); res.end(buf);
}
export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  try {
    if (q.has('n')) { const rec = await find(slug(q.get('n'))); if (!rec || rec.k !== 'p' || !rec.pub) { res.statusCode = 404; res.setHeader('cache-control', 'public, max-age=0, s-maxage=30'); return res.end('nothing here'); }
      const fl = rec.fl.filter((x) => x.date <= new Date().toISOString().slice(0, 10)), kn = await known(fl), L = fl.map((x, i) => ({ ...x, ...kn[i] })); return await draw(res, person({ n: rec.n, nm: rec.nm, fl: L, ap: places(L) }), 'public, max-age=600, s-maxage=86400'); }
    const f = parseCode(q.get('code')), date = validDate(q.get('date')), r = f && q.get('r') !== 'none' ? givenRoute(f, q.get('r')) || lookup(f).route : null; return await draw(res, card(f, date, r), 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800, immutable');
  } catch (e) { console.error('og', e.message); res.statusCode = 500; res.setHeader('cache-control', 'no-store'); res.end('could not draw this'); }
}
