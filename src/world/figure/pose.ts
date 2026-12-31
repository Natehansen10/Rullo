/**
 * Puts every bone where this moment of riding wants it. The feet stay on the pedals and the hands on the bars, the hips
 * rock with the work, the head stays level, and knees and elbows fall where two bones of a fixed length must. A hand that
 * is busy goes where reach.ts says.
 */
import * as THREE from 'three'
import { clamp, lerp } from '../noise'
import type { Life } from './life'
import type { Look } from './look'
import { LIMBS, TRUNK } from './measures'
import { drift, stay, type Act } from './moves'
import { ACROSS, carry, mirror, mix, PALM, reach, spin, turnTo, vec } from './reach'
import * as R from './rig'
import type { P3 } from './rig'

const { add, cross, LEAD, mul, norm, sub } = R
const rotX = (p: P3, a: number): P3 => [p[0], p[1] * Math.cos(a) - p[2] * Math.sin(a), p[1] * Math.sin(a) + p[2] * Math.cos(a)]
const rotY = (p: P3, a: number): P3 => [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], p[2] * Math.cos(a) - p[0] * Math.sin(a)]
const rotZ = (p: P3, a: number): P3 => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a), p[2]]
const far = (a: P3, b: P3) => R.len(sub(a, b))

/** The parts of the bike that move with the rider: the whole of it, the right and left crank and pedal, and the bottle. */
export interface Bike {
  whole: THREE.Object3D
  cranks: [THREE.Object3D, THREE.Object3D]
  pedals: [THREE.Object3D, THREE.Object3D]
  flask: THREE.Object3D
}

/** Both sides of the body, and how much further on in LEAD the left one's limbs and fingers are. */
const SIDES = [
  { side: 1, limb: 0, hand: 0 },
  { side: -1, limb: 6, hand: 2 },
] as const

/** Where every bone begins while the shapes are at rest. */
const REST: P3[] = []
REST[LEAD.pelvis] = TRUNK.H
REST[LEAD.chest] = add(TRUNK.H, mul(TRUNK.back, 0.22))
REST[LEAD.head] = R.NECK
for (const { side, limb, hand } of SIDES) {
  const put = (bone: number, p: P3) => (REST[bone] = mirror(p, side))
  put(LEAD.thigh + limb, R.HIP)
  put(LEAD.shin + limb, R.KNEE)
  put(LEAD.foot + limb, R.ANKLE)
  put(LEAD.upper + limb, R.SHOULDER)
  put(LEAD.fore + limb, R.ELBOW)
  put(LEAD.hand + limb, R.WRIST)
  put(LEAD.curl + hand, R.KNUCKLES)
  put(LEAD.tips + hand, R.JOINTS)
  put(LEAD.thumb + hand, R.THUMB)
  put(LEAD.thumb2 + hand, R.THUMB2)
}

/** Riders carry their heads low, between the shoulders. A slightly larger head keeps the face readable from the road. */
const TUCK: P3 = [0, -0.025, -0.008]
const BIG = 1.055
/** The neck bends in its middle, not at its root. */
const BEND = mul(norm(sub(R.HEAD, R.NECK)), 0.05)
/** A neck only tips back so far. Past that the head goes along with the chest. */
const tipBack = (a: number) => (a < 0.44 ? a : 0.44 + 0.2 * (1 - Math.exp((0.44 - a) / 0.2)))
/** The thumb at rest, and up out of the fist. */
const THUMB = norm(sub(R.THUMB2, R.THUMB))
const THUMB_UP = norm(add(mul(ACROSS, -1), mul(PALM, 0.12)))
/** Short of the end of a limb, so it never locks, and how softly an arm runs out before it. */
const SLACK = 0.004
const SOFT = 0.022

/** What the whole body needs to know about this moment. */
interface Moment {
  /** The crank, radians, its sine and cosine. */
  phase: number
  sn: number
  cn: number
  /** Seconds, for what drifts. */
  t: number
  /** Out of the saddle, 0 to 1 and a little over. */
  out: number
  /** How much the pedaling moves the body. */
  amt: number
  /** How far the bike leans under them, and how much the road shakes it. */
  roll: number
  buzz: number
  /** The breath, -1 to 1, and the same as deep as the work asks for. */
  air: number
  breath: number
}

const Q = new THREE.Quaternion()

export class Pose {
  readonly bones: THREE.Bone[] = REST.map((p) => {
    const b = new THREE.Bone()
    b.position.set(p[0], p[1], p[2])
    return b
  })
  readonly skeleton = new THREE.Skeleton(
    this.bones,
    REST.map((p) => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2])),
  )

  constructor(
    private readonly bike: Bike,
    private readonly life: Life,
    private readonly look: Look,
  ) {
    this.bones[LEAD.head].scale.setScalar(BIG)
  }

  /** turn: the crank, radians. effort: 0 to 1, how much of the work shows. t: seconds. fast: 0 standing still, 1 at speed. */
  set(turn: number, effort: number, t: number, fast: number): void {
    const { life, look, bike } = this
    const { now: S, feel: F } = life
    const out = clamp(S.sway / 0.1, 0, 1.2)
    const work = effort * (1 - F.coast)
    const hard = 0.55 + 0.9 * F.strain
    // The crank speeds up as a foot drives down and slows as it passes the top.
    const phase = turn + (0.018 + 0.05 * out) * work * Math.sin(2 * turn - 4)
    life.phase = phase
    const sn = Math.sin(phase)
    const cn = Math.cos(phase)
    const roll = -(S.sway * sn * work * (out > 0.3 ? 1 : hard) + drift(t * 1.3, 1) * lerp(0.007, 0.0035, fast))
    const buzz = fast * (Math.sin(t * 71) * 0.5 + Math.sin(t * 113 + 1) * 0.3 + Math.sin(t * 47 + 2) * 0.4) * 0.0007
    bike.whole.rotation.z = -roll
    bike.whole.position.y = buzz
    bike.cranks[0].rotation.x = -phase
    bike.cranks[1].rotation.x = -phase - Math.PI
    // In quicker than out.
    const air = Math.sin(life.lungs + 0.35 * Math.sin(life.lungs))
    const breath = air * lerp(0.5, 1, F.strain)
    look.uAir.value.set(breath, fast * fast)

    const m: Moment = { phase, sn, cn, t, out, amt: work * hard, roll, buzz, air, breath }
    const { hip, chest } = this.trunk(m, work, hard)
    for (const s of SIDES) {
      this.leg(m, s, hip)
      this.arm(m, s, chest)
    }
    const { act } = life
    carry(bike.flask, bike.whole, this.bones[LEAD.hand], act?.name === 'drink' ? act.t : null)
  }

  /** The hips, the back and the head. Returns where a place at rest on the hips, and on the chest, is now. */
  private trunk(m: Moment, work: number, hard: number): { hip: (p: P3) => P3; chest: (p: P3) => P3 } {
    const { life, look } = this
    const { now: S, feel: F, act, head: H } = life
    const { phase, sn, cn, t, out, amt } = m
    // The hip of the straight leg sits lower and the driving one comes forward; the shoulders answer the other way.
    const tilt = (cn * 0.011 - sn * 0.013) * amt * (1 + out * 1.1)
    const yaw = sn * (0.016 + out * 0.03) * amt
    const move: P3 = [
      sn * work * (0.0035 * hard + out * 0.02) + drift(t, 3) * 0.0025,
      S.up + Math.cos(phase * 2 + 0.35) * work * (0.0011 * hard + out * 0.0125),
      -S.fwd + Math.cos(phase * 2 - 0.9) * work * out * 0.009 + drift(t * 0.6, 5) * 0.003,
    ]
    // What else is going on: ducking for the bottle, sitting up to cheer, a look over the shoulder.
    const at = act?.t ?? 0
    const during = (name: Act, ...[a, b, c, d]: [number, number, number, number]) => (act?.name === name ? stay(at, a, b, c, d) : 0)
    const duck = during('drink', 0.08, 1.2, 1.5, 2.4) + during('drink', 4.35, 5.35, 5.6, 6.6)
    const sip = during('drink', 2.15, 2.75, 3.9, 4.45)
    const sit = during('cheer', 0.05, 1.15, 3.5, 4.7)
    const back = during('look', 0.12, 0.75, 1.55, 2.35)
    const free = during('wave', 0.05, 0.9, 2.4, 3.3) + during('thumbs', 0.05, 0.7, 1.8, 2.6)
    const climb = Math.max(0, F.grade)

    const pitch = S.pelvis - climb * 0.18 - duck * 0.25 + sit * 0.3 + free * 0.03
    const hip = (p: P3) => add(add(rotZ(rotY(rotX(sub(p, TRUNK.H), pitch), yaw), tilt), TRUNK.H), move)
    this.put(LEAD.pelvis, hip(TRUNK.H), pitch, yaw, tilt)

    const base = REST[LEAD.chest]
    const mid = hip(base)
    const cp = pitch + S.chest - duck * 0.44 + sip * 0.1 + sit * 0.42 + free * 0.05 - climb * 0.2 + m.breath * 0.0075 + drift(t * 0.7, 7) * 0.008 + Math.cos(phase * 2) * amt * (0.0025 + out * 0.012)
    const cy = -yaw * 0.8 + H.yaw.x * 0.09 - back * lerp(0.3, 0.1, clamp(out, 0, 1)) - duck * 0.12
    const cz = -tilt * 0.75 - sn * amt * out * 0.028 + F.lean * 0.12 - duck * 0.36 + free * 0.035
    const chest = (p: P3) => add(rotZ(rotY(rotX(sub(p, base), cp), cy), cz), mid)
    this.put(LEAD.chest, mid, cp, cy, cz)

    // The head stays level and on the road while everything under it works.
    const nod = S.head + cp * 0.2 + H.pitch.x * (1 - sip) + duck * 0.2 + sip * (0.3 + 0.03 * Math.sin(at * 7)) + sit * 0.05 + back * 0.02 + Math.cos(phase * 2 + 0.6) * amt * (0.002 + out * 0.006)
    this.put(LEAD.head, chest(add(R.NECK, TUCK)), cp + tipBack(nod - cp), (H.yaw.x + drift(t * 0.8, 11) * 0.02) * (1 - sip) - back * 1.02 - free * 0.24, H.roll.x + cz * 0.25 - back * 0.06)
    const head = this.bones[LEAD.head]
    const root = spin(this.bones[LEAD.chest].quaternion, BEND)
    const top = spin(head.quaternion, BEND)
    head.position.set(head.position.x + root[0] - top[0], head.position.y + root[1] - top[1], head.position.z + root[2] - top[2])
    // The jaw drops with a hard breath, a drink and a smile.
    look.uFace.value.w = 0.001 + Math.max(0, lerp(F.strain, 0.3, life.ease) - 0.5) * 0.095 * (0.8 + 0.3 * m.air) + sip * 0.04 + life.smile.x * 0.012
    const drive = (a: number) => Math.max(0, Math.sin(a) * 0.85 + 0.15) * amt
    const calf = (a: number) => Math.max(0, Math.sin(a - 0.55)) * amt
    look.uLegs.value.set(drive(phase), calf(phase), drive(phase + Math.PI), calf(phase + Math.PI))
    return { hip, chest }
  }

  private leg(m: Moment, { side, limb }: (typeof SIDES)[number], hip: (p: P3) => P3): void {
    const { now: S, feel: F } = this.life
    const a = m.phase + (side > 0 ? 0 : Math.PI)
    const py = R.BB[1] + Math.cos(a) * R.CRANK
    const pz = R.BB[2] - Math.sin(a) * R.CRANK
    const tip = R.footPitch(a) + m.out * 0.12 + (F.strain - 0.4) * 0.05 - F.coast * 0.1
    const pedal = this.bike.pedals[side > 0 ? 0 : 1]
    pedal.position.set(R.FOOT_X * side, py, pz)
    pedal.rotation.x = -tip
    const [ay, az] = R.ankleFrom(py, pz, tip)
    const from = hip(mirror(R.HIP, side))
    let ankle = rotZ([R.FOOT_X * side, ay, az], -m.roll)
    const long = far(ankle, from)
    const most = R.THIGH + R.SHIN - SLACK
    if (long > most) ankle = mix(from, ankle, most / long)
    const knee = R.bend(from, ankle, R.THIGH, R.SHIN, [side * (0.012 + 0.055 * Math.cos(a) + S.out * 0.4), 0.25, -1])
    this.limb(LEAD.thigh + limb, LEAD.shin + limb, LIMBS.thigh.s, LIMBS.shin.s, side, from, knee, ankle)
    this.put(LEAD.foot + limb, ankle, R.REST_TIP - tip, 0, -m.roll)
  }

  private arm(m: Moment, { side, limb, hand: h }: (typeof SIDES)[number], chest: (p: P3) => P3): void {
    const { bones, life } = this
    const { now: S, act } = life
    const { t, out, roll } = m
    const low = life.hands[side > 0 ? 0 : 1].x
    // Round the outside of the bar on the way down, not through it.
    const away = Math.sin(clamp(low, 0, 1) * Math.PI)
    const turn = low * 1.12 + drift(t * 1.1, 13 + side) * 0.012
    const grip = add(mix(R.GRIP, R.GRIP_DROPS, low), [away * 0.05, m.buzz, -away * 0.03])
    const onBike = (p: P3) => rotZ(p, -roll)
    let wrist = onBike(mirror(add(rotX(sub(R.WRIST, R.GRIP), turn), grip), side))
    let shoulder = add(chest(mirror(R.SHOULDER, side)), [0, m.breath * 0.0035 - Math.max(0, m.sn * side) * m.amt * (0.002 + out * 0.01), 0])
    // A long reach takes the shoulder with it, so the hand never leaves the bar.
    const long = far(wrist, shoulder)
    const over = long - R.UPARM - R.FOREARM + 0.014
    if (over > 0) shoulder = mix(shoulder, wrist, Math.min(0.03, over < 0.02 ? over * over * 25 : over - 0.01) / long)

    // On the bar the wrist follows the bar. Off it, it goes where the hand is needed.
    const hand = bones[LEAD.hand + limb]
    hand.rotation.set(turn, 0, -roll, 'ZYX')
    let pole = mirror(add(R.HOOD_POLE, [S.out * 3, 0, 0]), side)
    let curl = lerp(0.1, 0.62, low) * (1 - away * 0.7)
    let tips = lerp(0.3, 1.25, low) * (1 - away * 0.7)
    let thumb = 0
    const free = act && reach(act.name, act.t, { side, shoulder, bar: wrist, barTurn: hand.quaternion, onBike, onHead: this.onHead })
    if (free) {
      const { k } = free
      hand.quaternion.copy(free.turn)
      pole = mix(pole, mirror(free.pole, side), k)
      curl = lerp(curl, free.curl, k)
      tips = lerp(tips, free.tips, k)
      thumb = free.thumb * k
      // The arm runs out softly: no snap as it goes straight.
      const most = R.UPARM + R.FOREARM - SLACK
      const reached = far(free.at, shoulder)
      const past = reached - most + SOFT
      wrist = past > 0 ? mix(shoulder, free.at, (most - SOFT * Math.exp(-past / SOFT)) / reached) : free.at
    }
    const elbow = R.bend(shoulder, wrist, R.UPARM, R.FOREARM, pole)
    this.limb(LEAD.upper + limb, LEAD.fore + limb, LIMBS.upper.s, LIMBS.fore.s, side, shoulder, elbow, wrist)
    hand.position.set(wrist[0], wrist[1], wrist[2])

    // The fingers close round whatever is under them, and open to let go.
    const across = vec(mirror(R.GRASP, side))
    const curled = bones[LEAD.curl + h]
    hang(curled, hand, R.WRIST, R.KNUCKLES, side, Q.setFromAxisAngle(across, -side * curl))
    hang(bones[LEAD.tips + h], curled, R.KNUCKLES, R.JOINTS, side, Q.setFromAxisAngle(across, -side * tips))
    // The thumb swings up and out of the fist.
    const shown = Math.max(0, thumb * 2 - 1)
    const root = bones[LEAD.thumb + h]
    const top = bones[LEAD.thumb2 + h]
    hang(root, hand, R.WRIST, add(R.THUMB, mul(THUMB_UP, 0.017 * shown)), side, Q.setFromUnitVectors(vec(mirror(THUMB, side)), vec(mirror(norm(mix(THUMB, THUMB_UP, thumb)), side))))
    root.scale.setScalar(1 + 0.16 * shown)
    hang(top, root, R.THUMB, R.THUMB2, side, Q.setFromAxisAngle(across, side * 0.35 * thumb))
    top.scale.copy(root.scale)
  }

  /** Where a place at rest on the head is now. */
  readonly onHead = (p: P3): P3 => {
    const { quaternion, position } = this.bones[LEAD.head]
    return add(spin(quaternion, mul(sub(p, R.NECK), BIG)), [position.x, position.y, position.z])
  }

  private put(bone: number, p: P3, x: number, y: number, z: number): void {
    const b = this.bones[bone]
    b.position.set(p[0], p[1], p[2])
    b.rotation.set(x, y, z, 'ZYX')
  }

  /** Two bones and the hinge between them, from a over the joint b to c. */
  private limb(first: number, second: number, s0: P3, s1: P3, side: number, a: P3, b: P3, c: P3): void {
    const [r0, r1] = [mirror(s0, side), mirror(s1, side)]
    const [n0, n1] = [norm(sub(b, a)), norm(sub(c, b))]
    const hinge = norm(cross(r0, r1))
    const bent = norm(cross(n0, n1))
    const set = (bone: number, at: P3, rest: P3, now: P3) => {
      const o = this.bones[bone]
      turnTo(rest, cross(hinge, rest), now, cross(bent, now), o.quaternion)
      o.position.set(at[0], at[1], at[2])
    }
    set(first, a, r0, n0)
    set(second, b, r1, n1)
  }
}

/** A bone that hangs on another: `from` and `to` are where the two begin at rest, on the right side. turn: from there. */
function hang(b: THREE.Object3D, on: THREE.Object3D, from: P3, to: P3, side: number, turn: THREE.Quaternion): void {
  b.quaternion.copy(on.quaternion).multiply(turn)
  b.position.copy(vec(mirror(sub(to, from), side)).multiplyScalar(on.scale.x)).applyQuaternion(on.quaternion).add(on.position)
}
