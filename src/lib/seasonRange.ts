/**
 * The season as mountains (the Plan page): a week is a ridge, a day is a peak,
 * and the summit of the picture behind them is race day. A hard ride is tall,
 * a long one is wide, and the crest has the zone colors of the workout, minute
 * by minute. Colors come from the page's tokens. This only draws.
 */
import type { Daylight } from './daylight'
import { noiseAt } from './ridgeNoise'
import type { PlanDay, PlanWeek } from './trainingPlan'
import { totalS, wattsAt, zoneAt, type Interval } from './workout'

/** Points on a ridge for each day. */
const PER = 48
const N = 7 * PER
/** Points of a workout's own shape. */
const SHAPE = 60
/** Where the summit is in the start picture, as a share of it. Shoot the picture again and this moves. */
const SUMMIT = [0.679, 0.106] as const
const PICTURE = [1920, 1200] as const
const SMALL = 760
/** Weeks this far behind the camera are gone. */
const BEHIND = -1.2

type Rgb = [number, number, number]
export interface SeasonColors {
  sky: string
  mist: Rgb
  mid: Rgb
  land: Rgb
  foot: Rgb
  sun: Rgb
  shade: Rgb
  veil: Rgb
  contour: Rgb
  /** Z1 is at 1. */
  zones: string[]
}

const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function seasonColors(el: Element, light: Daylight): SeasonColors {
  const css = getComputedStyle(el)
  const v = (name: string) => css.getPropertyValue(`--ww-${name}`).trim()
  const own = (name: string) => v(`season-${light}-${name}`)
  return {
    sky: own('sky'),
    mist: rgb(own('mist')),
    mid: rgb(own('mid')),
    land: rgb(own('land')),
    foot: rgb(own('foot')),
    sun: rgb(v('season-sun')),
    shade: rgb(v('season-shade')),
    veil: rgb(v('veil')),
    contour: rgb(v('z2')),
    zones: ['', ...[1, 2, 3, 4, 5, 6, 7].map((z) => v(`z${z}`))],
  }
}

const mix = (a: Rgb, b: Rgb, t: number, alpha = 1) => `rgba(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join()},${alpha})`

/** A workout's effort over its length, % of FTP. */
const shapes = new WeakMap<Interval[], number[]>()
function shapeOf(intervals: Interval[]): number[] {
  let out = shapes.get(intervals)
  if (!out) {
    const T = totalS(intervals)
    out = Array.from({ length: SHAPE }, (_, i) => wattsAt(intervals, ((i + 0.5) / SHAPE) * T, 100))
    shapes.set(intervals, out)
  }
  return out
}
/** The ramp test lists steps nobody reaches: an even climb to just over FTP, then the way down. */
const RAMP = Array.from({ length: SHAPE }, (_, i) => (i < 10 ? 50 : i < 46 ? 50 + (i - 10) * 2.2 : 42))

interface Ridge {
  h: Float32Array
  pct: Float32Array
  /** Which day's ride this stretch of the crest is, or -1. */
  day: Int8Array
}
export type ShapeOfWorkout = (id: string) => { intervals: Interval[]; rampTest: boolean } | undefined

/** A rough line, 0 to about 0.9, the same every time. */
const rough = (x: number, k: number) => Math.abs(noiseAt(x, k) - 0.5) * 1.1 + Math.abs(noiseAt(x * 2.7, k + 3) - 0.5) * 0.55 + Math.abs(noiseAt(x * 6.1, k + 9) - 0.5) * 0.28

function toRidge(week: PlanWeek, workout: ShapeOfWorkout): Ridge {
  const h = new Float32Array(N)
  const pct = new Float32Array(N)
  const day = new Int8Array(N).fill(-1)
  for (let i = 0; i < N; i++) h[i] = 0.05 + rough(i / 15, week.index + 40) * 0.2
  week.days.forEach((d, k) => {
    const w = d.workoutId && !d.movedTo ? workout(d.workoutId) : undefined
    if (!w) return
    const p = w.rampTest ? RAMP : shapeOf(w.intervals)
    const half = PER * (0.42 + (Math.min(120, d.minutes) / 120) * 0.5)
    // As tall as its hardest quarter.
    const hard = [...p].sort((a, b) => b - a).slice(0, SHAPE / 4).reduce((a, b) => a + b, 0) / (SHAPE / 4)
    const tall = 0.22 + (Math.max(0, Math.min(135, hard) - 50) / 85) * 0.78
    const c = (k + 0.5 + (noiseAt(week.index * 7 + k, 1) - 0.5) * 0.16) * PER
    for (let i = 0; i < N; i++) {
      const u = (i - c) / half
      const q = 1 - Math.abs(u) / 1.5
      if (q <= 0) continue
      const own = Math.abs(u) < 1
      const v = p[Math.max(0, Math.min(SHAPE - 1, Math.floor((u / 2 + 0.5) * SHAPE)))]
      const y = tall * q ** 1.45 * (0.8 + rough(i / 10, week.index * 3 + k) * 0.62) + (own ? ((Math.min(130, v) - hard * 0.8) / 100) * 0.09 * q : 0)
      if (y > h[i]) {
        h[i] = y
        day[i] = own ? k : -1
        pct[i] = v
      }
    }
  })
  return { h, pct, day }
}

export interface Peak {
  day: PlanDay
  /** Middle of the day's seventh of the ridge, and the ridge's foot, px. */
  x: number
  foot: number
  /** Its highest point, px. */
  top: [number, number]
}
export interface SeasonView {
  summit: [number, number]
  /** The days of the week nearest the camera. */
  peaks: Peak[]
  /** Where the first week of each month is, for the names at the right. */
  months: { t: number; y: number; near: number }[]
}

export class SeasonRange {
  private ridges = new Map<string, Ridge>()

  constructor(private workout: ShapeOfWorkout) {}

  private ridge(w: PlanWeek): Ridge {
    const key = `${w.index}:${w.days.map((d) => `${d.workoutId ?? ''}${d.minutes}${d.movedTo ? 'x' : ''}`).join()}`
    let r = this.ridges.get(key)
    if (!r) {
      // Setting a plan up makes new ones with every press.
      if (this.ridges.size > 400) this.ridges.clear()
      r = toRidge(w, this.workout)
      this.ridges.set(key, r)
    }
    return r
  }

  /** `cam`: the week the camera stands at, between weeks while it moves. */
  draw(canvas: HTMLCanvasElement, weeks: PlanWeek[], cam: number, picture: HTMLImageElement | null, light: Daylight, C: SeasonColors): SeasonView {
    const W = canvas.clientWidth
    const H = canvas.clientHeight
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const g = canvas.getContext('2d')
    const view: SeasonView = { summit: [0, 0], peaks: [], months: [] }
    if (!g || W === 0 || H === 0) return view
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.globalAlpha = 1
    const small = W < SMALL
    const night = light === 'night'

    const sc = Math.max(W / PICTURE[0], (H * (small ? 0.6 : 0.86)) / PICTURE[1])
    const iw = PICTURE[0] * sc
    const ih = PICTURE[1] * sc
    const ix = small ? W * 0.6 - iw * SUMMIT[0] : (W - iw) / 2
    const iy = H * (small ? 0.27 : 0.085)
    const sx = ix + iw * SUMMIT[0]
    const sy = iy + ih * SUMMIT[1]
    view.summit = [sx, sy]
    this.sky(g, W, H, small, night, picture, [ix, iy, iw, ih], C)

    const far = H * (small ? 0.54 : 0.47)
    const near = H * (small ? 0.7 : 0.715)
    const A = H * (small ? 0.11 : 0.25)
    const fog = g.createLinearGradient(0, far - H * 0.1, 0, far + 10)
    fog.addColorStop(0, mix(C.mist, C.mist, 0, 0))
    fog.addColorStop(1, mix(C.mist, C.mist, 0, 0.96))
    g.fillStyle = fog
    g.fillRect(0, far - H * 0.1, W, H)

    // The furthest first.
    for (let i = weeks.length - 1; i >= 0; i--) {
      const z = i - cam
      if (z < BEHIND) break
      const p = z < 0 ? 1 - z * 0.55 : 1 / (1 + 0.3 * z)
      const y = far + (near - far) * p
      const r = this.ridge(weeks[i])
      const span = W * (small ? 1 : 0.94) * p ** 0.42
      const x0 = (W - span) / 2 + (sx - W / 2) * (1 - p) * 0.55
      const amp = A * p ** 0.78
      const fade = z < 0 ? Math.max(0, 1 + z * 1.1) : 1
      if (fade > 0) this.week(g, W, H, r, i, { p, y, span, x0, amp, fade, z, floor: far + (near - far) / (1 + 0.3 * Math.max(0, z - 1)) }, night, C)
      if (Math.abs(z) < 0.5)
        weeks[i].days.forEach((day, k) => {
          let at = k * PER + PER / 2
          for (let q = k * PER + 8; q < (k + 1) * PER - 8; q++) if (r.h[q] > r.h[at]) at = q
          view.peaks.push({ day, x: x0 + ((k + 0.5) / 7) * span, foot: y, top: [x0 + ((at + 0.5) / N) * span, y - r.h[at] * amp] })
        })
      if (z > 0.3 && p > 0.2 && new Date(weeks[i].start).getDate() <= 7) view.months.push({ t: weeks[i].start, y: y - 12 * p, near: p })
    }
    g.globalAlpha = 1
    return view
  }

  /** The world's own mountain, lowered a little so race day has room for its flag. */
  private sky(g: CanvasRenderingContext2D, W: number, H: number, small: boolean, night: boolean, picture: HTMLImageElement | null, [ix, iy, iw, ih]: [number, number, number, number], C: SeasonColors) {
    g.fillStyle = C.sky
    g.fillRect(0, 0, W, H)
    if (picture?.complete && picture.naturalWidth > 0) {
      if (!small || !night) {
        // What is above the picture is its own sky, turned over. On a phone that is a lot of sky: its top edge is drawn out to fill it.
        g.save()
        g.translate(0, iy * 2)
        g.scale(1, -1)
        if (small) g.drawImage(picture, ix, iy, iw, iy / 0.03)
        else g.drawImage(picture, ix, iy, iw, ih)
        g.restore()
      }
      g.drawImage(picture, ix, iy, iw, ih)
      if (small && night) {
        const t = g.createLinearGradient(0, iy, 0, iy + ih * 0.1)
        const c = rgb(C.sky)
        t.addColorStop(0, mix(c, c, 0))
        t.addColorStop(1, mix(c, c, 0, 0))
        g.fillStyle = t
        g.fillRect(0, iy, W, ih * 0.1)
      }
    }
    const veil = (x1: number, y1: number, stops: [number, number][]) => {
      const v = g.createLinearGradient(0, 0, x1, y1)
      for (const [at, a] of stops) v.addColorStop(at, mix(C.veil, C.veil, 0, a))
      g.fillStyle = v
      g.fillRect(0, 0, W, H)
    }
    veil(0, H * 0.5, [[0, 0.5], [0.6, 0.1], [1, 0]])
    veil(W * 0.6, 0, [[0, 0.5], [1, 0]])
  }

  private week(g: CanvasRenderingContext2D, W: number, H: number, r: Ridge, index: number, at: { p: number; y: number; span: number; x0: number; amp: number; fade: number; z: number; floor: number }, night: boolean, C: SeasonColors) {
    const { p, y, span, x0, amp, fade, z, floor } = at
    const X = (k: number) => x0 + ((k + 0.5) / N) * span
    const Y = (k: number) => y - r.h[k] * amp
    /** The land goes on past Monday and Sunday, out of the picture. */
    const side = (x: number, h0: number, away: number) => {
      const low = rough(x / 46 + 90, index) * 0.16
      return y - (low + Math.max(0, h0 - low) * Math.exp(-away / (70 * p + 12))) * amp
    }
    // A far ridge is a few pixels tall: every third point is enough.
    const step = p < 0.3 ? 3 : 1
    g.globalAlpha = fade
    const t = Math.max(0, 1 - p) ** 0.8
    // Only down to the foot of the ridge in front, which covers the rest. Filling the window 50 times over is slow.
    const sill = z >= 1 ? Math.min(H, floor + 6) : H
    g.beginPath()
    g.moveTo(-9, sill)
    for (let x = -9; x < X(0); x += 6) g.lineTo(x, side(x, r.h[0], X(0) - x))
    for (let k = 0; k < N; k += step) g.lineTo(X(k), Y(k))
    for (let x = X(N - 1) + 4; x < W + 12; x += 6) g.lineTo(x, side(x, r.h[N - 1], x - X(N - 1)))
    g.lineTo(W + 9, sill)
    g.closePath()
    const body = g.createLinearGradient(0, y - amp, 0, y + H * 0.05 * p + 8)
    body.addColorStop(0, t < 0.5 ? mix(C.land, C.mid, t * 2) : mix(C.mid, C.mist, (t - 0.5) * 1.7))
    body.addColorStop(1, z < 0.5 ? mix(C.foot, C.foot, 0) : t < 0.5 ? mix(C.mist, C.mid, t < 0.4 ? 0.55 : 0.1) : mix(C.mist, C.mist, 0))
    g.fillStyle = body
    g.fill()

    if (p > 0.2 && night) {
      // Contour lines, as the world draws its own hills at night.
      g.strokeStyle = mix(C.contour, C.contour, 0, 0.2 * p)
      g.lineWidth = 1
      for (let c = 1; c < 7; c++) {
        g.beginPath()
        for (let k = 0; k < N; k += step) g.lineTo(X(k), y - r.h[k] * amp * (1 - c / 7))
        g.stroke()
      }
    } else if (p > 0.3) {
      // Light on the slopes that face the sun, shade on the ones that do not.
      const wide = span / N + 0.6
      for (let k = 2; k < N - 3; k++) {
        const slope = (r.h[k - 2] - r.h[k + 2]) * 5
        const lit = slope > 0
        const alpha = Math.min(0.4, Math.abs(slope) * 0.34) * (z < 0.5 ? 0.75 : 1) * (lit ? 1 : 0.55)
        if (alpha < 0.02) continue
        const long = amp * (0.16 + r.h[k] * 0.75)
        const c = lit ? C.sun : C.shade
        const s = g.createLinearGradient(0, Y(k), 0, Y(k) + long)
        s.addColorStop(0, mix(c, c, 0, alpha))
        s.addColorStop(1, mix(c, c, 0, 0))
        g.fillStyle = s
        const lean = (lit ? 1 : -1) * long * 0.32
        g.beginPath()
        g.moveTo(X(k), Y(k))
        g.lineTo(X(k) + wide, Y(k + 1))
        g.lineTo(X(k) + wide + lean, Y(k) + long)
        g.lineTo(X(k) + lean, Y(k) + long)
        g.fill()
      }
    }

    g.lineJoin = 'round'
    const line = Math.max(1, 4.2 * p)
    const alpha = 0.96 * Math.max(0.28, p ** 0.5)
    for (let k = 1; k < N; ) {
      const d = r.day[k]
      if (d < 0) {
        k++
        continue
      }
      const zone = zoneAt(r.pct[k], 100)
      g.beginPath()
      g.moveTo(X(k - 1), Y(k - 1))
      for (; k < N && r.day[k] === d && zoneAt(r.pct[k], 100) === zone; k++) g.lineTo(X(k), Y(k))
      g.strokeStyle = C.zones[zone]
      if (night && p > 0.3) {
        g.lineCap = 'butt'
        for (const [wide, a] of [[6, 0.1], [3, 0.22]]) {
          g.globalAlpha = fade * alpha * a
          g.lineWidth = line * wide
          g.stroke()
        }
      }
      g.lineCap = 'round'
      g.globalAlpha = fade * alpha
      g.lineWidth = line
      g.stroke()
    }
    g.globalAlpha = 1
  }
}
