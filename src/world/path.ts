/**
 * The road the world is built around: a course as a line in space, in meters.
 * x is east, z is south, y is up. SI only, like the rest of the engine.
 *
 * A course keeps its position along the slope (src/lib/course.ts). The road
 * here is measured flat, STEP_M apart, on the same samples, so sample k of the
 * course is point k of the road and nothing about the ride itself changes:
 * the world only draws where the rider already is.
 */
import { STEP_M, segmentAt, type Course } from '../lib/course'
import { clamp, lerp } from './noise'
import { curve, extend, untangle, weave, type Woven } from './weave'

export { STEP_M }

export interface RoadPoint {
  x: number
  y: number
  z: number
  /** Unit heading along the road. */
  dx: number
  dz: number
}

export interface Road {
  x: Float64Array
  z: Float64Array
  /** Height of the road, meters. */
  e: Float64Array
  n: number
  /** Length on the flat, meters. */
  len: number
  /** The end meets the start: the road carries on around. */
  loop: boolean
  /** Where the ride starts, meters along the road. There is a little road before it, so there is something behind the rider. */
  start: number
  /** The finish line, meters along the road. Null: a free ride has none. */
  finish: number | null
  /** Which stretches lie on or close to an earlier one. Null: nobody asked (see makeRoad). */
  woven: Pick<Woven, 'twin' | 'by' | 'off'> | null
  ele(s: number): number
  /** The real height at s, for signs. The land is drawn steeper than it is, so a hill looks the way it feels. */
  height(s: number): number
  /** Any real height as it is drawn, and back. */
  lift(real: number): number
  unlift(drawn: number): number
  /** Place and heading at s. Writes into `out` when given one. */
  at(s: number, out?: RoadPoint): RoadPoint
  /** A place in the ride (meters along the slope, as the ride counts them) as meters along this road. */
  fromRide(m: number): number
}

/** The free ride's road: a flat loop of this many points (about 9 miles). It is flat because a free ride is. */
const FREE_POINTS = 2900
const FREE_ELEVATION_M = 120
/** The built-in test course is a perfect circle on paper. The world bends it so it rides like a road; its length and hills stay. */
const BENT_COURSE = 'test-hills'
/** Ends closer than this make a loop. */
const LOOP_GAP_M = 15
/** Heights are drawn this many times taller. Only the picture: grade, speed and the trainer use the real course. */
const LIFT = 1.7
/** Past the finish of a course that is not a loop: points of flat road to roll out on (about a mile). */
const RUN_OUT = 320
/** Before the start of one: points of flat road to roll in from. */
const RUN_IN = 40
/** A loop that ends a little off its start is pulled onto it over this many points. */
const CLOSE_OVER = 40

export const newPoint = (): RoadPoint => ({ x: 0, y: 0, z: 0, dx: 1, dz: 0 })

const BACK = newPoint()
const FORE = newPoint()
/** How a bike tips at s, this far right of the middle of the road, radians: both wheels on the road as it is drawn there. In a hairpin that is steeper than the ride is. */
export function tipAt(path: Road, s: number, side: number): number {
  const a = path.at(s - 0.5, BACK)
  const b = path.at(s + 0.5, FORE)
  return Math.atan((b.y - a.y) / Math.max(0.3, Math.hypot(b.x - a.x - (b.dz - a.dz) * side, b.z - a.z + (b.dx - a.dx) * side)))
}

/** In a loop the last point is the first one again. Otherwise the line is taken to go straight on past its ends. */
function smooth(src: Float64Array, half: number, loop: boolean): Float64Array {
  const n = src.length
  const end = n - 1
  const at = (j: number) =>
    loop ? src[(j + end) % end] : j < 0 ? 2 * src[0] - src[Math.min(end, -j)] : j > end ? 2 * src[end] - src[Math.max(0, 2 * end - j)] : src[j]
  return src.map((_, k) => {
    let sum = 0
    for (let j = k - half; j <= k + half; j++) sum += at(j)
    return sum / (2 * half + 1)
  })
}

/** Brings the end of a loop exactly to its start. */
function close(a: Float64Array): Float64Array {
  const n = a.length
  const out = a.slice()
  const miss = a[0] - a[n - 1]
  for (let k = Math.max(0, n - 1 - CLOSE_OVER); k < n; k++) out[k] += miss * (1 - (n - 1 - k) / CLOSE_OVER)
  return out
}

/** Bends a closed line from side to side, then puts it back on even STEP_M spacing with the same number of points. */
function bend(x: Float64Array, z: Float64Array): [Float64Array, Float64Array] {
  const n = x.length
  const bx = new Float64Array(n)
  const bz = new Float64Array(n)
  const along = new Float64Array(n)
  const wave = (u: number) => 85 * Math.sin(u * 9) + 42 * Math.sin(u * 23 + 1) + 14 * Math.sin(u * 51 + 2)
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1)
    const b = Math.min(n - 1, i + 1)
    const dx = x[b] - x[a]
    const dz = z[b] - z[a]
    const l = Math.hypot(dx, dz) || 1
    const off = wave((i / (n - 1)) * Math.PI * 2) - wave(0)
    bx[i] = x[i] - (dz / l) * off
    bz[i] = z[i] + (dx / l) * off
    if (i > 0) along[i] = along[i - 1] + Math.hypot(bx[i] - bx[i - 1], bz[i] - bz[i - 1])
  }
  const scale = ((n - 1) * STEP_M) / along[n - 1]
  const ox = new Float64Array(n)
  const oz = new Float64Array(n)
  let j = 0
  for (let k = 0; k < n; k++) {
    const want = (k * STEP_M) / scale
    while (j < n - 2 && along[j + 1] < want) j++
    const t = clamp((want - along[j]) / (along[j + 1] - along[j] || 1), 0, 1)
    ox[k] = lerp(bx[j], bx[j + 1], t) * scale
    oz[k] = lerp(bz[j], bz[j + 1], t) * scale
  }
  return [ox, oz]
}

function circle(n: number): [Float64Array, Float64Array] {
  const r = ((n - 1) * STEP_M) / (2 * Math.PI)
  const x = new Float64Array(n)
  const z = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1)) * Math.PI * 2
    x[i] = Math.sin(a) * r
    z[i] = r - Math.cos(a) * r
  }
  return [x, z]
}

type Made = Pick<Road, 'loop' | 'start' | 'finish' | 'woven' | 'fromRide'>

function make(x: Float64Array, z: Float64Array, real: Float64Array, made: Made): Road {
  const { loop } = made
  const low = real.reduce((a, b) => Math.min(a, b), 1e9)
  const e = real.map((v) => low + (v - low) * LIFT)
  const n = e.length
  const len = (n - 1) * STEP_M
  const point = (s: number) => (loop ? ((s % len) + len) % len : clamp(s, 0, len - 0.001)) / STEP_M
  return {
    x,
    z,
    e,
    n,
    len,
    ...made,
    ele: (s) => curve(e, point(s), loop),
    height: (s) => curve(real, point(s), loop),
    lift: (v) => low + (v - low) * LIFT,
    unlift: (v) => low + (v - low) / LIFT,
    at(s, out = newPoint()) {
      const f = point(s)
      const i = Math.floor(f)
      const t = f - i
      const a = i > 0 ? i - 1 : loop ? n - 2 : 0
      const b = Math.min(n - 1, i + 1)
      const c = i + 2 < n ? i + 2 : loop ? 1 : b
      out.x = curve(x, f, loop)
      out.z = curve(z, f, loop)
      out.y = curve(e, f, loop)
      // The heading at the two points around it, and in between them for what is in between.
      const dx = lerp(x[b] - x[a], x[c] - x[i], t)
      const dz = lerp(z[b] - z[a], z[c] - z[i], t)
      const l = Math.hypot(dx, dz)
      if (l > 0.01) {
        out.dx = dx / l
        out.dz = dz / l
      }
      return out
    },
  }
}

/** Whether the end runs on into the start: the same place, height and heading. An out and back does not. */
function closes(x: Float64Array, z: Float64Array, e: Float64Array): boolean {
  const n = e.length
  if (n <= 200 || Math.hypot(x[0] - x[n - 1], z[0] - z[n - 1]) >= LOOP_GAP_M || Math.abs(e[0] - e[n - 1]) >= 3) return false
  const k = 6
  const ax = x[k] - x[0]
  const az = z[k] - z[0]
  const bx = x[n - 1] - x[n - 1 - k]
  const bz = z[n - 1] - z[n - 1 - k]
  return ax * bx + az * bz > 0.3 * Math.hypot(ax, az) * Math.hypot(bx, bz)
}

/** Adds flat road after the end up to `size` points, bending whichever way keeps it furthest from the course. */
function runOut(x: Float64Array, z: Float64Array, e: Float64Array, size: number): [Float64Array, Float64Array, Float64Array] {
  const n = e.length
  const k = Math.min(6, n - 1)
  const from = Math.atan2(z[n - 1] - z[n - 1 - k], x[n - 1] - x[n - 1 - k])
  const grow = (a: Float64Array) => {
    const o = new Float64Array(size).fill(a[n - 1])
    o.set(a)
    return o
  }
  let best: [Float64Array, Float64Array] | null = null
  let most = -1
  for (const turn of [0, 0.0045, -0.0045, 0.009, -0.009]) {
    const ox = grow(x)
    const oz = grow(z)
    let way = from
    let room = 1e9
    for (let i = n; i < size; i++) {
      way += turn + 0.004 * Math.sin((i - n) / 23)
      ox[i] = ox[i - 1] + Math.cos(way) * STEP_M
      oz[i] = oz[i - 1] + Math.sin(way) * STEP_M
      if (i % 8 === 0) for (let j = 0; j < n - 60; j += 8) room = Math.min(room, Math.hypot(ox[i] - x[j], oz[i] - z[j]))
    }
    if (room > most) {
      most = room
      best = [ox, oz]
    }
    if (room > 150) break
  }
  const [ox, oz] = best as [Float64Array, Float64Array]
  return [ox, oz, grow(e)]
}

/** The first and the last 30 m go straight: a recording often wanders about there, while the rider stands. */
function tidy(a: Float64Array): Float64Array {
  const out = a.slice()
  const end = a.length - 1
  for (let i = 1; i < 6; i++) {
    out[i] = lerp(a[0], a[6], i / 6)
    out[end - i] = lerp(a[end], a[end - 6], i / 6)
  }
  return out
}

/** Adds straight, flat road before the start. */
function runIn(x: Float64Array, z: Float64Array, e: Float64Array): [Float64Array, Float64Array, Float64Array] {
  const k = Math.min(6, e.length - 1)
  const way = Math.atan2(z[k] - z[0], x[k] - x[0])
  const grow = (a: Float64Array, step: number) => {
    const o = new Float64Array(a.length + RUN_IN)
    for (let i = 0; i < RUN_IN; i++) o[i] = a[0] - step * (RUN_IN - i)
    o.set(a, RUN_IN)
    return o
  }
  return [grow(x, Math.cos(way) * STEP_M), grow(z, Math.sin(way) * STEP_M), grow(e, 0)]
}

/** More of the road the end lies on, if it does: the ride goes on along it for as long as it lasts. */
function runOn(w: Woven): Woven {
  const n = w.e.length
  const on: number[] = []
  if (w.end) for (let c = w.end.at + w.end.dir; c >= 0 && c < n - 1 && on.length < RUN_OUT; c += w.end.dir) on.push(c)
  const grow = (a: Float64Array, more: (c: number) => number) => Float64Array.from([...a, ...on.map(more)])
  const along = (a: Float64Array) => grow(a, (c) => curve(a, c))
  const twin = grow(w.twin, (c) => (w.twin[Math.floor(c)] < 0 ? c : w.twin[Math.floor(c)]))
  return { ...w, x: along(w.x), z: along(w.z), e: along(w.e), twin, by: grow(w.by, () => -1), off: grow(w.off, () => 1e9) }
}

/**
 * The road for a course, or the flat loop of a free ride. `clean`: the road to ride on, with every stretch there once
 * (see weave.ts). Without it, the line of the course as it is, for a model of it.
 */
export function makeRoad(course: Course | null, clean = false): Road {
  const [cx, cz] = !course ? bend(...circle(FREE_POINTS)) : course.id === BENT_COURSE ? bend(course.x, course.z) : [course.x, course.z]
  const ce = course ? course.ele : new Float64Array(FREE_POINTS).fill(FREE_ELEVATION_M)
  const loop = !course || closes(cx, cz, ce)
  let [x, z, e] = clean ? untangle([cx, cz, ce], loop) : [cx, cz, ce]
  if (loop) [x, z, e] = [close(x), close(z), close(e)]
  x = smooth(x, 3, loop)
  z = smooth(z, 3, loop)
  let first = 0
  let woven: Woven | null = null
  if (clean && e.length > 2 * RUN_IN) {
    if (!loop) {
      ;[x, z, e] = runIn(tidy(x), tidy(z), e)
      first = RUN_IN
    }
    woven = weave({ x, z, e }, loop)
    if (woven && !loop) woven = runOn(woven)
    if (woven) ({ x, z, e } = woven)
  }
  if (!loop) [x, z, e] = runOut(x, z, e, first + ce.length + RUN_OUT)
  if (woven && woven.e.length < e.length) ({ x, z, e } = woven = extend(woven, x, z, e))
  const start = first * STEP_M
  if (!course) return make(x, z, e, { loop, start, finish: null, woven, fromRide: (m) => m })
  const finish = start + (ce.length - 1) * STEP_M
  const fromRide = (m: number) => {
    // The course is done and the rider rides on: around again, or down the run-out until it ends.
    const over = Math.max(0, m - course.lengthM)
    if (over > 0) return finish + (loop ? over : Math.min(over, (RUN_OUT - 10) * STEP_M))
    const p = clamp(m, 0, course.lengthM)
    const i = segmentAt(course, p)
    const span = course.s[i + 1] - course.s[i]
    return start + (i + (span > 0 ? clamp((p - course.s[i]) / span, 0, 1) : 0)) * STEP_M
  }
  return make(x, z, e, { loop, start, finish, woven, fromRide })
}
