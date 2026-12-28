/**
 * The rider's Rullo account: sign-in by email, so their rides, files and
 * settings are kept on Rullo's servers (Supabase) and follow them to another
 * browser. Since Dec 28, 2026 the app opens only for a signed-in rider (the
 * gate is in App.tsx). A browser that keeps a sign-in opens at once, offline
 * too. With accounts not set up in a build, everything works without one.
 *
 * - Sign-in is by email and password (Dec 28, 2026), on the login page
 *   (`#/login`, `#/signup`, `#/reset`). A new account confirms its email with
 *   a link or the code in it, and a forgotten password is reset the
 *   same way. Supabase keeps the password; Rullo never sees it again. The
 *   emailed sign-in link and code still work. Google can be added later.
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
import { isDemo } from './demo'
import { replaceAddress } from './nav'
import { ACCOUNT_KEY, ACCOUNT_URL, HAS_ACCOUNTS, SESSION_KEY, storedUser, type AccountUser } from './session'

export type { AccountUser }
/** The bucket that holds one gzipped file per ride. */
export const RIDES_BUCKET = 'rides'
/** The sign-in email's link comes back with this in the address (see docs/accounts.md for the email template). */
const RETURN_PARAM = 'account'
const MAX_EMAIL_CHARS = 254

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
  /** What the code in the email is for: a new account, a sign-in link, or a password reset. */
  codeFor: 'signup' | 'signin' | 'reset'
  /** Signed in from a reset link or code: a new password is asked for before anything else. */
  recovery: boolean
}

/** Supabase's own minimum is lower; Rullo asks for this many characters. */
export const MIN_PASSWORD = 8

export function accountsSetUp(): boolean {
  // A demo ride has no account: nothing in it is anyone's.
  return !isDemo() && HAS_ACCOUNTS
}

const MESSAGES = {
  offline: "You're offline. Try again when you're back online.",
  badEmail: 'That does not look like an email address.',
  badCode: 'Type or paste the code from the email.',
  codeFailed: 'That code did not work. It may have expired: send a new one.',
  linkFailed: 'That sign-in link did not work. It may have expired or been used: send a new one.',
  sendFailed: 'Could not send the email. Try again in a minute.',
  rateLimited: 'Too many emails asked for. Wait a minute, then send again.',
  down: "Rullo's account service is not responding. Your rides are safe in this browser. Try again later.",
  deleteFailed: 'Could not delete the account. Nothing in this browser was changed. Try again.',
  wrongPassword: 'That email and password do not match. No password yet? Use Forgot password.',
  shortPassword: `Use ${MIN_PASSWORD} characters or more.`,
  taken: 'That email already has an account. Sign in, or use Forgot password.',
  signUpFailed: 'Could not make the account. Try again in a minute.',
  confirmFirst: 'Confirm your email first: type the code we just sent, or open its link.',
  samePassword: 'That is your current password. Pick a new one.',
  passwordFailed: 'Could not save the password. Try again.',
} as const

function codeOf(err: unknown): string {
  const c = (err as { code?: unknown } | null)?.code
  return typeof c === 'string' ? c : ''
}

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

/** A new password is still to be set. Kept for the tab: the page may reload as the account's own rider on the way. */
const RESET_KEY = 'ww.resetting'
const resetting = (): boolean => {
  try {
    return sessionStorage.getItem(RESET_KEY) === '1'
  } catch {
    return false
  }
}
function keepResetting(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(RESET_KEY, '1')
    else sessionStorage.removeItem(RESET_KEY)
  } catch {
    // A reload would then skip the new password. Settings, Account has it too.
  }
}

type Listener = () => void

class Account {
  /** Before the first draw: the return may carry a token in the address, and no screen may keep that. */
  private readonly back = accountsSetUp() ? this.takeReturn() : null
  /** A browser that keeps a sign-in opens signed in. On the way back from an email, that email decides. */
  private state: AccountState = { setup: accountsSetUp() ? 'loading' : 'off', user: accountsSetUp() && !this.back ? storedUser() : null, sentTo: null, busy: !!this.back, message: null, codeFor: 'signin', recovery: accountsSetUp() && !this.back && resetting() && storedUser() !== null }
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
    if (p.recovery !== undefined) keepResetting(p.recovery)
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
        createClient(ACCOUNT_URL, ACCOUNT_KEY, {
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
    const again = this.onSignedIn !== null
    this.onSignedIn = onSignedIn
    if (again) return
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
    const { back } = this
    let supabase: SupabaseClient
    try {
      supabase = await this.client()
    } catch (err) {
      // Offline, or a new version is out. A rider this browser knows rides on; anyone else can try again.
      console.error('The account library did not load:', err)
      this.clientP = null
      const user = storedUser()
      this.set({ setup: 'on', busy: false, user, message: user ? null : friendly(err, MESSAGES.down) })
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
          const { error } = await supabase.auth.verifyOtp({ token_hash: back.tokenHash, type: back.reset ? 'recovery' : 'email' })
          if (error) throw error
        } else throw new Error(back.message)
        fresh = true
        this.set({ busy: false, sentTo: null, message: null, recovery: back.reset })
      } catch (err) {
        console.error('Sign-in link failed:', err)
        this.set({ busy: false, message: friendly(err, MESSAGES.linkFailed) })
      }
    }
    const { data } = await supabase.auth.getSession()
    // Offline, an old session cannot be renewed yet and comes back empty, but the browser still keeps it:
    // the rider stays signed in. One the server has turned down is gone from the browser too.
    const user = userOf(data.session) ?? storedUser()
    this.set({ setup: 'on', user })
    if (user) this.onSignedIn?.(user, fresh)
    supabase.auth.onAuthStateChange((event, session) => {
      const next = userOf(session)
      const was = this.state.user
      // No session yet is not signed out: it may only be offline.
      if (!next && event !== 'SIGNED_OUT') return
      if (event === 'PASSWORD_RECOVERY') this.set({ recovery: true })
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
  private takeReturn():
    | { kind: 'link'; tokenHash: string; reset: boolean }
    | { kind: 'hash'; access: string; refresh: string; reset: boolean }
    | { kind: 'error'; message: string; reset: boolean }
    | null {
    const q = new URLSearchParams(window.location.search)
    const h = window.location.hash
    const back = q.get(RETURN_PARAM)
    const ours = back === 'signin' || back === 'reset'
    const after = back === 'reset' ? '#/reset' : '#/'
    // Supabase's default emails (link, "confirm your signup", reset) come back
    // to the same `?account=...` address with the session in the hash, so the
    // hash is read first.
    if (h.startsWith('#access_token=') || h.startsWith('#error')) {
      const p = new URLSearchParams(h.slice(1))
      const reset = back === 'reset' || p.get('type') === 'recovery'
      const access = p.get('access_token')
      const refresh = p.get('refresh_token')
      // A link that failed lands on the login page, where its message shows.
      const to = reset ? '#/reset' : access && refresh ? after : '#/login'
      replaceAddress(`${window.location.pathname}${ours ? '' : window.location.search}${to}`)
      if (access && refresh) return { kind: 'hash', access, refresh, reset }
      return { kind: 'error', message: p.get('error_description') ?? p.get('error') ?? 'no token', reset }
    }
    if (ours) {
      const reset = back === 'reset'
      const tokenHash = q.get('token_hash')
      const failed = q.get('error_description') ?? q.get('error')
      const good = !!tokenHash && /^[A-Za-z0-9_-]{8,200}$/.test(tokenHash)
      replaceAddress(`${window.location.pathname}${good ? after : reset ? '#/reset' : '#/login'}`)
      if (tokenHash && /^[A-Za-z0-9_-]{8,200}$/.test(tokenHash)) return { kind: 'link', tokenHash, reset }
      return { kind: 'error', message: failed ?? 'no token', reset }
    }
    return null
  }

  private cleanEmail(emailIn: string): string | null {
    const email = emailIn.trim().toLowerCase()
    if (email.length > MAX_EMAIL_CHARS || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.set({ message: MESSAGES.badEmail })
      return null
    }
    return email
  }

  /** Sign in with email and password. Returns whether it worked. */
  signIn = async (emailIn: string, password: string): Promise<boolean> => {
    const email = this.cleanEmail(emailIn)
    if (!email) return false
    if (!password) {
      this.set({ message: MESSAGES.wrongPassword })
      return false
    }
    this.set({ busy: true, message: null })
    try {
      const supabase = await this.client()
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      this.set({ busy: false, sentTo: null })
      return true
    } catch (err) {
      console.error('Sign-in failed:', codeOf(err) || err)
      if (codeOf(err) === 'email_not_confirmed') {
        // The account was made but its email never confirmed: send the code again.
        const supabase = await this.client()
        await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: this.returnTo('signin') } }).catch(() => undefined)
        this.set({ busy: false, sentTo: email, codeFor: 'signup', message: MESSAGES.confirmFirst })
        return false
      }
      const status = (err as { status?: number } | null)?.status
      this.set({ busy: false, message: codeOf(err) === 'invalid_credentials' || status === 400 ? MESSAGES.wrongPassword : friendly(err, MESSAGES.down) })
      return false
    }
  }

  /**
   * Make an account. Supabase emails a link and a code to confirm the
   * address; until then nobody is signed in. Returns 'in' when the project
   * does not ask for a confirmation, 'code' when the email went out.
   */
  signUp = async (emailIn: string, password: string): Promise<'in' | 'code' | null> => {
    const email = this.cleanEmail(emailIn)
    if (!email) return null
    if (password.length < MIN_PASSWORD) {
      this.set({ message: MESSAGES.shortPassword })
      return null
    }
    this.set({ busy: true, message: null })
    try {
      const supabase = await this.client()
      const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: this.returnTo('signin') } })
      if (error) throw error
      if (data.session) {
        this.set({ busy: false })
        return 'in'
      }
      // Supabase answers an address that already has an account with a stand-in user and sends nothing.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        this.set({ busy: false, message: MESSAGES.taken })
        return null
      }
      this.set({ busy: false, sentTo: email, codeFor: 'signup' })
      return 'code'
    } catch (err) {
      console.error('Sign-up failed:', codeOf(err) || err)
      const code = codeOf(err)
      const message =
        code === 'user_already_exists' || code === 'email_exists' ? MESSAGES.taken
        : code === 'weak_password' ? MESSAGES.shortPassword
        : code === 'over_email_send_rate_limit' ? MESSAGES.rateLimited
        : friendly(err, MESSAGES.signUpFailed)
      this.set({ busy: false, message })
      return null
    }
  }

  /** Email a link and code that sign in and ask for a new password. Says the same whether or not the email has an account. */
  sendReset = async (emailIn: string): Promise<boolean> => {
    const email = this.cleanEmail(emailIn)
    if (!email) return false
    this.set({ busy: true, message: null })
    try {
      const supabase = await this.client()
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: this.returnTo('reset') })
      if (error) throw error
      this.set({ busy: false, sentTo: email, codeFor: 'reset', message: null })
      return true
    } catch (err) {
      console.error('Reset email failed:', codeOf(err) || err)
      this.set({ busy: false, message: codeOf(err) === 'over_email_send_rate_limit' ? MESSAGES.rateLimited : friendly(err, MESSAGES.sendFailed) })
      return false
    }
  }

  /** Send the waiting email again. */
  resend = async (): Promise<void> => {
    const email = this.state.sentTo
    if (!email) return
    if (this.state.codeFor === 'reset') {
      await this.sendReset(email)
      return
    }
    if (this.state.codeFor === 'signin') {
      await this.sendLink(email)
      return
    }
    this.set({ busy: true, message: null })
    try {
      const supabase = await this.client()
      const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: this.returnTo('signin') } })
      if (error) throw error
      this.set({ busy: false, message: 'Sent again.' })
    } catch (err) {
      this.set({ busy: false, message: codeOf(err) === 'over_email_send_rate_limit' ? MESSAGES.rateLimited : friendly(err, MESSAGES.sendFailed) })
    }
  }

  /** Save a new password for the signed-in account (after a reset, or to add one). */
  setPassword = async (password: string): Promise<boolean> => {
    if (password.length < MIN_PASSWORD) {
      this.set({ message: MESSAGES.shortPassword })
      return false
    }
    this.set({ busy: true, message: null })
    try {
      const supabase = await this.client()
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      this.set({ busy: false, recovery: false, message: 'Password saved.' })
      return true
    } catch (err) {
      console.error('Password change failed:', codeOf(err) || err)
      const code = codeOf(err)
      this.set({ busy: false, message: code === 'same_password' ? MESSAGES.samePassword : code === 'weak_password' ? MESSAGES.shortPassword : friendly(err, MESSAGES.passwordFailed) })
      return false
    }
  }

  private returnTo(kind: 'signin' | 'reset'): string {
    return `${window.location.origin}/?${RETURN_PARAM}=${kind}`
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
        options: { shouldCreateUser: true, emailRedirectTo: this.returnTo('signin') },
      })
      if (error) throw error
      this.set({ busy: false, sentTo: email, codeFor: 'signin' })
    } catch (err) {
      console.error('Sign-in email failed:', err)
      this.set({ busy: false, message: friendly(err, MESSAGES.sendFailed) })
    }
  }

  /** The code from the email (6 to 10 digits, as Supabase is set), for when the link is opened on another device. */
  verifyCode = async (codeIn: string): Promise<void> => {
    const email = this.state.sentTo
    const token = codeIn.replace(/\D/g, '')
    if (!email) return
    if (!/^\d{6,10}$/.test(token)) {
      this.set({ message: MESSAGES.badCode })
      return
    }
    this.set({ busy: true, message: null })
    try {
      const supabase = await this.client()
      const reset = this.state.codeFor === 'reset'
      const { error } = await supabase.auth.verifyOtp({ email, token, type: reset ? 'recovery' : 'email' })
      if (error) throw error
      // onAuthStateChange reports the user and starts the first sync.
      this.set({ busy: false, sentTo: null, message: null, recovery: reset })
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
    this.set({ busy: false, user: null, recovery: false, message: 'Signed out. Your rides are still saved in this browser.' })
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
