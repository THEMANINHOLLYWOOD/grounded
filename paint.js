// paint.js: somebody's own plane, in words and numbers: which kind it is and what colour each part has, outside and in. Nothing here draws in three
// dimensions (hangar.js does, and index.html on the map); a plane is one short code, so it fits into an address and onto a person's page.
//   { cl, c: [11 colours as 'rrggbb'] }   the first six outside, the other five in the cabin
export const KINDS = [ // in the order of planes.js; `type` is the real aircraft whose cabin and size stand for the kind (d/k1/cabins.json), mm: its length at 1:200
  { name: 'Light plane', type: 'C172', mm: 41.4 }, { name: 'Helicopter', type: '', mm: 60 }, { name: 'Turboprop', type: 'AT76', mm: 135.9 }, { name: 'Private jet', type: 'GLF6', mm: 152 },
  { name: 'Regional jet', type: 'E75L', mm: 158.4 }, { name: 'Airliner', type: 'B738', mm: 197.4 }, { name: 'Widebody', type: 'B789', mm: 314.1 }, { name: 'Jumbo', type: 'B744', mm: 353.3 }];
export const BODY = 0, WINGS = 1, TAIL = 2, ENGINES = 3, TIPS = 4, BELLY = 5, SEATS = 6, FRONT = 7, CARPET = 8, WALLS = 9, LIGHT = 10, BARE = 11; // (BARE: glass, rubber, blades: they stay as they are)
export const NAMES = ['Body', 'Wings', 'Tail', 'Engines', 'Tips', 'Belly', 'Seats', 'Front seats', 'Carpet', 'Walls', 'Light'];
export const nameOf = (i, cl) => (i === TIPS && cl < 2 ? 'Stripe' : i === ENGINES && cl < 2 ? 'Engine' : NAMES[i]);
export const START = { cl: 5, c: ['fffdf9', 'fffdf9', 'ff6b4a', 'ff6b4a', 'ff6b4a', 'fffdf9', 'dcd9d1', 'bfc4cc', 'e6e3dc', 'f6f5f1', 'ffffff'] };
export const SWATCH = [['fffdf9', 'White'], ['f0d3ad', 'Sand'], ['ffc94d', 'Yellow'], ['ff6b4a', 'Coral'], ['cf3a2c', 'Red'], ['f4a9b8', 'Pink'], ['b9a6e0', 'Lilac'], ['8cc4e4', 'Sky'], ['2f6fde', 'Blue'], ['22324f', 'Navy'], ['9fc298', 'Sage'], ['2f6b57', 'Green'], ['a9afb4', 'Grey'], ['2b3036', 'Ink']];
export const colourName = (h) => (SWATCH.find((s) => s[0] === h) || [])[1] || '#' + h.toUpperCase();

export const copy = (d) => ({ cl: d.cl, c: d.c.slice() }), same = (a, b) => code(a) === code(b);
export const code = (d) => d.cl + d.c.join('');
export function parse(s) { const m = /^([0-7])([0-9a-f]{66})$/.exec(String(s || '').toLowerCase()); return m ? { cl: +m[1], c: m[2].match(/.{6}/g) } : null; }

// ---- kept in this browser
const KEY = 'grounded.plane';
export const load = () => { try { return parse(localStorage.getItem(KEY)); } catch { return null; } };
export const keep = (d) => { try { localStorage.setItem(KEY, code(d)); return true; } catch { return false; } };

// ---- a whole plane that goes together, from a few rules and some dice: a quiet body, one strong colour where the eye goes first, and a cabin that belongs to it
const SETS = [['fffdf9', 'ff6b4a', '22324f'], ['fffdf9', '2f6fde', 'ffc94d'], ['f0d3ad', '2f6b57', 'fffdf9'], ['22324f', 'ffc94d', 'fffdf9'], ['fffdf9', '9fc298', 'f0d3ad'], ['f4a9b8', 'cf3a2c', 'fffdf9'], ['8cc4e4', '22324f', 'fffdf9'], ['2b3036', 'ff6b4a', 'a9afb4'], ['fffdf9', 'b9a6e0', '22324f'], ['ffc94d', '2b3036', 'fffdf9'], ['2f6b57', 'f0d3ad', 'fffdf9'], ['a9afb4', 'cf3a2c', 'fffdf9'], ['ff6b4a', 'fffdf9', '22324f']];
const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)), hex = (a) => a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, k) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v + (q[i] - v) * k)); };
export const light = (h) => { const [r, g, b] = rgb(h).map((v) => (v / 255) ** 2.2); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function roll(d, dice = Math.random) {
  for (let i = 0; i < 8; i++) { const [a, b, c] = SETS[Math.floor(dice() * SETS.length) % SETS.length], w = dice() < 0.6 ? a : c, e = dice() < 0.6 ? b : c, belly = dice() < 0.45 ? (dice() < 0.5 ? b : c) : a, seat = light(b) < 0.75 ? b : c;
    const out = { cl: d.cl, c: [a, w, b, e, dice() < 0.7 ? b : c, belly, seat, light(c) < 0.75 ? c : mix(seat, '2b3036', 0.4), mix(seat, 'e6e3dc', 0.55), mix('f6f5f1', a, light(a) > 0.5 ? 0.35 : 0.06), dice() < 0.5 ? 'ffffff' : mix('ffffff', b, 0.35)] }; if (code(out) !== code(d)) return out; } return copy(d);
}

// ---- the cabin's many shades from its five colours. What was not chosen stays as cabin.js has it
export function cabinTones(c, was) {
  const o = { ...was }, own = (i) => c[i] !== START.c[i], h = (i) => c[i], P = (s) => '#' + s, bare = (s) => s.slice(1);
  if (own(SEATS)) o.seat = P(h(SEATS)); if (own(FRONT)) { o.seatP = P(h(FRONT)); o.pod = P(mix(h(FRONT), 'e8eaec', 0.6)); }
  if (own(CARPET)) { o.carpet = P(h(CARPET)); o.floor = P(mix(h(CARPET), bare(was.floor), 0.4)); }
  if (own(WALLS)) { const w = h(WALLS); o.wall = P(w); o.ceil = P(mix(w, 'ffffff', 0.55)); o.kick = P(mix(w, '3a3632', 0.1)); o.panel = P(mix(w, '3a3632', 0.05)); o.panelLo = P(mix(w, '3a3632', 0.12)); o.bin = P(mix(w, 'ffffff', 0.4)); o.binLo = P(mix(w, '3a3632', 0.08)); }
  if (own(LIGHT)) { const l = h(LIGHT); o.strip = P(l); for (const [k, a] of [['ceil', 0.42], ['bin', 0.26], ['binLo', 0.2], ['wall', 0.14], ['panel', 0.12]]) o[k] = P(mix(bare(o[k]), l, a)); } return o;
}

// ---- from above, small: for the pages that draw their map flat (link.js). Its nose is at +x, 32 by 32
const FLAT = [[WINGS, 'M5 1.8L-4.500 13.600-5.600 13.600-2 1.800zM5-1.800L-4.500-13.600-5.600-13.600-2-1.800z'], [ENGINES, 'M4 4.900C5 4.900 5 6.600 4 6.600L1.200 6.600 1.200 4.900zM4-4.900C5-4.900 5-6.600 4-6.600L1.200-6.600 1.200-4.900z'], [BODY, 'M14 0C14 1.100 12.500 1.850 10.200 1.850L-1.600 1.850-8 1.450-12.600 0-8-1.450-1.600-1.850 10.200-1.850C12.500-1.850 14-1.100 14 0z'], [TAIL, 'M-8 1.200L-11.800 5.700-12.800 5.700-11.600.500-7 .500zM-8-1.200L-11.800-5.700-12.800-5.700-11.600-.500-7-.500z']];
export function flatSvg(d) { const all = FLAT.map((x) => x[1]).join(''), pale = [BODY, WINGS].some((i) => light(d.c[i]) > 0.7); return `<svg viewBox="-16 -16 32 32" aria-hidden="true"><path d="${all}" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>${pale ? `<path d="${all}" fill="none" stroke="#8b9097" stroke-width="1.400" stroke-linejoin="round"/>` : ''}${FLAT.map(([i, p]) => `<path d="${p}" fill="#${d.c[i]}"/>`).join('')}</svg>`; }
