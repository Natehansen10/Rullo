import { useSyncExternalStore } from 'react'
import { onLookSaved, savedLook, type SavedLook } from '../lib/riderLook'

/** The current rider's look, as saved. A sync or a restore that brings a new one redraws the page on its own, and this reads it again. */
export function useRiderLook(): SavedLook {
  return useSyncExternalStore(onLookSaved, savedLook)
}
