// Live statistics from the sky on screen: the fastest, the highest, the biggest, who carries the most people, and so on.
// liveStats(list, ctx) -> [{ id, title, value, sub, hex, ap, est, note, top: [{ hex, label, value }] }] in a fixed order.
// A stat whose data is missing is left out. Anything marked est is an estimate and says how it was made in note.
//   list: live aircraft { hex, cs, type, alt, gs, trk, lat, lon, br, sq, r, year, ws, wd, oat, mach, goneT }
//   ctx:  { cab (d/k1/cabins.json), names, typeNames, where(lat, lon), apTraffic, longest, fmtCode(cs), now }

const CARGO = new Set(['FDX', 'UPS', 'GTI', 'ABX', 'ATN', 'CKS']);
const CREW_ONLY = new Set(['freighter', 'bizjet', 'piston']); // no airline cabin to estimate: only the pilots are counted
const SQUAWK = { 7500: 'unlawful interference', 7700: 'general emergency', 7600: 'radio failure' };
const SQ_ORDER = ['7500', '7700', '7600'];
const WIND_FROM = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const NOTE_PEOPLE = "estimate: seats × the airline's average load";

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const n0 = (v) => Math.round(v).toLocaleString('en-US');
const minus = (v) => (v < 0 ? '−' + n0(-v) : n0(v));
const feet = (m) => Math.round(m * 3.28084);
const lbs = (kg) => Math.round((kg * 2.20462) / 1000) * 1000;
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const join = (...p) => p.filter((x) => x != null && x !== '').join(' · ');
const round = (v) => (v >= 100000 ? Math.round(v / 1000) * 1000 : v >= 10000 ? Math.round(v / 100) * 100 : v >= 1000 ? Math.round(v / 10) * 10 : Math.round(v));

export function liveStats(list, ctx) {
  ctx = ctx || {};
  const cab = ctx.cab || {}, types = cab.types || {}, alias = cab.alias || {}, configs = cab.configs || {}, load = cab.load || {}, airlines = cab.airlines || {};
  const names = ctx.names || {}, typeNames = ctx.typeNames || {};
  const L = (Array.isArray(list) ? list : []).filter((a) => a && typeof a === 'object' && !a.goneT);
  if (!L.length) return [];
  const csOf = (a) => String(a.cs || '').trim().toUpperCase();
  const split = (cs) => /^([A-Z]{3})(\d{1,4}[A-Z]{0,2})$/.exec(cs); // an airline callsign: three letters and a flight number
  const alOf = (a) => { const m = split(csOf(a)); return m ? m[1] : ''; };
  const fmtCode = (cs) => {
    cs = String(cs || '').trim().toUpperCase(); if (!cs) return '';
    if (typeof ctx.fmtCode === 'function') { try { const s = ctx.fmtCode(cs); if (s) return String(s); } catch (e) { /* fall through to the plain form */ } }
    const m = split(cs); if (!m) return cs; const ia = airlines[m[1]] && airlines[m[1]].iata; return `${ia || m[1]} ${m[2]}`;
  };
  const label = (a) => fmtCode(a.cs) || String(a.r || '').trim() || String(a.hex || '').toUpperCase() || 'Unknown aircraft';
  const typeKey = (t) => { t = String(t || '').trim().toUpperCase(); return types[t] ? t : types[alias[t]] ? alias[t] : ''; };
  const typeInfo = (t) => types[typeKey(t)] || null;
  const typeName = (t) => { const k = String(t || '').trim().toUpperCase(); return k ? typeNames[k] || (typeInfo(k) && typeInfo(k).name) || k : ''; };
  const alName = (ic) => names[ic] || (airlines[ic] && airlines[ic].name) || ic;
  const where = (a) => { if (typeof ctx.where !== 'function' || num(a.lat) == null || num(a.lon) == null) return ''; try { return String(ctx.where(a.lat, a.lon) || ''); } catch (e) { return ''; } };
  const who = (a) => join(label(a), typeName(a.type));
  const stat = (id, title, value, sub, more) => ({ id, title, value, sub, hex: null, ap: null, est: false, note: '', top: [], ...more });
  // the n largest by key, the earlier one first on a tie; one pass, so a full sky costs little
  const best = (arr, key, n = 5) => {
    const top = [], keys = [];
    for (const x of arr) { const k = key(x); if (top.length === n && !(k > keys[n - 1])) continue; let i = top.length; while (i > 0 && k > keys[i - 1]) i--; top.splice(i, 0, x); keys.splice(i, 0, k); if (top.length > n) { top.pop(); keys.pop(); } }
    return top;
  };
  const out = [];

  // ---- how many people are probably aboard: seats for this airline and type, times how full that airline flies
  const cargo = (ic) => CARGO.has(ic) || !!(airlines[ic] && airlines[ic].cargo);
  const loadOf = (ic) => (load[ic] && num(load[ic].pct) != null ? load[ic].pct : load['*'] && num(load['*'].pct) != null ? load['*'].pct : null);
  const aboard = (a) => {
    const ti = typeInfo(a.type); if (!ti) return null;
    const ic = alOf(a), crew = num(ti.pilots) || 2;
    if (!ic || cargo(ic) || CREW_ONLY.has(ti.body)) return { n: crew, pax: false };
    const tk = typeKey(a.type), cfg = configs[ic + ':' + tk] || configs[ic + ':' + String(a.type || '').trim().toUpperCase()];
    const seats = cfg && cfg[0] && num(cfg[0].seats) != null ? cfg[0].seats : num(ti.typical_seats), lf = loadOf(ic);
    if (!seats || lf == null) return { n: crew, pax: false };
    return { n: Math.round((seats * lf) / 100), pax: true, seats, lf };
  };

  // ---- anything squawking an emergency code
  const em = L.filter((a) => SQUAWK[String(a.sq || '').trim()]).sort((p, q) => SQ_ORDER.indexOf(String(p.sq).trim()) - SQ_ORDER.indexOf(String(q.sq).trim()));
  if (em.length) {
    const a = em[0], code = String(a.sq).trim(), say = `squawking ${code} (${SQUAWK[code]})`;
    out.push(stat('emergency', 'Emergency squawk', em.length === 1 ? label(a) : `${em.length} aircraft`, em.length === 1 ? join(say, typeName(a.type), where(a)) : join(`${label(a)} ${say}`, `and ${em.length - 1} more`),
      { hex: a.hex || null, top: em.slice(0, 5).map((x) => ({ hex: x.hex || null, label: label(x), value: String(x.sq).trim() })) }));
  }

  // ---- how many are up, and roughly how many people that is
  const paxed = []; // the aircraft with a passenger estimate, for "most people aboard" below
  {
    let people = 0, counted = 0; for (const a of L) { const p = aboard(a); if (p) { people += p.n; counted++; if (p.pax) paxed.push({ a, p }); } }
    const unknown = L.length - counted, some = counted > 0 && people > 0;
    out.push(stat('total', 'In the air right now', `${n0(L.length)} aircraft`, some ? `about ${n0(round(people))} people aboard` : 'aircraft on screen right now',
      { est: some, note: some ? NOTE_PEOPLE + (unknown ? `; ${n0(unknown)} aircraft of unknown type not counted` : '') : '' }));
  }

  // ---- fastest over the ground (only above 10,000 ft, where the speed is the jet stream's doing and not a glitch on the runway)
  {
    const c = L.filter((a) => num(a.gs) != null && a.gs > 0 && a.gs < 1200 && num(a.alt) != null && a.alt > 10000);
    if (c.length) { const t = best(c, (a) => a.gs), a = t[0], mph = (k) => `${n0(k * 1.15078)} mph`;
      out.push(stat('fastest', 'Fastest right now', mph(a.gs), join(who(a), `${n0(a.gs)} kt`, where(a)), { hex: a.hex || null, top: t.map((x) => ({ hex: x.hex || null, label: label(x), value: mph(x.gs) })) })); }
  }
  // ---- highest
  {
    const c = L.filter((a) => num(a.alt) != null && a.alt > 0 && a.alt < 100000);
    if (c.length) { const t = best(c, (a) => a.alt), a = t[0], ft = (v) => `${n0(v)} ft`;
      out.push(stat('highest', 'Highest right now', ft(a.alt), join(who(a), where(a)), { hex: a.hex || null, top: t.map((x) => ({ hex: x.hex || null, label: label(x), value: ft(x.alt) })) })); }
  }
  // ---- biggest: by the type's maximum takeoff weight, one row for each type
  {
    const byType = new Map();
    for (const a of L) { const k = typeKey(a.type), ti = types[k]; if (!ti || num(ti.mtow_kg) == null) continue; const e = byType.get(k); if (e) e.n++; else byType.set(k, { k, ti, a, n: 1 }); }
    if (byType.size) { const t = best([...byType.values()], (e) => e.ti.mtow_kg), e = t[0], ti = e.ti, p = aboard(e.a), seats = p && p.pax ? p.seats : cargo(alOf(e.a)) || ti.typical_seats === 0 ? 0 : num(ti.typical_seats);
      out.push(stat('biggest', 'Biggest in the air', cut(ti.name || e.k, 24), join(label(e.a), num(ti.wingspan_m) != null ? `${feet(ti.wingspan_m)} ft wingspan` : '', seats ? `${n0(seats)} seats` : seats === 0 ? 'flying as a freighter' : '', `${n0(lbs(ti.mtow_kg))} lb at takeoff`),
        { hex: e.a.hex || null, top: t.map((x) => ({ hex: x.a.hex || null, label: x.ti.name || x.k, value: `${n0(lbs(x.ti.mtow_kg))} lb${x.n > 1 ? ` · ${n0(x.n)} flying` : ''}` })) })); }
  }
  // ---- most people aboard (estimate)
  {
    if (paxed.length) { const t = best(paxed, (x) => x.p.n), x = t[0];
      out.push(stat('people', 'Most people aboard', `about ${n0(x.p.n)}`, join(who(x.a), `${n0(x.p.seats)} seats, ${Math.round(x.p.lf)}% full on average`),
        { hex: x.a.hex || null, est: true, note: NOTE_PEOPLE, top: t.map((y) => ({ hex: y.a.hex || null, label: label(y.a), value: `about ${n0(y.p.n)}` })) })); }
  }
  // ---- longest in the air (worked out elsewhere, from when each aircraft was first seen)
  {
    const c = (Array.isArray(ctx.longest) ? ctx.longest : []).filter((x) => x && num(x.hours) != null && x.hours > 0), hm = (h) => { const m = Math.round(h * 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };
    if (c.length) { const t = best(c, (x) => x.hours), x = t[0], a = L.find((y) => y.hex && y.hex === x.hex) || { cs: x.cs, hex: x.hex };
      out.push(stat('longest', 'Longest in the air', hm(x.hours), join(label(a.cs ? a : { ...a, cs: x.cs }), typeName(a.type), x.from ? `from ${x.from}` : ''),
        { hex: x.hex || null, top: t.map((y) => ({ hex: y.hex || null, label: fmtCode(y.cs) || String(y.hex || '').toUpperCase(), value: hm(y.hours) })) })); }
  }
  // ---- busiest airport (counted elsewhere)
  {
    const c = (Array.isArray(ctx.apTraffic) ? ctx.apTraffic : []).filter((x) => x && x.code && num(x.n) != null && x.n > 0);
    if (c.length) { const t = best(c, (x) => x.n), x = t[0], fl = (n) => `${n0(n)} flight${n === 1 ? '' : 's'}`;
      out.push(stat('busiest', 'Busiest airport', String(x.code), `${fl(x.n)} right now`, { ap: String(x.code), top: t.map((y) => ({ hex: null, ap: String(y.code), label: String(y.code), value: fl(y.n) })) })); }
  }
  // ---- the airline with the most aircraft up
  {
    const m = new Map(); for (const a of L) { const ic = alOf(a); if (ic) m.set(ic, (m.get(ic) || 0) + 1); }
    if (m.size) { const t = best([...m], (e) => e[1]), [ic, n] = t[0];
      out.push(stat('airline', 'Airline with most planes up', cut(alName(ic), 24), `${n0(n)} aircraft in the air, ${Math.round((n / L.length) * 100)}% of everything flying`, { top: t.map(([k, v]) => ({ hex: null, label: alName(k), value: n0(v) })) })); }
  }
  // ---- the most common type
  {
    const m = new Map(); for (const a of L) { const k = String(a.type || '').trim().toUpperCase(); if (k) m.set(k, (m.get(k) || 0) + 1); }
    if (m.size) { const t = best([...m], (e) => e[1]), [k, n] = t[0];
      out.push(stat('common', 'Most common plane', cut(typeName(k), 24), `${n0(n)} in the air right now, ${Math.round((n / L.length) * 100)}% of everything flying`, { top: t.map(([kk, v]) => ({ hex: null, label: typeName(kk), value: n0(v) })) })); }
  }
  // ---- steepest climb, and the steepest descent beside it
  {
    const c = L.filter((a) => num(a.br) != null && Math.abs(a.br) <= 15000 && a.br !== 0), up = best(c.filter((a) => a.br > 0), (a) => a.br, 3), dn = best(c.filter((a) => a.br < 0), (a) => -a.br, 2);
    const fpm = (v) => `${v > 0 ? '+' : ''}${minus(v)} ft/min`, a = up[0] || dn[0];
    if (a) out.push(stat('climb', up.length ? 'Steepest climb' : 'Steepest descent', fpm(a.br), join(who(a), where(a), up.length && dn.length ? `steepest descent ${fpm(dn[0].br)} (${label(dn[0])})` : ''),
      { hex: a.hex || null, top: [...up, ...dn].map((x) => ({ hex: x.hex || null, label: label(x), value: fpm(x.br) })) }));
  }
  // ---- strongest wind an aircraft is measuring
  {
    const c = L.filter((a) => num(a.ws) != null && a.ws > 0 && a.ws <= 300);
    if (c.length) { const t = best(c, (a) => a.ws), a = t[0], from = num(a.wd) != null ? ` from the ${WIND_FROM[Math.round((((a.wd % 360) + 360) % 360) / 45) % 8]}` : '';
      out.push(stat('wind', 'Strongest wind aloft', `${n0(a.ws)} kt${from}`, join(`measured by ${label(a)}`, num(a.alt) != null ? `at ${n0(a.alt)} ft` : '', where(a)), { hex: a.hex || null, top: t.map((x) => ({ hex: x.hex || null, label: label(x), value: `${n0(x.ws)} kt` })) })); }
  }
  // ---- coldest air outside an aircraft
  {
    const c = L.filter((a) => num(a.oat) != null && a.oat > -100 && a.oat < 60), f = (cel) => `${minus((cel * 9) / 5 + 32)}°F`;
    if (c.length) { const t = best(c, (a) => -a.oat), a = t[0];
      out.push(stat('coldest', 'Coldest air outside', f(a.oat), join(`${minus(a.oat)}°C outside ${label(a)}`, num(a.alt) != null ? `at ${n0(a.alt)} ft` : '', where(a)), { hex: a.hex || null, top: t.map((x) => ({ hex: x.hex || null, label: label(x), value: f(x.oat) })) })); }
  }
  // ---- oldest and newest airframes
  {
    const now = new Date(num(ctx.now) != null ? ctx.now : Date.now()).getUTCFullYear(), c = L.filter((a) => num(a.year) != null && a.year >= 1930 && a.year <= now + 1);
    const age = (y) => { const n = Math.max(0, now - y); return n === 0 ? 'new this year' : `${n} year${n === 1 ? '' : 's'} old`; };
    if (c.length) {
      const o = best(c, (a) => -a.year), n = best(c, (a) => a.year), row = (x) => ({ hex: x.hex || null, label: label(x), value: String(x.year) });
      out.push(stat('oldest', 'Oldest plane flying', `built ${o[0].year}`, join(who(o[0]), age(o[0].year), where(o[0])), { hex: o[0].hex || null, top: o.map(row) }));
      out.push(stat('newest', 'Newest plane flying', `built ${n[0].year}`, join(who(n[0]), age(n[0].year), where(n[0])), { hex: n[0].hex || null, top: n.map(row) }));
    }
  }
  return out;
}
