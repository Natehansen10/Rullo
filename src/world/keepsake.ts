/**
 * A finished ride as an object: a round of land cut out along the road that
 * was ridden, with the rider's watts standing on it in their zone colors. Drawn
 * once for the ride's picture (`drawKeepsake`, src/lib/ridePicture.ts), or live
 * while the ride is posted to Strava (`liveKeepsake`, PostRide.tsx), where the
 * watts stand up around the road. It reads saved samples only: nothing from a
 * ride under way, and nothing is sent anywhere.
 *
 * The road, its hills and the watts are the ride's own. The land away from the
 * road is made up, as it is in the riding world.
 */
import * as THREE from 'three'
import type { Course } from '../lib/course'
import { zoneAt } from '../lib/workout'
import { clamp } from './noise'
import { makeRoad } from './path'

/** One second of the ride. */
export interface KeepsakeSecond {
  /** Meters along the course, or ridden so far when there is none. */
  m: number
  w: number
  /** Which workout interval, if there was a workout. */
  lap?: number
}

export interface KeepsakeLook {
  /** Zone 1 to 7. CSS colors, as are the rest. */
  zones: string[]
  sun: string
  sky: string
  bounce: string
  shade: string
  flagLight: string
  flagDark: string
}

type P3 = [number, number, number]

/** The disc is 1 across its radius. The road keeps this far inside it. */
const ROAD_REACH = 0.86
const DEPTH = 0.16
/** How tall 100% of FTP stands. */
const WALL = 0.36
const THICK = 0.0062
/** Each lap of a loop stands this far outside the one before, less when there are many. */
const LAP_GAP = 0.042
const LAPS_ROOM = 0.11
const ROAD_POINTS = 1400
const BARS = 1000
/** Watts are averaged over this many seconds each side. */
const SMOOTH_S = 9
/** This close to the average of what is around it, a stretch takes that average's color: an effort on the edge of two zones is one block. */
const SAME_EFFORT_W = 30
/** Seconds in a zone before it gets its own color. */
const BRIEF_S = 18
/** A shorter stretch of road than this is shown with some of the road around it. */
const MIN_STRETCH_M = 2500
/** Live: this many bars are on their way up at once, and the rest lie this high. */
const RISING = 36
const LYING = 0.03
/** Live: the object turns this far, in radians, to its best side as the ride stands up. */
const COMES_ROUND = 0.7
const AROUND = 420
const ACROSS = 210
const TREES = 2300
/** Height of the camera over the land, radians, and its distance. */
const LOOK_DOWN = 0.52
const FAR = 5.05

const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
const noise = (x: number, y: number) => {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const u = x - i
  const v = y - j
  const a = u * u * (3 - 2 * u)
  const b = v * v * (3 - 2 * v)
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
}
const hills = (x: number, y: number) => noise(x * 2.2, y * 2.2) * 0.62 + noise(x * 5 + 9, y * 5) * 0.27 + noise(x * 11, y * 11 + 4) * 0.11
const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const floats = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n)

interface Bar {
  /** Share of the road, counting on past 1 on a loop. */
  f: number
  w: number
  zone: number
}

/** The ride as `BARS` stretches of equal time, each with its watts and its zone. */
function barsOf(ride: KeepsakeSecond[], share: (m: number) => number, ftpW: number): Bar[] {
  const n = ride.length
  const cut = Math.min(BARS, Math.max(1, n - 1))
  const sum = new Float64Array(n + 1)
  ride.forEach((s, i) => {
    sum[i + 1] = sum[i] + s.w
  })
  const mean = (a: number, b: number) => (sum[b] - sum[a]) / Math.max(1, b - a)
  const raw = Array.from({ length: cut + 1 }, (_, i) => {
    const c = Math.round((i / cut) * (n - 1))
    return { f: share(ride[c].m), w: mean(Math.max(0, c - SMOOTH_S), Math.min(n, c + SMOOTH_S + 1)), lap: ride[c].lap }
  })
  const byLap = new Map<number, [number, number]>()
  for (const s of ride) {
    if (s.lap === undefined) continue
    const v = byLap.get(s.lap) ?? [0, 0]
    byLap.set(s.lap, [v[0] + s.w, v[1] + 1])
  }
  const bars = raw.map((b, i) => {
    const near = raw.slice(Math.max(0, i - 14), i + 15).filter((q) => q.lap === b.lap && Math.abs(q.w - b.w) < SAME_EFFORT_W)
    let w = near.reduce((a, q) => a + q.w, 0) / near.length
    const lap = b.lap === undefined ? undefined : byLap.get(b.lap)
    if (lap && Math.abs(lap[0] / lap[1] - w) < SAME_EFFORT_W) w = lap[0] / lap[1]
    return { f: b.f, w: b.w, zone: zoneAt((w / ftpW) * 100, ftpW) }
  })
  // On the way from easy to hard the watts pass through every zone between. That is a moment, not a block: it takes the color before it.
  const brief = Math.max(2, Math.ceil((BRIEF_S / n) * cut))
  for (let i = 0; i < bars.length; ) {
    let j = i
    while (j < bars.length && bars[j].zone === bars[i].zone) j++
    if (i > 0 && j - i < brief) for (let q = i; q < j; q++) bars[q].zone = bars[i - 1].zone
    i = j
  }
  return bars
}

/** The object, its light and what frees them. */
function makeKeepsake(course: Course | null, ride: KeepsakeSecond[], ftpW: number, look: KeepsakeLook) {
  if (ride.length < 2) throw new Error('The ride is too short to draw.')
  const road = makeRoad(course)
  const whole = road.finish ?? road.len
  const share = (m: number) => road.fromRide(m) / whole
  const all = barsOf(ride, share, ftpW)
  // Past the end of a road that is not a loop there is no road to stand on.
  const bars = road.loop ? all : all.filter((b) => b.f <= 1)
  if (bars.length < 2) throw new Error('The ride has no road to stand on.')

  // --- the road, fitted into the disc ---
  const pad = Math.max(0, MIN_STRETCH_M / whole - (bars[bars.length - 1].f - bars[0].f)) / 2
  const from = road.loop ? 0 : clamp(bars[0].f - pad, 0, 1)
  const to = road.loop ? 1 : clamp(bars[bars.length - 1].f + pad, 0, 1)
  const meters = (f: number) => clamp(f, 0, 1) * (whole - 0.01)
  const seen = Array.from({ length: ROAD_POINTS + 1 }, (_, i) => {
    const s = meters(from + ((to - from) * i) / ROAD_POINTS)
    const p = road.at(s)
    return { x: p.x, z: p.z, e: road.height(s) }
  })
  let cx = 0
  let cz = 0
  let low = Infinity
  let high = -Infinity
  for (const p of seen) {
    cx += p.x / seen.length
    cz += p.z / seen.length
    low = Math.min(low, p.e)
    high = Math.max(high, p.e)
  }
  // The smallest circle around the road, near enough: step toward whatever is furthest.
  for (let i = 0, move = 0.1; i < 600; i++, move *= 0.99) {
    let far = seen[0]
    let d2 = 0
    for (const p of seen) {
      const d = (p.x - cx) ** 2 + (p.z - cz) ** 2
      if (d > d2) {
        d2 = d
        far = p
      }
    }
    cx += (far.x - cx) * move
    cz += (far.z - cz) * move
  }
  const k = ROAD_REACH / Math.max(1, seen.reduce((a, p) => Math.max(a, Math.hypot(p.x - cx, p.z - cz)), 0))
  const tall = 0.34 / (high - low + 70)
  const at = (f: number): P3 => {
    const s = meters(f)
    const p = road.at(s)
    return [(p.x - cx) * k, (road.height(s) - low) * tall + 0.02, (p.z - cz) * k]
  }
  const points = seen.map((_, i) => at(from + ((to - from) * i) / ROAD_POINTS))
  const few = points.filter((_, i) => i % 4 === 0)
  const laps = road.loop ? Math.max(1, Math.ceil(bars[bars.length - 1].f - bars[0].f)) : 1
  const gap = Math.min(LAP_GAP, LAPS_ROOM / Math.max(1, laps - 1))

  /** The land's height at a place, and how far the road is. At the road it is the road's height. */
  const ground = (x: number, z: number): [number, number] => {
    let d2 = 1e9
    let sum = 0
    let h = 0
    for (const p of few) {
      const a = x - p[0]
      const b = z - p[2]
      const d = a * a + b * b
      if (d < d2) d2 = d
      const w = 1 / (d * d + 2e-6)
      sum += w
      h += w * p[1]
    }
    const d = Math.sqrt(d2)
    const lift = hills(x + 3.1, z + 7.7) - 0.36
    return [(h / sum - 0.004) * (1 - 0.4 * step(0.1, 0.9, d)) + lift * (0.02 + 0.3 * step(0.05, 0.7, d)) * step(0.018, 0.12, d), d]
  }

  const scene = new THREE.Scene()
  const trash: { dispose(): void }[] = []
  const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => {
    const mesh = new THREE.Mesh(g, m)
    mesh.castShadow = cast
    mesh.receiveShadow = true
    scene.add(mesh)
    trash.push(g, m)
    return mesh
  }

  // --- the land: rings, so its rim is a clean circle ---
  const pos: number[] = []
  const rim: number[] = []
  const faces: number[] = []
  for (let j = 0; j <= ACROSS; j++)
    for (let i = 0; i < AROUND; i++) {
      const t = (i / AROUND) * Math.PI * 2
      const q = Math.pow(j / ACROSS, 0.8)
      const x = Math.cos(t) * q
      const z = Math.sin(t) * q
      const [y] = ground(x, z)
      pos.push(x, y, z)
      if (j === ACROSS) rim.push(y)
    }
  for (let j = 0; j < ACROSS; j++)
    for (let i = 0; i < AROUND; i++) {
      const a = j * AROUND + i
      const b = j * AROUND + ((i + 1) % AROUND)
      faces.push(a, b, a + AROUND, b, b + AROUND, a + AROUND)
    }
  const land = new THREE.BufferGeometry()
  land.setAttribute('position', floats(pos, 3))
  land.setIndex(faces)
  land.computeVertexNormals()
  const [grass, straw, dry, rock] = [rgb(0.105, 0.135, 0.038), rgb(0.42, 0.265, 0.075), rgb(0.3, 0.2, 0.085), rgb(0.24, 0.19, 0.175)]
  const paint: number[] = []
  const c = rgb(0, 0, 0)
  for (let v = 0; v < pos.length / 3; v++) {
    const x = pos[v * 3]
    const z = pos[v * 3 + 2]
    const n = noise(x * 7, z * 7) * 0.6 + noise(x * 23, z * 23) * 0.4
    const steep = 1 - land.attributes.normal.getY(v)
    c.copy(grass).lerp(straw, step(0.38, 0.72, n)).lerp(dry, step(0.05, 0.2, steep) * 0.6).lerp(rock, step(0.22, 0.45, steep))
    c.multiplyScalar(0.82 + 0.36 * hash(x * 311, z * 173))
    paint.push(c.r, c.g, c.b)
  }
  land.setAttribute('color', floats(paint, 3))
  add(land, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }))

  // --- the cut: earth in layers ---
  const LAYERS = 40
  const cutPos: number[] = []
  const cutOut: number[] = []
  const cutCol: number[] = []
  const cutFaces: number[] = []
  const [soil, clay, sand, deep] = [rgb(0.07, 0.06, 0.025), rgb(0.27, 0.165, 0.095), rgb(0.46, 0.33, 0.22), rgb(0.12, 0.09, 0.08)]
  for (let j = 0; j <= LAYERS; j++)
    for (let i = 0; i <= AROUND; i++) {
      const t = (i / AROUND) * Math.PI * 2
      const top = rim[i % AROUND]
      const b = j / LAYERS
      const y = top + (-DEPTH - top) * b
      cutPos.push(Math.cos(t), y, Math.sin(t))
      cutOut.push(Math.cos(t), 0, Math.sin(t))
      if (b < 0.035) c.copy(soil)
      else c.copy(clay).lerp(sand, noise(3, (y + 0.05 * noise(Math.cos(t) * 1.6 + 5, Math.sin(t) * 1.6 + 5)) * 46)).lerp(deep, step(0.5, 1, b) * 0.6)
      c.multiplyScalar(0.9 + 0.2 * hash(i, j))
      cutCol.push(c.r, c.g, c.b)
      if (j < LAYERS && i < AROUND) {
        const a = j * (AROUND + 1) + i
        cutFaces.push(a, a + 1, a + AROUND + 1, a + 1, a + AROUND + 2, a + AROUND + 1)
      }
    }
  const cut = new THREE.BufferGeometry()
  cut.setAttribute('position', floats(cutPos, 3))
  cut.setAttribute('color', floats(cutCol, 3))
  cut.setAttribute('normal', floats(cutOut, 3))
  cut.setIndex(cutFaces)
  add(cut, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))

  // --- the road ---
  /** `p` moved sideways off the line from `a` to `b`. */
  const beside = (p: P3, a: P3, b: P3, d: number): P3 => {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1
    return [p[0] - ((b[2] - a[2]) / l) * d, p[1], p[2] + ((b[0] - a[0]) / l) * d]
  }
  const strip = (w: number, up: number, color: THREE.Color, roughness: number) => {
    const q: number[] = []
    const f: number[] = []
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)]
      const b = points[Math.min(points.length - 1, i + 1)]
      const l = beside(p, a, b, -w)
      const r = beside(p, a, b, w)
      q.push(l[0], l[1] + up, l[2], r[0], r[1] + up, r[2])
      if (i) f.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', floats(q, 3))
    g.setIndex(f)
    g.computeVertexNormals()
    add(g, new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide }), false)
  }
  strip(0.0165, 0.004, rgb(0.62, 0.56, 0.47), 1)
  strip(0.013, 0.0055, rgb(0.045, 0.042, 0.046), 0.9)

  // --- the watts, standing on it ---
  const zones = look.zones.map((z) => new THREE.Color(z))
  interface Post {
    p: P3
    /** Its feet at the left and right of the line, and how high it stands. */
    l: P3
    r: P3
    h: number
    color: THREE.Color
  }
  const FOOT = 0.5
  const TOP = 1.12
  const posts = bars.map((b): Post => {
    const f = road.loop ? b.f - Math.floor(b.f) : b.f
    // Eased out to the next lap's line, so the wall has no step in it.
    const gone = road.loop ? b.f - bars[0].f : 0
    const lap = gone <= 1 ? 0 : Math.floor(gone) - 1 + step(0, 0.03, gone - Math.floor(gone))
    const p = at(f)
    const a = at(Math.max(0, f - 0.0012))
    const d = at(Math.min(1, f + 0.0012))
    const l = beside(p, a, d, lap * gap - THICK)
    const r = beside(p, a, d, lap * gap + THICK)
    const y = p[1] + 0.004
    return { p, l: [l[0], y, l[2]], r: [r[0], y, r[2]], h: (WALL * b.w) / ftpW, color: zones[b.zone - 1] }
  })
  const end = posts[posts.length - 1]
  /** One corner of the wall: a place on the line, and how much of its post's height it stands at (0 a foot, 1 a top). */
  const corners: { foot: P3; h: number; post: number }[] = []
  const wallCol: number[] = []
  const wallFaces: number[] = []
  type Corner = [post: number, side: 'l' | 'r', top: 0 | 1]
  /** One face, given foot, foot, top, top. The foot is darker. */
  const face = (four: [Corner, Corner, Corner, Corner], color: THREE.Color, foot: number, top: number) => {
    const v = corners.length
    for (const [i, side, up] of four) corners.push({ foot: posts[i][side], h: up * posts[i].h, post: i })
    for (const g of [foot, foot, top, top]) wallCol.push(color.r * g, color.g * g, color.b * g)
    wallFaces.push(v, v + 1, v + 2, v, v + 2, v + 3)
  }
  posts.forEach((q, i) => {
    const o = posts[i - 1]
    // Not across the seam of a loop.
    if (o && Math.hypot(o.p[0] - q.p[0], o.p[2] - q.p[2]) < 0.1) {
      face([[i - 1, 'l', 0], [i, 'l', 0], [i, 'l', 1], [i - 1, 'l', 1]], q.color, FOOT, TOP)
      face([[i, 'r', 0], [i - 1, 'r', 0], [i - 1, 'r', 1], [i, 'r', 1]], q.color, FOOT, TOP)
      face([[i - 1, 'l', 1], [i, 'l', 1], [i, 'r', 1], [i - 1, 'r', 1]], q.color, 1.5, 1.5)
    }
    if ((!o && laps === 1) || q === end) face([[i, 'l', 0], [i, 'r', 0], [i, 'r', 1], [i, 'l', 1]], q.color, FOOT, TOP)
  })
  const wall = new THREE.BufferGeometry()
  const wallAt = floats(corners.flatMap((q) => [q.foot[0], q.foot[1] + q.h, q.foot[2]]), 3)
  wall.setAttribute('position', wallAt)
  wall.setAttribute('color', floats(wallCol, 3))
  wall.setIndex(wallFaces)
  wall.computeVertexNormals()
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: THREE.DoubleSide })
  // A little of its own light, so a side in the shade keeps its zone's color.
  wallMat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * 0.28;')
  }
  add(wall, wallMat)
  /** How much of the ride is standing, 0 to 1 in the order it was ridden. What is still to come lies low on the road. */
  const stand = (part: number) => {
    const front = part * (posts.length + RISING)
    corners.forEach((q, i) => wallAt.setY(i, q.foot[1] + q.h * Math.max(LYING, step(0, 1, (front - q.post) / RISING))))
    wallAt.needsUpdate = true
  }

  // --- trees, off the road and off its outer laps ---
  const clear = 0.045 + (road.loop ? gap * (laps - 1) + 0.01 : 0)
  const pines: [P3, number][] = []
  const aspens: [P3, number][] = []
  let seed = 11
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let t = 0; t < 26000 && pines.length + aspens.length < TREES; t++) {
    const a = next() * Math.PI * 2
    const q = Math.sqrt(next()) * 0.975
    const x = Math.cos(a) * q
    const z = Math.sin(a) * q
    const wood = noise(x * 4.5 + 20, z * 4.5)
    if (wood < 0.52 || next() > (wood - 0.45) * 3.2) continue
    const [y, d] = ground(x, z)
    if (d < clear) continue
    const list = next() < 0.2 + 0.5 * step(0.6, 0.8, noise(x * 3, z * 3 + 9)) ? aspens : pines
    list.push([[x, y, z], 0.7 + next() * 0.8])
  }
  const plant = (g: THREE.BufferGeometry, list: [P3, number][], w: number, h: number, color: (t: number) => THREE.Color) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true })
    const mesh = new THREE.InstancedMesh(g, m, list.length)
    const place = new THREE.Matrix4()
    list.forEach(([p, s], i) => {
      place.makeRotationY(i).scale(new THREE.Vector3(w * s, h * s, w * s)).setPosition(...p)
      mesh.setMatrixAt(i, place)
      mesh.setColorAt(i, color(hash(i, 3)))
    })
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    trash.push(g, m, mesh)
  }
  const cone = new THREE.ConeGeometry(1, 1, 7)
  cone.translate(0, 0.5, 0)
  const ball = new THREE.IcosahedronGeometry(1, 1)
  ball.translate(0, 1, 0)
  if (pines.length) plant(cone, pines, 0.0088, 0.036, (t) => rgb(0.035 + t * 0.03, 0.075 + t * 0.05, 0.035))
  if (aspens.length) plant(ball, aspens, 0.0088, 0.0115, (t) => rgb(0.62 + t * 0.2, 0.33 + t * 0.12, 0.045))

  // --- which side to look from: the road wide across the picture, the hard parts facing us ---
  const mean = posts.reduce((a, q) => a + q.h, 0) / posts.length || 1
  let turn = 0
  let best = -Infinity
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * Math.PI * 2
    let left = Infinity
    let right = -Infinity
    let front = 0
    let hard = 0
    let faced = 0
    posts.forEach((q, j) => {
      const x = q.p[0] * Math.cos(t) - q.p[2] * Math.sin(t)
      const near = q.p[0] * Math.sin(t) + q.p[2] * Math.cos(t)
      const over = q.h / mean - 1
      left = Math.min(left, x)
      right = Math.max(right, x)
      front += (over * near) / posts.length
      const o = posts[j - 1]
      if (!o || over < 0.1) return
      const dx = q.p[0] - o.p[0]
      const dz = q.p[2] - o.p[2]
      hard += Math.hypot(dx, dz)
      faced += Math.abs(dx * Math.cos(t) - dz * Math.sin(t))
    })
    const score = (right - left) / 2 + faced / (hard || 1) + front * 0.4
    if (score > best) {
      best = score
      turn = t
    }
  }
  // A road seen dead flat across the picture hides its bends.
  turn += 0.3

  // --- the flag at the finish ---
  const poleTop = end.p[1] + WALL + 0.1
  const pole = new THREE.CylinderGeometry(0.0028, 0.0028, WALL + 0.1, 8)
  pole.translate(end.r[0], end.p[1] + (WALL + 0.1) / 2, end.r[2])
  add(pole, new THREE.MeshStandardMaterial({ color: look.flagLight, roughness: 0.5 }))
  const flag = new THREE.PlaneGeometry(0.11, 0.066, 12, 1)
  const wave = flag.attributes.position
  for (let i = 0; i < wave.count; i++) wave.setZ(i, Math.sin((wave.getX(i) + 0.055) * 46) * 0.006)
  flag.translate(0.058, 0, 0)
  flag.rotateY(turn)
  flag.translate(end.r[0], poleTop - 0.034, end.r[2])
  flag.computeVertexNormals()
  const checks = document.createElement('canvas')
  checks.width = 5
  checks.height = 3
  const ink = checks.getContext('2d')
  if (ink)
    for (let i = 0; i < 15; i++) {
      ink.fillStyle = i % 2 ? look.flagDark : look.flagLight
      ink.fillRect(i % 5, Math.floor(i / 5), 1, 1)
    }
  const cloth = new THREE.CanvasTexture(checks)
  cloth.magFilter = cloth.minFilter = THREE.NearestFilter
  cloth.generateMipmaps = false
  cloth.colorSpace = THREE.SRGBColorSpace
  trash.push(cloth)
  add(flag, new THREE.MeshStandardMaterial({ map: cloth, side: THREE.DoubleSide, roughness: 0.8 }))

  // --- light and camera: a low sun at the left, always, whatever side the ride is seen from ---
  const sun = new THREE.DirectionalLight(look.sun, 4.6)
  const sunTurn = turn - 1.35
  const sunUp = 0.42
  sun.position.set(Math.sin(sunTurn) * Math.cos(sunUp), Math.sin(sunUp), Math.cos(sunTurn) * Math.cos(sunUp)).multiplyScalar(5)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 2.4, bottom: -2.4, near: 0.5, far: 14 })
  sun.shadow.radius = 2.5
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.004
  scene.add(sun, new THREE.HemisphereLight(look.sky, look.bounce, 2))
  const table = add(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.3, color: look.shade }), false)
  table.rotation.x = -Math.PI / 2
  table.position.y = -DEPTH

  return { scene, sun, turn, stand, free: () => [...trash, sun].forEach((t) => t.dispose()) }
}

function cameraOn(turn: number, width: number, height: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(24, width / height, 0.1, 40)
  cam.position.set(Math.sin(turn) * Math.cos(LOOK_DOWN), Math.sin(LOOK_DOWN), Math.cos(turn) * Math.cos(LOOK_DOWN)).multiplyScalar(FAR)
  cam.lookAt(0, 0, 0)
  cam.setViewOffset(width, height, width * 0.02, -height * 0.03, width, height)
  return cam
}

const onPhone = () => matchMedia('(pointer: coarse)').matches

function rendererOn(canvas: HTMLCanvasElement | undefined): THREE.WebGLRenderer {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  gl.shadowMap.enabled = true
  gl.shadowMap.type = THREE.PCFShadowMap
  gl.toneMapping = THREE.ACESFilmicToneMapping
  return gl
}

/** Throws where the browser cannot draw 3D. The canvas is see-through around the object and its shadow. */
export function drawKeepsake(course: Course | null, ride: KeepsakeSecond[], ftpW: number, look: KeepsakeLook, width: number, height: number): HTMLCanvasElement {
  const { scene, sun, turn, free } = makeKeepsake(course, ride, ftpW, look)
  const out = document.createElement('canvas')
  out.width = width
  out.height = height
  const gl = rendererOn(undefined)
  try {
    const map = Math.min(8192, gl.capabilities.maxTextureSize)
    // A phone has less memory to give.
    const side = onPhone() ? Math.min(4096, map) : map
    sun.shadow.mapSize.set(side, side)
    gl.setSize(width, height, false)
    gl.render(scene, cameraOn(turn, width, height))
    // Copied in the same turn, before the browser may clear it.
    const paper = out.getContext('2d')
    if (!paper || gl.getContext().isContextLost()) throw new Error('This browser could not draw the model.')
    paper.drawImage(gl.domElement, 0, 0)
  } finally {
    free()
    gl.dispose()
    gl.forceContextLoss()
  }
  return out
}

export interface LiveKeepsake {
  /** Glide to this much of the ride standing, 0 to 1. At 0 the watts lie on the road. Resolves when there, or when another glide takes over. */
  to(part: number, ms: number): Promise<void>
  dispose(): void
}

/**
 * The same object on a canvas on the page, the whole ride standing, its watts
 * free to lie down and stand up again. It draws only while it glides and when
 * its size changes. Throws where the browser cannot draw 3D; `onLost` when the
 * browser takes the drawing away later.
 */
export function liveKeepsake(canvas: HTMLCanvasElement, course: Course | null, ride: KeepsakeSecond[], ftpW: number, look: KeepsakeLook, onLost: () => void): LiveKeepsake {
  const { scene, sun, turn, stand, free } = makeKeepsake(course, ride, ftpW, look)
  let gl: THREE.WebGLRenderer
  try {
    gl = rendererOn(canvas)
  } catch (err) {
    free()
    throw err
  }
  const side = Math.min(onPhone() ? 2048 : 4096, gl.capabilities.maxTextureSize)
  sun.shadow.mapSize.set(side, side)
  let part = 1
  let raf = 0
  let arrive: (() => void) | null = null
  const draw = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    gl.render(scene, cameraOn(turn - (1 - part) * COMES_ROUND, w, h))
  }
  const size = new ResizeObserver(() => {
    if (!canvas.clientWidth || !canvas.clientHeight) return
    gl.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    gl.setSize(canvas.clientWidth, canvas.clientHeight, false)
    draw()
  })
  size.observe(canvas)
  const lost = (e: Event) => {
    e.preventDefault()
    onLost()
  }
  canvas.addEventListener('webglcontextlost', lost)
  const stop = () => {
    cancelAnimationFrame(raf)
    arrive?.()
    arrive = null
  }
  return {
    to(goal, ms) {
      stop()
      const from = part
      const began = performance.now()
      return new Promise((ok) => {
        arrive = ok
        const frame = (now: number) => {
          const t = ms <= 0 ? 1 : clamp((now - began) / ms, 0, 1)
          part = from + (goal - from) * t
          stand(part)
          draw()
          if (t < 1) raf = requestAnimationFrame(frame)
          else stop()
        }
        raf = requestAnimationFrame(frame)
      })
    },
    dispose() {
      stop()
      size.disconnect()
      canvas.removeEventListener('webglcontextlost', lost)
      free()
      gl.dispose()
      gl.forceContextLoss()
    },
  }
}
