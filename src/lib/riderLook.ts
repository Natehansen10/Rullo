/**
 * How a rider looks: their 3D rider (face, hair, kit and bike), the picture
 * that stands for them, a line about them and where they ride. Edited on the
 * Profile page (RiderEditor), worn in the riding world, and shown to a friend
 * they ride with (the 3D rider and picture only: never the line or the place).
 *
 * Two per-rider localStorage keys. The photo has its own because it is long;
 * it is cut to a small square first, so both fit in the account's settings.
 * A rider with a look of their own whose picture is their rider has a portrait
 * of that rider in the photo's place, shot by riderPictures.ts.
 * What comes from a backup, the account or a friend is checked here before use.
 */
import type { Dress } from '../world/figure/look'
import type { Daylight } from './daylight'

export const LOOK_KEY = 'ww.riderLook'
export const PHOTO_KEY = 'ww.riderPhoto'

export const KITS = ['oliva', 'celeste', 'rosa', 'giallo', 'rosso', 'blu', 'nero', 'bianco'] as const
export type Kit = (typeof KITS)[number]
export const KIT_LABEL: Record<Kit, string> = { oliva: 'Oliva', celeste: 'Celeste', rosa: 'Rosa', giallo: 'Giallo', rosso: 'Rosso', blu: 'Blu', nero: 'Nero', bianco: 'Bianco' }

export const BIKES = ['crema', 'nero', 'match'] as const
export type Bike = (typeof BIKES)[number]
export const BIKE_LABEL: Record<Bike, string> = { crema: 'Cream', nero: 'Black', match: 'Match jersey' }

/** Everything else about the rider and the bike. The words are the figure's own (src/world/figure/look.ts); a color is a token. */
export const CHOICES = {
  hair: ['none', 'buzz', 'crop', 'side', 'back', 'curls', 'long'],
  hairColor: ['black', 'dark', 'brown', 'blond', 'red', 'gray'],
  beard: ['none', 'stubble', 'moustache', 'goatee', 'beard', 'full'],
  face: ['oval', 'square', 'long'],
  nose: ['narrow', 'medium', 'wide'],
  skin: ['1', '2', '3', '4', '5', '6'],
  eyes: ['brown', 'hazel', 'green', 'blue', 'gray'],
  build: ['slim', 'medium', 'strong', 'big'],
  cut: ['band', 'split', 'hoops'],
  head: ['road', 'aero', 'cap', 'none'],
  lens: ['blue', 'amber', 'rose', 'green', 'smoke', 'off'],
  gloves: ['black', 'white', 'match', 'none'],
  socks: ['white', 'black', 'match'],
  sockHeight: ['low', 'mid', 'tall'],
  shoes: ['white', 'black', 'match'],
  wheels: ['deep', 'shallow'],
  tires: ['tan', 'black'],
} as const
export type Choice = keyof typeof CHOICES
export type Choices = { [K in Choice]: (typeof CHOICES)[K][number] }

const PLAIN_COLORS = { white: 'White', black: 'Black', match: 'Match jersey' }
export const CHOICE_LABEL: { [K in Choice]: Record<Choices[K], string> } = {
  hair: { none: 'None', buzz: 'Buzzed', crop: 'Short', side: 'Side part', back: 'Swept back', curls: 'Curly', long: 'Ponytail' },
  hairColor: { black: 'Black', dark: 'Dark brown', brown: 'Brown', blond: 'Blond', red: 'Red', gray: 'Gray' },
  beard: { none: 'None', stubble: 'Stubble', moustache: 'Moustache', goatee: 'Goatee', beard: 'Beard', full: 'Full beard' },
  face: { oval: 'Oval', square: 'Square', long: 'Long' },
  nose: { narrow: 'Narrow', medium: 'Medium', wide: 'Wide' },
  skin: { 1: 'Skin tone 1', 2: 'Skin tone 2', 3: 'Skin tone 3', 4: 'Skin tone 4', 5: 'Skin tone 5', 6: 'Skin tone 6' },
  eyes: { brown: 'Brown', hazel: 'Hazel', green: 'Green', blue: 'Blue', gray: 'Gray' },
  build: { slim: 'Slim', medium: 'Medium', strong: 'Strong', big: 'Big' },
  cut: { band: 'Band', split: 'Two-tone', hoops: 'Stripes' },
  head: { road: 'Road helmet', aero: 'Aero helmet', cap: 'Cap', none: 'Nothing' },
  lens: { blue: 'Blue', amber: 'Amber', rose: 'Rose', green: 'Green', smoke: 'Smoke', off: 'Off' },
  gloves: { ...PLAIN_COLORS, none: 'None' },
  socks: PLAIN_COLORS,
  sockHeight: { low: 'Low', mid: 'Mid', tall: 'Tall' },
  shoes: PLAIN_COLORS,
  wheels: { deep: 'Deep', shallow: 'Shallow' },
  tires: { tan: 'Tan', black: 'Black' },
}
/** Until a rider chooses. */
const PLAIN: Choices = {
  hair: 'crop',
  hairColor: 'dark',
  beard: 'none',
  face: 'oval',
  nose: 'narrow',
  skin: '2',
  eyes: 'brown',
  build: 'medium',
  cut: 'band',
  head: 'road',
  lens: 'blue',
  gloves: 'black',
  socks: 'white',
  sockHeight: 'tall',
  shoes: 'white',
  wheels: 'deep',
  tires: 'tan',
}
const ALL_CHOICES = Object.keys(CHOICES) as Choice[]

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
export interface Outfit extends Choices {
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

/** Unknown words, and what an older Rullo did not have yet, become what a rider is until they choose. */
export function cleanOutfit(v: unknown): Outfit {
  const o = fields(v)
  const chosen = Object.fromEntries(ALL_CHOICES.map((k) => [k, oneOf<string>(CHOICES[k], o[k], PLAIN[k])])) as unknown as Choices
  return { kit: oneOf(KITS, o.kit, 'oliva'), bike: oneOf(BIKES, o.bike, 'crema'), pic: oneOf<Pic>(['rider', 'photo', ...ICONS], o.pic, 'rider'), ...chosen }
}
/** An outfit with nothing in it that `cleanOutfit` puts back by itself: it goes to a friend every second. */
export function smallOutfit(o: Outfit): Partial<Outfit> {
  return { kit: o.kit, bike: o.bike, pic: o.pic, ...Object.fromEntries(ALL_CHOICES.filter((k) => o[k] !== PLAIN[k]).map((k) => [k, o[k]])) }
}
/** Two outfits are the same when these are. The picture is not worn. */
export const outfitKey = (o: Outfit): string => [o.kit, o.bike, ...ALL_CHOICES.map((k) => o[k])].join(' ')
/** Nothing chosen but a jersey and a bike: there are pictures of those riders already. */
export const isPlain = (o: Outfit): boolean => ALL_CHOICES.every((k) => o[k] === PLAIN[k])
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

/** Whether a portrait of their own rider stands for them. It is kept in the photo's place. */
export const hasPortrait = (o: Outfit): boolean => o.pic === 'rider' && !isPlain(o)
/** The photo they gave, and not a portrait of their rider. */
export const photoOf = ({ look, photo }: SavedLook): string | null => (hasPortrait(look) ? null : photo)

/** Returns false when the browser would not keep it. */
export function saveLook(look: RiderLook, photo: string | null): boolean {
  const was = savedLook()
  // A portrait is of one look: it stays while they look like that, and is shot again when they do not.
  if (hasPortrait(look)) photo = hasPortrait(was.look) && outfitKey(was.look) === outfitKey(look) ? was.photo : null
  else if (hasPortrait(was.look) && photo === was.photo) photo = null
  return write({ [LOOK_KEY]: JSON.stringify(cleanLook(look)), [PHOTO_KEY]: photo ?? '' })
}

/** Keeps a portrait of their rider, unless they have changed since it was taken. */
export function savePortrait(of: Outfit, url: string): boolean {
  const { look } = savedLook()
  return !!cleanPhoto(url) && hasPortrait(look) && outfitKey(look) === outfitKey(of) && write({ [PHOTO_KEY]: url })
}

function write(entries: Record<string, string>): boolean {
  try {
    for (const [key, v] of Object.entries(entries))
      // Emptied, not removed: the account and the rider's other browsers then let go of a photo too.
      if (v || read(key)) localStorage.setItem(key, v)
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

/** An outfit as the 3D rider wears it, its colors from the page's tokens. */
export function dressOf(o: Outfit, css: CSSStyleDeclaration = getComputedStyle(document.documentElement)): Dress {
  const v = (name: string) => css.getPropertyValue(`--ww-${name}`).trim()
  const jersey = v(`kit-${o.kit}`)
  const plain = (c: keyof typeof PLAIN_COLORS) => (c === 'match' ? jersey : v(`gear-${c}`))
  const { hair, beard, face, nose, build, cut, head, sockHeight, wheels } = o
  return {
    jersey,
    trim: v(`kit-${o.kit}-trim`),
    stripe: v(`kit-${o.kit}-stripe`),
    helmet: v(`kit-${o.kit}-helmet`),
    bike: o.bike === 'match' ? jersey : v(`bike-${o.bike}`),
    lens: o.lens === 'off' ? null : v(`lens-${o.lens}`),
    socks: plain(o.socks),
    shoes: plain(o.shoes),
    gloves: o.gloves === 'none' ? null : plain(o.gloves),
    tanTires: o.tires === 'tan',
    skin: v(`skin-${o.skin}`),
    hairColor: v(`hair-${o.hairColor}`),
    eyes: v(`eyes-${o.eyes}`),
    ...{ hair, beard, face, nose, build, cut, head, sockHeight, wheels },
  }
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
/** Whether their picture is one only they have: a photo, or a portrait of a rider with a look of their own. */
export const hasOwnFace = (o: Outfit): boolean => o.pic === 'photo' || hasPortrait(o)
/** The picture that stands for a rider. A photo or portrait that is not here (yet) shows a rider in their jersey. */
export const faceUrl = (o: Outfit, photo: string | null): string =>
  hasOwnFace(o) && photo ? photo : o.pic === 'rider' || o.pic === 'photo' ? file(`faces/${o.kit}.webp`) : iconUrl(o.pic)
/** A choice with a shape, as a small picture. */
export const partUrl = (choice: Choice, value: string): string => file(`parts/${choice}-${value}.webp`)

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
