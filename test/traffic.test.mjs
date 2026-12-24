// the traffic's roads and rails, without a browser or the network: small made-up streets, in metres. Do they join up, does everyone keep to
// their side and their direction, and does nobody ever leave the road? usage: node --test test/traffic.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import traffic, { weave, link, unlink, ends, begins, allowed, liking, hourly, TUNNEL, ONEWAY, AGAINST, RAMP } from '../traffic.js';
import { LINE as L, METRES } from '../tiles.js'; import { kmY } from '../geo.js';
const S14 = 128 / 2 ** 14, AX = 4824, AY = 6158, done = (g) => { let r; do r = g.next(); while (!r.done); return r.value; }, wide = (y, z = 14) => 128 / 2 ** z * kmY(64 - (y + 0.5) * 128 / 2 ** z) * 1000;
// a tile as ground.js hands it over. A street is [class, flags, x, z, x, z ...], a track [class, tunnel, kind, x, z ...], a station [rank, x, z],
// all in metres from the tile's north-west corner
function tile(x, y, streets = [], tracks = [], stops = [], z = 14) {
  const s = 128 / 2 ** z, M = wide(y, z), p = [], e = [], rp = [], rl = []; for (const [k, f, ...q] of streets) { e.push(p.length / 3, q.length / 2, k, f, 0, 0, 0); for (let i = 0; i < q.length; i += 2) p.push(q[i] / M, q[i + 1] / M, 0); } for (const [k, u, sub, ...q] of tracks) { rl.push(rp.length / 2, q.length / 2, k, u, sub); for (let i = 0; i < q.length; i++) rp.push(q[i] / M); }
  return { z, x, y, s, X: x * s - 64, Y: y * s - 64, mu: s / M, age: 1, parts: {}, net: { p: Float32Array.from(p), e: Float32Array.from(e), nodes: 0 }, rail: { p: Float32Array.from(rp), l: Float32Array.from(rl) }, lab: stops.map(([r, a, b]) => ['stop', r, 'A', a / M, b / M, 0]) };
}
// the map around it: what traffic.js reads of ground.js, and a camera that looks at (px, pz) metres of tile AX, AY
function world(shown, { left = false, Z = 16, px = 900, pz = 900, coarse = false, reduce = false, now = Date.UTC(2026, 11, 16, 22) } = {}) {
  const M = wide(AY), k = S14 / M, G = { org: new THREE.Vector3(), Z, shown, x: AX * S14 - 64 + px * k, y: -(AY * S14 - 64 + pz * k), U: { uW: { value: new Float32Array(18) } }, near: (x) => x, pieceAt: () => 0, keepsLeft: () => left }, cam = new THREE.OrthographicCamera(-12.8, 12.8, 8, -8, 0.1, 400), o = { G, cam, now, on: { cars: true, rail: true }, k };
  o.look = () => { G.kmu = kmY(G.y); G.pxu = 256 * 2 ** G.Z / 128; G.mpp = G.kmu * 1000 / G.pxu; G.org.set(Math.round(G.x * 4) / 4, 0, Math.round(-G.y * 4) / 4); cam.zoom = G.pxu / 50; cam.position.set(G.x, 100, -G.y); cam.up.set(0, 0, -1); cam.lookAt(G.x, 0, -G.y); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); for (let i = 0; i < 18; i++) G.U.uW.value[i] = Math.max(4, METRES[i] / G.mpp); }; o.look();
  o.T = traffic({ THREE, G, scene: new THREE.Scene(), card: (c) => new THREE.MeshStandardMaterial(c), coarse, reduce }); o.I = o.T._; o.step = (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) { o.look(); o.T.frame(cam, dt, { now: o.now, on: o.on, busy: o.busy }); } }; return o;
}
// the nearest point of a tile's lines: how far away it is, and how wide that road is
const nearest = (P, x, z, W) => { let best = 1e9, half = 0; for (let e = 0; e < P.ne; e++) for (let j = P.ea[e]; j < P.ea[e] + P.en[e] - 1; j++) { const dx = P.px[j + 1] - P.px[j], dz = P.pz[j + 1] - P.pz[j], t = Math.max(0, Math.min(1, ((x - P.px[j]) * dx + (z - P.pz[j]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(P.px[j] + dx * t - x, P.pz[j] + dz * t - z), w = W ? W[P.wi[e]] / 2 : 0; if (d - w < best - half) { best = d; half = w; } } return [best, half]; };
const M = wide(AY), degrees = (P) => Array.from(P.deg).sort((a, b) => b - a);

test('streets that meet are joined, also where the map lost the point they share', () => {
  const T = done(weave(tile(AX, AY, [[L.minor, 0, 100, 900, 1700, 900], [L.minor, 0, 800, 100, 800, 899.2]]))); assert.equal(T.ne, 3); assert.equal(degrees(T)[0], 3);
  const X = done(weave(tile(AX, AY, [[L.minor, 0, 100, 900, 1700, 900], [L.minor, 0, 800, 100, 800, 1500]]))); assert.equal(X.ne, 4); assert.equal(degrees(X)[0], 4);
  const both = done(weave(tile(AX, AY, [[L.minor, 0, 100, 900, 800, 900, 1700, 900], [L.minor, 0, 800, 100, 800, 900, 800, 1500]]))); assert.equal(both.ne, 4); assert.equal(degrees(both)[0], 4); // (each has a point of its own right there)
  const lost = done(weave(tile(AX, AY, [[L.minor, 0, 100, 900, 800, 900], [L.minor, 0, 802.6, 900, 1500, 900]]))); assert.deepEqual(degrees(lost), [1, 1]); assert.ok(Math.abs(lost.el[0] - 1400) < 0.1); // (a piece under 3 m is missing between them; what only follows one another becomes one)
  const turned = done(weave(tile(AX, AY, [[L.primary, ONEWAY, 100, 900, 800, 900], [L.primary, AGAINST, 1500, 900, 800, 900], [L.primary, 0, 1500, 900, 1500, 300]]))); assert.equal(turned.ne, 2); assert.ok(allowed(turned, 0) !== allowed(turned, 1)); // (also when one of them is written down backwards; a one-way road and a two-way one stay apart)
  const under = done(weave(tile(AX, AY, [[L.minor, 0, 100, 900, 1700, 900], [L.primary, TUNNEL, 800, 100, 800, 1500]]))); assert.equal(under.ne, 2); assert.equal(degrees(under)[0], 1); // (a tunnel passes below)
});

// bridge decks as tiles.js draws them, in planks of 6 m: [class, x, z, height, x, z, height]
const decked = (t, decks) => { const pos = [], tone = []; for (const [k, x0, z0, h0, x1, z1, h1] of decks) { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(l / 6), nx = (z0 - z1) / l * 4, nz = (x1 - x0) / l * 4, at = (i) => [x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, h0 + (h1 - h0) * i / n + 0.2]; for (let i = 0; i < n; i++) { const [ax, az, ah] = at(i), [bx, bz, bh] = at(i + 1); pos.push((ax - nx) / M, ah, (az - nz) / M, (ax + nx) / M, ah, (az + nz) / M, (bx + nx) / M, bh, (bz + nz) / M, (bx - nx) / M, bh, (bz - nz) / M); tone.push(k, k, k, k); } }
  t.parts = { deck: { geometry: { attributes: { position: { array: Float32Array.from(pos) }, tone: { array: Uint8Array.from(tone) } } } } }; return t; };
test('a bridge is driven at the height it is drawn at, and where its pieces are drawn as a step, the lower one climbs', () => {
  const k = L.primary, made = (roads, decks) => done(weave(decked(tile(AX, AY, roads), decks))), line = (P, x0, x1) => { const o = []; for (let i = 0; i < P.px.length; i++) if (Math.abs(P.pz[i] - 900) < 0.1 && P.px[i] >= x0 && P.px[i] <= x1) o.push(P.ph[i]); assert.ok(o.length); return [Math.min(...o), Math.max(...o)]; }, steep = (P) => { let m = 0; for (let e = 0; e < P.ne; e++) for (let j = P.ea[e] + 1; j < P.ea[e] + P.en[e]; j++) if (P.c[j] - P.c[j - 1] > 0.1) m = Math.max(m, Math.abs(P.ph[j] - P.ph[j - 1]) / (P.c[j] - P.c[j - 1])); return m; };
  const dip = made([[k, 0, 100, 900, 400, 900], [k, 0, 400, 900, 436, 900], [k, 0, 436, 900, 800, 900]], [[k, 100, 900, 19.5, 400, 900, 19.5], [k, 400, 900, 6.5, 436, 900, 6.5], [k, 436, 900, 19.5, 800, 900, 19.5]]); assert.equal(dip.ne, 1); assert.ok(line(dip, 100, 800)[0] > 18.5); // (a short low piece between two high ones: nobody dives)
  const step = made([[k, 0, 100, 900, 400, 900], [k, 0, 400, 900, 800, 900]], [[k, 100, 900, 6.5, 400, 900, 6.5], [k, 400, 900, 13, 800, 900, 13]]); assert.equal(step.ne, 1); assert.ok(steep(step) < 0.3); assert.ok(line(step, 100, 350)[1] < 6.6); assert.ok(line(step, 400, 800)[0] > 12.9);
  const fork = made([[k, 0, 100, 900, 400, 900], [k, 0, 400, 900, 800, 900], [k, RAMP, 400, 900, 700, 980]], [[k, 100, 900, 6.5, 400, 900, 6.5], [k, 400, 900, 6.5, 800, 900, 6.5], [k, 400, 900, 13, 700, 980, 13]]); assert.ok(line(fork, 100, 399)[1] < 6.6 && line(fork, 401, 800)[1] < 6.6); // (a branch drawn higher does not lift the road it leaves)
  const over = [k, 100, 900, 6.5, 1000, 900, 6.5], ramp = [k, 300, 930, 6.5, 600, 900.4, 0], main = [k, 0, 100, 900, 1000, 900], slip = [k, RAMP, 300, 930, 600, 900.4], foot = (P) => { let h = 1e9; for (let i = 0; i < P.px.length; i++) if (Math.hypot(P.px[i] - 600, P.pz[i] - 900.4) < 0.3) h = Math.min(h, P.ph[i]); return h; };
  assert.ok(foot(made([main, slip, [L.minor, 0, 600, 900.4, 900, 900.4]], [over, ramp])) < 0.1); assert.ok(foot(made([main, slip], [over, ramp])) > 6.4); // (it comes down to a street under the bridge; without one it can only be meant to join the bridge)
});

test('a tile ends at its border, and the road goes on in the next one at the same place', () => {
  const pair = (x0, x1) => [[L.trunk, ONEWAY, x0, 500, x1, 500], [L.trunk, ONEWAY, x1, 491, x0, 491]], A = done(weave(tile(AX, AY, [...pair(1000, M + 25), [L.minor, 0, 1000, 700, M + 25, 700]]))), B = done(weave(tile(AX + 1, AY, [...pair(-25, 700), [L.minor, 0, -25, 700, 700, 700]])));
  assert.ok(A.px.every((x) => x <= M + 1e-3) && B.px.every((x) => x >= -1e-3)); assert.equal(link(A, B), 3);
  for (let i = 0; i < A.nn; i++) if (A.lp[i]) { assert.equal(A.lp[i], B); assert.ok(Math.abs(A.nz[i] - B.nz[A.ln[i]]) < 0.05); assert.equal(B.lp[A.ln[i]], A); }
  const on = (P, d) => { const m = ends(P, d), q = P.lp[m], n = P.ln[m]; return [...q.oa.slice(q.os[n], q.os[n + 1])].filter((o) => liking(P, d, q, o) > 0); }; assert.equal(on(A, 0).length, 1); assert.equal(on(B, 2).length, 1); // (each of the two one-way roads leads into its own other half)
  const down = done(weave(tile(AX, AY + 1, [[L.minor, 0, 400, -25, 400, 600]]))), up = done(weave(tile(AX, AY, [[L.minor, 0, 400 * M / wide(AY + 1), 900, 400 * M / wide(AY + 1), M + 25]]))); assert.equal(link(up, down), 1); assert.equal(link(A, down), 0);
  unlink(A); assert.ok(A.lp.every((o) => !o) && B.lp.every((o) => !o) && !B.links.length);
});

// a town with one big crossing: two wide roads, each with a road of its own for both directions
const square = () => tile(AX, AY, [...Array.from({ length: 22 }, (_, i) => [L.minor, 0, 60, 30 + i * 30, 1750, 30 + i * 30]), [L.primary, ONEWAY, 893, 800, 893, 1290, 893, 1800], [L.primary, ONEWAY, 907, 1800, 907, 800], [L.primary, ONEWAY, 1750, 1293, 100, 1293], [L.primary, ONEWAY, 100, 1307, 1750, 1307]]);
test('where wide roads meet, the crossings a few metres apart are one, with one light', () => {
  const P = done(weave(square())), at = []; for (let i = 0; i < P.nn; i++) if (P.deg[i] === 4 && Math.hypot(P.nx[i] - 900, P.nz[i] - 1300) < 12) at.push(i); assert.equal(at.length, 4); assert.ok(P.town);
  for (const i of at) { assert.equal(P.sig[i], 1); assert.equal(P.hub[i], P.hub[at[0]]); assert.equal(P.sp[i], P.sp[at[0]]); assert.equal(P.sx[i], P.sx[at[0]]); } assert.equal(P.in.reduce((a, b) => a + b), 4);
  const w = world([square()], { px: 900, pz: 1300, Z: 17 }), { I, k } = w, D = [4.7, 4.8, 5.8, 12, 9.8, 1.85], B = [1.9, 1.9, 2.1, 2.4, 2.3, 0.5]; w.busy = 1; w.on.rail = false; w.step(150); let met = 0, seen = 0, stood = 0, went = 0; // (does anybody there ever drive through somebody else?)
  for (let f = 0; f < 1500; f++) { w.step(); if (f % 5) continue; const C = I.cars().filter((i) => I.gw[i] > 0.6 && Math.hypot(I.X[i] / k - (900 + (w.I.roads[0].gx) / k), I.Z[i] / k - (1300 + (w.I.roads[0].gz) / k)) < 26); seen += C.length; for (const i of C) { if (I.cV[i] < 0.4) stood++; else went++; for (const j of C) { if (j <= i) continue; const dx = (I.X[j] - I.X[i]) / k, dz = (I.Z[j] - I.Z[i]) / k, c = Math.abs(I.hx[i] * I.hx[j] + I.hz[i] * I.hz[j]), s = Math.abs(I.hx[i] * I.hz[j] - I.hz[i] * I.hx[j]), apart = (x, z, a, b, u, v) => Math.abs(dx * x + dz * z) > (a + b * u + v) / 2 - 0.2, [a, b, m, n] = [D[I.ck[i]], D[I.ck[j]], B[I.ck[i]], B[I.ck[j]]]; if (!(apart(I.hx[i], I.hz[i], a, b, c, n * s) || apart(-I.hz[i], I.hx[i], m, b, s, n * c) || apart(I.hx[j], I.hz[j], b, a, c, m * s) || apart(-I.hz[j], I.hx[j], n, a, s, m * c))) met++; } } }
  assert.ok(seen > 300 && went > 100, `${seen} ${went}`); assert.ok(met <= seen * 0.01, `${met} times in ${seen}`);
});

test('one-way signs hold, straight on and the bigger road come first, and a blind alley last', () => {
  const P = done(weave(tile(AX, AY, [[L.secondary, 0, 100, 900, 800, 900], [L.secondary, 0, 800, 900, 1700, 900], [L.secondary, 0, 800, 900, 800, 1700], [L.minor, 0, 800, 900, 800, 100], [L.minor, 0, 100, 1700, 1700, 1700], [L.minor, 0, 1700, 1700, 1700, 900], [L.minor, 0, 100, 900, 100, 1700], [L.minor, 0, 100, 100, 1700, 100], [L.minor, 0, 100, 100, 100, 900], [L.minor, 0, 1700, 100, 1700, 900], [L.minor, 0, 300, 900, 300, 820]])));
  const to = (x, z) => { for (let d = 0; d < P.ne * 2; d++) { const n = ends(P, d), a = begins(P, d); if (Math.hypot(P.nx[a] - 800, P.nz[a] - 900) < 1 && Math.hypot(P.nx[n] - x, P.nz[n] - z) < 1) return d; } }, from = to(300, 900) ^ 1, w = (d) => liking(P, from, P, d); // (coming from the west)
  assert.ok(w(to(1700, 900)) > w(to(800, 1700))); assert.ok(w(to(800, 1700)) > w(to(800, 100))); assert.ok(w(from ^ 1) < 0.01);
  let blind = -1; for (let d = 0; d < P.ne * 2; d++) if (P.nz[ends(P, d)] === P.nz[ends(P, d)] && Math.abs(P.nz[ends(P, d)] - 820) < 0.5) blind = d; assert.ok(P.blind[blind] && !P.blind[blind ^ 1]);
  const O = done(weave(tile(AX, AY, [[L.minor, 0, 100, 900, 800, 900], [L.minor, ONEWAY, 800, 900, 1700, 900], [L.minor, AGAINST, 800, 900, 800, 100]]))); assert.ok(allowed(O, 2) && !allowed(O, 3) && !allowed(O, 4) && allowed(O, 5)); assert.ok(liking(O, 0, O, 2) > 0); assert.equal(liking(O, 0, O, 4), 0); assert.equal(O.lb[4] - O.lb[3], 0); // (and there is no lane to drive the wrong way in)
});

const city = () => { const A = [], B = [], both = (k, f, ...p) => { const q = p.map((v, i) => (i % 2 ? v : v - M)); A.push([k, f, ...p]); B.push([k, f, ...q]); }; // (two tiles with one town across their border)
  both(L.primary, 0, 200, 900, M * 2 - 200, 900); both(L.minor, ONEWAY, 200, 700, M * 2 - 200, 700); both(L.minor, AGAINST, 200, 1100, M * 2 - 200, 1100); both(L.trunk, ONEWAY, 200, 500, M * 2 - 200, 500); for (let x = 1240; x < M + 600; x += 160) both(L.tertiary, 0, x, 500, x, 1100); both(L.minor, 0, 1240, 700, 1240, 1200, 1330, 1290, 1500, 1290, 1560, 1200, 1560, 1100); return [tile(AX, AY, A), tile(AX + 1, AY, B)]; };
for (const left of [false, true]) test(`everyone stays on the road, on the ${left ? 'left' : 'right'}, and goes the way they may`, () => {
  const w = world(city(), { left, px: M, pz: 880, Z: 16 }), { T, I, k } = w, was = new Map(); w.busy = 1; w.step(60); let checked = 0, crossed = 0, turned = 0, cars = 0;
  for (let f = 0; f < 1300; f++) { w.step(); const list = I.cars(); cars = Math.max(cars, list.length); for (const i of list) {
    const P = I.cP[i], d = I.cD[i], id = I.fa[i], x = I.X[i] / k, z = I.Z[i] / k, b = was.get(i); assert.ok(allowed(P, d), 'against a one-way sign'); assert.ok(Number.isFinite(x + z + I.hx[i] + I.hz[i] + I.cV[i]));
    if (b && b[2] === id) { const step = Math.hypot(x - b[0], z - b[1]); assert.ok(step < Math.max(I.cV[i], b[3]) / 30 * 1.7 + 0.12, `a leap of ${step.toFixed(2)} m at ${I.cV[i].toFixed(1)} m/s`); if (b[4] !== P) crossed++; } was.set(i, [x, z, id, I.cV[i], P]); if (I.fD[i] >= 0) turned++; if (f % 10) continue; checked++;
    const u = (I.X[i] - P.gx) / P.k, v = (I.Z[i] - P.gz) / P.k, F = I.fP[i], n0 = nearest(P, u, v, I.wide), n1 = F && F !== P ? nearest(F, (I.X[i] - F.gx) / F.k, (I.Z[i] - F.gz) / F.k, I.wide) : n0, [far, half] = n0[0] - n0[1] < n1[0] - n1[1] ? n0 : n1; assert.ok(far < half + (I.fD[i] >= 0 ? 1.1 : I.ck[i] === 3 || I.ck[i] === 4 ? 0.6 : 0.3), `${(far - half).toFixed(1)} m beside the road`); // (the middle of a bus or a lorry swings a little over the kerb at a corner)
    if (I.fD[i] < 0 && I.cS[i] > 12 && !(P.ef[d >> 1] & (ONEWAY | AGAINST))) { const [x0, z0, , tx, tz] = I.at(P, d, I.cS[i] - 1.3), side = (v - z0) * tx - (u - x0) * tz; if (I.hx[i] * tx + I.hz[i] * tz > 0.998) assert.ok(left ? side < -0.3 : side > 0.3, `on the wrong side: ${side.toFixed(2)}`); } } }
  assert.ok(checked > 2000 && crossed > 5 && turned > 100 && cars > 40, `${checked} ${crossed} ${turned} ${cars}`); assert.ok(T.stats().joined >= 4);
});

test('a pause and a jump of the clock move nobody, and leaving the streets empties them', () => {
  const w = world(city(), { px: M, pz: 880 }), { T, I } = w; w.step(200); const at = I.cars().filter((i) => I.on[i]).map((i) => [i, I.X[i], I.Z[i], I.fa[i]]); assert.ok(at.length > 15); w.now += 7.7 * 3600000; w.step(20, 0); for (const [i, x, z, id] of at) { assert.equal(I.fa[i], id); assert.ok(Math.hypot(I.X[i] - x, I.Z[i] - z) < 1e-9); }
  const i = I.cars().find((c) => I.on[c] && I.gw[c] >= 1), hit = T.pick((I.X[i] - (w.G.x - w.G.org.x)) * w.G.pxu / 640, -(I.Z[i] - (-w.G.y - w.G.org.z)) * w.G.pxu / 400, w.cam); assert.ok(hit && /modeled/.test(hit.label)); assert.ok(Math.hypot(hit.x - w.G.x, hit.y - w.G.y) < 0.02); assert.equal(T.pick(0.99, 0.99, w.cam), null);
  w.on = { cars: false, rail: true }; w.step(120); assert.equal(T.stats().cars, 0); w.on = undefined; w.step(60); assert.ok(T.stats().cars > 0); w.G.Z = 13; w.step(2); assert.equal(T.stats().cars, 0); T.stop(); assert.equal(T.stats().tiles, 0);
});

test('a live feed can set the speeds, and the numbers follow the hour', () => {
  const w = world(city(), { px: M, pz: 880 }), P = () => w.I.roads[0]; w.T.speedOf = (lat, lon, k) => (k === L.primary ? 9 : null); w.step(120); const e = P().ek.indexOf(L.primary); assert.ok(Math.abs(P().lim[e] - 2.5) < 1e-6); assert.equal(P().lim[P().ek.indexOf(L.minor)], P().own[P().ek.indexOf(L.minor)]); w.T.speedOf = null; w.step(4); assert.equal(P().lim[e], P().own[e]);
  // (a one-way road also says which way it runs, so that it takes the counter on its own side: east, west, north; a two-way road says -1)
  const one = world([tile(AX, AY, [[L.primary, ONEWAY, 100, 500, 900, 500], [L.secondary, AGAINST, 100, 700, 900, 700], [L.motorway, ONEWAY, 1000, 1500, 1000, 1100], [L.tertiary, 0, 100, 900, 900, 900]])], { px: 500, pz: 700 }), ways = new Map(); one.T.speedOf = (lat, lon, k, way) => { ways.set(k, way); return null; }; one.step(60); assert.deepEqual([L.primary, L.secondary, L.motorway, L.tertiary].map((k) => Math.round(ways.get(k))), [90, 270, 0, -1]);
  assert.ok(hourly(8.5) > 0.9 && hourly(3) < 0.1 && hourly(24.5) === hourly(0.5) && Math.abs(hourly(23.999) - hourly(0)) < 0.01);
  const few = world(city(), { px: M, pz: 880, reduce: true }), many = world(city(), { px: M, pz: 880 }); few.busy = many.busy = 1; few.step(200); many.step(200); assert.ok(few.T.stats().cars < many.T.stats().cars * 0.75);
});

test('trains keep to their track and their side, stop at the station and turn back without moving a carriage', () => {
  const line = [[L.rail, 0, 1, 100, 900, 700, 900, 1100, 980, 1700, 980], [L.rail, 0, 1, 100, 904.5, 699, 904.5, 1099, 984.5, 1700, 984.5]], w = world([tile(AX, AY, [], line, [[1, 900, 960]])], { px: 900, pz: 930, Z: 16 }), { T, I, k } = w; w.step(30); const P = I.rails[0]; assert.ok(P.way[0] * P.way[1] < 0); const place = new Map(); let stood = 0, back = 0, most = 0;
  for (let f = 0; f < 3600; f++) { w.step(); most = Math.max(most, T.stats().trains); for (const t of I.TR) { if (!t.on) continue; const d = t.hd[0]; if (t.rest > 0 && Math.abs(P.nx[ends(P, d)] - 100) > 100 && t.v === 0) { const m = [2].map((j) => { const a = t.ys[j].m.instanceMatrix.array, q = t.sl[j] * 16; return [a[q + 12] / k - P.gx / k, a[q + 14] / k - P.gz / k]; })[0]; if (Math.hypot(m[0] - 900, m[1] - 942) < 6) stood++; }
    for (let j = 0; j < 5; j++) { const a = t.ys[j].m.instanceMatrix.array, q = t.sl[j] * 16, x = a[q + 12] / k, z = a[q + 14] / k, id = t.ys[j].m.name + t.sl[j], b = place.get(id); if (!Math.hypot(a[q], a[q + 2])) { place.delete(id); continue; } if (b && b[2] === t.fa) { assert.ok(Math.hypot(x - b[0], z - b[1]) < t.v / 30 * 1.6 + 0.35, `a carriage leapt ${Math.hypot(x - b[0], z - b[1]).toFixed(1)} m`); if (b[3] === (d ^ 1)) back++; } place.set(id, [x, z, t.fa, d]); if (f % 15 === 0) { const [far] = nearest(P, (x * k - P.gx) / P.k, (z * k - P.gz) / P.k); assert.ok(far < 2.3, `${far.toFixed(1)} m beside the track`); } } } }
  assert.ok(most >= 1 && stood > 0 && back > 0, `${most} trains, ${stood} at the station, ${back} turned`);
});

test('a train stays when its tile is swapped for one of another zoom', () => {
  const near = tile(AX, AY, [], [[L.rail, 0, 0, 40, 900, M - 40, 900]]), x = AX >> 1, y = AY >> 1, M13 = wide(y, 13), far = tile(x, y, [], [[L.rail, 0, 0, (AX & 1) * M13 / 2 + 40, (AY & 1) * M13 / 2 + 901, (AX & 1) * M13 / 2 + M - 40, (AY & 1) * M13 / 2 + 901]], [], 13), w = world([near], { px: 900, pz: 900, Z: 14 }), { I } = w; w.busy = 1; w.step(300);
  const t = I.TR.find((o) => o.on && o.g >= 1); assert.ok(t); const id = t.fa; w.G.Z = 13.4; w.step(2); const a = [t.x, t.z]; w.G.shown = [far]; for (let f = 0; f < 60; f++) { const b = [t.x, t.z]; w.step(); assert.ok(t.on && t.fa === id); assert.ok(Math.hypot(t.x - b[0], t.z - b[1]) / w.k < 6, 'it leapt'); } assert.equal(t.hp[0].z, 13); assert.ok(Math.hypot(t.x - a[0], t.z - a[1]) / w.k < 200);
});
