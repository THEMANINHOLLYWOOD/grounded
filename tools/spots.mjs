// Which of the map's own blocks still stand in the way of a landmark: how much of each model (monuments.js) lies inside a plain building that
// tiles.js leaves standing, and which one. For a new landmark, or when the open map has changed: then widen or add a circle in spots.js.
// What is a real neighbour may stay (the mall around the Petronas Towers). Reads the street tiles from the network.
//   node tools/spots.mjs              every landmark with something in its way
//   node tools/spots.mjs lotte wtc    these, with everything near them
import { tile } from '../mvt.js'; import { SPOTS, clears } from '../spots.js'; import { MODELS } from '../monuments.js'; import { kit } from '../papercraft.js';
const only = process.argv.slice(2), keys = Object.keys(SPOTS).filter((k) => !only.length || only.includes(k)), N = 2 ** 14, R = Math.PI / 180, T = new Map();
const got = (x, y) => { const id = x + '/' + y; if (!T.has(id)) T.set(id, (async () => { for (let i = 0; ; i++) try { return (await tile(14, x, y, ['building'])).building || []; } catch (e) { if (/404|204/.test(e.message)) return []; if (i > 3) throw e; await new Promise((r) => setTimeout(r, 1500)); } })()); return T.get(id); };
const inside = (g, x, y) => { let c = false; for (let j = 0; j + 3 < g.length; j += 2) if ((g[j + 1] > y) !== (g[j + 3] > y) && x < (g[j + 2] - g[j]) * (y - g[j + 1]) / (g[j + 3] - g[j + 1]) + g[j]) c = !c; return c; }, area = (g) => { let a = 0; for (let j = 0; j + 3 < g.length; j += 2) a += g[j] * g[j + 3] - g[j + 2] * g[j + 1]; return a / 2; };
const middle = (g) => { let x = 0, y = 0; for (let j = 0; j + 2 < g.length; j += 2) { x += g[j]; y += g[j + 1]; } const m = g.length / 2 - 1; return [x / m, y / m]; }; // (as tiles.js takes it)

// the model's skin as points, each with the area it stands for: [metres east, metres north, height, m2]
function skin(k) { const q = kit(), P = []; MODELS[k](q); const d = q.done(), ry = (90 - SPOTS[k][5]) * R, c = Math.cos(ry), s = Math.sin(ry); let far = 0, all = 0;
  for (let i = 0; i < d.n; i += 3) { const v = [0, 1, 2].map((j) => { const [x, y, z] = d.pos.subarray((i + j) * 3, (i + j) * 3 + 3); return [x * c + z * s, x * s - z * c, y]; }), a = v[1].map((t, j) => t - v[0][j]), b = v[2].map((t, j) => t - v[0][j]), A = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / 2; if (A < 1e-6) continue; all += A;
    const n = Math.min(12, Math.max(1, Math.ceil(Math.sqrt(A) / 4))); for (let u = 0; u < n; u++) for (let t = 0; t < n - u; t++) for (const o of t < n - u - 1 ? [1 / 3, 2 / 3] : [1 / 3]) { const p = v[0].map((w, j) => w + a[j] * (u + o) / n + b[j] * (t + o) / n); P.push([...p, A / (n * n)]); far = Math.max(far, Math.hypot(p[0], p[1])); } }
  return { P, far, all }; }

async function look(k) { const [, , , lat, lon] = SPOTS[k], { P, far, all } = skin(k), s = Math.sin(lat * R), X = (lon + 180) / 360 * N, Y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N, M = 40075016.7 * Math.cos(lat * R) / N, out = [], hid = new Set();
  for (let x = Math.floor(X) - 1; x < X + 1; x++) for (let y = Math.floor(Y) - 1; y < Y + 1; y++) { if (Math.hypot(Math.max(x, Math.min(X, x + 1)) - X, Math.max(y, Math.min(Y, y + 1)) - Y) * M > far + 5) continue; const gone = clears(14, x, y, M / 1000);
    for (const f of await got(x, y)) { const top = +f.p.render_height || 5, low = +f.p.render_min_height || 0; if (f.t !== 3 || f.p.hide_3d || top <= low + 0.2) continue; const S = []; for (const g of f.g) if (area(g) > 0 || !S.length) S.push([g]); else S.at(-1).push(g);
      for (const rings of S) { const [u, v] = middle(rings[0]); if (u < 0 || u >= 1 || v < 0 || v >= 1 || (gone && gone(u, v))) continue; const G = rings.map((g) => Array.from(g, (w, i) => i % 2 ? (Y - y - w) * M : (x + w - X) * M)); let a = 0; P.forEach((p, i) => { if (p[2] > low + 0.6 && p[2] < top - 0.6 && inside(G[0], p[0], p[1]) && !G.slice(1).some((h) => inside(h, p[0], p[1]))) { a += p[3]; hid.add(i); } });
        const e = (x + u - X) * M, n = (Y - y - v) * M; if (a || (only.length && Math.hypot(e, n) < far)) out.push([a / all * 100, `${(a / all * 100).toFixed(1).padStart(5)} %  ${Math.round(Math.abs(area(G[0])))} m2, ${low} to ${top} m high, ${Math.round(e)} m east ${Math.round(n)} m north (${Math.hypot(e, n).toFixed(0)} m off)`]); } } }
  let sum = 0; for (const i of hid) sum += P[i][3]; return { k, sum: sum / all * 100, out: out.sort((a, b) => b[0] - a[0]).map((o) => o[1]) }; }

let i = 0; const res = []; await Promise.all(Array.from({ length: 6 }, async () => { while (i < keys.length) { const k = keys[i++]; try { res.push(await look(k)); } catch (e) { console.log(k, 'not looked at:', e.message); } } }));
for (const r of res.sort((a, b) => b.sum - a.sum)) if (only.length || r.sum > 0.4) console.log(`${r.k}: ${r.sum.toFixed(1)} % of it hidden, circles ${JSON.stringify(SPOTS[r.k][9])}\n  ${r.out.slice(0, only.length ? 40 : 5).join('\n  ')}`);
console.log(`${res.length} looked at, ${res.filter((r) => r.sum <= 0.4).length} stand free`);
