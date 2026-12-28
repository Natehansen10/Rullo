/**
 * The ride at the top of the landing page: scrolling plays real frames of the
 * riding world on a canvas, with the numbers a ride would show. The frames are
 * pictures (scripts/landing/shoot.cjs), so the page needs no 3D code.
 */
import { METERS_PER_MILE, steadySpeedMps, type RiderParams } from '../lib/physics'
import { ZONES, zoneOfWatts } from '../lib/workout'
import data from './ride.json'

const urls = (files: Record<string, string>) => {
  const out: string[] = []
  for (const k in files) out[Number(/(\d+)\.webp$/.exec(k)![1])] = files[k]
  return out
}
/** One address per frame, to scroll through. Tall ones, for phones, are every second frame. */
export const WIDE = urls(import.meta.glob<string>('./wide/*.webp', { query: '?url', import: 'default', eager: true }))
const TALL = urls(import.meta.glob<string>('./tall/*.webp', { query: '?url', import: 'default', eager: true }))
/** Every second frame again, in 4K. Too heavy to scroll through, so one is fetched only where the scroll rests. */
export const WIDE_4K = urls(import.meta.glob<string>('./wide4k/*.webp', { query: '?url', import: 'default', eager: true }))
const TALL_4K = urls(import.meta.glob<string>('./tall4k/*.webp', { query: '?url', import: 'default', eager: true }))

export const FRAMES = data.log.length
/** Meters along the road, elevation in meters and grade in %, per frame. */
const LOG = data.log as [number, number, number][]
/** The first frame of each place on the road; the one before fades into it. */
const CUTS = data.starts.slice(1)
const FADE = 5
/** The rider in the page's numbers. The night frames are lit for this FTP. */
export const FTP_W = 250
export const RIDER: RiderParams = { massKg: 92, cdaM2: 0.34 }
/** Share of the way to the scrolled place covered in one frame: a wheel's steps become a glide. */
const EASE = 0.16
/** Never draw more pixels than a 4K frame has. */
const MAX_PX = { wide: 3840, tall: 1344 }
/** How wide the frames to scroll through are: a screen this small needs nothing sharper. */
const SCROLL_PX = { wide: 1920, tall: 840 }
/** The resting picture comes in over this many frames, so it sharpens and does not jump. */
const SHARPEN = 8
/** Loaded first and spread out, then the ones between, so a fast scroll always has a frame near. */
const PASSES = [16, 8, 4, 2, 1]
const AT_ONCE = 8

export const MPS_TO_MPH = 3600 / METERS_PER_MILE
export const COURSE_MI = data.road.finish / METERS_PER_MILE
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** What this rider is doing at each frame: rolling off, a climb, the tops, a hard night, a sprint, the line. */
function wattsAt(i: number): number {
  if (i < 8) return 0
  if (i < 22) return ((i - 8) / 14) * 182
  if (i < 66) return 258 + 22 * Math.sin(i / 5)
  if (i < 116) return 212 + 12 * Math.sin(i / 6)
  if (i < 164) return 247 + 13 * Math.sin(i / 7)
  if (i < 182) return 282 + (i - 164)
  return i < 188 ? 120 : 96
}

/** The course's outline, 1000 wide and 100 tall. */
export const PROFILE = (() => {
  const e = data.road.ele
  const lo = Math.min(...e)
  const hi = Math.max(...e)
  return `M0,100L${e.map((v, i) => `${((i / (e.length - 1)) * 1000).toFixed(1)},${(92 - ((v - lo) / (hi - lo)) * 80).toFixed(1)}`).join('L')}L1000,100Z`
})()

export interface Caption {
  el: HTMLElement
  from: number
  to: number
}

export interface ScrubParts {
  ride: HTMLElement
  canvas: HTMLCanvasElement
  hud: HTMLElement
  skip: HTMLElement
  captions: Caption[]
  /** The places the live numbers go, by name. */
  out: Record<'watts' | 'zone' | 'mph' | 'grade' | 'rpm' | 'miles' | 'done', Element>
}

export function startScrub(p: ScrubParts): () => void {
  const cx = p.canvas.getContext('2d')
  if (!cx) return () => {}
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const saveData = !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData
  const colors = getComputedStyle(p.ride)
  const zoneColor = ZONES.map((z) => colors.getPropertyValue(`--ww-z${z.zone}`).trim())
  let set = WIDE
  let frames: (HTMLImageElement | undefined)[] = []
  /** The 4K picture of the frame at rest, and how far in it is, 0 to 1. */
  let sharp: { i: number; im: HTMLImageElement; in: number } | null = null
  let asked = -1
  let load = 0
  let at = 0
  let want = 0
  let dirty = true
  let raf = 0
  let stopped = false

  const nearest = (i: number) => {
    for (let d = 0; d < FRAMES; d++) {
      const f = frames[i - d] ?? frames[i + d]
      if (f) return f
    }
  }
  const paint = (im: HTMLImageElement | undefined, alpha: number) => {
    if (!im) return
    const { width: W, height: H } = p.canvas
    const k = Math.max(W / im.naturalWidth, H / im.naturalHeight)
    cx.globalAlpha = alpha
    cx.drawImage(im, (W - im.naturalWidth * k) / 2, (H - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k)
  }

  const draw = () => {
    const i = clamp(Math.round(at), 0, FRAMES - 1)
    paint(nearest(i), 1)
    const cut = CUTS.find((c) => at < c && at > c - FADE)
    if (cut && !still.matches) paint(nearest(cut), (at - (cut - FADE)) / FADE)
    else if (sharp && sharp.i === at) paint(sharp.im, sharp.in)
    for (const c of p.captions) {
      const shown = Math.min(c.from < 0 ? 1 : clamp((at - c.from) / 4, 0, 1), clamp((c.to - at) / 4, 0, 1))
      c.el.style.opacity = String(shown)
      c.el.style.visibility = shown > 0.02 ? 'visible' : 'hidden'
      c.el.style.translate = still.matches ? '' : `0 ${(at < (c.from + c.to) / 2 ? 1 - shown : shown - 1) * 26}px`
    }
    p.hud.style.opacity = String(clamp((at - 9) / 6, 0, 1) * clamp((192 - at) / 6, 0, 1))
    const canSkip = at < 6
    p.skip.style.opacity = canSkip ? '1' : '0'
    p.skip.style.visibility = canSkip ? 'visible' : 'hidden'
    const [m, , grade] = LOG[i]
    const w = Math.round(wattsAt(at))
    const z = zoneOfWatts(w, FTP_W)
    p.out.watts.textContent = String(w)
    ;(p.out.watts.parentElement as HTMLElement).style.color = zoneColor[z - 1]
    p.out.zone.textContent = `Z${z} ${ZONES[z - 1].name}`
    p.out.mph.textContent = (steadySpeedMps(RIDER, w, clamp(grade, -3, 12) / 100) * MPS_TO_MPH).toFixed(1)
    p.out.grade.textContent = `${grade.toFixed(1)}%`
    p.out.rpm.textContent = String(w < 20 ? 0 : Math.round(86 + 4 * Math.sin(at / 4)))
    p.out.miles.textContent = (m / METERS_PER_MILE).toFixed(1)
    p.out.done.setAttribute('width', String(Math.min(1000, (m / data.road.finish) * 1000)))
  }

  /** Runs only while there is a distance left to cover. */
  const tick = () => {
    raf = 0
    const left = want - at
    if (sharp && sharp.i !== at) sharp = null
    if (sharp && sharp.in < 1) {
      sharp.in = Math.min(1, sharp.in + 1 / SHARPEN)
      dirty = true
    }
    const next = still.matches || Math.abs(left) < 0.05 ? want : at + left * EASE
    if (dirty || next !== at) {
      at = next
      dirty = false
      draw()
    }
    if (at !== want || (sharp && sharp.in < 1)) wake()
    else sharpen()
  }
  /** At rest: the same frame again, with every pixel the screen can show. */
  const sharpen = () => {
    const big = set === TALL ? TALL_4K : WIDE_4K
    if (saveData || asked === at || !big[at] || p.canvas.width <= (set === TALL ? SCROLL_PX.tall : SCROLL_PX.wide)) return
    asked = at
    const i = at
    const im = new Image()
    im.src = big[i]
    // Read before it is drawn, so the page never stops for it.
    im.decode().then(
      () => {
        if (stopped || at !== i || want !== i) return
        sharp = { i, im, in: 0 }
        wake()
      },
      () => {},
    )
  }
  const wake = () => {
    if (!stopped) raf ||= requestAnimationFrame(tick)
  }

  const onScroll = () => {
    const share = clamp(-p.ride.getBoundingClientRect().top / (p.ride.offsetHeight - innerHeight), 0, 1)
    const i = share * (FRAMES - 1)
    // Less motion: one still picture per caption, and no travel between them.
    want = still.matches ? middle(p.captions.find((c) => i < c.to) ?? p.captions[p.captions.length - 1]) : restAt(i)
    if (want !== at) asked = -1
    wake()
  }
  /** The nearest frame with a 4K picture, and never halfway through a fade. */
  const restAt = (i: number) => CUTS.find((c) => i < c && i > c - FADE) ?? 2 * Math.round(i / 2)
  const middle = (c: Caption) => (c.from < 0 ? 0 : 2 * Math.round((c.from + Math.min(c.to, FRAMES - 1)) / 4))

  const fetchAll = async () => {
    const mine = ++load
    const one = (i: number) =>
      new Promise<void>((done) => {
        const im = new Image()
        im.decoding = 'async'
        im.onload = () => {
          if (mine === load) {
            frames[i] = im
            if (Math.abs(i - at) < PASSES[0]) dirty = true
            wake()
          }
          done()
        }
        im.onerror = () => done()
        im.src = set[i]
      })
    await one(0)
    const seen = new Set([0])
    const passes = saveData || still.matches ? PASSES.slice(0, 2) : PASSES
    for (const step of passes) {
      const queue: number[] = []
      for (let i = 0; i < FRAMES; i += step) if (set[i] && !seen.has(i)) queue.push(i)
      queue.forEach((i) => seen.add(i))
      const worker = async () => {
        for (let i = queue.shift(); i !== undefined && mine === load && !stopped; i = queue.shift()) await one(i)
      }
      await Promise.all(Array.from({ length: AT_ONCE }, worker))
      if (mine !== load || stopped) return
    }
  }

  const onSize = () => {
    const box = p.canvas.getBoundingClientRect()
    const now = box.width < box.height * 0.8 ? TALL : WIDE
    const dpr = Math.min(devicePixelRatio || 1, (now === TALL ? MAX_PX.tall : MAX_PX.wide) / box.width)
    p.canvas.width = Math.round(box.width * dpr)
    p.canvas.height = Math.round(box.height * dpr)
    asked = -1
    if (now !== set || load === 0) {
      set = now
      frames = []
      sharp = null
      void fetchAll()
    }
    dirty = true
    onScroll()
  }

  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', onSize)
  onSize()
  at = want
  return () => {
    stopped = true
    load++
    cancelAnimationFrame(raf)
    removeEventListener('scroll', onScroll)
    removeEventListener('resize', onSize)
  }
}
