/**
 * The riding world. Give it a road and it draws land, road, plants, water and sky around any point on it.
 * Everything is generated in the browser from the course: there are no models,
 * textures or map tiles to download.
 */
import * as THREE from 'three'
import { clamp, lerp, ss, noise, fbm, ridged, rng } from './noise'
import { makeLand, type Land, type Rgb } from './land'
import { newPoint, type Road, type RoadPoint } from './path'
import { spruce, aspen, tuft, flowers, rock } from './plants'
import { INKS, inkOf, lookGlsl, lookUniforms, MOODS, NIGHT, PULSES, SKY, type Kind, type LookName, type Mood, type Spot } from './looks'
import { Post } from './post'
import { Rider } from './rider'
import { confetti, finishLine, summit, tops } from './marks'

/** Where the camera stands and looks, in the rider's own frame: meters behind, to the right, up. */
export interface Shot {
  back: number
  side: number
  up: number
  /** What it looks at: meters ahead, to the right, up. */
  ahead: number
  aside: number
  over: number
  fov: number
}

const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const GLSL_NOISE = `
float h21(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`
const GLSL_SKY = `
uniform vec3 uSun,uZenith,uHorizon,uGlow; uniform float uHaze;
vec3 skyBase(vec3 d){
  float h=max(d.y,0.); vec3 c=mix(uHorizon,uZenith,1.-exp(-h*3.6));
  float m=max(dot(d,uSun),0.);
  return c+uGlow*(pow(m,5.)*.26+pow(m,40.)*.5)*exp(-h*2.2);
}
vec3 haze(vec3 c, vec3 rel){
  float d=length(rel); vec3 v=rel/max(d,.001);
  float f=1.-exp(-pow(d/uHaze,1.15)*mix(1.,.45,smoothstep(0.,.16,v.y)));
  return mix(c, skyBase(normalize(vec3(v.x,max(v.y,0.)*.6+.015,v.z))), f);
}`

/** Sizes in meters: a square of land, how far they reach, a piece of road, a piece of verge. */
const CHUNK = 128
const RANGE = 1000
const SEG = 40
const GRASS_SEG = 10
/** The land beyond that: squares across, and the size of one. */
const FAR_N = 92
const FAR_STEP = 132
/** The rider's line: meters right of the middle of the road. */
const RIDE_SIDE = 1.35

type Uniforms = ReturnType<typeof makeUniforms>
type FarAttribute = 'position' | 'normal' | 'color'
type Plant = 'spruce' | 'aspen' | 'rock'
type TreeSet = 'spruceNear' | 'spruceFar' | 'aspenNear' | 'aspenFar' | 'rock'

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
}
interface Chunk {
  i: number
  j: number
  res: number
  mesh: THREE.Mesh
  trees: Tree[]
}
/** Extra shader code for `mat`. */
interface Edits {
  vPars?: string
  vert?: string
  fPars?: string
  color?: string
  emit?: string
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

/** What every shader in the world shares: one sun, one sky, one haze. */
const makeUniforms = () => ({
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uZenith: { value: C(0, 0, 0) },
  uHorizon: { value: C(0, 0, 0) },
  uGlow: { value: C(0, 0, 0) },
  uCloud: { value: C(1, 1, 1) },
  uShade: { value: C(1, 1, 1) },
  uHaze: { value: 8000 },
  uTime: { value: 0 },
  ...lookUniforms(),
})

export class World {
  readonly renderer: THREE.WebGLRenderer
  readonly post: Post
  readonly rider: Rider
  readonly ghosts: { rider: Rider; gap: number }[] = []
  readonly tops: number[]
  shot: Shot = { back: 5.4, side: -0.9, up: 1.9, ahead: 12, aside: 0.3, over: 1.35, fov: 52 }
  /** Set for the finish: seconds since the line. */
  party = -1
  private readonly paper: ReturnType<typeof confetti>
  private readonly deck: THREE.Mesh
  private readonly deckY: number
  private readonly marks: THREE.Group[] = []
  private readonly trail = { n: 0, s: new Float32Array(8192), w: new Float32Array(8192), c: new Float32Array(8192 * 3), dirty: false }
  private readonly ribbon: THREE.Mesh
  private lastBeat = 0
  private beat = 0
  /** The rider's line across the road; the middle of it at the finish. */
  line = RIDE_SIDE
  /** Rain around the camera: 0 to 1. */
  wet = 0
  private readonly rain: THREE.LineSegments
  private readonly beats = Array.from({ length: PULSES }, () => ({ r: 0, a: 0 }))
  /** 1 draws everything; less thins the grass and brings the simple trees closer. */
  quality = 1
  private readonly path: Road
  private readonly land: Land
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.4, 19000)
  private readonly U: Uniforms = makeUniforms()
  private readonly sun = new THREE.DirectionalLight()
  private readonly hemi = new THREE.HemisphereLight()
  private readonly range: THREE.Mesh
  private readonly mats: Materials
  private readonly trees: Record<TreeSet, THREE.InstancedMesh>
  private readonly gTuft = tuft(9, 11)
  private readonly gFlower = flowers(5)
  private readonly gPost = new THREE.CylinderGeometry(0.055, 0.07, 1.5, 5)
  private readonly gPole = new THREE.CylinderGeometry(0.1, 0.15, 9.4, 6)
  private readonly gArm = new THREE.BoxGeometry(2.1, 0.11, 0.11)
  private readonly gSignPost = new THREE.BoxGeometry(0.07, 2.2, 0.07)
  /** Shapes many meshes share: never thrown away with one of them. */
  private readonly shared = new Set<THREE.BufferGeometry>([
    this.gTuft,
    this.gFlower,
    this.gPost,
    this.gPole,
    this.gArm,
    this.gSignPost,
  ])

  /** Land near the rider, by grid square. */
  private readonly chunks = new Map<string, Chunk>()
  private queue: ChunkJob[] = []
  private chunkAt = ''
  private readonly segs = new Map<number, THREE.Group>()
  private readonly grass = new Map<number, THREE.Group>()
  private treesDirty = true
  private treesAt = { x: 1e9, z: 1e9 }

  /** Land out to 6 km. `farRow` is the next row to work out, or -1 when it is up to date. */
  private readonly far: THREE.Mesh
  private readonly farH = new Float32Array((FAR_N + 1) ** 2)
  private readonly farSpare: Record<FarAttribute, THREE.BufferAttribute>
  private farRow = -1
  private farAt = { x: 1e9, z: 1e9 }
  private farNext = { x: 0, z: 0 }

  private s = 0
  private readonly cam = { x: 0, y: 0, z: 0 }
  private readonly here = newPoint()
  private readonly ahead = newPoint()
  private readonly further = newPoint()
  private readonly look = new THREE.Vector3()
  private lean = 0

  // Scratch, so placing thousands of plants makes no garbage.
  private readonly M = new THREE.Matrix4()
  private readonly Q = new THREE.Quaternion()
  private readonly V = new THREE.Vector3()
  private readonly S = new THREE.Vector3()
  private readonly UP = new THREE.Vector3(0, 1, 0)

  constructor(canvas: HTMLCanvasElement, path: Road, readonly style: LookName = 'gold') {
    this.path = path
    this.land = makeLand(path, 0.9)
    this.tops = tops(path)
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }))
    this.post = new Post(r, style)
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
    this.sky()
    this.range = this.mountains()
    this.water()
    this.trees = this.plants()
    this.far = this.farMesh()
    const A = this.far.geometry.attributes
    const spare = (k: FarAttribute) => (A[k] as THREE.BufferAttribute).clone()
    this.farSpare = { position: spare('position'), normal: spare('normal'), color: spare('color') }
    this.deckY = this.land.floor + 0.62 * (path.e.reduce((a, b) => Math.max(a, b), -1e9) - this.land.floor)
    this.deck = this.clouds()
    this.ribbon = this.trailMesh()
    this.rider = new Rider(this.mat({ vertexColors: true }, { emit: `{ float rim=pow(1.-abs(normal.z),2.6); vec3 v=normalize(vRel); outgoingLight+=(uGlow*.34*smoothstep(-.1,.8,dot(v,uSun))+skyBase(vec3(0.,1.,0.))*.35)*rim*(.35+.65*max((vec4(normal,0.)*viewMatrix).y+.3,0.)); }` }, 'rider'))
    this.scene.add(this.rider.group)
    const under = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 2.3).rotateX(-Math.PI / 2).translate(0, 0.015, -0.08),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        vertexShader: 'varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `varying vec2 v; void main(){ float d=length(v*vec2(1.,1.)); float a=${style === 'print' ? 'smoothstep(.62,.58,length(v*vec2(2.2,.72)))*.55' : 'exp(-d*d*5.)*.72'}; gl_FragColor=vec4(0.004,0.004,0.012,a); }`,
      }),
    )
    under.renderOrder = 11
    this.rider.group.add(under)
    const ghost = new THREE.MeshLambertMaterial({ vertexColors: false, transparent: true, opacity: style === 'print' ? 0.82 : 0.5, color: style === 'night' ? C(0.25, 0.55, 0.9) : style === 'print' ? C(0, 0, 0) : C(1, 0.8, 0.55), emissive: style === 'night' ? C(0.12, 0.3, 0.55) : style === 'print' ? C(1, 0.9, 0.7) : C(0.3, 0.22, 0.14), depthWrite: false })
    for (const gap of [15]) {
      const g = new Rider(ghost, false)
      this.scene.add(g.group)
      this.ghosts.push({ rider: g, gap })
    }
    const ground = (x: number, z: number) => this.land.height(x, z, 4)
    const make = (o: THREE.MeshLambertMaterialParameters, kind: Kind, glow = 0) =>
      this.mat(glow && style === 'night' && o.map ? { ...o, emissiveMap: o.map, emissive: C(glow, glow, glow) } : o, {}, o.map ? 'board' : kind)
    for (const t of this.tops) this.marks.push(summit(path, t, ground, make))
    this.marks.push(finishLine(path, path.len - 45, ground, make))
    this.scene.add(...this.marks)
    this.paper = confetti(1300, this.style === 'print' ? this.mat({ side: THREE.DoubleSide }, {}, 'board') : new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    this.paper.visible = false
    this.marks[this.marks.length - 1].children[0].add(this.paper)
    this.rain = this.shower()
    this.mood('flat')
  }

  private shower(): THREE.LineSegments {
    const n = 2600,
      R = rng(3),
      P = new Float32Array(n * 6),
      E = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      const x = R() * 40,
        y = R() * 20,
        z = R() * 40
      P.set([x, y, z, x, y, z], i * 6)
      E.set([0, 1], i * 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(P, 3))
    g.setAttribute('e', new THREE.BufferAttribute(E, 1))
    const m = new THREE.LineSegments(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...this.U, wet: { value: 1 } },
        transparent: true,
        depthWrite: false,
        vertexShader: `attribute float e; uniform vec3 uSun; uniform float uTime; varying float vA; void main(){ vec3 fall=vec3(-2.2,-15.,1.); vec3 o=position+fall*uTime; vec3 b=vec3(40.,20.,40.); vec3 c=cameraPosition; vec3 p=mod(o-c,b)-b*.5+c+fall*e*.022; vA=(1.-e*.7)*(1.-.85*smoothstep(.8,.97,dot(normalize(p-c),uSun)))*smoothstep(22.,6.,length(p-c))*smoothstep(1.,3.,length(p-c)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
        fragmentShader: `varying float vA; uniform vec3 uGlow; void main(){ gl_FragColor=vec4(vec3(.75,.82,.9)+uGlow*.4,vA*.26); }`,
      }),
    )
    m.frustumCulled = false
    m.renderOrder = 13
    this.scene.add(m)
    return m
  }

  /** The light of one kind of place. */
  mood(spot: Spot, change: Partial<Mood> = {}) {
    const m: Mood = { ...(this.style === 'night' ? NIGHT : MOODS[spot]), ...change },
      U = this.U,
      h = this.here
    const el = (m.el * Math.PI) / 180,
      az = Math.atan2(h.dz, h.dx) + (m.az * Math.PI) / 180
    U.uSun.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el))
    U.uZenith.value.copy(m.zenith)
    U.uHorizon.value.copy(m.horizon)
    U.uGlow.value.copy(m.glow)
    U.uCloud.value.copy(m.cloud)
    U.uShade.value.copy(m.shade)
    U.uHaze.value = this.style === 'print' ? 5200 : m.haze
    U.uMist.value.copy(m.mist)
    U.uMistK.value.set(m.mistD, m.mistH, spot === 'summit' ? this.deckY : spot === 'climb' ? h.y - 26 : h.y - 2)
    this.sun.color.copy(m.sun)
    this.sun.intensity = m.sunI
    U.uSunG.value = m.sun.g * m.sunI
    this.hemi.color.copy(m.sky)
    this.hemi.groundColor.copy(m.ground)
    this.hemi.intensity = m.hemi
    U.uInk.value.forEach((c, i) => c.copy(INKS[spot][i]))
    this.line = spot === 'finish' ? 0 : RIDE_SIDE
    this.range.scale.y = spot === 'summit' && this.style === 'night' ? 0.45 : 1
    this.deck.visible = spot === 'summit' && this.style !== 'night'
    this.post.exposure = m.exposure
    this.post.bloom = this.style === 'night' ? 0.8 : 0.3
    this.post.shafts = this.style === 'gold' ? (spot === 'climb' ? 0.9 : 0.45) : 0
  }

  /** The next set of inks opens out from the sun. r: radians from it so far, or -1 for not yet. */
  flip(from: Spot, to: Spot, r: number) {
    this.U.uInk.value.forEach((c, i) => c.copy(INKS[from][i]))
    this.U.uInkB.value.forEach((c, i) => c.copy(INKS[to][i]))
    this.U.uFlip.value = r
  }

  /** One reading of the ride: where, how hard, in the color of its zone. The night look keeps it as light. */
  mark(s: number, watts: number, zone: THREE.Color) {
    this.U.uZone.value.copy(zone)
    const t = this.trail
    if (t.n && s - t.s[t.n - 1] < 1.5) return
    if (t.n >= 8190 || (t.n && s < t.s[t.n - 1])) t.n = 0
    t.s[t.n] = s
    t.w[t.n] = t.n ? lerp(t.w[t.n - 1], watts, 0.35) : watts
    t.c.set([zone.r, zone.g, zone.b], t.n * 3)
    t.n++
    t.dirty = true
  }

  /** The ride so far as a wall of light: its height is power, its color the zone. */
  private trailMesh(): THREE.Mesh {
    const n = 8192,
      g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 6), 3))
    g.setAttribute('k', new THREE.BufferAttribute(new Float32Array(n * 4), 2))
    const I = new Uint32Array(n * 6)
    for (let i = 0; i < n - 1; i++) I.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6)
    g.setIndex(new THREE.BufferAttribute(I, 1))
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.U,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec2 k; attribute vec3 color; varying vec2 vK; varying vec3 vC,vRel; void main(){ vK=k; vC=color; vec4 w=modelMatrix*vec4(position,1.); vRel=w.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying vec2 vK; varying vec3 vC,vRel; uniform float uTime; void main(){ float y=vK.x, H=vK.y; float d=length(vRel);
          float top=1.-smoothstep(0.,.05+d*.0022,(1.-y)*H);
          vec3 c=vC*(.16+.75*y*y)+mix(vC,vec3(1.),.3)*top*2.2;
          gl_FragColor=vec4(c*smoothstep(1.5,9.,d)*exp(-d/6000.),1.); }`,
      }),
    )
    m.frustumCulled = false
    m.visible = this.style === 'night'
    m.renderOrder = 12
    this.scene.add(m)
    return m
  }
  private updateTrail(s: number) {
    const t = this.trail
    if (!t.dirty || this.style !== 'night') return
    t.dirty = false
    const A = this.ribbon.geometry.attributes,
      q = newPoint()
    let k = 0
    const put = (at: number, w: number, i: number) => {
      this.path.at(at, q)
      const x = q.x - q.dz * RIDE_SIDE,
        z = q.z + q.dx * RIDE_SIDE,
        near = THREE.MathUtils.smoothstep(s - at, 0.6, 9),
        H = lerp(0.3, 0.2 + w * 0.0048, near),
        glow = THREE.MathUtils.smoothstep(s - at, 0.5, 4)
      ;(A.position.array as Float32Array).set([x, q.y + 0.03, z, x, q.y + H, z], k * 6)
      ;(A.color.array as Float32Array).set([0, 1, 2, 0, 1, 2].map((j) => t.c[i * 3 + j] * glow), k * 6)
      ;(A.k.array as Float32Array).set([0, H, 1, H], k * 4)
      k++
    }
    for (let i = 0; i < t.n; i++) if (t.s[i] < s - 0.9) put(t.s[i], t.w[i], i)
    if (t.n) put(s - 0.5, t.w[t.n - 1] * 0.6, t.n - 1)
    ;['position', 'color', 'k'].forEach((n) => ((A[n] as THREE.BufferAttribute).needsUpdate = true))
    this.ribbon.geometry.setDrawRange(0, Math.max(0, k - 1) * 6)
  }

  /** The top of the clouds, seen from above. */
  private clouds(): THREE.Mesh {
    const A = 200,
      R = 130,
      P: number[] = [],
      I: number[] = []
    for (let j = 0; j <= R; j++)
      for (let i = 0; i <= A; i++) {
        const a = (i / A) * Math.PI * 2,
          r = 30 + Math.pow(j / R, 2.6) * 9000
        P.push(Math.cos(a) * r, 0, Math.sin(a) * r)
      }
    for (let j = 0; j < R; j++)
      for (let i = 0; i < A; i++) {
        const a = j * (A + 1) + i
        I.push(a, a + 1, a + A + 1, a + 1, a + A + 2, a + A + 1)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    g.setIndex(I)
    const HF = this.style === 'print' ? `float puff(vec2 p){ p+=uTime*vec2(1.6,.7); float a=sqrt(abs(vn(p*vec2(.0030,.0048))*2.-1.)), b=sqrt(abs(vn(p*vec2(.0085,.012)+3.)*2.-1.)); return vn(p*.0011)*30.+a*34.+b*16.; }` : `float puff(vec2 p){ p+=uTime*vec2(1.6,.7); float a=1.-pow(1.-abs(vn(p*.0030)*2.-1.),2.), b=1.-pow(1.-abs(vn(p*.0082+3.)*2.-1.),2.), c=vn(p*.022+8.), e=vn(p*.06); return vn(p*.0011)*36.+a*30.+b*13.+c*7.+e*2.; }`
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: this.U,
        vertexShader: `uniform float uTime; varying vec3 vRel,vW; ${GLSL_NOISE} ${HF} void main(){ vec4 w=modelMatrix*vec4(position,1.); w.y+=puff(w.xz)-34.; vW=w.xyz; vRel=w.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying vec3 vRel,vW; uniform float uTime; uniform vec3 uCloud,uShade; ${GLSL_SKY} ${GLSL_NOISE} ${HF} ${lookGlsl(this.style)}
          void main(){ float e=2.+length(vRel)*.004; float h=puff(vW.xz); vec3 n=normalize(vec3(h-puff(vW.xz+vec2(e,0.)),e,h-puff(vW.xz+vec2(0.,e)))); vec3 v=normalize(vRel);
          float l=max(dot(n,uSun)*.8+.2,0.); 
          ${
            this.style === 'print'
              ? `flipAt(vRel); float g=speck(); float hh=smoothstep(8.,62.,h); float k=smoothstep(.40,.43,dot(n,uSun)+hh*.35+g*.09); vec3 L=INK(8), S=mix(INK(6),INK(5),.25); vec3 c=mix(S,L,k); c=mix(mix(INK(4),INK(3),.35),c,smoothstep(.2,.24,hh+g*.05+dot(n,uSun)*.3)); float d=length(vRel); float q=floor((1.-exp(-d/3800.))*5.+g*.5)/5.; gl_FragColor=vec4(mix(c,INK(6),clamp(q,0.,1.)*.9),1.);`
              : `vec3 c=mix(uShade*.62,vec3(1.,.62,.4)*1.25,pow(l,.8))*(.7+.3*smoothstep(5.,60.,h)); c+=uGlow*pow(max(dot(v,uSun),0.),6.)*.42*(.4+l); gl_FragColor=vec4(haze(c,vec3(vRel.x*2.4,vRel.y,vRel.z*2.4)),1.);`
          } }`,
      }),
    )
    m.frustumCulled = false
    this.scene.add(m)
    return m
  }

  /** Lambert material with this world's haze, plus optional shader edits. */
  private mat(
    opts: THREE.MeshLambertMaterialParameters,
    { vPars = '', vert = '', fPars = '', color = '', emit = '' }: Edits = {},
    kind: Kind = 'thing',
  ) {
    const look = this.style,
      flat = look !== 'gold'
    if (flat) emit = ''
    if (flat && kind === 'land') color = ''
    const m = new THREE.MeshLambertMaterial(opts),
      U = this.U
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U)
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vRel; varying vec3 vW; varying float gTip; varying float gPick; uniform float uTime;\n${vPars}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\ngTip=position.y; gPick=0.;\n#ifdef USE_INSTANCING\n gPick=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);\n#endif\n${vert}`)
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>\nvRel=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz; vW=vRel+cameraPosition;`,
        )
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vRel; varying vec3 vW; varying float gTip; varying float gPick; uniform float uTime;\n${GLSL_SKY}\n${GLSL_NOISE}\n${lookGlsl(look)}\n${fPars}`,
        )
        .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
        .replace('#include <opaque_fragment>', `${emit}
          { vec3 D=diffuseColor.rgb, L=vec3(0.), S=vec3(0.); float up=(vec4(normal,0.)*viewMatrix).y;
            float vRelK=1.; float lit=reflectedLight.directDiffuse.g*3.14159/max(diffuseColor.g*uSunG,1e-4);
            ${look === 'print' ? 'flipAt(vRel);' : ''} ${inkOf(look, kind)}
            ${look === 'gold' ? 'outgoingLight=haze(outgoingLight,vRel);' : ''}
            outgoingLight=finish(outgoingLight,L,S,lit,up,vRel*vRelK,vW);
            ${look === 'night' ? 'outgoingLight=haze(outgoingLight+totalEmissiveRadiance,vRel);' : ''} }
          #include <opaque_fragment>`)
    }
    m.customProgramCacheKey = () => look + kind + vert + color + emit + vPars
    return m
  }

  private materials(): Materials {
    const wind = (k: string) =>
      `{ vec4 w0=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.); float g=sin(uTime*1.7+w0.x*.11+w0.z*.07)+.5*sin(uTime*3.9+w0.x*.5+w0.z*.3); transformed.xz+=vec2(.8,.6)*g*${k}*position.y*position.y; }`
    // Light passing through leaves when looking toward the sun.
    const back = (k: string) =>
      `{ vec3 v=normalize(vRel); outgoingLight+=diffuseColor.rgb*uGlow*pow(max(dot(v,uSun),0.),3.)*${k}; }`
    const land = this.mat(
      { vertexColors: true },
      {
        color: `{ float d=length(vRel); float a=vn(vW.xz*.9), b=vn(vW.xz*.17), c=vn(vW.xz*vec2(5.,5.)); float k=1.-smoothstep(60.,420.,d); diffuseColor.rgb*=1.+((a-.5)*.42+(c-.5)*.4)*k+(b-.5)*.36; }`,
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
        float x=vR.x, ax=abs(x), y=vR.y, fw=fwidth(x)*.75+.004, dist=length(vRel), near=1.-smoothstep(15.,90.,dist);
        float g=vn(vec2(x*22.,y*22.)), g2=vn(vec2(x*70.,y*70.)), big=vn(vec2(x*.7,y*.045)), patchy=vn(vec2(x*.25+9.,y*.02));
        vec3 c=vec3(.082,.08,.079)*(.9+.24*big)*(1.+((g-.5)*.32+(g2-.5)*.5)*near);
        c*=1.+.17*(exp(-pow((ax-1.75)*1.9,2.)));                       // lanes polished by tires
        c*=mix(1.,.8,smoothstep(.62,.7,patchy)*.6);
        float wear=.72+.28*vn(vec2(x*9.,y*2.3));
        float edge=smoothstep(fw,0.,abs(ax-3.28)-.055)*wear;
        float dash=smoothstep(.0,.08,fract(y/12.)-.0)*step(fract(y/12.),.3);
        float mid=smoothstep(fw,0.,abs(x)-.06)*dash*wear;
        c=mix(c,vec3(.62,.61,.57),edge*.9); c=mix(c,vec3(.62,.4,.05),mid*.95);
        float rag=3.72+.16*vn(vec2(y*1.7,sign(x)*4.))+.05*g;
        vec3 gravel=vec3(.27,.235,.18)*(.72+.6*g*near+.28*(1.-near));
        c=mix(c,gravel,smoothstep(rag-.04,rag+.05,ax));
        diffuseColor.rgb=c; }`,
        emit: `{ vec3 v=normalize(vRel); float f=pow(1.-max(-v.y,0.),7.)*step(abs(vR.x),3.7); float wetp=uWet*smoothstep(.25,.6,vn(vW.xz*vec2(.35,.35))); outgoingLight*=1.-.35*uWet; outgoingLight+=skyBase(normalize(vec3(v.x,abs(v.y)+.05,v.z)))*(f*.2+uWet*(.12+.5*wetp)*pow(1.-max(-v.y,0.),4.)); }`,
      },
      'road',
    )
    const grass = this.mat({ vertexColors: true, side: THREE.DoubleSide }, { vert: wind('.16'), emit: back('.75') }, 'grass')
    const flower = this.mat({ vertexColors: true, side: THREE.DoubleSide }, { vert: wind('.12'), emit: back('.3') }, 'flower')
    const spruceMat = this.mat({ vertexColors: true, side: THREE.DoubleSide }, { vert: wind('.004'), emit: back('.45') }, 'spruce')
    const aspenMat = this.mat({ vertexColors: true, side: THREE.DoubleSide }, { vert: wind('.007'), emit: back('.8') }, 'aspen')
    const plain = this.mat({ vertexColors: true }, {}, 'wood')
    const thing = this.mat({ vertexColors: true }, {}, 'thing')
    const people = this.mat({ vertexColors: true }, {}, 'people')
    const wood = this.mat({ color: C(0.159, 0.122, 0.084) }, {}, 'wood')
    const wire = new THREE.LineBasicMaterial({ color: C(0.025, 0.023, 0.021), transparent: true, opacity: 0.55 })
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
          ${this.style === 'gold' ? '' : '/*'}
          c+=uGlow*(smoothstep(.9997,.9999,m)*22.+pow(m,1400.)*7.+pow(m,220.)*1.1);
          if(d.y>.012){
            vec2 p=d.xz/(d.y+.09); float t=uTime*.004;
            float n=fb(p*.85+vec2(t,t*.4)), k=smoothstep(.54,.76,n), lit=smoothstep(.0,.2,n-fb(p*.85+vec2(t,t*.4)+uSun.xz*.16)+.07);
            vec3 cl=mix(uShade,uCloud,lit)+uGlow*pow(m,8.)*.5;
            float wisp=smoothstep(.45,.9,fb(vec2(p.x*.35+4.,p.y*1.5+t)))*.28;
            c=mix(c,cl,max(k*.86,wisp)*smoothstep(.012,.17,d.y));
          }
          ${this.style === 'gold' ? '' : '*/' + SKY[this.style]}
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
    const A = 720,
      R = 60,
      P: number[] = [],
      Cc: number[] = [],
      I: number[] = [],
      hs: number[] = []
    for (let j = 0; j <= R; j++)
      for (let i = 0; i <= A; i++) {
        const a = ((i % A) / A) * Math.PI * 2,
          r = 5600 + (j / R) ** 1.25 * 10500,
          x = Math.cos(a) * r,
          z = Math.sin(a) * r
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
    const range = new THREE.Mesh(g, this.mat({ vertexColors: true }, { color: this.style === 'gold' ? 'diffuseColor.rgb*=.86+.28*vn(vRel.xz*.006);' : '' }, 'range'))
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
            this.style === 'print'
              ? `flipAt(vRel); float gs=speck(); vec3 rv=normalize(vec3(v.x,-v.y,v.z)); c=mix(skyInk(rv),INK(7),.35); float st=vn(vec2(vP.x*.05,vP.y*.9)+uTime*.1); c=mix(c,INK(6),smoothstep(.66,.68,st+gs*.05)); float az=abs(sunAz(v)); c=mix(c,INK(8),smoothstep(.02,.0,az-.11*smoothstep(.45,.75,vn(vec2(vP.x*.3+9.,vP.y*.8)))+gs*.01)); gl_FragColor=vec4(c,1.);`
              : this.style === 'night'
                ? `c=vec3(.003,.007,.016)+skyBase(r)*.5; vec3 w=vec3(vP.x,uRider.y,vP.y); c=finish(c,vec3(0.,0.,.25+.6*h),c,0.,1.,vRel,w); gl_FragColor=vec4(haze(c,vRel),1.);`
                : `gl_FragColor=vec4(finish(haze(c,vRel),c,c,1.,1.,vRel,vRel+cameraPosition),1.);`
          }
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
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
      spruceFar: inst(spruce(6, 5, 5), this.mats.spruce, 16000, false),
      aspenNear: inst(aspen(620, 0.033, 7), this.mats.aspen, 700),
      aspenFar: inst(aspen(70, 0.1, 8), this.mats.aspen, 4000, false),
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
    for (let b = 0; b < w; b++)
      for (let a = 0; a < w; a++) {
        const q = (b + 1) * W + a + 1,
          h = H[q],
          gx = (H[q + 1] - H[q - 1]) / (2 * res),
          gz = (H[q + W] - H[q - W]) / (2 * res),
          l = Math.hypot(gx, 1, gz)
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
    return mesh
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
        const f = land.forest(x, z),
          lone = pick < 0.012
        if (pick > f * 0.62 * ss(14, 60, land.near(x, z).d === 1e9 ? 99 : land.near(x, z).d) && !lone && pick < 0.985) continue
        const near = land.near(x, z).d
        if (near < (lone ? 34 : 19)) continue
        const h = land.height(x, z, 4)
        if (land.wet(x, z, h)) continue
        if (pick >= 0.985) {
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
      for (let i = ci - R; i <= ci + R; i++)
        for (let j = cj - R; j <= cj + R; j++) {
          const d = Math.hypot((i + 0.5) * CHUNK - x, (j + 0.5) * CHUNK - z)
          if (d > RANGE) continue
          const res = d < 230 ? 4 : d < 520 ? 8 : 16,
            k = `${i},${j}`,
            h = this.chunks.get(k)
          if (!h || h.res !== res) this.queue.push({ i, j, res, d, k })
        }
      this.queue.sort((a, b) => b.d - a.d)
      for (const [k, c] of this.chunks)
        if (Math.hypot((c.i + 0.5) * CHUNK - x, (c.j + 0.5) * CHUNK - z) > RANGE + 200) {
          this.scene.remove(c.mesh)
          c.mesh.geometry.dispose()
          this.chunks.delete(k)
        }
    }
    let did = false
    while (this.queue.length && performance.now() - t0 < budget) {
      const q = this.queue.pop() as ChunkJob,
        old = this.chunks.get(q.k),
        mesh = this.buildChunk(q.i, q.j, q.res)
      if (old) {
        this.scene.remove(old.mesh)
        old.mesh.geometry.dispose()
      }
      this.scene.add(mesh)
      this.chunks.set(q.k, { i: q.i, j: q.j, res: q.res, mesh, trees: old?.trees ?? this.chunkTrees(q.i, q.j) })
      did = true
    }
    if (did) this.treesDirty = true
    return this.queue.length
  }

  private placeTrees() {
    const { x, z } = this.cam
    if (!this.treesDirty && Math.hypot(x - this.treesAt.x, z - this.treesAt.z) < 24) return
    this.treesDirty = false
    this.treesAt = { x, z }
    const T = this.trees,
      n: Record<TreeSet, number> = { spruceNear: 0, spruceFar: 0, aspenNear: 0, aspenFar: 0, rock: 0 },
      nearD = 115 * this.quality
    for (const c of this.chunks.values())
      for (const t of c.trees) {
        const d = Math.hypot(t.x - x, t.z - z),
          ahead = (t.x - x) * this.here.dx + (t.z - z) * this.here.dz
        if ((t.k === 'rock' && d > 260) || (d > 90 && ahead < d * 0.25)) continue
        const k: TreeSet = t.k === 'rock' ? 'rock' : `${t.k}${d < nearD ? 'Near' : 'Far'}`,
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
      T[k].instanceMatrix.needsUpdate = true
      if (T[k].instanceColor) T[k].instanceColor.needsUpdate = true
    }
  }

  /** 40 m of road, its fence and its power line. */
  private buildSeg(k: number) {
    const g = new THREE.Group(),
      path = this.path,
      s0 = k * SEG,
      o = path.at(s0),
      P: number[] = [],
      N: number[] = [],
      UV: number[] = [],
      I: number[] = [],
      cols = [-5.6, -4.5, -3.7, -1.8, 0, 1.8, 3.7, 4.5, 5.6],
      drop = [-0.75, -0.13, -0.03, 0.03, 0.06, 0.03, -0.03, -0.13, -0.75],
      rows = 10,
      q = newPoint()
    for (let r = 0; r <= rows; r++) {
      const s = Math.min(s0 + (r * SEG) / rows, path.loop ? 1e12 : path.len - 0.01)
      path.at(s, q)
      cols.forEach((c, i) => {
        P.push(q.x - q.dz * c - o.x, q.y + drop[i] - o.y, q.z + q.dx * c - o.z)
        N.push(0, 1, 0)
        UV.push(c, (s0 % 1200) + (r * SEG) / rows)
      })
    }
    const w = cols.length
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < w - 1; i++) {
        const a = r * w + i
        I.push(a, a + 1, a + w, a + 1, a + w + 1, a + w)
      }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
    geo.setAttribute('road', new THREE.Float32BufferAttribute(UV, 2))
    geo.setIndex(I)
    const road = new THREE.Mesh(geo, this.mats.road)
    road.receiveShadow = true
    g.add(road)

    const spot = (s: number, off: number) => {
      path.at(s, q)
      const x = q.x - q.dz * off,
        z = q.z + q.dx * off
      return new THREE.Vector3(x - o.x, this.land.height(x, z, 4) - o.y, z - o.z)
    }
    const fence = (off: number, on: boolean) => {
      if (!on) return
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 10; i++) pts.push(spot(s0 + i * 4, off))
      const posts = new THREE.InstancedMesh(this.gPost, this.mats.wood, 10)
      const turn = new THREE.Quaternion()
      posts.castShadow = true
      for (let i = 0; i < 10; i++)
        posts.setMatrixAt(
          i,
          this.M.compose(
            this.V.copy(pts[i]).setY(pts[i].y + 0.55),
            turn.setFromEuler(new THREE.Euler(noise(s0 + i, 1) * 0.07, 0, noise(s0 + i, 5) * 0.07)),
            this.S.set(1, 1, 1),
          ),
        )
      g.add(posts)
      const L: number[] = []
      for (const h of [0.45, 0.8, 1.15])
        for (let i = 0; i < 10; i++) L.push(pts[i].x, pts[i].y + h, pts[i].z, pts[i + 1].x, pts[i + 1].y + h, pts[i + 1].z)
      g.add(
        new THREE.LineSegments(
          new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(L, 3)),
          this.mats.wire,
        ),
      )
    }
    fence(9.2, noise(s0 / 420, 2) > -0.1)
    fence(-9.2, noise(s0 / 420, 60) > 0.15)
    if (noise(s0 / 900, 33) > -0.25) {
      const a = spot(s0, -13),
        b = spot(s0 + SEG, -13),
        H = 8.6,
        pole = new THREE.Mesh(this.gPole, this.mats.wood),
        arm = new THREE.Mesh(this.gArm, this.mats.wood)
      path.at(s0, q)
      pole.position.set(a.x, a.y + 4.4, a.z)
      arm.position.set(a.x, a.y + H - 0.2, a.z)
      arm.rotation.y = -Math.atan2(q.dx, -q.dz)
      pole.castShadow = arm.castShadow = true
      g.add(pole, arm)
      const L: number[] = [],
        e = newPoint()
      path.at(s0 + SEG, e)
      for (const w of [-0.95, 0, 0.95])
        for (let i = 0; i < 8; i++)
          for (const t of [i / 8, (i + 1) / 8])
            L.push(
              lerp(a.x - q.dz * w, b.x - e.dz * w, t),
              lerp(a.y, b.y, t) + H - 0.1 - 3 * t * (1 - t),
              lerp(a.z + q.dx * w, b.z + e.dx * w, t),
            )
      g.add(
        new THREE.LineSegments(
          new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(L, 3)),
          this.mats.wire,
        ),
      )
    }
    const mile = Math.ceil(s0 / 1609.344)
    if (mile > 0 && mile * 1609.344 < s0 + SEG && mile * 1609.344 < path.len)
      g.add(this.sign(mile, spot(mile * 1609.344, 5.6), path.at(mile * 1609.344)))
    g.position.set(o.x, o.y, o.z)
    return g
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
      b = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.9), this.mat({ map: t, side: THREE.DoubleSide }))
    post.position.y = 0.9
    b.position.set(0, 1.85, 0)
    g.add(post, b)
    b.position.z = 0.05
    g.position.copy(at)
    g.rotation.y = Math.atan2(-q.dx, -q.dz)
    post.castShadow = b.castShadow = true
    return g
  }

  /** Grass and flowers on both sides of 10 m of road. */
  private buildGrass(k: number) {
    const R = rng(k * 31337 + 5),
      path = this.path,
      land = this.land,
      s0 = k * GRASS_SEG,
      n = 2300,
      q = newPoint(),
      c: Rgb = [0, 0, 0],
      g = new THREE.Group()
    const m = new THREE.InstancedMesh(this.gTuft, this.mats.grass, n),
      f = new THREE.InstancedMesh(this.gFlower, this.mats.flower, 45),
      o = path.at(s0)
    m.receiveShadow = f.receiveShadow = true
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)
    f.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(135), 3)
    let a = 0,
      b = 0
    const petals = [
      [0.28, 0.14, 0.62],
      [0.85, 0.6, 0.06],
      [0.8, 0.78, 0.7],
      [0.75, 0.16, 0.1],
    ]
    for (let i = 0; i < n; i++) {
      const side = R() < 0.5 ? -1 : 1,
        off = 4.25 + 30 * Math.pow(R(), 2),
        s = s0 + R() * GRASS_SEG,
        r1 = R(),
        r2 = R(),
        r3 = R()
      path.at(s, q)
      const x = q.x - q.dz * off * side,
        z = q.z + q.dx * off * side
      if (off > 12 && land.near(x, z).d < 4.3) continue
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
        this.S.set(0.5 + tall * 0.95, tall, 0.5 + tall * 0.95),
      )
      this.M.toArray(m.instanceMatrix.array, a * 16)
      m.instanceColor.array.set([c[0] * v * 1.12, c[1] * v * 1.12, c[2] * v], a * 3)
      a++
      const patch = noise(x / 16 + 50, z / 16)
      if (b < 45 && patch > 0.22 && r2 > 0.72 && off > 5.2 && off < 22) {
        this.S.set(0.7, tall * 1.35 + 0.1, 0.7)
        this.M.compose(this.V, this.Q, this.S).toArray(f.instanceMatrix.array, b * 16)
        f.instanceColor.array.set(petals[Math.floor(clamp(noise(x / 45, z / 45 + 9) * 2 + 2, 0, 3.99))], b * 3)
        b++
      }
    }
    m.count = m.userData.n = a
    f.count = b
    g.add(m, f)
    g.position.set(o.x, o.y, o.z)
    m.computeBoundingSphere()
    f.computeBoundingSphere()
    return g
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

  /** Keeps a sliding window of road and grass around the rider. */
  private slide(
    map: Map<number, THREE.Group>,
    size: number,
    back: number,
    ahead: number,
    build: (k: number) => THREE.Group,
    limit: number,
  ) {
    const k0 = Math.floor((this.s - back) / size),
      k1 = Math.floor((this.s + ahead) / size),
      max = Math.floor(this.path.len / size)
    let left = 0,
      made = 0
    const want = new Set<number>(),
      now = Math.floor(this.s / size)
    for (let k = k0; k <= k1; k++) if (this.path.loop || (k >= 0 && k <= max)) want.add(k)
    for (const [k, o] of map)
      if (!want.has(k)) {
        this.scene.remove(o)
        o.traverse((m) => this.release(m))
        map.delete(k)
      }
    for (const k of [...want].sort((a, b) => Math.abs(a - now) - Math.abs(b - now)))
      if (!map.has(k)) {
        if (made < limit) {
          const o = build.call(this, k)
          this.scene.add(o)
          map.set(k, o)
          made++
        } else left++
      }
    return left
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

  private updateFar(budget: number) {
    const W = FAR_N + 1
    const st = FAR_STEP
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
        // Under the detailed land it sits lower, so it never pokes through.
        S.position.setXYZ(q, x - cx, h - (Math.hypot(x - cx, z - cz) < 1080 ? 34 : 0), z - cz)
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
    this.farRow = -1
    return 0
  }

  /**
   * Everything near the rider, all at once. Used on load and after a jump. It yields, so the page stays alive and
   * trainer readings are still handled. `onProgress` returns false to call it off; then this returns false too.
   */
  async fill(s: number, onProgress: (share: number) => boolean): Promise<boolean> {
    this.moveTo(s, 0, 0, true)
    let total = 0
    for (;;) {
      const a = this.updateChunks(24),
        b = this.slide(this.segs, SEG, 120, 1000, this.buildSeg, 3),
        c = this.slide(this.grass, GRASS_SEG, 20, 150, this.buildGrass, 1),
        d = this.updateFar(14) * 30,
        left = a + b + c * 3 + d
      total = Math.max(total, left)
      if (!onProgress(1 - left / Math.max(1, total))) return false
      if (!left) break
      await new Promise((r) => setTimeout(r))
    }
    this.placeTrees()
    this.range.position.y = this.cam.y
    return true
  }

  private moveTo(s: number, v: number, dt: number, snap = false, sway = 0) {
    this.s = s
    const P = this.path.at(s, this.here),
      side = 1.75
    const a = this.path.at(s + 16, this.ahead),
      b = this.path.at(s + 34, this.further),
      up = 1.72
    void a
    void b
    void up
    const x = P.x - P.dz * this.line,
      z = P.z + P.dx * this.line,
      k = snap ? 1 : 1 - Math.exp(-dt * 2.5)
    void side
    this.cam.x = x
    this.cam.z = z
    this.cam.y = P.y
    const S = this.shot,
      q = this.spare
    // The camera rides the same road, so it follows bends and hills instead of cutting across them.
    const place = (along: number, right: number, high: number, out: THREE.Vector3) => {
      const near = clamp(along, -40, 60)
      this.path.at(s + near, q)
      const r = this.line + right,
        far = along - near
      return out.set(q.x - q.dz * r + q.dx * far, q.y + high, q.z + q.dx * r + q.dz * far)
    }
    const eye = place(-S.back, S.side, S.up, this.V)
    eye.y = Math.max(eye.y, this.land.height(eye.x, eye.z, 4) + 0.7)
    const to = place(S.ahead, S.aside, S.over, this.S)
    // Half level: a climb stands up in front of the rider, and a descent drops away.
    if (S.back > 0) to.y = lerp(P.y + S.over, to.y, 0.35)
    if (snap) this.look.copy(to).sub(eye)
    else this.look.lerp(to.sub(eye), k)
    const turn = P.dx * a.dz - P.dz * a.dx
    this.lean = snap ? 0 : lerp(this.lean, clamp(turn * v * 0.06, -0.3, 0.3), 1 - Math.exp(-dt * 2))
    this.camera.position.copy(eye)
    this.camera.position.y += Math.abs(sway) * 0.004
    this.camera.up.set(-P.dz * this.lean * 0.2, 1, P.dx * this.lean * 0.2)
    this.camera.lookAt(eye.x + this.look.x, eye.y + this.look.y, eye.z + this.look.z)
    if (this.camera.fov !== S.fov) {
      this.camera.fov = S.fov
      this.camera.updateProjectionMatrix()
    }
    this.seat(this.rider, s, this.lean)
  }

  private readonly spare = newPoint()
  /** Puts a rider on the road at s, tipped with the hill and leaned into the bend. */
  private seat(r: Rider, s: number, lean: number) {
    const q = this.path.at(s, this.spare),
      pitch = Math.atan((this.path.ele(s + 1) - this.path.ele(s - 1)) / 2)
    r.group.position.set(q.x - q.dz * this.line, q.y + 0.05, q.z + q.dx * this.line)
    r.group.rotation.set(pitch, Math.atan2(-q.dx, -q.dz), -lean, 'YXZ')
  }

  /** One picture. s: meters along the road, v: m/s, dt and time: seconds, sway: -1 to 1, the bike's rock with the pedals. */
  frame(s: number, v: number, dt: number, time: number, sway: number, phase = 0) {
    this.moveTo(s, v, dt, false, sway)
    const U = this.U,
      h = this.here
    U.uTime.value = time
    U.uRider.value.set(this.cam.x, this.cam.y + 0.7, this.cam.z)
    U.uAhead.value.set(h.dx, (this.path.ele(s + 5) - this.path.ele(s)) / 5, h.dz).normalize()
    this.rider.pose(phase, s, Math.min(1, Math.abs(v) / 4))
    for (const g of this.ghosts) {
      this.seat(g.rider, s + g.gap, 0)
      g.rider.pose(phase * 0.94 + 1, s, 1)
    }
    this.rain.visible = this.wet > 0
    U.uWet.value = this.wet
    this.pulse(phase, dt)
    this.updateTrail(s)
    this.deck.position.set(this.cam.x, this.deckY, this.cam.z)
    for (const m of this.marks) m.visible = m.children[0].position.distanceTo(this.camera.position) < 2500
    this.paper.visible = this.party >= 0
    if (this.party >= 0) this.paper.fly?.(this.party)
    this.slide(this.segs, SEG, 120, 1000, this.buildSeg, 1)
    this.slide(this.grass, GRASS_SEG, 20, 150, this.buildGrass, 1)
    this.updateChunks(3)
    this.updateFar(1.5)
    this.placeTrees()
    for (const [k, g] of this.grass) {
      const m = g.children[0] as THREE.InstancedMesh,
        d = Math.abs((k + 0.5) * GRASS_SEG - s)
      m.count = Math.floor(m.userData.n * this.quality * clamp(1.15 - d / 75, 0.1, 1))
    }
    const c = this.camera.position,
      e = this.here,
      dir = this.U.uSun.value,
      tx = c.x + e.dx * 60,
      tz = c.z + e.dz * 60,
      q = (170 / 2048) * 8
    this.sun.target.position.set(Math.round(tx / q) * q, this.cam.y, Math.round(tz / q) * q)
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 420)
    this.range.position.set(c.x, lerp(this.range.position.y, this.cam.y, 0.002), c.z)
    const sp = this.V.copy(dir).multiplyScalar(5000).add(c).project(this.camera)
    this.post.sun.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, sp.z)
    const on = sp.z < 1 && Math.abs(sp.x) < 1.5
    const keep = this.post.shafts
    if (!on) this.post.shafts = 0
    this.post.render(this.scene, this.camera, time)
    this.post.shafts = keep
  }

  /** Each pedal stroke sends a wave of light over the land. */
  private pulse(phase: number, dt: number) {
    const n = Math.floor(phase / Math.PI)
    if (n !== this.lastBeat) {
      this.lastBeat = n
      this.beats[this.beat++ % PULSES] = { r: 0, a: 1 }
    }
    this.beats.forEach((b, i) => {
      b.r += dt * (26 + b.r * 0.9)
      if (b.r > 2600) b.a = 0
      this.U.uPulse.value[i].set(b.r, b.a)
    })
  }
  /** Set the waves by hand, for a still. */
  still(radii: number[]) {
    this.beats.forEach((b, i) => {
      b.r = radii[i] ?? 0
      b.a = radii[i] ? 1 : 0
    })
  }

  resize(w: number, h: number, ratio: number) {
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    this.post.resize(Math.round(w * ratio), Math.round(h * ratio))
    this.U.uPix.value = Math.max(1, ratio)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /** Gives the graphics card everything back. The world cannot be used after this. */
  dispose() {
    this.scene.traverse((o) => this.release(o))
    this.shared.forEach((g) => g.dispose())
    this.sun.shadow.dispose()
    Object.values(this.mats).forEach((m: THREE.Material) => m.dispose())
    this.post.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
