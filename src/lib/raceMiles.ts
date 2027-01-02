/**
 * The long rides of a plan, laid along the race's own road: each starts where
 * the last ride on it stopped, and at its end they start over. An estimate, at
 * the speed this rider does on those hills at an endurance pace.
 */
import { METERS_PER_MILE, steadySpeedMps } from './physics'
import { riderParams, type Profile } from './profile'
import type { CourseOption } from './ride'
import type { Plan } from './trainingPlan'

/** The pace of a long ride, as a share of FTP. */
const PACE = 0.66
/** Less road than this left: the next ride starts at mile 0, as it does when a road is picked (NEAR_FINISH_M in ride.ts is the shortest). */
const LEFT_M = 2 * METERS_PER_MILE

/** Meters along the road after riding it for `seconds` from `m`. */
function after(m: number, seconds: number, c: CourseOption, speed: (grade: number) => number): number {
  let left = seconds
  for (let i = 1; i < c.profile.length; i++) {
    const [a, b] = [c.profile[i - 1], c.profile[i]]
    if (b[0] <= m) continue
    const v = speed((b[1] - a[1]) / (b[0] - a[0] || 1))
    const t = (b[0] - m) / v
    if (t >= left) return m + v * left
    left -= t
    m = b[0]
  }
  return c.lengthMi * METERS_PER_MILE
}

/** First and last mile of each long ride still to come, by its day. `lastM`: where the rider's last ride on the road stopped. */
export function raceMiles(plan: Plan, c: CourseOption, lastM: number | null, profile: Profile, now: number): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>()
  const end = c.lengthMi * METERS_PER_MILE
  const rider = riderParams(profile)
  const speed = (grade: number) => Math.max(1, steadySpeedMps(rider, profile.ftpW * PACE, grade))
  let m = lastM ?? 0
  for (const week of plan.weeks)
    for (const d of week.days) {
      if (d.kind !== 'long' || d.done || d.start < now) continue
      if (m > end - LEFT_M) m = 0
      const to = after(m, d.minutes * 60, c, speed)
      out.set(d.key, [Math.round(m / METERS_PER_MILE), Math.max(1, Math.round(to / METERS_PER_MILE))])
      m = to
    }
  return out
}

const COMMON = new Set(['race', 'ironman', 'triathlon', 'marathon', 'half', 'full', 'century', 'tour', 'gran', 'fondo', 'mountain', 'climb', 'loop', 'ride', 'road', 'unofficial', 'lake', 'city', 'canyon', 'valley', 'hills'])
const wordsOf = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3 && !COMMON.has(w))

/** The road a race's name points at: "Ironman Montana" and "Montana (unofficial)". Null when no name matches. */
export function roadFor(name: string, courses: CourseOption[]): string | null {
  const words = new Set(wordsOf(name))
  return courses.find((c) => wordsOf(c.name).some((w) => words.has(w)))?.id ?? null
}
