// What happened and what is happening, for the map (events.js). See _events.js
//   k=now             the last seven days, from Wikipedia's current-events log
//   k=story&t=        the course of an event: { title, say, from, to, steps: [{ d, lat, lon, name, say, page }] }
//   k=media&t=        its openly licensed pictures and its films
//   k=posts&t=        what people post about it
import { now, story, media, posts } from './_events.js';
export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams, k = q.get('k'), t = (q.get('t') || '').replace(/[\u0000-\u001f<>{}|[\]#]/g, '').trim().slice(0, 160), say = (s, o, cache = 'no-store') => { res.statusCode = s; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache); res.setHeader('x-content-type-options', 'nosniff'); res.end(JSON.stringify(o)); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return say(405, { error: 'GET' }); if (!/^(now|story|media|posts)$/.test(k || '') || (k !== 'now' && t.length < 2)) return say(400, { error: 'k must be now, story, media or posts, and t the event' });
  try { const o = await { now: () => now(), story: () => story(t), media: () => media(t), posts: () => posts(t) }[k](); return say(200, o, { now: 'public, max-age=120, s-maxage=300, stale-while-revalidate=3600', posts: 'public, max-age=120, s-maxage=300, stale-while-revalidate=3600', story: 'public, max-age=600, s-maxage=21600, stale-while-revalidate=604800', media: 'public, max-age=600, s-maxage=86400, stale-while-revalidate=2592000' }[k]); }
  catch (e) { if (e.none) return say(404, { error: 'no such event' }, 'public, s-maxage=600'); console.warn('events', k, e.message); return say(503, { error: 'the source is busy, try again' }); }
}
