/**
 * The rider's own past rides, riding along: one see-through rider each, in one color, exactly where that ride was at
 * this moment of it. They never touch the ride: they are drawn from its saved samples and nothing else.
 */
import * as THREE from 'three'
import type { Daylight } from '../lib/daylight'
import { Glass } from './figure/glass'
import type { Shapes } from './figure/load'
import { GLSL_NOISE, GLSL_SKY } from './glsl'
import { lookGlsl } from './looks'
import { clamp } from './noise'
import { newPoint, type Road } from './path'
import { Rider } from './rider'

type U = Record<string, THREE.IUniform>

export interface GhostLook {
  /** What the tag says: the day, and one short fact. */
  name: string
  fact: string
  color: THREE.Color
}

/** Meters right of the middle of the road, one lane each. The rider is at 1.35, so nobody rides through anybody. */
const LANES = [-0.35, -1.5, 2.75]
/** Further than this from the rider they are not drawn, meters. */
const SEEN_M = 700
/** A tag's size on screen, as a share of its distance, and its shape. */
const TAG = 0.04
const TAG_WIDE = 2.9
/** The streak behind a ghost: points, and its length at full speed, meters. */
const STREAK = 20
const STREAK_M = 22

class Ghost {
  readonly group = new THREE.Group()
  private readonly rider: Glass | Rider
  /** Its shape in depth only. Skipped far away, where nobody can see through a leg. */
  private readonly under: THREE.Mesh[] = []
  private readonly streak: THREE.Mesh
  readonly tag: THREE.Mesh
  /** How far the tag is lifted off its rider, in tag heights, to stay clear of a nearer one. */
  lift = 0
  private readonly own: { uColor: { value: THREE.Color }; uShow: { value: number }; uFlash: { value: number }; uLift: { value: number } }
  private s: number | null = null
  private v = 0
  private phase: number
  private side = 0
  private readonly q = newPoint()

  constructor(
    uniforms: U,
    style: Daylight,
    private readonly path: Road,
    private readonly lane: number,
    look: GhostLook,
    order: number,
    shapes: Shapes | null,
  ) {
    this.phase = order * 1.7
    this.own = { uColor: { value: look.color }, uShow: { value: 0 }, uFlash: { value: 0 }, uLift: { value: 0 } }
    const all = { ...uniforms, ...this.own }
    const night = style === 'night'
    const vertex = `varying vec3 vN,vRel; varying float vH;
      #include <skinning_pars_vertex>
      void main(){
      #include <beginnormal_vertex>
      #include <begin_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <skinning_vertex>
      vec4 w=modelMatrix*vec4(transformed,1.); vRel=w.xyz-cameraPosition; vN=normalize(mat3(modelMatrix)*objectNormal); gl_Position=projectionMatrix*viewMatrix*w; vH=gl_Position.y/gl_Position.w; }`
    const glass = new THREE.ShaderMaterial({
      uniforms: all,
      transparent: true,
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
      vertexShader: vertex,
      // Low on the screen are the numbers, so it thins out there.
      fragmentShader: `varying vec3 vN,vRel; varying float vH; uniform vec3 uColor; uniform float uShow,uFlash; ${GLSL_SKY} ${GLSL_NOISE} ${lookGlsl(style)}
        void main(){ float d=length(vRel); vec3 v=vRel/d, n=normalize(vN); float rim=pow(1.-abs(dot(n,v)),1.7), up=n.y*.5+.5;
          vec3 ink=${night ? 'uColor' : 'pow(uColor,vec3(1.9))*1.25'}; vec3 c=ink*${night ? '(.10+.16*up+1.5*rim)' : '(.5+.5*up+.7*rim)'}*(1.+uFlash*1.4);
          ${night ? '' : 'c+=uGlow*.25*pow(max(dot(v,uSun),0.),3.)*(.3+rim);'}
          c=fogged(haze(c,vRel),v,d);
          gl_FragColor=vec4(c,(${night ? '.42+.55*rim' : '.46+.5*rim'}+uFlash*.3)*uShow*smoothstep(2.,5.,d)*mix(.12,1.,smoothstep(-.6,-.2,vH))); }`,
    })
    // First its shape in depth only, then its color: without that the far leg shows through the near one.
    const shape = new THREE.ShaderMaterial({
      uniforms: all,
      transparent: true,
      colorWrite: false,
      vertexShader: vertex,
      fragmentShader: 'varying vec3 vRel; uniform float uShow; void main(){ if(uShow<.05||length(vRel)<2.) discard; gl_FragColor=vec4(0.); }',
    })
    this.rider = shapes ? new Glass(shapes, glass) : new Rider(glass, false, 1.8)
    const meshes: THREE.Mesh[] = []
    this.rider.group.traverse((o) => o instanceof THREE.Mesh && meshes.push(o))
    for (const m of meshes) {
      m.renderOrder = 15 + order * 2
      const under = m instanceof THREE.SkinnedMesh ? new THREE.SkinnedMesh(m.geometry, shape) : new THREE.Mesh(m.geometry, shape)
      if (m instanceof THREE.SkinnedMesh && under instanceof THREE.SkinnedMesh) under.bind(m.skeleton, m.bindMatrix)
      under.renderOrder = 14 + order * 2
      under.frustumCulled = false
      m.add(under)
      this.under.push(under)
    }

    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAK * 6), 3).setUsage(THREE.DynamicDrawUsage))
    const k = new Float32Array(STREAK * 4)
    const I: number[] = []
    for (let i = 0; i < STREAK; i++) {
      k.set([i / (STREAK - 1), 0, i / (STREAK - 1), 1], i * 4)
      if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
    }
    g.setAttribute('k', new THREE.BufferAttribute(k, 2))
    g.setIndex(I)
    this.streak = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: all,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: night ? THREE.AdditiveBlending : THREE.NormalBlending,
        vertexShader: 'attribute vec2 k; varying vec2 vK; varying float vD; void main(){ vK=k; vec4 w=modelMatrix*vec4(position,1.); vD=length(w.xyz-cameraPosition); gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: `varying vec2 vK; varying float vD; uniform vec3 uColor; uniform float uShow; void main(){ float a=(1.-vK.x)*(1.-vK.x)*(.25+.75*pow(vK.y,3.))*smoothstep(0.,.06,vK.x); gl_FragColor=vec4(uColor*${night ? '.9' : '1.1'},a*${night ? '.55' : '.42'}*uShow*smoothstep(4.,14.,vD)); }`,
      }),
    )
    this.streak.frustumCulled = false
    this.streak.renderOrder = 13

    this.tag = new THREE.Mesh(
      new THREE.PlaneGeometry(TAG_WIDE, 1),
      new THREE.ShaderMaterial({
        uniforms: { ...all, uTag: { value: tagPicture(look) } },
        transparent: true,
        depthWrite: false,
        // It faces the camera, and far away it stops getting smaller, so a day can be read down the road.
        vertexShader: `varying vec2 vUv; varying float vD; uniform float uLift; void main(){ vUv=uv; vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.); vD=length(c.xyz); float k=max(.34,vD*${TAG}); c.xy+=(position.xy+vec2(0.,.5+uLift))*k; gl_Position=projectionMatrix*c; }`,
        fragmentShader: 'varying vec2 vUv; varying float vD; uniform sampler2D uTag; uniform float uShow; void main(){ vec4 t=texture2D(uTag,vUv); gl_FragColor=vec4(t.rgb,t.a*uShow*smoothstep(2.,4.5,vD)*(1.-smoothstep(420.,680.,vD))); }',
      }),
    )
    this.tag.frustumCulled = false
    this.tag.renderOrder = 21
    this.group.add(this.rider.group, this.streak, this.tag)
    this.group.visible = false
  }

  /** s: where it is along the road, or null when that ride has not begun or is over. me: where the rider is. */
  step(s: number | null, me: number, dt: number, cadence: number, time: number): void {
    const last = this.s
    const far = s === null || Math.abs(s - me) > SEEN_M
    const { uShow, uFlash, uLift } = this.own
    uLift.value += (this.lift - uLift.value) * (1 - Math.exp(-dt * 5))
    uShow.value += ((far ? 0 : 1) - uShow.value) * (1 - Math.exp(-dt * 3))
    uFlash.value *= Math.exp(-dt * 1.6)
    if (s !== null) {
      const v = last === null || dt <= 0 || Math.abs(s - last) > 40 ? this.v : (s - last) / dt
      this.v += (v - this.v) * (1 - Math.exp(-dt * 3))
      // One of the two just went past the other.
      const side = s - me > 0.6 ? 1 : s - me < -0.6 ? -1 : this.side
      if (side !== this.side && this.side !== 0 && last !== null) uFlash.value = 1
      this.side = side
      this.s = s
    }
    this.group.visible = this.s !== null && uShow.value > 0.01
    if (!this.group.visible || this.s === null) return
    const at = this.s
    const q = this.path.at(at, this.q)
    const x = q.x - q.dz * this.lane
    const z = q.z + q.dx * this.lane
    const near = Math.abs(at - me) < 80
    for (const u of this.under) u.visible = near
    const g = this.rider.group
    this.phase += ((dt * cadence * Math.PI * 2) / 60) * clamp(this.v / 2, 0, 1)
    g.position.set(x, q.y + 0.05, z)
    g.rotation.set(Math.atan((this.path.ele(at + 1) - this.path.ele(at - 1)) / 2), Math.atan2(-q.dx, -q.dz), 0, 'YXZ')
    this.rider.pose(this.phase, at, clamp(this.v / 4, 0, 1), time, clamp((this.v - 2) / 5, 0, 1))
    this.tag.position.set(x, q.y + 1.85, z)

    // From the back wheel along the road just ridden, so it bends with it.
    const P = this.streak.geometry.attributes.position as THREE.BufferAttribute
    const { x: ox, y: oy, z: oz } = q
    this.streak.position.set(ox, oy, oz)
    const long = STREAK_M * clamp(this.v / 9, 0, 1.4)
    for (let i = 0; i < STREAK; i++) {
      this.path.at(at - 0.5 - (i / (STREAK - 1)) * long, q)
      for (let j = 0; j < 2; j++) P.setXYZ(i * 2 + j, q.x - q.dz * this.lane - ox, q.y + 0.12 + j * 0.4 - oy, q.z + q.dx * this.lane - oz)
    }
    P.needsUpdate = true
  }

  /** Its own shapes and shaders. The rider's shapes are shared by every ghost and stay. */
  dispose(): void {
    const mats = new Set<THREE.Material>()
    this.group.traverse((o) => o instanceof THREE.Mesh && mats.add(o.material as THREE.Material))
    ;((this.tag.material as THREE.ShaderMaterial).uniforms.uTag.value as THREE.Texture).dispose()
    mats.forEach((m) => m.dispose())
    this.streak.geometry.dispose()
    this.tag.geometry.dispose()
  }
}

function tagPicture(look: GhostLook): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 464
  c.height = 160
  const x = c.getContext('2d') as CanvasRenderingContext2D
  x.fillStyle = 'rgb(18 17 16 / 0.72)'
  x.beginPath()
  x.roundRect(4, 4, 456, 152, 26)
  x.fill()
  const css = `#${look.color.getHexString()}`
  x.fillStyle = css
  x.beginPath()
  x.roundRect(30, 34, 12, 92, 6)
  x.fill()
  x.textBaseline = 'middle'
  x.fillStyle = 'rgb(242 237 230)'
  x.font = "700 62px 'Archivo Variable', Archivo, sans-serif"
  x.fillText(look.name, 68, 56, 372)
  x.fillStyle = css
  x.font = "600 42px 'Archivo Variable', Archivo, sans-serif"
  x.fillText(look.fact, 68, 116, 372)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export class Ghosts {
  readonly group = new THREE.Group()
  /** Their shaders are ready: until then they stay out of sight. */
  ready = false
  private all: Ghost[] = []
  private readonly at = new THREE.Vector3()

  constructor(
    private readonly uniforms: U,
    private readonly style: Daylight,
    private readonly path: Road,
    /** The sculpted rider's, or null: then these are plain ones too. */
    private readonly shapes: Shapes | null,
  ) {}

  /** Who rides along. Up to three. */
  set(looks: GhostLook[]): void {
    this.dispose()
    this.ready = false
    this.all = looks.slice(0, LANES.length).map((l, i) => new Ghost(this.uniforms, this.style, this.path, LANES[i], l, i, this.shapes))
    this.all.forEach((g) => this.group.add(g.group))
  }
  /** The ones riding now: another list after each `set`. */
  children(): readonly Ghost[] {
    return this.all
  }
  step(places: readonly (number | null)[], cadences: readonly number[], me: number, dt: number, time: number, camera: THREE.Camera): void {
    if (!this.ready) return
    // Nearest first: a tag that would cover a nearer one goes above it.
    const put: { x: number; y: number }[] = []
    const seen = this.all
      .filter((g) => g.group.visible)
      .map((g) => ({ g, p: this.at.copy(g.tag.position).applyMatrix4(camera.matrixWorldInverse).toArray() }))
      .filter(({ p }) => p[2] < -4)
      .sort((a, b) => b.p[2] - a.p[2])
    for (const { g, p } of seen) {
      const x = p[0] / -p[2]
      const y0 = p[1] / -p[2]
      let y = y0
      for (const o of put) if (Math.abs(o.x - x) < TAG * TAG_WIDE * 1.03 && Math.abs(o.y - y) < TAG * 1.1) y = o.y + TAG * 1.1
      put.push({ x, y })
      g.lift = (y - y0) / TAG
    }
    this.all.forEach((g, i) => g.step(places[i] ?? null, me, dt, cadences[i] ?? 0, time))
  }
  dispose(): void {
    for (const g of this.all) {
      this.group.remove(g.group)
      g.dispose()
    }
    this.all = []
  }
}
