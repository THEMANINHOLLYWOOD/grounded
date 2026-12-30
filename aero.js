// aero.js: how things fly. Lift, drag, thrust and weight from each craft's own size, mass and wing, in air that thins with height. No page and no
// 3D in it, so the tests can run it.
//   const s = start('narrow', { y, v, hdg, on })     step(s, stick, dt, air) moves it by s.dx, s.dz (metres east, south) and sets s.y (metres up)
//   stick: { x: -1 left .. 1 right, y: -1 down .. 1 up, thr: 0..1, brake }      air: { wind: [east, up, south] m/s, floor(dx, dz) -> { h, n, wet, hard } }
// The one who flies says where to go, not how to move the rudder: let go, and a plane keeps its path with level wings, a glider its best speed.
const { sin, cos, tan, asin, atan2, min, max, abs, exp, sqrt, hypot, sign, PI } = Math, G = 9.81, clamp = (v, a = -1, b = 1) => min(b, max(a, v)), ease = (dt, t) => 1 - exp(-dt / t);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
// the air of the standard atmosphere: kg in a cubic metre
export const rho = (y) => 1.225 * (y < 11000 ? max(0.05, 1 - 2.2558e-5 * y) ** 4.2559 : 0.2971 * exp(-(y - 11000) / 6341.6));
// m kg, S wing in m2, cd0 + k CL2 the drag, cl0/top the lift at trim and at most, T thrust in N (P: a propeller's power in W), bank the steepest, roll how
// fast it leans, tau how fast the lift follows, land: how hard it may touch down, foot: how high its middle is over the ground, len: metres
const jet = (o) => ({ law: 'path', cl0: 0.3, top: 1.45, flap: 0.95, cd0: 0.021, k: 0.042, bank: 0.9, roll: 0.55, tau: 0.38, g: 1.1, land: 5, ...o });
export const CRAFT = {
  light: jet({ m: 1050, S: 16.2, cd0: 0.031, k: 0.054, P: 119e3, eta: 0.78, T: 2700, bank: 1.25, roll: 1.25, tau: 0.2, g: 1.9, flap: 0.5, len: 8.3 }),
  heli: { law: 'hover', m: 1100, bank: 0.42, roll: 1.6, tau: 0.3, fast: 62, land: 5, len: 11.5 },
  tprop: jet({ m: 20000, S: 61, cd0: 0.026, k: 0.032, P: 3.6e6, eta: 0.82, T: 78e3, len: 27 }),
  biz: jet({ m: 5800, S: 27.3, T: 25e3, bank: 1.1, roll: 0.9, tau: 0.26, g: 1.5, len: 15.6 }),
  regional: jet({ m: 34000, S: 72.7, T: 124e3, len: 31.7 }),
  narrow: jet({ m: 64000, S: 122.6, T: 236e3, len: 37.6 }),
  wide: jet({ m: 195000, S: 377, T: 640e3, cd0: 0.018, k: 0.037, roll: 0.42, tau: 0.5, len: 63 }),
  jumbo: jet({ m: 285000, S: 525, T: 1100e3, cd0: 0.019, k: 0.046, roll: 0.36, tau: 0.6, len: 70.7 }),
  sail: jet({ m: 380, S: 10.5, cl0: 0.62, cd0: 0.0105, k: 0.0165, flap: 0, top: 1.45, T: 0, law: 'trim', low: 0.14, bank: 1.05, roll: 1.1, tau: 0.22, len: 6.8 }),
  para: { law: 'trim', m: 95, S: 23, cl0: 0.62, low: 0.42, top: 1.15, cd0: 0.036, k: 0.088, bank: 0.8, roll: 0.75, tau: 0.5, T: 0, land: 4.6, soft: 15, len: 8 },
  suit: { law: 'trim', m: 85, S: 1.25, cl0: 0.52, low: 0.12, top: 1.25, cd0: 0.095, k: 0.36, bank: 1.05, roll: 1.5, tau: 0.3, T: 0, land: 2.5, soft: 7, len: 1.9 },
  chute: { law: 'trim', m: 85, S: 21, cl0: 0.6, low: 0.45, top: 1.2, cd0: 0.085, k: 0.21, bank: 0.7, roll: 0.9, tau: 0.45, T: 0, land: 4.6, soft: 15, len: 6 },
};
export const OF = ['light', 'heli', 'tprop', 'biz', 'regional', 'narrow', 'wide', 'jumbo']; // in the order of planes.js
// the slowest it flies level, m/s, clean or with its flaps out
export const slow = (c, y = 0, flap = 1) => (c.law === 'hover' ? 0 : sqrt(2 * c.m * G / (rho(y) * c.S * (c.top + (c.flap || 0) * flap))));
// the speed it is flown at: across the country, and down to the runway
export const cruise = (c, y) => (c.T || c.P ? min(c.P && c.m < 9000 ? 58 : c.P ? 135 : 240, slow(c, y, 0) * 1.75) : 0), approach = (c) => slow(c) * 1.32;

export function start(kind, { y = 0, v = 0, hdg = 0, climb = 0, on = false, thr = null } = {}) {
  const c = CRAFT[kind], f = [sin(hdg), 0, -cos(hdg)], s = { kind, c, y, hdg, on, v: [f[0] * v, climb, f[2] * v], up: [0, 1, 0], cl: c.cl0 || 0, p: 0, flap: on || v < slow(c, y, 0) * 1.25 ? 1 : 0, hold: v > 1 ? asin(clamp(climb / hypot(v, climb))) : 0, thr: thr ?? (on ? 0 : 0.6), dx: 0, dz: 0, V: v, n: 1, stall: 0, alpha: 0, bank: 0, path: 0, done: '', hit: null, sink: 0, vs: climb, gone: 0 };
  look(s, unit(v > 1 ? s.v : f)); return s;
}
// how it stands, for the eye: which way its nose points, and what is up for it
function look(s, t) { const c = s.c, a = s.on || c.law === 'hover' ? s.alpha : clamp((s.cl - (c.cl0 || 0.3)) / 5.2, -0.12, 0.24) + (c.law === 'path' ? 0.03 : 0), r = unit(cross(t, s.up)), u = cross(r, t); s.fwd = add([t[0] * cos(a), t[1] * cos(a), t[2] * cos(a)], u, sin(a)); s.top = add([u[0] * cos(a), u[1] * cos(a), u[2] * cos(a)], t, -sin(a)); }
// what is up across the path: for a path straight down it is the way the nose pointed before
const across = (t, hdg) => { const q = t[1] < 0 ? 0.02 : -0.02, h = [sin(hdg) * q, 0, -cos(hdg) * q]; return unit([-t[0] * t[1] + h[0], 1 - t[1] * t[1], -t[2] * t[1] + h[2]]); };

export function step(s, stick, dt, air) { s.dx = s.dz = 0; s.hit = null; s.new = false; const n = max(1, Math.ceil(dt / 0.009)), h = dt / n; for (let i = 0; i < n && !s.done; i++) one(s, stick, h, air); return s; }
function one(s, k, dt, air) {
  const c = s.c, w = air.wind || [0, 0, 0], sx = clamp(k.x || 0), sy = clamp(k.y || 0); if (c.law === 'hover') return hover(s, k, dt, air, w); if (s.on) return roll(s, k, dt, air, w);
  const va = add(s.v, w, -1), V = max(0.5, hypot(...va)), t = V > 1.5 ? unit(va) : unit([sin(s.hdg), -0.05, -cos(s.hdg)]), q = 0.5 * rho(s.y) * V * V, qS = q * c.S / c.m, N = across(t, s.hdg); let L = unit(add(s.up, t, -dot(s.up, t))); const R = unit(cross(t, N)), bank = atan2(dot(L, R), dot(L, N)), path = asin(clamp(t[1]));
  // ---- leaning: the stick says how far. With nobody's hand on it the wings come level
  const want = sx * c.bank * (k.free ? 1.7 : 1), rate = clamp((want - bank) * 2.6, -c.roll, c.roll) * min(1, V / (slow(c, s.y, 0) * 0.8 || 1)); s.p += (rate - s.p) * ease(dt, 0.16); const a = s.p * dt, rt = cross(t, L); L = unit(add([L[0] * cos(a), L[1] * cos(a), L[2] * cos(a)], rt, sin(a)));
  // ---- how much lift is asked for
  const vs1 = slow(c, s.y, 0), vs0 = slow(c, s.y, 1), Vi = V; if (c.flap) { const to = Vi < vs1 * 1.3 ? 1 : Vi > vs1 * 1.5 ? 0 : s.flap; s.flap += clamp(to - s.flap, -dt / 5, dt / 5); } const top = c.top + (c.flap || 0) * s.flap; let ask;
  if (c.law === 'path') { if (abs(sy) > 0.04) s.hold = path; else if (abs(s.hold) < 0.02) s.hold *= 1 - ease(dt, 1); if (k.path !== undefined) s.hold = k.path; const lean = max(0.3, dot(L, N)), g = clamp(sy * abs(sy) ** 0.3, -1, 1) * c.g * G * min(1, V / vs0 / 1.4), back = abs(sy) > 0.04 ? 0 : clamp((s.hold - path) * V * 0.9, -4, 5); ask = clamp((G * cos(path) + back) / lean + g, -G, 2.6 * G) / max(qS, 1e-3); }
  else { ask = sy >= 0 ? c.cl0 + (c.top - c.cl0) * sy : c.cl0 + (c.cl0 - c.low) * sy; ask *= 1 + (1 / max(0.6, dot(L, N)) - 1) * 0.55; s.vsl = (s.vsl ?? s.v[1]) + (s.v[1] - (s.vsl ?? s.v[1])) * ease(dt, 2.2); ask -= clamp((s.v[1] - s.vsl) / V * 2.6, -0.3, 0.3) * c.cl0; ask = min(ask, 2.4 * G / max(qS, 1e-3)); } // (the last keeps it from bobbing up and down)
  s.stall = clamp((ask - top) / 0.25, 0, 1); const cl = clamp(ask, -0.6, top); s.cl += (cl - s.cl) * ease(dt, c.tau);
  // ---- thrust and drag
  s.thr += clamp((k.thr ?? s.thr) - s.thr, -dt / 1.2, dt / (c.m > 9000 ? 3.2 : 1.2)); const thin = rho(s.y) / 1.225, T = c.P ? min(c.T, c.P * c.eta / max(V, 8)) * thin ** 0.8 * s.thr : (c.T || 0) * s.thr * thin ** 0.72, mach = V / (340.3 * sqrt(max(0.7515, 1 - 2.2558e-5 * s.y))), wave = c.T && !c.P ? 20 * max(0, mach - 0.8) ** 2.2 : 0, wheels = c.flap && s.flap > 0.5 && (s.agl ?? 1e4) < 700 ? 0.018 : 0;
  const cd = c.cd0 + c.k * s.cl * s.cl + (c.flap ? 0.028 * s.flap : 0) + wheels + wave + s.stall * 0.12 + (c.soft > 9 ? 0.05 * max(0, V / 15 - 1) : 0) + (k.brake ? (c.law === 'path' ? 0.05 : c.len === 6.8 ? 0.045 : 0) : 0);
  const f = [0, 1, 2].map((i) => L[i] * s.cl * qS - t[i] * (cd * qS - T / c.m)); f[1] -= G; s.n = s.cl * qS / G; s.v = add(s.v, f, dt); s.up = L; s.bank = bank; s.path = path; s.V = V; s.mach = mach; s.vs = s.v[1];
  if (hypot(va[0], va[2]) > 2) s.hdg = atan2(va[0], -va[2]); look(s, t); s.dx += s.v[0] * dt; s.dz += s.v[2] * dt; s.y += s.v[1] * dt;
  // ---- the ground
  const g = air.floor(s.dx, s.dz), foot = footOf(s); s.agl = s.y - g.h - foot; if (s.agl > 0) return; s.y = g.h + foot; const into = -dot(s.v, g.n), flat = hypot(s.v[0], s.v[2]); s.sink = into; s.hit = { sink: into, V: flat, bank: abs(bank), wet: !!g.wet, hard: !!g.hard, slope: 1 - g.n[1] };
  if (g.wet && c.law === 'path') { s.done = 'water'; return; } if (g.hard || into > c.land || (c.soft && flat > c.soft && into > 1.2) || (c.law === 'path' && (abs(bank) > 0.5 || g.n[1] < 0.93))) { s.done = 'crash'; return; }
  if (c.soft) { s.done = g.wet ? 'water' : 'landed'; return; } s.on = true; s.touch = into; s.v = [s.v[0], 0, s.v[2]]; s.alpha = clamp(asin(clamp(s.fwd[1])), 0, 0.14); s.up = [0, 1, 0]; s.p = 0; s.hold = 0; s.new = true;
}
const footOf = (s) => s.c.foot ?? (s.c.soft ? 1 : s.c.len * 0.13);
// ---- on its wheels
function roll(s, k, dt, air, w) {
  const c = s.c, g0 = air.floor(s.dx, s.dz), f = [sin(s.hdg), 0, -cos(s.hdg)]; let v = s.v[0] * f[0] + s.v[2] * f[2]; const V = max(0, v - (w[0] * f[0] + w[2] * f[2])), qS = 0.5 * rho(s.y) * V * V * c.S / c.m, vs = slow(c, s.y, 1), sy = clamp(k.y || 0);
  s.flap = min(1, s.flap + dt / 5); s.thr += clamp((k.thr ?? s.thr) - s.thr, -dt / 0.8, dt / (c.m > 9000 ? 2.6 : 1)); const thin = rho(s.y) / 1.225, T = (c.P ? min(c.T, c.P * c.eta / max(V, 8)) : c.T || 0) * s.thr * thin ** 0.75;
  // the nose comes up when it is asked to, or by itself once it is fast enough to fly
  const goes = V > vs * 1.12 && s.thr > 0.55, to = sy > 0.1 && V > vs * 0.8 ? 0.17 * sy : goes ? 0.16 : 0; s.alpha += clamp(to - s.alpha, -0.12 * dt, 0.11 * dt); s.cl = 0.25 + 5.4 * s.alpha + (c.flap || 0) * 0.35; s.cl = min(s.cl, c.top + (c.flap || 0)); const lift = s.cl * qS;
  const wheels = max(0, 1 - lift / G), stop = k.brake || (s.thr < 0.05 && k.thr < 0.05 && !(k.y > 0.1)) ? (c.m > 9000 ? 3 : 2.8) * wheels : 0, slope = (g0.n[0] * f[0] + g0.n[2] * f[2]) * G; let acc = T / c.m - (c.cd0 + 0.045 + c.k * s.cl * s.cl) * qS - (0.018 * G * wheels) * sign(v) + slope; if (stop) acc -= min(stop, abs(v) / dt) * sign(v); if (abs(v) < 0.05 && abs(T / c.m + slope) < 0.018 * G + (stop ? 3 : 0)) { v = 0; acc = 0; }
  v += acc * dt; const turn = clamp(k.x || 0) * min(0.55, 5 / max(abs(v), 5)) * min(1, abs(v) / 2.5); s.hdg += turn * dt; const F = [sin(s.hdg), 0, -cos(s.hdg)]; s.v = [F[0] * v, 0, F[2] * v]; s.dx += s.v[0] * dt; s.dz += s.v[2] * dt; const g = air.floor(s.dx, s.dz); s.vs = (g.h + footOf(s) - s.y) / dt; s.y = g.h + footOf(s); s.agl = 0; s.V = max(V, 0); s.bank = 0; s.path = 0; s.n = 1; s.stall = 0;
  if (g.wet) { s.done = 'water'; return; } if (g.hard && abs(v) > 3) { s.done = 'crash'; s.hit = { V: abs(v), sink: 0, hard: true }; return; }
  const n = g.n, t = unit(add(F, n, -dot(F, n))); s.up = n; look(s, t); if (lift > G * 1.01) { s.on = false; s.up = [0, 1, 0]; s.hold = 0.12; s.v[1] = 0.3; s.y += 0.05; s.left = true; }
}
// ---- the helicopter: the stick says how fast and where to, the lever how fast up or down
function hover(s, k, dt, air, w) {
  const c = s.c, lift = clamp(((k.thr ?? 0.5) - 0.5) * 2), up = abs(lift) < 0.08 ? 0 : (lift - 0.08 * sign(lift)) * 11, sp = clamp(k.y || 0), f = [sin(s.hdg), 0, -cos(s.hdg)]; s.fly = (s.fly || 0) + (sp * c.fast - (s.fly || 0)) * ease(dt, sp ? 2.4 : 1.6); s.p += ((k.x || 0) * (0.9 - 0.45 * min(1, abs(s.fly) / 50)) - s.p) * ease(dt, 0.3); if (!s.on) s.hdg += s.p * dt;
  const to = [f[0] * s.fly + w[0] * 0.25, up + (w[1] || 0) * 0.4, f[2] * s.fly + w[2] * 0.25], was = s.v; if (s.on && up <= 0) { s.v = [0, 0, 0]; s.fly = 0; } else { s.on = false; s.v = was.map((v, i) => v + (to[i] - v) * ease(dt, 0.55)); }
  s.dx += s.v[0] * dt; s.dz += s.v[2] * dt; s.y += s.v[1] * dt; const ahead = (s.v[0] - was[0]) / dt * f[0] + (s.v[2] - was[2]) / dt * f[2]; s.alpha += (clamp(-ahead * 0.07 - s.fly * 0.0032, -0.3, 0.3) - s.alpha) * ease(dt, 0.35); s.bank += (clamp(s.p * abs(s.fly) * 0.03, -0.5, 0.5) - s.bank) * ease(dt, 0.3); s.up = unit([cos(s.hdg) * sin(s.bank), cos(s.bank), sin(s.hdg) * sin(s.bank)]); s.V = hypot(...s.v); s.vs = s.v[1]; s.path = 0; s.n = 1; look(s, [sin(s.hdg), 0, -cos(s.hdg)]);
  const g = air.floor(s.dx, s.dz), foot = footOf(s); s.agl = s.y - g.h - foot; if (s.agl > 0 || s.on) { if (s.on) { s.y = g.h + foot; s.agl = 0; } return; } s.y = g.h + foot; const into = -dot(s.v, g.n); s.hit = { sink: into, V: hypot(s.v[0], s.v[2]), wet: !!g.wet, hard: !!g.hard };
  if (g.wet) { s.done = 'water'; return; } if (into > c.land || hypot(s.v[0], s.v[2]) > 9) { s.done = 'crash'; return; } s.on = true; s.touch = into; s.new = true; s.v = [0, 0, 0]; s.fly = 0;
}
// from a plane into the wingsuit, and from the wingsuit under the canopy: where one is and how fast stays as it is
export function become(s, kind) { const n = start(kind, { y: s.y, v: 1, hdg: s.hdg }); n.v = s.v.slice(); n.up = kind === 'chute' ? [0, 1, 0] : s.up.slice(); n.vsl = s.v[1]; n.cl = kind === 'chute' ? 0.1 : n.c.cl0; n.agl = s.agl; look(n, unit(s.v)); return n; }

// ---------------------------------------------------------------- the pilot who can take over: { x, y, thr, path } toward a height and a heading, or down onto a runway
//   to: { hdg, alt }      or a runway from here: { x, z: metres to its beginning (east, south), hdg, h: its height, long }
export function pilot(s, to) {
  const c = s.c, V = s.V, wrap = (a) => atan2(sin(a), cos(a)), turnTo = (h) => clamp(wrap(h - atan2(s.v[0], -s.v[2])) * 1.5 / c.bank, -0.6, 0.6); let hdg = to.hdg, alt = to.alt, v = cruise(c, s.y), path = null, thr = null, stage = 'way';
  if (to.long) { const f = [sin(to.hdg), -cos(to.hdg)], back = to.x * f[0] + to.z * f[1], side = to.x * f[1] - to.z * f[0], far = hypot(to.x, to.z), vr = approach(c); // back: how far before its beginning, side: how far right of its line
    if (s.on) return { x: clamp(wrap(to.hdg - s.hdg) * 2 - clamp(side * 0.03, -0.3, 0.3)), y: 0, thr: 0, brake: true, stage: 'down' }; const off = abs(wrap(to.hdg - atan2(s.v[0], -s.v[2]))), out = max(4500, V * 75);
    if (back > 0 && back < out * 1.6 && abs(side) < back * 0.5 + 200 && off < 1.2 || (s.fin && back > -to.long * 0.7)) { s.fin = true; stage = 'final'; hdg = to.hdg - clamp(side * 0.0012 + 0, -0.5, 0.5); const aim = to.h + max(0, back + 330) * 0.0524, high = s.y - s.agl0; path = clamp(-0.0524 + (aim - (s.y - footOf(s))) / max(400, V * 7), -0.11, 0.05); v = vr; if (s.agl < max(3.5, V * 0.18 - 2)) { path = -0.012; thr = 0; hdg = to.hdg - clamp(side * 0.004, -0.06, 0.06); } }
    else { s.fin = false; const bx = to.x - f[0] * out, bz = to.z - f[1] * out, d = hypot(bx, bz); hdg = atan2(bx, -bz); if (back < out && off > 1.2 && abs(side) < 2500 && back > -9000) hdg = to.hdg + PI + (side > 0 ? -0.5 : 0.5) * (abs(side) < 2500 ? 1 : 0); alt = to.h + 0.0524 * out + min(9000, max(0, (d - 4000) * 0.05)); if (d < 26000) v = min(v, vr * 1.35); stage = far > 26000 ? 'way' : 'near'; } }
  if (path === null) path = clamp((alt - s.y) / max(500, V * 14), -0.07, c.T || c.P ? 0.11 : -0.02); if (thr === null) thr = clamp(s.thr + (v - V) * 0.05 + (path - s.path) * 0.6 + 0 - (s.ap ? (V - s.ap) * 1.6 : 0)); s.ap = V; return { x: turnTo(hdg), y: 0, thr: clamp(thr, 0, 1), path, stage, brake: V > v * 1.12 && path < 0 };
}
// ---------------------------------------------------------------- the air over hills and on a warm day: how fast it rises. wind: [east, south] m/s, rise: [east, south] metres up a metre, agl
export const ridge = (wind, rise, agl) => clamp((wind[0] * rise[0] + wind[1] * rise[1]) * 0.85, -3.5, 5) * exp(-max(0, agl) / 210) * min(1, 0.35 + max(0, agl) / 25);
// rising air in columns, each where the ground has it: a cell of `size` metres holds one or none. It is the same for everybody, at the same place
export const chance = (i, j, n = 0) => { let h = (i * 374761393 + j * 668265263 + n * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function thermals(x, z, sun, size = 1300, out = []) { out.length = 0; const a = Math.floor(x / size), b = Math.floor(z / size); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) if (chance(i, j) < 0.62 * sun) out.push({ x: (i + 0.2 + 0.6 * chance(i, j, 1)) * size, z: (j + 0.2 + 0.6 * chance(i, j, 2)) * size, r: 95 + 85 * chance(i, j, 3), w: (1.9 + 2 * chance(i, j, 4)) * sun }); return out; }
export const rising = (T, x, z, agl, lid) => { let w = 0; const tall = min(1, max(0, agl) / 120) * clamp((lid - agl) / 250, 0, 1); for (const t of T) { const d = hypot(x - t.x, z - t.z) / t.r; if (d < 2.4) w += t.w * (exp(-d * d * 1.3) - 0.14 * exp(-((d - 1.5) ** 2) * 4)); } return (w - 0.12) * tall; };
