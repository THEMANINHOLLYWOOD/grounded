// What people do here, counted with PostHog. One file on every page (index.html, link.html, year.html and the two old copies): it comes after the page,
// starts at a quiet moment, and whatever goes wrong in it stays in it. Without a key, away from the live site, or for somebody who said no, nothing is
// loaded and nothing is sent.
// The pages say tally('flight added', { how: 'photo' }) once something has worked. What the library sees by itself (pages, taps, errors, speed, the
// screen as it moves) leaves the same way: through clean(), which takes out keys, names, booking codes, and every address that holds one.
export const KEY = 'phc_A6kiJ5uwcU3rxvd6wYWyQAGLqffzjDXcwXHwzkAM67pH'; // the project's public key: it can add to the project and never read it, so it may stand in a page. Never a personal key (phx_…)
export const REGION = 'us'; // where the project lives, us or eu. vercel.json sends /in/ to the same place
export const LIB = '/vendor/tl-1.467.13/'; // posthog-js 1.467.13, only the parts used here: core.js; rec.js, the film; dead.js, taps that do nothing (README, Counting)

export const HOST = 'grounded.inchipala.com'; // (other sites are counted in the same project: their addresses, $host, tell them apart)
const LIVE = /^(grounded|air)\.inchipala\.com$/, OFF = 'grounded.tally', GONE = '[…]';
// where a name, somebody's flights or a booking code can stand: stars in the film, and a tap there is not looked at
export const PRIVATE = '#res, #me, #you, #people, #cursors, #toast, #caption, #flNote, #flCode, #plHead, #flLog, #plList, #shBox, #grpBox, #panel #who, #say, #sub, #lists, #own, #add, #msg, #list, #note, #tap, #leg, #found, #info, #ask, #tell, #pic, #stamps, #books, #flow, #hits, #q, #sum, #evQ, #evL, #evB, #evA, #evV, #vo, .ph-no-capture';

// ---- a page's kind, and its path without what it names
const FLIGHT = /^([a-z0-9]{2}|[a-z]{3})\d{1,4}[a-z]{0,2}(-(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\d{1,2}(-[a-z]{3}-[a-z]{3})?)?$/i;
const NAMED = { p: 'person', l: 'link', private: 'private', free: 'nobody', none: 'nothing', down: 'down' };
export function pageOf(p, boot = null, v = '') {
  const path = String(p || '/').split(/[?#]/)[0], a = path.split('/')[1] || ''; if (v === 'air' || v === 'classic') return { page: 'old map', path: '/' };
  if (!a || a === 'index.html') return { page: 'map', path: '/' }; if (a === '2026' || a === 'year.html') return { page: 'year', path: '/2026' }; if (a === 'passport' || a === 'passport.html') return { page: 'passport', path: '/passport' }; if (a === 'booked' || a === 'booked.html') return { page: 'booked', path: '/booked' }; if (a === 'me') return { page: 'me', path: '/me' };
  if (a === 'y') return { page: 'shared year', path: '/y/[year]' }; if (a === 't') return { page: 'trip', path: '/t/[trip]' }; if (a === 'trip') return { page: 'new trip', path: '/trip' }; if (a === 'f' || FLIGHT.test(a)) return { page: 'flight', path: '/[flight]' };
  if (/\.[a-z0-9]{2,12}(:\d+)*$/i.test(path) || /^(api|vendor|d|in|radar)$/.test(a)) return { page: 'file', path: path.replace(LONG, longs) }; return { page: (boot && NAMED[boot.k]) || 'name', path: '/[name]' };
}

// ---- words and addresses, cleaned. A long sign is a key, unless it is words run together, as programs write them
const LONG = /[A-Za-z0-9_-]{16,}/g, longs = (s) => (/\d/.test(s) ? /[a-z]/i.test(s) : /[a-z]/.test(s) && /[A-Z]/.test(s) && !/^[a-z_-]*([A-Z]+[a-z]{2,}[_-]?)*[A-Z]*$/.test(s)) ? GONE : s;
const WHOLE = /\b(?:https?:\/\/|(?=grounded\.inchipala\.com))[^\s"'<>()\\]+/gi, PATH = /(^|["'(=\s>])(\/(?![\s/])[^\s"'<>()\\;,]*)/g, KEEP = /^(utm_\w+|v|apt|tour|from)$/;
const SOURCES = /(^|\.)(wikipedia|wikimedia|wikidata|archive|loc|bsky|mastodon)\.(org|gov|app|social)$/i; // (what somebody looked up in Events stands in these addresses)
export function address(s) {
  if (s === HOST) return s; const bare = !/^[a-z][a-z0-9+.-]*:/i.test(s), here = bare && s.startsWith(HOST); let u; try { u = new URL(here ? 'https://' + s : s, 'https://' + HOST); } catch { return '[address]'; }
  if (!/^https?:$/.test(u.protocol)) return u.protocol + GONE; if (SOURCES.test(u.hostname)) return u.origin; if (!LIVE.test(u.hostname)) return u.origin + u.pathname.replace(LONG, longs);
  const q = [...u.searchParams].filter(([k, v]) => KEEP.test(k) && /^[\w .+-]{1,40}$/.test(v) && longs(v) === v).map((x) => x.join('=')).join('&'); return (here ? HOST : bare ? '' : u.origin) + pageOf(u.pathname).path + (q ? '?' + q : '');
}
export const tidy = (s, no = null) => { const t = String(s).replace(WHOLE, address).replace(PATH, (_, a, p) => a + address(p)).replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]'); return (no ? t.replace(no, (_, a) => a + GONE) : t).replace(LONG, longs); };

// ---- what this browser knows of its owner and must not tell: names, keys, booking codes; and whose page this is, as the server wrote it into it
export function known(get, boot = null) {
  const out = new Set(), add = (...L) => { for (const x of L) if (typeof x === 'string' && x.trim()) out.add(x.trim()); }, read = (k) => { try { return get('grounded.' + k); } catch { return null; } };
  const json = (k) => { const s = read(k); try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : {}; } catch { add(s); return {}; } }, me = json('me'), b = boot && typeof boot === 'object' ? boot : {};
  add(read('name'), me.n, me.k, me.nm); for (const [n, x] of Object.entries(json('links'))) add(n, x && x.k); for (const [id, x] of Object.entries(json('plans'))) add(id, x && x.k, x && x.view, x && x.title); add(...Object.keys(json('booked')));
  add(b.n, b.nm, b.key, ...(Array.isArray(b.who) ? b.who : [])); return [...out];
}
export const hider = (list) => { const L = list.map((s) => String(s).trim()).filter(Boolean).sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); return L.length ? new RegExp(`(^|[^\\p{L}\\p{N}])(?:${L.join('|')})(?![\\p{L}\\p{N}])`, 'giu') : null; };

// ---- one event. The library's own signs stay as they are, or nothing would arrive; the film was cleaned where it was made (settings)
const SIGNS = new Set(['token', 'distinct_id', 'uuid', '$device_id', '$session_id', '$window_id', '$pageview_id', '$prev_pageview_id', '$insert_id', '$anon_distinct_id', '$user_id', '$raw_user_agent', '$snapshot_data', '$lib', '$lib_version']);
export function clean(e, no = null, more = {}) {
  if (!e) return null; const walk = (v, d) => { if (typeof v === 'string') return tidy(v, no); if (!v || typeof v !== 'object' || v instanceof Date) return v; if (d > 12) throw new Error('deep'); if (Array.isArray(v)) return v.map((x) => walk(x, d + 1)); const o = {}; for (const [k, x] of Object.entries(v)) { if (SIGNS.has(k)) { o[k] = x; continue; } if (x === null && !d && k[0] !== '$') continue; /* (a campaign there was none of) */ const n = k[0] === '$' ? k : tidy(k, no) /* (the library's own names; an address can be one too, in $heatmap_data) */, y = walk(x, d + 1); o[n] = Array.isArray(o[n]) && Array.isArray(y) ? o[n].concat(y) : y; } return o; };
  try { const out = { ...e, properties: { ...walk(e.properties || {}, 0), ...more } }; for (const k of ['$set', '$set_once']) if (e[k]) out[k] = walk(e[k], 0); if ('title' in out.properties) out.properties.title = more.page || GONE; return out; } catch { return null; }
}

// ---- in Europe nothing may be kept on a device for counting, nor the screen filmed, unless somebody has agreed: there each visit stands for itself
export const europe = (zone) => /^(Europe\/|Atlantic\/(Canary|Madeira|Azores|Reykjavik|Faroe|Faeroe)|Asia\/(Nicosia|Famagusta)|Africa\/Ceuta|Arctic\/Longyearbyen)/.test(zone || '');
const NEAR = (el) => !!(el && el.closest && el.closest(PRIVATE)), TEXT = /^(href|src|srcset|title|alt|aria-label|aria-description|placeholder|value|content|action|name|data-(?!rr))/, STARS = (s) => s.replace(/\S/g, '*');
export function settings({ eu = false, old = false, origin = 'https://' + HOST, no = () => null, out = (e) => e } = {}) {
  const shy = PRIVATE.split(', ');
  return { api_host: origin + '/in', ui_host: `https://${REGION}.posthog.com`, defaults: '2026-08-30', persistence: eu ? 'memory' : 'localStorage', cross_subdomain_cookie: false, opt_out_persistence_by_default: true, person_profiles: 'identified_only',
    capture_pageview: old ? true : 'history_change', capture_pageleave: true, autocapture: old ? false : { css_selector_ignorelist: shy, element_attribute_ignorelist: ['style', 'd', 'viewBox', 'fill', 'stroke', 'points', 'transform'], capture_copied_text: false },
    rageclick: old ? false : { content_ignorelist: true, ignore_text_selection: true, css_selector_ignorelist: [...shy, 'canvas', '.ph-no-rageclick'] }, capture_heatmaps: !old, capture_dead_clicks: false, capture_performance: { network_timing: false, web_vitals: true, web_vitals_attribution: false /* (the plain meter: the other one is not among the parts in LIB, and without it there would be no numbers at all) */ }, capture_exceptions: old ? false : { capture_unhandled_errors: true, capture_unhandled_rejections: true, capture_console_errors: false },
    disable_session_recording: true, enable_recording_console_log: false, // (start() begins the film by itself, at a quiet moment. The map is drawn, not written: the film shows the panels, the buttons and the taps on a white sheet)
    session_recording: { maskAllInputs: true, maskTextSelector: '*', maskTextFn: (s, el) => (NEAR(el) ? STARS(s) : tidy(s, no())), maskAttributeFn: (k, v, el) => (!TEXT.test(k) ? v : NEAR(el) && (!/^(src|href)$/.test(k) || el.closest('#ev, #evV')) ? '' : tidy(v, no())), blockSelector: '#cursors, #names, #tows, .ph-no-capture', slimDOMOptions: 'all', captureJsonLd: false, recordCrossOriginIframes: false, sampling: { mousemove: 100 }, maskCapturedNetworkRequestFn: (r) => (r && r.name ? { ...r, name: address(r.name) } : r) },
    advanced_disable_feature_flags: true, disable_surveys: true, disable_conversations: true, disable_external_dependency_loading: true, on_request_error: () => {}, before_send: out };
}

// a short sign for one address, so that the visits to a link can be counted without its name
const mark = (s) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (const c of s) { const n = c.codePointAt(0); a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(7, '0').slice(-10); };

// ---- the start, with the window it runs in. The pages' own small tally() has kept what was told until now, each with its time
export function start(W, { key = KEY, get = (f) => import(f) } = {}) {
  const D = W.document, at = W.location, N = W.navigator, had = (W.tally && W.tally.q) || [], Q = had.slice(-300), kept = (k) => { try { return W.localStorage.getItem(k); } catch { return null; } }, keep = (k, v) => { try { if (v == null) W.localStorage.removeItem(k); else W.localStorage.setItem(k, v); } catch { /* no storage */ } };
  const asked = N.globalPrivacyControl === true || [N.doNotTrack, W.doNotTrack].some((x) => x === '1' || x === 'yes'), can = !!key && !W.INTRO && LIVE.test(at.hostname) && !/[?&](qa|og|shot|cine)\b/.test(at.search) /* (pages opened to check or to photograph them are nobody's visit) */, boot = (() => { try { return JSON.parse(D.getElementById('boot').textContent); } catch { return null; } })(), v = at.hostname.startsWith('air.') ? 'air' : new URLSearchParams(at.search).get('v') || '', old = v === 'air' || v === 'classic';
  const eu = (() => { try { return europe(W.Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { return true; } })(), wait = (ms) => new Promise((r) => W.setTimeout(r, ms)), idle = () => new Promise((r) => (W.requestIdleCallback ? W.requestIdleCallback(() => r(), { timeout: 1500 }) : W.setTimeout(r, 80)));
  // what must not be told is looked up again whenever the browser's store may have changed, and once for everything that is cleaned in one go
  let P = null, going = false, no = null, sure = false, was = null; const hide = () => { if (sure) return no; sure = true; Promise.resolve().then(() => { sure = false; }); const raw = ['name', 'me', 'links', 'plans', 'booked'].map((k) => kept('grounded.' + k)).join('\n'); if (raw !== was) { was = raw; no = hider(known(kept, boot)); } return no; };
  const map = !!D.getElementById('fade') && !old, kind = () => (map ? 'map' : pageOf(at.pathname, boot, v).page);
  const app = (() => { try { return N.standalone === true || W.matchMedia('(display-mode: standalone)').matches; } catch { return false; } })(), more = () => { const p = pageOf(at.pathname, boot, v), named = !map && /\[/.test(p.path); return { page: kind(), ...(named ? { link: mark(at.pathname.toLowerCase()) } : {}), ...(named && own() ? { own: true } : {}), ...(app ? { app: true } : {}) }; };
  const own = () => { const s = at.pathname.split('/').pop(); return ['me', 'links', 'plans'].some((k) => (kept('grounded.' + k) || '').includes(JSON.stringify(s))); };
  // the opening and the first flight round the page are not to be disturbed; who leaves meanwhile is counted on the way out
  const calm = () => new Promise((done) => { const look = () => { if (D.hidden || !D.body || !/(^| )(opening|touring)( |$)/.test(D.body.className)) { D.removeEventListener('visibilitychange', look); done(); return true; } return false; }; if (look()) return; D.addEventListener('visibilitychange', look); (async () => { for (;;) { await wait(250); if (look()) return; } })(); });
  let landed = false; const out = (e) => { if (T.state !== 'on') return null; const c = clean(e, hide(), e && e.event === '$snapshot' ? {} : more()); if (c && c.event === '$pageview' && !landed) { landed = true; const t = W.performance && W.performance.timeOrigin; if (t) c.timestamp = new Date(t); } return c; }; // (the first page is dated to when it was opened, not to when the library came)
  const say = (t, a) => { try { P.capture(String(a[0]), a[1] && typeof a[1] === 'object' ? a[1] : {}, { timestamp: new Date(t) }); } catch { /* never the page's trouble */ } };
  const T = (...a) => { if (T.state !== 'on') return; if (P) say(Date.now(), a); else if (Q.length < 300) Q.push([Date.now(), a]); };
  const trouble = (e) => { if (!P && T.state === 'on') T('start trouble', { said: String((e && (e.message || (e.reason && e.reason.message))) || '').slice(0, 200) }); };
  T.state = !can ? '' : asked ? 'asked' : kept(OFF) === 'off' ? 'off' : 'on'; if (T.state !== 'on') Q.length = 0;
  async function go() {
    if (going || P) return; going = true; W.addEventListener('error', trouble); W.addEventListener('unhandledrejection', trouble);
    try { if (D.prerendering) await new Promise((r) => D.addEventListener('prerenderingchange', r, { once: true })); const { posthog, parts } = await get(LIB + 'core.js'); await calm(); if (T.state !== 'on') return; posthog.init(key, { ...settings({ eu, old, origin: at.origin, no: hide, out }), extensionClasses: parts }); P = posthog; for (const [t, a] of Q.splice(0)) say(t, a); } catch { return; } finally { going = false; W.removeEventListener('error', trouble); W.removeEventListener('unhandledrejection', trouble); }
    if (old) return; await calm();
    if (kind() !== 'map') { try { await idle(); await get(LIB + 'dead.js'); P.set_config({ capture_dead_clicks: true }); P.deadClicksAutocapture.startIfEnabledOrStop(); } catch { /* without it */ } } // (on the map the clock moves all the time, so that no tap ever looks dead)
    if (!eu) film();
  }
  // the film: only when the project wants one, which it says soon after the start. Its file is large, so nobody else loads it
  async function film() { try { for (let i = 0; i < 40; i++) { const c = P.get_property('$session_recording_remote_config'); if (c) { if (!c.enabled) return; await calm(); await idle(); await get(LIB + 'rec.js'); await calm(); await idle(); if (T.state === 'on') P.startSessionRecording(); return; } await wait(500); } } catch { /* without it */ } }
  T.turn = (on) => {
    if (!can || asked) return T.state; T.state = on ? 'on' : 'off'; keep(OFF, on ? null : 'off'); const mine = () => { const L = []; try { for (let i = 0; i < W.localStorage.length; i++) L.push(W.localStorage.key(i)); } catch { /* no storage */ } return L.filter((k) => /^(__)?ph_/.test(k || '')); };
    if (!on) { Q.length = 0; if (P) try { P._send_request = () => {}; /* (its one way out: what was waiting stays here) */ P.stopSessionRecording(); P.opt_out_capturing(); } catch { /* it is off all the same: out() lets nothing by */ } for (const k of mine()) if (!/^__ph_opt/.test(k)) keep(k, null); } else if (P) { try { delete P._send_request; P.opt_in_capturing({ captureEventName: false }); if (!eu && !old) film(); } catch { /* the next visit */ } } else { for (const k of mine()) keep(k, null); go(); } return T.state;
  };
  W.addEventListener('appinstalled', () => T('app installed')); W.tally = T; if (T.state === 'on') go(); return T;
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') try { start(window); } catch { window.tally = () => {}; }
