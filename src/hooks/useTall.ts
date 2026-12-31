import { useSyncExternalStore } from 'react'

/** The narrow layout of the pages, where the Profile page has the tall picture. The same width as in profile.css. */
const TALL = '(max-width: 860px)'
const subscribe = (fn: () => void) => {
  const m = matchMedia(TALL)
  m.addEventListener('change', fn)
  return () => m.removeEventListener('change', fn)
}
export const useTall = (): boolean => useSyncExternalStore(subscribe, () => matchMedia(TALL).matches)
