import { useEffect, useMemo, useState } from 'react'
import {
  BEST_LABEL,
  BEST_WINDOWS_S,
  bestHolders,
  deleteRide,
  downloadRide,
  loadHistory,
  peekHistory,
  prsByRide,
  totalsOf,
  type BestWindow,
  type RideSummary,
} from '../lib/history'
import { useDaylight } from '../hooks/useDaylight'
import { dayOrNight } from '../lib/daylight'
import { dateOf, feet, hms, miles, setupOf } from '../lib/rideFormat'
import { profileHref, summaryHref } from '../hooks/useRoute'
import { useToday } from '../hooks/useToday'
import { BACKUP_NUDGE_RIDES, ridesSinceBackup } from '../lib/backup'
import { cardCover, coversFor, heroCover } from '../lib/covers'
import { FEET_PER_METER, METERS_PER_MILE } from '../lib/physics'
import type { RideSnapshot, WorkoutOption } from '../lib/ride'
import { sumDays, trainingDays } from '../lib/training'
import { Button } from './Button'
import { useAccount, useSync } from '../hooks/useAccount'
import { TrainingChart } from './TrainingChart'
import { Skyline } from './Skyline'
import { levelOf, Shelf, shortName, WorkoutCard } from './WorkoutCard'

interface HomePageProps {
  s: RideSnapshot
  /** The rider's name, once there is a rider. */
  riderName: string | null
  /** To the Workout tab, to pick a course and a workout. */
  onSetup: () => void
  /** To the Ride tab, or to setting up a ride when nothing is picked. */
  onRide: () => void
  /** To pick another road and workout. */
  onChange: () => void
  /** To one workout's page on the Workout tab. */
  onOpen: (workoutId: string) => void
  /** A ride was deleted for good. */
  onDeleted?: (rideId: number) => void
}

/** Rows of history shown at first, and added by each Show more. */
const PAGE = 10
const EMPTY = '--'
/** The picture on a ride with no workout. */
const FREE_COVER = 'd2'
/** How long Confirm delete stays up before it goes back to Delete. */
const CONFIRM_MS = 3000

/**
 * A PR tag: this ride beat every earlier ride over these stretches. Neutral
 * chip with the words written out; color carries nothing here.
 */
export function PrChip({ windows, shrink = false }: { windows: BestWindow[]; /** May truncate in a tight row; the full text is its title. */ shrink?: boolean }) {
  const text = `PR ${windows.map((w) => BEST_LABEL[w]).join(' · ')}`
  return (
    <span
      title={shrink ? text : undefined}
      className={`rounded-sm border border-line-strong bg-raised px-2 font-mono text-mono whitespace-nowrap text-fg ${shrink ? 'min-w-0 truncate' : 'shrink-0'}`}
    >
      {text}
    </span>
  )
}

const DAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
/** Cards on a shelf. The Workout tab has the rest. */
const SHELF = 8
const QUICK_S = 1200
const kj = (j: number) => Math.round(j / 1000).toLocaleString()

/** What the picture says over the next ride, and what its one button does. */
function nextRide(s: RideSnapshot): { eyebrow: string | null; button: string; change: boolean } {
  if (s.phase === 'riding') return { eyebrow: 'Riding now', button: 'Back to your ride', change: false }
  if (s.phase === 'ended') return { eyebrow: 'Just ridden', button: 'Go to Ride', change: false }
  if (s.resuming || s.recovery) return { eyebrow: 'Waiting for you', button: s.resuming ? 'Resume' : 'Go to Ride', change: false }
  return { eyebrow: null, button: 'Ride', change: s.canChooseCourse }
}

/** The last 7 days: a dot for each, lit when there was a ride. */
function Week({ rides, today }: { rides: RideSummary[] | null; today: number }) {
  const week = useMemo(() => trainingDays(rides ?? [], today).slice(-7), [rides, today])
  const sum = useMemo(() => sumDays(week), [week])
  const n = (v: string) => (rides ? v : EMPTY)
  return (
    <section className="pg-week" aria-label="Last 7 days">
      <span className="pg-eyebrow">Last 7 days</span>
      <div className="pg-week-days" aria-hidden>
        {week.map((d) => (
          <span key={d.key} data-on={d.rides > 0 || undefined} data-today={d.today || undefined}>
            <i />
            {DAY[new Date(d.start).getDay()]}
          </span>
        ))}
      </div>
      <div className="pg-week-nums">
        <span>
          <b>{n(String(sum.rides))}</b>
          {sum.rides === 1 ? 'ride' : 'rides'}
        </span>
        <span>
          <b>{n((sum.movingMs / 3600000).toFixed(1))}</b>hours
        </span>
        <span>
          <b>{sum.workJ === null ? EMPTY : n(kj(sum.workJ))}</b>kJ
        </span>
      </div>
    </section>
  )
}

/**
 * Home: the picture is the screen. The next ride fills the window, drawn in
 * the riding world, with its workout along the foot. Under it: shelves of
 * workouts, the last rides, the season and every ride. Read-only: nothing
 * here changes a ride in progress.
 */
export function HomePage({ s, riderName, onSetup, onRide, onChange, onOpen, onDeleted }: HomePageProps) {
  const signedIn = !!useAccount().user
  const { version: synced } = useSync()
  /** Null until the first rides are read. Newest first; may be the top of the list only while `complete` is false. */
  const [rides, setRides] = useState<RideSummary[] | null>(peekHistory)
  /** Every finished ride has been read, so the totals can be shown. */
  const [complete, setComplete] = useState(() => peekHistory() !== null)
  const [failed, setFailed] = useState(false)
  const [shown, setShown] = useState(PAGE)
  const [message, setMessage] = useState<string | null>(null)
  /** Fixed for this visit, so the row dates do not shift while the page is open. */
  const [now] = useState(() => Date.now())
  /** The start of today, which moves on at midnight: the training chart always ends on the real today. */
  const today = useToday()

  // Read again when a ride starts or ends: End Ride adds a row.
  useEffect(() => {
    let live = true
    // With a full list already drawn (the saved one, or the last read), it stays until the new full list lands:
    // a partial list would take rides away for a moment, and the chart's bars and the totals with them.
    const had = peekHistory() !== null
    loadHistory((partial) => live && !had && setRides(partial))
      .then((all) => {
        if (!live) return
        setRides(all)
        setComplete(true)
        setFailed(false)
      })
      .catch((err) => {
        console.error('Could not read ride history:', err)
        if (live) setFailed(true)
      })
    return () => {
      live = false
    }
    // Again after a sync that brought rides from the account.
  }, [s.phase, synced])

  /** The ride whose Delete was pressed once. The second press deletes it. */
  const [confirming, setConfirming] = useState<number | null>(null)
  useEffect(() => {
    if (confirming === null) return
    const t = setTimeout(() => setConfirming(null), CONFIRM_MS)
    return () => clearTimeout(t)
  }, [confirming])

  /** Bests and PR tags wait for the full list: half a list would hand out the wrong PRs. */
  const holders = useMemo(() => (rides && complete ? bestHolders(rides) : null), [rides, complete])
  const prs = useMemo(() => (rides && complete ? prsByRide(rides) : new Map<number, BestWindow[]>()), [rides, complete])

  /** "--" until every ride is read, so nothing moves when the numbers land. */
  const totals = useMemo(() => (rides && complete ? totalsOf(rides) : null), [rides, complete])
  /** Rides that are in no backup. Waits for the full list, like the totals. */
  const unsaved = useMemo(() => (rides && complete ? ridesSinceBackup(rides) : 0), [rides, complete])

  const onDownload = (r: RideSummary) => {
    setMessage(null)
    downloadRide(r.id).catch((err) => {
      console.error('FIT export failed:', err)
      setMessage('Could not build that FIT file. The ride is still saved in this browser.')
    })
  }

  const onDelete = (r: RideSummary) => {
    if (confirming !== r.id) return setConfirming(r.id)
    setConfirming(null)
    setMessage(null)
    deleteRide(r.id)
      .then(() => {
        setRides((list) => list && list.filter((x) => x.id !== r.id))
        onDeleted?.(r.id)
      })
      .catch((err) => {
        console.error('Could not delete the ride:', err)
        setMessage('Could not delete that ride.')
      })
  }

  const light = useDaylight()
  const covers = useMemo(() => coversFor(s.workouts), [s.workouts])
  const next = nextRide(s)
  /** An unfinished ride that has not been resumed: the Ride tab does not have its course and workout yet, so none is named. */
  const waiting = !!s.recovery && !s.resuming && s.phase !== 'riding' && s.phase !== 'ended'
  const started = waiting && s.recovery ? dateOf(s.recovery.startedAt, now) : null
  const course = waiting ? null : (s.course?.course ?? null)
  const workout = waiting ? null : s.workout
  const picked = workout ? s.workouts.find((w) => w.id === workout.workout.id) : null
  /** Nothing is picked: the button starts the picking. */
  const unset = next.change && !course && !workout
  /** The newest ride that set a best: the one card that says so. */
  const newestBest = rides?.find((r) => prs.has(r.id))?.id ?? null

  const shelf = (title: string, all: WorkoutOption[]) =>
    all.length > 0 && (
      <Shelf
        title={title}
        action={
          <button type="button" className="pg-more" aria-label={`See all workouts, from ${title}`} onClick={onSetup}>
            See all
          </button>
        }
      >
        {all.slice(0, SHELF).map((w) => (
          <WorkoutCard key={w.id} w={w} cover={covers.get(w.id) as string} ftpW={s.profile.ftpW} onOpen={() => onOpen(w.id)} />
        ))}
      </Shelf>
    )
  const longer = (tag: string) => s.workouts.filter((w) => w.tag === tag && w.durationS > QUICK_S)

  return (
    <div className="pg-page">
      <section className="pg-hero pg-hero-home" aria-label="Next ride">
        <img className="pg-hero-pic" {...heroCover('start', light)} alt="" />
        <div className="pg-veil" data-light={light} aria-hidden />
        <div className="pg-hero-in">
          <div className="pg-hero-copy">
            <span className="pg-eyebrow">{next.eyebrow ?? (riderName ? `Ready when you are, ${riderName}` : 'Ready when you are')}</span>
            <h1 data-next-title>{waiting ? 'Unfinished ride' : workout ? shortName(workout.workout.name) : unset ? (complete && rides?.length === 0 ? 'Your first ride' : 'Your next ride') : 'Free ride'}</h1>
            <p className="pg-facts">
              {started ? (
                <>
                  <span>
                    {started.day} at {started.time}
                  </span>
                  <span>{s.recovery?.distanceMi.toFixed(1)} mi so far</span>
                </>
              ) : (
                <>
                  {workout && <span>{workout.workout.rampTest ? 'Ramp test' : `${Math.round(workout.totalS / 60)} min`}</span>}
                  {picked && levelOf(picked) && <span>{levelOf(picked)}</span>}
                  <span>{unset ? 'Pick a road and a workout' : (course?.name ?? 'Flat road')}</span>
                  {course && <span>{(course.lengthM / METERS_PER_MILE).toFixed(1)} mi</span>}
                  {course && <span>{Math.round(course.ascentM * FEET_PER_METER).toLocaleString()} ft</span>}
                </>
              )}
            </p>
            <div className="pg-actions">
              <button type="button" className="pg-cta" onClick={onRide}>
                {next.button}
              </button>
              {next.change && !unset && (
                <button type="button" className="pg-ghost" onClick={onChange}>
                  Change
                </button>
              )}
            </div>
          </div>
          {!failed && <Week rides={complete ? rides : null} today={today} />}
        </div>
        {workout && <Skyline intervals={workout.intervals} ftpW={s.profile.ftpW} totalS={workout.totalS} />}
      </section>

      <div className="pg-body">
        {shelf(
          'Under 20 minutes',
          s.workouts.filter((w) => w.durationS <= QUICK_S && !w.rampTest),
        )}
        {shelf('Build your engine', longer('medium'))}

        {rides && rides.length > 0 && (
          <Shelf title="Your last rides">
            {rides.slice(0, SHELF).map((r) => {
              const w = s.workouts.find((x) => x.id === r.workoutId)
              return (
                <a key={r.id} className="pg-card" href={summaryHref(r.id)}>
                  <span className="pg-card-pic">
                    <img {...cardCover((w && covers.get(w.id)) || FREE_COVER, dayOrNight(new Date(r.startedAt)))} alt="" loading="lazy" draggable={false} />
                    {r.workJ !== undefined && (
                      <span className="pg-ride-out">
                        <b>{kj(r.workJ)}</b> kJ
                      </span>
                    )}
                    {r.id === newestBest && <span className="pg-pr">New best {BEST_LABEL[(prs.get(r.id) as BestWindow[]).slice(-1)[0]]}</span>}
                  </span>
                  <span className="pg-card-name">{r.workoutId ? shortName(w?.name ?? r.workoutName ?? 'Workout') : 'Free ride'}</span>
                  <span className="pg-card-meta">
                    {dateOf(r.startedAt, now).day} · {Math.round(r.movingMs / 60000)} min · {Math.round(r.avgPowerW)} W
                  </span>
                </a>
              )
            })}
          </Shelf>
        )}

        {/* Signed in, every ride goes to the account: no nudge. */}
        {!signedIn && unsaved >= BACKUP_NUDGE_RIDES && (
          <section aria-label="Back up" className="pg-nudge">
            {unsaved} rides are not in a backup. They live in this browser only.{' '}
            <a className="ww-link" href={profileHref('data')}>
              Back up
            </a>
          </section>
        )}

        {rides && rides.length > 0 && (
          <section className="pg-season" aria-label="Your season">
            <h2>Your season</h2>
            <div className="pg-totals">
              <span>
                <b>{totals ? totals.rides : EMPTY}</b>
                {totals?.rides === 1 ? 'ride' : 'rides'}
              </span>
              <span>
                <b>{totals ? (totals.movingMs / 3600000).toFixed(totals.movingMs < 36e6 ? 1 : 0) : EMPTY}</b>hours
              </span>
              <span>
                <b>{totals ? miles(totals.distanceM, 0) : EMPTY}</b>miles
              </span>
              <span>
                <b>{totals ? feet(totals.ascentM) : EMPTY}</b>feet climbed
              </span>
            </div>
            <TrainingChart rides={complete ? rides : null} today={today} failed={failed} />
            <div className="pg-bests">
              {BEST_WINDOWS_S.map((win) => {
                const h = holders?.[win] ?? null
                return (
                  <span key={win}>
                    <i>Best {BEST_LABEL[win]}</i>
                    <b>
                      {h ? Math.round(h.w) : EMPTY}
                      {h && <small> W</small>}
                    </b>
                    <em>{h ? dateOf(h.startedAt, now).day : complete ? 'no ride this long' : '\u00a0'}</em>
                  </span>
                )
              })}
            </div>
          </section>
        )}
        {shelf('Go hard', longer('hard'))}

        <section aria-label="Ride history" className="pg-history">
          <div className="flex flex-col gap-2 pb-4">
            <h2>Every ride</h2>
            {failed ? (
              <p className="text-fg-muted">Could not read your saved rides. Check that site data is allowed.</p>
            ) : rides === null ? (
              <p className="text-fg-subtle">Loading rides</p>
            ) : rides.length === 0 ? (
              <p className="text-fg-muted">No rides yet. Each ride you finish will be listed here.</p>
            ) : (
              <p className="text-fg-muted">Time is moving time. Delete removes the ride for good.</p>
            )}
          </div>
          {rides && rides.length > 0 && (
            <>
              <table className="ww-table ww-history">
                <thead>
                  <tr>
                    <th scope="col" className="ww-label">
                      Ride
                    </th>
                    <th scope="col" className="ww-label text-right whitespace-nowrap">
                      Time
                    </th>
                    <th scope="col" className="ww-label text-right whitespace-nowrap">
                      Distance
                    </th>
                    <th scope="col" className="ww-label text-right whitespace-nowrap">
                      Avg power
                    </th>
                    <th scope="col">
                      <span className="sr-only">File and delete</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rides.slice(0, shown).map((r) => {
                    const { day, time } = dateOf(r.startedAt, now)
                    return (
                      <tr key={r.id} data-ride={r.id}>
                        <td className="ww-history-ride">
                          <a href={summaryHref(r.id)} aria-label={`Open the ride on ${day} at ${time}`} className="ww-history-link flex min-w-0 flex-col gap-1 no-underline">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="ww-history-day shrink-0 font-semibold whitespace-nowrap text-fg">{day}</span>
                              {prs.has(r.id) && <PrChip windows={prs.get(r.id) as BestWindow[]} shrink />}
                            </span>
                            <span className="truncate font-mono text-mono text-fg-subtle" title={setupOf(s, r)}>
                              {time} · {setupOf(s, r)}
                            </span>
                          </a>
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap text-fg tabular-nums">{hms(r.movingMs)}</td>
                        <td className="text-right font-semibold whitespace-nowrap text-fg tabular-nums">
                          {miles(r.distanceM, 2)} <span className="font-normal text-fg-muted">mi</span>
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap text-fg tabular-nums">
                          {Math.round(r.avgPowerW)} <span className="font-normal text-fg-muted">W</span>
                        </td>
                        <td className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button size="sm" onClick={() => onDownload(r)} aria-label={`Download FIT, ride on ${day} at ${time}`}>
                              Download FIT
                            </Button>
                            <Button
                              size="sm"
                              variant={confirming === r.id ? 'danger' : 'secondary'}
                              onClick={() => onDelete(r)}
                              aria-label={`${confirming === r.id ? 'Confirm delete' : 'Delete'}, ride on ${day} at ${time}`}
                              className="ww-history-delete"
                            >
                              {confirming === r.id ? 'Confirm delete' : 'Delete'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {(rides.length > shown || !complete || message) && (
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line py-4">
                  <span className="text-fg-muted" aria-live="polite">
                    {message ?? (complete ? `Showing ${Math.min(shown, rides.length)} of ${rides.length} rides.` : 'Reading older rides')}
                  </span>
                  {rides.length > shown && <Button onClick={() => setShown((n) => n + PAGE)}>Show more</Button>}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}
