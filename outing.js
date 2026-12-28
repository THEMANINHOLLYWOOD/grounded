// A group trip, thought through (the page is crew.js): who a ticket belongs to, which way each flight goes, and the days one after another with the rides
// between. No page and no network in here, so that it can be tested. A place is { code, name, city, country, region, lat, lon }; a flight is one of a plan's,
// { code, date, o, d, t }, with what the server knows of it beside it (mine.js).
import { goes, idOf } from './mine.js';
import { dayAt, addDays, kmOf, MIN, HOUR, DAY } from './when.js';

// festivals whose place and days were looked up, so that the name is enough. Only what the organisers or the venue's city say; anything else is asked for
export const EVENTS = [{ is: /\bproper\b/i, a: '2026-12-31', b: '2027-01-01', spot: { n: 'Petco Park', a: '100 Park Boulevard, San Diego', lat: 32.70719, lon: -117.15691 } }]; // sandiego.org, "Proper NYE/NYD"
export const eventOf = (title, today) => EVENTS.find((e) => e.is.test(title || '') && e.b >= today && Date.parse(e.a) - Date.parse(today) < 330 * DAY) || null;

// ---- names. LOPEZ/MAYAMS -> Maya; Maya Lopez -> Maya
const cap = (s) => s.toLowerCase().replace(/(^|[-'\u2019 ])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
export function firstName(who) {
  const s = String(who || '').replace(/\s+/g, ' ').trim(); if (!s) return ''; const i = s.indexOf('/'); let f = i >= 0 ? s.slice(i + 1).trim() : s.replace(/^(mrs?|ms|miss|mstr|dr)\.?\s+/i, ''); f = f.split(' ')[0] || (i >= 0 ? s.slice(0, i) : '');
  if (i >= 0 && !/ /.test(s.slice(i + 1).trim())) f = f.replace(/^(\p{L}{3,}?)(MRS|MISS|MSTR|MR|MS)$/u, '$1'); return cap(f.replace(/[^\p{L}\p{M}'\u2019-]/gu, '')).slice(0, 24);
}
// who flies what, in typed words: "maya ua2075 dec 30 back ua555 jan 2, sam dl 40 dec 30" -> [{ name, text }]. lines(w): is this word an airline's sign or name
const MONTH = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)\.?$/i, WEEK = /^(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?\.?$/i, FILL = new Set('is on flying flies fly takes taking has with flight flights the a in lands landing arrives arriving coming gets booked and then'.split(' ')), NOT = new Set('back return returning returns home out outbound inbound then leaves leaving from to at by for via i im me my we us our friend friends today tomorrow tonight am pm air airlines airline airways flt no number confirmation'.split(' '));
export function people(text, line = () => false) {
  const W = []; let end = 0; for (const m of String(text || '').matchAll(/[^\s,;]+/g)) { W.push({ w: m[0], i: m.index, cut: /[,;\n]/.test(text.slice(end, m.index)), nl: /[;\n]/.test(text.slice(end, m.index)) }); end = m.index + m[0].length; }
  const word = (x) => x && /^\p{L}[\p{L}'\u2019.-]*:?$/u.test(x.w), bare = (x) => x.w.replace(/['\u2019]s$|:$/gi, '').toLowerCase(), out = [];
  const starts = (k) => { const x = W[k], m = /^([a-z]{2,3}|[a-z]\d|\d[a-z])-?\d{1,4}$/i.exec(x.w); if (m) return line(m[1]) && !MONTH.test(m[1]); return line(x.w) && !MONTH.test(x.w) && W[k + 1] && !W[k + 1].cut && (/^#?\d{1,4}$/.test(W[k + 1].w) || (/^(air|airlines|flight)$/i.test(W[k + 1].w) && W[k + 2] && /^\d{1,4}$/.test(W[k + 2].w))); };
  for (let k = 0; k < W.length; k++) { if (!starts(k)) continue; let j = k - 1, cut = W[k].nl; while (j >= 0 && !cut && FILL.has(bare(W[j]))) { cut = W[j].nl; j--; } const N = []; while (j >= 0 && !cut && word(W[j]) && !FILL.has(bare(W[j])) && !NOT.has(bare(W[j])) && !MONTH.test(bare(W[j])) && !WEEK.test(bare(W[j])) && !line(W[j].w)) { N.unshift(W[j]); cut = W[j].cut; j--; if (N.length > 3) break; }
    const before = j >= 0 && !cut ? bare(W[j]) : ''; if (N.length && N.length < 4 && !/^(to|from|in|at)$/.test(before)) out.push({ name: cap(bare(N[0])).slice(0, 24), i: N[0].i }); }
  if (!out.length) return [{ name: '', text: String(text || '') }]; if (text.slice(0, out[0].i).match(/\d/)) out.unshift({ name: '', i: 0 }); return out.map((p, n) => ({ name: p.name, text: text.slice(p.i, n + 1 < out.length ? out[n + 1].i : text.length).replace(p.name ? /^[^\s,;]+/ : /^$/, '').trim() })).reduce((L, p) => { const l = L[L.length - 1]; if (l && l.name === p.name) l.text += '\n' + p.text; else L.push(p); return L; }, []);
}
// "tomorrow" and "friday" as days a ticket would print
export const dated = (text, today) => String(text).replace(/\b(today|tonight|tomorrow|(?:next\s+)?(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?)\b/gi, (w) => { const l = w.toLowerCase().replace(/^next\s+/, ''); if (/\d/.test(text.slice(text.toLowerCase().indexOf(l) + l.length).match(/^,?\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d/i) || '')) return ''; const n = l === 'tomorrow' ? 1 : /^to/.test(l) ? 0 : (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(l.slice(0, 3)) - new Date(today + 'T12:00:00Z').getUTCDay() + 7) % 7; return addDays(today, n); });

// airports typed in small letters, "ewr to san", as a ticket prints them. is(c): is there an airport of that code
export const ports = (text, is) => String(text).replace(/\b([a-z]{3})(\s*(?:to|-|\u2013|>|\u2192)\s*)([a-z]{3})\b/gi, (w, a, m, b) => (is(a.toUpperCase()) && is(b.toUpperCase()) ? a.toUpperCase() + m + b.toUpperCase() : w));

// ---- a seat in the trip for everybody whose ticket was read. found: [{ name, fl }]. The same name is the same person; a ticket without one is
// the way back of the one person whose way there it fits, and somebody else's otherwise -> { ops, who: [t], full }
export function seat(found, { names = [], fl = [] }) {
  const N = Array.from({ length: 8 }, (_, i) => names[i] || ''), F = fl.map((q) => ({ ...q, t: q.t | 0 })), ops = [], who = []; let full = false; const free = () => N.findIndex((n, t) => !n && !F.some((q) => q.t === t));
  for (const p of found) { if (!p.fl.length) continue; const A = p.fl.slice().sort((x, y) => x.date.localeCompare(y.date)), z = A[A.length - 1]; let t = p.name ? N.findIndex((n) => n.toLowerCase() === p.name.toLowerCase()) : -1;
    const same = (n) => F.filter((q) => q.t === n), knows = (n) => A.every((a) => F.some((q) => q.t === n && q.code === a.code && q.date === a.date)); if (t < 0) t = N.findIndex((n, i) => !n && knows(i)); // (the same ticket once more, now perhaps with a name)
    // (there and back: the other half of somebody's way, when only one person's fits)
    if (t < 0) { const C = N.map((n, i) => i).filter((i) => !(N[i] && p.name) && same(i).some((q) => q.o && q.d && q.d === A[0].o && q.o === z.d && q.date <= A[0].date || (q.o && q.o === z.d && q.d === A[0].o && q.date >= z.date)) && !same(i).some((q) => q.o === A[0].o && q.d === z.d)); if (C.length === 1) t = C[0]; } if (t < 0) t = free(); if (t < 0) { full = true; continue; }
    if (p.name && !N[t]) { N[t] = p.name; ops.push({ op: 'name', t, name: p.name }); } for (const q of A) { if (F.some((x) => x.t === t && x.code === q.code && x.date === q.date)) continue; const n = { code: q.code, date: q.date, o: q.o || '', d: q.d || '', t }; F.push(n); ops.push({ op: 'add', ...n }); } if (!who.includes(t)) who.push(t); }
  return { ops, who, full };
}

// ---- when a flight leaves and lands, in ms: as it really did, else as it usually does. sure: heard from the aircraft
export function times(q, T) {
  const x = q.x || [], u = q.u || [], U = (T && T.usual) || {}; const off = (T && T.off) || (x[0] ? x[0] * 1000 : 0), on = (T && T.on) || (x[1] ? x[1] * 1000 : 0), eta = (T && T.eta) || 0;
  return { t0: off || U.t0 || (u[0] ? u[0] * 1000 : 0), t1: on || eta || U.t1 || (u[1] ? u[1] * 1000 : 0), left: !!off, landed: !!on || (T && T.st === 'down') || false, air: !!T && (T.st === 'air' || T.st === 'quiet') };
}
const NEAR = 160; // an airport within this many kilometres is one's own
// the airport it is all about: the one near the place, else the one most people fly to (of somebody's flights, the one before the longest stay)
export function hubOf(F, at) {
  const count = new Map(), add = (p, n = 1) => { if (p) count.set(p.code, { p, n: ((count.get(p.code) || {}).n || 0) + n }); }, top = () => [...count.values()].sort((a, b) => b.n - a.n)[0]; if (at) { for (const f of F) for (const p of [f.a, f.b]) if (p && kmOf(p, at) < NEAR) add(p); const h = top(); if (h) return h.p; count.clear(); }
  for (const t of new Set(F.flatMap((f) => f.who))) { const L = F.filter((f) => f.who.includes(t) && f.a && f.b).sort((x, y) => x.q.date.localeCompare(y.q.date) || x.t0 - y.t0); if (!L.length) continue; let best = L[L.length - 1], stay = 0; for (let i = 0; i + 1 < L.length; i++) { const d = Date.parse(L[i + 1].q.date) - Date.parse(L[i].q.date); if (d > stay) { stay = d; best = L[i]; } } add(best.b); } const h = top(); return h ? h.p : null;
}
export const crowd = (L) => (L.length < 2 ? L[0] || '' : `${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}`);
// drive(from, to): { s, m } of a drive that was looked up already, or null
// -> { hub, first, last, rows: [{ day, kind: in, out, fly, day or ride, ... }], rides: [{ id, from, to }] }
export function plan({ fl, names = [], home = null, spot = null, days = null, T = () => null }, place, drive = () => null) {
  const by = new Map(); for (const q of fl) { const id = idOf(q), o = by.get(id); if (o) { if (!o.who.includes(q.t | 0)) o.who.push(q.t | 0); if (!o.q.u && q.u) o.q = q; } else { const [a, b] = goes(q).map(place); by.set(id, { id, q, a, b, who: [q.t | 0], ...times(q, T(q)) }); } }
  const F = [...by.values()], at = spot || home, hub = hubOf(F, at), near = (p) => !!p && !!hub && (p.code === hub.code || (at && kmOf(hub, at) < NEAR ? kmOf(p, at) < NEAR : kmOf(p, hub) < 90)), nm = (f) => crowd(f.who.map((t) => names[t] || 'Somebody')), rows = [], R = new Map();
  const port = (p) => ({ key: p.code, code: p.code, name: p.name || p.code, lat: p.lat, lon: p.lon }), H = home && { key: 'home', name: home.n, lat: home.lat, lon: home.lon }, V = spot && { key: 'spot', name: spot.n, lat: spot.lat, lon: spot.lon }, base = H || V, within = (p, q) => p && q && kmOf(p, q) < 250 && kmOf(p, q) > 0.15;
  const ride = (from, to) => { const id = `ride ${[from.key, to.key].sort().join(' ')}`; if (!R.has(id)) R.set(id, { id, from, to }); return { id, from, to, d: drive(from, to) || drive(to, from) }; };
  for (const f of F) { const kind = near(f.b) && !near(f.a) ? 'in' : near(f.a) && !near(f.b) ? 'out' : 'fly', ms = kind === 'in' ? f.t1 : f.t0, p = kind === 'in' ? f.b : f.a; rows.push({ kind, f, who: f.who, n: nm(f), ms, p, day: ms && p ? dayAt(ms, p) : f.q.date }); }
  // who lands within three quarters of an hour at the same airport goes in one car
  const cars = (L, step, make) => { L.sort((x, y) => (x.p.code + x.day).localeCompare(y.p.code + y.day) || (x.ms || 0) - (y.ms || 0)); let car = null; for (const r of L) { const l = car && car[car.length - 1]; if (l && l.p.code === r.p.code && l.day === r.day && l.ms && r.ms && r.ms - l.ms <= step) car.push(r); else { if (car) make(car); car = [r]; } } if (car) make(car); };
  if (base) { cars(rows.filter((r) => r.kind === 'in'), 45 * MIN, (L) => { const z = L[L.length - 1]; if (!within(z.p, base)) return; rows.push({ kind: 'ride', way: 'in', by1: z, who: [...new Set(L.flatMap((r) => r.who))], ms: z.ms, day: z.day, after: 1, goal: H ? 'home' : spot.n, ...ride(port(z.p), base) }); });
    cars(rows.filter((r) => r.kind === 'out'), 45 * MIN, (L) => { const a = L[0]; if (!within(a.p, base)) return; const r = ride(base, port(a.p)), abroad = L.some((x) => x.f.b && x.f.b.country !== x.p.country), by = a.ms && r.d ? Math.floor((a.ms - (abroad ? 3 : 2) * HOUR - r.d.s * 1300) / (5 * MIN)) * 5 * MIN : 0; rows.push({ kind: 'ride', way: 'out', by1: a, who: [...new Set(L.flatMap((x) => x.who))], ms: by || (a.ms ? a.ms - 3 * HOUR : 0), by, p: a.p, day: by ? dayAt(by, a.p) : a.day, goal: a.p.code, ...r }); }); }
  if (spot || days) { const there = H && V && within(H, V) ? ride(H, V) : null, back = there && { ...there, from: V, to: H }; const L = []; if (days) for (let d = days.a; d <= days.b && L.length < 14; d = addDays(d, 1)) L.push(d); else L.push(''); for (const day of L) rows.push({ kind: 'day', day, there, back, ms: 0, who: [] }); }
  const rank = { in: 0, fly: 0, day: 1, ride: 2, out: 3 }, order = (r) => (r.kind === 'ride' ? (r.way === 'in' ? 0 : 3) : rank[r.kind]); rows.sort((a, b) => (a.day || '9').localeCompare(b.day || '9') || order(a) - order(b) || (a.ms || 9e15) - (b.ms || 9e15) || (a.after || 0) - (b.after || 0));
  for (const r of rows.filter((x) => x.by1 && x.day === x.by1.day)) { rows.splice(rows.indexOf(r), 1); rows.splice(rows.indexOf(r.by1) + (r.way === 'in' ? 1 : 0), 0, r); } // a ride stands beside its flight, also when nobody knows the time yet
  const D = rows.map((r) => r.day).filter(Boolean); return { hub, F, rows, rides: [...R.values()], first: D[0] || '', last: D[D.length - 1] || '' };
}

// ---- a number typed alone. legs: what it flies, [{ o, d }]; at: the place of the trip. The leg that touches it, and the day when none was said: the first day
// of the event for a flight there, the day after the last for one away -> { o, d, date, guess }
export function settle(q, legs, at, days) {
  const L = (legs || []).filter((l) => l.o && l.d), close = (p) => !!at && kmOf(p, at) < NEAR; let l = q.o && q.d ? { o: q.o, d: q.d } : null; if (!l) { const m = L.find((x) => close(x.o) !== close(x.d)) || (L.length === 1 ? L[0] : null); l = m ? { o: m.o.code, d: m.d.code, away: close(m.o) } : { o: '', d: '' }; }
  const away = l.away ?? L.some((x) => x.o.code === l.o && x.d.code === l.d && close(x.o)); return { code: q.code, o: l.o, d: l.d, date: q.date || (days ? (away ? addDays(days.b, 1) : days.a) : ''), ...(q.date ? {} : { guess: true }) };
}
