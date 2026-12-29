/**
 * Finding a place by name: Nominatim, OpenStreetMap's own search. No key and no
 * account. Its rules: at most one search a second and never one for each letter
 * typed, so Rullo asks only when the rider presses Enter. While they type, the
 * page offers the towns and peaks already on the land it is showing.
 */
import { withTimeout } from './fetching'
import type { Place } from './geo'

export interface Found extends Place {
  name: string
  /** Where that is: "Utah, United States". */
  where: string
}

const known = new Map<string, Found[]>()
let last = 0

export async function findPlaces(text: string, signal?: AbortSignal): Promise<Found[]> {
  const q = text.trim().replace(/\s+/g, ' ').slice(0, 120)
  if (!q) return []
  const had = known.get(q.toLowerCase())
  if (had) return had
  const wait = last + 1100 - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  signal?.throwIfAborted()
  last = Date.now()
  const ask = new URLSearchParams({ q, format: 'jsonv2', limit: '8', addressdetails: '1', 'accept-language': 'en' })
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${ask}`, { signal: withTimeout(signal, 10_000), credentials: 'omit' })
  if (!res.ok) throw new Error('The place search is not answering.')
  const rows = (await res.json()) as { lat?: string; lon?: string; name?: string; display_name?: string; address?: Record<string, string> }[]
  const out: Found[] = []
  for (const r of Array.isArray(rows) ? rows : []) {
    const lat = Number(r.lat)
    const lon = Number(r.lon)
    const name = r.name || r.display_name?.split(',').slice(0, 2).join(',')
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !name) continue
    const a = r.address ?? {}
    const where = [...new Set([a.city ?? a.town ?? a.county, a.state, a.country].filter((x) => x && x !== name))].join(', ')
    if (!out.some((o) => o.name === name && o.where === where)) out.push({ lat, lon, name, where })
  }
  known.set(q.toLowerCase(), out)
  return out.slice(0, 6)
}
