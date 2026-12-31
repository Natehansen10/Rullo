"""
Generates the Utah Valley roads in public/courses from public map data. See docs/utah-roads.md.

  roads, trails  OpenStreetMap (ODbL), as published by Overture Maps on Amazon S3. Credit: OpenStreetMap contributors.
  elevation      USGS 1/3 arc-second, public domain.

Run: pip install numpy rasterio pyarrow
     python scripts/make-utah.py
Both are read straight from the web, only the part needed. Overture keeps its last two releases: set RELEASE to a current one
(https://docs.overturemaps.org/release/latest).

Stops are public places: a park, a trailhead, a beach, a crossroads.
No recorded ride goes into this. Keep it that way.
"""
import collections
import heapq
import math
import os
import pathlib
import struct

import numpy as np
import pyarrow.compute as pc
import pyarrow.dataset
import pyarrow.fs
import rasterio
from numpy.lib.stride_tricks import sliding_window_view
from rasterio.merge import merge

RELEASE = '2026-12-16.0'
CANYON = (-111.6505, 40.3196)  # Provo River Parkway, at the mouth of Provo Canyon
VIVIAN = (-111.5737, 40.3553)  # Vivian Park
BIG_SPRINGS = (-111.517, 40.327)  # Big Springs Park, up South Fork
LINCOLN = (-111.805, 40.1425)  # Lincoln Beach, on Utah Lake
ROADS = [
    # id, name, stops, there and back, steepest grade the road really has (the trails and highways here are gentle)
    ('provo-canyon', 'Provo Canyon', [CANYON, VIVIAN], True, 0.07),
    ('south-fork', 'South Fork', [CANYON, VIVIAN, BIG_SPRINGS], True, 0.10),
    ('murdock-canal', 'Murdock Canal Trail', [(-111.6698, 40.312), (-111.727, 40.3759), (-111.8957, 40.4311)], False, 0.05),
    ('west-mountain', 'West Mountain', [LINCOLN, (-111.8571, 40.075), (-111.8434, 40.0035), (-111.7873, 40.06), LINCOLN], False, 0.08),
]
BOX = (-111.95, 39.96, -111.45, 40.45)
KX, KY = 111320 * math.cos(math.radians(40.2)), 111050  # meters per degree here
OUT = pathlib.Path(__file__).parent.parent / 'public/courses'
STEP = 5  # meters between samples while working
# How much longer than it is each kind of way counts as. A trail or a quiet road is worth a detour; a highway is not.
COST = {'cycleway': 1, 'tertiary': 1.2, 'unclassified': 1.2, 'residential': 1.3, 'secondary': 1.3, 'primary': 1.6, 'living_street': 1.5, 'trunk': 3, 'service': 2.5, 'pedestrian': 2, 'path': 3, 'footway': 3, 'track': 6}


def dist(a, b):
    return math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY)


def network():
    where = {'proxy_options': os.environ['HTTPS_PROXY']} if os.environ.get('HTTPS_PROXY') else {}
    if os.environ.get('SSL_CERT_FILE'):
        where['tls_ca_file_path'] = os.environ['SSL_CERT_FILE']
    s3 = pyarrow.fs.S3FileSystem(anonymous=True, region='us-west-2', **where)
    ways = pyarrow.dataset.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme=transportation/type=segment/', filesystem=s3, format='parquet')
    west, south, east, north = BOX
    side = lambda k: pc.field('bbox', k)
    inside = (side('xmin') < east) & (side('xmax') > west) & (side('ymin') < north) & (side('ymax') > south)
    graph = collections.defaultdict(list)
    for w in ways.to_table(columns=['geometry', 'class'], filter=inside & (pc.field('subtype') == 'road')).to_pylist():
        cost, g = COST.get(w['class']), w['geometry']
        if not cost:
            continue
        # Well-known binary: byte order, type, count, then pairs of doubles. Ways meet where they share a point.
        order = '<' if g[0] else '>'
        n = struct.unpack_from(order + 'I', g, 5)[0]
        flat = struct.unpack_from(f'{order}{2 * n}d', g, 9)
        line = [(round(x, 6), round(y, 6)) for x, y in zip(flat[::2], flat[1::2])]
        for u, v in zip(line, line[1:]):
            graph[u].append((v, dist(u, v) * cost))
            graph[v].append((u, dist(u, v) * cost))
    return graph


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


def ground():
    """Heights over BOX, as one grid. The two tiles meet at 40 degrees north and share a few rows."""
    url = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/{0}/USGS_13_{0}.tif'
    with rasterio.open(url.format('n41w112')) as a, rasterio.open(url.format('n40w112')) as b:
        return merge([a, b], bounds=BOX)


def heights(grid, transform, lon, lat):
    x, y = (~transform) * (lon, lat)
    x, y = x - 0.5, y - 0.5
    i, j = y.astype(int), x.astype(int)
    u, v = x - j, y - i
    return (grid[i, j] * (1 - u) + grid[i, j + 1] * u) * (1 - v) + (grid[i + 1, j] * (1 - u) + grid[i + 1, j + 1] * u) * v


def window(a, half):
    return sliding_window_view(np.pad(a, half, 'edge'), 2 * half + 1)


def road_surface(z, steepest):
    """The elevation data is bare ground: a bridge reads as a gully, a cut bank as a bump. Same steps as make-montana.py."""
    top = lambda a, h: window(a, h).max(1)
    low = lambda a, h: window(a, h).min(1)
    z = top(low(z, 4), 4)
    z = low(top(z, 10), 10)
    z = window(z, 7).mean(1)
    for i in range(1, len(z)):
        z[i] = max(z[i], z[i - 1] - steepest * STEP)
    for i in range(len(z) - 2, -1, -1):
        z[i] = max(z[i], z[i + 1] - steepest * STEP)
    return window(z, 7).mean(1)


def main():
    graph = network()
    (grid,), transform = ground()
    for slug, name, places, back, steepest in ROADS:
        stops = [min(graph, key=lambda n: dist(n, w)) for w in places]
        line = [stops[0]]
        for a, b in zip(stops, stops[1:]):
            line += shortest(graph, a, b)[1:]
        d = np.concatenate([[0], np.cumsum([dist(a, b) for a, b in zip(line, line[1:])])])
        s = np.arange(0, d[-1], STEP)
        lon = np.interp(s, d, [p[0] for p in line])
        lat = np.interp(s, d, [p[1] for p in line])
        z = road_surface(heights(grid, transform, lon, lat), steepest)
        if back:
            lon, lat, z = (np.concatenate([a, a[-2::-1]]) for a in (lon, lat, z))
        keep = [*range(0, len(z) - 1, 4), len(z) - 1]  # a point every 20 m
        pts = '\n'.join(f'<trkpt lat="{lat[k]:.5f}" lon="{lon[k]:.5f}"><ele>{z[k]:.1f}</ele></trkpt>' for k in keep)
        (OUT / f'{slug}.gpx').write_text(f'''<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Rullo scripts/make-utah.py" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>{name}</name><desc>Roads: OpenStreetMap. Elevation: USGS, public domain.</desc><copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright></metadata>
<trk><name>{name}</name><trkseg>
{pts}
</trkseg></trk>
</gpx>
''')
        g = np.abs(np.diff(z)) / STEP * 100
        print(f'{name}: {(len(z) - 1) * STEP / 1609.344:.1f} mi, {z.min() * 3.28084:.0f} to {z.max() * 3.28084:.0f} ft, up {np.clip(np.diff(z), 0, None).sum() * 3.28084:.0f} ft, steepest {g.max():.1f}%; worst stop off {max(dist(a, b) for a, b in zip(stops, places)):.0f} m')


main()
