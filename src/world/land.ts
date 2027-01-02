// The shape of the land around a course: height and color at any point.
// The road decides the height next to it; noise takes over with distance.
import { clamp, lerp, ss, noise, fbm } from './noise'
import { STEP_M, type Road } from './path'
import type { RealGround } from '../lib/map/aroundCourse'

const CELL = 60,
  REACH = 120,
  NODE = 160
/** Where the road passes twice, or bends sharply, the land minds all of it up to this far off, meters. */
const LEG_M = 60
/** From the lower of the two it rises this steeply at most, rise over run. */
const BANK = 0.8
/** Pieces of road it can mind at once. */
const MOST_PIECES = 128
/** Two places on the road further apart than this, in points, are two stretches. */
const APART = 8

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
  /** Meters along the road as it lies there, at each point. */
  const S = new Float64Array(n)
  for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(PX[i] - PX[i - 1], PZ[i] - PZ[i - 1])
  const cells = new Map<number, number[]>()
  const key = (i: number, j: number) => i * 73856093 + j
  for (let i = 0; i < n; i += 2) {
    // Here the course goes over road that is there already.
    if (path.woven && path.woven.twin[i] >= 0) continue
    const k = key(Math.floor(PX[i] / CELL), Math.floor(PZ[i] / CELL))
    const cell = cells.get(k)
    if (cell) cell.push(i)
    else cells.set(k, [i])
  }

  /** The road a place in this square can be near: the points in it and in the two squares around it on every side, in order. `twice`: it may pass more than once. Null: none. Gathered once for each square, because the land asks a hundred thousand times. */
  interface Nearby {
    at: Int32Array
    twice: boolean
  }
  const nearby = new Map<number, Nearby | null>()
  let most = 0
  function gather(ci: number, cj: number): Nearby | null {
    const k = key(ci, cj)
    const had = nearby.get(k)
    if (had !== undefined) return had
    // A long ride passes a great many squares. The ones here now are soon gathered again.
    if (nearby.size > 30_000) nearby.clear()
    const all: number[] = []
    for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) for (const p of cells.get(key(i, j)) ?? []) all.push(p)
    const at = Int32Array.from(all).sort()
    // Twice: it leaves and comes back, or it is a good deal longer than the way across.
    let twice = false
    for (let a = 1, first = 0; a <= at.length && !twice; a++) {
      if (a < at.length && at[a] - at[a - 1] === 2) continue
      const p = at[first],
        q = at[a - 1]
      twice = first > 0 || S[q] - S[p] > 1.15 * Math.hypot(PX[q] - PX[p], PZ[q] - PZ[p]) + 25
      first = a
    }
    const found = at.length ? { at, twice } : null
    nearby.set(k, found)
    if (at.length > most) D2 = new Float64Array((most = at.length * 2))
    return found
  }

  /** Nearest road within REACH: distance, height there, and a soft average for further out. For the place asked about last. */
  const N = {
    x: NaN,
    z: NaN,
    d: 1e9,
    e: 0,
    soft: 0,
    /** Which point of the road that is, with a fraction. */
    i: 0,
    /** How far off the next stretch of road is that does not simply lead on from there: another one, or the other arm of a bend. */
    next: 1e9,
    /** How many pieces of road are listed in P. */
    pieces: 0,
  }
  /** All the road within LEG_M of that place in pieces of 10 m, where there is more than one stretch: how far off each is, and how high the land beside it may be. */
  const P = { d: new Float64Array(MOST_PIECES), e: new Float64Array(MOST_PIECES) }
  let D2 = new Float64Array(0)
  /** The road around that place, and how far off each of its points is (squared). */
  let around: Int32Array = new Int32Array(0)
  function near(x: number, z: number) {
    if (x === N.x && z === N.z) return N
    N.x = x
    N.z = z
    N.d = N.next = 1e9
    N.pieces = 0
    const here = gather(Math.floor(x / CELL), Math.floor(z / CELL))
    if (!here) return N
    const { at: all, twice } = here
    around = all
    let best = 1e18,
      bi = -1
    for (let a = 0; a < all.length; a++) {
      const dx = PX[all[a]] - x,
        dz = PZ[all[a]] - z,
        d2 = (D2[a] = dx * dx + dz * dz)
      if (d2 < best) {
        best = d2
        bi = all[a]
      }
    }
    if (best > REACH * REACH) return N
    let sw = 0,
      se = 0
    for (let a = 0; a < all.length; a++) {
      const w = 1 / ((D2[a] + 9) * (D2[a] + 9))
      sw += w
      se += w * PE[all[a]]
    }
    N.soft = se / sw
    best = 1e18
    let px = 0,
      pz = 0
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
        N.i = k + t
        px = x + dx
        pz = z + dz
      }
    }
    N.d = Math.sqrt(best)
    if (twice && N.d < LEG_M) pieces(all, x, z, px, pz)
    return N
  }
  /** Lists the road around (x, z). The closest place on it is (px, pz). */
  function pieces(all: Int32Array, x: number, z: number, px: number, pz: number): void {
    const k = Math.min(n - 2, Math.floor(N.i)),
      ux = PX[k + 1] - PX[k],
      uz = PZ[k + 1] - PZ[k],
      // Uphill along the road here, for each meter east and south.
      up = (PE[k + 1] - PE[k]) / (ux * ux + uz * uz || 1),
      from = lerp(S[k], S[k + 1], N.i - k)
    for (let a = 0; a < all.length - 1 && N.pieces < MOST_PIECES; a++) {
      const i = all[a],
        j = all[a + 1]
      if (j - i !== 2 || Math.min(D2[a], D2[a + 1]) > LEG_M * LEG_M) continue
      const bx = PX[j] - PX[i],
        bz = PZ[j] - PZ[i],
        t = clamp(((x - PX[i]) * bx + (z - PZ[i]) * bz) / (bx * bx + bz * bz || 1), 0, 1),
        qx = PX[i] + bx * t,
        qz = PZ[i] + bz * t,
        d = Math.hypot(qx - x, qz - z)
      if (d > LEG_M) continue
      // The same stretch goes straight there. On another one it is a far longer ride than it is across.
      const along = Math.abs(lerp(S[i], S[j], t) - from),
        ride = path.loop ? Math.min(along, S[n - 1] - along) : along,
        other = ride < 8 ? 0 : ss(0.03, 0.2, 1 - Math.hypot(qx - px, qz - pz) / ride)
      N.next = Math.min(N.next, d / Math.max(other, 1e-3))
      P.d[N.pieces] = d
      // Downhill on the same stretch the land goes down with the road by itself.
      P.e[N.pieces++] = lerp(PE[i], PE[j], t) + (1 - other) * Math.max(0, -up * ((qx - px) * ux + (qz - pz) * uz))
    }
  }
  /** How far a place is from any other stretch of road than the one around point i. */
  function other(x: number, z: number, i: number): number {
    near(x, z)
    const gap = Math.abs(N.i - i)
    return Math.min(gap, path.loop ? n - 1 - gap : gap) > APART ? N.d : N.next
  }

  /** How far off road of any stretch is. Where two cross, `near` may give the other one of them: fine for the land, but nothing may stand there. */
  function toRoad(x: number, z: number): number {
    let d = near(x, z).d
    for (let a = 0; a < N.pieces; a++) d = Math.min(d, P.d[a])
    return d
  }

  /** What the road asks of the land at the place asked about last, `flat` meters to each side: its own height there, and further out the middle of all the road around. */
  function bed(flat: number): number {
    // Between two stretches the middle is reached half way, or the land would have a step there.
    const half = (N.d + N.next) / 2
    return lerp(N.e, N.soft, ss(flat, half > flat + 1 ? Math.min(flat + 34, half) : flat + 34, N.d))
  }
  /** h, or less next to a lower piece of road: no land lies over that one, whatever the upper one asks. `low`: how far the land stays under a road. */
  function clear(h: number, flat: number, low: number): number {
    if (N.next > LEG_M) return h
    for (let a = 0; a < N.pieces; a++) {
      const far = ss(LEG_M * 0.6, LEG_M, Math.max(N.next, P.d[a]))
      if (far < 1) h = Math.min(h, P.e[a] - low + (Math.max(0, P.d[a] - flat) * BANK) / (1 - far))
    }
    return h
  }
  /**
   * h, or less in a steep bend. The ground is made of flat triangles, and one that lies across the bend would rise over
   * the road there. None does when each corner stays under the road as it would go straight on from every piece of it that
   * the triangle can reach. On a straight road, however steep, that asks for nothing.
   */
  function under(h: number, x: number, z: number, res: number, low: number): number {
    const reach = res * 1.42 + 4.6
    if (N.d > reach) return h
    for (let a = 0; a < around.length; a++) {
      if (D2[a] > (reach + STEP_M) ** 2) continue
      for (let p = around[a]; p < Math.min(n, around[a] + 2); p++) {
        const dx = x - PX[p],
          dz = z - PZ[p]
        if (dx * dx + dz * dz > reach * reach) continue
        const q = Math.max(0, p - 1),
          r = Math.min(n - 1, p + 1),
          ux = PX[r] - PX[q],
          uz = PZ[r] - PZ[q]
        h = Math.min(h, PE[p] - low + ((PE[r] - PE[q]) * (dx * ux + dz * uz)) / (ux * ux + uz * uz || 1))
      }
    }
    return h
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
    // Not where another stretch of the road goes by lower down: it would lie under water.
    const level = lo - 2.4
    const out = (r * 1.75 + 12) ** 2
    let drowned = false
    for (let i = 0; i < n && !drowned; i += 2) drowned = PE[i] < level + 1 && (PX[i] - cx) ** 2 + (PZ[i] - cz) ** 2 < out
    if (drowned) continue
    lakes.push({ x: cx, z: cz, r, level })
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
    const h = path.lift(g.sea !== null && there < g.sea ? Math.max(there, g.sea - 8) - 0.6 : there) + pull + 1.6 * noise(x / 38, z / 38) + 0.35 * noise(x / 7, z / 7)
    const r = near(x, z)
    if (r.d >= REACH) return h
    const flat = 5.2 + res * 1.42,
      low = 0.22 + res * 0.035
    return under(clear(lerp(bed(flat) - low, h, ss(flat, REACH - 4, r.d)), flat, low), x, z, res, low)
  }
  const trees = real ? treeline(real.lat) : 0
  /** Too high for trees, or in the sea. h is as drawn. */
  const bare = (x: number, z: number, h: number): boolean => {
    if (!real) return false
    const e = path.unlift(h)
    return (real.sea !== null && e < real.sea + 1.5) || e + 90 * noise(x / 60, z / 60) > trees
  }
  /** Where the sea is drawn, or null. */
  const sea = real && real.sea !== null ? path.lift(real.sea) : null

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
        low = 0.22 + res * 0.035,
        road = bed(flat)
      h = lerp(road - low, h + (h - road > 0 ? 2 : -1) * ss(0, 30, d), ss(flat, REACH - 4, d))
      h = under(clear(h + 0.35 * noise(x / 7, z / 7) * ss(flat, flat + 10, d), flat, low), x, z, res, low)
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

  /** The height the ground is drawn at with this mesh spacing: flat triangles go straight from corner to corner of the grid. The corners asked for are kept in `known`, for the next place asked about. */
  function drawn(x: number, z: number, res: number, known: Map<number, number>): number {
    const i = Math.floor(x / res),
      j = Math.floor(z / res),
      u = x / res - i,
      v = z / res - j
    const corner = (a: number, b: number): number => {
      const k = key(a, b) * 32 + res
      let h = known.get(k)
      if (h === undefined) known.set(k, (h = height(a * res, b * res, res)))
      return h
    }
    const e = corner(i + 1, j),
      s = corner(i, j + 1)
    if (u + v < 1) {
      const o = corner(i, j)
      return o + u * (e - o) + v * (s - o)
    }
    const o = corner(i + 1, j + 1)
    return o + (1 - u) * (s - o) + (1 - v) * (e - o)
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
      if (real.sea !== null) mix3(o, 0.42, 0.36, 0.25, 1 - ss(1, 4, path.unlift(h) - real.sea))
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

  return { floor, view, near, other, toRoad, height, drawn, color, forest, lakes, wet, bare, sea, real: real !== null }
}
