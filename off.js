// Grounded: hands a job to opener.js, in the background. off('land', url) -> a promise of what it made of that file; off('lines', null, {...})
// works on the day it opened before. Jobs are done in the order they were asked for (their files are fetched side by side). The worker goes
// away once it has had nothing to do for a while.
let W = null, dead = false, ids = 0, idle = 0, before = Promise.resolve(); const wait = new Map();
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r.arrayBuffer(); };
const local = async (t, buf) => { const { jobs } = await import('./opener.js'); return jobs[t.what](buf || (t.url ? await get(t.url) : null), t.o); };
function hire() {
  if (W || dead || typeof Worker === 'undefined') return W; try { W = new Worker(new URL('./opener.js', import.meta.url), { type: 'module' }); } catch { dead = true; return null; }
  W.onmessage = ({ data }) => { const t = wait.get(data.id); if (!t) return; wait.delete(data.id); if (data.why) t.no(new Error(data.why)); else t.yes(data.r); clearTimeout(idle); if (!wait.size) idle = setTimeout(() => { if (W && !wait.size) { W.terminate(); W = null; } }, 9000); };
  W.onerror = (e) => { if (e.preventDefault) e.preventDefault(); dead = true; W = null; let p = Promise.resolve(); for (const t of wait.values()) p = p.then(() => local(t).then(t.yes, t.no)); wait.clear(); }; return W; // (a browser too old for it: the page does the work itself)
}
export function off(what, url = null, o = {}) {
  clearTimeout(idle); hire(); const t = { what, url, o }, file = url ? get(url) : Promise.resolve(null); file.catch(() => {});
  const sent = before.then(() => file).then((buf) => { clearTimeout(idle); const w = hire(); if (!w) return { p: local(t, buf) }; const id = ++ids, p = new Promise((yes, no) => { t.yes = yes; t.no = no; wait.set(id, t); }); w.postMessage({ id, what, buf, o }, buf ? [buf] : []); return { p }; });
  before = sent.then(() => {}, () => {}); return sent.then((r) => r.p);
}
