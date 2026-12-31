/**
 * The landing page's films: ten-second loops shot inside the riding world,
 * always by day. See docs/landing-page.md for how they are made.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react'

const files = import.meta.glob<string>('./film/*.{mp4,webp}', { eager: true, query: '?url', import: 'default' })

export type FilmName = 'meadow' | 'climb' | 'summit' | 'friend' | 'finish' | 'ghosts'

/** AV1 is less than half the size of the older H.264, which is for Safari on a device that cannot play it. */
const av1 = document.createElement('video').canPlayType('video/mp4; codecs="av01.0.12M.10"') !== ''
const net = (navigator as Navigator & { connection?: { saveData?: boolean; downlink?: number } }).connection
/** A large window with more pixels across than an ordinary film has, and a connection that can bring them. */
const sharp = innerWidth > 1000 && innerWidth * devicePixelRatio > 2000 && !net?.saveData && (net?.downlink ?? 10) > 4

/** A film and its first frame. tall: for a place that is higher than wide, there is a cut shot for it. full: it fills the window from side to side. */
export function film(name: FilmName, tall: boolean, full: boolean) {
  const cut = tall && files[`./film/${name}-tall.webp`] ? `${name}-tall` : name
  const src = av1 ? ((full && sharp && files[`./film/${cut}-large.mp4`]) || files[`./film/${cut}.mp4`]) : files[`./film/${cut}-h264.mp4`]
  return { src, poster: files[`./film/${cut}.webp`] }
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
