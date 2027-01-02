/**
 * Racing who you were: the rider's best 20 minutes of an earlier month, sent
 * up a real climb beside them. That rider is worked out, not recorded: a
 * steady effort at the month's best 20 minute power, with the same speed
 * model, road and weight as the ride itself. It is a rider on the road and a
 * row on the board, and changes nothing about the ride or the trainer.
 */
import type { PastRide } from './chase'
import { gradeAt, type Course } from './course'
import type { RideDetail } from './rideDetail'
import { METERS_PER_MILE, SpeedModel, type RiderParams } from './physics'

/** Close to 6 or 7% from the first yard for longer than anybody climbs in 20 minutes. */
export const RACE_COURSE = { id: 'sa-calobra', name: 'Sa Calobra' }
export const RACE_S = 1200
const CADENCE_RPM = 80

export interface Race {
  /** "October": who is raced. */
  name: string
  powerW: number
  courseId: string
  startM: number
}

/** Per rider. The race that is set up, so a reload in the middle of it keeps it. */
const KEY = 'ww.race'

export function setRace(r: Race | null): void {
  try {
    if (r) localStorage.setItem(KEY, JSON.stringify(r))
    else localStorage.removeItem(KEY)
  } catch {
    // storage unavailable: the road is ridden without them
  }
}

/** The race set up for this road from this start, or null. */
export function raceOn(courseId: string | null | undefined, startM: number): Race | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Race> | null
    if (!v || typeof v.name !== 'string' || typeof v.powerW !== 'number' || !(v.powerW > 0) || typeof v.startM !== 'number') return null
    return v.courseId === courseId && Math.abs(v.startM - startM) < 1 ? { name: v.name.slice(0, 30), powerW: v.powerW, courseId: v.courseId!, startM } : null
  } catch {
    return null
  }
}

/** Where the other rider is on the course each second of the 20 minutes, meters. */
function placesOf(race: Race, course: Course, rider: RiderParams): Float64Array {
  const at = new Float64Array(RACE_S + 1)
  const speed = new SpeedModel(rider)
  at[0] = race.startM
  for (let i = 1; i <= RACE_S; i++) at[i] = at[i - 1] + speed.step(race.powerW, 1, gradeAt(course, at[i - 1]), true)
  return at
}

/** The other rider, as a past ride to chase. Their ride is over after 20 minutes. */
export function rivalOf(race: Race, course: Course, rider: RiderParams): PastRide {
  const at = placesOf(race, course, rider)
  return {
    id: -1,
    startedAt: 0,
    label: race.name,
    avgPowerW: Math.round(race.powerW),
    speedMps: (at[RACE_S] - at[0]) / RACE_S,
    fastest: false,
    timeTo: (m) => {
      if (m > at[RACE_S]) return null
      let lo = 0
      let hi = RACE_S
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1
        if (at[mid] <= m) lo = mid
        else hi = mid
      }
      return (lo + Math.min(1, Math.max(0, (m - at[lo]) / (at[hi] - at[lo] || 1)))) * 1000
    },
    placeAt: (ms) => {
      const s = Math.max(0, ms / 1000)
      if (s > RACE_S) return null
      const i = Math.min(RACE_S - 1, Math.floor(s))
      return at[i] + (at[i + 1] - at[i]) * (s - i)
    },
    cadenceAt: () => CADENCE_RPM,
  }
}

export interface RaceResult {
  name: string
  /** Miles in the first 20 minutes. */
  mineMi: number
  theirsMi: number
}

/** How it went: both after 20 minutes of riding. Null: the ride was shorter than that. */
export function raceResult(race: Race, course: Course, rider: RiderParams, samples: RideDetail['samples']): RaceResult | null {
  // Riding time: a wait before the first turn of the pedals is in `pausedMs` from the first second on.
  const moving = (s: RideDetail['samples'][number]) => s.t - (s.pausedMs ?? 0)
  const t0 = samples.length ? moving(samples[0]) : 0
  const mark = samples.find((s) => moving(s) - t0 >= RACE_S * 1000)
  if (!mark) return null
  const at = placesOf(race, course, rider)
  // Never further than the road: both could pass its end only on a much shorter one.
  const mine = Math.min(mark.courseM ?? race.startM + mark.distanceM, course.lengthM) - race.startM
  return { name: race.name, mineMi: mine / METERS_PER_MILE, theirsMi: (at[RACE_S] - at[0]) / METERS_PER_MILE }
}
