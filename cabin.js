// "Step inside": a walk-through 3D model of one flight's cabin. The real seat layout of that airline and aircraft
// type, with seats filled to an ESTIMATE of how full the flight is. Four exports:
//   layoutCabin(config, type)             pure: where every seat, row, cabin and aisle is, in metres
//   fillSeats(total, pct, seed, layout?)  pure: which seats are taken, the same every time for the same seed
//   buildCabinScene(THREE, layout, occ)   the three.js objects, built without a DOM or a renderer (so node can test it)
//   openCabin(opts)                       the full-screen overlay: renderer, camera walk, tiny HUD
// Axes: x across (0 = centreline, seat A on -x, which is the left side of the aircraft when you face the nose),
// y up from the floor, z along the cabin (0 = front of the first row, growing toward the tail). Seats face -z.
// three.js is only imported inside openCabin (by its bare name, through the page's import map), so that node can
// import this file for the test without resolving 'three'.

import { studio, balance, seatCloth, paper, dress, Finish } from './render.js';
const IN = 0.0254, GAP = 1.2, D = 0.59, TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, sstep = t => (t = clamp(t, 0, 1), t * t * (3 - 2 * t));
const mix = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
const PREMIUM = /first|business|polaris|delta one|mint|flagship|suite|big front|ascent|premium (select|plus|economy)/i, ROOMY = /plus|extra|comfort|evenmore|preferred|premium/i;
// seat classes: the widest slot a seat may take, the gap to its neighbour, the seat's own width limits, the aisle, and how much deeper the seat is
const CLS = { eco: { slotMax: .52, gap: .02, wMax: .5, wMin: .4, aisle: .5, zs: 1 }, first: { slotMax: .74, gap: .08, wMax: .62, wMin: .46, aisle: .6, zs: 1.1 }, suite: { slotMax: 1.15, gap: .26, wMax: .62, wMin: .5, aisle: .6, zs: 1.2 } };
// airframe families: default cabin width, how much of the aircraft's length the cabin may take, the space ahead of row 1 and behind the last row
const BODY = { narrow: { W: 3.5, len: .76, front: 2, rear: 1.5, bins: 1, walls: 1 }, wide: { W: 5.8, len: .79, front: 2, rear: 1.5, bins: 1, walls: 1 }, freighter: { W: 5.6, len: .79, front: 2, rear: 1.5, bins: 0, walls: 1 },
  regional: { W: 2.7, len: .64, front: 1.8, rear: 1.2, bins: 1, walls: 1 }, turboprop: { W: 2.5, len: .62, front: 1.6, rear: 1, bins: 1, walls: 1 }, bizjet: { W: 2, len: .5, front: 1.1, rear: .7, bins: 0, walls: 1 }, piston: { W: 1.05, len: .5, front: .9, rear: .6, bins: 0, walls: 0 } };

// ───────────────────────────────────────── layout (pure)
// "3-3" -> [3, 3]. A single block gets an empty partner so there is still one aisle beside it.
function parseBlocks(s) { const b = String(s || '').split('-').map(n => parseInt(n, 10)).filter(n => n > 0); if (!b.length) b.push(1, 1); if (b.length === 1) b.push(0); return b; }
// Seat letters the way airlines print them: the widest cabin sets the alphabet (no I), narrower cabins keep the
// window letters and skip the ones in between (A B - E F in a 2-2 first cabin ahead of 3-3 economy).
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function letters(blocks, ref) {
  const own = bl => { let k = 0; return bl.map(n => Array.from({ length: n }, () => ABC[k++ % ABC.length])); }, R = own(ref);
  if (blocks.length !== ref.length || blocks.some((n, i) => n > ref[i])) return own(blocks).flat();
  return blocks.flatMap((n, i) => { const L = R[i], m = L.length, h = n >> 1; return n === m ? L : i === 0 ? L.slice(0, n) : i === blocks.length - 1 ? L.slice(m - n) : [...L.slice(0, h), ...(n & 1 ? [L[m >> 1]] : []), ...L.slice(m - h)]; });
}
// No published layout for this airline and type: a typical one for the airframe family.
function genericConfig(t) {
  const n = Math.max(0, Math.round(t?.typical_seats ?? 150)), body = t?.body || 'narrow', W = t?.cabin_width_m || 0, c = [];
  const add = (name, seats, layout, pitch_in, x) => { if (seats > 0) c.push({ name, seats, layout, pitch_in, ...x }); };
  if (body === 'freighter' || !n) return { seats: 0, cabins: c };
  if (body === 'wide') {
    const eco = !W ? '3-3-3' : W < 5 ? '2-3-2' : W < 5.4 ? '2-4-2' : W < 5.8 ? '3-3-3' : '3-4-3', pe = eco === '3-4-3' ? '2-4-2' : eco === '2-3-2' ? '2-2-2' : '2-3-2', pn = parseBlocks(pe).reduce((a, b) => a + b, 0);
    const biz = Math.round(n * .11 / 4) * 4, prem = Math.round(n * .08 / pn) * pn;
    add('Business', biz, '1-2-1', null, { lie_flat: true }); add('Premium Economy', prem, pe, 38); add('Economy', n - biz - prem, eco, 31);
  } else if (body === 'bizjet') add('Cabin', n, '1-1', 45, { cls: 'first' });
  else if (body === 'piston') add('Cabin', n, '1-1', 36);
  else if (body === 'regional' || body === 'turboprop') {
    if (n < 20) add('Cabin', n, '1-1', 38, { cls: 'first' });
    else { const eco = W && W < 2.3 ? '1-2' : '2-2', f = n >= 70 && eco === '2-2' ? 12 : 0; add('First', f, '1-2', 37); add('Economy', n - f, eco, 31); }
  } else { const f = n > 100 ? clamp(Math.round(n * .09 / 4) * 4, 8, 20) : 0; add('First', f, '2-2', 37); add('Economy', n - f, W && W < 3.4 ? '2-3' : '3-3', 31); }
  return { seats: n, cabins: c };
}

export function layoutCabin(config, type) {
  if (Array.isArray(config)) config = config[0];
  const generic = !(config && Array.isArray(config.cabins) && config.cabins.some(c => c && c.seats > 0)), cfg = generic ? genericConfig(type) : config;
  const cin = cfg.cabins.filter(c => c && c.seats > 0).map(c => { const blocks = parseBlocks(c.layout); return { src: c, blocks, n: blocks.reduce((a, b) => a + b, 0) }; });
  const maxAb = cin.reduce((m, c) => Math.max(m, c.n), 1), ref = (cin.find(c => c.n === maxAb) || { blocks: [1, 1] }).blocks, want = cin.reduce((a, c) => a + c.src.seats, 0);
  const body = BODY[type?.body] ? type.body : maxAb >= 7 ? 'wide' : maxAb <= 4 && want <= 110 ? 'regional' : 'narrow', B = BODY[body];
  const W = type?.cabin_width_m > 0 ? type.cabin_width_m : B.W, H = body === 'wide' || body === 'freighter' ? 2.4 : body === 'narrow' ? 2.15 : body === 'piston' ? 1.22 : clamp(.55 + .6 * W, 1.25, 2);
  const avail = W - 2 * (W < 1.4 ? .03 : .06);
  // class and seat pitch of each cabin. Premium = lie-flat, fewer seats across than the widest cabin, or named so.
  for (const c of cin) {
    const s = c.src, p = s.pitch_in > 0 ? s.pitch_in * IN : null;
    c.premium = !!s.lie_flat || c.n < maxAb || PREMIUM.test(s.name || '') || s.cls === 'first' || s.cls === 'suite';
    const suite = s.lie_flat || (p ?? 0) >= 1.4 || (p == null && c.premium && c.blocks[0] === 1 && c.n <= 4 && maxAb >= 6);
    c.cls = CLS[s.cls] ? s.cls : suite ? 'suite' : c.premium ? 'first' : 'eco';
    c.pitch = c.cls === 'suite' ? Math.max(1.5, p ?? 1.9) : Math.max(.72, p ?? (c.cls === 'first' ? .97 : ROOMY.test(s.name || '') ? .86 : .79));
    c.rows = s.rows > 0 && !s.rows_est && s.rows <= s.seats && s.rows * c.n >= s.seats ? s.rows : Math.ceil(s.seats / c.n);
  }
  // A galley gap and a divider where the class changes. Extra-legroom rows are part of economy: no wall, just more pitch.
  const hard = i => i > 0 && (cin[i].premium || cin[i - 1].premium || cin[i].src.layout !== cin[i - 1].src.layout);
  // If the rows would not fit in the fuselage, close up the suites first (to 1.5 m), then everything else a little (never under 0.72 m).
  const lenOf = f => cin.reduce((a, c) => a + (f(c) ? c.rows * c.pitch : 0), 0), room = type?.length_m > 0 ? type.length_m * B.len - cin.reduce((a, c, i) => a + (hard(i) ? GAP : 0), 0) : Infinity;
  let over = lenOf(() => 1) - room;
  if (over > 0) { const sr = cin.reduce((a, c) => a + (c.cls === 'suite' ? c.rows : 0), 0); if (sr) for (const c of cin) if (c.cls === 'suite') c.pitch = Math.max(1.5, c.pitch - over / sr); over = lenOf(() => 1) - room; }
  if (over > 0) { const rest = lenOf(c => c.cls !== 'suite'), f = rest > 0 ? Math.max(0, (rest - over) / rest) : 1; for (const c of cin) if (c.cls !== 'suite') c.pitch = Math.max(.72, c.pitch * f); }

  const seats = [], rows = [], cabins = []; let z = 0, rn = 0;
  cin.forEach((c, ci) => {
    if (hard(ci)) z += GAP;
    // across: every seat gets a slot; what is left over widens the aisle. A too-narrow cabin squeezes the aisle before
    // the seats: first to a slim 0.34 m, then (two seats side by side in a light aircraft) to almost nothing.
    const K = CLS[c.cls], nA = c.blocks.length - 1, want = c.cls === 'eco' ? .44 : .5; let aw = K.aisle, slot = (avail - nA * aw) / c.n;
    if (slot < want) { aw = clamp((avail - c.n * want) / nA, .34, aw); slot = (avail - nA * aw) / c.n; }
    if (slot < .42) { aw = clamp((avail - c.n * .42) / nA, .1, aw); slot = (avail - nA * aw) / c.n; }
    slot = Math.min(slot, K.slotMax); aw = Math.min(.9, aw + Math.max(0, avail - c.n * slot - nA * aw) / nA);
    const w = Math.min(K.wMax, Math.max(slot - K.gap, Math.min(slot - .03, K.wMin))), d = D * K.zs, L = letters(c.blocks, ref), row = [], ax = [];
    let x = -(c.n * slot + nA * aw) / 2, col = 0;
    c.blocks.forEach((nb, b) => {
      for (let i = 0; i < nb; i++, col++) row.push({ x: x + slot * (i + .5), col, letter: L[col], kind: (b === 0 && i === 0) || (b === nA && i === nb - 1) ? 'w' : (i === 0 && b > 0) || (i === nb - 1 && b < nA) ? 'a' : 'm' });
      x += nb * slot; if (b < nA) { ax.push(x + aw / 2); x += aw; }
    });
    // seats this cabin has fewer than rows x across: from the last row when the row count is our own; from every other row when the seat map gives more rows (staggered suites)
    const cut = new Array(c.rows).fill(0), ord = [...cut.keys()].sort((p, q) => (q & 1) - (p & 1) || q - p); let def = c.rows * c.n - c.src.seats;
    if (c.rows === Math.ceil(c.src.seats / c.n)) cut[c.rows - 1] = def;
    else for (let i = 0; def > 0 && i < c.rows * c.n; i++) { const r = ord[i % c.rows], t = Math.min(def, 2, c.n - 1 - cut[r]); cut[r] += t; def -= t; }
    const z0 = z, drop = row.map((_, i) => i & 1 ? c.n - 1 - (i >> 1) : i >> 1);   // window seats go first, alternating sides
    for (let r = 0; r < c.rows; r++) {
      rn++; const zc = z0 + (r + 1) * c.pitch - d / 2 - .03, out = new Set(drop.slice(0, cut[r])); rows.push({ n: rn, z: zc, cabin: ci });
      row.forEach((s, i) => { if (!out.has(i)) seats.push({ x: s.x, z: zc, row: rn, col: s.col, letter: s.letter, cabin: ci, w, d, pitch: c.pitch, slot, kind: s.kind }); });
    }
    z = z0 + c.rows * c.pitch;
    cabins.push({ name: c.src.name || 'Cabin', seats: c.src.seats, layout: c.src.layout || c.blocks.join('-'), z0, z1: z, premium: c.premium, cls: c.cls, pitch: c.pitch, rows: c.rows, aisles: ax, aisleW: aw, slot, w, zs: K.zs, hard: hard(ci) });
  });
  const main = cabins.reduce((m, c, i) => c.seats > (cabins[m]?.seats ?? -1) ? i : m, 0), length = z || 6;
  return { seats, rows, cabins, aisles: cabins.length ? cabins[main].aisles.slice() : [0], width: W, length, total: seats.length, generic, body, height: H, eye: Math.min(1.58, H * .78, H - .2), ends: [-B.front, length + B.rear], main, maxAbreast: maxAb };
}

// ───────────────────────────────────────── who sits where (pure)
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
function rnd(h, i) { let x = (h ^ Math.imul(i + 1, 0x9E3779B1)) >>> 0; x = Math.imul(x ^ x >>> 16, 0x85EBCA6B); x = Math.imul(x ^ x >>> 13, 0xC2B2AE35); return ((x ^ x >>> 16) >>> 0) / 4294967296; }
const KIND = { w: 0, a: .06, m: .5 };
// Every seat gets a score (a seeded random number, plus a penalty for middle seats and for sitting far back, minus a
// bonus in premium cabins); the lowest scores are the taken seats. So a higher load only ever adds people.
// Pass the layout (as the first or the fourth argument) for the seat-aware version; with a bare number it only prefers the front.
export function fillSeats(total, pct, seed, layout) {
  if (total && typeof total === 'object') { layout = total; total = layout.total; }
  const n = Math.max(0, total | 0), out = new Uint8Array(n);
  if (pct == null || !isFinite(pct) || !n) return out;
  const k = clamp(Math.round(n * pct / 100), 0, n), h = hash(String(seed ?? '')), S = layout && layout.seats && layout.seats.length === n ? layout.seats : null, len = S ? layout.length || 1 : 1, score = new Float64Array(n);
  for (let i = 0; i < n; i++) score[i] = rnd(h, i) + (S ? KIND[S[i].kind] + .22 * S[i].z / len - (layout.cabins[S[i].cabin].premium ? .3 : 0) : .22 * i / n);
  const order = Array.from(out.keys()).sort((a, b) => score[a] - score[b] || a - b);
  for (let i = 0; i < k; i++) out[order[i]] = 1;
  return out;
}

// ───────────────────────────────────────── geometry by hand (plain arrays, no THREE)
// A mesh under construction: positions, a colour per vertex, triangle indices. Normals are computed from the winding later.
function mk() { const p = [], c = [], ix = []; return { p, c, ix, v(x, y, z, k) { p.push(x, y, z); c.push(k[0], k[1], k[2]); return p.length / 3 - 1; }, t(a, b, d) { ix.push(a, b, d); }, q(a, b, d, e) { ix.push(a, b, d, a, d, e); } }; }
// A block from x0..x1, y0..y1, z0..z1 whose top can lean back (seat backs). Corner i = ix + 2*iy + 4*iz; faces are wound to point outward.
const FACES = [[1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [0, 1, 5, 4], [4, 5, 7, 6], [0, 2, 3, 1]];
function box(g, x0, x1, y0, y1, z0, z1, k, lean = 0) { for (const f of FACES) g.q(...f.map(i => g.v(i & 1 ? x1 : x0, i & 2 ? y1 : y0, (i & 4 ? z1 : z0) + (i & 2 ? lean : 0), k))); }
// A turned shape around a vertical axis, wider than deep: rings of [y, radius 0..1, z of the axis], closed by a point above and/or below.
function lathe(g, rings, seg, ax, az, k, top, bot) {
  const b = g.p.length / 3, m = rings.length;
  for (const [y, r, zc] of rings) for (let s = 0; s < seg; s++) { const a = s / seg * TAU; g.v(ax * r * Math.cos(a), y, zc + az * r * Math.sin(a), k); }
  for (let j = 0; j < m - 1; j++) for (let s = 0; s < seg; s++) { const a = b + j * seg + s, e = b + j * seg + (s + 1) % seg; g.t(a, a + seg, e); g.t(e, a + seg, e + seg); }
  if (top) { const t = g.v(0, top[0], top[1], k); for (let s = 0; s < seg; s++) g.t(b + (m - 1) * seg + s, t, b + (m - 1) * seg + (s + 1) % seg); }
  if (bot) { const t = g.v(0, bot[0], bot[1], k); for (let s = 0; s < seg; s++) g.t(b + s, b + (s + 1) % seg, t); }
}
// One seat, 1 unit wide (the instance scales x to the seat's width and z to its depth), standing on the floor, facing -z.
function seatGeo() { const g = mk(), A = [1, 1, 1], B = [.8, .8, .8], C = [.9, .9, .9];
  box(g, -.4, .4, 0, .4, -.175, .185, B);                  // plinth
  box(g, -.46, .46, .4, .5, -.295, .165, A);               // cushion
  box(g, -.46, .46, .44, 1.16, .135, .225, A, .07);        // back, leaning 7 cm
  box(g, -.5, -.455, .36, .615, -.255, .205, C); box(g, .455, .5, .36, .615, -.255, .205, C);   // side panels with the armrests on top
  return g; }
// The small orange tab over the headrest of the row you stand at.
function tabGeo() { const g = mk(); box(g, -.17, .17, 1.128, 1.168, .197, .302, [1, 1, 1], .004); return g; }
// A lie-flat suite around the seat: a shell behind, two low wings, and the footwell ahead. 1 unit wide = the seat's slot.
function podGeo() { const g = mk(), A = [.95, .95, .95]; box(g, -.5, .5, 0, 1.22, .31, .345, A); box(g, -.5, -.47, 0, .98, -.12, .31, A); box(g, .47, .5, 0, .98, -.12, .31, A); box(g, -.3, .3, 0, .44, -.82, -.56, [.86, .86, .86]); return g; }
// A seated person in metres: rounded torso leaning with the seat back, lap and shins as two soft blocks. The head is its own mesh so it can stay grey.
function bodyGeo() { const g = mk(), B = [.8, .8, .8];
  lathe(g, [[.5, .86, .03], [.58, .97, .04], [.72, 1, .056], [.86, 1, .073], [.95, .9, .084], [1, .6, .09]], 10, .185, .108, [1, 1, 1], [1.03, .093]);
  box(g, -.165, .165, .5, .62, -.37, .04, B); box(g, -.165, .165, .08, .56, -.42, -.3, B); return g; }
function headGeo() { const g = mk(), r = []; for (let j = 1; j < 6; j++) { const f = -Math.PI / 2 + j * Math.PI / 6; r.push([1.135 + .105 * Math.sin(f), Math.cos(f), .095]); } lathe(g, r, 10, .094, .1, [1, 1, 1], [1.24, .095], [1.03, .095]); return g; }

// The fuselage cross-section: widest (half-width a) at height yc, a rounded-square arch up to the ceiling at H, and a
// shallow curve down to the floor. hi(x) = ceiling above x, lo(x) = where the wall meets or replaces the floor, wall(y) = half-width at height y.
function shape(L) {
  const a = L.width / 2, H = L.height, yc = Math.min(.9, H * .4), n = 2.6, phi = .38, b = yc / Math.sin(phi), xf = a * Math.cos(phi);
  return { a, H, yc, n, phi, b, xf,
    hi: x => yc + (H - yc) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x) / a), n)), 1 / n),
    lo: x => Math.abs(x) <= xf ? 0 : yc - b * Math.sqrt(Math.max(0, 1 - (x / a) ** 2)),
    wall: y => y >= yc ? a * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, (y - yc) / (H - yc)), n)), 1 / n) : a * Math.sqrt(Math.max(0, 1 - ((yc - y) / b) ** 2)) };
}
// Where aisle k runs at depth z: [x, half-width]. Straight inside a cabin, an eased sidestep in the gap between two cabins.
function track(L) {
  const C = L.cabins, n = Math.max(1, ...C.map(c => c.aisles.length)), get = (c, k) => c.aisles[Math.min(k, c.aisles.length - 1)] ?? 0;
  return { n, at(z, k) {
    if (!C.length) return [0, .25];
    let i = 0; while (i < C.length - 1 && z > C[i].z1) i++;
    const c = C[i], p = C[i - 1]; if (!p || z >= c.z0) return [get(c, k), c.aisleW / 2];
    const t = sstep((z - p.z1) / (c.z0 - p.z1)); return [lerp(get(p, k), get(c, k), t), lerp(p.aisleW, c.aisleW, t) / 2];
  } };
}
// Everything that does not move, as one unlit mesh with baked colours: shell, floor and aisle carpet, dividers and
// bulkheads, overhead bins, windows, ceiling light strips. Drawn double-sided, so the winding here never matters.
function roomGeo(L, S, T, P) {
  const g = mk(), [zA, zB] = L.ends, { a, H, yc } = S, C = L.cabins, B = BODY[L.body], len = L.length;
  // shell: one strip around the section, front to back
  const K = 48, b0 = 0;
  for (let k = 0; k <= K; k++) {
    const t = lerp(-S.phi, Math.PI + S.phi, k / K), c = Math.cos(t), s = Math.sin(t), up = t >= 0 && t <= Math.PI;
    const x = up ? a * Math.sign(c) * Math.pow(Math.abs(c), 2 / S.n) : a * c, y = up ? yc + (H - yc) * Math.pow(Math.max(0, s), 2 / S.n) : yc + S.b * s;
    const col = y < yc ? mix(P.kick, P.wall, sstep(y / yc)) : mix(P.wall, P.ceil, sstep((y - yc) / (H - yc) * 1.2 - .2));
    g.v(x, y, zA, col); g.v(x, y, zB, col);
  }
  for (let k = 0; k < K; k++) { const i = b0 + 2 * k; g.t(i, i + 1, i + 2); g.t(i + 2, i + 1, i + 3); }
  // floor: bands between the walls and the aisles, and the carpet of each aisle, cut at every place the aisles shift
  const zs = [zA]; C.forEach((c, i) => { if (i && c.z0 > C[i - 1].z1 + 1e-6) for (let j = 1; j < 6; j++) zs.push(lerp(C[i - 1].z1, c.z0, j / 6)); zs.push(c.z0, c.z1); }); zs.push(zB);
  const edges = z => { const e = [-a]; for (let k = 0; k < T.n; k++) { const [x, hw] = T.at(z, k); if (k && x - hw < e[e.length - 1] + .01) continue; e.push(x - hw, x + hw); } e.push(a); return e; };
  for (let i = 0; i < zs.length - 1; i++) { const z0 = zs[i], z1 = zs[i + 1]; if (z1 - z0 < 1e-6) continue; let e0 = edges(z0), e1 = edges(z1); if (e0.length !== e1.length) e0 = e1 = [-a, a];
    for (let j = 0; j < e0.length - 1; j++) { const col = j & 1 ? P.carpet : P.floor; g.q(g.v(e0[j], 0, z0, col), g.v(e1[j], 0, z1, col), g.v(e1[j + 1], 0, z1, col), g.v(e0[j + 1], 0, z0, col)); } }
  // a flat panel filling the section at z, with doorways [x0, x1] left open up to `top`
  const top = Math.min(1.95, H - .1), pc = y => mix(P.panelLo, P.panel, sstep(y / 1.2));
  const panel = (z, doors) => {
    const xs = new Set(); for (let i = 0; i <= 28; i++) xs.add(lerp(-a, a, i / 28)); for (const d of doors) { xs.add(clamp(d[0], -a, a)); xs.add(clamp(d[1], -a, a)); }
    const X = [...xs].sort((p, q) => p - q);
    for (let i = 0; i < X.length - 1; i++) { const x0 = X[i], x1 = X[i + 1], xm = (x0 + x1) / 2, open = doors.some(d => xm > d[0] && xm < d[1]); if (x1 - x0 < 1e-6) continue;
      const h0 = S.hi(x0), h1 = S.hi(x1), l0 = open ? Math.min(top, h0) : S.lo(x0), l1 = open ? Math.min(top, h1) : S.lo(x1); if (open && Math.max(h0, h1) - top < .02) continue;
      g.q(g.v(x0, l0, z, pc(l0)), g.v(x1, l1, z, pc(l1)), g.v(x1, h1, z, pc(h1)), g.v(x0, h0, z, pc(h0))); }
  };
  const doorsAt = z => Array.from({ length: T.n }, (_, k) => { const [x, hw] = T.at(z, k); return [x - hw - .07, x + hw + .07]; });
  if (B.walls) { panel(-.3, doorsAt(-.3)); panel(len + .3, doorsAt(len + .3)); }
  C.forEach((c, i) => { if (i && c.hard) panel(C[i - 1].z1 + .3, doorsAt(C[i - 1].z1 + .3)); });
  panel(zA + .01, [[-.3, .3]]); panel(zB - .01, []);
  // a long rounded moulding: a profile of [x, y] points swept from z0 to z1
  const sweep = (pts, cols, z0, z1) => { const b = g.p.length / 3; pts.forEach((p, i) => { g.v(p[0], p[1], z0, cols[i]); g.v(p[0], p[1], z1, cols[i]); }); for (let i = 0; i < pts.length - 1; i++) { const j = b + 2 * i; g.q(j, j + 1, j + 3, j + 2); } };
  const M = C[L.main], z0 = B.walls ? -.3 : zA, z1 = B.walls ? len + .3 : zB;
  if (B.bins && M && L.total >= 20) {
    const ax = M.aisles, hw = M.aisleW / 2, yb = H - .45, lip = mix(P.binLo, P.bin, .5);   // the lower lip is the part nearest the aisle; the door slopes back up to the ceiling
    for (const [sx, xin] of [[-1, hw + .26 - ax[0]], [1, ax[ax.length - 1] + hw + .26]]) if (S.wall(yb) - xin > .3)
      sweep([[S.wall(yb - .05) + .02, yb - .05], [xin + .17, yb - .01], [xin + .06, yb + .02], [xin, yb + .08], [xin + .03, yb + .19], [xin + .14, yb + .3], [xin + .4, S.hi(xin + .4) + .03]].map(p => [sx * p[0], p[1]]), [P.binLo, P.binLo, lip, P.bin, P.bin, P.bin, P.ceil], z0, z1);
    if (ax.length > 1) { const xm = (ax[0] + ax[1]) / 2, cw = (ax[1] - ax[0]) / 2 - hw - .3;   // twin aisle: a centre bin
      if (cw > .25) sweep([[xm - cw + .3, H + .05], [xm - cw + .04, yb + .16], [xm - cw, yb + .08], [xm - cw + .08, yb + .02], [xm + cw - .08, yb + .02], [xm + cw, yb + .08], [xm + cw - .04, yb + .16], [xm + cw - .3, H + .05]], [P.ceil, P.bin, P.bin, P.binLo, P.binLo, P.bin, P.bin, P.ceil], z0, z1); }
  }
  // windows: a pale frame and a glass that is brightest in the middle, laid on the wall every 0.51 m
  const yw = Math.min(1.05, yc + .45 * (H - yc)), hh = Math.min(.17, (H - yc) * .22), hw = .115, N = 12;
  for (let z = zA + .45; z < zB - .3; z += .51) for (const sx of [-1, 1]) {
    const pt = (u, v, k) => g.v(sx * (S.wall(yw + v) - .014), yw + v, z + u, k), c0 = pt(0, 0, P.glass), gi = [], fi = [], fo = [];
    for (let i = 0; i < N; i++) { const t = i / N * TAU, cu = Math.cos(t), sv = Math.sin(t), u = hw * Math.sign(cu) * Math.sqrt(Math.abs(cu)), v = hh * Math.sign(sv) * Math.sqrt(Math.abs(sv)); gi.push(pt(u, v, P.rim)); fi.push(pt(u, v, P.frame)); fo.push(pt(u * 1.28, v * 1.2, P.frame)); }
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; g.t(c0, gi[i], gi[j]); g.q(fi[i], fo[i], fo[j], fi[j]); }
  }
  // a thin strip of light in the ceiling above each aisle
  if (M && B.walls) for (const x of M.aisles) { const y = S.hi(x) - .012; g.q(g.v(x - .09, y, -.1, P.strip), g.v(x - .09, y, len + .1, P.strip), g.v(x + .09, y, len + .1, P.strip), g.v(x + .09, y, -.1, P.strip)); }
  return g;
}

export const PAL = { wall: '#f6f5f1', ceil: '#fcfbf9', kick: '#e9e7e1', floor: '#efede8', carpet: '#e6e3dc', bin: '#f3f2ee', binLo: '#e2e0d9', panel: '#efeee9', panelLo: '#e5e3dd', frame: '#dddbd4', glass: '#f6fafe', rim: '#d2e2f0', strip: '#ffffff',
  seat: '#dcd9d1', seatP: '#bfc4cc', pod: '#cfd3d9', head: '#cdc7bc', tab: '#f29a1f' };
const CLOTHES = ['#6f7f8f', '#8a8f7a', '#a68a7b', '#7d7487', '#59626d', '#b3a58c', '#8c9aa3'];
const back = t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;   // 0 -> 1 with a few percent of overshoot

// ───────────────────────────────────────── the scene (needs THREE, no DOM, no renderer)
export function buildCabinScene(THREE, L, occ, opts = {}) {
  const S = shape(L), T = track(L), col = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, hues = t => Object.fromEntries(Object.entries({ ...PAL, ...t }).map(([k, v]) => [k, col(v)])), P = hues(opts.tones);
  const geo = g => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3)); b.setIndex(g.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(g.ix, 1) : new THREE.Uint16BufferAttribute(g.ix, 1)); b.computeVertexNormals(); return b.index && opts.dress ? opts.dress(b) : b; };
  const group = new THREE.Group(), n = L.seats.length, cap = Math.max(1, n), h = hash(String(opts.seed ?? 'cabin')), own = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), cc = new THREE.Color();
  const inst = (g, mat, count) => { const m = new THREE.InstancedMesh(geo(g), mat, Math.max(1, count)); m.count = 0; m.frustumCulled = false; m.visible = false; own.push(m); group.add(m); return m; };
  const put = (m, i, x, y, z, sx, sy, sz, c) => { m.setMatrixAt(i, m4.compose(pos.set(x, y, z), q, sc.set(sx, sy, sz))); if (c) m.setColorAt(i, c); };
  const done = (m, count) => { m.count = count; m.visible = count > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; };

  const room = roomGeo(L, S, T, P), roomMesh = new THREE.Mesh(geo(room), opts.panel ? opts.panel({ vertexColors: true, side: THREE.DoubleSide }) : new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); own.push(roomMesh); group.add(roomMesh);
  const lit = opts.cloth ? opts.cloth({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true });
  // seats, and the shells of lie-flat suites
  const seatMesh = inst(seatGeo(), lit, n), podMesh = inst(podGeo(), lit, L.seats.filter(s => L.cabins[s.cabin].cls === 'suite').length);
  const cs = new THREE.Color().setRGB(...P.seat), cp = new THREE.Color().setRGB(...P.seatP), cpod = new THREE.Color().setRGB(...P.pod); let np = 0;
  const upholster = () => { np = 0; L.seats.forEach((s, i) => { const c = L.cabins[s.cabin]; put(seatMesh, i, s.x, 0, s.z, s.w, 1, c.zs, c.premium ? cp : cs); if (c.cls === 'suite') put(podMesh, np++, s.x, 0, s.z, s.slot, 1, c.zs, cpod); });
  done(seatMesh, n); done(podMesh, np); }; upholster();
  // other colours (paint.js, cabinTones): the room's points keep their order, so only their colours are made again, and everything goes over softly
  let dye = null; const paint = (tones, now) => { const Q = hues(tones), c = roomGeo(L, S, T, Q).c, a = roomMesh.geometry.attributes.color, flat = a.count * 3 !== c.length, to = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { const j = flat ? room.ix[i] : i; to[i * 3] = c[j * 3]; to[i * 3 + 1] = c[j * 3 + 1]; to[i * 3 + 2] = c[j * 3 + 2]; }
    dye = { t: now ? 1 : 0, a, from: a.array.slice(), to, s: [[cs, Q.seat], [cp, Q.seatP], [cpod, Q.pod]].map(([c, q]) => [c, c.toArray(), q]) }; if (now) dyeing(0); };
  const dyeing = dt => { const d = dye; d.t = Math.min(1, d.t + dt / .45); const k = sstep(d.t); for (let i = 0; i < d.to.length; i++) d.a.array[i] = lerp(d.from[i], d.to[i], k); d.a.needsUpdate = true; for (const [c, f, t] of d.s) c.setRGB(lerp(f[0], t[0], k), lerp(f[1], t[1], k), lerp(f[2], t[2], k)); upholster(); if (d.t >= 1) dye = null; };
  // people: bodies in a few muted colours, heads in one warm grey. Only the taken seats are drawn (count = people on board).
  const peopleMesh = inst(bodyGeo(), lit, n), headMesh = inst(headGeo(), opts.cloth ? opts.cloth({ color: PAL.head }) : new THREE.MeshLambertMaterial({ color: PAL.head }), n);
  const cur = new Float32Array(n), tgt = new Uint8Array(n), wait = new Float32Array(n), tones = CLOTHES.map(c => new THREE.Color(c)); let busy = false, clock = 0;
  const people = () => { let j = 0;
    for (let i = 0; i < n; i++) { if (cur[i] <= .001) continue; const s = L.seats[i], k = back(cur[i]) * (.94 + .12 * rnd(h, i + 4001)), zs = L.cabins[s.cabin].zs;
      const x = s.x + (rnd(h, i + 9001) - .5) * .03, y = .5 * (1 - k), z = s.z + .135 * (zs - 1) + .1 * (1 - k);
      put(peopleMesh, j, x, y, z, k, k, k, tones[Math.floor(rnd(h, i + 7001) * tones.length) % tones.length]); put(headMesh, j, x, y, z, k, k, k); j++; }
    done(peopleMesh, j); done(headMesh, j); };
  // who is on board changes: people appear (or leave) one by one, in a soft wave from the front
  const setOcc = (o, animate) => { for (let i = 0; i < n; i++) { tgt[i] = o && o[i] ? 1 : 0; if (!animate) cur[i] = tgt[i]; else if (cur[i] !== tgt[i]) wait[i] = clock + .1 + .5 * rnd(h, i + 3001) + .5 * L.seats[i].z / L.length; } busy = !!animate; if (!animate) people(); };
  setOcc(occ, false);
  // the row you stand at
  const tabMat = new THREE.MeshBasicMaterial({ color: PAL.tab, transparent: true, opacity: 0 }), tabMesh = inst(tabGeo(), tabMat, L.maxAbreast); let rowAt = -1, tabT = 1;
  const setRow = i => { if (i === rowAt) return; rowAt = i; const r = L.rows[i]; let j = 0; if (r) for (const s of L.seats) if (s.row === r.n) put(tabMesh, j++, s.x, 0, s.z, s.w, 1, L.cabins[s.cabin].zs); done(tabMesh, j); tabT = 0; tabMat.opacity = 0; };
  // advance the animations; true while something is still moving
  const tick = dt => { let on = false; clock += dt; if (dye) { dyeing(dt); on = true; }
    if (tabT < 1) { tabT = Math.min(1, tabT + dt / .28); tabMat.opacity = sstep(tabT); on = true; }
    if (busy) { busy = false; for (let i = 0; i < n; i++) { if (cur[i] === tgt[i]) continue; busy = true; if (clock >= wait[i]) cur[i] = clamp(cur[i] + (tgt[i] ? dt : -dt) / .5, 0, 1); } people(); on = true; }
    return on; };
  const bounds = new THREE.Box3(new THREE.Vector3(-S.a, 0, L.ends[0]), new THREE.Vector3(S.a, S.H, L.ends[1]));
  const dispose = () => { for (const m of own) { m.geometry.dispose(); if (m.isInstancedMesh) m.dispose(); } lit.dispose(); roomMesh.material.dispose(); headMesh.material.dispose(); tabMat.dispose(); group.clear(); };
  return { group, paint, seatMesh, peopleMesh, headMesh, podMesh, tabMesh, roomMesh, bounds, dispose, setOcc, setRow, tick, pathX: (z, k) => T.at(z, k)[0], aisleCount: T.n };
}

// ───────────────────────────────────────── the overlay
const CSS = `
#cabin{--ink:#33281e;--mid:rgba(52,40,28,.66);--muted:rgba(52,40,28,.46);--faint:rgba(52,40,28,.07);--line:rgba(52,40,28,.13);--flame:#f29a1f;--panel:rgba(255,255,255,.95);--shadow:0 1px 2px rgba(122,92,52,.06),0 10px 30px rgba(122,92,52,.09);--ease:cubic-bezier(.2,.9,.25,1.12);
 --sl:max(16px,env(safe-area-inset-left));--sr:max(16px,env(safe-area-inset-right));--st:max(16px,env(safe-area-inset-top));--sb:max(16px,env(safe-area-inset-bottom));
 position:fixed;inset:0;z-index:80;overflow:hidden;background:#f4f3ef;color:var(--ink);font:400 12px/1.4 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;opacity:0;transition:opacity .4s ease;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;outline:none}
#cabin.cb-on{opacity:1}#cabin.cb-out{opacity:0;transition-duration:.3s;pointer-events:none}
#cabin,#cabin *{cursor:default!important;box-sizing:border-box}#cabin [hidden]{display:none!important}
#cabin .cb-gl{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab!important;transition:opacity .22s ease}#cabin .cb-gl.cb-hold{cursor:grabbing!important}#cabin .cb-gl.cb-swap{opacity:0}
#cabin button{all:unset;box-sizing:border-box;font:inherit;color:inherit;cursor:pointer!important;-webkit-tap-highlight-color:transparent}#cabin button *{cursor:pointer!important}
#cabin button:focus-visible,#cabin .cb-map:focus-visible{outline:1.5px solid var(--flame);outline-offset:2px}
#cabin .cb-head,#cabin .cb-x,#cabin .cb-card,#cabin .cb-walk{opacity:0;transition:opacity .45s ease .25s,transform .6s var(--ease) .25s,background .15s,color .15s}
#cabin.cb-on .cb-head,#cabin.cb-on .cb-x,#cabin.cb-on .cb-card,#cabin.cb-on .cb-walk{opacity:1}
#cabin.cb-ready .cb-x,#cabin.cb-ready .cb-walk{transition:transform .18s var(--ease),background .15s,color .15s}
#cabin .cb-head{position:absolute;left:var(--sl);top:var(--st);max-width:calc(100% - var(--sl) - var(--sr) - 52px);pointer-events:none;transform:translateY(-6px);text-shadow:0 0 12px #f4f3ef,0 0 3px #f4f3ef}
#cabin.cb-on .cb-head{transform:none}
#cabin .cb-title{font:600 15px/1.25 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.01em}
#cabin .cb-sub{margin-top:3px;color:var(--muted);font-size:11.5px;line-height:1.35}#cabin .cb-sub:empty{display:none}
#cabin .cb-x{position:absolute;right:var(--sr);top:var(--st);width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:var(--panel);box-shadow:var(--shadow);color:var(--mid);transform:scale(.8)}
#cabin.cb-on .cb-x{transform:none}#cabin .cb-x:hover{color:var(--ink)}#cabin.cb-on .cb-x:active{transform:scale(.92)}#cabin .cb-x svg{display:block}
#cabin .cb-card{position:absolute;left:var(--sl);right:var(--sr);bottom:var(--sb);width:min(372px,calc(100% - var(--sl) - var(--sr)));margin:0 auto;padding:12px 14px 13px;border-radius:12px;background:var(--panel);box-shadow:var(--shadow);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);transform:translateY(10px)}
#cabin.cb-on .cb-card{transform:none}
#cabin .cb-top{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:22px}
#cabin .cb-row{min-width:0;font-weight:600;font-size:13px;line-height:1.3;letter-spacing:.005em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cabin .cb-aisle{flex:none;padding:3px 10px;border-radius:11px;background:var(--faint);color:var(--mid);font-size:11px;font-weight:500;line-height:1.45;white-space:nowrap;transition:background .15s,color .15s}#cabin .cb-aisle:hover{background:var(--line);color:var(--ink)}
#cabin .cb-map{position:relative;height:22px;margin:3px 0 4px;cursor:pointer!important;touch-action:none;border-radius:6px}#cabin .cb-map *{cursor:pointer!important}
#cabin .cb-segs{position:absolute;left:0;right:0;top:50%;height:6px;margin-top:-3px;display:flex;gap:2px}
#cabin .cb-segs i{display:block;flex:1 1 0;min-width:3px;height:100%;border-radius:3px;background:rgba(52,40,28,.12)}#cabin .cb-segs i.cb-p{background:rgba(52,40,28,.3)}
#cabin .cb-dot{position:absolute;left:0;top:50%;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--ink);box-shadow:0 0 0 2.5px #fff,0 1px 4px rgba(122,92,52,.28);pointer-events:none;will-change:transform}
#cabin .cb-load{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;font-size:12px;line-height:1.4;font-variant-numeric:tabular-nums}
#cabin .cb-pill{padding:2px 7px;border-radius:9px;background:var(--faint);color:var(--mid);font-size:9.5px;font-weight:600;line-height:1.35;letter-spacing:.14em;text-transform:uppercase}
#cabin .cb-note{margin-top:6px;color:var(--muted);font-size:10.5px;line-height:1.45;overflow-wrap:break-word;text-wrap:pretty}#cabin .cb-note:empty{display:none}
#cabin .cb-walk{position:absolute;bottom:calc(var(--sb) + var(--cb-ch,136px) + 12px);width:46px;height:46px;border-radius:50%;display:none;place-items:center;background:var(--panel);box-shadow:var(--shadow);color:var(--ink);touch-action:none;-webkit-touch-callout:none;transform:translateY(10px)}
#cabin.cb-coarse .cb-walk{display:grid}#cabin.cb-on .cb-walk{transform:none}#cabin.cb-on .cb-walk.cb-held{transform:scale(.9)}#cabin .cb-walk svg{display:block}
#cabin .cb-back{left:var(--sl)}#cabin .cb-fwd{right:var(--sr)}
@media (pointer:coarse){#cabin .cb-x{width:40px;height:40px}#cabin .cb-aisle{padding:5px 12px;border-radius:14px}#cabin .cb-map{height:28px}}
@media (min-width:560px){#cabin .cb-walk{bottom:var(--sb)}}
@media (max-height:480px) and (min-width:560px){
 #cabin .cb-card{width:min(600px,calc(100% - var(--sl) - var(--sr) - 132px));display:grid;grid-template-columns:auto minmax(80px,1fr) auto;align-items:center;column-gap:16px;padding:9px 14px 10px}
 #cabin .cb-map{margin:0}#cabin .cb-note{grid-column:1/-1;margin-top:4px}}
@media (prefers-reduced-motion:reduce){#cabin,#cabin *{transition-duration:.01s!important;transition-delay:0s!important}}
`;
const X_SVG = '<svg width="11" height="11" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
const chev = d => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// critically damped follow (no overshoot, any frame time): returns the new value and velocity
function damp(cur, to, vel, time, dt) { const o = 2 / time, x = o * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), ch = cur - to, tmp = (vel + o * ch) * dt; return [to + (ch + tmp) * e, (vel - o * tmp) * e]; }
// what the cabin's surfaces are made of (hangar.js too)
export function finishes(THREE) { const cloth = seatCloth(THREE), plain = paper(THREE); return { cloth, plain, finish: { dress: b => dress(THREE, b, 3, true), cloth: o => new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, normalMap: cloth[0], roughnessMap: cloth[1], normalScale: new THREE.Vector2(.5, .5), ...o }), panel: o => new THREE.MeshStandardMaterial({ roughness: .62, metalness: 0, normalMap: plain[0], normalScale: new THREE.Vector2(.15, .15), ...o }) } }; }
let live = null;   // the one open cabin

export async function openCabin(opts = {}) {
  opts = { ...opts };
  if (live) live.close(true);
  const THREE = opts.THREE || await import('three');
  const mm = q => typeof matchMedia === 'function' && matchMedia(q).matches, coarse = opts.coarse ?? mm('(pointer: coarse)'), calm = mm('(prefers-reduced-motion: reduce)');
  if (!document.getElementById('cb-style')) { const s = document.createElement('style'); s.id = 'cb-style'; s.textContent = CSS; document.head.appendChild(s); }
  const root = document.createElement('div'); root.id = 'cabin'; root.tabIndex = -1; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Inside the cabin'); if (coarse) root.className = 'cb-coarse';
  root.innerHTML = `<canvas class="cb-gl"></canvas><div class="cb-head"><div class="cb-title"></div><div class="cb-sub"></div></div><button type="button" class="cb-x" aria-label="Close" title="Close (Esc)">${X_SVG}</button>`
    + `<div class="cb-card"><div class="cb-top"><div class="cb-row" aria-live="polite"></div><button type="button" class="cb-aisle" hidden>other aisle</button></div>`
    + `<div class="cb-map" role="slider" tabindex="0" aria-label="Where you are in the cabin" aria-valuemin="0" aria-valuemax="100"><div class="cb-segs"></div><b class="cb-dot"></b></div>`
    + `<div class="cb-load"><span class="cb-count"></span><span class="cb-pill" hidden>estimate</span></div><div class="cb-note"></div></div>`
    + `<button type="button" class="cb-walk cb-back" aria-label="Walk back">${chev('M3.5 6l4.5 4.5L12.5 6')}</button><button type="button" class="cb-walk cb-fwd" aria-label="Walk forward">${chev('M3.5 10L8 5.5l4.5 4.5')}</button>`;
  const $ = s => root.querySelector(s), canvas = $('.cb-gl'), card = $('.cb-card'), map = $('.cb-map'), dot = $('.cb-dot'), rowEl = $('.cb-row'), aisleBtn = $('.cb-aisle'), noteEl = $('.cb-note'), countEl = $('.cb-count'), pill = $('.cb-pill');
  const focusBack = document.activeElement;
  document.body.appendChild(root); document.body.classList.add('cabin-open');
  let renderer; const bail = e => { try { renderer && renderer.dispose(); } catch {} root.remove(); document.body.classList.remove('cabin-open'); throw e; };   // no WebGL, or a cabin that cannot be built: leave the page as it was
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }); } catch (e) { bail(e); }
  renderer.setClearColor(0xf4f3ef, 1); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.75 : 2));
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(64, 1, .05, 140); scene.fog = new THREE.Fog(0xf4f3ef, 7, 52); cam.rotation.order = 'YXZ';
  // the cabin's own light: an HDR environment of soft walls and long ceiling strips, measured so that a surface facing up keeps its own colour
  const env = studio(THREE, renderer, 'cabin'), SUN = new THREE.Vector3(.35, 1, -.55), bal = balance(THREE, renderer, env, SUN, .16), sun = new THREE.DirectionalLight(0xffffff, bal.sun); bal.done(); sun.position.copy(SUN); scene.add(sun); scene.environment = env; scene.environmentIntensity = bal.env;
  const { cloth, plain, finish } = finishes(THREE), fin = new Finish(THREE, renderer, { level: coarse ? 2 : 3, share: (window.devicePixelRatio || 1) > 1 }); fin.haze = 0; fin.blur = 0;
  const paintIt = dt => fin.render(scene, cam, { focus: 3, sun: SUN, dt });

  // ── state
  let L, built, occ, taken = 0, open = true, raf = 0, last = 0, dirty = 4, mapW = 1;
  let z = 0, zT = 0, zv = 0, zS = .3, zMin = 0, zMax = 0, yaw = 0, yawT = 0, yawV = 0, pitch = -.04, pitchT = -.04, pitchV = 0, aisle = 0, aisleT = 0, aisleV = 0;
  let walk = 0, walkT = 0, turn = 0, size = [0, 0], intro = null, stroll = false, touched = false, entry = null, rowI = -1, rowTxt = '', shown = [NaN, NaN, NaN, NaN];
  const keys = new Set(), seed = () => String(opts.seed ?? opts.title ?? 'cabin');
  const rowZ = n => { const r = L.rows.find(r => r.n === n) || L.rows[Math.min(2, L.rows.length - 1)]; return r ? r.z : 0; };

  // ── build (or rebuild) the cabin for the current opts
  function setup(keep) {
    const frac = keep && L ? clamp(z / L.length, 0, 1) : null;
    if (built) { scene.remove(built.group); built.dispose(); }
    L = layoutCabin(opts.config, opts.type); occ = fillSeats(L.total, opts.loadPct, seed(), L);
    built = buildCabinScene(THREE, L, occ, { seed: seed(), tones: opts.tones, ...finish }); scene.add(built.group);
    zMin = L.ends[0] + .7; zMax = L.ends[1] - .7; aisleT = Math.min(aisleT, built.aisleCount - 1); aisleBtn.hidden = built.aisleCount < 2;
    const segs = $('.cb-segs'); segs.textContent = ''; for (const c of L.cabins) { const i = document.createElement('i'); i.style.flexGrow = String(Math.max(.5, c.z1 - c.z0)); if (c.premium) i.className = 'cb-p'; i.title = `${c.name} · ${c.seats} seats`; segs.appendChild(i); }
    if (!L.cabins.length) segs.appendChild(document.createElement('i'));
    rowI = -1; rowTxt = ''; if (frac != null) { z = zT = clamp(frac * L.length, zMin, zMax); zv = 0; intro = null; entry = null; }
    texts(); dirty = 4;
  }
  function texts() {
    $('.cb-title').textContent = opts.title || 'Inside the cabin'; $('.cb-sub').textContent = opts.sub || '';
    taken = 0; for (let i = 0; i < occ.length; i++) taken += occ[i];
    const n = L.total, known = opts.loadPct != null && isFinite(opts.loadPct) && n > 0;
    countEl.textContent = !n ? 'No passenger seats' : known ? `About ${taken} of ${n} seats taken` : `${n} seats`; pill.hidden = !known;
    noteEl.textContent = [opts.loadNote, L.generic && n ? 'Typical layout for this aircraft type.' : ''].filter(Boolean).join(' ');
    fit();
  }
  function fit() {
    const w = root.clientWidth || window.innerWidth, h = root.clientHeight || window.innerHeight;
    if (w !== size[0] || h !== size[1]) {   // resizing clears the canvas, so only when the size really changed, and draw again at once
      size = [w, h]; renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = h > w ? 72 : 64; cam.updateProjectionMatrix(); if (shown[0] === shown[0]) paintIt(0);
    }
    mapW = map.clientWidth || 1; root.style.setProperty('--cb-ch', card.offsetHeight + 'px'); shown[0] = NaN; dirty = 4;
  }

  // ── one step of the walk
  function step(dt) {
    walkT = walk ? walkT + dt : 0;   // walking pace, picking up after a second of holding so a long cabin does not take a minute
    if (walk) { zT += walk * (Math.cos(yawT) >= 0 ? 1 : -1) * (1.5 + 2.5 * sstep((walkT - 1) / 2)) * dt; zS = .3; }
    if (turn) yawT += turn * 1.5 * dt;
    if (intro) {   // the glide in from the door
      intro.t += dt; const u = Math.min(1, intro.t / intro.T), nz = lerp(intro.a, intro.b, u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
      zv = (nz - z) / dt; z = zT = nz; if (u >= 1) { intro = null; zv = 0; stroll = !calm && !touched && opts.startRow == null; zS = .6; }
    } else {
      if (stroll) { zT += .35 * dt; if (zT > zMax - 1.5) stroll = false; }   // the slow stroll until the first input
      zT = clamp(zT, zMin, zMax); [z, zv] = damp(z, zT, zv, zS, dt);
    }
    pitchT = clamp(pitchT, -.61, .44); [yaw, yawV] = damp(yaw, yawT, yawV, .11, dt); [pitch, pitchV] = damp(pitch, pitchT, pitchV, .11, dt); [aisle, aisleV] = damp(aisle, aisleT, aisleV, .5, dt);
    const k0 = Math.floor(clamp(aisle, 0, built.aisleCount - 1)), k1 = Math.min(built.aisleCount - 1, k0 + 1); let x = lerp(built.pathX(z, k0), built.pathX(z, k1), sstep(aisle - k0)), look = 0;
    if (entry) { const s = 1 - sstep((z - entry.z0) / (entry.z1 - entry.z0)); x = lerp(x, entry.x, s); look = entry.yaw * s; if (z >= entry.z1) entry = null; }   // the first steps come in from the door side
    cam.position.set(x, L.eye, z); cam.rotation.set(pitch, Math.PI + yaw + look, 0);
    // which row is beside you
    const R = L.rows; let i = Math.max(0, rowI);
    while (i < R.length - 1 && Math.abs(R[i + 1].z - z) < Math.abs(R[i].z - z)) i++; while (i > 0 && Math.abs(R[i - 1].z - z) < Math.abs(R[i].z - z)) i--;
    if (i !== rowI) { rowI = i; built.setRow(R.length ? i : -1); const r = R[i], t = r ? `Row ${r.n} · ${L.cabins[r.cabin].name}` : 'Empty cabin'; if (t !== rowTxt) rowEl.textContent = rowTxt = t; }
    const moved = Math.abs(x - shown[0]) + Math.abs(z - shown[1]) + Math.abs(yaw + look - shown[2]) + Math.abs(pitch - shown[3]) > 1e-5;
    if (built.tick(dt) || moved) dirty = Math.max(dirty, 12);   // (a dozen more frames once it stops: the edges settle)
    if (dirty > 0) {   // draw only when something changed
      dirty--; shown = [x, z, yaw + look, pitch]; paintIt(dt);
      const f = clamp(z / L.length, 0, 1); dot.style.transform = `translateX(${(f * mapW).toFixed(1)}px)`; map.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    }
  }
  function frame(t) { raf = requestAnimationFrame(frame); if (document.hidden) { last = t; return; } const dt = clamp((t - last) / 1000, .001, .05); last = t; step(dt); }

  // ── input. The first one ends the glide and the stroll for good.
  const on = [], bind = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); on.push(() => el.removeEventListener(ev, fn, o)); };
  const touch = () => { touched = true; stroll = false; if (intro) { zT = z + zv * .3; intro = null; } zS = .3; };
  const goTo = (to, glide) => { touch(); zT = clamp(to, zMin, zMax); zS = glide ? .85 : .3; };
  let drag = null;
  bind(canvas, 'pointerdown', e => { if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return; touch(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch {} canvas.classList.add('cb-hold'); root.focus({ preventScroll: true }); });
  bind(canvas, 'pointermove', e => { if (!drag || e.pointerId !== drag.id) return; const k = e.pointerType === 'mouse' ? .0038 : .005; yawT += (e.clientX - drag.x) * k; pitchT += (e.clientY - drag.y) * k; drag.x = e.clientX; drag.y = e.clientY; });   // the view follows the hand
  const drop = e => { if (drag && e.pointerId === drag.id) { drag = null; canvas.classList.remove('cb-hold'); } };
  bind(canvas, 'pointerup', drop); bind(canvas, 'pointercancel', drop);
  bind(root, 'wheel', e => { e.preventDefault(); touch(); const u = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight : 1; zT += clamp(e.deltaY * u, -240, 240) * .0045 * (Math.cos(yawT) >= 0 ? 1 : -1); yawT -= clamp(e.deltaX * u, -240, 240) * .0022; }, { passive: false });
  bind(root, 'contextmenu', e => e.preventDefault());
  const KEY = { ArrowUp: 'f', w: 'f', W: 'f', ArrowDown: 'b', s: 'b', S: 'b', ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r' }, held = () => { walk = (keys.has('f') || keys.has('bf') ? 1 : 0) - (keys.has('b') || keys.has('bb') ? 1 : 0); turn = (keys.has('l') ? 1 : 0) - (keys.has('r') ? 1 : 0); };
  // keys are taken before the page sees them, so its own shortcuts rest while the cabin is open
  bind(window, 'keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); return; } const k = KEY[e.key]; if (!k) return; e.preventDefault(); touch(); keys.add(k); held(); }, true);
  bind(window, 'keyup', e => { e.stopPropagation(); const k = KEY[e.key]; if (k) { keys.delete(k); held(); } }, true);
  bind(window, 'blur', () => { keys.clear(); held(); drag = null; canvas.classList.remove('cb-hold'); for (const b of root.querySelectorAll('.cb-held')) b.classList.remove('cb-held'); });
  for (const [sel, k] of [['.cb-fwd', 'bf'], ['.cb-back', 'bb']]) { const b = $(sel), up = () => { keys.delete(k); held(); b.classList.remove('cb-held'); };   // press and hold to walk
    bind(b, 'pointerdown', e => { e.preventDefault(); touch(); keys.add(k); held(); b.classList.add('cb-held'); try { b.setPointerCapture(e.pointerId); } catch {} });
    bind(b, 'pointerup', up); bind(b, 'pointercancel', up); bind(b, 'lostpointercapture', up);
    bind(b, 'keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goTo(zT + (k === 'bf' ? 1 : -1) * (Math.cos(yawT) >= 0 ? 1 : -1) * 1.6, true); } }); }
  let mapOn = false; const mapZ = e => { const r = map.getBoundingClientRect(); return clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1) * L.length; };
  bind(map, 'pointerdown', e => { e.preventDefault(); mapOn = true; try { map.setPointerCapture(e.pointerId); } catch {} goTo(mapZ(e), true); });
  bind(map, 'pointermove', e => { if (mapOn) goTo(mapZ(e), false); });
  const mapUp = () => { mapOn = false; }; bind(map, 'pointerup', mapUp); bind(map, 'pointercancel', mapUp);
  bind(aisleBtn, 'click', () => { touch(); aisleT = (Math.round(aisleT) + 1) % built.aisleCount; });
  bind($('.cb-x'), 'click', () => close());
  bind(window, 'resize', fit); bind(window, 'orientationchange', fit);
  bind(document, 'visibilitychange', () => { last = performance.now(); dirty = 4; });
  bind(canvas, 'webglcontextlost', e => e.preventDefault()); bind(canvas, 'webglcontextrestored', () => { dirty = 4; });

  // ── the handle
  function close(now) {
    if (!open) return; open = false; root.classList.remove('cb-on'); root.classList.add('cb-out'); for (const off of on) off(); on.length = 0; keys.clear(); held();
    const end = () => { cancelAnimationFrame(raf); built.dispose(); fin.free(); env.dispose(); for (const t of [...cloth, ...plain]) t.dispose(); renderer.dispose(); try { renderer.forceContextLoss(); } catch {} root.remove(); document.body.classList.remove('cabin-open');
      if (window.__cabin === dbg) delete window.__cabin; if (live === api) live = null; try { focusBack && focusBack.focus && focusBack.focus({ preventScroll: true }); } catch {} if (typeof opts.onClose === 'function') opts.onClose(); };
    if (now === true) end(); else setTimeout(end, calm ? 40 : 300);
  }
  function update(o = {}) {
    if (!open) return;
    const re = ('config' in o && o.config !== opts.config) || ('type' in o && o.type !== opts.type), load = 'loadPct' in o || 'seed' in o; Object.assign(opts, o);
    if (re) { canvas.classList.add('cb-swap'); texts(); setTimeout(() => { if (!open) return; setup(true); canvas.classList.remove('cb-swap'); }, calm ? 0 : 230); return; }   // another layout: a short dip, then the new cabin at the same spot
    if (load) { occ = fillSeats(L.total, opts.loadPct, seed(), L); built.setOcc(occ, !calm); }
    texts();
  }
  const state = () => ({ seats: L.total, taken, row: L.rows[rowI] ? L.rows[rowI].n : null, cabin: L.rows[rowI] ? L.cabins[L.rows[rowI].cabin].name : null, z, calls: renderer.info.render.calls, open });
  const dbg = { state }, api = { close, update, state };

  // ── go: fade in, glide from just inside the front door to row 3 (or the visitor's own row), then stroll
  try { setup(false); } catch (e) { for (const off of on) off(); bail(e); }
  if (size[1] > size[0]) pitch = pitchT = -.12;   // a phone held upright looks down a little, at the seats
  const to = clamp(rowZ(opts.startRow), zMin, zMax), from = Math.min(zMin + .05, to);
  if (calm || to - from < .2) { z = zT = to; }
  else {
    z = zT = from; intro = { t: 0, T: clamp(2.4 + .07 * Math.max(0, to - from - 4), 2.4, 5.5), a: from, b: to };
    const px = built.pathX(from, 0), dx = Math.max(-L.width / 2 + .5, px - .5);   // start half a step toward the door on the left side of the aircraft, turned a little to look through the doorway
    if (dx < px - .1 && to > -.5) entry = { x: dx, yaw: .33, z0: from, z1: Math.min(-.5, to) };
    if (entry && entry.z1 - entry.z0 < .3) entry = null;
  }
  live = api; window.__cabin = dbg;
  last = performance.now(); step(.001); raf = requestAnimationFrame(frame);
  requestAnimationFrame(() => { if (open) { root.classList.add('cb-on'); root.focus({ preventScroll: true }); fit(); } });
  setTimeout(() => { if (open) root.classList.add('cb-ready'); }, 1000);   // once the HUD has arrived, its buttons answer a press at once
  return api;
}

// for the test only: the hand-built shapes, to check that every face points outward
export const __parts = { mk, box, lathe, seatGeo, tabGeo, podGeo, bodyGeo, headGeo, shape, track, roomGeo, damp };
