// Plain-language commands, read in the browser with no network and no model: "united from dulles to san diego this afternoon",
// "the ground stop", "fastest plane right now", "hide the rain", "step inside", "boston to denver dec 22 and back dec 28".
// parseAsk(text, ctx) -> { intents: [best first, at most 4], text }. Every intent has `kind` and `say` (a line for a result row).
//   ctx = { airports: rows of airports.json, events: d/k1/events.json, now: epoch ms, tz: the visitor's IANA zone }
// It is pure: the same text, now and tz always give the same answer. The airport index is built once and kept for the airports array.

// ---------------------------------------------------------------- airlines
// ticket code : callsign code : name as shown : other ways people write it. Extends the tables in api/_flight.js.
// Avelo's callsign code is VXP. Hawaiian flights have flown under Alaska's ASA callsign since 29 Oct 2025, so HA points at ASA;
// the old HAL callsign is still read, for older dates. Spirit stopped flying on 2 May 2026 and stays for older dates.
const AIRLINES = `UA:UAL:United:united express|AA:AAL:American:american eagle|DL:DAL:Delta:delta connection|WN:SWA:Southwest|B6:JBU:JetBlue:jet blue|AS:ASA:Alaska|NK:NKS:Spirit|F9:FFT:Frontier
G4:AAY:Allegiant|HA:ASA:Hawaiian|SY:SCX:Sun Country:suncountry|MX:MXY:Breeze|XP:VXP:Avelo|OO:SKW:SkyWest:sky west|YX:RPA:Republic|MQ:ENY:Envoy|9E:EDV:Endeavor|OH:JIA:PSA|PT:PDT:Piedmont
ZW:AWI:Air Wisconsin|QX:QXE:Horizon|YV:ASH:Mesa|G7:GJS:GoJet:go jet|C5:UCA:CommuteAir:commute air|EV:ASQ:ExpressJet|CP:CPZ:Compass|AX:LOF:Trans States|KS:PEN:PenAir|3M:SIL:Silver|9K:KAP:Cape Air
FX:FDX:FedEx:fed ex,federal express|5X:UPS:UPS|5Y:GTI:Atlas Air:atlas|K4:CKS:Kalitta|AC:ACA:Air Canada|WS:WJA:WestJet:west jet|PD:POE:Porter|TS:TSC:Air Transat:transat|F8:FLE:Flair
AM:AMX:Aeromexico:aero mexico|Y4:VOI:Volaris|VB:VIV:Viva Aerobus:viva|CM:CMP:Copa|AV:AVA:Avianca|LA:LAN:LATAM|JJ:TAM:LATAM Brasil|AD:AZU:Azul|BA:BAW:British Airways:british|VS:VIR:Virgin Atlantic:virgin
LH:DLH:Lufthansa|AF:AFR:Air France|KL:KLM:KLM|IB:IBE:Iberia|EI:EIN:Aer Lingus|LX:SWR:Swiss|OS:AUA:Austrian|SK:SAS:SAS:scandinavian|AY:FIN:Finnair|TP:TAP:TAP:tap portugal,tap air portugal|AZ:ITY:ITA:ita airways
TK:THY:Turkish|FI:ICE:Icelandair:iceland air|LO:LOT:LOT Polish|DY:NOZ:Norwegian|EK:UAE:Emirates|QR:QTR:Qatar Airways:qatar|EY:ETD:Etihad|SV:SVA:Saudia|LY:ELY:El Al|AI:AIC:Air India|NH:ANA:ANA:all nippon
JL:JAL:Japan Airlines:jal,japan air|KE:KAL:Korean Air:korean|OZ:AAR:Asiana|CX:CPA:Cathay Pacific:cathay|BR:EVA:EVA Air|CI:CAL:China Airlines|CA:CCA:Air China|MU:CES:China Eastern|CZ:CSN:China Southern
SQ:SIA:Singapore Airlines|PR:PAL:Philippine Airlines:philippine|QF:QFA:Qantas|NZ:ANZ:Air New Zealand|FJ:FJI:Fiji Airways|XE:JSX:JSX|LF:VTE:Contour|QK:JZA:Jazz|RV:ROU:Air Canada Rouge:rouge|WG:SWG:Sunwing
8C:ATN:Air Transport International|GB:ABX:ABX Air:abx|KH:AAH:Aloha Air Cargo|4B:BTQ:Boutique Air|M6:AJT:Amerijet|PO:PAC:Polar Air Cargo|CV:CLX:Cargolux|UP:BHS:Bahamasair|BW:BWA:Caribbean Airlines|DE:CFG:Condor
ET:ETH:Ethiopian|MS:MSR:EgyptAir:egypt air|RJ:RJA:Royal Jordanian|AT:RAM:Royal Air Maroc|SA:SAA:South African|VN:HVN:Vietnam Airlines|5J:CEB:Cebu Pacific|BF:FBU:French bee|ZG:TZP:Zipair|JX:SJX:Starlux
TN:THT:Air Tahiti Nui|U2:EZY:easyJet:easy jet|FR:RYR:Ryanair|W6:WZZ:Wizz Air:wizz|HU:CHH:Hainan`.split(/[|\n]/).map((r) => r.split(':'));
export const IATA_ICAO = Object.fromEntries(AIRLINES.map((a) => [a[0], a[1]]));
export const ICAO_IATA = { ...Object.fromEntries(AIRLINES.slice().reverse().map((a) => [a[1], a[0]])), HAL: 'HA' }; // ASA is Alaska (the first listed wins); HAL is Hawaiian's old callsign
export const NAMES = AIRLINES.flatMap((a) => [a[2], ...(a[3] ? a[3].split(',') : [])].map((n) => [n.toUpperCase(), a[0]]));
const AL_SAY = Object.fromEntries(AIRLINES.map((a) => [a[0], a[2]]));
const AL_NAME = new Map(); // "sun country" -> SY
for (const a of AIRLINES) for (const n of [a[2], ...(a[3] ? a[3].split(',') : [])]) { const k = n.toLowerCase(); AL_NAME.set(k, a[0]); if (/ (airlines|airways|air)$/.test(k)) AL_NAME.set(k.replace(/ (airlines|airways|air)$/, ''), AL_NAME.get(k.replace(/ (airlines|airways|air)$/, '')) || a[0]); }
for (const k of ['china', 'singapore', 'fiji', 'caribbean', 'vietnam', 'eva', 'atlas', 'polar', 'aloha', 'boutique', 'cape', 'el', 'air', 'trans', 'wizz']) AL_NAME.delete(k); // places and plain words, never an airline alone
AL_NAME.set('atlas', '5Y');
const AL_TAIL = new Set(['airlines', 'airline', 'airways', 'air', 'lines', 'express', 'connection', 'eagle']);

// ---------------------------------------------------------------- words
const set = (s) => new Set(s.split(/\s+/).filter(Boolean));
// two-letter English words that are also airline codes: an airline only in capitals with a number after ("AS 123")
const EN2 = set('as at am up la de et ms sa ha ai no oh ad lo ok hi me my in on to do go so we he be if is it of or us by an pa ma');
// three-letter words that are never an airport unless written in capitals right after from/to
const NEVER = set(`can and the fly day sun mon sat jan feb mar apr may jun jul aug sep oct nov dec tue wed thu fri you for are was has had not but all any its his her our out off now how who why way got get
see let put use new old one two six ten yes too yet nor did top low big far few lot bit end ago air jet sky map eta pov hey hmm pls plz thx yep yup nah lol omg btw fyi tbh utc gmt est edt cst cdt mst mdt pst pdt usa faa atc tsa
say ask add set run own due via per she him try key led pay win tie`);
// three-letter English words that are also airport codes: an airport only with from/to beside them or in capitals
// (lax, den, oak and pit are left out on purpose: typed alone they nearly always mean the airport)
const EN3 = set(`sea man mad fat hot law lit mob pie rap art eat ear gum ace arc ark arm bar bay bed beg bet bob bog boo boy bud bun bus cab cap cat cod coo cue cup dab dad dam die dig dog dub ebb elf elm eve fog fun gel gem
gig gym ham her hid hog inn jog kin lap mid nap orb pad pat peg pen per pet pop pub rib rob rot row rut sag sap saw sin sit sly sob son sow spy sub tab tag tap tin toe toy tub tug van yak yam age aim ale ant ape ash ate awe axe bad
bag ban bat bee bid bin bit bow box bug bum but buy bye car cog con cop cot cow coy cry cub cut dew dim dip doc doe don dot dry dug duo dye eel egg ego elk emu era ewe eye fan fax fed fee fig fin fir fit fix flu foe fox fry fur
gap gas gin god gun gut guy hat hay hen hip hit hop hub hue hug hum hut ice icy ill ink ion ivy jab jam jar jaw jay jig job jot joy jug keg kid kit lab lad lag lay leg lid lie lip log mat men met mix mom mop mud mug net nil nod
nun nut oar oat odd oil opt ore owe owl pal pan par paw pea pig pin ply pod pot pro pun pup rag ram ran rat raw ray red rid rig rim rip rod roe rub rug rum rye sad sew shy sip sir ski sod soy spa sue sum tan tar tax tea tip ton
tow urn vat vet vow war wax web wee wet wig wit woe won woo wow zap zip zoo abs aha aid ail alt amp app apt bro cam del dev duh etc faq gps max min mic pic pre rec rep rev sec tad tho vid fav wow`);
// town names that are also ordinary words: a place only with from/to in front
const ORDINARY = set(`nice mobile split reading orange page male tours bath sale hope eagle home normal liberal marathon enterprise alert bend best along man bar van mary hay young david george gary cork mesa horn hail
fare dole bole bale mare tame saga ruby ogle wick colon moron natal cali cruz flor coen goin hana kone paro pori pula reus sado sari tiga wau golden grand central union liberty progress paradise independence
kent sandy salt shell cross rock lake river mount island point bay beach summit white black green blue ely ord show live plan share cabin stat stats fire rain radar wind cold water total common people speed climb inside
movie history outage goto alliance beaver bishop emerald imperial meridian midland platinum salmon terrace freeland corning march august june july april may friday sunday monday how what which who where when why most many much more some any every other others just only with without near over under about`);
const FROM_W = set('from leaving departing depart departs frm');
const TO_W = set('to into toward towards arriving arrives landing lands 2');
const AT_W = set('at in near around over above by');
const ROLE_SKIP = set('the a an my our your');
const FLT_W = set('flight flt number no num');
const GO_W = set('go zoom jump pan move take bring fly center centre focus show look');

const MON = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
const DOW = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };
const NUM_W = { a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
// parts of the day, in minutes: [from, to, the moment a rewind lands on]
const TOD = { morning: [300, 719, 480], afternoon: [720, 1019, 840], evening: [1020, 1259, 1080], night: [1140, 1439, 1260], tonight: [1140, 1439, 1260], redeye: [1320, 300, 1410], overnight: [1320, 300, 1410] };
const MON_SAY = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW_SAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------------------------------------------------------------- places
// nicknames and groups. `*` after a name: only a place with from/to/at in front. `=Label` names a group of several airports.
const NICK = `dulles,washington dulles:IAD|reagan,national*,reagan national,washington national,dca:DCA|bwi,baltimore:BWI|jfk,kennedy,john f kennedy:JFK|laguardia,la guardia,lga:LGA|newark,ewr:EWR
ohare,o hare,ord:ORD|midway,mdw:MDW|logan,boston:BOS|hartsfield,atlanta,hartsfield jackson:ATL|dfw,fort worth,ft worth,dallas fort worth:DFW|love field,love*,dallas love:DAL|hobby*,houston hobby,hou:HOU
bush*,intercontinental*,george bush,bush intercontinental,iah:IAH|sky harbor,phoenix:PHX|vegas,las vegas,harry reid,mccarran:LAS|seatac,sea tac,seattle:SEA|lax:LAX|sfo:SFO|oakland,oak:OAK
san jose:SJC|burbank,hollywood burbank,bob hope:BUR|orange county,john wayne,santa ana:SNA|long beach:LGB|ontario:ONT|san diego,san:SAN|denver,den:DEN|salt lake,salt lake city,slc:SLC
minneapolis,st paul,saint paul,twin cities,minneapolis st paul,msp:MSP|detroit,dtw:DTW|philly,philadelphia,phl:PHL|charlotte,clt:CLT|fort lauderdale,ft lauderdale,fll:FLL|orlando,mco:MCO|tampa,tpa:TPA
nashville,bna:BNA|austin,aus:AUS|new orleans,nola,msy:MSY|honolulu,oahu,hnl:HNL|maui,kahului,ogg:OGG|kona,koa:KOA|kauai,lihue:LIH|hilo:ITO|anchorage,anc:ANC|portland,pdx:PDX|portland maine:PWM
heathrow,london heathrow:LHR|gatwick,london gatwick:LGW|stansted:STN|charles de gaulle,roissy,cdg:CDG|orly:ORY|frankfurt:FRA|amsterdam,schiphol:AMS|narita:NRT|haneda:HND|cancun:CUN|mexico city,cdmx:MEX
toronto,pearson:YYZ|vancouver:YVR|montreal:YUL|athens:ATH|jackson:JAN|rochester:ROC|raleigh,durham,raleigh durham,rdu:RDU|kansas city:MCI|st louis,saint louis:STL|pittsburgh,pit:PIT|cleveland:CLE|cincinnati:CVG|columbus:CMH|indianapolis,indy:IND
san antonio:SAT|sacramento:SMF|albuquerque:ABQ|el paso:ELP|tucson:TUS|reno:RNO|boise:BOI|spokane:GEG|memphis:MEM|louisville:SDF|jacksonville:JAX|charleston:CHS|richmond:RIC|norfolk:ORF|buffalo:BUF
hartford:BDL|providence:PVD|milwaukee:MKE|omaha:OMA|oklahoma city:OKC|tulsa:TUL|jackson hole:JAC|vail:EGE|sun valley:SUN|aspen:ASE|san juan,puerto rico:SJU|guam:GUM|cabo,los cabos,san jose del cabo:SJD
puerto vallarta:PVR|munich:MUC|berlin:BER|rome:FCO|madrid:MAD|barcelona:BCN|dublin:DUB|zurich:ZRH|lisbon:LIS|istanbul:IST|dubai:DXB|doha:DOH|singapore:SIN|hong kong:HKG|sydney:SYD|auckland:AKL
reykjavik,iceland:KEF|panama city panama,panama:PTY|bogota:BOG|lima:LIM|santiago:SCL|delhi,new delhi:DEL|mumbai:BOM|tel aviv:TLV|cairo:CAI|johannesburg:JNB|incheon:ICN|taipei:TPE|manila:MNL
new york,new york city,nyc,ny,manhattan,brooklyn=New York:JFK,LGA,EWR|washington,washington dc,dc=Washington:DCA,IAD,BWI|chicago=Chicago:ORD,MDW|los angeles,la=Los Angeles:LAX,BUR,SNA,LGB,ONT
san francisco,sf,bay area,the bay area,san fran=San Francisco Bay Area:SFO,OAK,SJC|dallas=Dallas:DFW,DAL|houston=Houston:IAH,HOU|miami,south florida=Miami:MIA,FLL|london=London:LHR,LGW|tokyo=Tokyo:HND,NRT
paris=Paris:CDG,ORY|seoul=Seoul:ICN,GMP|osaka=Osaka:KIX,ITM|beijing=Beijing:PEK,PKX|shanghai=Shanghai:PVG,SHA|bangkok=Bangkok:BKK,DMK|milan=Milan:MXP,LIN|moscow=Moscow:SVO,DME,VKO
sao paulo=Sao Paulo:GRU,CGH|rio,rio de janeiro=Rio de Janeiro:GIG,SDU|buenos aires=Buenos Aires:EZE,AEP|hawaii*=Hawaii:HNL,OGG,KOA,LIH,ITO|alaska*=Alaska:ANC,FAI,JNU`;
// the airports a tie goes to: the busy ones
const BIG = set(`ATL DFW DEN ORD LAX JFK LAS MCO MIA CLT SEA PHX EWR SFO IAH BOS FLL MSP LGA DTW PHL SLC DCA SAN BWI TPA AUS IAD BNA MDW HNL DAL PDX STL RDU HOU SMF MSY SJC SNA MCI OAK SAT RSW CLE IND PIT CVG CMH
OGG JAX BUR ONT ABQ ANC BDL MKE OMA BUF CHS MEM RIC OKC SDF BOI ELP TUS KOA LIH LGB PVD ORF GEG RNO TUL ALB SJU LHR CDG AMS FRA IST MAD BCN MUC FCO LGW DUB ZRH VIE CPH ARN OSL HEL LIS BRU MAN ATH DXB DOH AUH JED
RUH TLV CAI JNB CPT NBO ADD LOS CMN DEL BOM BLR MAA HYD CCU SIN KUL BKK CGK MNL HKG TPE ICN GMP NRT HND KIX PEK PKX PVG SHA CAN SZX CTU SYD MEL BNE PER AKL YYZ YVR YUL YYC YEG YOW YHZ YWG MEX CUN GDL MTY SJD PVR
GRU GIG EZE SCL LIM BOG PTY SJO HAV NAS MBJ PUJ SDQ AUA KEF EDI GLA BHX MXP LIN VCE NCE GVA PRG WAW BUD OTP SVO DME LED`);
// a state, province or country said after a town: "portland maine", "san jose, costa rica", "toronto ontario"
const REGION = (() => {
  const m = new Map(), us = `alabama AL|alaska AK|arizona AZ|arkansas AR|california CA|colorado CO|connecticut CT|delaware DE|florida FL|georgia GA|hawaii HI|idaho ID|illinois IL|indiana IN|iowa IA|kansas KS|kentucky KY
louisiana LA|maine ME|maryland MD|massachusetts MA|michigan MI|minnesota MN|mississippi MS|missouri MO|montana MT|nebraska NE|nevada NV|new hampshire NH|new jersey NJ|new mexico NM|new york NY|north carolina NC
north dakota ND|ohio OH|oklahoma OK|oregon OR|pennsylvania PA|rhode island RI|south carolina SC|south dakota SD|tennessee TN|texas TX|utah UT|vermont VT|virginia VA|washington WA|west virginia WV|wisconsin WI|wyoming WY`;
  for (const r of us.split(/[|\n]/)) { const i = r.lastIndexOf(' '), n = r.slice(0, i), a = r.slice(i + 1); m.set(n, { c: 'US', r: a }); m.set(a.toLowerCase(), { c: 'US', r: a, ab: 1 }); }
  const ca = 'ontario ON|quebec QC|british columbia BC|alberta AB|manitoba MB|saskatchewan SK|nova scotia NS|new brunswick NB|newfoundland NL';
  for (const r of ca.split('|')) { const i = r.lastIndexOf(' '); m.set(r.slice(0, i), { c: 'CA', r: r.slice(i + 1) }); }
  const co = `mexico MX|canada CA|france FR|england GB|uk GB|united kingdom GB|britain GB|scotland GB|germany DE|japan JP|costa rica CR|australia AU|ireland IE|italy IT|spain ES|brazil BR|china CN|india IN|portugal PT
netherlands NL|switzerland CH|colombia CO|peru PE|chile CL|argentina AR|new zealand NZ|korea KR|south korea KR|philippines PH|thailand TH|greece GR|turkey TR|israel IL|egypt EG|panama PA|cuba CU|jamaica JM|usa US|us US`;
  for (const r of co.split(/[|\n]/)) { const i = r.lastIndexOf(' '); m.set(r.slice(0, i), { c: r.slice(i + 1) }); }
  return m;
})();

const plain = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['\u2019`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const variants = (k) => { const o = [k]; if (/\bst\b/.test(k)) o.push(k.replace(/\bst\b/g, 'saint')); if (/\bsaint\b/.test(k)) o.push(k.replace(/\bsaint\b/g, 'st')); if (/\bfort\b/.test(k)) o.push(k.replace(/\bfort\b/g, 'ft')); if (/\bmount\b/.test(k)) o.push(k.replace(/\bmount\b/g, 'mt')); return o; };
const INDEX = new WeakMap();
function index(ctx) {
  const A = Array.isArray(ctx.airports) ? ctx.airports : EMPTY; let X = INDEX.get(A); if (X) return X;
  const by = new Map(), ph = new Map(), rank = (a) => (a[3] === 'US' ? 8 : 0) + (BIG.has(a[0]) ? 4 : 0) + (/international|intl/i.test(a[1]) ? 1 : 0); // a tie goes to the US, then to the busy airport
  const add = (k, a, kind) => { if (!k) return; let e = ph.get(k); if (!e) ph.set(k, e = { c: [], k: kind }); if (!e.c.includes(a)) e.c.push(a); };
  for (const a of A) {
    if (!a || !/^[A-Z0-9]{3}$/.test(a[0])) continue; by.set(a[0], a);
    const city = String(a[2] || '').replace(/\(.*$/, '').replace(/,.*$/, ''), parts = city.split('/').map(plain).filter(Boolean);
    for (const p of parts) for (const v of variants(p)) add(v, a, 'city');
    if (parts.length > 1) add(parts.join(' '), a, 'city');
    const nm = plain(String(a[1] || '').split(' / ')[0]).replace(/\b(international|intl|airport|regional|municipal|airfield|aerodrome)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (nm.includes(' ')) for (const v of variants(nm)) add(v, a, 'name');
  }
  for (const e of ph.values()) if (e.c.length > 1) { const r = new Map(e.c.map((a, i) => [a, rank(a) * 1000 - i])); e.c.sort((p, q) => r.get(q) - r.get(p)); }
  for (const row of NICK.split(/[|\n]/)) {
    const i = row.lastIndexOf(':'), codes = row.slice(i + 1).split(',').map((c) => by.get(c)).filter(Boolean); let names = row.slice(0, i), label = '';
    const eq = names.indexOf('='); if (eq >= 0) { label = names.slice(eq + 1); names = names.slice(0, eq); }
    if (!codes.length) continue;
    for (let n of names.split(',')) { const weak = n.endsWith('*'); if (weak) n = n.slice(0, -1); ph.set(n, { c: codes, k: 'nick', weak, label, group: codes.length > 1 }); }
  }
  let maxN = 1; for (const k of ph.keys()) { const n = k.split(' ').length; if (n > maxN) maxN = n; }
  X = { by, ph, maxN: Math.min(maxN, 6) }; INDEX.set(A, X); try { ctx._ask = X; } catch (e) { /* a frozen ctx still works through the WeakMap */ }
  return X;
}
const EMPTY = [];
// the name to show for an airport: its own name when that says where it is, otherwise its town
function apLabel(a) {
  const nm = String(a[1] || '').split(/\s*\/\s*/)[0].replace(/\s+(International|Intl\.?|Regional|Municipal)?\s*Airport\b.*$/i, '').replace(/\s+International$/i, '').trim(), city = String(a[2] || '').replace(/\s*[(,/].*$/, '').trim();
  const use = nm && nm.length <= 28 && (!city || plain(nm).includes(plain(city))) ? nm : city || nm || a[0];
  return `${use} (${a[0]})`;
}
const placeSay = (X, p) => { if (!p || !p.codes.length) return ''; if (p.label && p.codes.length > 1) return `${p.label} (${p.codes.join(', ')})`; const a = X.by.get(p.codes[0]); return a ? apLabel(a) : p.codes[0]; };

// ---------------------------------------------------------------- time
const FMT = new Map();
function fmt(tz) {
  let f = FMT.get(tz); if (f) return f;
  const o = { hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' };
  try { f = new Intl.DateTimeFormat('en-US', { ...o, timeZone: tz }); } catch (e) { f = new Intl.DateTimeFormat('en-US', o); }
  FMT.set(tz, f); return f;
}
function wall(ms, tz) { const p = {}; for (const x of fmt(tz).formatToParts(new Date(ms))) if (x.type !== 'literal') p[x.type] = +x.value; return p; }
const pad = (n) => String(n).padStart(2, '0');
const ymdOf = (ms, tz) => { const p = wall(ms, tz); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; };
const utcOf = (ymd) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
const addDays = (ymd, n) => new Date(utcOf(ymd) + n * 864e5).toISOString().slice(0, 10);
const dowOf = (ymd) => new Date(utcOf(ymd)).getUTCDay();
const mkYmd = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : ''; };
// a clock time in a zone -> unix seconds (asks the zone for its offset twice, so the hours around a clock change come out right)
function wallToUnix(ymd, min, tz) {
  const w = utcOf(ymd) + min * 60000, off = (ms) => { const p = wall(ms, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms; };
  let t = w - off(w); t = w - off(t); return Math.round(t / 1000);
}
const daySay = (ymd, base) => { const n = Math.round((utcOf(ymd) - utcOf(base)) / 864e5); if (n === 0) return 'today'; if (n === 1) return 'tomorrow'; if (n === -1) return 'yesterday';
  return `${DOW_SAY[dowOf(ymd)]}, ${MON_SAY[+ymd.slice(5, 7) - 1]} ${+ymd.slice(8, 10)}${ymd.slice(0, 4) !== base.slice(0, 4) ? ', ' + ymd.slice(0, 4) : ''}`; };
const clockSay = (min) => { const h = Math.floor(min / 60) % 24, m = min % 60; return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };
const todSay = (t) => (t.from === 300 ? 'morning' : t.from === 720 ? 'afternoon' : t.from === 1020 ? 'evening' : t.from === 1140 ? 'night' : t.from === 1320 ? 'red-eye' : `${clockSay(t.from)} to ${clockSay(t.to)}`);

// ---------------------------------------------------------------- reading the words
function tokenize(text) {
  let s = String(text == null ? '' : text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').slice(0, 400);
  s = s.replace(/[\u2018\u2019\u02bc`\u00b4']/g, '').replace(/\s*(?:[\u2192\u2794\u279c\u21d2\u27f6]|[-=]+>|>)\s*/g, ' to ').replace(/[\u2013\u2014\u2212]/g, '-');
  s = s.replace(/([a-z])\.([a-z])/gi, '$1$2').replace(/([a-z])\.([a-z])/gi, '$1$2').replace(/\.(?!\d)/g, ' ');
  s = s.replace(/\b((?:[a-z]{2,3}|[a-z]\d|\d[a-z])\d{1,4})(today|tonight|tomorrow|yesterday|tmrw)\b/gi, '$1 $2'); // "ua1930tomorrow"
  const T = [], re = /(\d{4}-\d{1,2}-\d{1,2})|(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)|(\d{1,2}:\d{2})|([A-Za-z0-9]+)|([,;:&+-])/g; let m, hy = false, cm = false;
  while ((m = re.exec(s))) {
    if (m[5]) { if (m[5] === '-') hy = true; else if (m[5] === '&' || m[5] === '+') { T.push({ raw: 'and', w: 'and', k: 'w', hy: false, cm: false, sp: null }); } else cm = true; continue; }
    T.push({ raw: m[0], w: m[0].toLowerCase(), k: m[1] ? 'iso' : m[2] ? 'sl' : m[3] ? 'hm' : 'w', hy, cm, sp: null }); hy = false; cm = false;
  }
  return T;
}
const mark = (S, i, n, sp) => { sp.i = i; sp.n = n; for (let j = i; j < i + n; j++) S.T[j].sp = sp; S.spans.push(sp); return sp; };
const capsOf = (S, t) => !S.shout && /^[A-Z0-9]+$/.test(t.raw) && /[A-Z]/.test(t.raw);
const isNum = (t) => !!t && !t.sp && /^\d{1,4}$/.test(t.w);

function tagAirlineNames(S) {
  const T = S.T;
  for (let i = 0; i < T.length; i++) {
    if (T[i].sp) continue;
    for (let n = Math.min(3, T.length - i); n >= 1; n--) {
      const key = T.slice(i, i + n).map((t) => t.w).join(' '), code = AL_NAME.get(key); if (!code) continue;
      if (n === 1 && key.length <= 3 && EN2.has(key)) continue;
      const prev = T[i - 1], next = T[i + n];
      if (prev && (FROM_W.has(prev.w) || TO_W.has(prev.w)) && !(next && (AL_TAIL.has(next.w) || /^\d{1,4}$/.test(next.w)))) break; // "to alaska", "from mesa": a place
      if (key === 'alaska' && next && next.w === 'to') break; // "alaska to hawaii": the state
      let e = i + n; while (e < T.length && e < i + n + 2 && AL_TAIL.has(T[e].w) && !T[e].sp) e++;
      mark(S, i, e - i, { type: 'al', al: code, named: true }); i = e - 1; break;
    }
  }
}
// "ua1930", "UAL1930", "b6 123", "AS 123": a code is an airline when a number follows it, or when it cannot be an English word
function tagAirlineCodes(S) {
  const T = S.T;
  for (let i = 0; i < T.length; i++) {
    const t = T[i]; if (t.sp || t.k !== 'w') continue; const w = t.w, next = T[i + 1];
    if (/^(a[23]\d\d|b7\d\d|e1\d\d|md\d\d|dc\d\d?|crj\d{1,3}|erj\d{3}|q400|l1011)[a-z]?$/.test(w)) continue; // aircraft types, not flights
    let m = /^([a-z]{2}|[a-z]\d|\d[a-z])0*(\d{1,4})([a-z]?)$/.exec(w);
    if (m) { const al = m[1].toUpperCase(); if (IATA_ICAO[al]) { mark(S, i, 1, { type: 'al', al, num: m[2], sfx: m[3].toUpperCase() }); continue; }
      if (T.length === 1 && capsOf(S, t) && /^[A-Z]{2}\d/.test(t.raw)) { mark(S, i, 1, { type: 'al', al, num: m[2], sfx: m[3].toUpperCase() }); continue; } }
    m = /^([a-z]{3})0*(\d{1,4})([a-z]?)$/.exec(w);
    if (m && ICAO_IATA[m[1].toUpperCase()]) { mark(S, i, 1, { type: 'al', al: ICAO_IATA[m[1].toUpperCase()], num: m[2], sfx: m[3].toUpperCase() }); continue; }
    const numNext = isNum(next) && !(T[i + 2] && /^(am|pm)$/.test(T[i + 2].w));
    if (/^[a-z0-9]{2}$/.test(w) && /[a-z]/.test(w) && IATA_ICAO[w.toUpperCase()]) {
      if (EN2.has(w) ? capsOf(S, t) && numNext : true) { if (/^\d/.test(w) && !numNext && !capsOf(S, t)) continue; mark(S, i, 1, { type: 'al', al: w.toUpperCase() }); }
    } else if (/^[a-z]{3}$/.test(w) && ICAO_IATA[w.toUpperCase()] && numNext && !NEVER.has(w)) mark(S, i, 1, { type: 'al', al: ICAO_IATA[w.toUpperCase()] });
  }
}

// dates are kept as a recipe (today -> a day), because a flight's "today" is the visitor's and a rewind's is Eastern
function tagDates(S) {
  const T = S.T, W = (j) => (T[j] && !T[j].sp ? T[j].w : ''), dayNum = (j) => { const m = /^(\d{1,2})(st|nd|rd|th)?$/.exec(W(j)); return m && +m[1] >= 1 && +m[1] <= 31 ? { d: +m[1], ord: !!m[2] } : null; };
  const yearAt = (j) => (T[j] && !T[j].sp && /^(19|20)\d\d$/.test(T[j].w) ? +T[j].w : 0);
  const near = (m, d, y) => (base, before) => { if (y) return mkYmd(y, m, d); if (before) { for (let yy = +before.slice(0, 4); yy > +before.slice(0, 4) - 3; yy--) { const v = mkYmd(yy, m, d); if (v && v <= before) return v; } } const by = +base.slice(0, 4), c = [by - 1, by, by + 1].map((yy) => mkYmd(yy, m, d)).filter(Boolean); // no year said: the one closest to today
    return c.sort((a, b) => Math.abs(utcOf(a) - utcOf(base)) - Math.abs(utcOf(b) - utcOf(base)))[0] || ''; };
  const nextDom = (d) => (base) => { let y = +base.slice(0, 4), m = +base.slice(5, 7); for (let k = 0; k < 14; k++) { const v = mkYmd(y, m, d); if (v && v >= base) return v; if (++m > 12) { m = 1; y++; } } return ''; };
  const date = (i, n, f, more) => mark(S, i, n, { type: 'date', f, ...more });
  const time = (i, n, min) => mark(S, i, n, { type: 'time', min });
  const ampm = (h, s) => (s[0] === 'p' ? (h % 12) + 12 : h % 12);
  for (let i = 0; i < T.length; i++) {
    const t = T[i]; if (t.sp) continue; const w = t.w, prev = T[i - 1]; let m;
    if (t.k === 'iso') { const [y, mo, d] = w.split('-').map(Number), v = mkYmd(y, mo, d); if (v) date(i, 1, () => v); continue; }
    if (t.k === 'sl') { const p = w.split('/').map(Number); if (p[0] >= 1 && p[0] <= 12 && p[1] >= 1 && p[1] <= 31) { const y = p[2] == null ? 0 : p[2] < 100 ? 2000 + p[2] : p[2]; date(i, 1, near(p[0], p[1], y), { sl: w }); } continue; }
    if (t.k === 'hm') { let [h, mi] = w.split(':').map(Number); if (h > 23 || mi > 59) continue; const a = W(i + 1); if (/^(am|pm|a|p)$/.test(a) && h <= 12) { time(i, 2, ampm(h, a) * 60 + mi); i++; } else time(i, 1, h * 60 + mi); continue; }
    if ((m = /^(\d{1,2})(am|pm|a|p)$/.exec(w)) && +m[1] >= 1 && +m[1] <= 12) { time(i, 1, ampm(+m[1], m[2]) * 60); continue; }
    if ((m = /^(\d{1,2})(\d\d)(am|pm)$/.exec(w)) && +m[1] >= 1 && +m[1] <= 12 && +m[2] < 60) { time(i, 1, ampm(+m[1], m[3]) * 60 + +m[2]); continue; }
    if (/^\d{1,2}$/.test(w) && /^(am|pm)$/.test(W(i + 1)) && +w >= 1 && +w <= 12) { time(i, 2, ampm(+w, W(i + 1)) * 60); i++; continue; }
    if (w === 'noon' || w === 'midday') { time(i, 1, 720); continue; }
    if (w === 'midnight') { time(i, 1, 0); continue; }
    // a month or weekday in capitals right after from/to is an airport: "to JAN", "from SAT"
    if (w.length === 3 && capsOf(S, t) && (MON[w] || DOW[w] != null) && ((prev && (FROM_W.has(prev.w) || TO_W.has(prev.w))) || t.hy) && !dayNum(i + 1)) continue;
    if (w === 'today') { date(i, 1, (b) => b); continue; }
    if (w === 'tonight' || w === 'tonite') { date(i, 1, (b) => b, { tod: TOD.night }); continue; }
    if (/^(tomorrow|tomorrows|tmrw|tmr|tomorow|tommorow|tommorrow)$/.test(w)) { date(i, 1, (b) => addDays(b, 1)); continue; }
    if (w === 'yesterday' || w === 'yday') { date(i, 1, (b) => addDays(b, -1)); continue; }
    if (w === 'day' && W(i + 1) === 'after' && W(i + 2) === 'tomorrow') { date(i, 3, (b) => addDays(b, 2)); i += 2; continue; }
    if (w === 'day' && W(i + 1) === 'before' && W(i + 2) === 'yesterday') { date(i, 3, (b) => addDays(b, -2)); i += 2; continue; }
    if (w === 'last' && W(i + 1) === 'night') { date(i, 2, (b) => addDays(b, -1), { tod: TOD.night }); i++; continue; }
    if (w === 'red' && W(i + 1) === 'eye') { mark(S, i, 2, { type: 'tod', tod: TOD.redeye }); i++; continue; }
    if (TOD[w]) { mark(S, i, 1, { type: 'tod', tod: TOD[w] }); continue; }
    if (/^(next|last|this|past|previous|coming)$/.test(w)) {
      const nw = W(i + 1), back = /^(last|past|previous)$/.test(w);
      if (nw === 'week') { date(i, 2, (b) => addDays(b, back ? -7 : w === 'this' ? 0 : 7)); i++; continue; }
      if (DOW[nw] != null) { const d = DOW[nw];
        date(i, 2, back ? (b) => addDays(b, -(((dowOf(b) - d + 7) % 7) || 7)) : w === 'next' || w === 'coming' ? (b) => addDays(b, ((d - dowOf(b) + 7) % 7) || 7) : (b) => addDays(b, (d - dowOf(b) + 7) % 7)); i++; continue; }
      continue;
    }
    if (DOW[w] != null && !(w.length === 3 && W(i + 1) === 'country')) { const d = DOW[w]; date(i, 1, (b) => addDays(b, (d - dowOf(b) + 7) % 7), { wk: true }); continue; }
    if (w === 'in' && (NUM_W[W(i + 1)] || /^\d{1,2}$/.test(W(i + 1))) && /^(days?|weeks?)$/.test(W(i + 2))) { const k = (NUM_W[W(i + 1)] || +W(i + 1)) * (W(i + 2)[0] === 'w' ? 7 : 1); date(i, 3, (b) => addDays(b, k)); i += 2; continue; }
    if ((NUM_W[w] || /^\d{1,2}$/.test(w)) && /^(days?|weeks?)$/.test(W(i + 1)) && W(i + 2) === 'ago') { const k = (NUM_W[w] || +w) * (W(i + 1)[0] === 'w' ? 7 : 1); date(i, 3, (b) => addDays(b, -k)); i += 2; continue; }
    if (MON[w] && dayNum(i + 1)) { const d = dayNum(i + 1).d, y = yearAt(i + 2); date(i, y ? 3 : 2, near(MON[w], d, y)); i += y ? 2 : 1; continue; }
    const dn = dayNum(i); // day then month, unless a day follows the month too: "ua 5 september 11" is flight 5 on September 11
    if (dn && MON[W(i + 1)] && !(dayNum(i + 2) && !yearAt(i + 2) && !dn.ord)) { const y = yearAt(i + 2); date(i, y ? 3 : 2, near(MON[W(i + 1)], dn.d, y)); i += y ? 2 : 1; continue; }
    if (dn && W(i + 1) === 'of' && MON[W(i + 2)]) { const y = yearAt(i + 3); date(i, y ? 4 : 3, near(MON[W(i + 2)], dn.d, y)); i += y ? 3 : 2; continue; }
    if (dn && dn.ord) { date(i, 1, nextDom(dn.d)); continue; }
  }
}

// which way a place points: "from X" / "to X" / "at X", read from the words just before it
function roleAt(S, i) {
  const T = S.T; if (T[i].hy && T[i - 1] && T[i - 1].sp && T[i - 1].sp.type === 'place') return 'to';
  let j = i - 1; while (j >= 0 && !T[j].sp && ROLE_SKIP.has(T[j].w)) j--;
  if (j < 0 || T[j].sp) return ''; const w = T[j].w, p = T[j - 1] && !T[j - 1].sp ? T[j - 1].w : '';
  if (FROM_W.has(w)) return 'from';
  if (w === 'of' && p === 'out') return 'from';
  if (TO_W.has(w)) return 'to';
  if (w === 'for' && /^(bound|headed|heading|leaving|leave|off|departing)$/.test(p)) return 'to';
  if (AT_W.has(w)) return /^(landing|lands|land|arriving|arrives|arrive|arrival)$/.test(p) ? 'to' : 'at';
  return '';
}
function tagPlaces(S, minN) {
  const T = S.T, X = S.X; if (!X.by.size) return;
  const maybe = (j) => !!T[j] && (T[j].sp ? T[j].sp.type === 'place' : X.ph.has(T[j].w) || (T[j].w.length === 3 && X.by.has(T[j].w.toUpperCase())));
  for (let i = 0; i < T.length; i++) {
    if (T[i].sp || T[i].k !== 'w') continue; let hit = null;
    for (let n = Math.min(X.maxN, T.length - i); n >= Math.max(1, minN) && !hit; n--) {
      let ok = true; for (let j = i; j < i + n; j++) if (T[j].sp || T[j].k !== 'w' || (j > i && T[j].cm)) { ok = false; break; } if (!ok) continue;
      const key = n === 1 ? T[i].w : T.slice(i, i + n).map((t) => t.w).join(' '), e = X.ph.get(key), role = roleAt(S, i), ctxRole = role === 'from' || role === 'to';
      const lead = !ctxRole && T[i + n] && !T[i + n].sp && T[i + n].w === 'to' && maybe(i + n + 1), tail = T[i + n] && T[i + n].hy && maybe(i + n); // "den to sea", "atl-lax"
      if (e) {
        if (e.weak && !(role || lead || tail || T.length === n)) continue;
        if (n === 1 && e.k !== 'nick') { if (NEVER.has(key) || AL_TAIL.has(key)) continue; if ((key.length <= 3 || ORDINARY.has(key)) && !(ctxRole || lead || tail)) continue; }
        if (n === 1 && e.k === 'nick' && key.length <= 3 && NEVER.has(key)) continue;
        if (n === 1 && key === 'san' && !(ctxRole || lead || tail || capsOf(S, T[i]) || T.length === 1)) continue; // "san" alone in a sentence is half a town name
        hit = { n, cand: e.c, label: e.label || '', group: !!e.group, nick: e.k === 'nick' };
      } else if (n === 1 && key.length === 3 && X.by.has(key.toUpperCase())) {
        const caps = capsOf(S, T[i]), alone = T.length === 1;
        if (NEVER.has(key) ? !(caps && (ctxRole || tail || lead)) : EN3.has(key) ? !(caps || ctxRole || lead || tail || role === 'at' || alone) : false) continue;
        hit = { n, cand: [X.by.get(key.toUpperCase())], label: '', group: false, code: true };
      }
    }
    if (!hit) continue;
    // a state, province or country right after: narrow the choice, or just swallow it when it agrees
    let n = hit.n, cand = hit.cand;
    if (!hit.code) for (let rn = 2; rn >= 1; rn--) {
      const a = i + n; if (a + rn > T.length) continue; let ok = true; for (let j = a; j < a + rn; j++) if (T[j].sp || T[j].k !== 'w') ok = false; if (!ok) continue;
      const rk = T.slice(a, a + rn).map((t) => t.w).join(' '), R = REGION.get(rk); if (!R) continue;
      if (R.ab && !(T[a].cm || capsOf(S, T[a]))) continue; // "portland, or" and "Portland OR", but not "portland or seattle"
      const fit = (x) => x[3] === R.c && (!R.r || x[6] === R.r);
      const key = T.slice(i, i + hit.n).map((t) => t.w).join(' ');
      if (hit.group && cand.some(fit)) { n += rn; break; } // "new york, ny", "miami florida": the region agrees with the city, keep all its airports
      let narrowed = cand.filter(fit);
      if (!narrowed.length && !hit.group) { const e = X.ph.get(key + ' ' + rk); if (e) narrowed = e.c; }
      if (!narrowed.length && hit.nick) { for (const x of X.by.values()) if (fit(x) && plain(String(x[2]).replace(/\s*[(,/].*$/, '')) === key) narrowed.push(x); } // "jackson wyoming", "london ontario"
      if (narrowed.length) { cand = [narrowed[0]]; hit.group = false; n += rn; break; }
      if (!R.ab && X.ph.has(rk)) { n += rn; break; } // "vancouver washington": a region that fits nothing is still not a second place
    }
    const codes = (hit.group ? cand : [cand[0]]).map((a) => a[0]);
    mark(S, i, n, { type: 'place', codes, label: codes.length > 1 ? hit.label : '', role: roleAt(S, i) }); i += n - 1;
  }
}
// "new york jfk", "chicago ohare", "jfk new york": a city and one of its own airports side by side are one place
function mergePlaces(S) {
  const P = S.spans.filter((s) => s.type === 'place').sort((a, b) => a.i - b.i);
  for (let k = 0; k + 1 < P.length; k++) {
    const a = P[k], b = P[k + 1]; if (a.dead || a.i + a.n !== b.i || S.T[b.i].hy) continue;
    const sub = (x, y) => x.codes.length < y.codes.length && x.codes.every((c) => y.codes.includes(c));
    const keep = sub(b, a) ? b : sub(a, b) ? a : a.codes.length === b.codes.length && a.codes.every((c) => b.codes.includes(c)) ? a : null; if (!keep) continue; // also "washington, dc"
    const m = { type: 'place', codes: keep.codes, label: keep.label, role: a.role, i: a.i, n: a.n + b.n }; a.dead = b.dead = true;
    for (let j = m.i; j < m.i + m.n; j++) S.T[j].sp = m; S.spans.push(m); P[k + 1] = m;
  }
  S.spans = S.spans.filter((s) => !s.dead);
}

// ---------------------------------------------------------------- flights and routes
const alSay = (al) => AL_SAY[al] || al;
function flightsOf(S, a, b) {
  const T = S.T, out = [], used = new Set();
  const push = (alSp, numTok, num, sfx) => { if (used.has(alSp)) return; used.add(alSp); alSp.used = true; if (numTok) numTok.usedNum = true; out.push({ al: alSp.al, num: String(+num), sfx: sfx || '', i: alSp.i }); };
  for (const sp of S.spans) {
    if (sp.type !== 'al' || sp.i < a || sp.i >= b) continue;
    if (sp.num) { push(sp, null, sp.num, sp.sfx); continue; }
    let j = sp.i + sp.n; while (j < b && !T[j].sp && FLT_W.has(T[j].w)) j++;
    if (j < b && isNum(T[j]) && !T[j].usedNum && !(T[j + 1] && !T[j + 1].sp && /^(am|pm|days?|weeks?|hours?|minutes?|planes?|flights?|people|airports?)$/.test(T[j + 1].w))) { push(sp, T[j], T[j].w); continue; }
  }
  // "flight 1930 on united"
  for (let i = a; i < b; i++) {
    if (!isNum(T[i]) || T[i].usedNum || !(T[i - 1] && !T[i - 1].sp && FLT_W.has(T[i - 1].w))) continue;
    let j = i + 1; while (j < b && !T[j].sp && /^(on|with|by|via|operated|is|a|an|the)$/.test(T[j].w)) j++;
    const sp = T[j] && T[j].sp; if (sp && sp.type === 'al' && !sp.num && !used.has(sp)) push(sp, T[i], T[i].w);
  }
  return out.sort((x, y) => x.i - y.i);
}
// one stretch of words -> { al, o, d, date span, tod, time, at: places said with "at", loose: a lone place with no direction }
function routeOf(S, a, b) {
  const sp = [...new Set(S.T.slice(a, b).map((t) => t.sp).filter(Boolean))];
  const places = sp.filter((s) => s.type === 'place'), al = sp.find((s) => s.type === 'al' && !s.num && !s.used) || sp.find((s) => s.type === 'al');
  const dates = sp.filter((s) => s.type === 'date'), tod = sp.find((s) => s.type === 'tod') || dates.find((s) => s.tod), time = sp.find((s) => s.type === 'time');
  let o = null, d = null; const at = [], free = [];
  for (const p of places) { const r = p.role; if (r === 'from' && !o) o = p; else if (r === 'to' && !d) d = p; else if (r === 'at') at.push(p); else free.push(p); }
  for (const p of free) { // a place with no word in front: the start when nothing is known yet or the end comes after it, otherwise the end
    if (!o && !d && free.length === 1) break; // one place alone is not a trip
    if (!o && (!d || p.i < d.i)) o = p; else if (!d) d = p; else if (!o) o = p;
  }
  let loose = !o && !d && free.length === 1 ? free[0] : null;
  if (o && d && o.codes.length === d.codes.length && o.codes.every((c) => d.codes.includes(c))) { loose = o; o = d = null; } // the same place twice is not a trip
  // "portland or seattle": two places with or/and/vs between them are a choice, not a trip
  let either = null;
  if (o && d && !o.role && !d.role && d.i > o.i) { const mid = S.T.slice(o.i + o.n, d.i); if (mid.length && mid.every((t) => !t.sp && /^(or|and|vs|versus)$/.test(t.w))) { either = [o, d]; o = d = null; } }
  // "miami to fort lauderdale": a city's group gives up the airport named at the other end
  const less = (p, q) => (p && q && p.codes.length > 1 && q.codes.length === 1 && p.codes.includes(q.codes[0]) ? { ...p, codes: p.codes.filter((c) => c !== q.codes[0]), label: '' } : p);
  o = less(o, d); d = less(d, o);
  return { al: al ? al.al : null, alSp: al || null, o, d, dates, tod: tod ? { from: tod.tod[0], to: tod.tod[1], rep: tod.tod[2] } : null, time: time ? time.min : null, at, loose, either, places, spans: sp };
}
const codesOf = (p) => (p ? p.codes.slice() : []);
function routeSay(S, r, date, withDate = true) {
  const o = placeSay(S.X, r.o), d = placeSay(S.X, r.d), bits = [];
  if (r.al) bits.push(alSay(r.al));
  bits.push(o && d ? `${o} to ${d}` : d ? `to ${d}` : `from ${o}`);
  if (withDate && date) bits.push(daySay(date, S.base));
  if (r.time != null) bits.push(clockSay(r.time)); else if (r.tod) bits.push(todSay(r.tod));
  return bits.join(' · ');
}

// ---------------------------------------------------------------- events
const EV = new WeakMap();
function evIndex(events) {
  let E = EV.get(events); if (E) return E;
  // keys: an event's own keywords (e.words). single: every word that counts toward it, the title's and its airports' included.
  const df = new Map(), kf = new Map(), list = events.map((e) => {
    const single = new Set(), multi = [], keys = new Set();
    for (const w of e.words || []) { const k = String(w); if (!k) continue; if (k.includes(' ') || k.includes('/')) multi.push(k); else { single.add(k); keys.add(k); } }
    const title = new Set(plain(e.title || '').split(' ').filter(Boolean)); for (const w of title) single.add(w);
    for (const a of e.airports || []) single.add(String(a).toLowerCase());
    for (const w of single) df.set(w, (df.get(w) || 0) + 1);
    for (const w of keys) kf.set(w, (kf.get(w) || 0) + 1);
    return { e, single, multi, keys, title, year: String(e.date || '').slice(0, 4), al: new Set(e.airlines || []) };
  });
  E = { list, df, kf }; EV.set(events, E); return E;
}
const EV_FILL = set(`show me the a an of in on at to for from open play replay watch view see what happened during when was is that this one event events big major famous please about tell look up go back rewind load
did how long last latest recent newest most past previous old earlier before first second it its day flights flight us and
there are any right now today currently ongoing going still happening`);
const EV_GEN = set('outage outages meltdown meltdowns shutdown grounding grounded glitch failure crash incident blackout fire stoppage halt');
const evSay = (e) => `${e.title} · ${MON_SAY[+e.date.slice(5, 7) - 1]} ${+e.date.slice(8, 10)}, ${e.date.slice(0, 4)}`;
const evIntent = (e) => ({ kind: 'event', id: e.id, say: evSay(e) });
function askEvents(S, core) {
  const events = Array.isArray(S.ctx.events) ? S.ctx.events : EMPTY; if (!events.length) return [];
  const byDate = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0), newest = events.slice().sort(byDate);
  // the list
  if (/^(?:(?:show|see|view|open|browse|list|watch|replay)(?: me)? )?(?:the |all |all the |some )?(?:history|historical(?: events?)?|historic events?|events?|event list|list of events|archives?|replays?|timeline of events|what else happened|(?:past|previous|old|older|other|all|major|big|famous|more) (?:ground ?stops|outages|stops|events|meltdowns|incidents|shutdowns)|ground ?stops|outages|meltdowns)$/.test(core)) return [{ kind: 'history', say: 'Past ground stops and outages' }];
  // September 11
  const land = events.find((e) => e.kind === 'land');
  const m911 = /(?:^| )(?:9\/11(?:\/(?:20)?01)?|9 11|911|nine eleven|sept(?:ember)? 11(?:th)?(?: 2001)?|11(?:th)? (?:of )?sept(?:ember)?(?: 2001)?|2001-0?9-11)(?= |$)/.exec(core);
  if (land && m911) { const rest = (core.slice(0, m911.index) + ' ' + core.slice(m911.index + m911[0].length)).split(' ').filter((w) => w && !EV_FILL.has(w) && !EV_GEN.has(w) && !/^(attacks?|airspace|ground|stop|2001|closure|closed)$/.test(w)); if (!rest.length) return [evIntent(land)]; }
  const E = evIndex(events), T = S.T, words = [];
  for (let i = 0; i < T.length; i++) { const t = T[i]; if (t.sp && t.sp.type === 'al' && t.sp.named) { if (t.sp.i === i) words.push({ al: t.sp.al }); continue; } words.push({ w: t.w }); }
  const txt = ' ' + T.map((t) => t.w).join(' ') + ' ', hasStop = /\bground ?stops?\b/.test(txt), gen = hasStop || words.some((x) => x.w && EV_GEN.has(x.w));
  // what makes it a question about an event: a word like "outage", a keyword only one event has ("crowdstrike"), one of its phrases
  // ("spy plane"), or an airline said with one of its events' keywords ("southwest router")
  const notPlace = (w) => !S.X.ph.has(w) && !MON[w] && !/^(19|20)\d\d$/.test(w) && !AL_NAME.has(w), als = words.filter((x) => x.al).map((x) => x.al);
  const strong = words.some((x) => x.w && E.kf.get(x.w) === 1 && (x.w.length >= 4 || /\d/.test(x.w)) && notPlace(x.w))
    || E.list.some((x) => x.multi.some((p) => p !== 'ground stop' && notPlace(p) && !MON[p.split(' ')[0]] && txt.includes(' ' + p + ' ')))
    || (als.length > 0 && E.list.some((x) => als.some((a) => x.al.has(a)) && words.some((y) => y.w && x.keys.has(y.w) && notPlace(y.w))));
  const content = words.filter((x) => x.al || (x.w && !EV_FILL.has(x.w) && !(hasStop && /^(ground|stops?|groundstops?)$/.test(x.w))));
  const titled = content.length >= 3 && E.list.some((x) => content.every((c) => (c.al ? x.al.has(c.al) : x.title.has(c.w)))); // three or more words, all from one event's title
  if (!gen && !strong && !titled) return [];
  const specific = content.filter((x) => x.al || !EV_GEN.has(x.w));
  const second = /\b(previous|past|earlier|before that|one before)\b/.test(txt);
  if (!specific.length) { // "the ground stop", "latest outage": nothing names which one
    if (/\b(ground ?stops|outages|meltdowns)\b/.test(txt) && !/\b(last|latest|recent|newest)\b/.test(txt)) return [{ kind: 'history', say: 'Past ground stops and outages' }];
    const pool = hasStop ? newest.filter((e) => e.kind === 'national') : newest.filter((e) => e.kind !== 'cancel' && e.kind !== 'land');
    const pick = pool.slice(second ? 1 : 0, (second ? 1 : 0) + 2); return pick.map(evIntent);
  }
  const scored = [];
  for (const x of E.list) {
    let score = 0, miss = 0, bad = false; const done = new Set();
    for (const p of x.multi) if (txt.includes(' ' + p + ' ')) { score += 3; for (const w of p.split(' ')) done.add(w); }
    for (const c of content) {
      if (c.al) { if (x.al.has(c.al)) score += x.al.size === 1 ? 4 : 3; else bad = true; continue; }
      const w = c.w; if (done.has(w)) continue;
      if (/^(19|20)\d\d$/.test(w)) { if (x.year === w) score += 3; else bad = true; continue; }
      const k = x.single.has(w) ? w : x.single.has(w.replace(/s$/, '')) ? w.replace(/s$/, '') : '';
      if (k) { const n = E.df.get(k) || 1; score += n <= 2 ? 3 : n <= 5 ? 2 : 1; } else if (/^(national|nationwide|faa)$/.test(w) && x.e.kind === 'national') score += 2;
      else if (!(EV_GEN.has(w) && (E.df.get(w) || E.df.get(w.replace(/s$/, '')) || 0) !== 1 && (E.df.get(w.replace(/s$/, '')) || 0) !== 1)) miss++; // "outage" fits any event; "meltdown" and "fire" name one
    }
    if (hasStop && (x.e.kind === 'national' || x.single.has('stop'))) score += 0.5;
    if (!bad && score >= 3 && miss <= (score >= 5 ? 1 : 0)) scored.push({ e: x.e, score });
  }
  scored.sort((a, b) => b.score - a.score || byDate(a.e, b.e));
  if (!scored.length) return [];
  const top = scored[0].score, pick = scored.filter((s) => s.score >= top * 0.6).slice(second && scored.length > 1 ? 1 : 0, 3);
  return pick.map((s) => evIntent(s.e));
}

// ---------------------------------------------------------------- layers, stats, views
const LAYERS = [
  ['storm', /\b(?:hurricanes?|typhoons?|cyclones?|tropical storms?)\b/g, 'hurricanes and typhoons'],
  ['warn', /\b(?:weather |storm |nws )?(?:warnings?|advisor(?:y|ies)|watches)\b|\bweather alerts?\b|\bsevere weather\b|\btornado(?:es)?\b/g, 'weather warnings'],
  ['terrain', /\b(?:mountains?|topograph\w*|topo|terrain|elevation|relief|hills?|valleys?|peaks?|landscape|landforms?)\b/g, 'mountains and terrain'],
  ['water', /\b(?:rivers?|lakes?|water(?:ways?)?|oceans?|streams?|coast(?:line)?s?)\b/g, 'rivers and lakes'],
  ['radar', /\b(?:rain|radar|precip\w*|weather|storms?|snow|showers?)\b/g, 'rain and snow'],
  ['quake', /\b(?:earthquakes?|quakes?|seismic|tremors?)\b/g, 'earthquakes'],
  ['fire', /\b(?:wild ?fires?|fires?|smoke)\b/g, 'wildfires'],
  ['volc', /\b(?:volcano(?:es|s)?|volcanic|eruptions?|ash(?: clouds?)?)\b/g, 'volcanoes'],
  ['ships', /\b(?:(?:cargo |cruise |container )?ships?|boats?|vessels?|tankers?|ferr(?:y|ies))\b/g, 'ships'],
  ['trains', /\b(?:trains?|buses|bus|metros?|subways?|trams?|(?:public )?transit)\b/g, 'trains and buses'],
  ['cars', /\b(?:(?:street|road|car) traffic|cars)\b/g, 'street traffic'],
  ['sat', /\b(?:starlinks?|satellites?)\b/g, 'satellites'],
  ['light', /\blightning\b/g, 'lightning'],
  ['turb', /\b(?:turbulence|rough air)\b/g, 'rough air'],
  ['planes', /\b(?:(?:all |all the |the )?(?:other|rest of the|every|background|surrounding|nearby) (?:planes?|flights?|aircraft|traffic|airplanes)|everyone else|everybody else|other traffic|all (?:the )?(?:planes|flights|aircraft|traffic)|traffic|planes|aircraft|airplanes)\b/g, 'the other planes'],
];
const LAYER_FILL = set(`show add turn on off hide remove enable disable toggle display bring back put with without no the a an and layer layers map overlay overlays me some in of get rid lose kill clear drop switch see view again
also too to it them up please now dont do not stop showing can you i want`);
function askLayers(core) {
  let m = /^(?:show |see |view |display )?(?:just|only|solo|isolate) (?:my|this|the|that|one) (?:flight|plane)(?: only)?$|^(?:just|only) (?:mine|me)$|^solo$|^isolate$|^(?:my|this) (?:flight|plane) only$|^focus on (?:my|this) (?:flight|plane)$/.test(core);
  if (m) return [{ kind: 'layer', id: 'planes', on: false, say: 'Hide the other planes' }];
  let rest = core; const ids = [];
  for (const [id, re, name] of LAYERS) { re.lastIndex = 0; if (re.test(rest)) { ids.push([id, name]); re.lastIndex = 0; rest = rest.replace(re, ' '); } }
  if (!ids.length) return [];
  if (rest.split(' ').some((w) => w && !LAYER_FILL.has(w))) return [];
  const off = /\b(hide|off|remove|disable|without|no|lose|kill|clear|drop|rid|dont|stop)\b/.test(core);
  return ids.slice(0, 4).map(([id, name]) => ({ kind: 'layer', id, on: !off, say: `${off ? 'Hide' : 'Show'} ${name}` }));
}
const STATS = [
  ['emergency', /\b(?:emergenc(?:y|ies)|squawk\w*|7700|7600|7500|mayday|distress|hijack\w*|in trouble)\b/, 'Any emergencies right now'],
  ['airline', /\bairlines?\b.*\b(?:most|biggest|largest|top|busiest)\b|\b(?:most|biggest|largest|top|busiest|which|what)\b.*\bairlines?\b/, 'Airline with the most planes up'],
  ['people', /\bmost (?:people|passengers|pax|souls|travell?ers)\b|\b(?:people|passengers)\b.*\bmost\b|\bfullest\b|\bmost (?:crowded|packed)\b|\bcarrying the most\b/, 'Most people aboard'],
  ['total', /\bhow many (?:planes|flights|aircraft|jets|airplanes|people|passengers)\b|\b(?:total|count|number) of (?:planes|flights|aircraft|people)\b|^total$|\bhow busy is the sky\b|\bpeople in the air\b|\bplanes in the (?:air|sky)$/, 'How many planes are up'],
  ['longest', /\blongest\b|\b(?:in the air|flying|airborne|up) the longest\b/, 'Longest flight in the air'],
  ['climb', /\bclimb(?:ing|s)?\b|\bsteepest\b|\bdescen(?:t|ding|d|ts)\b|\bdiving\b|\bvertical speed\b|\bsinking\b/, 'Steepest climb and descent'],
  ['fastest', /\bfast(?:est)?\b|\bquickest\b|\bspeed(?:iest)?\b|\bsupersonic\b/, 'Fastest plane right now'],
  ['highest', /\bhighest\b|\bhigh(?:est)? (?:up|altitude)\b|\baltitude\b/, 'Highest plane right now'],
  ['common', /\bmost common\b|\bcommonest\b|\bmost popular (?:plane|type|aircraft|model)s?\b|\bcommon (?:plane|type|aircraft)s?\b|\bwhat (?:type|kind|model)s? of planes?\b/, 'Most common plane in the air'],
  ['busiest', /\bbusiest\b|\bmost (?:traffic|arrivals|departures)\b|\bbusy airports?\b/, 'Busiest airport right now'],
  ['biggest', /\b(?:biggest|largest|heaviest|hugest|jumbo|widest)\b|\bbig(?:gest)? planes?\b/, 'Biggest plane in the air'],
  ['oldest', /\boldest\b|\bold planes?\b|\bvintage\b/, 'Oldest plane flying'],
  ['newest', /\bnewest\b|\byoungest\b|\bbrand new\b|\bnew planes?\b/, 'Newest plane flying'],
  ['wind', /\bwinds?\b|\bwindiest\b|\bjet ?stream\b|\btailwinds?\b|\bheadwinds?\b/, 'Strongest wind aloft'],
  ['coldest', /\bcold(?:est)?\b|\btemperatures?\b|\bfreezing\b/, 'Coldest air outside a plane'],
];
function askStats(rest) {
  for (const [id, re, say] of STATS) if (re.test(rest)) return [{ kind: 'stat', id, say }];
  if (/^(?:(?:show|see|view|open|give)(?: me)? )?(?:the |some |live |sky |fun |cool |interesting )*(?:stats?|statistics|facts|fun facts|records|leaderboards?|superlatives|trivia|numbers)$|\binteresting\b|\bsurprise me\b|\bcool (?:stuff|things)\b|\bshow me something\b|^explore$/.test(rest)) return [{ kind: 'stats', say: 'Interesting things in the sky right now' }];
  return [];
}
const V = '(?:(?:show|see|view|open|go to|goto|go|go back to|back to|switch to|turn on|enable|start|play|give|display|take me to|jump to|bring up|pull up|enter|activate|use|try|watch|get|do)(?: me)?(?: the| a| an| my| this| that| in| into)? )?';
const VIEWS = [
  ['live', new RegExp(`^${V}(?:live|right now|now|current|currently|real ?time|present|today|whats (?:flying|up|in the air)(?: right)? now|the sky(?: right)? now|live (?:view|map|sky|mode|traffic))$`), 'Go live'],
  ['alaska', new RegExp(`^(?:${V}|zoom (?:in )?(?:to|on|into) )alaska$`), 'Alaska'],
  ['hawaii', new RegExp(`^(?:${V}|zoom (?:in )?(?:to|on|into) )hawaii$`), 'Hawaii'],
  ['all', new RegExp(`^${V}(?:everything|all|all of it|the whole thing|everywhere|all regions|all (?:three|3) maps?|whole map|entire map)$|^zoom all the way out$|^fit (?:all|everything)$`), 'Show everything'],
  ['home', /^(?:zoom (?:back )?out|home|go home|reset(?: (?:the )?(?:view|map|camera))?|(?:show |see |view )?(?:the )?(?:whole|entire) (?:country|us|usa)|(?:show |see |view )?(?:the )?(?:us|usa|united states|lower 48|mainland|continental us)|back out|overview|re ?cent(?:er|re))$/, 'Zoom out to the whole country'],
  ['about', /^(?:about|about (?:this|grounded|the site)|help|info|what is this|whats this|what is grounded|how does (?:this|it) work|credits|sources|data sources|where does (?:the|this) data come from|faq)$/, 'About Grounded'],
  ['immersive', /\b(?:immersive|full ?screen|hide (?:the )?(?:ui|interface|controls|menu|everything|menus|buttons)|no ui|clean (?:view|mode)|zen(?: mode)?|just the map|theat(?:er|re) mode)\b/, 'Hide the interface'],
  ['cabin', /\b(?:step inside|go inside|get inside|look inside|walk (?:inside|through|around)|inside (?:the |my |this )?(?:plane|cabin|flight|aircraft)|cabin|seat ?maps?|seats|seating|how (?:full|packed|crowded|empty)|how many (?:people|passengers|seats)|interior|on board|onboard)\b|^(?:the )?inside$/, 'Step inside the cabin'],
  ['pov', /\b(?:pov|cockpit|go ?pro|first person|point of view|pilots? (?:eye )?view|ride along|window view|what (?:it|the plane|the pilots?) sees?)\b/, 'Point-of-view camera'],
  ['cine', /\b(?:cinematic|cinema|movie|film mode|directors? (?:cut|mode)|dramatic|trailer mode)\b/, 'Cinematic camera'],
  ['alerts', /\b(?:notify|notifications?|alert me|alerts|let me know|tell me (?:if|when)|ping me|text me|remind me|keep me posted|heads up|push)\b/, 'Turn on alerts for this flight'],
  ['share', /\b(?:share|send (?:this|it|the link|my flight)|copy (?:the )?link)\b/, 'Share this flight'],
];
function askViews(rest, raw) { const out = []; for (const [id, re, say] of VIEWS) if (re.test(rest) || (raw && re.test(raw))) { out.push({ kind: 'view', id, say }); if (out.length === 2) break; } return out; }

const POLITE_A = /^(?:(?:hey|hi|hello|yo|ok|okay|so|um|please|pls|plz|kindly|can you|could you|would you|will you|can u|can i|could i|may i|i want to|i wanna|i want|i would like to|id like to|i need to|i need|let me|lets|grounded)\s+)+/;
const POLITE_Z = /(?:\s+(?:please|pls|plz|thanks|thank you|thx|for me))+$/;
const polite = (s) => s.replace(POLITE_A, '').replace(POLITE_Z, '').trim();

// ---------------------------------------------------------------- the whole question
export function parseAsk(text, ctx) {
  ctx = ctx || {};
  const T = tokenize(text), out = { intents: [], text: T.map((t) => t.w).join(' ') };
  if (!T.length) return out;
  const now = Number.isFinite(ctx.now) ? ctx.now : Date.now(), tz = ctx.tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', X = index(ctx);
  const alpha = T.filter((t) => /^[A-Za-z]+$/.test(t.raw)), S = { T, X, ctx, now, tz, spans: [], base: ymdOf(now, tz), baseET: ymdOf(now, 'America/New_York'), shout: !/[a-z]/.test(String(text)) && alpha.length > 2 };
  // order matters: towns of several words first ("baton rouge", "santa ana" and "sun valley" hold an airline's name or a weekday),
  // then airline names, dates, airline codes with their numbers, and last the one-word places and three-letter codes
  tagPlaces(S, 2); tagAirlineNames(S); tagDates(S); tagAirlineCodes(S); tagPlaces(S, 1); mergePlaces(S);
  const core = polite(out.text), res = [];
  const done = () => { out.intents = res.slice(0, 4); return out; };

  // layers first ("fire" is a layer, "chicago fire" is an event), then events
  const lay = askLayers(core); if (lay.length) { res.push(...lay); return done(); }
  const ev = askEvents(S, core); if (ev.length) { res.push(...ev); return done(); }

  const dateOf = (sp, base) => (sp ? sp.f(base || S.base) : '');
  // a trip of several flights
  const plan = askPlan(S);
  if (plan) res.push(plan);
  const fl = plan ? [] : flightsOf(S, 0, T.length), r = plan ? null : routeOf(S, 0, T.length);
  // Spirit stopped flying on 2 May 2026: a date said without a year means the last time that day came round before then
  const gone = (fl.some((f) => f.al === 'NK') || (r && r.al === 'NK')) && r && r.dates[0] && r.dates[0].f(S.base) > '2026-05-02' ? '2026-05-02' : '';
  const date1 = r && r.dates[0] ? r.dates[0].f(S.base, gone) || dateOf(r.dates[0]) : S.base;
  // several flights with several days, "UA1 dec 28, SQ12 dec 30" or "dec 28 UA1, dec 30 SQ12": each has its own
  fl.sort((a, b) => a.i - b.i); const days = fl.length > 1 ? S.spans.filter((s) => s.type === 'date').sort((a, b) => a.i - b.i) : [], lead = days.length > 1 && days[0].i < fl[0].i;
  const dayOf = (f) => (days.length < 2 ? '' : dateOf(lead ? days.filter((s) => s.i < f.i).pop() : days.find((s) => s.i > f.i) || days[days.length - 1])) || date1 || S.base;
  for (const f of fl) { const d = dayOf(f); res.push({ kind: 'flight', code: f.al + f.num + f.sfx, date: d, say: `${alSay(f.al)} ${f.num}${f.sfx} · ${daySay(d, S.base)}` }); }
  let subject = fl.length > 0 || !!plan;
  if (r) {
    const leadGo = !T[0].sp && GO_W.has(T[0].w), bare = !r.al && !r.dates.length && !r.tod && r.time == null && !fl.length;
    if ((r.o || r.d) && !(r.d && !r.o && leadGo && bare)) {
      res.push({ kind: 'route', al: r.al, o: codesOf(r.o), d: codesOf(r.d), date: date1 || S.base, tod: r.tod ? { from: r.tod.from, to: r.tod.to } : null, time: r.time, say: routeSay(S, r, date1 || S.base) });
      subject = true; if (r.alSp) r.alSp.used = true;
      for (const p of [r.o, r.d]) if (p) p.used = true;
    } else {
      const ap = r.at[0] || r.loose || (r.d && !r.o ? r.d : null) || (!fl.length && r.places.length === 1 ? r.places[0] : null);
      const aps = r.either ? r.either.map((p) => ({ ...p, codes: p.codes.slice(0, 1), src: p })) : ap ? [ap] : [];
      for (const p of aps) { // a place and no direction: the airport itself (a city of several airports: each, the main one first)
        for (const c of p.codes.slice(0, fl.length ? 1 : 3)) { const a = X.by.get(c); res.push({ kind: 'airport', code: c, say: a ? apLabel(a) : c }); }
        (p.src || p).used = true; subject = true;
      }
    }
    for (const sp of r.spans) if (sp.type === 'date' || sp.type === 'time' || sp.type === 'tod') sp.used = subject || sp.used;
  }
  // what is left once the flight, the places and the dates are taken out: a stat, a camera, a layer of the map
  const restTok = T.filter((t) => !(t.sp && (t.sp.used || (subject && (t.sp.type === 'date' || t.sp.type === 'time' || t.sp.type === 'tod')))) && !t.usedNum
    && !(subject && !t.sp && (FROM_W.has(t.w) || t.w === 'to' || FLT_W.has(t.w))));
  const restRaw = restTok.map((t) => t.w).join(' '), rest = polite(restRaw);
  if (!plan) {
    const pure = res.every((x) => x.kind === 'airport'); // no flight and no trip: the words are the whole command
    const st = askStats(pure ? core : rest), vw = pure ? askViews(core, out.text) : rest ? askViews(rest, restRaw) : [];
    if (st.length && pure) { res.length = 0; res.push(...st); } // "busiest airport", "fastest plane over denver": the stat is the point
    else if (vw.length) { if (pure && /^(alaska|hawaii)$/.test(vw[0].id)) res.unshift(...vw); else res.push(...vw); } // "hawaii": the map first, then its airports
    if (!res.length) { // a moment to rewind to; a day one of the events happened on brings that event too (first, when it is the recorded one and no clock time was said)
      const w = askWhen(S);
      if (w) { const day = w.ymd, hit = (Array.isArray(ctx.events) ? ctx.events : EMPTY).filter((e) => e.date === day).map(evIntent); delete w.ymd; 
        const first = hit.length && ctx.events.some((e) => e.date === day && e.recorded) && !S.spans.some((s) => s.type === 'time' || s.type === 'tod' || s.tod);
        if (first) res.push(...hit, w); else res.push(w, ...hit);
      }
    }
  }
  if (!res.length) { const al = S.spans.find((s) => s.type === 'al'); res.push({ kind: 'search', q: core || out.text, ...(al ? { al: al.al } : {}), say: `Search for "${core || out.text}"` }); }
  return done();
}

// "yesterday at 5pm", "last friday 8am", "nov 26 2026 3pm": a moment to rewind to. Clock times are US Eastern.
const WHEN_FILL = set(`show me go back to rewind replay play at on the of jump what was it like happening map sky traffic see view from around about in take how did look things flights planes were flying us air and for
then that this day time et est edt eastern happened happen looked during when did do does whats`);
function askWhen(S) {
  const T = S.T; let d = null, t = null, tod = null;
  for (const x of T) { if (!x.sp) { if (!WHEN_FILL.has(x.w)) return null; continue; } if (x.sp.type === 'date') { d = d || x.sp; if (x.sp.tod) tod = tod || x.sp.tod; } else if (x.sp.type === 'time') t = t || x.sp; else if (x.sp.type === 'tod') tod = tod || x.sp.tod; else return null; }
  if (!d && !t && !tod) return null;
  if (d && d.wk && !t && !tod) return null; // "sat", "friday" alone say too little to rewind to
  const NY = 'America/New_York'; let ymd = d ? d.f(S.baseET) : S.baseET; if (!ymd) return null;
  const min = t ? t.min : tod ? tod[2] : 720; let at = wallToUnix(ymd, min, NY);
  if (at * 1000 > S.now) { if (!d) { ymd = addDays(ymd, -1); at = wallToUnix(ymd, min, NY); } else if (d.wk) { ymd = addDays(ymd, -7); at = wallToUnix(ymd, min, NY); } else return null; }
  return { kind: 'when', at, ymd, say: `${daySay(ymd, S.baseET).replace(/^[a-z]/, (c) => c.toUpperCase())} · ${clockSay(min)} ET` };
}

// "plan new york to la tomorrow then la to seattle friday", "boston to denver dec 22 and back dec 28", "round trip sfo to hnl jan 3 to jan 10"
const PLAN_LEAD = set('plan a an my our the trip route itinerary flights flight map out multi city round roundtrip for me us please can you i want to need lets new of');
function askPlan(S) {
  const T = S.T, txt = ' ' + T.map((t) => t.w).join(' ') + ' ';
  const said = /\b(plan|itinerary|trip|round ?trip|multi ?city)\b/.test(txt), back = /\b(round ?trip|and back|back|return|returning|coming back|there and back)\b/.test(txt), chain = /\b(then|after that|afterwards)\b/.test(txt);
  const range = S.spans.filter((s) => s.type === 'date').length > 1; // "dec 22 - dec 28": out and home
  if (!said && !back && !chain && !range && !T.some((t) => t.cm)) return null;
  if (!S.spans.some((s) => s.type === 'place')) return said && T.every((t) => !t.sp && (PLAN_LEAD.has(t.w) || /^(planner|planning|start|make|build|create|show|open)$/.test(t.w))) ? { kind: 'plan', legs: [], say: 'Plan a trip' } : null; // "plan a trip": the empty planner
  // cut the words into stretches, one flight each
  const cuts = [0];
  for (let i = 1; i < T.length; i++) {
    const t = T[i], prevSame = t.sp && T[i - 1].sp === t.sp; if (prevSame) continue;
    const w = t.sp ? '' : t.w, nx = T[i + 1], nxPlace = nx && ((nx.sp && nx.sp.type === 'place') || (!nx.sp && (FROM_W.has(nx.w) || TO_W.has(nx.w) || /^(back|return|returning|then)$/.test(nx.w))));
    if (w === 'then' || w === 'afterwards' || (w === 'after' && nx && nx.w === 'that')) cuts.push(i);
    else if (t.cm && !(t.sp && t.sp.type === 'date' && T[i - 1].sp && T[i - 1].sp.type === 'date')) cuts.push(i);
    else if (w === 'and' && nxPlace) cuts.push(i);
    else if (/^(back|return|returning)$/.test(w) && cuts[cuts.length - 1] !== i - 1 && !(T[i - 1].w === 'and')) cuts.push(i);
  }
  cuts.push(T.length);
  const legs = []; let last = null, first = null;
  for (let k = 0; k + 1 < cuts.length; k++) {
    const a = cuts[k], b = cuts[k + 1]; if (b <= a) continue;
    const r = routeOf(S, a, b), words = T.slice(a, b).filter((t) => !t.sp).map((t) => t.w), isBack = words.some((w) => /^(back|return|returning|home)$/.test(w));
    let o = codesOf(r.o), d = codesOf(r.d), ol = r.o, dl = r.d;
    if (!o.length && !d.length && r.loose) { d = codesOf(r.loose); dl = r.loose; }
    const dts = r.dates.slice();
    if (!o.length && !d.length) { // "and back dec 28": the way home
      if (!(isBack || (back && dts.length)) || !last || !first || last.d.join() === first.o.join()) continue;
      legs.push({ al: r.al || last.al, o: last.d.slice(), d: first.o.slice(), ol: last.dl, dl: first.ol, sp: dts[0] || null }); last = legs[legs.length - 1]; continue;
    }
    if (!o.length && last) { o = last.d.slice(); ol = last.dl; } // "then to seattle"
    if (!d.length && isBack && first) { d = first.o.slice(); dl = first.ol; }
    if (!o.length || !d.length || (o.length === d.length && o.every((c) => d.includes(c)))) continue;
    const leg = { al: r.al, o, d, ol, dl, sp: dts[0] || null }; legs.push(leg); if (!first) first = leg; last = leg;
    // two dates in one stretch: out on the first, home on the second ("jan 3 to jan 10")
    if (dts.length > 1 && (back || said || /\b(to|through|thru|until|till|returning)\b/.test(' ' + words.join(' ') + ' ') || T[dts[1].i].hy)) { const home = { al: r.al, o: d.slice(), d: o.slice(), ol: dl, dl: ol, sp: dts[1] }; legs.push(home); last = home; }
  }
  // "round trip sfo to sea tomorrow": one flight said, the way home implied
  if (legs.length === 1 && /\b(round ?trip|and back|there and back|return trip)\b/.test(txt)) { const l = legs[0]; legs.push({ al: l.al, o: l.d.slice(), d: l.o.slice(), ol: l.dl, dl: l.ol, sp: null }); }
  if (!legs.length || (legs.length < 2 && !said)) return null;
  // each flight is on or after the one before it
  let prev = '';
  const outLegs = legs.slice(0, 8).map((l) => {
    let date = l.sp ? l.sp.f(S.base) : null;
    if (date && prev && date < prev) { const again = l.sp.f(prev); date = again && again >= prev ? again : date; if (date < prev && l.sp.wk) date = addDays(date, 7 * Math.ceil((utcOf(prev) - utcOf(date)) / (7 * 864e5))); }
    if (date) prev = date; return { al: l.al || null, o: l.o, d: l.d, date: date || null };
  });
  const say = `${outLegs.length} flight${outLegs.length > 1 ? 's' : ''}: ` + legs.slice(0, 8).map((l, i) => `${placeSay(S.X, { codes: l.o, label: l.ol ? l.ol.label : '' })} to ${placeSay(S.X, { codes: l.d, label: l.dl ? l.dl.label : '' })}${outLegs[i].date ? ' · ' + daySay(outLegs[i].date, S.base) : ''}`).join('; ');
  return { kind: 'plan', legs: outLegs, say };
}

// a few things to try, for an empty box
export function chips(ctx) {
  const ev = ctx && Array.isArray(ctx.events) ? ctx.events : EMPTY, list = ['UA 1930', 'United from Dulles to San Diego today', 'LAX to NYC tomorrow morning', 'the ground stop'];
  if (ev.some((e) => e.kind === 'land')) list.push('9/11');
  list.push('fastest plane right now'); if (ctx && ctx.land) list.push('show mountains'); if (ctx && ctx.lab) list.push('step inside'); list.push(ctx && ctx.apt ? 'inside LAX' : 'biggest plane in the air', 'Boston to Denver Dec 22 and back Dec 28');
  return list;
}

// The words of a sentence that name something, for voice mode (say.js): [{ a, b, type: place | date | time | al, say, codes, ymd }], a to b in the
// text as it was said. A place in the middle of a sentence counts here even without a direction before it
export function tags(text, ctx) {
  ctx = ctx || {}; const src = String(text || ''), T = tokenize(src); if (!T.length) return [];
  const now = Number.isFinite(ctx.now) ? ctx.now : Date.now(), tz = ctx.tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', X = index(ctx), S = { T, X, ctx, now, tz, spans: [], base: ymdOf(now, tz), baseET: ymdOf(now, 'America/New_York'), shout: false };
  tagPlaces(S, 2); tagAirlineNames(S); tagDates(S); tagAirlineCodes(S); tagPlaces(S, 1); mergePlaces(S);
  const low = src.toLowerCase(), at = []; let k = 0; for (const t of T) { const i = low.indexOf(t.w, k); if (i < 0) { at.push([k, k]); continue; } at.push([i, k = i + t.w.length]); } // (accents and apostrophes aside, a word stands where it was said)
  return S.spans.map((s) => ({ a: at[s.i][0], b: at[s.i + s.n - 1][1], type: s.type, ...(s.type === 'place' ? { codes: s.codes, say: s.label || (X.by.get(s.codes[0]) ? String(X.by.get(s.codes[0])[2] || '').replace(/\s*[(,/].*$/, '') || s.codes[0] : s.codes[0]) } : s.type === 'date' ? { ymd: s.f(S.base) || '', say: s.f(S.base) ? daySay(s.f(S.base), S.base) : '' } : s.type === 'al' ? { al: s.al, num: s.num || '', say: alSay(s.al) } : { say: '' }) })).filter((s) => s.b > s.a).sort((x, y) => x.a - y.a);
}
