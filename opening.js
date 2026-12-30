// Grounded: how the live map opens. A flat sheet at first: the whole world from straight above, still as a print. The day so far draws itself on
// it, every flight on Earth, in three seconds. Then the sheet turns out to have been deep all along: the view tips over, the land rises out of
// the paper, the lines lift off it into arcs, and all of it glides to where the visitor is, as the live planes take their places. On a first visit
// the flight round the page (journey.js) takes over in the middle of that move, without a stop. A touch hurries it along.
// The place is the city of the network address (/api/where), or failing that the middle of the time zone. The three seconds are the
// typical day (days.js, drawn by loop.js), not today's own tracks, and the page says so; what it lands on is the live sky.
import { placeLL } from './geo.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const glide = (a, b, t) => { t = clamp((t - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); }; // still at both ends, in speed and in pull
export const HOLD = 0.8, DAY = 3, TIP = 3.05, END = 6.6, TAKE = 4.2; // seconds: the flat sheet, the day, when it begins to tip, the end; and when a first visit goes on from here
export const NEAR = 2.3, FLAT = 1.5705, LEAN = 0.72; // how the map is looked at, first and last (radians up from its edge; not quite a right angle, or the view would not know which way is up)
// how far through the day it is, t seconds in: away gently, and slowing all the way into now
export const dayAt = (t) => { const u = clamp((t - HOLD) / DAY), a = 0.16; return u < a ? (u * u) / a * 0.5 / (0.5 * a + (1 - a) / 2) : (0.5 * a + (1 - a) / 2 * (1 - (1 - (u - a) / (1 - a)) ** 2)) / (0.5 * a + (1 - a) / 2); };
// ... and from then on it flies on, as fast as the day that goes round (loop.js): seconds of the sky, on top of the day so far
export const PACE = 1200, onAt = (t) => { const a = HOLD + DAY - 0.9, b = HOLD + DAY + 0.4, u = clamp((t - a) / (b - a)); return PACE * ((b - a) * (u ** 6 - 3 * u ** 5 + 2.5 * u ** 4) + Math.max(0, t - b)); };
// from the visitor's own midnight; before six in the morning that is hardly a day, so then it is the last twenty-four hours
export function span(now = new Date()) { const m = new Date(now); m.setHours(0, 0, 0, 0); return now - m < 6 * 3600e3 ? { from: now - 24 * 3600e3, midnight: false } : { from: +m, midnight: true }; }
// where the view is at t: one move from the first frame to the last. V: home (x, z, zoom), at (the place: x, z), tall (a phone), known (a place, not the whole world);
// keep(z, zoom): as far up or down as the map may be looked at, at the end
export function viewAt(t, V) {
  const go = glide(TIP - 0.55, END, t), tip = glide(TIP, END - 0.15, t), out = V.tall ? 0.78 : 0.94, end = V.known ? (V.tall ? 1.5 : 1.3) : 1.12;
  const z = lerp(V.home.z, V.at.z, V.known ? 0.72 : 0), zoom = V.home.zoom * end;
  // a phone sees a narrow strip of the world, on which a still print is just that. There it begins close above the visitor's own city, turned a little, and draws back
  // as the day fills in, until the whole side of the Earth is there; then the same move as everywhere
  if (V.tall && V.known) { const back = glide(-0.5, TIP + 0.7, t); return { x: V.at.x, z: lerp(lerp(V.at.z, -20, back), V.keep ? V.keep(z, zoom) : z, go), zoom: V.home.zoom * Math.exp(lerp(lerp(Math.log(NEAR), Math.log(out), back), Math.log(end), go)), yaw: lerp(-0.2, 0.12, glide(-0.5, END, t)), el: lerp(FLAT, LEAN, tip) }; }
  return { x: V.at.x, z: lerp(V.tall ? -20 : -12.5, V.keep ? V.keep(z, zoom) : z, go), zoom: V.home.zoom * Math.exp(lerp(Math.log(out) + 0.08 * glide(-0.8, HOLD + DAY + 0.8, t), Math.log(end), go)), yaw: lerp(0, 0.12, glide(TIP - 0.25, END, t)), el: lerp(FLAT, LEAN, tip) };
}
// how far the land has risen out of the paper (a little further than it stays), and how high the lines stand
export const riseAt = (t) => 0.03 + 0.97 * glide(TIP, TIP + 1.75, t) + 0.3 * glide(TIP + 0.3, TIP + 1.5, t) * (1 - glide(TIP + 1.4, END - 0.4, t));
export const HIGH = 13, REST = 4, climbAt = (t) => HIGH * glide(TIP + 0.05, TIP + 2, t), liftAt = (t) => climbAt(t) * lerp(1, REST / HIGH, glide(END - 1.35, END + 0.35, t)); // (REST: as high as they stand while the day goes round, STAND in loop.js)
const ZONES = { New_York: [40.7, -74], Detroit: [42.3, -83], Chicago: [41.9, -87.7], Denver: [39.7, -105], Boise: [43.6, -116.2], Phoenix: [33.4, -112], Los_Angeles: [34, -118.2], Anchorage: [61.2, -149.9], Honolulu: [21.3, -157.9], Toronto: [43.7, -79.4], Vancouver: [49.3, -123.1], Edmonton: [51, -114.1], Winnipeg: [49.9, -97.1], Halifax: [44.6, -63.6], Mexico_City: [19.4, -99.1], Tijuana: [32.5, -117], Monterrey: [25.7, -100.3], Cancun: [21.2, -86.8], Havana: [23.1, -82.4], Nassau: [25, -77.3],
  Bogota: [4.7, -74.1], Lima: [-12, -77], Santiago: [-33.4, -70.7], Buenos_Aires: [-34.6, -58.4], Sao_Paulo: [-23.6, -46.6], Lisbon: [38.7, -9.1], London: [51.5, -0.1], Dublin: [53.3, -6.3], Madrid: [40.4, -3.7], Paris: [48.9, 2.3], Brussels: [50.8, 4.4], Amsterdam: [52.4, 4.9], Zurich: [47.4, 8.5], Berlin: [52.5, 13.4], Rome: [41.9, 12.5], Vienna: [48.2, 16.4], Prague: [50.1, 14.4], Warsaw: [52.2, 21], Copenhagen: [55.7, 12.6], Oslo: [59.9, 10.8], Stockholm: [59.3, 18.1], Helsinki: [60.2, 24.9], Athens: [38, 23.7], Istanbul: [41, 29], Moscow: [55.8, 37.6], Cairo: [30, 31.2], Lagos: [6.5, 3.4], Nairobi: [-1.3, 36.8], Johannesburg: [-26.2, 28], Casablanca: [33.6, -7.6], Jerusalem: [31.8, 35.2], Riyadh: [24.7, 46.7], Dubai: [25.2, 55.3],
  Karachi: [24.9, 67], Kolkata: [22.6, 80], Calcutta: [22.6, 80], Dhaka: [23.8, 90.4], Bangkok: [13.8, 100.5], Ho_Chi_Minh: [10.8, 106.7], Saigon: [10.8, 106.7], Jakarta: [-6.2, 106.8], Kuala_Lumpur: [3.1, 101.7], Singapore: [1.35, 103.8], Manila: [14.6, 121], Hong_Kong: [22.3, 114.2], Taipei: [25, 121.5], Shanghai: [31.2, 121.5], Seoul: [37.6, 127], Tokyo: [35.7, 139.7], Perth: [-31.9, 115.9], Adelaide: [-34.9, 138.6], Brisbane: [-27.5, 153], Sydney: [-33.9, 151.2], Melbourne: [-37.8, 145], Auckland: [-36.8, 174.8] };
export const zoneAt = (z) => ZONES[String(z || '').split('/').pop()] || null;
export async function whereabouts(ms = 1500) {
  try { const r = await fetch('/api/where', { signal: AbortSignal.timeout(ms) }), j = r.ok ? await r.json() : {}; if (j.lat != null) return j; } catch { /* the time zone, then */ }
  const z = zoneAt(Intl.DateTimeFormat().resolvedOptions().timeZone); return z ? { lat: z[0], lon: z[1], city: '' } : null;
}

export default function make({ THREE, camera, controls, HOME, LIVE, esc, done, tall, day, rise, keep, onward }) {
  const el = Object.assign(document.createElement('div'), { id: 'open' }), st = Object.assign(document.createElement('style'), { textContent: `#open { position: fixed; z-index: 8; left: max(24px, env(safe-area-inset-left)); top: calc(max(20px, env(safe-area-inset-top)) + 14px); right: 24px; pointer-events: none; color: var(--ink); opacity: 0; transition: opacity .7s ease; }
#open.on { opacity: 1; } #open h2 { margin: 0; font-weight: 200; font-size: clamp(28px, min(9.4vw, 9vh), 68px); line-height: 1.05; letter-spacing: -.028em; text-wrap: balance; text-shadow: 0 0 22px var(--paper,#fbf6ea), 0 0 8px var(--paper,#fbf6ea); filter: blur(9px); transition: filter .95s cubic-bezier(.2,.7,.2,1); } #open.on h2 { filter: none; } #open p { margin: 9px 0 0; font-size: clamp(13px, 4vw, 15px); white-space: nowrap; color: var(--mid); font-variant-numeric: tabular-nums; text-shadow: 0 0 10px var(--paper,#fbf6ea), 0 0 4px var(--paper,#fbf6ea); transition: opacity .6s ease; } #open p b { color: var(--ink); font-weight: 600; } #open small { display: block; margin-top: 2px; font-size: 11.5px; color: var(--muted); }
@media (min-aspect-ratio: 4/5) { #open h2 { font-size: clamp(28px, min(5.2vw, 9vh), 68px); } }
#open i { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #ff6b4a; margin-right: 7px; vertical-align: 1px; }
body.opening #addBtn, body.opening #exBtn, body.opening #evBtn, body.opening #bar, body.opening #who, body.opening #menu, body.opening #liveInfo, body.opening #tip, body.opening #cursors, body.opening #toast { opacity: 0 !important; pointer-events: none !important; } #addBtn, #exBtn, #bar, #who { transition: opacity 1s ease; } body.opening #fade > div { opacity: 0; transition: opacity .3s; }
@keyframes drop { from { opacity: 0; transform: translateY(-16px) scale(.5); } 45% { opacity: 1; transform: translateY(3px) scale(1.07, .95); } 72% { transform: translateY(-1px) scale(.985, 1.015); } to { opacity: 1; transform: none; } } @keyframes dropUp { from { opacity: 0; transform: translateY(34px) scale(.9); } 50% { opacity: 1; transform: translateY(-4px) scale(1.012, .985); } 76% { transform: translateY(1px); } to { opacity: 1; transform: none; } }
body.landed:not(.touring) :is(#addBtn, #exBtn, #evBtn, #tpBtn, #flyBtn, #who) { animation: drop .8s cubic-bezier(.3,.6,.3,1) backwards; } body.landed:not(.touring) #bar { animation: dropUp .9s cubic-bezier(.3,.6,.3,1) .16s backwards; } body.landed #exBtn { animation-delay: .06s !important; } body.landed #evBtn { animation-delay: .12s !important; } body.landed #tpBtn { animation-delay: .18s !important; } body.landed #flyBtn { animation-delay: .24s !important; } body.landed #who { animation-delay: .3s !important; } @media (prefers-reduced-motion: reduce) { body.landed * { animation: none !important; } }` });
  document.head.append(st); document.body.append(el); document.body.classList.add('opening');
  const O = { on: true, cam: true, t: 0, k: 0, swap: 0, hush: true, rate: 1, from: 0, to: 0, at: null, city: '' }, V = { home: { x: HOME.target.x, z: HOME.target.z, zoom: HOME.zoom }, at: { x: 0, z: 0 }, tall: tall(), known: false, keep }; let last = '', waited = 0, start = 0, asked = false;
  controls.enabled = false; const hurry = (e) => { if (e.type === 'keydown' && /^(Shift|Control|Alt|Meta)$/.test(e.key)) return; O.rate = e.type === 'pointerdown' && e.pointerType === 'touch' ? 2.2 : 4; /* (a finger is always somewhere on a phone: that is no wish to miss it) */ }, HANDS = ['pointerdown', 'wheel', 'keydown']; for (const n of HANDS) addEventListener(n, hurry, { passive: true });
  // where it is going: the visitor's city, or the middle of their time zone
  function aim(place) { const ok = place && Math.abs(place.lat) < 78, [x, y] = ok ? placeLL(place.lat, place.lon) : [HOME.target.x, -HOME.target.z]; O.at = V.at = { x, z: -y }; V.known = ok; O.home = !ok; O.city = ok ? place.city || '' : ''; pose(0); rise(riseAt(0)); }
  function pose(t) { if (O.size !== innerWidth + 'x' + innerHeight) { O.size = innerWidth + 'x' + innerHeight; V.tall = tall(); V.home = { x: HOME.target.x, z: HOME.target.z, zoom: HOME.zoom }; } const v = viewAt(t, V); controls.target.set(v.x, 0, v.z); camera.position.set(Math.sin(v.yaw) * Math.cos(v.el), Math.sin(v.el), Math.cos(v.yaw) * Math.cos(v.el)).multiplyScalar(HOME.dist / v.zoom).add(controls.target); camera.zoom = v.zoom; camera.updateProjectionMatrix(); camera.lookAt(controls.target); }
  // the day so far, as the day that goes round draws it (loop.js), asked for as soon as that is here
  function sky() { const D = day(); if (!D) return null; if (!asked) { asked = true; const s = span(); O.from = s.from; O.to = Date.now(); O.midnight = s.midnight; D.load(true); } return D; }
  const since = (t) => (O.to - O.from) / 1000 * dayAt(t) + onAt(t), T = (t) => O.from / 1000 + since(t);
  O.fill = (put, cap) => { const D = day(), g = (1 - O.swap) * glide(HOLD * 0.6, HOLD + 0.5, O.t) * lerp(0.72, 1, glide(TIP, END, O.t)); return D && D.ready && g > 0.01 ? D.sky(T(O.t), g, put, cap) : 0; }; // the planes of the moment, for the map's own drawing
  const say = (h) => { if (h !== last) { last = h; el.innerHTML = h; } }, clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  O.step = (dt) => {
    if (!O.on) return; if (!O.at) { waited += dt; if (waited < 1.7) return; aim(null); } if (!start) { start = 1; el.classList.add('on'); }
    const D = sky(), here = !!D && D.ready, rate = O.rate; if (!here && O.t > HOLD * 0.8 && waited < 5) { waited += dt; dt *= 0.12; } /* the day is still on its way: it lingers rather than stops */ O.t += Math.min(dt, 0.05) * rate; const t = O.t; if (O.cam) pose(t); rise(riseAt(t));
    // the sky goes on as the day that goes round (loop.js), without a change; whoever has switched that off gets the live planes in its place
    const round = !!D && !D.C.off, past = since(t), on = here ? glide(HOLD * 0.7, HOLD + 0.3, t) * (round ? 1 : 1 - glide(END - 1.7, END - 0.05, t)) : 0, d = dayAt(t), part = clamp((O.to - O.from) / 864e5, 0.2, 1);
    if (D) { D.led = { T: T(t), since: past, a: on, base: 0.017 * D.skip / Math.sqrt(part) * (1 - 0.45 * glide(TIP, END, t)), tail: lerp(3600, 1900, d), night: 0 }; D.lift = liftAt(t); D.long = D.lift / HIGH; D.bow = 2; D.even = 0; }
    const ready = LIVE.list.length || !here || t > END + 9, landed = t > HOLD + DAY + 0.9; if (landed && ready && !round) O.sw = (O.sw || 0) + dt * Math.min(2, rate); O.swap = round ? 0 : glide(0, 1.3, O.sw || 0); O.k = O.swap; O.hush = t < HOLD + DAY + 1.2;
    const head = `<h2>${esc(O.title())}</h2>`; if (here) { const n = Math.round(D.left(T(t), Math.min(past, (O.to - O.from) / 1000)) / 100) * 100;
      say(t < HOLD + DAY * 0.985 || !LIVE.list.length || round ? `${head}<p><b>${clock.format(O.from + Math.floor(Math.min(past, (O.to - O.from) / 1000) / 600) * 600e3)}</b> · ${n.toLocaleString('en-US')} flights${innerWidth < 600 ? '' : ' worldwide'} ${O.midnight ? 'since midnight' : 'in 24 hours'}<small>a typical day, modeled</small></p>` : `${head}<p><i></i><b>Live</b> · ${clock.format(Date.now())}</p>`); } else say(`${head}<p><b>${clock.format(Date.now())}</b></p>`);
    if (here && t >= TAKE && t < TAKE + 1 && onward) { const go = onward(); if (go) { hand(go); return; } }
    if (t > END - 1.25) el.classList.toggle('on', false); if (t > END - 0.7 && document.body.classList.contains('opening')) { document.body.classList.remove('opening'); land(); } if (t >= END) { release(); if (round ? ready : O.swap >= 1) O.end(); } };
  O.title = () => O.city || (O.home ? 'The world' : 'Today'); O.view = (t) => viewAt(t, V); O.time = () => T(O.t);
  // the controls come down like drops of cream, one after the other
  function land() { const b = document.body; b.classList.add('landed'); setTimeout(() => b.classList.remove('landed'), 1800); }
  function letGo() { for (const n of HANDS) removeEventListener(n, hurry); document.body.classList.remove('opening'); }
  // the camera is the visitor's again
  function release() { if (!O.cam) return; O.cam = false; O.hush = false; rise(1); controls.enabled = true; controls.update(); letGo(); el.classList.remove('on'); setTimeout(() => el.remove(), 900); }
  // ... or the first flight's, which goes on with this very move, and with the sky as it is
  function hand(go) { const D = day(); O.cam = false; O.on = false; O.k = 1; O.hush = false; letGo(); D.led = null; D.C.take(T(O.t), Date.now() / 1000); go({ t: O.t, rate: O.rate, view: O.view, rise: riseAt, lift: climbAt, end: END, title: O.title(), el }); }
  O.end = () => { if (!O.on) return; release(); O.on = false; O.k = 1; const D = day(); if (D) { D.led = null; if (D.ready && !D.C.off && O.t >= END) D.C.take(T(O.t), Date.now() / 1000); } if (done) done(); };
  O.stop = () => O.end(); O.aim = aim; O.pose = pose; return O;
}
