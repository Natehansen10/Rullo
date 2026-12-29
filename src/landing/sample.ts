import { METERS_PER_MILE, steadySpeedMps, type RiderParams } from '../lib/physics'
import data from './sample.json'

/** The rider the page's numbers are for: made up, and said to be. */
export const FTP_W = 250
const RIDER: RiderParams = { massKg: 92, cdaM2: 0.34 }
/** What a power does on a road that steep, by the app's own physics. */
export const mphOf = (watts: number, grade = 0) => (steadySpeedMps(RIDER, watts, grade) * 3600) / METERS_PER_MILE

/** Heights along Test Hills, 0 to 1. */
export const HILLS = data.hills
/** A sample ride: average watts in each of 150 equal slices. */
export const RIDE_WATTS = data.watts
export const RIDE_S = 52 * 60

/** The hills as an SVG line in a box w by h, `top` and `foot` left free. */
export const hillLine = (w: number, h: number, top: number, foot: number) =>
  HILLS.map((e, i) => `${i ? 'L' : 'M'}${((i / (HILLS.length - 1)) * w).toFixed(1)},${(h - foot - e * (h - top - foot)).toFixed(1)}`).join('')
