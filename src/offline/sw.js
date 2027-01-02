/*
 * Rullo with no internet (docs/offline.md). The build fills in the two lines below (vite.config.ts).
 *
 * The rule that matters: with internet, the page always comes from the server, so this never holds
 * on to an old version. The copy is used only when the server cannot be reached.
 */
const VERSION = '/*version*/'
const FILES = /*files*/ []

const PREFIX = 'rullo-offline-'
const PAGE = '/index.html'
/** A connection that hangs is no connection. */
const PATIENCE_MS = 8000
/** The query (`?fake=1`) and the headers a file was asked with do not change what it is. */
const ANY = { ignoreSearch: true, ignoreVary: true }
const files = new Set(FILES)

/** All or nothing: with one file missing there is no new copy, and the one before stays. */
async function keep() {
  const cache = await caches.open(PREFIX + VERSION)
  try {
    const page = await fetch(PAGE, { cache: 'reload' })
    const html = await page.clone().text()
    // A newer version went live in this very moment: its own copy is on the way.
    if (!page.ok || !FILES.some((f) => f.startsWith('/assets/main-') && html.includes(f))) throw new Error('The page and the copy are not the same version')
    await cache.addAll(FILES)
    await cache.put(PAGE, page)
  } catch (err) {
    await caches.delete(PREFIX + VERSION)
    throw err
  }
}

/** The copy before this one stays too: a tab opened on that version may still ask for its files. */
async function tidy() {
  const mine = (await caches.keys()).filter((k) => k.startsWith(PREFIX))
  await Promise.all(mine.slice(0, -2).map((k) => caches.delete(k)))
}

/** From the server if it answers, from the copy if not. */
async function serverFirst(request, key) {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), PATIENCE_MS)
  try {
    return await fetch(request, { signal: stop.signal })
  } catch (err) {
    const copy = await (await caches.open(PREFIX + VERSION)).match(key, ANY)
    if (copy) return copy
    throw err
  } finally {
    clearTimeout(timer)
  }
}

/** Files in /assets never change under one name, so a kept one is always right. */
async function copyFirst(request) {
  return (await caches.match(request, ANY)) ?? fetch(request)
}

self.addEventListener('install', (e) => e.waitUntil(keep().then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil(tidy()))
self.addEventListener('fetch', (e) => {
  const { request } = e
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    // The app's own page only. The phone remote and the link pages need the internet anyway.
    if (url.pathname === '/' || url.pathname === PAGE) e.respondWith(serverFirst(request, PAGE))
  } else if (/^\/assets\/.+\.(js|css|woff2|bin)$/.test(url.pathname)) {
    e.respondWith(copyFirst(request))
  } else if (files.has(url.pathname)) {
    e.respondWith(serverFirst(request, url.pathname))
  }
})
