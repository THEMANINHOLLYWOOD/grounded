#!/usr/bin/env node
// Builds the two reference files the page loads: d/k1/cabins.json (aircraft, seat layouts, boarding times, load factors, airlines)
// and d/k1/events.json (the historical stops and outages), from the research files.
//   node tools/build-data.mjs [cabins.json] [events.json] [outDir]
// Defaults: /home/user/research/cabins.json, /home/user/research/events.json, <repo>/d/k1
// It only trims and reshapes: every number and time comes from the research files. Texts that had to be shortened by hand are
// listed below with the length of the original, so a changed research file stops the build instead of shipping a stale edit.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const [, , aCab, aEv, aOut] = process.argv;
const CAB_IN = resolve(aCab || '/home/user/research/cabins.json'), EV_IN = resolve(aEv || '/home/user/research/events.json'), OUT = resolve(aOut || join(HERE, '..', 'd', 'k1'));
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const die = (m) => { console.error('build-data: ' + m); process.exit(1); };
const write = (name, obj) => { // temp file then rename, so a stopped build never leaves half a file
  const p = join(OUT, name), s = JSON.stringify(obj); JSON.parse(s); writeFileSync(p + '.tmp', s); renameSync(p + '.tmp', p); return s.length;
};

// ---------------------------------------------------------------- Eastern clock time -> unix seconds
const ET = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const etOffset = (ms) => { const p = {}; for (const x of ET.formatToParts(new Date(ms))) p[x.type] = +x.value; return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms; };
function etToUnix(s) {
  if (s == null) return null;
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(s); if (!m) die('bad Eastern time "' + s + '"');
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]); let t = wall - etOffset(wall); t = wall - etOffset(t); // second pass settles the hours around a clock change
  return t / 1000;
}
for (const [et, utc] of [['2001-09-11 09:25', '2001-09-11T13:25:00Z'], ['2023-01-11 07:15', '2023-01-11T12:15:00Z'], ['2026-11-13 15:54', '2026-11-13T20:54:00Z'], ['2024-07-19 00:09', '2024-07-19T04:09:00Z'], ['2026-03-10 01:30', '2026-03-10T05:30:00Z']])
  if (etToUnix(et) !== Date.parse(utc) / 1000) die('Eastern time check failed for ' + et);

// ================================================================ cabins.json
const C = read(CAB_IN);
const TYPE_NOTE = { // the caveats that change what the page may say about an aircraft
  A21N: 'The A321LR and XLR share this code.', B739: 'Covers the 737-900 and the 737-900ER.', B37M: 'Not yet in US airline service.', B3XM: 'Not yet certified or delivered.',
  B38M: 'The 190-seat 737-8-200 (Allegiant) shares this code.', B752: 'Also flown as a freighter by UPS and FedEx.', B763: 'Code also covers the 767-300F freighter (FedEx, UPS): no passengers.',
  B77L: 'Code also covers the 777F freighter: no passengers.', B744: 'Mostly freighters over the US today.', B748: 'Mostly 747-8F freighters (UPS, Atlas) over the US.',
  MD11: 'Flies only as a freighter in the US: no passengers.', A306: 'FedEx and UPS freighter: no passengers.', CRJ7: 'The 50-seat CRJ550 shares this code.',
  E75L: 'US pilot contracts cap it at 76 seats (70 for some).', CRJ9: 'US pilot contracts cap it at 76 seats (70 for some).', C208: 'Often flown by one pilot, and as a FedEx feeder freighter.',
  A388: 'Two full passenger decks.', E145: 'One aisle with 1-2 seating.',
};
const types = {};
for (const [code, t] of Object.entries(C.types)) {
  const e = t.engines || {};
  types[code] = { name: t.name, body: t.body, length_m: t.length_m, wingspan_m: t.wingspan_m, mtow_kg: t.mtow_kg, max_seats: t.max_seats, typical_seats: t.typical_seats,
    engines: `${e.count} × ${e.model} ${e.kind}`, range_km: t.range_km, cruise_kt: t.cruise_kt, cabin_width_m: t.cabin_width_m, aisles: t.aisles, pilots: t.pilots, crew: t.min_cabin_crew ?? 0, first_flight_year: t.first_flight_year,
    ...(TYPE_NOTE[code] ? { note: TYPE_NOTE[code] } : {}) };
  for (const k of ['name', 'body', 'mtow_kg', 'wingspan_m', 'typical_seats']) if (types[code][k] == null) die(`type ${code} has no ${k}`);
}
for (const k of Object.keys(TYPE_NOTE)) if (!types[k]) die('note for unknown type ' + k);

const cabinOut = (c) => ({ name: c.name, seats: c.seats, layout: c.layout, pitch_in: c.pitch_in ?? null, rows: c.rows, ...(c.rows_est ? { rows_est: true } : {}), ...(c.lie_flat ? { lie_flat: true } : {}) });
const layoutOut = (L) => {
  if (L.cabins.reduce((s, c) => s + c.seats, 0) !== L.seats) die('cabin seats do not add up to ' + L.seats);
  const note = L.note && L.note.length <= 100 && !/aeroLOPA|aa\.com|Wikipedia|seatmaps|captured/i.test(L.note) ? L.note : ''; // short notes about the cabin itself; where a figure came from stays in the research
  return { seats: L.seats, cabins: L.cabins.map(cabinOut), ...(L.brand ? { brand: L.brand } : {}), ...(L.variant ? { variant: L.variant } : {}), ...(L.fleet ? { fleet: L.fleet } : {}),
    ...(L.economy_rows_numbered ? { eco_rows: L.economy_rows_numbered } : {}), ...(L.retired || L.defunct ? { retired: true } : {}), ...(note ? { note } : {}) };
};
// at most three layouts for a key, the most common first (the research order). A regional airline that flies for several brands keeps
// one layout for each brand before a second layout of any brand, so no brand is lost to the cut.
const pick3 = (arr) => {
  if (arr.length <= 3) return arr;
  const first = [], seen = new Set(); for (const L of arr) { const b = L.brand || ''; if (!seen.has(b)) { seen.add(b); first.push(L); } }
  const rest = arr.filter((L) => !first.includes(L)); return [...first, ...rest].slice(0, 3);
};
const configs = {}; let layouts = 0;
for (const [k, arr] of Object.entries(C.configs)) { if (!types[k.split(':')[1]]) die('layout for unknown type ' + k); configs[k] = pick3(arr).map(layoutOut); layouts += configs[k].length; }

// which brand a regional airline may be flying for: the brand, the airline whose rules and layouts apply, the key its layouts sit under
const BRAND = { 'United Express': ['UAL', 'UAX'], 'American Eagle': ['AAL', 'AAX'], 'Delta Connection': ['DAL', 'DLX'], 'Alaska (SkyWest)': ['ASA', 'ASA'], 'Alaska (Horizon)': ['ASA', 'ASA'] };
const ops = {};
for (const [k, o] of Object.entries(C.regional_operators)) {
  const fleets = Object.values(o).find((v) => v && typeof v === 'object' && !Array.isArray(v) && v !== o.flies_for) || {};
  ops[k] = { name: o.name, brands: Object.entries(o.flies_for).map(([brand, ty]) => {
    const b = BRAND[brand] || die('unknown brand ' + brand), f = fleets[brand] || fleets[brand.replace(/ \(.*/, '')];
    for (const t of ty) if (!configs[b[1] + ':' + t] && !configs[k + ':' + t]) die(`no layout for ${brand} ${t}`);
    return { brand, al: b[0], key: b[1], types: ty, ...(f ? { fleet: f } : {}) };
  }) };
}

// boarding: minutes before scheduled departure. start is null when the airline publishes no start time.
const B = C.boarding, FB = B.fallback_when_unpublished, same = (n) => ({ regional: n, narrow: n, wide: n });
const dom = (v) => (v && typeof v === 'object' ? v.domestic : v) ?? null;
const BOARD = {
  UA: { start: { regional: 35, narrow: 40, wide: 50 }, types: { B737: 35, A319: 35, A320: 35, B752: 50, B753: 50 }, text: 'About 35 to 50 minutes before departure by aircraft size; from a 2019 crew bulletin, not united.com. Regional jets assumed 35.' },
  AA: { start: { regional: 30, narrow: 35, wide: 50 }, text: 'American says most flights board 30 to 50 minutes before departure; the split by aircraft size is an estimate.' },
  DL: { start: null, text: 'Delta publishes no boarding start time; be at the gate 15 minutes before departure.' },
  WN: { start: same(30), text: 'Boarding may begin as early as 30 minutes before departure; be at the gate 10 minutes before.' },
  AS: { start: same(40), text: 'Boarding is announced 40 minutes before departure; be at the gate 30 minutes before.' },
  B6: { start: null, text: 'JetBlue publishes no boarding start time; be on board 15 minutes before departure (20 international).' },
  NK: { start: same(45), text: 'Boarding began 45 minutes before departure (60 international). Spirit stopped flying on 2 May 2026.' },
  F9: { start: same(45), text: 'Boarding begins 45 minutes before takeoff and ends about 20 minutes before.' },
  G4: { start: null, text: 'Allegiant publishes no boarding or door times; it asks passengers to be at the gate one hour before.' },
  HA: { start: same(40), text: 'Follows Alaska Airlines, which now operates Hawaiian flights: announced 40 minutes before departure.' },
  SY: { start: null, text: 'Sun Country publishes no boarding start time; be at the gate 30 minutes before departure (60 international).' },
  MX: { start: same(30), text: 'Boarding starts about 30 minutes before departure; gate doors close 15 minutes before.' },
  XP: { start: same(45), text: 'Boarding begins 45 minutes before departure; be on board 15 minutes before.' },
};
const boarding = {};
for (const [ia, b] of Object.entries(BOARD)) {
  const s = B[ia] || die('no boarding research for ' + ia), pub = s.boarding_starts_min_before;
  if ((pub == null) !== (b.start == null)) die('boarding start for ' + ia + ' no longer matches the research');
  const nums = pub == null ? [] : typeof pub === 'object' ? Object.values(pub) : [pub];
  if (b.start) for (const v of Object.values(b.start)) if (v < Math.min(...nums) || v > Math.max(...nums)) die('boarding start for ' + ia + ' is outside the published range');
  if (b.text.length > 130) die('boarding text too long for ' + ia);
  boarding[ia] = { start: b.start, ...(b.types ? { types: b.types } : {}), close: dom(s.door_or_gate_deadline_min_before), official: !!s.official, text: b.text, src: s.src };
}
for (const k of Object.keys(B)) if (/^[A-Z0-9]{2}$/.test(k) && !boarding[k]) die('boarding research for ' + k + ' is not carried over');
boarding['*'] = { start: { regional: FB.regional, narrow: FB.narrow, wide: FB.wide }, close: FB.door_close, official: false, est: true, text: 'Estimate for airlines that publish no boarding start time: 30, 35 or 50 minutes by aircraft size.', src: '' };

// load factor: percent of seat-miles filled
const L = C.load, per = (p) => String(p).replace(/^12 months ended December (\d+).*$/, '12 months to Dec $1');
const load = {};
for (const a of Object.values(L.airlines)) load[a.icao] = { pct: a.load_factor_pct, period: per(a.period) };
for (const [k, v] of Object.entries(L.regional_carriers.by_carrier_pct)) load[k] = { pct: v, period: per(L.regional_carriers.period) };
load['*'] = { pct: L.all_us_carriers_domestic_avg.load_factor_pct, period: L.all_us_carriers_domestic_avg.period + ', all US carriers, domestic', src: L.all_us_carriers_domestic_avg.src };
load.src = L.airlines.UA.src;
for (const [k, v] of Object.entries(load)) if (k !== 'src' && !(v.pct > 40 && v.pct < 100)) die('load factor out of range for ' + k);

const AL_NOTE = { NKS: 'ceased operations 2 May 2026', HAL: "flies under Alaska's code (ASA) since 29 Oct 2025", ASA: 'includes the former Hawaiian fleet since 29 Oct 2025', VXP: 'ICAO code is VXP (AWI is Air Wisconsin)',
  FDX: 'cargo only', UPS: 'cargo only', GTI: 'mostly cargo, some passenger charters', MXY: 'all Airbus A220-300', ASH: 'merged into Republic Airways Holdings 25 Nov 2025', AWI: 'no longer flies for a major airline; fleet size not confirmed' };
const airlines = {};
const fliesFor = (a) => (/^flies for/.test(a.alliance || '') ? a.alliance : ''); // a regional airline is in no alliance of its own: who it flies for goes in the note
for (const [k, a] of Object.entries(C.airlines)) airlines[k] = { iata: a.iata, name: a.name, founded: a.founded, hubs: a.hubs, alliance: fliesFor(a) ? null : a.alliance ?? null, fleet: a.fleet_size ?? null,
  as_of: String(a.fleet_as_of || '').replace(/^ceased operations.*$/, 'May 2026').replace(/ \((sum of|approximate[:;]|United's|all operated|passenger 737)[^)]*\)/, ' (approximate)').replace('(approximate, mainline jets; about 700 with feeder turboprops)', '(approximate, mainline jets)'),
  ...(a.cargo ? { cargo: true } : {}), ...(AL_NOTE[k] || fliesFor(a) ? { note: [fliesFor(a), AL_NOTE[k]].filter(Boolean).join('; ') } : {}) };
for (const k of Object.keys(AL_NOTE)) if (!airlines[k]) die('note for unknown airline ' + k);

const cabins = {
  note: [
    'Extra-legroom cabins (Economy Plus, Main Cabin Extra, Comfort+, Premium, EvenMore) are rows inside economy, not a walled-off cabin.',
    'rows_est: the row count is seats divided by seats across, rounded up; the seat map skips row numbers.',
    'pitch_in is null where no figure was found; on lie-flat cabins it is the bed length where one was given.',
    'A regional callsign (SkyWest, Republic) does not say which brand it flies for: see ops, and show the most common layout.',
    'People aboard are always an estimate: seats times the airline\'s average load factor.',
    'Cabin crew is the legal minimum (14 CFR 121.391); airlines often carry more on wide-bodies.',
  ],
  types, alias: C.type_aliases, configs, ops, boarding, load, airlines,
};
for (const [a, b] of Object.entries(cabins.alias)) if (!types[b]) die(`alias ${a} points at unknown type ${b}`);

// ================================================================ events.json
const E = read(EV_IN);
const KIND = { 'national stop': 'national', 'land everything': 'land', 'airline stop': 'airline', regional: 'regional', cancellations: 'cancel' };
const ICAO = { AA: 'AAL', UA: 'UAL', DL: 'DAL', WN: 'SWA', B6: 'JBU', AS: 'ASA', NK: 'NKS', F9: 'FFT', G4: 'AAY', HA: 'HAL', QX: 'QXE', MQ: 'ENY' };
const ALNAME = { AA: 'american', UA: 'united', DL: 'delta', WN: 'southwest', B6: 'jetblue', AS: 'alaska', NK: 'spirit', F9: 'frontier', G4: 'allegiant', HA: 'hawaiian', QX: 'horizon', MQ: 'american eagle' };
// today's regional partners of each airline (the callsigns its regional flights use). Older events used partly different partners.
const PARTNER = { UA: ['SKW', 'RPA', 'ASH', 'GJS', 'UCA'], AA: ['ENY', 'JIA', 'PDT', 'SKW', 'RPA'], DL: ['EDV', 'SKW', 'RPA'] };
// events where the callsigns are stated more narrowly than "the airline and its partners"
const ICAO_FIX = {
  '2026-11-16-united-system-outage': ['UAL'], // mainline only: United Express was unaffected
  '2025-08-06-united-unimatic-outage': ['UAL'], // mainline only
  '2013-04-16-american-airlines-reservations-outage': ['AAL', 'EGF'], // American Eagle flew as EGF until 2014
};
// step texts over 140 characters, shortened by hand: [event id, step index, length of the original, new text]
const STEP_FIX = [
  ['2026-11-22-delta-weight-balance-outage', 0, 194, "Early Sunday, exact start not reported: at Delta's request the FAA holds Atlanta-bound Delta flights from the continental US."],
  ['2026-11-13-faa-nationwide-ground-stop', 1, 146, "Ground stop for all O'Hare arrivals, citing 'comms issues'. The FAA puts the start of the technical problem at 'about 3:30 p.m. ET'."],
  ['2026-11-13-faa-nationwide-ground-stop', 3, 202, "FAA closes the National Airspace System to departures (advisory ATCSCC 111), 'for reasons of safety'. Airborne aircraft fly on."],
  ['2026-11-13-faa-nationwide-ground-stop', 10, 141, "FAA lifts the ground stop (FAA: 'air traffic resumed as of 8:15 p.m.'; advisory ATCSCC 005). Wikipedia's infobox gives 8:19 p.m."],
  ['2026-09-21-northeast-philadelphia-tracon-outage', 0, 155, 'Last commercial landing at Newark until just after 5:20 p.m. (Flightradar24). A primary communications circuit at Philadelphia TRACON fails.'],
  ['2025-08-06-united-unimatic-outage', 0, 256, "Shortly after 6 p.m. (ABC News): United's Unimatic system fails; mainline flights are held. FAA later posts stops at five United hubs."],
  ['2025-04-28-newark-radar-radio-outages', 0, 180, 'Afternoon, exact time not confirmed: Philadelphia TRACON controllers handling Newark lose radar and radio for roughly 30 to 90 seconds.'],
  ['2024-07-19-crowdstrike-outage', 2, 144, 'Overnight, exact times not found: American, United and Delta ask the FAA to hold their departures; Allegiant and Spirit are also grounded.'],
  ['2023-01-11-faa-notam-outage', 2, 145, 'FAA orders airlines to pause all domestic departures until 9 a.m. (FAA timestamp 7:15 a.m.; widely reported as about 7:20 to 7:30).'],
  ['2016-07-20-southwest-router-outage', 0, 164, "Early afternoon Central, exact time not found: a network router fails and backups do not take over; Southwest's departures are held."],
  ['2015-08-15-washington-center-eram-failure', 0, 141, 'About 9:45 a.m. Saturday: delays build after the en-route automation system (ERAM) at Washington Center in Leesburg, Virginia fails.'],
  ['2014-04-30-los-angeles-center-eram-failure', 0, 153, 'A little after 3 p.m. Pacific: the ERAM flight-tracking system at Los Angeles Center fails; flights bound for Southern California are held.'],
  ['2001-09-11-airspace-shutdown', 7, 166, 'Command Center learns of the Pentagon crash and orders all aircraft to land at the nearest airport. The FAA records the order at 9:45.'],
  ['2001-09-11-airspace-shutdown', 13, 147, 'The Transportation Secretary reopens the airspace to commercial and private flights, airport by airport as each meets new security rules.'],
];
// which six numbers to keep where the research has more
const NUM_PICK = { '2026-11-13-faa-nationwide-ground-stop': [0, 2, 3, 4, 8, 10], '2024-07-19-crowdstrike-outage': [1, 2, 3, 4, 5, 6] };
// which four sources to keep where the research has more
const SRC_DROP = { '2026-11-13-faa-nationwide-ground-stop': ['https://www.csmonitor.com/Business/2026/1113/faa-nationwide-ground-stop-airlines'] };
// a source line that named a person, reworded to the office: [event id, number index, length of the original, new text]
const SOURCE_FIX = [['2001-09-11-airspace-shutdown', 5, 47, 'DOT statement, Sept 13 2001']];
// no person is named on the page, only offices: a title followed by a name stops the build
const NAMED = /\b(?:Secretary|Administrator|Director|[Mm]anager|CEO|President|Chairman|Senator|Captain|[Pp]ilot|[Cc]ontroller|[Ee]mployee|[Pp]assenger)\s+(?:[A-Z][a-z]+\.?\s+){0,2}[A-Z][a-z]{2,}/;
const SITE = { '9-11commission.gov': '9/11 Commission', 'abc7.com': 'ABC7 Los Angeles', 'abc7ny.com': 'ABC7 New York', 'abcnews.com': 'ABC News', 'airwaysmag.com': 'Airways Magazine', 'avalon.law.yale.edu': 'Yale Avalon Project',
  'aviationweek.com': 'Aviation Week', 'csmonitor.com': 'Christian Science Monitor', 'cybernews.com': 'Cybernews', 'dallasnews.com': 'Dallas Morning News', 'en.wikipedia.org': 'Wikipedia', 'fortune.com': 'Fortune', 'keyt.com': 'CNN via KEYT',
  'money.cnn.com': 'CNN Money', 'news.alaskaair.com': 'Alaska Airlines', 'news.wttw.com': 'AP via WTTW', 'rosap.ntl.bts.gov': 'US DOT library', 'simpleflying.com': 'Simple Flying', 'spectrum.ieee.org': 'IEEE Spectrum', 'techcrunch.com': 'TechCrunch',
  'text-message.blogs.archives.gov': 'National Archives', 'wsbtv.com': 'WSB-TV', 'aopa.org': 'AOPA', 'aviationpros.com': 'AviationPros', 'axios.com': 'Axios', 'cbsnews.com': 'CBS News', 'durbin.senate.gov': 'US Senate',
  'faa.gov': 'FAA', 'flightglobal.com': 'FlightGlobal', 'fox4news.com': 'Fox 4', 'foxnews.com': 'Fox News', 'globalair.com': 'GlobalAir', 'goodmorningamerica.com': 'Good Morning America', 'ksl.com': 'KSL', 'nbcnews.com': 'NBC News',
  'nbcnewyork.com': 'NBC New York', 'npr.org': 'NPR', 'opb.org': 'AP via OPB', 'pbs.org': 'PBS NewsHour', 'staradvertiser.com': 'Honolulu Star-Advertiser', 'transportation.gov': 'US DOT', 'travelpulse.com': 'TravelPulse', 'upi.com': 'UPI',
  'usnews.com': 'US News', 'wowt.com': 'AP via WOWT', 'yahoo.com': 'Yahoo News' };
// the keywords of each event, for the plain-language box: the distinctive words a visitor would use for it. The parser also reads
// the title, the airlines and the year, so these are only what sets an event apart (a word used by one event alone can call it up by itself).
const WORDS = {
  '2026-12-18-lax-radar-outage': ['lax', 'socal', 'tracon', 'radar'],
  '2026-11-22-delta-weight-balance-outage': ['weight and balance', 'atlanta'],
  '2026-11-16-united-system-outage': [],
  '2026-11-13-faa-nationwide-ground-stop': ['national', 'router', 'november 13', 'nov 13', 'friday the 13th', 'comms', 'telecom'],
  '2026-09-21-northeast-philadelphia-tracon-outage': ['newark', 'new york', 'philadelphia', 'philly', 'tracon', 'fiber', 'fibre', 'cable'],
  '2026-07-28-american-airlines-it-outage': ['connectivity', 'it outage'],
  '2026-03-10-jetblue-system-outage': ['jet blue'],
  '2025-11-07-shutdown-flight-reductions': ['shutdown', 'government shutdown', 'reductions', 'cuts', 'controllers', 'staffing'],
  '2025-10-23-alaska-airlines-it-outage': ['data center', 'data centre', 'horizon', 'it outage'],
  '2025-08-06-united-unimatic-outage': ['unimatic', 'it outage'],
  '2025-07-20-alaska-airlines-it-outage': ['data center', 'hardware', 'horizon', 'it outage'],
  '2025-04-28-newark-radar-radio-outages': ['newark', 'philadelphia', 'tracon', 'blackout', 'radar', 'radio'],
  '2024-12-24-american-airlines-christmas-eve': ['christmas', 'christmas eve', 'vendor'],
  '2024-07-19-crowdstrike-outage': ['crowdstrike', 'windows', 'microsoft', 'blue screen', 'it outage'],
  '2023-01-11-faa-notam-outage': ['notam', 'notams', 'national', 'database'],
  '2022-12-21-southwest-holiday-meltdown': ['meltdown', 'christmas', 'holiday', 'winter storm', 'crew scheduling'],
  '2019-04-01-aerodata-outage': ['aerodata', 'weight and balance'],
  '2017-01-29-delta-systems-outage': ['computer'],
  '2017-01-22-united-domestic-ground-stop': ['acars'],
  '2016-08-08-delta-power-outage': ['power', 'data center', 'data centre', 'atlanta', 'computer'],
  '2016-07-20-southwest-router-outage': ['router', 'network'],
  '2015-08-15-washington-center-eram-failure': ['eram', 'washington', 'leesburg', 'software'],
  '2015-07-08-united-router-ground-stop': ['router', 'network'],
  '2014-09-26-chicago-center-fire': ['chicago', 'fire', 'ohare', 'midway', 'arson'],
  '2014-04-30-los-angeles-center-eram-failure': ['eram', 'u2', 'spy plane', 'lax', 'los angeles'],
  '2013-04-16-american-airlines-reservations-outage': ['reservations', 'computer'],
  '2001-09-11-airspace-shutdown': ['9/11', '911', 'september 11', 'sept 11', 'nine eleven', 'airspace shutdown', 'attacks', 'twin towers'],
};
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const low = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const noNames = (s, where) => { const m = NAMED.exec(s); if (m) die(`a person seems to be named in ${where}: "${m[0]}"`); return s; };

const seenIds = new Set(), fixUsed = new Set();
const events = E.map((e) => {
  if (seenIds.has(e.id)) die('duplicate event ' + e.id); seenIds.add(e.id);
  const kind = KIND[e.kind] || die('unknown kind "' + e.kind + '" in ' + e.id);
  const icao = ICAO_FIX[e.id] || [...new Set(e.airlines.flatMap((a) => [ICAO[a] || die('no callsign code for ' + a), ...(PARTNER[a] || [])]))];
  const steps = e.steps.map((s, i) => {
    const fix = STEP_FIX.find((f) => f[0] === e.id && f[1] === i); let text = s.what;
    if (fix) { if (s.what.length !== fix[2]) die(`step ${i} of ${e.id} changed in the research: redo its short text`); text = fix[3]; fixUsed.add(fix); }
    if (text.length > 140) die(`step ${i} of ${e.id} is ${text.length} characters and has no short text`);
    return { t: etToUnix(s.at_et), text: noNames(text, e.id), approx: s.precision !== 'minute', ...(s.precision === 'day' ? { day: true } : {}) };
  });
  for (let i = 1; i < steps.length; i++) if (steps[i].t < steps[i - 1].t) die('steps out of order in ' + e.id);
  const pickN = NUM_PICK[e.id] || (e.numbers.length > 6 ? die('more than six numbers in ' + e.id) : e.numbers.map((_, i) => i));
  const numbers = pickN.map((i) => {
    const n = e.numbers[i] || die('no number ' + i + ' in ' + e.id), fix = SOURCE_FIX.find((f) => f[0] === e.id && f[1] === i); let source = n.source;
    if (fix) { if (source.length !== fix[2]) die(`the source of number ${i} of ${e.id} changed in the research: redo its wording`); source = fix[3]; fixUsed.add(fix); }
    return { label: noNames(n.label, e.id), value: noNames(n.value, e.id), source: noNames(source, e.id) };
  }).filter((n) => n.value !== 'see steps');
  const urls = e.sources.filter((u) => !(SRC_DROP[e.id] || []).includes(u)); if (urls.length > 4) die('more than four sources in ' + e.id);
  const sources = urls.map((url) => { const h = new URL(url).hostname.replace(/^www\./, ''); return { name: SITE[h] || die('no site name for ' + h), url }; });
  const year = e.date.slice(0, 4), mon = MONTHS[+e.date.slice(5, 7) - 1];
  const words = [...new Set([...(WORDS[e.id] || die('no keywords for ' + e.id)), ...(/ground stop/i.test(e.title) || kind === 'national' ? ['ground stop'] : []), ...(kind === 'national' ? ['nationwide', 'faa'] : []),
    ...e.airlines.map((a) => ALNAME[a] || die('no name for ' + a)), year, mon + ' ' + year].map(low))];
  return { id: e.id, title: e.title, date: e.date, kind, airlines: e.airlines, icao, airports: e.airports, t0: etToUnix(e.start_et), t1: etToUnix(e.end_et), approx: e.time_precision !== 'minute',
    steps, numbers, cause: noNames(e.cause, e.id), summary: noNames(e.summary, e.id), sources, confidence: e.confidence, recorded: e.id === '2026-11-13-faa-nationwide-ground-stop', words };
}).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
for (const f of [...STEP_FIX, ...SOURCE_FIX]) if (!fixUsed.has(f)) die('a hand-written text for something that is not in the research: ' + f[0] + ' #' + f[1]);
for (const k of [...Object.keys(WORDS), ...Object.keys(NUM_PICK), ...Object.keys(SRC_DROP), ...Object.keys(ICAO_FIX), ...SOURCE_FIX.map((f) => f[0])]) if (!seenIds.has(k)) die('table entry for unknown event ' + k);
if (events.filter((e) => e.recorded).length !== 1) die('exactly one event must be the recorded one');
for (const e of events) { if (e.t0 != null && e.t1 != null && e.t1 < e.t0) die('event ends before it starts: ' + e.id); if (!/^\d{4}-\d\d-\d\d$/.test(e.date)) die('bad date in ' + e.id); }

// ================================================================ write
mkdirSync(OUT, { recursive: true });
const nc = write('cabins.json', cabins), ne = write('events.json', events);
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
console.log(`cabins.json  ${kb(nc)}  ${Object.keys(types).length} types, ${Object.keys(configs).length} layout keys (${layouts} layouts), ${Object.keys(airlines).length} airlines, ${Object.keys(boarding).length - 1} boarding rules`);
console.log(`events.json  ${kb(ne)}  ${events.length} events, ${events.reduce((s, e) => s + e.steps.length, 0)} steps, newest ${events[0].date}, oldest ${events[events.length - 1].date}`);
if (nc > 110 * 1024) die('cabins.json is over 110 KB');
