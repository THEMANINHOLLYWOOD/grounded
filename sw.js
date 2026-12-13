// Grounded: flight alerts. This worker does two things and nothing else: it shows an alert when one arrives, and it opens the
// flight when the alert is tapped. It keeps no cache and answers no requests, so the page itself always comes from the network.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// only paths on this site are ever opened from an alert
const path = (u) => (typeof u === 'string' && /^\/(?!\/)[\w\-./?=&%,~]{0,300}$/.test(u) ? u : '/');

self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  const title = String(d.title || 'Grounded').slice(0, 80), body = String(d.body || '').slice(0, 240);
  e.waitUntil(self.registration.showNotification(title, { body, tag: String(d.tag || 'grounded').slice(0, 60), renotify: true, icon: '/icon-192.png', badge: '/icon-badge.png', data: { url: path(d.url) } }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = path(e.notification.data && e.notification.data.url);
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { try { if (new URL(c.url).pathname === url.split('?')[0]) return c.focus(); } catch { /* a page we cannot read */ } }
    return self.clients.openWindow(url);
  })());
});
