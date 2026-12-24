import { useMemo, useState } from 'react'
import { coversFor, coverUrl } from '../../lib/covers'
import type { RideSnapshot } from '../../lib/ride'
import { targetPct, ZONES, zoneAt } from '../../lib/workout'
import { CardProfile } from '../CoursePicker'
import { Skyline } from './Skyline'
import { levelOf, minutes, shortName, WorkoutCard } from './WorkoutCard'

const LENGTHS = [
  { id: 'any', label: 'Any length', lo: 0, hi: Infinity },
  { id: '15', label: '15 min', lo: 0, hi: 1200 },
  { id: '30', label: '30 min', lo: 1200, hi: 2220 },
  { id: '45', label: '45 min', lo: 2220, hi: 3000 },
  { id: '60', label: '60 min', lo: 3000, hi: 4800 },
  { id: '90', label: '90+ min', lo: 4800, hi: Infinity },
] as const
const LEVELS = ['Easy', 'Medium', 'Hard'] as const

interface Props {
  s: RideSnapshot
  detail: string | null
  onDetail: (id: string | null) => void
  onRide: (id: string) => void
  onCopy: (id: string) => void
  onNew: () => void
  onStageCourse: (id: string | null) => void
}

/** Workouts as a wall of places to ride. Opening one fills the screen with its picture. */
export function LibraryNext({ s, detail, onDetail, onRide, onCopy, onNew, onStageCourse }: Props) {
  const [len, setLen] = useState<string>('any')
  const [level, setLevel] = useState<string | null>(null)
  const covers = useMemo(() => coversFor(s.workouts), [s.workouts])
  const w = detail ? s.workouts.find((x) => x.id === detail) : null
  if (w) return <WorkoutNext s={s} id={w.id} cover={covers.get(w.id)!} onBack={() => onDetail(null)} onRide={onRide} onCopy={onCopy} onStageCourse={onStageCourse} />

  const L = LENGTHS.find((x) => x.id === len)!
  const shown = s.workouts.filter((x) => (len === 'any' || (x.durationS > L.lo && x.durationS <= L.hi)) && (!level || levelOf(x) === level))
  return (
    <div className="nx-page nx-library">
      <section className="nx-hero nx-hero-band">
        <img className="nx-hero-pic" src={coverUrl('d4', true)} alt="" />
        <div className="nx-veil" aria-hidden />
        <div className="nx-hero-in">
          <div className="nx-hero-copy">
            <h1>Workouts</h1>
          </div>
          <button type="button" className="nx-ghost" onClick={onNew}>
            Build your own
          </button>
        </div>
      </section>
      <div className="nx-body">
        <div className="nx-filters">
          {LENGTHS.map((x) => (
            <button key={x.id} type="button" aria-pressed={len === x.id} onClick={() => setLen(x.id)}>
              {x.label}
            </button>
          ))}
          <i />
          {LEVELS.map((x) => (
            <button key={x} type="button" aria-pressed={level === x} onClick={() => setLevel(level === x ? null : x)}>
              {x}
            </button>
          ))}
          <span>{shown.length} workouts</span>
        </div>
        <div className="nx-grid">
          {shown.map((x) => (
            <WorkoutCard key={x.id} w={x} cover={covers.get(x.id)!} ftpW={s.profile.ftpW} onOpen={() => onDetail(x.id)} />
          ))}
        </div>
      </div>
    </div>
  )
}

function WorkoutNext({ s, id, cover, onBack, onRide, onCopy, onStageCourse }: { s: RideSnapshot; id: string; cover: string; onBack: () => void; onRide: (id: string) => void; onCopy: (id: string) => void; onStageCourse: (id: string | null) => void }) {
  const w = s.workouts.find((x) => x.id === id)!
  const ftp = s.profile.ftpW
  const totalS = Math.max(1, w.durationS)
  const staged = s.staged.course?.course.id ?? null
  /** Planned minutes in each zone. */
  const zones = useMemo(() => {
    const out = ZONES.map(() => 0)
    for (const iv of w.intervals) out[zoneAt((targetPct(iv.from, ftp) + targetPct(iv.to, ftp)) / 2, ftp) - 1] += iv.durS
    return out
  }, [w, ftp])
  const kj = Math.round(w.intervals.reduce((a, iv) => a + (((targetPct(iv.from, ftp) + targetPct(iv.to, ftp)) / 200) * ftp * iv.durS) / 1000, 0))
  return (
    <div className="nx-page">
      <section className="nx-hero nx-hero-full nx-detail">
        <img className="nx-hero-pic" src={coverUrl(cover, true)} alt="" />
        <div className="nx-veil" aria-hidden />
        <div className="nx-hero-in">
          <div className="nx-hero-copy">
            <button type="button" className="nx-back" onClick={onBack}>
              ← Workouts
            </button>
            <h1>{shortName(w.name)}</h1>
            <p className="nx-facts">
              <span>{minutes(w)}</span>
              {levelOf(w) && <span>{levelOf(w)}</span>}
              <span>{kj} kJ</span>
              <span>{w.intervals.length} intervals</span>
            </p>
            <div className="nx-actions">
              <button type="button" className="nx-cta" onClick={() => onRide(w.id)}>
                Ride this
              </button>
              <button type="button" className="nx-ghost" onClick={() => onCopy(w.id)}>
                Edit a copy
              </button>
            </div>
          </div>
          <div className="nx-roads" role="radiogroup" aria-label="Road">
            <span className="nx-eyebrow">Ride it on</span>
            <button type="button" role="radio" aria-checked={!staged} onClick={() => onStageCourse(null)}>
              <span className="nx-road-line" />
              <b>Flat road</b>
              <i>no hills</i>
            </button>
            {s.courses.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={staged === c.id} onClick={() => onStageCourse(c.id)}>
                <CardProfile points={c.profile} />
                <b>{c.name}</b>
                <i>
                  {c.lengthMi.toFixed(0)} mi · {Math.round(c.ascentFt).toLocaleString()} ft
                </i>
              </button>
            ))}
          </div>
        </div>
        <Skyline intervals={w.intervals} ftpW={ftp} totalS={totalS} labels />
      </section>
      <div className="nx-body nx-detail-body">
        <div>
          <h2>The plan</h2>
          <p>{w.description}</p>
        </div>
        <div className="nx-zones">
          {ZONES.map(
            (z, i) =>
              zones[i] > 0 && (
                <span key={z.zone}>
                  <i>Z{z.zone}</i>
                  <em>{z.name}</em>
                  <u style={{ width: `${(zones[i] / Math.max(...zones)) * 100}%`, background: `var(--ww-z${z.zone})` }} />
                  <b>{Math.round(zones[i] / 60)} min</b>
                </span>
              ),
          )}
        </div>
      </div>
    </div>
  )
}
