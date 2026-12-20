#!/usr/bin/env python3
"""Build the topography layer of the Grounded map: relief + hillshade + land-mask rasters in the page's own
projection, and the water / peaks / ranges vectors.  Needs python3 with numpy and Pillow, curl, and node (only for the
projection check).  See README.md next to this file.

  python3 -I tools/terrain/build.py --repo . --out d/k1 --work /tmp/terrain-build all

Stages (run in this order, or `all`): verify, rasters, vectors, checks, previews.
"""
import argparse
import json
import math
import os
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None

# ------------------------------------------------------------------------------------------------------------------
# the page's projection (index.html `placeLL`, api/_flight.js `place`), vectorised
# ------------------------------------------------------------------------------------------------------------------
RAD = math.pi / 180
EARTH_KM = 6371.0
K = 27.7
KM_PER_UNIT = EARTH_KM / K
P1, P2, P0, L0 = 29.5 * RAD, 45.5 * RAD, 37.5 * RAD, -96 * RAD
N_ = (math.sin(P1) + math.sin(P2)) / 2
C_ = math.cos(P1) ** 2 + 2 * N_ * math.sin(P1)
RHO0 = math.sqrt(C_ - 2 * N_ * math.sin(P0)) / N_
C0 = (39.5, -97.5)
R0 = 0.44
TURN = 0.3
SC, CC = math.sin(C0[0] * RAD), math.cos(C0[0] * RAD)


def albers(lat, lon):
    rho = np.sqrt(np.maximum(0.0, C_ - 2 * N_ * np.sin(lat * RAD))) / N_
    th = N_ * (lon * RAD - L0)
    return K * rho * np.sin(th), K * (RHO0 - rho * np.cos(th))


def place(lat, lon):
    """(lat, lon) in degrees -> map units (x east, y north). Works on arrays."""
    lat = np.asarray(lat, dtype=np.float64)
    lon = np.asarray(lon, dtype=np.float64)
    shape = np.broadcast(lat, lon).shape
    lat = np.broadcast_to(lat, shape).ravel()
    lon = np.broadcast_to(lon, shape).ravel()
    sp, cp = np.sin(lat * RAD), np.cos(lat * RAD)
    dl = (lon - C0[1]) * RAD
    d = np.arccos(np.clip(SC * sp + CC * cp * np.cos(dl), -1.0, 1.0))
    x, y = albers(lat, lon)
    o = d > R0
    if o.any():
        sp, cp, dl, d, lo = sp[o], cp[o], dl[o], d[o], lon[o]
        b = np.arctan2(np.sin(dl) * cp, CC * sp - SC * cp * np.cos(dl))
        sq = SC * math.cos(R0) + CC * math.sin(R0) * np.cos(b)
        qlat = np.arcsin(sq)
        qlon = C0[1] * RAD + np.arctan2(np.sin(b) * math.sin(R0) * CC, math.cos(R0) - SC * sq)
        cq = np.cos(qlat)
        dq = lo * RAD - qlon
        a = np.arctan2(np.sin(dq) * cp, cq * sp - sq * cp * np.cos(dq))
        lean = N_ * (qlon - L0)
        e = d - R0
        t = np.clip(e / TURN, 0.0, 1.0)
        r = a - lean * (1 - t * t * (3 - 2 * t))
        qx, qy = albers(qlat / RAD, qlon / RAD)
        x[o] = qx + K * e * np.sin(r)
        y[o] = qy + K * e * np.cos(r)
    return x.reshape(shape), y.reshape(shape)


def unproject_albers(x, y):
    xs, ys = x / K, y / K
    rho = np.hypot(xs, RHO0 - ys)
    th = np.arctan2(xs, RHO0 - ys)
    return np.arcsin(np.clip((C_ - (rho * N_) ** 2) / (2 * N_), -1.0, 1.0)) / RAD, -96 + th / N_ / RAD


def unplace(x, y, tol=1e-9, iters=60, wrap=True):
    """Map units -> (lat, lon) degrees: the page's `unplaceXY` (Newton from the Albers answer), vectorised.
    Returns (lat, lon, worst residual in map units)."""
    x = np.asarray(x, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64)
    shape = x.shape
    x, y = x.ravel(), y.ravel()
    la, lo = unproject_albers(x, y)
    la = np.clip(la, -60.0, 85.0)
    act = np.arange(x.size)
    h = 1e-3
    worst = 0.0
    for it in range(iters + 1):
        a, o = la[act], lo[act]
        px, py = place(a, o)
        ex, ey = x[act] - px, y[act] - py
        err = np.hypot(ex, ey)
        bad = err >= tol
        if it == iters or not bad.any():
            worst = float(err.max()) if err.size else 0.0
            break
        act, a, o, px, py, ex, ey = act[bad], a[bad], o[bad], px[bad], py[bad], ex[bad], ey[bad]
        ax, ay = place(a + h, o)
        bx, by = place(a, o + h)
        j11, j21, j12, j22 = (ax - px) / h, (ay - py) / h, (bx - px) / h, (by - py) / h
        det = j11 * j22 - j12 * j21
        det = np.where(det == 0, 1e-30, det)
        dla = (ex * j22 - ey * j12) / det
        dlo = (ey * j11 - ex * j21) / det
        m = np.maximum(np.maximum(np.abs(dla), np.abs(dlo)) / 8, 1.0)
        la[act] = np.clip(a + dla / m, -80.0, 89.0)
        lo[act] = o + dlo / m
    if wrap:
        lo = np.where(lo < -180, lo + 360, np.where(lo > 180, lo - 360, lo))
    return la.reshape(shape), lo.reshape(shape), worst


# ------------------------------------------------------------------------------------------------------------------
# the page's map outline
# ------------------------------------------------------------------------------------------------------------------
def load_map(repo):
    for line in open(os.path.join(repo, 'index.html'), encoding='utf8'):
        if line.startswith('const MAP = '):
            return json.JSONDecoder().raw_decode(line[line.index('{'):])[0]
    raise SystemExit('const MAP not found in index.html')


def ring_region(r):
    a = np.asarray(r, dtype=np.float64).reshape(-1, 2)
    cx, cy = a[:, 0].mean(), a[:, 1].mean()
    if cx < -20 and cy < 0:
        return 'hi'
    if cx < -8.5 and cy > 8:
        return 'ak'
    return '48'


class Outline:
    """The US land outline (MAP.rings): point-in-polygon, distance and nearest boundary point, vectorised."""

    def __init__(self, rings):
        self.rings = [np.asarray(r, dtype=np.float64).reshape(-1, 2) for r in rings]
        self.region = [ring_region(r) for r in rings]
        A = np.concatenate(self.rings)
        B = np.concatenate([np.roll(r, -1, axis=0) for r in self.rings])
        self.ax, self.ay, self.bx, self.by = A[:, 0], A[:, 1], B[:, 0], B[:, 1]
        self.ring_of_seg = np.concatenate([np.full(len(r), i) for i, r in enumerate(self.rings)])
        self.bbox = (A[:, 0].min(), A[:, 0].max(), A[:, 1].min(), A[:, 1].max())

    def inside(self, px, py, chunk=4000):
        px = np.asarray(px, dtype=np.float64).ravel()
        py = np.asarray(py, dtype=np.float64).ravel()
        out = np.zeros(px.size, dtype=bool)
        x0, x1, y0, y1 = self.bbox
        cand = np.nonzero((px >= x0) & (px <= x1) & (py >= y0) & (py <= y1))[0]
        dy = self.by - self.ay
        dy = np.where(dy == 0, 1e-300, dy)
        for s in range(0, cand.size, chunk):
            i = cand[s:s + chunk]
            X, Y = px[i][:, None], py[i][:, None]
            cr = ((self.ay > Y) != (self.by > Y)) & (X < (self.bx - self.ax) * (Y - self.ay) / dy + self.ax)
            out[i] = cr.sum(axis=1) % 2 == 1
        return out

    def nearest(self, px, py, chunk=4000):
        """distance to the boundary and the nearest boundary point"""
        px = np.asarray(px, dtype=np.float64).ravel()
        py = np.asarray(py, dtype=np.float64).ravel()
        dist = np.empty(px.size)
        nx = np.empty(px.size)
        ny = np.empty(px.size)
        ex, ey = self.bx - self.ax, self.by - self.ay
        l2 = np.maximum(ex * ex + ey * ey, 1e-30)
        for s in range(0, px.size, chunk):
            X, Y = px[s:s + chunk][:, None], py[s:s + chunk][:, None]
            t = np.clip(((X - self.ax) * ex + (Y - self.ay) * ey) / l2, 0.0, 1.0)
            qx, qy = self.ax + t * ex, self.ay + t * ey
            d2 = (X - qx) ** 2 + (Y - qy) ** 2
            k = d2.argmin(axis=1)
            r = np.arange(k.size)
            dist[s:s + chunk] = np.sqrt(d2[r, k])
            nx[s:s + chunk] = qx[r, k]
            ny[s:s + chunk] = qy[r, k]
        return dist, nx, ny


def region_rects(outline, margin=0.3):
    rects = {'48': (-11.2, 10.2, -7.7, 7.3)}
    for name in ('ak', 'hi'):
        a = np.concatenate([r for r, g in zip(outline.rings, outline.region) if g == name])
        rects[name] = (round(a[:, 0].min() - margin, 3), round(a[:, 0].max() + margin, 3),
                       round(a[:, 1].min() - margin, 3), round(a[:, 1].max() + margin, 3))
    return rects


# ------------------------------------------------------------------------------------------------------------------
# elevation tiles (AWS Terrain Tiles, terrarium encoding)
# ------------------------------------------------------------------------------------------------------------------
TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'


def merc_px(lat, lon, z):
    n = 256.0 * (1 << z)
    lat = np.clip(lat, -85.0, 85.0)
    return (lon + 180.0) / 360.0 * n, (1 - np.arcsinh(np.tan(lat * RAD)) / math.pi) / 2 * n


def fetch_tiles(cache, z, tiles, jobs=4, log=print):
    n = 1 << z
    todo = [(x, y) for (x, y) in sorted(tiles) if not os.path.exists(os.path.join(cache, str(z), str(x % n), f'{y}.png'))]
    if not todo:
        return
    log(f'  downloading {len(todo)} tiles at zoom {z} ({jobs} at a time)')

    def one(t):
        x, y = t
        d = os.path.join(cache, str(z), str(x % n))
        os.makedirs(d, exist_ok=True)
        dst = os.path.join(d, f'{y}.png')
        tmp = dst + f'.part{os.getpid()}'
        url = TILE_URL.format(z=z, x=x % n, y=y)
        for attempt in range(6):
            r = subprocess.run(['curl', '-sS', '--fail', '--max-time', '90', '-A', 'terrain-build/1.0 (curl)', '-o', tmp, url],
                               capture_output=True, text=True)
            if r.returncode == 0:
                try:
                    with Image.open(tmp) as im:
                        ok = im.size == (256, 256)
                        im.load()
                except Exception:
                    ok = False
                if ok:
                    os.replace(tmp, dst)
                    return None
            time.sleep(1.5 * (attempt + 1))
        if os.path.exists(tmp):
            os.remove(tmp)
        return f'{url}: {r.stderr.strip()}'

    with ThreadPoolExecutor(jobs) as ex:
        errs = [e for e in ex.map(one, todo) if e]
    if errs:
        raise SystemExit('tile downloads failed:\n' + '\n'.join(errs[:10]))


class Mosaic:
    """A block of web-mercator elevation tiles as one float32 array (metres, raw: sea floor is negative)."""

    def __init__(self, cache, z, tiles):
        self.z = z
        n = 1 << z
        xs = [t[0] for t in tiles]
        ys = [t[1] for t in tiles]
        self.X0, self.Y0 = min(xs), min(ys)
        w, h = (max(xs) - self.X0 + 1) * 256, (max(ys) - self.Y0 + 1) * 256
        self.arr = np.full((h, w), np.nan, dtype=np.float32)
        for (x, y) in tiles:
            with Image.open(os.path.join(cache, str(z), str(x % n), f'{y}.png')) as im:
                a = np.asarray(im.convert('RGB'), dtype=np.float32)
            e = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
            self.arr[(y - self.Y0) * 256:(y - self.Y0 + 1) * 256, (x - self.X0) * 256:(x - self.X0 + 1) * 256] = e
        self.wrap = self.X0 < 0

    def uv(self, lat, lon):
        if self.wrap:
            lon = np.where(lon > 0, lon - 360.0, lon)
        u, v = merc_px(lat, lon, self.z)
        return u - self.X0 * 256 - 0.5, v - self.Y0 * 256 - 0.5

    def sample(self, lat, lon):
        """bilinear sample (pixel centres at half-integers of the mercator pixel grid)"""
        u, v = self.uv(lat, lon)
        h, w = self.arr.shape
        if u.min() < 0 or v.min() < 0 or u.max() > w - 1 or v.max() > h - 1:
            raise SystemExit('sample outside the tile mosaic')
        j = np.minimum(np.floor(u).astype(np.int32), w - 2)
        i = np.minimum(np.floor(v).astype(np.int32), h - 2)
        fu = (u - j).astype(np.float32)
        fv = (v - i).astype(np.float32)
        A = self.arr
        top = A[i, j] * (1 - fu) + A[i, j + 1] * fu
        bot = A[i + 1, j] * (1 - fu) + A[i + 1, j + 1] * fu
        out = top * (1 - fv) + bot * fv
        if np.isnan(out).any():
            raise SystemExit('sample hit a tile that was not downloaded')
        return out


def tiles_for(rect, z, step=0.02, wrap=False):
    """every tile a bilinear sample anywhere in the map rectangle can touch"""
    x0, x1, y0, y1 = rect
    xs = np.append(np.arange(x0, x1, step), x1)
    ys = np.append(np.arange(y0, y1, step), y1)
    X, Y = np.meshgrid(xs, ys)
    lat, lon, worst = unplace(X, Y)
    assert worst < 1e-8, worst
    if wrap:
        lon = np.where(lon > 0, lon - 360.0, lon)
    u, v = merc_px(lat, lon, z)
    t = set()
    for du in (-2.5, 2.5):
        for dv in (-2.5, 2.5):
            tx = np.floor((u + du) / 256).astype(np.int64)
            ty = np.floor((v + dv) / 256).astype(np.int64)
            t.update(zip(tx.ravel().tolist(), ty.ravel().tolist()))
    return t


# ------------------------------------------------------------------------------------------------------------------
# small numpy image helpers (no scipy on the build machine)
# ------------------------------------------------------------------------------------------------------------------
def box_down(a, f):
    h, w = a.shape
    return a.reshape(h // f, f, w // f, f).mean(axis=(1, 3), dtype=np.float32 if a.dtype != np.float64 else np.float64)


def min_pool(a, f):
    h, w = a.shape
    return a.reshape(h // f, f, w // f, f).min(axis=(1, 3))


def min_filter(a, w):
    r = w // 2
    for axis in (0, 1):
        p = np.pad(a, [(r, r) if k == axis else (0, 0) for k in (0, 1)], mode='edge')
        out = None
        for s in range(w):
            sl = p[s:s + a.shape[0], :] if axis == 0 else p[:, s:s + a.shape[1]]
            out = sl.copy() if out is None else np.minimum(out, sl)
        a = out
    return a


def gauss_blur(a, sigma):
    r = int(math.ceil(3.5 * sigma))
    k = np.exp(-np.arange(-r, r + 1) ** 2 / (2.0 * sigma * sigma))
    k /= k.sum()
    for axis in (0, 1):
        p = np.pad(a, [(r, r) if q == axis else (0, 0) for q in (0, 1)], mode='edge')
        out = np.zeros_like(a, dtype=np.float64)
        for s, kv in enumerate(k):
            out += kv * (p[s:s + a.shape[0], :] if axis == 0 else p[:, s:s + a.shape[1]])
        a = out
    return a


def bilinear_grid(g, u, v):
    """sample grid g at fractional (column u, row v) index arrays"""
    h, w = g.shape
    u = np.clip(u, 0, w - 1.001)
    v = np.clip(v, 0, h - 1.001)
    j = np.floor(u).astype(np.int32)
    i = np.floor(v).astype(np.int32)
    fu, fv = u - j, v - i
    return (g[i, j] * (1 - fu) + g[i, j + 1] * fu) * (1 - fv) + (g[i + 1, j] * (1 - fu) + g[i + 1, j + 1] * fu) * fv


# ------------------------------------------------------------------------------------------------------------------
# rasters
# ------------------------------------------------------------------------------------------------------------------
RELIEF_MAX = 3500.0
MASK_SS = 4          # the land mask is drawn this many times larger and averaged down
FLAT = 180
SUN_AZ, SUN_ALT = 315.0, 45.0


def grid_latlon(rect, W, H, strip=384):
    """lat/lon of the pixel centres of a W x H grid over rect (row 0 = north edge)"""
    x0, x1, y0, y1 = rect
    xs = x0 + (np.arange(W) + 0.5) * (x1 - x0) / W
    ys = y1 - (np.arange(H) + 0.5) * (y1 - y0) / H
    lat = np.empty((H, W))
    lon = np.empty((H, W))
    worst = 0.0
    for r in range(0, H, strip):
        X, Y = np.meshgrid(xs, ys[r:r + strip])
        la, lo, w = unplace(X, Y)
        lat[r:r + strip], lon[r:r + strip] = la, lo
        worst = max(worst, w)
    assert worst < 1e-8, f'inverse projection did not converge ({worst})'
    return lat, lon


def baseline_grid(mos, rect, a, log):
    """The smooth valley-floor surface the relief is measured from.  The elevation is read on a grid of `--coarse` map units
    over the rectangle padded by `--pad`; a window of about `--block-km` slides over it and takes the valley-floor level in
    it (the `--baseline-pct` percentile of the elevation; 0 = the strict minimum), and the result is blurred with a Gaussian
    of `--sigma-km`.  Returns the surface and how to index it: value k sits at map x = gx0 + k * gstep (same for y, going
    south from gy1)."""
    from numpy.lib.stride_tricks import sliding_window_view
    x0, x1, y0, y1 = rect
    bs, pad = a.coarse, a.pad
    X0, Y1 = x0 - pad, y1 + pad
    nc = int(math.ceil((x1 - x0 + 2 * pad) / bs))
    nr = int(math.ceil((y1 - y0 + 2 * pad) / bs))
    prect = (X0, X0 + nc * bs, Y1 - nr * bs, Y1)
    lat, lon = grid_latlon(prect, nc, nr)
    e = np.maximum(mos.sample(lat, lon), 0).astype(np.float32)
    del lat, lon
    n = max(2, int(round(a.block_km / (bs * KM_PER_UNIT))))
    st = max(1, n // 4)
    w = sliding_window_view(e, (n, n))[::st, ::st]
    w = np.ascontiguousarray(w).reshape(w.shape[0], w.shape[1], n * n)
    lo = w.min(axis=2) if a.baseline_pct <= 0 else np.percentile(w, a.baseline_pct, axis=2)
    del w
    base = gauss_blur(lo.astype(np.float64), a.sigma_km / (st * bs * KM_PER_UNIT))
    log(f'  baseline: {nc}x{nr} samples at {bs * KM_PER_UNIT:.1f} km, window {n * bs * KM_PER_UNIT:.0f} km every {st * bs * KM_PER_UNIT:.1f} km, '
        f'{"minimum" if a.baseline_pct <= 0 else "percentile %g" % a.baseline_pct}, sigma {a.sigma_km:.0f} km')
    return base, X0 + n / 2 * bs, Y1 - n / 2 * bs, st * bs


def build_region(name, rect, W, ss, z, outline, a, log=print):
    """Returns dict with float arrays at output resolution: elev (m), relief (m), shade (0..255 float), mask (0..1)."""
    x0, x1, y0, y1 = rect
    H = int(round(W * (y1 - y0) / (x1 - x0)))
    wrap = name == 'ak'
    pad = a.pad
    prect_all = (x0 - pad - 0.05, x1 + pad + 0.05, y0 - pad - 0.05, y1 + pad + 0.05)
    t0 = time.time()
    tiles = tiles_for(prect_all, z, wrap=wrap)
    log(f'[{name}] {W}x{H} px, rect x {x0}..{x1}, y {y0}..{y1}; zoom {z}: {len(tiles)} tiles')
    fetch_tiles(a.tiles, z, tiles, jobs=a.jobs, log=log)
    mos = Mosaic(a.tiles, z, tiles)
    log(f'  mosaic {mos.arr.shape[1]}x{mos.arr.shape[0]} px ({time.time() - t0:.0f}s)')

    # --- elevation and hillshade on the supersampled grid
    Ws, Hs = W * ss, H * ss
    lat, lon = grid_latlon(rect, Ws, Hs)
    E = np.maximum(mos.sample(lat, lon), 0).astype(np.float32)
    # ground size of one supersampled pixel step, east-west and north-south (metres), from the projection itself
    latr = lat * RAD
    coslat = np.cos(latr)
    lonr = np.unwrap(lon * RAD, axis=1) if wrap else lon * RAD
    if wrap:
        lonr = np.unwrap(lonr, axis=0)
    mx = (EARTH_KM * 1000 * np.hypot(np.gradient(latr, axis=1), coslat * np.gradient(lonr, axis=1))).astype(np.float32)
    my = (EARTH_KM * 1000 * np.hypot(np.gradient(latr, axis=0), coslat * np.gradient(lonr, axis=0))).astype(np.float32)
    del lat, lon, latr, lonr, coslat
    ve = np.float32(a.exaggeration)
    zx = np.gradient(E, axis=1) / mx * ve           # rise per metre toward the east
    zy = -np.gradient(E, axis=0) / my * ve          # rise per metre toward the north (row 0 is north)
    del mx, my
    az, alt = SUN_AZ * RAD, SUN_ALT * RAD
    lx, ly, lz = math.sin(az) * math.cos(alt), math.cos(az) * math.cos(alt), math.sin(alt)
    hs = (lz - zx * np.float32(lx) - zy * np.float32(ly)) / np.sqrt(1 + zx * zx + zy * zy)
    del zx, zy
    shade = box_down(FLAT + 255.0 * (hs - np.float32(lz)), ss)
    del hs
    elev = box_down(E, ss)
    del E
    log(f'  elevation + hillshade done ({time.time() - t0:.0f}s); elevation {elev.min():.0f}..{elev.max():.0f} m')

    # --- local relief
    base, gx0, gy1, gstep = baseline_grid(mos, rect, a, log)
    xs = x0 + (np.arange(W) + 0.5) * (x1 - x0) / W
    ys = y1 - (np.arange(H) + 0.5) * (y1 - y0) / H
    U, V = np.meshgrid((xs - gx0) / gstep, (gy1 - ys) / gstep)
    assert U.min() >= 0 and V.min() >= 0 and U.max() <= base.shape[1] - 1 and V.max() <= base.shape[0] - 1
    relief = np.maximum(elev - bilinear_grid(base, U, V), 0)
    del U, V

    # --- land mask from the page's outline, supersampled.  (ImageDraw takes pixel i to span i..i+1, so map units go
    # straight to pixel units; it fills every pixel an edge touches, which fattens the land by about half a supersampled pixel.)
    ms = MASK_SS
    m = Image.new('L', (W * ms, H * ms), 0)
    g = ImageDraw.Draw(m)
    for r in outline.rings:
        if r[:, 0].max() < x0 or r[:, 0].min() > x1 or r[:, 1].max() < y0 or r[:, 1].min() > y1:
            continue
        pts = np.stack([(r[:, 0] - x0) / (x1 - x0) * W * ms, (y1 - r[:, 1]) / (y1 - y0) * H * ms], axis=1)
        g.polygon([tuple(p) for p in pts.tolist()], fill=255)
    mask = box_down(np.asarray(m, dtype=np.uint8), ms).astype(np.float32) / 255.0
    del m
    log(f'  relief + mask done ({time.time() - t0:.0f}s)')
    return {'rect': rect, 'W': W, 'H': H, 'elev': elev.astype(np.float32), 'relief': relief.astype(np.float32),
            'shade': shade.astype(np.float32), 'mask': mask, 'mosaic': mos}


def encode_rgb(reg):
    R = 255.0 * np.sqrt(np.clip(reg['relief'] / RELIEF_MAX, 0, 1))
    G = np.clip(reg['shade'], 0, 255)
    B = reg['mask'] * 255.0
    B = np.rint(B)
    out = B == 0
    R[out] = 0
    G[out] = FLAT
    return np.stack([np.rint(R), np.rint(G), B], axis=2).astype(np.uint8)


def save_jpeg(rgb, path, quality):
    tmp = path + '.tmp'
    Image.fromarray(rgb, 'RGB').save(tmp, 'JPEG', quality=quality, subsampling=0, optimize=True)
    os.replace(tmp, path)


JOBS = (('48', '48', 4096, 2, 'terrain-48.jpg'), ('48-2k', '48', 2048, 4, 'terrain-48-2k.jpg'),
        ('ak', 'ak', 2048, 2, 'terrain-ak.jpg'), ('hi', 'hi', 1024, 2, 'terrain-hi.jpg'))


def stage_rasters(a, log=print):
    outline = Outline(load_map(a.repo)['rings'])
    rects = region_rects(outline)
    zoom = {'48': a.zoom_48, 'ak': a.zoom_ak, 'hi': a.zoom_hi}
    meta = {}
    for job, region, W, ss, fn in JOBS:
        if a.only and job not in a.only:
            continue
        reg = build_region(region, rects[region], W, ss, zoom[region], outline, a, log)
        rgb = encode_rgb(reg)
        path = os.path.join(a.out, fn)
        save_jpeg(rgb, path, a.quality)
        back = np.asarray(Image.open(path).convert('RGB'), dtype=np.float32)
        err = np.abs(back - rgb.astype(np.float32))
        land = rgb[..., 2] == 255
        log(f'  wrote {path}: {os.path.getsize(path)} bytes, {reg["W"]}x{reg["H"]}; JPEG error mean R {err[..., 0].mean():.2f} '
            f'G {err[..., 1].mean():.2f} B {err[..., 2].mean():.2f}, max on full-land pixels R {err[..., 0][land].max():.0f} G {err[..., 1][land].max():.0f}')
        np.savez(os.path.join(a.work, f'region-{job}.npz'), rect=np.array(reg['rect']), elev=reg['elev'], relief=reg['relief'],
                 shade=reg['shade'], mask=reg['mask'])
        meta[job] = {'file': fn, 'rect': reg['rect'], 'w': reg['W'], 'h': reg['H'], 'zoom': zoom[region]}
        del reg, rgb, back, err
    old = {}
    mp = os.path.join(a.work, 'raster-meta.json')
    if os.path.exists(mp):
        old = json.load(open(mp))
    old.update(meta)
    json.dump(old, open(mp, 'w'), indent=1)


# ------------------------------------------------------------------------------------------------------------------
# projection check against the page's own JavaScript
# ------------------------------------------------------------------------------------------------------------------
def stage_verify(a, log=print):
    rng = np.random.default_rng(20261220)
    n = 6000
    lat = rng.uniform(15, 72, n)
    lon = rng.uniform(-180, -60, n)
    # plus the far Aleutians east of the date line and a ring of points right at the edge of the Albers circle
    lat = np.concatenate([lat, rng.uniform(50, 54, 200)])
    lon = np.concatenate([lon, rng.uniform(170, 180, 200)])
    pts = [[float(x), float(y)] for x, y in zip(lat, lon)]
    here = os.path.dirname(os.path.abspath(__file__))
    r = subprocess.run(['node', os.path.join(here, 'place_ref.mjs'), os.path.join(os.path.abspath(a.repo), 'api', '_flight.js')],
                       input=json.dumps(pts), capture_output=True, text=True)
    if r.returncode:
        raise SystemExit('node reference failed: ' + r.stderr)
    ref = np.array(json.loads(r.stdout))
    x, y = place(lat, lon)
    fwd = float(np.max(np.hypot(x - ref[:, 0], y - ref[:, 1])))
    la, lo, worst = unplace(ref[:, 0], ref[:, 1])
    dlo = (lo - lon + 180) % 360 - 180
    inv_deg = float(np.max(np.hypot(la - lat, dlo * np.cos(lat * RAD))))
    x2, y2 = place(la, lo)
    rt = float(np.max(np.hypot(x2 - ref[:, 0], y2 - ref[:, 1])))
    outside = int((np.arccos(np.clip(SC * np.sin(lat * RAD) + CC * np.cos(lat * RAD) * np.cos((lon - C0[1]) * RAD), -1, 1)) > R0).sum())
    res = {'points': len(pts), 'points_beyond_albers_circle': outside, 'forward_max_error_units': fwd,
           'inverse_max_error_deg': inv_deg, 'roundtrip_max_error_units': rt, 'newton_worst_residual_units': worst}
    log('projection check: ' + json.dumps(res))
    json.dump(res, open(os.path.join(a.work, 'verify-projection.json'), 'w'), indent=1)
    if fwd > 1e-6 or rt > 1e-6:
        raise SystemExit('projection port does not match the page')
    return res


# ------------------------------------------------------------------------------------------------------------------
# vectors: water, peaks, ranges (Natural Earth)
# ------------------------------------------------------------------------------------------------------------------
NE_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
NE_FILES = ('ne_10m_rivers_lake_centerlines', 'ne_10m_rivers_north_america', 'ne_10m_lakes', 'ne_10m_lakes_north_america',
            'ne_10m_geography_regions_elevation_points', 'ne_10m_geography_regions_polys')


def ne_load(a, name):
    path = os.path.join(a.ne, name + '.geojson')
    if not os.path.exists(path):
        os.makedirs(a.ne, exist_ok=True)
        r = subprocess.run(['curl', '-sS', '--fail', '--retry', '4', '-o', path + '.part', NE_URL + name + '.geojson'], capture_output=True, text=True)
        if r.returncode:
            raise SystemExit(f'could not download {name}: {r.stderr}')
        os.replace(path + '.part', path)
    return json.load(open(path, encoding='utf8'))['features']


def in_us_box(lon, lat):
    return (lat > 17) & (lat < 73) & ((lon < -64) | (lon > 170))


def dp_simplify(P, tol):
    """Douglas-Peucker on an (n, 2) array; returns the kept points"""
    n = len(P)
    if n < 3:
        return P
    keep = np.zeros(n, dtype=bool)
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        seg = P[j] - P[i]
        L = math.hypot(seg[0], seg[1])
        q = P[i + 1:j] - P[i]
        if L < 1e-12:
            d = np.hypot(q[:, 0], q[:, 1])
        else:
            t = np.clip((q[:, 0] * seg[0] + q[:, 1] * seg[1]) / (L * L), 0, 1)
            d = np.hypot(q[:, 0] - t * seg[0], q[:, 1] - t * seg[1])
        k = int(d.argmax())
        if d[k] > tol:
            keep[i + 1 + k] = True
            stack.append((i, i + 1 + k))
            stack.append((i + 1 + k, j))
    return P[keep]


def dp_ring(P, tol):
    """simplify a closed ring (first point not repeated); keeps at least a triangle"""
    n = len(P)
    if n <= 4:
        return P
    k = int(np.hypot(*(P - P[0]).T).argmax())
    a = dp_simplify(P[:k + 1], tol)
    b = dp_simplify(np.concatenate([P[k:], P[:1]]), tol)
    out = np.concatenate([a[:-1], b[:-1]])
    return out if len(out) >= 3 else P


def flat3(P):
    return [round(float(v), 3) + 0.0 for v in np.asarray(P).ravel()]


def dedupe(P):
    P = np.round(P, 3)
    keep = np.ones(len(P), dtype=bool)
    keep[1:] = np.any(P[1:] != P[:-1], axis=1)
    return P[keep]


def sphere_area_km2(lon, lat):
    lo, la = np.asarray(lon) * RAD, np.asarray(lat) * RAD
    lo2, la2 = np.roll(lo, -1), np.roll(la, -1)
    d = (lo2 - lo + math.pi) % (2 * math.pi) - math.pi
    return abs(float(np.sum(d * (np.sin(la) + np.sin(la2)) / 2))) * EARTH_KM ** 2


def poly_area(P):
    x, y = P[:, 0], P[:, 1]
    return 0.5 * float(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y))


def point_in_poly(px, py, P):
    ax, ay = P[:, 0], P[:, 1]
    bx, by = np.roll(ax, -1), np.roll(ay, -1)
    px = np.atleast_1d(np.asarray(px, dtype=np.float64))[:, None]
    py = np.atleast_1d(np.asarray(py, dtype=np.float64))[:, None]
    dy = np.where(by - ay == 0, 1e-300, by - ay)
    return (((ay > py) != (by > py)) & (px < (bx - ax) * (py - ay) / dy + ax)).sum(axis=1) % 2 == 1


def clip_polygon(S, Cp):
    """Intersection of two simple polygons (Greiner-Hormann). S, Cp: (n, 2) arrays without a repeated end point.
    Returns a list of (m, 2) arrays, or None when the polygons are in a degenerate position (caller falls back)."""
    ns, nc = len(S), len(Cp)
    S2, C2 = np.roll(S, -1, axis=0), np.roll(Cp, -1, axis=0)
    r = (S2 - S)[:, None, :]
    q = (C2 - Cp)[None, :, :]
    d = (Cp[None, :, :] - S[:, None, :])
    den = r[..., 0] * q[..., 1] - r[..., 1] * q[..., 0]
    with np.errstate(divide='ignore', invalid='ignore'):
        t = (d[..., 0] * q[..., 1] - d[..., 1] * q[..., 0]) / den
        u = (d[..., 0] * r[..., 1] - d[..., 1] * r[..., 0]) / den
    hit = (den != 0) & (t > 0) & (t < 1) & (u > 0) & (u < 1)
    eps = 1e-9
    near = (den != 0) & (t > -eps) & (t < 1 + eps) & (u > -eps) & (u < 1 + eps) & ~((t > eps) & (t < 1 - eps) & (u > eps) & (u < 1 - eps))
    if near.any():
        return None
    si, ci = np.nonzero(hit)
    if len(si) == 0:
        return []
    if len(si) % 2:
        return None
    k = len(si)
    pts = S[si] + t[si, ci][:, None] * (S2[si] - S[si])
    # vertex lists with the crossings inserted in order; entries are ('v', index) or ('x', crossing id)
    def build(n, edge, alpha):
        order = np.lexsort((alpha, edge))
        lst, pos, o = [], {}, 0
        for e in range(n):
            lst.append(('v', e))
            while o < k and edge[order[o]] == e:
                pos[int(order[o])] = len(lst)
                lst.append(('x', int(order[o])))
                o += 1
        return lst, pos
    sl, spos = build(ns, si, t[si, ci])
    cl, cpos = build(nc, ci, u[si, ci])
    # entry / exit flags along each list
    def flags(lst, first_inside):
        inside, f = first_inside, {}
        for kind, i in lst:
            if kind == 'x':
                f[i] = not inside       # True: this crossing enters the other polygon
                inside = not inside
        return f
    s_in = bool(point_in_poly(S[0, 0], S[0, 1], Cp)[0])
    c_in = bool(point_in_poly(Cp[0, 0], Cp[0, 1], S)[0])
    sf, cf = flags(sl, s_in), flags(cl, c_in)
    out, seen = [], set()
    for start in range(k):
        if start in seen:
            continue
        poly, cur, on_s, guard = [], start, True, 0
        while True:
            guard += 1
            if guard > 4 * (ns + nc + k):
                return None
            seen.add(cur)
            poly.append(pts[cur])
            lst, pos, f, V = (sl, spos, sf, S) if on_s else (cl, cpos, cf, Cp)
            step = 1 if f[cur] else -1
            i = pos[cur]
            while True:
                i = (i + step) % len(lst)
                kind, idx = lst[i]
                if kind == 'x':
                    cur = idx
                    break
                poly.append(V[idx])
            on_s = not on_s
            if cur == start:
                break
        if len(poly) >= 3:
            out.append(np.array(poly))
    return out


def rivers(a, outline, log):
    eps = a.snap
    items = []
    for fname in NE_FILES[:2]:
        for f in ne_load(a, fname):
            g, p = f['geometry'], f['properties']
            if not g or p.get('featurecla') == 'Canal':
                continue
            sr = float(p.get('scalerank') if p.get('scalerank') is not None else 9)
            w = 4 if sr <= 2 else 3 if sr <= 5 else 2 if sr <= 8 else 1
            lines = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
            for line in lines:
                c = np.asarray(line, dtype=np.float64)[:, :2]
                if len(c) < 2 or not in_us_box(c[:, 0], c[:, 1]).any():
                    continue
                x, y = place(c[:, 1], c[:, 0])
                ins = outline.inside(x, y)
                dist, nx, ny = outline.nearest(x, y)
                near = ~ins & (dist <= eps)
                ok = ins | near
                if not ok.any():
                    continue
                x = np.where(near, nx, x)
                y = np.where(near, ny, y)
                n = len(x)
                i = 0
                while i < n:
                    if not ok[i]:
                        i += 1
                        continue
                    j = i
                    while j + 1 < n and ok[j + 1]:
                        j += 1
                    P = [(x[k], y[k]) for k in range(i, j + 1)]
                    # where the run meets a vertex well outside, add the point where the segment crosses the outline
                    for end, k_in, k_out in ((0, i, i - 1), (1, j, j + 1)):
                        if 0 <= k_out < n and ins[k_in]:
                            pa, pb = np.array([x[k_in], y[k_in]]), np.array([x[k_out], y[k_out]])
                            for _ in range(18):
                                m = (pa + pb) / 2
                                if outline.inside(m[:1], m[1:])[0]:
                                    pa = m
                                else:
                                    pb = m
                            P.insert(0, tuple(pa)) if end == 0 else P.append(tuple(pa))
                    P = dedupe(dp_simplify(np.array(P), a.tolerance))
                    if len(P) >= 2:
                        L = float(np.hypot(*np.diff(P, axis=0).T).sum())
                        nr = near[i:j + 1]
                        foreign = nr.all() and float(dist[i:j + 1].mean()) > 0.008   # runs beside the border, not along it
                        if L >= 0.03 and not foreign:
                            items.append({'n': p.get('name') or '', 'w': w, 'p': P, 'len': L, 'sr': sr, 'src': fname,
                                          'snapped': float(nr.mean()), 'dout': float(dist[i:j + 1][nr].mean()) if nr.any() else 0.0})
                    i = j + 1
    return items


def join_runs(items, tol=0.0015):
    """Natural Earth cuts a river into pieces; put pieces of the same river and width class that meet end to end back together,
    so that dropping short pieces later cannot open a gap in a river."""
    groups = {}
    for it in items:
        groups.setdefault((it['n'], it['w']), []).append(it)
    out = []
    for group in groups.values():
        group = list(group)
        i = 0
        while i < len(group):
            a_ = group[i]
            joined = False
            for j in range(len(group)):
                if j == i:
                    continue
                b = group[j]
                A, Bp = a_['p'], b['p']
                if np.hypot(*(A[-1] - Bp[0])) <= tol:
                    P = np.concatenate([A, Bp[1:]])
                elif np.hypot(*(A[-1] - Bp[-1])) <= tol:
                    P = np.concatenate([A, Bp[::-1][1:]])
                elif np.hypot(*(A[0] - Bp[-1])) <= tol:
                    P = np.concatenate([Bp, A[1:]])
                elif np.hypot(*(A[0] - Bp[0])) <= tol:
                    P = np.concatenate([Bp[::-1], A[1:]])
                else:
                    continue
                a_['p'] = P
                a_['len'] += b['len']
                group.pop(j)
                if j < i:
                    i -= 1
                joined = True
                break
            if not joined:
                i += 1
        out += group
    return out


def lake_rank(km2):
    return 4 if km2 >= 10000 else 3 if km2 >= 1000 else 2 if km2 >= 200 else 1


def lakes(a, outline, log):
    items, off, outside = [], [], []
    stats = {'whole': 0, 'clipped': 0, 'fallback_whole': 0, 'dropped_sliver': 0, 'too_small': 0, 'clip_vs_raster_worst': 0.0}
    seen = []
    ringP = outline.rings
    for fname in NE_FILES[2:4]:
        for f in ne_load(a, fname):
            g, p = f['geometry'], f['properties']
            if not g:
                continue
            polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
            for poly in polys:
                c = np.asarray(poly[0], dtype=np.float64)[:-1, :2]
                if len(c) < 3 or not in_us_box(c[:, 0], c[:, 1]).any():
                    continue
                km2 = sphere_area_km2(c[:, 0], c[:, 1])
                x, y = place(c[:, 1], c[:, 0])
                O = np.stack([x, y], axis=1)
                ins = outline.inside(x, y)
                if not ins.any():
                    dist, _, _ = outline.nearest(x, y)
                    if dist.min() > a.snap:
                        if km2 >= 1000:
                            outside.append({'n': p.get('name') or '', 'a': lake_rank(km2), 'rings': [O], 'km2': km2, 'frac_on_land': 0.0})
                        continue
                cen = O.mean(axis=0)
                key = (round(float(cen[0]), 2), round(float(cen[1]), 2))
                if key in seen:
                    continue
                seen.append(key)
                name = p.get('name') or ''
                holes = []
                for hr in poly[1:]:
                    hc = np.asarray(hr, dtype=np.float64)[:-1, :2]
                    hx, hy = place(hc[:, 1], hc[:, 0])
                    holes.append(np.stack([hx, hy], axis=1))
                rank = lake_rank(km2)
                if ins.all():
                    if km2 < a.min_lake_km2:
                        stats['too_small'] += 1
                        continue
                    items.append({'n': name, 'a': rank, 'rings': [O] + holes, 'km2': km2, 'how': 'whole'})
                    stats['whole'] += 1
                    continue
                # straddles the outline: cut it to the outline
                pieces = None
                rid = sorted({int(outline.ring_of_seg[k]) for k in _rings_touched(outline, O)})
                if rid:
                    pieces = []
                    for ri in rid:
                        got = clip_polygon(O, ringP[ri])
                        if got is None:
                            got = clip_polygon(O + 1.3e-7, ringP[ri])
                        if got is None:
                            pieces = None
                            break
                        pieces += got
                full = abs(poly_area(O))
                if pieces is not None:
                    part = sum(abs(poly_area(q)) for q in pieces)
                    want = _raster_overlap(O, [ringP[ri] for ri in rid])
                    miss = abs(part - want)
                    if max(part, want) < a.lake_sliver * full:
                        # only a sliver of it is on the land (the outline leaves the Great Lakes out as water)
                        stats['dropped_sliver'] += 1
                        off.append({'n': name, 'a': rank, 'rings': [O] + holes, 'km2': km2, 'frac_on_land': part / full})
                        continue
                    if miss > max(0.04 * want, 0.0003):
                        pieces = None            # the cut does not add up: fall back below
                    else:
                        stats['clip_vs_raster_worst'] = max(stats['clip_vs_raster_worst'], round(miss / max(want, 1e-9), 4))
                if pieces is not None:
                    frac = part / full if full else 0
                    for q in pieces:
                        qa = abs(poly_area(q)) * KM_PER_UNIT ** 2
                        if qa < a.min_lake_km2:
                            continue
                        hk = [h for h in holes if point_in_poly(h[0, 0], h[0, 1], q)[0] and outline.inside(h[:, 0], h[:, 1]).all()]
                        items.append({'n': name, 'a': rank, 'rings': [q] + hk, 'km2': km2, 'how': 'clipped', 'frac': frac})
                    stats['clipped'] += 1
                elif outline.inside(cen[:1], cen[1:])[0] and km2 >= a.min_lake_km2:
                    items.append({'n': name, 'a': rank, 'rings': [O] + holes, 'km2': km2, 'how': 'fallback_whole'})
                    stats['fallback_whole'] += 1
    # water joined to a lake that lies off the outline (Georgian Bay to Lake Huron) goes with it
    grew = True
    while grew:
        grew = False
        for cand in list(outside):
            C = cand['rings'][0]
            for o in off:
                if o['km2'] < 1000:
                    continue
                Q = o['rings'][0]
                if C[:, 0].min() > Q[:, 0].max() + 0.03 or C[:, 0].max() < Q[:, 0].min() - 0.03 or \
                        C[:, 1].min() > Q[:, 1].max() + 0.03 or C[:, 1].max() < Q[:, 1].min() - 0.03:
                    continue
                d2 = (C[:, None, 0] - Q[None, :, 0]) ** 2 + (C[:, None, 1] - Q[None, :, 1]) ** 2
                if d2.min() < 0.02 ** 2:
                    off.append(cand)
                    outside.remove(cand)
                    grew = True
                    break
    return items, off, stats


def _raster_overlap(O, rings):
    """area (map units squared) of polygon O inside the given outline rings, by drawing both; a check on clip_polygon"""
    x0, y0 = O.min(axis=0)
    x1, y1 = O.max(axis=0)
    sc = 4000 / max(x1 - x0, y1 - y0, 1e-6)
    w, h = int((x1 - x0) * sc) + 3, int((y1 - y0) * sc) + 3
    A = Image.new('1', (w, h), 0)
    ImageDraw.Draw(A).polygon([((x - x0) * sc + 1, (y - y0) * sc + 1) for x, y in O.tolist()], fill=1)
    Bm = Image.new('1', (w, h), 0)
    g = ImageDraw.Draw(Bm)
    for r in rings:
        g.polygon([((x - x0) * sc + 1, (y - y0) * sc + 1) for x, y in r.tolist()], fill=1)
    return float((np.asarray(A) & np.asarray(Bm)).sum()) / (sc * sc)


def _rings_touched(outline, O):
    """indices of outline segments whose ring crosses polygon O (bounding-box prefilter, then exact)"""
    x0, y0 = O.min(axis=0)
    x1, y1 = O.max(axis=0)
    segs = np.nonzero((np.maximum(outline.ax, outline.bx) >= x0) & (np.minimum(outline.ax, outline.bx) <= x1) &
                      (np.maximum(outline.ay, outline.by) >= y0) & (np.minimum(outline.ay, outline.by) <= y1))[0]
    return segs.tolist()


def stage_vectors(a, log=print):
    MAPD = load_map(a.repo)
    outline = Outline(MAPD['rings'])

    # ---- rivers
    riv = rivers(a, outline, log)
    pieces = len(riv)
    riv = join_runs(riv)
    # ---- lakes
    lk, off, lstats = lakes(a, outline, log)
    for it in lk:
        it['rings'] = [dedupe(dp_ring(r, a.tolerance)) for r in it['rings']]
        it['rings'] = [r for i, r in enumerate(it['rings']) if len(r) >= 3 and (i == 0 or abs(poly_area(r)) * KM_PER_UNIT ** 2 >= 4)]
    for it in off:      # the lakes off the land are extra: the shore and the big islands only
        it['rings'] = [dedupe(dp_ring(r, a.tolerance)) for i, r in enumerate(it['rings']) if i == 0 or abs(poly_area(r)) * KM_PER_UNIT ** 2 >= 100]
    lk = [it for it in lk if it['rings'] and len(it['rings'][0]) >= 3]
    lk.sort(key=lambda it: -it['km2'])
    riv.sort(key=lambda it: (-it['w'], -it['len']))

    def pack(min_len_w1):
        rr = [{'n': it['n'], 'w': it['w'], 'p': flat3(it['p'])} for it in riv if it['w'] > 1 or it['len'] >= min_len_w1]
        ll = [{'n': it['n'], 'a': it['a'], 'p': [flat3(r) for r in it['rings']]} for it in lk]
        doc = {'note': 'Rivers and lakes on US land in Grounded map units (x east, y north; 1 unit = 6371/27.7 km), from Natural Earth 1:10m '
                       '(public domain). rivers[].w: width class 1..4 (4 = biggest); p = flat x,y list. lakes[].a: size class 1..4 by whole-lake '
                       'area (4: 10,000 km2 and up, 3: 1,000, 2: 200, 1: smaller); p = [outer ring, ...holes (islands)], each a flat x,y list, not closed. '
                       'Lines and lakes are cut at the outline of MAP.rings; river points within %.3f units outside it are pulled onto it. '
                       'offland = the lakes that outline leaves out as water (the Great Lakes with their bays, Lake St. Clair), whole, with '
                       'islands of 100 km2 and more as holes, for drawing in the gap if wanted; they are not on the land.' % a.snap,
               'rivers': rr, 'lakes': ll,
               'offland': [{'n': it['n'], 'a': it['a'], 'p': [flat3(r) for r in it['rings']]} for it in off if it['km2'] >= 1000 and len(it['rings'][0]) >= 3]}
        return doc, json.dumps(doc, separators=(',', ':'), ensure_ascii=False)
    min_len = a.min_river
    while True:
        doc, s = pack(min_len)
        if len(s.encode('utf8')) <= a.water_budget:
            break
        min_len *= 1.15
    wpath = os.path.join(a.out, 'water.json')
    open(wpath + '.tmp', 'w', encoding='utf8').write(s)
    os.replace(wpath + '.tmp', wpath)
    npts = sum(len(r['p']) // 2 for r in doc['rivers'])
    lpts = sum(len(q) // 2 for l in doc['lakes'] for q in l['p'])
    wstats = {'bytes': len(s.encode('utf8')), 'rivers': len(doc['rivers']), 'river_points': npts,
              'rivers_by_w': {str(w): sum(1 for r in doc['rivers'] if r['w'] == w) for w in (4, 3, 2, 1)},
              'river_pieces_before_joining': pieces, 'rivers_before_budget': len(riv), 'min_length_units_for_w1': round(min_len, 4),
              'lakes': len(doc['lakes']), 'lake_points': lpts, 'lakes_by_a': {str(k): sum(1 for l in doc['lakes'] if l['a'] == k) for k in (4, 3, 2, 1)},
              'lake_handling': lstats, 'offland': [o['n'] for o in doc['offland']],
              'clipped_lakes': sorted({it['n'] for it in lk if it.get('how') == 'clipped'}),
              'fallback_lakes': sorted({it['n'] for it in lk if it.get('how') == 'fallback_whole'})}
    log('water.json: ' + json.dumps(wstats, ensure_ascii=False))

    # ---- peaks
    peaks = []
    for f in ne_load(a, NE_FILES[4]):
        p = f['properties']
        lon, lat = f['geometry']['coordinates'][:2]
        if p.get('featurecla') != 'mountain' or not in_us_box(np.float64(lon), np.float64(lat)):
            continue
        x, y = place(lat, lon)
        if not outline.inside(x, y)[0]:
            d, nx, ny = outline.nearest(x, y)
            if d[0] > 0.02:
                continue
        peaks.append({'n': p.get('name') or '', 'm': int(round(float(p.get('elevation') or 0))), 'x': round(float(x), 3), 'y': round(float(y), 3),
                      's': int(p.get('scalerank') or 9)})
    peaks.sort(key=lambda q: -q['m'])

    # ---- ranges and other named landforms
    KEEP = {'Range/mtn': 'range', 'Plateau': 'plateau', 'Basin': 'basin', 'Valley': 'valley', 'Plain': 'plain', 'Desert': 'desert',
            'Foothills': 'foothills', 'Lowland': 'lowland', 'Gorge': 'canyon'}
    ranges = []
    for f in ne_load(a, NE_FILES[5]):
        p = f['properties']
        k = KEEP.get(p.get('FEATURECLA'))
        g = f['geometry']
        if not k or not g:
            continue
        polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        best = None
        tot_in = tot = 0
        for poly in polys:
            c = np.asarray(poly[0], dtype=np.float64)[:-1, :2]
            if len(c) < 3 or not in_us_box(c[:, 0], c[:, 1]).any():
                continue
            if np.ptp(c[:, 0]) > 180:
                c[:, 0] = np.where(c[:, 0] > 0, c[:, 0] - 360, c[:, 0])
            x, y = place(c[:, 1], c[:, 0])
            P = np.stack([x, y], axis=1)
            x0, y0 = P.min(axis=0)
            x1, y1 = P.max(axis=0)
            step = max((x1 - x0), (y1 - y0)) / 70
            gx, gy = np.meshgrid(np.arange(x0 + step / 2, x1, step), np.arange(y0 + step / 2, y1, step))
            gx, gy = gx.ravel(), gy.ravel()
            inp = point_in_poly(gx, gy, P)
            for hr in poly[1:]:
                hc = np.asarray(hr, dtype=np.float64)[:-1, :2]
                hx, hy = place(hc[:, 1], hc[:, 0])
                inp &= ~point_in_poly(gx, gy, np.stack([hx, hy], axis=1))
            gx, gy = gx[inp], gy[inp]
            if not gx.size:
                continue
            us = outline.inside(gx, gy)
            tot += gx.size * step * step
            tot_in += int(us.sum()) * step * step
            if us.sum() >= 3:
                ux, uy = gx[us], gy[us]
                # label point: the part on US land; its centroid, moved to the nearest sample that is well inside
                d, _, _ = outline.nearest(ux, uy)
                edge = _dist_to_poly(ux, uy, P)
                depth = np.minimum(d, edge)
                cx, cy = ux.mean(), uy.mean()
                good = depth >= min(0.6 * depth.max(), 2 * step)
                j = np.argmin(np.where(good, (ux - cx) ** 2 + (uy - cy) ** 2, np.inf))
                area = int(us.sum()) * step * step
                if best is None or area > best[0]:
                    best = (area, float(ux[j]), float(uy[j]))
        if best is None or tot_in / tot < 0.12:
            continue
        ranges.append({'n': nice_name(p.get('NAME') or ''), 'x': round(best[1], 3), 'y': round(best[2], 3), 'k': k,
                       's': int(p.get('SCALERANK') if p.get('SCALERANK') is not None else 9),
                       'a': round(tot_in * KM_PER_UNIT ** 2 / 1000) * 1000})
    ranges.sort(key=lambda q: (q['s'], -q['a']))

    meta = json.load(open(os.path.join(a.work, 'raster-meta.json')))
    def tile(job, job2k=None):
        m = meta[job]
        t = {'file': m['file']}
        if job2k:
            t['file2k'] = meta[job2k]['file']
            t['w2k'], t['h2k'] = meta[job2k]['w'], meta[job2k]['h']
        x0, x1, y0, y1 = m['rect']
        t.update({'x0': x0, 'x1': x1, 'y0': y0, 'y1': y1, 'w': m['w'], 'h': m['h']})
        return t
    doc = {
        'encoding': {
            'layout': 'Each raster is a regular grid over its rectangle in map units (x east, y north, 1 unit = 6371/27.7 km); row 0 is the north edge '
                      '(y1), column 0 the west edge (x0). In the 3D scene x = x and z = -y.',
            'R': 'local relief: R = 255 * sqrt(clamp(relief_m / 3500, 0, 1)), so relief_m = 3500 * (R / 255)^2. relief_m = elevation minus a smooth '
                 'valley-floor surface (%s of the elevation in a sliding %d km window, then a Gaussian of sigma %d km), never below 0.'
                 % ('the minimum' if a.baseline_pct <= 0 else 'the %gth percentile' % a.baseline_pct, a.block_km, a.sigma_km),
            'G': 'hillshade of the absolute elevation, light from the north-west (azimuth 315 deg in map space, altitude 45 deg), vertical exaggeration '
                 '%g: G = 180 + 255 * (n.l - sin 45deg), clamped to 0..255. Flat ground, sea and everything off the land is exactly 180.' % a.exaggeration,
            'B': 'land mask: 255 inside MAP.rings, 0 outside, antialiased at the edge (drawn 4x larger and averaged). Where B = 0, R = 0 and G = 180.',
            'reliefMax': RELIEF_MAX, 'flat': FLAT, 'exaggeration': a.exaggeration, 'sunAzimuth': SUN_AZ, 'sunAltitude': SUN_ALT,
            'jpeg': 'quality %d, 4:4:4 (no chroma subsampling)' % a.quality},
        'tiles': {'48': tile('48', '48-2k'), 'ak': tile('ak'), 'hi': tile('hi')},
        'peaks': peaks,
        'ranges': ranges,
        'sources': [
            'Elevation: Terrain Tiles on AWS (Mapzen / Tilezen Joerd), terrarium tiles, zoom %d (lower 48), %d (Alaska), %d (Hawaii); '
            'they contain 3DEP (formerly NED), SRTM and GMTED2010 content courtesy of the U.S. Geological Survey, ETOPO1 content courtesy of the '
            'U.S. National Oceanic and Atmospheric Administration, and north of 60 degrees ArcticDEM (created from DigitalGlobe, Inc. imagery, NSF awards '
            '1043681, 1559691, 1542736).'
            % (meta['48']['zoom'], meta['ak']['zoom'], meta['hi']['zoom']),
            'Rivers, lakes, peaks and landform names: Natural Earth 1:10m (public domain), naturalearthdata.com.',
            'Land outline: MAP.rings of this site.'],
        'fields': {'peaks': 'n name, m summit elevation in metres (Natural Earth), x/y map units, s Natural Earth scalerank (lower = more important)',
                   'ranges': 'n name, x/y label point in map units (inside the feature and on US land), k kind (range, plateau, basin, valley, canyon, '
                             'plain, desert, foothills), s Natural Earth scalerank, a area on US land in km2 (rounded to 1000)'},
    }
    tpath = os.path.join(a.out, 'terrain.json')
    open(tpath + '.tmp', 'w', encoding='utf8').write(json.dumps(doc, separators=(',', ':'), ensure_ascii=False))
    os.replace(tpath + '.tmp', tpath)
    log(f'terrain.json: {os.path.getsize(tpath)} bytes, {len(peaks)} peaks, {len(ranges)} ranges '
        + json.dumps({k: sum(1 for r in ranges if r["k"] == k) for k in sorted(set(r["k"] for r in ranges))}))
    json.dump({'water': wstats, 'peaks': len(peaks), 'ranges': len(ranges)}, open(os.path.join(a.work, 'vector-stats.json'), 'w'), indent=1, ensure_ascii=False)


def nice_name(n):
    """Natural Earth writes the big landforms in capitals and abbreviates them (APPALACHIAN MTS., COLUMBIA PLAT.)"""
    n = n.strip()
    if n.isupper():
        n = n.title()
    for short, full in (('Mts.', 'Mountains'), ('Mtn.', 'Mountain'), ('Plat.', 'Plateau'), ('Pen.', 'Peninsula')):
        n = n.replace(short, full)
    return n


def _dist_to_poly(px, py, P):
    ax, ay = P[:, 0], P[:, 1]
    bx, by = np.roll(ax, -1), np.roll(ay, -1)
    ex, ey = bx - ax, by - ay
    l2 = np.maximum(ex * ex + ey * ey, 1e-30)
    out = np.empty(px.size)
    for s in range(0, px.size, 2000):
        X, Y = px[s:s + 2000][:, None], py[s:s + 2000][:, None]
        t = np.clip(((X - ax) * ex + (Y - ay) * ey) / l2, 0, 1)
        out[s:s + 2000] = np.sqrt(((X - ax - t * ex) ** 2 + (Y - ay - t * ey) ** 2).min(axis=1))
    return out


# ------------------------------------------------------------------------------------------------------------------
# checks on the shipped files
# ------------------------------------------------------------------------------------------------------------------
PLACES = [  # name, lat, lon, kind, true elevation (m)
    ('Denver airport', 39.86, -104.67, 'flat', 1655), ('Salt Lake City airport', 40.79, -111.98, 'flat', 1288), ('Phoenix', 33.43, -112.01, 'flat', 345),
    ('Reno', 39.50, -119.77, 'flat', 1345), ('Albuquerque airport', 35.04, -106.61, 'flat', 1630), ('Las Vegas', 36.08, -115.15, 'flat', 640),
    ('Aspen airport', 39.22, -106.87, 'flat', 2380), ('Wichita', 37.65, -97.43, 'flat', 406), ('Lubbock', 33.66, -101.82, 'flat', 990),
    ('Des Moines', 41.53, -93.66, 'flat', 292), ('Fresno', 36.78, -119.72, 'flat', 102),
    ('Mount Whitney', 36.5786, -118.2920, 'peak', 4421), ('Mount Rainier', 46.8523, -121.7603, 'peak', 4392), ('Pikes Peak', 38.8409, -105.0423, 'peak', 4302),
    ('Mount Mitchell', 35.7650, -82.2652, 'peak', 2037), ('Denali', 63.0692, -151.0070, 'peak', 6190), ('Mauna Kea', 19.8207, -155.4681, 'peak', 4207)]


def load_raster(a, job):
    meta = json.load(open(os.path.join(a.work, 'raster-meta.json')))[job]
    rgb = np.asarray(Image.open(os.path.join(a.out, meta['file'])).convert('RGB'), dtype=np.float32)
    return meta, rgb


def stage_checks(a, log=print):
    res = {'places': [], 'registration': {}}
    outline = Outline(load_map(a.repo)['rings'])
    cache = {}
    for name, lat, lon, kind, true in PLACES:
        job = 'hi' if lat < 24 and lon < -150 else 'ak' if lat > 52 and lon < -129 else '48'
        if job not in cache:
            meta, rgb = load_raster(a, job)
            cache[job] = (meta, rgb, np.load(os.path.join(a.work, f'region-{job}.npz')))
        meta, rgb, z = cache[job]
        x0, x1, y0, y1 = meta['rect']
        x, y = place(lat, lon)
        u = (float(x) - x0) / (x1 - x0) * meta['w'] - 0.5
        v = (y1 - float(y)) / (y1 - y0) * meta['h'] - 0.5
        j, i = int(round(u)), int(round(v))
        rel_jpg = RELIEF_MAX * (rgb[..., 0] / 255) ** 2
        row = {'name': name, 'kind': kind, 'px': [j, i],
               'relief_m': round(float(bilinear_grid(z['relief'], np.array([u]), np.array([v]))[0])),
               'relief_from_jpeg_m': round(float(bilinear_grid(rel_jpg, np.array([u]), np.array([v]))[0])),
               'elev_m': round(float(bilinear_grid(z['elev'], np.array([u]), np.array([v]))[0])), 'true_elev_m': true}
        if kind == 'peak':
            r = 4
            win = z['elev'][i - r:i + r + 1, j - r:j + r + 1]
            k = np.unravel_index(win.argmax(), win.shape)
            row['summit_px_offset'] = [int(k[1] - r), int(k[0] - r)]
            row['summit_elev_m'] = round(float(win.max()))
            row['relief_max_m'] = round(float(z['relief'][i - r:i + r + 1, j - r:j + r + 1].max()))
            row['relief_max_from_jpeg_m'] = round(float(rel_jpg[i - r:i + r + 1, j - r:j + r + 1].max()))
        res['places'].append(row)
        log('  ' + json.dumps(row))

    # registration of the mask against the DEM's own coast: slide the mask over the land/sea picture of the elevation and
    # count the pixels where they disagree; the fewest must be at (or within a pixel of) no shift at all
    BOXES = {'48': (('Florida peninsula', (24.9, 30.0, -84.5, -79.5)), ('Cape Cod', (41.2, 42.3, -71.0, -69.7)),
                    ('San Francisco Bay', (37.2, 38.4, -123.2, -121.6)), ('Puget Sound', (46.9, 48.6, -123.4, -121.9)),
                    ('Long Island', (40.5, 41.3, -74.1, -71.7)), ('Texas coast', (26.0, 29.8, -97.8, -94.0))),
             'ak': (('Cook Inlet and Kenai', (58.8, 61.6, -154.5, -148.5)), ('Kodiak', (56.6, 58.8, -155.2, -151.6)),
                    ('Seward Peninsula', (64.2, 66.7, -168.4, -161.0)), ('Attu and Agattu', (52.2, 53.1, 172.3, 174.2))),
             'hi': (('Hawaii', (18.7, 22.4, -160.4, -154.6)),)}
    for job, boxes in BOXES.items():
        if job not in cache:
            meta, rgb = load_raster(a, job)
            cache[job] = (meta, rgb, np.load(os.path.join(a.work, f'region-{job}.npz')))
        meta, rgb, z = cache[job]
        x0, x1, y0, y1 = meta['rect']
        land, mask = z['elev'] > 0.5, z['mask'] > 0.5
        edge = (z['mask'] > 0.05) & (z['mask'] < 0.95)
        for nm, (la0, la1, lo0, lo1) in boxes:
            la, lo = np.meshgrid(np.linspace(la0, la1, 12), np.linspace(lo0, lo1, 12))
            xs, ys = place(la, lo)
            j0 = max(5, int((xs.min() - x0) / (x1 - x0) * meta['w'])); j1 = min(meta['w'] - 5, int((xs.max() - x0) / (x1 - x0) * meta['w']))
            i0 = max(5, int((y1 - ys.max()) / (y1 - y0) * meta['h'])); i1 = min(meta['h'] - 5, int((y1 - ys.min()) / (y1 - y0) * meta['h']))
            best, table = None, {}
            for dj in range(-4, 5):
                for di in range(-4, 5):
                    d = float(np.mean(mask[i0 + di:i1 + di, j0 + dj:j1 + dj] != land[i0:i1, j0:j1]))
                    table[(dj, di)] = d
                    if best is None or d < best[0]:
                        best = (d, dj, di)
            e = z['elev'][i0:i1, j0:j1][edge[i0:i1, j0:j1]]
            res['registration'][nm] = {'raster': job, 'mismatch_at_0': round(table[(0, 0)], 4), 'best_shift_px': [best[1], best[2]],
                                       'mismatch_at_best': round(best[0], 4),
                                       'mismatch_3px_off': round(min(table[(3, 0)], table[(-3, 0)], table[(0, 3)], table[(0, -3)]), 4),
                                       'elev_under_mask_edge_m': {'pixels': int(e.size), 'median': round(float(np.median(e)), 1),
                                                                  'p90': round(float(np.percentile(e, 90)), 1)}}
            log(f'  registration {nm}: ' + json.dumps(res['registration'][nm]))
    # the named peaks of terrain.json against the raster: the summit should be at the dot
    tp = os.path.join(a.out, 'terrain.json')
    if os.path.exists(tp):
        terr = json.load(open(tp, encoding='utf8'))
        offs, short = [], []
        for pk in terr['peaks']:
            for job in ('48', 'ak', 'hi'):
                t = terr['tiles'][job]
                if t['x0'] < pk['x'] < t['x1'] and t['y0'] < pk['y'] < t['y1']:
                    z = cache[job][2]
                    u = (pk['x'] - t['x0']) / (t['x1'] - t['x0']) * t['w'] - 0.5
                    v = (t['y1'] - pk['y']) / (t['y1'] - t['y0']) * t['h'] - 0.5
                    j, i = int(round(u)), int(round(v))
                    win = z['elev'][max(i - 4, 0):i + 5, max(j - 4, 0):j + 5]
                    k = np.unravel_index(win.argmax(), win.shape)
                    offs.append(math.hypot(k[0] - min(i, 4), k[1] - min(j, 4)))
                    short.append(pk['m'] - float(win.max()))
                    break
        res['peaks'] = {'count': len(offs), 'median_px_from_dot_to_highest_raster_pixel_nearby': round(float(np.median(offs)), 2),
                        'median_m_raster_summit_below_named_elevation': round(float(np.median(short))), 'worst_m': round(float(np.max(short)))}
        log('  peaks: ' + json.dumps(res['peaks']))
    # tile seams: elevation steps across tile edges against steps inside tiles (lower 48 tiles)
    outl = Outline(load_map(a.repo)['rings'])
    rect = region_rects(outl)['48']
    tiles = tiles_for(rect, a.zoom_48)
    fetch_tiles(a.tiles, a.zoom_48, tiles, jobs=a.jobs, log=log)
    mos = Mosaic(a.tiles, a.zoom_48, tiles)
    A = mos.arr
    dcol, drow = np.abs(np.diff(A, axis=1)), np.abs(np.diff(A, axis=0))
    landc, landr = (A[:, 1:] > 1) & (A[:, :-1] > 1), (A[1:, :] > 1) & (A[:-1, :] > 1)
    def mean_at(d, ok, k, axis):
        sl = d[:, k::256] if axis == 1 else d[k::256, :]
        m = ok[:, k::256] if axis == 1 else ok[k::256, :]
        return float(np.nanmean(sl[m]))
    seam = (mean_at(dcol, landc, 255, 1) + mean_at(drow, landr, 255, 0)) / 2
    inner = (mean_at(dcol, landc, 127, 1) + mean_at(drow, landr, 127, 0)) / 2
    res['tile_seams'] = {'mean_step_across_tile_edges_m': round(seam, 2), 'mean_step_inside_tiles_m': round(inner, 2), 'ratio': round(seam / inner, 3)}
    log('  tile seams: ' + json.dumps(res['tile_seams']))
    # the vectors: every river point and lake corner must be on the land or on its edge
    wp = os.path.join(a.out, 'water.json')
    if os.path.exists(wp):
        water = json.load(open(wp, encoding='utf8'))
        for key, pts in (('rivers', np.array([v for r in water['rivers'] for v in r['p']]).reshape(-1, 2)),
                         ('lakes', np.array([v for l in water['lakes'] for q in l['p'] for v in q]).reshape(-1, 2))):
            ins = outl.inside(pts[:, 0], pts[:, 1])
            d, _, _ = outl.nearest(pts[~ins, 0], pts[~ins, 1])
            res.setdefault('water', {})[key] = {'points': int(len(pts)), 'outside_outline': int((~ins).sum()),
                                                'furthest_outside_units': round(float(d.max()) if d.size else 0.0, 4)}
        res['water']['bytes'] = os.path.getsize(wp)
        log('  water: ' + json.dumps(res['water']))
    # off the land the shipped JPEGs must read R = 0, G = 180 (JPEG rings a little right at the coast)
    for job in ('48', '48-2k', 'ak', 'hi'):
        meta, rgb = load_raster(a, job)
        z = np.load(os.path.join(a.work, f'region-{job}.npz'))
        landish = z['mask'] > 0
        near = landish.copy()
        for axis in (0, 1):
            acc = near.copy()
            for sft in range(1, 9):
                acc |= np.roll(near, sft, axis) | np.roll(near, -sft, axis)
            near = acc
        far, edge = ~near, near & ~landish
        full = z['mask'] >= 1
        gf, rf, ge = rgb[..., 1][far], rgb[..., 0][far], rgb[..., 1][edge]
        res.setdefault('jpeg', {})[job] = {
            'bytes': os.path.getsize(os.path.join(a.out, meta['file'])), 'size': [meta['w'], meta['h']],
            'open_sea_G_min_max': [float(gf.min()), float(gf.max())], 'open_sea_R_max': float(rf.max()),
            'within_8px_of_land_G_p1_p99': [float(np.percentile(ge, 1)), float(np.percentile(ge, 99))],
            'land_G_mean': round(float(rgb[..., 1][full].mean()), 2),
            'land_share_within_3_of_flat': round(float(np.mean(np.abs(z['shade'][full] - FLAT) <= 3)), 3)}
        log(f'  jpeg {job}: ' + json.dumps(res['jpeg'][job]))
    json.dump(res, open(os.path.join(a.work, 'checks.json'), 'w'), indent=1)


# ------------------------------------------------------------------------------------------------------------------
# previews
# ------------------------------------------------------------------------------------------------------------------
def stage_previews(a, log=print):
    water = json.load(open(os.path.join(a.out, 'water.json'), encoding='utf8'))
    terr = json.load(open(os.path.join(a.out, 'terrain.json'), encoding='utf8'))
    land = np.array([0xf1, 0xf0, 0xec], dtype=np.float32)
    for job, pw in (('48', 2000), ('ak', 2000), ('hi', 1200)):
        pw = int(round(pw * a.preview_scale))
        t = terr['tiles'][job]
        rgb = np.asarray(Image.open(os.path.join(a.out, t['file'])).convert('RGB'), dtype=np.float32)
        ph = int(round(pw * t['h'] / t['w']))
        S = 2
        im = Image.fromarray(rgb.astype(np.uint8)).resize((pw * S, ph * S), Image.LANCZOS if pw * S < t['w'] else Image.BICUBIC)
        c = np.asarray(im, dtype=np.float32)
        shade = 1 + (c[..., 1] - 180) / 255 * 0.9
        dark = 1 - 0.16 * (c[..., 0] / 255)
        m = (c[..., 2] / 255)[..., None]
        col = np.clip(land[None, None, :] * (shade * dark)[..., None], 0, 255)
        base = Image.fromarray((col * m + 255 * (1 - m)).astype(np.uint8), 'RGB')
        ov = Image.new('RGBA', base.size, (0, 0, 0, 0))
        g = ImageDraw.Draw(ov)
        X = lambda x: (x - t['x0']) / (t['x1'] - t['x0']) * pw * S
        Y = lambda y: (t['y1'] - y) / (t['y1'] - t['y0']) * ph * S
        def inr(p):
            xs, ys = p[0::2], p[1::2]
            return max(xs) >= t['x0'] and min(xs) <= t['x1'] and max(ys) >= t['y0'] and min(ys) <= t['y1']
        for key, fill in (('offland', (176, 205, 232, 150)), ('lakes', (150, 190, 228, 255))):
            lm = Image.new('L', base.size, 0)
            gl = ImageDraw.Draw(lm)
            for l in water.get(key, []):
                if not inr(l['p'][0]):
                    continue
                gl.polygon([(X(l['p'][0][i]), Y(l['p'][0][i + 1])) for i in range(0, len(l['p'][0]), 2)], fill=255)
                for h in l['p'][1:]:
                    gl.polygon([(X(h[i]), Y(h[i + 1])) for i in range(0, len(h), 2)], fill=0)
            ov.paste(Image.new('RGBA', base.size, fill), (0, 0), lm)
        for r in sorted(water['rivers'], key=lambda r: r['w']):
            if not inr(r['p']):
                continue
            wd = {1: 1, 2: 2, 3: 3, 4: 5}[r['w']] if job != 'hi' else 2
            g.line([(X(r['p'][i]), Y(r['p'][i + 1])) for i in range(0, len(r['p']), 2)], fill=(128, 176, 222, 255), width=wd, joint='curve')
        for p in terr['peaks']:
            if t['x0'] <= p['x'] <= t['x1'] and t['y0'] <= p['y'] <= t['y1']:
                g.ellipse([X(p['x']) - 5, Y(p['y']) - 5, X(p['x']) + 5, Y(p['y']) + 5], fill=(60, 60, 66, 255))
        out = Image.alpha_composite(base.convert('RGBA'), ov).convert('RGB').resize((pw, ph), Image.LANCZOS)
        path = os.path.join(a.preview_dir or a.work, f'preview-{job}.png')
        out.save(path)
        log(f'  {path} {pw}x{ph}')
        if job == '48':
            rel = Image.fromarray(rgb[..., 0].astype(np.uint8), 'L').resize((pw, ph), Image.LANCZOS)
            rel.save(os.path.join(a.preview_dir or a.work, 'preview-relief-48.png'))


# ------------------------------------------------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('stages', nargs='+', help='verify, rasters, vectors, checks, previews or all')
    ap.add_argument('--repo', default='.', help='the grounded checkout (index.html and api/_flight.js are read from it)')
    ap.add_argument('--out', default=None, help='where the shipped files go (default: <repo>/d/k1)')
    ap.add_argument('--work', default='terrain-build', help='scratch folder: previews, check results, intermediate arrays')
    ap.add_argument('--tiles', default=None, help='elevation tile cache folder (default: <work>/tiles)')
    ap.add_argument('--ne', default=None, help='folder for the Natural Earth GeoJSON files (default: <work>/ne)')
    ap.add_argument('--jobs', type=int, default=4, help='parallel tile downloads')
    ap.add_argument('--only', nargs='*', help='rasters stage: only these of 48, 48-2k, ak, hi')
    ap.add_argument('--zoom-48', type=int, default=7)
    ap.add_argument('--zoom-ak', type=int, default=6)
    ap.add_argument('--zoom-hi', type=int, default=9)
    ap.add_argument('--quality', type=int, default=82)
    ap.add_argument('--exaggeration', type=float, default=4.0, help='vertical exaggeration of the hillshade')
    ap.add_argument('--block-km', type=float, default=50.0, help='size of the window of the relief baseline')
    ap.add_argument('--baseline-pct', type=float, default=20.0, help='percentile of the elevation in each window taken as the valley floor (0 = minimum)')
    ap.add_argument('--sigma-km', type=float, default=70.0, help='Gaussian sigma of the relief baseline')
    ap.add_argument('--pad', type=float, default=1.2, help='map units of elevation read beyond each rectangle for the baseline')
    ap.add_argument('--coarse', type=float, default=0.01, help='spacing of the elevation samples the baseline is worked out from, map units')
    ap.add_argument('--tolerance', type=float, default=0.004, help='Douglas-Peucker tolerance, map units')
    ap.add_argument('--snap', type=float, default=0.025, help='river points this far outside the outline are pulled onto it')
    ap.add_argument('--min-river', type=float, default=0.05, help='shortest piece of a smallest-class river kept, map units (raised if over budget)')
    ap.add_argument('--min-lake-km2', type=float, default=20.0)
    ap.add_argument('--lake-sliver', type=float, default=0.15, help='a lake with less than this share inside the outline is left out')
    ap.add_argument('--preview-scale', type=float, default=1.0, help='previews this many times larger (for close inspection)')
    ap.add_argument('--preview-dir', default=None, help='where the previews go (default: the work folder)')
    ap.add_argument('--water-budget', type=int, default=440000, help='largest water.json, bytes')
    a = ap.parse_args()
    a.repo = os.path.abspath(a.repo)
    a.out = os.path.abspath(a.out or os.path.join(a.repo, 'd', 'k1'))
    a.work = os.path.abspath(a.work)
    a.tiles = os.path.abspath(a.tiles or os.path.join(a.work, 'tiles'))
    a.ne = os.path.abspath(a.ne or os.path.join(a.work, 'ne'))
    for d in (a.out, a.work, a.tiles, a.ne):
        os.makedirs(d, exist_ok=True)
    stages = ['verify', 'rasters', 'vectors', 'checks', 'previews'] if 'all' in a.stages else a.stages
    for s in stages:
        t0 = time.time()
        print(f'== {s}', flush=True)
        {'verify': stage_verify, 'rasters': stage_rasters, 'vectors': stage_vectors, 'checks': stage_checks, 'previews': stage_previews}[s](
            a, lambda m: print(m, flush=True))
        print(f'== {s} done in {time.time() - t0:.0f}s', flush=True)


if __name__ == '__main__':
    main()
