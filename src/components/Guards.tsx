import { Component, type ReactNode } from 'react'
import { Button } from './Button'
import { ride } from '../hooks/useRide'
import { go, href } from '../hooks/useRoute'
import { replaceAddress } from '../lib/nav'
import { setRideView } from '../lib/rideView'

const riding = () => ride.getSnapshot().phase === 'riding'

function Fallen({ title, children, action, onAction }: { title: string; children: ReactNode; action: string; onAction: () => void }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-bg p-8 text-center text-fg">
      <div role="alert" className="flex flex-col gap-1">
        <h1 className="text-body font-semibold">{title}</h1>
        <p className="text-fg-muted">{children}</p>
      </div>
      <Button variant="primary" onClick={onAction}>
        {action}
      </Button>
    </main>
  )
}

/**
 * A page that is its own download (the planner, the landing page) and did not
 * arrive: no internet, or a new version since this tab opened. Only that page
 * is lost. During a ride the way on is back to the ride, never a reload.
 */
export class PageGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    if (!this.state.failed) return this.props.children
    return riding() ? (
      <Fallen title="This page did not load" action="Back to your ride" onAction={() => go('ride')}>
        Your ride is still recording. Open this page again after it.
      </Fallen>
    ) : (
      <Fallen title="This page did not load" action="Reload" onAction={() => location.reload()}>
        Check your connection, then reload.
      </Fallen>
    )
  }
}

/**
 * Something on a screen broke. The ride lives outside the screens (ride.ts), so
 * it goes on recording: this gives the rider a working screen for it, the
 * Numbers one, without a reload.
 */
export class AppGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  componentDidCatch(err: unknown) {
    console.error('A screen broke:', err)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return riding() ? (
      <Fallen
        title="Something went wrong on that screen"
        action="Show my ride"
        onAction={() => {
          setRideView('numbers')
          go('ride')
          this.setState({ failed: false })
        }}
      >
        Your ride is still recording.
      </Fallen>
    ) : (
      <Fallen
        title="Something went wrong on that screen"
        action="Reload"
        onAction={() => {
          // Home, in case the page itself is what breaks.
          replaceAddress(`${location.pathname}${location.search}${href('home')}`)
          location.reload()
        }}
      >
        Your saved rides are safe.
      </Fallen>
    )
  }
}
