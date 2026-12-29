/** Places on Earth, map tiles, and flat meters around a point. SI and degrees; nothing here goes to the network. */
export interface Place {
  lat: number
  lon: number
}
export interface Box {
  west: number
  south: number
  east: number
  north: number
}
export interface TileId {
  z: number
  x: number
  y: number
}

const RAD = Math.PI / 180
/** Meters in one degree of latitude, on the same Earth as `course.ts`. */
export const M_PER_DEG = RAD * 6371008.8
/** Web maps stop here, a little short of the poles. */
export const MAX_LAT = 84

/** The short way around, so a course may cross the 180th meridian. */
export const turn = (deg: number): number => ((((deg + 540) % 360) + 360) % 360) - 180

/** Meters east and south of a point, flat. Good to a few hundred kilometers. */
export function around(c: Place) {
  const kx = M_PER_DEG * Math.cos(c.lat * RAD)
  return {
    to: (p: Place): [number, number] => [turn(p.lon - c.lon) * kx, (c.lat - p.lat) * M_PER_DEG],
    from: (x: number, z: number): Place => ({ lat: c.lat - z / M_PER_DEG, lon: turn(c.lon + x / kx) }),
  }
}

export function metersBetween(a: Place, b: Place): number {
  const [x, z] = around({ lat: (a.lat + b.lat) / 2, lon: a.lon }).to(b)
  const dz = (a.lat - b.lat) * M_PER_DEG
  // Far apart the flat rule bends: the great circle.
  if (Math.abs(x) + Math.abs(z) < 200_000) return Math.hypot(x, dz)
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((turn(b.lon - a.lon) * RAD) / 2) ** 2
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** The whole world is 0 to 1 each way, as web maps draw it. */
export const worldX = (lon: number): number => (turn(lon) + 180) / 360
export function worldY(lat: number): number {
  const s = Math.sin(Math.min(MAX_LAT, Math.max(-MAX_LAT, lat)) * RAD)
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)
}
export const lonOf = (x: number): number => turn(x * 360 - 180)
export const latOf = (y: number): number => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD

/** Tile zoom at which `m` meters at this latitude are about `tiles` tiles wide. */
export function zoomFor(lat: number, m: number, tiles: number, min: number, max: number): number {
  const all = 360 * M_PER_DEG * Math.cos(lat * RAD)
  return Math.min(max, Math.max(min, Math.round(Math.log2((tiles * all) / m))))
}

export const tileKey = (t: TileId): string => `${t.z}/${t.x}/${t.y}`

export function boxAround(c: Place, halfM: number): Box {
  const a = around(c)
  const nw = a.from(-halfM, -halfM)
  const se = a.from(halfM, halfM)
  return { west: nw.lon, north: Math.min(MAX_LAT, nw.lat), east: se.lon, south: Math.max(-MAX_LAT, se.lat) }
}

export function tilesIn(b: Box, z: number): TileId[] {
  const n = 2 ** z
  const x0 = Math.floor(worldX(b.west) * n)
  let x1 = Math.floor(worldX(b.east) * n)
  if (x1 < x0) x1 += n
  const y0 = Math.max(0, Math.floor(worldY(b.north) * n))
  const y1 = Math.min(n - 1, Math.floor(worldY(b.south) * n))
  const out: TileId[] = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({ z, x: x % n, y })
  return out
}

/** Every tile within `marginM` of a line. `every`: look at one point in so many. */
export function tilesAlong(points: Place[], z: number, marginM: number, every = 1): TileId[] {
  const seen = new Map<string, TileId>()
  for (let i = 0; i < points.length; i += every) for (const t of tilesIn(boxAround(points[i], marginM), z)) seen.set(tileKey(t), t)
  if (points.length) for (const t of tilesIn(boxAround(points[points.length - 1], marginM), z)) seen.set(tileKey(t), t)
  return [...seen.values()]
}
