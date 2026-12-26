// What the server does that no page sees: alerts that went out (_watch.js). Told to the same count as the pages (../tally.js), as plain numbers, and only
// from the live site. It never throws and never waits long: what is counted is not worth an alert that comes late.
import { HOST, KEY, REGION } from '../tally.js';
export async function tell(event, properties = {}, { key = KEY, env = process.env.VERCEL_ENV, ask = fetch } = {}) {
  if (!key || env !== 'production') return false;
  try { const r = await ask(`https://${REGION}.i.posthog.com/batch/`, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(2500), body: JSON.stringify({ api_key: key, batch: [{ event, distinct_id: 'server', timestamp: new Date().toISOString(), properties: { ...properties, $host: HOST, $process_person_profile: false } }] }) }); return r.ok; } catch { return false; }
}
