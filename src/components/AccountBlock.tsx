import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { href } from '../hooks/useRoute'
import { useAccount, useSync } from '../hooks/useAccount'
import { account } from '../lib/account'
import { dateOf } from '../lib/rideFormat'
import { sync } from '../lib/sync'
import { Button } from './Button'
import { TextField } from './TextField'

const CONFIRM_MS = 3000

interface AccountBlockProps {
  /** Delete the account and everything in it on Rullo's servers. Only from the second press of its button. */
  onDelete: () => void
}

function Row({ title, help, children }: { title: string; help: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line px-6 py-4 first:border-t-0">
      <div className="flex max-w-md flex-col gap-1">
        <span className="font-semibold text-fg">{title}</span>
        <span className="text-fg-muted">{help}</span>
      </div>
      {children && <div className="flex flex-wrap gap-3">{children}</div>}
    </div>
  )
}

const privacy = (
  <a className="ww-link" href={href('privacy')}>
    What an account keeps
  </a>
)

/**
 * The Profile tab's Account section: sign in by email (a link, or the code in
 * the same email), what is in the account and when it last synced, sign out,
 * delete the account. Signed out, the app works exactly as before.
 */
export function AccountBlock({ onDelete }: AccountBlockProps) {
  const a = useAccount()
  const sy = useSync()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (!confirming) return
    const t = setTimeout(() => setConfirming(false), CONFIRM_MS)
    return () => clearTimeout(t)
  }, [confirming])
  /** Fixed for this visit, so the dates do not shift while the page is open. */
  const [now] = useState(() => Date.now())

  const onSend = (e: FormEvent) => {
    e.preventDefault()
    setCode('')
    void account.sendLink(email)
  }
  const onCode = (e: FormEvent) => {
    e.preventDefault()
    void account.verifyCode(code)
  }

  const when = (t: number) => `${dateOf(t, now).day}, ${new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
  const syncLine = sy.running
    ? (sy.progress ?? 'Syncing')
    : sy.lastAt !== null
      ? `Last synced ${when(sy.lastAt)}.${sy.rides !== null ? ` ${sy.rides} ${sy.rides === 1 ? 'ride' : 'rides'} in your account.` : ''}`
      : 'Not synced yet.'

  return (
    <section aria-label="Account" className="rounded-lg border border-line bg-surface">
      {a.setup === 'off' ? (
        <Row
          title="Accounts are not set up yet"
          help="This copy of Rullo has no account service. Everything stays in this browser: back up under Data and connections."
        />
      ) : a.setup === 'loading' ? (
        <Row title="Account" help="Checking whether you're signed in." />
      ) : a.user ? (
        <>
          <Row
            title={`Signed in as ${a.user.email || 'you'}`}
            help="Your rides, courses, workouts and settings sync to your account after each ride. Sign in with the same email on another browser to ride there."
          >
            <Button onClick={() => sync.request(0)} disabled={sy.running || a.busy}>
              {sy.running ? 'Syncing' : 'Sync now'}
            </Button>
            <Button onClick={() => void account.signOut()} disabled={a.busy}>
              Sign out
            </Button>
          </Row>
          <Row title="Sync" help={syncLine} />
          {sy.message && (
            <p role="status" className="border-t border-line px-6 py-3 text-fg">
              {sy.message}
            </p>
          )}
          <Row
            title="Delete account"
            help={
              <>
                Deletes your account and everything in it from Rullo's servers, for good. What is saved in this browser stays here. {privacy}
              </>
            }
          >
            {confirming ? (
              <Button
                variant="danger"
                onClick={() => {
                  setConfirming(false)
                  onDelete()
                }}
                disabled={a.busy}
              >
                Confirm delete
              </Button>
            ) : (
              <Button onClick={() => setConfirming(true)} disabled={a.busy}>
                {a.busy ? 'Working' : 'Delete account'}
              </Button>
            )}
          </Row>
        </>
      ) : a.sentTo ? (
        <form onSubmit={onCode} className="flex flex-wrap items-end justify-between gap-4 px-6 py-4">
          <div className="flex max-w-md flex-col gap-1">
            <span className="font-semibold text-fg">Check your email</span>
            <span className="text-fg-muted">
              A sign-in link and a 6-digit code went to {a.sentTo}. Open the link, or type the code here. Not there? Look in spam.
            </span>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <TextField
              label="Code"
              value={code}
              onChange={setCode}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              inputClassName="w-[10ch] font-mono"
            />
            <Button type="submit" variant="primary" disabled={a.busy || code.trim().length === 0}>
              {a.busy ? 'Signing in' : 'Sign in'}
            </Button>
            <Button onClick={account.cancelSend} disabled={a.busy}>
              Use another email
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={onSend} className="flex flex-wrap items-end justify-between gap-4 px-6 py-4">
          <div className="flex max-w-md flex-col gap-1">
            <span className="font-semibold text-fg">Sign in or make an account</span>
            <span className="text-fg-muted">No password: Rullo emails you a link and a code. A new email makes a new account. {privacy}</span>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <TextField
              label="Email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={setEmail}
              maxLength={254}
              inputClassName="w-[28ch]"
            />
            <Button type="submit" variant="primary" disabled={a.busy || email.trim().length === 0}>
              {a.busy ? 'Sending' : 'Email me a link'}
            </Button>
          </div>
        </form>
      )}
      {a.message && (
        <p role="status" className="border-t border-line px-6 py-3 text-fg">
          {a.message}
        </p>
      )}
    </section>
  )
}
