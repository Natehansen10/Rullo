/**
 * The landing page's films: ten-second loops shot inside the riding world,
 * always by day. See docs/landing-page.md for how they are made.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react'

const files = import.meta.glob<string>('./film/*.{mp4,webp}', { eager: true, query: '?url', import: 'default' })

export type FilmName = 'meadow' | 'climb' | 'summit' | 'friend' | 'finish' | 'ghosts'

/** A film and its first frame. A screen held upright gets one cropped tall. */
export function film(name: FilmName, tall = false) {
  const cut = tall ? `${name}-tall` : name
  return { src: files[`./film/${cut}.mp4`], poster: files[`./film/${cut}.webp`] }
}

/** The picture on a card of "Start in three steps". */
export const stepPicture = (step: 'open' | 'connect' | 'ride') => files[`./film/step-${step}.webp`]

export const isTall = () => innerWidth / innerHeight < 0.75
export const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** One pause button stops every film on the page. Paused from the start for someone who asked for less motion. */
let paused = lessMotion()
const listeners = new Set<() => void>()
export function setPaused(on: boolean) {
  paused = on
  listeners.forEach((f) => f())
}
export function usePaused() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => paused,
  )
}

export function play(v: HTMLVideoElement) {
  // A browser that refuses (low power mode, say) shows the still.
  v.play().catch(() => {})
}

/** True while the element is on screen, or about to be. */
export function useNear<E extends Element>(on: (near: boolean) => void) {
  const ref = useRef<E>(null)
  const cb = useRef(on)
  cb.current = on
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => cb.current(e.isIntersecting), { rootMargin: '20%' })
    seen.observe(ref.current!)
    return () => seen.disconnect()
  }, [])
  return ref
}
