/**
 * The computer's side of the phone remote: what the ride looks like from the
 * phone, and what a press on the phone does. A press goes through the same
 * functions as the buttons on this screen, with the same limits, so nothing
 * here sends the trainer anything of its own.
 */
import { ride } from '../hooks/useRide'
import type { RideSnapshot } from './ride'
import { isRemoteCode, newRemoteCode, RemoteHost, type Load, type Press, type RemoteView } from './remote'

/** This computer's code. It stays, so a phone is paired once. It belongs to the computer, not to a rider. */
const CODE_KEY = 'ww.remote'

/** What a step changes right now: the same rule as the keyboard's arrows. */
export function loadNow(s: RideSnapshot): { load: Load; value: number } {
  if (s.mode === 'erg') return s.workout?.started ? { load: 'intensity', value: s.workout.intensityPct } : { load: 'watts', value: s.ergTargetW }
  if (s.mode === 'grade' && !s.gradeUnsupported) return { load: 'feel', value: s.gradeFeelPct }
  return { load: 'resistance', value: s.resistancePct }
}

export function remoteView(s: RideSnapshot): RemoteView {
  const on = s.phase === 'ready' || s.phase === 'riding'
  const live = on && !s.stale && s.connection.kind === 'connected'
  const w = s.workout?.started && !s.workout.done ? s.workout : null
  const targetW = s.mode !== 'erg' || s.ergUnsupported ? null : s.workout?.started ? s.workout.targetW : s.ergTargetW
  return {
    phase: s.phase,
    live,
    paused: s.paused,
    powerW: live ? s.powerW : null,
    cadenceRpm: live ? s.cadenceRpm : null,
    ftpW: s.profile.ftpW,
    mode: s.mode,
    modes: s.modes,
    ...loadNow(s),
    targetW,
    interval: w && { index: w.index, of: w.intervals.length, label: w.intervals[w.index].label ?? '', leftS: w.intervalLeftS, nextW: w.nextTargetW },
  }
}

/** Start and End are the page's own buttons: it opens the Ride tab, shows the finish screen and uploads. */
let page: { start: () => void; end: () => void } | null = null
export function onRemotePage(p: typeof page): void {
  page = p
}

function press(p: Press): void {
  const s = ride.getSnapshot()
  const on = s.phase === 'ready' || s.phase === 'riding'
  switch (p.do) {
    case 'step': {
      // The mode changed under the rider's thumb: 5 W must not become 5% of something else.
      if (!on || loadNow(s).load !== p.load) return
      const step = { intensity: ride.stepIntensity, watts: ride.stepErg, resistance: ride.stepResistance, feel: ride.stepGradeFeel }
      return step[p.load](p.by)
    }
    case 'mode':
      if (on && s.modes.includes(p.mode)) ride.setMode(p.mode)
      return
    case 'skip':
      if (s.workout?.index === p.index) ride.skipInterval()
      return
    case 'start':
      if (s.phase === 'ready' && s.connection.kind === 'connected') page?.start()
      return
    case 'end':
      if (s.phase === 'riding') page?.end()
  }
}

export const remoteHost = new RemoteHost(() => remoteView(ride.getSnapshot()), press)

let stop: (() => unknown) | null = null

/** The code this computer already has, or null: nothing connects until the rider first asks for the remote. */
export function remoteCode(): string | null {
  try {
    const c = localStorage.getItem(CODE_KEY)
    return c && isRemoteCode(c) ? c : null
  } catch {
    return null
  }
}

/** Listen for the phone. `fresh`: a new code, so a phone paired before no longer works. */
export function openRemote(fresh = false): string {
  const code = (fresh ? null : remoteCode()) ?? newRemoteCode()
  try {
    localStorage.setItem(CODE_KEY, code)
  } catch {
    // No storage: the code lasts until the tab closes.
  }
  stop?.()
  remoteHost.open(code)
  stop = ride.subscribe(remoteHost.changed)
  return code
}

export function closeRemote(): void {
  stop?.()
  stop = null
  remoteHost.close()
}
