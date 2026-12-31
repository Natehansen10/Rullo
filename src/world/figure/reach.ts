/** Where a hand goes when it leaves the bars: for the bottle, a wave, a thumbs up, both arms in the air. */
import * as THREE from 'three'
import { lerp } from '../noise'
import { ramp, stay, type Act } from './moves'
import * as R from './rig'
import type { P3 } from './rig'

const { add, cross, mul, norm, sub } = R

export const vec = (p: P3): THREE.Vector3 => new THREE.Vector3(p[0], p[1], p[2])
export const mix = (a: P3, b: P3, t: number): P3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
/** The same place on the other side of the body, when side is -1. */
export const mirror = (p: P3, side: number): P3 => [p[0] * side, p[1], p[2]]
/** A direction or an offset, turned by q. */
export function spin(q: THREE.Quaternion, p: P3): P3 {
  const v = vec(p).applyQuaternion(q)
  return [v.x, v.y, v.z]
}

const now = new THREE.Matrix4()
const rest = new THREE.Matrix4()
function basis(m: THREE.Matrix4, s: P3, f: P3): THREE.Matrix4 {
  const x = norm(cross(s, f))
  return m.makeBasis(vec(x), vec(s), vec(norm(cross(x, s))))
}
/** The turn that takes something lying along s0 and facing f0 to lie along s1 and face f1. */
export function turnTo(s0: P3, f0: P3, s1: P3, f1: P3, out = new THREE.Quaternion()): THREE.Quaternion {
  basis(rest, s0, f0).transpose()
  return out.setFromRotationMatrix(basis(now, s1, f1).multiply(rest))
}

/** The right hand's own axes at rest: along it, across the knuckles toward the little finger, and out of the palm. */
const ALONG = norm(sub(R.KNUCKLES, R.WRIST))
export const ACROSS = R.GRASP
export const PALM = norm(cross(ALONG, ACROSS))
/** From the wrist to the middle of what the hand holds. */
const HOLDS = add(sub(R.GRIP, R.WRIST), mul(PALM, 0.02))

/** The bottle in its cage: its foot, which way is up, and how far up the hand takes it. */
const FLASK = { foot: [0, 0.478, -0.0714], up: norm([0, 0.487, -0.41]), grab: 0.152 }
const MOUTH = R.fromHead([0.001, -0.0625, -0.0985])
/** Seconds into a drink: the hand has the bottle, the bottle leaves its cage, it is back in it, the hand lets go. */
const [TAKEN, OUT, IN, LEFT] = [1.3, 1.42, 5.48, 5.62]

/** What a hand does while it is off the bars. k: how far off, 0 to 1. curl, tips and thumb: the fingers, radians. */
export interface Reach {
  k: number
  at: P3
  turn: THREE.Quaternion
  /** Which way the elbow points. */
  pole: P3
  curl: number
  tips: number
  thumb: number
}
/** What a reach has to know about the rest of the rider. */
export interface Arm {
  /** 1 right, -1 left. */
  side: number
  shoulder: P3
  /** The hand, if it were on the bars. */
  bar: P3
  barTurn: THREE.Quaternion
  /** A place on the bike at rest, and one on the head, as they are now. */
  onBike(p: P3): P3
  onHead(p: P3): P3
}

/** Null: this hand stays on the bars. t: seconds since it began. */
export function reach(name: Act, t: number, arm: Arm): Reach | null {
  if (name === 'look' || (arm.side < 0 && name !== 'cheer')) return null
  const { side, shoulder } = arm
  /** From the bars to `at` in a bow, not in a straight line. */
  const go = (k: number, at: P3, turn: THREE.Quaternion, bow: P3, rest: Pick<Reach, 'pole' | 'curl' | 'tips' | 'thumb'>): Reach | null =>
    k <= 0 ? null : { k, at: add(mix(arm.bar, at, k), mul(bow, Math.sin(Math.PI * k))), turn: arm.barTurn.clone().slerp(turn, k), ...rest }

  if (name === 'drink') {
    const lift = ramp(t, OUT, 2.45) * (1 - ramp(t, 4.4, 5.45))
    // Round the bottle in its cage: the thumb toward its top, the palm on its side.
    const q0 = turnTo(ACROSS, PALM, mul(FLASK.up, -1), norm([-1, -0.18, -0.2]))
    const cage = sub(arm.onBike(add(FLASK.foot, mul(FLASK.up, FLASK.grab))), spin(q0, HOLDS))
    // At the mouth: the bottle comes from the front, a little below, and tips up.
    const mouth = arm.onHead(MOUTH)
    const up = norm([-0.16, lerp(0.2, -0.42, stay(t, 2.35, 2.9, 3.8, 4.35)), 0.9])
    const q1 = turnTo(ACROSS, PALM, mul(up, -1), norm([-1, -0.1, -0.1]))
    const lips = sub(sub(mouth, mul(up, 0.189 - FLASK.grab)), spin(q1, HOLDS))
    const wide = Math.sin(Math.PI * lift ** 0.62)
    const open = Math.max(stay(t, 0.12, 0.6, 1.05, 1.32), stay(t, 5.5, 5.64, 6.2, 6.7))
    return go(ramp(t, 0.12, 1.25) * (1 - ramp(t, 5.68, 6.75)), add(mix(cage, lips, lift), [0.15 * wide, 0.02 * wide, -0.05 * wide]), q0.clone().slerp(q1, lift), [0.075, 0.03, 0.02], {
      pole: mix([0.75, -0.2, 0.75], [0.62, -0.75, 0.25], lift),
      curl: lerp(-0.02, -0.5, open),
      tips: lerp(0.02, -0.55, open),
      thumb: 0.25 * open,
    })
  }
  if (name === 'wave') {
    const w = Math.sin((t - 0.75) * 8.6) * stay(t, 0.65, 0.95, 2.2, 2.6)
    return go(
      ramp(t, 0.05, 0.85) * (1 - ramp(t, 2.45, 3.3)),
      add(shoulder, [0.235 + w * 0.045, 0.255 - Math.abs(w) * 0.008, -0.2]),
      turnTo(ALONG, PALM, norm([0.12 + w * 0.42, 1, -0.06]), norm([-0.25, 0.05, -1])),
      [0.06, 0, -0.05],
      { pole: [0.75, -0.9, 0.35], curl: -0.42, tips: -0.85, thumb: 0.45 },
    )
  }
  if (name === 'thumbs') {
    const pump = Math.sin((t - 0.6) * 7) * stay(t, 0.55, 0.75, 1.2, 1.6)
    return go(
      ramp(t, 0.05, 0.72) * (1 - ramp(t, 1.85, 2.6)),
      add(shoulder, [0.29, -0.1 + pump * 0.02, -0.31]),
      turnTo(ACROSS, PALM, norm([-0.1, -1, 0.08]), norm([-0.8, 0, -0.5])),
      [0.04, 0.03, 0],
      { pole: [0.7, -0.95, 0.2], curl: 1, tips: 1.15, thumb: 1 },
    )
  }
  // Both arms up, the left one a moment later. The fists open at the top.
  const late = side < 0 ? 0.08 : 0
  const beat = Math.sin((t - 1.1) * 6.4) * stay(t, 1.1, 1.5, 2.9, 3.4)
  const q = turnTo(ALONG, PALM, norm([0.34, 1, -0.05]), norm([-0.2, 0.05, -1]))
  if (side < 0) q.set(q.x, -q.y, -q.z, q.w)
  const open = ramp(t, 1.5, 1.9)
  return go(ramp(t, 0.25 + late, 1.25 + late) * (1 - ramp(t, 3.55 + late, 4.6 + late)), add(shoulder, [side * 0.23, 0.438 + beat * 0.016, -0.07]), q, [side * 0.1, -0.03, -0.09], {
    pole: [0.9, -0.25, 0.25],
    curl: lerp(1, -0.35, open),
    tips: lerp(1.15, -0.8, open),
    thumb: lerp(0.1, 0.45, open),
  })
}

const foot = new THREE.Vector3()
const turned = new THREE.Quaternion()
const back = new THREE.Quaternion()
/** The bottle goes with the hand that has it, and sits in its cage the rest of the time. t: seconds into a drink, or null. */
export function carry(flask: THREE.Object3D, bike: THREE.Object3D, hand: THREE.Object3D, t: number | null): void {
  flask.position.set(0, 0, 0)
  flask.quaternion.identity()
  if (t === null || t <= TAKEN || t >= LEFT) return
  const up = spin(hand.quaternion, mul(ACROSS, -1))
  turned.setFromUnitVectors(vec(FLASK.up), vec(up))
  const holds = spin(hand.quaternion, HOLDS)
  foot.set(hand.position.x + holds[0] - up[0] * FLASK.grab, hand.position.y + holds[1] - up[1] * FLASK.grab, hand.position.z + holds[2] - up[2] * FLASK.grab)
  // In the bike's own space, since that is where it hangs.
  back.copy(bike.quaternion).invert()
  foot.sub(bike.position).applyQuaternion(back)
  turned.premultiply(back)
  foot.sub(vec(FLASK.foot).applyQuaternion(turned))
  const snug = Math.min(ramp(t, TAKEN, OUT), 1 - ramp(t, IN, LEFT))
  flask.position.copy(foot).multiplyScalar(snug)
  flask.quaternion.slerp(turned, snug)
}
