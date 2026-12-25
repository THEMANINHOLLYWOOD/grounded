// The owner's side of a page behind a link (link.js), loaded only where something is theirs: their page before it has a name (/me), their page, the address
// they gave to a flight, and an address nobody has yet. The lists and the keys are kept by me.js.
import * as me from './me.js';
import { idOf } from './mine.js';
import { said, short } from './tell.js';
import { dayAt } from './when.js';

export default async function own({ S, $, esc, take, draw, choose, msg, facts, shown, answer, address, route, key }) {
  const el = $('own'), at2 = $('add'), site = location.host, UP = 'autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off"'; let open = '', at = '', word = '', adding = false; const PLUS = '<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><path d="M7 1.5v11M1.5 7h11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const field = (id, label, value, go, hint = '', o = '') => `<form class="field${label ? ' quiet' : ''}" data-f="${id}">${label ? `<label for="i-${id}">${label}</label>` : ''}<input id="i-${id}" name="${id}" value="${esc(value)}" enterkeyhint="done" ${o}>${go ? `<button type="submit" class="pill dark">${go}</button>` : ''}</form><p class="hint" id="h-${id}" role="status">${hint}</p>`;
  const say = (id, html, no = false) => { const h = $('h-' + id); if (!h) return; h.innerHTML = html; h.classList.toggle('no', no); }, tries = (r) => (r.try && r.try.length ? ` Free: ${r.try.map((n) => `<button type="button" data-a="try" data-n="${esc(n)}">${esc(n)}</button>`).join(' ')}` : '');
  const theirs = () => S.k === 'me' || (S.k === 'p' && !!S.n && me.read().n === S.n), theirLink = (q) => (S.k === 'l' ? (me.links()[S.n] ? S.n : '') : q && q.code ? me.linkOf(q) : '');
  const fill = (m) => { const old = new Map(S.fl.concat(S.wish).map((q) => [idOf(q), q])), keep = (q) => { const o = old.get(idOf(q)) || {}; return { ...q, ...(o.u ? { u: o.u } : {}), ...(o.x ? { x: o.x } : {}) }; }; S.fl = m.fl.map(keep); S.wish = m.wish.map(keep); S.nm = m.nm; }, news = () => facts(S.fl.concat(S.wish).filter((q) => !q.u && !q.x)).then(draw, () => 0);

  // ---- is this name free? Asked while it is typed
  let asked = 0; const plain = (s) => s.trim().toLowerCase().replace(/\s+/g, '-'); async function check(id, v) { const n = ++asked; if (plain(v).length < 3) { say(id, ''); return null; } const r = await me.free(v).catch(() => null); if (n !== asked || !r) return null; say(id, r.free ? `${esc(site)}/${esc(r.n)} is free.` : `${esc(r.say || '')}${tries(r)}`, r.free === false); return r; }
  let wait = 0; const both = (t, f) => { el.addEventListener(t, f); at2.addEventListener(t, f); }; both('input', (e) => { const id = e.target.name; e.target.form.classList.toggle('dirty', e.target.value.trim() !== e.target.defaultValue); if (id !== 'claim' && id !== 'addr' && id !== 'link') return; clearTimeout(wait); const v = e.target.value; if ((id === 'addr' && plain(v) === S.n) || (id === 'link' && plain(v) === word)) { asked++; say(id, ''); return; } wait = setTimeout(() => check(id, v), 260); });

  // ---- a flight in plain words: "DL 401", "DL 401 on Jan 5", "Newark to Lisbon in May". With a day it is theirs, without one it is a wish
  let AIR = null; async function readFlight(text) {
    const now = Date.now(), alone = /^\s*([a-z][a-z0-9]|[0-9][a-z]|[a-z]{3})\s?0*(\d{1,4})\s*$/i.exec(text); if (alone) { const r = await fetch(`/api/info?do=trip&code=${(alone[1] + alone[2]).toUpperCase()}&date=`), T = r.ok ? await r.json() : null; return T && T.o && T.d ? [{ code: T.code, date: T.date, o: T.o.code, d: T.d.code }] : []; }
    const [{ recall }, air] = await Promise.all([import('./recall.js'), AIR || fetch('/airports.json?region').then((r) => r.json())]); AIR = air; const y0 = new Date(now).getFullYear(), said4 = [...text.matchAll(/\b(19[4-9]\d|20\d\d)\b/g)].map((m) => +m[1]), Y = said4.length ? said4[0] : y0, L = recall(text, { airports: AIR, year: Y, now }).flights.filter((f) => f.code || (f.o && f.d)), out = [];
    for (const f of L) { let date = f.date || ''; if (date && !said4.length) { const near = [Y - 1, Y, Y + 1].map((y) => y + date.slice(4)).filter((d) => !Number.isNaN(Date.parse(d.length === 7 ? d + '-15' : d))).sort((a, b) => Math.abs(Date.parse(a.length === 7 ? a + '-15' : a) - now) - Math.abs(Date.parse(b.length === 7 ? b + '-15' : b) - now)); date = near[0] || date; }
      const q = { code: f.code || '', date, o: f.o || '', d: f.d || '', ...(f.al && !f.code ? { al: f.al } : {}) }; if (q.code && !q.o) { const r = await fetch(`/api/info?do=trip&code=${q.code}&date=${date.length === 10 ? date : ''}`).catch(() => null), T = r && r.ok ? await r.json() : null; if (T && T.o && T.d) { q.o = T.o.code; q.d = T.d.code; } } out.push(q); } return out;
  }

  const forms = {
    async claim(v) { const r = await me.name(v); if (r.error) return say('claim', esc(r.say || '') + tries(r), true); location.href = '/' + r.n; },
    async addr(v) { if (plain(v) === S.n) return; const r = await me.name(v); if (r.error) return say('addr', esc(r.say || '') + tries(r), true); location.replace('/' + r.n); },
    async nm(v) { const r = await me.save({ nm: v }); if (r.error) return say('nm', esc(r.say || ''), true); S.nm = r.nm; const i = $('i-nm'); if (i) { i.defaultValue = i.value = r.nm; i.form.classList.remove('dirty'); i.blur(); } draw(); },
    async link(v) { const q = shown(), T = answer(q); if (plain(v) === word) { open = ''; draw(); return; } const r = S.k === 'l' ? await me.relink(S.n, v) : await me.link(v, { ...q, date: q.date || (T && T.date), o: q.o || (T && T.o && T.o.code) || '', d: q.d || (T && T.d && T.d.code) || '' }); if (r.error) return say('link', esc(r.say || '') + tries(r), true); if (S.k === 'l') { location.replace('/' + r.n); return; } open = ''; draw(); msg(`The link is ${site}/${r.n} now.`); },
    async add(v) { if (!v.trim()) return; say('add', 'Looking\u2026'); let L = []; try { L = await readFlight(v); } catch { return say('add', 'That could not be read just now. Try again.', true); } if (!L.length) return say('add', 'Say it like \u201cDL 401 on Jan 5\u201d, or \u201cNewark to Lisbon in May\u201d.', true); let m = me.read(); for (const q of L) m = q.date ? me.add(q) : me.wish(q); fill(m); const i = $('i-add'); if (i) i.value = ''; await news(); const q = L[0], what = esc(q.code ? said(q.code) : route(q)), y = q.date.slice(0, 4), year = y === String(new Date().getFullYear()) ? '' : q.date.length === 7 ? ' ' + y : ', ' + y; say('add', L.length > 1 ? `Added ${L.length} flights.` : q.date ? `Added ${what} ${q.date.length === 7 ? 'in' : 'on'} ${short(q.date)}${year}.` : `${what} is on your wishlist.`); draw(); },
  };
  both('submit', async (e) => { e.preventDefault(); const f = e.target, id = f.dataset.f, b = f.querySelector('button'), v = f.querySelector('input').value; if (f.dataset.busy) return; f.dataset.busy = 1; if (b) b.disabled = true; clearTimeout(wait); asked++; try { await forms[id](v); } catch { say(id, 'That did not reach the server. Try again.', true); } delete f.dataset.busy; if (b) b.disabled = false; });

  // ---- what stands there: at most one thing at a time
  const html = { claim: () => field('claim', '', '', 'Get my link', `Your page will be ${esc(site)}/yourname`, `placeholder="yourname" aria-label="A name for your page" maxlength="30" ${UP}`), add: () => field('add', '', '', 'Add', '', 'placeholder="DL 401 on Jan 5" aria-label="A flight" maxlength="300" autocomplete="off"'),
    link: () => field('link', 'Link', word, 'Save', S.k === 'l' ? 'It ends by itself a day after the flight.' : '', `aria-label="The address of this flight" maxlength="30" ${UP}`) + (theirLink(shown()) ? '<button type="button" class="set" data-a="end"><span>End this link now</span></button>' : '') + (theirs() ? '<button type="button" class="set" data-a="rm"><span>Remove this flight</span></button>' : ''),
    edit: () => { const m = me.read(); return field('nm', 'Name', m.nm, 'Save', '', 'maxlength="40" autocomplete="name"') + field('addr', 'Link', S.n, 'Save', '', `aria-label="The address of your page" maxlength="30" ${UP}`) + `<button type="button" class="set" role="switch" data-a="priv" aria-checked="${!m.pub}"><span>Only I can open it</span><i class="sw"></i></button><button type="button" class="set" data-a="phone"><span>Use it on another phone</span><em>Copy link</em></button><button type="button" class="set" data-a="gone"><span>Delete this page</span></button>`; },
    day: () => `<form class="field quiet dirty" data-f="day"><label for="i-day">Day</label><input id="i-day" name="day" type="date" value="${dayAt(Date.now(), { country: 'US', lat: 0, lon: -new Date().getTimezoneOffset() / 4 })}"><button type="submit" class="pill dark">Save</button></form><p class="hint" id="h-day"></p>` };
  forms.day = async (v) => { const q = shown(); if (!q || !/^\d{4}-\d\d-\d\d$/.test(v)) return; const n = { code: q.code, date: v, o: q.o, d: q.d }; me.remove(q); fill(me.add(n)); open = ''; S.sel = idOf(n); await news(); draw(); };
  const api = {
    theirs, side: () => (S.k === 'p' && theirs() ? `<button type="button" data-a="edit">${open === 'edit' ? 'Done' : 'Edit'}</button>` : ''),
    draw() {
      const row = !theirs() ? '' : adding ? html.add() : `<button type="button" class="row" data-a="add">${PLUS}<b>Add a flight</b></button>`; if (at2.dataset.is !== String(adding) + theirs()) { at2.dataset.is = String(adding) + theirs(); at2.innerHTML = row; const i = at2.querySelector('input'); if (i) i.focus({ preventScroll: true }); }
      const q = shown(), want = S.k === 'me' ? (open || 'claim') : S.k === 'free' || S.k === 'private' ? '' : open; if (S.sel !== at) { at = S.sel; open = ''; } const h = (want === 'claim' && S.sel) || ((want === 'link' || want === 'day') && !q) ? '' : want; if (el.dataset.is === h + S.sel) return; el.dataset.is = h + S.sel; if (h === 'link') word = theirLink(q) || address(q, answer(q), true).replace(/^https?:\/\/[^/]+\//, '').replace(/^f\/.*/, ''); el.innerHTML = h ? html[h]() : ''; if (h && h !== 'claim' && h !== 'edit') { const i = el.querySelector('input'); if (i) i.focus({ preventScroll: true }); } },
    acts(q, T) {
      const p = (a, t, c = 'plain') => `<button type="button" class="pill ${c}" data-a="${a}">${t}</button>`; if (S.k === 'free') return p('take', me.read().n ? 'Move my page here' : 'Take it', 'dark'); if (S.k === 'private') return '';
      if (theirs() && !S.sel) return S.k === 'p' && !q ? p('edit', open === 'edit' ? 'Done' : 'Edit') : ''; // (with a flight on the page it stands beside the name)
      if (theirs() && q) { const w = S.wish.includes(q) || S.wish.some((x) => idOf(x) === idOf(q)); const flown = !T || T.st === 'past' || (T.st === 'down' && T.on && Date.now() - T.on > 86400000); return w ? p('day', 'I\u2019m flying it') + p('rm', 'Remove') : q.code && !flown ? p('link', open === 'link' ? 'Done' : 'Edit') : p('rm', 'Remove'); } // (a flight that is over gets no address of its own any more)
      return (S.k === 'l' && theirLink(q) && !S.over) || S.k === 'f' ? p('link', open === 'link' ? 'Done' : 'Edit') : '';
    },
    async click(a, b, q) {
      if (a === 'add') { adding = true; draw(); return; } if (['edit', 'link', 'day'].includes(a)) { open = open === a ? '' : a; el.dataset.is = '-'; msg(''); draw(); return; }
      if (a === 'try') { const f = b.closest('.hint').previousElementSibling, i = f && f.querySelector('input'); if (i) { i.value = b.dataset.n; f.requestSubmit(); } return; }
      if (a === 'take') { b.disabled = true; me.gather(); const r = await me.name(S.n); if (r.error) { b.disabled = false; msg(r.say || ''); return; } location.replace('/' + r.n); return; }
      if (a === 'rm') { open = ''; fill(me.remove(q)); history.state && history.state.sel ? history.back() : choose(''); return; }
      if (a === 'priv') { const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', on); const r = await me.save({ pub: !on }); if (r.error) { b.setAttribute('aria-checked', !on); msg(r.say || ''); } else msg(on ? 'Only you can open it now.' : 'Whoever has the link can open it.'); return; }
      if (a === 'phone') { const u = `${location.origin}/${S.n}#k=${me.read().k}`; try { await navigator.clipboard.writeText(u); msg('Copied. Whoever opens that link can change your page, so send it to yourself only.'); } catch { msg(u); } return; }
      if (a === 'gone') { if (!b.dataset.sure) { b.dataset.sure = 1; b.firstElementChild.textContent = 'Tap again to delete it. Your flights stay on this phone.'; return; } const r = await me.leave(); if (r.error) msg(r.say || ''); else location.replace('/me'); return; }
      if (a === 'end') { const n = theirLink(q), r = await me.unlink(n); if (r.error) { msg(r.say || ''); return; } if (S.k === 'l') { location.replace(address(q, answer(q), true)); return; } open = ''; draw(); msg('That link is gone.'); }
    },
    async again() { if (S.k === 'me') { fill(me.gather()); await news(); return; } if (!theirs()) { const r = await fetch('/api/name?n=' + S.n); if (r.ok) take(await r.json()); return; } me.gather(); const { v, m, error } = await me.pull(); if (error === 'gone' || error === 'forbidden') { location.reload(); return; } if (v) { take(v); fill(m); await news(); } },
  };

  // ---- the start
  if (key) { me.gather(); const v = await me.join(S.n, key); history.replaceState(history.state, '', location.pathname + location.search); if (v.error) msg(v.error === 'forbidden' ? 'That link to change the page is not valid any more.' : v.say || ''); else { take(v); if (me.read().n === v.n) { fill(me.read()); news(); } } }
  if (S.k === 'me') { const m = me.gather(); if (m.n) { await me.sync().catch(() => 0); if (me.read().n) { location.replace('/' + me.read().n); return api; } } fill(me.read()); news(); }
  else if (S.n && me.read().n === S.n && !key) api.again().then(draw, () => 0);
  return api;
}
