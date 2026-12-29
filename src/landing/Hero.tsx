import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ZONES, zoneOfWatts } from '../lib/workout'
import { film, isTall, lessMotion, play, setPaused, usePaused, type FilmName } from './film'
import { FTP_W, hillLine, mphOf } from './sample'

/**
 * The parts of the film, each one thing Rullo does, in plain words (Nate, Dec 29, 2026: "the hill
 * pushes back" said nothing). `to` is where the part ends along the hills at the foot.
 */
const PARTS: { film: FilmName; tab: string; title: string; text: string; grade: number; to: number }[] = [
  { film: 'meadow', tab: 'Trainer', title: 'Turn your trainer into a road.', text: 'Rullo connects to your smart trainer and puts you on a 3D road in your browser. Free.', grade: 0.002, to: 0.15 },
  { film: 'climb', tab: 'Real hills', title: 'Real hills, real resistance.', text: 'When the road climbs, your trainer gets harder. When it levels out, it eases off.', grade: 0.058, to: 0.35 },
  { film: 'summit', tab: 'Your course', title: 'Upload your own course.', text: 'Load a GPX file of any route. Rullo builds the road, the hills and the scenery.', grade: 0.024, to: 0.55 },
  { film: 'friend', tab: 'A friend', title: 'Ride live with a friend.', text: 'Send a link. They ride beside you, from their own trainer.', grade: 0.004, to: 0.8 },
  { film: 'finish', tab: 'Strava', title: 'Rides go straight to Strava.', text: 'Connect once. Every ride uploads by itself when you finish.', grade: 0, to: 1 },
]
/** Seconds a part lasts when nobody is riding. */
const PART_S = 10
const EASY_W = 165
const HARD_W = 345
const HILL = `M0,100${hillLine(1000, 100, 22, 12).replace('M', 'L')}L1000,100Z`

export function PauseButton() {
  const paused = usePaused()
  return (
    <button type="button" className="ld-pause" aria-label={paused ? 'Play the films' : 'Pause the films'} onClick={() => setPaused(!paused)}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path fill="currentColor" d={paused ? 'M4 2l10 6-10 6z' : 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z'} />
      </svg>
    </button>
  )
}

/**
 * The signature: a film of the ride that plays by itself, and that a visitor can ride. Holding the round
 * button brings up the watts, their zone's color and the speed of the film. The hills at the foot are its parts.
 */
export function Hero({ children }: { children: ReactNode }) {
  const [at, setAt] = useState(0)
  const [down, setDown] = useState(false)
  /** Nobody has held the button yet: it asks to be. */
  const [idle, setIdle] = useState(true)
  const [tall] = useState(isTall)
  /** Films asked for so far: the one on screen and the next. */
  const [asked, setAsked] = useState(1)
  const paused = usePaused()
  const box = useRef<HTMLElement>(null)
  /** Where the film is, in parts, and what the rider puts out. Kept out of React: they change every frame. */
  const ride = useRef({ pos: 0, w: EASY_W })

  useEffect(() => {
    const root = box.current!
    const v = root.querySelectorAll('video')[at]
    v.currentTime = 0
    // The one after it is fetched when this one can already play.
    const more = () => setAsked((n) => Math.max(n, Math.min(PARTS.length, at + 2)))
    if (v.readyState >= 3) more()
    else v.addEventListener('canplay', more, { once: true })
    return () => v.removeEventListener('canplay', more)
  }, [at])

  useEffect(() => {
    const root = box.current!
    const one = <E extends Element>(q: string) => root.querySelector<E>(q)!
    const [watts, zone, mph, ring, done] = [one('[data-live=watts]'), one('[data-live=zone]'), one('[data-live=mph]'), one('[data-live=ring]'), one('[data-live=done]')]
    // Set where the picture's own colors are, not on the light page above them.
    const lit = [one<HTMLElement>('.ld-out'), one<HTMLElement>('.ld-hold')]
    const films = [...root.querySelectorAll('video')]
    const running = !paused || down
    films.forEach((v, i) => (i === at && running ? play(v) : i === at && v.pause()))
    // The film before this one keeps moving until it has faded out.
    const rest = setTimeout(() => films.forEach((v, i) => i !== at && v.pause()), 700)
    let frame = 0,
      last = performance.now(),
      shown = 0
    const r = ride.current
    const draw = (t: number) => {
      const dt = Math.min(0.1, Math.max(0, (t - last) / 1000))
      last = t
      r.w += ((down ? HARD_W : EASY_W) - r.w) * (1 - Math.exp(-dt * (down ? 1.1 : 0.8)))
      if (running) {
        const push = Math.min(1, Math.max(0, (r.w - EASY_W) / 150))
        const rate = 1 + (down ? push : 0)
        if (Math.abs(films[at].playbackRate - rate) > 0.04) films[at].playbackRate = rate
        // With less motion asked for, the parts change only when the visitor rides or picks one.
        r.pos = (r.pos + (dt * (1 + (down ? push * 1.4 : 0))) / PART_S) % PARTS.length
        if (Math.floor(r.pos) !== at) setAt(Math.floor(r.pos))
      }
      if (t - shown > 180) {
        shown = t
        const w = Math.round(r.w + (running ? 4 * Math.sin(t / 700) : 0)),
          z = zoneOfWatts(w, FTP_W)
        watts.textContent = String(w)
        zone.textContent = `Z${z} ${ZONES[z - 1].name}`
        mph.textContent = mphOf(w, PARTS[at].grade).toFixed(1)
        lit.forEach((el) => el.style.setProperty('--zone', `var(--ww-z${z})`))
      }
      ring.setAttribute('stroke-dasharray', `${Math.min(1, Math.max(0.02, (r.w - 120) / 230)).toFixed(3)} 1`)
      const from = at ? PARTS[at - 1].to : 0
      done.setAttribute('width', String(1000 * (from + (PARTS[at].to - from) * Math.min(1, Math.max(0, r.pos - at)))))
      if (running || Math.abs(r.w - EASY_W) > 1) frame = requestAnimationFrame(draw)
    }
    // Nothing runs while the ride is off screen.
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame)
      if (e.isIntersecting) {
        last = performance.now()
        frame = requestAnimationFrame(draw)
        if (running) play(films[at])
      } else films[at].pause()
    })
    seen.observe(root)
    return () => {
      clearTimeout(rest)
      seen.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [at, down, paused])

  const hold = (on: boolean) => {
    setDown(on)
    if (!on) return
    setIdle(false)
    // Riding is asking for the film. Someone who wants less motion keeps it only while they hold.
    if (!lessMotion()) setPaused(false)
  }
  const key = (e: KeyboardEvent, on: boolean) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (!e.repeat) hold(on)
  }

  return (
    <section className="ld-hero" ref={box} data-riding={down || undefined}>
      <div className="ld-film" aria-hidden="true">
        {PARTS.map((p, i) => {
          const f = film(p.film, tall)
          return <video key={p.film} src={i < asked || i === at ? f.src : undefined} poster={i < asked || i === at ? f.poster : undefined} data-on={i === at || undefined} muted loop playsInline preload="auto" />
        })}
      </div>
      <div className="ld-say">
        <div className="ld-says">
          {PARTS.map((p, i) => {
            const Title = i ? 'h2' : 'h1'
            return (
              <div key={p.tab} data-on={i === at || undefined}>
                <Title>{p.title}</Title>
                <p>{p.text}</p>
              </div>
            )
          })}
        </div>
        <div className="ld-acts">{children}</div>
      </div>
      <PauseButton />
      <div className="ww-on-picture ld-out" aria-hidden="true">
        <div>
          <span className="ld-zone" data-live="zone" />
          <b className="ld-watts">
            <span data-live="watts" />
            <small>W</small>
          </b>
        </div>
        <div className="ld-mph">
          <b data-live="mph" />
          mph
        </div>
      </div>
      <button
        type="button"
        className="ww-on-picture ld-hold"
        aria-label="Hold to ride: the longer you hold, the harder you push"
        data-idle={idle || undefined}
        data-on={down || undefined}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          hold(true)
        }}
        onPointerUp={() => hold(false)}
        onPointerCancel={() => hold(false)}
        onKeyDown={(e) => key(e, true)}
        onKeyUp={(e) => key(e, false)}
        onBlur={() => hold(false)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <svg viewBox="0 0 212 212" aria-hidden="true">
          <circle cx="106" cy="106" r="101" />
          <circle data-live="ring" cx="106" cy="106" r="101" pathLength="1" strokeDasharray="0 1" />
        </svg>
        <span>{down ? 'Keep going' : 'Hold to ride'}</span>
      </button>
      <div className="ww-on-picture ld-hills">
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <clipPath id="ld-done">
              <rect data-live="done" width="0" height="100" />
            </clipPath>
          </defs>
          <path d={HILL} />
          <path d={HILL} clipPath="url(#ld-done)" />
        </svg>
        <nav aria-label="What Rullo does">
          {PARTS.map((p, i) => (
            <button
              key={p.tab}
              type="button"
              style={{ flexGrow: p.to - (i ? PARTS[i - 1].to : 0) }}
              aria-current={i === at || undefined}
              onClick={() => {
                ride.current.pos = i
                setAt(i)
              }}
            >
              {p.tab}
            </button>
          ))}
        </nav>
      </div>
    </section>
  )
}
