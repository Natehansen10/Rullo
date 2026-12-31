/**
 * The rider's bones, and where the bike holds hands and feet. Shared by the page and by the scripts that sculpt the
 * shapes (scripts/sculpt), so both always mean the same place. x to the rider's right, y up, -z forward, meters.
 * Change a number here and bake again: the shapes are cut to fit it.
 */
export type P3 = number[]

export const WHEEL_R = 0.34
export const REAR: P3 = [0, 0.34, 0.42]
export const FRONT: P3 = [0, 0.34, -0.58]
export const BB: P3 = [0, 0.275, 0]
export const CRANK = 0.1725
export const THIGH = 0.445
export const SHIN = 0.45
export const UPARM = 0.305
export const FOREARM = 0.262
export const HIP: P3 = [0.086, 1.062, 0.155]
export const SHOULDER: P3 = [0.166, 1.3986, -0.2203]
export const WRIST: P3 = [0.206, 1.012, -0.563]
export const GRIP: P3 = [0.207, 0.955, -0.615]
export const GRIP_DROPS: P3 = [0.2375, 0.842, -0.58]
export const HEAD: P3 = [0, 1.5852, -0.3379]
export const NECK: P3 = [0, 1.4559, -0.246]
export const HEAD_TILT = -0.1
/** How far the collar stands up the neck: in front, and how much more at the back. */
export const COLLAR: P3 = [0.0235, 0.016]
/** Its wall, front to back: the radius at its foot and higher up. How much narrower it is across, and how far behind the neck joint its middle is. */
export const COLLAR_R: P3 = [0.0685, 0.061]
export const COLLAR_W = 0.915
export const COLLAR_BACK = -0.0034
export const FOOT_X = 0.112
/** Which way the elbows point with the hands on the hoods. */
export const HOOD_POLE: P3 = [0.46, -0.72, 0.5]

export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const mul = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = (a: P3): number => Math.hypot(a[0], a[1], a[2])
export const norm = (a: P3): P3 => mul(a, 1 / (len(a) || 1))

/** From the head's own axes to where that is at rest. */
export const fromHead = ([x, y, z]: P3): P3 => [x, y * Math.cos(HEAD_TILT) - z * Math.sin(HEAD_TILT) + HEAD[1], y * Math.sin(HEAD_TILT) + z * Math.cos(HEAD_TILT) + HEAD[2]]

/** The middle joint of two bones from a to c, bending toward `pole`. */
export function bend(a: P3, c: P3, l1: number, l2: number, pole: P3): P3 {
  const ac = sub(c, a)
  const d = Math.min(len(ac), l1 + l2 - 0.0015)
  const n = norm(ac)
  const k = (l1 * l1 + d * d - l2 * l2) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - k * k))
  const p = norm(sub(pole, mul(n, dot(pole, n))))
  return add(add(a, mul(n, k)), mul(p, h))
}
/** Toe down, radians, around the stroke. a = 0 at the top, forward from there. */
export const footPitch = (a: number): number => 0.21 - 0.14 * Math.sin(a) + 0.05 * Math.cos(a)
/** From the pedal's axle to the ankle, with the foot tipped. */
export function ankleFrom(py: number, pz: number, tip: number): [number, number] {
  const u = 0.103
  const b = 0.1
  return [py + u * Math.cos(tip) + b * Math.sin(tip), pz - u * Math.sin(tip) + b * Math.cos(tip)]
}

/** At rest, which is how everything is sculpted: the right foot forward, hands on the hoods. */
export const REST_A = Math.PI / 2
export const REST_TIP = footPitch(REST_A)
const [ankleY, ankleZ] = ankleFrom(BB[1] + Math.cos(REST_A) * CRANK, BB[2] - Math.sin(REST_A) * CRANK, REST_TIP)
export const ANKLE: P3 = [FOOT_X, ankleY, ankleZ]
export const KNEE: P3 = bend(HIP, ANKLE, THIGH, SHIN, [0.02, 0.25, -1])
export const ELBOW: P3 = bend(SHOULDER, WRIST, UPARM, FOREARM, HOOD_POLE)

/** The fingers bend here: the knuckles and the next joint, both about the line across the hand. */
export const KNUCKLES: P3 = [0.2265, 0.9805, -0.6192]
export const JOINTS: P3 = [0.2331, 0.9525, -0.6353]
export const GRASP: P3 = norm([0.008, -0.013, 0.047])
/** The thumb bends at its root and its middle joint. */
export const THUMB: P3 = [0.1945, 0.985, -0.61]
export const THUMB2: P3 = [0.186, 0.966, -0.634]

/** Which bone is which. The six from thigh to hand are the right side's; the left side's come 6 later. curl to thumb2: the left hand's come 2 later. */
export const LEAD = { pelvis: 0, chest: 1, head: 2, thigh: 3, shin: 4, foot: 5, upper: 6, fore: 7, hand: 8, curl: 15, tips: 16, thumb: 19, thumb2: 20 }
export const BONES = 23

/** What a point is made of: the number it carries, and the paint it gets (paint.ts). */
export const PART = {
  skin: 0, jersey: 1, shorts: 2, sock: 3, shoe: 4, sole: 5, glove: 6, shell: 7, liner: 8, hair: 9, lens: 10, black: 11, paint: 12, metal: 13, carbon: 14, tire: 15, rim: 16,
  tape: 17, rotor: 18, bottle: 19, light: 20, saddle: 21, dark: 22, strap: 23, eye: 24, chain: 25, rimless: 26, cloth: 27, teeth: 28, beard: 29, flask: 30, bare: 31, fingers: 32,
}
/** Locks of hair, one number each so no two look alike: on the head, in a beard, and the brows. */
export const LOCK = 40
export const BLOCK = 56
export const BROW = 72
