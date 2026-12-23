# grounded

november 13 2026. the faa stops every departure in america. this is a shared looping replay of that afternoon, the sky emptying out and filling back up. every airport is a candle that burns with its traffic

## what you can do

- watch the whole day play back, the stop and the restart
- watch it together with everyone else on the page at the same time
- flip to the live sky, whats flying right now
- every airport glows brighter the more traffic it has

- see your year: `/2026` puts every flight you took on one globe. type them in plain words, paste a page, or drop in boarding passes, pdfs, emails, calendars or a flight app's csv. it is read on your device. or tap it in: touch the airport you left from, then the next one, say roughly when, and it offers the flights that really fly that route. a small plane draws each line, the city's landmark pops up when it lands, and the globe unrolls into a flat map. drag, pinch and tap at any time. share the link, a picture or a video (`globe.js` draws it, `marks.js` holds the landmarks, `tz.js` the local times)

## run it

`npm i` then `vercel dev`, or `node tools/dev.mjs` without the vercel cli. flight data lives in the json and bin.gz files at the root

## Rendering
`render.js` lights and finishes every 3D view (map, films, window view, airports, cabin). An HDR environment is made at start-up and pre-filtered for reflections; solid things are physically based materials with normal and roughness maps; a sun casts shadows. Each frame then gets ambient occlusion, contact shadows, distance haze, temporal anti-aliasing, motion blur, a little bloom, a highlight roll-off and sharpening. It drops a level when frames take too long, and `?gfx=0` to `?gfx=3` fixes the level for testing. Virtual reality, link pictures and level 0 draw straight to the screen.

## The opening

The live map opens wide over the visitor's part of the country, plays the day so far in three seconds, and coasts down to where they are, leaning over it, as the live planes take over (`opening.js`). A touch, a key or the wheel hurries it along; with reduced motion, or on any address that asks for something particular, it does not play. The place is the city of the network address (`/api/where`: rounded to about 10 km, never stored, no permission asked), or else the time zone. The three seconds are the typical day's schedule, and are labelled as modeled.

## The paper Earth

`earth.js` draws the planet for the year page (and any page that wants it) on the graphics chip: heights and sea depths cut into stacked paper sheets, raised coasts, borders, air around the rim, day and night. It uses the same lens as `globe.js`, so it turns, zooms and unrolls into the flat map with whatever is drawn on top, and into the picture and the video. Until it has loaded, and on browsers without WebGL 2, the plain land in `globe.js` is shown.

Heights: `d/w/relief.webp`, made by `tools/relief.mjs` from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen; SRTM, GMTED2010, ETOPO1 and others). Borders: [OpenFreeMap](https://openfreemap.org) tiles, © OpenMapTiles, data © OpenStreetMap contributors (ODbL), read by `mvt.js`.

## The world page

`/world` is the way into everything outside the live map: the paper Earth (or the flat map) with every plane that is heard, about 70 featured cities, and a search for any town. Opening a town builds it as a paper model (`city.js`, `models.js`): ground, water, parks and buildings, its metros, trams, light rail, commuter trains, cable cars and ferries with trains running on them, and the places to skydive, dive, zipline, drive a buggy, or rent a car, van, scooter, bike or boat. The guide beside it (`guide.js`, links in `hub.js`) opens the provider's own page with the town, dates or trip filled in: nothing is booked or paid here.

What is real and what is modeled: where a city publishes live positions without a key, its vehicles are the real ones, asked for every 15 seconds. Elsewhere trains are placed by how often the line runs (from the map when it says, otherwise a usual figure for that kind of line) and move at 20 times their speed; the page says "modeled". Planes are up to 15 minutes old and are missing where nobody listens, over oceans and much of Africa.

- `api/world.js`: planes, lines, companies and live vehicles, cached at the edge.
- `tools/cities.mjs`: saves the featured cities to `d/c1`. `tools/rails.mjs`: saves the world's metro, tram and light rail lines and adventure places to `d/t1`, one file per square degree, so a town still opens when the open map is busy. Both ask one question at a time, wait longer when told the server is full, and go on where they stopped.

Data: lines, stations and companies © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL), read through Overpass; ground and buildings [OpenFreeMap](https://openfreemap.org), © OpenMapTiles; planes [OpenSky Network](https://opensky-network.org); live vehicles from the agencies' open feeds listed by the [Mobility Database](https://mobilitydatabase.org); place search [Photon](https://photon.komoot.io).
