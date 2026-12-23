// The flight alerts' clock: every three minutes, look at the flights people asked about and send what changed (_watch.js), whether
// or not anyone has the site open. Only the platform's scheduler can call this (vercel.json, "schedules"); it has no address of its
// own. A run that lands on top of another, or of an open page asking for the same, does nothing: tick() holds a lock in the store.
import { handleSchedule } from '@vercel/schedules';
import { tick } from './_watch.js';

const HOST = process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL ? process.env.VERCEL_URL : 'grounded.inchipala.com';
export const POST = handleSchedule(async (meta) => {
  if (Date.now() - meta.scheduledAt.getTime() > 10 * 60000) return; // a late delivery: a newer run has already looked
  const r = await tick({ headers: { host: HOST } });
  console.log('alerts', JSON.stringify({ on: r.on, subs: r.subs || 0, sent: r.sent || 0, skipped: !!r.skipped }));
});
