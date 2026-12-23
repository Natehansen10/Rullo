// The shape of the land around a course: height and color at any point.
// The road decides the height next to it; noise takes over with distance.
import { clamp, lerp, ss, noise, fbm } from './noise.js';
import { STEP } from './course.js';

const CELL = 60, REACH = 120, NODE = 160;

export function makeLand(path) {
  const { x: PX, z: PZ, e: PE, n } = path;
  const cells = new Map();
  const key = (i, j) => i * 73856093 + j;
  for (let i = 0; i < n; i += 2) {
    const k = key(Math.floor(PX[i] / CELL), Math.floor(PZ[i] / CELL));
    (cells.get(k) ?? cells.set(k, []).get(k)).push(i);
  }

  /** Nearest road within REACH: distance, height there, and a soft average for further out. */
  const N = { d: 1e9, e: 0, soft: 0, i: 0 };
  function near(x, z) {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    let best = 1e18, bi = -1, sw = 0, se = 0;
    for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) {
      const c = cells.get(key(i, j));
      if (!c) continue;
      for (const k of c) {
        const dx = PX[k] - x, dz = PZ[k] - z, d2 = dx * dx + dz * dz;
        if (d2 < best) { best = d2; bi = k; }
        const w = 1 / ((d2 + 9) * (d2 + 9)); sw += w; se += w * PE[k];
      }
    }
    if (bi < 0 || best > REACH * REACH) { N.d = 1e9; return N; }
    best = 1e18;
    for (let k = Math.max(0, bi - 3); k < Math.min(n - 1, bi + 3); k++) {
      const ax = PX[k], az = PZ[k], bx = PX[k + 1] - ax, bz = PZ[k + 1] - az;
      const t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1), 0, 1);
      const dx = ax + bx * t - x, dz = az + bz * t - z, d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; N.e = lerp(PE[k], PE[k + 1], t); N.i = k; }
    }
    N.d = Math.sqrt(best); N.soft = se / sw;
    return N;
  }

  // Broad height far from the road: a weighted average of the whole course on a coarse grid, filled in as needed.
  const sparse = [];
  for (let i = 0; i < n; i += Math.round(200 / STEP)) sparse.push(i);
  const nodes = new Map();
  function node(i, j) {
    const k = key(i, j);
    let v = nodes.get(k);
    if (v) return v;
    let sw = 0, se = 0, best = 1e18;
    const x = i * NODE, z = j * NODE;
    for (const q of sparse) {
      const d2 = (PX[q] - x) ** 2 + (PZ[q] - z) ** 2, w = 1 / (d2 + 40000) ** 1.5;
      if (d2 < best) best = d2;
      sw += w; se += w * PE[q];
    }
    nodes.set(k, (v = [se / sw, Math.sqrt(best)]));
    return v;
  }
  const B = { e: 0, d: 0 };
  function broad(x, z) {
    const fx = x / NODE, fz = z / NODE, i = Math.floor(fx), j = Math.floor(fz);
    const u = ss(0, 1, fx - i), v = ss(0, 1, fz - j), a = node(i, j), b = node(i + 1, j), c = node(i, j + 1), d = node(i + 1, j + 1);
    B.e = lerp(lerp(a[0], b[0], u), lerp(c[0], d[0], u), v);
    B.d = lerp(lerp(a[1], b[1], u), lerp(c[1], d[1], u), v);
    return B;
  }

  // Lakes: beside flat stretches, on the side with more room.
  const lakes = [];
  for (let s = 620; s < path.len - 400; s += 700) {
    let lo = 1e9, hi = -1e9;
    for (let q = s - 260; q <= s + 260; q += 40) { const e = path.ele(q); lo = Math.min(lo, e); hi = Math.max(hi, e); }
    if (hi - lo > 13) continue;
    const p = path.at(s), r = 130 + 60 * Math.abs(noise(s * 0.013, 3)), side = noise(s * 0.01, 9) > -0.2 ? 1 : -1;
    const off = side * (r + 26), cx = p.x - p.dz * off, cz = p.z + p.dx * off;
    if (near(cx, cz).d < r * 0.75) continue;
    lakes.push({ x: cx, z: cz, r, level: lo - 2.4, s });
    s += 2600;
  }

  /** Ground height. res is the mesh spacing, so a coarse mesh keeps clear of the road. */
  function height(x, z, res = 4) {
    const b = broad(x, z), be = b.e, bd = b.d;
    const roll = 27 * fbm(x / 340, z / 340, 4) + 4 * noise(x / 75, z / 75);
    const hill = 340 * Math.max(0, fbm(x / 1500 + 5, z / 1500, 4) + 0.12) * ss(90, 1000, bd);
    let h = be + roll * ss(0, 170, bd) + hill;
    const r = near(x, z), d = r.d;
    if (d < REACH) {
      const flat = 5.2 + res * 1.42, road = lerp(r.e, r.soft, ss(flat, flat + 34, d));
      h = lerp(road - 0.22 - res * 0.035, h + (h - road > 0 ? 2 : -1) * ss(0, 30, d), ss(flat, REACH - 4, d));
      h += 0.35 * noise(x / 7, z / 7) * ss(flat, flat + 10, d);
    } else h += 0.35 * noise(x / 7, z / 7);
    for (const L of lakes) {
      const dl = Math.hypot(x - L.x, z - L.z) / (L.r * (1 + 0.28 * noise(x / 90, z / 90)));
      if (dl > 1.75) continue;
      const keep = ss(9 + res, 34 + res, d);
      h = lerp(h, Math.max(h, L.level + 1.2), keep * (1 - ss(1.5, 1.75, dl)));
      h = lerp(h, L.level + (dl - 1) * 7, (1 - ss(0.85, 1.4, dl)) * keep);
    }
    return h;
  }

  /** 0 to 1: how wooded it is here. */
  const forest = (x, z) => ss(0.02, 0.24, fbm(x / 300 + 40, z / 300, 3) + 0.05);

  const mix3 = (o, r, g, b, t) => { o[0] += (r - o[0]) * t; o[1] += (g - o[1]) * t; o[2] += (b - o[2]) * t; };
  /** Ground color, linear. slope is 0 flat to 1 vertical. */
  function color(x, z, h, slope, o, far = false) {
    const m = fbm(x / 150, z / 150 + 80, 3), p = noise(x / 28, z / 28);
    o[0] = 0.255; o[1] = 0.262; o[2] = 0.072;                           // summer grass
    mix3(o, 0.115, 0.185, 0.05, ss(-0.05, 0.3, m + p * 0.06));             // greener hollows
    mix3(o, 0.47, 0.355, 0.13, ss(-0.02, 0.34, -m + p * 0.08) * 0.9);     // dry gold
    const f = forest(x, z);
    mix3(o, 0.045, 0.075, 0.028, f * (far ? 0.85 : 0.5));
    mix3(o, 0.25, 0.215, 0.165, ss(0.17, 0.34, slope));                    // bare rock and dirt
    for (const L of lakes) if (Math.abs(x - L.x) < L.r * 2 && Math.abs(z - L.z) < L.r * 2) mix3(o, 0.3, 0.26, 0.18, 1 - ss(0.4, 1.7, Math.abs(h - L.level)));
    if (!far) { const d = near(x, z).d; mix3(o, 0.3, 0.255, 0.18, (1 - ss(4.3, 6, d + p * 0.6)) * 0.6); }
    return o;
  }
  const wet = (x, z, h) => lakes.some((L) => h < L.level + 0.5 && Math.hypot(x - L.x, z - L.z) < L.r * 1.7);

  /** Between a lake and the road: kept open so the water shows. */
  const view = (x, z) => lakes.some((L) => Math.hypot(x - L.x, z - L.z) < L.r * 1.75) && near(x, z).d < 90;

  return { view, near, height, color, forest, lakes, wet, broad };
}
