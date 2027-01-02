/**
 * The riding world. Give it a road and it draws land, road, plants, water and sky around any point on it.
 * Everything is generated in the browser from the course: there are no models,
 * textures or map tiles to download.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp, lerp, ss, noise, fbm, ridged, rng } from './noise'
import { makeLand, type Land, type Rgb } from './land'
import { newPoint, STEP_M, tipAt, type Road, type RoadPoint } from './path'
import { spruce, aspen, tuft, flowers, rock } from './plants'
import type { RealGround } from '../lib/map/aroundCourse'
import type { Daylight } from '../lib/daylight'
import { Director } from './camera'
import { Cyclist, makeBody } from './body'
import { DETAILS, type Detail } from './detail'
import type { Shapes } from './figure/load'
import type { Dress } from './figure/look'
import { coatName } from './figure/paint'
import { GLSL_NOISE, GLSL_SKY } from './glsl'
import { lookGlsl, NIGHT_SKY, PULSES, type Kind } from './looks'
import { Post } from './post'
import { finishLine, summit, tops, type Finish } from './marks'
import { airy, makeUniforms, type Edits, type Uniforms } from './surface'
import { Party } from './party'
import { Friend, Tag, type FriendNow } from './friend'
import { Ghosts, type GhostLook } from './ghosts'
import { GpuTimer } from './timer'
import { cloudHeight, deck, rain, Weather } from './weather'
import { breathe } from '../lib/breathe'

const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
/** Sizes in meters: a square of land, how far they reach, a piece of road, a piece of verge. */
const CHUNK = 128
const RANGE = 1000
const SEG = 40
const GRASS_SEG = 10
/** A wall under the road is told from the road by its place across it: this, and then how far down, meters. */
const WALL = 7
/** The most pieces of road there are at once. The ones on the rider's way come first, then other stretches close by. */
const MOST_SEGS = 64
const MILE_M = 1609.344
/** The land beyond that, in squares of the same size: how many across. */
const FAR_N = 94
/** So far under the lowest of the detailed land it lies there, meters. */
const TUCK_M = 2
/** The ring of far ranges: points around, and rows out. */
const RING_A = 720
const RING_R = 60
/** Real ranges begin further in, because they stay put while the rider moves on, and reach further out. */
const ringRadius = (row: number, real: boolean) => (real ? 4700 + (row / RING_R) ** 1.3 * 13600 : 5600 + (row / RING_R) ** 1.25 * 10500)
/** The rider's line: meters right of the middle of the road. */
const RIDE_SIDE = 1.35
/** The camera turns into a bend by this much at most, radians, for the road this far ahead, meters. */
const LEAN_IN = 0.12
const LOOK_AHEAD = 26
/** The trail of light: points it holds, and the most meters between two (so it bends with the road). About 15 miles. */
const TRAIL_POINTS = 8192
const TRAIL_STEP = 3
/** How far each wave of light has got in a picture, meters. */
const WAVES = [7, 26, 60, 115, 200, 330, 520, 800]

/** The longest a ride waits for the faces of its riders, milliseconds, once all else is there. From the second ride on they are there by then. After that they come when they come: from behind nobody can tell. */
const FACE_MS = 400
/** Land nearer than this is needed at once, meters. Further off, only what the camera sees, and this much to either side of that, radians. */
const ROUND_M = 260
const ASIDE = 0.35

const MOONLIGHT = C(0.38, 0.66, 1.05)

type FarAttribute = 'position' | 'normal' | 'color'
/** A shader as three.js keeps it. Its types leave out half of this. */
interface Program {
  cacheKey: string
  program: WebGLProgram
  /** The graphics card is done with it, for better or worse. */
  isReady(): boolean
  /** Both ask the graphics card once and remember the answer. */
  getUniforms(): unknown
  getAttributes(): unknown
}
type Plant = 'spruce' | 'aspen' | 'rock'
type TreeSet = 'spruceNear' | 'spruceFar' | 'spruceTiny' | 'aspenNear' | 'aspenFar' | 'aspenTiny' | 'rock'
/** Trees further than this are a few triangles: they are a few pixels tall. */
const TINY_M = 450
/** Grass further than this has fewer, wider blades. */
const THIN_GRASS_M = 32
/** Milliseconds a frame may spend planting grass. The rest waits for the next frame, so no frame is late. */
const GRASS_MS = 1.2

interface Tree {
  k: Plant
  x: number
  y: number
  z: number
  /** Height, and turn around the trunk. */
  s: number
  t: number
  c: Rgb
}
interface ChunkJob {
  i: number
  j: number
  res: number
  d: number
  k: string
  /** Out of sight: it can wait until the ride is on. */
  late: boolean
}
interface Chunk {
  i: number
  j: number
  res: number
  mesh: THREE.Mesh
  /** Height of the lowest place in it. */
  low: number
  trees: Tree[]
}
interface Materials {
  land: THREE.Material
  road: THREE.Material
  grass: THREE.Material
  flower: THREE.Material
  spruce: THREE.Material
  aspen: THREE.Material
  plain: THREE.Material
  wood: THREE.Material
  wire: THREE.Material
  thing: THREE.Material
  people: THREE.Material
}

export class World {
  readonly renderer: THREE.WebGLRenderer
  readonly post: Post
  readonly rider: Cyclist
  /** What the legs do: turns a minute, and power as a share of FTP (null: not known). Set before `frame`. */
  work: { rpm: number; effort: number | null } = { rpm: 0, effort: null }
  /** What a plain rider is painted with (see body.ts). */
  private readonly plain: THREE.Material
  /** The tops of the climbs, meters along the road. */
  readonly tops: number[]
  readonly director = new Director()
  readonly weather: Weather
  private readonly rain: THREE.LineSegments
  private readonly deck: THREE.Mesh | null
  private readonly party: Party
  private readonly ghosts: Ghosts
  private readonly finish: Finish | null = null
  /** When the line was crossed, on the world's clock, or -1. */
  private crossed = -1
  private frameS = 0
  private readonly marks: THREE.Group[] = []
  /** The light the rider leaves behind at night. `n`: points so far. */
  private readonly trail = { n: 0, s: 0, w: 0, c: new THREE.Color() }
  private readonly ribbon: THREE.Mesh
  private readonly zone = C(0.4, 0.5, 0.7)
  private lastBeat = 0
  private beat = 0
  private readonly beats = Array.from({ length: PULSES }, () => ({ r: 0, a: 0 }))
  /** Where the sun stands, as an angle on the map. Null until the first `fill`, which puts it ahead of the rider. */
  sunAz: number | null = null
  /** Somebody else's camera (studio.ts). Called in every picture, once the rider is in place: it moves the camera and sets its lens. */
  eye: ((camera: THREE.PerspectiveCamera, rider: THREE.Group) => void) | null = null
  /** How much of the road, and of the grass beside it, there is: meters behind the rider and ahead. */
  reach: { road: [number, number]; grass: [number, number] } = { road: [120, 1000], grass: [20, 150] }
  readonly timer: GpuTimer
  private detail: Detail = DETAILS[0]
  private growing: { k: number; g: THREE.Group; more: Generator<void, void> } | null = null
  /** One of each thing that comes and goes, kept so its shader is ready before it is first seen and is never thrown away. */
  private readonly spares = new THREE.Group()
  /** One of each thing the road brings along, never seen: with these its shaders are asked for before there is a road. */
  private readonly kit = new THREE.Group()
  private readonly path: Road
  private readonly land: Land
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.4, 19000)
  readonly U: Uniforms = makeUniforms()
  private readonly sun = new THREE.DirectionalLight()
  private readonly hemi = new THREE.HemisphereLight()
  private readonly range: THREE.Mesh
  private ocean: THREE.Mesh | null = null
  /** Real ranges stay where they are and are built again as the rider moves on: how far that has got, and for where. */
  private rangeRow = -1
  private rangeAt = { x: 1e9, z: 1e9 }
  private rangeNext = { x: 0, z: 0 }
  private rangeSpare: { position: THREE.BufferAttribute; normal: THREE.BufferAttribute; color: THREE.BufferAttribute } | null = null
  private readonly mats: Materials
  private readonly trees: Record<TreeSet, THREE.InstancedMesh>
  private readonly gTuft = tuft(9, 11)
  private readonly gTuftFar = tuft(4, 11, 2.1)
  private readonly gFlower = flowers(5)
  private readonly gPost = new THREE.CylinderGeometry(0.055, 0.07, 1.5, 5)
  private readonly gPole = mergeGeometries([new THREE.CylinderGeometry(0.1, 0.15, 9.4, 6), new THREE.BoxGeometry(2.1, 0.11, 0.11).translate(0, 4, 0)])
  private readonly gSignPost = new THREE.BoxGeometry(0.07, 2.2, 0.07)
  private readonly gSignBack = new THREE.BoxGeometry(0.76, 0.94, 0.04)
  /** Shapes many meshes share: never thrown away with one of them. */
  private readonly shared = new Set<THREE.BufferGeometry>([
    this.gTuft,
    this.gTuftFar,
    this.gFlower,
    this.gPost,
    this.gPole,
    this.gSignPost,
    this.gSignBack,
  ])

  /** Land near the rider, by grid square. */
  private readonly chunks = new Map<string, Chunk>()
  private queue: ChunkJob[] = []
  private chunkAt = ''
  private readonly segs = new Map<number, THREE.Group>()
  private readonly grass = new Map<number, THREE.Group>()
  /** The mile signs, by mile. */
  private readonly signs = new Map<number, THREE.Group>()
  /** The middle of every piece of road, but for the ones that lie on another from end to end. */
  private readonly pieces: { k: number; x: number; z: number }[]
  private treesDirty = true
  /** Where the trees were last placed for, and which way the camera looked. */
  private treesAt = { x: 1e9, z: 1e9, dx: 0, dz: 0, round: 0 }

  /** Land out to 6 km. `farRow` is the next row to work out, or -1 when it is up to date. */
  private readonly far: THREE.Mesh
  private readonly farH = new Float32Array((FAR_N + 1) ** 2)
  /** The same for what is on screen now, and whether the detailed land on top of it has changed. */
  private readonly farTop = new Float32Array((FAR_N + 1) ** 2)
  private farLoose = true
  private readonly farSpare: Record<FarAttribute, THREE.BufferAttribute>
  private farRow = -1
  private farAt = { x: 1e9, z: 1e9 }
  private farNext = { x: 0, z: 0 }

  private s = 0
  private readonly cam = { x: 0, y: 0, z: 0 }
  private readonly here = newPoint()
  private readonly ahead = newPoint()
  private readonly look = new THREE.Vector3()
  private lean = 0
  /** How far the road turns just ahead, radians. */
  private bend = 0
  /** How far the camera turns into the bend, radians, and tips with the hill, rise over run. Both change slowly. */
  private readonly aim = { into: 0, tilt: 0 }

  // Scratch, so placing thousands of plants makes no garbage.
  private readonly M = new THREE.Matrix4()
  private readonly Q = new THREE.Quaternion()
  private readonly V = new THREE.Vector3()
  private readonly S = new THREE.Vector3()
  private readonly UP = new THREE.Vector3(0, 1, 0)

  constructor(canvas: HTMLCanvasElement, path: Road, readonly style: Daylight = 'day', meet: { at: number; color: string; mine: string } | null = null, real: RealGround | null = null, shapes: Shapes | null = null) {
    this.path = path
    this.land = makeLand(path, 0.9, real)
    this.tops = tops(path)
    this.pieces = Array.from({ length: Math.ceil(path.len / SEG) }, (_, k) => ({ k, ...path.at(Math.min((k + 0.5) * SEG, path.len)) })).filter(({ k }) => {
      for (let m = 0; m < SEG; m += STEP_M) if (!this.again(k * SEG + m)) return true
      return false
    })
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }))
    // Asking a graphics card about errors makes the page wait for its answer, some hundred times. The riders have their own check (see fits).
    r.debug.checkShaderErrors = import.meta.env.DEV
    this.post = new Post(r, style)
    this.timer = new GpuTimer(r.getContext() as WebGL2RenderingContext)
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    this.sun.castShadow = true
    const sh = this.sun.shadow
    sh.mapSize.set(2048, 2048)
    sh.bias = -0.0006
    sh.normalBias = 0.25
    sh.radius = 2.5
    Object.assign(sh.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 1, far: 900 })
    this.scene.add(this.sun, this.sun.target, this.hemi)
    this.mats = this.materials()
    const cloud = cloudHeight(path)
    this.weather = new Weather(path, style, cloud)
    this.rain = rain(this.U, style === 'night')
    this.deck = cloud === null ? null : deck(this.U, style, path.e.reduce((a, b) => Math.max(a, b), -1e9) - cloud)
    this.party = new Party(this.U, path, style)
    this.ghosts = new Ghosts(this.U, style, path, shapes)
    this.scene.add(this.rain, this.party.group, this.ghosts.group, ...(this.deck ? [this.deck] : []))
    this.sky()
    this.range = this.mountains()
    this.water()
    this.trees = this.plants()
    this.far = this.farMesh()
    const A = this.far.geometry.attributes
    const spare = (k: FarAttribute) => (A[k] as THREE.BufferAttribute).clone()
    this.farSpare = { position: spare('position'), normal: spare('normal'), color: spare('color') }
    this.ribbon = this.trailMesh()
    this.plain = this.mat({ vertexColors: true }, { emit: `{ float rim=pow(1.-abs(normal.z),2.6); vec3 v=normalize(vRel); outgoingLight+=(uGlow*.34*smoothstep(-.1,.8,dot(v,uSun))+skyBase(vec3(0.,1.,0.))*.35)*rim*(.35+.65*max((vec4(normal,0.)*viewMatrix).y+.3,0.)); }` }, 'rider')
    const under = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 2.3).rotateX(-Math.PI / 2).translate(0, 0.015, -0.08),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        vertexShader: 'varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `varying vec2 v; void main(){ float d=length(v*vec2(1.,1.)); float a=exp(-d*d*5.)*.72; gl_FragColor=vec4(0.004,0.004,0.012,a); }`,
      }),
    )
    under.renderOrder = 11
    this.rider = new Cyclist(makeBody(this, shapes, this.plain), under)
    this.scene.add(this.rider.group)
    if (meet) {
      this.friend = new Friend(new Cyclist(makeBody(this, shapes, this.plain), under.clone()), path, meet.color)
      this.me = new Tag(meet.mine)
      this.me.mesh.visible = false
      this.scene.add(this.friend.group, this.me.mesh)
    }
    const ground = (x: number, z: number) => (this.land.toRoad(x, z) < 4.7 ? null : this.land.height(x, z, 4))
    const make = (o: THREE.MeshLambertMaterialParameters, kind: Kind, glow = 0) =>
      this.mat(glow && style === 'night' && o.map ? { ...o, emissiveMap: o.map, emissive: C(glow, glow, glow) } : o, {}, o.map ? 'board' : kind)
    const apart = (a: number, b: number) => {
      const p = path.at(a)
      const q = path.at(b)
      return Math.hypot(p.x - q.x, p.z - q.z)
    }
    // A way back over the same top has the sign of the way there: it can be read from both sides.
    this.tops.forEach((t, i) => {
      if (!this.tops.slice(0, i).some((u) => apart(t, u) < 60)) this.marks.push(summit(path, t, ground, make))
    })
    if (path.finish !== null) {
      this.finish = finishLine(path, path.finish, ground, make)
      this.marks.push(this.finish.group)
    }
    // Where the ride ends where it began there is an arch already.
    if (meet && !(path.finish !== null && apart(meet.at, path.finish) < 90)) {
      const start = finishLine(path, meet.at, ground, make, 'START')
      start.tape(-1, false)
      this.marks.push(start.group)
    }
    this.marks.forEach((m) => this.scene.add(m))
    this.spares.add(this.sign(1, new THREE.Vector3(), path.at(0)))
    if (!this.tops.length) this.spares.add(summit(path, path.len / 2, ground, make))
    const { wood, road, wire, grass: blades, flower } = this.mats
    const many = (g: THREE.BufferGeometry, m: THREE.Material, tinted: boolean) => {
      const o = new THREE.InstancedMesh(g, m, 1)
      if (tinted) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3)
      o.castShadow = !tinted
      return o
    }
    const pole = new THREE.Mesh(this.gPole, wood)
    pole.castShadow = true
    this.kit.add(pole, many(this.gPost, wood, false), new THREE.Mesh(this.gPost, road), new THREE.LineSegments(this.gPost, wire), many(this.gTuft, blades, true), many(this.gFlower, flower, true))
    this.spares.visible = this.kit.visible = false
    this.scene.add(this.spares, this.kit)
    this.light()
    // Shaders take longest of all, so the graphics card gets going with them while the land is still being made.
    this.quiet = r.extensions.has('KHR_parallel_shader_compile')
    if (this.quiet) void this.rehearse(this.opening()).then(() => (this.asleep = true))
  }
  /** This browser gets shaders ready in the background. */
  private readonly quiet: boolean
  /** The shaders are ready, but nothing has been drawn with them yet. */
  private asleep = false
  private cyclists(): Cyclist[] {
    return this.friend ? [this.rider, this.friend.cyclist] : [this.rider]
  }

  /** Sets the light from the weather's mood. The sun stands ahead of the rider where the ride begins, and stays there as the road turns. */
  private light() {
    const m = this.weather.mood,
      air = this.weather.air,
      U = this.U,
      h = this.here,
      el = (m.el * Math.PI) / 180,
      az = this.sunAz ?? Math.atan2(h.dz, h.dx) + (m.az * Math.PI) / 180
    U.uSun.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el))
    U.uZenith.value.copy(m.zenith)
    U.uHorizon.value.copy(m.horizon)
    U.uGlow.value.copy(m.glow)
    U.uCloud.value.copy(m.cloud)
    U.uShade.value.copy(m.shade)
    U.uHaze.value = m.haze
    U.uMist.value.copy(m.mist)
    U.uMistK.value.x = m.mistD
    U.uMistK.value.y = m.mistH
    U.uFog.value = air.fog
    U.uFogC.value.copy(m.fog)
    U.uCover.value = m.cover
    U.uRain.value = air.rain
    U.uWet.value = air.wet
    this.rain.visible = air.rain > 0.01
    // The deck comes and goes while the rider is inside the cloud and cannot see it.
    if (this.deck) this.deck.visible = air.over > -3
    this.mats.wire.opacity = 0.55 * (1 - clamp(air.fog * 30, 0, 1))
    this.sun.color.copy(m.sun)
    this.sun.intensity = m.sunI * (1 - 0.6 * clamp(air.fog * 25, 0, 1))
    this.hemi.color.copy(m.sky)
    this.hemi.groundColor.copy(m.ground)
    this.hemi.intensity = m.hemi
    this.post.exposure = m.exposure
    this.post.bloom = this.style === 'night' ? 0.8 : 0.3
    this.post.shafts = m.shafts * (1 - clamp(air.fog * 30, 0, 1))
  }

  /** Where the mist lies: on the land the rider is in, or on top of the clouds once they are above them. */
  private mistBase(): number {
    const { air, cloud } = this.weather
    return cloud === null ? this.here.y - 2 : lerp(this.here.y - 2, this.weather.sea() - 4, air.above)
  }

  /** The end of a workout, wherever that is: the same send-off as the line. */
  cheer() {
    if (!this.director.calm) this.party.start(this.s + 3, this.U.uTime.value)
    this.rider.do('cheer', 0.4)
    this.shock()
  }

  /** At night: one big wave of light. */
  private shock() {
    const b = this.beats[this.beat++ % PULSES]
    b.r = 0
    b.a = this.director.calm ? 0 : 2.6
  }

  /** One reading of the ride: where, how hard, in the color of its zone. At night the road keeps it as light. */
  mark(s: number, watts: number, zone: THREE.Color) {
    if (this.style !== 'night') return
    // Zone 1 is nearly white on screen. As light on the land it would drain the night of color, so it is moonlight.
    const pale = Math.min(zone.r, zone.g, zone.b) / Math.max(zone.r, zone.g, zone.b, 1e-4)
    if (pale > 0.6) zone = this.tint.copy(zone).multiply(MOONLIGHT)
    this.zone.copy(zone)
    const t = this.trail
    // Far behind the last point: another ride. A little behind: an auto-pause gave some road back.
    if (t.n > 0 && t.s - s > 150) t.n = 0
    if (t.n > 0 && s - t.s < 1) return
    // A long gap (a jump, a reload) starts a new line.
    const from = t.n > 0 && s - t.s < 60 ? t.s : s,
      steps = Math.max(1, Math.ceil((s - from) / TRAIL_STEP)),
      w0 = from < s ? t.w : watts,
      w1 = from < s ? lerp(t.w, watts, 0.4) : watts
    if (from === s && t.n > 0) this.put(s, 0, zone)
    for (let i = 1; i <= steps; i++) {
      const u = i / steps
      this.put(lerp(from, s, u), lerp(w0, w1, u), this.color.copy(from < s ? t.c : zone).lerp(zone, u))
    }
    t.s = s
    t.w = w1
    t.c.copy(zone)
  }
  private readonly color = new THREE.Color()
  private readonly tint = new THREE.Color()

  /** For a picture at s: the light the rider laid on the way there, and the waves of it over the land, as after some minutes of riding. */
  lay(s: number, watts: number, zone: THREE.Color) {
    this.trail.n = 0
    for (let m = Math.max(0, s - 320); m <= s; m += TRAIL_STEP) this.mark(m, watts, zone)
    this.mark(s, watts, zone)
    this.U.uZone.value.copy(this.zone)
    this.lastBeat = 0
    WAVES.forEach((r, i) => Object.assign(this.beats[i], { r, a: 1 }))
  }

  /** Adds one point to the trail. When it is full, the older half goes. */
  private put(s: number, watts: number, zone: THREE.Color) {
    const t = this.trail,
      g = this.ribbon.geometry,
      P = g.attributes.position as THREE.BufferAttribute,
      K = g.attributes.color as THREE.BufferAttribute,
      E = g.attributes.k as THREE.BufferAttribute
    if (t.n >= TRAIL_POINTS) {
      const half = TRAIL_POINTS / 2
      for (const a of [P, K, E]) {
        a.array.copyWithin(0, half * 2 * a.itemSize)
        a.clearUpdateRanges()
        a.needsUpdate = true
      }
      t.n = half
    }
    const q = this.path.at(s, this.spare),
      i = t.n * 2,
      H = 0.2 + watts * 0.0048
    for (let j = 0; j < 2; j++) {
      P.setXYZ(i + j, q.x - q.dz * RIDE_SIDE, q.y + 0.03, q.z + q.dx * RIDE_SIDE)
      K.setXYZ(i + j, zone.r, zone.g, zone.b)
      E.setXYZ(i + j, j, H, s)
    }
    for (const a of [P, K, E]) {
      a.addUpdateRange(i * a.itemSize, 2 * a.itemSize)
      a.needsUpdate = true
    }
    t.n++
    g.setDrawRange(0, Math.max(0, t.n - 1) * 6)
  }

  /** The ride so far as a wall of light: its height is power, its color the zone. It grows out of the back wheel. */
  private trailMesh(): THREE.Mesh {
    const n = this.style === 'night' ? TRAIL_POINTS : 1,
      g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 6), 3))
    g.setAttribute('k', new THREE.BufferAttribute(new Float32Array(n * 6), 3))
    const I = new Uint32Array(n * 6)
    for (let i = 0; i < n - 1; i++) I.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6)
    g.setIndex(new THREE.BufferAttribute(I, 1))
    g.setDrawRange(0, 0)
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.U,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        // k: foot or top, height, meters along the road.
        vertexShader: `attribute vec3 k; attribute vec3 color; uniform float uS; varying float vY,vH,vPast; varying vec3 vC,vRel;
          void main(){ vPast=uS-k.z; vH=mix(.3,k.y,smoothstep(.6,9.,vPast)); vY=k.x; vC=color; vec3 p=position; p.y+=vY*vH; vec4 w=modelMatrix*vec4(p,1.); vRel=w.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying float vY,vH,vPast; varying vec3 vC,vRel; uniform float uFog; void main(){ if(vPast<.5) discard; float d=length(vRel);
          float top=1.-smoothstep(0.,.05+d*.0022,(1.-vY)*vH);
          vec3 c=vC*(.16+.75*vY*vY)+mix(vC,vec3(1.),.3)*top*2.2;
          gl_FragColor=vec4(c*smoothstep(.5,4.,vPast)*smoothstep(1.5,9.,d)*exp(-d/6000.-d*uFog*.6),1.); }`,
      }),
    )
    m.frustumCulled = false
    m.visible = this.style === 'night'
    m.renderOrder = 12
    this.scene.add(m)
    return m
  }

  /** Lambert material with this world's haze, plus optional shader edits. */
  private mat(opts: THREE.MeshLambertMaterialParameters, edits?: Edits, kind?: Kind) {
    return airy(new THREE.MeshLambertMaterial(opts), this, edits, kind)
  }

  private materials(): Materials {
    const wind =
      `{ vec4 w0=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.); float g=sin(uTime*1.7+w0.x*.11+w0.z*.07)+.5*sin(uTime*3.9+w0.x*.5+w0.z*.3); transformed.xz+=vec2(.8,.6)*g*uSway*position.y*position.y; }`
    // Light passing through leaves when looking toward the sun.
    const back =
      `{ vec3 v=normalize(vRel); outgoingLight+=diffuseColor.rgb*uGlow*pow(max(dot(v,uSun),0.),3.)*uThrough; }`
    const land = this.mat(
      { vertexColors: true },
      {
        // The patches lie on the map. On a steep face they would be stripes all the way down, so there they lie on the face.
        // Far off only the large ones show, so only those are worked out.
        fPars: 'float onFace(float size, float w){ if(w<=0.) return vn(vW.xy*size); if(w>=1.) return vn(vW.zy*size); return mix(vn(vW.xy*size),vn(vW.zy*size),w); }',
        color: `{ float k=1.-smoothstep(60.,420.,length(vRel)), a=.5, b=vn(vW.xz*.17), c=.5; if(k>0.){ a=vn(vW.xz*.9); c=vn(vW.xz*5.); }
          vec3 n=abs((vec4(normalize(vNormal),0.)*viewMatrix).xyz); float steep=smoothstep(.88,.68,n.y);
          if(steep>0.){ float w=smoothstep(.35,.65,n.x/(n.x+n.z+1e-4)); b=mix(b,onFace(.17,w),steep); if(k>0.){ a=mix(a,onFace(.9,w),steep); c=mix(c,onFace(5.,w),steep); } }
          diffuseColor.rgb*=1.+((a-.5)*.42+(c-.5)*.4)*k+(b-.5)*.36; }`,
      },
      'land',
    )
    const road = this.mat(
      {},
      {
        vPars: 'attribute vec2 road; varying vec2 vR;',
        vert: 'vR=road;',
        fPars: 'varying vec2 vR;',
        color: `{
        float x=vR.x, ax=abs(x), y=vR.y, fw=fwidth(x)*.75+.004, dist=length(vRel), near=1.-smoothstep(15.,90.,dist); vec3 c;
        if(ax>${WALL.toFixed(1)}-.5){ // the wall that holds the road up: cut stone, and far down bare rock
          float q=ax-${WALL.toFixed(1)}, deep=smoothstep(4.5,7.5,q+3.*vn(vec2(y*.12,7.))); vec3 stone, rock;
          if(deep<1.){ float blur=smoothstep(25.,150.,dist), row=q/.46, k=floor(row), a=y/.95+.5*mod(k,2.)+.35*h21(vec2(k,3.));
            vec2 f=vec2(fract(a),fract(row)), e=min(f,1.-f)*vec2(.95,.46);
            stone=vec3(.235,.215,.185)*mix(.62+.62*h21(vec2(floor(a),k)),.93,blur)*(.86+.28*vn(vec2(y*7.,q*7.)));
            stone*=(1.-.6*(1.-.7*blur)*(1.-smoothstep(.012,.05+dist*.0012,min(e.x,e.y))))*mix(1.25,1.,smoothstep(.2,.4,q)); }
          if(deep>0.){ vec2 r=vec2(y+.3*q,q-.2*y); float ledge=vn(r*vec2(.5,.9))-vn(r*vec2(.5,.9)+vec2(0.,.3)); if(near>0.) ledge+=.6*(vn(r*vec2(1.7,2.6))-vn(r*vec2(1.7,2.6)+vec2(0.,.4)));
            rock=vec3(.2,.183,.16)*(.55+.45*vn(r*.23)+.35*vn(r*vec2(1.1,.8))+.25*vn(r*3.3))*(1.+.8*ledge); }
          c=deep<=0.?stone:deep>=1.?rock:mix(stone,rock,deep);
        } else {
        float g=vn(vec2(x*22.,y*22.)), g2=vn(vec2(x*70.,y*70.)), big=vn(vec2(x*.7,y*.045)), patchy=vn(vec2(x*.25+9.,y*.02));
        c=vec3(.082,.08,.079)*(.9+.24*big)*(1.+((g-.5)*.32+(g2-.5)*.5)*near);
        c*=1.+.17*(exp(-pow((ax-1.75)*1.9,2.)));                       // lanes polished by tires
        c*=mix(1.,.8,smoothstep(.62,.7,patchy)*.6);
        float wear=.72+.28*vn(vec2(x*9.,y*2.3));
        float edge=(1.-smoothstep(0.,fw,abs(ax-3.28)-.055))*wear;
        float dash=smoothstep(.0,.08,fract(y/12.)-.0)*step(fract(y/12.),.3);
        float mid=(1.-smoothstep(0.,fw,abs(x)-.06))*dash*wear;
        c=mix(c,vec3(.62,.61,.57),edge*.9); c=mix(c,vec3(.62,.4,.05),mid*.95);
        float rag=3.72+.16*vn(vec2(y*1.7,sign(x)*4.))+.05*g;
        vec3 gravel=vec3(.27,.235,.18)*(.72+.6*g*near+.28*(1.-near));
        c=mix(c,gravel,smoothstep(rag-.04,rag+.05,ax)); }
        diffuseColor.rgb=c; }`,
        emit: `{ vec3 v=normalize(vRel); float f=pow(1.-max(-v.y,0.),7.)*step(abs(vR.x),3.7); float pool=uWet*smoothstep(.25,.6,vn(vW.xz*vec2(.35,.35))); outgoingLight*=1.-.35*uWet*step(abs(vR.x),3.7); outgoingLight+=skyBase(normalize(vec3(v.x,abs(v.y)+.05,v.z)))*(f*.2+step(abs(vR.x),3.7)*(uWet*.05+.34*pool)*pow(1.-max(-v.y,0.),4.)); }`,
      },
      'road',
    )
    // Numbers, not code, so all the plants share one shader by day.
    const plant = (sway: number, through: number): Edits => ({
      vPars: 'uniform float uSway;',
      vert: wind,
      fPars: 'uniform float uThrough;',
      emit: back,
      own: { uSway: { value: sway }, uThrough: { value: through } },
    })
    const grass = this.mat({ vertexColors: true, side: THREE.DoubleSide }, plant(0.16, 0.75), 'grass')
    const flower = this.mat({ vertexColors: true, side: THREE.DoubleSide }, plant(0.12, 0.3), 'flower')
    const spruceMat = this.mat({ vertexColors: true, side: THREE.DoubleSide }, plant(0.004, 0.45), 'spruce')
    const aspenMat = this.mat({ vertexColors: true, side: THREE.DoubleSide }, plant(0.007, 0.8), 'aspen')
    const plain = this.mat({ vertexColors: true }, {}, 'wood')
    const thing = this.mat({ vertexColors: true }, {}, 'thing')
    const people = this.mat({ vertexColors: true }, {}, 'people')
    const wood = this.mat({ color: C(0.159, 0.122, 0.084) }, {}, 'wood')
    const wire = new THREE.LineBasicMaterial({ color: C(0.025, 0.023, 0.021), transparent: true, opacity: 0.55 })
    // A line is a pixel wide however far off it is. So it fades with distance, or a far fence is a black stripe.
    wire.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <project_vertex>', '#include <project_vertex>\nvFar = -mvPosition.z;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <opaque_fragment>', 'diffuseColor.a *= min(1., 45./max(vFar, 1.));\n#include <opaque_fragment>')
    }
    return { land, road, grass, flower, spruce: spruceMat, aspen: aspenMat, plain, wood, wire, thing, people }
  }

  private sky() {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.U,
      vertexShader:
        'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform vec3 uCloud,uShade; uniform float uTime; ${GLSL_SKY} ${GLSL_NOISE} ${lookGlsl(this.style)}
        float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.1; a*=.5; } return s; }
        void main(){ vec3 d=normalize(vD); vec3 c=skyBase(d); float m=max(dot(d,uSun),0.);
          ${this.style === 'day' ? '' : '/*'}
          c+=uGlow*(smoothstep(.9997,.9999,m)*22.+pow(m,1400.)*7.+pow(m,220.)*1.1);
          if(d.y>.012){
            vec2 p=d.xz/(d.y+.09); float t=uTime*.004;
            float n=fb(p*.85+vec2(t,t*.4)), k=smoothstep(.54-.7*uCover,.76-.5*uCover,n), lit=smoothstep(.0,.2,n-fb(p*.85+vec2(t,t*.4)+uSun.xz*.16)+.07);
            vec3 cl=mix(uShade,uCloud,lit)+uGlow*pow(m,8.)*.5;
            float wisp=smoothstep(.45,.9,fb(vec2(p.x*.35+4.,p.y*1.5+t)))*.28;
            c=mix(c,cl,max(k*.86,wisp)*smoothstep(.012,.17,d.y));
          }
          ${this.style === 'day' ? '' : '*/' + NIGHT_SKY + ' if(uCover>0.){ vec2 q=d.xz/(max(d.y,0.)+.12); float n=fb(q*.8+uTime*.006); c=mix(c,mix(uHorizon*.5,uHorizon*1.5,n),uCover*smoothstep(.0,.12,d.y+.03)); }'}
          c=foggedSky(c,d);
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), m)
    s.frustumCulled = false
    s.renderOrder = 10
    this.scene.add(s)
  }

  /** A ring of far ranges that travels with the rider, so it never gets closer. */
  private mountains(): THREE.Mesh {
    const A = RING_A,
      R = RING_R,
      P: number[] = [],
      Cc: number[] = [],
      I: number[] = [],
      hs: number[] = []
    for (let j = 0; j <= R; j++)
      for (let i = 0; i <= A; i++) {
        const a = ((i % A) / A) * Math.PI * 2,
          r = ringRadius(j, this.land.real),
          x = Math.cos(a) * r,
          z = Math.sin(a) * r
        if (this.land.real) {
          P.push(x, 0, z)
          hs.push(0)
          continue
        }
        const tall = 0.42 + 0.75 * ss(-0.35, 0.4, fbm(Math.cos(a) * 1.7 + 3, Math.sin(a) * 1.7, 3))
        const h =
          -160 + ss(0, 0.62, j / R) * (320 + 3300 * tall * ridged(x / 4600 + 9, z / 4600, 7)) * (1 - 0.6 * ss(0.8, 1, j / R))
        P.push(x, h, z)
        hs.push(h)
      }
    const W = A + 1
    for (let j = 0; j < R; j++)
      for (let i = 0; i < A; i++) {
        const a = j * W + i
        I.push(a, a + 1, a + W, a + 1, a + W + 1, a + W)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    g.setIndex(I)
    g.computeVertexNormals()
    const n = g.attributes.normal
    for (let k = 0; k < hs.length; k++) {
      const up = n.getY(k),
        x = P[k * 3],
        z = P[k * 3 + 2],
        line = 1250 + 380 * noise(x / 900, z / 900),
        snow = ss(line, line + 500, hs[k]) * ss(0.5, 0.78, up + 0.12 * noise(x / 210, z / 210)),
        wood = 1 - ss(420, 1050, hs[k] + 160 * noise(x / 500, z / 500))
      const c = [0.2, 0.18, 0.165]
      for (let q = 0; q < 3; q++) {
        c[q] = lerp(c[q], [0.055, 0.082, 0.045][q], wood)
        c[q] = lerp(c[q], [0.86, 0.88, 0.93][q], snow)
      }
      Cc.push(...c)
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3))
    const range = new THREE.Mesh(g, this.mat({ vertexColors: true }, { color: this.style === 'day' ? 'diffuseColor.rgb*=.86+.28*vn(vRel.xz*.006);' : '' }, 'range'))
    range.frustumCulled = false
    this.scene.add(range)
    return range
  }

  private water() {
    const m = new THREE.ShaderMaterial({
      uniforms: this.U,
      vertexShader:
        'varying vec3 vRel; varying vec2 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xz; vRel=w.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vRel; varying vec2 vP; uniform float uTime; uniform vec3 uCloud; ${GLSL_SKY} ${GLSL_NOISE} ${lookGlsl(this.style)}
        float H(vec2 p){ return vn(p*.55+uTime*vec2(.35,.2))*.6+vn(p*1.7-uTime*vec2(.3,.5))*.26+vn(p*4.6+uTime*.9)*.1; }
        void main(){ vec3 v=normalize(vRel); float d=length(vRel), k=1./(1.+d*.018);
          float h=H(vP); vec2 g=vec2(H(vP+vec2(.25,0.))-h,H(vP+vec2(0.,.25))-h);
          vec3 n=normalize(vec3(-g.x*k*1.5,1.,-g.y*k*1.5)); vec3 r=reflect(v,n); r.y=abs(r.y)+.02; r=normalize(r);
          float f=.03+.97*pow(1.-max(dot(-v,n),0.),5.);
          vec3 c=mix(vec3(.018,.05,.06)+uZenith*.12,skyBase(r)*vec3(.55,.64,.74),clamp(f*.85+.08,0.,1.));
          c+=uGlow*pow(max(dot(r,uSun),0.),260.)*6.;
          ${
            this.style === 'night'
              ? `c=vec3(.003,.007,.016)+skyBase(r)*.5; vec3 w=vec3(vP.x,uRider.y,vP.y); c=finish(c,vec3(0.,0.,.25+.6*h),c,1.,vRel,w); gl_FragColor=vec4(haze(c,vRel),1.);`
              : `gl_FragColor=vec4(finish(haze(c,vRel),c,c,1.,vRel,vRel+cameraPosition),1.);`
          }
          gl_FragColor.rgb=fogged(gl_FragColor.rgb,v,d);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    if (this.land.sea !== null) {
      this.ocean = new THREE.Mesh(new THREE.CircleGeometry(17000, 64).rotateX(-Math.PI / 2), m)
      this.ocean.position.y = this.land.sea
      this.ocean.frustumCulled = false
      this.scene.add(this.ocean)
    }
    for (const L of this.land.lakes) {
      const w = new THREE.Mesh(new THREE.CircleGeometry(L.r * 1.5, 40).rotateX(-Math.PI / 2), m)
      w.position.set(L.x, L.level, L.z)
      this.scene.add(w)
    }
  }

  private plants() {
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number, cast = true) => {
      const o = new THREE.InstancedMesh(g, m, n)
      o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)
      o.count = 0
      o.frustumCulled = false
      o.castShadow = cast
      o.receiveShadow = true
      this.scene.add(o)
      return o
    }
    return {
      spruceNear: inst(spruce(19, 11, 3), this.mats.spruce, 2600),
      spruceFar: inst(spruce(6, 5, 5), this.mats.spruce, 5000, false),
      spruceTiny: inst(spruce(3, 3, 5), this.mats.spruce, 16000, false),
      aspenNear: inst(aspen(620, 0.033, 7), this.mats.aspen, 700),
      aspenFar: inst(aspen(70, 0.1, 8), this.mats.aspen, 1600, false),
      aspenTiny: inst(aspen(30, 0.13, 8), this.mats.aspen, 4000, false),
      rock: inst(rock(4), this.mats.plain, 1600),
    }
  }

  /** A square of land at one of three levels of detail, with the trees that stand on it. */
  private buildChunk(i: number, j: number, res: number) {
    const n = CHUNK / res,
      W = n + 3,
      x0 = i * CHUNK,
      z0 = j * CHUNK,
      land = this.land,
      H = new Float32Array(W * W)
    for (let b = 0; b < W; b++)
      for (let a = 0; a < W; a++) H[b * W + a] = land.height(x0 + (a - 1) * res, z0 + (b - 1) * res, res)
    const w = n + 1,
      P: number[] = [],
      N: number[] = [],
      K: number[] = [],
      I: number[] = [],
      c: Rgb = [0, 0, 0],
      by = H[W + 1]
    let low = 1e9
    for (let b = 0; b < w; b++)
      for (let a = 0; a < w; a++) {
        const q = (b + 1) * W + a + 1,
          h = H[q],
          gx = (H[q + 1] - H[q - 1]) / (2 * res),
          gz = (H[q + W] - H[q - W]) / (2 * res),
          l = Math.hypot(gx, 1, gz)
        low = Math.min(low, h)
        P.push(a * res, h - by, b * res)
        N.push(-gx / l, 1 / l, -gz / l)
        land.color(x0 + a * res, z0 + b * res, h, 1 - 1 / l, c)
        K.push(c[0], c[1], c[2])
      }
    for (let b = 0; b < n; b++)
      for (let a = 0; a < n; a++) {
        const q = b * w + a
        I.push(q, q + w, q + 1, q + 1, q + w, q + w + 1)
      }
    // Skirts hide the seams between levels of detail.
    const rim: number[] = []
    for (let a = 0; a < w; a++) rim.push(a)
    for (let b = 1; b < w; b++) rim.push(b * w + n)
    for (let a = n - 1; a >= 0; a--) rim.push(n * w + a)
    for (let b = n - 1; b >= 0; b--) rim.push(b * w)
    const base = P.length / 3
    for (const q of rim) {
      P.push(P[q * 3], P[q * 3 + 1] - res * 0.9, P[q * 3 + 2])
      N.push(N[q * 3], N[q * 3 + 1], N[q * 3 + 2])
      K.push(K[q * 3], K[q * 3 + 1], K[q * 3 + 2])
    }
    for (let k = 0; k < rim.length - 1; k++) I.push(rim[k], rim[k + 1], base + k, rim[k + 1], base + k + 1, base + k)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3))
    g.setIndex(I)
    const mesh = new THREE.Mesh(g, this.mats.land)
    mesh.position.set(x0, by, z0)
    mesh.receiveShadow = true
    return { mesh, low }
  }

  private chunkTrees(i: number, j: number) {
    const land = this.land,
      R = rng(i * 7919 + j * 104729),
      T: Tree[] = [],
      x0 = i * CHUNK,
      z0 = j * CHUNK,
      step = 7.1
    for (let b = 0; b < 18; b++)
      for (let a = 0; a < 18; a++) {
        const x = x0 + (a + R()) * step,
          z = z0 + (b + R()) * step,
          pick = R(),
          size = R(),
          turn = R() * 6.28,
          tint = R()
        // The thickest wood has a tree in 62 of 100 places. The others need no look at the land.
        const lone = pick < 0.012,
          rock = pick >= 0.985
        if (pick > 0.62 && !rock) continue
        const f = land.forest(x, z)
        if (pick > f * 0.62 && !lone && !rock) continue
        const near = land.near(x, z).d
        if (pick > f * 0.62 * ss(14, 60, near) && !lone && !rock) continue
        if (near < (lone ? 34 : 19)) continue
        const h = land.height(x, z, 4)
        if (land.wet(x, z, h)) continue
        if (!rock && land.bare(x, z, h)) continue
        if (rock) {
          T.push({
            k: 'rock',
            x,
            y: h - 0.1,
            z,
            s: 0.25 + size * size * 1.5,
            t: turn,
            c: [0.27 + tint * 0.08, 0.25 + tint * 0.07, 0.22 + tint * 0.05],
          })
          continue
        }
        if (land.view(x, z) && pick > f * 0.05) continue
        const leafy = noise(x / 120 + 7, z / 120) > 0.18 || (near < 34 && tint > 0.7)
        if (leafy) {
          const g = clamp(noise(x / 60, z / 60 + 30) + tint * 0.8 - 0.1, 0, 1)
          T.push({
            k: 'aspen',
            x,
            y: h - 0.15,
            z,
            s: 6.5 + size * 6,
            t: turn,
            c: [lerp(0.13, 0.62, g), lerp(0.2, 0.36, g), 0.04],
          })
        } else {
          const v = 0.75 + tint * 0.55
          T.push({ k: 'spruce', x, y: h - 0.2, z, s: 7 + size * 11, t: turn, c: [0.075 * v, 0.125 * v, 0.062 * v] })
        }
      }
    return T
  }

  private updateChunks(budget: number) {
    const { x, z } = this.cam,
      ci = Math.floor(x / CHUNK),
      cj = Math.floor(z / CHUNK),
      R = Math.ceil(RANGE / CHUNK),
      t0 = performance.now()
    if (this.chunkAt !== `${ci},${cj}`) {
      this.chunkAt = `${ci},${cj}`
      this.queue.length = 0
      const to = this.camera.getWorldDirection(this.V),
        way = Math.atan2(to.z, to.x),
        half = Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect) + ASIDE
      for (let i = ci - R; i <= ci + R; i++)
        for (let j = cj - R; j <= cj + R; j++) {
          const dx = (i + 0.5) * CHUNK - x,
            dz = (j + 0.5) * CHUNK - z,
            d = Math.hypot(dx, dz)
          if (d > RANGE) continue
          const res = d < 230 ? 4 : d < 520 ? 8 : 16,
            k = `${i},${j}`,
            h = this.chunks.get(k),
            off = Math.atan2(dz, dx) - way,
            late = d > ROUND_M && Math.abs(off - 2 * Math.PI * Math.round(off / (2 * Math.PI))) > half + CHUNK / d
          if (!h || h.res !== res) this.queue.push({ i, j, res, d, k, late })
        }
      // The last one is built first: what is seen, from near to far, and then the rest.
      this.queue.sort((a, b) => +b.late - +a.late || b.d - a.d)
      for (const [k, c] of this.chunks)
        if (Math.hypot((c.i + 0.5) * CHUNK - x, (c.j + 0.5) * CHUNK - z) > RANGE + 200) {
          this.scene.remove(c.mesh)
          c.mesh.geometry.dispose()
          this.chunks.delete(k)
          this.farLoose = true
        }
    }
    let did = false
    while (this.queue.length && performance.now() - t0 < budget) {
      const q = this.queue.pop() as ChunkJob,
        old = this.chunks.get(q.k),
        { mesh, low } = this.buildChunk(q.i, q.j, q.res)
      if (old) {
        this.scene.remove(old.mesh)
        old.mesh.geometry.dispose()
      }
      this.scene.add(mesh)
      this.chunks.set(q.k, { i: q.i, j: q.j, res: q.res, mesh, low, trees: old?.trees ?? this.chunkTrees(q.i, q.j) })
      did = this.farLoose = true
    }
    if (this.farLoose) this.tuck()
    // Once, when the last square is in: each time means sorting every tree and sending them all again.
    if (did && !this.queue.length) this.treesDirty = true
    return this.queue.length
  }
  /** Squares still to build that can be seen. */
  private inSight(): number {
    return this.queue.reduce((n, q) => (q.late ? n : n + 1), 0)
  }

  /** Trees all around the rider, and further off where the camera looks. */
  private placeTrees() {
    const { x, z } = this.cam,
      { x: dx, z: dz } = this.camera.getWorldDirection(this.V).setY(0).normalize(),
      // From the sky it sees more of what is behind the rider.
      round = this.director.falling > 0 ? 160 : 90,
      at = this.treesAt
    // Again after 24 m, or when the camera has turned by 20 degrees, as it does in a hairpin.
    if (!this.treesDirty && round === at.round && Math.hypot(x - at.x, z - at.z) < 24 && dx * at.dx + dz * at.dz > 0.94) return
    this.treesDirty = false
    this.treesAt = { x, z, dx, dz, round }
    // Half of what the camera sees, and as much more as it may turn until then.
    const side = Math.cos(Math.min(1.4, Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect) + 0.45))
    const T = this.trees,
      n: Record<TreeSet, number> = { spruceNear: 0, spruceFar: 0, spruceTiny: 0, aspenNear: 0, aspenFar: 0, aspenTiny: 0, rock: 0 },
      nearD = 115 * Math.max(0.3, this.detail.plants)
    for (const c of this.chunks.values())
      for (const t of c.trees) {
        const d = Math.hypot(t.x - x, t.z - z),
          ahead = (t.x - x) * dx + (t.z - z) * dz
        if ((t.k === 'rock' && d > 260) || (d > round && ahead < d * side)) continue
        const k: TreeSet = t.k === 'rock' ? 'rock' : `${t.k}${d < nearD ? 'Near' : d < TINY_M ? 'Far' : 'Tiny'}`,
          o = T[k]
        if (n[k] >= o.instanceMatrix.count) continue
        const wide = t.k === 'spruce' ? 0.95 + (t.t % 1) * 0.35 : 1.05
        this.M.compose(
          this.V.set(t.x, t.y, t.z),
          this.Q.setFromAxisAngle(this.UP, t.t),
          this.S.set(t.s * wide, t.s, t.s * wide),
        ).toArray(o.instanceMatrix.array, n[k] * 16)
        o.instanceColor?.array.set(t.c, n[k] * 3)
        n[k]++
      }
    for (const k of Object.keys(n) as TreeSet[]) {
      T[k].count = n[k]
      if (!n[k]) continue
      // Only the ones in use go to the graphics card, not the whole buffer.
      for (const a of [T[k].instanceMatrix, T[k].instanceColor]) {
        if (!a) continue
        a.clearUpdateRanges()
        a.addUpdateRange(0, n[k] * a.itemSize)
        a.needsUpdate = true
      }
    }
  }

  /** Here the course goes over road that is there already (see weave.ts), so there is nothing to draw. */
  private again(s: number): boolean {
    const { woven } = this.path,
      p = s / STEP_M
    return woven !== null && woven.twin[Math.floor(p)] >= 0 && woven.twin[Math.ceil(p)] >= 0
  }

  /** 40 m of road, its fence and its power line. */
  private buildSeg(k: number) {
    const g = new THREE.Group(),
      { path, land } = this,
      s0 = k * SEG,
      // A loop ends where it began, so its last piece is shorter.
      long = Math.min(SEG, path.len - s0),
      o = path.at(s0),
      P: number[] = [],
      N: number[] = [],
      UV: number[] = [],
      I: number[] = [],
      cols = [-5.6, -4.5, -3.7, -1.8, 0, 1.8, 3.7, 4.5, 5.6],
      drop = [-0.75, -0.13, -0.03, 0.03, 0.06, 0.03, -0.03, -0.13, -0.75],
      w = cols.length,
      q = newPoint()
    // A row every 4 m, and where the road turns more than 2 degrees on the way more of them, or its edges have corners.
    const rows = [s0]
    for (let m = 0, b = o; m < long; m += STEP_M) {
      const a = b,
        step = Math.min(STEP_M, long - m)
      b = path.at(s0 + m + step)
      const more = clamp(Math.ceil(Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz)) / 0.035), 1, 16)
      for (let i = 1; i <= more; i++) rows.push(s0 + m + (step * i) / more)
    }
    /** From this row to the next one there is road to draw. */
    const here = (r: number) => r < rows.length - 1 && !(this.again(rows[r]) && this.again(rows[r + 1]))
    rows.forEach((s, r) => {
      // Where it meets an earlier stretch that one lies on top, by a little: two in one place would flicker.
      const under = path.woven ? 0.012 * (1 - ss(7.5, 9.5, path.woven.off[Math.round(s / STEP_M)])) : 0
      path.at(s, q)
      cols.forEach((c, i) => {
        P.push(q.x - q.dz * c - o.x, q.y + drop[i] - under - o.y, q.z + q.dx * c - o.z)
        N.push(0, 1, 0)
        UV.push(c, (s0 % 1200) + s - s0)
      })
      if (!here(r)) return
      for (let i = 0; i < w - 1; i++) {
        const a = r * w + i
        I.push(a, a + 1, a + w, a + 1, a + w + 1, a + w)
      }
    })
    // Beside a lower stretch, and in a steep bend, the land is lower than the edge of the road. There a wall holds it up.
    const corners = new Map<number, number>()
    const sides = [0, w - 1].map((i) =>
      rows.map((s, r) => {
        const [x, y, z] = P.slice((r * w + i) * 3, (r * w + i) * 3 + 3),
          [near, mid, far] = [4, 8, 16].map((res) => o.y + y - land.drawn(o.x + x, o.z + z, res, corners))
        // Never on another road: there it is a bridge.
        if (land.other(o.x + x, o.z + z, s / STEP_M) < 4.6) return near > 1 ? -1 : 0
        // The land far off always lies a little lower.
        return near > 0.02 || mid > 0.1 || far > 0.4 ? Math.max(near, mid, far) : 0
      }),
    )
    /** From here to the next row it goes over another road. */
    const bridge = (r: number) => r < rows.length - 1 && sides.some((deep) => deep[r] < 0 || deep[r + 1] < 0)
    const open = rows.some((_, r) => bridge(r))
    // From the road below there is its underside to see.
    if (open) {
      const first = P.length / 3
      rows.forEach((_, r) => {
        for (const i of [0, w - 1]) {
          const e = r * w + i
          P.push(P[e * 3], P[e * 3 + 1], P[e * 3 + 2])
          N.push(0, -1, 0)
          UV.push(WALL + 0.6, UV[e * 2 + 1])
        }
        const a = first + r * 2
        if (here(r) && bridge(r)) I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
      })
    }
    for (const i of [0, w - 1]) {
      const deep = sides[i ? 1 : 0]
      if (!deep.some((d) => d > 0)) continue
      const side = Math.sign(cols[i]),
        first = P.length / 3
      rows.forEach((s, r) => {
        const e = r * w + i
        path.at(s, q)
        // Well into the ground: it may be lower still between two rows.
        const foot = Math.max(deep[r], deep[r - 1] ?? 0, deep[r + 1] ?? 0) + 2
        for (const d of [0, foot]) {
          P.push(P[e * 3], P[e * 3 + 1] - d, P[e * 3 + 2])
          N.push(-q.dz * side, 0, q.dx * side)
          UV.push(side * (WALL + d), UV[e * 2 + 1])
        }
        if (!here(r) || deep[r] < 0 || deep[r + 1] < 0 || !(deep[r] + deep[r + 1])) return
        const a = first + r * 2
        if (side > 0 || open) I.push(a + 1, a + 3, a, a + 3, a + 2, a)
        if (side < 0 || open) I.push(a, a + 3, a + 1, a, a + 2, a + 3)
      })
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
    geo.setAttribute('road', new THREE.Float32BufferAttribute(UV, 2))
    geo.setIndex(I)
    const road = new THREE.Mesh(geo, this.mats.road)
    road.receiveShadow = true
    g.add(road)

    /** The ground so far to the side, and whether something can stand there: not on the road where it passes again. */
    const spot = (s: number, off: number) => {
      path.at(s, q)
      const x = q.x - q.dz * off,
        z = q.z + q.dx * off
      return { at: new THREE.Vector3(x - o.x, land.height(x, z, 4) - o.y, z - o.z), free: !this.again(s) && land.other(x, z, s / STEP_M) > 7.5 && land.near(x, z).d > 7.5 }
    }
    // All the posts of a piece are drawn at once, and so are all its wires.
    const posts: THREE.Matrix4[] = [],
      L: number[] = []
    const fence = (off: number, on: boolean) => {
      if (!on) return
      const pts = Array.from({ length: Math.ceil(long / 4) + 1 }, (_, i) => spot(s0 + i * 4, off)),
        // Inside a tight bend the posts would stand in a bunch.
        rail = pts.map((p, i) => i + 1 < pts.length && p.free && pts[i + 1].free && p.at.distanceTo(pts[i + 1].at) > 2.4)
      pts.forEach(({ at }, i) => {
        if (!rail[i] && !rail[i - 1]) return
        // The last post of one piece is the first of the next, so it leans the same way.
        const s = (s0 + i * 4) % path.len
        posts.push(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(noise(s * 0.37, 1) * 0.07, 0, noise(s * 0.37, 5) * 0.07)).setPosition(at.x, at.y + 0.55, at.z))
        const to = pts[i + 1]?.at
        if (rail[i]) for (const h of [0.45, 0.8, 1.15]) L.push(at.x, at.y + h, at.z, to.x, to.y + h, to.z)
      })
    }
    fence(9.2, noise(s0 / 420, 2) > -0.1)
    fence(-9.2, noise(s0 / 420, 60) > 0.15)

    /** Where the pole at the start of a piece stands, or null: no power line there. */
    const pole = (s: number) => {
      const p = noise(s / 900, 33) > -0.25 ? spot(s, -13) : null
      return p?.free ? p.at : null
    }
    const a = pole(s0),
      b = pole((s0 + SEG) % path.len)
    if (a) {
      const H = 8.6,
        post = new THREE.Mesh(this.gPole, this.mats.wood),
        e = newPoint()
      path.at(s0, q)
      post.position.set(a.x, a.y + 4.4, a.z)
      post.rotation.y = -Math.atan2(q.dx, -q.dz)
      post.castShadow = true
      g.add(post)
      path.at(s0 + SEG, e)
      // Only to a pole that is there: no wire ends in the air.
      if (b && long === SEG)
        for (const w of [-0.95, 0, 0.95])
          for (let i = 0; i < 8; i++)
            for (const t of [i / 8, (i + 1) / 8])
              L.push(
                lerp(a.x - q.dz * w, b.x - e.dz * w, t),
                lerp(a.y, b.y, t) + H - 0.1 - 3 * t * (1 - t),
                lerp(a.z + q.dx * w, b.z + e.dx * w, t),
              )
    }
    if (posts.length) {
      const all = new THREE.InstancedMesh(this.gPost, this.mats.wood, posts.length)
      posts.forEach((m, i) => all.setMatrixAt(i, m))
      all.castShadow = true
      g.add(all)
    }
    if (L.length) g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(L, 3)), this.mats.wire))
    g.position.set(o.x, o.y, o.z)
    return g
  }

  /** The mile signs on the rider's way, one new one in a picture at most. The ride counts its own miles, also where it comes back over the same road. Returns how many are missing. */
  private postMiles(): number {
    const { path, s } = this,
      [back, ahead] = this.reach.road,
      near = Math.floor((s - path.start) / MILE_M),
      want = [near, near + 1, near - 1, near + 2].filter((m) => {
        const at = path.fromRide(m * MILE_M)
        return m > 0 && at > s - back && at < s + ahead && (path.loop || path.finish === null || at < path.finish)
      })
    for (const [m, o] of this.signs)
      if (!want.includes(m)) {
        this.scene.remove(o)
        o.traverse((c) => this.release(c))
        this.signs.delete(m)
      }
    const missing = want.filter((m) => !this.signs.has(m))
    if (!missing.length) return 0
    const q = path.at(path.fromRide(missing[0] * MILE_M)),
      free = (off: number) => this.land.toRoad(q.x - q.dz * off, q.z + q.dx * off) > 4.4,
      // On the right, unless there is road there.
      off = free(5.6) || !free(-5.6) ? 5.6 : -5.6,
      x = q.x - q.dz * off,
      z = q.z + q.dx * off,
      o = this.sign(missing[0], new THREE.Vector3(x, this.land.height(x, z, 4), z), q)
    this.scene.add(o)
    this.signs.set(missing[0], o)
    return missing.length - 1
  }
  private sign(mile: number, at: THREE.Vector3, q: RoadPoint) {
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 160
    const x = c.getContext('2d') as CanvasRenderingContext2D
    x.fillStyle = 'rgb(36 92 60)'
    x.fillRect(0, 0, 128, 160)
    x.strokeStyle = 'rgb(238 240 234)'
    x.lineWidth = 5
    x.strokeRect(7, 7, 114, 146)
    x.fillStyle = 'rgb(242 244 238)'
    x.textAlign = 'center'
    x.font = '600 30px Archivo, sans-serif'
    x.fillText('MILE', 64, 48)
    x.font = '700 76px Archivo, sans-serif'
    x.fillText(String(mile), 64, 126)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    const g = new THREE.Group(),
      post = new THREE.Mesh(this.gSignPost, this.mats.wood),
      // From behind it is a plain board, not the number the wrong way round.
      back = new THREE.Mesh(this.gSignBack, this.mats.wood),
      b = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.9), this.mat({ map: t, side: THREE.DoubleSide }))
    post.position.y = 0.9
    back.position.set(0, 1.85, 0.05)
    b.position.set(0, 1.85, 0.08)
    g.add(post, back, b)
    g.position.copy(at)
    g.rotation.y = Math.atan2(-q.dx, -q.dz)
    post.castShadow = b.castShadow = true
    return g
  }

  /** Grass and flowers on both sides of 10 m of road, a few tufts at a time: it stops at each yield and `g` is whole at the end. */
  private *growGrass(k: number, g: THREE.Group): Generator<void, void> {
    const R = rng(k * 31337 + 5),
      path = this.path,
      land = this.land,
      s0 = k * GRASS_SEG,
      n = Math.round(2300 * this.detail.plants),
      // Fewer tufts spread wider, so the verge still looks full.
      wide = this.detail.plants ** -0.3,
      q = newPoint(),
      c: Rgb = [0, 0, 0]
    const m = new THREE.InstancedMesh(this.gTuft, this.mats.grass, n),
      f = new THREE.InstancedMesh(this.gFlower, this.mats.flower, 45),
      o = path.at(s0 + GRASS_SEG / 2)
    m.receiveShadow = f.receiveShadow = true
    const tints = (m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)),
      heads = (f.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(135), 3))
    let a = 0,
      b = 0
    const petals = [
      [0.28, 0.14, 0.62],
      [0.85, 0.6, 0.06],
      [0.8, 0.78, 0.7],
      [0.75, 0.16, 0.1],
    ]
    for (let i = 0; i < n; i++) {
      if (i % 50 === 49) yield
      const side = R() < 0.5 ? -1 : 1,
        off = 4.25 + 30 * Math.pow(R(), 2),
        s = s0 + R() * GRASS_SEG,
        r1 = R(),
        r2 = R(),
        r3 = R()
      if (this.again(s)) continue
      path.at(s, q)
      const x = q.x - q.dz * off * side,
        z = q.z + q.dx * off * side
      if (land.toRoad(x, z) < 4.2) continue
      const h = land.height(x, z, 4)
      if (land.wet(x, z, h)) continue
      const thick = 0.55 + 0.75 * ss(-0.35, 0.3, noise(x / 5, z / 5)),
        edge = ss(4.2, 6.4, off),
        tall = (0.16 + 0.42 * edge * thick) * (0.7 + r1 * 0.65)
      land.color(x, z, h, 0, c)
      const v = 0.82 + r2 * 0.5
      this.M.compose(
        this.V.set(x - o.x, h - o.y, z - o.z),
        this.Q.setFromAxisAngle(this.UP, r3 * 6.28),
        this.S.set((0.5 + tall * 0.95) * wide, tall, (0.5 + tall * 0.95) * wide),
      )
      this.M.toArray(m.instanceMatrix.array, a * 16)
      tints.array.set([c[0] * v * 1.12, c[1] * v * 1.12, c[2] * v], a * 3)
      a++
      const patch = noise(x / 16 + 50, z / 16)
      if (b < 45 && patch > 0.22 && r2 > 0.72 && off > 5.2 && off < 22) {
        this.S.set(0.7, tall * 1.35 + 0.1, 0.7)
        this.M.compose(this.V, this.Q, this.S).toArray(f.instanceMatrix.array, b * 16)
        heads.array.set(petals[Math.floor(clamp(noise(x / 45, z / 45 + 9) * 2 + 2, 0, 3.99))], b * 3)
        b++
      }
    }
    m.count = m.userData.n = a
    f.count = b
    g.add(m, f)
    g.position.set(o.x, o.y, o.z)
    yield
    m.computeBoundingSphere()
    f.computeBoundingSphere()
  }
  private buildGrass(k: number) {
    const g = new THREE.Group()
    for (const _ of this.growGrass(k, g));
    return g
  }
  /** Plants the verge ahead a little every frame. A whole piece at once made one frame in every few seconds late. */
  private plant() {
    const t0 = performance.now()
    this.slide(this.grass, GRASS_SEG, ...this.reach.grass, null)
    const G = this.growing
    if (G && !this.wants(G.k)) this.growing = null
    while (performance.now() - t0 < GRASS_MS) {
      if (!this.growing) {
        const k = this.missing[0]
        if (k === undefined) return
        const g = new THREE.Group()
        this.growing = { k, g, more: this.growGrass(k, g) }
      }
      if (!this.growing.more.next().done) continue
      this.scene.add(this.growing.g)
      this.grass.set(this.growing.k, this.growing.g)
      this.growing = null
      return
    }
  }
  private missing: number[] = []
  private readonly wants = (k: number) => this.missing.includes(k)
  /** Forgets the grass, so `fill` plants it as thick as the detail asks for now. */
  mow() {
    this.growing = null
    for (const g of this.grass.values()) {
      this.scene.remove(g)
      g.traverse((o) => this.release(o))
    }
    this.grass.clear()
  }
  /** How high the land is there. */
  ground(x: number, z: number): number {
    return this.land.height(x, z, 4)
  }

  /** Give back what one object holds on the graphics card, but never a shape or material that others still use. */
  private release(o: THREE.Object3D) {
    if (o instanceof THREE.InstancedMesh) o.dispose()
    if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments)) return
    if (!this.shared.has(o.geometry)) o.geometry.dispose()
    // Only a mile sign has a picture of its own.
    if (o.material instanceof THREE.MeshLambertMaterial && o.material.map) {
      o.material.map.dispose()
      o.material.dispose()
    }
  }

  /** The pieces of road of this size to draw, the nearest first: what the rider's way goes over, from so far behind to so far ahead. Of the road itself also other stretches as close as that. */
  private around(size: number, back: number, ahead: number): Set<number> {
    const { loop, n, woven } = this.path,
      here = Math.round(this.s / STEP_M),
      per = size / STEP_M,
      want = new Set<number>()
    for (let m = 0; m * STEP_M <= Math.max(back, ahead); m++)
      for (const p of [here + m, here - m]) {
        if ((p - here) * STEP_M > ahead || (here - p) * STEP_M > back || (!loop && (p < 0 || p > n - 2))) continue
        const q = loop ? ((p % (n - 1)) + n - 1) % (n - 1) : p,
          on = woven ? woven.twin[q] : -1
        want.add(Math.floor((on < 0 ? q : on) / per))
      }
    if (size !== SEG) return want
    const { x, z } = this.cam,
      close = this.pieces.filter((p) => Math.hypot(p.x - x, p.z - z) < ahead)
    close.sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))
    for (const p of close) if (want.size < MOST_SEGS) want.add(p.k)
    return want
  }
  /** What `around` said last, and where the rider was. */
  private readonly wanted = new Map<Map<number, THREE.Group>, { at: string; list: Set<number> }>()
  /** There is detailed land under this piece of road. Before that there is only the coarse land far off, and that may lie over it. */
  private landed(k: number): boolean {
    return [0, SEG].every((m) => {
      const q = this.path.at(k * SEG + m, this.spare)
      return this.chunks.has(`${Math.floor(q.x / CHUNK)},${Math.floor(q.z / CHUNK)}`)
    })
  }

  /** Keeps the pieces of road, or of grass, that are around the rider, and no others. */
  private slide(
    map: Map<number, THREE.Group>,
    size: number,
    back: number,
    ahead: number,
    /** Null: only clear away and list what is missing, nearest first. */
    build: ((k: number) => THREE.Group) | null,
    limit = 0,
  ) {
    const at = [Math.round(this.s / STEP_M), back, ahead].join()
    let known = this.wanted.get(map)
    if (known?.at !== at) this.wanted.set(map, (known = { at, list: this.around(size, back, ahead) }))
    const want = known.list
    for (const [k, o] of map)
      if (!want.has(k)) {
        this.scene.remove(o)
        o.traverse((m) => this.release(m))
        map.delete(k)
      }
    const missing = [...want].filter((k) => !map.has(k) && (size !== SEG || this.landed(k)))
    if (!build) {
      this.missing = missing
      return missing.length
    }
    for (const k of missing.slice(0, limit)) {
      const o = build.call(this, k)
      this.scene.add(o)
      map.set(k, o)
    }
    return Math.max(0, missing.length - limit)
  }

  /** Land out to 6 km on a coarse grid, rebuilt a few rows a frame as the rider moves. */
  private farMesh(): THREE.Mesh {
    const W = FAR_N + 1
    const g = new THREE.BufferGeometry()
    const I: number[] = []
    for (let b = 0; b < FAR_N; b++)
      for (let a = 0; a < FAR_N; a++) {
        const q = b * W + a
        I.push(q, q + W, q + 1, q + 1, q + W, q + W + 1)
      }
    g.setIndex(I)
    for (const k of ['position', 'normal', 'color']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(W * W * 3), 3))
    const far = new THREE.Mesh(g, this.mats.land)
    far.frustumCulled = false
    this.scene.add(far)
    return far
  }

  /** The real ranges around the rider, a few rows at a time. Returns 1 while there is more to do. */
  private updateRange(budget: number): number {
    if (!this.land.real) return 0
    const t0 = performance.now()
    const A = RING_A
    const R = RING_R
    const W = A + 1
    const g = this.range.geometry
    if (this.rangeRow < 0) {
      if (Math.hypot(this.cam.x - this.rangeAt.x, this.cam.z - this.rangeAt.z) < 600) return 0
      this.rangeNext = { x: this.cam.x, z: this.cam.z }
      this.rangeRow = 0
      const spare = (k: string) => (g.getAttribute(k) as THREE.BufferAttribute).clone()
      this.rangeSpare ??= { position: spare('position'), normal: spare('normal'), color: spare('color') }
    }
    const S = this.rangeSpare as NonNullable<typeof this.rangeSpare>
    const { x: cx, z: cz } = this.rangeNext
    const p = S.position
    while (this.rangeRow <= R && performance.now() - t0 < budget) {
      const j = this.rangeRow++
      const r = ringRadius(j, true)
      // Under the edge of the detailed land it sits lower, so it never pokes through.
      const sink = r < 6700 ? 90 : 0
      for (let i = 0; i <= A; i++) {
        const q = j * W + i
        p.setY(q, i === A ? p.getY(j * W) : this.land.height(cx + p.getX(q), cz + p.getZ(q), 16) - sink)
      }
    }
    if (this.rangeRow <= R) return 1
    const c: Rgb = [0, 0, 0]
    while (this.rangeRow <= 2 * R + 1 && performance.now() - t0 < budget) {
      const j = this.rangeRow++ - R - 1
      const j0 = Math.max(0, j - 1)
      const j1 = Math.min(R, j + 1)
      for (let i = 0; i <= A; i++) {
        const q = j * W + i
        const a0 = j * W + ((i + A - 1) % A)
        const a1 = j * W + ((i + 1) % A)
        const b0 = j0 * W + i
        const b1 = j1 * W + i
        // Two edges across the point, and the way up from both.
        const ux = p.getX(a1) - p.getX(a0)
        const uy = p.getY(a1) - p.getY(a0)
        const uz = p.getZ(a1) - p.getZ(a0)
        const vx = p.getX(b1) - p.getX(b0)
        const vy = p.getY(b1) - p.getY(b0)
        const vz = p.getZ(b1) - p.getZ(b0)
        let nx = uy * vz - uz * vy
        let ny = uz * vx - ux * vz
        let nz = ux * vy - uy * vx
        const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1)
        nx /= l
        ny /= l
        nz /= l
        S.normal.setXYZ(q, nx, ny, nz)
        this.land.color(cx + p.getX(q), cz + p.getZ(q), p.getY(q), 1 - ny, c, true)
        S.color.setXYZ(q, c[0], c[1], c[2])
      }
    }
    if (this.rangeRow <= 2 * R + 1) return 1
    for (const k of ['position', 'normal', 'color'] as const) {
      const shown = g.getAttribute(k) as THREE.BufferAttribute
      shown.array.set(S[k].array)
      shown.needsUpdate = true
    }
    this.range.position.set(cx, 0, cz)
    this.rangeAt = this.rangeNext
    this.rangeRow = -1
    return 0
  }

  /**
   * The far land runs on under the detailed land, lower than the lowest place of it. So none of it ever shows through,
   * and there is no gap where the two meet. Each corner of it is a corner of four squares of the detailed land.
   */
  private tuck() {
    if (this.farAt.x > 1e8) return
    this.farLoose = false
    const W = FAR_N + 1,
      p = this.far.geometry.getAttribute('position') as THREE.BufferAttribute,
      a0 = FAR_N / 2 - this.farAt.x / CHUNK,
      b0 = FAR_N / 2 - this.farAt.z / CHUNK
    for (let q = 0; q < W * W; q++) p.setY(q, this.farTop[q])
    for (const c of this.chunks.values())
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const a = c.i + i + a0,
          b = c.j + j + b0,
          q = b * W + a
        if (a >= 0 && a < W && b >= 0 && b < W) p.setY(q, Math.min(p.getY(q), c.low - TUCK_M))
      }
    p.needsUpdate = true
  }

  private updateFar(budget: number) {
    const W = FAR_N + 1
    const st = CHUNK
    const t0 = performance.now()
    if (this.farRow < 0) {
      const gx = Math.round(this.cam.x / st) * st
      const gz = Math.round(this.cam.z / st) * st
      if (Math.hypot(gx - this.farAt.x, gz - this.farAt.z) < 300) return 0
      this.farNext = { x: gx, z: gz }
      this.farRow = 0
    }
    const { x: cx, z: cz } = this.farNext
    const ox = cx - (FAR_N / 2) * st
    const oz = cz - (FAR_N / 2) * st
    const H = this.farH
    while (this.farRow < W && performance.now() - t0 < budget) {
      const b = this.farRow++
      for (let a = 0; a < W; a++) H[b * W + a] = this.land.height(ox + a * st, oz + b * st, 16)
    }
    if (this.farRow < W) return 1
    // Normals and colors go into spare arrays, so the old land stays whole until the new one is ready.
    const S = this.farSpare
    const c: Rgb = [0, 0, 0]
    while (this.farRow < 2 * W && performance.now() - t0 < budget) {
      const b = this.farRow++ - W
      for (let a = 0; a < W; a++) {
        const q = b * W + a
        const x = ox + a * st
        const z = oz + b * st
        const h = H[q]
        const gx = (H[a < FAR_N ? q + 1 : q] - H[a ? q - 1 : q]) / (2 * st)
        const gz = (H[b < FAR_N ? q + W : q] - H[b ? q - W : q]) / (2 * st)
        const l = Math.hypot(gx, 1, gz)
        S.position.setXYZ(q, x - cx, h, z - cz)
        S.normal.setXYZ(q, -gx / l, 1 / l, -gz / l)
        this.land.color(x, z, h, 1 - 1 / l, c, true)
        S.color.setXYZ(q, c[0], c[1], c[2])
      }
    }
    if (this.farRow < 2 * W) return 1
    for (const k of ['position', 'normal', 'color'] as const) {
      const shown = this.far.geometry.getAttribute(k) as THREE.BufferAttribute
      shown.array.set(S[k].array)
      shown.needsUpdate = true
    }
    this.far.position.set(cx, 0, cz)
    this.farAt = this.farNext
    this.farTop.set(H)
    this.tuck()
    this.farRow = -1
    return 0
  }

  /**
   * Everything near the rider, all at once. Used on load and after a jump. It yields, so the page stays alive and
   * trainer readings are still handled. `onProgress` returns false to call it off; then this returns false too.
   * hurry: only what the camera sees. `frame` builds the rest, a little in each.
   */
  async fill(s: number, onProgress: (share: number) => boolean, hurry = false): Promise<boolean> {
    this.path.at(s, this.here)
    this.frameS = s
    this.crossed = -1
    this.weather.step(this.here.y, this.gradeAt(s), 0, this.director.calm)
    this.light()
    this.U.uMistK.value.z = this.mistBase()
    this.sunAz ??= Math.atan2(this.U.uSun.value.z, this.U.uSun.value.x)
    this.director.snap()
    this.moveTo(s, 0, 0, true)
    let total = 0
    for (;;) {
      const all = this.updateChunks(24),
        a = hurry ? this.inSight() : all,
        b = this.slide(this.segs, SEG, ...this.reach.road, this.buildSeg, 3) + this.postMiles(),
        c = this.slide(this.grass, GRASS_SEG, ...this.reach.grass, this.buildGrass, 1),
        d = this.updateFar(14) * 30 + this.updateRange(14) * 40,
        left = a + b + c * 3 + d
      total = Math.max(total, left)
      if (!onProgress(1 - left / Math.max(1, total))) return false
      if (!left) break
      this.wake()
      await breathe()
    }
    this.placeTrees()
    if (!this.land.real) this.range.position.y = this.cam.y
    this.ocean?.position.setComponent(0, this.cam.x).setComponent(2, this.cam.z)
    return true
  }

  /** The real grade of the road around and just ahead of s, as rise over run. */
  private gradeAt(s: number): number {
    return (this.path.height(s + 45) - this.path.height(s - 10)) / 55
  }

  private moveTo(s: number, v: number, dt: number, snap = false, sway = 0) {
    this.s = s
    const P = this.path.at(s, this.here),
      a = this.path.at(s + 16, this.ahead),
      D = this.director.view,
      x = P.x - P.dz * RIDE_SIDE,
      z = P.z + P.dx * RIDE_SIDE,
      q = this.spare
    this.cam.x = x
    this.cam.z = z
    this.cam.y = P.y
    this.bend = P.dx * a.dz - P.dz * a.dx
    // The camera rides the same road, so it follows bends and hills instead of cutting across them.
    const along = -D.r * Math.cos(D.turn),
      right = RIDE_SIDE + D.r * Math.sin(D.turn),
      fall = this.director.falling,
      eye = this.V
    // In a hairpin, or down a steep hill, the same stretch of road brings it nearer or further. So it moves along the
    // road until it is as far from the rider as on a straight, flat one.
    for (let i = 0, k = 1; i < 6; i++) {
      this.path.at(s + along * k, q)
      eye.set(q.x - q.dz * right, q.y + D.up, q.z + q.dx * right)
      k = clamp((k * Math.hypot(D.r, D.up)) / (Math.hypot(eye.x - x, eye.y - P.y, eye.z - z) || 1), 0.6, 3)
    }
    eye.y = Math.max(eye.y, this.land.height(eye.x, eye.z, 4) + 0.7)
    // It aims by the rider, so they keep their place in the picture in every bend. Then it turns a few degrees further,
    // to see where the road goes, and tips with the hill, but less: a climb still stands up in front of the rider.
    const front = Math.cos(D.yaw),
      o = this.path.at(s + LOOK_AHEAD, this.ahead),
      off = Math.atan2(P.dx * (o.z - P.z) - P.dz * (o.x - P.x), P.dx * (o.x - P.x) + P.dz * (o.z - P.z)),
      into = LEAN_IN * Math.tanh(off / (1.5 * LEAN_IN)) * Math.max(0, front) * Math.min(1, this.camera.aspect / 1.6),
      tilt = clamp((this.path.ele(s + 14) - this.path.ele(s - 6)) / 20, -0.3, 0.3) * front * (0.85 - 0.15 * front),
      k = snap ? 1 : 1 - Math.exp(-dt * 2.5)
    this.aim.into += (into - this.aim.into) * k
    this.aim.tilt += (tilt - this.aim.tilt) * k
    const l = Math.hypot(x - eye.x, z - eye.z),
      dx = (x - eye.x) / l,
      dz = (z - eye.z) / l,
      c = Math.cos(D.turn + D.yaw + this.aim.into),
      n = Math.sin(D.turn + D.yaw + this.aim.into)
    // However steep it gets, the rider stays at about one height in the picture. Not while the camera looks somewhere else.
    const chest = (P.y + 1 - eye.y) / l,
      free = (1 - front) * 9
    this.look.set(dx * c - dz * n, clamp(D.pitch + this.aim.tilt, chest + 0.03 - free, chest + 0.13 + free), dz * c + dx * n)
    if (fall > 0) {
      eye.x -= P.dx * 150 * fall
      eye.z -= P.dz * 150 * fall
      eye.y += 190 * fall
    }
    this.lean = snap ? 0 : lerp(this.lean, clamp(this.bend * v * 0.06, -0.3, 0.3), 1 - Math.exp(-dt * 2))
    this.camera.position.copy(eye)
    this.camera.position.y += Math.abs(sway) * 0.004
    const tip = this.lean * 0.2 * front
    this.camera.up.set(-P.dz * tip, 1, P.dx * tip)
    // From the sky it looks at the rider; on the ground, where the view says.
    const L = this.S.copy(this.look).normalize()
    if (fall > 0) L.lerp(this.look2.set(x, P.y + 1.2, z).sub(eye).normalize(), Math.min(1, fall * 3)).normalize()
    this.camera.lookAt(eye.x + L.x, eye.y + L.y, eye.z + L.z)
    if (Math.abs(this.camera.fov - D.fov) > 0.01) {
      this.camera.fov = D.fov
      this.camera.updateProjectionMatrix()
    }
    this.seat(s)
    this.eye?.(this.camera, this.rider.group)
  }
  private readonly look2 = new THREE.Vector3()

  private readonly spare = newPoint()
  /** Puts the rider on the road at s, tipped with the hill and leaned into the bend. */
  private seat(s: number) {
    const q = this.path.at(s, this.spare),
      pitch = tipAt(this.path, s, RIDE_SIDE),
      g = this.rider.group
    g.position.set(q.x - q.dz * RIDE_SIDE, q.y + 0.05, q.z + q.dx * RIDE_SIDE)
    g.rotation.set(pitch, Math.atan2(-q.dx, -q.dz), -this.lean, 'YXZ')
  }

  /** One picture. s: meters along the road, v: m/s, dt and time: seconds, sway: -1 to 1, the bike's rock with the pedals. phase: the crank's turn, radians. */
  frame(s: number, v: number, dt: number, time: number, sway: number, phase = 0) {
    if (dt > 0) this.director.step(dt)
    this.moveTo(s, v, dt, false, sway)
    const U = this.U,
      h = this.here
    U.uTime.value = time
    U.uRider.value.set(this.cam.x, this.cam.y + 0.7, this.cam.z)
    U.uAhead.value.set(h.dx, (this.path.ele(s + 5) - this.path.ele(s)) / 5, h.dz).normalize()
    this.rider.ride({ dt, v, grade: this.gradeAt(s), drawn: (this.path.ele(s + 1) - this.path.ele(s - 1)) / 2, ahead: this.bend, lean: this.lean, ...this.work }, phase, s, Math.min(1, Math.abs(v) / 4), time)
    this.pulse(phase, dt)
    U.uS.value = s
    this.weather.step(h.y, this.gradeAt(s), Math.max(dt, 1e-4), this.director.calm)
    this.light()
    if (this.deck) this.deck.position.set(this.cam.x, this.weather.sea(), this.cam.z)
    const line = this.path.finish
    if (line !== null && this.frameS < line && s >= line && s - this.frameS < 60) {
      this.crossed = time
      this.cheer()
    }
    this.frameS = s
    this.party.step(s, time)
    this.finish?.tape(this.crossed < 0 ? -1 : time - this.crossed, this.crossed >= 0 || (line !== null && s < line && s > line - 700))
    // The mist settles slowly, and the zone's color comes in like a lamp warming up.
    U.uMistK.value.z += (this.mistBase() - U.uMistK.value.z) * (1 - Math.exp(-dt * 0.25))
    U.uZone.value.lerp(this.zone, 1 - Math.exp(-dt * 3))
    for (const m of this.marks) m.visible = m.children[0].position.distanceTo(this.camera.position) < 2500
    this.slide(this.segs, SEG, ...this.reach.road, this.buildSeg, 1)
    this.postMiles()
    this.plant()
    // Not while the clock stands still: that is somebody timing a picture.
    if (dt > 0) this.updateChunks(2)
    if (!this.updateFar(1)) this.updateRange(1)
    this.placeTrees()
    for (const g of this.grass.values()) {
      const m = g.children[0] as THREE.InstancedMesh,
        d = Math.hypot(g.position.x - this.cam.x, g.position.z - this.cam.z)
      m.count = Math.floor(m.userData.n * clamp(1.15 - d / 75, 0.1, 1))
      m.geometry = d < THIN_GRASS_M ? this.gTuft : this.gTuftFar
    }
    const c = this.camera.position,
      dir = this.U.uSun.value,
      // Shadows lie along the road ahead, or wherever somebody else's camera looks.
      way = this.eye ? this.camera.getWorldDirection(this.S).setY(0).normalize() : this.S.set(this.here.dx, 0, this.here.dz),
      tx = c.x + way.x * 60,
      tz = c.z + way.z * 60,
      q = (170 / this.detail.shadow) * 8
    this.sun.target.position.set(Math.round(tx / q) * q, this.cam.y, Math.round(tz / q) * q)
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 420)
    this.ocean?.position.setComponent(0, c.x).setComponent(2, c.z)
    if (!this.land.real) this.range.position.set(c.x, lerp(this.range.position.y, this.cam.y, 0.002), c.z)
    const sp = this.V.copy(dir).multiplyScalar(5000).add(c).project(this.camera)
    this.post.sun.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, sp.z)
    const on = sp.z < 1 && Math.abs(sp.x) < 1.5
    const keep = this.post.shafts
    if (!on) this.post.shafts = 0
    this.timer.begin()
    this.picture(time)
    this.timer.end()
    this.post.shafts = keep
  }

  /** Draws it all: each rider's own shadow, now that they and the camera are where this picture has them, and then the world. */
  private picture(time: number) {
    const { renderer, camera, friend } = this,
      sun = this.U.uSun.value
    this.rider.shade(renderer, camera, sun)
    if (friend?.group.visible) friend.cyclist.shade(renderer, camera, sun)
    this.post.render(this.scene, camera, time)
  }

  /** At night each turn of the pedals sends a wave of light over the land. One a turn, not one a leg: faster would flicker. */
  private pulse(phase: number, dt: number) {
    if (this.style !== 'night') return
    const n = Math.floor(phase / (2 * Math.PI))
    if (n !== this.lastBeat) {
      this.lastBeat = n
      const b = this.beats[this.beat++ % PULSES]
      b.r = 0
      b.a = this.director.calm ? 0 : 1
    }
    this.beats.forEach((b, i) => {
      b.r += dt * (13 + b.r * 0.45)
      if (b.r > 2600) b.a = 0
      this.U.uPulse.value[i].set(b.r, b.a)
    })
  }
  /** w, h: the size on the page. ratio: screen pixels to one of those. The 3D picture itself may be drawn smaller (see Detail). */
  resize(w: number, h: number, ratio: number) {
    this.size = { w, h, ratio }
    this.fit()
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  private size = { w: 4, h: 4, ratio: 1 }
  /** Pixels the 3D picture is drawn at. */
  readonly drawn = { w: 4, h: 4 }
  /** Pixels the window has. */
  get window(): number {
    return this.size.w * this.size.h * this.size.ratio ** 2
  }
  private fit() {
    const { w, h } = this.size,
      ratio = Math.min(this.size.ratio, Math.sqrt(this.detail.screen / (w * h)))
    // Setting the size clears the canvas, so only when it changes.
    if (Math.abs(this.renderer.domElement.width - Math.floor(w * ratio)) + Math.abs(this.renderer.domElement.height - Math.floor(h * ratio)) > 0) {
      this.renderer.setPixelRatio(ratio)
      this.renderer.setSize(w, h, false)
    }
    const k = Math.min(1, Math.sqrt(this.detail.pixels / (w * h * ratio * ratio)))
    this.drawn.w = Math.max(4, Math.round(w * ratio * k))
    this.drawn.h = Math.max(4, Math.round(h * ratio * k))
    this.post.resize(this.drawn.w, this.drawn.h, this.detail.samples, 1 / k)
    this.timer.reset()
  }

  /** Draw more or less. Grass already planted is thinned, never added to. */
  setDetail(d: Detail) {
    if (d === this.detail) return
    const share = d.plants / this.detail.plants
    if (share < 1) for (const g of this.grass.values()) (g.children[0] as THREE.InstancedMesh).userData.n *= share
    if (d.shadow !== this.detail.shadow) {
      const sh = this.sun.shadow
      sh.mapSize.set(d.shadow, d.shadow)
      sh.map?.dispose()
      sh.map = null
    }
    this.detail = d
    this.U.uFine.value = d.plants >= 0.7 ? 1 : 0
    this.rain.geometry.setDrawRange(0, 2 * Math.round(this.rain.geometry.attributes.e.count * 0.5 * Math.max(0.35, d.plants)))
    this.growing = null
    this.treesDirty = true
    this.fit()
  }

  /**
   * Gets every shader ready and every shape onto the graphics card, behind the loading screen. Without it the first
   * mile sign, summit or near tree stops the picture for up to a second, on Windows most of all.
   * hurry: the faces of the riders may come later too. The first time, that paint alone can take a graphics card many seconds.
   */
  async warm(hurry = false): Promise<void> {
    const pack = this.unseen.filter((o) => o === this.ghosts.group)
    this.unseen = [...pack, ...this.later()]
    const faces = hurry && this.quiet ? this.faces() : null
    await this.rehearse(this.opening())
    if (this.gone) return
    if (!this.fits()) {
      for (const c of this.cyclists()) if (c.sculpted) c.become(makeBody(this, null, this.plain))
      await this.rehearse(this.opening())
      if (this.gone) return
    }
    this.asleep = true
    this.wake()
    this.sync()
    if (faces) await Promise.race([faces, new Promise((r) => setTimeout(r, FACE_MS))])
  }
  /** What comes and goes, and is not in sight. Where the browser gets shaders ready in the background it waits: the ride can start without it (see warmNext). */
  private later(): THREE.Object3D[] {
    return this.quiet ? this.rare().filter((o) => !o.visible) : []
  }
  /** What has to be ready for the first picture. */
  private opening(): THREE.Object3D[] {
    const later = this.later()
    return this.scene.children.filter((o) => o !== this.ghosts.group && !later.includes(o))
  }
  /**
   * One real picture of all there is, for the graphics card: shapes are sent on first use, and it does a good part of its
   * work on a shader the first time it draws with it. It does that by itself, so the page can go on making land.
   */
  private wake() {
    if (!this.asleep) return
    this.asleep = false
    // Every question first. One between two drawings would wait for the first of them.
    for (const p of this.renderer.info.programs as unknown as Program[]) if (p.isReady()) (p.getUniforms(), p.getAttributes())
    const back = this.only(this.opening())
    const { shafts } = this.post
    this.post.shafts = Math.max(shafts, 0.01)
    this.picture(0)
    this.post.shafts = shafts
    back()
  }
  /**
   * Asks for every shader a picture of these needs, the ones for the shadows and the last step too, and draws nothing:
   * three.js goes through the whole picture, and what it would draw is written down instead. Resolves when they are ready.
   */
  private rehearse(list: THREE.Object3D[]): Promise<void> {
    const r = this.renderer
    const parts = new Map<string, { part: THREE.Object3D; scene: THREE.Object3D; on: THREE.WebGLRenderTarget | null }>()
    const draw = r.renderBufferDirect
    r.renderBufferDirect = (_camera, scene: THREE.Scene | null, _shape, paint, o) => {
      const on = r.getRenderTarget()
      const tint = o instanceof THREE.InstancedMesh ? (o.instanceColor ? 'tinted' : 'many') : o instanceof THREE.SkinnedMesh ? 'skinned' : 'one'
      const name = [paint.uuid, paint.side, 'map' in paint && !!paint.map, tint, scene?.uuid, on === null].join()
      if (parts.has(name)) return
      // The paint for shadows is one and the same for everything, made over for each piece: this is how it is now.
      const material = paint instanceof THREE.MeshDepthMaterial ? paint.clone() : paint
      parts.set(name, { part: Object.create(o, { material: { value: material }, children: { value: [] } }) as THREE.Object3D, scene: scene ?? this.scene, on })
    }
    const back = this.only(list)
    const { shafts } = this.post
    this.post.shafts = Math.max(shafts, 0.01)
    try {
      this.picture(0)
    } finally {
      r.renderBufferDirect = draw
      this.post.shafts = shafts
      back()
    }
    const paints: THREE.Material[] = []
    for (const { part, scene, on } of parts.values()) {
      r.setRenderTarget(on)
      paints.push(...r.compile(part, this.camera, scene as THREE.Scene))
    }
    r.setRenderTarget(null)
    return this.ready(paints)
  }
  /** Their faces are still being painted, which keeps the computer busy. */
  painting = false
  private async faces(): Promise<void> {
    const riders = this.cyclists().flatMap((c) => c.figure ?? [])
    const ready = this.compile(riders.map((f) => f.group))
    this.painting = true
    for (const f of riders) f.faceless = true
    await ready
    if (this.gone) return
    this.painting = false
    if (this.fits()) for (const f of riders) f.faceless = false
  }
  /** Whether this graphics card took the shaders of the sculpted riders, as far as they are done. */
  private fits(close = false): boolean {
    const gl = this.renderer.getContext()
    const bad = (this.renderer.info.programs as Program[] | null)?.find((p) => p.cacheKey.includes(coatName(close)) && p.isReady() && !gl.getProgramParameter(p.program, gl.LINK_STATUS))
    if (bad) console.error('This graphics card will not draw the rider as they should be:', gl.getProgramInfoLog(bad.program))
    return !bad
  }
  /** The rider goes over to the paint for close by as soon as it is ready. The first time that takes many seconds. False: they never will. */
  async closeUp(): Promise<boolean> {
    return (await this.rider.figure?.repaint((o) => this.compile([o]).then(() => !this.gone && this.fits(true)))) ?? false
  }
  /** What comes and goes. Not yet made ready, one entry each. */
  private unseen: THREE.Object3D[] = []
  private warming = false
  private rare(): THREE.Object3D[] {
    return [this.spares, this.rain, this.party.group, ...(this.deck ? [this.deck] : []), ...this.marks]
  }
  /** Asks for the shaders of these. Resolves when they are ready. */
  private compile(list: THREE.Object3D[]): Promise<void> {
    this.post.aim()
    const paints = list.flatMap((o) => [...this.renderer.compile(o, this.camera, this.scene)])
    this.renderer.setRenderTarget(null)
    return this.ready(paints)
  }
  /** Resolves when all of these have their shaders, or the world is gone. three.js can wait too, but not be called off. */
  private async ready(paints: THREE.Material[]): Promise<void> {
    const waits = (m: THREE.Material) => {
      const { programs } = this.renderer.properties.get(m) as { programs?: Map<string, Program> }
      return [...(programs?.values() ?? [])].some((p) => !p.isReady())
    }
    while (!this.gone && paints.some(waits)) await new Promise((r) => setTimeout(r, 10))
  }
  /** Shows these and all that is in them, wherever the camera looks, and hides the rest. Returns the way back. */
  private only(list: THREE.Object3D[]): () => void {
    const seen: [THREE.Object3D, boolean, boolean][] = []
    this.scene.children.forEach((c) => {
      const on = list.includes(c) || c instanceof THREE.Light
      c.traverse((o) => {
        seen.push([o, o.visible, o.frustumCulled])
        o.visible = on
        o.frustumCulled = false
      })
    })
    return () => seen.forEach(([o, v, f]) => ((o.visible = v), (o.frustumCulled = f)))
  }

  /**
   * Makes one more unseen thing ready while the ride goes on: compiled in the background, then drawn once into a
   * picture nobody sees. Call it now and then. False: nothing is left.
   */
  warmNext(): boolean {
    if (this.warming) return true
    const o = this.unseen.shift()
    if (!o) return false
    this.warming = true
    const set = o === this.ghosts.group ? this.ghosts.children() : null
    void this.compile([o]).then(() => {
      this.warming = false
      if (this.gone) return
      const back = this.only([o])
      const shadows = this.renderer.shadowMap.autoUpdate
      this.renderer.shadowMap.autoUpdate = false
      this.post.tiny(this.scene, this.camera)
      this.renderer.shadowMap.autoUpdate = shadows
      back()
      if (set && set === this.ghosts.children()) this.ghosts.ready = true
    })
    return true
  }

  /** Past rides to ride along. They come into sight once their shaders are ready. */
  race(looks: GhostLook[]) {
    this.ghosts.set(looks)
    this.unseen = this.unseen.filter((o) => o !== this.ghosts.group)
    if (looks.length) this.unseen.unshift(this.ghosts.group)
  }
  /** Before `frame`: where the friend is, and whether the two wait at the line. */
  together(f: FriendNow | null, waiting: boolean, mine: string, s: number, v: number, dt: number, time: number) {
    if (!this.friend || !this.me) return
    this.director.atLine = waiting
    if (this.friend.step(f, s, v, this.lean, Math.abs(Math.sin(this.director.view.turn)), waiting, dt, time)) {
      this.rider.do('wave', 0.3)
      this.friend.cyclist.do('wave', 1.1)
    }
    this.me.mesh.visible = waiting && !this.director.calm
    if (!waiting) return
    this.me.say('You', mine)
    const g = this.rider.group.position
    this.me.mesh.position.set(g.x, g.y + 1.73, g.z)
  }
  /** What each of them wears. Can change at any time. */
  dress(mine: Dress, friend: Dress | null) {
    this.rider.dress(mine)
    if (friend) this.friend?.cyclist.dress(friend)
  }
  private readonly friend: Friend | null = null
  private readonly me: Tag | null = null
  /** Where each of them is, meters along the road, or null, and its cadence. Call before `frame`. */
  pack(places: readonly (number | null)[], cadences: readonly number[], me: number, dt: number, time: number) {
    this.ghosts.step(places, cadences, me, dt, time, this.camera)
  }
  private gone = false

  /** Waits until the graphics card has drawn everything it was given. */
  sync() {
    const gl = this.renderer.getContext()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.onePixel)
  }
  private readonly onePixel = new Uint8Array(4)

  /** The graphics card's name, as the browser gives it. */
  gpu(): string {
    const gl = this.renderer.getContext(),
      ext = gl.getExtension('WEBGL_debug_renderer_info')
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  }

  /** Gives the graphics card everything back. The world cannot be used after this. */
  dispose() {
    this.gone = true
    this.rider.dispose()
    this.ghosts.dispose()
    this.friend?.dispose()
    this.me?.dispose()
    this.scene.traverse((o) => this.release(o))
    this.shared.forEach((g) => g.dispose())
    this.sun.shadow.dispose()
    Object.values(this.mats).forEach((m: THREE.Material) => m.dispose())
    this.plain.dispose()
    this.post.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
