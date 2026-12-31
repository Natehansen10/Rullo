/**
 * A ride with a friend: two browsers in one room, each telling the other about
 * once a second where it is and how hard it is going. See docs/ride-together.md.
 *
 * - The room is a Supabase Realtime broadcast channel named after a long random
 *   code. The code is in the link the host sends, and it is the only key: no
 *   account is needed, and nothing sent here is stored anywhere.
 * - Sent: a first name, the plan (course, start, workout), place, speed, power,
 *   cadence and FTP, and how the rider looks (their 3D rider and picture). A photo is sent
 *   once, when the friend asks for it. Never heart rate, weight, email, the
 *   rider's about line or place, or the ride itself.
 * - The ride never waits on it. No connection means riding on alone.
 * - Everything received is checked before it is used: anyone with the link can write.
 */
import type { RealtimeChannel } from '@supabase/supabase-js'
import { account, accountsSetUp } from './account'
import { cleanOutfit, cleanPhoto, hasOwnFace, outfitKey, savedLook, smallOutfit, type Outfit } from './riderLook'
import type { Pace } from './sideBySide'

export const TOGETHER_COUNTDOWN_MS = 3000
const SEND_EVERY_MS = 1000
/** Silent for this long: they have left, or their internet has. */
const GONE_MS = 12_000
const EVENT = 'r'
/** A photo travels on its own: it is far bigger than a reading. */
const PHOTO_EVENT = 'p'
/** The least time between two photos sent, however often one is asked for. */
const PHOTO_EVERY_MS = 5000
const CODE = /^[a-z2-7]{26}$/
const NAME_MAX = 20

export type Phase = 'lobby' | 'ready' | 'riding' | 'paused' | 'ended'
const PHASES: readonly Phase[] = ['lobby', 'ready', 'riding', 'paused', 'ended']

/** What the host picked: the same road and workout for both. */
export interface Plan {
  /** A course that ships with Rullo, or null for the flat road. */
  courseId: string | null
  startMi: number
  /** A workout that ships with Rullo, or null for a free ride. */
  workoutId: string | null
}

/** What this rider's browser tells the friend's. */
export interface Mine {
  phase: Phase
  placeM: number
  ownMps: number
  pairMps: number
  watts: number
  rpm: number
  ftpW: number
}

export interface Friend extends Mine {
  id: string
  name: string
  outfit: Outfit
  /** Null until it arrives, and when they have none. */
  photo: string | null
  /** When the last reading arrived here, ms. */
  at: number
}

export interface TogetherState {
  /** peek: reading the invite, not in the ride yet. */
  status: 'off' | 'joining' | 'peek' | 'open' | 'full' | 'failed'
  code: string | null
  host: boolean
  plan: Plan | null
  friend: Friend | null
  /** The friend is silent: gone, or off the internet. */
  lost: boolean
  /** When the ride starts, ms on this computer's clock, once the host has said go. */
  goAt: number | null
  /** The countdown is over: the ride is on, whoever is pedaling. */
  started: boolean
}

const OFF: TogetherState = { status: 'off', code: null, host: false, plan: null, friend: null, lost: false, goAt: null, started: false }
/** The room of this tab, so a reload comes back to it. Gone with the tab. */
const KEEP = 'ww.together'

const num = (v: unknown, lo: number, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0)
const id = (v: unknown): string | null => (typeof v === 'string' && /^[\w-]{1,80}$/.test(v) ? v : null)
export const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, NAME_MAX) : '')

function readPlan(v: unknown): Plan | null {
  if (typeof v !== 'object' || v === null) return null
  const p = v as Record<string, unknown>
  return { courseId: id(p.courseId), startMi: num(p.startMi, 0, 500), workoutId: id(p.workoutId) }
}

function readFriend(m: Record<string, unknown>, from: string, at: number, was: Friend | null): Friend {
  const outfit = cleanOutfit(m.outfit)
  // A photo lasts as long as it is their picture. A portrait only as long as they look like that.
  const same = was && was.outfit.pic === outfit.pic && (outfit.pic === 'photo' || outfitKey(was.outfit) === outfitKey(outfit))
  return {
    outfit,
    photo: same && hasOwnFace(outfit) ? was.photo : null,
    id: from,
    name: cleanName(m.name) || 'Friend',
    at,
    phase: PHASES.find((p) => p === m.phase) ?? 'lobby',
    placeM: num(m.placeM, 0, 1e6),
    ownMps: num(m.ownMps, 0, 40),
    pairMps: num(m.pairMps, 0, 40),
    watts: Math.round(num(m.watts, 0, 3000)),
    rpm: Math.round(num(m.rpm, 0, 250)),
    ftpW: Math.round(num(m.ftpW, 50, 700)),
  }
}

/** 130 random bits: nobody finds a room by guessing. */
export function newCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(26)), (b) => 'abcdefghijklmnopqrstuvwxyz234567'[b & 31]).join('')
}
export const isCode = (v: string): boolean => CODE.test(v)

class Together {
  private state = OFF
  private listeners = new Set<() => void>()
  private channel: RealtimeChannel | null = null
  private me = ''
  private name = ''
  private mine: Mine | null = null
  private timer: ReturnType<typeof setInterval> | undefined
  /** A newer room makes the older one's callbacks void. */
  private job = 0

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getSnapshot = () => this.state
  private set(p: Partial<TogetherState>) {
    this.state = { ...this.state, ...p }
    for (const fn of this.listeners) fn()
  }

  /** Whether this copy of Rullo can do it at all: it needs the account service's address, not a sign-in. */
  available = accountsSetUp

  /** Open a room. The code goes in the link to send. */
  host = (name: string, plan: Plan): Promise<void> => this.open(newCode(), cleanName(name), plan)
  /** Open a friend's link: hear who is there and what they ride, and say nothing yet. */
  peek = (code: string): Promise<void> => this.open(code, null, null)
  /** Join the ride the link was for. */
  enter = (name: string): void => {
    if (this.state.status !== 'peek') return
    this.name = cleanName(name) || 'Friend'
    this.set({ status: 'open' })
    this.keep()
    this.send()
  }
  /** The host picked another road or workout before the start. */
  setPlan = (plan: Plan): void => {
    if (!this.state.host || this.state.goAt !== null || this.state.started) return
    this.set({ plan })
    this.keep()
    this.send()
  }
  /** After a reload: back into the room this tab was in. */
  restore = (): void => {
    try {
      const k = JSON.parse(sessionStorage.getItem(KEEP) ?? 'null') as Record<string, unknown> | null
      const me = id(k?.me)
      if (!k || !me || typeof k.code !== 'string') return
      void this.open(k.code, cleanName(k.name) || 'Friend', k.host === true ? readPlan(k.plan) : null, me, k.started === true)
    } catch {
      // Nothing to come back to.
    }
  }
  private keep(): void {
    const { code, host, plan, started } = this.state
    try {
      sessionStorage.setItem(KEEP, JSON.stringify({ code, host, plan, started, me: this.me, name: this.name }))
    } catch {
      // No storage: a reload leaves the ride.
    }
  }

  /** `name` null: only listen. */
  private async open(code: string, name: string | null, plan: Plan | null, me: string = crypto.randomUUID(), started = false): Promise<void> {
    this.leave()
    if (!isCode(code) || !this.available()) return this.set({ status: 'failed' })
    const job = ++this.job
    this.me = me
    this.name = name ?? ''
    this.set({ ...OFF, status: 'joining', code, host: plan !== null, plan, started })
    if (name !== null) this.keep()
    try {
      const supabase = await account.client()
      if (job !== this.job) return
      const channel = supabase.channel(`together:${code}`, { config: { broadcast: { self: false, ack: false } } })
      this.channel = channel
      channel
        .on('broadcast', { event: EVENT }, ({ payload }) => job === this.job && this.hear(payload))
        .on('broadcast', { event: PHOTO_EVENT }, ({ payload }) => job === this.job && this.hearPhoto(payload))
        // Runs again after each reconnect: the library rejoins on its own.
        .subscribe((s) => {
          if (job !== this.job) return
          if (s === 'SUBSCRIBED') {
            if (this.state.status === 'joining') this.set({ status: name === null ? 'peek' : 'open' })
            this.send()
          } else if ((s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') && this.state.status === 'joining') this.set({ status: 'failed' })
        })
      this.timer = setInterval(this.tick, SEND_EVERY_MS)
    } catch (err) {
      console.error('Could not open the shared ride:', err)
      if (job === this.job) this.set({ status: 'failed' })
    }
  }

  /** The ride's latest numbers. Kept, and sent on the next beat; a change of phase goes at once. */
  tell = (mine: Mine): void => {
    const turned = this.mine?.phase !== mine.phase
    this.mine = mine
    if (turned) this.send()
  }

  /** The host starts both riders. */
  go = (): void => {
    const { host, friend, lost, goAt, started } = this.state
    if (!host || !friend || lost || goAt !== null || started) return
    this.set({ goAt: Date.now() + TOGETHER_COUNTDOWN_MS })
    this.send()
  }

  /** The countdown is over. */
  begun = (): void => {
    if (this.state.started) return
    this.set({ started: true })
    this.keep()
  }

  leave = (): void => {
    this.job++
    clearInterval(this.timer)
    const { channel } = this
    this.channel = null
    if (channel) {
      if (this.state.status === 'open') void channel.send({ type: 'broadcast', event: EVENT, payload: { v: 1, from: this.me, bye: true } })
      void channel.unsubscribe()
    }
    this.mine = null
    try {
      sessionStorage.removeItem(KEEP)
    } catch {
      // No storage: nothing was kept.
    }
    if (this.state.status !== 'off') this.set(OFF)
  }

  /** The friend's pace, for the ride, or null when there is none to keep. */
  pace = (): Pace | null => {
    const f = this.state.friend
    return f && !this.state.lost ? { at: f.at, moving: f.phase === 'riding', placeM: f.placeM, ownMps: f.ownMps, pairMps: f.pairMps } : null
  }

  private tick = (): void => {
    const { friend, lost, status } = this.state
    if (friend && !lost && Date.now() - friend.at > GONE_MS) this.set({ lost: true })
    if (status === 'open') this.send()
  }

  private send(): void {
    const { host, plan, friend, lost, goAt, started, status } = this.state
    if (!this.channel || status !== 'open') return
    const { look } = savedLook()
    void this.channel.send({
      type: 'broadcast',
      event: EVENT,
      payload: {
        v: 1,
        from: this.me,
        name: this.name,
        outfit: smallOutfit(look),
        ...(friend && hasOwnFace(friend.outfit) && !friend.photo && !lost ? { wantPhoto: true } : {}),
        ...(this.mine ?? { phase: 'lobby' }),
        // The plan, who has the second place, and the start come from the host only.
        // The start is sent as time left, so two clocks that disagree do not matter.
        ...(host ? { plan, with: lost ? null : (friend?.id ?? null), goInMs: goAt !== null ? goAt - Date.now() : started ? 0 : null } : {}),
      },
    })
  }

  private hear(payload: unknown): void {
    if (typeof payload !== 'object' || payload === null) return
    const m = payload as Record<string, unknown>
    const from = id(m.from)
    if (m.v !== 1 || !from || from === this.me || this.state.status === 'full') return
    const { host, friend, lost, goAt, started } = this.state
    // Two riders: a third is told so by not being named. A friend who reloaded comes back under a new id once the old one is silent or said bye.
    if (friend && friend.id !== from && !lost) return
    if (m.bye === true) {
      if (friend) this.set({ lost: true })
      return
    }
    const said = readPlan(m.plan)
    if (host ? said !== null : said === null) return
    if (!host && typeof m.with === 'string' && m.with !== this.me) {
      // Someone else has the place.
      clearInterval(this.timer)
      this.set({ status: 'full', friend: null })
      return
    }
    const now = Date.now()
    const p: Partial<TogetherState> = { friend: readFriend(m, from, now, friend?.id === from ? friend : null), lost: false }
    if (!host) {
      // The same plan again is the same object, so nothing is set up twice.
      p.plan = JSON.stringify(said) === JSON.stringify(this.state.plan) ? this.state.plan : said
      // A guest still on the invite's page is not started: the host says it again every second.
      if (this.state.status === 'open' && goAt === null && !started && typeof m.goInMs === 'number') p.goAt = now + num(m.goInMs, 0, TOGETHER_COUNTDOWN_MS)
    }
    const fresh = friend?.id !== from
    this.set(p)
    if (fresh) this.send()
    if (m.wantPhoto === true) this.sendPhoto()
  }

  private photoSentAt = 0
  private sendPhoto(): void {
    const { look, photo } = savedLook()
    if (!this.channel || this.state.status !== 'open' || !hasOwnFace(look) || !photo || Date.now() - this.photoSentAt < PHOTO_EVERY_MS) return
    this.photoSentAt = Date.now()
    void this.channel.send({ type: 'broadcast', event: PHOTO_EVENT, payload: { v: 1, from: this.me, photo } })
  }
  private hearPhoto(payload: unknown): void {
    const m = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>
    const { friend } = this.state
    const photo = cleanPhoto(m.photo)
    if (m.v === 1 && photo && friend && friend.id === m.from) this.set({ friend: { ...friend, photo } })
  }
}

export const together = new Together()
