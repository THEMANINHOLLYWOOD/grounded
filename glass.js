// glass.js: liquid glass over the live map. Safari cannot bend what lies behind an element (it drops url() filters in backdrop-filter), so the map does it itself: the
// finished frame (render.js) is kept, made soft in four small steps, and drawn once more inside every button, bar and sheet, bent at the rim as a rounded edge of
// glass bends it (Snell, 1 to 1.5), a little apart for red and blue, with light on the edge. One picture, a few small rectangles: nothing is read back or copied out.
// Elsewhere, and where there is no map, the same elements are frosted by CSS (--panel, --blur in index.html).
const SEL = '.panel.on, #addBtn, #exBtn, #evBtn, #tpBtn, #flyBtn, #voBtn, #voP, #voC .one, #voC .trip, #ev, #tpF, #tpX, #tpB, #views, #caption, #nowBtn, body:not(.menu) #bar', PHONE = ', body.menu #menu';
const FLOAT = '#addBtn, #exBtn, #evBtn, #tpBtn, #flyBtn, #voBtn, #who, #hud, #credit, #views, #caption', TAGS = '#lays, #ftags';
const { min, max, abs, round, hypot } = Math, clamp = (v, a = 0, b = 1) => min(b, max(a, v));
// what every piece is: [x, y, width, height, radius, opacity, how much of a sheet it is 0..1], in CSS pixels from the top left
export function measure(els, W, H, style = getComputedStyle) {
  const out = []; for (const e of els) { const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || (!e.childElementCount && !e.textContent) || r.right < 0 || r.bottom < 0 || r.left > W || r.top > H) continue; let a = 1; for (let p = e; p && p.nodeType === 1 && p !== document.body; p = p.parentElement) { const s = style(p); if (s.visibility === 'hidden' || s.display === 'none') { a = 0; break; } a *= +s.opacity; } if (a < 0.01) continue;
    const s = style(e), k = r.width / (e.offsetWidth || r.width), q = s.borderTopLeftRadius || '0', rad = min(r.width / 2, r.height / 2, (/%/.test(q) ? parseFloat(q) / 100 * r.width : parseFloat(q) * k) || 0); out.push({ e, x: r.left, y: r.top, w: r.width, h: r.height, r: rad, a, big: clamp((min(r.width, r.height) - 64) / 60) }); } return out;
}
const VS = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export class Glass {
  constructor(THREE, renderer, { coarse = false } = {}) {
    this.T = THREE; this.r = renderer; this.list = []; this.at = -1e9; this.on = true; this.sig = ''; this.phone = matchMedia('(max-width: 640px)'); this.touch = [0, 0, 0]; this.coarse = coarse; const T = THREE, v2 = () => ({ value: new T.Vector2() }), v4 = () => ({ value: new T.Vector4() });
    const mat = (fragmentShader, uniforms, vertexShader = VS, o = {}) => new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o });
    this.mCopy = mat('uniform sampler2D tC; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tC, vUv).rgb, 1.0); }', { tC: { value: null } });
    this.mSoft = mat('uniform sampler2D tC; uniform vec2 px; varying vec2 vUv; void main() { vec3 c = texture2D(tC, vUv).rgb * 4.0; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0); c += texture2D(tC, vUv + o * px).rgb * 2.0; } c += (texture2D(tC, vUv + vec2(px.x, 0.0) * 2.0).rgb + texture2D(tC, vUv - vec2(px.x, 0.0) * 2.0).rgb + texture2D(tC, vUv + vec2(0.0, px.y) * 2.0).rgb + texture2D(tC, vUv - vec2(0.0, px.y) * 2.0).rgb); gl_FragColor = vec4(c / 16.0, 1.0); }', { tC: { value: null }, px: v2() });
    this.mGlass = mat(`uniform sampler2D tA, tB; uniform vec2 view, half2; uniform vec4 look; uniform vec3 touch; varying vec2 vP, vS;
      // how far outside the edge, and which way out
      vec3 edge(vec2 p) { float r = look.x; vec2 q = abs(p) - half2 + r, s = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0), m = max(q, 0.0); float l = length(m); vec2 n = l > 0.001 && q.x > 0.0 && q.y > 0.0 ? m / l : q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0); return vec3(min(max(q.x, q.y), 0.0) + l - r, n * s); }
      vec3 seen(vec2 at, float soft) { vec2 u = vec2(at.x / view.x, 1.0 - at.y / view.y); return mix(texture2D(tA, u).rgb, texture2D(tB, u).rgb, soft); }
      void main() {
        vec3 e = edge(vP); float d = e.x, a = clamp(0.5 - d / fwidth(d), 0.0, 1.0), big = look.z; vec2 n = e.yz;
        // a breath of shade below, so that it floats
        float under = edge(vP - vec2(0.0, 3.0)).x, shade = (1.0 - a) * 0.075 * exp(-max(under, 0.0) * max(under, 0.0) / 60.0);
        if (a <= 0.0) { gl_FragColor = vec4(vec3(0.10, 0.11, 0.13), shade * look.y); return; }
        float w = min(mix(15.0, 20.0, big), min(half2.x, half2.y) * 0.92), x = clamp(1.0 + d / w, 0.0, 1.0), si = x * x, ti = asin(min(si, 0.995)), bend = tan(ti - asin(si / 1.5)) * w * 1.25; vec2 to = -n * bend; float soft = mix(0.30, 0.92, big);
        vec3 c = vec3(seen(vS + to * 0.93, soft).r, 0.0, seen(vS + to * 1.08, soft).b); c.g = seen(vS + to, soft).g;
        float g = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = clamp(mix(vec3(g), c, 1.35), 0.0, 1.0); c = mix(c, vec3(1.0), mix(0.30, 0.66, big) - 0.10 * x * x);
        // light on the edge: from the upper left, and out again at the lower right; a hair of shade between
        float l = dot(n, normalize(vec2(-0.55, -0.83))), rim = smoothstep(-2.0, -0.7, d), inner = smoothstep(-7.0, -1.0, d), lip = 0.35 + 0.65 * max(pow(max(l, 0.0), 2.0), 0.75 * pow(max(-l, 0.0), 3.0));
        c = mix(c, c * vec3(0.90, 0.915, 0.935), inner * (1.0 - rim) * (0.35 + 0.65 * max(-l, 0.0))); c = mix(c, vec3(1.0), rim * lip); c *= 1.0 - 0.10 * smoothstep(-0.9, 0.0, d);
        c += touch.z * 0.16 * exp(-dot(vS - touch.xy, vS - touch.xy) / 2600.0); gl_FragColor = vec4(mix(vec3(0.10, 0.11, 0.13), min(c, 1.0), a), (a + shade) * look.y); }`,
      { tA: { value: null }, tB: { value: null }, view: v2(), half2: v2(), mid: v2(), look: v4(), touch: { value: new T.Vector3() } }, 'uniform vec2 view, half2, mid; varying vec2 vP, vS; void main() { vP = position.xy * (half2 + 22.0); vS = mid + vP; vec2 u = vS / view * 2.0 - 1.0; gl_Position = vec4(u.x, -u.y, 0.0, 1.0); }', { transparent: true, side: T.DoubleSide, extensions: { derivatives: true } });
    this.cam = new T.Camera(); this.one = new T.Scene(); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.quad = new T.Mesh(g); this.quad.frustumCulled = false; this.one.add(this.quad); this.size = new T.Vector2();
    // a finger lights the glass where it lies
    const at = (e, z) => { this.touch[0] = e.clientX; this.touch[1] = e.clientY; this.want = z; if (z) this.at = -1e9; }; addEventListener('pointerdown', (e) => at(e, e.target.closest && e.target.closest('.lg') ? 1 : 0), { passive: true, capture: true }); addEventListener('pointermove', (e) => { if (this.want) at(e, 1); }, { passive: true, capture: true }); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { this.want = 0; }, { passive: true, capture: true });
    for (const k of ['transitionrun', 'animationstart', 'click']) addEventListener(k, () => { this.at = -1e9; }, { passive: true, capture: true });
  }
  // which pieces there are (looked up again now and then, and whenever something starts to move), and where they are in this frame
  look(now) {
    if (now - this.at > 220) { this.at = now; const l = this.on ? [...document.querySelectorAll(SEL + (this.phone.matches ? PHONE : ''))].filter((e) => !(e.parentElement && e.parentElement.closest('.lg') && e.parentElement.closest(SEL))) : []; const had = this.els || []; for (const e of had) if (!l.includes(e)) e.classList.remove('lg'); for (const e of l) e.classList.add('lg'); this.els = l; }
    this.list = this.els.length ? measure(this.els, innerWidth, innerHeight) : []; const big = this.list.filter((p) => p.big > 0.5 && p.a > 0.3), sig = big.map((p) => [p.x, p.y, p.w, p.h].map(round).join()).join('|'); if (sig !== this.sig) { this.sig = sig; this.hide(big); } return this.list.length;
  }
  // what lies wholly or partly under a sheet goes away while it is there; signs on the map end at its edge
  hide(big) {
    for (const e of document.querySelectorAll(FLOAT)) { const r = e.getBoundingClientRect(), hit = r.width > 0 && big.some((p) => p.e !== e && !p.e.contains(e) && !e.contains(p.e) && min(p.x + p.w, r.right) - max(p.x, r.left) > 2 && min(p.y + p.h, r.bottom) - max(p.y, r.top) > 2); e.classList.toggle('under', hit); }
    const W = innerWidth, H = innerHeight, cut = big.length ? `path(evenodd, "M0 0H${W}V${H}H0Z${big.map((p) => `M${round(p.x)} ${round(p.y)}h${round(p.w)}v${round(p.h)}h${-round(p.w)}z`).join('')}")` : ''; for (const e of document.querySelectorAll(TAGS)) e.style.clipPath = cut;
  }
  // names that are written over the map end at the glass too
  holes(g, dpr) { if (!this.list.length) return; g.save(); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.beginPath(); for (const p of this.list) if (p.a > 0.3) g.roundRect(p.x, p.y, p.w, p.h, p.r); g.fill(); g.restore(); }
  pass(m, to) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.one, this.cam); }
  // where the finished frame goes, if there is any glass in it
  target(now = performance.now()) {
    if (!this.look(now)) return null; const T = this.T; this.r.getDrawingBufferSize(this.size); const { x: w, y: h } = this.size; if (!this.full || this.full.width !== w || this.full.height !== h) { this.free(); const rt = (k) => { const t = new T.WebGLRenderTarget(max(1, round(w / k)), max(1, round(h / k)), { depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); t.texture.generateMipmaps = false; return t; }, d = max(1, this.r.getPixelRatio()); this.full = rt(1); this.small = [2 * d, 4 * d, 8 * d, 4 * d].map(rt); } return this.full;
  }
  draw() {
    const r = this.r, was = r.autoClear, S = this.small, W = innerWidth, H = innerHeight; r.autoClear = false; let from = this.full; S.forEach((t, i) => { const u = this.mSoft.uniforms; u.tC.value = from.texture; const k = i === 3 ? 0.75 : 1; u.px.value.set(k / from.width, k / from.height).multiplyScalar(i ? 1 : r.getPixelRatio()); this.pass(this.mSoft, t); from = t; });
    this.mCopy.uniforms.tC.value = this.full.texture; this.pass(this.mCopy, null); const u = this.mGlass.uniforms; u.tA.value = S[0].texture; u.tB.value = S[3].texture; u.view.value.set(W, H); this.touch[2] += ((this.want || 0) - this.touch[2]) * 0.18; u.touch.value.set(...this.touch);
    for (const p of this.list) { u.half2.value.set(p.w / 2, p.h / 2); u.mid.value.set(p.x + p.w / 2, p.y + p.h / 2); u.look.value.set(p.r, p.a, p.big, 0); this.mGlass.uniformsNeedUpdate = true; this.pass(this.mGlass, null); } r.autoClear = was;
  }
  free() { if (this.full) for (const t of [this.full, ...this.small]) t.dispose(); this.full = null; }
}
