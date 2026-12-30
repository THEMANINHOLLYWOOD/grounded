// The waves of a water, as numbers: how much of each length there is, which way it runs and how fast. Nothing here draws,
// and nothing here knows of the game: a wind, how far it has blown over open water, how deep that is and a seed go in, and
// out come the waves of a few squares of sea, each square a different size, which waves.js moves on the graphics card and
// float.js in the script. The same numbers give the same sea, wave for wave, on every machine.
//
// How much: the North Sea measurements every wave model since is built on (JONSWAP, Hasselmann and others 1973), cut down
// where the water is shallow (TMA, Bouws and others 1985). Which way: about the wind, closely for the longest and loosely
// for the short ones (Hasselmann, Dunckel and Ewing 1980). How fast: gravity, the depth, and for ripples the water's skin.
// Everything is in metres and seconds, and in the wind's own frame: x runs with the wind, z across it to the right.
export const G = 9.81;
const SKIN = 7.4e-5, TAU = Math.PI * 2; // (SKIN: surface tension over density)
export const LOOP = 120; // seconds after which a sea is where it was: every wave's speed is set to the nearest that fits

// Dice that fall the same way for the same seed (Park and Miller's), as pairs from the bell curve.
export function dice(seed) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1; const next = () => (s = (s * 48271) % 2147483647) / 2147483647;
  return { next, bell(out) { const r = Math.sqrt(-2 * Math.log(next())), a = TAU * next(); out[0] = r * Math.cos(a); out[1] = r * Math.sin(a); return out; } };
}

// How fast a wave of the number k (2 pi over its length) runs through its cycle, in water `depth` deep.
export const pace = (k, depth = Infinity) => Math.sqrt((G * k + SKIN * k * k * k) * Math.tanh(Math.min(20, k * depth)));

// A sea in a few words. `wind`: metres a second, ten metres up; `fetch`: metres of open water it has come over; `depth`;
// `swell`: how high the old waves from far away stand (their highest third, metres), how long they are and how far they
// run to the side of the wind. Back come those, and what the wind makes of it: the frequency most of it is in (`peak`),
// how long and how high the wind's own waves are, and how much of the finest ripple there is (`ripple`: under a breath of
// wind there is none, and the water is glass).
export function seaOf({ wind = 6, fetch = 20000, depth = Infinity, swell = 0, swellLength = 80, swellWay = 0.5, seed = 1 } = {}) {
  const U = Math.max(0.3, wind), F = Math.max(30, fetch);
  // (a sea that has had all the room it wants grows no further)
  const peak = Math.max(22 * Math.cbrt((G * G) / (U * F)), (0.855 * G) / U), alpha = Math.max(0.0081, 0.076 * ((U * U) / (F * G)) ** 0.22), t = Math.min(1, Math.max(0, (U - 0.8) / 3.2)), ripple = t * t * (3 - 2 * t);
  const sea = { wind: U, fetch: F, depth, swell, swellLength, swellWay, seed, peak, alpha, ripple, length: (TAU * G) / (peak * peak) };
  let m0 = 0; for (let i = 0, w = peak * 0.4; i < 400; i++) { const d = w * 0.012; m0 += windPart(sea, w) * d; w += d; }
  sea.high = 4 * Math.sqrt(m0); sea.stands = Math.hypot(sea.high, swell); return sea; // (`stands`: with the swell under them)
}

// The height squared that the wind's waves of each frequency hold, per radian a second.
function windPart({ peak, alpha, depth }, w) {
  const r = Math.exp(-((w / peak - 1) ** 2) / (2 * (w > peak ? 0.0081 : 0.0049))), deep = w * Math.sqrt(depth / G), shallow = deep >= 2 ? 1 : deep <= 1 ? 0.5 * deep * deep : 1 - 0.5 * (2 - deep) ** 2;
  return alpha * G * G * w ** -5 * Math.exp(-1.25 * (peak / w) ** 4) * 3.3 ** r * shallow;
}
// ... and the swell's: a narrow hump about its own frequency.
function swellPart({ swell, swellLength }, w) { if (!(swell > 0)) return 0; const at = Math.sqrt((TAU * G) / swellLength), wide = 0.07 * at; return ((swell * swell) / 16 / (wide * Math.sqrt(TAU))) * Math.exp(-0.5 * ((w - at) / wide) ** 2); }

// How the waves of one frequency are shared out over the directions, `a` off their own: cos^2s of the half angle.
const loose = (s, a) => { const c = Math.cos(a / 2); return c <= 0 ? 0 : (c ** (2 * s) * Math.sqrt(s + 0.25 + 1 / (32 * s + 14.64))) / (2 * Math.sqrt(Math.PI)); };
function windWay({ peak, wind }, w, a) {
  const f = w / peak, s = f < 1 ? 6.97 * f ** 4.06 : 9.77 * f ** (-2.33 - 1.45 * (Math.min(4, (wind * peak) / G) - 1.17)); return loose(Math.max(0.9, s), a);
}

// The height squared in a square metre of wave numbers about (kx, kz).
export function energy(sea, kx, kz) {
  const k = Math.hypot(kx, kz); if (k < 1e-6) return 0;
  const deep = Math.min(20, k * sea.depth), w = pace(k, sea.depth), th = Math.tanh(deep), sech2 = 1 - th * th, a = Math.atan2(kz, kx);
  const slope = ((G + 3 * SKIN * k * k) * th + (G * k + SKIN * k * k * k) * (deep >= 20 ? 0 : sea.depth * sech2)) / (2 * w); // dw/dk
  let off = a - sea.swellWay; off = Math.atan2(Math.sin(off), Math.cos(off));
  // (the finest go out with the wind that makes them, and end where water's own thickness smooths them)
  const fine = 1 - (1 - sea.ripple) * Math.min(1, Math.max(0, (k - 3) / 12)), last = Math.exp(-((k * 0.0065) ** 2));
  return ((windPart(sea, w) * windWay(sea, w, a) * fine + swellPart(sea, w) * loose(26, off)) * slope * last) / k;
}

// A square of sea lies beside itself again and again, and where the land has taken the largest waves off a water one would see the smaller squares in rows. So
// all but the largest are laid down bent: `bend` says how far the place that is read lies from the place (u, v) on the water, metres, for a square of L metres. The
// waves run along with it: they turn by a few degrees and are up to a sixth longer or shorter, as they are over uneven ground. The same formula for the shader: BEND_GLSL.
const FAR = 0.3, OVER = 1.8; // (in squares: how far at most, and how long the bends are, over 2 pi)
export function bend(u, v, L, out = [0, 0]) { const a = u / (OVER * L), b = v / (OVER * L); out[0] = FAR * L * Math.sin(b + 1.3 * Math.sin(0.61 * a)); out[1] = FAR * L * Math.sin(0.93 * a + 1.1 * Math.sin(0.7 * b + 2)); return out; }
export const BEND_GLSL = `vec2 waveBend( vec2 at, float L ) { vec2 a = at / ( ${OVER.toFixed(2)} * L ); return ${FAR.toFixed(2)} * L * vec2( sin( a.y + 1.3 * sin( 0.61 * a.x ) ), sin( 0.93 * a.x + 1.1 * sin( 0.7 * a.y + 2.0 ) ) ); }`;

// Which waves each square holds: from `from` to `to` (wave numbers), so that every wave is in one of them and in one only.
// The longest that a smaller square takes fit into it LEAST times, or one would see it repeat.
export const LEAST = 6;
export function cuts(n, sizes) {
  return sizes.map((L, j) => ({ from: j ? (TAU / L) * LEAST : 0, to: j < sizes.length - 1 ? (TAU / sizes[j + 1]) * LEAST : ((Math.PI * n) / L) * 0.97 }));
}

// One square of sea, L metres to a side, as n by n waves that fit into it: for each wave k its own amplitude, and the
// conjugate of the one that runs the other way (`waves`: four numbers), and its frequency (`paces`), which fits LOOP.
// `lean`: how much of the square of its slopes lies along the wind and how much across it; `pinch`: the same of how far the
// surface is pushed together and pulled apart; `rise`: of its height.
export function square(sea, { n, L, from, to }, seed, loop = LOOP) {
  const own = new Float32Array(n * n * 2), waves = new Float32Array(n * n * 4), paces = new Float32Array(n * n), { bell } = dice(seed), d = TAU / L, pair = [0, 0], half = n / 2, beat = TAU / loop;
  let along = 0, across = 0, rise = 0, pinch = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    bell(pair); const a = i < half ? i : i - n, b = j < half ? j : j - n, kx = a * d, kz = b * d, k = Math.hypot(kx, kz), o = j * n + i;
    if (k < 1e-6 || k < from || k >= to || i === half || j === half) continue;
    paces[o] = Math.max(1, Math.round(pace(k, sea.depth) / beat)) * beat;
    const tall = 0.5 * Math.sqrt(energy(sea, kx, kz)) * d; own[o * 2] = pair[0] * tall; own[o * 2 + 1] = pair[1] * tall;
    const e = 2 * (own[o * 2] ** 2 + own[o * 2 + 1] ** 2); rise += e; along += e * kx * kx; across += e * kz * kz; pinch += e * k * k;
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i, back = ((n - j) % n) * n + ((n - i) % n);
    waves[o * 4] = own[o * 2]; waves[o * 4 + 1] = own[o * 2 + 1]; waves[o * 4 + 2] = own[back * 2]; waves[o * 4 + 3] = -own[back * 2 + 1];
  }
  return { n, L, from, to, waves, paces, rise, lean: [along, across], pinch };
}

// All the squares of a sea, and what is finer than the finest of them, which is seen only as roughness (`rest`, along and
// across): what is missing there from the slopes that Cox and Munk read off the sun's glitter from the air (1954), and more
// of it along the wind than across.
export function squares(sea, { n = 256, sizes = [560, 61, 5.3], loop = LOOP } = {}) {
  const list = cuts(n, sizes).map((c, j) => square(sea, { n, L: sizes[j], ...c }, sea.seed * 7919 + j * 104729, loop));
  const held = list.reduce((sum, s) => sum + s.lean[0] + s.lean[1], 0), left = Math.max(0.0012 + 0.0016 * sea.ripple, (0.003 + 0.00512 * sea.wind) * sea.ripple - held);
  return { sea, n, list, loop, rest: [left * 0.58, left * 0.42] };
}

// How far the surface has to be pushed together at a place before a wave breaks there, so that at any moment `share` of a
// square's water is breaking: the surface's own stretch is spread like a bell curve of the width sqrt(pinch) x chop.
export function breaksAt(share, pinch, chop) {
  const p = Math.min(0.5, Math.max(1e-9, share)), t = Math.sqrt(-2 * Math.log(p)), z = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t ** 3);
  return 1 - z * chop * Math.sqrt(pinch);
}
// The share of open water that is white under a wind (Monahan and O'Muircheartaigh 1980).
export const whiteShare = (wind) => Math.min(0.12, 3.84e-6 * wind ** 3.41);
