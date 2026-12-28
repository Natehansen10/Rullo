/**
 * How a rider looks: the jersey and bike their 3D rider has, the picture that
 * stands for them, a line about them and where they ride. Edited on the
 * Profile page (RiderEditor), worn in the riding world, and shown to a friend
 * they ride with (jersey, bike and picture only: never the line or the place).
 *
 * Two per-rider localStorage keys. The photo has its own because it is long;
 * it is cut to a small square first, so both fit in the account's settings.
 * What comes from a backup, the account or a friend is checked here before use.
 */
import type { Dress } from '../world/rider'
import type { Daylight } from './daylight'

export const LOOK_KEY = 'ww.riderLook'
export const PHOTO_KEY = 'ww.riderPhoto'

export const KITS = ['oliva', 'celeste', 'rosa', 'giallo', 'rosso', 'blu', 'nero', 'bianco'] as const
export type Kit = (typeof KITS)[number]
export const KIT_LABEL: Record<Kit, string> = { oliva: 'Oliva', celeste: 'Celeste', rosa: 'Rosa', giallo: 'Giallo', rosso: 'Rosso', blu: 'Blu', nero: 'Nero', bianco: 'Bianco' }

export const BIKES = ['crema', 'nero', 'match'] as const
export type Bike = (typeof BIKES)[number]
export const BIKE_LABEL: Record<Bike, string> = { crema: 'Cream', nero: 'Black', match: 'Match the jersey' }

/** The set pictures, in public/riders/icons. */
export const ICONS = ['summit', 'sunrise', 'hairpins', 'pine', 'moon', 'wheel', 'chainring', 'helmet', 'cowbell', 'moka', 'goat', 'road'] as const
export type Icon = (typeof ICONS)[number]
/** `rider`: a portrait of their own 3D rider, in their jersey. */
export type Pic = 'rider' | 'photo' | Icon

export const MAX_ABOUT_CHARS = 150
export const MAX_PLACE_CHARS = 40
/** A 192 px square is about 8,000 characters. The account's settings row holds 64 KB in all. */
export const MAX_PHOTO_CHARS = 24_000
const PHOTO_PX = 192
const PHOTO = /^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/

/** What a friend is told. */
export interface Outfit {
  kit: Kit
  bike: Bike
  pic: Pic
}
export interface RiderLook extends Outfit {
  about: string
  place: string
}

const oneOf = <T extends string>(all: readonly T[], v: unknown, or: T): T => all.find((x) => x === v) ?? or
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max) : '')
const fields = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})

export function cleanOutfit(v: unknown): Outfit {
  const o = fields(v)
  return { kit: oneOf(KITS, o.kit, 'oliva'), bike: oneOf(BIKES, o.bike, 'crema'), pic: oneOf<Pic>(['rider', 'photo', ...ICONS], o.pic, 'rider') }
}
export function cleanLook(v: unknown): RiderLook {
  const o = fields(v)
  return { ...cleanOutfit(o), about: text(o.about, MAX_ABOUT_CHARS), place: text(o.place, MAX_PLACE_CHARS) }
}
export const cleanPhoto = (v: unknown): string | null => (typeof v === 'string' && v.length <= MAX_PHOTO_CHARS && PHOTO.test(v) ? v : null)

export interface SavedLook {
  look: RiderLook
  photo: string | null
}

const listeners = new Set<() => void>()
let last: { raw: string; saved: SavedLook } | null = null

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** As saved now. The same object until something changes, so it can be a React snapshot. */
export function savedLook(): SavedLook {
  const look = read(LOOK_KEY)
  const photo = read(PHOTO_KEY)
  const raw = `${look}\n${photo}`
  if (last?.raw === raw) return last.saved
  let v: unknown = null
  try {
    v = JSON.parse(look ?? 'null')
  } catch {
    // unreadable: the plain look
  }
  last = { raw, saved: { look: cleanLook(v), photo: cleanPhoto(photo) } }
  return last.saved
}

/** Returns false when the browser would not keep it. */
export function saveLook(look: RiderLook, photo: string | null): boolean {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(cleanLook(look)))
    // Emptied, not removed: the account and the rider's other browsers then let go of the photo too.
    if (photo || read(PHOTO_KEY)) localStorage.setItem(PHOTO_KEY, photo ?? '')
  } catch {
    return false
  }
  for (const fn of listeners) fn()
  return true
}

export function onLookSaved(fn: () => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

/** The colors behind a jersey and bike, from the page's tokens. */
export function dressOf(o: Outfit, css: CSSStyleDeclaration = getComputedStyle(document.documentElement)): Dress {
  const v = (name: string) => css.getPropertyValue(`--ww-${name}`).trim()
  const jersey = v(`kit-${o.kit}`)
  return { jersey, trim: v(`kit-${o.kit}-trim`), stripe: v(`kit-${o.kit}-stripe`), helmet: v(`kit-${o.kit}-helmet`), bike: o.bike === 'match' ? jersey : v(`bike-${o.bike}`) }
}

/** What the friend wears on this rider's road. In the same jersey as the rider, they get another one, so the two can be told apart. */
export function besideMe(friend: Outfit, mine: Outfit): Outfit {
  if (friend.kit !== mine.kit) return friend
  return { ...friend, kit: mine.kit === 'celeste' ? 'rosso' : 'celeste' }
}

const file = (name: string) => `${import.meta.env.BASE_URL}riders/${name}`
/** The road the rider stands on. `tall` is for a phone, `sharp` is twice the size. */
export const roadUrl = (light: Daylight, tall = false, sharp = false): string => file(`${light}/road${tall ? '-tall' : sharp ? '-4k' : ''}.webp`)
/** The rider alone, in their colors, to lay on that road. */
export const riderUrl = (o: Outfit, light: Daylight, tall = false, sharp = false): string => file(`${light}/${o.kit}-${o.bike}${tall ? '-tall' : sharp ? '-4k' : ''}.webp`)
export const iconUrl = (icon: Icon): string => file(`icons/${icon}.svg`)
/** The picture that stands for a rider. A photo that is not here (yet) shows their rider. */
export const faceUrl = (o: Outfit, photo: string | null): string =>
  o.pic === 'photo' && photo ? photo : o.pic === 'rider' || o.pic === 'photo' ? file(`faces/${o.kit}.webp`) : iconUrl(o.pic)

/**
 * A photo from the rider's computer as a small square, cut from the middle.
 * Drawn again, so nothing else in the file (where it was taken) is kept.
 * Throws when the browser cannot read it.
 */
export async function photoFrom(f: Blob): Promise<string> {
  const bmp = await createImageBitmap(f)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = PHOTO_PX
  const x = canvas.getContext('2d')
  if (!x) throw new Error('No canvas')
  const side = Math.min(bmp.width, bmp.height)
  // A see-through picture gets a dark ground instead of a black one in JPEG.
  x.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ww-raised')
  x.fillRect(0, 0, PHOTO_PX, PHOTO_PX)
  x.imageSmoothingQuality = 'high'
  // Tall pictures are mostly of people: keep more of the top.
  x.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 3, side, side, 0, 0, PHOTO_PX, PHOTO_PX)
  bmp.close()
  for (const type of ['image/webp', 'image/jpeg'])
    for (const q of [0.85, 0.7, 0.5, 0.3]) {
      const url = cleanPhoto(canvas.toDataURL(type, q))
      if (url) return url
    }
  throw new Error('Too big')
}
