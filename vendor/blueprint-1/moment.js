// How the painted car becomes its drawing, and the other way round. It is one film of two seconds that runs forwards or
// backwards: a line enters at the edge, goes over the car from its nose to its tail and out at the other edge, and
// meanwhile the camera comes round square to the car and its lens closes. Where everything is follows from one number,
// how far the film has got (`q`, seconds). So it can be turned round at any moment, and goes back the way it came; and it
// is turned round as a hand would do it, not from one picture to the next. Nothing here knows of a page or a car.
export const NOSE = 0.24, TAIL = 1.62, OUT = 1.9, END = 2; // seconds: the line is at the nose; at the tail; gone; and all of it is at rest
const QUICK = 16; // how fast it changes its mind, per second

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// from rest to rest without a jerk at either end
export const ease = (t) => { const x = clamp(t); return x * x * x * (x * (x * 6 - 15) + 10); };

// What is drawn on either side of the line, which reaches from a to b across a picture that is w points wide: from where to where of the sheet, in pixels of it
// (`pix` to a point), and of the painted picture, in points. A little of each lies under the line; and while the line is outside of the picture there is all of the one and nothing of the
// other, never less than nothing. way: 1 where the sheet is to the left of the line, -1 to the right.
export function halves(way, a, b, w, pix) {
  const W = Math.round(w * pix); return way > 0 ? { sheet: [0, clamp(Math.ceil(b * pix) + 3, 0, W)], paint: [clamp(a - 3, 0, w), w] } : { sheet: [clamp(Math.floor(a * pix) - 3, 0, W), W], paint: [0, clamp(b + 3, 0, w)] };
}

export class Moment {
  constructor() { this.q = 0; this.v = 0; this.on = false; this.pace = 1; }
  // to the drawing, or back to the paint; pace: how many times as fast as it is made for
  go(on, pace = 1) { this.on = on; this.pace = pace; }
  // at once, for whoever asked their device for less movement
  settle() { this.q = this.on ? END : 0; this.v = 0; }
  get running() { return this.q !== (this.on ? END : 0); }
  // On by dt seconds. Returns whether it has moved.
  tick(dt) {
    if (!this.running) { this.v = 0; return false; } dt *= this.pace;
    const to = this.on ? 1 : -1, e = Math.exp(-QUICK * dt), was = this.q; this.q += to * dt + ((this.v - to) * (1 - e)) / QUICK; this.v = to + (this.v - to) * e; // (worked out in one go: the same whatever the time between two pictures is)
    if (this.on ? this.q >= END : this.q <= 0) { this.q = this.on ? END : 0; this.v = 0; } return this.q !== was;
  }
  // how far the camera has come round, 0 to 1
  get turned() { return ease(this.q / END); }
  // where the line is on its way: before its edge at 0, at the nose, at the tail, out at the other edge. (All four in the same measure, growing along the way.)
  line(edge, nose, tail, out) {
    const { q } = this, over = (tail - nose) / (TAIL - NOSE), way = (gap, time, s) => { const far = Math.max(gap, over * time * 0.75); return over * s + ((far - over * time) / (time * time)) * s * s; }; // (it comes in and goes out faster than it goes over the car, and is never slower)
    return q < NOSE ? nose - way(nose - edge, NOSE, NOSE - q) : q < TAIL ? nose + over * (q - NOSE) : tail + way(out - tail, OUT - TAIL, Math.min(q, END) - TAIL);
  }
  // how much of the way over the car the line has done, and beyond it (the pens behind it are not done yet when it is at the tail)
  get passed() { return clamp((this.q - NOSE) / (END - NOSE)); }
  // how strong the line is: it is there with the first picture and leaves with the last
  get bright() { return this.q <= 0 || this.q >= END ? 0 : 1; }
}
