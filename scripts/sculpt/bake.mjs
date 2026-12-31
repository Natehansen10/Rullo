// Makes the rider and the bike. Sculpts every piece, thins it out for how near it is seen, and writes three files into
// src/world/figure that belong together: road.bin (all a ride needs), close.bin (the same pieces for a look from close by)
// and measures.ts (where the seams, the ear and the hairline are, for the shader that paints them).
//
//   npm i --no-save meshoptimizer@0.22.0    (npm install brings another version, which thins every piece a little differently)
//   node scripts/sculpt/bake.mjs            about two minutes; needs Node 22.18 or later, which reads rig.ts as it is
//
// Everything here is made from formulas (person, head, hair and bike.mjs): no model, scan or picture goes in.
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
import { MeshoptEncoder as Order, MeshoptSimplifier as Thin } from 'meshoptimizer'
import * as R from '../../src/world/figure/rig.ts'
import { merge } from './sdf.mjs'
import { person, FRAMES } from './person.mjs'
import * as K from './head.mjs'
import { trueEdges } from './edges.mjs'
import { hair } from './hair.mjs'
import { bike } from './bike.mjs'

const { version } = JSON.parse(fs.readFileSync(new URL('../../node_modules/meshoptimizer/package.json', import.meta.url), 'utf8'))
if (version !== '0.22.0') throw new Error(`These shapes were thinned with meshoptimizer 0.22.0 and this is ${version}. First: npm i --no-save meshoptimizer@0.22.0`)

const { LEAD } = R
const { toHead, almond, lipTop, lipBot, headL } = K
const OUT = new URL('../../src/world/figure/', import.meta.url)
const t0 = performance.now()
const say = (...a) => console.log(...a, Math.round((performance.now() - t0) / 1000) + ' s')
await Promise.all([Thin.ready, Order.ready])
Thin.useExperimentalFeatures = true

const ease = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const at = (g, i) => toHead(g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2])

// ---------- thinning: fewer triangles where a shape is flat. The smooth normals stay, so it looks the same. ----------

/** Under the nose: how high the edge of the nostrils is. */
const under = (ax) => -0.0406 + 0.0015 * ease(0.0020, 0.0080, ax) + 0.0022 * ease(0.0080, 0.0150, ax) + 0.0028 * ease(0.0150, 0.0225, ax)

/** In a crease a single point can catch the light alone. Round the mouth and the nose each point takes most of its direction from the faces around it. */
function calm(g) {
  const { P, N, I } = g, n = P.length / 3, F = new Float32Array(n * 3), on = new Uint8Array(n)
  for (let i = 0; i < n; i++) { const [x, y, z] = at(g, i); if (z < -0.07 && Math.abs(x) < 0.030 && y < -0.016 && y > -0.080) on[i] = 1 }
  for (let t = 0; t < I.length; t += 3) {
    if (!on[I[t]] && !on[I[t + 1]] && !on[I[t + 2]]) continue
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], u = [0, 1, 2].map((e) => P[b + e] - P[a + e]), w = [0, 1, 2].map((e) => P[c + e] - P[a + e]), q = R.cross(u, w)
    for (const v of [a, b, c]) for (let e = 0; e < 3; e++) F[v + e] += q[e]
  }
  for (let i = 0; i < n; i++) {
    if (!on[i]) continue
    const o = i * 3, l = Math.hypot(F[o], F[o + 1], F[o + 2]) || 1, d = (F[o] * N[o] + F[o + 1] * N[o + 1] + F[o + 2] * N[o + 2]) / l, s = d < -0.2 ? 0 : 0.65
    const m = [0, 1, 2].map((e) => N[o + e] * (1 - s) + (F[o + e] / l) * s), r = Math.hypot(...m) || 1
    for (let e = 0; e < 3; e++) N[o + e] = m[e] / r
  }
}

/** Round the lips, the end of the nose and in the ears the light turns fast, so more points stay there. */
function dense(g, i) {
  const [x, y, z] = at(g, i), ax = Math.abs(x)
  return 1 + 2.6 * ease(0.032, 0.026, ax) * ease(-0.082, -0.077, y) * ease(-0.042, -0.047, y) * ease(-0.055, -0.065, z)
    + 1.8 * ease(0.037, 0.031, ax) * ease(-0.043, -0.039, y) * ease(-0.010, -0.016, y) * ease(-0.070, -0.080, z)
    + 3.2 * ease(0.020, 0.014, ax) * ease(-0.030, -0.022, y) * ease(0.022, 0.014, y) * ease(-0.080, -0.086, z)
    + 2.2 * ease(0.056, 0.064, ax) * ease(0.040, 0.034, Math.abs(z - 0.0246)) * ease(0.042, 0.036, Math.abs(y + 0.0036))
}

/** Right round the eyes every point stays: across a long triangle the light on a lid would run down the cheek. The same along the lips, at the corners of the mouth and in the creases round the end of the nose. */
function stays(g) {
  const lock = new Uint8Array(g.P.length / 3)
  for (let i = 0; i < lock.length; i++) {
    const [x, y, z] = at(g, i), ax = Math.abs(x)
    if (z < -0.06 && Math.abs(y - 0.0085) < 0.02 && Math.abs(ax - 0.0315) < 0.024) { const a = almond(ax, y); if (a > 0.0002 && a < 0.0030) lock[i] = 1 }
    if (z < -0.06 && y < -0.05 && y > -0.066 && ((ax < 0.0225 && Math.abs(y - lipTop(ax)) < 0.0013) || Math.hypot(ax - 0.0240, y + 0.0588) < 0.0032)) lock[i] = 1
    if (z < -0.06 && y < -0.055 && y > -0.072 && ax < 0.0235 && Math.abs(y - lipBot(ax)) < 0.0010) lock[i] = 1
    if (z < -0.080 && y < -0.016 && y > -0.045 && ((ax < 0.0240 && Math.abs(y - under(ax)) < 0.0022) || Math.hypot(ax - 0.0118, y + 0.0358) < 0.0042 || (ax > 0.0205 && ax < 0.0250 && y < -0.018 && y > -0.034))) lock[i] = 1
  }
  return lock
}

/** A needle of a triangle folds over itself when the face moves. Turn its long side toward the neighbor, so two even ones take its place. */
function even(g, ratio = 0.13) {
  const { P, N, I } = g, key = (a, b) => a * 1e6 + b, far = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2])
  // How even a triangle is (its height over its longest side), minus when it faces away from its own shading.
  const look = (a, b, c) => {
    const p = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], A = p(a), n = R.cross(R.sub(p(b), A), R.sub(p(c), A)), L = Math.max(far(a, b), far(b, c), far(c, a))
    let d = 0
    for (const v of [a, b, c]) d += n[0] * N[v * 3] + n[1] * N[v * 3 + 1] + n[2] * N[v * 3 + 2]
    return (Math.hypot(...n) / (L * L + 1e-12)) * (d < 0 ? -1 : 1)
  }
  for (let pass = 0; pass < 6; pass++) {
    const E = new Map(), used = new Uint8Array(I.length / 3)
    let turned = 0
    for (let t = 0; t < I.length; t += 3) for (let q = 0; q < 3; q++) E.set(key(I[t + q], I[t + ((q + 1) % 3)]), t)
    for (let t = 0; t < I.length; t += 3) {
      if (used[t / 3]) continue
      const s = look(I[t], I[t + 1], I[t + 2])
      if (s > ratio) continue
      let q = 0, L = 0
      for (let e = 0; e < 3; e++) { const l = far(I[t + e], I[t + ((e + 1) % 3)]); if (l > L) { L = l; q = e } }
      const a = I[t + q], b = I[t + ((q + 1) % 3)], m = I[t + ((q + 2) % 3)], o = E.get(key(b, a))
      if (o === undefined || o === t || used[o / 3]) continue
      const d = [I[o], I[o + 1], I[o + 2]].find((v) => v !== a && v !== b)
      if (d === undefined || d === m || E.has(key(m, d)) || E.has(key(d, m))) continue
      if (Math.min(look(a, d, m), look(d, b, m)) < Math.max(0.02, Math.min(s, look(I[o], I[o + 1], I[o + 2])) * 1.4)) continue
      I[t] = a; I[t + 1] = d; I[t + 2] = m; I[o] = d; I[o + 1] = b; I[o + 2] = m
      used[t / 3] = used[o / 3] = 1
      turned++
    }
    if (!turned) break
  }
}

/** err: how far a surface may move, meters. keep: the least share of the triangles. hold: how much a change of direction counts. */
function thin(g, err, keep = 0.05, hold = 0.03) {
  const n = g.P.length / 3, head = g.name === 'head', best = head && hold === 0.03, real = (x, y, z) => headL(...toHead(x, y, z)), onHead = (p) => toHead(...p)[1] > -0.10
  if (g.I.length < 600) return g
  if (head && !g.set) { g.set = true; trueEdges(g, real, onHead) }
  if (best) calm(g)
  // The neck keeps enough points to bend smoothly.
  const c = head ? 7 : 6, A = new Float32Array(n * c)
  for (let i = 0; i < n; i++) {
    const k = best ? dense(g, i) : 1
    for (let q = 0; q < 3; q++) A[i * c + q] = g.N[i * 3 + q] * k
    A[i * c + 3] = (k * (g.T?.[i * 4 + 2] ?? 0)) / 255
    A[i * c + 4] = (k * (g.T?.[i * 4 + 3] ?? 0)) / 255
    A[i * c + 5] = (k * (g.T?.[i * 4 + 1] ?? 0)) / 255
    if (head && g.J) for (let q = 0; q < 4; q++) if (g.J[i * 4 + q] === LEAD.head) A[i * c + 6] += g.W[i * 4 + q] / 255
  }
  const turn = best ? 0.048 : hold, tint = /bare|fingers/.test(g.name) ? [hold * 1.6, hold * 2.4] : [hold * 0.66, hold * 0.66]
  const target = Math.max(keep < 0.05 ? 90 : 300, Math.floor((g.I.length * (best ? 0.074 : keep)) / 3) * 3)
  const [I] = Thin.simplifyWithAttributes(g.I, g.P, 3, A, c, [turn, turn, turn, ...tint, head ? hold * 0.22 : 0, ...(head ? [hold * 0.9] : [])], best ? stays(g) : null, target, err, ['ErrorAbsolute'])
  const map = new Int32Array(n).fill(-1), J = new Uint32Array(I.length)
  let m = 0
  I.forEach((v, i) => { if (map[v] < 0) map[v] = m++; J[i] = map[v] })
  const out = { P: new Float32Array(m * 3), N: new Float32Array(m * 3), T: new Uint8Array(m * 4), J: new Uint8Array(m * 4), W: new Uint8Array(m * 4), I: J, name: g.name }
  for (let v = 0; v < n; v++) {
    const k = map[v]
    if (k < 0) continue
    out.P.set(g.P.subarray(v * 3, v * 3 + 3), k * 3)
    out.N.set(g.N.subarray(v * 3, v * 3 + 3), k * 3)
    for (const q of ['T', 'J', 'W']) if (g[q]) out[q].set(g[q].subarray(v * 4, v * 4 + 4), k * 4)
  }
  if (head) { even(out); if (best) trueEdges(out, real, onHead) }
  return out
}

// ---------- the pieces, close by and from the road ----------

/** How far each surface may move, meters, seen from close by. */
const ERR = { jersey: 0.0006, collar: 0.00012, shorts: 0.001, legs: 0.0005, arms: 0.0004, sock: 0.0007, shoe: 0.0007, glove: 0.0004, fingers: 0.00025, bare: 0.00022, head: 0.00025, hair: 0.0006, beard: 0.0005, cap: 0.0002, brim: 0.0004, helmet: 0.00028, liner: 0.0015, frame: 0.0006, cockpit: 0.0006, saddle: 0.0008, crank: 0.0006, mech: 0.0007 }
const err = (g) => ERR[g.name] ?? 0.0006
/** Big smooth cloth shows uneven shading first, so it keeps more. */
const cloth = (g) => ['jersey', 'shorts', 'arms', 'legs'].includes(g.name)
const close = {}
const road = {}

const body = person(1)
const { extra } = body
say('sculpted the rider')
close.person = merge(body.map((g) => thin(g, err(g))))
close.personMid = merge(body.map((g) => (cloth(g) ? thin(g.far ?? g, err(g) * 2, 0.02, 0.03) : thin(g, err(g) * 3.2, 0.02, 0.01))))
road.person = merge(body.map((g) => (cloth(g) ? thin(g.far ?? g, err(g) * 2, 0.02, 0.02) : thin(g, err(g) * 4, 0.008, 0.004))))
/** Only for shadows, and for riders you can see through. */
road.personLow = merge(body.filter((g) => !['fingers', 'bare'].includes(g.name)).map((g) => thin(g.far ?? g, err(g) * 16, 0.004, 0.001)))
for (const [k, list] of Object.entries(extra)) {
  close[k] = merge(list.map((g) => thin(g, err(g))))
  road[k] = merge(list.map((g) => thin(g.far ?? g, g.name === 'helmet' ? 0.002 : 0.003, 0.015, 0.0018)))
}
say('thinned the rider')

// The chain is drawn by the page, so its single link stays here.
const { link: _, ...pieces } = bike()
for (const [k, list] of Object.entries(pieces)) {
  close[k] = merge(list.map((g) => (g.hard ? g : thin(g, err(g)))))
  road[k] = merge(list.map((g) => thin(g, 0.0022, 0.02, 0.004)))
}
say('made the bike')

for (const [k, list] of Object.entries(hair())) {
  const few = /moustache|goatee/.test(k) ? 0.0012 : 0.0016
  close[k] = merge(list.map((g) => (g.hard ? g : thin(g, g.name === 'hair' ? 0.0007 : 0.0005, 0.02, 0.012))))
  const seen = list.filter((g) => !g.hard || g.far)
  if (seen.length) road[k] = merge(seen.map((g) => g.far ?? g).map((g) => (g.hard ? g : thin(g, few, 0.015, 0.003))))
}
say('laid the hair')

// ---------- packing ----------

/**
 * Small, and quick to open. Every number is kept as its change from the one before it, which gzip packs well: positions in
 * steps of `step` meters, then the way the surface faces, what it is made of, the bones that hold it, and the triangles.
 * src/world/figure/load.ts reads it back.
 */
function pack(set, step, exact) {
  const head = {}, parts = []
  const column = (n, get, wide) => {
    const lo = Buffer.alloc(n), hi = Buffer.alloc(wide ? n : 0)
    let last = 0
    for (let i = 0; i < n; i++) {
      const v = get(i), d = ((v - last) << 16) >> 16
      last = v
      if (wide) { const z = ((d << 1) ^ (d >> 31)) & 0xffff; lo[i] = z & 255; hi[i] = z >> 8 } else lo[i] = d & 255
    }
    parts.push(lo, hi)
  }
  for (const [k, g] of Object.entries(set)) {
    const I = Uint32Array.from(g.I), [map, n] = Order.reorderMesh(I, true, true), from = new Uint32Array(n)
    map.forEach((to, v) => { if (to !== 0xffffffff) from[to] = v })
    if (n > 65535) throw new Error(`${k}: ${n} points, more than two bytes can count`)
    const skin = /^person/.test(k)
    head[k] = { n, i: I.length, ...(skin ? { skin: 1 } : {}) }
    for (let c = 0; c < 3; c++) column(n, (i) => Math.round(g.P[from[i] * 3 + c] / step), true)
    if (exact) for (let c = 0; c < 3; c++) column(n, (i) => Math.round(g.N[from[i] * 3 + c] * 127))
    else {
      // The way a surface faces as a place on an octahedron laid flat: two numbers in place of three.
      const flat = Array.from(from, (v) => {
        let [x, y, z] = [g.N[v * 3], g.N[v * 3 + 1], g.N[v * 3 + 2]]
        const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1
        x /= s; y /= s
        if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)]
        return [Math.round(x * 127), Math.round(y * 127)]
      })
      for (let c = 0; c < 2; c++) column(n, (i) => flat[i][c])
    }
    for (let c = 0; c < 4; c++) column(n, (i) => g.T[from[i] * 4 + c])
    if (skin) for (const a of [g.J, g.W]) for (let c = 0; c < 4; c++) column(n, (i) => a[from[i] * 4 + c])
    // A triangle's corners, counted back from the newest point so far.
    const lo = Buffer.alloc(I.length), hi = Buffer.alloc(I.length)
    let top = 0
    I.forEach((v, i) => { const d = top - v; if (d === 0) top++; lo[i] = d & 255; hi[i] = d >> 8 })
    parts.push(lo, hi)
  }
  const json = Buffer.from(JSON.stringify({ step, exact, meshes: head })), size = Buffer.alloc(4)
  size.writeUInt32LE(json.length)
  return { head, file: gzipSync(Buffer.concat([size, json, ...parts]), { level: 9 }) }
}
for (const [name, set, step, exact] of [['road', road, 0.00025, false], ['close', close, 0.0001, true]]) {
  const { head, file } = pack(set, step, exact)
  fs.writeFileSync(new URL(name + '.bin', OUT), file)
  say(`${name}.bin: ${file.length} bytes, ${Object.values(head).reduce((a, h) => a + h.i / 3, 0)} triangles`)
}

// ---------- the measures the shader and the skeleton need ----------

const tidy = (v) => (Array.isArray(v) ? v.map(tidy) : typeof v === 'number' ? Number(v.toFixed(7)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v)
const limb = ({ a, s, f, o }) => ({ a, s, f, o })
const { thigh, shin, upper, fore, H, back, nrm, LEG_END, SOCK, SLEEVE } = FRAMES
const line = (what, name, v, type = '') => `/** ${what} */\nexport const ${name}${type} = ${JSON.stringify(tidy(v)).replace(/"([a-zA-Z]\w*)":/g, ' $1: ').replace(/,(?=\S)/g, ', ').replace(/\{ /g, '{ ').replace(/\}/g, ' }').replace(/ {2,}/g, ' ')}\n`
fs.writeFileSync(new URL('measures.ts', OUT), [
  `/**\n * Written by scripts/sculpt/bake.mjs with road.bin and close.bin. Do not edit: the three only fit each other.\n * Where the shapes have their seams, folds and edges, for the shader that draws them there (paint.ts) and the bones (figure.ts).\n * Meters. Places on the head are in the head's own axes, from its middle.\n */\nimport type { P3 } from './rig'\n\ntype Line = P3[]\n`,
  line("A limb's own axes: where it starts, along it, to its front, outward.", 'LIMBS', { thigh: limb(thigh), shin: limb(shin), upper: limb(upper), fore: limb(fore) }, ": Record<'thigh' | 'shin' | 'upper' | 'fore', { a: P3; s: P3; f: P3; o: P3 }>"),
  line('The trunk: the middle of the hips, the way up the spine, and off it to the back.', 'TRUNK', { H, back, nrm }, ': { H: P3; back: P3; nrm: P3 }'),
  line('Along the thigh to the hem of the shorts, along the shin to the top of the sock, along the upper arm to the hem of the sleeve.', 'CUT', { shorts: LEG_END, sock: SOCK, sleeve: SLEEVE }),
  line('The opening of the eye: half its width, how far up and down, and how much lower its outer end hangs.', 'LID', K.LID, ': P3'),
  line('', 'LIDS', K.LIDS).replace('/**  */\n', ''),
  line('The ear: its middle, its own axes (front to back, up, out of the head), half its width, and how much wider it is at the top.', 'EAR', { at: K.EAR, p: K.EARP, q: K.EARQ, n: K.EARN, w: K.EARW, t: K.EART }, ': { at: P3; p: P3; q: P3; n: P3; w: number; t: number }'),
  line('How the ear is drawn, in its own plane.', 'EARWAY', K.EARWAY, ": Record<'groove' | 'fold' | 'hollow' | 'notch' | 'ridge', Line>"),
  line('Lines a beard grows along: across, up, half its width. ring: the bare ring round the lips.', 'BEARD', K.PTS, ': { lip: Line; corners: Line; chin: Line; ring: P3 }'),
  line('Where each haircut grows away from, as a direction from the middle of the head.', 'POLE', Object.fromEntries(Object.entries(K.HAIR).map(([k, h]) => [k, h.pole])), ": Record<'crop' | 'side' | 'back' | 'curls' | 'long' | 'under', P3>"),
].join('\n'))
say('done')
