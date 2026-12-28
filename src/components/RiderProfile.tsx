/**
 * The first page of the Profile tab: the rider, on the road, in the jersey
 * they picked. Then the road so far, the month, their best efforts, the last
 * rides, and the way to every setting. Edit profile opens a panel beside the
 * rider, who changes clothes as they choose. Built from saved rides only.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PROFILE_SECTIONS, profileHref, summaryHref, type ProfileSection } from '../hooks/useRoute'
import { useAccount, useSync } from '../hooks/useAccount'
import { useDaylight } from '../hooks/useDaylight'
import { useRiderLook } from '../hooks/useRiderLook'
import { useToday } from '../hooks/useToday'
import { BACKUP_NUDGE_RIDES, ridesSinceBackup } from '../lib/backup'
import { coversFor } from '../lib/covers'
import { BEST_WINDOWS_S, bestHolders, loadHistory, peekHistory, totalsOf, type BestWindow, type RideSummary } from '../lib/history'
import { milestones, weeksInARow, type Milestone, type MilestoneKind } from '../lib/milestones'
import { hasSavedProfile, type Profile } from '../lib/profile'
import type { WorkoutOption } from '../lib/ride'
import { feet, miles } from '../lib/rideFormat'
import { MAX_RIDER_NAME_CHARS } from '../lib/rider'
import { MAX_ABOUT_CHARS, MAX_PLACE_CHARS, riderUrl, roadUrl, saveLook, type Outfit, type RiderLook } from '../lib/riderLook'
import type { Daylight } from '../lib/daylight'
import { dayKey } from '../lib/training'
import { kj, RideCard } from './RideCard'
import { BikePicker, JerseyPicker, PicturePicker, RiderFace } from './RiderPickers'

const EMPTY = '--'

export const SECTION_LABEL: Record<ProfileSection, string> = {
  overview: 'Profile',
  numbers: 'Your numbers',
  account: 'Account',
  riders: 'Riders',
  files: 'Your files',
  data: 'Data and connections',
}

interface RiderProfileProps {
  /** Null until the first visit has made a rider. */
  rider: { name: string; createdAt: number } | null
  riderCount: number
  fileCount: number
  profile: Profile
  workouts: WorkoutOption[]
  /** Read the ride list again when this changes (a ride started or ended). */
  ridePhase: string
  /** The name is locked during a ride. */
  editable: boolean
  /** Returns false when the name is empty or another rider has it. */
  onRename: (name: string) => boolean
  /** The look was saved: the account sync should hear of it. */
  onSaved: () => void
  /** To the list of every ride. */
  onAllRides: () => void
}

interface Draft {
  look: RiderLook
  photo: string | null
  name: string
}

export function RiderProfile(p: RiderProfileProps) {
  const light = useDaylight()
  const today = useToday()
  const signedIn = !!useAccount().user
  const { version: synced } = useSync()
  const [now] = useState(() => Date.now())
  /** Null until read. An empty list from last time is not trusted: rides may have come since. */
  const [rides, setRides] = useState<RideSummary[] | null>(() => (peekHistory()?.length ? peekHistory() : null))
  useEffect(() => {
    let live = true
    loadHistory()
      .then((all) => live && setRides(all))
      .catch((err) => console.error('Could not read ride history:', err))
    return () => {
      live = false
    }
  }, [p.ridePhase, synced])

  const saved = useRiderLook()
  /** What the editor holds. Null: closed. */
  const [draft, setDraft] = useState<Draft | null>(null)
  const name = p.rider?.name ?? 'Rider'
  const shown = draft ?? { ...saved, name }
  const editRef = useRef<HTMLButtonElement>(null)
  const edit = () => {
    setDraft({ ...saved, name })
    window.scrollTo({ top: 0 })
  }
  const close = () => {
    setDraft(null)
    // The button is back once this has drawn.
    setTimeout(() => editRef.current?.focus({ preventScroll: true }))
  }

  const totals = useMemo(() => (rides ? totalsOf(rides) : null), [rides])
  const weeks = useMemo(() => (rides ? weeksInARow(rides, today) : null), [rides, today])
  const covers = useMemo(() => coversFor(p.workouts), [p.workouts])
  const unsaved = useMemo(() => (rides ? ridesSinceBackup(rides) : 0), [rides])
  const since = p.rider ? Math.min(p.rider.createdAt, ...(rides ?? []).map((r) => r.startedAt)) : null
  const sinceText = since ? `riding since ${new Date(since).toLocaleDateString([], { month: 'long', year: 'numeric' })}` : ''
  const line = [shown.look.place, sinceText].filter(Boolean).join(', ')
  const own = hasSavedProfile()

  const facts: Record<ProfileSection, string> = {
    overview: '',
    numbers: own ? `${p.profile.riderLb} lb, FTP ${p.profile.ftpW} W` : 'Add your weight and FTP',
    account: signedIn ? 'Signed in' : 'Not signed in',
    riders: `${p.riderCount} on this computer`,
    files: p.fileCount ? `${p.fileCount} of your own` : 'Courses and workouts',
    data: !signedIn && unsaved >= BACKUP_NUDGE_RIDES ? `${unsaved} rides not backed up` : 'Strava, backup',
  }

  return (
    <div className="pg-page pg-me" data-editing={draft ? true : undefined}>
      <section className="pg-me-hero" aria-label="Your profile">
        <RiderOnRoad outfit={shown.look} light={light} />
        <div className="pg-me-veil" data-light={light} aria-hidden />
        {draft ? (
          <Editor
            draft={draft}
            onDraft={(change) => setDraft((d) => d && change(d))}
            nameLocked={!p.editable}
            onCancel={close}
            onSave={() => {
              if (draft.name.trim() !== name && !p.onRename(draft.name)) return 'That name is empty or taken by another rider here.'
              // A photo that is not used is not kept.
              if (!saveLook(draft.look, draft.look.pic === 'photo' ? draft.photo : null)) return 'This browser would not save it. Its storage may be full.'
              p.onSaved()
              close()
              return null
            }}
          />
        ) : (
          <div className="pg-me-copy">
            <span className="pg-eyebrow">{line && line[0].toUpperCase() + line.slice(1)}</span>
            <h1 data-long={name.length > 9 || undefined}>{name}</h1>
            {shown.look.about && <p>{shown.look.about}</p>}
            <div className="pg-actions">
              <button ref={editRef} type="button" className="pg-cta" onClick={edit}>
                Edit profile
              </button>
              <button type="button" className="pg-ghost" onClick={() => document.getElementById('settings')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>
                Settings
              </button>
            </div>
          </div>
        )}
        <div className="pg-strip" aria-hidden={draft ? true : undefined}>
          <span>
            <b>{totals ? totals.rides : EMPTY}</b>
            {totals?.rides === 1 ? 'ride' : 'rides'}
          </span>
          <span>
            <b>{totals ? (totals.movingMs / 3600000).toFixed(totals.movingMs < 36e7 ? 1 : 0) : EMPTY}</b>hours
          </span>
          <span>
            <b>{totals ? miles(totals.distanceM, 0) : EMPTY}</b>miles
          </span>
          <span>
            <b>{totals ? feet(totals.ascentM) : EMPTY}</b>feet climbed
          </span>
          <span>
            <b>{own ? p.profile.ftpW : EMPTY}</b>FTP watts
          </span>
          <span>
            <b>{weeks ?? EMPTY}</b>
            {weeks === 1 ? 'week' : 'weeks'} in a row
          </span>
        </div>
      </section>

      <div className="pg-body">
        <RoadSoFar rides={rides} now={today} look={shown.look} photo={shown.photo} />
        <div className="pg-me-two">
          <Month rides={rides} today={today} weeks={weeks} />
          <Bests rides={rides} now={now} />
        </div>
        {rides && rides.length > 0 && (
          <section aria-label="Last rides">
            <div className="pg-shelf-head">
              <h2>Last rides</h2>
              <button type="button" className="pg-more" aria-label="See all rides" onClick={p.onAllRides}>
                See all
              </button>
            </div>
            <div className="pg-me-rides">
              {rides.slice(0, 3).map((r) => (
                <RideCard key={r.id} r={r} workouts={p.workouts} covers={covers} now={now} />
              ))}
            </div>
          </section>
        )}
        <section id="settings" aria-label="Settings">
          <div className="pg-shelf-head">
            <h2>Settings</h2>
          </div>
          <div className="pg-me-set">
            {PROFILE_SECTIONS.filter((x) => x !== 'overview').map((x) => (
              <a key={x} href={profileHref(x)}>
                <b>{SECTION_LABEL[x]}</b>
                <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M9 5l7 7-7 7" />
                </svg>
                <span>{facts[x]}</span>
              </a>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

/** Wide and tall pictures of the same place. The road is one picture; the rider is laid over it, so a new jersey is a small download. */
function RiderOnRoad({ outfit, light }: { outfit: Outfit; light: Daylight }) {
  const url = riderUrl(outfit, light)
  /** The riders on screen, oldest first: the last one fades in over the one before it. */
  const [worn, setWorn] = useState<{ url: string; outfit: Outfit }[]>([])
  useEffect(() => {
    let live = true
    let t: ReturnType<typeof setTimeout>
    const img = new Image()
    const tall = matchMedia(TALL).matches
    if (!tall) img.srcset = riderSet(outfit, light)
    if (!tall) img.sizes = RIDER_SIZES
    img.src = riderUrl(outfit, light, tall)
    const put = () => {
      if (!live) return
      setWorn((w) => (w[w.length - 1]?.url === url ? w : [...w.slice(-1), { url, outfit }]))
      t = setTimeout(() => live && setWorn((w) => w.slice(-1)), FADE_MS)
    }
    // A picture that will not load leaves the rider as they were.
    img.decode().then(put, () => {})
    return () => {
      live = false
      clearTimeout(t)
    }
    // The address says all there is to say about the outfit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])
  return (
    <div className="pg-me-pic" aria-hidden>
      <div>
        <picture>
          <source media={TALL} srcSet={roadUrl(light, true)} />
          <img src={roadUrl(light)} srcSet={`${roadUrl(light)} 1920w, ${roadUrl(light, false, true)} 3840w`} sizes="max(100vw, 160vh)" alt="" />
        </picture>
        {worn.map((w) => (
          <picture key={w.url}>
            <source media={TALL} srcSet={riderUrl(w.outfit, light, true)} />
            <img className="pg-me-rider" src={w.url} srcSet={riderSet(w.outfit, light)} sizes={RIDER_SIZES} alt="" />
          </picture>
        ))}
      </div>
    </div>
  )
}
const TALL = '(max-width: 860px)'
const FADE_MS = 600
/** The rider is a quarter of the road's picture. */
const RIDER_SIZES = 'max(25vw, 40vh)'
const riderSet = (o: Outfit, light: Daylight) => `${riderUrl(o, light)} 480w, ${riderUrl(o, light, false, true)} 960w`

function Editor({ draft, onDraft, nameLocked, onSave, onCancel }: { draft: Draft; /** Changes on top of the latest draft: a photo arrives a moment after it is picked. */ onDraft: (change: (d: Draft) => Draft) => void; nameLocked: boolean; /** Returns what went wrong, or null. */ onSave: () => string | null; onCancel: () => void }) {
  const { look } = draft
  const [wrong, setWrong] = useState<string | null>(null)
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => head.current?.focus({ preventScroll: true }), [])
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancelRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const set = (l: Partial<RiderLook>) => onDraft((d) => ({ ...d, look: { ...d.look, ...l } }))
  return (
    <form
      className="pg-editor"
      role="dialog"
      aria-label="Edit profile"
      onSubmit={(e) => {
        e.preventDefault()
        setWrong(onSave())
      }}
    >
      <div>
        <h2 ref={head} tabIndex={-1}>
          Edit profile
        </h2>
        <JerseyPicker value={look} onChange={set} />
        <BikePicker value={look} onChange={set} />
        <PicturePicker value={look} onChange={set} photo={draft.photo} onPhoto={(photo) => onDraft((d) => ({ ...d, photo, look: { ...d.look, pic: 'photo' } }))} />
        <label className="pg-field">
          <span>
            Name {nameLocked && <em>Locked while you ride</em>}
          </span>
          <input value={draft.name} maxLength={MAX_RIDER_NAME_CHARS} autoComplete="given-name" disabled={nameLocked} onChange={(e) => {
            const name = e.target.value
            onDraft((d) => ({ ...d, name }))
          }} />
        </label>
        <label className="pg-field">
          <span>
            About you <em>{MAX_ABOUT_CHARS - look.about.length} left</em>
          </span>
          <textarea rows={3} value={look.about} maxLength={MAX_ABOUT_CHARS} placeholder="What are you riding for?" onChange={(e) => set({ about: e.target.value })} />
        </label>
        <label className="pg-field">
          <span>Where you ride</span>
          <input value={look.place} maxLength={MAX_PLACE_CHARS} autoComplete="off" onChange={(e) => set({ place: e.target.value })} />
        </label>
        <p className="pg-pick-note">A friend you ride with sees your name, picture, jersey and bike. Nobody else sees any of it.</p>
      </div>
      <footer>
        <p role="alert">{wrong}</p>
        <button type="submit" className="pg-cta">
          Save
        </button>
        <button type="button" className="pg-ghost" onClick={onCancel}>
          Cancel
        </button>
      </footer>
    </form>
  )
}

// --- The road so far ---

const W = 1440
const H = 440
/** Stones on the road at once: the latest passed and the nearest ahead. */
const PASSED = 6
const STONES = 8
/** The shape of the road is a drawing: it climbs as the rider goes, and stands for no course. */
const hill = (x: number) => 392 - 248 * Math.pow(x / W, 0.95) - 16 * Math.sin(x / 88) - 9 * Math.sin(x / 37 + 1)
function trace(a: number, b: number): string {
  let d = ''
  for (let x = a; ; x = Math.min(b, x + 8)) {
    d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${hill(x).toFixed(1)}`
    if (x >= b) return d
  }
}
const UNIT: Record<MilestoneKind, [string, string]> = { rides: ['ride', 'rides'], miles: ['mile', 'miles'], feet: ['foot', 'feet'], weeks: ['week', 'weeks'] }
const num = (n: number) => n.toLocaleString()
const titleOf = (m: Milestone): string =>
  m.kind === 'rides' ? (m.n === 1 ? 'First ride' : `${num(m.n)} rides`) : m.kind === 'miles' ? `${num(m.n)} miles` : m.kind === 'feet' ? (m.n === 29032 ? 'Everest, 29,032 ft' : `${num(m.n)} ft climbed`) : `${m.n} weeks in a row`

function RoadSoFar({ rides, now, look, photo }: { rides: RideSummary[] | null; now: number; look: Outfit; photo: string | null }) {
  const { passed, ahead } = useMemo(() => milestones(rides ?? [], now), [rides, now])
  const behind = passed.slice(-PASSED)
  const next = ahead.slice(0, Math.max(2, Math.min(4, STONES - behind.length)))
  const step = W / (behind.length + next.length + 0.7)
  // The rider stands between the last stone passed and the next.
  const place = (i: number) => step * (i + 0.5) + (i >= behind.length ? step * 0.35 : 0)
  const here = behind.length ? step * (behind.length + 0.12) : step * 0.2
  const scroller = useRef<HTMLDivElement>(null)
  // On a narrow window it opens where the rider is.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = (here / W) * el.scrollWidth - el.clientWidth * 0.55
  }, [here])
  const line = trace(0, here)
  const y = (x: number) => `${(hill(x) / H) * 100}%`
  const stones = [...behind, ...next]
  return (
    <section aria-label="The road so far">
      <div className="pg-shelf-head">
        <h2>The road so far</h2>
        <span className="pg-aside">{rides && (passed.length ? `${passed.length} passed` : 'None passed yet')}</span>
      </div>
      {/* It can scroll sideways, so the keyboard must reach it. */}
      <div ref={scroller} className="pg-road" tabIndex={0} role="group" aria-label="Milestones">
        <div>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
            <path fill="var(--ww-surface)" d={`${trace(0, W)}V${H}H0Z`} />
            <path fill="var(--ww-accent)" fillOpacity={0.34} d={`${line}V${H}H0Z`} />
            <path fill="none" stroke="var(--ww-line-strong)" strokeWidth={3} strokeDasharray="3 9" strokeLinecap="round" vectorEffect="non-scaling-stroke" d={trace(here, W)} />
            <path className="pg-road-line-so-far" fill="none" stroke="var(--ww-accent)" strokeWidth={5} vectorEffect="non-scaling-stroke" d={line} />
          </svg>
          <ol>
            {rides &&
              stones.map((m, i) => (
                <li key={`${m.kind}${m.n}`} data-ahead={m.at === null || undefined} style={{ left: `${(place(i) / W) * 100}%`, top: y(place(i)) }}>
                  <b>{titleOf(m)}</b>
                  <span>{m.at === null ? `${num(m.left)} to go` : new Date(m.at).toLocaleDateString([], { month: 'short', day: 'numeric', ...(new Date(m.at).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) })}</span>
                  <Stone m={m} />
                </li>
              ))}
          </ol>
          <span className="pg-road-me" style={{ left: `${(here / W) * 100}%`, top: y(here) }}>
            <RiderFace outfit={look} photo={photo} size={56} label="You are here" />
          </span>
        </div>
      </div>
    </section>
  )
}

/** A stone at the side of the road, its cap in the color of its kind. One still ahead fills up as the rider nears it. */
function Stone({ m }: { m: Milestone }) {
  const id = useId()
  const n = num(m.n)
  const far = m.at === null
  const cap = `var(--ww-stone-${m.kind})`
  return (
    <svg viewBox="0 0 104 124" aria-hidden>
      <clipPath id={id}>
        <path d="M6 124V52a46 46 0 0 1 92 0v72z" />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <path fill={far ? 'var(--ww-stone-ahead)' : 'var(--ww-stone)'} d="M0 0h104v124H0z" />
        {far ? (
          <path fill={cap} fillOpacity={0.55} d={`M0 ${(124 - 124 * m.share).toFixed(1)}h104v124H0z`} />
        ) : (
          <>
            <path fill={cap} d="M0 0h104v44H0z" />
            <path fill="var(--ww-stone-ink)" fillOpacity={0.09} d="M84 0h20v124H84z" />
          </>
        )}
      </g>
      <text x="52" y={far ? 84 : 86} fontSize={n.length > 6 ? 22 : n.length > 5 ? 27 : n.length > 3 ? 32 : n.length > 2 ? 38 : 46} fill={far ? 'var(--ww-fg)' : 'var(--ww-stone-ink)'}>
        {n}
      </text>
      <text x="52" y="108" data-unit fill={far ? 'var(--ww-fg)' : 'var(--ww-stone-ink-muted)'}>
        {UNIT[m.kind][m.n === 1 ? 0 : 1]}
      </text>
    </svg>
  )
}

// --- The month and the bests ---

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function Month({ rides, today, weeks }: { rides: RideSummary[] | null; today: number; weeks: number | null }) {
  /** Months back from this one. */
  const [back, setBack] = useState(0)
  const d = new Date(today)
  const first = new Date(d.getFullYear(), d.getMonth() - back, 1)
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  /** The rides of each day, newest first. */
  const byDay = useMemo(() => {
    const m = new Map<string, RideSummary[]>()
    for (const r of rides ?? []) m.set(dayKey(r.startedAt), [...(m.get(dayKey(r.startedAt)) ?? []), r])
    return m
  }, [rides])
  const days = Array.from({ length: count }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1).getTime())
  const ridden = days.reduce((n, t) => n + (byDay.get(dayKey(t))?.length ?? 0), 0)
  const oldest = rides?.length ? rides[rides.length - 1].startedAt : today
  const title = first.toLocaleDateString([], { month: 'long', ...(first.getFullYear() === d.getFullYear() ? {} : { year: 'numeric' }) })
  return (
    <section className="pg-panel" aria-label="Rides by month">
      <div className="pg-panel-head">
        <h3 aria-live="polite">{title}</h3>
        <span className="pg-aside">
          {rides && `${ridden} ${ridden === 1 ? 'ride' : 'rides'}`}
          {back === 0 && !!weeks && weeks > 1 && `, ${weeks} weeks in a row`}
        </span>
        <span className="pg-month-turn">
          <button type="button" aria-label="Month before" disabled={first.getTime() <= oldest} onClick={() => setBack(back + 1)}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <button type="button" aria-label="Month after" disabled={back === 0} onClick={() => setBack(back - 1)}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </span>
      </div>
      <div className="pg-cal">
        {DAYS.map((x) => (
          <abbr key={x} title={x}>
            {x[0]}
          </abbr>
        ))}
        {days.map((t, i) => {
          const on = byDay.get(dayKey(t))
          const at = { gridColumnStart: i === 0 ? first.getDay() + 1 : undefined }
          const now = dayKey(t) === dayKey(today) || undefined
          return on ? (
            <a key={i} style={at} href={summaryHref(on[0].id)} data-today={now} aria-label={`${title} ${i + 1}, ${on.length} ${on.length === 1 ? 'ride' : 'rides'}. Open the last one`}>
              {i + 1}
            </a>
          ) : (
            <span key={i} style={at} data-today={now}>
              {i + 1}
            </span>
          )
        })}
      </div>
    </section>
  )
}

const LONG: Record<BestWindow, string> = { 5: '5 sec', 60: '1 min', 300: '5 min', 1200: '20 min' }

function Bests({ rides, now }: { rides: RideSummary[] | null; now: number }) {
  const rows = useMemo(() => {
    const h = rides ? bestHolders(rides) : null
    const most = (rides ?? []).reduce<RideSummary | null>((a, r) => ((r.workJ ?? 0) > (a?.workJ ?? 0) ? r : a), null)
    return [
      ...BEST_WINDOWS_S.map((w) => ({ label: LONG[w], value: h?.[w] ? String(Math.round(h[w].w)) : null, unit: 'W', id: h?.[w]?.rideId, at: h?.[w]?.startedAt })),
      { label: 'Output', value: most?.workJ ? kj(most.workJ) : null, unit: 'kJ', id: most?.id, at: most?.startedAt },
    ]
  }, [rides])
  const year = new Date(now).getFullYear()
  return (
    <section className="pg-panel" aria-label="Best efforts">
      <div className="pg-panel-head">
        <h3>Best efforts</h3>
        <span className="pg-aside">All time</span>
      </div>
      <ul className="pg-best">
        {rows.map((r) => (
          <li key={r.label}>
            <span>{r.label}</span>
            <b>
              {r.value ?? EMPTY} {r.value && <small>{r.unit}</small>}
            </b>
            {r.id !== undefined && r.at !== undefined ? (
              <a href={summaryHref(r.id)} aria-label={`Open the ride with your best ${r.label}`}>
                {new Date(r.at).toLocaleDateString([], { month: 'short', day: 'numeric', ...(new Date(r.at).getFullYear() === year ? {} : { year: 'numeric' }) })}
              </a>
            ) : (
              <em>{rides && 'No ride yet'}</em>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

