// What the page behind a link says about one flight (link.js). In goes the answer of /api/info?do=trip (api/_trip.js). Only what was heard from the
// aircraft is said as a fact. A time that is worked out, or the usual one, is said with "about"; what is not known is said to be not known.
import { dayAt, clockAt, kmOf, MIN, HOUR, DAY } from './when.js';
import { town, MONTHS } from './flat.js';
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], cap = (s) => s.slice(0, 1).toUpperCase() + s.slice(1), five = (ms) => Math.round(ms / (5 * MIN)) * 5 * MIN;
export const nameOf = (a) => (a ? town([a.code, a.name, a.city]) : '');
export const said = (code) => String(code || '').replace(/^([A-Z]{3}|[A-Z0-9]{2})(?=\d)/, '$1 '); // "UA 1880"
export const long = (ms) => { const m = Math.max(1, Math.round(ms / MIN)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
export const short = (date) => `${MONTHS[+date.slice(5, 7) - 1].slice(0, 3)}${date.length > 7 ? ' ' + +date.slice(8, 10) : ''}`; // "Dec 25"
export function dayWord(date, today) { // a day as one says it: today, tomorrow, on Sunday, on Jan 14
  const n = Math.round((Date.parse(date) - Date.parse(today)) / DAY); if (n === 0) return 'today'; if (n === 1) return 'tomorrow'; if (n === -1) return 'yesterday'; if (n > 1 && n < 7) return 'on ' + WEEK[new Date(date + 'T12:00:00Z').getUTCDay()]; return `on ${short(date)}${Math.abs(n) > 200 ? ', ' + date.slice(0, 4) : ''}`;
}
export const clock = (ms, a, about) => (about ? 'about ' : '') + clockAt(about ? five(ms) : ms, a); // at that airport
const leaves = (T) => T.usual || (T.about ? { t0: T.about.t0, t1: T.about.t1 || null } : null), spot = (p) => (p && p.near ? ` near ${p.near}` : p && p.sea ? ` over ${p.sea}` : '');

// { h, s }: the large sentence and the one below it
export function tell(T, now = Date.now()) {
  const O = nameOf(T.o), D = nameOf(T.d), c = said(T.code), p = T.at; if (!O || !D) { const from = O && T.off ? `${c} left ${O} at ${clock(T.off, T.o, T.offAbout)}.` : O ? `${c} from ${O}.` : `${c}.`, heard = p && p.ts ? ` Last heard${spot(p)} ${long(now - p.ts)} ago.` : '';
    return T.st === 'air' ? { h: `In the air${spot(p)}`, s: `${from} Where it is going isn\u2019t known.` } : T.st === 'quiet' || T.st === 'lost' ? { h: T.st === 'quiet' ? 'In the air, out of range' : 'Nobody heard it land', s: `${from}${heard}` } : T.st === 'down' ? { h: T.to ? `Landed in ${nameOf(T.to)}` : 'Landed', s: from } : { h: c, s: T.deaf ? 'The live feeds are not answering. Trying again.' : 'No route is known for this number.' }; }
  const today = dayAt(now, T.o), when = dayWord(T.date, today), U = leaves(T), left = T.eta ? T.eta - now : 0, due = U ? ` at ${clock(U.t0, T.o, true)}` : '';
  if (T.st === 'air') return { h: `In the air${spot(p)}`, s: left > 4 * MIN ? `Lands in ${D} at ${clock(T.eta, T.d, true)}, in ${long(left > 40 * MIN ? five(left) : left)}.` : T.eta ? `Landing in ${D} about now.` : `On its way to ${D}.` };
  if (T.st === 'quiet') return { h: 'In the air, out of range', s: `Last heard${spot(p)} ${long(now - p.ts)} ago.${left > 0 ? ` Due in ${D} at ${clock(T.eta, T.d, true)}.` : ''}` };
  if (T.st === 'lost') return { h: 'Nobody heard it land', s: `Last heard${spot(p)} ${dayWord(dayAt(p.ts, T.d), dayAt(now, T.d)) === 'today' ? long(now - p.ts) + ' ago' : dayWord(dayAt(p.ts, T.d), dayAt(now, T.d))}, on the way to ${D}.` };
  if (T.st === 'gate') return { h: `On the ground in ${O}`, s: U ? `Usually leaves for ${D}${due}.${now > U.t0 + 15 * MIN ? ' It is still here.' : ''}` : `It hasn't left for ${D} yet.` };
  if (T.st === 'down') { const L = T.to, on = T.on, day = on && L ? dayWord(dayAt(on, L), dayAt(now, L)) : 'today', air = T.off && on ? on - T.off : 0; return { h: L ? `Landed in ${nameOf(L)}` : 'Landed', s: (T.other ? `It was due in ${D}. ` : '') + (on && L ? `${day === 'today' ? 'At' : cap(day) + ' at'} ${clock(on, L, T.onAbout)}${air > 0 ? `, after ${long(air)} in the air` : ''}.` : `Nobody heard at what time.`) }; }
  if (T.st === 'inbound') { const b = T.before, here = b && b.t1; return { h: here || !b || !b.from ? `On the ground in ${O}` : `On its way in from ${nameOf(b.from)}`, s: `${here ? 'It' : `It lands in ${O} first, and`} usually leaves for ${D}${due || ' after that'}.` }; }
  if (T.st === 'unseen') return { h: 'Not seen in the air yet', s: T.deaf ? 'The live feeds are not answering. Trying again.' : `${U ? `Usually leaves ${when === 'today' ? '' : when}${due}.`.replace('  ', ' ') + ' ' : ''}Nobody has heard it so far.` };
  if (T.st === 'past') return { h: `${O} to ${D}`, s: `${c} ${when}. Nobody recorded the way it flew, so the line is the direct one.` };
  if (U && now > U.t0) return { h: 'Due out about now', s: `Usually leaves${due}. Nobody has heard it yet.` };
  const n = Math.round((Date.parse(T.date) - Date.parse(today)) / DAY); if (!U && dayAt(now - 5 * HOUR, T.o) >= T.date) return { h: `Not seen yet${n ? '' : ' today'}`, s: 'When it leaves isn\u2019t known. The plane shows here once it powers up.' }; // the day has begun there: it may have left already without anybody hearing it
  return { h: `Leaves ${when}${due}`, s: n > 1 ? `In ${n} days. The plane shows here on the day.` : 'The plane shows here once it powers up.' };
}

// how much of the way is flown, 0 to 1
export const share = (T) => { if (T.st === 'down') return 1; const p = T.at; if (p && T.o && !T.d && !p.ground) return 0.5; if (!p || !T.o || !T.d || (T.st !== 'air' && T.st !== 'quiet' && T.st !== 'lost')) return 0; const a = kmOf(T.o, p), b = kmOf(p, T.d); return a / (a + b || 1); };
// the aircraft's flights as one thread, in order: [{ kind: was, now or next, from, to, code, t0, t1 (as they are written at each end), note, plan }]
export function chain(T, now = Date.now()) {
  const out = [], b = T.before, a = T.after, U = leaves(T), at = (ms, p, about) => { if (!ms || !p) return ''; const d = dayAt(ms, p), s = clock(ms, p, about); return d === T.date ? s : `${short(d)}, ${s}`; };
  if (b && b.from && T.o && (!b.to || b.to.code === T.o.code) && b.from.code !== T.o.code) out.push({ kind: 'was', from: b.from, to: T.o, code: b.code || b.cs, t0: at(b.t0, b.from, b.first), t1: at(b.t1, T.o), note: b.t1 ? `landed ${at(b.t1, T.o)}` : T.st === 'inbound' ? 'on its way now' : '', way: b.way });
  if (T.o && T.d) out.push({ kind: 'now', from: T.o, to: T.other && T.to ? T.to : T.d, code: T.code, t0: T.off ? at(T.off, T.o, T.offAbout) : U ? at(U.t0, T.o, true) : '', t1: T.on ? at(T.on, T.to || T.d, T.onAbout) : T.st === 'down' ? '' : T.eta ? at(T.eta, T.d, true) : U && U.t1 ? at(U.t1, T.d, true) : '', note: T.plane ? T.plane.name : '', k: share(T), way: T.way });
  else if (T.o && T.plane) out.push({ kind: 'now', from: T.o, to: T.to || null, code: T.code, t0: at(T.off, T.o, T.offAbout), t1: T.to ? at(T.on, T.to, T.onAbout) : '', note: T.plane.name, k: share(T), way: T.way }); // (where it is going is not known)
  const E = T.to || T.d; if (a && a.from && E && a.from.code === E.code) { if (a.to || a.t0) out.push({ kind: 'next', from: a.from, to: a.to, code: a.code || a.cs, t0: at(a.t0, a.from), t1: a.t1 ? at(a.t1, a.to) : '', note: a.t1 ? `landed ${at(a.t1, a.to)}` : a.t0 ? `left ${at(a.t0, a.from)}` : '', plan: !a.t0, way: a.way, heard: a.heard }); }
  else if (T.next && T.d && T.st !== 'down' && T.next.o.code === T.d.code) out.push({ kind: 'next', from: T.next.o, to: T.next.d, code: T.code, t0: '', t1: '', note: 'same number', plan: true });
  return out;
}
// how long the answer of do=trip stays good, in ms: every twenty seconds while something happens with the flight, seldom when it is days away or long over
export const pace = (T, now = Date.now()) => (T.deaf ? 15000 : ['air', 'inbound', 'gate'].includes(T.st) ? 20000 : T.st === 'past' || (T.st === 'down' && T.on && now - T.on > 6 * HOUR) ? 600000 : T.st === 'ahead' && Math.min(...[T.usual, T.about].filter(Boolean).map((u) => u.t0), Date.parse(T.date) + DAY) - now > 4 * HOUR ? 300000 : 60000);
