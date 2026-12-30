// GET /api/og?code=UA1880&date=2026-11-20 : the picture of one flight, for the message a link is sent in (1200 x 630): its number, the two
// cities and the way between them on the map. &r=SXM-EWR names the airports when the route was not in the recordings, &r=none says that its route is not known.
// GET /api/og?n=<name>&v=<version> : the picture of a person's page: their name and everywhere they have flown.
// The flight's own picture carries its times and where the plane is when that is known at this moment, so it is kept only for minutes on its day.
// Drawn with @vercel/og (satori + resvg) and kept at the edge.
import { ImageResponse } from '@vercel/og';
import { parseCode, validDate, lookup, givenRoute, fmtDate, spaced } from './_flight.js';
import { find, slug, places } from './_name.js';
import { known, trip } from './_trip.js';
import { arc, facts, INK as DARK } from '../slip.js';
import { goes } from '../mine.js';
import { build, town, plural } from '../flat.js';
import { paper, paperImg } from './_paper.js';
const h = (type, style, ...children) => ({ type, props: { style, children: children.length === 1 ? children[0] : children } });
// the one flight as flat.js wants it: airport rows of code, name, city, country, latitude, longitude
const legs = (r) => { const row = (a) => [a.code, a.name, a.city, a.country || '', a.lat, a.lon], M = r ? new Map([[r.o.code, row(r.o)], [r.d.code, row(r.d)]]) : new Map(); return build(r ? [{ o: r.o.code, d: r.d.code }] : [], (c) => M.get(c)); };
const INK = '#16191d', GREY = 'rgba(22,25,29,.58)', SITE = 'grounded.inchipala.com', BROWN = 'rgb(134,122,106)', col = (style, ...c) => h('div', { display: 'flex', flexDirection: 'column', ...style }, ...c);
const size = (words, big) => { const n = Math.max(...words.map((w) => w.length)); return Math.round(Math.min(big, 440 / (n * 0.54))); }; // one line for each word, however long
const frame = (Y, top, low) => h('div', { display: 'flex', width: 1200, height: 630, background: '#fbf6ea', color: INK, position: 'relative' }, paperImg(paper(Y)), col({ width: 520, padding: '60px 0 56px 64px', justifyContent: 'space-between' }, col({}, ...top), col({ fontSize: 26, color: GREY }, ...low)));
// one flight: the same card as on the page (slip.js), with its times and the plane at its place when they are known at this moment
export function card(f, date, r, F = null) {
  const o = F ? F.from : r ? town([r.o.code, r.o.name, r.o.city]) : '', d = F ? F.to : r ? town([r.d.code, r.d.name, r.d.city]) : '', S = { code: f ? spaced(f.code) : 'A flight', st: date ? fmtDate(date).replace(/, \d{4}$/, '') : '', tone: BROWN, o: r ? r.o.code : '', d: r ? r.d.code : '', t0: '', t1: '', mid: '', k: 0, cells: [], ...F };
  const row = (style, ...c) => h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center', ...style }, ...c), t = (s, style) => h('div', { display: 'flex', ...style }, s || ' '), side = (s, i, n) => (i === 0 ? 'flex-start' : i === n - 1 ? 'flex-end' : 'center'), px = (s, big) => Math.round(Math.min(big, 470 / (s.length * 0.55)));
  const way = `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="176" viewBox="0 0 440 176">${arc(44, 396, 138, 96, S.k, { w: 6, s: 2.4 })}</svg>`, img = { type: 'img', props: { src: 'data:image/svg+xml;base64,' + Buffer.from(way).toString('base64'), width: 440, height: 176, style: {} } }, tall = S.cells.length > 0;
  return h('div', { display: 'flex', width: 1200, height: 630, background: '#f6eedc', alignItems: 'center', justifyContent: 'center' }, col({ width: 1096, height: 540, padding: '40px 60px 38px', justifyContent: 'space-between', borderRadius: 64, background: 'linear-gradient(180deg, #fffdf7, #faf1de)', border: '2px solid #fff', boxShadow: '0 20px 60px rgba(168,127,69,.2)', color: DARK },
    row({ fontSize: 38 }, t(S.code), t(S.st, { color: S.tone })),
    S.o ? col({}, row({ alignItems: 'flex-end' }, t(S.o, { fontSize: 108, letterSpacing: -3, lineHeight: 1 }), img, t(S.d || '...', { fontSize: 108, letterSpacing: -3, lineHeight: 1 })), row({ marginTop: 10, fontSize: 36 }, t(S.t0), t(S.mid, { color: BROWN, fontSize: 32 }), t(S.t1)), row({ marginTop: 0, color: BROWN }, t(o, { fontSize: px(o, 30) }), t(d, { fontSize: px(d, 30) }))) : t('Follow it live', { fontSize: 84 }),
    tall ? row({}, ...S.cells.map(([l, v], i) => col({ alignItems: side(l, i, S.cells.length) }, t(l, { fontSize: 26, color: BROWN }), t(v, { fontSize: 34, marginTop: 4 })))) : t(SITE, { fontSize: 28, color: BROWN })));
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
    const f = parseCode(q.get('code')), date = validDate(q.get('date')), r = f && q.get('r') !== 'none' ? givenRoute(f, q.get('r')) || lookup(f).route : null; 
    const days = date ? (Date.parse(date) - Date.now()) / 86400000 : 9, T = f && days < 1.5 ? await Promise.race([trip({ code: f.code, date, r: r ? `${r.o.code}-${r.d.code}` : '' }), new Promise((ok) => setTimeout(ok, 4000))]).catch(() => null) : null, F = T && T.o && T.d ? facts(T) : null; // (a message waits only so long for its picture)
    return await draw(res, card(f, date, r, F), F && F.st === 'Landed' && days < -2 ? 'public, max-age=86400, s-maxage=31536000, immutable' : days < 1.5 && days > -3 ? 'public, max-age=60, s-maxage=120' : 'public, max-age=3600, s-maxage=43200, stale-while-revalidate=604800');
  } catch (e) { console.error('og', e.message); res.statusCode = 500; res.setHeader('cache-control', 'no-store'); res.end('could not draw this'); }
}
