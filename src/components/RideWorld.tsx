import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { INTERVAL_HEADS_UP_S, POWER_ZONE_COLOR } from '../config'
import { ride } from '../hooks/useRide'
import { href } from '../hooks/useRoute'
import { loadPastRides, type PastRide } from '../lib/chase'
import { aheadOf, elevationAt, profilePoints, type Course } from '../lib/course'
import { METERS_PER_MILE } from '../lib/physics'
import type { CourseLive, RideSnapshot, WorkoutLive } from '../lib/ride'
import { RIDE_VIEW_LABEL, RIDE_VIEWS, setWorldLight, worldLight, type RideView } from '../lib/rideView'
import { ZONES } from '../lib/workout'
import { LIGHT_LABEL, LIGHT_NAMES, type Light } from '../world/light'
import type { stage as Stage } from '../world/stage'
import { SegmentedControl } from './SegmentedControl'
import { formatClock } from './WorkoutRow'
import { WorkoutStrip } from './WorkoutStrip'

const EMPTY = '--'
/** The controls step aside after this long without the mouse or a key, once the rider is riding. */
const QUIET_AFTER_MS = 4000

interface RideWorldProps {
  s: RideSnapshot
  /** The zone on screen (held, so it never flickers), or null when power is not live. */
  zone: number | null
  /** Power, cadence and speed are not live: gray. */
  dimLive: boolean
  /** Distance, time and the course are not live: gray. */
  dimRide: boolean
  /** The page tabs. */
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
  /** The world cannot be drawn here: the Ride tab goes back to Numbers. */
  onFailed: () => void
}

/** Where the ride is, in meters as the ride counts them. A free ride starts its road at 0. */
const rideM = (s: RideSnapshot): number => (s.course ? s.course.positionMi : s.distanceMi) * METERS_PER_MILE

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
  const [light, setLight] = useState<Light>(worldLight)
  const lightRef = useRef(light)
  const failedRef = useRef(p.onFailed)
  failedRef.current = p.onFailed
  const course: Course | null = s.course?.course ?? null
  const zoneRef = useRef(zone)
  zoneRef.current = zone

  // The 3D code is its own file, fetched the first time the world is shown.
  useEffect(() => {
    let off = false
    setReady(false)
    void import('../world/stage')
      .then(({ stage }) => {
        const host = hostRef.current
        if (off || !host) return
        stageRef.current = stage
        stage.show(host, course, rideM(ride.getSnapshot()), lightRef.current, {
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
  }, [course])

  // Straight from the ride, not from a render, so each reading is timed when it arrives.
  useEffect(
    () => {
      const stop = ride.subscribe(() => {
        const now = ride.getSnapshot()
        // Another course: the effect above is about to show it.
        if ((now.course?.course ?? null) !== course) return
        const still = now.phase !== 'riding' || now.paused || now.stale
        stageRef.current?.follow(rideM(now), still ? 0 : (now.cadenceRpm ?? 0))
        const z = zoneRef.current
        if (!still && z && hostRef.current)
          stageRef.current?.mark(rideM(now), now.powerW ?? 0, getComputedStyle(hostRef.current).getPropertyValue(`--ww-z${z}`).trim())
      })
      return () => void stop()
    },
    [course],
  )

  const onLight = (v: Light) => {
    lightRef.current = v
    setLight(v)
    setWorldLight(v)
    stageRef.current?.setLight(v)
  }

  // --- what is on screen ---

  const [bare, setBare] = useState(false)
  const [tray, setTray] = useState(false)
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
      else if (k === 'escape') setTray(false)
    }
    const onDown = (e: PointerEvent) => {
      if (!trayRef.current?.contains(e.target as Node)) setTray(false)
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
  const far = s.course ? `${s.course.positionMi.toFixed(1)} of ${(s.course.course.lengthM / METERS_PER_MILE).toFixed(1)} mi` : null

  return (
    <main className="ww-world" data-look={new URLSearchParams(location.search).get('look')} data-quiet={quiet || undefined} data-bare={bare || undefined}>
      <h1 className="sr-only">Ride</h1>
      <div ref={hostRef} className="absolute inset-0" role="img" aria-label={course ? `The road of ${course.name}` : 'A flat road through hills'} />
      <div aria-hidden className="ww-world-veil ww-world-veil-top" />
      <div aria-hidden className="ww-world-veil ww-world-veil-bottom" />
      <div className="ww-world-loading" data-done={ready || undefined} style={{ '--share': share } as CSSProperties}>
        <i />
        <span className="text-fg-muted">{course ? `Building ${course.name}` : 'Building the road'}</span>
      </div>

      <header className="ww-world-top z-2">
        <div className="ww-world-brand">
          <a href={href('home')} className="no-underline">
            <span className="ww-wordmark" role="img" aria-label="Rullo" />
          </a>
          <div className="ww-world-aside ww-world-nav">{p.nav}</div>
        </div>
        <div className="ww-world-timeline ww-world-panel">
          <span className={`ww-num ww-world-time ${rideDim ? 'text-fg-muted' : ''}`}>{elapsed(s.elapsedMs)}</span>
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
                headsUp={null}
                heightClass="ww-world-strip"
              />
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-3">
          <div className="flex flex-wrap items-center justify-end gap-3">{p.actions}</div>
          <div ref={trayRef} className="ww-world-aside relative flex gap-2">
            <RoundButton label={bare ? 'Show numbers (N)' : 'Hide numbers (N)'} pressed={bare} onClick={() => setBare(!bare)}>
              {bare ? <path d="M6 15l6-6 6 6" /> : <path d="M6 9l6 6 6-6" />}
            </RoundButton>
            <RoundButton label="Full screen (F)" onClick={toggleFullScreen}>
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </RoundButton>
            <RoundButton label="View settings" expanded={tray} onClick={() => setTray(!tray)}>
              <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
              <circle cx="16" cy="7" r="2" />
              <circle cx="8" cy="17" r="2" />
            </RoundButton>
            {tray && (
              <div className="ww-world-tray">
                <div className="flex flex-col items-start gap-2">
                  <span className="ww-label">Ride screen</span>
                  <SegmentedControl label="Ride screen" options={RIDE_VIEWS} value={'world'} onChange={p.onView} format={(v) => RIDE_VIEW_LABEL[v]} />
                </div>
                <div className="flex flex-col items-start gap-2">
                  <span className="ww-label">Light</span>
                  <SegmentedControl label="Light" options={LIGHT_NAMES} value={light} onChange={onLight} format={(v) => LIGHT_LABEL[v]} />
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
            <div className="flex items-center justify-between gap-4 rounded-lg border border-line bg-surface px-6 py-4">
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

      {s.course && s.phase === 'riding' && <Board s={s} live={s.course} />}
      {!bare && !p.messages && <div className="ww-world-control ww-world-aside">{p.control}</div>}

      <span id="ghost-tag" className="ww-world-tag" hidden />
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
          </div>
          <div className="ww-world-pair">
            <Metric label="Cadence" value={live(s) && s.cadenceRpm !== null ? String(s.cadenceRpm) : EMPTY} unit="rpm" dim={dimLive || s.cadenceRpm === null} />
            <Metric label="Speed" value={live(s) && s.speedMph !== null ? s.speedMph.toFixed(1) : EMPTY} unit="mph" dim={dimLive || s.speedMph === null} />
          </div>
        </div>
        <div className="ww-world-side" data-right>
          <div className="ww-world-pair">
            <Metric label="Heart rate" value={s.heartRate.bpm === null ? EMPTY : String(s.heartRate.bpm)} unit="bpm" dim={s.heartRate.stale || s.heartRate.bpm === null} />
            <Metric label="Grade" value={s.course ? s.course.gradePct.toFixed(1) : '0.0'} unit="%" dim={dimRide} />
          </div>
          <Aim s={s} />
        </div>
      </section>
      {bare && (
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
  size?: 'mid' | 'hero'
  dim?: boolean
  /** Instead of the text color (power, in its zone's color). */
  color?: string
  /** The line under a big number. */
  under?: ReactNode
  /** Beside the label (connect a heart rate sensor). */
  action?: ReactNode
}

/** One live number on the world. It updates in place, as on the Numbers screen. */
function Metric({ label, value, unit, size, dim, color, under, action }: MetricProps) {
  return (
    <div className="ww-world-metric" data-size={size}>
      <span className="ww-world-label flex flex-wrap items-center justify-center gap-x-3">
        {label}
        {action}
      </span>
      <span className={`ww-num ${dim ? 'text-fg-subtle' : 'text-fg'}`} style={color ? { color } : undefined}>
        {value}
        {unit && <span className="ww-unit">{unit}</span>}
      </span>
      {size && <span className="ww-world-label ww-world-under">{under}</span>}
    </div>
  )
}

export function AvgBest({ avg, best }: { avg: number; best: number }) {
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

/** What to hold: the workout's target, big enough to read from the saddle, and what comes after it. */
function Aim({ s }: { s: RideSnapshot }) {
  const w = s.workout?.started ? s.workout : null
  const target = w ? w.targetW : s.mode === 'erg' ? s.ergTargetW : null
  return (
    <div className="ww-world-hero">
      <span className="ww-world-label">
        <b className="font-semibold">{target === null ? 'Hill feel' : 'Target'}</b>
        {w && ` for ${formatClock(w.intervalLeftS)}`}
      </span>
      <span className="ww-num text-fg">
        {target ?? s.gradeFeelPct}
        <span className="ww-unit">{target === null ? '%' : 'W'}</span>
      </span>
    </div>
  )
}

/** The number at the right of Output: what the rider pushes against. The road's grade on a course, else the target or the resistance. */
export function LoadMetric({ s, dim }: { s: RideSnapshot; dim: boolean }) {
  const erg = s.mode === 'erg' && !s.ergUnsupported
  const target = erg ? (s.workout?.started ? s.workout.targetW : s.ergTargetW) : null
  if (s.course) {
    const g = s.course.gradePct
    const setting = target !== null ? ['Target', `${target} W`] : s.mode === 'grade' && !s.gradeUnsupported ? ['Hill feel', `${s.gradeFeelPct}%`] : ['Resistance', `${s.resistancePct}%`]
    return (
      <Metric
        size="mid"
        label="Grade"
        value={Math.abs(g) < 0.05 ? '0.0' : g.toFixed(1)}
        unit="%"
        dim={dim}
        under={
          <span>
            {setting[0]}
            <b>{setting[1]}</b>
          </span>
        }
      />
    )
  }
  if (target !== null) {
    const next = s.workout?.started ? s.workout.nextTargetW : null
    return (
      <Metric
        size="mid"
        label="Target"
        value={String(target)}
        unit="W"
        dim={dim}
        under={
          next === null ? (
            `${Math.round((target / s.profile.ftpW) * 100)}% FTP`
          ) : (
            <span>
              Next<b>{next} W</b>
            </span>
          )
        }
      />
    )
  }
  return <Metric size="mid" label="Resistance" value={String(s.resistancePct)} unit="%" dim={dim} />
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

function WorkoutNow({ live: w }: { live: WorkoutLive }) {
  const iv = w.intervals[w.index]
  const next = w.intervals[w.index + 1]
  return (
    <>
      <b className="font-semibold">{w.done ? 'Workout complete' : iv.label || `Interval ${w.index + 1}`}</b>
      {!w.done && next && ` · then ${next.label || `Interval ${w.index + 2}`}`}
    </>
  )
}

/** The workout in two lines: the interval and what is left of it, over a strip of every interval. */
export function WorkoutLine({ live: w, ftpW, dim, ended }: { live: WorkoutLive; ftpW: number; dim: boolean; ended: boolean }) {
  const iv = w.intervals[w.index]
  const next = w.intervals[w.index + 1]
  const headsUp = w.started && !w.done && !ended && !!next && next.durS >= INTERVAL_HEADS_UP_S && w.intervalLeftS <= INTERVAL_HEADS_UP_S ? w.index + 1 : null
  const test = w.rampTest
  return (
    <>
      <div className={`ww-world-label flex justify-between gap-4 ${dim && !ended ? 'text-fg-muted' : ''}`}>
        <span className="truncate">
          {w.done ? (
            <b className="font-semibold text-state-on">Workout complete</b>
          ) : (
            <>
              <b className="font-semibold">{iv.label || `Interval ${w.index + 1}`}</b> · {w.index + 1} of {w.intervals.length} · {w.targetW} W
            </>
          )}
        </span>
        <span className="whitespace-nowrap">
          {test?.ended && test.ftpW !== null ? (
            `FTP estimate ${test.ftpW} W`
          ) : w.done ? null : (
            <>
              <b className="font-semibold">{formatClock(w.intervalLeftS)}</b> left
            </>
          )}
        </span>
      </div>
      <WorkoutStrip
        intervals={w.intervals}
        ftpW={ftpW}
        totalS={w.totalS}
        elapsedS={w.elapsedS}
        intensityPct={w.intensityPct}
        frozen={dim}
        labels={false}
        details
        headsUp={headsUp}
        heightClass="ww-world-strip"
      />
    </>
  )
}

/** The rider's own past rides over this road, and how far ahead or behind they are here. Empty until there is one. */
function Board({ s, live: c }: { s: RideSnapshot; live: CourseLive }) {
  const [rides, setRides] = useState<PastRide[]>([])
  const { id } = c.course
  useEffect(() => {
    let off = false
    loadPastRides(id, c.startMi * METERS_PER_MILE, s.fake)
      .then((r) => !off && setRides(r))
      .catch((err) => console.error('Could not read your past rides:', err))
    return () => {
      off = true
    }
  }, [id, c.startMi, s.fake])

  // The gaps move when the rider does: the clock alone would make them tick between readings.
  const [seen, setSeen] = useState({ mi: c.positionMi, ms: s.elapsedMs })
  if (seen.mi !== c.positionMi) setSeen({ mi: c.positionMi, ms: s.elapsedMs })

  if (rides.length === 0) return null
  const rows = rides.map((r, i) => {
    const t = r.timeTo(seen.mi * METERS_PER_MILE)
    /** Seconds the past ride is ahead of this one. */
    return { r, i, gap: t === null ? null : Math.round((seen.ms - t) / 1000) }
  })
  const order = [...rows].sort((a, b) => (b.gap ?? -Infinity) - (a.gap ?? -Infinity))
  const mine = order.filter((x) => x.gap !== null && x.gap > 0).length
  const place = (i: number) => {
    const at = order.findIndex((x) => x.i === i)
    return at >= mine ? at + 1 : at
  }
  const slot = (n: number): CSSProperties => ({ transform: `translateY(${n * 100}%)` })
  return (
    <ul className="ww-world-board ww-world-panel" aria-label="Your past rides on this course" style={{ height: `calc(${rows.length + 1} * 5 * var(--u))` }}>
      {rows.map(({ r, i, gap }) => (
        <li key={r.id} style={slot(place(i))}>
          <span className="min-w-0">
            <b className="truncate">{new Date(r.startedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}</b>
            <span className="ww-world-label">
              {r.fastest && 'Fastest · '}
              {r.avgPowerW} W
            </span>
          </span>
          <span className="ww-num ww-world-gap">{gap === null ? 'Ended' : gap === 0 ? 'Level' : `${formatClock(Math.abs(gap))} ${gap > 0 ? 'ahead' : 'behind'}`}</span>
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
