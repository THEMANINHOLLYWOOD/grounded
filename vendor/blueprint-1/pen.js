// The pen for everything that is drawn flat on the sheet: measures, arrows, axes, frames, and the letters, which are lines
// too and are written stroke by stroke. It only puts strokes on a list; marks.js brings that list onto the graphics chip,
// and the same list, longer, is what a saved drawing is made of. Nothing here knows a page.
//
// Places are in points of the page, from its upper left corner. `done`, 0 to 1, is how much of a thing has been drawn yet,
// counted along the way the pen goes.
import { HIGH, LETTERS, MIDDLE, PAIRS, SPACE, STEM } from './letters.js';

const EACH = 8; // numbers to a stroke: both its ends, how wide it is at each, how strong (and 2 more for one that does not step back where something is written over the drawing), and how much of it is the ink for what is pointed at
export const TALL = HIGH / 1000; // how high a capital is, as a share of the size it is written at
const LEAST = 1e-4, FLAT = (HIGH - STEM) / 1000; // (from the middle of a letter's lowest line to the middle of its highest)

// the letters, read once
const signs = new Map(), pairs = new Map();
for (const [c, text] of Object.entries(LETTERS)) {
  const [wide, lines] = text.split(';');
  signs.set(c, { wide: +wide, lines: lines.split(',').map((l) => { const [much, points] = l.includes(':') ? l.split(':') : [1, l], p = points.split(' ').map(Number); let long = 0; for (let i = 2; i < p.length; i += 2) long += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return { much: +much, p, long: long || 60 }; }) });
}
for (const row of PAIRS.split(' ')) for (const [, b, v] of row.slice(1).matchAll(/([A-Z])(-?\d+)/g)) pairs.set(row[0] + b, +v);
const LIKE = { '\u00a0': ' ', '\u2009': ' ', '\u202f': ' ', '\u2212': '−', ß: 'SS', Æ: 'AE', Œ: 'OE', Ø: 'O', Đ: 'D', Ð: 'D', Ł: 'L', Þ: 'TH' };
// What is written, sign by sign: [the sign, how far along it stands]. A letter with a mark is the letter and then the mark; what the face has not is left out.
function set(says) {
  const out = []; let x = 0, before = '';
  for (const c of String(says).toUpperCase().normalize('NFD').replace(/./gu, (c) => LIKE[c] ?? c)) {
    if (c === ' ') { x += SPACE; before = ''; continue; }
    const sign = signs.get(c); if (!sign) continue;
    if (!sign.wide) { if (before) out.push([sign, x - signs.get(before).wide + (MIDDLE[before] ?? 0)]); continue; }
    x += pairs.get(before + c) ?? 0; out.push([sign, x]); x += sign.wide; before = c;
  }
  return { out, wide: x };
}
// how much room some words take, in points, written at such a size
export const wide = (says, size) => (set(says).wide * size) / 1000;
export const known = (says) => [...String(says).toUpperCase().normalize('NFD')].every((c) => c === ' ' || signs.has(c) || LIKE[c]);
// The next size at which the lowest and the highest line of a letter both lie full on a row of pixels, so that small writing is sharp.
// (least: never smaller than this)
export const sharp = (size, pix, least = 0) => { const n = Math.max(1, Math.round(size * FLAT * pix)); return (n / (FLAT * pix) < least ? Math.ceil(least * FLAT * pix) : n) / (FLAT * pix); };

export class Pen {
  constructor(room = 2048) { this.data = new Float32Array(room * EACH); this.pix = 1; this.clear(); }
  // `wide`: points; `much`: how strong; `mark`: 0 in ink, 1 in the colour for what is pointed at
  // over: it is part of what is written over the drawing
  // crisp: a line that is exactly level or upright is laid full on a row of pixels, or it would be two rows half as strong
  clear() { this.n = 0; this.wide = 0.6; this.much = 1; this.mark = 0; this.over = false; this.crisp = true; return this; }
  with(how) { return Object.assign(this, how); }
  // from, to: how wide it is where it begins and where it ends; with a minus before the first it begins square and not round
  stroke(x1, y1, x2, y2, from = this.wide, to = from) {
    if (this.much <= 0) return; if (this.crisp && from === to) { const { pix } = this, half = Math.max(1, Math.round(from * pix)) % 2 ? 0.5 : 0, laid = (v) => (Math.round(v * pix - half) + half) / pix; if (y1 === y2 && x1 !== x2) y1 = y2 = laid(y1); else if (x1 === x2 && y1 !== y2) x1 = x2 = laid(x1); } let i = this.n * EACH; if (i + EACH > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; }
    const d = this.data; d[i++] = x1; d[i++] = y1; d[i++] = x2; d[i++] = y2; d[i++] = from; d[i++] = to; d[i++] = this.much + (this.over ? 2 : 0); d[i] = this.mark; this.n++;
  }
  line(x1, y1, x2, y2, done = 1) { if (done > 0) this.stroke(x1, y1, x1 + (x2 - x1) * Math.min(1, done), y1 + (y2 - y1) * Math.min(1, done)); }
  // points: [x, y, x, y, …]
  run(points, done = 1) {
    if (done <= 0) return; let left = Infinity; if (done < 1) { left = 0; for (let i = 2; i < points.length; i += 2) left += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]); left *= done; }
    for (let i = 2; i < points.length; i += 2) { const x = points[i - 2], y = points[i - 1], dx = points[i] - x, dy = points[i + 1] - y, l = Math.hypot(dx, dy); if (l < LEAST) continue; const k = Math.min(1, left / l); this.stroke(x, y, x + dx * k, y + dy * k); left -= l; if (left <= 0) return; }
  }
  // pattern: long, gap, short, gap, … in points; it begins in the middle of its first long one
  dashed(x1, y1, x2, y2, pattern, done = 1) {
    const l = Math.hypot(x2 - x1, y2 - y1), end = l * Math.min(1, done); if (end < LEAST) return; const ux = (x2 - x1) / l, uy = (y2 - y1) / l;
    for (let at = -pattern[0] / 2, i = 0; at < end; at += pattern[i % pattern.length], i++) if (!(i % 2)) { const a = Math.max(0, at), b = Math.min(end, at + pattern[i % pattern.length]); if (b > a) this.stroke(x1 + ux * a, y1 + uy * a, x1 + ux * b, y1 + uy * b); }
  }
  arc(x, y, r, from = 0, to = Math.PI * 2, done = 1) { const all = to - from, n = Math.max(3, Math.ceil((Math.abs(all) * Math.sqrt(r * Math.max(1, this.pix))) / 1.1)), p = []; for (let i = 0; i <= n; i++) { const a = from + (all * i) / n; p.push(x + Math.cos(a) * r, y + Math.sin(a) * r); } this.run(p, done); }
  // a thin full head with its tip at x, y, pointing along dx, dy
  arrow(x, y, dx, dy, long = 9, broad = long * 0.3) { const l = Math.hypot(dx, dy) || 1; this.stroke(x - (dx / l) * long, y - (dy / l) * long, x - (dx / l) * 0.4, y - (dy / l) * 0.4, -broad, 0.2); }
  // Words. y: the line they stand on; align: 0 from x on, 0.5 round it, 1 up to it; angle: radians, turned to the right; heavy: how many times as wide a line as the face has.
  text(says, x, y, { size = 12, align = 0, angle = 0, done = 1, heavy = 1 } = {}) {
    if (done <= 0) return; const { out, wide: whole } = set(says), k = size / 1000, c = Math.cos(angle), s = Math.sin(angle), { pix } = this; let ox = x - whole * k * align * c, oy = y - whole * k * align * s, left = Infinity;
    if (!angle) oy = (Math.round((oy - (STEM / 2) * k) * pix - 0.5) + 0.5) / pix + (STEM / 2) * k; // (its lowest line full on a row of pixels)
    if (done < 1) { left = 0; for (const [sign] of out) for (const l of sign.lines) left += l.long; left *= done; }
    const { wide: was, crisp } = this; this.crisp = false; write: for (const [sign, at] of out) for (const { much, p, long } of sign.lines) {
      if (left <= 0) break write; this.wide = STEM * k * heavy * much; const q = []; for (let i = 0; i < p.length; i += 2) { const a = (at + p[i]) * k, b = -p[i + 1] * k; q.push(ox + a * c - b * s, oy + a * s + b * c); }
      if (q.length === 2) this.stroke(q[0], q[1], q[0], q[1]); else this.run(q, Math.min(1, left / long)); left -= long;
    }
    this.wide = was; this.crisp = crisp;
  }
}
