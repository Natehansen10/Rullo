import { useState, type ReactNode } from 'react'
import { ride } from '../hooks/useRide'
import { go } from '../hooks/useRoute'
import { useRiderLook } from '../hooks/useRiderLook'
import { dayOrNight } from '../lib/daylight'
import { loadFtpHistory } from '../lib/ftpHistory'
import { hasSavedProfile } from '../lib/profile'
import type { RampTestLive, RideSnapshot } from '../lib/ride'
import type { RideDetail } from '../lib/rideDetail'
import { hms } from '../lib/rideFormat'
import { RAMP_TEST_FTP_SHARE, TEST20_FTP_SHARE } from '../lib/workout'
import { RiderAndGhosts } from './RiderAndGhosts'
import { Rolling } from './Rolling'

/** Watts either way that two tests can differ by and mean the same. */
const SAME_W = 2

/**
 * The top of the finish screen after an FTP test: the new number, whose it
 * beats, and one choice, to use it or not. Nothing changes the FTP but that.
 */
export function TestFinish({
  s,
  test,
  detail,
  notice,
  message,
  arriving,
  onPicture,
}: {
  s: RideSnapshot
  test: RampTestLive
  detail: RideDetail
  notice?: ReactNode
  message: string | null
  arriving: boolean
  onPicture: () => void
}) {
  const { look } = useRiderLook()
  const ftpW = test.ftpW ?? 0
  /** The FTP before the test, and the month it is from. Taken as the page opens: using the new one must not change what it says. */
  const [before] = useState(() => {
    const list = loadFtpHistory()
    const mine = test.applied ? list.pop() : undefined
    const last = list[list.length - 1]
    const d = last && last.source !== 'guess' ? new Date(last.t) : null
    const today = new Date()
    const here = !!d && d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear()
    return {
      // Never set: the number the app began with says nothing about them.
      w: hasSavedProfile() ? (mine?.fromW ?? s.profile.ftpW) : null,
      when: d ? (here ? 'earlier this month' : d.toLocaleDateString([], { month: 'long', ...(d.getFullYear() === today.getFullYear() || today.getTime() - d.getTime() < 300 * 86_400_000 ? {} : { year: 'numeric' }) })) : null,
      here,
    }
  })
  const [kept, setKept] = useState(false)
  const up = before.w === null ? null : ftpW - before.w
  /** A watt or two is the same legs: the test says keep going, not start over. */
  const same = up !== null && Math.abs(up) <= SAME_W
  const settled = test.applied || kept || same
  const who = before.here ? 'yourself' : before.when
  const title =
    same ? 'Right where you were.' : up === null || !who ? 'Now it is measured.' : up > 0 ? `You just passed ${who}.` : before.here ? 'Not today.' : `${before.when} stays ahead, for now.`
  const text = test.applied
    ? 'Saved. Every workout now follows it.'
    : kept
      ? `Your workouts stay at ${before.w} W.`
      : up === null
        ? 'Use it, and every workout is made for you.'
        : same
          ? `${up === 0 ? 'The same FTP as before' : `Within ${Math.abs(up)} W of before`}. ${test.steady ? 'Something left at the end? Make it harder next time, and the number moves.' : 'Your workouts already fit you.'}`
          : up > 0
            ? `Up ${up} W. Use it, and every workout moves up with you.`
            : `Down ${-up} W. Heat, sleep and a hard week all count, so one low test is no verdict. Use it if your workouts have felt too hard.`
  const past = up !== null && who && !same ? (up > 0 ? 'one' : 'ahead') : 'none'
  const use = (
    <button type="button" className={up === null || up > 0 ? 'pg-cta' : 'pg-ghost'} onClick={ride.applyTestFtp}>
      Use {ftpW} W
    </button>
  )
  const keep = before.w !== null && (
    <button type="button" className={up !== null && up < 0 ? 'pg-cta' : 'pg-ghost'} onClick={() => setKept(true)}>
      Keep {before.w} W
    </button>
  )
  const w = s.workout
  const cool = w?.intervals[w.intervals.length - 1]
  /** Seconds from the end of the warm-up to the end of the test. */
  const effortS = w && cool && !test.steady ? detail.samples.filter((x) => x.workoutS !== undefined && x.workoutS >= w.intervals[1].startS && x.workoutS < cool.startS).length : null
  const light = dayOrNight(new Date(detail.ride.startedAt))
  return (
    <section className="pg-fit-hero pg-fit-done" aria-label="Your test">
      <RiderAndGhosts past={past} tags={past === 'none' ? [] : [{ name: before.here ? 'You, earlier' : `You in ${before.when}`, fact: `${before.w} W` }]} outfit={look} light={light} />
      {notice && <div className="pg-notice">{notice}</div>}
      <div className="pg-fit-copy">
        <h1>{title}</h1>
        <p className="pg-fit-watts">
          <Rolling value={String(ftpW)} roll={arriving} />
          <small>W FTP</small>
        </p>
        <p role="status">{text}</p>
        <div className="pg-actions">
          {settled ? (
            <>
              <button type="button" className="pg-cta" onClick={() => go('fitness')}>
                See your fitness
              </button>
              <button type="button" className="pg-ghost" onClick={onPicture}>
                Save as a picture
              </button>
            </>
          ) : up !== null && up < 0 ? (
            <>
              {keep}
              {use}
            </>
          ) : (
            <>
              {use}
              {keep}
            </>
          )}
        </div>
        {message && <span className="pg-said">{message}</span>}
      </div>
      <div className="pg-strip">
        <span>
          <b>{test.bestW}</b>
          {test.steady ? 'watts, the whole way' : 'watts, best minute'}
        </span>
        <span>
          <b>{Math.round((test.steady ? TEST20_FTP_SHARE : RAMP_TEST_FTP_SHARE) * 100)}%</b>of that is your FTP, an estimate
        </span>
        {detail.totals.maxHeartRateBpm !== null && (
          <span>
            <b>{Math.round(detail.totals.maxHeartRateBpm)}</b>top heart rate
          </span>
        )}
        {effortS !== null && effortS > 0 && (
          <span>
            <b>{hms(effortS * 1000)}</b>to the end
          </span>
        )}
        <span>
          <b>{Math.round(detail.totals.workJ / 1000).toLocaleString()}</b>kJ
        </span>
      </div>
    </section>
  )
}
