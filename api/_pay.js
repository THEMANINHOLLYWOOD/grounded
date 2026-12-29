// The money. A card is only reserved when somebody pays; it is charged after the airline has given a ticket, and let go if it has not. Stripe's own page takes
// the card (Link, Apple Pay and Google Pay stand there too), so no card number ever comes near Grounded. Practice keys only: a live one is not used.
// Without a key the practice card answers the same questions.
//   start(order, back) -> { kind, id, url };  look(pay) -> { st: 'open' | 'authorized' | 'taken' | 'gone', intent, amount, cur };  stop(pay)
//   take(intent), free(intent), give(intent, cents, key) -> true once it is so
import { kv } from './_kv.js';
const KEY = () => { const k = process.env.STRIPE_SECRET_KEY || ''; return /^(sk|rk)_test_/.test(k) ? k : ''; };
async function ask(path, form, idem) { const r = await fetch('https://api.stripe.com/v1/' + path, { method: form ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + KEY(), ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(idem ? { 'idempotency-key': idem } : {}) }, body: form ? new URLSearchParams(form).toString() : undefined, signal: AbortSignal.timeout(20e3) }), j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error('stripe ' + r.status + ' ' + ((j.error || {}).code || '')); e.code = (j.error || {}).code; throw e; } return j; }
const stripe = {
  async start(o, back) { const s = await ask('checkout/sessions', { mode: 'payment', 'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': o.offer.cur.toLowerCase(), 'line_items[0][price_data][unit_amount]': String(o.price), 'line_items[0][price_data][product_data][name]': `Flight ${o.offer.legs.map((l) => `${l.o} to ${l.d}`).join(', ')}`, 'payment_intent_data[capture_method]': 'manual', 'payment_intent_data[metadata][order]': o.id, client_reference_id: o.id, success_url: `${back}/booked?paid=${o.id}`, cancel_url: `${back}/booked?left=${o.id}`, expires_at: String(Math.floor(Date.now() / 1000) + 31 * 60) }, `start-${o.id}-${o.tries}`); return { kind: 'stripe', id: s.id, url: s.url }; },
  async look(p) { const s = await ask(`checkout/sessions/${p.id}?expand[]=payment_intent`), i = s.payment_intent || {}; const st = i.status === 'requires_capture' ? 'authorized' : i.status === 'succeeded' ? 'taken' : s.status === 'open' ? 'open' : s.status === 'complete' && i.status !== 'canceled' ? 'open' : 'gone'; return { st, intent: i.id, amount: i.amount, cur: String(i.currency || '').toUpperCase() }; },
  async stop(p) { await ask(`checkout/sessions/${p.id}/expire`, {}); },
  async take(i) { const p = await ask('payment_intents/' + i); if (p.status === 'succeeded') return true; if (p.status !== 'requires_capture') throw new Error('lapsed'); return (await ask(`payment_intents/${i}/capture`, {}, 'take-' + i)).status === 'succeeded'; },
  async free(i) { const p = await ask('payment_intents/' + i); if (p.status === 'canceled') return true; if (p.status === 'succeeded') return stripe.give(i, p.amount_received, 'free-' + i); return (await ask(`payment_intents/${i}/cancel`, {}, 'free-' + i)).status === 'canceled'; },
  async give(i, c, key) { const r = await ask('refunds', { payment_intent: i, amount: String(c) }, key); return r.status === 'succeeded' || r.status === 'pending'; },
};
const get = async (id) => { const [s] = await kv([['GET', 'beta:pay:' + id]]); return s ? JSON.parse(s) : null; }, put = (id, p) => kv([['SET', 'beta:pay:' + id, JSON.stringify(p), 'EX', String(90 * 86400)]]);
const card = {
  async start(o) { const id = `${o.id}-${o.tries}`; if (!(await get(id))) await put(id, { st: 'open', amount: o.price, cur: o.offer.cur, till: Date.now() + 31 * 60e3, back: 0 }); return { kind: 'card', id, url: '' }; },
  async look(p) { const c = await get(p.id); if (!c) return { st: 'gone' }; return { st: c.st === 'open' && c.till < Date.now() ? 'gone' : c.st, intent: p.id, amount: c.amount, cur: c.cur }; },
  async stop(p) { const c = await get(p.id); if (c && c.st !== 'open') throw new Error('too late'); if (c) await put(p.id, { ...c, st: 'gone' }); },
  async say(id, yes) { const c = await get(id); if (c && c.st === 'open' && c.till > Date.now()) await put(id, { ...c, st: yes ? 'authorized' : 'gone' }); },
  async take(i) { const c = await get(i); if (c.st === 'taken') return true; if (c.st !== 'authorized') throw new Error('lapsed'); await put(i, { ...c, st: 'taken' }); return true; },
  async free(i) { const c = await get(i); await put(i, { ...c, st: 'gone' }); return true; },
  async give(i, n) { const c = await get(i); if (c.st !== 'returned') await put(i, { ...c, st: 'returned', back: n }); return true; },
};
export const PAY = { stripe, card }, payer = () => (KEY() ? stripe : card);
