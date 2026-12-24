import { useMemo, useState } from 'react'
import { powerBars } from '../lib/powerBars'
import { targetPct, targetWatts, zoneAt, type Interval } from '../lib/workout'

/**
 * A workout drawn as a skyline along the bottom of a picture: each block is
 * its zone's color, lit along the top edge and fading down into the page.
 */
export function Skyline({ intervals, ftpW, totalS, labels = false, className = '' }: { intervals: Interval[]; ftpW: number; totalS: number; labels?: boolean; className?: string }) {
  /** With labels: the block pointed at. Its label stands alone, so a short one can be read. */
  const [at, setAt] = useState<number | null>(null)
  const blocks = useMemo(() => {
    const p = intervals.map((iv) => [targetPct(iv.from, ftpW), targetPct(iv.to, ftpW)] as const)
    const top = Math.max(110, ...p.flat())
    return intervals.map((iv, i) => {
      const x0 = (iv.startS / totalS) * 100
      const x1 = ((iv.startS + iv.durS) / totalS) * 100
      const [a, b] = p[i]
      const zone = zoneAt((a + b) / 2, ftpW)
      return { x0, x1, ya: 100 - (a / top) * 100, yb: 100 - (b / top) * 100, zone, w: Math.round(targetWatts(iv.to, ftpW)), wide: x1 - x0 > 4.2, steady: a === b, time: iv.durS % 60 === 0 ? `${iv.durS / 60} min` : iv.durS < 60 ? `${Math.round(iv.durS)} s` : `${Math.floor(iv.durS / 60)}:${String(Math.round(iv.durS % 60)).padStart(2, '0')}` }
    })
  }, [intervals, ftpW, totalS])
  return (
    <div className={`pg-skyline ${className}`} aria-hidden onPointerLeave={labels ? () => setAt(null) : undefined}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          {[1, 2, 3, 4, 5, 6, 7].map((z) => (
            <linearGradient key={z} id={`pg-z${z}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={`var(--ww-z${z})`} stopOpacity={z === 1 ? 0.55 : 0.94} />
              <stop offset="1" stopColor={`var(--ww-z${z})`} stopOpacity={z === 1 ? 0.2 : 0.4} />
            </linearGradient>
          ))}
        </defs>
        {blocks.map((b, i) => {
          const g = Math.min(0.12, (b.x1 - b.x0) * 0.12)
          return <path key={i} onPointerEnter={labels ? () => setAt(i) : undefined} opacity={at === null || at === i ? 1 : 0.55} vectorEffect="non-scaling-stroke" d={`M${b.x0 + g},100L${b.x0 + g},${b.ya}L${b.x1 - g},${b.yb}L${b.x1 - g},100Z`} fill={`url(#pg-z${b.zone})`} />
        })}
        {blocks.map((b, i) => {
          const g = Math.min(0.12, (b.x1 - b.x0) * 0.12)
          return <path key={`e${i}`} d={`M${b.x0 + g},${b.ya}L${b.x1 - g},${b.yb}`} fill="none" stroke={`var(--ww-z${b.zone})`} strokeWidth={3} vectorEffect="non-scaling-stroke" />
        })}
      </svg>
      {labels &&
        blocks.map(
          (b, i) =>
            (at === null ? b.wide : at === i) && (
              <span key={i} className="pg-skyline-label" style={{ left: `clamp(28px, ${(b.x0 + b.x1) / 2}%, 100% - 28px)`, top: `${Math.min(b.ya, b.yb)}%` }}>
                <b>{b.steady ? b.w : `to ${b.w}`}</b>
                <i>{b.time}</i>
              </span>
            ),
        )}
    </div>
  )
}

const BARS = 220

/** A finished ride's power as the same skyline: every bar in the color of the zone it was ridden in. */
export function PowerSkyline({ powerW, ftpW, draw = false }: { powerW: number[]; ftpW: number; /** Drawn in left to right, the way it was ridden: the finish screen, once. */ draw?: boolean }) {
  const bars = useMemo(() => powerBars(powerW, ftpW, BARS), [powerW, ftpW])
  return (
    <div className={`pg-skyline pg-skyline-power ${draw ? 'pg-skyline-draw' : ''}`} aria-hidden>
      <svg viewBox={`0 0 ${BARS} 100`} preserveAspectRatio="none">
        <defs>
          {[1, 2, 3, 4, 5, 6, 7].map((z) => (
            <linearGradient key={z} id={`pg-p${z}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
              <stop offset="0" stopColor={`var(--ww-z${z})`} stopOpacity="1" />
              <stop offset="1" stopColor={`var(--ww-z${z})`} stopOpacity="0.45" />
            </linearGradient>
          ))}
        </defs>
        {bars.map((b, i) => (
          <rect key={i} x={i + 0.12} width={0.76} y={100 - b.h * 100} height={b.h * 100} fill={`url(#pg-p${b.zone})`} />
        ))}
      </svg>
    </div>
  )
}
