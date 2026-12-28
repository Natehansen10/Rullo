/**
 * The phone remote: a phone that steps the load of the ride on the computer.
 * See docs/phone-remote.md.
 *
 * - The two meet in a Supabase Realtime broadcast channel named after a long
 *   random code. The code is in the QR code the computer shows, and it is the
 *   only key: no account is needed, and nothing sent here is stored.
 * - The computer is in charge. The phone asks for a step; the computer checks
 *   it, makes it through the ride's own buttons, and says what the load is now.
 * - The ride never waits on it. No connection means the computer's own controls.
 * - Everything received is checked: anyone with the code can write.
 *
 * This file knows nothing of the ride, so the phone's page can load without it.
 * The computer's side is joined to the ride in remoteRide.ts.
 */
import type { RealtimeChannel } from '@supabase/supabase-js'
import { ERG_MAX_W, ERG_MIN_W, INTENSITY_MAX_PCT, INTENSITY_MIN_PCT } from '../config'
import { account, accountsSetUp } from './account'

const EVENT = 'm'
const CODE = /^[a-z2-7]{26}$/
const BEAT_MS = 1000
/** The phone says it is there this often. */
const HELLO_MS = 4000
/** No word from the phone for this long: the computer stops sending. */
const PHONE_GONE_MS = 12_000
/** No word from the computer for this long: the phone's numbers are not live and its buttons do nothing. */
export const COMPUTER_LOST_MS = 3500
/** The computer refuses a press made against numbers older than this, such as one held up by a bad connection. */
const PRESS_FRESH_MS = 4000
/** The most often either side sends on top of its beat. */
const SEND_GAP_MS = 120
/** The biggest change one message can ask for. A long slide is several messages. */
export const STEP_MAX = 25

/** What a step changes: the workout's intensity (%), the rider's own watts, the resistance (%) or the hill feel (%). */
export const LOADS = ['intensity', 'watts', 'resistance', 'feel'] as const
export type Load = (typeof LOADS)[number]
export const LOAD_RANGE: Record<Load, readonly [number, number]> = {
  intensity: [INTENSITY_MIN_PCT, INTENSITY_MAX_PCT],
  watts: [ERG_MIN_W, ERG_MAX_W],
  resistance: [0, 100],
  feel: [0, 100],
}
export const REMOTE_MODES = ['resistance', 'erg', 'grade'] as const
export type RemoteMode = (typeof REMOTE_MODES)[number]
export const REMOTE_PHASES = ['idle', 'ready', 'riding', 'ended'] as const

/** What the phone shows. Never heart rate, weight, a name or where the rider is. */
export interface RemoteView {
  phase: (typeof REMOTE_PHASES)[number]
  /** The trainer is connected and its numbers are live. */
  live: boolean
  paused: boolean
  powerW: number | null
  cadenceRpm: number | null
  /** For the zone colors on the phone. */
  ftpW: number
  mode: RemoteMode
  modes: RemoteMode[]
  load: Load
  /** The load's own number: % or W. */
  value: number
  /** The watts the trainer is asked to hold, or null where watts are not what is set. */
  targetW: number | null
  /** The interval the rider is in. Null with no workout running. */
  interval: { index: number; of: number; label: string; leftS: number; nextW: number | null } | null
}

export type Press =
  | { do: 'step'; load: Load; by: number }
  | { do: 'mode'; mode: RemoteMode }
  /** The interval on the phone's screen: pressing twice never skips two. */
  | { do: 'skip'; index: number }
  | { do: 'start' }
  | { do: 'end' }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null)
const int = (v: unknown, lo: number, hi: number): number | null => {
  const n = num(v, lo, hi)
  return n === null ? null : Math.round(n)
}
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => list.find((x) => x === v) ?? null
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 40) : '')

export function readPress(v: unknown): Press | null {
  if (!isObj(v)) return null
  if (v.do === 'start' || v.do === 'end') return { do: v.do }
  if (v.do === 'mode') {
    const mode = oneOf(REMOTE_MODES, v.mode)
    return mode && { do: 'mode', mode }
  }
  if (v.do === 'skip') {
    const index = int(v.index, 0, 1e4)
    return index === null ? null : { do: 'skip', index }
  }
  if (v.do === 'step') {
    const load = oneOf(LOADS, v.load)
    const by = int(v.by, -STEP_MAX, STEP_MAX)
    return load && by ? { do: 'step', load, by } : null
  }
  return null
}

export function readView(v: unknown): RemoteView | null {
  if (!isObj(v)) return null
  const phase = oneOf(REMOTE_PHASES, v.phase)
  const mode = oneOf(REMOTE_MODES, v.mode)
  const load = oneOf(LOADS, v.load)
  const value = int(v.value, 0, 3000)
  const ftpW = int(v.ftpW, 50, 700)
  if (!phase || !mode || !load || value === null || ftpW === null) return null
  const i = isObj(v.interval) ? v.interval : null
  return {
    phase,
    live: v.live === true,
    paused: v.paused === true,
    powerW: int(v.powerW, 0, 3000),
    cadenceRpm: int(v.cadenceRpm, 0, 250),
    ftpW,
    mode,
    modes: REMOTE_MODES.filter((m) => Array.isArray(v.modes) && v.modes.includes(m)),
    load,
    value,
    targetW: int(v.targetW, 0, 3000),
    interval: i && { index: int(i.index, 0, 1e4) ?? 0, of: int(i.of, 0, 1e4) ?? 0, label: text(i.label), leftS: num(i.leftS, 0, 1e5) ?? 0, nextW: int(i.nextW, 0, 3000) },
  }
}

/** 130 random bits: nobody finds a ride by guessing. */
export function newRemoteCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(26)), (b) => 'abcdefghijklmnopqrstuvwxyz234567'[b & 31]).join('')
}
export const isRemoteCode = (v: string): boolean => CODE.test(v)
/** It needs the account service's address, not a sign-in. */
export const remoteAvailable = accountsSetUp

export type LinkStatus = 'off' | 'joining' | 'open' | 'failed'

/** One end of the channel: open it, hear what comes, send when it is up. */
class Link {
  private channel: RealtimeChannel | null = null
  private job = 0
  private up = false

  constructor(
    private hear: (m: Record<string, unknown>) => void,
    private onStatus: (s: LinkStatus) => void,
  ) {}

  async open(code: string): Promise<void> {
    this.close()
    if (!isRemoteCode(code) || !accountsSetUp()) return this.onStatus('failed')
    const job = ++this.job
    this.onStatus('joining')
    try {
      const supabase = await account.client()
      if (job !== this.job) return
      this.channel = supabase
        .channel(`remote:${code}`, { config: { broadcast: { self: false, ack: false } } })
        .on('broadcast', { event: EVENT }, ({ payload }) => {
          if (job === this.job && isObj(payload) && payload.v === 1) this.hear(payload)
        })
        // Runs again after each reconnect: the library rejoins on its own.
        .subscribe((s) => {
          if (job !== this.job) return
          this.up = s === 'SUBSCRIBED'
          this.onStatus(this.up ? 'open' : s === 'CLOSED' ? 'failed' : 'joining')
        })
    } catch (err) {
      console.error('Could not open the phone remote:', err)
      if (job === this.job) this.onStatus('failed')
    }
  }

  /** False when there is no connection: nothing is kept to send later. */
  send(m: Record<string, unknown>): boolean {
    if (!this.channel || !this.up) return false
    void this.channel.send({ type: 'broadcast', event: EVENT, payload: { v: 1, ...m } })
    return true
  }

  close(): void {
    this.job++
    this.up = false
    void this.channel?.unsubscribe()
    this.channel = null
  }
}

class Store<T extends object> {
  private listeners = new Set<() => void>()
  constructor(protected state: T) {}
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  getSnapshot = () => this.state
  protected set(p: Partial<T>) {
    this.state = { ...this.state, ...p }
    for (const fn of this.listeners) fn()
  }
}

export interface HostState {
  status: LinkStatus
  /** A phone is there now. */
  phone: boolean
  /** The last thing the phone changed, for the note on the ride screen. */
  echo: Echo | null
}

export interface Echo {
  /** One note. Quick presses share it, and it goes on counting from where the first began. */
  id: number
  at: number
  press: Press
  before: RemoteView
  after: RemoteView
}
/** Presses this close together are one note. */
const ECHO_JOIN_MS = 1500

/** The computer's end. It is silent until a phone says hello. */
export class RemoteHost extends Store<HostState> {
  private link = new Link(
    (m) => this.hear(m),
    (status) => this.set({ status }),
  )
  /** Each view sent has a number; a press says which one it was made on. */
  private beat = 0
  private sentAt: number[] = []
  private said = ''
  private last = 0
  private heardAt = 0
  /** The last press from each phone, so none is made twice. */
  private seen = new Map<string, number>()
  private timer: ReturnType<typeof setInterval> | undefined

  constructor(
    private view: () => RemoteView,
    private press: (p: Press) => void,
  ) {
    super({ status: 'off', phone: false, echo: null })
  }

  open(code: string): void {
    this.close()
    // Presses name a view by its number: starting somewhere new each time, one meant for before a reload fits none.
    this.beat = crypto.getRandomValues(new Uint32Array(1))[0]
    this.timer = setInterval(this.tick, BEAT_MS)
    void this.link.open(code)
  }

  close(): void {
    clearInterval(this.timer)
    if (this.state.phone) this.link.send({ k: 'bye' })
    this.link.close()
    this.seen.clear()
    this.sentAt = []
    this.set({ status: 'off', phone: false, echo: null })
  }

  /** The ride changed. Sent at once when it is something the phone acts on; the rest waits for the beat. */
  changed = (): void => {
    if (!this.state.phone || Date.now() - this.last < SEND_GAP_MS) return
    if (this.gist(this.view()) !== this.said) this.say()
  }

  private gist(v: RemoteView): string {
    return [v.phase, v.live, v.paused, v.mode, v.load, v.value, v.targetW, v.interval?.index].join()
  }

  private tick = (): void => {
    if (!this.state.phone) return
    if (Date.now() - this.heardAt > PHONE_GONE_MS) this.set({ phone: false })
    else this.say()
  }

  private say(): void {
    const view = this.view()
    if (!this.link.send({ k: 'view', n: ++this.beat, view })) return
    this.said = this.gist(view)
    this.last = Date.now()
    this.sentAt.push(this.last)
    // Enough to look up any press that is still fresh.
    if (this.sentAt.length > 64) this.sentAt.shift()
  }

  /** Whether view number n went out a moment ago. */
  private fresh(n: unknown): boolean {
    if (typeof n !== 'number') return false
    const at = this.sentAt[this.sentAt.length - 1 - (this.beat - n)]
    return at !== undefined && Date.now() - at <= PRESS_FRESH_MS
  }

  private note(press: Press, before: RemoteView, after: RemoteView): void {
    // A press at the end of the range, or one the ride did not take, changes nothing and says nothing.
    if (this.gist(before) === this.gist(after)) return
    const last = this.state.echo
    const at = Date.now()
    const joined = press.do === 'step' && last?.press.do === 'step' && last.press.load === press.load && at - last.at < ECHO_JOIN_MS
    this.set({ echo: { id: joined ? last.id : (last?.id ?? 0) + 1, at, press, before: joined ? last.before : before, after } })
  }

  private hear(m: Record<string, unknown>): void {
    if (typeof m.from !== 'string' || m.from.length > 40) return
    if (m.k !== 'hello' && m.k !== 'press') return
    this.heardAt = Date.now()
    if (!this.state.phone) this.set({ phone: true })
    if (m.k === 'hello') return this.say()
    const p = readPress(m.press)
    const id = typeof m.id === 'number' ? m.id : 0
    if (!p || !this.fresh(m.on) || id <= (this.seen.get(m.from) ?? 0)) return this.say()
    if (this.seen.size > 20) this.seen.clear()
    this.seen.set(m.from, id)
    const before = this.view()
    this.press(p)
    this.note(p, before, this.view())
    this.say()
  }
}

export interface PhoneState {
  status: LinkStatus
  view: RemoteView | null
  /** The computer is not answering: the numbers are old and a press does nothing. */
  lost: boolean
  /** Where the rider's own presses have put the load, until the computer has said the same. Null when there are none on the way. */
  ahead: number | null
}
/** Long enough for a press to reach the computer and its answer to come back. */
const AHEAD_MS = 900

/** The phone's end. */
export class RemotePhone extends Store<PhoneState> {
  private link = new Link(
    (m) => this.hear(m),
    (status) => {
      this.set({ status })
      if (status === 'open') this.hello()
    },
  )
  private me = crypto.randomUUID()
  private id = 0
  private on = 0
  private heardAt = 0
  private helloAt = 0
  private timer: ReturnType<typeof setInterval> | undefined
  /** Steps not sent yet: quick taps and a slide go as one. */
  private owed: { load: Load; by: number } | null = null
  private flushTimer: ReturnType<typeof setTimeout> | undefined
  private flushedAt = 0
  private steppedAt = 0

  constructor() {
    super({ status: 'off', view: null, lost: true, ahead: null })
  }

  open(code: string): void {
    this.close()
    this.timer = setInterval(this.tick, 500)
    void this.link.open(code)
  }

  close(): void {
    clearInterval(this.timer)
    this.drop()
    this.link.close()
    this.set({ status: 'off', view: null, lost: true, ahead: null })
  }

  /** The phone's screen came back on: ask at once instead of at the next beat. */
  wake = (): void => {
    this.tick()
    this.hello()
  }

  /** Change the load. False when the computer is not there to do it. */
  step = (load: Load, by: number): boolean => {
    const { view, lost, ahead } = this.state
    if (lost || view?.load !== load || (view.phase !== 'ready' && view.phase !== 'riding')) return false
    const from = ahead ?? view.value
    const [lo, hi] = LOAD_RANGE[load]
    const to = Math.min(hi, Math.max(lo, from + by))
    by = to - from
    if (by === 0) return false
    this.steppedAt = Date.now()
    this.set({ ahead: to })
    if (this.owed && this.owed.load === load) this.owed.by += by
    else this.owed = { load, by }
    if (this.flushTimer === undefined) this.flushTimer = setTimeout(this.flush, Math.max(0, this.flushedAt + SEND_GAP_MS - Date.now()))
    return true
  }

  press = (p: Exclude<Press, { do: 'step' }>): boolean => {
    if (this.state.lost) return false
    return this.send(p)
  }

  private flush = (): void => {
    this.flushTimer = undefined
    const o = this.owed
    this.owed = null
    if (!o || this.state.lost || o.by === 0) return
    const by = Math.min(STEP_MAX, Math.max(-STEP_MAX, o.by))
    this.flushedAt = Date.now()
    if (!this.send({ do: 'step', load: o.load, by })) return
    if (o.by === by) return
    this.owed = { load: o.load, by: o.by - by }
    this.flushTimer = setTimeout(this.flush, SEND_GAP_MS)
  }

  private drop(): void {
    clearTimeout(this.flushTimer)
    this.flushTimer = undefined
    this.owed = null
  }

  private send(press: Press): boolean {
    return this.link.send({ k: 'press', from: this.me, id: ++this.id, on: this.on, press })
  }

  private hello(): void {
    this.helloAt = Date.now()
    this.link.send({ k: 'hello', from: this.me })
  }

  private tick = (): void => {
    const now = Date.now()
    if (!this.state.lost && now - this.heardAt > COMPUTER_LOST_MS) {
      this.drop()
      this.set({ lost: true, ahead: null })
    }
    if (this.state.ahead !== null && now - this.steppedAt > AHEAD_MS) this.set({ ahead: null })
    // Asks more often while it is waiting for the computer.
    if (now - this.helloAt >= (this.state.lost ? BEAT_MS : HELLO_MS)) this.hello()
  }

  private hear(m: Record<string, unknown>): void {
    if (m.k === 'bye') {
      this.drop()
      return this.set({ lost: true, ahead: null })
    }
    if (m.k !== 'view' || typeof m.n !== 'number') return
    const view = readView(m.view)
    if (!view) return
    this.on = m.n
    this.heardAt = Date.now()
    const { ahead } = this.state
    const settled = ahead === null || view.load !== this.state.view?.load || view.value === ahead || Date.now() - this.steppedAt > AHEAD_MS
    this.set({ view, lost: false, ahead: settled ? null : ahead })
  }
}
