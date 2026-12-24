/** Length filters on the Workout tab, named for the ride they hold. Each takes workouts up to its limit in minutes. */
export const LENGTHS = [
  { id: '15', label: '15 min', maxMin: 20 },
  { id: '30', label: '30 min', maxMin: 37 },
  { id: '45', label: '45 min', maxMin: 50 },
  { id: '60', label: '1 h', maxMin: 80 },
  { id: '90', label: '1.5 h', maxMin: 105 },
  { id: '120', label: '2 h+', maxMin: Infinity },
] as const
export type LengthId = (typeof LENGTHS)[number]['id']

const bucketOf = (durationS: number) => LENGTHS.find((b) => durationS / 60 <= b.maxMin) as (typeof LENGTHS)[number]

/** The filter a workout is under. A ramp test is under none: it lasts as long as the rider does. */
export const lengthOf = (w: { rampTest: boolean; durationS: number }): LengthId | null => (w.rampTest ? null : bucketOf(w.durationS).id)

/** The filter a workout of this duration shows under, e.g. "1 h". The builder tells the rider. */
export const lengthBucketLabel = (durationS: number): string => bucketOf(durationS).label
