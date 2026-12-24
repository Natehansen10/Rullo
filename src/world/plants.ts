// Low-cost plant shapes. Normals point outward from the plant, not from each leaf, so they shade softly.
import * as THREE from 'three'
import { rng } from './noise'

type Vec = readonly number[]

function geo(P: number[], N: number[], C: number[]) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
  g.computeBoundingSphere()
  return g
}
const push = (A: number[], v: Vec) => A.push(v[0], v[1], v[2])
function trunk(P: number[], N: number[], C: number[], r: number, h: number, col: Vec, sides = 5) {
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * 6.283,
      b = ((i + 1) / sides) * 6.283
    const v = [
      [Math.cos(a) * r, 0, Math.sin(a) * r],
      [Math.cos(b) * r, 0, Math.sin(b) * r],
      [Math.cos(a) * r * 0.45, h, Math.sin(a) * r * 0.45],
      [Math.cos(b) * r * 0.45, h, Math.sin(b) * r * 0.45],
    ]
    for (const k of [0, 2, 1, 1, 2, 3]) {
      push(P, v[k])
      push(N, [v[k][0] / r, 0.1, v[k][2] / r])
      push(C, col)
    }
  }
}

/** A spruce, one unit tall: drooping tiers with ragged edges. */
export function spruce(tiers: number, spokes: number, seed: number) {
  const P: number[] = [],
    N: number[] = [],
    C: number[] = [],
    R = rng(seed)
  trunk(P, N, C, 0.016, 0.5, [0.16, 0.1, 0.06])
  for (let t = 0; t < tiers; t++) {
    const u = t / tiers,
      y = 0.1 + u * 0.8,
      rad = 0.2 * Math.pow(1 - u, 0.82) * (0.88 + R() * 0.24) + 0.012
    const top = y + 0.19 * (1 - u * 0.45),
      turn = R() * 6.28,
      ring: [number, number, number, boolean | null][] = []
    for (let i = 0; i < spokes * 2; i++) {
      const a = turn + (i / (spokes * 2)) * 6.283,
        tip = i % 2 === 0,
        r = rad * (tip ? 0.85 + R() * 0.4 : 0.42 + R() * 0.14)
      ring.push([Math.cos(a) * r, y - (tip ? 0.032 : -0.012) * (1.2 - u), Math.sin(a) * r, tip])
    }
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length]
      for (const v of [[0, top, 0, null] as const, b, a]) {
        push(P, [v[0], v[1], v[2]])
        if (v[3] === null) {
          push(N, [0, 1, 0])
          push(C, [0.2, 0.26, 0.2])
        } else {
          const l = Math.hypot(v[0], v[2])
          push(N, [(v[0] / l) * 0.82, 0.57, (v[2] / l) * 0.82])
          const c = v[3] ? 0.95 + ((i * 7919 + t * 31) % 10) * 0.05 : 0.5
          push(C, [c, c, c * 0.95])
        }
      }
    }
  }
  return geo(P, N, C)
}

/** An aspen or cottonwood, one unit tall: leaf clusters spread through a few overlapping crowns. */
export function aspen(leaves: number, size: number, seed: number) {
  const P: number[] = [],
    N: number[] = [],
    C: number[] = [],
    R = rng(seed)
  trunk(P, N, C, 0.02, 0.62, [1.5, 1.45, 1.25])
  const crowns = [
    [0, 0.68, 0, 0.2],
    [0.09, 0.55, 0.05, 0.15],
    [-0.1, 0.52, -0.03, 0.15],
    [0.02, 0.84, -0.02, 0.13],
    [-0.02, 0.6, 0.11, 0.14],
  ]
  for (let i = 0; i < leaves; i++) {
    const c = crowns[i % crowns.length],
      z = R() * 2 - 1,
      a = R() * 6.283,
      q = Math.sqrt(1 - z * z)
    const n = [Math.cos(a) * q, z, Math.sin(a) * q],
      r = c[3] * (0.6 + 0.45 * Math.sqrt(R()))
    const o = [c[0] + n[0] * r, c[1] + n[1] * r * 1.1, c[2] + n[2] * r]
    const u = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(),
      w = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).cross(u).normalize()
    const s = size * (0.65 + R() * 0.7),
      shade = 0.5 + 0.55 * (r / c[3]) * (0.7 + 0.3 * n[1]) + R() * 0.16
    const at = (p: number, k: number) => [
      o[0] + (u.x * p + w.x * k) * s,
      o[1] + (u.y * p + w.y * k) * s,
      o[2] + (u.z * p + w.z * k) * s,
    ]
    const hex = [0, 1, 2, 3, 4].map((k) => at(Math.cos(k * 1.2566) * (0.8 + R() * 0.4), Math.sin(k * 1.2566) * (0.8 + R() * 0.4)))
    for (const k of [0, 1, 2, 0, 2, 3, 0, 3, 4]) {
      push(P, hex[k])
      push(N, [n[0], n[1] * 0.8 + 0.35, n[2]])
      push(C, [shade, shade, shade * 0.9])
    }
  }
  return geo(P, N, C)
}

/** A tuft of grass, one unit tall. Color runs from the ground's color at the root to a lighter tip. Fewer, wider blades (`wide`) cover the same ground from further away. */
export function tuft(blades: number, seed: number, wide = 1) {
  const P: number[] = [],
    N: number[] = [],
    C: number[] = [],
    R = rng(seed)
  for (let i = 0; i < blades; i++) {
    const a = R() * 6.283,
      ox = (R() - 0.5) * 0.62,
      oz = (R() - 0.5) * 0.62,
      h = 0.55 + R() * 0.5,
      w = (0.009 + R() * 0.01) * wide,
      lean = 0.1 + R() * 0.42,
      b = R() * 6.283
    const wx = Math.cos(a) * w,
      wz = Math.sin(a) * w,
      lx = Math.cos(b) * lean * h,
      lz = Math.sin(b) * lean * h
    const v = [
      [ox - wx, -0.06, oz - wz, 0.8],
      [ox + wx, -0.06, oz + wz, 0.8],
      [ox - wx * 0.7 + lx * 0.35, h * 0.6, oz - wz * 0.7 + lz * 0.35, 1],
      [ox + wx * 0.7 + lx * 0.35, h * 0.6, oz + wz * 0.7 + lz * 0.35, 1],
      [ox + lx, h, oz + lz, 1.5],
    ]
    for (const k of [0, 1, 2, 2, 1, 3, 2, 3, 4]) {
      push(P, v[k])
      push(N, [0, 1, 0])
      push(C, [v[k][3], v[k][3], v[k][3] * 0.96])
    }
  }
  return geo(P, N, C)
}

/** A few wildflower heads on stems, one unit tall. The stem is dark, the head takes the instance color. */
export function flowers(seed: number) {
  const P: number[] = [],
    N: number[] = [],
    C: number[] = [],
    R = rng(seed)
  for (let i = 0; i < 6; i++) {
    const x = (R() - 0.5) * 0.9,
      z = (R() - 0.5) * 0.9,
      h = 0.65 + R() * 0.4
    for (const v of [
      [x - 0.012, 0, z],
      [x + 0.012, 0, z],
      [x, h, z],
    ]) {
      push(P, v)
      push(N, [0, 1, 0])
      push(C, [0.16, 0.3, 0.1])
    }
    for (let k = 0; k < 3; k++) {
      const y = h - k * 0.09,
        s = 0.045 + k * 0.012,
        a = R() * 3
      for (const [p, q] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ])
        for (const v of [
          [0, 0.05, 0],
          [Math.cos(a + p * 2.09) * s, -0.02, Math.sin(a + p * 2.09) * s],
          [Math.cos(a + q * 2.09) * s, -0.02, Math.sin(a + q * 2.09) * s],
        ]) {
          push(P, [x + v[0], y + v[1], z + v[2]])
          push(N, [0, 1, 0])
          push(C, [1, 1, 1])
        }
    }
  }
  return geo(P, N, C)
}

export function rock(seed: number) {
  const g = new THREE.IcosahedronGeometry(1, 1),
    p = g.attributes.position,
    seen = new Map(),
    R = rng(seed)
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`
    if (!seen.has(k)) seen.set(k, 0.72 + R() * 0.42)
    const f = seen.get(k)
    p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.7, p.getZ(i) * f)
  }
  g.computeVertexNormals()
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3))
  return g
}
