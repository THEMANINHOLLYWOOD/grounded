#!/usr/bin/env python3
# The events of history for /events (d/history1.json): what Wikidata has a date and a place for, and Wikipedias in many languages write about.
# python3 -I tools/events.py [folder for the answers]   Nothing is written by hand here: title, days, place and kind come from Wikidata (CC0).
import csv, io, json, math, os, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
UA = {'user-agent': 'grounded-viewer (non-commercial)', 'accept': 'text/csv'}; TMP = sys.argv[1] if len(sys.argv) > 1 else '/tmp/history'; os.makedirs(TMP, exist_ok=True)
# kind -> Wikidata classes (each one's label was read before it went in). c conflict, p politics, e economy, s society, t technology, l law, n nature
K = {
 'c': 'Q178561 Q198 Q645883 Q188055 Q8465 Q180684 Q1261499 Q831663 Q2001676 Q467011 Q350604 Q1323212 Q2380335 Q864113 Q1827102 Q21994376 Q1006311 Q891854 Q2223653 Q3199915 Q750215 Q18493502 Q217327 Q3882219 Q1371150 Q2252077 Q273976 Q41397',
 'p': 'Q10931 Q45382 Q131569 Q625298 Q6934728 Q43109 Q1072326 Q107706 Q124757 Q273120 Q175331 Q15631336 Q686984 Q124734',
 'e': 'Q290178 Q176494 Q1020018 Q114380 Q49776 Q806663', 's': 'Q168247 Q44512 Q12184 Q3241045 Q1516910 Q172754',
 't': 'Q5916 Q752783 Q2133344 Q210112 Q3058675 Q744913', 'l': 'Q8016240 Q2334719', 'n': 'Q7944 Q8065 Q3839081 Q7692360 Q168983 Q8068 Q8070 Q121742 Q169950 Q7935 Q8092 Q79602',
}
WHERE = {'a': '?e wdt:P625 ?c.', 'b': '?e wdt:P276 ?w. ?w wdt:P625 ?c. FILTER NOT EXISTS { ?e wdt:P625 ?own }', 'c': '?e wdt:P1427 ?w. ?w wdt:P625 ?c.', 'd': '?e wdt:P17 ?w. ?w wdt:P625 ?c. FILTER NOT EXISTS { ?e wdt:P625 ?own } FILTER NOT EXISTS { ?e wdt:P276 ?own2 }'} # its own place, where it happened, where it took off, its country
# cases people still argue about: the article, the article of the place it stands at, the day. What it says there is the encyclopedia's
CASES = """John F. Kennedy assassination conspiracy theories|Dealey Plaza|1963-11-22
9/11 conspiracy theories|World Trade Center (1973–2001)|2001-09-11
Moon landing conspiracy theories|Kennedy Space Center Launch Complex 39|1969-07-16
Roswell incident|Roswell, New Mexico|1947-07-08
Area 51|Area 51|1955-04-12
MKUltra|George Bush Center for Intelligence|1953-04-13
Operation Northwoods|The Pentagon|1962-03-13
Watergate scandal|Watergate complex|1972-06-17
Philadelphia Experiment|Philadelphia Naval Shipyard|1943-10-28
Dyatlov Pass incident|Dyatlov Pass incident|1959-02-01
Martin Luther King Jr. assassination conspiracy theories|National Civil Rights Museum|1968-04-04
Death of Diana, Princess of Wales, conspiracy theories|Pont de l'Alma|1997-08-31
TWA Flight 800 conspiracy theories|East Moriches, New York|1996-07-17
Malaysia Airlines Flight 370 disappearance theories|Kuala Lumpur International Airport|2014-03-08
Oklahoma City bombing conspiracy theories|Oklahoma City National Memorial|1995-04-19
Gulf of Tonkin incident|Gulf of Tonkin|1964-08-02
Phoenix Lights|Phoenix, Arizona|1997-03-13
Rendlesham Forest incident|Rendlesham Forest|1980-12-26
Reichstag fire|Reichstag building|1933-02-27
COVID-19 lab leak theory|Wuhan Institute of Virology|2019-12-31
Iran–Contra affair|White House|1986-11-03
Tuskegee Syphilis Study|Tuskegee University|1932-10-01
D. B. Cooper|Portland International Airport|1971-11-24
Havana syndrome|Embassy of the United States, Havana|2016-11-01
Tunguska event|Tunguska event|1908-06-30
Bermuda Triangle|Bermuda Triangle|1950-09-17"""
# ... and what everybody looks for that has no place or day of its own there
MORE = """World War II|Westerplatte|1939-09-01|c
World War I|Sarajevo|1914-07-28|c
Cuban Missile Crisis|San Cristóbal, Cuba|1962-10-16|c
Apollo 11|Kennedy Space Center Launch Complex 39|1969-07-16|t
Chernobyl disaster|Chernobyl Nuclear Power Plant|1986-04-26|t
Fall of the Berlin Wall|Bornholmer Straße border crossing|1989-11-09|p
Sinking of the Titanic|Wreck of the Titanic|1912-04-14|t
Assassination of John F. Kennedy|Dealey Plaza|1963-11-22|c
Atomic bombings of Hiroshima and Nagasaki|Hiroshima|1945-08-06|c
Fukushima nuclear accident|Fukushima Daiichi Nuclear Power Plant|2011-03-11|t
Dissolution of the Soviet Union|Moscow Kremlin|1991-12-26|p
2007–2008 financial crisis|New York Stock Exchange Building|2008-09-15|e
Rwandan genocide|Kigali|1994-04-07|c"""
def ask(name, types, how):
    path = f'{TMP}/{name}.csv'
    if os.path.exists(path) and os.path.getsize(path) > 60: return open(path, encoding='utf8').read()
    q = f"""SELECT ?e (SAMPLE(?l) AS ?label) (MIN(?d0) AS ?d) (MAX(?e0) AS ?end) (SAMPLE(?c) AS ?at) (MAX(?n0) AS ?n) (SAMPLE(?a) AS ?page) WHERE {{ VALUES ?t {{ {' '.join('wd:' + t for t in types)} }} ?e wdt:P31 ?t; wikibase:sitelinks ?n0. FILTER(?n0 >= {8 if how == 'a' else 12}) {WHERE[how]}
 OPTIONAL {{ ?e wdt:P585 ?x }} OPTIONAL {{ ?e wdt:P580 ?y }} OPTIONAL {{ ?e wdt:P582 ?e0 }} BIND(COALESCE(?y, ?x) AS ?d0) FILTER(BOUND(?d0)) ?a schema:about ?e; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?l }} GROUP BY ?e"""
    for k in range(3):
        try:
            r = urllib.request.urlopen(urllib.request.Request('https://query.wikidata.org/sparql', data=urllib.parse.urlencode({'query': q}).encode(), headers=UA), timeout=58).read().decode('utf8')
            open(path, 'w', encoding='utf8').write(r); return r
        except Exception as e: print(name, 'try', k + 1, e, file=sys.stderr); time.sleep(4 * (k + 1))
    return ''
JOBS = []
for k, v in K.items():
    T = [t for t in v.split() if re.fullmatch(r'Q\d+', t)]
    for i in range(0, len(T), 7):
        for how in 'ab' + ('c' if k == 't' else 'd' if k in 'es' else ''): JOBS.append((k, f'{k}{i}{how}', T[i:i + 7], how))
with ThreadPoolExecutor(4) as X: GOT = list(X.map(lambda j: (j[0], j[1], ask(*j[1:])), JOBS))
def day(s):
    m = re.match(r'(-?)(\d+)-(\d\d)-(\d\d)', s or ''); return (m[1] + str(int(m[2])).zfill(4) + '-' + m[3] + '-' + m[4]) if m else ''
E, bad = {}, []
for k, name, text in GOT:
    if not text: bad.append(name); continue
    for r in csv.DictReader(io.StringIO(text)):
        m = re.match(r'Point\((-?[\d.]+) (-?[\d.]+)\)', r['at'] or ''); d = day(r['d'])
        if not m or not d or d.startswith('-') and int(d[1:5]) > 3000: continue
        q = r['e'].rsplit('/', 1)[1]
        if q in E: continue
        e = day(r['end']); E[q] = [r['label'], k, d, e if e > d else '', round(float(m[2]), 3), round(float(m[1]), 3), int(r['n'])]
def wiki(titles):
    u = 'https://en.wikipedia.org/w/api.php?' + urllib.parse.urlencode({'action': 'query', 'prop': 'coordinates', 'redirects': 1, 'format': 'json', 'formatversion': 2, 'colimit': 'max', 'titles': '|'.join(titles)})
    j = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'user-agent': UA['user-agent']}), timeout=30))['query']; to = {r['from']: r['to'] for r in j.get('normalized', []) + j.get('redirects', [])}; P = {p['title']: p for p in j['pages']}
    def find(t):
        for _ in range(3): t = to.get(t, t)
        return P.get(t)
    return find
C = [l.split('|') + ['q'] for l in CASES.split('\n')] + [l.split('|') for l in MORE.split('\n')]; places, pages = wiki(sorted({c[1] for c in C})), wiki([c[0] for c in C]); had = {v[0]: q for q, v in E.items()}
for t, w, d, k in C:
    a, p = pages(t), places(w)
    if not a or a.get('missing') or not p or not p.get('coordinates'): print('no such case or place:', t, '|', w, bool(a and not a.get('missing')), bool(p and p.get('coordinates')), file=sys.stderr); continue
    if a['title'] in had: E[had[a['title']]][1] = k; continue
    E['case:' + t] = [a['title'], k, d, '', round(p['coordinates'][0]['lat'], 3), round(p['coordinates'][0]['lon'], 3), 40 if k == 'q' else 150]
L = sorted(E.values(), key=lambda x: -x[6])
json.dump({'v': 1, 'note': 'title on the English Wikipedia, kind, first day, last day, lat, lon, languages that write about it; Wikidata, CC0', 'e': L}, open(f'{TMP}/history1.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(len(L), dict(Counter(x[1] for x in L)), 'missing parts:', bad, 'bytes', os.path.getsize(f'{TMP}/history1.json')); print([x[0] for x in L[:25]])
