// The shape of the land around a course: height and color at any point.
// The road decides the height next to it; noise takes over with distance.
import { clamp, lerp, ss, noise, fbm } from './noise'
import { STEP_M, type Road } from './path'
import type { RealGround } from '../lib/map/aroundCourse'

const CELL = 60,
  REACH = 120,
  NODE = 160

interface Lake {
  x: number
  z: number
  r: number
  /** Height of the water. */
  level: number
}
export type Rgb = [number, number, number]

export type Land = ReturnType<typeof makeLand>

/** Latitude, and how high trees grow there, meters. */
const TREELINE: [number, number][] = [[0, 3900], [30, 3700], [40, 3300], [46, 2200], [54, 1100], [62, 800], [70, 100]]
function treeline(lat: number): number {
  const a = Math.abs(lat)
  const k = TREELINE.findIndex(([l]) => l > a)
  if (k < 1) return TREELINE[k === 0 ? 0 : TREELINE.length - 1][1]
  const [l0, h0] = TREELINE[k - 1]
  const [l1, h1] = TREELINE[k]
  return lerp(h0, h1, (a - l0) / (l1 - l0))
}

/**
 * deep: how far the land falls away from high road, 0 to 1, so a climb looks out over a valley.
 * real: the land that is really there. Without it the land is made up.
 */
export function makeLand(path: Road, deep = 0, real: RealGround | null = null) {
  const floor = path.e.reduce((a, b) => Math.min(a, b), 1e9)
  const { x: PX, z: PZ, e: PE, n } = path
  const cells = new Map<number, number[]>()
  const key = (i: number, j: number) => i * 73856093 + j
  for (let i = 0; i < n; i += 2) {
    const k = key(Math.floor(PX[i] / CELL), Math.floor(PZ[i] / CELL))
    const cell = cells.get(k)
    if (cell) cell.push(i)
    else cells.set(k, [i])
  }

  /** The road a place in this square can be near: the points in it and in the two squares around it on every side. Null: none. Gathered once for each square, because the land asks a hundred thousand times. */
  const nearby = new Map<number, Int32Array | null>()
  function gather(ci: number, cj: number): Int32Array | null {
    const k = key(ci, cj)
    const had = nearby.get(k)
    if (had !== undefined) return had
    // A long ride passes a great many squares. The ones here now are soon gathered again.
    if (nearby.size > 30_000) nearby.clear()
    const all: number[] = []
    for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) for (const p of cells.get(key(i, j)) ?? []) all.push(p)
    const found = all.length ? Int32Array.from(all) : null
    nearby.set(k, found)
    return found
  }

  /** Nearest road within REACH: distance, height there, and a soft average for further out. For the place asked about last. */
  const N = { x: NaN, z: NaN, d: 1e9, e: 0, soft: 0 }
  function near(x: number, z: number) {
    if (x === N.x && z === N.z) return N
    N.x = x
    N.z = z
    N.d = 1e9
    const all = gather(Math.floor(x / CELL), Math.floor(z / CELL))
    if (!all) return N
    let best = 1e18,
      bi = -1
    for (let a = 0; a < all.length; a++) {
      const dx = PX[all[a]] - x,
        dz = PZ[all[a]] - z,
        d2 = dx * dx + dz * dz
      if (d2 < best) {
        best = d2
        bi = all[a]
      }
    }
    if (best > REACH * REACH) return N
    let sw = 0,
      se = 0
    for (let a = 0; a < all.length; a++) {
      const k = all[a],
        dx = PX[k] - x,
        dz = PZ[k] - z,
        d2 = dx * dx + dz * dz,
        w = 1 / ((d2 + 9) * (d2 + 9))
      sw += w
      se += w * PE[k]
    }
    best = 1e18
    for (let k = Math.max(0, bi - 3); k < Math.min(n - 1, bi + 3); k++) {
      const ax = PX[k],
        az = PZ[k],
        bx = PX[k + 1] - ax,
        bz = PZ[k + 1] - az
      const t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1), 0, 1)
      const dx = ax + bx * t - x,
        dz = az + bz * t - z,
        d2 = dx * dx + dz * dz
      if (d2 < best) {
        best = d2
        N.e = lerp(PE[k], PE[k + 1], t)
      }
    }
    N.d = Math.sqrt(best)
    N.soft = se / sw
    return N
  }

  // Broad height far from the road: a weighted average of the whole course on a coarse grid, filled in as needed.
  const sparse: number[] = []
  for (let i = 0; i < n; i += Math.round(200 / STEP_M)) sparse.push(i)
  const nodes = new Map<number, [number, number]>()
  function node(i: number, j: number): [number, number] {
    const k = key(i, j)
    const known = nodes.get(k)
    if (known) return known
    let sw = 0,
      se = 0,
      best = 1e18
    const x = i * NODE,
      z = j * NODE
    for (const q of sparse) {
      const d2 = (PX[q] - x) ** 2 + (PZ[q] - z) ** 2,
        w = 1 / (d2 + 40000) ** 1.5
      if (d2 < best) best = d2
      sw += w
      se += w * PE[q]
    }
    const v: [number, number] = [se / sw, Math.sqrt(best)]
    nodes.set(k, v)
    return v
  }
  const B = { e: 0, d: 0 }
  function broad(x: number, z: number) {
    const fx = x / NODE,
      fz = z / NODE,
      i = Math.floor(fx),
      j = Math.floor(fz)
    const u = ss(0, 1, fx - i),
      v = ss(0, 1, fz - j),
      a = node(i, j),
      b = node(i + 1, j),
      c = node(i, j + 1),
      d = node(i + 1, j + 1)
    B.e = lerp(lerp(a[0], b[0], u), lerp(c[0], d[0], u), v)
    B.d = lerp(lerp(a[1], b[1], u), lerp(c[1], d[1], u), v)
    return B
  }

  // Lakes: beside flat stretches, on the side with more room.
  const lakes: Lake[] = []
  for (let s = 620; s < (real ? 0 : path.len - 400); s += 700) {
    let lo = 1e9,
      hi = -1e9
    for (let q = s - 260; q <= s + 260; q += 40) {
      const e = path.ele(q)
      lo = Math.min(lo, e)
      hi = Math.max(hi, e)
    }
    if (hi - lo > 13) continue
    const p = path.at(s),
      r = 130 + 60 * Math.abs(noise(s * 0.013, 3)),
      side = noise(s * 0.01, 9) > -0.2 ? 1 : -1
    const off = side * (r + 26),
      cx = p.x - p.dz * off,
      cz = p.z + p.dx * off
    if (near(cx, cz).d < r * 0.75) continue
    lakes.push({ x: cx, z: cz, r, level: lo - 2.4 })
    s += 2600
  }

  // A long course has dozens of lakes and every point of ground asks about them, so each square only knows its own.
  const LAKE_CELL = 500
  const NO_LAKES: Lake[] = []
  const lakeCells = new Map<number, Lake[]>()
  for (const L of lakes) {
    const out = L.r * 2.3 // past the furthest any of the checks below looks: 1.75 radii, 1.28 times wider at most
    for (let i = Math.floor((L.x - out) / LAKE_CELL); i <= Math.floor((L.x + out) / LAKE_CELL); i++)
      for (let j = Math.floor((L.z - out) / LAKE_CELL); j <= Math.floor((L.z + out) / LAKE_CELL); j++) {
        const cell = lakeCells.get(key(i, j))
        if (cell) cell.push(L)
        else lakeCells.set(key(i, j), [L])
      }
  }
  const lakesBy = (x: number, z: number) => lakeCells.get(key(Math.floor(x / LAKE_CELL), Math.floor(z / LAKE_CELL))) ?? NO_LAKES

  // ---- The real land ----
  // The map's heights and the road's differ by a few meters. The land near the road takes up the
  // difference slowly, over hundreds of meters, so the road never ends up on a wall or in a trench.
  const PULL = 700
  const pullCells = new Map<number, number[]>()
  const delta = new Map<number, number>()
  if (real)
    for (let i = 0; i < n; i += 8) {
      const k = key(Math.floor(PX[i] / PULL), Math.floor(PZ[i] / PULL))
      const c = pullCells.get(k)
      if (c) c.push(i)
      else pullCells.set(k, [i])
    }
  const pullNodes = new Map<number, number>()
  function pullNode(i: number, j: number): number {
    const k = key(i, j)
    const had = pullNodes.get(k)
    if (had !== undefined) return had
    const x = i * NODE,
      z = j * NODE,
      ci = Math.floor(x / PULL),
      cj = Math.floor(z / PULL)
    let sw = 0,
      se = 0,
      best = 1e18
    for (let a = ci - 1; a <= ci + 1; a++)
      for (let b = cj - 1; b <= cj + 1; b++)
        for (const q of pullCells.get(key(a, b)) ?? []) {
          let d = delta.get(q)
          if (d === undefined) delta.set(q, (d = PE[q] - path.lift((real as RealGround).at(PX[q], PZ[q]))))
          const d2 = (PX[q] - x) ** 2 + (PZ[q] - z) ** 2,
            w = 1 / (d2 + 6400) ** 2
          if (d2 < best) best = d2
          sw += w
          se += w * d
        }
    const v = sw > 0 ? (se / sw) * (1 - ss(120, PULL - 80, Math.sqrt(best))) : 0
    pullNodes.set(k, v)
    return v
  }
  function realHeight(x: number, z: number, res: number, g: RealGround): number {
    const fx = x / NODE,
      fz = z / NODE,
      i = Math.floor(fx),
      j = Math.floor(fz),
      u = ss(0, 1, fx - i),
      v = ss(0, 1, fz - j)
    const pull = lerp(lerp(pullNode(i, j), pullNode(i + 1, j), u), lerp(pullNode(i, j + 1), pullNode(i + 1, j + 1), u), v)
    // The map has a height every 100 feet or so: small bumps of our own in between. Never far down under the sea.
    const there = g.at(x, z)
    const h = path.lift(g.sea && there < 0 ? Math.max(there, -8) - 0.6 : there) + pull + 1.6 * noise(x / 38, z / 38) + 0.35 * noise(x / 7, z / 7)
    const r = near(x, z)
    if (r.d >= REACH) return h
    const flat = 5.2 + res * 1.42
    return lerp(lerp(r.e, r.soft, ss(flat, flat + 34, r.d)) - 0.22 - res * 0.035, h, ss(flat, REACH - 4, r.d))
  }
  const trees = real ? treeline(real.lat) : 0
  /** Too high for trees, or in the sea. h is as drawn. */
  const bare = (x: number, z: number, h: number): boolean => {
    if (!real) return false
    const e = path.unlift(h)
    return (real.sea && e < 1.5) || e + 90 * noise(x / 60, z / 60) > trees
  }
  /** Where the sea is drawn, or null. */
  const sea = real?.sea ? path.lift(0) : null

  /** Ground height. res is the mesh spacing, so a coarse mesh keeps clear of the road. */
  function height(x: number, z: number, res = 4): number {
    if (real) return realHeight(x, z, res, real)
    const b = broad(x, z),
      bd = b.d,
      high = Math.max(0, b.e - floor - 14),
      be = b.e - deep * high * ss(6, 260, bd + 24 * noise(x / 260, z / 260 + 5)) * 1.05
    const roll = 27 * fbm(x / 340, z / 340, 4) + 4 * noise(x / 75, z / 75)
    const hill = 340 * Math.max(0, fbm(x / 1500 + 5, z / 1500, 4) + 0.12) * ss(90, 1000, bd) * (1 - deep * 0.55 * ss(20, 90, high))
    let h = be + roll * ss(0, 170, bd) + hill
    const r = near(x, z),
      d = r.d
    if (d < REACH) {
      const flat = 5.2 + res * 1.42,
        road = lerp(r.e, r.soft, ss(flat, flat + 34, d))
      h = lerp(road - 0.22 - res * 0.035, h + (h - road > 0 ? 2 : -1) * ss(0, 30, d), ss(flat, REACH - 4, d))
      h += 0.35 * noise(x / 7, z / 7) * ss(flat, flat + 10, d)
    } else h += 0.35 * noise(x / 7, z / 7)
    for (const L of lakesBy(x, z)) {
      const dl = Math.hypot(x - L.x, z - L.z) / (L.r * (1 + 0.28 * noise(x / 90, z / 90)))
      if (dl > 1.75) continue
      const keep = ss(9 + res, 34 + res, d)
      h = lerp(h, Math.max(h, L.level + 1.2), keep * (1 - ss(1.5, 1.75, dl)))
      h = lerp(h, L.level + (dl - 1) * 7, (1 - ss(0.85, 1.4, dl)) * keep)
    }
    return h
  }

  /** 0 to 1: how wooded it is here. */
  const forest = (x: number, z: number) => ss(0.02, 0.24, fbm(x / 300 + 40, z / 300, 3) + 0.05)

  const mix3 = (o: Rgb, r: number, g: number, b: number, t: number) => {
    o[0] += (r - o[0]) * t
    o[1] += (g - o[1]) * t
    o[2] += (b - o[2]) * t
  }
  /** Ground color, linear. slope is 0 flat to 1 vertical. */
  function color(x: number, z: number, h: number, slope: number, o: Rgb, far = false): Rgb {
    const m = fbm(x / 150, z / 150 + 80, 3),
      p = noise(x / 28, z / 28)
    o[0] = 0.255
    o[1] = 0.262
    o[2] = 0.072 // summer grass
    mix3(o, 0.115, 0.185, 0.05, ss(-0.05, 0.3, m + p * 0.06)) // greener hollows
    mix3(o, 0.47, 0.355, 0.13, ss(-0.02, 0.34, -m + p * 0.08) * 0.9) // dry gold
    const up = real ? path.unlift(h) + 160 * noise(x / 500, z / 500) : 0
    const f = forest(x, z) * (real ? 1 - ss(trees - 250, trees + 50, up) : 1)
    mix3(o, 0.045, 0.075, 0.028, f * (far ? 0.85 : 0.5))
    mix3(o, 0.25, 0.215, 0.165, ss(0.17, 0.34, slope)) // bare rock and dirt
    if (real) {
      mix3(o, 0.2, 0.18, 0.165, ss(trees - 150, trees + 350, up) * 0.85)
      mix3(o, 0.86, 0.88, 0.93, ss(trees + 250, trees + 700, up + 200 * noise(x / 900, z / 900)) * ss(0.62, 0.3, slope))
      if (real.sea) mix3(o, 0.42, 0.36, 0.25, 1 - ss(1, 4, path.unlift(h)))
    }
    for (const L of lakesBy(x, z))
      if (Math.abs(x - L.x) < L.r * 2 && Math.abs(z - L.z) < L.r * 2)
        mix3(o, 0.3, 0.26, 0.18, 1 - ss(0.4, 1.7, Math.abs(h - L.level)))
    if (!far) {
      const d = near(x, z).d
      mix3(o, 0.3, 0.255, 0.18, (1 - ss(4.3, 6, d + p * 0.6)) * 0.6)
    }
    return o
  }
  const wet = (x: number, z: number, h: number) =>
    lakesBy(x, z).some((L) => h < L.level + 0.5 && Math.hypot(x - L.x, z - L.z) < L.r * 1.7)

  /** Between a lake and the road: kept open so the water shows. */
  const view = (x: number, z: number) => lakesBy(x, z).some((L) => Math.hypot(x - L.x, z - L.z) < L.r * 1.75) && near(x, z).d < 90

  return { floor, view, near, height, color, forest, lakes, wet, bare, sea, real: real !== null }
}
