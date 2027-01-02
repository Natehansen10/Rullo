const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453
  return s - Math.floor(s)
}
/** Smooth noise, 0 to 1, that is the same every time. `k` picks another line. */
export function noiseAt(x: number, k: number): number {
  const i = Math.floor(x)
  const f = x - i
  const u = f * f * (3 - 2 * f)
  return hash(i + k * 57) * (1 - u) + hash(i + 1 + k * 57) * u
}
