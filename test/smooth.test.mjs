// What must not hold a picture up: nothing is drawn before its shader is there, and only what has come goes to the graphics card.
//   node test/smooth.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three/build/three.module.min.js';
import relief from '../relief.js';
import fleet from '../fleet.js';

// the mountains' squares: one texture with room for all of them. It starts with a single empty layer, not with ten megabytes of nothing
for (const coarse of [true, false]) { const R = relief({ THREE, G: { group: new THREE.Group() }, coarse }), t = R.U.tTile.value; assert.ok(t.image.depth >= 44); assert.ok(t.layerUpdates.size >= 1 && t.layerUpdates.size <= 2, `${t.layerUpdates.size || 'all ' + t.image.depth} layers at the start`); }

// ships, trains, buses: out of sight until their first frame says otherwise (a thing that is seen without its shader makes everything wait for it)
{ const group = new THREE.Group(), F = fleet({ THREE, G: { group }, scene: new THREE.Scene(), group, coarse: true, worker: false }), seen = []; group.traverse((o) => { if (o !== group && (o.isMesh || o.isLine || o.isPoints) && o.visible) seen.push(o.material.type + ' ' + o.renderOrder); }); for (const m of F.meshes) if (m.visible) seen.push(m.material.type); assert.deepEqual(seen, [], 'seen before their time'); }

// see-through and seen from both sides: three.js draws such a thing twice, with two shaders, unless it is told not to. The planes are ten thousand
{ const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8'); for (const [, o] of page.matchAll(/new THREE\.Mesh(?:Basic|Standard|Physical|Lambert)Material\(\{([^{}]*)\}\)/g)) if (/side: THREE\.DoubleSide/.test(o) && /transparent: true/.test(o)) assert.ok(/forceSinglePass: true/.test(o), 'drawn twice: ' + o); }
console.log('smooth: all good');
