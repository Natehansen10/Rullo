/** Keep a near-flat course from looking like a mountain on its card. */
const MIN_RANGE_M = 15

/**
 * The course's elevation as a small filled line, for a road in the list.
 */
export function CardProfile({ points }: { points: [number, number][] }) {
  const last = points[points.length - 1]?.[0] || 1
  let lo = Infinity
  let hi = -Infinity
  for (const [, e] of points) {
    lo = Math.min(lo, e)
    hi = Math.max(hi, e)
  }
  const range = Math.max(MIN_RANGE_M, hi - lo)
  const base = lo - (range - (hi - lo)) / 2
  const line = points.map(([s, e], i) => `${i === 0 ? 'M' : 'L'}${((s / last) * 100).toFixed(2)},${(44 - ((e - base) / range) * 40).toFixed(2)}`).join('')
  return (
    <svg viewBox="0 0 100 48" preserveAspectRatio="none" className="block w-full" aria-hidden>
      <path d={`${line}L100,48L0,48Z`} fill="var(--ww-line-strong)" />
      <path d={line} fill="none" stroke="var(--ww-fg)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
