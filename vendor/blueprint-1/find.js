// The lines of a shape, as somebody would see them who has to draw it: found once, from nothing but its triangles. Plain
// numbers in, plain numbers out, so that it can be done in a worker, away from the page.
//
// There are two sorts. FOLDS are always there, wherever the shape is looked at from: where it is folded, where it ends, and
// where it goes over into another material. They are found here, joined into long lines, and each point of them knows how
// far along its line it is, so that a line can be drawn from its beginning, or dashed.
// BENDS are the triangles of the round parts. Where a round part turns away from whoever looks there is a line as well,
// its outline, but a different one from every side: that one is worked out on the graphics chip, for every picture (draw.js).
export const RANK = { edge: 0, end: 1, seam: 2 }; // a fold; where a surface ends; where the material changes
export const SHEAF = 8, WIDE = 2048, EACH = 12; // triangles of the round parts to a sheaf; how wide the picture is that keeps them, four points to a triangle; and numbers to a sheaf: its middle, how far it reaches, how it faces, how far the most crooked of it is from that (as a sine), its group, and half its size
export const FREE = 65535, FINE = 2e4; // (how far it is from one line to the next is told in twentieths of a millimetre; this far is as good as endless)

const rad = Math.PI / 180;
// a number for each pair or triple of numbers, in an open table: hundreds of thousands of them in a few milliseconds
const spread = (a, b, c, d) => { let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791) ^ Math.imul(d, 2654435761); h ^= h >>> 15; h = Math.imul(h, 2246822519); return (h ^ (h >>> 13)) >>> 0; };
const roomFor = (n) => { let s = 1024; while (s < n * 2) s *= 2; return s; };
// a direction as two numbers: the way round an eight-sided shape and back (0, 0 is ahead)
export function packed(x, y, z, out, o) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / s, v = y / s;
  if (z < 0) { const a = u; u = (1 - Math.abs(v)) * (a >= 0 ? 1 : -1); v = (1 - Math.abs(a)) * (v >= 0 ? 1 : -1); }
  out[o] = Math.round(u * 32767); out[o + 1] = Math.round(v * 32767);
}
// two numbers of ten bits each woven into one, so that what is near in both is near in that
const woven = (a, b) => { let n = 0; for (let i = 0; i < 10; i++) n += ((a >> i) & 1) * 4 ** i + ((b >> i) & 1) * 2 * 4 ** i; return n; };

// position: xyz for each corner; normal: the direction it is shaded in, `stride` numbers for each corner, of any length; index: three
// corners for each triangle; group(corner): which piece it belongs to, a whole number (no line joins two pieces); stuff(corner): what it is made of;
// meant(corner): whether a change of material there is one that is to be drawn.
// round: degrees up to which two faces that are shaded as one are one round thing, however few faces it is made of; crease: degrees
// from which on two faces that are shaded differently meet in an edge; weld: metres within which two corners are one;
// sliver: metres; a triangle that is less wide has no direction that means anything.
export function linesOf({ position: P, normal: N, stride = 3, index: I, group = () => 0, stuff = () => 0, meant = () => true }, { round = 66, crease = 14, weld = 5e-5, sliver = 2e-4 } = {}) {
  const n = P.length / 3, T = I.length / 3;

  // which corners are one and the same point of the same piece
  const at = new Int32Array(n), size = roomFor(n), slots = new Int32Array(size).fill(-1), who = []; let many = 0;
  for (let v = 0; v < n; v++) {
    const x = Math.round(P[v * 3] / weld), y = Math.round(P[v * 3 + 1] / weld), z = Math.round(P[v * 3 + 2] / weld), g = group(v); let h = spread(x, y, z, g) & (size - 1);
    for (;;) {
      const w = slots[h]; if (w < 0) { slots[h] = many; who.push(v); at[v] = many++; break; }
      const o = who[w]; if (Math.round(P[o * 3] / weld) === x && Math.round(P[o * 3 + 1] / weld) === y && Math.round(P[o * 3 + 2] / weld) === z && group(o) === g) { at[v] = w; break; }
      h = (h + 1) & (size - 1);
    }
  }

  // which way each triangle faces
  const F = new Float32Array(T * 3), flat = new Uint8Array(T);
  for (let t = 0; t < T; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z), wx = vx - ux, wy = vy - uy, wz = vz - uz; if (l < 1e-11 || l < sliver * Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, wx * wx + wy * wy + wz * wz))) { flat[t] = 1; continue; } // (so thin that nobody can say where it faces)
    F[t * 3] = x / l; F[t * 3 + 1] = y / l; F[t * 3 + 2] = z / l;
  }

  // every edge once, with the two triangles that meet in it; a triangle's side is its number times three and which of the three
  const room = roomFor(T * 2), table = new Int32Array(room).fill(-1), most = T * 3, A = new Int32Array(most), B = new Int32Array(most), one = new Int32Array(most).fill(-1), two = new Int32Array(most).fill(-1), more = new Uint8Array(most), edgeOf = new Int32Array(most).fill(-1); let edges = 0;
  for (let t = 0; t < T; t++) {
    if (flat[t]) continue;
    for (let k = 0; k < 3; k++) {
      const p = at[I[t * 3 + k]], q = at[I[t * 3 + ((k + 1) % 3)]]; if (p === q) continue; const i = Math.min(p, q), j = Math.max(p, q); let h = spread(i, j, 0, 0) & (room - 1);
      for (;;) {
        const e = table[h]; if (e < 0) { table[h] = edges; A[edges] = i; B[edges] = j; edgeOf[t * 3 + k] = edges; one[edges++] = t * 3 + k; break; }
        if (A[e] === i && B[e] === j) { edgeOf[t * 3 + k] = e; if (two[e] < 0) two[e] = t * 3 + k; else more[e] = 1; break; }
        h = (h + 1) & (room - 1);
      }
    }
  }

  // which of them are lines
  const normalAt = (v, out) => { const o = v * stride, x = N[o], y = N[o + 1], z = N[o + 2], l = Math.sqrt(x * x + y * y + z * z) || 1; out[0] = x / l; out[1] = y / l; out[2] = z / l; return out; };
  const na = [0, 0, 0], nb = [0, 0, 0], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sharp = Math.cos(round * rad), differs = Math.cos(crease * rad), line = [], rank = [], turned = [], bite = [], lineOf = new Int32Array(edges).fill(-1);
  const isLine = (e, r, along, d) => { lineOf[e] = line.length; line.push(e); rank.push(r); turned.push(along); bite.push(1 - d); };
  for (let e = 0; e < edges; e++) {
    const s = one[e], t = two[e]; if (t < 0) { isLine(e, RANK.end, 1, -1); continue; }
    const fs = ((s / 3) | 0) * 3, ft = ((t / 3) | 0) * 3, p = I[s], q = I[fs + ((s + 1) % 3)], p2 = I[t], q2 = I[ft + ((t + 1) % 3)], along = at[p] === at[p2] ? -1 : 1; // (two triangles wound the same way go along their common edge in opposite ways; one that does not is seen from behind)
    const d = along * (F[fs] * F[ft] + F[fs + 1] * F[ft + 1] + F[fs + 2] * F[ft + 2]); if (more[e] || d < sharp) { isLine(e, RANK.edge, along, d); continue; }
    // (what the model shades as one round thing is one, be it made of eight faces: only where the shading breaks is there an edge)
    const [u, v, x, y] = along > 0 ? [p, q2, q, p2] : [p, p2, q, q2]; if (d < differs && Math.min(dot(normalAt(u, na), normalAt(v, nb)), dot(normalAt(x, na), normalAt(y, nb))) < differs) { isLine(e, RANK.edge, along, d); continue; }
    if (stuff(p) !== stuff(p2) && meant(p)) isLine(e, RANK.seam, along, 1);
  }

  // Joined end to end where exactly one goes on from another, and not round a corner. Each long line begins at its end that
  // is farthest ahead (+z), a closed one at its point farthest ahead: whatever is drawn is drawn from the front to the back.
  const L = line.length, from = new Int32Array(many), next = new Int32Array(L * 2), count = new Uint8Array(many), left = new Uint8Array(L);
  const px = (w, c) => P[who[w] * 3 + c], way = (l, side) => { const i = side ? B[line[l]] : A[line[l]], j = side ? A[line[l]] : B[line[l]], x = px(j, 0) - px(i, 0), y = px(j, 1) - px(i, 1), z = px(j, 2) - px(i, 2), s = Math.sqrt(x * x + y * y + z * z) || 1; return [x / s, y / s, z / s]; };
  const join = () => { from.fill(-1); next.fill(-1); count.fill(0); for (let l = 0; l < L; l++) if (!left[l]) for (const [side, w] of [[0, A[line[l]]], [1, B[line[l]]]]) { next[l * 2 + side] = from[w]; from[w] = l * 2 + side; if (count[w] < 255) count[w]++; } };
  // (A slit in a surface is no end of it: two ends that leave one point in the same direction are its two sides, and nobody would see it.)
  join(); for (let w = 0; w < many; w++) if (count[w] > 1) for (let a = from[w]; a >= 0; a = next[a]) for (let b = next[a]; b >= 0; b = next[b]) if (rank[a >> 1] === RANK.end && rank[b >> 1] === RANK.end && dot(way(a >> 1, a & 1), way(b >> 1, b & 1)) > 0.985) left[a >> 1] = left[b >> 1] = 1;
  join();
  const goesOn = (l, side) => { // from the end `side` of line l: the end of the line that takes over there, or -1
    const w = side ? B[line[l]] : A[line[l]]; if (count[w] !== 2) return -1; const a = from[w], b = next[a], o = (a >> 1) === l ? b : a;
    return dot(way(l, side), way(o >> 1, o & 1)) < (rank[l] === RANK.seam && rank[o >> 1] === RANK.seam ? 0.35 : -0.5) ? o : -1; // (where a material changes it goes from triangle to triangle, round any corner)
  };
  const ends = new Float32Array(L * 6), sides = new Int16Array(L * 4), what = new Uint16Array(L * 4), run = new Float32Array(L * 4), done = Uint8Array.from(left), chain = new Int32Array(L), strong = []; let chains = 0;
  for (let l0 = 0; l0 < L; l0++) {
    if (done[l0]) continue;
    // to one end of it, or once round
    let l = l0, side = 0; for (let guard = 0; guard <= L; guard++) { const o = goesOn(l, side); if (o < 0 || (o >> 1) === l0) break; l = o >> 1; side = 1 - (o & 1); }
    const list = []; let k = l, s = side; for (;;) { done[k] = 1; list.push(k * 2 + s); const o = goesOn(k, 1 - s); if (o < 0 || done[o >> 1]) break; k = o >> 1; s = o & 1; } // (s: the end of each that comes first)
    const start = (o) => (o & 1 ? B[line[o >> 1]] : A[line[o >> 1]]), end = (o) => (o & 1 ? A[line[o >> 1]] : B[line[o >> 1]]);
    let order = list; const closed = list.length > 2 && start(list[0]) === end(list[list.length - 1]);
    if (closed) { let first = 0, best = -Infinity; list.forEach((o, i) => { const z = px(start(o), 2); if (z > best) { best = z; first = i; } }); order = [...list.slice(first), ...list.slice(0, first)]; } else if (px(start(list[0]), 2) < px(end(list[list.length - 1]), 2)) order = list.map((o) => o ^ 1).reverse();
    // A line that goes to and fro with the triangles it runs along is drawn as it was meant, straight on.
    const path = [...order.map(start), end(order[order.length - 1])].map((w) => [px(w, 0), px(w, 1), px(w, 2)]), kind = rank[order[0] >> 1]; let flips = 0, was = null;
    if (kind && order.length > 4) for (let i = 1; i < order.length; i++) { const a = way(order[i - 1] >> 1, order[i - 1] & 1), b = way(order[i] >> 1, order[i] & 1), c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; if (was && dot(c, c) > 0.03 && dot(c, was) < 0) flips++; was = c; }
    if (kind === RANK.seam && order.reduce((all, o, i) => all + Math.hypot(...path[i].map((v, c) => path[i + 1][c] - v)), 0) < 0.12) { for (const o of order) left[o >> 1] = 1; continue; } // (a speck of another material)
    if (flips > 2 && flips > order.length * 0.12) for (let go = 0; go < 10; go++) for (let i = 1; i < path.length - 1; i++) for (let c = 0; c < 3; c++) path[i][c] += ((path[i - 1][c] + path[i + 1][c]) / 2 - path[i][c]) * 0.5;
    const long = order.map((o, i) => Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1], path[i + 1][2] - path[i][2])); let gone = 0, sum = 0; const whole = long.reduce((all, l) => all + l, 0), ahead = path[0][2];
    for (let at = 0; at < order.length; at++) {
      const o = order[at], i = o >> 1, e = line[i], a = start(o), s1 = ((one[e] / 3) | 0) * 3, t = two[e];
      ends.set(path[at], i * 6); ends.set(path[at + 1], i * 6 + 3);
      packed(F[s1], F[s1 + 1], F[s1 + 2], sides, i * 4); if (t < 0) packed(-F[s1], -F[s1 + 1], -F[s1 + 2], sides, i * 4 + 2); else { const t1 = ((t / 3) | 0) * 3, k2 = turned[i]; packed(k2 * F[t1], k2 * F[t1 + 1], k2 * F[t1 + 2], sides, i * 4 + 2); } // (beyond the end of a surface it faces the other way: so it always counts as an outline)
      what[i * 4] = group(who[a]); what[i * 4 + 1] = rank[i]; what[i * 4 + 2] = what[i * 4 + 3] = FREE; run[i * 4] = gone; gone += long[at]; run[i * 4 + 1] = gone; run[i * 4 + 2] = whole; run[i * 4 + 3] = ahead; chain[i] = chains; sum += bite[i] * long[at];
    }
    strong.push(Math.round((sum / (whole || 1)) * 6) * 100 + Math.min(99, whole * 25)); chains++;
  }

  // How far it is from each line, straight across the surface on either side of it, to the next one, if that is the stronger of
  // the two: where a pen has no room for both, the weaker is left out.
  const wide = 0.06, walk = (e, side) => {
    let t = (side / 3) | 0, k = side % 3, far = 0; const i = I[t * 3 + k] * 3, j = I[t * 3 + ((k + 1) % 3)] * 3; let x = (P[i] + P[j]) / 2, y = (P[i + 1] + P[j + 1]) / 2, z = (P[i + 2] + P[j + 2]) / 2;
    let nx = F[t * 3], ny = F[t * 3 + 1], nz = F[t * 3 + 2], ux = P[j] - P[i], uy = P[j + 1] - P[i + 1], uz = P[j + 2] - P[i + 2], l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1, dx = (ny * uz - nz * uy) / l, dy = (nz * ux - nx * uz) / l, dz = (nx * uy - ny * ux) / l; // (across, into the triangle)
    for (let guard = 0; guard < 40 && far < wide; guard++) {
      let best = Infinity, out = -1, ox = 0, oy = 0, oz = 0;
      for (let m = 1; m < 3; m++) { const s = (k + m) % 3, a = I[t * 3 + s] * 3, b = I[t * 3 + ((s + 1) % 3)] * 3, ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2], qx = ey * nz - ez * ny, qy = ez * nx - ex * nz, qz = ex * ny - ey * nx, den = dx * qx + dy * qy + dz * qz; if (den <= 1e-12) continue; const r = Math.max(0, ((P[a] - x) * qx + (P[a + 1] - y) * qy + (P[a + 2] - z) * qz) / den); if (r < best) { best = r; out = s; ox = qx; oy = qy; oz = qz; } }
      if (out < 0) return null; far += best; x += dx * best; y += dy * best; z += dz * best; const g = edgeOf[t * 3 + out]; if (g < 0) return null; if (lineOf[g] >= 0 && !left[lineOf[g]]) return g === e ? null : [far, lineOf[g]];
      const over = one[g] === t * 3 + out ? two[g] : one[g]; if (over < 0) return null;
      // on into the next triangle, as straight as if both lay flat
      const ol = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1, across = (dx * ox + dy * oy + dz * oz) / ol, a = I[t * 3 + out] * 3, b = I[t * 3 + ((out + 1) % 3)] * 3; let ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2]; const el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1; ex /= el; ey /= el; ez /= el; const alongIt = dx * ex + dy * ey + dz * ez;
      t = (over / 3) | 0; k = over % 3; nx = F[t * 3]; ny = F[t * 3 + 1]; nz = F[t * 3 + 2]; const c = I[t * 3 + k] * 3, d = I[t * 3 + ((k + 1) % 3)] * 3; ux = P[d] - P[c]; uy = P[d + 1] - P[c + 1]; uz = P[d + 2] - P[c + 2]; l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
      dx = ((ny * uz - nz * uy) / l) * across + ex * alongIt; dy = ((nz * ux - nx * uz) / l) * across + ey * alongIt; dz = ((nx * uy - ny * ux) / l) * across + ez * alongIt;
    }
    return null;
  };
  for (let l = 0; l < L; l++) for (let s = 0; s < 2 && !left[l]; s++) {
    const side = (s ? two : one)[line[l]]; if (side < 0) continue; const met = walk(line[l], side); if (!met) continue; const mine = chain[l], its = chain[met[1]]; if (mine === its) continue;
    if (strong[its] > strong[mine] || (strong[its] === strong[mine] && its < mine)) what[l * 4 + 2 + s] = Math.min(FREE - 1, Math.round(met[0] * FINE));
  }

  // (without those that were left out)
  let kept = 0; for (let l = 0; l < L; l++) if (!left[l]) { if (l > kept) { ends.copyWithin(kept * 6, l * 6, l * 6 + 6); sides.copyWithin(kept * 4, l * 4, l * 4 + 4); what.copyWithin(kept * 4, l * 4, l * 4 + 4); run.copyWithin(kept * 4, l * 4, l * 4 + 4); } kept++; }

  // the round parts: every triangle whose corners do not face the same way; and after them the flat ones, which only a cut through the shape asks for
  const bent = [], plain = [], nc = [0, 0, 0];
  for (let t = 0; t < T; t++) { if (flat[t]) continue; normalAt(I[t * 3], na); normalAt(I[t * 3 + 1], nb); normalAt(I[t * 3 + 2], nc); (Math.min(dot(na, nb), dot(nb, nc), dot(nc, na)) < 0.99999 ? bent : plain).push(t); }
  let far = 1e-6; for (let i = 0; i < P.length; i++) far = Math.max(far, Math.abs(P[i])); const grain = 32767 / far;
  // They lie in sheaves, each of one group and of triangles that face much the same way: so whoever draws them can tell of a whole sheaf at
  // once that there is no outline in it (draw.js). For a flat one it matters where it is and not how it faces: a plane cuts it or does not.
  const facing = (t) => { const o = [0, 0]; packed(F[t * 3], F[t * 3 + 1], F[t * 3 + 2], o, 0); return woven(Math.round(((o[0] + 32767) / 65534) * 1023), Math.round(((o[1] + 32767) / 65534) * 1023)); }, lies = (t) => Math.round(((P[I[t * 3] * 3] + P[I[t * 3 + 1] * 3] + P[I[t * 3 + 2] * 3]) / (6 * far) + 0.5) * 1048575);
  const sheaves = (list, by) => { const order = Float64Array.from(list, (t) => (group(I[t * 3]) * 1048576 + by(t)) * T + t).sort(), out = []; for (const o of order) { const t = o % T; // (both are whole numbers of twenty bits, so all three go into one, which is sorted much faster)
    const last = out[out.length - 1]; if (!last || last.length === SHEAF || group(I[last[0] * 3]) !== group(I[t * 3])) out.push([t]); else last.push(t); } return out; };
  const sorted = sheaves(bent, facing), all = [...sorted, ...sheaves(plain, lies)], rows = Math.ceil((all.length * SHEAF * 4) / WIDE), data = new Int16Array(WIDE * rows * 4), each = new Float32Array(all.length * EACH);
  all.forEach((sheaf, s) => {
    const mid = [0, 0, 0], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], ways = [], n = [0, 0];
    // (a triangle: its corners, three numbers each; behind the first its group; how it is shaded at the first behind the other two, and at those in the last four)
    sheaf.forEach((t, k) => { const o = (s * SHEAF + k) * 16; data[o + 3] = group(I[t * 3]); for (let c = 0; c < 3; c++) {
      const v = I[t * 3 + c]; for (let d = 0; d < 3; d++) { const p = P[v * 3 + d]; data[o + c * 4 + d] = Math.round(p * grain); lo[d] = Math.min(lo[d], p); hi[d] = Math.max(hi[d], p); }
      normalAt(v, na); ways.push([...na]); for (let d = 0; d < 3; d++) mid[d] += na[d]; packed(na[0], na[1], na[2], n, 0); if (c) data.set(n, o + 10 + c * 2); else { data[o + 7] = n[0]; data[o + 11] = n[1]; }
    } });
    const l = Math.hypot(...mid) || 1, axis = mid.map((v) => v / l); let least = 1; for (const w of ways) least = Math.min(least, dot(w, axis));
    each.set([...lo.map((v, c) => (v + hi[c]) / 2), Math.hypot(...lo.map((v, c) => hi[c] - v)) / 2, ...axis, least <= 0 ? 2 : Math.sqrt(1 - Math.min(1, least) ** 2), group(I[sheaf[0] * 3]), ...lo.map((v, c) => (hi[c] - v) / 2)], s * EACH);
  });
  return { folds: { count: kept, ends: ends.slice(0, kept * 6), sides: sides.slice(0, kept * 4), what: what.slice(0, kept * 4), run: run.slice(0, kept * 4), chains }, bends: { count: all.length, round: sorted.length, data, rows, each, far } };
}
// The stores of numbers in it, for handing them over without a copy.
export const storesOf = ({ folds, bends }) => [folds.ends, folds.sides, folds.what, folds.run, bends.data, bends.each].map((a) => a.buffer);
