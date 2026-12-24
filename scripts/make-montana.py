"""
Generates public/courses/ironman-montana-unofficial.gpx: a best guess at the
Ironman Montana bike course (Great Falls, Aug 15, 2027). NOT an official file.
See docs/ironman-montana.md for what is known and what is guessed.

Both sources are USGS, public domain:
  roads      https://prd-tnm.s3.amazonaws.com/StagedProducts/Tran/Shape/TRAN_Montana_State_Shape.zip
  elevation  https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/n48w112/USGS_13_n48w112.tif
             https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/n48w113/USGS_13_n48w113.tif

Run: pip install numpy rasterio pyshp
     python scripts/make-montana.py <folder holding the unzipped Trans_RoadSegment.* and the two .tif files>
To move the route, change WAYPOINTS and run it again.
"""
import collections
import heapq
import math
import pathlib
import sys

import numpy as np
import rasterio
import shapefile
from numpy.lib.stride_tricks import sliding_window_view

START = (-111.3075, 47.5085)  # River Drive North, by Elks Riverside Park
WAYPOINTS = [
    START,
    (-111.699, 47.541),  # Sun River: US 89 leaves MT 200
    (-111.966, 47.597),  # US 89, south of Fairfield
    (-112.005, 47.608),  # Fairfield: onto Secondary 408
    (-112.10408, 47.58243),  # Secondary 408
    (-112.313, 47.5678),  # Secondary 408, near US 287
    (-112.368447, 47.502879),  # Augusta: US 287 meets MT 21
    (-111.937, 47.495),  # Simms: MT 21 meets MT 200
    (-111.699, 47.541),  # Sun River again
    START,
]
BOX = (-112.8, 47.2, -111.15, 47.95)
KX, KY = 111320 * math.cos(math.radians(47.5)), 111180  # meters per degree here
OUT = pathlib.Path(__file__).parent.parent / 'public/courses/ironman-montana-unofficial.gpx'
NAME = 'Montana (unofficial)'


def dist(a, b):
    return math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY)


def road_graph(folder):
    graph = collections.defaultdict(list)
    fields = ['interstate', 'name', 'mtfcc_code']
    for sr in shapefile.Reader(str(folder / 'Trans_RoadSegment.shp')).iterShapeRecords(fields=fields, bbox=BOX):
        r = sr.record
        if r['interstate'] or 'I-15' in r['name']:
            continue
        # Prefer highways to side streets, and stay off divided freeways.
        cost = {'S1100': 4, 'S1200': 1, 'S1400': 1.25}.get(r['mtfcc_code'], 6)
        pts, parts = sr.shape.points, list(sr.shape.parts)
        for a, b in zip(parts, parts[1:] + [len(pts)]):
            line = [(round(p[0], 6), round(p[1], 6)) for p in pts[a:b]]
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


def heights(folder, lon, lat):
    z = np.zeros(len(lon))
    for tile, mine in (('w113', lon < -112), ('w112', lon >= -112)):
        with rasterio.open(folder / f'USGS_13_n48{tile}.tif') as r:
            grid = r.read(1)
            x, y = (~r.transform) * (lon[mine], lat[mine])
        x, y = x - 0.5, y - 0.5
        i = np.clip(y.astype(int), 0, grid.shape[0] - 2)
        j = np.clip(x.astype(int), 0, grid.shape[1] - 2)
        u, v = x - j, y - i
        z[mine] = (grid[i, j] * (1 - u) + grid[i, j + 1] * u) * (1 - v) + (grid[i + 1, j] * (1 - u) + grid[i + 1, j + 1] * u) * v
    return z


STEP = 5  # meters between samples while working


def window(a, half):
    return sliding_window_view(np.pad(a, half, 'edge'), 2 * half + 1)


def road_surface(z):
    """The elevation data is bare ground, so a bridge or a culvert reads as a gully. The road goes over it."""
    top = lambda a, h: window(a, h).max(1)
    low = lambda a, h: window(a, h).min(1)
    z = top(low(z, 4), 4)  # spikes under 40 m wide: the line touched a cut bank
    z = low(top(z, 10), 10)  # gaps under 100 m wide
    z = window(z, 7).mean(1)
    # No highway here is steeper than about 7%.
    for i in range(1, len(z)):
        z[i] = max(z[i], z[i - 1] - 0.07 * STEP)
    for i in range(len(z) - 2, -1, -1):
        z[i] = max(z[i], z[i + 1] - 0.07 * STEP)
    return window(z, 7).mean(1)


def main():
    folder = pathlib.Path(sys.argv[1])
    graph = road_graph(folder)
    stops = [min(graph, key=lambda n: dist(n, w)) for w in WAYPOINTS]
    line = [stops[0]]
    for a, b in zip(stops, stops[1:]):
        line += shortest(graph, a, b)[1:]

    d = np.concatenate([[0], np.cumsum([dist(a, b) for a, b in zip(line, line[1:])])])
    s = np.arange(0, d[-1], STEP)
    lon = np.interp(s, d, [p[0] for p in line])
    lat = np.interp(s, d, [p[1] for p in line])
    z = road_surface(heights(folder, lon, lat))

    keep = [*range(0, len(s), 5), len(s) - 1]  # a point every 25 m
    pts = '\n'.join(f'<trkpt lat="{lat[k]:.5f}" lon="{lon[k]:.5f}"><ele>{z[k]:.1f}</ele></trkpt>' for k in keep)
    OUT.write_text(f'''<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Rullo scripts/make-montana.py" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>{NAME}</name><desc>Not an official course file. Roads and elevation: USGS, public domain.</desc></metadata>
<trk><name>{NAME}</name><trkseg>
{pts}
</trkseg></trk>
</gpx>
''')
    print(f'{len(keep)} points, {d[-1] / 1609.344:.1f} mi, {z.min() * 3.28084:.0f} to {z.max() * 3.28084:.0f} ft')


main()
