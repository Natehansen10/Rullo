/**
 * How much of the world this computer draws. One level is picked behind the loading screen, by drawing real frames
 * and timing them, and the ride keeps it: a picture that keeps changing looks worse than a plainer one that holds still.
 */
export interface Detail {
  /** The most pixels the 3D picture is drawn at. The last pass sharpens it up to the size of the screen. */
  pixels: number
  /** The most pixels the finished picture has. The browser stretches it the rest of the way. */
  screen: number
  /** Samples per pixel, for smooth edges. */
  samples: number
  /** Share of the grass, 0 to 1. Also how far out the full trees reach. */
  plants: number
  /** Width of the shadow map, in its own pixels. */
  shadow: number
}

export const DETAILS: readonly Detail[] = [
  { pixels: 2560 * 1440, screen: 2560 * 1440, samples: 4, plants: 1, shadow: 2048 },
  { pixels: 2_300_000, screen: 2560 * 1440, samples: 4, plants: 0.7, shadow: 2048 },
  { pixels: 1_500_000, screen: 2_600_000, samples: 4, plants: 0.5, shadow: 1024 },
  { pixels: 1_000_000, screen: 1_900_000, samples: 4, plants: 0.35, shadow: 1024 },
  { pixels: 640_000, screen: 1_200_000, samples: 2, plants: 0.22, shadow: 1024 },
]
export const LAST_DETAIL = DETAILS.length - 1

/** A frame has 16.7 ms at 60 a second. Hills and woods cost more than the place that was timed, and the page needs some. */
export const FRAME_BUDGET_MS = 10

/** This much of a frame takes as long at every level: the rider, the trees, the shadows. */
const ALWAYS = 0.3
/** How many pixels a level draws in a window of this many. */
const pixelsAt = (level: number, window: number) => Math.min(DETAILS[level].pixels, DETAILS[level].screen, window)
/** A frame at this level took `ms`, and that is too long. The first level below it that should fit. */
export function plainer(level: number, ms: number, window: number): number {
  let to = level + 1
  while (to < LAST_DETAIL && ms * (ALWAYS + (1 - ALWAYS) * (pixelsAt(to, window) / pixelsAt(level, window))) > FRAME_BUDGET_MS) to++
  return to
}

/** What an earlier ride on this computer had to drop to. About the computer, not the rider, so it is not a rider's key. */
const KEY = 'ww.world-detail'
/** After this it may try more again: a laptop that was on battery may be plugged in. */
const KEEP_MS = 3 * 24 * 3600_000

export function rememberedDetail(): number {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { level?: unknown; at?: unknown } | null
    if (v && typeof v.level === 'number' && typeof v.at === 'number' && Date.now() - v.at < KEEP_MS)
      return Math.min(LAST_DETAIL, Math.max(0, Math.round(v.level)))
  } catch {
    // Unreadable or blocked: start from the top.
  }
  return 0
}
export function rememberDetail(level: number): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ level, at: Date.now() }))
  } catch {
    // Storage is blocked: the next ride works it out again.
  }
}
