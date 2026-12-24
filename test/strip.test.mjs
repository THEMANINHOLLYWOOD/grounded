// The timeline under a finger (strip.js), without a screen: the line slides under its mark, the live mark can be pulled back in time while the
// line stays where it is, nothing goes past now, and letting go settles on the moment that is shown.
//   node test/strip.test.mjs
import assert from 'node:assert/strict'; const ok = (m) => console.log('ok  ' + m);
globalThis.devicePixelRatio = 2; let clock = 0; Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
const strip = (await import('../strip.js')).default, W = 238, NOW = 1798000000;
const ink = () => new Proxy({ measureText: (s) => ({ width: String(s).length * 5 }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true }); globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} };
function bench() {
  const L = {}, el = { clientWidth: W, clientHeight: 56, style: {}, getBoundingClientRect: () => ({ left: 52 }), setPointerCapture() {}, setAttribute() {}, addEventListener: (k, f) => (L[k] = L[k] || []).push(f) }, none = { add() {}, remove() {} };
  globalThis.document = { body: { classList: none } }; const B = { t: NOW, log: [], live: true };
  B.S = strip({ el, canvas: { getContext: ink }, read: { style: {}, classList: none }, coarse: true, A: { busy: () => false, now: () => NOW, moment: () => B.t, live: () => B.live, level: () => 0.5, recorded: () => [], bands: () => [], events: () => [], off: () => 0, clock: () => '', say: () => '', key: () => '',
    drag: (t) => { if (NOW - t < 20) return; B.t = t; B.live = false; }, settle: (t) => { B.log.push('settle'); if (NOW - t < 20) { B.t = NOW; B.live = true; } else B.t = t; }, tap: (t) => B.log.push(['tap', Math.round(t - NOW)]), event() {} } });
  B.fire = (k, x) => { for (const f of L[k] || []) f({ type: k, pointerId: 1, pointerType: 'touch', button: 0, clientX: 52 + x, clientY: 800 }); }; B.wait = (ms) => { for (let i = 0; i < ms; i += 16) { clock += 16; B.S.frame(0.016); } };
  B.drag = (a, b, ms = 320, each) => { B.fire('pointerdown', a); B.go(a, b, ms, each); }; B.go = (a, b, ms = 320, each) => { const n = Math.round(ms / 16); for (let i = 1; i <= n; i++) { clock += 16; B.fire('pointermove', a + (b - a) * i / n); B.S.frame(0.016); if (each) each(a + (b - a) * i / n); } }; B.wait(400); return B;
}
const hour = 3600 / 15; // seconds to a dot at rest on a phone

{ const B = bench(), head = B.S.xOf(NOW); assert.ok(Math.abs(head - W * 0.86) < 0.5, 'live, the mark rests near the right end'); B.drag(40, 140); B.wait(200); B.fire('pointerup', 140); B.wait(1500); assert.ok(!B.live && Math.abs((NOW - B.t) / hour - 100) < 6, `the line pulled 100 to the right: ${(NOW - B.t) / hour} back`); assert.ok(Math.abs(B.S.xOf(B.t) - W / 2) < 1, 'in the past it stands in the middle'); ok('the line slides under its mark'); }

{ const B = bench(), mark = B.S.xOf(NOW), noon = NOW - 9 * 3600, at = B.S.xOf(noon); B.drag(mark, mark - 90, 320, () => assert.ok(Math.abs(B.S.xOf(noon) - at) < 0.6, 'the line stays where it is')); B.wait(250); assert.ok(Math.abs(B.S.xOf(B.t) - (mark - 90)) < 1.5, 'the mark is under the finger'); assert.ok(!B.live && Math.abs((NOW - B.t) / hour - 90) < 1.5, 'and shows the moment there');
  B.fire('pointerup', mark - 90); const t = B.t; B.wait(1500); assert.ok(Math.abs(B.t - t) < hour, 'letting go keeps that moment'); assert.deepEqual(B.log, ['settle']); assert.ok(Math.abs(B.S.xOf(B.t) - W / 2) < 1, 'and it glides to the middle');
  B.drag(W / 2, W / 2 - 40); B.wait(250); assert.ok(Math.abs((B.t - t) / hour - 40) < 2, 'there it is the line that is dragged'); B.fire('pointerup', W / 2 - 40); B.wait(800); ok('the live mark is pulled back in time'); }

{ const B = bench(), mark = B.S.xOf(NOW); B.drag(100, 20); B.wait(300); B.fire('pointerup', 20); B.wait(900); assert.ok(B.live && B.t === NOW, 'there is nothing after now'); B.drag(mark, mark - 80); B.go(mark - 80, mark + 20); B.wait(100); B.fire('pointerup', mark + 20); B.wait(1500); assert.ok(B.live && B.t === NOW, 'pushed back to the end it is live again'); assert.ok(Math.abs(B.S.xOf(NOW) - mark) < 1, 'where it was');
  const C = bench(), m = C.S.xOf(NOW); C.drag(m, m + 40); C.wait(200); C.fire('pointerup', m + 40); C.wait(1200); assert.ok(!C.live && Math.abs((NOW - C.t) / hour - 40) < 6, 'pushed to the right it takes the line along'); C.fire('pointerdown', 60); C.fire('pointerup', 60); assert.equal(C.log.at(-1)[0], 'tap'); ok('nothing after now, and back to live'); }
console.log('strip: all good');
