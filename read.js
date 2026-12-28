// Grounded: reading flights out of a boarding pass, ticket, email, calendar, Wallet pass or a flight app's export. Everything here runs
// on the device: nothing is uploaded, and names and seats are never kept (the booking code goes along as `pnr`: the map keeps it on the
// device with its flights, so that typing it opens them again: code.js). Used by the map (index.html) and by
// the year page (year.html). makeReader({ loadAirports, apByIata, IATA_ICAO, year }): with `year`, a date printed without one is in it.
import { bookingsIn } from './code.js';
const MONTHS = 'JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC';
export const AIRLINE_NAME = [['UNITED', 'UA'], ['AMERICAN', 'AA'], ['DELTA', 'DL'], ['SOUTHWEST', 'WN'], ['JETBLUE', 'B6'], ['JET BLUE', 'B6'], ['ALASKA', 'AS'], ['SPIRIT', 'NK'], ['FRONTIER', 'F9'], ['ALLEGIANT', 'G4'], ['HAWAIIAN', 'HA'], ['SUN COUNTRY', 'SY'], ['BREEZE', 'MX'], ['AVELO', 'XP'], ['SKYWEST', 'OO'], ['REPUBLIC', 'YX'], ['ENVOY', 'MQ'], ['ENDEAVOR', '9E'], ['PIEDMONT', 'PT'], ['HORIZON', 'QX'], ['MESA', 'YV'], ['AIR CANADA', 'AC'], ['WESTJET', 'WS'], ['AEROMEXICO', 'AM'], ['BRITISH AIRWAYS', 'BA'], ['VIRGIN ATLANTIC', 'VS'], ['LUFTHANSA', 'LH'], ['AIR FRANCE', 'AF'], ['KLM', 'KL'], ['AER LINGUS', 'EI'], ['IBERIA', 'IB'], ['TURKISH', 'TK'], ['EMIRATES', 'EK'], ['QATAR', 'QR'], ['ALL NIPPON', 'NH'], ['JAPAN AIRLINES', 'JL'], ['KOREAN AIR', 'KE'], ['CATHAY', 'CX'], ['SINGAPORE', 'SQ'], ['QANTAS', 'QF'], ['AIR NEW ZEALAND', 'NZ']];

// ---- the kinds of text file, taken apart (pure: tested in test/read.test.mjs)
// iCalendar: folded lines joined, one entry per event
export function calendarEvents(text) {
  const un = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
  return text.replace(/\r?\n[ \t]/g, '').split(/BEGIN:VEVENT/).slice(1).map((e) => { const get = (k) => { const m = new RegExp(`^${k}(?:;[^:\\n]*)?:(.*)$`, 'm').exec(e); return m ? un(m[1].trim()) : ''; }, d = /(\d{4})(\d\d)(\d\d)/.exec(get('DTSTART'));
    return { date: d ? `${d[1]}-${d[2]}-${d[3]}` : '', text: [get('SUMMARY'), get('LOCATION'), get('DESCRIPTION')].filter(Boolean).join('\n') }; });
}
const pairIn = (text, ap) => { const m = /\b([A-Z]{3})\b\s*(?:→|->|—|–|-|>|\/|to|TO)\s*\b([A-Z]{3})\b/.exec(text); return m && ap(m[1]) && ap(m[2]) && m[1] !== m[2] ? [m[1], m[2]] : null; };
function csvRows(text, sep) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === sep) { row.push(f); f = ''; } else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; } else f += c; }
  if (f || row.length) { row.push(f); rows.push(row); } return rows;
}
// a table with a date, a from and a to column, whatever the app calls them (Flighty, myFlightradar24, OpenFlights and the like); null: not a table
export function readTable(text, known, dayOf) {
  const first = text.replace(/^\uFEFF/, '').split('\n', 1)[0], sep = [',', ';', '\t'].map((s) => [first.split(s).length, s]).sort((a, b) => b[0] - a[0])[0]; if (sep[0] < 3) return null;
  const rows = csvRows(text.replace(/^\uFEFF/, ''), sep[1]), H = rows[0].map((h) => h.toLowerCase().replace(/[^a-z]+/g, ' ').trim()), col = (...res) => { for (const re of res) { const i = H.findIndex((h) => re.test(h)); if (i >= 0) return i; } return -1; };
  const cd = col(/^date$/, /^(flight|departure) date$/, /date/, /^(departure|scheduled departure|gate departure scheduled)/), co = col(/^(from|origin)( iata| code| airport)?$/, /^(from|origin|departure airport|dep airport)/), ct = col(/^(to|destination)( iata| code| airport)?$/, /^(to|destination|arrival airport|arr airport)\b/), cf = col(/^flight( number| no)?$/, /flight.*(number|no)\b/), ca = col(/^airline( code| iata)?$/, /airline|carrier/), cx = col(/^cancel/);
  if (cd < 0 || co < 0 || ct < 0) return null;
  const code = (s) => { const t = String(s || '').trim(), m = /\(([A-Z]{3})\b/.exec(t) || /^([A-Z]{3})(?:\/[A-Z]{4})?$/.exec(t) || /\b([A-Z]{3})\b/.exec(t); return m && known(m[1]) ? m[1] : ''; };
  const out = []; for (const r of rows.slice(1)) { if (cx >= 0 && /^(true|yes|1)$/i.test((r[cx] || '').trim())) continue; const o = code(r[co]), d = code(r[ct]); if (!o || !d || o === d) continue;
    const num = cf >= 0 ? String(r[cf] || '').toUpperCase().replace(/[^A-Z0-9]/g, '') : '', al = ca >= 0 ? (/\(([A-Z0-9]{2})\b/.exec(r[ca] || '') || /^\s*([A-Z0-9]{2,3})\s*$/.exec(r[ca] || '') || [])[1] || '' : '';
    out.push({ code: /^\d+$/.test(num) ? (al ? al + num : '') : num, al, date: dayOf(r[cd]), o, d }); }
  return out;
}
// saved emails (.eml, or many in one .mbox): the words of each, decoded, the readable part first
export function mails(text) {
  const all = /^From .+\d{4}\s*$/m.test(text.slice(0, 300)) ? text.split(/^From .+\d{4}\s*$/m).filter((m) => m.trim()) : [text];
  return all.slice(0, 4000).map((m) => { const parts = []; mimePart(m, parts, 0); const plain = parts.filter((p) => p.type === 'text/plain' && p.text.trim().length > 40), use = plain.length ? plain : parts; return use.map((p) => p.text).join('\n'); });
}
function mimePart(raw, out, depth) {
  const cut = /\r?\n\r?\n/.exec(raw); if (!cut || depth > 6) return;
  const head = raw.slice(0, cut.index).replace(/\r?\n[ \t]+/g, ' '), body = raw.slice(cut.index + cut[0].length), h = (k) => { const m = new RegExp(`^${k}:\\s*(.*)$`, 'im').exec(head); return m ? m[1] : ''; };
  const ct = h('content-type') || 'text/plain', type = ct.split(';')[0].trim().toLowerCase(), bd = /boundary="?([^";]+)"?/i.exec(ct);
  if (type.startsWith('multipart/') && bd) { for (const p of body.split('--' + bd[1].trim()).slice(1)) if (!p.startsWith('--')) mimePart(p.replace(/^\r?\n/, ''), out, depth + 1); return; }
  if (!type.startsWith('text/')) return;
  const enc = h('content-transfer-encoding').trim().toLowerCase(), cs = (/charset="?([^";\s]+)/i.exec(ct) || [])[1] || 'utf-8'; let bytes = null;
  try { if (enc === 'base64') bytes = Uint8Array.from(atob(body.replace(/[^A-Za-z0-9+/=]/g, '')), (c) => c.charCodeAt(0));
    else if (enc === 'quoted-printable') { const s = body.replace(/=\r?\n/g, ''), a = []; for (let i = 0; i < s.length; i++) { if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) { a.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; } else { const c = s.charCodeAt(i); if (c < 128) a.push(c); else a.push(...new TextEncoder().encode(s[i])); } } bytes = Uint8Array.from(a); }
    let t; if (bytes) { try { t = new TextDecoder(cs).decode(bytes); } catch { t = new TextDecoder().decode(bytes); } } else t = body; out.push({ type, text: t }); } catch { /* a part that cannot be decoded is left out */ }
}
// one file out of a zip, by the zip's own directory
export async function unzipOne(b, name) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) return null;
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true), dec = new TextDecoder();
  for (let i = 0; i < n && p + 46 <= b.length; i++) { const nl = v.getUint16(p + 28, true), nm = dec.decode(b.subarray(p + 46, p + 46 + nl)), how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), at = v.getUint32(p + 42, true);
    if (nm === name) { const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = b.subarray(s, s + size); if (how === 0) return dec.decode(data); return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
  return null;
}

// whose ticket it is, as it is printed on one: "Passenger: Maya Lopez", "Traveler\nLOPEZ/MAYA MS". Used by the group trip only, which keeps a first name
export function passengerIn(text) {
  const m = /\b(?:passengers?|travell?ers?|PASSENGERS?|TRAVELL?ERS?|Passengers?|Travell?ers?)(?:[ \t]+(?:name|Name|NAME))?(?:\(s\))?[ \t]*[:\n][\s:]*(?:(?:Mrs?|Ms|Miss|Dr|MRS?|MS|MISS|DR)\.?[ \t]+)?([A-Z][A-Za-z'\u2019-]+(?:[ \t]*\/[ \t]*|[ \t]+)[A-Z][A-Za-z'\u2019-]+)/.exec(String(text || '')); return m && !/\b(name|information|details|flight|seat|ticket|class|date|number|type|adult|receipt|itinerary|from|depart\w*)\b/i.test(m[1]) ? m[1] : '';
}
export function makeReader({ loadAirports, apByIata, IATA_ICAO, year = 0 }) {
// ---- reading a boarding pass, on this device only
// IATA BCBP (Resolution 792), first leg: only these characters are read, and the booking code; the rest (name, seat, sequence, the
// airline's own fields) is never looked at, stored or shown.
function readBCBP(s) {
  if (!s || s[0] !== 'M' || s.length < 58) return null;
  const from = s.slice(30, 33).trim(), to = s.slice(33, 36).trim(), al = s.slice(36, 39).trim(), num = s.slice(39, 44).trim().replace(/^0+(?=\d)/, ''), jd = +s.slice(44, 47);
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to) || !/^[A-Z0-9]{2,3}$/.test(al) || !/^\d{1,4}[A-Z]?$/.test(num) || !(jd >= 1 && jd <= 366)) return null;
  // the year is not in the barcode: take the one that puts the date nearest to today
  const now = new Date(), y0 = now.getFullYear(); let best = null;
  for (const y of year ? [year] : [y0 - 1, y0, y0 + 1]) { const d = new Date(Date.UTC(y, 0, jd)); const dist = Math.abs(d - now); if (!best || dist < best.dist) best = { d, dist }; }
  const pnr = s.slice(23, 30).trim(); return { code: al + num, date: best.d.toISOString().slice(0, 10), o: from, d: to, ...(/^[A-Z0-9]{5,7}$/.test(pnr) ? { pnr } : {}) };
}
// every leg in one barcode (a connecting itinerary): the first leg's fixed part is 60 characters plus its own variable part, and each
// later leg's fixed part is 37 characters (booking reference, from, to, carrier, flight, day, class, seat, sequence, status, size)
function readBCBPAll(s) {
  const first = readBCBP(s); if (!first) return []; const out = [first], n = +s[1] || 1; let off = 60 + (parseInt(s.slice(58, 60), 16) || 0);
  for (let leg = 2; leg <= n && off + 37 <= s.length; leg++) { const fake = 'M1' + ' '.repeat(21) + s.slice(off, off + 7) + s.slice(off + 7, off + 24) + ' '.repeat(14); const f = readBCBP(fake); if (f) out.push(f); off += 37 + (parseInt(s.slice(off + 35, off + 37), 16) || 0); }
  return out;
}
let zxingP = null;
const zxing = () => zxingP || (zxingP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/zxing/reader.js'; s.onload = () => { ZXingWASM.setZXingModuleOverrides({ locateFile: (p) => new URL('vendor/zxing/' + p, document.baseURI).href }); res(ZXingWASM); }; s.onerror = rej; document.head.appendChild(s); }));
let tessP = null;
const tess = () => tessP || (tessP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/tesseract/tesseract.min.js'; s.onload = () => res(window.Tesseract); s.onerror = rej; document.head.appendChild(s); }));
// ---- reading text: a ticket's text layer, a pasted confirmation email, an itinerary, "UA 1880 Nov 20", or what text recognition saw
// on a pass. Each flight found gives a flight number, a date and two airport codes; the text itself is dropped once it has been read.
const NOT_AIRPORT = new Set(('THE AND FOR YOU ARE NOT BUT ALL ANY CAN HAS HER WAS ONE OUR OUT DAY GET HIM HIS HOW MAN NEW NOW OLD SEE TWO WAY WHO DID ITS LET PUT SAY SHE TOO USE SEQ ETA ETD PNR REF BAG TSA PRE FLT NON STOP VIA ' + 'MON TUE WED THU FRI SAT SUN ' + MONTHS.replace(/\|/g, ' ') + ' USD EUR CAD MXN GBP INC LLC APP PDF').split(' '));
const nearestYear = (m, d) => { if (year) return year; const now = Date.now(), y0 = new Date().getFullYear(); let best = null; for (const y of [y0 - 1, y0, y0 + 1]) { const t = Date.UTC(y, m - 1, d), dist = Math.abs(t - now); if (!best || dist < best.dist) best = { y, dist }; } return best.y; };
const isoOf = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y > 1999 && y < 2100 ? t.toISOString().slice(0, 10) : ''; };
async function readTextAll(text) {
  await loadAirports();
  const raw = String(text || '').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/[\u00a0\u2007\u2009\u202f]/g, ' ').replace(/[ \t]{2,}/g, (s, i, t) => (/M[1-4][A-Z\/ .-]{0,60}$/.test(t.slice(Math.max(0, i - 60), i)) ? s : ' ')).slice(0, 200000); // some PDFs set several spaces between words; a barcode's own spaces stay
  // boarding-pass barcode text pasted as it is (every leg of it)
  const passes = []; for (const m of raw.matchAll(/M[1-4][A-Z/ .-]{20}[E ]/g)) passes.push(...readBCBPAll(raw.slice(m.index, m.index + 400)));
  if (passes.length) return passes;
  const T = raw.toUpperCase().replace(/[|]/g, 'I');
  // flight numbers: an airline code and a number (as printed, in capitals), an ICAO callsign, or an airline's name; near "flight" counts more
  const cands = [], flightAt = [...T.matchAll(/\bF(?:LIGH)?T\b|\bFLIGHT\s*(?:NO|NUMBER|#)/g)].map((m) => m.index);
  const near = (i) => flightAt.some((f) => i - f >= 0 && i - f < 28);
  const take = (src, re, fn) => { for (const m of src.matchAll(re)) { const r = fn(m); if (r) cands.push({ code: r, i: m.index, e: m.index + m[0].length, s: near(m.index) ? 3 : 0 }); } };
  const ICAO = new Set(Object.values(IATA_ICAO));
  const iata = (m, src) => { const al = m[1], before = src.slice(Math.max(0, m.index - 7), m.index); if (!IATA_ICAO[al] || /\d:\d\d\s*$/.test(before) || /^\s*:/.test(src.slice(m.index + m[0].length))) return ''; return al + m[2].replace(/^0+(?=\d)/, ''); };
  take(raw, /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?-?\s?(\d{1,4})\b(?![:\/.]\d)/g, (m) => iata(m, raw));
  take(raw, /\b([A-Z]{3})\s?(\d{1,4})\b(?![:\/.]\d)/g, (m) => (ICAO.has(m[1]) ? m[1] + m[2].replace(/^0+(?=\d)/, '') : ''));
  for (const [name, al] of AIRLINE_NAME) take(T, new RegExp(`\\b${name}(?:\\s+(?:AIR\\s?LINES|AIRWAYS|AIR))?\\s*(?:FLIGHT|FLT\\.?)?\\s*(?:NO\\.?|NUMBER|#)?\\s*(\\d{1,4})\\b(?![:\\/.]\\d)`, 'g'), (m) => al + m[1].replace(/^0+(?=\d)/, ''));
  if (!cands.length && raw.length < 80) take(T, /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?-?\s?(\d{1,4})\b(?![:\/.]\d)/g, (m) => iata(m, T)); // typed in lower case: only for a short line
  if (!cands.length) return [];
  // dates and airport pairs, each with where it is in the text
  const dates = []; let m;
  const add = (i, y, mo, d) => { const v = isoOf(y || nearestYear(mo, d), mo, d); if (v) dates.push({ i, v }); }, MON = (s) => MONTHS.split('|').indexOf(s.slice(0, 3)) + 1;
  for (m of T.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) add(m.index, +m[1], +m[2], +m[3]);
  for (m of T.matchAll(new RegExp(`\\b(\\d{1,2})\\s?(${MONTHS})[A-Z]*\\.?,?\\s?(\\d{4}|'?\\d{2}(?!\\d|:))?(?![\\d:])`, 'g'))) { const n = m.index + m[1].length; if (cands.some((c) => c.e === n && c.i < m.index) && /^\s?[A-Z]{3,9}\.?\s\d{1,2}(?:ST|ND|RD|TH)?\b/.test(T.slice(n))) continue; /* "UA 1 dec 28": the 1 is the flight's */ add(m.index, m[3] ? (m[3].replace("'", '').length === 2 ? 2000 + +m[3].replace("'", '') : +m[3]) : 0, MON(m[2]), +m[1]); }
  for (m of T.matchAll(new RegExp(`\\b(${MONTHS})[A-Z]*\\.?\\s(\\d{1,2})(?:ST|ND|RD|TH)?\\b(?!:)(?:,?\\s*(\\d{4})\\b)?`, 'g'))) add(m.index, m[3] ? +m[3] : 0, MON(m[1]), +m[2]);
  for (m of T.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/g)) add(m.index, m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
  const codes = new Set(cands.map((c) => c.code)), known = (c) => c && !NOT_AIRPORT.has(c) && !!apByIata(c) && ![...codes].some((k) => k.startsWith(c));
  const pairs = [];
  for (m of raw.matchAll(/\b([A-Z]{3})\b\s*(?:→|->|—|–|-|›|»|>|✈|\/|\bto\b|\bTO\b)\s*\b([A-Z]{3})\b/g)) if (known(m[1]) && known(m[2]) && m[1] !== m[2]) pairs.push({ i: m.index, o: m[1], d: m[2] });
  const br = []; for (m of raw.matchAll(/\(([A-Z]{3})\)/g)) if (known(m[1])) br.push({ i: m.index, c: m[1] });
  for (let j = 0; j + 1 < br.length; j++) if (br[j].c !== br[j + 1].c && br[j + 1].i - br[j].i < 160) { pairs.push({ i: br[j].i, o: br[j].c, d: br[j + 1].c, br: 1 }); j++; }
  const loose = []; for (m of raw.matchAll(/\b[A-Z]{3}\b/g)) if (known(m[0]) && !loose.includes(m[0])) loose.push(m[0]);
  // one flight per flight number; with several in the text, each takes the date and the airports nearest to it
  const by = new Map(); for (const c of cands.sort((a, b) => b.s - a.s || a.i - b.i)) if (!by.has(c.code)) by.set(c.code, c);
  let list = [...by.values()].sort((a, b) => a.i - b.i);
  const nearest = (arr, i, max = 1e9) => { let best = null; for (const q of arr) { const d = Math.abs(q.i - i) + (q.i < i ? 40 : 0); if (d < max && (!best || d < best.d)) best = { q, d }; } return best && best.q; };
  // a line typed by hand, "UA1 dec 28, SQ12 dec 30" or "dec 28 UA1, dec 30 SQ12": flight and day take turns, and each day belongs to its flight
  const turns = (() => { if (list.length < 2 || raw.length > 600) return null; const D = dates.filter((q, n) => dates.findIndex((p) => p.i === q.i) === n).sort((a, b) => a.i - b.i); if (D.length !== list.length) return null; const all = [...list.map((c) => [c.i, 0]), ...D.map((q) => [q.i, 1])].sort((a, b) => a[0] - b[0]); return all.every((q, n) => !n || q[1] !== all[n - 1][1]) ? D : null; })();
  if (list.length > 1 && !turns) list = list.filter((c) => c.s >= 3 || nearest(pairs, c.i, 400)); // several: only the ones that read like flights
  if (!list.length) list = [[...by.values()].sort((a, b) => b.s - a.s || a.i - b.i)[0]];
  const pnr = bookingsIn(raw), booked = pnr.length === 1 ? { pnr: pnr[0] } : {}; // (one booking in the text: all its flights are of it)
  return list.map((c, n) => { const dt = turns ? turns[n] : nearest(dates, c.i), pr = nearest(pairs, c.i, list.length > 1 ? 400 : 1e9);
    const o = pr ? pr.o : list.length === 1 && loose.length >= 2 ? loose[0] : '', d = pr ? pr.d : list.length === 1 && loose.length >= 2 ? loose[1] : '';
    return { code: c.code, date: dt ? dt.v : '', o, d, weak: !pr && !!o, ...booked }; });
}
async function readText(text) { const a = await readTextAll(text); return a[0] || null; }
// ---- reading a picture or a PDF: its barcodes first (several passes, and every leg of each), then its printed text; drawn to a canvas
// that is cleared straight after. Different passengers' passes in one go become separate travellers: their names are compared here,
// in memory, and dropped; only a number (1st, 2nd traveller) is kept.
async function scanCanvas(cv, ocr = true) {
  const g = cv.getContext('2d', { willReadFrequently: true }), Z = await zxing();
  const hits = await Z.readBarcodesFromImageData(g.getImageData(0, 0, cv.width, cv.height), { formats: ['PDF417', 'Aztec', 'QRCode', 'DataMatrix'], tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 8 });
  const found = []; for (const h of hits) { const legs = readBCBPAll(h.text), who = legs.length ? h.text.slice(2, 22).trim() : ''; for (const f of legs) found.push({ ...f, who }); }
  if (found.length) return { found, how: 'barcode' };
  if (!ocr) return null;
  const T = await tess(), w = await T.createWorker('eng', 1, { workerPath: new URL('vendor/tesseract/worker.min.js', document.baseURI).href, corePath: new URL('vendor/tesseract/', document.baseURI).href, langPath: new URL('vendor/tesseract/', document.baseURI).href, gzip: true });
  try { const r = await w.recognize(cv), f = await readTextAll(r.data.text); if (f.length) return { found: f, how: 'printed text' }; } finally { await w.terminate(); }
  return null;
}
async function decodeImage(file) {
  try { return await createImageBitmap(file); } catch { /* an <img> decodes a few more kinds on some browsers (HEIC on Safari) */ }
  const u = URL.createObjectURL(file);
  try { const im = new Image(); im.src = u; await im.decode(); return im; } catch { const e = new Error('cannot decode'); e.heic = /hei[cf]/i.test((file.type || '') + (file.name || '')); throw e; } finally { setTimeout(() => URL.revokeObjectURL(u), 0); }
}
async function readImage(file) {
  const bmp = await decodeImage(file), cv = document.createElement('canvas');
  try { const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight, s = Math.min(1, 2200 / Math.max(w, h)); cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(h * s));
    const g = cv.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height); if (bmp.close) bmp.close();
    return await scanCanvas(cv, true);
  } finally { cv.width = cv.height = 0; } // the picture is gone
}
// PDFs (e-tickets, itineraries, boarding passes): pdf.js, from this site, only when one is dropped. Its text layer first; then each page
// is drawn and read like a picture. Nothing is shown or kept.
let pdfP = null;
const pdfLib = () => pdfP || (pdfP = import(new URL('vendor/pdfjs/pdf.min.mjs', document.baseURI).href).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href; return m; }).catch((e) => { pdfP = null; throw e; }));
async function readPDF(file) {
  const lib = await pdfLib(), data = new Uint8Array(await file.arrayBuffer());
  const task = lib.getDocument({ data, wasmUrl: new URL('vendor/pdfjs/wasm/', document.baseURI).href, isEvalSupported: false, enableXfa: false, enableScripting: false, stopAtErrors: false, verbosity: 0 }), doc = await task.promise;
  try {
    const n = Math.min(doc.numPages, 6); let text = '';
    for (let p = 1; p <= n; p++) { const pg = await doc.getPage(p), tc = await pg.getTextContent(); text += tc.items.map((i) => (i.str || '') + (i.hasEOL ? '\n' : ' ')).join('') + '\n'; pg.cleanup(); }
    const fromText = text.trim() ? await readTextAll(text) : [], by = passengerIn(text); text = '';
    if (fromText.length && fromText.every((f) => f.date)) return { found: fromText, how: 'ticket', by };
    const found = [];
    for (let p = 1; p <= Math.min(n, 4); p++) {
      const pg = await doc.getPage(p), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(4, 2200 / Math.max(v1.width, v1.height)) }), cv = document.createElement('canvas');
      cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); const g = cv.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      try { await pg.render({ canvasContext: g, viewport: vp }).promise; const r = await scanCanvas(cv, !fromText.length && !found.length && p === 1); if (r) found.push(...r.found.map((f) => ({ ...f, how: r.how }))); } finally { cv.width = cv.height = 0; pg.cleanup(); }
    }
    if (found.length) return { found, how: found[0].how };
    return fromText.length ? { found: fromText, how: 'ticket', by } : null;
  } finally { task.destroy(); }
}
async function kindOf(f) {
  const n = (f.name || '').toLowerCase(), t = (f.type || '').toLowerCase(), b = new Uint8Array(await f.slice(0, 16).arrayBuffer()), h = String.fromCharCode(...b);
  if (h.startsWith('PK') || n.endsWith('.pkpass')) return 'wallet';
  if (h.startsWith('%PDF') || t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (t.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|hei[cf]|avif|tiff?)$/.test(n) || /^\x89PNG|^\xff\xd8|^GIF8|^RIFF|^BM/.test(h) || h.slice(4, 8) === 'ftyp') return 'image';
  if (t.startsWith('text/') || t === 'message/rfc822' || /\.(txt|eml|mbox|html?|ics|csv|tsv|md)$/.test(n)) return 'text';
  return 'image';
}
// what a text file turns out to be: a calendar, a table from a flight app, one or many saved emails, or plain words
async function readFileText(text) {
  await loadAirports();
  if (/^\s*BEGIN:VCALENDAR/.test(text)) { const out = []; for (const ev of calendarEvents(text)) for (const f of await readTextAll(ev.text)) { if (!f.o || !f.d) { const p = pairIn(ev.text, apByIata); if (p) [f.o, f.d] = p; } out.push({ ...f, date: ev.date || f.date }); } return out.length ? { found: out, how: 'calendar' } : null; }
  const table = readTable(text, (c) => !!apByIata(c), dayOf); if (table) return table.length ? { found: table, how: 'file' } : null;
  if (/^(From |[\w-]+: )/.test(text) && /^(content-type|mime-version|subject):/im.test(text)) { const out = []; for (const m of mails(text)) out.push(...await readTextAll(m)); return out.length ? { found: out, how: 'email', by: passengerIn(text) } : null; }
  const f = await readTextAll(text); return f.length ? { found: f, how: 'text', by: passengerIn(text) } : null;
}
const dayOf = (s) => { const t = String(s || '').trim(); let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t); if (m) return isoOf(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(t); if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return +m[1] > 12 ? isoOf(y, +m[2], +m[1]) : isoOf(y, +m[1], +m[2]); }
  const p = Date.parse(t + ' UTC'); return p ? new Date(p).toISOString().slice(0, 10) : ''; };
// a Wallet pass is a small zip: the barcode's text is in its pass.json
async function readWallet(file) {
  const j = await unzipOne(new Uint8Array(await file.arrayBuffer()), 'pass.json'); if (!j) return [];
  const p = JSON.parse(j.replace(/^\uFEFF/, '')), out = []; for (const b of [...(p.barcodes || []), p.barcode].filter(Boolean)) { const f = readBCBPAll(String(b.message || '')); if (f.length) { const who = String(b.message).slice(2, 22).trim(); out.push(...f.map((q) => ({ ...q, who }))); break; } }
  return out;
}
async function readOne(src) {
  if (typeof src === 'string') { const f = await readTextAll(src); return f.length ? { found: f, how: 'text' } : null; }
  const k = await kindOf(src);
  if (k === 'pdf') return readPDF(src);
  if (k === 'wallet') { const f = await readWallet(src); return f.length ? { found: f, how: 'barcode' } : null; }
  if (k === 'text') return readFileText(await src.slice(0, 80e6).text());
  return readImage(src);
}
return { readBCBP, readBCBPAll, readTextAll, readText, readOne };
}
