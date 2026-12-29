// Brings what the pen has put on its list (pen.js) onto the graphics chip: every stroke is a strip of a few pixels with round
// ends, as wide as it should be at any size of the picture, and all of them are one thing to draw.
import * as THREE from 'three';
import { FRONT } from './paper.js';

const HEAD = 'precision highp float; precision highp int; precision highp sampler2D;\n';

export class Marks {
  // paper: in GLSL, the colour of a point of the sheet with so much of an ink on it (`inked`), and how much of a line may be seen there (`clear`); uniforms: what it reads, and uSize, uPix, uInk, uMark, uFront
  constructor({ paper, uniforms, room = 2048 }) {
    const g = (this.geometry = new THREE.InstancedBufferGeometry()); g.setAttribute('corner', new THREE.Float32BufferAttribute([-1, 0, 1, 0, -1, 1, 1, 1], 2)); g.setIndex([0, 2, 1, 1, 2, 3]); this.#store(room);
    this.mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `${HEAD}uniform vec2 uSize; uniform float uPix; in vec2 corner; in vec4 ends, how; out vec2 vAt; flat out vec2 vWide, vHow; flat out float vLong;
void main() {
  vec2 p = vec2( ends.x * uPix, uSize.y - ends.y * uPix ), q = vec2( ends.z * uPix, uSize.y - ends.w * uPix ), d = q - p; float l = length( d ), r = max( max( abs( how.x ), how.y ) * uPix, 1.0 ) * 0.5 + 0.8; d = l > 1e-4 ? d / l : vec2( 1.0, 0.0 );
  vAt = vec2( corner.x * r, mix( - r, l + r, corner.y ) ); vLong = l; vWide = how.xy * uPix; vHow = how.zw;
  gl_Position = vec4( ( mix( p, q, corner.y ) + d * ( corner.y * 2.0 - 1.0 ) * r + vec2( - d.y, d.x ) * corner.x * r ) / uSize * 2.0 - 1.0, 0.0, 1.0 );
}`,
      fragmentShader: `${HEAD}uniform vec2 uSize; uniform float uPix; uniform vec3 uInk, uMark; ${FRONT}
${paper}
in vec2 vAt; flat in vec2 vWide, vHow; flat in float vLong; out vec4 colour;
void main() {
  if ( ! drawn() ) discard;
  float along = clamp( vAt.y, 0.0, vLong ), w = mix( abs( vWide.x ), vWide.y, vLong > 0.0 ? along / vLong : 0.0 ), h = max( w, 1.0 ) * 0.5, cover = ( 1.0 - smoothstep( h - 0.5, h + 0.5, length( vec2( vAt.x, vAt.y - along ) ) ) ) * ( vWide.x < 0.0 ? clamp( vAt.y + 0.5, 0.0, 1.0 ) : 1.0 ) * min( 1.0, w ) * ( vHow.x > 1.5 ? vHow.x - 2.0 : vHow.x * mix( clear(), 1.0, step( 0.5, vHow.y ) ) ); if ( cover < 0.004 ) discard;
  colour = vec4( inked( mix( uInk, uMark, vHow.y ), cover ), 1.0 );
}` }));
    this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh);
  }
  #store(room) { this.geometry.dispose(); this.buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(room * 8), 8).setUsage(THREE.DynamicDrawUsage); this.geometry.setAttribute('ends', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0)); this.geometry.setAttribute('how', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4)); this.geometry.instanceCount = 0; }
  // what the pen has drawn is what is seen from now on
  set(pen) {
    const n = pen.n * 8; if (n > this.buffer.array.length) this.#store(Math.ceil((n / 8) * 1.5)); this.buffer.array.set(pen.data.subarray(0, n)); this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, n); this.buffer.needsUpdate = true; this.geometry.instanceCount = pen.n; this.mesh.visible = pen.n > 0;
  }
  dispose() { this.geometry.dispose(); this.mesh.material.dispose(); }
}
