import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { INTERVAL_HEADS_UP_S, POWER_ZONE_COLOR } from '../config'
import { ride } from '../hooks/useRide'
import { useRiderLook } from '../hooks/useRiderLook'
import { useTogether } from '../hooks/useTogether'
import { besideMe, dressOf, outfitKey } from '../lib/riderLook'
import { together } from '../lib/together'
import { loadPastRides, type PastRide } from '../lib/chase'
import { raceOn, rivalOf } from '../lib/race'
import { riderParams } from '../lib/profile'
import { aheadOf, elevationAt, profilePoints, type Course } from '../lib/course'
import { METERS_PER_MILE } from '../lib/physics'
import type { CourseLive, RideSnapshot, WorkoutLive } from '../lib/ride'
import { heroCover } from '../lib/covers'
import { DAYLIGHT_CHOICES, DAYLIGHT_LABEL, daylightChoice, dayOrNight, onDaylight, setDaylightChoice, type Daylight } from '../lib/daylight'
import { ghostsOn, RIDE_VIEW_LABEL, RIDE_VIEWS, setGhostsOn, type RideView } from '../lib/rideView'
import { targetPct, ZONES, type Target } from '../lib/workout'
import type { stage as Stage, StageStats } from '../world/stage'
import { remoteAvailable } from '../lib/remote'
import { PHONE_ICON, PhoneEcho, PhonePanel } from './PhoneRemote'
import { atTheLine, FriendPanel, StartLine, type SoloLine } from './Together'
import { Button } from './Button'
import { SegmentedControl } from './SegmentedControl'
import { formatClock } from '../lib/clock'
import { WorkoutStrip } from './WorkoutStrip'

const EMPTY = '--'
/** The controls step aside after this long without the mouse or a key, once the rider is riding. */
const QUIET_AFTER_MS = 4000
/** At night, a step this hard (share of FTP) followed by one this much easier ends with a look back at the light it left. */
const HARD_STEP = 0.88
const EASIER_BY = 0.2

/** The light of the ride that is on. The sun setting mid ride does not rebuild the world under the rider. */
let rideLight: Daylight | null = null

interface RideWorldProps {
  s: RideSnapshot
  /** The zone on screen (held, so it never flickers), or null when power is not live. */
  zone: number | null
  /** Power, cadence and speed are not live: gray. */
  dimLive: boolean
  /** Distance, time and the course are not live: gray. */
  dimRide: boolean
  /** The page tabs. */
  /** Where the wordmark goes. */
  home: string
  nav: ReactNode
  /** The status pill and the ride's buttons. */
  actions: ReactNode
  /** Notices and the pairing step, or null when there are none. */
  messages: ReactNode
  /** The control row: trainer mode and the stepper. */
  control: ReactNode
  /** The heart rate sensor's connect control. */
  heartRateAction: ReactNode
  /** The workout's cadence cue. */
  cadenceCue: ReactNode
  /** One line on who sets the load, for when the control row is out of the way. */
  load: string
  onView: (v: RideView) => void
  /** The rider is on their own at the start line, or null. */
  solo: SoloLine | null
  /** True once, when the rider has just pressed Ride: the camera comes down from the sky onto the bike. */
  takeDrop: () => boolean
  /** The world cannot be drawn here: the Ride tab goes back to Numbers. */
  onFailed: () => void
}

/** Where the ride is, in meters as the ride counts them. A free ride starts its road at 0. Past the end of a course it keeps counting, so the world rolls on. */
const rideM = (s: RideSnapshot): number => {
  const c = s.course
  return (!c ? s.distanceMi : c.finished ? Math.max(c.positionMi, c.startMi + s.distanceMi) : c.positionMi) * METERS_PER_MILE
}

/**
 * The Ride tab as a world: the whole window is a road through hills, built
 * from the course and moved by the ride, with the numbers on top. Everything
 * here is the ride's own data; the world adds none and sends none.
 */
export function RideWorld(p: RideWorldProps) {
  const { s, dimLive, dimRide, zone } = p
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<typeof Stage | null>(null)
  const [share, setShare] = useState(0)
  const [ready, setReady] = useState(false)
  const [slow, setSlow] = useState(false)
  const [choice, setChoice] = useState(daylightChoice)
  const [light, setLight] = useState<Daylight>(() => (ride.getSnapshot().phase === 'riding' && rideLight ? rideLight : dayOrNight()))
  rideLight = light
  const failedRef = useRef(p.onFailed)
  failedRef.current = p.onFailed
  const takeDrop = useRef(p.takeDrop)
  takeDrop.current = p.takeDrop
  const course: Course | null = s.course?.course ?? null
  const zoneRef = useRef(zone)
  zoneRef.current = zone

  // A shared ride. The world gets the start line and a place for the friend, and keeps them if the friend goes.
  const t = useTogether()
  const inRoom = t.status === 'open' || t.status === 'joining'
  const solo = inRoom ? null : p.solo
  const line = atTheLine(t, s) || !!solo
  const lineRef = useRef(line)
  lineRef.current = line
  const startM = (s.course?.startMi ?? 0) * METERS_PER_MILE
  const [meetM, setMeetM] = useState(inRoom || solo ? startM : null)
  if ((inRoom || solo) && (meetM === null || (line && meetM !== startM))) setMeetM(startM)
  /** A friend has been here: past rides stay off this road, even if the friend goes. */
  const [shared, setShared] = useState(inRoom)
  if (inRoom && !shared) setShared(true)

  // How the rider looks, and the friend.
  const { look } = useRiderLook()
  const theirs = t.friend?.outfit
  const worn = `${outfitKey(look)} ${theirs ? outfitKey(theirs) : ''}`
  const dressRef = useRef<((stage: typeof Stage) => void) | null>(null)
  dressRef.current = (stage) => stage.dress(dressOf(look), theirs ? dressOf(besideMe(theirs, look)) : null)
  useEffect(() => {
    if (stageRef.current) dressRef.current?.(stageRef.current)
  }, [worn])

  // The 3D code is its own file, fetched the first time the world is shown.
  useEffect(() => {
    let off = false
    setReady(false)
    void import('../world/stage')
      .then(({ stage }) => {
        const host = hostRef.current
        if (off || !host) return
        stageRef.current = stage
        const css = getComputedStyle(host)
        const meet = meetM === null ? null : { startM: meetM, color: css.getPropertyValue('--ww-friend').trim(), mine: css.getPropertyValue('--ww-accent').trim() }
        dressRef.current?.(stage)
        tellFriend(stage, lineRef.current)
        setStageUp(true)
        stage.show(host, course, rideM(ride.getSnapshot()), light, meet, {
          progress: (v) => {
            setReady(false)
            setShare(v)
          },
          ready: () => setReady(true),
          slow: () => setSlow(true),
          failed: (err) => {
            console.error('The riding world could not be drawn:', err)
            failedRef.current()
          },
        })
        if (takeDrop.current()) stage.drop()
      })
      .catch((err) => {
        console.error('The riding world could not be loaded:', err)
        if (!off) failedRef.current()
      })
    return () => {
      off = true
      stageRef.current?.hide()
      stageRef.current = null
    }
  }, [course, light, meetM])

  useEffect(() => {
    const tell = () => stageRef.current && tellFriend(stageRef.current, lineRef.current)
    tell()
    const stop = together.subscribe(tell)
    return () => void stop()
  }, [line, s.phase])

  // Straight from the ride, not from a render, so each reading is timed when it arrives.
  useEffect(
    () => {
      const stop = ride.subscribe(() => {
        const now = ride.getSnapshot()
        // Another course: the effect above is about to show it.
        if ((now.course?.course ?? null) !== course) return
        const still = now.phase !== 'riding' || now.paused || now.stale
        stageRef.current?.follow(rideM(now), still ? 0 : (now.cadenceRpm ?? 0), now.elapsedMs / 1000, still ? 0 : now.powerW === null ? null : now.powerW / now.profile.ftpW)
        const z = zoneRef.current
        if (!still && z && hostRef.current)
          stageRef.current?.mark(rideM(now), now.powerW ?? 0, getComputedStyle(hostRef.current).getPropertyValue(`--ww-z${z}`).trim())
      })
      return () => void stop()
    },
    [course],
  )

  // The rider's past rides on this course, on the board and on the road.
  const rivals = usePastRides(s)
  const [ghosts, setGhosts] = useState(ghostsOn)
  const [stageUp, setStageUp] = useState(false)
  useEffect(() => {
    const host = hostRef.current
    if (!stageUp || !host) return
    const css = getComputedStyle(host)
    stageRef.current?.race(
      ghosts && !shared
        ? rivals.map((r, i) => ({
            ride: r,
            name: rideDay(r),
            fact: r.fastest ? 'Fastest' : `${r.avgPowerW} W`,
            color: css.getPropertyValue(`--ww-ghost-${i + 1}`).trim(),
          }))
        : [],
      ride.getSnapshot().elapsedMs / 1000,
    )
  }, [rivals, ghosts, stageUp, shared])

  // Day and night follow the clock between rides, and the rider's own pick at once.
  useEffect(
    () =>
      onDaylight((d) => {
        if (daylightChoice() !== 'auto' || ride.getSnapshot().phase !== 'riding') setLight(d)
      }),
    [],
  )

  // The end of a hard step at night: a few seconds to see it, while the legs rest.
  const w = s.workout
  const stepRef = useRef(w?.index ?? 0)
  useEffect(() => {
    const before = w?.intervals[stepRef.current]
    const now = w?.intervals[w.index]
    const next = w?.index === stepRef.current + 1
    stepRef.current = w?.index ?? 0
    const share = (t: Target) => targetPct(t, s.profile.ftpW) / 100
    if (next && before && now && light === 'night' && share(before.to) >= HARD_STEP && share(now.from) <= share(before.to) - EASIER_BY) stageRef.current?.lookBack()
  }, [w, w?.index, light, s.profile.ftpW])

  // The last interval is ridden.
  const done = w ? w.done : null
  const doneRef = useRef(done)
  useEffect(() => {
    if (done && doneRef.current === false && ride.getSnapshot().phase === 'riding') stageRef.current?.cheer()
    doneRef.current = done
  }, [done])

  // --- what is on screen ---

  const [timing, setTiming] = useState(() => new URLSearchParams(location.search).has('fps'))
  const [bare, setBare] = useState(false)
  const [tray, setTray] = useState<'view' | 'phone' | null>(null)
  const trayRef = useRef<HTMLDivElement>(null)
  const rolling = s.phase === 'riding' && !s.paused && !s.stale
  const [active, setActive] = useState(true)
  const quiet = rolling && !active && !tray && !p.messages
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const wake = () => {
      setActive(true)
      clearTimeout(t)
      t = setTimeout(() => setActive(false), QUIET_AFTER_MS)
    }
    wake()
    const on = ['pointermove', 'pointerdown', 'keydown'] as const
    on.forEach((e) => window.addEventListener(e, wake))
    return () => {
      clearTimeout(t)
      on.forEach((e) => window.removeEventListener(e, wake))
    }
  }, [rolling])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey || el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA') return
      const k = e.key.toLowerCase()
      if (k === 'n') setBare((v) => !v)
      else if (k === 'f') toggleFullScreen()
      else if (k === 'b') stageRef.current?.lookBack()
      else if (k === 'p') setTiming((v) => !v)
      else if (k === 'escape') setTray(null)
    }
    const onDown = (e: PointerEvent) => {
      if (!trayRef.current?.contains(e.target as Node)) setTray(null)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [])

  const watts = !dimLive && s.powerW !== null ? String(s.powerW) : live(s) && s.powerW !== null ? String(s.powerW) : EMPTY
  const tint = dimLive || s.powerW === null ? 'var(--ww-fg-subtle)' : POWER_ZONE_COLOR && zone ? `var(--ww-z${zone})` : 'var(--ww-fg)'
  const rideDim = dimRide && s.phase !== 'ended'
  const time = elapsed(s.elapsedMs)
  // The computer on the rider's bars says the same as the page.
  useEffect(() => stageRef.current?.say(watts, time), [watts, time, stageUp])
  const far = s.course ? `${s.course.positionMi.toFixed(1)} of ${(s.course.course.lengthM / METERS_PER_MILE).toFixed(1)} mi` : null

  return (
    <main className="ww-world" data-quiet={quiet || undefined} data-bare={(bare && !line) || undefined} data-line={line || undefined}>
      <h1 className="sr-only">Ride</h1>
      <div ref={hostRef} className="absolute inset-0" role="img" aria-label={course ? `The road of ${course.name}` : 'A flat road through hills'} />
      <div aria-hidden className="ww-world-veil ww-world-veil-top" />
      <div aria-hidden className="ww-world-veil ww-world-veil-bottom" />
      <div className="ww-world-loading" data-done={ready || undefined} style={{ '--share': share } as CSSProperties}>
        <img {...heroCover('start', light)} alt="" />
        <i />
        <span className="text-fg-muted">{course ? `Building ${course.name}` : 'Building the road'}</span>
      </div>

      <header className="ww-world-top z-2">
        <div className="ww-world-brand">
          <a href={p.home} className="no-underline">
            <span className="ww-wordmark" role="img" aria-label="Rullo" />
          </a>
          <div className="ww-world-aside ww-world-nav">{p.nav}</div>
        </div>
        <div className="ww-world-timeline ww-world-panel">
          <div className={`grid gap-1 ${rideDim ? 'text-fg-muted' : ''}`}>
            <span className="ww-num ww-world-time">{time}</span>
            <span className="ww-world-label ww-world-sofar">
              {s.distanceMi.toFixed(2)} mi · {s.soFar?.kcal ?? 0} cal
            </span>
          </div>
          <div className="min-w-0">
            <div className="ww-world-label flex justify-between gap-4">
              <span className="truncate">{s.workout ? <WorkoutNow live={s.workout} /> : s.course ? <b className="font-semibold">{nextUp(s.course)}</b> : 'Free ride'}</span>
              <span className="whitespace-nowrap">{far}</span>
            </div>
            {s.course && <Profile live={s.course} />}
            {s.workout && (
              <WorkoutStrip
                intervals={s.workout.intervals}
                ftpW={s.profile.ftpW}
                totalS={s.workout.totalS}
                elapsedS={s.workout.elapsedS}
                intensityPct={s.workout.intensityPct}
                frozen={dimRide}
                labels={false}
                headsUp={nextStepSoon(s.workout, s.phase === 'ended')}
                heightClass="ww-world-strip"
              />
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-3">
          <div className="flex flex-wrap items-center justify-end gap-3">{line ? <Button onClick={solo ? solo.leave : together.leave}>Leave</Button> : p.actions}</div>
          <div ref={trayRef} className="ww-world-aside relative flex gap-2">
            {remoteAvailable() && (
              <RoundButton label="Phone remote" expanded={tray === 'phone'} onClick={() => setTray(tray === 'phone' ? null : 'phone')}>
                {PHONE_ICON}
              </RoundButton>
            )}
            <RoundButton label={bare ? 'Show numbers (N)' : 'Hide numbers (N)'} pressed={bare} onClick={() => setBare(!bare)}>
              {bare ? <path d="M6 15l6-6 6 6" /> : <path d="M6 9l6 6 6-6" />}
            </RoundButton>
            <RoundButton label="Look back (B)" onClick={() => stageRef.current?.lookBack()}>
              <path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
            </RoundButton>
            <RoundButton label="Full screen (F)" onClick={toggleFullScreen}>
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </RoundButton>
            <RoundButton label="View settings" expanded={tray === 'view'} onClick={() => setTray(tray === 'view' ? null : 'view')}>
              <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
              <circle cx="16" cy="7" r="2" />
              <circle cx="8" cy="17" r="2" />
            </RoundButton>
            {tray === 'phone' && (
              <div className="ww-world-tray">
                <PhonePanel />
              </div>
            )}
            {tray === 'view' && (
              <div className="ww-world-tray">
                {inRoom && t.friend && (
                  <div className="flex flex-col items-start gap-2">
                    <span className="ww-label">Riding with {t.friend.name}</span>
                    <Button onClick={together.leave}>Ride on alone</Button>
                  </div>
                )}
                <div className="flex flex-col items-start gap-2">
                  <span className="ww-label">Ride screen</span>
                  <SegmentedControl label="Ride screen" options={RIDE_VIEWS} value={'world'} onChange={p.onView} format={(v) => RIDE_VIEW_LABEL[v]} />
                </div>
                <div className="flex flex-col items-start gap-2">
                  <span className="ww-label">Light</span>
                  <SegmentedControl
                    label="Light"
                    options={DAYLIGHT_CHOICES}
                    value={choice}
                    onChange={(v) => {
                      setChoice(v)
                      setDaylightChoice(v)
                      setLight(dayOrNight())
                    }}
                    format={(v) => DAYLIGHT_LABEL[v]}
                  />
                </div>
                <div className="flex flex-col items-start gap-2">
                  <span className="ww-label">Past rides on the road</span>
                  <SegmentedControl
                    label="Past rides on the road"
                    options={['on', 'off'] as const}
                    value={ghosts ? 'on' : 'off'}
                    onChange={(v) => {
                      setGhosts(v === 'on')
                      setGhostsOn(v === 'on')
                    }}
                    format={(v) => (v === 'on' ? 'Show' : 'Hide')}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {(p.messages || slow) && (
        <div className="ww-world-messages">
          {p.messages}
          {slow && !p.messages && (
            <div className="flex items-center justify-between gap-4 rounded-lg border border-line bg-surface px-6 py-4 max-sm:flex-wrap">
              <span className="text-fg-muted">This computer draws the world slowly. The Numbers screen is lighter.</span>
              <span className="flex gap-3">
                <button type="button" className="ww-link cursor-pointer" onClick={() => p.onView('numbers')}>
                  Show Numbers
                </button>
                <button type="button" className="ww-link cursor-pointer" onClick={() => setSlow(false)}>
                  Keep the world
                </button>
              </span>
            </div>
          )}
        </div>
      )}

      {line && <StartLine s={s} t={t} solo={solo ?? undefined} />}
      {!line && inRoom && t.friend && s.phase !== 'ended' && <FriendPanel t={t} />}
      {s.course && s.phase === 'riding' && !inRoom && <Board s={s} live={s.course} rides={rivals} />}
      {!bare && !line && !p.messages && <div className="ww-world-control ww-world-aside">{p.control}</div>}

      {timing && <Timing stage={stageRef} />}
      <section aria-label="Live ride data" className="ww-world-bottom ww-world-split">
        <div className="ww-world-side">
          <div className="ww-world-hero">
            <span className="ww-world-label flex items-center gap-3">
              <b className="font-semibold">{zone ? `Z${zone} ${ZONES[zone - 1].name}` : 'Output'}</b>
              <span aria-hidden className="ww-world-ticks">
                {ZONES.map((z) => (
                  <i key={z.zone} style={zone && zone >= z.zone ? { background: `var(--ww-z${zone})` } : undefined} />
                ))}
              </span>
            </span>
            <span className="ww-num" style={{ color: tint }}>
              {watts}
              <span className="ww-unit">W</span>
            </span>
            <span className="ww-world-label ww-world-under">{s.soFar && <AvgBest avg={s.soFar.avgW} best={s.soFar.bestW} />}</span>
          </div>
          <div className="ww-world-pair">
            <Metric label="Cadence" action={p.cadenceCue} value={live(s) && s.cadenceRpm !== null ? String(s.cadenceRpm) : EMPTY} unit="rpm" dim={dimLive || s.cadenceRpm === null} />
            <Metric label="Speed" value={live(s) && s.speedMph !== null ? s.speedMph.toFixed(1) : EMPTY} unit="mph" dim={dimLive || s.speedMph === null} />
          </div>
        </div>
        <div className="ww-world-side" data-right>
          <div className="ww-world-pair">
            <Metric
              label="Heart rate"
              value={s.heartRate.bpm === null ? EMPTY : String(s.heartRate.bpm)}
              unit="bpm"
              dim={s.heartRate.stale || s.heartRate.bpm === null}
              action={s.heartRate.status === 'connected' || s.heartRate.viaTrainer ? undefined : p.heartRateAction}
            />
            <Metric label="Grade" value={s.course ? s.course.gradePct.toFixed(1) : '0.0'} unit="%" dim={dimRide} />
          </div>
          <Aim s={s} load={p.load} />
        </div>
      </section>
      {!line && <PhoneEcho />}
      {bare && !line && (
        <div className="ww-world-mini ww-world-panel">
          <span className="ww-num" style={{ color: tint }}>
            {watts}
            <span className="ww-unit">W</span>
          </span>
        </div>
      )}
    </main>
  )
}

/** Where the friend is, for the world: ahead of or behind this rider by what the two rides say. */
function tellFriend(stage: typeof Stage, line: boolean): void {
  const { friend: f, lost } = together.getSnapshot()
  const s = ride.getSnapshot()
  const riding = f?.phase === 'riding'
  stage.together(
    f && {
      here: !lost && f.phase !== 'ended',
      beside: line || (riding && s.phase === 'riding' && !s.paused) || f.phase === 'lobby' || f.phase === 'ready',
      rideM: rideM(s) + f.placeM - ride.forFriend().placeM,
      rpm: riding ? f.rpm : 0,
      name: f.name,
      fact: riding ? `${f.watts} W` : f.phase === 'ready' ? 'Ready' : f.phase === 'lobby' ? 'Connecting' : 'Stopped',
    },
    line,
    s.phase === 'ready' && s.connection.kind === 'connected' ? 'Ready' : 'Connect',
  )
}

const live = (s: RideSnapshot): boolean => s.phase === 'ready' || s.phase === 'riding'

function elapsed(ms: number): string {
  return formatClock(Math.floor(ms / 1000))
}

function toggleFullScreen(): void {
  const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
  done?.catch(() => {})
}

function RoundButton(p: { label: string; pressed?: boolean; expanded?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="ww-world-round ww-press" aria-label={p.label} title={p.label} aria-pressed={p.pressed} aria-expanded={p.expanded} onClick={p.onClick}>
      <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {p.children}
      </svg>
    </button>
  )
}

interface MetricProps {
  label: string
  value: string
  unit?: string
  dim?: boolean
  /** Beside the label (the cadence cue, connect a heart rate sensor). */
  action?: ReactNode
}

/** One live number on the world. It updates in place, as on the Numbers screen. */
function Metric({ label, value, unit, dim, action }: MetricProps) {
  return (
    <div className="ww-world-metric">
      <span className="ww-world-label flex items-center gap-x-3">
        {label}
        {action}
      </span>
      <span className={`ww-num ${dim ? 'text-fg-subtle' : 'text-fg'}`}>
        {value}
        {unit && <span className="ww-unit">{unit}</span>}
      </span>
    </div>
  )
}

function AvgBest({ avg, best }: { avg: number; best: number }) {
  return (
    <>
      <span>
        Avg<b>{avg}</b>
      </span>
      <span>
        Best<b>{best}</b>
      </span>
    </>
  )
}

/** What to hold: the target, big enough to read from the saddle, or what the rider pushes against when there is none. */
function Aim({ s, load }: { s: RideSnapshot; load: string }) {
  const w = s.workout?.started && !s.workout.done ? s.workout : null
  const erg = s.mode === 'erg' && !s.ergUnsupported
  const hill = s.mode === 'grade' && !s.gradeUnsupported
  const [name, value, unit] = w || erg ? ['Target', w ? w.targetW : s.ergTargetW, 'W'] : hill ? ['Hill feel', s.gradeFeelPct, '%'] : ['Resistance', s.resistancePct, '%']
  return (
    <div className="ww-world-hero">
      <span className="ww-world-label whitespace-nowrap">
        <b className="font-semibold">{name}</b>
        {w && ` for ${formatClock(w.intervalLeftS)}`}
        {w && w.nextTargetW !== null && ` · then ${w.nextTargetW} W`}
      </span>
      <span className="ww-num text-fg">
        {value}
        <span className="ww-unit">{unit}</span>
      </span>
      <span className="ww-world-label ww-world-under">{load}</span>
    </div>
  )
}

/** The hidden readout (P): how smoothly this computer draws the world. */
function Timing({ stage }: { stage: { current: typeof Stage | null } }) {
  const [t, setT] = useState<StageStats | null>(null)
  useEffect(() => {
    const id = setInterval(() => setT(stage.current?.stats() ?? null), 1000)
    return () => clearInterval(id)
  }, [stage])
  return (
    <div className="ww-world-timing ww-world-panel ww-world-label">
      {t ? (
        <>
          <b className="font-semibold">{Math.round(t.fps)} fps</b> · slowest {Math.round(t.low)} · {t.width} x {t.height} · level {t.level} of {t.levels}
          <br />
          graphics {t.gpuMs === null ? 'not timed' : `${t.gpuMs.toFixed(1)} ms`} · processor {t.cpuMs.toFixed(1)} ms · loaded in {(t.loadMs / 1000).toFixed(1)} s
          <br />
          {t.gpu}
        </>
      ) : (
        'Measuring'
      )}
    </div>
  )
}

/** The next interval, when it is seconds away and long enough to matter. */
function nextStepSoon(w: WorkoutLive, ended: boolean): number | null {
  const next = w.intervals[w.index + 1]
  return w.started && !w.done && !ended && !!next && next.durS >= INTERVAL_HEADS_UP_S && w.intervalLeftS <= INTERVAL_HEADS_UP_S ? w.index + 1 : null
}

/** What the road does next, in words. */
function nextUp(c: CourseLive): string {
  if (c.finished) return 'Course complete'
  const mi = (m: number) => (m / METERS_PER_MILE).toFixed(1)
  const a = aheadOf(c.course, c.positionMi * METERS_PER_MILE)
  if (a?.kind === 'top') return `${mi(a.inM)} mi to the top`
  if (a) return `Climb in ${mi(a.inM)} mi, ${mi(a.lengthM)} mi at ${Math.round(a.gradePct)}%`
  return `${c.toGoMi.toFixed(1)} mi to go`
}

const PROFILE_W = 1000
const PROFILE_H = 100

/** The whole course as a shape: the ridden part in the accent, the rider's place as a dot. */
function Profile({ live: c }: { live: CourseLive }) {
  const { course } = c
  const { area, y } = useMemo(() => {
    const pts = profilePoints(course, 400)
    let lo = Infinity
    let hi = -Infinity
    for (const [, e] of pts) {
      lo = Math.min(lo, e)
      hi = Math.max(hi, e)
    }
    const span = Math.max(40, hi - lo)
    const y = (e: number) => PROFILE_H - 6 - ((e - lo) / span) * (PROFILE_H - 24)
    const line = pts.map(([s, e]) => `L${((s / course.lengthM) * PROFILE_W).toFixed(1)},${y(e).toFixed(1)}`).join('')
    return { area: `M0,${PROFILE_H}${line}L${PROFILE_W},${PROFILE_H}Z`, y }
  }, [course])
  const at = c.positionMi * METERS_PER_MILE
  const start = (c.startMi * METERS_PER_MILE) / course.lengthM
  const here = at / course.lengthM
  const clip = (a: number, b: number): CSSProperties => ({ clipPath: `inset(0 ${(1 - b) * 100}% 0 ${a * 100}%)` })
  return (
    <div className="ww-world-profile" role="img" aria-label={`Mile ${c.positionMi.toFixed(1)} of ${(course.lengthM / METERS_PER_MILE).toFixed(1)}`}>
      <svg viewBox={`0 0 ${PROFILE_W} ${PROFILE_H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
        <path d={area} fill="var(--ww-fg)" fillOpacity={0.3} />
      </svg>
      <svg viewBox={`0 0 ${PROFILE_W} ${PROFILE_H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" style={clip(start, here)} aria-hidden>
        <path d={area} fill="var(--ww-accent)" />
      </svg>
      <span
        aria-hidden
        className="absolute size-3 rounded-full border-2 border-bg bg-fg"
        style={{ left: `${here * 100}%`, top: `${y(elevationAt(course, at))}%`, translate: '-50% -50%' }}
      />
    </div>
  )
}

/** The interval the rider is in, its place in the workout and what comes after it. */
function WorkoutNow({ live: w }: { live: WorkoutLive }) {
  if (w.rampTest?.ended && w.rampTest.ftpW !== null) return <b className="font-semibold">FTP estimate {w.rampTest.ftpW} W</b>
  if (w.rampTest?.on && w.rampTest.steady && w.rampTest.avgW !== null)
    return (
      <>
        <b className="font-semibold">Test</b> · {w.rampTest.avgW} W average · {formatClock(w.intervalLeftS)} left
      </>
    )
  if (w.done) return <b className="font-semibold text-state-on">Workout complete</b>
  const next = w.intervals[w.index + 1]
  return (
    <>
      <b className="font-semibold">{w.intervals[w.index].label || `Interval ${w.index + 1}`}</b> · {w.index + 1} of {w.intervals.length}
      {next && ` · then ${next.label || `Interval ${w.index + 2}`}`}
    </>
  )
}

const rideDay = (r: PastRide): string => r.label ?? new Date(r.startedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })

const NONE: PastRide[] = []
/** The rider's past rides from where this one starts, on its course, and who they set out to race there, first. Read again when either changes. */
function usePastRides(s: RideSnapshot): PastRide[] {
  const [rides, setRides] = useState(NONE)
  const id = s.course?.course.id ?? null
  const startMi = s.course?.startMi ?? 0
  const { fake } = s
  const now = useRef(s)
  now.current = s
  useEffect(() => {
    const course = now.current.course?.course
    const startM = startMi * METERS_PER_MILE
    const race = course && raceOn(id, startM)
    const rival = race ? [rivalOf(race, course, riderParams(now.current.profile))] : NONE
    setRides(rival)
    if (id === null) return
    let off = false
    loadPastRides(id, startM, fake)
      .then((r) => !off && setRides([...rival, ...r].slice(0, 3)))
      .catch((err) => console.error('Could not read your past rides:', err))
    return () => {
      off = true
    }
  }, [id, startMi, fake])
  return rides
}

/** The rider's own past rides over this road, and how far ahead or behind they are here. Empty until there is one. */
function Board({ s, live: c, rides }: { s: RideSnapshot; live: CourseLive; rides: PastRide[] }) {
  // The gaps move when the rider does: the clock alone would make them tick between readings.
  const [seen, setSeen] = useState({ mi: c.positionMi, ms: s.elapsedMs })
  if (seen.mi !== c.positionMi) setSeen({ mi: c.positionMi, ms: s.elapsedMs })

  // Whom they race stops after 20 minutes. Past that place it says whether the rider was there first.
  const left = useRef<number | null>(null)

  if (rides.length === 0) return null
  const rows = rides.map((r, i) => {
    const t = r.timeTo(seen.mi * METERS_PER_MILE)
    /** Seconds the past ride is ahead of this one. */
    return { r, i, gap: t === null ? null : Math.round((seen.ms - t) / 1000) }
  })
  const race = rows.find((x) => x.r.label)
  if (race && race.gap !== null) left.current = race.gap
  const order = [...rows].sort((a, b) => (b.gap ?? -Infinity) - (a.gap ?? -Infinity))
  const mine = order.filter((x) => x.gap !== null && x.gap > 0).length
  const place = (i: number) => {
    const at = order.findIndex((x) => x.i === i)
    return at >= mine ? at + 1 : at
  }
  const slot = (n: number): CSSProperties => ({ transform: `translateY(${n * 100}%)` })
  return (
    <ul className="ww-world-board ww-world-panel" aria-label="Your past rides on this course" style={{ height: `calc(${rows.length + 1} * 4.4 * var(--u))` }}>
      {rows.map(({ r, i, gap }) => (
        <li key={r.id} style={slot(place(i))}>
          <i aria-hidden style={{ background: `var(--ww-ghost-${i + 1})` }} />
          <span className="min-w-0 flex-1">
            <b className="truncate">{rideDay(r)}</b>
            <span className="ww-world-label">
              {r.fastest && 'Fastest · '}
              {r.avgPowerW} W
            </span>
          </span>
          <span className="ww-num ww-world-gap">{gap === null ? (r.label && left.current !== null && left.current < 0 ? 'Beaten' : 'Ended') : gap === 0 ? 'Level' : `${formatClock(Math.abs(gap))} ${gap > 0 ? 'ahead' : 'behind'}`}</span>
        </li>
      ))}
      <li data-me style={slot(mine)}>
        <span>
          <b>You</b>
          <span className="ww-world-label">{mine === 0 ? 'In front' : `Behind ${mine} ${mine === 1 ? 'ride' : 'rides'}`}</span>
        </span>
      </li>
    </ul>
  )
}
