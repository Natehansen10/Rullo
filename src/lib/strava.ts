/**
 * Strava upload, browser side. The rider connects once (OAuth), then uploads
 * a finished ride: with Post to Strava, or on its own when it ends if the
 * rider has turned that on.
 *
 * - Signed in to Rullo, the connection is kept with the rider's account, on
 *   the server: connect once, and any browser they sign in on can upload. The
 *   tokens never reach a browser (server/connections.js).
 * - Signed out, or where the server has no account database, the tokens live
 *   in this browser (localStorage), as before accounts. The first time a
 *   signed-in rider's Strava is needed, those move into the account.
 * - Disconnect clears the connection and revokes access at Strava.
 * - Every call goes through the app's own functions in /api/strava. Strava's
 *   docs say nothing about calling the API from a browser (CORS), and the
 *   token exchange needs the client secret, which only the server has.
 * - Nothing is ever read back from Strava except the athlete's name at
 *   sign-in and the state of an upload the rider made.
 *
 * Built from Strava's docs as read on Nov 20, 2026 (Authentication, Uploads).
 */

import { account } from './account'
import { replaceAddress } from './nav'

/** The smallest scope that allows an upload. Nothing is read. */
const SCOPE = 'activity:write'
const AUTHORIZE_URL = 'https://www.strava.com/oauth/authorize'
const TOKENS_KEY = 'ww.strava'
const PENDING_KEY = 'ww.strava.signin'
/** Per rider: listed in `RIDER_KEYS` (rider.ts). '1' is on; anything else, or nothing, is off: the rider presses Post to Strava (since Jan 2, 2027). */
const AUTO_KEY = 'ww.stravaAuto'
/** A shorter ride than this is a test spin: it waits for a click. */
export const AUTO_UPLOAD_MIN_S = 120
/** A sign-in that takes longer than this to come back is not trusted. */
const SIGNIN_MAX_MS = 15 * 60 * 1000
/** Refresh when the access token has less than this left. */
const REFRESH_MARGIN_S = 300
/** Strava asks for a second or more between checks; processing takes about 2 s on average. */
const POLL_FIRST_MS = 2000
/** Then each wait is longer, up to this: a slow ride must not use up Strava's limit on calls. About 75 s in all. */
const POLL_LAST_MS = 8000
const POLL_MAX_TRIES = 12

export interface StravaTokens {
  accessToken: string
  refreshToken: string
  /** Seconds since the epoch. */
  expiresAt: number
  athlete: string
  /** Strava's number for the athlete. Absent on a connection made before Dec 28, 2026. */
  athleteId?: number
}

/** Does a ride go to Strava on its own when it ends? */
export function autoUploadOn(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) === '1'
  } catch {
    // Can't tell what the rider chose: leave it to a click.
    return false
  }
}

export function setAutoUpload(on: boolean): void {
  try {
    localStorage.setItem(AUTO_KEY, on ? '1' : '0')
  } catch {
    // storage unavailable
  }
}

export type UploadPhase = 'idle' | 'uploading' | 'processing'

export interface StravaState {
  /** unknown: not asked yet. off: STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET are not set on the server. */
  setup: 'unknown' | 'on' | 'off'
  /** The connected athlete's name, or null. */
  athlete: string | null
  /** Kept with the rider's Rullo account, not just in this browser. */
  inAccount: boolean
  /** Connecting or disconnecting. */
  busy: boolean
  upload: UploadPhase
  /** A plain sentence about the last thing that went wrong, or a note. */
  message: string | null
}

/** What an upload came to. `pending`: Strava has it and is still working on it. */
export type UploadResult =
  | { kind: 'done'; activityId: string | null; duplicate: boolean; uploadId: string | null }
  | { kind: 'pending'; uploadId: string }
  /** `retry`: nothing is wrong with the ride, so sending it later can work. */
  | { kind: 'failed'; message: string; retry: boolean }

const MESSAGES = {
  offline: "You're offline.",
  down: 'Strava is not responding. Try again later.',
  rateLimited: "Strava's rate limit is reached. Try again in 15 minutes.",
  revoked: 'Strava access was removed. Connect again to post.',
  declined: 'Strava was not allowed to upload. Connect again and leave the upload box checked.',
  badKeys: "Rullo's own Strava keys were not accepted. Whoever runs this site needs to check them (README, Deploy).",
  appFull: 'Strava turned the connection down. Rullo may be at the number of riders Strava allows it.',
  noPermission: 'Strava did not get permission to upload. Disconnect, connect again, and leave the upload box checked.',
  notSetUp: 'Strava upload is not set up yet.',
  refused: "This ride can't be uploaded.",
  fake: "A ride from the fake trainer can't be uploaded.",
  cancelled: 'Strava sign-in was cancelled.',
  unverified: 'The Strava sign-in could not be verified. Try connecting again.',
  signInFailed: 'Strava did not accept the sign-in. Try connecting again.',
  removeByHand: 'Disconnected here. Strava could not be reached to remove access: remove Rullo under Settings, My Apps on strava.com.',
  signedOut: 'Your Rullo sign-in has expired. Sign in again on the Profile tab, under Account, then upload.',
  accountDown: "Rullo's account service is not responding. Try again later.",
  stillProcessing: 'Strava is still processing the ride. Check again in a minute.',
} as const

function loadTokens(): StravaTokens | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKENS_KEY) ?? 'null') as Partial<StravaTokens> | null
    if (!t || typeof t.accessToken !== 'string' || typeof t.refreshToken !== 'string' || typeof t.expiresAt !== 'number') return null
    return { accessToken: t.accessToken, refreshToken: t.refreshToken, expiresAt: t.expiresAt, athlete: typeof t.athlete === 'string' ? t.athlete.slice(0, 80) : '', ...(Number.isSafeInteger(t.athleteId) ? { athleteId: t.athleteId } : {}) }
  } catch {
    return null
  }
}

function saveTokens(t: StravaTokens | null): void {
  try {
    if (t) localStorage.setItem(TOKENS_KEY, JSON.stringify(t))
    else localStorage.removeItem(TOKENS_KEY)
  } catch {
    // storage unavailable: connected for this session only
  }
}

interface Reply {
  /** 0: the request never got an answer (offline, or the function is not there). */
  status: number
  body: Record<string, unknown> | null
}

/** Call one of the app's own functions. Never throws. */
async function call(path: string, init?: RequestInit): Promise<Reply> {
  try {
    const res = await fetch(path, { ...init, cache: 'no-store', credentials: 'omit' })
    let body: Record<string, unknown> | null = null
    try {
      const parsed: unknown = await res.json()
      if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>
    } catch {
      // Not JSON: the function is not deployed here (local dev serves the page instead).
    }
    return { status: res.status, body }
  } catch {
    return { status: 0, body: null }
  }
}

interface PendingSignIn {
  state?: unknown
  origin?: unknown
  rideId?: unknown
  /** The Rullo account the connection is for, or null for this browser. */
  userId?: unknown
  at?: unknown
}

/** The sign-in this tab started, read once and removed. */
function takePending(): PendingSignIn | null {
  try {
    const p: unknown = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null')
    sessionStorage.removeItem(PENDING_KEY)
    return p && typeof p === 'object' ? (p as PendingSignIn) : null
  } catch {
    return null
  }
}

const errorOf = (r: Reply): string => (typeof r.body?.error === 'string' && r.status >= 400 ? r.body.error : '')
const isDigits = (v: unknown): v is string => typeof v === 'string' && /^\d{1,20}$/.test(v)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The link to an activity. The id is digits only, checked wherever it comes from. */
export function activityUrl(activityId: string): string | null {
  return isDigits(activityId) ? `https://www.strava.com/activities/${activityId}` : null
}

class Strava {
  private listeners = new Set<() => void>()
  private tokens = loadTokens()
  private clientId: string | null = null
  private configAsked: Promise<void> | null = null
  /** Can the server keep a connection with an account? */
  private accountsOn = false
  /** The signed-in rider, set by the app. */
  private userId: string | null = null
  /** Strava did not let Rullo upload last time: ask on its page again, even if it knows Rullo. */
  private askAgain = false
  /** The account's connection has been read for `userId`. */
  private linkP: Promise<void> | null = null
  private state: StravaState = { setup: 'unknown', athlete: this.tokens ? this.tokens.athlete || 'your Strava account' : null, inAccount: false, busy: false, upload: 'idle', message: null }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getSnapshot = () => this.state

  private set(patch: Partial<StravaState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((fn) => fn())
  }

  clearMessage = () => {
    if (this.state.message) this.set({ message: null })
  }

  /**
   * Ask the server whether Strava upload is set up. Called only where Strava
   * shows (the Profile tab, an ended ride), never at page load, so the app
   * does not depend on a server. No answer, or an answer that is not ours
   * (local dev), counts as not set up, with nothing in the console.
   * For a signed-in rider it then reads the connection in their account.
   */
  checkSetup = async (): Promise<void> => {
    await this.readConfig()
    if (!this.accountsOn || !this.userId) return
    this.linkP ??= this.readLink(this.userId)
    await this.linkP
  }

  /**
   * After `checkSetup`: is Strava connected? 'unknown' when that could not be
   * asked (offline, a server down), so a ride is kept waiting, not given up.
   */
  connected = (): 'yes' | 'no' | 'unknown' => {
    if (this.state.athlete) return 'yes'
    if (!this.configAsked) return 'unknown'
    return this.accountsOn && this.userId && !this.linkP ? 'unknown' : 'no'
  }

  /** Who is signed in to Rullo, or null. Nothing is asked of the server until Strava is next needed. */
  setUser = (userId: string | null) => {
    if (userId === this.userId) return
    this.userId = userId
    this.linkP = null
    // The last person's connection goes with them; a browser's own shows again.
    this.set({ inAccount: false, athlete: this.localAthlete() })
    // Strava is on screen, or was: read this rider's now.
    if (userId && this.configAsked) void this.checkSetup()
  }

  private localAthlete = () => (this.tokens ? this.tokens.athlete || 'your Strava account' : null)

  /** One call to our own functions as the signed-in rider. */
  private async asAccount(path: string, init: RequestInit = {}): Promise<Reply> {
    const jwt = await account.accessToken()
    if (!jwt) return { status: 401, body: { error: 'signed_out' } }
    return call(path, { ...init, headers: { ...(init.headers as Record<string, string>), 'x-rullo-account': jwt } })
  }

  /** What the account has. A connection made in this browser before moves in when the account has none. */
  private async readLink(userId: string): Promise<void> {
    const r = await this.asAccount('/api/strava/account')
    if (this.userId !== userId) return
    if (r.status !== 200) {
      // No answer: this browser's own connection, if any, still works. Ask again next time.
      this.linkP = null
      return
    }
    let connected = r.body?.connected === true
    let athlete = r.body?.athlete
    const mine = this.tokens
    if (!connected && mine) {
      const moved = await this.asAccount('/api/strava/account', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refresh_token: mine.refreshToken, athlete: mine.athlete, athlete_id: mine.athleteId }),
      })
      // Strava may have changed the tokens on the way: a connection that could not be saved comes back.
      const back = this.tokensFrom(moved, mine.athlete, mine.athleteId)
      if (back) {
        this.tokens = back
        saveTokens(back)
      }
      connected = moved.status === 200 && moved.body?.connected === true
      athlete = moved.body?.athlete
      const refused = errorOf(moved) === 'unauthorized'
      if (this.userId !== userId || (!connected && !refused)) {
        if (this.userId === userId) this.linkP = null
        if (!connected) return
      }
    }
    // The account has it now, or Strava no longer accepts it: either way this browser's copy is done.
    this.tokens = null
    saveTokens(null)
    if (this.userId !== userId) return this.set({ athlete: null })
    this.set({ inAccount: true, athlete: connected ? (typeof athlete === 'string' && athlete) || 'your Strava account' : null })
  }

  private readConfig = (): Promise<void> => {
    this.configAsked ??= (async () => {
      const r = await call('/api/strava/config')
      const id = r.body?.client_id
      if (r.status === 200 && r.body?.configured === true && typeof id === 'string' && /^\d{1,12}$/.test(id)) {
        this.clientId = id
        this.accountsOn = r.body.accounts === true
        this.set({ setup: 'on' })
      } else {
        this.set({ setup: 'off' })
        // Offline, or a server having trouble, is not "not set up": ask again next time.
        if (r.status === 0 || r.status >= 500) this.configAsked = null
      }
    })()
    return this.configAsked
  }

  /**
   * Go to Strava to sign in. Leaves the page. A random state is kept for this
   * tab and checked on the way back (CSRF), with the origin the sign-in must
   * return to. `rideId`: the ended ride to show again afterwards.
   */
  connect = async (rideId: number | null = null) => {
    if (this.state.busy) return
    this.set({ busy: true, message: null })
    await this.checkSetup()
    if (!this.clientId) {
      this.set({ busy: false, message: navigator.onLine === false ? MESSAGES.offline : MESSAGES.notSetUp })
      return
    }
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    const state = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ state, origin: window.location.origin, rideId, userId: this.state.inAccount ? this.userId : null, at: Date.now() }))
    } catch {
      this.set({ busy: false, message: 'This browser blocks the storage the Strava sign-in needs.' })
      return
    }
    const q = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: `${window.location.origin}/`,
      response_type: 'code',
      approval_prompt: this.askAgain ? 'force' : 'auto',
      scope: SCOPE,
      state,
    })
    window.location.assign(`${AUTHORIZE_URL}?${q.toString()}`)
  }

  /**
   * On page load: is this the way back from a Strava sign-in? If so, check
   * it, trade the code for tokens, and clean the address bar. Returns null
   * when the page was opened normally.
   */
  finishSignIn = async (): Promise<{ ok: boolean; rideId: number | null } | null> => {
    const q = new URLSearchParams(window.location.search)
    const state = q.get('state')
    const code = q.get('code')
    const denied = q.get('error')
    if (!state || (!code && !denied)) return null

    const pending = takePending()
    // The code must never stay in the address bar or the history.
    replaceAddress(window.location.pathname + window.location.hash)

    const rideId = typeof pending?.rideId === 'number' && Number.isInteger(pending.rideId) ? pending.rideId : null
    const fresh = typeof pending?.at === 'number' && Date.now() - pending.at < SIGNIN_MAX_MS
    if (!pending || pending.state !== state || pending.origin !== window.location.origin || !fresh) {
      this.set({ message: MESSAGES.unverified })
      return { ok: false, rideId: null }
    }
    if (denied || !code) {
      this.set({ message: MESSAGES.cancelled })
      return { ok: false, rideId }
    }
    // The rider can untick a permission on Strava's page. Without upload there is nothing to connect.
    const granted = (q.get('scope') ?? '').split(/[ ,]+/)
    if (!granted.includes(SCOPE)) {
      this.askAgain = true
      this.set({ message: MESSAGES.declined })
      return { ok: false, rideId }
    }

    this.set({ busy: true, message: null })
    const send = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) }
    if (typeof pending.userId === 'string') {
      // Made for a Rullo account: only that account may have it. The page has just loaded: wait to know who is signed in.
      await account.accessToken()
      const same = account.getSnapshot().user?.id === pending.userId
      const r = same ? await this.asAccount('/api/strava/account', send) : { status: 401, body: { error: 'signed_out' } }
      const ok = r.status === 200 && r.body?.connected === true
      this.set({ busy: false, message: ok ? null : this.failure(r, MESSAGES.signInFailed) })
      if (ok) {
        this.linkP = null
        await this.checkSetup()
      }
      return { ok, rideId }
    }
    const r = await call('/api/strava/token', send)
    const t = this.tokensFrom(r, '')
    if (!t) {
      this.set({ busy: false, message: this.failure(r, MESSAGES.signInFailed) })
      return { ok: false, rideId }
    }
    this.tokens = t
    saveTokens(t)
    this.set({ busy: false, setup: 'on', athlete: t.athlete || 'your Strava account', message: null })
    return { ok: true, rideId }
  }

  private tokensFrom(r: Reply, athlete: string, athleteId?: number): StravaTokens | null {
    const b = r.body
    if (r.status !== 200 || !b || typeof b.access_token !== 'string' || typeof b.refresh_token !== 'string' || typeof b.expires_at !== 'number') return null
    const id = typeof b.athlete_id === 'number' ? b.athlete_id : athleteId
    return {
      ...(id ? { athleteId: id } : {}),
      accessToken: b.access_token,
      refreshToken: b.refresh_token,
      expiresAt: b.expires_at,
      athlete: typeof b.athlete === 'string' && b.athlete.trim() ? b.athlete.trim().slice(0, 80) : athlete,
    }
  }

  /** A failed reply as a plain sentence. */
  private failure(r: Reply, fallback: string): string {
    const e = errorOf(r)
    if (r.status === 0) return navigator.onLine === false ? MESSAGES.offline : MESSAGES.down
    if (e === 'not_configured') return MESSAGES.notSetUp
    if (e === 'bad_keys') return MESSAGES.badKeys
    if (e === 'app_full') return MESSAGES.appFull
    if (e === 'signed_out') return MESSAGES.signedOut
    if (e === 'account_down') return MESSAGES.accountDown
    if (e === 'rate_limited') return MESSAGES.rateLimited
    if (e === 'strava_down' || r.status >= 500) return MESSAGES.down
    if (e === 'no_permission') return MESSAGES.noPermission
    if (e === 'fake_ride') return MESSAGES.fake
    if (e === 'not_fit' || e === 'not_a_trainer_ride' || e === 'too_large' || e === 'bad_request' || e === 'forbidden') return MESSAGES.refused
    return fallback
  }

  /** What happens next to a ride that did not get through. */
  private withNext = (message: string) =>
    `${message.replace(/ Try again.*$/, '')} The ride is saved and goes to Strava on its own once Rullo can send it.`

  /** Forget the connection here, for good or because Strava no longer accepts it. */
  private forget(message: string | null) {
    this.tokens = null
    saveTokens(null)
    this.set({ athlete: null, busy: false, upload: 'idle', message })
  }

  /** Clear the tokens here and revoke this app's access at Strava. */
  disconnect = async () => {
    if (this.state.inAccount) {
      if (this.state.busy) return
      this.set({ busy: true, message: null })
      const r = await this.asAccount('/api/strava/account', { method: 'DELETE' })
      if (r.status !== 200) return this.set({ busy: false, message: this.failure(r, MESSAGES.down) })
      return this.forget(r.body?.revoked === true ? null : MESSAGES.removeByHand)
    }
    const t = this.tokens
    if (!t || this.state.busy) return
    this.set({ busy: true, message: null })
    const r = await call('/api/strava/revoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: t.refreshToken }) })
    // Disconnected here whatever Strava said: the tokens are gone from this browser.
    this.forget(
      r.status === 200 || errorOf(r) === 'unauthorized'
        ? null
        : MESSAGES.removeByHand,
    )
  }

  /**
   * The rider is deleting their Rullo account: remove access at Strava first,
   * since the account's saved connection goes with it. Never stops the
   * delete. Returns false when the rider has to remove Rullo at Strava by hand.
   */
  leaveAccount = async (): Promise<boolean> => {
    await this.checkSetup()
    if (!this.accountsOn) return true
    const r = await this.asAccount('/api/strava/account', { method: 'DELETE' })
    if (r.status === 200) this.forget(null)
    return r.status === 200 && r.body?.revoked === true
  }

  /**
   * A token that works, refreshed first when it is about to expire (`force`:
   * Strava just refused it). Null with `revoked` when Strava no longer
   * accepts the refresh token: the rider removed access, and has to connect again.
   */
  private async freshToken(force = false): Promise<{ token: string } | { fail: Reply; revoked: boolean }> {
    const t = this.tokens
    if (!t) return { fail: { status: 401, body: { error: 'unauthorized' } }, revoked: true }
    if (!force && t.expiresAt - Date.now() / 1000 > REFRESH_MARGIN_S) return { token: t.accessToken }
    const r = await call('/api/strava/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: t.refreshToken }) })
    const next = this.tokensFrom(r, t.athlete, t.athleteId)
    if (next) {
      // Strava may hand back a new refresh token; the old one stops working at once.
      this.tokens = next
      saveTokens(next)
      return { token: next.accessToken }
    }
    return { fail: r, revoked: errorOf(r) === 'unauthorized' }
  }

  /** One call with the rider's token; on a refusal, refresh once and try again. */
  private async authed(path: string, init: RequestInit = {}): Promise<Reply | { revoked: true }> {
    if (this.state.inAccount) {
      // The server has the token, and refreshes it.
      const r = await this.asAccount(path, init)
      return errorOf(r) === 'unauthorized' ? { revoked: true } : r
    }
    const send = (token: string) => call(path, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${token}` } })
    for (const force of [false, true]) {
      const t = await this.freshToken(force)
      if ('fail' in t) return t.revoked ? { revoked: true } : t.fail
      const r = await send(t.token)
      if (errorOf(r) !== 'unauthorized') return r
    }
    return { revoked: true }
  }

  /**
   * Upload one ride and wait for Strava to process it.
   * `resumeUploadId`: an upload Strava already has; only ask how it is doing.
   * `onAccepted`: Strava has the file, under this id. Called before the wait, which the rider may cut short by closing the tab.
   */
  upload = async (file: { bytes: Uint8Array; name: string; note: string; externalId: string } | null, resumeUploadId: string | null = null, onAccepted?: (uploadId: string) => Promise<void>): Promise<UploadResult> => {
    if (this.state.upload !== 'idle') return { kind: 'failed', message: 'An upload is already running.', retry: true }
    const done = (result: UploadResult): UploadResult => {
      this.set({ upload: 'idle', message: result.kind === 'failed' ? result.retry ? this.withNext(result.message) : result.message : result.kind === 'pending' ? MESSAGES.stillProcessing : null })
      return result
    }
    const failed = (r: Reply | { revoked: true }, fallback: string): UploadResult => {
      if ('revoked' in r) {
        // Strava also answers this way when upload was not allowed: show its page in full next time.
        this.askAgain = true
        this.forget(MESSAGES.revoked)
        return { kind: 'failed', message: MESSAGES.revoked, retry: true }
      }
      if (errorOf(r) === 'not_configured') this.set({ setup: 'off' })
      const message = this.failure(r, fallback)
      return done({ kind: 'failed', message, retry: message !== MESSAGES.refused && message !== MESSAGES.fake })
    }
    /** What Strava says about the upload: finished, failed, or still working (null). */
    const read = (b: Record<string, unknown> | null, uploadId: string | null): UploadResult | null => {
      if (!b) return { kind: 'failed', message: MESSAGES.down, retry: true }
      if (b.duplicate === true) return { kind: 'done', activityId: isDigits(b.duplicate_of) ? b.duplicate_of : null, duplicate: true, uploadId }
      if (typeof b.error === 'string' && b.error) return { kind: 'failed', message: `Strava could not use the file: ${b.error.slice(0, 160)}`, retry: false }
      if (isDigits(b.activity_id)) return { kind: 'done', activityId: b.activity_id, duplicate: false, uploadId }
      if (typeof b.status === 'string' && /deleted/i.test(b.status)) return { kind: 'failed', message: 'The activity was deleted on Strava.', retry: false }
      return null
    }

    this.set({ upload: resumeUploadId ? 'processing' : 'uploading', message: null })
    let uploadId = resumeUploadId
    if (!uploadId) {
      if (!file) return done({ kind: 'failed', message: MESSAGES.refused, retry: false })
      const q = new URLSearchParams({ name: file.name, external_id: file.externalId })
      const r = await this.authed(`/api/strava/upload?${q.toString()}`, {
        method: 'POST',
        // The note is the rider's own words: in a header, because addresses end up in server logs.
        headers: { 'content-type': 'application/octet-stream', ...(file.note ? { 'x-rullo-note': encodeURIComponent(file.note) } : {}) },
        body: file.bytes,
      })
      if ('revoked' in r || r.status !== 200) return failed(r, MESSAGES.refused)
      const first = read(r.body, isDigits(r.body?.id) ? r.body.id : null)
      if (first) return done(first)
      if (!isDigits(r.body?.id)) return done({ kind: 'failed', message: MESSAGES.down, retry: true })
      uploadId = r.body.id
      await onAccepted?.(uploadId)
      this.set({ upload: 'processing' })
    }

    for (let i = 0; i < POLL_MAX_TRIES; i++) {
      await sleep(Math.min(POLL_FIRST_MS * 1.3 ** i, POLL_LAST_MS))
      const r = await this.authed(`/api/strava/upload?id=${uploadId}`)
      if ('revoked' in r) return failed(r, MESSAGES.down)
      // Strava does not know this upload: send the file again. It spots a ride it already has.
      if (errorOf(r) === 'rejected') return done({ kind: 'failed', message: 'Strava lost track of the upload.', retry: true })
      if (r.status !== 200) {
        // Strava has the file. A hiccup while asking is not a failed upload: it can be checked again.
        this.set({ upload: 'idle', message: `${this.failure(r, MESSAGES.down)} Strava has the ride. Check again in a minute.` })
        return { kind: 'pending', uploadId }
      }
      const now = read(r.body, uploadId)
      if (now) return done(now)
    }
    return done({ kind: 'pending', uploadId })
  }
}

export const strava = new Strava()
