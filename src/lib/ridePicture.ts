/**
 * A finished ride as a tall picture (1080 x 1920) to send to a friend: the
 * finish screen's picture, the total output and the ride's own power along the
 * foot. Drawn on a canvas in the browser; nothing is sent anywhere.
 */
import { powerBars } from './powerBars'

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

export async function drawRidePicture(p: RidePicture): Promise<Blob> {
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

/** On a phone or tablet, the share sheet; on a computer, a file in Downloads. */
export async function saveRidePicture(p: RidePicture, name: string): Promise<'saved' | 'shared' | 'cancelled'> {
  const blob = await drawRidePicture(p)
  const file = new File([blob], name, { type: 'image/jpeg' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled'
      // The sheet did not open: save the file instead.
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return 'saved'
}
