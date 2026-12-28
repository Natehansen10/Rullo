import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { useDaylight } from '../hooks/useDaylight'
import { coverUrl } from '../lib/covers'
import { isRemoteCode, RemotePhone, type Load, type RemoteView } from '../lib/remote'
import { keepAwake } from '../lib/wakeLock'
import { zoneOfWatts, ZONES } from '../lib/workout'
import { formatClock } from '../lib/clock'

/** One tap. */
const TAP = 5
/** A finger that moves less than this is a tap. */
const SLIDE_AFTER_PX = 12
/** How far a finger slides for 1 W or 1%. */
const PX_PER_UNIT: Record<Load, number> = { watts: 4, intensity: 8, resistance: 8, feel: 8 }
const CONFIRM_MS = 4000
/** The land behind the color, by how hard it is. */
const COVER = ['b2', 'b2', 'c6', 'd4', 'b4', 'c2', 'd1', 'd1']

const NAME: Record<Load, string> = { intensity: 'Target', watts: 'Target', resistance: 'Resistance', feel: 'Hill feel' }
const MODE = { resistance: 'Resistance', erg: 'ERG', grade: 'Grade' } as const

const phone = new RemotePhone()

/** How far up the screen the color stands, 0 to 1. It always leaves room for the number in it and for a thumb above it. */
const LOW = 0.6
const HIGH = 0.78
const level = (share: number) => LOW + (HIGH - LOW) * Math.min(1, Math.max(0, share))
/** 40% of FTP is the bottom of the scale and 130% the top. */
const wattLevel = (watts: number, ftpW: number) => level((watts / ftpW - 0.4) / 0.9)

/**
 * The phone as the ride's remote. The whole screen is the control: tap high
 * for harder, low for easier, or slide. The color stands as high as the load
 * and has the color of its power zone, so it reads without looking for a number.
 */
export function RemotePage() {
  const s = useSyncExternalStore(phone.subscribe, phone.getSnapshot)
  const [code] = useState(() => location.hash.slice(1))
  useEffect(() => {
    phone.open(code)
    keepAwake(true)
    const wake = () => document.visibilityState === 'visible' && phone.wake()
    // The same tab, with another computer's code scanned into it.
    const again = () => location.reload()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('hashchange', again)
    return () => {
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('hashchange', again)
      keepAwake(false)
      phone.close()
    }
  }, [code])

  const v = s.view
  if (!isRemoteCode(code) || s.status === 'failed')
    return (
      <Waiting title="Scan again.">Open the Ride tab on your computer, press the phone button and point this phone at the code.</Waiting>
    )
  if (!v) return <Waiting title="Almost there.">Looking for your computer. Keep Rullo's Ride tab open on it, with your trainer connected.</Waiting>
  if (v.phase === 'ended') return <Waiting title="Arrivo.">Your ride is over. Its summary is on the computer.</Waiting>
  if (v.phase === 'idle') return <Waiting title="Ready when you are.">{s.lost ? 'Your computer is not answering.' : 'Connect your trainer on the computer.'}</Waiting>
  return <Control v={v} lost={s.lost} ahead={s.ahead} />
}

function Waiting({ title, children }: { title: string; children: ReactNode }) {
  const light = useDaylight()
  return (
    <main className="rm" data-waiting>
      <img className="rm-pic" src={coverUrl('start', light)} alt="" />
      <header className="rm-top">
        <span className="ww-wordmark" role="img" aria-label="Rullo" />
      </header>
      <div className="rm-say" role="status">
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
    </main>
  )
}

function Control({ v, lost, ahead }: { v: RemoteView; lost: boolean; ahead: number | null }) {
  const light = useDaylight()
  const value = ahead ?? v.value
  // In a workout the step is a share of every target; what the rider wants to see is the watts it comes to.
  const inWatts = v.load === 'watts' || (v.load === 'intensity' && v.targetW !== null)
  const watts = v.load === 'watts' ? value : v.targetW !== null && v.value > 0 ? Math.round((v.targetW * value) / v.value) : null
  const live = v.live && !lost
  const zone = inWatts && watts !== null ? zoneOfWatts(watts, v.ftpW) : live && v.powerW !== null && !v.paused ? zoneOfWatts(v.powerW, v.ftpW) : 1
  const top = inWatts && watts !== null ? wattLevel(watts, v.ftpW) : level(value / 100)
  const unit = v.load === 'watts' ? 'W' : '%'
  const step = (by: number) => {
    // Only Android answers this; an iPhone has no way to buzz from a web page.
    if (phone.step(v.load, by)) navigator.vibrate?.(8)
  }

  // --- the whole screen as one control ---
  const drag = useRef<{ id: number; y: number; done: number; slid: boolean } | null>(null)
  const down = (e: PointerEvent) => {
    if (drag.current) return
    drag.current = { id: e.pointerId, y: e.clientY, done: 0, slid: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (d?.id !== e.pointerId) return
    const up = d.y - e.clientY
    if (!d.slid && Math.abs(up) < SLIDE_AFTER_PX) return
    if (!d.slid) {
      // Counting starts here, so the first step is not a jump.
      d.slid = true
      d.y = e.clientY
      return
    }
    const units = Math.trunc(up / PX_PER_UNIT[v.load])
    if (units === d.done) return
    step(units - d.done)
    d.done = units
  }
  const lift = (e: PointerEvent) => {
    const d = drag.current
    if (d?.id !== e.pointerId) return
    drag.current = null
    if (d.slid || e.type === 'pointercancel') return
    const r = e.currentTarget.getBoundingClientRect()
    step(e.clientY < r.top + r.height / 2 ? TAP : -TAP)
  }

  const word = lost ? 'Looking for your computer' : !v.live ? 'Trainer lost' : v.paused ? 'Paused' : v.phase === 'ready' ? 'Not recording' : 'Connected'
  const w = v.interval
  const name = w ? `${w.label || `Interval ${w.index + 1}`} · ${formatClock(w.leftS)}` : NAME[v.load]
  const under = lost
    ? 'Your ride carries on without the phone.'
    : v.paused
      ? 'Pedal to resume.'
      : v.load === 'intensity'
        ? `${value}% of the workout${w && w.nextW !== null ? ` · then ${w.nextW} W` : ''}`
        : v.load === 'watts'
          ? `Z${zone} ${ZONES[zone - 1].name}`
          : null
  const next = v.modes[(v.modes.indexOf(v.mode) + 1) % v.modes.length]

  return (
    <main className="rm" data-off={lost || undefined} style={{ '--level': top, '--zone': `var(--ww-z${zone})`, '--share': zone === 1 ? '46%' : '66%' } as CSSProperties}>
      <h1 className="sr-only">Ride remote</h1>
      <img className="rm-pic" src={coverUrl(COVER[zone], light)} alt="" />
      <div className="rm-pad" onPointerDown={down} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
        <div className="rm-fill" aria-hidden />
        {inWatts && live && !v.paused && v.powerW !== null && (
          <div className="rm-now" style={{ '--at': wattLevel(v.powerW, v.ftpW) } as CSSProperties} aria-hidden>
            <i />
            <i />
          </div>
        )}
        {/* The pointer is the pad's; these two are for a keyboard and a screen reader, whose clicks have no pointer behind them. */}
        <button type="button" className="rm-up" disabled={lost} aria-label={`Harder, ${TAP}${unit}`} onClick={(e) => e.detail === 0 && step(TAP)}>
          <Chevron up />
          +{TAP}
          {unit === 'W' ? ' W' : '%'}
        </button>
        <button type="button" className="rm-down" disabled={lost} aria-label={`Easier, ${TAP}${unit}`} onClick={(e) => e.detail === 0 && step(-TAP)}>
          −{TAP}
          {unit === 'W' ? ' W' : '%'}
          <Chevron />
        </button>
        <div className="rm-num">
          <span className="rm-name">{name}</span>
          <span className="ww-num" data-long={(inWatts ? (watts ?? 0) : value) >= 1000 || undefined} aria-live="polite">
            {inWatts ? watts : value}
            <span className="ww-unit">{inWatts ? 'W' : '%'}</span>
          </span>
          <span className="rm-you">You {live && v.powerW !== null ? v.powerW : '--'} W</span>
          <span className="rm-under">{under ?? '\u00a0'}</span>
        </div>
      </div>
      <header className="rm-top">
        <span className="ww-wordmark" role="img" aria-label="Rullo" />
        <span className="rm-status" role="status" data-ok={(live && !v.paused && v.phase === 'riding') || undefined}>
          <i aria-hidden />
          {word}
        </span>
      </header>
      <footer className="rm-foot">
        {v.modes.length > 1 && (
          <button type="button" disabled={lost} aria-label={`${MODE[v.mode]}. Switch to ${MODE[next]}`} onClick={() => phone.press({ do: 'mode', mode: next })}>
            {MODE[v.mode]}
          </button>
        )}
        {w && v.phase === 'riding' && (
          <button type="button" disabled={lost} onClick={() => phone.press({ do: 'skip', index: w.index })}>
            Skip
          </button>
        )}
        {v.phase === 'ready' ? (
          <button type="button" className="rm-main" disabled={!live} onClick={() => phone.press({ do: 'start' })}>
            Start
          </button>
        ) : (
          <End disabled={lost} />
        )}
      </footer>
    </main>
  )
}

/** Two presses, as on the computer. */
function End({ disabled }: { disabled: boolean }) {
  const [sure, setSure] = useState(false)
  useEffect(() => {
    if (!sure) return
    const t = setTimeout(() => setSure(false), CONFIRM_MS)
    return () => clearTimeout(t)
  }, [sure])
  return (
    <button
      type="button"
      disabled={disabled}
      className={sure ? 'rm-sure' : undefined}
      onClick={() => {
        if (sure) phone.press({ do: 'end' })
        setSure(!sure)
      }}
    >
      {sure ? 'Confirm end' : 'End'}
    </button>
  )
}

const Chevron = ({ up = false }: { up?: boolean }) => (
  <svg viewBox="0 0 44 22" width={44} height={22} fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={up ? 'M4 18 22 5 40 18' : 'M4 4 22 17 40 4'} />
  </svg>
)
