/**
 * The way along real roads for a bike: the public Valhalla server run by
 * FOSSGIS, the German OpenStreetMap association. No key and no account. Its
 * rules are fair use and at most one request a second, which `ask` keeps.
 * docs/plan-a-ride.md says what to do if Rullo outgrows it.
 */
import { withTimeout } from './fetching'
import type { Hills } from './ask'
import type { Place } from './geo'

const SERVER = 'https://valhalla1.openstreetmap.de/route'
/** The server asks apps to say who they are. This names the app, never the rider. */
const APP = 'rullo'
const GAP_MS = 1100
/** How much the route finder likes a hill, 0 to 1. A road bike's hills are the point, unless the rider asked for flat. */
const LIKES_HILLS = { flat: 0.1, rolling: 0.5, hilly: 0.9 }

/** Something the rider can act on, in words for the page. */
export class RouteError extends Error {
  /** No road goes there, as opposed to no answer. */
  noWay = false
}
const noWay = (message: string): RouteError => Object.assign(new RouteError(message), { noWay: true })

let next = 0
let line: Promise<unknown> = Promise.resolve()
/** How long until the next question may go, so a road being pulled can ask about where the hand is then. */
export const waitMs = (): number => Math.max(0, next - Date.now())
/** One request after another, never more than one a second. */
function turnTaken<T>(signal: AbortSignal | undefined, job: () => Promise<T>): Promise<T> {
  const run = line.then(async () => {
    const wait = next - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    signal?.throwIfAborted()
    next = Date.now() + GAP_MS
    return job()
  })
  line = run.catch(() => {})
  return run
}

/** Google's line format with six decimals, as Valhalla writes it. */
export function readLine(text: string): Place[] {
  const out: Place[] = []
  let i = 0
  let lat = 0
  let lon = 0
  const num = () => {
    let v = 0
    let m = 1
    for (;;) {
      const c = text.charCodeAt(i++) - 63
      if (!(c >= 0)) throw new RouteError('The route finder sent something Rullo cannot read.')
      v += (c & 31) * m
      if (c < 32) break
      m *= 32
    }
    return v % 2 ? -(v + 1) / 2 : v / 2
  }
  while (i < text.length) {
    lat += num()
    lon += num()
    out.push({ lat: lat / 1e6, lon: lon / 1e6 })
  }
  return out
}

interface Trip {
  legs?: { shape?: string }[]
}
const pointsOf = (t: Trip | undefined): Place[] => {
  const out: Place[] = []
  for (const l of t?.legs ?? []) if (l.shape) out.push(...readLine(l.shape).slice(out.length ? 1 : 0))
  return out
}

/** The road through these places in order. The first answer is the best one; others follow when `others` asks for them. `onward`: never turn around at a stop. `shut`: also roads bikes may not take right now, such as a pass closed for the winter. `paved`: no trails. */
export function findRoad(stops: Place[], opts: { others?: number; onward?: boolean; shut?: boolean; hills?: Hills | null; paved?: boolean; signal?: AbortSignal } = {}): Promise<Place[][]> {
  return turnTaken(opts.signal, async () => {
    const ask = {
      locations: stops.map((p, i) => ({ lat: Number(p.lat.toFixed(6)), lon: Number(p.lon.toFixed(6)), type: i === 0 || i === stops.length - 1 ? 'break' : opts.onward ? 'through' : 'via' })),
      costing: 'bicycle',
      // A road bike: paved, happy on roads, and hills are the point.
      costing_options: { bicycle: { bicycle_type: 'Road', use_roads: 0.6, use_hills: opts.hills ? LIKES_HILLS[opts.hills] : 0.8, avoid_bad_surfaces: opts.paved ? 1 : 0.7, use_ferry: 0, ...(opts.shut ? { ignore_access: true } : {}) } },
      directions_type: 'none',
      ...(opts.others ? { alternates: opts.others } : {}),
    }
    let res: Response
    try {
      res = await fetch(`${SERVER}?${new URLSearchParams({ json: JSON.stringify(ask) })}`, { signal: withTimeout(opts.signal, 20_000), credentials: 'omit', headers: { 'X-Client-Id': APP } })
    } catch (err) {
      opts.signal?.throwIfAborted()
      console.error('Route finder:', err)
      throw new RouteError('The route finder is not answering. Check your connection and try again.')
    }
    const body = (await res.json().catch(() => null)) as { trip?: Trip; alternates?: { trip?: Trip }[]; error_code?: number } | null
    if (!res.ok || !body?.trip) {
      const code = body?.error_code
      if (res.status >= 500) throw new RouteError('The route finder is not answering. Try again in a minute.')
      if (res.status === 429) throw new RouteError('The route finder is busy. Try again in a minute.')
      if (code === 154) throw new RouteError('That is too far for one ride. Pick somewhere closer.')
      if (code === 171 || code === 442 || code === 441) throw noWay('No road for a bike gets there. Try a spot nearer a road.')
      throw new RouteError('The route finder could not do that one. Try another spot.')
    }
    const all = [pointsOf(body.trip), ...(body.alternates ?? []).map((a) => pointsOf(a.trip))].filter((p) => p.length > 1)
    if (!all.length) throw new RouteError('No road for a bike gets there. Try a spot nearer a road.')
    return all
  })
}
