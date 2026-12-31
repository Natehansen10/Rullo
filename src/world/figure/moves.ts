/** How a rider sits, what they can do besides pedaling, and how a move starts and settles. pose.ts turns it into bones. */
import { clamp } from '../noise'

/** Every number is a change from hands on the hoods: meters and radians. drops: 0 to 1, how far down the hands are. */
export interface Stance {
  up: number
  fwd: number
  pelvis: number
  chest: number
  head: number
  drops: number
  /** How far the bike swings under them. */
  sway: number
  /** How far the elbows and knees point out. */
  out: number
}
export type Seat = 'hoods' | 'drops' | 'standing' | 'sprint'
export const STANCE: Record<Seat, Stance> = {
  hoods: { up: 0, fwd: 0.004, pelvis: -0.085, chest: -0.095, head: 0.075, drops: 0, sway: 0.006, out: 0.01 },
  drops: { up: -0.004, fwd: 0.014, pelvis: -0.17, chest: -0.17, head: 0.1, drops: 1, sway: 0.004, out: 0.05 },
  standing: { up: 0.036, fwd: 0.15, pelvis: 0.1, chest: 0.03, head: 0, drops: 0, sway: 0.1, out: 0.02 },
  sprint: { up: 0.03, fwd: 0.15, pelvis: -0.14, chest: -0.2, head: 0.185, drops: 1, sway: 0.11, out: 0.08 },
}
export const STANCE_KEYS = Object.keys(STANCE.hoods) as (keyof Stance)[]
/** How quickly each part answers, turns a second. The hips lead, the arms and the rhythm follow. */
export const PACE: Record<keyof Stance, number> = { up: 1.05, fwd: 0.9, pelvis: 0.95, chest: 0.8, head: 1.3, drops: 0.95, sway: 0.55, out: 0.8 }

/** What a rider can do on the bike, and how long each takes, seconds. */
export const LASTS = { drink: 7.3, wave: 3.4, thumbs: 2.7, look: 2.6, cheer: 4.8 }
export type Act = keyof typeof LASTS

/** A weight on a spring: it leans into a move and settles, where a plain ease just stops. */
export class Spring {
  x: number
  private v = 0
  constructor(x = 0) {
    this.x = x
  }
  /** There at once, and at rest. */
  rest(x: number): void {
    this.x = x
    this.v = 0
  }
  to(want: number, dt: number, turns: number, damp = 0.85): number {
    const w = turns * Math.PI * 2
    const steps = Math.max(1, Math.ceil(dt / 0.008))
    const h = dt / steps
    for (let n = 0; n < steps; n++) {
      this.v += (w * w * (want - this.x) - 2 * damp * w * this.v) * h
      this.x += this.v * h
    }
    return this.x
  }
}

/** From 0 to 1 between two moments, starting and stopping gently. */
export function ramp(t: number, a: number, b: number): number {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * x * (x * (6 * x - 15) + 10)
}
/** Up between a and b, down again between c and d. */
export const stay = (t: number, a: number, b: number, c: number, d: number): number => ramp(t, a, b) * (1 - ramp(t, c, d))
/** Slow drift, never the same twice: nobody holds quite still. `k` tells one drift from another. */
export const drift = (t: number, k: number): number => Math.sin(t * 0.83 + k) * 0.5 + Math.sin(t * 1.37 + k * 2.3) * 0.32 + Math.sin(t * 2.21 + k * 4.1) * 0.18
