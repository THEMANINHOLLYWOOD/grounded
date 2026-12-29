// air.inchipala.com keeps the original Grounded (planes only, before the hazard layers): same data, same API, its own page.
// ?v=air shows it on any host, for checking a preview.
export const config = { matcher: ['/', '/index.html', '/manifest.webmanifest'] };
export default function middleware(req) {
  const url = new URL(req.url);
  const host = (req.headers.get('host') || '').toLowerCase();
  // Add to Home Screen from a flight, a shared plan or somebody's page: the app opens there. Only this site's own paths are accepted.
  if (url.pathname === '/manifest.webmanifest') {
    const s = url.searchParams.get('s') || '';
    if (!/^\/(?:f\/[A-Za-z0-9]{2,8}(?:\/\d{4}-\d\d-\d\d)?|t\/[\w-]{6,80}|me|passport|[a-z0-9][a-z0-9_-]{2,29})$/.test(s)) return;
    const m = { id: '/', name: 'Grounded', short_name: 'Grounded', description: 'The whole world moving on one flat map: planes, ships, trains, streets, and your own flights live.', start_url: s, scope: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#ffffff',
      icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] };
    return new Response(JSON.stringify(m), { headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=300' } });
  }
  if (host.startsWith('air.') || url.searchParams.get('v') === 'air') {
    return new Response(null, { headers: { 'x-middleware-rewrite': new URL('/air.html' + url.search, url).toString() } });
  }
  // ?v=classic: the page as it stood before the Dec 20 rework (live by default, the bar as the timeline, the Menu), kept whole
  if (url.searchParams.get('v') === 'classic') {
    return new Response(null, { headers: { 'x-middleware-rewrite': new URL('/classic.html' + url.search, url).toString() } });
  }
}
