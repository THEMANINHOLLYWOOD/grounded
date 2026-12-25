// One flight as the app draws it (index.html): the way it really flew and what is still ahead of it, the aircraft's flight before and the one after, each as
// a path over the map, and all of them as one strip on the card. In goes the answer of /api/info?do=trip (api/_trip.js). The way over the ground is the one
// the receivers heard. Nobody passes the heights along, so a path carries the usual climb, cruise and descent for its distance, and nothing says a height.
import { gcKm, placeLL, unplaceXY, near } from './geo.js';
import { unpackWay, fillWay } from './way.js';
import { MIN, HOUR, DAY, dayAt, minutesOf } from './when.js';
import { chain, nameOf, said, short, clock, long, dayWord } from './tell.js';
export { tell, pace, nameOf } from './tell.js'; export { tripUrl, shortOf, pageOf } from './mine.js';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / ((b - a) || 1e-9)); return t * t * (3 - 2 * t); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), off = (p, q) => gcKm(p[0], p[1], q.lat, q.lon), last = (L) => L[L.length - 1];
export const flying = (T) => !!T && /^(air|quiet|lost)$/.test(T.st), usualOf = (T) => T.usual || (T.about ? { t0: T.about.t0, t1: T.about.t1 || null } : null);

// ---- paths. Places [lat, lon, 1 when nobody heard the plane on the stretch before it] -> { pts, D }: points at even distances, s kilometres from the start,
// with g = 1 where nobody heard it; x runs on where the way crosses the date line
export function pathOf(P, x0 = null) {
  const Q = fillWay(P), S = [0]; let px = x0; const X = Q.map((p, i) => { const [x, y] = placeLL(p[0], p[1]); px = px == null ? x : near(x, px); if (i) S[i] = S[i - 1] + gcKm(Q[i - 1][0], Q[i - 1][1], p[0], p[1]); return [px, -y]; });
  const D = last(S), n = clamp(Math.round(D / 6), 90, 640), pts = []; let j = 0;
  for (let i = 0; i <= n; i++) { const s = D * i / n; while (j < Q.length - 2 && S[j + 1] < s) j++; const k = clamp((s - S[j]) / ((S[j + 1] - S[j]) || 1)), x = mix(X[j][0], X[j + 1][0], k), z = mix(X[j][1], X[j + 1][1], k), [lat, lon] = unplaceXY(x, -z); pts.push({ lat, lon, x, z, y: 0.02, alt: 0, s, g: Q[j + 1][2] ? 1 : 0, t: 0 }); }
  return { pts, D };
}
// the heights; `cut` and `alt`: the plane is there now, this high
function climb(pts, D, cut = null, alt = 0) {
  const top = D < 400 ? 22000 : D < 900 ? 30000 : 36000, up = Math.min(D * 0.4, 210), dn = Math.min(D * 0.45, 230), h = (s) => top * smooth(0, up, s) * smooth(D, D - dn, s), d = cut == null ? 0 : alt - h(cut);
  for (const p of pts) { p.alt = Math.max(0, h(p.s) + (d ? d * (p.s <= cut ? smooth(0, cut, p.s) : smooth(D, cut, p.s)) : 0)); p.y = 0.02 + clamp(p.alt, 0, 45000) / 40000; }
}
// a time for every point, slower where it climbs and descends; with `cut` it is there at tc
function clocks(pts, t0, t1, cut = null, tc = 0) {
  const top = Math.max(1, ...pts.map((p) => p.alt)), w = [0]; for (let i = 1; i < pts.length; i++) w[i] = w[i - 1] + (pts[i].s - pts[i - 1].s) / (0.62 + 0.38 * pts[i].alt / top); const W = last(w) || 1; let c = 0; if (cut != null) { const i = pts.findIndex((p) => p.s >= cut - 1e-6); c = i < 0 ? W : w[i]; }
  pts.forEach((p, i) => { p.t = cut == null ? mix(t0, t1, w[i] / W) : w[i] <= c ? mix(t0, tc, c ? w[i] / c : 1) : mix(tc, t1, (w[i] - c) / ((W - c) || 1)); });
}
// The flight itself. `fix`: the plane as the app hears it at this moment, { lat, lon, alt, t }. cut: how far it has come, in kilometres (null: it is not
// on its way); timed: its times are known; a0 and a1: that end's time is only about right
export function flightOf(T, fix = null, now = Date.now()) {
  if (!T || !T.o) return null; const O = T.o, down = T.st === 'down', W = unpackWay(T.way), f = down ? null : fix || (flying(T) && T.at) || null, U = usualOf(T), E = down && T.to ? T.to : T.d || (f && { code: '', name: '', city: '', country: '', lat: f.lat, lon: f.lon }); if (!E) return null; /* where it is going is not known: as far as it has come */ let P = [[O.lat, O.lon]], cut = null;
  if (down || f) { if (W.length > 1) { P = W; if (off(P[0], O) > 4) { P[0][2] = 1; P.unshift([O.lat, O.lon]); } } if (f && off(last(P), f) > 1) P.push(W.length < 2 || (off(last(P), f) > 60 && (f.t || f.ts || now) - ((T.at && T.at.ts) || T.t || 0) > 22 * MIN) ? [f.lat, f.lon, 1] : [f.lat, f.lon]); /* (as on the server: heard then and heard now) */ }
  if (P.length < 2 || off(last(P), E) > 4) P.push([E.lat, E.lon, 1]); const { pts, D } = pathOf(P), est = minutesOf({ o: O, d: E }) * MIN;
  if (f) { let m = 1e9; for (const p of pts) { const d = gcKm(p.lat, p.lon, f.lat, f.lon); if (d < m - 0.01) { m = d; cut = p.s; } } } climb(pts, D, cut, f ? f.alt || 0 : 0);
  let t0, t1, tc = 0; if (down) { t0 = T.off || (T.on ? T.on - est : U ? U.t0 : now - est); t1 = Math.max(T.on || t0 + est, t0 + MIN); } else if (f) { tc = Math.min(now, f.t || f.ts || now); t0 = Math.min(T.off || tc - est * cut / (D || 1), tc - MIN); const rest = est * (1 - cut / (D || 1)); t1 = Math.max(T.eta || (T.st === 'lost' ? (U && U.t1) || tc + rest : Math.max(now, tc) + rest), tc + MIN); } else { t0 = U ? U.t0 : Date.parse(T.date + 'T12:00:00Z'); t1 = (U && U.t1) || t0 + est; }
  clocks(pts, t0, t1, cut, tc); return { pts, D, t0, t1, cut, timed: !!(down ? T.off || T.on : f || U), a0: down || f ? !T.off || !!T.offAbout : true, a1: down ? !T.on || !!T.onAbout : true, o: O, d: E };
}
// What the aircraft did before and does next, and for a flight without an aircraft yet the way it went the last time. x0, x1: where the flight itself begins
// and ends on the map, so that they meet there. [{ kind: was, next or last, pts, D, far: the other end }]
export function besides(T, x0, x1, now = Date.now()) {
  const out = [], way = (s) => { const W = unpackWay(s); return W.length > 1 ? W : null; }, put = (kind, P, far, x, end) => { const { pts, D } = pathOf(P); climb(pts, D); const q = end ? last(pts) : pts[0], s = near(q.x, x) - q.x; if (s) for (const p of pts) p.x += s; out.push({ kind, pts, D, far }); };
  for (const l of chain(T, now)) { if (l.kind === 'now') continue; const W = way(l.way), A = l.from, B = l.to; if (l.kind === 'was') put('was', W ? (off(last(W), B) > 4 ? [...W, [B.lat, B.lon, 1]] : W) : [[A.lat, A.lon], [B.lat, B.lon, 1]], A, x0, true); else if (W || B) put('next', W ? (l.t1 && B && off(last(W), B) > 4 ? [...W, [B.lat, B.lon, 1]] : W) : [[A.lat, A.lon], [B.lat, B.lon, 1]], B, x1, false); }
  if (T.last && !T.plane) { const W = way(T.last.way); if (W) put('last', W, null, x0, false); } return out;
}

// ---- the strip on the card: where the aircraft came from, this flight, and where it goes next, with the times at each stop
const PLANE = '<svg viewBox="-16 -16 32 32" aria-hidden="true"><path fill="currentColor" stroke="#fff" stroke-width="5" stroke-linejoin="round" paint-order="stroke" d="M14 0C14-1.1 12.5-1.85 10.2-1.85L5-1.85L2.74-4.9L4-4.9C5-4.9 5-6.6 4-6.6L1.47-6.6L-3.2-12.9C-3.5-13.4-4-13.6-4.5-13.6L-5.6-13.6L-1.9-5.4L-1.6-1.85L-8-1.45L-10.9-5.3C-11.1-5.6-11.4-5.7-11.8-5.7L-12.8-5.7L-11.6-.9L-12.6 0L-11.6.9L-12.8 5.7L-11.8 5.7C-11.4 5.7-11.1 5.6-10.9 5.3L-8 1.45L-1.6 1.85L-1.9 5.4L-5.6 13.6L-4.5 13.6C-4 13.6-3.5 13.4-3.2 12.9L1.47 6.6L4 6.6C5 6.6 5 4.9 4 4.9L2.74 4.9L5 1.85L10.2 1.85C12.5 1.85 14 1.1 14 0Z"/></svg>';
export function strip(T, now = Date.now()) {
  if (!T || !T.o || !(T.d || T.plane)) return ''; const U = usualOf(T), b = T.before, a = T.after, day = (ms, p) => dayAt(ms, p), side = (ms, p, about) => (!ms || !p ? '' : day(ms, p) === T.date ? clock(ms, p, about) : short(day(ms, p))), main = (ms, p, about) => { if (!ms) return ''; const n = Math.round((Date.parse(day(ms, p)) - Date.parse(T.date)) / DAY); return clock(ms, p, about) + (n > 0 ? ` +${n}` : ''); };
  const L = chain(T, now), E = T.to || T.d, stop = (p, t, c = '') => `<span class="s${c}" title="${esc(p.name || nameOf(p))}"><b>${esc(p.code)}</b><time>${esc(t)}</time></span>`, out = [];
  L.forEach((l, i) => { const me = l.kind === 'now', first = !i, next = L[i + 1], k = me ? (T.st === 'down' ? 1 : flying(T) ? clamp(l.k, 0.1, 0.9) : 0) : 1, heard = me ? k : l.way ? 1 : 0, live = me && (T.st === 'air' || T.st === 'quiet');
    const t0 = me ? main(T.off || (U && U.t0), T.o, T.off ? T.offAbout : true) : l.kind === 'was' ? side(b.t0, l.from, b.first) : '', t1 = me ? main(T.on || (T.st === 'down' ? 0 : T.eta || (U && U.t1)), E, T.on ? T.onAbout : true) : l.kind === 'next' ? (a && a.t1 ? side(a.t1, l.to) : a && a.t0 && l.to ? 'on its way' : '') : '';
    out.push(`<li class="${l.kind}" style="--k:${heard.toFixed(3)}"><button type="button" data-leg="${l.kind}"><em>${esc(said(l.code))}</em><i></i>${live ? PLANE : ''}</button>${first ? stop(l.from, t0, me ? '' : ' dim') : ''}${l.to ? stop(l.to, me ? t1 : next && next.kind === 'now' ? main(T.off || (U && U.t0), T.o, T.off ? T.offAbout : true) : t1, ' e' + (me || (next && next.kind === 'now') ? '' : ' dim') + (next || (T.plane && l.kind === 'now' && !next && open(T)) ? '' : ' z')) : ''}</li>`); });
  if (open(T) && !(L.length && last(L).kind === 'next')) out.push('<li class="open"><button type="button" disabled><em>not known yet</em><i></i></button></li>');
  const P = T.last && !T.plane ? T.last : null; return `<ol class="strip">${out.join('')}</ol>${P ? `<p>Last time, ${esc(short(P.date))}: ${esc(clock(P.t0, T.o, P.ab & 1))}${P.t1 ? ` to ${esc(clock(P.t1, T.d, P.ab & 2))}` : ''}</p>` : ''}`;
}
const open = (T) => !!T.plane && ['air', 'quiet', 'gate', 'down'].includes(T.st);

// ---- the word over the bar: what the flight is doing at this moment
export function word(T, now = Date.now()) {
  if (T.st !== 'ahead' && T.st !== 'past') return { air: T.eta && T.eta - now > MIN ? `${long(T.eta - now)} to go` : 'now', quiet: 'out of range', lost: 'not heard since', gate: 'at the gate', inbound: 'not here yet', unseen: 'not seen yet', down: 'landed' }[T.st] || '';
  if (T.st === 'past') return dayWord(T.date, dayAt(now, T.o)); const U = usualOf(T); return U && U.t0 > now && U.t0 - now < 20 * HOUR ? `leaves in ${long(U.t0 - now)}` : dayWord(T.date, dayAt(now, T.o));
}
