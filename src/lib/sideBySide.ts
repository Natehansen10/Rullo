/**
 * How two riders stay together: both move at the average of their own speeds,
 * and a small nudge closes what the internet's delay opens. Each browser works
 * out its own side from the friend's latest reading, so nothing waits on the
 * network: with no fresh reading, or a friend who has stopped, the rider rides
 * at their own speed as on any ride.
 *
 * Only speed and place are shared. Power, heart rate, the workout's targets
 * and everything sent to the trainer stay the rider's own.
 */

/** A friend's reading, as it matters for the pace. */
export interface Pace {
  /** When it arrived here, ms. */
  at: number
  /** Pedaling or rolling: not paused, not waiting, not done. */
  moving: boolean
  /** Where they are, meters along the road. */
  placeM: number
  /** What their own effort makes, m/s. */
  ownMps: number
  /** What they were moving at, m/s. */
  pairMps: number
}

/** No reading for this long: ride on alone until they are back. */
export const FRIEND_FRESH_MS = 5000
/** A gap bigger than this is not closed by riding: the one behind is put beside the one ahead. */
export const REJOIN_M = 60
/** Share of the gap each rider closes a second, and how much that may change the pace. */
const CLOSE_PER_S = 0.2
const CLOSE_MAX = 0.3

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export const withFriend = (f: Pace | null, now: number): f is Pace => !!f && f.moving && now - f.at <= FRIEND_FRESH_MS

/** Where the friend is by now, meters. */
const placeNow = (f: Pace, now: number) => f.placeM + (f.pairMps * clamp(now - f.at, 0, FRIEND_FRESH_MS)) / 1000

/** Meters to skip ahead to be beside the friend again (after a stop, a reload or lost internet). 0 when close, or when it is the friend who is behind. */
export function rejoinM(f: Pace | null, placeM: number, now: number): number {
  if (!withFriend(f, now)) return 0
  const gap = placeNow(f, now) - placeM
  return gap > REJOIN_M ? gap : 0
}

/** The speed to move at, m/s, given what the rider's own effort makes. */
export function pairSpeed(f: Pace | null, ownMps: number, placeM: number, now: number): number {
  if (!withFriend(f, now)) return ownMps
  const pace = (ownMps + f.ownMps) / 2
  const gap = placeNow(f, now) - placeM
  // Far ahead: the friend is about to be put beside this rider.
  if (Math.abs(gap) > REJOIN_M) return pace
  return Math.max(0, pace + clamp(gap * CLOSE_PER_S, -CLOSE_MAX * pace, CLOSE_MAX * pace))
}
