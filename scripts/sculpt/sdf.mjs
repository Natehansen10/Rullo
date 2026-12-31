// A small sculpting kit: distance functions, a mesher, and light-in-the-creases.
const { max, min, abs, hypot, sqrt } = Math
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
export const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25 }
export const smax = (a, b, k) => -smin(-a, -b, k)

/** A rounded cone. */
export function cap(a, b, ra, rb = ra) {
  const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, l = dx * dx + dy * dy + dz * dz || 1
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az
    const t = clamp((px * dx + py * dy + pz * dz) / l, 0, 1)
    const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t
    return sqrt(qx * qx + qy * qy + qz * qz) - (ra + (rb - ra) * t)
  }
}
/** An ellipsoid. axes: optional three unit vectors. */
export function ell(c, r, axes) {
  const [cx, cy, cz] = c, [rx, ry, rz] = r, m = min(rx, ry, rz)
  return (x, y, z) => {
    let px = x - cx, py = y - cy, pz = z - cz
    if (axes) {
      const [u, v, w] = axes
      const a = px * u[0] + py * u[1] + pz * u[2], b = px * v[0] + py * v[1] + pz * v[2], d = px * w[0] + py * w[1] + pz * w[2]
      px = a; py = b; pz = d
    }
    const a = px / rx, b = py / ry, d = pz / rz
    const k0 = sqrt(a * a + b * b + d * d)
    if (k0 < 1e-4) return -m
    const e = a / rx, f = b / ry, g = d / rz
    return (k0 * (k0 - 1)) / sqrt(e * e + f * f + g * g)
  }
}
/** A tube whose section is an ellipse: `rx` across (along x), `rd` in the plane of the bike. */
export function aero(a, b, rda, rdb, rxa, rxb) {
  const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, l = dy * dy + dz * dz || 1
  return (x, y, z) => {
    const py = y - ay, pz = z - az
    const t = clamp((py * dy + pz * dz) / l, 0, 1)
    const qx = x - ax - dx * t, qy = py - dy * t, qz = pz - dz * t
    const rd = rda + (rdb - rda) * t, rx = rxa + (rxb - rxa) * t
    const d = sqrt(qy * qy + qz * qz), u = d / rd, v = qx / rx
    const k0 = sqrt(u * u + v * v)
    if (k0 < 1e-4) return -min(rd, rx)
    const e = u / rd, f = v / rx
    return (k0 * (k0 - 1)) / sqrt(e * e + f * f)
  }
}
export function box(c, h, r = 0.002, axes) {
  return (x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2]
    if (axes) {
      const [u, v, w] = axes
      const a = px * u[0] + py * u[1] + pz * u[2], b = px * v[0] + py * v[1] + pz * v[2], d = px * w[0] + py * w[1] + pz * w[2]
      px = a; py = b; pz = d
    }
    const qx = abs(px) - h[0] + r, qy = abs(py) - h[1] + r, qz = abs(pz) - h[2] + r
    return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r
  }
}
/** A cylinder along x. */
export function rod(c, r, h, e = 0.0015) {
  return (x, y, z) => {
    const u = hypot(y - c[1], z - c[2]) - r + e, v = abs(x - c[0]) - h + e
    return hypot(max(u, 0), max(v, 0)) + min(max(u, v), 0) - e
  }
}
/** Joins shapes in order. Each entry is a function or [function, softness]. */
export function join(list, k0 = 0.02) {
  const f = list.map((e) => (Array.isArray(e) ? e[0] : e)), k = list.map((e) => (Array.isArray(e) ? e[1] : k0))
  return (x, y, z) => {
    let d = f[0](x, y, z)
    for (let i = 1; i < f.length; i++) d = smin(d, f[i](x, y, z), k[i])
    return d
  }
}

/** Surface nets over a grid, skipping blocks the surface cannot touch. Returns positions, normals and triangles. */
export function mesh(dist, lo, hi, cell, fine, slack = 1, soft = null, snap = null) {
  // fine: [cell, [from, to] for x, y and z]. The grid is tighter inside.
  const grid = [0, 1, 2].map((q) => { const a = [lo[q] - cell]; while (a[a.length - 1] < hi[q] + cell * 0.5) { const v = a[a.length - 1]; let s = cell; if (fine) { const F_ = fine[q + 1], away = (Array.isArray(F_[0]) ? F_ : [F_]).reduce((m, [f0, f1]) => min(m, max(f0 - v, v - f1, 0)), 9); s = lerp(fine[0], cell, clamp(away / 0.012, 0, 1)) } a.push(v + s) } return Float64Array.from(a) })
  const [X, Y, Z] = grid
  const [nx, ny, nz] = grid.map((a) => a.length), F = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k)
  const Q = 6
  for (let k = 0; k < nz; k += Q) for (let j = 0; j < ny; j += Q) for (let i = 0; i < nx; i += Q) {
    const I1 = min(nx - 1, i + Q), J1 = min(ny - 1, j + Q), K1 = min(nz - 1, k + Q)
    const mid = dist((X[i] + X[I1]) / 2, (Y[j] + Y[J1]) / 2, (Z[k] + Z[K1]) / 2), near = abs(mid) < hypot(X[I1] - X[i], Y[J1] - Y[j], Z[K1] - Z[k]) * 0.8 * slack + cell
    for (let c = k; c < min(nz, k + Q); c++) for (let b = j; b < min(ny, j + Q); b++) for (let a = i; a < min(nx, i + Q); a++)
      F[id(a, b, c)] = near ? dist(X[a], Y[b], Z[c]) : mid
  }
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  const P = [], N = [], I = [], at = new Int32Array(nx * ny * nz).fill(-1), f = new Float32Array(8)
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let inside = 0
    for (let c = 0; c < 8; c++) { f[c] = F[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (f[c] < 0) inside++ }
    if (inside === 0 || inside === 8) continue
    let sx = 0, sy = 0, sz = 0, m = 0
    for (const [a, b] of E) {
      if (f[a] < 0 === f[b] < 0) continue
      const t = f[a] / (f[a] - f[b])
      sx += lerp(a & 1, b & 1, t); sy += lerp((a >> 1) & 1, (b >> 1) & 1, t); sz += lerp(a >> 2, b >> 2, t); m++
    }
    const cx = X[i + 1] - X[i], cy = Y[j + 1] - Y[j], cz = Z[k + 1] - Z[k], small = min(cx, cy, cz)
    let x = X[i] + (sx / m) * cx, y = Y[j] + (sy / m) * cy, z = Z[k] + (sz / m) * cz
    let gx = 0, gy = 0, gz = 0
    for (let q = 0; q < 2; q++) {
      // soft: how wide to look when reading which way the surface faces. Wider keeps the light on a thin fold from going ragged.
      const h = small * (q && soft ? soft(x, y, z) : 0.35)
      gx = dist(x + h, y, z) - dist(x - h, y, z); gy = dist(x, y + h, z) - dist(x, y - h, z); gz = dist(x, y, z + h) - dist(x, y, z - h)
      const l = hypot(gx, gy, gz) || 1
      gx /= l; gy /= l; gz /= l
      if (q) break
      // Pull the point onto the true surface, so edges and creases stay crisp.
      const d = clamp(dist(x, y, z), -small * 0.6, small * 0.6)
      x -= gx * d; y -= gy * d; z -= gz * d
      // Where the shape is not a true distance one step falls short and a thin edge comes out ragged. A few more settle it.
      if (snap && snap(x, y, z)) for (let r = 0; r < 4; r++) {
        const e = small * 0.3, ax = dist(x + e, y, z) - dist(x - e, y, z), ay = dist(x, y + e, z) - dist(x, y - e, z), az = dist(x, y, z + e) - dist(x, y, z - e), al = hypot(ax, ay, az) || 1, v = dist(x, y, z)
        if (abs(v) < 4e-6) break
        const s = clamp(v / max(0.3, al / (2 * e)), -small * 0.35, small * 0.35) / al
        x -= ax * s; y -= ay * s; z -= az * s
      }
    }
    at[id(i, j, k)] = P.length / 3
    P.push(x, y, z); N.push(gx, gy, gz)
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c) }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = F[id(i, j, k)] < 0
    if (v !== F[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j - 1, k)], at[id(i, j, k)], !v)
    if (v !== F[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], v)
    if (v !== F[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i - 1, j, k)], at[id(i, j, k)], !v)
  }
  return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) }
}

/** Evens one number out between neighbors. */
export function even(I, V, size, at, times = 1, by = 0.5) {
  const n = V.length / size, S = new Float64Array(n), C = new Uint16Array(n)
  for (let k = 0; k < times; k++) {
    S.fill(0); C.fill(0)
    for (let t = 0; t < I.length; t += 3) for (let a = 0; a < 3; a++) { const i = I[t + a], j = I[t + ((a + 1) % 3)]; S[i] += V[j * size + at]; C[i]++; S[j] += V[i * size + at]; C[j]++ }
    for (let i = 0; i < n; i++) if (C[i]) V[i * size + at] = V[i * size + at] * (1 - by) + (S[i] / C[i]) * by
  }
}
/** A point that disagrees with all its neighbors, while they agree with each other, takes after them. dirs: also check which way it faces. */
export function tidy(I, V, size, { least = 0.04, far = 3.5, dirs = false, from = 0, to = size } = {}) {
  const n = V.length / size, k = to - from, S = new Float64Array(n * k), Q = new Float64Array(n * k), C = new Uint16Array(n); let fixed_ = 0
  for (let t = 0; t < I.length; t += 3) for (let a = 0; a < 3; a++) { const i = I[t + a], j = I[t + ((a + 1) % 3)]; for (const [u, v] of [[i, j], [j, i]]) { C[u]++; for (let q = 0; q < k; q++) { const x = V[v * size + from + q]; S[u * k + q] += x; Q[u * k + q] += x * x } } }
  for (let i = 0; i < n; i++) {
    if (C[i] < 6) continue
    if (dirs) { const m = [0, 1, 2].map((q) => S[i * 3 + q] / C[i]), l = hypot(...m); if (l > 0.985 && (m[0] * V[i * 3] + m[1] * V[i * 3 + 1] + m[2] * V[i * 3 + 2]) / l < 0.985) { for (let q = 0; q < 3; q++) V[i * 3 + q] = m[q] / l; fixed_++ } continue }
    for (let q = 0; q < k; q++) { const m = S[i * k + q] / C[i], sd = Math.sqrt(max(0, Q[i * k + q] / C[i] - m * m)), x = V[i * size + from + q]; if (abs(x - m) > least && abs(x - m) > far * sd) { V[i * size + from + q] = m; fixed_++ } }
  }
  return fixed_
}
/** The same for small folds: an ear, a nostril, the line of a lid. */
export function crease(scene, x, y, z, nx, ny, nz) { let o = 0; for (const h of [0.0014, 0.003, 0.0055, 0.009]) o += clamp(h - scene(x + nx * h, y + ny * h, z + nz * h), 0, h) / h; return clamp(1 - o * 0.32, 0, 1) }
/** How open the sky is above a point: 1 in the open, less in a crease. */
export function open(scene, x, y, z, nx, ny, nz, far = 0.16) {
  let o = 0, w = 1, all = 0
  for (const h of [0.012, 0.03, 0.06, 0.1, far]) {
    const d = scene(x + nx * h, y + ny * h, z + nz * h)
    o += (w * clamp(h - d, 0, h)) / h
    all += w
    w *= 0.82
  }
  return clamp(1 - (o / all) * 1.15, 0.06, 1)
}

/** A tube along a line of points. section(t) gives [across, up] radii. up: which way "up" of the section is. */
export function sweep(pts, rad, sides = 10, closed = false, up = [0, 1, 0.02]) {
  const P = [], N = [], I = [], n = pts.length
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? (i - 1 + n) % n : max(0, i - 1)], b = pts[closed ? (i + 1) % n : min(n - 1, i + 1)]
    let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...t) || 1
    t = t.map((v) => v / l)
    let s = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]]
    l = hypot(...s) || 1; s = s.map((v) => v / l)
    const u = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]]
    const r = typeof rad === 'function' ? rad(i / (n - 1)) : rad, [ra, rb] = Array.isArray(r) ? r : [r, r]
    for (let q = 0; q < sides; q++) {
      const g = (q / sides) * Math.PI * 2, c = Math.cos(g), d = Math.sin(g)
      P.push(...[0, 1, 2].map((e) => pts[i][e] + s[e] * c * ra + u[e] * d * rb))
      const v = [0, 1, 2].map((e) => (s[e] * c) / ra + (u[e] * d) / rb), w = hypot(...v)
      N.push(...v.map((e) => e / w))
    }
  }
  const m = closed ? n : n - 1
  for (let i = 0; i < m; i++) for (let q = 0; q < sides; q++) {
    const a = i * sides + q, b = i * sides + ((q + 1) % sides), c = ((i + 1) % n) * sides + q, d = ((i + 1) % n) * sides + ((q + 1) % sides)
    I.push(a, c, b, b, c, d)
  }
  if (!closed) for (const [i, f] of [[0, 1], [n - 1, 0]]) {
    const k = P.length / 3
    const a = pts[i], b = pts[i ? n - 2 : 1], t = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], l = hypot(...t)
    P.push(...a); N.push(...t.map((v) => v / l))
    for (let q = 0; q < sides; q++) { P.push(P[(i * sides + q) * 3], P[(i * sides + q) * 3 + 1], P[(i * sides + q) * 3 + 2]); N.push(...t.map((v) => v / l)) }
    for (let q = 0; q < sides; q++) f ? I.push(k, k + 1 + q, k + 1 + ((q + 1) % sides)) : I.push(k, k + 1 + ((q + 1) % sides), k + 1 + q)
  }
  return fixed({ P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) })
}
/** Turns every triangle to face the way its normals point. */
export function fixed(g) {
  const { P, N, I } = g
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3]
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    if (n[0] * (N[a] + N[b] + N[c]) + n[1] * (N[a + 1] + N[b + 1] + N[c + 1]) + n[2] * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t }
  }
  return g
}
/** A profile [radius, x] turned around the x axis. hard: indices where the edge is sharp. */
export function lathe(prof, seg = 64, wave) {
  const P = [], N = [], I = []
  let k = 0
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, x0] = prof[i], [r1, x1] = prof[i + 1]
    const slope = (a, b) => { const l = hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] }
    const here = slope(prof[i], prof[i + 1])
    const soft = (o) => { if (!o) return here; const s = slope(...o); if (s[0] * here[0] + s[1] * here[1] < 0.6) return here; const v = [s[0] + here[0], s[1] + here[1]], l = hypot(...v); return [v[0] / l, v[1] / l] }
    const n0 = soft(i && [prof[i - 1], prof[i]]), n1 = soft(i < prof.length - 2 && [prof[i + 1], prof[i + 2]])
    for (let q = 0; q <= seg; q++) {
      const a = (q / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), w = wave ? wave(a, i) : 0
      P.push(x0, c * (r0 + w), s * (r0 + w), x1, c * (r1 + w), s * (r1 + w))
      N.push(n0[1], c * n0[0], s * n0[0], n1[1], c * n1[0], s * n1[0])
    }
    for (let q = 0; q < seg; q++) { const a = k + q * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    k += (seg + 1) * 2
  }
  return fixed({ P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) })
}
export function moved(g, f, fn = f) {
  const P = g.P.slice(), N = g.N.slice(), o = f([0, 0, 0])
  for (let i = 0; i < P.length; i += 3) {
    const p = f([P[i], P[i + 1], P[i + 2]]), n = fn([N[i], N[i + 1], N[i + 2]])
    P.set(p, i)
    const m = [n[0] - o[0], n[1] - o[1], n[2] - o[2]], l = hypot(...m) || 1
    N.set(m.map((v) => v / l), i)
  }
  return fixed({ P, N, I: g.I.slice() })
}
export function merge(list) {
  const nv = list.reduce((a, g) => a + g.P.length / 3, 0), out = { P: new Float32Array(nv * 3), N: new Float32Array(nv * 3), T: new Uint8Array(nv * 4), J: new Uint8Array(nv * 4), W: new Uint8Array(nv * 4), I: [] }
  let v = 0
  for (const g of list) {
    out.P.set(g.P, v * 3); out.N.set(g.N, v * 3)
    if (g.T) out.T.set(g.T, v * 4)
    if (g.J) { out.J.set(g.J, v * 4); out.W.set(g.W, v * 4) }
    for (const i of g.I) out.I.push(i + v)
    v += g.P.length / 3
  }
  out.I = new Uint32Array(out.I)
  return out
}
