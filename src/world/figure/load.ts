/**
 * Opens the rider's shapes: road.bin for a ride, close.bin for a look from close by. Both are written by
 * scripts/sculpt/bake.mjs (see `pack` there) and are fetched once a page, the first time somebody needs them.
 */
import * as THREE from 'three'
import { PART } from './rig'
import closeUrl from './close.bin?url'
import roadUrl from './road.bin?url'

/** One shape for each piece of the rider and the bike, by name. */
export type Shapes = Record<string, THREE.BufferGeometry>

interface Head {
  /** Meters in one step of a position. */
  step: number
  /** Which way a surface faces is kept as three numbers, not as two. */
  exact: boolean
  /** n: points. i: corners of triangles. skin: it bends with the bones. */
  meshes: Record<string, { n: number; i: number; skin?: 1 }>
}

/** A body in the order it is drawn: the fingertips that show from a glove, skin, hands without gloves, gloves, clothes. Skin and cloth have a shader each. */
const LAYERS = [[PART.fingers], [PART.skin, PART.eye, PART.teeth], [PART.bare], [PART.glove]]
function sort(g: THREE.BufferGeometry): void {
  const corners = (g.index as THREE.BufferAttribute).array as Uint16Array
  const tint = g.attributes.tint.array as Uint8Array
  const sorted = new Uint16Array(corners.length)
  const starts: number[] = []
  let n = 0
  for (let layer = 0; layer <= LAYERS.length; layer++) {
    starts.push(n)
    for (let i = 0; i < corners.length; i += 3) {
      const found = LAYERS.findIndex((parts) => parts.includes(tint[corners[i] * 4]))
      if ((found < 0 ? LAYERS.length : found) === layer) for (let c = 0; c < 3; c++) sorted[n++] = corners[i + c]
    }
  }
  // From here on fingers and bare hands are skin like any other.
  for (let i = 0; i < tint.length; i += 4) if (tint[i] === PART.fingers || tint[i] === PART.bare) tint[i] = PART.skin
  corners.set(sorted)
  g.userData.starts = starts
}
/** Which triangles of a body are skin and which are clothes, for `groups`: with gloves on, or with bare hands. */
export function layers(body: THREE.BufferGeometry, gloves: boolean): { skin: [number, number]; cloth: [number, number] } {
  const [fingers, skin, bare, glove, cloth] = body.userData.starts as number[]
  const end = body.index?.count ?? 0
  return gloves ? { skin: [fingers, bare], cloth: [glove, end] } : { skin: [skin, glove], cloth: [cloth, end] }
}
export function unpack(file: ArrayBuffer): Shapes {
  const bytes = new Uint8Array(file)
  const size = new DataView(file).getUint32(0, true)
  const { step, exact, meshes } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size))) as Head
  let at = 4 + size
  /** One number for every point, each kept as its change from the one before. */
  const small = (n: number, put: (i: number, v: number) => void) => {
    let v = 0
    for (let i = 0; i < n; i++) put(i, (v = (v + bytes[at + i]) & 255))
    at += n
  }
  const large = (n: number, put: (i: number, v: number) => void) => {
    let v = 0
    for (let i = 0; i < n; i++) {
      const z = bytes[at + i] | (bytes[at + n + i] << 8)
      put(i, (v = ((v + ((z >> 1) ^ -(z & 1))) << 16) >> 16))
    }
    at += n * 2
  }
  const out: Shapes = {}
  for (const [name, { n, i: corners, skin }] of Object.entries(meshes)) {
    const P = new Float32Array(n * 3)
    const N = new Int8Array(n * 4)
    for (let c = 0; c < 3; c++) large(n, (i, v) => (P[i * 3 + c] = v * step))
    if (exact) for (let c = 0; c < 3; c++) small(n, (i, v) => (N[i * 4 + c] = v))
    else {
      const flat = new Int8Array(n * 2)
      for (let c = 0; c < 2; c++) small(n, (i, v) => (flat[i * 2 + c] = v))
      for (let i = 0; i < n; i++) {
        let x = flat[i * 2] / 127
        let y = flat[i * 2 + 1] / 127
        const z = 1 - Math.abs(x) - Math.abs(y)
        if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)]
        const l = 127 / Math.hypot(x, y, z)
        N[i * 4] = Math.round(x * l)
        N[i * 4 + 1] = Math.round(y * l)
        N[i * 4 + 2] = Math.round(z * l)
      }
    }
    const four = () => {
      const a = new Uint8Array(n * 4)
      for (let c = 0; c < 4; c++) small(n, (i, v) => (a[i * 4 + c] = v))
      return a
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(P, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true))
    // Its part (see PART), then how open it lies to the sky, then two numbers that mean something else on every part.
    g.setAttribute('tint', new THREE.BufferAttribute(four(), 4, true))
    if (skin) {
      // Not as whole numbers: Windows has no way to read those as a shader wants them, so the browser would make each shader anew at its first use, half a second each.
      g.setAttribute('skinIndex', new THREE.BufferAttribute(Float32Array.from(four()), 4))
      g.setAttribute('skinWeight', new THREE.BufferAttribute(four(), 4, true))
    }
    const I = new Uint16Array(corners)
    let top = 0
    for (let i = 0; i < corners; i++) {
      const d = bytes[at + i] | (bytes[at + corners + i] << 8)
      I[i] = top - d
      if (d === 0) top++
    }
    at += corners * 2
    g.setIndex(new THREE.BufferAttribute(I, 1))
    if (skin) sort(g)
    out[name] = g
  }
  return out
}

async function open(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url)
  if (!r.ok || !r.body) throw new Error(`The rider's shapes did not load (${r.status}).`)
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

/** Asks once and keeps the answer. A failure is forgotten, so the next one tries again. */
export function once<T>(ask: () => Promise<T>): () => Promise<T> {
  let had: Promise<T> | null = null
  return () =>
    (had ??= ask().catch((err: unknown) => {
      had = null
      throw err
    }))
}
const files = { road: once(() => open(roadUrl)), close: once(() => open(closeUrl)) }
/** All a ride needs. */
export const roadShapes = once(async () => unpack(await files.road()))
/** The same pieces with everything there is to see from close by. */
export const closeShapes = once(async () => unpack(await files.close()))
/** Brings the files and leaves them packed: for a page that is not showing the world yet. */
export const bring = (...which: (keyof typeof files)[]): void => which.forEach((w) => void files[w]().catch(() => {}))
