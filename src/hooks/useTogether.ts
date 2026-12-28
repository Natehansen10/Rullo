import { useEffect, useState, useSyncExternalStore } from 'react'
import { together, type TogetherState } from '../lib/together'

export function useTogether(): TogetherState {
  return useSyncExternalStore(together.subscribe, together.getSnapshot)
}

/** Whole seconds until a moment, counted down on screen: 3, 2, 1, then null. */
export function useCountdown(at: number | null): number | null {
  const [, beat] = useState(0)
  const left = at === null ? 0 : at - Date.now()
  const n = left > 0 ? Math.ceil(left / 1000) : null
  useEffect(() => {
    if (n === null) return
    const t = setTimeout(() => beat((v) => v + 1), left - (n - 1) * 1000 + 5)
    return () => clearTimeout(t)
  })
  return n
}
