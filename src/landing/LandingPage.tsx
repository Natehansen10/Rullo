import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { WorkoutCard } from '../components/WorkoutCard'
import { go, href } from '../hooks/useRoute'
import { heroCover } from '../lib/covers'
import { steadySpeedMps } from '../lib/physics'
import type { WorkoutOption } from '../lib/ride'
import { storedUser } from '../lib/session'
import { ZONES, zoneOfWatts, zoneRanges } from '../lib/workout'
import cards from './cards.json'
import { COURSE_MI, FRAMES, FTP_W, MPS_TO_MPH, PROFILE, RIDER, startScrub, WIDE, WIDE_4K, type ScrubParts } from './scrub'
import summary from './summary.webp'
import './landing.css'

const DEMO = '?demo=1#/ride'
const ZWIFT_PRICING = 'https://www.zwift.com/pricing'

/** Rullo against Zwift. Zwift's side was read on its pricing page on Dec 28, 2026: read it again before changing a row. */
const VERSUS: { what: string; rullo: string; note?: string; zwift: string }[] = [
  { what: 'Price', rullo: 'Free', zwift: '$19.99 a month plus tax. Zwift Plus is $29.99.' },
  { what: 'First ride', rullo: 'Free account, no card', zwift: '14 days free, with a payment method on file' },
  { what: 'Setup', rullo: 'Open a browser tab', zwift: 'Download the app for Mac, Windows, iOS, Android or Apple TV' },
  { what: 'Roads', rullo: 'Yours', note: 'Load any GPX file and ride it', zwift: '12 virtual worlds' },
  { what: 'Workouts', rullo: '35, plus your own', zwift: 'Over 1,000' },
  { what: 'Company', rullo: 'One friend, by link', zwift: 'Group rides and races' },
]

const QUESTIONS: [string, string][] = [
  ['Is it really free?', 'Yes. No trial, no card, no ads.'],
  ['Do I need an account?', 'Yes, a free one: an email and a password. It keeps your rides safe and brings them to your other computers.'],
  ['Will my trainer work?', 'Rullo uses the standard Bluetooth trainer protocol (FTMS). It is built and ridden on a Wahoo KICKR CORE 2.'],
  ['Where do my rides go?', 'Into your account, with a copy in your browser. You can download or delete any of them.'],
]

function SignUp({ children = 'Create free account' }: { children?: ReactNode }) {
  if (storedUser())
    return (
      <a className="pg-cta" href={href('home')}>
        Open Rullo
      </a>
    )
  return (
    <a className="pg-cta" href={href('signup')}>
      {children}
    </a>
  )
}

/** Shown from this frame of the ride to that one. */
function Caption({ from, to, children }: { from: number; to: number; children: ReactNode }) {
  return (
    <div className="ld-cap" data-from={from} data-to={to}>
      {children}
    </div>
  )
}

/** The signature: scrolling rides the road, from golden hour to a finish line at night. */
function TheRide({ onSkip }: { onSkip: () => void }) {
  const rideRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const ride = rideRef.current!
    const one = <E extends Element>(q: string) => ride.querySelector<E>(q)!
    const out = Object.fromEntries((['watts', 'zone', 'mph', 'grade', 'rpm', 'miles', 'done'] as const).map((k) => [k, one(`[data-live=${k}]`)])) as ScrubParts['out']
    return startScrub({
      ride,
      canvas: one<HTMLCanvasElement>('canvas'),
      hud: one<HTMLElement>('.ld-hud'),
      skip: one<HTMLElement>('.ld-skip'),
      captions: [...ride.querySelectorAll<HTMLElement>('.ld-cap')].map((el) => ({ el, from: Number(el.dataset.from), to: Number(el.dataset.to) })),
      out,
    })
  }, [])
  return (
    <div className="ld-ride" ref={rideRef}>
      <div className="ld-stage">
        <canvas aria-hidden="true" />
        <Caption from={-1} to={9}>
          <h1>The road comes to you.</h1>
          <p>Rullo turns your smart trainer into a road, right in your browser. Free.</p>
          <div className="ld-acts">
            <SignUp />
            <a className="pg-ghost" href={DEMO}>
              Take a demo ride
            </a>
          </div>
        </Caption>
        <Caption from={24} to={58}>
          <h2>The hill pushes back.</h2>
          <p>When the road tilts up, your trainer gets harder. Rullo talks to it straight from the browser.</p>
        </Caption>
        <Caption from={70} to={108}>
          <h2>Climb above the weather.</h2>
          <p>35 workouts set your watts for you, from 15 minutes to 2 hours. Or build your own.</p>
        </Caption>
        <Caption from={120} to={156}>
          <h2>Race last week.</h2>
          <p className="ld-narrow">Your past rides come along, exactly where they were.</p>
        </Caption>
        <Caption from={167} to={182}>
          <h2>Bring a friend.</h2>
          <p>Send a link. They ride beside you, live.</p>
        </Caption>
        <Caption from={195} to={999}>
          <h2>Arrivo.</h2>
          <p>That took you one scroll. The real one takes your legs.</p>
          <div className="ld-acts">
            <SignUp />
          </div>
        </Caption>
        <button type="button" className="ld-skip" onClick={onSkip}>
          Skip the ride
        </button>
        <div className="ld-hud" aria-hidden="true">
          <div className="ld-hud-row">
            <div>
              <span className="ld-zone" data-live="zone" />
              <b className="ld-watts">
                <span data-live="watts" />
                <small>W</small>
              </b>
            </div>
            <div className="ld-stat" data-keep>
              <b data-live="mph" />
              mph
            </div>
            <div className="ld-stat">
              <b data-live="grade" />
              grade
            </div>
            <div className="ld-stat">
              <b data-live="rpm" />
              rpm
            </div>
            <div className="ld-stat ld-miles">
              <b data-live="miles" />
              of {COURSE_MI.toFixed(1)} mi
            </div>
          </div>
          <svg preserveAspectRatio="none" viewBox="0 0 1000 100">
            <defs>
              <clipPath id="ld-done">
                <rect data-live="done" width="0" height="100" />
              </clipPath>
            </defs>
            <path d={PROFILE} fill="var(--ww-fg)" opacity="0.28" />
            <path d={PROFILE} fill="var(--ww-accent)" clipPath="url(#ld-done)" />
          </svg>
        </div>
      </div>
    </div>
  )
}

const MIN_W = 60
const MAX_W = 460
/** A night picture per zone, lit in about that zone's color. */
const ZONE_COVERS = ['a8', 'b2', 'd2', 'c4', 'a4', 'c2', 'd1']
/** The slider's track, in the zones' colors at their own watts. */
const TRACK = `linear-gradient(to right, ${zoneRanges(FTP_W)
  .map((z) => `var(--ww-z${z.zone}) 0 ${z.toW === null ? 100 : (((z.toW + 0.5 - MIN_W) / (MAX_W - MIN_W)) * 100).toFixed(1)}%`)
  .join(', ')})`

/** The visitor pushes the pedals with a slider, and the night answers in the zone's color. */
function Zones() {
  const [w, setW] = useState(272)
  const z = zoneOfWatts(w, FTP_W)
  const mph = (steadySpeedMps(RIDER, w) * MPS_TO_MPH).toFixed(1)
  return (
    <section className="ld-zones" id="ld-zones" aria-label="Every watt has a color">
      {ZONE_COVERS.map((id, i) => (
        <img key={id} loading="lazy" {...heroCover(id, 'night')} alt="" data-on={i === z - 1 || undefined} />
      ))}
      <div className="ld-in">
        <h2>Every watt has a color.</h2>
        <div className="ld-zones-row">
          <b className="ld-big" style={{ color: `var(--ww-z${z})` }}>
            {w}
            <small> W</small>
          </b>
          <p>
            Z{z} {ZONES[z - 1].name}
            <br />
            {mph} mph on a flat road
          </p>
        </div>
        <input
          type="range"
          min={MIN_W}
          max={MAX_W}
          value={w}
          onChange={(e) => setW(Number(e.target.value))}
          aria-label="Your power, in watts"
          aria-valuetext={`${w} watts, zone ${z}, ${ZONES[z - 1].name}`}
          style={{ '--track': TRACK } as CSSProperties}
        />
      </div>
    </section>
  )
}

/** A whole ride summary behind a window that scrolls with the page. */
function Summary() {
  const winRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const pan = () => {
      const win = winRef.current
      const im = win?.firstElementChild as HTMLElement | null
      if (!win || !im) return
      const share = Math.min(1, Math.max(0, (innerHeight * 0.35 - win.getBoundingClientRect().top) / (innerHeight * 0.7)))
      im.style.translate = `0 ${-share * Math.max(0, im.offsetHeight - win.clientHeight)}px`
    }
    pan()
    addEventListener('scroll', pan, { passive: true })
    return () => removeEventListener('scroll', pan)
  }, [])
  return (
    <div className="ld-win" ref={winRef}>
      <img src={summary} width={3600} height={5393} loading="lazy" alt="A sample ride summary in Rullo: total output, power, cadence, heart rate and elevation charts, and time in each zone" />
    </div>
  )
}

/**
 * The landing page (Dec 28, 2026, Nate picked "The page is a ride"): what a
 * new visitor sees, and `#/welcome` for everyone. Its own download, apart from
 * the app. Claims about Rullo and Zwift must stay true; see docs/landing-page.md.
 */
export default function LandingPage() {
  const [solid, setSolid] = useState(false)
  /** A rider this browser knows: the way in is one press, not a form. */
  const inside = storedUser() !== null
  const belowRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const on = () => setSolid((belowRef.current?.getBoundingClientRect().top ?? 1) < innerHeight * 0.2)
    on()
    addEventListener('scroll', on, { passive: true })
    return () => removeEventListener('scroll', on)
  }, [])
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  return (
    <div className="ld-page">
      <header className="ld-top" data-solid={solid || undefined}>
        <a href={href('welcome')} className="ld-logo" onClick={() => window.scrollTo({ top: 0 })}>
          <span className="ww-wordmark" role="img" aria-label="Rullo" />
        </a>
        {inside ? (
          <a className="pg-cta" href={href('home')}>
            Open Rullo
          </a>
        ) : (
          <>
            <a className="pg-ghost" href={href('login')}>
              Sign in
            </a>
            <SignUp>Sign up free</SignUp>
          </>
        )}
      </header>

      <main>
        <TheRide onSkip={() => belowRef.current?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' })} />
        <div ref={belowRef}>
          <Zones />

          <section>
            <div className="ld-in">
              <h2>Pick how hard.</h2>
              <p className="ld-lede">Easy spins to two-hour grinders. Every block is drawn before you ride it.</p>
            </div>
            <div className="ld-shelf">
              {(cards as (WorkoutOption & { cover: string })[]).map((w) => (
                <WorkoutCard key={w.id} w={w} cover={w.cover} ftpW={FTP_W} onOpen={() => go(inside ? 'workout' : 'signup')} />
              ))}
            </div>
          </section>

          <section>
            <div className="ld-in">
              <h2>Keep every second.</h2>
              <p className="ld-lede">Power, cadence, heart rate and hills, saved as you ride. This one is a sample.</p>
              <Summary />
              <dl className="ld-facts">
                <div>
                  <dt>Time in zone</dt>
                  <dd>Down to the second</dd>
                </div>
                <div>
                  <dt>Power bests</dt>
                  <dd>5 seconds to 20 minutes</dd>
                </div>
                <div>
                  <dt>Strava</dt>
                  <dd>Uploads when you finish</dd>
                </div>
                <div>
                  <dt>Your file</dt>
                  <dd>Download any ride as FIT</dd>
                </div>
              </dl>
            </div>
          </section>

          <section>
            <div className="ld-in">
              <h2>Rullo or Zwift?</h2>
              <table className="ld-vs">
                <thead>
                  <tr>
                    <td />
                    <th scope="col">Rullo</th>
                    <th scope="col">Zwift</th>
                  </tr>
                </thead>
                <tbody>
                  {VERSUS.map((v) => (
                    <tr key={v.what}>
                      <th scope="row">{v.what}</th>
                      <td data-ours>
                        {v.rullo}
                        {v.note && <small>{v.note}</small>}
                      </td>
                      <td>{v.zwift}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="ld-fair">Want races and a crowd? Ride Zwift. Want to get on and go? Ride Rullo.</p>
              <p className="ld-source">
                Zwift facts from{' '}
                <a href={ZWIFT_PRICING} target="_blank" rel="noreferrer">
                  zwift.com
                </a>
                , checked December 28, 2026, US prices. Zwift is a trademark of Zwift, Inc. Rullo is not affiliated with Zwift.
              </p>
            </div>
          </section>

          <section>
            <div className="ld-in">
              <h2>Riding in three steps.</h2>
              <ol className="ld-steps">
                <li>
                  <img src={WIDE[4]} alt="" loading="lazy" />
                  <h3>Open</h3>
                  <p>Chrome or Edge, on the computer by your trainer.</p>
                </li>
                <li>
                  <img src={WIDE[22]} alt="" loading="lazy" />
                  <h3>Connect</h3>
                  <p>Pick your Bluetooth smart trainer. Built on a Wahoo KICKR.</p>
                </li>
                <li>
                  <img src={WIDE[180]} alt="" loading="lazy" />
                  <h3>Ride</h3>
                  <p>Choose a road and a workout, or just pedal.</p>
                </li>
              </ol>
            </div>
          </section>

          <section>
            <div className="ld-in">
              <h2>Before you ask.</h2>
              <div className="ld-asked">
                {QUESTIONS.map(([q, a], i) => (
                  <details key={q} open={i === 0}>
                    <summary>{q}</summary>
                    <p>{a}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>

          <section className="ld-end">
            <img src={WIDE[FRAMES - 4]} srcSet={`${WIDE[FRAMES - 4]} 1920w, ${WIDE_4K[FRAMES - 4]} 3840w`} sizes="100vw" alt="" loading="lazy" />
            <div className="ld-in">
              <h2>Get on.</h2>
              <div className="ld-acts">
                <SignUp />
                {!inside && (
                  <a className="pg-ghost" href={href('login')}>
                    Sign in
                  </a>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="ld-foot">
        <span>Rullo. Free indoor rides, right in your browser.</span>
        <a href={inside ? href('home') : href('login')}>{inside ? 'Open Rullo' : 'Sign in'}</a>
        <a href={href('privacy')}>Privacy</a>
      </footer>
    </div>
  )
}
