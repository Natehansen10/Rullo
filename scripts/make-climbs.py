"""
Generates the famous climbs and roads in public/courses from public map data. See docs/famous-climbs.md.

  roads   OpenStreetMap (ODbL), as published by Overture Maps on Amazon S3. Credit: OpenStreetMap contributors.
  heights United States: USGS 1/3 arc-second, public domain.
          England: Terrain Tiles on AWS, which are the Environment Agency's laser survey there (Open Government Licence).
          Elsewhere: Copernicus DEM GLO-30. Free to use and change, with the notice in COPERNICUS below.

Run: pip install numpy scipy rasterio pyarrow
     python scripts/make-climbs.py [id ...]
Everything is read straight from the web, only the part needed. Overture keeps its last two releases: set RELEASE to a
current one (https://docs.overturemaps.org/release/latest).

Lengths and climbing are checked against published figures, never copied from them, and no recorded ride goes into this.
"""
import collections
import heapq
import math
import os
import pathlib
import struct
import sys
import urllib.request

import numpy as np
import pyarrow.compute as pc
import pyarrow.dataset
import pyarrow.fs
import rasterio
from rasterio.merge import merge
from scipy.sparse import diags
from scipy.sparse.linalg import spsolve

RELEASE = '2026-12-16.0'
OUT = pathlib.Path(__file__).parent.parent / 'public/courses'
STEP = 5  # meters between samples while working
COPERNICUS = 'Copernicus DEM, produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved'
CREDIT = {'usgs': 'USGS, public domain', 'tiles': '© Environment Agency copyright and/or database right 2015, Open Government Licence, through Terrain Tiles', 'copernicus': COPERNICUS}

# id: name, places (lon, lat) the road goes through, where the heights come from, and the steepest the road goes
# (down, up), which keeps trees, walls and cliffs beside it out. `back` rides it there and back. `only` is the one set
# of street names it may use. `cliff` is a road cut into one. `lots` lets a
# place be a parking lot. `pad` is how far past the places, in degrees, the road may wander.
CORVARA = (11.8735, 46.5525)
PARK = (-73.9689, 40.7745)
ROADS = {
    'box-hill': dict(name='Box Hill', places=[(-0.3236, 51.2530), (-0.3085, 51.2513)], heights='tiles', grade=(-0.03, 0.09)),
    'central-park': dict(name='Central Park', places=[PARK, (-73.9560, 40.7965), (-73.9580, 40.7975), (-73.9690, 40.7815), (-73.9788, 40.7679), (-73.9762, 40.7660), (-73.9723, 40.7695), PARK], heights='usgs', grade=(-0.07, 0.07), only=('East Drive', 'West Drive', 'Center Drive')),
    'chapmans-peak': dict(name="Chapman's Peak", places=[(18.3618, -34.0466), (18.3568, -34.0880), (18.3724, -34.0971)], heights='copernicus', grade=(-0.065, 0.065), back=True, cliff=True),
    'sa-calobra': dict(name='Sa Calobra', places=[(2.8003, 39.8505), (2.8178, 39.8279)], heights='copernicus', grade=(-0.02, 0.12)),
    'alpe-dhuez': dict(name="Alpe d'Huez", places=[(6.0303, 45.0553), (6.0711, 45.0941)], heights='copernicus', grade=(-0.02, 0.13)),
    'ventoux': dict(name='Mont Ventoux', places=[(5.1806, 44.1246), (5.3190, 44.1500), (5.2786, 44.1739)], heights='copernicus', grade=(-0.03, 0.12)),
    'stelvio': dict(name='Stelvio Pass', places=[(10.5905, 46.6172), (10.4533, 46.5287)], heights='copernicus', grade=(-0.02, 0.12)),
    'dolomites': dict(name='Dolomites Loop', places=[CORVARA, (11.8095, 46.5503), (11.767, 46.508), (11.8125, 46.4880), (11.874, 46.497), (11.877, 46.518), CORVARA], heights='copernicus', grade=(-0.11, 0.11)),
    'fuji': dict(name='Mount Fuji', places=[(138.765, 35.455), (138.7325, 35.3945)], heights='copernicus', grade=(-0.02, 0.09)),
    'haleakala': dict(name='Haleakala', places=[(-156.3805, 20.9155), (-156.2506, 20.7137), (-156.2531, 20.7100)], heights='usgs', grade=(-0.10, 0.12), pad=0.06, lots=True),
}
# How much longer than it is each kind of way counts as. Nothing unpaved.
COST = {'primary': 1, 'secondary': 1, 'tertiary': 1, 'unclassified': 1.1, 'residential': 1.2, 'trunk': 1.5, 'cycleway': 1.5, 'living_street': 1.5, 'service': 2, 'pedestrian': 3}
# A place is the nearest point on one of these.
MAIN = {'primary', 'secondary', 'tertiary', 'unclassified'}


def meters(lat):
    kx, ky = 111320 * math.cos(math.radians(lat)), 111132
    return lambda a, b: math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * ky)


def network(ways, road, dist):
    """Every way around the road: who each point leads to, which are main roads, and which stretches are bridge or tunnel."""
    places, pad = road['places'], road.get('pad', 0.04)
    side = lambda k: pc.field('bbox', k)
    x, y = zip(*places)
    inside = (side('xmin') < max(x) + pad) & (side('xmax') > min(x) - pad) & (side('ymin') < max(y) + pad) & (side('ymax') > min(y) - pad)
    graph, main, off_ground = collections.defaultdict(list), set(), set()
    for w in ways.to_table(columns=['geometry', 'class', 'names', 'road_flags'], filter=inside & (pc.field('subtype') == 'road')).to_pylist():
        cost, g, only = COST.get(w['class']), w['geometry'], road.get('only')
        if not cost or (only and (w['names'] or {}).get('primary') not in only):
            continue
        # Well-known binary: byte order, type, count, then pairs of doubles. Ways meet where they share a point.
        order = '<' if g[0] else '>'
        n = struct.unpack_from(order + 'I', g, 5)[0]
        flat = struct.unpack_from(f'{order}{2 * n}d', g, 9)
        line = [(round(a, 6), round(b, 6)) for a, b in zip(flat[::2], flat[1::2])]
        along = np.concatenate([[0], np.cumsum([dist(u, v) for u, v in zip(line, line[1:])])])
        built = [f['between'] or (0, 1) for f in w['road_flags'] or [] if {'is_bridge', 'is_tunnel'} & set(f['values'] or [])]
        for i, (u, v) in enumerate(zip(line, line[1:])):
            graph[u].append((v, dist(u, v) * cost))
            graph[v].append((u, dist(u, v) * cost))
            mid = (along[i] + along[i + 1]) / 2 / (along[-1] or 1)
            if any(a <= mid <= b for a, b in built):
                off_ground |= {(u, v), (v, u)}
        if only or w['class'] in MAIN or (road.get('lots') and w['class'] == 'service'):
            main.update(line)
    return graph, main, off_ground


def shortest(graph, a, b):
    heap, best, prev = [(0, a)], {a: 0}, {}
    while heap:
        c, n = heapq.heappop(heap)
        if n == b:
            break
        if c > best[n]:
            continue
        for m, w in graph[n]:
            if c + w < best.get(m, math.inf):
                best[m], prev[m] = c + w, n
                heapq.heappush(heap, (c + w, m))
    out = [b]
    while out[-1] != a:
        out.append(prev[out[-1]])
    return out[::-1]


def grid_heights(lon, lat, url_of):
    """Heights from one-degree files, between the four nearest points."""
    box = (lon.min() - 0.003, lat.min() - 0.003, lon.max() + 0.003, lat.max() + 0.003)
    files = [rasterio.open('/vsicurl/' + url_of(y, x)) for y in range(math.floor(box[1]), math.floor(box[3]) + 1) for x in range(math.floor(box[0]), math.floor(box[2]) + 1)]
    (grid,), transform = merge(files, bounds=box)
    x, y = (~transform) * (lon, lat)
    return between(lambda i, j: grid[j, i], x - 0.5, y - 0.5)


def between(at, x, y):
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - i, y - j
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v


def copernicus(south, west):
    tile = f"Copernicus_DSM_COG_10_{'N' if south >= 0 else 'S'}{abs(south):02d}_00_{'E' if west >= 0 else 'W'}{abs(west):03d}_00_DEM"
    return f'https://copernicus-dem-30m.s3.amazonaws.com/{tile}/{tile}.tif'


def usgs(south, west):
    tile = f'n{south + 1:02d}w{-west:03d}'
    return f'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/{tile}/USGS_13_{tile}.tif'


def tile_heights(lon, lat, zoom=14):
    size = 2**zoom * 256
    x = (lon + 180) / 360 * size - 0.5
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * size - 0.5
    known = {}

    def one(i, j):
        t = i // 256, j // 256
        if t not in known:
            with urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{zoom}/{t[0]}/{t[1]}.png') as r, rasterio.MemoryFile(r.read()) as m, m.open() as d:
                red, green, blue = d.read()[:3].astype(float)
                known[t] = red * 256 + green + blue / 256 - 32768
        return known[t][j % 256, i % 256]

    return between(np.vectorize(one), x, y)


def road_surface(z, built, grade, cliff):
    """
    The heights are of the ground, or of the treetops: a bridge reads as a gully, a tunnel as a hill, a hairpin as the
    slope above it. This draws the smoothest line near them, trusting bridges and tunnels least, then whatever stands
    out from the line, then keeps the grade to what the road has. On a cliff what stands out is nearly always rock above.
    """
    n = len(z)
    bend = diags([1, -2, 1], [0, 1, 2], shape=(n - 2, n))
    bend = bend.T @ bend * (130 / STEP) ** 4 / (2 * math.pi) ** 4 * 16
    trust = np.where(built, 0.001, 1.0)
    w = trust
    for _ in range(6):
        line = spsolve((diags(w) + bend).tocsc(), w * z)
        w = trust / (1 + ((z - line) / 4) ** 2)
        if cliff:
            w = np.where(z > line + 1, w / 30, w)
    down, up = grade[0] * STEP, grade[1] * STEP
    # Halfway between the lowest such road above the line and the highest one below it.
    high, low = line.copy(), line.copy()
    for i in range(1, n):
        high[i] = max(high[i], high[i - 1] + down)
        low[i] = min(low[i], low[i - 1] + up)
    for i in range(n - 2, -1, -1):
        high[i] = max(high[i], high[i + 1] - up)
        low[i] = min(low[i], low[i + 1] - down)
    return (high + low) / 2


def thin(east, north, z):
    """The fewest points that stay within a meter of the road and a foot of its height."""
    keep, todo = {0, len(z) - 1}, [(0, len(z) - 1)]
    pts = np.stack([east, north, z * 3.3], 1)
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        # By distance along the road, because that is how the app reads the heights between two points.
        t = np.arange(1, b - a)[:, None] / (b - a)
        off = np.linalg.norm(pts[a + 1 : b] - (pts[a] + t * (pts[b] - pts[a])), axis=1)
        k = a + 1 + int(off.argmax())
        if off.max() > 1 or b - a > 40:
            keep.add(k if off.max() > 1 else (a + b) // 2)
            m = k if off.max() > 1 else (a + b) // 2
            todo += [(a, m), (m, b)]
    return sorted(keep)


def as_ridden(z):
    """The heights as src/lib/course.ts rides them: a 75 m average, twice."""
    for _ in range(2):
        c = np.concatenate([[0], np.cumsum(z)])
        i = np.arange(len(z))
        a, b = np.maximum(0, i - 7), np.minimum(len(z), i + 8)
        z = (c[b] - c[a]) / (b - a)
    return z


def main():
    where = {'proxy_options': os.environ['HTTPS_PROXY']} if os.environ.get('HTTPS_PROXY') else {}
    if os.environ.get('SSL_CERT_FILE'):
        where['tls_ca_file_path'] = os.environ['SSL_CERT_FILE']
    s3 = pyarrow.fs.S3FileSystem(anonymous=True, region='us-west-2', **where)
    ways = pyarrow.dataset.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme=transportation/type=segment/', filesystem=s3, format='parquet')
    for slug in sys.argv[1:] or ROADS:
        road = ROADS[slug]
        dist = meters(road['places'][0][1])
        graph, main_roads, off_ground = network(ways, road, dist)
        stops = [min(main_roads, key=lambda n: dist(n, p)) for p in road['places']]
        line = [stops[0]]
        for a, b in zip(stops, stops[1:]):
            line += shortest(graph, a, b)[1:]
        d = np.concatenate([[0], np.cumsum([dist(a, b) for a, b in zip(line, line[1:])])])
        s = np.arange(0, d[-1], STEP)
        lon, lat = (np.interp(s, d, [p[k] for p in line]) for k in (0, 1))
        built = np.array([(line[i], line[i + 1]) in off_ground for i in np.minimum(np.searchsorted(d, s, 'right') - 1, len(line) - 2)])
        source = road['heights']
        raw = tile_heights(lon, lat) if source == 'tiles' else grid_heights(lon, lat, {'usgs': usgs, 'copernicus': copernicus}[source])
        z = road_surface(raw, built, road['grade'], road.get('cliff'))
        if road.get('back'):
            lon, lat, z = (np.concatenate([a, a[-2::-1]]) for a in (lon, lat, z))
        k = meters(lat[0])
        keep = thin(np.array([k((a, 0), (lon[0], 0)) * (1 if a > lon[0] else -1) for a in lon]), (lat - lat[0]) * 111132, z)
        pts = '\n'.join(f'<trkpt lat="{lat[i]:.5f}" lon="{lon[i]:.5f}"><ele>{z[i]:.1f}</ele></trkpt>' for i in keep)
        credit = f'Roads: OpenStreetMap contributors. Heights: {CREDIT[source]}.'
        (OUT / f'{slug}.gpx').write_text(f'''<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Rullo scripts/make-climbs.py" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>{road['name']}</name><desc>{credit}</desc><copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright></metadata>
<trk><name>{road['name']}</name><trkseg>
{pts}
</trkseg></trk>
</gpx>
''', encoding='utf-8')
        r = as_ridden(z)
        up = np.clip(np.diff(r), 0, None).sum()
        over = lambda m: np.abs(r[m // STEP :] - r[: -m // STEP]).max() / m * 100
        km = (len(z) - 1) * STEP / 1000
        print(f"{road['name']}: {km:.2f} km, {km / 1.609344:.1f} mi; {r[0]:.0f} to {r.max():.0f} m, ends {r[-1]:.0f}; up {up:.0f} m, {up * 3.28084:.0f} ft; steepest 100 m {over(100):.1f}%, 1 km {over(1000):.1f}%; off the heights by {np.abs(z[:len(raw)] - raw).mean():.1f} m; stops off {[round(dist(a, b)) for a, b in zip(stops, road['places'])]} m; {len(keep)} points", flush=True)


main()
