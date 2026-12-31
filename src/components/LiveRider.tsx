import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { Daylight } from '../lib/daylight'
import { outfitKey, savedLook, type Outfit } from '../lib/riderLook'
import { faceOf, openStudio, ready, shootWith, stillOf } from '../lib/riderPictures'
import { prefersLessMotion } from '../lib/rideView'
import type { Layout, Studio, View } from '../world/studio'

/** `coming`: on the way, the page's picture still stands there. `fine`: on, with everything there is to see from close by. `leaving`: back to where the picture has them. `cannot`: not in this browser. */
export type LiveState = 'off' | 'coming' | 'on' | 'fine' | 'leaving' | 'cannot'
export interface LiveHandle {
  /** Their portrait as they look now, as an address. Null when they are not `fine`. */
  face(outfit: Outfit): string | null
}

interface LiveRiderProps {
  /** The editor is open. */
  open: boolean
  outfit: Outfit
  view: View
  light: Daylight
  /** The page shows the tall picture. */
  tall: boolean
  onState: (s: LiveState) => void
  handle: Ref<LiveHandle>
}

/** Longer than this and the page says what it is waiting for. */
const SAY_MS = 600
const FADE_MS = 500
/** One press of a button turns them this far. */
const STEP = Math.PI / 4
/** The buttons to turn them stand on a phone's panel, or level with the foot of one beside them. They need this much over that. */
const TURN_ON_PX = 64
const TURN_BY_PX = 40
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const within = (p: Promise<unknown>, ms: number) => Promise.race([p, wait(ms)])
const fade = (el: Element, opacity: [number, number], delay = 0) =>
  prefersLessMotion() ? Promise.resolve() : el.animate({ opacity }, { duration: FADE_MS, delay, easing: 'ease', fill: 'both' }).finished

/** Where things are on the page, as the camera needs to know it. From the styles, not from the screen: the picture may still be settling in. */
function layoutOf(hero: HTMLElement, tall: boolean): Layout {
  const { clientWidth: w, clientHeight: h } = hero
  const css = getComputedStyle(hero.querySelector('.pg-me-pic > div') ?? hero)
  const [x, y, pw, ph] = [css.left, css.top, css.width, css.height].map(parseFloat)
  const panel = hero.querySelector<HTMLElement>('.pg-editor')
  const bar = document.querySelector<HTMLElement>('.pg-top')?.offsetHeight ?? 0
  // The panel is at the left, or all along the foot of a phone.
  const beside = !!panel && panel.offsetWidth < w
  const left = beside ? panel.offsetLeft + panel.offsetWidth : 0
  const foot = !panel ? h : beside ? panel.offsetTop + panel.offsetHeight - TURN_BY_PX : panel.offsetTop - TURN_ON_PX
  return { w, h, tall, picture: { x, y, w: pw, h: ph }, free: { x: left, y: bar, w: w - left, h: Math.max(1, foot - bar) } }
}

/**
 * The rider, alive, in front of their picture while the editor is open. They come in where the picture has them and go
 * back there when it closes, so one fades into the other. The 3D code is a file of its own, fetched when it is needed.
 */
export function LiveRider({ open, outfit, view, light, tall, onState, handle }: LiveRiderProps) {
  const host = useRef<HTMLDivElement>(null)
  /** The studio on screen, while the editor is open. */
  const studio = useRef<Studio | null>(null)
  const now = useRef({ outfit, view, light, tall, onState })
  now.current = { outfit, view, light, tall, onState }
  const [waiting, setWaiting] = useState(false)
  const [up, setUp] = useState(false)
  /** Goes up each time the editor opens: what the time before had yet to do is then dropped. */
  const times = useRef(0)
  /** The studio of that time, on its way out. */
  const last = useRef<Studio | null>(null)
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const mine = ++times.current
    last.current?.dispose()
    const box = host.current
    const hero = box?.parentElement
    if (!box || !hero) return
    const lit = now.current.light
    let live = true
    let s: Studio | null = null
    let shown = false
    const say = setTimeout(() => setWaiting(true), SAY_MS)
    const quiet = () => {
      clearTimeout(say)
      setWaiting(false)
    }
    const fit = new ResizeObserver(() => s?.fit(layoutOf(hero, now.current.tall)))
    const sight = new IntersectionObserver(([e]) => (e.isIntersecting ? s?.start() : s?.pause()))
    const stop = () => {
      quiet()
      fit.disconnect()
      sight.disconnect()
      studio.current = null
      setUp(false)
    }
    const fail = () => {
      stop()
      box.replaceChildren()
      s?.dispose()
      if (live) now.current.onState('cannot')
      live = false
    }
    now.current.onState('coming')
    void (async () => {
      s = await openStudio(lit, () => live)
      if (!s || !live) return s ? s.dispose() : live ? fail() : undefined
      s.onLost = fail
      s.dress(now.current.outfit)
      s.fit(layoutOf(hero, now.current.tall))
      await s.tune()
      if (!live) return
      quiet()
      // What they picked while it loaded.
      s.dress(now.current.outfit)
      s.fit(layoutOf(hero, now.current.tall))
      shown = true
      studio.current = s
      box.replaceChildren(s.canvas)
      s.start()
      void fade(s.canvas, [0, 1])
      s.look(now.current.view)
      fit.observe(hero)
      const panel = hero.querySelector('.pg-editor')
      if (panel) fit.observe(panel)
      sight.observe(hero)
      setUp(true)
      now.current.onState('on')
      if ((await s.fine) && studio.current === s) now.current.onState('fine')
    })().catch((err: unknown) => {
      console.error('The live rider stopped:', err)
      fail()
    })
    return () => {
      if (!live) return
      live = false
      stop()
      if (s && shown && !gone.current) void leave(s, lit, mine)
      else {
        s?.dispose()
        if (!gone.current) now.current.onState('off')
      }
    }
    // Everything else is read as it is at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  /** They ride back to where the page's picture has them, and the picture takes over. Taken anew when they look different now. */
  const leave = async (s: Studio, lit: Daylight, mine: number) => {
    const here = () => times.current === mine && !gone.current
    last.current = s
    now.current.onState('leaving')
    try {
      const { look } = savedLook()
      s.onLost = null
      s.dress(look)
      await within(s.stop(), 3000)
      if (!here()) return
      const cover = s.freeze()
      host.current?.replaceChildren(cover)
      if (now.current.light === lit) await shootWith(s, lit, now.current.tall)
      s.dispose()
      const still = await stillOf({ outfit: look, light: now.current.light, tall: now.current.tall })
      if (still) await within(ready(still), 3000)
      // The page's picture comes up underneath first.
      if (here()) await fade(cover, [1, 0], FADE_MS)
    } catch (err) {
      console.error('No new picture of the rider:', err)
    } finally {
      s.dispose()
      if (here()) {
        host.current?.replaceChildren()
        now.current.onState('off')
      }
    }
  }

  const key = outfitKey(outfit)
  useEffect(() => studio.current?.dress(now.current.outfit), [key])
  useEffect(() => studio.current?.look(view), [view])
  useEffect(() => {
    const hero = host.current?.parentElement
    if (hero) studio.current?.fit(layoutOf(hero, tall))
  }, [tall])
  useImperativeHandle(
    handle,
    () => ({
      face: (o) => {
        const picture = studio.current?.face(o)
        return (picture && faceOf(picture)) || null
      },
    }),
    [],
  )

  const from = useRef<{ x: number; y: number } | null>(null)
  const drop = () => {
    from.current = null
  }
  return (
    <>
      <div
        ref={host}
        className="pg-me-live"
        data-on={up || undefined}
        aria-hidden
        onPointerDown={(e) => {
          if (!studio.current || e.button > 0) return
          from.current = { x: e.clientX, y: e.clientY }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!from.current) return
          // A finger that goes up or down scrolls the page.
          const rise = e.pointerType === 'mouse' ? (e.clientY - from.current.y) * 0.004 : 0
          studio.current?.turn((from.current.x - e.clientX) * 0.007, rise)
          from.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={drop}
        onPointerCancel={drop}
      />
      <p className="pg-me-wait" role="status">
        {waiting && 'Getting your rider ready'}
      </p>
      {up && (
        <div className="pg-me-turn" role="group" aria-label="Turn your rider">
          <button type="button" aria-label="Turn left" onClick={() => studio.current?.turn(STEP)}>
            <Arrow d="M15 5l-7 7 7 7" />
          </button>
          <span aria-hidden>Turn</span>
          <button type="button" aria-label="Turn right" onClick={() => studio.current?.turn(-STEP)}>
            <Arrow d="M9 5l7 7-7 7" />
          </button>
        </div>
      )}
    </>
  )
}

const Arrow = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
)
