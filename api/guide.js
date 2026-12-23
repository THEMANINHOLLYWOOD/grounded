// GET /api/guide?city=Lisbon&lat=38.77&lon=-9.13[&k=hair] : where to stay, eat, drink and what to do in a city, and where to get a haircut.
// Stays, food and sights are the picks of Wikivoyage's volunteer editors (CC BY-SA 4.0). Hair salons and barbers are from
// OpenStreetMap (ODbL), which has no ratings, so they come with the complete entries first and are never called the best.
// Nothing about the person asking is used or kept: only the city's name reaches Wikivoyage, only its middle OpenStreetMap.
import { kv, kvOn } from './_kv.js';
const UA = { 'user-agent': 'grounded-viewer (non-commercial; grounded.inchipala.com)' }, WV = 'https://en.wikivoyage.org/w/api.php?';
const gcKm = (a, b, c, d) => { const R = Math.PI / 180, h = Math.sin((c - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin((d - b) * R / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); };
let calm = 0; // Wikivoyage asked for quiet until then
async function wv(q) { if (Date.now() < calm) throw new Error('the guide is busy'); const r = await fetch(WV + new URLSearchParams({ format: 'json', formatversion: '2', redirects: '1', ...q }), { headers: UA, signal: AbortSignal.timeout(9000) }); if (r.status === 429 || r.status === 503) { calm = Date.now() + Math.min(300, Math.max(5, +r.headers.get('retry-after') || 30)) * 1000; throw new Error('the guide is busy'); } if (!r.ok) throw new Error(r.status + ' from wikivoyage'); return r.json(); }
async function pages(titles) { // up to 20 pages' text and place in one request
  const out = []; if (!titles.length) return out; const j = await wv({ action: 'query', prop: 'revisions|coordinates', rvprop: 'content', rvslots: 'main', colimit: '50', titles: titles.slice(0, 20).join('|') });
  for (const p of (j.query && j.query.pages) || []) if (!p.missing && p.revisions) out.push({ title: p.title, text: p.revisions[0].slots.main.content, at: p.coordinates && p.coordinates[0] ? [p.coordinates[0].lat, p.coordinates[0].lon] : null }); return out;
}
// ---- reading the listings
export const plain = (s) => String(s || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[https?:\S+\s+([^\]]+)\]/g, '$1').replace(/\{\{\s*(EUR|USD|GBP|JPY)\s*\|\s*([^|}]*)[^}]*\}\}/gi, (_, c, v) => ({ EUR: '€', USD: '$', GBP: '£', JPY: '¥' })[c.toUpperCase()] + v.trim()).replace(/\{\{\s*(?:CAD|AUD|convert|km|mile|m)\s*\|\s*([^|}]*)[^}]*\}\}/gi, '$1').replace(/\{\{[^{}]*\}\}/g, '').replace(/<[^>]+>/g, '').replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ').replace(/&ndash;/g, '–').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const KIND = { see: 'do', do: 'do', eat: 'eat', drink: 'drink', sleep: 'sleep' }, HEAD = [[/^sleep/i, 'sleep'], [/^eat/i, 'eat'], [/^drink/i, 'drink'], [/^(see|do)\b/i, 'do']];
export function listings(text) {
  const out = []; let sec = '', sub = ''; const re = /^==\s*([^=].*?)\s*==\s*$|^===+\s*(.*?)\s*===+\s*$|\{\{\s*(see|do|eat|drink|sleep|listing)\s*\|/gim; let m;
  while ((m = re.exec(text))) {
    if (m[1]) { const h = HEAD.find((x) => x[0].test(m[1])); sec = h ? h[1] : ''; sub = ''; continue; } if (m[2] != null) { sub = plain(m[2]); continue; }
    let d = 2, i = re.lastIndex, a = i; for (; i < text.length && d > 0; i++) { if (text[i] === '{' && text[i + 1] === '{') { d += 2; i++; } else if (text[i] === '}' && text[i + 1] === '}') { d -= 2; i++; } } const body = text.slice(a, i - 2); re.lastIndex = i;
    const f = {}; let depth = 0, cur = ''; const push = () => { const q = cur.indexOf('='); if (q > 0) f[cur.slice(0, q).trim().toLowerCase()] = cur.slice(q + 1).trim(); cur = ''; };
    for (let k = 0; k < body.length; k++) { const c = body[k]; if ((c === '[' || c === '{') && body[k + 1] === c) depth++; else if ((c === ']' || c === '}') && body[k + 1] === c && depth > 0) depth--; if (c === '|' && depth <= 0) push(); else cur += c; } push();
    const t = m[3].toLowerCase(), kind = t === 'listing' ? KIND[(f.type || '').toLowerCase()] || sec : KIND[t], name = plain(f.name); if (!kind || !name || name.length > 90) continue; if (/\bclosed (permanently|for good)\b|permanently closed/i.test(f.content || '')) continue;
    const la = parseFloat(f.lat), lo = parseFloat(f.long); let note = plain(f.content); if (note.length > 170) { const c = note.slice(0, 170), e = Math.max(c.lastIndexOf('. ') + 1, 0); note = e > 60 ? c.slice(0, e) : c.replace(/\s+\S*$/, '') + '…'; }
    out.push({ kind, sub: kind === 'do' && t === 'see' ? 'see' : /^(budget|mid-?range|splurge)$/i.test(sub) ? sub.toLowerCase().replace('mid-range', 'mid') : '', name, note, price: plain(f.price).slice(0, 40), url: /^https?:\/\//.test(f.url || '') ? f.url.split(/\s/)[0] : '', ll: Number.isFinite(la) && Number.isFinite(lo) ? [Math.round(la * 1e4) / 1e4, Math.round(lo * 1e4) / 1e4] : null, seen: f.lastedit || '' });
  }
  return out;
}
export function districts(title, text) { // the pages below this one, those named most first; else the boroughs its own list names
  const n = new Map(), re = /\[\[([^\]|#]+)/g; let m; while ((m = re.exec(text))) { const t = m[1].trim(); if (t.startsWith(title + '/')) n.set(t, (n.get(t) || 0) + 1); }
  if (n.size) return [...n].sort((a, b) => b[1] - a[1]).map((x) => x[0]); return [...text.matchAll(/region\d+name\s*=\s*\[\[([^\]|#]+)/g)].map((x) => x[1].trim());
}
// the picks: complete entries first (a place on the map, a description, a website, checked lately), then nearer the middle
const score = (x, c) => (x.ll ? 2 : 0) + (x.sub === 'see' ? 1 : 0) + (x.note ? 2 : 0) + (x.url ? 1 : 0) + (x.seen > '2024' ? 1.5 : x.seen > '2021' ? 0.7 : 0) - (x.ll && c ? Math.min(3, gcKm(c[0], c[1], x.ll[0], x.ll[1]) / 6) : 1);
async function city(name, at) {
  let P = (await pages([name]))[0]; const far = (p) => p.at && at && gcKm(p.at[0], p.at[1], at[0], at[1]) > 160;
  if (!P || far(P) || /\{\{\s*disamb/i.test(P.text)) { // another place of that name, or none: the pages near the airport that begin with it
    const g = await wv({ action: 'query', list: 'geosearch', gscoord: at.join('|'), gsradius: '10000', gslimit: '50' }).catch(() => ({})), near = ((g.query && g.query.geosearch) || []).map((x) => x.title.split('/')[0]), s = await wv({ action: 'query', list: 'search', srsearch: `intitle:"${name.replace(/"/g, '')}"`, srlimit: '10' }).catch(() => ({})), c = [...new Set([...((s.query && s.query.search) || []).map((x) => x.title.split('/')[0]), ...near])];
    P = (await pages(c)).filter((p) => p.at && !far(p) && !/\{\{\s*(disamb|pagebanner[^}]*airport)/i.test(p.text)).sort((a, b) => (b.title.toLowerCase().startsWith(name.toLowerCase()) - a.title.toLowerCase().startsWith(name.toLowerCase())) || b.text.length - a.text.length)[0] || null;
  }
  if (!P) return null; let L = listings(P.text).map((x) => ({ ...x, in: '' })), few = () => ['eat', 'sleep', 'do'].some((k) => L.filter((x) => x.kind === k).length < 8);
  if (few()) { let D = districts(P.title, P.text); if (D.length && !D[0].includes('/')) { const top = await pages(D.slice(0, 3)); D = [...top.slice(0, 2).flatMap((t) => { const q = districts(t.title, t.text); return q.length && q[0].includes('/') ? q.slice(0, 5) : [t.title]; }), ...D.slice(2, 4)]; }
    for (const p of await pages(D.slice(0, 10))) L.push(...listings(p.text).map((x) => ({ ...x, in: p.title.split('/').pop() }))); }
  const mid = P.at || at, out = {}, had = new Set(); for (const k of ['do', 'eat', 'drink', 'sleep']) out[k] = L.filter((x) => x.kind === k && !had.has(k + x.name) && had.add(k + x.name)).sort((a, b) => score(b, mid) - score(a, mid)).slice(0, 18).map(({ kind, seen, ...x }) => x);
  return { city: P.title, page: 'https://en.wikivoyage.org/wiki/' + encodeURIComponent(P.title.replace(/ /g, '_')), at: mid, ...out };
}
async function hair(at) {
  const q = `[out:json][timeout:15];nwr["shop"="hairdresser"]["name"](around:4500,${at[0]},${at[1]});out center tags 160;`; let j = null;
  for (const u of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) { try { const r = await fetch(u, { method: 'POST', headers: { ...UA, 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(16000) }); if (r.ok) { j = await r.json(); break; } } catch { /* the other server */ } }
  if (!j) throw new Error('no map data just now');
  return (j.elements || []).map((e) => { const t = e.tags || {}, la = e.lat ?? (e.center && e.center.lat), lo = e.lon ?? (e.center && e.center.lon), url = t.website || t['contact:website'] || '', street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
    return { name: String(t.name).slice(0, 80), who: t.hairdresser === 'barber' || /barber|barbear|barbier/i.test(t.name) || (t.male === 'yes' && t.female !== 'yes') ? 'barber' : 'salon', note: [street, t.opening_hours].filter(Boolean).join(' · ').slice(0, 120), url: /^https?:\/\//.test(url) ? url : '', tel: (t.phone || t['contact:phone'] || '').slice(0, 24), ll: [Math.round(la * 1e4) / 1e4, Math.round(lo * 1e4) / 1e4], s: (url ? 2 : 0) + (t.opening_hours ? 2 : 0) + (t.phone || t['contact:phone'] ? 1 : 0) + (street ? 1 : 0) - gcKm(at[0], at[1], la, lo) / 3 }; })
    .sort((a, b) => b.s - a.s).slice(0, 24).map(({ s, ...x }) => x);
}
// each place is kept in the store for three weeks, so a city is asked for once however many people fly there
async function kept(key, make) {
  if (kvOn()) { try { const [raw] = await kv([['GET', key]]); if (raw) return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { /* ask */ } }
  const v = await make(); if (v && kvOn()) await kv([['SET', key, JSON.stringify(v), 'EX', '1814400']]).catch(() => {}); return v;
}
export default async function handler(req, res) {
  const u = new URL(req.url, 'http://x').searchParams, name = (u.get('city') || '').normalize('NFC').replace(/[|#<>[\]{}_]/g, ' ').trim().slice(0, 60), at = [Math.round(+u.get('lat') * 100) / 100, Math.round(+u.get('lon') * 100) / 100], ok = Math.abs(at[0]) <= 90 && Math.abs(at[1]) <= 180 && (at[0] || at[1]);
  const send = (code, o, cache) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache); res.end(JSON.stringify(o)); }, day = 'public, max-age=3600, s-maxage=259200, stale-while-revalidate=2592000';
  try {
    if (!ok || (!name && u.get('k') !== 'hair')) return send(400, { error: 'city, lat and lon are needed' }, 'no-store');
    if (u.get('k') === 'hair') { const p = at.map((x) => Math.round(x * 50) / 50); return send(200, { hair: await kept(`g:hair:${p}`, () => hair(at)) }, day); };
    const g = await kept(`g:city2:${name.toLowerCase()}:${Math.round(at[0])},${Math.round(at[1])}`, () => city(name, at)); return g ? send(200, g, day) : send(404, { error: 'no guide for this place yet' }, 'public, s-maxage=86400');
  } catch (e) { return send(502, { error: String(e.message || e) }, 'public, s-maxage=15'); }
}
