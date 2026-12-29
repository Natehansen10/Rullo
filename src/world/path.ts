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
  /** The finish line, meters along the road. Null: a free ride has none. */
  finish: number | null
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

export const newPoint = (): RoadPoint => ({ x: 0, y: 0, z: 0, dx: 1, dz: 0 })

function smooth(src: Float64Array, half: number, loop: boolean): Float64Array {
  const n = src.length
  const out = new Float64Array(n)
  for (let k = 0; k < n; k++) {
    let sum = 0
    let count = 0
    for (let j = k - half; j <= k + half; j++) {
      if (!loop && (j < 0 || j >= n)) continue
      sum += src[(j + n) % n]
      count++
    }
    out[k] = sum / count
  }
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

function make(x: Float64Array, z: Float64Array, real: Float64Array, loop: boolean, finish: number | null, fromRide: (m: number) => number): Road {
  const low = real.reduce((a, b) => Math.min(a, b), 1e9)
  const e = real.map((v) => low + (v - low) * LIFT)
  const n = e.length
  const len = (n - 1) * STEP_M
  const sx = smooth(x, 3, loop)
  const sz = smooth(z, 3, loop)
  const pick = (arr: Float64Array, s: number) => {
    const f = (loop ? ((s % len) + len) % len : clamp(s, 0, len - 0.001)) / STEP_M
    const i = Math.floor(f)
    return lerp(arr[i], arr[Math.min(n - 1, i + 1)], f - i)
  }
  return {
    x: sx,
    z: sz,
    e,
    n,
    len,
    loop,
    finish,
    ele: (s) => pick(e, s),
    height: (s) => pick(real, s),
    lift: (v) => low + (v - low) * LIFT,
    unlift: (v) => low + (v - low) / LIFT,
    at(s, out = newPoint()) {
      out.x = pick(sx, s)
      out.z = pick(sz, s)
      out.y = pick(e, s)
      const dx = pick(sx, s + 5) - pick(sx, s - 5)
      const dz = pick(sz, s + 5) - pick(sz, s - 5)
      const l = Math.hypot(dx, dz)
      if (l > 0.01) {
        out.dx = dx / l
        out.dz = dz / l
      }
      return out
    },
    fromRide,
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

/** Adds flat road after the end, bending whichever way keeps it furthest from the course. */
function runOut(x: Float64Array, z: Float64Array, e: Float64Array): [Float64Array, Float64Array, Float64Array] {
  const n = e.length
  const k = Math.min(6, n - 1)
  const from = Math.atan2(z[n - 1] - z[n - 1 - k], x[n - 1] - x[n - 1 - k])
  const grow = (a: Float64Array) => {
    const o = new Float64Array(n + RUN_OUT).fill(a[n - 1])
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
    for (let i = n; i < n + RUN_OUT; i++) {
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

/** The road for a course, or the flat loop of a free ride. */
export function makeRoad(course: Course | null): Road {
  if (!course) {
    const [x, z] = bend(...circle(FREE_POINTS))
    return make(x, z, new Float64Array(FREE_POINTS).fill(FREE_ELEVATION_M), true, null, (m) => m)
  }
  const [x, z] = course.id === BENT_COURSE ? bend(course.x, course.z) : [course.x, course.z]
  const loop = closes(x, z, course.ele)
  const [px, pz, pe] = loop ? [x, z, course.ele] : runOut(x, z, course.ele)
  const finish = (course.ele.length - 1) * STEP_M
  return make(px, pz, pe, loop, finish, (m) => {
    // The course is done and the rider rides on: around again, or down the run-out until it ends.
    const over = Math.max(0, m - course.lengthM)
    if (over > 0) return finish + (loop ? over : Math.min(over, (RUN_OUT - 10) * STEP_M))
    const p = clamp(m, 0, course.lengthM)
    const i = segmentAt(course, p)
    const span = course.s[i + 1] - course.s[i]
    return (i + (span > 0 ? clamp((p - course.s[i]) / span, 0, 1) : 0)) * STEP_M
  })
}
