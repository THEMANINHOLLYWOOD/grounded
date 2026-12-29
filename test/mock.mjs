// A stand-in for the store (Upstash Redis over REST), just the commands the site uses, and helpers to call a function like the platform does
import http from 'node:http';
export function store() {
  const m = new Map(), exp = new Map(), sets = new Map(), zs = new Map(), hs = new Map(), bound = (v) => (v === '+inf' ? Infinity : v === '-inf' ? -Infinity : +v); let calls = 0, evalOff = false;
  const live = (k) => { if (exp.has(k) && exp.get(k) <= Date.now()) { m.delete(k); exp.delete(k); } return m.has(k); };
  const run = (c) => { const [op, ...a] = c.map(String); switch (op.toUpperCase()) {
    case 'GET': return live(a[0]) ? m.get(a[0]) : null;
    case 'MGET': return a.map((k) => (live(k) ? m.get(k) : null));
    case 'SET': { const nx = a.includes('NX'), ex = a.indexOf('EX'), px = a.indexOf('PX'); if (nx && live(a[0])) return null; m.set(a[0], a[1]); if (ex > 0) exp.set(a[0], Date.now() + +a[ex + 1] * 1000); else if (px > 0) exp.set(a[0], Date.now() + +a[px + 1]); else exp.delete(a[0]); return 'OK'; }
    case 'DEL': { let n = 0; for (const k of a) { if (m.delete(k)) n++; exp.delete(k); } return n; }
    case 'INCR': { const v = (live(a[0]) ? +m.get(a[0]) : 0) + 1; m.set(a[0], String(v)); return v; }
    case 'TTL': return !live(a[0]) ? -2 : exp.has(a[0]) ? Math.ceil((exp.get(a[0]) - Date.now()) / 1000) : -1;
    case 'EXPIRE': if (hs.has(a[0])) return 1; if (!live(a[0])) return 0; exp.set(a[0], Date.now() + +a[1] * 1000); return 1;
    case 'SADD': { const s = sets.get(a[0]) || new Set(); sets.set(a[0], s); let n = 0; for (const x of a.slice(1)) if (!s.has(x)) { s.add(x); n++; } return n; }
    case 'SREM': { const s = sets.get(a[0]) || new Set(); let n = 0; for (const x of a.slice(1)) if (s.delete(x)) n++; return n; }
    case 'SMEMBERS': return [...(sets.get(a[0]) || [])];
    case 'ZADD': { const z = zs.get(a[0]) || new Map(); zs.set(a[0], z); let n = 0; for (let i = 1; i < a.length; i += 2) { if (!z.has(a[i + 1])) n++; z.set(a[i + 1], +a[i]); } return n; }
    case 'ZRANGEBYSCORE': { const L = [...(zs.get(a[0]) || [])].filter(([, v]) => v >= bound(a[1]) && v <= bound(a[2])).sort((x, y) => x[1] - y[1]).map((x) => x[0]), i = a.indexOf('LIMIT'); return i > 0 ? L.slice(+a[i + 1], +a[i + 1] + +a[i + 2]) : L; }
    case 'ZREM': { const z = zs.get(a[0]) || new Map(); let n = 0; for (const x of a.slice(1)) if (z.delete(x)) n++; return n; }
    case 'HSET': { const h = hs.get(a[0]) || new Map(); hs.set(a[0], h); let n = 0; for (let i = 1; i < a.length; i += 2) { if (!h.has(a[i])) n++; h.set(a[i], a[i + 1]); } return n; }
    case 'HVALS': return [...(hs.get(a[0]) || new Map()).values()];
    case 'HGET': return (hs.get(a[0]) || new Map()).get(a[1]) ?? null;
    case 'HLEN': return (hs.get(a[0]) || new Map()).size;
    case 'HMGET': { const h = hs.get(a[0]) || new Map(); return a.slice(1).map((k) => h.get(k) ?? null); }
    case 'ZREMRANGEBYSCORE': { const z = zs.get(a[0]) || new Map(); let n = 0; for (const [k, v] of [...z]) if (v >= bound(a[1]) && v <= bound(a[2])) { z.delete(k); n++; } return n; }
    case 'SCARD': return (sets.get(a[0]) || new Set()).size;
    case 'EVAL': { if (evalOff) throw new Error('ERR scripts are off'); const [, n, k1, k2, was, body, v, ttl] = a; if (n !== '2') throw new Error('ERR script'); const cur = live(k2) ? m.get(k2) : null; if (cur === was || (cur === null && was === '')) { m.set(k1, body); m.set(k2, v); exp.set(k1, Date.now() + +ttl * 1000); exp.set(k2, Date.now() + +ttl * 1000); return 1; } return 0; }
    default: throw new Error('ERR unknown command ' + op); } };
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { calls++;
    if (req.headers.authorization !== 'Bearer test-token') { res.statusCode = 401; return res.end('{}'); }
    const out = JSON.parse(b).map((c) => { try { return { result: run(c) }; } catch (e) { return { error: e.message }; } }); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(out)); }); });
  return { m, sets, zs, hs, srv, calls: () => calls, noEval: (v) => { evalOff = v; }, listen: () => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port))), close: () => srv.close() };
}
// call a handler the way the platform does
export async function call(handler, { method = 'GET', url, body, ip = '9.9.9.9', host = 'grounded.inchipala.com', raw } = {}) {
  const req = { method, url, headers: { host, 'x-forwarded-for': ip } }; if (raw !== undefined) req.body = raw; else if (body !== undefined) req.body = body;
  const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { this.text = s || ''; } };
  await handler(req, res); let json = null; try { json = JSON.parse(res.text); } catch { /* a page */ }
  return { status: res.statusCode, headers: res.headers, text: res.text, json };
}
