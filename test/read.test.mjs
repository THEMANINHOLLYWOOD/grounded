// the kinds of file a flight can come in. usage: node test/read.test.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib';
import { makeReader, unzipOne } from '../read.js'; import { IATA_ICAO } from '../ask.js';
const airports = JSON.parse(fs.readFileSync(new URL('../airports.json', import.meta.url))), by = new Map(airports.map((a) => [a[0], a]));
const R = makeReader({ loadAirports: async () => airports, apByIata: (c) => by.get(c), IATA_ICAO, year: 2026 }), ok = (m) => console.log('ok  ' + m);
const file = (text, name, type = '') => Object.assign(new Blob([text], { type }), { name });
const get = async (f) => { const r = await R.readOne(f); return r ? r.found.map((x) => `${x.o || '?'}-${x.d || '?'} ${x.date} ${x.code}`) : null; };

assert.deepEqual(await get('UA 1880 SFO to EWR Jan 5'), ['SFO-EWR 2026-01-05 UA1880']); ok('a date with no year is in the year asked for');
assert.deepEqual(await get('Flight   UA523\nTue,   Mar   3,   2026\nSan   Francisco   (SFO)   to   New   York   (JFK)'), ['SFO-JFK 2026-03-03 UA523']); ok('a PDF with several spaces between its words');
for (const t of ['UA1 dec 28, SQ12 dec 30', 'UA 1 dec 28 and SQ 12 dec 30', 'dec 28 UA1, dec 30 SQ12', 'UA1 on Dec 28 2026\nSQ12 on Dec 30 2026']) assert.deepEqual(await get(t), ['?-? 2026-12-28 UA1', '?-? 2026-12-30 SQ12'], t);
assert.deepEqual(await get('UA 1 dec 28'), ['?-? 2026-12-28 UA1']); ok('several flights in one line, each with its own day');
assert.deepEqual(await get('my pass: ' + 'M1' + 'DOE/JANE'.padEnd(20) + 'EABC123 SFOJFKUA 0523 062Y012A0001 100'), ['SFO-JFK 2026-03-03 UA523']); ok('a barcode pasted inside a line');
const pass = (o, d, al, n, day) => 'M1' + 'DOE/JANE'.padEnd(20) + 'E' + 'ABC123 ' + o + d + al.padEnd(3) + String(n).padStart(4, '0') + ' ' + String(day).padStart(3, '0') + 'Y012A0001 100';
assert.deepEqual(await get(pass('SFO', 'JFK', 'UA', 523, 5)), ['SFO-JFK 2026-01-05 UA523']); ok('a boarding pass barcode');
// the airline's booking code goes along with its flights (kept on the device only: code.js), from a pass, from every leg of one, and from an email with one code
{ const codes = async (f) => { const r = await R.readOne(f); return r.found.map((x) => `${x.code} ${x.pnr || '-'}`); }; assert.deepEqual(await codes(pass('SFO', 'JFK', 'UA', 523, 5)), ['UA523 ABC123']);
  const two = 'M2' + 'DOE/JANE'.padEnd(20) + 'E' + 'ABC123 ' + 'SFOJFKUA 0523 062Y012A0001 100' + 'K7M2QX ' + 'JFKLHRBA 0112 062Y014C0002 100'; assert.deepEqual(await codes(two), ['UA523 ABC123', 'BA112 K7M2QX'], 'each leg has its own');
  assert.deepEqual(await codes('Confirmation number: K7M2QX\nUA 523 San Francisco (SFO) to New York (JFK) Mar 3, 2026\nUA 524 New York (JFK) to San Francisco (SFO) Mar 9, 2026'), ['UA523 K7M2QX', 'UA524 K7M2QX']);
  assert.deepEqual(await codes('Confirmation K7M2QX: UA523 SFO-JFK Mar 3, 2026. Confirmation GZK4QX: UA524 JFK-SFO Mar 9, 2026'), ['UA523 -', 'UA524 -'], 'two bookings in one text: nobody can say which is whose'); assert.deepEqual(await codes('UA 1880 SFO to EWR Jan 5'), ['UA1880 -']); ok('the booking code goes along'); }

// myFlightradar24's own layout, a Flighty-like one, OpenFlights'
assert.deepEqual(await get(file('Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration\n2026-03-03,UA523,"San Francisco / San Francisco International (SFO/KSFO)","New York / John F. Kennedy (JFK/KJFK)",08:00,16:30,05:30,"United Airlines (UA/UAL)",,\n', 'fr24.csv', 'text/csv')), ['SFO-JFK 2026-03-03 UA523']);
assert.deepEqual(await get(file('Date,Airline,Flight,From,To,Dep Terminal,Canceled\n2026-03-03,UAL,523,SFO,JFK,3,false\n2026-04-01,DAL,10,JFK,LHR,4,true\n', 'x.csv', 'text/csv')), ['SFO-JFK 2026-03-03 UAL523']);
assert.deepEqual(await get(file('Date;From;To;Flight_Number\n2026-05-01;LHR;SFO;BA285\n', 'x.csv', 'text/csv')), ['LHR-SFO 2026-05-01 BA285']); ok('tables from flight apps; a cancelled flight is left out');

assert.deepEqual(await get(file('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20260303T160000Z\r\nSUMMARY:UA523 SFO to\r\n  JFK\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20260304\r\nSUMMARY:Dinner\r\nEND:VEVENT\r\nEND:VCALENDAR', 'x.ics', 'text/calendar')), ['SFO-JFK 2026-03-03 UA523']); ok('a calendar');

const body = '<p>Your flight UA523</p><p>San Francisco (SFO) to New York (JFK)</p><p>Tue, Mar 3, 2026</p>', eml = (enc, b) => `From: a@example.com\nSubject: Your trip\nMIME-Version: 1.0\nContent-Type: multipart/alternative; boundary="b1"\n\n--b1\nContent-Type: text/html; charset=utf-8\nContent-Transfer-Encoding: ${enc}\n\n${b}\n--b1--\n`;
assert.deepEqual(await get(file(eml('base64', Buffer.from(body).toString('base64')), 'x.eml', 'message/rfc822')), ['SFO-JFK 2026-03-03 UA523']);
assert.deepEqual(await get(file(eml('quoted-printable', body.replace('</p><p>S', '</p>=\n<p>S')), 'x.eml')), ['SFO-JFK 2026-03-03 UA523']);
assert.deepEqual(await get(file(`From 1@x Tue Mar 03 10:00:00 +0000 2026\n${eml('7bit', body)}\nFrom 2@x Tue Mar 10 10:00:00 +0000 2026\n${eml('7bit', body.replace('523', '524').replace('SFO', 'LAX').replace('Mar 3', 'Mar 9'))}`, 'x.mbox')), ['SFO-JFK 2026-03-03 UA523', 'LAX-JFK 2026-03-09 UA524']); ok('saved emails, encoded either way, one or a mailbox of them');

// a Wallet pass: a zip with a pass.json, squeezed or not
const zip = (name, data, how) => { const z = how ? zlib.deflateRawSync(data) : data, n = Buffer.from(name), l = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(how, 8); l.writeUInt16LE(n.length, 26);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(how, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); const off = 30 + n.length + z.length; e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + n.length, 12); e.writeUInt32LE(off, 16); return Buffer.concat([l, n, z, c, n, e]); };
const pj = Buffer.from(JSON.stringify({ barcodes: [{ message: pass('SFO', 'JFK', 'UA', 523, 62) }] }));
for (const how of [0, 8]) assert.deepEqual(await get(file(zip('pass.json', pj, how), 'x.pkpass')), ['SFO-JFK 2026-03-03 UA523']);
assert.equal(await unzipOne(new Uint8Array(10), 'pass.json'), null); ok('a Wallet pass'); console.log('all good');
