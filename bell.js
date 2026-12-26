// Alerts for one flight on the page behind a link: held up, taken off, about to land, landed. The browser shows them even when the page is closed
// (/sw.js); the server watches the flight (api/alerts.js). What is being watched is kept in this browser, in the same place as the app's (share.js).
import { offMin } from './tz.js';
import { MIN, HOUR } from './when.js';
const KEY = 'grounded.alerts', kept = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '{}'); return { fl: Array.isArray(a.fl) ? a.fl : [], pid: a.pid || '' }; } catch { return { fl: [], pid: '' }; } };
const b64 = (s) => { const p = s.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(p + '==='.slice((p.length + 3) % 4)), (c) => c.charCodeAt(0)); };
export const on = (T) => !!T && kept().fl.some((q) => q.code === T.code && q.date === T.date);
// what is watched: a flight whose times are not known, across its whole day (from 5 AM where it leaves, for 18 hours), with no time to be late against
export function watch(T) {
  const u = T.off ? { t0: T.off, t1: T.eta || T.off + 6 * HOUR } : T.usual, t0 = u ? u.t0 : Date.parse(T.date + 'T05:00:00Z') - offMin(T.o, Date.parse(T.date + 'T12:00:00Z')) * MIN, t1 = u ? u.t1 : t0 + 18 * HOUR;
  return { code: T.code, date: T.date, o: T.o.code, d: T.d.code, t0: Math.round(t0), t1: Math.round(t1), zd: offMin(T.d, t1), sch: !!T.usual && !T.off, ...(T.cs && T.plane ? { as: T.cs } : {}) };
}
async function sub(ask) { const reg = await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription(); if (s || !ask) return s; const r = await fetch('/api/alerts?do=key'), j = r.ok ? await r.json() : null; if (!j || !j.key) throw new Error('key'); return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(j.key) }); }
async function post(s, add, del, hello) { const r = await fetch('/api/alerts?do=sub', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub: s.toJSON(), add, del, hello }) }), j = await r.json().catch(() => ({})); if (r.ok && Array.isArray(j.fl)) localStorage.setItem(KEY, JSON.stringify({ fl: j.fl, pid: kept().pid })); return r.ok && !!j.ok; }
// switch them on or off for this flight. Gives the sentence to show
const count = (n, p) => globalThis.tally?.(n, p); // (tally.js)
export async function turn(T) {
  if (Notification.permission === 'denied') count('alerts refused', { why: 'blocked' });
  if (Notification.permission === 'denied') return 'Notifications are blocked for this site in your browser\u2019s settings.';
  if (on(T)) { const s = await sub(false); if (s) await post(s, [], [{ code: T.code, date: T.date }], false); else localStorage.setItem(KEY, JSON.stringify({ ...kept(), fl: kept().fl.filter((q) => !(q.code === T.code && q.date === T.date)) })); count('alerts off'); return 'Alerts are off.'; }
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') { count('alerts refused', { why: 'not allowed' }); return 'Alerts need your permission to show notifications.'; }
  const ok = await post(await sub(true), [watch(T)], [], true); if (ok) count('alerts on', { flights: 1 }); else count('alerts refused', { why: 'failed' });
  return ok ? (T.off ? 'You\u2019ll hear when it is about to land.' : 'You\u2019ll hear when it takes off, is late, or is about to land.') : 'Alerts could not be switched on. Try again in a moment.';
}
