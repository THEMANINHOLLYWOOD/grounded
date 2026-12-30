// Grounded: one flight as a small card, to look at and to send. Where it leaves and lands and when, an arc with the plane at the place it has really
// reached, and below it what is known. One drawing (SVG) for the page and for the picture that is sent; api/og.js draws the same arc for messages.
//   facts(T, L, now)   T: the answer of /api/info?do=trip; L: the airline's own times and gates (do=status), when the site has that feed
//   svg(F), png(F), open({ get, url, title, share })
// Nothing is made up: a time that is worked out or only usual carries a ~, and gate, terminal and belt are there only when the airline sent them.
import { nameOf, said, long, short, share, dayWord } from './tell.js';
import { dayAt, clockAt, kmOf, MIN, DAY } from './when.js';
import { WINGS } from './flat.js';
export const INK = '#33281e', SOFT = 'rgba(52,40,28,.58)', HOT = '#f0633f', GO = '#2f8f62', LINE = 'rgba(52,40,28,.2)', PAPER = '#fbf6ea';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), five = (t) => Math.round(t / (5 * MIN)) * 5 * MIN, cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s), cap = (s) => s.slice(0, 1).toUpperCase() + s.slice(1);

export function facts(T, L = null, now = Date.now()) {
  if (!T || !T.o) return null; const O = T.o, D = T.st === 'down' && T.to ? T.to : T.d || null, U = T.usual || T.about || {}, up = T.st === 'air' || T.st === 'quiet' || T.st === 'lost', dn = T.st === 'down';
  const pick = (real, about, line, guess) => (real ? { t: real, sure: !about } : line ? { t: line, sure: true } : guess ? { t: guess, sure: false } : null), ld = L && L.dep, la = L && L.arr;
  const a = pick(T.off, T.offAbout, ld && (ld.a ?? ld.e ?? ld.s), U.t0), b = D && pick(T.on, T.onAbout, la && !dn && (la.a ?? la.e ?? la.s), dn ? 0 : T.eta || (up && T.off && U.t0 && U.t1 ? T.off + U.t1 - U.t0 : U.t1));
  const say = (x, p) => { if (!x) return ''; const n = Math.round((Date.parse(dayAt(x.t, p)) - Date.parse(T.date)) / DAY); return `${x.sure ? '' : '~'}${clockAt(x.sure ? x.t : five(x.t), p)}${n > 0 ? ` +${n}` : ''}`; };
  const left = up && b ? b.t - now : 0, when = cap(dayWord(T.date, dayAt(now, O)).replace(/^on /, '')), off = L && L.cancelled;
  const st = off ? ['Cancelled', HOT] : { air: ['In the air', GO], quiet: ['Out of range', SOFT], lost: ['Out of range', SOFT], down: ['Landed', GO], gate: ['At the gate', INK] }[T.st] || [when, SOFT];
  const mid = off ? '' : up && left > MIN ? `${long(left > 40 * MIN ? five(left) : left)} left` : up ? '' : a && b && b.t > a.t ? long(a.sure && b.sure ? b.t - a.t : five(b.t - a.t)) : '';
  const cells = []; if (L) { const e = up || dn ? la : ld, w = up || dn ? 'Arrives' : 'Leaves'; cells.push([`${w}, terminal`, (e && e.term) || '–'], ['Gate', (e && e.gate) || '–'], up || dn ? ['Bags', (la && la.belt) || '–'] : ['Aircraft', (T.plane && T.plane.name) || '–']); }
  else { if (T.plane && T.plane.name) cells.push(['Aircraft', T.plane.name.replace(/^Boeing |^Airbus /, '')]); if (up && T.at && T.at.alt > 500) cells.push(['Height', `${(Math.round(T.at.alt / 100) * 100).toLocaleString('en-US')} ft`]); if (up && T.at && (T.at.near || T.at.sea)) cells.push([T.at.near ? 'Near' : 'Over', cut(T.at.near || cap(T.at.sea), 16)]);
    if (!up && D) cells.push(['Distance', `${Math.round(dn && T.km > 0 ? T.km : kmOf(O, D)).toLocaleString('en-US')} km`]); if (!up) cells.push(['Date', short(T.date)]); }
  return { code: said(T.code), st: st[0], tone: st[1], o: O.code, d: D ? D.code : '', from: nameOf(O), to: D ? nameOf(D) : 'Not known yet', t0: say(a, O), t1: D ? say(b, D) : '', mid, k: off ? 0 : dn ? 1 : up ? Math.min(0.95, Math.max(0.05, share(T))) : 0, cells: cells.slice(0, 3), live: up };
}
export const sayIt = (F) => [`${F.code}, ${F.from} to ${F.to}`, F.st, F.t0 && `leaves ${F.t0}`, F.t1 && `lands ${F.t1}`, F.mid, ...F.cells.map((c) => c.join(' '))].filter(Boolean).join('. ').replace(/~/g, 'about ');

// the arc from (x0, y) to (x1, y), h high; the plane at k of the way
export function arc(x0, x1, y, h, k, { w = 2, s = 0.8 } = {}) {
  const X = (t) => x0 + (x1 - x0) * t, Y = (t) => y - 4 * h * t * (1 - t), path = (a, b) => { const c = [X((a + b) / 2), Y(a) + (b - a) / 2 * -4 * h * (1 - 2 * a)]; return `M${X(a).toFixed(1)} ${Y(a).toFixed(1)}Q${c[0].toFixed(1)} ${c[1].toFixed(1)} ${X(b).toFixed(1)} ${Y(b).toFixed(1)}`; };
  const turn = Math.atan2(-4 * h * (1 - 2 * k), x1 - x0) * 180 / Math.PI, dot = (x, on) => `<circle cx="${x}" cy="${y}" r="${w * 1.6}" fill="${on ? HOT : PAPER}" stroke="${on ? HOT : 'rgb(178,168,154)'}" stroke-width="${w * 0.9}"/>`;
  return `<path d="${path(k, 1)}" fill="none" stroke="rgb(178,168,154)" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="0.1 ${w * 3}"/>${k > 0 ? `<path d="${path(0, k)}" fill="none" stroke="${HOT}" stroke-width="${w * 1.25}" stroke-linecap="round"/>` : ''}${dot(x0, k > 0)}${dot(x1, k >= 1)}${k < 1 ? `<path d="${WINGS}" transform="translate(${X(k).toFixed(1)} ${Y(k).toFixed(1)}) rotate(${turn.toFixed(1)}) scale(${s})" fill="${INK}" stroke="${PAPER}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"/>` : ''}`;
}
export const W = 360, heightOf = (F) => (F.cells.length ? 206 : 158);
const FONT = '-apple-system,BlinkMacSystemFont,system-ui,Helvetica,Arial,sans-serif', word = (s, x, y, px, { w = 400, c = INK, a = 'start' } = {}) => (s ? `<text x="${x}" y="${y}" font-size="${px}" font-weight="${w}" fill="${c}" text-anchor="${a}">${esc(s)}</text>` : '');
function inside(F) {
  const n = F.cells.length, spot = (i) => (i === 0 ? [24, 'start'] : i === n - 1 ? [W - 24, 'end'] : [W / 2, 'middle']);
  return `${word(F.code, 24, 37, 15, { w: 600 })}${word(F.st, W - 24, 37, 13.5, { w: 500, c: F.tone, a: 'end' })}${word(F.o, 24, 97, 36, { w: 600 })}${word(F.d || '···', W - 24, 97, 36, { w: 600, a: 'end' })}${arc(130, W - 130, 90, 30, F.k)}
${word(F.t0, 24, 121, 14.5, { w: 600 })}${word(F.mid, W / 2, 121, 13, { c: SOFT, a: 'middle' })}${word(F.t1, W - 24, 121, 14.5, { w: 600, a: 'end' })}${word(cut(F.from, 20), 24, 139, 12.5, { c: SOFT })}${word(cut(F.to, 20), W - 24, 139, 12.5, { c: SOFT, a: 'end' })}
${F.cells.map(([l, v], i) => { const [x, a] = spot(i); return word(l, x, 168, 11.5, { c: SOFT, a }) + word(cut(v, 18), x, 185, 13.5, { w: 600, a }); }).join('')}`;
}
export const svg = (F) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${heightOf(F)}" font-family="${FONT}" role="img" aria-label="${esc(sayIt(F))}">${inside(F)}</svg>`;
// the picture: the card on cream paper, 1260 across
export function sheet(F) {
  const h = heightOf(F), w = 420, H = h + 96; return `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 3}" height="${H * 3}" viewBox="0 0 ${w} ${H}" font-family="${FONT}"><defs><linearGradient id="p" x2="0" y2="1"><stop stop-color="#fffdf7"/><stop offset="1" stop-color="#faf1de"/></linearGradient><filter id="s" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="11"/></filter></defs>
<rect width="${w}" height="${H}" fill="#f6eedc"/><rect x="36" y="42" width="${W - 12}" height="${h - 6}" rx="28" fill="#a87f45" fill-opacity=".2" filter="url(#s)"/><rect x="30" y="30" width="${W}" height="${h}" rx="30" fill="url(#p)" stroke="#fff" stroke-opacity=".9"/><g transform="translate(30 30)">${inside(F)}</g>${word('grounded.inchipala.com', w / 2, H - 25, 12, { c: SOFT, a: 'middle' })}</svg>`;
}
export function png(F) {
  return new Promise((ok, no) => { const i = new Image(); i.onerror = () => no(new Error('picture')); i.onload = () => { const c = document.createElement('canvas'); c.width = 1260; c.height = (heightOf(F) + 96) * 3; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); c.toBlob((b) => (b ? ok(new File([b], `${F.code.replace(/\W+/g, '')}.png`, { type: 'image/png' })) : no(new Error('picture'))), 'image/png'); }; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sheet(F)); });
}
// the picture is made ahead: a phone only opens its share sheet in the moment of the tap
export function maker() { let key = '', file = null, due = null; return { make(F) { const k = JSON.stringify(F); if (k === key) return due; key = k; due = png(F).then((f) => { if (k === key) file = f; return f; }).catch(() => { if (k === key) key = ''; return null; }); return due; }, get file() { return file; } }; }
export async function send(M, F) {
  const f = M.file || await M.make(F); if (!f) return ''; let can = false; try { can = matchMedia('(pointer: coarse)').matches && navigator.canShare({ files: [f] }); } catch { /* it cannot */ }
  if (can) { try { await navigator.share({ files: [f] }); return 'sent'; } catch (e) { if (e && e.name === 'AbortError') return ''; } }
  const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 9000); return 'saved';
}

const CSS = `.slip { display: block; border-radius: 8.4%/14.6%; background: linear-gradient(180deg, #fffdf7, #faf1de); box-shadow: inset 0 0 0 1px rgba(255,255,255,.9), 0 1px 2px rgba(122,92,52,.07), 0 14px 38px rgba(122,92,52,.15); } .slip svg { display: block; width: 100%; height: auto; }
#slip { position: fixed; inset: 0; z-index: 40; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 26px; padding: 24px; background: #f6eedc; opacity: 0; transition: opacity .28s; } #slip.on { opacity: 1; } #slip .slip { width: min(100%, 420px); transform: translateY(26px) scale(.96); transition: transform .6s cubic-bezier(.2,.9,.25,1.08); } #slip.on .slip { transform: none; }
#slip nav { display: flex; gap: 10px; } #slip button { all: unset; box-sizing: border-box; cursor: pointer; display: grid; place-items: center; min-height: 48px; padding: 0 26px; border-radius: 24px; background: #fffaf0; color: ${INK}; font: 600 15px/1 ui-sans-serif, system-ui, sans-serif; box-shadow: 0 1px 2px rgba(122,92,52,.07), 0 8px 22px rgba(122,92,52,.1); transition: transform .2s; -webkit-tap-highlight-color: transparent; } #slip button:active { transform: scale(.96); } #slip button.hot { background: ${HOT}; color: #fff; } #slip button:focus-visible { outline: 2px solid ${INK}; outline-offset: 2px; }
#slip .dots { width: 48px; padding: 0; } #slip .x { position: absolute; right: max(14px, env(safe-area-inset-right, 0px)); top: max(14px, env(safe-area-inset-top, 0px)); width: 44px; min-height: 44px; padding: 0; border-radius: 22px; } @media (max-height: 420px) { #slip { flex-direction: row; } #slip .slip { width: min(62vw, 420px); } #slip nav { flex-direction: column; } } @media (prefers-reduced-motion: reduce) { #slip, #slip .slip { transition: none; } }`;
export const style = () => { if (!document.getElementById('slipCss')) document.head.append(Object.assign(document.createElement('style'), { id: 'slipCss', textContent: CSS })); };
// get: the facts as they are now; share: sends the link and says what came of it
export function open({ get, share: link, more = null, tally = () => {} }) {
  let F = get(); if (!F || document.getElementById('slip')) return null; style(); const M = maker(), was = document.activeElement, el = document.createElement('div'); el.id = 'slip'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Flight card');
  el.innerHTML = '<button type="button" class="x" aria-label="Close"><svg width="13" height="13" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg></button><div class="slip"></div><nav><button type="button" class="hot" data-s>Share</button><button type="button" data-p>Picture</button>' + (more ? '<button type="button" class="dots" data-m aria-label="More ways to share"><svg width="18" height="4" viewBox="0 0 18 4" aria-hidden="true"><g fill="currentColor"><circle cx="2" cy="2" r="1.8"/><circle cx="9" cy="2" r="1.8"/><circle cx="16" cy="2" r="1.8"/></g></svg></button>' : '') + '</nav>';
  const box = el.querySelector('.slip'), draw = () => { const n = get(); if (n) F = n; const s = svg(F); if (box.dataset.s !== s) { box.dataset.s = s; box.innerHTML = s; M.make(F); } }; draw(); document.body.append(el);
  const off = [...document.body.children].filter((x) => x !== el && x.tagName !== 'SCRIPT' && !x.inert), t = setInterval(draw, 5000), key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }; for (const x of off) x.inert = true;
  function close() { clearInterval(t); removeEventListener('keydown', key, true); for (const x of off) x.inert = false; el.classList.remove('on'); setTimeout(() => el.remove(), 300); if (was && was.isConnected) was.focus({ preventScroll: true }); }
  const S = el.querySelector('[data-s]'); S.onclick = async () => { const how = await link(); if (how === 'copied') { S.textContent = 'Copied'; setTimeout(() => { S.textContent = 'Share'; }, 1600); } }; el.querySelector('[data-p]').onclick = async () => { const how = await send(M, F); if (how) tally('saved', { what: 'picture', of: 'flight', how }); };
  if (more) el.querySelector('[data-m]').onclick = () => { close(); more(); }; addEventListener('keydown', key, true); el.querySelector('.x').onclick = close; void el.offsetWidth; el.classList.add('on'); el.querySelector('.x').focus({ preventScroll: true }); tally('flight card opened'); return { close };
}
