import { useEffect, useState } from 'react'
import type { Daylight } from '../lib/daylight'
import { riderUrl, roadUrl, type Outfit } from '../lib/riderLook'

/** Wide and tall pictures of the same place. The road is one picture; the rider is laid over it, so a new jersey is a small download. */
export function RiderOnRoad({ outfit, light }: { outfit: Outfit; light: Daylight }) {
  const url = riderUrl(outfit, light)
  /** The riders on screen, oldest first: the last one fades in over the one before it. */
  const [worn, setWorn] = useState<{ url: string; outfit: Outfit }[]>([])
  useEffect(() => {
    let live = true
    let t: ReturnType<typeof setTimeout>
    const img = new Image()
    const tall = matchMedia(TALL).matches
    if (!tall) img.srcset = riderSet(outfit, light)
    if (!tall) img.sizes = RIDER_SIZES
    img.src = riderUrl(outfit, light, tall)
    const put = () => {
      if (!live) return
      setWorn((w) => (w[w.length - 1]?.url === url ? w : [...w.slice(-1), { url, outfit }]))
      t = setTimeout(() => live && setWorn((w) => w.slice(-1)), FADE_MS)
    }
    // A picture that will not load leaves the rider as they were.
    img.decode().then(put, () => {})
    return () => {
      live = false
      clearTimeout(t)
    }
    // The address says all there is to say about the outfit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])
  return (
    <div className="pg-me-pic" aria-hidden>
      <div>
        <picture>
          <source media={TALL} srcSet={roadUrl(light, true)} />
          <img src={roadUrl(light)} srcSet={`${roadUrl(light)} 1920w, ${roadUrl(light, false, true)} 3840w`} sizes="max(100vw, 160vh)" alt="" />
        </picture>
        {worn.map((w) => (
          <picture key={w.url}>
            <source media={TALL} srcSet={riderUrl(w.outfit, light, true)} />
            <img className="pg-me-rider" src={w.url} srcSet={riderSet(w.outfit, light)} sizes={RIDER_SIZES} alt="" />
          </picture>
        ))}
      </div>
    </div>
  )
}
const TALL = '(max-width: 860px)'
const FADE_MS = 600
/** The rider is a quarter of the road's picture. */
const RIDER_SIZES = 'max(25vw, 40vh)'
const riderSet = (o: Outfit, light: Daylight) => `${riderUrl(o, light)} 480w, ${riderUrl(o, light, false, true)} 960w`
