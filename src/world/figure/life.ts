/**
 * What goes on in a rider from one moment to the next: how they sit, what they are busy with, how they breathe and
 * where they look. habits.ts decides what they want, this gets them there, and pose.ts puts the bones where it says.
 */
import { clamp, lerp } from '../noise'
import { LASTS, PACE, Spring, STANCE, STANCE_KEYS, stay, type Act, type Stance } from './moves'

const FULL = Math.PI * 2
/** How much of a smile there is for somebody who comes to look at them. */
const FRIENDLY = 0.4
/** An angle as the shortest way round. */
export const wrap = (a: number): number => a - FULL * Math.round(a / FULL)
/** The part of the way that is left after dt seconds, `rate` a second. */
const rest = (rate: number, dt: number) => 1 - Math.exp(-dt * rate)

export class Life {
  /** What the rider is moving toward, and how they sit right now. */
  want: Stance = STANCE.hoods
  readonly now: Stance = { ...STANCE.hoods }
  /** How hard it is (0 to 1), the lean into the bend (radians), where the road goes ahead (radians), its grade, and rolling without pedaling (0 to 1). */
  readonly feel = { strain: 0.4, lean: 0, ahead: 0, grade: 0, coast: 0 }
  /** 1 while someone looks at their face: they ease off and look relaxed. */
  calm = 0
  /** The way to whoever looks at them: radians to their left of straight ahead. Null when nobody does. */
  regard: number | null = null
  /** They look at the face, from close by: the portrait light comes round. */
  portrait = false
  /** The same, following slowly: the portrait light stands by it. */
  seen = 0
  /** How far they have eased off for it, and how far the portrait light has come round. */
  ease = 0
  soft = 0
  /** What they are doing right now, besides riding, and for how long. */
  act: { name: Act; t: number } | null = null
  /** Where the crank should come to rest for it, radians. Null: keep pedaling. */
  hold: number | null = null
  /** The crank, as last posed. */
  phase = 0
  /** How far down each hand is: right, left. */
  readonly hands = [new Spring(), new Spring()]
  readonly head = { pitch: new Spring(), yaw: new Spring(), roll: new Spring() }
  readonly smile = new Spring()
  /** Where the breath is, radians. */
  lungs = 0
  /** Where the eyes point (meters on the eyeball), and how far they are shut. */
  readonly eyes = { x: 0, y: 0, shut: 0 }

  /** Someone looks at their face, from close by, and they have seen it. */
  private get met(): boolean {
    return this.portrait && this.regard !== null
  }

  private readonly body = Object.fromEntries(STANCE_KEYS.map((k) => [k, new Spring(STANCE.hoods[k])])) as Record<keyof Stance, Spring>
  private aim: Stance = STANCE.hoods
  private readonly glance = { at: 'road' as 'road' | 'computer' | 'view', left: 3, side: 1 }
  /** The next blink, the blink so far, and small jumps of the eyes. */
  private readonly lids = { next: 2, for: 0 }
  private readonly dart = { left: 1, x: 0, y: 0 }

  /** Starts something: a drink, a wave. Nothing happens while they are busy. */
  do(name: Act): void {
    this.act ??= { name, t: 0 }
  }

  /** Lets time pass. */
  settle(dt: number): void {
    this.busy(dt)
    this.sit(dt)
    // Breath: quicker and deeper with the work.
    this.lungs += dt * lerp(0.3, 0.72, this.feel.strain) * FULL
    this.watch(dt)
    this.ease = lerp(this.ease, this.calm, rest(3, dt))
    this.soft = lerp(this.soft, this.met ? 1 : 0, rest(3, dt))
    if (this.regard !== null) this.seen = wrap(this.seen + wrap(this.regard - this.seen) * rest(3, dt))
  }

  /** Sits for a picture: easy on the hoods, eyes open and on whoever takes it. The same picture every time. */
  sitStill(regard: number | null, portrait: boolean): void {
    Object.assign(this.feel, { strain: 0.2, lean: 0, ahead: 0, grade: 0, coast: 0 })
    Object.assign(this, { calm: 1, regard, portrait, act: null, hold: null, lungs: 0, seen: regard ?? 0, ease: 1, soft: portrait ? 1 : 0 })
    this.want = this.aim = STANCE.hoods
    for (const k of STANCE_KEYS) this.body[k].rest(STANCE.hoods[k])
    for (const s of [...this.hands, this.smile]) s.rest(0)
    Object.assign(this.glance, { at: 'road', left: 99 })
    Object.assign(this.lids, { next: 99, for: 0 })
    Object.assign(this.dart, { left: 99, x: 0, y: 0 })
    for (let i = 0; i < 120; i++) this.settle(1 / 30)
    this.lungs = 0
    // From here on they may move again.
    this.glance.left = 3
    this.lids.next = 1.5
    this.dart.left = 1
  }

  private busy(dt: number): void {
    const A = this.act
    if (A) {
      // A hand leaves the bar once they sit down, and leaning down for the bottle waits until that side's foot is at the bottom, out of the way.
      const down = A.name === 'look' || A.t > 0.04 || (this.now.sway < 0.03 && this.now.fwd < 0.045 && this.now.up < 0.012)
      const low = Math.abs(wrap(this.phase - Math.PI)) < 0.22
      const waits = A.name === 'drink' && !low && ((A.t > 0.12 && A.t < 0.16) || (A.t > 4.35 && A.t < 4.39))
      if (down && !waits) A.t += dt
      this.hold = null
      if (down && A.name === 'drink' && (A.t < 2.1 || (A.t > 3.6 && A.t < 6))) this.hold = Math.PI
      if (A.t >= LASTS[A.name]) {
        this.act = null
        this.hold = null
      }
    }
    const happy = A && A.t > 0.25 && A.t < LASTS[A.name] - 0.7 && (A.name === 'wave' || A.name === 'thumbs' || A.name === 'cheer')
    this.smile.to(happy ? 1 : this.met ? FRIENDLY : 0, dt, 1.1, 1)
  }

  private sit(dt: number): void {
    // Out of the saddle, and back in, on the beat: as one foot comes over the top.
    const beat = Math.abs(Math.sin(this.phase)) < 0.45 || this.feel.coast > 0.5
    const stands = this.want === STANCE.standing || this.aim === STANCE.standing
    if (this.want !== this.aim && (beat || !stands)) this.aim = this.want
    const [right, left] = this.hands
    // Hands first: the body does not come up while they are still down in the drops.
    const held = this.aim.drops < 0.5 && Math.max(right.x, left.x) > 0.35
    for (const k of STANCE_KEYS) this.now[k] = this.body[k].to(held && k !== 'drops' ? this.now[k] : this.aim[k], dt, PACE[k], k === 'up' ? 0.72 : 0.88)
    // One hand moves, then the other.
    right.to(this.aim.drops, dt, 1.15, 0.95)
    left.to(right.x > 0.45 ? 1 : right.x < 0.4 && this.aim.drops < 0.5 ? 0 : this.aim.drops, dt, 1.05, 0.95)
  }

  private watch(dt: number): void {
    const F = this.feel
    // Mostly the road. Now and then the computer, or the view.
    const G = this.glance
    G.left -= dt
    if (G.left < 0) {
      const dice = Math.abs(Math.sin(this.lungs * 12.9898) * 43758.5453) % 1
      if (G.at !== 'road') {
        G.at = 'road'
        G.left = 3.5 + dice * 6
      } else if (Math.abs(F.ahead) > 0.25 || dice < 0.55) {
        G.at = 'computer'
        G.left = 0.7 + dice
      } else {
        G.at = 'view'
        G.left = 1 + dice
        G.side = dice > 0.78 ? 1 : -1
      }
    }
    // Someone wants to see their face: they look back, and check the road now and then.
    const you = this.regard !== null && Math.abs(this.regard) < 1.35 ? this.regard : null
    const back = you !== null && G.at === 'road'
    const down = you === null && G.at === 'computer'
    const aside = you === null && G.at === 'view' ? G.side : 0
    const { pitch, yaw, roll } = this.head
    const turn = back ? clamp(you * 0.42, -0.42, 0.42) : clamp(-F.ahead * 0.75, -0.55, 0.55) * (down ? 0.4 : 1) + 0.42 * aside
    pitch.to((down ? -0.3 : 0) - F.strain * 0.045 + F.grade * 0.25, dt, 1.25, 0.95)
    yaw.to(turn, dt, 1.1, 0.95)
    roll.to(F.lean * 0.75 + 0.05 * aside, dt, 1.2, 0.95)

    // The eyes get there before the head does, rest on things in small jumps, and blink.
    const E = this.eyes
    const A = this.act
    const over = A?.name === 'look' ? stay(A.t, 0, 0.18, 1.3, 1.5) * 0.7 : 0
    const D = this.dart
    D.left -= dt
    if (D.left < 0) {
      const d = Math.abs(Math.sin(this.lids.next * 91.7 + this.lungs * 7.13))
      D.left = 0.5 + d * 1.7
      D.x = (d - 0.5) * 0.0011
      D.y = (((d * 7.3) % 1) - 0.5) * 0.0007
    }
    const to = back ? clamp(you, yaw.x - 0.36, yaw.x + 0.36) : turn
    const x = clamp(-(to - yaw.x) * 0.012 + over * 0.0055 + D.x, -0.0046, 0.0046)
    const y = clamp((down ? -0.0024 : 0.0005) + D.y + (A?.name === 'drink' ? 0.0012 : 0), -0.003, 0.0022)
    const L = this.lids
    // A big jump comes with a blink.
    if (Math.abs(x - E.x) > 0.0026 && L.next > 0.25) L.next = 0
    E.x = lerp(E.x, x, rest(26, dt))
    E.y = lerp(E.y, y, rest(26, dt))
    L.next -= dt
    if (L.next < 0) {
      L.for += dt
      if (L.for > 0.2) {
        L.for = 0
        const d = Math.abs(Math.sin(this.lungs * 41.3))
        L.next = d > 0.86 ? 0.12 : 1.6 + d * 3.4
      }
    }
    E.shut = L.for > 0 ? Math.sin(clamp(L.for / 0.2, 0, 1) ** 0.75 * Math.PI) : 0
  }
}
