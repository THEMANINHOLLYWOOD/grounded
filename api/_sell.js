// Who sells the ticket. Two sellers with the same five answers: Duffel (its practice mode only: a key that is not a test key is not used) and, without
// a key, a practice airline of our own, so that every step can be tried. Prices are whole cents.
//   search({ o, d, out, back }) -> [offer]        offer: { id, by, name, code, legs: [{ o, d, dep, dur, stops, code }], price, cur, refund: cents back | null, hold: 'sure' | 'soft' | '', until, ends }
//   fresh(offer) -> { price } | { no }            what it costs now, asked right before anything is promised
//   hold(offer, person, id) -> { ref, until, sure, price } | { no }
//   book(order) -> { ok, ref, code } | { no } | { moved: price } | { wait }        wait: nobody can say yet whether there is a ticket. Never asked twice, only looked up (find)
//   find(order) -> { ok, ref, code } | { none } | { wait };  quote(order) -> { back, ref };  cancel(order, quote) -> { ok, back } | { no }
import crypto from 'node:crypto';
import AIRPORTS from './_airports.json' with { type: 'json' };
import { kv } from './_kv.js';
const MIN = 60e3, HOUR = 60 * MIN, list = Array.isArray(AIRPORTS) ? AIRPORTS : [], AP = new Map(list.map((a) => [a[0], a]));
export const place = (c) => (AP.size ? AP.get(c) : AIRPORTS[c] ? [c, ...AIRPORTS[c]] : null) || null;
const num = (s) => parseInt(crypto.createHash('sha256').update(s).digest('hex').slice(0, 8), 16), CUR = new Set(['USD', 'EUR', 'GBP', 'CAD', 'AUD']); // (two decimals each)
const cents = (s) => Math.round(+s * 100), money = (c) => (c / 100).toFixed(2);

// ---- the practice airline
const far = (a, b) => { const R = Math.PI / 180, [, , , , la, lo] = a, [, , , , lb, lp] = b, h = Math.sin((lb - la) * R / 2) ** 2 + Math.cos(la * R) * Math.cos(lb * R) * Math.sin((lp - lo) * R / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const base = (id) => { const [, o, d, out, back, i] = id.split('.'), km = far(place(o), place(d)), n = num(`${o}${d}${out}${back}${i}`); return Math.round((58 + km * 0.062) * (back === '-' ? 1 : 1.85) * (0.82 + (n % 50) / 100) * (i === '2' ? 0.84 : 1)) * 100; };
const priceNow = (id, soft) => { const b = base(id); return soft ? b + ((num(id + Math.floor(Date.now() / (10 * MIN))) % 13) - 4) * 300 : b; }; // (some prices move every ten minutes, as real ones do)
const air = { get: async (ref) => { const [s] = await kv([['GET', 'beta:air:' + ref]]); return s ? JSON.parse(s) : null; }, put: (ref, a) => kv([['SET', 'beta:air:' + ref, JSON.stringify(a), 'EX', String(90 * 86400)]]) };
const practice = {
  sure: true, // (its own books are always up to date: "no ticket" means no ticket)
  async search({ o, d, out, back }) {
    const A = place(o), B = place(d), km = far(A, B), now = Date.now(); return [0, 1, 2, 3].map((i) => { const id = ['p', o, d, out, back || '-', i].join('.'), n = num(id), stops = i === 2 && km > 1200 ? 1 : 0, dur = Math.round(35 + km / 13.6 + stops * 105), t = [435, 640, 860, 1130][i] + (n % 9) * 5, at = (day, m) => `${day}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, code = 'ZZ' + (100 + n % 800), hold = ['sure', 'soft', 'sure', ''][i];
      return { id, by: 'practice', name: 'Practice Airline', code, legs: [{ o, d, dep: at(out, t), dur, stops, code }, ...(back ? [{ o: d, d: o, dep: at(back, t + 40), dur, stops, code: 'ZZ' + (101 + n % 800) }] : [])], price: priceNow(id, hold !== 'sure'), cur: 'USD', refund: i === 2 ? null : i === 0 ? base(id) : Math.round(base(id) * 0.6), hold, until: hold ? now + (i === 2 ? 4 : 2) * HOUR : 0, ends: now + 30 * MIN }; }).sort((a, b) => a.price - b.price);
  },
  async fresh(f) { return f.ends < Date.now() ? { no: 'gone' } : { price: priceNow(f.id, f.hold !== 'sure') }; },
  async hold(f, who, id) { const p = await practice.fresh(f); if (p.no) return p; const ref = 'h' + id; await air.put(ref, { st: 'held', until: f.until, id: f.id, soft: f.hold === 'soft' }); return { ref, until: f.until, sure: f.hold === 'sure', price: p.price }; },
  async book(o) {
    const ref = o.ref || 'h' + o.id, a = await air.get(ref); if (a && a.st === 'ticketed') return { ok: true, ref, code: a.code }; if (a && (a.st !== 'held' || a.until < Date.now())) return { no: 'gone' };
    const p = a ? { price: priceNow(o.offer.id, a.soft) } : { price: priceNow(o.offer.id, o.offer.hold !== 'sure') }; if (p.price !== o.price) return { moved: p.price };
    const last = o.who.last.toLowerCase(); if (last === 'soldout') return { no: 'sold' }; const code = crypto.createHash('sha256').update('c' + o.id).digest('base64').replace(/[^A-Z2-9]|[IO]/g, '').slice(0, 6).padEnd(6, 'X'); await air.put(ref, { ...(a || {}), st: 'ticketed', code }); return last === 'silence' ? { wait: true } : { ok: true, ref, code }; // (two surnames try the two bad endings: no seat left, and an airline that never answers)
  },
  async find(o) { const ref = o.ref || 'h' + o.id, a = await air.get(ref); return a && a.st === 'ticketed' ? { ok: true, ref, code: a.code } : { none: true }; },
  async quote(o) { return { back: o.st === 'booked' ? Math.min(o.price, o.offer.refund || 0) : 0, ref: 'q' }; },
  async cancel(o, q) { const ref = o.ref || 'h' + o.id, a = await air.get(ref); await air.put(ref, { ...(a || {}), st: 'cancelled' }); return { ok: true, back: q.back }; },
};

// ---- Duffel, practice mode
const KEY = () => { const k = process.env.DUFFEL_TOKEN || ''; return /^duffel_test_/.test(k) ? k : ''; };
async function ask(path, body, ms = 30e3) { const r = await fetch('https://api.duffel.com' + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + KEY(), 'duffel-version': 'v2', accept: 'application/json', 'content-type': 'application/json' }, body: body ? JSON.stringify({ data: body }) : undefined, signal: AbortSignal.timeout(ms) }), j = await r.json().catch(() => ({})), e = (j.errors || [])[0] || {}; return { status: r.status, data: j.data, code: e.code || '', type: e.type || '' }; }
const mins = (iso) => { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(iso || '') || []; return (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0); }, GONE = /no_longer_available|expired|past_payment|already_cancelled|not_found/;
export function fromDuffel(x) {
  if (!CUR.has(x.total_currency) || x.passenger_identity_documents_required) return null; const p = x.payment_requirements || {}, can = p.requires_instant_payment === false && p.payment_required_by, sure = can && p.price_guarantee_expires_at, rf = (x.conditions || {}).refund_before_departure;
  const legs = (x.slices || []).map((s) => { const g = s.segments || [], a = g[0] || {}, b = g[g.length - 1] || {}; return { o: (a.origin || {}).iata_code, d: (b.destination || {}).iata_code, dep: String(a.departing_at || '').slice(0, 16), dur: mins(s.duration), stops: g.length - 1, code: ((a.marketing_carrier || {}).iata_code || '') + (a.marketing_carrier_flight_number || '') }; }); if (!legs.length || legs.some((l) => !l.o || !l.d || !l.dep)) return null;
  return { id: x.id, by: 'duffel', name: (x.owner || {}).name || '', code: legs[0].code, legs, price: cents(x.total_amount), cur: x.total_currency, refund: rf && rf.allowed && (!rf.penalty_currency || rf.penalty_currency === x.total_currency) ? Math.max(0, cents(x.total_amount) - cents(rf.penalty_amount || 0)) : null, hold: sure ? 'sure' : can ? 'soft' : '', until: can ? Math.min(Date.parse(p.payment_required_by), sure ? Date.parse(p.price_guarantee_expires_at) : Infinity) : 0, ends: Date.parse(x.expires_at), pid: ((x.passengers || [])[0] || {}).id };
}
const person = (f, w) => [{ id: f.pid, title: w.sex === 'f' ? 'ms' : 'mr', gender: w.sex, given_name: w.first, family_name: w.last, born_on: w.born, email: w.email, phone_number: w.phone }];
const got = (d) => (d && d.id && d.booking_reference && !d.cancelled_at && !(d.payment_status || {}).awaiting_payment ? { ok: true, ref: d.id, code: d.booking_reference } : null);
const unsure = (r) => r.status === 200 || r.status === 202 || r.status === 500 || r.status === 502 || r.status === 504; // (its own list of answers after which a ticket may exist all the same)
const duffel = {
  sure: false,
  async search({ o, d, out, back }) { const r = await ask('/air/offer_requests?return_offers=true&supplier_timeout=15000', { slices: [{ origin: o, destination: d, departure_date: out }, ...(back ? [{ origin: d, destination: o, departure_date: back }] : [])], passengers: [{ type: 'adult' }], cabin_class: 'economy', max_connections: 1 }, 40e3); if (!r.data) throw new Error('duffel ' + r.status); return (r.data.offers || []).map(fromDuffel).filter(Boolean).sort((a, b) => a.price - b.price).slice(0, 12); },
  async fresh(f) { const r = await ask('/air/offers/' + f.id); if (!r.data) return { no: r.status < 500 ? 'gone' : 'down' }; const x = fromDuffel(r.data); return x && x.ends > Date.now() ? { price: x.price, until: x.until } : { no: 'gone' }; },
  async hold(f, who, id) { const r = await ask('/air/orders', { type: 'hold', selected_offers: [f.id], passengers: person(f, who), metadata: { grounded: id } }, 130e3), d = r.data; if (!d || !d.id) return { no: GONE.test(r.code) ? 'gone' : r.status === 422 || r.status === 400 ? 'details' : 'down' }; const p = d.payment_status || {}; return { ref: d.id, sure: !!p.price_guarantee_expires_at, until: Math.min(Date.parse(p.payment_required_by), Date.parse(p.price_guarantee_expires_at || p.payment_required_by)), price: cents(d.total_amount) }; },
  async book(o) {
    const pay = { type: 'balance', amount: money(o.price), currency: o.offer.cur }; let r;
    if (o.ref) { const now = await ask('/air/orders/' + o.ref); if (!now.data) return { no: 'down' }; const have = got(now.data); if (have) return have; if (now.data.cancelled_at) return { no: 'gone' }; const p = cents(now.data.total_amount); if (p !== o.price) return { moved: p }; } else { const p = await duffel.fresh(o.offer); if (p.no) return p; if (p.price !== o.price) return { moved: p.price }; } // (up to here nothing was bought)
    try { r = o.ref ? await ask('/air/payments', { order_id: o.ref, payment: pay }, 130e3) : await ask('/air/orders', { type: 'instant', selected_offers: [o.offer.id], passengers: person(o.offer, o.who), payments: [pay], metadata: { grounded: o.id } }, 130e3); } catch { return { wait: true }; }
    if (o.ref && r.data) return duffel.find(o); const ok = got(r.data); if (ok) return ok; if (r.data || unsure(r) || r.code === 'already_paid') return { wait: true }; return { no: r.code === 'price_changed' ? 'price' : GONE.test(r.code) ? 'gone' : 'airline' };
  },
  async find(o) { try { if (o.ref) { const r = await ask('/air/orders/' + o.ref); return got(r.data) || (r.data ? { none: true } : { wait: true }); } const r = await ask('/air/orders?limit=200'); if (!r.data) return { wait: true }; const m = r.data.find((x) => x.offer_id === o.offer.id || (x.metadata || {}).grounded === o.id); return m ? got(m) || { wait: true } : { none: true }; } catch { return { wait: true }; } },
  async quote(o) { const r = await ask('/air/order_cancellations', { order_id: o.ref }); if (!r.data) throw new Error('quote ' + r.status); if (r.data.refund_currency && r.data.refund_currency !== o.offer.cur) throw new Error('quote currency'); return { back: cents(r.data.refund_amount || 0), ref: r.data.id }; },
  async cancel(o, q) { if (!q.ref) return { no: 'quote' }; const r = await ask(`/air/order_cancellations/${q.ref}/actions/confirm`, {}, 130e3); if (r.data && r.data.confirmed_at) return { ok: true, back: cents(r.data.refund_amount || 0) }; const now = await ask('/air/orders/' + o.ref); return now.data && now.data.cancelled_at ? { ok: true, back: q.back } : { no: 'airline' }; },
};
export const SELL = { practice, duffel }, seller = () => (KEY() ? duffel : practice);
