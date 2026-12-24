/**
 * Day or night where the rider is, for the riding world and the pages around it.
 *
 * It asks for no location and sends nothing. The browser's time zone says
 * roughly how far east the rider is and which half of the world they are in;
 * with the date that is enough to know whether the sun is up, give or take
 * half an hour. The rider can also just pick one.
 */
import { onRiderStorage } from './rideView'

export type Daylight = 'day' | 'night'
export const DAYLIGHT_CHOICES = ['auto', 'day', 'night'] as const
export type DaylightChoice = (typeof DAYLIGHT_CHOICES)[number]
export const DAYLIGHT_LABEL: Record<DaylightChoice, string> = { auto: 'By the clock', day: 'Day', night: 'Night' }

/** Per rider, and in a backup. Values from the first world's three lights read as By the clock. */
const KEY = 'ww.worldLight'
const { read, write } = onRiderStorage

/** Far enough from the equator to be typical, not exact. */
const LATITUDE_DEG = 40
/** The sky still has color for a while after sunset: night starts when the sun is this far under. */
const NIGHT_BELOW_DEG = -4
const CHECK_MS = 60_000

const RAD = Math.PI / 180

/** How high the sun is, in degrees, at `now` in the browser's own time zone. */
export function sunHeightDeg(now: Date): number {
  const y = now.getFullYear()
  // Minutes behind UTC, so west is positive. Summer time is the smaller of the two.
  const jan = new Date(y, 0, 1).getTimezoneOffset()
  const jul = new Date(y, 6, 1).getTimezoneOffset()
  const lat = (jan < jul ? -LATITUDE_DEG : LATITUDE_DEG) * RAD
  const standard = Math.max(jan, jul)
  const day = (Date.UTC(y, now.getMonth(), now.getDate()) - Date.UTC(y, 0, 1)) / 86_400_000
  const tilt = -23.44 * RAD * Math.cos(((day + 10) / 365.25) * 2 * Math.PI)
  // Solar time: the zone's own middle has the sun highest at 12:00 standard time.
  const solarH = (now.getTime() / 3_600_000 - standard / 60) % 24
  const turn = (solarH - 12) * 15 * RAD
  return Math.asin(Math.sin(lat) * Math.sin(tilt) + Math.cos(lat) * Math.cos(tilt) * Math.cos(turn)) / RAD
}

export function daylightChoice(): DaylightChoice {
  return DAYLIGHT_CHOICES.find((x) => x === read(KEY)) ?? 'auto'
}

/** What to draw now: the rider's choice, or what it is outside. */
export function dayOrNight(now = new Date()): Daylight {
  const c = daylightChoice()
  if (c !== 'auto') return c
  return sunHeightDeg(now) > NIGHT_BELOW_DEG ? 'day' : 'night'
}

const listeners = new Set<(d: Daylight) => void>()
let last: Daylight | null = null
let timer: ReturnType<typeof setInterval> | undefined

function check(): void {
  const d = dayOrNight()
  if (d === last) return
  last = d
  listeners.forEach((fn) => fn(d))
}

export function setDaylightChoice(c: DaylightChoice): void {
  write(KEY, c)
  if (listeners.size > 0) check()
}

/** Calls `fn` each time day turns to night or back, or the rider picks the other one. Returns the way to stop. */
export function onDaylight(fn: (d: Daylight) => void): () => void {
  if (listeners.size === 0) {
    last = dayOrNight()
    timer = setInterval(check, CHECK_MS)
  }
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
    if (listeners.size === 0) clearInterval(timer)
  }
}
