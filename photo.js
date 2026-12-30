// photo.js (in the worker, skyland.js): what a square of the Earth looks like from above, out of real photographs. Everywhere: Sentinel-2 without clouds
// (10 metres to a point). Where a country gives its own aerial photographs away they come on top of it, sharp enough for single houses, and take over its
// colours in the large, so that no edge shows where one begins. Water is told apart by the open map, or a photograph's glitter would lie under the real one.
//   shot(d, keep) -> { base, sharp } pictures of d.px by d.px points, or null where there is none
export const CREDIT = [['Sentinel-2 cloudless', 'https://cloudless.eox.at'], ['USGS', 'https://www.usgs.gov/programs/national-geospatial-program/national-map'], ['swisstopo', 'https://www.swisstopo.admin.ch'], ['IGN France', 'https://geoservices.ign.fr'], ['PNOA CC-BY scne.es', 'https://www.scne.es'], ['PDOK', 'https://www.pdok.nl'], ['basemap.at', 'https://basemap.at'], ['GSI Japan', 'https://maps.gsi.go.jp/development/ichiran.html']];
const S2 = (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`, S2MAX = 14;
const wmts = (host, layer) => (z, x, y) => `${host}?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer[0]}&STYLE=${layer[1]}&FORMAT=image/jpeg&TILEMATRIXSET=${layer[2]}&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
// where: [south, west, north, east]
export const LANDS = [
  { id: 'ch', max: 19, where: [[45.8, 5.9, 47.85, 10.55]], url: (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg` },
  { id: 'at', max: 19, where: [[46.35, 9.5, 49.05, 17.2]], url: (z, x, y) => `https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/${z}/${y}/${x}.jpeg` },
  { id: 'nl', max: 19, where: [[50.75, 3.3, 53.6, 7.25]], url: (z, x, y) => `https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/${z}/${x}/${y}.jpeg` },
  { id: 'es', max: 19, where: [[35.9, -9.4, 43.85, 4.4], [27.6, -18.2, 29.5, -13.3]], url: wmts('https://www.ign.es/wmts/pnoa-ma', ['OI.OrthoimageCoverage', 'default', 'GoogleMapsCompatible']) },
  { id: 'fr', max: 19, where: [[42.3, -5.2, 51.1, 8.3], [41.3, 8.5, 43.1, 9.6]], url: wmts('https://data.geopf.fr/wmts', ['ORTHOIMAGERY.ORTHOPHOTOS', 'normal', 'PM']) },
  { id: 'us', max: 16, where: [[24.4, -125, 49.4, -66.9], [51.2, -170, 71.4, -129.9], [18.8, -160.3, 22.3, -154.7], [17.6, -67.4, 18.6, -64.5]], url: (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}` },
  { id: 'jp', max: 18, where: [[24, 122.9, 45.6, 146]], url: (z, x, y) => `https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/${z}/${x}/${y}.jpg` },
];
const lat = (v) => (2 * Math.atan(Math.exp((0.5 - v) * 2 * Math.PI)) - Math.PI / 2) * 180 / Math.PI;
// which of them can have a square z/x/y of the world
export function lands(z, x, y) { const n = 2 ** z, w = x / n * 360 - 180, e = (x + 1) / n * 360 - 180, no = lat(y / n), s = lat((y + 1) / n); return LANDS.filter((L) => L.where.some((b) => s < b[2] && no > b[0] && w < b[3] && e > b[1])); }
export const SHARP = 13; // from this zoom on a square is drawn from the aerial photographs
const small = () => new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true }); let peek = null;
// a photograph that is nothing but white is none
function blank(b) { peek ||= small(); peek.drawImage(b, 0, 0, 8, 8); const p = peek.getImageData(0, 0, 8, 8).data; for (let i = 0; i < 256; i += 4) if (p[i] < 250 || p[i + 1] < 250 || p[i + 2] < 250) return false; return true; }
async function get(url) { const r = await fetch(url, { signal: AbortSignal.timeout(9000) }); if (r.status === 404 || r.status === 400 || r.status === 204) return null; if (!r.ok) throw new Error('photo ' + r.status); const b = await createImageBitmap(await r.blob()); return blank(b) ? null : b; }
export function photos(keep) {
  const S = keep(60, (u) => get(u)), L = keep(60, async (z, x, y) => { for (const c of lands(z, x, y)) { try { const b = await get(c.url(z, x, y)); if (b) return b; } catch { /* the next */ } } return null; });
  // the pictures of zoom z that make up d, laid into a picture of its size
  async function lay(d, z, from) {
    const up = z - d.z, c = new OffscreenCanvas(d.px, d.px), g = c.getContext('2d', { willReadFrequently: true }); let any = 0; g.imageSmoothingQuality = 'high';
    if (up <= 0) { const k = 2 ** -up, x = Math.floor(d.x / k), y = Math.floor(d.y / k), b = await from(z, x, y), s = b ? b.width / k : 0; if (b) { g.drawImage(b, (d.x - x * k) * s, (d.y - y * k) * s, s, s, 0, 0, d.px, d.px); any++; } }
    else { const k = 2 ** up, s = d.px / k; await Promise.all(Array.from({ length: k * k }, async (_, i) => { const b = await from(z, d.x * k + i % k, d.y * k + Math.floor(i / k)).catch(() => null); if (b) { g.drawImage(b, (i % k) * s, Math.floor(i / k) * s, s, s); any++; } })); }
    return any ? g : null;
  }
  return async function shot(d) {
    const fine = d.px > 256 ? 1 : 0, can = d.z >= SHARP ? lands(d.z, d.x, d.y) : [], most = can.length ? Math.max(...can.map((c) => c.max)) : 0;
    const [base, sharp] = await Promise.all([lay(d, Math.min(S2MAX, d.z + (can.length ? 0 : fine)) /* under a sharper one it only gives the colours */, (z, x, y) => S(S2(z, x, y), S2(z, x, y))).catch(() => null), can.length ? lay(d, Math.min(most, d.z + fine), (z, x, y) => L(z + '/' + x + '/' + y, z, x, y)).catch(() => null) : null]);
    return base || sharp ? { base, sharp } : null;
  };
}
// The sharp one in the colours of the other: both in blocks, how far they are apart, and that taken off softly in between. A and B: RGBA of n by n
export function match(A, B, n, wet, K = 8, much = 0.8) {
  const q = n / K, R = new Float32Array(K * K * 3).fill(1); for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const a = [0, 0, 0], b = [0, 0, 0]; let c = 0; for (let y = 2; y < q; y += 5) for (let x = 2; x < q; x += 5) { const o = ((j * q + y | 0) * n + (i * q + x | 0)); if (wet && wet[o] > 127) continue; const p = o * 4; if (B[p + 3] < 128 || A[p + 3] < 128 || B[p] + B[p + 1] + B[p + 2] > 755) continue; c++; for (let k = 0; k < 3; k++) { a[k] += A[p + k]; b[k] += B[p + k]; } } if (c > 6) for (let k = 0; k < 3; k++) R[(j * K + i) * 3 + k] = 1 + much * (Math.min(1.9, Math.max(0.5, (a[k] / c + 5) / (b[k] / c + 5))) - 1); }
  for (let y = 0; y < n; y++) { const v = Math.min(K - 1, Math.max(0, (y + 0.5) / q - 0.5)), j = Math.min(K - 2, v | 0), t = v - j; for (let x = 0; x < n; x++) { const u = Math.min(K - 1, Math.max(0, (x + 0.5) / q - 0.5)), i = Math.min(K - 2, u | 0), s = u - i, p = (y * n + x) * 4; if (B[p + 3] < 128 || B[p] + B[p + 1] + B[p + 2] > 755) continue; const e = (j * K + i) * 3, f = e + K * 3; for (let k = 0; k < 3; k++) { const r = (R[e + k] * (1 - s) + R[e + 3 + k] * s) * (1 - t) + (R[f + k] * (1 - s) + R[f + 3 + k] * s) * t; A[p + k] = B[p + k] * r; } A[p + 3] = 255; } }
}
// How near the shore is, out of a mask of the water (0..255): it is blurred twice over r points
export function soft(m, n, r) { const t = new Uint8Array(m.length), run = (a, b, step, line) => { const w = 2 * r + 1; for (let k = 0; k < n; k++) { const o = k * line; let s = a[o] * r; for (let i = 0; i <= r; i++) s += a[o + Math.min(n - 1, i) * step]; for (let i = 0; i < n; i++) { b[o + i * step] = s / w; s += a[o + Math.min(n - 1, i + r + 1) * step] - a[o + Math.max(0, i - r) * step]; } } }; const o = Uint8Array.from(m); for (let k = 0; k < 2; k++) { run(o, t, 1, n); run(t, o, n, 1); } return o; }
