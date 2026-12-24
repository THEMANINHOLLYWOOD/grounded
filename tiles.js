// Grounded: the close-up map, cut from the open map's tiles in the background so that moving about stays smooth. (A worker; ground.js
// asks it for tiles and puts them on the screen.)  { id, z, x, y } in -> { id, ...arrays } out. Everything is in the tile's own square: u runs
// 0..1 east, v 0..1 south; heights are in metres.
//   water  the openings in the land (triangles)           wall   the land's edge along them, one unit deep
//   cover  parks, woods, sand, aprons (triangles, coloured) road   streets, rails, streams, borders: one capsule a segment
//   over   the same, for what crosses water                deck   bridges, standing up
//   house  buildings                                       net    the street network, for the cars        rail  lines, for the trains
//   lab    names
import { tile } from './mvt.js';
import { earcut, ringArea } from './tess.js';
import { clears } from './spots.js';
// kinds of line, in the order they are drawn; ground.js gives each its width and colour
export const LINE = { stream: 0, border: 1, state: 2, transit: 3, rail: 4, path: 5, service: 6, minor: 7, tertiary: 8, secondary: 9, primary: 10, trunk: 11, motorway: 12, taxiway: 13, runway: 14, ferry: 15, cable: 16, pier: 17 };
export const METRES = [6, 0, 0, 3, 4, 2.4, 5, 8, 10, 12, 14, 15, 15, 22, 48, 0, 0, 8]; // how wide each really is
const ROAD = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'busway']), hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const COVER = { wood: ['#dce5cf', 6], grass: ['#e4ebd8', 8], farmland: ['#efefe2', 9], wetland: ['#dfe9e1', 7], sand: ['#f3e9d0', 7], ice: ['#fcfdfe', 2], park: ['#e1ead4', 7], pitch: ['#d3e1c3', 13], cemetery: ['#dfe6d5', 10], apron: ['#e6e4de', 10], field: ['#e9e8e2', 9] }; for (const k in COVER) COVER[k][0] = hex(COVER[k][0]);
const name = (p) => p['name:en'] || p.name_en || p['name:latin'] || p.name || '';

class Bag { constructor(n, T = Float32Array) { this.T = T; this.a = new T(n); this.n = 0; } room(k) { if (this.n + k > this.a.length) { const b = new this.T(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } } push(...v) { this.room(v.length); for (const x of v) this.a[this.n++] = x; } out() { return this.a.slice(0, this.n); } }
// the rings of an area as separate shapes, each an outline and its holes
// lines that go on where another ends, made one
function joined(gs) { const at = (g, i) => Math.round(g[i] * 4096) + ',' + Math.round(g[i + 1] * 4096), left = new Set(gs), out = [];
  for (const g of gs) { if (!left.delete(g)) continue; let line = Array.from(g); for (let more = true; more;) { more = false; for (const h of left) { if (at(line, line.length - 2) === at(h, 0)) line = line.concat(Array.from(h).slice(2)); else if (at(h, h.length - 2) === at(line, 0)) line = Array.from(h).concat(line.slice(2)); else continue; left.delete(h); more = true; break; } } out.push(line); } return out; }
export function shapes(g) { const out = []; let cur = null; for (const r of g) { const e = r.length - 2; if (e < 6) continue; const a = ringArea(r, 0, e); if (Math.abs(a) < 1e-9) continue; if (a > 0 || !cur) out.push(cur = [r]); else cur.push(r); } return out; }
const flat = (rs) => { const d = [], h = []; rs.forEach((r, i) => { if (i) h.push(d.length / 2); for (let k = 0; k < r.length - 2; k++) d.push(r[k]); }); return [d, h]; };
const tris = (d, h) => { const t = earcut(d, h); for (let i = 0; i < t.length; i += 3) { const a = t[i] * 2, b = t[i + 1] * 2, c = t[i + 2] * 2; if ((d[b] - d[a]) * (d[c + 1] - d[a + 1]) - (d[c] - d[a]) * (d[b + 1] - d[a + 1]) > 0) { const q = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = q; } } return t; }; // (each one facing up)
const edge = (ax, ay, bx, by) => (ax <= 0 && bx <= 0) || (ay <= 0 && by <= 0) || (ax >= 1 && bx >= 1) || (ay >= 1 && by >= 1); // a side of the tile, not of the thing

// ---- how high the bridges stand, in metres: every deck gets its f = { s: how far along each of its points is, L: how long, H, h(q): the height at q }.
// It comes down where a street goes on from it at the ground, and decks that run into each other are equally high there: nothing is a step and
// nothing ends in the air. A deck that crosses the tile's edge has a height there that the tiles on both sides work out from what both can see (each
// tile knows a narrow strip of the next one), so the halves fit.
const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), knot = (x, y) => Math.round(x * 4096) * 8192 + Math.round(y * 4096), LOW = 4.5, HIGH = 6.5, RISE = 70;
export function raise(decks, floor, M) { // floor: the lines that lie on the ground; M: metres across the tile
  const SEE = M / 64, cut = (x, y) => x < -0.0151 || y < -0.0151 || x > 1.0151 || y > 1.0151, meet = new Map();
  const D = decks.map(({ g, k, layer }) => { const n = g.length / 2, s = new Float32Array(n); for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(g[i * 2] - g[i * 2 - 2], g[i * 2 + 1] - g[i * 2 - 1]) * M; return { g, n, s, L: s[n - 1], top: k === LINE.path ? LOW : HIGH * layer, foot: k === LINE.path, lay: layer, at: [], rim: [], set: null }; });
  // the points where they begin, end or meet; which of them are at the ground
  for (const d of D) for (const i of [0, d.n - 1]) { const q = knot(d.g[i * 2], d.g[i * 2 + 1]); if (!meet.has(q)) meet.set(q, { on: [], to: Infinity, rim: Infinity, high: 0, off: cut(d.g[i * 2], d.g[i * 2 + 1]), up: 0 }); }
  for (const d of D) for (let i = 0; i < d.n; i++) { const m = meet.get(knot(d.g[i * 2], d.g[i * 2 + 1])); if (m) { d.at.push([d.s[i], m]); m.on.push([d, i > 0 && i < d.n - 1]); } }
  for (const g of floor) for (let i = 0; i < g.length; i += 2) { const m = meet.get(knot(g[i], g[i + 1])); if (m) m.to = 0; } for (const m of meet.values()) if (m.on.length === 1 && !m.off) m.to = 0;
  // (and where they cross the tile's edge)
  for (const d of D) { const { g, s } = d; for (let i = 1; i < d.n; i++) for (const e of [0, 1]) for (const v of [0, 1]) { const p = g[i * 2 - 2 + e] - v, q = g[i * 2 + e] - v; if (p * q < 0) d.rim.push(s[i - 1] + (s[i] - s[i - 1]) * p / (p - q)); } for (const [at, m] of d.at) for (const e of d.rim) if (Math.abs(e - at) < m.rim) { m.rim = Math.abs(e - at); m.high = d.top; } }
  // from each of them the shortest way down, along the decks, and to the tile's edge
  for (let go = true; go;) { go = false; for (const d of D) for (let i = 1; i < d.at.length; i++) { const [p, a] = d.at[i - 1], [q, b] = d.at[i], l = q - p; if (a.to + l < b.to - 0.01) { b.to = a.to + l; go = true; } if (b.to + l < a.to - 0.01) { a.to = b.to + l; go = true; } if (a.rim + l < b.rim - 0.01) { b.rim = a.rim + l; b.high = a.high; go = true; } if (b.rim + l < a.rim - 0.01) { a.rim = b.rim + l; a.high = b.high; go = true; } } }
  // decks that hang together: how far one can be from the ground on them. A short bridge rises less, and faster
  for (const d of D) { if (d.set) continue; const set = { far: 0 }, todo = [d]; d.set = set; while (todo.length) { const e = todo.pop(); for (let i = 0; i < e.at.length; i++) { const m = e.at[i][1]; if (m.off) set.far = Infinity; if (i) set.far = Math.max(set.far, Math.min(1e6, (m.to + e.at[i - 1][1].to + e.at[i][0] - e.at[i - 1][0]) / 2)); for (const [o] of m.on) if (!o.set) { o.set = set; todo.push(o); } } } }
  for (const d of D) { d.H = d.foot ? LOW : Math.min(3 + d.set.far * 0.1, HIGH) * d.lay; d.rise = Math.min(RISE, d.set.far / 1.1) || 1; }
  const room = (d) => (d.at[0][1].off || d.at[d.at.length - 1][1].off ? RISE : Math.max(1, Math.min(RISE, d.L / 2))); // (one that is cut off goes on in the next tile)
  // where they meet: as high as most of them are, or as the one that only passes by; else a height between theirs, so that both slopes are alike
  for (const m of meet.values()) { const mid = m.on.filter((o) => o[1]), L = (mid.length ? mid : m.on).map((o) => o[0]), n = (d) => L.reduce((c, o) => c + (Math.abs(o.H - d.H) < 0.1 ? 1 : 0), 0), most = L.reduce((b, d) => (n(d) > n(b) ? d : b));
    if (n(most) * 2 > L.length) m.up = most.H; else { let a = 0, b = 0; for (const d of L) { const w = 1 / room(d); a += d.H * w; b += w; } m.up = a / b; } }
  const way = (d, q, k) => { let r = Infinity; const A = d.at; for (let i = 1; i < A.length; i++) if (q <= A[i][0] || i === A.length - 1) { r = Math.min(A[i - 1][1][k] + Math.abs(q - A[i - 1][0]), A[i][1][k] + Math.abs(A[i][0] - q)); break; } return r; };
  D.forEach((d, n) => { const r = room(d), a = d.at[0][1].up - d.H, b = d.at[d.at.length - 1][1].up - d.H, s = d.s, seen = d.rim.length || d.at.some((q) => q[1].rim < SEE);
    decks[n].f = { s, L: d.L, H: d.H, h: (q) => { const low = way(d, q, 'to'); let h = (d.H + a * (1 - sm(q / r)) + b * (1 - sm((d.L - q) / r))) * sm(low / d.rise); if (seen) { let e = Infinity, top = 0; for (const at of d.rim) if (Math.abs(q - at) < e) { e = Math.abs(q - at); top = d.top; } for (const [at, m] of d.at) if (m.rim + Math.abs(q - at) < e) { e = m.rim + Math.abs(q - at); top = m.high; } h = Math.max(h, top * sm(low / SEE) * (1 - sm(e / SEE))); } return h; } }; });
}

export function build(o, z, km, taken = null) { // km: how many kilometres the tile is across; taken(u, v): a landmark stands there
  const hi = z >= 14, res = {}, move = [], keep = (k, v) => { res[k] = v; for (const a of Object.values(v)) if (ArrayBuffer.isView(a)) move.push(a.buffer); };
  // ---- water, and the edge of the land along it
  { const pos = new Bag(4096), idx = new Bag(4096, Uint32Array), wp = new Bag(8192), wn = new Bag(8192), wi = new Bag(4096, Uint32Array);
    let lake = 0; const still = (f) => (f.p.class === 'lake' || f.p.class === 'river' ? 0 : 1), all = (o.water || []).slice().sort((a, b) => still(a) - still(b)); // (lakes and rivers first: they can be tinted)
    for (const f of all) { if (f.t !== 3 || f.p.intermittent === 1 || f.p.brunnel === 'tunnel') continue;
      for (const s of shapes(f.g)) { if (!hi && z > 6 && s[0].length < 12 && ringArea(s[0], 0, s[0].length - 2) < 4e-5) continue; const [d, h] = flat(s), at = pos.n / 2; for (const v of d) pos.push(v); for (const i of tris(d, h)) idx.push(i + at);
        for (const r of s) for (let i = 0; i + 3 < r.length; i += 2) { const ax = r[i], ay = r[i + 1], bx = r[i + 2], by = r[i + 3], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); if (l < 1e-7 || edge(ax, ay, bx, by)) continue; const q = wp.n / 3, nx = -dy / l, ny = dx / l; wp.push(ax, 0, ay, bx, 0, by, bx, -1, by, ax, -1, ay); wn.push(nx, 0, ny, nx, 0, ny, nx, 0, ny, nx, 0, ny); wi.push(q, q + 3, q + 1, q + 1, q + 3, q + 2); } } if (!still(f)) lake = idx.n; }
    if (idx.n) keep('water', { pos: pos.out(), idx: idx.out(), lake }); if (wi.n) keep('wall', { pos: wp.out(), nor: wn.out(), idx: wi.out() }); }
  // ---- what lies on the land
  { const pos = new Bag(4096), col = new Bag(4096, Uint8Array), idx = new Bag(4096, Uint32Array); const put = (f, k) => { const [c, from] = COVER[k]; for (const s of shapes(f.g)) { if (!hi && ringArea(s[0], 0, s[0].length - 2) < 2e-5) continue; const [d, h] = flat(s), at = pos.n / 2; for (const v of d) pos.push(v); for (let i = 0; i < d.length / 2; i++) col.push(c[0], c[1], c[2], from * 10); for (const i of tris(d, h)) idx.push(i + at); } };
    for (const f of o.landuse || []) if (f.t === 3) { if (/cemetery/.test(f.p.class)) put(f, 'cemetery'); }
    for (const f of o.park || []) if (f.t === 3 && z >= 8 && !/marine|military/.test(f.p.class)) put(f, 'park');
    for (const f of o.landcover || []) if (f.t === 3 && COVER[f.p.class] && !(f.p.class === 'farmland' && z < 11)) put(f, f.p.class);
    for (const f of o.landuse || []) if (f.t === 3 && /pitch|track|playground/.test(f.p.class)) put(f, 'pitch');
    for (const f of o.aeroway || []) if (f.t === 3) { if (f.p.class === 'aerodrome') continue; put(f, /apron|heli/.test(f.p.class) ? 'apron' : 'apron'); }
    if (idx.n) keep('cover', { pos: pos.out(), col: col.out(), idx: idx.out() }); }
  // ---- lines
  const seg = new Bag(8192), inf = new Bag(8192), oseg = new Bag(1024), oinf = new Bag(1024), M = km * 1000, line = (g, k, flags, over) => { const S = over ? oseg : seg, I = over ? oinf : inf; let s = 0; for (let i = 0; i + 3 < g.length; i += 2) { const l = Math.hypot(g[i + 2] - g[i], g[i + 3] - g[i + 1]); if (l < 1e-7) continue; if (!edge(g[i], g[i + 1], g[i + 2], g[i + 3])) { S.push(g[i], g[i + 1], g[i + 2], g[i + 3]); I.push(k, flags, s * M, l * M); } s += l; } };
  const roads = [], rails = [], decks = [], floor = [];
  for (const f of o.waterway || []) if (f.t === 2 && f.p.brunnel !== 'tunnel' && f.p.intermittent !== 1 && (z >= 11 || f.p.class === 'river')) for (const g of f.g) line(g, LINE.stream, f.p.class === 'river' ? 8 : 0);
  for (const f of o.boundary || []) if (f.t === 2 && !f.p.maritime && f.p.admin_level <= 4) for (const g of f.g) line(g, f.p.admin_level <= 2 ? LINE.border : LINE.state, f.p.disputed ? 4 : 0);
  for (const f of o.aeroway || []) if (f.t === 2 && (f.p.class === 'runway' || f.p.class === 'taxiway')) for (const g of f.g) line(g, LINE[f.p.class], 0);
  const T = (o.transportation || []).filter((f) => f.t === 2 && !/construction/.test(f.p.class)).map((f) => { const c = f.p.class, k = ROAD.has(c) ? LINE[c === 'busway' ? 'tertiary' : c] : c === 'track' ? LINE.service : c === 'path' ? LINE.path : c === 'rail' ? LINE.rail : c === 'transit' ? LINE.transit : c === 'ferry' ? LINE.ferry : c === 'pier' ? LINE.pier : /aerialway|gondola|cable_car/.test(c) ? LINE.cable : -1; return { f, c, k, layer: +f.p.layer || 0 }; }).filter((t) => t.k >= 0 && !(t.k === LINE.path && (z < 13 || /steps|corridor|platform/.test(t.f.p.subclass || '')))).sort((a, b) => a.k - b.k || a.layer - b.layer);
  for (const { f, c, k, layer } of T) { const tun = f.p.brunnel === 'tunnel', bri = f.p.brunnel === 'bridge', way = +f.p.oneway || 0, flags = (tun ? 1 : 0) + (way ? 2 : 0) + (f.p.ramp ? 16 : 0), over = k >= LINE.ferry || bri || (z < 12 && k >= LINE.transit); if (tun && (k === LINE.path || k === LINE.service)) continue;
    for (const g of f.g) { if (hi && bri && k !== LINE.pier && (ROAD.has(c) || k === LINE.rail || k === LINE.transit || k === LINE.path)) decks.push({ g, k, way, ramp: !!f.p.ramp, layer: Math.max(1, Math.min(4, layer)) }); else { line(g, k, flags, over); if (hi && k !== LINE.ferry && k !== LINE.cable) floor.push(g); } if (hi && ROAD.has(c) && k !== LINE.service) roads.push({ g, k, way, tun, bri, ramp: !!f.p.ramp, layer }); if (z >= 8 && (k === LINE.rail || k === LINE.transit || k === LINE.ferry) && !(k === LINE.rail && f.p.service)) rails.push({ g, k, tun, bri, sub: f.p.subclass || '' }); } }
  for (const f of o.transportation || []) if (f.t === 3 && f.p.class === 'pier' && hi) for (const s of shapes(f.g)) { for (const r of s) line(r, LINE.pier, 0, true); }
  if (seg.n) keep('road', { seg: seg.out(), inf: inf.out() }); if (oseg.n) keep('over', { seg: oseg.out(), inf: oinf.out() });
  // ---- bridges: a deck with sides and piers
  const out = (x, y) => x <= 0 || y <= 0 || x >= 1 || y >= 1; if (decks.length) raise(decks, floor, M);
  if (decks.length) { const pos = new Bag(8192), nor = new Bag(8192), kind = new Bag(2048, Uint8Array), idx = new Bag(8192, Uint32Array), quad = (a, b, c, d, n, k) => { const q = pos.n / 3; pos.push(...a, ...b, ...c, ...d); nor.push(...n, ...n, ...n, ...n); kind.push(k, k, k, k); idx.push(q, q + 1, q + 2, q, q + 2, q + 3); };
    for (const d of decks) { const f = d.f; if (f.L < 4) continue; const w = METRES[d.k] * (d.ramp ? 0.6 : 1) / 2 / M, T = d.k === LINE.path ? 0.5 : 1.3, P = [], step = Math.max(6, f.L / 90); let g = d.g, i = 1; // points along it, close enough for the ramp to be smooth
      for (let q = 0; ; q = Math.min(f.L, q + step)) { while (i < f.s.length - 1 && f.s[i] < q) { if (f.s[i] > (P.length ? P[P.length - 1][3] : 0) + 0.5) P.push([g[i * 2], g[i * 2 + 1], f.h(f.s[i]), f.s[i]]); i++; } const a = f.s[i - 1], b = f.s[i], t = b > a ? (q - a) / (b - a) : 0; if (!P.length || q > P[P.length - 1][3] + 0.01) P.push([g[i * 2 - 2] + (g[i * 2] - g[i * 2 - 2]) * t, g[i * 2 - 1] + (g[i * 2 + 1] - g[i * 2 - 1]) * t, f.h(q), q]); if (q >= f.L) break; }
      const N = P.map((p, j) => { const a = P[Math.max(0, j - 1)], b = P[Math.min(P.length - 1, j + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });
      for (let j = 0; j + 1 < P.length; j++) { const [ax, ay, ah] = P[j], [bx, by, bh] = P[j + 1], [mx, my] = N[j], [nx, ny] = N[j + 1], al = [ax - mx * w, ah + 0.2, ay - my * w], ar = [ax + mx * w, ah + 0.2, ay + my * w], bl = [bx - nx * w, bh + 0.2, by - ny * w], br = [bx + nx * w, bh + 0.2, by + ny * w], dn = (p) => [p[0], Math.max(-1, p[1] - T), p[2]]; if (edge(ax, ay, bx, by)) continue;
        quad(al, ar, br, bl, [0, 1, 0], d.k); quad(ar, dn(ar), dn(br), br, [mx, 0, my], 40); quad(bl, dn(bl), dn(al), al, [-mx, 0, -my], 40); }
      if (f.H > 4 && d.k !== LINE.path) for (let q = 22; q < f.L - 16; q += 38) { let j = 1; while (j < P.length - 1 && P[j][3] < q) j++; const t = (q - P[j - 1][3]) / (P[j][3] - P[j - 1][3] || 1), x = P[j - 1][0] + (P[j][0] - P[j - 1][0]) * t, y = P[j - 1][1] + (P[j][1] - P[j - 1][1]) * t, h = f.h(q) - T; if (h < 2.5 || out(x, y)) continue; const r = w * 0.34, c = [[-r, -r], [r, -r], [r, r], [-r, r]]; for (let e = 0; e < 4; e++) { const [p0, p1] = c[e], [q0, q1] = c[(e + 1) % 4]; quad([x + p0, h, y + p1], [x + q0, h, y + q1], [x + q0, -8, y + q1], [x + p0, -8, y + p1], [(p0 + q0) / 2 / r, 0, (p1 + q1) / 2 / r], 40); } } }
    if (idx.n) keep('deck', { pos: pos.out(), nor: nor.out(), kind: kind.out(), idx: idx.out() }); }
  // ---- buildings
  if (hi && o.building) { const pos = new Bag(65536), nor = new Bag(65536, Int8Array), idx = new Bag(65536, Uint32Array), tone = new Bag(16384, Uint8Array);
    for (const f of o.building) { if (f.t !== 3 || f.p.hide_3d) continue; const H = Math.min(900, +f.p.render_height || 5), B = Math.max(0, +f.p.render_min_height || 0); if (H <= B + 0.2) continue;
      for (const s of shapes(f.g)) { const c = s[0]; let mx = 0, my = 0; for (let i = 0; i < c.length - 2; i += 2) { mx += c[i]; my += c[i + 1]; } mx /= c.length / 2 - 1; my /= c.length / 2 - 1; if (out(mx, my) || (taken && taken(mx, my))) continue; // (a house on the seam belongs to the tile its middle is in; where a landmark stands, its model does: landmarks.js)
        const v = 118 + Math.floor(Math.abs(Math.sin(mx * 9127.1 + my * 7411.7)) * 20), [d, h] = flat(s), at = pos.n / 3; for (let i = 0; i < d.length; i += 2) { pos.push(d[i], H, d[i + 1]); nor.push(0, 127, 0, 0); tone.push(v + 6); } const ix = tris(d, h); for (let i = 0; i < ix.length; i += 3) idx.push(ix[i] + at, ix[i + 1] + at, ix[i + 2] + at);
        for (const r of s) for (let i = 0; i + 3 < r.length; i += 2) { const ax = r[i], ay = r[i + 1], bx = r[i + 2], by = r[i + 3], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); if (l < 1e-7) continue; const q = pos.n / 3, nx = Math.round(dy / l * 127), ny = Math.round(-dx / l * 127); pos.push(ax, H, ay, bx, H, by, bx, B, by, ax, B, ay); for (let e = 0; e < 4; e++) { nor.push(nx, 0, ny, 0); tone.push(e < 2 ? v : v - 10); } idx.push(q, q + 1, q + 3, q + 1, q + 2, q + 3); } } }
    if (idx.n) keep('house', { pos: pos.out(), nor: nor.out(), tone: tone.out(), idx: idx.out() }); }
  // ---- the street network: pieces of street between the places where streets meet
  if (roads.length) { const seen = new Map(), nodes = new Map(), P = new Bag(16384), E = []; for (const r of roads) for (let i = 0; i < r.g.length; i += 2) { const q = knot(r.g[i], r.g[i + 1]), end = i === 0 || i === r.g.length - 2; seen.set(q, (seen.get(q) || 0) + (end ? 2 : 1)); } const at = (q) => { let n = nodes.get(q); if (n == null) nodes.set(q, n = nodes.size); return n; };
    const deckOf = new Map(decks.map((d) => [d.g, d.f])); for (const r of roads) { const f = r.bri ? deckOf.get(r.g) : null; let from = 0, s = 0; const n = r.g.length / 2; for (let i = 1; i < n; i++) if (i === n - 1 || seen.get(knot(r.g[i * 2], r.g[i * 2 + 1])) > 1) { const start = P.n / 3; let len = 0; for (let j = from; j <= i; j++) { if (j > from) len += Math.hypot(r.g[j * 2] - r.g[j * 2 - 2], r.g[j * 2 + 1] - r.g[j * 2 - 1]) * M; P.push(r.g[j * 2], r.g[j * 2 + 1], f ? f.h(s + len) : 0); } s += len; if (len > 3) E.push(start, i - from + 1, r.k, (r.tun ? 1 : 0) + (r.way === 1 ? 2 : r.way === -1 ? 4 : 0) + (r.ramp ? 16 : 0), at(knot(r.g[from * 2], r.g[from * 2 + 1])), at(knot(r.g[i * 2], r.g[i * 2 + 1])), len); from = i; } }
    keep('net', { p: P.out(), e: new Float32Array(E), nodes: nodes.size }); }
  if (rails.length) { const p = new Bag(8192), l = []; for (const r of rails) { l.push(p.n / 2, r.g.length / 2, r.k, r.tun ? 1 : 0, /subway/.test(r.sub) ? 1 : /tram|light_rail/.test(r.sub) ? 2 : /monorail|funicular/.test(r.sub) ? 3 : 0); for (const v of r.g) p.push(v); } keep('rail', { p: p.out(), l: new Float32Array(l) }); }
  // ---- names
  { const L = []; for (const f of o.place || []) { const n = name(f.p); if (!n || f.t !== 1 || out(f.g[0][0], f.g[0][1])) continue; L.push([f.p.class, +f.p.rank || 20, n, f.g[0][0], f.g[0][1], +f.p.capital || 0]); }
    // (a pond or a fountain is named once it is big enough to see: how wide it is goes with its name, 0 = not known)
    const wide = (x, y) => { let a = 0; for (const f of o.water || []) for (const r of f.g) { let inside = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside; if (inside) { const b = Math.abs(ringArea(r, 0, r.length - 2)) / 2; if (!a || b < a) a = b; } } return Math.sqrt(a); };
    for (const f of o.water_name || []) { const n = name(f.p); if (!n) continue; const g = f.g[0], m = (g.length / 4 | 0) * 2; if (out(g[m], g[m + 1])) continue; const big = /ocean/.test(f.p.class) ? 1 : /sea/.test(f.p.class) ? 3 : 0; L.push(['water', +f.p.rank || big || 12, n, g[m], g[m + 1], big || !hi ? 0 : Math.round(wide(g[m], g[m + 1]) * 1e5) / 1e5]); }
    // (the Thames and the River Thames are one river)
    { const by = new Map(), core = (n) => n.toLowerCase().replace(/(^| )(the|river|canal|la|le|el|il|rio|río|fiume)(?= |$)/g, '').trim() || n, run = (g) => { let l = 0; for (let i = 2; i < g.length; i += 2) l += Math.hypot(g[i] - g[i - 2], g[i + 1] - g[i - 1]); return l; };
      for (const f of o.waterway || []) { if (f.t !== 2 || !/^(river|canal)$/.test(f.p.class) || f.p.brunnel === 'tunnel' || (z < 12 && f.p.class !== 'river')) continue; const n = name(f.p); if (!n) continue; const k = core(n), b = by.get(k) || by.set(k, { c: 2, n: new Map(), g: [] }).get(k); if (f.p.class === 'river') b.c = 1; for (const g of f.g) { b.g.push(g); b.n.set(n, (b.n.get(n) || 0) + run(g)); } }
      for (const [k, b] of by) { const line = joined(b.g).map((g) => [run(g), g]).sort((p, q) => q[0] - p[0])[0]; if (line[0] > 0.08) L.push(['river', b.c, [...b.n].sort((p, q) => q[1] - p[1])[0][0], 0, 0, 0, line[1].map((v) => Math.round(v * 1e5) / 1e5), k]); } }
    if (z >= 13) { const by = new Map(); for (const f of o.transportation_name || []) { if (f.t !== 2 || /path|track|service|ferry|construction/.test(f.p.class) || f.p.subclass === 'junction') continue; const n = name(f.p) || f.p.ref; if (!n) continue; for (const g of f.g) { let l = 0; for (let i = 2; i < g.length; i += 2) l += Math.hypot(g[i] - g[i - 2], g[i + 1] - g[i - 1]); const b = by.get(n); if (!b || l > b[1]) by.set(n, [f.p.class, l, g]); } } for (const [n, [c, l, g]] of by) if (l > 0.02) L.push(['road', { motorway: 1, trunk: 2, primary: 3, secondary: 4, tertiary: 5 }[c] || 7, n, 0, 0, 0, g.map((v) => Math.round(v * 1e5) / 1e5)]); }
    if (hi) for (const f of o.poi || []) { const c = f.p.class; if (!/^(railway|bus|ferry_terminal|airport)$/.test(c) || (c === 'bus' && f.p.subclass !== 'bus_station')) continue; const n = name(f.p), [x, y] = f.g[0]; if (n && !out(x, y)) L.push(['stop', c === 'railway' && f.p.subclass !== 'tram_stop' ? 1 : c === 'railway' ? 6 : 3, n, x, y, 0]); }
    for (const f of o.aerodrome_label || []) { const n = f.p.iata, [x, y] = f.g[0]; if (n && !out(x, y)) L.push(['air', 1, n, x, y, 0]); } res.lab = L; }
  return [res, move];
}

const LAYERS = ['water', 'waterway', 'landcover', 'landuse', 'park', 'aeroway', 'boundary', 'transportation', 'transportation_name', 'place', 'water_name', 'building', 'poi', 'aerodrome_label'], jobs = new Map();
if (typeof self !== 'undefined' && typeof document === 'undefined' && self.postMessage) self.onmessage = async ({ data: d }) => {
  if (d.stop) { const j = jobs.get(d.stop); if (j) j.abort(); return; } const c = new AbortController(); jobs.set(d.id, c);
  try { const o = await tile(d.z, d.x, d.y, d.z >= 14 ? LAYERS : LAYERS.filter((l) => l !== 'building' && l !== 'poi'), c.signal); if (c.signal.aborted) return; const [r, m] = build(o, d.z, d.km, d.z >= 14 ? clears(d.z, d.x, d.y, d.km) : null); self.postMessage({ id: d.id, ok: true, ...r }, m); }
  catch (e) { if (!c.signal.aborted) self.postMessage({ id: d.id, ok: false, gone: /404|204/.test(e.message), why: e.message }); } finally { jobs.delete(d.id); }
};
