import type { CSSProperties } from 'react'
import { useDaylight } from '../hooks/useDaylight'
import { cardCover } from '../lib/covers'
import type { WorkoutOption } from '../lib/ride'
import { Skyline } from './Skyline'

const LEVEL: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }
export const minutes = (w: WorkoutOption) => (w.rampTest ? 'Test' : `${Math.round(w.durationS / 60)} min`)
export const levelOf = (w: WorkoutOption) => (w.tag ? (LEVEL[w.tag] ?? w.tag) : w.source === 'custom' ? 'Yours' : '')
/** "Quick 15 - Tempo Bursts" is "Tempo Bursts" on a card that already says 15 min. */
export const shortName = (n: string) => n.replace(/^Quick 15 - /, '')

/** One workout: its place in the world, its shape, its name. The whole card is the button. */
export function WorkoutCard({
  w,
  cover,
  ftpW,
  onOpen,
  className = '',
  style,
  picture,
}: {
  w: WorkoutOption
  cover: string
  ftpW: number
  onOpen: () => void
  /** For layout moves on the Workout tab (see moveLayout). */
  className?: string
  style?: CSSProperties
  picture?: { className: string; style: CSSProperties }
}) {
  const light = useDaylight()
  return (
    <button type="button" className={`pg-card ${className}`} style={style} data-card={w.id} onClick={onOpen}>
      <span className={`pg-card-pic ${picture?.className ?? ''}`} style={picture?.style}>
        <img {...cardCover(cover, light)} alt="" loading="lazy" draggable={false} />
        <Skyline intervals={w.intervals} ftpW={ftpW} totalS={Math.max(1, w.durationS || w.intervals.reduce((a, b) => a + b.durS, 0))} />
      </span>
      <span className="pg-card-name">{shortName(w.name)}</span>
      <span className="pg-card-meta">
        {minutes(w)}
        {levelOf(w) && ` · ${levelOf(w)}`}
      </span>
    </button>
  )
}

export function Shelf({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="pg-shelf" aria-label={title}>
      <div className="pg-shelf-head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="pg-row">{children}</div>
    </section>
  )
}
