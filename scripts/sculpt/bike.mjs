// The bike: a molded carbon frame, deep wheels, a real groupset. Pieces that turn are kept apart.
import * as R from '../../src/world/figure/rig.ts'
import { cap, ell, aero, box, rod, join, smin, smax, smooth, clamp, lerp, mesh, open, sweep, lathe, moved, fixed } from './sdf.mjs'
const { add, sub, mul, cross, norm, PART, BB, REAR, FRONT, WHEEL_R } = R
const { abs, max, min, hypot, sin, cos, PI, sqrt } = Math
const X = [1, 0, 0]

const SEAT = [0, 0.8, 0.157], HT = [0, 0.872, -0.392], HB = [0, 0.728, -0.443]
const down = { a: [0, 0.283, -0.008], b: [0, 0.77, -0.418] }
const frameD = join([
  aero(down.a, down.b, 0.036, 0.034, 0.0245, 0.021),
  [aero([0, 0.28, 0.004], SEAT, 0.029, 0.0215, 0.019, 0.0145), 0.028],
  [aero([0, 0.79, 0.15], [0, 0.846, -0.392], 0.0165, 0.0245, 0.0155, 0.019), 0.04],
  [aero(HB, HT, 0.032, 0.0275, 0.0235, 0.0215), 0.03],
  [rod([0, 0.275, 0], 0.0285, 0.043, 0.004), 0.018],
], 0.02)
// Seat stays dropped low, thin, swept out. Then the chain stays and the dropouts.
const stays = join([
  aero([0.01, 0.672, 0.112], [0.036, 0.6, 0.18], 0.0115, 0.0085, 0.0085, 0.0062),
  [aero([0.036, 0.6, 0.18], [0.0645, 0.352, 0.414], 0.0085, 0.0085, 0.0062, 0.0055), 0.002],
  [aero([0.03, 0.272, 0.03], [0.042, 0.292, 0.15], 0.021, 0.0165, 0.0085, 0.007), 0.012],
  [aero([0.042, 0.292, 0.15], [0.0665, 0.338, 0.41], 0.0165, 0.0105, 0.007, 0.0055), 0.002],
  [rod([0.0655, REAR[1], REAR[2]], 0.0145, 0.0052, 0.002), 0.008],
], 0.012)
const fork = join([
  aero([0, 0.722, -0.447], [0.034, 0.688, -0.463], 0.031, 0.027, 0.022, 0.0125),
  [aero([0.034, 0.688, -0.463], [0.0505, 0.55, -0.516], 0.027, 0.0205, 0.0125, 0.009), 0.004],
  [aero([0.0505, 0.55, -0.516], [0.0535, FRONT[1], FRONT[2]], 0.0205, 0.0115, 0.009, 0.0062), 0.002],
  [rod([0.0545, FRONT[1], FRONT[2]], 0.0135, 0.005, 0.002), 0.008],
], 0.012)
const tireGap = (c, r, w) => (x, y, z) => max(hypot(y - c[1], z - c[2]) - r, abs(x) - w)
const rearGap = tireGap(REAR, WHEEL_R + 0.0065, 0.0225), frontGap = tireGap(FRONT, WHEEL_R + 0.0065, 0.023)
const frame = (x, y, z) => {
  const ax = abs(x)
  let d = smin(frameD(x, y, z), stays(ax, y, z), 0.022)
  d = smax(d, -rearGap(x, y, z), 0.008)
  const f = smax(fork(ax, y, z), -frontGap(x, y, z), 0.008)
  // The hairline where the fork meets the frame.
  const seam = abs((y - 0.7295) * 0.943 - (z + 0.4425) * 0.334)
  void seam
  return smin(d, f, 0.004)
}
const seatpost = join([aero([0, 0.79, 0.154], [0, 0.918, 0.1975], 0.0185, 0.017, 0.0095, 0.009), [box([0, 0.925, 0.2], [0.012, 0.009, 0.019], 0.005), 0.01]])
const collar = (x, y, z) => smax(aero([0, 0.795, 0.1555], [0, 0.812, 0.1614], 0.0225, 0.0225, 0.0135, 0.0135)(x, y, z), 0.8015 - y - (z - 0.157) * 0.3, 0.001)

const saddleD = (() => {
  const top = join([cap([0, 0.9655, 0.265], [0, 0.9655, 0.05], 0.03, 0.0185), [cap([0.03, 0.963, 0.25], [0.006, 0.964, 0.13], 0.024, 0.016), 0.02], [ell([0.04, 0.965, 0.255], [0.036, 0.0225, 0.052]), 0.02]])
  return (x, y, z) => {
    const ax = abs(x)
    let d = top(ax, 0.962 + (y - 0.962) * 1.75, z) * 0.62
    d = smax(d, y - 0.9735 - 0.004 * smooth(0.2, 0.29, z), 0.006)
    d = smax(d, 0.9515 - y - 0.008 * smooth(0.03, 0.055, ax), 0.006)
    // The channel down the middle.
    return smax(d, -(hypot(ax * 1.4, max(0, abs(z - 0.17) - 0.07) * 0.9) - 0.0095), 0.004)
  }
})()

// Bar and stem in one piece, flat on top.
const flat = (a, b, rz, ry, rz2 = rz) => {
  const s = ry / rz, c = cap([a[0], a[1] / s, a[2]], [b[0], b[1] / s, b[2]], rz, rz2)
  return (x, y, z) => c(x, y / s, z) * s * 1.05
}
const cockpitD = join([
  aero([0, 0.876, -0.391], [0, 0.921, -0.408], 0.022, 0.022, 0.0165, 0.0155),
  [aero([0, 0.922, -0.41], [0, 0.93, -0.505], 0.017, 0.0125, 0.0165, 0.024), 0.016],
  [flat([0, 0.93, -0.507], [0.1, 0.93, -0.505], 0.0225, 0.0098), 0.012],
  [flat([0.1, 0.93, -0.505], [0.176, 0.9295, -0.512], 0.0225, 0.0098, 0.0165), 0.008],
  [cap([0.176, 0.9295, -0.512], [0.2, 0.929, -0.532], 0.0128, 0.0132), 0.014],
], 0.012)
const dropLine = [[0.2, 0.929, -0.532], [0.2055, 0.927, -0.556], [0.207, 0.919, -0.583], [0.2085, 0.902, -0.6045], [0.211, 0.879, -0.612], [0.2145, 0.855, -0.6065], [0.2185, 0.829, -0.5865], [0.2215, 0.8115, -0.557], [0.2235, 0.804, -0.52], [0.225, 0.802, -0.475]]
const hoodD = join([
  cap([0.2065, 0.926, -0.572], [0.2065, 0.9395, -0.628], 0.0168, 0.0162),
  [cap([0.2065, 0.9395, -0.628], [0.2065, 0.9545, -0.662], 0.0162, 0.0138), 0.01],
  [cap([0.2065, 0.952, -0.66], [0.2055, 0.985, -0.6705], 0.0138, 0.0092), 0.012],
  [cap([0.2065, 0.917, -0.6], [0.2065, 0.932, -0.655], 0.0135, 0.0115), 0.012],
], 0.012)
const leverD = join([cap([0.2065, 0.944, -0.6735], [0.2085, 0.905, -0.681], 0.0072, 0.007), [cap([0.2085, 0.905, -0.681], [0.212, 0.862, -0.67], 0.007, 0.006), 0.01], [cap([0.212, 0.862, -0.67], [0.215, 0.828, -0.645], 0.006, 0.005), 0.012]])
const lever = (x, y, z) => smax(leverD(x, y, z), abs(x - 0.2085 - 0.09 * (0.9 - y)) - 0.0075, 0.003)
const paddle = cap([0.2125, 0.915, -0.659], [0.217, 0.875, -0.653], 0.0055, 0.0065)

/** Text, rings and holes are drawn by the shader. This sets shape only. */
function tag(g, name, part, scene, o = {}) {
  const n = g.P.length / 3, T = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    const p = [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]], v = [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]]
    const a = scene ? open(scene, ...p, ...v, o.far ?? 0.07) : (o.ao ?? 1), t = o.tint ? o.tint(...p) : [0, 0]
    T.set([part, Math.round(a * 255), Math.round(clamp(t[0], 0, 1) * 255), Math.round(clamp(t[1], 0, 1) * 255)], i * 4)
  }
  return { ...g, T, name, hard: o.hard ?? true }
}
const mir = (g) => moved(g, ([x, y, z]) => [-x, y, z])
const shift = (g, c) => moved(g, ([x, y, z]) => [x + c[0], y + c[1], z + c[2]])
const both = (g) => [g, mir(g)]
const curve = (p, n) => {
  const out = [], q = (i) => p[clamp(i, 0, p.length - 1)]
  for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < n; k++) {
    const t = k / n, [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)]
    out.push([0, 1, 2].map((e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t ** 3)))
  }
  return [...out, p[p.length - 1]]
}
/** A flat toothed ring, standing across the x axis. */
function gear(teeth, r, inner, w, x, scallop = 0.0026) {
  const P = [], N = [], I = [], n = teeth * (teeth > 40 ? 4 : 2)
  const out = (i) => (teeth > 40 ? i % 4 < 2 : i % 2) ? r + scallop : r - scallop
  const ring = (rad, xx, nx, rn) => { const k = P.length / 3; for (let i = 0; i < n; i++) { const a = (i / n) * 2 * PI, q = rad(i); P.push(xx, cos(a) * q, sin(a) * q); N.push(nx, cos(a) * rn, sin(a) * rn) } return k }
  const strip = (a, b) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(a + i, b + i, a + j, a + j, b + i, b + j) } }
  const inn = () => inner
  for (const s of [-1, 1]) strip(ring(out, x + s * w, s, 0), ring(inn, x + s * w, s, 0))
  strip(ring(out, x - w, 0, 1), ring(out, x + w, 0, 1))
  strip(ring(inn, x - w, 0, -1), ring(inn, x + w, 0, -1))
  return fixed({ P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) })
}

export const TIRE = 0.0142
export function wheel(deep, rear) {
  const out = [], R0 = WHEEL_R
  const arc = (from, to, n, r) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(from, to, i / n); return [R0 - TIRE + cos(a) * r, sin(a) * r] })
  // Tire: all the way round, from one bead to the other.
  out.push(tag(lathe(arc(-2.25, 2.25, 10, TIRE), 72), 'tire', PART.tire, null, { tint: (x, y, z) => [smooth(R0 - 0.0045, R0 - 0.0075, hypot(y, z)), 0] }))
  // Rim: widest a third of the way down, a rounded inner edge.
  const top = R0 - 0.0238, bot = R0 - 0.0238 - deep, w0 = 0.0134, bulge = 0.0148, prof = [], m = 7
  for (let i = 0; i <= m; i++) { const t = i / m, w = t < 0.35 ? lerp(w0, bulge, sin((t / 0.35) * PI * 0.5)) : bulge * sqrt(max(0, 1 - ((t - 0.35) / 0.65) ** 2.3)); prof.push([lerp(top, bot, t), w]) }
  const rimProf = [[top, -w0], ...prof, ...prof.slice(0, -1).reverse().map(([r, x]) => [r, -x])]
  out.push(tag(lathe(rimProf, 72), 'rim', PART.rim, null, { tint: (x, y, z) => [(R0 - 0.0238 - hypot(y, z)) / deep, 0] }))
  // Hub and spokes.
  const fl = rear ? [-0.034, 0.02] : [-0.024, 0.034]
  out.push(tag(lathe([[0.004, -0.05], [0.0095, -0.05], [0.0095, fl[0] - 0.007], [0.021, fl[0] - 0.0025], [0.0215, fl[0] + 0.0015], [0.0115, fl[0] + 0.01], [0.0105, 0], [0.0115, fl[1] - 0.01], [0.0215, fl[1] - 0.0015], [0.021, fl[1] + 0.0025], [0.0095, fl[1] + 0.007], [0.0095, 0.05], [0.004, 0.05]], 18), 'hub', PART.dark, null, { ao: 0.75 }))
  const N = rear ? 24 : 20
  for (let i = 0; i < N; i++) {
    const s = i % 2, a = (i / N) * 2 * PI, x = fl[s], lean = (((i >> 1) % 2) * 2 - 1) * (rear || !s ? 1.15 : 0.0)
    const h = a + lean, p = [x, cos(h) * 0.0205, sin(h) * 0.0205], e = [0.0, cos(a) * (bot + 0.004), sin(a) * (bot + 0.004)], dir = norm(sub(e, p)), side = norm(cross(dir, X))
    // Bladed: 2.4 mm along the wind, 0.9 across.
    out.push(tag(sweep([p, add(p, mul(dir, 0.02)), add(e, mul(dir, -0.025)), e], (t) => (t > 0.05 && t < 0.95 ? [0.0013, 0.00065] : [0.0009, 0.0009]), 4, false, cross(side, dir)), 'spokes', PART.dark, null, { ao: 1, tint: () => [1, 0] }))
  }
  // Disc rotor on the left: a wavy steel ring on a dark spider.
  const q = -0.0435, rr = rear ? 0.07 : 0.08
  out.push(tag(lathe([[rr - 0.0145, q - 0.0009], [rr, q - 0.0009], [rr, q + 0.0009], [rr - 0.0145, q + 0.0009], [rr - 0.0145, q - 0.0009]].reverse().reverse(), 72, (a) => sin(a * 9) * 0.0011), 'rotor', PART.rotor, null))
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 2 * PI, b = a + 0.5; out.push(tag(sweep([[q, cos(a) * 0.016, sin(a) * 0.016], [q, cos(a + 0.2) * 0.04, sin(a + 0.2) * 0.04], [q, cos(b) * (rr - 0.012), sin(b) * (rr - 0.012)]], (t) => [0.0011, lerp(0.0062, 0.0042, t)], 6, false, [0, cos(a + PI / 2), sin(a + PI / 2)]), 'rotor', PART.dark, null)) }
  if (rear) {
    const teeth = [30, 27, 24, 21, 19, 17, 15, 14, 13, 12, 11]
    teeth.forEach((t, i) => out.push(tag(gear(t, t * 0.00202, max(0.012, t * 0.00202 - 0.01), 0.0007, 0.0245 + i * 0.0031, 0.0022), 'cassette', PART.metal, null, { ao: 0.62 + i * 0.03 })))
    out.push(tag(lathe([[0.0125, 0.024], [0.0125, 0.0585], [0.006, 0.0585]], 16), 'cassette', PART.dark, null))
  }
  return out
}

export function bike() {
  const all = (x, y, z) => min(frame(x, y, z), seatpost(x, y, z), saddleD(x, y, z), cockpitD(abs(x), y, z), hoodD(abs(x), y, z))
  const c = (mm) => mm / 1000
  const body = [], bar = [], soft = { hard: false }
  const put = (l, g, name, part, scene = null, o) => l.push(tag(g, name, part, scene, o))
  put(body, mesh(frame, [-0.09, 0.22, -0.63], [0.09, 0.92, 0.46], c(2.4)), 'frame', PART.paint, frame, { hard: false, far: 0.05 })
  put(body, mesh(seatpost, [-0.03, 0.76, 0.12], [0.03, 0.95, 0.24], c(2.4)), 'post', PART.carbon, all, soft)
  put(body, mesh(collar, [-0.03, 0.77, 0.12], [0.03, 0.84, 0.2], c(2)), 'post', PART.carbon, null, soft)
  put(body, mesh(saddleD, [-0.095, 0.93, 0.0], [0.095, 0.99, 0.33], c(2.6)), 'saddle', PART.saddle, saddleD, soft)
  for (const g of both(sweep(curve([[0.012, 0.9515, 0.07], [0.021, 0.941, 0.115], [0.022, 0.9345, 0.17], [0.022, 0.9345, 0.225], [0.03, 0.95, 0.285]], 5), 0.0034, 8))) put(body, g, 'rail', PART.metal)
  // Rear light on the post.
  put(body, mesh(box([0, 0.866, 0.2095], [0.011, 0.024, 0.0085], 0.005, [X, norm([0, 0.95, 0.31]), norm([0, -0.31, 0.95])]), [-0.02, 0.83, 0.18], [0.02, 0.9, 0.235], c(2)), 'light', PART.light, null, soft)
  // Axles and brakes.
  const cap3 = lathe([[0.0072, 0], [0.0072, 0.003], [0.0035, 0.003], [0.0035, 0.001], [0.0002, 0.001]], 14)
  for (const [w, x] of [[REAR, 0.0705], [FRONT, 0.0593]]) { put(body, shift(cap3, [x, w[1], w[2]]), 'axle', PART.metal); put(body, shift(mir(cap3), [-x, w[1], w[2]]), 'axle', PART.metal) }
  const caliper = (o, u) => { const v = cross(X, u); return mesh(join([box(o, [0.0125, 0.026, 0.0125], 0.005, [X, u, v]), [cap(add(o, add(mul(u, 0.018), [-0.01, 0, 0])), add(o, add(mul(u, -0.018), [-0.01, 0, 0])), 0.01, 0.009), 0.006]]), add(o, [-0.045, -0.05, -0.05]), add(o, [0.045, 0.05, 0.05]), c(2.2)) }
  put(body, caliper([-0.046, 0.402, -0.524], norm([0, 0.95, 0.31])), 'mech', PART.dark, all, soft)
  put(body, caliper([-0.045, 0.342, 0.35], norm([0, 0.15, 0.98])), 'mech', PART.dark, all, soft)
  // Rear derailleur: body, cage, two pulleys. Front one over the rings.
  const mech = join([
    cap([0.0755, 0.318, 0.427], [0.0815, 0.296, 0.443], 0.0095, 0.012),
    [cap([0.0815, 0.296, 0.443], [0.077, 0.272, 0.42], 0.0145, 0.012), 0.01],
    [box([0.082, 0.291, 0.437], [0.0105, 0.012, 0.018], 0.005, [X, norm([0, 0.8, 0.6]), norm([0, -0.6, 0.8])]), 0.008],
    [cap([0.069, 0.272, 0.424], [0.063, 0.268, 0.428], 0.011, 0.009), 0.008],
  ])
  put(body, mesh(mech, [0.045, 0.23, 0.39], [0.1, 0.345, 0.475], c(2)), 'mech', PART.dark, all, soft)
  for (const x of [0.0385, 0.0525]) { const f = aero([x, 0.27, 0.428], [x, 0.193, 0.392], 0.0145, 0.0135, 0.003, 0.003); put(body, mesh((a, y, z) => smax(f(a, y, z), abs(a - x) - 0.0012, 0.0005), [x - 0.006, 0.17, 0.36], [x + 0.006, 0.292, 0.452], c(1.5)), 'mech', PART.dark, null, soft) }
  for (const [y, z] of [[0.27, 0.428], [0.193, 0.392]]) put(body, shift(gear(13, 0.0195, 0.0045, 0.0014, 0, 0.0016), [0.0455, y, z]), 'mech', PART.dark, null, { ao: 0.9 })
  put(body, mesh(join([box([0.0455, 0.3905, 0.012], [0.0065, 0.009, 0.026], 0.002, [X, norm([0, 1, -0.12]), norm([0, 0.12, 1])]), [box([0.042, 0.418, 0.032], [0.014, 0.013, 0.013], 0.005), 0.01], [cap([0.02, 0.42, 0.05], [0.04, 0.418, 0.036], 0.007, 0.008), 0.008]]), [0.01, 0.36, -0.03], [0.07, 0.45, 0.075], c(2)), 'mech', PART.dark, all, soft)
  // Bottles and cages. a: the middle of the foot. u: up the bottle. k: away from the tube.
  const flask = []
  const bottle = (a, u, k, into) => {
    const f = (p) => add(a, add([p[2], 0, 0], add(mul(u, p[0]), mul(k, p[1]))))
    // lathe gives [x, y, z] with x along the turn: x goes up the bottle.
    const prof = [[0.0005, 0], [0.033, 0], [0.0365, 0.004], [0.0365, 0.088], [0.0335, 0.095], [0.0335, 0.109], [0.0365, 0.116], [0.0365, 0.143], [0.034, 0.149]]
    const cp = [[0.0345, 0.149], [0.0345, 0.163], [0.03, 0.169], [0.013, 0.174], [0.0115, 0.189], [0.0085, 0.193], [0.0005, 0.193]]
    put(into, moved(lathe(prof, 28), f), 'bottle', PART.bottle, all, { far: 0.06 })
    put(into, moved(lathe(cp, 24), f), 'bottle', PART.dark)
    put(body, sweep([[-0.003, -0.0405, 0], [0.05, -0.0425, 0], [0.12, -0.0405, 0]].map(f), [0.011, 0.0025], 6, false, k), 'cage', PART.carbon)
    for (const s of [-1, 1]) {
      const wing = (h) => Array.from({ length: 13 }, (_, i) => { const t = i / 12, g = -PI / 2 + s * t * 2.35; return f([h + t * 0.03 - 0.012 * sin(t * PI), sin(g) * 0.0385, cos(g) * 0.0385]) })
      put(body, sweep(wing(0.082), (t) => [0.0016, 0.0085 - t * 0.0045], 6, false, u), 'cage', PART.carbon)
      put(body, sweep(wing(0.022), (t) => [0.0016, 0.0055 - t * 0.003], 6, false, u), 'cage', PART.carbon)
    }
  }
  const du = norm(sub(down.b, down.a)), su = norm(sub(SEAT, [0, 0.28, 0.004]))
  const dn = [0, -du[2], du[1]], sn = [0, su[2], -su[1]]
  bottle(add(add(down.a, mul(du, 0.19)), mul(dn, 0.077)), du, dn, flask)
  bottle(add(add([0, 0.28, 0.004], mul(su, 0.215)), mul(sn, 0.07)), su, sn, body)

  // Bars.
  put(bar, mesh((x, y, z) => cockpitD(abs(x), y, z), [-0.225, 0.85, -0.545], [0.225, 0.96, -0.36], c(2.4)), 'cockpit', PART.carbon, all, soft)
  const line = curve(dropLine, 5), tt = tag(sweep(line, 0.0157, 14), 'tape', PART.tape)
  // How far along the bar: the wraps are drawn from it.
  let run = 0
  for (let i = 0; i < line.length; i++) { if (i) run += hypot(...sub(line[i], line[i - 1])); for (let q = 0; q < 14; q++) tt.T[(i * 14 + q) * 4 + 2] = Math.round(clamp(run / 0.4, 0, 1) * 255) }
  bar.push(tt, { ...tt, ...mir(tt) })
  for (const g of both(sweep([[0.225, 0.802, -0.476], [0.2252, 0.802, -0.472]], 0.0135, 12))) put(bar, g, 'plug', PART.dark)
  for (const [f, part, lo, hi, mm] of [[hoodD, PART.black, [0.18, 0.89, -0.7], [0.235, 1.0, -0.54], 2.2], [lever, PART.dark, [0.19, 0.815, -0.695], [0.232, 0.96, -0.63], 1.8], [paddle, PART.dark, [0.2, 0.86, -0.67], [0.23, 0.93, -0.64], 1.8]]) for (const g of both(mesh(f, lo, hi, c(mm)))) put(bar, g, 'cockpit', part, null, soft)
  // Out-front mount and the computer. Its screen is drawn live by the page.
  put(bar, mesh(join([box([0, 0.9485, -0.578], [0.0255, 0.0075, 0.0425], 0.006, [X, norm([0, 0.97, 0.24]), norm([0, -0.24, 0.97])]), [cap([0, 0.934, -0.52], [0, 0.938, -0.575], 0.006, 0.008), 0.004]]), [-0.035, 0.915, -0.635], [0.035, 0.97, -0.505], c(2)), 'computer', PART.black, null, soft)

  // Cranks: the right one carries the rings. Drawn pointing up; the page turns them.
  const crank = [], left = [], pedal = [], link = []
  const arm = (s) => {
    const f = join([
      cap([0.064 * s, 0, 0], [0.0665 * s, 0.05, 0], 0.0165, 0.0115),
      [cap([0.0665 * s, 0.05, 0], [0.0745 * s, 0.168, 0], 0.0115, 0.0098), 0.02],
      [rod([0.0745 * s, R.CRANK, 0], 0.0135, 0.0065, 0.003), 0.012],
      [rod([0.06 * s, 0, 0], 0.0195, 0.01, 0.003), 0.01],
    ])
    return (x, y, z) => smax(f(x, y, z), abs(x * s - 0.0655 - 0.055 * max(0, y - 0.02)) - 0.0082, 0.004)
  }
  const ARMS = [0.72, 2.42, 3.86, 5.56]
  const spider = join(ARMS.map((a) => aero([0.053, 0, 0], [0.0505, cos(a) * 0.071, sin(a) * 0.071], 0.015, 0.0082, 0.006, 0.0036)), 0.008), armR = arm(1)
  put(crank, mesh((x, y, z) => smin(armR(x, y, z), spider(x, y, z), 0.008), [0.04, -0.09, -0.09], [0.09, 0.195, 0.09], c(2)), 'crank', PART.dark, null, soft)
  put(crank, gear(52, 0.1045, 0.078, 0.0012, 0.0465), 'ring', PART.dark, null, { ao: 0.95, tint: (x, y, z) => [smooth(0.099, 0.101, hypot(y, z)), 0] })
  put(crank, lathe([[0.0785, 0.0448], [0.0975, 0.0448], [0.0975, 0.0492], [0.0785, 0.0482]], 56), 'ring', PART.dark)
  put(crank, gear(36, 0.0725, 0.052, 0.0012, 0.0392), 'ring', PART.metal, null, { ao: 0.6 })
  for (const a of ARMS) put(crank, shift(lathe([[0.0045, 0.052], [0.0045, 0.0565], [0.0005, 0.0565]], 10), [0, cos(a) * 0.069, sin(a) * 0.069]), 'ring', PART.metal)
  put(crank, lathe([[0.0105, 0.066], [0.0105, 0.0755], [0.006, 0.0762], [0.0005, 0.0745]], 18), 'ring', PART.metal)
  put(left, mesh(arm(-1), [-0.09, -0.035, -0.035], [-0.045, 0.195, 0.035], c(2)), 'crank', PART.dark, null, soft)
  // A pedal: it stays with the shoe.
  put(pedal, mesh(join([cap([-0.03, 0, 0], [0.032, 0, 0], 0.0075, 0.006), [box([0.004, -0.001, 0.004], [0.031, 0.0062, 0.0245], 0.004), 0.006], [box([0, 0.002, -0.03], [0.02, 0.0045, 0.014], 0.004), 0.008]]), [-0.045, -0.02, -0.055], [0.05, 0.02, 0.045], c(2)), 'pedal', PART.dark, null, soft)
  // One link of the chain: two plates and a roller.
  for (const s of [-1, 1]) put(link, sweep([[s * 0.0024, 0, -0.0088], [s * 0.0024, 0, -0.0062], [s * 0.0024, 0, 0], [s * 0.0024, 0, 0.0062], [s * 0.0024, 0, 0.0088]], (t) => [0.0005, t < 0.1 || t > 0.9 ? 0.0016 : t > 0.4 && t < 0.6 ? 0.0031 : 0.0042], 6), 'link', PART.metal)
  put(link, shift(lathe([[0.0005, -0.0027], [0.0026, -0.0027], [0.0026, 0.0027], [0.0005, 0.0027]], 6), [0, 0, 0.0063]), 'link', PART.metal, null, { ao: 0.5 })
  return { frame: body, flask, bar, front50: wheel(0.05, false), rear50: wheel(0.05, true), front32: wheel(0.03, false), rear32: wheel(0.03, true), crank, left, pedal, link }
}
