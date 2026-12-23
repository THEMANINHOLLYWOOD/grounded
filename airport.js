// One airport, drawn only when someone goes in: a light wireframe of its real layout (/api/airport: OpenStreetMap, or the
// OurAirports runways where the map has nothing) and the aircraft really on and around it (/api/airport?do=live), moved smoothly
// between their reports. Nothing is invented: an aircraft that stops reporting fades out where it was last heard.
// The page hands in its own three.js, camera, map projection and aircraft model; this file imports nothing, so it loads on demand.
const INK = 0x16181d, KT = 0.514444, FT = 0.3048, D2R = Math.PI / 180;
const CAT = { A1: 9, A2: 17, A3: 38, A4: 47, A5: 66, A7: 14, B1: 8, B2: 20, B4: 4, B6: 4 }; // metres nose to tail by ADS-B size class, when the type is not in the list
const LEN = { A388: 73, B748: 76, B744: 71, B77W: 74, B77L: 64, B772: 64, B789: 63, B788: 57, B78X: 68, A359: 67, A35K: 74, A333: 64, A332: 59, A339: 64, B763: 55, B764: 61, B752: 47, B753: 54,
  A321: 44, A21N: 44, A320: 38, A20N: 38, A319: 34, A19N: 34, B739: 42, B39M: 42, B738: 40, B38M: 40, B737: 34, B37M: 36, BCS3: 39, BCS1: 35, E190: 36, E195: 39, E75L: 32, E75S: 32, E170: 30, CRJ9: 36, CRJ7: 32, CRJ2: 27, E145: 30, AT76: 27, AT72: 27, DH8D: 33, MD11: 61, DC10: 55, A306: 54, B712: 38 };

export function openAirport(o) {
  const T = o.THREE, L = o.L, cam = o.camera, scene = new T.Scene(), root = new T.Group(); scene.add(root); if (o.light) o.light(scene);
  // metres (x east, y north) to the map's own units, from the map's projection at this spot
  const O = o.placeLL(L.lat, L.lon), E = o.placeLL(L.lat, L.lon + 1000 / L.mlon), N = o.placeLL(L.lat + 1000 / L.mlat, L.lon);
  const ex = (E[0] - O[0]) / 1000, ey = (E[1] - O[1]) / 1000, nx = (N[0] - O[0]) / 1000, ny = (N[1] - O[1]) / 1000, U = Math.hypot(ex, ey);
  const lx = (x, y) => ex * x + nx * y, lz = (x, y) => -(ey * x + ny * y);
  root.position.set(O[0], 0, -O[1]); root.updateMatrixWorld(true);
  const flatMat = (color, opacity = 1) => new T.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthTest: false, depthWrite: false, side: T.DoubleSide });
  const lineMat = (opacity) => new T.LineBasicMaterial({ color: INK, transparent: true, opacity, depthTest: false, depthWrite: false });
  const geo = (pos, idx) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); if (idx) g.setIndex(idx); return g; };
  const put = (obj, order) => { obj.renderOrder = order; obj.frustumCulled = false; root.add(obj); return obj; };
  // a strip of real width along a line
  function strips(list, widthOf) {
    const pos = [];
    for (const it of list) { const p = it.p, w = widthOf(it) / 2;
      for (let i = 0; i + 3 < p.length; i += 2) { let ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3]; const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy); if (d < 0.5) continue;
        const ux = dx / d, uy = dy / d, px = -uy * w, py = ux * w, k = w * 0.5; if (i > 0) { ax -= ux * k; ay -= uy * k; } if (i + 5 < p.length) { bx += ux * k; by += uy * k; }
        const q = [[ax + px, ay + py], [ax - px, ay - py], [bx - px, by - py], [ax + px, ay + py], [bx - px, by - py], [bx + px, by + py]];
        for (const [x, y] of q) pos.push(lx(x, y), 0, lz(x, y)); } }
    return geo(pos);
  }
  function fills(polys) {
    const pos = [];
    for (const p of polys) { const c = []; for (let i = 0; i + 1 < p.length - 2; i += 2) c.push(new T.Vector2(p[i], p[i + 1])); if (c.length < 3) continue;
      let tri = []; try { tri = T.ShapeUtils.triangulateShape(c, []); } catch { tri = []; }
      for (const t of tri) for (const k of t) pos.push(lx(c[k].x, c[k].y), 0, lz(c[k].x, c[k].y)); }
    return geo(pos);
  }
  function loops(polys, h = 0, posts = false) { // outlines, as line segments; with posts, the upright edges of a box too
    const pos = [];
    for (const p of polys) for (let i = 0; i + 3 < p.length; i += 2) {
      pos.push(lx(p[i], p[i + 1]), h, lz(p[i], p[i + 1]), lx(p[i + 2], p[i + 3]), h, lz(p[i + 2], p[i + 3]));
      if (posts) pos.push(lx(p[i], p[i + 1]), 0, lz(p[i], p[i + 1]), lx(p[i], p[i + 1]), h, lz(p[i], p[i + 1])); }
    return geo(pos);
  }
  const VEX = 1.6, hU = (m) => m * U * VEX; // heights are drawn a little taller than true, so a climb reads
  if (L.bd.length) put(new T.LineSegments(loops(L.bd), lineMat(0.16)), 1);
  if (L.ap.length) put(new T.Mesh(fills(L.ap), flatMat(0xf1f2f4)), 2);
  if (L.tw.length) put(new T.Mesh(strips(L.tw, (t) => t.w), flatMat(0xdcdfe4)), 3);
  put(new T.Mesh(strips(L.rw, (r) => r.w), flatMat(0xaeb3bb)), 4);
  put(new T.LineSegments(loops(L.rw.map((r) => r.p)), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false })), 5);
  const tms = L.tm.map((t) => t.p);
  if (tms.length) { put(new T.Mesh(fills(tms), flatMat(0xe9ebee)), 6); put(new T.LineSegments(loops(tms, 0), lineMat(0.5)), 7); put(new T.LineSegments(loops(tms, hU(16), true), lineMat(0.34)), 7); }
  if (L.gt.length || L.pk.length) { const pos = []; for (const g of L.gt.length ? L.gt : L.pk) pos.push(lx(g[0], g[1]), 0, lz(g[0], g[1]));
    put(new T.Points(geo(pos), new T.PointsMaterial({ color: 0xf4623a, size: 1.8 * (o.dpr || 1), sizeAttenuation: false, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false })), 8); }

  // ---- the aircraft ----
  const CAP = 400, planeG = o.heroGeometry();
  const planes = put(new T.InstancedMesh(planeG, o.paint ? o.paint() : new T.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }), CAP), 12); if (o.track) o.track(planes);
  planes.instanceColor = new T.InstancedBufferAttribute(new Float32Array(CAP * 3), 3); planes.count = 0;
  const shadows = put(new T.InstancedMesh(new T.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2), flatMat(INK, 0.1), CAP), 10); shadows.count = 0;
  const cars = put(new T.Points(geo(new Array(64 * 3).fill(0)), new T.PointsMaterial({ color: INK, size: 2.5 * (o.dpr || 1), sizeAttenuation: false, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false })), 9); cars.geometry.setDrawRange(0, 0);
  const AC = new Map(), cInk = new T.Color(0x23272e), cRest = new T.Color(0x9ea4ad), cMark = new T.Color(o.accent || 0xf4623a), cSel = new T.Color(0x1f6feb);
  const M4 = new T.Matrix4(), Q = new T.Quaternion(), P3 = new T.Vector3(), S3 = new T.Vector3(), YA = new T.Vector3(0, 1, 0), V = new T.Vector3();
  let mark = o.mark || '', sel = '', lastSrc = '', lastOk = false, lastAt = 0, said = [];
  const DELAY = 6500, due = []; // what is drawn runs this far behind the reports, so an aircraft always moves between two known places and never has to guess ahead and slide back
  const say = (s, now) => due.push({ s, t: now + DELAY });
  const code = (cs) => (o.codeOf ? o.codeOf(cs) : cs);
  const rwyAt = (x, y, trk) => { // the runway under a point, named by the end it is moving toward
    for (const r of L.rw) { const p = r.p, n = p.length; let d = Infinity; for (let i = 0; i + 3 < n; i += 2) { const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0; d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy)); }
      if (d > Math.max(40, r.w)) continue; const ends = String(r.ref || '').split('/').filter(Boolean); if (!ends.length) return '';
      if (trk == null) return ends.join('/'); let best = ends[0], bd = 999; for (const e of ends) { const h = parseInt(e, 10) * 10, dd = Math.abs(((h - trk + 540) % 360) - 180); if (dd < bd) { bd = dd; best = e; } } return best; }
    return null;
  };
  const gateAt = (x, y) => { let best = null, bd = 70; for (const g of L.gt) { const d = Math.hypot(g[0] - x, g[1] - y); if (d < bd) { bd = d; best = g; } } return best; };
  // a new report: keep what is on screen where it is and let it glide to the new truth
  function setLive(j, now = performance.now()) {
    lastOk = !!(j && j.ok); lastSrc = (j && j.src) || ''; if (!j || !Array.isArray(j.ac)) return; lastAt = now;
    for (const r of j.ac) { const hex = r[0]; if (!hex) continue;
      const fix = { x: r[2], y: r[3], h: r[4] * FT, v: r[5] * KT, trk: r[6], hdg: r[7] ?? r[6], t: now - r[10] * 1000, g: !!r[11], vr: (r[12] || 0) * FT / 60, cs: r[1], type: r[8], reg: r[9], veh: !!r[13], cat: r[14] || '' };
      let a = AC.get(hex);
      if (!a) { a = { hex, ...fix, fx: [fix], yaw: (fix.hdg ?? fix.trk ?? 0), born: now, seen: now, gone: 0, still: fix.v < 1 ? now : 0 }; AC.set(hex, a); continue; }
      const wasG = a.g, wasV = a.v, last = a.fx[a.fx.length - 1]; a.seen = now; a.gone = 0;
      if (fix.t <= last.t + 400) { if (fix.x === last.x && fix.y === last.y) continue; fix.t = last.t + 400; } // the same report again, or one out of order
      Object.assign(a, fix); a.fx.push(fix); if (a.fx.length > 5) a.fx.shift();
      if (a.cs && !a.veh) { const name = code(a.cs);
        if (!wasG && a.g) { const rw = rwyAt(a.x, a.y, a.trk); say(`${name} touched down${rw ? ' on ' + rw : ''}`, now); }
        else if (wasG && !a.g) { const rw = rwyAt(a.x, a.y, a.trk); say(`${name} is off the ground${rw ? ' from ' + rw : ''}`, now); }
        else if (a.g && wasV < 40 * KT && a.v >= 40 * KT && rwyAt(a.x, a.y, a.trk)) say(`${name} is rolling on ${rwyAt(a.x, a.y, a.trk)}`, now);
        else if (a.g && wasV >= 2.5 * KT && a.v < 1 * KT) { const g = gateAt(a.x, a.y); if (g) say(`${name} pulled in${g[2] ? ' at gate ' + g[2] : ' at its gate'}`, now); }
        else if (a.g && wasV < 1 * KT && a.v >= 2.5 * KT && a.still && now - a.still > 60000 && gateAt(a.x, a.y)) say(`${name} is pushing back`, now);
      }
      if (a.v < 1 * KT) { if (!a.still) a.still = now; } else a.still = 0;
    }
  }
  const vel = (f) => { const mv = f.trk == null || (f.g && f.v < 1.5 * KT) ? 0 : f.v; return [Math.sin((f.trk || 0) * D2R) * mv, Math.cos((f.trk || 0) * D2R) * mv]; };
  // where an aircraft is drawn: between the two reports either side of (now - DELAY), along a curve that leaves and arrives the way it was heading; past its newest report, carried on a few seconds and no more
  function at(a, now) {
    const F = a.fx, t = now - DELAY, n = F.length; if (t <= F[0].t) return { x: F[0].x, y: F[0].y, h: F[0].g ? 0 : F[0].h, f: F[0] };
    for (let i = 0; i + 1 < n; i++) { const p = F[i], q = F[i + 1]; if (t >= q.t) continue; const T = (q.t - p.t) / 1000, s = (t - p.t) / (q.t - p.t), d = Math.hypot(q.x - p.x, q.y - p.y), [vx, vy] = vel(p), [wx, wy] = vel(q), sp = (Math.hypot(vx, vy) + Math.hypot(wx, wy)) / 2 * T;
      const h = p.g && q.g ? 0 : (p.g ? 0 : p.h) + ((q.g ? 0 : q.h) - (p.g ? 0 : p.h)) * s;
      if (T > 20 || d < 0.4 * sp || d > 2.5 * sp + 30) return { x: p.x + (q.x - p.x) * s, y: p.y + (q.y - p.y) * s, h, f: q }; // the speeds do not fit the distance: a straight line is the honest path
      const s2 = s * s, s3 = s2 * s, a0 = 2 * s3 - 3 * s2 + 1, a1 = (s3 - 2 * s2 + s) * T, b0 = -2 * s3 + 3 * s2, b1 = (s3 - s2) * T;
      return { x: a0 * p.x + a1 * vx + b0 * q.x + b1 * wx, y: a0 * p.y + a1 * vy + b0 * q.y + b1 * wy, h, f: q }; }
    const f = F[n - 1], dt = Math.min(7, (t - f.t) / 1000), [vx, vy] = vel(f), k = dt - dt * dt / 28; // (easing off as the report ages)
    return { x: f.x + vx * k, y: f.y + vy * k, h: f.g ? 0 : Math.max(0, f.h + f.vr * Math.min(dt, 4)), f };
  }
  const pxPerUnit = () => (o.viewH ? o.viewH() : 800) * cam.zoom / (cam.top - cam.bottom);
  const shown = []; // what is drawn this frame, for taps and labels
  function update(now = performance.now(), dt = 0.016) {
    const ppm = pxPerUnit() * U, minPx = o.coarse ? 11 : 10; /* never smaller than this on screen, and true to size once you are close */ let n = 0, c = 0; shown.length = 0; const cp = cars.geometry.attributes.position;
    for (const a of AC.values()) {
      const age = now - a.seen; if (age > 26000) { if (!a.gone) a.gone = now; if (now - a.gone > 1500) { AC.delete(a.hex); continue; } }
      const p = at(a, now), fade = Math.min(1, (now - a.born) / 600) * (a.gone ? Math.max(0, 1 - (now - a.gone) / 1500) : 1);
      if (a.veh) { if (c < 64) { cp.setXYZ(c++, lx(p.x, p.y), 0, lz(p.x, p.y)); } continue; }
      if (n >= CAP) continue;
      const f = p.f, want = f.g && f.v < 2 * KT ? f.hdg ?? f.trk : f.v > 20 * KT ? f.trk ?? f.hdg : f.hdg ?? f.trk; if (want != null) { const d = ((want - a.yaw + 540) % 360) - 180; a.yaw = (a.yaw + d * Math.min(1, dt * 4) + 360) % 360; }
      const len = LEN[a.type] || (o.lenOf && o.lenOf(a.type)) || CAT[a.cat] || 16, s = len * Math.max(1, minPx / (len * ppm)) * U * (0.35 + 0.65 * fade);
      const dx = lx(Math.sin(a.yaw * D2R), Math.cos(a.yaw * D2R)), dz = lz(Math.sin(a.yaw * D2R), Math.cos(a.yaw * D2R)), yaw = Math.atan2(-dz, dx), pitch = p.h < 0.5 ? 0 : Math.max(-0.2, Math.min(0.28, Math.atan2(f.vr, Math.max(30, f.v)) * 1.4));
      Q.setFromAxisAngle(YA, yaw); if (pitch) Q.multiply(new T.Quaternion().setFromAxisAngle(V.set(0, 0, 1), pitch));
      P3.set(lx(p.x, p.y), hU(p.h) + s * 0.07, lz(p.x, p.y)); S3.set(s, s, s); M4.compose(P3, Q, S3); planes.setMatrixAt(n, M4);
      planes.setColorAt(n, a.hex === sel ? cSel : a.hex === mark ? cMark : a.g && a.v < 1.5 * KT ? cRest : cInk); // what is standing still is drawn lighter, so what moves is what you see
      const ss = s * (0.95 + Math.min(1.2, p.h / 500)); Q.identity(); P3.y = 0; S3.set(ss, 1, ss * 0.8); M4.compose(P3, Q, S3); shadows.setMatrixAt(n, M4);
      shown.push({ a, x: P3.x, y: hU(p.h), z: P3.z, s, p }); n++;
    }
    planes.count = shadows.count = n; planes.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true; if (planes.instanceColor) planes.instanceColor.needsUpdate = true;
    cp.needsUpdate = true; cars.geometry.setDrawRange(0, c);
    while (due.length && due[0].t <= now) { const d = due.shift(); said.unshift(d); said.length = Math.min(said.length, 4); if (o.say) o.say(d.s); }
    if (o.labelEl) labels(now);
  }
  // callsigns beside the aircraft, and the runway numbers: only as many as fit without touching each other or the page's own panels
  const LB = []; let lbAt = 0;
  const proj = (x, y, z) => { V.set(x, y, z).applyMatrix4(root.matrixWorld).project(cam); return [(V.x + 1) / 2 * (o.viewW ? o.viewW() : 1200), (1 - V.y) / 2 * (o.viewH ? o.viewH() : 800)]; };
  const ends = []; for (const r of L.rw) { const e = String(r.ref || '').split('/').filter(Boolean), p = r.p, n = p.length; if (e.length !== 2 || n < 4) continue;
    const h0 = Math.atan2(p[n - 2] - p[0], p[n - 1] - p[1]) / D2R, a0 = Math.abs(((parseInt(e[0], 10) * 10 - h0 + 540) % 360) - 180) < 90 ? 0 : 1; // which name belongs to the first end: the one you read rolling away from it
    ends.push({ t: e[a0], x: p[0], y: p[1] }, { t: e[1 - a0], x: p[n - 2], y: p[n - 1] }); }
  function labels(now) {
    if (now - lbAt < 90) return; lbAt = now; const el = o.labelEl, W = o.viewW(), H = o.viewH(), top = o.pad ? o.pad().top : 70, bot = o.pad ? o.pad().bottom : 120, boxes = [], want = [];
    for (const q of shown) { const a = q.a; if (!a.cs || a.gone) continue; const [x, y] = proj(q.x, q.y, q.z); want.push({ k: a.hex, t: code(a.cs), x: x + 11, y: y - 7, w: 0, pr: (a.hex === sel ? 0 : a.hex === mark ? 1 : a.g ? (a.v > 2 * KT ? 2 : 4) : 3), cls: a.hex === sel || a.hex === mark ? 'on' : '' }); }
    for (const e of ends) { const [x, y] = proj(lx(e.x, e.y), 0, lz(e.x, e.y)); want.push({ k: 'r' + e.t + e.x, t: e.t, x: x - 7, y: y - 6, w: 0, pr: 5, cls: 'rw' }); }
    want.sort((a, b) => a.pr - b.pr); let i = 0;
    for (const w of want) { const tw = w.t.length * 6.6 + 4; if (w.x < 6 || w.x + tw > W - 6 || w.y < top || w.y + 13 > H - bot) continue;
      if (boxes.some((b) => w.x < b[2] + 5 && w.x + tw + 5 > b[0] && w.y < b[3] + 3 && w.y + 13 + 3 > b[1])) continue; boxes.push([w.x, w.y, w.x + tw, w.y + 13]);
      let s = LB[i]; if (!s) { s = LB[i] = document.createElement('span'); el.appendChild(s); } if (s.textContent !== w.t) s.textContent = w.t; if (s.className !== w.cls) s.className = w.cls; s.style.transform = `translate(${w.x.toFixed(1)}px,${w.y.toFixed(1)}px)`; s.hidden = false; i++; if (i >= 28) break; }
    for (; i < LB.length; i++) LB[i].hidden = true;
  }
  // the aircraft under a tap (screen pixels), or null
  function pick(px, py) { let best = null, bd = o.coarse ? 30 : 20; for (const q of shown) { const [x, y] = proj(q.x, q.y, q.z), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = q; } } sel = best ? best.a.hex : ''; return best ? describe(best.a) : null; }
  function describe(a) {
    const kt = Math.round(a.v / KT), rw = a.g ? rwyAt(a.x, a.y, a.trk) : null, g = a.g && a.v < 1 * KT ? gateAt(a.x, a.y) : null;
    const doing = !a.g ? `${Math.round(a.h / FT / 50) * 50} ft above the field, ${a.vr > 1.5 ? 'climbing' : a.vr < -1.5 ? 'descending' : 'level'}, ${kt} kt`
      : a.v < 1 * KT ? (g ? `parked${g[2] ? ' at gate ' + g[2] : ' at a gate'}` : rw ? `holding on runway ${rw}` : 'stopped') : rw ? (kt >= 40 ? `rolling on runway ${rw}, ${kt} kt` : `on runway ${rw}, ${kt} kt`) : `taxiing, ${kt} kt`;
    return { hex: a.hex, cs: a.cs, name: a.cs ? code(a.cs) : a.reg || 'An aircraft', type: a.type, reg: a.reg, doing };
  }
  function counts() { let air = 0, moving = 0, parked = 0; for (const a of AC.values()) { if (a.veh || a.gone) continue; if (!a.g) air++; else if (a.v >= 1.5 * KT) moving++; else parked++; } return { air, moving, parked, src: lastSrc, ok: lastOk, age: lastAt ? performance.now() - lastAt : Infinity }; }
  // the field's long axis (its longest runway), its middle and its two half-sizes along and across that axis, so the page can turn and frame it
  const box = (() => { let best = null, bl = 0; for (const r of L.rw) { const p = r.p, n = p.length, l = Math.hypot(p[n - 2] - p[0], p[n - 1] - p[1]); if (l > bl) { bl = l; best = r; } }
    const p = best ? best.p : [0, 0, 1, 0], n = p.length, ax = (p[n - 2] - p[0]) / (bl || 1), ay = (p[n - 1] - p[1]) / (bl || 1); let a0 = Infinity, a1 = -Infinity, c0 = Infinity, c1 = -Infinity;
    const see = (q) => { for (let i = 0; i + 1 < q.length; i += 2) { const a = q[i] * ax + q[i + 1] * ay, c = -q[i] * ay + q[i + 1] * ax; a0 = Math.min(a0, a); a1 = Math.max(a1, a); c0 = Math.min(c0, c); c1 = Math.max(c1, c); } };
    L.rw.forEach((r) => see(r.p)); L.tw.forEach((t) => see(t.p)); L.ap.forEach(see); L.tm.forEach((t) => see(t.p)); const am = (a0 + a1) / 2, cm = (c0 + c1) / 2, mx = am * ax - cm * ay, my = am * ay + cm * ax;
    return { dx: lx(ax, ay) / U, dz: lz(ax, ay) / U, x: O[0] + lx(mx, my), z: -O[1] + lz(mx, my), along: (a1 - a0) / 2 + 180, across: (c1 - c0) / 2 + 180 }; })();
  // the zoom that shows the whole field when its long axis runs up the screen (tall) or across it (wide); el is how far the camera is tipped up from the ground
  const fit = (tall, el = 0.74) => (tall ? Math.min(cam.right / box.across, cam.top / (box.along * Math.sin(el))) : Math.min(cam.right / box.along, cam.top / (box.across * Math.sin(el)))) / U * 0.94;
  function dispose() { scene.traverse((x) => { if (x.geometry && x.geometry !== planeG) x.geometry.dispose(); if (x.material) x.material.dispose(); }); planeG.dispose(); for (const s of LB) s.remove(); LB.length = 0; AC.clear(); }
  return { scene, root, x: box.x, z: box.z, box, U, fit, setLive, update, pick, counts, describe, said: () => said, setMark: (h) => { mark = h || ''; }, clearSel: () => { sel = ''; }, list: () => [...AC.values()], dispose };
}
