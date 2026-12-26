// Grounded: live links, shared plans and alerts.
// The page loads this once it is running and hands over a few of its own functions (G). Without this file the page works as it
// always did: the share button copies a plain link.
//
// A live link is a plan kept on the server (api/plan.js): one flight, or a whole trip. Whoever opens /t/<link> sees the plan as it
// is now. Whoever made it owns it: they decide whether the link works, whether a second link may change the plan, and whether it
// is public. A plan is its own thing: opening one never touches the flights kept on this device, and closing it brings those back.
// Alerts are Web Push (api/alerts.js): asked for with a tap, never on their own.

const RANK = { v: 1, e: 2, o: 3 }, KEY = 'grounded.plans', AKEY = 'grounded.alerts';
const CSS = `
#plHead[hidden], #shBox[hidden], #plList[hidden], #flBell[hidden], #flDelay:empty, #flAlert:empty, #shMsg:empty { display: none; }
#plHead { margin-top: 8px; }
#plTitle { display: block; width: 100%; box-sizing: border-box; padding: 3px 0; border: 0; border-bottom: 1px solid transparent; border-radius: 0; background: none; color: var(--ink); font: 600 14px/1.25 ui-sans-serif, system-ui, sans-serif; outline: none; text-overflow: ellipsis; }
#plTitle:not([readonly]):hover, #plTitle:not([readonly]):focus { border-bottom-color: var(--line); }
#plRole { margin-top: 2px; }
#flDelay { margin-top: 6px; font-size: 11.5px; line-height: 1.45; color: var(--mid); } #flDelay div + div { margin-top: 3px; } #flDelay b { color: var(--stop); font-weight: 600; }
#flAlert { margin-top: 7px; font-size: 11px; line-height: 1.45; color: var(--mid); }
#flBell.on { color: var(--go) !important; }
#flAct { flex-wrap: wrap; }
#shBox { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--faint); font-size: 11.5px; line-height: 1.45; color: var(--mid); }
#shBox p { margin: 8px 0 0; }
#shBox .seg { display: inline-flex; gap: 2px; margin-top: 8px; padding: 2px; border-radius: 12px; background: var(--faint); }
#shBox .seg button { padding: 3px 10px; border-radius: 10px; font-size: 11px; font-weight: 600; color: var(--mid); } #shBox .seg button.on { background: #fff; color: var(--ink); box-shadow: 0 1px 2px rgba(20,24,30,.12); }
#shBox .two { display: flex; gap: 7px; margin-top: 10px; } #shBox .two .ink { margin-top: 0; flex: 1; text-align: center; } #shBox .two .ink.alt { background: none; color: var(--ink); box-shadow: inset 0 0 0 1px var(--line); }
:is(#shBox, #grpBox) .ink { display: inline-block; margin-top: 10px; padding: 6px 14px; border-radius: 14px; background: var(--ink); color: #fff; font-weight: 600; } :is(#shBox, #grpBox) .ink[disabled] { opacity: .5; pointer-events: none; }
:is(#shBox, #grpBox) .lnk { color: var(--ink); text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 3px; }
.shUrl { display: flex; align-items: center; gap: 5px; margin-top: 8px; padding: 5px 5px 5px 10px; border-radius: 11px; background: var(--faint); }
.shUrl span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink); font-size: 11px; user-select: all; -webkit-user-select: all; }
.shUrl button { flex: none; padding: 4px 10px; border-radius: 10px; background: var(--ink); color: #fff; font-size: 11px; font-weight: 600; } .shUrl button.alt { background: none; color: var(--ink); box-shadow: inset 0 0 0 1px var(--line); }
.shName { display: flex; align-items: center; margin-top: 12px; padding: 0 12px; border-radius: 14px; background: var(--faint); font-size: 13.5px; } .shName label { flex: none; color: var(--muted); } @media (max-width: 350px) { .shName label { font-size: 12.5px; } } .shName input { flex: 1; min-width: 0; padding: 10px 0; border: 0; background: none; color: var(--ink); font: 600 13.5px/1.3 ui-sans-serif, system-ui, sans-serif; outline: none; } .shName input::placeholder { color: var(--muted); font-weight: 400; } .shName:focus-within { box-shadow: inset 0 0 0 1.5px var(--ink); }
#shBox #shHint { margin: 7px 2px 0; min-height: 17px; } #shHint.no { color: var(--stop); } #shHint button { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--line); } #shBox.busy .two { opacity: .5; pointer-events: none; }
.shMore { list-style: none; margin: 10px 0 0; padding: 0; } .shMore li + li { border-top: 1px solid var(--faint); } .shMore button { display: block; width: 100%; padding: 8px 2px; text-align: left; } .shMore b { display: block; color: var(--ink); font-weight: 600; } .shMore small { font-size: 11.5px; color: var(--muted); }
#flight.mk :is(#flOut, #flLog) { display: none; }
body.fv #flight.sh.gt:not(.more) :is(.flHead, #flStatus) { display: none; }
body.fv #flight.sh:not(.more) :is(#flLine, #flFacts, #flRide, #flDelay, #flAlert) { display: none; }
.shRow { display: flex; align-items: flex-start; gap: 10px; margin-top: 11px; } .shRow > div { flex: 1; min-width: 0; } .shRow b { display: block; color: var(--ink); font-weight: 600; } .shRow small { display: block; font-size: 10.5px; color: var(--muted); }
.shSw { flex: none; position: relative; width: 30px; height: 18px; margin-top: 1px; border-radius: 9px; background: var(--line); transition: background .15s ease; }
.shSw::after { content: ''; position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(20,24,30,.25); transition: transform .2s var(--ease); }
.shSw[aria-checked="true"] { background: var(--go); } .shSw[aria-checked="true"]::after { transform: translateX(12px); }
.shFoot { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 12px; }
#shMsg { margin-top: 9px; color: var(--ink); overflow-wrap: anywhere; }
#plList { list-style: none; margin: 12px 0 0; padding: 9px 0 0; border-top: 1px solid var(--faint); display: grid; gap: 1px; }
#plList li { display: flex; align-items: center; gap: 4px; } #plList li.k { padding: 0 6px 4px; }
#plList .go { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 6px; padding: 4px 6px; border-radius: 7px; white-space: nowrap; overflow: hidden; color: var(--mid); font-size: 11.5px; } #plList .go:hover { background: var(--faint); }
#plList .go b { color: var(--ink); font-weight: 600; overflow: hidden; text-overflow: ellipsis; } #plList .go i { font-style: normal; margin-left: auto; padding-left: 6px; color: var(--muted); font-size: 10.5px; }
#plList .rm { flex: none; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 50%; color: var(--muted); opacity: .45; } #plList .rm:hover { opacity: 1; background: var(--faint); } #plList .rm svg { width: 8px; height: 8px; }
#flLog li.who { padding: 3px 0 1px 4px; } #flLog li.who button, #flLog li.who span, #flLog li.who input { font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
#flLog li.who button:hover { color: var(--ink); } #flLog li.who input { width: 150px; padding: 1px 0; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; background: none; outline: none; color: var(--ink); }
#grpBox { margin-top: 10px; font-size: 11.5px; line-height: 1.45; color: var(--mid); } #grpBox[hidden] { display: none; } #grpBox b.t { display: block; color: var(--ink); font: 600 14px/1.3 ui-sans-serif, system-ui, sans-serif; } #grpBox p { margin: 4px 0 0; }
#grpBox form { display: flex; gap: 7px; align-items: center; margin-top: 9px; } #grpBox input { flex: 1; min-width: 0; padding: 5px 0; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; background: none; color: var(--ink); font: 500 13px/1.2 ui-sans-serif, system-ui, sans-serif; outline: none; } #grpBox input:focus { border-bottom-color: var(--ink); } #grpBox .ink { flex: none; margin-top: 0; }
#grpBox ul { list-style: none; margin: 9px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 5px; } #grpBox li { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 12px; background: var(--faint); color: var(--ink); font-size: 11.5px; } #grpBox li::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--s); } #grpBox li i { font-style: normal; color: var(--muted); } #grpBox .row { display: flex; gap: 12px; align-items: center; margin-top: 10px; }
#plFollow { margin: 8px 0 6px; padding: 7px 14px; border-radius: 15px; background: var(--ink); color: #fff; font-size: 11.5px; font-weight: 600; } #plFollow[hidden] { display: none; }
body.fv #flight:not(.adding):not(.more):not(.sh) #grpBox.done { display: none; } body.plv #flAdd, body.plv #flGroup, #flGroup[hidden] { display: none; } body.fv #flight.join { max-height: min(60dvh, 480px); } #grpBox + * { clear: both; } body.fv #grpBox { margin-bottom: 12px; }
body.plv #flForm, body.plv .flUp, body.plv #flDays, body.plv #flLog .rm { display: none !important; } body.plv #flDay { pointer-events: none; } body.plv #flDay::after { display: none; } body.plv #flLog .dot { pointer-events: none; }
@media (pointer: coarse) { #plTitle, #grpBox input, #flLog li.who input { font-size: 16px !important; } #grpBox .ink { padding: 9px 15px; border-radius: 18px; } #grpBox .lnk { padding: 7px 0; } #plFollow { padding: 10px 16px; border-radius: 18px; }
  .shName, .shName input { font-size: 16px; } .shName input { padding: 12px 0; } #shHint button { padding: 6px 4px; margin: -6px 0; } #shBox .seg { border-radius: 17px; } #shBox .seg button { padding: 8px 13px; border-radius: 15px; } .shUrl { border-radius: 17px; } .shUrl button { padding: 8px 13px; border-radius: 14px; } #shBox .ink { padding: 9px 16px; border-radius: 18px; }
  .shSw::before { content: ''; position: absolute; inset: -12px -8px; } .shFoot { gap: 4px 14px; } .shFoot button, #shBox .lnk { padding: 7px 0; } #plList .go { padding: 9px 6px; } #plList .rm { width: 32px; height: 32px; } #flLog li.who button { padding: 7px 0; } }
@media (max-width: 640px) { body.fv #flight.sh { max-height: 62vh; max-height: 62dvh; } body.fv #plHead { margin-top: 0; margin-bottom: 8px; } }
`;

export default function init(G) {
  const { $, esc, store, LOG, JR, FV, SH, OWN, flOpen, flToggle, entryResolve, logLoad, logRender, spacedCode, fmtSpan, offMin } = G;
  const X = '<svg width="10" height="10" viewBox="0 0 10 10"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  const jget = (k, d) => { try { const v = JSON.parse(store.get(k) || 'null'); return v && typeof v === 'object' ? v : d; } catch { return d; } };
  const TOKEN = /^[A-Za-z0-9_-]{16,40}$/;

  // ---- what is on the page for this: made here, so the page itself stays as it was
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const mk = (tag, id, html = '') => { const el = document.createElement(tag); el.id = id; el.innerHTML = html; return el; };
  const panel = $('flight'), out = $('flOut'), act = $('flAct');
  const head = mk('div', 'plHead', '<input id="plTitle" maxlength="60" spellcheck="false" autocomplete="off" aria-label="Name of this plan"><div id="plRole" class="quiet"></div><button type="button" id="plFollow" hidden>Tell me when it takes off and lands</button>'); head.hidden = true;
  panel.insertBefore(head, $('flForm'));
  const delay = mk('div', 'flDelay'); delay.setAttribute('aria-live', 'polite'); $('flStatus').after(delay);
  const bell = mk('button', 'flBell', 'alerts'); bell.type = 'button'; bell.title = 'Be told when this flight is held up, takes off and is about to land'; $('flShare').after(bell);
  const alertMsg = mk('div', 'flAlert'); alertMsg.setAttribute('aria-live', 'polite'); act.after(alertMsg);
  const box = mk('div', 'shBox'); box.hidden = true; alertMsg.after(box);
  const grp = mk('div', 'grpBox'); grp.hidden = true; $('flNote').before(grp);
  const plist = mk('ul', 'plList'); plist.hidden = true; plist.setAttribute('aria-label', 'Live links'); panel.appendChild(plist);
  const kEl = panel.querySelector(':scope > .k'), K_TEXT = kEl ? kEl.textContent : '';

  // ---- the plans this browser knows: for each, the strongest link it holds
  const mine = () => jget(KEY, {});
  function keepRec(id, rec) { const m = mine(); if (rec) m[id] = { ...(m[id] && m[id].me != null ? { me: m[id].me } : {}), ...rec }; else delete m[id]; const ids = Object.keys(m).sort((a, b) => (m[b].at || 0) - (m[a].at || 0)); for (const x of ids.slice(40)) if (m[x].role !== 'o') delete m[x]; store.set(KEY, JSON.stringify(m)); }
  function forget(token) { const m = mine(); for (const [id, r] of Object.entries(m)) if (r.k === token || r.view === token) keepRec(id, null); }

  // ---- the plan that is open
  const P = { on: false, id: '', v: 0, role: '', k: '', title: '', grp: false, me: null, names: [], fl: [], acc: {}, links: {}, miss: 0, sending: false, again: false, ask: '', which: 'one', open: false };
  const ENT = new Map(); // one resolved entry per flight, kept across refreshes so the map keeps what it has drawn
  const fkey = (q) => `${q.code}|${q.date}|${q.o || ''}|${q.d || ''}|${q.t | 0}`, key3 = (q) => `${q.code}|${q.date}|${q.t | 0}`;
  const canEdit = () => P.role === 'o' || P.role === 'e';
  const viewUrl = () => `${location.origin}/t/${P.links.view || ''}`;
  let applying = false, msgT = 0, syncT = 0;

  async function api(k, body) {
    try { const r = await fetch('/api/plan' + (k ? '?k=' + encodeURIComponent(k) : ''), body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); let j = null; try { j = await r.json(); } catch { /* not ours */ } return { s: r.status, j: j || {} }; } catch { return { s: 0, j: {} }; }
  }
  function take(j, k) {
    const pl = j.plan, L = j.links || {};
    Object.assign(P, { on: true, id: pl.id, v: pl.v, role: j.role, title: pl.title || '', grp: !!pl.grp, names: Array.isArray(pl.names) ? pl.names : [], fl: Array.isArray(pl.fl) ? pl.fl : [], acc: pl.acc || {}, links: L, miss: 0 });
    P.k = j.role === 'o' && L.own ? L.own : j.role === 'e' && L.edit ? L.edit : k; // a reset hands the owner a new link; a link that was only switched off is kept for when it is back
    const first = P.fl[0]; keepRec(P.id, { k: P.k, role: RANK[j.role] ? j.role : 'v', view: L.view || '', title: P.title, n: P.fl.length, f: first ? `${first.code} ${first.date}` : '', at: Date.now(), ...(j.me != null ? { me: j.me } : {}) });
    const rec = mine()[P.id]; P.me = rec && rec.me != null && P.names[rec.me] ? rec.me : null;
  }
  // the link in the address may be weaker than one this browser already holds for the same plan
  async function fetchBest(token) {
    const m = mine(), known = Object.values(m).find((r) => r.view === token && r.k && r.k !== token);
    if (known) { const r = await api(known.k); if (r.s === 200 && r.j.plan) return { ...r, k: known.k }; }
    const r = await api(token);
    if (r.s === 200 && r.j.plan) { const old = m[r.j.plan.id]; if (old && old.k && old.k !== token && (RANK[old.role] | 0) > (RANK[r.j.role] | 0)) { const r2 = await api(old.k); if (r2.s === 200 && r2.j.plan && (RANK[r2.j.role] | 0) >= (RANK[r.j.role] | 0)) return { ...r2, k: old.k }; } }
    return { ...r, k: token };
  }
  async function listFrom(fl) {
    const list = [];
    for (const q of fl) { const key = fkey(q); let e = ENT.get(key); if (!e) { e = await entryResolve({ code: q.code, date: q.date, o: q.o, d: q.d, src: 'shared', t: q.t | 0 }); if (!e || e.net) continue; ENT.set(key, e); } e.t = q.t | 0; list.push(e); }
    return list;
  }
  async function refill() { const list = await listFrom(P.fl); if (!P.on) return; applying = true; LOG.list = list; LOG.shared = true; LOG.ver++; applying = false; logRender(); }
  const focusIn = (list) => (JR.on && JR.f ? list.find((e) => e.code === JR.f.code && e.date === JR.date && (e.t | 0) === (JR.t | 0)) : null);
  // which flight to open first: one in the air, else the next to leave, else the last one
  function pick() { const now = Date.now(), L = LOG.list.filter((e) => e.plan).sort((a, b) => a.plan.t0 - b.plan.t0); return L.find((e) => now >= e.plan.t0 && now <= e.plan.t1) || L.find((e) => e.plan.t0 > now) || L[L.length - 1] || LOG.list[0] || null; }
  const openEntry = (e, fast) => { $('flCode').value = e.code; return flOpen(e.code, e.date, e.o ? { o: e.o, d: e.d, src: 'shared' } : null, { t: e.t, keep: false, fast }); };
  function classes() { document.body.classList.toggle('pl', P.on); document.body.classList.toggle('plv', P.on && !canEdit()); panel.classList.toggle('sh', P.open); panel.classList.toggle('gt', P.on && !!P.grp); }
  function drawHead() {
    head.hidden = !P.on; if (kEl) kEl.textContent = P.on ? (P.grp ? 'Group trip' : 'Shared plan') : K_TEXT; drawGroup(); if (!P.on) return;
    const t = $('plTitle'); if (document.activeElement !== t) t.value = P.title; t.readOnly = !canEdit(); t.placeholder = canEdit() ? 'Name this plan' : P.fl.length > 1 ? 'A shared trip' : 'A shared flight';
    const who = P.role === 'o' ? 'You own this' : P.role === 'e' ? 'You can edit' : 'View only', how = P.acc.pub ? 'public' : P.acc.view ? 'anyone with the link can view' : 'link switched off';
    $('plRole').textContent = P.grp ? `${P.names.filter(Boolean).length || 'No'} ${P.names.filter(Boolean).length === 1 ? 'person' : 'people'}, ${P.fl.length} ${P.fl.length === 1 ? 'flight' : 'flights'}, ${how}` : `${who}, ${how}`; drawFollow();
  }
  // someone following: one plain button for what they came for
  function drawFollow() { const b = $('plFollow'); if (!b) return; b.hidden = !(P.on && P.role === 'v' && LOG.list.some((e) => e.plan && e.plan.t1 > Date.now()) && !watching()); const t = P.fl.length > 1 ? 'Tell me when they take off and land' : 'Tell me when it takes off and lands'; if (b.textContent !== t) b.textContent = t; }

  // ---- a group trip: one link, everyone adds their own flight under their own name, all of them on one map
  const DOT = ['#ff5530', '#2f80ed', '#17a673', '#8b5cf6', '#f2a20c', '#0ea5b7', '#d9488b', '#6b7280'];
  const G2 = { making: false, busy: false, msg: '' };
  function drawGroup() {
    const show = G2.making && !P.on || P.on && P.grp; grp.hidden = !show; panel.classList.toggle('mk', G2.making && !P.on); $('flGroup').hidden = P.on && P.grp; const act = document.activeElement; if (show && act && grp.contains(act) && act.tagName === 'INPUT') return; if (!show) { grp.innerHTML = ''; return; }
    grp.classList.toggle('done', P.on && (P.me != null || !canEdit())); panel.classList.toggle('join', P.on && P.me == null && canEdit()); let h = '';
    if (!P.on) h = `<b class="t">Start a group trip</b><p>One link for everyone. Each person adds their own flight, and you all see each other on one live map.${JR.on && JR.f && JR.e ? ` ${esc(spacedCode(JR.e.code))} goes on it first.` : ''}</p><form data-f="make"><input name="title" maxlength="60" placeholder="Trip name, like Lisbon in May" aria-label="Trip name" autocomplete="off"></form><form data-f="make"><input name="who" maxlength="24" placeholder="Your name" aria-label="Your name" autocomplete="given-name"><button type="submit" class="ink">Create</button></form>`;
    else {
      if (P.me == null && canEdit()) h += `<b class="t">Join ${esc(P.title || 'this trip')}</b><p>Add your name, then your flight.</p><form data-f="join"><input name="who" maxlength="24" placeholder="Your name" aria-label="Your name" autocomplete="given-name"><button type="submit" class="ink">Join</button></form>`;
      else if (canEdit() && !P.fl.some((q) => (q.t | 0) === P.me)) h += `<p><b style="color:var(--ink)">You are in, ${esc(P.names[P.me])}.</b> Now add your flight: the number, the two cities, or your boarding pass.</p>`;
      const n = P.me == null && P.role === 'e' ? [] : P.names.map((x, t) => [x, t, P.fl.filter((q) => (q.t | 0) === t)]).filter(([x, , f]) => x || f.length); if (n.length) h += `<ul>${n.map(([x, t, f]) => `<li style="--s:${G.threadColor ? G.threadColor(t) : DOT[t]}">${esc(x || 'Traveller ' + (t + 1))} <i>${f.length ? esc(f.slice(0, 2).map((q) => spacedCode(q.code)).join(', ')) + (f.length > 2 ? ` +${f.length - 2}` : '') : 'no flight yet'}</i></li>`).join('')}</ul>`;
    }
    h += `<p id="grpMsg" aria-live="polite">${esc(G2.msg)}</p>`; if (grp.dataset.h !== h || !grp.innerHTML) { grp.dataset.h = h; grp.innerHTML = h; }
  }
  const gsay = (t) => { G2.msg = t || ''; const el = $('grpMsg'); if (el) el.textContent = G2.msg; if (t) setTimeout(() => { if (G2.msg === t) { G2.msg = ''; const e2 = $('grpMsg'); if (e2) e2.textContent = ''; } }, 8000); };
  const inviteUrl = () => `${location.origin}/t/${P.links.edit}`;
  const joinAs = async (name) => { const r = await post([{ op: 'join', name }]); if (r.j.error === 'crowded') gsay('This trip already has eight people, which is the most it can hold.'); return r.s === 200 && r.j.plan; };
  SH.me = () => (P.on && P.me != null ? P.me : 0);
  SH.group = () => { G2.making = !G2.making; if (document.activeElement) document.activeElement.blur(); drawGroup(); if (G2.making) { const i = grp.querySelector('input'); if (i) i.focus(); } };
  $('flightX').addEventListener('click', (e) => { if (G2.making && !P.on) { e.stopImmediatePropagation(); SH.group(); } }, true); // the cross leaves the form, not the flight under it
  $('flGroup').addEventListener('click', () => { if (P.on && P.grp) { P.open = false; drawSheet(); } else SH.group(); });
  grp.addEventListener('keydown', (e) => e.stopPropagation());
  grp.addEventListener('submit', async (e) => {
    e.preventDefault(); if (G2.busy) return; const who = (grp.querySelector('[name="who"]') || {}).value || '', kind = e.target.dataset.f; if (!who.trim()) { gsay('Your name goes first, so people know which plane is yours.'); const i = grp.querySelector('[name="who"]'); if (i) i.focus(); return; }
    G2.busy = true; const title = ((grp.querySelector('[name="title"]') || {}).value || '').trim().slice(0, 60); if (document.activeElement) document.activeElement.blur();
    if (kind === 'make') {
      const seed = JR.on && JR.f && JR.e ? [JR.e] : [], fl = seed.map((x) => ({ code: x.code, date: x.date, o: x.o || '', d: x.d || '', t: 0 }));
      const r = await api('', { title, group: true, names: [who.trim().slice(0, 24)], fl });
      if (r.s !== 200 || !r.j.plan) gsay(r.s === 429 ? 'That is a lot of trips in one hour. Try again later.' : r.s === 503 ? 'Group trips are not switched on here yet.' : 'Could not start the trip just now. Try again in a moment.');
      else { G2.making = false; ENT.clear(); for (const x of seed) { x.t = 0; ENT.set(fkey({ code: x.code, date: x.date, o: x.o, d: x.d, t: 0 }), x); } take({ ...r.j, me: 0 }, r.j.links.own); $('flCode').value = ''; await refill(); classes(); drawHead(); SH.url(); drawList(); drawBell(); P.open = true; P.more = false; classes(); drawSheet(); count('trip made', { flights: seed.length }); say('Your trip is ready. Send everyone the link.', true); }
    } else if (await joinAs(who.trim())) { count('trip joined'); drawHead(); if (!P.fl.some((q) => (q.t | 0) === P.me)) { panel.classList.add('adding'); $('flCode').value = ''; try { $('flCode').focus(); } catch { /* not shown */ } } logRender(); }
    G2.busy = false;
  });
  async function invite(send) { const u = inviteUrl();
    if (send && navigator.share) { try { await navigator.share({ title: P.title || 'Our trip', text: `Add your flight to ${P.title || 'our trip'}, and see everyone on one live map`, url: u }); sent('trip', 'sent'); return; } catch (err) { if (err && err.name === 'AbortError') return; } }
    const ok = await copy(u); sent('trip', ok ? 'copied' : 'shown'); say(ok ? 'Link copied.' : u, true); }
  $('plFollow').addEventListener('click', () => bell.click());
  function say(t, keep) { const el = $('shMsg'); if (!el) return; el.textContent = t || ''; clearTimeout(msgT); if (t && !keep) msgT = setTimeout(() => { if (el.textContent === t) el.textContent = ''; }, 7000); }
  const note = (t) => { $('flNote').textContent = t; };

  async function openPlan(token) {
    flToggle(true, true);
    const r = await fetchBest(token);
    if (r.s !== 200 || !r.j.plan) { if (r.s === 404) forget(token); note(r.s === 404 ? 'This link is no longer shared. Ask whoever sent it for a new one.' : 'Could not open this link just now. Try again in a moment.'); drawList(); return false; }
    take(r.j, r.k); P.open = false; P.ask = ''; await refill(); classes(); drawHead(); drawSheet(); drawList(); SH.url();
    const e = pick(); if (e) { FV.frameAll = LOG.list.length > 1; await openEntry(e, true); }
    drawDelay(); drawBell(); return true;
  }
  // leaving: the page goes back to the flights kept on this device (the caller reloads them)
  function teardown() { G2.making = false; if (!P.on) { drawGroup(); return false; } P.on = false; P.grp = false; P.me = null; P.open = false; P.ask = ''; clearTimeout(syncT); ENT.clear(); classes(); drawHead(); drawSheet(); drawList(); return true; }
  async function lost(text) { const k = P.k; if (!teardown()) return; forget(k); try { history.replaceState(null, '', '/'); } catch { /* an odd address */ } await logLoad().catch(() => {}); if (JR.on) G.flUrl(); note(text); drawList(); drawBell(); }

  // ---- changes made here go to the server; a viewer's are put back
  async function post(ops) {
    P.sending = true; const k = P.k; let r = await api(k, { ops }); for (let i = 0; i < 3 && r.s === 409; i++) { await new Promise((ok) => setTimeout(ok, 200 + i * 300)); r = await api(k, { ops }); } // two people changing it at once: try again
    P.sending = false; if (!P.on || P.k !== k) return r;
    if (r.s === 200 && r.j.gone) { await lost('The plan is deleted. Its links no longer open anything.'); return r; }
    if (r.s === 200 && r.j.plan) { take(r.j, k); classes(); drawHead(); drawSheet(); SH.url(); }
    else if (r.s === 404) await lost('This link is no longer shared.');
    else if (r.s === 403) { say('You can no longer change this plan.'); await poll(true); await refill(); }
    else if (r.j.error === 'full') { say('A plan holds up to 60 flights.'); await refill(); }
    else say(r.s === 429 ? 'Too many changes at once. Try again in a little while.' : 'Could not save that just now. Try again in a moment.');
    if (P.again) { P.again = false; queueSync(); }
    return r;
  }
  function queueSync() { clearTimeout(syncT); syncT = setTimeout(sync, 250); }
  async function sync() {
    if (!P.on) return; if (P.sending) { P.again = true; return; }
    const S = new Map(P.fl.map((q) => [key3(q), q])), L = new Map(LOG.list.filter((e) => e && e.code).map((e) => [key3(e), e])), ops = [];
    for (const [k, q] of S) if (!L.has(k)) ops.push({ op: 'del', code: q.code, date: q.date, t: q.t | 0 });
    for (const [k, e] of L) { const s = S.get(k), od = !!(e.o && e.d && s && (s.o !== e.o || s.d !== e.d) && (s.o || !/^(schedule|guess|partner|shared)$/.test(e.src || '')));
      if (!s || od) { ops.push({ op: 'add', code: e.code, date: e.date, o: e.o || '', d: e.d || '', t: e.t | 0 }); ENT.set(fkey({ code: e.code, date: e.date, o: e.o, d: e.d, t: e.t }), e); } }
    if (!ops.length) return;
    if (!canEdit()) { await refill(); const f = focusIn(LOG.list); if (!f && LOG.list.length && JR.on) { /* the flight they looked up stays on screen; it is not part of the plan */ } note('This plan is view only, so nothing was changed.'); return; }
    const r = await post(ops);
    if (r.s === 200 && r.j.plan && P.on) { const want = new Set(P.fl.map(key3)); if (LOG.list.length !== P.fl.length || LOG.list.some((e) => !want.has(key3(e)))) await refill(); alertSync(); drawSheet(); }
  }
  SH.save = () => { if (!P.on) return false; if (!applying) queueSync(); return true; };
  SH.url = () => { if (!P.on || !P.links.view) return false; try { const p = '/t/' + P.links.view; if (location.pathname !== p || location.search) history.replaceState(null, '', p); sessionStorage.setItem('grounded.app', JSON.stringify({ p, q: 'plan=' + P.links.view })); } catch { /* an odd address, or no storage */ } return true; }; // (that address is a page of its own; loaded again in this tab, it comes back here)
  SH.close = () => { if (teardown()) { try { history.replaceState(null, '', '/'); } catch { /* an odd address */ } setTimeout(() => { drawList(); drawBell(); }, 0); } };
  SH.boot = () => { const k = new URLSearchParams(location.search).get('plan'), m = (k ? '/t/' + k : location.pathname).match(/^\/t\/([A-Za-z0-9_-]{16,40})$/); return m ? openPlan(m[1]) : Promise.resolve(false); };

  // ---- the plan as others change it: looked at again every half minute while the page is in view
  async function poll(force) {
    if (!P.on || P.sending || (document.hidden && !force)) return;
    const k = P.k, id = P.id, r = await api(k); if (!P.on || P.k !== k || P.id !== id || P.sending) return;
    if (r.s === 404) { if (++P.miss >= 2) await lost(P.role === 'o' ? 'This plan is gone.' : 'This link is no longer shared. Ask whoever sent it for a new one.'); return; }
    if (r.s !== 200 || !r.j.plan || r.j.plan.id !== id) return; P.miss = 0;
    if (r.j.plan.v < P.v || (r.j.plan.v === P.v && r.j.role === P.role)) return;
    const was = JSON.stringify(P.fl); take(r.j, k);
    if (JSON.stringify(P.fl) !== was) { await refill(); if (!P.on) return; if (JR.on && !focusIn(LOG.list)) { const e = pick(); if (e) openEntry(e, false); } alertSync(); }
    classes(); drawHead(); drawSheet(); SH.url(); logRender();
  }
  setInterval(() => poll(false), 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { poll(false); tickPing(); } });

  // ---- traveller names, as rows in the list of flights
  SH.who = (t) => { if (!P.on) return ''; const name = P.names[t] || '', many = new Set(P.fl.map((q) => q.t | 0)).size > 1;
    if (canEdit()) return name || many ? `<li class="who"><button type="button" data-a="who" data-t="${t}" title="Name this traveller">${esc(name || 'Traveller ' + (t + 1))}</button></li>` : '';
    return name ? `<li class="who"><span>${esc(name)}</span></li>` : ''; };
  $('flLog').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-a="who"]'); if (!b || !P.on || !canEdit()) return; const t = +b.dataset.t | 0, li = b.parentNode, inp = document.createElement('input');
    inp.maxLength = 24; inp.value = P.names[t] || ''; inp.placeholder = 'Traveller ' + (t + 1); inp.setAttribute('aria-label', 'Name of traveller ' + (t + 1)); li.replaceChild(inp, b); inp.focus();
    let done = false; const end = async (save) => { if (done) return; done = true; const v = inp.value.trim().slice(0, 24); $('flLog').dataset.h = ''; if (save && v !== (P.names[t] || '')) await post([{ op: 'name', t, name: v }]); logRender(); };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); }); inp.addEventListener('blur', () => end(true));
  });
  $('plTitle').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') e.target.value = P.title; e.target.blur(); } });
  $('plTitle').addEventListener('change', async (e) => { const v = e.target.value.trim().slice(0, 60); if (!P.on || !canEdit() || v === P.title) return; await post([{ op: 'title', title: v }]); });

  // ---- the share sheet
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* older browsers, or no permission */ }
    try { const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return !!ok; } catch { return false; }
  }
  const count = (n, p) => globalThis.tally?.(n, p), sent = (what, how) => count('shared', { what, how }); // (tally.js: what was passed on and how, never the link)
  const shortUrl = (u) => u.replace(/^https?:\/\//, '');
  const sw = (key, on, label) => `<button type="button" class="shSw" role="switch" data-a="acc" data-key="${key}" aria-checked="${on ? 'true' : 'false'}" aria-label="${label}"></button>`;
  // One field holds the end of the link: the flight's own address (its number and day), or the name of their page. It works as it stands; typed over, the
  // new name is taken with the tap that sends it. (me.js keeps the names and their keys, api/name.js says which are free)
  const N = { key: '', was: '', v: '', say: '', no: false, busy: false, n: 0, t: 0 }, plain = (v) => v.trim().toLowerCase().replace(/\s+/g, '-'), row = (a, b, c, x = '') => `<li><button type="button" data-a="${a}" ${x}><b>${b}</b><small>${c}</small></button></li>`;
  const rest = () => (P.which === 'me' ? (N.was ? 'It opens on the flight you are on. Anyone who knows it can look.' : 'One link to all your flights. It opens on the one you are on.') : G.flLink().name ? 'It ends a day after the flight. Your page keeps the flight.' : 'Type over it to call it anything you like.');
  function hint(t, no = false, html = '') { N.say = t ? esc(t) + html : ''; N.no = no; const el = $('shHint'); if (el) { el.innerHTML = N.say || rest(); el.classList.toggle('no', no); } }
  const tries = (r) => (r.try && r.try.length ? ` Free: ${r.try.map((n) => `<button type="button" data-a="try" data-n="${esc(n)}">${esc(n)}</button>`).join(' ')}` : '');
  function typed(v) { N.v = v; const n = ++N.n, w = plain(v); clearTimeout(N.t); if (v.trim() === N.was || w === N.was || w.length < 3) { hint(''); return; } N.t = setTimeout(async () => { const M = await OWN.load(), r = M && await M.free(v).catch(() => null); if (n !== N.n || !r || r.free == null) return; hint(r.free ? `${location.host}/${r.n} is free.` : r.say || '', !r.free, r.free ? '' : tries(r)); }, 260); }
  async function give(b) {
    if (N.busy) return; const send = !!b.dataset.send, w = plain(N.v), one = P.which !== 'me', L = G.flLink(), q = L.q, fresh = N.v.trim() !== N.was && w !== N.was; if (!w) { hint(one ? 'The link needs a name.' : 'Type the name you want.', true); const i = $('shIn'); if (i) i.focus(); return; }
    let ok, no; const text = new Promise((a, c) => { ok = a; no = c; }); text.catch(() => {}); const copying = send ? null : copySoon(text); let url = `${location.origin}/${N.was}`; N.busy = true; box.classList.add('busy'); clearTimeout(N.t); N.n++;
    if (fresh) { const M = await OWN.load(); if (M && !one) M.gather(); const r = M ? await (one ? M.link(N.v, q) : M.name(N.v)).catch(() => ({ say: 'That did not reach the server. Try again.' })) : { say: 'That did not reach the server. Try again.' }; if (r.error || !r.n) { no(new Error('taken')); N.busy = false; box.classList.remove('busy'); hint(r.say || 'That did not work. Try again.', true, tries(r)); return; } url = `${location.origin}/${r.n}`; N.key = ''; if (one) G.flUrl(); }
    N.busy = false; box.classList.remove('busy'); ok(url); if (fresh) drawSheet(); const title = one ? G.flTitle() : 'My flights';
    if (send) { try { await navigator.share({ title, url }); sent(one ? 'flight' : 'page', 'sent'); return; } catch (e) { if (e && e.name === 'AbortError') return; if (fresh) { hint('It is yours. Tap Share to send it.'); return; } } } // (some phones let a page open the share sheet only right after the tap)
    const ok2 = (await copying) || (await copy(url)); sent(one ? 'flight' : 'page', ok2 ? 'copied' : 'shown'); hint(ok2 ? 'Copied.' : url);
  }
  function drawSheet() {
    box.hidden = !P.open; panel.classList.toggle('sh', P.open); if (!P.open) { box.innerHTML = ''; return; }
    const keepMsg = $('shMsg') ? $('shMsg').textContent : '', typing = document.activeElement && document.activeElement.id === 'shIn'; let h = '';
    if (!P.on) {
      const one = P.which !== 'me', M = OWN.M, was = one ? G.flLink().path.slice(1) : M ? M.read().n : '', key = P.which + '|' + was; if (N.key !== key) Object.assign(N, { key, was, v: was, say: '', no: false }); const both = G.coarse && !!navigator.share;
      h += `<div class="seg" role="group" aria-label="What to share"><button type="button" data-a="which" data-w="one" class="${one ? 'on' : ''}" aria-pressed="${one}">This flight</button><button type="button" data-a="which" data-w="me" class="${one ? '' : 'on'}" aria-pressed="${!one}">My page</button></div>`;
      h += `<form class="shName"><label for="shIn">${esc(location.host)}/</label><input id="shIn" value="${esc(N.v)}" placeholder="yourname" maxlength="60" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" enterkeyhint="done"></form><p id="shHint" class="${N.no ? 'no' : ''}" role="status">${N.say || rest()}</p>`;
      h += `<div class="two">${both ? '<button type="button" class="ink" data-a="give" data-send="1">Share</button><button type="button" class="ink alt" data-a="give">Copy link</button>' : '<button type="button" class="ink" data-a="give">Copy link</button>'}</div>`;
      if (!one && was) h += `<p><a class="lnk" href="/${esc(was)}">Open my page</a></p>`;
      if (one) h += P.more ? `<ul class="shMore">${LOG.list.length > 1 ? row('make', `All ${LOG.list.length} flights`, 'One link to the whole list.', 'data-w="all"') : ''}${row('group', 'A group trip', 'Everyone adds their own flight to one map.')}${row('make', 'A private link', 'Nobody can guess it, and you can switch it off.', 'data-w="one"')}</ul>` : '<p><button type="button" class="lnk" data-a="more">More ways to share</button></p>';
    } else {
      const o = P.role === 'o', canSend = !!navigator.share, inv = P.grp && canEdit() && P.links.edit && P.acc.edit, lnk = (a, t, l = '') => `<button type="button" class="lnk" data-a="${a}"${l ? ` data-l="${l}"` : ''}>${t}</button>`;
      if (inv) h += `<div class="two"><button type="button" class="ink" data-a="invite">${canSend ? 'Invite people' : 'Copy the invite link'}</button>${canSend ? '<button type="button" class="ink alt" data-a="invcopy">Copy link</button>' : ''}</div><p>Whoever has this link can add their own flight.</p>`;
      else if (P.acc.view || o) h += `<div class="shUrl"><span>${esc(shortUrl(viewUrl()))}</span><button type="button" data-a="copy" data-l="view">Copy</button>${canSend ? '<button type="button" class="alt" data-a="send">Send</button>' : ''}</div>`;
      if (o && P.more) {
        h += `<div class="shRow"><div><b>Anyone with the link can view</b><small>They see the flights and cannot change them.</small></div>${sw('view', P.acc.view, 'Anyone with the link can view')}</div>`;
        h += `<div class="shRow"><div><b>Others can add flights</b><small>With a second link, for the people travelling with you.</small>${P.acc.edit ? lnk('copy', 'Copy the edit link', 'edit') : ''}</div>${sw('edit', P.acc.edit, 'Edit link')}</div>`;
        h += `<div class="shRow"><div><b>Public</b><small>Search engines may list the view link.</small></div>${sw('pub', P.acc.pub, 'Public')}</div>`;
        if (P.ask === 'reset') h += `<div class="shFoot"><span>Make new links? The old ones stop working.</span>${lnk('reset2', 'Make new links')}${lnk('cancel', 'Cancel')}</div>`;
        else if (P.ask === 'delete') h += `<div class="shFoot"><span>Delete this plan for everyone?</span>${lnk('delete2', 'Delete it')}${lnk('cancel', 'Cancel')}</div>`;
        else h += `<div class="shFoot">${lnk('reset', 'Reset links')}${lnk('copy', 'Copy owner link', 'own')}${lnk('delete', 'Delete plan')}</div>`;
        h += '<p class="quiet">The owner link opens this with full control on another device. Keep it to yourself.</p>';
      } else if (canEdit()) h += `<div class="shFoot">${inv ? (P.acc.view ? lnk('copy', 'Copy a link that only shows it', 'view') : '') : o ? '' : lnk('copy', 'Copy the edit link', 'edit')}${o ? lnk('more', 'Settings') : ''}</div>`;
      else h += '<p class="quiet">View only. Its owner decides who can open and change it.</p>';
    }
    h += '<div id="shMsg" aria-live="polite"></div>';
    box.innerHTML = h; if (keepMsg) $('shMsg').textContent = keepMsg; if (typing && $('shIn')) $('shIn').focus();
  }
  SH.sheet = () => { P.open = !P.open; if (P.open) count('panel opened', { panel: 'share' }); P.ask = ''; P.more = false; N.key = ''; if (P.open && !P.on) { P.which = 'one'; OWN.load().then((M) => { if (M && P.open && !P.on && !N.busy) { M.gather(); if (N.v === N.was) drawSheet(); } }); } drawSheet(); if (P.open) { say(''); try { box.scrollIntoView({ block: 'nearest' }); } catch { /* nothing to scroll */ } } };
  // the clipboard has to be asked for during the tap itself (Safari), before the link exists: it is handed a promise of the text
  function copySoon(p) { try { if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) return navigator.clipboard.write([new ClipboardItem({ 'text/plain': p.then((t) => new Blob([t], { type: 'text/plain' })) })]).then(() => true, () => false); } catch { /* an older browser */ } return Promise.resolve(false); }
  async function make(btn) {
    if (!JR.on || !JR.f) return; const send = false; for (const x of box.querySelectorAll('[data-a="make"]')) x.disabled = true; say('Making the link…', true);
    let given, refuse; const text = new Promise((ok, no) => { given = ok; refuse = no; }); text.catch(() => {}); const copying = send ? null : copySoon(text);
    const one = { code: JR.f.code, date: JR.date, o: JR.route && JR.route.o ? JR.route.o.code : '', d: JR.route && JR.route.d ? JR.route.d.code : '', t: JR.t | 0 };
    const all = LOG.list.map((e) => ({ code: e.code, date: e.date, o: e.o || '', d: e.d || '', t: e.t | 0 })), many = btn && btn.dataset.w === 'all', fl = many && all.length > 1 ? all : [one];
    const seed = many && all.length > 1 ? LOG.list.slice() : JR.e ? [JR.e] : [];
    const r = await api('', { title: '', fl });
    if (r.s !== 200 || !r.j.plan) { refuse(new Error('no link')); for (const x of box.querySelectorAll('[data-a="make"]')) x.disabled = false; say(r.s === 429 ? 'That is a lot of links in one hour. Try again later.' : r.s === 503 ? 'Live links are not switched on here yet.' : 'Could not make the link just now. Try again in a moment.'); return; }
    ENT.clear(); for (const e of seed) ENT.set(fkey({ code: e.code, date: e.date, o: e.o, d: e.d, t: e.t }), e);
    take(r.j, r.j.links.own); await refill(); classes(); drawHead(); SH.url(); drawList();
    P.more = false; given(viewUrl()); drawSheet(); drawBell(); count('live link made', { flights: fl.length });
    if (send) { const how = await sendLink(); say(how === 'sent' ? 'Sent. You can change who sees it here any time.' : how === 'stopped' ? 'Your live link is ready. Tap send whenever you like.' : 'Your live link is ready. Tap send.', true); return; }
    const ok = (await copying) || (await copy(viewUrl())); sent('live link', ok ? 'copied' : 'shown'); say(ok ? 'Link copied.' : 'Your link is ready. Copy it above.', true);
  }
  async function sendLink() { const n = P.fl.length, f = P.fl[0], title = P.title || (n > 1 ? `${n} flights` : f ? spacedCode(f.code) : 'A flight'); try { await navigator.share({ title, text: `Follow ${title} live on Grounded`, url: viewUrl() }); sent('live link', 'sent'); return 'sent'; } catch (e) { return e && e.name === 'AbortError' ? 'stopped' : 'blocked'; } }
  box.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'which') { P.which = b.dataset.w === 'me' ? 'me' : 'one'; drawSheet(); return; }
    if (a === 'give') return give(b); if (a === 'more') { P.more = true; drawSheet(); try { box.scrollIntoView({ block: 'end', behavior: 'smooth' }); } catch { /* an old browser */ } return; }
    if (a === 'try') { const i = $('shIn'); if (i) { i.value = b.dataset.n; typed(b.dataset.n); } return; }
    if (a === 'make') return make(b);
    if (a === 'group') { P.open = false; drawSheet(); G2.making = false; SH.group(); return; }
    if (!P.on) return;
    if (a === 'copy') { const l = b.dataset.l, u = `${location.origin}/t/${P.links[l] || ''}`; if (!P.links[l]) return; const ok = await copy(u); sent(l === 'own' ? 'owner link' : l === 'edit' ? 'edit link' : 'live link', ok ? 'copied' : 'shown');
      say(ok ? (l === 'own' ? 'Owner link copied. Keep it to yourself.' : l === 'edit' ? 'Edit link copied. Whoever has it can change the plan.' : P.acc.view ? 'Link copied.' : 'Link copied. It will not open until you switch viewing on.') : u, !ok); return; }
    if (a === 'send') { await sendLink(); return; } if (a === 'invite' || a === 'invcopy') return invite(a === 'invite');
    if (P.role !== 'o') return;
    if (a === 'acc') { const key = b.dataset.key, on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', on ? 'true' : 'false'); const r = await post([{ op: 'access', [key]: on }]);
      if (r.s === 200 && r.j.plan) count('link access changed', { who: key === 'pub' ? 'public' : key === 'edit' ? 'others can add' : 'others can look', on });
      if (r.s === 200 && r.j.plan) say(key === 'pub' ? (on ? 'Public. Search engines may list the link.' : 'No longer public.') : key === 'edit' ? (on ? 'The edit link works now. Copy it for the people planning with you.' : 'The edit link is off.') : on ? 'Anyone with the link can view.' : 'The link is off. Only you can open this plan.'); return; }
    if (a === 'reset' || a === 'delete') { P.ask = a; drawSheet(); return; }
    if (a === 'cancel') { P.ask = ''; drawSheet(); return; }
    if (a === 'reset2') { P.ask = ''; const r = await post([{ op: 'reset' }]); if (r.s === 200 && r.j.plan) { drawSheet(); count('link reset'); say('New links made. The old ones no longer work.'); alertSync(); } return; }
    if (a === 'delete2') { P.ask = ''; const r = await post([{ op: 'delete' }]); if (r.s === 200) count('link deleted'); }
  });

  box.addEventListener('input', (e) => { if (e.target.id === 'shIn') typed(e.target.value); }); box.addEventListener('keydown', (e) => e.stopPropagation()); box.addEventListener('submit', (e) => { e.preventDefault(); const b = box.querySelector('[data-a="give"]'); if (b) b.click(); });

  // ---- the plans this browser knows, listed when none is open
  function drawList() {
    const m = mine(), ids = Object.keys(m).sort((a, b) => (m[b].at || 0) - (m[a].at || 0)).slice(0, 12), show = !P.on && ids.length > 0; plist.hidden = !show; if (!show) { plist.innerHTML = ''; return; }
    plist.innerHTML = '<li class="k">Live links</li>' + ids.map((id) => { const r = m[id], f = String(r.f || '').split(' '), name = r.title || (!r.n ? 'A group trip' : r.n > 1 ? `${r.n} flights` : f[0] ? spacedCode(f[0]) : 'A flight');
      return `<li><button type="button" class="go" data-a="plan" data-id="${esc(id)}"><b>${esc(name)}</b><i>${r.role === 'o' ? 'yours' : r.role === 'e' ? 'can edit' : 'view'}</i></button>${r.role === 'o' ? '' : `<button type="button" class="rm" data-a="drop" data-id="${esc(id)}" aria-label="Remove ${esc(name)} from this device">${X}</button>`}</li>`; }).join('');
  }
  plist.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-a]'); if (!b) return; const m = mine(), r = m[b.dataset.id]; if (!r) return;
    if (b.dataset.a === 'drop') { keepRec(b.dataset.id, null); drawList(); return; }
    const token = r.view || r.k; if (TOKEN.test(token || '')) openPlan(token);
  });

  // ---- running late: against its usual time once it is seen flying, and what the FAA says about its two airports
  const FAA = { t: 0, ap: {}, busy: false };
  async function faa() { if (FAA.busy || Date.now() - FAA.t < 120000) return; FAA.busy = true; try { const r = await fetch('/api/alerts?do=delays'); const j = r.ok ? await r.json() : null; if (j && j.ap) { FAA.ap = j.ap; } } catch { /* next time */ } FAA.t = Date.now(); FAA.busy = false; drawDelay(); }
  function drawDelay() {
    let h = '';
    if (JR.on && JR.route && JR.pts && JR.route.o && JR.route.d) {
      const now = Date.now(), r = JR.route, sch = !!(r.tods && r.tods.length), flying = !!JR.live && now - JR.seenAt < 5 * 60000, min = Math.round(Math.abs(JR.delay) / 60000);
      if (flying && sch && min >= 10) h += `<div><b>${JR.delay > 0 ? 'Running late' : 'Running early'}</b>: about ${esc(fmtSpan(Math.abs(JR.delay)))} ${JR.delay > 0 ? 'behind' : 'ahead of'} its usual time</div>`;
      if ((JR.noTime ? Math.abs(Date.parse(JR.date + 'T12:00:00') - now) < 18 * 3600000 : now > JR.t0 - 6 * 3600000 && now < JR.t1) && !JR.gone) { faa();
        const seen = new Set(), put = (ap, kinds) => { for (const it of FAA.ap[ap] || []) if (kinds.includes(it.k) && !seen.has(it.text)) { seen.add(it.text); h += `<div><b>${esc(it.title)}</b>: ${esc(it.text)} <span class="quiet">FAA</span></div>`; } };
        if (!flying) put(r.o.code, ['dep']); put(r.d.code, flying ? ['arr'] : ['stop', 'gdp', 'arr']); }
    }
    if (delay.dataset.h !== h) { delay.dataset.h = h; delay.innerHTML = h; }
  }
  setInterval(drawDelay, 5000);

  // ---- alerts
  const AL = { ok: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, busy: false };
  const alerts = () => { const a = jget(AKEY, {}); return { fl: Array.isArray(a.fl) ? a.fl : [], pid: a.pid || '' }; };
  const watching = () => { const a = alerts(); return JR.on && JR.f ? a.fl.some((q) => q.code === JR.f.code && q.date === JR.date) : false; };
  const asWatch = (e) => { const p = e && e.plan, r = e && e.route; if (!p || !r || !r.o || !r.d || !e.f) return null;
    // a flight whose times are not known is watched across its whole day (5 AM at its origin, for 18 hours), with no usual time to be late against
    const nt = !!p.noTime, d0 = nt ? Date.parse(e.date + 'T05:00:00Z') - offMin(r.o, Date.parse(e.date + 'T12:00:00Z')) * 60000 : p.t0, d1 = nt ? d0 + 18 * 3600000 : p.t1; if (d1 < Date.now() - 2 * 3600000) return null;
    const w = { code: e.code, date: e.date, o: r.o.code, d: r.d.code, t0: d0, t1: d1, zd: offMin(r.d, d1), sch: !nt && !!(r.tods && r.tods.length) }; if (e.f.as) w.as = e.f.as; return w; };
  const wanted = () => (P.on ? LOG.list : JR.on && JR.e ? [JR.e] : []).map(asWatch).filter(Boolean);
  const b64 = (s) => { const p = s.replace(/-/g, '+').replace(/_/g, '/'), raw = atob(p + '==='.slice((p.length + 3) % 4)); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
  // on a phone the card is short and this line sits under its buttons, so it is brought into view when it speaks
  const tell = (t) => { alertMsg.textContent = t || ''; if (t) requestAnimationFrame(() => { try { alertMsg.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch { /* an old browser */ } }); };
  function drawBell() { const on = watching(); bell.classList.toggle('on', on); bell.textContent = on ? 'alerts on' : 'alerts'; bell.setAttribute('aria-pressed', on ? 'true' : 'false'); drawFollow(); }
  async function subscription(ask) {
    const reg = await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription(); if (sub || !ask) return sub;
    const r = await fetch('/api/alerts?do=key'), j = r.ok ? await r.json() : null; if (!j || !j.key) throw new Error('key');
    return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(j.key) });
  }
  async function alertPost(sub, add, del, hello) {
    const body = { sub: sub.toJSON(), add, del, hello }; if (P.on && P.acc.view && P.links.view) body.k = P.links.view;
    const r = await fetch('/api/alerts?do=sub', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({}));
    if (r.ok && Array.isArray(j.fl)) store.set(AKEY, JSON.stringify({ fl: j.fl, pid: P.on ? P.id : alerts().pid }));
    return r.ok && j.ok;
  }
  // a plan with alerts on: flights added to it are watched too, flights taken out are dropped
  async function alertSync() {
    const a = alerts(); if (!AL.ok || !P.on || a.pid !== P.id || !a.fl.length || Notification.permission !== 'granted') return;
    try { const sub = await subscription(false); if (!sub) return; const add = wanted(), keep = new Set(P.fl.map((q) => q.code + '|' + q.date)), del = a.fl.filter((q) => !keep.has(q.code + '|' + q.date)); await alertPost(sub, add, del, false); drawBell(); } catch { /* next change */ }
  }
  bell.addEventListener('click', async () => {
    if (AL.busy || !JR.on) return;
    const no = (why) => count('alerts refused', { why }); if (!AL.ok) { const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), home = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
      no(ios && !home ? 'needs the home screen' : 'browser cannot'); tell(ios && !home ? 'On an iPhone, alerts come from the Home Screen app. Tap Share, then Add to Home Screen. It opens on this flight: tap alerts there.' : 'This browser cannot show alerts.'); return; }
    if (Notification.permission === 'denied') { no('blocked'); tell('Alerts are blocked for this site in your browser settings.'); return; }
    AL.busy = true;
    try {
      if (watching()) { const sub = await subscription(false), a = alerts(), del = P.on && a.pid === P.id ? a.fl.slice() : [{ code: JR.f.code, date: JR.date }];
        if (sub) await alertPost(sub, [], del, false); else store.set(AKEY, JSON.stringify({ fl: [], pid: '' })); count('alerts off'); tell('Alerts are off.'); }
      else {
        const add = wanted(); if (!add.length) { no(JR.route && JR.pts ? 'has landed' : 'no route'); tell(JR.route && JR.pts ? 'This flight has already landed.' : 'Alerts need the route. Pick the two airports first.'); AL.busy = false; return; }
        const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission(); if (perm !== 'granted') { no('not allowed'); tell('No alerts without your permission. Nothing was switched on.'); AL.busy = false; drawBell(); return; }
        const sub = await subscription(true), ok = await alertPost(sub, add, [], true); if (ok) count('alerts on', { flights: add.length }); else no('failed');
        tell(ok ? `Alerts are on${add.length > 1 ? ` for ${add.length} flights` : ''}. You will hear if it is held up, when it takes off and when it is about to land.` : 'Could not switch alerts on just now. Try again in a moment.');
      }
    } catch { no('failed'); tell('Could not switch alerts on just now. Try again in a moment.'); }
    AL.busy = false; drawBell(); tickPing();
  });
  // someone has to look at the flights for alerts to go out: an open page asks the server to, at most once a minute (the server
  // itself looks no more often than that, and does nothing when nobody has asked for alerts)
  let tickAt = 0;
  function tickPing() { if (document.hidden || Date.now() - tickAt < 60000 || !(JR.on || alerts().fl.length)) return; tickAt = Date.now(); fetch('/api/alerts?do=tick').catch(() => {}); }
  setInterval(tickPing, 20000);
  setInterval(drawBell, 5000);

  // opened from the Home Screen with a flight and alerts never asked for: one line says what the button does (it never asks on its own)
  let nudged = false;
  function nudge() { if (nudged || !AL.ok || !JR.on || !JR.f || watching() || Notification.permission !== 'default') return; if (!(navigator.standalone || matchMedia('(display-mode: standalone)').matches)) return; nudged = true; if (!alertMsg.textContent) alertMsg.textContent = 'Tap alerts to hear when this flight is held up, takes off and is about to land.'; }
  setInterval(nudge, 3000);

  drawList(); drawBell();
  window.__share = { state: () => ({ on: P.on, id: P.id, v: P.v, role: P.role, title: P.title, grp: P.grp, me: P.me, names: P.names.slice(), fl: P.fl.map((q) => ({ ...q })), acc: { ...P.acc }, links: Object.keys(P.links), open: P.open, known: Object.keys(mine()).length, alerts: alerts(), push: AL.ok, perm: AL.ok ? Notification.permission : 'none', delay: delay.textContent, sheet: box.textContent, head: head.hidden ? '' : `${$('plTitle').value} | ${$('plRole').textContent}`, msg: $('shMsg') ? $('shMsg').textContent : '' }), poll: () => poll(true), open: (t) => openPlan(t) };
  return SH;
}
