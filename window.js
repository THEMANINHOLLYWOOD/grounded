// window.js: look out of a real flight. The same Earth one flies over oneself (fly.js: photographs from above, measured heights, the sea, the forecast's clouds, the
// sun of that minute), but nobody steers: the plane follows its own way (ride.js), from its runway to the other. Four places to look from: the window, the
// cockpit, underneath, outside. Under it the whole flight as one line to pull along.
//   open({ title, o, d, t0, t1, at, calm, near, names, airports, kind, colour, paint, flat() }) -> { close, state }   as seat.js takes them; flat(): what to show where this can not run
import * as THREE from 'three';
import { openFly } from './fly.js';
import { CREDIT } from './photo.js';
import { route, runway, ruler, hurry, headingOf } from './ride.js';
import { sun } from './seat.js';
import { clockAt } from './when.js';
import { long } from './tell.js';
import { circle, gcKm, RAD } from './geo.js';
import { deck } from './deck.js';

const { sin, cos, min, max, abs, round } = Math, clamp = (v, a = 0, b = 1) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k;
const LOOKS = [['seat', 'Window'], ['deck', 'Cockpit'], ['belly', 'Below'], ['chase', 'Outside']];
const CSS = `
#fly.ride{--hh:min(50dvh,102vw);--hw:calc(var(--hh)/1.3);--up:62px;--wall:236,238,240;background:rgb(var(--wall))}
#fly.ride .pill,#fly.ride .tr,#fly.ride .pw,#fly.ride .bl,#fly.ride .go1,#fly.ride .sheet,#fly.ride .knob,#fly.ride .tl{display:none!important}
#fly.ride canvas{clip-path:inset(0 round 0px);transition:clip-path .75s cubic-bezier(.3,.7,.15,1)}
#fly.ride[data-look=seat] canvas{clip-path:inset(calc(50% - var(--up) - var(--hh)/2) calc(50% - var(--hw)/2) calc(50% + var(--up) - var(--hh)/2) calc(50% - var(--hw)/2) round calc(var(--hw)*.42))}
#fly.ride[data-look=seat] .tags,#fly.ride[data-look=deck] .tags{opacity:0}#fly.ride .tags{transition:opacity .3s}
#fly.ride .hole{position:absolute;left:50%;top:calc(50% - var(--up));width:var(--hw);height:var(--hh);transform:translate(-50%,-50%);border-radius:calc(var(--hw)*.42);opacity:0;pointer-events:none;transition:opacity .3s}
#fly.ride[data-look=seat] .hole{opacity:1;transition:opacity .45s .3s}
#fly.ride .rim{position:absolute;inset:-22px;border-radius:calc(var(--hw)*.42 + 22px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.55),inset 0 2px 5px rgba(255,255,255,.7),inset 0 -5px 12px rgba(70,76,84,.10),0 1px 1px rgba(70,76,84,.06),0 -1px 1px rgba(255,255,255,.4)}
#fly.ride .rim::after{content:'';position:absolute;inset:19px;border-radius:calc(var(--hw)*.42 + 3px);box-shadow:0 0 0 1px rgba(70,76,84,.10),inset 0 0 0 3px rgba(var(--wall),1),inset 0 9px 14px rgba(40,44,50,.26)}
#fly.ride .shadeW{position:absolute;inset:0;overflow:hidden;border-radius:inherit}
#fly.ride .shade{position:absolute;inset:0;transform:translateY(calc(-100% + 30px + var(--s,0)*(100% - 30px)));background:linear-gradient(rgb(var(--wall)),rgb(var(--wall)));box-shadow:0 5px 12px rgba(40,44,50,.16);cursor:ns-resize;touch-action:none;transition:transform .5s cubic-bezier(.2,.8,.2,1)}#fly.ride .shade.held{transition:none}#fly.ride[data-look=seat] .shade{pointer-events:auto}
#fly.ride .shade::before{content:'';position:absolute;left:-20%;right:-20%;bottom:-26px;height:52px}#fly.ride .shade::after{content:'';position:absolute;left:50%;bottom:10px;width:38px;height:4px;margin-left:-19px;border-radius:2px;background:rgba(60,66,74,.26)}
#fly.ride .mist{position:absolute;inset:0;background:rgba(232,237,242,.82);opacity:0;transition:opacity .5s;pointer-events:none}#fly.ride[data-look=seat] .mist{border-radius:inherit}#fly.ride.thin .mist{opacity:1}
#fly.ride .hd{position:absolute;left:var(--sl);right:var(--sr);top:var(--st);display:flex;align-items:center;justify-content:space-between;gap:10px;pointer-events:none}#fly.ride .hd>*{pointer-events:auto}
#fly.ride .g{background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(22px) saturate(1.5);backdrop-filter:blur(22px) saturate(1.5);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.9),inset 0 1px 0 rgba(255,255,255,.85),0 1px 2px rgba(29,31,35,.05),0 8px 26px rgba(29,31,35,.07);color:#1d1f23}
#fly.ride .hd p{margin:0;height:44px;display:flex;align-items:center;min-width:0;padding:0 18px;border-radius:22px;font-size:15px;font-weight:600;letter-spacing:-.01em}#fly.ride .hd p span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#fly.ride .hd button{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center}
#fly.ride .card{position:absolute;left:var(--sl);right:var(--sr);bottom:var(--sb);max-width:440px;margin:0 auto;padding:16px 18px 10px;border-radius:30px;font-variant-numeric:tabular-nums}
#fly.ride .rd1{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;min-height:42px}#fly.ride .rd1 b{display:block;font-size:25px;font-weight:300;letter-spacing:-.025em;line-height:1.05;white-space:nowrap}#fly.ride .rd1 span{display:block;margin-top:4px;font-size:13px;line-height:17px;color:rgba(29,31,35,.62);white-space:nowrap}#fly.ride .rd1 div+div{text-align:right;min-width:0}#fly.ride .rd1 div+div span{overflow:hidden;text-overflow:ellipsis}
#fly.ride .ln{position:relative;height:44px;margin:2px 4px 0;touch-action:none}#fly.ride .ln i{position:absolute;left:0;right:0;top:21px;height:2px;border-radius:1px;background:rgba(29,31,35,.16)}#fly.ride .ln i+i{background:#ff6b4a;transform-origin:left;transform:scaleX(var(--k,0))}#fly.ride .ln svg{position:absolute;left:calc(var(--k,0)*100%);top:10px;width:24px;height:24px;margin-left:-12px;pointer-events:none}#fly.ride .ln input{position:absolute;left:-12px;top:0;width:calc(100% + 24px);height:44px;margin:0;opacity:0;cursor:grab}#fly.ride .ln:focus-within svg{outline:2px solid #1d1f23;outline-offset:3px;border-radius:12px}
#fly.ride .vw{display:flex;margin:0 -8px}#fly.ride .vw button{flex:1 1 0;height:44px;display:grid;place-items:center;border-radius:22px;font-size:14px;font-weight:500;color:rgba(29,31,35,.6);transition:color .25s,background .25s}#fly.ride .vw button[aria-pressed=true]{color:#1d1f23;font-weight:600;background:rgba(29,31,35,.065)}
#fly.ride .src{margin:4px 0 0;font-size:10.5px;line-height:16px;color:rgba(29,31,35,.5);text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#fly.ride .src a{color:inherit;text-decoration:none}#fly.ride .src.all{white-space:normal}
#fly.ride .veil{background:#f5f6f7;color:#1d1f23}#fly.ride .veil b{font-weight:300;font-size:28px}
@media (max-height:560px){#fly.ride{--hh:min(56dvh,80vw);--up:26px}#fly.ride .card{padding:8px 16px 4px;max-width:640px}#fly.ride .src{display:none}#fly.ride .rd1{min-height:24px}#fly.ride .rd1 b{font-size:18px}#fly.ride .rd1 b+span{display:none}#fly.ride .ln{height:34px;margin-top:-4px}#fly.ride .ln i{top:16px}#fly.ride .ln svg{top:5px}#fly.ride .ln input{height:34px}}
@media (min-width:820px) and (min-height:561px){#fly.ride{--hh:min(58dvh,560px);--up:70px}}
@media (prefers-reduced-motion:reduce){#fly.ride canvas{transition:none}}`;
const JET = 'M14 0C14-1.1 12.5-1.85 10.2-1.85L5-1.85L-3.2-12.9C-3.5-13.4-4-13.6-4.5-13.6L-5.6-13.6L-1.6-1.85L-8-1.45L-10.9-5.3C-11.1-5.6-11.4-5.7-11.8-5.7L-12.8-5.7L-11.6 0L-12.8 5.7L-11.8 5.7C-11.4 5.7-11.1 5.6-10.9 5.3L-8 1.45L-1.6 1.85L-5.6 13.6L-4.5 13.6C-4 13.6-3.5 13.4-3.2 12.9L5 1.85L10.2 1.85C12.5 1.85 14 1.1 14 0Z';
// which of the models an aircraft type is (ICAO designators); what is not known goes by the distance
export const kindOf = (t) => (!t ? null : /^(A388|B74)/.test(t) ? 'jumbo' : /^(B76|B77|B78|A30[0-9B]|A310|A33|A34|A35|MD1|DC10)/.test(t) ? 'wide' : /^(CRJ|E1[3-9]|E29|E45X|E75|BCS1|F70|F100|RJ|B46|J328)/.test(t) ? 'regional' : /^(AT[4-7]|DH8|SF34|SB20|B190|C208|JS[0-9]|D328|L410)/.test(t) ? 'tprop' : /^(A3|B7|BCS3|MD|A2)/.test(t) ? 'narrow' : null);
// half the width of the hull, and where the seat is along it, as parts of its length (planes.js)
const HULL = { narrow: [0.0535, -0.235, 0.014], wide: [0.056, -0.235, 0.014], regional: [0.05, -0.215, 0.014], jumbo: [0.059, -0.235, 0.014], tprop: [0.052, -0.16, 0.0], biz: [0.056, 0.09, 0.014], light: [0.06, -0.02, 0.02] };
// the wind on the ground at both ends, in the hour the plane is there: [metres a second, degrees], or null
async function winds(L) { return Promise.all(L.map(async ([p, ms]) => { const days = (ms - Date.now()) / 864e5; if (days > 15 || days < -80) return null; const h = new Date(round(ms / 36e5) * 36e5).toISOString().slice(0, 16); try { const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(2)}&longitude=${p.lon.toFixed(2)}&hourly=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&start_hour=${h}&end_hour=${h}`, { signal: AbortSignal.timeout(5000) }), q = (await r.json()).hourly; return q && q.wind_speed_10m[0] != null ? [q.wind_speed_10m[0], q.wind_direction_10m[0]] : null; } catch { return null; } })); }

export function able() { try { if (navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || ''))) return false; const c = document.createElement('canvas'), g = c.getContext('webgl2'), ok = !!g && !!g.getExtension('EXT_color_buffer_float') && typeof OffscreenCanvas !== 'undefined'; if (g) { const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } return ok; } catch { return false; } }
export async function open({ title, o, d, t0 = null, t1 = null, at = null, calm = false, near = () => null, names = ['', ''], airports = [], kind = null, colour = '#ff6b4a', paint = null, via = null, flat = null, count = null }) {
  if (!document.getElementById('rideCss')) document.head.append(Object.assign(document.createElement('style'), { id: 'rideCss', textContent: CSS }));
  const km = gcKm(o.lat, o.lon, d.lat, d.lon), timed = t0 != null && t1 > t0; kind ||= km > 6300 ? 'wide' : km < 160 ? 'tprop' : 'narrow';
  // the seat on the side the sun is on for most of the way
  let left = false; if (timed) { const way = circle(o.lat, o.lon, d.lat, d.lon); let score = 0; for (let i = 1; i < 12; i++) { const k = i / 12, p = way(k), q = way(k + 0.02), s = sun(p[0], p[1], t0 + k * (t1 - t0)); if (s.alt > -6) score += sin((s.az - headingOf(p, q)) * RAD); } left = score < 0; }
  let R = null, line = null, t = 0, held = false, freed = 0, look = 'seat', X = null, said = 0, live = null, cab = null, gone = false, sayK = '', shut = 0; const hull = HULL[kind] || HULL.narrow, us = /^en-(US|LR)|^my/i.test(navigator.language || ''), el = {}, born = Date.now();
  const clock = () => (timed ? t0 + ((R ? R.wait / 2 : 0) + t) * 1000 : born + t * 1000), follow = () => at && !held && performance.now() - freed > 9000;
  const words = (q) => { const town = near(q.lat, q.lon), rest = R.T - t, end = t < 1 ? 'Ready to go' : rest < 1 ? 'Landed' : q.ground ? (t < R.lift + 1 ? 'Taking off' : 'Landing') : `${long(max(6e4, rest * 1000))} left`, high = us ? `${(round(q.alt * 3.28084 / 100) * 100).toLocaleString('en')} ft` : `${(round(q.alt / 50) * 50).toLocaleString('en')} m`, fast = us ? `${round(q.v * 2.23694)} mph` : `${round(q.v * 3.6)} km/h`, first = q.k < 0.02, last = q.k > 0.98, L = [end, `${high}, ${fast}`, first ? names[0] : last ? names[1] : town ? `Over ${town.name}` : '', timed && (first || last || town) ? `${clockAt(clock(), first ? o : last ? d : town)} there` : ''], key = L.join('|'); if (key === sayK) return; sayK = key; el.a.textContent = L[0]; el.b.textContent = L[1]; el.c.textContent = L[2]; el.d.textContent = L[3]; el.in.setAttribute('aria-valuetext', L.filter(Boolean).join('. ')); };
  const place = () => { const k = line.of(t); el.ln.style.setProperty('--k', k.toFixed(5)); if (!held) el.in.value = round(k * 2000); };
  const turn = (v) => { if (v === look && v === 'seat') { left = !left; } look = v; X.look(v); for (const b of el.vw.children) b.setAttribute('aria-pressed', String(b.dataset.v === v)); if (count) count('window seat view', { view: v }); };
  const v3 = new THREE.Vector3(), eyeAt = new THREE.Vector3(), ride = {
    look: () => look, time: clock,
    async begin({ strips }) {
      const [A, B, W] = await Promise.all([strips(o.lat, o.lon).catch(() => []), strips(d.lat, d.lon).catch(() => []), timed ? winds([[o, t0], [d, t1]]) : [null, null]]), need = kind === 'wide' || kind === 'jumbo' ? 2300 : kind === 'narrow' ? 1700 : 900, off = runway(A, o, W[0], headingOf([o.lat, o.lon], [d.lat, d.lon]), need), on = runway(B, d, W[1], headingOf([o.lat, o.lon], [d.lat, d.lon]), need);
      R = route({ o, d, secs: timed ? (t1 - t0) / 1000 : null, off, on, via }); line = ruler(R.T); if (at) t = R.when(clamp(at())); place(); words(R.at(t)); return R.at(t);
    },
    ready() {},
    step(dt) {
      if (follow()) { const want = R.when(clamp(at())); if (abs(want - t) > 40) { t = want; X.jump(); } else t += dt * (1 + clamp((want - t) / 20, -0.6, 0.6)); } else if (!held) t += dt * hurry(max(0, R.at(t).alt - 60)); t = clamp(t, 0, R.T); const q = R.at(t); said -= dt; if (said < 0) { said = 0.12; words(q); place(); }
      if (held) q.v = min(q.v, 260); return q;
    },
    eye(view, { eye, aim, up, craft, camera, look: l, len, tall, dt, s, set, sway }) {
      if (view === 'chase') return false; const Q = craft.quaternion, side = left ? -1 : 1; void dt; void set; let a, p;
      if (view === 'seat') { const j = sway * sin(performance.now() / 2100) * 0.0014; eye.set(hull[1] * len, hull[2] * len, side * (hull[0] * len + 0.12)).applyQuaternion(Q); a = 1.26 - side * l.x; p = -0.15 + l.y * 0.8 + j; v3.set(cos(a) * cos(p), sin(p), side * sin(a) * cos(p)); camera.fov = tall ? 58 : 46; }
      else if (view === 'deck') { eye.set(0.47 * len, 0.028 * len, 0).applyQuaternion(Q); eyeAt.copy(eye); a = l.x; p = (tall ? -0.265 : -0.18) + l.y; v3.set(cos(a) * cos(p), sin(p), sin(a) * cos(p)); camera.fov = tall ? 72 : 52; }
      else { eye.set(0, -0.09 * len, 0).applyQuaternion(Q); if (eye.y + s.agl < 1.4) eye.y = 1.4 - s.agl; a = l.x; p = clamp((tall ? -0.98 : -0.86) + l.y, -1.5, 0.2); v3.set(cos(a) * cos(p), sin(p), sin(a) * cos(p)); camera.fov = tall ? 66 : 54; }
      v3.applyQuaternion(Q); aim.copy(eye).add(v3); up.set(0, 1, 0).applyQuaternion(Q); camera.near = view === 'belly' && s.agl > 200 ? 8 : 0.8; return true;
    },
    // what stands in front of it all: the cockpit; and how light it is in the cabin
    over({ view, fore, craft, s, day, lat, lon }) {
      if (view === 'deck' && !cab) { cab = deck(THREE); fore.add(cab.group); } if (cab) { cab.group.visible = view === 'deck'; if (view === 'deck') { cab.group.quaternion.copy(craft.quaternion); cab.group.position.set(0.36, 0, 0.5).applyQuaternion(craft.quaternion).add(eyeAt); cab.show({ s, day, lat, lon, k: R.at(t).k, way: R, o, d, names, us, left: R.T - t }); } }
      const w = mix(0.36, 1, day), key = round(w * 60); if (key !== shut) { shut = key; X.root.style.setProperty('--wall', [236, 238, 240].map((v, i) => round(v * (w + (1 - w) * [0.02, 0.04, 0.10][i]))).join()); }
    },
    mount(root, x) {
      X = { ...x, root }; const h = document.createElement('div'); h.style.display = 'contents'; h.innerHTML = `<div class="mist"></div><div class="hole"><div class="rim"></div><div class="shadeW"><div class="shade" role="slider" tabindex="0" aria-label="Window shade" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div></div></div><div class="hd"><p class="g"><span></span></p><button class="g x1" aria-label="Close"><svg width="15" height="15" viewBox="0 0 15 15" aria-hidden="true"><path d="M2 2l11 11M13 2L2 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button></div><div class="card g"><div class="rd1"><div><b></b><span></span></div><div><span></span><span></span></div></div><div class="ln"><i></i><i></i><svg viewBox="-16 -16 32 32" aria-hidden="true"><path d="${JET}" fill="#ff6b4a" stroke="#fff" stroke-width="4" paint-order="stroke" stroke-linejoin="round"/></svg><input type="range" min="0" max="2000" value="0" aria-label="Along the flight"></div><div class="vw" role="group" aria-label="Look from">${LOOKS.map(([k, w]) => `<button type="button" data-v="${k}" aria-pressed="${k === look}">${w}</button>`).join('')}</div><p class="src">Real ground, hour and forecast. <a href="#">Sources</a></p></div>`;
      const veil = root.querySelector('.veil'); root.insertBefore(h, veil); const $ = (q) => h.querySelector(q), S = h.querySelectorAll('.rd1 span'); Object.assign(el, { a: $('.rd1 b'), b: S[0], c: S[1], d: S[2], ln: $('.ln'), in: $('.ln input'), vw: $('.vw') }); $('.hd span').textContent = title; root.setAttribute('aria-label', title); root.dataset.look = look;
      $('.x1').addEventListener('click', () => { X.press(); X.close(); }); el.vw.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && R) { X.press(); turn(b.dataset.v); } });
      el.in.addEventListener('input', () => { if (!R) return; held = true; const to = line.to(el.in.value / 2000); if (abs(to - t) > 2) X.jump(); t = to; said = 0; }); for (const n of ['change', 'pointerup', 'pointercancel']) el.in.addEventListener(n, () => { held = false; freed = performance.now(); });
      $('.src a').addEventListener('click', (e) => { e.preventDefault(); const p = $('.src'); p.classList.add('all'); p.innerHTML = `Ground: ${CREDIT.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join(', ')}, with Copernicus Sentinel data 2016 and 2017. Heights: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain Tiles</a>. Map: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>. Weather: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>. The photographs were taken on other days.`; });
      const sh = $('.shade'), hole = $('.shadeW'); let y0 = 0, v0 = 0, v = 0, moved = 0; const pull = (n) => { v = clamp(n); sh.style.setProperty('--s', v.toFixed(3)); sh.setAttribute('aria-valuenow', round(v * 100)); }; sh.addEventListener('pointerdown', (e) => { sh.setPointerCapture(e.pointerId); y0 = e.clientY; v0 = v; moved = 0; sh.classList.add('held'); }); sh.addEventListener('pointermove', (e) => { if (!sh.hasPointerCapture(e.pointerId)) return; moved = max(moved, abs(e.clientY - y0)); pull(v0 + (e.clientY - y0) / (hole.clientHeight - 30)); }); for (const n of ['pointerup', 'pointercancel']) sh.addEventListener(n, () => { sh.classList.remove('held'); if (moved < 5) pull(v > 0.5 ? 0 : 1); else pull(v < 0.12 ? 0 : v > 0.88 ? 1 : v); }); sh.addEventListener('keydown', (e) => { if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { e.preventDefault(); pull(v + (e.code === 'ArrowDown' ? 0.25 : -0.25)); } });
    },
    stop() { gone = true; if (cab) cab.free(); },
  };
  const other = (why) => { if (gone && !why) return; if (flat) flat(); };
  const off = [...document.body.children].filter((x) => x.tagName !== 'SCRIPT' && !x.inert); live = await openFly({ THREE, kind, colour, paint, lat: o.lat, lon: o.lon, name: title, airports, ride, count, fail: () => other(true), lost: () => other(true), onClose: () => { for (const x of off) x.inert = false; } }); for (const x of off) x.inert = true;
  return { close: () => live.close(), look: turn, to: (p) => { t = line.to(clamp(p)); freed = performance.now(); X.jump(); }, set: (v) => { t = clamp(v, 0, R.T); freed = performance.now(); X.jump(); }, fly: live, state: () => ({ t, T: R && R.T, look, left, q: R && R.at(t), R, say: [el.a, el.b, el.c, el.d].map((x) => x.textContent), ...live.state() }) };
}
