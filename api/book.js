// Booking, in practice only: it does not exist on the live site (VERCEL_ENV). POST /api/book { op, k, ... } where k is this device's own key; the store
// keeps only its hash. One order goes  held | open -> paying -> authorized -> booking -> booked,  or ends as failed, expired or cancelled.
//   held: the airline keeps the seat until `until` (sure: and the price too). open: nothing is kept, the price can change until it is booked.
//   The money is reserved first, then the ticket is made, then the money is taken: nobody pays for a ticket that does not exist.
//   Each step is written down before it is done, one at a time (a lock), so that a double tap, a lost connection or a crash cannot buy twice.
import crypto from 'node:crypto';
import { kvOn, kv, allow, readBody, send, origin } from './_kv.js';
import { SELL, seller, place } from './_sell.js';
import { PAY, payer } from './_pay.js';
const DAY = 86400, KEEP = String(90 * DAY), hash = (s) => crypto.createHash('sha256').update(s).digest('base64url'), ORDER = /^b[\w-]{20}$/, now = () => Date.now(), WAIT = 3 * 3600e3; // (WAIT: how long a silent airline is asked before the money is let go)
const load = async (id) => { const [s] = await kv([['GET', 'beta:order:' + id]]); return s ? JSON.parse(s) : null; };
const save = async (o) => { const [r] = await kv([['SET', 'beta:order:' + o.id, JSON.stringify(o), 'EX', KEEP]]); if (r !== 'OK') throw new Error('store'); };
const step = (o, st) => { o.st = st; o.log.push([now(), st]); if (['booked', 'failed', 'expired', 'cancelled'].includes(st)) o.who = { first: o.who.first, last: o.who.last }; return o; }; // (birthday, mail and phone go once the airline has them, or needs them no more)
async function alone(id, f) { const k = 'beta:lock:' + id, me = crypto.randomUUID(); let mine = false; for (let i = 0; i < 12 && !mine; i++) { [mine] = await kv([['SET', k, me, 'NX', 'EX', '290']]); if (!mine) await new Promise((r) => setTimeout(r, 250)); } if (!mine) return { busy: true }; try { return await f(); } finally { try { const [x] = await kv([['GET', k]]); if (x === me) await kv([['DEL', k]]); } catch { /* it lapses by itself */ } } }
const day = (s) => /^\d{4}-\d\d-\d\d$/.test(s || '') && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
export function whoOk(w) { const t = (s, n) => String(s || '').normalize('NFC').trim().replace(/\s+/g, ' ').slice(0, n), x = { first: t(w && w.first, 20), last: t(w && w.last, 20), born: t(w && w.born, 10), sex: w && w.sex === 'f' ? 'f' : w && w.sex === 'm' ? 'm' : '', email: t(w && w.email, 120), phone: t(w && w.phone, 24).replace(/[\s().-]/g, '') }, name = /^[\p{L}][\p{L} '’-]*$/u; let b = false; try { b = day(x.born); } catch { /* no such day */ }
  const age = b ? (now() - Date.parse(x.born)) / (365.25 * DAY * 1e3) : 0, bad = !name.test(x.first) ? 'first' : !name.test(x.last) ? 'last' : !b || age < 18 || age > 110 ? 'born' : !x.sex ? 'sex' : !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(x.email) ? 'email' : !/^\+[1-9]\d{7,14}$/.test(x.phone) ? 'phone' : ''; return bad ? { bad } : { who: x }; }
// what the device gets to see
const show = (o) => ({ id: o.id, st: o.st, name: o.offer.name, legs: o.offer.legs, price: o.price, was: o.was || 0, cur: o.offer.cur, sure: !!o.sure, until: o.until || 0, code: o.code || '', who: `${o.who.first} ${o.who.last}`, money: o.money || '', back: o.back || 0, refund: o.offer.refund, why: o.why || '', practice: o.offer.by === 'practice', made: o.log[0][0], pay: o.st === 'paying' && o.pay ? { kind: o.pay.kind, url: o.pay.url } : null });

// money that waits for its next step; what does not work now is tried again whenever the order is looked at
async function square(o) {
  if (o.loose && o.loose.length) { const left = []; for (const [kind, i] of o.loose) { try { if (!(await PAY[kind].free(i))) left.push([kind, i]); } catch { left.push([kind, i]); } } o.loose = left; if (!left.length && o.money === 'held' && o.st !== 'booked') o.money = 'released'; }
  const P = o.paid && PAY[o.paid[0]]; if (P && o.st === 'booked' && o.money === 'held') { try { if (await P.take(o.paid[1])) o.money = 'taken'; } catch (e) { if (e.message === 'lapsed') o.money = 'lost'; } }
  if (P && o.st === 'cancelled' && o.money === 'taken') { if (!o.back) o.money = 'kept'; else { try { if (await P.give(o.paid[1], o.back, 'back-' + o.id)) o.money = 'returned'; } catch { /* again later */ } } }
  await save(o); return o;
}
const letGo = (o) => { if (o.paid) (o.loose ||= []).push(o.paid); o.paid = null; o.pay = null; };
function apply(o, r) {
  if (r.ok) { o.ref = r.ref; o.code = r.code; o.why = ''; return step(o, 'booked'); }
  if (r.moved != null) { letGo(o); o.was = o.price; o.price = r.moved; o.why = 'price'; return step(o, o.ref ? 'held' : 'open'); }
  if (r.no) { letGo(o); o.why = r.no; return step(o, 'failed'); } return o; // (wait: it stays as it is)
}
// bring one order as far as it can go now
export async function settle(o) {
  const S = SELL[o.offer.by];
  if (o.st === 'paying') { const p = await PAY[o.pay.kind].look(o.pay); if (p.st === 'gone') { o.pay = null; step(o, o.ref ? 'held' : 'open'); await save(o); } else if (p.st === 'authorized' || p.st === 'taken') { o.paid = [o.pay.kind, p.intent]; o.money = 'held'; if (p.amount !== o.price || p.cur !== o.offer.cur) { letGo(o); o.why = 'amount'; step(o, 'failed'); } else step(o, 'authorized'); await save(o); } }
  if (o.st === 'authorized') { step(o, 'booking'); await save(o); let r; try { r = await S.book(o); } catch { r = { wait: true }; } apply(o, r); await save(o); }
  else if (o.st === 'booking') { let r = await S.find(o); if (r.none) r = S.sure || now() - o.log[o.log.length - 1][0] > WAIT ? { no: 'airline' } : { wait: true }; apply(o, r); await save(o); }
  if ((o.st === 'held' || o.st === 'open') && o.until && o.until < now()) { step(o, 'expired'); await save(o); }
  return square(o);
}
const settled = (o) => ['booked', 'failed', 'expired', 'cancelled'].includes(o.st) && !(o.loose && o.loose.length) && o.money !== 'held' && !(o.st === 'cancelled' && o.money === 'taken');

export default async function book(req, res) {
  if (process.env.VERCEL_ENV === 'production') return send(res, 404, { no: 'page' });
  if (req.method !== 'POST') return send(res, 405, { no: 'method' }); if (!kvOn()) return send(res, 503, { no: 'store' });
  const b = await readBody(req, 8192); if (!b || !/^[\w-]{40,64}$/.test(b.k || '')) return send(res, 400, { no: 'key' }); const own = hash('book:' + b.k), op = String(b.op || '');
  try {
    if (op === 'search') {
      let ok = false; try { ok = day(b.out) && (!b.back || (day(b.back) && b.back >= b.out)); } catch { /* no such day */ } const today = new Date(now() - 12 * 3600e3).toISOString().slice(0, 10); if (!ok || b.out < today || !place(b.o) || !place(b.d) || b.o === b.d) return send(res, 400, { no: 'trip' });
      if (!(await allow(req, 'booksearch', 60, 3600))) return send(res, 429, { no: 'many' }); const L = await seller().search({ o: b.o, d: b.d, out: b.out, back: b.back || '' }); if (L.length) await kv(L.map((f) => ['SET', 'beta:offer:' + f.id, JSON.stringify(f), 'EX', '3600']));
      return send(res, 200, { practice: seller() === SELL.practice, offers: L.map(({ pid, by, ...f }) => f) });
    }
    if (op === 'list') { const [ids] = await kv([['SMEMBERS', 'beta:own:' + own]]); if (!ids || !ids.length) return send(res, 200, { orders: [] }); const [raw] = await kv([['MGET', ...ids.slice(-200).map((i) => 'beta:order:' + i)]]); const L = await Promise.all((raw || []).filter(Boolean).map((s) => JSON.parse(s)).map(async (o) => { const due = !settled(o) && (o.st !== 'held' && o.st !== 'open' || o.until < now() || (o.loose || []).length); if (!due) return o; try { const r = await alone(o.id, async () => settle(await load(o.id))); return r.busy ? o : r; } catch { return o; } })); return send(res, 200, { orders: L.map(show) }); }
    if (op === 'keep') { // { offer, who, tap, hold }: the airline keeps it (hold), or it is written down to be paid at once
      const w = whoOk(b.who); if (w.bad) return send(res, 400, { no: 'who', at: w.bad }); if (!/^[\w-]{16,64}$/.test(b.tap || '')) return send(res, 400, { no: 'tap' }); const id = 'b' + hash(own + b.tap).slice(0, 20), had = await load(id); if (had) return send(res, 200, { order: show(had) });
      if (!(await allow(req, 'bookkeep', 30, 3600))) return send(res, 429, { no: 'many' }); const [s] = await kv([['GET', 'beta:offer:' + String(b.offer).slice(0, 80)]]), f = s && JSON.parse(s); if (!f) return send(res, 410, { no: 'gone' });
      const r = await alone(id, async () => { const twice = await load(id); if (twice) return { order: show(twice) }; const S = SELL[f.by], p = await S.fresh(f); if (p.no) return { no: p.no }; if (p.price !== b.price) { f.price = p.price; await kv([['SET', 'beta:offer:' + f.id, JSON.stringify(f), 'EX', '3600']]); return { no: 'price', price: p.price }; }
        const o = { id, own, offer: f, who: w.who, price: p.price, until: f.ends, tries: 0, log: [] }; if (b.hold && f.hold) { const h = await S.hold(f, w.who, id); if (h.no) return { no: h.no }; Object.assign(o, { ref: h.ref, until: h.until, sure: h.sure, price: h.price }); step(o, 'held'); } else step(o, 'open'); await save(o); await kv([['SADD', 'beta:own:' + own, id], ['EXPIRE', 'beta:own:' + own, KEEP]]); return { order: show(o) }; });
      return send(res, r.busy ? 409 : r.no ? (r.no === 'gone' ? 410 : r.no === 'down' ? 502 : 409) : 200, r.busy ? { no: 'busy' } : r);
    }
    if (!ORDER.test(b.id || '')) return send(res, 400, { no: 'order' }); const first = await load(b.id); if (!first || first.own !== own) return send(res, 404, { no: 'order' });
    const r = await alone(b.id, async () => {
      let o = await load(b.id); if (op === 'card' && o.st === 'paying' && o.pay.kind === 'card') await PAY.card.say(o.pay.id, b.yes === true); // (the practice card)
      o = await settle(o); if (op === 'check' || op === 'card') return { order: show(o) };
      if (op === 'pay') { // { price }: what stood on the screen. Another price is shown first, never charged
        if (o.st === 'paying') return { order: show(o) }; if (o.st !== 'held' && o.st !== 'open') return { no: 'state', order: show(o) };
        if (o.st === 'open') { const p = await SELL[o.offer.by].fresh(o.offer); if (p.no) { if (p.no === 'down') return { no: 'down' }; o.why = p.no; step(o, 'expired'); await save(o); return { no: 'gone', order: show(o) }; } if (p.price !== o.price) { o.was = o.price; o.price = p.price; await save(o); } }
        if (b.price !== o.price) return { no: 'price', order: show(o) }; o.tries++; o.why = ''; o.was = 0; o.money = ''; await save(o); const P = payer(); o.pay = await P.start(o, origin(req)); step(o, 'paying'); await save(o); return { order: show(o) }; }
      if (op === 'cancel') { // without `yes`: what comes back; with it: done, if that is still so
        const S = SELL[o.offer.by]; if (o.st === 'paying') { try { await PAY[o.pay.kind].stop(o.pay); } catch { /* it was paid, or has ended: looked at next */ } o = await settle(o); } if (!['held', 'open', 'booked'].includes(o.st)) return { no: 'state', order: show(o) }; if (o.st === 'booked' && o.money === 'held') return { no: 'busy' };
        const q = o.ref ? await S.quote(o) : { back: 0 }; if (b.yes !== true || (o.st === 'booked' && b.back !== q.back)) return { ask: true, back: q.back, order: show(o) }; if (o.ref) { const c = await S.cancel(o, q); if (c.no) return { no: c.no }; o.back = o.money === 'taken' ? Math.min(c.back, o.price) : 0; } step(o, 'cancelled'); await save(o); return { order: show(await square(o)) }; }
      return { no: 'op' };
    });
    return send(res, r.busy ? 409 : r.no ? 409 : 200, r.busy ? { no: 'busy' } : r);
  } catch (e) { console.error('book', op, e.message); return send(res, 502, { no: 'down' }); }
}
