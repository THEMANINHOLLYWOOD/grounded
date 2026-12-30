// Names on this site: grounded.inchipala.com/<name>. Two kinds share them. A person's page: the flight they are on, the next ones, all they have
// flown and the ones they wish for. And an address somebody chose for one flight (or a few that belong together), which ends a day after the last of
// them; a month later the name is free again. There are no accounts: the browser that took a name keeps its key, the store only a fingerprint of the
// key. A page holds flight numbers, days and airports, and the name the person gave it: nothing else, and never a booking code.
import crypto from 'node:crypto';
import { kv, kvRaw } from './_kv.js';
import { CAS } from './_plan.js';
import { parseCode, validDate, airport, airportOut, airlineName, NAMES } from './_flight.js';
import { readShort, idOf, meets } from '../mine.js';

export const MANY = 800, WISHES = 300, FEW = 12, KEY_RE = /^[A-Za-z0-9_-]{22,64}$/;
const DAY = 86400, PERSON = 1100 * DAY, MOVED = 90 * DAY, HELD = 31 * DAY;

// ---- which names there are. Letters, digits, "-" and "_", three to thirty of them, a letter among them; how it is written makes no difference
export const slug = (s) => String(s == null ? '' : s).slice(0, 200).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/^(https?:\/\/)?(www\.)?grounded\.inchipala\.com\//, '').replace(/^[@/]+|\/+$/g, '').replace(/['’.]/g, '').replace(/[\s+&,]+/g, '-').replace(/-{2,}/g, '-');
// the site's own addresses and files, and words that would pass for the site itself
export const OURS = new Set(('ride deck glass holo late photo puffs skies water slip widget widgets fly flying launch paraglide paraglider paragliding wingsuit glide glider gliding skydive jump pilot aero skyland flyers intro card cards pass passes passport passports stamp stamps booked book booking bookings find finder seat window glass hangar paint blueprint garage trips trip dream cal fares calendar f t y d me api app apps vendor radar test tools node_modules world air classic index year home map live now next flown wish wishes wishlist name names link links me my page pages user users profile profiles username account accounts login logout signin signup sign-in sign-up register settings setup admin administrator root system owner staff team mod moderator official verified support help info about contact press news blog status privacy terms legal security safety abuse report billing pay payment payments pricing shop store jobs careers mail email www ftp dev staging beta demo docs download downloads ios android mobile web search explore discover new edit delete remove create share shared sharing trip trips group groups flight flights plane planes airport airports airline airlines aircraft track tracker radar24 flightradar flightaware pilot pilots tower atc notam faa tsa '
  + 'grounded inchipala anthropic claude null undefined true false nan none anyone nobody everyone someone unknown static assets public private favicon robots sitemap manifest well-known og icon image images img css js json html '
  + 'airport ask atlas cabin clay code days flat fleet geo ground guide hands heights hub journey landmarks loop marks middleware mine models monuments mvt names off opener opening packed papercraft places read recall relief render saved say schedule ships sky spots stats strip sw tess tiles traffic tz voice way weather when runways flights2 flights2bin day14 day142 day142bin grounded-loop og-world og-map og-sky bell chart leg own tell tally crew outing ride event events festival recount story stories archive history package package-lock readme vercel').split(/\s+/).filter(Boolean));
const HUBS = new Set('atl pek pkx dxb lax ord lhr hnd nrt cdg dfw den ams fra ist can jfk sin icn bkk hkg sfo sea las mad bcn fco ewr bos iah phx mco clt msp dtw phl lga dca iad pvg sha del bom syd mel gru mex yyz yvr lgw muc zrh vie cph osl arn hel dub bru lis ath doh auh jnb cai kul cgk mnl tpe hnl anc'.split(' '));
const flat = (n) => n.replace(/[-_]/g, ''), PLAIN = new Set(['ana', 'silver', 'porter', 'mesa', 'horizon', 'breeze', 'contour', 'envoy', 'republic', 'british', 'singapore', 'endeavor', 'piedmont']); // (words and first names as much as airlines)
const LINES = new Set(NAMES.flatMap(([n]) => { const b = n.toLowerCase().replace(/ /g, ''); return [...(PLAIN.has(b) ? [] : [b]), ...['air', 'airlines', 'airline', 'airways'].map((w) => b + w)]; }).concat(['deltaairlines', 'ryanair', 'easyjet', 'wizzair', 'indigo', 'airindia', 'airfrance', 'boeing', 'airbus']));
// a flight number, when the airline is one the site knows: "ua1880" is that flight's own address
export const flightOf = (n) => { const m = /^([a-z0-9]{2}|[a-z]{3})\d{1,4}$/.test(n) ? parseCode(n) : null; return m && m.cs && m.iata && airlineName(m.iata) ? m : null; };
// why a name cannot be had, or ''
export function refuse(n) {
  if (n.length < 3) return 'short'; if (n.length > 30) return 'long'; if (!/^[a-z0-9][a-z0-9_-]*[a-z0-9]$/.test(n)) return 'letters'; if (!/[a-z]/.test(n)) return 'digits';
  if (flightOf(n) || readShort(n)) return 'flight'; if (OURS.has(n) || OURS.has(flat(n)) || /^(admin|grounded|icon|official|support)[-_]|[-_](admin|official|support)$/.test(n)) return 'ours'; if (LINES.has(flat(n))) return 'airline'; if (HUBS.has(n)) return 'airport'; return '';
}
export const SAY = { short: 'Three letters or more.', long: 'Thirty letters at most.', letters: 'Letters, numbers and dashes only.', digits: 'It needs a letter in it.', flight: 'That is a flight number.', ours: 'That one is used by the site.', airline: 'That is an airline.', airport: 'That is an airport.', taken: 'Somebody has that one.' };

// ---- the flights on a page. Theirs have a day (or only the month, for one remembered); a wish may have none. A number, or the two airports, at least
const ap = (c) => { const a = /^[A-Za-z0-9]{3,4}$/.test(String(c || '')) ? airport(c) : null; return a ? a.code : ''; };
export function cleanOne(q, wish = false) {
  if (!q || typeof q !== 'object') return null; const f = q.code ? parseCode(String(q.code).slice(0, 40)) : null; if (q.code && !f) return null;
  const raw = String(q.date || ''), date = validDate(raw) || (/^(19[4-9]\d|20\d\d)-(0[1-9]|1[0-2])$/.test(raw) ? raw : ''); if (raw && !date) return null; if (date && (date < '1940' || Date.parse(date.length === 7 ? date + '-01' : date) > Date.now() + 400 * DAY * 1000)) return null;
  let o = ap(q.o), d = ap(q.d); if (!o || !d || o === d) o = d = ''; if (!(o || (f && (wish || date.length === 10))) || (!wish && !date)) return null;
  const al = !f && /^[A-Z0-9]{2}$/.test(q.al || '') ? q.al : ''; return { code: f ? f.code : '', date, o, d, ...(al ? { al } : {}) };
}
const alike = (a, b) => a.code === b.code && a.date === b.date && (a.o === b.o && a.d === b.d || (a.code && (!a.o || !b.o))); // the same flight, with or without its airports
const add = (L, f, most) => { const i = L.findIndex((x) => alike(x, f)); if (i >= 0) { if (f.o || !L[i].o) L[i] = f; return true; } if (L.length >= most) return false; L.push(f); return true; }, cut = (L, id) => { const i = L.findIndex((x) => idOf(x) === id); if (i >= 0) L.splice(i, 1); };
const text = (s, n) => String(s == null ? '' : s).replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const print = (key) => crypto.createHash('sha256').update('g:name:' + key).digest('base64url');

// a person's page after some changes: { put: [flight, or with w: 1 a wish], cut: [id], nm, pub }. A flight is theirs or a wish, never both
export function edit(rec, q) {
  const r = { ...rec, fl: rec.fl.slice(), wish: rec.wish.slice() }; for (const id of Array.isArray(q.cut) ? q.cut.slice(0, 2000) : []) { cut(r.fl, String(id)); cut(r.wish, String(id)); }
  let full = false; for (const x of Array.isArray(q.put) ? q.put.slice(0, 1200) : []) { const w = !!(x && x.w), f = cleanOne(x, w); if (!f) continue; const [to, other] = w ? [r.wish, r.fl] : [r.fl, r.wish], i = other.findIndex((y) => alike(y, f)); if (i >= 0) other.splice(i, 1); if (!w && !to.some((y) => alike(y, f))) r.wish = r.wish.filter((y) => !meets(y, f)); if (!add(to, f, w ? WISHES : MANY)) full = true; }
  if (typeof q.nm === 'string') r.nm = text(q.nm, 40); if (typeof q.pub === 'boolean') r.pub = q.pub; if (typeof q.pl === 'string') { if (/^[0-7][0-9a-f]{66}$/.test(q.pl)) r.pl = q.pl; else if (!q.pl) delete r.pl; } return { rec: r, full }; // (pl: their plane, as paint.js writes it)
}

// ---- the store
const kRec = (n) => 'g:n:' + n, kVer = (n) => 'g:nv:' + n, life = (r) => (r.k === 'p' ? PERSON : r.k === 'm' ? MOVED : Math.round(Math.max(HELD, (Math.max(...r.fl.map((q) => Date.parse(q.date + 'T12:00:00Z'))) - Date.now()) / 1000 + HELD)));
export async function load(n) { if (!/^[a-z0-9_-]{3,30}$/.test(n)) return null; const [raw] = await kv([['GET', kRec(n)]]); if (!raw) return null; try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; } }
// write it only if nobody else has since: the version beside it must still be the one that was read (0: nobody has the name)
async function write(rec, was) {
  const body = JSON.stringify(rec), ttl = String(life(rec)); let ok = null;
  try { const [r] = await kvRaw([['EVAL', CAS, '2', kRec(rec.n), kVer(rec.n), was ? String(was) : '', body, String(rec.v), ttl]]); if (r && 'result' in r) ok = r.result === 1; } catch { /* below */ }
  if (ok === null) { const [a] = await kv([['SET', kRec(rec.n), body, 'EX', ttl, ...(was ? [] : ['NX'])]]); ok = a === 'OK'; if (ok) await kv([['SET', kVer(rec.n), String(rec.v), 'EX', ttl]]); } // a store without scripts
  return ok;
}
// names like one that is gone, and free
export async function others(n) {
  const b = n.replace(/[^a-z0-9_-]/g, '').replace(/^[-_]+|[-_]+$/g, '').slice(0, 22), y = String(new Date().getUTCFullYear()).slice(2), L = (b.length < 2 ? ['window-seat', 'aisle-seat', 'above-it-all'] : [b + '-flies', b + y, 'fly-' + b, b + '-up', b + '-aloft', 'its-' + b]).filter((x) => !refuse(x)); if (!L.length) return [];
  const [v] = await kv([['MGET', ...L.map(kRec)]]); return L.filter((_, i) => !(v && v[i])).slice(0, 3);
}
const no = async (n, why) => ({ error: why, say: SAY[why], try: await others(n).catch(() => []) });
// can this name be had: { n, free } or { n, error, say, try }
export async function look(s, key = '') { const n = slug(s), why = refuse(n); if (why) return { n, free: false, ...(await no(n, why)) }; const r = await load(n); return !r || (key && r.k === 'm' && r.own === print(key)) ? { n, free: true } : { n, free: false, ...(await no(n, 'taken')) }; }

export const landed = (q) => Date.parse(q.date + 'T12:00:00Z') + 40 * 3600000; // surely over by then, wherever it was
const linkFl = (a) => { const out = []; for (const x of Array.isArray(a) ? a.slice(0, 40) : []) { const f = cleanOne(x); if (f && f.code && f.date.length === 10) add(out, f, FEW); } return out.sort((x, y) => x.date.localeCompare(y.date)); };
// take a name. For a person: { k: 'p', nm, put }, for flights: { k: 'l', fl }
export async function take(q) {
  const n = slug(q.n), key = String(q.key || ''), now = Date.now(); if (!KEY_RE.test(key) || (q.k !== 'p' && q.k !== 'l')) return { error: 'bad' }; const why = refuse(n); if (why) return { n, ...(await no(n, why)) };
  let rec = { n, k: q.k, own: print(key), v: 1, ct: now, ut: now }; if (q.k === 'l') { rec.fl = linkFl(q.fl); if (!rec.fl.length) return { error: 'bad' }; if (rec.fl.every((x) => landed(x) < now)) return { error: 'over', say: 'That flight is over.' }; } else rec = edit({ ...rec, nm: '', pub: true, fl: [], wish: [] }, q).rec;
  const cur = await load(n); if (cur && cur.own !== rec.own) return { n, ...(await no(n, 'taken')) };
  if (cur && cur.k === rec.k) return cur.k === 'p' ? save({ ...q, n }) : save({ n, key, fl: q.fl }); if (cur && cur.k !== 'm') return { n, ...(await no(n, 'taken')) }; // (their own already: as saved; a name they gave up for another may come back)
  if (cur) rec.v = cur.v + 1; return (await write(rec, cur ? cur.v : 0)) ? { rec, made: true } : { n, ...(await no(n, 'taken')) };
}
const mine = async (q) => { const n = slug(q.n), r = await load(n); return !r ? { error: 'gone' } : !KEY_RE.test(String(q.key || '')) || r.own !== print(String(q.key)) ? { error: 'forbidden' } : { rec: r }; };
export async function save(q) {
  for (let i = 0; i < 5; i++) { const m = await mine(q); if (m.error) return m; const was = m.rec; if (was.k === 'm') return { error: 'gone' }; let rec, full = false;
    if (was.k === 'p') ({ rec, full } = edit(was, q)); else { rec = { ...was, fl: q.fl ? linkFl(q.fl) : was.fl }; if (!rec.fl.length) return { error: 'bad' }; }
    if (JSON.stringify(rec) === JSON.stringify(was)) return { rec: was, full }; rec.v = was.v + 1; rec.ut = Date.now(); if (await write(rec, was.v)) return { rec, full }; }
  return { error: 'busy' };
}
// another name for the same page. The old address leads to the new one for three months, and can be taken back
export async function move(q) {
  const m = await mine(q); if (m.error) return m; const to = slug(q.to), why = refuse(to); if (why) return { n: to, ...(await no(to, why)) }; if (to === m.rec.n) return { rec: m.rec };
  const cur = await load(to); if (cur && !(cur.k === 'm' && cur.own === m.rec.own)) return { n: to, ...(await no(to, 'taken')) }; const rec = { ...m.rec, n: to, v: (cur ? cur.v : 0) + 1, ut: Date.now() };
  if (!(await write(rec, cur ? cur.v : 0))) return { n: to, ...(await no(to, 'taken')) }; await write({ n: m.rec.n, k: 'm', to, own: m.rec.own, v: m.rec.v + 1 }, m.rec.v); return { rec };
}
export async function drop(q) { const m = await mine(q); if (m.error) return m; await kv([['DEL', kRec(m.rec.n), kVer(m.rec.n)]]); return { gone: true }; }
// what is behind a name, over a change of name: the record, or null
export async function find(n) { let r = await load(n); for (let i = 0; r && r.k === 'm' && i < 3; i++) r = await load(r.to); return r && r.k !== 'm' ? r : null; }
export const owns = (rec, key) => !!key && KEY_RE.test(key) && rec.own === print(key);
// the airports of some flights, as the pages want them: code -> [code, name, city, country, latitude, longitude, region]
export function places(list) { const out = {}; for (const q of list) for (const c of [q.o, q.d, q.x && q.x[3], q.x && q.x[7]]) if (c && !out[c]) { const a = airportOut(c); if (a) out[c] = [a.code, a.name, a.city, a.country, a.lat, a.lon, a.region || '']; } return out; }
