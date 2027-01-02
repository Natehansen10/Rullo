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
import { breathe } from '../lib/breathe'
import type { Course } from '../lib/course'
import { landInTime } from '../lib/map/aroundCourse'
import { Crank } from './figure/habits'
import { bring, roadShapes, type Shapes } from './figure/load'
import type { Dress } from './figure/look'
import type { FriendNow } from './friend'
import type { GhostLook } from './ghosts'
import { DETAILS, fitting, LAST_DETAIL, rememberDetail, rememberedDetail } from './detail'
import { Follower } from './follow'
import { makeRoad, type Road } from './path'
import * as THREE from 'three'
import type { Daylight } from '../lib/daylight'
import type { PastRide } from '../lib/chase'
import { prefersLessMotion } from '../lib/rideView'
import { World } from './world'

/** The longest the loading screen waits for the real land around the road. */
const LAND_WAIT_MS = 3000
/** And for the shapes of the rider. After that a plain one rides. */
const RIDER_WAIT_MS = 8000
const AWAY_MS = 5 * 60_000
/** No frame for this long means the window was hidden, not slow. */
const AWAY_FRAME_MS = 3000
/** Under this many frames a second for PATIENCE_S, the picture gets plainer, once, and stays so. */
const SLOW_FPS = 50
const PATIENCE_S = 6
/** When a better picture should take the graphics card no more than this share of what it may, for so long, the ride gets it. Well under, so a wood or a hill does not take it away again. */
const ROOM = 0.7
const ROOM_S = 10
/** A graphics card that needs less than this is not what is slow: a browser saving battery holds itself to 30 a second. */
const EASY_MS = 12
/** Still under this at the coarsest: say so. */
const TOO_SLOW_FPS = 18
/** What was out of sight at the start is made ready one thing at a time, this far apart. */
const WARM_EVERY_MS = 250
/** Frames the readout looks at: about the last 5 seconds. */
const TIMED = 300

/** What the hidden readout shows. */
export interface StageStats {
  fps: number
  /** The slowest 1 in 100 frames, as frames a second. */
  low: number
  width: number
  height: number
  /** 1 is everything, `levels` the least. */
  level: number
  levels: number
  /** Milliseconds a frame takes the graphics card (null: the browser does not say) and the processor. */
  gpuMs: number | null
  cpuMs: number
  gpu: string
  /** From opening the world to riding in it, milliseconds. */
  loadMs: number
}

export interface Meet {
  startM: number
  color: string
  mine: string
}

export interface StageEvents {
  /** Building the land: 0 to 1. */
  progress(share: number): void
  ready(): void
  /** The world cannot be drawn: no 3D graphics, or the browser took them away. */
  failed(err: unknown): void
  /** Even the coarsest picture is slow on this computer. Once per page. */
  slow(): void
}

/** Brings what a ride needs while the rider is still on another page. Nothing is started. */
export const ahead = (): void => bring('road')

/** The rider's shapes, asked for twice at most, or null when they are not here in time. */
async function riderInTime(): Promise<Shapes | null> {
  const late = new Promise<null>((r) => setTimeout(() => r(null), RIDER_WAIT_MS))
  try {
    const shapes = await Promise.race([roadShapes().catch(() => roadShapes()), late])
    if (!shapes) console.error('The rider did not load in time. The plain one rides.')
    return shapes
  } catch (err) {
    console.error('The rider did not load. The plain one rides:', err)
    return null
  }
}

class Stage {
  private canvas: HTMLCanvasElement | null = null
  private world: World | null = null
  private road: Road | null = null
  /** What the road was made from. Undefined: no road yet. Null: the free ride's road. */
  private course: Course | null | undefined
  private readonly follower = new Follower()
  /** The ride's moving time, seconds, played back exactly as late as its place is, so the past rides are where they were at that moment. */
  private readonly clock = new Follower()
  private elapsedS = 0
  private rivals: { ride: PastRide; look: GhostLook }[] = []
  private host: HTMLElement | null = null
  private events: StageEvents | null = null
  private observer: ResizeObserver | null = null
  private raf = 0
  private away: ReturnType<typeof setTimeout> | undefined
  /** Each fill has a number; a newer one makes the older one's result void. */
  private job = 0
  private ready = false
  private warmed = false
  private sized = ''
  private light: Daylight = 'day'
  /** A shared ride: where it starts, as the ride counts, and the two riders' colors. Null: riding alone. */
  private meet: Meet | null = null
  private met: Meet | null = null
  private friendNow: (Omit<FriendNow, 'place'> & { rideM: number }) | null = null
  private waiting = false
  private mine = ''
  private worn: { mine: Dress; friend: Dress | null } | null = null
  private cadence = 0
  /** Power as a share of FTP, or null when it is not known. */
  private effort: number | null = null
  private readonly crank = new Crank()
  /** What the computer on the bars says. */
  private told: [string, string] = ['--', '0:00']
  private dropping = false
  /** The ride so far, a reading every meter or more, to light the road again after the world is rebuilt. */
  private marks: { m: number; watts: number; color: THREE.Color }[] = []
  private readonly times = new Float32Array(TIMED)
  private timed = 0
  private lastFrame = 0
  private lastS = 0
  private lastM = 0
  private v = 0

  private readonly known = rememberedDetail()
  private level = this.known.level
  /** The plainest level that was too slow in a ride on this page, or -1. It is not tried again. */
  private fell = -1
  /** The level was picked by timing real frames. Once per page. */
  private tuned = false
  private cpu = 0
  private openedAt = 0
  private loadMs = 0
  private nextWarm = 0
  private frames = 0
  private framesS = 0
  private slowFor = 0
  private roomFor = 0
  private toldSlow = false

  /** Put the world on the page and start drawing. `rideM`: where the ride is, meters as the ride counts them. */
  show(host: HTMLElement, course: Course | null, rideM: number, light: Daylight, meet: Meet | null, events: StageEvents): void {
    clearTimeout(this.away)
    this.host = host
    this.events = events
    this.light = light
    this.meet = meet
    this.observer = new ResizeObserver(() => this.fit())
    this.observer.observe(host)
    if (this.world && this.canvas && this.course === course && this.world.style === light && (!meet || this.met?.startM === meet.startM)) {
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

  /** A reading of the ride, in the color of its zone, for the light it leaves. */
  mark(rideM: number, watts: number, color: string): void {
    const last = this.marks[this.marks.length - 1]
    if (last && last.m - rideM > 150) this.marks = []
    else if (last && rideM - last.m < 1) return
    const mark = { m: rideM, watts, color: new THREE.Color(color) }
    this.marks.push(mark)
    if (this.road) this.world?.mark(this.road.fromRide(rideM), watts, mark.color)
  }

  /** The ride moved, or did not. Called on every snapshot. effort: power as a share of FTP, or null when it is not known. */
  follow(rideM: number, cadenceRpm: number, elapsedS: number, effort: number | null): void {
    this.cadence = cadenceRpm
    this.effort = effort
    const now = performance.now()
    // Only with the place: the clock alone would run ahead of it between readings.
    if (this.ready && rideM !== this.follower.latest) {
      this.elapsedS = elapsedS
      if (!this.clock.push(elapsedS, now)) this.clock.reset(elapsedS, now)
    }
    if (this.ready && !this.follower.push(rideM, now)) void this.fill(rideM)
  }

  /** Past rides to ride along with, each with its look. An empty list: none. */
  race(rivals: { ride: PastRide; name: string; fact: string; color: string }[], elapsedS: number): void {
    this.elapsedS = elapsedS
    this.clock.reset(elapsedS, performance.now())
    this.rivals = rivals.map(({ ride, name, fact, color }) => ({ ride, look: { name, fact, color: new THREE.Color(color) } }))
    if (!this.world) return
    this.world.race(this.rivals.map((r) => r.look))
    this.nextWarm = 1
  }

  /** A shared ride: the friend as last heard, whether the two wait at the start line, and what the rider's own tag says there. */
  together(friend: (Omit<FriendNow, 'place'> & { rideM: number }) | null, waiting: boolean, mine: string): void {
    this.friendNow = friend
    this.waiting = waiting
    this.mine = mine
    // Before the first picture, so it opens on the line and does not swing there.
    if (this.world && !this.ready) this.world.director.atLine = waiting
  }

  /** What the rider wears, and the friend in a shared ride. */
  dress(mine: Dress, friend: Dress | null): void {
    this.worn = { mine, friend }
    this.world?.dress(mine, friend)
  }

  /** The computer on the bars shows what the page does. */
  say(watts: string, time: string): void {
    this.told = [watts, time]
    this.world?.rider.say(watts, time)
  }

  /** Swing round to see the road behind for a few seconds, or back again. */
  lookBack(): void {
    this.world?.director.lookBack()
  }

  /** The workout is done: send the rider off in style. */
  cheer(): void {
    if (this.ready) this.world?.cheer()
  }

  /** Come down from the sky onto the bike, once the world is ready. Does nothing when the computer asks for less motion. */
  drop(): void {
    this.dropping = true
    if (this.raf) this.land()
  }
  private land(): void {
    if (this.dropping) this.world?.director.drop()
    this.dropping = false
  }

  /** How it is running, or null when nothing is drawn. */
  stats(): StageStats | null {
    const { world, canvas } = this
    const n = Math.min(this.timed, TIMED)
    if (!world || !canvas || !this.raf || n < 30) return null
    const t = Array.from(this.times.subarray(0, n)).sort((a, b) => a - b)
    return {
      fps: (1000 * n) / t.reduce((a, b) => a + b, 0),
      low: 1000 / t[Math.min(n - 1, Math.floor(n * 0.99))],
      width: world.drawn.w,
      height: world.drawn.h,
      level: this.level + 1,
      levels: DETAILS.length,
      gpuMs: world.timer.ms,
      cpuMs: this.cpu,
      gpu: world.gpu(),
      loadMs: this.loadMs,
    }
  }

  /** The rider rode on while nothing was drawn (another tab, a hidden window): go on from where they are now. */
  private catchUp(rideM: number): void {
    if (!this.road || !this.follower.near(rideM)) {
      void this.fill(rideM)
      return
    }
    this.follower.reset(rideM, performance.now())
    this.clock.reset(this.elapsedS, performance.now())
    this.lastS = this.road.fromRide(rideM)
    this.start()
  }

  private async open(course: Course | null, rideM: number): Promise<void> {
    if (this.course !== undefined && this.course !== course) this.marks = []
    this.dispose()
    const job = ++this.job
    this.openedAt = performance.now()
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
      // Asked for when the road was picked. Not here yet: a moment more, then the land is made up. The ride goes on meanwhile.
      const coming = Promise.all([landInTime(course, LAND_WAIT_MS), riderInTime()])
      const way = makeRoad(course, true)
      const [real, shapes] = await coming
      if (job !== this.job || !this.host) return
      this.road = way
      this.course = course
      this.met = this.meet
      this.world = new World(canvas, this.road, this.light, this.meet && { at: this.road.fromRide(this.meet.startM), color: this.meet.color, mine: this.meet.mine }, real, shapes)
      this.world.rider.say(...this.told)
      if (this.worn) this.world.dress(this.worn.mine, this.worn.friend)
      this.world.director.atLine = this.waiting
      this.world.director.calm = prefersLessMotion()
      for (const k of this.marks) this.world.mark(this.road.fromRide(k.m), k.watts, k.color)
      this.world.setDetail(DETAILS[this.level])
      this.world.race(this.rivals.map((r) => r.look))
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
      const go = (p: number) => {
        if (job === this.job) this.events?.progress(p * 0.9)
        return job === this.job
      }
      const done = await world.fill(s, go, true)
      if (!done || job !== this.job) return
      if (!this.warmed) {
        await world.warm(true)
        if (job !== this.job) return
        this.warmed = true
        this.events?.progress(0.95)
        await this.tune(world, s, () => job === this.job)
        if (job !== this.job) return
        this.loadMs = performance.now() - this.openedAt
        this.nextWarm = performance.now() + WARM_EVERY_MS
      }
      this.follower.reset(rideM, performance.now())
      this.clock.reset(this.elapsedS, performance.now())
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

  /**
   * Draws real frames behind the loading screen and picks the most detail this computer has time for. It begins where the
   * last ride was and goes either way: something else may have kept the graphics card busy that time. From how slow one
   * level is it works out which one to try next.
   */
  private async tune(world: World, s: number, go: () => boolean): Promise<void> {
    if (this.tuned) return
    let thin = false
    // The plainest level that is too slow, and the best one that is not, as far as it knows.
    let slow = this.known.slow
    let fits = LAST_DETAIL + 1
    for (;;) {
      let cost = Infinity
      for (let i = 0; i < 4; i++) {
        const t0 = performance.now()
        world.frame(s, 0, 0, i / 60, 0)
        world.sync()
        // The first one is slow: the card wakes up, and new sizes are set up.
        if (i > 0) cost = Math.min(cost, performance.now() - t0)
        await breathe()
        if (!go()) return
        // Far too slow is plain to see at once.
        if (cost > DETAILS[this.level].most * 3 && cost < Infinity) break
      }
      const at = this.level
      if (cost <= DETAILS[at].most) fits = at
      else slow = at
      this.level = Math.min(fits, Math.max(slow + 1, fitting(at, cost)))
      // The grass is planted for the plainer one.
      thin ||= this.level < at
      world.setDetail(DETAILS[this.level])
      if (this.level === fits) break
    }
    this.tuned = true
    if (thin) {
      world.mow()
      if (!(await world.fill(s, go, true))) return
    }
    // A computer that is still painting faces is slower than it will be: the next ride times it again.
    if (this.level !== this.known.level && !world.painting) rememberDetail(this.level, this.known.slow)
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
    const w = host.clientWidth,
      h = host.clientHeight,
      size = `${w} ${h} ${window.devicePixelRatio}`
    if (this.sized === size) return
    this.sized = size
    world.resize(w, h, Math.min(window.devicePixelRatio || 1, 2))
  }

  private start(): void {
    if (this.raf || !this.host || !this.ready) return
    this.lastFrame = performance.now()
    this.timed = 0
    this.frames = this.framesS = this.slowFor = this.roomFor = 0
    this.land()
    this.raf = requestAnimationFrame(this.loop)
  }

  private stop(): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  private readonly loop = (now: number) => {
    const { world, road } = this
    if (!world || !road) return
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
    if (real > 0) this.times[this.timed++ % TIMED] = real
    const phase = this.crank.step(dt, this.cadence, world.rider.hold)
    // Before the draw, so the new size is drawn in this same frame.
    if (real < 500) this.pace(real / 1000)
    const played = this.clock.step(now, real) * 1000
    try {
      const t0 = performance.now()
      if (this.rivals.length) {
        const at = this.rivals.map((r) => r.ride.placeAt(played))
        world.pack(at.map((m) => (m === null ? null : road.fromRide(m))), this.rivals.map((r) => r.ride.cadenceAt(played)), s, dt, now / 1000)
      }
      const f = this.friendNow
      if (this.met) world.together(f && { ...f, place: road.fromRide(f.rideM) }, this.waiting, this.mine, s, this.v, dt, now / 1000)
      world.work = { rpm: this.cadence, effort: this.effort }
      world.frame(s, this.v, dt, now / 1000, Math.sin(phase) * Math.min(1, Math.max(0, this.v) / 4), phase)
      this.cpu += (performance.now() - t0 - this.cpu) * 0.05
    } catch (err) {
      this.fail(err)
      return
    }
    if (this.nextWarm && now > this.nextWarm) this.nextWarm = world.warmNext() ? now + WARM_EVERY_MS : 0
  }

  /**
   * Slow for a while: one level down. It goes up in a ride only when the graphics card has far more time than the picture
   * takes, as when another program that kept it busy is done, and never to a level that was too slow. So the picture does not swing.
   */
  private pace(dt: number): void {
    this.frames++
    this.framesS += dt
    if (this.framesS < 2) return
    const fps = this.frames / this.framesS
    this.frames = this.framesS = 0
    const gpu = this.world?.timer.ms ?? null
    if (fps >= SLOW_FPS || (gpu !== null && gpu < EASY_MS)) {
      this.slowFor = 0
      const to = gpu === null || fps < SLOW_FPS ? this.level : Math.max(this.fell + 1, fitting(this.level, gpu, ROOM))
      this.roomFor = to < this.level ? this.roomFor + 2 : 0
      if (this.roomFor >= ROOM_S) this.change(to)
      return
    }
    this.roomFor = 0
    this.slowFor += 2
    if (this.slowFor < PATIENCE_S) return
    this.slowFor = 0
    if (this.level < LAST_DETAIL) {
      this.fell = this.level
      this.change(this.level + 1)
    } else if (fps < TOO_SLOW_FPS && !this.toldSlow) {
      this.toldSlow = true
      this.events?.slow()
    }
  }

  private change(level: number): void {
    this.level = level
    this.roomFor = 0
    rememberDetail(level, this.fell)
    this.world?.setDetail(DETAILS[level])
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
    this.warmed = false
    this.sized = ''
    canvas?.removeEventListener('webglcontextlost', this.lost)
    canvas?.remove()
    world?.dispose()
  }
}

export const stage = new Stage()
