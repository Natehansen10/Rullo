import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Echo, RemoteView } from '../lib/remote'
import { openRemote, remoteCode, remoteHost } from '../lib/remoteRide'

const ECHO_MS = 2600
const MODE = { resistance: 'Resistance', erg: 'ERG', grade: 'Grade' } as const

const useHost = () => useSyncExternalStore(remoteHost.subscribe, remoteHost.getSnapshot)

/** A phone, for the button that opens the panel and the note of what it changed. */
export const PHONE_ICON = (
  <>
    <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
    <path d="M11 18.5h2" />
  </>
)

/** The address the phone opens. The code is after the #, so it is never sent to the web server. */
const link = (code: string) => `${location.origin}${import.meta.env.BASE_URL}remote.html#${code}`

/** Pair a phone: the code to scan, or that one is connected. */
export function PhonePanel() {
  const { status, phone } = useHost()
  const [code, setCode] = useState(() => remoteCode() ?? openRemote())
  const [path, setPath] = useState<{ d: string; n: number } | null>(null)
  useEffect(() => {
    // The panel can be the first thing to ask for the remote on this visit.
    if (remoteHost.getSnapshot().status === 'off') openRemote()
  }, [])
  useEffect(() => {
    let off = false
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const qr = qrcode(0, 'M')
      qr.addData(link(code))
      qr.make()
      const n = qr.getModuleCount()
      let d = ''
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`
      if (!off) setPath({ d, n })
    })
    return () => {
      off = true
    }
  }, [code])
  const fresh = (
    <button type="button" className="ww-link cursor-pointer" onClick={() => setCode(openRemote(true))}>
      New code
    </button>
  )
  return (
    <div className="ww-phone">
      <h2>Phone remote</h2>
      {phone ? (
        <>
          <p role="status" className="text-fg">
            Your phone is connected.
          </p>
          <p>Tap the top half for harder, the bottom half for easier, or slide. A new code disconnects it.</p>
        </>
      ) : (
        <>
          <div className="ww-phone-code">
            {path && (
              <svg viewBox={`0 0 ${path.n} ${path.n}`} shapeRendering="crispEdges" role="img" aria-label="Code to scan with your phone's camera">
                <path d={path.d} fill="currentColor" />
              </svg>
            )}
          </div>
          <p role="status">{status === 'failed' ? 'No connection to the internet. Your ride is not affected.' : 'Scan it with your phone’s camera. No app and no sign-in. Next time, just open the same page on your phone.'}</p>
        </>
      )}
      {fresh}
    </div>
  )
}

const amount = (v: RemoteView) => (v.targetW !== null && (v.load === 'watts' || v.load === 'intensity') ? `${v.targetW} W` : `${v.value}%`)

function words({ press, before, after }: Echo): { was: string | null; now: string } | null {
  switch (press.do) {
    case 'step':
      return { was: amount(before), now: amount(after) }
    case 'mode':
      return { was: null, now: MODE[after.mode] }
    case 'skip':
      return { was: null, now: 'Skipped' }
    default:
      return null
  }
}

/** What the phone just changed, for a moment, by the target it changed. */
export function PhoneEcho() {
  const { echo } = useHost()
  const [gone, setGone] = useState<number | null>(null)
  const at = echo?.at ?? null
  useEffect(() => {
    if (at === null) return
    const t = setTimeout(() => setGone(at), ECHO_MS)
    return () => clearTimeout(t)
  }, [at])
  const w = echo && echo.at !== gone ? words(echo) : null
  if (!echo || !w) return null
  return (
    <div key={echo.id} className="ww-phone-echo ww-enter" role="status">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-label="From your phone">
        {PHONE_ICON}
      </svg>
      {w.was && <span>{w.was}</span>}
      <b>{w.now}</b>
    </div>
  )
}
