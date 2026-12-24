/**
 * How the Ride tab looks: the riding world (the whole screen is a road
 * through hills) or the numbers screen it had before. World by default. The
 * setting is per rider (its key is in RIDER_KEYS in rider.ts).
 *
 * The world needs WebGL 2. A rider whose computer asks for less motion starts
 * on Numbers, because the world is all movement; they can still pick World.
 */
export const RIDE_VIEWS = ['world', 'numbers'] as const
export type RideView = (typeof RIDE_VIEWS)[number]
export const RIDE_VIEW_LABEL: Record<RideView, string> = { world: 'World', numbers: 'Numbers' }

const VIEW_KEY = 'ww.rideView'

/** A choice made where storage is unavailable: it still applies this session. */
const unsaved = new Map<string, string>()

function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? unsaved.get(key) ?? null
  } catch {
    return unsaved.get(key) ?? null
  }
}

function write(key: string, v: string): void {
  try {
    localStorage.setItem(key, v)
    unsaved.delete(key)
  } catch {
    unsaved.set(key, v)
  }
}

export const prefersLessMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function rideView(): RideView {
  const v = RIDE_VIEWS.find((x) => x === read(VIEW_KEY))
  return v ?? (prefersLessMotion() ? 'numbers' : 'world')
}
export const setRideView = (v: RideView): void => write(VIEW_KEY, v)

/** Past rides drawn as riders on the road, or only on the board. On by default. */
const GHOSTS_KEY = 'ww.ghosts'
export const ghostsOn = (): boolean => read(GHOSTS_KEY) !== 'off'
export const setGhostsOn = (on: boolean): void => write(GHOSTS_KEY, on ? 'on' : 'off')

/** The same storage for the world's other setting (daylight.ts). */
export const onRiderStorage = { read, write }

let webgl: boolean | null = null
/** Whether this browser can draw the world at all. Asked once. */
export function canDrawWorld(): boolean {
  if (webgl === null) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2')
      webgl = !!gl
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch {
      webgl = false
    }
  }
  return webgl
}
