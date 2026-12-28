import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAccount } from '../hooks/useAccount'
import { loadHistory, peekHistory } from '../lib/history'
import { rememberSignup } from '../lib/session'
import { riderHasAccount } from '../lib/sync'
import { useDaylight } from '../hooks/useDaylight'
import { href, type Route } from '../hooks/useRoute'
import { account, MIN_PASSWORD } from '../lib/account'
import { heroCover } from '../lib/covers'

/** The picture behind the page: the same road by day and by night, by the rider's clock. */
const COVER = 'a2'
/** Boxes shown before typing. Supabase's Email OTP length can be 6 to 10; longer codes add boxes as they come in. */
const CODE_LENGTH = 6
const CODE_MAX = 10

export type LoginMode = Extract<Route, 'login' | 'signup' | 'reset'>

interface LoginPageProps {
  mode: LoginMode
  /** Signed in: into the app. */
  onDone: () => void
  /** Everyone else who rides on this computer: each has their own sign-in. */
  others: { id: string; name: string }[]
  onSwitch: (id: string) => void
}

type Screen = 'login' | 'signup' | 'reset' | 'code' | 'newPassword' | 'off'

function Password({ label, value, onChange, autoComplete, meter }: { label: string; value: string; onChange: (v: string) => void; autoComplete: string; meter?: boolean }) {
  const [shown, setShown] = useState(false)
  const strength = Math.min(4, Math.floor(value.length / (MIN_PASSWORD / 3)) + (/[^a-z]/i.test(value) && value.length >= MIN_PASSWORD ? 1 : 0))
  return (
    <label className="lg-field">
      <span>{label}</span>
      <span className="lg-wrap">
        <input type={shown ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required minLength={meter ? MIN_PASSWORD : undefined} />
        <button type="button" className="lg-show" onClick={() => setShown((v) => !v)} aria-pressed={shown}>
          {shown ? 'Hide' : 'Show'}
        </button>
      </span>
      {meter && (
        <>
          <span className="lg-meter" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <i key={i} data-on={i < strength ? '' : undefined} />
            ))}
          </span>
          <small>{MIN_PASSWORD} characters or more</small>
        </>
      )}
    </label>
  )
}

/**
 * Boxes over one real input, so typing, pasting and the phone's code
 * suggestion all work. A pasted code keeps only its digits, so "123 456",
 * "1234-5678" or a line copied with the words around it still fit.
 */
function CodeBoxes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const boxes = Math.min(CODE_MAX, Math.max(CODE_LENGTH, value.length))
  return (
    <label className="lg-code" data-long={boxes > CODE_LENGTH ? '' : undefined}>
      <span className="sr-only">Code from the email</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, CODE_MAX))}
        onPaste={(e) => {
          e.preventDefault()
          onChange(e.clipboardData.getData('text').replace(/\D/g, '').slice(0, CODE_MAX))
        }}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
      />
      <span aria-hidden="true">
        {Array.from({ length: boxes }, (_, i) => (
          <b key={i} data-cur={i === Math.min(value.length, boxes - 1) ? '' : undefined}>
            {value[i] ?? ''}
          </b>
        ))}
      </span>
    </label>
  )
}

/**
 * The login page (Dec 28, 2026, Nate picked "Bold: the form on the picture"):
 * sign in with email and password, create an account, reset a password, and
 * the code that confirms an email or a reset. One page; the address
 * says which (`#/login`, `#/signup`, `#/reset`). The way into the app: a rider this browser knows
 * goes straight past it.
 */
export function LoginPage({ mode, onDone, others, onSwitch }: LoginPageProps) {
  const a = useAccount()
  const light = useDaylight()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')

  const screen: Screen =
    a.setup === 'off' ? 'off'
    : a.user && a.recovery ? 'newPassword'
    : !a.user && a.sentTo ? 'code'
    : mode

  // Signed in (and not setting a new password): into the app.
  useEffect(() => {
    if (a.user && !a.recovery) onDone()
  }, [a.user, a.recovery, onDone])

  // Another of the three screens starts without the last one's message or code, and the email carries over.
  const modeRef = useRef(mode)
  useEffect(() => {
    if (modeRef.current === mode) return
    modeRef.current = mode
    account.cancelSend()
    setPassword('')
    setCode('')
  }, [mode])

  /** Rides made here before signing in. They are never lost: say so. */
  const [waiting, setWaiting] = useState(() => peekHistory()?.length ?? 0)
  useEffect(() => {
    let live = true
    loadHistory()
      .then((all) => live && setWaiting(all.length))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (a.busy) return
    if (screen === 'login') void account.signIn(email, password)
    else if (screen === 'signup') {
      // Before the account is made: signing in may follow at once, and the email's link opens another tab.
      rememberSignup(email, name.trim())
      void account.signUp(email, password)
    } else if (screen === 'reset') void account.sendReset(email)
    else if (screen === 'code') void account.verifyCode(code)
    else if (screen === 'newPassword') void account.setPassword(password)
  }

  const title =
    screen === 'login' ? 'Ride on.'
    : screen === 'signup' ? 'Start riding.'
    : screen === 'reset' ? 'Forgot it?'
    : screen === 'code' ? (a.codeFor === 'reset' ? 'Look for it.' : 'One last step.')
    : screen === 'newPassword' ? 'New password.'
    : 'Ride on.'

  const busy = a.busy || a.setup === 'loading'

  return (
    <div className="lg-page" data-light={light}>
      <div className="lg-pic" aria-hidden="true">
        <img {...heroCover(COVER, light)} alt="" />
      </div>
      <div className="lg-veil" aria-hidden="true" />
      <header className="lg-top">
        <a href="#/welcome" className="no-underline">
          <span className="ww-wordmark" role="img" aria-label="Rullo" />
        </a>
        {screen === 'off' ? (
          <a href={href('home')} className="lg-ghost">
            Go to Home
          </a>
        ) : (
          <a href={href('welcome')} className="lg-ghost">
            About Rullo
          </a>
        )}
      </header>

      <main className="lg-main">
        <h1>{title}</h1>

        {(screen === 'login' || screen === 'signup') && (
          <nav className="lg-toggle" aria-label="Sign in or create an account" data-at={screen}>
            <i aria-hidden="true" />
            <a href={href('login')} aria-current={screen === 'login' ? 'page' : undefined}>
              Sign in
            </a>
            <a href={href('signup')} aria-current={screen === 'signup' ? 'page' : undefined}>
              Create account
            </a>
          </nav>
        )}

        {screen === 'off' ? (
          <p className="lg-lede">Accounts are not set up on this copy of Rullo. Everything works without one: your rides are saved in this browser.</p>
        ) : (
          <form className="lg-form" onSubmit={submit} noValidate>
            {screen === 'code' && (
              <>
                <p className="lg-lede">
                  {a.codeFor === 'reset' ? (
                    <>
                      If <b>{a.sentTo}</b> has an account, a link and a code are on the way.
                    </>
                  ) : (
                    <>
                      We sent a link and a code to <b>{a.sentTo}</b>.
                    </>
                  )}{' '}
                  Open the link, or paste the code here.
                </p>
                <CodeBoxes value={code} onChange={setCode} />
              </>
            )}

            {(screen === 'login' || screen === 'signup' || screen === 'reset') && (
              <div className="lg-pair">
                {screen === 'signup' && (
                  <label className="lg-field">
                    <span>Your name</span>
                    <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={40} />
                  </label>
                )}
                <label className="lg-field">
                  <span>Email</span>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" required autoFocus={screen !== 'signup'} />
                </label>
                {screen === 'login' && <Password label="Password" value={password} onChange={setPassword} autoComplete="current-password" />}
              </div>
            )}
            {screen === 'signup' && <Password label="Password" value={password} onChange={setPassword} autoComplete="new-password" meter />}
            {screen === 'newPassword' && (
              <>
                <p className="lg-lede">
                  For <b>{a.user?.email}</b>. You will use it to sign in from now on.
                </p>
                <Password label="New password" value={password} onChange={setPassword} autoComplete="new-password" meter />
              </>
            )}

            {waiting > 0 && !a.user && (screen === 'login' || screen === 'signup') && (
              <p className="lg-lede">
                {riderHasAccount()
                  ? `Your ${waiting === 1 ? 'ride is' : `${waiting} rides are`} still on this computer. Sign in to see ${waiting === 1 ? 'it' : 'them'}.`
                  : `The ${waiting === 1 ? 'ride' : `${waiting} rides`} on this computer ${waiting === 1 ? 'goes' : 'go'} into your account when you sign in.`}
              </p>
            )}

            <p className="lg-message" role="status" aria-live="polite">
              {a.message ?? ''}
            </p>

            <div className="lg-go">
              <button type="submit" className="lg-cta" disabled={busy}>
                {screen === 'login' ? 'Sign in'
                  : screen === 'signup' ? 'Create account'
                  : screen === 'reset' ? 'Email me a reset link'
                  : screen === 'code' ? 'Confirm'
                  : 'Save and ride'}
              </button>
              {screen === 'login' && <a href={href('reset')}>Forgot password?</a>}
              {screen === 'signup' && <span className="lg-quiet">Free. No card.</span>}
              {screen === 'reset' && <a href={href('login')}>Back to sign in</a>}
              {screen === 'code' && (
                <>
                  <button type="button" className="lg-link" onClick={() => void account.resend()} disabled={busy}>
                    Send again
                  </button>
                  <button type="button" className="lg-link" onClick={account.cancelSend} disabled={busy}>
                    Use another email
                  </button>
                </>
              )}
            </div>
          </form>
        )}
        {others.length > 0 && !a.user && (screen === 'login' || screen === 'signup') && (
          <p className="lg-others">
            Someone else riding?
            {others.map((r) => (
              <button key={r.id} type="button" className="lg-link" onClick={() => onSwitch(r.id)}>
                Switch to {r.name}
              </button>
            ))}
          </p>
        )}
      </main>
    </div>
  )
}
