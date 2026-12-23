/** Numbers for the riding world: smooth noise and a seeded random stream. The same input always gives the same land. */
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const ss = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

const hash = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** Smooth value noise, -1 to 1. */
export function noise(x: number, y: number): number {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
    v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v) * 2 - 1
}
export function fbm(x: number, y: number, oct = 4): number {
  let a = 0.5,
    s = 0
  for (let i = 0; i < oct; i++) {
    s += a * noise(x, y)
    const t = x * 1.6 + y * 1.2 + 17.3
    y = y * 1.6 - x * 1.2 + 9.1
    x = t
    a *= 0.5
  }
  return s
}
export function ridged(x: number, y: number, oct = 5): number {
  let a = 0.5,
    s = 0,
    w = 1
  for (let i = 0; i < oct; i++) {
    let r = 1 - Math.abs(noise(x, y))
    r *= r * w
    w = clamp(r * 1.8, 0, 1)
    s += a * r
    const t = x * 1.65 + y * 1.25 + 31.7
    y = y * 1.65 - x * 1.25 + 11.9
    x = t
    a *= 0.5
  }
  return s
}
/** Seeded random stream. */
export function rng(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
