// Reference values for the projection check in build.py: reads a JSON array of [lat, lon] pairs on stdin and prints
// the page's own place(lat, lon) for each, at full double precision.
//   node tools/terrain/place_ref.mjs /path/to/grounded/api/_flight.js < points.json > ref.json
import { pathToFileURL } from 'node:url';
const { place } = await import(pathToFileURL(process.argv[2]).href);
let s = '';
process.stdin.setEncoding('utf8');
for await (const c of process.stdin) s += c;
process.stdout.write(JSON.stringify(JSON.parse(s).map(([la, lo]) => place(la, lo))));
