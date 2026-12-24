/**
 * A picture for every workout, shot inside the riding world. A workout keeps
 * its picture, by day and by night. By day an easy ride has the sun behind it
 * and a hard one rides into it. By night the land is lit in the color of the
 * effort: blue easy, green and gold medium, orange and red hard.
 */
import type { Daylight } from './daylight'
import type { WorkoutOption } from './ride'

const EASY = ['d5', 'b2', 'c6', 'b8', 'c7', 'a5', 'd8', 'a8', 'a1']
const MEDIUM = ['d2', 'a6', 'b1', 'd4', 'a2', 'c4', 'a7', 'b7', 'd3', 'b5']
const HARD = ['a3', 'c3', 'd6', 'b4', 'c1', 'd7', 'c2', 'b3', 'c8', 'b6', 'd1', 'a4']
/** `wide` is the full-window size, else the card's. */
export const coverUrl = (id: string, light: Daylight, wide = false): string => `${import.meta.env.BASE_URL}covers/${light}/${id}${wide ? '-wide' : ''}.webp`

const poolOf = (w: WorkoutOption) => (w.tag === 'easy' ? EASY : w.tag === 'hard' || w.rampTest ? HARD : MEDIUM)

/** Each workout's picture, given out in list order so neighbors differ. */
export function coversFor(workouts: WorkoutOption[]): Map<string, string> {
  const n = new Map<string[], number>()
  const out = new Map<string, string>()
  for (const w of workouts) {
    const pool = poolOf(w)
    const i = n.get(pool) ?? 0
    n.set(pool, i + 1)
    out.set(w.id, pool[i % pool.length])
  }
  return out
}
