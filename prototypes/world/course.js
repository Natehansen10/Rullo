// GPX to a ridable path in meters. Same smoothing rules as src/lib/course.ts, but it keeps x and z too.
// x is east, z is south, y is up.
import { clamp, lerp } from './noise.js';

export const STEP = 5; // meters between samples
const EARTH = 6371008.8;

export function parseGpx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('This file is not valid GPX.');
  let nodes = [...doc.getElementsByTagNameNS('*', 'trkpt')];
  if (!nodes.length) nodes = [...doc.getElementsByTagNameNS('*', 'rtept')];
  const pts = [];
  for (const n of nodes) {
    const lat = +n.getAttribute('lat'), lon = +n.getAttribute('lon');
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const e = parseFloat(n.getElementsByTagNameNS('*', 'ele')[0]?.textContent);
    pts.push({ lat, lon, ele: Number.isFinite(e) ? e : null });
  }
  if (pts.length < 2) throw new Error('This GPX has no track to ride.');
  const name = (doc.getElementsByTagNameNS('*', 'trk')[0] ?? doc).getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim();
  return { name: name?.slice(0, 60) || 'Imported course', pts };
}

function smooth(src, half, loop) {
  const n = src.length, out = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let sum = 0, c = 0;
    for (let j = k - half; j <= k + half; j++) {
      if (!loop && (j < 0 || j >= n)) continue;
      sum += src[(j + n) % n]; c++;
    }
    out[k] = sum / c;
  }
  return out;
}

/** winding: bends a made-up course so it is not a perfect circle. Never used on a real GPX. */
export function buildPath({ name, pts }, { winding = false } = {}) {
  const k = Math.PI / 180, lat0 = pts[0].lat, lon0 = pts[0].lon, cos = Math.cos(lat0 * k);
  let P = pts.map((p) => [(p.lon - lon0) * k * EARTH * cos, -(p.lat - lat0) * k * EARTH, p.ele]);
  let known = P.find((p) => p[2] !== null)?.[2] ?? 0;
  for (const p of P) { if (p[2] === null) p[2] = known; else known = p[2]; }

  if (winding) {
    const N = P.length;
    P = P.map((p, i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, u = (i / (N - 1)) * Math.PI * 2;
      const off = 85 * Math.sin(u * 9) + 42 * Math.sin(u * 23 + 1) + 14 * Math.sin(u * 51 + 2) - 42 * Math.sin(1) - 14 * Math.sin(2);
      return [p[0] - (dz / l) * off, p[1] + (dx / l) * off, p[2]];
    });
  }

  // Resample on a fixed horizontal step.
  const X = [P[0][0]], Z = [P[0][1]], E = [P[0][2]];
  let carry = 0;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d < 0.01 || d > 5000) continue;
    let t = STEP - carry;
    for (; t <= d; t += STEP) { const f = t / d; X.push(lerp(a[0], b[0], f)); Z.push(lerp(a[1], b[1], f)); E.push(lerp(a[2], b[2], f)); }
    carry = d - (t - STEP);
  }
  const n0 = X.length;
  if (n0 < 40) throw new Error('This course is too short to ride.');
  const loop = Math.hypot(X[0] - X[n0 - 1], Z[0] - Z[n0 - 1]) < 60 && n0 > 200;
  const x = smooth(X, 3, loop), z = smooth(Z, 3, loop), e = smooth(smooth(E, 7, loop), 7, loop);
  const n = x.length, len = (n - 1) * STEP;
  let climb = 0;
  for (let i = 1; i < n; i++) climb += Math.max(0, e[i] - e[i - 1]);

  const idx = (s) => (loop ? ((s % len) + len) % len : clamp(s, 0, len - 0.001)) / STEP;
  const pick = (arr, s) => { const f = idx(s), i = Math.floor(f); return lerp(arr[i], arr[Math.min(n - 1, i + 1)], f - i); };
  const path = {
    name, x, z, e, n, len, loop, climb,
    wrap: (s) => idx(s) * STEP,
    ele: (s) => pick(e, s),
    grade: (s) => (pick(e, s + 25) - pick(e, s - 25)) / 50,
    /** Position and unit heading at s. */
    at(s, out = {}) {
      out.x = pick(x, s); out.z = pick(z, s); out.y = pick(e, s);
      const dx = pick(x, s + 5) - pick(x, s - 5), dz = pick(z, s + 5) - pick(z, s - 5), l = Math.hypot(dx, dz) || 1;
      out.dx = dx / l; out.dz = dz / l;
      return out;
    },
  };
  return path;
}
