// Grounded: what a typed code stands for, so that nothing has to be asked that can be known. A flight number needs no day: it is the flight that is
// in the air, or the next to leave. An airline's booking code holds nothing to look up (only the airline opens it, with the passenger's name); but
// one that came with a pass or an email read here is kept with its flights, on this device only, and opens them again. Pure: asks nobody.
const HOUR = 3600e3, DAY = 24 * HOUR, WAIT = HOUR; // WAIT: how long after landing a flight still counts (somebody is at arrivals)
const add = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
const FLIGHT = /^(?:[A-Z]{3}|[A-Z][A-Z0-9]|[0-9][A-Z])\d{1,4}[A-Z]?$/;

// the day a flight number means when none was said -> { date, why: 'mine' | 'air' | 'landed' | 'next' | '' (nothing known: today) }
//   today: the visitor's date. at(date): the flight's plan on a day { t0, t1, noTime } (ms), or null. up: it is being heard in the air at this moment
//   mine: the same number among the flights saved here, [{ date, t1 }]
export function dayOf({ now, today, at, up = false, mine = [] }) {
  const own = mine.map((m) => ({ date: m.date, t1: m.t1 || Date.parse(m.date + 'T12:00:00Z') + DAY })).filter((m) => m.t1 + WAIT > now).sort((a, b) => a.t1 - b.t1)[0]; if (own) return { date: own.date, why: 'mine' };
  const L = [-1, 0, 1, 2].map((n) => ({ date: add(today, n) })).filter((x) => { x.p = at(x.date); return x.p && !x.p.noTime; }); // (from yesterday, over midnight, to the day after tomorrow, on the other side of the date line)
  if (up) { const left = L.filter((x) => x.p.t0 - 3 * HOUR < now).pop(); return { date: left ? left.date : today, why: 'air' }; } // (hours late, it is still that day's flight)
  const n = L.find((x) => x.p.t1 + WAIT > now); return n ? { date: n.date, why: now < n.p.t0 ? 'next' : now <= n.p.t1 ? 'air' : 'landed' } : { date: today, why: '' };
}

// another day in one tap: the next seven, and the chosen one when it lies outside them -> [{ date, say, on }]
export function chips(today, sel) {
  const f = (d, o) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...o }), L = Array.from({ length: 7 }, (_, i) => { const date = add(today, i); return { date, say: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${f(date, { weekday: 'short' })} ${+date.slice(8)}`, on: date === sel }; });
  if (sel && !L.some((c) => c.on)) L[sel < today ? 'unshift' : 'push']({ date: sel, say: sel === add(today, -1) ? 'Yesterday' : f(sel, { weekday: 'short', month: 'short', day: 'numeric' }), on: true });
  return L;
}

// "K7M2QX", "confirmation number is k7m2qx" -> K7M2QX; '' for anything else. Six letters and digits (a few airlines: seven), and no flight number.
// Letters alone have to be capitals, or else half the dictionary would do; loose: they need not be (once it is clear that the word is no place)
const SAID = /\b(?:(?:booking|record|confirmation|reservation)\s+(?:code|number|locator|reference|ref|no\.?|#)|confirmation|conf|pnr)(?![a-z])\s*(?:is\b|was\b|:|#|-)*\s*([A-Z0-9]{6,7})(?![A-Z0-9])/gi;
const isCode = (c, loose) => /[A-Z]/i.test(c) && !FLIGHT.test(c.toUpperCase()) && (/\d/.test(c) || (c.length === 6 && (loose || c === c.toUpperCase())));
export function bookingCode(text, loose = false) {
  const t = String(text || '').trim(), m = [...t.matchAll(SAID)].map((x) => x[1]).find((c) => isCode(c, loose)); if (m) return m.toUpperCase();
  const c = t.replace(/^#\s*/, ''); return /^[A-Z0-9]{6,7}$/i.test(c) && isCode(c, loose) ? c.toUpperCase() : '';
}
// the codes in a confirmation email: as printed there, in capitals
export const bookingsIn = (text) => [...new Set([...String(text || '').matchAll(SAID)].map((x) => x[1]).filter((c) => c === c.toUpperCase() && isCode(c)))];

// the codes kept on this device: { K7M2QX: [{ code, date, o, d }] }, until a month after the last flight, a few dozen at most
const last = (L) => L.reduce((s, f) => (f.date > s ? f.date : s), '');
export function keepBooked(B, pnr, flights, now) {
  const k = String(pnr || '').toUpperCase(), out = {}, old = new Date(now - 31 * DAY).toISOString().slice(0, 10), have = booked(B, k);
  for (const [q, L] of Object.entries(B && typeof B === 'object' ? B : {})) if (q !== k && Array.isArray(L) && last(L) >= old) out[q] = L;
  for (const f of flights) if (f && f.code && f.date && !have.some((h) => h.code === f.code && h.date === f.date && h.o === (f.o || ''))) have.push({ code: f.code, date: f.date, o: f.o || '', d: f.d || '' });
  if (k && have.length) out[k] = have; const ks = Object.keys(out); for (const q of ks.slice(0, Math.max(0, ks.length - 40))) delete out[q]; return out;
}
// the flight was on another day after all: its booking goes with it
export const moveBooked = (B, code, from, to) => Object.fromEntries(Object.entries(B && typeof B === 'object' ? B : {}).filter(([, L]) => Array.isArray(L)).map(([k, L]) => [k, L.map((f) => (f && f.code === code && f.date === from ? { ...f, date: to } : f))]));
// what else was typed beside a booking code: '' when it was only the code and words about it ("my confirmation number is K7M2QX")
export const beside = (text, pnr) => String(text).replace(new RegExp(pnr, 'i'), ' ').replace(/\b(?:my|the|is|it'?s|a|here|this|and|for|united|delta|american|southwest|jetblue|alaska|confirmation|booking|reservation|record|locator|reference|ref|code|number|no|pnr|conf|airline|flight)\b|[#:.,;?!-]/gi, ' ').replace(/\s+/g, ' ').trim();
// a whole message (an email, a page, the text of a barcode), to be read as a document, rather than something somebody typed
export const whole = (text) => { const t = String(text || '').trim(); return /\d/.test(t) && (/\n/.test(t) || t.length > 120 || /^M[1-4][A-Z/ .-]{18}/.test(t) || (t.length > 60 && !!bookingCode(t))); };
export const booked = (B, pnr) => { const L = B && typeof B === 'object' && Object.hasOwn(B, String(pnr).toUpperCase()) ? B[String(pnr).toUpperCase()] : null; return Array.isArray(L) ? L.filter((f) => f && f.code && f.date).map((f) => ({ ...f })) : []; };
