import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { href } from '../hooks/useRoute'
import { storedUser } from '../lib/session'
import { setPageLight } from '../lib/theme'
import { stepPicture } from './film'
import { Hero } from './Hero'
import { Builder, Film, Hills, Phone, RideChart, StreetMap, ToStrava } from './Tiles'
import './landing.css'

const DEMO = '?demo=1#/ride'

declare global {
  interface Window {
    /** Asks for a page's files, once. From the script in index.html. */
    early?: (page: 'app' | 'ride') => void
  }
}
const ZWIFT_PRICING = 'https://www.zwift.com/pricing'

/** Rullo against Zwift. Zwift's side was read on its pricing page on Dec 28, 2026: read it again before changing a row. */
const VERSUS: { what: string; rullo: string; note?: string; zwift: string }[] = [
  { what: 'Price', rullo: 'Free', zwift: '$19.99 a month plus tax. Zwift Plus is $29.99.' },
  { what: 'First ride', rullo: 'Free account, no card', zwift: '14 days free, with a payment method on file' },
  { what: 'Setup', rullo: 'Open a browser tab', zwift: 'Download the app for Mac, Windows, iOS, Android or Apple TV' },
  { what: 'Roads', rullo: 'Yours', note: 'Load any GPX file and ride it', zwift: '12 virtual worlds' },
  { what: 'Workouts', rullo: '74, plus your own', zwift: 'Over 1,000' },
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

/** Whatever is inside comes up into its place once, the first time it is on screen. */
function Rise({ className = '', children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        setOn(true)
        seen.disconnect()
      },
      { threshold: 0.12 },
    )
    seen.observe(ref.current!)
    return () => seen.disconnect()
  }, [])
  return (
    <div ref={ref} className={`ld-rise ${className}`} data-on={on || undefined}>
      {children}
    </div>
  )
}

/**
 * The landing page: what a new visitor sees, and `#/welcome` for everyone. On Dec 29, 2026 Nate turned down
 * the version that scrolled through a ride and picked "Hold to ride": ordinary scrolling, always by day, every
 * title a thing Rullo does. Its own download, apart from the app. Claims about Rullo and Zwift must stay true;
 * see docs/landing-page.md.
 */
export default function LandingPage() {
  /** A rider this browser knows: the way in is one press, not a form. */
  const inside = storedUser() !== null
  useLayoutEffect(() => {
    setPageLight(true)
    return () => setPageLight(false)
  }, [])
  // The app is fetched once this page is up and its film plays, so signing up opens at once.
  useEffect(() => {
    const t = setTimeout(() => window.early?.('app'), 4000)
    return () => clearTimeout(t)
  }, [])
  const demo = () => {
    window.early?.('app')
    window.early?.('ride')
  }

  return (
    <div className="ld-page">
      <header className="ld-top">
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
        <Hero>
          <SignUp />
          <a className="pg-ghost" href={DEMO} onPointerEnter={demo} onFocus={demo}>
            Take a demo ride
          </a>
        </Hero>
        <div>
          <section>
            <div className="ld-in">
              <h2>What you can do.</h2>
              <div className="ld-tiles">
                <Rise className="ld-wide">
                  <Builder />
                  <h3>Build your own workouts</h3>
                  <p>Drag a block to make it harder or easier. Or pick one of the 74 that are ready to ride.</p>
                </Rise>
                <Rise>
                  <Phone />
                  <h3>Control it from your phone</h3>
                  <p>Scan a code. Tap the top for harder, the bottom for easier.</p>
                </Rise>
                <Rise>
                  <Hills />
                  <h3>Upload your own course</h3>
                  <p>A GPX file becomes a road, and your trainer follows its real hills.</p>
                </Rise>
                <Rise className="ld-wide ld-pic ww-on-picture">
                  <Film name="friend" />
                  <h3>Ride with a friend</h3>
                  <p>Send a link and ride side by side, live.</p>
                </Rise>
                <Rise className="ld-wide ld-pic ww-on-picture">
                  <Film name="ghosts" />
                  <h3>Race your past rides</h3>
                  <p>Your old rides come along on the same road, so you can beat them.</p>
                </Rise>
                <Rise>
                  <ToStrava />
                  <h3>Post to Strava in one press</h3>
                  <p>Connect once. Post a ride when you finish, or let every ride post itself.</p>
                </Rise>
                <Rise className="ld-full">
                  <StreetMap />
                  <h3>Design a route on a real map</h3>
                  <p>Draw a loop on the roads near you, then ride it indoors.</p>
                </Rise>
              </div>
            </div>
          </section>

          <section>
            <div className="ld-in">
              <h2>Read any second of your ride.</h2>
              <p className="ld-lede">Point at the chart to see your watts at that moment. This ride is a sample.</p>
              <div className="ld-data">
                <dl className="ld-totals">
                  <div>
                    <dt>time</dt>
                    <dd>52:00</dd>
                  </div>
                  <div>
                    <dt>avg watts</dt>
                    <dd>214</dd>
                  </div>
                  <div>
                    <dt>miles</dt>
                    <dd>17.6</dd>
                  </div>
                  <div>
                    <dt>kJ</dt>
                    <dd>668</dd>
                  </div>
                </dl>
                <RideChart />
                <dl className="ld-facts">
                  <div>
                    <dt>Everything recorded</dt>
                    <dd>Power, cadence, speed and heart rate</dd>
                  </div>
                  <div>
                    <dt>Time in zone</dt>
                    <dd>Down to the second</dd>
                  </div>
                  <div>
                    <dt>Power bests</dt>
                    <dd>5 seconds to 20 minutes</dd>
                  </div>
                  <div>
                    <dt>Your file</dt>
                    <dd>Download any ride as FIT</dd>
                  </div>
                </dl>
              </div>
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
              <h2>Start in three steps.</h2>
              <ol className="ld-steps ww-on-picture">
                <li>
                  <img src={stepPicture('open')} alt="" loading="lazy" />
                  <h3>Open</h3>
                  <p>Chrome or Edge, on the computer by your trainer.</p>
                </li>
                <li>
                  <img src={stepPicture('connect')} alt="" loading="lazy" />
                  <h3>Connect</h3>
                  <p>Pick your Bluetooth smart trainer. Built on a Wahoo KICKR.</p>
                </li>
                <li>
                  <img src={stepPicture('ride')} alt="" loading="lazy" />
                  <h3>Ride</h3>
                  <p>Choose a course and a workout, or just pedal.</p>
                </li>
              </ol>
            </div>
          </section>

          <section>
            <div className="ld-in ld-questions">
              <h2>Questions.</h2>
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

          <section className="ld-end ww-on-picture">
            <Film name="finish" full />
            <div className="ld-in">
              <h2>
                Start
                <br />
                riding free.
              </h2>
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
