// The weather and the ground of the whole world, for /api/hazards. All of it open data, none of it needs a key; every answer says what was known at
// that moment, so the timeline can go back through it.
//   rain(h)      rain and snow in the hour h (hours since 1970), or now: from the radars where there are any (RainViewer's picture of the world's weather
//                radars, the last two hours, every ten minutes; for personal and small use, with their name and a link), and everywhere else from the
//                weather satellites (PDIR-Now, hourly since 2000, 60 north to 60 south, about ten minutes after the hour; Center for Hydrometeorology and
//                Remote Sensing, University of California, Irvine)
//   fires(day)   what burned that UTC day, seen by the VIIRS instrument of NOAA-20 (NASA GIBS / FIRMS), since 2020
//   volcanoes()  the volcanoes of the Smithsonian's and the USGS's weekly report
//   storms(t)    hurricanes, typhoons and cyclones, with the way they came (NASA EONET, from the Joint Typhoon Warning Center and the National Hurricane Center)
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { decode } from '../mvt.js';
import { keep } from './_keep.js';
const gunzip = promisify(zlib.gunzip), UA = { 'user-agent': 'grounded-viewer (non-commercial)', accept: '*/*' }, HOUR = 3600, DAY = 86400, MIN = 60000, RAD = Math.PI / 180, r2 = (v) => Math.round(v * 100) / 100;
const get = async (u, ms = 25000) => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw Object.assign(new Error(`${r.status} from ${new URL(u).host}`), { code: r.status }); return r; };
const bytes = async (u, ms) => Buffer.from(await (await get(u, ms)).arrayBuffer());

// ---- rain. The picture: a byte for each of RW x RH pixels on the map's own projection (Web Mercator, 2048 pixels round the world, from its row ROW0: 75 north
// to 60 south), 0 = dry, else how hard it rains, on a scale where every doubling is a step of the same size
export const RW = 2048, ROW0 = 364, RH = 1090, HARD = 40; // HARD: the mm an hour that are as hard as it gets
const latOf = (row) => Math.atan(Math.sinh(Math.PI * (1 - 2 * row / RW))) / RAD, STEP = 252 / Math.log2(1 + HARD);
export const level = (mm) => (mm > 0.12 ? Math.max(4, Math.min(252, Math.round(Math.log2(1 + mm) * STEP / 4) * 4)) : 0);
// the satellites' file: 3000 rows from 60 N, 9000 columns from Greenwich eastwards, whole numbers of 1/100 mm an hour, -9999 where nothing is known
const SW = 9000, SH = 3000;
export function shrink(a) {
  const out = new Uint8Array(RW * RH), sum = new Float64Array(RW), col = Int32Array.from({ length: RW + 1 }, (_, i) => Math.round(i * SW / RW)), rowAt = (j) => Math.round((60 - latOf(ROW0 + j)) * SH / 120);
  for (let j = 0; j < RH; j++) { const y0 = rowAt(j), y1 = Math.min(SH, Math.max(y0 + 1, rowAt(j + 1))); if (y0 < 0 || y0 >= SH) continue; sum.fill(0); const edge = Math.min(1, (60 - Math.abs(latOf(ROW0 + j + 0.5))) / 2.5); // (it ends softly at 60 degrees)
    for (let y = y0; y < y1; y++) { const at = y * SW + SW / 2; for (let i = 0; i < RW; i++) { let s = 0; for (let x = col[i], e = col[i + 1]; x < e; x++) { const v = a[at + x - (x >= SW / 2 ? SW : 0)]; if (v > 0) s += v; } sum[i] += s; } }
    for (let i = 0; i < RW; i++) if (sum[i]) out[j * RW + i] = level(sum[i] / 100 / ((y1 - y0) * (col[i + 1] - col[i])) * edge); }
  return out;
}
async function satellite(h) { // null: there is none (yet)
  const d = new Date(h * HOUR * 1000).toISOString(); let b; try { b = await bytes(`https://persiann.eng.uci.edu/CHRSdata/PDIRNow/PDIRNow1hourly/${d.slice(0, 4)}/pdirnow1h${d.slice(2, 4)}${d.slice(5, 7)}${d.slice(8, 10)}${d.slice(11, 13)}.bin.gz`); } catch (e) { if (e.code === 404) return null; throw e; }
  const raw = await gunzip(b); if (raw.length !== SW * SH * 2) throw new Error('an unusual rain file'); return shrink(new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))); // (cut short while it was being written)
}
const pack = (px) => zlib.gzipSync(px, { level: 6 }).toString('base64'), unpack = (s) => new Uint8Array(zlib.gunzipSync(Buffer.from(s, 'base64')));
// the newest hour there is: they come seven to ten minutes after it ended
const newest = (now) => { const want = Math.floor((now - 480) / HOUR) - 1; return keep('w:sat:' + want, 20 * MIN, 360 * MIN, async () => { for (let h = want; h > want - 4; h--) { const px = await satellite(h); if (px) return { h, z: pack(px) }; } throw new Error('no satellite picture'); }).then((v) => ({ h: v.h, px: unpack(v.z) })); };

// ---- the radars: tiles of 512 x 512 pixels, four round the world, in the colours of a published table: how strong the echo is (dBZ), from 12 up
const BLUE = 'd6c88faa dacc93b4 ded097be 88ddee 6cd1eb 51c5e8 36bae5 1baee2 00a3e0 009ad5 0091ca 0088bf 007fb4 0077aa 0070a3 00699c 006295 005b8e 005588 005180 004e78 004a70 004768 ffee00 ffe000 ffd200 ffc500 ffb700 ffaa00 ff9f00 ff9500 ff8b00 ff8100 ff4400 f23600 e62800 d91b00 cd0d00 c10000 a80000 8f0000 760000 5d0000 ffaaff ff9fff ff95ff ff8bff ff81ff ff77ff ff6cff ff62ff ff58ff ff4eff ffffff'.split(' ');
const ECHO = new Map(BLUE.map((c, i) => [parseInt((c + 'ff').slice(0, 8), 16), level((10 ** ((12 + i) / 10) / 200) ** 0.625)]));
export function png(b) { // eight bits, four channels, not interlaced: all these tiles are
  let w = 0, h = 0; const L = []; if (b.readUInt32BE(0) !== 0x89504e47) throw new Error('not a picture'); for (let i = 8; i + 8 <= b.length;) { const n = b.readUInt32BE(i), k = b.toString('latin1', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n); if (k === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 8 || d[9] !== 6 || d[12]) throw new Error('an unusual picture'); } else if (k === 'IDAT') L.push(d); i += 12 + n; }
  const z = zlib.inflateSync(Buffer.concat(L)), s = w * 4, o = Buffer.alloc(s * h);
  for (let y = 0, p = 0; y < h; y++) { const f = z[p++], r = y * s; for (let x = 0; x < s; x++) { const a = x > 3 ? o[r + x - 4] : 0, u = y ? o[r + x - s] : 0; let v = z[p++]; if (f === 1) v += a; else if (f === 2) v += u; else if (f === 3) v += (a + u) >> 1; else if (f === 4) { const c = x > 3 && y ? o[r + x - s - 4] : 0, q = a + u - c, i = Math.abs(q - a), j = Math.abs(q - u), k = Math.abs(q - c); v += i <= j && i <= k ? a : j <= k ? u : c; } o[r + x] = v; } }
  return { w, h, o };
}
async function mosaic(url, of) { // the rows of the picture, from the tiles they lie in
  const out = new Uint8Array(RW * RH); await Promise.all([0, 1, 2].flatMap((ty) => [0, 1, 2, 3].map(async (tx) => { const { w, h, o } = png(await bytes(url(tx, ty), 12000)); if (w !== 512 || h !== 512) throw new Error('an unusual tile');
    for (let y = Math.max(0, ROW0 - ty * 512); y < 512 && ty * 512 + y < ROW0 + RH; y++) { const at = (ty * 512 + y - ROW0) * RW + tx * 512; for (let x = 0; x < 512; x++) out[at + x] = of(o.readUInt32BE((y * 512 + x) * 4)); } }))); return out;
}
// where there are radars, 0 to 255, soft at the edge
export function soften(c, R = 9) { let a = Float32Array.from(c); for (let n = 0; n < 2; n++) { const b = new Float32Array(a.length), k = 2 * R + 1;
    for (let j = 0; j < RH; j++) { let s = 0; const r = j * RW; for (let i = -R; i <= R; i++) s += a[r + ((i + RW) % RW)]; for (let i = 0; i < RW; i++) { b[r + i] = s / k; s += a[r + ((i + R + 1) % RW)] - a[r + ((i - R + RW) % RW)]; } }
    const s = new Float32Array(RW), row = (j) => Math.min(RH - 1, Math.max(0, j)) * RW; for (let j = -R; j <= R; j++) for (let i = 0; i < RW; i++) s[i] += b[row(j) + i]; for (let j = 0; j < RH; j++) for (let i = 0; i < RW; i++) { a[j * RW + i] = s[i] / k; s[i] += b[row(j + R + 1) + i] - b[row(j - R) + i]; } }
  return Uint8Array.from(a, (v) => Math.min(255, Math.max(0, (v - 128) * 2.02))); }
const covered = () => keep('w:cov', 1440 * MIN, 14400 * MIN, async () => pack(soften(await mosaic((x, y) => `https://tilecache.rainviewer.com/v2/coverage/0/512/2/${x}/${y}/0/0_0.png`, (c) => ((c & 255) < 128 ? 255 : 0))))).then(unpack);
async function radars(t) { // the picture nearest to t, at most ten minutes away; null: too long ago
  const j = await (await get('https://api.rainviewer.com/public/weather-maps.json', 8000)).json(), L = (j.radar && j.radar.past) || [], f = L.reduce((a, b) => (!a || Math.abs(b.time - t) < Math.abs(a.time - t) ? b : a), null); if (!f || Math.abs(f.time - t) > 1500) return null;
  let odd = 0, seen = 0; const px = await mosaic((x, y) => `https://tilecache.rainviewer.com${f.path}/512/2/${x}/${y}/2/0_0.png`, (c) => { if ((c & 255) < 0xa6) return 0; seen++; const v = ECHO.get(c); if (v === undefined) odd++; return v || 0; }); if (odd > 500 && odd > seen / 5) throw new Error('unknown radar colours'); return { t: f.time, px: clean(px) };
}
// a radar also sees birds, masts and other radars, as lone dots and thin spokes: an echo counts when at least four of the eight pixels round it are wet
export function clean(a) { const out = new Uint8Array(a.length); for (let j = 1; j < RH - 1; j++) for (let i = 1, k = j * RW + 1; i < RW - 1; i++, k++) if (a[k] && (a[k - 1] > 0) + (a[k + 1] > 0) + (a[k - RW] > 0) + (a[k + RW] > 0) + (a[k - RW - 1] > 0) + (a[k - RW + 1] > 0) + (a[k + RW - 1] > 0) + (a[k + RW + 1] > 0) > 3) out[k] = a[k]; return out; }
export const blend = (sat, rad, cov) => { if (!rad) return sat; const out = new Uint8Array(RW * RH); for (let i = 0; i < out.length; i++) { const w = cov ? cov[i] : 255, v = (rad[i] * w + (sat ? sat[i] : 0) * (255 - w)) / 255; out[i] = v < 3 ? 0 : (Math.round(v) + 2) & 252; } return out; };
// as it goes out, packed with gzip: sixteen bytes (the satellites' hour and the radars' moment in unix seconds, 0 for none; width, height, first row, 0), then the picture
const file = (h, t, px) => { const b = Buffer.alloc(16); b.writeUInt32LE(h ? h * HOUR : 0, 0); b.writeUInt32LE(t, 4); b.writeUInt16LE(RW, 8); b.writeUInt16LE(RH, 10); b.writeUInt16LE(ROW0, 12); return zlib.gzipSync(Buffer.concat([b, px]), { level: 7 }); };
async function made(h, now) { // h: that hour; none: now
  const late = !h || now - h * HOUR < 3.5 * HOUR, [S, R, C] = await Promise.allSettled([h ? satellite(h).then((px) => (px ? { h, px } : late ? newest(now) : null)) : newest(now), late ? radars(h ? Math.min(now, h * HOUR + 1800) : now) : null, late ? covered() : null]);
  for (const [who, x] of [['satellites', S], ['radars', R], ['coverage', C]]) if (x.reason) console.warn('rain,', who + ':', x.reason.message);
  const s = S.value, r = C.value ? R.value : null; if (!s && !r) { if (S.reason) throw S.reason; return null; } return file(s ? s.h : 0, r ? r.t : 0, blend(s && s.px, r && r.px, C.value)); // (either one alone is better than none)
}
export async function rain(h, now = Date.now() / 1000) { if (h) return made(h, now); return Buffer.from(await keep('w:now', 9 * MIN, 180 * MIN, async () => (await made(0, now)).toString('base64')), 'base64'); }

// ---- fires: thousands of glowing pixels a day, put together into the places that burn. -> [lat, lon, megawatts, last seen (unix)]
export function burning(pts, since = 0, cell = 0.4, least = 90) {
  const C = new Map(), had = new Set();
  for (const p of pts) { const la = p.LATITUDE, lo = p.LONGITUDE, mw = +p.FRP, m = /^(\d\d):?(\d\d)/.exec(p.ACQ_TIME || ''), t = m ? Date.parse(p.ACQ_DATE + 'T' + m[1] + ':' + m[2] + ':00Z') / 1000 : NaN; if (la == null || lo == null || !(mw > 0) || !(t >= since) || p.CONFIDENCE === 'low') continue; const id = la + ',' + lo + ',' + t; if (had.has(id)) continue; had.add(id); // (the two tiles overlap)
    const a = Math.floor(la / cell), k = a + ':' + Math.floor(lo * Math.cos((a + 0.5) * cell * RAD) / cell); let c = C.get(k); if (!c) C.set(k, c = { by: new Map(), t: 0, la: 0, lo: 0, s: 0 }); const pass = Math.floor(t / 7200); c.by.set(pass, (c.by.get(pass) || 0) + mw); c.t = Math.max(c.t, t); c.la += la * mw; c.lo += lo * mw; c.s += mw; }
  return [...C.values()].map((c) => [r2(c.la / c.s), r2(c.lo / c.s), Math.round(Math.max(...c.by.values())), c.t]).filter((c) => c[2] >= least).sort((a, b) => b[2] - a[2]).slice(0, 600);
}
const glow = async (day) => (await Promise.all([0, 1].map(async (x) => { let b = await bytes(`https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/VIIRS_NOAA20_Thermal_Anomalies_375m_All/default/${day}/500m/0/0/${x}.mvt`); if (b[0] === 31 && b[1] === 139) b = await gunzip(b); return Object.values(decode(new Uint8Array(b.buffer, b.byteOffset, b.length))).flat().map((q) => q.p); }))).flat();
// today is not over, so it gets what burned in the last 24 hours
export async function fires(day, now = Date.now() / 1000) {
  if (day < iso(now)) return burning(await glow(day)); const [a, b] = await Promise.allSettled([glow(iso(now - DAY)), glow(iso(now))]); if (!a.value && !b.value) throw a.reason; return burning([...(a.value || []), ...(b.value || [])], now - DAY);
}

// ---- volcanoes. -> [lat, lon, name, country, 1 new activity | 0 it goes on]
export function weekly(xml) {
  const out = []; for (const b of xml.split('<item>').slice(1)) { const t = /<title>([\s\S]*?)<\/title>/.exec(b), p = /<georss:point>\s*(-?[\d.]+)\s+(-?[\d.]+)/.exec(b), m = t && /^\s*(.+?)\s*\(([^()]*)\)\s*-\s*Report for .+?-\s*([^-]+?)\s*$/.exec(t[1].replace(/\s+/g, ' ')); if (m && p) out.push([+(+p[1]).toFixed(3), +(+p[2]).toFixed(3), m[1].slice(0, 40), m[2].slice(0, 30), /new/i.test(m[3]) ? 1 : 0]); } return out;
}
export const volcanoes = () => keep('w:volc', 30 * MIN, 4320 * MIN, async () => { const v = weekly(await (await get('https://volcano.si.edu/news/WeeklyVolcanoRSS.xml')).text()); if (!v.length) throw new Error('a week without volcanoes'); return v; });

// ---- storms with a name: [name, [[unix, lat, lon, knots], ...]], those that were there within a day of t
export function tracks(j, t) {
  const out = []; for (const e of j.events || []) { const P = []; for (const g of e.geometry || []) { const c = g.type === 'Point' && g.coordinates, at = Date.parse(g.date) / 1000; if (c && Number.isFinite(at)) P.push([at, r2(c[1]), r2(c[0]), Math.round(g.magnitudeUnit === 'kts' ? g.magnitudeValue : 0)]); }
    P.sort((a, b) => a[0] - b[0]); if (P.length && P[0][0] <= t + DAY && P[P.length - 1][0] >= t - DAY) out.push([String(e.title || 'Storm').slice(0, 40), P.slice(-80)]); } return out;
}
const iso = (s) => new Date(s * 1000).toISOString().slice(0, 10);
export const storms = (t) => keep('w:storms:' + iso(t), 20 * MIN, 1440 * MIN, async () => tracks(await (await get(`https://eonet.gsfc.nasa.gov/api/v3/events?category=severeStorms&status=all&start=${iso(t - DAY)}&end=${iso(t + DAY)}`)).json(), t), t > Date.now() / 1000 - DAY);
