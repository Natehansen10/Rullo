/**
 * A picture for every workout, shot inside the riding world. A workout keeps
 * its picture, by day and by night. By day an easy ride has the sun behind it
 * and a hard one rides into it. By night the moon lights the land, and the light
 * the rider leaves on the road has the color of the effort: blue easy, green and
 * gold medium, orange and red hard.
 */
import type { Daylight } from './daylight'
import type { WorkoutOption } from './ride'

const EASY = ['d5', 'b2', 'c6', 'b8', 'c7', 'a5', 'd8', 'a8', 'a1']
const MEDIUM = ['d2', 'a6', 'b1', 'd4', 'a2', 'c4', 'a7', 'b7', 'd3', 'b5']
const HARD = ['a3', 'c3', 'd6', 'b4', 'c1', 'd7', 'c2', 'b3', 'c8', 'b6', 'd1', 'a4']
/** One file: `wide` is 1920 px, else the 800 px card. */
export const coverUrl = (id: string, light: Daylight, wide = false): string => `${import.meta.env.BASE_URL}covers/${light}/${id}${wide ? '-wide' : ''}.webp`

const cover4k = (id: string, light: Daylight) => `${import.meta.env.BASE_URL}covers/${light}/${id}-4k.webp`

// The browser picks the file its screen can show. `src` comes last: a browser that sees it first may load it too.
/** A full-window picture, for an `<img>`: 1920 px, or 4K on a large or dense screen. It comes before the cards' pictures. React 18 knows the attribute in lowercase only. */
export const heroCover = (id: string, light: Daylight) => ({ fetchpriority: 'high', sizes: '100vw', srcSet: `${coverUrl(id, light, true)} 1920w, ${cover4k(id, light)} 3840w`, src: coverUrl(id, light, true) })

/** A card's picture, for an `<img>`: 800 px, or 1920 px where a card is drawn larger than that. A phone always gets the small one (260px, times 3), to load quickly. */
export const cardCover = (id: string, light: Daylight) => ({ sizes: '(max-width: 700px) 260px, 24vw', srcSet: `${coverUrl(id, light)} 800w, ${coverUrl(id, light, true)} 1920w`, src: coverUrl(id, light) })

const poolOf = (w: WorkoutOption) => (w.tag === 'easy' ? EASY : w.tag === 'hard' || w.rampTest ? HARD : MEDIUM)

/** Workouts that came later and have a picture of their own, so nobody else's changed. */
const OWN: Record<string, string> = { 'test-20': 'b2' }

/** Each workout's picture, given out in list order so neighbors differ. */
export function coversFor(workouts: WorkoutOption[]): Map<string, string> {
  const n = new Map<string[], number>()
  const out = new Map<string, string>()
  for (const w of workouts) {
    if (OWN[w.id]) {
      out.set(w.id, OWN[w.id])
      continue
    }
    const pool = poolOf(w)
    const i = n.get(pool) ?? 0
    n.set(pool, i + 1)
    out.set(w.id, pool[i % pool.length])
  }
  return out
}
