import { useEffect, useState } from 'react'
import { href } from '../hooks/useRoute'
import { useStrava } from '../hooks/useStrava'
import { autoUploadOn, setAutoUpload, strava } from '../lib/strava'
import { Button } from './Button'
import { SegmentedControl } from './SegmentedControl'

const AUTO_OPTIONS = ['off', 'on'] as const

interface StravaBlockProps {
  /** Signing in leaves the page, which would drop a connected trainer or a ride in progress. */
  canLeave: boolean
  /** The ended ride to come back to after signing in, if there is one. */
  endedRideId: number | null
}

/**
 * The Profile tab's Strava block: connect, who is connected, disconnect.
 * The connect button is Strava's own "Connect with Strava" asset, unaltered,
 * as their brand guidelines ask (the one exception to this app's own buttons;
 * see DESIGN.md).
 */
export function StravaBlock({ canLeave, endedRideId }: StravaBlockProps) {
  const st = useStrava()
  const [auto, setAuto] = useState(autoUploadOn)
  const onAuto = (v: 'off' | 'on') => {
    setAutoUpload(v === 'on')
    setAuto(v === 'on')
  }
  // Asked here, when the block shows, and never at page load: nothing else in the app waits on a server.
  useEffect(() => {
    void strava.checkSetup()
  }, [])

  const row = (title: string, help: string, control?: React.ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
      <div className="flex max-w-md flex-col gap-1">
        <span className="font-semibold text-fg">{title}</span>
        <span className="text-fg-muted">{help}</span>
      </div>
      {control}
    </div>
  )

  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="text-title font-semibold text-fg">Strava</h2>
        <p className="text-fg-muted">
          Send your rides to Strava.{' '}
          <a className="ww-link" href={href('privacy')}>
            What goes to Strava, and help
          </a>
        </p>
      </div>
      <section aria-label="Strava" className="rounded-lg border border-line bg-surface">
        {st.athlete
          ? row(
              `Connected as ${st.athlete}`,
              st.inAccount
                ? 'Kept with your Rullo account, so any browser you sign in on is connected. Disconnect removes Rullo from your Strava account.'
                : 'Connected in this browser. Disconnect removes Rullo from your Strava account.',
              <Button onClick={() => void strava.disconnect()} disabled={st.busy}>
                {st.busy ? 'Disconnecting' : 'Disconnect'}
              </Button>,
            )
          : st.setup === 'unknown'
            ? row('Not connected', 'Checking if Strava upload is set up.')
            : st.setup === 'off'
              ? row(
                  'Strava upload is not set up yet',
                  'Until it is, download the FIT file after a ride and add it on strava.com (Upload activity, File).',
                )
              : row(
                  'Not connected',
                  canLeave
                    ? 'Connect once. Rullo asks only for permission to upload, and reads nothing from your account.'
                    : 'End the ride first: connecting opens Strava in this tab.',
                  canLeave && (
                    <button
                      type="button"
                      className="ww-strava-connect"
                      onClick={() => void strava.connect(endedRideId)}
                      disabled={st.busy}
                    >
                      <img src="/strava/btn_strava_connect_with_white.svg" alt="Connect with Strava" width={237} height={48} />
                    </button>
                  ),
                )}
        {st.athlete && (
          <div className="border-t border-line">
            {row(
              'Post every ride by itself',
              'Each ride of 2 minutes or more goes to Strava when it ends, under its own name. Off, you look it over first and press Post to Strava.',
              <SegmentedControl label="Post every ride by itself" options={AUTO_OPTIONS} value={auto ? 'on' : 'off'} onChange={onAuto} format={(v) => (v === 'on' ? 'On' : 'Off')} />,
            )}
          </div>
        )}
        {st.message && (
          <p role="status" className="border-t border-line px-6 py-3 text-fg">
            {st.message}
          </p>
        )}
      </section>
      <p className="font-mono text-mono text-fg-subtle">Compatible with Strava</p>
    </>
  )
}
