/**
 * Is the rider getting fitter? For the Fitness page: their last 4 weeks beside
 * an earlier month of their own, from the rides saved here. Every number is
 * measured, or worked out from one in a way the page says. There is no made-up
 * fitness score, and nothing comes from Strava.
 */
import { CURVE_S, type RideSummary } from './history'
import type { FtpChange, FtpSource } from './ftpHistory'
import { METERS_PER_MILE, steadySpeedMps, type RiderParams } from './physics'
import { addDays, dayStart } from './training'

/** "Now" is this many days: about a month, like the month it stands beside. */
export const NOW_DAYS = 28
/** The month to stand beside is the one nearest to this long ago. */
const THEN_DAYS = 90
/** The climb on the page. */
export const CLIMB_GRADE = 0.06
export const CLIMB_S = 1200
const AT_20_MIN = CURVE_S.indexOf(1200)
/** Under this many miles two riders are side by side. */
export const LEVEL_MI = 0.01
export const WEEKS = 12
/** Heart rate is compared near this share of FTP: an easy, steady effort most rides have. */
const HEART_SHARE = 0.7
/** Less than this many seconds at the watts in a week says too little. */
const MIN_HEART_S = 120

const DAY_MS = 86_400_000

/** A month the rider rode in: who they were then. */
export interface Past {
  /** "October", or "October 2025" in another year. */
  name: string
  /** Its first day, and the first day after it. */
  from: number
  to: number
  /** Their best 20 minutes that month, watts. */
  best20W: number
  curve: (number | null)[]
  /** Miles behind the rider of today after 20 minutes up the climb. Negative: ahead. Null: no 20 minutes lately. */
  behindMi: number | null
}

export interface Fitness {
  /** Rides in the last 4 weeks. */
  recent: number
  now: { curve: (number | null)[]; best20W: number | null }
  /** The month to beat, or null when no month before the last 4 weeks has 20 minutes without a stop in it. */
  then: Past | null
  /** The latest month since, for a second rider on the road: behind them today, and nearer than the first. */
  between: Past | null
  /** Oldest first. */
  weeks: { start: number; workJ: number; avgWorkJ: number }[]
  heart: HeartTrend | null
}

export interface HeartTrend {
  /** The watts every week is read at. */
  w: number
  /** Oldest first. Only weeks with enough of it. At least two. */
  points: { start: number; week: number; bpm: number }[]
}

/** Miles up the climb in 20 minutes at a steady power. */
export const climbMi = (rider: RiderParams, powerW: number): number => (steadySpeedMps(rider, powerW, CLIMB_GRADE) * CLIMB_S) / METERS_PER_MILE

function curveOf(rides: RideSummary[]): (number | null)[] {
  return CURVE_S.map((_, i) => rides.reduce<number | null>((best, r) => Math.max(best ?? 0, r.fit?.curve[i] ?? 0) || null, null))
}

const weekStart = (t: number): number => addDays(t, -new Date(t).getDay())

export function fitnessOf(rides: RideSummary[], ftpW: number, rider: RiderParams, now: number): Fitness {
  const since = addDays(now, -NOW_DAYS + 1)
  const recent = rides.filter((r) => r.startedAt >= since)
  const curve = curveOf(recent)
  const best20W = curve[AT_20_MIN]

  // The months before, as far as they lie outside the last 4 weeks.
  const months = new Map<number, RideSummary[]>()
  for (const r of rides) {
    if (r.startedAt >= since) continue
    const d = new Date(r.startedAt)
    const from = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
    months.set(from, [...(months.get(from) ?? []), r])
  }
  const year = new Date(now).getFullYear()
  const past = [...months]
    .map(([from, list]): Past | null => {
      const d = new Date(from)
      const then = curveOf(list)
      const w = then[AT_20_MIN]
      if (w === null) return null
      return {
        name: d.toLocaleDateString([], { month: 'long', ...(d.getFullYear() === year || now - from < 300 * DAY_MS ? {} : { year: 'numeric' }) }),
        from,
        to: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(),
        best20W: w,
        curve: then,
        behindMi: best20W === null ? null : climbMi(rider, best20W) - climbMi(rider, w),
      }
    })
    .filter((m) => m !== null)
    .sort((a, b) => a.from - b.from)
  const off = (m: Past) => Math.abs(now - THEN_DAYS * DAY_MS - (m.from + m.to) / 2)
  const then = past.reduce<Past | null>((a, m) => (a && off(a) <= off(m) ? a : m), null)
  const between = past.filter((m) => then?.behindMi && m.from > then.from && m.behindMi !== null && m.behindMi > LEVEL_MI && m.behindMi < then.behindMi - LEVEL_MI).pop() ?? null

  return { recent: recent.length, now: { curve, best20W }, then, between, weeks: weeksOf(rides, now), heart: heartOf(rides, ftpW, now) }
}

/** The last 12 calendar weeks (Sunday to Saturday, as on the Profile page), and the average of each with the 5 before it. */
function weeksOf(rides: RideSummary[], now: number): Fitness['weeks'] {
  const AVG = 6
  const starts = Array.from({ length: WEEKS + AVG }, (_, i) => addDays(weekStart(now), -7 * (WEEKS + AVG - 1 - i)))
  const work = starts.map((from) => rides.reduce((sum, r) => (r.startedAt >= from && r.startedAt < addDays(from, 7) ? sum + (r.workJ ?? 0) : sum), 0))
  // Weeks before the first ride are not weeks off.
  const first = rides.length ? weekStart(rides[rides.length - 1].startedAt) : now
  return starts.slice(AVG).map((start, k) => {
    const i = k + AVG
    const mine = work.slice(i - AVG + 1, i + 1).filter((_, j) => starts[i - AVG + 1 + j] >= first)
    return { start, workJ: work[i], avgWorkJ: mine.length ? mine.reduce((a, b) => a + b, 0) / mine.length : 0 }
  })
}

/**
 * Heart rate at the same watts, week by week. The watts are the ones with the
 * most weeks to read, near an easy steady effort. Null: fewer than two weeks have it.
 */
function heartOf(rides: RideSummary[], ftpW: number, now: number): HeartTrend | null {
  const from = addDays(weekStart(now), -7 * (WEEKS - 1))
  const byWatts = new Map<number, Map<number, { s: number; beats: number }>>()
  for (const r of rides) {
    if (r.startedAt < from) continue
    const week = weekStart(r.startedAt)
    for (const [w, s, bpm] of r.fit?.heart ?? []) {
      const weeks = byWatts.get(w) ?? new Map<number, { s: number; beats: number }>()
      const a = weeks.get(week) ?? { s: 0, beats: 0 }
      a.s += s
      a.beats += bpm * s
      weeks.set(week, a)
      byWatts.set(w, weeks)
    }
  }
  let best: { trend: HeartTrend; score: number } | null = null
  for (const [w, weeks] of byWatts) {
    const points = [...weeks]
      .filter(([, a]) => a.s >= MIN_HEART_S)
      .map(([start, a]) => ({ start, week: Math.round((dayStart(start) - from) / (7 * DAY_MS)), bpm: a.beats / a.s }))
      .sort((a, b) => a.start - b.start)
    if (points.length < 2) continue
    // A week more is worth about 10 W further from the easy effort; the time it spans counts too.
    const score = points.length + (points[points.length - 1].week - points[0].week) / 2 - Math.abs(w - ftpW * HEART_SHARE) / 10
    if (!best || score > best.score) best = { trend: { w, points }, score }
  }
  return best?.trend ?? null
}

/** The straight line through the weeks, as the bpm at its first and last point. */
export function heartLine(t: HeartTrend): [number, number] {
  const n = t.points.length
  const mx = t.points.reduce((a, p) => a + p.week, 0) / n
  const my = t.points.reduce((a, p) => a + p.bpm, 0) / n
  const sxx = t.points.reduce((a, p) => a + (p.week - mx) ** 2, 0)
  const slope = sxx ? t.points.reduce((a, p) => a + (p.week - mx) * (p.bpm - my), 0) / sxx : 0
  return [my + slope * (t.points[0].week - mx), my + slope * (t.points[n - 1].week - mx)]
}

/** Fewer beats than this either way is an ordinary day, not a fitter heart. */
export const SAME_BEATS = 3
/** Read in the last 4 weeks, so it says something about now. */
export const isHeartRecent = (t: HeartTrend): boolean => t.points[t.points.length - 1].week >= WEEKS - 4

const TESTS: readonly FtpSource[] = ['ramp', 'test20']
export const isTest = (c: FtpChange): boolean => TESTS.includes(c.source)

/** Every FTP the rider has had, oldest first, the one before the first change included. The last is the one they ride with now. */
export function ftpSteps(history: FtpChange[], ftpW: number): { t: number | null; ftpW: number; source: FtpSource | null }[] {
  if (history.length === 0) return [{ t: null, ftpW, source: null }]
  const steps = [{ t: null as number | null, ftpW: history[0].fromW, source: null as FtpSource | null }, ...history.map((c) => ({ t: c.t, ftpW: c.ftpW, source: c.source }))]
  // Changed without a line in the history, as by a restore: the last step is still the one they ride with.
  return steps[steps.length - 1].ftpW === ftpW ? steps : [...steps, { t: Date.now(), ftpW, source: null }]
}
