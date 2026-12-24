// node test/ask.test.mjs
// The plain-language box: what each phrase is read as. "now" is fixed to Sunday 20 Dec 2026, 16:00 UTC (8 a.m. in Los Angeles,
// 11 a.m. Eastern), so every relative date below has one right answer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseAsk, chips, IATA_ICAO, ICAO_IATA, NAMES } from '../ask.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const airports = load('../airports.json'), events = load('../d/k1/events.json');
const NOW = Date.parse('2026-12-20T16:00:00Z'), ctx = { airports, events, now: NOW, tz: 'America/Los_Angeles' };
const ok = (m) => console.log('ok  ' + m);
const TODAY = '2026-12-20', TOMORROW = '2026-12-21', YESTERDAY = '2026-12-19';
const unix = (iso) => Date.parse(iso) / 1000;
let phrases = 0; const seen = [];

// the first intent of a phrase has (at least) these fields
function is(q, want, c = ctx) {
  const r = parseAsk(q, c), got = r.intents[0]; phrases++; seen.push(q);
  assert.ok(got, `"${q}" gave no intent`);
  for (const [k, v] of Object.entries(want)) assert.deepEqual(got[k], v, `"${q}" -> ${k}: got ${JSON.stringify(got)}`);
  assert.ok(r.intents.length >= 1 && r.intents.length <= 4, `"${q}" gave ${r.intents.length} intents`);
  for (const i of r.intents) { assert.equal(typeof i.kind, 'string'); assert.ok(typeof i.say === 'string' && i.say.length > 0 && i.say.length < 260, `"${q}" has no line to show: ${JSON.stringify(i)}`); }
  return r;
}
const kinds = (q, c = ctx) => parseAsk(q, c).intents.map((i) => i.kind + (i.id ? ':' + i.id : i.code ? ':' + i.code : ''));
const flight = (code, date = TODAY) => ({ kind: 'flight', code, date });
const route = (al, o, d, date = TODAY, tod = null, time = null) => ({ kind: 'route', al, o, d, date, tod, time });
const NYC = ['JFK', 'LGA', 'EWR'], DC = ['DCA', 'IAD', 'BWI'], LA = ['LAX', 'BUR', 'SNA', 'LGB', 'ONT'], SF = ['SFO', 'OAK', 'SJC'], CHI = ['ORD', 'MDW'];
const MORNING = { from: 300, to: 719 }, AFTERNOON = { from: 720, to: 1019 }, EVENING = { from: 1020, to: 1259 }, NIGHT = { from: 1140, to: 1439 }, REDEYE = { from: 1320, to: 300 };

// ---------------------------------------------------------------- flights by number
is('UA 1930', flight('UA1930'));
is('ua1930', flight('UA1930'));
is('United 1930', flight('UA1930'));
is('united flight 1930 tomorrow', flight('UA1930', TOMORROW));
is('flight 1930 on united', flight('UA1930'));
is('DL5', flight('DL5'));
is('AA 1 on dec 22', flight('AA1', '2026-12-22'));
is('UAL1930', flight('UA1930'));
is('United Airlines flight #1930', flight('UA1930'));
is('ua-1930', flight('UA1930'));
is('  ua   1930  ', flight('UA1930'));
is('uA1930', flight('UA1930'));
is('b6 123', flight('B6123'));
is('WN 4', flight('WN4'));
is('AS 123', flight('AS123'));
is('alaska airlines 12 tomorrow', flight('AS12', TOMORROW));
is('sun country 105', flight('SY105'));
is('frontier flight 400', flight('F9400'));
is('SKW5432', flight('OO5432'));
is('dal 123', flight('DL123'));
is('jetblue 1', flight('B61'));
is('hawaiian 1', flight('HA1'));
is('HAL12', flight('HA12')); // Hawaiian's old callsign, for older dates
is('ASA12', flight('AS12'));
is('VXP101', flight('XP101')); // Avelo's callsign code
is('avelo 101', flight('XP101'));
is('UA 857 yesterday', flight('UA857', YESTERDAY));
for (const q of ['UA1 dec 22, SQ12 dec 24', 'ua 1 on dec 22 and sq 12 on dec 24', 'dec 22 UA1, dec 24 SQ12', 'united 1 dec 22 SQ12 dec 24']) assert.deepEqual(parseAsk(q, ctx).intents.map((i) => i.code + ' ' + i.date), ['UA1 2026-12-22', 'SQ12 2026-12-24'], q); // each flight has its own day
assert.deepEqual(parseAsk('UA1 and SQ12 tomorrow', ctx).intents.map((i) => i.code + ' ' + i.date), ['UA1 ' + TOMORROW, 'SQ12 ' + TOMORROW]);
assert.equal(parseAsk('united 1930', ctx).intents[0].say, 'United 1930 · today');
assert.equal(parseAsk('  UA   1930 ', ctx).text, 'ua 1930');
ok('flights: codes, callsigns, names, glued and spaced');

// extra words, lower case, missing spaces
is("i'm on UA 1930", flight('UA1930'));
is('im on united 1930 tomorrow', flight('UA1930', TOMORROW));
is('can you find delta 5', flight('DL5'));
is('please show me american 100 please', flight('AA100'));
is('hey can you find united 1930 for me', flight('UA1930'));
is('CAN YOU SHOW ME UA 1930', flight('UA1930'));
is('ua1930tomorrow', flight('UA1930', TOMORROW));
is('UA1930 tmrw', flight('UA1930', TOMORROW));
is('is ua 1930 delayed', flight('UA1930'));
is('whats up with american 100', flight('AA100'));
ok('flights: extra words and loose typing');

// ---------------------------------------------------------------- dates
is('ua 1930 today', flight('UA1930', TODAY));
is('ua 1930 tonight', flight('UA1930', TODAY));
is('ua 1930 12/22', flight('UA1930', '2026-12-22'));
is('ua 1930 12/22/26', flight('UA1930', '2026-12-22'));
is('ua 1930 on 2026-12-22', flight('UA1930', '2026-12-22'));
is('ua 1930 december 22nd', flight('UA1930', '2026-12-22'));
is('ua 1930 22 dec', flight('UA1930', '2026-12-22'));
is('ua 1930 the 22nd', flight('UA1930', '2026-12-22'));
is('ua 1930 the 5th', flight('UA1930', '2027-01-05')); // the next 5th
is('ua 1930 in 3 days', flight('UA1930', '2026-12-23'));
is('ua 1930 next week', flight('UA1930', '2026-12-27'));
is('ua 1930 friday', flight('UA1930', '2026-12-25'));
is('ua 1930 this friday', flight('UA1930', '2026-12-25'));
is('ua 1930 last friday', flight('UA1930', '2026-12-18'));
is('ua 1930 monday morning', flight('UA1930', '2026-12-21'));
is('ua 1930 sunday', flight('UA1930', TODAY)); // today is a Sunday
is('ua 1930 next sunday', flight('UA1930', '2026-12-27'));
is('dl 5 day after tomorrow', flight('DL5', '2026-12-22'));
is('ua 1930 jan 3', flight('UA1930', '2027-01-03')); // no year said: the one closest to today
is('ua 1930 nov 26', flight('UA1930', '2026-11-26'));
is('ua 5 september 11', flight('UA5', '2026-09-11'));
is('spirit 123 on march 3', flight('NK123', '2026-03-03')); // Spirit stopped flying in May 2026: the last March 3 it flew
is('spirit 123 tomorrow', flight('NK123', TOMORROW));
// "today" is the visitor's day, not the server's
is('ua 1 today', flight('UA1', '2026-12-20'), { ...ctx, now: Date.parse('2026-12-21T06:30:00Z'), tz: 'America/Los_Angeles' });
is('ua 1 today', flight('UA1', '2026-12-21'), { ...ctx, now: Date.parse('2026-12-21T06:30:00Z'), tz: 'Asia/Tokyo' });
is('ua 1 tomorrow', flight('UA1', '2027-01-01'), { ...ctx, now: Date.parse('2026-12-31T20:00:00Z'), tz: 'America/New_York' });
ok('dates: words, weekdays, month and day, slashes, the next 22nd, in three days, the visitor\'s own today');

// ---------------------------------------------------------------- routes
is('United from Dulles to San Diego', route('UA', ['IAD'], ['SAN']));
assert.equal(parseAsk('United from Dulles to San Diego', ctx).intents[0].say, 'United · Washington Dulles (IAD) to San Diego (SAN) · today');
is('my flight from IAD to SAN this afternoon', route(null, ['IAD'], ['SAN'], TODAY, AFTERNOON));
is('dulles to san diego', route(null, ['IAD'], ['SAN']));
is('SFO → JFK tomorrow morning', route(null, ['SFO'], ['JFK'], TOMORROW, MORNING));
is('flying to San Diego from DC on united tonight', route('UA', DC, ['SAN'], TODAY, NIGHT));
is('delta atl-lax 5pm', route('DL', ['ATL'], ['LAX'], TODAY, null, 1020));
is('LAX to NYC', route(null, ['LAX'], NYC));
is('my flight to San Diego today', route(null, [], ['SAN']));
is('UNITED FROM DULLES TO SAN DIEGO', route('UA', ['IAD'], ['SAN']));
is('iad→san', route(null, ['IAD'], ['SAN']));
is('iad -> san', route(null, ['IAD'], ['SAN']));
is('LAX-JFK', route(null, ['LAX'], ['JFK']));
is('lax jfk', route(null, ['LAX'], ['JFK']));
is('den to sea', route(null, ['DEN'], ['SEA']));
is('dal to hou', route(null, ['DAL'], ['HOU']));
is('from den', route(null, ['DEN'], []));
is('iad to san noon', route(null, ['IAD'], ['SAN'], TODAY, null, 720));
is('iad to san at midnight', route(null, ['IAD'], ['SAN'], TODAY, null, 0));
is('iad to san 5:30 pm', route(null, ['IAD'], ['SAN'], TODAY, null, 1050));
is('iad to san 17:30', route(null, ['IAD'], ['SAN'], TODAY, null, 1050));
is('iad to san red-eye', route(null, ['IAD'], ['SAN'], TODAY, REDEYE));
is('iad to san this evening', route(null, ['IAD'], ['SAN'], TODAY, EVENING));
is('iad to san tomorrow night', route(null, ['IAD'], ['SAN'], TOMORROW, NIGHT));
is('flying from boston to chicago on american next tuesday at 8am', route('AA', ['BOS'], CHI, '2026-12-22', null, 480));
is('im flying delta from atlanta to los angeles', route('DL', ['ATL'], LA));
is('i am on the united flight from denver to newark this morning', route('UA', ['DEN'], ['EWR'], TODAY, MORNING));
is('where is the southwest flight from midway to vegas', route('WN', ['MDW'], ['LAS']));
is('can you track my flight from jfk to lax please', route(null, ['JFK'], ['LAX']));
is('to honolulu from lax on hawaiian tomorrow', route('HA', ['LAX'], ['HNL'], TOMORROW));
is('leaving phoenix for dallas tonight', route(null, ['PHX'], ['DFW', 'DAL'], TODAY, NIGHT));
is('landing in denver from chicago this afternoon', route(null, CHI, ['DEN'], TODAY, AFTERNOON));
is('out of jfk into heathrow', route(null, ['JFK'], ['LHR']));
is('southwest to vegas', route('WN', [], ['LAS']));
is('the 8am from boston to dc tomorrow', route(null, ['BOS'], DC, TOMORROW, null, 480));
is('alaska from seattle to anchorage', route('AS', ['SEA'], ['ANC']));
ok('routes: both ends, one end, arrows and hyphens, airline, part of the day, clock time');

// a flight number and a route together: both, the flight first
assert.deepEqual(kinds('UA 1930 from IAD to SAN tomorrow'), ['flight:UA1930', 'route']);
assert.deepEqual(parseAsk('UA 1930 from IAD to SAN tomorrow', ctx).intents[1], { kind: 'route', al: 'UA', o: ['IAD'], d: ['SAN'], date: TOMORROW, tod: null, time: null, say: 'United · Washington Dulles (IAD) to San Diego (SAN) · tomorrow' });

// ---------------------------------------------------------------- places
const dest = (q, d) => is('to ' + q, { kind: 'route', d });
dest('dulles', ['IAD']); dest('reagan', ['DCA']); dest('national', ['DCA']); dest('DCA', ['DCA']); dest('bwi', ['BWI']); dest('baltimore', ['BWI']);
dest('jfk', ['JFK']); dest('kennedy', ['JFK']); dest('laguardia', ['LGA']); dest('la guardia', ['LGA']); dest('newark', ['EWR']);
dest("o'hare", ['ORD']); dest('ohare', ['ORD']); dest('midway', ['MDW']); dest('logan', ['BOS']); dest('hartsfield', ['ATL']); dest('atlanta', ['ATL']);
dest('dfw', ['DFW']); dest('love field', ['DAL']); dest('hobby', ['HOU']); dest('bush', ['IAH']); dest('intercontinental', ['IAH']);
dest('sky harbor', ['PHX']); dest('vegas', ['LAS']); dest('harry reid', ['LAS']); dest('mccarran', ['LAS']); dest('sea-tac', ['SEA']); dest('seatac', ['SEA']);
dest('lax', ['LAX']); dest('sfo', ['SFO']); dest('oakland', ['OAK']); dest('san jose', ['SJC']); dest('san jose costa rica', ['SJO']); dest('burbank', ['BUR']);
dest('orange county', ['SNA']); dest('john wayne', ['SNA']); dest('long beach', ['LGB']); dest('ontario', ['ONT']); dest('san diego', ['SAN']);
dest('denver', ['DEN']); dest('salt lake', ['SLC']); dest('salt lake city', ['SLC']); dest('minneapolis', ['MSP']); dest('detroit', ['DTW']); dest('philly', ['PHL']);
dest('charlotte', ['CLT']); dest('fort lauderdale', ['FLL']); dest('ft lauderdale', ['FLL']); dest('orlando', ['MCO']); dest('tampa', ['TPA']); dest('nashville', ['BNA']);
dest('austin', ['AUS']); dest('new orleans', ['MSY']); dest('honolulu', ['HNL']); dest('maui', ['OGG']); dest('kona', ['KOA']); dest('anchorage', ['ANC']);
dest('portland', ['PDX']); dest('portland maine', ['PWM']); dest('Portland, ME', ['PWM']); dest('portland oregon', ['PDX']);
dest('heathrow', ['LHR']); dest('gatwick', ['LGW']); dest('frankfurt', ['FRA']); dest('amsterdam', ['AMS']); dest('cancun', ['CUN']); dest('mexico city', ['MEX']);
dest('toronto', ['YYZ']); dest('toronto ontario', ['YYZ']); dest('vancouver', ['YVR']);
// cities with several airports: all of them, the main one first
dest('new york', NYC); dest('nyc', NYC); dest('washington', DC); dest('dc', DC); dest('chicago', CHI); dest('los angeles', LA); dest('la', LA); dest('LA', LA);
dest('san francisco', SF); dest('sf', SF); dest('the bay area', SF); dest('dallas', ['DFW', 'DAL']); dest('houston', ['IAH', 'HOU']); dest('miami', ['MIA', 'FLL']);
dest('south florida', ['MIA', 'FLL']); dest('london', ['LHR', 'LGW']); dest('tokyo', ['HND', 'NRT']); dest('paris', ['CDG', 'ORY']);
// a city and one of its own airports side by side are one place
dest('new york jfk', ['JFK']); dest('chicago ohare', ['ORD']); dest('washington dulles', ['IAD']); dest('london heathrow', ['LHR']); dest('washington, dc', DC); dest('New York, NY', NYC);
is('miami to fort lauderdale', route(null, ['MIA'], ['FLL']));
is('seattle washington to portland oregon', route(null, ['SEA'], ['PDX']));
is('san jose costa rica to lax', route(null, ['SJO'], ['LAX']));
// towns that hold an airline's name or a weekday
is('santa ana to oakland', route(null, ['SNA'], ['OAK']));
is('southwest from baton rouge to dallas', route('WN', ['BTR'], ['DFW', 'DAL']));
is('delta from salt lake city to sun valley', route('DL', ['SLC'], ['SUN']));
is('alaska to hawaii', route(null, ['ANC', 'FAI', 'JNU'], ['HNL', 'OGG', 'KOA', 'LIH', 'ITO']));
is('to SAT', { kind: 'route', d: ['SAT'] }); // in capitals after "to", a weekday's letters are San Antonio
is('to JAN', { kind: 'route', d: ['JAN'] });
is('birmingham', { kind: 'airport', code: 'BHM' }); // a tie goes to the US airport
is('jackson wyoming', { kind: 'airport', code: 'JAC' });
ok('places: every nickname and city group, regions after a town, ties');

// ---------------------------------------------------------------- one airport
is('ATL', { kind: 'airport', code: 'ATL' });
is("show me O'Hare", { kind: 'airport', code: 'ORD' });
is("what's happening at JFK", { kind: 'airport', code: 'JFK' });
is('atl', { kind: 'airport', code: 'ATL' });
is('den', { kind: 'airport', code: 'DEN' });
is('go to atl', { kind: 'airport', code: 'ATL' });
is('zoom to denver', { kind: 'airport', code: 'DEN' });
is('delays at ewr', { kind: 'airport', code: 'EWR' });
assert.deepEqual(kinds('new york'), ['airport:JFK', 'airport:LGA', 'airport:EWR']);
assert.deepEqual(kinds('portland or seattle'), ['airport:PDX', 'airport:SEA']);
assert.equal(parseAsk('ORD', ctx).intents[0].say, "Chicago O'Hare (ORD)");
ok('airports: a code, a name, "at JFK"');

// ---------------------------------------------------------------- events and the list of them
const ev = (q, id) => is(q, { kind: 'event', id });
const GS = '2026-11-13-faa-nationwide-ground-stop', S11 = '2001-09-11-airspace-shutdown';
ev('9/11', S11); ev('september 11', S11); ev('sept 11 2001', S11); ev('replay 9/11', S11); ev('nine eleven', S11);
ev('the ground stop', GS); ev('latest ground stop', GS); ev('last ground stop', GS); ev('ground stop', GS); ev('play the ground stop', GS); ev('the nationwide ground stop', GS);
ev('nov 13 ground stop', GS); ev('friday the 13th', GS); ev('november 13', GS);
ev('previous ground stop', '2023-01-11-faa-notam-outage'); ev('faa ground stop 2023', '2023-01-11-faa-notam-outage');
ev('crowdstrike', '2024-07-19-crowdstrike-outage'); ev('watch the crowdstrike outage', '2024-07-19-crowdstrike-outage');
ev('notam outage', '2023-01-11-faa-notam-outage');
ev('southwest meltdown', '2022-12-21-southwest-holiday-meltdown');
ev('american airlines outage', '2026-07-28-american-airlines-it-outage');
ev('american airlines christmas eve', '2024-12-24-american-airlines-christmas-eve');
ev('delta outage', '2026-11-22-delta-weight-balance-outage');
ev('delta outage 2016', '2016-08-08-delta-power-outage');
ev('united outage 2015', '2015-07-08-united-router-ground-stop');
ev('united outage', '2026-11-16-united-system-outage');
ev('chicago fire', '2014-09-26-chicago-center-fire');
ev('lax radar outage', '2026-12-18-lax-radar-outage');
ev('southwest router', '2016-07-20-southwest-router-outage');
ev('the government shutdown', '2025-11-07-shutdown-flight-reductions');
ev('u2 spy plane', '2014-04-30-los-angeles-center-eram-failure');
ev('aerodata', '2019-04-01-aerodata-outage');
for (const q of ['past ground stops', 'history', 'historical events', 'outages', 'events', 'show me history', 'are there any outages', 'ground stops']) is(q, { kind: 'history' });
assert.deepEqual(kinds('southwest meltdown'), ['event:2022-12-21-southwest-holiday-meltdown']); // the router failure of 2016 was not a meltdown
assert.equal(parseAsk('the ground stop', ctx).intents[0].say, 'FAA nationwide ground stop (network failure) · Nov 13, 2026');
// every event in the file can be reached by its own title
for (const e of events) { const r = parseAsk(e.title, ctx); assert.equal(r.intents[0].kind, 'event', e.title); assert.ok(r.intents.some((i) => i.id === e.id), `"${e.title}" did not find ${e.id}: ${JSON.stringify(r.intents.map((i) => i.id))}`); phrases++; }
ok('events: September 11, the ground stop, outages by airline and year, the list');

// ---------------------------------------------------------------- live stats
const st = (q, id) => is(q, { kind: 'stat', id });
st('fastest plane right now', 'fastest'); st("what's the biggest plane in the air", 'biggest'); st('who has the most people on', 'people'); st('longest flight in the air', 'longest');
st('highest', 'highest'); st('busiest airport', 'busiest'); st('oldest plane flying', 'oldest'); st('how many planes are up', 'total'); st('strongest wind', 'wind'); st('any emergencies', 'emergency');
st('newest plane in the sky', 'newest'); st('coldest', 'coldest'); st('steepest climb', 'climb'); st('who is climbing fastest', 'climb'); st('most common plane', 'common');
st('which airline has the most planes up', 'airline'); st('biggest airline right now', 'airline'); st('squawking 7700', 'emergency'); st('whats the fastest plane over denver', 'fastest'); st('how many people are in the air', 'total');
for (const q of ['stats', 'interesting things', "what's interesting", 'fun facts', 'show me something interesting']) is(q, { kind: 'stats' });
ok('stats: all fifteen, and the list of them');

// ---------------------------------------------------------------- map layers
const layer = (q, id, on) => is(q, { kind: 'layer', id, on });
layer('show mountains', 'terrain', true); layer('turn on topography', 'terrain', true); layer('add rivers and lakes', 'water', true); layer('hide the rain', 'radar', false); layer('earthquakes off', 'quake', false);
layer('show the other planes', 'planes', true); layer('bring the other planes back', 'planes', true); layer('just my flight', 'planes', false); layer('hide the other planes', 'planes', false);
layer('terrain off', 'terrain', false); layer('show radar', 'radar', true); layer('fire', 'fire', true); layer('show fires', 'fire', true); layer('hide volcanoes', 'volc', false); layer('show weather warnings', 'warn', true);
assert.deepEqual(kinds('show mountains and rain'), ['layer:terrain', 'layer:radar']);
// most layers are off when the page opens, so asking for one by name has to bring it
layer('show ships', 'ships', true); layer('boats', 'ships', true); layer('hide the ships', 'ships', false); layer('show trains', 'trains', true); layer('buses off', 'trains', false); layer('show me the satellites', 'sat', true); layer('starlink', 'sat', true);
layer('lightning', 'light', true); layer('show turbulence', 'turb', true); layer('street traffic off', 'cars', false); layer('hide other traffic', 'planes', false);
assert.deepEqual(kinds('show ships and trains'), ['layer:ships', 'layer:trains']);
ok('layers: on and off, by many names');

// ---------------------------------------------------------------- views and cameras
const view = (q, id) => is(q, { kind: 'view', id });
view('live', 'live'); view('right now', 'live'); view('go live', 'live'); view('back to live', 'live'); view('cinematic', 'cine'); view('movie mode', 'cine'); view('pov', 'pov'); view('cockpit view', 'pov'); view('gopro', 'pov');
view('step inside', 'cabin'); view('how full is it', 'cabin'); view('how packed', 'cabin'); view('share this', 'share'); view('notify me', 'alerts'); view("alert me if it's delayed", 'alerts');
view('zoom out', 'home'); view('show alaska', 'alaska'); view('alaska', 'alaska'); view('hawaii', 'hawaii'); view('show everything', 'all'); view('full screen', 'immersive'); view('about', 'about'); view('help', 'about');
view('let me know if anything changes', 'alerts'); view('united states', 'home');
// a view said about a flight: the flight first, then the view
assert.deepEqual(kinds('share UA 1930'), ['flight:UA1930', 'view:share']);
assert.deepEqual(kinds('how full is united 1930'), ['flight:UA1930', 'view:cabin']);
assert.deepEqual(kinds('alert me if AA 1 is delayed'), ['flight:AA1', 'view:alerts']);
assert.deepEqual(kinds('pov of delta 5'), ['flight:DL5', 'view:pov']);
assert.deepEqual(kinds('step inside my flight from sfo to jfk'), ['route', 'view:cabin']);
ok('views: live, cameras, cabin, share, alerts, regions, and on top of a flight');

// ---------------------------------------------------------------- a moment to rewind to (clock times are US Eastern)
const when = (q, iso, c = ctx) => is(q, { kind: 'when', at: unix(iso) }, c);
when('yesterday at 5pm', '2026-12-19T22:00:00Z');
when('show me last friday 8am', '2026-12-18T13:00:00Z');
when('nov 26 2026 3pm', '2026-11-26T20:00:00Z');
when('2026-12-01 14:30', '2026-12-01T19:30:00Z');
when('july 4 2026 at 3pm', '2026-07-04T19:00:00Z'); // daylight time: four hours from UTC, not five
when('march 8 2026 3am', '2026-03-08T07:00:00Z'); // the morning the clocks went forward
when('march 7 2026 3am', '2026-03-07T08:00:00Z');
when('rewind to yesterday 5pm', '2026-12-19T22:00:00Z');
when('yesterday', '2026-12-19T17:00:00Z'); // no time said: noon
when('last night', '2026-12-20T02:00:00Z');
when('this morning', '2026-12-20T13:00:00Z');
when('5pm', '2026-12-19T22:00:00Z'); // 5 p.m. today has not happened yet: the last one
when('2 days ago at noon', '2026-12-18T17:00:00Z');
when('go back to nov 13 at 4pm', '2026-11-13T21:00:00Z');
assert.equal(parseAsk('yesterday at 5pm', ctx).intents[0].say, 'Yesterday · 5:00 PM ET');
assert.deepEqual(kinds('tomorrow at 5pm'), ['search']); // nothing to rewind to yet
ok('rewind: Eastern clock times, winter and summer, the day the clocks change');

// ---------------------------------------------------------------- plans
const plan = (q, legs) => is(q, { kind: 'plan', legs });
plan('plan new york to la tomorrow then la to seattle friday', [{ al: null, o: NYC, d: LA, date: TOMORROW }, { al: null, o: LA, d: ['SEA'], date: '2026-12-25' }]);
plan('boston to denver dec 22 and back dec 28', [{ al: null, o: ['BOS'], d: ['DEN'], date: '2026-12-22' }, { al: null, o: ['DEN'], d: ['BOS'], date: '2026-12-28' }]);
plan('round trip sfo to hnl jan 3 to jan 10', [{ al: null, o: ['SFO'], d: ['HNL'], date: '2027-01-03' }, { al: null, o: ['HNL'], d: ['SFO'], date: '2027-01-10' }]);
plan('plan a trip: JFK-LHR on the 22nd, LHR-CDG the 24th', [{ al: null, o: ['JFK'], d: ['LHR'], date: '2026-12-22' }, { al: null, o: ['LHR'], d: ['CDG'], date: '2026-12-24' }]);
plan('plan boston to denver friday', [{ al: null, o: ['BOS'], d: ['DEN'], date: '2026-12-25' }]);
plan('boston to denver dec 22 - dec 28', [{ al: null, o: ['BOS'], d: ['DEN'], date: '2026-12-22' }, { al: null, o: ['DEN'], d: ['BOS'], date: '2026-12-28' }]);
plan('la to vegas tomorrow and back sunday', [{ al: null, o: LA, d: ['LAS'], date: TOMORROW }, { al: null, o: ['LAS'], d: LA, date: '2026-12-27' }]);
plan('plan united from newark to sfo tomorrow then delta from sfo to seattle on thursday', [{ al: 'UA', o: ['EWR'], d: ['SFO'], date: TOMORROW }, { al: 'DL', o: ['SFO'], d: ['SEA'], date: '2026-12-24' }]);
plan('map out denver to phoenix tomorrow then to san diego friday', [{ al: null, o: ['DEN'], d: ['PHX'], date: TOMORROW }, { al: null, o: ['PHX'], d: ['SAN'], date: '2026-12-25' }]);
plan('multi city: ord-dfw dec 21; dfw-mia dec 23; mia-ord dec 27', [{ al: null, o: ['ORD'], d: ['DFW'], date: '2026-12-21' }, { al: null, o: ['DFW'], d: ['MIA'], date: '2026-12-23' }, { al: null, o: ['MIA'], d: ['ORD'], date: '2026-12-27' }]);
plan('nyc to chicago monday then chicago to denver wednesday then back to nyc friday', [{ al: null, o: NYC, d: CHI, date: '2026-12-21' }, { al: null, o: CHI, d: ['DEN'], date: '2026-12-23' }, { al: null, o: ['DEN'], d: NYC, date: '2026-12-25' }]);
plan('boston to denver and back', [{ al: null, o: ['BOS'], d: ['DEN'], date: null }, { al: null, o: ['DEN'], d: ['BOS'], date: null }]);
plan('plan a trip', []);
ok('plans: then, and back, round trip, a list with commas, a range of dates');

// ---------------------------------------------------------------- what must never happen
// ordinary words are not airports, and a bare number is not a flight
for (const w of ['can', 'and', 'the', 'fly', 'day', 'sun', 'mon', 'sat', 'jan']) {
  for (const q of [w, `to ${w}`, `i ${w} see`, w.toUpperCase() + ' YOU SHOW ME']) { const r = parseAsk(q, ctx); phrases++; assert.ok(!r.intents.some((i) => i.kind === 'airport' || i.kind === 'route' || i.kind === 'flight'), `"${q}" became ${JSON.stringify(r.intents)}`); }
}
const search = (q) => is(q, { kind: 'search' });
for (const q of ['i can fly any day', 'what a nice day to fly', 'the mobile ui is broken', 'reading a book', 'gate b12', 'a320', 'B737', 'terminal 3', 'top 5', '1930', 'flight 1930', 'as 123', 'room 237', 'see you in 5',
  'how are you', 'one way or another', 'fly me to the moon', 'march madness', 'sat next to me', 'the sun is out today', 'hello', 'asdfgh', 'call me at 555 1234', 'tell me a joke', 'why is my flight late']) search(q);
is('united', { kind: 'search', q: 'united', al: 'UA' }); // an airline alone is a hint, not a flight
is('delta', { kind: 'search', al: 'DL' });
is('sun country', { kind: 'search', al: 'SY' });
assert.deepEqual(kinds('at 5pm'), ['when']); // "AT" is Royal Air Maroc only in capitals with a number
is('AT 205', flight('AT205'));
assert.deepEqual(kinds('delta 5pm'), ['search']); // a time, not flight 5
assert.deepEqual(kinds('united 2015 outage'), ['event:2015-07-08-united-router-ground-stop']); // a year, not flight 2015
assert.deepEqual(parseAsk('', ctx).intents, []); assert.deepEqual(parseAsk('   ', ctx).intents, []); assert.deepEqual(parseAsk(null, ctx).intents, []); assert.deepEqual(parseAsk('?!', ctx).intents, []);
ok('never: common words as airports, bare numbers as flights, an airline alone as a flight');

// ---------------------------------------------------------------- the function itself
{
  const a = JSON.stringify(parseAsk('flying to San Diego from DC on united tonight', ctx)), b = JSON.stringify(parseAsk('flying to San Diego from DC on united tonight', ctx)); assert.equal(a, b);
  assert.doesNotThrow(() => parseAsk('ua 1930')); assert.equal(parseAsk('ua 1930').intents[0].code, 'UA1930'); // no ctx: still reads a flight
  assert.equal(parseAsk('dulles to san diego', { now: NOW }).intents[0].kind, 'search'); // no airports list: no places
  assert.equal(parseAsk('the ground stop', { airports, now: NOW }).intents[0].kind, 'search'); // no events list: no events
  assert.doesNotThrow(() => parseAsk('ua 1930 today', { ...ctx, tz: 'Not/A_Zone' }));
  assert.doesNotThrow(() => parseAsk('x'.repeat(5000) + ' to jfk ' + '9/11 '.repeat(300), ctx));
  for (const q of ['from', 'to', 'to to to', 'from to', '- - -', 'then then', 'and back', ', , ,', 'the the', 'at', '12/45', '99:99', '2026-13-40', 'ua 0', 'flight', 'plan to', 'round trip']) assert.doesNotThrow(() => parseAsk(q, ctx), q);
  assert.equal(IATA_ICAO.XP, 'VXP'); assert.equal(ICAO_IATA.VXP, 'XP'); assert.equal(IATA_ICAO.HA, 'ASA'); assert.equal(ICAO_IATA.ASA, 'AS'); assert.equal(ICAO_IATA.HAL, 'HA'); assert.equal(IATA_ICAO.NK, 'NKS'); assert.ok(NAMES.some(([n, c]) => n === 'UNITED' && c === 'UA'));
  const c = chips(ctx); assert.ok(Array.isArray(c) && c.length >= 7 && c.length <= 10 && c.every((x) => typeof x === 'string' && x.length < 60));
  for (const q of c) { const r = parseAsk(q, ctx); assert.ok(r.intents.length && r.intents[0].kind !== 'search', `the example "${q}" is not understood`); }
  assert.ok(Array.isArray(chips()) && chips().length >= 7);
  ok('the function: the same answer twice, missing ctx, odd input, the examples for an empty box');
}
// any words at all: never a throw, never more than four intents, every field of every intent well formed
{
  const vocab = `ua 1930 united delta dl 5 from to at in on the my flight flying jfk lax sfo den sea atl ord nyc la dc dulles san diego chicago new york - , then and back round trip plan tomorrow today yesterday tonight friday
last next this dec 22 12/22 2026-12-22 5pm 8am 17:30 noon morning afternoon red-eye the 22nd in 3 days ground stop outage 9/11 crowdstrike history fastest biggest plane most people show hide mountains rain planes other
live pov cinematic step inside share notify me zoom out alaska hawaii please can you i'm a an is it how full 7700 AS AT 123 B6 sat sun mon jan can and fly day → ; : ' . ? 0 99999 portland maine ontario or`.split(/\s+/);
  const codes = new Set(airports.map((a) => a[0])), ids = new Set(events.map((e) => e.id)); let seed = 20261220; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const STAT = new Set(['fastest', 'highest', 'biggest', 'people', 'longest', 'busiest', 'oldest', 'newest', 'wind', 'coldest', 'climb', 'common', 'airline', 'total', 'emergency']);
  const LAYER = new Set(['terrain', 'water', 'radar', 'warn', 'quake', 'fire', 'volc', 'planes', 'ships', 'trains', 'cars', 'sat', 'light', 'turb', 'storm']), VIEW = new Set(['live', 'cine', 'pov', 'cabin', 'share', 'alerts', 'home', 'alaska', 'hawaii', 'all', 'immersive', 'about']);
  const DATE = /^\d{4}-\d\d-\d\d$/, apList = (v) => Array.isArray(v) && v.every((c) => codes.has(c)), count = {};
  for (let k = 0; k < 4000; k++) {
    const q = Array.from({ length: 1 + rnd(9) }, () => vocab[rnd(vocab.length)]).join(' '), r = parseAsk(q, ctx);
    assert.ok(r.intents.length <= 4 && r.intents.length >= (/[a-z0-9]/i.test(q) ? 1 : 0), q); // only punctuation: nothing to read
    for (const i of r.intents) {
      count[i.kind] = (count[i.kind] || 0) + 1; assert.ok(typeof i.say === 'string' && i.say.length > 0, q);
      if (i.kind === 'flight') { assert.match(i.code, /^[A-Z0-9]{2}\d{1,4}[A-Z]?$/, q); assert.match(i.date, DATE, q); }
      else if (i.kind === 'route') { assert.ok(apList(i.o) && apList(i.d) && i.o.length + i.d.length > 0, q); assert.ok(!i.o.some((c) => i.d.includes(c)) || i.o.length > 1 || i.d.length > 1, q); assert.match(i.date, DATE, q); assert.ok(i.al === null || /^[A-Z0-9]{2}$/.test(i.al), q);
        assert.ok(i.tod === null || (Number.isInteger(i.tod.from) && Number.isInteger(i.tod.to)), q); assert.ok(i.time === null || (Number.isInteger(i.time) && i.time >= 0 && i.time < 1440), q); }
      else if (i.kind === 'airport') assert.ok(codes.has(i.code), q);
      else if (i.kind === 'event') assert.ok(ids.has(i.id), q);
      else if (i.kind === 'stat') assert.ok(STAT.has(i.id), q);
      else if (i.kind === 'layer') { assert.ok(LAYER.has(i.id), q); assert.equal(typeof i.on, 'boolean', q); }
      else if (i.kind === 'view') assert.ok(VIEW.has(i.id), q);
      else if (i.kind === 'when') assert.ok(Number.isInteger(i.at) && i.at * 1000 <= NOW, q);
      else if (i.kind === 'plan') { assert.ok(Array.isArray(i.legs), q); for (const l of i.legs) { assert.ok(apList(l.o) && apList(l.d) && l.o.length && l.d.length && l.o.join() !== l.d.join(), q); assert.ok(l.date === null || DATE.test(l.date), q); } }
      else if (i.kind === 'search') assert.ok(typeof i.q === 'string' && i.q.length > 0, q);
      else assert.ok(i.kind === 'history' || i.kind === 'stats', q + ' -> ' + i.kind);
    }
  }
  for (const k of ['flight', 'route', 'airport', 'event', 'stat', 'layer', 'view', 'when', 'plan', 'search']) assert.ok(count[k] > 0, 'the word salad never made a ' + k);
  ok('word salad: 4,000 random phrases, every intent well formed (' + Object.entries(count).map(([k, v]) => k + ' ' + v).join(', ') + ')');
}
// speed: under 5 ms a phrase once the index is built (it is far under; the limit is the promise made to the page)
{
  const fresh = { airports: airports.slice(), events, now: NOW, tz: 'America/Los_Angeles' };
  const spent = (from) => { const c = process.cpuUsage(from); return (c.user + c.system) / 1000; }; // (the time it really worked: on a busy machine the clock on the wall also counts everybody else's)
  let c0 = process.cpuUsage(); parseAsk('lax to nyc', fresh); const build = spent(c0);
  const qs = [...new Set(seen)]; c0 = process.cpuUsage(); let worst = 0;
  for (let k = 0; k < 5; k++) for (const q of qs) { const t = performance.now(); parseAsk(q, fresh); worst = Math.max(worst, performance.now() - t); }
  const avg = spent(c0) / (qs.length * 5);
  assert.ok(avg < 5, `average ${avg.toFixed(2)} ms`); assert.ok(build < 500, `index build ${build.toFixed(0)} ms`);
  ok(`speed: index built once in ${build.toFixed(0)} ms, then ${avg.toFixed(3)} ms a phrase on average (slowest ${worst.toFixed(1)} ms) over ${qs.length} phrases`);
}
console.log(`PASS ask (${phrases} phrases)`);
