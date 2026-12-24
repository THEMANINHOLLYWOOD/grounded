// The map under your fingers (hands.js), without a screen: what is touched stays under the finger at any tilt and turn, a push glides to
// rest, a pinch does not turn the map by accident, two fingers side by side tilt it, the world stands upright, and taps do what they should.
//   node test/hands.test.mjs
import assert from 'node:assert/strict'; import hands from '../hands.js';
const ok = (m) => console.log('ok  ' + m), near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} is not ${b}`);
const W = 390, H = 844, PX = 36;
function bench(view = {}, o = {}) {
  const L = {}, V = { x: 3, z: -8, zoom: 900, yaw: 0, el: 0.86, px: PX, w: W, h: H, min: 0.08, max: 2e4, low: 0.27, high: 1.45, ...view }; let t = 1000, n = 1; const down = new Map();
  const B = { V, set: { on: true, flying: false, calm: false, ...o }, log: [],
    H: hands({ el: { addEventListener: (k, f) => (L[k] = L[k] || []).push(f) }, read: () => ({ ...V }), write: (v) => Object.assign(V, v), on: () => B.set.on, flying: () => B.set.flying, calm: () => B.set.calm }),
    ground(x, y) { const a = (x - W / 2) / (V.px * V.zoom), b = (H / 2 - y) / Math.sin(V.el) / (V.px * V.zoom), c = Math.cos(V.yaw), s = Math.sin(V.yaw); return [V.x + a * c - b * s, V.z - a * s - b * c]; },
    screen([x, z]) { const dx = x - V.x, dz = z - V.z, c = Math.cos(V.yaw), s = Math.sin(V.yaw), k = V.px * V.zoom; return [W / 2 + (dx * c - dz * s) * k, H / 2 + (dx * s + dz * c) * Math.sin(V.el) * k]; },
    fire(k, id, x, y, more) { for (const f of L[k]) f({ type: k, pointerId: id, pointerType: B.kind || 'touch', button: 0, isPrimary: k !== 'pointerdown' || !down.size, clientX: x, clientY: y, timeStamp: t, ...more }); },
    down(x, y) { const id = n++; this.fire('pointerdown', id, x, y); down.set(id, [x, y]); return id; }, up(id, at) { const [x, y] = at || down.get(id); this.fire('pointerup', id, x, y); down.delete(id); }, lost(id) { this.fire('pointercancel', id, ...down.get(id)); down.delete(id); }, gone(id) { down.delete(id); },
    wait(ms, each) { for (let i = 0; i < ms; i += 16) { t += 16; this.H.step(0.016); if (each) each(i); } },
    // fingers go to their places in even steps, each step seen by the page as one frame
    go(to, ms = 160, each) { const from = Object.fromEntries(Object.keys(to).map((id) => [id, down.get(+id)])), k = Math.max(1, Math.round(ms / 16)); for (let i = 1; i <= k; i++) { t += 16; for (const id in to) { const p = from[id].map((q, j) => q + (to[id][j] - q) * i / k); down.set(+id, p); this.fire('pointermove', +id, ...p); } this.H.step(0.016); if (each) each(i, down); } },
    tap(x, y) { const id = this.down(x, y); t += 60; this.H.step(0.016); this.up(id); this.H.step(0.016); } };
  return B;
}
const same = (B, g, p, e, m) => { const q = B.screen(g); assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < e, `${m}: ${q.map((v) => v.toFixed(3))} is not ${p}`); };

for (const [el, yaw, zoom] of [[0.86, 0, 0.3], [0.86, 0, 900], [0.3, 1.9, 40], [1.4, -2.6, 9000]]) {
  const B = bench({ el, yaw, zoom }), a = B.down(300, 700), g = B.ground(300, 700); B.go({ [a]: [90, 260] }, 300, (i, d) => same(B, g, d.get(a), 0.01, 'one finger'));
  assert.equal(B.V.zoom, zoom); assert.equal(B.V.yaw, yaw); assert.equal(B.V.el, el);
} ok('one finger: the ground stays under it at every tilt, turn and zoom');

{ const B = bench(), a = B.down(300, 600), g = B.ground(300, 600); B.go({ [a]: [300, 440] }, 160); B.up(a); const at = B.screen(g)[1]; let last = at, steps = []; B.wait(2500, () => { const y = B.screen(g)[1]; steps.push(last - y); last = y; });
  near(at - last, 1000 * 0.325, 25, 'a push of 1000 dots a second goes on for a third of a second'); assert.ok(steps.every((s, i) => s >= 0 && (!i || s <= steps[i - 1] + 1e-6)), 'ever slower, never back'); const x = B.V.x, z = B.V.z; B.wait(500); assert.deepEqual([B.V.x, B.V.z], [x, z], 'and comes to rest');
  near(steps[0] / 16, 1, 0.12, 'as fast as the finger was');
  const C = bench(), b = C.down(300, 600); C.go({ [b]: [300, 440] }, 160); C.wait(120); C.up(b); const z1 = C.V.z; C.wait(500); assert.equal(C.V.z, z1, 'a finger that has come to rest leaves it at rest');
  const D = bench({}, { calm: true }), c = D.down(300, 600); D.go({ [c]: [300, 440] }, 160); D.up(c); const z2 = D.V.z; D.wait(500); assert.equal(D.V.z, z2, 'less movement asked for: no gliding');
  const E = bench(), d = E.down(300, 600), h = E.ground(300, 600); E.go({ [d]: [280, 560] }, 48); E.up(d, [270, 540]); same(E, h, [270, 540], 0.01, 'nothing is lost between the last frame and letting go'); ok('a push glides on, slows down and rests'); }

for (const [el, yaw] of [[0.86, 0], [0.4, 0.9]]) { const B = bench({ el, yaw, zoom: 50 }), a = B.down(170, 400), b = B.down(230, 440); B.go({ [a]: [160, 393], [b]: [240, 447] }, 48); const p = B.V.zoom, A = B.ground(160, 393), C = B.ground(240, 447);
  B.go({ [a]: [70, 330], [b]: [330, 505.5] }, 300, (i, d) => { same(B, A, d.get(a), 0.05, 'first finger'); same(B, C, d.get(b), 0.05, 'second finger'); }); near(B.V.zoom / p, 260 / 80, 0.01, 'as much closer as the fingers went apart'); near(B.V.yaw, yaw, 1e-9, 'not turned'); near(B.V.el, el, 1e-9, 'not tilted'); }
{ const B = bench({ zoom: 50 }), a = B.down(120, 420), b = B.down(260, 420); B.go({ [a]: [110, 432], [b]: [270, 408] }, 100); B.go({ [a]: [100, 440], [b]: [285, 412] }, 100); assert.equal(B.V.yaw, 0, 'a hand that turns a little does not turn the map');
  B.go({ [a]: [130, 520], [b]: [250, 330] }, 200); assert.ok(Math.abs(B.V.yaw) > 0.3, 'one that turns does'); const A = B.ground(130, 520), C = B.ground(250, 330); B.go({ [a]: [205, 530], [b]: [175, 310] }, 200, (i, d) => { same(B, A, d.get(a), 0.05, 'turning, first finger'); same(B, C, d.get(b), 0.05, 'turning, second finger'); }); ok('two fingers: both keep their ground, pinching, moving and turning'); }

{ const B = bench(), a = B.down(120, 500), b = B.down(270, 510), was = { ...B.V }; B.go({ [a]: [121, 380], [b]: [272, 388] }, 250); assert.ok(B.V.el < was.el - 0.35, 'both up: seen from lower'); for (const k of ['x', 'z', 'zoom', 'yaw']) assert.equal(B.V[k], was[k], k + ' is left alone');
  B.go({ [a]: [121, 20], [b]: [272, 28] }, 300); assert.equal(B.V.el, B.V.low); B.go({ [a]: [121, 800], [b]: [272, 808] }, 300); assert.equal(B.V.el, B.V.high, 'as far as it may go'); ok('two fingers side by side, up or down: tilted'); }

{ const B = bench({ zoom: 0.3 }), a = B.down(100, 420), b = B.down(290, 420); B.go({ [a]: [195, 520], [b]: [195, 320] }, 300); assert.ok(Math.abs(B.V.yaw) < 1e-6, 'the world does not turn');
  const pinch = (Q, from, to, twist = 0) => { const c = Q.down(195 - from, 420), d = Q.down(195 + from, 420); Q.go({ [c]: [195 - from * Math.cos(twist), 420 + from * Math.sin(twist)], [d]: [195 + from * Math.cos(twist), 420 - from * Math.sin(twist)] }, twist ? 320 : 16); Q.go({ [c]: [195 - to * Math.cos(twist), 420 + to * Math.sin(twist)], [d]: [195 + to * Math.cos(twist), 420 - to * Math.sin(twist)] }, 400); Q.up(c); Q.up(d); Q.wait(1500); };
  const C = bench({ zoom: 60, el: 1.4 }); pinch(C, 120, 110, 1.3); const y = C.V.yaw; assert.ok(Math.abs(y) > 0.9, 'turned by hand'); C.wait(500); assert.equal(C.V.yaw, y, 'a street stays as it was turned'); pinch(C, 160, 10); pinch(C, 160, 10); assert.ok(Math.log2(PX * C.V.zoom / 4) < 3, 'far out'); assert.equal(C.V.yaw, 0, 'and upright again');
  const D = bench({ zoom: 900, el: 1.4 }); pinch(D, 120, 120, 0.42); assert.equal(D.V.yaw, 0, 'almost north is north');
  const F = bench({ zoom: 0.2, yaw: 0.12, el: 0.72 }); pinch(F, 60, 90); assert.deepEqual([F.V.yaw, F.V.el], [0.12, 0.72], 'the view the page opens with is left as it is'); ok('the world stands upright, a street stays as you turned it'); }

{ const B = bench({ zoom: 700, yaw: 9, el: 0.4 }), { x, z } = B.V; B.H.north(0.86); let last = Math.abs(9 - 2 * Math.PI); B.wait(700, () => { const y = Math.abs(B.V.yaw); assert.ok(y <= last + 1e-9, 'the short way round'); last = y; }); assert.deepEqual([B.V.yaw, B.V.el, B.V.x, B.V.z, B.V.zoom], [0, 0.86, x, z, 700]); ok('back to north'); }

{ const B = bench({ zoom: 50 }), g = B.ground(100, 250); B.tap(100, 250); B.wait(100); assert.equal(B.V.zoom, 50); B.tap(104, 246); B.wait(500, () => { const q = B.screen(g); assert.ok(Math.hypot(q[0] - 100, q[1] - 250) < 7, 'around the place that was tapped'); }); near(B.V.zoom / 50, 2.2, 1e-6, 'twice is closer');
  B.tap(200, 400); B.wait(500); B.tap(200, 400); B.wait(500); near(B.V.zoom / 50, 2.2, 1e-6, 'two slow taps are two taps'); B.tap(60, 100); B.wait(60); B.tap(300, 700); B.wait(500); near(B.V.zoom / 50, 2.2, 1e-6, 'and so are taps at two places');
  B.tap(200, 700); assert.equal(B.H.caught, false, 'one tap is for what lies there'); B.wait(500); B.tap(200, 700); B.wait(60); const w = B.V.zoom; B.tap(200, 700); assert.equal(B.H.caught, true, 'the second of two is not'); B.wait(500); near(B.V.zoom / w, 2.2, 1e-6, 'again');
  const z = B.V.zoom, h = B.ground(200, 400); B.tap(200, 400); B.wait(60); const a = B.down(200, 400); B.go({ [a]: [203, 500] }, 200, () => same(B, h, [200, 400], 0.05, 'sliding')); assert.ok(B.V.zoom > z * 1.9 && B.V.zoom < z * 2.6, 'held on the second tap, down is closer'); const y = B.V.zoom; B.up(a); B.wait(300); assert.equal(B.V.zoom, y);
  const b = B.down(150, 400), c = B.down(250, 400); B.wait(50); B.up(b); B.wait(20); B.up(c); B.wait(500); near(B.V.zoom / y, 1 / 2.2, 1e-6, 'a tap with two fingers is a step back'); ok('taps: closer, slide, back'); }

{ const B = bench({ zoom: 50 }), a = B.down(170, 420), b = B.down(220, 420); B.go({ [a]: [100, 420], [b]: [290, 420] }, 120); const z = B.V.zoom; B.up(a); B.wait(16); B.up(b); B.wait(900); assert.ok(B.V.zoom > z * 1.15 && B.V.zoom < z * 2.2, 'a quick pinch goes on a little'); const y = B.V.zoom; B.wait(300); assert.equal(B.V.zoom, y); ok('a quick pinch comes to rest softly'); }

{ const B = bench({ zoom: 1.5e4 }), a = B.down(170, 420), b = B.down(220, 420); B.go({ [a]: [20, 420], [b]: [370, 420] }, 300); assert.equal(B.V.zoom, B.V.max); const x = B.V.x, z = B.V.z; B.go({ [a]: [5, 420], [b]: [385, 420] }, 60); near(B.V.x, x, 1e-9, 'at the end nothing slides'); near(B.V.z, z, 1e-9, 'at the end nothing slides'); B.go({ [a]: [20, 420], [b]: [370, 420] }, 60); assert.ok(B.V.zoom < B.V.max, 'and back works at once'); ok('the ends of the zoom'); }

{ const B = bench(), a = B.down(300, 600); B.set.on = false; const was = { ...B.V }; B.go({ [a]: [100, 300] }, 200); assert.deepEqual(B.V, was, 'a held plane: the map stays'); B.set.on = true; B.wait(32); assert.deepEqual(B.V, was, 'and does not jump afterwards'); const g = B.ground(100, 300); B.go({ [a]: [140, 340] }, 100, (i, d) => same(B, g, d.get(a), 0.01, 'then goes on'));
  B.up(a); B.wait(32); assert.equal(B.H.caught, false); const c = B.down(200, 400); assert.equal(B.H.caught, true, 'a touch that stops a gliding map opens nothing'); const x = B.V.x; B.wait(100); assert.equal(B.V.x, x); B.up(c); const d = B.down(200, 400); assert.equal(B.H.caught, false); B.go({ [d]: [100, 400] }, 100); B.up(d); B.wait(16); B.set.flying = true; B.wait(16); B.set.flying = false; const y = B.V.x; B.wait(200); assert.equal(B.V.x, y, 'the page’s own flight ends the gliding');
  const k = B.down(60, 300), g3 = B.ground(60, 300); B.fire('pointermove', k, 90, 330); const l = B.down(300, 500); same(B, g3, [90, 330], 0.01, 'what one finger did just before the second came'); B.lost(k); B.lost(l);
  const m = B.down(60, 300); B.gone(m); const g4 = B.ground(200, 600), r = B.down(200, 600); B.go({ [r]: [120, 480] }, 100, (i, q) => same(B, g4, q.get(r), 0.01, 'after a finger nobody heard of again')); B.lost(r);
  const e = B.down(200, 400), f = B.down(250, 460); B.lost(e); B.lost(f); const g2 = B.ground(80, 200), h = B.down(80, 200); B.go({ [h]: [120, 260] }, 100, (i, q) => same(B, g2, q.get(h), 0.01, 'after a gesture the system took away')); ok('a plane in the hand, a caught map, a flight of the page and lost fingers'); }
{ const B = bench({ el: 0.6, yaw: 0.4, zoom: 60 }); B.kind = 'mouse'; const a = B.down(120, 700), g = B.ground(120, 700); B.go({ [a]: [330, 420] }, 200, (i, d) => same(B, g, d.get(a), 0.01, 'the mouse')); B.up(a); const x = B.V.x; B.wait(600); assert.notEqual(B.V.x, x, 'it glides on'); assert.equal(B.H.last, -1e9, 'the mouse is not a finger');
  const z = B.V.zoom; for (let i = 0; i < 3; i++) { B.tap(200, 400); B.wait(60); } B.wait(500); assert.equal(B.V.zoom, z, 'two clicks are for the page, not for here');
  for (const more of [{ button: 2 }, { button: 1 }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) { const was = { ...B.V }; B.fire('pointerdown', 90, 200, 400, more); B.fire('pointermove', 90, 260, 460, more); B.wait(48); B.fire('pointerup', 90, 260, 460, more); B.wait(48); assert.deepEqual(B.V, was, 'turned with ' + Object.keys(more)[0] + ': not here'); }
  const b = B.down(300, 600); B.go({ [b]: [200, 600] }, 80); B.up(b); B.wait(32); const y = B.V.x; B.wait(16); assert.notEqual(B.V.x, y); B.H.still(); const w = B.V.x; B.wait(100); assert.equal(B.V.x, w, 'the wheel ends the gliding'); ok('the mouse: the ground stays under the pointer too, and its other buttons are left alone'); }
console.log('hands: all good');
