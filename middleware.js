// air.inchipala.com keeps the original Grounded (planes only, before the hazard layers): same data, same API, its own page.
// ?v=air shows it on any host, for checking a preview.
export const config = { matcher: ['/', '/index.html'] };
export default function middleware(req) {
  const url = new URL(req.url);
  const host = (req.headers.get('host') || '').toLowerCase();
  if (host.startsWith('air.') || url.searchParams.get('v') === 'air') {
    return new Response(null, { headers: { 'x-middleware-rewrite': new URL('/air.html' + url.search, url).toString() } });
  }
  // ?v=classic: the page as it stood before the Dec 20 rework (live by default, the bar as the timeline, the Menu), kept whole
  if (url.searchParams.get('v') === 'classic') {
    return new Response(null, { headers: { 'x-middleware-rewrite': new URL('/classic.html' + url.search, url).toString() } });
  }
}
