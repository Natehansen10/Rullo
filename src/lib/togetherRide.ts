/**
 * Joins the shared ride's room to the ride: the friend's pace goes in, this
 * rider's numbers go out, and the host's go starts the ride on both sides.
 * Nothing here can reach the trainer.
 */
import { ride } from '../hooks/useRide'
import { go } from '../hooks/useRoute'
import { together, type Phase, type Plan } from './together'

function phaseNow(): Phase {
  const s = ride.getSnapshot()
  if (s.phase === 'riding') return s.paused || s.stale ? 'paused' : 'riding'
  return s.phase === 'ready' ? 'ready' : s.phase === 'ended' ? 'ended' : 'lobby'
}

/** This tab has ridden in this room: an ended ride then leaves it. */
let rode = false

const tell = () => {
  const phase = phaseNow()
  together.tell({ phase, ...ride.forFriend() })
  if (phase === 'riding' || phase === 'paused') {
    rode = true
    together.begun()
  } else if (phase === 'ended' && rode) together.leave()
}

let stopRide: (() => unknown) | null = null
let goTimer: ReturnType<typeof setTimeout> | undefined
let goAt: number | null = null
/** The host's plan, as last put on the Ride tab. */
let taken: Plan | null = null
let taking: Promise<void> = Promise.resolve()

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
    rode = false
  }
  if (s.status !== 'open' || s.host) taken = null
  else if (s.plan && s.plan !== taken && !s.started) {
    taken = s.plan
    taking = takePlan(s.plan).catch((err) => console.error("Could not take the friend's road and workout:", err))
  }
  if (s.goAt !== goAt) {
    goAt = s.goAt
    clearTimeout(goTimer)
    // Does nothing when this rider's trainer is not connected: they start when they are ready, beside the friend.
    if (goAt !== null) {
      goTimer = setTimeout(() => {
        // The road and the workout first, when this rider came in at the last moment.
        void taking.then(() => {
          if (together.getSnapshot().goAt === null) return
          go('ride')
          ride.startRide()
          together.begun()
        })
      }, goAt - Date.now())
    }
  }
}

/** Once, when the app opens. */
export function startTogether(): void {
  together.subscribe(follow)
  together.restore()
}

/** Whether both browsers have this road and workout: an imported or built one is on this computer only. */
export function planOf(workoutId: string | null): Plan | null {
  const s = ride.getSnapshot()
  const road = s.staged.course
  const w = workoutId === null ? null : s.workouts.find((x) => x.id === workoutId)
  if (road && road.course.source !== 'builtin') return null
  if (w === undefined || (w && w.source !== 'builtin')) return null
  return { courseId: road?.course.id ?? null, startMi: road?.startMi ?? 0, workoutId }
}

/** Put the host's road and workout on this rider's Ride tab. */
async function takePlan(plan: Plan): Promise<void> {
  await new Promise<void>((done) => {
    const look = () => {
      const s = ride.getSnapshot()
      if (!s.coursesLoaded || !s.workoutsLoaded) return
      stop()
      done()
    }
    const stop = ride.subscribe(look)
    look()
  })
  if (ride.getSnapshot().phase === 'ended') ride.newRide()
  await ride.stageCourse(plan.courseId)
  if (plan.courseId) ride.setStartMi(plan.startMi)
  ride.confirmSetup(plan.workoutId)
}

/** Through `with/index.html`, so the link has its own preview card. It goes on to `#/with/<code>`, which still works by itself. */
export const inviteLink = (code: string): string => `${window.location.origin}${import.meta.env.BASE_URL}with/#${code}`
