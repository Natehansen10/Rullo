// The head: a face with real proportions, hair, beards, and what goes on top. Its own axes, meters.
import * as R from '../../src/world/figure/rig.ts'
import { cap, ell, join, smin, smax, smooth, clamp, lerp, sweep, fixed } from './sdf.mjs'
const { add, sub, mul, dot, cross, norm } = R
const { abs, max, min, hypot, sin, cos, exp, PI, atan2 } = Math
const ball = (c, r) => cap(c, add(c, [0, 1e-5, 0]), r)
// ---------- the head, in its own axes ----------
const ht = R.HEAD_TILT
export const { fromHead } = R
export const toHead = (x, y, z) => { const b = y - R.HEAD[1], c = z - R.HEAD[2]; return [x, b * cos(ht) + c * sin(ht), -b * sin(ht) + c * cos(ht)] }
const E = (c, r, k) => [ell(c, r), k]
const NB = toHead(...add(R.NECK, [0, -0.045, 0.045]))
const THROAT = [0, -0.04, 0.03], down = norm(sub(NB, THROAT)), ahead = norm([0, down[2], -down[1]].map((v) => v * (down[1] < 0 ? -1 : 1)))
/** A smooth curve through measured points. */
const curve = (pts) => {
  const n = pts.length, X = pts.map((p) => p[0]), Y = pts.map((p) => p[1]), m = new Array(n).fill(0), c = new Array(n).fill(0), d = new Array(n).fill(0)
  for (let i = 1; i < n - 1; i++) { const h0 = X[i] - X[i - 1], h1 = X[i + 1] - X[i], g = 2 * (h0 + h1) - h0 * c[i - 1]; c[i] = h1 / g; d[i] = (6 * ((Y[i + 1] - Y[i]) / h1 - (Y[i] - Y[i - 1]) / h0) - h0 * d[i - 1]) / g }
  for (let i = n - 2; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1]
  // Read from a table: this runs millions of times.
  const N = 512, lo = X[0], hi = X[n - 1], T = new Float64Array(N + 2)
  for (let q = 0; q <= N + 1; q++) { const x = min(hi, lo + ((hi - lo) * q) / N); let i = 0; while (i < n - 2 && x > X[i + 1]) i++; const h = X[i + 1] - X[i], A = (X[i + 1] - x) / h, B = 1 - A; T[q] = A * Y[i] + B * Y[i + 1] + ((A ** 3 - A) * m[i] + (B ** 3 - B) * m[i + 1]) * h * h / 6 }
  return (x) => { const q = clamp((x - lo) / (hi - lo), 0, 1) * N, i = Math.floor(q), f = q - i; return T[i] * (1 - f) + T[i + 1] * f }
}
/**
 * The head is one form, not parts stuck together: at every height, how far forward, how far back, how wide and how square.
 * A small, even skull behind a strong face: the forehead leans, the brow stands forward, the sides are close to straight.
 */
const MID = 0.015, TOP = 0.0416, RISE = 0.0746
const front = curve([[-0.125, -0.0664], [-0.106, -0.0775], [-0.092, -0.0874], [-0.085, -0.0877], [-0.0785, -0.0879], [-0.0725, -0.0879], [-0.067, -0.0891], [-0.0555, -0.0940], [-0.0475, -0.0975], [-0.038, -0.0950], [-0.02, -0.0929], [0, -0.0931], [0.0145, -0.0955], [0.0272, -0.0989], [0.036, -0.0998], [0.045, -0.0999], [0.06, -0.0996], [0.085, -0.0994], [0.13, -0.0992]])
const rear = curve([[-0.125, 0.0355], [-0.06, 0.0579], [-0.035, 0.0746], [-0.01, 0.0950], [0.015, 0.1040], [0.045, 0.1015], [0.08, 0.0997], [0.13, 0.1015]])
const wide = curve([[-0.125, 0.0332], [-0.106, 0.0398], [-0.092, 0.0481], [-0.078, 0.0541], [-0.06, 0.0586], [-0.04, 0.0615], [-0.02, 0.0632], [-0.006, 0.0647], [0.012, 0.0673], [0.03, 0.0683], [0.047, 0.0692], [0.065, 0.0712], [0.09, 0.0738], [0.13, 0.0745]])
const square = curve([[-0.125, 2.26], [-0.1, 2.36], [-0.085, 2.24], [-0.06, 2.17], [-0.035, 2.30], [-0.012, 2.39], [0.01, 2.48], [0.035, 2.48], [0.06, 2.27], [0.09, 2.09], [0.13, 1.98]]), round_ = curve([[-0.125, 2.03], [-0.06, 1.79], [-0.012, 1.83], [0.035, 1.86], [0.08, 1.86], [0.13, 2.05]])
const under = (z) => smin(smax(-0.071 + (z + 0.004) * 0.5, -0.071 + (z + 0.004) * 1.7, 0.016), -0.04 - 0.05 * smooth(0.02, 0.06, z), 0.012)
const g2 = (x, y, a, b) => exp(-(x * x) / (a * a) - (y * y) / (b * b))
const form = (ax, y, z) => {
  const bk = smooth(-0.02, 0.05, z), p = lerp(square(y), round_(y), bk), w = wide(y), q = z - MID, D = q < 0 ? MID - front(y) : rear(y) - MID, u = ax / w, v = abs(q) / D, k = max(0, (y - TOP) / RISE)
  const r = (u ** p + v ** p + k ** p) ** (1 / p)
  const e = p - 1, s = r ** -e
  let d = r < 0.3 ? -0.05 : (r - 1) / hypot((u ** e / w) * s, (v ** e / D) * s, (k ** e / RISE) * s)
  // The underside of the jaw: up from the chin to its corner below the ear.
  d = smax(d, (under(z) - y) * 0.86, 0.016)
  if (z < 0.01 && d < 0.03) {
    // Soft forms, a millimeter or three: brow, eye hollows, cheekbone, the flat under it, the corner of the jaw, the chin.
    d -= 0.0032 * exp(-(((y - 0.0258 + 6 * (ax - 0.026) ** 2) / 0.0080) ** 2)) * smooth(0.058, 0.04, ax) * smooth(-0.003, 0.014, ax)
    d += 0.0104 * g2(ax - 0.0310, y - 0.0085, 0.0170, 0.0120) + 0.0058 * g2(ax - 0.0168, y - 0.0125, 0.0080, 0.0100)
    d -= 0.0031 * g2(ax - 0.0475, y + 0.0095, 0.0170, 0.0160) * smooth(0.01, -0.02, z)
    d += 0.0029 * g2(ax - 0.05, y + 0.044, 0.0150, 0.0180) * smooth(0.0, -0.03, z)
    d -= 0.0020 * g2(ax - 0.0545, y + 0.0690, 0.0125, 0.0140) * smooth(0.012, -0.018, z)
    d -= 0.0016 * g2(ax - 0.0185, y + 0.021, 0.0125, 0.0155)
    d -= 0.0013 * g2(ax, y + 0.0925, 0.0165, 0.0095) + 0.0018 * g2(ax - 0.0118, y + 0.0945, 0.0095, 0.0085)
    // The top of the nose fills in a little, and the brow carries on out to the temple.
    d += -0.0004 * g2(ax, y - 0.0170, 0.0110, 0.0060) - 0.0014 * g2(ax - 0.0455, y - 0.0235, 0.0110, 0.0090)
    d += 0.0009 * g2(ax - 0.03, y + 0.0785, 0.012, 0.011) + 0.0032 * g2(ax - 0.0264, y + 0.0592, 0.0108, 0.0122) * smooth(-0.045, -0.062, z)
  }
  return d
}
// The nose is four planes: one down the front, one down each side, and one underneath. Then the wings.
const noseFront = curve([[-0.052, -0.1000], [-0.0445, -0.1064], [-0.0395, -0.1085], [-0.035, -0.1107], [-0.030, -0.1117], [-0.0245, -0.1106], [-0.018, -0.1080], [-0.008, -0.1043], [0.002, -0.1002], [0.011, -0.0978], [0.022, -0.0956], [0.034, -0.0900], [0.05, -0.0850]])
const noseTop = curve([[-0.052, 0.0080], [-0.038, 0.0098], [-0.030, 0.0110], [-0.023, 0.0105], [-0.015, 0.0093], [-0.006, 0.0083], [0.004, 0.0077], [0.014, 0.0080], [0.05, 0.0105]])
const wing = ell([0.0162, -0.0283, -0.0954], [0.0064, 0.0071, 0.0076])
/** The height of the plane underneath: from the tip it slants down and back to the lip, and it rises toward the wings, so from in front the nose ends in a flat V, two straight lines. */
const rise = (ax) => { const t = min(ax, 0.0180) - 0.0036; return 0.195 * (t + Math.sqrt(t * t + 2.56e-6)) }
const noseUnder = (ax, z) => { const b = z + 0.1030; return -0.0346 + rise(ax) - 0.30 * (z + 0.1115) + 0.15 * (b + Math.sqrt(b * b + 2.25e-6)) }
const nose = (ax, y, z) => {
  const f = noseFront(y), a = noseTop(y), along = 0.40 - 0.06 * smooth(-0.004, -0.024, y), ahead_ = (f - z) * 0.93
  const side = ((ax - a) - along * (z - f) * 1.0) / hypot(1, along)
  return smax(smin(smax(ahead_, side, 0.0030 + 0.0024 * smooth(-0.008, -0.024, y)), wing(ax, y, z), 0.0098), (noseUnder(ax, z) - y) * 0.92, 0.0022)
}
/** A bar that is narrower across than it is deep. */
const oval = (a, b, r0, r1, w) => { const c = cap(a, b, r0, r1), D = norm(sub(b, a)); return (x, y, z) => { const u = x / w, m = (z - a[2]) * D[1] - (y - a[1]) * D[2], h = hypot(u, m); return c(u, y, z) / (h < 1e-6 ? 1 : hypot(u / w, m) / h) } }
/** A place on the neck: how far down it, how far ahead of its old middle line, how far out. */
const onNeck = (s, m, x = 0) => add(add(THROAT, add(mul(down, s), mul(ahead, m))), [x, 0, 0])
// The column is slim: it starts inside the skull, under the ears, so the jaw and the lobes stand clear of it. Then the cord from behind the ear, round to the front.
const neck = [
  [oval(onNeck(0, 0.0100), onNeck(hypot(...sub(NB, THROAT)), 0.0100), 0.0490, 0.0570, 0.910), 0.030],
  [join([cap(onNeck(0.012, 0.0060, 0.0360), onNeck(0.045, 0.0285, 0.0300), 0.0098, 0.0100), [cap(onNeck(0.045, 0.0285, 0.0300), onNeck(0.092, 0.0465, 0.0180), 0.0100, 0.0092), 0.01]]), 0.018],
  // Behind the jaw the side of the neck is one flat plane, a little lower than the jaw.
  [cap([0.0442, -0.0470, 0.0150], [0.0366, -0.0880, 0.0140], 0.0100, 0.0100), 0.016],
]
const throat = cap([0, -0.0656, -0.0220], [0, -0.1086, 0.0420], 0.040, 0.040)
export const skull = (x, y, z) => headL0(x, y, z)
const headL0 = (ax, y, z) => {
  let d = form(ax, y, z)
  // Behind the ear the skull turns in toward the neck, so the lobe hangs clear of it.
  if (z > 0.005 && y < 0.02) d += 0.0072 * exp(-(((y + 0.0430) / 0.0200) ** 2) - (((z - 0.0500) / 0.0170) ** 2)) * smooth(0.020, 0.040, ax)
  if (z > -0.01 && z < 0.06 && y < -0.01 && y > -0.075) d += 0.0032 * exp(-(((y + 0.0390) / 0.0095) ** 2) - (((z - 0.0235) / 0.0110) ** 2)) * smooth(0.040, 0.052, ax)
  if (z < -0.06 && y < 0.05 && y > -0.06 && ax < 0.04) d = smin(d, nose(ax, y, z) + 0.014 * smooth(0.026, 0.049, y), 0.0062)
  if (y < 0.02) { for (const [f, k] of neck) d = smin(d, f(ax, y, z), k); d = smin(d, throat(ax, y, z), 0.020) }
  return d
}
/** The corner of the mouth, and three lines from the middle out to it: where the lips meet, the upper edge, the lower edge. */
export const MC = 0.0235
export const seamY = (ax) => { const t = ax / MC; return -0.0607 + 0.0016 * (t < 1 ? t ** 2.5 : 1 + 2.5 * (t - 1)) }
export const lipTop = (ax) => -0.0591 + 0.0037 * (1 - min(1, ax / MC) ** 2.6) ** 0.75 - 0.0004 * exp(-((ax / 0.0028) ** 2)) + 0.0001 * exp(-(((ax - 0.0058) / 0.003) ** 2))
export const lipBot = (ax) => -0.0591 - 0.0098 * max(0, 1 - min(1, ax / MC) ** 2.6) ** 0.7
/** Minus on the lips. */
export const lips = (ax, y) => max(y - lipTop(ax), lipBot(ax) - y, ax - MC)
/** How far the mouth stands out from the face. The upper lip is a slope that looks down, the lower one a roll that looks up, and both are gone at the corner. */
const lipsOut = (ax, y) => {
  if (y > -0.044 || y < -0.076 || ax > 0.030) return 0
  const full = max(0, 1 - min(1, ax / 0.0262) ** 2.0) ** 0.92, s = seamY(min(ax, MC)), q = y - s, u = max(0, q) / max(0.0012, lipTop(ax) - s), v = max(0, -q) / max(0.0012, s - lipBot(ax))
  const t = clamp((-0.0455 - y) / 0.0097, 0, 1), hi = lerp(0.0007, 0.0029 * t ** 1.25, smooth(0.10, 1.05, u)), lo = 0.0046 * smooth(1.22, 0.62, v)
  const soft = lerp(0.0005, 0.0060, smooth(0.0150, 0.0225, ax))
  return full * lerp(lo, hi, smooth(-soft, soft, q))
}
export const EYE = [0.0315, 0.0085, -0.0690], EYE_R = 0.0123
const EYE_W = 0.0183, EC = cos(0.5), ES = sin(0.5)
/** The eyeball: wider than tall and turned to follow the face, so it fills the opening from corner to corner. */
export const eyeball = (x, y, z, plus = 0) => { const X = x - EYE[0], Y = y - EYE[1], Z = z - EYE[2], u = X * EC + Z * ES, n = Z * EC - X * ES, a = EYE_W + plus, b = EYE_R + plus, k0 = hypot(u / a, Y / b, n / b); return k0 < 1e-6 ? -b : (k0 * (k0 - 1)) / hypot(u / (a * a), Y / (b * b), n / (b * b)) }
/** The opening: half its width, how far up, how far down. */
export const LID = [0.0145, 0.0043, 0.0051]
/** How much lower the lower lid hangs on its outer half than by the nose. */
export const LIDS = 0.33
/** The small pink fold at the inner corner. */
const corner = ell([0.0180, 0.0078, -0.0770], [0.0026, 0.0021, 0.0028])
/** Between the lids: an almond, a little higher at its outer corner. Minus is open. */
export const almond = (x, y) => { const u = (x - EYE[0]) / LID[0], k = max(0, 1 - u * u), v = y - EYE[1] - 0.0012 * u; return max(v - LID[1] * k ** 0.62, -LID[2] * k ** 0.8 * (1 + LIDS * clamp(u, -1, 1)) - v) + max(0, abs(u) - 0.98) * 0.02 }
/** Height above the line where the lips meet: one long shallow curve. */
export const lipLine = (ax, y) => y - seamY(ax)
const slit = (ax, q, z) => max((abs(q) - 0.0007 * Math.sqrt(max(0, 1 - (ax / 0.0222) ** 2))) * 0.95, (ax - 0.0222) * 0.6, z + 0.0665, -0.105 - z)
export const mouth = (ax, y, z) => slit(ax, lipLine(ax, y), z)
export const teeth = ell([0, -0.0570, -0.0770], [0.0180, 0.0066, 0.0118])
const nostril = ell([0.0112, -0.0346, -0.0982], [0.0027, 0.0021, 0.0042])
const smile = cap([0.0212, -0.0300, -0.0900], [0.0325, -0.0585, -0.077], 0.0004)
// The ear, in its own plane: p to the back, q up, n out.
// `eq` is a little longer than 1: the ear is drawn 62 mm tall in its own numbers and stands 60. It leans back and lies fairly close to the head.
const en = norm([0.95988, -0.11170, -0.25720]), eq0 = norm([0.20052, 0.91460, 0.35114]), ep = cross(en, eq0)[2] > 0 ? cross(en, eq0) : mul(cross(en, eq0), -1), eq = mul(eq0, 0.031 / 0.0300), EAR = [0.06906, -0.00514, 0.02913]
/** Half the width of the ear at its middle. */
export const EARW = 0.0181
/** How much wider it is at the top than at the lobe. */
export const EART = 0.04
export { EAR, en as EARN, eq as EARQ, ep as EARP }
const hill = (v, w) => exp(-(v * v) / (w * w))
const seg = (p, q, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, t = clamp(((p - ax) * vx + (q - ay) * vy) / (vx * vx + vy * vy), 0, 1); return hypot(p - ax - vx * t, q - ay - vy * t) }
const inEar = (x, y, z) => { const v = [x - EAR[0], y - EAR[1], z - EAR[2]]; return [dot(v, ep), dot(v, eq), dot(v, en)] }
/** How the ear is drawn, in its own plane: the groove inside the rolled edge, the fold across it, the hollow, the notch below, and the ridge behind the hollow. Low relief; the shade is painted along the same lines. */
/** In millimeters: back, up. */
const mm = (L) => L.map(([a, b]) => [a / 1000, (b * 1.0333) / 1000])
export const EARWAY = { groove: mm([[-9.6, 11.5], [-9.7, 16.0], [-8.9, 18.8], [-6.3, 22.0], [-2.6, 24.2], [1.4, 24.9], [5.0, 23.7], [8.0, 20.6], [10.6, 16.4], [12.5, 12.4], [13.9, 8.0], [14.8, 3.0], [14.6, -2.0], [13.2, -6.0], [10.8, -9.4], [8.2, -12.3]]), fold: mm([[-8.8, 8.9], [-3.6, 8.8], [0.6, 9.2], [4.6, 8.0], [7.9, 5.9]]), hollow: mm([[8.4, 1.4], [5.0, -1.6], [1.2, -2.1], [-2.6, -1.8], [-4.6, -3.6], [-5.0, -6.6]]), notch: mm([[-5.0, -6.6], [-4.4, -11.6], [-4.7, -15.6], [-5.5, -18.6]]), ridge: mm([[11.1, 4.4], [12.0, 0.2], [10.8, -4.2], [8.5, -7.8]]) }
const near_ = (L) => (p, q) => { let d = 9; for (let i = 1; i < L.length; i++) d = min(d, seg(p, q, L[i - 1][0], L[i - 1][1], L[i][0], L[i][1])); return d }
const groove_ = near_(EARWAY.groove), fold_ = near_(EARWAY.fold), hollow_ = near_(EARWAY.hollow), notch_ = near_(EARWAY.notch), ridge_ = near_(EARWAY.ridge)
const bowl_ = cap([0.0070, 0.0002, 0.0044], [-0.0040, -0.0054, 0.0044], 0.0054), tragus = ell([-0.0108, -0.0076, -0.0002], [0.0052, 0.0066, 0.0034])
/** The hollow in the middle, cut into the head after the ear is on it; and the flap in front of it. */
const root_ = cap([-0.0040, 0.0165, -0.0088], [-0.0030, -0.0120, -0.0088], 0.0052)
const earRoot = (x, y, z) => root_(...inEar(x, y, z))
const bowl = (x, y, z) => bowl_(...inEar(x, y, z)), flap = (x, y, z) => tragus(...inEar(x, y, z))
export const ear = (x, y, z) => {
  const [p, q, n_] = inEar(x, y, z), n = n_ - 0.0022 * smooth(-0.0110, -0.0290, q) * smooth(-0.0150, -0.0040, p)
  if (hypot(p, q, n) > 0.06) return hypot(p, q, n) - 0.04
  const w = EARW * (1 + EART * clamp(q / 0.031, -1, 1)), e = hypot(p / w, q / 0.031), out = (e - 1) * 0.0175, a0 = atan2(q / 0.031, p / w), a = a0 < -2.2 ? a0 + 2 * PI : a0
  // The rolled edge goes up the front, over the top and down the back to the lobe, thinner on the way.
  const rim = smooth(-1.30, -0.70, a) * smooth(3.55, 3.10, a), roll = lerp(0.75, 1, smooth(0.1, 1.5, a)), inside = (max(0, 1 - e) * max(e, 0.05)) / max(1e-5, hypot(p / (w * w), q / (0.031 * 0.031)))
  const fr = smooth(2.1, 2.9, a), over = smooth(0.5, 1.4, a)
  let h = 0.0006 + 0.0034 * roll * hill(inside - lerp(lerp(0.0014, 0.0019, over), 0.0031, fr), lerp(lerp(0.0016, 0.0021, over), 0.0033, fr)) * rim
  h -= 0.0016 * hill(groove_(p, q), 0.0016) * smooth(-0.0160, -0.0100, q) * (1 - smooth(-0.002, -0.006, p) * smooth(0.0135, 0.0085, q))
  h += 0.0016 * hill(ridge_(p, q), 0.0023) - 0.0013 * hill(fold_(p, q), 0.0018)
  h -= 0.0030 * hill(hollow_(p, q), 0.0030) + 0.0026 * hill(notch_(p, q), 0.0017)
  // The small knob under the hollow, and the lobe.
  h += 0.0012 * hill(hypot(p - 0.0014, q + 0.0120), 0.0038) + 0.0028 * hill(hypot((p + 0.0022) / 0.0090, (q + 0.0240) / 0.0072), 1)
  h -= 0.0027 * smooth(-0.0045, -0.0145, p) * smooth(-0.0230, -0.0120, q) * (1 - 0.55 * smooth(0.0140, 0.0240, q))
  return smax(smax((n - h) * 0.75, -0.0040 - n, 0.0022), out, 0.0030)
}
export const headL = (x, y, z) => {
  const ax = abs(x)
  let d = headL0(ax, y, z)
  if (d > 0.05 || d < -0.03) return d
  if (z < -0.06) d -= lipsOut(ax, y) * smooth(-0.062, -0.074, z)
  d = smin(d, eyeball(ax, y, z, 0.0012), 0.006)
  if (z < -0.062 && z > -0.1) {
    // The fold over the upper lid, then the opening.
    const al = almond(ax, y)
    d += 0.0005 * exp(-(((al - 0.0042) / 0.0026) ** 2)) * smooth(0.002, 0.005, y - EYE[1]) * smooth(1.08, 0.78, abs(ax - EYE[0]) / LID[0])
    d = smax(d, -max(al, -0.0022 - eyeball(ax, y, z)), 0.0014)
    if (ax < 0.024) d = smin(d, corner(ax, y, z), 0.0012)
  }
  // The crease that sets the wing of the nose off from the cheek.
  if (z < -0.074 && ax < 0.034 && y < -0.008 && y > -0.045) d += 0.0007 * smooth(-0.0190, -0.0255, y) * hill(wing(ax, y, z) - 0.0022, 0.0019) * smooth(-0.1025, -0.095, z) * smooth(-0.0785, -0.0850, z) * smooth(0.0125, 0.0165, ax)
  d = smax(d, -nostril(ax, y, z), 0.0026)
  // The line from the nose round the mouth, the groove over the lip, the lips just parted.
  d += 0.0002 * exp(-((max(0, smile(ax, y, z)) / 0.0045) ** 2))
  // (The groove over the lip is drawn by the shader: it is finer than the shape.)
  // The mouth is a real opening: closed it is a line, and the jaw can drop.
  if (y < -0.045 && y > -0.075) d = smax(d, -mouth(ax, y, z), 0.0012)
  if (ax > 0.05) {
    // Behind, the ear stands clear of the head; in front it grows out of the cheek.
    const [ep_, eq_] = inEar(ax, y, z), fwd = (-0.94 * ep_ / EARW - 0.34 * eq_ / 0.031) / max(0.25, hypot(ep_ / EARW, eq_ / 0.031))
    d = smin(d, earRoot(ax, y, z), 0.0040)
    d = smin(d, ear(ax, y, z), lerp(lerp(0.0050, 0.0100, smooth(0.50, 0.95, fwd) * smooth(-0.0080, -0.0155, ep_)), 0.0018, smooth(-0.0160, -0.0250, eq_) * smooth(-0.0100, -0.0030, ep_)))
    d = smax(d, -bowl(ax, y, z), 0.0022)
    d = smin(d, flap(ax, y, z), 0.0040)
  }
  return d
}

// ---------- hair ----------
/** Where hair grows: minus is inside. The front line, the temples, a short sideburn, round the ear, the nape. */
/** Bare skin round the ear: plus is inside it. The edge comes down in front of the ear and goes over its top. */
export const trim = (ax, y, z) => {
  const v = [ax - EAR[0], y - EAR[1], z - EAR[2]], p = dot(v, ep), q = dot(v, eq)
  return smin(smin(p + 0.0268 - 0.25 * q, 0.0335 - q, 0.020), 0.0146 * (1 + EART * clamp(q / 0.031, -1, 1)) - p, 0.012)
}
export const grows = (ax, y, z) => {
  const over = 0.0706 + 0.0036 * exp(-(((ax - 0.046) / 0.014) ** 2)) - y, temple = -0.0250 - 0.0090 * smooth(-0.002, 0.022, y) - 0.0220 * smooth(0.018, 0.047, y) + 0.008 * smooth(0.060, 0.088, y) - z
  // In front the sideburn ends in a point; behind the ear the line runs down to the nape.
  const behind = smooth(-0.010, 0.004, z), low = lerp(-0.0092 + 0.75 * abs(z + 0.0205), -0.0395 + 0.7 * max(0, 0.045 - z), behind)
  const line = smax(smin(over, temple, 0.017), low - y, lerp(0.006, 0.02, behind))
  return ax > 0.03 ? smax(line, trim(ax, y, z), 0.004) : line
}
/** Curls are cut higher at the temple: the line slants across the corner of the forehead, then drops. */
export const curlZ = (y) => -0.0385 - 0.0185 * smooth(0.062, 0.082, y) + 0.008 * smooth(0.056, 0.030, y)
/** Below this height the sides under the curls are only a shadow on the skin. It slants down toward the neck. */
export const curlY = (z) => 0.0437 - 0.305 * clamp(z, -0.036, 0.090) - 0.017 * smooth(0.045, 0.085, z)
export const growsCurls = (ax, y, z) => {
  const over = 0.0706 + 0.0036 * exp(-(((ax - 0.046) / 0.014) ** 2)) - y
  const behind = smooth(-0.010, 0.004, z), low = lerp(-0.0092 + 0.75 * abs(z + 0.0205), -0.0395 + 0.7 * max(0, 0.045 - z), behind)
  const line = smax(smin(over, curlZ(y) - z, 0.010), low - y, lerp(0.006, 0.02, behind))
  return ax > 0.03 ? smax(line, trim(ax, y, z), 0.004) : line
}
const HC = [0, 0.03, 0.012]
/** Hair runs in arcs away from one point on the head. Gives the angle round that point and how far along. */
const flow = (pole) => {
  const w = norm(pole), e1 = norm(sub([0, 1, 0.001], mul(w, w[1] + w[2] * 0.001))), e2 = cross(w, e1)
  return (x, y, z) => { const p = [x - HC[0], y - HC[1], z - HC[2]], l = hypot(...p) || 1; return [atan2(dot(p, e2), dot(p, e1)), Math.acos(clamp(dot(p, w) / l, -1, 1))] }
}
const hash = (i, j, k) => { const s = sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s) }
const lump = (x, y, z) => { const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z); let m = 9; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const A = a + i, B = b + j, C = c + k; m = min(m, hypot(A + 0.2 + 0.6 * hash(A, B, C) - x, B + 0.2 + 0.6 * hash(B, C, A) - y, C + 0.2 + 0.6 * hash(C, A, B) - z)) } return m }
/** Locks: rows of narrow ridges, uneven in width, that wander a little on their way. */
const locks = (a, s, n, seed = 0) => { const v = a * n + sin(a * n * 0.37 + seed) * 1.5 + sin(s * 5 + a * 7 + seed) * 0.7, w = a * n * 2.7 + sin(s * 7 + a * 11) * 0.8; return (1 - abs(sin(v))) * 0.68 + (1 - abs(sin(w))) * 0.32 }
const crown = (y) => smooth(0.05, 0.105, y)
export const HAIR = {
  crop: { pole: [0.16, 0.8, 0.58], n: 17, amp: 0.0018, soft: 0.022, chop: 0.004, th: (x, y, z) => 0.0028 + 0.0125 * smooth(0.055, 0.112, y) * (1 - 0.5 * smooth(0.035, 0.07, abs(x))) + 0.006 * smooth(-0.03, -0.075, z) * smooth(0.075, 0.1, y), edge: 0.001 },
  side: { pole: [-0.44, 0.38, -0.81], n: 14, amp: 0.0032, soft: 0.02, th: (x, y, z) => 0.0036 + 0.0165 * smooth(0.05, 0.108, y) * smooth(-0.05, -0.018, x) * (1 - 0.4 * smooth(0.02, 0.075, x)) * (1 - 0.35 * smooth(0.0, 0.08, z)) + 0.0025 * smooth(0.05, 0.1, y) + 0.005 * smooth(-0.03, -0.075, z) * smooth(0.075, 0.1, y) * smooth(-0.04, -0.01, x), edge: 0.001 },
  back: { pole: [0, 0.24, -0.97], n: 15, amp: 0.0032, soft: 0.02, th: (x, y, z) => 0.0052 + 0.0115 * smooth(0.05, 0.105, y) + 0.006 * smooth(0.03, 0.1, z) * smooth(0.06, -0.03, y), edge: 0.001 },
  curls: { pole: [0, 1, 0.2], n: 0, amp: 0.0085, soft: 0.02, th: (x, y, z) => 0.0028 + 0.0135 * smooth(0.035, 0.105, y) * (1 - 0.3 * smooth(0.035, 0.075, abs(x))) + 0.003 * smooth(0, 0.05, y), edge: 0.001 },
  long: { pole: [0, 0.42, -0.9], n: 13, amp: 0.0032, th: (x, y, z) => 0.0068 + 0.0055 * crown(y), edge: 0.002 },
  under: { pole: [0, 0.78, 0.62], n: 14, amp: 0.0022, th: () => 0.0056, edge: 0 },
}
export const hairOf = (k) => {
  const { pole, n, amp, th, edge, soft = 0.013, chop = 0.0045 } = HAIR[k], at = flow(pole)
  return (x, y, z) => {
    const ax = abs(x), base = headL0(ax, y, z)
    if (base > 0.06 || base < -0.03) return base - 0.02
    const [a, s] = at(x, y, z), lk = n ? locks(a, s, n) : 1 - lump(x * 62, y * 62 + x * 9, z * 62) * 0.95 + 0.25 * (1 - lump(x * 130, y * 130, z * 130))
    const calm = n ? smooth(0.18, 0.95, s) * smooth(PI - 0.15, PI - 0.95, s) : 1
    // Along the forehead the locks end unevenly.
    const brow = smooth(0.04, 0.07, y) * smooth(0.0, -0.04, z), line = grows(ax, y, z) - (edge + chop * (lk - 0.45) * calm) * brow + 0.0018 * (0.5 - lk) * (1 - brow)
    // Under a helmet or a cap only the sides and the back show.
    if (k === 'under' && y > 0.05) return Math.max(base, y - 0.05)
    // Thin at the edges, like a real cut, so it grows out of the skin instead of sitting on it.
    const full = smooth(0.001, -0.017 - soft * brow - 0.03 * smooth(0.01, -0.03, y), line), fringe = smooth(0.002, -0.006, line)
    const rough = n ? lk * sin(clamp(s, 0.1, 1.57)) * calm : lk
    const t = lerp(fringe * (0.0013 + 0.0006 * brow), th(x, y, z), full) + amp * rough * (0.25 + 0.75 * full) * (0.45 + 0.55 * crown(y))
    return smax(base - t + amp * 0.35, k === 'under' ? max(line - 0.001, y - 0.046) : line - 0.001, 0.003)
  }
}
/** The gathered tail: starts low on the back of the head and falls behind the neck. */
const tailLine = [[0, 0.004, 0.103], [0, -0.006, 0.128], [0, -0.034, 0.15], [0, -0.075, 0.165], [0, -0.112, 0.172]]
export const tail = (() => {
  const r = [0.0125, 0.0185, 0.0195, 0.0145, 0.004], f = join(tailLine.slice(1).map((p, i) => [cap(tailLine[i], p, r[i], r[i + 1]), 0.012]))
  return (x, y, z) => { const c = lerp(0.128, 0.17, smooth(0, -0.1, y)), a = atan2(x, z - c); return f(x, y, z) - 0.0028 * locks(a, y * 30, 5, 2) * smooth(0.004, -0.02, y) + 0.0012 }
})()
export const tie = ell([0, 0.0005, 0.112], [0.0148, 0.0148, 0.0075])

// ---------- beards: a layer over the face, thick in the middle and gone at its edges ----------
/** Where a beard starts: up by the ear it meets the sideburn. */
const cheekLine = (ax, y, z) => { const t = clamp((-z - 0.004) / 0.072, 0, 1); return y - lerp(-0.012, -0.045, t ** 0.8) - 0.017 * smooth(0.3, 0, t) }
const neckLine = (z) => -0.119 + 0.052 * smooth(-0.045, 0.012, z)
/** Distance to a line of points, each with its own width. */
const stroke = (pts) => (x, y) => { let d = 9; for (let i = 1; i < pts.length; i++) { const [ax, ay, ra] = pts[i - 1], [bx, by, rb] = pts[i], vx = bx - ax, vy = by - ay, t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy), 0, 1); d = min(d, hypot(x - ax - vx * t, y - ay - vy * t) - lerp(ra, rb, t)) } return d }
export const PTS = {
  lip: [[0, -0.0466, 0.0046], [0.012, -0.0474, 0.0056], [0.0225, -0.0525, 0.0052], [0.0315, -0.0632, 0.0036]],
  corners: [[0.0296, -0.0548, 0.0050], [0.0312, -0.0635, 0.0060], [0.0312, -0.0735, 0.0068], [0.0225, -0.0885, 0.0100]],
  chin: [[0, -0.0805, 0.0165], [0.004, -0.095, 0.0215], [0.002, -0.108, 0.0215]],
  ring: [0.0272, 0.0112, 0.0118],
}
export const upperLip = stroke(PTS.lip)
export const mouthRing = (ax, y) => { const [a, b] = PTS.ring, v = y + 0.0612, k = hypot(ax / a, v / b); return k < 0.05 ? -b : (k * (k - 1)) / hypot(ax / (a * a), v / (b * b)) }
const chinLine = stroke(PTS.chin), chinPatch = (ax, y) => smax(chinLine(ax, y), -mouthRing(ax, y) + 0.0006, 0.003)
const corners = stroke(PTS.corners)
const jawArea = (ax, y, z, more = 0) => max(cheekLine(ax, y, z), neckLine(z) - more * smooth(-0.028, -0.052, z) - y, z - 0.004)
/** A whole beard before the mouth is cut out of it. */
export const bodyOf = (more) => (ax, y, z) => smin(smin(max(smin(upperLip(ax, y), corners(ax, y), 0.004), z + 0.05), max(chinLine(ax, y), z + 0.03), 0.006), jawArea(ax, y, z, more), 0.008)
/** Distance outside the ring round the lips. The moustache is allowed to lie over its top. */
export const offMouth = (ax, y) => max(mouthRing(ax, y), -2 * upperLip(ax, y) * smooth(0.030, 0.021, ax))
/** more: how much further down it hangs under the chin. */
const whole_ = (more) => { const body = bodyOf(more); return (ax, y, z) => max(body(ax, y, z), min(0.0004 - mouthRing(ax, y), upperLip(ax, y))) }, whole = whole_(0)
export const FACIAL = {
  moustache: { area: (ax, y, z) => max(smax(upperLip(ax, y), ax - 0.0245, 0.004), z + 0.05), th: 0.0042 },
  goatee: { area: (ax, y, z) => max(min(upperLip(ax, y), chinPatch(ax, y), corners(ax, y)), z + 0.03), th: 0.0046 },
  beard: { area: whole, body: bodyOf(0), th: 0.0048 },
  full: { area: whole_(0.036), body: bodyOf(0.036), th: 0.0075, long: 0.014 },
}
export const beardOf = (k) => {
  const { area, th, long = 0 } = FACIAL[k]
  return (x, y, z) => {
    const ax = abs(x), base = headL(ax, y, z)
    if (base > 0.045 || base < -0.02) return base - 0.01
    const a = area(ax, y, z), full = lerp(smooth(0.0008, -0.0062, a), smooth(0.001, -0.021, a), smooth(-0.075, -0.05, z) * (k === 'beard' || k === 'full' ? 1 : 0))
    // Strands run down, and in toward the chin.
    const low = smooth(-0.07, -0.1, y) * smooth(-0.01, -0.05, z)
    const v = ax * 470 + (y + 0.06) * 160 * smooth(0.01, 0.05, ax) + sin(y * 210 + ax * 90) * 1.1, w = ax * 900 + sin(y * 260) * 1.4
    const r = (1 - abs(sin(v))) * 0.65 + (1 - abs(sin(w))) * 0.35, lip = smooth(0.004, 0, upperLip(ax, y))
    return smax(base - (th * (1 - 0.25 * lip) + long * low) * full - 0.0016 * r * full + 0.0008, a - 0.0008, 0.0022)
  }
}

// Helmet: a shell with real vents cut through it, over a dark liner.
const shellOut = join([ell([0, 0.045, 0.009], [0.0945, 0.0995, 0.1305]), [ell([0, 0.055, 0.075], [0.0755, 0.0725, 0.0860]), 0.06]])
const aeroOut = join([ell([0, 0.045, 0.011], [0.0925, 0.0955, 0.1320]), [ell([0, 0.047, 0.085], [0.0715, 0.0645, 0.0900]), 0.07]])
const linerD = ell([0, 0.041, 0.010], [0.0815, 0.0880, 0.1122])
const rim = (x, y, z) => 0.033 + 0.012 * smooth(-0.04, -0.12, z) - 0.05 * smooth(0.0, 0.13, z) - 0.012 * smooth(0.05, 0.095, x) * smooth(-0.07, 0.0, z) * smooth(0.09, 0.03, z)
const VENTS = [
  // across, half width, from, to (degrees over the top, front is 0), lean
  [0, 0.0105, 16, 56], [0, 0.0085, 72, 118],
  [0.031, 0.0098, 12, 60], [0.032, 0.0088, 72, 122], [0.029, 0.0085, 134, 160],
  [0.0605, 0.0098, 17, 64], [0.062, 0.009, 76, 118], [0.054, 0.0085, 130, 154],
  [0.0815, 0.0073, 30, 66], [0.0830, 0.0068, 80, 118],
]
const RD = 0.12
const ventAt = (ax, y, z) => {
  const th = atan2(y - 0.02, -(z - 0.014)), a = (th * 180) / PI
  let d = 1
  for (const [c, w, a0, a1] of VENTS) {
    const m = (a0 + a1) / 2, h = (a1 - a0) / 2
    const u = (a - m) / h
    const wide = w * (1 - 0.32 * u * u), lean = c * (1 - 0.0011 * (a - 60))
    const qx = abs(ax - lean) - wide + 0.006, qy = ((abs(a - m) - h) * PI * RD) / 180 + 0.006
    d = min(d, hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - 0.006)
  }
  return d
}
export const helmetL = (x, y, z) => {
  const ax = abs(x)
  let d = shellOut(ax, y, z)
  // Two long creases, so the light has something to run along.
  d += 0.0022 * exp(-(((ax - 0.0465 + 0.02 * smooth(0.02, 0.14, z)) / 0.0035) ** 2)) * smooth(0.05, 0.09, y)
  d = smax(d, -(linerD(ax, y, z) + 0.0015), 0.002)
  d = smax(d, -ventAt(ax, y, z), 0.0034)
  return smax(d, rim(ax, y, z) - y, 0.0036)
}
export const linerL = (x, y, z) => smax(linerD(abs(x), y, z), rim(abs(x), y, z) + 0.004 - y, 0.004)

/** The aero helmet: closed and smooth, small mouths at the front, two at the tail. */
const rimA = (x, y, z) => 0.031 + 0.012 * smooth(-0.04, -0.12, z) - 0.046 * smooth(0.0, 0.12, z) - 0.02 * smooth(0.05, 0.09, x) * smooth(-0.06, 0.005, z) * smooth(0.1, 0.03, z)
const AVENTS = [[0, 0.0095, 15, 34], [0.03, 0.0088, 13, 31], [0.0565, 0.0074, 17, 33], [0.021, 0.0072, 150, 166]]
const slot = (ax, y, z, list) => {
  const a = (atan2(y - 0.02, -(z - 0.014)) * 180) / PI
  let d = 1
  for (const [c, w, a0, a1] of list) { const m = (a0 + a1) / 2, h = (a1 - a0) / 2, qx = abs(ax - c) - w + 0.006, qy = ((abs(a - m) - h) * PI * RD) / 180 + 0.006; d = min(d, hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - 0.006) }
  return d
}
export const aeroL = (x, y, z) => {
  const ax = abs(x)
  let d = aeroOut(ax, y, z)
  // A soft step runs back from the front mouths and closes in toward the tail.
  d += 0.0018 * smooth(-0.004, 0.004, ax - 0.058 + 0.28 * max(0, z - 0.02)) * smooth(0.06, 0.085, y)
  d = smax(d, -(linerD(ax, y, z) + 0.0015), 0.002)
  d = smax(d, -slot(ax, y, z, AVENTS), 0.0030)
  return smax(d, rimA(ax, y, z) - y, 0.0036)
}
export const aeroLiner = (x, y, z) => smax(linerD(abs(x), y, z), rimA(abs(x), y, z) + 0.004 - y, 0.004)

/** The cotton cap: three panels, a seam each side of the middle one, a short brim. */
const pleat = (v) => { const s = 0.5 + 0.5 * sin(v); return s * s * (3 - 2 * s) }
/** Cut from the head itself, with room for hair, so it always fits. */
const capOut = (ax, y, z) => form(ax, y, z) - 0.0078 - 0.0035 * smooth(0.06, 0.12, y)
const capRim = (z) => 0.0462 - 0.0385 * smooth(-0.06, 0.1, z)
export const capL = (x, y, z) => {
  const ax = abs(x), r = capRim(z)
  let d = capOut(ax, y, z)
  // The band inside holds it in a little above the edge. Seams and stitches are drawn, not cut.
  d += 0.0007 * smooth(0.008, 0.016, y - r) * smooth(0.032, 0.018, y - r)
  d -= 0.0016 * pleat(z * 85 + ax * 60) * smooth(0.06, 0.08, ax) * smooth(0.03, 0.05, y - r)
  return smax(d, r - y, 0.0022)
}
export const brimL = (x, y, z0) => {
  const z = z0 + 0.0120, ax = abs(x), out = -z - 0.07, mid = 0.0492 - 0.3 * max(0, out - 0.016) - 3.4 * ax * ax - 0.003 * smooth(0.02, 0.05, out)
  const e = hypot(ax / 0.0665, (z + 0.078) / 0.0575)
  return smax(smax(abs(y - mid) * 0.9 - 0.0013, (e - 1) * 0.06, 0.0014), z + 0.066, 0.002)
}

/** One curved shield, a frame along its top and two arms to the ears. */
export function glasses() {
  const at = (u, v) => {
    const a = u * 1.12, sx = sin(a) * 0.0728, sz = -0.0405 - cos(a) * 0.0725 - 0.0005
    return [sx, 0, sz + (1 - v) * -0.002 + v * 0.0035 * -1]
  }
  const top = (u) => 0.0305 - 0.0035 * u * u - 0.002 * u ** 6
  const bot = (u) => { const nose = 0.0265 * exp(-((u / 0.165) ** 2)); return -0.0245 + 0.008 * u * u + 0.019 * u ** 6 + nose }
  const P = [], N = [], I = [], nu = 56, nv = 8
  for (const side of [1, -1]) {
    const base = P.length / 3
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = (i / nu) * 2 - 1, v = j / nv, b = min(bot(u), top(u) - 0.004), p = at(u, v), y = lerp(top(u), b, v)
      const a = u * 1.12, n = norm([sin(a) / 0.95, 0.1 - 0.24 * v, -cos(a)])
      P.push(p[0] - (side < 0 ? n[0] * 0.0012 : 0), y, p[2] - (side < 0 ? n[2] * 0.0012 : 0))
      N.push(...mul(n, side))
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = base + i * (nv + 1) + j; I.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1) }
  }
  const lens = fixed({ P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) })
  const line = Array.from({ length: 41 }, (_, i) => { const u = (i / 40) * 2 - 1, p = at(u, 0); return [p[0] * 1.006, top(u) + 0.0008, p[2] - 0.0002] })
  const frame = [sweep(line, [0.0017, 0.0024], 8)]
  for (const s of [-1, 1]) frame.push(sweep([[0.0660 * s, 0.026, -0.0715], [0.0708 * s, 0.0265, -0.055], [0.0745 * s, 0.026, -0.03], [0.0758 * s, 0.0245, 0.0], [0.0757 * s, 0.022, 0.024], [0.0745 * s, 0.013, 0.043]], (t) => [0.0015, 0.0034 - t * 0.0012], 8))
  return { lens, frame }
}
export function straps() {
  const out = []
  for (const s of [-1, 1]) {
    const y = [0.0712 * s, -0.041, 0.007]
    const flat = (t) => [0.0045, 0.0009]
    out.push(sweep([[0.0832 * s, 0.03, -0.029], [0.0788 * s, 0.0, -0.020], [0.0736 * s, -0.024, -0.005], y], flat, 6, false, [1, 0, 0]))
    out.push(sweep([[0.0838 * s, 0.022, 0.060], [0.0822 * s, -0.004, 0.050], [0.0762 * s, -0.026, 0.026], y], flat, 6, false, [1, 0, 0]))
    // The chin strap lies on the skin, wherever the chin is.
    const way = [y, [0.0625 * s, -0.068, -0.010], [0.046 * s, -0.092, -0.03], [0.022 * s, -0.112, -0.043], [0, -0.1175, -0.047]], line = [y]
    for (let i = 0; i < 4; i++) for (let q = 1; q <= 4; q++) {
      let p = way[i].map((v, k) => v + ((way[i + 1][k] - v) * q) / 4)
      const far = headL(...p), e = 5e-4
      for (let n = 0; n < 6; n++) { const d = headL(...p), g = norm([headL(p[0] + e, p[1], p[2]) - headL(p[0] - e, p[1], p[2]), headL(p[0], p[1] + e, p[2]) - headL(p[0], p[1] - e, p[2]), headL(p[0], p[1], p[2] + e) - headL(p[0], p[1], p[2] - e)]), on = Math.min(1, (i * 4 + q) / 7), want = 0.0013 * on + Math.max(0.0013, far) * (1 - on); p = p.map((v, k) => v - g[k] * (d - want)) }
      if (i === 3 && q === 4) p[0] = 0
      line.push(p)
    }
    out.push(sweep(line, flat, 6, false, [1, -0.5, 0]))
  }
  return out
}

