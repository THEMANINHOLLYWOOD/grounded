// The clock: every three minutes, look at the flights people asked about and send what changed (_watch.js), whether or not anyone has
// the site open; and when nobody has watched the live map for some nine minutes, look once around the sky (live.js), so that the next
// visitor finds all of it and the last day can be replayed. Flights somebody keeps on their page are looked at once they should be over, so that
// what they did is kept (_trip.js). Only the platform's scheduler can call this (vercel.json, "schedules"); it
// has no address of its own. A run that lands on top of another, or of an open page asking for the same, does nothing: tick() holds a
// lock in the store.
import { handleSchedule } from '@vercel/schedules';
import { tick } from './_watch.js';
import { keepUp } from './live.js';
import { catchUp } from './_trip.js';
import { fillIn } from './_hist.js';

export const POST = handleSchedule(async (meta) => {
  if (Date.now() - meta.scheduledAt.getTime() > 10 * 60000) return; // a late delivery: a newer run has already looked
  const back = await fillIn().catch(() => 0); if (back) console.log('noted', back);
  const r = await tick().catch((e) => ({ on: true, error: e.message })), kept = await catchUp().catch(() => 0), sky = await keepUp().catch(() => false); // (one after the other: all ask adsb.fi, which takes one question a second)
  console.log('alerts', JSON.stringify({ on: r.on, subs: r.subs || 0, sent: r.sent || 0, skipped: !!r.skipped, ...(r.error ? { error: r.error } : {}), kept, sky }));
});
