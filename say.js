// say.js: what a spoken sentence means to the page. voice.js hears it and draws it; here are only words, so it can be tried without a microphone.
//   understand(text, ctx, ask) -> { acts: [act], marks: [{ a, b, k, say }] }
// ctx: ask.js's own, and { on: what is on stage ('film' an event, 'day' the clock turned back, 'flight', 'trip' a group trip being put together, ''), buttons: [names] }
// An act is { do, ... }: run (an event), go (a town), mark (a landmark), step, play, pace, zoom, pan, turn, trip, press (a button by its name), open, bye,
// or { do: 'ask', q } for everything the search box already understands (flights, routes, airports, layers, stats, dates).
import { called } from './spots.js';
import { KINDS, SWATCH, nameOf } from './paint.js'; // (the numbers of the parts are written out below)
const low = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9'/&:+-]+/g, ' ').trim();
const LEAD = /^(?:(?:hey|hi|ok|okay|so|um+|uh+|well|now|alright|all right|please|grounded|yeah|yes|and|then|like|just|actually|can you|could you|can we|could we|would you|will you|i want to|i wanna|i'd like to|i would like to|i need to|i want you to|let me|let's|lets|let us|we should|go ahead and|try to)\s+)+/;
const TAIL = /\s+(?:please|thanks|thank you|for me|for us|now|then|real quick|okay|ok|right now)$/;
export const trim = (s) => { let t = low(s).replace(LEAD, ''); for (let i = 0; i < 3; i++) t = t.replace(TAIL, ''); return t; };

// ---------------------------------------------------------------- short words that steer whatever is on stage
const STEER = [
  [/^(?:next|next (?:one|step|part|slide|event)|go on|continue|keep going|move on|forward|skip(?: (?:it|this|ahead|forward))?|what happened next|what(?:'s| is) next|and then|then what|after that)$/, { do: 'step', by: 1 }],
  [/^(?:back|go back|previous|previous (?:one|step)|last one|the one before|back one|step back|one back|rewind a (?:bit|little))$/, { do: 'step', by: -1 }],
  [/^(?:start over|from the (?:start|beginning|top)|restart|again|play (?:it|that) again|one more time|replay(?: it| that)?|go to the (?:start|beginning))$/, { do: 'step', to: 0 }],
  [/^(?:go to |skip to |jump to )?(?:the )?end$|^(?:the )?last (?:one|step|part)$/, { do: 'step', to: -1 }],
  [/^(?:pause|stop|hold|hold on|wait|freeze|stop it|pause it|pause that|stop there|hold it|one second)$/, { do: 'play', on: false }],
  [/^(?:play|resume|play it|start|start it|unpause|go|press play|hit play|run it)$/, { do: 'play', on: true }],
  [/^(?:faster|speed (?:it )?up|quicker|go faster|a (?:bit|little) faster|speed up time)$/, { do: 'pace', by: 1 }], [/^(?:slower|slow (?:it )?down|go slower|a (?:bit|little) slower)$/, { do: 'pace', by: -1 }],
  [/^(?:zoom in|closer|go closer|get closer|zoom|come closer|in more|zoom in (?:more|a (?:bit|little)|closer))$/, { do: 'zoom', by: 2.2 }], [/^(?:zoom out|further|farther|further out|zoom out (?:more|a (?:bit|little))|pull back|back out)$/, { do: 'zoom', by: 0.45 }],
  [/^(?:(?:zoom|go) (?:all the way|way|fully) out|the whole (?:world|map|planet)|show (?:me )?the (?:whole |entire )?(?:world|map|planet)|world view|see everything|big picture)$/, { do: 'world' }],
  [/^(?:(?:north up|face north|point north|reset (?:the )?(?:rotation|north)))$/, { do: 'press', id: 'northBtn', say: 'North up' }],
  [/^(?:clear|clear (?:it|that|this|everything|the map|the screen)|close (?:it|that|this|everything|the panel|the card)|hide (?:it|that|this)|dismiss|get rid of (?:it|that|this)|exit|leave|never ?mind|cancel|undo)$/, { do: 'clear' }],
  [/^(?:bye|goodbye|done|i'm done|im done|that's (?:it|all)|thats (?:it|all)|stop listening|stop talking|turn off (?:the )?(?:mic|microphone|voice)|close voice(?: mode)?|exit voice(?: mode)?|voice off|thanks|thank you|quiet)$/, { do: 'bye' }],
  [/^(?:where am i|show (?:me )?(?:where i am|my location|my city)|my location|go home|take me home|home|near me|around me|what's (?:around|near) me|whats (?:around|near) me)$/, { do: 'here' }],
  [/^(?:surprise me|anywhere|take me (?:somewhere|anywhere)(?: (?:cool|nice|new))?|pick (?:one|something|somewhere)(?: for me)?|somewhere (?:cool|nice|new))$/, { do: 'any' }],
  [/^(?:what can (?:i|you) (?:say|do|ask)|help|help me|what do i say|what should i say|options|examples)$/, { do: 'help' }],
  [/^(?:photos?|pictures?|images?|show (?:me )?(?:the |all (?:the )?|every )?(?:photos?|pictures?|images?))$/, { do: 'archive', tab: 'photos' }], [/^(?:show (?:me )?|play |watch )?(?:the |all (?:the )?|every )?(?:videos?|footage|clips?)$/, { do: 'archive', tab: 'videos' }],
  [/^(?:show (?:me )?)?(?:the )?(?:posts?|tweets?|social media|what people (?:said|posted|are saying)|reactions?)$/, { do: 'archive', tab: 'posts' }], [/^(?:show (?:me )?)?(?:the |all (?:the )?)?sources?$|^where is this from$|^who says(?: so)?$/, { do: 'archive', tab: 'sources' }],
];
const PAN = /^(?:move|pan|go|scroll|slide|look|a (?:bit|little)|bit|further|more)?\s*(?:to the |to )?(left|right|up|down|north|south|east|west)(?: (?:a (?:bit|little)|more|please))?$/, WAY = { left: [-1, 0], west: [-1, 0], right: [1, 0], east: [1, 0], up: [0, 1], north: [0, 1], down: [0, -1], south: [0, -1] };

// ---------------------------------------------------------------- the buttons, by the names people give them
const ROOMS = [
  [/^(?:(?:my|the) )?(?:passport|stamps|countries(?: i(?: ha|')ve been(?: to)?)?|where i(?: ha|')ve been)$/, 'passBtn', 'Your passport'],
  [/^(?:(?:my|the) )?(?:20\d\d|year(?: in (?:review|flights))?|wrapped|recap|replay of (?:my|the) year)$/, 'yearBtn', 'Your year'], [/^(?:my|your) (?:page|profile|link)$/, 'meBtn', 'Your page'], [/^(?:my|your) (?:flights?|plane|trips?)$/, 'flightBtn', 'Your flight'],
  [/^(?:layers?|(?:the )?map layers|(?:the )?layer (?:panel|menu))$/, 'layersBtn', 'Layers'], [/^(?:history|past (?:ground stops|outages)|ground stops|outages)$/, 'histBtn', 'History'], [/^(?:right now|stats|records|statistics|(?:the )?leaderboard)$/, 'statsBtn', 'Right now'],
  [/^(?:events?|news|the news|(?:what's|whats|what is) (?:happening|going on|new)(?: (?:in the world|around the world|today))?|world events|current events|today's news)$/, 'evBtn', 'Events'], [/^(?:trips?|plan (?:a|my) trip|where can (?:i|we) go|where (?:to|should (?:i|we) go)|cheap flights|cheapest flights)$/, 'tpBtn', 'Trips'], [/^(?:explore|(?:the )?city guide|places|towns|cities)$/, 'exBtn', 'Explore'],
  [/^(?:(?:the )?menu)$/, 'menuBtn', 'Menu'], [/^(?:search|find something|(?:the )?search (?:box|bar))$/, 'findBtn', 'Find'], [/^(?:tickets?|cheap (?:flights|tickets)|flights? deals?|a ticket|guide)$/, 'guideBtn', 'Tickets and city guide'],
  [/^(?:who(?:'s| is) (?:here|online)|people)$/, 'here', 'Who is here'], [/^(?:my name|my plane(?:'s)? colou?r|change my (?:name|colou?r|plane)|(?:my )?settings)$/, 'me', 'Your name and plane'], [/^(?:about|how (?:it|this) works|how does (?:it|this) work)$/, 'aboutBtn', 'How it works'],
  [/^(?:a |my |another )?(?:new )?(?:flight|boarding pass|ticket)$/, 'addBtn', 'Add a flight', 'add'],
];
const OPEN = /^(?:open|show|show me|see|view|pull up|bring up|go to|take me to|check|look at|give me|get|tell me)\s+(?:the |up |me )*/, ADD = /^(?:add|upload|scan|put in|enter|track)\s+/, SHUT = /^(?:close|hide|shut|dismiss)\s+(?:the )?/;
// never by a word that may have been misheard
const HARD = /\b(?:delete|remove|erase|reset|forget|discard|clear all|sign out|log ?out|book|buy|pay|order|post|publish|send)\b/;
const near = (a, b) => { const A = new Set(a.split(' ').filter((w) => w.length > 1)), B = b.split(' ').filter((w) => w.length > 1); return B.length ? B.filter((w) => A.has(w)).length / Math.max(A.size, B.length) : 0; };
export function button(core, names) { // the button that is meant: named in full, or all but
  const said = core.replace(/^(?:press|tap|click|hit|push|select|choose|open|show|show me|go to|turn on|turn off|the)\s+/, '').replace(/^the /, '').replace(/ (?:button|tab|link)$/, ''), forced = /^(?:press|tap|click|hit|push|select|choose)\s/.test(core); if (!said) return null; let best = null, top = 0;
  names.forEach((n, i) => { const m = low(n); if (!m) return; const s = m === said ? 2 : near(said, m); if (s > top) { top = s; best = { i, n, exact: m === said }; } });
  return best && (top >= 1 || (forced && top >= 0.5)) ? { ...best, hard: HARD.test(low(best.n)) } : null;
}

// ---------------------------------------------------------------- an event, to be gone through
const RUN = /^(?:(?:run|walk|go|talk|take|step|guide|bring|lead)(?: (?:me|us))? (?:through|thru|over)|(?:tell|show|teach) (?:me|us) (?:about )?(?:what happened|what's happening|what is happening|what went (?:on|down)|the (?:story|history|timeline)(?: of| behind| about)?)|what (?:happened|went (?:on|down))|what(?:'s| is) (?:happening|going on)|(?:the |a )?(?:story|history|timeline) (?:of|behind)|play (?:the )?(?:story of|events? of)?|relive|replay|explain|recap|tell (?:me|us) about|show (?:me|us) (?:the )?(?:events? (?:of|in)))\s+(?:(?:in|at|to|on|during|with|of|about|the event of)\s+)?(?:the )?(.+)$/;
const STOPS = /\b(?:ground ?stops?|notam|outage|grounded flights|faa)\b/;
const FLYWORD = /\b(?:flights?|fly|flying|plane|airport|tickets?)\b/;

// ---------------------------------------------------------------- a group trip, put together by talking
const GROUP = /\b(?:group (?:flight|trip|travel|vacation|holiday)s?|(?:trip|flights?|vacation|getaway|weekend) (?:with|for) (?:my |the |our |some |a few )?(?:friends|family|group|team|crew|guys|girls|boys|everyone|everybody|all of us|us)|(?:map|plan)(?: out)? (?:our|everyone's|everybody's) (?:flights?|trip)|friends? (?:are |is )?flying in)\b/;
const NOT_NAME = new Set(`a an and are at be by coming flying fly flies comes come from for friend friends going goes go group flight trip i i'm im in is it leaving leaves left me meet meeting my of on our out let's lets map plan new the then to together two three four five us we we're were with will he she they his her their one another also add bring include plus who all everyone everybody each people person guy girl brother sister mom dad travelling traveling departs departing departure arriving heading headed headed start make create build do set up want have let there's theres next this that same other some`.split(/\s+/));
const KIN = { brother: 'My brother', sister: 'My sister', mom: 'Mom', mum: 'Mum', dad: 'Dad', wife: 'My wife', husband: 'My husband', girlfriend: 'My girlfriend', boyfriend: 'My boyfriend', cousin: 'My cousin', roommate: 'My roommate', boss: 'My boss' }, COUNT = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const up = (s) => s.replace(/(^|[\s-])\p{Ll}/gu, (c) => c.toUpperCase());
// who is spoken of in this stretch, just before "from": the last word that can be a name
function whoIn(part) {
  const w = part.trim().split(/\s+/).filter(Boolean), q = w.map((x) => x.toLowerCase().replace(/[^\p{L}'-]/gu, '').replace(/'s$/, '')); if (!w.length) return [];
  const many = /\b(one|two|three|four|five|six|\d) (?:of (?:my|our) )?(?:friends?|people|others|guys|girls|buddies)\b/i.exec(part); if (many) return Array.from({ length: Math.min(8, COUNT[many[1].toLowerCase()] || +many[1] || 1) }, () => '');
  const out = []; let run = []; const end = () => { if (run.length) out.push(up(run.slice(-2).join(' '))); run = []; };
  for (let i = 0; i < w.length; i++) { const x = q[i]; if (/^(?:i|i'm|im|i'll|me|myself|we|we're|i'd)$/.test(x)) { end(); if (!out.includes('You')) out.push('You'); } else if (KIN[x]) { end(); out.push(KIN[x]); } else if (!x || NOT_NAME.has(x) || /ing$/.test(x) || /^\d/.test(x)) end(); else { run.push(w[i].replace(/[^\p{L}'-]/gu, '').replace(/'s$/, '')); if (/,$/.test(w[i])) end(); } } end();
  if (!out.length && /\bfriends?\b/i.test(part)) out.push(''); return out;
}
// people, places and days of one sentence: [{ who: [name], from }], to, out, home
export function party(text, tags) {
  const P = tags.filter((t) => t.type === 'place'), D = tags.filter((t) => t.type === 'date' && t.ymd), src = String(text), from = []; let to = null, last = 0;
  for (const p of P) { const pre = src.slice(last, p.a), w = low(pre); let m;
    if ((m = /^(.*?)\b(?:in |out )?(?:from|out of|leaving|departing)(?: the)?\s*$/is.exec(pre)) || /^\s*(?:and|or)\s*$/.test(pre) === false && from.length && /(?:^|\s)(?:is|are)?\s*(?:in|at)\s*$/i.test(pre) && whoIn(pre).length && to) { const who = whoIn(m ? m[1] : pre); from.push({ who, from: p }); }
    else if (/(?:^|\s)(?:to|into|in|at|for|toward|visit|visiting|meeting in|meet in|destination(?: is)?)(?: the)?$/.test(w) || !to) { to = p; }
    last = p.b; }
  const back = /\b(?:back|return(?:ing)?|home|until|till|through|to)\b/i; let out = null, home = null; for (const d of D) { const pre = src.slice(Math.max(0, d.a - 22), d.a); if (!out && !/\b(?:back|return(?:ing)?|home)\b[^,]*$/i.test(pre)) out = d; else if (!home && (back.test(pre) || out)) home = d; }
  return { from, to, out: out ? out.ymd : '', home: home ? home.ymd : '' };
}
function trip(text, core, tags, on) {
  const starts = GROUP.test(core), p = party(text, tags); let m; if (!starts && !on) { const n = p.from.reduce((k, f) => k + Math.max(1, f.who.length), 0); if (!(n > 1 && p.to && p.from.some((f) => f.who.some((x) => x && x !== 'You')))) return null; }
  if (on) { if (/^(?:(?:make|create|save|build|share|send|book|finish|do|start) (?:it|this|that|the (?:trip|plan|group)|our trip|the link)|looks? good|that(?:'s| is) (?:it|everyone|everybody|us)|perfect|make the trip|share it|yes|yep|yeah)$/.test(core)) return { do: 'trip', make: true };
    if ((m = /^(?:remove|drop|take out|without|delete|minus|lose) (.+)$/.exec(core))) return { do: 'trip', drop: m[1].replace(/^(?:me|myself)$/, 'you') };
    if ((m = /^(?:call it|name it|the name is|it's called|title it|name the trip) (.+)$/i.exec(low(text).replace(LEAD, '')))) return { do: 'trip', name: up(m[1]) };
    if (!p.from.length && !p.to && !p.out && !p.home) return null; if (/^(?:fly|go|take me|show|zoom|open|run|walk)\b/.test(core) && !p.from.length) return null; }
  const called2 = /\b(?:called|named)\s+(.+?)(?=\s+(?:from|to|on|with|and|this|next)\b|[,.]|$)/i.exec(String(text)); const from = [...p.from]; let to = p.to;
  if (starts && !on && from.length === 0 && to && /\bfrom\s*$/i.test(String(text).slice(0, to.a))) to = null;
  return { do: 'trip', start: starts && !on, people: from.flatMap((f) => (f.who.length ? f.who : ['You']).map((who) => ({ who, codes: f.from.codes, say: f.from.say }))), to: to ? { codes: to.codes, say: to.say } : null, out: p.out, home: p.home, name: called2 ? up(called2[1].trim()) : '' };
}

// ---------------------------------------------------------------- a town, and what to see of it
const GOTO = /^(?:(?:take|fly|bring|get|show|zoom|move|jump|head|travel)(?: (?:me|us|it|the map))?(?: (?:over|in|on|down|up|back))?(?: (?:to|into|around|on|at))?|go(?: (?:over|down|up|back))? to|go see|visit|explore|find|open|where(?:'s| is)|look at|see|check out|let me see|what about|how about)\s+(?:the (?:city|town) of |the )?(.+)$/;
const SIGHT = [['sleep', /\b(?:hotels?|places? to stay|stay(?:s|ing)?|hostels?|airbnbs?|rooms?|beds?)\b/], ['eat', /\b(?:food|eat(?:ing)?|restaurants?|dinner|lunch|breakfast|coffee|cafes?|bars?|drinks?)\b/], ['ride', /\b(?:uber|lyft|taxi|cab|airport ride|ride (?:from|to) the airport)\b/], ['wheels', /\b(?:rent(?:al)?(?: a)? ?(?:cars?|vans?|scooters?)?|car rentals?|vans?|scooters?|dune bugg(?:y|ies))\b/], ['fun', /\b(?:adventures?|skydiv\w*|zip ?lin\w*|surf\w*|div(?:e|ing)|boat tours?|parasail\w*)\b/], ['do', /\b(?:things? to (?:do|see)|see and do|sights?|sightseeing|museums?|activities|haircuts?|barbers?|people to meet|meet people)\b/], ['around', /\b(?:metros?|subways?|trams?|public transport(?:ation)?|transit|bus(?:es)?)\b/], ['fly', /\b(?:cheap(?:est)? (?:flights?|tickets?)|tickets?|flights?)\b/]];
const NOTPLACE = /^(?:it|that|this|there|here|them|me|my|more|less|all|everything|something|next|back|live|home|up|down|the map)\b/;

// ---------------------------------------------------------------- the sentence
// ---- your plane (hangar.js): "paint the wings navy", "blue seats", "blueprint", "take it apart", "make it a jumbo"
const PLANEBITS = [[7, 'front seats?|first class(?: seats?)?|business(?: class)?(?: seats?)?'], [6, 'seats?|chairs?'], [8, 'carpets?|floor'], [9, 'walls?|cabin walls?'], [10, 'lights?|lighting|ceiling'], [4, 'wing ?tips?|winglets?|tips|stripes?'], [1, 'wings?'], [2, 'tail(?: fin)?|fin'], [3, 'engines?|motors?'], [5, 'belly|bottom|underside'], [0, 'body|fuselage|plane|jet|aircraft|it|outside|hull']], ANYPART = PLANEBITS.map((p) => p[1]).join('|');
const HUES = { ...Object.fromEntries(SWATCH.map(([h, n]) => [n.toLowerCase(), h])), black: '2b3036', 'dark blue': '22324f', 'light blue': '8cc4e4', 'sky blue': '8cc4e4', purple: 'b9a6e0', violet: 'b9a6e0', orange: 'ff6b4a', gold: 'ffc94d', gray: 'a9afb4', silver: 'a9afb4', beige: 'f0d3ad', tan: 'f0d3ad', cream: 'f0d3ad', 'light green': '9fc298', 'dark green': '2f6b57' }, HUE = Object.keys(HUES).sort((a, b) => b.length - a.length).join('|');
const PAINTS = new RegExp(`^(?:(?:paint|make|colou?r|turn|change|set|give me|i want|have) )?(?:the |my |its )?(${ANYPART})(?: (?:to|in|into|be|should be))?(?: a)? (${HUE})$`), HUED = new RegExp(`^(?:(?:paint|make|give me|i want|add|put in) )?(?:the |my )?(${HUE}) (${ANYPART})$`), KINDSAID = [[0, 'light plane|small plane|cessna|propeller plane'], [1, 'helicopter|chopper'], [2, 'turboprop'], [3, 'private jet|business jet'], [4, 'regional jet'], [5, 'airliner|narrowbody|normal plane'], [6, 'widebody|wide body'], [7, 'jumbo(?: jet)?|seven forty seven|747']];
// ---- flying it oneself (fly.js): "paraglide in Interlaken", "fly a helicopter over New York", "take off from JFK", "wingsuit"
const CRAFTSAID = [['para', 'paraglid(?:e|er|ing)|parapente'], ['suit', 'wing ?suit(?:ing)?|base ?jump(?:ing)?|sky ?div(?:e|ing)'], ['sail', 'glider|sail ?plane|gliding|hang ?glid(?:e|er|ing)'], ['heli', 'helicopter|chopper'], ['biz', 'private jet|business jet|jet'], ['narrow', 'airliner|passenger (?:jet|plane)|737|a320'], ['wide', 'widebody|787|777|a350|dreamliner'], ['jumbo', 'jumbo(?: jet)?|747'], ['light', 'cessna|(?:light|small|little) (?:plane|aircraft)|propeller plane'], ['', 'plane|aircraft|my plane|something']], ANYCRAFT = CRAFTSAID.map((c) => c[1]).join('|'), WISH = "(?:(?:let me|i want to|i wanna|i'd like to|let's|can i|take me|go|try|start) )*", FROM = '(?: (?:in|at|from|over|near|above|around|off)(?: the)? (.+))?$';
const SPORT = new RegExp(`^${WISH}(?:a )?(paraglid(?:e|ing)|parapente|wing ?suit(?:ing)?|base ?jump(?:ing)?|sky ?div(?:e|ing)|gliding|hang ?glid(?:e|ing))${FROM}`), PILOT = new RegExp(`^${WISH}(?:fly|pilot|take off (?:in|with)|control|be in)(?: myself)? (?:a|an|the|my|this) (${ANYCRAFT})(?: myself)?${FROM}`), TAKEOFF = /^(?:(?:let me|i want to|let's|can i) )*(?:take off|fly myself|fly it myself)(?: (?:from|at) (?:the )?(.+))?$/;
export function flySaid(core) { let m = SPORT.exec(core) || PILOT.exec(core), craft = ''; const off = m ? null : TAKEOFF.exec(core); if (!m && !off) return null; const q = ((m ? m[2] : off[1]) || '').replace(/ (?:myself|now|please)$/, ''); if (/ to /.test(q)) return null; if (m) craft = CRAFTSAID.find(([, re]) => new RegExp(`^(?:${re})$`).test(m[1]))[0]; const say = { para: 'Paragliding', suit: 'Wingsuit', sail: 'Gliding', heli: 'Helicopter' }[craft] || 'You have the controls'; return { do: 'fly', craft, q: /^(?:here|there)$/.test(q) ? '' : q, say }; }
function planeSaid(core, on) {
  const here = on === 'plane', part = (w) => PLANEBITS.find(([, re]) => new RegExp(`^(?:${re})$`).test(w))[0], go = (p, say) => ({ do: 'plane', p, say }); let m = PAINTS.exec(core), i, c; if (m) [i, c] = [part(m[1]), HUES[m[2]]]; else if ((m = HUED.exec(core))) [i, c] = [part(m[2]), HUES[m[1]]];
  if (m && (here || (/^(?:paint|make|colou?r|turn|change|set) /.test(core) && !/\bit\b/.test(core)))) return go({ part: i, colour: c }, `${nameOf(i, 5)}, ${(SWATCH.find((s) => s[0] === c) || [])[1].toLowerCase()}`);
  if (/^(?:(?:show|see|open|view|go to|switch to|turn on) )?(?:me )?(?:(?:it|my plane|the plane) )?(?:(?:in|as) )?(?:the |a |my )?blue ?print(?: mode| view)?(?: (?:of )?(?:my |the )?plane)?$/.test(core)) return go({ blue: true }, 'Blueprint');
  if (/^(?:customi[sz]e|paint|design|build|decorate|redesign|restyle) (?:my|the|our|a|your) (?:own )?(?:plane|jet|aircraft)$|^(?:the )?(?:paint shop|hangar|garage)$/.test(core)) return go({}, 'Your plane'); if (/^(?:customi[sz]e|paint|design|decorate|redesign|restyle|change) (?:my|the|our) (?:cabin|interior|inside)$/.test(core)) return go({ inside: true }, 'Inside'); if (!here) return null;
  if (/^(?:(?:go |show (?:me )?)?(?:the )?inside|(?:show (?:me )?)?the (?:cabin|interior)|cabin|interior|step inside|look inside)$/.test(core)) return go({ inside: true }, 'Inside'); if (/^(?:go |back )*(?:the )?outside$|^exterior$/.test(core)) return go({ inside: false }, 'Outside');
  if (/^(?:take|pull|break) (?:it|the plane) apart$|^explode(?: it)?$|^apart$/.test(core)) return go({ apart: true }, 'Apart'); if (/^(?:put|build) (?:it|the plane) (?:back )?together(?: again)?$|^together$/.test(core)) return go({ apart: false }, 'Together');
  if (/^(?:in )?(?:paint|colou?r|normal|the paint|back to (?:paint|colou?r|normal)|(?:close|hide|turn off|no|exit) (?:the )?blue ?print(?: mode)?)$/.test(core)) return go({ blue: false }, 'Paint'); if (/^(?:surprise me|random|anything|you (?:pick|choose)|mix it up)$/.test(core)) return go({ roll: true }, 'Surprise'); if (/^(?:undo|undo (?:it|that)|go back|back)$/.test(core)) return go({ undo: true }, 'Undone'); if (/^(?:close|done|finished|exit|leave|save(?: it)?|i'm done|(?:close|leave) (?:it|this|my plane|the hangar)|back to the map|show (?:me )?the map)$/.test(core)) return go({ close: true }, 'Back to the map'); if (/^share(?: (?:it|this|my plane|the plane))?$/.test(core)) return go({ share: true }, 'Share');
  for (const [k, re] of KINDSAID) if (new RegExp(`^(?:(?:make|turn) it (?:into )?|(?:give me|i want|switch to|change to) )?(?:a |an |the )?(?:${re})$`).test(core)) return go({ kind: k }, KINDS[k].name);
  const p = PLANEBITS.slice(0, -1).find(([, re]) => new RegExp(`^(?:(?:show me|select|choose|pick) )?(?:the )?(?:${re})$`).test(core)); return p ? go({ part: p[0] }, nameOf(p[0], 5)) : null;
}
export function understand(text, ctx, ask) {
  const core = trim(text), out = { acts: [], marks: [] }; if (!core) return out; let tags = []; try { tags = ask ? ask.tags(text, ctx) : []; } catch { tags = []; } const on = ctx.on || '';
  out.marks = marksOf(text, tags, on); const act = (a) => { out.acts.push(a); return out; };
  { const f = on === 'plane' ? null : flySaid(core); if (f) return act(f); const p = planeSaid(core, on); if (p) return act(p); }
  for (const [re, a] of STEER) if (re.test(core)) { if (a.do === 'step' && !on && a.to == null && a.by === -1) return act({ do: 'clear' }); if (a.do === 'archive' && on !== 'film') continue; return act({ ...a }); }
  if (/^(?:press|tap|click|hit|push|select|choose)\s/.test(core)) { const b = button(core, ctx.buttons || []); if (b) return act(b.hard ? { do: 'point', i: b.i, say: b.n } : { do: 'press', i: b.i, say: b.n }); }
  let m = PAN.exec(core); if (m && core.split(' ').length < 7) return act({ do: 'pan', way: WAY[m[1]], say: m[1] });
  const t = trip(text, core, tags, on === 'trip'); if (t) return act(t);
  if (/^(?:go )?(?:live|live now|back to (?:live|now|today|the present))$/.test(core)) return act({ do: 'live' });
  // a room of the page, opened or shut
  { const shut = SHUT.test(core), add = ADD.test(core), w = core.replace(shut ? SHUT : add ? ADD : OPEN, ''); for (const [re, id, say, how] of ROOMS) if (re.test(w) && (how === 'add') === add) return act(shut ? { do: 'clear', say } : { do: 'press', id, say }); }
  // the events of history, and of today
  if ((m = RUN.exec(core)) && !NOTPLACE.test(m[1])) { const q = m[1].replace(/\s+(?:with me|together|step by step|again|happened|went down)$/, ''); if (STOPS.test(q)) { const L = ask ? ask.parseAsk(q.replace(/^the /, ''), ctx).intents.filter((i) => i.kind === 'event') : []; const e = L[0] || lastStop(ctx); if (e) return act({ do: 'stop', id: e.id, say: e.say }); }
    const inner = ask ? ask.parseAsk(q, ctx).intents[0] : null; if (inner && inner.kind === 'event') return act({ do: 'stop', id: inner.id, say: inner.say }); if (inner && inner.kind === 'layer') return act({ do: 'ask', q: { ...inner, on: true } });
    if (!FLYWORD.test(q)) return act({ do: 'run', q: up(q), near: tags.find((x) => x.type === 'place')?.say || '' }); }
  // landmarks before towns: "show me the eiffel tower"
  const plainQ = core.replace(OPEN, '').replace(/^(?:zoom (?:in )?(?:on|to|into)|fly (?:me )?(?:to|over)|find|where is|where's|visit)\s+(?:the )?/, ''); const L = called(plainQ, 1)[0], justTown = (name) => tags.some((x) => x.type === 'place' && low(text.slice(x.a, x.b)) === plainQ && low(name) !== plainQ); if (L && L.sure && plainQ.length > 3 && !justTown(L.name)) return act({ do: 'mark', id: L.id, say: L.name, place: L.place });
  // a town and a wish: "hotels in lisbon", "where can we eat in tokyo"
  const pl = tags.filter((x) => x.type === 'place'), inTown = /\b(?:in|at|around|near)\s+(?:the )?([a-z' -]+)$/.exec(core); const sight = SIGHT.find(([, re]) => re.test(core)); if (sight && !(sight[0] === 'fly' && pl.length !== 1) && (inTown || pl.length === 1 && !pl.some((x) => x.codes.length === 1 && x.say === x.codes[0]))) { const q = pl.length ? pl[pl.length - 1].say : inTown[1]; if (sight[0] !== 'around' || inTown) return act({ do: 'go', q, tab: sight[0] }); }
  if (sight && on === 'town' && sight[0] !== 'fly') return act({ do: 'go', tab: sight[0] });
  // what the search box knows
  const it = ask ? ask.parseAsk(text, ctx).intents : [], best = it[0];
  if (best && best.kind !== 'search' && best.kind !== 'airport') { const ks = /^(?:layer|stat|view|flight|event)$/; return best.kind === 'layer' ? { ...out, acts: it.filter((i) => i.kind === 'layer').map((q) => ({ do: 'ask', q })) } : ks.test(best.kind) || it.length ? act({ do: 'ask', q: best }) : out; }
  if (best && best.kind === 'airport' && (/\b(?:airport|terminal|runway|gates?)\b/.test(core) || /\b[A-Z]{3}\b/.test(text))) return act({ do: 'ask', q: best });
  // a button that says just that
  const b = button(core, ctx.buttons || []); if (b) return act(b.hard ? { do: 'point', i: b.i, say: b.n } : { do: 'press', i: b.i, say: b.n });
  if ((m = GOTO.exec(core)) && !NOTPLACE.test(m[1]) && m[1].split(' ').length < 6) return act({ do: 'go', q: m[1].replace(/ (?:on the map|from above)$/, '') });
  if (best && best.kind === 'airport') return act({ do: 'go', q: pl[0] ? pl[0].say : core });
  if (core.split(' ').length <= 3 && core.length > 2 && !/^(?:the|a|an|i|you|we|it|is|was|that|this|hmm+|no|not|what|who|why|how|when)\b/.test(core)) return act({ do: 'go', q: core, guess: true });
  return out;
}
const lastStop = (ctx) => { const e = (ctx.events || []).find((x) => x.recorded) || (ctx.events || []).find((x) => x.kind === 'national'); return e ? { id: e.id, say: e.title } : null; };

// ---------------------------------------------------------------- the words that become small signs in the sentence
const SIGN = [['stop', /\b(?:the )?(?:nationwide )?ground ?stops?\b/i], ['group', /\bgroup (?:flight|trip)\b/i], ['stay', /\b(?:hotels?|place to stay|my stay)\b/i], ['eat', /\b(?:food|restaurants?|dinner|lunch|coffee)\b/i], ['rain', /\b(?:rain|storms?|weather|snow|lightning|hurricanes?)\b/i], ['quake', /\b(?:earthquakes?|quakes?|volcano(?:es)?|wildfires?|fires)\b/i], ['ship', /\b(?:ships?|boats?|ferr(?:y|ies))\b/i], ['rail', /\b(?:trains?|metros?|subways?|trams?|buses)\b/i], ['sat', /\b(?:satellites?|starlinks?)\b/i], ['plane', /\b(?:planes?|flights?|my flight|traffic)\b/i], ['event', /\b(?:events|the news)\b/i]];
export function marksOf(text, tags, on) {
  const src = String(text), M = [], free = (a, b) => !M.some((m) => a < m.b && b > m.a), core = trim(text);
  for (const t of tags) if (t.type === 'place') M.push({ a: t.a, b: t.b, k: 'place', say: t.say, codes: t.codes }); else if (t.type === 'date') M.push({ a: t.a, b: t.b, k: 'date', say: t.say, ymd: t.ymd }); else if (t.type === 'al' && t.num) M.push({ a: t.a, b: t.b, k: 'plane', say: `${t.say} ${t.num}` });
  const r = RUN.exec(core); if (r && !NOTPLACE.test(r[1])) { const q = r[1].replace(/\s+(?:with me|together|step by step|again)$/, ''), i = src.toLowerCase().lastIndexOf(q); if (i >= 0) { for (let n = M.length; n--;) if (M[n].a < i + q.length && M[n].b > i) M.splice(n, 1); M.push({ a: i, b: i + q.length, k: STOPS.test(q) ? 'stop' : 'event', say: q }); } }
  if (on === 'trip' || GROUP.test(core) || tags.filter((t) => t.type === 'place').length > 1) for (const f of party(src, tags).from) for (const who of f.who) { if (!who || who === 'You') continue; const i = src.toLowerCase().lastIndexOf(who.toLowerCase().replace(/^my /, ''), f.from.a), n = who.replace(/^My /, '').length; if (i >= 0 && free(i, i + n)) M.push({ a: i, b: i + n, k: 'who', say: who }); }
  for (const [k, re] of SIGN) { const m = re.exec(src); if (m && free(m.index, m.index + m[0].length)) M.push({ a: m.index, b: m.index + m[0].length, k, say: m[0] }); }
  const L = called(core, 1)[0]; if (L && L.sure) { const n = low(L.name), i = src.toLowerCase().indexOf(n); if (i >= 0 && n.length > 3) { for (let q = M.length; q--;) if (M[q].a < i + n.length && M[q].b > i) M.splice(q, 1); M.push({ a: i, b: i + n.length, k: 'mark', say: L.name }); } }
  return M.sort((a, b) => a.a - b.a);
}

// what may be said now, three at most: always things that work here
export const tries = (on, here) => (on === 'plane' ? ['Paint the wings navy', 'Blueprint', 'Take it apart'] : on === 'film' ? ['Next', 'Show the photos', 'Start over'] : on === 'day' ? ['Pause', 'Faster', 'Back to live'] : on === 'trip' ? ['Add Maya from Chicago', 'Back on Sunday', 'Make the trip'] : on === 'town' ? ['Where can we eat?', 'Hotels here', 'Show the whole world'] : ['Run through Cuba', 'Run through the ground stop', 'Map out a group flight']);
