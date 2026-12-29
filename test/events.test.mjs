// Events: what is read from the open archives, how it is put in order, and what is left out. Without a browser or the network.
// usage: node --test test/events.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { readDay, plain, linksOf, dated, dateIn, spotOf, themeOf, picture, HARD, key } from '../recount.js';
import { skeet, toot } from '../api/_events.js'; import { readBcn, readJapan } from '../api/_roads.js';
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('the log of a day: themes, subjects, sources; sport is left out', () => {
  const L = readDay(`{{Current events|year=2026|content=\n'''Armed conflicts and attacks'''\n*[[2026 strike on X|Strike on X]]\n**A strike hits the harbor of [[Havana]], [[Cuba]], and six explosions are heard. [https://a.example/1 (CNN)] [https://b.example/2 ''(BBC)'']\n'''Sports'''\n*Somebody wins a long match in [[Paris]] after five sets. [https://c.example (AP)]\n'''Business and economy'''\n*The bank of [[Norway]] keeps its rate where it was. [https://d.example (Reuters)]\n}}`, '2026-12-28');
  assert.equal(L.length, 2); assert.deepEqual([L[0].k, L[0].of, L[0].own, L[0].of2], ['c', 'Strike on X', ['Havana', 'Cuba'], ['2026 strike on X']]); assert.deepEqual(L[0].src, [['CNN', 'https://a.example/1'], ['BBC', 'https://b.example/2']]); assert.match(L[0].say, /^A strike hits the harbor of Havana, Cuba, and six explosions are heard\.$/); assert.equal(L[1].k, 'e');
  assert.equal(themeOf('Law and crime'), 'l'); assert.equal(themeOf('Disasters and accidents'), 'n'); assert.equal(themeOf('Sports'), '');
});
test('a line goes to its closest place, not to the office that is named in it', () => {
  const at = new Map([['Cuba', [21.5, -80, 3]], ['Havana', [23.13, -82.38, 1]], ['Federal Aviation Administration', [38.89, -77.02, 0]]]);
  assert.equal(spotOf({ own: ['Federal Aviation Administration', 'Cuba', 'Havana'], of2: [] }, at)[0], 'Havana'); assert.equal(spotOf({ own: ['Cuba'], of2: [] }, at)[0], 'Cuba'); assert.equal(spotOf({ own: ['Nowhere'], of2: [] }, at), null);
});
test('sentences: markup goes, what cannot be read is marked, days are found', () => {
  assert.equal(plain("The '''ship''' left [[Havana|the port]]<ref>x</ref> on 4&nbsp;May.{{cn}}"), 'The ship left the port on 4 May.'); assert.ok(plain('It ran {{convert|5|km}} on').includes('\u0001')); assert.deepEqual(linksOf('[[File:a.jpg|x]] [[A b|c]] [[D#e]]'), ['A b', 'D']);
  assert.equal(dateIn('On October 22, 1962, he spoke', 0).d, '1962-10-22'); assert.equal(dateIn('on 6 April it burned', 1961).d, '1961-04-06'); assert.equal(dateIn('in May 2002', 0).d, '2002-05'); assert.equal(dateIn('nothing here', 1990), null);
  const S = dated('Lead sentence that says nothing of a day at all, really.\n== Attack ==\nThe first plane struck the northern tower at 8:46 a.m. and burned for a long while. On September 14, 2001, the parliament passed its law about what to do.\n== In popular culture ==\nOn September 20, 2001 somebody released a song about all of these things.', '2001-09-11', '');
  assert.deepEqual(S.map((s) => s.d), ['2001-09-11T08:46', '2001-09-14']);
});
test('pictures: only with a licence and a size, and nothing that shows the dead', () => {
  const p = (o = {}, m = {}) => picture({ title: 'File:' + (o.t || 'Harbor in 1962.jpg'), imageinfo: [{ mime: o.mime || 'image/jpeg', width: o.w || 1200, height: 800, thumburl: 'https://u.example/a.jpg', url: 'https://u.example/b.jpg', descriptionurl: 'https://c.example/x', extmetadata: { LicenseShortName: { value: 'Public domain' }, Artist: { value: '<a href="x">US Navy</a>' }, DateTimeOriginal: { value: '1962-10-14' }, ...m } }] });
  const a = p(); assert.deepEqual([a.by, a.lic, a.d], ['US Navy', 'Public domain', '1962-10-14']); assert.equal(p({}, { LicenseShortName: { value: '' } }), null); assert.equal(p({ w: 200 }), null); assert.equal(p({ t: 'Map of Cuba.png' }), null); assert.equal(p({ t: 'Bodies in the street.jpg' }), null); assert.equal(p({ mime: 'image/svg+xml' }), null); assert.ok(HARD.test('after the execution of') === true);
});
test('posts: marked ones, answers and bare words stay out; the address is that of the post', () => {
  const P = (o = {}, r = {}) => ({ uri: 'at://did:plc:x/app.bsky.feed.post/abc', author: { handle: 'reuters.com', displayName: 'Reuters' }, likeCount: 12, record: { text: 'Havana this morning', createdAt: '2026-12-28T10:00:00Z', langs: ['en'], ...r }, embed: { images: [{ thumb: 'https://i.example/a.jpg', alt: 'the harbor' }] }, ...o });
  const a = skeet(P()); assert.equal(a.u, 'https://bsky.app/profile/reuters.com/post/abc'); assert.equal(a.pic.length, 1); assert.equal(skeet(P({ labels: [{ val: 'graphic-media' }] })), null); assert.equal(skeet(P({}, { reply: {} })), null); assert.equal(skeet(P({ embed: null })), null); assert.equal(skeet(P({ embed: { images: [{ thumb: 'https://i.example/a.jpg', alt: 'dead bodies' }] } })), null);
  assert.equal(skeet(P({ embed: { external: { uri: 'https://www.youtube.com/live/dW3lesPabcd', title: 't' } } })).yt, 'dW3lesPabcd'); assert.equal(skeet(P({ embed: { images: [{ thumb: 'javascript:alert(1)', alt: '' }] } })).pic[0].t, '');
  const T = { visibility: 'public', language: 'en', content: '<p>Seen <b>today</b></p>', url: 'https://m.example/1', account: { display_name: 'A', acct: 'a' }, created_at: '2026-12-28', favourites_count: 3, media_attachments: [{ type: 'image', preview_url: 'https://m.example/a.png', description: '' }] }; assert.equal(toot(T).say, 'Seen today'); assert.equal(toot({ ...T, sensitive: true }), null);
});
test('Cuba: every step has a day, a place, words and a source; the two sides are both there', () => {
  const j = JSON.parse(read('stories/cuba.json')), S = j.chapters.flatMap((c) => c.steps); assert.ok(S.length >= 35); new RegExp(j.live);
  for (const s of S) { assert.match(s.d, /^\d{4}-\d\d(-\d\d(T\d\d:\d\d)?)?$/, s.name); assert.ok(Math.abs(s.lat) < 84 && Math.abs(s.lon) <= 180 && s.Z > 3 && s.Z < 14, s.name); assert.ok(s.say.length > 40 && s.say.length < 260, s.name + s.say.length); assert.ok(s.src.length && s.src.every(([a, u]) => a && /^https:\/\/[^\s]+$/.test(u)), s.name); assert.ok('cpestln'.includes(s.k)); }
  for (const c of j.chapters) assert.deepEqual(c.steps.map((s) => s.d), c.steps.map((s) => s.d).slice().sort()); assert.ok(S.find((s) => s.d.startsWith('2026-12-28T06:57')).two.some(([a]) => a === 'Havana')); for (const p of j.photos) assert.ok(p.t && p.u && p.by && p.lic && !HARD.test(p.say), p.u);
  const models = read('models.js'); for (const s of S) assert.ok(models.includes(`  ${s.m}: () =>`), s.m);
});
test('history: kinds, days and places can be read; what is kept with the site is there', () => {
  const H = JSON.parse(read('d/history1.json')).e; assert.ok(H.length > 8000); for (const [t, k, a, , lat, lon, n] of H) assert.ok(t && 'cpestlnq'.includes(k) && /^-?\d{1,6}(-\d\d){0,2}/.test(a) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && n > 0, t);
  const I = JSON.parse(read('stories/index.json')).e; assert.ok(I.length > 10); assert.ok(I.includes(key('September 11 attacks'))); for (const k of I) { const j = JSON.parse(read(`stories/ev/${k}.json`)); assert.equal(typeof j.title, 'string'); assert.ok(j.steps.length && j.steps.every((s) => s.lat != null && s.say && s.d), j.title); for (const p of j.photos) assert.ok(/^https:/.test(p.t) && /^https:/.test(p.u) && p.lic, p.u); }
});
test('the roads: Barcelona by its own clock, Japan by its counts', () => {
  const at = { 7: [[2.16, 41.39], [2.17, 41.39]], 8: [[2.1, 41.4], [2.11, 41.4]] }, f = {}; for (const p of new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date())) f[p.type] = p.value; const t = f.year + f.month + f.day + f.hour + f.minute + '00', R = readBcn(`7#${t}#3#2\n8#${t}#0#0\n9#${t}#1#1\n7#20200101000000#1#1\n`, at); assert.ok(R.length >= 3 && R.every((r) => r[3] === -60 && r[1] > 2.15));
  const F = []; for (let h = 0; h < 24; h++) for (const id of [1, 2, 3]) F.push({ properties: { 常時観測点コード: id, 観測年月日: 20261227, 時間帯: h * 100, '上り・小型交通量': h === 17 ? 900 : h === 23 ? 90 : 400, '下り・小型交通量': h === 17 ? 100 : h === 23 ? 10 : 100, '上り・欠測': 0 } }); const j = readJapan(F); assert.deepEqual(j, { busy: 0.1, n: 3 }); assert.equal(readJapan(F.slice(0, 9)), null);
});
test('half an answer is never kept, and only articles count', async () => {
  const real = globalThis.fetch, J = (o, s = 200) => new Response(JSON.stringify(o), { status: s }); try {
    const M = await import('../recount.js'), E = await import('../api/_events.js'), page = (o) => J({ query: { pages: [{ ns: 0, title: 'Big fire', extract: 'A fire.', pageprops: {}, coordinates: [{ lat: 10, lon: 10 }], ...o }] } });
    globalThis.fetch = async (u) => (/prop=extracts/.test(u) ? page({}) : J({}, 429)); const m = await M.media('Big fire').catch((e) => ({ threw: e.message })); assert.ok(m.threw || m.part); await assert.rejects(E.media('Big fire'));
    globalThis.fetch = async (u) => (/archive\.org/.test(u) ? J({ response: { docs: [] } }) : /prop=extracts/.test(u) ? page({}) : J({ query: { pages: [] } })); const again = await E.media('Big fire'); assert.deepEqual(again.photos, []); assert.equal(again.part, undefined, 'asked again, and whole this time');
    globalThis.fetch = async () => page({ ns: 2, title: 'User:Somebody/x' }); assert.equal(await M.head('User:Somebody/x'), null); await assert.rejects(E.story('User:Somebody/x'), (e) => e.none === true);
  } finally { globalThis.fetch = real; }
});
test('what somebody looks up does not reach the counter', async () => {
  const T = await import('../tally.js'); for (const u of ['https://en.wikipedia.org/wiki/Secret_Thing', 'https://commons.wikimedia.org/wiki/File:Secret.jpg', 'https://archive.org/details/secret', 'https://grounded.inchipala.com/?story=Secret%20Thing%20%28mine%29&step=2', 'https://grounded.inchipala.com/api/events?k=story&t=Secret']) assert.ok(!/secret|mine/i.test(T.tidy(u)), T.tidy(u)); for (const q of ['#evQ', '#evL', '#evB', '#evA', '#evV']) assert.ok(T.PRIVATE.split(', ').includes(q)); assert.match(read('events.js'), /encodeURIComponent\(id\)\.replace\(/);
});
