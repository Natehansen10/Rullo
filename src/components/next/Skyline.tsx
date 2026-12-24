import { useMemo } from 'react'
import { targetPct, targetWatts, zoneAt, type Interval } from '../../lib/workout'

/**
 * A workout drawn as a skyline along the bottom of a picture: each block is
 * its zone's color, lit along the top edge and fading down into the page.
 */
export function Skyline({ intervals, ftpW, totalS, labels = false, className = '' }: { intervals: Interval[]; ftpW: number; totalS: number; labels?: boolean; className?: string }) {
  const blocks = useMemo(() => {
    const p = intervals.map((iv) => [targetPct(iv.from, ftpW), targetPct(iv.to, ftpW)] as const)
    const top = Math.max(110, ...p.flat())
    return intervals.map((iv, i) => {
      const x0 = (iv.startS / totalS) * 100
      const x1 = ((iv.startS + iv.durS) / totalS) * 100
      const [a, b] = p[i]
      const zone = zoneAt((a + b) / 2, ftpW)
      return { x0, x1, ya: 100 - (a / top) * 100, yb: 100 - (b / top) * 100, zone, w: Math.round(targetWatts(iv.to, ftpW)), wide: x1 - x0 > 4.2, steady: a === b, min: Math.round(iv.durS / 60) }
    })
  }, [intervals, ftpW, totalS])
  return (
    <div className={`nx-skyline ${className}`} aria-hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          {[1, 2, 3, 4, 5, 6, 7].map((z) => (
            <linearGradient key={z} id={`nx-z${z}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={`var(--ww-z${z})`} stopOpacity={z === 1 ? 0.55 : 0.94} />
              <stop offset="1" stopColor={`var(--ww-z${z})`} stopOpacity={z === 1 ? 0.2 : 0.4} />
            </linearGradient>
          ))}
        </defs>
        {blocks.map((b, i) => {
          const g = Math.min(0.12, (b.x1 - b.x0) * 0.12)
          return <path key={i} vectorEffect="non-scaling-stroke" d={`M${b.x0 + g},100L${b.x0 + g},${b.ya}L${b.x1 - g},${b.yb}L${b.x1 - g},100Z`} fill={`url(#nx-z${b.zone})`} />
        })}
        {blocks.map((b, i) => {
          const g = Math.min(0.12, (b.x1 - b.x0) * 0.12)
          return <path key={`e${i}`} d={`M${b.x0 + g},${b.ya}L${b.x1 - g},${b.yb}`} fill="none" stroke={`var(--ww-z${b.zone})`} strokeWidth={3} vectorEffect="non-scaling-stroke" />
        })}
      </svg>
      {labels &&
        blocks.map(
          (b, i) =>
            b.wide && (
              <span key={i} className="nx-skyline-label" style={{ left: `${(b.x0 + b.x1) / 2}%`, top: `${Math.min(b.ya, b.yb)}%` }}>
                <b>{b.steady ? b.w : `to ${b.w}`}</b>
                <i>{b.min} min</i>
              </span>
            ),
        )}
    </div>
  )
}

/** A finished ride's power as the same skyline: every slice in the color of the zone it was ridden in. */
export function PowerSkyline({ powerW, ftpW, className = '' }: { powerW: number[]; ftpW: number; className?: string }) {
  const N = 220
  const bars = useMemo(() => {
    const out: { y: number; z: number }[] = []
    const size = powerW.length / N
    const avg: number[] = []
    for (let i = 0; i < N; i++) {
      const cut = powerW.slice(Math.floor(i * size), Math.max(Math.floor(i * size) + 1, Math.floor((i + 1) * size)))
      avg.push(cut.reduce((a, b) => a + b, 0) / Math.max(1, cut.length))
    }
    const top = Math.max(...avg, 1) * 1.04
    avg.forEach((v, i) => {
      // The color follows a short average, so an effort on the edge of two zones reads as one block.
      const near = avg.slice(Math.max(0, i - 4), i + 5).filter((x) => Math.abs(x - v) < 30)
      out.push({ y: 100 - (v / top) * 100, z: zoneAt((near.reduce((a, b) => a + b, 0) / near.length / ftpW) * 100, ftpW) })
    })
    return out
  }, [powerW, ftpW])
  return (
    <div className={`nx-skyline nx-skyline-power ${className}`} aria-hidden>
      <svg viewBox={`0 0 ${N} 100`} preserveAspectRatio="none">
        <defs>
          {[1, 2, 3, 4, 5, 6, 7].map((z) => (
            <linearGradient key={z} id={`nx-p${z}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
              <stop offset="0" stopColor={`var(--ww-z${z})`} stopOpacity="1" />
              <stop offset="1" stopColor={`var(--ww-z${z})`} stopOpacity="0.45" />
            </linearGradient>
          ))}
        </defs>
        {bars.map((b, i) => (
          <rect key={i} x={i + 0.12} width={0.76} y={b.y} height={100 - b.y} fill={`url(#nx-p${b.z})`} />
        ))}
      </svg>
    </div>
  )
}
