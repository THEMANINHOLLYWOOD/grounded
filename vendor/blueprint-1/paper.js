// The sheet that is drawn on: a cyanotype. Such a sheet was brushed with a wash that turns blue in the sun, so its blue is
// deep but never quite even, more so towards its edges, and one sees the fibres of the paper in it. The lines are where the
// light did not get to: the paper itself, not a colour laid upon it. Under everything lies a ruling in true decimetres and
// metres of what is drawn, which grows and shrinks with it and is felt more than seen.
import * as THREE from 'three';
import { TILE, tile } from './grain.js';

// The line that runs over the picture while a thing becomes its own drawing: `uFront` says which way of it is drawn already
// (a unit in the picture) and how far along that the line stands, in pixels.
export const FRONT = 'uniform vec3 uFront;\nbool drawn() { return dot( uFront.xy, gl_FragCoord.xy ) > uFront.z; }';
// The inks as they are written down by themselves (`lay`): how much there is of either, and how much of that is the second.
const FIRST = new THREE.Color(1, 0, 0), SECOND = new THREE.Color(1, 1, 0);
const EVERYWHERE = [1, 0, -1e9], NOWHERE = [-1e6, -1e6, -9e5, -9e5], ALL = [0, 0, 1e7, 1e7];

// in GLSL: the sheet at a point of the picture, and the same with so much of an ink on it. It reads uSize and uPix besides its own.
export const PAPER = `
uniform sampler2D uTile; // the fibres, and how thick the wash lies
uniform float uBare;     // 1 where there is no sheet at all: the ink alone, on black
uniform vec4 uRule;      // where nought of the ruling is in the picture, pixels; pixels to a metre; how strong it is
uniform vec4 uClear;     // [left, foot, right, top], pixels: where something is written over the drawing, whose lines step back there
float clear() { vec2 d = max( uClear.xy - gl_FragCoord.xy, gl_FragCoord.xy - uClear.zw ); return mix( 0.1, 1.0, smoothstep( 0.0, 5.0 * uPix, max( d.x, d.y ) ) ); }
uniform vec4 uGlass;     // [middle, half its size], pixels: a detail is drawn as if seen through a round glass, and ends at the edge of that; where it is longer than high its ends are round
float within() { float r = min( uGlass.z, uGlass.w ); vec2 q = abs( gl_FragCoord.xy - uGlass.xy ) - uGlass.zw + r; return 1.0 - smoothstep( - 0.6, 0.6, length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - r ); }
float grain() { return textureLod( uTile, gl_FragCoord.xy / uPix / 256.0, max( 0.0, log2( 2.0 / uPix ) ) ).r - 0.5; }
float ruled( vec2 d, float every ) { // metres from one line to the next
  float s = every * uRule.z; vec2 off = abs( fract( d / s + 0.5 ) - 0.5 ) * s; float h = max( 0.5, 0.3 * uPix );
  return ( 1.0 - smoothstep( h - 0.5, h + 0.5, min( off.x, off.y ) ) ) * ( 0.45 * smoothstep( 5.0, 15.0, s / uPix ) + 0.55 * smoothstep( 45.0, 150.0, s / uPix ) );
}
vec3 sheet() {
  vec2 at = gl_FragCoord.xy / uPix, c = gl_FragCoord.xy / uSize - 0.5; float wash = textureLod( uTile, at / 1700.0 + vec2( 0.23, 0.41 ), 0.0 ).g - 0.5, cloud = textureLod( uTile, at / 520.0 + 0.71, 0.0 ).g - 0.5;
  float rim = smoothstep( 0.2, 0.74, length( c * vec2( 1.0, 0.94 ) ) + 0.16 * wash + 0.05 * cloud );
  vec3 blue = mix( vec3( 0.049, 0.196, 0.384 ), vec3( 0.026, 0.122, 0.268 ), rim ) * ( 1.0 + 0.2 * wash + 0.09 * cloud + 0.1 * grain() );
  if ( uRule.w > 0.0 ) { vec2 d = gl_FragCoord.xy - uRule.xy; blue += vec3( 0.075, 0.105, 0.12 ) * uRule.w * max( ruled( d, 0.01 ), max( ruled( d, 0.1 ), ruled( d, 1.0 ) ) ); }
  return blue;
}
vec3 inked( vec3 ink, float much ) { return uBare > 0.5 ? ink * much : mix( sheet(), ink, clamp( much * ( 0.96 + 0.22 * grain() ), 0.0, 1.0 ) ); }`;

const HEAD = 'precision highp float; precision highp int; precision highp sampler2D;\n';
export class Paper {
  // It also keeps what all that is drawn on the sheet reads: how large the picture is, the inks, and the line that runs over it.
  constructor(from = tile()) {
    const map = (this.map = new THREE.DataTexture(from, TILE, TILE, THREE.RGFormat, THREE.UnsignedByteType)); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.generateMipmaps = true; map.unpackAlignment = 1; map.needsUpdate = true;
    this.uniforms = { uSize: { value: new THREE.Vector2(1, 1) }, uPix: { value: 1 }, uInk: { value: new THREE.Color(0.9, 0.95, 0.98) }, uMark: { value: new THREE.Color(1, 0.784, 0.227) }, uFront: { value: new THREE.Vector3(...EVERYWHERE) }, uTile: { value: map }, uRule: { value: new THREE.Vector4(0, 0, 100, 1) }, uBare: { value: 0 }, uClear: { value: new THREE.Vector4(...NOWHERE) }, uGlass: { value: new THREE.Vector4(...ALL) } };
    this.own = { ...this.uniforms, uLaid: { value: null }, uLay: { value: 0 }, uBar: { value: new THREE.Vector4(0, 1, 0, 0) } }; // (uBar, of the line: how high up its middle is and how far it is bright, in pixels; how strong it is; how wide, in points)
    const mesh = (this.mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: this.own, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'in vec3 position; void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: `${HEAD}uniform vec2 uSize; uniform float uPix, uLay; uniform vec3 uInk, uMark; uniform vec4 uBar; uniform sampler2D uLaid; ${FRONT}
${PAPER}
out vec4 colour;
void main() {
  float off = dot( uFront.xy, gl_FragCoord.xy ) - uFront.z, h = uBar.w * uPix * 0.5, bar = ( 1.0 - smoothstep( h - 0.6, h + 0.6, abs( off ) ) ) * uBar.z * mix( 1.0, 0.3, smoothstep( 0.6, 2.2, abs( gl_FragCoord.y - uBar.x ) / uBar.y ) );
  if ( off <= 0.0 && bar < 0.004 ) discard;
  if ( off <= 0.0 ) { colour = vec4( uInk, bar ); return; }
  vec3 blue = sheet(), all = mix( blue, uInk, bar ); vec2 lines = uLay > 0.5 ? texelFetch( uLaid, ivec2( gl_FragCoord.xy ), 0 ).rg : vec2( 0.0 );
  if ( lines.x > 0.0 ) all = max( all, mix( blue, mix( uInk, uMark, lines.y / lines.x ), clamp( lines.x * ( 0.96 + 0.22 * grain() ), 0.0, 1.0 ) ) );
  colour = vec4( all, 1.0 );
}` }))); mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(mesh);
  }
  // w, h: the picture in pixels; pix: pixels to a point of the page
  size(w, h, pix) { const u = this.uniforms; u.uSize.value.set(w, h); u.uPix.value = pix; }
  // Lines that work() draws are kept on a sheet of their own, and the paper takes them up from there: so its blue is worked out once for a point of the picture and not again for every line that passes there, and what has not changed since the last picture need not be drawn again.
  // from, to: the pixels from side to side that are asked for. (Without this they are drawn over the paper as they are.)
  lay(renderer, w, h, [from, to], work) {
    const { uInk, uMark, uBare } = this.uniforms, inks = [uInk.value, uMark.value, uBare.value], out = renderer.getRenderTarget(), auto = renderer.autoClear;
    if (!this.laid) this.laid = new THREE.WebGLRenderTarget(w, h, { format: THREE.RGFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); else if (this.laid.width !== w || this.laid.height !== h) this.laid.setSize(w, h);
    const { laid } = this; laid.scissorTest = true; laid.scissor.set(from, 0, Math.max(0, to - from), h); uInk.value = FIRST; uMark.value = SECOND; uBare.value = 1;
    try { renderer.setRenderTarget(laid); renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false); renderer.autoClear = false; work(); } finally { [uInk.value, uMark.value, uBare.value] = inks; renderer.autoClear = auto; renderer.setRenderTarget(out); this.own.uLaid.value = laid.texture; this.own.uLay.value = 1; }
  }
  // the paper without them; and their sheet is let go of
  bare() { this.own.uLay.value = 0; }
  lift() { this.bare(); this.laid?.dispose(); this.laid = this.own.uLaid.value = null; }
  // the line: [across, up, how far along], or none, for a sheet that is drawn all over; bar: its middle, how far it is bright, how strong, how wide
  front(line = null, bar = [0, 1, 0, 0]) { this.uniforms.uFront.value.fromArray(line ?? EVERYWHERE); this.own.uBar.value.fromArray(bar); }
  // [left, top, right, foot] of what is written over the drawing, in points of a picture h points high; or nothing
  clear(box = null, h = 0) { const { uClear, uPix: { value: pix } } = this.uniforms; if (box) uClear.value.set(box[0] * pix, (h - box[3]) * pix, box[2] * pix, (h - box[1]) * pix); else uClear.value.set(...NOWHERE); }
  // [middle across, middle down, half its width, half its height] of the glass a detail is seen through, in points of a picture h points high; or none
  glass(at = null, h = 0) { const { uGlass, uPix: { value: pix } } = this.uniforms; if (at) uGlass.value.set(at[0] * pix, (h - at[1]) * pix, at[2] * pix, at[3] * pix); else uGlass.value.set(...ALL); }
  rule(x, y, metre, much = 1) { this.uniforms.uRule.value.set(x, y, metre, much); }
  dispose() { this.lift(); this.map.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
