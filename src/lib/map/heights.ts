/**
 * How high the ground is, anywhere on Earth: the public "Terrain Tiles" set on
 * AWS. No key and no account. Each tile is a picture whose colors are meters.
 * docs/plan-a-ride.md has the source and its credit lines.
 */
import { each, tile } from './fetching'
import { boxAround, tileKey, tilesIn, worldX, worldY, zoomFor, type Place, type TileId } from './geo'

const URL_OF = (t: TileId) => `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${t.z}/${t.x}/${t.y}.png`
const SIZE = 256
/** The finest tiles with something in them nearly everywhere. */
export const MAX_HEIGHT_ZOOM = 14
/** Decoded tiles kept in memory, a quarter of a megabyte each. */
const KEEP = 220

const memory = new Map<string, Float32Array | null>()

const metersPerCell = (t: TileId): number => (40_075_017 / 2 ** t.z / SIZE) * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - (2 * (t.y + 0.5)) / 2 ** t.z))))

/**
 * The set has needles and pits where two of its sources meet, some a kilometer high. A point far from
 * the middle of the 25 around it is one of those, not a summit, and takes that middle height.
 */
function mend(h: Float32Array, cell: number): void {
  const around25 = (i: number, j: number): number => {
    const v: number[] = []
    for (let b = Math.max(0, j - 2); b <= Math.min(SIZE - 1, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(SIZE - 1, i + 2); a++) v.push(h[b * SIZE + a])
    v.sort((x, y) => x - y)
    return v[v.length >> 1]
  }
  const bad: [number, number, number][] = []
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      const q = j * SIZE + i
      // A quick look first: nearly every point stops here.
      const side = h[i > 1 ? q - 2 : q + 2]
      const up = h[j > 1 ? q - 2 * SIZE : q + 2 * SIZE]
      if (Math.abs(h[q] - side) < 2 * cell && Math.abs(h[q] - up) < 2 * cell) continue
      const m = around25(i, j)
      if (Math.abs(h[q] - m) > 2 * cell) bad.push([i, j, m])
    }
  const fixed = new Map<number, number>()
  for (const [i, j, m] of bad) {
    fixed.set(j * SIZE + i, m)
    // Its neighbors ring with it, less.
    for (let b = Math.max(0, j - 2); b <= Math.min(SIZE - 1, j + 2); b++)
      for (let a = Math.max(0, i - 2); a <= Math.min(SIZE - 1, i + 2); a++) {
        const q = b * SIZE + a
        if (!fixed.has(q) && Math.abs(h[q] - m) > 0.4 * cell) fixed.set(q, around25(a, b))
      }
  }
  for (const [q, m] of fixed) h[q] = m
}

async function read(t: TileId, signal?: AbortSignal): Promise<Float32Array | null> {
  const key = tileKey(t)
  const known = memory.get(key)
  if (known !== undefined) {
    memory.delete(key)
    memory.set(key, known)
    return known
  }
  const blob = await tile(URL_OF(t), signal)
  let out: Float32Array | null = null
  if (blob) {
    const pic = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
    const c = document.createElement('canvas')
    c.width = c.height = SIZE
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('This browser cannot read the land.')
    ctx.drawImage(pic, 0, 0, SIZE, SIZE)
    pic.close()
    const d = ctx.getImageData(0, 0, SIZE, SIZE).data
    out = new Float32Array(SIZE * SIZE)
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768
    mend(out, metersPerCell(t))
  }
  memory.set(key, out)
  for (const k of memory.keys()) {
    if (memory.size <= KEEP) break
    memory.delete(k)
  }
  return out
}

/** Ground that has been loaded. Meters above the sea, or NaN where there is none. */
export interface Ground {
  at(p: Place): number
  /** The same, rounded between the points so a close look has no creases. */
  soft(p: Place): number
  /** Share of the tiles that arrived. */
  share: number
}

const cubic = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))

export async function loadGround(tiles: TileId[], opts: { signal?: AbortSignal; onProgress?: (share: number) => void } = {}): Promise<Ground> {
  const z = tiles[0]?.z ?? 0
  const n = 2 ** z
  const got = new Map<number, Float32Array>()
  let done = 0
  let good = 0
  let failed: unknown = null
  await each(tiles, 10, async (t) => {
    try {
      const h = await read(t, opts.signal)
      if (h) got.set(t.y * n + t.x, h)
      good++
    } catch (err) {
      failed = err
    }
    opts.onProgress?.(++done / tiles.length)
  })
  opts.signal?.throwIfAborted()
  if (tiles.length && !got.size && failed) throw failed
  // Points close together land on the same tile nearly every time.
  let lastKey = -1
  let last: Float32Array | undefined
  const px = (i: number, j: number): number => {
    const x = Math.floor(i / SIZE)
    const y = Math.floor(j / SIZE)
    const k = y * n + (((x % n) + n) % n)
    if (k !== lastKey) {
      last = got.get(k)
      lastKey = k
    }
    return last ? last[(j - y * SIZE) * SIZE + i - x * SIZE] : NaN
  }
  const at = (p: Place): number => {
    const u = worldX(p.lon) * n * SIZE - 0.5
    const v = worldY(p.lat) * n * SIZE - 0.5
    const i = Math.floor(u)
    const j = Math.floor(v)
    const s = u - i
    const t = v - j
    const a = px(i, j) * (1 - s) + px(i + 1, j) * s
    const b = px(i, j + 1) * (1 - s) + px(i + 1, j + 1) * s
    const h = a * (1 - t) + b * t
    // On the edge of what was loaded: the nearest point there is.
    return Number.isNaN(h) ? px(Math.round(u), Math.round(v)) : h
  }
  return {
    at,
    soft(p) {
      const u = worldX(p.lon) * n * SIZE - 0.5
      const v = worldY(p.lat) * n * SIZE - 0.5
      const i = Math.floor(u)
      const j = Math.floor(v)
      const s = u - i
      const row = (q: number) => cubic(px(i - 1, q), px(i, q), px(i + 1, q), px(i + 2, q), s)
      const h = cubic(row(j - 1), row(j), row(j + 1), row(j + 2), v - j)
      return Number.isNaN(h) ? at(p) : h
    },
    share: tiles.length ? good / tiles.length : 0,
  }
}

/** The ground in a square, fine enough for a picture `across` points wide. */
export function groundAround(c: Place, halfM: number, across: number, opts?: { signal?: AbortSignal; onProgress?: (share: number) => void }): Promise<Ground> {
  const z = zoomFor(c.lat, halfM * 2, across / SIZE, 1, MAX_HEIGHT_ZOOM)
  return loadGround(tilesIn(boxAround(c, halfM * 1.02), z), opts)
}
