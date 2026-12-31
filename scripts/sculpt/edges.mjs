/** Between two triangles there are two ways to run the edge. Take the one that lies closer to the real surface, so a thin ridge stays a clean line. `f` is the true shape, `on` says where to look. */
export function trueEdges(g, f, on, passes = 8) {
  const { P, N, I } = g, key = (a, b) => a * 1e6 + b, at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], mid = (a, b) => { const A = at(a), B = at(b); return [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2] }
  const look = (a, b, c) => { const A = at(a), B = at(b), C = at(c), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], v = [C[0] - B[0], C[1] - B[1], C[2] - B[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n), L = Math.max(Math.hypot(...u), Math.hypot(...w), Math.hypot(...v)); let s = 9; for (const q of [a, b, c]) s = Math.min(s, (n[0] * N[q * 3] + n[1] * N[q * 3 + 1] + n[2] * N[q * 3 + 2]) / (l || 1)); return [l / (L * L + 1e-12), s] }
  let all = 0
  for (let pass = 0; pass < passes; pass++) {
    const E = new Map(), used = new Uint8Array(I.length / 3); let k = 0
    for (let t = 0; t < I.length; t += 3) for (let q = 0; q < 3; q++) E.set(key(I[t + q], I[t + ((q + 1) % 3)]), t)
    for (let t = 0; t < I.length; t += 3) for (let q = 0; q < 3; q++) {
      if (used[t / 3]) break
      const a = I[t + q], b = I[t + ((q + 1) % 3)], m = I[t + ((q + 2) % 3)]; if (a > b) continue
      const o = E.get(key(b, a)); if (o === undefined || used[o / 3]) continue
      const p = mid(a, b); if (!on(p)) continue
      const d = [I[o], I[o + 1], I[o + 2]].find((v) => v !== a && v !== b); if (d === undefined || d === m || E.has(key(m, d)) || E.has(key(d, m))) continue
      const now = Math.abs(f(...p)); if (now < 1.2e-5) continue
      const alt = Math.abs(f(...mid(m, d))); if (alt > now * 0.8) continue
      const n1 = look(a, d, m), n2 = look(d, b, m), o1 = look(a, b, m), o2 = look(b, a, d)
      if (Math.min(n1[0], n2[0]) < Math.min(0.10, Math.min(o1[0], o2[0]) * 0.8) || Math.min(n1[1], n2[1]) < Math.min(0.3, Math.min(o1[1], o2[1]))) continue
      I[t] = a; I[t + 1] = d; I[t + 2] = m; I[o] = d; I[o + 1] = b; I[o + 2] = m; used[t / 3] = used[o / 3] = 1; k++
    }
    all += k; if (!k) break
  }
  return all
}
