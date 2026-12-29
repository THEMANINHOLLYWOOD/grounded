// Grounded: /intro, the page as somebody sees it who has never been here. It is the real page: only its memory is empty and is forgotten again, so what
// this browser knows (flights, name, home) is neither shown nor touched. Backspace, or the round arrow, begins again. Whoever came by the tester's link
// can also leave a comment: the picture stands still at that moment, a tap points at something, and it goes to api/intro.js with the second and the place.
// This runs before everything else on the page, and only here (see the first script in index.html).
{
  const W = window, D = document, K = 'grounded.intro', REAL = W.localStorage, real = (k, v) => { try { return v === undefined ? REAL.getItem(k) : REAL.setItem(k, v); } catch { return null; } };
  W.INTRO = true; const h = /[#&]t=([\w-]{16,80})/.exec(location.hash); if (h) real(K, h[1]); const key = real(K) || ''; history.replaceState(null, '', '/');
  // an empty memory, as long as this page is open
  const M = new Map(), mem = { getItem: (k) => (M.has(String(k)) ? M.get(String(k)) : null), setItem: (k, v) => { M.set(String(k), String(v)); }, removeItem: (k) => { M.delete(String(k)); }, clear: () => M.clear(), key: (i) => [...M.keys()][i] ?? null, get length() { return M.size; } };
  try { Object.defineProperty(W, 'localStorage', { configurable: true, value: mem }); } catch { /* it keeps its own, then */ }
  const again = () => location.assign('/intro');

  // every frame goes through here, so that the picture can stand still
  const raf = W.requestAnimationFrame.bind(W), caf = W.cancelAnimationFrame.bind(W), F = new Map(), errs = []; let n = 0, still = false, asked = null, ran = 0, was = 0, shot = '', held = [];
  const small = () => { // the map, with whatever is drawn over it, as it stands on the screen
    try {
      const o = D.createElement('canvas'), k = Math.min(1, 480 / Math.max(innerWidth, innerHeight)); o.width = Math.round(innerWidth * k); o.height = Math.round(innerHeight * k); const g = o.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height);
      for (const c of D.querySelectorAll('canvas')) { const q = c.getBoundingClientRect(); if (c.width && q.width * q.height > innerWidth * innerHeight / 4) g.drawImage(c, q.left * k, q.top * k, q.width * k, q.height * k); } const u = o.toDataURL('image/jpeg', 0.7); return u.length > 3500 ? u : '';
    } catch { return ''; } };
  W.requestAnimationFrame = (f) => { const id = ++n, run = (t) => { if (still) { F.set(id, { run }); return; } F.delete(id); if (t !== was) { if (was) ran += Math.min(200, t - was); was = t; } f(t); if (asked) { shot = small(); if (shot) { const go = asked; asked = null; go(); } /* (a drawing can only be read in the turn it was drawn in, and not every turn draws) */ } }; F.set(id, { run, r: raf(run) }); return id; };
  W.cancelAnimationFrame = (id) => { const f = F.get(id); if (f) { if (f.r) caf(f.r); F.delete(id); } };
  const stop = () => new Promise((go) => { const t = setTimeout(() => { asked = null; go(); }, 300); asked = () => { clearTimeout(t); go(); }; }).then(() => { still = true; held = D.getAnimations().filter((a) => a.playState === 'running' && !(a.effect && a.effect.target && ui && ui.contains(a.effect.target))); for (const a of held) a.pause(); });
  const goOn = () => { if (!still) return; still = false; was = 0; for (const a of held) try { a.play(); } catch { /* it is gone */ } held = []; for (const f of F.values()) if (!f.r) f.r = raf(f.run); };
  addEventListener('error', (e) => { if (errs.length < 5) errs.push(String(e.message)); }); addEventListener('unhandledrejection', (e) => { if (errs.length < 5) errs.push(String((e.reason && e.reason.message) || e.reason)); });

  // ---- the two buttons, and the comment
  let ui = null, open = false, busy = false, at = null, seen = null, list = []; const $ = (s) => ui.querySelector(s), typing = (e) => { const t = e.composedPath()[0]; return t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable); };
  const SAY = { new: 'Sent', doing: 'Working on it', done: 'Fixed', no: 'Not changed' };
  const ask = async (b) => { const r = await fetch('/api/intro', { cache: 'no-store', headers: { 'x-key': key, ...(b ? { 'content-type': 'application/json' } : {}) }, ...(b ? { method: 'POST', body: JSON.stringify(b) } : {}) }); if (!r.ok) throw new Error(r.status); return r.json(); };
  const path = (e) => { const L = []; for (; e && e !== D.body && L.length < 4; e = e.parentElement) L.unshift(e.id ? '#' + e.id : e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '')); return L.join(' > '); };
  const place = () => { const v = W.visualViewport; if (ui && v) ui.style.setProperty('--up', Math.max(0, innerHeight - v.height - v.offsetTop) + 'px'); };
  // what is meant by a tap: what lies there, or the smallest piece of writing there that lets taps through (the titles over the map)
  const under = (x, y) => { ui.hidden = true; const e = D.elementFromPoint(x, y); let best = e, size = Infinity; if (!e || e.tagName === 'CANVAS') for (const c of D.body.querySelectorAll('h1,h2,h3,p,small,b,span,div,i')) { if (ui.contains(c) || ![...c.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue; const q = c.getBoundingClientRect(); if (x < q.left - 6 || x > q.right + 6 || y < q.top - 6 || y > q.bottom + 6 || q.width * q.height >= size || !c.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; best = c; size = q.width * q.height; } ui.hidden = false; return best; };
  const point = (x, y) => { const e = under(x, y); at = { x: x / innerWidth * 100, y: y / innerHeight * 100, el: path(e), says: e && e.tagName !== 'CANVAS' ? (e.innerText || e.getAttribute('aria-label') || '').slice(0, 120) : '' }; const d = $('.inD'); d.hidden = false; d.style.left = x + 'px'; d.style.top = y + 'px'; };
  function rows() { const L = $('ul'); L.textContent = ''; for (const c of list.slice(-6).reverse()) { const li = D.createElement('li'), a = D.createElement('span'), b = D.createElement('small'); a.textContent = c.text; b.textContent = c.reply || SAY[c.state]; b.className = c.state; li.append(a, b); L.append(li); } L.hidden = !list.length; }
  async function show(on) { if (on === open || busy) return; busy = true; if (on) { at = null; shot = ''; $('.inD').hidden = true; await stop(); } open = on; ui.classList.toggle('open', on); $('form').hidden = !on; if (on) { rows(); $('textarea').focus({ preventScroll: true }); } else { $('textarea').blur(); $('.inD').hidden = true; goOn(); } place(); busy = false; }
  async function give() {
    const t = $('textarea'), text = t.value.trim(); if (!text || busy) return; busy = true; $('.inS').disabled = true; let ok = false;
    try { const r = await ask({ text, at, shot, secs: ran / 1000, w: innerWidth, h: innerHeight, on: D.body.className, url: location.pathname + location.search, errs }); list.push(r.note); if (seen) seen.set(r.note.id, r.note.state); t.value = ''; ok = true; } catch (e) { told(e.message === '403' ? 'This link does not work any more' : 'Not sent. Try again'); }
    busy = false; $('.inS').disabled = false; if (ok) { show(false); told('Sent'); }
  }
  let hush = 0; function told(s, fixed) { const b = $('.inT'); b.textContent = s; b.classList.toggle('fixed', !!fixed); b.hidden = false; clearTimeout(hush); hush = setTimeout(() => { b.hidden = true; }, fixed ? 20000 : 2200); }
  async function look() { if (D.hidden || !key) return; try { list = (await ask()).notes; const now = new Map(list.map((c) => [c.id, c.state])); if (seen) { const c = list.filter((x) => x.state !== seen.get(x.id) && x.state !== 'new').pop(); if (c && !open) told(c.reply || SAY[c.state], c.state === 'done'); } seen = now; if (open) rows(); } catch { /* next time */ } }
  const act = (t) => { if (t.closest('.inR') || t.closest('.inT.fixed')) return again(); if (t.closest('.inC')) return show(!open); if (t.closest('.inS')) return give(); };
  // the page itself hears nothing of what is done here; while it stands still, a tap only points
  const mine = (e) => ui && ui.contains(e.composedPath()[0]);
  for (const k of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'click', 'dblclick', 'contextmenu', 'keydown', 'keyup']) addEventListener(k, (e) => {
    const m = mine(e);
    if (k === 'keydown') { if (e.key === 'Backspace' && !typing(e) && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); again(); return; } if (open && e.key === 'Escape') { e.stopImmediatePropagation(); show(false); return; } if (m && e.key === 'Enter' && !e.shiftKey && !e.isComposing && typing(e)) { e.preventDefault(); e.stopImmediatePropagation(); give(); return; } }
    if (!m && !open) return; e.stopImmediatePropagation(); if (k === 'click') { if (m) { e.preventDefault(); act(e.composedPath()[0]); } else { e.preventDefault(); point(e.clientX, e.clientY); } } else if (!m && k === 'wheel') e.preventDefault();
  }, { capture: true, passive: false });
  const CSS = `#intro { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; font: 400 15px/1.35 ui-sans-serif, system-ui, -apple-system, sans-serif; color: #16191d; } #intro[hidden], #intro [hidden] { display: none !important; } #intro button { border: 0; background: none; color: inherit; font: inherit; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
#intro .inB, #intro form, #intro .inT { pointer-events: auto; background: var(--panel); box-shadow: var(--shadow); -webkit-backdrop-filter: var(--blur); backdrop-filter: var(--blur); }
#intro .inB { position: absolute; right: max(8px, env(safe-area-inset-right)); top: 50%; transform: translateY(-50%); border-radius: 22px; display: flex; flex-direction: column; opacity: .82; transition: opacity .2s; } #intro .inB:hover, #intro.open .inB { opacity: 1; } #intro .inB button { width: 44px; height: 44px; display: grid; place-items: center; } #intro .inB button:active { transform: scale(.92); } #intro.open .inC { color: #ff6b4a; }
#intro svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
#intro form { position: absolute; left: 50%; bottom: calc(max(12px, env(safe-area-inset-bottom)) + var(--up, 0px)); width: min(440px, calc(100% - 24px)); transform: translateX(-50%); box-sizing: border-box; border-radius: 22px; padding: 12px 14px; } #intro .inL { display: flex; align-items: flex-end; gap: 10px; } #intro textarea { flex: 1; min-width: 0; height: 52px; resize: none; border: 0; outline: 0; background: none; color: inherit; font: 400 16px/1.35 inherit; font-family: inherit; padding: 4px 0; } #intro textarea::placeholder { color: rgba(22,25,29,.5); }
#intro .inS { flex: none; width: 44px; height: 44px; border-radius: 22px; background: #ff6b4a; color: #fff; display: grid; place-items: center; } #intro .inS:disabled { opacity: .5; }
#intro ul { list-style: none; margin: 10px 0 0; padding: 0; max-height: 26vh; overflow: auto; } #intro li { display: flex; justify-content: space-between; gap: 14px; padding: 8px 0; border-top: 1px solid rgba(22,25,29,.08); font-size: 14px; } #intro li span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } #intro li small { flex: none; max-width: 55%; font-size: 13px; color: rgba(22,25,29,.6); } #intro li small.done { color: #14714c; }
#intro .inT { position: absolute; right: calc(max(8px, env(safe-area-inset-right)) + 52px); top: 50%; transform: translateY(-50%); max-width: min(260px, calc(100vw - 90px)); border-radius: 20px; padding: 11px 15px; text-align: left; } #intro .inT.fixed { color: #14714c; }
#intro .inD { position: absolute; width: 26px; height: 26px; margin: -13px 0 0 -13px; box-sizing: border-box; border-radius: 13px; border: 3px solid #ff6b4a; background: rgba(255,107,74,.18); } #intro button:focus-visible { outline: 2px solid #ff6b4a; outline-offset: -3px; border-radius: 22px; }`;
  const build = () => {
    D.head.append(Object.assign(D.createElement('style'), { textContent: CSS })); ui = Object.assign(D.createElement('div'), { id: 'intro' }); ui.innerHTML = `<div class="inD" hidden></div><div class="inB"><button type="button" class="inR" aria-label="Start again" title="Start again (Backspace)"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5"/></svg></button>${key ? '<button type="button" class="inC" aria-label="Comment" title="Comment"><svg viewBox="0 0 24 24"><path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4 19.5l1.4-4.4A7.5 7.5 0 1 1 20 11.5z"/></svg></button>' : ''}</div><button type="button" class="inT" role="status" hidden></button>
<form hidden><div class="inL"><textarea aria-label="What should change?" placeholder="What should change? Tap to point at it" maxlength="1000" enterkeyhint="send"></textarea><button type="button" class="inS" aria-label="Send"><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></div><ul hidden></ul></form>`;
    D.body.append(ui); place(); if (W.visualViewport) for (const k of ['resize', 'scroll']) W.visualViewport.addEventListener(k, place); if (key) { look(); setInterval(look, 8000); }
  };
  if (D.body) build(); else addEventListener('DOMContentLoaded', build);
}
