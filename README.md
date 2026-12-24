# grounded

the whole world on one flat paper map, and everything that moves on it. planes, ships, trains and buses where they are right now, streets with their traffic when you come close, and a timeline you can pull back through the day without the map ever leaving

it began as a replay of november 13 2026, the afternoon the faa stopped every departure in america. that day is still in here, the sky emptying out and filling back up, every airport a candle that burns with its traffic

## what you can do

- watch the world move, together with everyone else on the page at the same time. it starts simple: just the flights, with a whole typical day going round by itself so that you can see the sky move. tap live for the planes as they are this second. grab one and carry it off
- the first time you come, your plane takes you along for half a minute and shows you everything. how it works has it again
- drag the timeline: the same map glides to that moment. what was recorded is shown as it was, anything else is a typical day and says so
- zoom from the whole planet down to one street: mountains, rivers, bridges, buildings, metro lines, little cars
- find 122 famous landmarks where they really stand, at their real height among the streets: the eiffel tower, giza, the golden gate. tap one, search for it, send a link to it
- type your flight number and follow it, on the map, as a film or from the plane. the number is enough: it works out the day, and one tap changes it. a confirmation code opens your flights once you have pasted the email it came in, on that device. share the link, a picture or a video, plan a trip with a group, get told when it takes off and lands
- open an airport and watch the planes on the ground
- explore any town: its metro and tram lines, where to rent a car, a van or a scooter, skydive, zipline or drive a buggy, where to stay and eat, and the ride from the airport
- switch on more, one layer at a time: ships, trains and buses, where it rains all over the world, hurricanes and typhoons turning on their way, lightning, rough air, quakes, fires, volcanoes or every starlink satellite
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
| `render.js` | light and finish, see below |

Heights above the ground are drawn some twenty times too large from afar, so that the traffic is a layer over the land, and come down to their real size as you zoom in (`hy()` in `index.html`).

## What is real and what is modeled

- **Planes** are real, from volunteers' receivers. The world is asked for in 140 circles (`api/_sky.js`), the busiest about once a minute, the quietest every six; the place you look at every few seconds. They are missing where nobody listens: over oceans, much of Africa, the far north. One that was cruising when the last receiver lost it is carried on along its way for 28 minutes, any other for 14 (`packed.js`).
- **Ships** are real, from their own AIS reports. Coasts and harbours are covered well, the open ocean hardly.
- **Trains** are real in Finland, Norway, Spain and Ireland, and for Amtrak, Brightline and VIA Rail (`api/_rail.js`). **Buses and trams** are real in the cities that publish them.
- **Cars and city trains are modeled**: real streets, tracks and one-way signs, with as many vehicles as is usual there at that hour. In the Netherlands, Flanders, Luxembourg, France, Finland, Lithuania, Taiwan, Hong Kong, Minnesota, Cologne, Madrid, València and Vigo the roads' own counters set the speed (`api/_roads.js`), each on its own side of the road.
- **Going back**: the solid part of the timeline was recorded here every five to twelve minutes (`api/_hist.js`, `api/tick.js`); up to forty minutes between two recordings the planes fly straight on, and those that are in only one of them come and go one by one (`between` in `packed.js`), so that as many are on the map as were counted. Anywhere else the sky is one typical day of the world's airline flights, 94,707 of them, made from two days of real tracks. The curve is one calm line through both (`curve` in `strip.js`), since the feeds count what they see and the model counts everything; the number under your finger is always the real one of that moment. Ships, trains and streets are for now only.
- **Weather** is worldwide (`api/_weather.js`): rain from the radars where there are any, from satellites everywhere else between 60° north and south; hurricanes and typhoons with the way they came; fires as a satellite saw them that day; this week's volcanoes. Two things are not: storm warnings are the United States' own, and lightning is what NOAA's satellites see over the Americas.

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
