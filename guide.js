// Grounded: before and after the flight. Finding a ticket, and the city it lands in: where to stay, eat, what to do, where to get a
// haircut, and where people in your field meet. Loaded the first time it is opened. The city's picks come from /api/guide (sources named
// there and on the card). Tickets, beds and events are searches on other sites, opened with everything filled in: nothing is sold here.
const enc = encodeURIComponent, pad = (n) => String(n).padStart(2, '0'), iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, plus = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
// cities with more than one airport: flying to or from the other one is the oldest way to a cheaper ticket
export const METRO = ['JFK LGA EWR', 'ORD MDW', 'SFO OAK SJC', 'LAX BUR SNA ONT LGB', 'DCA IAD BWI', 'DFW DAL', 'IAH HOU', 'MIA FLL PBI', 'BOS PVD MHT', 'MCO SFB', 'TPA PIE SRQ', 'LHR LGW STN LTN LCY', 'CDG ORY BVA', 'MXP LIN BGY', 'FCO CIA', 'HND NRT', 'KIX ITM', 'ICN GMP', 'PVG SHA', 'PEK PKX', 'GRU CGH VCP', 'GIG SDU', 'EZE AEP', 'YYZ YTZ YHM', 'BKK DMK', 'IST SAW', 'DXB SHJ DWC', 'OSL TRF', 'ARN BMA NYO', 'BCN GRO REU', 'KUL SZB', 'CGK HLP'].map((x) => x.split(' '));
export const near = (c) => (METRO.find((g) => g.includes(c)) || []).filter((x) => x !== c);
const ymd = (d) => d.slice(2).replace(/-/g, '');
export function tickets(o, d, out, back, n = 1) {
  return [
    ['Google Flights', 'shows which days are cheaper', `https://www.google.com/travel/flights?q=${enc(`Flights from ${o} to ${d} on ${out}${back ? ` through ${back}` : ' one way'}${n > 1 ? ` for ${n} adults` : ''}`)}`],
    ['Skyscanner', 'small agencies and budget airlines too', `https://www.skyscanner.com/transport/flights/${o.toLowerCase()}/${d.toLowerCase()}/${ymd(out)}/${back ? ymd(back) + '/' : ''}?adultsv2=${n}`],
    ['Kayak', 'cheapest first', `https://www.kayak.com/flights/${o}-${d}/${out}${back ? '/' + back : ''}${n > 1 ? `/${n}adults` : ''}?sort=price_a`],
    ['Momondo', 'cheapest first', `https://www.momondo.com/flight-search/${o}-${d}/${out}${back ? '/' + back : ''}${n > 1 ? `/${n}adults` : ''}?sort=price_a`]];
}
export const beds = (city, a, b, n = 1) => [['Google Hotels', 'every site’s price side by side', `https://www.google.com/travel/hotels/${enc(city)}?q=${enc(`hotels in ${city}`)}`], ['Booking.com', 'cheapest first', `https://www.booking.com/searchresults.html?ss=${enc(city)}&checkin=${a}&checkout=${b}&group_adults=${n}&order=price`]];
export const FIELDS = ['Founders', 'AI', 'Design', 'Music', 'Film', 'Photography', 'Writing', 'Fashion', 'Food', 'Finance', 'Real estate', 'Health', 'Gaming', 'Running', 'Climbing', 'Yoga', 'Languages', 'Aviation'];
const WORDS = { Founders: 'startup founders', AI: 'ai', Film: 'filmmaking', Food: 'chefs food', Health: 'healthcare', Languages: 'language exchange', Aviation: 'aviation pilots', Finance: 'finance investing' };
const LUMA = { 'New York': 'nyc', 'San Francisco': 'sf', 'Los Angeles': 'la', Washington: 'dc', Lisbon: 'lisbon', Austin: 'austin', Tokyo: 'tokyo', Boston: 'boston', Chicago: 'chicago', Miami: 'miami', Seattle: 'seattle', London: 'london', Paris: 'paris', Berlin: 'berlin', Toronto: 'toronto', Singapore: 'singapore', Atlanta: 'atlanta', Denver: 'denver' };
export function meets(field, city, cc, region) {
  const w = WORDS[field] || field.toLowerCase(), slug = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), us = cc === 'US'; let land = cc; try { land = new Intl.DisplayNames(['en'], { type: 'region' }).of(cc); } catch { /* the code */ }
  const L = [['Meetup', `${field} groups and events`, `https://www.meetup.com/find/?keywords=${enc(w)}&location=${us ? `us--${slug(region)}--${enc(city)}` : `${cc.toLowerCase()}--${enc(city)}`}&source=EVENTS`], ['Eventbrite', `${field} events on sale`, `https://www.eventbrite.com/d/${us ? slug(region) : slug(land)}--${slug(city)}/${slug(w)}/`]];
  if (LUMA[city]) L.push(['Luma', `what is on in ${city}`, `https://luma.com/${LUMA[city]}`]); return L;
}
const CSS = `#guide { right: 22px; bottom: 84px; width: min(340px, calc(100vw - 44px)); max-height: min(66vh, 620px); padding: 14px 0 0; font-size: 12px; transform-origin: 80% 100%; display: flex; flex-direction: column; overflow: hidden; }
#gdHead { padding: 0 40px 8px 16px; } #gdHead b { display: block; font-size: 17px; letter-spacing: -.01em; line-height: 1.2; } #gdHead .ap { display: block; position: relative; } #gdHead input { border: 0; background: none; width: 100%; padding: 0; font: inherit; font-size: 17px; font-weight: 700; letter-spacing: -.01em; color: var(--ink); outline: none; }
#gdTabs { display: flex; gap: 4px; padding: 0 12px 10px; overflow-x: auto; scrollbar-width: none; flex: none; } #gdTabs::-webkit-scrollbar { display: none; } #gdTabs button { flex: none; padding: 6px 11px; border-radius: 14px; color: var(--mid); font-size: 12px; } #gdTabs button.on { background: var(--ink); color: #fff; font-weight: 600; }
#gdBody { overflow: auto; overscroll-behavior: contain; padding: 0 16px 14px; border-top: 1px solid var(--faint); } #gdBody p { margin: 10px 0 0; color: var(--muted); font-size: 11px; line-height: 1.45; } #gdBody p a { color: inherit; }
#gdBody ul { list-style: none; margin: 0; padding: 0; } #gdBody li { border-bottom: 1px solid var(--faint); } #gdBody li > a { display: block; padding: 10px 0; color: var(--mid); text-decoration: none; line-height: 1.4; } #gdBody li b { color: var(--ink); font-weight: 600; font-size: 13px; } #gdBody li em { font-style: normal; color: var(--muted); font-size: 11px; } #gdBody li b + em { margin-left: 6px; } #gdBody li span { display: block; font-size: 11.5px; }
#gdBody li.go > a { display: flex; align-items: center; justify-content: space-between; gap: 10px; } #gdBody li.go > a::after { content: '↗'; color: var(--muted); }
#gdF { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; padding-top: 12px; } #gdF label { display: block; color: var(--muted); font-size: 11px; } #gdF input { display: block; box-sizing: border-box; width: 100%; margin-top: 2px; padding: 5px 0; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; background: none; font: inherit; font-size: 14px; font-weight: 600; color: var(--ink); outline: none; } #gdF input:focus { border-color: var(--ink); } #gdF .ap { display: block; }
.gdN { display: flex; align-items: center; gap: 8px; margin-top: 10px; color: var(--mid); flex-wrap: wrap; } .gdN button, .gdC button { padding: 5px 10px; border-radius: 13px; background: var(--faint); color: var(--ink); font-size: 11.5px; } .gdC { display: flex; flex-wrap: wrap; gap: 6px; padding: 12px 0 6px; } .gdC button.on { background: var(--ink); color: #fff; }
@media (max-width: 640px) { #guide { left: 10px; right: 10px; width: auto; bottom: calc(var(--sb) + 96px); max-height: 62vh; max-height: 62dvh; } }
@media (pointer: coarse) { #gdTabs button { padding: 9px 13px; border-radius: 18px; } #gdHead input, #gdF input { font-size: 16px; } .gdN button, .gdC button { padding: 9px 13px; border-radius: 18px; } #gdBody li > a { padding: 12px 0; } }`;
const TABS = [['fly', 'fly'], ['sleep', 'stay'], ['eat', 'eat'], ['do', 'do'], ['hair', 'haircut'], ['meet', 'meet']];

export default function init({ $, esc, store, apOpen, apOf, apFirst, apObj, apByIata, loadAirports, addFlight }) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const el = $('guide'), G = { tab: 'fly', to: null, from: null, out: plus(iso(new Date()), 21), back: plus(iso(new Date()), 25), n: 1, field: store.get('grounded.field') || 'Founders', data: new Map() };
  el.insertAdjacentHTML('beforeend', `<div id="gdHead"></div><div id="gdTabs" role="tablist">${TABS.map(([k, t]) => `<button type="button" role="tab" data-t="${k}">${t}</button>`).join('')}</div><div id="gdBody" aria-live="polite"></div>`);
  const head = $('gdHead'), body = $('gdBody'), cityOf = (a) => (a ? (a.city || a.name || a.code).split(/[/,(]/)[0].trim() : ''), out = (u) => `href="${esc(u)}" target="_blank" rel="noopener noreferrer"`;
  const go = (L) => `<ul>${L.map(([n, t, u]) => `<li class="go"><a ${out(u)}><span><b>${esc(n)}</b><em>${esc(t)}</em></span></a></li>`).join('')}</ul>`;
  const field = (id, label, v) => `<label class="row">${label}<span class="ap"><input id="${id}" value="${esc(v ? v.code : '')}" ${v ? `data-code="${esc(v.code)}"` : ''} placeholder="city or code" maxlength="40" spellcheck="false" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="apList"></span></label>`;
  // a box for an airport, with the page's own list of suggestions; `take` gets the airport once it is chosen
  function wire(i, take) { i.addEventListener('focus', () => i.select()); i.addEventListener('input', () => { i.dataset.code = ''; apOpen(i); }); i.addEventListener('change', () => setTimeout(() => { if (!i.isConnected) return; const a = apOf(i); if (a) take(apObj(a)); }, 60)); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!apFirst(i)) i.blur(); } }); i.addEventListener('picked', () => { const a = apByIata(i.dataset.code); if (a) take(apObj(a)); }); }
  const key = (a) => a.code;
  async function load(k) { // the city's picks, or its salons, once
    const a = G.to, id = key(a) + (k === 'hair' ? ':h' : ''); if (G.data.has(id)) return; G.data.set(id, 'wait');
    const mid = k === 'hair' && G.data.get(key(a)) && G.data.get(key(a)).at; const [la, lo] = mid || [a.lat, a.lon];
    const j = await fetch(`/api/guide?city=${enc(cityOf(a))}&lat=${(+la).toFixed(2)}&lon=${(+lo).toFixed(2)}${k === 'hair' ? '&k=hair' : ''}`).then((r) => (r.ok ? r.json() : r.status === 404 ? { none: true } : null)).catch(() => null);
    if (j) G.data.set(id, j); else G.data.delete(id); draw(!j);
  }
  const maps = (q) => `https://www.google.com/maps/search/?api=1&query=${enc(q)}`;
  function fly() {
    const ready = G.from && G.to, alt = [...near(G.from ? G.from.code : '').map((c) => ['from', c]), ...near(G.to ? G.to.code : '').map((c) => ['to', c])];
    return `<div id="gdF">${field('gdO', 'from', G.from)}${field('gdD', 'to', G.to)}<label>leave<input id="gdOut" type="date" value="${G.out}" min="${iso(new Date())}"></label><label>come back<input id="gdBack" type="date" value="${G.back}" min="${G.out}"></label></div>
      <div class="gdN"><button type="button" data-n="-1" aria-label="One fewer">−</button><span>${G.n} ${G.n === 1 ? 'traveler' : 'travelers'}</span><button type="button" data-n="1" aria-label="One more">+</button>${G.back ? '<button type="button" id="gdOne">one way</button>' : ''}</div>
      ${ready ? `<div style="height:8px"></div>${go(tickets(G.from.code, G.to.code, G.out, G.back, G.n))}${alt.length ? `<div class="gdN">Often cheaper: ${alt.map(([w, c]) => `<button type="button" data-alt="${w}:${c}">${w} ${c}</button>`).join('')}</div>` : ''}<p>Each opens with your trip filled in. Prices change by the minute, so compare two. Grounded sells nothing and takes no cut.</p><div class="gdN"><button type="button" id="gdBought">I bought it: add the flight</button></div>` : '<p>Pick the two airports to compare prices.</p>'}`;
  }
  function picks(k) {
    const a = G.to, c = cityOf(a), d = G.data.get(key(a)); let h = k === 'sleep' ? go(beds(c, G.out, G.back || plus(G.out, 3), G.n)) : '';
    if (!d || d === 'wait') { load(k); return h + '<p>Looking up the picks…</p>'; }
    if (d.none || !(d[k] || []).length) return h + go([['Google Maps', `rated by people who went`, maps(`best ${k === 'eat' ? 'restaurants' : k === 'do' ? 'things to do' : 'hotels'} in ${c}`)]]) + '<p>No editors’ picks for this place yet.</p>';
    const L = k === 'eat' ? [...d.eat.slice(0, 12), ...d.drink.slice(0, 4)] : d[k].slice(0, 14);
    return `${h}<ul>${L.map((x) => `<li><a ${out(maps(`${x.name} ${d.city}`))}><b>${esc(x.name)}</b>${x.in || x.price ? `<em>${esc([x.in, x.price].filter(Boolean).join(' · '))}</em>` : ''}${x.note ? `<span>${esc(x.note)}</span>` : ''}</a></li>`).join('')}</ul><p>Picked by <a ${out(d.page)}>Wikivoyage</a>’s editors (CC BY-SA). A tap opens the place in Google Maps, with its ratings and hours.</p>`;
  }
  function hair() {
    const a = G.to, c = cityOf(a), d = G.data.get(key(a) + ':h'), top = go([['Best rated', 'Google Maps', maps(`best haircut in ${c}`)]]); if (!G.data.get(key(a))) { load('eat'); return top + '<p>Looking for salons…</p>'; } if (G.data.get(key(a)) === 'wait') return top + '<p>Looking for salons…</p>'; if (!d || d === 'wait') { load('hair'); return top + '<p>Looking for salons…</p>'; }
    return `${top}<ul>${(d.hair || []).slice(0, 16).map((x) => `<li><a ${out(maps(`${x.name} ${c}`))}><b>${esc(x.name)}</b><em>${x.who}</em>${x.note ? `<span>${esc(x.note)}</span>` : ''}</a></li>`).join('')}</ul><p>${(d.hair || []).length ? 'Near the middle of town, those with hours and a website first. This list has no ratings: a tap opens the place in Google Maps, where people rate it.' : 'None on the open map near here.'} © <a ${out('https://www.openstreetmap.org/copyright')}>OpenStreetMap</a> contributors.</p>`;
  }
  const meet = () => `<div class="gdC">${FIELDS.map((f) => `<button type="button" data-f="${f}" class="${f === G.field ? 'on' : ''}">${f}</button>`).join('')}</div>${go(meets(G.field, cityOf(G.to), G.to.country, G.to.region))}<p>Public events and groups in ${esc(cityOf(G.to))}, where people in your field already meet. Your field stays on this device.</p>`;
  function draw(failed) {
    for (const b of $('gdTabs').children) { const on = b.dataset.t === G.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    if (G.tab === 'fly') head.innerHTML = '<b>Find a ticket</b>'; else { head.innerHTML = `<label class="row"><span class="ap"><input id="gdCity" aria-label="City" value="${esc(cityOf(G.to))}" placeholder="Which city?" maxlength="40" spellcheck="false" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="apList"></span></label>`; wire($('gdCity'), (a) => { G.to = a; draw(); }); }
    body.innerHTML = G.tab === 'fly' ? fly() : !G.to ? '<p>Type a city above.</p>' : failed ? '<p>The guide did not answer.</p><div class="gdN"><button type="button" id="gdAgain">try again</button></div>' : G.tab === 'hair' ? hair() : G.tab === 'meet' ? meet() : picks(G.tab);
    if (G.tab === 'fly') { wire($('gdO'), (a) => { G.from = a; store.set('grounded.home', a.code); draw(); }); wire($('gdD'), (a) => { G.to = a; draw(); }); $('gdOut').onchange = (e) => { if (!e.target.value) return; G.out = e.target.value; if (G.back && G.back < G.out) G.back = plus(G.out, 4); draw(); }; $('gdBack').onchange = (e) => { G.back = e.target.value; draw(); }; }
  }
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.t) { G.tab = d.t; draw(); body.scrollTop = 0; } else if (d.n) { G.n = Math.max(1, Math.min(9, G.n + +d.n)); draw(); } else if (d.alt) { const [w, c] = d.alt.split(':'), a = apByIata(c); if (a) { G[w] = apObj(a); draw(); } } else if (d.f) { G.field = d.f; store.set('grounded.field', d.f); const y = body.scrollTop; draw(); body.scrollTop = y; }
    else if (b.id === 'gdOne') { G.back = ''; draw(); } else if (b.id === 'gdBought') addFlight(); else if (b.id === 'gdAgain') draw(); });
  return { async show(tab, o = {}) { await loadAirports(); if (!G.from) { const h = apByIata(store.get('grounded.home') || ''); if (h) G.from = apObj(h); } if (o.from) G.from = o.from; if (o.to) G.to = o.to; if (o.date && o.date >= iso(new Date())) { G.out = o.date; G.back = plus(o.date, 3); } if (o.n) G.n = o.n; G.tab = tab || G.tab; draw(); body.scrollTop = 0; }, state: G };
}
