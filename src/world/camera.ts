/**
 * Where the camera is: close behind the rider, always as far off, as high and at the same angle. Nothing the road, the
 * weather or the workout does moves it to another place.
 *
 * It leaves that place for two things only: the start line of a shared ride, where the two riders are seen from in
 * front, and the Look back button. Then it circles the rider, never cuts, and comes back by itself.
 */
import { clamp } from './noise'

/** Where the camera stands and looks, in the rider's own frame: meters behind, to the right, up. */
interface Shot {
  back: number
  side: number
  up: number
  /** What it looks at: meters ahead, to the right, up. */
  ahead: number
  aside: number
  over: number
  fov: number
}

const SHOTS = {
  /** The whole ride. */
  ride: { back: 5.2, side: -1, up: 1.55, ahead: 14, aside: 0.2, over: 1.6, fov: 50 },
  /** In front of the rider, looking back over the road behind them. */
  back: { back: -7.4, side: -3, up: 4.6, ahead: -60, aside: 6, over: -12, fov: 58 },
  /** At the start line with a friend: low in front of the two of them, the road and the crowd behind. */
  start: { back: -4.6, side: -1.5, up: 1.15, ahead: -30, aside: 15, over: 3.6, fov: 50 },
} satisfies Record<string, Shot>

/** The same shot as a circle around the rider, so one shot can swing into any other without passing through them. */
export interface View {
  /** Around the rider: 0 is behind, minus is on their left, radians. */
  turn: number
  /** How far off, and how high, meters. */
  r: number
  up: number
  /** Which way it looks on a straight road, from the road's own heading, radians. */
  yaw: number
  /** Up or down on a flat road, as rise over run. */
  pitch: number
  fov: number
}
const KEYS = ['turn', 'r', 'up', 'yaw', 'pitch', 'fov'] as const

function toView(s: Shot): View {
  const turn = Math.atan2(s.side, s.back)
  const dx = s.ahead + s.back
  const dz = s.aside - s.side
  const yaw = Math.atan2(dz, dx)
  return {
    // Always by the rider's left: that side of the road is open.
    turn,
    r: Math.hypot(s.back, s.side),
    up: s.up,
    // Swinging by the left it pans to the right, so the rider stays in the picture the whole way round.
    yaw: yaw < -2 ? yaw + 2 * Math.PI : yaw,
    pitch: (s.over - s.up) / Math.hypot(dx, dz),
    fov: s.fov,
  }
}
const VIEWS = { ride: toView(SHOTS.ride), back: toView(SHOTS.back), start: toView(SHOTS.start) }

/** One look back, seconds. */
const BACK_S = 9
/** The drop from the sky at the start of a ride. */
const DROP_S = 3.2

export class Director {
  readonly view: View = { ...VIEWS.ride }
  /** The computer asks for less motion: stay behind the rider, whatever else is asked. */
  calm = false
  /** Waiting at the start line of a shared ride. When it ends, the camera swings round behind the rider. */
  atLine = false
  private readonly speed: View = { turn: 0, r: 0, up: 0, yaw: 0, pitch: 0, fov: 0 }
  private backFor = 0
  private dropFor = 0

  private get want(): View {
    if (this.calm) return VIEWS.ride
    return this.atLine ? VIEWS.start : this.backFor > 0 ? VIEWS.back : VIEWS.ride
  }

  /** Stand in place at once. */
  snap(): void {
    Object.assign(this.view, this.want)
    for (const k of KEYS) this.speed[k] = 0
  }

  /** Swing round and look at the road behind for a few seconds. Again: back to the ride. */
  lookBack(): void {
    this.backFor = this.backFor > 0 ? 0 : BACK_S
  }

  /** Start high in the sky and come down onto the bike. */
  drop(): void {
    if (this.calm) return
    this.dropFor = DROP_S
  }

  step(dt: number): void {
    this.backFor = Math.max(0, this.backFor - dt)
    this.dropFor = Math.max(0, this.dropFor - dt)
    const to = this.want
    // A spring that never overshoots: it leaves gently and lands gently.
    const w = 1.5
    const e = Math.exp(-w * dt)
    for (const k of KEYS) {
      const d = this.view[k] - to[k]
      const c = this.speed[k] + w * d
      this.view[k] = to[k] + (d + c * dt) * e
      this.speed[k] = (this.speed[k] - w * c * dt) * e
    }
  }

  /** How much of the drop is left: 1 up in the sky, 0 on the bike. */
  get falling(): number {
    const t = clamp(this.dropFor / DROP_S, 0, 1)
    return t * t * (3 - 2 * t)
  }
}
