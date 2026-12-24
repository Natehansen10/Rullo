/**
 * A picture for every workout, shot inside the riding world. A workout keeps
 * its picture: easy rides are in daylight, hard ones at dusk.
 */
import type { WorkoutOption } from './ride'

const EASY = ['d5', 'b2', 'c6', 'b8', 'c7', 'a5', 'd8', 'a8', 'a1']
const MEDIUM = ['d2', 'a6', 'b1', 'd4', 'a2', 'c4', 'a7', 'b7', 'd3', 'b5']
const HARD = ['a3', 'c3', 'd6', 'b4', 'c1', 'd7', 'c2', 'b3', 'c8', 'b6', 'd1', 'a4']
const WIDE = ['start', 'd6', 'c1', 'd2', 'a3', 'b4', 'c3', 'd4']

export const coverUrl = (id: string, wide = false): string => `${import.meta.env.BASE_URL}covers/${id}${wide && WIDE.includes(id) ? '-wide' : ''}.webp`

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
