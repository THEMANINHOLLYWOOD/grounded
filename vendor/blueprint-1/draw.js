// Draws a shape as an engineer would: nothing but its lines, each as heavy as its rank, at any distance the same width, and
// those that lie behind something dashed or not at all. The lines come from find.js; this puts them on the graphics chip.
//
// FOLDS are drawn as they were found. BENDS are asked anew for every picture: in each triangle of a round part the line is
// where the surface, between its three corners, just turns away from whoever looks. That line lies in the surface and runs
// from triangle to triangle without a step, so it glides over the shape as the shape is turned; the edges of the triangles
// themselves, or the edges in a finished picture, would jump and shimmer. In the same way a CUT is where the triangles
// cross a plane.
//
// What hides what is asked of a picture of distances, drawn first. It is asked for the middle of a line and not for every
// point across it (a line on the edge of a round thing is half before that thing and half beside it, and would be half
// eaten), and at several points along it: so where two surfaces lie close together a line fades and does not flicker.
//
// Most of the lines of a shape are not to be seen, and what is not is left out as early as can be: a sheaf of round
// triangles that all face us, or all face away, before anything is drawn (`choose`); a line that is buried before any
// point of it is coloured. That changes nothing about the picture, and most about what it costs. For the same reason what
// hides a short line is asked at its two ends only, where it begins to be drawn, and not again for each of its points: a
// shape that is drawn small has thousands of lines no longer than they are wide.
import * as THREE from 'three';
import { EACH, SHEAF, WIDE } from './find.js';
import { FRONT } from './paper.js';

const LOOK = `
uniform mat4 uSee;    // from the shape's own frame to the picture
uniform vec4 uEye;    // which way it is to whoever looks, from any point p: uEye.xyz - uEye.w * p
uniform vec2 uSize;   // pixels of the picture
uniform float uPix;   // pixels to a point of the page
uniform vec4 uWide;   // points: an edge; an outline; an outline with nothing behind it; where a material changes
uniform vec4 uCut;    // the plane of a cut: what lies beyond it, on the side that uCut.xyz points to, is taken away (but for a piece that is spared); far off where there is none
float beyond( vec3 p ) { return dot( uCut.xyz, p ) - uCut.w; }
vec3 way( vec3 p ) { return uEye.xyz - uEye.w * p; }
uniform sampler2D uDeep; uniform vec3 uDepth; uniform float uSpan; // (the picture of distances; from a number of it to metres; metres to a pixel)
uniform float uFree;   // 1; or 0 where all of the shape is to be drawn like what is hidden: where it was, or will be
uniform vec4 uHidden; // what is hidden: how strong, how many points wide, metres from dash to dash, and the way over to twice that
float away( float d ) { float n = d * 2.0 - 1.0; return ( uDepth.y - n ) / ( uDepth.x + uDepth.z * n ); }
float look( vec2 at ) { return texelFetch( uDeep, ivec2( clamp( at, vec2( 0.0 ), uSize - 1.0 ) ), 0 ).r; }
// how far to the side of a line it is asked what is there. (A round thing is made of flat faces, and its true outline lies a little inside of theirs: there it is looked for as far out as that may be.)
float beside() { return max( 1.35, uPix * 0.7 ); }
float outside( float bend ) { return bend > 0.0 ? max( 1.35, clamp( 0.0025 / uSpan, 0.0, 7.0 ) ) : beside(); }
float bias() { return 0.002 + uSpan * 2.4; }
// What there is s pixels along a line that begins at p and runs on the way d for l of them (ends: how deep it lies at both of its ends), out of five: how often it is free to be seen, has a drop beside it, nothing at all behind it, and what is behind it far behind.
#define SHORT 10.0
vec4 asked( vec2 p, vec2 d, float s, float l, vec2 ends, float bend ) {
  vec2 left = vec2( - d.y, d.x ), in1 = left * beside(), out1 = left * outside( bend ); float least = - bias(); vec4 sum = vec4( 0.0 );
  for ( int i = - 2; i <= 2; i ++ ) {
    float t = s + float( i ) * 1.6; vec2 at = p + d * t; float mine = away( mix( ends.x, ends.y, t / max( l, 0.001 ) ) * 0.5 + 0.5 ), a = look( at ), b = look( at + out1 ), c = look( at - in1 ), far = max( a, max( b, c ) ), gap = away( far ) - mine;
    sum += vec4( step( least, gap ), smoothstep( 0.02, 0.12, gap ), step( 0.999999, far ), smoothstep( 0.08, 0.4, gap ) );
  }
  return sum;
}
// (a surface seen all but edge on counts as turned away: seen from exactly the side, the whole tread of a tyre neither faces us nor does not, and its outline has to be where the tread begins)
#define EDGEWISE 0.012`;

// in the vertex shader: where a line begins and ends in the picture, and the strip of pixels it takes
const STROKE = `
in vec2 corner;       // across -1 to 1, along 0 to 1
out vec2 vAt; flat out vec2 vP, vD; flat out float vLong, vMost; flat out vec2 vEnds; flat out vec4 vRun, vIs; flat out vec3 vMine; out vec3 vSpot; out vec4 vSeen;
// vEnds: how deep both ends are; vRun: how far along its line; vIs: its rank, whether it is an outline from here, how much room it has, 0 or how it bends; vMine: how strong the lines of its piece are, how strong what is hidden of them, how much it is pointed at; vSpot: where on the shape; vSeen: of a short line, what there is along it (asked), of any other less than nothing
vec3 unpacked( vec2 e ) { vec3 v = vec3( e, 1.0 - abs( e.x ) - abs( e.y ) ); if ( v.z < 0.0 ) v.xy = ( 1.0 - abs( v.yx ) ) * vec2( v.x >= 0.0 ? 1.0 : - 1.0, v.y >= 0.0 ? 1.0 : - 1.0 ); return normalize( v ); }
void nothing() { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); vAt = vP = vec2( 0.0 ); vD = vec2( 1.0, 0.0 ); vLong = vMost = 0.0; vEnds = vec2( 0.0 ); vRun = vIs = vSeen = vec4( 0.0 ); vMine = vSpot = vec3( 0.0 ); }
// takes away what lies beyond the cut: false if that is all of it. from, to: how much of it is left
bool cropped( inout vec3 a, inout vec3 b, out float from, out float to ) {
  float da = beyond( a ), db = beyond( b ); from = 0.0; to = 1.0; if ( da <= 0.0 && db <= 0.0 ) return true; if ( da >= 0.0 && db >= 0.0 ) return false;
  float t = da / ( da - db ); vec3 m = mix( a, b, t ); if ( da > 0.0 ) { a = m; from = t; } else { b = m; to = t; } return true;
}
vec2 pixels( vec4 p ) { return ( p.xy / p.w * 0.5 + 0.5 ) * uSize; }
// whether all of a short line lies behind something: by the same question as for each of its points (INK), a little more generously put
bool buried( vec2 p, vec2 d, float l, vec2 ends, float bend ) {
  if ( l > 24.0 ) return false; vec2 left = vec2( - d.y, d.x ), b = left * outside( bend ), c = left * beside(); float least = bias() + 0.001;
  for ( float s = - 3.2; s < l + 4.8; s += 1.6 ) { vec2 at = p + d * s; if ( away( max( look( at ), max( look( at + b ), look( at - c ) ) ) ) - away( mix( ends.x, ends.y, s / max( l, 0.001 ) ) * 0.5 + 0.5 ) > - least ) return false; } return true;
}
// dashed: whether it is to be seen as well where something hides it
void stroke( vec3 a3, vec3 b3, float most, float bend, bool dashed ) {
  vec4 a = uSee * vec4( a3, 1.0 ), b = uSee * vec4( b3, 1.0 ); float least = 0.004;
  if ( a.w < least && b.w < least ) { nothing(); return; }
  if ( a.w < least ) a = mix( a, b, ( least - a.w ) / ( b.w - a.w ) ); else if ( b.w < least ) b = mix( b, a, ( least - b.w ) / ( a.w - b.w ) );
  vec2 p = pixels( a ), q = pixels( b ), d = q - p; float l = length( d ), r = max( most * uPix, 1.0 ) * 0.5 + 0.8; d = l > 1e-3 ? d / l : vec2( 1.0, 0.0 ); vEnds = vec2( a.z / a.w, b.z / b.w ); if ( ! dashed && buried( p, d, l, vEnds, bend ) ) { nothing(); return; }
  vec2 at = mix( p, q, corner.y ) + d * ( corner.y * 2.0 - 1.0 ) * r + vec2( - d.y, d.x ) * corner.x * r;
  vAt = vec2( corner.x * r, mix( - r, l + r, corner.y ) ); vP = p; vD = d; vLong = l; vMost = most; vSeen = l <= SHORT ? asked( p, d, corner.y * l, l, vEnds, bend ) : vec4( - 1.0 ); gl_Position = vec4( at / uSize * 2.0 - 1.0, 0.0, 1.0 );
}`;

// A piece may have turned as well as gone somewhere, like the flap of a wing: about a line across the shape, along x. (Only where `go` says so, with `#define TURNS` and `vec4 turns( float piece )`: the cosine and the sine of how far, and the y and z of the place it turns about.)
const TURN = `
#ifdef TURNS
vec4 far4 = vec4( 1.0, 0.0, 0.0, 0.0 );
void turn( float piece ) { far4 = turns( piece ); }
vec3 lean( vec3 v ) { return vec3( v.x, v.y * far4.x - v.z * far4.y, v.y * far4.y + v.z * far4.x ); }
vec3 stand( vec3 p ) { vec3 m = vec3( 0.0, far4.zw ); return m + lean( p - m ); }
#else
#define turn( piece )
#define lean( v ) ( v )
#define stand( p ) ( p )
#endif`;

const FOLD = `
in vec3 from, to; in vec4 sides, what, run;
// points from this line to the stronger one beside it on the same surface, if that surface is seen: where there is no room for both, this one is left out
float room( vec3 n, vec3 p, vec3 along, float wide ) {
  if ( wide > 65534.0 || dot( n, way( p ) ) < 0.0 ) return 99.0;
  vec4 a = uSee * vec4( p, 1.0 ), b = uSee * vec4( p + cross( n, along ) * wide / 20000.0, 1.0 ), c = uSee * vec4( p + along * 0.01, 1.0 ); vec2 o = pixels( a ), d = pixels( c ) - o, w = pixels( b ) - o; float l = length( d ); return l < 1e-4 ? 99.0 : abs( w.x * d.y - w.y * d.x ) / ( l * uPix );
}
void main() {
  vec3 mine = counts( what.x ); if ( max( mine.x, mine.y ) <= 0.0 ) { nothing(); return; }
  turn( what.x ); vec3 off = goes( what.x ), a = stand( from ) + off, b = stand( to ) + off; float s0 = 0.0, s1 = 1.0; if ( ! spared( what.x ) && ! cropped( a, b, s0, s1 ) ) { nothing(); return; }
  vec3 m = ( a + b ) * 0.5, eye = way( m ), n1 = lean( unpacked( sides.xy ) ), n2 = lean( unpacked( sides.zw ) ), along = lean( normalize( to - from ) ); float one = dot( n1, eye ), two = dot( n2, eye ), near = EDGEWISE * length( eye );
  if ( one < near && two < near && what.y != 1.0 ) { nothing(); return; } // (between two faces that are both turned away)
  bool outline = min( one, two ) < near; float free = min( room( n1, m, along, what.z ), room( n2, m, along, what.w ) ); if ( ! outline && free <= 1.3 ) { nothing(); return; }
  stroke( a, b, outline ? uWide.z : what.y == 2.0 ? uWide.w : uWide.x, 0.0, outline && uHidden.x * mine.y > 0.0 );
  vRun = vec4( mix( run.x, run.y, s0 ), mix( run.x, run.y, s1 ), run.zw ); vIs = vec4( what.y, outline ? 1.0 : 0.0, free, 0.0 ); vMine = mine; vSpot = mix( a, b, corner.y ) - off;
}`;

// the line of a triangle along which something is nought that has a value at each of its corners
const BEND = `
uniform highp isampler2D uBends; uniform float uGrain; in float sheaf, which;
void main() {
  int n = ( int( sheaf ) * ${SHEAF} + int( which ) ) * 4; ivec2 at = ivec2( n % ${WIDE}, n / ${WIDE} ); ivec4 ia = texelFetch( uBends, at, 0 ), ib = texelFetch( uBends, at + ivec2( 1, 0 ), 0 ), ic = texelFetch( uBends, at + ivec2( 2, 0 ), 0 );
  float piece = float( ia.w ), grain = uGrain / 32767.0; vec3 mine = counts( piece ); if ( max( mine.x, mine.y ) <= 0.0 ) { nothing(); return; }
  turn( piece ); vec3 off = goes( piece ), a = stand( vec3( ia.xyz ) * grain ) + off, b = stand( vec3( ib.xyz ) * grain ) + off, c = stand( vec3( ic.xyz ) * grain ) + off, p, q; float bend = 9.0;
#ifdef CUT
  if ( spared( piece ) ) { nothing(); return; } float ga = beyond( a ), gb = beyond( b ), gc = beyond( c );
#else
  vec2 na = vec2( ib.w, ic.w ) / 32767.0; vec4 nbc = vec4( texelFetch( uBends, at + ivec2( 3, 0 ), 0 ) ) / 32767.0; float edgewise = EDGEWISE * length( way( a ) ), ga = dot( lean( unpacked( na ) ), way( a ) ) - edgewise, gb = dot( lean( unpacked( nbc.xy ) ), way( b ) ) - edgewise, gc = dot( lean( unpacked( nbc.zw ) ), way( c ) ) - edgewise;
#endif
  bvec3 up = greaterThanEqual( vec3( ga, gb, gc ), vec3( 0.0 ) ); if ( up.x == up.y && up.y == up.z ) { nothing(); return; }
#ifndef CUT
  // How much it bends there, along the look: a hollow is hidden by itself and has no outline, and what is next to flat has none that anybody would draw.
  vec3 e = b - a, f = c - a, up3 = cross( e, f ), eye = way( a ); bend = dot( ( gb - ga ) * cross( f, up3 ) + ( gc - ga ) * cross( up3, e ), eye ) / ( dot( up3, up3 ) * dot( eye, eye ) ); if ( bend <= 0.0 ) { nothing(); return; }
#endif
  if ( up.y == up.z ) { p = mix( a, b, ga / ( ga - gb ) ); q = mix( a, c, ga / ( ga - gc ) ); }
  else if ( up.x == up.z ) { p = mix( b, a, gb / ( gb - ga ) ); q = mix( b, c, gb / ( gb - gc ) ); }
  else { p = mix( c, a, gc / ( gc - ga ) ); q = mix( c, b, gc / ( gc - gb ) ); }
  // (from here on the free side of it is always on the left of the way from p to q)
#ifndef CUT
  vec3 to = lean( unpacked( up.y == up.z ? na : up.x == up.z ? nbc.xy : nbc.zw ) ); vec4 o = uSee * vec4( p, 1.0 ); vec2 out2 = pixels( uSee * vec4( p + ( to - eye * dot( to, eye ) / dot( eye, eye ) ) * 0.01, 1.0 ) ) - pixels( o ), line = pixels( uSee * vec4( q, 1.0 ) ) - pixels( o ); if ( line.x * out2.y - line.y * out2.x < 0.0 ) { vec3 t = p; p = q; q = t; }
  float s0, s1; if ( ! spared( piece ) && ! cropped( p, q, s0, s1 ) ) { nothing(); return; }
#endif
  stroke( p, q, uWide.z, bend, uHidden.x * mine.y > 0.0 ); vRun = vec4( 0.0 ); vIs = vec4( 0.0, 1.0, 99.0, bend ); vMine = mine; vSpot = mix( p, q, corner.y ) - off;
}`;

// a line that belongs to no shape: along it something has come out of its place
const RAIL = `
in vec3 from, to; in vec2 how; // how strong it is, and how much it is pointed at
void main() {
  if ( how.x <= 0.0 || distance( from, to ) < 0.004 ) { nothing(); return; }
  stroke( from, to, 0.62, 0.0, true ); vRun = vec4( 0.0 ); vIs = vec4( 3.0, 0.0, 99.0, 0.0 ); vMine = vec3( how.x, 0.0, how.y ); vSpot = vec3( 0.0 );
}`;

const INK = `
in vec2 vAt; flat in vec2 vP, vD; flat in float vLong, vMost; flat in vec2 vEnds; flat in vec4 vRun, vIs; flat in vec3 vMine; in vec3 vSpot; in vec4 vSeen;
uniform vec4 uPen;    // how far the pens have come, from the front of the shape to its back; metres a line lags behind them, and for each metre of it
uniform vec3 uInk, uMark; // the ink, and the one for what is pointed at
${FRONT}
out vec4 colour;
// long, gap, short, gap: points, on the page
float chain( float at ) { float x = mod( at + 9.0, 27.6 ), e = 0.5 / uPix; return max( smoothstep( - e, e, x ) - smoothstep( 18.0 - e, 18.0 + e, x ), smoothstep( 21.2 - e, 21.2 + e, x ) - smoothstep( 24.4 - e, 24.4 + e, x ) ); }
float dashes( float at, float every ) { float w = clamp( uSpan / every, 0.0, 0.2 ), s = abs( fract( at / every ) - 0.5 ) * 2.0; return 1.0 - smoothstep( 0.62 - w, 0.62 + w, s ); }
void main() {
  if ( ! drawn() ) discard;
  float along = clamp( vAt.y, 0.0, vLong ), off = length( vec2( vAt.x, vAt.y - along ) ); if ( off > max( vMost * uPix, 1.0 ) * 0.5 + 0.7 ) discard;
  float share = vLong > 0.0 ? along / vLong : 0.0;
  if ( vRun.z > 0.0 && mix( vRun.x, vRun.y, share ) > vRun.z * ( vRun.w - uPen.x ) / ( uPen.y + uPen.z * vRun.z ) ) discard;
  // how much of it is free to be seen, whether there is a drop beside it, and whether there is anything at all behind
  vec4 there = vSeen.x < - 0.5 ? asked( vP, vD, along, vLong, vEnds, vIs.w ) : vSeen; float free = there.x, open = there.y / 5.0, bare = smoothstep( 0.0, 1.0, there.z / 5.0 ), deep = max( bare, there.w / 5.0 );
  free = smoothstep( 0.2, 0.7, free / 5.0 ) * uFree;
  float wide, much, outline = vIs.y, seam = vIs.x > 1.5 ? 1.0 : 0.0;
  // an edge that has no room beside a stronger one goes, unless the shape ends there; so does an outline where the shape is next to flat, unless what is behind it is far behind
  float drop = outline * open; wide = mix( mix( uWide.x, uWide.w, seam ), mix( uWide.y, uWide.z, bare ), drop ); much = mix( smoothstep( 1.3, 2.6, vIs.z ), 1.0, drop ); if ( vIs.w > 8.0 ) { much = 1.0; wide = uWide.z; } else if ( vIs.w > 0.0 ) much *= mix( smoothstep( 0.12, 0.5, vIs.w ), 1.0, deep ); // (where the shape is cut the line is as heavy as any)
  if ( vIs.x > 2.5 ) { wide = 0.62; much = chain( along / uPix ); }
  much *= free * vMine.x;
  // hidden: of what is behind only the outlines, dashed
  float under = 0.0; if ( uHidden.x * vMine.y > 0.0 && outline > 0.5 ) { vec3 w = abs( dFdx( vSpot ) ) + abs( dFdy( vSpot ) ); float at = vRun.z > 0.0 ? mix( vRun.x, vRun.y, share ) : w.x > w.y && w.x > w.z ? vSpot.x : w.y > w.z ? vSpot.y : vSpot.z; under = ( 1.0 - free ) * uHidden.x * vMine.y * mix( dashes( at, uHidden.z ), dashes( at, uHidden.z * 2.0 ), uHidden.w ); if ( vIs.w > 0.0 ) under *= smoothstep( 0.2, 0.8, vIs.w ); }
  if ( under > much ) { much = under; wide = uHidden.y; }
  float w = wide * uPix, h = max( w, 1.0 ) * 0.5, cover = ( 1.0 - smoothstep( h - 0.55, h + 0.65, off ) ) * min( 1.0, w ) * much * clear() * within(); if ( cover < 0.004 ) discard;
  colour = vec4( inked( mix( uInk, uMark, vMine.z ), cover ), 1.0 );
}`;

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('corner', new THREE.Float32BufferAttribute([-1, 0, 1, 0, -1, 1, 1, 1], 2)); g.setIndex([0, 2, 1, 1, 2, 3]); return g; };
// a sheaf of them: `which` of its triangles each belongs to
const SHEAVES = { corner: new THREE.Float32BufferAttribute(Array.from({ length: SHEAF }, () => [-1, 0, 1, 0, -1, 1, 1, 1]).flat(), 2), which: new THREE.Float32BufferAttribute(Array.from({ length: SHEAF * 4 }, (_, i) => i >> 2), 1), index: new THREE.Uint16BufferAttribute(Array.from({ length: SHEAF }, (_, i) => [0, 2, 1, 1, 2, 3].map((k) => i * 4 + k)).flat(), 1) };
const ALL = 0.02; // (how much more crooked than it is a sheaf is taken to be: for the roundings on the way to the chip, and EDGEWISE)
// how a shape that never moves is asked (what a thing with loose parts gives instead: GOES in index.html)
const STILL = 'vec3 goes( float piece ) { return vec3( 0.0 ); }\nvec3 counts( float piece ) { return vec3( 1.0, 1.0, 0.0 ); }\nbool spared( float piece ) { return false; }';
const PLAIN = 'float clear() { return 1.0; }\nfloat within() { return 1.0; }\nvec3 inked( vec3 ink, float much ) { return mix( vec3( 0.05, 0.16, 0.32 ), ink, much ); }';
const NO_TINT = 'vec4 tint() { return vec4( 1.0 ); }';
const HEAD = 'precision highp float; precision highp int; precision highp sampler2D;\n';

export class Lines {
  // found: linesOf(); go: in GLSL, how far a piece has moved (`goes`) and how much its lines count (`counts`: how strong they are, how strong
  // where something hides them, how much it is pointed at; with nought for the first it is not there itself and hides nothing) and whether a cut leaves it whole (`spared`), with whatever they read declared; paper: in GLSL, the colour of a point of the picture with
  // so much of an ink on it (`inked`), and how much of a line may be seen there (`clear`, `within`); uniforms: what those read.
  constructor(found, { go = STILL, paper = PLAIN, uniforms = {} } = {}) {
    const { folds, bends } = found, v = (...n) => ({ value: n.length === 4 ? new THREE.Vector4(...n) : n.length === 3 ? new THREE.Vector3(...n) : new THREE.Vector2(...n) });
    this.uniforms = {
      uSee: { value: new THREE.Matrix4() }, uEye: v(0, 0, 1, 0), uSize: v(1, 1), uPix: { value: 1 }, uWide: v(0.72, 1, 1.8, 0.55), uGrain: { value: bends.far }, uCut: v(1, 0, 0, 1e6),
      uBends: { value: Object.assign(new THREE.DataTexture(bends.data, WIDE, bends.rows, THREE.RGBAIntegerFormat, THREE.ShortType), { needsUpdate: true }) }, uDeep: { value: null }, uDepth: v(1, 0, 0), uSpan: { value: 0.004 }, uHidden: v(0.4, 0.62, 0.04, 0), uFree: { value: 1 }, uPen: v(-999, 0.25, 0.2, 0), uInk: { value: new THREE.Color(0.9, 0.95, 1) }, uMark: { value: new THREE.Color(1, 0.784, 0.227) }, uFront: v(1, 0, -1e9), ...uniforms,
    };
    const fold = quad(), ends = new THREE.InstancedInterleavedBuffer(folds.ends, 6), each = (name, array, size, normalized = false) => fold.setAttribute(name, new THREE.InstancedBufferAttribute(array, size, normalized));
    fold.setAttribute('from', new THREE.InterleavedBufferAttribute(ends, 3, 0)); fold.setAttribute('to', new THREE.InterleavedBufferAttribute(ends, 3, 3)); each('sides', folds.sides, 4, true); each('what', folds.what, 4); each('run', folds.run, 4); fold.instanceCount = folds.count;
    this.found = bends; this.lists = []; const { bends: some, cut: crossed } = this.#list(0);
    const made = (vertex, defines = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.uniforms, defines, vertexShader: `${HEAD}${LOOK}\n${go}\n${TURN}\n${STROKE}\n${vertex}`, fragmentShader: `${HEAD}${LOOK}\n${paper}\n${INK}`, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    // (the lighter of two inks wins, so that lines that cross or go on from one another do not add up to a brighter spot)
    this.scene = new THREE.Scene(); this.folds = new THREE.Mesh(fold, made(FOLD)); this.bends = new THREE.Mesh(some, made(BEND)); this.cut = new THREE.Mesh(crossed, made(BEND, { CUT: 1 }));
    this.rails = new THREE.Mesh(quad(), made(RAIL)); for (const m of [this.bends, this.folds, this.cut, this.rails]) { m.frustumCulled = false; this.scene.add(m); } this.cut.visible = this.rails.visible = false; this.rail([]);
  }
  // Lines that belong to no shape, from one place in its frame to another: [[x, y, z, x, y, z, how strong, how much it is pointed at], …]
  rail(list) {
    const g = this.rails.geometry, n = list.length; if (!this.railed || n * 8 > this.railed.array.length) { g.dispose(); this.railed = new THREE.InstancedInterleavedBuffer(new Float32Array(Math.max(8, n) * 8), 8).setUsage(THREE.DynamicDrawUsage); for (const [name, size, at] of [['from', 3, 0], ['to', 3, 3], ['how', 2, 6]]) g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.railed, size, at)); }
    list.forEach((l, i) => this.railed.array.set(l, i * 8)); this.railed.needsUpdate = true; g.instanceCount = n;
  }
  // for each view of a picture a list of its own of the sheaves that are drawn in it
  #list(i) {
    const some = (most) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('corner', SHEAVES.corner); g.setAttribute('which', SHEAVES.which); g.setIndex(SHEAVES.index); g.setAttribute('sheaf', new THREE.InstancedBufferAttribute(new Float32Array(most), 1).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; return g; };
    return (this.lists[i] ||= { bends: some(this.found.round), cut: some(this.found.count) });
  }
  // Which sheaves there can be a line in when it is looked at so, for the i-th view of a picture. view: lens(); shown: for each piece whether it is
  // there; moved: how far each has moved, four numbers a piece; turned: a Map from a piece to how it has turned, as `turns` says it; cut: the plane, [x, y, z, how far], and spared: for each piece whether that leaves it whole.
  choose(i, { eye: [ex, ey, ez, w] }, { shown = null, moved = null, turned = null, cut = null, spared = null } = {}) {
    const { each, round, count } = this.found, list = this.#list(i), own = Math.hypot(ex, ey, ez) || 1, [cx, cy, cz, cw] = cut ?? [0, 0, 0, 0], put = (g, n) => { const { sheaf } = g.attributes; g.instanceCount = n; sheaf.clearUpdateRanges(); sheaf.addUpdateRange(0, n); sheaf.needsUpdate = n > 0; };
    const gone = (o, g) => { const p = [each[o], each[o + 1], each[o + 2]], t = turned?.get(g); if (t) { const y = p[1] - t[2], z = p[2] - t[3]; p[1] = t[2] + y * t[0] - z * t[1]; p[2] = t[3] + y * t[1] + z * t[0]; } if (moved) for (let c = 0; c < 3; c++) p[c] += moved[g * 4 + c]; return p; }, past = (o, g) => { const [x, y, z] = gone(o, g); return cx * x + cy * y + cz * z - cw; }, reach = (o) => Math.abs(cx) * each[o + 9] + Math.abs(cy) * each[o + 10] + Math.abs(cz) * each[o + 11];
    let n = 0; const out = list.bends.attributes.sheaf.array;
    for (let s = 0, o = 0; s < round; s++, o += EACH) {
      const g = each[o + 8], crooked = each[o + 7] + ALL; if (shown && !shown[g]) continue; let x = ex, y = ey, z = ez, l = own, wide = 0;
      if (w) { const [px, py, pz] = gone(o, g); x -= w * px; y -= w * py; z -= w * pz; l = Math.hypot(x, y, z) || 1; wide = (w * each[o + 3]) / l; } let ny = each[o + 5], nz = each[o + 6]; const t = turned?.get(g); if (t) [ny, nz] = [ny * t[0] - nz * t[1], ny * t[1] + nz * t[0]]; if (Math.abs(each[o + 4] * x + ny * y + nz * z) > (crooked + wide) * l) continue;
      if (cut && !spared?.[g] && past(o, g) > reach(o)) continue; out[n++] = s;
    }
    put(list.bends, n); n = 0; if (cut) { const across = list.cut.attributes.sheaf.array; for (let s = 0, o = 0; s < count; s++, o += EACH) { const g = each[o + 8]; if ((shown && !shown[g]) || spared?.[g] || Math.abs(past(o, g)) > reach(o)) continue; across[n++] = s; } } put(list.cut, n);
  }
  // that view is the one that is drawn next
  use(i) { const { bends, cut } = this.#list(i); this.bends.geometry = bends; this.cut.geometry = cut; this.cut.visible = cut.instanceCount > 0; }
  // view: lens(); deep: the picture of distances; w, h: its pixels; pix: pixels to a point of the page; span: metres to a pixel where the shape is
  look(view, { deep, w, h, pix, span }) { const u = this.uniforms; u.uSee.value.fromArray(view.see); u.uEye.value.fromArray(view.eye); u.uDepth.value.fromArray(view.deep); u.uDeep.value = deep; u.uSize.value.set(w, h); u.uPix.value = pix; u.uSpan.value = span; }
  // Dashes of about so many points, at a scale of so many metres to a point: they are bound to the shape and not to the picture, so they stay where they are while it turns; as it comes nearer they go over into finer ones.
  dash(metres, points = 7) { const s = Math.log2(metres * points), f = Math.floor(s); this.uniforms.uHidden.value.z = 2 ** f; this.uniforms.uHidden.value.w = s - f; }
  dispose() { this.folds.geometry.dispose(); this.rails.geometry.dispose(); for (const { bends, cut } of this.lists) { bends.dispose(); cut.dispose(); } for (const m of [this.folds, this.bends, this.cut, this.rails]) m.material.dispose(); this.uniforms.uBends.value.dispose(); }
}

// The shape itself, as nothing but how far away it is: what hides the lines behind it. geometry: with `position`, and whatever `go` and `piece` read.
// cut: the same for a shape that is cut open. There whoever looks sees into it: into a skin, or, where a body is closed (`closed`, in GLSL, from its
// piece), the face of the cut itself, which lies where the look goes in through the plane and hides all that is behind it.
// tint: what it is painted with, in GLSL, to be kept beside the distances (tints.js): { vertex: with `tinted()`, fragment: with `tint()` }.
export function solid(geometry, lines, { go = STILL, piece = '0.0', uniforms = {}, cut = false, closed = 'false', tint = null } = {}) {
  const { uSee, uEye, uSize, uPix, uWide, uCut } = lines.uniforms, m = new THREE.Mesh(geometry, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uSee, uEye, uSize, uPix, uWide, uCut, ...uniforms }, side: THREE.DoubleSide, colorWrite: !!tint,
    vertexShader: `${HEAD}${LOOK}\nin vec3 position; ${cut ? 'out vec3 vSpot; flat out float vKind;' : ''}\n${go}\n${TURN}\n${tint?.vertex ?? ''}\nvoid main() {
  float piece = ${piece}; turn( piece ); vec3 p = stand( position ) + goes( piece ); ${cut ? `vSpot = p; vKind = spared( piece ) ? 2.0 : ${closed} ? 1.0 : 0.0;` : ''} gl_Position = counts( piece ).x <= 0.0 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : uSee * vec4( p, 1.0 );${tint ? ' tinted();' : ''}
}`,
    fragmentShader: cut ? `${HEAD}${LOOK}\nin vec3 vSpot; flat in float vKind; out vec4 colour;
${tint?.fragment ?? NO_TINT}
void main() {
  colour = tint(); gl_FragDepth = gl_FragCoord.z; if ( vKind > 1.5 ) return; float far = beyond( vSpot ); if ( far > 0.0 ) discard; if ( vKind < 0.5 || gl_FrontFacing ) return;
  vec3 eye = way( vSpot ); float goes = dot( uCut.xyz, eye ); if ( goes <= 0.0 ) return; vec4 at = uSee * vec4( vSpot - eye * far / goes, 1.0 ); gl_FragDepth = at.z / at.w * 0.5 + 0.5;
}` : tint ? `${HEAD}${LOOK}\nout vec4 colour;\n${tint.fragment}\nvoid main() { colour = tint(); }` : `${HEAD}out vec4 colour; void main() { colour = vec4( 1.0 ); }` }));
  m.frustumCulled = false; return m;
}
