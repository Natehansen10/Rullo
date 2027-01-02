/**
 * How much of the world this computer draws. One level is picked behind the loading screen, by drawing real frames
 * and timing them, and the ride keeps it: a picture that keeps changing looks worse than a plainer one that holds still.
 * It changes in a ride only when that level turns out too slow, or when the graphics card was busy with something else
 * at the start and is free now (Stage.pace).
 */
export interface Detail {
  /** The most pixels the 3D picture is drawn at. The last pass sharpens it up to the size of the screen. */
  pixels: number
  /** The most pixels the finished picture has. The browser stretches it the rest of the way. */
  screen: number
  /**
   * Samples per pixel, for smooth edges. 0: the last pass smooths them (post.ts). On a graphics chip inside a processor
   * two samples take longer than three times the pixels do, and that many more pixels look far clearer.
   */
  samples: number
  /** Share of the grass, 0 to 1. Also how far out the full trees reach. */
  plants: number
  /** Width of the shadow map, in its own pixels. */
  shadow: number
}

interface Level extends Detail {
  /** How long a frame takes next to the plainest level, on a graphics chip inside a processor. Only to guess what to try next. */
  cost: number
  /** The longest a frame may take behind the loading screen, in ms: the page's share and the graphics card's, one after the other. In a ride they work at the same time. */
  most: number
}

export const DETAILS: readonly Level[] = [
  { pixels: 2560 * 1440, screen: 2560 * 1440, samples: 4, plants: 1, shadow: 2048, cost: 4.4, most: 10 },
  { pixels: 2_300_000, screen: 2560 * 1440, samples: 4, plants: 0.7, shadow: 2048, cost: 3.8, most: 10 },
  // As many pixels as most screens have, so nothing is stretched. It may take long: the last level looks far less clear and saves only a quarter.
  { pixels: 2_300_000, screen: 2560 * 1440, samples: 0, plants: 0.5, shadow: 1024, cost: 1.35, most: 20 },
  { pixels: 1_300_000, screen: 2_300_000, samples: 0, plants: 0.22, shadow: 1024, cost: 1, most: Infinity },
]
export const LAST_DETAIL = DETAILS.length - 1

/** A frame at this level took `ms`. The most detail that should take no longer than it may. share: of that time. */
export function fitting(level: number, ms: number, share = 1): number {
  return DETAILS.findIndex((d) => (ms * d.cost) / DETAILS[level].cost <= d.most * share)
}

/** What the last ride on this computer was drawn at: where the next one starts timing. About the computer, not the rider, so it is not a rider's key. */
const KEY = 'ww.world-detail'
/** How long a level that was too slow in a ride is not tried again at the start of one. */
const KEEP_MS = 3 * 24 * 3600_000

/** `slow`: the plainest level that was too slow in a ride not long ago, or -1. */
export function rememberedDetail(): { level: number; slow: number } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { level?: unknown; slow?: unknown; at?: unknown } | null
    if (v && typeof v.level === 'number' && typeof v.at === 'number') {
      const level = Math.min(LAST_DETAIL, Math.max(0, Math.round(v.level)))
      return { level, slow: typeof v.slow === 'number' && Date.now() - v.at < KEEP_MS ? Math.min(level - 1, Math.round(v.slow)) : -1 }
    }
  } catch {
    // Unreadable or blocked: start from the top.
  }
  return { level: 0, slow: -1 }
}
export function rememberDetail(level: number, slow: number): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ level, slow, at: Date.now() }))
  } catch {
    // Storage is blocked: the next ride works it out again.
  }
}
