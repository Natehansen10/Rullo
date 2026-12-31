/**
 * Who is signed in on this browser, read without the account library, so the
 * first paint knows whether to open the app or the way in. Small on purpose:
 * the landing page loads it too.
 */
export const ACCOUNT_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? ''
export const ACCOUNT_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? ''
/** This build has accounts, so it needs one. A copy without them (local development) opens for anyone. */
export const HAS_ACCOUNTS = ACCOUNT_URL.startsWith('https://') && ACCOUNT_KEY.length > 0
/** Where the session is kept. Per rider: listed in `RIDER_KEYS` (rider.ts). */
export const SESSION_KEY = 'ww.account'

export interface AccountUser {
  id: string
  email: string
}

/** The rider whose sign-in this browser keeps. It is checked with the server as soon as there is a connection. */
export function storedUser(): AccountUser | null {
  try {
    const u = (JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as { user?: { id?: unknown; email?: unknown } } | null)?.user
    return typeof u?.id === 'string' ? { id: u.id, email: typeof u.email === 'string' ? u.email : '' } : null
  } catch {
    return null
  }
}

// --- where to go after signing in ---

const NEXT_KEY = 'ww.next'
const SIGNUP_KEY = 'ww.signup'
const SIGNUP_MAX_MS = 24 * 3600 * 1000
/** The screens of the way in. */
export const isWayIn = (hash: string): boolean => /^#\/(login|signup|reset|welcome)$/.test(hash)
/** Long enough for a road inside its link. */
const clean = (v: unknown): string | null => (typeof v === 'string' && v.startsWith('#/') && v.length < 60_000 && !isWayIn(v) ? v : null)

/** The screen that was asked for before signing in. This tab only. */
export function rememberNext(hash: string): void {
  if (isWayIn(hash)) return
  try {
    sessionStorage.setItem(NEXT_KEY, hash)
  } catch {
    // Home, then.
  }
}

export function takeNext(): string | null {
  try {
    const v = clean(sessionStorage.getItem(NEXT_KEY))
    sessionStorage.removeItem(NEXT_KEY)
    return v
  } catch {
    return null
  }
}

/** A new account waiting for its email to be confirmed. The email's link opens another tab, which has to know the name typed and where to go. */
export interface Signup {
  name: string
  next: string | null
}

export function rememberSignup(email: string, name: string): void {
  try {
    localStorage.setItem(SIGNUP_KEY, JSON.stringify({ email: email.trim().toLowerCase(), name, next: clean(sessionStorage.getItem(NEXT_KEY)), at: Date.now() }))
  } catch {
    // The account works the same; the name is asked for later.
  }
}

/** Once, for the account it was made for. */
export function takeSignup(email: string): Signup | null {
  try {
    const v = JSON.parse(localStorage.getItem(SIGNUP_KEY) ?? 'null') as { email?: unknown; name?: unknown; next?: unknown; at?: unknown } | null
    if (!v || v.email !== email.toLowerCase()) return null
    localStorage.removeItem(SIGNUP_KEY)
    if (typeof v.at !== 'number' || Date.now() - v.at > SIGNUP_MAX_MS) return null
    return { name: typeof v.name === 'string' ? v.name : '', next: clean(v.next) }
  } catch {
    return null
  }
}
