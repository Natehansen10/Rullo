/**
 * How a ride would go before it is ridden: a workout stepped along a road at
 * the speed this rider would do, so the setup can show where each interval
 * lands. A plan only. Nothing here touches the ride or the trainer.
 */
import { elevationAt, gradeAt, type Course } from './course'
import { FEET_PER_METER, METERS_PER_MILE, steadySpeedMps, type RiderParams } from './physics'
import { targetPct, type Interval } from './workout'

/** One moment every this many seconds. */
const DT_S = 5
/** The pace of a ride with no workout, % FTP. */
const EASY_PCT = 65
/** A ride with no workout is one trip along the road, or this long at most. */
const FREE_MAX_S = 16 * 3600
/** The free ride's flat loop in the riding world, meters (src/world/path.ts). */
export const FLAT_LAP_M = 14495
/** How much of a change of speed happens in one step. Indoors speed settles in seconds. */
const SETTLE = 0.35

export interface Moment {
  t: number
  /** Meters along the ride, as the ride counts them. Past the end of the road it keeps counting. */
  m: number
  /** Percent of FTP. */
  pct: number
  /** Meters up. */
  e: number
  /** Percent. */
  grade: number
  /** Which interval. */
  k: number
}

export interface Preview {
  at: Moment[]
  startM: number
  lengthM: number
  seconds: number
  miles: number
  feet: number
  intervals: Interval[] | null
  effortPct: number
  /** Seconds in when the road runs out, or null when it does not. The ride goes on, on the flat. */
  roadEndsS: number | null
}

export interface PreviewInput {
  course: Course | null
  intervals: Interval[] | null
  startMi: number
  /** Every target, % of what the workout says. */
  effortPct: number
  ftpW: number
  rider: RiderParams
}

export function previewRide({ course, intervals, startMi, effortPct, ftpW, rider }: PreviewInput): Preview {
  const lengthM = course?.lengthM ?? FLAT_LAP_M
  const startM = startMi * METERS_PER_MILE
  const at: Moment[] = []
  let m = startM
  let t = 0
  let v = steadySpeedMps(rider, ftpW * 0.5)
  let roadEndsS: number | null = null
  let up = 0
  const plan = intervals ?? [{ index: 0, startS: 0, durS: FREE_MAX_S, from: { pct: EASY_PCT }, to: { pct: EASY_PCT }, label: '' }]
  ride: for (const iv of plan) {
    const a = targetPct(iv.from, ftpW)
    const b = targetPct(iv.to, ftpW)
    for (let s = 0; s < iv.durS; s += DT_S) {
      if (m >= lengthM && (course || !intervals)) {
        if (!intervals) break ride
        roadEndsS ??= t
      }
      const pct = ((a + (b - a) * (s / iv.durS)) * (intervals ? effortPct : 100)) / 100
      const grade = course ? gradeAt(course, m) : 0
      const e = course ? elevationAt(course, m) : 0
      if (at.length) up += Math.max(0, e - at[at.length - 1].e)
      at.push({ t, m, pct, e, grade: grade * 100, k: iv.index })
      v += (steadySpeedMps(rider, Math.max(1, (pct / 100) * ftpW), grade) - v) * SETTLE
      m += v * DT_S
      t += DT_S
    }
  }
  return { at, startM, lengthM, seconds: t, miles: (m - startM) / METERS_PER_MILE, feet: up * FEET_PER_METER, intervals, effortPct, roadEndsS }
}

const times = new WeakMap<Course, { key: string; seconds: number }>()
/** A whole course at the easy pace, seconds. Worked out once per course and rider: lists of roads ask for all of them. */
export function easySeconds(course: Course, ftpW: number, rider: RiderParams): number {
  const key = JSON.stringify([ftpW, rider])
  const had = times.get(course)
  if (had?.key === key) return had.seconds
  const { seconds } = previewRide({ course, intervals: null, startMi: 0, effortPct: 100, ftpW, rider })
  times.set(course, { key, seconds })
  return seconds
}

const CLIMB_PCT = 3.5
const MIN_CLIMB_M = 500
/** A dip shorter than this does not end a climb. */
const DIP_M = 150
/** An interval this hard is work, not rest. */
const HARD_PCT = 85
/** An interval counts as on the climb after this many moments there. */
const ON_CLIMB = 8

/** One thing worth knowing before the ride: what the biggest climb lands on. Null when there is no real climb. */
export function finding(p: Preview): string | null {
  type Climb = { from: number; to: number; n: Map<number, number> }
  let best: Climb | null = null
  let now: Climb | null = null
  const close = () => {
    if (now && now.to - now.from > MIN_CLIMB_M && (!best || now.to - now.from > best.to - best.from)) best = now
    now = null
  }
  for (const q of p.at) {
    if (q.grade > CLIMB_PCT) {
      now ??= { from: q.m, to: q.m, n: new Map() }
      now.to = q.m
      now.n.set(q.k, (now.n.get(q.k) ?? 0) + 1)
    } else if (now && q.m - now.to > DIP_M) close()
  }
  close()
  const top = best as Climb | null
  if (!top) return p.feet > 300 && !p.intervals ? 'Long and gentle. No steep climbs.' : null
  const where = `${((top.to - top.from) / METERS_PER_MILE).toFixed(1)} mile climb, ${((top.from - p.startM) / METERS_PER_MILE).toFixed(1)} miles in`
  if (!p.intervals) return `The big one: a ${where}.`
  const main = [...top.n].sort((a, b) => b[1] - a[1])[0][0]
  // Judged before the effort setting: an interval is the work or the rest whatever it is scaled to.
  const mean = new Map<number, [number, number]>()
  for (const q of p.at) {
    const s = mean.get(q.k) ?? [0, 0]
    mean.set(q.k, [s[0] + q.pct, s[1] + 1])
  }
  const hard = [...mean].filter(([, [sum, n]]) => (sum / n / p.effortPct) * 100 >= HARD_PCT).map(([k]) => k)
  const on = hard.map((k, i) => ((top.n.get(k) ?? 0) > ON_CLIMB ? i + 1 : 0)).filter(Boolean)
  if (on.length > 1) return `Hard parts ${on[0]} ${on.length === 2 ? 'and' : 'to'} ${on[on.length - 1]} land on the ${where}.`
  const nth = hard.indexOf(main)
  if (nth >= 0) return hard.length > 1 ? `Hard part ${nth + 1} of ${hard.length} lands on the ${where}.` : `The hard part lands on the ${where}.`
  if (main === 0 && p.intervals.length > 1) return `You warm up on the ${where}.`
  if (main === p.intervals.length - 1 && p.intervals.length > 1) return `You cool down on the ${where}.`
  return hard.length ? `An easier stretch lands on the ${where}.` : `Look out for the ${where}.`
}

/** 52 min, 3 h 58. */
export const rideTime = (s: number) => {
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}
