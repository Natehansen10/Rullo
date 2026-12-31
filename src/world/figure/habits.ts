/**
 * What a rider does with a ride: out of the saddle now and then on a steep hill, low down the other side and in a sprint, a
 * drink while the legs rest, a wave to a friend. It reads the numbers the page shows and sends nothing.
 */
import { clamp, lerp } from '../noise'
import type { Life } from './life'
import { STANCE, type Act, type Seat } from './moves'

/** The ride at one moment. */
export interface Riding {
  dt: number
  /** Meters a second. */
  v: number
  /** Rise over run: as it is, and as the hill is drawn. */
  grade: number
  drawn: number
  /** How far the road turns just ahead, and how far the rider leans into the bend, radians. */
  ahead: number
  lean: number
  /** Turns of the crank a minute. */
  rpm: number
  /** Power as a share of FTP. Null when it is not known: then the hill says how hard it is. */
  effort: number | null
}

/** Grades and shares of FTP: a change begins at the first and lasts until the second. */
const STEEP = [0.055, 0.035]
const DOWN = [-0.025, -0.012]
const SPRINT = [1.6, 1.2]
/** Nobody stands up to spin: out of the saddle under this many turns a minute, and only at a real one. */
const STAND_RPM = [35, 80]
const SPRINT_RPM = 85
/** Seconds out of the saddle at a time, in it before the next, and at least in any seat. Then a little more, by chance. */
const STAND_S = 15
const SIT_S = 40
const HOLD_S = 2.5
/** Seconds between drinks, before the first one, and how long the legs must have rested. */
const DRINK_S = 240
const FIRST_DRINK_S = 45
const RESTED_S = 1.2
/** Under this many turns a minute the legs are resting. */
const RESTING_RPM = 8

export class Habits {
  private seat: Seat = 'hoods'
  private held = 0
  private spell = SIT_S / 2
  private rested = 0
  private thirst = FIRST_DRINK_S
  private power: number | null = null
  private soon: { name: Act; in: number } | null = null
  private n = 0
  /** Somebody looks at them: they stay in the saddle, hands on the hoods, whatever the road does. */
  posing = false

  constructor(private readonly life: Life) {}

  /** Does something now, or a moment from now. */
  do(name: Act, wait = 0): void {
    this.soon = { name, in: wait }
  }

  step(r: Riding): void {
    const { life } = this
    const { dt } = r
    const resting = r.rpm < RESTING_RPM
    this.rested = resting ? this.rested + dt : 0
    this.power = r.effort === null ? null : lerp(this.power ?? r.effort, r.effort, 1 - Math.exp(-dt * 1.2))
    if (this.soon && (this.soon.in -= dt) <= 0) {
      life.do(this.soon.name)
      this.soon = null
    }

    this.held += dt
    const next = this.posing ? 'hoods' : this.pick(r, resting)
    if (next !== this.seat && this.held > HOLD_S) {
      this.seat = next
      this.held = 0
      this.spell = (next === 'standing' ? STAND_S : SIT_S) * (1 + 0.7 * this.chance())
    }
    // A hand only leaves the bar once they sit.
    const busy = life.act !== null && life.act.name !== 'look'
    life.want = STANCE[busy && this.seat !== 'drops' ? 'hoods' : this.seat]

    this.thirst -= dt
    if (this.thirst < 0 && this.rested > RESTED_S && this.seat === 'hoods' && !life.act && !this.soon) {
      life.do('drink')
      this.thirst = DRINK_S * (1 + 0.7 * this.chance())
    }

    const F = life.feel
    F.ahead = r.ahead
    F.lean = r.lean
    F.grade = clamp(r.drawn, -0.12, 0.12)
    F.coast = lerp(F.coast, resting ? 1 : 0, 1 - Math.exp(-dt * 3))
    const hard = resting ? 0.1 : this.power === null ? clamp(0.4 + r.drawn * 6, 0.25, 1) : clamp(0.1 + 0.75 * this.power, 0.15, 1)
    F.strain = lerp(F.strain, hard, 1 - Math.exp(-dt * 0.4))
    life.settle(dt)
  }

  private pick(r: Riding, resting: boolean): Seat {
    const { seat, held, spell } = this
    const on = (now: Seat, [begin, end]: number[], v: number) => v > (seat === now ? end : begin)
    if (!resting) {
      if (on('sprint', SPRINT, this.power ?? 0) && r.rpm > SPRINT_RPM - (seat === 'sprint' ? 15 : 0)) return 'sprint'
      const up = seat === 'standing' ? held < spell : held > spell || seat === 'sprint'
      if (up && on('standing', STEEP, r.grade) && r.rpm > STAND_RPM[0] && r.rpm < STAND_RPM[1] + (seat === 'standing' ? 8 : 0)) return 'standing'
    }
    return r.v > 5 && on('drops', DOWN.map((g) => -g), -r.grade) ? 'drops' : 'hoods'
  }
  /** 0 to 1, another one each time. */
  private chance(): number {
    return Math.abs(Math.sin(++this.n * 12.9898) * 43758.5453) % 1
  }
}

/** The cranks turn at the cadence the trainer reports. When the legs stop, they come to rest at the next place with the feet level, or where a busy rider needs them. */
export class Crank {
  /** Radians, 0 with the right foot at the top. */
  at = Math.PI / 2
  private rpm = 0

  /** hold: see Life. Null for level. */
  step(dt: number, rpm: number, hold: number | null = null): number {
    const still = rpm < 1
    this.rpm += (rpm - this.rpm) * (1 - Math.exp(-dt * (still ? 1.5 : 3)))
    let turn = (this.rpm * Math.PI * 2) / 60
    if (still) {
      const lap = hold === null ? Math.PI : Math.PI * 2
      const left = ((((hold ?? Math.PI / 2) - this.at) % lap) + lap) % lap
      turn = left > lap - 0.05 ? 0 : Math.min(Math.max(turn, 3), left * 4)
    }
    return (this.at += dt * turn)
  }
}
