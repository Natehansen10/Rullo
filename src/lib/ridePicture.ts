/**
 * A finished ride as a picture to send to a friend or add to Strava, in two
 * shapes: Tall (2160 x 3840) and Post (2160 x 2700). The ride is drawn as a
 * model, the land along its road with the watts standing on it
 * (src/world/keepsake.ts), under its name and over four numbers.
 *
 * Where the model cannot be drawn (no 3D, or the course is gone) the picture
 * is the older poster: the finish screen's picture and the ride's own power
 * along the foot.
 *
 * Everything is drawn in the browser. Nothing is sent anywhere.
 */
import type { Course } from './course'
import { powerBars } from './powerBars'
import type { SampleRow } from './recorder'
import type { KeepsakeLook, KeepsakeSecond } from '../world/keepsake'

const W = 1080
const H = 1920
const PAD = 72
const BARS = 220
/** Where the power starts to rise from, and how tall it can get. */
const SKYLINE_H = 260
const WORDMARK_H = 92

export interface RidePicture {
  cover: string
  date: string
  title: string
  facts: string[]
  /** Total output in kJ, as written. */
  output: string
  stats: { value: string; label: string }[]
  powerW: number[]
  ftpW: number
}

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const img = new Image()
    img.onload = () => ok(img)
    img.onerror = () => no(new Error(`Could not load ${src}`))
    img.src = src
  })

/** The older poster, 1080 x 1920. */
export async function drawPoster(p: RidePicture): Promise<Blob> {
  const css = getComputedStyle(document.documentElement)
  const color = (name: string) => css.getPropertyValue(`--ww-${name}`).trim()
  const fg = color('fg')
  const ink = color('veil')
  const sans = color('font-sans')
  const display = color('font-display')
  const [cover, mark] = await Promise.all([
    load(p.cover),
    load('/brand/rullo-wordmark-solid.svg'),
    document.fonts.load(`700 80px ${sans}`),
    document.fonts.load(`600 80px ${sans}`),
    document.fonts.load(`italic 400 80px ${display}`),
  ])

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This browser cannot draw the picture.')

  // The picture fills the frame. Its right side has the light.
  const scale = Math.max(W / cover.naturalWidth, H / cover.naturalHeight)
  const cw = cover.naturalWidth * scale
  const ch = cover.naturalHeight * scale
  c.fillStyle = ink
  c.fillRect(0, 0, W, H)
  c.drawImage(cover, (W - cw) * 0.78, (H - ch) / 2, cw, ch)

  // The veil: dark at the foot for the numbers, a little at the top for the wordmark.
  const veil = (y0: number, y1: number, stops: [number, number][]) => {
    const g = c.createLinearGradient(0, y0, 0, y1)
    for (const [at, a] of stops) g.addColorStop(at, `color-mix(in srgb, ${ink} ${a}%, transparent)`)
    c.fillStyle = g
    c.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0))
  }
  veil(0, H, [[0, 26], [1, 26]])
  veil(0, 460, [[0, 36], [1, 0]])
  veil(H, 560, [[0, 100], [0.1, 98], [0.45, 72], [0.75, 40], [1, 0]])

  // The wordmark, in the text color.
  const mw = Math.round((WORDMARK_H * 1583) / 511)
  const tint = document.createElement('canvas')
  tint.width = mw
  tint.height = WORDMARK_H
  const m = tint.getContext('2d')
  if (m) {
    m.drawImage(mark, 0, 0, mw, WORDMARK_H)
    m.globalCompositeOperation = 'source-in'
    m.fillStyle = fg
    m.fillRect(0, 0, mw, WORDMARK_H)
    c.drawImage(tint, PAD, 80)
  }

  c.fillStyle = fg
  const text = (s: string, x: number, y: number, font: string, o: { wide?: boolean; track?: number; max?: number } = {}) => {
    c.font = font
    if ('fontStretch' in c) c.fontStretch = o.wide ? 'semi-expanded' : 'normal'
    if ('letterSpacing' in c) c.letterSpacing = `${o.track ?? 0}px`
    if (o.max) {
      // A long workout name gets smaller, never cut.
      let size = Number(/(\d+)px/.exec(font)?.[1])
      while (size > 24 && c.measureText(s).width > o.max) {
        size -= 4
        c.font = font.replace(/\d+px/, `${size}px`)
      }
    }
    c.fillText(s, x, y)
    return c.measureText(s).width
  }
  const room = W - PAD * 2
  text(p.date, PAD, 534, `600 30px ${sans}`)
  text(p.title, PAD, 752, `italic 400 208px ${display}`, { track: -3, max: room })
  text(p.facts.join('  ·  '), PAD, 856, `600 36px ${sans}`, { max: room })
  text('Total output', PAD, 964, `600 30px ${sans}`)
  // The number and its unit on one line, whatever the ride came to.
  let size = 380
  const wide = () => {
    c.font = `700 ${size}px ${sans}`
    if ('fontStretch' in c) c.fontStretch = 'semi-expanded'
    if ('letterSpacing' in c) c.letterSpacing = `${-size * 0.05}px`
    return c.measureText(p.output).width
  }
  while (size > 120 && wide() > room - 130) size -= 10
  const w = text(p.output, PAD - size * 0.03, 1274, `700 ${size}px ${sans}`, { wide: true, track: -size * 0.05 })
  text('kJ', PAD + w + 14, 1274, `700 88px ${sans}`, { wide: true })
  p.stats.slice(0, 6).forEach((s, i) => {
    const x = PAD + (i % 3) * 312
    const y = 1412 + Math.floor(i / 3) * 140
    text(s.value, x, y, `700 66px ${sans}`, { wide: true, track: -1 })
    text(s.label, x, y + 42, `400 28px ${sans}`)
  })

  // The ride itself, along the foot.
  const bw = W / BARS
  powerBars(p.powerW, p.ftpW, BARS).forEach((b, i) => {
    const h = b.h * SKYLINE_H
    const z = color(`z${b.zone}`)
    const g = c.createLinearGradient(0, H - SKYLINE_H, 0, H)
    g.addColorStop(0, z)
    g.addColorStop(1, `color-mix(in srgb, ${z} 45%, ${ink})`)
    c.fillStyle = g
    c.fillRect(i * bw + 0.5, H - h, bw - 1, h)
  })

  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Could not make the picture.'))), 'image/jpeg', 0.92))
}

// --- the ride as a model ---

export type PictureShape = 'Tall' | 'Post'

export interface ModelPicture {
  /** The workout's name, or Free ride. */
  title: string
  date: string
  /** The road's name. */
  place: string
  /** Up to four. */
  stats: { value: string; label: string }[]
  /** The road that was ridden. Null for a ride with no course: the riding world's flat loop. */
  course: Course | null
  samples: SampleRow[]
  ftpW: number
}

/** Drawn at twice the size it is laid out at. */
const SHARP = 2
const MODEL_W = 1080
const MODEL_H = 1000
const EDGE = 72
const LAYOUT = {
  Tall: { h: 1920, titlePx: 250, titleTop: 300, lines: 2, model: 640, stats: 150 },
  Post: { h: 1350, titlePx: 170, titleTop: 214, lines: 1, model: 226, stats: 86 },
} as const

/** The ride as the model reads it. */
export const modelSeconds = (samples: SampleRow[], onCourse: boolean): KeepsakeSecond[] => samples.map((s) => ({ m: (onCourse ? s.courseM : s.distanceM) ?? 0, w: s.powerW, lap: s.lap }))

/** The model's colors, from the tokens. */
export function modelLook(): KeepsakeLook {
  const css = getComputedStyle(document.documentElement)
  const color = (name: string) => css.getPropertyValue(`--ww-${name}`).trim()
  return {
    zones: [1, 2, 3, 4, 5, 6, 7].map((z) => color(`z${z}`)),
    sun: color('keep-sun'),
    sky: color('keep-air'),
    bounce: color('keep-bounce'),
    shade: color('keep-shade'),
    flagLight: color('keep-flag'),
    flagDark: color('keep-ink'),
  }
}

/** Draws the model once and returns how to put it in either shape. Throws where the browser cannot draw 3D. */
export async function makeModelPicture(p: ModelPicture): Promise<(shape: PictureShape) => HTMLCanvasElement> {
  const css = getComputedStyle(document.documentElement)
  const color = (name: string) => css.getPropertyValue(`--ww-${name}`).trim()
  const sans = color('font-sans')
  const display = color('font-display')
  const [{ drawKeepsake }, mark] = await Promise.all([
    import('../world/keepsake'),
    load('/brand/rullo-wordmark-solid.svg'),
    document.fonts.load(`700 80px ${sans}`),
    document.fonts.load(`600 80px ${sans}`),
    document.fonts.load(`italic 400 80px ${display}`),
  ])
  const model = drawKeepsake(
    p.course,
    modelSeconds(p.samples, !!p.course),
    p.ftpW,
    modelLook(),
    MODEL_W * SHARP,
    MODEL_H * SHARP,
  )
  const ink = color('keep-ink')

  return (shape) => {
    const L = LAYOUT[shape]
    const canvas = document.createElement('canvas')
    canvas.width = MODEL_W * SHARP
    canvas.height = L.h * SHARP
    const c = canvas.getContext('2d')
    if (!c) throw new Error('This browser cannot draw the picture.')
    c.scale(SHARP, SHARP)
    const sky = c.createLinearGradient(0, 0, 0, L.h)
    ;[0, 0.34, 0.62, 1].forEach((at, i) => sky.addColorStop(at, color(`keep-sky-${i + 1}`)))
    c.fillStyle = sky
    c.fillRect(0, 0, MODEL_W, L.h)

    const font = (f: string, o: { wide?: boolean; track?: number } = {}) => {
      c.font = f
      if ('fontStretch' in c) c.fontStretch = o.wide ? 'semi-expanded' : 'normal'
      if ('letterSpacing' in c) c.letterSpacing = `${o.track ?? 0}px`
    }
    const room = MODEL_W - EDGE * 2
    const widest = (lines: string[], px: number) => {
      font(`italic 400 ${px}px ${display}`, { track: -3 })
      return Math.max(...lines.map((t) => c.measureText(t).width))
    }
    // One line as large as it goes. A long name takes two where there is room, and gets smaller, never cut.
    const words = p.title.split(' ')
    let lines = [p.title]
    let px: number = L.titlePx
    if (L.lines > 1 && words.length > 1 && widest(lines, L.titlePx * 0.8) > room) {
      const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
      px = L.titlePx * 0.8
      // As much on the first line as fits; else the most even split.
      const fits = splits.filter((q) => widest(q, px) <= room)
      lines = fits.length ? fits[fits.length - 1] : splits.reduce((a, b) => (widest(b, 100) < widest(a, 100) ? b : a))
    }
    while (px > 40 && widest(lines, px) > room) px -= 2
    const lead = px * 0.92
    const titleFoot = L.titleTop + px * 0.8 + lead * (lines.length - 1)

    c.drawImage(model, 0, L.model + (lines.length > 1 ? 30 : 0), MODEL_W, MODEL_H)

    // The wordmark, in the ink.
    const mh = 84
    const mw = Math.round((mh * 1583) / 511)
    const tint = document.createElement('canvas')
    tint.width = mw * SHARP
    tint.height = mh * SHARP
    const m = tint.getContext('2d')
    if (m) {
      m.drawImage(mark, 0, 0, tint.width, tint.height)
      m.globalCompositeOperation = 'source-in'
      m.fillStyle = ink
      m.fillRect(0, 0, tint.width, tint.height)
      c.drawImage(tint, EDGE, 76, mw, mh)
    }

    c.fillStyle = ink
    font(`600 34px ${sans}`)
    c.textAlign = 'right'
    c.fillText(shape === 'Tall' ? p.date : p.place, MODEL_W - EDGE, 134)
    c.textAlign = 'left'
    font(`italic 400 ${px}px ${display}`, { track: -3 })
    lines.forEach((t, i) => c.fillText(t, EDGE - 6, L.titleTop + px * 0.8 + lead * i))
    if (shape === 'Tall') {
      font(`600 38px ${sans}`)
      c.fillText(p.place, EDGE, titleFoot + 92)
    }

    // The numbers, spread from edge to edge, as large as they fit.
    const stats = p.stats.slice(0, 4)
    let size = 78
    const widths = () =>
      stats.map((s) => {
        font(`700 ${size}px ${sans}`, { wide: true, track: -2 })
        const v = c.measureText(s.value).width
        font(`400 29px ${sans}`)
        return Math.max(v, c.measureText(s.label).width)
      })
    const total = () => widths().reduce((a, b) => a + b, 0) + 32 * (stats.length - 1)
    while (size > 40 && total() > room) size -= 2
    const each = widths()
    const between = (room - each.reduce((a, b) => a + b, 0)) / Math.max(1, stats.length - 1)
    let x = EDGE
    stats.forEach((s, i) => {
      const y = L.h - L.stats
      font(`700 ${size}px ${sans}`, { wide: true, track: -2 })
      c.fillText(s.value, x, y - 42)
      font(`400 29px ${sans}`)
      c.fillText(s.label, x, y)
      x += each[i] + between
    })
    return canvas
  }
}

export const asBlob = (canvas: HTMLCanvasElement, type: 'image/jpeg' | 'image/png'): Promise<Blob> =>
  new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Could not make the picture.'))), type, 0.93))

/** Whether this device has a share sheet to hand a picture to. Computers get a file instead. */
export function canShare(file: File): boolean {
  return matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [file] })
}

/** On a phone or tablet, the share sheet; on a computer, a file in Downloads. Call it straight from the press. */
export async function sendPicture(file: File): Promise<'saved' | 'shared' | 'cancelled'> {
  if (canShare(file)) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled'
      // The sheet did not open: save the file instead.
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return 'saved'
}
