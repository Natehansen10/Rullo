/**
 * A training plan: the rider's goal, race date and free days turned into a
 * ride for each day, from workouts the app already has.
 *
 * Only the setup is saved. The days are worked out from it, the workout list
 * and the rides so far, so a missed ride moves by itself and a new FTP needs
 * nothing (workouts are % of FTP). The rules and where they come from are in
 * docs/training-plan.md. Nothing here touches the ride or the trainer.
 */
import { addDays, dayKey, dayStart } from './training'
import { targetPct, totalS, type Interval } from './workout'

/** What the rider is training for. It decides the last block before the taper. */
export type PlanGoal = 'long' | 'half' | 'short' | 'fit'
export type PlanPhase = 'base' | 'build' | 'specific' | 'taper'
export type DayKind = 'easy' | 'long' | 'hard' | 'test' | 'openers' | 'race' | 'rest'

export interface PlanSetup {
  v: 1
  goal: PlanGoal
  /** What the rider calls it: "Ironman Montana". */
  name: string
  /** The day it was made, "2027-01-04". */
  start: string
  /** The race's own road, when Rullo has it: the long rides are ridden on it. */
  courseId: string | null
  /** Race day. Null with the goal "fit": 8 weeks that end in a test. */
  race: string | null
  /** Minutes free on each weekday, Monday first, from a day on. A change adds an entry, so days gone by keep theirs. */
  free: { from: string; minutes: number[] }[]
  /** Share of the free time used in week 1, from what the rider has been riding (see startShare). */
  startShare: number
  /** The FTP is a guess: the first hard day is a ramp test. */
  testFirst: boolean
}

/** What the plan needs to know about a workout. */
export interface PlanWorkout {
  id: string
  minutes: number
  /** An hour at FTP is 100. */
  load: number
}

export interface PlanRide {
  startedAt: number
  movingMs: number
  workoutId?: string
}

export interface PlanDay {
  key: string
  start: number
  kind: DayKind
  workoutId: string | null
  minutes: number
  load: number
  done: boolean
  /** Before today, and not ridden. */
  missed: boolean
  /** A hard ride that was missed on this day and now waits here. */
  movedFrom?: string
  /** The ride planned here was missed and moved to this day. */
  movedTo?: string
}

export interface PlanWeek {
  index: number
  start: number
  phase: PlanPhase
  /** A lighter week after three that build. */
  recovery: boolean
  /** Lighter because the week before had no rides in it. */
  easeIn: boolean
  days: PlanDay[]
  minutes: number
  load: number
}

export interface Plan {
  setup: PlanSetup
  weeks: PlanWeek[]
  /** The last day: race day, or the last day of week 8. */
  end: number
}

export const MAX_PLAN_WEEKS = 52
/** Race day is at most this far from the start, so it always falls inside the plan's weeks. */
export const MAX_PLAN_DAYS = (MAX_PLAN_WEEKS - 1) * 7
export const FIT_WEEKS = 8
/** A recovery week is this much of a normal one. */
const RECOVERY_SHARE = 0.6
/** Two taper weeks. Volume comes down 41 to 60%; the hard work stays. */
const TAPER_SHARE = [0.6, 0.45]
const EASE_IN_SHARE = 0.7
/** The three weeks that build to a recovery week. */
const LOADING = [0.85, 0.93, 1]
/** Time may grow this much a week until it fills the rider's free days. */
const GROWTH = 1.08
/** Nothing hard this close to the race, openers aside. */
const CLEAR_DAYS = 3
/** A ride counts for its day when it is this much of the planned time. */
const DONE_SHARE = 0.6
const TEST_MIN = 30
/** Weeks between ramp tests, at least. */
const TEST_EVERY = 4
/** What it costs to give out a workout again 0, 1, 2 or 3 weeks later, in minutes away from the length wanted. */
const AGAIN = [30, 16, 9, 4, 0]
/** Two hours is the longest ride, but for the long day of a race that takes longer: minutes, by goal. */
const TOP_MIN = 120
export const LONGEST: Record<PlanGoal, number> = { long: 240, half: 180, short: TOP_MIN, fit: TOP_MIN }
const BIG_MIN = 180
/** A ride over two hours is at most this many times the longest one so far. */
const LONG_STEP = 1.34
const OPENERS = 'race-openers'
const TEST = 'ramp-test'

const FAMILY = {
  recovery: ['quick-15-recovery-flush', 'spin-ups-15', 'cadence-ladder'],
  endurance: ['quick-15-zone-2-spin', 'easy-street', 'cadence-ladder', 'easy-waves', 'the-road-home', 'two-speeds-60', 'endurance-60', 'negative-split-90', 'long-haul-iii', 'long-ride-pickups', 'the-causeway-iv', 'the-long-road-v', 'the-levee-iv', 'coastal-cruise-v', 'endurance-150', 'endurance-180', 'endurance-240'],
  sweet: ['quick-15-sweet-spot-hit', 'iron-will', 'tempo-surges-30', 'no-retreat', 'the-grinder', 'big-gear-climbs', 'sweet-spot-ladder', 'rolling-hills', 'sweet-spot-3x12', 'the-forge-iv', 'sweet-spot-4x15'],
  threshold: ['quick-15-sweet-spot-hit', 'red-line', 'threshold-3x6', 'test-of-will', 'over-unders-3x9', 'the-crucible-ring', 'threshold-2x20', 'four-by-eight', 'over-unders-4x12'],
  vo2: ['quick-thirties', 'three-twos', 'vo2-pyramid-30', 'thirty-thirties', 'forty-twenties', 'minute-repeats', 'vo2-5x3', 'long-fours'],
  racing: ['quick-thirties', 'vo2-pyramid-30', 'minute-repeats', 'frnkln-jan-6', 'crit-race'],
  pushed: ['the-road-home', 'sprint-eights', 'three-passes', 'fast-finish'],
  longPace: ['quick-15-ironman-race-pace', 'iron-will', 'rolling-hills', 'ironman-pace-3x20', 'fast-finish', 'sweat-factory-v', 'race-pace-3x35', 'race-pace-4x35', 'race-pace-3x60'],
  halfPace: ['quick-15-tempo-bursts', 'no-retreat', 'sweet-spot-ladder', 'the-forge-iv', 'half-distance-rehearsal'],
} as const
type Family = keyof typeof FAMILY

/** Training load of a workout: how hard, squared, times how long. Steady at FTP for an hour is 100. */
export function workoutLoad(intervals: Interval[]): number {
  const T = totalS(intervals)
  if (T <= 0) return 0
  // Power smoothed over 30 seconds and raised to the 4th, so surges count for more than their average.
  let smooth = 0
  let sum = 0
  for (const iv of intervals) {
    const from = targetPct(iv.from, 200)
    const to = targetPct(iv.to, 200)
    for (let s = 0; s < iv.durS; s++) {
      smooth += (from + ((to - from) * s) / iv.durS - smooth) / 30
      sum += smooth ** 4
    }
  }
  const share = (sum / T) ** 0.25 / 100
  return Math.round((share * share * T) / 36)
}

/** Local midnight of a "2027-01-04" day. */
export function dayOf(key: string): number {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

/** 0 is Monday. */
const weekday = (t: number) => (new Date(t).getDay() + 6) % 7
const mondayOf = (t: number) => addDays(t, -weekday(t))
/** Whole calendar days from a to b, also across a clock change. */
const daysBetween = (a: number, b: number) => Math.round((dayStart(b) - dayStart(a)) / 86400000)

/** How much of their free time a rider should start on, from the last 4 weeks. Someone who rides that much already starts at all of it. */
export function startShare(rides: PlanRide[], minutes: number[], now: number): number {
  const since = addDays(now, -28)
  const ridden = rides.filter((r) => r.startedAt >= since && r.startedAt <= now).reduce((a, r) => a + r.movingMs / 60000, 0) / 4
  const free = minutes.reduce((a, b) => a + b, 0)
  return free <= 0 ? 1 : Math.round(Math.min(1, Math.max(0.6, (ridden * 1.15) / free)) * 100) / 100
}

/** The phase of each week, first to last, and which are lighter. */
function shape(weeks: number, goal: PlanGoal): { phase: PlanPhase; recovery: boolean; taper: number; share: number }[] {
  const taper = goal === 'fit' ? 0 : weeks >= 8 ? 2 : 1
  const load = weeks - taper
  const specific = goal === 'fit' ? 0 : Math.min(goal === 'long' ? 6 : 4, Math.round(load * 0.3))
  const build = Math.min(8, Math.round((load - specific) * (goal === 'fit' ? 0.6 : 0.5)))
  return Array.from({ length: weeks }, (_, i) => {
    if (i >= load) return { phase: 'taper', recovery: false, taper: i - load, share: TAPER_SHARE[i - load + (2 - taper)] }
    // Counted back from the taper, so the last three weeks before it are the biggest. "Fit" ends in its own light week, with the test.
    const back = load - 1 - i + (goal === 'fit' ? 3 : 0)
    const recovery = back % 4 === 3 && i > 0
    return {
      phase: i < load - specific - build ? 'base' : i < load - specific ? 'build' : 'specific',
      recovery,
      taper: -1,
      share: recovery ? RECOVERY_SHARE : LOADING[2 - Math.min(2, back % 4)],
    }
  })
}

/** What the hard days of a week are made of. */
function hardFamilies(phase: PlanPhase, goal: PlanGoal): [Family, Family] {
  if (phase === 'base') return ['sweet', 'threshold']
  if (phase === 'build') return goal === 'short' ? ['vo2', 'threshold'] : ['threshold', 'vo2']
  if (goal === 'short') return ['racing', 'vo2']
  return goal === 'half' ? ['threshold', 'halfPace'] : ['threshold', 'sweet']
}

/** The long day. In the last block it is ridden at the pace of the race. */
function longFamily(phase: PlanPhase, goal: PlanGoal, week: number, minutes: number): Family {
  if (phase === 'specific') return goal === 'long' ? 'longPace' : goal === 'half' ? 'halfPace' : 'endurance'
  // Nothing pushed is over two hours: a longer day stays steady.
  return phase === 'build' && week % 2 === 1 && minutes <= TOP_MIN + 15 ? 'pushed' : 'endurance'
}

/**
 * Which weekdays are hard, and which is the long one. `clear` says where a hard day may go. Never two hard days in a
 * row, also from one week into the next, and the long day keeps its distance when it can.
 */
function roles(minutes: number[], clear: boolean[], want: number): { long: number; hard: number[] } {
  const on = minutes.map((m, i) => (m > 0 ? i : -1)).filter((i) => i >= 0)
  if (on.length === 0) return { long: -1, hard: [] }
  if (on.length === 1) return { long: -1, hard: on.filter((d) => clear[d]) }
  // The most time wins, then the later day: a weekend before a Tuesday.
  const long = on.reduce((a, b) => (minutes[b] >= minutes[a] ? b : a))
  const gap = (a: number, b: number) => Math.min((a - b + 7) % 7, (b - a + 7) % 7)
  const can = on.filter((d) => d !== long && clear[d])
  let best: number[] = []
  let bestScore = -Infinity
  const consider = (hard: number[]) => {
    if (hard.length === 2 && gap(hard[0], hard[1]) < 2) return
    const near = hard.filter((d) => gap(d, long) < 2).length
    const score = hard.length * 100 - near * 30 + hard.reduce((a, d) => a + Math.min(90, minutes[d]) / 6, 0) + (hard.length === 2 ? gap(hard[0], hard[1]) : 0)
    if (score > bestScore) {
      bestScore = score
      best = hard
    }
  }
  for (const a of can) {
    consider([a])
    if (want > 1) for (const b of can) if (b > a) consider([a, b])
  }
  return { long, hard: best }
}

/** Work out every day of the plan. `today` is any moment of today. */
export function buildPlan(setup: PlanSetup, workouts: Map<string, PlanWorkout>, rides: PlanRide[], today: number): Plan {
  const start = dayOf(setup.start)
  const first = mondayOf(start)
  const race = setup.race ? dayOf(setup.race) : null
  const now = dayStart(today)
  const count = race === null ? FIT_WEEKS : Math.min(MAX_PLAN_WEEKS, Math.max(1, Math.floor(daysBetween(first, race) / 7) + 1))
  // Planned over the weeks that are whole: a first week cut short is still a first week.
  const plan = shape(count, setup.goal)
  const end = race ?? addDays(first, count * 7 - 1)

  const ridden = new Map<string, PlanRide[]>()
  for (const r of rides) {
    const k = dayKey(r.startedAt)
    ridden.set(k, [...(ridden.get(k) ?? []), r])
  }

  /** The week each workout was last given out. */
  const given = new Map<string, number>()
  let week = 0
  /** The workout of a family nearest to the time wanted, that fits the day, and has not been ridden too often. */
  const pick = (family: Family, cap: number, minutes: number, harder: number, top = TOP_MIN): PlanWorkout | null => {
    const list = FAMILY[family].map((id) => workouts.get(id)).filter((w): w is PlanWorkout => !!w && w.minutes <= Math.min(cap, top))
    if (list.length === 0) return null
    const hardness = (w: PlanWorkout) => w.load / w.minutes
    const lo = Math.min(...list.map(hardness))
    const hi = Math.max(...list.map(hardness))
    const score = (w: PlanWorkout) =>
      Math.abs(w.minutes - minutes) + AGAIN[Math.min(AGAIN.length - 1, week - (given.get(w.id) ?? -99))] + (hi > lo ? Math.abs((hardness(w) - lo) / (hi - lo) - harder) * 8 : 0)
    const best = list.reduce((a, b) => (score(b) < score(a) ? b : a))
    given.set(best.id, week)
    return best
  }

  /** The week of the last ramp test. An FTP the rider trusts counts as one the day the plan is made. */
  let tested = setup.testFirst ? -99 : 0
  /** The longest ride so far, planned or ridden, minutes. One that was missed does not count. */
  let longest = Math.max(0, ...rides.filter((r) => r.startedAt < start && r.startedAt >= addDays(start, -42)).map((r) => r.movingMs / 60000))
  const weeks: PlanWeek[] = []
  for (let i = 0; i < count; i++) {
    week = i
    const s = plan[i]
    const monday = addDays(first, i * 7)
    const dates = Array.from({ length: 7 }, (_, d) => addDays(monday, d))
    const free = dates.map((t) => {
      if (t < start || t > end) return 0
      const k = dayKey(t)
      const set = setup.free.filter((f) => f.from <= k).pop() ?? setup.free[0]
      return set?.minutes[weekday(t)] ?? 0
    })
    const before = weeks[i - 1]
    // Only a week that is over can be called missed.
    const easeIn = !!before && monday <= now && before.days.filter((d) => d.kind !== 'rest').length >= 2 && !before.days.some((d) => ridden.has(d.key))
    const grown = Math.min(1, setup.startShare * GROWTH ** i)
    const share = grown * (easeIn ? Math.min(EASE_IN_SHARE, s.share) : s.share)
    const days = free.filter((m) => m > 0).length
    const want = s.recovery || s.phase === 'taper' || easeIn || days < 3 ? 1 : 2

    const left = dates.map((t) => (race === null ? 99 : daysBetween(t, race)))
    const raceDay = left.indexOf(0)
    const sunday = before?.days[6].kind
    const clear = left.map((n, d) => n > CLEAR_DAYS && !(d === 0 && (sunday === 'hard' || sunday === 'test')))
    const r = roles(
      free.map((m, d) => (d === raceDay ? 0 : m)),
      clear,
      want,
    )
    const hard = r.hard
    // No long ride in the week of the race.
    const long = raceDay >= 0 ? -1 : r.long
    const families = hardFamilies(s.phase === 'taper' ? 'build' : s.phase, setup.goal)
    const harder = count > 1 ? i / (count - 1) : 0
    const testDay = hard.length > 0 && (tested < 0 || (s.recovery && i - tested >= TEST_EVERY) || (setup.goal === 'fit' && i === count - 1)) ? hard.filter((d) => free[d] >= TEST_MIN).pop() : undefined

    const out: PlanDay[] = dates.map((t, d) => {
      const key = dayKey(t)
      const base = { key, start: t, done: false, missed: false }
      const rest: PlanDay = { ...base, kind: 'rest', workoutId: null, minutes: 0, load: 0 }
      if (race !== null && t === race) return { ...base, kind: 'race', workoutId: null, minutes: 0, load: 0 }
      if (free[d] <= 0) return rest
      const give = (kind: DayKind, w: PlanWorkout | null | undefined): PlanDay => (w ? { ...base, kind, workoutId: w.id, minutes: w.minutes, load: w.load } : rest)
      if (left[d] === 1) return give('openers', free[d] >= 20 ? workouts.get(OPENERS) : pick('recovery', free[d], 15, 0))
      if (d === testDay && workouts.has(TEST)) {
        tested = i
        // The library lists the whole ladder (45 min). Nobody rides all of it: about half an hour, and about this much load.
        return { ...base, kind: 'test', workoutId: TEST, minutes: 30, load: 35 }
      }
      const at = hard.indexOf(d)
      // In the taper the hard ride keeps its edge and loses its length.
      if (at >= 0) return give('hard', pick(easeIn ? 'sweet' : families[at % 2 === (hard.length === 1 ? i % 2 : 0) ? 0 : 1], free[d], free[d] * share, harder))
      if (d === long) {
        // Over three hours takes days to get over: not in the base weeks, and never two weeks in a row.
        const big = s.phase !== 'base' && !before?.days.some((x) => x.minutes > BIG_MIN) ? Infinity : BIG_MIN
        const most = Math.min(LONGEST[setup.goal], big, Math.max(TOP_MIN, longest * LONG_STEP))
        const time = Math.min(free[d], most) * share
        return give('long', pick(easeIn || s.recovery ? 'endurance' : longFamily(s.phase, setup.goal, i, time), free[d], time, harder, most) ?? pick('endurance', free[d], time, harder, most))
      }
      // The day after a hard one is the lightest.
      const tired = hard.includes((d + 6) % 7) && days >= 5
      return give('easy', pick(tired && share < 0.9 ? 'recovery' : 'endurance', free[d], Math.min(free[d], TOP_MIN) * share * (tired ? 0.75 : 0.9), 0))
    })

    // What was ridden. Any ride of about the right length counts, and one stopped after a minute does not: the plan is a guide, not a test of obedience.
    for (const d of out) {
      const done = ridden.get(d.key)
      if (d.kind === 'rest' || !done) {
        d.missed = d.kind !== 'rest' && d.kind !== 'race' && d.start < now
        continue
      }
      const min = done.reduce((a, r) => a + r.movingMs / 60000, 0)
      d.done = d.kind === 'race' || min >= d.minutes * DONE_SHARE
      d.missed = !d.done && d.start < now
    }
    move(out, free, now, race)
    longest = Math.max(longest, ...out.filter((d) => !d.missed).map((d) => d.minutes))

    weeks.push({
      index: i,
      start: monday,
      phase: s.phase,
      recovery: s.recovery,
      easeIn,
      days: out,
      minutes: out.reduce((a, d) => a + (d.movedTo ? 0 : d.minutes), 0),
      load: out.reduce((a, d) => a + (d.movedTo ? 0 : d.load), 0),
    })
  }
  return { setup, weeks, end }
}

/** A hard ride missed this week takes the place of an easy one still to come, when that keeps hard days apart. An easy ride missed is let go. */
function move(days: PlanDay[], free: number[], now: number, race: number | null): void {
  const hard = (d: PlanDay | undefined) => !!d && !d.missed && (d.kind === 'hard' || d.kind === 'test')
  for (const from of days) {
    if (!from.missed || (from.kind !== 'hard' && from.kind !== 'test')) continue
    const i = days.findIndex(
      (d, k) =>
        d.start >= now && d.kind === 'easy' && !d.done && !d.movedFrom && free[k] >= from.minutes && !hard(days[k - 1]) && !hard(days[k + 1]) && (race === null || daysBetween(d.start, race) > CLEAR_DAYS),
    )
    if (i < 0) continue
    days[i] = { ...days[i], kind: from.kind, workoutId: from.workoutId, minutes: from.minutes, load: from.load, movedFrom: from.key }
    from.movedTo = days[i].key
  }
}

/** The plan's day a moment falls on, and its week. Null before the first day and after the last. */
export function planDayAt(plan: Plan, t: number): { week: PlanWeek; day: PlanDay } | null {
  const key = dayKey(t)
  for (const week of plan.weeks) {
    const day = week.days.find((d) => d.key === key)
    if (day) return { week, day }
  }
  return null
}

/** "32 weeks to Montana": the last stretch is counted in days. */
export function countdown(plan: Plan, today: number): string {
  const days = Math.round((plan.end - today) / 86400000)
  const what = plan.setup.race === null ? 'your test' : plan.setup.name.replace(/^ironman /i, '') || 'race day'
  if (days < 0) return 'The plan is done'
  if (days === 0) return plan.setup.race === null ? 'Test day' : 'Race day'
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'} to ${what}`
  return `${Math.round(days / 7)} weeks to ${what}`
}

/** The next day after today with something on it. */
export const nextDay = (plan: Plan, today: number): PlanDay | undefined => plan.weeks.flatMap((w) => w.days).find((d) => d.start > today && d.kind !== 'rest' && !d.movedTo)
export const whenIs = (d: PlanDay, today: number): string => (Math.round((d.start - today) / 86400000) === 1 ? 'tomorrow' : new Date(d.start).toLocaleDateString('en-US', { weekday: 'long' }))

const KEY_RE = /^\d{4}-\d{2}-\d{2}$/
const isDay = (v: unknown): v is string => typeof v === 'string' && KEY_RE.test(v) && dayKey(dayOf(v)) === v
const GOALS: readonly PlanGoal[] = ['long', 'half', 'short', 'fit']
const MAX_CHANGES = 12

/** A saved plan, or one from a backup or the account, checked field by field. Null when it is not one. */
export function cleanSetup(v: unknown): PlanSetup | null {
  if (typeof v !== 'object' || v === null) return null
  const p = v as Partial<Record<keyof PlanSetup, unknown>>
  if (p.v !== 1 || !GOALS.includes(p.goal as PlanGoal) || !isDay(p.start) || !Array.isArray(p.free)) return null
  const goal = p.goal as PlanGoal
  const race = goal === 'fit' ? null : isDay(p.race) && p.race > p.start ? p.race : undefined
  if (race === undefined || (race !== null && daysBetween(dayOf(p.start), dayOf(race)) > MAX_PLAN_DAYS)) return null
  const free = (p.free as unknown[])
    .filter((f): f is { from: string; minutes: number[] } => {
      const e = f as { from?: unknown; minutes?: unknown } | null
      return !!e && isDay(e.from) && Array.isArray(e.minutes) && e.minutes.length === 7 && e.minutes.every((m) => typeof m === 'number' && m >= 0 && m <= 360)
    })
    .map((f) => ({ from: f.from, minutes: f.minutes.map((m) => Math.round(m)) }))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
    .slice(-MAX_CHANGES)
  if (free.length === 0 || !free.some((f) => f.minutes.some((m) => m > 0))) return null
  const share = typeof p.startShare === 'number' && Number.isFinite(p.startShare) ? Math.min(1, Math.max(0.6, p.startShare)) : 0.6
  return { v: 1, goal, courseId: race !== null && typeof p.courseId === 'string' && p.courseId ? p.courseId.slice(0, 200) : null, name: typeof p.name === 'string' ? p.name.trim().slice(0, 60) : '', start: p.start, race, free, startShare: share, testFirst: p.testFirst === true }
}
