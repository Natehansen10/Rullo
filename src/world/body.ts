/**
 * Somebody on the road. There are two bodies for them: the sculpted one (figure/), and a plain one made of a few round
 * shapes (rider.ts) for when that one's shapes did not load or this graphics card will not draw it. A ride never waits for looks.
 */
import * as THREE from 'three'
import { Figure } from './figure/figure'
import { Habits, type Riding } from './figure/habits'
import type { Life } from './figure/life'
import type { Shapes } from './figure/load'
import type { Dress } from './figure/look'
import type { Act } from './figure/moves'
import { clamp } from './noise'
import { Rider } from './rider'
import type { Air } from './surface'

export interface Body {
  readonly group: THREE.Group
  /** Only a sculpted one breathes, drinks and waves. */
  readonly life?: Life
  dress(d: Dress): void
  /** phase: the crank's turn, radians. m: distance rolled. effort: 0 to 1, how much of the work shows. t: seconds. fast: 0 standing still, 1 at speed. */
  pose(phase: number, m: number, effort: number, t?: number, fast?: number): void
  /** What the computer on the bars says. */
  say?(watts: string, time: string): void
  /** Draws their own shadow. sun: the way to the light. */
  shade?(r: THREE.WebGLRenderer, camera: THREE.Camera, sun: THREE.Vector3): void
  dispose?(): void
}

/** shapes: the sculpted rider's, or null when they are not here. plain: what the plain one is painted with. */
export function makeBody(air: Air, shapes: Shapes | null, plain: THREE.Material): Body {
  if (shapes)
    try {
      return new Figure(air, shapes)
    } catch (err) {
      console.error('The rider could not be made. The plain one rides:', err)
    }
  return new Rider(plain)
}

export class Cyclist {
  private habits: Habits | null
  private worn: Dress | null = null

  /** under: the soft shade on the road below them. */
  constructor(
    private body: Body,
    private readonly under: THREE.Mesh,
  ) {
    this.habits = body.life ? new Habits(body.life) : null
    body.group.add(under)
  }

  get group(): THREE.Group {
    return this.body.group
  }
  get sculpted(): boolean {
    return this.habits !== null
  }
  /** The sculpted rider, for somebody who comes to look from close by (studio.ts). */
  get figure(): Figure | null {
    return this.body instanceof Figure ? this.body : null
  }
  /** While somebody looks: in the saddle, hands on the hoods. */
  set posing(on: boolean) {
    if (this.habits) this.habits.posing = on
  }
  /** Where the crank has to stop for what they are doing (see Life), or null. */
  get hold(): number | null {
    return this.body.life?.hold ?? null
  }

  /** Goes on in another body, in the same place. */
  become(body: Body): void {
    const old = this.body
    body.group.position.copy(old.group.position)
    body.group.quaternion.copy(old.group.quaternion)
    old.group.parent?.add(body.group)
    old.group.removeFromParent()
    old.dispose?.()
    this.body = body
    this.habits = body.life ? new Habits(body.life) : null
    body.group.add(this.under)
    if (this.worn) body.dress(this.worn)
  }

  dress(d: Dress): void {
    this.worn = d
    this.body.dress(d)
  }
  /** A drink, a wave: now, or in a moment. */
  do(name: Act, wait = 0): void {
    this.habits?.do(name, wait)
  }
  say(watts: string, time: string): void {
    this.body.say?.(watts, time)
  }

  /** One moment of the ride: what they do about it, and where that puts every bone. */
  ride(now: Riding, phase: number, m: number, effort: number, time: number): void {
    this.habits?.step(now)
    this.body.pose(phase, m, effort, time, clamp((now.v - 2) / 5, 0, 1))
  }
  /** After `ride`, before the world is drawn. */
  shade(r: THREE.WebGLRenderer, camera: THREE.Camera, sun: THREE.Vector3): void {
    this.body.shade?.(r, camera, sun)
  }
  dispose(): void {
    this.body.dispose?.()
  }
}
