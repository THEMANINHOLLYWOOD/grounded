# world.json for the year page: country outlines (Natural Earth 1:50m, public domain) and US state lines (US Atlas), simplified and
# packed as whole tenths of a degree, each ring a flat list of steps. usage: python3 tools/world/build.py <ne50.geojson> <states.json> > world.json
import json, sys
def dp(P, eps):
    keep = [False] * len(P); keep[0] = keep[-1] = True; st = [(0, len(P) - 1)]
    while st:
        a, b = st.pop(); (ax, ay), (bx, by) = P[a], P[b]; dx, dy = bx - ax, by - ay; L = dx * dx + dy * dy; m = 0; mi = -1
        for i in range(a + 1, b):
            x, y = P[i]; t = 0 if L == 0 else max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / L)); d = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2
            if d > m: m, mi = d, i
        if m > eps * eps: keep[mi] = True; st += [(a, mi), (mi, b)]
    return [p for p, k in zip(P, keep) if k]
def pack(P):
    q = []; 
    for x, y in P:
        p = (round(x * 10), round(y * 10))
        if not q or p != q[-1]: q.append(p)
    out = [q[0][0], q[0][1]]
    for a, b in zip(q, q[1:]): out += [b[0] - a[0], b[1] - a[1]]
    return out, len(q)
g = json.load(open(sys.argv[1])); land = []
for f in g['features']:
    ge = f['geometry']; polys = ge['coordinates'] if ge['type'] == 'MultiPolygon' else [ge['coordinates']]
    for p in polys:
        r = p[0]; area = abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:])) / 2)
        if area < 0.05: continue
        q, n = pack(dp(r, 0.09))
        if n > 3: land.append(q)
t = json.load(open(sys.argv[2])); sc, tr = t['transform']['scale'], t['transform']['translate']; use = {}
def walk(a):
    for x in a:
        if isinstance(x, list): walk(x)
        else: use[x if x >= 0 else ~x] = use.get(x if x >= 0 else ~x, 0) + 1
for ge in t['objects']['states']['geometries']: walk(ge['arcs'])
lines = []
for i, n in use.items():
    if n < 2: continue
    x = y = 0; P = []
    for dx, dy in t['arcs'][i]: x += dx; y += dy; P.append((x * sc[0] + tr[0], y * sc[1] + tr[1]))
    q, n = pack(dp(P, 0.06))
    if n > 1: lines.append(q)
json.dump({'land': land, 'states': lines}, sys.stdout, separators=(',', ':'))
