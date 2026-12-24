// The map under your fingers. What you touch stays under the finger, however the map is tilted or turned: one finger, or the mouse with its
// left button, moves it and can send it gliding, two bring it closer, carry it along and turn it, and two side by side going up or down tilt it. Two quick taps come
// closer (a finger that stays on the second one slides in and out), a tap with two fingers steps back.
//   const H = hands({ el, read, write }); and every frame H.step(dt)
// read() gives the view: { x, z } the middle of it on the ground, zoom, yaw, el (how high above the ground it is seen from), px (dots of
// the screen to a unit at zoom 1), w, h, and how far it may go: min, max, low, high. write(view) puts it back.
// The sums are done in dots from the middle of the screen, to the right and up, with the tilt taken out: as if the ground were seen from
// straight above. There, whatever two fingers do is one stretch, one turn and one shift.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), soft = (t) => t * t * (3 - 2 * t);
const GLIDE = 0.325, STRETCH = 0.12;                             // seconds in which a push, and a pinch, die down to about a third
const lean = (Z) => 0.16 + (Math.PI - 0.16) * clamp((Z - 3) / 1.6, 0, 1) ** 1.5; // how far the map may be turned at a zoom: a street as you like, the world hardly

export default function hands({ el, read, write, on = () => true, flying = () => false, calm = () => false }) {
  const P = new Map(), H = { last: -1e9, caught: false };
  let v = null, pair = null, glide = null, ease = null, tap = null, left = null, settle = false, turned = false, north = null; // turned: by hand, and not back at north yet
  const flat = (x, y) => [x - v.w / 2, (v.h / 2 - y) / Math.sin(v.el)], Z = () => Math.log2(v.px * v.zoom / 4);

  // what was at a is now at b, k times as large and turned to the left by t
  function shift(a, b, k = 1, t = 0) {
    const q = v.px * v.zoom, zoom = clamp(v.zoom * k, v.min, v.max), r = v.px * zoom, yaw = v.yaw - t, c0 = Math.cos(v.yaw), s0 = Math.sin(v.yaw), c1 = Math.cos(yaw), s1 = Math.sin(yaw);
    v.x += (a[0] * c0 - a[1] * s0) / q - (b[0] * c1 - b[1] * s1) / r; v.z -= (a[0] * s0 + a[1] * c0) / q - (b[0] * s1 + b[1] * c1) / r; v.zoom = zoom; v.yaw = yaw;
  }
  // turned further than it may be: it comes back by itself, about the point o
  function stand(o, room, dt) { const y = wrap(v.yaw), over = y - clamp(y, -room, room); if (over) shift(o, o, 1, over * (1 - Math.exp(-dt * 9))); }

  function one(f) {
    if (f.x === f.px && f.y === f.py) return; if (!f.second) ease = null;
    if (f.second && !f.slide) { const dx = Math.abs(f.x - f.x0), dy = Math.abs(f.y - f.y0); if (Math.max(dx, dy) < 8) return; if (dy >= dx) f.slide = true; else f.second = false; }
    else if (f.slide) { const o = flat(f.x0, f.y0); shift(o, o, Math.exp((f.y - f.py) * 0.0085)); }
    else shift(flat(f.px, f.py), flat(f.x, f.y));
    f.px = f.x; f.py = f.y;
  }
  function two(a, b, dt) {
    const p = pair, from = () => { a.px = a.x; a.py = a.y; b.px = b.x; b.py = b.y; };
    if (!p.mode) { // what it is going to be shows after a few dots: both going up or down together, side by side, is a tilt
      const da = [a.x - a.sx, a.y - a.sy], db = [b.x - b.sx, b.y - b.sy], la = Math.hypot(...da), lb = Math.hypot(...db), most = Math.max(la, lb), up = (d, l) => l > 2.5 && Math.abs(d[1]) > Math.abs(d[0]) * 1.3; p.wait += dt;
      if (most < 5) return;
      if (Math.abs(a.sy - b.sy) < Math.abs(a.sx - b.sx) * 1.3 && up(da, la) && up(db, lb) && da[1] * db[1] > 0) p.mode = 'tilt';
      else if (Math.min(la, lb) < 2.5 && p.wait < 0.12 && most < 14) return; // (the other finger may be about to follow)
      else p.mode = 'free';
      p.far = Math.hypot(a.x - b.x, a.y - b.y); ease = null; from(); return;
    }
    if (p.mode === 'tilt') {
      if (Math.abs(Math.log(Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(24, p.far))) > 0.22) p.mode = 'free';
      else v.el = clamp(v.el + (a.y - a.py + b.y - b.py) / 2 * 3.77 / v.h, v.low, v.high); from(); return;
    }
    const A = flat(a.px, a.py), B = flat(b.px, b.py), C = flat(a.x, a.y), D = flat(b.x, b.y), l0 = Math.hypot(B[0] - A[0], B[1] - A[1]), l1 = Math.hypot(D[0] - C[0], D[1] - C[1]), room = lean(Z()), mid = [(C[0] + D[0]) / 2, (C[1] + D[1]) / 2];
    let t = l0 > 24 && l1 > 24 ? wrap(Math.atan2(D[1] - C[1], D[0] - C[0]) - Math.atan2(B[1] - A[1], B[0] - A[0])) : 0;
    if (!p.turns) { p.twist += t; t = 0; if (room > 0.3 && Math.abs(p.twist) * l1 / 2 > 24) p.turns = turned = true; } // (nobody pinches without turning the hand a little)
    shift([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], mid, Math.max(l1, 24) / Math.max(l0, 24), t); if (dt) stand(mid, room, dt); from();
  }
  // what the fingers did since the last time
  function apply(dt) { const [a, b] = P.values(); v = read(); if (b) two(a, b, dt); else one(a); write(v); }
  // another finger, or one less: everyone goes on from where they are now
  function fresh() { for (const f of P.values()) { f.px = f.sx = f.x; f.py = f.sy = f.y; f.hist = []; if (P.size > 1) f.second = f.slide = false; } pair = P.size > 1 ? { mode: '', wait: 0, far: 0, twist: 0, turns: false, hist: [] } : null; }
  const note = (h, ...s) => { h.push(s); while (h.length > 2 && s[0] - h[0][0] > 90) h.shift(); };
  // how fast it was going when it was let go. A finger that had come to rest leaves the map at rest
  function speed(h, t) { const b = h[h.length - 1], a = h[0]; if (h.length < 2 || t - b[0] > 70 || b[0] - a[0] < 12) return null; return b.slice(1).map((q, i) => (q - a[i + 1]) / (b[0] - a[0]) * 1000); }
  function push(s, at) { if (!s || calm()) return null; const n = Math.hypot(s[0], s[1]), c = n > (at ? 90 : 30) ? Math.min(1, 4000 / n) : 0, k = at && Math.abs(s[2]) > 0.25 ? clamp(s[2], -6, 6) : 0; return c || k ? { x: s[0] * c, y: s[1] * c, k, at } : null; }
  // closer to a point, or away from it, in one soft movement
  function toward(k, x, y) { const rest = ease ? ease.ln * (1 - soft(ease.t / ease.dur)) : 0; ease = { ln: Math.log(k) + rest, t: 0, dur: calm() ? 1e-3 : 0.36, x, y }; }

  el.addEventListener('pointerdown', (e) => {
    H.caught = !!glide && Math.hypot(glide.x, glide.y) > 60; glide = north = null; settle = false; // a hand on a map that is gliding holds it: that is not a tap on what lies there, and nor is the second of two
    const finger = e.pointerType === 'touch'; if (!finger && (e.button || e.ctrlKey || e.metaKey || e.shiftKey || P.size)) { ease = null; return; } // (the mouse's other buttons, and the left one with a key, turn the map: not here)
    if (e.isPrimary) P.clear(); // (fingers the browser never took back)
    const t = e.timeStamp, x = e.clientX, y = e.clientY; if (finger) H.last = t; if (P.size && on()) apply(0);
    const second = finger && !P.size && !!tap && t - tap.t < 320 && Math.hypot(x - tap.x, y - tap.y) < 44; if (second) H.caught = true; tap = left = null;
    P.set(e.pointerId, { x, y, x0: x, y0: y, t0: t, second, slide: false, finger }); fresh();
  });
  el.addEventListener('pointermove', (e) => {
    const f = P.get(e.pointerId); if (!f) return; f.x = e.clientX; f.y = e.clientY; const t = e.timeStamp; if (f.finger) H.last = t; if (!on()) return; const [a, b] = P.values();
    if (!b) note(f.hist, t, f.x, f.y); else if (pair.mode === 'free') note(pair.hist, t, (a.x + b.x) / 2, (a.y + b.y) / 2, Math.log(Math.max(24, Math.hypot(a.x - b.x, a.y - b.y))));
  });
  const up = (e) => {
    const f = P.get(e.pointerId); if (!f) return; const t = e.timeStamp; if (f.finger) H.last = t; const ok = e.type === 'pointerup' && on(), short = t - f.t0 < 300 && Math.hypot(e.clientX - f.x0, e.clientY - f.y0) < 10;
    f.x = e.clientX; f.y = e.clientY; if (ok) apply(0); const o = pair, l = left && t - left.t < 180 ? left : null; P.delete(e.pointerId); left = null;
    if (ok && o) { const [q] = P.values(); settle = true; if (P.size === 1) left = { t, s: speed(o.hist, t), at: [(f.x + q.x) / 2, (f.y + q.y) / 2], tap: short && !o.mode }; } // the other one follows in a moment
    else if (ok && l) { if (l.tap && short) toward(1 / 2.2, ...l.at); else glide = push(l.s, l.at); }
    else if (ok && f.second && !f.slide && short) toward(2.2, f.x0, f.y0);
    else if (ok && short) { if (f.finger && !H.caught) tap = { x: f.x, y: f.y, t }; }
    else if (ok && !f.slide) glide = push(speed(f.hist, t));
    fresh();
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

  H.step = (dt) => {
    if (!on()) { if (P.size) fresh(); glide = ease = tap = left = north = null; settle = false; return; }
    if (P.size) { apply(dt); return; }
    if (flying()) { glide = ease = north = null; settle = false; return; } if (!glide && !ease && !settle && !north) return;
    v = read();
    if (glide) { const g = glide, e = Math.exp(-dt / GLIDE), s = Math.exp(-dt / STRETCH); shift([0, 0], [g.x * GLIDE * (1 - e), -g.y * GLIDE * (1 - e) / Math.sin(v.el)]); g.x *= e; g.y *= e;
      if (g.k) { const o = flat(...g.at); shift(o, o, Math.exp(g.k * STRETCH * (1 - s))); g.k *= s; if (Math.abs(g.k) < 0.02) g.k = 0; } if (!g.k && Math.hypot(g.x, g.y) < 4) glide = null; }
    if (ease) { const q = ease, was = soft(q.t / q.dur), o = flat(q.x, q.y); q.t = Math.min(q.dur, q.t + dt); shift(o, o, Math.exp(q.ln * (soft(q.t / q.dur) - was))); if (q.t >= q.dur) ease = null; }
    if (settle) { const y = Math.abs(wrap(v.yaw)), room = turned && y < 0.17 ? 0 : lean(Z()); if (y > room + 5e-4) stand([0, 0], room, dt); else { if (!room) { v.yaw = 0; turned = false; } if (!glide && !ease) settle = false; } } // almost north is north
    if (north) { const q = north; q.t = Math.min(q.dur, q.t + dt); const k = soft(q.t / q.dur); v.yaw = q.yaw * (1 - k); v.el = q.el + (q.to - q.el) * k; if (k === 1) { north = null; turned = false; } }
    write(v);
  };
  H.still = () => { glide = null; }; // (the wheel turns: what lies under the pointer stays there)
  // north up again, seen from the usual height
  H.north = (el) => { v = read(); settle = false; north = { t: 0, dur: calm() ? 1e-3 : 0.5, yaw: wrap(v.yaw), el: v.el, to: el }; };
  return H;
}
