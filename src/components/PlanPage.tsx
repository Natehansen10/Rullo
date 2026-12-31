/**
 * Plan a ride anywhere (`#/plan`). Nate picked "The mountain" on Dec 29, 2026:
 * the real land as stacked layers, tapped to draw a road on real roads, then
 * ridden. docs/plan-a-ride.md has the rules, DESIGN.md the look.
 *
 * The road is saved as a course like an imported one. Nothing reaches the ride
 * until Ride it.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { hillsOf, readAsk, HILLS } from '../lib/map/ask'
import { useDaylight } from '../hooks/useDaylight'
import { ride } from '../hooks/useRide'
import { go, href, type Route } from '../hooks/useRoute'
import { planStore, type Stop } from '../lib/map/draft'
import { metersBetween, type Place } from '../lib/map/geo'
import { readRoad, roadLink, writeRoad } from '../lib/map/link'
import { feet, feetPerMile, miles, toGpx, type PlannedRoad } from '../lib/map/plan'
import { findPlaces, type Found } from '../lib/map/search'
import type { MapName } from '../lib/map/tiles'
import { goBack, previous } from '../lib/nav'
import { rememberNext } from '../lib/session'
import { riderParams } from '../lib/profile'
import { previewRide } from '../lib/ridePreview'
import type { RideSnapshot } from '../lib/ride'
import { prefersLessMotion } from '../lib/rideView'
import { sync } from '../lib/sync'
import type { Held, Planner } from '../world/planner'
import { Say, Sentence } from './PlanWords'

/** Climbs worth a trip, each worked out on the real roads when it is picked. */
const FAMOUS: { name: string; where: string; stops: Stop[] }[] = [
  { name: "Alpe d'Huez", where: 'France. The 21 bends', stops: [{ lat: 45.0553, lon: 6.0303, name: "Le Bourg-d'Oisans" }, { lat: 45.0924, lon: 6.0699, name: "Alpe d'Huez" }] },
  { name: 'Stelvio Pass', where: 'Italy. The north side', stops: [{ lat: 46.6172, lon: 10.5905, name: 'Prato' }, { lat: 46.5287, lon: 10.4533, name: 'Stelvio Pass' }] },
  { name: 'Haleakala', where: 'Hawaii. Sea to summit', stops: [{ lat: 20.8895, lon: -156.474, name: 'Kahului' }, { lat: 20.7137, lon: -156.2506, name: 'Haleakala' }] },
  { name: 'Alpine Loop', where: 'Utah. Around Timpanogos', stops: [{ lat: 40.4325, lon: -111.745 }, { lat: 40.392, lon: -111.583 }, { lat: 40.3145, lon: -111.655 }] },
]
const LOOPS_MI = [10, 20, 30, 50]
/** The dot goes along a new road once, this fast, then waits. */
const DOT_S = 16
const NARROW = 760
/** About how far from its start a loop gets, for each mile of it. */
const REACH = 0.27
const METERS_PER_MILE = 1609.344

const useSmall = () =>
  useSyncExternalStore(
    (fn) => {
      window.addEventListener('resize', fn)
      return () => window.removeEventListener('resize', fn)
    },
    () => window.innerWidth <= NARROW,
  )

const color = (host: Element, name: string) => getComputedStyle(host).getPropertyValue(`--ww-${name}`).trim()
const clock = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`
const steep = (g: number) => (g < 0.03 ? 0 : g < 0.06 ? 1 : g < 0.09 ? 2 : 3)

export default function PlanPage({
  s,
  sent,
  me,
  signedOut,
  onRide,
}: {
  s: RideSnapshot
  /** The code of a road from a friend's link, or null when the page is for planning. */
  sent: string | null
  /** The rider's name for a friend to see, or empty. */
  me: string
  signedOut: boolean
  onRide: () => void
}) {
  const plan = useSyncExternalStore(planStore.subscribe, planStore.get)
  const { draft, area } = plan
  // While the road is pulled, the page shows what it would be.
  const shown = plan.pull?.live ?? draft
  const { road, stops, coffee } = shown
  const pulling = !!plan.pull
  const light = useDaylight()
  const lightRef = useRef(light)
  lightRef.current = light
  const small = useSmall()
  const hostRef = useRef<HTMLDivElement>(null)
  const fitted = useRef(() => {})
  const land = useRef<Planner | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [falling, setFalling] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  /** Opened from choosing a road for a ride: the road goes back there. */
  const [from] = useState(() => (/^#\/(start|workout\/(?!build))/.test(previous() ?? '') ? previous() : null))

  // Where the dot is along the road, 0 to 1, and whether it is still on its way. Moved every frame, so never state.
  const dot = useRef({ f: 0, play: false, held: false, at: 0 })
  const pull = useRef<Place | null>(null)
  const marks = useRef<HTMLDivElement>(null)
  const hand = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLDivElement>(null)
  const ring = useRef<SVGSVGElement>(null)
  const roadRef = useRef(road)
  roadRef.current = road
  const labels = useMemo(() => pickNames(plan.names, area?.center ?? null, area?.halfM ?? 1, stops), [plan.names, area, stops])
  // ---- The ride in words ----
  const [text, setText] = useState('')
  const [found, setFound] = useState<Found[] | null>(null)
  const sayBox = useRef<HTMLTextAreaElement>(null)
  const asked = useMemo(() => readAsk(text), [text])
  // The place being typed, when it is on the land already: nothing is searched for while someone types.
  const typed = useMemo(() => {
    const q = (asked.place ?? asked.from)?.toLowerCase()
    return q && !road ? (plan.names.find((n) => n.name.toLowerCase() === q) ?? null) : null
  }, [asked, plan.names, road])
  const suggested = useMemo(() => {
    const q = asked.place?.toLowerCase() ?? ''
    if (q.length < 2 || road) return []
    const hits = plan.names.filter((n) => n.name.toLowerCase().includes(q)).sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || a.rank - b.rank)
    return hits.filter((n, i) => hits.findIndex((o) => o.name === n.name) === i).slice(0, 4)
  }, [asked, plan.names, road])
  const labelsRef = useRef({ labels, stops, small, typed, coffee })
  labelsRef.current = { labels, stops, small, typed, coffee }
  const startAt = typed ?? (road ? null : (stops[0] ?? null))
  useEffect(() => {
    const l = land.current
    if (!l) return
    const host = hostRef.current
    const h = asked.hills ? HILLS.indexOf(asked.hills) : 0
    l.setReach(startAt, (asked.miles ?? 0) * REACH * METERS_PER_MILE, host ? color(host, `steep-${h}`) : undefined)
  }, [ready, startAt, asked, area])
  const say = async (words = text) => {
    const q = words.trim()
    if (!q) return sayBox.current?.focus()
    setFound(null)
    setNote(null)
    planStore.say(null)
    if (planStore.ask(q, whereIAm)) return
    // Only a name: look it up, and let the rider say which one.
    setNote('Looking')
    try {
      const list = await findPlaces(q)
      setFound(list)
      setNote(list.length ? null : 'Nothing by that name. Try a town.')
    } catch (err) {
      console.error('Search:', err)
      setNote('The search is not answering. Try again in a moment.')
    }
  }
  const pick = (p: Place, name: string) => {
    setText('')
    setFound(null)
    planStore.add({ lat: p.lat, lon: p.lon, name })
  }

  // ---- A road from a friend ----
  const came = useMemo(() => (sent === null ? null : readRoad(sent)), [sent])
  useEffect(() => {
    if (sent !== null && came) void planStore.receive(sent, came)
    else planStore.open()
  }, [sent, came])
  const looking = sent !== null
  useEffect(() => land.current?.setFixed(looking), [ready, looking])

  // ---- The land ----
  useEffect(() => {
    let off = false
    let stop = () => {}
    void import('../world/planner')
      .then(({ createPlanner }) => {
        const host = hostRef.current
        if (off || !host) return
        const follow = () => {
          const l = land.current
          const box = marks.current
          if (!l || !box) return
          const now = performance.now()
          const r = roadRef.current
          const d = dot.current
          if (d.play && r) {
            d.f += Math.min(0.1, (now - d.at) / 1000) / DOT_S
            if (d.f >= 1) {
              d.f = 0
              d.play = false
              l.run(false)
            }
          }
          d.at = now
          const { labels: names, stops: pins, small: narrow, typed: named, coffee: cup } = labelsRef.current
          const at = (p: Place, e?: number) => l.see(l.spot(p, e))
          const put = (el: Element | undefined, [x, y]: readonly [number, number, boolean], o: number) => {
            if (!(el instanceof HTMLElement)) return
            el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
            el.style.opacity = String(o)
          }
          const around = l.ringPath()
          for (const line of ring.current?.children ?? []) line.setAttribute('d', around)
          const kids = box.children
          const seen = pins.map((p) => at(p))
          const up = l.landed()
          const shown: [number, number, number][] = []
          names.forEach((n, i) => {
            const v = l.see(l.spot(n), n.kind === 'peak' ? 0.05 : 0.02)
            const crowded = seen.some((p) => Math.abs(p[0] - v[0]) < 70 && Math.abs(p[1] - v[1]) < 46) || (!narrow && v[0] < window.innerWidth * 0.32 && v[1] > window.innerHeight * 0.4)
            const wide = n.name.length * (n.kind === 'peak' ? 10 : 7) + 12
            // Names keep off each other, the biggest first.
            const show = up && !v[2] && !crowded && !shown.some((p) => Math.abs(p[0] - v[0]) < (p[2] + wide) / 2 && Math.abs(p[1] - v[1]) < 24)
            if (show) shown.push([v[0], v[1], wide])
            put(kids[i], v, show ? 1 : 0)
          })
          seen.forEach((v, i) => put(kids[names.length + i], v, up ? (v[2] ? 0.55 : 1) : 0))
          const put1 = (el: Element | undefined, p: Place | null | undefined) => put(el, p ? at(p) : [0, 0, true], p && up ? 1 : 0)
          put1(kids[names.length + pins.length], named)
          put1(kids[names.length + pins.length + 1], cup)
          const here = hand.current ?? undefined
          if (pull.current) {
            const v = at(pull.current)
            put(here, v, 1)
            if (head.current) head.current.style.opacity = '0'
            const tag = here?.firstElementChild
            if (tag instanceof HTMLElement) {
              const { offsetWidth: w, offsetHeight: h } = tag
              const right = v[0] + 34 + w < window.innerWidth - 12
              // Beside the hand where there is room, else above it, and inside the window.
              const [x, y] = !narrow && right ? [34, -38] : !narrow ? [-34 - w, -38] : [Math.max(12, Math.min(window.innerWidth - w - 12, v[0] - w / 2)) - v[0], -h - 40]
              tag.style.transform = `translate(${x.toFixed(1)}px,${y}px)`
            }
          }
          else if (r) {
            const k = Math.min(r.points.length - 1, Math.round(d.f * (r.points.length - 1)))
            const v = at(r.points[k], r.e[k])
            const out = d.play || d.held
            put(here, v, up && out ? (v[2] ? 0.5 : 1) : 0)
            if (head.current) {
              head.current.style.opacity = out ? '1' : '0'
              head.current.style.left = `${d.f * 100}%`
              const tag = head.current.firstElementChild as HTMLElement
              tag.style.translate = `${-Math.min(100, Math.max(0, (d.f - 0.04) * 108.7))}% 0`
              const g = Math.round(r.grade[k] * 100)
              tag.textContent = `${miles((k / (r.points.length - 1)) * r.course.lengthM).toFixed(1)} mi · ${Math.round(feet(r.e[k])).toLocaleString()} ft · ${g === 0 ? 0 : g}%`
            }
          } else put(here, [0, 0, true], 0)
        }
        const l = createPlanner(
          host,
          { steep: [0, 1, 2, 3].map((i) => color(host, `steep-${i}`)), dark: color(host, 'veil'), calm: prefersLessMotion(), day: lightRef.current === 'day' },
          {
            frame: follow,
            tap: (p) => planStore.add(p),
            drag: (held: Held, p, done) => {
              const ok = Number.isFinite(p.lat)
              pull.current = done || !ok ? null : p
              if (done) planStore.drop(held, ok ? p : null)
              else if (ok) planStore.pull(held, p)
              follow()
            },
            beyond: (way, at) => planStore.resize(way, at),
          },
        )
        const fit = () => {
          const { clientWidth: w, clientHeight: h } = host
          if (w && h) l.fit(w, h, w > NARROW ? w * 0.12 : 0, w > NARROW ? (planStore.get().draft.road ? -h * 0.13 : -h * 0.05) : planStore.get().draft.road ? -h * 0.2 : -h * 0.13)
        }
        fitted.current = fit
        const watch = new ResizeObserver(fit)
        watch.observe(host)
        fit()
        land.current = l
        stop = () => {
          watch.disconnect()
          land.current = null
          l.dispose()
        }
        setReady(true)
      })
      .catch((err) => {
        console.error('The land could not be drawn:', err)
        if (!off) setFailed(true)
      })
    return () => {
      off = true
      stop()
    }
  }, [])
  useEffect(() => land.current?.day(light === 'day'), [ready, light])
  useEffect(() => {
    if (!ready || !area) return
    land.current?.setArea(area)
    land.current?.setStops(planStore.get().draft.stops)
    if (planStore.get().draft.road) land.current?.frameRoad()
    else land.current?.whole()
  }, [ready, area])
  useEffect(() => {
    const l = land.current
    if (!l) return
    l.setStops(stops)
    const still = !!shown.pulled || !!planStore.get().pull
    l.setRoad(road, !still)
    // The numbers and the profile take the foot of the page, so the land moves up.
    fitted.current()
    if (road && still) {
      // Pulled by hand: the land and the eye stay where they are.
      dot.current = { f: 0, play: false, held: false, at: 0 }
      l.run(false)
    } else if (road) {
      l.frameRoad()
      dot.current = { f: 0, play: !prefersLessMotion(), held: false, at: performance.now() }
      l.run(true)
    }
    setNote(null)
    // The stops of a new road come with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, road, stops])

  // ---- Leaving with a road ----
  const [saving, setSaving] = useState(false)
  const save = async (): Promise<string | null> => {
    if (!road || !draft.name) return null
    const had = planStore.saved.get(road)
    if (had && s.courses.some((c) => c.id === had)) {
      await ride.stageCourse(had)
      return had
    }
    setSaving(true)
    const id = await ride.addPlannedCourse(toGpx(draft.name, road.points, road.e))
    setSaving(false)
    if (!id) {
      planStore.say(ride.getSnapshot().notice ?? 'The road could not be saved.')
      return null
    }
    planStore.saved.set(road, id)
    sync.request()
    return id
  }
  const take = async () => {
    if (!(await save())) return
    if (from) return goBack(from)
    const l = land.current
    if (!l) return onRide()
    setFalling(true)
    l.fall(onRide)
  }
  /** Off to the login page, and back to this road after. */
  const wayIn = (to: Extract<Route, 'login' | 'signup'>) => {
    rememberNext(window.location.hash)
    go(to)
  }
  /** The whole road as a link: to an app on a phone, else to the clipboard. */
  const send = async () => {
    if (!road || !draft.name) return
    const url = roadLink(writeRoad({ name: draft.name, by: me, home: draft.home, coffee: draft.coffee ?? null, stops: draft.stops, line: road.points }))
    planStore.say(null)
    if (matchMedia('(pointer: coarse)').matches && navigator.share) {
      try {
        await navigator.share({ url })
        return
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setNote(`Link copied${me ? `, from ${me}` : ''}. It shows the whole road, where it starts too.`)
    } catch {
      window.prompt('Copy this link', url)
    }
  }
  const keepFile = () => {
    if (!road || !draft.name) return
    const url = URL.createObjectURL(new Blob([toGpx(draft.name, road.points, road.e)], { type: 'application/gpx+xml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${draft.name.replace(/[^\p{L}\p{N} _-]/gu, '')}.gpx`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const closed = stops.length > 2 && metersBetween(stops[0], stops[stops.length - 1]) < 50
  const startOver = () => {
    setText('')
    setFound(null)
    setNote(null)
    planStore.clear()
  }
  /** Two rides to say, from the towns on the land right now. */
  const tries = useMemo(() => {
    const towns = [...new Set(plan.names.filter((n) => n.kind === 'town').sort((a, b) => a.rank - b.rank).map((n) => n.name))]
    return towns.length ? [`Flat 20 miles from ${towns[0]}`, `Hilly 30 miles from ${towns[1] ?? towns[0]} with coffee`] : []
  }, [plan.names])
  const busy = plan.busy || saving || pulling
  const says = plan.message ?? note
  const stepKey = looking ? 'sent' : road ? 'road' : stops.length ? 'to' : 'from'

  return (
    <main className="pl-app" data-light={light} data-falling={falling || undefined} data-road={road ? '' : undefined}>
      <div ref={hostRef} className="pl-land" role="img" aria-label="The land, with its roads. Tap a road to plan a ride, or use the search." />
      <svg ref={ring} className="pl-marks pl-ring" style={{ '--c': `var(--ww-steep-${asked.hills ? HILLS.indexOf(asked.hills) : 0})` } as React.CSSProperties} aria-hidden>
        <path />
        <path />
      </svg>
      <div ref={marks} className="pl-marks" aria-hidden>
        {labels.map((n) => (
          <div key={`${n.name}${n.lat}`} className="pl-place" data-peak={n.kind === 'peak' || undefined}>
            <span>{n.name}</span>
          </div>
        ))}
        {stops.map((_, i) => (
          <div key={i} className="pl-pin">
            {i === 0 ? <b>Start</b> : i === stops.length - 1 && !closed && !draft.home && road ? <b>Finish</b> : null}
          </div>
        ))}
        <div className="pl-pin">{typed && <b>{typed.name}</b>}</div>
        <div className="pl-pin pl-cup">{coffee && <b>{coffee.name ?? 'Coffee'}</b>}</div>
      </div>
      <div className="pl-veil" aria-hidden />
      <div className="pl-marks pl-top-mark" aria-hidden>
        <div ref={hand} className="pl-dot">
          {pulling && <Hand was={draft.road} now={plan.pull?.live?.road ?? null} stuck={!!plan.pull?.stuck} />}
        </div>
      </div>

      <header className="pl-top">
        <a href={href('home')} className="flex items-center no-underline">
          <span className="ww-wordmark" role="img" aria-label="Rullo" />
        </a>
        {!looking && (road || stops.length > 0) && <Search names={plan.names} near={area?.center ?? null} onPick={(p) => planStore.add(p)} />}
        {signedOut ? (
          <button type="button" className="pg-ghost st-small pl-leave" onClick={() => wayIn('login')}>
            Log in
          </button>
        ) : (
          <button type="button" className="pg-ghost st-small pl-leave" onClick={() => goBack(from ?? href('home'))}>
            Leave
          </button>
        )}
      </header>

      <section className="pl-panel" key={stepKey} aria-live="polite">
        {failed && <p className="pl-note">This browser cannot draw the land. The search still plans a road.</p>}
        {looking ? (
          <Sent came={came} road={came && !plan.busy ? road : null}>
            {came ? (
              <div className="pl-row">
                {(s.canChooseCourse || signedOut) && (
                  <button type="button" className="pg-cta" disabled={busy || !road} onClick={() => (signedOut ? wayIn('signup') : void take())}>
                    Ride it
                  </button>
                )}
                <button type="button" className="pg-ghost" disabled={busy || !road} onClick={() => (signedOut ? wayIn('signup') : go('plan'))}>
                  Change it
                </button>
              </div>
            ) : (
              <div className="pl-row">
                <button type="button" className="pg-cta" onClick={() => (signedOut ? go('welcome') : go('plan'))}>
                  {signedOut ? 'See Rullo' : 'Plan your own'}
                </button>
              </div>
            )}
            {signedOut && came && <p className="pl-small">Rullo is free. You need an account to ride it, and this road opens again once you are in.</p>}
          </Sent>
        ) : road && draft.name ? (
          <>
            <Title key={draft.name} name={draft.name} />
            <Sentence draft={shown} busy={busy} />
            <div className="pl-row" aria-busy={busy}>
              <button type="button" className="pg-ghost st-small" onClick={() => planStore.undo()}>
                Undo
              </button>
              {draft.loop && (
                <button type="button" className="pg-ghost st-small" onClick={() => draft.loop && planStore.loop(draft.loop.miles)}>
                  Another one
                </button>
              )}
              {!coffee && (
                <button type="button" className="pg-ghost st-small" onClick={() => planStore.reshape({ coffee: true })}>
                  Add coffee
                </button>
              )}
              <button type="button" className="pg-ghost st-small" onClick={() => planStore.flip()}>
                Turn around
              </button>
              <button type="button" className="pg-ghost st-small" onClick={startOver}>
                Start over
              </button>
            </div>
            <div className="pl-row">
              {s.canChooseCourse && (
                <button type="button" className="pg-cta" disabled={busy} onClick={() => void take()}>
                  {from ? 'Use this road' : 'Ride it'}
                </button>
              )}
              <button type="button" className="pg-ghost" disabled={busy} onClick={() => void save().then((id) => id && setNote('Saved with your courses.'))}>
                Save
              </button>
              <button type="button" className="pg-ghost" disabled={busy} onClick={() => void send()}>
                Send it
              </button>
              <button type="button" className="st-link pl-gpx" onClick={keepFile}>
                GPX file
              </button>
            </div>
          </>
        ) : (
          <>
            <Say
              box={sayBox}
              text={text}
              hint={stops.length ? 'Now, how far?' : 'Say your ride.'}
              onText={(t) => {
                setText(t)
                setFound(null)
                setNote(null)
              }}
              onSay={() => void say()}
            />
            <p>{stops.length ? 'Say how far and how hilly, or tap where it ends. Or take a loop, in miles:' : 'How far, how hilly, and from where. Or tap a road.'}</p>
            {stops.length > 0 && (
              <div className="pl-row">
                {LOOPS_MI.map((mi) => (
                  <button key={mi} type="button" className="pg-ghost st-small" disabled={busy} aria-label={`A loop of ${mi} miles`} onClick={() => planStore.loop(mi)}>
                    {mi}
                  </button>
                ))}
              </div>
            )}
            {found?.length || suggested.length ? (
              <div className="pl-list">
                {found
                  ? found.slice(0, 5).map((f) => (
                      <button key={`${f.lat}${f.lon}`} type="button" onClick={() => pick(f, f.name)}>
                        <b>{f.name}</b>
                        <i>{f.where}</i>
                      </button>
                    ))
                  : suggested.map((n) => (
                      <button key={`${n.name}${n.lat}`} type="button" onClick={() => pick(n, n.name)}>
                        <b>{n.name}</b>
                        <i>Start here</i>
                      </button>
                    ))}
              </div>
            ) : (
              !text &&
              !stops.length && (
                <div className="pl-list">
                  {tries.map((t) => (
                    <button
                      key={t}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setText(t)
                        void say(t)
                      }}
                    >
                      <b>{t}</b>
                    </button>
                  ))}
                  {FAMOUS.map((r) => (
                    <button key={r.name} type="button" disabled={busy} onClick={() => planStore.take(r.stops, r.name)}>
                      <b>{r.name}</b>
                      <i>{r.where}</i>
                    </button>
                  ))}
                </div>
              )
            )}
            <div className="pl-row">
              <button type="button" className="pg-cta" disabled={busy} onClick={() => void say()}>
                Find it
              </button>
              {stops.length ? (
                <button type="button" className="pg-ghost st-small" onClick={startOver}>
                  Start over
                </button>
              ) : (
                <Here onPlace={(p) => planStore.add(p)} onSay={(m) => planStore.say(m)} />
              )}
            </div>
          </>
        )}
        {(says || busy || plan.loading !== null) && (
          <p className="pl-note" role="status">
            {says ?? (pulling && !plan.busy && plan.pull?.live ? 'Let go to keep this road' : plan.busy || pulling ? 'Finding the road' : saving ? 'Saving' : `Bringing the land ${Math.round((plan.loading ?? 0) * 100)}%`)}
          </p>
        )}
      </section>

      {road && <Numbers road={road} s={s} />}
      <div className="pl-zoom">
        <button type="button" aria-label="Closer" onClick={() => land.current?.zoomBy(0.7)}>
          +
        </button>
        <button type="button" aria-label="Further away" onClick={() => land.current?.zoomBy(1.43)}>
          −
        </button>
      </div>
      {road && (
        <Foot
          road={road}
          was={plan.pull?.live ? draft.road : null}
          still={pulling || !!shown.pulled}
          headRef={head}
          onHold={(f) => {
            const d = dot.current
            d.play = false
            d.held = f !== null
            if (f !== null) d.f = f
            land.current?.draw()
          }}
        />
      )}
      <Credits />
    </main>
  )
}

/** The names worth showing: the highest peaks and the biggest towns, never on top of each other. */
function pickNames(names: MapName[], c: Place | null, halfM: number, stops: Stop[]): MapName[] {
  if (!c) return []
  const inside = names.filter((n) => metersBetween(c, n) < halfM * 0.9)
  const out: MapName[] = []
  const take = (list: MapName[], most: number) => {
    let n = 0
    for (const x of list) {
      if (n >= most) break
      if (out.some((o) => o.name === x.name || metersBetween(o, x) < halfM * 0.2) || stops.some((q) => q.name === x.name)) continue
      out.push(x)
      n++
    }
  }
  take(inside.filter((n) => n.kind === 'peak').sort((a, b) => a.rank - b.rank), 3)
  take(inside.filter((n) => n.kind === 'town').sort((a, b) => a.rank - b.rank), 8)
  return out
}

/** A road a friend sent: who from, and what it is. */
function Sent({ came, road, children }: { came: ReturnType<typeof readRoad>; road: PlannedRoad | null; children: ReactNode }) {
  if (!came)
    return (
      <>
        <h1>This link was cut short.</h1>
        <p>Part of the road is missing. Ask your friend to send the whole link again.</p>
        {children}
      </>
    )
  const { stops, home } = came
  const a = planStore.nameAt(stops[0])
  const b = planStore.nameAt(stops[stops.length - 1])
  const loop = home === 'other' || metersBetween(stops[0], stops[stops.length - 1]) < 50
  const where = !a ? '' : loop || !b || a === b ? ` from ${a}` : ` from ${a} to ${b}${home ? ' and back' : ''}`
  const cup = came.coffee ? ' with coffee' : ''
  const long = road && Math.round(miles(road.course.lengthM))
  return (
    <>
      {came.name && <div className="pl-title">{came.name}</div>}
      <h1>{came.by ? `${came.by} sent you a road.` : 'A road for you.'}</h1>
      <p>{road ? (loop ? `A ${hillsOf(feetPerMile(road))} ${long} mile loop${where}${cup}.` : `${long} ${hillsOf(feetPerMile(road))} miles${where}${cup}.`) : 'Bringing the road'}</p>
      {children}
    </>
  )
}

/** The road's name. Click it to write another. */
function Title({ name }: { name: string }) {
  const [text, setText] = useState(name)
  return (
    <div className="pl-title">
      <span aria-hidden>{text || ' '}</span>
      <textarea
        aria-label="Name of this road"
        value={text}
        maxLength={80}
        rows={1}
        spellCheck={false}
        onChange={(e) => setText(e.target.value.replace(/\n/g, ''))}
        onBlur={() => (text.trim() ? planStore.rename(text) : setText(name))}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
      />
    </div>
  )
}

/** Where the rider is, asked of the browser and used once. */
const whereIAm = () =>
  new Promise<Place>((done, fail) => {
    if (!('geolocation' in navigator)) return fail(new Error('No location here.'))
    navigator.geolocation.getCurrentPosition(({ coords }) => done({ lat: coords.latitude, lon: coords.longitude }), fail, { maximumAge: 600_000, timeout: 12_000 })
  })

function Here({ onPlace, onSay }: { onPlace: (p: Stop) => void; onSay: (m: string) => void }) {
  const [asking, setAsking] = useState(false)
  if (!('geolocation' in navigator)) return null
  return (
    <button
      type="button"
      className="pg-ghost st-small"
      disabled={asking}
      onClick={() => {
        setAsking(true)
        whereIAm()
          .then(onPlace, () => onSay('Your browser did not share where you are. Name your town instead.'))
          .finally(() => setAsking(false))
      }}
    >
      {asking ? 'Finding you' : 'Start where I am'}
    </button>
  )
}

function Search({ names, near, onPick }: { names: MapName[]; near: Place | null; onPick: (p: Stop) => void }) {
  const small = useSmall()
  const [text, setText] = useState('')
  const [found, setFound] = useState<Found[] | null>(null)
  const [says, setSays] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const job = useRef<AbortController | null>(null)
  const box = useRef<HTMLFormElement>(null)
  const q = text.trim().toLowerCase()
  const here = useMemo(
    () =>
      q.length < 2
        ? []
        : names
            .filter((n) => n.name.toLowerCase().includes(q))
            .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || a.rank - b.rank)
            .filter((n, i, all) => all.findIndex((o) => o.name === n.name) === i)
            .slice(0, 4),
    [names, q],
  )
  const pick = (p: Place, name: string) => {
    setText('')
    setFound(null)
    setSays(null)
    setOpen(false)
    ;(document.activeElement as HTMLElement | null)?.blur()
    onPick({ lat: p.lat, lon: p.lon, name })
  }
  const search = async (e: FormEvent) => {
    e.preventDefault()
    if (!q) return
    job.current?.abort()
    // A few words about the ride change it. Only a name is a place to add.
    if (planStore.ask(text, whereIAm)) {
      setText('')
      setOpen(false)
      return
    }
    const mine = (job.current = new AbortController())
    setSays('Looking')
    setFound(null)
    setOpen(true)
    try {
      const list = await findPlaces(text, mine.signal)
      if (mine !== job.current) return
      setFound(list)
      setSays(list.length ? null : 'Nothing by that name. Try a town.')
    } catch (err) {
      if (mine !== job.current) return
      console.error('Search:', err)
      setSays('The search is not answering. Try again in a moment.')
    }
  }
  return (
    <form
      ref={box}
      className="pl-find"
      role="search"
      onSubmit={(e) => void search(e)}
      onFocus={() => setOpen(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') setOpen(false)
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        const all = [...(box.current?.querySelectorAll<HTMLElement>('input, .pl-hits button') ?? [])]
        const to = all[all.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]
        e.preventDefault()
        to?.focus()
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4.5 4.5" />
      </svg>
      <input
        value={text}
        autoComplete="off"
        placeholder={small ? 'Add a place' : 'Add a place, or say "flatter"'}
        aria-label="Add a place, or change the ride in words"
        enterKeyHint="search"
        onChange={(e) => {
          setText(e.target.value)
          setFound(null)
          setSays(null)
          setOpen(true)
        }}
      />
      {open && q && (
        <div className="pl-hits">
          {!found &&
            here.map((n) => (
              <button key={`${n.name}${n.lat}`} type="button" onClick={() => pick(n, n.name)}>
                <b>{n.name}</b>
                <i>{near ? `${miles(metersBetween(near, n)).toFixed(0)} mi away` : ''}</i>
              </button>
            ))}
          {found?.map((f) => (
            <button key={`${f.lat}${f.lon}`} type="button" onClick={() => pick(f, f.name)}>
              <b>{f.name}</b>
              <i>{f.where}</i>
            </button>
          ))}
          {says ? <p>{says}</p> : !found && <p>Press Enter to search the whole world.</p>}
        </div>
      )}
    </form>
  )
}

function Numbers({ road, s }: { road: PlannedRoad; s: RideSnapshot }) {
  const { course, climb } = road
  const seconds = useMemo(() => previewRide({ course, intervals: null, startMi: 0, effortPct: 100, ftpW: s.profile.ftpW, rider: riderParams(s.profile) }).seconds, [course, s.profile])
  // The ride's own miles: the course cuts the hairpins a little closer than the map does.
  const step = course.lengthM / (road.points.length - 1)
  const long = climb ? (climb.to - climb.from) * step : 0
  return (
    <aside className="pl-side">
      <div>
        <span>
          <b>{miles(course.lengthM).toFixed(1)}</b>miles
        </span>
        <span>
          <b>{Math.round(feet(course.ascentM)).toLocaleString()}</b>feet up
        </span>
        <span>
          <b>{clock(seconds)}</b>at an easy pace
        </span>
      </div>
      <p>
        {climb
          ? `The big one: ${miles(long).toFixed(1)} miles at ${((climb.upM / long) * 100).toFixed(1)}%${climb.from * step > 800 ? `, from mile ${miles(climb.from * step).toFixed(1)}` : ', right from the start'}.`
          : 'Hardly a hill on it.'}
      </p>
      <div className="pl-key">
        {['Flat or down', '3%', '6%', '9% and up'].map((t, i) => (
          <span key={t} style={{ '--c': `var(--ww-steep-${i})` } as React.CSSProperties}>
            {t}
          </span>
        ))}
      </div>
    </aside>
  )
}

/** Beside the hand that pulls the road: what the ride comes to, and how much that changes it. */
function Hand({ was, now, stuck }: { was: PlannedRoad | null; now: PlannedRoad | null; stuck: boolean }) {
  if (!was) return null
  const { lengthM, ascentM } = (now ?? was).course
  const far = Number((miles(lengthM) - miles(was.course.lengthM)).toFixed(1))
  const up = Math.round(feet(ascentM) - feet(was.course.ascentM))
  const by = (n: number, unit: string) => `${Math.abs(n).toLocaleString()} ${unit} ${n < 0 ? 'less' : 'more'}`
  return (
    <p className="pl-hand">
      <b>
        {miles(lengthM).toFixed(1)} miles, {Math.round(feet(ascentM)).toLocaleString()} ft
      </b>
      {stuck ? 'No road to there' : now ? (!far && !up ? 'The same road' : Math.sign(far) === Math.sign(up) ? `${Math.abs(far)} miles and ${by(up, 'ft')}` : `${by(far, 'miles')}, ${by(up, 'ft')}`) : 'Pull the road'}
    </p>
  )
}

/** The road from the side, in the colors of its hills. Point along it to move the dot on the land. `was`: the road before it was pulled, dotted. */
function Foot({ road, was, still, headRef, onHold }: { road: PlannedRoad; was: PlannedRoad | null; still: boolean; headRef: React.RefObject<HTMLDivElement>; onHold: (f: number | null) => void }) {
  const { parts, old } = useMemo(() => {
    let lo = Infinity
    let hi = -Infinity
    for (const v of [road.e, was?.e ?? []]) {
      for (const h of v) {
        lo = Math.min(lo, h)
        hi = Math.max(hi, h)
      }
    }
    hi = Math.max(hi, lo + 90)
    const shape = ({ e, grade }: PlannedRoad) => {
      const n = Math.min(e.length, 500)
      return Array.from({ length: n }, (_, i) => {
        const k = Math.round((i / (n - 1)) * (e.length - 1))
        return { x: ((i / (n - 1)) * 1000).toFixed(1), y: (92 - ((e[k] - lo) / (hi - lo)) * 84).toFixed(1), c: steep(grade[k]) }
      })
    }
    const pts = shape(road)
    const n = pts.length
    const out: { c: number; line: string; fill: string }[] = []
    for (let i = 0; i < n - 1; ) {
      let j = i + 1
      while (j < n - 1 && pts[j].c === pts[i].c) j++
      const line = pts.slice(i, j + 1).map((p) => `${p.x} ${p.y}`).join('L')
      out.push({ c: pts[i].c, line: `M${line}`, fill: `M${pts[i].x} 100L${line}L${pts[j].x} 100Z` })
      i = j
    }
    return { parts: out, old: was && `M${shape(was).map((p) => `${p.x} ${p.y}`).join('L')}` }
  }, [road, was])
  const hold = (e: ReactPointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect()
    onHold(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)))
  }
  return (
    <div className="pl-foot" onPointerMove={hold} onPointerDown={hold} onPointerLeave={() => onHold(null)}>
      <svg key={still ? 'still' : parts.length + parts[0]?.line} data-still={still || undefined} viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden>
        {parts.map((p, i) => (
          <path key={i} d={p.fill} fill={`var(--ww-steep-${p.c})`} opacity=".34" />
        ))}
        {parts.map((p, i) => (
          <path key={`l${i}`} d={p.line} fill="none" stroke={`var(--ww-steep-${p.c})`} strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        ))}
        {old && <path className="pl-old" d={old} />}
      </svg>
      <input type="range" min={0} max={1000} defaultValue={0} aria-label="Place along the road" onChange={(e) => onHold(Number(e.target.value) / 1000)} onBlur={() => onHold(null)} />
      <div ref={headRef} className="pl-head" aria-hidden>
        <span />
      </div>
    </div>
  )
}

const Out = ({ to, children }: { to: string; children: string }) => (
  <a href={to} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
)

/** Who made the map. Its owners ask for this to be on the page. */
function Credits() {
  return (
    <details className="pl-credits">
      <summary>© OpenStreetMap contributors</summary>
      <div>
        <p>
          Roads and places: <Out to="https://openfreemap.org">OpenFreeMap</Out> <Out to="https://openmaptiles.org">© OpenMapTiles</Out> data from{' '}
          <Out to="https://www.openstreetmap.org/copyright">OpenStreetMap</Out>. Something wrong on it? <Out to="https://www.openstreetmap.org/fixthemap">Fix the map</Out>.
        </p>
        <p>
          Routes: Valhalla, run by <Out to="https://www.fossgis.de">FOSSGIS</Out>. Search: <Out to="https://nominatim.org">Nominatim</Out>.
        </p>
        <p>
          Heights: Terrain Tiles by Mapzen on AWS. {HEIGHT_CREDITS}
        </p>
      </div>
    </details>
  )
}

const HEIGHT_CREDITS =
  'ArcticDEM terrain data: DEMs created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691 and 1542736. Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017. Austria terrain data © offene Daten Österreichs, Digitales Geländemodell (DGM) Österreich. Canada terrain data contains information licensed under the Open Government Licence, Canada. Europe terrain data produced using Copernicus data and information funded by the European Union, EU-DEM layers. Global ETOPO1 terrain data: U.S. National Oceanic and Atmospheric Administration. Mexico terrain data source: INEGI, Continental relief, 2016. New Zealand terrain data © 2011 Crown copyright, Land Information New Zealand and the New Zealand Government (all rights reserved). Norway terrain data © Kartverket. United Kingdom terrain data © Environment Agency copyright and/or database right 2015, all rights reserved. United States 3DEP (formerly NED), GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.'
