import { useEffect, useState, useSyncExternalStore } from 'react'
import { useTall } from '../hooks/useTall'
import type { Daylight } from '../lib/daylight'
import { roadUrl, type Outfit } from '../lib/riderLook'
import { nearStill, onPictureShot, picturesShot, ready, sceneName, shootAlone, STILL_SIZES, stillOf, type Still } from '../lib/riderPictures'

/**
 * When there is no picture of this outfit. `shoot`: take one, of the rider as saved. `near`: a rider in their jersey and
 * on their bike. `wait`: leave what is there, the live rider is on the way. `hold`: leave what is there whatever they put on.
 */
export type Missing = 'shoot' | 'near' | 'wait' | 'hold'

/** Wide and tall pictures of the same place. The road is one picture; the rider is laid over it, so a new jersey is a small download. */
export function RiderOnRoad({ outfit, light, missing = 'shoot' }: { outfit: Outfit; light: Daylight; missing?: Missing }) {
  const tall = useTall()
  const shot = useSyncExternalStore(onPictureShot, picturesShot)
  const scene = { outfit, light, tall }
  const name = sceneName(scene)
  /** The riders on screen, oldest first: the last one fades in over the one before it. */
  const [worn, setWorn] = useState<Still[]>([])
  useEffect(() => {
    if (missing === 'hold') return
    let live = true
    const timers: ReturnType<typeof setTimeout>[] = []
    const put = async (still: Still) => {
      // A picture that will not load leaves the rider as they were.
      if (!(await ready(still)) || !live) return
      setWorn((w) => (w[w.length - 1]?.src === still.src ? w : [...w.slice(-1), still]))
      timers.push(setTimeout(() => setWorn((w) => w.slice(-1)), FADE_MS))
    }
    void (async () => {
      const still = await stillOf(scene)
      if (!live) return
      if (still) return put(still)
      if (missing === 'near') return put(nearStill(scene))
      if (missing === 'wait') return
      timers.push(setTimeout(() => void put(nearStill(scene)), PATIENCE_MS))
      // A new picture runs this effect again.
      await shootAlone(light, tall, () => live)
      if (live && !(await stillOf(scene))) await put(nearStill(scene))
    })()
    return () => {
      live = false
      timers.forEach(clearTimeout)
    }
    // The name says all there is to say about the scene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, shot, missing])
  return (
    <div className="pg-me-pic" aria-hidden>
      <div>
        <img key={String(tall)} src={roadUrl(light, tall)} srcSet={tall ? undefined : `${roadUrl(light)} 1920w, ${roadUrl(light, false, true)} 3840w`} sizes="max(100vw, 160vh)" alt="" />
        {worn.map((w) => (
          <img key={w.src} className="pg-me-rider" src={w.src} srcSet={w.srcSet} sizes={STILL_SIZES} alt="" />
        ))}
      </div>
    </div>
  )
}
const FADE_MS = 600
/** Shooting them takes a second or three. After this a near one stands in. */
const PATIENCE_MS = 9000
