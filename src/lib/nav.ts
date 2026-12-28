/**
 * Where the rider has been in this tab, so Back goes to the screen they came
 * from. The browser keeps the history; this notes on each entry which screens
 * lie before it (`history.state.ww`), so the app knows whether there is one,
 * what to call it, and how far back a finished side trip (signing in, setting
 * up a ride) began. The rules are docs/navigation.md.
 *
 * Every change of screen goes through here or is a plain `#/...` link.
 */
const MAX_BEFORE = 100

const hashNow = (): string => window.location.hash || '#/'
function saved(): string[] | null {
  const b = (window.history.state as { ww?: unknown } | null)?.ww
  return Array.isArray(b) ? b.filter((x): x is string => typeof x === 'string') : null
}

/** What takes the place of the entry a `leaveTo` is on its way to. Kept for the tab: after a reload the way back is a page load. */
const LANDING_KEY = 'ww.landing'
let landing: string | null = null
const keepLanding = (to: string | null) => {
  landing = to
  try {
    if (to === null) sessionStorage.removeItem(LANDING_KEY)
    else sessionStorage.setItem(LANDING_KEY, JSON.stringify({ to, at: Date.now() }))
  } catch {
    // Only a page load in the middle of the move would miss it.
  }
}
/** The page was loaded by such a move: finish it before anything draws. */
function landed(): string | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(LANDING_KEY) ?? 'null') as { to?: unknown; at?: unknown } | null
    sessionStorage.removeItem(LANDING_KEY)
    return typeof v?.to === 'string' && v.to.startsWith('#/') && typeof v.at === 'number' && Date.now() - v.at < 10_000 ? v.to : null
  } catch {
    return null
  }
}

const arrivedFor = landed()
if (arrivedFor) window.history.replaceState(window.history.state, '', arrivedFor)
let here = { before: saved() ?? [], hash: hashNow() }
window.history.replaceState({ ww: here.before }, '')

/** How far down each screen was left, by its place in the history. */
const scrolls = new Map<number, { hash: string; y: number }>()
let restored = 0

/** When a move through the browser's history was asked for. It lands a moment later: until then a second press must not go further back. */
let movingAt = 0
const MOVE_MS = 400
function travel(by: number): void {
  if (Date.now() - movingAt < MOVE_MS) return
  movingAt = Date.now()
  window.history.go(by)
}

const keepScroll = () => scrolls.set(here.before.length, { hash: here.hash, y: window.scrollY })
const tell = () => window.dispatchEvent(new HashChangeEvent('hashchange'))

/** After the browser moved: a link was followed, or Back or Forward pressed. */
function note(): void {
  movingAt = 0
  if (landing !== null) {
    const to = landing
    keepLanding(null)
    keepScroll()
    here = { before: saved() ?? [], hash: to }
    restored = 0
    window.history.replaceState({ ww: here.before }, '', to)
    tell()
    return
  }
  const before = saved()
  const hash = hashNow()
  if (before && before.length === here.before.length && hash === here.hash) return
  keepScroll()
  if (before) {
    const was = scrolls.get(before.length)
    restored = was?.hash === hash ? was.y : 0
    here = { before, hash }
  } else {
    restored = 0
    here = { before: [...here.before, here.hash].slice(-MAX_BEFORE), hash }
    window.history.replaceState({ ww: here.before }, '')
  }
}
// First in line: this file loads before any screen listens.
window.addEventListener('popstate', note)
window.addEventListener('hashchange', note)

/** Where the screen just opened should be scrolled to: its top, or where it was left when the rider came back to it. */
export const scrollOnArrival = (): number => restored

/** The screen before this one in this tab, or null. */
export const previous = (): string | null => here.before[here.before.length - 1] ?? null

/** To a new screen. */
export function pushTo(hash: string): void {
  if (hash === here.hash) return
  keepScroll()
  here = { before: [...here.before, here.hash].slice(-MAX_BEFORE), hash }
  restored = 0
  window.history.pushState({ ww: here.before }, '', hash)
  tell()
}

/** In place of this screen, so Back does not land on it. Already the screen before: go back to it. */
export function replaceTo(hash: string): void {
  if (hash === here.hash) return
  if (previous() === hash) return travel(-1)
  here = { ...here, hash }
  restored = 0
  window.history.replaceState({ ww: here.before }, '', hash)
  tell()
}

/** Clean this screen's address with nothing else changed: a sign-in's return. */
export function replaceAddress(url: string): void {
  window.history.replaceState({ ww: here.before }, '', url)
  here = { ...here, hash: hashNow() }
}

/** To the screen before this one. `fallback`: when this tab has none (a link opened straight here). */
export function goBack(fallback: string): void {
  if (previous() !== null) travel(-1)
  else replaceTo(fallback)
}

/** Out of a side trip made of the screens `trip` knows, to `to`: Back then skips the whole trip. */
export function leaveTo(to: string, trip: (hash: string) => boolean): void {
  let k = 0
  while (k < here.before.length && trip(here.before[here.before.length - 1 - k])) k++
  if (k === 0) return replaceTo(to)
  if (here.before[here.before.length - 1 - k] === to) return travel(-(k + 1))
  if (Date.now() - movingAt < MOVE_MS) return
  keepLanding(to)
  travel(-k)
}

/** The screen a side trip began from, or null. */
export function beforeTrip(trip: (hash: string) => boolean): string | null {
  return [...here.before].reverse().find((h) => !trip(h)) ?? null
}
