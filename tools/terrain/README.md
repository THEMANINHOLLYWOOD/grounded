# Topography layer build

`build.py` makes the files of the map's topography layer in `d/k1/`:

| file | what |
| --- | --- |
| `terrain-48.jpg` | lower 48, 4096 x 2871 px, map rectangle x -11.2..10.2, y -7.7..7.3 |
| `terrain-48-2k.jpg` | the same rectangle at 2048 x 1436 px (phones) |
| `terrain-ak.jpg` | Alaska, 2048 x 1171 px, rectangle = the Alaska rings of `MAP.rings` plus 0.3 units |
| `terrain-hi.jpg` | Hawaii, 1024 x 1195 px, rectangle = the Hawaii rings plus 0.3 units |
| `terrain.json` | the encoding, the rectangle and size of each raster, named peaks, named ranges and other landforms, sources |
| `water.json` | rivers and lakes on US land |

Everything is in the page's own map units (`placeLL` in `index.html`, `place` in `api/_flight.js`): x east, y north,
one unit = 6371 / 27.7 km. In the 3D scene x = x and z = -y. Row 0 of every raster is its north edge.

## The rasters

RGB JPEG, quality 82, no chroma subsampling, so the three channels stay apart:

- **R, local relief.** `R = 255 * sqrt(clamp(relief_m / 3500, 0, 1))`, so `relief_m = 3500 * (R / 255)^2`.
  Relief is the elevation minus a smooth valley-floor surface, never below 0. The surface: a 50 km window slides over
  the elevation and takes its 20th percentile, and the result is blurred with a Gaussian of sigma 70 km. Plains, basins
  and valley floors come out at or near 0 and ranges rise from them. (`--baseline-pct 0` gives the strict minimum
  instead of the 20th percentile; that leaves the plains 50 to 150 m "high", which shows as grey in R.)
- **G, hillshade** of the absolute elevation, worked out in floating point on a grid twice as fine as the 4096 px raster
  and averaged down. Light from the north-west (azimuth 315 degrees in map space), 45 degrees up, vertical exaggeration 4.
  `G = 180 + 255 * (n.l - sin 45)`, clamped: flat ground, the sea and everything off the land is exactly 180.
  Slopes are measured in true ground metres (the pixel size on the ground is taken from the projection, pixel by pixel).
- **B, land mask** from `MAP.rings`: 255 inside, 0 outside, antialiased. Where B is 0, R is 0 and G is 180.

JPEG noise: on land the mean error is about 4 levels in R and in G (99th percentile about 22), so read R through a
texture filter or a small blur before using it as a height; B rings a little next to the coast, so threshold it softly.

## The vectors

`water.json`: `rivers[]` = `{n, w, p}` (name, width class 1..4 with 4 the biggest, flat x,y list) and `lakes[]` =
`{n, a, p}` (name, size class 1..4 by whole-lake area, `p` = outer ring then island holes, each a flat x,y list).
Both are cut at the outline of `MAP.rings`; border rivers that run just outside the (simplified) outline are pulled onto
it. Pieces of one river are joined end to end. Simplified with Douglas-Peucker at 0.004 units, rounded to 3 decimals.
The outline leaves the Great Lakes out as water, so they are not in `lakes`; they are in `offland[]`, whole, in case
the gap should be filled.

`terrain.json`: `peaks[]` = `{n, m, x, y, s}` and `ranges[]` = `{n, x, y, k, s, a}`; `s` is the Natural Earth
scalerank (lower = more important), `k` the kind, `a` the area on US land in km2.

## Running it

Needs python3 with numpy and Pillow, `curl`, and `node` (only for the projection check). Nothing is installed.

```
python3 -I tools/terrain/build.py --repo . --out d/k1 --work /path/to/scratch --tiles /path/to/scratch/tiles all
```

Stages, in order (name one or more instead of `all`):

1. `verify`: checks the numpy port of the projection against the page's own JavaScript (`place_ref.mjs` runs
   `place()` from `api/_flight.js` in node) for 6,200 random points, and round-trips the inverse. Stops if the
   error is over 1e-6 map units.
2. `rasters`: downloads the elevation tiles it needs (4 at a time, cached under `--tiles`, retried), builds the four
   JPEGs. `--only 48 48-2k ak hi` builds some of them.
3. `vectors`: downloads the six Natural Earth files (cached under `--ne`), writes `water.json` and `terrain.json`.
4. `checks`: relief at known flat places and summits, registration of the mask against the elevation's own coast,
   tile seams, the vectors against the outline. Results in `<work>/checks.json`.
5. `previews`: `preview-48.png`, `preview-ak.png`, `preview-hi.png`, `preview-relief-48.png` in the work folder, drawn
   from the shipped files.

About 3 minutes with a warm tile cache; the first run downloads about 860 tiles (70 MB) and 30 MB of GeoJSON.
`python3 tools/terrain/build.py -h` lists the knobs (zoom per region, exaggeration, baseline window, tolerances).

Zoom levels: 7 for the lower 48 (about 0.95 km per pixel at 40 N against 1.2 km in the raster), 6 for Alaska, 9 for
Hawaii (zoom 7 is 1.15 km per pixel there, twice as coarse as the 0.52 km Hawaii raster).

## Sources and licences

**Elevation: Terrain Tiles on AWS** (the Mapzen / Tilezen "Joerd" tiles, terrarium encoding,
`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`; elevation in metres =
`R * 256 + G + B / 256 - 32768`). Open data, attribution required (see
<https://github.com/tilezen/joerd/blob/master/docs/attribution.md>). In short, for the area used here:

- Mapzen terrain tiles contain 3DEP (formerly NED), SRTM and GMTED2010 content courtesy of the U.S. Geological Survey,
  and ETOPO1 content courtesy of the U.S. National Oceanic and Atmospheric Administration.
- North of 60 degrees (most of Alaska): ArcticDEM terrain data, created from DigitalGlobe, Inc. imagery and funded
  under National Science Foundation awards 1043681, 1559691 and 1542736.
- The strips of Canada and Mexico inside the rectangles are masked out of the pictures, but their elevation feeds the
  relief baseline near the border: Canada, contains information licensed under the Open Government Licence - Canada;
  Mexico, source INEGI, Continental relief, 2016.

Suggested credit line on the site: "Terrain: Mapzen terrain tiles (USGS 3DEP, SRTM, GMTED2010; NOAA ETOPO1; ArcticDEM)".

**Rivers, lakes, peaks, landform names: Natural Earth** 1:10m, public domain, no attribution required
(<https://www.naturalearthdata.com/about/terms-of-use/>), taken from
`https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/`:
`ne_10m_rivers_lake_centerlines`, `ne_10m_rivers_north_america`, `ne_10m_lakes`, `ne_10m_lakes_north_america`,
`ne_10m_geography_regions_elevation_points`, `ne_10m_geography_regions_polys`.

**Land outline:** `MAP.rings` in `index.html`.
