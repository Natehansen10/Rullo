/**
 * The rider's Rullo account: optional sign-in by email, so their rides,
 * files and settings are kept on Rullo's servers (Supabase) and follow them
 * to another browser. Everything works signed out, and with accounts not set
 * up at all: the app stays local-first, and the account only syncs.
 *
 * - Sign-in is by email only: a link, or the 6-digit code in the same email.
 *   No password is ever stored. Google can be added later (see docs/accounts.md).
 * - The session is kept under `ww.account`, a per-rider key in `RIDER_KEYS`,
 *   so on a shared browser each rider has their own sign-in, and switching
 *   riders puts it away with the rest of their settings.
 * - The Supabase library is loaded only when accounts are set up, and only
 *   after the page has drawn: nothing on the Ride tab waits on it.
 * - Only the publishable key is in the bundle. Row level security on every
 *   table and on the ride files lets a person reach their own data only
 *   (supabase/migrations). No secret key is used by the app.
 */
import type { Session, SupabaseClient } from '@supabase/supabase-js'

const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? ''
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? ''
/** Where the session is kept. Per rider: listed in `RIDER_KEYS` (rider.ts). */
export const SESSION_KEY = 'ww.account'
/** The bucket that holds one gzipped file per ride. */
export const RIDES_BUCKET = 'rides'
/** The sign-in email's link comes back with this in the address (see docs/accounts.md for the email template). */
const RETURN_PARAM = 'account'
const MAX_EMAIL_CHARS = 254

export interface AccountUser {
  id: string
  email: string
}

export interface AccountState {
  /** off: VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY are not set in this build. */
  setup: 'off' | 'loading' | 'on'
  user: AccountUser | null
  /** The email a sign-in link or code was sent to, while waiting for it. */
  sentTo: string | null
  /** Sending, verifying, signing out or deleting. */
  busy: boolean
  /** A plain sentence about the last thing that happened or went wrong. */
  message: string | null
}

export function accountsSetUp(): boolean {
  return URL_.startsWith('https://') && KEY.length > 0
}

const MESSAGES = {
  offline: "You're offline. Try again when you're back online.",
  badEmail: 'That does not look like an email address.',
  badCode: 'Type the 6-digit code from the email.',
  codeFailed: 'That code did not work. It may have expired: send a new one.',
  linkFailed: 'That sign-in link did not work. It may have expired or been used: send a new one.',
  sendFailed: 'Could not send the email. Try again in a minute.',
  rateLimited: 'Too many emails asked for. Wait a minute, then send again.',
  down: "Rullo's account service is not responding. Your rides are safe in this browser. Try again later.",
  deleteFailed: 'Could not delete the account. Nothing in this browser was changed. Try again.',
} as const

function friendly(err: unknown, fallback: string): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return MESSAGES.offline
  const status = (err as { status?: number } | null)?.status
  if (status === 429) return MESSAGES.rateLimited
  if (typeof status === 'number' && status >= 500) return MESSAGES.down
  return fallback
}

function userOf(session: Session | null): AccountUser | null {
  const u = session?.user
  return u && typeof u.id === 'string' ? { id: u.id, email: typeof u.email === 'string' ? u.email : '' } : null
}

type Listener = () => void

class Account {
  private state: AccountState = { setup: accountsSetUp() ? 'loading' : 'off', user: null, sentTo: null, busy: false, message: null }
  private listeners = new Set<Listener>()
  private clientP: Promise<SupabaseClient> | null = null
  /** Called with the user each time someone signs in on this page, or the page opens signed in. */
  /** Settled once the page knows whether anyone is signed in. */
  private known: () => void = () => undefined
  private knownP = new Promise<void>((r) => (this.known = r))
  private onSignedIn: ((user: AccountUser, fresh: boolean) => void) | null = null

  subscribe = (fn: Listener) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getSnapshot = () => this.state

  private set(p: Partial<AccountState>) {
    this.state = { ...this.state, ...p }
    for (const fn of this.listeners) fn()
  }

  clearMessage = () => this.set({ message: null })

  /** Show a sentence in the Account section. */
  say = (message: string) => this.set({ message })

  /** The Supabase client. Only when accounts are set up: callers check `accountsSetUp()` or the state first. */
  client(): Promise<SupabaseClient> {
    if (!this.clientP) {
      this.clientP = import('@supabase/supabase-js').then(({ createClient }) =>
        createClient(URL_, KEY, {
          auth: {
            storageKey: SESSION_KEY,
            persistSession: true,
            autoRefreshToken: true,
            // The address is read here, not by the library: Strava's sign-in comes back with a `code` too.
            detectSessionInUrl: false,
          },
        }),
      )
    }
    return this.clientP
  }

  /**
   * Once, after the page has drawn. Finishes a sign-in whose link brought the
   * rider here, then reports the session, if any. `onSignedIn` runs for an
   * open session and for each sign-in after it (`fresh`: just now).
   */
  start = async (onSignedIn: (user: AccountUser, fresh: boolean) => void): Promise<void> => {
    this.onSignedIn = onSignedIn
    try {
      await this.open()
    } finally {
      this.known()
    }
  }

  /**
   * The signed-in rider's access token, for Rullo's own functions in
   * /api/strava, or null when no one is signed in. Fresh: the library renews it.
   */
  accessToken = async (): Promise<string | null> => {
    if (!accountsSetUp()) return null
    await this.knownP
    if (!this.state.user) return null
    try {
      const { data } = await (await this.client()).auth.getSession()
      return data.session?.access_token ?? null
    } catch {
      return null
    }
  }

  private open = async (): Promise<void> => {
    if (!accountsSetUp()) return
    const back = this.takeReturn()
    let supabase: SupabaseClient
    try {
      supabase = await this.client()
    } catch (err) {
      console.error('The account library did not load:', err)
      this.set({ setup: 'off' })
      return
    }
    let fresh = false
    if (back) {
      this.set({ busy: true })
      try {
        if (back.kind === 'hash') {
          const { error } = await supabase.auth.setSession({ access_token: back.access, refresh_token: back.refresh })
          if (error) throw error
        } else if (back.kind === 'link') {
          const { error } = await supabase.auth.verifyOtp({ token_hash: back.tokenHash, type: 'email' })
          if (error) throw error
        } else throw new Error(back.message)
        fresh = true
        this.set({ busy: false, sentTo: null, message: null })
      } catch (err) {
        console.error('Sign-in link failed:', err)
        this.set({ busy: false, message: friendly(err, MESSAGES.linkFailed) })
      }
    }
    const { data } = await supabase.auth.getSession()
    const user = userOf(data.session)
    this.set({ setup: 'on', user })
    if (user) this.onSignedIn?.(user, fresh)
    supabase.auth.onAuthStateChange((event, session) => {
      const next = userOf(session)
      const was = this.state.user
      if (next?.id === was?.id) return
      this.set({ user: next })
      // Signed in in another tab of this rider, or by a code typed here.
      if (next && event === 'SIGNED_IN') this.onSignedIn?.(next, true)
    })
  }

  /**
   * The way back from the sign-in email, read once and cleared from the
   * address so no token stays in the bar or the history. Two shapes: Rullo's
   * own link (`?account=signin&token_hash=...`, see docs/accounts.md) and
   * Supabase's default email (`?account=signin#access_token=...`).
   */
  private takeReturn(): { kind: 'link'; tokenHash: string } | { kind: 'hash'; access: string; refresh: string } | { kind: 'error'; message: string } | null {
    const q = new URLSearchParams(window.location.search)
    const h = window.location.hash
    const ours = q.get(RETURN_PARAM) === 'signin'
    // Supabase's default email (link or "confirm your signup") comes back to
    // the same `?account=signin` address with the session in the hash, so the
    // hash is read first.
    if (h.startsWith('#access_token=') || h.startsWith('#error')) {
      const p = new URLSearchParams(h.slice(1))
      window.history.replaceState(null, '', `${window.location.pathname}${ours ? '' : window.location.search}#/profile/account`)
      const access = p.get('access_token')
      const refresh = p.get('refresh_token')
      if (access && refresh) return { kind: 'hash', access, refresh }
      return { kind: 'error', message: p.get('error_description') ?? p.get('error') ?? 'no token' }
    }
    if (ours) {
      const tokenHash = q.get('token_hash')
      const failed = q.get('error_description') ?? q.get('error')
      window.history.replaceState(null, '', `${window.location.pathname}#/profile/account`)
      if (tokenHash && /^[A-Za-z0-9_-]{8,200}$/.test(tokenHash)) return { kind: 'link', tokenHash }
      return { kind: 'error', message: failed ?? 'no token' }
    }
    return null
  }

  /** Email a sign-in link and code. A new email makes a new account. */
  sendLink = async (emailIn: string): Promise<void> => {
    const email = emailIn.trim().toLowerCase()
    if (email.length > MAX_EMAIL_CHARS || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.set({ message: MESSAGES.badEmail })
      return
    }
    this.set({ busy: true, message: null })
    try {
      const supabase = await this.client()
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/?${RETURN_PARAM}=signin` },
      })
      if (error) throw error
      this.set({ busy: false, sentTo: email })
    } catch (err) {
      console.error('Sign-in email failed:', err)
      this.set({ busy: false, message: friendly(err, MESSAGES.sendFailed) })
    }
  }

  /** The 6-digit code from the email, for when the link is opened on another device. */
  verifyCode = async (codeIn: string): Promise<void> => {
    const email = this.state.sentTo
    const token = codeIn.replace(/\s+/g, '')
    if (!email) return
    if (!/^\d{6,10}$/.test(token)) {
      this.set({ message: MESSAGES.badCode })
      return
    }
    this.set({ busy: true, message: null })
    try {
      const supabase = await this.client()
      const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
      if (error) throw error
      // onAuthStateChange reports the user and starts the first sync.
      this.set({ busy: false, sentTo: null })
    } catch (err) {
      console.error('Sign-in code failed:', err)
      this.set({ busy: false, message: friendly(err, MESSAGES.codeFailed) })
    }
  }

  /** Back to the email field: a typo, or another address. */
  cancelSend = () => this.set({ sentTo: null, message: null })

  /** Sign out on this browser only. Everything saved here stays here. */
  signOut = async (): Promise<void> => {
    this.set({ busy: true, message: null })
    try {
      const supabase = await this.client()
      await supabase.auth.signOut({ scope: 'local' })
    } catch (err) {
      console.error('Sign-out failed:', err)
    }
    try {
      localStorage.removeItem(SESSION_KEY)
    } catch {
      // storage unavailable
    }
    this.set({ busy: false, user: null, message: 'Signed out. Your rides are still saved in this browser.' })
  }

  /**
   * Delete the account and everything kept with it on Rullo's servers: the
   * ride files first (Supabase will not delete a person who still owns
   * files), then the account, which takes every table row with it. What is
   * saved in this browser stays.
   */
  deleteAccount = async (): Promise<boolean> => {
    const user = this.state.user
    if (!user) return false
    this.set({ busy: true, message: null })
    try {
      const supabase = await this.client()
      const bucket = supabase.storage.from(RIDES_BUCKET)
      // A few rounds at most: each removes up to 1000 files. A file that won't go stops the delete before the account goes.
      for (let round = 0; ; round++) {
        const { data, error } = await bucket.list(user.id, { limit: 1000 })
        if (error) throw error
        if (!data || data.length === 0) break
        if (round >= 50) throw new Error('Ride files would not delete')
        const { error: rmError } = await bucket.remove(data.map((f) => `${user.id}/${f.name}`))
        if (rmError) throw rmError
      }
      const { error } = await supabase.rpc('delete_account')
      if (error) throw error
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
      try {
        localStorage.removeItem(SESSION_KEY)
      } catch {
        // storage unavailable
      }
      this.set({ busy: false, user: null, message: 'Your account and everything in it was deleted from Rullo. Your rides are still saved in this browser.' })
      return true
    } catch (err) {
      console.error('Delete account failed:', err)
      this.set({ busy: false, message: friendly(err, MESSAGES.deleteFailed) })
      return false
    }
  }
}

export const account = new Account()
