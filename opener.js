// Grounded: the big files, opened off the page's own thread, so that nothing on the screen waits for them: the land (atlas.js), the typical
// day (days.js) and that day's flights drawn as lines, for the way the page opens (opening.js) and for the day that goes round (loop.js). off.js asks; without such a worker the
// same jobs run in the page.
import { shapes } from './atlas.js';
import { readDay, packDay, run } from './days.js';

const read = (buf) => JSON.parse(new TextDecoder().decode(buf)); let DAY = null;
export const jobs = {
  land: (buf) => shapes(read(buf)),
  day: (buf) => { const J = read(buf); DAY = readDay(J); return packDay(DAY, J.cs); },
  wake: (buf) => { DAY = readDay(read(buf)); return true; }, // (the day once more, for a worker that had gone home)
  loop: async (_, o) => { if (!DAY) throw new Error('no day'); return (await import('./loop.js')).spin(DAY, o); },
  lines: async (_, o) => { if (!DAY) throw new Error('no day'); const { flights, weave } = await import('./opening.js'), F = flights(DAY, o.from, o.to, o.skip), L = run(weave(DAY, F)); return { F, L }; },
};
// every array's memory, once each, to be handed over rather than copied
export function buffers(v, set = new Set()) { if (ArrayBuffer.isView(v)) set.add(v.buffer); else if (Array.isArray(v)) { if (v.length && typeof v[0] === 'object') for (const x of v) buffers(x, set); } else if (v && typeof v === 'object' && !(v instanceof Map)) for (const x of Object.values(v)) buffers(x, set); return set; }

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let line = Promise.resolve();
  self.onmessage = ({ data: { id, what, buf, o } }) => { line = line.then(async () => { try { const r = await jobs[what](buf, o); postMessage({ id, r }, what === 'day' ? [] : [...buffers(r)]); } catch (e) { postMessage({ id, why: String((e && e.message) || e) }); } }); }; // (the day is copied: its lines may be asked for next)
}
