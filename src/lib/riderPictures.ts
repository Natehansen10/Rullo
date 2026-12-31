/**
 * The picture of the rider on the Profile page. A jersey and a bike have one in public/riders. A rider who chose more
 * than that is shot in this browser by the 3D code (src/world/studio.ts), once for each look, light and shape of window,
 * and the picture is kept here. It never leaves this browser; only their small portrait does (see riderLook.ts).
 */
import type { ShotName, Studio } from '../world/studio'
import type { Daylight } from './daylight'
import { cleanPhoto, isPlain, outfitKey, riderUrl, savedLook, savePortrait, type Outfit } from './riderLook'

/** Goes up when the rider, the place or the light in the pictures changes. The older ones are then dropped. */
const STORE = 'ww-riders-1'
const KEEP = 12
const FACE_PX = 192

/** What a picture shows. `tall` is for a phone. */
export interface Scene {
  outfit: Outfit
  light: Daylight
  tall: boolean
}
/** A picture to lay on the road. srcSet: also twice as sharp. */
export interface Still {
  src: string
  srcSet?: string
}
/** The rider is a quarter of the road's picture. */
export const STILL_SIZES = 'max(25vw, 40vh)'

/** Two scenes with the same name have the same picture. */
export const sceneName = ({ outfit, light, tall }: Scene): string =>
  isPlain(outfit) ? riderUrl(outfit, light, tall) : `/riders/own/${light}${tall ? '-tall' : ''}/${encodeURIComponent(outfitKey(outfit))}`

/** A rider in their jersey, on their bike. Everything else about them may be different. */
export const nearStill = ({ outfit, light, tall }: Scene): Still =>
  tall ? { src: riderUrl(outfit, light, true) } : { src: riderUrl(outfit, light), srcSet: `${riderUrl(outfit, light)} 480w, ${riderUrl(outfit, light, false, true)} 960w` }

/** Their own, or null when it has yet to be shot. */
export async function stillOf(scene: Scene): Promise<Still | null> {
  if (isPlain(scene.outfit)) return nearStill(scene)
  const src = await ownPicture(scene)
  return src ? { src } : null
}

/** Fetches it, so that it is there the moment it is shown. False: it will not load. */
export function ready({ src, srcSet }: Still): Promise<boolean> {
  const img = new Image()
  if (srcSet) {
    img.sizes = STILL_SIZES
    img.srcset = srcSet
  }
  img.src = src
  return img.decode().then(
    () => true,
    () => false,
  )
}

/** Addresses of the pictures this page has read or shot. */
const known = new Map<string, Promise<string | null>>()
const listeners = new Set<() => void>()
let shot = 0
/** Goes up when there is a new picture: ask again. */
export const picturesShot = (): number => shot
export function onPictureShot(fn: () => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

async function openStore(): Promise<Cache | null> {
  try {
    return await caches.open(STORE)
  } catch {
    return null // Private windows and plain http have none: the picture lasts as long as the page.
  }
}

function ownPicture(scene: Scene): Promise<string | null> {
  const name = sceneName(scene)
  let found = known.get(name)
  if (!found) {
    found = openStore()
      .then((store) => store?.match(name))
      .then(async (r) => (r ? URL.createObjectURL(await r.blob()) : null))
      .catch(() => null)
    known.set(name, found)
    void found.then((url) => url === null && known.delete(name))
  }
  return found
}

async function keep(name: string, picture: Blob): Promise<void> {
  known.set(name, Promise.resolve(URL.createObjectURL(picture)))
  const store = await openStore()
  if (!store) return
  try {
    await store.put(name, new Response(picture))
    const all = await store.keys()
    await Promise.all(all.slice(0, Math.max(0, all.length - KEEP)).map((k) => store.delete(k)))
    for (const other of await caches.keys()) if (other.startsWith('ww-riders-') && other !== STORE) await caches.delete(other)
  } catch {
    // No room: it is shot again next time.
  }
}

/** What has yet to be shot of the rider as they are saved now. */
async function unshot(light: Daylight, tall: boolean): Promise<ShotName[]> {
  const { look, photo } = savedLook()
  if (isPlain(look)) return []
  const page = (await ownPicture({ outfit: look, light, tall })) ? [] : [tall ? ('tall' as const) : ('wide' as const)]
  return look.pic === 'rider' && !photo ? [...page, 'face'] : page
}

/** Shoots what is missing with a studio that is already open. It shows no live rider after this. */
export async function shootWith(studio: Studio, light: Daylight, tall: boolean): Promise<void> {
  const names = await unshot(light, tall)
  if (!names.length) return
  const outfit = savedLook().look
  const pictures = await studio.pictures(outfit, names)
  if (!pictures) return
  for (const [i, name] of names.entries()) {
    if (name === 'face') savePortrait(outfit, faceOf(pictures[i]))
    else {
      const picture = await toBlob(pictures[i])
      if (picture) await keep(sceneName({ outfit, light, tall }), picture)
    }
  }
  shot++
  for (const fn of listeners) fn()
}

let line: Promise<unknown> = Promise.resolve()
/** One studio at a time: the next one waits until the last is gone. Null: this browser cannot, or nobody wants it any more. */
export function openStudio(light: Daylight, wanted: () => boolean): Promise<Studio | null> {
  const mine = line
    .then(async () => (wanted() ? (await import('../world/studio')).Studio.open(light, wanted) : null))
    .catch((err: unknown) => {
      console.error('The studio did not load:', err)
      return null
    })
  line = mine.then((studio) => studio?.closed)
  return mine
}
/** Fetches the studio early, for somebody about to open it. It does not matter if that fails: it is asked for again. */
export function fetchEarly(): void {
  void import('../world/studio').then((m) => m.fetchStudio()).catch(() => {})
}

/** This page could not shoot them once: it does not try again. */
let cannot = false
/** Shoots what is missing without showing any of it. */
export async function shootAlone(light: Daylight, tall: boolean, wanted: () => boolean): Promise<void> {
  if (cannot || !(await unshot(light, tall)).length || !wanted()) return
  const studio = await openStudio(light, wanted)
  if (!studio) {
    cannot = wanted()
    return
  }
  try {
    await shootWith(studio, light, tall)
  } catch (err) {
    cannot = true
    console.error('The rider could not be shot:', err)
  } finally {
    studio.dispose()
  }
}

/** A portrait as an address that fits where a photo does. Empty: this browser cannot write one that small. */
export function faceOf(picture: HTMLCanvasElement): string {
  const c = document.createElement('canvas')
  c.width = c.height = FACE_PX
  const x = c.getContext('2d')
  if (!x) return ''
  x.imageSmoothingQuality = 'high'
  x.drawImage(picture, 0, 0, FACE_PX, FACE_PX)
  // Not every browser writes WebP. It then gives a PNG, which cleanPhoto turns down.
  return ['image/webp', 'image/jpeg'].map((type) => c.toDataURL(type, 0.82)).find((url) => cleanPhoto(url)) ?? ''
}

async function toBlob(c: HTMLCanvasElement): Promise<Blob | null> {
  const as = (type: string) => new Promise<Blob | null>((done) => c.toBlob(done, type, 0.84))
  const webp = await as('image/webp')
  return webp?.type === 'image/webp' ? webp : as('image/jpeg')
}
