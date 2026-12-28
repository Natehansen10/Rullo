import { useEffect, useRef } from 'react'
import { ride, useRide } from '../hooks/useRide'
import { useRoute } from '../hooks/useRoute'
import { leaveDemo } from '../lib/demo'
import { replaceTo } from '../lib/nav'

const COURSE = 'test-hills'
/** Just before the first real climb, so there is a hill within a minute. */
const START_MI = 1.6
const START_W = 180
/** One press of Push or Ease. Bigger than a rider's own step: a visitor wants to see something happen. */
const STEP_W = 25

/** The app's pages that are not part of a demo. They open in the real app, in place of the demo. */
const OUTSIDE = ['login', 'signup', 'reset', 'welcome', 'with', 'privacy']

/**
 * The demo ride's own bar: it sets the ride up and starts it, gives the
 * visitor the pedals, and offers the way out. See src/lib/demo.ts.
 */
export function DemoBar() {
  const s = useRide()
  const route = useRoute()

  useEffect(() => {
    if (OUTSIDE.includes(route)) leaveDemo(window.location.hash)
    // The demo is the ride and its summary. The app itself needs an account.
    else if (route !== 'ride' && route !== 'summary') replaceTo('#/ride')
  }, [route])

  /** Set up once. A ride ended and started again is the visitor's own doing. */
  const step = useRef(0)
  useEffect(() => {
    if (step.current === 0 && s.coursesLoaded && s.workoutsLoaded && s.phase === 'idle') {
      step.current = 1
      void ride.stageCourse(COURSE).then(() => {
        ride.setStartMi(START_MI)
        ride.confirmSetup(null)
        ride.setErgTarget(START_W)
        ride.setMode('erg')
        ride.connect()
        ride.connectHeartRate()
      })
    } else if (step.current === 1 && s.phase === 'ready' && s.connection.kind === 'connected' && (s.cadenceRpm ?? 0) > 0) {
      step.current = 2
      ride.startRide()
    }
  }, [s])

  const riding = s.phase === 'riding' && route === 'ride'
  // The arrow keys are the pedals. Before the app's own keys, which move by 1 W.
  useEffect(() => {
    if (!riding) return
    const onKey = (e: KeyboardEvent) => {
      const d = e.key === 'ArrowUp' ? STEP_W : e.key === 'ArrowDown' ? -STEP_W : 0
      if (!d || e.metaKey || e.ctrlKey || e.altKey || ride.getSnapshot().mode !== 'erg') return
      e.preventDefault()
      e.stopImmediatePropagation()
      ride.stepErg(d)
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [riding])

  return (
    <aside className="ww-demo" data-ride={(route === 'ride' && s.phase !== 'ended') || undefined} aria-label="Demo ride">
      {riding && s.mode === 'erg' && !s.workout ? (
        <>
          <span>This is a demo. You are the legs.</span>
          <button type="button" onClick={() => ride.stepErg(-STEP_W)}>
            Ease off
          </button>
          <button type="button" onClick={() => ride.stepErg(STEP_W)}>
            Push harder
          </button>
        </>
      ) : (
        <span>This is a demo, with a pretend trainer.</span>
      )}
      <a href="#/signup" data-primary>
        Create free account
      </a>
      <a href="#/welcome">Leave</a>
    </aside>
  )
}
