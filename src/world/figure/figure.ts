/**
 * The rider and the bike. The body is one skin over a skeleton, so knees, hips and elbows bend; the hair, the helmet and
 * the bike are pieces of their own. The shapes come from load.ts, the paint from paint.ts, the movement from life.ts and
 * pose.ts. Local space: x right, y up, -z forward, meters, the rear wheel's contact near the origin.
 */
import * as THREE from 'three'
import { clamp, lerp } from '../noise'
import type { Air } from '../surface'
import { chain, chainRun } from './chain'
import { Life } from './life'
import { layers, type Shapes } from './load'
import { dressLook, grays, makeLook, PLAIN, type Dress, type Look } from './look'
import { coat, type Coat } from './paint'
import { Pose } from './pose'
import * as R from './rig'
import { OwnShadow, portrait } from './shade'

const { LEAD } = R

/** The same shape for one more rider: what is on the graphics card is shared, what is drawn of it is not. */
function share(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const c = new THREE.BufferGeometry()
  c.attributes = g.attributes
  c.setIndex(g.index)
  c.userData = g.userData
  return c
}

/** Up to this far from the camera, meters, a piece is drawn from the shapes for close by. The body has one more step. */
const CLOSE = { body: 2, mid: 3.8, hair: 3.1, bike: 3, gear: 2.4 }
const isHair = (name: string) => /^(hair|face|tail)/.test(name)
/** What is big enough to throw a shadow on the road, and on the rider. */
const CASTS = /^(road|aero|cap|hair|tail|frame|flask)/
const CASTS_OWN = /^(road|aero|cap|hair|tail|frame|flask|bar|crank|left|pedal)/

/** Pictures every rider reads: the name on the jersey and the bike, drawn when its file has loaded, and random grays. */
let shared: { mark: THREE.Texture; noise: THREE.Texture; chain: THREE.BufferGeometry } | null = null
function common() {
  if (shared) return shared
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 330
  const mark = new THREE.CanvasTexture(c)
  mark.anisotropy = 8
  const im = new Image()
  im.onload = () => {
    ;(c.getContext('2d') as CanvasRenderingContext2D).drawImage(im, 6, 4, 1012, 322)
    mark.needsUpdate = true
  }
  im.src = `${import.meta.env.BASE_URL}brand/rullo-wordmark-solid.svg`
  shared = { mark, noise: grays(), chain: chain() }
  return shared
}

/** The computer on the bars. */
class Computer {
  private readonly canvas = document.createElement('canvas')
  private readonly map = new THREE.CanvasTexture(this.canvas)
  readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.043, 0.069), new THREE.MeshBasicMaterial({ map: this.map }))
  private said = ''

  constructor() {
    this.canvas.width = 160
    this.canvas.height = 256
    this.map.colorSpace = THREE.SRGBColorSpace
    const [, y, z] = R.norm([0, 0.97, 0.24])
    this.mesh.position.set(0, 0.9485 + y * 0.0079, -0.578 + z * 0.0079)
    this.mesh.rotation.x = -Math.atan2(y, z)
  }
  say(watts: string, time: string): void {
    if (this.said === `${watts} ${time}`) return
    this.said = `${watts} ${time}`
    const x = this.canvas.getContext('2d') as CanvasRenderingContext2D
    const line = (text: string, y: number, font: string, color: string) => {
      x.font = `${font} 'Archivo Variable', Archivo, sans-serif`
      x.fillStyle = color
      x.fillText(text, 80, y, 148)
    }
    x.fillStyle = 'rgb(12 13 12)'
    x.fillRect(0, 0, 160, 256)
    x.fillStyle = 'rgb(58 58 54)'
    x.fillRect(16, 168, 128, 2)
    x.textAlign = 'center'
    line(watts, 108, '600 74px', 'rgb(240 235 224)')
    line('watts', 142, '500 24px', 'rgb(163 172 107)')
    line(time, 218, '600 36px', 'rgb(240 235 224)')
    this.map.needsUpdate = true
  }
  dispose(): void {
    this.map.dispose()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

/** Spokes at speed: a soft gray disc, in place of spokes that seem to turn backwards. */
const blur = (look: Look) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uSpin: look.uSpin },
    vertexShader: 'varying vec2 v; void main(){ v=position.yz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 v; uniform float uSpin; void main(){ float r=length(v); if(r>.27) discard; gl_FragColor=vec4(vec3(.03),.03/max(r,.03)*.34*uSpin); }',
  })
/** Where the tires press on the road: a tight dark line, and a soft pool round it. */
const press = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -8,
    vertexShader: 'varying vec2 v; void main(){ v=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 v;
      float tire(float z){ vec2 a=vec2(v.x/.017,(v.y-z)/.06), b=vec2(v.x/.06,(v.y-z)/.19); return (1.-.8*exp(-dot(a,a)))*(1.-.52*exp(-dot(b,b))); }
      void main(){ vec2 m=vec2(v.x/.13,(v.y+.08)/.55); float k=1.-tire(${R.REAR[2].toFixed(3)})*tire(${R.FRONT[2].toFixed(3)})*(1.-.3*exp(-dot(m,m))); if(k<.004) discard; gl_FragColor=vec4(vec3(.012,.012,.02),k); }`,
  })

type Coats = Record<Coat, THREE.MeshStandardMaterial>
const COATS = ['skin', 'cloth', 'hair', 'gear', 'bike'] as const

interface Piece {
  mesh: THREE.Mesh
  /** Drawn from closer than `within` meters, once the shapes for that are here. */
  far: THREE.BufferGeometry
  close: THREE.BufferGeometry | null
  within: number
}

export class Figure {
  readonly group = new THREE.Group()
  readonly life = new Life()
  private readonly look = makeLook()
  private coats: Coats
  private readonly bike = new THREE.Group()
  private readonly pieces: Record<string, Piece> = {}
  private readonly wheels: THREE.Object3D[] = []
  private readonly body: THREE.SkinnedMesh
  private readonly bodies: { far: THREE.BufferGeometry; mid: THREE.BufferGeometry | null; close: THREE.BufferGeometry | null }
  private readonly joints: Pose
  private readonly shadow = new OwnShadow(this.look)
  private readonly bodyShadow: THREE.Mesh
  private readonly computer = new Computer()
  private readonly rough = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  private worn: Dress | null = null
  private near = 1e9
  private readonly chainLength: number

  constructor(
    private readonly air: Air,
    shapes: Shapes,
  ) {
    const { look, bike } = this
    const { mark, noise, chain: links } = common()
    look.uMark.value = mark
    look.uNoise.value = noise
    this.coats = this.paint(false)
    this.group.add(bike)

    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => {
      const o = new THREE.Mesh(g, m)
      o.receiveShadow = true
      o.frustumCulled = false
      to.add(o)
      return o
    }
    const piece = (name: string, to: THREE.Object3D, on: Coat, within: number, key = name) => {
      const far = share(shapes[name])
      const o = mesh(far, this.coats[on], to)
      o.castShadow = CASTS.test(name)
      this.pieces[key] = { mesh: o, far, close: null, within }
      if (CASTS_OWN.test(name)) this.shadow.add(o, share(shapes[name]), isHair(name))
      return o
    }

    // The bike.
    const part = (name: string, at: R.P3 = [0, 0, 0], key = name) => {
      const o = piece(name, bike, 'bike', CLOSE.bike, key)
      o.position.set(at[0], at[1], at[2])
      return o
    }
    part('frame')
    part('bar')
    for (const deep of ['50', '32']) this.wheels.push(part(`rear${deep}`, R.REAR), part(`front${deep}`, R.FRONT))
    const pedals = [part('pedal'), part('pedal', [0, 0, 0], 'pedal2')] as const
    pedals[1].scale.x = -1
    mesh(share(links), this.coats.bike, bike)
    this.chainLength = links.userData.length as number
    const veil = blur(look)
    for (const at of [R.REAR, R.FRONT]) {
      const disc = mesh(new THREE.CircleGeometry(0.27, 40).rotateY(Math.PI / 2), veil, bike)
      disc.position.set(at[0], at[1], at[2])
      disc.renderOrder = 12
    }
    const pad = mesh(new THREE.PlaneGeometry(0.7, 2.2).rotateX(-Math.PI / 2).translate(0, 0.006, -0.08), press(), this.group)
    pad.renderOrder = 3
    bike.add(this.computer.mesh)

    // The body: one to look at, and a rough one that only throws its shadow on the road.
    this.joints = new Pose({ whole: bike, cranks: [part('crank', R.BB), part('left', R.BB)], pedals: [pedals[0], pedals[1]], flask: part('flask') }, this.life, look)
    const { bones, skeleton } = this.joints
    this.group.add(...bones)
    const skinned = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[]) => {
      const o = new THREE.SkinnedMesh(g, m)
      o.frustumCulled = false
      this.group.add(o)
      o.bind(skeleton, new THREE.Matrix4())
      return o
    }
    this.bodies = { far: share(shapes.person), mid: null, close: null }
    this.body = skinned(this.bodies.far, [this.coats.skin, this.coats.cloth])
    this.body.receiveShadow = true
    skinned(share(shapes.personLow), this.rough).castShadow = true
    this.bodyShadow = this.shadow.add(this.body, share(shapes.person))

    // Helmets, hair, beards and glasses ride on the head.
    for (const name of Object.keys(shapes))
      if (isHair(name) || /^(road|aero|cap|shield)$/.test(name)) {
        const o = piece(name, bones[LEAD.head], isHair(name) ? 'hair' : 'gear', isHair(name) ? CLOSE.hair : CLOSE.gear)
        o.position.set(-R.NECK[0], -R.NECK[1], -R.NECK[2])
        o.visible = false
      }
    this.say('0', '0:00')
    this.dress(PLAIN)
    this.pose(0.6, 0, 0)
  }

  private paint(close: boolean): Coats {
    return Object.fromEntries(COATS.map((k) => [k, coat(k, this.air, this.look, close)])) as Coats
  }
  /** Every piece goes over to these. Returns what it had. */
  private wear(next: Coats): Coats {
    const old = this.coats
    const other = (m: THREE.Material) => next[COATS.find((k) => old[k] === m) as Coat] ?? m
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = Array.isArray(o.material) ? o.material.map(other) : other(o.material as THREE.Material)
    })
    this.coats = next
    return old
  }
  /** The face has paint of its own, which a graphics card takes longest to get ready. Until then the paint of the clothes does all the skin, without a face. From behind nobody can tell. */
  set faceless(on: boolean) {
    this.body.material = [on ? this.coats.cloth : this.coats.skin, this.coats.cloth]
  }
  /** Goes over to the paint for close by, once `ready` has seen to it that it can be drawn. It gets the rider with that paint on, for a moment. False: it cannot, and they stay as they are. */
  async repaint(ready: (rider: THREE.Group) => Promise<boolean>): Promise<boolean> {
    const next = this.paint(true)
    const old = this.wear(next)
    const answer = ready(this.group)
    this.wear(old)
    const fits = await answer
    if (fits) this.wear(next)
    const done = fits ? old : next
    COATS.forEach((k) => done[k].dispose())
    return fits
  }

  /** The shapes for close by have arrived. */
  refine(close: Shapes): void {
    for (const [key, p] of Object.entries(this.pieces)) p.close = share(close[key === 'pedal2' ? 'pedal' : key])
    this.bodies.mid = share(close.personMid)
    this.bodies.close = share(close.person)
    this.bodyShadow.geometry = share(close.personMid)
    if (this.worn) this.cover(this.worn)
    this.from(this.near)
  }

  /** How far away the camera is, meters. */
  from(d: number): void {
    this.near = d
    const { far, mid, close } = this.bodies
    this.body.geometry = (d < CLOSE.body && close) || (d < CLOSE.mid && mid) || far
    for (const p of Object.values(this.pieces)) p.mesh.geometry = (d < p.within && p.close) || p.far
  }

  /** Puts on other clothes, and another face. */
  dress(d: Dress): void {
    this.worn = d
    dressLook(this.look, d)
    this.cover(d)
    const show = (name: string, on: boolean) => {
      const p = this.pieces[name] as Piece | undefined
      if (p) p.mesh.visible = on
    }
    for (const deep of ['50', '32']) for (const w of ['rear', 'front']) show(w + deep, (deep === '50') === (d.wheels === 'deep'))
    const under = d.head !== 'none'
    const hair = d.hair === 'none' || d.hair === 'buzz' ? null : under ? 'hair_under' : `hair_${d.hair}`
    for (const name of Object.keys(this.pieces)) {
      if (name.startsWith('hair_')) show(name, name === hair)
      if (name.startsWith('face_')) show(name, name === `face_${d.beard}`)
    }
    for (const name of ['road', 'aero', 'cap']) show(name, d.head === name)
    show('shield', d.lens !== null)
    show('tail', d.hair === 'long')
    // A ponytail comes out from beneath a helmet's edge.
    const low = d.head === 'road' || d.head === 'aero'
    this.pieces.tail.mesh.position.set(-R.NECK[0], -R.NECK[1] + (low ? 0.013 : 0), -R.NECK[2] - (low ? 0.009 : 0))
  }
  /** Skin and cloth each paint their own triangles, and a glove hides the hand in it. */
  private cover(d: Dress): void {
    for (const g of Object.values(this.bodies)) {
      if (!g) continue
      const { skin, cloth } = layers(g, d.gloves !== null)
      g.clearGroups()
      g.addGroup(skin[0], skin[1] - skin[0], 0)
      g.addGroup(cloth[0], cloth[1] - cloth[0], 1)
    }
  }

  /** phase: the crank's turn, radians. m: distance rolled. effort: 0 to 1, how much of the work shows. t: seconds. fast: 0 standing still, 1 at speed. */
  pose(phase: number, m: number, effort: number, t = 0, fast = 0): void {
    const { look, life } = this
    look.uSpin.value = fast
    for (const w of this.wheels) w.rotation.x = -m / R.WHEEL_R
    this.joints.set(phase, effort, t, fast)
    look.uChain.value = chainRun(life.phase, this.chainLength)
    // The face: the eyes, a smile, and the work in it.
    const { ease, eyes, feel, smile } = life
    const shows = lerp(feel.strain, 0.3, ease)
    const squint = 0.16 * clamp((shows - 0.6) / 0.4, 0, 1) + 0.14 * smile.x
    look.uEyes.value.set(eyes.x, eyes.y, clamp(0.06 + squint * 0.8 + eyes.shut, 0, 1))
    look.uFeel.value.set(clamp(smile.x + (0.3 + 0.18 * ease) * (1 - clamp((shows - 0.4) / 0.35, 0, 1)), 0, 1.1), clamp((shows - 0.45) / 0.55, 0, 1))
  }

  /** What the computer on the bars says. */
  say(watts: string, time: string): void {
    this.computer.say(watts, time)
  }

  /** The middle of the head, in the world. */
  face(out: THREE.Vector3): THREE.Vector3 {
    const [x, y, z] = this.joints.onHead(R.HEAD)
    return out.set(x, y, z).applyQuaternion(this.group.quaternion).add(this.group.position)
  }

  /** Draws the rider's own shadow. Once a picture, after they have moved and before the world is drawn. sun: the way to the light. */
  shade(r: THREE.WebGLRenderer, camera: THREE.Camera, sun: THREE.Vector3): void {
    const { look, life, group } = this
    const { soft } = life
    const key = look.uKey.value.copy(sun)
    // The moon stands low. Lit from there half the rider would be black, so for them it stands higher.
    if (this.air.style === 'night') key.setY(key.y + 0.35).normalize()
    group.updateMatrixWorld(true)
    middle.set(0, 0.86, -0.06).applyQuaternion(group.quaternion).add(group.position)
    look.uSoft.value = soft
    if (soft > 0) {
      portrait(key, way.set(0, 0, -1).applyQuaternion(group.quaternion), life.seen, soft, look)
      middle.lerp(this.face(way), soft)
    }
    look.uCatch.value = clamp(way.set(1, 0, 0).applyQuaternion(group.quaternion).dot(key) * 12, -1, 1)
    this.shadow.draw(r, camera, key, middle, soft)
  }

  /** Gives back what only this rider has. Its shapes go with the world it is in. */
  dispose(): void {
    Object.values(this.coats).forEach((m) => m.dispose())
    this.rough.dispose()
    this.shadow.dispose()
    this.computer.dispose()
    // Other riders may be using these. They are sent to the graphics card again when they are.
    shared?.mark.dispose()
    shared?.noise.dispose()
  }
}
const middle = new THREE.Vector3()
const way = new THREE.Vector3()
