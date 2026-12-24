import { useEffect, useMemo, useState } from 'react'
import { coversFor, coverUrl } from '../../lib/covers'
import { BEST_LABEL, BEST_WINDOWS_S, bestHolders, loadHistory, peekHistory, prsByRide, totalsOf, type RideSummary } from '../../lib/history'
import { FEET_PER_METER, METERS_PER_MILE } from '../../lib/physics'
import type { RideSnapshot } from '../../lib/ride'
import { dateOf, feet, hms, miles } from '../../lib/rideFormat'
import { trainingDays } from '../../lib/training'
import { summaryHref } from '../../hooks/useRoute'
import { useToday } from '../../hooks/useToday'
import { Skyline } from './Skyline'
import { levelOf, Shelf, shortName, WorkoutCard } from './WorkoutCard'

const DAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

export function HomeNext({ s, riderName, onRide, onSetup, onOpen }: { s: RideSnapshot; riderName: string | null; onRide: () => void; onSetup: () => void; onOpen: (id: string) => void }) {
  const [rides, setRides] = useState<RideSummary[] | null>(peekHistory)
  useEffect(() => {
    void loadHistory().then(setRides)
  }, [s.phase])
  const today = useToday()
  const covers = useMemo(() => coversFor(s.workouts), [s.workouts])
  const w = s.workout
  const opt = w ? s.workouts.find((x) => x.id === w.workout.id) : null
  const c = s.course?.course ?? null
  const week = useMemo(() => trainingDays(rides ?? [], today).slice(-7), [rides, today])
  const sum = week.reduce((a, d) => ({ n: a.n + d.rides, ms: a.ms + d.movingMs, j: a.j + (d.workJ ?? 0) }), { n: 0, ms: 0, j: 0 })
  const totals = rides ? totalsOf(rides) : null
  const bests = rides ? bestHolders(rides) : null
  const prs = rides ? prsByRide(rides) : null
  const quick = s.workouts.filter((x) => x.durationS <= 1200 && !x.rampTest)
  const build = s.workouts.filter((x) => x.tag === 'medium' && x.durationS > 1200)
  const hard = s.workouts.filter((x) => x.tag === 'hard' && x.durationS > 1200)
  const days = useMemo(() => trainingDays(rides ?? [], today), [rides, today])
  const most = Math.max(1, ...days.map((d) => d.movingMs))
  const now = Date.now()

  const shelf = (title: string, list: typeof s.workouts) =>
    list.length > 0 && (
      <Shelf title={title} action={<button type="button" className="nx-more" onClick={onSetup}>See all</button>}>
        {list.slice(0, 8).map((x) => (
          <WorkoutCard key={x.id} w={x} cover={covers.get(x.id)!} ftpW={s.profile.ftpW} onOpen={() => onOpen(x.id)} />
        ))}
      </Shelf>
    )

  return (
    <div className="nx-page">
      <section className="nx-hero nx-hero-home" aria-label="Next ride">
        <img className="nx-hero-pic" src={coverUrl('start', true)} alt="" />
        <div className="nx-veil" aria-hidden />
        <div className="nx-hero-in">
          <div className="nx-hero-copy">
            <span className="nx-eyebrow">{riderName ? `Ready when you are, ${riderName}` : 'Ready when you are'}</span>
            <h1>{w ? shortName(w.workout.name) : 'Free ride'}</h1>
            <p className="nx-facts">
              {w && <span>{Math.round(w.totalS / 60)} min</span>}
              {opt && levelOf(opt) && <span>{levelOf(opt)}</span>}
              <span>{c?.name ?? 'Flat road'}</span>
              {c && <span>{(c.lengthM / METERS_PER_MILE).toFixed(0)} mi</span>}
              {c && <span>{Math.round(c.ascentM * FEET_PER_METER).toLocaleString()} ft</span>}
            </p>
            <div className="nx-actions">
              <button type="button" className="nx-cta" onClick={onRide}>
                Ride
              </button>
              <button type="button" className="nx-ghost" onClick={onSetup}>
                Change
              </button>
            </div>
          </div>
          <div className="nx-week">
            <span className="nx-eyebrow">Last 7 days</span>
            <div className="nx-week-days">
              {week.map((d) => (
                <span key={d.key} data-on={d.rides > 0 || undefined} data-today={d.today || undefined}>
                  <i />
                  {DAY[new Date(d.start).getDay()]}
                </span>
              ))}
            </div>
            <div className="nx-week-nums">
              <span><b>{sum.n}</b>rides</span>
              <span><b>{hms(sum.ms).replace(/:\d\d$/, '')}</b>hours</span>
              <span><b>{Math.round(sum.j / 1000).toLocaleString()}</b>kJ</span>
            </div>
          </div>
        </div>
        {w && <Skyline intervals={w.intervals} ftpW={s.profile.ftpW} totalS={w.totalS} />}
      </section>

      <div className="nx-body">
        {shelf('Under 20 minutes', quick)}
        {shelf('Build your engine', build)}

        {rides && rides.length > 0 && (
          <Shelf title="Your last rides">
            {rides.slice(0, 8).map((r) => {
              const wo = s.workouts.find((x) => x.id === r.workoutId)
              return (
                <a key={r.id} className="nx-card nx-ride" href={summaryHref(r.id)}>
                  <span className="nx-card-pic">
                    <img src={coverUrl((wo && covers.get(wo.id)) || 'd2')} alt="" loading="lazy" />
                    <span className="nx-ride-out">
                      <b>{Math.round((r.workJ ?? 0) / 1000).toLocaleString()}</b>
                      kJ
                    </span>
                    {prs?.has(r.id) && r.id === [...prs.keys()].sort((a, b) => rides.findIndex((x) => x.id === a) - rides.findIndex((x) => x.id === b))[0] && <span className="nx-pr">New best {prs.get(r.id)!.map((x) => BEST_LABEL[x]).slice(-1)}</span>}
                  </span>
                  <span className="nx-card-name">{wo ? shortName(wo.name) : 'Free ride'}</span>
                  <span className="nx-card-meta">
                    {dateOf(r.startedAt, now).day} · {Math.round(r.movingMs / 60000)} min · {Math.round(r.avgPowerW)} W
                  </span>
                </a>
              )
            })}
          </Shelf>
        )}

        {totals && totals.rides > 0 && (
          <section className="nx-train" aria-label="Training">
            <div className="nx-shelf-head">
              <h2>Your season</h2>
            </div>
            <div className="nx-totals">
              <span><b>{totals.rides}</b>rides</span>
              <span><b>{Math.round(totals.movingMs / 3600000)}</b>hours</span>
              <span><b>{miles(totals.distanceM, 0)}</b>miles</span>
              <span><b>{feet(totals.ascentM)}</b>feet climbed</span>
            </div>
            <div className="nx-days" role="img" aria-label="Riding time by day, last 6 weeks">
              {days.map((d) => (
                <span key={d.key} data-on={d.rides > 0 || undefined} data-today={d.today || undefined} style={{ '--h': d.movingMs / most } as React.CSSProperties} />
              ))}
            </div>
            <div className="nx-bests">
              {BEST_WINDOWS_S.map((win) => (
                <span key={win}>
                  <i>Best {BEST_LABEL[win]}</i>
                  <b>{bests?.[win] ? Math.round(bests[win].w) : '--'}<small> W</small></b>
                  <em>{bests?.[win] ? dateOf(bests[win].startedAt, now).day : ''}</em>
                </span>
              ))}
            </div>
          </section>
        )}
        {shelf('Go hard', hard)}
      </div>
    </div>
  )
}
