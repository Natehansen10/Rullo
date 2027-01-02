/**
 * The real land around a course, for the riding world. It is asked for when a
 * road is picked, so it is usually here before the ride. The ride never waits
 * for it: what is not here in time is made up, as it always was.
 */
import type { Course } from '../course'
import { around, tilesAlong, zoomFor, type Place, type TileId } from './geo'
import { loadGround, type Ground } from './heights'

/** How far the detailed land reaches from the road, and the ranges behind it. */
const NEAR_M = 6_600
const FAR_M = 19_000
/** At most this many pieces of detailed land: a longer road gets coarser land. About 80 KB each. */
const MOST_TILES = 130
/** Courses whose map is not of a real place. */
const MADE_UP = new Set(['test-hills'])

export interface RealGround {
  /** Meters above the sea, by meters east and south of the course's start. The road's own heights decide what 0 is. */
  at(x: number, z: number): number
  /** How high the sea lies, in the same heights. Null: there is none near. */
  sea: number | null
  lat: number
}

const known = new Map<string, Promise<RealGround | null>>()
const KEEP = 3

/** Starts bringing the land around this course, or gives the one already on its way. Null: there is none to be had. */
export function landAround(c: Course | null): Promise<RealGround | null> {
  if (!c || MADE_UP.has(c.id)) return Promise.resolve(null)
  const had = known.get(c.id)
  if (had) return had
  const job = bring(c).catch((err) => {
    console.warn('The land around this course did not load, so the world makes it up:', err)
    // Asked again next time.
    known.delete(c.id)
    return null
  })
  known.set(c.id, job)
  for (const k of known.keys()) {
    if (known.size <= KEEP) break
    known.delete(k)
  }
  return job
}

/** The same, but no longer than this. */
export function landInTime(c: Course | null, ms: number): Promise<RealGround | null> {
  return Promise.race([landAround(c), new Promise<null>((r) => setTimeout(() => r(null), ms))])
}

async function bring(c: Course): Promise<RealGround> {
  const w = around(c.origin)
  const road: Place[] = []
  // A point every 500 meters: the margins are far wider than that.
  for (let i = 0; i < c.x.length; i += 100) road.push(w.from(c.x[i], c.z[i]))
  let z = zoomFor(c.origin.lat, 256 * 26, 1, 8, 12)
  let tiles: TileId[] = tilesAlong(road, z, NEAR_M)
  while (tiles.length > MOST_TILES && z > 8) tiles = tilesAlong(road, --z, NEAR_M)
  const [near, far] = await Promise.all([loadGround(tiles), loadGround(tilesAlong(road, Math.min(z, zoomFor(c.origin.lat, 256 * 120, 1, 7, 10)), FAR_M))])
  if (near.share < 0.9) throw new Error('Too much of it is missing.')
  // A course from a bike computer and the map rarely agree on what the sea level is: the middle difference settles it.
  const off: number[] = []
  let sea = false
  for (let i = 0; i < c.x.length; i += 20) {
    const h = near.at(w.from(c.x[i], c.z[i]))
    if (!Number.isNaN(h)) off.push(c.ele[i] - h)
  }
  if (off.length < 2) throw new Error('No heights along the road.')
  off.sort((a, b) => a - b)
  const shift = off[off.length >> 1]
  const read = (g: Ground, p: Place) => {
    const h = g.soft(p)
    return Number.isNaN(h) ? 0 : h
  }
  // The sea floor is in the heights too. Land below the sea is in a few places on Earth, and never this deep.
  for (const p of road) for (const [x, y] of [[-4000, 0], [4000, 0], [0, -4000], [0, 4000]]) if (far.at(around(p).from(x, y)) < -12) sea = true
  // Never over the road.
  if (c.ele.reduce((a, b) => Math.min(a, b), 1e9) - shift < 0.5) sea = false
  return {
    at(x, z) {
      const p = w.from(x, z)
      const h = near.soft(p)
      return (Number.isNaN(h) ? read(far, p) : h) + shift
    },
    // A course from a bike computer can lie meters too low, and the sea with it. Else the road would be under water.
    sea: sea ? shift : null,
    lat: c.origin.lat,
  }
}
