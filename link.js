// The page behind every shared link (link.html): one flight, the flights of a trip, or a person. It shows one flight at a time, and what really happens with
// it: where the plane is, what that aircraft flew before and where it goes next, as one thread in words and the same thread on the map (chart.js).
// A person's page opens on the flight they are on; without one it shows everything they have flown. The sentences are made in tell.js.
import { chart, track, direct } from './chart.js';
import { tell, chain, pace, share, nameOf, said, long, short, dayWord, clock } from './tell.js';
import { sortMine, pageOf, tripUrl, idOf, goes } from './mine.js';
import { unpackWay } from './way.js';
import { dayAt, kmOf, MIN, HOUR, DAY } from './when.js';
import { num, plural, clamp } from './flat.js';
import { parse as planeOf, load as myPlane, flatSvg } from './paint.js';
import { plan, shift, onward, saying, copy } from './late.js';

const $ = (id) => document.getElementById(id), esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), coarse = matchMedia('(pointer: coarse)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const boot = (() => { try { return JSON.parse($('boot').textContent); } catch { return null; } })(), Q = new URLSearchParams(location.search), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AP = {}, place = (c) => { const a = AP[c]; return a ? { code: a[0], name: a[1], city: a[2], country: a[3], lat: a[4], lon: a[5], region: a[6] } : null; }, city = (c) => nameOf(place(c)) || c || '', route = (q) => { const g = goes(q); return g[0] && g[1] ? g.map(city).join(' to ') : said(q.code); };
const PEN = '<svg viewBox="-16 -16 32 32" aria-hidden="true"><path fill="#ff6b4a" stroke="#fff" stroke-width="5" stroke-linejoin="round" paint-order="stroke" d="M14 0C14-1.1 12.5-1.85 10.2-1.85L5-1.85L2.74-4.9L4-4.9C5-4.9 5-6.6 4-6.6L1.47-6.6L-3.2-12.9C-3.5-13.4-4-13.6-4.5-13.6L-5.6-13.6L-1.9-5.4L-1.6-1.85L-8-1.45L-10.9-5.3C-11.1-5.6-11.4-5.7-11.8-5.7L-12.8-5.7L-11.6-.9L-12.6 0L-11.6.9L-12.8 5.7L-11.8 5.7C-11.4 5.7-11.1 5.6-10.9 5.3L-8 1.45L-1.6 1.85L-1.9 5.4L-5.6 13.6L-4.5 13.6C-4 13.6-3.5 13.4-3.2 12.9L1.47 6.6L4 6.6C5 6.6 5 4.9 4 4.9L2.74 4.9L5 1.85L10.2 1.85C12.5 1.85 14 1.1 14 0Z"/></svg>';

// ---- what the page is about. k: 'f' one flight, 'l' a link somebody named, 't' a trip, 'p' a person, 'me' one's own page before it has a name;
// 'free', 'none', 'private' and 'down' have nothing to show
const pen = () => { const d = planeOf(S.pl) || (S.k === 'me' || S.own ? myPlane() : null); return d ? flatSvg(d) : PEN; }; // the plane as its owner painted it
export const S = { k: 'me', n: '', nm: '', who: [], v: 0, fl: [], wish: [], end: 0, over: false, sel: '', all: false, own: null, grp: false, home: null, spot: null, days: null, crew: null, T: new Map(), ap: AP };
const lists = () => S.k === 'p' || S.k === 'me', ours2 = () => S.k === 'new' || (S.k === 't' && S.grp) /* a group trip: crew.js */, ofTrip = () => (S.k === 't' || S.k === 'l' || S.k === 'f') && S.fl.length > 1;
export function take(b) {
  if (!b) return; if (b.ap) Object.assign(AP, b.ap); if (b.k === 'p' && b.pub === false && !b.fl) { S.k = 'private'; S.n = b.n; return; } S.k = b.k; for (const k of ['n', 'nm', 'who', 'v', 'end', 'over', 'why', 'say', 'key', 'pub', 'grp', 'home', 'spot', 'days', 'pl']) if (b[k] !== undefined) S[k] = b[k];
  if (b.k === 'f') S.fl = [{ code: b.code, date: b.date, o: '', d: '', ...(b.r ? { o: b.r.slice(0, 3), d: b.r.slice(4) } : {}), g: b.o && b.d ? [b.o, b.d] : null }]; else { S.fl = b.fl || []; S.wish = b.wish || []; }
}
take(boot);
// a set of flights carried by the address itself: /f/DL401/2026-12-25?trip=DL401.2026-12-25.DFW-ATL,…
{ const L = (Q.get('trip') || '').split(',').map((x) => /^([A-Z0-9]{2,8})\.(\d{4}-\d\d-\d\d)(?:\.([A-Z]{3})-([A-Z]{3}))?(?:\.(\d))?$/i.exec(x)).filter(Boolean).slice(0, 40).map((m) => ({ code: m[1].toUpperCase(), date: m[2], o: (m[3] || '').toUpperCase(), d: (m[4] || '').toUpperCase(), t: +m[5] || 0 }));
  if (S.k === 'f' && L.length > 1) { const one = S.fl[0]; S.fl = L; const me = L.find((q) => q.code === one.code && q.date === one.date); if (me) S.sel = idOf(me); } }

// the flight the page shows now; null: everything at once, on a person's page
const every = () => S.fl.concat(S.wish), main = () => { if (ours2()) return null; if (S.k === 'f' && S.fl.length < 2) return S.fl[0] || null; const { cur, next, flown } = sortMine(S.fl); return cur || (lists() ? null : next[0] || flown[0] || null); };
export const shown = () => (S.sel && every().find((q) => idOf(q) === S.sel)) || main();
const answer = (q) => { const T = q ? S.T.get(idOf(q)) : null; return T && S.over ? { ...T, before: null, after: null, next: null } : T; }; // a link whose flight is over tells of that flight only, no longer of the plane

// how late a visitor makes it, in minutes: only on this screen, and back to nothing with the next flight
let LATE = 0, sliding = false;
// ---- words
const put = (el, text, soft = true) => { if (el.dataset.t === text) return; const was = el.textContent.trim(), plain = (s) => s.replace(/\d+/g, '0'); el.dataset.t = text; if (!was || calm || !soft || !el.animate || plain(was) === plain(text)) { el.textContent = text; if (!was && !calm && el.animate) el.animate([{ opacity: 0 }, { opacity: 1 }], 320); return; } el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, fill: 'forwards' }).finished.then((a) => { el.textContent = el.dataset.t; a.cancel(); el.animate([{ opacity: 0 }, { opacity: 1 }], 280); layout(); }).catch(() => { el.textContent = el.dataset.t; }); };
const many = (n, w) => `${num(n)} ${plural(n, w)}`, totals = () => { const { flown } = sortMine(S.fl), C = new Set(); let km = 0; for (const q of flown) { const [a, b] = goes(q).map(place); if (a) C.add(nameOf(a)); if (b) C.add(nameOf(b)); km += (q.x && q.x[5]) || (a && b ? kmOf(a, b) : 0); } return { n: flown.length, cities: C.size, km }; };
function words(now) {
  const q = shown(), T = answer(q); if (q && S.over) { const n = S.fl.length, L = n < 2 && T && T.st === 'down' && T.on && T.to; return [n > 1 ? 'These flights are over' : 'This flight is over', L ? `${said(q.code)} landed in ${nameOf(L)} ${dayWord(dayAt(T.on, L), dayAt(now, L))} at ${clock(T.on, L, T.onAbout)}.${T.other ? ` It was due in ${nameOf(T.d)}.` : ''}` : [said(q.code), q.o && q.d ? route(q) : '', short(q.date)].filter(Boolean).join(', ') + '.']; }
  if (q && T && LATE && plan(T)) return [`If it is ${long(LATE * MIN)} late`, saying(T, LATE, onward(T, S.fl, q))]; if (q && T) { const w = tell(T, now); return [w.h, S.crew ? `${S.crew.on(q)}${w.s}` : w.s]; }
  if (q) { const o = q.o || (q.g && q.g[0]), d = q.d || (q.g && q.g[1]), wish = S.wish.includes(q), h = o && d ? `${city(o)} to ${city(d)}` : said(q.code); return [h, !q.code || !q.date ? (wish ? 'On the wishlist.' : q.date ? `Flown in ${short(q.date)} ${q.date.slice(0, 4)}. Only the route is known.` : '') : o && d ? `${said(q.code)}, ${short(q.date)}` : '']; }
  if (ours2()) return S.crew ? S.crew.words(now) : [S.nm || (S.k === 'new' ? 'Where are you all going?' : 'Group trip'), ''];
  if (lists()) { const t = totals(), { next } = sortMine(S.fl), n = next[0]; return [S.nm || S.n || 'Your flights', n ? `Next, ${route(n)} ${dayWord(n.date, dayAt(now, place(n.o) || { country: '', lat: 0, lon: 0 }))}.` : t.n ? `${many(t.n, 'flight')}, ${many(t.cities, 'place')}. Nothing coming up.` : S.wish.length ? 'Nothing flown yet.' : S.k === 'me' ? 'The ones you look up on the map are kept here.' : 'No flights yet.']; }
  return { private: ['This page is private', 'Whoever it belongs to keeps it to themself.'], none: ['Not a flight number', 'Look it up on the live map instead.'], down: ['This page can\u2019t be opened right now', 'Trying again.'], free: S.why ? ['Nothing here', S.say || ''] : ['Nobody has this address', `${location.host}/${S.n}`] }[S.k] || ['No flights here', ''];
}

// ---- the thread: what this aircraft flew before, this flight, and what comes next
const CH = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M7.8 2 3.8 6l4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PLAY = new Set();
function thread(q, T, now) {
  if (!T || !T.o || !(T.d || T.plane)) return ''; const C = chain(T, now), F = C.findIndex((l) => l.kind === 'now'), out = [], play = !PLAY.has(idOf(q)), at = (k, d) => (play ? ` style="--wait:${k}s${d ? `;--for:${d}s` : ''}"` : ''), when = { was: [0.1, 0.8], now: [0.8, 1.1], next: [2.2, 0.8] }; if (F !== 0) when.now = [0.8, 1.1]; else Object.assign(when, { now: [0.1, 1.1], next: [1.5, 0.8] });
  C.forEach((l, i) => { const [w, d] = when[l.kind], me = l.kind === 'now', whole = me && T.st === 'down', dots = me ? !whole : l.plan || !l.way, id = l.kind;
    if (!i) out.push(`<li class="stop${me ? '' : ' dim'}"${at(w)}><b>${esc(nameOf(l.from))}</b><time>${esc(me || l.t0 ? l.t0 : '')}</time></li>`);
    out.push(`<li class="leg${me ? ' now' : ''}" data-leg="${id}" style="--k:${me ? (whole ? 1 : l.k > 0 ? clamp(l.k, 0.13, 0.87) : 0).toFixed(3) : 1}${play ? `;--wait:${w}s;--for:${d}s` : ''}">${me ? `${whole ? '' : '<i class="dots"></i>'}<i class="solid"></i>${(T.st === 'air' || T.st === 'quiet') && l.k > 0 ? pen() : ''}` : `<i class="${dots ? 'dots' : 'solid'}"></i>`}<button type="button"><b>${esc(said(l.code))}</b><span>${esc(l.note)}</span></button></li>`);
    const n = C[i + 1], big = me || (n && n.kind === 'now'), t = me ? l.t1 : n && n.kind === 'now' ? n.t0 : l.t1 && !l.note ? l.t1 : ''; if (l.to) out.push(`<li class="stop${big ? '' : ' dim'}"${at(w + d * 0.9)}><b>${esc(nameOf(l.to))}</b><time>${esc(t)}</time></li>`); else if (me) out.push(`<li class="stop dim"${at(w + d * 0.9)}><b>Not known yet</b><time></time></li>`); });
  const end = C[C.length - 1]; if (T.plane && (T.d || T.to) && !S.over && ['air', 'quiet', 'gate', 'down'].includes(T.st) && (!end || end.kind !== 'next')) out.push(`<li class="leg open" style="--k:1${play ? ';--wait:2s;--for:.6s' : ''}"><i class="dots"></i><p>Its next flight isn\u2019t known yet</p></li>`);
  if (T.last && !T.plane) { const L = T.last, o = T.o, d = T.d; out.push(`<li class="leg last" data-leg="last" style="--k:1${play ? ';--wait:1.4s' : ''}"><button type="button"><b>Last time</b><span>${esc(`${short(L.date)}, ${clock(L.t0, o, L.ab & 1)}${L.t1 ? ` to ${clock(L.t1, d, L.ab & 2)}` : ''}`)}</span></button></li>`); }
  return out.join('');
}

// ---- the lists below: the flights of a trip, or a person's next ones, all they have flown, and their wishes
const status = (q) => { const T = answer(q); return !T ? '' : { air: 'in the air', quiet: 'in the air', gate: 'at the gate', down: 'landed', inbound: 'coming in', unseen: 'not seen yet', lost: 'out of range' }[T.st] || ''; };
const NO = '<svg width="11" height="11" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
const row = (q, right) => `<li data-id="${esc(idOf(q))}"${S.sel === idOf(q) ? ' class="open"' : ''}><button type="button" class="row"><time>${esc(q.date ? (q.date.slice(0, 4) === String(new Date().getFullYear()) || Math.abs(Date.parse(q.date) - Date.now()) < 200 * DAY ? short(q.date) : q.date.slice(0, 4)) : '')}</time><span><b>${esc((q.w ? q.w + ', ' : '') + route(q))}</b><em>${esc(right)}</em></span></button>${mix() ? `<button type="button" class="cut" aria-label="Take ${esc(said(q.code))} out">${NO}</button>` : ''}</li>`;
function sections() { // (in two halves: between them there is room for the owner's "Add a flight")
  if (ours2()) return [!S.sel && S.crew ? S.crew.lists(Date.now()) : '', ''];
  if (ofTrip()) return [`<section><h2>${S.k === 't' && S.nm ? esc(S.nm) : `${S.fl.length} flights`}</h2><ul class="rows">${S.fl.slice().sort((a, b) => a.date.localeCompare(b.date) || ((a.u || a.x || [0])[0] - (b.u || b.x || [0])[0])).map((q) => row({ ...q, w: S.who && S.who.length > 1 ? S.who[q.t | 0] || '' : '' }, status(q) || said(q.code))).join('')}</ul></section>`, ''];
  if (!lists()) return ['', '']; const { cur, next, flown } = sortMine(S.fl), t = totals(), first = S.all ? flown : flown.slice(0, 8), tm = (q) => { const o = place(q.o); return q.u && o ? clock(q.u[0] * 1000, o, true) : said(q.code); /* (the time it usually keeps, or kept the last time) */ }, part = (name, note, body, must) => (body || must ? `<section><h2>${name}${note ? `<span>${esc(note)}</span>` : ''}</h2><ul class="rows">${body}</ul></section>` : '');
  return [part('Now', '', cur && S.sel && S.sel !== idOf(cur) ? row(cur, status(cur) || said(cur.code)) : '') + part('Next', '', next.map((q) => row(q, tm(q))).join(''), !!(S.own && S.own.theirs())), part('Flown', t.n > 1 ? `${many(t.n, 'flight')}, ${num(Math.round(t.km * 0.621371 / 10) * 10)} miles` : '', first.map((q) => row(q, said(q.code))).join('') + (first.length < flown.length ? `<li><button type="button" class="row" id="all"><time></time><span><b>Show all ${flown.length}</b></span></button></li>` : '')) + part('Wishlist', '', S.wish.map((q) => row(q, said(q.code))).join(''))];
}

// ---- the same on the map. Everything has a name of its own, so that what stays on the page is not drawn anew
const DOT = (p, wait, x = {}) => ({ code: p.code, name: nameOf(p), lat: p.lat, lon: p.lon, wait, ...x });
function legsOf(q, T) {
  const id = idOf(q), L = [], st = new Map(), dot = (p, w, of, x) => { if (!p) return; const o = st.get(p.code); if (o) { o.of.push(...of); o.wait = Math.min(o.wait, w); if (x) Object.assign(o, x); } else st.set(p.code, DOT(p, w, { of: of.slice(), ...x })); }, n = (k) => `${id} ${k}`;
  if (!T || !T.o || !(T.d || T.plane)) { const a = place(q.o || (q.g && q.g[0])), b = place(q.d || (q.g && q.g[1])); if (a && b) { L.push({ id: n('ahead'), kind: S.wish.includes(q) ? 'wish' : 'ahead', t: direct(b, a), wait: 0, time: 0.8 }); dot(a, 0, [n('ahead')], { hot: 1 }); dot(b, 0.3, [n('ahead')], { hot: 1 }); } return { L, st: [...st.values()], jet: null, frame: null }; }
  const C = chain(T), first = C[0] && C[0].kind === 'was' ? 0.7 : 0, p = T.at, way = (s) => { const P = unpackWay(s); return P.length > 1 ? P : null; }, near = (a, b) => kmOf(a, b) < 12; let jet = null;
  for (const l of C) {
    const W = way(l.way), flying = T.st === 'air' || T.st === 'quiet' || T.st === 'lost';
    if (l.kind === 'was') { L.push({ id: n('was'), kind: W ? 'was' : 'plan', t: W ? track(W) : direct(l.from, l.to), wait: 0, time: 0.8 }); if (W && T.st === 'inbound' && p && !(T.before && T.before.t1)) L.push({ id: n('in'), kind: 'plan', t: direct(l.to, p), wait: 0.6, time: 0.5, back: true }); dot(l.from, 0, [n('was')]); dot(l.to, 0.6, [n('was')]); }
    if (l.kind === 'now') { const E = l.to, end = W ? { lat: W[W.length - 1][0], lon: W[W.length - 1][1] } : null; dot(l.from, first, [n('now'), n('ahead')], { hot: 1 }); dot(E, first + 0.9, [n('now'), n('ahead')], { hot: 1 });
      if (W && !flying && T.st === 'down' && !near(end, E)) W.push([E.lat, E.lon, 1]); if (W && (flying || T.st === 'down')) L.push({ id: n('now'), kind: 'now', t: track(W), wait: first, time: 1.1 }); else if (flying && p) L.push({ id: n('now'), kind: 'now', t: direct(l.from, p), wait: first, time: 1.1 }); else if (T.st === 'down') L.push({ id: n('now'), kind: 'now', t: direct(l.from, E), wait: first, time: 1.1 });
      if (T.st !== 'down' && T.d) L.push({ id: n('ahead'), kind: 'ahead', t: direct(T.d, flying && p ? p : l.from), wait: flying ? first + 0.9 : first, time: 0.7, back: flying }); }
    if (l.kind === 'next') { if (l.to) L.push({ id: n('next'), kind: W ? 'next' : 'plan', t: W ? track(l.t1 && !near({ lat: W[W.length - 1][0], lon: W[W.length - 1][1] }, l.to) ? [...W, [l.to.lat, l.to.lon, 1]] : W) : direct(l.from, l.to), wait: first + 1.4, time: 0.8 }); dot(l.to, first + 2, [n('next')]); }
  }
  if (T.last && !T.plane) { const W = way(T.last.way); if (W) L.push({ id: n('last'), kind: 'last', t: track(W), wait: 0.5, time: 1 }); }
  if (p && p.lat != null) { const on = T.st === 'inbound' ? n('was') : T.st === 'air' || T.st === 'quiet' || T.st === 'lost' || T.st === 'down' ? n('now') : null; jet = { lat: p.lat, lon: p.lon, trk: p.trk, gs: T.st === 'air' ? p.gs || 0 : 0, ts: p.ts, ground: !!p.ground, live: T.st === 'air', dim: T.st === 'quiet' || T.st === 'lost', on }; }
  else if (T.st === 'down' && T.plane && T.to && !(T.after && T.after.t0)) jet = { lat: T.to.lat, lon: T.to.lon, trk: null, gs: 0, ts: T.on || 0, ground: true, live: false, dim: false, on: n('now') }; // it has not been heard leaving since
  if (jet && T.st === 'down' && (S.over || (T.after && T.after.t0))) jet = null; return { L, st: [...st.values()], jet, frame: T.st === 'air' || T.st === 'quiet' || T.st === 'lost' ? [n('now'), n('ahead')] : null };
}
function everything() {
  const { cur, next, flown } = sortMine(S.fl), L = [], st = new Map(), seen = new Set(), visit = (p, w) => { const o = st.get(p.code); if (o) o.n++; else st.set(p.code, DOT(p, w, { n: 1 })); }, F = flown.slice().reverse();
  F.forEach((q, i) => { const [a, b] = goes(q).map(place); if (!a || !b || a.code === b.code) return; const W = q.x && q.x[6] ? unpackWay(q.x[6]) : [], w = i / F.length * 1.3, same = `${a.code}-${b.code}`; visit(a, w); visit(b, w + 0.5); if (W.length < 2) { if (seen.has(same)) return; seen.add(same); } L.push({ id: idOf(q), kind: 'flown', t: W.length > 1 ? track(W) : direct(a, b), wait: w, time: 0.9 }); });
  const from = F.length ? 1.6 : 0; [...(cur ? [cur] : []), ...next].forEach((q, i) => { const a = place(q.o), b = place(q.d); if (!a || !b) return; visit(a, from); visit(b, from + 0.4); L.push({ id: idOf(q), kind: 'ahead', t: direct(a, b), wait: from + i * 0.1, time: 0.7 }); });
  S.wish.forEach((q, i) => { const a = place(q.o), b = place(q.d); if (!a || !b) return; visit(a, from + 0.3); visit(b, from + 0.5); L.push({ id: idOf(q), kind: 'wish', t: direct(a, b), wait: from + 0.3 + i * 0.05, time: 0.7 }); });
  return { L, st: [...st.values()].map((s) => ({ ...s, of: null })), jet: null, frame: null };
}

// ---- the room for the map: on a phone the words take what they need, between two fifths and two thirds of the screen
// (words that are being exchanged count with the new ones at once: how much higher these are)
const grows = (el) => { const t = el.dataset.t; if (!t || t === el.textContent) return 0; const c = el.cloneNode(false); c.textContent = t; c.style.cssText = `position:absolute;visibility:hidden;width:${el.offsetWidth}px`; el.after(c); const d = c.offsetHeight - el.offsetHeight; c.remove(); return d; };
let split = 0, box = null, seated = false, PEEK = false; const wide = () => innerWidth >= 820, L0 = () => $('own').childElementCount > 0, dock = () => ($('acts').childElementCount ? $('acts').offsetHeight + 16 : 0);
// on a phone the words make room while the map is in somebody's hands, and come back with a tap, a pull upwards or the button
function peek(on) { on = !!on && !wide() && !L0() && !!shown(); if (on === PEEK) return; PEEK = on; document.documentElement.classList.toggle('peek', on); if (on) $('panel').scrollTo({ top: 0 }); layout(); }
{ let y0 = 0, x0 = 0, top = 0; const m = $('panel'); m.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; top = m.scrollTop; }, { passive: true }); m.addEventListener('touchend', (e) => { const dy = e.changedTouches[0].clientY - y0, dx = Math.abs(e.changedTouches[0].clientX - x0); if (sliding || dx > Math.abs(dy)) return; if (!PEEK && dy > 56 && top <= 0) peek(true); else if (PEEK && dy < -20) peek(false); }, { passive: true }); m.addEventListener('click', (e) => { if (PEEK && !e.target.closest('button,a,input')) peek(false); }); $('grip').addEventListener('click', () => peek(!PEEK)); }
function layout() {
  const W = innerWidth, H = innerHeight, R = document.documentElement, st = parseFloat(getComputedStyle($('live')).height) || 44;
  if (wide()) box = { x0: Math.min(660, W * 0.56), x1: W - 90, y0: 96, y1: H - 90 }; else { const L = ['lists', 'add', 'more'].map($).find((x) => x.childElementCount), q = shown(), need = (L ? L.offsetTop + 46 : $('foot').offsetTop + $('foot').offsetHeight + 6) + (q && !answer(q) && canAsk(q) && !misses ? 250 : 0) /* room for the stops, which are on their way */ + grows($('say')) + grows($('sub')) + dock(), low = PEEK && !L0() ? H - dock() - $('sub').offsetTop - $('sub').offsetHeight - 30 : 0, y = low || Math.round(clamp(Math.min(H - need + 14, st + 96 + (C ? C.room(W - 68) : 1e9)), H * 0.36, H * 0.62)); if (Math.abs(y - split) > (seated ? 6 : 0)) { split = y; R.style.setProperty('--split', y + 'px'); } box = { x0: 34, x1: W - 34, y0: st + 26, y1: Math.max(st + 90, split - 82) }; if (!seated) { seated = true; requestAnimationFrame(() => requestAnimationFrame(() => R.classList.add('ready'))); } }
  Object.assign(box, { w: box.x1 - box.x0, h: box.y1 - box.y0, x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 }); const k = JSON.stringify(box); if (k !== layout.k) { layout.k = k; if (C) C.aim(); }
}
let C = null; const pick = (id) => { const q = shown(); if (!q) { if (S.crew) S.crew.tap(id); else if (id) choose(id); return; } if (!id) { C.focus(null); mark(); return; } const k = id.slice(idOf(q).length + 1), G = { was: ['was', 'in'], in: ['was', 'in'], now: ['now', 'ahead'], ahead: ['now', 'ahead'], next: ['next'], last: ['last'] }[k]; if (!G) { choose(id); return; } const ids = G.map((x) => `${idOf(q)} ${x}`); C.focus(String(C.focused()) === String(ids) ? null : ids); mark(); };
const mark = () => { const f = C && C.focused(); for (const li of $('thread').querySelectorAll('[data-leg]')) li.setAttribute('aria-current', !!f && f[0].endsWith(' ' + li.dataset.leg)); };

// ---- drawing the page
let drawn = {}; const html = (id, h) => { if (drawn[id] === h) return false; drawn[id] = h; $(id).innerHTML = h; return true; };
let lateOf = ''; function lateFor(q, T) { const id = q ? idOf(q) : '', on = !!(q && T && !S.over && plan(T)); if (id !== lateOf || !on) { lateOf = id; if (LATE) { LATE = 0; $('late-in').value = 0; } } $('late').hidden = !on; $('late').classList.toggle('on', !!LATE); document.body.classList.toggle('iffy', !!LATE); $('late-out').textContent = LATE ? `${long(LATE * MIN)} late` : 'On time'; $('late-in').style.setProperty('--at', LATE / 240); }
{ const i = $('late-in'); let told = false; i.addEventListener('input', () => { LATE = +i.value; sliding = true; if (!told) { told = true; globalThis.tally?.('delay tried'); } draw(); }); for (const n of ['change', 'pointerup', 'pointercancel', 'blur']) i.addEventListener(n, () => { if (sliding) { sliding = false; draw(); } }); }
let whole = 0; export function draw() {
  const now = Date.now(), q = shown(), T = answer(q); lateFor(q, T); const [h, s] = words(now), up = S.sel && (lists() || S.sel !== (main() ? idOf(main()) : '')), who = up ? (lists() ? S.nm || S.n || 'All flights' : (ours2() && S.nm) || 'Back') : lists() && q ? S.nm || S.n || 'Your flights' : S.k === 't' && !ofTrip() && !ours2() ? S.nm : '';
  html('who', (up ? `<button type="button" id="up">${CH}${esc(who)}</button>` : who ? `<span>${esc(who)}</span>` : '') + (who && !up && S.own ? S.own.side() : '')); put($('say'), h); put($('sub'), s.replace(/(\d) (?=(?:h|min|AM|PM)\b)|(\bh) (?=\d)/g, '$1$2\u00a0')); // (a time is not torn apart at the end of a line)
  const id = q ? idOf(q) : '*', t = q ? thread(q, shift(T, LATE), now) : ''; if (html('thread', t) && t) { if (!PLAY.has(id)) { PLAY.add(id); $('thread').classList.add('play'); setTimeout(() => $('thread').classList.remove('play'), 4200); } mark(); }
  const [l1, l2] = sections(); html('lists', l1); html('more', l2); html('foot', !q && S.crew ? S.crew.foot() : q && T && T.st !== 'past' || !q && lists() && S.fl.some((x) => x.x && x.x[6]) ? 'Heard by the volunteers of <a href="https://adsb.fi" rel="noopener">adsb.fi</a> and <a href="https://adsb.lol" rel="noopener">adsb.lol</a>.' : ''); acts(q, T); if (S.own) S.own.draw(q, T); if (S.crew) S.crew.draw(q, T);
  if (C) { const M = q ? legsOf(q, T) : S.crew ? S.crew.map() : lists() ? everything() : { L: [], st: [], jet: null, frame: null }, key = JSON.stringify([id, M.L.map((l) => [l.id, l.kind, l.c, l.t.n, l.t.pts[0], l.t.pts[l.t.n * 2]]), M.st.map((x) => [x.code, x.n, x.name, x.min]), M.jet]); if (key !== draw.key) { const first = draw.id !== id; draw.key = key; draw.id = id; if (first) { C.focus(null); clearTimeout(whole); whole = 0; if (M.frame && !calm && T) whole = setTimeout(() => { whole = 0; draw.key = ''; draw(); }, 3400); } // the whole thread first, then the flight itself
    C.set(M.L, M.st, M.jet, whole ? null : M.frame); } }
  if (!sliding) layout(); $('live').href = q && q.code && T && T.st !== 'past' ? `/?f=${q.code}/${T.date || q.date}${q.o && T.o && T.o.code === q.o ? `&r=${q.o}-${q.d}` : ''}` : '/'; $('back').textContent = q ? 'Back to the flight' : 'Show everything';
}
export function choose(id) { peek(false); if (S.sel === id) id = ''; const was = S.sel; S.sel = id; if (id) globalThis.tally?.('flight opened', { how: 'list' }); if (!was && id) history.pushState({ sel: id }, ''); $('panel').scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); msg(''); const q = shown(); if (q && q.code && q.date.length === 10) ask(q); draw(); }
const back = () => { if (history.state && history.state.sel) history.back(); else choose(''); };
addEventListener('popstate', () => { if (S.sel) { S.sel = ''; msg(''); draw(); } });

// ---- share, and hear about it
export const msg = (t) => { $('msg').textContent = t || ''; };
export async function hand(url, title) { // the phone's own sheet, or the clipboard
  if (coarse && navigator.share) { try { await navigator.share({ title, url }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return ''; } }
  try { await navigator.clipboard.writeText(url); return 'copied'; } catch { const t = document.createElement('textarea'); t.value = url; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); const ok = document.execCommand && document.execCommand('copy'); t.remove(); return ok ? 'copied' : 'no'; }
}
const mix = () => S.k === 'f' && S.fl.length > 1; // several flights in the address itself: a copy somebody made
const address = (q, T, its) => { if (!its && mix()) return location.origin + copy(S.fl, q); if (!its && !S.sel && S.k !== 'f') return location.origin + location.pathname; /* its: the flight's own, whatever page this is */ const d = { ...q, date: (T && T.date) || q.date, o: q.o || (T && T.o && T.o.code) || '', d: q.d || (T && T.d && T.d.code) || '' }, p = pageOf(d, q.o || !T || T.legs > 1 ? 2 : 1); return d.code ? location.origin + p : location.href; };
const PUSH = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; let bell = null;
let ours = null; const canEdit = () => !S.grp && (ours ?? (ours = (() => { try { return S.k === 't' && !!S.key && Object.values(JSON.parse(localStorage.getItem('grounded.plans') || '{}')).some((r) => r && r.view === S.key && /^[oe]$/.test(r.role)); } catch { return false; } })())); // a shared plan this browser may change: that is done in the app
// the window seat (seat.js): from its real times, or the usual ones; while it flies, the window is where the plane is
const view = (T) => { if (!T || !T.o || !T.d) return null; const U = T.usual || T.about || {}, t0 = T.off || U.t0 || null, t1 = T.on || T.eta || (T.off && U.t0 && U.t1 ? T.off + U.t1 - U.t0 : U.t1) || null; return t0 && t1 > t0 ? { t0, t1 } : null; };
async function sit(q, T) { const [m, air] = await Promise.all([import('./seat.js'), fetch('/d/04e4d0457a/airports.json?region').then((r) => r.json()).catch(() => [])]), big = air.filter((a) => /international/i.test(a[1])).map((a) => ({ code: a[0], name: a[1], city: a[2], country: a[3], lat: a[4], lon: a[5], region: a[6] })), end = T.other && T.to ? T.to : T.d, flies = () => { const x = answer(q); return !!x && ['air', 'quiet', 'lost'].includes(x.st); }; globalThis.tally?.('window seat opened'); const H = { title: `${nameOf(T.o)} to ${nameOf(end)}`, sub: said(T.code), o: T.o, d: end, ...view(T), calm, at: flies() ? () => share(answer(q) || T) : null, names: [nameOf(T.o), nameOf(end)], near: (lat, lon) => { let b = null, k = 320; for (const a of big) { if (Math.abs(a.lat - lat) > 3) continue; const d = kmOf(a, { lat, lon }); if (d < k) { k = d; b = a; } } return b && { ...b, name: nameOf(b) }; } }, flat = () => m.open(H); try { const w = await import('./window.js'); if (!w.able()) { flat(); return; } await w.open({ ...H, airports: big, count: globalThis.tally, kind: w.kindOf(T.plane && T.plane.t), colour: m.tint((/^([A-Z0-9]{2})\d/.exec(T.code || '') || [])[1]), paint: planeOf(S.pl) || (S.k === 'me' || S.own ? myPlane() : null), via: T.way ? unpackWay(T.way).map((p) => [p[0], p[1]]) : null, flat }); } catch { flat(); } }
const line = (d, x = '') => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/>${x}</svg>`, PENCIL = line('M5 19l1-4L16.2 4.8a2 2 0 0 1 3 3L9 18l-4 1Z'), SEND = line('M12 15V4M8 7.5 12 3.6l4 3.9M6 11.5v7A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5v-7'), MORE = line('M12 5.5v13M5.5 12h13');
const ICON = { share: SEND, send: SEND, bell: line('M6.5 16.5h11c-1-1.2-1.4-2.5-1.4-5.2a4.1 4.1 0 0 0-8.2 0c0 2.700-.4 4-1.4 5.2ZM10.4 19.3a1.8 1.8 0 0 0 3.2 0'), slip: line('M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 15.5ZM4 11h16M7.5 14.6h3'), seat: line('M12 3.8c3.3 0 5.2 2.1 5.2 5.4v5.6c0 3.3-1.900 5.4-5.2 5.4s-5.2-2.1-5.2-5.4V9.2c0-3.3 1.900-5.4 5.2-5.4ZM7 12.6c2.2-1.3 3.700-1.3 5-.3s3 1 5-.2'), plus: MORE, more: MORE, open: PENCIL, edit: PENCIL, link: PENCIL, fix: PENCIL, rm: line('M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7'), day: line('M6 6.5h12A1.5 1.5 0 0 1 19.5 8v9.5A1.5 1.5 0 0 1 18 19H6a1.5 1.5 0 0 1-1.5-1.5V8A1.5 1.5 0 0 1 6 6.5ZM4.5 10.5h15M8.5 4.5v3M15.5 4.5v3'), home: line('M4.5 11.5 12 5l7.5 6.5M6.5 10v8.5h11V10') };
const dress = (h) => h.replace(/(<(?:button|a)\b[^>]*data-a="(\w+)"[^>]*>)([^<]+)(<\/(?:button|a)>)/g, (m, o, a, w, c) => (ICON[a] ? `${o}${ICON[a]}<span>${w}</span>${c}` : m)), name = (b, w) => { (b.querySelector('span') || b).textContent = w; };
// an iPhone lets a page send alerts only once it stands on the Home Screen: there the bell leads to that
const PHONE = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), HOME = !!navigator.standalone || matchMedia('(display-mode: standalone)').matches; let install = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install = e; });
function acts(q, T) {
  if (S.crew && !q) { html('acts', dress(S.crew.acts())); return; }
  const L = [], b = (a, w, c = '') => `<button type="button" class="pill ${c}" data-a="${a}">${w}</button>`, open = T && T.o && T.d && ['ahead', 'inbound', 'gate', 'air', 'quiet', 'unseen'].includes(T.st) && !S.over, on = bell && bell.on(T); if (S.k === 'none') L.push('<a class="pill dark" href="/">Open the live map</a>'); else if ((q || lists()) && S.k !== 'me' && !S.over) L.push(b('share', 'Share', 'dark'));
  if (open && (PUSH || (PHONE && !HOME))) L.push(b('bell', on ? 'Alerts on' : 'Alerts', on ? 'on' : '')); if (T && T.o) L.push(b('slip', 'Pass')); if (view(T) && !S.over) L.push(b('seat', 'Window')); if (mayCopy(q)) L.push(b('plus', 'Add')); if (canEdit()) L.push(`<a class="pill" data-a="open" href="/?plan=${esc(S.key)}">Edit</a>`); html('acts', dress(L.join('') + (S.own ? S.own.acts(q, T) : '') + (S.crew ? S.crew.acts(q, T) : '')));
}
// one more flight beside what is shown here: on a copy with an address of its own. Whatever was shared stays as it is
const mayCopy = (q) => !(S.own && S.own.theirs()) && !S.crew && !['none', 'free', 'private', 'down', 'new', 'me'].includes(S.k) && !S.over && !!(q ? q.code : S.fl.length);
async function plus(q, T) {
  const f = await import('./finder.js'), real = q && { ...q, date: (T && T.date) || q.date, o: q.o || (T && T.o && T.o.code) || '', d: q.d || (T && T.d && T.d.code) || '' }, base = lists() ? (real ? [real] : sortMine(S.fl).next) : S.fl.length > 1 ? S.fl : real ? [real] : S.fl;
  globalThis.tally?.('flight finder opened'); f.default({ fl: S.fl, count: (n, p) => globalThis.tally?.(n, p), done: (L) => { const more = L.filter((x) => x.code && x.date && x.date.length === 10); if (!more.length) { msg('Pick the day it flies, then it can stand here.'); return; } globalThis.tally?.('flight added to a copy', { flights: base.length + more.length }); location.href = copy([...base, ...more], real || more[0]); } });
}
// the pass: the flight as a card, its stamp, and the ways to keep it
async function pass(q, T, start = '') {
  const [m, me] = await Promise.all([import('./slip.js'), import('./me.js')]), real = { code: q.code, date: T.date || q.date, o: T.o.code, d: T.d ? T.d.code : '' }, same = (x) => x.code === real.code && x.date === real.date, tell = (n, p) => globalThis.tally?.(n, p);
  m.open({ get: () => m.facts(answer(q)), at: () => answer(q), id: `${real.code} ${real.date}`, start, tally: tell, keep: { cal: plan(T) || view(T) ? `/api/info?do=trip&ics=1&code=${real.code}&date=${real.date}${q.o && q.d ? `&r=${q.o}-${q.d}` : ''}` : '', home: HOME ? null : async () => { tell('home screen asked'); if (install) { const e = install; install = null; await e.prompt(); return ''; } return PHONE ? `Tap Share in your browser, then Add to Home Screen.${PUSH ? '' : ' Open it there to switch alerts on.'}` : 'In your browser\u2019s menu, choose Install or Add to Home Screen.'; }, has: () => me.read().fl.some(same), mine: () => { const L = me.read(), had = L.fl.find(same); if (had) me.remove(had); else me.add(real); tell(had ? 'flight removed' : 'flight added', had ? undefined : { how: 'pass', added: 1 }); return !had; } },
    share: async () => { const how = await hand(address(q, T, true), document.title.replace(/ \| Grounded$/, '')); if (how) tell('shared', { what: 'flight', how: { shared: 'sent', copied: 'copied' }[how] || 'shown' }); return how; } });
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a, li = b.closest('[data-id]'), leg = b.closest('[data-leg]'), q = shown(), T = answer(q);
  if (b.id === 'up') return back(); if (b.id === 'back') { peek(false); C.home(); return; } if (b.id === 'all') { S.all = true; draw(); return; } if (leg) { pick(`${idOf(q)} ${leg.dataset.leg}`); return; } if (li && b.classList.contains('cut')) { const u = copy(S.fl.filter((x) => idOf(x) !== li.dataset.id), q); if (u) location.href = u; return; } if (li && b.classList.contains('row')) { choose(li.dataset.id); return; }
  if (S.crew && a && (await S.crew.click(a, b, q, T))) return;
  if (a === 'share') { const how = await hand(address(q, T), T || q ? document.title.replace(/ \| Grounded$/, '') : S.nm || S.n); if (how) globalThis.tally?.('shared', { what: S.sel || S.k === 'f' || S.k === 'l' ? 'flight' : S.k === 't' ? 'trip' : 'page', how: { shared: 'sent', copied: 'copied' }[how] || 'shown' }); if (how === 'copied') { name(b, 'Copied'); clearTimeout(hand.t); hand.t = setTimeout(() => { drawn.acts = ''; draw(); }, 1800); } else if (how === 'no') msg(address(q, T)); return; }
  if (a === 'slip' || a === 'plus' || (a === 'bell' && !PUSH)) { b.disabled = true; try { await (a === 'plus' ? plus(q, T) : pass(q, T, a === 'bell' ? 'home' : '')); } catch (e) { console.warn(a, e); msg('That did not load. Try again.'); } b.disabled = false; return; }
  if (a === 'seat') { b.disabled = true; try { await sit(q, T); } catch { msg('That did not load. Try again.'); } b.disabled = false; return; }
  if (a === 'bell') { b.disabled = true; try { bell = bell || await import('./bell.js'); msg(await bell.turn(T)); } catch { globalThis.tally?.('alerts refused', { why: 'failed' }); msg('Alerts could not be switched on. Try again in a moment.'); } drawn.acts = ''; draw(); return; }
  if (S.own && a) S.own.click(a, b, q, T);
});

// ---- asking. The flight on the page: every twenty seconds while something happens with it, seldom when it is days away. The list behind the page
// every two minutes; of a trip, every flight of the day. All of it at once when the page is looked at again
const asked = new Map(), busy = new Set(); let misses = 0, listAt = Date.now();
const wait = (T) => (T ? pace(T) : 4000 * 2 ** Math.min(misses, 4));
const canAsk = (q) => q && q.code && (q.date.length === 10 || (!q.date && S.k === 'f'));
export async function ask(q) {
  const id = idOf(q); if (!canAsk(q) || busy.has(id)) return; busy.add(id); asked.set(id, Date.now());
  try { const r = await fetch(tripUrl(q)); if (!r.ok) throw new Error(r.status); const T = await r.json(); if (!T || !T.code) throw new Error('empty'); for (const x of [T.o, T.d, T.to]) if (x && !AP[x.code]) AP[x.code] = [x.code, x.name, x.city, x.country, x.lat, x.lon, x.region || '']; S.T.set(id, T); if (misses) msg(''); misses = 0; }
  catch { misses++; if (misses > 1) msg(navigator.onLine === false ? 'No connection. It goes on when you are back.' : 'No answer yet. Trying again.'); }
  busy.delete(id); draw();
}
const facts = async (list) => { const all = list.filter((q) => q.code || (q.o && q.d)); for (let i = 0; i < all.length; i += 80) { const F = all.slice(i, i + 80), r = await fetch('/api/info?do=facts&q=' + F.map((q) => [q.code, q.date, ...(q.o && q.d ? [`${q.o}-${q.d}`] : [])].join('.')).join(',')); if (!r.ok) return; const j = await r.json(); Object.assign(AP, j.ap || {}); F.forEach((q, k) => Object.assign(q, (j.kn || [])[k] || {})); if (i + 80 < all.length) draw(); } };
async function again() {
  listAt = Date.now(); try {
    if (ours2()) { if (S.crew) await S.crew.again(); } else if (S.own && S.own.again) await S.own.again(); else if (S.k === 'p' || S.k === 'l' || S.k === 'private') { const r = await fetch('/api/name?n=' + S.n); if (r.ok) take(await r.json()); }
    else if (S.k === 't' && S.key) { const r = await fetch('/api/plan?k=' + S.key), j = r.ok ? await r.json() : null; if (j && j.plan && j.plan.v !== S.v) { S.v = j.plan.v; S.nm = j.plan.title; S.who = j.plan.names; S.fl = j.plan.fl; await facts(S.fl); } }
    else if (S.k === 'down') location.reload(); draw(); } catch { /* the next time */ }
}
function beat(force) {
  if (document.hidden) return; const now = Date.now(), q = shown(), due = (x) => canAsk(x) && (force || now - (asked.get(idOf(x)) || 0) > wait(answer(x))); if (q && due(q)) ask(q);
  if (ofTrip() || S.grp) S.fl.filter((x) => x !== q && canAsk(x) && Math.abs(Date.parse(x.date + 'T12:00:00Z') - now) < 36 * HOUR).slice(0, 8).forEach((x) => { if (force || now - (asked.get(idOf(x)) || 0) > Math.max(60000, wait(answer(x)))) ask(x); }); if (now - listAt > (force ? 5000 : S.k === 'down' ? 8000 : 120000)) again();
}
setInterval(() => { if (document.hidden) return; beat(false); if (!busy.size) draw(); }, 5000); document.addEventListener('visibilitychange', () => { if (!document.hidden) beat(true); }); addEventListener('online', () => beat(true));

// ---- the start
async function start() {
  const l = document.querySelector('link[rel="manifest"]'), p = location.pathname; if (l && S.k !== 'none' && S.k !== 'free') l.href = '/manifest.webmanifest?s=' + encodeURIComponent(p); // added to the Home Screen it opens here
  $('back').onclick = null; C = chart({ land: $('land'), cv: $('cv'), jet: $('jet'), calm, coarse, box: () => box, names: () => (wide() ? [500, 60, innerWidth - 12, innerHeight - 20] : [8, 52, innerWidth - 8, split - 26]), moved: (m) => { $('back').classList.toggle('off', !m); if (m) peek(true); }, tap: pick });
  draw(); if (ours2()) import('./crew.js').then((m) => m.default({ S, $, esc, take, draw, choose, msg, facts, hand, place, answer, beat, focus: (ids) => C.focus(ids), focused: () => C.focused(), calm })).then((c) => { S.crew = c; draw(); beat(true); }).catch((e) => { console.error(e); if (window.again) window.again(); });
  const w = fetch('/world.json').then((r) => r.json()).then((w) => C.begin(w)).catch((e) => console.warn('world', e.message)); addEventListener('resize', () => { layout(); C.size(); }); if (window.visualViewport) visualViewport.addEventListener('resize', () => document.documentElement.style.setProperty('--kb', Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px'));
  beat(true); if (S.k === 't' && !S.key && !S.grp) facts(S.fl).then(draw).catch(() => 0); await w; try { sessionStorage.removeItem('grounded.again'); } catch { /* no storage */ } await sleep(0); await mine(); if (PUSH) { bell = await import('./bell.js').catch(() => null); drawn.acts = ''; draw(); }
}
// what belongs to whoever looks: their own page or link can be changed here, and an address nobody has can be taken
async function mine() {
  const key = /^#k=([A-Za-z0-9_-]{22,64})$/.exec(location.hash); let has = S.k === 'me' || (S.k === 'free' && !S.why); if (!has && !key) { try { const get = (k) => JSON.parse(localStorage.getItem(k) || 'null'), m = get('grounded.me') || {}, k = get('grounded.links') || {}, q = S.k === 'f' && S.fl[0]; has = !!(S.n && ((m.k && m.n === S.n) || k[S.n])) || !!(q && [...(m.fl || []), ...(get('grounded.flights') || [])].some((x) => x && x.code === q.code && (!q.date || x.date === q.date))); } catch { has = false; } }
  if (!has && !key) return; try { const o = await import('./own.js'); S.own = await o.default({ S, $, esc, take, draw, choose, msg, facts, shown, answer, address, route, key: key && key[1] }); drawn.acts = ''; draw(); } catch (e) { console.warn('own', e.message); }
}
window.__link = { S, state: () => ({ k: S.k, sel: S.sel, st: (answer(shown()) || {}).st, split, box, focus: C && C.focused(), chart: C && C.state(), say: $('say').textContent, sub: $('sub').textContent }), draw, beat };
start().catch((e) => { console.error(e); if (window.again) window.again(); });
