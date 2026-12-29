/**
 * The road being planned: its stops, every step back, and the piece of land on
 * the table. It lives outside the page, so Back from the ride finds the plan
 * as it was left. Nothing here touches the ride or the trainer.
 */
import { metersBetween, type Place } from './geo'
import { groundAround } from './heights'
import { anotherWayHome, groundRoad, loopFrom, roadThrough, type PlannedRoad } from './plan'
import { RouteError } from './route'
import { mapAround, type MapName } from './tiles'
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
  name: string | null
  /** As the route finder gave it, there and back. Null until there are two stops. */
  line: Place[] | null
  road: PlannedRoad | null
}
const EMPTY: Draft = { stops: [], home: null, loop: null, name: null, line: null, road: null }

/** Half the width of the land on the table, meters. */
const SIZES_M = [4_000, 8_000, 14_000, 20_000, 32_000, 52_000, 85_000, 140_000, 230_000]
const FIRST_M = 20_000
/** A place this far from the plan starts a new plan. */
const FAR_M = 300_000
const HISTORY = 40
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
  private state: PlanState = { draft: EMPTY, canUndo: false, busy: false, loading: null, area: null, message: null, names: [] }
  private readonly listeners = new Set<() => void>()
  /** The road being worked out goes where bikes may not go outside right now. */
  private shut = false
  private job: AbortController | null = null
  private landJob: AbortController | null = null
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
    this.set({ loading: 0, message: null })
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
      this.set({ area: { center, halfM, ground, map }, loading: null, names: map?.names ?? [], message: map ? null : 'The roads did not load. You can still search and plan.' })
    } catch (err) {
      if (job !== this.landJob) return
      this.landJob = null
      console.error('Land:', err)
      this.set({ loading: null, message: 'The land did not load. Check your connection and try again.' })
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
    this.set({ busy: false, message: null })
  }

  private nameAt(p: Stop): string | null {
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

  /** One change to the plan, worked out and then shown. A newer change takes the place of one still being worked out. */
  private async change(work: (signal: AbortSignal) => Promise<Omit<Draft, 'road'>>): Promise<void> {
    this.job?.abort()
    const job = (this.job = new AbortController())
    this.set({ busy: true, message: null })
    this.shut = false
    try {
      const d = await work(job.signal)
      const road = d.line ? await groundRoad(d.line, job.signal) : null
      if (job !== this.job) return
      if (road) d.stops = onRoad(d.stops, road.points)
      const shut = this.shut
      this.push({ ...d, name: d.name ?? (road ? this.nameFor(d) : null), road })
      if (shut) this.say('Uses a road that is closed to bikes right now. Indoors it is open.')
      if (road) this.around(road.points.filter((_, i) => i % 50 === 0), 1.18)
    } catch (err) {
      if (job !== this.job) return
      if (!(err instanceof RouteError)) console.error('Plan:', err)
      this.set({ busy: false, message: err instanceof RouteError ? err.message : 'That did not work. Try again.' })
    }
  }

  private async lineFor(stops: Stop[], home: Home, signal: AbortSignal): Promise<Place[] | null> {
    if (stops.length < 2) return null
    const { line: out, shut } = await roadThrough(stops, signal)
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
      this.job?.abort()
      this.push({ ...EMPTY, stops: [p] })
      return this.around([p], 1)
    }
    if (metersBetween(last, p) < 80) return
    const stops = [...d.stops, p]
    void this.change(async (signal) => ({ stops, home: null, loop: null, name: null, line: await this.lineFor(stops, null, signal) }))
  }

  /** A stop moved, or the road pulled over to a new place. `at`: how far along the road it was picked up, in its points. */
  move(held: { kind: 'stop' | 'road'; index: number }, p: Place) {
    const d = this.state.draft
    let stops = [...d.stops]
    let home = d.home
    if (held.kind === 'stop') {
      if (!stops[held.index]) return
      const closed = stops.length > 2 && metersBetween(stops[0], stops[stops.length - 1]) < 1
      stops[held.index] = p
      if (closed && (held.index === 0 || held.index === stops.length - 1)) stops[0] = stops[stops.length - 1] = p
      if (stops.length === 1) {
        this.job?.abort()
        return this.push({ ...EMPTY, stops })
      }
    } else {
      if (!d.road) return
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
      if (home && after === stops.length - 1) {
        // Pulled on the way home: the way home is now the rider's own.
        stops = [...stops, p, { ...stops[0] }]
        home = null
      } else stops.splice(after + 1, 0, p)
    }
    void this.change(async (signal) => ({ stops, home, loop: null, name: d.loop ? d.name : null, line: await this.lineFor(stops, home, signal) }))
  }

  setHome(home: Home) {
    const d = this.state.draft
    if (d.stops.length < 2) return
    void this.change(async (signal) => ({ ...d, loop: null, name: null, home, line: await this.lineFor(d.stops, home, signal) }))
  }

  /** A loop of about this many miles from the start. Asked again, it leaves another way. */
  loop(miles: number) {
    const d = this.state.draft
    const start = d.stops[0]
    if (!start) return
    const turn = d.loop?.miles === miles ? d.loop.turn + 1 : 0
    void this.change(async (signal) => {
      const { stops, line } = await loopFrom(start, miles, turn, signal)
      const own: Stop[] = [start, ...stops.slice(1, -1), start]
      return { stops: own, home: null, loop: { miles, turn }, name: this.nameFor({ stops: own, home: null }), line }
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

  /** Straight to a known ride. */
  take(stops: Stop[], name: string, home: Home = null) {
    this.job?.abort()
    this.around(stops, 1.35)
    void this.change(async (signal) => ({ stops, home, loop: null, name, line: await this.lineFor(stops, home, signal) }))
  }


  undo() {
    this.job?.abort()
    this.job = null
    if (this.history.length > 1) this.history = this.history.slice(0, -1)
    this.set({ busy: false, message: null })
  }
  clear() {
    this.job?.abort()
    this.job = null
    this.history = [EMPTY]
    this.set({ busy: false, message: null })
  }
  rename(name: string) {
    const d = this.state.draft
    if (!d.road || !name.trim()) return
    this.history = [...this.history.slice(0, -1), { ...d, name: name.trim().slice(0, 80) }]
    this.set({})
  }
}

export const planStore = new PlanStore()
