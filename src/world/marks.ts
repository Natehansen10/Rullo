/** Places worth riding to: the top of a climb and the finish line. */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { noise, rng } from './noise'
import type { Road, RoadPoint } from './path'
import type { Kind } from './looks'

export type MakeMat = (o: THREE.MeshLambertMaterialParameters, kind: Kind, glow?: number) => THREE.Material
type RGB = [number, number, number]
const OLIVE: RGB = [0.2, 0.25, 0.045]
const CREAM: RGB = [0.86, 0.8, 0.66]
const INK: RGB = [0.02, 0.022, 0.025]
const RED: RGB = [0.62, 0.1, 0.045]
const WOOD: RGB = [0.17, 0.1, 0.055]
const STONE: RGB = [0.5, 0.34, 0.24]
const SHADE: RGB = [0.17, 0.1, 0.1]

const FT = 3.28084

/** Every top worth a sign: higher than `rise` meters above the low ground on both sides. */
export function tops(path: Road, rise = 75): number[] {
  const out: number[] = []
  const e = path.e
  let lo = e[0],
    hi = -1e9,
    at = 0
  for (let i = 0; i < path.n; i++) {
    if (hi < -1e8) {
      lo = Math.min(lo, e[i])
      if (e[i] - lo > rise) {
        hi = e[i]
        at = i
      }
    } else if (e[i] > hi) {
      hi = e[i]
      at = i
    } else if (hi - e[i] > rise * 0.6) {
      out.push(at * (path.len / (path.n - 1)))
      lo = e[i]
      hi = -1e9
    }
  }
  return out
}

/** whole: keeps the corners its triangles share, which costs a graphics card about a third. Pieces can only be joined when all of them do, or none. */
function tint(g: THREE.BufferGeometry, c: RGB, whole = false): THREE.BufferGeometry {
  const f = g.index && !whole ? g.toNonIndexed() : g
  const a = new Float32Array(f.attributes.position.count * 3)
  for (let i = 0; i < a.length; i += 3) a.set(c, i)
  f.setAttribute('color', new THREE.BufferAttribute(a, 3))
  f.deleteAttribute('uv')
  return f
}
function bar(a: number[], b: number[], r: number, c: RGB, whole = false) {
  const A = new THREE.Vector3(...a),
    d = new THREE.Vector3(...b).sub(A),
    g = new THREE.CylinderGeometry(r, r, d.length(), 6).translate(0, d.length() / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
  return tint(g.translate(A.x, A.y, A.z), c, whole)
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: RGB) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c)

function board(w: number, h: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d') as CanvasRenderingContext2D, w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
const FONT = "'Archivo Variable', Archivo, sans-serif"
const css = (r: number, g: number, b: number) => `rgb(${r} ${g} ${b})`
const PAPER = css(245, 238, 222),
  DARK = css(24, 26, 26),
  GREEN = css(74, 82, 30)

/** The wordmark, in one color, drawn when its file has loaded. */
function inkLogo(x: CanvasRenderingContext2D, color: string, left: number, top: number, w: number, h: number, done: () => void, at?: DOMMatrix) {
  const im = new Image()
  im.onload = () => {
    const c = document.createElement('canvas'),
      k = Math.min(w / im.width, h / im.height)
    c.width = im.width * k
    c.height = im.height * k
    const y = c.getContext('2d') as CanvasRenderingContext2D
    y.drawImage(im, 0, 0, c.width, c.height)
    y.globalCompositeOperation = 'source-in'
    y.fillStyle = color
    y.fillRect(0, 0, c.width, c.height)
    x.save()
    if (at) x.setTransform(at)
    x.drawImage(c, left + (w - c.width) / 2, top + (h - c.height) / 2)
    x.restore()
    done()
  }
  im.src = `${import.meta.env.BASE_URL}brand/rullo-wordmark-solid.svg`
}

/** Puts a group on the road at s, facing the way the road goes. */
function stand(g: THREE.Group, q: RoadPoint) {
  g.position.set(q.x, q.y, q.z)
  g.rotation.y = Math.atan2(-q.dx, -q.dz)
  return g
}

/** How high the land is there, or null where there is road: another stretch can go by close to these places. */
type Ground = (x: number, z: number) => number | null
/** The place closest to s, 40 m off at most, with no other road on any of these spots: meters to the right of the road, and back along it. */
const room = (path: Road, ground: Ground, s: number, spots: [number, number][]): number | undefined =>
  Array.from({ length: 41 }, (_, i) => s + (i % 2 ? -2 : 2) * Math.ceil(i / 2)).find((at) => {
    const q = path.at(at)
    return spots.every(([x, z]) => ground(q.x - q.dz * x - q.dx * z, q.z + q.dx * x - q.dz * z) !== null)
  })

const SKIN: RGB = [0.62, 0.36, 0.24]
const TROUSERS: RGB = [0.1, 0.1, 0.13]
/** A person: standing, or with both arms up. */
function person(up: boolean): THREE.BufferGeometry {
  const limb = (a: number[], b: number[], r: number, c: RGB) => bar(a, b, r, c, true)
  const sleeve: RGB = [0.9, 0.9, 0.9]
  const parts = [
    tint(new THREE.CapsuleGeometry(0.155, 0.36, 4, 10).scale(1.12, 1, 0.8).translate(0, 1.14, 0), [1, 1, 1], true),
    tint(new THREE.SphereGeometry(0.1, 12, 9).scale(0.9, 1.12, 1).translate(0, 1.61, 0), SKIN, true),
    tint(new THREE.SphereGeometry(0.108, 12, 7, 0, 6.3, 0, 1.7).translate(0, 1.64, -0.015), [0.06, 0.045, 0.04], true),
    limb([-0.08, 0, 0], [-0.08, 0.85, 0], 0.075, TROUSERS),
    limb([0.08, 0, 0], [0.08, 0.85, 0], 0.075, TROUSERS),
  ]
  if (up) parts.push(limb([-0.17, 1.37, 0], [-0.33, 1.58, 0.05], 0.042, sleeve), limb([-0.33, 1.58, 0.05], [-0.27, 1.87, 0.1], 0.03, SKIN), limb([0.17, 1.37, 0], [0.31, 1.6, 0.03], 0.042, sleeve), limb([0.31, 1.6, 0.03], [0.35, 1.9, 0.08], 0.03, SKIN))
  else parts.push(limb([-0.2, 1.36, 0], [-0.24, 0.9, 0.08], 0.045, sleeve), limb([0.2, 1.36, 0], [0.24, 0.92, 0.1], 0.045, sleeve))
  return mergeGeometries(parts)
}
/** Four boxes: all there is to see of a person from CLOSE_M off, and of anybody's shadow. */
function dummy(): THREE.BufferGeometry {
  const block = (w: number, h: number, d: number, x: number, y: number, c: RGB) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, 0), c, true)
  return mergeGeometries([block(0.42, 0.62, 0.22, 0, 1.14, [0.95, 0.95, 0.95]), block(0.18, 0.24, 0.19, 0, 1.63, [0.34, 0.2, 0.14]), block(0.13, 0.85, 0.13, -0.08, 0.425, TROUSERS), block(0.13, 0.85, 0.13, 0.08, 0.425, TROUSERS)])
}
const CLOSE_M = 200

const SHIRTS: RGB[] = [CREAM, RED, OLIVE, [0.5, 0.33, 0.05], [0.08, 0.16, 0.26], [0.7, 0.62, 0.5], [0.36, 0.09, 0.06]]

/** People along both sides of the road between two places, thicker near `peak`. */
function crowd(path: Road, ground: Ground, mat: THREE.Material, from: number, to: number, peak: number, each: number, off: number): THREE.Group {
  const g = new THREE.Group(),
    R = rng(77),
    q = { x: 0, y: 0, z: 0, dx: 1, dz: 0 },
    o = path.at(peak),
    all: { s: number; up: boolean; at: THREE.Matrix4; shirt: THREE.Color }[] = []
  for (let i = 0; i < each; i++) {
    const s = from + (to - from) * R(),
      side = R() < 0.5 ? -1 : 1,
      d = off + R() * R() * 3.2
    if (R() > 1.15 - Math.abs(s - peak) / Math.max(1, to - from)) continue
    path.at(s, q)
    const x = q.x - q.dz * d * side,
      z = q.z + q.dx * d * side,
      y = ground(x, z),
      up = R() < 0.4
    const h = 0.9 + R() * 0.18
    const at = new THREE.Matrix4().compose(
      new THREE.Vector3(x - o.x, (y ?? 0) - o.y, z - o.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(q.x - x, q.z - z) + (R() - 0.5)),
      new THREE.Vector3(h, h, h),
    )
    const shirt = new THREE.Color(...SHIRTS[Math.floor(R() * SHIRTS.length)])
    if (y !== null) all.push({ s, up, at, shirt })
  }
  const add = (shape: THREE.BufferGeometry, who: typeof all, close: boolean) => {
    const m = new THREE.InstancedMesh(shape, mat, who.length)
    who.forEach((p, i) => {
      m.setMatrixAt(i, p.at)
      m.setColorAt(i, p.shirt)
    })
    m.onBeforeRender = (_r, _s, camera) => void (m.count = camera.position.distanceTo(g.position) < CLOSE_M === close ? who.length : 0)
    m.onAfterRender = () => void (m.count = who.length)
    g.add(m)
    return m
  }
  // In short stretches, so those behind the rider are not drawn.
  const shapes = [person(false), person(true)]
  const parts = Math.ceil((to - from) / 21)
  for (let k = 0; k < parts; k++)
    shapes.forEach((shape, i) => {
      const who = all.filter((p) => p.up === (i === 1) && Math.min(parts - 1, Math.floor(((p.s - from) / (to - from)) * parts)) === k)
      if (who.length) add(shape, who, true)
    })
  add(dummy(), all, false).castShadow = true
  g.position.set(o.x, o.y, o.z)
  return g
}

/** Small flags on a line that sags between two points. */
function bunting(a: number[], b: number[], n: number, sag: number, size = 0.3): THREE.BufferGeometry {
  const P: THREE.BufferGeometry[] = [],
    colors = [CREAM, RED, OLIVE, [0.72, 0.42, 0.05] as RGB]
  const at = (t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]
  for (let i = 0; i < n; i++) {
    const p = at(i / n),
      q = at((i + 0.8) / n),
      m = at((i + 0.4) / n),
      g = new THREE.BufferGeometry(),
      blow = 0.12 * noise(i * 1.7, 3)
    g.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...q, m[0] + blow, m[1] - size * 1.5, m[2] + blow], 3))
    g.computeVertexNormals()
    P.push(tint(g, colors[i % 4]), bar(at(i / n), at((i + 1) / n), 0.012, INK))
  }
  return mergeGeometries(P)
}

/** The top of a climb: a stone cairn, a board with the height, flags over the road, a few people who walked up. */
export function summit(path: Road, top: number, ground: Ground, mat: MakeMat): THREE.Group {
  const g = new THREE.Group(),
    s = room(path, ground, top, [[-6.9, -3], [6.9, -3], [9, 0], [-10.2, 4.5], [-6.6, 3.3]]) ?? top,
    q = path.at(s),
    G = new THREE.Group(),
    R = rng(5),
    solid = mat({ vertexColors: true, side: THREE.DoubleSide }, 'thing')
  const stones: THREE.BufferGeometry[] = []
  for (let i = 0; i < 70; i++) {
    const y = i / 70,
      r = 1.25 * (1 - y * 0.82) * Math.sqrt(R()),
      a = R() * 6.28,
      z = 0.2 + R() * 0.22
    const st = new THREE.IcosahedronGeometry(z, 0).scale(1.25, 0.65, 1).rotateY(R() * 6).translate(9 + Math.cos(a) * r, y * 2.3, Math.sin(a) * r)
    stones.push(tint(st, R() < 0.45 ? STONE : SHADE))
  }
  const parts = [
    ...stones,
    bar([9, 2, 0], [9, 6.2, 0], 0.05, WOOD),
    // The gate: two peeled trunks.
    bar([-6.9, -2, -3], [-6.8, 8.2, -3], 0.13, WOOD),
    bar([6.9, -2, -3], [6.8, 8.2, -3], 0.13, WOOD),
    bunting([-6.8, 8, -3], [6.8, 8, -3], 30, 0.7, 0.34),
    bunting([9, 6.1, 0], [15.5, 0.6, 7], 18, 0.5, 0.26),
    bunting([9, 6.1, 0], [14.5, 0.6, -8], 18, 0.5, 0.26),
    bunting([-6.8, 8, -3], [-14, 0.4, 3], 18, 0.5, 0.26),
  ]
  const m = new THREE.Mesh(mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p))), solid)
  m.castShadow = m.receiveShadow = true
  G.add(m)
  const face = board(1024, 512, (x, w, h) => {
    x.fillStyle = GREEN
    x.fillRect(0, 0, w, h)
    x.strokeStyle = PAPER
    x.lineWidth = 14
    x.strokeRect(24, 24, w - 48, h - 48)
    x.fillStyle = PAPER
    x.textAlign = 'center'
    x.font = `700 118px ${FONT}`
    x.fillText('SUMMIT', w / 2, 180)
    x.font = `800 210px ${FONT}`
    x.fillText(`${Math.round(path.height(top) * FT).toLocaleString('en-US')} ft`, w / 2, 400)
  })
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), mat({ map: face }, 'thing', 0.45))
  // Before the gate. Behind it a trunk would stand in front of the number all the way up.
  sign.position.set(-8.4, 3.5, 4)
  sign.scale.setScalar(1.5)
  sign.rotation.y = 0.32
  sign.castShadow = true
  const back = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5).rotateY(Math.PI).translate(0, 0, -0.02), mat({ map: face }, 'thing', 0.45))
  sign.add(back)
  const legs = new THREE.Mesh(mergeGeometries([bar([-10.2, -2, 4.5], [-10.2, 4.7, 4.5], 0.09, WOOD), bar([-6.6, -2, 3.3], [-6.6, 4.7, 3.3], 0.09, WOOD)]), solid)
  G.add(sign, legs)
  g.add(stand(G, q), crowd(path, ground, mat({ vertexColors: true }, 'people'), s - 1, s + 26, s + 6, 46, 6))
  return g
}

export interface Finish {
  group: THREE.Group
  /** The tape. t: seconds since it broke, minus while it holds. `up`: there is one. */
  tape(t: number, up: boolean): void
}

/** The finish line: an arch over the road, a checkered line, barriers, banners, a tape and a crowd. */
export function finishLine(path: Road, s: number, ground: Ground, mat: MakeMat, word = 'FINISH'): Finish {
  const g = new THREE.Group(),
    G = new THREE.Group(),
    q = path.at(s),
    solid = mat({ vertexColors: true, side: THREE.DoubleSide }, 'thing')
  const parts: THREE.BufferGeometry[] = [],
    arch = [box(12, 0.09, 0.09, 0, 4.25, 0.42, INK), box(12, 0.09, 0.09, 0, 5.9, 0.42, INK), box(12, 1.7, 0.55, 0, 5.07, 0, INK)],
    boards: number[] = [],
    words: number[] = [],
    flags: number[][] = []
  /** Nothing of it stands on another road. */
  const free = (p: RoadPoint, off: number) => ground(p.x - p.dz * off, p.z + p.dx * off) !== null
  for (const side of [-1, 1]) {
    // A truss tower.
    const X = 5.4 * side
    for (const [dx, dz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) arch.push(bar([X + dx, -0.6, dz], [X + dx, 5.9, dz], 0.045, INK))
    for (let i = 0; i < 7; i++) {
      const y = i * 0.8,
        f = i % 2 ? 1 : -1
      for (const z of [-0.35, 0.35]) arch.push(bar([X - 0.35 * f, y, z], [X + 0.35 * f, y + 0.8, z], 0.028, INK))
      for (const x of [-0.35, 0.35]) arch.push(bar([X + x, y, -0.35 * f], [X + x, y + 0.8, 0.35 * f], 0.028, INK))
    }
    // Barriers, 60 m before the line and 20 after.
    for (let k = -30; k < 10; k++) {
      const a = path.at(s + k * 2),
        b = path.at(s + k * 2 + 1.9),
        off = 4.35 * side
      if (!free(a, 5.1 * side) || !free(b, 5.1 * side)) continue
      const loc = (p: RoadPoint, y: number) => {
        const dx = p.x - p.dz * off - q.x,
          dz = p.z + p.dx * off - q.z
        return [dx * -q.dz + dz * q.dx, y + p.y - q.y, -(dx * q.dx + dz * q.dz)]
      }
      const A = loc(a, 0.12),
        Bq = loc(b, 0.12),
        A2 = loc(a, 1.05),
        B2 = loc(b, 1.05)
      const v = (((k % 3) + 3) % 3) / 3,
        l = side > 0 ? 1 : 0
      boards.push(...A, ...Bq, ...B2, ...A, ...B2, ...A2)
      words.push(l, v, 1 - l, v, 1 - l, v + 1 / 3, l, v, 1 - l, v + 1 / 3, l, v + 1 / 3)
      parts.push(bar(A2, B2, 0.03, INK))
    }
    // Tall banners.
    for (const k of [14, 26]) {
      const p = path.at(s + k),
        off = 6.4 * side,
        x = p.x - p.dz * off,
        z = p.z + p.dx * off,
        dx = x - q.x,
        dz = z - q.z,
        lx = dx * -q.dz + dz * q.dx,
        lz = -(dx * q.dx + dz * q.dz),
        land = ground(x, z)
      if (land === null) continue
      const y = land - q.y
      parts.push(bar([lx, y - 0.5, lz], [lx, y + 5.4, lz], 0.035, INK))
      flags.push([lx + 0.53 * side, y + 3.4, lz, k])
    }
  }
  const over = new THREE.Group()
  for (const [to, all] of [[G, parts], [over, arch]] as const) {
    if (!all.length) continue
    const m = new THREE.Mesh(mergeGeometries(all.map((p) => (p.index ? p.toNonIndexed() : p))), solid)
    m.castShadow = m.receiveShadow = true
    m.frustumCulled = false
    to.add(m)
  }
  // The arch is at the line, or where another road takes the room for its towers a few meters before it or after.
  const at = room(path, ground, s, [[-5.4, 0], [5.4, 0]])
  if (at !== undefined) g.add(stand(over, path.at(at)))
  const face = board(2048, 290, (x, w, h) => {
    x.fillStyle = PAPER
    x.fillRect(0, 0, w, h)
    x.fillStyle = DARK
    const n = 5,
      c = h / n
    for (let i = 0; i < 6; i++) for (let j = 0; j < n; j++) if ((i + j) % 2) {
      x.fillRect(i * c, j * c, c, c)
      x.fillRect(w - (i + 1) * c, j * c, c, c)
    }
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.font = `900 236px ${FONT}`
    x.fillText(word, w / 2, h / 2 + 14)
  })
  for (const [z, turn] of [[0.29, 0], [-0.29, Math.PI]]) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(12, 1.7), mat({ map: face }, 'thing', 0.28))
    b.position.set(0, 5.07, z)
    b.rotation.y = turn
    over.add(b)
  }
  const pg = new THREE.BufferGeometry()
  pg.setAttribute('position', new THREE.Float32BufferAttribute(boards, 3))
  pg.setAttribute('uv', new THREE.Float32BufferAttribute(words, 2))
  pg.computeVertexNormals()
  const hoard = board(512, 768, (x, w) => {
    ;[[GREEN, PAPER], [PAPER, GREEN], [css(168, 60, 40), PAPER]].forEach(([bg, fg], i) => {
      x.fillStyle = bg
      x.fillRect(0, i * 256, w, 256)
      inkLogo(x, fg, 56, i * 256 + 58, w - 112, 140, () => (hoard.needsUpdate = true))
    })
  })
  const fence = new THREE.Mesh(pg, mat({ map: hoard, side: THREE.DoubleSide }, 'thing', 0.12))
  fence.frustumCulled = false
  fence.receiveShadow = true
  if (boards.length) G.add(fence)
  const cloth = [GREEN, css(196, 62, 38)].map((bg, i) => {
    const t: THREE.CanvasTexture = board(256, 1024, (x, w, h) => {
      x.fillStyle = bg
      x.fillRect(0, 0, w, h)
      x.fillStyle = i ? css(238, 160, 66) : css(196, 62, 38)
      x.fillRect(0, h * 0.86, w, h * 0.14)
      x.fillStyle = PAPER
      x.fillRect(0, h * 0.83, w, h * 0.03)
      x.save()
      x.translate(w / 2, h * 0.42)
      x.rotate(-Math.PI / 2)
      x.translate(-330, -105)
      const at = x.getTransform()
      x.restore()
      inkLogo(x, PAPER, 0, 0, 660, 210, () => (t.needsUpdate = true), at)
    })
    return mat({ map: t, side: THREE.DoubleSide }, 'thing', 0.25)
  })
  for (const [fx, fy, fz, k] of flags) {
    const fg = new THREE.PlaneGeometry(1.0, 3.8, 8, 10),
      a = fg.attributes.position
    for (let i = 0; i < a.count; i++) a.setZ(i, 0.14 * Math.sin(a.getX(i) * 4 + a.getY(i) * 1.3 + k) * (a.getX(i) + 0.5))
    fg.computeVertexNormals()
    const f = new THREE.Mesh(fg, cloth[k < 0 || k > 20 ? 1 : 0])
    f.position.set(fx, fy, fz)
    f.castShadow = true
    G.add(f)
  }
  // The tape, whole, and just broken: two loose ends flung forward past the rider.
  const tp: number[] = [],
    tape = (side: number, u: number) => [side * (4.3 - 3.75 * u), 1.16 + 0.42 * u * u * Math.sin(u * 9 + side), -1.9 * u * u + 0.22 * u * Math.sin(u * 15 + side * 2)]
  for (const side of [-1, 1])
    for (let i = 0; i < 40; i++) {
      const a = tape(side, i / 40),
        b = tape(side, (i + 1) / 40)
      tp.push(a[0], a[1], a[2], b[0], b[1], b[2], b[0], b[1] + 0.14, b[2], a[0], a[1], a[2], b[0], b[1] + 0.14, b[2], a[0], a[1] + 0.14, a[2])
    }
  const tg = new THREE.BufferGeometry()
  tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3))
  tg.computeVertexNormals()
  const loose = new THREE.Mesh(tint(tg, [0.9, 0.12, 0.05]), solid),
    whole = new THREE.Mesh(tint(new THREE.PlaneGeometry(8.6, 0.14).translate(0, 1.23, 0), [0.9, 0.12, 0.05]), solid)
  G.add(loose, whole)
  const line = board(1024, 256, (x, w, h) => {
    x.fillStyle = PAPER
    x.fillRect(0, 0, w, h)
    x.fillStyle = DARK
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) x.fillRect(i * 64, j * 64, 64, 64)
  })
  const l = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 1.85).rotateX(-Math.PI / 2), mat({ map: line, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, 'thing', 0.3))
  l.position.y = 0.075
  l.receiveShadow = true
  G.add(l)
  g.add(stand(G, q), crowd(path, ground, mat({ vertexColors: true }, 'people'), s - 62, s + 20, s - 4, 420, 5))
  return {
    group: g,
    tape(t, up) {
      whole.visible = up && t < 0
      loose.visible = up && t >= 0 && t < 2.4
      loose.position.y = -1.1 * Math.min(1, Math.max(0, t) / 1.1) ** 2
      loose.scale.z = 1 + Math.min(1, Math.max(0, t)) * 0.8
    },
  }
}
