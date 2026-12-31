/**
 * What makes a planned road: loops of a wanted length, another way home, the
 * height under every step of it, and the GPX file it is saved as. The page is
 * `src/components/PlanPage.tsx`; the rules are docs/plan-a-ride.md.
 */
import { buildCourse, type Course } from '../course'
import { FEET_PER_METER, METERS_PER_MILE } from '../physics'
import { hillsOf, type Hills } from './ask'
import { around, metersBetween, tilesAlong, zoomFor, type Place } from './geo'
import { loadGround, type Ground } from './heights'
import { findRoad, RouteError } from './route'
import { mapAround } from './tiles'

/** Points along a planned road, meters apart. */
export const STEP_M = 10
/** Longer than this is not a ride but a tour, and too much land to load. */
export const MAX_MILES = 200
/** The ground's own heights jump about beside cliffs. A road steeper than this, over this length, is nearly always the data. */
const MAX_GRADE = 0.15

export interface Climb {
  /** Places in the road's points. */
  from: number
  to: number
  upM: number
}

export interface PlannedRoad {
  points: Place[]
  /** Height of the road at each point, meters. */
  e: Float64Array
  /** Grade around each point, evened out for coloring. 0.05 is 5%. */
  grade: Float64Array
  /** What Rullo will ride: the same course the ride will use, so every number here is the ride's. */
  course: Course
  climb: Climb | null
}

/** Even steps along a line. */
export function evenly(line: Place[], step = STEP_M): Place[] {
  const out: Place[] = [line[0]]
  let left = step
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const d = metersBetween(a, line[i])
    if (d === 0) continue
    const w = around(a)
    const [x, z] = w.to(line[i])
    let at = left
    for (; at <= d; at += step) out.push(w.from((x * at) / d, (z * at) / d))
    left = at - d
  }
  if (metersBetween(out[out.length - 1], line[line.length - 1]) > 1) out.push(line[line.length - 1])
  return out
}

export const lengthM = (line: Place[]): number => line.reduce((sum, p, i) => (i ? sum + metersBetween(line[i - 1], p) : 0), 0)

function mean(a: Float64Array, half: number): Float64Array {
  const out = new Float64Array(a.length)
  let sum = 0
  let lo = 0
  let hi = -1
  for (let i = 0; i < a.length; i++) {
    while (hi < Math.min(a.length - 1, i + half)) sum += a[++hi]
    while (lo < i - half) sum -= a[lo++]
    out[i] = sum / (hi - lo + 1)
  }
  return out
}

/** The middle one of the heights around each point: a bridge or a tree in the data goes, a steep ramp stays. */
function middle(a: Float64Array, half: number): Float64Array {
  return a.map((_, i) => {
    const v = a.slice(Math.max(0, i - half), i + half + 1).sort()
    return v[v.length >> 1]
  })
}

/** The hardest climb: the longest gain that never gives back more than about 40 feet. */
export function bigClimb(e: ArrayLike<number>): Climb | null {
  let best: Climb | null = null
  let a = 0
  let top = 0
  const keep = () => {
    // Under 2% is a slope nobody would call a climb.
    if (e[top] - e[a] > Math.max(best?.upM ?? 60, (top - a) * STEP_M * 0.02)) best = { from: a, to: top, upM: e[top] - e[a] }
  }
  for (let i = 1; i < e.length; i++) {
    if (e[i] > e[top]) top = i
    if (e[top] - e[i] > 12) {
      keep()
      a = top = i
    } else if (e[i] < e[a]) a = top = i
  }
  keep()
  return best
}

export const toGpx = (name: string, points: Place[], e: ArrayLike<number>): string => {
  const safe = name.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
  const pts = points.map((p, i) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>${e[i].toFixed(1)}</ele></trkpt>`).join('\n')
  // The credit travels with the file, as the map's license asks.
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Rullo" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${safe}</name><copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright></metadata>
<trk><name>${safe}</name><trkseg>
${pts}
</trkseg></trk>
</gpx>
`
}

/** Puts a line on the ground. Loads the heights under it. */
export async function groundRoad(line: Place[], signal?: AbortSignal): Promise<PlannedRoad> {
  const far = lengthM(line)
  if (far > MAX_MILES * METERS_PER_MILE) throw new RouteError(`That comes to ${Math.round(far / METERS_PER_MILE)} miles. The most Rullo can plan is ${MAX_MILES}.`)
  if (far < 400) throw new RouteError('That is very short. Pick a spot further along.')
  const points = evenly(line)
  // About 30 feet between heights; about 60 on a long road, to load half as much.
  const z = zoomFor(points[0].lat, 256 * (far > 90_000 ? 28 : 14), 1, 10, 13)
  let ground
  try {
    ground = await loadGround(tilesAlong(points, z, 60, 20), { signal })
  } catch (err) {
    signal?.throwIfAborted()
    console.error('Heights:', err)
  }
  if (!ground || ground.share < 1) throw new RouteError('The heights of that road did not load. Check your connection and try again.')
  let known = 0
  const raw = Float64Array.from(points, (p) => {
    const h = ground.at(p)
    if (!Number.isNaN(h)) known = h
    return known
  })
  // The ground is not the road: cuts, bridges and trees put bumps in it. The middle height over 150 yards,
  // then evened over 200 twice. More evening shaves the steep ramps off; less, and the ground beside the road shows.
  const e = mean(mean(middle(raw, 7), 9), 9)
  const most = MAX_GRADE * STEP_M
  for (let i = 1; i < e.length; i++) e[i] = Math.max(e[i - 1] - most, Math.min(e[i - 1] + most, e[i]))
  const rise = Float64Array.from(e, (_, i) => (e[Math.min(e.length - 1, i + 1)] - e[Math.max(0, i - 1)]) / ((Math.min(e.length - 1, i + 1) - Math.max(0, i - 1)) * STEP_M))
  const course = buildCourse(points.map((p, i) => ({ ...p, ele: e[i] })), { id: 'plan', name: 'plan', source: 'imported' })
  return { points, e, grade: mean(rise, 23), course, climb: bigClimb(e) }
}

/** Share of `a` that runs along `b`, 0 to 1. */
export function overlap(a: Place[], b: Place[]): number {
  const CELL = 60
  const w = around(b[0])
  const key = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`
  const on = new Set<string>()
  for (const p of evenly(b, 40)) {
    const [x, z] = w.to(p)
    for (const dx of [-CELL, 0, CELL]) for (const dz of [-CELL, 0, CELL]) on.add(key(x + dx, z + dz))
  }
  const pts = evenly(a, 40)
  let n = 0
  for (const p of pts) if (on.has(key(...w.to(p)))) n++
  return n / pts.length
}

/** Cuts out the places where a line goes down a road only to turn round and come back up it. */
export function trimSpurs(line: Place[]): Place[] {
  const out: Place[] = []
  const pts = evenly(line, 10)
  for (const p of pts) {
    out.push(p)
    // The tip of a spur: what was just added goes back over what came before it.
    for (;;) {
      const n = out.length
      if (n < 5 || metersBetween(out[n - 1], out[n - 3]) > 6) break
      out.length = n - 2
    }
  }
  return out.length > 10 ? out : line
}

/**
 * The road through these stops. The route finder knows which roads are shut today, and a pass closed for
 * the winter sends it miles around. Nothing is closed indoors: a road that goes far out of its way is
 * asked for again with those roads open. `shut`: the answer uses one. `was`: how long the road is before
 * a pull, meters: one that stays near that is not asked for twice.
 */
export async function roadThrough(stops: Place[], signal?: AbortSignal, hills?: Hills | null, was = 0): Promise<{ line: Place[]; shut: boolean }> {
  let line: Place[] | null = null
  let why: unknown = null
  try {
    line = (await findRoad(stops, { hills, signal }))[0]
  } catch (err) {
    if (!(err instanceof RouteError)) throw err
    why = err
  }
  const crow = lengthM(stops)
  const got = line ? lengthM(line) : Infinity
  if (line && (crow < 3000 || got < Math.max(crow * 1.6, was * 1.4))) return { line, shut: false }
  if (line || (why instanceof RouteError && why.noWay)) {
    try {
      const open = (await findRoad(stops, { shut: true, hills, signal }))[0]
      if (lengthM(open) < got * 0.85) return { line: open, shut: true }
    } catch (err) {
      // Often there is none. The first answer stands.
      if (!(err instanceof RouteError)) throw err
    }
  }
  if (!line) throw why
  return { line, shut: false }
}

/** Home by other roads. Takes the server's own alternatives first, then goes round by a place off to one side. */
export async function anotherWayHome(out: Place[], signal?: AbortSignal): Promise<Place[]> {
  const from = out[out.length - 1]
  const to = out[0]
  const far = lengthM(out)
  const score = (l: Place[]) => overlap(l, out) + Math.max(0, lengthM(l) / far - 1.5) * 0.5
  let best: Place[] | null = null
  let least = Infinity
  const see = (lines: Place[][]) => {
    for (const l of lines) {
      const t = trimSpurs(l)
      const s = score(t)
      if (s < least) (least = s), (best = t)
    }
  }
  see(await findRoad([from, to], { others: 2, signal }))
  if (least > 0.35) {
    const w = around({ lat: (from.lat + to.lat) / 2, lon: from.lon })
    const [ax, az] = w.to(from)
    const [bx, bz] = w.to(to)
    for (const side of [0.35, -0.35]) {
      const p = w.from((ax + bx) / 2 - (bz - az) * side, (az + bz) / 2 + (bx - ax) * side)
      try {
        see(await findRoad([from, p, to], { onward: true, signal }))
      } catch (err) {
        if (!(err instanceof RouteError)) throw err
      }
      if (least < 0.35) break
    }
  }
  if (!best) throw new RouteError('There is no other way home from there.')
  return best
}

/** Places to go round by for a loop of about this length. Each `turn` leaves in another direction. */
function loopStops(start: Place, meters: number, turnNo: number, stretch: number): Place[] {
  const w = around(start)
  // A road loop is longer than the circle it goes round by.
  const r = (meters / (2 * Math.PI)) * stretch
  const way = turnNo * 2.39996 + 0.6
  const cx = Math.cos(way) * r
  const cz = Math.sin(way) * r
  return [
    start,
    ...[1, 2, 3].map((k) => {
      const a = way + Math.PI + (k / 4) * 2 * Math.PI
      return w.from(cx + Math.cos(a) * r, cz + Math.sin(a) * r)
    }),
    start,
  ]
}

/** A loop of about this many miles from here. Tries again with a bigger or smaller circle when the first one misses. */
export async function loopFrom(start: Place, miles: number, turnNo: number, signal?: AbortSignal): Promise<{ stops: Place[]; line: Place[] }> {
  const want = miles * METERS_PER_MILE
  let best: { stops: Place[]; line: Place[] } | null = null
  let miss = Infinity
  let stretch = 0.78
  let why: unknown = null
  let turnAt = turnNo
  for (let tries = 0; tries < 6 && miss > (tries < 3 ? 0.12 : 0.25); tries++) {
    const stops = loopStops(start, want, turnAt, stretch)
    try {
      const [road] = await findRoad(stops, { onward: true, signal })
      const line = trimSpurs(road)
      const got = lengthM(line)
      const off = Math.abs(got / want - 1)
      if (off < miss) (miss = off), (best = { stops, line })
      if (tries === 2 && miss > 0.25) {
        // This way has no roads for it: another way, from the usual size.
        turnAt += 1.3
        stretch = 0.78
      } else stretch *= Math.min(1.6, Math.max(0.55, want / Math.max(got, 1)))
    } catch (err) {
      if (!(err instanceof RouteError)) throw err
      why = err
      // Water or empty land that way: look the other way.
      turnAt += 0.5
    }
  }
  if (!best) throw why instanceof RouteError ? why : new RouteError('There is no loop from there. Try another start.')
  return best
}

/** Which ways to try for a loop with these hills, best first, read from the land itself so the route finder is asked less. */
function waysFor(start: Place, meters: number, hills: Hills, ground: Ground): number[] {
  const ways: { turn: number; up: number }[] = []
  for (let turn = 0; turn < 14; turn++) {
    const round = evenly(loopStops(start, meters, turn, 0.78), 250)
    let up = 0
    let had = NaN
    let gaps = 0
    for (const p of round) {
      const h = ground.at(p)
      if (Number.isNaN(h)) gaps++
      else {
        if (h > had) up += h - had
        had = h
      }
    }
    if (gaps < round.length * 0.3) ways.push({ turn, up })
  }
  ways.sort((a, b) => a.up - b.up)
  if (hills === 'hilly') ways.reverse()
  // The middle ones first, then out to both sides.
  if (hills === 'rolling') ways.sort((a, b) => Math.abs(ways.indexOf(a) - ways.length / 2) - Math.abs(ways.indexOf(b) - ways.length / 2))
  return ways.map((w) => w.turn)
}

export const feetPerMile = (r: PlannedRoad): number => (r.course.ascentM * FEET_PER_METER) / (r.course.lengthM / METERS_PER_MILE)
const ORDER: Hills[] = ['flat', 'rolling', 'hilly']

/** The highest places paved roads reach, half this ride away, the highest first and each another way. */
async function topsFor(start: Place, meters: number, ground: Ground, signal?: AbortSignal): Promise<Place[]> {
  const { roads } = await mapAround(start, meters * 0.36, signal)
  const tops = new Map<number, { p: Place; h: number }>()
  for (const r of roads) {
    if (r.rank === 0 || r.rough) continue
    for (const p of r.points) {
      // A road up a mountain winds: its end is a third to a sixth of the ride away.
      const far = metersBetween(start, p) / meters
      if (far < 0.15 || far > 0.36) continue
      const h = ground.at(p)
      const way = Math.floor(((Math.atan2((p.lon - start.lon) * Math.cos((start.lat * Math.PI) / 180), p.lat - start.lat) / Math.PI + 1) / 2) * 12)
      if (h > (tops.get(way)?.h ?? -Infinity)) tops.set(way, { p, h })
    }
  }
  return [...tops.values()].sort((a, b) => b.h - a.h).map((t) => t.p)
}

export interface Round {
  stops: Place[]
  line: Place[]
  /** Up and back the same way, where no loop is hilly enough. */
  back?: boolean
}

/** A loop of about this many miles that is flat, rolling or hilly, or the nearest there is to one. `turnNo`: 0 for the best, 1 for the next one. */
export async function loopLike(start: Place, miles: number, hills: Hills, turnNo: number, ground: Ground, signal?: AbortSignal): Promise<Round> {
  const want = miles * METERS_PER_MILE
  const ways = waysFor(start, want, hills, ground)
  if (!ways.length) return loopFrom(start, miles, turnNo, signal)
  let best: Round | null = null
  let least = Infinity
  let asked = 0
  /** Keeps the best one, and says how it did. */
  const see = async (r: Round): Promise<{ off: number; good: boolean }> => {
    const off = Math.abs(lengthM(r.line) / want - 1)
    // Far off the length, the hills do not matter yet.
    const road = off < 0.35 ? await groundRoad(r.line, signal) : null
    const is = road && hillsOf(feetPerMile(road))
    // A track straight up a mountain: hilly, and nothing to ride.
    const wild = !!road && road.grade.filter((g) => Math.abs(g) > 0.12).length > road.grade.length * 0.02
    const miss = is ? (wild ? 0.5 : 0) + off * 1.5 + Math.abs(ORDER.indexOf(is) - ORDER.indexOf(hills)) * 0.4 : 1.5 + off
    if (miss < least) (least = miss), (best = r)
    return { off, good: is === hills && off < 0.15 && !wild }
  }
  const find = async (stops: Place[], onward: boolean): Promise<Place[] | null> => {
    asked++
    try {
      return trimSpurs((await findRoad(stops, { onward, hills, paved: true, signal }))[0])
    } catch (err) {
      if (!(err instanceof RouteError) || !err.noWay) throw err
      return null
    }
  }
  // Seven questions at most: about eight seconds of the server's time.
  const most = hills === 'hilly' ? 4 : 7
  for (let k = 0; k < ways.length && asked < most && least >= 0.25; k++) {
    let stretch = 0.78
    for (let tries = 0; tries < 3 && asked < most; tries++) {
      const stops = loopStops(start, want, ways[(k + turnNo * 2) % ways.length], stretch)
      const line = await find(stops, true)
      if (!line) break
      const { off, good } = await see({ stops, line })
      if (good) return { stops, line }
      // The right length and the wrong hills: another way.
      if (off < 0.15) break
      stretch *= Math.min(1.6, Math.max(0.55, want / Math.max(lengthM(line), 1)))
    }
  }
  // Paved roads into the mountains often end there: up one and back down.
  if (hills === 'hilly' && least >= 0.25) {
    const tops = await topsFor(start, want, ground, signal).catch(() => {
      signal?.throwIfAborted()
      return [] as Place[]
    })
    for (let k = 0; k < Math.min(3, tops.length); k++) {
      const found = await find([start, tops[(k + turnNo) % tops.length]], false)
      if (!found) continue
      const out = evenly(found).slice(0, Math.ceil(want / 2 / STEP_M) + 1)
      const r: Round = { stops: [start, out[out.length - 1]], line: [...out, ...out.slice(0, -1).reverse()], back: true }
      if ((await see(r)).good) return r
    }
  }
  return best ?? loopFrom(start, miles, turnNo, signal)
}

export const feet = (m: number): number => m * FEET_PER_METER
export const miles = (m: number): number => m / METERS_PER_MILE
