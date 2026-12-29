// One airport, live, on the map: the aircraft really on and around it (/api/airport?do=live), moved smoothly between their reports, the
// airport's own cars, its gates, and the names of its runways and flights. The ground is the map's own (tiles.js draws the runways,
// taxiways, aprons and terminals); only where OpenStreetMap has no airport yet are its runways drawn here, from OurAirports.
// Nothing is invented: an aircraft that stops reporting fades out where it was last heard.
// The page hands in its own three.js, map and aircraft model; this file imports nothing, so it loads on demand.
//   const A = openAirport({ THREE, parent, camera, near, placeLL, up, heroGeometry, paint, casts, L, coarse, accent, mark, codeOf, lenOf, say })
//   A.setLive(j) · A.update(now, dt, skip) · A.shade(hex) -> how much of an aircraft is drawn here (the map draws the rest) · A.extra(Z) names
//   A.pick(x, y) · A.seen(inside) how many are drawn where inside(x, y, z) says yes · A.counts() · A.describe(a) · A.leave() then A.dispose() · A.meshes, A.x, A.z, A.box
const INK = 0x23272e, KT = 0.514444, FT = 0.3048, D2R = Math.PI / 180;
const CAT = { A1: 9, A2: 17, A3: 38, A4: 47, A5: 66, A7: 14, B1: 8, B2: 20, B4: 4, B6: 4 }; // metres nose to tail by ADS-B size class, when the type is not in the list
const LEN = { A388: 73, B748: 76, B744: 71, B77W: 74, B77L: 64, B772: 64, B789: 63, B788: 57, B78X: 68, A359: 67, A35K: 74, A333: 64, A332: 59, A339: 64, B763: 55, B764: 61, B752: 47, B753: 54,
  A321: 44, A21N: 44, A320: 38, A20N: 38, A319: 34, A19N: 34, B739: 42, B39M: 42, B738: 40, B38M: 40, B737: 34, B37M: 36, BCS3: 39, BCS1: 35, E190: 36, E195: 39, E75L: 32, E75S: 32, E170: 30, CRJ9: 36, CRJ7: 32, CRJ2: 27, E145: 30, AT76: 27, AT72: 27, DH8D: 33, MD11: 61, DC10: 55, A306: 54, B712: 38, C172: 8, C208: 13, PC12: 14, GLF5: 29, GLF6: 30, C17: 53, H60: 20 };

export function openAirport(o) {
  const T = o.THREE, L = o.L, cam = o.camera, root = new T.Group(), near = o.near || ((x) => x); root.name = 'airport'; o.parent.add(root);
  // metres (x east, y north) to the map's own units, from the map's projection at this spot
  const O = o.placeLL(L.lat, L.lon), E = o.placeLL(L.lat, L.lon + 1000 / L.mlon), N = o.placeLL(L.lat + 1000 / L.mlat, L.lon);
  const ex = (E[0] - O[0]) / 1000, ey = (E[1] - O[1]) / 1000, nx = (N[0] - O[0]) / 1000, ny = (N[1] - O[1]) / 1000, U = Math.hypot(ex, ey);
  const lx = (x, y) => ex * x + nx * y, lz = (x, y) => -(ey * x + ny * y), up = (m) => (m < 0.5 ? 0 : (o.up ? o.up(m / FT) : m * U * 1.6) * Math.min(1, m / 90)); // (heights as the map draws them, from the ground up)
  const stand = () => { root.position.set(near(O[0]), 0, -O[1]); }; stand();
  const put = (obj, order) => { obj.renderOrder = order; obj.frustumCulled = false; root.add(obj); return obj; };

  // ---- the runways, where the map has none: a strip of real width, and its centre line
  if (L.src !== 'osm') {
    const pos = [], mid = [];
    for (const r of L.rw) { const p = r.p, w = Math.max(18, r.w) / 2; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3], d = Math.hypot(bx - ax, by - ay); if (d < 0.5) continue; const px = -(by - ay) / d * w, py = (bx - ax) / d * w;
      for (const [x, y] of [[ax + px, ay + py], [ax - px, ay - py], [bx - px, by - py], [ax + px, ay + py], [bx - px, by - py], [bx + px, by + py]]) pos.push(lx(x, y), 0, lz(x, y)); mid.push(lx(ax, ay), 0, lz(ax, ay), lx(bx, by), 0, lz(bx, by)); } }
    const geo = (a) => new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(a), 3));
    const strip = put(new T.Mesh(geo(pos), new T.MeshBasicMaterial({ color: 0xd0cdc4, side: T.DoubleSide })), 4), line = put(new T.LineSegments(geo(mid), new T.LineBasicMaterial({ color: 0xffffff })), 5); strip.position.y = 1.2 * U; line.position.y = 2 * U;
  }
  // ---- its gates: a dot each, and close up their names
  let dots = null; const gates = L.gt.length ? L.gt : L.pk;
  if (gates.length) { const pos = new Float32Array(gates.length * 3); gates.forEach((g, i) => { pos[i * 3] = lx(g[0], g[1]); pos[i * 3 + 2] = lz(g[0], g[1]); });
    dots = put(new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(pos, 3)), new T.PointsMaterial({ color: 0xf4623a, size: 1, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false })), 8); dots.position.y = 1.6 * U; }

  // ---- the aircraft, and the airport's own cars
  const CAP = 400, VANS = 96, planeG = o.heroGeometry(), vanG = o.vanGeometry ? o.vanGeometry() : new T.BoxGeometry(1, 0.4, 0.44).translate(0, 0.2, 0), white = () => (o.painted ? o.painted() : new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 }));
  const planes = put(new T.InstancedMesh(planeG, o.paint ? o.paint() : new T.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }), CAP), 0), vans = put(new T.InstancedMesh(vanG, white(), VANS), 0);
  for (const m of [planes, vans]) { m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(m.count * 3).fill(1), 3); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.count = 0; if (o.casts) o.casts(m); }
  const AC = new Map(), lost = new Set(), cInk = new T.Color(INK), cRest = new T.Color(0x9ea4ad), cMark = new T.Color(o.accent || 0xf4623a), cVan = new T.Color(0xf2b632), C = new T.Color();
  const M4 = new T.Matrix4(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), P3 = new T.Vector3(), S3 = new T.Vector3(), YA = new T.Vector3(0, 1, 0), ZA = new T.Vector3(0, 0, 1), V = new T.Vector3();
  let mark = o.mark || '', sel = '', lastSrc = '', lastOk = false, lastAt = 0, on = 1, said = [];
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
      let a = AC.get(hex); lost.delete(hex);
      if (!a) { a = { hex, ...fix, fx: [fix], yaw: (fix.hdg ?? fix.trk ?? 0), seen: now, gone: 0, k: 0, go: fix.g && fix.v < 1.5 * KT ? 0 : 1, still: fix.v < 1 ? now : 0, at: { x: 0, y: 0, z: 0 }, s: 0, up: false }; AC.set(hex, a); continue; }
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
  const pxu = () => innerHeight * cam.zoom / (cam.top - cam.bottom), soft = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  // every frame. skip(hex): an aircraft the map is drawing itself just now (picked up, or picked out)
  function update(now = performance.now(), dt = 0.016, skip = null) {
    stand(); const ppm = pxu() * U, minPx = o.coarse ? 15 : 14; let n = 0, c = 0; // never smaller than this on screen, and true to size once you are close
    if (dots) { dots.material.opacity = 0.62 * on * soft(0.035, 0.16, ppm); dots.visible = dots.material.opacity > 0.01; dots.material.size = Math.min(7, 1.6 + ppm * 2.2) * (o.dpr ? o.dpr() : 1); }
    for (const a of AC.values()) {
      if (now - a.seen > 26000 && !a.gone) a.gone = now; if (a.gone && now - a.gone > 1800) { AC.delete(a.hex); if (a.g) lost.add(a.hex); continue; }
      const want = on && !a.gone && !(skip && skip(a.hex)) ? 1 : 0; a.k += (want - a.k) * (1 - Math.exp(-dt * 7)); if (Math.abs(want - a.k) < 0.004) a.k = want; a.up = a.k > 0.01; if (!a.up) continue;
      const p = at(a, now), f = p.f, turn = f.g && f.v < 2 * KT ? f.hdg ?? f.trk : f.v > 20 * KT ? f.trk ?? f.hdg : f.hdg ?? f.trk; if (turn != null) { const d = ((turn - a.yaw + 540) % 360) - 180; a.yaw = (a.yaw + d * Math.min(1, dt * 4) + 360) % 360; }
      const sn = Math.sin(a.yaw * D2R), cs = Math.cos(a.yaw * D2R), yaw = Math.atan2(-lz(sn, cs), lx(sn, cs)), ground = 0.5 * U; Q.setFromAxisAngle(YA, yaw);
      if (a.veh) { if (c >= VANS) { a.up = false; continue; } const s = Math.max(5.5, 4.5 / ppm) * U * a.k; M4.compose(P3.set(lx(p.x, p.y), ground, lz(p.x, p.y)), Q, S3.setScalar(s)); vans.setMatrixAt(c, M4); vans.setColorAt(c++, cVan); a.up = false; continue; }
      if (n >= CAP) { a.up = false; continue; } const pitch = p.h < 0.5 ? 0 : Math.max(-0.2, Math.min(0.28, Math.atan2(f.vr, Math.max(30, f.v)) * 1.4)); if (pitch) Q.multiply(Q2.setFromAxisAngle(ZA, pitch));
      const len = LEN[a.type] || (o.lenOf && o.lenOf(a.type)) || CAT[a.cat] || 16, s = Math.max(len, minPx / ppm) * U * (0.3 + 0.7 * a.k), y = up(p.h) + ground;
      M4.compose(P3.set(lx(p.x, p.y), y + s * 0.082, lz(p.x, p.y)), Q, S3.setScalar(s)); planes.setMatrixAt(n, M4);
      a.go += ((a.g && a.v < 1.5 * KT ? 0 : 1) - a.go) * Math.min(1, dt * 2.5); planes.setColorAt(n++, a.hex === sel || a.hex === mark ? cMark : C.copy(cRest).lerp(cInk, a.go)); // what is standing still is drawn lighter, so what moves is what you see
      a.at.x = root.position.x + P3.x; a.at.y = y; a.at.z = root.position.z + P3.z; a.s = s;
    }
    planes.count = n; vans.count = c; for (const m of [planes, vans]) { m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; m.visible = m.count > 0; }
    while (due.length && due[0].t <= now) { const d = due.shift(); said.unshift(d); said.length = Math.min(said.length, 4); if (o.say && on) o.say(d.s); }
  }
  // the names: flights beside their aircraft, the runways at their ends, and close up the gates (names.js finds them room)
  const ends = []; for (const r of L.rw) { const e = String(r.ref || '').split('/').filter(Boolean), p = r.p, n = p.length; if (e.length !== 2 || n < 4) continue;
    const h0 = Math.atan2(p[n - 2] - p[0], p[n - 1] - p[1]) / D2R, a0 = Math.abs(((parseInt(e[0], 10) * 10 - h0 + 540) % 360) - 180) < 90 ? 0 : 1; // which name belongs to the first end: the one you read rolling away from it
    if (!ends.some((q) => q.t === e[a0])) ends.push({ t: e[a0], x: p[0], y: p[1] }, { t: e[1 - a0], x: p[n - 2], y: p[n - 1] }); }
  function extra(Z) {
    const out = []; if (!on || Z < 11.4) return out; const X = root.position.x, Y = root.position.z, k = pxu();
    for (const e of ends) out.push({ k: 'rwy', s: e.t, x: X + lx(e.x, e.y), z: Y + lz(e.x, e.y), p: 7 });
    for (const a of AC.values()) { if (!a.up || !a.cs || a.k < 0.6) continue; const own = a.hex === sel || a.hex === mark; out.push({ k: own ? 'plane1' : 'plane', s: code(a.cs), x: a.at.x, y: a.at.y, z: a.at.z, ref: a.at, p: own ? 0 : a.g ? (a.v > 2 * KT ? 5 : 9) : 6, dy: -(9 + Math.min(26, a.s * k * 0.34)), id: a.hex }); }
    if (Z > 15.6) for (const g of L.gt) if (g[2]) out.push({ k: 'gate', s: g[2], x: X + lx(g[0], g[1]), z: Y + lz(g[0], g[1]), p: 16, dy: 8 });
    return out;
  }
  const proj = (p) => { V.set(p.x, p.y, p.z).project(cam); return [(V.x + 1) / 2 * innerWidth, (1 - V.y) / 2 * innerHeight]; };
  // the aircraft under a point (screen pixels), or null
  function pick(px, py) { let best = null, bd = o.coarse ? 30 : 18; const k = pxu(); for (const a of AC.values()) { if (!a.up || a.k < 0.5) continue; const [x, y] = proj(a.at), d = Math.max(0, Math.hypot(x - px, y - py) - a.s * k * 0.3); if (d < bd) { bd = d; best = a; } } return best ? describe(best) : null; }
  function describe(a) {
    const kt = Math.round(a.v / KT), rw = a.g ? rwyAt(a.x, a.y, a.trk) : null, g = a.g && a.v < 1 * KT ? gateAt(a.x, a.y) : null;
    const doing = !a.g ? `${(Math.round(a.h / FT / 50) * 50).toLocaleString('en-US')} ft above the field, ${a.vr > 1.5 ? 'climbing' : a.vr < -1.5 ? 'descending' : 'level'}, ${kt} kt`
      : a.v < 1 * KT ? (g ? `parked${g[2] ? ' at gate ' + g[2] : ' at a gate'}` : rw ? `holding on runway ${rw}` : 'stopped') : rw ? (kt >= 40 ? `rolling on runway ${rw}, ${kt} kt` : `on runway ${rw}, ${kt} kt`) : `taxiing, ${kt} kt`;
    return { hex: a.hex, cs: a.cs, name: a.cs ? code(a.cs) : a.reg || 'An aircraft', type: a.type, reg: a.reg, doing };
  }
  function counts() { let air = 0, moving = 0, parked = 0; for (const a of AC.values()) { if (a.veh || a.gone) continue; if (!a.g) air++; else if (a.v >= 1.5 * KT) moving++; else parked++; } return { air, moving, parked, src: lastSrc, ok: lastOk, age: lastAt ? performance.now() - lastAt : Infinity }; }
  // the field's long axis (its longest runway), its middle and its two half-sizes along and across that axis (metres), so the page can frame it
  const box = (() => { let best = null, bl = 0; for (const r of L.rw) { const p = r.p, n = p.length, l = Math.hypot(p[n - 2] - p[0], p[n - 1] - p[1]); if (l > bl) { bl = l; best = r; } }
    const p = best ? best.p : [0, 0, 1, 0], n = p.length, ax = (p[n - 2] - p[0]) / (bl || 1), ay = (p[n - 1] - p[1]) / (bl || 1); let a0 = Infinity, a1 = -Infinity, c0 = Infinity, c1 = -Infinity;
    const see = (q) => { for (let i = 0; i + 1 < q.length; i += 2) { const a = q[i] * ax + q[i + 1] * ay, c = -q[i] * ay + q[i + 1] * ax; a0 = Math.min(a0, a); a1 = Math.max(a1, a); c0 = Math.min(c0, c); c1 = Math.max(c1, c); } };
    L.rw.forEach((r) => see(r.p)); L.tm.forEach((t) => see(t.p)); if (!(a1 > a0)) { a0 = c0 = -900; a1 = c1 = 900; } const am = (a0 + a1) / 2, cm = (c0 + c1) / 2, mx = am * ax - cm * ay, my = am * ay + cm * ax;
    return { dx: lx(ax, ay) / U, dz: lz(ax, ay) / U, x: O[0] + lx(mx, my), z: -O[1] + lz(mx, my), along: (a1 - a0) / 2 + 160, across: (c1 - c0) / 2 + 160 }; })();
  function dispose() { root.removeFromParent(); root.traverse((x) => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); if (x.isInstancedMesh) x.dispose(); }); AC.clear(); }
  return { root, meshes: [planes, vans], x: box.x, z: box.z, box, U, setLive, update, extra, pick, counts, describe, dispose, said: () => said, seen: (inside) => { let n = 0; for (const a of AC.values()) if (a.up && a.k > 0.5 && inside(a.at.x, a.at.y, a.at.z)) n++; return n; }, shade: (hex) => { const a = AC.get(hex); return a ? (on && a.gone && a.g ? 1 : a.k) : on && lost.has(hex) ? 1 : 0; }, // (an aircraft that fell silent on the ground here is not brought back by the map's older list while the airport is open)
    leave: () => { on = 0; }, setMark: (h) => { mark = h || ''; }, setSel: (h) => { sel = h || ''; }, list: () => [...AC.values()] };
}
