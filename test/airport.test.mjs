// the airport endpoint's pure parts: a layout from Overpass elements, the fallback, the live rows, the picture
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layout, rows, svg, scaleAt, query } from '../api/airport.js';

const lat0 = 32.7336, lon0 = -117.19, { mlat, mlon } = scaleAt(lat0); // SAN's reference point in the site's list
const ll = (x, y) => ({ lat: lat0 + y / mlat, lon: lon0 + x / mlon }), way = (id, tags, pts) => ({ type: 'way', id, tags, geometry: pts.map(([x, y]) => ll(x, y)) });
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
test('airport', () => {
  const none = layout('SAN', null); assert.equal(none.src, 'ourairports'); assert.equal(none.rw.length, 1); assert.equal(none.rw[0].ref, '09/27'); assert.equal(none.rw[0].w, 61); assert.equal(none.ele, 17);
  assert.ok(Math.abs(Math.hypot(none.rw[0].p[2] - none.rw[0].p[0], none.rw[0].p[3] - none.rw[0].p[1]) - 2865) < 60, 'the runway is about 9,400 ft');
  const els = [
    way(1, { aeroway: 'aerodrome', iata: 'SAN' }, box(-2200, -700, 2200, 900)),
    way(2, { aeroway: 'aerodrome', iata: 'NZY' }, box(-1500, -6000, 2500, -3200)),
    way(3, { aeroway: 'runway', ref: '09/27' }, [[-1400, 300], [0, 150], [1400, 0]]),
    way(4, { aeroway: 'runway', ref: '18/36', width: '60' }, [[0, -5500], [0, -3500]]), // the neighbour's
    way(5, { aeroway: 'taxiway', ref: 'B' }, [[-1400, 150], [-700, 75], [0, 0], [700, -75], [1400, -150]]),
    way(6, { aeroway: 'taxilane' }, [[0, 0], [0, -300]]),
    way(7, { aeroway: 'apron' }, box(-600, -600, 600, -200)),
    way(8, { aeroway: 'terminal', name: 'Terminal 2 <b>' }, box(-300, -650, 300, -560)),
    { type: 'node', id: 9, tags: { aeroway: 'gate', ref: '23' }, ...ll(100, -540) },
    { type: 'node', id: 10, tags: { aeroway: 'gate', ref: '1' }, ...ll(100, -4000) }, // the neighbour's
    { type: 'relation', id: 11, tags: { aeroway: 'terminal', name: 'T1' }, members: [{ type: 'way', role: 'outer', geometry: [[400, -650], [700, -650], [700, -560]].map(([x, y]) => ll(x, y)) }, { type: 'way', role: 'outer', geometry: [[700, -560], [400, -560], [400, -650]].map(([x, y]) => ll(x, y)) }] },
  ];
  const o = layout('SAN', els);
  assert.equal(o.src, 'osm'); assert.equal(o.rw.length, 1); assert.equal(o.rw[0].ref, '09/27'); assert.equal(o.rw[0].w, 61, 'width from OurAirports when the map has none');
  assert.equal(o.tw.length, 2); assert.equal(o.tw[0].ref, 'B'); assert.equal(o.tw[0].w, 23); assert.equal(o.tw[1].w, 12); assert.equal(o.tw[0].p.length, 4, 'a straight taxiway keeps its two ends');
  assert.equal(o.ap.length, 1); assert.equal(o.tm.length, 2); assert.equal(o.tm[0].n, 'Terminal 2 b'); assert.deepEqual(o.gt, [[100, -540, '23']]); assert.equal(o.bd.length, 1);
  assert.ok(o.r >= 1400 && o.r < 2600); assert.ok(svg(o).startsWith('<svg') && svg(o).includes('SAN · osm'));
  assert.ok(query(1, 2, 3000).includes('around:3000,1,2'));
  const ac = [
    { hex: 'A41722', flight: 'UAL444  ', lat: lat0 + 100 / mlat, lon: lon0 - 500 / mlon, alt_baro: 'ground', gs: 12.4, track: 271.2, true_heading: 270, t: 'B738', r: 'N36272', seen_pos: 1.2 },
    { hex: 'abc123', flight: 'SWA12', lat: lat0, lon: lon0 + 6000 / mlon, alt_baro: 1500, gs: 140, track: 275, baro_rate: -700, seen_pos: 0.4 },
    { hex: 'ffff01', lat: lat0, lon: lon0, alt_baro: 30000, seen_pos: 1 }, { hex: 'ffff02', lat: lat0 + 1, lon: lon0, alt_baro: 'ground', seen_pos: 1 }, { hex: 'ffff03', lat: lat0, lon: lon0, alt_baro: 'ground', seen_pos: 90 },
    { hex: 'ffff04', lat: lat0, lon: lon0, alt_baro: 'ground', category: 'C2', seen_pos: 2 }, { hex: 'ffff05', lat: lat0, lon: lon0, alt_baro: 'ground', category: 'C3', seen_pos: 2 },
  ];
  const r = rows(ac, 'SAN'); assert.equal(r.length, 3);
  assert.deepEqual(r[0], ['a41722', 'UAL444', -500, 100, 0, 12, 271, 270, 'B738', 'N36272', 1, 1, null, 0, '']);
  assert.deepEqual(r[1].slice(0, 8), ['abc123', 'SWA12', 6000, 0, 1483, 140, 275, 275]); assert.equal(r[1][12], -700); assert.equal(r[2][13], 1);
});
