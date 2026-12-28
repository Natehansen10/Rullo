/**
 * The ride as a model on a table: the real road, the land around it, and the
 * workout standing on it in its zone colors. The setup page draws it
 * (src/components/StartPage.tsx). It is a picture of a plan (src/lib/ridePreview.ts):
 * it reads nothing from the ride and sends nothing.
 *
 * The land away from the road is made up, as it is in the riding world. The
 * road, its hills and where each interval lands are the ride's own.
 */
import * as THREE from 'three'
import type { Course } from '../lib/course'
import type { Moment, Preview } from '../lib/ridePreview'
import { zoneAt } from '../lib/workout'
import { clamp } from './noise'
import { makeRoad } from './path'

/** Land squares along each side, how far it reaches, and how tall 100% of FTP stands. The road is about 2 across. */
const GRID = 190
const REACH = 1.75
const WALL = 0.26
/** One look along the whole ride. */
const PLAY_S = 26
const DROP_MS = 1700
/** More than this many pixels is not worth drawing. */
const MAX_PIXELS = 4.2e6
/** How many points along the road the land is shaped by. */
const SHAPED_BY = 300

type P3 = [number, number, number]
/** A place on the table, and how far along the road it is (0 to 1). */
type Place = [number, number, number, number]

const ease = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3)
const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
const noise = (x: number, y: number) => {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const u = x - i
  const v = y - j
  const a = u * u * (3 - 2 * u)
  const b = v * v * (3 - 2 * v)
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
}
const hills = (x: number, y: number) => noise(x * 2.2, y * 2.2) * 0.62 + noise(x * 5 + 9, y * 5) * 0.27 + noise(x * 11, y * 11 + 4) * 0.11

const attr = (a: number[] | Float32Array, n: number) => new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), n)

export interface TableLook {
  /** Zone 1 to 7, then the road, then a friend. CSS colors. */
  zones: string[]
  road: string
  friend: string
  calm: boolean
}

export interface TableRide {
  course: Course | null
  preview: Preview
  ftpW: number
  /** The stretch of road shown, as shares of the course. */
  window: [number, number]
  /** Changes when the picture should. */
  key: string
}

export interface TableFit {
  width: number
  height: number
  /** How far the model sits from the middle, in pixels. */
  dx: number
  dy: number
  /** Bigger is further away. */
  zoom: number
}

export type Table = ReturnType<typeof createTable>

/** Throws where the browser cannot draw 3D. */
export function createTable(host: HTMLElement, look: TableLook) {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  host.append(canvas)
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera(34, 1, 0.01, 30)
  const { calm } = look
  const zones = look.zones.map((c) => new THREE.Color(c))
  // Zone 2 is nearly gray as light on the land: pushed to blue, as the riding world does.
  zones[1]?.multiply(new THREE.Color(0.55, 0.9, 1.45))
  const cream = new THREE.Color(look.road)
  const friendly = new THREE.Color(look.friend)
  const U = { uDay: { value: 0 }, uGrow: { value: 0 }, uRise: { value: 0 }, uLit: { value: 0 }, uPx: { value: 1 } }

  const landMat = new THREE.ShaderMaterial({
    transparent: true, uniforms: U,
    vertexShader: `attribute float near; attribute vec3 glow; uniform float uRise; varying float vH,vR,vN; varying vec3 vG,vNo,vP;
      void main(){ vec3 p=position; vR=length(p.xz); p.y*=uRise; vH=position.y; vN=near; vG=glow; vNo=normal; vP=p; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `uniform float uDay,uRise,uLit; varying float vH,vR,vN; varying vec3 vG,vNo,vP;
      float line(float k){ float h=vH*k, w=fwidth(h); float d=abs(fract(h-.5)-.5)/max(w,1e-4); return (1.-smoothstep(.5,1.5,d))*(1.-smoothstep(.25,.7,w)); }
      void main(){ float edge=1.-smoothstep(1.05,1.7,vR+.05*sin(atan(vP.z,vP.x)*7.)); if(edge<.004) discard;
        float near=exp(-vN*13.), wide=exp(-vN*4.);
        vec3 n=normalize(vNo);
        float l=line(38.);
        vec3 night=mix(vec3(.006,.012,.024),vec3(.012,.026,.05),clamp(vH*3.,0.,1.));
        night+=l*mix(vec3(.10,.19,.32),vG*.95,clamp(wide*1.5*uLit,0.,1.))*(.45+wide);
        night+=vG*near*.34*uLit;
        float sun=max(0.,dot(n,normalize(vec3(-.62,.5,.42)))), high=smoothstep(.25,.7,vH), flatt=smoothstep(.75,.97,n.y);
        vec3 grass=mix(vec3(.30,.24,.13),vec3(.27,.30,.12),flatt); grass=mix(grass,vec3(.46,.33,.24),high*.8);
        vec3 day=grass*(vec3(.20,.17,.24)+vec3(1.25,.82,.46)*sun)+l*vec3(.10,.07,.03)+vG*near*.12*uLit;
        day=mix(day,vec3(.42,.27,.25),smoothstep(.8,1.75,vR)*.5);
        gl_FragColor=vec4(mix(night,day,uDay),edge*uRise);
        gl_FragColor.rgb=pow(gl_FragColor.rgb,vec3(1./2.2)); }`,
  })
  const roadMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, uniforms: U,
    vertexShader: `attribute vec3 tint; attribute float along; uniform float uRise; varying vec3 vC; varying float vS; void main(){ vC=tint; vS=along; vec3 p=position; p.y=p.y*uRise; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `uniform float uGrow,uRise; varying vec3 vC; varying float vS; void main(){ vec3 c=vS<0.||vS>uGrow?vec3(.94,.925,.895):mix(vC,vec3(1.),.25); gl_FragColor=vec4(c,uRise*(vS<0.?.62:1.)); }`,
  })
  const wallMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: U,
    vertexShader: `attribute vec3 tint; attribute float along,up,tall; uniform float uGrow; varying vec3 vC; varying float vU,vS; void main(){ vC=tint; vU=up; vS=along; float g=clamp((uGrow*1.12-along)*9.,0.,1.); g=1.-pow(1.-g,3.); vec3 p=position; p.y+=up*tall*g; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `uniform float uGrow,uDay; varying vec3 vC; varying float vU,vS; void main(){ if(vS>uGrow*1.12) discard; float px=fwidth(vU); float top=smoothstep(1.-px*3.2,1.-px*2.,vU); float a=mix(.10,.62,pow(vU,1.5)); a=mix(a,mix(.22,.86,vU),uDay); gl_FragColor=vec4(mix(vC,mix(vC,vec3(1.),.45),top),max(a,top)); }`,
  })
  const dotMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, uniforms: U,
    vertexShader: `attribute vec3 tint; attribute float big; uniform float uPx; varying vec3 vC; void main(){ vC=tint; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=big*uPx; }`,
    fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float core=1.-smoothstep(.30,.36,d), ring=1.-smoothstep(.42,.48,d); float g=exp(-d*d*4.)*.55; gl_FragColor=vec4(mix(vec3(.07),mix(vC,vec3(1.),.15),core)*max(ring,.0)+vC*(1.-ring),max(ring,g*(1.-smoothstep(.8,1.,d)))); }`,
  })
  const dots = new THREE.BufferGeometry()
  dots.setAttribute('position', attr(new Float32Array(6), 3))
  dots.setAttribute('tint', attr([...cream.toArray(), ...friendly.toArray()], 3))
  dots.setAttribute('big', attr([46, 0], 1))
  const dotMesh = new THREE.Points(dots, dotMat)
  dotMesh.frustumCulled = false
  dotMesh.renderOrder = 9
  scene.add(dotMesh)

  interface Laid {
    course: Course | null
    loop: boolean
    places: Place[]
    /** A place on the table at a share of the course. */
    at: (f: number) => P3
    /** Meters of the ride as a share of the course. Over 1: around again, or stopped at the end of a road that does not loop. */
    share: (m: number) => number
    few: Place[]
    /** For each corner of the land, the nearest of `few`. */
    who: Uint16Array
  }
  let laid: Laid | null = null
  let ride: { moments: Moment[]; share: Float64Array } | null = null
  let land: THREE.Mesh | null = null
  let road: THREE.Mesh | null = null
  let wall: THREE.Mesh | null = null
  let builtFor = ''
  let paintedFor = ''

  const drop3d = (m: THREE.Mesh | null) => {
    if (!m) return
    scene.remove(m)
    m.geometry.dispose()
  }
  const add = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => {
    const mesh = new THREE.Mesh(g, m)
    mesh.frustumCulled = false
    mesh.renderOrder = order
    scene.add(mesh)
    return mesh
  }

  /** Lay the road on the table and shape the land to it. */
  function build(course: Course | null, stretch: [number, number]): Laid {
    const r = makeRoad(course)
    // A loop is always shown whole: the ride goes around it.
    const [from, to] = r.loop ? [0, 1] : stretch
    const whole = r.finish ?? r.len
    const pointAt = (f: number) => r.at(Math.min(f * whole, whole - 0.01))
    const N = 700
    const seen: { x: number; z: number; e: number }[] = []
    for (let i = 0; i <= N; i++) {
      const f = from + ((to - from) * i) / N
      const p = pointAt(f)
      seen.push({ x: p.x, z: p.z, e: r.height(Math.min(f * whole, whole - 0.01)) })
    }
    const lo = (k: 'x' | 'z' | 'e') => seen.reduce((a, p) => Math.min(a, p[k]), Infinity)
    const hi = (k: 'x' | 'z' | 'e') => seen.reduce((a, p) => Math.max(a, p[k]), -Infinity)
    const [x0, x1, z0, z1, e0] = [lo('x'), hi('x'), lo('z'), hi('z'), lo('e')]
    const range = hi('e') - e0
    const k = 1.86 / Math.max(x1 - x0, z1 - z0, 1)
    const tall = range > 1 ? 0.66 / (range + 70) : 0
    const at = (f: number): P3 => {
      const p = pointAt(clamp(f, 0, 1))
      const e = r.height(clamp(f, 0, 1) * (whole - 0.01))
      return [(p.x - (x0 + x1) / 2) * k, (e - e0) * tall + 0.02, (p.z - (z0 + z1) / 2) * k]
    }
    const places = seen.map((_, i): Place => {
      const f = from + ((to - from) * i) / N
      return [...at(f), f]
    })
    const every = Math.max(1, Math.round(places.length / SHAPED_BY))
    const few = places.filter((_, i) => i % every === 0)

    const side = GRID + 1
    const pos = new Float32Array(side * side * 3)
    const near = new Float32Array(side * side)
    const who = new Uint16Array(side * side)
    for (let j = 0, v = 0; j < side; j++)
      for (let i = 0; i < side; i++, v++) {
        const x = ((i / GRID) * 2 - 1) * REACH
        const z = ((j / GRID) * 2 - 1) * REACH
        let d2 = 1e9
        let n = 0
        let sum = 0
        let h = 0
        for (let q = 0; q < few.length; q++) {
          const p = few[q]
          const a = x - p[0]
          const b = z - p[2]
          const d = a * a + b * b
          if (d < d2) {
            d2 = d
            n = q
          }
          const w = 1 / (d * d + 2e-6)
          sum += w
          h += w * p[1]
        }
        const d = Math.sqrt(d2)
        const lift = hills(x + 3.1, z + 7.7) - 0.36
        pos[v * 3] = x
        pos[v * 3 + 2] = z
        // At the road the land is the road's height. Away from it, hills of its own, and higher ground at the rim.
        pos[v * 3 + 1] =
          (h / sum - 0.008) * (1 - 0.45 * step(0.1, 0.9, d)) +
          lift * (0.03 + 0.42 * step(0.05, 0.75, d)) * step(0.015, 0.12, d) +
          0.22 * step(0.95, 1.6, Math.hypot(x, z)) * Math.max(0, lift + 0.25)
        near[v] = d
        who[v] = n
      }
    const index = new Uint32Array(GRID * GRID * 6)
    for (let j = 0, c = 0; j < GRID; j++)
      for (let i = 0; i < GRID; i++, c += 6) {
        const a = j * side + i
        index.set([a, a + side, a + 1, a + 1, a + side, a + side + 1], c)
      }
    const g = new THREE.BufferGeometry()
    g.setIndex(new THREE.BufferAttribute(index, 1))
    g.setAttribute('position', attr(pos, 3))
    g.setAttribute('near', attr(near, 1))
    g.setAttribute('glow', attr(new Float32Array(side * side * 3), 3))
    g.computeVertexNormals()

    const ribbon: number[] = []
    const faces: number[] = []
    places.forEach((p, i) => {
      const a = places[Math.max(0, i - 1)]
      const b = places[Math.min(places.length - 1, i + 1)]
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1
      const ox = (-(b[2] - a[2]) / l) * 0.0085
      const oz = ((b[0] - a[0]) / l) * 0.0085
      ribbon.push(p[0] + ox, p[1] + 0.013, p[2] + oz, p[0] - ox, p[1] + 0.013, p[2] - oz)
      if (i) faces.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
    })
    const rg = new THREE.BufferGeometry()
    rg.setIndex(faces)
    rg.setAttribute('position', attr(ribbon, 3))
    rg.setAttribute('tint', attr(new Float32Array(ribbon.length), 3))
    rg.setAttribute('along', attr(new Float32Array(places.length * 2), 1))

    drop3d(land)
    drop3d(road)
    land = add(g, landMat, 1)
    road = add(rg, roadMat, 2)
    return { course, loop: r.loop, places, at, few, who, share: (m) => (r.loop ? r.fromRide(m) / whole : Math.min(1, r.fromRide(m) / whole)) }
  }

  /** Stand the workout on the road, and light the land in its colors. */
  function paint(l: Laid, preview: Preview, ftpW: number) {
    drop3d(wall)
    wall = null
    const S = preview.at
    const n = S.length
    const F = Float64Array.from(S, (q) => l.share(q.m))
    ride = { moments: S, share: F }
    const color = (q: Moment) => (preview.intervals ? zones[zoneAt(q.pct, ftpW) - 1] : cream)
    /** Which moment of the ride is at a place on the road, the first time past, or -1. */
    const when = (f: number) => {
      const u = f < F[0] ? f + 1 : f
      if (u > F[n - 1]) return -1
      let lo = 0
      let hi = n - 1
      while (hi - lo > 1) {
        const q = (lo + hi) >> 1
        if (F[q] <= u) lo = q
        else hi = q
      }
      return lo
    }
    const { tint, along } = (road as THREE.Mesh).geometry.attributes as Record<string, THREE.BufferAttribute>
    l.places.forEach((p, i) => {
      const k = when(p[3])
      const c = k < 0 ? cream : color(S[k])
      for (const o of [0, 1]) {
        tint.setXYZ(i * 2 + o, c.r, c.g, c.b)
        along.setX(i * 2 + o, k < 0 ? -1 : k / n)
      }
    })
    tint.needsUpdate = along.needsUpdate = true
    const glow = (land as THREE.Mesh).geometry.attributes.glow as THREE.BufferAttribute
    const lights = l.few.map((p) => {
      const k = when(p[3])
      return k < 0 || !preview.intervals ? [0.1, 0.17, 0.27] : color(S[k]).toArray()
    })
    l.who.forEach((w, v) => glow.setXYZ(v, lights[w][0], lights[w][1], lights[w][2]))
    glow.needsUpdate = true
    if (!preview.intervals) return

    const place = (i: number): P3 => {
      const f = F[i] % 1 || (F[i] ? 1 : 0)
      // Each lap stands a little outside the one before.
      const lap = Math.max(0, Math.ceil(F[i] - F[0]) - 1) * 0.045
      const a = l.at(f)
      const b = l.at(Math.min(1, f + 0.002))
      const d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1
      return [a[0] - ((b[2] - a[2]) / d) * lap, a[1] + 0.006, a[2] + ((b[0] - a[0]) / d) * lap]
    }
    const pieces = Math.min(900, n)
    const Q = Array.from({ length: pieces + 1 }, (_, i) => Math.min(n - 1, Math.round((i * n) / pieces)))
    const pos: number[] = []
    const col: number[] = []
    const al: number[] = []
    const up: number[] = []
    const tallness: number[] = []
    const faces: number[] = []
    for (let i = 0; i < Q.length - 1; i++) {
      const s = S[Q[i]]
      const e = S[Q[i + 1]]
      const a = place(Q[i])
      const b = place(Q[i + 1])
      // The seam of a loop.
      if (Math.hypot(a[0] - b[0], a[2] - b[2]) > 0.2) continue
      const c = color(s)
      const h0 = (s.pct / 100) * WALL
      const h1 = ((s.k === e.k ? e.pct : s.pct) / 100) * WALL
      const v = pos.length / 3
      pos.push(...a, ...b, ...a, ...b)
      for (let q = 0; q < 4; q++) {
        col.push(c.r, c.g, c.b)
        al.push((q % 2 ? Q[i + 1] : Q[i]) / n)
        up.push(q < 2 ? 0 : 1)
        tallness.push(q % 2 ? h1 : h0)
      }
      faces.push(v, v + 1, v + 2, v + 2, v + 1, v + 3)
    }
    const g = new THREE.BufferGeometry()
    g.setIndex(faces)
    g.setAttribute('position', attr(pos, 3))
    g.setAttribute('tint', attr(col, 3))
    g.setAttribute('along', attr(al, 1))
    g.setAttribute('up', attr(up, 1))
    g.setAttribute('tall', attr(tallness, 1))
    wall = add(g, wallMat, 3)
  }

  // --- each frame ---

  let fit: TableFit = { width: 1, height: 1, dx: 0, dy: 0, zoom: 1 }
  let turn = -0.6
  let spin = 0
  let drag: { x: number; turn: number } | null = null
  let grown = 0
  let rise = 0
  let playing = 0
  let held: number | null = null
  let friend = false
  let dropping: { from: number; done: (() => void) | null } | null = null
  let onPlay: (f: number) => void = () => {}
  let raf = 0
  let last = 0
  const eye = new THREE.Vector3()
  const target = new THREE.Vector3()

  const placeOf = (i: number): P3 => {
    if (!laid || !ride) return [0, 0, 0]
    const f = ride.share[clamp(i, 0, ride.share.length - 1)]
    return laid.at(f % 1 || (f ? 1 : 0))
  }

  function aim(now: number) {
    const tall = fit.height > fit.width * 1.05
    const far = (tall ? 4.6 : 3.75) * fit.zoom
    const el = tall ? 0.6 : 0.47
    eye.set(Math.sin(turn) * Math.cos(el) * far, Math.sin(el) * far, Math.cos(turn) * Math.cos(el) * far)
    target.set(0, 0.12, 0)
    let off = 1
    if (dropping) {
      // Down to the first yards of the road, behind where the rider will stand.
      const t = clamp((now - dropping.from) / DROP_MS, 0, 1)
      const k = t * t * t
      const s = placeOf(0)
      const s2 = placeOf(8)
      const bx = s[0] - s2[0]
      const bz = s[2] - s2[2]
      const l = Math.hypot(bx, bz) || 1
      eye.lerp(new THREE.Vector3(s[0] + (bx / l) * 0.16, s[1] + 0.05, s[2] + (bz / l) * 0.16), k)
      target.lerp(new THREE.Vector3(s2[0], s2[1] + 0.03, s2[2]), Math.min(1, k * 1.4))
      off = 1 - k
      if (t >= 1 && dropping.done) {
        const { done } = dropping
        dropping.done = null
        done()
      }
    }
    cam.setViewOffset(fit.width, fit.height, -fit.dx * off, -fit.dy * off, fit.width, fit.height)
    cam.position.copy(eye)
    cam.lookAt(target)
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
    last = now
    if (!ride) return
    rise = calm ? 1 : Math.min(1, rise + dt / 0.9)
    grown = calm ? 1 : Math.min(1, grown + dt / 1.5)
    U.uRise.value = ease(rise)
    U.uGrow.value = grown * grown * (3 - 2 * grown)
    U.uLit.value = grown
    if (held === null && grown >= 1 && !calm && !dropping) playing = (playing + dt / PLAY_S) % 1
    const f = held ?? playing
    const i = Math.floor(f * (ride.moments.length - 1))
    const p = placeOf(i)
    const q = placeOf(i - 1)
    const d = Math.hypot(p[0] - q[0], p[2] - q[2]) || 1
    const pos = dots.attributes.position as THREE.BufferAttribute
    const y = (p[1] + 0.012) * U.uRise.value
    pos.setXYZ(0, p[0], y, p[2])
    pos.setXYZ(1, p[0] - ((p[2] - q[2]) / d) * 0.045, y, p[2] + ((p[0] - q[0]) / d) * 0.045)
    pos.needsUpdate = true
    const big = dots.attributes.big as THREE.BufferAttribute
    const want = friend ? 46 : 0
    if (big.getX(1) !== want) {
      const next = big.getX(1) + (want - big.getX(1)) * 0.14
      big.setX(1, Math.abs(next - want) < 1 ? want : next)
      big.needsUpdate = true
    }
    onPlay(f)
    if (!drag && !dropping && !calm) turn += dt * 0.045
    if (!drag) {
      turn += spin
      spin *= 0.94
    }
    aim(now)
    gl.render(scene, cam)
  }
  raf = requestAnimationFrame(frame)

  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, turn }
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return
    const next = drag.turn - (e.clientX - drag.x) * 0.0055
    spin = next - turn
    turn = next
  })
  const letGo = () => {
    drag = null
  }
  canvas.addEventListener('pointerup', letGo)
  canvas.addEventListener('pointercancel', letGo)

  return {
    show(r: TableRide) {
      dropping = null
      const key = laid?.loop && laid.course === r.course ? builtFor : `${r.course?.id ?? ''} ${r.window.map((v) => v.toFixed(3))}`
      const fresh = key !== builtFor
      if (fresh || !laid) {
        laid = build(r.course, r.window)
        builtFor = key
        rise = 0.25
      }
      if (fresh || r.key !== paintedFor) {
        paint(laid, r.preview, r.ftpW)
        paintedFor = r.key
        grown = 0
        playing = 0
      }
    },
    fit(next: TableFit) {
      fit = next
      const { width: w, height: h } = next
      gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (w * h))))
      gl.setSize(w, h, false)
      cam.aspect = w / h
      U.uPx.value = gl.getPixelRatio()
      cam.updateProjectionMatrix()
    },
    day(on: boolean) {
      U.uDay.value = on ? 1 : 0
      wallMat.blending = on ? THREE.NormalBlending : THREE.AdditiveBlending
      wallMat.needsUpdate = true
    },
    friend(on: boolean) {
      friend = on
    },
    /** Hold the dot at a share of the ride, or let it go on (null). */
    hold(f: number | null) {
      held = f
    },
    onPlay(fn: (f: number) => void) {
      onPlay = fn
    },
    /** Fall to the start of the road, then `done`. */
    drop(done: () => void) {
      if (calm || !ride) return done()
      dropping = { from: performance.now(), done }
    },
    dispose() {
      cancelAnimationFrame(raf)
      if (dropping) dropping.done = null
      for (const m of [land, road, wall]) drop3d(m)
      dots.dispose()
      for (const m of [landMat, roadMat, wallMat, dotMat]) m.dispose()
      gl.dispose()
      gl.forceContextLoss()
      canvas.remove()
    },
  }
}
