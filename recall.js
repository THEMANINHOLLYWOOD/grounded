// Grounded: a year of flights from plain words. "flew united from SF to Tokyo in March, back on the 14th; LA to NYC twice in June".
// recall(text, ctx) -> { flights: [{ o, d, date, al, code }], pnr, other }: pure, on the device, no model. date is YYYY-MM-DD, YYYY-MM or ''.
//   ctx = { airports, year, now, last }: `last` is the airport the person was at before these words (for "then to Denver")
// pnr: the words held a booking code (dropped: nothing can be looked up from one). other: flights said to be in another year.
import { parseAsk } from './ask.js';

const MN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MRE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const monOf = (s) => MN.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3))) + 1;
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : ''; };
const NUM = { once: 1, twice: 2, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const PNR = /\b(?:(?:booking|record|confirmation|reservation)\s+(?:code|number|locator|reference|ref|no\.?)|confirmation|conf|pnr|record locator)\b\s*(?:is|was|:|#|-|no\.?)*\s*((?=[A-Z0-9]*[A-Z])[A-Z0-9]{6})\b/gi;

// every date in a piece of text, in order, and the text without them. S carries the month last spoken of, for "back on the 14th"
export function takeDates(text, S) {
  const { year, now } = S, hits = [], day = (ms) => new Date(ms).toISOString().slice(0, 10); let t = text;
  const grab = (re, fn) => { t = t.replace(re, (...a) => { const i = a[a.length - 2], v = fn(...a); if (v === null) return a[0]; hits.push({ i, v }); return ' '.repeat(a[0].length); }); };
  const yr = (y) => (y ? (String(y).length === 2 ? 2000 + +y : +y) : year), full = (y, m, d) => { const v = iso(y, m, d); if (v) { S.mon = m; S.yr = y; } return v || null; };
  const PRE = '(?:\\b(?:on|in|around|about|early|mid|late|during|at the (?:start|end|beginning) of|end of|the)[\\s-]+)*';
  grab(/\b(20\d\d)-(\d\d)-(\d\d)\b(?:T[\d:.]+Z?)?/g, (_, y, m, d) => full(+y, +m, +d));
  grab(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/g, (_, m, d, y) => full(yr(y), +m, +d));
  // "march 3 to 10", "march 3-10": out and home
  t = t.replace(new RegExp(PRE + `\\b${MRE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|–|to|until|through|thru)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*:)(?:,?\\s*(20\\d\\d))?`, 'gi'), (a, m, d1, d2, y, i) => { const p = full(yr(y), monOf(m), +d1), q = full(yr(y), monOf(m), +d2); if (!p || !q) return a; hits.push({ i, v: p }, { i: i + 1, v: q, span: true }); return ' '.repeat(a.length); });
  grab(new RegExp(PRE + `\\b${MRE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*:)(?:,?\\s*(20\\d\\d))?`, 'gi'), (_, m, d, y) => full(yr(y), monOf(m), +d));
  grab(new RegExp(PRE + `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MRE}(?![a-z])(?:,?\\s*(20\\d\\d))?`, 'gi'), (_, d, m, y) => full(yr(y), monOf(m), +d));
  grab(/\b(?:on\s+)?(christmas eve|christmas(?: day)?|new year'?s eve|new year'?s(?: day)?|thanksgiving|halloween|valentine'?s(?: day)?|(?:the )?(?:4th|fourth) of july)\b/gi, (_, w) => { w = w.toLowerCase(); const thu = () => { const f = new Date(Date.UTC(year, 10, 1)).getUTCDay(); return 1 + ((4 - f + 7) % 7) + 21; };
    return /christmas eve/.test(w) ? full(year, 12, 24) : /christmas/.test(w) ? full(year, 12, 25) : /eve/.test(w) ? full(year, 12, 31) : /new year/.test(w) ? full(year, 1, 1) : /thanks/.test(w) ? full(year, 11, thu()) : /hallow/.test(w) ? full(year, 10, 31) : /valen/.test(w) ? full(year, 2, 14) : full(year, 7, 4); });
  grab(/\b(yesterday|today|this morning|last night)\b/gi, (_, w) => { const v = day(now - (/yest|last/i.test(w) ? 864e5 : 0)); return full(+v.slice(0, 4), +v.slice(5, 7), +v.slice(8)); });
  grab(/\b(?:last|this) (week|month)\b/gi, (a, w) => { const v = day(now - (/^this/i.test(a) ? 0 : w.toLowerCase() === 'week' ? 7 : 30) * 864e5); S.mon = +v.slice(5, 7); S.yr = +v.slice(0, 4); return v.slice(0, 7); });
  // a month alone. "may" and "march" are also words: they need "in" and the like, or a capital
  const alone = (a, m, y) => { if (/^(may|mar|march|jan|sun)$/i.test(m) && !/\b(in|early|mid|late|during|of|around|this|last|next)\b/i.test(a) && !/^[A-Z]/.test(m)) return null; const mo = monOf(m), Y = yr(y); S.mon = mo; S.yr = Y; return `${Y}-${pad(mo)}`; };
  grab(new RegExp(`(?:\\b(?:in|early|mid|late|during|end of|start of|beginning of|around|this|last|next|the)[\\s-]+)*\\b${MRE}(?![a-z'])(?:,?\\s*(20\\d\\d))?`, 'gi'), alone);
  grab(/\b(?:on\s+)?the\s+(\d{1,2})(?:st|nd|rd|th)\b|\bon\s+(\d{1,2})(?:st|nd|rd|th)\b/gi, (_, a, b) => (S.mon ? full(S.yr || year, S.mon, +(a || b)) : null));
  grab(/\b(?:in\s+)?(20[12]\d)\b/g, (_, y) => (+y === year ? '' : `${y}`));
  hits.sort((a, b) => a.i - b.i); return { dates: hits.filter((h) => h.v), rest: t.replace(/\s+/g, ' ').trim() };
}

const ROUTEY = /\b(to|back|return(?:ed|ing)?|home|flew|fly|flight|from)\b|→|->/i;
// a list of words -> pieces, one journey each. A comma cuts only when a journey follows it ("Austin, TX to Denver" stays whole)
function pieces(text) {
  const out = [];
  for (const line of text.split(/[\n;•]+|(?<=[a-z]{3}|\d|\))(?<!\b(?:jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec))[.!](?=\s|$)/i)) {
    let cur = '';
    for (const bit of line.split(/(,|\b(?:and\s+)?then\b|\band\b(?=\s+(?:back|return|flew|from|home|then|to)\b)|\bbefore (?:flying|going)\b|\bafter that\b|\bplus\b|&)/i)) {
      if (bit === undefined) continue;
      if (/^(,|and|&|plus|(and\s+)?then|after that|before .*)$/i.test(bit.trim())) { cur += '\u0001' + bit.trim().toLowerCase() + '\u0001'; continue; }
      cur += bit;
    }
    const seg = cur.split('\u0001'); let acc = seg[0];
    for (let i = 1; i < seg.length; i += 2) {
      const sep = seg[i], next = seg[i + 1] || '', hard = sep !== ',';
      const starts = /^\s*(back|return|returned|returning|home|then|from|to|flew|and)\b/i.test(next) || /(→|->|\bto\b|\b[A-Z]{3}\s*[-–]\s*[A-Z]{3}\b)/i.test(next.replace(/\b(march|april|june|july|\d+)\b.*$/i, ''));
      if ((hard || starts) && ROUTEY.test(acc.replace(/-/g, ' to '))  && next.trim() && !/^\s*[A-Z]{2}\s+(to|→|->)/.test(next)) { out.push(acc); acc = next; } else acc += (sep === ',' ? ', ' : ` ${sep} `) + next;
    }
    out.push(acc);
  }
  return out.map((s) => s.trim()).filter((s) => /[a-z]{2}/i.test(s));
}

export function recall(text, ctx) {
  const airports = ctx.airports, codes = ctx.codes || new Set(airports.map((a) => a[0])), S = { year: ctx.year, now: ctx.now || Date.now(), mon: 0, yr: 0 };
  let pnr = false; const src = String(text || '').slice(0, 20000).replace(PNR, () => { pnr = true; return ' '; });
  const ask = (q) => { const r = parseAsk(q, { airports, events: [], now: S.now, tz: 'UTC' }).intents; return { route: r.find((x) => x.kind === 'route'), flight: r.find((x) => x.kind === 'flight'), at: r.find((x) => x.kind === 'airport') }; };
  const flights = []; let last = ctx.last || '', other = 0, open = null; // open: the trip being told, from where it began, for "back"
  const add = (f, n = 1) => { if (f.date && +f.date.slice(0, 4) !== S.year) { other += n; return; } for (let i = 0; i < n; i++) flights.push({ ...f }); };
  for (const piece of pieces(src)) {
    let { dates, rest } = takeDates(piece, S), n = 1;
    rest = rest.replace(/\b(once|twice|(?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s*(?:x|times)|x\s*\d{1,2})\b/gi, (m) => { const w = m.toLowerCase().match(/[a-z]+|\d+/g); n = Math.min(30, Math.max(1, w.map((q) => +q || NUM[q] || 0).find(Boolean) || 1)); return ' '; });
    const round = /\b(round[\s-]?trips?|return trips?|there and back|both ways|and back)\b/i.test(rest), span = dates.length > 1;
    rest = rest.replace(/\b(round[\s-]?trips?|return trips?|there and back|both ways|and back)\b/gi, ' ')
      .replace(/\b([A-Za-z]{3})\s*(?:-|–|—|\/|>)\s*(?=([A-Za-z]{3})\b)/g, (m, a, _b, i, s) => { const b = s.slice(i + m.length, i + m.length + 3); return codes.has(a.toUpperCase()) && codes.has(b.toUpperCase()) ? a.toUpperCase() + ' to ' : m; })
      .replace(/→|->|⇒|✈️?|➔|»/g, ' to ').replace(/\s+(?:-|–|—)\s+/g, ' to ').replace(/\s+/g, ' ').trim();
    const back = /^(?:(?:and|then|i|we|flew|came|went|got|was)\s+)*(back|return(?:ed|ing)?|home)\b/i.test(rest), d0 = dates[0] ? dates[0].v : '';
    const seg = rest.split(/\bto\b(?!\s+(?:see|visit|meet|attend|get|do|go|be|watch|work)\b)/i).map((s) => s.trim()), legs = [];
    if (seg.length > 1) for (let i = 0; i + 1 < seg.length; i++) {
      const a = seg[i], b = seg[i + 1], r = ask(`${i ? 'from ' : ''}${a.replace(/^from\s+/i, i ? '' : 'from ')} to ${b.replace(/^from\s+/i, '')}`).route;
      const o = (r && r.o[0]) || (legs.length ? legs[legs.length - 1].d : ''), d = r && r.d[0]; if (d && o !== d) legs.push({ o, d, al: (r && r.al) || '' });
    }
    const q = legs.length ? null : ask(rest), num = (legs.length === 1 || q) ? (q || ask(rest)).flight : null, code = num ? num.code : '';
    if (!legs.length && q && q.route && (q.route.o[0] || q.route.d[0])) legs.push({ o: q.route.o[0] || '', d: q.route.d[0] || '', al: q.route.al || '' });
    if (back && open && (!legs.length || (legs.length === 1 && !legs[0].o && legs[0].d === open.o))) { // "back on the 14th": the last flight, the other way
      const f = { o: last || open.d, d: open.o, date: d0 || (open.date || '').slice(0, 7), al: (legs[0] && legs[0].al) || open.al, code }; add(f, open.n); last = f.d; open = null; continue; }
    if (!legs.length) { if (code) { add({ o: '', d: '', date: d0, al: code.replace(/\d.*$/, ''), code }); continue; }
      // only a date, right after a journey that had none ("LA to NYC, June 3"): it belongs to that journey
      if (d0 && flights.length && !flights[flights.length - 1].date) flights[flights.length - 1].date = d0; continue; }
    for (const [i, l] of legs.entries()) if (!l.o) l.o = i ? legs[i - 1].d : last;
    const cont = open && legs[0].o === last; // it goes on from where the last flight landed: the same trip
    const al = legs.map((l) => l.al).find(Boolean) || '', first = legs[0], end = legs[legs.length - 1];
    const home = round || (span && legs.length === 1); // two dates on one route: out, and home
    for (const [i, l] of legs.entries()) add({ o: l.o, d: l.d, date: !home && dates[i] ? dates[i].v : d0, al: l.al || al, code: legs.length === 1 ? code : '' }, n);
    if (home && first.o) { add({ o: end.d, d: first.o, date: dates[1] ? dates[1].v : d0.slice(0, 7), al, code: '' }, n); last = first.o; open = null; }
    else { last = end.d; open = { o: cont ? open.o : first.o, d: end.d, date: d0, al: al || (cont ? open.al : ''), n }; if (open.o === open.d) open = null; }
  }
  return { flights, pnr, other };
}
