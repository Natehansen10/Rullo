import { goPost, href, summaryHref, useBackName } from '../hooks/useRoute'
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { coversFor, coverUrl, heroCover } from '../lib/covers'
import { dayOrNight } from '../lib/daylight'
import { downloadFit, fitFileName } from '../lib/fit'
import { BEST_LABEL, BEST_WINDOWS_S, deleteRide, loadHistory, peekHistory, prGainsOf, type BestWindow, type RideSummary } from '../lib/history'
import { isDemo } from '../lib/demo'
import { goBack } from '../lib/nav'
import type { StravaMark } from '../lib/recorder'
import { cleanName, cleanStravaMark, type RideSnapshot } from '../lib/ride'
import { activityUrl, strava as link, type StravaState } from '../lib/strava'
import { riderParams } from '../lib/profile'
import { raceOn, raceResult, RACE_COURSE } from '../lib/race'
import { loadRideDetail, type RideDetail } from '../lib/rideDetail'
import { dateOf, feet, hms, miles, setupOf } from '../lib/rideFormat'
import { ZONES } from '../lib/workout'
import { Button } from './Button'
import { PrChip } from './HomePage'
import { RideCharts } from './RideCharts'
import { RidePictureCard, type PictureOfRide } from './RidePictureCard'
import { Rolling } from './Rolling'
import { PostRide } from './PostRide'
import { PowerSkyline } from './Skyline'
import { TestFinish } from './TestFinish'
import { Stat } from './Stat'
import { shortName } from './WorkoutCard'

interface RideSummaryPageProps {
  rideId: number
  s: RideSnapshot
  /** Back to Home. */
  onBack: () => void
  /** The ride was deleted for good. Called before onBack. */
  onDeleted?: (rideId: number) => void
  /**
   * This is the ride that just ended: the finish screen. The header says the
   * ride is saved, a PR is written out under it, and Download FIT is in the
   * top bar with the ride's other buttons, not on the page.
   */
  finished?: boolean
  /** The rider has come straight from End Ride: the stats enter and the charts draw in, once. */
  arrive?: boolean
  /** The arrival has been taken: opening this page again plays nothing. */
  onArrived?: () => void
  strava: StravaState
  /** What became of this ride on Strava since the page opened. Undefined: what is saved with the ride. */
  mark: StravaMark | null | undefined
  /** This ride is on its way to Strava now. */
  sending: boolean
  /** The Strava post is open over the summary. */
  posting: boolean
  onPost: (uploadId: string | null, words: { name: string; note: string }) => void
  /** Notices about the ended ride, shown above the panel on the finish screen. */
  notice?: ReactNode
}

const CONFIRM_MS = 3000
/** The end of every ride: the rider on the road. In the light the ride started in, as the riding world keeps it. */
const FINISH_COVER = 'finish'
/** On arrival each stat enters this long after the one before it. */
const ARRIVE_STAGGER_MS = 40

/** The one-time enter of the `i`th stat on arrival, or nothing. */
function enterAt(on: boolean, i: number): { className?: string; style?: CSSProperties } {
  return on ? { className: 'ww-enter', style: { '--ww-enter-delay': `${i * ARRIVE_STAGGER_MS}ms` } as CSSProperties } : {}
}

/**
 * One finished ride: its numbers, a line each for power, cadence, heart rate
 * and elevation over moving time, time in each power zone, and its power
 * bests. A side trip from Home. Everything is read from the saved samples;
 * the totals are the FIT file's own.
 */
export function RideSummaryPage({ rideId, s, onBack, onDeleted, finished = false, arrive = false, onArrived, strava, mark: newMark, sending, posting, onPost, notice }: RideSummaryPageProps) {
  /** undefined: reading. null: no such finished ride. */
  const [detail, setDetail] = useState<RideDetail | null | undefined>(undefined)
  const [history, setHistory] = useState<RideSummary[] | null>(peekHistory)
  /** Every ride has been read this visit, the one on screen included: its PRs are known. */
  const [historyRead, setHistoryRead] = useState(false)
  /** Taken once when the page opens, so nothing plays again on a later draw or a later visit. */
  const [arriving] = useState(arrive)
  useEffect(() => {
    if (arriving) onArrived?.()
    // Once, when the page opens.
  }, [])
  const backName = useBackName(href('home'))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [picture, setPicture] = useState<PictureOfRide | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [now] = useState(() => Date.now())
  const ftpW = s.profile.ftpW

  useEffect(() => {
    let live = true
    setDetail(undefined)
    loadRideDetail(rideId, ftpW)
      .then((d) => live && setDetail(d))
      .catch((err) => {
        console.error('Could not read the ride:', err)
        if (live) setDetail(null)
      })
    // The PR tags need every ride's bests; this is a memory read after Home has been open.
    loadHistory()
      .then((all) => {
        if (!live) return
        setHistory(all)
        setHistoryRead(true)
      })
      .catch(() => live && setHistoryRead(true))
    return () => {
      live = false
    }
  }, [rideId, ftpW])

  useEffect(() => {
    if (!confirmDelete) return
    const t = setTimeout(() => setConfirmDelete(false), CONFIRM_MS)
    return () => clearTimeout(t)
  }, [confirmDelete])

  // They set out to race who they were: how that went, once it is the ride that just ended.
  const raceRoad = s.course?.course ?? null
  const race = useMemo(() => {
    const on = finished && detail && raceRoad && raceRoad.id === detail.ride.courseId ? raceOn(raceRoad.id, detail.ride.startOffsetM ?? 0) : null
    return on && detail && raceRoad ? raceResult(on, raceRoad, riderParams(s.profile), detail.samples) : null
  }, [finished, detail, raceRoad, s.profile])
  // Only a ride made on a real trainer can go to Strava.
  const real = detail?.ride.origin === 'trainer' && !s.fake && !isDemo()
  useEffect(() => {
    if (real) void link.checkSetup()
  }, [real])

  const gains = useMemo(() => (history ? prGainsOf(history, rideId) : []), [history, rideId])
  const prs = useMemo(() => gains.map((g) => g.win), [gains])

  // The finish screen waits for the PRs too, so the "New best" lines never push the page down after it has drawn.
  if (detail === undefined || (finished && detail !== null && !historyRead)) return <p className="pg-page pg-wait">Loading ride</p>
  if (detail === null) {
    return (
      <div className="pg-page pg-wait">
        <h1>Ride not found</h1>
        <p className="text-fg-muted">This ride is not saved in this browser. It may have been deleted, or it was never ended.</p>
        {/* On the finish screen the top bar still has the ended ride's primary. */}
        <Button variant={finished ? 'secondary' : 'primary'} onClick={onBack}>
          ← {backName}
        </Button>
      </div>
    )
  }

  const t = detail.totals
  /** The ride that just ended was an FTP test with a result: that is what the top of the page is about. */
  const live = finished ? s.workout?.rampTest : null
  const test = live?.ended && live.ftpW !== null && live.bestW !== null ? live : null
  const { day, time } = dateOf(t.startT, now)
  const snap = detail.ride.workoutSnapshot as { name?: unknown } | null | undefined
  const savedName = snap && typeof snap.name === 'string' ? snap.name.trim().slice(0, 80) : undefined
  const setup = setupOf(s, {
    courseId: detail.ride.courseId,
    workoutId: detail.ride.workoutId,
    workoutName: savedName,
  })
  const totalS = detail.powerW.length
  const paused = t.elapsedMs - t.timerMs
  const zoneMax = Math.max(1, ...detail.zoneS)

  const onDelete = () => {
    if (!confirmDelete) return setConfirmDelete(true)
    setConfirmDelete(false)
    deleteRide(rideId)
      .then(() => {
        onDeleted?.(rideId)
        onBack()
      })
      .catch((err) => {
        console.error('Could not delete the ride:', err)
        setMessage('Could not delete this ride.')
      })
  }

  const onDownload = () => {
    setMessage(null)
    try {
      downloadFit(detail.samples, detail.samples[0].t)
    } catch (err) {
      console.error('FIT export failed:', err)
      setMessage('Could not build the FIT file. The ride is still saved in this browser.')
    }
  }

  const workout = s.workouts.find((w) => w.id === detail.ride.workoutId)
  const name = detail.ride.workoutId ? shortName(workout?.name ?? savedName ?? 'Workout') : 'Free ride'
  const course = setup.split(' · ')[0]
  const minutes = `${Math.max(1, Math.round(t.timerMs / 60000))} min`
  const output = Math.round(t.workJ / 1000).toLocaleString()
  const light = dayOrNight(new Date(detail.ride.startedAt))
  const cover = (!finished && workout && coversFor(s.workouts).get(workout.id)) || FINISH_COVER
  /** The longest stretch with a new best: the one worth the most. */
  const gain = gains.length > 0 ? gains[gains.length - 1] : null
  const stats = [
    { value: String(Math.round(t.avgPowerW)), label: 'avg watts' },
    { value: String(Math.round(t.maxPowerW)), label: 'max watts' },
    { value: String(Math.round(t.avgCadenceRpm)), label: 'avg rpm' },
    { value: miles(t.distanceM, 1), label: 'miles' },
    ...(detail.hasAltitude ? [{ value: feet(t.ascentM), label: 'feet climbed' }] : []),
    ...(t.avgHeartRateBpm !== null ? [{ value: String(Math.round(t.avgHeartRateBpm)), label: 'avg bpm' }] : []),
    ...(t.maxHeartRateBpm !== null ? [{ value: String(Math.round(t.maxHeartRateBpm)), label: 'max bpm' }] : []),
  ]

  const mark = newMark === undefined ? cleanStravaMark(detail.ride.strava) : newMark
  const onStrava = !!mark?.activityId || mark?.duplicate === true
  const activity = mark?.activityId ? activityUrl(mark.activityId) : null
  /** Nothing goes to Strava while a ride is recorded. Hidden until the server says Strava is set up; a post that is already open stays. */
  const canPost = real && s.phase !== 'riding' && (posting || onStrava || !!strava.athlete || strava.setup === 'on')
  const climbed = detail.hasAltitude && t.ascentM >= 1
  const four = [
    { value: miles(t.distanceM, 1), label: 'miles' },
    { value: hms(t.timerMs), label: 'time' },
    { value: String(Math.round(t.avgPowerW)), label: 'avg watts' },
    climbed ? { value: feet(t.ascentM), label: 'feet up' } : { value: output, label: 'kJ' },
  ]

  const onPicture = () => {
    setMessage(null)
    const date = new Date(t.startT).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })
    setPicture({
      courseId: detail.ride.courseId ?? null,
      fileName: fitFileName(t.startT).replace(/\.fit$/, '.jpg'),
      model: {
        title: name,
        date,
        place: course,
        stats: four,
        samples: detail.samples,
        ftpW: detail.zoneFtpW,
      },
      poster: {
        cover: coverUrl(cover, light, true),
        date,
        title: finished ? 'Arrivo.' : name,
        facts: finished ? [name, minutes, course] : [minutes, course],
        output,
        stats,
        powerW: detail.powerW,
        ftpW: detail.zoneFtpW,
      },
    })
  }

  return (
    <div className="pg-page">
      {posting && canPost && (
        <PostRide detail={detail} stats={four} name={cleanName(detail.ride.name)} strava={strava} mark={mark} sending={sending} onPost={onPost} onPicture={onPicture} onClose={() => goBack(summaryHref(rideId))} />
      )}
      {picture && <RidePictureCard ride={picture} onClose={() => setPicture(null)} />}
      {test ? (
        <TestFinish s={s} test={test} detail={detail} notice={notice} message={message} arriving={arriving} onPicture={onPicture} />
      ) : (
      <section aria-label="Ride summary" className="pg-hero pg-hero-full pg-summary">
        <img className="pg-hero-pic" {...heroCover(cover, light)} alt="" />
        <div className="pg-veil" data-light={light} aria-hidden />
        {/* On the picture, so a failed upload is seen without scrolling. */}
        {notice && <div className="pg-notice">{notice}</div>}
        <div className="pg-hero-in">
          <div className="pg-hero-copy">
            {!finished && (
              <button type="button" className="pg-back" onClick={onBack}>
                ← {backName}
              </button>
            )}
            <span className="pg-eyebrow">{finished ? 'Ride saved' : `${day}, ${time}`}</span>
            <h1>{race && race.mineMi > race.theirsMi ? `You beat ${race.name}.` : finished ? 'Arrivo.' : name}</h1>
            <p className="pg-facts">
              {finished && <span>{race ? `Race against ${race.name}` : name}</span>}
              <span>{hms(t.timerMs)}</span>
              {course && <span>{course}</span>}
            </p>
            {race && (
              <p className="pg-facts">
                <span>20 minutes up {RACE_COURSE.name}</span>
                <span>You {race.mineMi.toFixed(2)} mi</span>
                <span>
                  {race.name} {race.theirsMi.toFixed(2)} mi
                </span>
              </p>
            )}
            <div className="pg-actions">
              {canPost && !onStrava && (
                <button type="button" className="pg-cta" onClick={() => goPost(rideId)}>
                  {sending ? 'Posting to Strava' : 'Post to Strava'}
                </button>
              )}
              <button type="button" className={canPost && !onStrava ? 'pg-ghost' : 'pg-cta'} onClick={onPicture}>
                Save as a picture
              </button>
              {/* The ride that just ended has its Download FIT in the top bar, with New ride. */}
              {!finished && (
                <button type="button" className="pg-ghost" onClick={onDownload}>
                  Download FIT
                </button>
              )}
            </div>
            <span className="pg-said" role="status">
              {message ??
                (canPost &&
                  (onStrava ? (
                    <span className="pg-strava">
                      On Strava
                      {activity && (
                        <a className="ww-link" href={activity} target="_blank" rel="noopener noreferrer">
                          View on Strava
                        </a>
                      )}
                    </span>
                  ) : (
                    strava.athlete && <span className="pg-strava">Strava connected{strava.athlete === 'your Strava account' ? '' : `, ${strava.athlete}`}</span>
                  )))}
            </span>
          </div>
          <div className="pg-output">
            {/* A race is won by the gap. The output goes in the strip. */}
            <span className="pg-eyebrow">{race ? `${race.mineMi >= race.theirsMi ? 'Ahead of' : 'Behind'} ${race.name} after 20 minutes` : 'Total output'}</span>
            <b>
              <Rolling value={race ? Math.abs(race.mineMi - race.theirsMi).toFixed(2) : output} roll={arriving} />
              <small>{race ? 'mi' : 'kJ'}</small>
            </b>
            {/* Its room is kept while the other rides are read, so the number never jumps. */}
            <span className="pg-gain" data-none={!gain || undefined}>
              {gain ? `New best ${BEST_LABEL[gain.win]}: ${gain.w} W, up ${gain.w - gain.prevW}` : '\u00a0'}
            </span>
          </div>
        </div>
        <div className="pg-strip">
          {(race ? [{ label: 'kJ', value: output }, ...stats] : stats).map((x, i) => (
            <span key={x.label} {...enterAt(arriving, i)}>
              <b>{x.value}</b>
              {x.label}
            </span>
          ))}
        </div>
        <PowerSkyline powerW={detail.powerW} ftpW={detail.zoneFtpW} draw={arriving} />
      </section>
      )}

      <div className="pg-body">
        <section className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h2>The ride</h2>
            <p className="text-fg-muted">
              Over moving time{paused >= 1000 ? `; ${hms(paused)} of pauses left out` : ''}.
              {detail.lapStarts.length > 0 ? ' The faint lines are the workout intervals.' : ''}
            </p>
          </div>
          <RideCharts detail={detail} drawIn={arriving} />
        </section>

        <section className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h2>Time in zone</h2>
            <p className="text-fg-muted">
              {detail.ownFtp
                ? `Each second by its power, in the zones for the FTP you rode it at, ${detail.zoneFtpW} W.`
                : `Each second by its power, in the zones for your FTP of ${detail.zoneFtpW} W today.`}
            </p>
          </div>
          <div className="ww-zone-bars" role="table" aria-label="Time in each power zone">
            {ZONES.map((z, i) => {
              const sec = detail.zoneS[i]
              return (
                <div key={z.zone} role="row" className="contents">
                  <span role="rowheader" className="flex items-center gap-2 font-mono text-mono text-fg">
                    <span aria-hidden className="h-3 w-3 rounded-sm" style={{ background: `var(--ww-z${z.zone})` }} />Z{z.zone}
                  </span>
                  <span role="cell" className="text-fg">
                    {z.name}
                  </span>
                  <span role="presentation" className="h-3">
                    <span className="block h-3 rounded-sm" style={{ width: `${(sec / zoneMax) * 100}%`, background: `var(--ww-z${z.zone})` }} />
                  </span>
                  <span role="cell" className="text-right font-semibold whitespace-nowrap text-fg tabular-nums">
                    {hms(sec * 1000)}
                  </span>
                  <span role="cell" className="text-right font-mono text-mono whitespace-nowrap text-fg-muted">
                    {Math.round((sec / totalS) * 100)}%
                  </span>
                </div>
              )
            })}
          </div>
        </section>

        <section className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h2>Power bests</h2>
            <p className="text-fg-muted">This ride's best average power over each stretch, with no stop in it. PR: it beat every earlier ride.</p>
          </div>
          <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
            {BEST_WINDOWS_S.map((win: BestWindow) => {
              const w = detail.bests[win]
              return (
                <div key={win} className="flex flex-col items-start gap-2">
                  <Stat label={BEST_LABEL[win]} value={w === null ? '--' : String(Math.round(w))} unit={w === null ? undefined : 'W'} dim={w === null} />
                  {prs.includes(win) ? <PrChip windows={[win]} /> : <span className="font-mono text-mono text-fg-subtle">{w === null ? 'ride too short' : ' '}</span>}
                </div>
              )
            })}
          </div>
        </section>

        <div>
          <Button variant={confirmDelete ? 'danger' : 'secondary'} onClick={onDelete}>
            {confirmDelete ? 'Confirm delete' : 'Delete this ride'}
          </Button>
        </div>
      </div>
    </div>
  )
}
