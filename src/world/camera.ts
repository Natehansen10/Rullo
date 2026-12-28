/**
 * Where the camera is. It films the rider: from behind on the flat, from low
 * at the side on a climb, close and wide on a descent, and from in front when
 * it looks back at the road just ridden.
 *
 * It always circles the rider, never cuts, so the picture stays easy to
 * follow, and it holds each view for a while. It reads the road and the clock
 * only.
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
  flat: { back: 5.2, side: -1, up: 1.55, ahead: 14, aside: 0.2, over: 1.6, fov: 50 },
  /** The same place, further off and higher: the valley gets the picture for a while. */
  wide: { back: 9.5, side: -2.6, up: 2.9, ahead: 26, aside: 2.5, over: 2.1, fov: 52 },
  climb: { back: 2.4, side: -3.6, up: 0.5, ahead: 4, aside: 1.6, over: 1.75, fov: 56 },
  descent: { back: 4.1, side: -0.7, up: 1.15, ahead: 16, aside: 0.4, over: 0.9, fov: 62 },
  summit: { back: 6.2, side: -3.3, up: 2.5, ahead: 22, aside: 5.5, over: 1.2, fov: 60 },
  /** Above the clouds: out to the open side and up, so there is more cloud than road. */
  sea: { back: 6.6, side: -3.4, up: 3.9, ahead: 19, aside: 10.5, over: 0.7, fov: 63 },
  /** In front of the rider, looking back over the road behind them. */
  back: { back: -7.4, side: -3, up: 4.6, ahead: -60, aside: 6, over: -12, fov: 58 },
  /** Over the line: low in front of the rider, with the arch and what is in the air behind them. */
  /** At the start line with a friend: low in front of the two of them, the road and the crowd behind. */
  start: { back: -4.6, side: -1.5, up: 1.15, ahead: -30, aside: 15, over: 3.6, fov: 50 },
  finish: { back: -5.4, side: -2.3, up: 1.0, ahead: -26, aside: 3, over: 5.2, fov: 62 },
} satisfies Record<string, Shot>
type Name = keyof typeof SHOTS

/** The same shot as a circle around the rider, so one shot can swing into any other without passing through them. */
export interface View {
  /** Around the rider: 0 is behind, minus is on their left, radians. */
  turn: number
  /** How far off, and how high, meters. */
  r: number
  up: number
  /** Which way it looks, from the road's own heading, radians. */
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
const VIEWS = Object.fromEntries(Object.entries(SHOTS).map(([k, s]) => [k, toView(s)])) as Record<Name, View>

/** Real grades, as rise over run. A shot starts at the first and lasts until the second. */
const CLIMB = [0.03, 0.015]
const DESCENT = [-0.025, -0.01]
const HOLD_S = 9
/** On the flat: this long close, then this long wide. */
const CLOSE_S = 50
const WIDE_S = 22
/** The top of a climb, meters before and after the sign. */
const TOP_BEFORE = 45
const TOP_AFTER = 30
/** Looking back at the light you laid, seconds. */
const BACK_S = 9
/** Over the line, seconds. */
const FINISH_S = 11
/** The drop from the sky at the start of a ride. */
const DROP_S = 3.2

export class Director {
  readonly view: View = { ...VIEWS.flat }
  /** The computer asks for less motion: stay behind the rider. */
  calm = false
  /** Waiting at the start line of a shared ride. When it ends, the camera swings round behind the rider. */
  atLine = false
  private readonly speed: View = { turn: 0, r: 0, up: 0, yaw: 0, pitch: 0, fov: 0 }
  private shot: Name = 'flat'
  private held = 0
  private flatFor = 0
  private backFor = 0
  private dropFor = 0
  private finishFor = 0
  private lastTop = -1

  /** Stand where the road says, at once. */
  snap(): void {
    Object.assign(this.view, VIEWS[this.shot])
    for (const k of KEYS) this.speed[k] = 0
  }

  /** Swing round and look at the road behind for a few seconds. Again: back to the ride. */
  lookBack(): void {
    this.backFor = this.backFor > 0 ? 0 : BACK_S
  }

  /** The line is crossed, or the workout is done. */
  finish(): void {
    if (!this.calm) this.finishFor = FINISH_S
  }

  /** Start high in the sky and come down onto the bike. */
  drop(): void {
    if (this.calm) return
    this.dropFor = DROP_S
  }

  /**
   * One step. `grade`: the real grade of the road just ahead. `toTop`: meters to the nearest top, minus once past it.
   * `top`: which top that is, or -1. `line`: the finish is close ahead: stay behind the rider and look at it. `sea`: the clouds are below.
   */
  step(dt: number, moving: boolean, grade: number, toTop: number, top: number, night: boolean, line: boolean, sea: boolean): View {
    this.held += dt
    this.backFor = Math.max(0, this.backFor - dt)
    this.dropFor = Math.max(0, this.dropFor - dt)
    this.finishFor = Math.max(0, this.finishFor - dt)
    const atTop = top >= 0 && toTop < TOP_BEFORE && toTop > -TOP_AFTER
    // At night the summit is where you turn round and see the whole climb lit behind you.
    if (night && atTop && moving && toTop < 0 && this.lastTop !== top) {
      this.lastTop = top
      this.backFor = BACK_S + 3
    }
    if (!atTop && Math.abs(toTop) > 400) this.lastTop = -1
    const road = this.road(grade)
    this.flatFor = road === 'flat' && moving ? this.flatFor + dt : 0
    const want: Name = this.calm ? 'flat' : this.atLine ? 'start' : this.finishFor > 0 ? 'finish' : this.backFor > 0 ? 'back' : line ? 'flat' : atTop && !night && !sea ? 'summit' : sea && road !== 'descent' ? 'sea' : road === 'flat' && this.flatFor % (CLOSE_S + WIDE_S) > CLOSE_S ? 'wide' : road
    if (want !== this.shot && (this.held > HOLD_S || want === 'back' || this.shot === 'back' || want === 'start' || this.shot === 'start' || want === 'finish' || this.shot === 'finish' || want === 'summit' || want === 'sea' || line)) {
      this.shot = want
      this.held = 0
    }
    const to = VIEWS[this.shot]
    // A spring that never overshoots: it leaves gently and lands gently.
    const w = 1.5
    const e = Math.exp(-w * dt)
    for (const k of KEYS) {
      const d = this.view[k] - to[k]
      const c = this.speed[k] + w * d
      this.view[k] = to[k] + (d + c * dt) * e
      this.speed[k] = (this.speed[k] - w * c * dt) * e
    }
    return this.view
  }

  /** How much of the drop is left: 1 up in the sky, 0 on the bike. */
  get falling(): number {
    const t = clamp(this.dropFor / DROP_S, 0, 1)
    return t * t * (3 - 2 * t)
  }

  private road(grade: number): Name {
    if (grade > CLIMB[this.shot === 'climb' ? 1 : 0]) return 'climb'
    if (grade < DESCENT[this.shot === 'descent' ? 1 : 0]) return 'descent'
    return 'flat'
  }
}
