/**
 * The roads, water, towns and peaks of a map, from OpenFreeMap (OpenStreetMap
 * data in the OpenMapTiles layout). No key and no account.
 *
 * A vector tile is a small protobuf file. The reader below is written from the
 * public Mapbox Vector Tile 2.1 specification and knows only what the planner
 * draws, so the app takes on no new dependency for it.
 */
import { each, tile, withTimeout } from './fetching'
import { boxAround, latOf, lonOf, tilesAlong, tilesIn, zoomFor, type Place, type TileId } from './geo'

const SOURCE = 'https://tiles.openfreemap.org/planet'
const LAYERS = ['transportation', 'water', 'place', 'mountain_peak'] as const
type Layer = (typeof LAYERS)[number]

export interface MapLine {
  /** 0 the biggest roads, 1 main roads, 2 the rest. */
  rank: 0 | 1 | 2
  /** The map says dirt, gravel or worse. */
  rough?: boolean
  points: Place[]
}
export interface MapName extends Place {
  name: string
  kind: 'town' | 'peak'
  /** Smaller matters more. */
  rank: number
}
export interface MapPieces {
  roads: MapLine[]
  /** Rings to fill, even-odd, one list per lake or stretch of sea. */
  water: Place[][][]
  names: MapName[]
  /** The sea is in the picture, so land below 0 is under water. */
  sea: boolean
}

// --- the file format ---

class Reader {
  pos = 0
  constructor(
    readonly b: Uint8Array,
    readonly end = b.length,
  ) {}
  varint(): number {
    let v = 0
    let m = 1
    for (let i = 0; i < 10; i++) {
      if (this.pos >= this.end) throw new Error('The map piece is cut short.')
      const c = this.b[this.pos++]
      v += (c & 127) * m
      if (c < 128) break
      m *= 128
    }
    return v
  }
  part(): Reader {
    const n = this.varint()
    const r = new Reader(this.b, this.pos + n)
    if (r.end > this.end) throw new Error('The map piece is cut short.')
    r.pos = this.pos
    this.pos += n
    return r
  }
  text(): string {
    const p = this.part()
    return new TextDecoder().decode(this.b.subarray(p.pos, p.end))
  }
  skip(wire: number): void {
    if (wire === 0) this.varint()
    else if (wire === 1) this.pos += 8
    else if (wire === 2) this.part()
    else if (wire === 5) this.pos += 4
    else throw new Error('The map piece is not one this app can read.')
  }
  /** Calls `fn` with each field's number. `fn` reads it and returns true, or leaves it. */
  fields(fn: (field: number, wire: number) => boolean): void {
    while (this.pos < this.end) {
      const tag = this.varint()
      if (!fn(tag >>> 3, tag & 7)) this.skip(tag & 7)
    }
  }
}
const zigzag = (v: number) => (v % 2 ? -(v + 1) / 2 : v / 2)

type Value = string | number | boolean | null
export interface Shape {
  type: number
  props: Record<string, Value>
  /** Lines, rings or points, in tile units. */
  parts: [number, number][][]
}

function value(r: Reader): Value {
  let v: Value = null
  const view = new DataView(r.b.buffer, r.b.byteOffset)
  r.fields((f) => {
    if (f === 1) v = r.text()
    else if (f === 2) (v = view.getFloat32(r.pos, true)), (r.pos += 4)
    else if (f === 3) (v = view.getFloat64(r.pos, true)), (r.pos += 8)
    else if (f === 4 || f === 5) v = r.varint()
    else if (f === 6) v = zigzag(r.varint())
    else if (f === 7) v = r.varint() !== 0
    else return false
    return true
  })
  return v
}

function geometry(r: Reader, type: number): [number, number][][] {
  const parts: [number, number][][] = []
  let x = 0
  let y = 0
  let now: [number, number][] = []
  while (r.pos < r.end) {
    const c = r.varint()
    const id = c & 7
    if (id === 7) {
      if (now.length) now.push([...now[0]])
      continue
    }
    for (let k = c >> 3; k > 0; k--) {
      x += zigzag(r.varint())
      y += zigzag(r.varint())
      if (id === 1 && (type !== 1 || !now.length)) parts.push((now = []))
      now.push([x, y])
    }
  }
  return parts
}

/** The layers asked for, by name. */
export function readTile(bytes: Uint8Array, wanted: readonly string[]): Map<string, { extent: number; shapes: Shape[] }> {
  const out = new Map<string, { extent: number; shapes: Shape[] }>()
  const file = new Reader(bytes)
  file.fields((f, w) => {
    if (f !== 3 || w !== 2) return false
    const l = file.part()
    const from = l.pos
    let name = ''
    let extent = 4096
    l.fields((g) => {
      if (g === 1) name = l.text()
      else if (g === 5) extent = l.varint()
      else return false
      return true
    })
    if (!wanted.includes(name)) return true
    const keys: string[] = []
    const values: Value[] = []
    const raw: Reader[] = []
    l.pos = from
    l.fields((g) => {
      if (g === 2) raw.push(l.part())
      else if (g === 3) keys.push(l.text())
      else if (g === 4) values.push(value(l.part()))
      else return false
      return true
    })
    const shapes = raw.map((r): Shape => {
      const s: Shape = { type: 0, props: {}, parts: [] }
      let geo: Reader | null = null
      r.fields((g) => {
        if (g === 2) {
          const t = r.part()
          while (t.pos < t.end) {
            const k = t.varint()
            s.props[keys[k]] = values[t.varint()] ?? null
          }
        } else if (g === 3) s.type = r.varint()
        else if (g === 4) geo = r.part()
        else return false
        return true
      })
      if (geo) s.parts = geometry(geo, s.type)
      return s
    })
    out.set(name, { extent, shapes })
    return true
  })
  return out
}

// --- what the planner draws ---

const BIG = new Set(['motorway', 'trunk'])
const MAIN = new Set(['primary', 'secondary'])
const REST = new Set(['tertiary', 'minor', 'unclassified', 'residential', 'service'])
const TOWN_RANK: Record<string, number> = { city: 0, town: 1, village: 2, hamlet: 4 }

let template: Promise<string> | null = null
/** Where this week's tiles are. The address carries the date the map was made. */
function tilesUrl(signal?: AbortSignal): Promise<string> {
  template ??= fetch(SOURCE, { signal: withTimeout(signal), credentials: 'omit' })
    .then(async (r) => {
      const t = r.ok ? ((await r.json()) as { tiles?: unknown }).tiles : null
      const url = Array.isArray(t) ? t[0] : null
      if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error('The map is not answering.')
      return url
    })
    .catch((err) => {
      template = null
      throw err
    })
  return template
}

function pieces(t: TileId, bytes: Uint8Array, into: MapPieces): void {
  const n = 2 ** t.z
  for (const [name, { extent, shapes }] of readTile(bytes, LAYERS)) {
    const place = ([x, y]: [number, number]): Place => ({ lon: lonOf((t.x + x / extent) / n), lat: latOf((t.y + y / extent) / n) })
    for (const s of shapes) {
      const cls = String(s.props.class ?? '')
      if ((name as Layer) === 'transportation') {
        const rank = BIG.has(cls) ? 0 : MAIN.has(cls) ? 1 : REST.has(cls) ? 2 : null
        if (rank !== null && s.type === 2) for (const p of s.parts) into.roads.push({ rank, rough: s.props.surface === 'unpaved', points: p.map(place) })
      } else if (name === 'water') {
        if (cls === 'ocean') into.sea = true
        if (s.type === 3) into.water.push(s.parts.map((p) => p.map(place)))
      } else {
        const [x, y] = s.parts[0]?.[0] ?? [-1, -1]
        const label = s.props['name:latin'] ?? s.props.name
        // Names on the edge of a tile are in its neighbor too.
        if (x < 0 || y < 0 || x >= extent || y >= extent || typeof label !== 'string' || !label) continue
        const peak = name === 'mountain_peak'
        const base = peak ? 0 : TOWN_RANK[cls]
        if (base === undefined) continue
        into.names.push({ ...place([x, y]), name: label, kind: peak ? 'peak' : 'town', rank: peak ? -Number(s.props.ele ?? 0) : base * 100 + Number(s.props.rank ?? 20) })
      }
    }
  }
}

/** The map in a square. Throws when none of it can be had. */
export async function mapAround(c: Place, halfM: number, signal?: AbortSignal): Promise<MapPieces> {
  const url = await tilesUrl(signal)
  const tiles = tilesIn(boxAround(c, halfM), zoomFor(c.lat, halfM * 2, 3.4, 4, 14))
  const out: MapPieces = { roads: [], water: [], names: [], sea: false }
  let good = 0
  await each(tiles, 6, async (t) => {
    try {
      const b = await tile(url.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y)), signal)
      if (b) pieces(t, new Uint8Array(await b.arrayBuffer()), out)
      good++
    } catch {
      // One missing piece leaves a gap in the roads drawn, nothing more.
    }
  })
  signal?.throwIfAborted()
  if (!good) throw new Error('The map is not answering.')
  return out
}

/** Cafes are only on the map this close up. */
const CAFE_ZOOM = 14
/** At most this many pieces of map for one coffee. */
const CAFE_TILES = 60

/** The cafes on the map beside these places. Throws when the map is not answering. */
export async function cafesAlong(points: Place[], signal?: AbortSignal): Promise<(Place & { name: string })[]> {
  const url = await tilesUrl(signal)
  const n = 2 ** CAFE_ZOOM
  const out: (Place & { name: string })[] = []
  let good = 0
  const tiles = tilesAlong(points, CAFE_ZOOM, 120, 40).slice(0, CAFE_TILES)
  await each(tiles, 6, async (t) => {
    try {
      const b = await tile(url.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y)), signal)
      good++
      if (!b) return
      const poi = readTile(new Uint8Array(await b.arrayBuffer()), ['poi']).get('poi')
      for (const s of poi?.shapes ?? []) {
        const [x, y] = s.parts[0]?.[0] ?? [-1, -1]
        const name = s.props['name:latin'] ?? s.props.name
        if ((s.props.subclass !== 'cafe' && s.props.class !== 'cafe') || typeof name !== 'string' || !name || x < 0 || y < 0 || x >= poi!.extent || y >= poi!.extent) continue
        out.push({ name, lon: lonOf((t.x + x / poi!.extent) / n), lat: latOf((t.y + y / poi!.extent) / n) })
      }
    } catch {
      // One missing piece: fewer cafes to choose from.
    }
  })
  signal?.throwIfAborted()
  if (!good && tiles.length) throw new Error('The map is not answering.')
  return out
}
