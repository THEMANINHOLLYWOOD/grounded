// Grounded: from "flying home to San Diego on Friday" to the exact flight, one question at a time. Pure: finder.js draws it, own.js gives it a place.
// What is known (`K`): { o: [codes], d: [codes], date: 'YYYY-MM-DD' | 'YYYY-MM' | '', days: [the days "the weekend" may mean], al: [], part, min, end,
// no: { al, ap } (what it is not), skip: [questions they had no answer to] }. hear() adds what was said, next() picks the question that leaves the
// fewest flights whatever the answer, out of the flights that really are flown between the two places (/api/route).
import { tags, parseAsk } from './ask.js';
import { addDays } from './when.js';
export const fresh = () => ({ o: [], d: [], date: '', days: [], al: [], part: '', min: null, end: '', no: { al: [], ap: [] }, skip: [] });
export const PARTS = { early: ['Early morning', 0, 480], morning: ['Morning', 480, 720], afternoon: ['Afternoon', 720, 1020], evening: ['Evening', 1020, 1440] };
export const partOf = (m) => (m == null ? '' : Object.keys(PARTS).find((k) => m >= PARTS[k][1] && m < PARTS[k][2]) || '');
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], pad = (n) => String(n).padStart(2, '0'), ms = (d) => Date.parse((d.length === 7 ? d + '-15' : d) + 'T12:00:00Z'), uniq = (a) => [...new Set(a)];
// a date said without its year is the nearest one; "I flew" makes it the one before
function nearest(date, day, past) { const L = [-1, 0, 1].map((n) => `${+day.slice(0, 4) + n}${date.slice(4)}`).filter((d) => !Number.isNaN(ms(d)) && (!past || ms(d) <= ms(day) + 864e5 * 16 * (d.length === 7))); return L.sort((a, b) => Math.abs(ms(a) - ms(day)) - Math.abs(ms(b) - ms(day)))[0] || date; }
export function hear(K, text, ctx, { asked = '', day, home = '' } = {}) {
  const s = structuredClone(K), t = String(text), low = t.toLowerCase(), was = JSON.stringify(s), before = (a) => low.slice(0, a.a), past = /\b(flew|took|was on|landed|came back|went)\b/.test(low), T = tags(t, ctx), P = parseAsk(t, ctx).intents[0] || {}, not = (a) => /\b(not|no|except|but not|isn't|wasn't)\s+(?:on\s+|from\s+|with\s+)?$/.test(before(a));
  if (P.kind === 'flight' && P.code) return { K: s, code: P.code, date: P.date && T.some((x) => x.type === 'date') ? P.date : s.date, new: true };
  for (const p of T.filter((x) => x.type === 'place' && x.codes && x.codes.length)) {
    if (not(p)) { s.no.ap = uniq(s.no.ap.concat(p.codes)); for (const k of ['o', 'd']) { const L = s[k].filter((c) => !p.codes.includes(c)); if (L.length) s[k] = L; } continue; }
    const b = before(p), inside = (k) => s[k].length > 1 && p.codes.every((c) => s[k].includes(c)); let k = /\b(from|leaving|departing|leave|left|out of|start(?:ing)? (?:in|at))\s+(?:the\s+)?$/.test(b) ? 'o' : /\b(to|for|into|going|toward|towards|visit(?:ing)?|landing (?:in|at)|arriv(?:ing|e) (?:in|at))\s+(?:the\s+)?$/.test(b) ? 'd' : '';
    if (!k && /^\s*(to|-|–|->|→)\s/.test(low.slice(p.b)) && T.some((x) => x.type === 'place' && x.a > p.b)) k = 'o'; if (!k) k = inside('o') ? 'o' : inside('d') ? 'd' : asked === 'o' || asked === 'd' ? asked : !s.d.length ? 'd' : !s.o.length ? 'o' : 'd'; s[k] = p.codes.slice();
  }
  if (home && /\b(home|back home)\b/.test(low)) { if (/\bfrom (?:my )?home\b/.test(low)) { if (!s.o.length) s.o = [home]; } else if (!s.d.length) s.d = [home]; else if (!s.o.length && !s.d.includes(home)) s.o = [home]; }
  for (const a of T.filter((x) => x.type === 'al')) { if (not(a)) s.no.al = uniq(s.no.al.concat(a.al)); else { s.al = [a.al]; s.no.al = s.no.al.filter((x) => x !== a.al); } }
  const dt = T.find((x) => x.type === 'date' && x.ymd); if (dt) { const said = low.slice(dt.a, dt.b); s.days = []; s.date = /\b(19|20)\d\d\b/.test(said) || !/\d/.test(said) ? dt.ymd : nearest(dt.ymd, day, past); if (past && !/\d/.test(said) && s.date > day) s.date = addDays(s.date, -7); }
  else { const m = /\b(?:in|early|mid|late|during|this|next|last)\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+((?:19|20)\d\d))?/.exec(low); if (m) { const mm = pad(MON.indexOf(m[1]) + 1); s.days = []; s.date = m[2] ? `${m[2]}-${mm}` : nearest(`${day.slice(0, 4)}-${mm}`, day, past); } }
  if (!dt && /\bweekend\b/.test(low)) { const wd = new Date(day + 'T12:00:00Z').getUTCDay(), sat = addDays(day, ((6 - wd + 7) % 7) + (/\bnext\b/.test(low) ? 7 : /\blast\b/.test(low) || past ? -7 : 0)); s.days = [-1, 0, 1].map((n) => addDays(sat, n)); s.date = ''; }
  const clock = /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])\.?m\b/.exec(low), noon = /\b(noon|midday)\b/.test(low); if (clock) { s.min = (+clock[1] % 12) * 60 + +(clock[2] || 0) + (clock[3] === 'p' ? 720 : 0); s.part = ''; s.end = ''; } else if (noon) { s.min = 720; s.part = ''; s.end = ''; }
  else { const p = /\b(red.?eye|night|evening|tonight|late flight)\b/.test(low) ? 'evening' : /\bafternoon\b/.test(low) ? 'afternoon' : /\b(early morning|dawn|crack of dawn)\b/.test(low) ? 'early' : /\bmorning\b/.test(low) ? 'morning' : ''; if (p) { s.part = p; s.min = null; s.end = ''; } if (/\b(earliest|first|early one|earlier)\b/.test(low)) { s.end = 'first'; s.min = null; } else if (/\b(latest|last (?:one|flight)|later one)\b/.test(low)) { s.end = 'last'; s.min = null; } }
  return { K: s, new: JSON.stringify(s) !== was };
}
// a flight as /api/route gives it -> { code, al, name, o, d, min: local minutes it usually leaves, or null, sure: seen flying, not only on the list }
// `local(tod, airport)` turns the recorded time of day into the clock there
export function rows(list, local) { const at = new Map(); for (const f of list || []) { const L = f.tods && f.tods.length ? f.tods : [null]; for (const x of L.slice(0, 1)) { const r = { code: f.code, al: f.airline, name: f.name || f.airline, o: f.o, d: f.d, min: x == null ? null : local(x, f.o), dur: f.dur || 0, sure: f.src !== 'vrs' }, k = `${r.code} ${r.o} ${r.d} ${r.min}`; if (!at.has(k)) at.set(k, r); } } return [...at.values()]; }
// those that fit what is known. A flight whose time nobody recorded is only left out while others are known to fit
export function fits(K, L) {
  let M = L.filter((f) => (!K.al.length || K.al.includes(f.al)) && !K.no.al.includes(f.al) && (!K.o.length || K.o.includes(f.o)) && (!K.d.length || K.d.includes(f.d)) && !K.no.ap.includes(f.o) && !K.no.ap.includes(f.d)); const only = (t) => { const y = M.filter((f) => f.min != null && t(f)); if (y.length) M = y; else M = M.filter((f) => f.min == null); };
  if (K.part && M.length) { const [, a, b] = PARTS[K.part]; only((f) => (K.part === 'morning' ? f.min < b : f.min >= a && f.min < b)); }
  if (K.min != null && M.length) { const gap = (f) => { const g = Math.abs(f.min - K.min); return Math.min(g, 1440 - g); }; only((f) => gap(f) <= 100); M.sort((a, b) => (a.min == null ? 0 : gap(a) - gap(b))); }
  if (K.end) { const T = M.filter((f) => f.min != null).sort((a, b) => a.min - b.min); if (T.length) M = [K.end === 'first' ? T[0] : T[T.length - 1]]; }
  return M;
}
// habit: { al: { DL: 3 }, ap: { SAN: 9 } }, counted from the flights they already have: what they usually fly stands first
export const habitOf = (fl) => { const h = { al: {}, ap: {} }, up = (o, k) => { if (k) o[k] = (o[k] || 0) + 1; }; for (const q of fl) { up(h.al, q.al || (/^([A-Z0-9]{2})\d/.exec(q.code || '') || [])[1]); up(h.ap, q.o); up(h.ap, q.d); } return h; };
// what to ask now: { ask: 'd' | 'o' | 'day' | 'list' (the flights are needed first) | 'al' | 'part' | 'oa' | 'da' | 'flight' | 'done' | 'none', groups?, left? }
export function next(K, L, habit = { al: {}, ap: {} }) {
  if (!K.d.length) return { ask: 'd' }; if (!K.o.length) return { ask: 'o' }; if (K.date.length !== 10 && !K.skip.includes('day')) return { ask: 'day' }; if (!L) return { ask: 'list' };
  const M = fits(K, L); if (!M.length) return { ask: 'none', left: [] }; if (new Set(M.map((f) => f.code)).size === 1) return { ask: 'done', left: M.slice(0, 1) };
  const by = (id, f, order) => { const g = new Map(); for (const x of M) { const k = f(x); if (k) g.set(k, (g.get(k) || 0) + 1); } const none = M.length - [...g.values()].reduce((a, b) => a + b, 0), E = [...g].sort(order || ((a, b) => b[1] - a[1])); return { id, groups: E, cost: (E.reduce((a, [, n]) => a + n * n, 0) + none * M.length) / M.length, ok: E.length > 1 && !K.skip.includes(id) && none < M.length * 0.4 }; };
  const Q = [by('al', (f) => f.al, (a, b) => (habit.al[b[0]] || 0) - (habit.al[a[0]] || 0) || b[1] - a[1]), by('part', (f) => partOf(f.min), (a, b) => Object.keys(PARTS).indexOf(a[0]) - Object.keys(PARTS).indexOf(b[0])), by('oa', (f) => f.o, (a, b) => (habit.ap[b[0]] || 0) - (habit.ap[a[0]] || 0) || b[1] - a[1]), by('da', (f) => f.d)].filter((q) => q.ok && !(q.id === 'part' && (K.part || K.min != null || K.end))).sort((a, b) => a.cost - b.cost);
  if (M.length > 4 && Q.length && Q[0].cost < M.length * 0.9) return { ask: Q[0].id, groups: Q[0].groups, left: M };
  return { ask: 'flight', left: M.slice().sort((a, b) => (K.min != null ? 0 : (habit.al[b.al] || 0) - (habit.al[a.al] || 0) || (b.sure - a.sure) || (a.min == null) - (b.min == null) || a.min - b.min)) };
}
