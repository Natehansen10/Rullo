/**
 * Reads a ride written in plain words: "Hilly 30 miles from Provo with coffee",
 * "Alpine to Sundance and back", "flatter". Word rules only: nothing is sent
 * anywhere to understand it. What the ride is made of is taken out first, and
 * the words left over are the places. docs/plan-a-ride.md.
 */
export type Hills = 'flat' | 'rolling' | 'hilly'
export const HILLS: Hills[] = ['flat', 'rolling', 'hilly']

/** Feet of climbing in each mile: under the first is flat, over the second is hilly. */
const FLAT_FT = 40
const HILLY_FT = 95
export const hillsOf = (feetPerMile: number): Hills => (feetPerMile < FLAT_FT ? 'flat' : feetPerMile < HILLY_FT ? 'rolling' : 'hilly')
/** Miles in an hour at an easy pace, for a ride asked for by time. */
const PACE: Record<Hills, number> = { flat: 17.5, rolling: 13, hilly: 10 }

export type BitKind = 'hills' | 'miles' | 'coffee' | 'shape' | 'nudge' | 'place'
/** A piece of the text that was understood, and where it stands. */
export interface Bit {
  at: number
  n: number
  kind: BitKind
}
export type Nudge = 'flatter' | 'hillier' | 'shorter' | 'longer' | 'another' | 'around'

export interface Ask {
  miles: number | null
  hills: Hills | null
  /** False: asked to leave the coffee out. */
  coffee: boolean | null
  /** Out and back, one way, or a loop. */
  shape: 'loop' | 'back' | 'way' | null
  nudges: Nudge[]
  /** As written, not looked up. "here" is where the rider is. */
  from: string | null
  via: string[]
  to: string | null
  /** Nothing but a name: the box is a plain search. */
  place: string | null
  bits: Bit[]
}

const GONE = '\u0000'
/** A hill word right after one of these is part of a name: "from Flat Rock". */
const NOT_NAME = "(?<!\\b(?:from|to|near|in|at|via|over|through|past|around|mount|mt\\.?|the)\\s+)"
const NUM = '(\\d{1,3}(?:\\.\\d+)?)'
const re = (s: string) => new RegExp(s, 'gi')

const START = new Set(['from', 'near', 'in', 'at', 'around', 'starting', 'start'])
const VIA = new Set(['via', 'through', 'over', 'past'])
/** Words that say nothing about where. */
const SMALL = new Set("a an the of ride rides riding road route me my give find get i i'd want like with and please about roughly for up some day today tonight stop stops that is on plan bike cycle go going make show long mostly very really quite pretty nice good little bit kind loops then or but".split(' '))

export function readAsk(text: string): Ask {
  const out: Ask = { miles: null, hills: null, coffee: null, shape: null, nudges: [], from: null, via: [], to: null, place: null, bits: [] }
  let left = text.slice(0, 200).replace(/[\u2018\u2019]/g, "'")
  const eat = (r: RegExp, kind: BitKind, fn: (m: string[]) => void) => {
    left = left.replace(r, (...a: unknown[]) => {
      const m = a.slice(0, a.findIndex((x) => typeof x === 'number')) as string[]
      const at = a.find((x) => typeof x === 'number') as number
      fn(m)
      out.bits.push({ at, n: m[0].length, kind })
      return GONE.repeat(m[0].length)
    })
  }

  // How far, or for how long.
  let hours: number | null = null
  let feet: number | null = null
  eat(re(`\\b(\\d{1,2},?\\d{3}|\\d{3})\\s*(?:-\\s*)?(?:ft|feet|foot)\\b(?:\\s+(?:of\\s+)?(?:climbing|climb|up|gain|elevation(?:\\s+gain)?))?`), 'hills', (m) => (feet = Number(m[1].replace(',', ''))))
  eat(re(`\\b${NUM}\\s*(?:-|to)\\s*${NUM}[\\s-]*(?:miles?|mi)\\b`), 'miles', (m) => (out.miles = (Number(m[1]) + Number(m[2])) / 2))
  eat(re(`\\b${NUM}[\\s-]*(?:miles?|mi|milers?)\\b`), 'miles', (m) => (out.miles = Number(m[1])))
  eat(re(`\\b${NUM}[\\s-]*(?:km|kms|k|kilomet(?:er|re)s?)\\b`), 'miles', (m) => (out.miles = Number(m[1]) / 1.609344))
  eat(re('\\bmetric century\\b'), 'miles', () => (out.miles = 62))
  eat(re('\\bhalf century\\b'), 'miles', () => (out.miles = 50))
  eat(re(`${NOT_NAME}\\bcentury\\b`), 'miles', () => (out.miles = 100))
  eat(re('\\b(?:an|one) hour and a half\\b'), 'miles', () => (hours = 1.5))
  eat(re(`\\b${NUM}[\\s-]*(?:hours?|hrs?|h)\\b(?:\\s*(?:and\\s+)?(\\d{1,2})\\s*(?:minutes?|mins?|m)\\b)?`), 'miles', (m) => (hours = Number(m[1]) + Number(m[2] ?? 0) / 60))
  eat(re(`\\b${NUM}[\\s-]*(?:minutes?|mins?)\\b`), 'miles', (m) => (hours = Number(m[1]) / 60))
  eat(re('\\b(?:half an|an|one) hour\\b'), 'miles', (m) => (hours = /half/i.test(m[0]) ? 0.5 : 1))

  // One change to the ride on the page.
  const nudge = (words: string, n: Nudge) => eat(re(`\\b(?:a (?:bit|little) )?(?:${words})\\b`), 'nudge', () => out.nudges.push(n))
  nudge('flatter|less hilly|less climbing|fewer hills|easier', 'flatter')
  nudge('hillier|more climbing|more hills|more hilly|harder|steeper', 'hillier')
  nudge('shorter|not so far|less far', 'shorter')
  nudge('longer|further|farther', 'longer')
  nudge('another(?: one| loop| way)?|something else|different(?: one| loop| way)?', 'another')
  nudge('(?:the )?other way (?:around|round)|turn (?:it )?around|reverse(?: it)?', 'around')

  // How hilly.
  const hills = (words: string, h: Hills) => eat(re(`${NOT_NAME}\\b(?:${words})\\b`), 'hills', () => (out.hills ??= h))
  hills('pancake flat|(?:dead |mostly |pretty )?flat|no (?:hills|climbing|climbs)|without (?:hills|climbing)|easy', 'flat')
  hills('rolling(?: hills)?|rollers|some (?:hills|climbing)|a few (?:hills|climbs)|(?:not too|a bit|a little|slightly) hilly', 'rolling')
  hills('(?:very |really )?hilly|(?:big |lots of |with )?(?:hills|climbs|climbing)|mountainous|(?:in the )?mountains|steep|hard|brutal', 'hilly')

  // A stop, and the shape.
  eat(re('\\b(?:no|without(?: a| the)?|skip(?: the)?) (?:coffee|caf[e\u00e9])(?: stop)?(?![a-z])'), 'coffee', () => (out.coffee = false))
  eat(re('\\b(?:coffee|caf[e\u00e9]|espresso|latte)(?: stop| shop| break)?(?![a-z\u00e9])'), 'coffee', () => (out.coffee ??= true))
  eat(re('\\b(?:out[ -]and[ -]back|there and back|round[ -]trip|and back(?: again)?)\\b'), 'shape', () => (out.shape = 'back'))
  eat(re('\\bone[ -]way\\b'), 'shape', () => (out.shape = 'way'))
  const before = left
  eat(re('\\b(?:loop|circle|circuit)\\b'), 'shape', () => (out.shape ??= 'loop'))

  // What is left is where.
  const place = (into: string, words: { t: string; at: number }[]) => {
    while (words.length && (SMALL.has(words[0].t.toLowerCase()) || !/[\p{L}\p{N}]/u.test(words[0].t))) words.shift()
    while (words.length && (SMALL.has(words[words.length - 1].t.toLowerCase()) || !/[\p{L}\p{N}]/u.test(words[words.length - 1].t))) words.pop()
    if (!words.length) return
    const at = words[0].at
    const end = words[words.length - 1]
    const name = left.slice(at, end.at + end.t.length).replace(/[.,;!?\s]+$/, '')
    if (!/[\p{L}\p{N}]/u.test(name)) return
    if (into === 'to' && !out.to) out.to = name
    else if (into === 'via') out.via.push(name)
    else if (into === 'from' && !out.from) out.from = name
    else if (into === 'bare') bare.push(name)
    else return
    out.bits.push({ at, n: name.length, kind: 'place' })
  }
  const bare: string[] = []
  let into = 'bare'
  let words: { t: string; at: number }[] = []
  const close = (next: string) => {
    place(into, words)
    words = []
    into = next
  }
  let pointed = false
  for (const m of left.matchAll(/\u0000+|[^\s\u0000]+/g)) {
    const t = m[0]
    const low = t.toLowerCase().replace(/[.,;]+$/, '')
    if (t[0] === GONE) close('bare')
    else if (START.has(low)) close('from'), (pointed = true)
    else if (low === 'to' || low === 'towards') close('to'), (pointed = true)
    else if (VIA.has(low)) close('via'), (pointed = true)
    else words.push({ t, at: m.index })
  }
  close('bare')
  if (!out.from && bare.length) out.from = bare[0]
  if (out.from && /^(here|home|me|where i am|my (?:location|place|house))$/i.test(out.from)) out.from = 'here'

  // Only a name was written. "Alpine Loop" is one too.
  const only = out.bits.every((b) => b.kind === 'place' || b.kind === 'shape')
  if (only && !pointed && out.shape !== 'back' && out.shape !== 'way' && /[\p{L}\p{N}]/u.test(before.replace(/\b(?:a|the|loop)\b/gi, ''))) out.place = text.trim()

  if (feet !== null) {
    const per = feet / (out.miles ?? 30)
    out.hills ??= hillsOf(per)
  }
  if (out.miles === null && hours !== null) out.miles = Math.round((hours as number) * PACE[out.hills ?? 'rolling'])
  if (out.miles !== null) out.miles = Math.round(out.miles * 10) / 10
  out.bits.sort((a, b) => a.at - b.at)
  return out
}
