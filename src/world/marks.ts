/** Places worth riding to: the top of a climb. */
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

function tint(g: THREE.BufferGeometry, c: RGB): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g
  const a = new Float32Array(f.attributes.position.count * 3)
  for (let i = 0; i < a.length; i += 3) a.set(c, i)
  f.setAttribute('color', new THREE.BufferAttribute(a, 3))
  f.deleteAttribute('uv')
  return f
}
function bar(a: number[], b: number[], r: number, c: RGB) {
  const A = new THREE.Vector3(...a),
    d = new THREE.Vector3(...b).sub(A),
    g = new THREE.CylinderGeometry(r, r, d.length(), 6).translate(0, d.length() / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
  return tint(g.translate(A.x, A.y, A.z), c)
}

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
  GREEN = css(74, 82, 30)

/** Puts a group on the road at s, facing the way the road goes. */
function stand(g: THREE.Group, q: RoadPoint) {
  g.position.set(q.x, q.y, q.z)
  g.rotation.y = Math.atan2(-q.dx, -q.dz)
  return g
}

type Ground = (x: number, z: number) => number

/** A person: standing, or with both arms up. */
function person(up: boolean): THREE.BufferGeometry {
  const parts = [
    tint(new THREE.CapsuleGeometry(0.155, 0.36, 4, 10).scale(1.12, 1, 0.8).translate(0, 1.14, 0), [1, 1, 1]),
    tint(new THREE.SphereGeometry(0.1, 12, 9).scale(0.9, 1.12, 1).translate(0, 1.61, 0), [0.62, 0.36, 0.24]),
    tint(new THREE.SphereGeometry(0.108, 12, 7, 0, 6.3, 0, 1.7).translate(0, 1.64, -0.015), [0.06, 0.045, 0.04]),
    bar([-0.08, 0, 0], [-0.08, 0.85, 0], 0.075, [0.1, 0.1, 0.13]),
    bar([0.08, 0, 0], [0.08, 0.85, 0], 0.075, [0.1, 0.1, 0.13]),
  ]
  if (up) parts.push(bar([-0.17, 1.37, 0], [-0.33, 1.58, 0.05], 0.042, [0.9, 0.9, 0.9]), bar([-0.33, 1.58, 0.05], [-0.27, 1.87, 0.1], 0.03, [0.62, 0.36, 0.24]), bar([0.17, 1.37, 0], [0.31, 1.6, 0.03], 0.042, [0.9, 0.9, 0.9]), bar([0.31, 1.6, 0.03], [0.35, 1.9, 0.08], 0.03, [0.62, 0.36, 0.24]))
  else parts.push(bar([-0.2, 1.36, 0], [-0.24, 0.9, 0.08], 0.045, [0.9, 0.9, 0.9]), bar([0.2, 1.36, 0], [0.24, 0.92, 0.1], 0.045, [0.9, 0.9, 0.9]))
  return mergeGeometries(parts)
}

const SHIRTS: RGB[] = [CREAM, RED, OLIVE, [0.5, 0.33, 0.05], [0.08, 0.16, 0.26], [0.7, 0.62, 0.5], [0.36, 0.09, 0.06]]

/** People along both sides of the road between two places, thicker near `peak`. */
function crowd(path: Road, ground: Ground, mat: THREE.Material, from: number, to: number, peak: number, each: number, off: number): THREE.Group {
  const g = new THREE.Group(),
    R = rng(77),
    q = { x: 0, y: 0, z: 0, dx: 1, dz: 0 },
    M = new THREE.Matrix4(),
    o = path.at(peak)
  const sets = [person(false), person(true)].map((geo) => {
    const m = new THREE.InstancedMesh(geo, mat, each)
    m.castShadow = true
    m.frustumCulled = false
    m.count = 0
    g.add(m)
    return m
  })
  for (let i = 0; i < each; i++) {
    const s = from + (to - from) * R(),
      side = R() < 0.5 ? -1 : 1,
      d = off + R() * R() * 3.2
    if (R() > 1.15 - Math.abs(s - peak) / Math.max(1, to - from)) continue
    path.at(s, q)
    const x = q.x - q.dz * d * side,
      z = q.z + q.dx * d * side,
      m = sets[R() < 0.4 ? 1 : 0]
    const h = 0.9 + R() * 0.18
    M.compose(
      new THREE.Vector3(x - o.x, ground(x, z) - o.y, z - o.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(q.x - x, q.z - z) + (R() - 0.5)),
      new THREE.Vector3(h, h, h),
    )
    m.setMatrixAt(m.count, M)
    m.setColorAt(m.count, new THREE.Color(...SHIRTS[Math.floor(R() * SHIRTS.length)]))
    m.count++
  }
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
export function summit(path: Road, s: number, ground: Ground, mat: MakeMat): THREE.Group {
  const g = new THREE.Group(),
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
    x.fillText(`${Math.round(path.height(s) * FT).toLocaleString('en-US')} ft`, w / 2, 400)
  })
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), mat({ map: face }, 'thing', 0.45))
  sign.position.set(-8.4, 3.5, -14)
  sign.scale.setScalar(1.5)
  sign.rotation.y = 0.32
  sign.castShadow = true
  const back = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5).rotateY(Math.PI).translate(0, 0, -0.02), mat({ map: face }, 'thing', 0.45))
  sign.add(back)
  const legs = new THREE.Mesh(mergeGeometries([bar([-10.2, -2, -13.5], [-10.2, 4.7, -13.5], 0.09, WOOD), bar([-6.6, -2, -14.7], [-6.6, 4.7, -14.7], 0.09, WOOD)]), solid)
  G.add(sign, legs)
  g.add(stand(G, q), crowd(path, ground, mat({ vertexColors: true }, 'people'), s - 1, s + 26, s + 6, 46, 6))
  return g
}
