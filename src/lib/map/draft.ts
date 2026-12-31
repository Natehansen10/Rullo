/**
 * The road being planned: its stops, every step back, and the piece of land on
 * the table. It lives outside the page, so Back from the ride finds the plan
 * as it was left. Nothing here touches the ride or the trainer.
 */
import { HILLS, hillsOf, readAsk, type Ask, type Hills, type Nudge } from './ask'
import { metersBetween, type Place } from './geo'
import { groundAround } from './heights'
import { anotherWayHome, evenly, feetPerMile, groundRoad, lengthM, loopFrom, loopLike, roadThrough, type PlannedRoad, type Round } from './plan'
import { RouteError, waitMs } from './route'
import type { SentRoad } from './link'
import { findPlaces } from './search'
import { cafesAlong, mapAround, type MapName } from './tiles'
import type { PlannerArea } from '../../world/planner'

export interface Stop extends Place {
  name?: string
}
/** How the road gets home: not at all, the same way, or by other roads. */
export type Home = null | 'same' | 'other'

export interface Draft {
  stops: Stop[]
  home: Home
  /** Made to a length: Another loop turns it. */
  loop: { miles: number; turn: number } | null
  /** How hilly it was asked to be, or null when nobody said. */
  hills?: Hills | null
  /** The cafe on the way, when one was asked for. */
  coffee?: Stop | null
  name: string | null
  /** As the route finder gave it, there and back. Null until there are two stops. */
  line: Place[] | null
  road: PlannedRoad | null
  /** Pulled into shape by hand: the land stays where the rider has it. */
  pulled?: boolean
}
const EMPTY: Draft = { stops: [], home: null, loop: null, name: null, line: null, road: null }

/** Half the width of the land on the table, meters. */
const SIZES_M = [4_000, 8_000, 14_000, 20_000, 32_000, 52_000, 85_000, 140_000, 230_000]
const FIRST_M = 20_000
/** A place this far from the plan starts a new plan. */
const FAR_M = 300_000
const HISTORY = 40
const NO_LAND = 'The land did not load. Check your connection and try again.'
const SHUT = 'Uses a road that is closed to bikes right now. Indoors it is open.'
const NO_ROADS = 'The roads did not load. You can still search and plan.'
/** A cafe this close to the road is on the way. */
const NEAR_CAFE_M = 150
/** Asked for by words with no length: this many miles. */
const USUAL_MI = 20
/** The last place planned around, in this browser only: it is never put in an account or a backup. */
const AT_KEY = 'ww.planAt'
/** Mount Timpanogos, Utah, until the rider goes somewhere. */
const FIRST: Place = { lat: 40.39, lon: -111.645 }

export interface PlanState {
  draft: Draft
  canUndo: boolean
  /** The route finder is working. */
  busy: boolean
  /** Land on the way, 0 to 1, or null. */
  loading: number | null
  area: PlannerArea | null
  /** Something went wrong, in words for the rider. */
  message: string | null
  names: MapName[]
  /** The road is being pulled. `live` is what it would be, or null before the first answer; `stuck`: no road goes to the hand. */
  pull: { live: Draft | null; stuck: boolean } | null
}

export interface Held {
  kind: 'stop' | 'road'
  /** Which stop, or how far along the road in its points. */
  index: number
}
/** One pull, from picking the road up to letting it go. */
interface Pull {
  base: Draft
  held: Held
  /** Where the hand is, and the last place asked about. */
  want: Place
  asked: Place | null
  got: { at: Place; draft: Draft; shut: boolean } | null
  error: RouteError | null
  /** Let go: the next answer for that place is the road. */
  dropped: boolean
  /** The server gave no answer: nothing more is asked until the hand lets go. */
  quiet: boolean
  running: boolean
  job: AbortController
}

/** The stops where the road really passes, so a pin never stands in a field beside it. The first and last stay at its ends. */
function onRoad(stops: Stop[], road: Place[]): Stop[] {
  const closed = stops.length > 2 && metersBetween(stops[0], stops[stops.length - 1]) < 50
  const start = { ...stops[0], ...road[0] }
  let from = 0
  return stops.map((p, i) => {
    if (i === 0 || (closed && i === stops.length - 1)) return start
    let near = Infinity
    let at = from
    for (let k = from; k < road.length; k++) {
      const m = metersBetween(road[k], p)
      if (m < near - 1) (near = m), (at = k)
      // The road came past it. It may come past again on the way home.
      if (near < 60 && m > near + 400) break
    }
    from = at
    return { ...p, ...road[at] }
  })
}

class PlanStore {
  private history: Draft[] = [EMPTY]
  private state: PlanState = { draft: EMPTY, canUndo: false, busy: false, loading: null, area: null, message: null, names: [], pull: null }
  private readonly listeners = new Set<() => void>()
  /** The road being worked out goes where bikes may not go outside right now. */
  private shut = false
  /** What to tell the rider about the road being worked out, once it is there. */
  private said: string | null = null
  private job: AbortController | null = null
  private landJob: AbortController | null = null
  private pulling: Pull | null = null
  /** The road that came in a link, so opening the page again does not fetch it twice. */
  private came: { code: string; draft: Draft } | null = null
  /** Set when a road on the page was saved, so it is saved once. */
  readonly saved = new WeakMap<PlannedRoad, string>()

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  get = () => this.state
  private set(p: Partial<PlanState>) {
    const draft = this.history[this.history.length - 1]
    this.state = { ...this.state, ...p, draft, canUndo: this.history.length > 1 }
    this.listeners.forEach((fn) => fn())
  }
  say(message: string | null) {
    this.set({ message })
  }

  /** The page opened: put some land on the table. */
  open() {
    if (this.state.area || this.landJob) return
    let at = { ...FIRST, halfM: FIRST_M }
    try {
      const v = JSON.parse(localStorage.getItem(AT_KEY) ?? 'null') as Partial<typeof at> | null
      if (v && Math.abs(v.lat ?? 99) < 84 && Math.abs(v.lon ?? 999) <= 180 && SIZES_M.includes(v.halfM ?? 0)) at = v as typeof at
    } catch {
      // Unreadable: the first place.
    }
    void this.land(at, at.halfM)
  }

  /** Brings a piece of land. The old one stays until the new one is here. */
  async land(center: Place, halfM: number): Promise<void> {
    this.landJob?.abort()
    const job = (this.landJob = new AbortController())
    // What was said about the road stays; only an older word about the land goes.
    const keep = () => (this.state.message === NO_LAND || this.state.message === NO_ROADS ? null : this.state.message)
    this.set({ loading: 0, message: keep() })
    try {
      const [ground, map] = await Promise.all([
        groundAround(center, halfM, 1024, { signal: job.signal, onProgress: (v) => job === this.landJob && this.set({ loading: v }) }),
        mapAround(center, halfM, job.signal).catch((err) => {
          job.signal.throwIfAborted()
          console.error('Map:', err)
          return null
        }),
      ])
      if (job !== this.landJob) return
      this.landJob = null
      try {
        localStorage.setItem(AT_KEY, JSON.stringify({ lat: center.lat, lon: center.lon, halfM }))
      } catch {
        // It opens on the first place next time.
      }
      this.set({ area: { center, halfM, ground, map }, loading: null, names: map?.names ?? [], message: map ? keep() : NO_ROADS })
    } catch (err) {
      if (job !== this.landJob) return
      this.landJob = null
      console.error('Land:', err)
      this.set({ loading: null, message: NO_LAND })
    }
  }

  /** Makes sure all of these places are on the table. */
  private around(points: Place[], pad: number) {
    const { area } = this.state
    if (!this.landJob && area && points.every((p) => metersBetween(area.center, p) < area.halfM * 0.94)) return
    let n = -90
    let s = 90
    const lon0 = points[0].lon
    let e = -999
    let w = 999
    for (const p of points) {
      n = Math.max(n, p.lat)
      s = Math.min(s, p.lat)
      const d = ((p.lon - lon0 + 540) % 360) - 180
      e = Math.max(e, d)
      w = Math.min(w, d)
    }
    const center = { lat: (n + s) / 2, lon: ((((lon0 + (e + w) / 2 + 540) % 360) + 360) % 360) - 180 }
    const far = points.reduce((m, p) => Math.max(m, metersBetween(center, p)), 0)
    void this.land(center, SIZES_M.find((x) => x >= far * pad) ?? SIZES_M[SIZES_M.length - 1])
  }

  /** More land, or less of it closer up. */
  resize(way: 1 | -1, at: Place) {
    const { area } = this.state
    if (!area || this.landJob) return
    const next = SIZES_M[SIZES_M.indexOf(area.halfM) + way]
    if (!next) return
    // Going out keeps the plan in the middle; going in goes to where the rider points.
    void this.land(way === 1 ? area.center : at, next)
  }
  canResize(way: 1 | -1): boolean {
    return !!this.state.area && SIZES_M[SIZES_M.indexOf(this.state.area.halfM) + way] !== undefined
  }

  private push(d: Draft) {
    this.history = [...this.history, d].slice(-HISTORY)
    this.set({ busy: false, message: null, pull: null })
  }

  /** What a place is called: its own name, or the town it is in. */
  nameAt(p: Stop): string | null {
    if (p.name) return p.name
    let best: MapName | null = null
    let near = 7000
    for (const n of this.state.names) {
      if (n.kind !== 'town') continue
      // A bigger town counts from a little further away.
      const d = metersBetween(n, p) * (n.rank < 200 ? 0.6 : 1)
      if (d < near) {
        near = d
        best = n
      }
    }
    return best?.name ?? null
  }
  private nameFor(d: Pick<Draft, 'stops' | 'home'>): string {
    const a = this.nameAt(d.stops[0])
    const last = d.stops[d.stops.length - 1]
    const closed = metersBetween(d.stops[0], last) < 50
    // A loop is named for its start; the way round is on the land to see.
    if (closed || d.home === 'other') return a ? `${a} loop` : 'My loop'
    const b = this.nameAt(last)
    if (!a || !b) return a || b ? `Out from ${a ?? b}` : 'My road'
    if (a === b) return `Around ${a}`
    return `${a} to ${b}${d.home === 'same' ? ' and back' : ''}`
  }

  /** Everything the page shows of a plan, from its line. */
  private async whole(d: Omit<Draft, 'road'>, signal: AbortSignal): Promise<Draft> {
    const road = d.line ? await groundRoad(d.line, signal) : null
    const stops = road ? onRoad(d.stops, road.points) : d.stops
    const cup = d.coffee
    const coffee = cup && !road?.points.some((p) => metersBetween(p, cup) < NEAR_CAFE_M) ? null : cup
    return { ...d, stops, coffee, name: d.name ?? (road ? this.nameFor({ ...d, stops }) : null), road }
  }
  /** Drops whatever is being worked out. */
  private halt() {
    this.job?.abort()
    this.job = null
    this.pulling?.job.abort()
    this.pulling = null
  }

  /** One change to the plan, worked out and then shown. A newer change takes the place of one still being worked out. */
  private async change(work: (signal: AbortSignal) => Promise<Omit<Draft, 'road'>>): Promise<void> {
    this.halt()
    const job = (this.job = new AbortController())
    this.set({ busy: true, message: null, pull: null })
    this.shut = false
    this.said = null
    try {
      const d = await this.whole({ ...(await work(job.signal)), pulled: false }, job.signal)
      if (job !== this.job) return
      const { road } = d
      if (road && d.loop && d.hills && !this.said) {
        const is = hillsOf(feetPerMile(road))
        if (is !== d.hills) this.said = `The ${d.hills === 'flat' ? 'flattest' : d.hills === 'hilly' ? 'hilliest' : 'closest'} ride Rullo found from there.`
      }
      const shut = this.shut
      const said = this.said
      this.push(d)
      if (shut) this.say(SHUT)
      else if (said) this.say(said)
      if (road) this.around(road.points.filter((_, i) => i % 50 === 0), 1.18)
    } catch (err) {
      if (job !== this.job) return
      if (!(err instanceof RouteError)) console.error('Plan:', err)
      this.set({ busy: false, message: err instanceof RouteError ? err.message : 'That did not work. Try again.' })
    }
  }

  private async lineFor(stops: Stop[], home: Home, signal: AbortSignal, hills?: Hills | null, was = 0): Promise<Place[] | null> {
    if (stops.length < 2) return null
    const { line: out, shut } = await roadThrough(stops, signal, hills, was)
    this.shut = shut
    if (home === 'same') return [...out, ...out.slice(0, -1).reverse()]
    if (home === 'other') return [...out, ...(await anotherWayHome(out, signal)).slice(1)]
    return out
  }

  /** A stop at the end. The first one is the start. */
  add(p: Stop): void {
    const d = this.state.draft
    const last = d.stops[d.stops.length - 1]
    if (last && metersBetween(last, p) > FAR_M) {
      this.clear()
      return this.add(p)
    }
    if (!last) {
      this.halt()
      this.push({ ...EMPTY, stops: [p] })
      return this.around([p], 1)
    }
    if (metersBetween(last, p) < 80) return
    const stops = [...d.stops, p]
    void this.change(async (signal) => ({ stops, home: null, loop: null, name: null, line: await this.lineFor(stops, null, signal) }))
  }

  /** The stops with one of them moved, or with a new one where the road was pulled to. */
  private moved(d: Draft, held: Held, p: Place): { stops: Stop[]; home: Home } | null {
    let stops = [...d.stops]
    if (held.kind === 'stop') {
      if (!stops[held.index]) return null
      const closed = stops.length > 2 && metersBetween(stops[0], stops[stops.length - 1]) < 1
      stops[held.index] = p
      if (closed && (held.index === 0 || held.index === stops.length - 1)) stops[0] = stops[stops.length - 1] = p
      return { stops, home: d.home }
    }
    if (!d.road) return null
    const pts = d.road.points
    // Which stops lie before the place it was picked up at.
    let after = 0
    let from = 0
    for (let k = 1; k < stops.length; k++) {
      let near = Infinity
      let at = from
      for (let i = from; i < pts.length; i++) {
        const m = metersBetween(pts[i], stops[k])
        if (m < near - 1) (near = m), (at = i)
        if (near < 60 && m > near + 400) break
      }
      if (at > held.index) break
      after = k
      from = at
    }
    // Pulled on the way home: the way home is now the rider's own.
    if (d.home && after === stops.length - 1) return { stops: [...stops, p, { ...stops[0] }], home: null }
    stops = [...stops.slice(0, after + 1), p, ...stops.slice(after + 1)]
    return { stops, home: d.home }
  }

  /** The hand moved with a stop or the road in it. The road follows as fast as the route finder may be asked. */
  pull(held: Held, p: Place): void {
    const base = this.state.draft
    if (!base.road) return
    if (!this.pulling) {
      this.halt()
      this.pulling = { base, held, want: p, asked: null, got: null, error: null, dropped: false, quiet: false, running: false, job: new AbortController() }
      this.set({ busy: false, message: null, pull: { live: null, stuck: false } })
    }
    this.pulling.want = p
    void this.follow(this.pulling)
  }

  /** The hand let go. Null: off the land, so the road springs back. */
  drop(held: Held, p: Place | null): void {
    const d = this.state.draft
    if (!p) {
      if (!this.pulling) return
      this.halt()
      return this.set({ busy: false, pull: null })
    }
    if (!d.road) {
      const next = this.moved(d, held, p)
      if (!next) return
      this.halt()
      return this.push({ ...EMPTY, stops: next.stops })
    }
    this.pull(held, p)
    const q = this.pulling
    if (!q) return
    q.dropped = true
    this.set({ busy: true })
    // An answer about somewhere else is no use any more.
    if (q.running && q.asked && !this.near(q.asked, p)) q.job.abort()
    void this.follow(q)
  }

  /** Too close together to ask about both. */
  private near(a: Place, b: Place): boolean {
    return metersBetween(a, b) < Math.max(25, (this.state.area?.halfM ?? 0) * 0.004)
  }

  /** Asks about where the hand is, one question at a time, until there is nothing new to ask. */
  private async follow(q: Pull): Promise<void> {
    if (q.running || (q.quiet && !q.dropped)) return
    q.running = true
    while (q === this.pulling && !(q.asked && this.near(q.asked, q.want))) {
      if (q.job.signal.aborted) q.job = new AbortController()
      const { signal } = q.job
      try {
        // Wait first, then ask: by then the hand has moved on.
        const wait = waitMs()
        if (wait) await new Promise((r) => setTimeout(r, wait))
        if (q !== this.pulling) return
        const at = (q.asked = q.want)
        const { base } = q
        const next = this.moved(base, q.held, at)
        if (!next) break
        this.shut = false
        const line = await this.lineFor(next.stops, next.home, signal, base.hills, (base.road?.course.lengthM ?? 0) / (next.home ? 2 : 1))
        const shut = this.shut
        const draft = await this.whole({ ...next, hills: base.hills, coffee: base.coffee, loop: null, name: base.loop ? base.name : null, line, pulled: true }, signal)
        if (q !== this.pulling) return
        q.got = { at, draft, shut }
        q.error = null
        this.set({ pull: { live: draft, stuck: false } })
      } catch (err) {
        if (q !== this.pulling) return
        // Let go somewhere else while this was on its way.
        if (signal.aborted) {
          q.asked = null
          continue
        }
        if (!(err instanceof RouteError)) console.error('Pull:', err)
        q.got = null
        q.error = err instanceof RouteError ? err : new RouteError('That did not work. Try again.')
        this.set({ pull: { live: null, stuck: true } })
        if (!q.error.noWay && !q.dropped) {
          q.quiet = true
          break
        }
      }
    }
    q.running = false
    if (q !== this.pulling || !q.dropped) return
    const { got, error } = q
    this.pulling = null
    if (!got) return this.set({ busy: false, pull: null, message: error?.message ?? null })
    this.push(got.draft)
    if (got.shut) this.say(SHUT)
    if (got.draft.road) this.around(got.draft.road.points.filter((_, i) => i % 50 === 0), 1.18)
  }

  setHome(home: Home) {
    const d = this.state.draft
    if (d.stops.length < 2) return
    void this.change(async (signal) => ({ ...d, loop: null, name: null, home, line: await this.lineFor(d.stops, home, signal, d.hills) }))
  }

  /** A loop of about this many miles from the start. Asked again, it leaves another way. */
  loop(miles: number) {
    const d = this.state.draft
    const start = d.stops[0]
    if (!start) return
    if (d.hills) return void this.make(start, miles, d.hills, !!d.coffee, d.loop?.miles === miles ? d.loop.turn + 1 : 0)
    const turn = d.loop?.miles === miles ? d.loop.turn + 1 : 0
    void this.change(async (signal) => {
      const { stops, line } = await loopFrom(start, miles, turn, signal)
      const own: Stop[] = [start, ...stops.slice(1, -1), start]
      return { stops: own, home: null, loop: { miles, turn }, name: this.nameFor({ stops: own, home: null }), line }
    })
  }

  /** A loop with a length and hills, and a coffee on the way if there is one. */
  private make(from: Stop | ((signal: AbortSignal) => Promise<Stop>), miles: number, hills: Hills | null, coffee: boolean, turn: number): Promise<void> {
    return this.change(async (signal) => {
      const start = typeof from === 'function' ? await from(signal) : from
      const { area } = this.state
      let got: Round
      if (hills) {
        // The land near the start says which ways are flat before the route finder is asked.
        const wide = Math.min(140_000, miles * 1609 * 0.36)
        const have = area && metersBetween(area.center, start) + wide < area.halfM
        const ground = have ? area.ground : await groundAround(start, wide, 512, { signal })
        got = await loopLike(start, miles, hills, turn, ground, signal)
      } else got = await loopFrom(start, miles, turn, signal)
      const stops: Stop[] = got.back ? [start, got.stops[1]] : [start, ...got.stops.slice(1, -1), start]
      return this.withCoffee({ stops, home: got.back ? 'same' : null, hills, loop: { miles, turn }, name: null, line: got.line }, coffee, signal)
    })
  }

  /** Puts a cafe on the way: one the road already passes near halfway, or a short way off it. */
  private async withCoffee(d: Omit<Draft, 'road'>, want: boolean, signal: AbortSignal): Promise<Omit<Draft, 'road'>> {
    if (!want || !d.line) return { ...d, coffee: null }
    const pts = evenly(d.line)
    const from = Math.floor(pts.length * 0.12)
    const mid = pts.slice(from, Math.ceil(pts.length * 0.9))
    let cafes
    try {
      cafes = await cafesAlong(mid, signal)
    } catch (err) {
      signal.throwIfAborted()
      console.error('Cafes:', err)
      this.said = 'The map of cafes did not load, so this road has no coffee stop yet.'
      return { ...d, coffee: null }
    }
    let best: { cafe: Stop; k: number; off: number } | null = null
    let least = Infinity
    for (const cafe of cafes) {
      let off = Infinity
      let k = 0
      for (let i = 0; i < mid.length; i += 5) {
        const m = metersBetween(mid[i], cafe)
        if (m < off) (off = m), (k = from + i)
      }
      // On the road wins over off it; then the nearest to halfway.
      const cost = Math.abs(k / pts.length - 0.5) + (off < NEAR_CAFE_M * 0.8 ? 0 : 1 + off / 1000)
      if (off < 1500 && cost < least) (least = cost), (best = { cafe, k, off })
    }
    if (!best) {
      this.said = 'No cafe on the map along this road.'
      return { ...d, coffee: null }
    }
    if (best.off < NEAR_CAFE_M * 0.8) return { ...d, coffee: best.cafe }
    // Go by the cafe: between the stops on each side of it.
    const stops = [...d.stops]
    let k = 1
    let at = 0
    for (; k < stops.length - 1; k++) {
      let near = Infinity
      for (let i = at; i < pts.length; i += 5) {
        const m = metersBetween(pts[i], stops[k])
        if (m < near) (near = m), (at = i)
      }
      if (at > best.k) break
    }
    stops.splice(k, 0, best.cafe)
    try {
      const line = await this.lineFor(stops, d.home, signal, d.hills)
      if (line && lengthM(line) < lengthM(d.line) + 6000) return { ...d, stops, line, coffee: best.cafe }
    } catch (err) {
      if (!(err instanceof RouteError)) throw err
    }
    this.said = 'No cafe on the map along this road.'
    return { ...d, coffee: null }
  }

  /** A place by name: one on the land first, then the search. The last words go one by one until something is there. */
  private async placeNamed(text: string, signal: AbortSignal, near?: Place): Promise<Stop> {
    let words = text.split(/\s+/)
    for (let tries = 0; tries < 3 && words.length; tries++) {
      const q = words.join(' ')
      const here = this.state.names.find((n) => n.name.toLowerCase() === q.toLowerCase())
      if (here) return { lat: here.lat, lon: here.lon, name: here.name }
      let found
      try {
        found = await findPlaces(q, signal)
      } catch {
        signal.throwIfAborted()
        throw new RouteError('The search did not answer. Try again, or tap the land.')
      }
      const hit = near ? [...found].sort((a, b) => (metersBetween(a, near) < FAR_M ? 0 : 1) - (metersBetween(b, near) < FAR_M ? 0 : 1))[0] : found[0]
      if (hit) return { lat: hit.lat, lon: hit.lon, name: hit.name }
      words = words.slice(0, -1)
    }
    throw new RouteError(`Nothing found for ${text}. Check the name, or tap the land.`)
  }

  /**
   * A ride in words. A whole one is made from new; one or two words change the ride on the page.
   * `here`: finds where the rider is, only when they say so. False: the words are only the name of a place.
   */
  ask(text: string, here: () => Promise<Place>): Ask | false {
    const a = readAsk(text)
    const d = this.state.draft
    if (a.place) return false
    if (!a.bits.length) {
      this.say('Say how far, how hilly and from where, like "flat 20 miles from Provo".')
      return a
    }
    const named = async (name: string, signal: AbortSignal, near?: Place): Promise<Stop> => {
      if (name !== 'here') return this.placeNamed(name, signal, near)
      try {
        return { ...(await here()), name: undefined }
      } catch {
        throw new RouteError('Your place did not come through. Allow it in the browser, or name a town.')
      }
    }
    const start = d.stops[0]
    if (!a.from && !start) {
      this.say('Say where to start too, like "from Provo".')
      return a
    }
    // From one place to another, or by way of some.
    if (a.to || a.via.length) {
      const { hills, coffee } = a
      void this.change(async (signal) => {
        const stops: Stop[] = [a.from ? await named(a.from, signal) : start]
        for (const v of [...a.via, ...(a.to ? [a.to] : [])]) stops.push(await named(v, signal, stops[0]))
        for (let i = 1; i < stops.length; i++) if (metersBetween(stops[i - 1], stops[i]) > FAR_M) throw new RouteError(`${stops[i].name ?? 'That'} is too far from ${stops[i - 1].name ?? 'the start'} for one ride.`)
        if (!a.to) stops.push(stops[0])
        const home: Home = a.to && a.shape === 'back' ? 'same' : a.to && a.shape === 'loop' ? 'other' : null
        return this.withCoffee({ stops, home, loop: null, hills, name: null, line: await this.lineFor(stops, home, signal, hills) }, !!coffee, signal)
      })
      return a
    }
    if (a.from || !d.road) {
      const from = a.from
      void this.make(from ? (signal) => named(from, signal) : start, a.miles ?? d.loop?.miles ?? USUAL_MI, a.hills, !!a.coffee, 0)
      return a
    }
    // A change to the ride on the page.
    if (!a.miles && !a.hills && a.nudges.every((n) => n === 'around')) {
      const closed = d.stops.length > 2 && metersBetween(start, d.stops[d.stops.length - 1]) < 50
      if (a.nudges.length) this.flip()
      else if (a.shape === 'back') this.setHome('same')
      else if (a.shape === 'way') this.setHome(null)
      else if (a.shape === 'loop' && !closed) this.setHome('other')
      else if (a.coffee !== null) this.reshape({ coffee: a.coffee })
      return a
    }
    this.reshape({ miles: a.miles ?? undefined, hills: a.hills ?? undefined, coffee: a.coffee ?? undefined, nudges: a.nudges })
    return a
  }

  /** The ride on the page with something about it changed: a word of its sentence, or a nudge. */
  reshape(to: { miles?: number; hills?: Hills; coffee?: boolean; nudges?: Nudge[] }) {
    const d = this.state.draft
    if (!d.road) return
    const nudges = to.nudges ?? []
    const coffee = to.coffee ?? !!d.coffee
    if (!to.miles && !to.hills && !nudges.length) {
      if (!coffee) return this.push({ ...d, coffee: null })
      return void this.change((signal) => this.withCoffee(d, true, signal))
    }
    const is = hillsOf(feetPerMile(d.road))
    if (!d.loop && (to.miles || nudges.some((n) => n === 'shorter' || n === 'longer'))) return this.say('This road goes where you sent it. Drag it, or one of its stops, to change how far it goes.')
    let far = to.miles ?? d.loop?.miles ?? 0
    let k = HILLS.indexOf(to.hills ?? is)
    let turn = 0
    const again = () => (turn = (d.loop?.turn ?? 0) + 1)
    for (const n of nudges) {
      if (n === 'shorter') far = Math.max(5, Math.round(far * 0.75))
      else if (n === 'longer') far = Math.round(far * 1.3)
      else if (n === 'another') again()
      else if (n === 'flatter') k === 0 ? again() : k--
      else if (n === 'hillier') k === 2 ? again() : k++
    }
    const hills = HILLS[k]
    if (d.loop) return void this.make(d.stops[0], far, hills, coffee, turn)
    // The same ends by flatter or hillier roads.
    const was = d.road
    void this.change(async (signal) => {
      const line = await this.lineFor(d.stops, d.home, signal, hills)
      if (line && Math.abs(lengthM(line) - was.course.lengthM) < 300 && is !== hills) this.said = 'There is no other road for that between these stops. Pull it where you want it.'
      return this.withCoffee({ ...d, loop: null, hills, line }, coffee, signal)
    })
  }

  /** The same road the other way round. */
  flip() {
    const d = this.state.draft
    if (!d.line) return
    const line = [...d.line].reverse()
    const closed = metersBetween(line[0], line[line.length - 1]) < 60
    // A one-way ride starts at the other end. A round trip keeps its start.
    const stops = closed && d.home ? [d.stops[0], ...d.stops.slice(1).reverse()] : [...d.stops].reverse()
    void this.change(async () => ({ ...d, stops, name: closed ? d.name : null, line }))
  }

  /** A road from a friend's link. Nothing is looked up but the ground under it. */
  async receive(code: string, r: SentRoad): Promise<void> {
    if (this.came?.code === code && this.came.draft === this.state.draft) return this.open()
    const before = this.state.draft
    await this.change(async () => ({ stops: r.stops, home: r.home, coffee: r.coffee, loop: null, name: r.name || null, line: r.line }))
    if (this.state.draft !== before) this.came = { code, draft: this.state.draft }
    // It did not come: some land to look at all the same.
    else if (!this.state.busy) this.open()
  }

  /** Straight to a known ride. */
  take(stops: Stop[], name: string, home: Home = null) {
    this.halt()
    this.around(stops, 1.35)
    void this.change(async (signal) => ({ stops, home, loop: null, name, line: await this.lineFor(stops, home, signal) }))
  }

  undo() {
    this.halt()
    if (this.history.length > 1) this.history = this.history.slice(0, -1)
    this.set({ busy: false, message: null, pull: null })
  }
  clear() {
    this.halt()
    this.history = [EMPTY]
    this.set({ busy: false, message: null, pull: null })
  }
  rename(name: string) {
    const d = this.state.draft
    if (!d.road || !name.trim()) return
    this.history = [...this.history.slice(0, -1), { ...d, name: name.trim().slice(0, 80) }]
    this.set({})
  }
}

export const planStore = new PlanStore()
