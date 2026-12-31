// Hair, beards and brows. Under everything a soft coat that holds the shape; over it, locks laid one by one the way hair grows.
// Head axes, meters: x to the rider's left or right, y up, -z forward.
import * as K from './head.mjs'
import * as R from '../../src/world/figure/rig.ts'
import { clamp, lerp, smooth, smax, smin, mesh, open, moved, ell } from './sdf.mjs'
const { add, sub, mul, dot, cross, norm, PART } = R
const { abs, max, min, hypot, sin, cos, atan2, PI, floor, sqrt, sign, round } = Math

const fract = (v) => v - floor(v)
export const rnd = (i, s) => fract(sin(i * 127.1 + s * 311.7 + 74.7) * 43758.5453)
const grad = (f, p, e = 5e-4) => { const [x, y, z] = p; return norm([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]) }
const land = (f, p, n = 4) => { for (let i = 0; i < n; i++) { const d = f(...p); if (abs(d) < 4e-5) break; p = sub(p, mul(grad(f, p), clamp(d, -0.01, 0.01))) } return p }
const mixv = (a, b, t) => a.map((v, i) => lerp(v, b[i], t))
const away2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

// ---------- a pile of locks ----------
const { LOCK, BLOCK, BROW } = R
const pile = (cover) => ({ P: [], N: [], T: [], I: [], S: [], cov: cover ? [] : null })
/** The same hair for the road: about one lock in `every`, wider, with half the steps. Seen from a few meters it is the same head of hair. */
function light(G, every = 2.5, wider = 1.5) {
  const S = G.S; if (S.some((s) => s[2])) { const thin_ = { ...G, S: S.filter((s) => !s[2]) }, L = light(thin_, every, wider); for (const [at, n, m] of S) if (m) sparse(G, L, at, n, m); return L }
  const L = pile(), row = (from, v) => [0, 1, 2].map((q) => G[v].slice(from + q * (v === 'T' ? 4 : 3), from + (q + 1) * (v === 'T' ? 4 : 3)))
  G.S.forEach(([at, n], i) => {
    if (fract(i * 0.61803 + 0.2) > 1 / every) return
    const keep = []; for (let k = 0; k < n; k += n > 3 ? 2 : 1) keep.push(k)
    const start = L.P.length / 3
    for (const k of keep) {
      const a = at + k * 3, [l, c, r] = row(a * 3, 'P')
      L.P.push(...c.map((x, q) => x + (l[q] - x) * wider), ...c, ...c.map((x, q) => x + (r[q] - x) * wider))
      for (const m of row(a * 3, 'N')) L.N.push(...m); for (const m of row(a * 4, 'T')) L.T.push(...m)
    }
    const end = at + n * 3; L.P.push(...G.P.slice(end * 3, end * 3 + 3)); L.N.push(...G.N.slice(end * 3, end * 3 + 3)); L.T.push(...G.T.slice(end * 4, end * 4 + 4))
    keep.forEach((_, i) => { const a = start + i * 3, b = a + 3; if (i === keep.length - 1) L.I.push(a, b, a + 1, a + 1, b, a + 2); else L.I.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2) })
  })
  return L
}
/** A wide sheet with half the steps each way. */
function sparse(G, L, at, n, m) {
  const I = [], start = L.P.length / 3, J = [0, (m - 1) / 2, m - 1]; for (let i = 0; i <= n; i += i + 2 > n && i < n ? n - i : 2) I.push(i)
  for (const i of I) for (const j of J) { const v = at + i * m + j; for (let q = 0; q < 3; q++) { L.P.push(G.P[v * 3 + q]); L.N.push(G.N[v * 3 + q]) } for (let q = 0; q < 4; q++) L.T.push(G.T[v * 4 + q]) }
  for (let i = 0; i < I.length - 1; i++) for (let j = 0; j < 2; j++) { const a = start + i * 3 + j, b = a + 3; L.I.push(a, b, a + 1, a + 1, b, b + 1) }
}
/** A tapered strip with a rounded back, so it catches light like a lock and not like paper. u runs across, v from root to tip. */
function strip(G, C, N, wide, id, { belly = 0.34, tuck = 0.4, roll = 1.33, close = false, shade = () => 1, scene, lift = 0 } = {}) {
  const n = C.length - 1, at = G.P.length / 3
  G.S?.push([at, n])
  // A root sits inside the coat. It takes the light of the coat around it, or every lock would start with a dark point.
  const put = (p, m, u, v) => { const o = scene ? open(scene, ...(lift && v < 0.4 ? add(p, mul(m, lift * (1 - v / 0.4))) : p), ...m, 0.05) : 1; G.P.push(...p); G.N.push(...m); G.T.push(id, round(255 * clamp(o * shade(v), 0.04, 1)), round(u * 255), round(v * 255)) }
  for (let i = 0; i <= n; i++) {
    const t = i / n, T = norm(sub(C[min(n, i + 1)], C[max(0, i - 1)])), g = norm(sub(N[i], mul(T, dot(N[i], T)))), B = cross(g, T), w = wide(t)
    if (i === n) { put(C[n], g, 0.5, 1); break }
    put(sub(sub(C[i], mul(B, w)), mul(g, w * tuck)), norm(sub(g, mul(B, roll))), 0, t)
    put(add(C[i], mul(g, w * belly)), g, 0.5, t)
    put(sub(add(C[i], mul(B, w)), mul(g, w * tuck)), norm(add(g, mul(B, roll))), 1, t)
  }
  for (let i = 0; i < n; i++) {
    const a = at + i * 3, b = a + 3
    if (i === n - 1) { G.I.push(a, b, a + 1, a + 1, b, a + 2); if (close) G.I.push(a, a + 2, b); break }
    G.I.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2)
    if (close) G.I.push(a, a + 2, b, a + 2, b + 2, b)
  }
}
const taper = (half, root = 0.45, by = 0.36) => (t) => half * lerp(root, 1, smooth(-0.04, by, t)) * max(0, 1 - t ** 2.2) ** 0.85
/** How far hair keeps from the ear. In front the ear runs smoothly into the face, so there it needs more room. */
const earGap = (p) => lerp(0.0034, 0.0068, smooth(0.016, 0.006, p[2]) * smooth(0.036, 0.022, p[1]))
/** Walks from a root over the surface, the way `way` says, and lays a lock along that path. */
function lay(G, base, root, o) {
  const { way, len, half, id, seed = 0, rise = 0.0015, tip = 0.001, sink = -0.0012, turn = 0, wave = 0, cling = 1, drop = null, rootW = 0.45 } = o, n = o.n ?? clamp(round(len / 0.0062), 4, 13)
  let p = land(base, root, 6), g = grad(base, p)
  const C = [], N = [], ds = len / n, ears = o.ears ?? true; let cut = false, atEar = false
  for (let i = 0; i <= n; i++) {
    if (ears && i && abs(p[0]) > 0.05 && K.ear(abs(p[0]), p[1], p[2]) < earGap(p)) { atEar = true; break }
    // Combed hair never lies out over the forehead.
    if (o.keep && i && p[1] > -0.02 && p[2] < 0.004 && line(p) > (p[2] < -0.045 && p[1] > 0.06 ? 0.0002 : 0.0012)) { cut = true; break }
    if (o.stay !== undefined && i && p[1] > 0.008 && line(p) > o.stay) { cut = true; break }
    if (o.within && i && !o.within(p)) { cut = true; break }
    const t = i / n
    g = norm(add(mul(g, 0.35), mul(grad(base, p), 0.65)))
    C.push(add(p, mul(g, t < 0.4 ? lerp(sink, rise, smooth(0, 0.4, t)) : lerp(rise, tip, smooth(0.4, 1, t))))); N.push(g)
    if (i === n) break
    let d = way(p, t); d = sub(d, mul(g, dot(d, g))); if (hypot(...d) < 1e-4) d = cross(g, [1, 0, 0]); d = norm(d)
    const a = turn + wave * sin(t * 5.2 + seed * 6.28), b = cross(g, d); d = add(mul(d, cos(a)), mul(b, sin(a)))
    let q = add(p, mul(d, ds)); const l = land(base, q, 4), c = typeof cling === 'function' ? cling(t) : cling
    p = c >= 1 ? l : mixv(q, l, c); if (drop) p = add(p, mul(drop, ds * t * t))
  }
  // Right above the ear there is only room for a short one.
  if (atEar && C.length < 5 && !o.short) { const l = ds * (C.length - 0.4) - 0.0022; if (l > 0.0035) lay(G, base, root, { ...o, len: l, n: 4, half: min(half * 0.7, l * 0.24), rise: min(rise, 0.0009), tip: 0.0003, wave: 0, turn: turn * 0.5, short: true }); return }
  // One that was cut off right after it began would lie there as a speck.
  if (cut && C.length < n * (o.stay !== undefined ? 0.7 : 0.5)) return
  if (C.length > 3 || (C.length > 2 && C.length > n)) {
    const wide_ = taper(half * (C.length > n ? 1 : 0.6), rootW), m = C.length - 1
    // A lock never lies over the edge of the ear.
    const fit = ears ? C.map((c) => (abs(c[0]) > 0.045 ? max(0.0004, (K.ear(abs(c[0]), c[1], c[2]) - earGap(c) * 0.62) * 0.8) : 1)) : null, wide = fit ? (t) => min(wide_(t), fit[round(t * m)]) : wide_
    strip(G, C, N, wide, id, { ...o, lift: o.lift ?? 0.0007 - sink })
    // Remember what this lock covers.
    if (G.cov) for (let i = 0; i < m; i++) for (const f of [0, 0.5]) { const w = wide((i + f) / m) * 0.82, q = mixv(C[i], C[i + 1], f); if (w > 0.0006) G.cov.push([q[0], q[1], q[2], w * w]) }
  }
}
const ACROSS = [-1, -0.52, 0, 0.52, 1], earF = (x, y, z) => K.ear(abs(x), y, z)
/** A broad sheet of combed hair. It follows the head across its width too, so a few dozen of them make a whole cut, the way a comb leaves it. */
function sheet(G, base, root, o) {
  const { way, len, half, id, seed = 0, turn = 0, wave = 0, rise = 0.0028, tip = 0.0036, sink = -0.003, arch = 0.2, roll = 0.55, rootW = 0.72, tipW = 0.62, over = 0.0016, shade = () => 1, scene } = o, n = o.n ?? clamp(round(len / 0.0058), 6, 15)
  let p = land(base, root, 6), g = grad(base, p); const C = [p], D = [g], ds = len / n
  for (let i = 1; i <= n; i++) {
    const t = (i - 1) / n
    let d = way(p, t); d = sub(d, mul(g, dot(d, g))); if (hypot(...d) < 1e-4) d = cross(g, [1, 0, 0]); d = norm(d)
    const a = turn + wave * sin(t * 4.4 + seed * 6.28), b = cross(g, d); d = add(mul(d, cos(a)), mul(b, sin(a)))
    // It parts round the ear instead of running into it.
    if (abs(p[0]) > 0.05) { const e = K.ear(abs(p[0]), p[1], p[2]) - earGap(p); if (e < 0.014) d = norm(add(d, mul(grad(earF, p), 1.25 * smooth(0.014, 0.002, e)))) }
    p = land(base, add(p, mul(d, ds)), 4)
    if (p[2] > 0.018 && p[1] < 0.004 && line(p) > -0.0035) break
    if (abs(p[0]) > 0.05 && K.ear(abs(p[0]), p[1], p[2]) < earGap(p) + 0.002) break
    if (p[1] > -0.02 && p[2] < 0.004 && line(p) > 0.0004) break
    if (o.within && !o.within(p)) break
    g = norm(add(mul(g, 0.35), mul(grad(base, p), 0.65))); C.push(p); D.push(g)
  }
  const m = C.length - 1, M = ACROSS.length; if (m < max(3, n * (o.least ?? 0.5))) return false
  const Q = [], H = [], at = G.P.length / 3, short = m / n, floor_ = o.stack ? o.stack(C, half) : 0
  for (let i = 0; i <= m; i++) {
    const t = i / m, T = norm(sub(C[min(m, i + 1)], C[max(0, i - 1)])), B = norm(cross(D[i], T)), c = C[i], ax = abs(c[0])
    let W = half * lerp(0.7, 1, short) * lerp(rootW, 1, smooth(0, 0.32, t)) * lerp(1, tipW, smooth(0.60, 1, t))
    if (ax > 0.045) W = min(W, max(0.0012, (K.ear(ax, c[1], c[2]) - earGap(c) * 0.62) * 0.8))
    if (c[1] > -0.01 && c[2] < 0.01) W = min(W, max(0.0022, -line(c) + (typeof over === 'function' ? over(c) : over)))
    const up = t < 0.42 ? lerp(sink, rise, smooth(0, 0.42, t)) : lerp(rise, tip, smooth(0.70, 1, t)), high = floor_ * smooth(0.02, 0.24, t) * lerp(1, 0.55, smooth(0.72, 1, t)), arc = W * arch * smooth(-0.1, 0.3, t)
    for (const s of ACROSS) { const q = land(base, add(c, mul(B, s * W)), 4), h = grad(base, q); Q.push(add(q, mul(h, up + high + arc * (0.55 - s * s)))); H.push([h, B, s]) }
  }
  G.S?.push([at, m, M])
  for (let i = 0; i <= m; i++) for (let j = 0; j < M; j++) {
    const v = i * M + j, a = sub(Q[min(m, i + 1) * M + j], Q[max(0, i - 1) * M + j]), b = sub(Q[i * M + min(M - 1, j + 1)], Q[i * M + max(0, j - 1)]), [h, B, s] = H[v], t = i / m
    let N = norm(cross(b, a)); if (dot(N, h) < 0) N = mul(N, -1); N = norm(add(N, mul(B, s * roll * 0.6)))
    const q = Q[v], from = t < 0.4 ? add(q, mul(h, (0.0008 - sink) * (1 - t / 0.4))) : q
    G.P.push(...q); G.N.push(...N); G.T.push(id, round(255 * clamp(open(scene, ...from, ...N, 0.05) * shade(t), 0.04, 1)), round(127.5 * (s + 1)), round(255 * t))
  }
  for (let i = 0; i < m; i++) for (let j = 0; j < M - 1; j++) { const a = at + i * M + j, b = a + M; G.I.push(a, b, a + 1, a + 1, b, b + 1) }
  return true
}
/** Hands every sheet the lowest level that no sheet next to it has. */
function stacker(step) {
  const placed = []
  return (C, half) => {
    const mine = C.filter((_, i) => i % 2 === 0), taken = new Map()
    for (const p of placed) { let d = 1; for (const a of mine) for (const b of p.C) d = min(d, away2(a, b)); const r = (half + p.half) * 0.92; if (d < r * r) taken.set(p.level, 1) }
    let level = 0; while (taken.has(level) && level < 6) level++
    if (level === 6) level = placed.length % 6
    placed.push({ C: mine, half, level }); const c = C[floor(C.length / 2)]; return level * step(c)
  }
}
/** Where one sheet lies over another, the one below is in its shade. */
function settle(G, R = 0.0078, dark = 0.46, much = 0.50) {
  const cells = new Map(), key = (x, y, z) => (floor(x / R) * 73856093) ^ (floor(y / R) * 19349663) ^ (floor(z / R) * 83492791), P = G.P
  G.S.forEach(([at, n, m], s) => { const end = m ? (n + 1) * m : n * 3 + 1; for (let i = 0; i < end; i++) { const v = at + i, k = key(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(v, s) } })
  G.S.forEach((S, s) => {
    const [at, n, m] = S; if (!m || S[3]) return; S[3] = 1
    for (let v = at; v < at + (n + 1) * m; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], a = G.N[v * 3], b = G.N[v * 3 + 1], c = G.N[v * 3 + 2], seen = new Set(); let o = 0
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const K_ = key(x + i * R, y + j * R, z + k * R); if (seen.has(K_)) continue; seen.add(K_); const l = cells.get(K_); if (!l) continue; for (let q = 0; q < l.length; q += 2) { if (l[q + 1] === s) continue; const w = l[q], dx = P[w * 3] - x, dy = P[w * 3 + 1] - y, dz = P[w * 3 + 2] - z, r = hypot(dx, dy, dz); if (r > R) continue; const h = dx * a + dy * b + dz * c; if (h > 0.0003) o += (1 - r / R) * smooth(0.0003, 0.0018, h) } }
      G.T[v * 4 + 1] = round(G.T[v * 4 + 1] * lerp(1, dark, clamp(o * much, 0, 1)))
    }
  })
}
/** Lays more hair wherever the coat still shows through. */
function fill(G, base, scene, way, tag, ok, make) {
  scatter(base, ok, () => 0.0042, undefined, tag).forEach((p, i) => {
    const on = add(p, mul(grad(base, p), 0.0015))
    for (const c of G.cov) if ((c[0] - on[0]) ** 2 + (c[1] - on[1]) ** 2 + (c[2] - on[2]) ** 2 < c[3] + 6e-6) return
    const r = (s) => rnd(i, s + 520), o = make(p, r)
    // Start a little way up the stream, so the middle of the lock lands on the gap.
    let q = p; for (let k = 0; k < 4; k++) { const g = grad(base, q); let d = way(q, 0); d = sub(d, mul(g, dot(d, g))); if (hypot(...d) < 0.05) break; q = land(base, sub(q, mul(norm(d), o.len * 0.075)), 3) }
    lay(G, base, ok(q) ? q : p, { way, scene, seed: r(9), id: shade16(r(8)), shade: () => lerp(0.84, 1, r(3)), ...o })
  })
}
/** Evenly spread points on a surface, seen from `c`. gap: how far apart, and it may vary. */
const DIRS = Array.from({ length: 9000 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 9000, r = sqrt(1 - y * y), a = i * 2.399963; return [r * cos(a), y, r * sin(a), rnd(i, 9)] }).sort((a, b) => a[3] - b[3])
const cache = new Map()
function scatter(base, ok, gap, c = [0, 0.03, 0.012], tag = null) {
  let pts = tag && cache.get(tag)
  if (!pts) { pts = []; for (const [x, y, z] of DIRS) { let t = 0.17; for (let i = 0; i < 14; i++) { const d = base(c[0] + x * t, c[1] + y * t, c[2] + z * t); t -= d * 0.92; if (abs(d) < 1e-4) break } if (t > 0.02 && t < 0.2) pts.push([c[0] + x * t, c[1] + y * t, c[2] + z * t]) } if (tag) cache.set(tag, pts) }
  const out = []
  for (const p of pts) { if (!ok(p)) continue; const g = gap(p) ** 2; if (out.some((o) => away2(o, p) < g)) continue; out.push(p) }
  return out
}

/** Like scatter, but each point claims a long narrow patch along the way the hair runs. size: [along, across]. */
function rows(base, ok, way, size, tag, c = [0, 0.03, 0.012]) {
  scatter(base, () => false, () => 1, c, tag)
  const out = []
  for (const p of cache.get(tag)) {
    if (!ok(p)) continue
    const [L, W] = size(p); let clash = false
    for (const o of out) { const v = sub(p, o.p), r2 = dot(v, v), l = (L + o.L) / 2, w = (W + o.W) / 2; if (r2 > l * l && r2 > w * w) continue; const al = dot(v, o.d); if ((al * al) / (l * l) + max(0, r2 - al * al) / (w * w) < 1) { clash = true; break } }
    if (clash) continue
    const g = grad(base, p); let d = way(p, 0); d = norm(sub(d, mul(g, dot(d, g)))); out.push({ p, d, L, W })
  }
  return out.map((o) => o.p)
}

// ---------- the coats ----------
const line = (p) => K.grows(abs(p[0]), p[1], p[2]), lineC = (p) => K.growsCurls(abs(p[0]), p[1], p[2])
/** Which edge a cut follows. */
const edgeFor = (k) => (k === 'curls' ? K.growsCurls : K.grows)
const topOf = (y) => smooth(0.045, 0.1, y), frontOf = (p) => smooth(-0.015, -0.065, p[2]) * smooth(0.05, 0.08, p[1])
const PARTX = -0.056
const partAt = (x, y, z) => abs(x - PARTX) + 0.6 * max(0, z - 0.035) + 0.4 * max(0, 0.075 - y)
/** How thick the coat is. l: distance inside the hairline (minus is inside). */
/** The front of a quiff: steep where it leaves the forehead, then it rolls over evenly. */
const rollUp = (l, w = 0.027) => { const t = clamp(-l / w, 0, 1); return 1 - (1 - t) ** 2 }
/** Under the curls the sides are faded: from this height down the hair is only a shadow on the skin. The skin paint knows the same line. */
const fadeY = K.curlY
/** How the curls stand up round the head, by the way they face from its middle: short over the forehead, highest on top. */
const puff = (x, y, z) => { const a = atan2(y - 0.045, -z); return 0.0290 + 0.0085 * smooth(0.90, 1.25, a) * smooth(2.25, 1.85, a) * smooth(0.062, 0.030, abs(x)) - 0.0225 * smooth(0.78, 0.36, a) + 0.0030 * smooth(2.10, 2.50, a) }
const COAT = {
  crop: (x, y, z, l) => { const k = topOf(y), a = abs(x); return (0.0016 + 0.0108 * smooth(0.05, 0.112, y) * (1 - 0.45 * smooth(0.035, 0.07, a)) + 0.0045 * smooth(-0.03, -0.075, z) * smooth(0.075, 0.1, y)) * smooth(0.001, lerp(-0.014, -0.02, k), l) },
  side: (x, y, z, l) => { const a = smooth(0.054, 0.104, y), f = smooth(-0.010, -0.066, z), right = smooth(PARTX - 0.002, PARTX + 0.012 + 0.016 * f, x), part = 1 - 0.38 * (1 - smooth(0.0005, 0.007, partAt(x, y, z))) * smooth(0.055, 0.08, y); return (0.0012 + a * lerp(0.0092, (0.0138 + 0.0108 * f - 0.0020 * smooth(0.0, 0.08, z)) * (1 - 0.62 * smooth(-0.010, 0.066, x)) * (1 + 0.34 * smooth(0.004, -0.030, x)), right)) * part * lerp(smooth(0.0012, -0.017, l), smooth(0.0022, -0.026, l), f * a) },
  back: (x, y, z, l) => { const a = smooth(0.054, 0.114, y), f = smooth(-0.004, -0.060, z); return (0.0012 + a * (0.0122 + 0.0150 * f * (1 - 0.4 * smooth(0.02, 0.06, abs(x))))) * lerp(smooth(0.0012, -0.018, l), smooth(0.0022, -0.030, l), f * a) },
  curls: (x, y, z, l) => (0.0014 + puff(x, y, z) * smooth(fadeY(z) - 0.003, fadeY(z) + 0.050, y) * (1 - 0.14 * smooth(0.035, 0.075, abs(x)))) * smooth(0.001, -0.016, l),
  long: (x, y, z, l) => (0.0018 + 0.0070 * smooth(0.05, 0.105, y)) * smooth(0.0012, -0.017, l),
  under: (x, y, z, l) => 0.0034 * smooth(0.001, -0.012, l),
}
/** The coat's outer surface. Past the hairline it is the skin itself, so locks can run on over it. */
const coated = (k, plus = 0) => (x, y, z) => { const ax = abs(x), b = K.skull(ax, y, z); if (b > 0.06 || b < -0.03) return b - 0.008; return b - COAT[k](x, y, z, edgeFor(k)(ax, y, z)) - plus }
const ridges = (k) => { const w = norm(K.HAIR[k].pole); return (x, y, z) => sin(x * 210 + sin(z * 60 + y * 40) * 1.6 + w[0] * 9) * 0.5 + sin(x * 460 + z * 130 + 2) * 0.25 }
const shell = (k, plus, back) => { const f = coated(k, plus), r = ridges(k); return (x, y, z) => { const d = f(x, y, z); if (d > 0.03 || d < -0.03) return d; const cut = edgeFor(k)(abs(x), y, z) + back; return k === 'under' ? smax(d, max(cut, y - 0.046), 0.002) : k === 'curls' ? smax(d - r(x, y, z) * 0.0005 * smooth(0, -0.012, cut), max(cut, fadeY(z) + 0.002 - y), 0.002) : smax(d - r(x, y, z) * 0.0005 * smooth(0, -0.012, cut), cut, 0.002) } }

// ---------- which way it runs ----------
const awayFrom = (pole) => { const w = norm(pole); return () => mul(w, -1) }
/** The strip of hair in front of the ear and above it, up to the corner of the forehead. */
const templeOf = (p) => smooth(0.014, -0.026, p[2]) * smooth(0.026, 0.05, p[1])
/** The very front, where hair stands up before it falls anywhere. */
const riseOf = (p) => smooth(-0.040, -0.074, p[2]) * smooth(0.058, 0.078, p[1])
const WAY = {
  crop: (() => { const w = mul(norm([0.12, 0.86, 0.5]), -1); const c0 = mul(w, -1); return (p) => { const d = mixv([w[0], -1, 0.12], w, smooth(0.02, 0.075, p[1])), c = norm(sub(p, [0, 0.03, 0.012])), m = dot(c, c0), k = smooth(0.80, 0.985, m); if (k <= 0) return d; const e = sub(d, mul(c, dot(d, c))); return add(e, mul(cross(c, e), 1.5 * k)) } })(),
  side: (p) => { const [x, y, z] = p, f = frontOf(p); if (x > PARTX) return mixv(mixv(mixv([1, 0, 0.42], [0.80, 0.34, 0.55], f), [0.72, 0.95, 0.5], riseOf(p)), mixv([0.05, -1, 0.42], [0.05, -0.30, 1], templeOf(p)), smooth(0.035, 0.07, x) * smooth(0.105, 0.06, y)); return mixv([-1, -0.15, 0.25], mixv([0, -1, 0.36], [0, -0.34, 1], templeOf(p)), smooth(0.045, 0.068, -x)) },
  back: (p) => mixv(mixv([0.62 + p[0] * 2.0, 0.10, 1], [p[0] * 0.6, lerp(-0.62, 0.14, templeOf(p)), 0.78], smooth(0.090, 0.050, p[1])), [1.05 + p[0] * 3.0, 1, 0.42], riseOf(p)),
  long: (p) => mixv(mixv(norm(sub([0, 0.0005, 0.115], p)), [p[0] * 6, 0.9, 0.7], smooth(-0.025, -0.07, p[2]) * smooth(0.02, 0.055, p[1])), norm(sub([(Math.sign(p[0]) || 1) * 0.0735, 0.050, 0.024], p)), smooth(0.012, -0.010, p[2]) * smooth(0.060, 0.042, p[1])),
  under: (p) => [0, -1, 0.34],
}
/** In front of the ear hair falls straight down. */
const downBurn = (f) => (p) => mixv(f(p), [0, -1, 0.24], smooth(0.050, 0.030, p[1]) * smooth(0.008, -0.006, p[2]))
WAY.side = downBurn(WAY.side); WAY.back = downBurn(WAY.back)
WAY.side2 = (p) => mixv(WAY.side(p), [p[0] * 1.4, -1, 0], smooth(0.012, 0.062, p[2]) * smooth(0.112, 0.085, p[1]))
/** Short hair turns out from the crown, then forward and a little to one side; at the sides it falls down and back. */
WAY.crop2 = (p) => { const s = smooth(0.082, 0.048, p[1]) * smooth(-0.075, -0.035, p[2]), d = WAY.crop(p), f = smooth(0.0, -0.06, p[2]) * smooth(0.06, 0.09, p[1]); return mixv(add(d, [0.62 * f, 0, 0]), [0, -1, lerp(0.42, 0.30, smooth(-0.02, 0.05, p[2]))], s) }
WAY.back2 = (p) => { const b = smooth(0.055, 0.085, p[2]); return mixv(WAY.back(p), [p[0] * 1.2, -1, 0], b) }

/** Eight shades of broad lock, then eight of fine short hair, which is drawn softer. */
const shade16 = (r, fine = false) => LOCK + (fine ? 8 : 0) + min(7, floor(r * 8))
/** How deep a root may sit: nothing right at the hairline, all of it a centimeter in. */
const deep = (p) => smooth(-0.001, -0.011, line(p))
/** Lower and flatter behind the ears than on top. */
const flat = (p) => smooth(0.0, 0.05, p[2]) * smooth(0.1, 0.06, p[1])
/** Inside the hairline, and at the neck well inside, so only the ends cross it. */
const inside = (p, by) => line(p) < -by - 0.0055 * smooth(-0.012, -0.03, p[1]) * smooth(0.0, 0.02, p[2])
/** Shorter at the neck. */
const napeOf = (p) => lerp(0.5, 1, smooth(-0.05, -0.012, p[1]) + smooth(0.02, -0.02, p[2]) * 0.8 > 1 ? 1 : smooth(-0.05, -0.012, p[1]) + smooth(0.02, -0.02, p[2]) * 0.8)
/** The sideburn: short and close, so it ends in one shape and not in stray strands. */
const burnOf = (p) => smooth(0.040, 0.018, p[1]) * smooth(0.006, -0.008, p[2])
/** Close to the front line hair is thin: locks there lie flat and narrow, so the edge is soft. */
const edgeOf = (p) => smooth(-0.017, -0.003, line(p)) * smooth(-0.02, 0.01, p[1])
/** Fringe hair gathers into soft points. Gives a number for the point a strand belongs to, and how far to the side that point is, -1 to 1. */
const tuft = (x, w = 0.0128) => { const at = (i) => (i + 0.5 + 0.42 * (rnd(i, 7) - 0.5)) * w, i = floor(x / w), c = [i - 1, i, i + 1].sort((a, b) => abs(at(a) - x) - abs(at(b) - x))[0]; return [rnd(c, 11), clamp((at(c) - x) / (w * 0.55), -1, 1)] }
/** The locks of each cut. */
const LOCKS = {
  crop(G, b, scene) {
    const way = WAY.crop2, nape = (p) => lerp(0.62, 1, smooth(-0.05, -0.015, p[1])), tag = 'crop'
    // Short all over: narrow locks that lie flat on the sides and stand a little on top.
    rows(b, (p) => inside(p, 0.0015) && !(p[1] < 0.022 && p[2] < 0.002), way, (p) => { const k = topOf(p[1]); return [lerp(0.0150, 0.0200, k), lerp(0.0052, 0.0074, k)] }, tag).forEach((p, i) => {
      const r = (s) => rnd(i, s), k = topOf(p[1]), f = frontOf(p)
      const full = lerp(0.0300, 0.0480, k) * (0.76 + 0.44 * r(1)) * nape(p) * lerp(1, 0.55, burnOf(p))
      // The nearer the front line the shorter, and a short lock is a narrow one: a wide one would look like a leaf.
      const len = p[2] < -0.015 && p[1] > 0.045 ? min(full, lerp(0.0085, 0.0030, smooth(0.040, 0.057, abs(p[0]))) + 0.0045 * r(5) - 1.12 * line(p)) : full
      lay(G, b, p, { way, scene, len, half: min(lerp(0.0038, 0.0060, k) * (0.68 + 0.62 * r(2)), 0.0004 + len * 0.13), rise: lerp(0.0005, 0.0019, k) * (0.45 + 1.0 * r(3)), tip: lerp(0.0006, 0.0034, k) * (0.4 + 0.9 * r(4)) + 0.0012 * f * r(5), sink: lerp(-0.0008, -0.0030, k) * deep(p), turn: (r(6) - 0.5) * lerp(0.22, 0.42, k), wave: (r(7) - 0.4) * lerp(0.16, 0.34, k), belly: lerp(0.18, 0.24, k), tuck: lerp(0.18, 0.26, k), roll: lerp(0.54, 0.78, k), seed: r(9) * 0.5, id: shade16(r(8), k < 0.25), shade: () => lerp(0.86, 1, r(3)) })
    })
    // The fringe: many fine strands brushed to one side in four layers, each finer than the one above, ending close to one soft line.
    for (const [q, lo, hi, L, gap, h0, h1, fan] of [[0, -0.0190, -0.0115, 0.0345, 0.0040, 0.0028, 0.0042, 0.24], [1, -0.0135, -0.0070, 0.0280, 0.0030, 0.0021, 0.0032, 0.30], [2, -0.0090, -0.0030, 0.0220, 0.0024, 0.0014, 0.0022, 0.40], [3, -0.0055, -0.0004, 0.0165, 0.0019, 0.0009, 0.0014, 0.50]]) rows(b, (p) => line(p) > lo && line(p) < hi && p[1] > 0.052 && p[2] < -0.022, way, () => [0.0082 - 0.0009 * q, gap], tag).forEach((p, i) => { const r = (s) => rnd(i, s + 20 + q * 9), sweep_ = 0.52 * smooth(0.078, 0.025, abs(p[0])), [near_, off] = tuft(p[0] + 0.42 * L * sweep_ + 0.0016 * (q % 2)); lay(G, b, p, { way: (v, t) => mixv(way(v), [sweep_ * lerp(1.25, 0.7, t) + 0.70 * off * smooth(0.25, 0.95, t) + (r(6) - 0.5) * fan * 0.7, -0.62, -1], 0.76), scene, len: L * (0.86 + 0.24 * r(1)) * lerp(1.06, 0.84, abs(off)) * (0.90 + 0.20 * near_) * lerp(1, 0.70, smooth(0.044, 0.058, abs(p[0]))), half: lerp(h0, h1, r(2)), rise: 0.0014 - 0.0003 * q + 0.0008 * r(3), tip: 0.0005 + 0.0009 * r(4), sink: -0.0016 + 0.0005 * q, wave: (r(7) - 0.5) * 0.22, seed: r(9), id: shade16(r(8), q > 1), n: 6, close: true, belly: 0.22, tuck: 0.2, roll: 0.7, shade: () => lerp(0.86, 1, r(3)) }) })
    // Down the temples to the ear: fine and short, so the side ends softly.
    for (const q of [0, 1, 2]) rows(b, (p) => line(p) > -0.0130 + 0.0045 * q && line(p) < -0.0070 + 0.0035 * q && p[1] <= 0.082 && p[1] > 0.012 && p[2] < 0.003 && (p[1] < 0.058 || abs(p[0]) > 0.040), way, () => [0.0062, 0.0021], tag).forEach((p, i) => { const r = (s) => rnd(i, s + 70 + q * 9); lay(G, b, p, { way, scene, len: (0.0160 - 0.0035 * q) * (0.66 + 0.55 * r(1)), half: 0.0008 + 0.0007 * r(2), rise: 0.0011 - 0.0003 * q + 0.0004 * r(3), tip: 0.0003 + 0.0005 * r(4), sink: -0.0005, turn: (r(6) - 0.5) * 0.36, wave: (r(7) - 0.5) * 0.2, seed: r(9), id: shade16(r(8), true), n: 4, close: true, belly: 0.2, tuck: 0.16, roll: 0.55, shade: () => lerp(0.9, 1.05, r(3)) }) })
    fill(G, b, scene, way, tag, (p) => line(p) < -0.010 && !(p[1] < 0.022 && p[2] < 0.002), (p, r) => { const k = topOf(p[1]); return { len: lerp(0.026, 0.036, k) * (0.75 + 0.45 * r(1)) * nape(p), half: lerp(0.0036, 0.0050, k) * (0.75 + 0.5 * r(2)), rise: 0.0008, tip: 0.0011, sink: -0.0020, turn: (r(6) - 0.5) * 0.24, belly: 0.2, tuck: 0.22, roll: 0.62 } })
    burns(G, b, scene, tag); ears(G, b, scene, way, tag); rims(G, b, scene, tag)
    scatter(b, (p) => line(p) < -0.02 && p[1] > 0.08, () => 0.021, undefined, tag).forEach((p, i) => { const r = (s) => rnd(i, s + 40); lay(G, b, p, { way, scene, len: 0.026 + 0.014 * r(1), half: 0.0010 + 0.0007 * r(2), rise: 0.0030, tip: 0.0038 + 0.0030 * r(4), turn: (r(6) - 0.5) * 1.0, seed: r(9), id: shade16(r(8), true), n: 5, close: true }) })
  },
  side(G, b, scene) {
    const way = WAY.side2, tag = 'side', bigAt = (p) => topOf(p[1]) * smooth(PARTX - 0.002, PARTX + 0.006, p[0]), over = (p) => lerp(0.0008, 0.0040, topOf(p[1]))
    combed(G, b, scene, way, tag, { bigAt, over, ok: (p) => partAt(...p) > 0.0012, len: [0.064, 0.092], half: [0.0110, 0.0150], front: { z: -0.03, gap: [0.024, 0.0130], len: 0.074, half: 0.0128, turn: 0.20, root: 0.74 } })
    burns(G, b, scene, tag, 0.040, 0.0085); ears(G, b, scene, way, tag, 0.0038)
    sprouts(G, b, scene, way, tag, 0.0095)
  },
  back(G, b, scene) {
    const way = WAY.back2, tag = 'back', bigAt = (p) => topOf(p[1]), over = (p) => lerp(0.0008, 0.0040, topOf(p[1]))
    combed(G, b, scene, way, tag, { bigAt, over, ok: () => true, from: (p) => p[1] > 0.066 && p[2] < -0.030 ? 0.0210 : 0, len: [0.070, 0.112], half: [0.0116, 0.0164], gap: 0.060, front: { z: -0.03, gap: [0.024, 0.0150], len: 0.086, half: 0.0150, turn: 0.22, arch: 0.13, root: 0.74 } })
    burns(G, b, scene, tag, 0.040, 0.0085); ears(G, b, scene, way, tag, 0.0038)
    sprouts(G, b, scene, way, tag, 0.0095)
  },
  curls(G, b, scene) {
    const line = lineC
    // Small springs that stand off the scalp, each turned its own way, packed until they touch. None hangs alone on the forehead.
    const hangs = (p, C) => p[1] > 0.055 && p[2] < -0.045 && C.some((c) => line(c) > 0.0012)
    // Longer, looser twists among them, so no two patches look alike.
    scatter(b, (p) => line(p) < -0.004 - 0.005 * smooth(-0.02, -0.05, p[2]) && p[1] > fadeY(p[2]) + 0.005 + 0.004 * smooth(-0.03, 0.0, p[2]), () => 0.0112, undefined, 'curls').forEach((p, i) => {
      const r = (s) => rnd(i, s + 300), k = smooth(fadeY(p[2]), fadeY(p[2]) + 0.036, p[1]), g = grad(b, p), e = norm(cross(g, norm([r(1) - 0.5, r(2) - 0.5, r(3) - 0.5]))), a = norm(add(cross(g, e), mul(g, 0.9 * (r(9) - 0.25))))
      const rad = lerp(0.0036, 0.0064, k) * (0.72 + 0.56 * r(4)) * lerp(0.55, 1, smooth(-0.003, -0.015, line(p))), turns = 1.15 + 1.05 * r(5), n = 12, C = [], N = [], c0 = add(p, mul(g, rad * 0.75 + 0.0016 * r(6))), from = -2.4 + 1.6 * r(10), pitch = lerp(1.9, 3.7, r(11))
      for (let q = 0; q <= n; q++) { const t = q / n, ph = from + t * turns * 2 * PI, o = add(mul(e, cos(ph)), mul(g, sin(ph))); C.push(add(add(c0, mul(o, rad * (1 - 0.42 * t))), mul(a, (t - 0.45) * rad * pitch))); N.push(norm(add(o, mul(g, 0.25)))) }
      if (hangs(p, C)) return
      strip(G, C, N, (t) => lerp(0.0019, 0.0033, k) * (0.75 + 0.6 * r(7)) * (1 - t ** 3) ** 0.8 * lerp(0.6, 1, smooth(0, 0.22, t)), shade16(r(8)), { belly: 0.6, tuck: 0.42, scene, shade: () => lerp(0.92, 1.22, r(12)) })
    })
    scatter(b, (p) => line(p) < -0.003 - 0.003 * smooth(-0.02, -0.05, p[2]) && p[1] > fadeY(p[2]) + 0.001 + 0.005 * smooth(-0.03, 0.0, p[2]), (p) => lerp(0.0056, 0.0080, topOf(p[1])), undefined, 'curls').forEach((p, i) => {
      const r = (s) => rnd(i, s), k = smooth(fadeY(p[2]) - 0.006, fadeY(p[2]) + 0.032, p[1]), g = grad(b, p), e = norm(cross(g, norm([r(1) - 0.5, r(2) - 0.5, r(3) - 0.5]))), a = norm(add(cross(g, e), mul(g, 0.5 * (r(9) - 0.35))))
      const rad = lerp(0.0028, 0.0061, k) * (0.78 + 0.5 * r(4)) * lerp(0.6, 1, smooth(-0.002, -0.012, line(p))), turns = 1.05 + 0.45 * r(5), n = 9, C = [], N = [], c0 = add(p, mul(g, rad * 0.42 + 0.0028 * r(6) - 0.0014)), from = -2.4 + 0.9 * r(10)
      for (let q = 0; q <= n; q++) { const t = q / n, ph = from + t * turns * 2 * PI, o = add(mul(e, cos(ph)), mul(g, sin(ph))); C.push(add(add(c0, mul(o, rad * (1 - 0.34 * t))), mul(a, (t - 0.45) * rad * 1.7))); N.push(norm(add(o, mul(g, 0.2)))) }
      if (hangs(p, C)) return
      strip(G, C, N, (t) => lerp(0.0015, 0.0028, k) * (0.8 + 0.5 * r(7)) * (1 - t ** 3) ** 0.8 * lerp(0.6, 1, smooth(0, 0.22, t)), shade16(r(8)), { belly: 0.6, tuck: 0.42, scene, shade: () => lerp(0.74, 1, r(6)) })
    })
  },
  long(G, b, scene) {
    const way = WAY.long, tag = 'long', far = (p) => hypot(p[0], p[1], p[2] - 0.115)
    combed(G, b, scene, way, tag, { bigAt: (p) => 0.35 * topOf(p[1]), over: (p) => lerp(0.0012, 0.0030, topOf(p[1])), ok: (p) => far(p) > 0.030 && !(p[1] < 0.018 && p[2] < 0.006), cap: (p) => far(p) * 0.94, from: (p) => p[1] > 0.066 && p[2] < -0.030 ? 0.0120 : 0, len: [0.074, 0.100], half: [0.0098, 0.0122], gap: 0.050, front: { z: -0.012, gap: [0.024, 0.0126], len: 0.080, half: 0.0112, turn: 0.10, arch: 0.10, root: 0.76 } })
    ears(G, b, scene, way, tag, 0.0030)
    sprouts(G, b, scene, way, tag, 0.0095)
  },
  under(G, b, scene) {
    rows(b, (p) => line(p) < -0.0012 && p[1] < 0.044 && !(p[1] < 0.03 && p[2] < 0.002), WAY.under, () => [0.0105, 0.0036], 'under').forEach((p, i) => { const r = (s) => rnd(i, s); lay(G, b, p, { way: WAY.under, scene, len: 0.0205 * (0.72 + 0.5 * r(1)) * napeOf(p), half: 0.0026 * (0.7 + 0.6 * r(2)), rise: 0.0006 + 0.0009 * r(3), tip: 0.0006 * r(4), sink: -0.0008, turn: (r(6) - 0.5) * 0.4, wave: 0.2 * r(7), rootW: 0.6, seed: r(9), id: shade16(r(8), true), belly: 0.24, tuck: 0.22, roll: 0.66, shade: () => lerp(0.9, 1.1, r(3)) }) })
    burns(G, b, scene, 'under'); ears(G, b, scene, WAY.under, 'under'); rims(G, b, scene, 'under')
  },
}
/** Combed hair: two layers of broad sheets, laid like shingles, and a few narrow locks that broke loose on top. */
function combed(G, b, scene, way, tag, { bigAt, over, ok, len, half, front, gap = 0.046, from = () => 0, cap = () => 1 }) {
  const low = (p) => smooth(0.016, -0.018, p[1]) * smooth(0.0, 0.03, p[2]), flatten = (p) => napeOf(p) * lerp(1, 0.52, low(p)), stack = stacker((p) => lerp(0.0004, 0.0008, bigAt(p)) * lerp(1, 0.25, low(p)))
  for (const q of [0, 1]) rows(b, (p) => inside(p, q ? 0.0060 : 0.0026) && line(p) < -from(p) && ok(p) && !(p[1] < 0.004 && p[2] < 0.002), way, (p) => { const g = bigAt(p), k = burnOf(p); return [lerp(lerp(0.0320, gap, g), 0.0150, k), lerp(lerp(0.0165, 0.0225, g), 0.0084, k)] }, tag + (q ? '2' : '')).forEach((p, i) => {
    const r = (s) => rnd(i, s + 700 * q), g = bigAt(p), k = burnOf(p)
    sheet(G, b, q ? land(b, add(p, [0.006 * (r(11) - 0.5), 0.010 * (r(12) - 0.3) * (1 - k), 0.010 * (1 - k)]), 6) : p, { way, scene, over, stack, least: 0.25, len: min(cap(p), lerp(len[0], len[1], g) * (0.80 + 0.40 * r(1)) * flatten(p) * lerp(1, 0.46, k)), half: lerp(half[0], half[1], g) * (0.76 + 0.48 * r(2)) * lerp(1, 0.60, k), rise: lerp(0.0003, 0.0014, g) * (0.5 + 0.9 * r(3)), tip: lerp(0.0006, 0.0022, g) * (0.5 + 0.9 * r(4)), sink: lerp(-0.0010, -0.0024, g) * deep(p), arch: lerp(0.07, 0.15, g) * lerp(1, 0.3, low(p)), roll: lerp(0.30, 0.60, g), tipW: lerp(0.74, 0.62, g), turn: (r(6) - 0.5) * lerp(0.16, 0.20, g), wave: (r(7) - 0.4) * lerp(0.10, 0.20, g), seed: r(9), id: LOCK + floor(r(8) * 8), shade: () => lerp(0.90, 1, r(3)) })
  })
  // Wherever no sheet has landed yet, one more.
  scatter(b, (p) => line(p) < -0.0050 && ok(p) && line(p) < -from(p) && p[1] > 0.004, () => 0.0095, undefined, tag).forEach((p, i) => {
    for (let v = 0; v < G.P.length; v += 3) if ((G.P[v] - p[0]) ** 2 + (G.P[v + 1] - p[1]) ** 2 + (G.P[v + 2] - p[2]) ** 2 < 0.0074 ** 2) return
    const r = (s) => rnd(i, s + 1500), g = bigAt(p), k = burnOf(p), l = min(cap(p), lerp(len[0], len[1], g) * 0.72 * flatten(p) * lerp(1, 0.46, k))
    let q = p; for (let j = 0; j < 4; j++) { const n = grad(b, q); let d = way(q, 0); d = sub(d, mul(n, dot(d, n))); if (hypot(...d) < 0.05) break; q = land(b, sub(q, mul(norm(d), l * 0.09)), 3) }
    sheet(G, b, line(q) < -0.0010 ? q : p, { way, scene, over, stack, least: 0.2, len: l, half: lerp(half[0], half[1], g) * 0.86 * lerp(1, 0.6, k), rise: 0.0003, tip: 0.0007, sink: -0.0010 * deep(p), arch: 0.07, roll: 0.34, turn: 0, seed: r(9), id: LOCK + floor(r(8) * 8), shade: () => lerp(0.90, 1, r(3)) })
  })
  // The front row comes straight out of the hairline and hides it; a second one fills in between.
  for (const q of [1, 0]) rows(b, (p) => ok(p) && line(p) < (q ? -0.0040 : 0.0008) && line(p) > (q ? -0.0110 : -0.0045) && p[1] > 0.030 && p[2] < lerp(-0.012, front.z, topOf(p[1])), way, (p) => front.gap.map((v) => v * lerp(0.66, 1, topOf(p[1]))), tag + (q ? '4' : '')).forEach((p, i) => { const r = (s) => rnd(i, s + 160 + 50 * q), k = topOf(p[1]); sheet(G, b, p, { way, scene, stack, over: lerp(0.0026, 0.0058, k), len: min(cap(p), front.len * lerp(0.62, 1, k) * (0.82 + 0.36 * r(1))), half: front.half * lerp(0.60, 1, k) * (0.8 + 0.4 * r(2)), rise: lerp(0.0004, 0.0010, k) + 0.0010 * k * r(3), tip: lerp(0.0008, 0.0022, k) + 0.0014 * k * r(4), sink: q ? -0.0016 : -0.0006, arch: (front.arch ?? 0.17) * lerp(0.6, 1, k), rootW: front.root ?? 0.60, turn: (r(6) - 0.5) * front.turn, wave: 0.10 + 0.12 * r(7), seed: r(9), id: LOCK + floor(r(8) * 8), shade: () => 1.10 }) })
  settle(G)
  rows(b, (p) => line(p) < -0.012 && ok(p) && p[1] > 0.060 && p[2] < 0.020, way, (p) => { const g = bigAt(p); return [lerp(0.040, 0.050, g), lerp(0.018, 0.026, g)] }, tag + '3').forEach((p, i) => { const r = (s) => rnd(i, s + 900), g = bigAt(p); if (r(5) < 0.62) return; lay(G, b, p, { way, keep: true, scene, len: min(cap(p), lerp(0.032, 0.050, g) * (0.75 + 0.5 * r(1)) * napeOf(p)), half: lerp(0.0018, 0.0040, g) * (0.6 + 0.8 * r(2)), belly: 0.24, tuck: 0.2, roll: 0.7, rise: lerp(0.0010, 0.0022, g) * (0.7 + 0.5 * r(3)), tip: lerp(0.0008, 0.0018, g) * (0.6 + 0.6 * r(4)), sink: -0.001, turn: (r(6) - 0.5) * 0.44, wave: 0.10 + 0.20 * r(7), seed: r(9), id: shade16(r(8), true), n: 8 }) })
}
/** Fills the sideburn with fine short strokes, thinner toward its end. */
function burns(G, b, scene, tag, top = 0.040, inner = 1) {
  rows(b, (p) => line(p) < -0.0032 && line(p) > -inner && p[1] < top && p[1] > -0.024 && p[2] < 0.004 && earD(p) > earGap(p) + 0.0008 && K.trim(abs(p[0]), p[1], p[2]) < -0.0042, () => [0, -1, 0.2], () => [0.0062, 0.0021], tag).forEach((p, i) => {
    const r = (s) => rnd(i, s + 280), low = smooth(0.012, -0.014, p[1]); if (r(5) < 0.35 * low) return
    lay(G, b, p, { way: () => [0, -1, 0.2 + (r(6) - 0.5) * 0.34], stay: 0.0002, scene, len: lerp(0.0150, 0.0085, low) * (0.75 + 0.5 * r(1)), half: lerp(0.0013, 0.0007, low) * (0.7 + 0.6 * r(2)), rise: lerp(0.0011, 0.0002, low) * (0.6 + 0.8 * r(3)), tip: 0.0003, sink: -0.0006, rootW: 0.28, seed: r(9), id: shade16(r(8), true), n: 4, belly: 0.2, tuck: 0.16, roll: 0.5, shade: () => lerp(0.95, 1.15, r(3)) })
  })
}
/** Short fine hair right by the ear, lying the way the cut lies. Without it the coat shows there as a flat band. */
const earD = (p) => K.ear(abs(p[0]), p[1], p[2])
function ears(G, b, scene, way, tag, near_ = 0.0066) {
  rows(b, (p) => abs(p[0]) > 0.048 && line(p) < -0.0010 && !/back|long/.test(tag) && p[1] > -0.004 && (p[2] > K.EAR[2] - 0.012 || p[1] > 0.026) && K.trim(abs(p[0]), p[1], p[2]) > -near_, way, () => [0.0058, 0.0021], tag).forEach((p, i) => {
    const r = (s) => rnd(i, s + 610)
    lay(G, b, p, { way, short: true, within: (v) => earD(v) > 0.0036, scene, len: 0.0118 * (0.7 + 0.5 * r(1)), half: 0.0016 * (0.7 + 0.6 * r(2)), rise: 0.0003 + 0.0004 * r(3), tip: 0.0001, sink: -0.0007, rootW: 0.2, turn: (r(6) - 0.5) * 0.3, seed: r(9), id: shade16(r(8), true), n: 4, belly: 0.16, tuck: 0.14, roll: 0.45, shade: () => lerp(0.66, 0.84, r(3)) })
  })
}
/** And one narrow row that follows the ear itself: back over its top, then down behind it. In front of it, down. */
function rims(G, b, scene, tag) {
  const e = (x, y, z) => K.ear(abs(x), y, z)
  const way = (p) => { const t = cross(grad(b, p), grad(e, p)), top = p[2] > K.EAR[2] - 0.012, s = top ? (abs(t[2]) > 0.35 ? Math.sign(t[2]) : -Math.sign(t[1])) : -Math.sign(t[1]); return mul(t, s || 1) }
  for (const q of [0, 1]) rows(b, (p) => abs(p[0]) > 0.048 && line(p) < 0.0004 && p[1] > -0.004 && p[2] > K.EAR[2] - 0.006 && earD(p) > 0.0026 + 0.0016 * q && earD(p) < 0.0046 + 0.0022 * q, way, () => [0.0064, 0.0016], tag).forEach((p, i) => {
    const r = (s) => rnd(i, s + 660 + 30 * q)
    lay(G, b, p, { way, ears: false, within: (v) => earD(v) > 0.0020 && v[2] > K.EAR[2] - 0.008, scene, len: 0.0105 * (0.7 + 0.5 * r(1)), half: 0.0011 * (0.7 + 0.6 * r(2)), rise: 0.0002 + 0.0003 * r(3) + 0.0002 * q, tip: 0.0001, sink: -0.0006, rootW: 0.2, turn: (r(6) - 0.5) * 0.12, seed: r(9), id: shade16(r(8), true), n: 4, belly: 0.14, tuck: 0.12, roll: 0.4, shade: () => lerp(0.52, 0.74, r(3)) })
  })
}
/** A few thin strands that lie loose over the broad ones. */
function wisps(G, b, scene, way, tag, ok) {
  rows(b, ok, way, () => [0.036, 0.0088], tag).forEach((p, i) => { const r = (s) => rnd(i, s + 240); if (r(5) < 0.55) return; lay(G, b, p, { way, keep: true, scene, len: 0.056 * (0.7 + 0.6 * r(1)), half: 0.0011 + 0.0011 * r(2), belly: 0.14, tuck: 0.12, roll: 0.7, rise: 0.0040 + 0.0016 * r(3), tip: 0.0044 + 0.0024 * r(4), sink: -0.001, turn: (r(6) - 0.5) * 0.5, wave: 0.12 + 0.25 * r(7), seed: r(9), id: shade16(r(8), true), n: 8 }) })
}
/** Fine hair right at the front line, so the edge is roots and not a cut. */
function sprouts(G, b, scene, way, tag, len) {
  scatter(b, (p) => abs(line(p) + 0.0014) < 0.0024 && p[1] > 0.03 && p[2] < 0.0, () => 0.0036, undefined, tag).forEach((p, i) => { const r = (s) => rnd(i, s + 80); lay(G, b, p, { way, keep: true, scene, len: len * (0.55 + 0.5 * r(1)), half: 0.0006 + 0.0006 * r(2), rise: 0.0002 + 0.0004 * r(3), tip: 0.0003, sink: -0.0002, turn: (r(6) - 0.5) * 0.44, wave: 0.2, seed: r(9), id: shade16(r(8), true), n: 5, belly: 0.2, tuck: 0.14, roll: 0.5, shade: () => 0.95 }) })
  return
  scatter(b, (p) => abs(line(p) + 0.0075) < 0.003 && p[1] > 0.07 && p[2] < -0.03, () => 0.013, undefined, tag).forEach((p, i) => { const r = (s) => rnd(i, s + 120); if (r(4) < 0.6 || p[0] < 0) return; lay(G, b, p, { way: () => [(r(6) - 0.3) * 1.8, -0.7, -0.6], scene, len: 0.014 + 0.009 * r(1), half: 0.0019 + 0.0012 * r(2), rise: 0.0026, tip: 0.0004 + 0.0012 * r(3), sink: -0.0024, seed: r(9), id: shade16(r(8)), n: 4, close: true }) })
}

// ---------- the tail ----------
const TAIL = [[0, 0.002, 0.108], [0, -0.004, 0.128], [0, -0.034, 0.15], [0, -0.075, 0.165], [0, -0.118, 0.172]]
const along = (t) => { const s = clamp(t, 0, 1) * 4, i = min(3, floor(s)), f = s - i, a = TAIL[max(0, i - 1)], b = TAIL[i], c = TAIL[i + 1], d = TAIL[min(4, i + 2)]; return b.map((v, k) => 0.5 * (2 * v + (c[k] - a[k]) * f + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * f * f + (3 * v - a[k] - 3 * c[k] + d[k]) * f * f * f)) }
function tailLocks(G) {
  for (let i = 0; i < 42; i++) {
    const r = (s) => rnd(i, s + 200), g = (i / 42) * 2 * PI * 5 + (r(1) - 0.5) * 0.3, layer = i % 3, n = 9, C = [], N = [], from = layer * 0.05 + 0.05 * r(5), to = lerp(0.80, 1.04, r(2))
    for (let q = 0; q <= n; q++) {
      const t = lerp(from, min(1.04, to), q / n), c = along(t), T = norm(sub(along(min(1, t + 0.03)), along(max(0, t - 0.03)))), X = [1, 0, 0], Y = cross(T, X), fat = lerp(0.0095, 0.0185, smooth(0, 0.3, t)) * lerp(1, 0.32, smooth(0.45, 1, t)) * (1 + 0.1 * (layer - 1)), a = g + 0.25 * sin(t * 5 + i)
      const o = add(mul(X, cos(a)), mul(Y, sin(a))); C.push(add(c, mul(o, fat + 0.0012 * sin(t * 9 + i * 2)))); N.push(o)
    }
    strip(G, C, N, (t) => 0.0062 * (0.75 + 0.5 * r(3)) * lerp(0.7, 1, smooth(0, 0.3, t)) * lerp(1, 0.62, smooth(0.5, 0.9, t)) * max(0, 1 - t ** 6) ** 0.8, shade16(r(8)), { close: true, roll: 0.95, shade: (v) => lerp(0.75, 1, r(4)) })
  }
}

// ---------- beards ----------
const face = (x, y, z) => K.headL(x, y, z)
const BEARD = {
  moustache: { th: 0.0024 }, goatee: { th: 0.0026 }, beard: { th: 0.0028 }, full: { th: 0.0046, long: 0.0070 },
}
const lowOf = (y, z) => smooth(-0.07, -0.1, y) * smooth(-0.005, -0.05, z)
/** Where the coat hangs: under the chin, not in front of it, so its profile drops straight from the lip. */
const hangOf = (y, z) => smooth(-0.084, -0.122, y) * smooth(-0.002, -0.055, z)
/** A long beard is one round mass, not a copy of the chin. */
const mass = ell([0, -0.0800, -0.0600], [0.0500, 0.0410, 0.0315])
/** How thick a beard is, 0 to 1. It fades in from the cheek, starts close by the lips and is fullest between. */
const fullness = (k) => {
  const { area, body } = K.FACIAL[k]
  if (!body) return (ax, y, z) => smooth(0.0004, -0.0036, area(ax, y, z))
  return (ax, y, z) => { const a = body(ax, y, z), m = K.offMouth(ax, y), soft = max(smooth(-0.075, -0.05, z), smooth(0.0010, 0.0075, K.upperLip(ax, y))); return lerp(smooth(0.0004, -0.006, a), smooth(0, -0.013, a), soft) * smooth(-0.0002, 0.0026, m) * lerp(0.42, 1, smooth(0.0005, 0.0095, m)) }
}
const beardCoat = (k, plus = 0) => { const { th, long = 0 } = BEARD[k], fullAt = fullness(k); return (x, y, z) => { const ax = abs(x), b = face(ax, y, z); if (b > 0.045 || b < -0.02) return b - 0.004; const full = fullAt(ax, y, z); const jowl = long ? 0.0060 * smooth(-0.054, -0.084, y) * smooth(0.014, -0.020, z) * smooth(0.010, 0.036, ax) : 0, d = b - (th * (1 - 0.3 * smooth(0.004, 0, K.upperLip(ax, y))) + long * hangOf(y, z) * lerp(0.80, 1.12, smooth(0.004, 0.026, ax)) + jowl + max(0, plus)) * full - min(0, plus); return long && y < -0.05 ? smin(d, mass(ax, y, z) - plus + 0.02 * (1 - full), 0.016) : d } }
const beardShell = (k, plus = 0) => { const f = beardCoat(k, plus), area = K.FACIAL[k].area; return (x, y, z) => { const d = f(x, y, z); if (d > 0.03 || d < -0.02) return d; return smax(d + 0.0003, area(abs(x), y, z) + 0.0004, 0.002) } }
const whisk = (p) => {
  const [x, y, z] = p, ax = abs(x), s = sign(x) || 1, lip = smooth(0.001, -0.002, K.upperLip(ax, y)) * smooth(-0.05, -0.06, z)
  const cheek = [-0.1 * s, -1, -0.42], chin = [-0.10 * s * smooth(0.004, 0.02, ax), -1, 0.12], m = [s * lerp(0.35, 1, smooth(0.002, 0.012, ax)), -0.52 - 1.4 * smooth(0.02, 0.032, ax), 0.3], under = [-0.12 * s, -0.75, -0.7]
  return mixv(mixv(mixv(cheek, chin, smooth(-0.045, -0.07, z)), under, smooth(-0.09, -0.105, y) * smooth(-0.06, -0.035, z)), m, lip)
}
const shadeB = (r) => BLOCK + min(15, floor(r * 16))
function beardLocks(G, k, b, scene) {
  const area = K.FACIAL[k].area, A = (p) => area(abs(p[0]), p[1], p[2]), full = k === 'full', big = full || k === 'beard', c = [0, -0.045, -0.02]
  const lip = (p) => K.upperLip(abs(p[0]), p[1]) < 0.001 && p[2] < -0.05 && abs(p[0]) < 0.0235
  // Behind the chin nothing trails off down the neck.
  const within = (p) => p[2] < -0.045 || A(p) < 0.0022
  // Cheeks, jaw and chin: short and flat at the edge, longer and looser toward the chin.
  if (k !== 'moustache') rows(b, (p) => A(p) < (abs(p[0]) < 0.04 && p[2] < -0.058 ? -0.0014 : -0.0034) && !lip(p), whisk, (p) => { const w = lowOf(p[1], p[2]); return full ? [lerp(0.0076, 0.0125, w), lerp(0.0034, 0.0052, w)] : [lerp(0.0068, 0.0078, w), lerp(0.0030, 0.0036, w)] }, 'b_' + k, c).forEach((p, i) => {
    const r = (s) => rnd(i, s + 300), low = lowOf(p[1], p[2]), side_ = smooth(-0.80, -0.35, grad(b, p)[1]), jaw = smooth(-0.05, -0.085, p[1]) * side_ * lerp(0.2, 1, smooth(-0.014, -0.046, p[2])), edge = smooth(-0.003, -0.014, A(p)), back = smooth(-0.046, -0.014, p[2])
    const len = (full ? lerp(lerp(0.0200, 0.0260, jaw), 0.0285, low) * lerp(0.55, 1, side_) : lerp(lerp(0.0165, 0.0180, jaw), 0.0190, low)) * (0.7 + 0.6 * r(1)) * lerp(0.62, 1, edge)
    lay(G, b, p, { way: whisk, scene, within, len, half: (full ? lerp(0.0023, 0.0034, low) : lerp(0.0019, 0.0023, low)) * (0.7 + 0.6 * r(2)) * lerp(0.62, 1, edge), rise: lerp(0.0005, 0.0009, edge) * (0.55 + 0.95 * r(3)) * (full ? 1.2 : 1) * lerp(1, 0.6, back), tip: lerp(0.0003, 0.0010, edge) * (0.4 + r(4)) * (full ? 1.3 : 1) * lerp(1, 0.25, back), sink: -0.0007, lift: 0.0014, turn: (r(6) - 0.5) * 0.42 * lerp(1, 0.6, back), wave: (r(7) - 0.5) * 0.55 * lerp(1, 0.5, back), seed: r(9), id: shadeB(r(8)), n: full && low > 0.3 ? 6 : 5, cling: (t) => lerp(1, full ? 0.50 : 0.78, smooth(0.35, 0.85, t) * jaw), drop: jaw > 0.3 ? [0, -0.16 * jaw, 0.07 * jaw] : null, close: jaw > 0.9 && low > 0.5, belly: 0.24, tuck: 0.16, roll: 0.62, rootW: 0.12, shade: () => lerp(0.88, 1, r(3)) })
  })
  // The moustache: from the middle out and down.
  for (const [j, dy, m] of [[0, 0.0027, 14], [1, 0.0007, k === 'moustache' ? 13 : 15], [2, -0.0010, k === 'moustache' ? 12 : 14], [3, -0.0026, 11]]) for (const s of [-1, 1]) for (let i = 0; i < m; i++) {
    const r = (q) => rnd(i + j * 31 + (s > 0 ? 500 : 0), q + 340), ax = 0.0005 + (i + 0.5 * (j % 2)) * 0.00172 + r(1) * 0.0008, y = -0.0466 - 0.0009 * smooth(0, 0.012, ax) - 0.45 * max(0, ax - 0.013) + dy * lerp(1, 0.8, ax / 0.03)
    const f = (z) => b(s * ax, y, z); let z = -0.13; for (let q = 0; q < 30; q++) { const d = f(z); z += d * 0.8; if (d < 5e-5) break }
    lay(G, b, [s * ax, y, z], { way: whisk, scene, len: lerp(0.0076, 0.0104, r(2)) * (full ? 1.08 : 1) * lerp(1, 0.66, smooth(0.012, 0.024, ax)) * lerp(0.60 + 0.11 * (3 - j), 1, smooth(0.001, 0.0085, ax)), half: 0.0010 + 0.0006 * r(3), rise: 0.0006 + 0.0006 * r(4), tip: 0.0004 + 0.0006 * r(5), sink: 0, turn: (r(6) - 0.5) * 0.38, wave: 0.2 * (r(7) - 0.5), seed: r(9), id: shadeB(r(8)), n: 4, close: true, cling: (t) => lerp(1, 0.6, t), belly: 0.45, tuck: 0.3 })
  }
}

// ---------- brows ----------
/** The line down the middle of a brow, and half its height. u: 0 by the nose, 1 at the outer end. */
const BROWX = 0.0118, BROWL = 0.0405
export const browLine = (u) => [BROWX + BROWL * u, 0.0249 + 0.0085 * u - 0.0035 * u * u - 0.0711 * max(0, u - 0.7) ** 2], browHalf = (u) => 0.0041 * (1 - 0.30 * clamp(u, 0, 1)) * (1 - (max(0, u - 0.55) / 0.45) ** 2.2) * smooth(-0.07, 0.0, u)
/** How steeply it rises or falls there. */
const browSlope = (u) => (0.0093 - 0.0070 * u - 0.1422 * max(0, u - 0.7)) / BROWL
function browLocks(G) {
  const b = (x, y, z) => K.headL(x, y, z)
  for (const s of [-1, 1]) for (let j = 0; j < 6; j++) for (let i = 0; i < 19; i++) {
    const r = (q) => rnd(i + j * 40 + (s > 0 ? 700 : 0), q + 400), u = clamp(((i + j * 0.21 + (r(1) - 0.5) * 0.9) / 19) * 0.82 - 0.030, -0.025, 0.80), [ax, y0] = browLine(u), y = y0 + (j - 2.5) * browHalf(u) * 0.35
    const f = (z) => b(s * ax, y, z); let z = -0.12; for (let q = 0; q < 30; q++) { const d = f(z); z += d * 0.8; if (d < 5e-5) break }
    // Up at the nose, then along the arch and down its tail; the outer rows lean in, so the outline stays clean.
    const way = (p) => { const v = clamp((abs(p[0]) - BROWX) / BROWL, 0, 1); return [s, browSlope(v) + (0.02 + 0.03 * j) * smooth(0.22, 0, max(0, u)) + (2.5 - j) * lerp(0.04, 0.10, smooth(0.3, 0.8, v)), 0.3] }
    lay(G, b, [s * ax, y, z], { way, len: lerp(0.0078, 0.0100, r(2)) * lerp(1, 0.86, u), half: 0.0008 + 0.0003 * r(3), rise: 0.0004 + 0.0002 * r(4), tip: 0.0001, sink: 0.00005, turn: (r(6) - 0.5) * 0.12, seed: r(9), id: BROW, n: 4, belly: 0.05, tuck: 0.02, roll: 0.16 })
  }
}

// ---------- everything, ready to pack ----------
const done = (G, name) => { const n = G.P.length / 3, out = { P: new Float32Array(G.P), N: new Float32Array(G.N), I: new Uint32Array(G.I) }, m = moved(out, K.fromHead); m.I = out.I; return { name, ...m, T: Uint8Array.from(G.T), J: new Uint8Array(n * 4), W: new Uint8Array(n * 4), hard: true } }
function skin(name, f, lo, hi, mm, part, tint, scene) {
  const g = mesh(f, lo, hi, mm / 1000, undefined, 2.4), n = g.P.length / 3, T = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) { const p = [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]], t = tint ? tint(...p) : [0, 0]; T.set([part, round(255 * open(scene, ...p, g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2], 0.05)), round(255 * clamp(t[0], 0, 1)), round(255 * t[1])], i * 4) }
  return { name, ...moved(g, K.fromHead), T, J: new Uint8Array(n * 4), W: new Uint8Array(n * 4) }
}
/** `only`: names to make, or nothing for all. */
export function hair(only, log = () => {}) {
  const out = {}, want = (k) => !only || only.includes(k), fuzz = (x, y, z) => [K.skull(abs(x), y, z) / 0.024, 0]
  const LO = [-0.112, -0.085, -0.115], HI = [0.112, 0.17, 0.14]
  for (const k of Object.keys(LOCKS)) {
    if (!want('hair_' + k)) continue
    const b = coated(k), scene = (x, y, z) => min(face(x, y, z), b(x, y, z)), G = pile(true), t0 = performance.now()
    LOCKS[k](G, b, scene)
    const coat = skin('hair', shell(k, k === 'curls' ? -0.0032 : k === 'under' ? -0.001 : /side|back/.test(k) ? -0.0024 : k === 'long' ? -0.0024 : -0.0021, 0.0004), LO, HI, 2.4, PART.hair, fuzz, scene)
    coat.far = skin('hair', shell(k, k === 'curls' ? -0.0022 : -0.0008, 0), LO, HI, 4, PART.hair, fuzz, scene)
    const all = done(G, 'locks'); all.far = done(light(G, k === 'curls' ? 2.2 : 2.5, k === 'curls' ? 1.25 : 1.5), 'locks')
    out['hair_' + k] = [coat, all]
    log('hair_' + k, 'locks', G.I.length / 3, round(performance.now() - t0) + 'ms')
  }
  if (want('tail')) {
    const G = pile(); tailLocks(G)
    const core = skin('hair', (x, y, z) => K.tail(x, y, z) + 0.0026 + 0.011 * smooth(-0.035, -0.092, y), [-0.03, -0.13, 0.085], [0.03, 0.03, 0.205], 2.6, PART.hair, () => [0.02, 1], face)
    core.far = skin('hair', K.tail, [-0.03, -0.13, 0.085], [0.03, 0.03, 0.205], 4, PART.hair, () => [0.8, 1], face)
    const all = done(G, 'locks'); all.far = done(light(G), 'locks'); out.tail = [core, all, skin('tie', K.tie, [-0.02, -0.02, 0.1], [0.02, 0.02, 0.125], 1.8, PART.black, null, face)]
  }
  for (const k of Object.keys(BEARD)) {
    if (!want('face_' + k)) continue
    const b = beardCoat(k), scene = (x, y, z) => min(face(x, y, z), b(x, y, z)), G = pile(), lo = [-0.078, -0.15, -0.135], hi = [0.078, 0, 0.012]
    beardLocks(G, k, b, scene)
    const coat = skin('beard', beardShell(k, k === 'beard' || k === 'full' ? -0.0002 : -0.0008), lo, hi, 1.7, PART.beard, null, scene)
    coat.far = skin('beard', beardShell(k, -0.0004), lo, hi, /moustache|goatee/.test(k) ? 2.6 : 4.2, PART.beard, null, scene)
    const all = done(G, 'locks'); all.far = done(light(G), 'locks')
    out['face_' + k] = [coat, all]
    log('face_' + k, 'locks', G.I.length / 3)
  }
  if (want('brows')) { const G = pile(); browLocks(G); out.brows = [done(G, 'locks')]; log('brows', G.I.length / 3) }
  return out
}
