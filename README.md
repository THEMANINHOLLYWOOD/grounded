# grounded

the whole world on one flat paper map, and everything that moves on it. planes, ships, trains and buses where they are right now, streets with their traffic when you come close, and a timeline you can pull back through the day without the map ever leaving

it began as a replay of november 13 2026, the afternoon the faa stopped every departure in america. that day is still in here, the sky emptying out and filling back up

## what you can do

- watch the world move, together with everyone else on the page at the same time. it starts simple: just the flights, with a whole typical day going round by itself so that you can see the sky move. tap live for the planes as they are this second. grab one and carry it off
- the first time you come, your plane takes you along for half a minute and shows you everything. how it works has it again
- drag the timeline: the same map glides to that moment. what was recorded is shown as it was, anything else is a typical day and says so
- zoom from the whole planet down to one street: mountains, rivers, bridges, buildings, metro lines, little cars
- find 122 famous landmarks where they really stand, at their real height among the streets: the eiffel tower, giza, the golden gate. tap one, search for it, send a link to it
- type your flight number and follow it, on the map, as a film or from the plane. the number is enough: it works out the day, and one tap changes it. a confirmation code opens your flights once you have pasted the email it came in, on that device. a picture or a video of it, a trip planned with a group, a message when it takes off and lands
- share it: the link opens one quiet page with what is really happening, in the air and on the ground: where the plane is, what it flew before, where it goes next. what nobody knows yet, it says so
- take a name: `/yourname` is your page. it opens on the flight you are on, else on your next one, and keeps all you have flown and what you still wish to fly. one flight can have an address of its own, `/anything-you-like`; that one ends a day after it lands, your page keeps the flight
- open an airport and watch the planes on the ground
- explore any town: its metro and tram lines, where to rent a car, a van or a scooter, skydive, zipline or drive a buggy, where to stay and eat, and the ride from the airport
- switch on more, one layer at a time: ships, trains and buses, where it rains all over the world, hurricanes and typhoons turning on their way, lightning, rough air, quakes, fires, volcanoes or every starlink satellite
- your passport: `/passport` lights up every country you have been to on one map, with a stamp for each. it fills itself from the flights this device knows; tap or type the rest, or photograph the pages with your stamps (claude reads those, only the country and the day are kept; a page with your photo is recognised on the device and not sent). `card.js` is the same passport as a card to tilt, flip and take apart. the dots come from `tools/countries.mjs`
- see your year: `/2026` puts every flight you took on one map. type them in plain words, paste a page, or drop in boarding passes, pdfs, emails, calendars or a flight app's csv. it is read on your device. or tap it in: touch the airport you left from, then the next one, say roughly when, and it offers the flights that really fly that route. a small plane draws each line and the city's landmark pops up when it lands. share the link, a picture or a video

## run it

`npm i` then `vercel dev`, or `node tools/dev.mjs` without the vercel cli. there is no build step. a push to `main` goes live

## The map

One Mercator map, 128 units around (`geo.js`), with no edge: going round the world has no seam. x runs east, z runs south, and a place is also at x + 128, so the code always asks for the copy nearest to the middle of the screen.

| file | what it does |
| --- | --- |
| `ground.js` | the land. Far off one paper slab of the whole world (`d/w1/world.json`), closer in the same paper cut from open street map tiles |
| `tiles.js`, `tess.js`, `mvt.js` | read a tile, in workers, and make its water, parks, streets, bridges and buildings |
| `relief.js`, `heights.js` | mountains everywhere, as sheets of paper laid on each other |
| `names.js` | every name on the map; the most important first, none on top of another |
| `hands.js` | fingers and the mouse: the ground stays under them and glides on; two fingers come closer, turn and tilt. Where planes crowd together, a drag moves the map and holding still picks one up |
| `landmarks.js`, `monuments.js`, `papercraft.js`, `spots.js` | the landmarks: which are near and how large they are drawn, the 122 models, the kit they are cut and folded with (in a worker, each when it is first near), and the list of where each one stands. `tiles.js` leaves out the plain houses in the same place |
| `weather.js` | rain and snow over the world, and the storms, at the hour on the timeline |
| `traffic.js` | cars on the streets and trains on the city's tracks |
| `fleet.js`, `ships.js` | ships, trains and buses that report where they are |
| `airport.js` | an airport from close by, with the aircraft that are really there |
| `places.js`, `models.js`, `hub.js`, `guide.js` | Explore: lines, things to book, and the links that open them with the town, dates or trip filled in. Nothing is booked or paid here |
| `days.js`, `strip.js`, `packed.js` | any moment of any day, worked out in place, and the timeline |
| `atlas.js`, `opener.js`, `off.js` | the big files, opened off the page's own thread |
| `flat.js`, `year.js`, `marks.js`, `tz.js` | `/2026`: the same land, the lines, the landmarks, the local times |
| `link.html`, `link.js`, `tell.js`, `chart.js` | the page behind every shared link: the page, its sentences, its map |
| `late.js` | what a visitor can try there without changing the link: a delay, a copy with more flights (its flights stand in the address, nothing is stored), the calendar file |
| `holo.js` | The pass in 3D: a thin card with foil whose colours come from light on fine lines (a grating), drawn from the two airports of the flight. A photo added to it is engraved on the phone, kept in that browser (`grounded.photo`) and sent nowhere; it is only in the picture somebody chooses to send. |
| `glass.js` | liquid glass over the live map: the map's own finished frame, bent and frosted inside every button and sheet, because Safari cannot bend what lies behind an element |
| `me.js`, `own.js`, `mine.js`, `bell.js` | what a browser keeps of somebody's own flights, the owner's side of their page, flights in time, alerts from a link |
| `leg.js`, `way.js`, `when.js` | one flight in the app with the flight before and after it, the way a plane flew as a short text, usual times |
| `render.js` | light and finish, see below |

Heights above the ground are drawn some twenty times too large from afar, so that the traffic is a layer over the land, and come down to their real size as you zoom in (`hy()` in `index.html`).

## What is real and what is modeled

- **Planes** are real, from volunteers' receivers. The world is asked for in 140 circles (`api/_sky.js`), the busiest about once a minute, the quietest every six; the place you look at every few seconds. They are missing where nobody listens: over oceans, much of Africa, the far north. One that was cruising when the last receiver lost it is carried on along its way for 28 minutes, any other for 14 (`packed.js`).
- **Ships** are real, from their own AIS reports. Coasts and harbours are covered well, the open ocean hardly.
- **Trains** are real in Finland, Norway, Spain and Ireland, and for Amtrak, Brightline and VIA Rail (`api/_rail.js`). **Buses and trams** are real in the cities that publish them.
- **Cars and city trains are modeled**: real streets, tracks and one-way signs, with as many vehicles as is usual there at that hour. In the Netherlands, Flanders, Luxembourg, France, Finland, Lithuania, Taiwan, Hong Kong, Minnesota, Cologne, Madrid, València, Barcelona and Vigo the roads' own counters set the speed (`api/_roads.js`), each on its own side of the road. In Japan they say how many cars there are: the last hour's count, beside the busiest hour of the day.
- **Going back**: the solid part of the timeline was recorded here every five to twelve minutes (`api/_hist.js`, `api/tick.js`); up to forty minutes between two recordings the planes fly straight on, and those that are in only one of them come and go one by one (`between` in `packed.js`), so that as many are on the map as were counted. Anywhere else the sky is one typical day of the world's airline flights, 94,707 of them, made from two days of real tracks. The curve is one calm line through both (`curve` in `strip.js`), since the feeds count what they see and the model counts everything; the number under your finger is always the real one of that moment. Ships, trains and streets are for now only.
- **Weather** is worldwide (`api/_weather.js`): rain from the radars where there are any, from satellites everywhere else between 60° north and south; hurricanes and typhoons with the way they came; fires as a satellite saw them that day; this week's volcanoes. Two things are not: storm warnings are the United States' own, and lightning is what NOAA's satellites see over the Americas.

## Events

The button beside Explore. **Now** is the news of the last week by theme (conflict, politics, economy, society, technology, law, nature), **History** 9,118 events with a day and a place. Touch one and it plays on the map, step by step; **Archive** holds its photos, videos, posts and sources.

- The news comes from Wikipedia's current-events log, every line with the paper it stands in, and is asked for again as long as the page is open (`recount.js`, `api/events.js`). Nobody writes it here.
- An event's course is made by a program from Wikidata and the dated sentences of its Wikipedia article. It can put a step at the wrong place. A photo knows its day, not its hour, so it comes with the last step of that day.
- `stories/cuba.json` is written by hand (`tools/cuba.mjs`), each step with its sources; what the two sides say differently stands side by side. New lines of the log about Cuba are added at its end while it is open.
- The best-known events are read ahead into `stories/ev/` (`node tools/events.mjs 110`, slow on purpose). Wikipedia limits how often a server may ask; when ours is refused, the visitor's browser asks itself.
- Pictures are openly licensed ones with maker and licence. What shows the dead or wounded is left out. Posts are public ones from Bluesky and Mastodon, marked as unchecked. X, Instagram and TikTok cannot be read without their paid or closed access, so the archive links to a search there. The Library of Congress does not let other sites show its pictures: a link too.
- Theories are shown as what is claimed, beside what is known. An archive of literally every photo and video does not exist here; it shows what the open archives hold.

## One flight, and what really happens with it

`api/_trip.js` finds the aircraft that flies a number on a day and says what was heard from it: when it left the ground and came down, the way it flew, its flight before this one and the one after. The page behind a link, a person's page and the app's flight view all read the same answer (`/api/info?do=trip&code=UA1880&date=2026-12-25`). The rules:

- A time that was heard is said as it is. A usual time, or one that is worked out, says "about". A drawn line was heard, dots were not, or not yet.
- What an aircraft did counts for more than what the route lists say of its number. On days when a number flies another route, the place it goes to is only known when it is there.
- Nobody publishes which aircraft is planned for a flight, so before it moves the page says that this is not known yet, and an aircraft's next flight is shown once it flies it. The past reaches back about a day (adsb.lol keeps it that long); what was asked for is then kept here.

## Your plane
Menu, Your plane (or say "paint the wings navy", "blueprint"). `paint.js` is the plane as data: the kind, six colours outside and five in the cabin, one code of 67 signs, kept in this browser (`grounded.plane`). `hangar.js` is the screen: turn it, touch a part, touch a colour; Inside is the cabin of a real aircraft of that kind (`cabin.js`, `cabinTones`). The painted plane flies your own flight on the map, its cabin colours are in that flight's cabin, and it stands on your page (`pl` in the page's record). `/?plane=<code>` shows somebody a plane without changing theirs until they say so.
The blueprint is drawn by `vendor/blueprint-1` (from the game-dev kit; `/vendor/` is cached for a year, so a changed kit needs a new folder name). Measures are of a 1:200 model whose length is that of the real aircraft; width and height are the model's own. What the graphics chip needs for the drawing and the cabin is compiled ahead, or the first tap would freeze.

## The flight card

`slip.js` draws one flight as a small card (places, times, how far along, and terminal, gate and bags when the airline status feed is on). It opens from Share in the app and from Pass on a shared flight page, goes out as a link or a picture, and is the preview picture of `/f/...` links (`api/og.js`). A `~` stands before every time that is worked out rather than reported.

On a shared page the card is a pass: a tap turns it over to the stamp of the country it lands in, and it can go into the calendar (`/api/info?do=trip&ics=1`), onto the Home Screen, or into one's own flights. An iPhone sends a page's alerts only from the Home Screen, so there the bell leads to that.

## Flying it yourself
The Fly button (or "paraglide in Interlaken", "fly a helicopter over New York", "take off from JFK"; Fly it on a live plane's card; Take off here on an airport's; `/?fly=para@46.70,7.82`). `launch.js` is the picker on the map, `fly.js` the flight itself, with its own renderer, loaded when it starts.

What one flies over is the real Earth. `skyland.js` (in workers) puts every square of the ground together: heights from Terrain Tiles, water, roads, runways, houses and woods from the open map, and photographs from `photo.js`: Sentinel-2 everywhere (10 metres to a point), and on top of it the aerial photographs of the US, Switzerland, France, Spain, the Netherlands, Austria and Japan. None of these needs a key. `skies.js` is the air: light worked out for the hour and the height, clouds as volumes where Open-Meteo's forecast has them, a sea (`water/`) made of real waves for the wind and the swell, stars, the moon as it stands. Heights that are wrong at the source are taken out (`thorns`, `mend`); surf breaks only where the sea is open (`reach`).

`window.js` is a real flight, looked at from the seat, the cockpit (`deck.js`), underneath or outside, in the same Earth: `ride.js` says where the plane is at every second, from a runway into the wind of that hour, along the way it really flew where that is recorded (else the great circle), to a runway of the other end. The sun and the weather are those of that minute; past two weeks ahead there is no forecast, and the line under it says so. On a phone it loads about 15 to 25 MB for the first look, so it stays off with data saving on and on 2G; there, and without WebGL 2, `seat.js` is shown.

- `aero.js`: how things fly, without a picture: lift, drag, power, thin air, stall, wheels, flare, and the pilot who holds a course or lands. Twelve things to fly: eight kinds of plane, a glider, a paraglider, a wingsuit and its parachute. `test/aero.test.mjs` measures glide angles, take-off runs and landings against the real ones.
- `skyland.js` (a worker): the real ground in tiles, heights and a painted picture from the open map, runways made even with their real numbers, lakes made level, houses and woods near by, and where a cliff falls away.
- `flyers.js`: the people, the canopies and the glider.
- `launch.json`: `[name, lat, lon, kind, facing]`, 4,400 real places (kind 0 paragliders, 1 a cliff, 2 out of a plane, 3 gliders), made by `tools/launch.mjs` from OpenStreetMap; the first 26 rows are by hand.

Wind and cloud are today's (Open-Meteo). Simplified against a full simulator: no systems, no air traffic control, no gusts of a storm, no damage; flaps and wheels look after themselves.

## A group trip

`/trip` asks for a name and makes the trip. After that there is one page for it, `/t/<key>`, for those who add to it and for those who look (`crew.js` on top of `link.js`; what goes where is thought out in `outing.js`, without a page or a network, so `test/outing.test.mjs` covers it).

- Flights go in several at once: tickets of any kind, or words ("Maya UA 1626 Dec 30 back UA 427 Jan 2, Sam DL 924 Dec 30"). They are read on the device. The first name comes off the ticket; the same name is the same person; without one the page asks.
- Two places: home, and what everybody came for. Proper is known by its name (`EVENTS` in `outing.js`, only what the city's own page says); anything else is searched.
- The rides follow from the flights: airport to home, home to the festival and back, home to the airport two hours (three abroad) and the drive before a flight. Who lands within 45 minutes shares one. Uber and Lyft open with both ends filled in. No prices are shown, because nobody gives them out before their app is open.
- `POST /api/ride` finds addresses (Photon) and drives (OSRM), both over OpenStreetMap. It is asked with a body so that no address stands in a log. Drives are timed on free roads.
- The home address goes only to who holds the invite link. The look-only link, the page's own text, its preview and the counting never contain it (`placesFor` in `api/_plan.js`, tested in `test/plan.test.mjs`).

## Finding a flight

The box on a person's page (`own.js`) opens the finder. `find.js` is the thinking, without a screen: `hear()` turns a sentence into what is known (places,
airline, day, part of the day, what it is *not*), `next()` picks the question that leaves the fewest flights whatever the answer. The flights are those of
`/api/route` (recordings of November 2026 and the public route list), so a button only ever offers what is really flown. No model and no key. `finder.js` is
the screen; every piece of the sentence can be tapped to take it back. What is typed or said is never counted.

`seat.js` is the window seat, at the end of the finder and on every flight page with known times: the sun's height and side are worked out for the place and the
minute, the clock is that of the town below. Clouds and wing are drawn and are no weather report.

## Trips

The button next to Events. Home stands in the middle; every place lies in its true direction, as far out as a seat there costs (`trips.js`). Pull the ring to say what you want to pay. The days come from the calendar (`cal.js`), which is also under the box in Add a flight.

The fares (`fares.js`, `d/f1/fares.json`) are the US Department of Transportation's Consumer Airfare Report, public domain: the average one-way fare on the cheapest airline for that season, for 317 US cities. They are not today's prices, and the page says so; the ticket links open today's. `node tools/fares.mjs <folder of quarters> <out>` builds the file. `/d/` is cached for a year, so a new file needs a new folder name.

A sentence in the box ("F1 Portugal with 5 friends") goes to `POST /api/dream`: Claude (`claude-opus-5-6`, with web search and the server-side fallback) returns four versions of the trip, shown by `dream.js`. A price is shown only if it came with a page the search really returned; the rest say "See price" and open it. Nothing is booked here. It needs `ANTHROPIC_API_KEY`; without it the page says that planning is not switched on. Limits: 8 plans a day for one address, 120 for everybody (`EACH`, `ALL`). The words typed go to Anthropic, are not kept by Grounded, and never go to PostHog.

## Voice

One bar (`voice.js`): the microphone, the words, what was done and, on a day in the past, that day's time line. The browser turns speech into words; `say.js` reads them on the device. A sentence it cannot read goes as text to `POST /api/steer`: Claude answers with up to four sentences `say.js` understands and up to five places, and the page carries them out. 40 a day per address, 800 in all.

## Names

`/<name>` comes after every other address of the site (the last line of the rewrites in `vercel.json`), so a name can never hide a file or a page; `api/_name.js` refuses the site's own words, airlines, airports and flight numbers, with a reason and a few names that are free. Two kinds share them: a person's page, and an address for one flight or a few that belong together. The second ends 24 hours after the landing and still says how it went; a month after the flight the name is free again. A person's page goes three years after its last change.

There are no accounts. The browser that takes a name keeps its key, the store only a fingerprint of it; the owner's own link (`#k=…`) opens the page for changes on another phone. A page holds flight numbers, days, airports and the name given to it, never a booking code, and it can be private. Every flight looked at in the app counts as theirs, one without a day as a wish.

## Rendering

`render.js` lights and finishes every 3D view. An HDR environment is made at start-up and pre-filtered for reflections; solid things are physically based materials with normal and roughness maps; a sun casts shadows. Each frame then gets ambient occlusion, contact shadows, distance haze, temporal anti-aliasing, motion blur, a little bloom, a highlight roll-off and sharpening. When frames come late it draws the picture at fewer dots first (85 %, then 70 %, brought up to the canvas at the end), then without effects; a step that does not help is taken back, and after some good seconds at rest it goes one step up again (`test/pace.test.mjs`). The browser remembers the step for three days, so the next visit opens at it. `?gfx=0` to `?gfx=3` fixes the level for testing, and `?glcheck` reports broken shaders. Headsets, link pictures and level 0 at full size draw straight to the screen.

Nothing may hold a picture up as it first appears (`test/smooth.test.mjs`): shaders are made ahead (`warm`), a part that has just been fetched stays out of sight until its own are there, and what is lent to another scene has a stand-in there from the start. Textures with room for many squares go up one square at a time. Flat see-through shapes say `forceSinglePass`, or three.js draws them twice.

## The opening

The page opens as a flat print: the whole world from straight above, on which the day so far draws itself in three seconds, every flight of it. Then the sheet turns out to have been deep all along: the view tips over, the land rises, the lines lift off it into arcs, and it all glides to the visitor's side of the world as the live planes take over (`opening.js`, `loop.js`). A touch, a key or the wheel hurries it along; with reduced motion, or on any address that asks for something particular, it does not play. The place is the city of the network address (`/api/where`: rounded to about 10 km, never stored, no permission asked), or else the time zone. The three seconds are the typical day's schedule, and are labelled as modeled.

## The first flight

Whoever comes for the first time is taken along once (`journey.js`, `test/journey.test.mjs`), in one breath with the opening: it takes over in the middle of that move, and together they last under half a minute. Their plane flies in and circles the place they are at, and the line it draws cuts a disc out of the world. The rest of the map goes, the disc turns once around, and what the map knows comes away from it from the ground up: quakes hang below at their depth, ships and trains go about on it, rain stands over it and falls, the flights spring up in arcs, satellites pass at the top. Then all of it folds back into the map, and the plane flies to one control after the other; each appears as it gets there, with one short sentence. Nothing in it is made up: the land is the map's own, the marks are the feeds of that moment (quakes of the last two days, or of the week where the ground is quiet), and the flights are the day that goes round anyway. Only time runs faster, and the heights are not to one scale.

A tap goes on to the next part; Skip, Escape or taking hold of anything ends it. It plays once in a browser (`grounded.flight2` in local storage), not over a link to a place or a moment, again from How it works, and at `?tour`. It waits for its layers: where they do not load within eight seconds it goes straight to the controls, and a visitor who has begun to look round by then is left alone. With reduced motion there is no flight, only the words and the controls. Should anything in it fail, the page drops it and goes on.

## The day that goes round

On a map of the whole world a plane needs about a minute for one pixel. So from afar, while nobody touches anything, the map plays a typical day round and round, 24 hours in 72 seconds, slower the closer you are (`loop.js`, `test/loop.test.mjs`): the schedule of `d/w1/day.json`, drawn as points and trails on the graphics card. The line over the timeline says that this is a typical day. A tap on one of its planes, on the green mark or on Live goes to the planes as they really are, coming closer does too, and the pause button stops it for good on that device (`grounded.loop`).

## When something is missing

When something the page is made of does not arrive, the white start screen says so and the page tries again: at a tap, the moment the connection is back, and up to three times by itself. It only leaves the page once the site answers, so nobody ends on the browser's own error page. That is the small script before the big one in `index.html`; `/2026` has the same (`test/start.test.mjs`).

## Counting

What people do here is counted with [PostHog](https://posthog.com). `tally.js` is on every page and comes last: it waits until the opening is over, and whatever goes wrong in it stays in it. The library (posthog-js 1.467.13, only the parts used here) is kept with the site in `vendor/tl-1.467.13/`, and everything goes through the site's own address (`/in/`, `vercel.json`).

It is on: `KEY` in `tally.js` holds the project's public key (`phc_…`, never a personal one; without a key nothing is loaded or sent). The project is shared with the owner's other sites, and `$host` tells them apart: `grounded.inchipala.com` is this one. It counts on the live address only, not on pages opened with `qa`, `og`, `shot` or `cine`, not for browsers that ask not to be tracked, and not for whoever turned it off (How it works, under Where it comes from). `REGION` there and the three `/in/` lines in `vercel.json` say where the project lives.

- By itself: pages, taps, heatmaps, how fast the page is, errors, and a film of the screen where the project has recordings on. The map is drawn, so the film shows the panels and the taps on a white sheet.
- By name, once something has worked: `tally('flight added', { how: 'typed', airline, from, to, when })`. Every event also says which kind of `page` it was on.
  - the start: `map ready`, `opening finished`, `tour started`, `tour ended`, `smoothness`, `start slow`, `start failed`, `trouble` (what went wrong and was caught)
  - the map: `plane`, `airport`, `ship`, `train`, `bus`, `town`, `landmark`, `line` and `company opened`, `plane followed`, `airport entered`, `cabin opened`, `layer on` and `off`, `map touched`, `zoomed in`, `time moved`, `back to live`, `history event opened`, `panel opened`, `searched`, `search missed`, `guide opened`, `guide link opened`
  - flights: `flight added`, `opened`, `removed`, `not found`, `flight day changed`, `booking code typed`, `file read`, `route looked up`, `view changed`, `saved`
  - links: `shared`, `page named`, `link named`, `name refused`, `trip made`, `trip joined`, `live link made`, `alerts on`, `alerts off`, `alerts refused`; from the server, `alerts sent`
  - `/2026`: `year flights added`, `year played`, `year finished`, `year replayed`
- Never: names of people, pages and trips, booking codes, typed words, files, and the keys in links. `clean()` takes them out of everything on its way out, the film too, and an address keeps only its kind (`/[name]`, `/t/[trip]`). To the browser `/in/` is this site, so it would say with each request which page it came from, key and all: `<meta name="referrer">` on every page stops that. Events say an airline, a route and about when, not the flight's number or its day; the film can show those, as they stand on the screen. Visits to one link are held together by a short sign made from its address: it tells two links apart, and is no secret. In Europe nothing is stored on the device and nothing is filmed.

`test/tally.test.mjs` checks all of that. A new place on a page that can show a name belongs in `PRIVATE`.

## Tools

- `tools/dev.mjs`: the site on your own machine, with the API and the shared room.
- `tools/cities.mjs`: saves the featured cities' lines and companies with the site, one question at a time, waiting longer when the open map's servers are full. Elsewhere `api/world.js` asks them and keeps the answer for weeks.
- `tools/relief.mjs`: the picture of the planet's heights for the view from afar (`d/w1/relief.webp`).
- `tools/spots.mjs`: which of the map's plain blocks still stand in the way of a landmark, for a new one or when the open map has changed.
- `tools/world/`: how `d/w1` was made. The `.mjs` files read raw data kept beside this repository and run from there (`../grounded-data`): `build-world.mjs` the land, `build-rivers.mjs` the rivers, `build-world-day.mjs` then `build-world-sched.mjs` the typical day. `build.py` makes the plain outlines in `/world.json` that `/2026` and the link pictures draw first.
- `test/*.test.mjs`: run each with `node`. The ones that open the page want jsdom: `JSDOM_FROM=<folder with node_modules/jsdom> node test/<name>.test.mjs`.

`/d/`, `/vendor/` and `/radar/` are kept by browsers for a year: give a changed file there a new name or folder.

## Data

Streets, buildings, water, names, lines and companies © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL), tiles by [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org). Coasts, borders and rivers: [Natural Earth](https://www.naturalearthdata.com). Heights: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen; SRTM, GMTED2010, ETOPO1, EU-DEM and others). Planes: [adsb.fi](https://adsb.fi) and [adsb.lol](https://adsb.lol) (ODbL). Ships: [Open Waters AIS](https://openwaters.io/ais/), data from AISHub contributors, for sites that are not commercial. Trains: Fintraffic, Entur, Renfe, Irish Rail, Amtraker. Buses: the agencies' own feeds, listed by the [Mobility Database](https://mobilitydatabase.org). Road counters: the seventeen authorities listed in `api/_roads.js`, credited with their licences in the layers card. Rain: [RainViewer](https://www.rainviewer.com), PDIR-Now (CHRS, University of California, Irvine) and NEXRAD through the Iowa Environmental Mesonet. Storms: NASA EONET. Fires: NASA GIBS / FIRMS (VIIRS). Volcanoes: the Smithsonian and the USGS. Airports: [OurAirports](https://ourairports.com/data/). Place search: [Open-Meteo](https://open-meteo.com), from GeoNames, and [Photon](https://photon.komoot.io).
