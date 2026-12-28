/**
 * The milestones on the Profile page: rides, miles, feet climbed and weeks in
 * a row, worked out from the saved rides each time. Nothing is stored, so a
 * deleted ride takes its milestones with it.
 */
import type { RideSummary } from './history'
import { FEET_PER_METER, METERS_PER_MILE } from './physics'

export type MilestoneKind = 'rides' | 'miles' | 'feet' | 'weeks'
export interface Milestone {
  kind: MilestoneKind
  n: number
  /** The start of the ride that reached it. Null: still ahead. */
  at: number | null
  /** 0 to 1. */
  share: number
  /** What is left, in its own unit, rounded up. */
  left: number
}

const STEPS: Record<MilestoneKind, number[]> = {
  rides: [1, 10, 25, 50, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000],
  miles: [100, 250, 500, 1000, 1500, 2000, 3000, 4000, 5000, 7500, 10000, 15000, 20000, 25000, 50000],
  // 29,032 ft is Everest.
  feet: [5000, 10000, 29032, 50000, 100000, 150000, 200000, 300000, 500000, 750000, 1000000],
  weeks: [4, 8, 12, 26, 52, 78, 104, 156, 208, 260],
}
const KINDS = Object.keys(STEPS) as MilestoneKind[]

/** A calendar week, Sunday to Saturday like the month on the page, as a whole number. */
function weekOf(t: number): number {
  const d = new Date(t)
  // Noon in UTC of the local date: no clock change can move it to another day.
  const day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12) / 86_400_000)
  return Math.floor((day - d.getDay()) / 7)
}

/** Weeks in a row with a ride, up to now. This week counts once it has one, and does not break the row before it does. */
export function weeksInARow(rides: RideSummary[], now: number): number {
  const weeks = new Set(rides.map((r) => weekOf(r.startedAt)))
  const here = weekOf(now)
  let w = weeks.has(here) ? here : here - 1
  let n = 0
  while (weeks.has(w--)) n++
  return n
}

/** Every milestone reached, oldest first, then the next one of each kind, nearest first. */
export function milestones(rides: RideSummary[], now: number): { passed: Milestone[]; ahead: Milestone[] } {
  const passed: Milestone[] = []
  const next: Record<MilestoneKind, number> = { rides: 0, miles: 0, feet: 0, weeks: 0 }
  const have: Record<MilestoneKind, number> = { rides: 0, miles: 0, feet: 0, weeks: 0 }
  let week = NaN
  for (const r of [...rides].sort((a, b) => a.startedAt - b.startedAt)) {
    have.rides++
    have.miles += r.distanceM / METERS_PER_MILE
    have.feet += r.ascentM * FEET_PER_METER
    const w = weekOf(r.startedAt)
    if (w !== week) have.weeks = w === week + 1 ? have.weeks + 1 : 1
    week = w
    for (const kind of KINDS)
      while (STEPS[kind][next[kind]] <= have[kind]) passed.push({ kind, n: STEPS[kind][next[kind]++], at: r.startedAt, share: 1, left: 0 })
  }
  // The row may have ended since the last ride.
  have.weeks = weeksInARow(rides, now)
  const ahead = KINDS.flatMap((kind): Milestone[] => {
    const n = STEPS[kind][next[kind]]
    return n === undefined ? [] : [{ kind, n, at: null, share: have[kind] / n, left: Math.ceil(n - have[kind]) }]
  }).sort((a, b) => b.share - a.share)
  return { passed, ahead }
}
