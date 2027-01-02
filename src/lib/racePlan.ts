/**
 * How hard to ride each part of a race course: the watts that get a rider to
 * the end soonest for one overall effort. Plain math on the course, the
 * rider's weight and position, and their FTP. It sends nothing to the trainer.
 *
 * The overall effort is normalized power (the 4th power mean), which counts a
 * hard minute for more than an easy one pays back. For one effort N, the best
 * watts on a grade g are the p that makes
 *   (1 + k * (p^4 - N^4)) / speed(p, g)
 * smallest, with one k for the whole course. So the plan is worked out once
 * per grade and not by rule of thumb: a bit more up, a bit less down.
 *
 * Speeds are the ride's own (physics.ts), with no wind, so the split is the
 * one the course gives in Rullo.
 */
import { elevationAt, type Course } from './course'
import { steadySpeedMps, type RiderParams } from './physics'

/** A stretch of road with one target. */
export interface RaceSection {
  kind: 'climb' | 'flat' | 'descent'
  fromM: number
  toM: number
  /** Average rise over run. */
  grade: number
  targetW: number
  /** Riding time at the target, seconds. */
  seconds: number
}
export interface RacePlan {
  /** The overall effort: normalized power, W. */
  effortW: number
  averageW: number
  seconds: number
  sections: RaceSection[]
}

/** Never above this share of FTP, however steep: a climb ridden harder is paid for on the run. */
export const CLIMB_CAP = 0.85
/** Never under this share of the overall effort: a descent is still ridden. */
const DESCENT_FLOOR = 0.6
/** Road is looked at in pieces this long. */
const PIECE_M = 100
/** A piece is a climb or a descent from this grade, measured over GRADE_OVER_M. */
const HILL = 0.012
const GRADE_OVER_M = 800
/** A section shorter than this is not worth a new number: it joins its neighbor. */
const MIN_SECTION_M = 1600
const MIN_SPEED = 1

interface Piece {
  m: number
  len: number
  grade: number
}

function piecesOf(c: Course): Piece[] {
  const out: Piece[] = []
  for (let m = 0; m < c.lengthM - 1; m += PIECE_M) {
    const len = Math.min(PIECE_M, c.lengthM - m)
    out.push({ m, len, grade: (elevationAt(c, m + len) - elevationAt(c, m)) / len })
  }
  return out
}

/** Best watts on a grade for one effort. */
function bestWatts(r: RiderParams, grade: number, effortW: number, k: number, maxW: number): number {
  const n4 = effortW ** 4
  let lo = effortW * DESCENT_FLOOR
  let hi = Math.max(lo, maxW)
  const cost = (p: number) => (1 + k * (p ** 4 / n4 - 1)) / Math.max(MIN_SPEED, steadySpeedMps(r, p, grade))
  for (let i = 0; i < 40; i++) {
    const a = lo + (hi - lo) * 0.382
    const b = lo + (hi - lo) * 0.618
    if (cost(a) < cost(b)) hi = b
    else lo = a
  }
  return (lo + hi) / 2
}

type Cut = { kind: RaceSection['kind']; a: number; b: number }

/** The course cut into climbs, flats and descents a rider can keep in their head. */
function cut(pieces: Piece[], c: Course): Cut[] {
  const kindOf = (g: number): Cut['kind'] => (g >= HILL ? 'climb' : g <= -HILL ? 'descent' : 'flat')
  const over = (m: number) => {
    const a = Math.max(0, m - GRADE_OVER_M / 2)
    const b = Math.min(c.lengthM, m + GRADE_OVER_M / 2)
    return (elevationAt(c, b) - elevationAt(c, a)) / (b - a)
  }
  const cuts: Cut[] = []
  for (const p of pieces) {
    const kind = kindOf(over(p.m + p.len / 2))
    const last = cuts[cuts.length - 1]
    if (last?.kind === kind) last.b = p.m + p.len
    else cuts.push({ kind, a: p.m, b: p.m + p.len })
  }
  const gradeOf = (x: Cut) => (elevationAt(c, x.b) - elevationAt(c, x.a)) / (x.b - x.a)
  // The shortest goes first, into the neighbor whose grade is closest.
  for (;;) {
    let i = -1
    cuts.forEach((x, j) => {
      if (x.b - x.a < MIN_SECTION_M && (i < 0 || x.b - x.a < cuts[i].b - cuts[i].a)) i = j
    })
    if (i < 0 || cuts.length === 1) break
    const g = gradeOf(cuts[i])
    const before = cuts[i - 1]
    const after = cuts[i + 1]
    const into = !after || (before && Math.abs(gradeOf(before) - g) <= Math.abs(gradeOf(after) - g)) ? before : after
    into.a = Math.min(into.a, cuts[i].a)
    into.b = Math.max(into.b, cuts[i].b)
    cuts.splice(i, 1)
    for (let j = 0; j < cuts.length; j++) cuts[j].kind = kindOf(gradeOf(cuts[j]))
    for (let j = cuts.length - 1; j > 0; j--)
      if (cuts[j].kind === cuts[j - 1].kind) {
        cuts[j - 1].b = cuts[j].b
        cuts.splice(j, 1)
      }
  }
  return cuts
}

/** The plan for a course at one overall effort (normalized power, W). */
export function racePlan(c: Course, rider: RiderParams, ftpW: number, effortW: number): RacePlan {
  const pieces = piecesOf(c)
  const maxW = Math.max(effortW, ftpW * CLIMB_CAP)
  const cuts = cut(pieces, c).map((x) => ({ ...x, pieces: pieces.filter((p) => p.m >= x.a - 1e-6 && p.m < x.b - 1e-6) }))
  const at = (k: number) => {
    let time = 0
    let work = 0
    let work4 = 0
    const sections = cuts.map(({ kind, a, b, pieces }) => {
      const len = b - a
      const grade = (elevationAt(c, b) - elevationAt(c, a)) / len
      const targetW = bestWatts(rider, grade, effortW, k, maxW)
      const seconds = pieces.reduce((t, p) => t + p.len / Math.max(MIN_SPEED, steadySpeedMps(rider, targetW, p.grade)), 0)
      time += seconds
      work += targetW * seconds
      work4 += targetW ** 4 * seconds
      return { kind, fromM: a, toM: b, grade, targetW, seconds }
    })
    return { effortW: (work4 / time) ** 0.25, averageW: work / time, seconds: time, sections }
  }
  // A higher k makes hard watts dearer, so the effort falls as k grows.
  let lo = 0.001
  let hi = 10
  for (let i = 0; i < 40; i++) {
    const k = Math.sqrt(lo * hi)
    if (at(k).effortW > effortW) lo = k
    else hi = k
  }
  return at(Math.sqrt(lo * hi))
}

/** Training stress of a ride: 100 is an hour at FTP. */
export const stressOf = (p: { effortW: number; seconds: number }, ftpW: number) => (p.effortW / ftpW) ** 2 * (p.seconds / 3600) * 100
