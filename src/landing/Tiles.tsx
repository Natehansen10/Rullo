import { useEffect, useState, type CSSProperties } from 'react'
import { ZONES, zoneOfWatts } from '../lib/workout'
import { film, play, useNear, usePaused, type FilmName } from './film'
import { FTP_W, hillLine, RIDE_S, RIDE_WATTS } from './sample'

/** A film that is fetched when it is near the screen and plays only there. Which cut goes by the place it fills: on a tablet held upright that can still be a wide one. */
export function Film({ name, full = false }: { name: FilmName; full?: boolean }) {
  const [near, setNear] = useState(false)
  const [cut, setCut] = useState<ReturnType<typeof film>>()
  const paused = usePaused()
  const ref = useNear<HTMLVideoElement>((on) => {
    setNear(on)
    const { clientWidth: w, clientHeight: h } = ref.current!
    if (on) setCut((had) => had ?? film(name, h > w, full))
  })
  useEffect(() => {
    if (near && !paused) play(ref.current!)
    else ref.current!.pause()
  }, [near, paused, cut, ref])
  return <video ref={ref} src={cut?.src} poster={cut?.poster} muted loop playsInline preload="none" aria-hidden="true" />
}

const START = [50, 62, 74, 110, 55, 110, 55, 118, 55, 96, 68, 48]

/** A workout in the making: each block is a slider standing on its end. */
export function Builder() {
  const [blocks, setBlocks] = useState(START)
  return (
    <div className="ld-builder">
      {blocks.map((pct, i) => {
        const watts = Math.round((pct / 100) * FTP_W),
          z = zoneOfWatts(watts, FTP_W)
        return (
          <label key={i} style={{ '--h': `${(pct / 150) * 100}%`, '--zone': `var(--ww-z${z})`, '--i': i } as CSSProperties}>
            <i>
              <b>{watts}</b>
            </i>
            <input
              type="range"
              min={40}
              max={150}
              value={pct}
              aria-label={`Block ${i + 1}`}
              aria-valuetext={`${watts} watts, ${ZONES[z - 1].name}`}
              onChange={(e) => setBlocks(blocks.map((b, k) => (k === i ? Number(e.target.value) : b)))}
            />
          </label>
        )
      })}
    </div>
  )
}

/** The phone remote, small: the top half is harder, the bottom half easier, as on the real one. */
export function Phone() {
  const [w, setW] = useState(200)
  const z = zoneOfWatts(w, FTP_W)
  return (
    <div className="ww-on-picture ld-phone" style={{ '--h': `${24 + ((w - 100) / 260) * 58}%`, '--zone': `var(--ww-z${z})` } as CSSProperties}>
      <i />
      <button type="button" aria-label="Harder, 20 watts" disabled={w >= 360} onClick={() => setW(w + 20)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 15l7-7 7 7" />
        </svg>
      </button>
      <b aria-live="polite">
        {w}
        <small> W</small>
      </b>
      <button type="button" aria-label="Easier, 20 watts" disabled={w <= 100} onClick={() => setW(w - 20)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 9l7 7 7-7" />
        </svg>
      </button>
    </div>
  )
}

export function Hills() {
  const line = hillLine(300, 150, 8, 8)
  return (
    <svg className="ld-gpx" viewBox="0 0 300 150" preserveAspectRatio="none" aria-hidden="true">
      <path d={`${line}L300,150L0,150Z`} />
      <path d={line} />
    </svg>
  )
}

/** A ride on its way to Strava. Said in words: Strava's marks belong on its own button only. */
export function ToStrava() {
  return (
    <div className="ld-strava" aria-hidden="true">
      <div>
        <b>52:00</b>
        <b>17.6 mi</b>
        <b>214 W</b>
      </div>
      <i />
      <p>
        <span>Uploading to Strava</span>
        <span>On Strava</span>
      </p>
    </div>
  )
}

/** Streets that are nowhere in particular, and a loop drawn along them. */
export function StreetMap() {
  return (
    <svg className="ld-map" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path className="ld-water" d="M-20 330C140 300 240 392 420 372S700 300 860 340 1100 420 1240 380V440H-20Z" />
      <path className="ld-street" d="M-20 90H1220M-20 180H620M700 200L1220 150M-20 262C200 250 320 300 520 282S900 220 1220 262M110-20V320M250-20V360M400-20V360M560-20V330M700-20L740 330M880-20L850 330M1030-20V360M560 90L880-20M250 180L560 262M740 330L1030 90" />
      <path className="ld-route" pathLength="1" d="M400 285V90H560L707 39 726 197 1030 168V246C821 238 677 268 520 282C477 286 437 287 400 285" />
      <circle cx="400" cy="285" r="11" />
    </svg>
  )
}

const TOP_W = Math.max(...RIDE_WATTS) * 1.05
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** A sample ride to read: point at it, touch it, or step along it with the arrow keys. */
export function RideChart() {
  const [at, setAt] = useState<number | null>(null)
  const n = RIDE_WATTS.length
  const read = (i: number) => `${RIDE_WATTS[i]} W at ${clock((i / n) * RIDE_S)}`
  const put = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setAt(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n))))
  }
  return (
    <div className="ld-chart" data-at={at ?? undefined} onPointerMove={put} onPointerDown={put} onPointerLeave={() => setAt(null)}>
      <svg viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden="true">
        {RIDE_WATTS.map((w, i) => {
          const h = (w / TOP_W) * 100
          return <rect key={i} x={i} y={100 - h} width={0.82} height={h} fill={`var(--ww-z${zoneOfWatts(w, FTP_W)})`} data-on={i === at || undefined} />
        })}
      </svg>
      <input type="range" min={0} max={n - 1} value={at ?? 0} aria-label="A moment of the ride" aria-valuetext={read(at ?? 0)} onChange={(e) => setAt(Number(e.target.value))} onBlur={() => setAt(null)} />
      {at !== null && (
        <output style={{ left: `clamp(70px, ${((at + 0.5) / n) * 100}%, calc(100% - 70px))` }}>{read(at)}</output>
      )}
    </div>
  )
}

