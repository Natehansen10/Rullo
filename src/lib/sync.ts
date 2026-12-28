/**
 * The account sync: the signed-in rider's finished rides, their own files
 * and their settings, kept the same in this browser and in their account.
 *
 * - The browser stays the source of truth while riding. The sync runs only
 *   between rides, after a ride ends, after a file or ride is saved or
 *   deleted, at sign-in and when the page opens signed in.
 * - A ride is one gzipped file in Storage (`rides/<user id>/<start ms>.json.gz`,
 *   the backup's own ride shape) plus one small row in `rides`. Samples are
 *   never rows: one ride is one file.
 * - A ride's key across devices is its start time, as for a restore. Rides
 *   never change once ended, so there is nothing to merge: each side gets
 *   what it lacks. A deletion travels as a row marked deleted.
 * - Files are rows in `items`. Courses and imported workouts never change;
 *   built workouts can, and the later edit wins.
 * - Settings: if only one side changed since the last sync, that side wins.
 *   If both did, this browser wins. On the first sync of a browser, what the
 *   account has fills in what this browser has not set, as a restore does.
 * - The first sync claims what is saved here: every ride and file of the
 *   rider goes into the account.
 * - Everything read from the account is checked like a backup file before
 *   anything is written.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { account, RIDES_BUCKET, type AccountUser } from './account'
import { packRide, PROFILE_KEY, readCourse, readCustom, readRide, readWorkout, maxSettingChars, SETTING_KEYS } from './backup'
import { normalizeProfile, type Profile } from './profile'
import * as recorder from './recorder'
import type { FileKind } from './recorder'
import { cleanRiderName, currentRider, listRiders, renameRider } from './rider'

/** Wait this long after a change before syncing, so a burst of changes is one sync. */
const SOON_MS = 3000
/** Rows read per request: PostgREST returns at most 1000. */
const PAGE = 1000
/** Rides brought in per database transaction. */
const IMPORT_BATCH = 5
const STATE_KEY = 'ww.sync.state'
/** Which rider on this browser each account belongs to. Browser-wide on purpose: it is what keeps two riders off one account. */
const LINKS_KEY = 'ww.accountLinks'
const DEFAULT_NAME = /^Rider \d+$/

export interface SyncState {
  running: boolean
  /** A plain line while syncing ("Sending rides: 12 of 140"). */
  progress: string | null
  /** When the last sync finished, on this page or an earlier one. */
  lastAt: number | null
  /** Rides in the account after the last sync. */
  rides: number | null
  /** A plain sentence about the last sync, when it is worth saying. */
  message: string | null
  /** Goes up each time a sync changed what is saved in this browser. */
  version: number
}

/** What a sync changed in this browser, for the app to show. */
export interface Pulled {
  rides: boolean
  files: boolean
  /** The account's profile, taken in. The caller applies it, the way a restore's is. */
  profile: Profile | null
  /** Other settings were taken in (appearance among them). */
  settings: boolean
}

interface Saved {
  userId: string
  at: number
  /** The settings as they were after the last sync. */
  settingsHash: string
}

function readSaved(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null') as Partial<Saved> | null
    if (!v || typeof v.userId !== 'string' || typeof v.at !== 'number' || typeof v.settingsHash !== 'string') return null
    return { userId: v.userId, at: v.at, settingsHash: v.settingsHash }
  } catch {
    return null
  }
}

function writeSaved(v: Saved): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(v))
  } catch {
    // storage unavailable: the next sync is treated as a first one, which only adds
  }
}

function readLinks(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(LINKS_KEY) ?? '{}') as unknown
    return typeof v === 'object' && v !== null ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}

/** Whose an account is on this browser: the current rider's, another rider's (their id), or a rider's who is not here yet. */
export type AccountOwner = { is: 'me' } | { is: 'other'; id: string } | { is: 'new' }

/**
 * Tie the account to the rider who signed in, when it can be theirs. One
 * account is one rider, or their rides would mix: an account another rider
 * here already has is that rider's, and a second account on this rider is
 * somebody else on the same computer.
 */
export function claimAccount(userId: string): AccountOwner {
  const riders = listRiders()
  const me = riders?.current
  if (!riders || !me) return { is: 'me' }
  const links = readLinks()
  const owner = links[userId]
  if (owner !== me) {
    if (owner && riders.riders.some((r) => r.id === owner)) return { is: 'other', id: owner }
    if (Object.values(links).includes(me)) return { is: 'new' }
  }
  links[userId] = me
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify(links))
  } catch {
    // storage unavailable
  }
  return { is: 'me' }
}

/** Whether the current rider's rides here belong to an account already. If not, the next sign-in takes them in. */
export function riderHasAccount(): boolean {
  const me = currentRider()?.id
  return !!me && Object.values(readLinks()).includes(me)
}

/** Let an account go from this browser's riders (it was deleted). */
export function releaseAccount(userId: string): void {
  const links = readLinks()
  delete links[userId]
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify(links))
  } catch {
    // storage unavailable
  }
}

function settingsHere(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of SETTING_KEYS) {
    try {
      const v = localStorage.getItem(k)
      if (v !== null) out[k] = v
    } catch {
      // storage unavailable
    }
  }
  return out
}

const hashOf = (v: Record<string, string>) => JSON.stringify(Object.keys(v).sort().map((k) => [k, v[k]]))

/** Settings read from the account: only the known keys, no longer than each may be. */
function cleanSettings(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof v !== 'object' || v === null) return out
  for (const k of SETTING_KEYS) {
    const x = (v as Record<string, unknown>)[k]
    if (typeof x === 'string' && x.length <= maxSettingChars(k)) out[k] = x
  }
  return out
}

async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Blob([await new Response(stream).arrayBuffer()], { type: 'application/gzip' })
}

async function gunzip(blob: Blob): Promise<string> {
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer())
  // A file a browser or proxy already unpacked on the way: plain JSON.
  if (head[0] !== 0x1f || head[1] !== 0x8b) return blob.text()
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text()
}

const rideFile = (userId: string, startedAt: number) => `${userId}/${startedAt}.json.gz`

/** Every row of a query, a page at a time. */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw error
    out.push(...(data ?? []))
    if (!data || data.length < PAGE) return out
  }
}

type Listener = () => void

class Sync {
  private state: SyncState = { running: false, progress: null, lastAt: readSaved()?.at ?? null, rides: null, message: null, version: 0 }
  private listeners = new Set<Listener>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private again = false
  /** The app says when a ride is on: no sync then. */
  private rideOn = false
  private user: AccountUser | null = null
  private onPulled: ((p: Pulled) => void) | null = null

  subscribe = (fn: Listener) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getSnapshot = () => this.state

  private set(p: Partial<SyncState>) {
    this.state = { ...this.state, ...p }
    for (const fn of this.listeners) fn()
  }

  /** Once: what to do when a sync changed what is saved here. Saves and deletes start a sync on their own. */
  start(onPulled: (p: Pulled) => void): () => void {
    this.onPulled = onPulled
    return recorder.onSavedChange(() => this.request())
  }

  /** The signed-in user, or null once signed out. Syncs at once when someone signs in. */
  setUser(user: AccountUser | null): void {
    const was = this.user?.id
    this.user = user
    if (!user) {
      if (this.timer) clearTimeout(this.timer)
      this.timer = null
      this.set({ rides: null, message: null, progress: null })
      return
    }
    if (user.id !== was) this.request(0)
  }

  /** A ride started or ended. A sync waits for it to end, then runs. */
  setRideOn(on: boolean): void {
    const was = this.rideOn
    this.rideOn = on
    if (was && !on && this.again) this.request(0)
  }

  /** Sync soon (after `delayMs`), once. */
  request = (delayMs = SOON_MS): void => {
    if (!this.user) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.run()
    }, delayMs)
  }

  private async run(): Promise<void> {
    const user = this.user
    if (!user) return
    if (this.state.running || this.rideOn) {
      this.again = true
      return
    }
    this.again = false
    this.set({ running: true, progress: 'Syncing', message: null })
    const work = () => this.syncAll(user)
    try {
      // One tab at a time; another tab already syncing does this one's work too.
      const locks = navigator.locks
      if (locks) await locks.request('ww.sync', { ifAvailable: true }, (lock) => (lock ? work() : undefined))
      else await work()
    } catch (err) {
      console.error('Sync failed:', err)
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      this.set({
        message: offline
          ? "You're offline. Your rides are saved in this browser and sync when you're back online."
          : 'Could not sync with your account. Your rides are saved in this browser. Rullo tries again after your next ride.',
      })
    } finally {
      this.set({ running: false, progress: null })
    }
    if (this.again && !this.rideOn) this.request()
  }

  private async syncAll(user: AccountUser): Promise<void> {
    const supabase = await account.client()
    const saved = readSaved()
    const first = saved?.userId !== user.id
    const pulled: Pulled = { rides: false, files: false, profile: null, settings: false }
    const sent = await this.syncRides(supabase, user, pulled)
    await this.syncFiles(supabase, user, pulled)
    const settingsHash = await this.syncSettings(supabase, user, saved, first, pulled)
    const at = Date.now()
    writeSaved({ userId: user.id, at, settingsHash })
    const changed = pulled.rides || pulled.files || pulled.profile !== null || pulled.settings
    this.set({
      lastAt: at,
      version: this.state.version + (changed ? 1 : 0),
      message: first && sent > 0 ? `${sent} ${sent === 1 ? 'ride' : 'rides'} from this browser ${sent === 1 ? 'is' : 'are'} now in your account.` : null,
    })
    if (changed) this.onPulled?.(pulled)
  }

  /** Returns how many rides went up to the account. */
  private async syncRides(supabase: SupabaseClient, user: AccountUser, pulled: Pulled): Promise<number> {
    type Row = { started_at: number; deleted: boolean }
    const rows = await all<Row>((a, b) => supabase.from('rides').select('started_at, deleted').eq('user_id', user.id).order('started_at').range(a, b))
    const remote = new Map<number, boolean>()
    for (const r of rows) if (typeof r.started_at === 'number') remote.set(Number(r.started_at), r.deleted === true)
    const bucket = supabase.storage.from(RIDES_BUCKET)

    // Rides deleted here: delete the account's copy, keep a row saying so.
    const deletions = recorder.readDeletions()
    const passed: number[] = []
    for (const t of deletions.rides) {
      if (remote.get(t) === false) {
        const { error } = await supabase.from('rides').upsert({ user_id: user.id, started_at: t, ended_at: t, samples: 0, deleted: true, updated_at: new Date().toISOString() })
        if (error) throw error
        await bucket.remove([rideFile(user.id, t)])
        remote.set(t, true)
      }
      passed.push(t)
    }
    recorder.forgetDeletions({ rides: passed, files: [] })
    const deletedHere = new Set(deletions.rides)

    const local = await recorder.listEndedRides()
    const here = new Map(local.map((r) => [r.startedAt, r]))

    // Deleted on another device.
    for (const [t, deleted] of remote) {
      const r = here.get(t)
      if (deleted && r && (await recorder.deleteEndedRide(r.id, { fromSync: true }))) pulled.rides = true
    }

    // In the account, not here: bring them in.
    const wanted = [...remote].filter(([t, deleted]) => !deleted && !here.has(t) && !deletedHere.has(t)).map(([t]) => t)
    for (let i = 0; i < wanted.length; i += IMPORT_BATCH) {
      this.set({ progress: `Bringing in rides: ${Math.min(i + IMPORT_BATCH, wanted.length)} of ${wanted.length}` })
      const batch: recorder.ImportRows['rides'] = []
      for (const t of wanted.slice(i, i + IMPORT_BATCH)) {
        const { data, error } = await bucket.download(rideFile(user.id, t))
        if (error || !data) {
          console.error(`Ride ${t} is in the account without its file:`, error)
          continue
        }
        try {
          const one = readRide(JSON.parse(await gunzip(data)))
          if (one.ride.startedAt === t) batch.push(one)
        } catch (err) {
          console.error(`Ride ${t} in the account could not be read:`, err)
        }
      }
      if (batch.length === 0) continue
      const c = await recorder.importRows({ rides: batch, courses: [], workouts: [], customWorkouts: [] }, undefined, { fromSync: true })
      if (c.rides > 0) pulled.rides = true
    }

    // Here, not in the account: send them up. A ride with no samples has nothing to keep, and a fake-trainer ride is a test.
    const toSend = local.filter((r) => !remote.has(r.startedAt) && r.origin !== 'fake')
    let sent = 0
    for (let i = 0; i < toSend.length; i++) {
      const r = toSend[i]
      this.set({ progress: `Sending rides: ${i + 1} of ${toSend.length}` })
      const samples = await recorder.getSamples(r.id)
      if (samples.length === 0) continue
      const file = await gzip(JSON.stringify(packRide(r, samples)))
      const { error: upError } = await bucket.upload(rideFile(user.id, r.startedAt), file, { upsert: true, contentType: 'application/gzip' })
      if (upError) throw upError
      const ended = r.endedAt ?? samples[samples.length - 1].t + 1000
      const { error } = await supabase
        .from('rides')
        .upsert({ user_id: user.id, started_at: r.startedAt, ended_at: ended, samples: samples.length, deleted: false, updated_at: new Date().toISOString() })
      if (error) throw error
      remote.set(r.startedAt, false)
      sent++
    }
    this.set({ rides: [...remote.values()].filter((d) => !d).length })
    return sent
  }

  private async syncFiles(supabase: SupabaseClient, user: AccountUser, pulled: Pulled): Promise<void> {
    type Row = { kind: FileKind; id: string; edited_at: number; deleted: boolean }
    const rows = await all<Row>((a, b) => supabase.from('items').select('kind, id, edited_at, deleted').eq('user_id', user.id).order('id').range(a, b))
    const key = (kind: FileKind, id: string) => `${kind}:${id}`
    const remote = new Map<string, Row>()
    for (const r of rows) if (r.kind === 'course' || r.kind === 'workout' || r.kind === 'custom') remote.set(key(r.kind, r.id), { ...r, edited_at: Number(r.edited_at) })

    const deletions = recorder.readDeletions()
    const passed: string[] = []
    for (const k of deletions.files) {
      const r = remote.get(k)
      if (r && !r.deleted) {
        const { error } = await supabase
          .from('items')
          .upsert({ user_id: user.id, kind: r.kind, id: r.id, body: null, edited_at: Date.now(), deleted: true, updated_at: new Date().toISOString() })
        if (error) throw error
        r.deleted = true
      }
      passed.push(k)
    }
    recorder.forgetDeletions({ rides: [], files: passed })
    const deletedHere = new Set(deletions.files)

    const rowsHere = await recorder.exportRows()
    const local = new Map<string, { kind: FileKind; id: string; edited: number; body: object }>()
    for (const c of rowsHere.courses) local.set(key('course', c.id), { kind: 'course', id: c.id, edited: c.addedAt, body: { id: c.id, name: c.name, gpx: c.gpx, addedAt: c.addedAt } })
    for (const w of rowsHere.workouts) local.set(key('workout', w.id), { kind: 'workout', id: w.id, edited: w.addedAt, body: { id: w.id, name: w.name, zwo: w.zwo, addedAt: w.addedAt } })
    for (const w of rowsHere.customWorkouts)
      local.set(key('custom', w.id), {
        kind: 'custom',
        id: w.id,
        edited: w.updatedAt,
        body: { id: w.id, name: w.name, description: w.description, tag: w.tag, steps: w.steps, createdAt: w.createdAt, updatedAt: w.updatedAt, v: 1 },
      })

    for (const [k, r] of remote) {
      const mine = local.get(k)
      if (r.deleted) {
        if (mine) {
          await recorder.removeSyncedFile(r.kind, r.id)
          pulled.files = true
        }
        continue
      }
      if (deletedHere.has(k)) continue
      // Missing here, or a later edit of a built workout: take the account's.
      if (!mine || r.edited_at > mine.edited) {
        const { data, error } = await supabase.from('items').select('body').eq('user_id', user.id).eq('kind', r.kind).eq('id', r.id).maybeSingle()
        if (error) throw error
        try {
          const body = (data as { body?: unknown } | null)?.body
          const row = r.kind === 'course' ? readCourse(body) : r.kind === 'workout' ? readWorkout(body) : readCustom(body)
          if (row.id !== r.id) throw new Error('id does not match')
          await recorder.putSyncedFile(r.kind, row)
          pulled.files = true
        } catch (err) {
          console.error(`A file in the account could not be read (${k}):`, err)
        }
      }
    }

    for (const [k, mine] of local) {
      const r = remote.get(k)
      if (r && (r.deleted || r.edited_at >= mine.edited)) continue
      const { error } = await supabase
        .from('items')
        .upsert({ user_id: user.id, kind: mine.kind, id: mine.id, body: mine.body, edited_at: mine.edited, deleted: false, updated_at: new Date().toISOString() })
      if (error) throw error
    }
  }

  /** Returns the settings' hash as they are now in both places. */
  private async syncSettings(supabase: SupabaseClient, user: AccountUser, saved: Saved | null, first: boolean, pulled: Pulled): Promise<string> {
    const { data, error } = await supabase.from('settings').select('name, settings').eq('user_id', user.id).maybeSingle()
    if (error) throw error
    const row = data as { name?: unknown; settings?: unknown } | null
    const theirs = row ? cleanSettings(row.settings) : null
    const mine = settingsHere()
    const take = (k: string, v: string) => {
      if (k === PROFILE_KEY) {
        try {
          pulled.profile = normalizeProfile(JSON.parse(v) as Partial<Profile>)
          localStorage.setItem(k, JSON.stringify(pulled.profile))
        } catch {
          // not a profile: skip it
        }
        return
      }
      try {
        localStorage.setItem(k, v)
        pulled.settings = true
      } catch {
        // storage unavailable
      }
    }

    if (theirs) {
      const theirHash = hashOf(theirs)
      if (first) {
        // As a restore: the account fills in only what this browser has not set.
        for (const [k, v] of Object.entries(theirs)) if (!(k in mine)) take(k, v)
        const name = cleanRiderName(row?.name)
        const me = currentRider()
        if (name && me && DEFAULT_NAME.test(me.name)) renameRider(me.id, name)
      } else if (hashOf(mine) === saved?.settingsHash && theirHash !== saved.settingsHash) {
        // Changed only in the account (on another device): take it.
        for (const [k, v] of Object.entries(theirs)) if (mine[k] !== v) take(k, v)
        const name = cleanRiderName(row?.name)
        const me = currentRider()
        if (name && me && name !== me.name) renameRider(me.id, name)
      }
    }

    const now = settingsHere()
    const nowHash = hashOf(now)
    const name = currentRider()?.name ?? null
    if (!theirs || hashOf(theirs) !== nowHash || cleanRiderName(row?.name) !== (name ?? '')) {
      const { error: upError } = await supabase.from('settings').upsert({ user_id: user.id, name, settings: now, updated_at: new Date().toISOString() })
      if (upError) throw upError
    }
    return nowHash
  }
}

export const sync = new Sync()
