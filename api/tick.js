// The clock: every three minutes, look at the flights people asked about and send what changed (_watch.js), whether or not anyone has
// the site open; and when nobody has watched the live map for some nine minutes, look once around the sky (live.js), so that the next
// visitor finds all of it and the last day can be replayed. Only the platform's scheduler can call this (vercel.json, "schedules"); it
// has no address of its own. A run that lands on top of another, or of an open page asking for the same, does nothing: tick() holds a
// lock in the store.
import { handleSchedule } from '@vercel/schedules';
import { tick } from './_watch.js';
import { keepUp } from './live.js';

export const POST = handleSchedule(async (meta) => {
  if (Date.now() - meta.scheduledAt.getTime() > 10 * 60000) return; // a late delivery: a newer run has already looked
  const r = await tick(), sky = await keepUp().catch(() => false); // (one after the other: both ask adsb.fi, which takes one question a second)
  console.log('alerts', JSON.stringify({ on: r.on, subs: r.subs || 0, sent: r.sent || 0, skipped: !!r.skipped, sky }));
});
