/**
 * The Plan tab (`#/training`): the training plan as a mountain range. Nate
 * picked "The mountains" on Jan 2, 2027: every week is a ridge made of its real
 * workouts, and the summit behind them is race day. `#/training/setup` sets the
 * plan up or changes it, in one sentence. The rules are in docs/training-plan.md.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import '../styles/training.css'
import { useDaylight } from '../hooks/useDaylight'
import { usePlanOf, useSavedPlan } from '../hooks/usePlan'
import { goTrainingSetup, leaveTrainingSetup, useTrainingSetup } from '../hooks/useRoute'
import { useSync } from '../hooks/useAccount'
import { useToday } from '../hooks/useToday'
import { heroCover } from '../lib/covers'
import { loadFtpHistory } from '../lib/ftpHistory'
import { loadHistory, peekHistory, type RideSummary } from '../lib/history'
import { savePlan } from '../lib/planSetup'
import { hasSavedProfile } from '../lib/profile'
import { raceMiles, roadFor } from '../lib/raceMiles'
import * as recorder from '../lib/recorder'
import type { RideSnapshot } from '../lib/ride'
import { prefersLessMotion } from '../lib/rideView'
import { SeasonRange, seasonColors, type SeasonColors, type SeasonView } from '../lib/seasonRange'
import { addDays, dayKey } from '../lib/training'
import { countdown, dayOf, LONGEST, MAX_PLAN_DAYS, nextDay, planDayAt, startShare, type Plan, type PlanDay, type PlanGoal, type PlanSetup, type PlanWeek, whenIs } from '../lib/trainingPlan'
import { shortName } from './WorkoutCard'

const say = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString('en-US', o)
const weekday = (t: number) => say(t, { weekday: 'short' })
const longDate = (t: number) => say(t, { month: 'long', day: 'numeric' })
const PHASE = { base: 'Base', build: 'Build', specific: 'Race pace', taper: 'Taper' } as const
const phaseOf = (w: PlanWeek) => (w.phase === 'taper' ? PHASE.taper : w.easeIn ? 'Easing back in' : w.recovery ? 'Lighter week' : PHASE[w.phase])
const hours = (min: number) => `${(min / 60).toFixed(1)} hours`

interface TrainingPageProps {
  s: RideSnapshot
  /** Today's ride from the plan, to the Ride tab. */
  onRide: (day: PlanDay) => void
  /** To a ride that is on or waiting. */
  onBackToRide: () => void
  onOpen: (workoutId: string) => void
}

export default function TrainingPage(props: TrainingPageProps) {
  const setup = useSavedPlan()
  const editing = useTrainingSetup()
  const today = useToday()
  const { version } = useSync()
  const [rides, setRides] = useState<RideSummary[] | null>(peekHistory)
  const { phase } = props.s
  useEffect(() => {
    let live = true
    loadHistory()
      .then((all) => live && setRides(all))
      // The plan still shows, with nothing ticked off.
      .catch(() => live && setRides((was) => was ?? []))
    return () => {
      live = false
    }
  }, [phase, version])

  if (!setup || editing) return <Setup key={setup ? 'change' : 'new'} {...props} saved={setup} rides={rides} today={today} />
  return <Season {...props} setup={setup} rides={rides} today={today} />
}

/* ---- The mountains ---- */

interface RangeProps {
  s: RideSnapshot
  plan: Plan | null
  /** The week to stand at. The camera flies there. */
  at: number
  /** Set: the camera comes in from this far before it, once. */
  arrive?: number
  flag: ReactNode
  onSettled?: (view: SeasonView | null) => void
  children?: ReactNode
}

function Range({ s, plan, at, arrive = 0, flag, onSettled, children }: RangeProps) {
  const light = useDaylight()
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [picture, setPicture] = useState<HTMLImageElement | null>(null)
  const colors = useRef<SeasonColors | null>(null)
  const cam = useRef(at - (prefersLessMotion() ? 0 : arrive))
  const [view, setView] = useState<SeasonView | null>(null)
  const byId = useMemo(() => new Map(s.workouts.map((w) => [w.id, w])), [s.workouts])
  const range = useMemo(() => new SeasonRange((id) => byId.get(id)), [byId])

  useEffect(() => {
    const img = new Image()
    const { srcSet, sizes, src } = heroCover('start', light)
    img.sizes = sizes
    img.srcset = srcSet
    img.src = src
    let live = true
    img.decode().then(
      () => live && setPicture(img),
      // Without the picture the ridges stand on the plain sky.
      () => {},
    )
    return () => {
      live = false
    }
  }, [light])
  useLayoutEffect(() => {
    if (host.current) colors.current = seasonColors(host.current, light)
  }, [light])

  const weeks = plan?.weeks
  const draw = useCallback(() => {
    if (!canvas.current || !weeks || !colors.current) return null
    return range.draw(canvas.current, weeks, cam.current, picture, light, colors.current)
  }, [range, weeks, picture, light])

  // The camera moves only when a week is picked, and then stands still.
  useLayoutEffect(() => {
    let raf = 0
    let last = performance.now()
    const settle = () => {
      cam.current = at
      const v = draw()
      setView(v)
      onSettled?.(v)
    }
    if (prefersLessMotion() || Math.abs(at - cam.current) < 0.01) settle()
    else {
      setView((v) => (v ? { ...v, peaks: [], months: [] } : v))
      onSettled?.(null)
      const step = (now: number) => {
        const dt = Math.min(64, now - last)
        last = now
        cam.current += (at - cam.current) * (1 - Math.exp(-dt / 140))
        if (Math.abs(at - cam.current) < 0.006) return settle()
        draw()
        raf = requestAnimationFrame(step)
      }
      draw()
      raf = requestAnimationFrame(step)
    }
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, draw])

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const watch = new ResizeObserver(() => {
      if (Math.abs(at - cam.current) > 0.01) return
      const v = draw()
      setView(v)
      onSettled?.(v)
    })
    watch.observe(el)
    return () => watch.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, draw])

  return (
    <div ref={host} className="tp-range" data-light={light}>
      <canvas ref={canvas} aria-hidden />
      {view && view.summit[0] > 0 && (
        <div className="tp-flag" aria-hidden style={{ left: view.summit[0], top: view.summit[1] + 6 }}>
          <i />
          <span>{flag}</span>
        </div>
      )}
      {view?.months.map((m) => (
        <span key={m.t} className="tp-month" aria-hidden style={{ top: m.y, opacity: Math.min(1, m.near * 2.2) }}>
          {say(m.t, { month: 'short' })}
        </span>
      ))}
      {children}
    </div>
  )
}

const CHEVRON = { left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', tick: 'M5 12.5l4.5 4.5L19 7.5' }
const Icon = ({ d }: { d: string }) => (
  <svg className="tp-icon" viewBox="0 0 24 24" aria-hidden>
    <path d={d} />
  </svg>
)

function Season({ s, setup, rides, today, onRide, onBackToRide, onOpen }: TrainingPageProps & { setup: PlanSetup; rides: RideSummary[] | null; today: number }) {
  const plan = usePlanOf(setup, s.workouts, rides, today)
  const now = plan ? planDayAt(plan, today) : null
  const over = !!plan && today > plan.end
  const current = now?.week.index ?? (over && plan ? plan.weeks.length - 1 : 0)
  const [picked, setPicked] = useState<number | null>(null)
  const at = plan ? Math.max(0, Math.min(plan.weeks.length - 1, picked ?? current)) : 0
  const [view, setView] = useState<SeasonView | null>(null)
  const names = useMemo(() => new Map(s.workouts.map((w) => [w.id, shortName(w.name)])), [s.workouts])

  const road = s.courses.find((c) => c.id === setup.courseId) ?? null
  const [lastM, setLastM] = useState<number | null>(null)
  useEffect(() => {
    if (!setup.courseId) return
    let live = true
    recorder.lastPositionOn(setup.courseId).then(
      (m) => live && setLastM(m),
      () => {},
    )
    return () => {
      live = false
    }
  }, [setup.courseId, rides])
  const miles = useMemo(() => (plan && road ? raceMiles(plan, road, lastM, s.profile, today) : null), [plan, road, lastM, s.profile, today])
  const milesOf = (d: PlanDay) => {
    const m = miles?.get(d.key)
    return m ? `race miles ${m[0]} to ${m[1]}` : ''
  }

  const go = (by: number) => plan && setPicked(Math.max(0, Math.min(plan.weeks.length - 1, at + by)))
  const goRef = useRef(go)
  goRef.current = go

  // A wheel or a drag over the mountains walks through the weeks.
  const main = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = main.current
    if (!el) return
    let turned = 0
    let stepped = 0
    const wheel = (e: WheelEvent) => {
      // A short window scrolls as any page does.
      if (e.ctrlKey || document.documentElement.scrollHeight > window.innerHeight + 2) return
      e.preventDefault()
      if (Math.sign(e.deltaY) !== Math.sign(turned)) turned = 0
      turned += e.deltaY
      if (Math.abs(turned) < 50 || e.timeStamp - stepped < 90) return
      stepped = e.timeStamp
      goRef.current(Math.sign(turned))
      turned = 0
    }
    let from: number | null = null
    const down = (e: PointerEvent) => {
      from = (e.target as Element).closest('button, a') ? null : e.clientX
    }
    const moved = (e: PointerEvent) => {
      if (from === null || Math.abs(e.clientX - from) < 44) return
      goRef.current(e.clientX < from ? 1 : -1)
      from = e.clientX
    }
    const up = () => {
      from = null
    }
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest?.('input, select, textarea, [role=dialog]')) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') goRef.current(1)
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') goRef.current(-1)
      else return
      e.preventDefault()
    }
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', moved)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('keydown', key)
    return () => {
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', moved)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('keydown', key)
    }
  }, [])

  const week = plan?.weeks[at]
  const day = now?.day ?? null
  const here = at === current
  const busy = s.phase === 'riding' || s.resuming || !!s.recovery
  const nameOf = (d: PlanDay) => (d.kind === 'race' ? setup.name || 'Race day' : d.kind === 'test' ? 'FTP test' : (names.get(d.workoutId ?? '') ?? 'Ride'))
  const next = plan && nextDay(plan, today)
  const nextWords = next ? `Next: ${nameOf(next)}, ${whenIs(next, today)}` : ''

  let title = ''
  let line = ''
  let primary: { label: string; go: () => void } | null = null
  if (week && !here) {
    title = `Week ${at + 1}`
    line = `${phaseOf(week)} · ${hours(week.minutes)}`
    primary = { label: 'Back to today', go: () => setPicked(null) }
  } else if (busy) {
    title = s.phase === 'riding' ? 'Riding now' : 'Unfinished ride'
    primary = { label: 'Back to your ride', go: onBackToRide }
  } else if (over) {
    title = 'Arrivato.'
    line = `${setup.race ? 'Race day' : 'The test'} was ${longDate(plan.end)}.`
    primary = { label: 'Make the next plan', go: goTrainingSetup }
  } else if (day?.kind === 'race') {
    title = 'Race day'
    line = 'The work is done. Go and ride it.'
  } else if (day?.done) {
    title = 'Done for today'
    line = nextWords
  } else if (day && day.workoutId && !day.movedTo) {
    title = nameOf(day)
    line = ['Today', `${day.minutes} min`, milesOf(day)].filter(Boolean).join(' · ')
    primary = { label: 'Ride', go: () => onRide(day) }
  } else if (day) {
    title = 'Rest day'
    line = nextWords
  }

  return (
    <main aria-label="Your training plan">
      <div ref={main} className="pg-page tp">
      <Range
        s={s}
        plan={plan}
        at={at}
        arrive={0.9}
        onSettled={setView}
        flag={
          <>
            {setup.name || (setup.race ? 'Race day' : 'FTP test')}
            {plan && <small>{longDate(plan.end)}</small>}
          </>
        }
      />
      <div className="tp-head">
        <h1>{plan ? countdown(plan, today) : 'Your plan'}</h1>
        <p>{setup.race ? 'Every ridge is a week. The summit is race day.' : 'Every ridge is a week. The summit is your new FTP.'}</p>
      </div>

      {week && (
        <>
          <ol className="tp-days" aria-label={`Week ${at + 1}`} data-still={view ? '' : undefined}>
            {week.days.map((d, k) => {
              const peak = view?.peaks[k]
              const isToday = d.start === today
              const inner = (
                <>
                  <small>{isToday ? 'Today' : weekday(d.start)}</small>
                  {d.kind === 'rest' ? (
                    <span>{d.start > plan.end || d.key < setup.start ? '' : 'Rest'}</span>
                  ) : (
                    <>
                      <b>{nameOf(d)}</b>
                      <span>
                        {d.movedTo ? (
                          `Moved to ${weekday(dayOf(d.movedTo))}`
                        ) : d.done ? (
                          <>
                            <Icon d={CHEVRON.tick} /> Done
                          </>
                        ) : d.kind === 'race' ? (
                          'Race day'
                        ) : (
                          `${d.minutes} min`
                        )}
                        {d.missed && !d.movedTo && ', missed'}
                      </span>
                    </>
                  )}
                </>
              )
              return (
                <li key={d.key} data-kind={d.kind} data-today={isToday || undefined} data-gone={d.movedTo || d.missed ? '' : undefined} style={peak && { left: peak.x, top: peak.foot + 14 }}>
                  {d.workoutId ? (
                    <button type="button" onClick={() => onOpen(d.workoutId as string)}>
                      {inner}
                    </button>
                  ) : (
                    <div>{inner}</div>
                  )}
                </li>
              )
            })}
          </ol>
          {view?.peaks.map((p) => p.day.start === today && <i key="dot" className="tp-dot" aria-hidden style={{ left: p.top[0], top: p.top[1] - 14 }} />)}
          <div className="tp-foot">
            {primary && (
              <button type="button" className="pg-cta" onClick={primary.go}>
                {primary.label}
              </button>
            )}
            <div className="tp-now">
              <h2>{title}</h2>
              <p>{line}</p>
            </div>
            <div className="tp-walk">
              <button type="button" className="tp-step" aria-label="Week before" disabled={at === 0} onClick={() => go(-1)}>
                <Icon d={CHEVRON.left} />
              </button>
              <p aria-live="polite">
                <b>
                  Week {at + 1} of {plan.weeks.length}
                </b>
                <small>{here ? `${phaseOf(week)} · ${hours(week.minutes)}` : `${say(week.start, { month: 'short', day: 'numeric' })} to ${say(addDays(week.start, 6), { month: 'short', day: 'numeric' })}`}</small>
              </p>
              <button type="button" className="tp-step" aria-label="Week after" disabled={at === plan.weeks.length - 1} onClick={() => go(1)}>
                <Icon d={CHEVRON.right} />
              </button>
              {!over && (
                <button type="button" className="tp-pill" onClick={goTrainingSetup}>
                  Change plan
                </button>
              )}
            </div>
          </div>
        </>
      )}
      </div>
    </main>
  )
}

/* ---- Setting it up: the sentence ---- */

const GOALS: { id: PlanGoal; label: string; more: string }[] = [
  { id: 'long', label: 'a long race', more: 'a long race: a full triathlon, a gran fondo, 100 miles' },
  { id: 'half', label: 'a half distance race', more: 'a half distance race: about 2 to 3 hours on the bike' },
  { id: 'short', label: 'a short, hard race', more: 'a short, hard race: a crit, a hill climb, a sprint' },
  { id: 'fit', label: 'fitness, with no race', more: 'fitness, with no race: 8 weeks that end in a test' },
]
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MINUTES = [0, 30, 45, 60, 90, 120, 150, 180, 240]
const FIRST_MINUTES = [0, 45, 0, 60, 0, 90, 45]
const FIRST_WEEKS = 12

interface Draft {
  goal: PlanGoal
  name: string
  race: string
  minutes: number[]
  courseId: string | null
  /** The road was picked by hand: a name no longer changes it. */
  ownRoad: boolean
}

function Setup({ s, saved, rides, today, onBackToRide }: TrainingPageProps & { saved: PlanSetup | null; rides: RideSummary[] | null; today: number }) {
  const todayKey = dayKey(today)
  /** A plan that is over is not changed: the next one starts today. */
  const [running] = useState(() => (saved && (saved.race === null ? addDays(dayOf(saved.start), 55) : dayOf(saved.race)) >= today ? saved : null))
  const [d, setDraft] = useState<Draft>(() => ({
    goal: saved?.goal ?? 'long',
    name: running?.name ?? '',
    race: running?.race ?? dayKey(addDays(today, FIRST_WEEKS * 7)),
    minutes: saved?.free[saved.free.length - 1].minutes ?? FIRST_MINUTES,
    courseId: running?.courseId ?? null,
    ownRoad: !!running,
  }))
  const set = (p: Partial<Draft>) => setDraft((was) => ({ ...was, ...p }))
  const fit = d.goal === 'fit'

  const setup = useMemo((): PlanSetup => {
    const same = running && JSON.stringify(running.free[running.free.length - 1].minutes) === JSON.stringify(d.minutes)
    // Race day moved out of reach of the old start: the plan starts again.
    const keep = running && (fit || dayOf(d.race) <= addDays(dayOf(running.start), MAX_PLAN_DAYS)) ? running : null
    const ftp = loadFtpHistory()
    return {
      v: 1,
      goal: d.goal,
      name: fit ? '' : d.name.trim().slice(0, 60),
      start: keep?.start ?? todayKey,
      race: fit ? null : d.race,
      courseId: fit ? null : d.courseId,
      // Days gone by keep the days they were planned with.
      free: !keep ? [{ from: todayKey, minutes: d.minutes }] : same ? keep.free : [...keep.free.filter((f) => f.from < todayKey), { from: todayKey, minutes: d.minutes }],
      startShare: keep?.startShare ?? startShare(rides ?? [], d.minutes, today),
      testFirst: keep?.testFirst ?? (ftp.length > 0 ? ftp[ftp.length - 1].source === 'guess' : !hasSavedProfile()),
    }
  }, [d, fit, running, rides, today, todayKey])
  const plan = usePlanOf(setup, s.workouts, rides, today)
  const ahead = plan?.weeks.filter((w) => w.days[6].start >= today) ?? []
  const now = plan && ahead.length > 0 ? ahead[0].index : 0
  const last = plan ? plan.weeks.length - 1 : 0

  const [note, setNote] = useState<string | null>(null)
  const [dropping, setDropping] = useState(false)
  useEffect(() => {
    if (!dropping) return
    const t = setTimeout(() => setDropping(false), 3000)
    return () => clearTimeout(t)
  }, [dropping])

  const onName = (name: string) => set({ name, ...(d.ownRoad ? {} : { courseId: roadFor(name, s.courses) }) })
  const road = s.courses.find((c) => c.id === d.courseId) ?? null
  const save = () => {
    if (!savePlan(setup)) return setNote('Could not save the plan. Check that site data is allowed.')
    leaveTrainingSetup()
  }
  const most = Math.max(0, ...ahead.map((w) => w.minutes))

  return (
    <main aria-label={running ? 'Change your training plan' : 'Make a training plan'}>
      <div className="pg-page tp tp-setup">
      <Range
        s={s}
        plan={plan}
        // The first week is often cut short: the whole one after it stands in front.
        at={Math.min(last, now + 1)}
        flag={
          <>
            {fit ? 'FTP test' : d.name || 'Race day'}
            {plan && <small>{longDate(plan.end)}</small>}
          </>
        }
      />
      <h1 className="tp-say">
        I&rsquo;m training for{' '}
        <label className="tp-word">
          <span aria-hidden>{GOALS.find((g) => g.id === d.goal)?.label}</span>
          <select aria-label="What you are training for" value={d.goal} onChange={(e) => set({ goal: e.target.value as PlanGoal })}>
            {GOALS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.more}
              </option>
            ))}
          </select>
        </label>
        {!fit && (
          <>
            , <span className="tp-name" data-name={d.name || 'its name'}>
              <input aria-label="Name of the race" placeholder="its name" maxLength={60} size={1} value={d.name} onChange={(e) => onName(e.target.value)} />
            </span>
            , on{' '}
            <label className="tp-word">
              <span aria-hidden>{longDate(dayOf(d.race))}</span>
              <input
                type="date"
                aria-label="Race day"
                value={d.race}
                min={dayKey(addDays(today, 1))}
                max={dayKey(addDays(today, MAX_PLAN_DAYS))}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker()
                  } catch {
                    // An older browser opens its own way.
                  }
                }}
                onChange={(e) => {
                  const v = e.target.value
                  if (v > todayKey && v <= dayKey(addDays(today, MAX_PLAN_DAYS))) set({ race: v })
                }}
              />
            </label>
            . Long rides go on{' '}
            <label className="tp-word">
              <span aria-hidden>{road ? road.name : 'any road'}</span>
              <select aria-label="The race's road, for the long rides" value={road?.id ?? ''} onChange={(e) => set({ courseId: e.target.value || null, ownRoad: true })}>
                <option value="">any road</option>
                {s.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        .
      </h1>
      <div className="tp-foot">
        <div className="tp-free">
          <p>Days you can ride. Press one to change its time.</p>
          <div>
            {DAYS.map((name, i) => (
              <button
                key={name}
                type="button"
                data-on={d.minutes[i] > 0 || undefined}
                aria-label={`${name}, ${d.minutes[i] > 0 ? `${d.minutes[i]} minutes` : 'off'}`}
                onClick={() => {
                  const up = MINUTES.find((m) => m > d.minutes[i] && m <= LONGEST[d.goal]) ?? 0
                  const minutes = d.minutes.map((m, k) => (k === i ? up : m))
                  // A plan needs one day at least.
                  if (minutes.some((m) => m > 0)) set({ minutes })
                  else set({ minutes: d.minutes.map((m, k) => (k === i ? MINUTES[1] : m)) })
                }}
              >
                {name}
                <small>{d.minutes[i] > 0 ? `${d.minutes[i]} min` : 'Off'}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="tp-walk">
          {saved && (
            <button
              type="button"
              className="tp-pill"
              onClick={() => {
                if (!dropping) return setDropping(true)
                savePlan(null)
                setDropping(false)
              }}
            >
              {dropping ? 'Confirm remove' : 'Remove plan'}
            </button>
          )}
          <p className="tp-sum" aria-live="polite">
            {note ?? (
              <>
                {ahead.length} {ahead.length === 1 ? 'week' : 'weeks'}
                <br />
                up to {hours(most)} a week
              </>
            )}
          </p>
          {s.phase === 'riding' ? (
            <button type="button" className="pg-cta" onClick={onBackToRide}>
              Back to your ride
            </button>
          ) : (
            <button type="button" className="pg-cta" disabled={!plan} onClick={save}>
              {running ? 'Save' : 'Start the plan'}
            </button>
          )}
        </div>
      </div>
      </div>
    </main>
  )
}
