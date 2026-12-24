/**
 * A number whose digits roll into place once, like a counter on a bike
 * computer. CSS only. Without `roll` (or with reduced motion) it is just there.
 */
export function Rolling({ value, roll }: { value: string; roll: boolean }) {
  if (!roll) return <>{value}</>
  return (
    <span role="text" aria-label={value} className="pg-roll">
      {[...value].map((ch, i) => (
        <span key={i} aria-hidden className={/\d/.test(ch) ? 'pg-roll-digit' : undefined} style={{ '--d': Number(ch) || 0, '--i': i } as React.CSSProperties}>
          {/\d/.test(ch) ? <span>{'0123456789'.split('').map((d) => <i key={d}>{d}</i>)}</span> : ch}
        </span>
      ))}
    </span>
  )
}
