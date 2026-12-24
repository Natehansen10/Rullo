/**
 * The riding world on the page: one canvas, one world, one loop. Loaded only
 * when the world is first shown (see RideWorld), so the other tabs never pay
 * for the 3D code.
 *
 * It outlives the Ride tab on purpose: a rider who looks at another tab mid
 * ride comes back to the world as it was, not to a loading screen. It stops
 * drawing while it is away, and after AWAY_MS it is thrown out.
 *
 * It only reads the ride. Nothing here can reach the trainer.
 */
import type { Course } from '../lib/course'
import { Follower } from './follow'
import type { Light } from './light'
import { makeRoad, type Road } from './path'
import * as THREE from 'three'
import { World } from './world'
import type { LookName } from './looks'

/** Prototype switches: ?look=gold|print|night. */
const LOOK = (new URLSearchParams(location.search).get('look') as LookName) || 'gold'
interface Proto { hold: boolean; look: LookName; world?: World; stage?: unknown }
const proto: Proto = ((window as unknown as { __proto: Proto }).__proto = { hold: false, look: LOOK })

const AWAY_MS = 5 * 60_000
/** No frame for this long means the window was hidden, not slow. */
const AWAY_FRAME_MS = 3000
/** Under this many frames a second for a few seconds, the picture gets a little coarser. */
const SLOW_FPS = 42
/** Still under this at the coarsest: say so. */
const TOO_SLOW_FPS = 18

export interface StageEvents {
  /** Building the land: 0 to 1. */
  progress(share: number): void
  ready(): void
  /** The world cannot be drawn: no 3D graphics, or the browser took them away. */
  failed(err: unknown): void
  /** Even the coarsest picture is slow on this computer. Once per page. */
  slow(): void
}

class Stage {
  private canvas: HTMLCanvasElement | null = null
  private world: World | null = null
  private road: Road | null = null
  /** What the road was made from. Undefined: no road yet. Null: the free ride's road. */
  private course: Course | null | undefined
  private readonly follower = new Follower()
  private host: HTMLElement | null = null
  private events: StageEvents | null = null
  private observer: ResizeObserver | null = null
  private raf = 0
  private away: ReturnType<typeof setTimeout> | undefined
  /** Each fill has a number; a newer one makes the older one's result void. */
  private job = 0
  private ready = false
  private light: Light = 'golden'
  private cadence = 0
  private phase = 0
  private lastFrame = 0
  private lastS = 0
  private lastM = 0
  private v = 0

  private ratio = Math.min(window.devicePixelRatio || 1, 2)
  private quality = 1
  private frames = 0
  private framesS = 0
  private slowFor = 0
  private toldSlow = false

  /** Put the world on the page and start drawing. `rideM`: where the ride is, meters as the ride counts them. */
  show(host: HTMLElement, course: Course | null, rideM: number, light: Light, events: StageEvents): void {
    clearTimeout(this.away)
    this.host = host
    this.events = events
    this.light = light
    this.observer = new ResizeObserver(() => this.fit())
    this.observer.observe(host)
    if (this.world && this.canvas && this.course === course) {
      host.append(this.canvas)
      this.fit()
      if (this.ready) {
        this.catchUp(rideM)
        if (this.ready) events.ready()
      } else void this.fill(rideM)
      return
    }
    void this.open(course, rideM)
  }

  /** Take it off the page. It is kept for a while. */
  hide(): void {
    this.stop()
    this.observer?.disconnect()
    this.observer = null
    this.canvas?.remove()
    this.host = null
    this.events = null
    clearTimeout(this.away)
    this.away = setTimeout(() => this.dispose(), AWAY_MS)
  }

  /** The ride moved, or did not. Called on every snapshot. */
  private readonly marks: [number, number, THREE.Color][] = []
  mark(rideM: number, watts: number, color: string): void {
    if (!this.road) return
    const m: [number, number, THREE.Color] = [this.road.fromRide(rideM), watts, new THREE.Color(color)]
    this.marks.push(m)
    this.world?.mark(...m)
  }
  /** Rebuild in another look, where the ride is. */
  relook(look: LookName, rideM: number): Promise<void> {
    proto.look = look
    const c = this.course ?? null
    return this.open(c, rideM)
  }
  follow(rideM: number, cadenceRpm: number): void {
    this.cadence = cadenceRpm
    if (this.ready && !proto.hold && !this.follower.push(rideM, performance.now())) void this.fill(rideM)
  }

  /** The rider rode on while nothing was drawn (another tab, a hidden window): go on from where they are now. */
  private catchUp(rideM: number): void {
    if (!this.road || !this.follower.near(rideM)) {
      void this.fill(rideM)
      return
    }
    this.follower.reset(rideM, performance.now())
    this.lastS = this.road.fromRide(rideM)
    this.start()
  }

  setLight(light: Light): void {
    void this.light
    this.light = light
  }

  private async open(course: Course | null, rideM: number): Promise<void> {
    this.dispose()
    const job = ++this.job
    this.events?.progress(0)
    // Let the page draw the loading screen before the heavy part starts.
    await new Promise((r) => setTimeout(r, 30))
    if (job !== this.job || !this.host) return
    try {
      const canvas = document.createElement('canvas')
      canvas.setAttribute('aria-hidden', 'true')
      canvas.className = 'ww-world-canvas'
      canvas.addEventListener('webglcontextlost', this.lost)
      this.canvas = canvas
      this.road = makeRoad(course)
      this.course = course
      this.world = proto.world = new World(canvas, this.road, proto.look)
      proto.stage = this
      for (const [a, w, c] of this.marks) this.world.mark(a, w, c)
      this.world.quality = this.quality
      this.host.append(canvas)
      this.fit()
    } catch (err) {
      this.fail(err)
      return
    }
    await this.fill(rideM)
  }

  /** Build everything around a place, then go on from there. */
  private async fill(rideM: number): Promise<void> {
    const { world, road } = this
    if (!world || !road) return
    const job = ++this.job
    this.ready = false
    this.stop()
    this.events?.progress(0)
    try {
      const s = road.fromRide(rideM)
      const done = await world.fill(s, (p) => {
        if (job === this.job) this.events?.progress(p)
        return job === this.job
      })
      if (!done || job !== this.job) return
      this.follower.reset(rideM, performance.now())
      this.lastM = rideM
      this.lastS = s
      this.v = 0
      this.ready = true
      if (!this.host) return
      this.start()
      this.events?.ready()
    } catch (err) {
      if (job === this.job) this.fail(err)
    }
  }

  private fail(err: unknown): void {
    const { events } = this
    this.dispose()
    events?.failed(err)
  }

  private readonly lost = () => {
    // Our own dispose() gives the graphics back too; that one is not a failure.
    if (this.world) this.fail(new Error('The browser took the 3D graphics away.'))
  }

  private fit(): void {
    const { host, world } = this
    if (!host || !world || host.clientWidth === 0) return
    world.resize(host.clientWidth, host.clientHeight, this.ratio)
  }

  private start(): void {
    if (this.raf || !this.host || !this.ready) return
    this.lastFrame = performance.now()
    this.raf = requestAnimationFrame(this.loop)
  }

  private stop(): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  private readonly loop = (now: number) => {
    const { world, road } = this
    if (!world || !road) return
    if (proto.hold) {
      this.raf = 0
      return
    }
    this.raf = requestAnimationFrame(this.loop)
    const real = Math.max(0, now - this.lastFrame)
    this.lastFrame = now
    if (real > AWAY_FRAME_MS) {
      const m = this.follower.latest
      this.follower.reset(this.lastM, now)
      this.catchUp(m)
      return
    }
    const dt = Math.min(0.1, real / 1000)
    this.lastM = this.follower.step(now, real)
    const s = road.fromRide(this.lastM)
    if (dt > 0) this.v += ((s - this.lastS) / dt - this.v) * (1 - Math.exp(-dt * 4))
    this.lastS = s
    this.phase += (dt * this.cadence * Math.PI * 2) / 60
    try {
      world.frame(s, this.v, dt, now / 1000, Math.sin(this.phase) * Math.min(1, Math.max(0, this.v) / 4), this.phase)
    } catch (err) {
      this.fail(err)
      return
    }
    if (real < 500) this.pace(real / 1000)
  }

  /** Drops the size of the picture, then the grass, when the computer cannot keep up, so the ride stays smooth. */
  private pace(dt: number): void {
    this.frames++
    this.framesS += dt
    if (this.framesS < 2) return
    const fps = this.frames / this.framesS
    this.frames = this.framesS = 0
    if (fps >= SLOW_FPS) {
      this.slowFor = 0
      return
    }
    if (++this.slowFor < 2) return
    this.slowFor = 0
    if (this.ratio > 0.75) {
      this.ratio = Math.max(0.75, this.ratio * 0.8)
      this.fit()
    } else if (this.quality > 0.45) {
      this.quality -= 0.25
      if (this.world) this.world.quality = this.quality
    } else if (fps < TOO_SLOW_FPS && !this.toldSlow) {
      this.toldSlow = true
      this.events?.slow()
    }
  }

  private dispose(): void {
    this.job++
    this.stop()
    this.ready = false
    const { world, canvas } = this
    this.world = null
    this.canvas = null
    this.road = null
    this.course = undefined
    canvas?.removeEventListener('webglcontextlost', this.lost)
    canvas?.remove()
    world?.dispose()
  }
}

export const stage = new Stage()
