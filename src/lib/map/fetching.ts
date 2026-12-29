/** Asking a public map service for something, politely: a time limit, a few at once, and copies kept in the browser. */
const TIMEOUT_MS = 12_000

export function withTimeout(signal: AbortSignal | undefined, ms = TIMEOUT_MS): AbortSignal {
  const stop = new AbortController()
  const t = setTimeout(() => stop.abort(new DOMException('Too slow', 'TimeoutError')), ms)
  const off = () => {
    clearTimeout(t)
    stop.abort(signal?.reason)
  }
  if (signal?.aborted) off()
  else signal?.addEventListener('abort', off, { once: true })
  return stop.signal
}

/** Runs `job` on every item, `width` at a time. */
export async function each<T>(items: T[], width: number, job: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (next < items.length) await job(items[next++])
    }),
  )
}

/** Only map pieces are kept here: nothing about the rider. Bump the name to drop old ones. */
const STORE = 'ww-land-1'
const KEEP = 700
let adds = 0

/** A tile, from the browser's own copy when there is one. Null: the service has none there. Throws when it cannot be had. */
export async function tile(url: string, signal?: AbortSignal): Promise<Blob | null> {
  const store = await openStore()
  const known = await store?.match(url).catch(() => undefined)
  if (known) return known.blob()
  // No cookies and no address of the page: the service learns only which piece of the map was asked for.
  const res = await fetch(url, { signal: withTimeout(signal), credentials: 'omit', referrerPolicy: 'strict-origin' })
  if (res.status === 404 || res.status === 204) return null
  if (!res.ok) throw new Error(`The map answered ${res.status}.`)
  const blob = await res.blob()
  void store?.put(url, new Response(blob)).then(() => trim(store)).catch(() => {})
  return blob
}

async function openStore(): Promise<Cache | null> {
  try {
    return await caches.open(STORE)
  } catch {
    return null // Private windows and plain http have none.
  }
}

async function trim(store: Cache): Promise<void> {
  if (++adds % 60 !== 1) return
  const keys = await store.keys()
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP))) await store.delete(k)
}
