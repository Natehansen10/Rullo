/**
 * The friend in a shared ride: a second solid rider, on the rider's right, in
 * the jersey they picked, with a tag. They are where the pair is, not where the last
 * message said to the inch, so a slow connection never makes them jump.
 */
import * as THREE from 'three'
import type { Cyclist } from './body'
import { Crank } from './figure/habits'
import { clamp } from './noise'
import { newPoint, tipAt, type Road } from './path'

/** What the world is told about the friend. */
export interface FriendNow {
  /** On the line or on this road: not lost, not gone. */
  here: boolean
  /** Beside the rider: riding, or waiting at the line. Otherwise they stand at `place`. */
  beside: boolean
  /** Meters along the road. */
  place: number
  rpm: number
  name: string
  fact: string
}

/** Meters right of the middle of the road. The rider is at 1.35. */
const LANE = 2.4
/** They come up from this far behind, and drop back this far when they go. */
const COME_M = 14
const GO_M = 45
/** Further than this from where they should be: they come up from behind again instead of racing there. */
const JUMP_M = 60
const TAG_H = 0.036

/** A name and a fact over a rider's head. Redrawn only when the words change. */
export class Tag {
  readonly mesh: THREE.Mesh
  private readonly canvas = document.createElement('canvas')
  private readonly map: THREE.CanvasTexture
  private readonly wide = { value: 4 }
  private said = ''

  constructor(private readonly color: string) {
    this.canvas.width = 640
    this.canvas.height = 96
    this.map = new THREE.CanvasTexture(this.canvas)
    this.map.colorSpace = THREE.SRGBColorSpace
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: { uTag: { value: this.map }, uWide: this.wide },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        vertexShader: `varying vec2 vUv; uniform float uWide; void main(){ vUv=uv; vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.); float k=max(.16,length(c.xyz)*${TAG_H}); c.xy+=(position.xy*vec2(${(640 / 96).toFixed(4)},1.)+vec2(0.,.5))*k; gl_Position=projectionMatrix*c; }`,
        fragmentShader: 'varying vec2 vUv; uniform sampler2D uTag; void main(){ gl_FragColor=texture2D(uTag,vUv); }',
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 22
  }

  say(name: string, fact: string): void {
    if (this.said === `${name}\n${fact}`) return
    this.said = `${name}\n${fact}`
    const x = this.canvas.getContext('2d') as CanvasRenderingContext2D
    x.clearRect(0, 0, 640, 96)
    x.textBaseline = 'middle'
    const bold = "700 46px 'Archivo Variable', Archivo, sans-serif"
    const plain = "600 46px 'Archivo Variable', Archivo, sans-serif"
    x.font = plain
    const f = x.measureText(fact).width
    x.font = bold
    const n = Math.min(x.measureText(name).width, 640 - f - 110)
    const w = n + f + 100
    const l = (640 - w) / 2
    x.fillStyle = 'rgb(18 17 16 / 0.72)'
    x.beginPath()
    x.roundRect(l, 4, w, 88, 26)
    x.fill()
    x.fillStyle = 'rgb(242 237 230)'
    x.fillText(name, l + 32, 51, n)
    x.fillStyle = this.color
    x.beginPath()
    x.roundRect(l + 32 + n + 14, 24, 8, 48, 4)
    x.fill()
    x.font = plain
    x.fillText(fact, l + 32 + n + 36, 51)
    this.map.needsUpdate = true
  }

  dispose(): void {
    this.map.dispose()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}

/** Level with the rider, meters either way: near enough to wave. */
const LEVEL_M = 2.5
/** How hard they look to work, as a share of FTP. Theirs is not sent, so nobody here knows how hard it is for them. */
const EASY = 0.5

export class Friend {
  readonly group = new THREE.Group()
  private readonly tag: Tag
  private readonly crank = new Crank()
  /** Meters ahead of the rider. */
  private rel = -COME_M
  /** Drawn at least once: a friend who is already there when the world opens is simply there. */
  private met = false
  private greeted = false
  private rpm = 0
  private readonly q = newPoint()

  constructor(
    readonly cyclist: Cyclist,
    private readonly path: Road,
    color: string,
  ) {
    this.tag = new Tag(color)
    this.group.add(cyclist.group, this.tag.mesh)
    this.group.visible = false
  }

  /**
   * me: the rider's place. v: how fast they go. lean: how the rider leans. aside: 0 with the camera behind, 1 at the
   * rider's side, where the friend would be hidden. True once, when they have just come level: time to wave.
   */
  step(f: FriendNow | null, me: number, v: number, lean: number, aside: number, waiting: boolean, dt: number, time: number): boolean {
    const want = !f?.here ? -GO_M : f.beside ? (waiting ? 0 : 0.5 + 1.8 * aside) : f.place - me
    if (!this.group.visible) {
      if (!f?.here || want < -200 || want > 400) return false
      this.group.visible = true
      this.rel = f.beside && this.met ? -COME_M : want
    }
    this.met = true
    if (f?.here && Math.abs(want - this.rel) > JUMP_M) this.rel = f.beside ? -COME_M : want
    const before = this.rel
    this.rel += clamp((want - this.rel) * (1 - Math.exp(-dt * 1.3)), -14 * dt, (f?.beside ? 6 : 20) * dt)
    if (!f?.here && this.rel < 1 - GO_M) {
      this.group.visible = this.greeted = false
      return false
    }
    // Rolling up to the line they pedal, whatever the trainer says yet.
    const rolling = Math.abs(this.rel - before) > 0.4 * dt
    const rpm = waiting ? (rolling ? 70 : 0) : (f?.rpm ?? 0)
    this.rpm += (rpm - this.rpm) * (1 - Math.exp(-dt * 3))
    const s = me + this.rel
    const q = this.path.at(s, this.q)
    const x = q.x - q.dz * LANE
    const z = q.z + q.dx * LANE
    const slope = (this.path.ele(s + 1) - this.path.ele(s - 1)) / 2
    const g = this.cyclist.group
    g.position.set(x, q.y + 0.05, z)
    g.rotation.set(tipAt(this.path, s, LANE), Math.atan2(-q.dx, -q.dz), -lean, 'YXZ')
    const fast = dt > 0 ? Math.max(0, v + (this.rel - before) / dt) : v
    const grade = (this.path.height(s + 45) - this.path.height(s - 10)) / 55
    this.cyclist.ride({ dt, v: fast, grade, drawn: slope, ahead: 0, lean, rpm, effort: EASY }, this.crank.step(dt, rpm, this.cyclist.hold), s, clamp(this.rpm / 60, 0, 1), time)
    this.tag.mesh.position.set(x, q.y + 1.78, z)
    if (f) this.tag.say(f.name, f.fact)
    if (!f?.beside || this.greeted || Math.abs(this.rel) > LEVEL_M) return false
    this.greeted = true
    return true
  }

  dispose(): void {
    this.tag.dispose()
    this.cyclist.dispose()
  }
}
