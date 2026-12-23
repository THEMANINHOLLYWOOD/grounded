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
