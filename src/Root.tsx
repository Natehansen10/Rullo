import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { isDemo } from './lib/demo'
import { href, isRoute } from './hooks/useRoute'
import { replaceAddress } from './lib/nav'
import { HAS_ACCOUNTS, storedUser } from './lib/session'

/** Words a link to the landing page may carry. Any other (a sign-in link, Strava's return, ?fake=1) is for the app. */
const CAMPAIGN = /^(utm_\w+|ref|gclid|fbclid)$/

/** Whether Rullo has been used in this browser: the app saves its first rider on the first visit. */
function beenHere(): boolean {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith('ww.'))
  } catch {
    return false
  }
}

/**
 * The landing page is at `#/welcome` for everyone, and at the bare address for someone new. A browser that
 * keeps a sign-in goes straight into the app. One that has been used but is signed out gets the app's login page.
 */
function startsOnLanding(): boolean {
  if (isDemo()) return false
  if (isRoute('welcome')) return true
  const bare = location.hash === '' || location.hash === '#' || location.hash === href('home')
  return bare && [...new URLSearchParams(location.search).keys()].every((k) => CAMPAIGN.test(k)) && !(HAS_ACCOUNTS && storedUser()) && !beenHere()
}

const loadApp = () => import('./AppEntry')
const loadLanding = () => import('./landing/LandingPage')

const landingFirst = startsOnLanding()
// The bare address becomes `#/welcome`, so Back from the sign-up page returns here and `#/` always means the app.
if (landingFirst && !isRoute('welcome')) replaceAddress(`${location.pathname}${location.search}${href('welcome')}`)
// Asked for now, not at the first render.
void (landingFirst ? loadLanding() : loadApp()).catch(() => {})

const App = lazy(loadApp)
const LandingPage = lazy(loadLanding)

/** A page left open over a new version can ask for a file that is gone. Reloading gets the new one. */
class LoadGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-bg p-8 text-center text-fg">
        <p>Rullo did not load. Check your connection, then reload.</p>
        <button type="button" className="cursor-pointer underline" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    )
  }
}

/**
 * Which of the two to load: the landing page or the app. A new visitor gets
 * the landing page alone, a rider the app alone. Once the app is on it stays
 * on (a ride may be under way) and shows the landing page itself at `#/welcome`.
 */
export function Root() {
  const [app, setApp] = useState(!landingFirst)
  useEffect(() => {
    if (app) return
    const on = () => {
      if (!isRoute('welcome')) setApp(true)
    }
    on()
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [app])
  return (
    <LoadGuard>
      <Suspense fallback={null}>{app ? <App /> : <LandingPage />}</Suspense>
    </LoadGuard>
  )
}
