import { ride } from '../hooks/useRide'
import { isDemo } from './demo'

/** Long enough that the copy never competes with what the page itself opens with. */
const WAIT_MS = 5000

/**
 * Keep a copy of Rullo in this browser, so it opens with no internet and a ride can go on after a
 * reload (docs/offline.md). Only the built app has one. Never fetched during a ride.
 */
export function keepOfflineCopy(): () => void {
  if (!import.meta.env.PROD || isDemo() || !('serviceWorker' in navigator)) return () => {}
  const timer = setTimeout(() => {
    if (ride.getSnapshot().phase !== 'idle') return
    // Without a copy everything still works with internet, so a failure is only worth a line.
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('No offline copy of Rullo:', err))
  }, WAIT_MS)
  return () => clearTimeout(timer)
}
