// The famous landmarks (spots.js, monuments.js, papercraft.js, landmarks.js): every one has a model of the right size that is closed and faces
// outward; they stand where they should, turned the right way; the map's own blocks make room; and they come, go and are found as they should.
//   node test/landmarks.test.mjs
import { SPOTS, clears, called } from '../spots.js';
import { MODELS } from '../monuments.js';
import { kit } from '../papercraft.js';
import landmarks, { measure, say, FROM } from '../landmarks.js';
import { placeLL, kmAt } from '../geo.js';
import * as THREE from '../vendor/three/build/three.module.min.js';
let bad = 0, n = 0; const ok = (c, what) => { n++; if (!c) { bad++; console.log('  FAIL', what); } }, group = (s) => console.log(s), near = (a, b, e) => Math.abs(a - b) <= e;
globalThis.innerWidth = 1200; globalThis.innerHeight = 800;

group('each has a model, and each model a place'); const keys = Object.keys(SPOTS);
ok(keys.length === 122, `122 of them, not ${keys.length}`); for (const k of keys) ok(typeof MODELS[k] === 'function', `${k} has no model`); for (const k in MODELS) ok(SPOTS[k], `${k} has no place`);

group('the list'); for (const k of keys) { const s = SPOTS[k], [name, place, when, lat, lon, az, h, w, rank, c] = s; ok(s.length === 10 && name && place && when, `${k}: a name, a place and a time`); ok(Math.abs(lat) < 72 && Math.abs(lon) <= 180, `${k}: where`); ok(az >= 0 && az < 360 && h > 5 && h < 900 && w > 5 && w < 1400 && [1, 2, 3].includes(rank), `${k}: its numbers`); ok(c.length % 3 === 0, `${k}: its circles`); for (let i = 0; i < c.length; i += 3) ok(Math.hypot(c[i], c[i + 1]) < 760 && c[i + 2] > 5 && c[i + 2] <= 190, `${k}: a circle too far or too large`); }

group('the models: their size, their faces'); const made = {}; let tri = 0, most = ['', 0];
for (const k of keys) {
  const q = kit(); MODELS[k](q); const d = q.done(), [, , , , , , h, w] = SPOTS[k], t = d.n / 3; made[k] = d; tri += t; if (t > most[1]) most = [k, t];
  ok(d.pos.length === d.n * 3 && d.nor.length === d.n * 4 && d.col.length === d.n * 4 && Number.isInteger(t), `${k}: whole triangles`); ok(d.pos.every(Number.isFinite), `${k}: a number that is none`); ok(t > 60 && t < 15000, `${k}: ${t} triangles`);
  ok(d.top > h * 0.72 && d.top < h * 1.6, `${k}: ${d.top.toFixed(0)} m high, should be ${h}`); ok(d.wide > w * 0.6 && d.wide < Math.max(w * 3.3, h * 0.9), `${k}: ${d.wide.toFixed(0)} m across, should be ${w}`);
  let low = 1e9, turned = 0, thin = 0; for (let i = 0; i < d.n; i += 3) { const p = (j, c) => d.pos[(i + j) * 3 + c]; low = Math.min(low, p(0, 1), p(1, 1), p(2, 1)); const a = [0, 1, 2].map((c) => p(1, c) - p(0, c)), b = [0, 1, 2].map((c) => p(2, c) - p(0, c)), f = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...f); if (l < 1e-9) { thin++; continue; } const m = [0, 1, 2].reduce((s, c) => s + f[c] / l * (d.nor[i * 4 + c] + d.nor[i * 4 + 4 + c] + d.nor[i * 4 + 8 + c]) / 381, 0); if (m < -0.05) turned++; }
  ok(low > -3 && low < 3, `${k}: its foot is at ${low.toFixed(1)} m`); ok(turned < t * 0.015, `${k}: ${turned} faces are lit from behind`); ok(thin < t * 0.12, `${k}: ${thin} of ${t} triangles are nothing`);
}
// seen from above, what is highest must face up: a roof put on inside out would be a hole
for (const k of keys) { const d = made[k]; let up = 0, down = 0; for (let i = 0; i < d.n; i += 3) { const p = (j, c) => d.pos[(i + j) * 3 + c], a = (p(1, 2) - p(0, 2)) * (p(2, 0) - p(0, 0)) - (p(1, 0) - p(0, 0)) * (p(2, 2) - p(0, 2)); if (a > 0) up += a; else down -= a; } ok(up > down * 0.98, `${k}: more of it faces down (${down.toFixed(0)}) than up (${up.toFixed(0)})`); }
console.log(`  ${(tri / keys.length).toFixed(0)} triangles each, at most ${most[1]} (${most[0]})`);

group('the map’s own blocks make room');
{ const at = (lat, lon, z) => { const m = 2 ** z, s = Math.sin(lat * Math.PI / 180), X = (lon + 180) / 360 * m, Y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * m; return [Math.floor(X), Math.floor(Y), X % 1, Y % 1, 40075 * Math.cos(lat * Math.PI / 180) / m]; };
  const [x, y, u, v, km] = at(48.85826, 2.2945, 14), f = clears(14, x, y, km), m = (d) => d / km / 1000; ok(f && f(u, v), 'the block of the Eiffel Tower'); ok(f(u + m(60), v) && !f(u + m(75), v) && !f(u, v - m(90)), 'and only it');
  ok(clears(14, ...at(47.0, 2.0, 14)) === null, 'nothing to clear in the fields'); const [a, b, p, q, r] = at(37.819755, -122.47856, 14), g = clears(14, a, b, r), h = (e, no) => g(p + e / r / 1000, q - no / r / 1000); ok(!g || !g(p, q), 'the middle of the Golden Gate is water'); const [a2, b2, p2, q2, r2] = at(37.819755 + 640 / 110574, -122.47856 - 59 / 88000, 14), g2 = clears(14, a2, b2, r2); ok(g2 && g2(p2, q2), 'its north tower'); void h; }

group('found by name'); for (const [t, id] of [['eiffel', 'eiffel'], ['The Eiffel Tower', 'eiffel'], ['big ben', 'bigben'], ['sagrada familia', 'sagrada'], ['sacre coeur', 'sacre'], ['st pauls', 'stpauls'], ['taj', 'taj'], ['burj khalifa', 'burj'], ['pyramids of giza', 'khufu'], ['freedom tower', 'wtc'], ['christ the', 'christ'], ['bird s nest', 'nest'], ['birds nest', 'nest'], ['golden gate', 'goldengate'], ['sydney opera', 'opera']]) ok((called(t)[0] || {}).id === id, `“${t}” finds ${(called(t)[0] || {}).id}`);
for (const t of ['', 'sf', 'paris', 'denver', 'ual', 'sfo', 'united 1930', 'chicago', 'new york', 'the ground stop', 'miami', 'boston to denver', 'hide the rain']) ok(!called(t).length, `“${t}” is no landmark: ${called(t).map((o) => o.name)}`); ok(called('lisbon tower').length === 1, 'a word of the name and the town');

group('what is said of them'); ok(say({ id: 'eiffel', h: 330 }) === '330 m tall · 1,083 ft', say({ id: 'eiffel', h: 330 })); ok(/1,280 m/.test(say({ id: 'goldengate', h: 167 })), 'a bridge by its span'); ok(say({ id: 'stonehenge', h: 7 }) === '', 'nothing where a height would mislead');

group('measured for a touch'); { const pos = new Float32Array([-10, 0, -5, 10, 0, 5, 0, 100, 0, -10, 50, 5, 10, 50, -5, 2, 100, 1]), m = measure(pos, 100, 0, 10); ok(m.W[0] === 10 && m.D[0] === 5 && near(m.W[2], 10, 1e-6) && m.W[9] === 2, `widths ${[...m.W].map((v) => v.toFixed(1))}`); ok(m.foot === 5, 'its foot'); }

group('on the map'); {
  const G = { ready: true, Z: 15.6, x: 0, y: 0, pxu: 0, org: new THREE.Vector3() }, cam = new THREE.OrthographicCamera(-60, 60, 40, -40, 0.01, 400), holder = new THREE.Group(), L = landmarks({ THREE, G, group: holder, material: new THREE.MeshBasicMaterial() }), born = []; L.born = (m) => born.push(m); ok(L.meshes.length === 1, 'one stand-in for the shaders');
  const look = (lat, lon, Z) => { const [x, y] = placeLL(lat, lon); G.x = x; G.y = y; G.Z = Z; G.pxu = 2 ** Z * 512 / 128; G.org.set(Math.round(x * 64) / 64, 0, Math.round(-y * 64) / 64); cam.zoom = G.pxu * 80 / 800; cam.position.set(x, 90 * Math.sin(0.86) / cam.zoom, -y + 90 * Math.cos(0.86) / cam.zoom); cam.lookAt(x, 0, -y); cam.near = 1 / cam.zoom; cam.far = 400 / cam.zoom; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }, run = async (s) => { for (let t = 0; t < s; t += 0.05) { L.frame(cam, 0.05); if (t % 0.5 < 0.05) await new Promise((r) => setTimeout(r, 4)); } }, sight = () => L.list.filter((s) => s.on).map((s) => s.id);
  look(48.8575, 2.2945, 15.6); await run(3); await new Promise((r) => setTimeout(r, 900)); await run(3); const e = L.get('eiffel'); ok(e.on && e.m && e.t === 1, 'the Eiffel Tower stands'); ok(born.length >= 1, 'and the picture knows of it');
  if (e.m) { const [x, y] = placeLL(48.85826, 2.2945); ok(near(e.m.position.x + G.org.x, x, 1e-6) && near(e.m.position.z + G.org.z, -y, 1e-6), 'in its place'); ok(near(e.m.scale.y * e.shape.top, 330 / (kmAt(48.85826) * 1000), 330 * 0.03 / (kmAt(48.85826) * 1000)), 'as high as it is'); const v = new THREE.Vector3(1, 0, 0).applyEuler(e.m.rotation); ok(near((Math.atan2(v.x, -v.z) * 180 / Math.PI + 360) % 360, 44, 0.01), 'turned the right way');
    cam.updateMatrixWorld(); const foot = new THREE.Vector3(x, 0, -y).project(cam), top = new THREE.Vector3(x, 250 / (kmAt(48.85826) * 1000), -y).project(cam), px = (q) => [(q.x + 1) * 600, (1 - q.y) * 400]; ok(L.pick(...px(foot), cam) === e, 'touched at its foot'); ok(L.pick(...px(top), cam) === e, 'touched high up'); ok(L.pick(px(top)[0] + 90, px(top)[1], cam) === null, 'not beside it'); const names = L.extra(15.6); ok(names.some((o) => o.s === 'Eiffel Tower'), 'with its name'); }
  look(48.8606, 2.3376, 11.2); await run(4); const S = sight(); ok(S.includes('eiffel') && S.length >= 2, `over Paris: ${S}`); ok(e.S > 1.5 && e.S <= 8, `larger than life there (${e.S.toFixed(1)}×)`); const P = L.list.filter((s) => s.on); let close = 1e9; for (const a of P) for (const b of P) if (a !== b) close = Math.min(close, Math.hypot(a.sx - b.sx, a.sy - b.sy)); ok(close > 24, `none on top of another (${close.toFixed(0)} px)`);
  look(48.8606, 2.3376, 8); await run(2); ok(!sight().length && L.list.every((s) => !s.m || !s.m.visible), 'gone from far off'); ok(FROM > 8, 'as they should be');
  look(40.7061, -73.9969, 14.2); await run(6); await new Promise((r) => setTimeout(r, 1200)); await run(2); ok(['wtc', 'brooklyn'].every((k) => sight().includes(k)), `lower Manhattan: ${sight()}`); ok(!e.on, 'Paris is not there');
  const v = L.view(L.get('burj'), 1200, 800, 0.86), [bx, by] = placeLL(25.19723, 55.27415); look(25.19723, 55.27415, Math.log2(v.pxu * 128 / 512)); G.x = v.x; G.y = -v.z; cam.position.set(v.x, 90 * Math.sin(0.86) / cam.zoom, v.z + 90 * Math.cos(0.86) / cam.zoom); cam.lookAt(v.x, 0, v.z); cam.updateMatrixWorld(); const a = new THREE.Vector3(bx, 0, -by).project(cam), b = new THREE.Vector3(bx, 828 / (kmAt(25.19723) * 1000), -by).project(cam); ok(a.y > -0.95 && b.y < 0.95 && b.y - a.y > 0.6, `the whole of the Burj Khalifa in view (${a.y.toFixed(2)} to ${b.y.toFixed(2)})`);
}
group('when their files do not come through'); {
  let asked = 0, up = false; const G = { ready: true, Z: 15.6, x: 0, y: 0, pxu: 2 ** 15.6 * 4, org: new THREE.Vector3() }, cam = new THREE.OrthographicCamera(-60, 60, 40, -40, 0.01, 400), [x, y] = placeLL(48.8575, 2.2945); G.x = x; G.y = y; G.org.set(x, 0, -y); cam.zoom = G.pxu * 80 / 800; cam.position.set(x, 90 * Math.sin(0.86) / cam.zoom, -y + 90 * Math.cos(0.86) / cam.zoom); cam.lookAt(x, 0, -y); cam.updateMatrixWorld();
  const made = []; globalThis.Worker = class { constructor() { made.push(this); if (!up) setTimeout(() => this.onerror({ preventDefault() {} }), 5); } terminate() { this.over = true; } postMessage(key) { if (up) setTimeout(() => { const k = kit(); MODELS[key](k); this.onmessage({ data: { key, ...k.done() } }); }, 5); } };
  const L = landmarks({ THREE, G, group: new THREE.Group(), material: new THREE.MeshBasicMaterial(), rest: 60, load: async () => { asked++; throw new Error('offline'); } }), run = async (s) => { for (let t = 0; t < s; t += 0.05) { L.frame(cam, 0.05); await new Promise((r) => setTimeout(r, 6)); } };
  await run(2); ok(made.length >= 2 && made.every((w) => w.over) && asked === made.length, `asked again (${made.length} workers, ${asked} times on the page)`); ok(L.list.every((s) => !s.no), 'none is given up'); up = true; await run(3); ok(L.get('eiffel').m && L.get('eiffel').t === 1, 'and once the network is back they stand'); delete globalThis.Worker; }
console.log(bad ? `${bad} of ${n} checks FAILED` : `landmarks: all ${n} checks good`); process.exit(bad ? 1 : 0);
