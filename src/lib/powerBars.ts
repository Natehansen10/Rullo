import { zoneAt } from './workout'

/** Two neighbors this close in watts belong to the same effort. */
const SAME_EFFORT_W = 30
const REACH = 4

/**
 * A ride's power as `n` bars, each with its height (0 to 1 of the tallest) and
 * its zone. The zone follows a short average of the bars around it, so an
 * effort on the edge of two zones reads as one block.
 */
export function powerBars(powerW: number[], ftpW: number, n: number): { h: number; zone: number }[] {
  const size = powerW.length / n
  const avg: number[] = []
  for (let i = 0; i < n; i++) {
    const from = Math.floor(i * size)
    const cut = powerW.slice(from, Math.max(from + 1, Math.floor((i + 1) * size)))
    avg.push(cut.reduce((a, b) => a + b, 0) / Math.max(1, cut.length))
  }
  const top = Math.max(...avg, 1) * 1.04
  return avg.map((v, i) => {
    const near = avg.slice(Math.max(0, i - REACH), i + REACH + 1).filter((x) => Math.abs(x - v) < SAME_EFFORT_W)
    const mean = near.reduce((a, b) => a + b, 0) / near.length
    return { h: v / top, zone: zoneAt((mean / ftpW) * 100, ftpW) }
  })
}
