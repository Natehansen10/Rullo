/**
 * The rider and the bike, made from shapes in code like everything else here.
 * Local space: x right, y up, -z forward, meters, the rear wheel's contact near the origin.
 * The legs follow the crank with two-bone IK, so the feet turn at the rider's real cadence.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp, lerp } from './noise'

type V3 = readonly [number, number, number]
type Paint = (x: number, y: number, z: number, d: Dyes) => V3

/** The colors a rider can pick, as CSS colors. The world is told them; the choices are src/lib/riderLook.ts. */
export interface Dress {
  jersey: string
  /** The bands on the jersey. */
  trim: string
  /** Down the middle of the helmet. */
  stripe: string
  helmet: string
  bike: string
}
type Dyes = Record<keyof Dress, V3>

/** A rounded cone from a to b. `k`: how softly it joins what came before. */
interface Blob {
  a: V3
  b: V3
  ra: number
  rb: number
  paint: V3 | Paint
  k?: number
}

const OLIVE: V3 = [0.2, 0.25, 0.045]
const CREAM: V3 = [0.86, 0.8, 0.66]
const INK: V3 = [0.018, 0.02, 0.022]
const SKIN: V3 = [0.46, 0.25, 0.155]
const STEEL: V3 = [0.4, 0.41, 0.42]
const RED: V3 = [0.62, 0.1, 0.045]
/** What a rider wears until told otherwise: the past rides always do. */
const PLAIN: Dyes = { jersey: OLIVE, trim: CREAM, stripe: RED, helmet: CREAM, bike: CREAM }

/** How coarse the shapes being made are: 1 on the road, more for riders further off, less for a still picture (scripts/riders). */
let grain = 1
/** Turns blobs into one smooth skin (surface nets on a small grid). Runs once, on load. */
function skin(blobs: Blob[], size: number, paints: (V3 | Paint)[] = []): THREE.BufferGeometry {
  const cell = size * grain
  const lo = [1e9, 1e9, 1e9]
  const hi = [-1e9, -1e9, -1e9]
  for (const b of blobs)
    for (let q = 0; q < 3; q++) {
      lo[q] = Math.min(lo[q], b.a[q] - b.ra, b.b[q] - b.rb)
      hi[q] = Math.max(hi[q], b.a[q] + b.ra, b.b[q] + b.rb)
    }
  // Where two parts join, the skin swells past both of them.
  const room = Math.max(2 * cell, 0.02)
  const n = [0, 1, 2].map((q) => Math.ceil((hi[q] - lo[q] + 2 * room) / cell) + 1)
  const o = [0, 1, 2].map((q) => lo[q] - room)
  const one = (b: Blob, x: number, y: number, z: number) => {
    const dx = b.b[0] - b.a[0],
      dy = b.b[1] - b.a[1],
      dz = b.b[2] - b.a[2]
    const t = clamp(((x - b.a[0]) * dx + (y - b.a[1]) * dy + (z - b.a[2]) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1)
    return Math.hypot(x - b.a[0] - dx * t, y - b.a[1] - dy * t, z - b.a[2] - dz * t) - lerp(b.ra, b.rb, t)
  }
  const dist = (x: number, y: number, z: number, some = blobs) => {
    let d = 1e9
    for (const b of some) {
      const e = one(b, x, y, z),
        k = b.k ?? 0.03
      if (d > 1e8) d = e
      else {
        const h = Math.max(k - Math.abs(d - e), 0) / k
        d = Math.min(d, e) - h * h * k * 0.25
      }
    }
    return d
  }
  const [nx, ny, nz] = n
  const F = new Float32Array(nx * ny * nz)
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  // In blocks: one look at the middle says whether the surface can be inside. Most blocks are empty air or solid.
  const Q = 5,
    local = new Map<number, Blob[]>(),
    block = (i: number, j: number, k: number) => Math.floor(i / Q) + 1000 * (Math.floor(j / Q) + 1000 * Math.floor(k / Q)),
    reach = (Q - 1) * 0.5 * cell * Math.sqrt(3) * 1.15
  for (let k = 0; k < nz; k += Q)
    for (let j = 0; j < ny; j += Q)
      for (let i = 0; i < nx; i += Q) {
        const h = (Q - 1) / 2,
          mid = dist(o[0] + (i + h) * cell, o[1] + (j + h) * cell, o[2] + (k + h) * cell),
          near = Math.abs(mid) < reach + cell
        // The parts that can matter in this block, in their order: the rest are too far off to touch it.
        const some = near ? blobs.filter((b) => one(b, o[0] + (i + h) * cell, o[1] + (j + h) * cell, o[2] + (k + h) * cell) < mid + 2 * reach + 0.16) : blobs
        if (near) local.set(block(i, j, k), some)
        for (let c = k; c < Math.min(nz, k + Q); c++)
          for (let b = j; b < Math.min(ny, j + Q); b++)
            for (let a = i; a < Math.min(nx, i + Q); a++) F[id(a, b, c)] = near ? dist(o[0] + a * cell, o[1] + b * cell, o[2] + c * cell, some) : mid
      }
  const P: number[] = [],
    N: number[] = [],
    K: number[] = [],
    I: number[] = [],
    at = new Int32Array(nx * ny * nz).fill(-1)
  const E = [
    [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
  ]
  const f = new Float32Array(8)
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0
        for (let c = 0; c < 8; c++) {
          f[c] = F[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]
          if (f[c] < 0) inside++
        }
        if (inside === 0 || inside === 8) continue
        let sx = 0,
          sy = 0,
          sz = 0,
          m = 0
        for (const [a, b] of E) {
          if (f[a] < 0 === f[b] < 0) continue
          const t = f[a] / (f[a] - f[b])
          sx += lerp(a & 1, b & 1, t)
          sy += lerp((a >> 1) & 1, (b >> 1) & 1, t)
          sz += lerp(a >> 2, b >> 2, t)
          m++
        }
        const x = o[0] + (i + sx / m) * cell,
          y = o[1] + (j + sy / m) * cell,
          z = o[2] + (k + sz / m) * cell,
          h = cell * 0.6,
          some = local.get(block(i, j, k)) ?? blobs
        const gx = dist(x + h, y, z, some) - dist(x - h, y, z, some),
          gy = dist(x, y + h, z, some) - dist(x, y - h, z, some),
          gz = dist(x, y, z + h, some) - dist(x, y, z - h, some),
          l = Math.hypot(gx, gy, gz) || 1
        let best = 1e9,
          who = some[0]
        for (const b of some) {
          const d = one(b, x, y, z)
          if (d < best) {
            best = d
            who = b
          }
        }
        at[id(i, j, k)] = P.length / 3
        P.push(x, y, z)
        N.push(gx / l, gy / l, gz / l)
        K.push(...(typeof who.paint === 'function' ? who.paint(x, y, z, PLAIN) : who.paint))
        paints.push(who.paint)
      }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) I.push(a, c, b, b, c, d)
    else I.push(a, b, c, b, d, c)
  }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v = F[id(i, j, k)] < 0
        if (v !== F[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j - 1, k)], at[id(i, j, k)], !v)
        if (v !== F[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], v)
        if (v !== F[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i - 1, j, k)], at[id(i, j, k)], !v)
      }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3))
  g.setIndex(I)
  return g
}

/** The same shape in other colors: only what the rider picked is worked out again. */
function dyed(g: THREE.BufferGeometry, paints: (V3 | Paint)[], d: Dyes): THREE.BufferGeometry {
  const out = g.clone(),
    p = out.getAttribute('position'),
    c = out.getAttribute('color')
  paints.forEach((q, i) => typeof q === 'function' && c.setXYZ(i, ...q(p.getX(i), p.getY(i), p.getZ(i), d)))
  return out
}

function painted(g: THREE.BufferGeometry, c: V3): THREE.BufferGeometry {
  const n = g.attributes.position.count,
    a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) a.set(c, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  g.deleteAttribute('uv')
  return g
}

const Y = new THREE.Vector3(0, 1, 0)
/** A round tube between two points. */
function tube(a: V3, b: V3, ra: number, rb: number, c: V3): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a),
    d = new THREE.Vector3(...b).sub(A),
    l = d.length(),
    g = new THREE.CylinderGeometry(rb, ra, l, grain < 1 ? 32 : 10, 1)
  g.translate(0, l / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()))
  g.translate(...a)
  return painted(g, c)
}

const WHEEL_R = 0.34
const REAR: V3 = [0, WHEEL_R, 0.42]
const FRONT: V3 = [0, WHEEL_R, -0.58]
const BB: V3 = [0, 0.275, 0]
const CRANK = 0.17
const THIGH = 0.445
const SHIN = 0.45
const HIP: V3 = [0.088, 0.985, 0.16]

function frameGeometry(paint: V3): THREE.BufferGeometry {
  const seat: V3 = [0, 0.78, 0.155],
    headT: V3 = [0, 0.86, -0.4],
    headB: V3 = [0, 0.73, -0.445],
    parts = [
      tube(BB, seat, 0.021, 0.019, paint),
      tube(seat, [0, 0.95, 0.205], 0.0145, 0.0145, INK),
      tube([0, 0.775, 0.15], headT, 0.018, 0.021, paint),
      tube(BB, headB, 0.028, 0.026, paint),
      tube(headB, headT, 0.026, 0.024, paint),
      tube(headT, [0, 0.91, -0.415], 0.017, 0.017, INK),
      tube([0, 0.91, -0.41], [0, 0.925, -0.51], 0.018, 0.018, INK),
      tube([-0.205, 0.925, -0.51], [0.205, 0.925, -0.51], 0.0145, 0.0145, INK),
      tube([0, 0.955, 0.27], [0, 0.965, 0.17], 0.05, 0.045, INK),
      tube([0, 0.965, 0.18], [0, 0.972, 0.05], 0.045, 0.018, INK),
      // Chainring and cassette.
      painted(new THREE.CylinderGeometry(0.098, 0.098, 0.006, 28).rotateZ(Math.PI / 2).translate(0.05, BB[1], BB[2]), STEEL),
      painted(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 18).rotateZ(Math.PI / 2).translate(0.045, REAR[1], REAR[2]), STEEL),
      tube([0.05, BB[1] + 0.097, 0], [0.05, REAR[1] + 0.043, REAR[2]], 0.004, 0.004, INK),
      tube([0.05, BB[1] - 0.097, 0], [0.05, REAR[1] - 0.05, REAR[2]], 0.004, 0.004, INK),
      // Bottles.
      tube([0, 0.42, -0.15], [0, 0.56, -0.285], 0.036, 0.036, CREAM),
      // Rear light.
      painted(new THREE.BoxGeometry(0.03, 0.05, 0.02).translate(0, 0.86, 0.215), [2.6, 0.12, 0.05]),
    ]
  for (const s of [-1, 1]) {
    parts.push(
      tube([0.03 * s, BB[1], BB[2] + 0.02], [0.062 * s, REAR[1], REAR[2]], 0.011, 0.009, paint),
      tube([0.02 * s, 0.76, 0.16], [0.062 * s, REAR[1], REAR[2]], 0.009, 0.008, paint),
      tube([0.028 * s, 0.72, -0.45], [0.05 * s, FRONT[1], FRONT[2]], 0.016, 0.01, paint),
      // Tops, hoods and drops.
      tube([0.205 * s, 0.925, -0.51], [0.21 * s, 0.93, -0.585], 0.0145, 0.016, INK),
      tube([0.21 * s, 0.93, -0.575], [0.212 * s, 0.975, -0.64], 0.019, 0.014, INK),
      tube([0.21 * s, 0.93, -0.585], [0.215 * s, 0.86, -0.61], 0.0145, 0.0145, INK),
      tube([0.215 * s, 0.86, -0.61], [0.22 * s, 0.8, -0.555], 0.0145, 0.0145, INK),
      tube([0.22 * s, 0.8, -0.555], [0.225 * s, 0.79, -0.46], 0.0145, 0.0145, INK),
    )
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()))
}

function wheelGeometry(): THREE.BufferGeometry {
  const round: [number, number] = grain > 1 ? [5, 32] : grain < 1 ? [24, 180] : [10, 56]
  const parts = [
    painted(new THREE.TorusGeometry(WHEEL_R - 0.013, 0.0145, ...round).rotateY(Math.PI / 2), [0.012, 0.012, 0.013]),
    painted(new THREE.TorusGeometry(WHEEL_R - 0.045, 0.024, ...round).scale(1, 1, 0.42).rotateY(Math.PI / 2), INK),
    painted(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 10).rotateZ(Math.PI / 2), STEEL),
  ]
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2
    parts.push(tube([i % 2 ? 0.03 : -0.03, 0, 0], [0, Math.cos(a) * 0.28, Math.sin(a) * 0.28], 0.0014, 0.0014, STEEL))
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()))
}

const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
/** 0 below `at`, 1 above it, and soft over `w` meters between. */
const edge = (v: number, at: number, w = 0.012) => clamp((v - at) / w + 0.5, 0, 1)

function bodyGeometry(paints: (V3 | Paint)[]): THREE.BufferGeometry {
  // A band across the back of the jersey, and one on each sleeve.
  const jersey: Paint = (x, y, z, d) => {
    const along = (0.16 - z) * 0.76 + (y - 1.0) * 0.65
    const c = mix(d.jersey, d.trim, Math.max(edge(along, 0.31) * (1 - edge(along, 0.375)), edge(Math.abs(x), 0.225)))
    return mix(INK, c, edge(along, 0.115))
  }
  const B: Blob[] = [
    { a: [-0.062, 0.99, 0.175], b: [0.062, 0.99, 0.175], ra: 0.112, rb: 0.112, paint: INK },
    { a: [-0.035, 1.12, 0.045], b: [0.035, 1.12, 0.045], ra: 0.118, rb: 0.118, paint: jersey, k: 0.12 },
    { a: [-0.07, 1.235, -0.085], b: [0.07, 1.235, -0.085], ra: 0.116, rb: 0.116, paint: jersey, k: 0.12 },
    { a: [-0.12, 1.325, -0.2], b: [0.12, 1.325, -0.2], ra: 0.082, rb: 0.082, paint: jersey, k: 0.09 },
    { a: [0, 1.36, -0.24], b: [0, 1.425, -0.32], ra: 0.056, rb: 0.052, paint: SKIN, k: 0.05 },
    { a: [0, 1.455, -0.37], b: [0, 1.43, -0.395], ra: 0.083, rb: 0.07, paint: SKIN, k: 0.02 },
  ]
  for (const s of [-1, 1])
    B.push(
      { a: [0.165 * s, 1.325, -0.215], b: [0.215 * s, 1.215, -0.33], ra: 0.062, rb: 0.049, paint: jersey, k: 0.06 },
      { a: [0.215 * s, 1.215, -0.33], b: [0.238 * s, 1.115, -0.415], ra: 0.047, rb: 0.038, paint: SKIN, k: 0.02 },
      { a: [0.238 * s, 1.115, -0.415], b: [0.214 * s, 0.995, -0.565], ra: 0.041, rb: 0.026, paint: SKIN, k: 0.03 },
      { a: [0.213 * s, 0.985, -0.58], b: [0.205 * s, 0.965, -0.625], ra: 0.033, rb: 0.027, paint: INK, k: 0.02 },
    )
  return skin(B, 0.0105, paints)
}

function helmetGeometry(paints: (V3 | Paint)[]): THREE.BufferGeometry {
  const paint: Paint = (x, y, z, d) => {
    const top = edge(y, 1.462 - (z + 0.38) * 0.12, 0.004)
    const groove = edge(0.0085 - Math.abs(Math.abs(x) - 0.042), 0, 0.004) * edge(y, 1.5, 0.004)
    return mix(INK, mix(d.helmet, d.stripe, edge(0.02 - Math.abs(x), 0, 0.004)), top * (1 - groove))
  }
  return skin(
    [
      { a: [0, 1.478, -0.435], b: [0, 1.492, -0.36], ra: 0.088, rb: 0.102, paint },
      { a: [0, 1.492, -0.36], b: [0, 1.482, -0.25], ra: 0.102, rb: 0.062, paint, k: 0.06 },
    ],
    0.0075,
    paints,
  )
}

/** Thigh and shin hang down from their joint, along -y. */
function thighGeometry(): THREE.BufferGeometry {
  const paint: Paint = (_x, y) => (y > -0.3 ? INK : SKIN)
  return skin(
    [
      { a: [0, 0.01, 0.01], b: [0, -0.2, -0.012], ra: 0.09, rb: 0.075, paint },
      { a: [0, -0.2, -0.012], b: [0, -THIGH, 0], ra: 0.074, rb: 0.052, paint, k: 0.05 },
    ],
    0.0135,
  )
}
function shinGeometry(): THREE.BufferGeometry {
  const paint: Paint = (_x, y) => (y < -0.3 ? CREAM : SKIN)
  return skin(
    [
      { a: [0, 0, 0], b: [0, -0.14, 0.02], ra: 0.05, rb: 0.056, paint },
      { a: [0, -0.14, 0.02], b: [0, -SHIN, 0], ra: 0.056, rb: 0.03, paint, k: 0.05 },
    ],
    0.0125,
  )
}
/** From the ankle: the shoe reaches forward and down to the pedal. */
function shoeGeometry(): THREE.BufferGeometry {
  return skin(
    [
      { a: [0, -0.03, 0.035], b: [0, -0.055, -0.1], ra: 0.038, rb: 0.034, paint: CREAM },
      { a: [0, -0.06, -0.1], b: [0, -0.068, -0.165], ra: 0.034, rb: 0.025, paint: CREAM, k: 0.03 },
    ],
    0.0115,
  )
}

interface Parts {
  wheel: THREE.BufferGeometry
  torso: THREE.BufferGeometry
  helmet: THREE.BufferGeometry
  /** How each point of the two above is painted, so they can be dyed again. */
  paints: { torso: (V3 | Paint)[]; helmet: (V3 | Paint)[] }
  thigh: THREE.BufferGeometry
  shin: THREE.BufferGeometry
  shoe: THREE.BufferGeometry
  crank: THREE.BufferGeometry
}
const parts = new Map<number, Parts>()
/** `fineness`: see `grain`. At 1.8 a rider has about a third of the triangles. */
function shapes(fineness: number): Parts {
  const made = parts.get(fineness)
  if (made) return made
  grain = fineness
  const paints: Parts['paints'] = { torso: [], helmet: [] }
  const now: Parts = {
    paints,
    wheel: wheelGeometry(),
    torso: bodyGeometry(paints.torso),
    helmet: helmetGeometry(paints.helmet),
    thigh: thighGeometry(),
    shin: shinGeometry(),
    shoe: shoeGeometry(),
    crank: mergeGeometries([
      tube([0, 0, 0], [0.012, -CRANK, 0], 0.014, 0.011, INK),
      painted(new THREE.BoxGeometry(0.07, 0.016, 0.06).translate(0.04, -CRANK, 0), INK),
    ].map((g) => g.toNonIndexed())),
  }
  parts.set(fineness, now)
  return now
}

interface Clothes {
  bike: THREE.BufferGeometry
  body: THREE.BufferGeometry
}
/** Everything worn so far: a rider and a friend are two, and trying on eight jerseys is cheap. */
const wardrobe = new Map<string, Clothes>()
const color = new THREE.Color()
function clothes(fineness: number, dress: Dress | null): Clothes {
  const key = `${fineness} ${dress ? Object.values(dress).join() : ''}`
  const worn = wardrobe.get(key)
  if (worn) return worn
  const dye = (css: string): V3 => color.set(css).toArray() as unknown as V3
  const d: Dyes = dress
    ? { jersey: dye(dress.jersey), trim: dye(dress.trim), stripe: dye(dress.stripe), helmet: dye(dress.helmet), bike: dye(dress.bike) }
    : PLAIN
  const { torso, helmet, paints } = shapes(fineness)
  grain = fineness
  const made = { bike: frameGeometry(d.bike), body: mergeGeometries([dyed(torso, paints.torso, d), dyed(helmet, paints.helmet, d)]) }
  wardrobe.set(key, made)
  return made
}

export class Rider {
  readonly group = new THREE.Group()
  private readonly upper = new THREE.Group()
  private readonly wheels: THREE.Mesh[] = []
  private readonly legs: { side: number; thigh: THREE.Mesh; shin: THREE.Mesh; shoe: THREE.Mesh; crank: THREE.Mesh }[] = []

  private readonly bike: THREE.Mesh
  private readonly body: THREE.Mesh

  constructor(
    m: THREE.Material,
    shadow = true,
    private readonly fineness = 1,
    dress: Dress | null = null,
  ) {
    const G = shapes(fineness)
    const worn = clothes(fineness, dress)
    const add = (g: THREE.BufferGeometry, to: THREE.Object3D = this.group) => {
      const o = new THREE.Mesh(g, m)
      o.castShadow = o.receiveShadow = shadow
      o.frustumCulled = false
      to.add(o)
      return o
    }
    this.bike = add(worn.bike)
    this.body = add(worn.body, this.upper)
    this.group.add(this.upper)
    for (const h of [REAR, FRONT]) {
      const w = add(G.wheel)
      w.position.set(...h)
      this.wheels.push(w)
    }
    for (const side of [1, -1]) {
      const crank = add(G.crank)
      crank.position.set(0.062 * side, BB[1], BB[2])
      if (side < 0) crank.scale.x = -1
      this.legs.push({ side, thigh: add(G.thigh), shin: add(G.shin), shoe: add(G.shoe), crank })
    }
    this.pose(0.6, 0, 0)
  }

  /** Put on other colors. */
  dress(d: Dress): void {
    const worn = clothes(this.fineness, d)
    this.bike.geometry = worn.bike
    this.body.geometry = worn.body
  }

  /** phase: the crank's turn, radians. m: distance rolled. effort: 0 to 1, how much the body rocks. */
  pose(phase: number, m: number, effort: number): void {
    for (const w of this.wheels) w.rotation.x = -m / WHEEL_R
    for (const L of this.legs) {
      const a = phase + (L.side > 0 ? 0 : Math.PI)
      // Top of the stroke is a = 0; the pedal goes forward from there.
      const py = BB[1] + Math.cos(a) * CRANK
      const pz = BB[2] - Math.sin(a) * CRANK
      L.crank.rotation.x = Math.PI - a
      const tip = 0.12 + 0.16 * Math.sin(a - 0.6)
      const x = 0.105 * L.side
      const ay = py + 0.1 * Math.cos(tip) + 0.02
      const az = pz + 0.1
      const hx = HIP[0] * L.side
      const dy = ay - HIP[1]
      const dz = az - HIP[2]
      const d = Math.min(Math.hypot(dy, dz), THIGH + SHIN - 0.002)
      const line = Math.atan2(dz, -dy)
      const bendA = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1))
      const t = line - bendA
      const ky = HIP[1] - Math.cos(t) * THIGH
      const kz = HIP[2] + Math.sin(t) * THIGH
      L.thigh.position.set(hx, HIP[1], HIP[2])
      L.thigh.rotation.set(-t, 0, 0)
      L.shin.position.set(lerp(hx, x, 0.5), ky, kz)
      L.shin.rotation.set(-Math.atan2(az - kz, ky - ay), 0, 0)
      L.shoe.position.set(x, ay, az)
      L.shoe.rotation.set(tip - 0.12, 0, 0)
    }
    const rock = Math.sin(phase) * effort
    this.upper.position.x = rock * 0.012
    this.upper.rotation.z = rock * 0.022
    this.upper.position.y = Math.cos(phase * 2) * effort * 0.004
  }
}
