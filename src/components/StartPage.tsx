/**
 * Setting up a ride, one decision at a time (`#/start`). Nate picked "The ride
 * builds itself" on Dec 28, 2026: the road stands on the page as a 3D model,
 * the workout is laid along it, and each choice changes it. A new rider first
 * says who they are and connects the trainer. docs/ride-setup.md has the rules.
 *
 * The picks are the Workout tab's own (`staged`). Nothing reaches the ride
 * until the last step.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { INTENSITY_MAX_PCT, INTENSITY_MIN_PCT } from '../config'
import { useDaylight } from '../hooks/useDaylight'
import { ride } from '../hooks/useRide'
import { replaceTo } from '../lib/nav'
import { goStart, href, useStartStep, type StartStep } from '../hooks/useRoute'
import { useRiderLook } from '../hooks/useRiderLook'
import { useTogether } from '../hooks/useTogether'
import type { Course } from '../lib/course'
import { heroCover } from '../lib/covers'
import { loadHistory, peekHistory, type RideSummary } from '../lib/history'
import { LB_TO_KG, METERS_PER_MILE } from '../lib/physics'
import { hasSavedProfile, PROFILE_LIMITS, riderParams } from '../lib/profile'
import { hasPortrait, photoOf, saveLook, savedLook, type Outfit } from '../lib/riderLook'
import { finding, previewRide, type Preview } from '../lib/ridePreview'
import type { RideSnapshot, WorkoutOption } from '../lib/ride'
import { ghostsOn, prefersLessMotion, setGhostsOn } from '../lib/rideView'
import { remoteAvailable } from '../lib/remote'
import { playCue, setSoundsOn, soundsOn } from '../lib/sound'
import { sync } from '../lib/sync'
import { together } from '../lib/together'
import { inviteLink, planOf } from '../lib/togetherRide'
import { targetPct, zoneAt, type Interval } from '../lib/workout'
import { LENGTHS, lengthOf, type LengthId } from '../lib/workoutLength'
import type { Table } from '../world/table'
import { CardProfile } from './CardProfile'
import { PhonePanel } from './PhoneRemote'
import { RiderOnRoad } from './RiderOnRoad'
import { JerseyPicker, PicturePicker } from './RiderPickers'
import { beforeStart, useCopy, type MyName } from './Together'
import { levelOf, minutes, shortName } from './WorkoutCard'

const SETUP: readonly StartStep[] = ['name', 'weight', 'ftp', 'trainer']
const FIRST_ROAD = 'test-hills'
const FIRST_WORKOUT = 'quick-15-zone-2-spin'
/** Watts per kg an hour at each level: rough middles, to start on. A ramp test or a hard ride sets it right. */
const LEVELS = [
  { id: 'new', label: 'New to this', wPerKg: 1.6 },
  { id: 'some', label: 'I ride a bit', wPerKg: 2.3 },
  { id: 'lots', label: 'I train', wPerKg: 3.1 },
] as const
type Level = (typeof LEVELS)[number]['id'] | 'known'
const EFFORT_STEP = 5
/** Pedaling, not a nudge of the crank. */
const PEDALING_W = 25
/** This share of FTP and the whole road is lit. */
const FULL_LIGHT = 0.6
const RIDE_WORD: Partial<Record<StartStep, string>> = { road: 'Road', workout: 'Workout', riders: 'Riders', settings: 'Settings' }

/** Between steps: kept outside the page, so a look at another page and back loses nothing. */
const kept = { fresh: false, named: false, name: '', far: 0, lb: null as number | null, level: null as Level | null, ftpText: '', effortPct: 100, last: null as RideSummary | null }

interface StartPageProps {
  s: RideSnapshot
  me: MyName
  /** Name the rider. False when another rider here has the name. */
  onName: (name: string) => boolean
  /** To the bike, with the picks and the effort. */
  onRide: (effortPct: number) => void
  onLeave: () => void
  /** A ride is on or waiting: there is nothing to set up. */
  onBusy: () => void
}

export function StartPage({ s, me, onName, onRide, onLeave, onBusy }: StartPageProps) {
  const step = useStartStep()
  const t = useTogether()
  const light = useDaylight()
  const { look } = useRiderLook()
  const appRef = useRef<HTMLElement>(null)

  // --- where to begin ---

  const busy = !s.canChooseCourse || !!s.recovery || s.resuming || (beforeStart(t) && !t.host)
  const busyRef = useRef(onBusy)
  busyRef.current = onBusy
  useEffect(() => {
    if (busy) busyRef.current()
  }, [busy])

  const stagedRef = useRef({ course: undefined as string | undefined, workout: undefined as string | undefined })
  stagedRef.current = { course: s.staged.course?.course.id, workout: s.staged.workout?.id }
  const listed = s.coursesLoaded && s.workoutsLoaded
  useEffect(() => {
    if (step !== null || busy) return
    if (!hasSavedProfile()) {
      // A name given at sign-up is not asked for again: the first step is then only the jersey and the picture.
      Object.assign(kept, { fresh: true, named: me.asked, name: '', far: 0, lb: null, level: null, ftpText: '', effortPct: 100, last: null })
      return goStart('name', true)
    }
    if (!listed) return
    let off = false
    Object.assign(kept, { fresh: false, far: 3, effortPct: 100, last: null })
    const pick = (rides: RideSummary[]) => {
      if (off) return
      const last = rides[0]
      const known = last && (!last.workoutId || s.workouts.some((w) => w.id === last.workoutId)) && (!last.courseId || s.courses.some((c) => c.id === last.courseId))
      if (!known) return goStart('road', true)
      kept.last = last
      goStart('again', true)
    }
    const seen = peekHistory()
    // An empty list may be an old one: read again before calling this a first ride.
    if (seen?.length) pick(seen)
    else loadHistory().then(pick, () => pick([]))
    return () => {
      off = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, busy, listed])
  // The last ride again: its road and workout go back on, whatever was picked since.
  useEffect(() => {
    if (step !== 'again' || busy || !listed) return
    if (!kept.last) return replaceTo('#/start')
    if (stagedRef.current.course !== kept.last.courseId) void ride.stageCourse(kept.last.courseId ?? null)
    if (stagedRef.current.workout !== kept.last.workoutId) ride.stageWorkout(kept.last.workoutId ?? null)
  }, [step, busy, listed])
  // A setup step opened by its address, or after a reload: this is a new rider's setup.
  if (step && SETUP.includes(step)) kept.fresh = true
  const { fresh } = kept

  const steps: StartStep[] = ['road', 'workout', ...(together.available() ? (['riders'] as const) : []), 'settings']
  const order: StartStep[] = fresh ? [...SETUP, ...steps] : kept.last ? ['again', ...steps] : steps
  const at = step ? order.indexOf(step) : -1
  if (step) kept.far = fresh ? Math.max(kept.far, steps.indexOf(step)) : steps.length

  // --- the picks ---

  const road = s.staged.course
  const course: Course | null = road?.course ?? null
  const workout = s.staged.workout
  const [effortPct, setEffortPct] = useState(kept.effortPct)
  kept.effortPct = effortPct
  const firstPicks = () => {
    if (!fresh || road || workout) return
    if (s.courses.some((c) => c.id === FIRST_ROAD)) void ride.stageCourse(FIRST_ROAD)
    if (s.workouts.some((w) => w.id === FIRST_WORKOUT)) ride.stageWorkout(FIRST_WORKOUT)
  }
  // Rides together are for two: a ramp test lasts as long as one rider does, and an imported road is on one computer.
  const plan = workout?.rampTest ? null : planOf(workout?.id ?? null)
  const planKey = plan && JSON.stringify(plan)
  useEffect(() => {
    const now = together.getSnapshot()
    if (!planKey || !now.host || !beforeStart(now) || JSON.stringify(now.plan) === planKey) return
    together.setPlan(JSON.parse(planKey))
  }, [planKey, t.host, t.status])

  const onSetup = !step || SETUP.includes(step)
  const effort = workout && !workout.rampTest ? effortPct : 100
  const { ftpW } = s.profile
  const rider = useMemo(() => riderParams(s.profile), [s.profile])
  /** The road step shows the road alone the first time: the workout has not been picked. */
  const bare = step === 'road' && kept.far < 1
  const startMi = bare ? 0 : (road?.startMi ?? 0)
  const intervals = bare ? null : (workout?.intervals ?? null)
  const preview = useMemo(
    () => (onSetup ? null : previewRide({ course, intervals, startMi, effortPct: effort, ftpW, rider })),
    [onSetup, course, intervals, startMi, effort, ftpW, rider],
  )

  // --- the model ---

  const [flat, setFlat] = useState(false)
  const [falling, setFalling] = useState(false)
  const here = !!t.friend && !t.lost && t.host
  const tableRef = useRef<Table | null>(null)
  const share = preview && course ? preview.miles / (preview.lengthM / METERS_PER_MILE) : 0
  const from = preview ? preview.startM / preview.lengthM : 0
  const table = preview && {
    course,
    preview,
    ftpW,
    // A short ride on a long road: the stretch it covers, with a little either side.
    window: (step === 'road' || share > 0.45 || from + share > 1 ? [0, 1] : [Math.max(0, from - share * 0.06), Math.min(1, from + share * 1.12)]) as [number, number],
    key: [course?.id, bare ? '-' : workout?.id, effort, startMi, ftpW, s.profile.riderLb].join(),
  }

  const finish = () => {
    const done = () => {
      Object.assign(kept, { fresh: false, last: null, effortPct: 100 })
      onRide(effort)
    }
    if (tableRef.current && !flat) {
      setFalling(true)
      tableRef.current.drop(done)
    } else done()
  }
  const next = () => {
    if (step === 'trainer') firstPicks()
    const to = order[at + 1]
    if (to) goStart(to)
    else finish()
  }
  // The step before is most often the screen before too: this and the browser's Back are then the same.
  const back = at > 0 ? () => goStart(order[at - 1], true) : null

  useEffect(() => {
    appRef.current?.querySelector('.st-list [aria-checked=true]')?.scrollIntoView({ block: 'nearest' })
  }, [step])

  const [taken, setTaken] = useState(false)

  if (busy || !step || (step === 'again' && !kept.last)) return <main ref={appRef} className="st-app" />

  const go = (word = 'Next', off = false) => (
    <div className="st-go">
      {SETUP.includes(step) && <Dashes of={order.length} at={at} />}
      {back && (
        <button type="button" className="pg-ghost" onClick={back}>
          Back
        </button>
      )}
      <button type="submit" className="pg-cta" disabled={off}>
        {word}
      </button>
    </div>
  )

  const view: Record<StartStep, () => ReactNode> = {
    name: () => <NameStep start={me.asked ? me.name : ''} known={kept.named ? me.name : null} taken={taken} onType={() => setTaken(false)} go={go} />,
    weight: () => <WeightStep start={s.profile.riderLb} go={go} />,
    ftp: () => <FtpStep start={s.profile.riderLb} go={go} />,
    trainer: () => <TrainerStep s={s} go={go} onSkip={next} back={back} dashes={<Dashes of={order.length} at={at} />} />,
    again: () => (
      <>
        <h1>Same again?</h1>
        <p className="st-lede">
          <b>{workout ? shortName(workout.name) : 'A free ride'}</b> on <b>{course?.name ?? 'the flat road'}</b>, your last ride.
          {startMi > 0 && ` From mile ${startMi.toFixed(1)}, where you stopped.`}
        </p>
        <div className="st-go">
          <button type="button" className="pg-cta" onClick={finish}>
            Ride it
          </button>
          <button type="submit" className="pg-ghost">
            Pick a new ride
          </button>
        </div>
      </>
    ),
    road: () => <RoadStep s={s} go={go} />,
    workout: () => <WorkoutStep s={s} fresh={fresh} go={go} />,
    riders: () => <RidersStep s={s} me={me} hasPlan={!!plan} go={go} />,
    settings: () => <SettingsStep s={s} withFriend={t.host && beforeStart(t)} effortPct={effortPct} onEffort={setEffortPct} go={go} />,
  }

  const submit = () => {
    if (step === 'ftp') {
      const lb = kept.lb ?? s.profile.riderLb
      const w = ftpOf(kept.level, lb)
      if (w === null) return
      ride.setProfile({ riderLb: lb, ftpW: w }, kept.level === 'known' ? 'typed' : 'guess')
    }
    if (step === 'name') {
      const name = kept.name.trim()
      if (!name) return
      if (name !== me.name && !onName(name)) return setTaken(true)
      sync.request()
    }
    next()
  }

  return (
    <main ref={appRef} className="st-app" data-light={light} data-model={(!onSetup && !flat) || undefined} data-falling={falling || undefined}>
      {(onSetup || flat) && (step === 'name' ? <RiderOnRoad outfit={look} light={light} /> : <Backdrop s={s} light={light} waking={step === 'trainer'} />)}
      {table && !flat && (
        <Model
          ride={table}
          light={light}
          friend={here}
          tableRef={tableRef}
          onFailed={() => setFlat(true)}
        />
      )}
      <div className="st-veil" aria-hidden />

      <header className="st-top">
        <span className="ww-wordmark" role="img" aria-label="Rullo" />
        {!onSetup && (
          <nav className="st-trail" aria-label="Your ride so far">
            {steps.map((x, i) => {
              const seen = i <= kept.far
              const said: Partial<Record<StartStep, string>> = {
                road: course?.name ?? 'Flat road',
                workout: workout ? shortName(workout.name) : 'Just ride',
                riders: !t.host || t.status === 'off' ? 'On my own' : t.friend ? `With ${t.friend.name}` : 'With a friend',
              }
              return (
                <button key={x} type="button" aria-current={x === step ? 'step' : undefined} disabled={!seen} onClick={() => goStart(x)}>
                  {(seen && said[x]) || RIDE_WORD[x]}
                </button>
              )
            })}
          </nav>
        )}
        <button type="button" className="pg-ghost st-small" onClick={onLeave}>
          {SETUP.includes(step) ? 'Look around first' : fresh ? 'Finish later' : 'Leave'}
        </button>
      </header>

      <form
        key={step}
        className="st-panel"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {view[step]()}
      </form>

      {preview && <Side preview={preview} course={course} workout={bare ? null : workout} bare={bare} />}
      {preview && <Foot preview={preview} ftpW={ftpW} tableRef={tableRef} live={!flat} />}
    </main>
  )
}

function Dashes({ of, at }: { of: number; at: number }) {
  return (
    <span className="st-dashes" role="img" aria-label={`Step ${at + 1} of ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} data-on={i <= at || undefined} />
      ))}
    </span>
  )
}

/** Arrow keys move along a row of choices, and pick, as in any set of radio buttons. */
function onArrows(e: ReactKeyboardEvent<HTMLElement>) {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!by) return
  e.preventDefault()
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')]
  const to = all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]
  to?.focus()
  to?.click()
}

function Choice({ on, first, className, onPick, children }: { on: boolean; /** Reached with Tab when nothing in the group is picked. */ first?: boolean; className?: string; onPick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} tabIndex={on || first ? 0 : -1} className={className} onClick={onPick}>
      {children}
    </button>
  )
}

type Go = (word?: string, off?: boolean) => ReactNode

// --- a new rider ---

/** Kept as it is picked, so nothing here waits for Next. Reads what is saved now: a photo arrives a moment after it is picked. */
function wear(change: Partial<Outfit>, photo?: string): boolean {
  const was = savedLook()
  if (saveLook({ ...was.look, ...change }, photo ?? was.photo)) return true
  saveLook(was.look, was.photo)
  return false
}

function NameStep({ start, known, taken, onType, go }: { start: string; /** Their name from signing up: not asked again. */ known: string | null; taken: boolean; onType: () => void; go: Go }) {
  const [name, setName] = useState(kept.name || start)
  kept.name = known ?? name
  const { look, photo } = useRiderLook()
  const [full, setFull] = useState(false)
  const pick = (o: Outfit) => setFull(!wear({ kit: o.kit, pic: o.pic }))
  return (
    <>
      <h1 className="st-who">{known === null ? "Who's riding?" : `Ciao, ${known}.`}</h1>
      {known === null && <div className="st-field">
        <label htmlFor="st-name">Name</label>
        <input
          id="st-name"
          value={name}
          placeholder="Your first name"
          maxLength={20}
          autoComplete="given-name"
          autoFocus
          onChange={(e) => {
            onType()
            setName(e.target.value)
          }}
        />
        {taken && <p role="alert">Another rider here has that name.</p>}
      </div>}
      <div className="st-look">
        <JerseyPicker value={look} onChange={pick} />
        <PicturePicker value={look} onChange={pick} photo={photoOf({ look, photo })} portrait={hasPortrait(look) ? photo : null} onPhoto={(url) => setFull(!wear({ pic: 'photo' }, url))} />
        {full && <p role="alert">This browser has no room to keep that.</p>}
      </div>
      {go('Next', !kept.name.trim())}
    </>
  )
}

function WeightStep({ start, go }: { start: number; go: Go }) {
  const [lb, setLb] = useState(kept.lb ?? start)
  kept.lb = lb
  const [lo, hi] = PROFILE_LIMITS.riderLb
  return (
    <>
      <h1>What do you weigh?</h1>
      <p className="st-lede">It sets how fast you climb. Nobody you ride with sees it.</p>
      <div className="st-big">
        {lb}
        <small>lb</small>
      </div>
      <input type="range" aria-label="Weight in pounds" min={lo} max={hi} value={lb} style={{ '--at': `${((lb - lo) / (hi - lo)) * 100}%` } as CSSProperties} onChange={(e) => setLb(Number(e.target.value))} />
      {go()}
    </>
  )
}

const guessW = (lb: number, wPerKg: number) => Math.max(PROFILE_LIMITS.ftpW[0], Math.round((lb * LB_TO_KG * wPerKg) / 5) * 5)
/** The FTP picked, or null while there is none to use. */
function ftpOf(level: Level | null, lb: number): number | null {
  if (level === null) return null
  if (level !== 'known') return guessW(lb, LEVELS.find((l) => l.id === level)?.wPerKg ?? 2)
  const w = Math.round(Number(kept.ftpText))
  return w >= PROFILE_LIMITS.ftpW[0] && w <= PROFILE_LIMITS.ftpW[1] ? w : null
}

function FtpStep({ start, go }: { start: number; go: Go }) {
  const lb = kept.lb ?? start
  const [level, setLevel] = useState(kept.level)
  const [text, setText] = useState(kept.ftpText)
  kept.level = level
  kept.ftpText = text
  return (
    <>
      <h1>How strong are you?</h1>
      <p className="st-lede">Every workout is sized to this. Pick the closest. You can change it any time.</p>
      <div className="st-cards" role="radiogroup" aria-label="How strong" onKeyDown={onArrows}>
        {LEVELS.map((l, i) => (
          <Choice key={l.id} on={level === l.id} first={level === null && i === 0} onPick={() => setLevel(l.id)}>
            <span>{guessW(lb, l.wPerKg)} W</span>
            <b>{l.label}</b>
          </Choice>
        ))}
        <Choice on={level === 'known'} onPick={() => setLevel('known')}>
          <span>FTP</span>
          <b>I know mine</b>
        </Choice>
      </div>
      {level === 'known' && (
        <div className="st-field">
          <label htmlFor="st-ftp">Your FTP in watts</label>
          <input id="st-ftp" inputMode="numeric" autoFocus value={text} placeholder={`${PROFILE_LIMITS.ftpW[0]} to ${PROFILE_LIMITS.ftpW[1]}`} onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 3))} />
        </div>
      )}
      {go('Next', ftpOf(level, lb) === null)}
    </>
  )
}

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
)
const PLUG = icon(<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" />)
const CRANK = icon(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="2" />
    <path d="M12 10V3.5M13.8 13l5.6 3.2M10.2 13l-5.6 3.2" />
  </>,
)
const CLOSE = icon(
  <>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M9 9l6 6M15 9l-6 6" />
  </>,
)
const LINK = icon(<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17" />)
const ME = icon(
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20.5c1-4.2 4-6 8-6s7 1.8 8 6" />
  </>,
)

function TrainerStep({ s, go, onSkip, back, dashes }: { s: RideSnapshot; go: Go; onSkip: () => void; back: (() => void) | null; dashes: ReactNode }) {
  // This page is Rullo's pairing step: the browser's own list opens on the same press.
  useEffect(() => {
    if (s.pairing === 'trainer') ride.confirmPairing()
  }, [s.pairing])
  const c = s.connection
  if (!s.supported)
    return (
      <>
        <h1>Bring a computer.</h1>
        <p className="st-lede">This browser can't talk to a trainer. Open Rullo in Chrome or Edge on the computer by your bike. You can still look at the rides here.</p>
        {go('See the rides')}
      </>
    )
  if (c.kind === 'connected') {
    const w = s.powerW ?? 0
    return (
      <>
        <h1>{w >= PEDALING_W ? 'There you are.' : 'Now pedal.'}</h1>
        <div className="st-big">
          {w}
          <small>watts</small>
        </div>
        <p className="st-lede">Your trainer is connected.</p>
        {go('Pick a ride')}
      </>
    )
  }
  const looking = c.kind === 'connecting' || c.kind === 'reconnecting'
  return (
    <>
      <h1>Wake your trainer.</h1>
      <ul className="st-tips">
        <li>{PLUG}Plug it in</li>
        <li>{CRANK}Turn the pedals a few times</li>
        <li>{CLOSE}Close the Wahoo app and Zwift</li>
      </ul>
      <p className="st-lede" aria-live="polite">
        {c.kind === 'failed' ? c.message : looking ? 'Looking for it.' : 'Your browser lists what it finds. Pick the trainer and press Pair.'}
      </p>
      <div className="st-go">
        {dashes}
        {back && (
          <button type="button" className="pg-ghost" onClick={back}>
            Back
          </button>
        )}
        <button type="button" className="pg-cta" disabled={looking} onClick={ride.connect}>
          {looking ? 'Connecting' : c.kind === 'failed' ? 'Try again' : 'Find my trainer'}
        </button>
        <button type="button" className="st-link" onClick={onSkip}>
          Not now
        </button>
      </div>
    </>
  )
}

/** Behind the setup steps. At the trainer the road is dark until the rider pedals, and their light spreads from the bike. */
function Backdrop({ s, light, waking }: { s: RideSnapshot; light: 'day' | 'night'; waking: boolean }) {
  const pic = heroCover('start', light)
  const lit = s.connection.kind === 'connected' && s.powerW !== null ? Math.min(1, s.powerW / (s.profile.ftpW * FULL_LIGHT)) : 0
  return (
    <div className="st-pics" aria-hidden data-waking={waking || undefined} style={{ '--lit': lit } as CSSProperties}>
      <img {...pic} alt="" />
      {waking && <img {...pic} alt="" className="st-lit" />}
    </div>
  )
}

// --- the ride ---

function RoadStep({ s, go }: { s: RideSnapshot; go: Go }) {
  const id = s.staged.course?.course.id ?? null
  return (
    <>
      <h1>Which road?</h1>
      <a className="pg-ghost st-small pl-entry" href={href('plan')}>
        Plan a road anywhere
      </a>
      <div className="st-list" role="radiogroup" aria-label="Road" onKeyDown={onArrows}>
        {s.courses.map((c) => (
          <Choice key={c.id} on={id === c.id} onPick={() => id !== c.id && void ride.stageCourse(c.id)}>
            <CardProfile points={c.profile} />
            <span>
              <b>{c.name}</b>
              <i>
                {c.lengthMi.toFixed(1)} mi · {Math.round(c.ascentFt).toLocaleString()} ft
              </i>
            </span>
          </Choice>
        ))}
        <Choice on={id === null} onPick={() => void ride.stageCourse(null)}>
          <Flat />
          <span>
            <b>Flat road</b>
            <i>no hills</i>
          </span>
        </Choice>
      </div>
      {go()}
    </>
  )
}

const Flat = () => (
  <svg viewBox="0 0 100 48" preserveAspectRatio="none" aria-hidden>
    <path d="M0 24H100" stroke="var(--ww-fg)" strokeWidth={2} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
  </svg>
)

/** A workout's blocks in their zone colors, on a 100 by 100 box. */
function blocksOf(intervals: Interval[], ftpW: number, effortPct = 100) {
  const total = intervals.reduce((a, iv) => a + iv.durS, 0) || 1
  const pct = intervals.map((iv) => [targetPct(iv.from, ftpW), targetPct(iv.to, ftpW)].map((v) => (v * effortPct) / 100))
  const top = Math.max(118, ...pct.flat())
  return intervals.map((iv, i) => {
    const x0 = (iv.startS / total) * 100
    const x1 = ((iv.startS + iv.durS) / total) * 100
    const gap = Math.min(0.12, (x1 - x0) * 0.12)
    const [a, b] = pct[i]
    return { x0: x0 + gap, x1: x1 - gap, a: 100 - (a / top) * 100, b: 100 - (b / top) * 100, zone: zoneAt((a + b) / 2, ftpW) }
  })
}

function Blocks({ intervals, ftpW, effortPct, tall = false }: { intervals: Interval[]; ftpW: number; effortPct?: number; tall?: boolean }) {
  const blocks = useMemo(() => blocksOf(intervals, ftpW, effortPct), [intervals, ftpW, effortPct])
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      {tall && (
        <defs>
          {[1, 2, 3, 4, 5, 6, 7].map((z) => (
            <linearGradient key={z} id={`st-z${z}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={`var(--ww-z${z})`} stopOpacity=".94" />
              <stop offset="1" stopColor={`var(--ww-z${z})`} stopOpacity=".35" />
            </linearGradient>
          ))}
        </defs>
      )}
      {blocks.map((b, i) => (
        <path key={i} d={`M${b.x0},100L${b.x0},${b.a}L${b.x1},${b.b}L${b.x1},100Z`} fill={tall ? `url(#st-z${b.zone})` : `var(--ww-z${b.zone})`} opacity={tall ? 1 : 0.85} />
      ))}
      {tall && blocks.map((b, i) => <path key={`e${i}`} d={`M${b.x0},${b.a}L${b.x1},${b.b}`} fill="none" stroke={`var(--ww-z${b.zone})`} strokeWidth={3} vectorEffect="non-scaling-stroke" />)}
    </svg>
  )
}

function WorkoutStep({ s, fresh, go }: { s: RideSnapshot; fresh: boolean; go: Go }) {
  const [length, setLength] = useState<LengthId | null>(null)
  const id = s.staged.workout?.id ?? null
  const list: (WorkoutOption | null)[] = length === null ? [null, ...s.workouts] : s.workouts.filter((w) => lengthOf(w) === length)
  if (fresh && length === null) list.sort((a, b) => Number(b?.id === FIRST_WORKOUT) - Number(a?.id === FIRST_WORKOUT))
  const picked = list.some((w) => (w?.id ?? null) === id)
  return (
    <>
      <h1>What kind of ride?</h1>
      <div className="st-pills" role="group" aria-label="Length">
        {LENGTHS.map((l) => (
          <button key={l.id} type="button" aria-pressed={length === l.id} onClick={() => setLength(length === l.id ? null : l.id)}>
            {l.label}
          </button>
        ))}
      </div>
      <div className="st-list" role="radiogroup" aria-label="Workout" onKeyDown={onArrows}>
        {list.map((w, i) => (
          <Choice key={w?.id ?? ''} on={(w?.id ?? null) === id} first={!picked && i === 0} onPick={() => ride.stageWorkout(w?.id ?? null)}>
            {w ? <Blocks intervals={w.intervals} ftpW={s.profile.ftpW} /> : <Flat />}
            <span>
              <b>{w ? shortName(w.name) : 'Just ride'}</b>
              <i>{w ? `${w.rampTest ? 'Until you stop' : minutes(w)}${levelOf(w) && ` · ${levelOf(w)}`}` : 'As long as you like · no targets'}</i>
            </span>
            {fresh && w?.id === FIRST_WORKOUT && <em>Good first ride</em>}
          </Choice>
        ))}
        {list.length === 0 && <p className="st-lede">No workouts this long.</p>}
      </div>
      {go()}
    </>
  )
}

/** There is a past ride on the picked road to ride against. */
const riddenBefore = (s: RideSnapshot): boolean => {
  const id = s.staged.course?.course.id
  return !!id && !!peekHistory()?.some((r) => r.courseId === id)
}

function RidersStep({ s, me, hasPlan, go }: { s: RideSnapshot; me: MyName; hasPlan: boolean; go: Go }) {
  const t = useTogether()
  const [asking, setAsking] = useState(false)
  const [name, setName] = useState('')
  const open = t.host && (t.status === 'open' || t.status === 'joining') && !t.started
  const failed = t.status === 'failed'
  const two = open || asking || failed
  const link = t.code ? inviteLink(t.code) : ''
  const [said, copy] = useCopy(link)
  const invite = (as: string) => {
    const plan = planOf(s.staged.workout?.id ?? null)
    if (!plan || !as.trim()) return
    me.save(as)
    setAsking(false)
    void together.host(as, plan)
  }
  return (
    <>
      <h1>Riding with anyone?</h1>
      <div className="st-list" role="radiogroup" aria-label="Who with" onKeyDown={onArrows}>
        <Choice
          on={!two}
          onPick={() => {
            setAsking(false)
            if (open || failed) together.leave()
          }}
        >
          <span className="st-face">{ME}</span>
          <span>
            <b>On my own</b>
            <i>{riddenBefore(s) ? 'Your past rides on this road come along' : 'Just you and the road'}</i>
          </span>
        </Choice>
        <Choice
          on={two}
          onPick={() => {
            if (two) return
            if (hasPlan && me.asked) invite(me.name)
            else setAsking(true)
          }}
        >
          <span className="st-face">{LINK}</span>
          <span>
            <b>A friend</b>
            <i>Send them a link</i>
          </span>
        </Choice>
      </div>
      {two && !hasPlan ? (
        <p className="st-lede">For a ride together, pick a road and a workout that come with Rullo, and not a ramp test.</p>
      ) : failed ? (
        <div className="st-invite">
          <p className="st-lede">Could not open the ride. Check your internet.</p>
          <button type="button" className="pg-ghost st-small" onClick={() => invite(me.name)}>
            Try again
          </button>
        </div>
      ) : asking ? (
        <div className="st-invite">
          <div className="st-url">
            <input aria-label="Your name" placeholder="Your name" maxLength={20} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            <button type="button" disabled={!name.trim()} onClick={() => invite(name)}>
              Get the link
            </button>
          </div>
        </div>
      ) : (
        open && (
          <div className="st-invite">
            <div className="st-url">
              <span title={link}>{link.replace(/^https?:\/\//, '')}</span>
              <button type="button" onClick={copy}>
                {said || 'Copy'}
              </button>
            </div>
            <p className="st-wait" data-here={(t.friend && !t.lost) || undefined} role="status">
              {t.status === 'joining' ? 'Opening the ride' : t.friend && !t.lost ? `${t.friend.name} is in, and sees this ride` : 'Waiting for them. You can carry on.'}
            </p>
          </div>
        )
      )}
      {go()}
    </>
  )
}

function Row({ title, says, children }: { title: string; says: string; children: ReactNode }) {
  return (
    <div>
      <span>
        <b>{title}</b>
        <i>{says}</i>
      </span>
      {children}
    </div>
  )
}

function Bump({ name, value, less, more }: { name: string; value: string; less: (() => void) | null; more: (() => void) | null }) {
  return (
    <span className="st-bump">
      <button type="button" aria-label={`${name}, less`} disabled={!less} onClick={less ?? undefined}>
        −
      </button>
      <output>{value}</output>
      <button type="button" aria-label={`${name}, more`} disabled={!more} onClick={more ?? undefined}>
        +
      </button>
    </span>
  )
}

function Switch({ name, on, onFlip }: { name: string; on: boolean; onFlip: (v: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={name} className="st-switch" onClick={() => onFlip(!on)} />
}

function SettingsStep({ s, withFriend, effortPct, onEffort, go }: { s: RideSnapshot; withFriend: boolean; effortPct: number; onEffort: (v: number) => void; go: Go }) {
  const road = s.staged.course
  const w = s.staged.workout
  const [sounds, setSounds] = useState(soundsOn)
  const [ghosts, setGhosts] = useState(ghostsOn)
  const [phone, setPhone] = useState(false)
  const mi = road?.startMi ?? 0
  const lastMi = road ? Math.floor(road.course.lengthM / METERS_PER_MILE - 0.5) : 0
  const stopped = road?.lastEndMi ?? null
  return (
    <>
      <h1>Anything else?</h1>
      <div className="st-rows">
        {w && !w.rampTest && (
          <Row title="Effort" says="Makes every target easier or harder">
            <Bump
              name="Effort"
              value={`${effortPct}%`}
              less={effortPct > INTENSITY_MIN_PCT ? () => onEffort(effortPct - EFFORT_STEP) : null}
              more={effortPct < INTENSITY_MAX_PCT ? () => onEffort(effortPct + EFFORT_STEP) : null}
            />
          </Row>
        )}
        {road && (
          <Row title="Start at mile" says={stopped !== null && mi > 0 && Math.abs(stopped - mi) < 0.06 ? 'Where you stopped last time' : 'Skip ahead on the road'}>
            <Bump name="Start mile" value={mi.toFixed(1)} less={mi > 0 ? () => ride.setStartMi(Math.max(0, Math.ceil(mi) - 1)) : null} more={mi < lastMi ? () => ride.setStartMi(Math.floor(mi) + 1) : null} />
          </Row>
        )}
        {w && (
          <Row title="Sounds" says="Beeps before the effort changes">
            <Switch
              name="Sounds"
              on={sounds}
              onFlip={(v) => {
                setSoundsOn(v)
                setSounds(v)
                if (v) playCue('change')
              }}
            />
          </Row>
        )}
        {!withFriend && riddenBefore(s) && (
          <Row title="Past rides" says="Your own best rides on this road ride with you">
            <Switch
              name="Past rides"
              on={ghosts}
              onFlip={(v) => {
                setGhostsOn(v)
                setGhosts(v)
              }}
            />
          </Row>
        )}
        {remoteAvailable() && (
          <Row title="Phone as remote" says="Harder, easier and skip from your phone">
            <button type="button" className="pg-ghost st-small" aria-expanded={phone} onClick={() => setPhone(!phone)}>
              {phone ? 'Hide code' : 'Show code'}
            </button>
          </Row>
        )}
        {phone && (
          <div className="st-phone" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>
            <PhonePanel />
          </div>
        )}
      </div>
      {go('To the start')}
    </>
  )
}

// --- what the ride comes to ---

const clock = (s: number) => {
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}

function Side({ preview: p, course, workout, bare }: { preview: Preview; course: Course | null; workout: WorkoutOption | null; bare: boolean }) {
  const found = useMemo(() => (workout?.rampTest ? null : finding(p)), [p, workout])
  // A ramp test is as long as the rider lasts: there is nothing true to add up.
  const facts: [string, string][] = workout?.rampTest
    ? [['Ramp test', 'until you stop']]
    : [
        [p.miles.toFixed(1), 'miles'],
        ...(course ? [[Math.round(p.feet).toLocaleString(), 'feet up'] as [string, string]] : []),
        [clock(p.seconds), workout ? 'in all' : 'at an easy pace'],
      ]
  const says = workout
    ? workout.rampTest
      ? 'It gets harder every minute. Stop when you have to.'
      : (found ?? (p.roadEndsS !== null && course ? `The road ends after ${clock(p.roadEndsS)}. You ride on, on the flat.` : null))
    : (found ?? (course ? 'Rolling. No big climbs.' : 'No hills. Your legs set the pace.'))
  return (
    <aside className="st-side" aria-live="polite">
      <div>
        {facts.map(([v, l]) => (
          <span key={l}>
            <b>{v}</b>
            {l}
          </span>
        ))}
      </div>
      {says && <p>{says}</p>}
      {!workout && !bare && <p>{course ? 'The hills set the load.' : 'You set the load.'}</p>}
    </aside>
  )
}

/** The ride from start to end along the foot: the hills over the workout, and a line at the dot's place. Point at it to look along the ride. */
function Foot({ preview: p, ftpW, tableRef, live }: { preview: Preview; ftpW: number; tableRef: { current: Table | null }; live: boolean }) {
  const headRef = useRef<HTMLDivElement>(null)
  const line = useMemo(() => {
    const n = p.at.length
    let lo = Infinity
    let hi = -Infinity
    for (const q of p.at) {
      lo = Math.min(lo, q.e)
      hi = Math.max(hi, q.e)
    }
    const range = Math.max(30 / 3.28, hi - lo)
    const every = Math.max(1, Math.floor(n / 300))
    let d = ''
    for (let i = 0; i < n; i += every) d += `${i ? 'L' : 'M'}${((i / n) * 100).toFixed(2)},${(92 - ((p.at[i].e - lo) / range) * 62).toFixed(1)}`
    return d
  }, [p])
  const say = (f: number) => {
    const el = headRef.current
    if (!el) return
    const q = p.at[Math.floor(f * (p.at.length - 1))]
    if (!q) return
    el.style.left = `${f * 100}%`
    const wide = el.parentElement?.clientWidth ?? 1000
    el.dataset.edge = f * wide < 95 ? 'left' : (1 - f) * wide < 95 ? 'right' : ''
    const what = p.intervals ? `${Math.round((q.pct / 100) * ftpW)} W` : `mile ${(q.m / METERS_PER_MILE).toFixed(1)}`
    const hill = Math.abs(q.grade) < 0.5 ? 'flat' : `${q.grade > 0 ? 'up' : 'down'} ${Math.abs(q.grade).toFixed(0)}%`
    const words = `${clock(q.t)} · ${what} · ${hill}`
    if (el.firstChild && el.firstChild.textContent !== words) el.firstChild.textContent = words
  }
  const sayRef = useRef(say)
  sayRef.current = say
  useEffect(() => {
    tableSays = (f) => sayRef.current(f)
    sayRef.current(0)
    return () => {
      tableSays = null
    }
  }, [])
  const hold = (f: number | null) => {
    tableRef.current?.hold(f)
    if (!live && f !== null) sayRef.current(f)
  }
  return (
    <div className="st-foot">
      {p.intervals && <Blocks intervals={p.intervals} ftpW={ftpW} effortPct={p.effortPct} tall />}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {!p.intervals && <path d={`${line}L100,100L0,100Z`} fill="var(--ww-line-strong)" opacity={0.5} />}
        <path d={line} fill="none" stroke="var(--ww-veil)" strokeWidth={6} opacity={0.55} vectorEffect="non-scaling-stroke" />
        <path d={line} fill="none" stroke="var(--ww-fg)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <input
        type="range"
        min={0}
        max={1000}
        defaultValue={0}
        aria-label="Look along the ride"
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect()
          hold(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)))
        }}
        onPointerLeave={() => hold(null)}
        onBlur={() => hold(null)}
        onChange={(e) => hold(Number(e.target.value) / 1000)}
      />
      <div ref={headRef} className="st-head" aria-hidden>
        <span />
      </div>
    </div>
  )
}

/** The model's dot moves 60 times a second: it writes to the foot straight, not through a render. */
let tableSays: ((f: number) => void) | null = null

function Model({ ride: r, light, friend, tableRef, onFailed }: { ride: Parameters<Table['show']>[0]; light: 'day' | 'night'; friend: boolean; tableRef: { current: Table | null }; onFailed: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [up, setUp] = useState(false)
  const failed = useRef(onFailed)
  failed.current = onFailed
  useEffect(() => {
    let off = false
    let stop = () => {}
    void import('../world/table')
      .then(({ createTable }) => {
        const host = hostRef.current
        if (off || !host) return
        const css = getComputedStyle(host)
        const color = (name: string) => css.getPropertyValue(`--ww-${name}`).trim()
        const table = createTable(host, { zones: [1, 2, 3, 4, 5, 6, 7].map((z) => color(`z${z}`)), road: color('fg'), friend: color('friend'), calm: prefersLessMotion() })
        const fit = () => {
          const { clientWidth: width, clientHeight: height } = host
          if (!width || !height) return
          const small = width <= 760
          // Beside the choices on a computer, above them on a phone.
          table.fit({ width, height, dx: small ? 0 : width * 0.17, dy: small ? -height * 0.2 : -height * 0.085, zoom: small ? 1.75 : width / height > 2 ? 0.96 : 1.05 })
        }
        const watch = new ResizeObserver(fit)
        watch.observe(host)
        fit()
        table.onPlay((f) => tableSays?.(f))
        tableRef.current = table
        stop = () => {
          watch.disconnect()
          tableRef.current = null
          table.dispose()
        }
        setUp(true)
      })
      .catch((err) => {
        console.error('The model of the ride could not be drawn:', err)
        if (!off) failed.current()
      })
    return () => {
      off = true
      setUp(false)
      stop()
    }
  }, [tableRef])
  useEffect(() => {
    if (up) tableRef.current?.day(light === 'day')
  }, [up, light, tableRef])
  useEffect(() => {
    if (up) tableRef.current?.friend(friend)
  }, [up, friend, tableRef])
  const key = `${r.key} ${r.window}`
  useEffect(() => {
    if (up) tableRef.current?.show(r)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [up, key, tableRef])
  return <div ref={hostRef} className="st-model" data-up={up || undefined} role="img" aria-label="A model of the road with the ride on it. Drag to turn it." />
}
