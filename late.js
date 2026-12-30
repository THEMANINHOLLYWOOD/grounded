// What a visitor can try on a shared flight without changing it (link.js): how the day looks when it is late, an address of their own with more flights,
// and the flight for their calendar. Pure: asks nobody, keeps nothing, and the flight that was shared stays as it is.
import { nameOf, said, long, clock, dayWord } from './tell.js';
import { dayAt, MIN, HOUR } from './when.js';
const five = (ms) => Math.round(ms / (5 * MIN)) * 5 * MIN;

// the times it is expected to keep, while it has not left yet: only then can one ask what a delay would do
export function plan(T) { const U = T && (T.usual || T.about); return U && U.t0 && U.t1 && T.o && T.d && !T.off && ['ahead', 'inbound', 'gate', 'unseen'].includes(T.st) ? { t0: U.t0, t1: U.t1 } : null; }
// the same flight, this many minutes late
export const shift = (T, min) => { const p = plan(T); return p && min ? { ...T, usual: { ...(T.usual || T.about), t0: p.t0 + min * MIN, t1: p.t1 + min * MIN } } : T; };
// the next flight of the same trip from where this one lands: { q, t0 } within twelve hours
export function onward(T, L, me = '') { const p = plan(T); if (!p) return null; let b = null; for (const q of L || []) { const u = q.u || q.x; if (!u || !u[0] || q.o !== T.d.code || (q.code === T.code && q.date === T.date) || q === me) continue; const t0 = u[0] * 1000; if (t0 > p.t0 && t0 - p.t1 < 12 * HOUR && (!b || t0 < b.t0)) b = { q, t0 }; } return b; }
// what that means, in a sentence
export function saying(T, min, next = null) {
  const p = plan(T); if (!p) return ''; const a = p.t0 + min * MIN, b = p.t1 + min * MIN, d0 = dayAt(p.t1, T.d), d1 = dayAt(b, T.d), S = [`Leaves ${clock(a, T.o, true)}, lands in ${nameOf(T.d)} ${clock(b, T.d, true)}${d1 !== d0 ? ` ${dayWord(d1, d0) === 'tomorrow' ? 'the next day' : dayWord(d1, d0)}` : ''}.`];
  if (next) { const left = next.t0 - b, c = said(next.q.code) || 'the next flight'; S.push(left <= 0 ? `${c} would be gone by then.` : `That leaves ${long(five(left) || left)} to reach ${c}.`); }
  return S.join(' ');
}

// ---- a copy: the flights stand in its address, so nothing is stored and the link it came from is not touched
const one = (q) => q && /^[A-Z0-9]{2,8}$/.test(q.code || '') && /^\d{4}-\d\d-\d\d$/.test(q.date || ''), key = (q) => `${q.code}.${q.date}.${q.o || ''}-${q.d || ''}`, legs = (q) => /^[A-Z]{3}$/.test(q.o || '') && /^[A-Z]{3}$/.test(q.d || '');
export const FULL = 40;
export function copy(L, open = null) {
  const seen = new Set(), F = (L || []).filter((q) => one(q) && !seen.has(key(q)) && seen.add(key(q))).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(0, FULL); if (!F.length) return '';
  const q = (open && F.find((x) => key(x) === key(open))) || F[0]; return `/f/${q.code}/${q.date}${F.length > 1 ? `?trip=${F.map((x) => `${x.code}.${x.date}${legs(x) ? `.${x.o}-${x.d}` : ''}`).join(',')}` : legs(q) ? `?r=${q.o}-${q.d}` : ''}`;
}

// ---- the flight for a calendar, with a word two hours before it leaves
const Z = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, ''), txt = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\s*\n\s*/g, '\\n');
const fold = (l) => { const out = []; let s = '', n = 0; for (const c of l) { const k = new TextEncoder().encode(c).length; if (n + k > 73) { out.push(s); s = ' '; n = 1; } s += c; n += k; } return out.concat(s).join('\r\n'); }; // (a line holds 75 bytes at most)
export function ics(T, url, now = Date.now()) {
  const U = (T && (T.usual || T.about)) || {}, t0 = T && (T.off || U.t0), t1 = T && (T.on || T.eta || (T.off && U.t0 && U.t1 ? T.off + U.t1 - U.t0 : U.t1)); if (!T || !T.o || !T.d || !t0 || !(t1 > t0)) return '';
  const name = `${said(T.code)} ${nameOf(T.o)} to ${nameOf(T.d)}`, note = T.off ? '' : 'The times are the ones it usually keeps. Check them with the airline.\n';
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Grounded//Flight//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${T.code}-${T.date}-${T.o.code}@grounded`, `DTSTAMP:${Z(now)}`, `DTSTART:${Z(t0)}`, `DTEND:${Z(t1)}`, `SUMMARY:${txt(name)}`, `LOCATION:${txt(`${T.o.name || nameOf(T.o)} (${T.o.code})`)}`, `DESCRIPTION:${txt(`${note}Follow it live: ${url}`)}`, `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt(name)}`, 'TRIGGER:-PT2H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
