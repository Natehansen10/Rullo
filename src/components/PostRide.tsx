import { useEffect, useRef, useState } from 'react'
import { loadCourses } from '../lib/courses'
import { savedLook } from '../lib/riderLook'
import type { StravaMark } from '../lib/recorder'
import { STRAVA_NOTE_MAX } from '../lib/ride'
import type { RideDetail } from '../lib/rideDetail'
import { modelLook, modelSeconds } from '../lib/ridePicture'
import { activityUrl, autoUploadOn, setAutoUpload, strava as link, type StravaState } from '../lib/strava'
import type { LiveKeepsake } from '../world/keepsake'
import { RiderFace } from './RiderPickers'
import { PowerSkyline } from './Skyline'

export interface PostRideProps {
  detail: RideDetail
  stats: { value: string; label: string }[]
  /** The ride's own name, to start from. */
  name: string
  strava: StravaState
  mark: StravaMark | null
  /** This ride is on its way to Strava now. */
  sending: boolean
  onPost: (uploadId: string | null, words: { name: string; note: string }) => void
  onPicture: () => void
  onClose: () => void
}

/** The watts lie down, then stand up again the way they were ridden. Strava gives no progress, so they wait short of the flag until it has the ride. */
const LIE_MS = 450
const RISE_MS = 4200
const WAIT_AT = 0.9
const FINISH_MS = 2200
const NAME_MAX = 100

/** What was typed, kept while the rider is away at Strava's sign-in. */
const DRAFT_KEY = 'ww.strava.draft'
function draftOf(rideId: number): { name: string; note: string } | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? 'null') as { rideId?: unknown; name?: unknown; note?: unknown } | null
    return d?.rideId === rideId && typeof d.name === 'string' && typeof d.note === 'string' ? { name: d.name.slice(0, NAME_MAX), note: d.note.slice(0, STRAVA_NOTE_MAX) } : null
  } catch {
    return null
  }
}
function keepDraft(rideId: number, words: { name: string; note: string } | null): void {
  try {
    if (words) sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ rideId, ...words }))
    else sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    // Only a trip to Strava's sign-in would lose what was typed.
  }
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A finished ride, looked over before it goes to Strava: the ride as a model,
 * who it goes to, its name and note, and one button. While it posts, the watts
 * stand up around the road, and the flag is Strava having it. A native modal
 * dialog over the ride's summary, at its own address, so Back closes it.
 */
export function PostRide({ detail, stats, name: ownName, strava, mark, sending, onPost, onPicture, onClose }: PostRideProps) {
  const rideId = detail.ride.id as number
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const live = useRef<LiveKeepsake | null>(null)
  const primary = useRef<HTMLButtonElement>(null)
  /** loading: the land is being built. flat: it cannot be drawn, and the ride's power stands in for it. */
  const [model, setModel] = useState<'loading' | 'ready' | 'flat'>('loading')
  const done = !!mark?.activityId || mark?.duplicate === true
  const [stage, setStage] = useState<'look' | 'posting' | 'done'>(done ? 'done' : sending ? 'posting' : 'look')
  const [words, setWords] = useState(() => draftOf(rideId) ?? { name: mark?.name ?? ownName, note: mark?.note ?? '' })
  const [auto, setAuto] = useState(autoUploadOn)
  const [{ look: outfit, photo }] = useState(savedLook)

  useEffect(() => {
    const d = dialog.current
    if (d && !d.open) d.showModal()
    // Not the first field: that would open a phone's keyboard.
    ;(primary.current ?? d)?.focus()
    void link.checkSetup()
    return () => d?.close()
  }, [])

  useEffect(() => {
    let on = true
    const build = async () => {
      const id = detail.ride.courseId
      const course = id ? ((await loadCourses()).find((c) => c.id === id) ?? undefined) : null
      if (course === undefined) throw new Error('The course of this ride is no longer here.')
      const { liveKeepsake } = await import('../world/keepsake')
      // The page is on screen first: building holds it for a moment.
      await new Promise((ok) => setTimeout(ok, 60))
      if (!on || !canvas.current) return
      live.current = liveKeepsake(canvas.current, course, modelSeconds(detail.samples, !!course), detail.zoneFtpW, modelLook(), () => setModel('flat'))
      setModel('ready')
    }
    build().catch((err) => {
      console.warn('The ride could not be drawn as a model:', err)
      if (on) setModel('flat')
    })
    return () => {
      on = false
      live.current?.dispose()
      live.current = null
    }
  }, [detail])

  // The model follows the post: down and up again while it goes, the rest of the way when Strava has it.
  useEffect(() => {
    let on = true
    const m = model === 'ready' && !still() ? live.current : null
    const act = async () => {
      if (sending) {
        setStage('posting')
        await m?.to(0, LIE_MS)
        if (on) await m?.to(WAIT_AT, RISE_MS)
        return
      }
      if (stage !== 'posting') return
      await m?.to(1, FINISH_MS)
      if (on) setStage(done ? 'done' : 'look')
    }
    void act()
    return () => {
      on = false
    }
    // `stage` is what this sets; `done` is settled before `sending` ends.
  }, [sending, model])

  const edit = (w: Partial<typeof words>) => {
    const next = { ...words, ...w }
    setWords(next)
    keepDraft(rideId, next)
  }
  const post = () => {
    keepDraft(rideId, null)
    link.clearMessage()
    onPost(mark?.uploadId ?? null, { name: words.name.trim() || ownName, note: words.note.trim() })
  }
  const close = () => {
    link.clearMessage()
    onClose()
  }

  const url = mark?.activityId ? activityUrl(mark.activityId) : null
  const connected = !!strava.athlete
  const named = strava.athlete && strava.athlete !== 'your Strava account' ? strava.athlete : 'Your Strava'
  const size = words.name.length > 34 ? 'small' : words.name.length > 12 ? 'medium' : 'large'

  return (
    <dialog
      ref={dialog}
      className="sp-page"
      tabIndex={-1}
      aria-labelledby="sp-title"
      data-stage={stage}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <h2 id="sp-title" className="sr-only">
        Post this ride to Strava
      </h2>
      <div className="sp-in">
        <span role="img" aria-label="Rullo" className="sp-mark" />
        <button type="button" className="sp-soft sp-close" onClick={close}>
          {stage === 'done' ? 'Done' : stage === 'posting' ? 'Close' : 'Not now'}
        </button>
        <div className="sp-model" aria-hidden data-model={model}>
          {model === 'flat' ? <PowerSkyline powerW={detail.powerW} ftpW={detail.zoneFtpW} /> : <canvas ref={canvas} />}
        </div>

        <div className="sp-side" key={stage === 'done' ? 'done' : 'post'}>
          {connected && (
            <div className="sp-who">
              <span>
                <RiderFace outfit={outfit} photo={photo} size={52} />
                <svg viewBox="0 0 12 12" aria-hidden>
                  <path d="M2.8 6.3 5 8.5 9.3 3.8" />
                </svg>
              </span>
              <p>
                <b>{named}</b>
                {stage === 'done' ? (mark?.duplicate ? 'Posted before' : 'Posted') : 'Strava connected'}
              </p>
            </div>
          )}

          {stage === 'done' ? (
            <>
              <p className="sp-big" role="status">
                {mark?.duplicate ? "It's already on Strava." : "It's on Strava."}
              </p>
              {url && (
                <a className="ww-link" href={url} target="_blank" rel="noopener noreferrer">
                  View on Strava
                </a>
              )}
              <button type="button" className="sp-soft" onClick={onPicture}>
                Save a picture to add
              </button>
            </>
          ) : (
            <>
              <label className="sp-name" data-size={size}>
                <span className="sr-only">Name on Strava</span>
                <Grows value={words.name} max={NAME_MAX} readOnly={stage === 'posting'} onChange={(name) => edit({ name: name.replace(/\n/g, ' ') })} oneLine />
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19z" />
                </svg>
              </label>
              {(stage === 'look' || words.note) && (
                <label className="sp-note">
                  <span className="sr-only">Note</span>
                  <Grows value={words.note} max={STRAVA_NOTE_MAX} readOnly={stage === 'posting'} placeholder="Add a note" onChange={(note) => edit({ note })} />
                </label>
              )}
              <div className="sp-stats">
                {stats.map((x) => (
                  <span key={x.label}>
                    <b>{x.value}</b>
                    {x.label}
                  </span>
                ))}
              </div>
              {stage === 'posting' ? (
                <p className="sp-busy" role="status">
                  Posting to Strava
                </p>
              ) : connected ? (
                <>
                  <button ref={primary} type="button" className="sp-cta" onClick={post} disabled={strava.busy}>
                    {mark?.uploadId ? 'Check again' : strava.message || mark?.waiting ? 'Try again' : 'Post to Strava'}
                  </button>
                  {strava.message && (
                    <p className="sp-said" role="status">
                      {strava.message}
                    </p>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={auto}
                    className="sp-switch"
                    onClick={() => {
                      setAutoUpload(!auto)
                      setAuto(!auto)
                    }}
                  >
                    <i aria-hidden />
                    Post every ride by itself
                  </button>
                </>
              ) : strava.setup === 'on' ? (
                <>
                  <p className="sp-lead">Connect Strava once. After that, one press posts your ride.</p>
                  {/* Strava's own button, unaltered, as its brand guidelines ask. */}
                  <button type="button" className="ww-strava-connect" onClick={() => void link.connect(rideId)} disabled={strava.busy}>
                    <img src="/strava/btn_strava_connect_with_white.svg" alt="Connect with Strava" width={237} height={48} />
                  </button>
                  <p className="sp-said" role="status">
                    {strava.message ?? 'Rullo can only upload. It reads nothing from your account.'}
                  </p>
                </>
              ) : strava.setup === 'unknown' ? (
                <p className="sp-lead">Looking for your Strava.</p>
              ) : (
                <>
                  <p className="sp-lead" role="status">
                    Strava can't be reached right now. Your ride is saved.
                  </p>
                  <button type="button" className="sp-soft" onClick={() => void link.checkSetup()}>
                    Try again
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}

/** A field that is as tall as its words. */
function Grows({ value, max, onChange, oneLine = false, readOnly, placeholder }: { value: string; max: number; onChange: (v: string) => void; oneLine?: boolean; readOnly: boolean; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const fit = () => {
      const t = ref.current
      if (!t) return
      t.style.height = 'auto'
      t.style.height = `${t.scrollHeight}px`
    }
    fit()
    void document.fonts.ready.then(fit)
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      maxLength={max}
      readOnly={readOnly}
      placeholder={placeholder}
      enterKeyHint={oneLine ? 'done' : undefined}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (oneLine && e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
    />
  )
}
