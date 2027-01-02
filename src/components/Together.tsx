/**
 * Riding with a friend, on screen: the invite on a workout's page, the page
 * the friend lands on, the start line, and the friend's numbers on the ride.
 * The room is src/lib/together.ts; the rules are docs/ride-together.md.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { ZONE_HOLD_S } from '../config'
import { go } from '../hooks/useRoute'
import { useDaylight } from '../hooks/useDaylight'
import { useHeld } from '../hooks/useHeld'
import { ride } from '../hooks/useRide'
import { useCountdown, useTogether } from '../hooks/useTogether'
import { coversFor, heroCover } from '../lib/covers'
import { METERS_PER_MILE } from '../lib/physics'
import { raceOn } from '../lib/race'
import type { RideSnapshot } from '../lib/ride'
import { together, type Friend, type Plan, type TogetherState } from '../lib/together'
import { inviteLink } from '../lib/togetherRide'
import { ZONES, zoneAt } from '../lib/workout'
import { Button } from './Button'
import { RiderFace } from './RiderPickers'
import { Skyline } from './Skyline'
import { shortName } from './WorkoutCard'

const COPIED_MS = 2500
const FREE_COVER = 'd2'

/** The rider's name as a friend sees it. `asked`: they typed one, so it is not "Rider 1". */
export interface MyName {
  name: string
  asked: boolean
  save: (name: string) => void
}

/** In a room, and nobody has set off yet. */
export const beforeStart = (t: TogetherState): boolean => (t.status === 'open' || t.status === 'joining') && !t.started
/** At the start line: before the start, with nothing else to settle on the Ride tab first. */
export const atTheLine = (t: TogetherState, s: RideSnapshot): boolean =>
  beforeStart(t) && (s.phase === 'idle' || s.phase === 'ready') && !s.resuming && !s.recovery

export function useCopy(text: string): [string, () => void] {
  const [said, setSaid] = useState('')
  useEffect(() => {
    if (!said) return
    const t = setTimeout(() => setSaid(''), COPIED_MS)
    return () => clearTimeout(t)
  }, [said])
  return [
    said,
    () => {
      const p = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'))
      p.then(
        () => setSaid('Copied'),
        () => window.prompt('Copy this link', text),
      )
    },
  ]
}

const roadName = (s: RideSnapshot, id: string | null): string => (id === null ? 'the flat road' : (s.courses.find((c) => c.id === id)?.name ?? 'the same road'))
const ready = (f: Friend | null, t: TogetherState): string =>
  !f || t.lost ? 'Waiting to join' : f.phase === 'ready' ? 'Ready' : f.phase === 'lobby' ? 'Here' : f.phase === 'ended' ? 'Finished' : 'Riding'

/** On a workout's page, in place of the roads. `plan` null: this road or workout is on this computer only. */
export function InvitePanel({ s, plan, me, onClose }: { s: RideSnapshot; plan: Plan | null; me: MyName; onClose: () => void }) {
  const t = useTogether()
  const [name, setName] = useState(me.asked ? me.name : '')
  const link = t.code ? inviteLink(t.code) : ''
  const [said, copy] = useCopy(link)
  const open = t.host && (t.status === 'open' || t.status === 'joining')
  const start = (n: string) => {
    if (!plan) return
    if (open && !t.started) together.setPlan(plan)
    else void together.host(n, plan)
  }
  // The rider has a name already: straight to the link. Once, when the panel opens.
  useEffect(() => {
    if (me.asked) start(me.name)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <section className="pg-roads pg-invite" aria-label="Ride with a friend">
      <h2>Ride with a friend</h2>
      {!plan ? (
        <p>Pick a road and a workout that come with Rullo. Your friend's computer doesn't have the ones you imported or built.</p>
      ) : t.status === 'failed' ? (
        <>
          <p>Could not open the ride. Check your internet and try again.</p>
          <button type="button" className="pg-ghost" onClick={() => start(name || me.name)}>
            Try again
          </button>
        </>
      ) : !open ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            me.save(name)
            start(name)
          }}
        >
          <NameField value={name} onChange={setName} />
          <button type="submit" className="pg-cta" disabled={!name.trim()}>
            Get the link
          </button>
        </form>
      ) : (
        <>
          <p>
            Send this link. You ride side by side on {roadName(s, plan.courseId)}
            {plan.workoutId ? ', each with targets for your own FTP.' : '.'}
          </p>
          <div className="pg-link">
            <span title={link}>{link.replace(/^https?:\/\//, '')}</span>
            <button type="button" onClick={copy}>
              {said || 'Copy'}
            </button>
          </div>
          <ul aria-live="polite">
            <li data-here>
              You <em>{t.status === 'joining' ? 'Connecting' : 'Here'}</em>
            </li>
            <li data-friend data-here={(t.friend && !t.lost) || undefined}>
              {t.friend && <RiderFace outfit={t.friend.outfit} photo={t.friend.photo} size={32} />}
              {t.friend?.name ?? 'Your friend'} <em>{ready(t.friend, t)}</em>
            </li>
          </ul>
        </>
      )}
      <button
        type="button"
        className="pg-back"
        onClick={() => {
          if (open) together.leave()
          onClose()
        }}
      >
        {open ? 'Cancel the invite' : 'Close'}
      </button>
    </section>
  )
}

function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      className="pg-name"
      aria-label="Your name"
      placeholder="Your name"
      autoComplete="given-name"
      maxLength={20}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.stopPropagation()}
    />
  )
}

/** Where a friend's link lands. */
export function JoinPage({
  s,
  code,
  me,
  onGo,
  signedOut,
  onWayIn,
}: {
  s: RideSnapshot
  /** Null when the link was cut short. */
  code: string | null
  me: MyName
  onGo: () => void
  /** Joining needs an account. Who is asking, and for which ride, shows without one. */
  signedOut: boolean
  /** Leaving to sign in: come back here after. */
  onWayIn: () => void
}) {
  const t = useTogether()
  const light = useDaylight()
  const [name, setName] = useState(me.asked ? me.name : '')
  const [again, setAgain] = useState(0)
  const [said, copy] = useCopy(window.location.href)

  useEffect(() => {
    if (code === null) return
    const now = together.getSnapshot()
    // Back on the link after joining, or the rider's own link: they are in already.
    if (now.code === code && (now.status === 'open' || now.status === 'joining')) return onGo()
    void together.peek(code)
    return () => {
      const { status } = together.getSnapshot()
      if (status !== 'open') together.leave()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, again])

  const f = t.friend
  const w = t.plan?.workoutId ? (s.workouts.find((x) => x.id === t.plan?.workoutId) ?? null) : null
  const cover = (w && coversFor(s.workouts).get(w.id)) || FREE_COVER
  const riding = f && !t.lost && (f.phase === 'riding' || f.phase === 'paused')
  const eyebrow =
    code === null || t.status === 'full' || t.status === 'failed'
      ? 'An invite to ride'
      : t.status === 'joining' || t.status === 'off'
      ? 'Finding the ride'
      : !f || t.lost
        ? `${f?.name ?? 'Your friend'} is not here yet`
        : riding
          ? `${f.name} is riding now`
          : `${f.name} is at the start line`

  let act: ReactNode
  if (code === null) act = <p>This link is not complete. Ask your friend to copy it again and send it whole.</p>
  else if (t.status === 'failed' || t.status === 'full') {
    act = (
      <>
        <p>{t.status === 'full' ? 'Two riders are in this ride already.' : 'Could not reach the ride. Check your internet and try again.'}</p>
        <button type="button" className="pg-cta" onClick={() => setAgain(again + 1)}>
          Try again
        </button>
      </>
    )
  } else if (!s.supported) {
    act = (
      <>
        <p>Open this link in Chrome or Edge on the computer by your trainer.</p>
        <button type="button" className="pg-cta" onClick={copy}>
          {said || 'Copy the link'}
        </button>
      </>
    )
  } else if (signedOut) {
    const to = (r: 'signup' | 'login') => () => {
      onWayIn()
      go(r)
    }
    act = (
      <>
        <p>You need a free account to join. This invite opens again once you are in.</p>
        <div className="pg-actions">
          <button type="button" className="pg-cta" onClick={to('signup')}>
            Create free account
          </button>
          <button type="button" className="pg-ghost" onClick={to('login')}>
            Sign in
          </button>
        </div>
      </>
    )
  } else if (s.phase === 'riding') act = <p>End the ride you are on, then join this one.</p>
  else {
    act = (
      <form
        className="pg-actions"
        onSubmit={(e) => {
          e.preventDefault()
          if (t.status !== 'peek' || !name.trim()) return
          me.save(name)
          together.enter(name)
          onGo()
        }}
      >
        <NameField value={name} onChange={setName} />
        <button type="submit" className="pg-cta" disabled={t.status !== 'peek' || !name.trim()}>
          Join the ride
        </button>
      </form>
    )
  }

  return (
    <div className="pg-page">
      <section className="pg-hero pg-hero-full pg-detail" aria-label="Ride with a friend">
        <img className="pg-hero-pic" {...heroCover(cover, light)} alt="" />
        <div className="pg-veil" data-light={light} aria-hidden />
        <div className="pg-hero-in">
          <div className="pg-hero-copy">
            <span className="pg-eyebrow" aria-live="polite">
              {eyebrow}
            </span>
            {f && <RiderFace outfit={f.outfit} photo={f.photo} size={96} />}
            <h1>{f ? `Ride with ${f.name}` : 'Ride together'}</h1>
            {t.plan && (
              <p className="pg-facts">
                <span>{w ? shortName(w.name) : 'Free ride'}</span>
                <span>{t.plan.courseId ? roadName(s, t.plan.courseId) : 'Flat road'}</span>
                {w && <span>targets for your own FTP</span>}
              </p>
            )}
            {act}
          </div>
        </div>
        {w && <Skyline key={w.id} intervals={w.intervals} ftpW={s.profile.ftpW} totalS={Math.max(1, w.durationS)} labels />}
      </section>
    </div>
  )
}

/** What the rider can do before the start: connect, start the two of them, or wait. */
function useStart(s: RideSnapshot, t: TogetherState): { word: string; press: (() => void) | null; note: string } {
  const f = t.friend && !t.lost ? t.friend : null
  const them = t.friend?.name ?? 'your friend'
  const theirs = !f ? `Waiting for ${them}` : f.phase === 'ready' ? `${f.name} is ready` : `${f.name} is connecting`
  if (s.phase !== 'ready') {
    const busy = s.connection.kind === 'connecting'
    return { word: busy ? 'Connecting' : 'Connect', press: busy || !s.supported || s.pairing ? null : () => ride.connect(), note: theirs }
  }
  if (s.connection.kind !== 'connected') return { word: 'Reconnect', press: () => ride.connect(), note: theirs }
  if (!t.host) return { word: '', press: null, note: f ? `You are ready. ${f.name} starts the ride` : theirs }
  return { word: 'Start', press: f ? together.go : null, note: theirs }
}

/** A rider on their own at the start line, straight from setting up the ride. */
export interface SoloLine {
  /** When the countdown ends, or null before Start. */
  goAt: number | null
  start: () => void
  leave: () => void
}

/** The same for a rider on their own: nobody to wait for. */
function soloStart(s: RideSnapshot, start: () => void): ReturnType<typeof useStart> {
  if (s.phase === 'ready' && s.connection.kind === 'connected') return { word: 'Start', press: start, note: 'Ready when you are' }
  const busy = s.connection.kind === 'connecting' || s.connection.kind === 'reconnecting'
  const press = busy || !s.supported || s.pairing ? null : () => ride.connect()
  return { word: busy ? 'Connecting' : s.phase === 'ready' ? 'Reconnect' : 'Connect', press, note: 'Wake your trainer' }
}

/** The start line, over the world: the riders wait under the arch. `solo`: there is one. */
export function StartLine({ s, t, solo }: { s: RideSnapshot; t: TogetherState; solo?: SoloLine }) {
  const count = useCountdown(solo ? solo.goAt : t.goAt)
  const two = useStart(s, t)
  const { word, press, note } = solo ? soloStart(s, solo.start) : two
  const [said, copy] = useCopy(t.code ? inviteLink(t.code) : '')
  const race = solo && !s.workout ? raceOn(s.course?.course.id, (s.course?.startMi ?? 0) * METERS_PER_MILE) : null
  const what = [s.workout ? shortName(s.workout.workout.name) : race ? `You against ${race.name}, 20 minutes` : 'Free ride', s.course?.course.name ?? 'Flat road']
  const alone = !solo && t.host && (!t.friend || t.lost)
  return (
    <section className="ww-world-line" aria-label="The start line">
      <div>
        <h2>{solo ? 'Andiamo.' : 'Insieme.'}</h2>
        <p>{[...(solo ? [] : [t.friend ? `You and ${t.friend.name}` : 'You and a friend']), ...what].join(' · ')}</p>
      </div>
      {count !== null ? (
        <div role="timer" aria-live="assertive" className="ww-world-count">
          <span aria-hidden>
            {[3, 2, 1].map((n) => (
              <i key={n} data-on={count <= n || undefined} />
            ))}
          </span>
          <b key={count} className="ww-num">
            {count}
          </b>
        </div>
      ) : (
        <div className="ww-world-go">
          <p aria-live="polite">{t.status === 'joining' ? 'Opening the ride' : note}</p>
          <span>
            {alone && (
              <button type="button" className="ww-press" onClick={copy}>
                {said || 'Copy the link'}
              </button>
            )}
            {word && (!alone || word !== 'Start') && (
              <button type="button" className="ww-press" data-primary disabled={!press} onClick={press ?? undefined}>
                {word}
              </button>
            )}
          </span>
        </div>
      )}
    </section>
  )
}

/** The start on the Numbers screen, and then the friend's numbers: one row. The top bar's Start starts them both. */
export function TogetherRow({ s, t }: { s: RideSnapshot; t: TogetherState }) {
  const count = useCountdown(t.goAt)
  const { note } = useStart(s, t)
  const f = t.friend
  const before = atTheLine(t, s)
  if (!before && !f) return null
  return (
    <section aria-label="Riding with a friend" className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-surface px-6 py-3">
      <span className="font-semibold">{f ? `You and ${f.name}` : 'You and a friend'}</span>
      <span className="text-fg-muted" aria-live="polite">
        {count !== null ? `Starting in ${count}` : before ? note : f && `${withYou(f, t)}${f.phase === 'riding' && !t.lost ? ` · ${f.watts} W · ${f.rpm} rpm` : ''}`}
      </span>
      <span>
        <Button onClick={together.leave}>{before ? 'Leave' : 'Ride on alone'}</Button>
      </span>
    </section>
  )
}

const withYou = (f: Friend, t: TogetherState): string =>
  t.lost ? 'Not here now' : f.phase === 'riding' ? 'With you' : f.phase === 'paused' ? 'Stopped' : f.phase === 'ended' ? 'Finished' : 'Getting ready'

/** The friend's numbers, in the place of the past rides. */
export function FriendPanel({ t }: { t: TogetherState }) {
  const f = t.friend as Friend
  const live = !t.lost && f.phase === 'riding'
  const zone = useHeld(live && f.ftpW ? zoneAt((f.watts / f.ftpW) * 100, f.ftpW) : null, ZONE_HOLD_S * 1000)
  return (
    <section className="ww-world-friend ww-world-panel" aria-label={`${f.name}'s numbers`}>
      <header>
        <RiderFace outfit={f.outfit} photo={f.photo} size={32} />
        <b className="min-w-0 flex-1 truncate">{f.name}</b>
        <span className="ww-world-label whitespace-nowrap">{withYou(f, t)}</span>
      </header>
      <div>
        <span className="ww-num" style={{ color: zone ? `var(--ww-z${zone})` : 'var(--ww-fg-subtle)' }}>
          {live ? f.watts : '--'}
          <span className="ww-unit">W</span>
        </span>
        <span>
          <span className="ww-world-label whitespace-nowrap">{zone ? `Z${zone} ${ZONES[zone - 1].name}` : '\u00a0'}</span>
          <span className={`ww-num ${live ? '' : 'text-fg-subtle'}`}>
            {live ? f.rpm : '--'}
            <span className="ww-unit">rpm</span>
          </span>
        </span>
      </div>
    </section>
  )
}
