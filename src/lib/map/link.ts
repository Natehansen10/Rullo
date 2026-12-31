/**
 * A planned road inside a link: `/road/#<code>`. The whole road is in the code,
 * so nothing is kept on a server, and the browser never sends what is after a
 * # to one. Heights are not in it: the friend's browser reads them from the
 * same ground. docs/plan-a-ride.md, "Sending a road".
 *
 * The code is numbers written six bits to a letter. The line is thinned to the
 * points that matter and each is written as the step from the last one.
 */
import { around, metersBetween, turn, type Place } from './geo'
import type { Home } from './draft'

export interface SentRoad {
  name: string
  /** Who sent it, or empty. */
  by: string
  home: Home
  stops: Place[]
  coffee: (Place & { name?: string }) | null
  /** The road as it is ridden, there and back. */
  line: Place[]
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const VERSION = 1
const HOMES: Home[] = [null, 'same', 'other']
/** One step of the grid the points are on, degrees: about 7 feet. */
const GRID = 2e-5
/** How far the thinned line may lie from the road, meters. */
const OFF_M = 4
/** Apps look for where a link ends, and may leave off a last - or _. */
const END = 'z'
const CHECK = 4
export const NAME_MAX = 80
export const BY_MAX = 24
const MAX_POINTS = 40_000

/** Which points to keep so that no other lies further than `off` from the line between them. `must`: always kept. */
function thin(line: Place[], off: number, must: number[]): number[] {
  const w = around(line[0])
  const at = line.map((p) => w.to(p))
  const keep = new Set([0, line.length - 1, ...must])
  const ends = [...keep].sort((a, b) => a - b)
  const todo: [number, number][] = ends.slice(1).map((e, i) => [ends[i], e])
  for (let job = todo.pop(); job; job = todo.pop()) {
    const [a, b] = job
    const [ax, az] = at[a]
    const dx = at[b][0] - ax
    const dz = at[b][1] - az
    const l2 = dx * dx + dz * dz
    let far = off
    let k = -1
    for (let i = a + 1; i < b; i++) {
      const px = at[i][0] - ax
      const pz = at[i][1] - az
      const t = l2 ? Math.min(1, Math.max(0, (px * dx + pz * dz) / l2)) : 0
      const d = Math.hypot(px - t * dx, pz - t * dz)
      if (d > far) (far = d), (k = i)
    }
    if (k < 0) continue
    keep.add(k)
    todo.push([a, k], [k, b])
  }
  return [...keep].sort((a, b) => a - b)
}

/** Four letters that change when any other letter does, so a link that was cut short is known. */
function check(text: string): string {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h ^= h >>> 15
  return Array.from({ length: CHECK }, (_, i) => LETTERS[(h >>> (i * 6)) & 63]).join('')
}

/** `line`: the road as it is ridden. */
export function writeRoad(r: SentRoad): string {
  let out = ''
  const num = (v: number) => {
    for (; v > 31; v = Math.floor(v / 32)) out += LETTERS[32 + (v % 32)]
    out += LETTERS[v]
  }
  const signed = (v: number) => num(v < 0 ? -2 * v - 1 : 2 * v)
  const text = (s: string) => {
    const all = [...s]
    num(all.length)
    all.forEach((c) => num(c.codePointAt(0) ?? 32))
  }
  // The way back is the way out again: only half of it is sent.
  const line = r.home === 'same' ? r.line.slice(0, Math.ceil(r.line.length / 2)) : r.line
  // Each stop as the point of the line it is on, in order.
  let from = 0
  const on = r.stops.map((s, i) => {
    if (i === 0) return 0
    if (i === r.stops.length - 1 && r.home !== 'other') return line.length - 1
    let best = from
    let near = Infinity
    for (let k = from; k < line.length; k++) {
      const m = metersBetween(line[k], s)
      if (m < near - 0.5) (near = m), (best = k)
      if (near < 60 && m > near + 400) break
    }
    return (from = best)
  })
  const kept = thin(line, OFF_M, on)
  num(VERSION)
  num(HOMES.indexOf(r.home))
  text([...r.name].slice(0, NAME_MAX).join(''))
  text([...r.by].slice(0, BY_MAX).join(''))
  num(r.coffee ? 1 : 0)
  if (r.coffee) {
    signed(Math.round(r.coffee.lat / GRID))
    signed(Math.round(r.coffee.lon / GRID))
    text([...(r.coffee.name ?? '')].slice(0, BY_MAX).join(''))
  }
  num(on.length)
  let had = 0
  for (const k of on) {
    const i = kept.indexOf(k)
    num(i - had)
    had = i
  }
  num(kept.length)
  let y = 0
  let x = 0
  for (const k of kept) {
    const v = Math.round(line[k].lat / GRID)
    const u = Math.round((x * GRID + (k ? turn(line[k].lon - x * GRID) : line[k].lon)) / GRID)
    signed(v - y)
    signed(u - x)
    y = v
    x = u
  }
  return check(out) + out + END
}

/** Null: not a whole road. */
export function readRoad(code: string): SentRoad | null {
  if (!code.endsWith(END) || code.length < 20) return null
  const body = code.slice(CHECK, -END.length)
  if (check(body) !== code.slice(0, CHECK)) return null
  let i = 0
  const num = (): number => {
    let v = 0
    for (let m = 1; ; m *= 32) {
      const c = LETTERS.indexOf(body[i++] ?? '?')
      if (c < 0 || m > 2 ** 40) throw new Error('Not a road.')
      v += (c & 31) * m
      if (c < 32) return v
    }
  }
  const signed = () => {
    const v = num()
    return v % 2 ? -(v + 1) / 2 : v / 2
  }
  const count = (most: number) => {
    const n = num()
    if (n > most) throw new Error('Not a road.')
    return n
  }
  const text = (most: number) =>
    Array.from({ length: count(most) }, () => String.fromCodePoint(count(0x10ffff)))
      .join('')
      .replace(/\p{C}/gu, '')
      .trim()
  try {
    if (num() !== VERSION) return null
    const home = HOMES[count(HOMES.length - 1)]
    const name = text(NAME_MAX)
    const by = text(BY_MAX)
    const coffee = count(1) ? { lat: signed() * GRID, lon: signed() * GRID, name: text(BY_MAX) || undefined } : null
    let at = 0
    const on = Array.from({ length: count(500) }, () => (at += num()))
    let y = 0
    let x = 0
    const line = Array.from({ length: count(MAX_POINTS) }, (): Place => {
      y += signed()
      x += signed()
      return { lat: y * GRID, lon: turn(x * GRID) }
    })
    if (i !== body.length || line.length < 2 || on.length < 2 || at >= line.length || line.some((p) => !(Math.abs(p.lat) < 85))) return null
    return { name, by, home, coffee, stops: on.map((k) => line[k]), line: home === 'same' ? [...line, ...line.slice(0, -1).reverse()] : line }
  } catch {
    return null
  }
}

/** Through `road/index.html`, so the link has its own preview card. It goes on to `#/road/<code>`. */
export const roadLink = (code: string): string => `${window.location.origin}${import.meta.env.BASE_URL}road/#${code}`
