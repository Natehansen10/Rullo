import { summaryHref } from '../hooks/useRoute'
import { cardCover } from '../lib/covers'
import { dayOrNight } from '../lib/daylight'
import { BEST_LABEL, type BestWindow, type RideSummary } from '../lib/history'
import type { WorkoutOption } from '../lib/ride'
import { dateOf } from '../lib/rideFormat'
import { shortName } from './WorkoutCard'

/** The picture on a ride with no workout. */
const FREE_COVER = 'd2'
export const kj = (j: number) => Math.round(j / 1000).toLocaleString()

/** A finished ride as a card: its picture by the hour it was ridden, its work, and its summary on a click. */
export function RideCard({ r, workouts, covers, now, best }: { r: RideSummary; workouts: WorkoutOption[]; covers: Map<string, string>; now: number; /** The best it set, when the card should say so. */ best?: BestWindow }) {
  const w = workouts.find((x) => x.id === r.workoutId)
  return (
    <a className="pg-card" href={summaryHref(r.id)}>
      <span className="pg-card-pic">
        <img {...cardCover((w && covers.get(w.id)) || FREE_COVER, dayOrNight(new Date(r.startedAt)))} alt="" loading="lazy" draggable={false} />
        {r.workJ !== undefined && (
          <span className="pg-ride-out">
            <b>{kj(r.workJ)}</b> kJ
          </span>
        )}
        {best && <span className="pg-pr">New best {BEST_LABEL[best]}</span>}
      </span>
      <span className="pg-card-name">{r.workoutId ? shortName(w?.name ?? r.workoutName ?? 'Workout') : 'Free ride'}</span>
      <span className="pg-card-meta">
        {dateOf(r.startedAt, now).day} · {Math.round(r.movingMs / 60000)} min · {Math.round(r.avgPowerW)} W
      </span>
    </a>
  )
}
