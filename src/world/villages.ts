/**
 * Lit windows far off in the dark: a village now and then, and a farm or two between. Only at night.
 * They stand on the land, out past the trees by the road, and each stays where it is for the whole ride.
 */
import * as THREE from 'three'
import type { Land } from './land'
import { rng } from './noise'
import type { Road } from './path'
import type { Uniforms } from './surface'

/** One village for every so many meters of road, and as many windows as it may have. */
const EVERY_M = 1300
const WINDOWS = 64
/** Stretches of road that have theirs at one time: one behind, the one the rider is in, and those ahead. */
const AT_ONCE = 5
/** No nearer to the road than this, meters: up close there is no house around a window. */
const CLEAR_M = 170

export class Villages {
  readonly points: THREE.Points
  private readonly px = { value: 1 }
  private at: number | null = null

  constructor(
    uniforms: Uniforms,
    private readonly path: Road,
    private readonly land: Land,
  ) {
    const g = new THREE.BufferGeometry()
    const room = () => new THREE.BufferAttribute(new Float32Array(AT_ONCE * WINDOWS * 3), 3)
    g.setAttribute('position', room())
    g.setAttribute('color', room())
    g.setDrawRange(0, 0)
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uPx: this.px },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec3 color; varying vec3 vC; uniform float uFog,uHaze,uPx;
          void main(){ vec4 p=modelViewMatrix*vec4(position,1.); float d=length(p.xyz); vC=color*exp(-d*uFog-d/uHaze*.7)*smoothstep(6200.,4200.,d); gl_Position=projectionMatrix*p; gl_PointSize=uPx*clamp(2300./d,1.6,5.); }`,
        fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor=vec4(vC*smoothstep(.5,.05,length(gl_PointCoord-.5)),1.); }',
      }),
    )
    this.points.frustumCulled = false
    this.points.renderOrder = 11
  }

  /** h: how many pixels high the picture is drawn. A window keeps its size in it. */
  resize(h: number): void {
    this.px.value = Math.max(1, h / 720)
  }

  /** s: where the rider is. Only when they come to the next stretch is there anything to do. */
  step(s: number): void {
    const at = Math.floor(s / EVERY_M)
    if (at === this.at) return
    this.at = at
    const { position, color } = this.points.geometry.attributes as Record<string, THREE.BufferAttribute>
    let n = 0
    for (let k = at - 1; k < at - 1 + AT_ONCE; k++) n = this.village(k, n, position, color)
    position.needsUpdate = color.needsUpdate = true
    this.points.geometry.setDrawRange(0, n)
  }

  /** Writes village k from window n on, and gives back how many there are now. */
  private village(k: number, n: number, P: THREE.BufferAttribute, K: THREE.BufferAttribute): number {
    const { loop, len } = this.path
    if (!loop && (k < 0 || k * EVERY_M > len)) return n
    // The same lap after lap.
    const s = loop ? (((k * EVERY_M) % len) + len) % len : k * EVERY_M
    const R = rng(Math.round(s) * 7 + 11)
    const q = this.path.at(s + R() * EVERY_M)
    const side = R() < 0.5 ? -1 : 1
    const off = 420 + R() * 1100
    const size = 70 + R() * 130
    const count = Math.round(WINDOWS * (0.35 + 0.65 * R()))
    for (let i = 0; i < count; i++) {
      // Most of them close together, a few farms well away.
      const farm = R() < 0.14
      const a = R() * Math.PI * 2
      const r = size * (farm ? 2 + R() * 5 : Math.sqrt(R()))
      const x = q.x - q.dz * side * off + Math.cos(a) * r
      const z = q.z + q.dx * side * off + Math.sin(a) * r
      const warm = R() < 0.84
      const b = 0.5 + R() * 1.1
      const h = this.land.height(x, z, 8)
      if (this.land.toRoad(x, z) < CLEAR_M || this.land.wet(x, z, h) || (this.land.sea !== null && h < this.land.sea + 2)) continue
      P.setXYZ(n, x, h + 5 + R() * 3, z)
      if (warm) K.setXYZ(n, 1.9 * b, 1.02 * b, 0.42 * b)
      else K.setXYZ(n, 1.1 * b, 1.25 * b, 1.5 * b)
      n++
    }
    return n
  }
}
