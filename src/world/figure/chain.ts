/** The chain: one thin band round the ring, the two pulleys and the cassette. The shader draws its links and moves them (paintChain in bike.glsl). */
import * as THREE from 'three'
import { clamp, lerp } from '../noise'
import { BB, PART, REAR } from './rig'

/** What it runs round, seen from the right: how far forward and up, the radius, and whether the chain lies on the outside (1) or passes on the inside (-1). */
const ROUND = [
  { x: BB[2], y: BB[1], r: 0.1045, way: 1 },
  { x: -0.392, y: 0.193, r: 0.0205, way: 1 },
  { x: -0.428, y: 0.27, r: 0.0205, way: -1 },
  { x: -REAR[2], y: REAR[1], r: 0.0395, way: 1 },
]
/** Links in the whole chain. The same number is in paintChain. */
const LINKS = 112
/** Meters right of the middle, and half the band's thickness and width. */
const SIDE = 0.0465
const THICK = 0.0032
const WIDE = 0.0043

type XY = [number, number]

/** Points once round, the last one where the first is, and how far along each one is, 0 to 1. */
function path(): { points: XY[]; share: number[]; length: number } {
  const n = ROUND.length
  /** The straight piece from one wheel to the next: where it leaves, where it lands. */
  const straight = ROUND.map((a, i) => {
    const b = ROUND[(i + 1) % n]
    const angle = Math.atan2(b.x - a.x, b.y - a.y) - Math.acos(clamp((a.r * a.way - b.r * b.way) / Math.hypot(b.x - a.x, b.y - a.y), -1, 1))
    const off = (w: typeof a): XY => [w.x + Math.sin(angle) * w.r * w.way, w.y + Math.cos(angle) * w.r * w.way]
    return [off(a), off(b)]
  })
  const points: XY[] = []
  ROUND.forEach((w, i) => {
    const turn = ([x, y]: XY) => Math.atan2(x - w.x, y - w.y)
    const from = turn(straight[(i - 1 + n) % n][1])
    let to = turn(straight[i][0])
    // From up toward forward on the outside, the other way round on the inside.
    if (w.way > 0) while (to < from) to += Math.PI * 2
    else while (to > from) to -= Math.PI * 2
    const steps = Math.max(2, Math.ceil(Math.abs(to - from) / 0.15))
    for (let q = 0; q <= steps; q++) points.push([w.x + Math.sin(lerp(from, to, q / steps)) * w.r, w.y + Math.cos(lerp(from, to, q / steps)) * w.r])
  })
  points.push(points[0])
  let length = 0
  const share = points.map(([x, y], i) => (length += i ? Math.hypot(x - points[i - 1][0], y - points[i - 1][1]) : 0))
  return { points, share: share.map((s) => s / length), length }
}

export function chain(): THREE.BufferGeometry {
  const { points, share, length } = path()
  const n = points.length
  const P = new Float32Array(n * 12)
  const N = new Float32Array(n * 12)
  const T = new Float32Array(n * 16)
  const I: number[] = []
  points.forEach(([x, y], i) => {
    const a = points[i ? i - 1 : n - 2]
    const b = points[i < n - 1 ? i + 1 : 1]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1])
    // Out of the loop, in its own plane.
    const [ox, oy] = [(a[1] - b[1]) / l, (b[0] - a[0]) / l]
    for (let q = 0; q < 4; q++) {
      const [out, across] = [[1, 0], [0, 1], [-1, 0], [0, -1]][q]
      const k = i * 4 + q
      P.set([SIDE + across * WIDE, y + out * oy * THICK, -x - out * ox * THICK], k * 3)
      N.set([across, out * oy, -out * ox], k * 3)
      T.set([PART.chain / 255, 1, share[i], 0.5 + 0.5 * out], k * 4)
      const next = i * 4 + ((q + 1) % 4)
      if (i < n - 1) I.push(k, next, k + 4, next, next + 4, k + 4)
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
  g.setAttribute('tint', new THREE.BufferAttribute(T, 4))
  g.setIndex(I)
  g.userData.length = length
  return g
}

/** How far the chain has run when the crank stands at `phase`, in links. It starts over every two, so the number stays small. */
export const chainRun = (phase: number, length: number): number => (((-phase * ROUND[0].r) / length) * LINKS) % 2
