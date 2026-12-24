// Grounded: getting around once you have landed. Links to the places that sell or run it, opened with the city, the dates and the pick-up
// filled in where the site takes them. Nothing is booked or paid here. No page and no network in this file, so it can be tested.
import KEPT_ from './saved.js'; // the lists stay out of /d/, which browsers keep for a year
const enc = encodeURIComponent, KEPT = new Set(KEPT_);
export const maps = (q) => `https://www.google.com/maps/search/?api=1&query=${enc(q)}`;
// what can be booked or rented: the kind in api/world.js and models.js -> [what it is called, what to search for, one line, colour]
export const KINDS = {
  sky: ['Skydiving', 'skydiving', 'jump with an instructor', '#ff6b4a'], glide: ['Paragliding & balloons', 'paragliding', 'tandem flights', '#7d4fa8'], bungee: ['Bungee', 'bungee jumping', 'bridges and towers', '#ff6b4a'], zip: ['Ziplines', 'zipline', 'canopy tours', '#2f9d5c'],
  quad: ['Buggies & quads', 'buggy quad tour', 'dunes, tracks and islands', '#ff6b4a'], kart: ['Karting', 'go karting', 'indoor and outdoor tracks', '#2f6fc4'], dive: ['Diving', 'scuba diving', 'first dives and trips', '#2f8f8b'], surf: ['Surf & kite', 'surf lesson', 'lessons and boards', '#e8a92e'],
  paddle: ['Kayak & rafting', 'kayak tour', 'rivers and sea caves', '#e8b92e'], sail: ['Sailing', 'sailing trip', 'by the day or at sunset', '#2f6fc4'], ride: ['Horses', 'horse riding', 'beach and trail rides', '#8a5a3c'], climb: ['Climbing', 'via ferrata climbing', 'with a guide', '#2f9d5c'], water: ['Water parks', 'water park tickets', 'slides', '#e8b92e'], park: ['Theme parks', 'theme park tickets', 'rides', '#7d4fa8'],
  car: ['Cars', 'car rental', '', '#ff6b4a'], van: ['Vans & campers', 'camper van rental', '', '#2f9d5c'], moto: ['Scooters & motorbikes', 'scooter rental', '', '#e8b92e'], bike: ['Bikes', 'bike rental', '', '#7d4fa8'], boat: ['Boats', 'boat rental', '', '#2f6fc4'] };
export const FUN = ['quad', 'sky', 'zip', 'glide', 'bungee', 'dive', 'surf', 'paddle', 'sail', 'ride', 'climb', 'kart', 'water', 'park'], WHEELS = ['car', 'van', 'moto', 'bike', 'boat'];
// what a line is called on its sign. On the open map some trains carry their first or last stop where the number belongs ("<=Тверь"): that is no number. And a longer
// one comes cut after 12 letters (api/world.js): it is finished from the line's full name, or left out, since the card says from where to where anyway
const ARROW = /[=-]>|<[=-]|[→←⇒⇐]|\s=$/;
export function badge(l) {
  const r = String(l.ref || '').trim(); if (ARROW.test(r)) return ''; if (String(l.ref || '').length !== 12) return r;
  for (const t of [l.name, l.net]) { const s = String(t || ''), at = s.indexOf(r); if (at < 0) continue; const m = /^(.*?)\s*(?:[:(（|]|[=-]>|→|\s[-–]\s|$)/.exec(s.slice(at + r.length)); if (ARROW.test(m[0]) || ARROW.test(s.slice(Math.max(0, at - 3), at))) return '';
    const all = (r + m[1]).replace(/\s+line$/i, '').replace(/([\u3400-\u9fff）])\s+[\u3400-\u9fff].*$/, '$1').trim(); /* (some names go on in a second script) */ if (all.length <= 28) return all; }
  return ''; }
const us = (d) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`; // 2027-05-10 -> 05/10/2027
export function fun(kind, city) {
  const w = KINDS[kind] ? KINDS[kind][1] : kind, q = `${w} ${city}`;
  return [['GetYourGuide', 'tours with free cancellation on many', `https://www.getyourguide.com/s/?q=${enc(q)}`], ['Viator', 'tours and lessons', `https://www.viator.com/searchResults/all?text=${enc(q)}`], ['Klook', 'strong in Asia and Australia', `https://www.klook.com/search/result/?query=${enc(q)}`], ['Google Maps', 'the companies themselves, rated by people who went', maps(q)]];
}
export function wheels(kind, city, { code = '', lat, lon, cc = '', a, b } = {}) {
  const L = [];
  if (kind === 'car') { if (code) L.push(['Kayak', `every company at ${code}, side by side`, `https://www.kayak.com/cars/${code}/${a}/${b}?sort=price_a`]); if (/^(US|CA|GB|FR|AU)$/.test(cc)) L.push(['Turo', 'rent somebody’s own car', `https://turo.com/us/en/search?country=${cc}&latitude=${lat}&longitude=${lon}&location=${enc(city)}&startDate=${enc(us(a))}&startTime=10%3A00&endDate=${enc(us(b))}&endTime=10%3A00`]); }
  if (kind === 'van') { if (/^(US|CA|GB|AU|NZ|FR|DE|ES|IT)$/.test(cc)) L.push(['Outdoorsy', 'campers and vans from their owners', `https://www.outdoorsy.com/rv-search?address=${enc(city)}&date%5Bfrom%5D=${a}&date%5Bto%5D=${b}`]); if (code) L.push(['Kayak', 'vans among the cars: filter by size', `https://www.kayak.com/cars/${code}/${a}/${b}?sort=price_a`]); }
  if (kind === 'moto' || kind === 'bike') L.push(['BikesBooking', 'scooters, motorbikes and bicycles', 'https://bikesbooking.com/en/']);
  if (kind === 'boat') L.push(...fun('sail', city).slice(0, 2));
  L.push(['Google Maps', `${KINDS[kind][0].toLowerCase()} in ${city}, rated by people who went`, maps(`${KINDS[kind][1]} ${city}`)]); return L;
}
// ---- a car from the airport
const RUN = { Uber: 'US CA MX BR AR CL CO PE EC CR PA DO GT SV UY GB IE FR DE ES PT IT NL BE CH AT PL CZ HR RO GR SE NO FI DK TR ZA KE NG GH EG IN BD LK JP KR TW HK AU NZ AE SA QA JO LB', Lyft: 'US CA', Grab: 'SG MY TH VN ID PH KH MM', Bolt: 'EE LV LT PL CZ SK RO HU PT ES FR GB IE DE AT HR SI CY GR MT SE NO FI DK NL BE ZA NG KE GH TN TH GE AZ', DiDi: 'MX BR CO CL PE CR PA EC AR DO CN JP AU NZ EG', Careem: 'AE SA QA JO KW BH EG MA IQ', Cabify: 'ES AR CL CO MX PE UY', FreeNow: 'IE GB DE IT ES PL AT GR FR', Gojek: 'ID SG', Ola: 'IN' };
const SITE = { Grab: 'https://www.grab.com/', Bolt: 'https://bolt.eu/en/', DiDi: 'https://web.didiglobal.com/', Careem: 'https://www.careem.com/', Cabify: 'https://cabify.com/en', FreeNow: 'https://www.free-now.com/', Gojek: 'https://www.gojek.com/', Ola: 'https://www.olacabs.com/' };
export const runs = (cc) => Object.keys(RUN).filter((k) => RUN[k].split(' ').includes(cc));
const pin = (k, p, short) => `${k}[latitude]=${(+p.lat).toFixed(5)}&${k}[longitude]=${(+p.lon).toFixed(5)}` + (short ? '' : `&${k}[nickname]=${enc(p.name || '')}`);
export const uber = (a, b) => `https://m.uber.com/ul/?action=setPickup&${pin('pickup', a)}${b ? '&' + pin('dropoff', b) : ''}`;
export const lyft = (a, b) => `https://lyft.com/ride?id=lyft&${pin('pickup', a, true)}${b ? '&' + pin('destination', b, true) : ''}`;
export function rides(a, b, cc) {
  const L = [], R = runs(cc), to = b ? `to ${b.name}` : 'pick the drop-off there';
  if (R.includes('Uber')) L.push(['Uber', `${a.code || a.name} ${to}`, uber(a, b)], ['Uber Reserve', 'book ahead, up to 90 days before', 'https://www.uber.com/us/en/ride/how-it-works/reserve/']); if (R.includes('Lyft')) L.push(['Lyft', `${a.code || a.name} ${to}`, lyft(a, b)]);
  for (const k of R) if (SITE[k]) L.push([k, 'runs here: open its app', SITE[k]]);
  if (b) L.push(['Train or bus', 'the way there by public transport', `https://www.google.com/maps/dir/?api=1&origin=${enc(a.lat + ',' + a.lon)}&destination=${enc(b.lat + ',' + b.lon)}&travelmode=transit`]);
  L.push(['Taxis', `at ${a.name || a.code}`, maps(`taxi ${a.name || a.code}`)]); return L;
}
// ---- metres between two places, and the airports a city uses: its own name first, then the nearest
export const apart = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(x))); };
export function airportsBy(list, lat, lon, city = '', n = 4) { // list: [code, name, city, country, lat, lon]
  const c = city.toLowerCase(), S = (a) => apart(lat, lon, a[4], a[5]) / 1000 - ((a[2] || '').toLowerCase().includes(c) && c ? 40 : 0) - (/international|intl/i.test(a[1]) ? 25 : 0) + (/heli|seaplane|railway|station|air base|afb/i.test(a[1]) ? 60 : 0); return list.filter((a) => Math.abs(a[4] - lat) < 1.6 && apart(lat, lon, a[4], a[5]) < 130000).map((a) => [S(a), a]).sort((x, y) => x[0] - y[0]).slice(0, n).map((x) => x[1]);
}
export const km = (m) => (m < 950 ? `${Math.round(m / 50) * 50} m` : `${m < 9500 ? (m / 1000).toFixed(1) : Math.round(m / 1000)} km`);
export const SAY = { subway: 'metro', light_rail: 'light rail', monorail: 'monorail', tram: 'tram', train: 'commuter train', funicular: 'funicular', aerial: 'cable car', ferry: 'ferry', bus: 'bus' };
// minutes between trains where the map does not say: a typical figure for the kind, and always shown as an estimate
export const EVERY = { subway: 4, light_rail: 8, monorail: 6, tram: 8, train: 15, funicular: 10, aerial: 1, ferry: 40, bus: 12 };

// ---- cities that stand on the globe, each with the thing it is known for: [name, country, lat, lon, kind, 1 for the bigger ones]
export const PLACES = [
  ['New York', 'US', 40.74, -73.98, 'train', 1], ['London', 'GB', 51.508, -0.12, 'bus', 1], ['Paris', 'FR', 48.86, 2.34, 'train', 1], ['Tokyo', 'JP', 35.68, 139.74, 'train', 1], ['Hong Kong', 'HK', 22.29, 114.17, 'tram', 1], ['Singapore', 'SG', 1.29, 103.85, 'train', 1], ['Seoul', 'KR', 37.55, 126.99, 'train', 1], ['Shanghai', 'CN', 31.23, 121.47, 'train', 1], ['Beijing', 'CN', 39.91, 116.4, 'train'], ['Delhi', 'IN', 28.63, 77.22, 'train', 1], ['Mumbai', 'IN', 18.95, 72.83, 'train'], ['Bangkok', 'TH', 13.75, 100.52, 'train', 1], ['Istanbul', 'TR', 41.02, 28.97, 'ferry', 1], ['Moscow', 'RU', 55.75, 37.62, 'train'], ['Berlin', 'DE', 52.52, 13.4, 'train', 1], ['Madrid', 'ES', 40.42, -3.7, 'train'], ['Barcelona', 'ES', 41.39, 2.17, 'train', 1], ['Rome', 'IT', 41.9, 12.49, 'bus', 1], ['Lisbon', 'PT', 38.71, -9.14, 'tram', 1], ['Amsterdam', 'NL', 52.37, 4.9, 'bike', 1], ['Helsinki', 'FI', 60.17, 24.94, 'tram', 1], ['Stockholm', 'SE', 59.33, 18.07, 'ferry'], ['Vienna', 'AT', 48.21, 16.37, 'tram'], ['Prague', 'CZ', 50.08, 14.43, 'tram'], ['Cairo', 'EG', 30.05, 31.24, 'train', 1], ['Mexico City', 'MX', 19.43, -99.14, 'train', 1], ['São Paulo', 'BR', -23.55, -46.64, 'train', 1], ['Buenos Aires', 'AR', -34.6, -58.4, 'train', 1], ['Santiago', 'CL', -33.45, -70.66, 'train'], ['Medellín', 'CO', 6.25, -75.57, 'cabin', 1], ['La Paz', 'BO', -16.5, -68.14, 'cabin', 1], ['Chicago', 'US', 41.88, -87.64, 'train', 1], ['San Francisco', 'US', 37.78, -122.42, 'tram', 1], ['Los Angeles', 'US', 34.05, -118.25, 'car', 1], ['Boston', 'US', 42.355, -71.06, 'train'], ['Washington', 'US', 38.9, -77.03, 'train'], ['Toronto', 'CA', 43.65, -79.39, 'tram'], ['Montreal', 'CA', 45.51, -73.57, 'train'], ['Vancouver', 'CA', 49.28, -123.11, 'ferry', 1], ['Sydney', 'AU', -33.86, 151.21, 'ferry', 1], ['Melbourne', 'AU', -37.815, 144.96, 'tram', 1], ['Copenhagen', 'DK', 55.68, 12.57, 'bike'],
  ['Mykonos', 'GR', 37.445, 25.345, 'quad', 1], ['Santorini', 'GR', 36.41, 25.43, 'boat'], ['Dubai', 'AE', 25.09, 55.15, 'sky', 1], ['Interlaken', 'CH', 46.685, 7.86, 'glide', 1], ['Queenstown', 'NZ', -45.03, 168.66, 'bungee', 1], ['Göreme', 'TR', 38.643, 34.83, 'glide', 1], ['Monteverde', 'CR', 10.31, -84.81, 'zip', 1], ['Swakopmund', 'NA', -22.68, 14.53, 'quad', 1], ['Honolulu', 'US', 21.29, -157.84, 'surf', 1], ['Bali', 'ID', -8.72, 115.17, 'surf', 1], ['Cape Town', 'ZA', -33.93, 18.42, 'climb', 1], ['Cairns', 'AU', -16.92, 145.77, 'dive', 1], ['Sharm el Sheikh', 'EG', 27.91, 34.33, 'dive'], ['Cancún', 'MX', 21.13, -86.77, 'zip', 1], ['Marrakesh', 'MA', 31.63, -7.99, 'ride', 1], ['Reykjavik', 'IS', 64.14, -21.93, 'van', 1], ['Chamonix', 'FR', 45.924, 6.87, 'climb'], ['Orlando', 'US', 28.42, -81.46, 'park', 1], ['Las Vegas', 'US', 36.11, -115.17, 'quad', 1], ['Moab', 'US', 38.573, -109.55, 'quad'], ['Rio de Janeiro', 'BR', -22.95, -43.2, 'glide', 1], ['Victoria Falls', 'ZW', -17.925, 25.85, 'bungee', 1], ['Hanoi', 'VN', 21.03, 105.85, 'moto', 1], ['Tromsø', 'NO', 69.65, 18.96, 'cabin', 1], ['Anchorage', 'US', 61.21, -149.89, 'van', 1], ['Phuket', 'TH', 7.89, 98.3, 'boat'], ['Nairobi', 'KE', -1.29, 36.82, 'car', 1], ['Lagos', 'NG', 6.46, 3.4, 'train', 1], ['Dakar', 'SN', 14.69, -17.45, 'surf', 1], ['Cusco', 'PE', -13.52, -71.97, 'climb', 1], ['Split', 'HR', 43.51, 16.44, 'boat'], ['Valletta', 'MT', 35.9, 14.51, 'dive']];
// their lines and companies are kept with the site (tools/cities.mjs), so that they open at once: the file for a place near one of them
export const slug = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').toLowerCase().replace(/[^a-z0-9]+/g, '-');
export const kept = (lat, lon, m = 5000) => { let b = null, d = m; for (const p of PLACES) { const e = apart(lat, lon, p[2], p[3]); if (e < d && KEPT.has(slug(p[0]))) { d = e; b = p; } } return b ? `/d/c2/${slug(b[0])}.json` : ''; };
const HAD = new Map(), once = (f) => { if (!HAD.has(f)) HAD.set(f, fetch(f).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => { if (!j) HAD.delete(f); return j; })); return HAD.get(f); };
// a city's lines or companies: the featured cities have a file, elsewhere the service is asked (it keeps what the open map told it for weeks)
export async function cityData(k, lat, lon, { m, signal, tries = 3 } = {}) {
  const f = (k === 'lines' || k === 'spots') && kept(lat, lon, m); if (f) { const j = await once(f); if (j && j[k]) return j[k]; }
  for (let i = 0; i < tries; i++) { if (i) await new Promise((r) => setTimeout(r, 6000 * i)); if (signal && signal.aborted) return null; const r = await fetch(`/api/world?k=${k}&lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, { signal }).catch(() => null); if (r && r.ok) return r.json(); } return null; }
