// Grounded, a year of flights (/2026, and /y/<link> for one that was shared). Flights come in as plain words, pasted pages, photos,
// PDFs, Wallet passes, saved emails, calendars or an app's export; all of it is read here, on the device (recall.js, read.js), and kept
// in localStorage. Only a bare flight number is looked up on the server, to learn its route.
import { YEAR, MAX, MONTHS, build, film, paint, aim, stage, rig, frame, unpackWorld, pack, unpack, drawLand, lens, vec, clamp, plural } from './globe.js';
const $ = (id) => document.getElementById(id), KEY = 'grounded.year.' + YEAR, esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, TOKEN = (/^\/y\/([\w-]+)$/.exec(location.pathname) || [])[1] || '';

// ---- what is loaded when: the land first (the globe turns at once), the airports next, the readers only when something is read
let AIR = null, BY = new Map(), airP = null, WORLD = null; const ap = (c) => BY.get(c) || null;
const airports = () => airP || (airP = fetch('/airports.json?region').then((r) => { if (!r.ok) throw new Error('airports'); return r.json(); }).then((a) => { BY = new Map(a.map((x) => [x[0], x])); return (AIR = a); }).catch((e) => { airP = null; throw e; }));
let toolsP = null; const tools = () => toolsP || (toolsP = Promise.all([import('./recall.js'), import('./read.js'), import('./ask.js'), airports()]).then(([rc, rd, ask]) => ({ recall: rc.recall, ask, reader: rd.makeReader({ loadAirports: airports, apByIata: ap, IATA_ICAO: ask.IATA_ICAO, year: YEAR }) })).catch((e) => { toolsP = null; throw e; }));

// ---- the flights
let FL = (store.get(KEY) || []).filter((f) => f && typeof f.o === 'string' && typeof f.d === 'string'), open = -1; const save = () => store.set(KEY, FL);
const whole = (f) => f.o && f.d && f.o !== f.d, city = (c) => { const a = ap(c); return a ? a[2] || a[1] : c; };
const daySay = (d) => (!d ? '' : d.length === 7 ? MONTHS[+d.slice(5) - 1].slice(0, 3) : `${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)} ${+d.slice(8)}`);
// in the order they were flown; one with no date stays behind the one it was said after
const order = () => { let k = ''; const ks = FL.map((f, i) => { if (f.date) k = f.date; return [f.date || k, i, f]; }); ks.sort((a, b) => { const n = Math.min(a[0].length, b[0].length), x = a[0].slice(0, n || 10), y = b[0].slice(0, n || 10); return x < y ? -1 : x > y ? 1 : a[1] - b[1]; }); FL = ks.map((q) => q[2]); };
async function lookup(f) { // a flight number with no airports: the route it flies
  try { const r = await fetch('/api/route?' + new URLSearchParams({ code: f.code })); if (!r.ok) return; const j = await r.json(), legs = (j.now && j.now.length ? j.now : j.legs) || [], l = legs.find((q) => q.o && q.d) || j.route; if (l && l.o && l.d && ap(l.o.code) && ap(l.d.code)) { f.o = l.o.code; f.d = l.d.code; f.sure = legs.length > 1 ? 0 : 1; } } catch { /* offline: the row asks for the airports */ }
}
async function take(list) { // found flights -> the list. { n: added, dup, other }
  let n = 0, dup = 0, other = 0, full = 0; const { ask } = await tools(), had = new Set(FL.filter((f) => f.date.length === 10).map((f) => f.o + f.d + f.date)), hadCode = new Set(FL.filter((f) => f.date.length === 10 && f.code).map((f) => f.code + f.date)), fresh = [];
  for (const q of list) { const code = String(q.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), pre = (/^([A-Z]{3}|[A-Z0-9]{2})(?=\d)/.exec(code) || [])[1] || q.al || '', al = pre.length === 3 ? ask.ICAO_IATA[pre] || '' : pre, date = q.date || ''; if (date && +date.slice(0, 4) !== YEAR) { other++; continue; }
    const f = { o: ap(q.o) ? q.o : '', d: ap(q.d) ? q.d : '', date, al, code }; if (date.length === 10 && ((f.o && had.has(f.o + f.d + date)) || (code && !f.o && hadCode.has(code + date)))) { dup++; continue; } if (FL.length + fresh.length >= MAX) { full++; continue; }
    fresh.push(f); n++; if (date.length === 10) { had.add(f.o + f.d + date); if (code) hadCode.add(code + date); } }
  await Promise.all(fresh.filter((f) => f.code && !whole(f)).slice(0, 40).map(lookup)); FL.push(...fresh); order(); save(); list_(); return { n, dup, other, full };
}
const said = ({ n, dup, other, full }, extra = '') => [n ? `Added ${n} ${plural(n, 'flight')}.` : '', dup ? `${dup} already here.` : '', other ? `${other} not in ${YEAR}, left out.` : '', full ? `${MAX} flights is the most this holds.` : '', extra].filter(Boolean).join(' ');
const NONE = 'No flights found in that. Try "Boston to Denver, June 3".', PNR = 'A confirmation code alone can\'t be looked up. Add where you flew.';

// text of any kind. A pasted page or list is read a line at a time when its lines are flights; an email as a whole; anything else as words
async function readWords(text) {
  const { recall, reader } = await tools(), last = [...FL].reverse().find((f) => f.d), W = recall(text, { airports: AIR, year: YEAR, last: last ? last.d : '' }); let best = W.flights;
  const good = (l) => l.filter((f) => f.o && f.d).length, long = text.length > 700;
  if (/\d/.test(text)) { const rows = []; for (const l of text.split('\n').slice(0, 1500)) if (/\d/.test(l) && l.trim().length > 7 && l.length < 400) for (const f of await reader.readTextAll(l)) if (f.date && f.o && f.d && !f.weak) rows.push(f);
    const doc = rows.length > 1 ? rows : ((await reader.readOne(text)) || { found: [] }).found; if (long ? doc.length : good(doc) > good(best)) best = doc; else if (long) best = best.filter((f) => f.o && f.d && f.date); }
  return { flights: best, pnr: W.pnr, other: best === W.flights ? W.other : 0 };
}
let busy = false; const note = (s) => { $('note').textContent = s; };
async function work(fn) { if (busy) return; busy = true; $('add').setAttribute('aria-busy', 'true'); try { await fn(); } catch (e) { console.warn(e); note('That could not be read just now. Please try again.'); } busy = false; $('add').removeAttribute('aria-busy'); }
const addText = (text, typed) => work(async () => { if (!text.trim()) return; note('Reading…'); const r = await readWords(text), t = await take(r.flights); t.other += r.other; note(t.n || t.dup || t.other || t.full ? said(t) : r.pnr ? PNR : NONE); if (typed && t.n) { $('say').value = ''; grow(); } });
const addFiles = (files) => work(async () => { const { reader } = await tools(), got = []; let miss = 0, k = 0; for (const f of files) { k++; note(files.length > 1 ? `Reading ${k} of ${files.length}…` : 'Reading…'); try { const r = await reader.readOne(f); if (r && r.found.length) got.push(...r.found.map(({ code, al, date, o, d }) => ({ code, al, date, o, d }))); else miss++; } catch { miss++; } }
  const t = await take(got); note(t.n || t.dup || t.other || t.full ? said(t, miss ? `Nothing found in ${miss} ${plural(miss, 'file')}.` : '') : 'No flights found in that. A clear screenshot or the PDF works best.'); });

// ---- the list
function list_() {
  const n = FL.filter(whole).length; $('list').innerHTML = FL.map((f, i) => `<li class="${i === open ? 'open' : ''}"><button type="button" class="row" data-i="${i}" aria-expanded="${i === open}"><time>${daySay(f.date) || '<span aria-label="no date">–</span>'}</time><span>${whole(f) ? `<b>${f.o} → ${f.d}</b><small>${f.sure === 0 ? `${esc(f.code)} flies several routes. Tap to check` : `${esc(city(f.o))} to ${esc(city(f.d))}`}</small>` : `<b>${f.code ? esc(f.code) : f.d ? `to ${esc(city(f.d))}` : f.o ? `from ${esc(city(f.o))}` : 'A flight'}</b><em>${f.d ? 'Where from?' : 'Which airports?'}</em>`}</span><i aria-hidden="true"></i></button>${i === open ? `<div class="edit"><label>From<input data-k="o" value="${esc(f.o ? city(f.o) + ' (' + f.o + ')' : '')}" placeholder="City or code" autocomplete="off" spellcheck="false"></label><label>To<input data-k="d" value="${esc(f.d ? city(f.d) + ' (' + f.d + ')' : '')}" placeholder="City or code" autocomplete="off" spellcheck="false"></label><div class="wide"><label>Date<input data-k="date" type="date" min="${YEAR}-01-01" max="${YEAR}-12-31" value="${f.date.length === 10 ? f.date : ''}"></label><button type="button" class="pill" data-rm>Remove</button></div></div>` : ''}</li>`).join('');
  $('make').hidden = !n; $('make').textContent = `Play my ${YEAR}`; $('demo').hidden = FL.length > 0; const m = mine(); $('mine').hidden = !m.length; $('mine').textContent = `Add ${m.length} saved on the live map`; $('title').classList.toggle('off', FL.length > 0 || mode !== 'add'); MODEL = null;
}
$('list').addEventListener('click', (e) => { const r = e.target.closest('.row'); if (r) { const i = +r.dataset.i; open = open === i ? -1 : i; list_(); if (open >= 0) { const li = $('list').children[open]; li.scrollIntoView({ block: 'nearest' }); if (!whole(FL[open])) li.querySelector(FL[open].o ? '[data-k=d]' : '[data-k=o]').focus(); } else $('list').children[i].querySelector('.row').focus({ preventScroll: true }); return; }
  if (e.target.closest('[data-rm]')) { FL.splice(open, 1); open = -1; save(); list_(); note('Removed.'); } });
$('list').addEventListener('change', async (e) => { const k = e.target.dataset.k, f = FL[open]; if (!k || !f) return;
  if (k === 'date') { f.date = e.target.value; order(); open = FL.indexOf(f); save(); list_(); return; }
  const { ask } = await tools(), v = e.target.value.trim(), c = (/\(([A-Z]{3})\)$/.exec(v) || [])[1] || (ap(v.toUpperCase()) ? v.toUpperCase() : '') || ((ask.parseAsk('from ' + v, { airports: AIR, events: [], tz: 'UTC' }).intents.find((x) => x.kind === 'route') || { o: [] }).o[0] || '');
  if (!c) { e.target.classList.add('bad'); note(`No airport found for "${v}".`); return; } f[k] = c; delete f.sure; if (f.o === f.d) { note('Those are the same airport.'); } else note(''); save(); if (whole(f)) open = -1; list_(); });
const mine = () => (store.get('grounded.flights') || []).filter((f) => f && f.date && f.date.startsWith(YEAR + '-') && f.date <= new Date().toISOString().slice(0, 10) && f.code && !FL.some((q) => q.date === f.date && (q.code === f.code || (f.o && q.o === f.o && q.d === f.d)))); // flights followed on the live map
$('mine').onclick = () => work(async () => { await airports(); note(said(await take(mine()))); });

// ---- typing, pasting, choosing, dropping
const say = $('say'), grow = () => { say.style.height = '44px'; say.style.height = Math.min(say.scrollHeight, innerHeight * 0.26) + 'px'; $('go').disabled = !say.value.trim(); };
say.addEventListener('input', grow); say.addEventListener('focus', () => { document.body.classList.add('typing'); tools().catch(() => {}); }); say.addEventListener('blur', () => document.body.classList.remove('typing'));
say.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); addText(say.value, true); } }); $('form').addEventListener('submit', (e) => { e.preventDefault(); addText(say.value, true); });
const choose = () => { sheet(''); $('file').click(); }; $('files').onclick = $('files2').onclick = choose; $('file').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addFiles(f); });
async function paste() { sheet(''); try { const C = navigator.clipboard; if (C.read) { const items = await C.read(), pics = []; let text = ''; for (const it of items) { const im = it.types.find((t) => t.startsWith('image/')); if (im) pics.push(await it.getType(im)); else if (it.types.includes('text/plain')) text += await (await it.getType('text/plain')).text() + '\n'; } if (pics.length) return addFiles(pics); if (text.trim()) return addText(text); } else { const t = await C.readText(); if (t.trim()) return addText(t); } note('There is nothing to paste yet. Copy your trips first.'); } catch { note('Press and hold in the box to paste.'); say.focus(); } }
$('paste').onclick = $('paste2').onclick = paste;
addEventListener('paste', (e) => { if (mode !== 'add' || (e.target.matches && e.target.matches('.edit input'))) return; const f = [...(e.clipboardData.files || [])]; if (f.length) { e.preventDefault(); addFiles(f); return; } const t = e.clipboardData.getData('text/plain'); if (t && (e.target !== say || t.length > 160 || /\n/.test(t.trim()))) { e.preventDefault(); addText(t); } });
let drag = 0; const canDrop = (e) => mode === 'add' && e.dataTransfer; addEventListener('dragenter', (e) => { if (canDrop(e)) { drag++; $('drop').classList.add('on'); } }); addEventListener('dragleave', () => { drag = Math.max(0, drag - 1); if (!drag) $('drop').classList.remove('on'); }); addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); drag = 0; $('drop').classList.remove('on'); if (!canDrop(e)) return; const f = [...e.dataTransfer.files], t = e.dataTransfer.getData('text/plain'); if (f.length) addFiles(f); else if (t) addText(t); });

// ---- sheets, one at a time
let back = null; function sheet(id) { for (const s of ['from', 'share']) $(s).classList.toggle('off', s !== id); $('scrim').classList.toggle('off', !id); for (const s of ['add', 'bar']) $(s).inert = !!id; if (id) { back = document.activeElement; $(id).querySelector('.x').focus({ preventScroll: true }); } else if (back) { back.focus({ preventScroll: true }); back = null; } }
$('apps').onclick = () => sheet('from'); $('scrim').onclick = () => sheet(''); for (const x of document.querySelectorAll('[data-x]')) x.onclick = () => sheet(''); addEventListener('keydown', (e) => { if (e.key === 'Escape') sheet(''); });

// ---- the screen
const cv = $('cv'), g = cv.getContext('2d', { alpha: false }); let W = 0, H = 0, dpr = 1, mode = 'add', MODEL = null, F = null, SHOW = null, t0 = 0, T = 0, cam = null, hand = null, prev = 0, clock = 0, spin = 0; // SHOW: the flights playing (yours, an example or a shared year)
const inset = (v) => { const e = document.createElement('i'); e.style.cssText = `position:fixed;visibility:hidden;height:${v}`; document.body.append(e); const h = e.offsetHeight; e.remove(); return h; };
let opt = { u: 1, top: 14, bottom: 90, shared: false };
function size() { W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, W * H > 9e5 ? 1.5 : 2.5); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const u = clamp(Math.min(W / 390, H / 740), 0.78, 1.35); opt = { ...opt, u, top: inset('var(--st)'), bottom: inset('var(--sb)') + 60 + 14 * u }; }
addEventListener('resize', size); size();
const vv = window.visualViewport; if (vv) { const kb = () => document.documentElement.style.setProperty('--kb', Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) + 'px'); vv.addEventListener('resize', kb); vv.addEventListener('scroll', kb); }
const idle = () => { const s = Math.min(W, H); return { c: vec(26, -96 + spin), tilt: 0.12, R: Math.min(s * 0.56, H * 0.33), x: W / 2, y: H * 0.53 }; };
cam = rig(idle());
function play(list, shared) { SHOW = list; opt.shared = shared; MODEL = build(list, ap); F = film(MODEL); if (!F.n) return; mode = 'play'; T = calm ? F.end + 2 : 0; hand = null; sheet(''); $('add').classList.add('off'); $('title').classList.add('off'); $('bar').classList.remove('off'); say.blur(); $('edit').textContent = TOKEN || shared ? 'Make yours' : 'Edit'; $('shareBtn').hidden = shared === 'demo';
  $('tell').textContent = `${F.n} ${plural(F.n, 'flight')} in ${YEAR}: ${Math.round(MODEL.mi)} miles, ${MODEL.cities} ${plural(MODEL.cities, 'city', 'cities')}. ` + MODEL.legs.slice(0, 40).map((l) => `${l.a.city} to ${l.b.city}`).join(', ') + '.'; if (calm) cam.jump(aim(MODEL, F, T, stage(W, H, opt))); }
$('make').onclick = async () => { try { await airports(); play(FL.filter(whole), ''); } catch { note('The airports could not be loaded. Please try again.'); } }; $('again').onclick = () => play(SHOW, opt.shared);
$('edit').onclick = () => { if (TOKEN) { location.href = '/' + YEAR; return; } mode = 'add'; F = null; $('bar').classList.add('off'); $('add').classList.remove('off'); list_(); };
$('demo').onclick = async () => { try { await airports(); play(unpack('SFOJFK1B6JFKSFO1B6SFOHND3UAHNDKIX3JLKIXSFO3UASFOLAX5UALAXMEX5AMMEXSFO5UASFOLHR7BALHRLIS7TPLISEWR7UAEWRSFO7UASFODEN9UADENSFO9UASFOHNLbUAHNLSFOcUA'), 'demo'); } catch { note('The example could not be loaded. Please try again.'); } };

// a finger turns the globe, two make it bigger; the film goes on by itself until then
const P = new Map(); let pinch = 0; const mayTurn = () => mode === 'play' && F && T > F.end;
cv.addEventListener('pointerdown', (e) => { if (mode === 'add') say.blur(); if (!mayTurn()) return; try { cv.setPointerCapture(e.pointerId); } catch { /* gone already */ } P.set(e.pointerId, [e.clientX, e.clientY]); if (!hand) hand = { ...aim(MODEL, F, T, stage(W, H, opt)) }; pinch = 0; });
cv.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!p || !hand) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; P.set(e.pointerId, [e.clientX, e.clientY]);
  if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(d / pinch); pinch = d; return; }
  const la = Math.asin(hand.c[2]) * 57.2958 + dy / hand.R * 57.3, lo = Math.atan2(hand.c[1], hand.c[0]) * 57.2958 - dx / hand.R * 57.3 / Math.max(0.3, Math.cos(la / 57.3)); hand.c = vec(clamp(la, -80, 80), lo); });
for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, (e) => { P.delete(e.pointerId); pinch = 0; }); const zoom = (k) => { const s = Math.min(W, H); hand.R = clamp(hand.R * k, s * 0.4, s * 12); };
cv.addEventListener('wheel', (e) => { if (!mayTurn()) return; e.preventDefault(); if (!hand) hand = { ...aim(MODEL, F, T, stage(W, H, opt)) }; zoom(Math.exp(-e.deltaY * 0.002)); }, { passive: false });

let slow = 0; function tick(now) {
  requestAnimationFrame(tick); if (document.hidden) { prev = 0; return; } const still = mode === 'add' || (F && T > F.end + 3 && !P.size && !hand); if (still && (slow ^= 1)) return; // nothing but candles moving: half the frames
  const dt = Math.min(0.05, prev ? (now - prev) / 1000 : 0.016); prev = now; clock += dt; if (!WORLD) return; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (mode === 'play') { T += dt; const a = hand || aim(MODEL, F, T, stage(W, H, opt)); if (!hand && a.hidden && T > F.end + 1.5 && !calm) { spin2 += dt * 7; const la = Math.asin(a.c[2]) * 57.2958, lo = Math.atan2(a.c[1], a.c[0]) * 57.2958; a.c = vec(la, lo + spin2); } else if (T < F.end) spin2 = 0; cam.step(a, dt, hand ? 11 : T > F.end - 0.3 ? 2.1 : clamp(4.4 / F.L, 2.6, 4.2)); paint(g, W, H, MODEL, F, T, clock, cam.get(), WORLD, opt); return; }
  if (!calm) spin += dt * 5; cam.step(idle(), dt, 2.6); const c = cam.get(); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); drawLand(g, lens(c.c, c.tilt, c.R, c.x, c.y), WORLD, W, H, 1);
}
let spin2 = 0;

// ---- sharing: a link, a tall picture, or the film as a tall video. All drawn here
const VW = 1080, VH = 1920, VO = { u: VW / 390, top: 150, bottom: 190, foot: 'GROUNDED.INCHIPALA.COM/' + YEAR };
let PIC = null, VID = null; const link = () => `${location.origin}/y/${pack(SHOW)}`, can = (f) => { try { return !!navigator.canShare && navigator.canShare({ files: [f] }); } catch { return false; } };
function still() { const c = document.createElement('canvas'); c.width = VW; c.height = VH; const o = { ...VO, shared: opt.shared }, t = F.end + 4, Y = build(SHOW, ap); paint(c.getContext('2d', { alpha: false }), VW, VH, Y, film(Y), t, 1.3, aim(Y, film(Y), t, stage(VW, VH, o)), WORLD, o); return new Promise((r) => c.toBlob(r, 'image/png')); }
$('shareBtn').onclick = async () => { VID = null; $('shVid').textContent = 'Video'; $('shVid').hidden = !(window.MediaRecorder && cv.captureStream); const b = await still(); PIC = new File([b], `grounded-${YEAR}.png`, { type: 'image/png' }); if ($('pic').src) URL.revokeObjectURL($('pic').src); $('pic').src = URL.createObjectURL(b); sheet('share'); };
async function send(file) { if (can(file)) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } } const a = document.createElement('a'), u = URL.createObjectURL(file); a.href = u; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 9000); }
const flash = (el, s) => { const was = el.textContent; el.textContent = s; setTimeout(() => { el.textContent = was; }, 1800); };
$('shLink').onclick = async (e) => { const url = link(); if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: `My grounded ${YEAR}`, url }); return; } catch (x) { if (x.name === 'AbortError') return; } } try { await navigator.clipboard.writeText(url); if (e.target.textContent !== 'Copied') flash(e.target, 'Copied'); } catch { prompt('Copy this link', url); } };
$('shPic').onclick = () => PIC && send(PIC); $('shVid').onclick = async () => { if (VID) { send(VID); return; } const b = $('shVid'); if (b.disabled) return; b.disabled = true; try { VID = await record((k) => { b.textContent = `Making it, ${Math.round(k * 100)}%`; }); b.textContent = 'Save video'; } catch (e) { console.warn(e); b.textContent = 'Video'; if (e.message !== 'closed') $('shNote').textContent = 'This browser could not make the video. The picture and the link still work.'; } b.disabled = false; };
function record(on) { // played once into a hidden canvas, in real time
  return new Promise((res, rej) => { const c = document.createElement('canvas'); c.width = VW * 2 / 3; c.height = VH * 2 / 3; const k = 2 / 3, q = c.getContext('2d', { alpha: false }), o = { ...VO, shared: opt.shared }, Y = build(SHOW, ap), f = film(Y), box = stage(VW, VH, o), eye = rig({ ...aim(Y, f, 0, box) }), type = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const draw = (t) => { q.setTransform(k, 0, 0, k, 0, 0); paint(q, VW, VH, Y, f, t, t, eye.get(), WORLD, o); }; draw(0); const st = c.captureStream(30), rec = new MediaRecorder(st, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 7e6 }), parts = []; let t = 0, last = 0, bad = '';
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data); rec.onerror = () => { bad = 'recorder'; }; rec.onstop = () => { st.getTracks().forEach((x) => x.stop()); if (bad || !parts.length) { rej(new Error(bad || 'empty')); return; } const ty = (rec.mimeType || type || 'video/webm').split(';')[0]; res(new File(parts, `grounded-${YEAR}.${ty === 'video/mp4' ? 'mp4' : 'webm'}`, { type: ty })); }; rec.start(500);
    const step = (now) => { if (bad) return; if ($('share').classList.contains('off')) { bad = 'closed'; rec.stop(); return; } const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016; last = now; t += dt; eye.step(aim(Y, f, t, box), dt, t > f.end - 0.3 ? 2.1 : clamp(4.4 / f.L, 2.6, 4.2)); draw(t); on(Math.min(1, t / f.total)); if (t < f.total) requestAnimationFrame(step); else rec.stop(); }; requestAnimationFrame(step); });
}

// ---- begin
list_(); if (TOKEN) { $('add').classList.add('off'); $('title').classList.add('off'); }
fetch('/world.json').then((r) => r.json()).then((w) => { WORLD = unpackWorld(w); }).catch((e) => console.warn('world', e)); requestAnimationFrame(tick);
airports().then(() => { if (TOKEN) { const l = unpack(TOKEN).filter((f) => ap(f.o) && ap(f.d)); if (l.length) play(l, 'link'); else { $('add').classList.remove('off'); note('That link has no flights in it. You can start your own here.'); } } else list_(); }).catch(() => note('The airports could not be loaded. Check your connection and reload.'));
