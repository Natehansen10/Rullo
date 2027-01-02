import { Children, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from './components/Button'
import { ElevationProfile } from './components/ElevationProfile'
import type { PlanDay } from './lib/trainingPlan'
import { savedPlan } from './lib/planSetup'
import { PageGuard } from './components/Guards'
import { HomePage } from './components/HomePage'
import { RideWorld } from './components/RideWorld'
import { RideSummaryPage } from './components/RideSummaryPage'
import { ProfilePage } from './components/ProfilePage'
import { RiderProfile } from './components/RiderProfile'
import { MetricTile } from './components/MetricTile'
import { AccountBlock } from './components/AccountBlock'
import { PairingStep } from './components/PairingStep'
import { PrivacyPage } from './components/PrivacyPage'
import { PowerTrace } from './components/PowerTrace'
import { PhonePanel } from './components/PhoneRemote'
import { SegmentedControl } from './components/SegmentedControl'
import { StatusPill, type StatusTone } from './components/StatusPill'
import { StravaBlock } from './components/StravaBlock'
import { isOnStrava, StravaUpload } from './components/StravaUpload'
import { Stepper } from './components/Stepper'
import { TabNav } from './components/TabNav'
import { LoginPage } from './components/LoginPage'
import { StartPage } from './components/StartPage'
import { beforeStart, JoinPage, TogetherRow, type MyName } from './components/Together'
import { WorkoutBuilder } from './components/WorkoutBuilder'
import { WorkoutPage } from './components/WorkoutPage'
import { WorkoutRow } from './components/WorkoutRow'
import {
  ERG_MAX_W,
  ERG_MIN_W,
  ERG_STEPS_W,
  GRADE_FEEL_STEPS_PCT,
  INTENSITY_MAX_PCT,
  INTENSITY_MIN_PCT,
  INTENSITY_STEPS_PCT,
  FIRST_DATA_STAGGER_MS,
  RESISTANCE_STEPS_PCT,
  SMOOTHING_OPTIONS,
  POWER_ZONE_COLOR,
  ZONE_HOLD_S,
} from './config'
import { useHeld } from './hooks/useHeld'
import { ride, useRide } from './hooks/useRide'
import { beforeTrip, go, goPost, goStart, goSummary, href, inSetup, isRoute, leaveSetup, postHref, profileHref, usePosting, useProfileSection, useInviteCode, useRoadCode, useRoute, useSummaryId, useWorkoutId, workoutHref, type Route } from './hooks/useRoute'
import { useAccount } from './hooks/useAccount'
import { landAround } from './lib/map/aroundCourse'
import { goBack, leaveTo, pushTo, replaceTo, scrollOnArrival } from './lib/nav'
import { isWayIn, rememberNext, takeNext, takeSignup } from './lib/session'
import { downloadBackup, restoreBackup } from './lib/backup'
import { isDemo } from './lib/demo'
import { account } from './lib/account'
import { claimAccount, releaseAccount, sync } from './lib/sync'
import { remoteAvailable } from './lib/remote'
import { closeRemote, onRemotePage, openRemote, remoteCode, remoteHost } from './lib/remoteRide'
import { applyTheme, setPageDark, setPageLight } from './lib/theme'
import * as recorder from './lib/recorder'
import { canDrawWorld, RIDE_VIEW_LABEL, RIDE_VIEWS, rideView, setRideView, type RideView } from './lib/rideView'
import { addRider, listRiders, onRiderChanged, removeRider, renameRider, switchRider, switchRiderSignedIn } from './lib/rider'
import { useTogether } from './hooks/useTogether'
import { together, TOGETHER_COUNTDOWN_MS } from './lib/together'
import { planOf } from './lib/togetherRide'
import { useStrava } from './hooks/useStrava'
import { ridesForStrava, stravaFile, stravaWords, type RideSnapshot } from './lib/ride'
import type { StravaMark } from './lib/recorder'
import { AUTO_UPLOAD_MIN_S, autoUploadOn, strava } from './lib/strava'
import { RACE_COURSE, setRace, type Race } from './lib/race'
import { zoneAt } from './lib/workout'
import { builder, type ReturnTo } from './lib/workoutDraft'

/** The screens anyone may open. Everything else is the app, and needs a sign-in. */
const OPEN_ROUTES: readonly Route[] = ['login', 'signup', 'reset', 'welcome', 'privacy', 'with', 'road']

/** A rider who asks for the landing page (`#/welcome`) from inside the app. */
const LandingPage = lazy(() => import('./landing/LandingPage'))
/** The road planner. Its own file, so the app starts without it. */
const PlanPage = lazy(() => import('./components/PlanPage'))
/** The training plan, its own download for the same reason. */
const FitnessPage = lazy(() => import('./components/FitnessPage'))
const TrainingPage = lazy(() => import('./components/TrainingPage'))

// The app puts each screen where it was left (see scrollOnArrival), once its lists are drawn.
window.history.scrollRestoration = 'manual'

const EMPTY = '--'
const CONFIRM_MS = 3000
/** A ride Strava could not take is tried again this often while the page is open. */
const STRAVA_RETRY_MS = 5 * 60 * 1000
/** Back from Strava's sign-in, a ride this recent is still the one that just ended. */
const JUST_ENDED_MS = 60 * 60 * 1000
/**
 * The top bar's right slot changes under the pointer. A click on End Ride is
 * ignored this long after Start, and one on New ride this long after Confirm
 * end, so a double click cannot run into the next button.
 */
const START_GUARD_MS = 1000
/** A new rider's name ("Rider 1"), which a name typed at sign-up replaces. */
const DEFAULT_RIDER_NAME = /^Rider \d+$/

function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

function formatClock(t: number): string {
  return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** "12:22 AM" today, "Dec 30, 12:22 AM" before that. */
function formatWhen(t: number): string {
  const day = new Date(t)
  const today = day.toDateString() === new Date().toDateString()
  return today ? formatClock(t) : `${day.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${formatClock(t)}`
}

/** `busy`: something is being tried (connecting, reconnecting), so the pill's dot breathes. A steady state never does. */
function status(s: RideSnapshot): { tone: StatusTone; label: string; busy?: boolean } {
  if (!s.supported) return { tone: 'error', label: 'Not supported' }
  if (s.phase === 'ended') return { tone: 'idle', label: 'Ride ended' }
  const c = s.connection
  if (c.kind === 'reconnecting') return { tone: 'warn', label: c.attempt > c.max ? 'Reconnecting' : `Reconnecting ${c.attempt}/${c.max}`, busy: true }
  if (s.stale) {
    if (c.kind === 'failed' || c.kind === 'disconnected') return { tone: 'error', label: 'Disconnected' }
    return { tone: 'warn', label: 'Reconnecting', busy: true }
  }
  if (c.kind === 'connecting') return { tone: 'warn', label: 'Connecting', busy: true }
  if (s.paused) return { tone: 'idle', label: 'Paused' }
  // Connected and waiting for Start: nothing is being saved, and the pill says so.
  if (c.kind === 'connected') return s.phase === 'ready' ? { tone: 'warn', label: 'Not recording' } : { tone: 'on', label: 'Connected' }
  return { tone: 'idle', label: 'Not connected' }
}

/** A key pressed in a field is typing, not a shortcut. */
function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

/** One hint for every mode, so it never changes width: the unit is on the value beside it. */
const KEY_HINT = '↑↓ 1  ·  +/− 5  ·  shift ↑↓ 10  ·  E mode'
const MODE_LABEL = { resistance: 'Resistance', erg: 'ERG', grade: 'Grade' } as const
const TABS = [
  { id: 'home', label: 'Home', href: href('home') },
  { id: 'ride', label: 'Ride', href: href('ride') },
  { id: 'workout', label: 'Workout', href: href('workout') },
  { id: 'training', label: 'Plan', href: href('training') },
  { id: 'profile', label: 'Profile', href: href('profile') },
] as const

/** The Start button's words: the workout starts with the ride. */
function startLabel(s: RideSnapshot): string {
  return s.workout ? 'Start workout' : 'Start ride'
}

/**
 * Who sets the load right now, in plain words: the workout (ERG follows its
 * targets), the hills (Grade follows the course) or the rider (a resistance
 * level or their own ERG target). Short: the control row has about 140px for
 * it at 1280 on a course.
 */
function loadOwner(s: RideSnapshot): string {
  if (s.phase === 'ended') return 'Ride ended.'
  const erg = s.mode === 'erg' && !s.ergUnsupported
  const grade = s.mode === 'grade' && !s.gradeUnsupported && !!s.course
  if (grade) return 'Hills set the load.'
  const w = s.workout
  if (erg && w?.started) return w.done ? 'Workout is done.' : 'Workout sets the load.'
  // A workout is loaded and waiting: the rider's own target or level until Start workout.
  if (w && !w.started) return 'You set the load for now.'
  return 'You set the load.'
}

/** The course's part, for the course row: it always sets speed and distance, and the load only in Grade. */
function courseNote(s: RideSnapshot): string {
  return s.mode === 'grade' && !s.gradeUnsupported ? 'The course sets speed and the load.' : 'The course sets speed, not the load.'
}

/** The second line of the control row: what the trainer is doing, or what the rider should do next. */
function controlDetail(s: RideSnapshot): string | null {
  const erg = s.mode === 'erg'
  const grade = s.mode === 'grade'
  const started = !!s.workout?.started
  const moving = s.phase === 'riding' ? !s.paused : s.phase === 'ready' && ((s.cadenceRpm ?? 0) > 0 || (s.powerW ?? 0) > 0)
  if (s.phase === 'ended') return 'Press New ride.'
  // Paused comes first: a stopped rider is told how to go on, whatever the mode or the workout.
  if (s.paused && s.connection.kind === 'connected') return 'Paused. Pedal to resume.'
  if (started && !s.workout?.done && !erg && s.controlState !== 'unsupported') return 'Workout targets are off.'
  if (grade && s.gradeUnsupported) return 'No grade control here.'
  if (erg && s.ergUnsupported) return 'No ERG on this trainer.'
  if (!erg && s.controlState === 'unsupported') return 'No resistance control.'
  if (s.controlState === 'failed' && moving && !(erg && s.ergReleased)) return 'Refused. Retrying.'
  if (s.connection.kind !== 'connected') {
    return erg && !started ? `${Math.round((s.ergTargetW / s.profile.ftpW) * 100)}% FTP · on connect` : 'Applies on connect'
  }
  if (erg && s.ergReleased && !s.ergUnsupported && s.phase === 'riding') return 'Released until 60 rpm.'
  // Waiting for Start: say so here too, where the rider's hands are.
  if (s.phase === 'ready') return `Press ${startLabel(s)}.`
  if (grade) return `Hill feel · trainer ${s.trainerGradePct.toFixed(1)}%`
  if (erg && s.ergEasing) return 'Easing in to target'
  if (erg && started && s.workout?.rampTest?.on && s.workout.rampTest.steady) return 'More in your legs? Turn it up.'
  if (erg && started) return s.workout?.done ? 'Holding the last target' : 'Intensity, every target'
  if (erg) return `${Math.round((s.ergTargetW / s.profile.ftpW) * 100)}% FTP`
  if (s.controlState === 'sending') return 'Setting'
  return null
}

/** The one line over the world's zone bar: what the rider should do or know, else who sets the load. */
function worldLoad(s: RideSnapshot): string {
  const fine =
    s.phase === 'riding' &&
    !s.paused &&
    s.connection.kind === 'connected' &&
    s.controlState !== 'failed' &&
    s.controlState !== 'unsupported' &&
    !(s.mode === 'erg' && (s.ergReleased || s.ergUnsupported))
  return fine ? loadOwner(s) : (controlDetail(s) ?? loadOwner(s))
}

/**
 * Control row status: always two lines, each on one line, so nothing moves
 * when the words change. Who sets the load, then the detail.
 */
function controlStatus(s: RideSnapshot): ReactNode {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-fg">{loadOwner(s)}</span>
      <span className="truncate">{controlDetail(s) ?? '\u00a0'}</span>
    </span>
  )
}

/** Within this many rpm of a cadence cue counts as on target (Zwift prompts at about the same). */
const CADENCE_ON_TARGET_RPM = 5

/**
 * The workout's cadence cue for the Cadence tile: "target 90" (the tile's unit is rpm), toned on, under
 * or over once the workout runs. A cue for the rider only; the trainer holds
 * power in ERG whatever the cadence.
 */
function cadenceCue(s: RideSnapshot, live: boolean): ReactNode {
  const target = s.workout?.cadenceTargetRpm ?? null
  if (target === null || s.phase === 'ended') return null
  const judged = live && s.workout?.started && !s.stale && !s.paused && s.cadenceRpm !== null
  const diff = judged ? (s.cadenceRpm as number) - target : 0
  const tone = !judged
    ? 'text-fg-muted'
    : diff < -CADENCE_ON_TARGET_RPM
      ? 'text-state-under'
      : diff > CADENCE_ON_TARGET_RPM
        ? 'text-state-over'
        : 'text-state-on'
  const word = !judged ? '' : diff < -CADENCE_ON_TARGET_RPM ? ' · under' : diff > CADENCE_ON_TARGET_RPM ? ' · over' : ' · on'
  return (
    <span className={`font-mono text-mono whitespace-nowrap ${tone}`}>
      target {target}{word}
    </span>
  )
}

/**
 * The Heart rate tile's label-row control: one button whose word follows the
 * sensor (Connect, Connecting, Disconnect, Reconnecting, Retry). It stays the
 * same element through every state, so keyboard focus stays on it. Pressing it
 * while it reconnects stops the retries.
 */
function heartRateAction(s: RideSnapshot): ReactNode {
  const st = s.heartRate.status
  if (!s.supported) return null
  const idle = st === 'off' || st === 'failed'
  if (idle && s.heartRate.viaTrainer) {
    return (
      <span className="font-mono text-mono whitespace-nowrap text-fg-muted" title="From the sensor paired to your trainer">
        Trainer
      </span>
    )
  }
  const word = { off: 'Connect', failed: 'Retry', connecting: 'Connecting', connected: 'Disconnect', reconnecting: 'Reconnecting' }[st]
  const label = {
    off: 'Connect a heart rate sensor',
    failed: 'Heart rate sensor lost. Connect it again',
    connecting: 'Connecting the heart rate sensor',
    connected: 'Disconnect heart rate sensor',
    reconnecting: 'Heart rate sensor lost, reconnecting. Press to stop',
  }[st]
  return (
    <button
      type="button"
      className={`ww-tile-link ${st === 'reconnecting' ? 'text-state-under' : ''}`}
      aria-label={label}
      aria-disabled={st === 'connecting'}
      onClick={idle ? ride.connectHeartRate : st === 'connecting' ? undefined : ride.disconnectHeartRate}
    >
      {word}
    </button>
  )
}

function Notice({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-surface px-6 py-4">
      <div className="flex flex-col gap-1">
        <span className="font-semibold text-fg">{title}</span>
        {children && <span className="text-fg-muted">{children}</span>}
      </div>
      {actions && <div className="flex gap-3">{actions}</div>}
    </div>
  )
}

/** The workout's own buttons, for the world: Skip interval, and the FTP a ramp test came to. The Numbers screen has them in its workout row. */
function WorkoutActions({ s }: { s: RideSnapshot }) {
  const w = s.workout
  if (!w || s.phase === 'ended') return null
  const test = w.rampTest
  const estimate = test?.ended ? test.ftpW : null
  const skip = w.started && !w.done
  if (!skip && !w.canStart && estimate === null) return null
  return (
    <div className="flex items-center justify-center gap-3">
      {estimate !== null &&
        (test?.applied || estimate === s.profile.ftpW ? (
          <span className="ww-label text-state-on">FTP saved to profile</span>
        ) : (
          <Button onClick={ride.applyTestFtp}>Set FTP to {estimate} W</Button>
        ))}
      {w.canStart && <Button onClick={ride.startWorkout}>Start workout</Button>}
      {skip && (
        <Button onClick={ride.skipInterval} disabled={s.phase !== 'riding'}>
          {test?.on ? 'End test' : 'Skip interval'}
        </Button>
      )}
    </div>
  )
}

export default function App() {
  const s = useRide()
  const st = useStrava()
  const t = useTogether()
  const inviteCode = useInviteCode()
  const posting = usePosting()
  const roadCode = useRoadCode()
  const [confirmEnd, setConfirmEnd] = useState(false)
  /** When Start was last pressed. See onEnd. */
  const startedAtRef = useRef(0)
  /** When Confirm end was last pressed. See onNewRide. */
  const dropRef = useRef(false)
  const endedAtRef = useRef(0)
  /** The ride whose summary is about to open straight from End Ride: it draws itself in once. See showFinish. */
  const arrivalRef = useRef<number | null>(null)
  const route = useRoute()
  const summaryId = useSummaryId()
  /** The page open on the Workout tab, from the address. */
  const workoutDetail = useWorkoutId()

  // The way in (Dec 28, 2026): the app opens only for a signed-in rider. A ride on the bike is never taken
  // away: signed out in the middle of one, the app stays until New ride.
  const { user, setup } = useAccount()
  const open = setup === 'off' || !!user || s.phase !== 'idle'
  const hadUser = useRef(false)
  if (user) hadUser.current = true
  const shut = !open && !OPEN_ROUTES.includes(route)
  useLayoutEffect(() => {
    if (!shut) return
    // Signed out by choice: the next one in, who may be somebody else, starts at Home.
    if (hadUser.current) takeNext()
    else rememberNext(window.location.hash)
    replaceTo(href('login'))
  }, [shut])
  // Only the Ride tab follows the rider's appearance. Before paint, so a tab change never shows a frame in the wrong colors.
  const profileSection = useProfileSection()
  const ownPage = route === 'profile' && profileSection === 'overview'
  useLayoutEffect(() => {
    setPageLight(route === 'welcome')
    setPageDark(route !== 'ride')
    // Home is long now: a page opened from the middle of it starts at its own top.
    // Gone back to, it is where it was left.
    const y = scrollOnArrival()
    window.scrollTo(0, y)
    if (y === 0) return
    // Its lists may take a frame to be as long as they were.
    const again = requestAnimationFrame(() => window.scrollTo(0, y))
    return () => cancelAnimationFrame(again)
  }, [route, summaryId, ownPage, workoutDetail])
  /** The outcome of the last back up or restore, shown on the Profile tab. */
  const [backupNote, setBackupNote] = useState<string | null>(null)

  /** Everyone who rides on this browser. Read again after each change; a switch reloads the page. */
  const [riders, setRiders] = useState(listRiders)
  const [riderNote, setRiderNote] = useState<string | null>(null)
  // The first visit makes the rider a moment after the page draws.
  useEffect(() => {
    if (riders) return
    const t = setInterval(() => {
      const r = listRiders()
      if (r) setRiders(r)
    }, 250)
    return () => clearInterval(t)
  }, [riders])
  /** Switching reloads the page, which drops the trainer: only with nothing connected and no ride waiting. */
  const canSwitchRider = s.phase === 'idle' && !s.resuming && s.connection.kind !== 'connecting'
  const riderName = riders?.riders.find((r) => r.id === riders.current)?.name ?? null

  // Another tab switched riders: this tab's profile and settings are no longer its own. Reload when no ride is at stake.
  const canSwitchRef = useRef(canSwitchRider)
  canSwitchRef.current = canSwitchRider
  useEffect(
    () =>
      onRiderChanged(() => {
        if (canSwitchRef.current) window.location.reload()
        else ride.notify('The rider was switched in another tab. Reload this tab after your ride.')
      }),
    [],
  )

  const onSwitchRider = (id: string) => {
    if (!canSwitchRider) return
    if (switchRider(id)) window.location.reload()
    else setRiderNote('Could not switch riders. Nothing was changed.')
  }

  const onAddRider = () => {
    if (!canSwitchRider) return
    const id = addRider()
    if (id && switchRider(id)) window.location.reload()
    else setRiderNote('Could not add a rider. Nothing was changed.')
  }

  const onRenameRider = (name: string): boolean => {
    const ok = !!riders && renameRider(riders.current, name)
    setRiders(listRiders())
    setRiderNote(ok ? null : 'That name is empty or another rider has it.')
    return ok
  }

  /** On the way out of the login page, or about to reload as another rider. */
  const movingRef = useRef(false)
  /** Signed in on the login page: to the screen that was asked for, or Home. A new account goes to set up its first ride, and its name replaces "Rider 1". Back does not return to the login page. */
  const leaveLogin = useCallback(() => {
    const email = account.getSnapshot().user?.email
    // The account's rides are another rider's here: the page is about to reload as them.
    if (movingRef.current || email === undefined) return
    movingRef.current = true
    const fresh = takeSignup(email)
    const all = listRiders()
    const me = all?.riders.find((r) => r.id === all.current)
    if (fresh?.name && me && DEFAULT_RIDER_NAME.test(me.name) && renameRider(me.id, fresh.name)) setRiders(listRiders())
    const next = takeNext() ?? fresh?.next ?? null
    // A friend is waiting, or sent a road: that comes before setting up a first ride.
    const to = next?.startsWith(`${href('with')}/`) || next?.startsWith(`${href('road')}/`) ? next : fresh ? href('start') : (next ?? href('home'))
    // Once the new name has drawn: the setup greets the rider by it.
    setTimeout(() => {
      movingRef.current = false
      leaveTo(to, isWayIn)
    })
  }, [])

  /** What a friend sees. A name given for a ride together becomes the rider's name, in place of "Rider 1". */
  const me: MyName = {
    name: riderName ?? '',
    asked: !!riderName && !/^Rider \d+$/.test(riderName),
    save: (name) => {
      if (riderName && /^Rider \d+$/.test(riderName)) onRenameRider(name)
    },
  }

  const onRemoveRider = (id: string) => {
    const name = riders?.riders.find((r) => r.id === id)?.name ?? 'That rider'
    recorder
      .nothingSavedFor(id)
      .then((empty) => {
        if (!empty) return setRiderNote(`${name} has rides or files saved here, so they can't be removed. Their rides are never deleted from this list.`)
        setRiderNote(removeRider(id) ? `Removed ${name}.` : 'Could not remove that rider.')
        setRiders(listRiders())
      })
      .catch(() => setRiderNote('Could not remove that rider.'))
  }

  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

  const onBackup = () => {
    setBackupNote('Reading your rides')
    downloadBackup()
      .then((c) => setBackupNote(`Backed up ${count(c.rides, 'ride')}, ${count(c.courses, 'course')} and ${count(c.workouts, 'workout')}.`))
      .catch((err) => {
        console.error('Backup failed:', err)
        setBackupNote('Could not build the backup. Nothing was changed.')
      })
  }

  const onRestore = (file: File) => {
    setBackupNote('Restoring')
    restoreBackup(file)
      .then(async (r) => {
        if (r.profile) ride.setProfile(r.profile)
        // A backup carries the rider's appearance; it is restored only where none was chosen here.
        applyTheme()
        await ride.reloadLists()
        const kept = r.ridesKept + r.filesKept
        setBackupNote(
          `Restored ${count(r.rides, 'ride')}, ${count(r.courses, 'course')} and ${count(r.workouts, 'workout')}.` +
            (kept > 0 ? ` ${count(kept, 'item')} already here ${kept === 1 ? 'was' : 'were'} left as ${kept === 1 ? 'it was' : 'they were'}.` : '') +
            (r.profile ? ' Your profile was restored too.' : ''),
        )
      })
      .catch((err) => {
        console.error('Restore failed:', err)
        setBackupNote(`${err instanceof Error ? err.message : 'Could not read that file.'} Nothing was changed.`)
      })
  }
  /** Open the workout builder on a new workout, a custom workout (edit) or a copy of any workout. */
  const openBuilder = (kind: 'new' | 'edit' | 'copy', id: string | null, returnTo: ReturnTo) => {
    const workout = id ? ride.getWorkout(id) : null
    if (kind !== 'new' && !workout) return
    try {
      builder.open(kind === 'new' || !workout ? { kind: 'new' } : { kind, workout }, returnTo)
      ride.notify(null)
      go('builder')
    } catch (err) {
      ride.notify(err instanceof Error ? err.message : 'That workout cannot be edited.')
    }
  }

  // From the saddle. Resistance: arrows 1%, + / - 5%, Shift+arrows 10%.
  // ERG: arrows 1 W, + / - 5 W, Shift+arrows 10 W. Workout in ERG: intensity 1 / 5 / 10%. E switches mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !isRoute('ride') || isTyping(e)) return
      const snap = ride.getSnapshot()
      const erg = snap.mode === 'erg'
      const grade = snap.mode === 'grade' && !snap.gradeUnsupported
      const workout = erg && !!snap.workout?.started
      const step = workout ? ride.stepIntensity : erg ? ride.stepErg : grade ? ride.stepGradeFeel : ride.stepResistance
      const [small, mid, large] = workout ? INTENSITY_STEPS_PCT : erg ? ERG_STEPS_W : grade ? GRADE_FEEL_STEPS_PCT : RESISTANCE_STEPS_PCT
      const arrow = e.shiftKey ? large : small
      if (e.key === 'ArrowUp') step(arrow)
      else if (e.key === 'ArrowDown') step(-arrow)
      else if (e.key === '+' || e.key === '=') step(mid)
      else if (e.key === '-' || e.key === '_') step(-mid)
      else if (e.key === 'e' || e.key === 'E') ride.toggleMode()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // The rider's Rullo account, when accounts are set up: finish a sign-in link, then keep rides, files and
  // settings in sync. After the page has drawn, so nothing waits on it; signed out, nothing here runs.
  useEffect(() => {
    const stop = sync.start((p) => {
      // A profile from the account comes with its own FTP history: nothing new is logged.
      if (p.profile) ride.setProfile(p.profile, null)
      if (p.profile || p.settings) applyTheme()
      if (p.files) void ride.reloadFiles()
    })
    void account.start((user) => {
      const owner = claimAccount(user.id)
      if (owner.is !== 'me') {
        // One account is one rider: two on it would mix their rides. The page opens again as the account's own
        // rider, or as a new one when somebody else signs in on this computer. Nobody's rides move.
        const id = owner.is === 'other' ? owner.id : addRider()
        if (id && canSwitchRef.current && switchRiderSignedIn(id)) {
          movingRef.current = true
          window.location.reload()
          return
        }
        void account.signOut().then(() => account.say('That account belongs to another rider on this computer. End your ride and disconnect the trainer, then sign in again.'))
        return
      }
      sync.setUser(user)
      strava.setUser(user.id)
    })
    let userId = account.getSnapshot().user?.id ?? null
    const off = account.subscribe(() => {
      const now = account.getSnapshot().user?.id ?? null
      if (now === userId) return
      if (!now) {
        sync.setUser(null)
        strava.setUser(null)
      }
      userId = now
    })
    return () => {
      stop()
      off()
    }
  }, [])
  // No sync while a ride is being recorded. It runs when the ride ends, which is also when there is a new ride to send.
  useEffect(() => sync.setRideOn(s.phase === 'riding'), [s.phase])
  // Closing or reloading the tab in the middle of a ride asks first. The words are the browser's own.
  useEffect(() => {
    if (s.phase !== 'riding' || isDemo()) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [s.phase])

  const onDeleteAccount = () => {
    const id = account.getSnapshot().user?.id
    // Strava first: once the account is gone, so is what is needed to remove Rullo there.
    void strava.leaveAccount().then(async (left) => {
      if (!(await account.deleteAccount()) || !id) return
      if (!left) account.say('Your account was deleted, but Strava could not be reached. If you connected Strava, remove Rullo under Settings, My Apps on strava.com.')
      releaseAccount(id)
      sync.setUser(null)
    })
  }

  // Back from signing in at Strava? Check it, then show the summary of the ride that was waiting to be uploaded, or Profile.
  useEffect(() => {
    void strava.finishSignIn().then(async (back) => {
      if (!back) return
      // Back to the ride they connected Strava for, ready to post. One that ended a moment ago gets its buttons in the top bar again.
      if (back.rideId !== null && (await ride.reopenEnded(back.rideId, JUST_ENDED_MS))) {
        replaceTo(postHref(back.rideId))
        // With automatic posting on it goes now, as the next ones will.
        if (back.ok) void autoUploadRef.current()
      } else replaceTo(back.rideId === null ? profileHref('data') : postHref(back.rideId))
    })
  }, [])

  /** Only a ride made on a real trainer can go to Strava. A fake ride never shows the button, and the server refuses its file too. */
  const uploadable = !s.fake && s.ended?.origin === 'trainer'
  /** Hidden until the server says Strava is set up. An already connected rider sees it at once. */
  const showUpload = uploadable && (st.setup === 'on' || (st.setup === 'unknown' && !!st.athlete))
  useEffect(() => {
    if (uploadable) void strava.checkSetup()
  }, [uploadable])

  /**
   * Send one saved ride to Strava, with the same file Download FIT gives, and
   * remember on the ride how it went. Only the last word on a ride clears its
   * mark: one that did not get through waits for sendWaiting.
   */
  const [sendingId, setSendingId] = useState<number | null>(null)
  /** What became of rides sent while this page has been open. */
  const [marks, setMarks] = useState<Record<number, StravaMark | null>>({})
  const markRide = async (rideId: number, m: Omit<StravaMark, 'at'> | null) => {
    const mark = m && { ...m, at: Date.now() }
    setMarks((all) => ({ ...all, [rideId]: mark }))
    await ride.markStrava(rideId, mark)
  }
  const sendRide = async (rideId: number, uploadId: string | null, words: Pick<StravaMark, 'asked' | 'name' | 'note'> = {}) => {
    setSendingId(rideId)
    try {
      return await sendFile(rideId, uploadId, words)
    } finally {
      setSendingId(null)
    }
  }
  const sendFile = async (rideId: number, uploadId: string | null, words: Pick<StravaMark, 'asked' | 'name' | 'note'>) => {
    // Strava already has the file and was still processing it: only ask how it went.
    const file = uploadId ? null : await stravaFile(rideId)
    const mark = (m: Omit<StravaMark, 'at'> | null) => markRide(rideId, m)
    const result = await strava.upload(file, uploadId, (id) => mark({ ...words, uploadId: id }))
    if (result.kind === 'done') {
      await mark({
        ...(result.activityId ? { activityId: result.activityId } : {}),
        ...(result.uploadId ? { uploadId: result.uploadId } : {}),
        ...(result.duplicate ? { duplicate: true } : {}),
      })
    } else if (result.kind === 'pending') await mark({ ...words, uploadId: result.uploadId })
    else await mark(result.retry ? { ...words, waiting: true } : null)
    return result
  }

  /** Post to Strava. Marked as waiting first, with its words, so a closed tab or a dead network only delays it. */
  const onPost = async (rideId: number, uploadId: string | null, words: { name: string; note: string }) => {
    const asked = { asked: true, ...words }
    if (!uploadId) await markRide(rideId, { ...asked, waiting: true })
    // Another ride is on its way: this one is next.
    if (strava.getSnapshot().upload !== 'idle') return void sendWaitingRef.current()
    try {
      await sendRide(rideId, uploadId, asked)
    } catch (err) {
      await markRide(rideId, null)
      ride.notify(err instanceof Error ? err.message : "This ride can't be posted.")
    }
  }

  /**
   * Send every ride that is waiting for Strava, the newest first. Runs when a
   * ride ends, when the page opens, when the browser is back online and when
   * Strava is connected; with nothing waiting it asks the server nothing.
   * Never while a ride is recorded. One tab at a time.
   */
  const sendingRef = useRef(false)
  const sendAgainRef = useRef(false)
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sendWaiting = async () => {
    const riding = () => ride.getSnapshot().phase === 'riding'
    if (riding()) return
    if (sendingRef.current) {
      // A ride may have joined after the run under way looked: look once more after it.
      sendAgainRef.current = true
      return
    }
    sendingRef.current = true
    sendAgainRef.current = false
    if (retryRef.current) clearTimeout(retryRef.current)
    retryRef.current = null
    let left = false
    /** With automatic posting off, only what the rider asked for goes, and what Strava already has is followed up. */
    const waiting = async () => (await ridesForStrava()).filter((r) => r.asked || r.uploadId || autoUploadOn())
    const work = async () => {
      if ((await waiting()).length === 0) return
      await strava.checkSetup()
      const tried = new Set<number>()
      while (strava.connected() === 'yes' && !riding()) {
        // Read again each time: a ride may have ended, or been deleted, meanwhile.
        const next = (await waiting()).find((r) => !tried.has(r.id))
        if (!next) break
        // The rider's own click is under way: come back later.
        if (strava.getSnapshot().upload !== 'idle') break
        tried.add(next.id)
        try {
          const { name, note } = await stravaWords(next.id)
          const result = await sendRide(next.id, next.uploadId, { ...(next.asked ? { asked: true } : {}), name, note })
          // Strava, the network or the sign-in is the trouble, not this ride: the others would fare the same.
          if (result.kind === 'failed' && result.retry) break
        } catch (err) {
          console.error('A ride could not be made into a file for Strava:', err)
          await markRide(next.id, null)
        }
      }
      left = strava.connected() !== 'no' && (await waiting()).length > 0
    }
    try {
      const locks = navigator.locks
      if (locks) await locks.request('ww.strava.send', { ifAvailable: true }, (lock) => (lock ? work() : undefined))
      else await work()
    } catch (err) {
      console.error('Could not send the waiting rides:', err)
    } finally {
      sendingRef.current = false
    }
    if (sendAgainRef.current) void sendWaitingRef.current()
    else if (left) retryRef.current = setTimeout(() => void sendWaitingRef.current(), STRAVA_RETRY_MS)
  }
  const sendWaitingRef = useRef(sendWaiting)
  sendWaitingRef.current = sendWaiting

  // The page opened, the rider signed in or connected Strava, the ride is over, or the browser is back online.
  useEffect(() => {
    if (s.phase === 'riding') return
    void account.accessToken().then(() => sendWaitingRef.current())
    const online = () => void sendWaitingRef.current()
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [st.athlete, s.phase])
  useEffect(() => () => {
    if (retryRef.current) clearTimeout(retryRef.current)
  }, [])

  /**
   * A ride has just ended: it goes to Strava when the rider has turned that on
   * and Strava is connected. It is marked as waiting first, so closing the
   * tab now does not lose the upload: it goes when Rullo is next opened.
   */
  const autoUpload = async () => {
    const ended = ride.getSnapshot().ended
    if (!ended || ended.origin !== 'trainer' || ended.strava || !autoUploadOn()) return
    try {
      if ((await stravaFile(ended.id)).seconds < AUTO_UPLOAD_MIN_S) return
    } catch {
      // Nothing was recorded: endRide has said so.
      return
    }
    await markRide(ended.id, { waiting: true })
    await strava.checkSetup()
    // Not connected: nothing waits, so connecting later does not send old rides unasked.
    if (strava.connected() === 'no') await markRide(ended.id, null)
    else await sendWaitingRef.current()
  }

  const autoUploadRef = useRef(autoUpload)
  autoUploadRef.current = autoUpload

  useEffect(() => {
    if (!confirmEnd) return
    const t = setTimeout(() => setConfirmEnd(false), CONFIRM_MS)
    return () => clearTimeout(t)
  }, [confirmEnd])

  /** The Ride tab's look: World or Numbers. Numbers wherever the world can't be drawn. */
  const [view, setView] = useState(rideView)
  const [worldWorks, setWorldWorks] = useState(canDrawWorld)
  // The 3D code and the rider's shapes are fetched while the rider is on another page, so Ride has less to wait for. Fetched, not started.
  useEffect(() => {
    if (view !== 'world' || !worldWorks) return
    const t = setTimeout(() => void import('./world/stage').then((m) => m.ahead()).catch(() => {}), 2500)
    return () => clearTimeout(t)
  }, [view, worldWorks])
  // The land around the road that was picked is fetched ahead too. The ride never waits for it.
  const picked = (s.course ?? s.staged.course)?.course ?? null
  useEffect(() => {
    if (view === 'world' && worldWorks) void landAround(picked)
  }, [view, worldWorks, picked])
  /** The world stopped, or never started, on this page: the rider is told why they see Numbers. */
  const [worldLost, setWorldLost] = useState(false)
  const onView = (v: RideView) => {
    setRideView(v)
    setView(v)
  }

  /** A course or workout row is showing: the tiles and control row tighten so everything fits 1280x720. */
  const dense = !!(s.course || s.workout)
  const both = !!(s.course && s.workout)
  const pad = dense ? 'px-6 py-4 max-sm:px-4' : 'p-6 max-sm:p-4'
  const pill = status(s)
  const live = s.phase === 'ready' || s.phase === 'riding'
  const dimLive = !live || s.stale || s.paused
  /** Distance, time, course and workout numbers: live only while the ride is moving. */
  const dimRide = s.phase === 'riding' ? s.stale || s.paused : true
  const connecting = s.connection.kind === 'connecting'
  const lost = live && (s.connection.kind === 'failed' || s.connection.kind === 'disconnected')
  /**
   * The summary on screen is the ride that just ended. It is the finish
   * screen: the ride's buttons are the top bar's and the page has no Download
   * FIT of its own. Its primary is Save as a picture, as on every summary.
   */
  const endedId = s.ended?.id ?? null
  const finished = route === 'summary' && endedId !== null && endedId === summaryId
  /** A summary opened from Home's history. */
  const historySummary = route === 'summary' && !finished
  /** The page opens on a picture that runs up behind the top bar. */
  const overPicture = route === 'home' || route === 'summary' || route === 'workout' || route === 'profile' || route === 'with' || route === 'training' || route === 'fitness'
  /** One primary per screen: where the page has its own (Home, Workout, the builder), the top bar's buttons are secondary. */
  const pagePrimary =
    route === 'home' ||
    route === 'summary' ||
    route === 'workout' ||
    route === 'builder' ||
    route === 'with' ||
    route === 'fitness' ||
    route === 'training' ||
    // Signing in has its own primary.
    (route === 'profile' && (profileSection === 'account' || profileSection === 'overview')) ||
    // The watch card is a pop-up with its own primary (Connect); the page under it is inert.
    s.pairing === 'heartRate'
  /** Home and a ride summary from its history have their own primary, whatever the ride is doing. */
  const homeSide = route === 'home' || historySummary

  /** With a friend at the line, Start is the host's and starts them both. */
  const waitForHost = beforeStart(t) && !t.host && !!t.friend && !t.lost
  const onStart = () => {
    startedAtRef.current = Date.now()
    go('ride')
    if (beforeStart(t) && t.friend && !t.lost) return together.go()
    ride.startRide()
  }

  const onEnd = () => {
    // End Ride lands where Start was: a double click on Start must not arm it.
    if (Date.now() - startedAtRef.current < START_GUARD_MS) return
    if (!confirmEnd) {
      setConfirmEnd(true)
      return
    }
    finishRide()
  }

  /** End the ride for good: Confirm end here, or on the phone. */
  const finishRide = () => {
    setConfirmEnd(false)
    endedAtRef.current = Date.now()
    void ride.endRide().then(() => {
      showFinish()
      void autoUpload()
    })
  }

  /**
   * A ride has just ended: show its summary, the finish screen. Only when the
   * ride was saved with something in it. With nothing recorded there is no
   * summary, and the rider stays on the Ride tab.
   */
  const showFinish = () => {
    const ended = ride.getSnapshot().ended
    if (!ended) return
    arrivalRef.current = ended.id
    goSummary(ended.id)
  }

  /** A saved ride was deleted. If it was the ride that just ended, its buttons go with it: the top bar is back to Connect. */
  const onRideDeleted = (rideId: number) => {
    if (ride.getSnapshot().ended?.id !== rideId) return
    strava.clearMessage()
    ride.newRide()
  }

  /** From Home or a workout's page onto the bike. Going back to a ride that is on takes no drop: its numbers come first. */
  const takeDrop = () => {
    dropRef.current = view === 'world' && worldWorks && ride.getSnapshot().phase !== 'riding'
  }
  const goRiding = () => {
    takeDrop()
    go('ride')
  }

  /** Today's ride from the training plan. A long one goes on the race's own road, from where the last ride on it stopped. Any other goes on the road that is picked. */
  const ridePlanned = async (day: PlanDay) => {
    const road = savedPlan()?.courseId
    if (day.kind === 'long' && road && s.courses.some((c) => c.id === road)) await ride.stageCourse(road)
    confirm(day.workoutId)
    goRiding()
  }

  /** Out of the ride setup: a rider on their own waits under the arch too, until Start. */
  const [atLine, setAtLine] = useState(false)
  const [soloGoAt, setSoloGoAt] = useState<number | null>(null)
  const leaveLine = () => {
    setAtLine(false)
    setSoloGoAt(null)
  }
  const waiting = (s.phase === 'idle' || s.phase === 'ready') && !s.resuming && !s.recovery
  useEffect(() => {
    if (!waiting) leaveLine()
  }, [waiting])
  useEffect(() => {
    if (soloGoAt === null) return
    const t = setTimeout(() => {
      setSoloGoAt(null)
      // Does nothing when the trainer dropped out during the count: the line then says Reconnect.
      if (isRoute('ride')) ride.startRide()
    }, soloGoAt - Date.now())
    return () => clearTimeout(t)
  }, [soloGoAt])
  const solo =
    atLine && waiting
      ? {
          goAt: soloGoAt,
          start: () => {
            startedAtRef.current = Date.now() + TOGETHER_COUNTDOWN_MS
            setSoloGoAt((at) => at ?? Date.now() + TOGETHER_COUNTDOWN_MS)
          },
          leave: leaveLine,
        }
      : null

  /** The staged picks go to the Ride tab: the only way a setup gets there. An invite follows what the host rides. */
  const confirm = (workoutId?: string | null) => {
    // Another setup: whoever was to be raced goes home.
    setRace(null)
    ride.confirmSetup(workoutId)
    if (t.host && beforeStart(t)) {
      // A road or workout the friend does not have ends the invite.
      const plan = planOf(workoutId ?? ride.getSnapshot().staged.workout?.id ?? null)
      if (plan) together.setPlan(plan)
      else together.leave()
    }
  }

  /** Race who they were: the climb from its foot, the hills setting the load, and the other rider on the road. */
  const onRace = (r: Pick<Race, 'name' | 'powerW'>) => {
    if (!s.canChooseCourse) return goRiding()
    // It sets the start to where they last stopped on this road, a moment later: the race is from the foot.
    void ride.stageCourse(RACE_COURSE.id).then(() => {
      ride.setStartMi(0)
      confirm(null)
      setRace({ ...r, courseId: RACE_COURSE.id, startM: 0 })
      setAtLine(true)
      goRiding()
    })
  }

  const onNewRide = () => {
    // New ride lands where Confirm end was: a double click there must not clear the ride just ended.
    if (Date.now() - endedAtRef.current < START_GUARD_MS) return
    strava.clearMessage()
    setRace(null)
    ride.newRide()
    // From the finish screen the next ride starts where rides do. From any other page the rider stays put, as before.
    if (finished) go('ride')
  }

  // The phone remote's Start and End are this page's own.
  const phoneStart = () => {
    // The same rule as the Start button: with a friend at the line, it waits for the host.
    if (!waitForHost && (t.goAt === null || t.started)) onStart()
  }
  const phoneRef = useRef({ start: phoneStart, end: finishRide })
  phoneRef.current = { start: phoneStart, end: finishRide }
  useEffect(() => {
    onRemotePage({ start: () => phoneRef.current.start(), end: () => phoneRef.current.end() })
    return () => {
      onRemotePage(null)
      closeRemote()
    }
  }, [])
  // A computer that has paired a phone before listens for it from Connect on. Otherwise the phone button starts it.
  const riding = s.phase !== 'idle'
  useEffect(() => {
    if (riding && remoteAvailable() && remoteCode() && remoteHost.getSnapshot().status === 'off') openRemote()
  }, [riding])
  const [phonePanel, setPhonePanel] = useState(false)

  const modeSwitch = (
    <SegmentedControl
      label="Trainer mode"
      options={s.modes}
      value={s.mode}
      onChange={ride.setMode}
      format={(m) => MODE_LABEL[m]}
    />
  )

  const power = live && s.powerW !== null ? String(s.powerW) : EMPTY
  const cadence = live && s.cadenceRpm !== null ? String(s.cadenceRpm) : EMPTY
  const speed = live && s.speedMph !== null ? s.speedMph.toFixed(1) : EMPTY
  // The zone of the power on screen (smoothed), from the same list as ZoneTable and the strip. Hidden when the number is not live.
  const zoneNow = dimLive || s.powerW === null ? null : zoneAt((s.powerW / s.profile.ftpW) * 100, s.profile.ftpW)
  const zone = useHeld(zoneNow, ZONE_HOLD_S * 1000)

  /** Where the wordmark goes. A demo is the ride alone, and signed out there is no app to go to: the landing page. */
  const home = isDemo() || !open ? href('welcome') : href('home')
  const tabs = isDemo() || !open ? null : <TabNav tabs={TABS} current={route === 'builder' ? 'workout' : route === 'summary' ? 'home' : route === 'privacy' || route === 'fitness' ? 'profile' : route === 'with' ? 'ride' : route === 'login' || route === 'signup' || route === 'reset' || route === 'welcome' ? 'profile' : route === 'start' || route === 'plan' || route === 'road' ? 'workout' : route} />

  /** The status and the ride's buttons: at the right of the top bar, or on the world. */
  const rideActions = (
    <>
      {/* Only on a shared browser: with one rider there is nothing to tell apart. */}
      {riders && riders.riders.length > 1 && riderName && (
        <a href={profileHref('riders')} aria-label={`Riding as ${riderName}. Switch on the Profile tab.`} title={riderName}
          className="ww-label hidden max-w-[14ch] shrink-0 truncate no-underline hover:text-fg xl:block">
          {riderName}
        </a>
      )}
      <StatusPill tone={pill.tone} label={pill.label} busy={pill.busy} />
      {s.phase === 'idle' && (
        <Button
          // While the pairing step is open, its button is the primary.
          variant={pagePrimary || s.pairing === 'trainer' ? 'secondary' : 'primary'}
          onClick={() => {
            go('ride')
            ride.connect()
          }}
          disabled={!s.supported || connecting}
        >
          {connecting ? 'Connecting' : s.resuming ? 'Connect to resume' : 'Connect'}
        </Button>
      )}
      {s.phase === 'ready' && <Button onClick={ride.disconnect}>Disconnect</Button>}
      {live && lost && (
        <Button variant={homeSide ? 'secondary' : 'primary'} onClick={ride.connect}>
          Reconnect
        </Button>
      )}
      {/* Start takes the slot Connect had. Nothing is recorded until it is pressed. */}
      {s.phase === 'ready' && !lost && (
        <Button
          variant={pagePrimary ? 'secondary' : 'primary'}
          onClick={onStart}
          disabled={s.connection.kind !== 'connected' || waitForHost || t.goAt !== null && !t.started}
        >
          {startLabel(s)}
        </Button>
      )}
      {s.phase === 'riding' && (
        <Button variant={confirmEnd ? 'danger' : 'secondary'} onClick={onEnd}>
          {confirmEnd ? 'Confirm end' : 'End Ride'}
        </Button>
      )}
      {s.phase === 'ended' && (
        <>
          {/* On the ride's own summary the page has Post to Strava. */}
          {showUpload && s.ended && !finished && <StravaUpload ended={s.ended} strava={st} primary={!pagePrimary} onPost={goPost} />}
          {s.canDownload && (
            <Button
              // One primary: Upload to Strava when it is on offer, else Download FIT.
              variant={pagePrimary || (showUpload && !isOnStrava(s.ended)) ? 'secondary' : 'primary'}
              onClick={() => void ride.download()}
            >
              Download FIT
            </Button>
          )}
          <Button onClick={onNewRide}>New ride</Button>
        </>
      )}
    </>
  )

  /** What the Ride tab has to say or ask right now, in order. */
  const notices = Children.toArray([
    !s.supported && (
      <Notice title="This browser can't connect to your trainer">
        Web Bluetooth is not available here. Open Rullo in Chrome or Edge on a desktop computer.
      </Notice>
    ),
    s.connection.kind === 'failed' && s.pairing !== 'trainer' && (
      // Lost while waiting for Start puts the ride back to idle, so the phase alone cannot tell the two apart.
      <Notice title={live || s.connection.lost ? 'Trainer lost' : 'Pairing failed'}>{s.connection.message}</Notice>
    ),
    s.phase === 'riding' && s.connection.kind === 'reconnecting' && s.connection.attempt > s.connection.max && (
      <Notice title="Still looking for your trainer">Check that it has power, and spin the pedals to wake it. Your ride is saved and goes on when the trainer is back.</Notice>
    ),
    s.recovery && s.coursesLoaded && s.workoutsLoaded && s.phase === 'idle' && !s.resuming && (
      <Notice
        title="Unfinished ride found"
        actions={
          <>
            <Button onClick={() => void ride.resumeRecovered()}>Resume</Button>
            <Button
              onClick={() =>
                void ride
                  .endRecovered()
                  .then(() => {
                    showFinish()
                    void autoUpload()
                  })
                  .catch((err) => console.error('Could not end the unfinished ride:', err))
              }
            >
              End and download
            </Button>
          </>
        }
      >
        Started {formatWhen(s.recovery.startedAt)}, {s.recovery.distanceMi.toFixed(2)} mi recorded.
      </Notice>
    ),
    s.resuming && (
      <Notice title="Resuming your ride">Press Connect and pick your Kickr. Distance picks up where it left off.</Notice>
    ),
    // On the world a notice stands where the trainer's control is: the rider can send it away.
    s.notice && <Notice title={s.notice} actions={s.phase === 'riding' && <Button onClick={() => ride.notify(null)}>Got it</Button>} />,
    worldLost && <Notice title="The world can't be drawn right now">Your ride is not affected. These are the same live numbers. Reload the page after your ride to get the world back. If it stays away, turn on graphics acceleration in your browser's settings.</Notice>,
    s.pairing && (
      <PairingStep
        key={s.pairing}
        kind={s.pairing}
        // One primary: the step's button takes it from the top bar (see pagePrimary for the watch card).
        primary
        onContinue={ride.confirmPairing}
        onCancel={ride.cancelPairing}
      />
    ),
    s.phase === 'ended' && st.message && <Notice title={st.message} />,
    endedId !== null && (
      <Notice title="Ride saved" actions={<Button onClick={() => goSummary(endedId)}>Ride summary</Button>}>
        Its summary has the charts, time in zone and power bests.
      </Notice>
    ),
  ])
  const rideNotices = notices.length > 0 ? notices : null

  /** The control row: the trainer mode and the one stepper that goes with it. */
  const loadControl = (className: string, hint?: string) =>
    s.mode === 'erg' && s.workout?.started && !s.ergUnsupported ? (
      <Stepper
        label={modeSwitch}
        value={String(s.workout.intensityPct)}
        kind="intensity"
        unit="%"
        steps={INTENSITY_STEPS_PCT}
        onStep={ride.stepIntensity}
        stepLabel={(d) => `Workout intensity ${d > 0 ? 'plus' : 'minus'} ${Math.abs(d)}%`}
        atMin={s.workout.intensityPct <= INTENSITY_MIN_PCT}
        atMax={s.workout.intensityPct >= INTENSITY_MAX_PCT}
        status={controlStatus(s)}
        hint={hint}
        className={className}
      />
    ) : s.mode === 'erg' ? (
      <Stepper
        label={modeSwitch}
        value={String(s.ergTargetW)}
        kind="erg"
        unit="W"
        steps={ERG_STEPS_W}
        onStep={ride.stepErg}
        stepLabel={(d) => `ERG target ${d > 0 ? 'plus' : 'minus'} ${Math.abs(d)} watts`}
        disabled={s.ergUnsupported}
        atMin={s.ergTargetW <= ERG_MIN_W}
        atMax={s.ergTargetW >= ERG_MAX_W}
        status={controlStatus(s)}
        hint={hint}
        className={className}
      />
    ) : s.mode === 'grade' && !s.gradeUnsupported ? (
      <Stepper
        label={modeSwitch}
        value={String(s.gradeFeelPct)}
        kind="grade"
        unit="%"
        steps={GRADE_FEEL_STEPS_PCT}
        onStep={ride.stepGradeFeel}
        stepLabel={(d) => `Hill feel ${d > 0 ? 'plus' : 'minus'} ${Math.abs(d)}%`}
        atMin={s.gradeFeelPct <= 0}
        atMax={s.gradeFeelPct >= 100}
        status={controlStatus(s)}
        hint={hint}
        className={className}
      />
    ) : (
      <Stepper
        label={modeSwitch}
        value={String(s.resistancePct)}
        kind="resistance"
        unit="%"
        steps={RESISTANCE_STEPS_PCT}
        onStep={ride.stepResistance}
        stepLabel={(d) => `Resistance ${d > 0 ? 'plus' : 'minus'} ${Math.abs(d)}%`}
        disabled={s.controlState === 'unsupported'}
        atMin={s.resistancePct <= 0}
        atMax={s.resistancePct >= 100}
        status={controlStatus(s)}
        hint={hint}
        className={className}
      />
    )

  const world = route === 'ride' && view === 'world' && worldWorks
  // On the way to the login page.
  if (shut) return null

  if (world) {
    return (
      <RideWorld
        s={s}
        zone={zone}
        dimLive={dimLive}
        dimRide={dimRide}
        home={home}
        nav={tabs}
        actions={rideActions}
        messages={rideNotices}
        control={
          <div className="flex flex-col gap-3">
            {loadControl('')}
            <WorkoutActions s={s} />
          </div>
        }
        heartRateAction={heartRateAction(s)}
        cadenceCue={cadenceCue(s, live)}
        load={worldLoad(s)}
        onView={onView}
        solo={solo}
        takeDrop={() => {
          const drop = dropRef.current
          dropRef.current = false
          return drop
        }}
        onFailed={() => {
          setWorldWorks(false)
          setWorldLost(true)
        }}
      />
    )
  }

  if (route === 'welcome') {
    return (
      <PageGuard>
        <Suspense fallback={null}>
          <LandingPage />
        </Suspense>
      </PageGuard>
    )
  }

  // The login page is a page of its own: no tabs, no ride buttons.
  if (route === 'login' || route === 'signup' || route === 'reset') {
    return (
      <LoginPage
        mode={route}
        onDone={leaveLogin}
        others={riders?.riders.filter((r) => r.id !== riders.current) ?? []}
        onSwitch={onSwitchRider}
      />
    )
  }

  // Setting up a ride takes the whole window too: one decision at a time.
  if (route === 'start') {
    return (
      <StartPage
        s={s}
        me={me}
        onName={onRenameRider}
        onRide={(effortPct) => {
          confirm()
          ride.setIntensity(effortPct)
          setAtLine(true)
          takeDrop()
          // Back from the ride is the screen before the setup, not its last step.
          leaveSetup(href('ride'))
        }}
        onLeave={() => leaveSetup(beforeTrip(inSetup) ?? href('home'))}
        onBusy={() => leaveSetup(href('ride'))}
      />
    )
  }

  // Planning a road, or looking at one a friend sent: the land is the whole window.
  if (route === 'plan' || route === 'road') {
    return (
      <PageGuard>
        <Suspense fallback={null}>
          <PlanPage
            s={s}
            sent={roadCode}
            me={me.asked ? me.name : ''}
            signedOut={!open}
            onRide={() => {
              confirm(null)
              setAtLine(true)
              takeDrop()
              go('ride')
            }}
          />
        </Suspense>
      </PageGuard>
    )
  }

  return (
    <div className={`flex min-h-full flex-col ${route === 'ride' ? '' : 'pg-app'}`}>
      {/* The picture runs up behind the bar. */}
      <header className={`flex items-center justify-between gap-6 ${route === 'ride' ? 'border-b border-line px-8 py-4 max-md:flex-wrap max-md:gap-3 max-sm:px-4' : `pg-top ${overPicture ? 'pg-top-over' : ''}`}`}>
        <div className={`flex items-center gap-8 ${route === 'ride' ? 'max-sm:flex-wrap max-sm:gap-3' : ''}`}>
          <a href={home} className="flex items-center no-underline">
            {/* The solid wordmark: the full one's inline cuts close up under 48px. */}
            <span className="ww-wordmark" role="img" aria-label="Rullo" />
          </a>
          {tabs}
        </div>
        <div className="flex items-center gap-3">
          {open ? (
            rideActions
          ) : (
            <a href={href('login')} className="pg-ghost pg-sign-in">
              Sign in
            </a>
          )}
        </div>
      </header>

      {route === 'home' ? (
        <main>
          <HomePage
            s={s}
            riderName={me.asked ? riderName : null}
            onSetup={() => go('workout')}
            onChange={() => goStart('road')}
            onRidePlanned={(day) => void ridePlanned(day)}
            onRide={() => {
              // Nothing picked yet: pick it now, one decision at a time.
              if (s.canChooseCourse && waiting && !s.course && !s.workout) go('start')
              else goRiding()
            }}
            onOpen={(id) => pushTo(workoutHref(id))}
            onDeleted={onRideDeleted}
          />
        </main>
      ) : route === 'fitness' ? (
        <PageGuard>
          <Suspense fallback={null}>
            <main>
              <FitnessPage s={s} onBack={() => goBack(href('profile'))} onRace={onRace} />
            </main>
          </Suspense>
        </PageGuard>
      ) : route === 'training' ? (
        <PageGuard>
          <Suspense fallback={null}>
            <TrainingPage s={s} onRide={(day) => void ridePlanned(day)} onBackToRide={goRiding} onOpen={(id) => pushTo(workoutHref(id))} />
          </Suspense>
        </PageGuard>
      ) : route === 'summary' && summaryId !== null ? (
        <main>
          <RideSummaryPage
            key={summaryId}
            rideId={summaryId}
            s={s}
            onBack={() => goBack(href('home'))}
            onDeleted={onRideDeleted}
            finished={finished}
            strava={st}
            mark={summaryId in marks ? marks[summaryId] : undefined}
            sending={sendingId === summaryId}
            posting={posting}
            onPost={(uploadId, words) => void onPost(summaryId, uploadId, words)}
            arrive={arrivalRef.current === summaryId}
            onArrived={() => {
              arrivalRef.current = null
            }}
            // What the Ride tab would say about the ended ride: a failed FIT file, a failed upload.
            notice={
              finished &&
              (s.notice || st.message) && (
                <>
                  {s.notice && <Notice title={s.notice} />}
                  {st.message && <Notice title={st.message} />}
                </>
              )
            }
          />
        </main>
      ) : route === 'profile' && profileSection === 'overview' ? (
        <main>
          <RiderProfile
            rider={riders?.riders.find((r) => r.id === riders.current) ?? null}
            riderCount={riders?.riders.length ?? 1}
            fileCount={s.courses.filter((c) => c.source === 'imported').length + s.workouts.filter((w) => w.source !== 'builtin').length}
            profile={s.profile}
            workouts={s.workouts}
            ridePhase={s.phase}
            editable={s.canEditProfile}
            onRename={onRenameRider}
            onSaved={() => sync.request()}
            onAllRides={() => {
              go('home')
              // Once Home has drawn and gone to its own top.
              setTimeout(() => document.getElementById('every-ride')?.scrollIntoView(), 150)
            }}
          />
        </main>
      ) : route === 'profile' ? (
        <main>
          <ProfilePage
            section={profileSection}
            ridePhase={s.phase}
            profile={s.profile}
            onChange={(p) => ride.setProfile(p)}
            onTakeFtp={(ftpW) => ride.setProfile({ ftpW }, 'best20')}
            editable={s.canEditProfile}
            courses={s.courses}
            workouts={s.workouts}
            onImportCourse={(f) => void ride.importCourse(f)}
            onRemoveCourse={(id) => void ride.removeCourse(id)}
            onImportWorkout={(f) => void ride.importWorkout(f)}
            onRemoveWorkout={(id) => void ride.removeWorkout(id)}
            onNewWorkout={() => openBuilder('new', null, 'profile')}
            onEditWorkout={(id) => openBuilder('edit', id, 'profile')}
            onCopyWorkout={(id) => openBuilder('copy', id, 'profile')}
            notice={s.notice && <Notice title={s.notice} />}
            riders={riders}
            canSwitchRider={canSwitchRider}
            onSwitchRider={onSwitchRider}
            onAddRider={onAddRider}
            onRenameRider={onRenameRider}
            onRemoveRider={onRemoveRider}
            riderNote={riderNote}
            strava={<StravaBlock canLeave={s.phase === 'idle' || s.phase === 'ended'} endedRideId={s.ended?.id ?? null} />}
            accountBlock={<AccountBlock onDelete={onDeleteAccount} />}
            onBackup={onBackup}
            onRestore={onRestore}
            backupNote={backupNote}
          />
        </main>
      ) : route === 'with' ? (
        <main>
          {/* In place of the invite: Back from the ride does not open it again. */}
          <JoinPage key={inviteCode} s={s} code={inviteCode} me={me} onGo={() => replaceTo(href('ride'))} signedOut={!open} onWayIn={() => rememberNext(window.location.hash)} />
        </main>
      ) : route === 'privacy' ? (
        <main className="flex flex-1 flex-col px-8 py-6">
          <PrivacyPage onBack={() => goBack(open ? profileHref('account') : href('welcome'))} />
        </main>
      ) : route === 'builder' ? (
        <main className="flex flex-1 flex-col px-8 py-6 max-sm:px-4">
          <WorkoutBuilder
            ftpW={s.profile.ftpW}
            locked={!s.canChooseCourse}
            onSave={ride.saveCustomWorkout}
            onSaved={(id) => {
              // Like Zwift: Save lands on the new workout's overview, ready to ride.
              replaceTo(workoutHref(id))
            }}
            onClose={(returnTo) => goBack(returnTo === 'profile' ? profileHref('files') : href('workout'))}
          />
        </main>
      ) : route === 'workout' ? (
        <main>
          <WorkoutPage
            s={s}
            notice={s.notice && <Notice title={s.notice} />}
            detail={workoutDetail}
            onStageCourse={(id) => void ride.stageCourse(id)}
            onStartMi={ride.setStartMi}
            onRide={(workoutId) => {
              confirm(workoutId)
              goRiding()
            }}
            me={me}
            onNew={() => openBuilder('new', null, 'workout')}
            onEdit={(id) => openBuilder('edit', id, 'workout')}
            onCopy={(id) => openBuilder('copy', id, 'workout')}
            onRemove={(id) => void ride.removeWorkout(id)}
          />
        </main>
      ) : (
        <main className="flex flex-1 flex-col gap-4 px-8 py-4 max-sm:px-4 ww-numbers">
          <h1 className="sr-only">Ride</h1>
          {rideNotices}
          {(t.status === 'open' || t.status === 'joining') && <TogetherRow s={s} t={t} />}
          <section
            aria-label="Live ride data"
            className="grid flex-1 auto-rows-auto grid-cols-1 grid-rows-[1fr] rounded-lg border border-line bg-surface xl:grid-cols-[2fr_3fr]"
          >
            <MetricTile
              size="hero"
              label="Power"
              value={power}
              unit="W"
              dim={dimLive || s.powerW === null}
              dense={dense}
              empty={power === EMPTY}
              zone={zone}
              // The number takes the color of the zone the chip shows: the same held zone, so both change together.
              tint={POWER_ZONE_COLOR ? zone : null}
              enterDelayMs={FIRST_DATA_STAGGER_MS * 0}
              chart={
                <PowerTrace
                  trace={s.powerTrace}
                  series={SMOOTHING_OPTIONS.indexOf(s.smoothing)}
                  ftpW={s.profile.ftpW}
                  dim={dimLive}
                  zoneColor={POWER_ZONE_COLOR}
                />
              }
              className={`border-b border-line xl:border-r xl:border-b-0 ${pad}`}
              action={
                <SegmentedControl
                  label="Power smoothing"
                  options={SMOOTHING_OPTIONS}
                  value={s.smoothing}
                  onChange={ride.setSmoothing}
                  format={(v) => `${v}s`}
                />
              }
            />
            {/* Top row: three tiles, Cadence a little wider for its cue. Bottom row: two, which need the width (112.34 mi, 1:23:45). */}
            <div className="grid grid-rows-2 max-sm:grid-rows-none">
              <div className="grid grid-cols-[9fr_8fr_8fr] max-sm:grid-cols-[5fr_6fr]">
              <MetricTile
                label="Cadence"
                value={cadence}
                unit="rpm"
                dim={dimLive || s.cadenceRpm === null}
                dense={dense}
                empty={cadence === EMPTY}
                enterDelayMs={FIRST_DATA_STAGGER_MS * 1}
                action={cadenceCue(s, live)}
                className={`border-r border-b border-line ${pad}`}
              />
              <MetricTile
                label="Heart rate"
                value={s.heartRate.bpm === null ? EMPTY : String(s.heartRate.bpm)}
                unit="bpm"
                dim={s.heartRate.stale || s.heartRate.bpm === null}
                dense={dense}
                empty={s.heartRate.bpm === null}
                enterDelayMs={0}
                action={heartRateAction(s)}
                className={`border-r border-b border-line ${pad}`}
              />
              <MetricTile
                label="Speed"
                value={speed}
                unit="mph"
                dim={dimLive || s.speedMph === null}
                dense={dense}
                empty={speed === EMPTY}
                enterDelayMs={FIRST_DATA_STAGGER_MS * 2}
                className={`border-b border-line max-sm:col-span-2 ${pad}`}
              />
              </div>
              <div className="grid grid-cols-2 max-sm:grid-cols-[6fr_5fr]">
              <MetricTile
                label="Distance"
                value={s.distanceMi.toFixed(2)}
                unit="mi"
                dim={dimRide && s.phase !== 'ended'}
                dense={dense}
                className={`border-r border-line ${pad}`}
              />
              <MetricTile
                label="Time"
                value={formatTime(s.elapsedMs)}
                dim={dimRide && s.phase !== 'ended'}
                dense={dense}
                action={s.phase === 'ready' && <span className="ww-label whitespace-nowrap text-state-under">Not recording</span>}
                className={pad}
              />
              </div>
            </div>
            {s.course && (
              <ElevationProfile
                live={s.course}
                dim={dimRide}
                compact={both}
                note={s.phase === 'ended' ? undefined : courseNote(s)}
                className={`border-t border-line xl:col-span-2 ${both ? 'px-6 py-3' : pad}`}
              />
            )}
            {s.workout && (
              <WorkoutRow
                live={s.workout}
                ftpW={s.profile.ftpW}
                dim={dimRide}
                canSkip={s.phase === 'riding'}
                ended={s.phase === 'ended'}
                onSkip={ride.skipInterval}
                onStart={ride.startWorkout}
                onApplyFtp={ride.applyTestFtp}
                compact={both}
                className={`border-t border-line xl:col-span-2 ${both ? 'px-6 py-3' : pad}`}
              />
            )}
            {loadControl(`border-t border-line xl:col-span-2 ${pad}`, KEY_HINT)}
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-3 font-mono text-mono text-fg-subtle">
            <span>
              {s.connection.kind === 'connected' ? `${s.connection.protocol}` : 'Kickr Core 2 over FTMS'}
              {' · '}power smoothed over {s.smoothing}s
            </span>
            {remoteAvailable() && (
              <span className="relative">
                <button type="button" className="ww-link cursor-pointer" aria-expanded={phonePanel} onClick={() => setPhonePanel(!phonePanel)}>
                  Phone remote
                </button>
                {phonePanel && (
                  <div className="absolute bottom-full left-1/2 z-3 mb-3 w-[280px] -translate-x-1/2 rounded-lg border border-line bg-surface p-4 font-sans text-body">
                    <PhonePanel />
                  </div>
                )}
              </span>
            )}
            {worldWorks && (
              <SegmentedControl label="Ride screen" options={RIDE_VIEWS} value={'numbers' as RideView} onChange={onView} format={(v) => RIDE_VIEW_LABEL[v]} />
            )}
            {s.fake && !isDemo() && <span>FAKE TRAINER · D drop data · C low cadence · S stop pedaling · J jitter · X lose trainer · H drop heart rate</span>}
          </footer>
        </main>
      )}
    </div>
  )
}
