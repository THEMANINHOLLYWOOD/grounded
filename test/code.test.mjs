// What a typed code stands for (code.js): the day of a flight number typed without one, and an airline's booking code.
// Pure, no network. usage: node test/code.test.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs';
import { dayOf, chips, bookingCode, bookingsIn, keepBooked, booked, moveBooked, beside, whole } from '../code.js';
const ok = (m) => console.log('ok  ' + m), H = 3600e3, D = 24 * H;
// a flight that leaves New York at 15:10 every day and lands three hours later; its plan on a day (New York is UTC-5 in December)
const daily = (dep, len) => (d) => { const t0 = Date.parse(d + 'T00:00:00-05:00') + dep * H; return { t0, t1: t0 + len * H }; }, at = daily(15 + 1 / 6, 3), ny = (s) => Date.parse('2026-12-' + s + ':00-05:00');

// ================= only a number: which day
{ const day = (s, o = {}) => dayOf({ now: ny(s), today: '2026-12-' + s.slice(0, 2), at, ...o });
  assert.deepEqual(day('24T09:00'), { date: '2026-12-24', why: 'next' }, 'this morning: the one this afternoon');
  assert.deepEqual(day('24T16:00'), { date: '2026-12-24', why: 'air' }, 'while it flies: today');
  assert.deepEqual(day('24T18:50'), { date: '2026-12-24', why: 'landed' }, 'just landed: somebody is waiting for it');
  assert.deepEqual(day('24T20:00'), { date: '2026-12-25', why: 'next' }, 'gone for today: tomorrow'); ok('a number alone: the flight in the air, or the next to leave'); }
{ const red = daily(22, 6), at2 = (s, o = {}) => dayOf({ now: ny(s), today: '2026-12-' + s.slice(0, 2), at: red, ...o }).date;
  assert.equal(at2('25T02:00'), '2026-12-24', 'over midnight: the one that left last night'); assert.equal(at2('25T12:00'), '2026-12-25');
  // somebody in New York, a flight out of Tokyo: there it is tomorrow already
  const tokyo = (d) => { const t0 = Date.parse(d + 'T12:00:00+09:00'); return { t0, t1: t0 + 12 * H }; }; assert.equal(dayOf({ now: ny('24T21:00'), today: '2026-12-24', at: tokyo }).date, '2026-12-25', 'at noon on the 25th in Tokyo');
  assert.equal(dayOf({ now: ny('24T12:00'), today: '2026-12-24', at: tokyo }).date, '2026-12-25', 'and not the one that landed'); ok('over midnight and over the date line'); }
{ // heard in the air, long after its usual time: late, not tomorrow's
  assert.deepEqual(dayOf({ now: ny('24T21:00'), today: '2026-12-24', at, up: true }), { date: '2026-12-24', why: 'air' }); assert.equal(dayOf({ now: ny('25T01:00'), today: '2026-12-25', at, up: true }).date, '2026-12-24', 'later still: yesterday’s'); assert.equal(dayOf({ now: ny('24T14:55'), today: '2026-12-24', at, up: true }).date, '2026-12-24', 'a little early');
  // nothing known of its times: today, and it says so
  for (const f of [() => null, () => ({ t0: 1, t1: 2, noTime: true })]) { assert.deepEqual(dayOf({ now: ny('24T21:00'), today: '2026-12-24', at: f }), { date: '2026-12-24', why: '' }); assert.deepEqual(dayOf({ now: ny('24T21:00'), today: '2026-12-24', at: f, up: true }), { date: '2026-12-24', why: 'air' }); }
  // one of your own flights already: that day, not the next one it happens to fly
  const mine = [{ date: '2026-12-20', t1: ny('20T18:10') }, { date: '2026-12-31', t1: ny('31T18:10') }, { date: '2026-12-28', t1: ny('28T18:10') }];
  assert.deepEqual(dayOf({ now: ny('24T09:00'), today: '2026-12-24', at, mine }), { date: '2026-12-28', why: 'mine' }); assert.equal(dayOf({ now: ny('24T09:00'), today: '2026-12-24', at, mine: mine.slice(0, 1) }).date, '2026-12-24', 'a flight that is over does not count'); ok('late flights, unknown times, and flights that are yours already'); }

// ================= another day in one tap
{ const L = chips('2026-12-24', '2026-12-25'); assert.deepEqual(L.map((c) => c.say), ['Today', 'Tomorrow', 'Sat 26', 'Sun 27', 'Mon 28', 'Tue 29', 'Wed 30']); assert.deepEqual(L.filter((c) => c.on).map((c) => c.date), ['2026-12-25']);
  const far = chips('2026-12-24', '2027-01-14'); assert.equal(far.length, 8); assert.deepEqual(far[7], { date: '2027-01-14', say: 'Thu, Jan 14', on: true }); const past = chips('2026-12-24', '2026-12-23'); assert.deepEqual(past[0], { date: '2026-12-23', say: 'Yesterday', on: true }); assert.equal(chips('2026-12-24', '2026-12-02')[0].say, 'Wed, Dec 2');
  assert.equal(chips('2026-12-30', '2026-12-30')[2].say, 'Fri 1'); ok('the next seven days, and the chosen one wherever it lies'); }

// ================= an airline's booking code
{ for (const [t, c] of [['K7M2QX', 'K7M2QX'], [' k7m2qx ', 'K7M2QX'], ['#K7M2QX', 'K7M2QX'], ['QZXKDF', 'QZXKDF'], ['confirmation k7m2qx', 'K7M2QX'], ['my confirmation code is K7M2QX', 'K7M2QX'], ['Confirmation number: GZK4QX', 'GZK4QX'], ['PNR QZXKDF', 'QZXKDF'], ['booking ref K7M2QX', 'K7M2QX'], ['conf# K7M2QX', 'K7M2QX'], ['EK9T4XB', 'EK9T4XB']]) assert.equal(bookingCode(t), c, t);
  for (const t of ['UA1930', 'ua 1930', 'DL4012', 'B61234', 'UAL1930', 'United 1930', 'Atlanta to LA', 'boston', '123456', 'Delta', '', 'UA1930 friday', 'confirmation', 'the 7th of May', 'AA100, DL401']) assert.equal(bookingCode(t), '', 'no booking code: ' + t); ok('a booking code is told from a flight number, a city and a sentence'); }
{ // in a mail that was pasted, or on a pass
  const mail = 'Thanks for flying with us!\nConfirmation number: K7M2QX\nUA 1930 San Francisco (SFO) to Washington (IAD) Mon, Dec 28\nTicket 0162345678901\nConfirmation code K7M2QX, please keep it. Your confirmation will arrive soon.'; assert.deepEqual(bookingsIn(mail), ['K7M2QX']); assert.deepEqual(bookingsIn('Record locator:\n  GZK4QX  \nBooking reference: QZXKDF'), ['GZK4QX', 'QZXKDF']); assert.deepEqual(bookingsIn('Your confirmation number will follow. Booking number 123456'), []); ok('found in a confirmation email'); }
{ // kept on this device with its flights, and forgotten a month after the last of them
  const f = { code: 'UA1930', date: '2026-12-28', o: 'SFO', d: 'IAD' }, now = ny('24T09:00'); let B = keepBooked(null, 'k7m2qx', [f, { code: 'UA88', date: '2027-01-03', o: 'IAD', d: 'SFO', secret: 1 }], now); assert.deepEqual(booked(B, 'K7M2QX').map((q) => q.code), ['UA1930', 'UA88']); assert.equal(JSON.stringify(B).includes('secret'), false, 'only the number, the day and the airports');
  B = keepBooked(B, 'K7M2QX', [f], now); assert.equal(booked(B, 'k7m2qx').length, 2, 'the same flight is not kept twice'); assert.deepEqual(booked(B, 'QZXKDF'), []); assert.deepEqual(booked(null, 'QZXKDF'), []); assert.deepEqual(booked('broken', 'QZXKDF'), []);
  B = keepBooked(B, 'QZXKDF', [{ ...f, date: '2027-03-01' }], ny('24T09:00') + 60 * D); assert.deepEqual(booked(B, 'K7M2QX'), [], 'long over'); assert.equal(booked(B, 'QZXKDF').length, 1); for (let i = 0; i < 80; i++) B = keepBooked(B, 'AAA' + String(100 + i), [{ ...f, date: '2027-03-01' }], ny('24T09:00') + 60 * D); assert.ok(Object.keys(B).length <= 40, 'a few dozen at most'); ok('the code is kept with its flights, on this device'); }
{ // a flight moved to another day takes its code along; and what was typed beside a code
  const f = { code: 'UA1930', date: '2026-12-24', o: 'IAD', d: 'SAN' }, B = moveBooked(keepBooked({}, 'K7M2QX', [f], ny('24T09:00')), 'UA1930', '2026-12-24', '2026-12-26'); assert.deepEqual(booked(B, 'K7M2QX'), [{ ...f, date: '2026-12-26' }]); assert.deepEqual(moveBooked(null, 'UA1930', 'a', 'b'), {});
  for (const t of ['K7M2QX', 'my confirmation number is K7M2QX', 'Conf #: K7M2QX', 'united K7M2QX.']) assert.equal(beside(t, 'K7M2QX'), '', t); assert.equal(beside('K7M2QX UA1930', 'K7M2QX'), 'UA1930'); assert.equal(beside('K7M2QX Atlanta to LA', 'K7M2QX'), 'Atlanta to LA'); ok('it moves with its flight, and other words beside it are seen'); }
{ // a whole message (an email, a pass) or something somebody typed: they are read in two different ways
  const mail = 'Your confirmation number: QZ4KDF. Flight UA523 San Francisco (SFO) to New York (JFK) Mar 3, 2027. Flight UA524 New York (JFK) to San Francisco (SFO) Mar 9, 2027';
  for (const t of [mail, 'Flight UA523\nMar 3, 2027', 'M1DOE/JANE            EK7M2QX IADSANUA 1930 358Y012A0045 100']) assert.equal(whole(t), true, t); for (const t of ['UA1930', 'K7M2QX', 'Confirmation K7M2QX, Delta 401 tomorrow', 'Delta 401 on Friday and American 22 on Dec 28', 'Atlanta to LA on Friday', 'I flew from San Francisco to New York with United last Tuesday evening', '  UA1930\n', '', null]) assert.equal(whole(t), false, String(t)); ok('an email is told from a few typed words'); }
{ // it never leaves the device: no request, link or plan is made from it
  const src = fs.readFileSync(new URL('../code.js', import.meta.url), 'utf8'); assert.ok(!/fetch|XMLHttp|sendBeacon|WebSocket|https?:/.test(src), 'code.js asks nobody'); ok('the module makes no request'); }
console.log('code: all good');
