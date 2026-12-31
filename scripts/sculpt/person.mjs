// The rider: muscles first, then clothes over them, then the parts that make a cyclist (helmet, glasses, gloves, shoes).
import * as R from '../../src/world/figure/rig.ts'
import * as K from './head.mjs'
import { cap, ell, box, rod, join, smin, smax, smooth, clamp, lerp, mesh, open, crease, sweep, moved, fixed, tidy, even } from './sdf.mjs'
const { add, sub, mul, dot, cross, norm, PART } = R
const { abs, max, min, hypot, sin, cos, exp, PI, atan2 } = Math

/** A limb's own axes: s along it, f to its front, o outward. */
function limb(a, b, front) {
  const s = norm(sub(b, a)), f = norm(sub(front, mul(s, dot(front, s)))), o = cross(s, f)
  const out = o[0] < 0 ? mul(o, -1) : o
  return { a, s, f, o: out, at: (u, v, w = 0) => add(add(add(a, mul(s, u)), mul(f, v)), mul(out, w)), along: (x, y, z) => (x - a[0]) * s[0] + (y - a[1]) * s[1] + (z - a[2]) * s[2] }
}
const thigh = limb(R.HIP, R.KNEE, [0, 1, -0.6])
const shin = limb(R.KNEE, R.ANKLE, [0, 0, -1])
const upper = limb(R.SHOULDER, R.ELBOW, [0, 0.2, -1])
const fore = limb(R.ELBOW, R.WRIST, [0, 1, 0.2])
const H = [0, R.HIP[1], R.HIP[2]], S = [0, R.SHOULDER[1], R.SHOULDER[2]]
const back = norm(sub(S, H)), LEN = hypot(...sub(S, H))
/** Off the spine: + is the back. */
const nrm = [0, -back[2], back[1]]
const T = (u, n, x = 0) => [x, H[1] + back[1] * u + nrm[1] * n, H[2] + back[2] * u + nrm[2] * n]
const across = (u, n, hx, r, rb = r) => cap([-hx, ...T(u, n).slice(1)], [hx, ...T(u, n).slice(1)], r, rb)
const tu = (y, z) => (y - H[1]) * back[1] + (z - H[2]) * back[2]
const tn = (y, z) => (y - H[1]) * nrm[1] + (z - H[2]) * nrm[2]

// ---------- the body under the clothes. Right side only: x is |x|. ----------
const legForm = (() => {
  const t = thigh.at, k = shin.at
  return join([
    cap(t(-0.01, -0.004), t(0.43, 0), 0.077, 0.047),
    [cap(t(0.05, 0.026, 0.006), t(0.34, 0.017, 0.004), 0.06, 0.041), 0.03],
    [cap(t(0.1, 0.008, 0.032), t(0.33, 0.01, 0.02), 0.05, 0.034), 0.025],
    [cap(t(0.28, 0.016, -0.02), t(0.385, 0.012, -0.022), 0.034, 0.029), 0.022],
    [cap(t(0.05, -0.032, 0.004), t(0.35, -0.022, 0.012), 0.058, 0.03), 0.03],
    [cap(t(0.12, -0.026, -0.02), t(0.38, -0.02, -0.02), 0.046, 0.022), 0.03],
    // Knee: the cap, and the two heads of the bone.
    [cap(t(0.425, 0.004, 0.02), t(0.44, 0, -0.02), 0.039, 0.039), 0.03],
    [ell(add(R.KNEE, add(mul(thigh.f, 0.024), mul(shin.f, 0.012))), [0.027, 0.032, 0.024]), 0.02],
    // Shin and calf.
    [cap(k(0, -0.004), k(0.44, -0.006), 0.042, 0.027), 0.03],
    [cap(k(0.045, 0.014), k(0.4, 0.007), 0.026, 0.017), 0.022],
    [cap(k(0.07, -0.032, -0.018), k(0.19, -0.031, -0.016), 0.039, 0.026), 0.022],
    [cap(k(0.065, -0.028, 0.021), k(0.165, -0.028, 0.017), 0.037, 0.025), 0.02],
    [cap(k(0.18, -0.02), k(0.33, -0.018), 0.033, 0.019), 0.03],
    [cap(k(0.31, -0.024), k(0.45, -0.034), 0.013, 0.011), 0.018],
    [cap(k(0.437, 0, 0.018), k(0.44, 0, -0.018), 0.021, 0.021), 0.014],
  ])
})()
/** Trained legs: the teardrop over the knee, the long muscle beside it, the kneecap and its tendon, the edge of the shin, two heads of calf. */
const hump = (v, w) => exp(-(v * v) / (w * w)), PAT = add(R.KNEE, add(mul(thigh.f, 0.040), mul(shin.f, 0.022)))
const inLimb = (l, x, y, z) => { const q = [x - l.a[0], y - l.a[1], z - l.a[2]]; return [dot(q, l.s), dot(q, l.f), dot(q, l.o)] }
const legParts = (x, y, z) => {
  let d = legForm(x, y, z)
  if (d > 0.03 || d < -0.03 || y > 1.05) return d
  const [s, f, o] = inLimb(thigh, x, y, z)
  if (s > 0.2 && s < 0.5) {
    const a = atan2(o - 0.002, f), on = smooth(0.24, 0.30, s) * smooth(0.445, 0.41, s)
    d -= 0.0042 * hump(s - 0.378, 0.030) * hump(a + 0.78, 0.42) + 0.0030 * hump(s - 0.335, 0.055) * hump(a - 0.92, 0.38)
    d += on * (0.0019 * hump(a + 0.26 - (s - 0.36) * 2.4, 0.13) + 0.0017 * hump(a - 0.40 + (s - 0.36) * 1.6, 0.13) + 0.0020 * hump(a - 1.62, 0.15))
    d += 0.0030 * hump(s - 0.452, 0.040) * hump(PI - abs(a), 0.42)
    d -= 0.0020 * smooth(0.30, 0.38, s) * smooth(0.47, 0.43, s) * (hump(PI - abs(a) - 0.62, 0.16))
  }
  const [k, g, w] = inLimb(shin, x, y, z)
  // The kneecap stands clear, and its tendon runs down to the shin.
  const e = hypot((x - PAT[0]) / 0.021, (y - PAT[1]) / 0.026, (z - PAT[2]) / 0.026)
  d += 0.0022 * hump(e - 1.42, 0.30) * smooth(0.0, 0.02, g) - 0.0012 * hump(e, 0.8)
  if (k > 0.0 && k < 0.33) {
    const a = atan2(w, g + 0.006), on = smooth(0.03, 0.08, k)
    d -= 0.0016 * hump(a, 0.17) * smooth(0.02, 0.05, k) * smooth(0.12, 0.07, k)
    d += on * smooth(0.30, 0.2, k) * (0.0016 * hump(a + 0.55, 0.30) - 0.0014 * hump(a - 0.42, 0.24) + 0.0022 * hump(a - 1.30, 0.17) + 0.0024 * hump(a + 1.22, 0.17))
    // Two heads of calf, the inner one lower, each with its own edge.
    const back_ = smooth(1.5, 2.0, abs(a)), end = lerp(0.212, 0.183, smooth(-0.012, 0.012, w))
    d += 0.0014 * hump(PI - abs(a), 0.17) * smooth(0.05, 0.09, k) * smooth(0.21, 0.15, k)
    d += back_ * (0.0026 * hump(k - end - 0.012 + 0.018 * (PI - abs(a)), 0.013) - 0.0016 * hump(k - end + 0.030, 0.028))
  }
  return d
}
// The arm's own directions: out to the side of the elbow, and in toward the inside of the bend.
const TIP = norm(sub(upper.s, fore.s)), LAT = (() => { const h = norm(cross(upper.s, fore.s)); return h[0] < 0 ? mul(h, -1) : h })()
const inside = (s) => { const v = cross(LAT, s); return norm(dot(v, TIP) > 0 ? mul(v, -1) : v) }
const UF = inside(upper.s), FF = inside(fore.s)
/** Along the bone, toward the inside of the bend, out to the side. */
const up_ = (u, f, l = 0) => add(add(add(R.SHOULDER, mul(upper.s, u)), mul(UF, f)), mul(LAT, l))
const fo_ = (u, f, l = 0) => add(add(add(R.ELBOW, mul(fore.s, u)), mul(FF, f)), mul(LAT, l))
const ball = (c, r) => cap(c, add(c, [0, 1e-5, 0]), r)
const armParts = join([
  cap(up_(0, 0), up_(0.29, 0), 0.043, 0.0255),
  [cap(up_(0, 0.002, 0.012), up_(0.11, 0.002, 0.012), 0.052, 0.034), 0.03],
  // Biceps, and its tendon down into the crook.
  [cap(up_(0.115, 0.0165, -0.003), up_(0.222, 0.0145, -0.003), 0.0335, 0.0235), 0.018],
  [cap(up_(0.23, 0.0135, -0.002), fo_(0.03, 0.0125, -0.003), 0.0165, 0.0115), 0.018],
  // Triceps: the outer and the long head, then the flat tendon to the point of the elbow.
  [cap(up_(0.06, -0.016, 0.013), up_(0.19, -0.0135, 0.012), 0.035, 0.0235), 0.018],
  [cap(up_(0.06, -0.017, -0.012), up_(0.205, -0.012, -0.012), 0.033, 0.0215), 0.018],
  [cap(up_(0.2, -0.0145), up_(0.292, -0.0165), 0.0165, 0.0125), 0.018],
  // The elbow: a knob on each side, and the bone at its point.
  [ball(up_(0.3, 0, 0.0225), 0.0128), 0.014],
  [ball(up_(0.3, 0, -0.0238), 0.0132), 0.014],
  [ball(R.ELBOW, 0.0235), 0.018],
  [cap(add(R.ELBOW, mul(TIP, 0.0218)), fo_(0.042, -0.0175, -0.001), 0.0112, 0.0088), 0.009],
  // Forearm: the long muscle on top that starts above the elbow, the ones that open the hand, the ones that close it.
  cap(fo_(0, 0), fo_(0.255, 0), 0.0255, 0.0172),
  [cap(up_(0.25, 0.008, 0.0165), fo_(0.085, 0.0142, 0.0132), 0.0165, 0.0200), 0.009],
  [cap(fo_(0.085, 0.0142, 0.0132), fo_(0.195, 0.0075, 0.0080), 0.0200, 0.0112), 0.008],
  [cap(fo_(0.03, -0.0085, 0.0165), fo_(0.145, -0.0055, 0.0105), 0.0212, 0.0140), 0.007],
  [cap(fo_(0.022, 0.003, -0.0158), fo_(0.145, 0.001, -0.0090), 0.0248, 0.0158), 0.009],
  [cap(fo_(0.05, -0.0195, -0.002), fo_(0.23, -0.0115, 0), 0.0078, 0.0066), 0.011],
  // Wrist: wider than it is thick, with the small bone on its outer side.
  [cap(fo_(0.24, 0.0085), fo_(0.24, -0.0085), 0.0178, 0.0168), 0.018],
  [ball(fo_(0.231, -0.0165, 0.0085), 0.0078), 0.009],
], 0.02)
const torsoParts = join([
  across(-0.01, 0.0, 0.054, 0.102),
  [across(0.08, 0.016, 0.046, 0.1), 0.08],
  [across(0.17, 0.026, 0.045, 0.097), 0.08],
  [across(0.29, 0.03, 0.056, 0.109), 0.08],
  [across(0.4, 0.02, 0.074, 0.1), 0.07],
  [across(0.485, 0.01, 0.118, 0.06), 0.06],
  // Wide of the ribs, the shoulder blades, the slope up to the neck.
  [cap(T(0.24, 0.02, 0.07), T(0.42, 0.012, 0.118), 0.058, 0.052), 0.05],
  [ell(T(0.405, 0.088, 0.078), [0.05, 0.05, 0.034], [[1, 0, 0], back, nrm]), 0.05],
  [cap(T(0.5, 0.022, 0.11), T(0.533, 0.045, 0.03), 0.05, 0.042), 0.05],
  [cap(T(0.35, -0.052, 0.05), T(0.43, -0.05, 0.07), 0.056, 0.05), 0.05],
], 0.06)
const glute = join([cap([-0.036, 1.045, 0.19], [0.036, 1.045, 0.19], 0.073), [ell([0.056, 1.034, 0.2], [0.068, 0.082, 0.07]), 0.03], [ell([0.072, 1.07, 0.164], [0.074, 0.08, 0.08]), 0.05]])
// The seat of the shorts rests on the saddle: flat underneath.
const pelvis = (x, y, z) => smax(smin(torsoParts(x, y, z), glute(x, y, z), 0.05), 0.962 - y, 0.03)

const legD = (x, y, z) => legParts(abs(x), y, z)
const armD = (x, y, z) => armParts(abs(x), y, z)

// ---------- cloth ----------
/** Folds: narrow ridges with round valleys, never a plain wave. */
const fold = (v) => { const s = 0.5 + 0.5 * sin(v); return s * s * (3 - 2 * s) }
const pit = add(R.SHOULDER, [-0.02, -0.075, 0.03])
function jerseyFolds(ax, x, y, z) {
  const u = tu(y, z), n = tn(y, z)
  // Bunched where the body bends: the front and sides of the waist.
  const belly = smooth(0.03, -0.05, n) * smooth(0.02, 0.09, u) * smooth(0.4, 0.26, u)
  // Deepest where the waist folds, fading toward the chest; no two alike.
  let d = belly * 0.0040 * (0.30 + 0.85 * smooth(0.25, 0.09, u)) * (0.58 + 0.42 * sin(u * 43 + x * 15 + 0.6)) * fold(u * 122 + 1.9 * sin(u * 27 + 0.8) + sin(ax * 21 + 1) * 1.3 + sin(x * 9) * 1.5)
  // Fanned out from under the arm, over the back and the chest.
  const px = ax - pit[0], pu = u - tu(pit[1], pit[2]), pn = n - tn(pit[1], pit[2]), r = hypot(pu, pn, px * 0.5), a = atan2(pu, pn)
  d += 0.0042 * exp(-(((r - 0.085) / 0.05) ** 2)) * fold(a * 8 + r * 26) * smooth(0.02, 0.07, ax) * smooth(0.045, 0.09, hypot(pu, pn))
  // Pulled down by what is in the pockets.
  const low = smooth(0.03, 0.09, n) * smooth(0.36, 0.24, u) * smooth(0.19, 0.225, u)
  d += low * 0.0016 * fold(ax * 95 + u * 24)
  return d
}
const SLEEVE = 0.212
const upperSleeve = join([cap(upper.at(0, 0), upper.at(0.26, 0), 0.053, 0.0415), [cap(upper.at(-0.02, 0.0, 0.004), upper.at(0.1, 0.0, 0.012), 0.056, 0.0425), 0.03], [cap(upper.at(0.08, -0.008), upper.at(0.23, 0.002), 0.045, 0.04), 0.02]])
const sleeve = (ax, y, z) => {
  const s = upper.along(ax, y, z)
  const d = smin(armParts(ax, y, z) - 0.0035, upperSleeve(ax, y, z), 0.01) - 0.0022 * fold(s * 120 + ax * 40 + z * 30) * smooth(0.05, 0.1, s) * smooth(0.185, 0.15, s)
  return smax(d, s - SLEEVE, 0.003)
}
const gels = join([[-1, 0, 1].map((i) => ell(T(0.115, 0.103, 0.075 * i), [0.031, 0.056, 0.017], [[1, 0, 0], back, nrm]))].flat().map((e) => [e, 0.004]))
const hem = (x, y, z) => { const n = tn(y, z); return 0.018 + 0.03 * smooth(0.02, -0.1, n) - tu(y, z) }
const collarAxis = norm(sub(R.HEAD, R.NECK)), collarAt = (x, y, z) => (y - R.NECK[1]) * collarAxis[1] + (z - R.NECK[2]) * collarAxis[2]
// It sits a little back, where the neck is.
const collarC = add(R.NECK, [0, R.COLLAR_BACK * -collarAxis[2], R.COLLAR_BACK * collarAxis[1]]), CW = R.COLLAR_W
const collarRound = cap(add(collarC, mul(collarAxis, -0.05)), add(collarC, mul(collarAxis, 0.1)), ...R.COLLAR_R)
/** Its wall: narrower across than it is deep, like the neck in it. */
const collarIn = (x, y, z) => { const u = x / CW, m = (y - collarC[1]) * collarAxis[2] - (z - collarC[2]) * collarAxis[1], h = hypot(u, m); return collarRound(u, y, z) / (h < 1e-6 ? 1 : hypot(u / CW, m) / h) }
const collarTop = (z) => R.COLLAR[0] + R.COLLAR[1] * smooth(-0.05, 0.05, z - R.NECK[2])
const jersey = (x, y, z, whole = false, step = true) => {
  const ax = abs(x)
  let d = smin(torsoParts(ax, y, z), glute(ax, y, z), 0.05) - 0.0062
  d = smin(d, sleeve(ax, y, z), 0.045)
  d = smin(d, gels(x, y, z) , 0.03)
  // The pocket's top edge: a real step in the cloth, with the hem band under it.
  if (step) {
    const u = tu(y, z), n = tn(y, z)
    d -= 0.0034 * smooth(0.022, 0.05, n) * smooth(0.135, 0.118, ax) * smooth(0.192, 0.189, u) * smooth(0.036, 0.04, u)
  }
  d -= jerseyFolds(ax, x, y, z)
  d = smax(d, hem(x, y, z), 0.004)
  // The collar stands up around the neck, open on top: its inside falls away toward the skin.
  const cr = collarIn(x, y, z)
  // Right at its foot the shoulders stay well below its edge, and slope away from it.
  if (cr < 0.03) d = smax(d, (collarAt(x, y, z) - collarTop(z) + 0.0118 + 0.30 * min(max(0, cr), 0.018) - 0.60 * max(0, cr - 0.018)) / 1.14, 0.008)
  if (whole) return smin(d, cr, 0.014)
  const bowl = (collarAt(x, y, z) - R.COLLAR[0] + 0.012 - R.COLLAR[1] * smooth(-0.05, 0.05, z - R.NECK[2]) + 3.2 * max(0, -cr - 0.0066)) / 3.35
  d = smin(d, smax(cr, bowl, 0.0028), 0.014)
  if (cr < 0.01) d = smax(d, min(-cr - 0.0066, bowl), 0.0015)
  return d
}
const LEG_END = 0.322
const shorts = (x, y, z) => {
  const ax = abs(x), s = thigh.along(ax, y, z)
  const crease = 0.0036 * fold(s * 115 + ax * 34) * exp(-(((s - 0.045) / 0.05) ** 2)) * smooth(-0.03, 0.03, (y - R.HIP[1]) * thigh.f[1] + (z - R.HIP[2]) * thigh.f[2])
  // The gripper is a little tighter than the leg above it: the skin swells past its edge.
  const leg = smax(legParts(ax, y, z) - 0.0028 - 0.0012 * smooth(LEG_END - 0.048, LEG_END - 0.051, s) - crease, s - LEG_END, 0.0025)
  const hips = smax(pelvis(ax, y, z) - 0.001, tu(y, z) - 0.09, 0.01)
  return smin(hips, leg, 0.035)
}
const SOCK = 0.262
const sock = (x, y, z) => {
  const ax = abs(x), s = shin.along(ax, y, z)
  return smax(smax(smin(legParts(ax, y, z), footIn(ax, y, z), 0.03) - 0.0024 - 0.0008 * smooth(SOCK + 0.026, SOCK + 0.024, s), SOCK - s, 0.002), R.ANKLE[1] - 0.05 - y, 0.004)
}
const skinBody = (x, y, z) => {
  const ax = abs(x)
  const leg = smax(smax(legParts(ax, y, z), LEG_END - 0.03 - thigh.along(ax, y, z), 0.004), shin.along(ax, y, z) - SOCK - 0.03, 0.004)
  const arm = smax(smax(armParts(ax, y, z), SLEEVE - 0.03 - upper.along(ax, y, z), 0.004), fore.along(ax, y, z) - 0.25, 0.004)
  return min(leg, arm)
}

// ---------- feet, in the ankle's own axes ----------
const tip = R.REST_TIP
const fromFoot = ([x, y, z]) => [x + R.ANKLE[0], y * cos(tip) + z * sin(tip) + R.ANKLE[1], -y * sin(tip) + z * cos(tip) + R.ANKLE[2]]
const toFoot = (x, y, z) => { const b = y - R.ANKLE[1], c = z - R.ANKLE[2]; return [x - R.ANKLE[0], b * cos(tip) - c * sin(tip), b * sin(tip) + c * cos(tip)] }
const lastShape = join([
  ell([0, -0.052, 0.04], [0.031, 0.043, 0.036]),
  [cap([0, -0.05, 0.02], [0.001, -0.06, -0.05], 0.034, 0.031), 0.03],
  [cap([0, -0.012, 0.004], [0.002, -0.056, -0.085], 0.034, 0.027), 0.03],
  [cap([-0.012, -0.072, -0.105], [0.018, -0.074, -0.095], 0.028, 0.025), 0.03],
  [cap([-0.008, -0.076, -0.14], [0.012, -0.078, -0.135], 0.0235, 0.02), 0.03],
  [ell([-0.003, -0.078, -0.158], [0.03, 0.019, 0.03]), 0.02],
])
const SOLE_Y = -0.0885
function footIn(ax, y, z) { const p = toFoot(ax, y, z); return lastShape(...p) + 0.004 }
const shoeL = (x, y, z) => {
  const top = 0.004 + 0.02 * smooth(0.02, 0.07, z) + 0.004 * smooth(-0.03, -0.05, z)
  let d = smax(lastShape(x, y, z) - 0.0022, y - top, 0.004)
  // The opening for the ankle, the overlap down the middle, the strap.
  d = smax(d, -cap([0, 0.05, 0.006], [0, -0.03, 0.004], 0.032, 0.027)(x, y, z), 0.004)
  const mid = x - 0.004 - 0.1 * (z + 0.05)
  d += 0.0016 * smooth(0.0022, 0.0004, abs(mid - 0.006)) * smooth(-0.03, -0.045, z) * smooth(-0.125, -0.11, z) * smooth(-0.07, -0.055, y)
  return smax(d, SOLE_Y - y, 0.003)
}
const soleL = (x, y, z) => smax(smax(lastShape(x, y, z) - 0.0032, y - SOLE_Y - 0.004 - 0.006 * smooth(0.0, 0.05, z) - 0.004 * smooth(-0.12, -0.17, z), 0.002), SOLE_Y - 0.0065 - y - 0.006 * smooth(-0.01, 0.02, z) * smooth(0.02, -0.01, z - 0.0), 0.002)
const dials = join([[-0.052, -0.022], [-0.088, -0.046]].map(([z, y]) => {
  const c = [0.0, y, z], n = norm([0.62, 0.78, -0.05]), o = add(c, mul(n, 0.03 - (z < -0.07 ? 0.0 : -0.001)))
  const e1 = norm(cross(n, [0, 0, 1]))
  return ell(add(o, mul(n, 0.003)), [0.0108, 0.0062, 0.0108], [e1, n, cross(e1, n)])
}), 0.0001)

// ---------- hands, on the hoods ----------
/** Each finger from its knuckle to its tip, index first. */
const DIGITS = [
  [[0.2205, 0.988, -0.643], [0.2285, 0.962, -0.667], [0.2255, 0.936, -0.677], [0.216, 0.921, -0.673]],
  [[0.227, 0.982, -0.627], [0.2355, 0.953, -0.647], [0.231, 0.927, -0.652], [0.219, 0.914, -0.648]],
  [[0.23, 0.977, -0.611], [0.236, 0.947, -0.624], [0.229, 0.925, -0.624], [0.215, 0.917, -0.621]],
  [[0.2285, 0.975, -0.596], [0.2325, 0.948, -0.603], [0.225, 0.93, -0.602], [0.2125, 0.923, -0.6]],
]
const THUMB = [[0.1945, 0.985, -0.61], [0.186, 0.966, -0.634], [0.1905, 0.949, -0.655]]
/** Across the knuckles, and out of the back of the hand. */
const ACROSS = norm(sub(DIGITS[3][0], DIGITS[0][0])), BACK = norm(cross(ACROSS, sub(DIGITS[1][0], R.WRIST)))
const going = (pts, i) => norm(sub(pts[i + 1], pts[i])), outOf = (d) => norm(cross(ACROSS, d))
const palmParts = join([
  cap([0.2065, 1.012, -0.563], [0.209, 1.004, -0.585], 0.0186, 0.0208),
  [cap([0.209, 1.004, -0.585], [0.2105, 0.988, -0.64], 0.0215, 0.0158), 0.02],
  [cap([0.213, 1.0, -0.583], [0.2265, 0.979, -0.602], 0.0208, 0.0140), 0.02],
  [cap([0.2, 0.998, -0.588], [0.1925, 0.982, -0.615], 0.0172, 0.0130), 0.018],
])
// The knuckles stand up from the back of the hand, and the cords that lift the fingers run to them from the wrist.
const knuckles = DIGITS.map((d, i) => ball(add(d[0], mul(BACK, [0.0034, 0.0046, 0.0040, 0.0030][i])), [0.0088, 0.0092, 0.0086, 0.0076][i]))
const cords = DIGITS.map((d, i) => cap(add(add(R.WRIST, mul(BACK, 0.0190)), mul(ACROSS, -0.006 + 0.0042 * i)), add(d[0], mul(BACK, [0.0098, 0.0112, 0.0102, 0.0082][i])), 0.0016, 0.0030))
const valleys = [0, 1, 2].map((i) => cap(add(DIGITS[i][0], mul(BACK, 0.0010)), add(DIGITS[i + 1][0], mul(BACK, 0.0010)), 0.0088, 0.0084))
const handParts = (x, y, z) => { let d = palmParts(x, y, z); if (d > 0.03) return d; for (const k of valleys) d = smin(d, k(x, y, z), 0.010); for (const k of cords) d = smin(d, k(x, y, z), 0.010); for (const k of knuckles) d = smin(d, k(x, y, z), 0.009); return d }
/** Fingers are widest at their joints. */
const digit = (p, r) => join([cap(p[0], p[1], r, r * 0.955), [ball(p[1], r * 0.93), 0.003], [cap(p[1], p[2], r * 0.945, r * 0.885), 0.003], ...(p[3] ? [[ball(p[2], r * 0.865), 0.003], [cap(p[2], p[3], r * 0.88, r * 0.80), 0.003]] : [])], 0.003)
const fingers = [digit(DIGITS[0], 0.0097), digit(DIGITS[1], 0.0100), digit(DIGITS[2], 0.0095), digit(DIGITS[3], 0.0085), digit(THUMB, 0.0112)]
const CHAINS = DIGITS
/** How far past the knuckle and the next joint a point is, 0 to 1 each. */
function bent(p) {
  let best = 1, k = [0, 0]
  CHAINS.forEach(([a, b, c], i) => {
    const d = fingers[i](...p)
    if (d > best) return
    best = d
    k = [smooth(-0.004, 0.009, dot(sub(p, a), norm(sub(b, a)))), smooth(-0.005, 0.005, dot(sub(p, b), norm(add(norm(sub(b, a)), norm(sub(c, b))))))]
  })
  const thumb = fingers[4](...p)
  return best > 0.012 || thumb < best ? [0, 0] : k
}
/** The thumb: 0 to 1 past its root, and past its joint. */
function thumbed(p) {
  const d = fingers[4](...p)
  if (d > 0.009 || Math.min(...fingers.slice(0, 4).map((f) => f(...p))) < d) return [0, 0]
  const [a, b, c] = THUMB
  return [smooth(-0.012, 0.008, dot(sub(p, a), norm(sub(b, a)))), smooth(-0.005, 0.005, dot(sub(p, b), norm(add(norm(sub(b, a)), norm(sub(c, b))))))]
}
const fingersD = (x, y, z) => { let d = 1; for (const f of fingers) d = smin(d, f(x, y, z), 0.0028); return d }
/** The bare hand, all of it. At the wrist it comes out of the arm without a step. */
const bareHand = (x, y, z) => {
  const ax = abs(x), s = fore.along(ax, y, z), arm = armParts(ax, y, z)
  const d = smin(arm, smin(handParts(ax, y, z), fingersD(ax, y, z), 0.007), 0.011)
  return smax(lerp(arm + 0.0005, d, smooth(0.222, 0.243, s)), 0.218 - s, 0.002)
}
/** What is drawn on the hand. First number: near a joint, where skin creases. Second: the nails, one half at their edge. */
const handMarks = (x, y, z) => {
  const p = [abs(x), y, z]; let best = 1, k = 0
  fingers.forEach((f, i) => { const d = f(...p); if (d < best) { best = d; k = i } })
  if (best > 0.004) return [k < 4 ? 0.42 * exp(-((hypot(...sub(p, add(DIGITS[k][0], mul(BACK, 0.010)))) / 0.011) ** 2)) : 0, 0]
  const q = k < 4 ? DIGITS[k] : THUMB; let j = 0.42 * exp(-((hypot(...sub(p, add(q[0], mul(BACK, 0.010)))) / 0.011) ** 2))
  for (let i = 1; i < q.length - 1; i++) { const m = norm(add(going(q, i - 1), going(q, i))), o = k < 4 ? outOf(m) : norm(sub([-0.92, 0.38, 0], mul(m, dot([-0.92, 0.38, 0], m)))), v = sub(p, q[i]); j = max(j, (1 - abs(dot(v, m)) / 0.0075) * lerp(0.42, 1, smooth(0.001, 0.005, dot(v, o)))) }
  const e = q.length - 2, dir = going(q, e), L = hypot(...sub(q[e + 1], q[e])), up = k < 4 ? outOf(dir) : norm(sub([-0.92, 0.38, 0], mul(dir, dot([-0.92, 0.38, 0], dir)))), side = norm(cross(dir, up)), r = [0.0097, 0.0100, 0.0095, 0.0085, 0.0112][k] * 0.77
  const v = sub(p, q[e]), a = dot(v, dir) - (k < 4 ? L * 0.80 : L * 0.86), b = dot(v, side), h = dot(v, up)
  const la = k < 4 ? 0.0062 : 0.0074, lb = r * 0.80, c = lb * 0.62, qx = abs(a) - la + c, qy = abs(b) - lb + c, sd = hypot(max(qx, 0), max(qy, 0)) + Math.min(max(qx, qy), 0) - c
  return [j, clamp(0.5 - sd / 0.006, 0, 1) * smooth(0.0002, 0.0028, h)]
}
// Short-finger gloves: every finger ends in its own hem, square to the finger.
const HEMS = [...DIGITS.map((d) => ({ at: add(d[0], mul(sub(d[1], d[0]), 0.80)), dir: going(d, 0) })), { at: add(THUMB[0], mul(sub(THUMB[1], THUMB[0]), 0.90)), dir: going(THUMB, 0) }]
const hemOf = (i, x, y, z) => (x - HEMS[i].at[0]) * HEMS[i].dir[0] + (y - HEMS[i].at[1]) * HEMS[i].dir[1] + (z - HEMS[i].at[2]) * HEMS[i].dir[2]
const gloveFingers = (ax, y, z) => { let d = 1; for (let i = 0; i < 5; i++) { const f = fingers[i](ax, y, z); if (f > 0.03) { d = min(d, f); continue } const h = hemOf(i, ax, y, z); d = smin(d, smax(f - 0.0014 - 0.0006 * smooth(-0.0068, -0.0056, h), h, 0.0013), 0.0012) } return d }
const CUFF = 0.2265
const glove = (x, y, z) => {
  const ax = abs(x), s = fore.along(ax, y, z), palm = handParts(ax, y, z)
  let d = smin(palm - 0.0015, gloveFingers(ax, y, z), 0.006)
  // Padding over the back of the hand, and the cuff: snug, with a rolled edge.
  d -= 0.0008 * fold((z + 0.6) * 260) * smooth(0.99, 1.0, y) * smooth(-0.575, -0.59, z) * smooth(-0.64, -0.625, z)
  d = smin(d, smin(armParts(ax, y, z), palm, 0.011) - 0.0015 - 0.0008 * smooth(CUFF + 0.0062, CUFF + 0.0048, s), 0.004)
  return smax(d, CUFF - s, 0.0016)
}
const fingerSkin = (x, y, z) => { const ax = abs(x); let d = 1; for (let i = 0; i < 5; i++) d = smin(d, smax(fingers[i](ax, y, z), -hemOf(i, ax, y, z) - 0.006, 0.002), 0.0012); return d }
/** Hems and cuff, for their stitches: 1 at the edge, 0 a centimeter in. */
const gloveMarks = (x, y, z) => { const ax = abs(x); let best = 1, k = 0; fingers.forEach((f, i) => { const d = f(ax, y, z); if (d < best) { best = d; k = i } }); const h = hemOf(k, ax, y, z); return [best < 0.0042 ? clamp(1 + h / 0.012, 0, 1) : 0, 0] }

// ---------- which bone moves what ----------
const thighDir = thigh.s, bisect = (a, b) => norm(add(a, b)), kneeN = bisect(thigh.s, shin.s), elbowN = bisect(upper.s, fore.s)
const off = (p, a, n) => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1] + (p[2] - a[2]) * n[2]
const thighCap = cap(R.HIP, R.KNEE, 0.1, 0.05), armCap = cap(R.SHOULDER, R.ELBOW, 0.06, 0.04)
const L = R.LEAD
const HEADS = K.toHead
function weights(kind, x, y, z) {
  const ax = abs(x), p = [ax, y, z], side = x >= 0 ? 0 : 6, W = new Map(), put = (b, w) => w > 0.004 && W.set(b, (W.get(b) ?? 0) + w)
  const trunk = (k) => { const c = smooth(0.06, 0.4, tu(y, z)); put(L.pelvis, k * (1 - c)); put(L.chest, k * c) }
  if (kind === 'head') put(L.head, 1)
  else if (kind === 'neck') {
    // The neck bends above the collar: over a hand's width in front, quickly at the nape, where the skull sits close to it.
    const s = collarAt(x, y, z), k = smooth(-0.055, 0.02, (y - R.NECK[1]) * collarAxis[2] - (z - R.NECK[2]) * collarAxis[1])
    const h = smooth(0.010, 0.068 + 0.024 * k, s); put(L.head, h); put(L.chest, 1 - h)
  }
  else if (kind === 'foot') put(L.foot + side, 1)
  else if (kind === 'hand') { const h = smooth(-0.03, 0.01, fore.along(ax, y, z) - R.FOREARM); const [k, j] = h > 0.99 ? bent(p) : [0, 0], [u, v] = h > 0.99 && k < 0.004 ? thumbed(p) : [0, 0], n = side ? 2 : 0; put(L.hand + side, h * (1 - k - u)); put(L.curl + n, h * k * (1 - j)); put(L.tips + n, h * k * j); put(L.thumb + n, h * u * (1 - v)); put(L.thumb2 + n, h * u * v); put(L.fore + side, 1 - h) }
  else if (kind === 'jersey') {
    const q = smooth(-0.035, 0.085, off(p, R.SHOULDER, upper.s)) * smooth(0.055, 0.0, armCap(ax, y, z))
    const e = smooth(-0.045, 0.045, off(p, R.ELBOW, elbowN)) * (q > 0.9 ? 1 : 0)
    put(L.upper + side, q * (1 - e)); put(L.fore + side, q * e); trunk(1 - q)
  } else if (kind === 'arm' || (kind === 'skin' && armCap(ax, y, z) < 0.2 && y > 0.98 && z < -0.25 && ax > 0.14 && off(p, R.ELBOW, [0, 0, 0]) === 0 && armD(x, y, z) < 0.01)) {
    const e = smooth(-0.034, 0.034, off(p, R.ELBOW, elbowN) + 0.02 * smooth(0.004, 0.028, off(p, R.ELBOW, TIP))), h = smooth(-0.03, 0.01, fore.along(ax, y, z) - R.FOREARM)
    put(L.upper + side, 1 - e); put(L.fore + side, e * (1 - h)); put(L.hand + side, e * h)
  } else {
    // Legs: shorts, skin and socks.
    const q = kind === 'shorts' ? smooth(-0.05, 0.09, off(p, R.HIP, thighDir)) * smooth(0.05, 0.0, thighCap(ax, y, z)) : 1
    const k = smooth(-0.05, 0.05, off(p, R.KNEE, kneeN)) * q
    const f = kind === 'sock' ? smooth(0.05, -0.02, y - R.ANKLE[1] - (z - R.ANKLE[2]) * 0.3) : 0
    if (kind === 'shorts') trunk(1 - q)
    put(L.thigh + side, q - k); put(L.shin + side, k * (1 - f)); put(L.foot + side, k * f)
  }
  const list = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = list.reduce((a, b) => a + b[1], 0)
  let left = 255
  const J = [0, 0, 0, 0], K = [0, 0, 0, 0]
  list.forEach(([b, w], i) => { J[i] = b; K[i] = i === list.length - 1 ? left : Math.min(left, Math.round((w / sum) * 255)); left -= K[i] })
  return [J, K]
}

/** The standing part of the collar. Profile points: how far outside the wall, how far below the top. Its lining stays in front of the shirt all the way down to the neck, or the shirt would show through in rags. */
function collarRing(cell) {
  const f = norm([0, collarAxis[2], -collarAxis[1]]), W = 0.0024, mid = -0.0021, round = cell > 1.4 ? 2 : 4
  const prof = [[0.0003, 0.0235], [0.0003, 0.0165], [0.0003, 0.0095], ...Array.from({ length: round + 1 }, (_, i) => { const a = (i / round) * PI; return [mid + cos(a) * W, W - sin(a) * W, cos(a), sin(a)] }), [-0.0050, 0.0050, -1, 0.3], [-0.0085, 0.0092, -1, 0.6], [-0.0100, 0.0140, -1, 0.42], [-0.0122, 0.0210, -1, 0.36], [-0.0152, 0.0300, -1, 0.36], [-0.0215, 0.0500, -1, 0.36], [-0.0246, 0.0600, -1, 0.36]]
  const n = round > 2 ? 76 : cell > 2.4 ? 24 : 40, m = prof.length, P = [], N = [], I = []
  for (let j = 0; j < n; j++) {
    const a = (j / n) * PI * 2, rim = add([sin(a) * CW, 0, 0], mul(f, cos(a))), out = norm(add([sin(a) / CW, 0, 0], mul(f, cos(a))))
    // The back stands higher than the front.
    let top = 0.036; for (let k = 0; k < 4; k++) { const z = collarC[2] + collarAxis[2] * top + rim[2] * 0.0635; top = R.COLLAR[0] + R.COLLAR[1] * smooth(-0.05, 0.05, z - R.NECK[2]) }
    for (const [c, below, u = c > mid ? 1 : -1, v = 0] of prof) {
      const s = top - below, r = lerp(R.COLLAR_R[0], R.COLLAR_R[1], (s + 0.05) / 0.15)
      let p = add(add(add(collarC, mul(collarAxis, s)), mul(rim, r)), mul(out, c)), m = norm(add(mul(out, u), mul(collarAxis, v + 0.05 * u)))
      // Its foot lies on the shirt, whatever shape the shirt has there.
      if (c > 0 && below > 0.009) for (let k = 0; k < 6; k++) { const h = 6e-4, w = (x, y, z) => jersey(x, y, z, true), [x, y, z] = p; m = norm([w(x + h, y, z) - w(x - h, y, z), w(x, y + h, z) - w(x, y - h, z), w(x, y, z + h) - w(x, y, z - h)]); p = sub(p, mul(m, w(...p) - 0.00025)) }
      P.push(...p); N.push(...m)
    }
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i, b = ((j + 1) % n) * m + i; I.push(a, b, a + 1, a + 1, b, b + 1) }
  // Triangles face the way their corners do.
  const at = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], no = (v) => [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]], [a, b, c] = I
  if (dot(cross(sub(at(b), at(a)), sub(at(c), at(a))), no(a)) < 0) for (let t = 0; t < I.length; t += 3) { const q = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = q }
  return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) }
}

export function person(cell = 1, log = () => {}) {
  const { headL, toHead, fromHead, helmetL, linerL, lips, ear, mouth, EYE, EYE_R, straps, glasses } = K, ball = (c, r) => cap(c, add(c, [0, 1e-5, 0]), r)
  const out = []
  /** Everything that can shade everything else. */
  const headW = (x, y, z) => headL(...toHead(x, y, z)), helmW = (x, y, z) => min(helmetL(...toHead(x, y, z)), linerL(...toHead(x, y, z)))
  const shoeW = (x, y, z) => shoeL(...toFoot(abs(x), y, z))
  const scene = (shirt) => (x, y, z) => {
    let d = min(shirt(x, y, z), shorts(x, y, z))
    if (y < 1.0) d = min(d, legD(x, y, z), shoeW(x, y, z))
    if (y > 0.88 && z < -0.12) d = min(d, armD(x, y, z), glove(x, y, z))
    if (y > 1.35) d = min(d, headW(x, y, z), helmW(x, y, z))
    return d
  }
  const all = scene(jersey)
  const allBare = (x, y, z) => {
    let d = min(jersey(x, y, z), shorts(x, y, z))
    if (y < 1.0) d = min(d, legD(x, y, z))
    if (y > 0.88 && z < -0.12) d = min(d, armD(x, y, z), bareHand(x, y, z))
    return y > 1.35 ? min(d, headW(x, y, z), helmW(x, y, z)) : d
  }
  const finish = (name, g, part, kind, tint, scene = all, far) => {
    const n = g.P.length / 3, Tt = new Uint8Array(n * 4), J = new Uint8Array(n * 4), W = new Uint8Array(n * 4)
    if (name === 'head') log('tidy', tidy(g.I, g.N, 3, { dirs: true }), tidy(g.I, g.N, 3, { dirs: true }))
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]], [a, b, c] = [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]]
      const o = (scene ? open(scene, x, y, z, a, b, c, far) : 1) * (name === 'head' ? lerp(0.3, 1, crease(headW, x, y, z, a, b, c)) : 1), t = tint ? tint(x, y, z) : [0, 0], q = typeof part === 'function' ? part(x, y, z) : part
      Tt.set([q, Math.round(o * 255), Math.round(clamp(t[0], 0, 1) * 255), Math.round(clamp(t[1], 0, 1) * 255)], i * 4)
      const [j, w] = weights(kind, x, y, z)
      J.set(j, i * 4); W.set(w, i * 4)
    }
    if (name === 'head') { log('tidy', tidy(g.I, Tt, 4, { least: 9, far: 3, from: 1, to: 3 })); even(g.I, Tt, 4, 1, 2) }
    out.push({ name, P: g.P, N: g.N, I: g.I, T: Tt, J, W, part })
    log(name, n, g.I.length / 3)
  }
  const both = (g) => [g, moved(g, ([x, y, z]) => [-x, y, z])]
  const c = (mm) => (mm / 1000) * cell

  // From the road the step at the pockets is too small to keep: the few points left of it would tilt a hand's width of cloth. So there it is drawn, not cut.
  const flat = (x, y, z) => jersey(x, y, z, false, false), shirt = (f) => mesh(f, [-0.36, 0.93, -0.5], [0.36, 1.58, 0.32], c(4.2))
  finish('jersey', shirt(flat), PART.jersey, 'jersey', null, scene(flat))
  const far = out.pop()
  finish('jersey', shirt(jersey), PART.jersey, 'jersey')
  out[out.length - 1].far = far
  // The collar's edge is thinner than the grid, so it is its own ring: up the outside, over the rolled edge, down the inside.
  finish('collar', collarRing(cell), PART.jersey, 'jersey')
  finish('shorts', mesh(shorts, [-0.26, 0.7, -0.34], [0.26, 1.24, 0.34], c(4.2)), PART.shorts, 'shorts')
  const limbs = [
    ['legs', [0.03, 0.42, -0.42], [0.22, 1.0, 0.06], 3.2, 'leg', (x, y, z) => { const s = thigh.along(x, y, z); return smax(smax(legParts(x, y, z) + 0.0034 * smooth(LEG_END + 0.002, LEG_END - 0.007, s), LEG_END - 0.03 - s, 0.004), shin.along(x, y, z) - SOCK - 0.03, 0.004) }],
    ['arms', [0.13, 0.94, -0.62], [0.36, 1.4, -0.12], 2.6, 'arm', (x, y, z) => { const s = upper.along(x, y, z); return smax(smax(armParts(x, y, z) + 0.0024 * smooth(SLEEVE + 0.002, SLEEVE - 0.007, s), SLEEVE - 0.03 - s, 0.004), fore.along(x, y, z) - 0.25, 0.004) }],
  ]
  // Knees, elbows and knuckles are a little redder than the rest.
  const warm = (x, y, z) => [exp(-((hypot(abs(x) - R.KNEE[0], y - R.KNEE[1], z - R.KNEE[2]) / 0.06) ** 2)) * 0.8 + exp(-((hypot(...sub([abs(x), y, z], add(R.ELBOW, mul(TIP, 0.03)))) / 0.026) ** 2)) * 0.8, 0]
  for (const [n, lo, hi, mm, kind, f] of limbs) for (const g of both(mesh(f, lo, hi, c(mm)))) finish(n, g, PART.skin, kind, warm, n === 'arms' ? allBare : all)
  for (const g of both(mesh(sock, [0.05, 0.3, -0.2], [0.18, 0.62, 0.02], c(3)))) finish('sock', g, PART.sock, 'sock')
  const foot = [[shoeL, PART.shoe, 2.4], [soleL, PART.sole, 2.6], [dials, PART.metal, 1.8]]
  for (const [f, part, mm] of foot) for (const g of both(moved(mesh(f, [-0.06, -0.11, -0.21], [0.07, 0.06, 0.1], c(mm)), fromFoot))) finish('shoe', g, part, 'foot')
  // With gloves: the glove and the ends of the fingers. Without: the whole hand. The page draws one or the other.
  for (const g of both(mesh(glove, [0.16, 0.9, -0.7], [0.26, 1.06, -0.5], c(1.5)))) finish('glove', g, PART.glove, 'hand', gloveMarks)
  for (const g of both(mesh(fingerSkin, [0.17, 0.9, -0.7], [0.255, 0.99, -0.575], c(1.5)))) finish('fingers', g, PART.fingers, 'hand', handMarks)
  for (const g of both(mesh(bareHand, [0.16, 0.9, -0.7], [0.26, 1.07, -0.49], c(1.5)))) finish('bare', g, PART.bare, 'hand', handMarks, allBare)

  const hs = (x, y, z) => min(headL(x, y, z), helmetL(x, y, z), linerL(x, y, z))
  const headScene = (x, y, z) => { const l = toHead(x, y, z); return min(hs(...l), jersey(x, y, z)) }, bare = (x, y, z) => headL(...toHead(x, y, z))
  // First number: how red. Second: inside the mouth.
  const face = (x, y, z) => {
    const [a, b, d] = toHead(x, y, z), ax = abs(a)
    const lip = smooth(0.0275, 0.021, ax) * smooth(0.0004, -0.0004, lips(ax, b)) * smooth(-0.068, -0.074, d)
    const cheek = exp(-(((ax - 0.043) / 0.02) ** 2) - ((b + 0.02) / 0.016) ** 2) * 0.22, nose = exp(-((ax / 0.014) ** 2) - ((b + 0.027) / 0.013) ** 2) * smooth(-0.09, -0.105, d) * 0.5
    return [max(lip * 0.8, cheek, nose, ear(ax, b, d) < 0.002 ? 0.45 : 0), smooth(0.0016, 0.0004, mouth(ax, b, d)) * smooth(-0.0975, -0.0935, d)]
  }
  const near = [0.0007, [[-0.052, 0.052], [0.062, 0.081], [-0.081, -0.062]], [-0.075, 0.029], [[-0.125, -0.06], [0.000, 0.048]]]
  finish('head', moved(mesh(headL, [-0.095, -0.235, -0.13], [0.095, 0.14, 0.24], c(1.7), near, 1, (x, y, z) => lerp(0.35, 1.25, smooth(0.056, 0.062, abs(x)) * smooth(0.012, 0.004, ear(abs(x), y, z))), (x, y, z) => abs(x) > 0.052 && ear(abs(x), y, z) < 0.004), fromHead), PART.skin, 'neck', face, bare, 0.13)
  for (const s of [-1, 1]) finish('eye', moved(mesh((x, y, z) => K.eyeball(s * x, y, z), [EYE[0] * s - 0.0205, EYE[1] - 0.0135, EYE[2] - 0.0165], [EYE[0] * s + 0.0205, EYE[1] + 0.0135, EYE[2] + 0.012], c(1.5)), fromHead), PART.eye, 'head', null, bare, 0.05)
  finish('teeth', moved(mesh(K.teeth, [-0.02, -0.066, -0.092], [0.02, -0.048, -0.062], c(1.6)), fromHead), PART.teeth, 'head', null, null)

  // What the rider can put on or grow. Each is its own piece on the head.
  const extra = {}, H_ = (k, name, f, lo, hi, mm, part, tint = null, scene = (x, y, z) => { const l = toHead(x, y, z); return min(headL(...l), f(...l)) }, far = 0.05) => { const n = out.length; finish(name, moved(mesh(f, lo, hi, c(mm), undefined, 2.4), fromHead), part, 'head', tint, scene, far); (extra[k] ??= []).push(...out.splice(n)); if (/hair|beard/.test(name)) { finish(name, moved(mesh(f, lo, hi, c(k === 'tail' ? 4 : /moustache|goatee/.test(k) ? 2.6 : 5), undefined, 2.4), fromHead), part, 'head', tint, scene, far); extra[k][extra[k].length - 1].far = out.splice(n)[0] } }
  const withG = (k, name, g, part) => { const n = out.length; finish(name, moved(g, fromHead), part, 'head', null, null); (extra[k] ??= []).push(...out.splice(n)) }
  H_('road', 'helmet', helmetL, [-0.11, -0.05, -0.14], [0.11, 0.18, 0.19], 1.6, PART.shell, () => [0, 0], headScene)
  H_('road', 'liner', linerL, [-0.1, -0.05, -0.12], [0.1, 0.16, 0.15], 4, PART.liner, null, headScene)
  const aeroS = (x, y, z) => { const l = toHead(x, y, z); return min(headL(...l), K.aeroL(...l), K.aeroLiner(...l), jersey(x, y, z)) }
  H_('aero', 'helmet', K.aeroL, [-0.11, -0.06, -0.14], [0.11, 0.18, 0.2], 1.7, PART.shell, () => [0, 1], aeroS)
  H_('aero', 'liner', K.aeroLiner, [-0.1, -0.06, -0.12], [0.1, 0.16, 0.15], 4, PART.liner, null, aeroS)
  for (const k of ['road', 'aero']) for (const g of straps()) withG(k, 'strap', g, PART.strap)
  const capS = (x, y, z) => { const l = toHead(x, y, z); return min(headL(...l), K.capL(...l), K.brimL(...l)) }
  H_('cap', 'cap', K.capL, [-0.1, 0.0, -0.11], [0.1, 0.15, 0.14], 1.9, PART.cloth, null, capS)
  H_('cap', 'brim', K.brimL, [-0.07, -0.02, -0.145], [0.07, 0.055, -0.06], 1.5, PART.cloth, () => [1, 0], capS)
  const { lens, frame } = glasses()
  withG('shield', 'lens', lens, PART.lens)
  for (const g of frame) withG('shield', 'frame', g, PART.rimless)
  out.extra = extra
  return out
}
export const FRAMES = { thigh, shin, upper, fore, back, nrm, H, LEN, LEG_END, SOCK, SLEEVE }

