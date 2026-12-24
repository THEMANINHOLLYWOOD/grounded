// The picture's pace (render.js): lighter when frames come late, back up when they do not, and never for one slow moment.
//   node test/pace.test.mjs
import * as THREE from '../vendor/three/build/three.module.min.js';
import { Finish } from '../render.js';

let bad = 0; const ok = (name, yes, more = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${name}${more ? '  ' + more : ''}`); };
const gl = { getExtension: () => ({}) }, make = (o = {}) => { const f = new Finish(THREE, { getContext: () => gl, getPixelRatio: () => 2 }, { level: 3, share: true, ...o }), go = f.go.bind(f), ks = []; f.go = (i) => { go(i); ks.push(f.k); }; return { f, ks }; };
const run = (f, n, ms, calm = 0, up = true) => { for (let i = 0; i < n; i++) { f.calm = calm; f.tick((typeof ms === 'function' ? ms(i) : ms) / 1000, up); } };

{ const { f } = make({ start: 1 }); ok('a page starts a step down, so that it opens smoothly', f.k === 0.85 && f.level === 3 && Math.abs(f.dots - 1.7) < 1e-9);
  run(f, 1500, 16.7); ok('while the map moves, it stays there', f.pace.i === 1); run(f, 500, 16.7, 100); ok('at rest, and in time: the whole resolution', f.pace.i === 0 && f.k === 1); }
{ const { f } = make({ start: 1 }); run(f, 1500, 16.7, 100, false); ok('while something plays (the opening, the first flight) it does not try for more, even at rest', f.pace.i === 1); run(f, 300, 16.7, 100); ok('nor right after it', f.pace.i === 1); run(f, 200, 16.7, 100); ok('but some seconds later', f.pace.i === 0); }
{ const { f } = make(), cost = () => (f.k === 1 ? 24 : 16.7); run(f, 900, cost, 100, false); ok('and it still gets lighter meanwhile, should frames come late', f.pace.i === 1 && f.pace.up === 0); }
{ const { f } = make({ start: 3 }); ok('it can open as light as it had to be the last time', f.level === 0 && f.k === 0.7); run(f, 400, 16.7); ok('and stays so while the map moves', f.pace.i === 3); run(f, 4000, 16.7, 100); ok('at rest, on a screen that can: back to all of it', f.pace.i === 0 && f.k === 1 && f.level === 3); }
{ const { f, ks } = make(), cost = () => (f.k === 1 ? 24 : 16.7); run(f, 900, cost, 0); ok('late frames: a step down, and it stays', f.pace.i === 1 && f.level === 3, ks.join());
  run(f, 2800, cost, 100); ok('it tries the whole resolution again twice, no more', f.pace.i === 1 && f.pace.up === 2 && ks.filter((k) => k === 1).length === 2, ks.join()); }
{ const { f, ks } = make(), cost = () => (f.level ? 40 * f.k * f.k : 14); run(f, 60, cost); ok('very late frames: two steps at once, within some 60 frames', ks.join() === '0.7', ks.join());
  run(f, 200, cost); ok('and if that is not enough, no effects', f.level === 0 && f.k === 0.7 && Math.abs(f.dots - 1.4) < 1e-9); }
{ const { f } = make(); run(f, 3000, 26); ok('what does not help is taken back: it is not the picture that is slow', f.pace.i === 0 && f.level === 3 && f.k === 1 && f.pace.locked); }
{ const { f, ks } = make(); run(f, 3000, (i) => (i % 30 < 4 ? 120 : 16.7)); ok('a few long frames alone change nothing', !ks.length && f.pace.i === 0); }
{ const { f, ks } = make(); run(f, 3000, 20); ok('a 50 Hz screen keeps the whole picture', f.pace.i === 0 && f.k === 1, ks.join()); }
{ const { f } = make({ share: false }), cost = () => 12 + f.level * 5; run(f, 600, cost); ok('a screen without dots to spare: the effects go one by one', f.level === 1 && f.k === 1, `level ${f.level}`); }
{ const { f } = make({ level: 0 }); run(f, 600, 40); ok('a still picture never changes', f.level === 0 && f.steps.length === 1); }
console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
