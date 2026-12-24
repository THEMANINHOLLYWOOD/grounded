// The cabin walk-through: seat layouts, who sits where, and the three.js scene, all without a browser.
// Run: node test/cabin.test.mjs   (reads the layouts the site itself serves, d/k1/cabins.json, or CABINS=/path/to/cabins.json)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three/build/three.module.min.js';
import { layoutCabin, fillSeats, buildCabinScene, __parts as G } from '../cabin.js';

const ok = m => console.log('ok  ' + m);
const DATA = JSON.parse(readFileSync(process.env.CABINS || new URL('../d/k1/cabins.json', import.meta.url), 'utf8')), { types, configs } = DATA;

// ---- the cases: real layouts (every variant of the named ones), a 1-2 regional, and aircraft with no published layout
const NAMED = ['UAL:B39M', 'UAL:B77W', 'UAL:B789', 'AAL:B738', 'AAL:B77W', 'DAL:A359', 'DAL:BCS1', 'DAL:B712', 'SWA:B38M', 'ASA:E75L', 'JBU:A21N', 'UAX:E145', 'UAL:B763', 'UAL:A21N', 'AAL:A321', 'JBU:A321', 'ASA:A332', 'SKW:CRJ2', 'DAL:A21N', 'AAL:B772', 'MXY:BCS3', 'FFT:A20N', 'UAL:B764', 'DAL:B753', 'ASA:B789'];
const cases = [];
for (const key of NAMED) { assert.ok(configs[key], key + ' is in cabins.json'); configs[key].forEach((config, i) => cases.push({ id: key + '#' + i, config, type: types[key.split(':')[1]] })); }
for (const [key, list] of Object.entries(configs)) if (!NAMED.includes(key)) cases.push({ id: key + '#0', config: list[0], type: types[key.split(':')[1]] });   // and the first layout of everything else
const GENERIC = ['B739', 'A388', 'E145', 'C172', 'GLF6', 'DH8D', 'B744', 'PC12', 'C525', 'BE20', 'MD11'];
for (const t of GENERIC) { assert.ok(types[t], t + ' is in cabins.json'); cases.push({ id: 'generic:' + t, config: null, type: types[t] }); }
cases.push({ id: 'generic:nothing', config: null, type: null }, { id: 'no-type:UAL:B39M', config: configs['UAL:B39M'][0], type: null });
assert.ok(cases.filter(c => c.config).length >= 25, 'at least 25 real layouts');
assert.ok(cases.some(c => c.config && c.config.cabins.some(k => k.layout === '1-2')), 'a 1-2 regional is covered');

// ---- layout
const layouts = cases.map(c => ({ ...c, L: layoutCabin(c.config, c.type) }));
for (const { id, config, type, L } of layouts) {
  const want = config ? config.seats : (type?.body === 'freighter' ? 0 : type ? type.typical_seats : 150);
  assert.equal(L.seats.length, want, id + ': seat count'); assert.equal(L.total, want, id + ': total'); assert.equal(L.generic, !config, id + ': generic flag');
  if (config) { assert.equal(L.cabins.length, config.cabins.length, id + ': cabins'); config.cabins.forEach((c, i) => { assert.equal(L.seats.filter(s => s.cabin === i).length, c.seats, `${id}: ${c.name} count`); assert.equal(L.cabins[i].seats, c.seats); assert.equal(L.cabins[i].name, c.name); }); }
  assert.equal(L.cabins.reduce((a, c) => a + c.seats, 0), want, id + ': cabins add up');
  assert.ok(L.width > 0 && L.length > 0 && isFinite(L.width) && isFinite(L.length), id + ': size');
  if (type?.cabin_width_m) assert.equal(L.width, type.cabin_width_m, id + ': width is the type\'s cabin width');
  if (type?.length_m && L.total) assert.ok(L.length < type.length_m, `${id}: cabin (${L.length.toFixed(1)} m) is shorter than the aircraft (${type.length_m} m)`);
  // every seat is a finite spot inside the cabin, on a row, with a letter
  const seen = new Set();
  for (const s of L.seats) {
    for (const k of ['x', 'z', 'w', 'd', 'pitch']) assert.ok(Number.isFinite(s[k]), `${id}: seat ${k}`);
    assert.ok(Math.abs(s.x) + s.w / 2 <= L.width / 2 + 1e-9, `${id}: seat ${s.row}${s.letter} is inside the cabin width (x ${s.x.toFixed(2)}, w ${s.w.toFixed(2)}, half ${(L.width / 2).toFixed(2)})`);
    assert.ok(s.z - s.d / 2 >= -1e-9 && s.z + s.d / 2 <= L.length + 1e-9, `${id}: seat is inside the cabin length`);
    assert.ok(s.w >= .3 && s.w <= .65 && s.pitch >= .72 - 1e-9, `${id}: seat size (w ${s.w.toFixed(2)}, pitch ${s.pitch.toFixed(2)})`);
    assert.match(s.letter, /^[A-HJ-NP-Z]$/, id + ': letter'); assert.ok('wam'.includes(s.kind));
    const tag = s.row + s.letter; assert.ok(!seen.has(tag), `${id}: seat ${tag} only once`); seen.add(tag);
    const c = L.cabins[s.cabin]; assert.ok(s.z > c.z0 && s.z < c.z1, id + ': seat is in its cabin');
    for (const ax of c.aisles) assert.ok(Math.abs(s.x - ax) >= .22, `${id}: aisle clear of seat ${tag} (${Math.abs(s.x - ax).toFixed(2)} m)`);
    if (s.cabin === L.main) for (const ax of L.aisles) assert.ok(Math.abs(s.x - ax) >= .22, id + ': main aisle clear');
  }
  // no two seats closer than 0.40 m (seats are stored row by row, so only near neighbours need comparing)
  for (let i = 0; i < L.seats.length; i++) for (let j = i + 1; j < L.seats.length && L.seats[j].z - L.seats[i].z < .45; j++) {
    const a = L.seats[i], b = L.seats[j], dist = Math.hypot(a.x - b.x, a.z - b.z); assert.ok(dist >= .4, `${id}: ${a.row}${a.letter} and ${b.row}${b.letter} are ${dist.toFixed(2)} m apart`);
  }
  // rows run front to back, numbered on across cabins; cabins follow each other without overlap
  L.rows.forEach((r, i) => { assert.equal(r.n, i + 1, id + ': row numbers run on'); if (i) { assert.ok(r.z > L.rows[i - 1].z + .7, id + ': rows monotonic in z'); assert.ok(r.cabin >= L.rows[i - 1].cabin); } assert.ok(L.seats.some(s => s.row === r.n), id + ': no empty row'); });
  L.cabins.forEach((c, i) => { assert.ok(c.z1 > c.z0); if (i) assert.ok(c.z0 >= L.cabins[i - 1].z1 - 1e-9, id + ': cabins in order'); assert.equal(typeof c.premium, 'boolean'); assert.ok(c.aisles.length >= 1); });
  assert.ok(Array.isArray(L.aisles) && L.aisles.length >= 1 && L.aisles.every(Number.isFinite), id + ': aisles');
  if (type?.aisles === 2 && L.total) assert.equal(L.aisles.length, 2, id + ': twin aisle');
}
ok(`layout: ${layouts.length} cabins (${layouts.filter(c => c.config).length} real layouts, ${layouts.filter(c => !c.config).length} generic): counts, spacing, width, aisles, rows`);

// a few facts about known aircraft
const by = id => layouts.find(c => c.id === id).L;
{ const L = by('UAL:B39M#0'); assert.deepEqual(L.cabins.map(c => c.premium), [true, false, false]); assert.equal(L.aisles.length, 1); assert.ok(Math.abs(L.aisles[0]) < 1e-9, '737: the aisle is on the centreline');
  assert.equal(L.seats.filter(s => s.row === 1).map(s => s.letter).join(''), 'ABEF'); assert.equal(L.seats.filter(s => s.row === 6).map(s => s.letter).join(''), 'ABCDEF'); assert.ok(L.seats[0].x < 0, 'seat A is on -x');
  assert.ok(L.cabins[1].z0 - L.cabins[0].z1 > 1, 'a galley gap after First'); assert.ok(Math.abs(L.cabins[2].z0 - L.cabins[1].z1) < 1e-9, 'Economy Plus runs straight into Economy');
  assert.ok(L.cabins[0].w > L.cabins[2].w + .08, 'First seats are wider'); assert.ok(Math.abs(L.cabins[2].pitch - 30 * .0254) < 1e-9, '30 in pitch'); }
{ const L = by('UAL:B77W#0'); assert.equal(L.cabins[0].cls, 'suite'); assert.ok(L.cabins[0].pitch >= 1.5); assert.equal(L.aisles.length, 2); assert.ok(L.aisles[0] < 0 && L.aisles[1] > 0);
  assert.equal(L.seats.filter(s => s.row === 1).length, 4); assert.equal(L.seats.filter(s => s.cabin === 3 && s.row === L.rows.find(r => r.cabin === 3).n).length, 10);
  assert.equal(L.rows[L.rows.length - 1].cabin, 3); assert.equal(L.seats.filter(s => s.row === L.rows.length).length, 204 - 20 * 10, 'the last row holds what is left over'); }
{ const L = by('UAX:E145#0'), r = L.seats.filter(s => s.row === 5); assert.equal(r.length, 3); assert.ok(r[0].x < L.cabins[r[0].cabin].aisles[0] && r[1].x > L.cabins[r[1].cabin].aisles[0], '1-2: one seat left of the aisle, two right'); }
{ const L = by('JBU:A321#0'); assert.deepEqual([1, 2, 3, 4, 5].map(n => L.seats.filter(s => s.row === n).length), [4, 2, 4, 2, 4], 'Mint: suites alternate 2-2 and 1-1'); }
{ const L = by('generic:B739'); assert.equal(L.cabins.length, 2); assert.equal(L.cabins[0].layout, '2-2'); assert.equal(L.cabins[1].layout, '3-3'); }
{ const L = by('generic:A388'); assert.equal(L.cabins[0].layout, '1-2-1'); assert.equal(L.cabins[L.cabins.length - 1].layout, '3-4-3'); assert.equal(L.body, 'wide'); }
{ const L = by('generic:E145'); assert.equal(L.cabins[0].layout, '1-2'); } { const L = by('generic:C172'); assert.equal(L.total, 3); assert.equal(L.cabins[0].layout, '1-1'); assert.ok(L.height < 1.4); }
{ const L = by('generic:MD11'); assert.equal(L.total, 0); assert.equal(L.rows.length, 0); }
assert.equal(layoutCabin(configs['UAL:B39M'], types.B39M).total, 179, 'a whole configs entry (array) takes its first layout');
assert.deepEqual(layoutCabin(configs['DAL:A359'][0], types.A359), layoutCabin(configs['DAL:A359'][0], types.A359), 'layout is pure');
ok('layout: known aircraft come out right (737 MAX 9, 777-300ER, ERJ 145, A321 Mint, generic 737-900, A380, 172, freighter)');

// ---- who sits where
const count = o => o.reduce((a, b) => a + b, 0);
for (const { id, L } of layouts) {
  for (const pct of [0, 1, 37.5, 82, 99, 100]) { const o = fillSeats(L.total, pct, 'UA1930-2026-12-20', L); assert.ok(o instanceof Uint8Array && o.length === L.total); assert.equal(count(o), Math.round(L.total * pct / 100), `${id}: ${pct}% exact`); }
  assert.equal(count(fillSeats(L.total, null, 'x', L)), 0, id + ': unknown load = nobody drawn'); assert.equal(count(fillSeats(L.total, undefined, 'x', L)), 0);
  assert.deepEqual(fillSeats(L.total, 82, 'seed-a', L), fillSeats(L.total, 82, 'seed-a', L), id + ': deterministic'); assert.deepEqual(fillSeats(L, 82, 'seed-a'), fillSeats(L.total, 82, 'seed-a', L), id + ': layout as first argument');
  if (L.total >= 40) assert.notDeepEqual(fillSeats(L.total, 60, 'seed-a', L), fillSeats(L.total, 60, 'seed-b', L), id + ': another seed, another cabin');
  const a = fillSeats(L.total, 70, 's', L), b = fillSeats(L.total, 85, 's', L); for (let i = 0; i < L.total; i++) assert.ok(b[i] >= a[i], id + ': a fuller flight only adds people');
}
assert.equal(count(fillSeats(179, 82, 'n')), 147); assert.equal(count(fillSeats(179, 250, 'n')), 179); assert.equal(count(fillSeats(179, -5, 'n')), 0); assert.equal(fillSeats(0, 80, 'n').length, 0); assert.notDeepEqual(fillSeats(179, 50, 'a'), fillSeats(179, 50, 'b'));
// middle seats fill last, premium and front first: averaged over many seeds at 60% full
{ const L = by('UAL:B39M#0'), share = { w: 0, a: 0, m: 0 }, n = { w: 0, a: 0, m: 0 }; let prem = 0, eco = 0, front = 0, rear = 0; const E = L.seats.map((s, i) => i).filter(i => L.seats[i].cabin === 2), half = E.length >> 1;
  for (const s of L.seats) n[s.kind]++;
  for (let k = 0; k < 60; k++) { const o = fillSeats(L.total, 60, 'seed' + k, L); L.seats.forEach((s, i) => { if (o[i]) share[s.kind]++; if (s.cabin === 0) prem += o[i]; else eco += o[i]; }); E.forEach((i, j) => { if (j < half) front += o[i]; else rear += o[i]; }); }
  const f = k => share[k] / n[k] / 60; assert.ok(n.m > 0 && f('m') < f('w') - .2 && f('m') < f('a') - .2, `middle seats ${f('m').toFixed(2)} vs window ${f('w').toFixed(2)} and aisle ${f('a').toFixed(2)}`);
  assert.ok(prem / 20 > eco / 159, 'the front cabin is fuller'); assert.ok(front > rear, 'the front of economy is fuller than the back'); }
ok('fillSeats: exact counts, deterministic, seed-dependent, nested, middle seats last');

// ---- the hand-built shapes: every face of the lit, single-sided meshes must point outward
const vol = g => { let v = 0; for (let i = 0; i < g.ix.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => g.ix[i + k] * 3), p = g.p; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); } return v / 6; };
// per triangle: the normal from the winding must point away from the centre of the piece
const outward = (g, cx, cy, cz) => { for (let i = 0; i < g.ix.length; i += 3) { const [A, B, C] = [0, 1, 2].map(k => { const j = g.ix[i + k] * 3; return [g.p[j], g.p[j + 1], g.p[j + 2]]; }), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = [(A[0] + B[0] + C[0]) / 3 - cx, (A[1] + B[1] + C[1]) / 3 - cy, (A[2] + B[2] + C[2]) / 3 - cz]; if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] <= 0) return false; } return true; };
{ let g = G.mk(); G.box(g, -1, 2, 0, 3, 1, 5, [1, 1, 1]); assert.ok(Math.abs(vol(g) - 3 * 3 * 4) < 1e-9, 'box volume'); assert.ok(outward(g, .5, 1.5, 3), 'box faces outward'); assert.equal(g.ix.length, 36);
  g = G.mk(); G.box(g, -1, 1, 0, 2, 0, 1, [1, 1, 1], .5); assert.ok(Math.abs(vol(g) - 4) < 1e-9, 'a leaning box keeps its volume'); assert.ok(outward(g, 0, 1, .75));
  g = G.mk(); G.lathe(g, [[0, 1, 0], [1, 1, 0], [2, .5, 0]], 16, 1, .6, [1, 1, 1], [2.3, 0], [-.2, 0]); assert.ok(vol(g) > 2 && outward(g, 0, 1, 0), 'turned shape faces outward');
  // each seat, suite, cap and person is a union of such pieces: the signed volume is the sum of the pieces only if none is inside out
  const boxes = (...b) => b.reduce((a, [x0, x1, y0, y1, z0, z1]) => a + (x1 - x0) * (y1 - y0) * (z1 - z0), 0);
  assert.ok(Math.abs(vol(G.seatGeo()) - boxes([-.4, .4, 0, .4, -.175, .185], [-.46, .46, .4, .5, -.295, .165], [-.46, .46, .44, 1.16, .135, .225], [-.5, -.455, .36, .615, -.255, .205], [.455, .5, .36, .615, -.255, .205])) < 1e-9, 'seat');
  assert.ok(Math.abs(vol(G.tabGeo()) - boxes([-.17, .17, 1.128, 1.168, .197, .302])) < 1e-9, 'cap'); assert.ok(Math.abs(vol(G.podGeo()) - boxes([-.5, .5, 0, 1.22, .31, .345], [-.5, -.47, 0, .98, -.12, .31], [.47, .5, 0, .98, -.12, .31], [-.3, .3, 0, .44, -.82, -.56])) < 1e-9, 'suite');
  const body = G.bodyGeo(), legs = boxes([-.165, .165, .5, .62, -.37, .04], [-.165, .165, .08, .56, -.42, -.3]); assert.ok(vol(body) > legs + .03 && vol(body) < legs + .08, 'person: torso volume is positive and plausible (' + (vol(body) - legs).toFixed(3) + ' m3)');
  const head = G.headGeo(); assert.ok(outward(head, 0, 1.135, .095) && vol(head) > .002 && vol(head) < .0045, 'head');
  for (const g of [G.seatGeo(), body, head]) { let lo = 9, hi = -9; for (let i = 1; i < g.p.length; i += 3) { lo = Math.min(lo, g.p[i]); hi = Math.max(hi, g.p[i]); } assert.ok(lo >= 0 && hi < 1.3, 'stands on the floor, below 1.3 m'); } }
ok('shapes: boxes, turned shapes, seat, suite, person and head all face outward');

// ---- the scene, built in node
const tris = m => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1);
let worst = { tris: 0, meshes: 0 };
for (const { id, L, type } of layouts) {
  const occ = fillSeats(L.total, 82, id, L), taken = count(occ), S = buildCabinScene(THREE, L, occ, { seed: id });
  assert.ok(S.group.isGroup && S.seatMesh.isInstancedMesh && S.peopleMesh.isInstancedMesh && typeof S.dispose === 'function', id + ': shape of the result');
  assert.equal(S.seatMesh.count, L.total, id + ': one seat instance per seat'); assert.equal(S.peopleMesh.count, taken, id + ': one person per taken seat'); assert.equal(S.headMesh.count, taken);
  assert.equal(S.podMesh.count, L.seats.filter(s => L.cabins[s.cabin].cls === 'suite').length, id + ': suites'); assert.equal(S.seatMesh.visible, L.total > 0);
  // bounds: finite, and the cabin (width and length, plus the space at both ends) fits
  const b = S.bounds, size = b.getSize(new THREE.Vector3()); for (const v of [...b.min.toArray(), ...b.max.toArray()]) assert.ok(Number.isFinite(v), id + ': finite bounds');
  assert.ok(Math.abs(size.x - L.width) < 1e-6, id + ': as wide as the cabin'); assert.ok(size.z >= L.length + 1 && size.z <= L.length + 4, `${id}: as long as the cabin plus the ends (${size.z.toFixed(1)} vs ${L.length.toFixed(1)})`);
  assert.ok(b.min.z < 0 && b.max.z > L.length && b.min.y === 0 && Math.abs(size.y - L.height) < 1e-6, id + ': floor at 0, ceiling at the cabin height');
  // everything drawn is inside those bounds, with finite numbers and normals
  const meshes = []; S.group.traverse(o => { if (o.isMesh) meshes.push(o); }); assert.ok(meshes.length <= 12, id + ': few draw calls (' + meshes.length + ')');
  const box = new THREE.Box3(), v = new THREE.Vector3(), m4 = new THREE.Matrix4(), grow = b.clone().expandByScalar(.12);
  for (const m of meshes) { const pos = m.geometry.attributes.position, nor = m.geometry.attributes.normal; assert.ok(nor && nor.count === pos.count && m.geometry.attributes.color, id + ': normals and colours'); for (let i = 0; i < pos.array.length; i++) assert.ok(Number.isFinite(pos.array[i]) && Number.isFinite(nor.array[i]), id + ': finite geometry');
    if (!m.isInstancedMesh) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); continue; }
    for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, m4); for (let j = 0; j < pos.count; j += 7) { v.fromBufferAttribute(pos, j).applyMatrix4(m4); assert.ok(grow.containsPoint(v) || Math.abs(v.x) > L.width / 2 - .5, `${id}: instance ${i} of a mesh is inside the cabin (${v.toArray().map(n => n.toFixed(2))})`); assert.ok(v.y >= -1e-6 && v.y < L.height + .1 && v.z > b.min.z && v.z < b.max.z, id + ': instance within floor, ceiling and ends'); } } }
  assert.ok(box.min.z >= b.min.z - 1e-4 && box.max.z <= b.max.z + 1e-4 && box.min.y >= -1e-6 && box.max.y <= L.height + .1 && box.max.x <= L.width / 2 + .05 && box.min.x >= -L.width / 2 - .05, id + ': the room is inside its bounds');
  // people sit on their seats: instance k of the people is the k-th taken seat
  let k = 0; L.seats.forEach((s, i) => { if (!occ[i]) return; S.peopleMesh.getMatrixAt(k++, m4); v.setFromMatrixPosition(m4); assert.ok(Math.abs(v.x - s.x) < .03 && Math.abs(v.z - s.z) < .12, id + ': a person sits on seat ' + s.row + s.letter); });
  // the aisle path stays in the aisle, and never comes near a seat
  assert.equal(S.aisleCount, Math.max(1, ...L.cabins.map(c => c.aisles.length)));
  for (let a = 0; a < S.aisleCount; a++) for (let z = b.min.z; z <= b.max.z; z += .25) { const x = S.pathX(z, a); assert.ok(Number.isFinite(x) && Math.abs(x) < L.width / 2, id + ': path inside'); }
  for (const s of L.seats) for (let a = 0; a < L.cabins[s.cabin].aisles.length; a++) assert.ok(Math.abs(S.pathX(s.z, a) - s.x) >= .22, id + ': the walk keeps clear of seats');
  // the highlighted row
  if (L.rows.length) { const r = L.rows[Math.min(2, L.rows.length - 1)]; S.setRow(Math.min(2, L.rows.length - 1)); assert.equal(S.tabMesh.count, L.seats.filter(s => s.row === r.n).length, id + ': a cap on every seat of the row'); S.setRow(-1); assert.equal(S.tabMesh.count, 0); }
  const t = meshes.reduce((a, m) => a + tris(m), 0); if (t > worst.tris) worst = { tris: t, meshes: meshes.length, id };
  S.dispose();
}
ok(`scene: built for all ${layouts.length}; instances match seats and people, everything inside finite bounds; biggest at 82% full is ${worst.id} with ${Math.round(worst.tris)} triangles in ${worst.meshes} meshes`);

// ---- budget: a full A380-size cabin, and the people animation
{ const L = by('generic:A388'), occ = fillSeats(L.total, 100, 'full', L), S = buildCabinScene(THREE, L, occ, { seed: 'full' }), meshes = []; S.group.traverse(o => { if (o.isMesh) meshes.push(o); });
  const t = meshes.reduce((a, m) => a + tris(m), 0); assert.ok(L.total >= 500, 'A380-size'); assert.ok(meshes.length < 40, 'under 40 meshes: ' + meshes.length); assert.ok(t < 400000, 'under 400k triangles: ' + t); assert.equal(S.peopleMesh.count, L.total);
  ok(`budget: ${L.total} seats, all taken: ${meshes.length} meshes (draw calls), ${Math.round(t)} triangles`);
  // load drops to 40%, then rises to 90%: people leave and arrive over a few frames, and end exactly on the new count
  const run = pct => { const o = fillSeats(L.total, pct, 'full', L); S.setOcc(o, true); let frames = 0, moving = 0; while (S.tick(1 / 60) && frames < 600) { frames++; if (S.peopleMesh.count !== count(o)) moving++; } assert.ok(frames > 20 && frames < 600, 'the change takes a moment, then settles (' + frames + ' frames)'); assert.equal(S.peopleMesh.count, count(o)); assert.equal(S.headMesh.count, count(o)); return moving; };
  assert.ok(run(40) > 10, 'people leave gradually'); assert.ok(run(90) > 10, 'people arrive gradually'); S.setOcc(fillSeats(L.total, 10, 'full', L), false); assert.equal(S.peopleMesh.count, Math.round(L.total * .1)); assert.equal(S.tick(1 / 60), false, 'nothing left to animate');
  S.dispose(); ok('people: a new load animates in and out and settles on the exact count'); }

// ---- the smoothing used for the walk: no overshoot, lands on the target, steady at any frame time
{ for (const dt of [1 / 240, 1 / 60, 1 / 20]) { let x = 0, v = 0, max = 0; for (let t = 0; t < 4; t += dt) { [x, v] = G.damp(x, 10, v, .3, dt); max = Math.max(max, x); } assert.ok(max <= 10 + 1e-9 && Math.abs(x - 10) < 1e-3 && Math.abs(v) < 1e-2, 'damp at dt ' + dt.toFixed(4)); } ok('walk smoothing: critically damped'); }

// ---- the overlay itself, with a stand-in page and a stand-in renderer: the walk, the HUD numbers, live updates, closing
{ const { openCabin } = await import('../cabin.js'), sleep = ms => new Promise(r => setTimeout(r, ms));
  const el = tag => { const ev = {}, kids = {}, cls = new Set(), e = { tagName: tag, children: [], parent: null, style: { setProperty(k, v) { this[k] = v; } }, attrs: {}, textContent: '', hidden: false, clientWidth: 390, clientHeight: 760, offsetHeight: 132,
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) }, set className(v) { cls.clear(); for (const c of String(v).split(' ')) if (c) cls.add(c); },
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { (ev[t] ||= []).push(f); }, removeEventListener(t, f) { ev[t] = (ev[t] || []).filter(g => g !== f); }, fire(t, x = {}) { for (const f of [...(ev[t] || [])]) f({ preventDefault() {}, stopPropagation() {}, pointerId: 1, pointerType: 'touch', button: 0, clientX: 0, clientY: 0, ...x }); }, listeners: () => Object.values(ev).reduce((a, l) => a + l.length, 0),
    appendChild(k) { this.children.push(k); k.parent = this; return k; }, remove() { if (this.parent) this.parent.children = this.parent.children.filter(k => k !== this); this.parent = null; }, querySelector(q) { return kids[q] ||= el(q); }, querySelectorAll: () => [], focus() {}, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 22 }) }; return e; };
  const win = el('window'), doc = el('document'), body = el('body'), head = el('head'); let rafs = [], now = performance.now(), calm = false;
  Object.assign(doc, { body, head, hidden: false, activeElement: null, createElement: el, getElementById: id => head.children.find(k => k.id === id) || null });
  Object.assign(globalThis, { window: globalThis, document: doc, innerWidth: 390, innerHeight: 760, devicePixelRatio: 3, matchMedia: q => ({ matches: calm && /reduce/.test(q) }), requestAnimationFrame: f => rafs.push(f), cancelAnimationFrame: () => { rafs = []; },
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win) });
  const run = sec => { for (let i = 0; i < Math.round(sec * 60); i++) { now += 1000 / 60; const q = rafs; rafs = []; for (const f of q) f(now); } };
  const made = []; class Renderer { constructor(o) { this.canvas = o.canvas; this.shadowMap = { enabled: false }; this.info = { render: { calls: 0 }, programs: [] }; this.frames = 0; this.disposed = false; this.ratio = 0; made.push(this); }
    getRenderTarget() { return null; } setRenderTarget() {} readRenderTargetPixels(t, x, y, w, h, px) { px.fill(128); } compile() { return new Set(); } clear() {} getPixelRatio() { return this.ratio; } extensions = { has: () => false }; // (no context: the finish is left out, the cabin is drawn plainly)
    setClearColor() {} setPixelRatio(r) { this.ratio = r; } setSize(w, h) { this.size = [w, h]; } dispose() { this.disposed = true; } forceContextLoss() { this.lost = true; }
    render(scene, cam) { this.frames++; let n = 0; scene.traverse(o => { if (o.isMesh && o.visible) n++; }); this.info.render.calls = n; this.cam = cam; this.scene = scene; } }
  const T3 = { ...THREE, WebGLRenderer: Renderer, PMREMGenerator: class { fromScene() { return { texture: new THREE.Texture() }; } dispose() {} } }, base = { THREE: T3, title: 'UA 1930', sub: 'Boeing 737 MAX 9 · United', type: types.B39M, config: configs['UAL:B39M'][0], loadPct: 82, loadNote: 'Estimate: United filled 82% of its seats in 2025 (US DOT). This flight\'s own count is not public.', seed: 'UA1930-2026-12-20', coarse: true };

  let closed = 0, C = await openCabin({ ...base, onClose: () => closed++ }); const root = body.children[0], R = made[0], q = s => root.querySelector(s);
  assert.equal(root.id, 'cabin'); assert.ok(body.classList.contains('cabin-open')); assert.equal(head.children.length, 1); assert.equal(head.children[0].id, 'cb-style'); assert.ok(globalThis.__cabin && typeof globalThis.__cabin.state === 'function');
  assert.equal(R.ratio, 1.75, 'pixel ratio capped on touch devices'); assert.deepEqual(R.size, [390, 760]);
  let s = C.state(); assert.deepEqual([s.seats, s.taken, s.open, s.row, s.cabin], [179, 147, true, 1, 'First']); assert.ok(s.z < -1 && s.calls >= 3 && s.calls < 40, 'starts just inside the door; a handful of draw calls: ' + s.calls);
  assert.equal(q('.cb-count').textContent, 'About 147 of 179 seats taken'); assert.equal(q('.cb-pill').hidden, false); assert.equal(q('.cb-note').textContent, base.loadNote); assert.equal(q('.cb-title').textContent, 'UA 1930'); assert.equal(q('.cb-aisle').hidden, true, 'one aisle: no "other aisle" button');
  assert.equal(R.cam.fov, 72, 'portrait field of view'); assert.ok(Math.abs(R.cam.position.y - 1.58) < 1e-9);
  run(.5); const x1 = R.cam.position.x; assert.ok(x1 < -.05, 'comes in from the door side'); run(2.2); s = C.state(); assert.equal(s.row, 3, 'glides to row 3'); assert.ok(Math.abs(R.cam.position.x) < 1e-6, 'and ends in the aisle'); assert.equal(q('.cb-row').textContent, 'Row 3 · First');
  const z3 = s.z; run(6); s = C.state(); assert.ok(s.z > z3 + 1.5 && s.z < z3 + 2.4, 'then strolls at about 0.35 m/s (' + (s.z - z3).toFixed(2) + ' m in 6 s)');
  // every frame of the stroll moved a little: no jumps
  { let prev = C.state().z, big = 0; for (let i = 0; i < 120; i++) { run(1 / 60); const z = C.state().z; big = Math.max(big, Math.abs(z - prev)); prev = z; } assert.ok(big < .012, 'smooth stroll, largest step ' + big.toFixed(4) + ' m'); }
  win.fire('keydown', { key: 'ArrowUp' }); run(2); win.fire('keyup', { key: 'ArrowUp' }); const zk = C.state().z; assert.ok(zk > s.z + 3, 'arrow up walks down the aisle'); run(3); const rest = C.state().z; run(3); assert.ok(Math.abs(C.state().z - rest) < 1e-3, 'the first input ends the stroll for good');
  const f0 = R.frames; run(1); assert.ok(R.frames - f0 <= 2, 'nothing moves: nothing is drawn again (' + (R.frames - f0) + ')');
  // look around by dragging, turn with the keys, walk with the wheel and the hold buttons
  const cv = q('.cb-gl'), ry = () => R.cam.rotation.y, rx = () => R.cam.rotation.x; let y0 = ry();
  cv.fire('pointerdown', { clientX: 100, clientY: 100 }); cv.fire('pointermove', { clientX: 220, clientY: 100 }); cv.fire('pointerup'); run(1.5); assert.ok(ry() > y0 + .4, 'dragging right turns the view left (the scene follows the finger)');
  cv.fire('pointerdown', { clientX: 100, clientY: 100 }); cv.fire('pointermove', { clientX: 100, clientY: 2100 }); cv.fire('pointerup'); run(1.5); assert.ok(Math.abs(rx() - .44) < .01, 'looking up stops at about 25 degrees'); cv.fire('pointerdown', { clientX: 0, clientY: 5000 }); cv.fire('pointermove', { clientX: 0, clientY: 0 }); cv.fire('pointerup'); run(1.5); assert.ok(Math.abs(rx() + .61) < .01, 'looking down stops at about 35 degrees');
  y0 = ry(); win.fire('keydown', { key: 'd' }); run(1); win.fire('keyup', { key: 'd' }); run(1); assert.ok(ry() < y0 - 1, 'D turns right');
  cv.fire('pointerdown', { clientX: 0, clientY: 0 }); cv.fire('pointermove', { clientX: (Math.PI - (ry() - Math.PI)) / .005 - Math.PI / .005, clientY: 0 }); cv.fire('pointerup'); run(1.5);   // face the tail again
  assert.ok(Math.abs(Math.cos(ry() - Math.PI) - 1) < 1e-3, 'facing aft'); let zw = C.state().z; root.fire('wheel', { deltaY: 100, deltaX: 0, deltaMode: 0 }); run(2); assert.ok(Math.abs(C.state().z - zw - .45) < .01, 'one wheel notch is a small step');
  zw = C.state().z; q('.cb-back').fire('pointerdown'); run(1); q('.cb-back').fire('pointerup'); run(2); assert.ok(C.state().z < zw - 1, 'holding the back button walks back');
  root.fire('wheel', { deltaY: -99999, deltaX: 0, deltaMode: 0 }); for (let i = 0; i < 80; i++) root.fire('wheel', { deltaY: -240, deltaX: 0, deltaMode: 0 }); run(4); assert.ok(C.state().z >= -1.31 && C.state().z < -1.2, 'cannot walk out through the front');
  q('.cb-map').fire('pointerdown', { clientX: 300 }); q('.cb-map').fire('pointerup'); run(5); s = C.state(); assert.ok(s.z > 27 && s.z <= 28.29 + 1e-6, 'a tap on the end of the cabin map glides to the last rows, and stops inside the cabin'); assert.equal(s.row, 32); assert.equal(s.cabin, 'Economy');
  q('.cb-map').fire('pointerdown', { clientX: 150 }); q('.cb-map').fire('pointerup'); run(5); assert.ok(Math.abs(C.state().z - 27.49 / 2) < .05, 'the middle of the map is the middle of the cabin');
  // live updates: a new load estimate animates and the line changes; a new aircraft swaps the cabin; unknown load shows the seat count only
  C.update({ loadPct: 50, loadNote: 'Estimate.' }); assert.equal(C.state().taken, 90); assert.equal(q('.cb-count').textContent, 'About 90 of 179 seats taken'); assert.equal(q('.cb-note').textContent, 'Estimate.');
  const people = () => { let n = 0; R.scene.traverse(o => { if (o.isInstancedMesh && o.geometry === R.scene.children.at(-1).children[3].geometry) n = o.count; }); return n; }; assert.equal(people(), 147, 'still everyone at the first instant'); run(1); assert.ok(people() < 147 && people() > 90, 'people are leaving, a few at a time (' + people() + ')'); run(2); assert.equal(people(), 90);
  C.update({ loadPct: null }); assert.equal(q('.cb-count').textContent, '179 seats'); assert.equal(q('.cb-pill').hidden, true); run(2); assert.equal(people(), 0);
  C.update({ config: configs['UAL:B77W'][0], type: types.B77W, title: 'UA 857', sub: 'Boeing 777-300ER · United', loadPct: 90 }); await sleep(300); run(1); s = C.state(); assert.equal(s.seats, 350); assert.equal(s.taken, 315); assert.equal(q('.cb-title').textContent, 'UA 857'); assert.equal(q('.cb-aisle').hidden, false, 'two aisles: the button shows');
  const xa = R.cam.position.x; q('.cb-aisle').fire('click'); run(3); assert.ok(R.cam.position.x > xa + 1.5, 'the other aisle is a glide across'); assert.ok(C.state().calls < 40);
  C.update({ config: null, type: types.E145, loadPct: 70 }); await sleep(300); run(1); assert.equal(C.state().seats, 50); assert.match(q('.cb-note').textContent, /Typical layout for this aircraft type\.$/, 'a generic layout says so');
  // Escape closes: listeners off at once, everything disposed after the fade
  assert.ok(win.listeners() >= 5); win.fire('keydown', { key: 'Escape' }); assert.equal(C.state().open, false); assert.equal(win.listeners(), 0, 'no listeners left on the window'); assert.equal(closed, 0); await sleep(360);
  assert.equal(closed, 1); assert.ok(R.disposed && R.lost); assert.equal(body.children.length, 0); assert.ok(!body.classList.contains('cabin-open')); assert.equal(globalThis.__cabin, undefined); assert.equal(rafs.length, 0); C.close(); C.update({ loadPct: 10 }); assert.equal(closed, 1, 'closing twice is harmless');
  ok('overlay: opens at the door, glides to row 3, strolls, stops on input; drag, keys, wheel, hold buttons and the cabin map all move as they should; live updates; clean close');

  // the visitor's own row, reduced motion, a second cabin replacing the first, an aircraft without seats
  C = await openCabin({ ...base, startRow: 14, coarse: false }); assert.equal(made.at(-1).ratio, 2); run(6); s = C.state(); assert.equal(s.row, 14); const zr = s.z; run(4); assert.ok(Math.abs(C.state().z - zr) < 1e-3, 'with a row of your own there is no stroll: you stay at it');
  calm = true; const C2 = await openCabin({ ...base, loadPct: null, onClose: () => closed++ }); assert.equal(C.state().open, false, 'opening another cabin closes the first'); assert.equal(body.children.length, 1); s = C2.state(); assert.equal(s.row, 3, 'reduced motion: already at row 3'); run(3); assert.equal(C2.state().z, s.z, 'and no stroll'); assert.equal(s.taken, 0);
  C2.close(); await sleep(80); assert.equal(closed, 2); calm = false;
  const C3 = await openCabin({ THREE: T3, title: 'FX 1', type: types.MD11, config: null, loadPct: 80 }); run(4); s = C3.state(); assert.deepEqual([s.seats, s.taken, s.row, s.cabin], [0, 0, null, null]); assert.equal(body.children[0].querySelector('.cb-count').textContent, 'No passenger seats'); C3.close(); await sleep(340); assert.equal(body.children.length, 0);
  ok('overlay: start at your own row, reduced motion, one cabin at a time, an aircraft with no seats');
}
console.log('all cabin tests passed');
