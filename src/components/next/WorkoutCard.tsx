import { coverUrl } from '../../lib/covers'
import type { WorkoutOption } from '../../lib/ride'
import { Skyline } from './Skyline'

const LEVEL: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }
export const minutes = (w: WorkoutOption) => (w.rampTest ? 'Test' : `${Math.round(w.durationS / 60)} min`)
export const levelOf = (w: WorkoutOption) => (w.tag ? (LEVEL[w.tag] ?? w.tag) : w.source === 'custom' ? 'Yours' : '')
/** "Quick 15 - Tempo Bursts" is "Tempo Bursts" on a card that already says 15 min. */
export const shortName = (n: string) => n.replace(/^Quick 15 - /, '')

/** One workout: its place in the world, its shape, its name. The whole card is the button. */
export function WorkoutCard({ w, cover, ftpW, onOpen }: { w: WorkoutOption; cover: string; ftpW: number; onOpen: () => void }) {
  return (
    <button type="button" className="nx-card" onClick={onOpen}>
      <span className="nx-card-pic">
        <img src={coverUrl(cover)} alt="" loading="lazy" draggable={false} />
        <Skyline intervals={w.intervals} ftpW={ftpW} totalS={Math.max(1, w.durationS || w.intervals.reduce((a, b) => a + b.durS, 0))} />
      </span>
      <span className="nx-card-name">{shortName(w.name)}</span>
      <span className="nx-card-meta">
        {minutes(w)}
        {levelOf(w) && ` · ${levelOf(w)}`}
      </span>
    </button>
  )
}

export function Shelf({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="nx-shelf" aria-label={title}>
      <div className="nx-shelf-head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="nx-row">{children}</div>
    </section>
  )
}
