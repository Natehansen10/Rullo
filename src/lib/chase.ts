/**
 * Past rides to chase: the rider's own rides that went over the same road on
 * the same course, and how long each took from where this ride starts to any
 * place after it. Read from the saved samples; nothing is made up, and a
 * course ridden for the first time has none.
 */
import * as recorder from './recorder'
import type { SampleRow } from './recorder'

export interface PastRide {
  id: number
  startedAt: number
  /** What it is called, for a rival who never rode this road (race.ts). Without it: its day. */
  label?: string
  /** Average power and speed from this ride's start on. */
  avgPowerW: number
  speedMps: number
  /** The quickest of the recent rides over this road. */
  fastest: boolean
  /** Moving time (ms) from this ride's start to a place on the course (m), or null when the ride ended before it. */
  timeTo(courseM: number): number | null
  /** The other way round: its place on the course (m) this much moving time (ms) after this ride's start, or null once it was over. */
  placeAt(ms: number): number | null
  /** Its cadence at that moment, rpm. */
  cadenceAt(ms: number): number
}

/** Rides shown at most, and how many recent ones are looked at to pick them. */
const SHOWN = 3
const LOOK_AT = 12
/** A ride that began a little after this one's start still counts, m. */
const START_SLACK_M = 40
/** Less road than this in common is not worth chasing, m. */
const MIN_SHARED_M = 800

function build(ride: recorder.RideRow, samples: SampleRow[], startM: number): PastRide | null {
  const n = samples.length
  const at = new Float64Array(n)
  const t = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const s = samples[i]
    if (s.courseM === undefined) return null
    at[i] = s.courseM
    t[i] = s.t - ride.startedAt - (s.pausedMs ?? 0)
  }
  if (n < 2 || at[0] > startM + START_SLACK_M || at[n - 1] < startM + MIN_SHARED_M) return null
  /** Moving time at a place on the course. */
  const when = (m: number): number => {
    if (m <= at[0]) return t[0]
    let lo = 0
    let hi = n - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (at[mid] <= m) lo = mid
      else hi = mid
    }
    return t[lo] + Math.min(1, (m - at[lo]) / (at[hi] - at[lo] || 1)) * (t[hi] - t[lo])
  }
  const t0 = when(startM)
  /** The sample at or just before a moment of the ride. */
  const sampleAt = (time: number): number => {
    let lo = 0
    let hi = n - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (t[mid] <= time) lo = mid
      else hi = mid
    }
    return lo
  }
  const shared = samples.filter((s) => (s.courseM ?? 0) >= startM)
  return {
    id: ride.id,
    startedAt: ride.startedAt,
    avgPowerW: Math.round(shared.reduce((sum, s) => sum + s.powerW, 0) / shared.length),
    speedMps: (at[n - 1] - startM) / Math.max(1, (when(at[n - 1]) - t0) / 1000),
    fastest: false,
    timeTo: (m) => (m > at[n - 1] ? null : when(m) - t0),
    placeAt: (ms) => {
      const time = t0 + ms
      if (time > t[n - 1]) return null
      const i = sampleAt(time)
      const u = Math.min(1, Math.max(0, (time - t[i]) / (t[i + 1] - t[i] || 1)))
      return Math.max(Math.min(startM, at[n - 1]), at[i] + (at[i + 1] - at[i]) * u)
    },
    cadenceAt: (ms) => samples[sampleAt(t0 + ms)].cadenceRpm,
  }
}

/** Rides made on the fake trainer are only ever chased on the fake trainer. */
export async function loadPastRides(courseId: string, startM: number, fake: boolean): Promise<PastRide[]> {
  const rows = (await recorder.listEndedRides())
    .filter((r) => r.courseId === courseId && (r.origin === 'fake') === fake)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, LOOK_AT)
  const rides: PastRide[] = []
  for (const r of rows) {
    const p = build(r, await recorder.getSamples(r.id), startM)
    if (p) rides.push(p)
  }
  if (rides.length === 0) return []
  const best = rides.reduce((a, b) => (b.speedMps > a.speedMps ? b : a))
  best.fastest = rides.length > 1
  return [best, ...rides.filter((r) => r !== best)].slice(0, SHOWN)
}
