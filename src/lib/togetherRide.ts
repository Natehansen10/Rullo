/**
 * Joins the shared ride's room to the ride: the friend's pace goes in, this
 * rider's numbers go out, and the host's go starts the ride on both sides.
 * Nothing here can reach the trainer.
 */
import { ride } from '../hooks/useRide'
import { together, type Phase } from './together'

function phaseNow(): Phase {
  const s = ride.getSnapshot()
  if (s.phase === 'riding') return s.paused || s.stale ? 'paused' : 'riding'
  return s.phase === 'ready' ? 'ready' : s.phase === 'ended' ? 'ended' : 'lobby'
}

const tell = () => together.tell({ phase: phaseNow(), ...ride.forFriend() })

let stopRide: (() => unknown) | null = null
let goTimer: ReturnType<typeof setTimeout> | undefined
let goAt: number | null = null

function follow(): void {
  const s = together.getSnapshot()
  const on = s.status === 'joining' || s.status === 'open'
  if (on && !stopRide) {
    ride.rideWith(together.pace)
    stopRide = ride.subscribe(tell)
    tell()
  } else if (!on && stopRide) {
    stopRide()
    stopRide = null
    ride.rideWith(null)
  }
  if (s.goAt !== goAt) {
    goAt = s.goAt
    clearTimeout(goTimer)
    // Does nothing when this rider's trainer is not connected: they start when they are ready, beside the friend.
    if (goAt !== null) goTimer = setTimeout(() => ride.startRide(), goAt - Date.now())
  }
}

/** Once, when the app opens. */
export function startTogether(): void {
  together.subscribe(follow)
}
