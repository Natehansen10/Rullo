/**
 * Makes one clean road of the line of a course.
 *
 * A course is where somebody went: out and back a few feet apart on the same road, a wrong turn and out again, a path
 * that meets itself at two heights. Drawn as it is, that is two roads in one place, land that covers one of them, and
 * a rider who spins round on the spot. So:
 * - where the rider stood still and the GPS did not, it goes straight on (`untangle`)
 * - a sharp corner gets round, and a short way in and out again goes (`unkink`)
 * - a stretch that is ridden again is found (`again`) and lies exactly on the road that is there already (`lay`)
 * - in a tight hairpin, and where the course goes back the way it came, there is a bend wide enough to ride (`wayRound`)
 * - where the arms of hairpins lie closer together than the road is wide, they move apart (`part`)
 * - where two stretches meet or cross they are at one height (`level`)
 *
 * The road is put down in the order it is ridden, so what a later stretch meets is where it will stay. Between its own
 * line and the road that is there it always goes over slowly, so the rider never jumps.
 *
 * Only the picture changes. Point k is still sample k of the course, so distance, grade and the trainer know nothing of it.
 */
import { clamp, lerp, ss } from './noise'

type Line = Float64Array
/** x, z and height. */
type Spot = [number, number, number]

/** Points of a course are this far apart along it, meters (STEP_M in course.ts). */
const STEP = 5
/** The tightest bend, radius in meters. The road is 11 m wide with its banks. */
const TIGHT_M = 10
/** Nearer than this along the road it is one stretch and not two, meters. */
const APART_M = 60
/** In and out again less far than this, in points, may be a wrong turn. Further, and it is where the course turns round. */
const ARM = 26
/** Half of the bend to turn round in, points. */
const TURN = 13
/** A stretch that is ridden again is at least this long, points. */
const LEAST = 12
/** How far off another stretch is looked for, meters. */
const REACH_M = 24
/** Stretches closer than this touch, so they need one height, meters. Further apart in height than this, one goes over the other. */
const TOUCH_M = 9.5
const OVER_M = 15
/** Closer than this the edge of one, with its bank, lies over the lane of the other, meters. */
const LIES_M = 9
/** Where one crosses another it is level with it this far to either side of its middle, meters. */
const ACROSS_M = 7
/** What two arms of hairpins need from middle to middle, meters, over how many points the road gives way to get it, and how far it goes at most. */
const ROOM_M = 11.5
const GIVE = 8
const MOVE_M = 25
/** From one arm round to the next is no further than this, meters. */
const HAIRPIN_M = 500

export interface Woven {
  x: Line
  z: Line
  e: Line
  /** For a point that lies on a road that was there already: which point of it, with a fraction. Otherwise -1. */
  twin: Line
  /** For any other point with an earlier stretch close by: which point of it, or -1, and how far off, meters. */
  by: Line
  off: Line
  /** Where the end lies on an earlier stretch: which point of the ride that is, and which way the ride went there. */
  end: { at: number; dir: number } | null
}

/** A smooth line through points: its value at f, a point number with a fraction. */
export function curve(a: Line, f: number, loop = false): number {
  const n = a.length
  const i = clamp(Math.floor(f), 0, n - 2)
  const t = f - i
  const q = a[i]
  const r = a[i + 1]
  const p = i > 0 ? a[i - 1] : loop ? a[n - 2] : q
  const s = i < n - 2 ? a[i + 2] : loop ? a[1] : r
  return q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)))
}

const between = (a: Spot, b: Spot, t: number): Spot => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const far = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** How tight the line bends at b, as a radius in meters. */
function radius(a: Spot, b: Spot, c: Spot): number {
  const [ux, uz, vx, vz] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]]
  return (far(a, b) + far(b, c)) / 2 / Math.max(1e-6, Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)))
}

/** Where the road turns round: the middle of it, and how many points to either side the bend takes. */
interface Tip {
  at: number
  half: number
}

/**
 * Where the line goes back on itself. `tips`: within a few meters, and it goes on back from there: a narrow hairpin or the
 * far end of an out and back. `round`: a hairpin a bike can ride round, so it stays as it is. `stubs`: after a short way out
 * and in again it goes on to somewhere else, a wrong turn, and `half` is how far that reaches.
 */
function turns(x: Line, z: Line, e: Line): { tips: Tip[]; round: Tip[]; stubs: Tip[] } {
  const n = x.length
  const tips: Tip[] = []
  const wide: Tip[] = []
  const stubs: Tip[] = []
  const gap = (a: number, b: number) => Math.hypot(x[a] - x[b], z[a] - z[b])
  /** The tightest it bends around point i. */
  const tight = (i: number) => {
    let least = 1e9
    for (let k = Math.max(1, i - 4); k <= Math.min(n - 2, i + 4); k++) least = Math.min(least, radius([x[k - 1], z[k - 1], 0], [x[k], z[k], 0], [x[k + 1], z[k + 1], 0]))
    return least
  }
  const way = (k: number) => {
    const a = clamp(k - 2, 0, n - 5)
    return Math.atan2(z[a + 4] - z[a], x[a + 4] - x[a])
  }
  const close = 22
  const found: number[] = []
  for (let i = 5, best = -1; i < n - 5; i++) {
    const d = gap(i - 5, i + 5)
    if (d < close && (best < 0 || d < gap(best - 5, best + 5))) best = i
    if (best < 0 || (d < close && i < n - 6)) continue
    // Where it goes on the same way the points just lie close together.
    if (Math.cos(way(best - 4) - way(best + 4)) < -0.3) found.push(best)
    best = -1
  }
  found.forEach((at, i) => {
    // Up a hill in short zigzags there is no room for anything wider, and they come out higher than they went in.
    const climb = (arm: number) => Math.abs(e[Math.min(n - 1, at + arm)] - e[Math.max(0, at - arm)])
    const many = [found[i - 1], found[i + 1]].some((o) => Math.abs(o - at) > 7 && Math.abs(o - at) < 32)
    const narrow = many && climb(8) > 2
    if (gap(at - 5, at + 5) > (narrow ? 9 : 12) && tight(at) > (narrow ? 3 : 5.5)) {
      wide.push({ at, half: 6 })
      return
    }
    let arm = 5
    // The arms are not as long to the foot, so a few points either way count.
    for (let near = true; near && arm < ARM && at + arm + 1 < n; ) {
      near = false
      for (let k = arm - 4; k <= arm + 4; k++) if (at - k >= 0 && gap(at - k, at + arm + 1) < 12) near = true
      if (near) arm++
    }
    const back = Math.cos(way(Math.max(2, at - arm - 6)) - way(Math.min(n - 3, at + arm + 6)))
    // Without getting away from there it is only the GPS that wanders.
    const away = Math.max(gap(at, Math.max(0, at - arm)), gap(at, Math.min(n - 1, at + arm))) > arm * 2
    if ((away && (arm >= ARM || back < -0.6)) || (many && climb(arm) > 3)) tips.push({ at, half: TURN })
    else stubs.push({ at, half: arm + 8 })
  })
  // A bend on the way out of a wrong turn goes with it.
  const round = wide.filter((t) => !stubs.some((s) => Math.abs(t.at - s.at) < s.half))
  // Hairpins close after one another share the road between them.
  const all = [...tips, ...round].sort((a, b) => a.at - b.at)
  all.forEach((t, k) => {
    if (round.includes(t)) return
    const room = Math.min(t.at - 1, n - 2 - t.at, ...[all[k - 1], all[k + 1]].map((o) => (!o ? n : Math.abs(o.at - t.at) - (round.includes(o) ? o.half : Math.abs(o.at - t.at) / 2))))
    t.half = Math.min(TURN, Math.floor(room))
  })
  return { tips: tips.filter((t) => t.half > 3), round, stubs }
}

/** The tips of sharp corners, and of short ways in and out again, draw back until a bike could ride round them. */
function drawBack(line: Spot[]): Spot[] {
  let p = line
  for (let pass = 0; pass < 800; pass++) {
    let sharp = false
    const moved = p.map((b, i): Spot => {
      if (i === 0 || i === p.length - 1) return b
      const r = radius(p[i - 1], b, p[i + 1])
      if (r >= TIGHT_M) return b
      if (r < TIGHT_M * 0.9) sharp = true
      return between(b, between(p[i - 1], p[i + 1], 0.5), 0.5)
    })
    if (!sharp) break
    // Points that have come together are one.
    let last = moved[0]
    p = moved.filter((b, i) => {
      if (i > 0 && i < moved.length - 1 && far(b, last) < STEP / 2) return false
      last = b
      return true
    })
  }
  return p
}

/** The same line, with its points an even 5 m apart. */
function even(p: Spot[]): Spot[] {
  const along = [0]
  for (let i = 1; i < p.length; i++) along.push(along[i - 1] + far(p[i], p[i - 1]))
  const total = along[p.length - 1]
  const m = Math.max(1, Math.round(total / STEP))
  const out: Spot[] = []
  for (let k = 0, j = 0; k <= m; k++) {
    const want = (k / m) * total
    while (j < p.length - 2 && along[j + 1] < want) j++
    out.push(between(p[j], p[j + 1], clamp((want - along[j]) / (along[j + 1] - along[j] || 1), 0, 1)))
  }
  return out
}

/** The most it goes up or down from one point to the next, meters. */
const steepest = (p: Spot[]) => p.reduce((most, b, i) => (i ? Math.max(most, Math.abs(b[2] - p[i - 1][2])) : 0), 0)

/** A place where points of the line are gone, and how many. */
interface Cut {
  at: number
  gone: number
}

/** Puts the points back on a line that got shorter. A long stretch on both sides of every cut makes up for it, so nobody sees the rider slow down. */
function spread(x: Line, z: Line, e: Line, q: Spot[], cuts: Cut[]): void {
  const n = x.length
  // How many points are gone at point k, and then by point k. Each cut comes in slowly, over four times its own length or more.
  const gone = new Float64Array(n)
  for (const c of cuts) {
    const near = cuts.reduce((sum, o) => sum + (Math.abs(o.at - c.at) < 200 ? o.gone : 0), 0)
    const wide = Math.min((n - 1) / 2, Math.max(30, 4 * near))
    const mid = clamp(c.at, wide, n - 1 - wide)
    const part = (k: number) => {
      const t = clamp((k - mid) / wide, -1, 1)
      return (1 + t) / 2 + Math.sin(Math.PI * t) / (2 * Math.PI)
    }
    for (let k = Math.max(1, Math.floor(mid - wide)); k <= Math.min(n - 1, mid + wide + 1); k++) gone[k] += c.gone * (part(k) - part(k - 1))
  }
  // With very much gone all of the road makes up for it, or the rider would stand still in places.
  const mean = gone.reduce((a, b) => a + b, 0) / (n - 1)
  const peak = gone.reduce((a, b) => Math.max(a, b), 0)
  const all = clamp((peak - Math.max(0.5, 1.1 * mean)) / (peak - mean || 1), 0, 1)
  for (let k = 1; k < n; k++) gone[k] = gone[k - 1] + lerp(gone[k], mean, all)
  ;[x, z, e].forEach((a, j) => {
    const from = Float64Array.from(q, (s) => s[j])
    for (let k = 0; k < n; k++) a[k] = curve(from, k - gone[k])
  })
}

/** While the rider stood still the GPS did not: the line wanders about in one place. It goes straight on there, and at either end of a ride that is no loop it starts later or stops sooner. */
export function untangle(course: [Line, Line, Line], loop: boolean): [Line, Line, Line] {
  const [x, z, e] = course
  const n = x.length
  const q: Spot[] = []
  const cuts: Cut[] = []
  const drops: [number, number][] = []
  for (let i = 0; i < n; i++) {
    q.push([x[i], z[i], e[i]])
    let j = i
    while (j + 1 < n && Math.hypot(x[j + 1] - x[i], z[j + 1] - z[i]) < 10) j++
    if (j - i < 8) continue
    if (!loop && (i === 0 || j === n - 1)) {
      cuts.push({ at: (i + j) / 2, gone: j - i })
      if (j === n - 1) break
      q.pop()
      i = j - 1
      continue
    }
    const steps = Math.max(1, Math.round(Math.hypot(x[j] - x[i], z[j] - z[i]) / STEP))
    for (let m = 1; m < steps; m++) q.push(between([x[i], z[i], e[i]], [x[j], z[j], e[i]], m / steps))
    // The height wandered too. The road before and after takes up half of that each.
    drops.push([q.length, (e[j] - e[i]) / 2])
    cuts.push({ at: (i + j) / 2, gone: j - i - steps })
    i = j - 1
  }
  for (const [at, step] of drops) {
    const long = Math.max(16, 20 * Math.abs(step))
    for (let k = Math.max(0, Math.ceil(at - long)); k < Math.min(q.length, at + long); k++) q[k][2] += k < at ? step * (1 - ss(0, long, at - k)) : -step * (1 - ss(0, long, k - at))
  }
  if (!cuts.length || q.length < 2 * LEAST) return course
  const out: [Line, Line, Line] = [x.slice(), z.slice(), e.slice()]
  spread(...out, q, cuts)
  return out
}

/** Takes the sharp corners and the wrong turns out. */
function unkink(x: Line, z: Line, e: Line): void {
  const n = x.length
  const spot = (k: number): Spot => [x[k], z[k], e[k]]
  const { tips, round, stubs } = turns(x, z, e)
  const stay = [...tips, ...round]
  const windows: { from: number; to: number; at: number }[] = []
  for (let k = 1; k < n - 1; k++) {
    if (radius(spot(k - 1), spot(k), spot(k + 1)) >= TIGHT_M * 0.9 || stay.some((t) => Math.abs(t.at - k) < t.half)) continue
    let from = Math.max(0, k - ARM - 20)
    let to = Math.min(n - 1, k + ARM + 20)
    for (const t of stay) {
      if (t.at < k) from = Math.max(from, t.at + t.half)
      else to = Math.min(to, t.at - t.half)
    }
    const last = windows[windows.length - 1]
    if (last && from < last.to) Object.assign(last, { to, at: (last.at + k) / 2 })
    else if (to - from > 4) windows.push({ from, to, at: k })
  }
  if (!windows.length) return

  const q = Array.from(x, (_, k) => spot(k))
  const cuts: Cut[] = []
  for (const w of windows.reverse()) {
    let p = even(drawBack(q.slice(w.from, w.to + 1)))
    const gone = w.to - w.from - (p.length - 1)
    const end = p.length - 1
    // Where a way in and out is gone it leaves a nick, and a step in height.
    const nicks = stubs.filter((s) => s.at > w.from && s.at < w.to).map((s) => ((s.at - w.from) / (w.to - w.from)) * end)
    const soft = (i: number) => ss(0, 24, Math.min(i, end - i)) * Math.max(0, ...nicks.map((at) => ss(40, 16, Math.abs(at - i))))
    // Round off what the even steps left, and the nicks more than that.
    for (let pass = nicks.length ? 60 : 2; pass > 0; pass--)
      p = p.map((b, i): Spot => {
        if (i === 0 || i === end) return b
        const m = between(b, between(p[i - 1], p[i + 1], 0.5), 0.5 * (pass < 3 ? 1 : soft(i)))
        return pass > 24 ? [b[0], b[1], m[2]] : m
      })
    // A wall is left: what went was no corner and no wrong turn, but road up a hill.
    if (steepest(p) > Math.max(1.5, 1.2 * steepest(q.slice(w.from, w.to + 1)))) continue
    q.splice(w.from, w.to - w.from + 1, ...p)
    if (gone > 0) cuts.push({ at: w.at, gone })
  }
  spread(x, z, e, q, cuts)
}

/** The points of a line by where they are, to find the ones close to a place. Points are given to it in order. */
class Squares {
  private readonly cells = new Map<number, number[]>()

  constructor(
    private readonly x: Line,
    private readonly z: Line,
  ) {}

  private key(x: number, z: number): number {
    return Math.floor(x / REACH_M) * 73856093 + Math.floor(z / REACH_M)
  }
  add(k: number): void {
    const key = this.key(this.x[k], this.z[k])
    const had = this.cells.get(key)
    if (had) had.push(k)
    else this.cells.set(key, [k])
  }
  /** The ones within REACH_M of point j. */
  near(j: number): number[] {
    const { x, z } = this
    const out: number[] = []
    for (let p = -1; p <= 1; p++)
      for (let q = -1; q <= 1; q++)
        for (const k of this.cells.get(this.key(x[j] + p * REACH_M, z[j] + q * REACH_M)) ?? [])
          if (Math.hypot(x[k] - x[j], z[k] - z[j]) < REACH_M) out.push(k)
    return out
  }
}

/** The closest place to (px, pz) on the line from point a to point b: which point, with a fraction, and how far off. */
function foot(x: Line, z: Line, px: number, pz: number, a: number, b: number): [number, number] {
  let at = a
  let off = 1e9
  for (let k = Math.max(0, Math.floor(a)); k < Math.min(x.length - 1, Math.ceil(b)); k++) {
    const vx = x[k + 1] - x[k]
    const vz = z[k + 1] - z[k]
    const t = clamp(((px - x[k]) * vx + (pz - z[k]) * vz) / (vx * vx + vz * vz || 1), 0, 1)
    const d = Math.hypot(x[k] + vx * t - px, z[k] + vz * t - pz)
    if (d < off) [at, off] = [k + t, d]
  }
  return [at, off]
}

/** How far along each point is, meters over the ground. */
function lengths(x: Line, z: Line): Line {
  const s = new Float64Array(x.length)
  for (let k = 1; k < s.length; k++) s[k] = s[k - 1] + Math.hypot(x[k] - x[k - 1], z[k] - z[k - 1])
  return s
}

/** The middle of the numbers around each one. Past the ends the line is taken to go straight on. */
function evenOut(a: number[], half: number): number[] {
  const end = a.length - 1
  const at = (i: number) => (i < 0 ? 2 * a[0] - a[Math.min(end, -i)] : i > end ? 2 * a[end] - a[Math.max(0, 2 * end - i)] : a[i])
  return a.map((_, i) => {
    let sum = 0
    for (let k = i - half; k <= i + half; k++) sum += at(k)
    return sum / (2 * half + 1)
  })
}

/** A stretch that is ridden again: its first and last point, for each of them which point of the ride before it lies on, and which way the ride went there. */
interface Again {
  from: number
  to: number
  on: number[]
  dir: number
}

/**
 * Finds the stretches that are ridden again, and follows each for as long as it lasts: the whole way back, every lap, a
 * turn at the same place too. Also says which places to turn round are new, and get a bend of their own.
 */
function again(x: Line, z: Line, e: Line, loop: boolean, tips: Tip[]): { runs: Again[]; bends: Tip[] } {
  const n = x.length
  const s = lengths(x, z)
  const squares = new Squares(x, z)
  const apart = (j: number, f: number) => {
    const d = s[j] - curve(s, f)
    return loop ? Math.min(d, s[n - 1] - d) : d
  }
  /** Which way it goes at a point, and whether it goes the same way at another: 1, or -1 for the other way. */
  const [hx, hz] = [x, z].map((a) => Float64Array.from(a, (_, k) => a[Math.min(n - 1, k + 3)] - a[Math.max(0, k - 3)]))
  for (let k = 0; k < n; k++) {
    const l = Math.hypot(hx[k], hz[k]) || 1
    hx[k] /= l
    hz[k] /= l
  }
  const way = (j: number, f: number) => {
    const k = clamp(Math.round(f), 0, n - 1)
    return hx[j] * hx[k] + hz[j] * hz[k]
  }
  // The further along the road, the surer it is that the two are one road and not two arms of a bend.
  const room = (j: number, f: number) => Math.min(17, 1.5 + 0.03 * apart(j, f))
  // One above the other on a hillside, they are two roads. In the very same place they are one, and a GPS is bad at heights.
  const high = (j: number, f: number, off: number) =>
    Math.abs(e[j] - curve(e, clamp(f, 0, n - 1))) > lerp(Math.min(40, 12 + 0.01 * apart(j, f)), 12 - off / 2, ss(6, 9, off))

  /** Every earlier stretch that point j may lie on. */
  const starts = (j: number, least: number): { at: number; dir: number; off: number }[] => {
    const near = squares.near(j).filter((k) => Math.abs(way(j, k)) > 0.85 && apart(j, k) > APART_M)
    near.sort((a, b) => a - b)
    const out: { at: number; dir: number; off: number }[] = []
    for (let a = 0, b = 0; a < near.length; a = b + 1) {
      for (b = a; b + 1 < near.length && near[b + 1] - near[b] <= 4; ) b++
      const [at, off] = foot(x, z, x[j], z[j], near[a] - 1, near[b] + 1)
      if (off <= Math.max(least, room(j, at)) && apart(j, at) > APART_M && !high(j, at, off)) out.push({ at, off, dir: Math.sign(way(j, at)) })
    }
    // The same way first, and the last time first: laps and hill repeats then go on and on.
    return out.sort((a, b) => b.dir - a.dir || b.at - a.at)
  }

  /** Goes along with an earlier stretch from point j on. `off`: how far off it is at every point. */
  const follow = (j: number, start: { at: number; dir: number; off: number }): Again & { off: number[] } => {
    const { dir } = start
    const on = [start.at]
    const offs = [start.off]
    const fits = (i: number, [at, off]: [number, number]) => off <= 1.5 * room(i, at) && way(i, at) * dir > 0.5 && !high(i, at, off)
    /** The part of the road there from f on, so many points. */
    const look = (i: number, f: number, far: number) => foot(x, z, x[i], z[i], dir > 0 ? f : f - far, dir > 0 ? f + far : f)
    let f = start.at
    let to = j
    for (let i = j + 1; i < n && (dir > 0 || f > 0.01); i++) {
      const k = clamp(Math.round(f), 1, n - 2)
      const step = Math.max(1, (s[k + 1] - s[k - 1]) / 2)
      const go = (Math.max(0, dir * ((x[i] - x[i - 1]) * hx[k] + (z[i] - z[i - 1]) * hz[k])) / step) * dir
      let found = look(i, f, Math.abs(go) + 3)
      // It turned round a little earlier than the last time, so it is on the way back there already.
      const turn = tips.find((t) => (t.at - f) * dir > -2 && (t.at - f) * dir < 9)
      if (turn && !fits(i, found)) found = look(i, turn.at, 24)
      if (fits(i, found) && apart(i, found[0]) > APART_M * 0.8) {
        to = i
        f = found[0]
        offs.push(found[1])
      } else {
        f = clamp(f + go, 0, n - 1)
        offs.push(1e9)
      }
      on.push(f)
      // Lost for a while it may be back, above all where one of the two goes a little further before it turns.
      if (i - to > (turn || tips.some((t) => Math.abs(t.at - f) < 9) ? 20 : 6)) break
    }
    return { from: j, to, on: on.slice(0, to - j + 1), dir, off: offs }
  }

  const runs: Again[] = []
  const bends: Tip[] = []
  let tip = 0
  for (let j = 0, next = 0; j < n; j++) {
    // Where it turns round nothing starts, but right after it may: the way back.
    const t = tips[tip]
    const back = t && j > t.at - t.half
    if (back) {
      bends.push(t)
      j = t.at + t.half
      tip++
    }
    while (next < j && s[j] - s[next] > APART_M) squares.add(next++)
    let best: (Again & { off: number[] }) | null = null
    for (const start of starts(j, back ? 12 : 0)) {
      const r = follow(j, start)
      if (!best || r.to - r.from > (best.to - best.from) * 1.1) best = r
      if (best.to === n - 1) break
    }
    if (!best) continue
    const r = best
    const off = (i: number) => r.off[i - j]
    // Where the two come together, and where they part, they are one road from where they stop getting closer.
    if (!back) while (r.to - r.from > 3 && off(r.from) - off(r.from + 3) > 0.6) r.from++
    // The last bit of a ride is not another road.
    if (n - 1 - r.to <= LEAST) for (; r.to < n - 1; r.to++) r.on.push(Math.max(0, r.on[r.on.length - 1] + r.dir))
    else while (r.to - r.from > 3 && off(r.to) - off(r.to - 3) > 0.6) r.to--
    const lies = (i: number) => r.on[i - j]
    // It may turn round in the bend that is there, but not start or end in one.
    const inBend = (f: number) => bends.some((b) => Math.abs(f - b.at) < b.half)
    for (let i = tip; i < tips.length && tips[i].at - tips[i].half < r.to; i++) {
      const own = tips[i]
      const same = own.at + own.half <= r.to && own.at - own.half >= r.from && tips.some((b) => b.at < own.at && Math.abs(b.at - lies(own.at)) < 9)
      if (!same) r.to = own.at - own.half
    }
    while (r.to > r.from && r.to < n - 1 && inBend(lies(r.to))) r.to--
    while (r.to > r.from && inBend(lies(r.from))) r.from++
    if (r.to - r.from < LEAST) continue
    const on = evenOut(r.on.slice(r.from - j, r.to - j + 1), 20).map((f, i) => clamp(f, 0, r.from + i - LEAST))
    runs.push({ from: r.from, to: r.to, on, dir: r.dir })
    while (tip < tips.length && tips[tip].at < r.to) tip++
    j = r.to
  }
  return { runs, bends }
}

/** A bend to turn round in, from point a to point b: a little to the right first, then wide round by the left. */
function wayRound(x: Line, z: Line, a: number, b: number): void {
  const n = b - a
  const from = Math.atan2(z[a] - z[a - 1], x[a] - x[a - 1])
  const dx = x[b] - x[a]
  const dz = z[b] - z[a]
  const aside = dz * Math.cos(from) - dx * Math.sin(from)
  // Coming back to the right of where it left, it goes round the other way.
  const side = aside > 3 ? -1 : 1
  const turn = Math.atan2(z[b + 1] - z[b], x[b + 1] - x[b]) - from
  const all = side * (turn * side - 2 * Math.PI * Math.ceil((turn * side) / (2 * Math.PI)))
  const walk = (swing: number) => {
    const p: [number, number][] = [[x[a], z[a]]]
    for (let m = 0; m < n; m++) {
      const t = (m + 0.5) / n
      const h = from + all * t + side * swing * Math.sin(2 * Math.PI * t)
      p.push([p[m][0] + STEP * Math.cos(h), p[m][1] + STEP * Math.sin(h)])
    }
    return p
  }
  // How far it first goes the other way decides how far to the side it ends up.
  let lo = 0
  let hi = 1.7
  for (let i = 0; i < 30; i++) {
    const end = walk((lo + hi) / 2)[n]
    const got = (end[1] - z[a]) * Math.cos(from) - (end[0] - x[a]) * Math.sin(from)
    if (side * (got - aside) < 0) lo = (lo + hi) / 2
    else hi = (lo + hi) / 2
  }
  const p = walk((lo + hi) / 2)
  const [ex, ez] = [x[b] - p[n][0], z[b] - p[n][1]]
  for (let m = 1; m < n; m++) {
    x[a + m] = p[m][0] + ex * ss(0, n, m)
    z[a + m] = p[m][1] + ez * ss(0, n, m)
  }
}

/** Puts the road down. Returns for each point which point it lies on, or -1. */
function lay(x: Line, z: Line, runs: Again[], bends: Tip[], loop: boolean): Line {
  const n = x.length
  const twin = new Float64Array(n).fill(-1)
  /** 1: it is only close to its twin, not in the same place. */
  const rough = new Uint8Array(n)
  const [ownX, ownZ] = [x.slice(), z.slice()]
  /** The point of the road that is drawn at point f of the ride, and whether that is the very same place. */
  const root = (f: number): [number, boolean] => {
    const k = Math.min(n - 2, Math.floor(f))
    const [p, q] = [twin[k], twin[k + 1]]
    if (p < 0 || q < 0) return [f, true]
    // Not where a lap begins again.
    return Math.abs(q - p) < 3 ? [lerp(p, q, f - k), !rough[k] && !rough[k + 1]] : [p, false]
  }
  const spot = (f: number): [number, number] => {
    const [g, same] = root(f)
    return [curve(x, same ? g : f, loop), curve(z, same ? g : f, loop)]
  }
  /** How far point j has to go from its own line to lie on point f, meters east and south. */
  const shift = (j: number, f: number): [number, number] => {
    const [px, pz] = spot(f)
    return [px - ownX[j], pz - ownZ[j]]
  }
  /** It does that over this many points: the further, the longer. */
  const ramp = (d: [number, number]) => Math.max(3, Math.round(3 + 2 * Math.hypot(...d)))
  const turned = [...bends]

  let was: Again | null = null
  for (const r of [...runs, null]) {
    if (was && r)
      // One right after the other: less of both, until there is room to go over from one to the other.
      for (;;) {
        const gap = r.from - was.to
        const [[ax, az], [bx, bz]] = [shift(was.to, was.on[was.to - was.from]), shift(r.from, r.on[0])]
        if (Math.hypot(ax - bx, az - bz) <= Math.min(0.4 * gap * gap, 1.2 * gap) || was.to - was.from < 4 || r.to - r.from < 4) break
        twin[was.to--] = -1
        r.from++
        r.on.shift()
      }
    const last = was ? was.to : -1
    const next = r ? r.from : n
    const a = was ? shift(was.to, was.on[was.to - was.from]) : ([0, 0] as [number, number])
    // At the end of the ride there is nothing to go over to.
    const out = r ? Math.min(next - last, ramp(a)) : ramp(a)
    for (let k = last + 1; k < next; k++) {
      const w = was ? 1 - ss(0, out, k - last) : 0
      x[k] = ownX[k] + a[0] * w
      z[k] = ownZ[k] + a[1] * w
    }
    if (r || loop) {
      // A loop ends where it began.
      const end = r ? next : n - 1
      const f = r ? r.on[0] : 0
      const b: [number, number] = r || last < n - 1 ? shift(end, f) : [0, 0]
      if (!r) [b[0], b[1]] = [b[0] - (x[end] - ownX[end]), b[1] - (z[end] - ownZ[end])]
      const into = Math.min(was ? end - last : 1e9, ramp(b), r ? end - Math.ceil(f) - 3 : 1e9)
      for (let k = Math.max(last + 1, end - into + 1); k < (r ? end : n); k++) {
        const w = 1 - ss(0, into, end - k)
        x[k] += b[0] * w
        z[k] += b[1] * w
      }
    }
    const put = (from: number, to: number) => {
      if (r)
        for (let j = from; j <= Math.min(r.to, to); j++) {
          const f = r.on[j - r.from]
          const [at, same] = root(f)
          ;[x[j], z[j]] = spot(f)
          twin[j] = at
          rough[j] = same ? 0 : 1
        }
    }
    put(next, next + 2)
    while (turned.length && turned[0].at < next) {
      const t = turned.shift() as Tip
      wayRound(x, z, t.at - t.half, t.at + t.half)
    }
    put(next + 3, n)
    if (r && loop && r.to === n - 1) {
      // Every lap ends where the first one began.
      const end = r.on.length - 1
      let [best, least] = [r.on[end], 1e9]
      for (let f = Math.max(0, r.on[end] - 9); f <= Math.min(n - 1 - LEAST, r.on[end] + 9); f += 0.05) {
        const [px, pz] = spot(f)
        const d = Math.hypot(px - x[0], pz - z[0])
        if (d < least) [best, least] = [f, d]
      }
      if (least > 1) {
        // It passes beside the start there, so the last bit has a road of its own.
        const own = Math.min(end - 4, 2 * ramp([least, 0]))
        for (let i = 0; i < own; i++) twin[r.to--] = -1
      } else {
        const miss = best - r.on[end]
        const over = Math.min(50, end)
        for (let i = 0; i < over; i++) r.on[end - i] += miss * (1 - ss(0, over, i))
        put(n - over, n)
      }
    }
    was = r
  }
  if (loop) [x[n - 1], z[n - 1]] = [x[0], z[0]]
  return twin
}

/** Two arms of hairpins that come close and go apart again: the points of the later one, the place on the other that each is next to, and the side they belong on, 1 or -1. */
interface Pair {
  from: number
  on: number[]
  side: number
}

/** The way to the right of the road at point f. */
function right(x: Line, z: Line, f: number): [number, number] {
  const k = clamp(Math.floor(f), 1, x.length - 3)
  const dx = x[k + 2] - x[k - 1]
  const dz = z[k + 2] - z[k - 1]
  const l = Math.hypot(dx, dz) || 1
  return [-dz / l, dx / l]
}
/** How far point j is to the right of the road at point f, meters. */
function aside(x: Line, z: Line, j: number, f: number): number {
  const [rx, rz] = right(x, z, f)
  const k = Math.min(x.length - 2, Math.floor(f))
  return (x[j] - lerp(x[k], x[k + 1], f - k)) * rx + (z[j] - lerp(z[k], z[k + 1], f - k)) * rz
}

/** Finds all that come within REACH_M. Not where the two cross for good, nor where one goes over onto the other: there is no side to go to. And not laps, which go the same way. */
function pairs(x: Line, z: Line, twin: Line): Pair[] {
  const n = x.length
  const s = lengths(x, z)
  const squares = new Squares(x, z)
  const out: Pair[] = []
  /** The ones that go on up to here. `off`: how far to the right at each point. */
  let open: { from: number; on: number[]; off: number[] }[] = []
  const shut = (q: (typeof open)[number]) => {
    const [a, b] = [q.off[0], q.off[q.off.length - 1]]
    // Where they are closest: further on one of them may have gone round its next bend already.
    const close = q.off.reduce((m, d, i) => (Math.abs(d) < Math.abs(q.off[m]) ? i : m), 0)
    const [j, k] = [q.from + close, q.on[close]]
    const [[ax, az], [bx, bz]] = [right(x, z, j), right(x, z, k)]
    // Apart at both ends, on the same side, and not so far over on the other one that it is no mistake of the GPS.
    if (a * b <= 0 || Math.min(Math.abs(a), Math.abs(b)) < 5 || q.off.some((d) => d * Math.sign(a) < -ROOM_M)) return
    if (ax * bx + az * bz < 0 && s[j] - curve(s, k) < HAIRPIN_M) out.push({ from: q.from, on: q.on, side: Math.sign(a) })
  }
  for (let j = 0, next = 0; j < n; j++) {
    for (; next < j && s[j] - s[next] > APART_M; next++) if (twin[next] < 0) squares.add(next)
    const near = twin[j] >= 0 ? [] : squares.near(j).sort((a, b) => a - b)
    const on: typeof open = []
    for (let a = 0, b = 0; a < near.length; a = b + 1) {
      for (b = a; b + 1 < near.length && near[b + 1] - near[b] <= 4; ) b++
      const [k] = foot(x, z, x[j], z[j], near[a] - 1, Math.min(next, near[b] + 1))
      // Before the first point of the ride, or so near along the road that it is the same bend, it is not beside anything.
      if (k < 0.5 || k > next - 0.5) continue
      const q = open.find((o) => !on.includes(o) && Math.abs(o.on[o.on.length - 1] - k) < 7) ?? { from: j, on: [], off: [] }
      q.on.push(k)
      q.off.push(aside(x, z, j, k))
      on.push(q)
    }
    for (const q of open) if (!on.includes(q)) shut(q)
    open = on
  }
  open.forEach(shut)
  return out
}

/**
 * Makes room. On a steep hill hairpins lie closer together than they are wide here, and a GPS puts them closer still, so
 * one road would hang over the next. Both move aside, and the road before and after gives way with them. A road that is
 * ridden again stays where it is. Returns whether anything moved.
 */
function part(x: Line, z: Line, twin: Line, loop: boolean): boolean {
  const n = x.length
  const all = pairs(x, z, twin)
  if (!all.length) return false
  /** How far each point can move, meters. Not at all where one stretch lies on another, nor where a loop closes, and little close to there. */
  const room = new Float64Array(n).fill(MOVE_M)
  const hold = (k: number) => (room[clamp(k, 0, n - 1)] = 0)
  for (let k = 0; k < n; k++) if (twin[k] >= 0) [k, Math.floor(twin[k]), Math.ceil(twin[k])].forEach(hold)
  if (loop) [0, n - 1].forEach(hold)
  for (let k = 1; k < n; k++) room[k] = Math.min(room[k], room[k - 1] + 1.2)
  for (let k = n - 2; k >= 0; k--) room[k] = Math.min(room[k], room[k + 1] + 1.2)
  const [ownX, ownZ] = [x.slice(), z.slice()]

  /** How far each point has to go, added up, and for how many others. Then the same, spread out along the road. */
  const [px, pz, many, gx, gz] = [0, 0, 0, 0, 0].map(() => new Float64Array(n))
  const soft = Array.from({ length: 2 * GIVE + 1 }, (_, m) => (Math.cos((Math.PI * (m - GIVE)) / (GIVE + 1)) + 1) / 2 / (GIVE + 1))
  for (let pass = 0; pass < 80; pass++) {
    let most = 0
    const pushed: number[] = []
    const push = (k: number, vx: number, vz: number) => {
      if (!many[k]++) pushed.push(k)
      px[k] += vx
      pz[k] += vz
    }
    for (const q of all)
      for (let i = 0; i < q.on.length; i++) {
        const j = q.from + i
        const [f] = foot(x, z, x[j], z[j], q.on[i] - 3, q.on[i] + 3)
        q.on[i] = f
        const k = Math.round(f)
        const lack = ROOM_M - aside(x, z, j, f) * q.side
        const both = room[j] + room[k]
        if (lack <= 0 || both < 1) continue
        most = Math.max(most, lack)
        const go = (q.side * lack) / both
        const [rx, rz] = right(x, z, f)
        push(j, rx * go * room[j], rz * go * room[j])
        push(k, -rx * go * room[k], -rz * go * room[k])
      }
    if (most < 0.15) return pass > 0
    for (const k of pushed) {
      for (let m = Math.max(0, k - GIVE); m <= Math.min(n - 1, k + GIVE); m++) {
        gx[m] += (px[k] / many[k]) * soft[m - k + GIVE]
        gz[m] += (pz[k] / many[k]) * soft[m - k + GIVE]
      }
      px[k] = pz[k] = many[k] = 0
    }
    for (const p of pushed)
      for (let k = Math.max(0, p - GIVE); k <= Math.min(n - 1, p + GIVE); k++) {
        const [dx, dz] = [x[k] + gx[k] - ownX[k], z[k] + gz[k] - ownZ[k]]
        const all = Math.min(1, room[k] / (Math.hypot(dx, dz) || 1))
        x[k] = ownX[k] + dx * all
        z[k] = ownZ[k] + dz * all
        gx[k] = gz[k] = 0
      }
  }
  return true
}
/** For every point after `from` that lies on no other, the closest stretch that was there before it: which point of that, or -1, and how far off. */
function beside(x: Line, z: Line, twin: Line, loop: boolean, from = 0): { by: Line; off: Line } {
  const n = x.length
  const by = new Float64Array(n).fill(-1)
  const off = new Float64Array(n).fill(1e9)
  const s = lengths(x, z)
  const squares = new Squares(x, z)
  for (let j = 0, next = 0; j < n; j++) {
    for (; next < j && s[j] - s[next] > APART_M; next++) if (twin[next] < 0) squares.add(next)
    if (twin[j] >= 0 || j < from) continue
    let [best, least] = [-1, REACH_M]
    for (const k of squares.near(j)) {
      const d = Math.hypot(x[k] - x[j], z[k] - z[j])
      if (d < least && !(loop && s[n - 1] - s[j] + s[k] < APART_M)) [best, least] = [k, d]
    }
    if (best >= 0) [by[j], off[j]] = foot(x, z, x[j], z[j], best - 1, Math.min(next, best + 1))
  }
  return { by, off }
}

/** Where the ride after `from` crosses road that is there already: the point just before, how far on to the next one that is, and the place on the other. Not where a loop closes. */
function crossings(x: Line, z: Line, twin: Line, loop: boolean, from: number): [number, number, number][] {
  const n = x.length
  const squares = new Squares(x, z)
  const out: [number, number, number][] = []
  for (let j = 6; j < n - 1; j++) {
    if (twin[j - 6] < 0) squares.add(j - 6)
    if ((twin[j] >= 0 && twin[j + 1] >= 0) || j < from) continue
    const [ax, az] = [x[j + 1] - x[j], z[j + 1] - z[j]]
    for (const q of squares.near(j)) {
      if (loop && n - 1 - j + q < 12) continue
      const [bx, bz] = [x[q + 1] - x[q], z[q + 1] - z[q]]
      const [dx, dz] = [x[q] - x[j], z[q] - z[j]]
      const turn = ax * bz - az * bx
      const t = (dx * bz - dz * bx) / turn
      const u = (dx * az - dz * ax) / turn
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push([j, t, q + u])
    }
  }
  return out
}

/** Brings stretches that meet to one height, the later one to that of the earlier one. The road rises or drops to it slowly, before and after. Up to `from` that is done. */
function level(x: Line, z: Line, e: Line, twin: Line, by: Line, off: Line, loop: boolean, from = 0): void {
  const n = e.length
  const own = e.slice()
  const on = Float64Array.from(twin, (t, j) => (t >= 0 ? t : off[j] < TOUCH_M ? by[j] : -1))
  // The whole of a stretch that goes over another one does, not the middle of it only.
  for (let a = 0, b = 0; a < n; a = b + 1) {
    let most = 0
    for (b = a; b < n && on[b] >= 0; b++) if (twin[b] < 0) most = Math.max(most, Math.abs(curve(own, on[b]) - own[b]))
    if (most > OVER_M) for (let j = a; j < b; j++) if (twin[j] < 0) on[j] = -1
  }
  if (loop && on[n - 1] < 0) on[n - 1] = 0
  /** For the points that go across another one: which crossing that is. */
  const meets = crossings(x, z, twin, loop, from)
  const across = new Int32Array(n).fill(-1)
  meets.forEach(([j, , f], c) => {
    for (const way of [-1, 1])
      for (let k = way < 0 ? j : j + 1, g = f; k >= from && k < n && Math.abs(k - j) < 14 && twin[k] < 0; k += way) {
        const [at, far] = foot(x, z, x[k], z[k], g - 3, Math.min(g + 3, k - 5))
        if (far > ACROSS_M) break
        on[k] = g = at
        across[k] = c
      }
  })
  /** The next point that there is no way round, for each. */
  const firm = new Int32Array(n + 1).fill(n)
  for (let j = n - 1; j >= 0; j--) firm[j] = twin[j] >= 0 || across[j] >= 0 ? j : firm[j + 1]
  /** The crossings where it goes over or under the other one. */
  const over = new Map<number, boolean>()
  const long = (d: number) => Math.max(24, 14 * Math.abs(d))

  /** The last point that had to go to another height, and how far. */
  let last = from - 1
  let was = 0
  for (let j = from; j <= n; j++) {
    if (j < n && on[j] < 0) continue
    const gap = j - last
    const c = j < n ? across[j] : -1
    if (c >= 0) {
      const [at, t, f] = meets[c]
      const left = (k: number) => (last < 0 ? 0 : was * (1 - ss(0, long(was), k - last)))
      if (!over.has(c)) over.set(c, Math.abs(lerp(own[at], own[at + 1], t) + left(at + t) - curve(e, f)) > OVER_M)
      if (over.get(c)) {
        // It stays as high as it is there, also when it has to go to another height soon after.
        const stay = left(j)
        for (let k = last + 1; k <= j; k++) e[k] = own[k] + left(k)
        last = j
        was = stay
        continue
      }
    }
    // It rises after the place it goes to. In a small loop that is only just behind it, so until then it stays as it was.
    const room = j < n ? Math.max(1, j - on[j] - 3) : 1e9
    const tight = room < Math.min(gap, 12)
    const out = j < n && !tight ? Math.min(gap, long(was)) : long(was)
    for (let k = last + 1; k < j; k++) e[k] = own[k] + (last < 0 ? 0 : was * (1 - ss(0, out, k - last)))
    if (j === n) break
    let move = curve(e, on[j], loop && on[j] === 0) - own[j]
    const most = Math.min(gap, room)
    if (twin[j] < 0 && c < 0) {
      // Two that only touch, and that it cannot reach without a wall: the land makes room there instead. Where one would lie on the other it gets as close to it as it can.
      const k = firm[j]
      const then = k < n && k - j < 60 ? curve(e, on[k]) - own[k] : move
      if (off[j] >= LIES_M && ((last >= 0 && Math.abs(move - was) > gap * 0.4) || Math.abs(then - move) > (k - j) * 0.4)) continue
      move = clamp(move, then - (k - j), then + (k - j))
    }
    move = clamp(move, was - most, was + most)
    const into = Math.min(last < 0 ? 1e9 : gap, long(move), j === n - 1 && on[j] === 0 ? 1e9 : room)
    for (let k = Math.max(last + 1, Math.ceil(j - into)); k < j; k++) e[k] += (tight ? move - (e[k] - own[k]) : move) * (1 - ss(0, into, j - k))
    e[j] = own[j] + move
    last = j
    was = move
  }
}

/** The same with more road after it, up to the end of x: at one height with what it meets, like the rest. */
export function extend(w: Woven, x: Line, z: Line, e: Line): Woven {
  const from = w.e.length
  const grow = (a: Line, v: number) => {
    const o = new Float64Array(x.length).fill(v)
    o.set(a)
    return o
  }
  const twin = grow(w.twin, -1)
  const more = beside(x, z, twin, false, from)
  more.by.set(w.by)
  more.off.set(w.off)
  const high = e.slice()
  level(x, z, high, twin, more.by, more.off, false, from)
  return { ...w, x, z, e: sound(high) ? high : e, twin, ...more }
}

/** Nothing in it jumps, and every number is one. */
const sound = (...lines: Line[]) => lines.every((a) => a.every((v, k) => Math.abs(v - (k ? a[k - 1] : v)) < 2.5 * STEP))

/** Null: it is a line no road can be made of. */
export function weave(course: { x: Line; z: Line; e: Line }, loop: boolean): Woven | null {
  const [x, z, e] = [course.x.slice(), course.z.slice(), course.e.slice()]
  unkink(x, z, e)
  const { runs, bends } = again(x, z, e, loop, turns(x, z, e).tips)
  const twin = lay(x, z, runs, bends, loop)
  let { by, off } = beside(x, z, twin, loop)
  if (off.some((d) => d < ROOM_M) && part(x, z, twin, loop)) ({ by, off } = beside(x, z, twin, loop))
  level(x, z, e, twin, by, off, loop)
  const last = runs[runs.length - 1]
  const end = last && last.to === x.length - 1 ? { at: last.on[last.on.length - 1], dir: last.dir } : null
  return sound(x, z, e) ? { x, z, e, twin, by, off, end } : null
}
