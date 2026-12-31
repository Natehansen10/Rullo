/**
 * The land a ride is planned on: a round piece of the real world cut into
 * layers along its contour lines, like a model on a table, with the real roads
 * on it. Nate picked "The mountain" on Dec 29, 2026. The page is
 * `src/components/PlanPage.tsx`; docs/plan-a-ride.md has the rules.
 *
 * It draws what it is given and asks the network for nothing. It draws only
 * while something moves.
 */
import * as THREE from 'three'
import { around, type Place } from '../lib/map/geo'
import type { MapPieces } from '../lib/map/tiles'
import type { Ground } from '../lib/map/heights'
import type { PlannedRoad } from '../lib/map/plan'
import { clamp } from './noise'

/** Points across the height field, and pixels across the drawing of the roads. */
export const GRID = 640
const PAPER = 3072
/** The cut circle, as a share of the square. */
const RIM = 0.985
/** How tall the highest land may stand on the table, and the most the heights are stretched. */
const TALLEST = 0.36
const MOST_STRETCH = 7
/** Layers come in steps a person would pick, in feet. */
const STEPS_FT = [20, 50, 100, 200, 250, 400, 500, 800, 1000]
const MOST_LAYERS = 24
const FALL_MS = 1700
/** It turns by itself for this long after the last touch, then rests, so the laptop does too. */
const TURN_FROM_MS = 6000
const TURN_UNTIL_MS = 60_000
const MAX_PIXELS = 3.4e6
/** How close a press must be to a pin or to the road to pick it up, pixels. */
const PIN_PX = 24
const ROAD_PX = 13
/** How far the finger may move and still be a tap. */
const TAP_PX = 7
const FEET = 3.28084

type P3 = [number, number, number]


export interface PlannerLook {
  /** Flat, 3%, 6% and 9%: the colors of the road. */
  steep: string[]
  dark: string
  calm: boolean
  day: boolean
}
export interface PlannerArea {
  center: Place
  halfM: number
  ground: Ground
  /** Null: the map did not load. The land is drawn without roads. */
  map: MapPieces | null
}
/** What was picked up: a stop, or a point along the road (index into the planned road's points). */
export type Held = { kind: 'stop'; index: number } | { kind: 'road'; index: number }

export interface PlannerEvents {
  /** After each drawn frame, so labels can follow. */
  frame: () => void
  tap: (p: Place) => void
  /** A stop or the road is being dragged, and where to. `done`: it was let go. */
  drag: (held: Held, p: Place, done: boolean) => void
  /** Zoomed past what this piece of land shows: out (1) or in (-1), around a place. */
  beyond: (way: 1 | -1, at: Place) => void
}

export type Planner = ReturnType<typeof createPlanner>

export const steepness = (grade: number): number => (grade < 0.03 ? 0 : grade < 0.06 ? 1 : grade < 0.09 ? 2 : 3)

/** Throws where the browser cannot draw 3D. */
export function createPlanner(host: HTMLElement, look: PlannerLook, on: PlannerEvents) {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  host.append(canvas)
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera(32, 1, 0.02, 30)
  const { calm } = look
  const steepColors = look.steep.map((c) => new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace))
  const darkEdge = new THREE.Color().setStyle(look.dark, THREE.LinearSRGBColorSpace)

  // The piece of land on the table.
  let world = around({ lat: 0, lon: 0 })
  let halfM = 1
  let field = new Float32Array(GRID * GRID)
  let floorM = 0
  let stepM = 1
  let layers = 1
  let tall = 1
  let hasLand = false

  const blank = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGFormat, THREE.HalfFloatType)
  const U = {
    uD: { value: blank as THREE.Texture },
    uR: { value: blank as THREE.Texture },
    uDay: { value: look.day ? 1 : 0 },
    uUp: { value: 0 },
    uN: { value: 1 },
    uTop: { value: 1 },
    /** How far a ride being typed goes: where, how wide, how clear. */
    uReach: { value: new THREE.Vector4(0, 0, 0, 0) },
    uReachC: { value: new THREE.Color() },
  }
  const common = `uniform sampler2D uD,uR; uniform float uDay,uN,uTop;
    float D(vec2 u){ return texture2D(uD,u).r; }
    vec3 ramp(float t){ t=clamp(t,0.,1.);
      vec3 a=vec3(.235,.27,.17),b=vec3(.42,.42,.24),c=vec3(.66,.52,.32),d=vec3(.72,.44,.31),e=vec3(.80,.60,.50),f=vec3(.97,.93,.87);
      vec3 day=t<.2?mix(a,b,t/.2):t<.42?mix(b,c,(t-.2)/.22):t<.62?mix(c,d,(t-.42)/.2):t<.8?mix(d,e,(t-.62)/.18):mix(e,f,(t-.8)/.2);
      vec3 night=mix(vec3(.035,.062,.105),vec3(.17,.27,.42),t*t*.6+t*.4); return mix(night,day,uDay); }`
  // Light on the ground a typed ride can get to. The line around it is the page's own, so no mountain hides it.
  const ringed = `uniform vec4 uReach; uniform vec3 uReachC;
    vec3 reached(vec3 c,vec2 u){ return mix(c,uReachC,uReach.w*.16*step(length(u*2.-1.-uReach.xy),uReach.z)); }`
  // The layers come down one after another, the lowest first.
  const drop = `attribute float lay; uniform float uUp,uN; varying float vL,vG; varying vec2 vU;
    vec3 fallen(vec3 p){ float g=clamp(uUp*(uN+9.)-lay,0.,9.)/9.; vG=clamp(uUp*(uN+9.)-lay,0.,1.); vL=lay; vU=p.xz*.5+.5; p.y+=pow(1.-g,3.)*.55; return p; }`
  const put = 'gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);'
  const capMat = new THREE.ShaderMaterial({
    uniforms: U,
    alphaToCoverage: true,
    vertexShader: `${drop} void main(){ vec3 p=fallen(position); ${put} }`,
    fragmentShader: `${common}${ringed} varying float vL,vG; varying vec2 vU;
      void main(){ float d=D(vU), k=d-vL, w=max(fwidth(d),1e-4); if(vG<=0.) discard; float a=clamp(k/w+.5,0.,1.); if(a<=0.) discard;
        vec3 c=ramp((vL+.5)/uN*uTop);
        // The layers above throw their shadow, away from a low sun in the west.
        float sh=0.; vec2 to=normalize(vec2(-.8,.6));
        for(int i=1;i<=9;i++){ float r=float(i)*.0021; float up=floor(D(vU+to*r))-vL; sh+=step(r*430.,up)*.6*(1.-float(i)/14.); }
        sh=min(sh,1.); float near=smoothstep(.55,1.,fract(k))*step(k,1.);
        vec4 m=texture2D(uR,vU);
        c=mix(c,mix(vec3(.05,.115,.20),vec3(.40,.53,.56),uDay),m.b);
        c*=1.-sh*mix(.45,.46,uDay)-near*.16*(1.-m.b);
        c=mix(c,mix(vec3(.55,.68,.86),vec3(1.,.97,.9),uDay),m.r*.62);
        float rim=1.-smoothstep(0.,2.2,k/w); c=mix(c,mix(vec3(.45,.62,.86),c*1.25+.06,uDay),rim*mix(.75,.6,uDay));
        c=reached(c,vU);
        gl_FragColor=vec4(c,a); }`,
  })
  const wallMat = new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.DoubleSide,
    vertexShader: `${drop} attribute vec2 face; varying vec2 vN; void main(){ vN=face; vec3 p=fallen(position); ${put} }`,
    fragmentShader: `${common} varying float vL,vG; varying vec2 vN,vU; void main(){ if(vG<=0.) discard; vec3 c=ramp((vL+.5)/uN*uTop); float s=dot(normalize(vN),normalize(vec2(-.8,.6)))*.5+.5; c*=mix(mix(.35,.75,s),mix(.42,1.12,s),uDay); c+=uDay*vec3(.16,.07,.0)*s*s; gl_FragColor=vec4(c,1.); }`,
  })
  const mesh = (m: THREE.Material, order: number) => {
    const o = new THREE.Mesh(new THREE.BufferGeometry(), m)
    o.frustumCulled = false
    o.renderOrder = order
    o.visible = false
    scene.add(o)
    return o
  }
  const walls = mesh(wallMat, 0)
  const caps = mesh(capMat, 1)
  const attr = (a: number[] | Float32Array, n: number) => new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), n)

  // The planned road: a ribbon that faces the eye, over a dark edge, and faint where a hill hides it.
  const V = { value: new THREE.Vector2(1, 1) }
  const go = { value: 1 }
  const lineMat = (dark: boolean, ghost: boolean) =>
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      depthTest: !ghost,
      depthWrite: false,
      uniforms: { uV: V, uGo: go, uW: { value: dark ? 11 : 6.5 }, uEdge: { value: darkEdge } },
      vertexShader: `attribute vec3 prev,nxt,tint; attribute float s,side; uniform vec2 uV; uniform float uW; varying vec3 vC; varying float vS;
        vec4 P(vec3 p){ return projectionMatrix*modelViewMatrix*vec4(p,1.); }
        void main(){ vC=tint; vS=s; vec4 c=P(position),a=P(prev),b=P(nxt); vec2 d=(b.xy/b.w-a.xy/a.w)*uV; d=length(d)>1e-6?normalize(d):vec2(1.,0.); c.xy+=vec2(-d.y,d.x)/uV*side*uW*c.w; c.z-=.0012*c.w; gl_Position=c; }`,
      fragmentShader: `uniform float uGo; uniform vec3 uEdge; varying vec3 vC; varying float vS; void main(){ if(vS>uGo) discard; gl_FragColor=vec4(${dark ? 'uEdge' : 'vC'},${ghost ? '.34' : dark ? '.85' : '1.'}); }`,
    })
  const ribbon = [mesh(lineMat(false, true), 3), mesh(lineMat(true, false), 4), mesh(lineMat(false, false), 5)]

  // ---- The land ----
  const cell = (x: number) => clamp(((x + 1) / 2) * (GRID - 1), 0, GRID - 1.001)
  /** Height above the sea at a place on the table, meters. */
  function heightAt(x: number, z: number): number {
    const u = cell(x)
    const v = cell(z)
    const i = u | 0
    const j = v | 0
    const s = u - i
    const t = v - j
    const k = j * GRID + i
    return (field[k] * (1 - s) + field[k + 1] * s) * (1 - t) + (field[k + GRID] * (1 - s) + field[k + GRID + 1] * s) * t
  }
  const layerY = (k: number) => k * stepM * tall
  /** The top of the layer at a place. */
  const standY = (x: number, z: number) => layerY(Math.floor(clamp((heightAt(x, z) - floorM) / stepM, 0, layers - 1)))

  /** A place on Earth, where it is on the table. */
  function spot(p: Place, e?: number): P3 {
    const [mx, mz] = world.to(p)
    const x = mx / halfM
    const z = mz / halfM
    return [x, Math.max(((e ?? heightAt(x, z)) - floorM) * tall, standY(x, z)) + 0.004, z]
  }
  const placeAt = (x: number, z: number): Place => world.from(x * halfM, z * halfM)

  function drawPaper(map: MapPieces | null): THREE.Texture {
    const paper = document.createElement('canvas')
    paper.width = paper.height = PAPER
    const px = paper.getContext('2d') as CanvasRenderingContext2D
    // Roads are the red in the picture and water the blue: the shader gives them their colors.
    px.fillStyle = '#000'
    px.fillRect(0, 0, PAPER, PAPER)
    px.lineCap = px.lineJoin = 'round'
    const trace = (points: Place[]) =>
      points.forEach((p, i) => {
        const [x, z] = world.to(p)
        px[i ? 'lineTo' : 'moveTo']((x / halfM + 1) * (PAPER / 2), (z / halfM + 1) * (PAPER / 2))
      })
    if (map) {
      px.fillStyle = px.strokeStyle = 'rgb(0,0,255)'
      for (const rings of map.water) {
        px.beginPath()
        rings.forEach(trace)
        px.fill('evenodd')
      }
      px.globalCompositeOperation = 'lighter'
      const close = halfM < 9000 ? 1.5 : 1
      for (const [rank, width, part] of [[2, 2.2, 0.36], [1, 4.6, 0.6], [0, 6.5, 0.95]] as const) {
        px.strokeStyle = `rgb(${Math.round(255 * part)},0,0)`
        px.lineWidth = width * close
        px.beginPath()
        for (const r of map.roads) if (r.rank === rank) trace(r.points)
        px.stroke()
      }
    }
    const t = new THREE.CanvasTexture(paper)
    t.flipY = false
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.anisotropy = 8
    return t
  }

  function setArea(area: PlannerArea) {
    world = around(area.center)
    halfM = area.halfM
    const raw = new Float32Array(GRID * GRID)
    let lo = Infinity
    let hi = -Infinity
    let known = 0
    for (let j = 0; j < GRID; j++)
      for (let i = 0; i < GRID; i++) {
        const x = (i / (GRID - 1)) * 2 - 1
        const z = (j / (GRID - 1)) * 2 - 1
        let h = area.ground.at(placeAt(x, z))
        if (Number.isNaN(h)) h = known
        // Below 0 is the sea floor where there is sea, and real land in a few places where there is none.
        if (!area.map || area.map.sea) h = Math.max(h, 0)
        known = raw[j * GRID + i] = h
        if (Math.hypot(x, z) < RIM) {
          lo = Math.min(lo, h)
          hi = Math.max(hi, h)
        }
      }
    const relief = Math.max(hi - lo, 12)
    stepM = (STEPS_FT.find((ft) => relief * FEET < ft * MOST_LAYERS) ?? 1500) / FEET
    floorM = Math.floor(lo / stepM) * stepM
    layers = Math.max(1, Math.ceil((hi - floorM) / stepM))
    tall = Math.min(TALLEST / relief, MOST_STRETCH / halfM)
    field = raw
    // In layers, softened a little so a contour is one clean line, and cut round.
    const f = new Float32Array(GRID * GRID)
    const half = new Uint16Array(GRID * GRID * 2)
    for (let j = 0; j < GRID; j++)
      for (let i = 0; i < GRID; i++) {
        let s = 0
        let n = 0
        for (let b = -1; b < 2; b++)
          for (let a = -1; a < 2; a++) {
            const p = i + a
            const q = j + b
            if (p < 0 || q < 0 || p >= GRID || q >= GRID) continue
            const w = 3 - Math.abs(a) - Math.abs(b)
            s += raw[q * GRID + p] * w
            n += w
          }
        const k = j * GRID + i
        const x = (i / (GRID - 1)) * 2 - 1
        const z = (j / (GRID - 1)) * 2 - 1
        f[k] = Math.min(Math.max((s / n - floorM) / stepM, 0.02), (RIM - Math.hypot(x, z)) * 900)
        half[k * 2] = THREE.DataUtils.toHalfFloat(Math.max(-60, f[k]))
      }
    const tex = new THREE.DataTexture(half, GRID, GRID, THREE.RGFormat, THREE.HalfFloatType)
    tex.minFilter = tex.magFilter = THREE.LinearFilter
    tex.needsUpdate = true
    if (U.uD.value !== blank) U.uD.value.dispose()
    if (U.uR.value !== blank) U.uR.value.dispose()
    U.uD.value = tex
    U.uR.value = drawPaper(area.map)
    U.uN.value = layers
    // Snowy cream is for land that is really high above its valley.
    U.uTop.value = clamp(0.35 + relief / 1800, 0.35, 1)

    const cp: number[] = []
    const cl: number[] = []
    const ci: number[] = []
    for (let k = layers - 1; k >= 0; k--) {
      const v = cp.length / 3
      const y = layerY(k)
      cp.push(-1, y, -1, 1, y, -1, -1, y, 1, 1, y, 1)
      cl.push(k, k, k, k)
      ci.push(v, v + 2, v + 1, v + 1, v + 2, v + 3)
    }
    // The cut edges: a strip along every contour line.
    const wp: number[] = []
    const wl: number[] = []
    const wo: number[] = []
    const at = (i: number) => (i / (GRID - 1)) * 2 - 1
    const p: number[] = []
    for (let j = 0; j < GRID - 1; j++)
      for (let i = 0; i < GRID - 1; i++) {
        const q = j * GRID + i
        const a = f[q]
        const b = f[q + 1]
        const c = f[q + GRID + 1]
        const d = f[q + GRID]
        const from = Math.max(0, Math.ceil(Math.min(a, b, c, d)))
        const to = Math.min(layers, Math.max(a, b, c, d))
        for (let k = from; k < to; k++) {
          p.length = 0
          if (a >= k !== b >= k) p.push(i + (k - a) / (b - a), j)
          if (b >= k !== c >= k) p.push(i + 1, j + (k - b) / (c - b))
          if (c >= k !== d >= k) p.push(i + 1 - (k - c) / (d - c), j + 1)
          if (d >= k !== a >= k) p.push(i, j + 1 - (k - d) / (a - d))
          for (let s = 0; s + 3 < p.length; s += 4) {
            const x0 = at(p[s])
            const z0 = at(p[s + 1])
            const x1 = at(p[s + 2])
            const z1 = at(p[s + 3])
            const y1 = layerY(k)
            const y0 = k ? layerY(k - 1) : -0.03
            wp.push(x0, y0, z0, x1, y0, z1, x0, y1, z0, x0, y1, z0, x1, y0, z1, x1, y1, z1)
            for (let m = 0; m < 6; m++) {
              wl.push(k)
              wo.push(a + d - b - c, a + b - c - d)
            }
          }
        }
      }
    const cg = new THREE.BufferGeometry()
    cg.setIndex(ci)
    cg.setAttribute('position', attr(cp, 3))
    cg.setAttribute('lay', attr(cl, 1))
    const wg = new THREE.BufferGeometry()
    wg.setAttribute('position', attr(wp, 3))
    wg.setAttribute('lay', attr(wl, 1))
    wg.setAttribute('face', attr(wo, 2))
    caps.geometry.dispose()
    walls.geometry.dispose()
    caps.geometry = cg
    walls.geometry = wg
    caps.visible = walls.visible = true
    hasLand = true
    up = calm ? 1 : 0
    placeRoad()
    wake()
  }

  // ---- The road ----
  let road: PlannedRoad | null = null
  let way: P3[] = []
  /** Which of the road's points each point of the ribbon is. */
  let wayStep = 1
  let stops: P3[] = []

  function placeRoad() {
    ribbon.forEach((m) => (m.visible = !!road && hasLand))
    way = []
    if (!road || !hasLand) return
    const { points, e, grade } = road
    wayStep = Math.max(1, Math.floor(points.length / 4000))
    const pos: number[] = []
    const prev: number[] = []
    const nxt: number[] = []
    const tint: number[] = []
    const s: number[] = []
    const side: number[] = []
    const ix: number[] = []
    const colors: THREE.Color[] = []
    for (let k = 0; k < points.length; k += wayStep) {
      way.push(spot(points[k], e[k]))
      colors.push(steepColors[steepness(grade[k])])
    }
    way.forEach((p, i) => {
      for (const q of [-1, 1]) {
        pos.push(...p)
        prev.push(...way[Math.max(0, i - 1)])
        nxt.push(...way[Math.min(way.length - 1, i + 1)])
        tint.push(colors[i].r, colors[i].g, colors[i].b)
        s.push(i / way.length)
        side.push(q)
      }
      if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
    })
    const g = new THREE.BufferGeometry()
    g.setIndex(ix)
    g.setAttribute('position', attr(pos, 3))
    g.setAttribute('prev', attr(prev, 3))
    g.setAttribute('nxt', attr(nxt, 3))
    g.setAttribute('tint', attr(tint, 3))
    g.setAttribute('s', attr(s, 1))
    g.setAttribute('side', attr(side, 1))
    ribbon[0].geometry.dispose()
    ribbon.forEach((m) => (m.geometry = g))
  }

  // ---- The eye ----
  const eye = { turn: 0.5, el: 0.62, far: 4.1, x: 0, z: 0 }
  const want = { ...eye }
  let size: [number, number] = [1, 1]
  let shift: [number, number] = [0, 0]
  let up = calm ? 1 : 0
  let falling: { at: number; done: (() => void) | null } | null = null
  let touched = performance.now()
  let raf = 0
  let last = 0
  let slow = 0
  let sharp = 1
  const wide = () => size[0] > size[1]
  const farthest = () => (wide() ? 5 : 7.4)
  const home = () => ({ el: 0.62, far: wide() ? 3.95 : 6.6, x: 0, z: 0 })
  const eyeAt = new THREE.Vector3()
  const lookAt = new THREE.Vector3()

  function aim(now: number): boolean {
    const k = calm ? 1 : 0.14
    let still = true
    for (const q of ['turn', 'el', 'far', 'x', 'z'] as const) {
      const d = want[q] - eye[q]
      if (Math.abs(d) > 2e-4) still = false
      eye[q] += d * k
    }
    const y = 0.16
    eyeAt.set(eye.x + Math.sin(eye.turn) * Math.cos(eye.el) * eye.far, y + Math.sin(eye.el) * eye.far, eye.z + Math.cos(eye.turn) * Math.cos(eye.el) * eye.far)
    lookAt.set(eye.x, y, eye.z)
    let off = 1
    if (falling && way.length > 1) {
      still = false
      const p = Math.min(1, (now - falling.at) / FALL_MS)
      const c = p * p * p
      const a = way[0]
      const b = way[Math.min(way.length - 1, 30)]
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1
      eyeAt.lerp(new THREE.Vector3(a[0] - ((b[0] - a[0]) / l) * 0.12, a[1] + 0.045, a[2] - ((b[2] - a[2]) / l) * 0.12), c)
      lookAt.lerp(new THREE.Vector3(b[0], b[1] + 0.02, b[2]), Math.min(1, c * 1.4))
      off = 1 - c
      if (p === 1 && falling.done) {
        const { done } = falling
        falling.done = null
        done()
      }
    }
    cam.setViewOffset(size[0], size[1], -shift[0] * off, -shift[1] * off, size[0], size[1])
    cam.position.copy(eyeAt)
    cam.lookAt(lookAt)
    cam.updateMatrixWorld()
    return still
  }

  function draw(now: number) {
    raf = 0
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
    // Too much for this computer: a slightly softer picture that moves well.
    if (last && now - last > 34 && now - last < 400) {
      if (++slow > 24 && sharp > 0.55) {
        sharp *= 0.8
        slow = 0
        fitCanvas()
      }
    } else slow = Math.max(0, slow - 2)
    last = now
    let busy = false
    if (up < 1) {
      up = Math.min(1, up + dt / 2.1)
      busy = true
    }
    if (go.value < 1) {
      go.value = Math.min(1, go.value + dt / 0.9)
      busy = true
    }
    U.uUp.value = up
    const ring = U.uReach.value
    if (Math.abs(reach.r - ring.z) > 1e-3 || Math.abs(reach.on - ring.w) > 0.01) {
      const k = calm ? 1 : 1 - Math.exp(-dt * 9)
      ring.z += (reach.r - ring.z) * k
      ring.w += (reach.on - ring.w) * k
      busy = true
    } else ring.w = reach.on
    const rest = now - touched
    if (!calm && !falling && hasLand && !fingers.size && rest > TURN_FROM_MS && rest < TURN_UNTIL_MS) {
      want.turn += dt * 0.042
      busy = true
    } else if (!calm && rest < TURN_FROM_MS && hasLand) again(TURN_FROM_MS - rest + 30)
    if (!aim(now)) busy = true
    gl.render(scene, cam)
    on.frame()
    if (busy || running) wake()
    else last = 0
  }
  let timer = 0
  const again = (ms: number) => {
    clearTimeout(timer)
    timer = window.setTimeout(wake, ms)
  }
  const reach = { r: 0, on: 0 }
  let gone = false
  /** Something on the page moves with the land (the dot on the road). */
  let running = false
  function wake() {
    if (!raf && !gone) raf = requestAnimationFrame(draw)
  }

  // ---- Hands ----
  const box = () => canvas.getBoundingClientRect()
  const ray = new THREE.Raycaster()
  /** Where on the land a point of the screen is, or null for the sky. */
  function hit(cx: number, cy: number): [number, number] | null {
    if (!hasLand) return null
    const r = box()
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2), cam)
    const { origin: o, direction: d } = ray.ray
    for (let t = 0; t < 14; t += 0.004) {
      const x = o.x + d.x * t
      const y = o.y + d.y * t
      const z = o.z + d.z * t
      if (Math.hypot(x, z) < RIM && y < standY(x, z)) return [x, z]
      if (y < -0.1) break
    }
    return null
  }
  const Q = new THREE.Vector3()
  /** Where a place on the table is on screen, in pixels, and whether the land hides what stands `over` it. */
  function see(p: P3, over = 0.012): [number, number, boolean] {
    Q.set(p[0], p[1], p[2]).project(cam)
    const out: [number, number] = [(Q.x * 0.5 + 0.5) * size[0], (0.5 - Q.y * 0.5) * size[1]]
    const o = cam.position
    Q.set(p[0], p[1] + over, p[2]).sub(o)
    const l = Q.length()
    Q.divideScalar(l)
    for (let t = Math.max(0, l - 0.9); t < l - 0.02; t += 0.02) {
      const x = o.x + Q.x * t
      const z = o.z + Q.z * t
      if (Math.hypot(x, z) < RIM && o.y + Q.y * t < (heightAt(x, z) - floorM) * tall - 0.01) return [...out, true]
    }
    return [...out, false]
  }

  /** The road is only to look at. */
  let fixed = false
  function pickUp(cx: number, cy: number, touch: boolean): Held | null {
    if (fixed) return null
    const r = box()
    const x = cx - r.left
    const y = cy - r.top
    const reach = touch ? 1.4 : 1
    let best: Held | null = null
    let near = PIN_PX * reach
    stops.forEach((p, index) => {
      const s = see(p)
      const d = Math.hypot(s[0] - x, s[1] - y)
      if (d < near) {
        near = d
        best = { kind: 'stop', index }
      }
    })
    if (best) return best
    near = ROAD_PX * reach
    const every = Math.max(1, Math.floor(way.length / 700))
    for (let i = 0; i < way.length; i += every) {
      Q.set(...way[i]).project(cam)
      const d = Math.hypot((Q.x * 0.5 + 0.5) * size[0] - x, (0.5 - Q.y * 0.5) * size[1] - y)
      if (d < near && !see(way[i])[2]) {
        near = d
        best = { kind: 'road', index: i * wayStep }
      }
    }
    return best
  }

  const fingers = new Map<number, [number, number]>()
  let moved = 0
  let pinch = 0
  let held: Held | null = null
  const touch = () => {
    touched = performance.now()
    wake()
  }
  const slide = (dx: number, dy: number) => {
    const k = (eye.far * 0.57) / size[1]
    const s = Math.sin(eye.turn)
    const c = Math.cos(eye.turn)
    want.x = clamp(want.x - (dx * c + dy * s) * k, -1, 1)
    want.z = clamp(want.z - (dy * c - dx * s) * k, -1, 1)
  }
  let past = 0
  const zoom = (k: number, at: [number, number] | null) => {
    const near = 0.75
    const to = want.far * k
    // Pushing on at the end of the zoom asks for a wider or closer piece of land.
    past = to > farthest() || to < near ? past + Math.log(k) : 0
    if (Math.abs(past) > 0.5) {
      const way = past > 0 ? 1 : -1
      past = 0
      on.beyond(way, placeAt(at?.[0] ?? want.x, at?.[1] ?? want.z))
    }
    want.far = clamp(to, near, farthest())
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (falling) return
    fingers.set(e.pointerId, [e.clientX, e.clientY])
    canvas.setPointerCapture(e.pointerId)
    if (fingers.size === 1) {
      moved = 0
      held = e.button === 0 && !e.shiftKey ? pickUp(e.clientX, e.clientY, e.pointerType !== 'mouse') : null
    } else {
      // A second finger turns the land: what was held goes back.
      if (held && moved >= TAP_PX) on.drag(held, { lat: NaN, lon: NaN }, true)
      held = null
    }
    touch()
  })
  canvas.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId)
    if (!was) {
      if (e.pointerType === 'mouse' && !falling) canvas.style.cursor = fixed ? 'default' : pickUp(e.clientX, e.clientY, false) ? 'grab' : ''
      return
    }
    const dx = e.clientX - was[0]
    const dy = e.clientY - was[1]
    fingers.set(e.pointerId, [e.clientX, e.clientY])
    moved += Math.abs(dx) + Math.abs(dy)
    touch()
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()]
      const d = Math.hypot(a[0] - b[0], a[1] - b[1])
      if (pinch) zoom(pinch / d, null)
      pinch = d
      return slide(dx / 2, dy / 2)
    }
    if (held) {
      if (moved < TAP_PX) return
      canvas.style.cursor = 'grabbing'
      const g = hit(e.clientX, e.clientY)
      if (g) on.drag(held, placeAt(...g), false)
    } else if (e.shiftKey || e.buttons === 2) slide(dx, dy)
    else {
      want.turn -= dx * 0.006
      want.el = clamp(want.el + dy * 0.004, 0.22, 1.35)
    }
  })
  const lift = (e: PointerEvent) => {
    if (!fingers.has(e.pointerId)) return
    const one = fingers.size === 1
    fingers.delete(e.pointerId)
    pinch = 0
    canvas.style.cursor = ''
    if (!one) return void (moved = TAP_PX)
    const g = e.type === 'pointerup' ? hit(e.clientX, e.clientY) : null
    const was = held
    held = null
    if (was && moved >= TAP_PX) {
      const [x, z] = g ?? [0, 0]
      // Let go over the sky: put it back.
      on.drag(was, g ? placeAt(x, z) : { lat: NaN, lon: NaN }, true)
    } else if (g && moved < TAP_PX && e.button === 0 && was?.kind !== 'stop' && !fixed) on.tap(placeAt(...g))
  }
  canvas.addEventListener('pointerup', lift)
  canvas.addEventListener('pointercancel', lift)
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      if (falling) return
      touch()
      const k = Math.exp(clamp(e.deltaY, -120, 120) * 0.0014)
      const g = hit(e.clientX, e.clientY)
      if (g && k < 1) {
        want.x += (g[0] - want.x) * (1 - k) * 1.2
        want.z += (g[1] - want.z) * (1 - k) * 1.2
      } else if (k > 1) {
        want.x *= 0.92
        want.z *= 0.92
      }
      zoom(k, g)
    },
    { passive: false },
  )

  function fitCanvas() {
    const [w, h] = size
    gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (w * h))) * sharp)
    gl.setSize(w, h, false)
  }

  return {
    setArea,
    /** `grow`: the road is drawn from its start. */
    setRoad(r: PlannedRoad | null, grow = true) {
      road = r
      placeRoad()
      go.value = calm || !r || !grow ? 1 : 0
      touch()
    },
    /** Lights up the land within this many meters of a place. Null: none of it. */
    setReach(p: Place | null, meters = 0, tint = look.steep[0]) {
      reach.on = p && meters && hasLand ? 1 : 0
      if (p && reach.on) {
        const [x, , z] = spot(p)
        const ring = U.uReach.value
        if (ring.x !== x || ring.y !== z) ring.set(x, z, 0, ring.w)
        reach.r = meters / halfM
        U.uReachC.value.setStyle(tint, THREE.LinearSRGBColorSpace)
      }
      wake()
    },
    /** The line around that land, as an SVG path on the screen. Empty when it is off. */
    ringPath(): string {
      const { x, y: z, z: r, w } = U.uReach.value
      if (w < 0.5 || r < 0.01) return ''
      let d = ''
      let pen = 'M'
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * Math.PI * 2
        const px = x + Math.cos(a) * r
        const pz = z + Math.sin(a) * r
        if (Math.hypot(px, pz) > RIM) pen = 'M'
        else {
          Q.set(px, standY(px, pz) + 0.004, pz).project(cam)
          d += `${pen}${((Q.x * 0.5 + 0.5) * size[0]).toFixed(1)} ${((0.5 - Q.y * 0.5) * size[1]).toFixed(1)}`
          pen = 'L'
        }
      }
      return d
    },
    /** A road to look at, not to change. */
    setFixed(v: boolean) {
      fixed = v
      canvas.style.cursor = v ? 'default' : ''
    },
    /** The places that can be picked up. */
    setStops(list: Place[]) {
      stops = list.map((p) => spot(p))
    },
    spot,
    see,
    fit(w: number, h: number, dx: number, dy: number) {
      size = [Math.max(1, w), Math.max(1, h)]
      shift = [dx, dy]
      fitCanvas()
      cam.aspect = size[0] / size[1]
      cam.updateProjectionMatrix()
      V.value.set(size[0], size[1])
      want.far = Math.min(want.far, farthest())
      wake()
    },
    day(d: boolean) {
      U.uDay.value = d ? 1 : 0
      wake()
    },
    /** Moves until told to stop: the page's dot is on its way along the road. */
    run(v: boolean) {
      running = v && !calm
      wake()
    },
    /** Once more: something on the page moved. */
    draw: () => wake(),
    /** All of the land. */
    whole() {
      Object.assign(want, home())
      touch()
    },
    /** The whole road, close enough to read. */
    frameRoad() {
      if (!way.length) return
      let x0 = 1e9
      let x1 = -1e9
      let z0 = 1e9
      let z1 = -1e9
      for (const [x, , z] of way) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        z0 = Math.min(z0, z)
        z1 = Math.max(z1, z)
      }
      const r = Math.max((x1 - x0) / (wide() ? 0.95 : 0.8), z1 - z0)
      Object.assign(want, { x: ((x0 + x1) / 2) * 0.8, z: ((z0 + z1) / 2) * 0.8, far: clamp(r * (wide() ? 3 : 4) + 0.7, 1.8, wide() ? 3.7 : 6.4) })
      touch()
    },
    /** Closer to one place. */
    goTo(p: Place) {
      const [x, , z] = spot(p)
      Object.assign(want, { x: x * 0.8, z: z * 0.8, far: wide() ? 2.4 : 3.6 })
      touch()
    },
    zoomBy(k: number) {
      zoom(k, null)
      touch()
    },
    /** The camera drops to the start of the road. */
    fall(done: () => void) {
      if (calm || way.length < 2) return done()
      falling = { at: performance.now(), done }
      touch()
    },
    landed: () => up >= 1,
    /** For a still picture: everything where it is going. */
    settle() {
      up = go.value = 1
      Object.assign(eye, want)
      wake()
    },
    dispose() {
      gone = true
      cancelAnimationFrame(raf)
      clearTimeout(timer)
      for (const m of [caps, walls, ...ribbon]) {
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
      U.uD.value.dispose()
      U.uR.value.dispose()
      gl.dispose()
      gl.forceContextLoss()
      canvas.remove()
    },
  }
}
