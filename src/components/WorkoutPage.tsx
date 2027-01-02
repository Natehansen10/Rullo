import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useDaylight } from '../hooks/useDaylight'
import { href, useBackName, workoutHref } from '../hooks/useRoute'
import { ride } from '../hooks/useRide'
import { useTogether } from '../hooks/useTogether'
import { cardCover, coversFor, heroCover } from '../lib/covers'
import { goBack, previous, pushTo } from '../lib/nav'
import { METERS_PER_MILE } from '../lib/physics'
import { rideTime } from '../lib/ridePreview'
import { together } from '../lib/together'
import { planOf } from '../lib/togetherRide'
import type { RideSnapshot, StagedCourse, WorkoutOption } from '../lib/ride'
import { MOVE_CARD, MOVE_OPEN, moveLayout, moveName, moveStyle } from '../lib/viewTransition'
import { targetPct, ZONES, zoneAt } from '../lib/workout'
import { LENGTHS, lengthOf, type LengthId } from '../lib/workoutLength'
import { Button } from './Button'
import { CardProfile } from './CardProfile'
import { CourseOverview } from './CourseOverview'
import { Skyline } from './Skyline'
import { InvitePanel, type MyName } from './Together'
import { levelOf, minutes, shortName, WorkoutCard } from './WorkoutCard'

/** The page of a ride with no workout. Not a workout's id: those come from files and the builder. */
export const FREE_RIDE = 'free-ride'
const FREE_COVER = 'd2'
const LIBRARY_COVER = 'd4'
const LEVELS = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
] as const
const CONFIRM_MS = 3000
/** The card's picture grows into the page, and shrinks back into its card. See moveLayout. */
const PICTURE = moveStyle('', 'ww-open-panel')

interface WorkoutPageProps {
  s: RideSnapshot
  notice?: ReactNode
  /** The workout whose page is open (FREE_RIDE for none), or null for the library. From the address, so Back works and a page can be linked. */
  detail: string | null
  /** Pick a road (null is a flat road). Nothing reaches the Ride tab. */
  onStageCourse: (id: string | null) => void
  onStartMi: (mi: number) => void
  /** Ride this: the picked road and this workout (null for none) go on the Ride tab. The one way a setup gets there. */
  onRide: (workoutId: string | null) => void
  /** The rider's name, for an invite. */
  me: MyName
  onNew: () => void
  onEdit: (id: string) => void
  onCopy: (id: string) => void
  onRemove: (id: string) => void
}

/**
 * Plan the next ride: a wall of places to ride, and a page for each. Pick a
 * workout, pick a road, Ride this. Open until Start is pressed, locked from
 * Start until New ride.
 */
export function WorkoutPage(props: WorkoutPageProps) {
  const { s, detail } = props
  const light = useDaylight()
  const covers = useMemo(() => coversFor(s.workouts), [s.workouts])
  /** The card that is open, or was a moment ago: the picture grows out of it and back into it. */
  const [opened, setOpened] = useState(detail)
  if (detail && opened !== detail) setOpened(detail)
  // The filters are kept here, so the way back from a workout is the same wall.
  const [length, setLength] = useState<LengthId | null>(null)
  const [level, setLevel] = useState<string | null>(null)
  const [mine, setMine] = useState(false)

  const open = (id: string) => {
    // The name goes on this card first, so the move starts from it.
    flushSync(() => setOpened(id))
    void moveLayout(() => {
      pushTo(workoutHref(id))
      window.scrollTo(0, 0)
    }, 'open')
  }
  const back = () => {
    // From the wall: the picture goes back into its card. The wall is where it was left (App's scroll).
    if (previous() !== href('workout')) return goBack(href('workout'))
    void moveLayout(
      () =>
        new Promise<void>((done) => {
          window.addEventListener('hashchange', () => setTimeout(done), { once: true })
          goBack(href('workout'))
        }),
      'open',
    )
  }
  /** The cards that stay move to their new places; the rest fade. */
  const reflow = (update: () => void) => void moveLayout(update, 'reflow')

  if (!s.canChooseCourse) return <Locked s={s} notice={props.notice} />

  const w = detail && detail !== FREE_RIDE ? (s.workouts.find((x) => x.id === detail) ?? null) : null
  if (w || detail === FREE_RIDE) return <Detail key={detail} {...props} w={w} cover={(w && covers.get(w.id)) || FREE_COVER} onBack={back} />

  const filtering = length !== null || level !== null || mine
  const shown = s.workouts.filter((x) => (length === null || lengthOf(x) === length) && (level === null || x.tag === level) && (!mine || x.source !== 'builtin'))

  const pill = (key: string, label: string, on: boolean, press: () => void) => (
    <button key={key} type="button" aria-pressed={on} onClick={() => reflow(press)}>
      {label}
    </button>
  )
  return (
    <div className="pg-page">
      <section className="pg-hero pg-hero-band">
        <img className="pg-hero-pic" {...heroCover(LIBRARY_COVER, light)} alt="" />
        <div className="pg-veil" data-light={light} aria-hidden />
        <div className="pg-hero-in">
          <h1>Workouts</h1>
          <button type="button" className="pg-ghost" onClick={props.onNew}>
            Build your own
          </button>
        </div>
      </section>
      <div className="pg-body pg-library">
        {props.notice}
        <div className="pg-filters">
          <span role="group" aria-label="Length">
            {LENGTHS.map((l) => pill(l.id, l.label, length === l.id, () => setLength(length === l.id ? null : l.id)))}
          </span>
          <span role="group" aria-label="Difficulty">
            {LEVELS.map((l) => pill(l.id, l.label, level === l.id, () => setLevel(level === l.id ? null : l.id)))}
          </span>
          <span role="group" aria-label="Whose">
            {pill('mine', 'Yours', mine, () => setMine(!mine))}
          </span>
          <em aria-live="polite">
            {shown.length} {shown.length === 1 ? 'workout' : 'workouts'}
          </em>
        </div>
        <div className="pg-grid">
          {!filtering && (
            <button type="button" className={`pg-card ${MOVE_CARD}`} style={moveStyle('ww-card-free')} data-card={FREE_RIDE} onClick={() => open(FREE_RIDE)}>
              <span className={`pg-card-pic ${opened === FREE_RIDE ? MOVE_OPEN : ''}`} style={PICTURE}>
                <img {...cardCover(FREE_COVER, light)} alt="" draggable={false} />
              </span>
              <span className="pg-card-name">Free ride</span>
              <span className="pg-card-meta">no targets</span>
            </button>
          )}
          {shown.map((x) => (
            <WorkoutCard
              key={x.id}
              w={x}
              cover={covers.get(x.id) as string}
              ftpW={s.profile.ftpW}
              onOpen={() => open(x.id)}
              className={MOVE_CARD}
              style={moveStyle(moveName('ww-card', x.id))}
              picture={opened === x.id ? { className: MOVE_OPEN, style: PICTURE } : undefined}
            />
          ))}
        </div>
        {!s.workoutsLoaded && <p className="text-fg-muted">Loading workouts</p>}
        {s.workoutsLoaded && shown.length === 0 && (
          <p className="text-fg-muted">
            {mine && !s.workouts.some((x) => x.source !== 'builtin')
              ? 'None yet. Build your own, or import a ZWO file on the Profile tab.'
              : 'No workouts match these filters.'}
          </p>
        )}
      </div>
    </div>
  )
}

/** From Start until New ride: what is on the bike, and nothing to change. */
function Locked({ s, notice }: { s: RideSnapshot; notice?: ReactNode }) {
  const ended = s.phase === 'ended'
  const light = useDaylight()
  return (
    <div className="pg-page">
      <section className="pg-hero pg-hero-full">
        <img className="pg-hero-pic" {...heroCover(LIBRARY_COVER, light)} alt="" />
        <div className="pg-veil" data-light={light} aria-hidden />
        {notice && <div className="pg-notice">{notice}</div>}
        <div className="pg-hero-in">
          <div className="pg-hero-copy">
            <span className="pg-eyebrow">{ended ? 'Just ridden' : 'Riding now'}</span>
            <h1>{s.workout ? shortName(s.workout.workout.name) : 'Free ride'}</h1>
            <p className="pg-facts">
              <span>{s.course?.course.name ?? 'Flat road'}</span>
              <span>{ended ? 'Press New ride to pick the next one' : 'End the ride to pick another'}</span>
            </p>
          </div>
        </div>
        {s.workout && <Skyline intervals={s.workout.intervals} ftpW={s.profile.ftpW} totalS={s.workout.totalS} />}
      </section>
    </div>
  )
}

/** One workout, or a free ride: its picture fills the window, with the plan along the foot and the road to ride it on. */
function Detail({ s, notice, w, cover, onBack, onStageCourse, onStartMi, onRide, me, onEdit, onCopy, onRemove }: WorkoutPageProps & { w: WorkoutOption | null; cover: string; onBack: () => void }) {
  const ftp = s.profile.ftpW
  const light = useDaylight()
  const backName = useBackName(href('workout'))
  const [confirmDelete, setConfirmDelete] = useState(false)
  useEffect(() => {
    if (!confirmDelete) return
    const t = setTimeout(() => setConfirmDelete(false), CONFIRM_MS)
    return () => clearTimeout(t)
  }, [confirmDelete])
  const plan = useMemo(() => {
    const zoneS = ZONES.map(() => 0)
    let kj = 0
    for (const iv of w?.intervals ?? []) {
      const pct = (targetPct(iv.from, ftp) + targetPct(iv.to, ftp)) / 2
      zoneS[zoneAt(pct, ftp) - 1] += iv.durS
      kj += ((pct / 100) * ftp * iv.durS) / 1000
    }
    return { zoneS, kj: Math.round(kj), most: Math.max(1, ...zoneS) }
  }, [w, ftp])
  const road = s.staged.course
  const t = useTogether()
  /** This page's invite is out: come back to it as it was left. */
  const invited = t.host && !t.started && t.status !== 'off' && t.plan?.workoutId === (w?.id ?? null)
  const [inviting, setInviting] = useState(invited)

  return (
    <div className="pg-page">
      <section className={`pg-hero pg-hero-full pg-detail ${MOVE_OPEN}`} style={PICTURE} aria-label={w?.name ?? 'Free ride'}>
        <img className="pg-hero-pic" {...heroCover(cover, light)} alt="" />
        <div className="pg-veil" data-light={light} aria-hidden />
        {notice && <div className="pg-notice">{notice}</div>}
        <div className="pg-hero-in">
          <div className="pg-hero-copy">
            <button type="button" className="pg-back" onClick={onBack}>
              ← {backName}
            </button>
            <h1>{w ? shortName(w.name) : 'Free ride'}</h1>
            <p className="pg-facts">
              {w ? (
                <>
                  <span>{w.rampTest ? 'Runs until you stop' : minutes(w)}</span>
                  {levelOf(w) && <span>{levelOf(w)}</span>}
                  {!w.rampTest && <span>{plan.kj.toLocaleString()} kJ</span>}
                  <span>
                    {w.intervals.length} {w.intervals.length === 1 ? 'interval' : 'intervals'}
                  </span>
                </>
              ) : (
                <span>{road ? 'The hills set the load' : 'You set the load'}</span>
              )}
            </p>
            <div className="pg-actions">
              <button type="button" className="pg-cta" onClick={() => onRide(w?.id ?? null)}>
                {invited ? 'To the start line' : 'Ride this'}
              </button>
              {together.available() && !inviting && !w?.rampTest && (
                <button type="button" className="pg-ghost" onClick={() => setInviting(true)}>
                  Ride with a friend
                </button>
              )}
              {w?.source === 'custom' && (
                <button type="button" className="pg-ghost" onClick={() => onEdit(w.id)}>
                  Edit
                </button>
              )}
              {w && (
                <button type="button" className="pg-ghost" onClick={() => onCopy(w.id)}>
                  Edit a copy
                </button>
              )}
            </div>
          </div>
          {inviting ? <InvitePanel s={s} plan={planOf(w?.id ?? null)} me={me} onClose={() => setInviting(false)} /> : <Roads s={s} onStageCourse={onStageCourse} onStartMi={onStartMi} />}
        </div>
        {w && <Skyline key={w.id} intervals={w.intervals} ftpW={ftp} totalS={Math.max(1, w.durationS)} labels />}
      </section>
      {(w || road) && (
        <div className="pg-body">
          {w && (
            <div className="pg-plan">
              <section aria-label="The plan">
                <h2>The plan</h2>
                {w.description && <p>{w.description}</p>}
                <p>Watts are for your FTP of {ftp} W.</p>
              </section>
              <section className="pg-zones" aria-label="Planned time in each power zone">
                {ZONES.map(
                  (z, i) =>
                    plan.zoneS[i] > 0 && (
                      <span key={z.zone}>
                        <i>Z{z.zone}</i>
                        <em>{z.name}</em>
                        <u style={{ width: `${(plan.zoneS[i] / plan.most) * 100}%`, background: `var(--ww-z${z.zone})` }} />
                        <b>{plan.zoneS[i] < 60 ? '<1' : Math.round(plan.zoneS[i] / 60)} min</b>
                      </span>
                    ),
                )}
              </section>
            </div>
          )}
          {road && (
            <section className="flex flex-col gap-6" aria-label="The road">
              <h2>{road.course.name}</h2>
              <CourseOverview course={road.course} startMi={road.startMi} />
            </section>
          )}
          {w && w.source !== 'builtin' && (
            <div>
              <Button
                variant={confirmDelete ? 'danger' : 'secondary'}
                onClick={() => {
                  if (!confirmDelete) return setConfirmDelete(true)
                  goBack(href('workout'))
                  onRemove(w.id)
                }}
              >
                {confirmDelete ? 'Confirm delete' : 'Delete this workout'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** How long a road takes, at the easy pace its row shows. */
const TIMES = [
  { label: 'All', holds: () => true },
  { label: 'Under 1 h', holds: (h: number) => h < 1 },
  { label: '1 to 2 h', holds: (h: number) => h >= 1 && h <= 2 },
  { label: 'Over 2 h', holds: (h: number) => h > 2 },
]

/** The road to ride it on: flat, or a course, and where on it to start. */
function Roads({ s, onStageCourse, onStartMi }: { s: RideSnapshot; onStageCourse: (id: string | null) => void; onStartMi: (mi: number) => void }) {
  const road = s.staged.course
  const list = useRef<HTMLDivElement>(null)
  const [time, setTime] = useState(TIMES[0])
  const roads = s.courses.map((c) => ({ c, timeS: ride.courseTimeS(c.id) })).filter((r) => time.holds(r.timeS / 3600))
  // Back from the planner with a new road, which is last in the list: it is in sight.
  useEffect(() => {
    const picked = list.current?.querySelector<HTMLElement>('[aria-checked="true"]')
    if (list.current && picked) list.current.scrollTop = picked.offsetTop - list.current.offsetTop - 8
  }, [])
  return (
    <div className="pg-roads">
      <span className="pg-eyebrow">Ride it on</span>
      <div className="pg-roads-times" role="group" aria-label="How long">
        {TIMES.map((t) => (
          <button key={t.label} type="button" aria-pressed={t === time} onClick={() => setTime(t)}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Road" className="pg-roads-list" ref={list}>
        <button type="button" role="radio" aria-checked={!road} onClick={() => onStageCourse(null)}>
          <span className="pg-road-line" />
          <b>Flat road</b>
          <i>no hills</i>
        </button>
        {roads.map(({ c, timeS }) => (
          <button key={c.id} type="button" role="radio" aria-checked={road?.course.id === c.id} onClick={() => onStageCourse(c.id)}>
            <CardProfile points={c.profile} />
            <b>{c.name}</b>
            <i>
              {c.lengthMi.toFixed(1)} mi · {Math.round(c.ascentFt).toLocaleString()} ft
            </i>
            <em title="At an easy pace">{rideTime(timeS)}</em>
          </button>
        ))}
      </div>
      <a className="pg-ghost st-small pl-entry" href={href('plan')}>
        Plan a road anywhere
      </a>
      {road && <StartMile key={road.course.id} road={road} onStartMi={onStartMi} />}
    </div>
  )
}

function StartMile({ road, onStartMi }: { road: StagedCourse; onStartMi: (mi: number) => void }) {
  const { startMi } = road
  const [text, setText] = useState(startMi.toFixed(1))
  useEffect(() => setText(startMi.toFixed(1)), [startMi])
  const lengthMi = road.course.lengthM / METERS_PER_MILE
  const commit = () => {
    const v = Number.parseFloat(text)
    if (Number.isFinite(v)) onStartMi(v)
    // Also when the number was cut to the course: the field shows what the ride will use.
    setText((Number.isFinite(v) ? Math.min(Math.max(0, v), lengthMi) : startMi).toFixed(1))
  }
  return (
    <div className="pg-start">
      <label htmlFor="start-mi">Start at mile</label>
      <input
        id="start-mi"
        type="number"
        inputMode="decimal"
        min={0}
        max={Math.max(0, lengthMi - 0.1)}
        step={0.1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          e.stopPropagation()
        }}
      />
      {startMi > 0 && (
        <button type="button" onClick={() => onStartMi(0)}>
          From the start
        </button>
      )}
      {road.lastEndMi !== null && startMi > 0 && Math.abs(road.lastEndMi - startMi) < 0.06 && <span>where you stopped last time</span>}
    </div>
  )
}
