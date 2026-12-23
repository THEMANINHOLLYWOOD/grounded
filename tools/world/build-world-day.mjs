// The adsb.lol archives of Nov 13 and 14, 2026 (one file per aircraft, the whole world) -> legs-world.json: every airline flight seen
// anywhere, with where and when it began and ended. build-world-sched.mjs turns that into one typical day for the page.
// node build-world-day.mjs   (LIMIT=n: only the first n aircraft of each day, for a try)
import fs from 'node:fs'; import zlib from 'node:zlib'; import { Worker, isMainThread, parentPort } from 'node:worker_threads'; import { fileURLToPath } from 'node:url';
const DIR = decodeURIComponent(new URL('.', import.meta.url).pathname), DAY0 = 1794528000, MID = DAY0 + 86400, END = DAY0 + 2 * 86400, COMM = /^[A-Z]{3}\d[0-9A-Z]{0,4}$/;
const km = (a, b, c, d) => { const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); };
if (!isMainThread) {
  parentPort.on('message', (list) => { const out = []; let bad = 0;
    for (const body of list) { try { const tr = JSON.parse(zlib.gunzipSync(body).toString('utf8')), t = tr.trace, base = tr.timestamp; if (!t || t.length < 4) continue; let leg = null, cs = '', prev = null; const legs = [];
      for (const p of t) { const ts = base + p[0], lat = p[1], lon = p[2], ground = p[3] === 'ground' || p[3] == null, alt = ground ? 0 : p[3]; if (p[8] && p[8].flight) cs = p[8].flight.trim();
        if (ground) { if (leg) { leg.end = 'g'; leg.tl = ts; leg.gl = [lat, lon]; leg = null; } prev = { ts, lat, lon, ground: true }; continue; }
        if (leg && prev) { const gap = ts - prev.ts, d = km(prev.lat, prev.lon, lat, lon); if (gap > 900) { const kt = d / 1.852 / (gap / 3600); if (kt < 180 || kt > 700 || (prev.alt != null && prev.alt < 5000)) { leg.end = 'l'; leg = null; } } else if (gap > 0 && d > 30 && d / gap > 0.55) continue; } // (a position that jumps: jammed or wrong)
        if (!leg) { leg = { p: [], cs: '', g: !!(prev && prev.ground && ts - prev.ts < 1200), end: 'o', top: 0 }; legs.push(leg); } if (cs) leg.cs = cs; leg.top = Math.max(leg.top, alt); leg.last = [Math.round(ts), lat, lon, alt]; if (!leg.p.length || ts - leg.p[leg.p.length - 1][0] >= 600) leg.p.push(leg.last); prev = { ts, lat, lon, alt, ground: false }; }
      for (const l of legs) { if (l.p[l.p.length - 1] !== l.last) l.p.push(l.last); const mid = l.p[0][0] < base + 1200 && !l.g, late = l.last[0] > base + 86400 - 1200 && l.end === 'o'; if (!COMM.test(l.cs) && !mid && !late) continue; if (l.last[0] - l.p[0][0] < 300 && !mid && !late) continue; out.push({ id: tr.icao, cs: l.cs, ty: tr.t || '', g: l.g, end: l.end, tl: l.tl ? Math.round(l.tl) : 0, gl: l.gl, top: l.top, mid, late, p: l.p.map((q) => [q[0], +q[1].toFixed(4), +q[2].toFixed(4), q[3]]) }); }
    } catch { bad++; } } parentPort.postMessage({ out, bad, n: list.length }); });
} else {
  const LIMIT = +process.env.LIMIT || 0, N = 8, t0 = Date.now();
  async function* entries(files) { let buf = Buffer.alloc(0), q = [], ql = 0; const it = (async function* () { for (const f of files) for await (const c of fs.createReadStream(DIR + f, { highWaterMark: 1 << 23 })) yield c; })();
    const need = async (n) => { while (ql < n) { const { value, done } = await it.next(); if (done) return false; q.push(value); ql += value.length; } buf = q.length > 1 ? Buffer.concat(q) : q[0]; q = [buf]; return true; }, take = (n) => { const o = buf.subarray(0, n); buf = buf.subarray(n); q = [buf]; ql = buf.length; return o; };
    for (;;) { if (!(await need(512))) return; const h = take(512); if (h[0] === 0) continue; let name = h.toString('utf8', 0, 100).replace(/\0.*$/, ''); const size = parseInt(h.toString('utf8', 124, 136).replace(/\0.*$/, '').trim() || '0', 8), pad = (512 - (size % 512)) % 512; if (!(await need(size + pad))) return; yield { name, type: String.fromCharCode(h[156]), body: take(size + pad).subarray(0, size) }; } }
  const ws = Array.from({ length: N }, () => ({ w: new Worker(fileURLToPath(import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: 3000 } }), busy: 0 })), legs = [[], []]; let day = 0, open = 0, wake = null, seen = 0, bad = 0; for (const s of ws) s.w.on('message', (m) => { s.busy--; open--; seen += m.n; bad += m.bad; for (const l of m.out) legs[l.p[0][0] < MID ? 0 : 1].push(l); if (wake) { const f = wake; wake = null; f(); } });
  for (const s of ws) { s.w.on('error', (e) => { console.error('worker', e.message); process.exit(1); }); s.w.on('exit', (c) => { if (c) console.error('worker left', c); }); }
  const room = async (max) => { while (open > max) await new Promise((r) => { wake = r; }); };
  for (const files of [['adsb.tar.aa', 'adsb.tar.ab'], ['adsb14.tar.aa', 'adsb14.tar.ab']]) { let list = [], n = 0; const send = async () => { if (!list.length) return; await room(N * 3); const s = ws.reduce((a, b) => (b.busy < a.busy ? b : a)); s.busy++; open++; s.w.postMessage(list); list = []; };
    for await (const e of entries(files)) { if (!e.name.includes('trace_full_') || e.type === '5') continue; list.push(new Uint8Array(e.body)); if (list.length >= 64) await send(); if (++n % 20000 === 0) console.error('day', day + 1, n, ((Date.now() - t0) / 1000).toFixed(0) + ' s'); if (LIMIT && n >= LIMIT) break; } await send(); await room(0); day++; }
  for (const s of ws) s.w.terminate();
  // a flight in the air at midnight is in both files: one leg again
  const late = new Map(); for (const l of legs[0]) if (l.late) late.set(l.id, l); let joined = 0; const all = legs[0].slice();
  for (const l of legs[1]) { const a = l.mid ? late.get(l.id) : null; if (a) { const x = a.p[a.p.length - 1], y = l.p[0], gap = Math.max(60, y[0] - x[0]), kt = km(x[1], x[2], y[1], y[2]) / 1.852 / (gap / 3600); if (gap < 1800 || (kt > 180 && kt < 700)) { a.p.push(...l.p); a.end = l.end; a.tl = l.tl; a.gl = l.gl; a.top = Math.max(a.top, l.top); a.cs = a.cs || l.cs; a.late = l.late; late.delete(l.id); joined++; continue; } } all.push(l); }
  const good = all.filter((l) => COMM.test(l.cs)); fs.writeFileSync(DIR + 'legs-world.json', '[' + good.map((l) => JSON.stringify([l.id, l.cs, l.ty, l.g ? 1 : 0, l.end, l.tl, l.gl || 0, l.top, l.mid ? 1 : 0, l.late ? 1 : 0, l.p])).join(',\n') + ']');
  console.error('aircraft', seen, 'unreadable', bad, 'legs', all.length, 'airline legs', good.length, 'joined over midnight', joined, ((Date.now() - t0) / 1000).toFixed(0) + ' s');
}
