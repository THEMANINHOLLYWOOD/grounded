// The waves of a water, moved on the graphics card. Every wave of spectrum.js is turned on to the moment that is asked for
// and all of them are added up by a fast Fourier transform, a few dozen small pictures one after another: the squares
// of the sea lie side by side in one picture and go through it together. What comes out are two pictures with a layer for each
// square, which repeat for ever: `form` holds where the surface is drawn to (along the wind, up, across it: the crests of
// waves are pushed together and their troughs pulled apart) and, last, the foam; `slope` holds its slopes along and
// across the wind and the squares of those, so that where the picture is read small, what the slopes have lost on the way
// is still there as roughness (after Olano and Baker's LEAN mapping, 2010).
//
// Nothing is carried on from one frame to the next that could not be worked out again: the sea is counted in ticks, a
// frame lies between two of them, and the foam, which is there because of what broke seconds ago, has forgotten everything
// older than MEMORY. The same moment is therefore the same water, whether one got there by waiting or by a jump.
// Half floats are fine enough for all of it, and nothing else is asked of a phone.
//
// For a small machine there is the same water as a short loop (`kept`): every tick of it is worked out once, when it is first
// asked for, and stays on the card. From then on nothing is drawn for the waves at all; whoever reads them reads two ticks.
import * as THREE from 'three';
import { BEND_GLSL, breaksAt, whiteShare } from './spectrum.js';

const SCALE = 64;      // (the numbers in between are held so many times larger: the finest waves are too small for a half float)
const MEMORY = 5;      // seconds until the last of a breaker's foam is gone
const PLAIN = 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const HEAD = 'precision highp float; precision highp int; precision highp sampler2D;\n';
// A pass: a shader that is run for every point of a picture, laid over it by one large triangle.
export const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: PLAIN, fragmentShader: HEAD + fragmentShader, glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, toneMapped: false, fog: false });

// Every wave at the moment `time`, and what follows from it: how far it draws the surface aside, its slopes, and how those
// drawings aside change from place to place. Eight numbers to a wave, folded two by two (a real thing takes only half of a
// complex number, so two of them travel as one).
const TURN = (count) => `
  uniform sampler2D waves, paces; uniform float time, chop, sizes[ ${count} ]; uniform int n;
  layout(location = 0) out vec4 one; layout(location = 1) out vec4 two;
  vec2 i( vec2 a ) { return vec2( - a.y, a.x ); }
  void main() {
    ivec2 p = ivec2( gl_FragCoord.xy ); int s = p.x / n, a = p.x - s * n, b = p.y; if ( a >= n / 2 ) a -= n; if ( b >= n / 2 ) b -= n;
    vec4 w = texelFetch( waves, p, 0 ); float t = texelFetch( paces, p, 0 ).r * time, c = cos( t ), d = sin( t );
    vec2 h = ${SCALE}.0 * vec2( w.x * c + w.y * d + w.z * c - w.w * d, w.y * c - w.x * d + w.w * c + w.z * d ), k = 6.28318531 / sizes[ s ] * vec2( a, b );
    float l = max( length( k ), 1e-6 ); vec2 ih = i( h ); vec3 pinch = - chop / l * vec3( k.x * k.x, k.y * k.y, k.x * k.y );
    one = vec4( chop * k.x / l * ih + i( h ), chop * k.y / l * ih + i( pinch.z * h ) );
    two = vec4( k.x * ih + i( k.y * ih ), pinch.x * h + i( pinch.y * h ) );
  }`;
// One step of the transform along the rows or the columns (Stockham's order, four or two at a time).
const STEP = (by) => `
  uniform sampler2D from, also; uniform int n, span; uniform bool down;
  layout(location = 0) out vec4 one; layout(location = 1) out vec4 two;
  vec4 turned( vec4 v, vec2 w ) { return vec4( v.x * w.x - v.y * w.y, v.x * w.y + v.y * w.x, v.z * w.x - v.w * w.y, v.z * w.y + v.w * w.x ); }
  void main() {
    ivec2 p = ivec2( gl_FragCoord.xy ); int tile = down ? 0 : ( p.x / n ) * n, i = down ? p.y : p.x - tile, m = span / ${by}, at = ( i / span ) * m + i % m, far = n / ${by};
    float a = 6.28318531 * float( i % span ) / float( span ); one = two = vec4( 0.0 );
    for ( int j = 0; j < ${by}; j ++ ) {
      ivec2 q = down ? ivec2( p.x, at + j * far ) : ivec2( tile + at + j * far, p.y ); vec2 w = vec2( cos( a * float( j ) ), sin( a * float( j ) ) );
      one += turned( texelFetch( from, q, 0 ), w ); two += turned( texelFetch( also, q, 0 ), w );
    }
  }`;
// The foam, a beat (a tenth of a second) on: what there was, thinner, and new where the surface folds over itself.
const FOAM = (count) => `
  uniform sampler2D one, two, before; uniform float breaks[ ${count} ], fresh, beat; uniform int n;
  layout(location = 0) out vec4 foam;
  void main() {
    ivec2 p = ivec2( gl_FragCoord.xy ); float x = texelFetch( one, p, 0 ).w / ${SCALE}.0; vec2 y = texelFetch( two, p, 0 ).zw / ${SCALE}.0;
    float folded = ( 1.0 + y.x ) * ( 1.0 + y.y ) - x * x, was = fresh > 0.5 ? 0.0 : texelFetch( before, p, 0 ).r;
    foam = vec4( max( was - beat * ( 0.16 + 0.25 * was ), clamp( ( breaks[ p.x / n ] - folded ) * 2.6, 0.0, 1.6 ) ), 0.0, 0.0, 1.0 );
  }`;
// The moment between two ticks, as whoever draws the water reads it.
const LAY = `
  uniform sampler2D one0, two0, one1, two1, foam0, foam1; uniform float between, foamed; uniform int layer, n;
  layout(location = 0) out vec4 made; uniform int which;
  void main() {
    ivec2 p = ivec2( gl_FragCoord.xy ) + ivec2( layer * n, 0 );
    vec4 a = mix( texelFetch( one0, p, 0 ), texelFetch( one1, p, 0 ), between ) / ${SCALE}.0, b = mix( texelFetch( two0, p, 0 ), texelFetch( two1, p, 0 ), between ) / ${SCALE}.0;
    // (the slopes of the surface as it is drawn, not as it lay before it was pushed together)
    vec2 g = 1.0 + b.zw; float folded = max( g.x * g.y - a.w * a.w, 0.3 ); vec2 s = clamp( vec2( g.y * b.x - a.w * b.y, g.x * b.y - a.w * b.x ) / folded, - 1.4, 1.4 );
    vec4 form = vec4( a.xyz, mix( texelFetch( foam0, p, 0 ).r, texelFetch( foam1, p, 0 ).r, foamed ) ); vec4 slope = vec4( s, s * s );
    made = which == 0 ? form : slope;
  }`;

export const CORNERS = new THREE.BufferGeometry(); CORNERS.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

const HAIR = 1e-6; // of a tick: a moment that is one but for the rounding of a clock is one, or two pictures in a row have to work out waves
export class Waves {
  // `sea`: from squares() (spectrum.js). `ticks`: how many a second. `chop`: how far crests are pushed together (0: a sum of
  // plain sines; 1: as a wave is; a little over that shows it better). `foam`: how much more or less of it than the wind makes;
  // `foams`: how many times a second it moves on. `kept`: the sea's whole loop is kept (a loop of 8 seconds, 8 ticks a second and
  // 64 by 64 waves in two squares is 11 MB).
  constructor(sea, { ticks = 30, chop = 1.15, foam = 1, foams = 10, sharp = 4, kept = false } = {}) {
    const { n, list } = sea, count = list.length, wide = n * count; Object.assign(this, { n, count, ticks, chop, sea, loop: sea.loop, beats: foams, kept: kept ? sea.loop * ticks : 0, whole: false });
    this.each = ticks / foams; if (!Number.isInteger(this.each) || sea.loop * ticks % 2) throw new Error('the ticks have to be a multiple of the foam\'s, and an even number of them has to fill the loop');
    const waves = new Float32Array(wide * n * 4), paces = new Float32Array(wide * n);
    list.forEach((s, j) => { for (let y = 0; y < n; y++) { waves.set(s.waves.subarray(y * n * 4, (y + 1) * n * 4), (y * wide + j * n) * 4); paces.set(s.paces.subarray(y * n, (y + 1) * n), y * wide + j * n); } });
    const given = (data, format) => { const t = new THREE.DataTexture(data, wide, n, format, THREE.FloatType); t.needsUpdate = true; return t; };
    this.given = [given(waves, THREE.RGBAFormat), given(paces, THREE.RedFormat)];
    const exact = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };
    this.work = [0, 1].map(() => new THREE.WebGLRenderTarget(wide, n, { ...exact, count: 2 }));
    this.states = [0, 1, 2].map(() => ({ at: -1, to: new THREE.WebGLRenderTarget(wide, n, { ...exact, count: 2 }) })); // (two ticks, and one to spare for the foam)
    this.foams = [0, 1].map(() => ({ at: -1, to: new THREE.WebGLRenderTarget(wide, n, exact) }));
    // (one picture for the shape and one for the slopes: three.js r170 does not fasten two at once to a layered target)
    this.outs = [0, 1].map(() => new THREE.WebGLArrayRenderTarget(n, n, count * Math.max(1, this.kept), { type: THREE.HalfFloatType, depthBuffer: false })); const out = { textures: this.outs.map((o) => o.texture) };
    for (const t of out.textures) Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: sharp });

    const sizes = list.map((s) => s.L), N = { value: n }, share = whiteShare(sea.sea.wind) * foam;
    // (each square breaks by itself, and hardly any of it is ripples too small to: what is white is shared out among the rest)
    const breaks = list.map((s, j) => (s.pinch > 0 && s.L > 12 ? breaksAt(share * (j ? 0.4 : 0.6), s.pinch, chop) : -9));
    this.turn = pass({ waves: { value: this.given[0] }, paces: { value: this.given[1] }, time: { value: 0 }, chop: { value: chop }, sizes: { value: sizes }, n: N }, TURN(count));
    this.steps = []; for (const down of [false, true]) for (let span = 1; span < n;) { const by = n / span >= 4 ? 4 : 2; span *= by; this.steps.push({ by, span, down }); }
    this.by = Object.fromEntries([...new Set(this.steps.map((s) => s.by))].map((by) => [by, pass({ from: { value: null }, also: { value: null }, n: N, span: { value: 1 }, down: { value: false } }, STEP(by))]));
    this.froth = pass({ one: { value: null }, two: { value: null }, before: { value: null }, breaks: { value: breaks }, fresh: { value: 1 }, beat: { value: 1 / foams }, n: N }, FOAM(count));
    this.lay = pass({ one0: { value: null }, two0: { value: null }, one1: { value: null }, two1: { value: null }, foam0: { value: null }, foam1: { value: null }, between: { value: 0 }, foamed: { value: 0 }, layer: { value: 0 }, which: { value: 0 }, n: N }, LAY);
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.quad = new THREE.Mesh(CORNERS, this.turn); this.quad.frustumCulled = false; this.scene.add(this.quad); this.eye = new THREE.Camera();
    this.passes = 0; this.now = -1; this.materials = [this.turn, ...Object.values(this.by), this.froth, this.lay];
    // what a shader needs to read them (WAVES_GLSL)
    this.uniforms = { waveForm: { value: out.textures[0] }, waveSlope: { value: out.textures[1] }, waveSizes: { value: sizes }, waveRest: { value: new THREE.Vector2(...sea.rest) }, waveTicks: { value: new THREE.Vector3() } };
    // (the ripples of a kept loop, `waveRippleAt`: no more of them than fits into what is missing below its finest waves. How much of the square of the slopes they bring, and how strong they are drawn)
    if (kept) { const { lean } = list.at(-1), much = Math.min(1, 0.7 * sea.rest[0] / lean[0], 0.7 * sea.rest[1] / lean[1]); this.uniforms.waveFiner = { value: new THREE.Vector3(much * lean[0], much * lean[1], Math.sqrt(much)) }; }
  }
  // Starts the making of its shaders, without waiting for them (they are asked for by the first update).
  begin(renderer) { const was = renderer.getRenderTarget(); try { renderer.setRenderTarget(this.work[0]); for (const m of this.materials) { this.quad.material = m; renderer.compile(this.scene, this.eye); } } finally { renderer.setRenderTarget(was); } }
  // The graphics card has forgotten everything: the next update works it all out again.
  forget() { for (const s of [...this.states, ...this.foams]) s.at = -1; this.now = -1; this.whole = false; }
  #draw(renderer, material, target, layer = 0) { this.quad.material = material; renderer.setRenderTarget(target, layer); renderer.render(this.scene, this.eye); this.passes++; }
  // The state of all waves at a tick, in whichever of the three pictures may be given up for it.
  #state(renderer, tick, spare = null) {
    const has = this.states.find((s) => s.at === tick); if (has) return has;
    const { states, work } = this, [free] = states.filter((s) => s !== spare).sort((a, b) => (a.used ?? 0) - (b.used ?? 0)); let from = null;
    this.turn.uniforms.time.value = tick / this.ticks; this.#draw(renderer, this.turn, work[0]); from = work[0];
    this.steps.forEach(({ by, span, down }, k) => {
      const m = this.by[by], to = k === this.steps.length - 1 ? free.to : from === work[0] ? work[1] : work[0];
      m.uniforms.from.value = from.textures[0]; m.uniforms.also.value = from.textures[1]; m.uniforms.span.value = span; m.uniforms.down.value = down; m.uniformsNeedUpdate = true;
      this.#draw(renderer, m, to); from = to;
    });
    free.at = tick; return free;
  }
  #foam(renderer, tick) {
    const { foams } = this, has = foams.find((f) => f.at === tick); if (has) return has;
    const all = this.loop * this.beats, back = (tick - 1 + all) % all, prior = foams.find((f) => f.at === back);
    // (after a jump: from nothing, as many steps as there is anything to remember)
    let last = prior ?? null; if (!last) { foams[0].at = foams[1].at = -1; }
    for (let k = last ? 0 : Math.round(MEMORY * this.beats); k >= 0; k--) {
      const at = (tick - k + all) % all, s = this.#state(renderer, at * this.each), to = foams[0] === last ? foams[1] : foams[0], u = this.froth.uniforms;
      s.used = ++this.uses; u.one.value = s.to.textures[0]; u.two.value = s.to.textures[1]; u.before.value = last?.to.texture ?? null; u.fresh.value = last ? 0 : 1;
      this.#draw(renderer, this.froth, to.to); to.at = at; last = to;
    }
    return last;
  }
  uses = 0;
  // One moment of it laid out for whoever reads it, from the layer `first` on.
  #lay(renderer, t, first, last) {
    const all = this.loop * this.ticks, f = t * this.ticks + HAIR, k = Math.floor(f) % all, g = t * this.beats + HAIR, j = Math.floor(g), foams = this.loop * this.beats, step = Math.max(1, this.kept);
    // (what is white now broke a moment ago: the foam runs a beat behind, or it would have to be known ahead)
    const older = this.#foam(renderer, (j - 1 + foams) % foams), newer = this.#foam(renderer, j % foams);
    const a = this.#state(renderer, k); a.used = ++this.uses; const b = this.#state(renderer, (k + 1) % all, a); b.used = ++this.uses;
    const u = this.lay.uniforms; u.one0.value = a.to.textures[0]; u.two0.value = a.to.textures[1]; u.one1.value = b.to.textures[0]; u.two1.value = b.to.textures[1]; u.between.value = f - Math.floor(f);
    u.foam0.value = older.to.texture; u.foam1.value = newer.to.texture; u.foamed.value = g - j;
    for (let which = 0; which < 2; which++) for (let layer = 0; layer < this.count; layer++) { u.layer.value = layer; u.which.value = which; this.lay.uniformsNeedUpdate = true; this.outs[which].texture.generateMipmaps = last && layer === this.count - 1; this.#draw(renderer, this.lay, this.outs[which], first + layer * step); }
  }
  // The water of the moment `t` (seconds, any number of them).
  update(renderer, t) {
    t = ((t % this.loop) + this.loop) % this.loop; if (t === this.now) return; this.now = t; this.passes = 0;
    if (this.kept) { const f = t * this.ticks + HAIR, k = Math.floor(f); this.uniforms.waveTicks.value.set(k % this.kept, (k + 1) % this.kept, f - k); if (this.whole) return; }
    const target = renderer.getRenderTarget(), auto = renderer.autoClear, shadows = renderer.shadowMap.autoUpdate; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
    try {
      if (!this.kept) this.#lay(renderer, t, 0, true);
      else { for (let k = 0; k < this.kept; k++) this.#lay(renderer, k / this.ticks, k, k === this.kept - 1); this.whole = true; for (const w of this.#workshop()) w.dispose(); } // (what it was worked out with is not needed again)
    } finally { renderer.setRenderTarget(target); renderer.autoClear = auto; renderer.shadowMap.autoUpdate = shadows; }
  }
  #workshop() { return [...this.given, ...this.work, ...this.states.map((s) => s.to), ...this.foams.map((f) => f.to)]; }
  dispose() {
    for (const t of [...this.#workshop(), ...this.outs]) t.dispose();
    for (const m of this.materials) m.dispose();
  }
}

// To read the waves in a shader: `at` is a place on the water at rest, in the wind's frame, `j` a square of the sea.
export const WAVES_GLSL = ({ count, kept }) => `
  uniform highp sampler2DArray waveForm, waveSlope; uniform float waveSizes[ ${count} ]; uniform vec2 waveRest; uniform vec3 waveTicks;
  ${BEND_GLSL}
  vec2 wavePlace( vec2 at, int j ) { return ( j > 0 ? at + waveBend( at, waveSizes[ j ] ) : at ) / waveSizes[ j ]; }
  ${[['vec4 waveFormAt( vec2 at, int j, float lod )', (z) => `textureLod( waveForm, vec3( at, ${z} ), lod )`], ['vec4 waveSlopeAt( vec2 at, int j )', (z) => `texture( waveSlope, vec3( at, ${z} ) )`], ['float waveFoamAt( vec2 at, int j )', (z) => `texture( waveForm, vec3( at, ${z} ) ).a`]]
    .map(([head, read]) => `${head} { at = wavePlace( at, j ); return ${kept ? `mix( ${read(`float( j * ${kept} ) + waveTicks.x`)}, ${read(`float( j * ${kept} ) + waveTicks.y`)}, waveTicks.z )` : read('float( j )')}; }`).join('\n  ')}
  ${kept ? `// the finest square once more, at a ninth of its size and three times as fast, which is just how waves run that are a ninth as long
  uniform vec3 waveFiner; vec4 waveRippleAt( vec2 at ) { at = wavePlace( at * 9.0, ${count - 1} ); float f = 3.0 * ( waveTicks.x + waveTicks.z ), k = floor( f ); return mix( texture( waveSlope, vec3( at, ${(count - 1) * kept}.0 + mod( k, ${kept}.0 ) ) ), texture( waveSlope, vec3( at, ${(count - 1) * kept}.0 + mod( k + 1.0, ${kept}.0 ) ) ), f - k ); }` : ''}
`;
