// Local preview without the Vercel CLI: node tools/dev.mjs [port]. Static files, every api/*.js as the platform would call it, and
// the redirects and rewrites in vercel.json. The shared store is off unless its variables are set, as on a preview without them.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), conf = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const types = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.gz': 'application/gzip', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const rules = conf.rewrites.map((r) => { const names = []; return { re: new RegExp('^' + r.source.replace(/:(\w+)(\([^)]*\))?/g, (_, n, p) => { names.push(n); return p || '([^/]+)'; }) + '$'), names, to: r.destination }; });
const rewrite = (p) => { for (const r of rules) { const m = r.re.exec(p); if (m) return r.names.reduce((s, n, i) => s.replace(':' + n, m[i + 1]), r.to); } return null; };
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), moved = (conf.redirects || []).find((r) => r.source === u.pathname), real = u.pathname === '/' || u.pathname.startsWith('/api/') || (!u.pathname.includes('..') && fs.statSync(path.join(root, decodeURIComponent(u.pathname)), { throwIfNoEntry: false })?.isFile()), to = real ? null : rewrite(u.pathname); if (moved) { res.writeHead(moved.permanent ? 308 : 307, { location: moved.destination + u.search }).end(); return; }
  if (/^https:/.test(to || '')) { req.resume(); res.writeHead(204).end(); return; } // (what is counted goes to PostHog only from the live site)
  if (to) { const t = new URL(to, 'http://x'); for (const [k, v] of u.searchParams) if (!t.searchParams.has(k)) t.searchParams.set(k, v); u.pathname = t.pathname; u.search = t.search; req.url = t.pathname + t.search; }
  const api = /^\/api\/([a-z]+)$/.exec(u.pathname);
  if (api) { res.status = (c) => { res.statusCode = c; return res; }; res.json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); return res; }; res.send = (b) => { res.end(b); return res; }; req.query = Object.fromEntries(u.searchParams); // the platform's own helpers
    try { await (await import(path.join(root, 'api', api[1] + '.js'))).default(req, res); } catch (e) { console.error(api[1], e.message); if (!res.headersSent) res.writeHead(500); res.end(); } return; }
  const f = path.join(root, path.normalize(decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname))), rel = path.relative(root, f);
  if (rel.startsWith('..') || /^(api|node_modules|\.)/.test(rel)) { res.writeHead(404).end(); return; }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404).end('not found'); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(d); });
});
(await import(path.join(root, 'api', '_room.js'))).attach(server); // the shared room, as api/ws.js opens it
server.listen(+process.argv[2] || 8790, '127.0.0.1', () => console.log('grounded on http://localhost:' + server.address().port));
