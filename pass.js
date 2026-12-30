// Grounded: the passport, everything about it that is not the page: which countries somebody has been to, the map of dots, the stamps, and the
// picture that is shared. The page (passport.js) and the year (year.js) both use it; what needs no canvas runs in node too (test/pass.test.mjs).
import { mark } from './marks.js';
import { placeLL, gcKm } from './geo.js';
import { town, num, plural } from './flat.js';
export const INK = '#1d1f23', CORAL = '#ff6b4a', KEY = 'grounded.passport', FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), out = (t) => 1 - (1 - clamp(t)) ** 3, grey = (a) => `rgba(29,31,35,${a})`, MON = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
// places with their own code and stamp that belong to another country: they get a stamp, and are counted apart
const PART = new Set('AS AI AW AX BL BM BQ BV CC CK CX CW EH FK FO GF GG GI GL GP GS GU HK HM IM IO JE KY MF MO MP MQ MS NC NF NU PF PM PN PR RE SH SJ SX TC TF TK UM VG VI WF YT'.split(' '));
let NAMES = null; export const nameOf = (c) => { try { NAMES ||= new Intl.DisplayNames(['en'], { type: 'region' }); return ({ HK: 'Hong Kong', MO: 'Macao', PS: 'Palestine', MM: 'Myanmar', CD: 'DR Congo', CG: 'Congo' })[c] || NAMES.of(c) || c; } catch { return c; } };
export const dayOk = (d) => { const m = /^(\d{4})(?:-(\d\d)(?:-(\d\d))?)?$/.exec(d || ''); if (!m || +m[1] < 1900 || +m[1] > 2100) return ''; if (m[2] && (+m[2] < 1 || +m[2] > 12)) return ''; if (m[3] && (+m[3] < 1 || +m[3] > new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate())) return ''; return d; };
export const sayDate = (d) => { const [y, m, q] = String(d || '').split('-'); return !y ? '' : [q ? String(+q) : '', m ? MON[m - 1] : '', y].filter(Boolean).join(' '); };

// ---- what this device already knows, and what must not leave it
export function flights(read, now) { // every year that was filled in, and the flights followed on the live map; each flight once, and only those that have been
  const L = [], had = new Set(), add = (a) => { for (const f of Array.isArray(a) ? a : []) { if (!f || !/^[A-Z]{3}$/.test(f.o || '') || !/^[A-Z]{3}$/.test(f.d || '') || !f.date || f.date > now) continue; const k = f.date + f.o + f.d; if (!had.has(k)) { had.add(k); L.push({ o: f.o, d: f.d, date: f.date }); } } };
  for (let y = +now.slice(0, 4); y > 2015; y--) add(read('grounded.year.' + y)); add(read('grounded.flights')); add((read('grounded.me') || {}).fl); return L;
}
// the page of a passport with the photo and the name: two lines of signs for machines (looked for by passport.js before a picture is sent)
export const isIdPage = (text) => String(text).split('\n').some((l) => { const s = l.replace(/\s/g, ''); return s.length > 14 && ((s.match(/[<«‹]/g) || []).length > 3 || /^[PIV][<«‹][A-Z]{3}/.test(s) || /[A-Z0-9]{8,9}[0-9A-Z<][A-Z0-9]{3}[0-9O]{6,7}[MFX<][0-9O]{6,7}/.test(s)); });

// ---- where somebody has been. fl: flights { o, d, date }; own: { s: [{ c, d, p, how }], no: [codes taken out] }; year: only that one
export const blank = () => ({ s: [], no: [] });
export const tidyOwn = (o) => { const p = blank(); if (!o || typeof o !== 'object') return p; for (const x of Array.isArray(o.s) ? o.s.slice(0, 600) : []) if (x && /^[A-Z]{2}$/.test(x.c)) p.s.push({ c: x.c, d: dayOk(x.d), p: typeof x.p === 'string' ? x.p.slice(0, 40) : '', how: x.how === 'stamp' ? 'stamp' : 'hand' }); p.no = (Array.isArray(o.no) ? o.no : []).filter((c) => /^[A-Z]{2}$/.test(c)); return p; };
export function been(fl, ap, own = blank(), year = 0) {
  const by = new Map(), no = new Set(own.no), years = new Set(), at = (c) => { if (!by.has(c)) by.set(c, { c, name: nameOf(c), stops: [], n: 0, first: '', code: '', part: PART.has(c) }); return by.get(c); };
  const put = (c, date, city, code, how) => { if (!c || no.has(c)) return; if (date) years.add(+date.slice(0, 4)); if (year && +(date || '').slice(0, 4) !== year) return; const v = at(c); v.n++; if (date && (!v.first || date < v.first)) v.first = date; if (!v.stops.some((s) => s.city === city && s.date === date)) v.stops.push({ city, code, date, how }); };
  let km = 0, legs = 0; for (const f of fl) { const a = ap(f.o), b = ap(f.d); if (!a || !b || f.o === f.d) continue; put(a[3], f.date, town(a), f.o, 'flight'); put(b[3], f.date, town(b), f.d, 'flight'); if (!year || +(f.date || '').slice(0, 4) === year) { legs++; km += gcKm(a[4], a[5], b[4], b[5]); } }
  for (const s of own.s) put(s.c, s.d, s.p, '', s.how);
  const L = [...by.values()]; for (const v of L) { const n = new Map(); for (const s of v.stops) if (s.code) n.set(s.code, (n.get(s.code) || 0) + 1); v.code = [...n].sort((a, b) => b[1] - a[1]).map((x) => x[0]).find((c) => mark(c).key !== 'tower') || [...n.keys()][0] || ''; v.stops.sort((a, b) => ((a.date || '9') < (b.date || '9') ? -1 : 1)); }
  L.sort((a, b) => ((a.first || '9') < (b.first || '9') ? -1 : (a.first || '9') > (b.first || '9') ? 1 : a.name < b.name ? -1 : 1));
  const cities = new Set(); for (const v of L) for (const s of v.stops) if (s.city) cities.add(v.c + s.city);
  return { list: L, countries: L.filter((v) => !v.part).length, parts: L.filter((v) => v.part).length, cities: cities.size, miles: km * 0.621371, flights: legs, years: [...years].sort((a, b) => b - a) };
}
export const headline = (B) => [B.countries, `${plural(B.countries, 'country', 'countries')}${B.parts ? ` + ${B.parts}` : ''}`];
export const subline = (B) => [B.cities ? `${num(B.cities)} ${plural(B.cities, 'city', 'cities')}` : '', B.flights ? `${num(B.flights)} ${plural(B.flights, 'flight')}` : '', B.miles >= 1 ? `${num(B.miles)} miles` : ''].filter(Boolean).join('  ');

// ---- the map: a dot every 0.71 units of the world, each in its country (tools/countries.mjs)
const TOPROW = 13, ROWS = 86; export const ASPECT = 180 / ROWS;
export function unpackDots(j) {
  const codes = j.codes.split(' '), D = [], by = new Map(codes.map((c) => [c, []])); let p = 0; const add = (c, r, w) => { const d = { c, r, w: codes[w] }; D.push(d); by.get(codes[w]).push(d); };
  for (let i = 0; i < j.runs.length; i += 3) { p += j.runs[i]; for (let k = 0; k < j.runs[i + 1]; k++, p++) add(p % j.cols, Math.floor(p / j.cols), j.runs[i + 2]); } for (const [c, r, w] of j.small) add(c, r, w);
  const step = 128 / j.cols; return { all: D, by, codes, cols: j.cols, at: (lat, lon) => { const [x, y] = placeLL(lat, lon); return [(x + 64) / step - 0.5, (50 - y) / step - 0.5]; } };
}
export const whole = () => ({ x: 89.5, y: TOPROW + ROWS / 2 - 0.5, w: 180 }); // a view: the middle, and how many dots wide
// the view of one country, never closer than a region
export function closeTo(M, c) { const L = M.by.get(c); if (!L || !L.length) return whole(); const X = L.map((d) => d.c).sort((a, b) => a - b), Y = L.map((d) => d.r).sort((a, b) => a - b), q = (A, t) => A[Math.round((A.length - 1) * t)], x0 = q(X, 0.04), x1 = q(X, 0.96), y0 = q(Y, 0.04), y1 = q(Y, 0.96), w = clamp(Math.max((x1 - x0) * 1.7, (y1 - y0) * 1.7 * ASPECT, 46), 46, 180), h = w / ASPECT; return { x: clamp((x0 + x1) / 2, w / 2 - 0.5, 179.5 - w / 2), y: clamp((y0 + y1) / 2, TOPROW + h / 2 - 0.5, TOPROW + ROWS - h / 2 - 0.5), w }; }
export const toScreen = (v, W, H, c, r) => { const s = W / v.w; return [W / 2 + (c - v.x) * s, H / 2 + (r - v.y) * s]; };
// lit(code) -> null, or how long ago (seconds) the light reached this country; o: { sel, cities: [[c, r]], calm }
export function drawDots(g, W, H, M, v, lit, seeds, o = {}) {
  const s = W / v.w, R = s * 0.37, on = [], off = new Path2D(), dim = new Path2D(); const dot = (p, x, y, r) => { p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); };
  for (const d of M.all) { const x = W / 2 + (d.c - v.x) * s, y = H / 2 + (d.r - v.y) * s; if (x < -s || y < -s || x > W + s || y > H + s) continue; const t = lit(d.w); if (t == null) { dot(off, x, y, R); continue; } const q = seeds.get(d.w), a = t - (q ? Math.hypot(d.c - q[0], d.r - q[1]) * 0.018 : 0); if (a <= 0) { dot(off, x, y, R); continue; } if (o.sel && o.sel !== d.w) dot(dim, x, y, R); else on.push(x, y, a); }
  g.fillStyle = '#dcd9d2'; g.fill(off); g.fillStyle = 'rgba(255,107,74,.36)'; g.fill(dim); const still = new Path2D(); let any = false; g.fillStyle = CORAL;
  for (let i = 0; i < on.length; i += 3) { const a = on[i + 2]; if (a > 0.5 || o.calm) { dot(still, on[i], on[i + 1], R * 1.08); any = true; } else { g.beginPath(); g.arc(on[i], on[i + 1], R * (1.08 + 0.95 * Math.sin(Math.PI * clamp(a / 0.5)) * (1 - a)), 0, TAU); g.fill(); } } if (any) g.fill(still);
  if (o.cities) { const r = clamp(s * 0.5, 1.5, 3.6); for (const [c, q, a = 1] of o.cities) { if (a <= 0) continue; const x = W / 2 + (c - v.x) * s, y = H / 2 + (q - v.y) * s; g.globalAlpha = a; g.beginPath(); g.arc(x, y, r + Math.max(0.9, r * 0.45), 0, TAU); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = INK; g.fill(); } g.globalAlpha = 1; }
}
// the flights over the map, each a low arc, and the cities they join
export function drawArcs(g, W, H, M, v, fl, ap, cities) {
  const s = W / v.w, had = new Set(); g.strokeStyle = 'rgba(29,31,35,.62)'; g.lineWidth = Math.max(0.8, s * 0.3); g.lineCap = 'round'; for (const f of fl) { const k = [f.o, f.d].sort().join(''), a = ap(f.o), b = ap(f.d); if (!a || !b || had.has(k)) continue; had.add(k); let [x0, y0] = M.at(a[4], a[5]), [x1, y1] = M.at(b[4], b[5]); if (x1 < x0) [x0, y0, x1, y1] = [x1, y1, x0, y0]; const over = x1 - x0 > M.cols / 2, arc = (p, q, m, n) => { const [a0, b0] = toScreen(v, W, H, p, q), [a1, b1] = toScreen(v, W, H, m, n), d = Math.hypot(a1 - a0, b1 - b0); g.beginPath(); g.moveTo(a0, b0); g.quadraticCurveTo((a0 + a1) / 2, (b0 + b1) / 2 - d * 0.2, a1, b1); g.stroke(); };
    if (over) { g.save(); g.beginPath(); g.rect(0, -H, W, H * 3); g.clip(); arc(x1 - M.cols, y1, x0, y0); arc(x1, y1, x0 + M.cols, y0); g.restore(); } else arc(x0, y0, x1, y1); }
  const r = Math.max(1.6, s * 0.72); for (const [c, q] of cities) { const [x, y] = toScreen(v, W, H, c, q); g.beginPath(); g.arc(x, y, r * 1.5, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = INK; g.fill(); }
}
// the country under a finger: the nearest dot, and one that somebody has been to before one that they have not
export function under(M, v, W, H, x, y, has, r = 16) { let best = null, bd = r; for (const d of M.all) { const [a, b] = toScreen(v, W, H, d.c, d.r), q = Math.hypot(a - x, b - y) - (has(d.w) ? 3 : 0); if (q < bd) { bd = q; best = d.w; } } return best; }

// ---- a stamp: always the same one for the same country, with the landmark of the city, the day of the first visit, and worn ink
const INKS = ['#e2583a', '#3f5f8a', '#4d7a66', '#7b5278', '#8a6a35', '#46505c'], hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const lean = (c) => ((hash(c + 'r') % 1000) / 1000 - 0.5) * 0.34;
const poly = (g, n, r, turn, soft) => { const P = Array.from({ length: n }, (_, i) => [Math.cos(turn + i / n * TAU) * r, Math.sin(turn + i / n * TAU) * r]), m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; g.beginPath(); g.moveTo(...m(P[n - 1], P[0])); P.forEach((p, i) => g.arcTo(...p, ...m(p, P[(i + 1) % n]), soft)); g.closePath(); };
// the outline at size 1 (from -0.5 to 0.5), and how wide the words may be above and below the picture
const SHAPES = [[(g, k) => { g.beginPath(); g.arc(0, 0, 0.48 * k, 0, TAU); }, 0.66], [(g, k) => { g.beginPath(); g.roundRect(-0.49 * k, -0.40 * k, 0.98 * k, 0.80 * k, 0.09); }, 0.84], [(g, k) => poly(g, 6, 0.53 * k, 0, 0.07), 0.64], [(g, k) => { g.beginPath(); g.ellipse(0, 0, 0.5 * k, 0.42 * k, 0, 0, TAU); }, 0.62], [(g, k) => poly(g, 8, 0.52 * k, Math.PI / 8, 0.05), 0.72], [(g, k) => { g.beginPath(); g.roundRect(-0.40 * k, -0.48 * k, 0.80 * k, 0.96 * k, 0.12); }, 0.68]];
const fitted = (g, s, w, px, weight, least) => { let p = px; for (;;) { g.font = `${weight} ${p}px ${FONT}`; if (g.measureText(s).width <= w || p <= least) return p; p *= 0.94; } };
const SHORT = { GB: 'UK', US: 'USA', AE: 'UAE', DO: 'Dominican Rep.', CF: 'Central African Rep.', BA: 'Bosnia', VC: 'St. Vincent', KN: 'St. Kitts', TC: 'Turks & Caicos', AG: 'Antigua', TT: 'Trinidad', PG: 'Papua New Guinea', ST: 'São Tomé', FM: 'Micronesia', BQ: 'Bonaire', VI: 'US Virgin Is.', VG: 'Virgin Islands', MP: 'N. Mariana Is.', PM: 'St. Pierre' };
// a country without a known city there gets the landmark the site draws for one of its airports
export const landmark = (air) => { const L = new Map(); for (const a of air) if (!L.has(a[3]) && mark(a[0]).key !== 'tower') L.set(a[3], a[0]); return (v) => v.code || L.get(v.c) || ''; };
export function drawStamp(g, v, S, code = v.code) {
  const h = hash(v.c), ink = INKS[h % INKS.length], [shape, room] = SHAPES[(h >>> 5) % SHAPES.length]; g.save(); g.scale(S, S); g.strokeStyle = g.fillStyle = ink; g.lineJoin = g.lineCap = 'round';
  g.lineWidth = 0.017; shape(g, 1); g.stroke(); g.lineWidth = 0.006; shape(g, 0.925); g.stroke(); shape(g, 0.925); g.globalAlpha = 0.045; g.fill(); g.globalAlpha = 1;
  const M = mark(code || ''), k = 0.36 / 66; g.save(); g.translate(0, 0.165); g.scale(k, k); g.lineWidth = 1.7; for (const [c, d] of M.art) { const p = new Path2D(d); if (c !== 'l' && c !== 'k') { g.globalAlpha = 0.16; g.fill(p); g.globalAlpha = 1; } g.stroke(p); } g.restore();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.scale(0.01, 0.01); const say = (SHORT[v.c] || v.name).toUpperCase(); try { g.letterSpacing = '0.5px'; } catch { /* plain spacing */ } fitted(g, say, room * 84, 10.5, 700, 4.5); g.fillText(say, 0, -29); const low = v.first ? sayDate(v.first) : v.code; if (low) { fitted(g, low, room * 80, 8.6, 600, 4.5); g.fillText(low, 0, 26.5); } g.restore();
}
// worn: the pad was not wet everywhere. Drawn on its own canvas, so only the ink is touched
export function stampCanvas(v, px, code) {
  const c = document.createElement('canvas'); c.width = c.height = Math.ceil(px * 1.08); const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); drawStamp(g, v, px, code); g.globalCompositeOperation = 'destination-out'; let s = hash(v.c + 'w') || 1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 230; i++) { g.globalAlpha = 0.25 + 0.5 * r(); g.beginPath(); g.arc((r() - 0.5) * px, (r() - 0.5) * px, px * (0.002 + 0.0055 * r() ** 3), 0, TAU); g.fill(); } for (let i = 0; i < 3; i++) { const x = (r() - 0.5) * px, y = (r() - 0.5) * px, q = g.createRadialGradient(x, y, 0, x, y, px * 0.32); q.addColorStop(0, 'rgba(0,0,0,.42)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 1; g.fillStyle = q; g.fillRect(-px, -px, px * 2, px * 2); } return c;
}

// ---- the picture to share: the open passport, 1080 x 1920. title: "Passport" or "2026"
export function picture(B, M, ap, { title = 'Passport', codeFor = (v) => v.code } = {}) {
  const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); const X = 60, Y = 150, w = W - 120, h = 1560, fold = Y + 760;
  g.save(); g.shadowColor = 'rgba(29,31,35,.13)'; g.shadowBlur = 90; g.shadowOffsetY = 34; g.fillStyle = '#fcfbf9'; g.beginPath(); g.roundRect(X, Y, w, h, 64); g.fill(); g.restore(); for (const [a, b] of [[fold - 60, fold], [fold + 46, fold]]) { const q = g.createLinearGradient(0, a, 0, b); q.addColorStop(0, 'rgba(60,52,40,0)'); q.addColorStop(1, 'rgba(60,52,40,.07)'); g.fillStyle = q; g.fillRect(X, Math.min(a, b), w, Math.abs(a - b)); }
  const T = (s, x, y, px, weight, color, room = 1e4) => { fitted(g, s, room, px, weight, px * 0.4); g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); return g.measureText(s).width; }; const [n, word] = headline(B), nw = T(String(n), X + 56, Y + 196, 168, 200, INK); T(word, X + 56 + nw + 24, Y + 196, 58, 300, INK, w - nw - 330); g.textAlign = 'right'; g.font = `400 34px ${FONT}`; g.fillStyle = grey(0.56); g.fillText(title, X + w - 56, Y + 92); T(subline(B), X + 60, Y + 262, 34, 400, grey(0.62), w - 120);
  g.save(); const mw = w - 72, mh = mw / ASPECT; g.translate(X + 36, Y + 300); drawDots(g, mw, mh, M, whole(), (q) => (B.list.some((v) => v.c === q) ? 99 : null), new Map(), { calm: true, cities: spots(B, M, ap) }); g.restore();
  const L = B.list.slice(-16), cols = L.length > 9 ? 4 : L.length > 4 ? 3 : 2, rows = Math.ceil(L.length / cols), cw = (w - 60) / cols, ch = (h - 760 - 50) / Math.max(rows, 2), s = Math.min(cw, ch) * 0.9; L.forEach((v, i) => { const r = Math.floor(i / cols), inRow = Math.min(cols, L.length - r * cols), x = X + w / 2 + (i % cols - (inRow - 1) / 2) * cw, y = fold + 25 + (h - 760 - 50) / 2 + (r - (rows - 1) / 2) * ch, q = stampCanvas(v, s, codeFor(v)); g.save(); g.translate(x, y); g.rotate(lean(v.c)); g.drawImage(q, -q.width / 2, -q.height / 2); g.restore(); });
  g.textAlign = 'center'; g.font = `400 34px ${FONT}`; g.fillStyle = grey(0.56); g.fillText('grounded.inchipala.com/passport', W / 2, 1820); return c;
}
export const spots = (B, M, ap) => { const seen = new Set(), o = []; for (const v of B.list) for (const s of v.stops) { const a = s.code && !seen.has(s.code) && ap(s.code); if (!a) continue; seen.add(s.code); o.push([...M.at(a[4], a[5]), 1, v.c]); } return o; };
