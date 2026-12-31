/**
 * The rider up close: alive behind the editor on the Profile page, and in the pictures of them on it. One place on the
 * road, one light, every detail there is, and a camera that walks round them.
 *
 * The pictures in public/riders are shot by this same code (scripts/riders). So the live rider begins where the picture
 * has them and ends there again, and one can fade into the other.
 *
 * It draws only while the editor is open, and knows nothing of a ride.
 */
import * as THREE from 'three'
import { buildCourse } from '../lib/course'
import { breathe } from '../lib/breathe'
import type { Daylight } from '../lib/daylight'
import { parseGpx } from '../lib/gpx'
import { dressOf, type Outfit } from '../lib/riderLook'
import { prefersLessMotion } from '../lib/rideView'
import { DETAILS, type Detail } from './detail'
import type { Figure } from './figure/figure'
import { bring, closeShapes, once, roadShapes } from './figure/load'
import { clamp, lerp } from './noise'
import { makeRoad, newPoint, type Road } from './path'
import { World } from './world'

/** Where they stand: meters into the test course, on a bend with the ranges behind. */
const COURSE = 'test-hills'
const PLACE_M = 13_300
/** The sun is this far round to the rider's right, radians: it lights their face and chest. */
const SUN = 1.257
/** In a picture: the clock that moves clouds and grass, the crank, and the power that lights the road behind them at night. */
const CLOCK_S = 40
const CRANK = 0.6
const WATTS = 242
/** Everything there is. A picture is drawn once. */
const PICTURE: Detail = { pixels: 1e9, screen: 1e9, samples: 4, plants: 1, shadow: 4096 }
/** Live, from the most to the least. Not those of a ride: they are looked at closely, so grass goes first and smooth edges last. */
const LEVELS: readonly Detail[] = [
  DETAILS[0],
  { ...DETAILS[0], pixels: 2_300_000, plants: 0.5 },
  { ...DETAILS[0], pixels: 1_600_000, plants: 0.25, shadow: 1024 },
  { pixels: 1_300_000, screen: 1_900_000, samples: 2, plants: 0.22, shadow: 1024 },
  { pixels: 800_000, screen: 1_200_000, samples: 2, plants: 0.15, shadow: 1024 },
]
const LEAST = LEVELS.length - 1

/** They ride at an easy pace, meters a second and turns a minute. Off in this many seconds, and to a stop in this many. */
const PACE = 6.4
const RPM = 80
const OFF_S = 2.2
const STOP_S = 1
/** How quickly the camera glides, and how quickly it follows them into a bend: a larger number is there sooner. */
const GLIDE = 5.4
const FOLLOW = 6
/** Nobody rides by it, so a frame may take longer here than in a ride: milliseconds, when it is waited for. Without the wait it is about two thirds of that. */
const BUDGET_MS = 42
/** Under this many frames a second for this long, the picture gets plainer. */
const SLOW_FPS = 26
const SLOW_S = 1.5
/** Once they can be shown, they wait this long for the paint for close by. It is here at once, or it takes the graphics card many seconds (see `fine`): there is little in between. */
const SOON_MS = 250

/** A place on or around the rider, meters: to their right, up, and behind them. */
type P3 = [number, number, number]
const FULL = Math.PI * 2
const wrap = (a: number) => a - FULL * Math.round(a / FULL)

/** A picture: its size in pixels, where the camera stands, what it looks at, its lens (degrees), and the box that is kept of it. */
export interface Shot {
  size: [number, number]
  eye: P3
  at: P3
  fov: number
  box: [number, number, number, number]
  /** Of their face: in the portrait light, without the glasses, and with a smile. */
  portrait?: boolean
}
/** wide and tall: the Profile page, on a computer and on a phone. profile.css lays the box back over the road, so change both. face: the round picture that stands for them. */
export const SHOTS: Record<'wide' | 'tall' | 'face', Shot> = {
  wide: { size: [3840, 2400], eye: [1.55, 1.0, -3.3], at: [0.8, 0.84, 0], fov: 44, box: [2208, 360, 960, 1776] },
  tall: { size: [1300, 2333], eye: [1.6, 1.0, -3.4], at: [0.05, 0.55, 0], fov: 58, box: [416, 390, 650, 1238] },
  face: { size: [576, 576], eye: [-0.86, 1.58, -2.3], at: [0, 1.515, -0.36], fov: 10.5, box: [0, 0, 576, 576], portrait: true },
}
export type ShotName = keyof typeof SHOTS

/** `page`: exactly where the page's picture is taken from. */
export type View = 'page' | 'whole' | 'face' | 'hands' | 'feet' | 'bike'
interface Stand {
  /** Round the rider: 0 is behind them, up is toward their right. Then how high, radians, and how far off, meters. */
  turn: number
  rise: number
  far: number
  at: P3
  /** Half of what has to fit in the free part of the window, across and up, meters. */
  fit: [number, number]
  /** They look back at whoever looks. */
  looks?: boolean
}
const VIEWS: Record<Exclude<View, 'page'>, Stand> = {
  whole: { turn: 2.66, rise: 0.05, far: 4.1, at: [0, 0.86, -0.02], fit: [0.78, 1.0], looks: true },
  // From a little way back, with a longer lens: a face from close up is all nose. And from the side the sun is not on.
  face: { turn: Math.PI + 0.52, rise: 0.03, far: 2.1, at: [0, 1.55, -0.33], fit: [0.27, 0.27], looks: true },
  hands: { turn: Math.PI - 0.95, rise: 0.16, far: 1.8, at: [0.06, 1.0, -0.48], fit: [0.44, 0.42] },
  feet: { turn: 1.15, rise: 0.1, far: 1.9, at: [0, 0.37, -0.05], fit: [0.5, 0.45] },
  bike: { turn: 1.36, rise: 0.06, far: 2.6, at: [0, 0.45, 0.02], fit: [0.94, 0.62] },
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
/** The window it draws in, in pixels of the page. */
export interface Layout {
  w: number
  h: number
  /** The page shows the tall picture. */
  tall: boolean
  /** Where that picture lies, whole, and the part of the window that nothing covers. */
  picture: Rect
  free: Rect
}

/** Where the camera is, as numbers that can glide. */
const KEYS = ['turn', 'rise', 'far', 'x', 'y', 'z', 'toX', 'toY', 'toZ', 'lens', 'midX', 'midY', 'partX', 'partY', 'partW', 'partH'] as const
/**
 * turn, rise and far as in Stand; x, y, z: what it stands round; to: what it looks at. lens: pixels that a meter one meter
 * away takes up, as a logarithm. mid: where in the window the middle of the lens falls. part: see Post.
 */
type Place = Record<(typeof KEYS)[number], number>
const nowhere = () => Object.fromEntries(KEYS.map((k) => [k, 0])) as Place

const course = once(async () => {
  const r = await fetch(`${import.meta.env.BASE_URL}courses/${COURSE}.gpx`)
  if (!r.ok) throw new Error(`The road did not load (${r.status}).`)
  return r.text()
})
const place = once(async () => makeRoad(buildCourse(parseGpx(await course()).points, { id: COURSE, name: COURSE, source: 'builtin' })))
/** Brings all it has to fetch, for somebody who may open it. Nothing is started. */
export function ahead(): void {
  bring('road', 'close')
  void course().catch(() => {})
}

const front = new THREE.Vector3()
const right = new THREE.Vector3()
const point = new THREE.Vector3()

export class Studio {
  /** They cannot be drawn any more: the browser took the 3D graphics away. */
  onLost: (() => void) | null = null
  /** Where the pictures are taken, meters along the road. */
  private readonly home: number
  private readonly calm = prefersLessMotion()
  /** What it draws now (see LEVELS), and what it had time for when that was tried out. */
  private level = 0
  private timed = 0
  private layout: Layout = { w: 4, h: 4, tall: false, picture: { x: 0, y: 0, w: 4, h: 4 }, free: { x: 0, y: 0, w: 4, h: 4 } }
  private view: View = 'page'
  /** How far the rider has been turned by hand, radians. */
  private by = { turn: 0, rise: 0 }
  private readonly now = nowhere()
  private readonly speed = nowhere()
  private heading = 0
  private readonly here = newPoint()
  private worn: Outfit | null = null
  private raf = 0
  private last = 0
  private s: number
  private v = 0
  private phase = CRANK
  private time = CLOCK_S
  private off = 0
  /** Coming to a stop: how long already, from which speed, and from which place of the crank to which. */
  private stopping: { t: number; v: number; from: number; to: number; done: () => void } | null = null
  private frames = { n: 0, s: 0, slow: 0 }
  private readonly zone: THREE.Color
  gone = false
  /**
   * They go over to the paint for close by: whoever asks first sets it going. The first time that takes a graphics card
   * many seconds, so nobody has to wait for it to see them. False: they never will.
   */
  get fine(): Promise<boolean> {
    return (this.finer ??= this.world.closeUp().then((on) => {
      this.isFine = on
      // The computer had more to do until now, so it may be quick enough after all.
      if (this.level > this.timed) this.world.setDetail(LEVELS[(this.level = this.timed)])
      this.touch()
      return on
    }))
  }
  private finer: Promise<boolean> | null = null
  private isFine = false
  /** Resolves once it has given the graphics card everything back. */
  readonly closed: Promise<void>
  private close: () => void = () => {}

  /** Ready to be shown, or null: this browser will not draw the rider, or `wanted` says nobody waits for it any more. */
  static async open(light: Daylight, wanted: () => boolean = () => true): Promise<Studio | null> {
    let world: World | null = null
    try {
      ahead()
      const [shapes, road] = await Promise.all([roadShapes(), place()])
      if (!wanted()) return null
      const canvas = document.createElement('canvas')
      world = new World(canvas, road, light, null, null, shapes)
      const { figure } = world.rider
      if (!figure) throw new Error('The rider could not be made.')
      const studio = new Studio(world, figure, road, canvas)
      if (await studio.set(wanted)) {
        // By far the largest file. The land is made while it is on its way.
        figure.refine(await closeShapes())
        await world.warm()
        if (!world.rider.figure) throw new Error('This graphics card will not draw the rider.')
        if (wanted()) return studio
      }
    } catch (err) {
      console.error('No live rider here:', err)
    }
    world?.dispose()
    return null
  }

  private constructor(
    private readonly world: World,
    private readonly figure: Figure,
    private readonly road: Road,
    readonly canvas: HTMLCanvasElement,
  ) {
    this.home = this.s = road.fromRide(PLACE_M)
    this.closed = new Promise((done) => (this.close = done))
    this.zone = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue('--ww-z4').trim())
    const h = road.at(this.home)
    world.sunAz = Math.atan2(h.dz, h.dx) + SUN
    // The camera mostly looks back at them, so there is as much to see behind them as ahead.
    world.reach = { road: [520, 520], grass: [100, 60] }
    world.director.calm = this.calm
    world.rider.posing = true
    world.setDetail(LEVELS[this.level])
    canvas.addEventListener('webglcontextlost', () => !this.gone && this.onLost?.())
  }

  /** Everything round the place where the pictures are taken, and the rider as they are in them. */
  private async set(wanted = () => true): Promise<boolean> {
    const { world, home } = this
    if (!(await world.fill(home, () => !this.gone && wanted()))) return false
    world.weather.still = true
    world.lay(home, WATTS, this.zone)
    this.figure.life.sitStill(gaze(SHOTS.wide.eye), false)
    return true
  }

  dress(outfit: Outfit): void {
    this.worn = outfit
    this.world.dress(dressOf(outfit), null)
    this.touch()
  }

  /** The window has this size and these parts. */
  fit(l: Layout): void {
    const { world } = this
    const other = l.w !== this.layout.w || l.h !== this.layout.h
    this.layout = l
    world.resize(l.w, l.h, Math.min(window.devicePixelRatio || 1, 2))
    // A window that is pulled larger takes the picture with it. Nothing glides.
    if (other) this.cut()
    this.touch()
  }

  /** Walk round to another view. */
  look(view: View): void {
    if (view === this.view && view !== 'page') return
    this.view = view
    this.by = { turn: 0, rise: 0 }
    this.touch()
  }

  /** Turn them by hand, radians. */
  turn(turn: number, rise = 0): void {
    if (this.view === 'page') return
    const { rise: from } = VIEWS[this.view]
    this.by = { turn: this.by.turn + turn, rise: clamp(this.by.rise + rise, -0.12 - from, 1.1 - from) }
    this.touch()
  }

  /** Before they are shown: picks the detail this computer has time for, by drawing where nobody sees it. */
  async tune(): Promise<void> {
    await this.pick()
    // From the second time on the paint for close by is there at once.
    if (!this.gone) await Promise.race([this.fine, new Promise((r) => setTimeout(r, SOON_MS))])
  }
  private async pick(): Promise<void> {
    const { world } = this
    for (;;) {
      let cost = Infinity
      for (let i = 0; i < 4; i++) {
        const t0 = performance.now()
        this.draw(0)
        world.sync()
        // The first one is slow: the card wakes up, and new sizes are set up.
        if (i > 0) cost = Math.min(cost, performance.now() - t0)
        await breathe()
        if (this.gone) return
        if (i > 1 && cost > BUDGET_MS * 2) break
      }
      if (cost <= BUDGET_MS || this.level >= LEAST) return
      this.level = this.timed = Math.min(LEAST, this.level + (cost > BUDGET_MS * 2 ? 2 : 1))
      world.setDetail(LEVELS[this.level])
    }
  }

  /** Off they go. With less motion they hold still, and are drawn again when something changes. */
  start(): void {
    if (this.raf || this.gone) return
    this.last = 0
    this.frames = { n: 0, s: 0, slow: 0 }
    if (!this.calm) this.raf = requestAnimationFrame(this.loop)
    else this.touch()
  }
  pause(): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.stopping?.done()
    this.stopping = null
  }
  /** Back to where the page's picture is taken from, and to the crank as it is there. Resolves once they have stopped. */
  stop(): Promise<void> {
    this.look('page')
    if (this.calm || this.gone || !this.raf) {
      this.cut()
      this.draw(0)
      return Promise.resolve()
    }
    return new Promise((done) => {
      const pace = (this.v / PACE) * ((RPM * FULL) / 60)
      const least = this.phase + pace * STOP_S * 0.4
      this.stopping = { t: 0, v: this.v, from: this.phase, to: CRANK + FULL * Math.ceil((least - CRANK) / FULL), done }
    })
  }

  /** What is on the canvas now, on one that will not change. */
  freeze(): HTMLCanvasElement {
    this.draw(0)
    return copy(this.canvas)
  }

  /** The pictures of them, as detailed as the ones in public/riders. It shows no live rider after this. Null: called off. */
  async pictures(outfit: Outfit, names: readonly ShotName[]): Promise<HTMLCanvasElement[] | null> {
    this.pause()
    await this.fine
    if (this.gone) return null
    const { world } = this
    this.s = this.home
    world.setDetail(PICTURE)
    world.mow()
    if (!(await this.set())) return null
    return names.map((name) => copy(this.shoot(SHOTS[name], outfit)))
  }

  /** Their portrait now. The ride goes on. Null: it is too early for that (see `fine`). */
  face(outfit: Outfit): HTMLCanvasElement | null {
    if (!this.isFine) return null
    const pic = copy(this.shoot(SHOTS.face, outfit))
    this.figure.life.sitStill(this.regard(), this.sits)
    if (this.worn) this.world.dress(dressOf(this.worn), null)
    this.fit(this.layout)
    return pic
  }

  /** Draws one picture on the canvas. `whole`: all of it, not only its box. */
  shoot(shot: Shot, outfit: Outfit, whole = false): HTMLCanvasElement {
    const { world, figure } = this
    const { size, eye, at, fov, box, portrait = false } = shot
    const [W, H] = size
    const [x, y, w, h] = whole ? [0, 0, W, H] : box
    world.dress(dressOf(portrait ? { ...outfit, lens: 'off' } : outfit), null)
    world.resize(w, h, 1)
    world.post.part.set(x / W, (H - y - h) / H, w / W, h / H)
    this.aim(0)
    world.eye = (camera, rider) => {
      this.put(eye, rider, camera.position)
      camera.up.set(0, 1, 0)
      camera.lookAt(this.put(at, rider, point))
      camera.fov = fov
      camera.near = 0.05
      camera.setViewOffset(W, H, x, y, w, h)
    }
    figure.from(0)
    figure.life.sitStill(gaze(eye), portrait)
    world.work = { rpm: RPM, effort: 0.3 }
    world.frame(this.s, 0, 0, CLOCK_S, 0, CRANK)
    return this.canvas
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.pause()
    this.canvas.remove()
    this.world.dispose()
    this.close()
  }

  // --- the ride ---

  private readonly loop = (t: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const real = this.last ? (t - this.last) / 1000 : 0
    this.last = t
    const dt = Math.min(real, 0.05)
    try {
      // Before the draw: another size clears the canvas.
      this.pace(real)
      this.ride(dt)
      this.draw(dt)
    } catch (err) {
      console.error('The live rider stopped:', err)
      this.pause()
      this.onLost?.()
    }
  }

  /** With less motion nothing moves by itself: one picture, when something has changed. */
  private touch(): void {
    if (!this.calm || this.gone || this.raf) return
    this.raf = requestAnimationFrame(() => {
      this.raf = 0
      this.cut()
      const { life } = this.figure
      const { looks } = this.stand()
      life.sitStill(looks ? this.regard() : null, this.sits)
      this.draw(0)
    })
  }

  private ride(dt: number): void {
    const { stopping } = this
    this.time += dt
    if (stopping) {
      const u = Math.min(1, (stopping.t += dt) / STOP_S)
      const soft = u * u * (3 - 2 * u)
      const turn = (stopping.v / PACE) * ((RPM * FULL) / 60) * STOP_S
      this.v = stopping.v * (1 - soft)
      this.phase = lerp(stopping.from, stopping.to, soft) + turn * u * (1 - u) * (1 - u)
      if (u === 1 && this.landed()) this.pause()
    } else {
      this.off = Math.min(1, this.off + dt / OFF_S)
      this.v = PACE * this.off * this.off * (3 - 2 * this.off)
      this.phase += dt * (this.v / PACE) * ((RPM * FULL) / 60)
    }
    this.s += this.v * dt
    if (!this.road.loop && this.s > this.road.len - 200) this.s = this.home
    this.world.mark(this.s, WATTS, this.zone)
  }

  private draw(dt: number): void {
    const { world, figure } = this
    const { life } = figure
    world.eye = this.film
    this.aim(dt)
    this.glide(dt)
    life.calm = 1
    life.regard = this.stand().looks ? this.regard() : null
    life.portrait = this.sits
    // How near they look: a long lens from far away shows as much as a short one from close by.
    const { h } = this.layout
    figure.from((h * this.now.far) / Math.exp(this.now.lens) / 0.65)
    world.work = { rpm: RPM, effort: 0.45 }
    world.frame(this.s, this.v, dt, this.time, 0, this.phase)
  }

  /** Too slow for a while: a plainer picture from here on. */
  private pace(dt: number): void {
    const f = this.frames
    // A window that was away is not slow.
    if (dt <= 0 || dt > 1) return
    f.n++
    f.s += dt
    if (f.s < 0.5) return
    f.slow = f.n / f.s < SLOW_FPS ? f.slow + f.s : 0
    f.n = f.s = 0
    if (f.slow < SLOW_S || this.level >= LEAST) return
    f.slow = 0
    this.world.setDetail(LEVELS[++this.level])
  }

  /** They sit for a portrait, in its own light. Only the paint for close by knows that light. */
  private get sits(): boolean {
    return this.view === 'face' && this.isFine
  }

  // --- the camera ---

  private stand(): Pick<Stand, 'looks'> {
    return this.view === 'page' ? { looks: true } : VIEWS[this.view]
  }

  /** Where the camera should be. */
  private goal(): Place {
    const { view, by } = this
    const { w, h, tall, picture: p, free } = this.layout
    if (view === 'page') {
      const { eye, at, fov } = SHOTS[tall ? 'tall' : 'wide']
      const mid: P3 = [0, 0.84, 0]
      const [dx, dy, dz] = [eye[0] - mid[0], eye[1] - mid[1], eye[2] - mid[2]]
      const far = Math.hypot(dx, dy, dz)
      const [x, y, z] = mid
      const [toX, toY, toZ] = at
      const lens = Math.log(p.h / 2 / Math.tan((fov * Math.PI) / 360))
      const part = { partX: -p.x / p.w, partY: (p.y + p.h - h) / p.h, partW: w / p.w, partH: h / p.h }
      return { turn: Math.atan2(dx, dz), rise: Math.asin(dy / far), far, x, y, z, toX, toY, toZ, lens, midX: p.x + p.w / 2, midY: p.y + p.h / 2, ...part }
    }
    const { turn, rise, far, at, fit } = VIEWS[view]
    const [x, y, z] = view === 'face' ? this.head() : at
    const meter = Math.min(free.w / fit[0], free.h / fit[1]) / 2
    const lens = Math.log(Math.max(1, meter * far))
    const part = { partX: 0, partY: 0, partW: 1, partH: 1 }
    return { turn: turn + by.turn, rise: rise + by.rise, far, x, y, z, toX: x, toY: y, toZ: z, lens, midX: free.x + free.w / 2, midY: free.y + free.h / 2, ...part }
  }

  /** The middle of their face, wherever riding puts it. */
  private head(): P3 {
    const d = this.figure.face(point).sub(this.world.rider.group.position)
    return [d.dot(right), d.y - 0.035, 0.04 - d.dot(front)]
  }

  private cut(): void {
    Object.assign(this.now, this.goal())
    for (const k of KEYS) this.speed[k] = 0
  }

  /** A spring that never overshoots: it leaves gently and lands gently. */
  private glide(dt: number): void {
    if (dt === 0) return
    const { now, speed } = this
    const to = this.goal()
    to.turn = now.turn + wrap(to.turn - now.turn)
    const e = Math.exp(-GLIDE * dt)
    for (const k of KEYS) {
      const d = now[k] - to[k]
      const c = speed[k] + GLIDE * d
      now[k] = to[k] + (d + c * dt) * e
      speed[k] = (speed[k] - GLIDE * c * dt) * e
    }
  }
  /** It is where it should be, to the eye. */
  private landed(): boolean {
    const { now } = this
    const to = this.goal()
    return Math.abs(now.midX - to.midX) + Math.abs(now.midY - to.midY) < 1.5 && Math.abs(now.lens - to.lens) < 0.004 && Math.abs(wrap(now.turn - to.turn)) < 0.004
  }

  /** The world's camera while they are looked at. */
  private readonly film = (camera: THREE.PerspectiveCamera, rider: THREE.Group) => {
    const { now, layout } = this
    const across = Math.cos(now.rise) * now.far
    const eye = this.put([now.x + Math.sin(now.turn) * across, now.y + Math.sin(now.rise) * now.far, now.z + Math.cos(now.turn) * across], rider, camera.position)
    eye.y = Math.max(eye.y, this.world.ground(eye.x, eye.z) + 0.3)
    camera.up.set(0, 1, 0)
    camera.lookAt(this.put([now.toX, now.toY, now.toZ], rider, point))
    camera.near = 0.3
    camera.fov = (Math.atan(layout.h / 2 / Math.exp(now.lens)) * 360) / Math.PI
    camera.setViewOffset(layout.w, layout.h, layout.w / 2 - now.midX, layout.h / 2 - now.midY, layout.w, layout.h)
    this.world.post.part.set(now.partX, now.partY, now.partW, now.partH)
  }

  /** Which way the camera is from them: radians to their left of straight ahead. */
  private regard(): number {
    const { now } = this
    const across = Math.cos(now.rise) * now.far
    return Math.atan2(-(now.x + Math.sin(now.turn) * across), -(now.z + Math.cos(now.turn) * across))
  }

  /** Sets `front` and `right` to the way they ride. In a bend the camera follows a moment later. dt 0: at once. */
  private aim(dt: number): void {
    const h = this.road.at(this.s, this.here)
    this.heading += wrap(Math.atan2(h.dz, h.dx) - this.heading) * (dt ? 1 - Math.exp(-dt * FOLLOW) : 1)
    front.set(Math.cos(this.heading), 0, Math.sin(this.heading))
    right.set(-front.z, 0, front.x)
  }
  private put([x, y, z]: P3, rider: THREE.Group, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(rider.position).addScaledVector(right, x).addScaledVector(front, -z).setY(rider.position.y + y)
  }
}

/** The way from the rider to a camera: radians to their left of straight ahead. */
const gaze = (eye: P3) => Math.atan2(-eye[0], -eye[2])

function copy(from: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = from.width
  c.height = from.height
  c.getContext('2d')?.drawImage(from, 0, 0)
  return c
}
