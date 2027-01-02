/**
 * The Fitness page (`#/fitness`), opened from Profile: the rider on a climb,
 * and behind them who they were a few months ago, as far back as their own
 * power puts them. Then every effort then and now, the FTP, the heart at the
 * same watts, the work, and the two tests. From the rides saved here only.
 */
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useSync } from '../hooks/useAccount'
import { useDaylight } from '../hooks/useDaylight'
import { href, useBackName, workoutHref } from '../hooks/useRoute'
import { useRiderLook } from '../hooks/useRiderLook'
import { useTall } from '../hooks/useTall'
import { useToday } from '../hooks/useToday'
import { cardCover } from '../lib/covers'
import { fitnessOf, ftpSteps, heartLine, isTest, LEVEL_MI, NOW_DAYS, type Fitness, type HeartTrend, type Past } from '../lib/fitness'
import { loadFtpHistory } from '../lib/ftpHistory'
import { CURVE_S, loadHistory, peekHistory, type RideSummary } from '../lib/history'
import { weeksInARow } from '../lib/milestones'
import { hasSavedProfile, riderParams } from '../lib/profile'
import { RACE_COURSE } from '../lib/race'
import type { RideSnapshot } from '../lib/ride'
import type { Daylight } from '../lib/daylight'
import { addDays } from '../lib/training'
import { RiderAndGhosts, type GhostTag, type PastPicture } from './RiderAndGhosts'

const EMPTY = '--'

interface FitnessPageProps {
  s: RideSnapshot
  onBack: () => void
  /** Out on the climb beside that rider. */
  onRace: (r: { name: string; powerW: number }) => void
}

const day = (t: number, now: number) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', ...(now - t > 300 * 86_400_000 ? { year: 'numeric' } : {}) })
const gap = (mi: number) => `${Math.abs(mi).toFixed(2)} mi ${mi > 0 ? 'back' : 'ahead'}`

/** What the top of the page says, and who is on the road. */
export function standing(f: Fitness): { title: string; text: string; past: PastPicture; tags: GhostTag[] } {
  const { then, between, now } = f
  if (!then) {
    return now.best20W === null
      ? {
          title: 'Your starting line',
          text: 'Ride 20 minutes without a stop and Rullo starts keeping score. In a few weeks you race who you are today.',
          past: 'none',
          tags: [],
        }
      : {
          title: 'Mark set',
          text: `Your best 20 minutes is ${Math.round(now.best20W)} W. Keep riding: in about 4 weeks you can look back and see how far ahead of today you are.`,
          past: 'none',
          tags: [],
        }
  }
  const mi = then.behindMi
  const you = (fact: string): GhostTag => ({ name: `You in ${then.name}`, fact })
  if (mi === null) {
    return {
      title: `${then.name}\nis waiting`,
      text: `No 20 minutes without a stop in the last 4 weeks. Your best in ${then.name} was ${Math.round(then.best20W)} W. Go and see who is faster.`,
      past: 'ahead',
      tags: [you(`${Math.round(then.best20W)} W for 20 minutes`)],
    }
  }
  if (Math.abs(mi) < LEVEL_MI) {
    return { title: `Level with\n${then.name}`, text: `Your best 20 minutes takes you as far up the same 6% climb as it did in ${then.name}.`, past: 'one', tags: [you('On your wheel')] }
  }
  if (mi < 0) {
    return {
      title: `${then.name}\nis ahead`,
      text: `In ${then.name} your best 20 minutes took you ${Math.abs(mi).toFixed(2)} miles farther up the same 6% climb. Go and get it back.`,
      past: 'ahead',
      tags: [you(gap(mi))],
    }
  }
  return {
    title: `Ahead of\n${then.name}`,
    text: `Your best 20 minutes now takes you ${mi.toFixed(2)} miles farther up the same 6% climb.`,
    past: between ? 'two' : 'one',
    tags: [you(gap(mi)), ...(between?.behindMi ? [{ name: between.name, fact: gap(between.behindMi) }] : [])],
  }
}

export function FitnessPage({ s, onBack, onRace }: FitnessPageProps) {
  const light = useDaylight()
  const today = useToday()
  const { look } = useRiderLook()
  const { version: synced } = useSync()
  const backName = useBackName(href('profile'))
  const [rides, setRides] = useState<RideSummary[] | null>(() => {
    // Drawn at once from the last read, unless that was before rides kept what this page needs.
    const last = peekHistory()
    return last?.length && last.every((r) => r.fit) ? last : null
  })
  useEffect(() => {
    let live = true
    loadHistory()
      .then((all) => live && setRides(all))
      .catch((err) => {
        console.error('Could not read ride history:', err)
        if (live) setRides(peekHistory() ?? [])
      })
    return () => {
      live = false
    }
  }, [s.phase, synced])

  const { profile } = s
  const f = useMemo(() => (rides ? fitnessOf(rides, profile.ftpW, riderParams(profile), today) : null), [rides, profile, today])
  const ftp = useMemo(() => loadFtpHistory(), [profile.ftpW])
  const [now] = useState(() => Date.now())
  const tests = useRef<HTMLElement>(null)
  // Nothing is said about them until their rides are read.
  if (!rides || !f) return <p className="pg-page pg-wait">Reading your rides</p>

  const top = standing(f)
  const { then } = f
  const last = ftp[ftp.length - 1]
  const tested = ftp.some(isTest)
  const heart = f.heart && heartLine(f.heart)
  const beats = heart ? Math.round(heart[1]) - Math.round(heart[0]) : null
  const week = rides.filter((r) => r.startedAt >= addDays(today, -6)).reduce((a, r) => a + r.movingMs, 0) / 3_600_000
  const weeks = weeksInARow(rides, today)
  const gain = then && f.now.best20W !== null ? Math.round(f.now.best20W) - Math.round(then.best20W) : null
  const own = hasSavedProfile()
  const test = tested ? 'Test again' : 'Take a test'
  const toTests = () => tests.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

  return (
    <div className="pg-page pg-fit">
      <section className="pg-fit-hero" aria-label="You, then and now">
        <RiderAndGhosts past={top.past} tags={top.tags} outfit={look} light={light} />
        <div className="pg-fit-copy">
          <button type="button" className="pg-back" onClick={onBack}>
            ← {backName}
          </button>
          <h1>{top.title}</h1>
          <p>{top.text}</p>
          <div className="pg-actions">
            {then ? (
              <>
                <button type="button" className="pg-cta" disabled={s.phase === 'riding'} onClick={() => onRace({ name: then.name, powerW: then.best20W })}>
                  Race {then.name}
                </button>
                <button type="button" className="pg-ghost" onClick={toTests}>
                  {test}
                </button>
              </>
            ) : (
              <button type="button" className="pg-cta" onClick={toTests}>
                {test}
              </button>
            )}
          </div>
        </div>
        <div className="pg-strip">
          <span>
            <b>{own ? profile.ftpW : EMPTY}</b>FTP watts{last && isTest(last) ? `, tested ${day(last.t, now)}` : ''}
          </span>
          {gain !== null && then && (
            <span>
              <b data-up={gain > 0 || undefined}>{signed(gain)}</b>watts for 20 min since {then.name}
            </span>
          )}
          {!!beats && f.heart && (
            <span>
              <b data-up={beats < 0 || undefined}>{signed(beats)}</b>beats a minute at {f.heart.w} W
            </span>
          )}
          <span>
            <b>{week.toFixed(1)}</b>hours in 7 days
          </span>
          {weeks > 0 && (
            <span>
              <b>{weeks}</b>
              {weeks === 1 ? 'week' : 'weeks'} in a row
            </span>
          )}
        </div>
      </section>

      <div className="pg-body">
        {f.now.curve.some((w) => w !== null) && <Efforts f={f} then={then} />}
        <div className="pg-fit-three">
          <Ftp ftpW={profile.ftpW} own={own} history={ftp} now={now} />
          <Heart trend={f.heart} line={heart} />
          <Work weeks={f.weeks} now={now} />
        </div>
        <section ref={tests} className="pg-fit-tests" aria-label="Tests">
          <div className="pg-shelf-head">
            <h2>{test}</h2>
            <span className="pg-aside">A test every 4 to 6 weeks keeps your workouts honest</span>
          </div>
          <div>
            <TestCard id="ramp-test" cover="c6" light={light} name="Ramp test" fact="About 20 min, harder every minute until you stop" />
            <TestCard id="test-20" cover="b2" light={light} name="20 minute test" fact="45 min, one long steady effort" />
          </div>
        </section>
        <p className="pg-fit-note">
          FTP is an estimate: 75% of your best minute in a ramp test, or 95% of your average in the 20 minute test. Best efforts are measured, each without a stop, over the last {NOW_DAYS} days and over one month before
          them. The climb is worked out from that power and your weight today. In a race, who you were rides {RACE_COURSE.name} at that month's best 20 minutes.
        </p>
      </div>
    </div>
  )
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')

const Chevron = () => (
  <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 5l7 7-7 7" />
  </svg>
)

function TestCard({ id, cover, light, name, fact }: { id: string; cover: string; light: Daylight; name: string; fact: string }) {
  return (
    <a href={workoutHref(id)}>
      <img {...cardCover(cover, light)} sizes="(max-width: 860px) 92vw, 46vw" loading="lazy" alt="" />
      <b>{name}</b>
      <span>{fact}</span>
      <Chevron />
    </a>
  )
}

// --- Every effort, then and now ---

/** True once it has been on screen, so a drawing draws itself when it is looked at. */
function useSeen<T extends Element>(): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!ref.current) return
    const o = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.25 })
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  return [ref, seen]
}

const LABEL: Record<number, string> = { 5: '5 sec', 60: '1 min', 300: '5 min', 1200: '20 min', 3600: '1 hour' }
const RW = 1440
const RH = 540
/** Room over the highest label, and under the line for the times. */
const TOP = 110
const FOOT = 96

/** A smooth line through points that never turns where they do not (Fritsch and Carlson). */
function smooth(p: [number, number][]): (x: number) => number {
  const n = p.length
  if (n === 1) return () => p[0][1]
  const h: number[] = []
  const d: number[] = []
  for (let i = 0; i < n - 1; i++) {
    h[i] = p[i + 1][0] - p[i][0]
    d[i] = (p[i + 1][1] - p[i][1]) / h[i]
  }
  const m = [d[0], ...d.slice(1).map((v, i) => (v * d[i] <= 0 ? 0 : (2 * v * d[i]) / (v + d[i]))), d[n - 2]]
  return (x) => {
    let i = 0
    while (i < n - 2 && x > p[i + 1][0]) i++
    const t = Math.min(1, Math.max(0, (x - p[i][0]) / h[i]))
    const a = t * t * t
    const b = t * t
    return (2 * a - 3 * b + 1) * p[i][1] + (a - 2 * b + t) * h[i] * m[i] + (3 * b - 2 * a) * p[i + 1][1] + (a - b) * h[i] * m[i + 1]
  }
}

/** Their best power over every length of effort, as the ridge of a hill. What they gained since is the lit band on top. */
function Efforts({ f, then }: { f: Fitness; then: Past | null }) {
  const [ref, seen] = useSeen<HTMLDivElement>()
  // A phone needs more of its width for half a number at each end.
  const room = useTall() ? 2 : 1.45
  const points = (curve: (number | null)[]) => CURVE_S.flatMap((t, i): [number, number][] => (curve[i] === null ? [] : [[t, curve[i]!]]))
  const now = points(f.now.curve)
  /** Their longest effort lately, seconds. */
  const last = now[now.length - 1][0]
  const was = then ? points(then.curve).filter(([t]) => t <= last) : []
  const all = [...now, ...was].map(([, w]) => w)
  const max = Math.max(...all)
  const min = Math.min(...all)
  // Time runs in doublings, with a little room at both ends; the hill ends where their longest effort does.
  const from = Math.log(5 / (room + 0.1))
  const to = Math.log(last * room)
  const x = (t: number) => ((Math.log(t) - from) / (to - from)) * RW
  const y = (w: number) => TOP + ((max - w) / Math.max(1, max - min * 0.85)) * (RH - TOP - FOOT)
  const line = (p: [number, number][]) => {
    const [t1, w1] = p[p.length - 1]
    // To both edges of the page it goes on a little the way it came: a drawing, past the shortest and the longest effort.
    const over: [number, number][] = [[0, y(p[0][1]) - 12], ...p.map(([t, w]): [number, number] => [x(t), y(w)]), ...(t1 === last ? [[RW, y(w1) + 10] as [number, number]] : [])]
    const g = smooth(over)
    const end = t1 === last ? RW : x(t1)
    let d = ''
    for (let i = 0; i <= 200; i++) d += `${i ? 'L' : 'M'}${((i / 200) * end).toFixed(1)} ${g((i / 200) * end).toFixed(1)}`
    return { d, area: `${d}V${RH}H0Z` }
  }
  const a = line(now)
  const b = was.length > 1 ? line(was) : null
  const marks = Object.keys(LABEL).flatMap((k) => {
    const i = CURVE_S.indexOf(Number(k) as (typeof CURVE_S)[number])
    const w = f.now.curve[i]
    const w0 = then?.curve[i] ?? null
    return w === null ? [] : [{ t: Number(k), w: Math.round(w), up: w0 === null ? null : Math.round(w) - Math.round(w0), y: Math.min(y(w), w0 === null ? RH : y(w0)) }]
  })
  return (
    <section aria-label="Best efforts">
      <div className="pg-shelf-head pg-fit-key-head">
        <h2>{then ? 'Every effort, then and now' : 'Every effort'}</h2>
        <span className="pg-fit-key">
          <span>Last 4 weeks</span>
          {then && <span>{then.name}</span>}
        </span>
      </div>
      <div ref={ref} className="pg-fit-ridge" data-seen={seen || undefined}>
        <svg viewBox={`0 0 ${RW} ${RH}`} preserveAspectRatio="none" aria-hidden>
          <path d={a.area} fill="var(--ww-accent)" fillOpacity={b ? 0.5 : 0.3} />
          {b && (
            <>
              <path d={b.area} fill="var(--ww-surface)" />
              <path d={b.d} fill="none" stroke="var(--ww-fg-muted)" strokeOpacity={0.6} strokeWidth={2} vectorEffect="non-scaling-stroke" />
            </>
          )}
          <path d={a.d} fill="none" stroke="var(--ww-accent)" strokeWidth={5} vectorEffect="non-scaling-stroke" />
        </svg>
        <ol>
          {marks.map((m, i) => (
            <li key={m.t} style={{ left: `${(x(m.t) / RW) * 100}%`, '--y': `${(m.y / RH) * 100}%`, '--i': i } as CSSProperties}>
              <b>
                {m.w} <small>W</small>
              </b>
              {m.up !== null && <span data-down={m.up <= 0 || undefined}>{signed(m.up)}</span>}
              <i>{LABEL[m.t]}</i>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

// --- The three panels ---

const W = 400
const H = 210

function Panel({ title, aside, value, unit, say, note, children }: { title: string; aside?: string; value: string; unit: string; say: string; note?: string; children?: ReactNode }) {
  return (
    <section className="pg-panel" aria-label={title}>
      <div className="pg-panel-head">
        <h3>{title}</h3>
        {aside && <span className="pg-aside">{aside}</span>}
      </div>
      <p className="pg-fit-big">
        {value} {value !== EMPTY && <small>{unit}</small>}
      </p>
      <p className="pg-fit-say">{say}</p>
      {children}
      {note && <p className="pg-fit-note">{note}</p>}
    </section>
  )
}

function Ftp({ ftpW, own, history, now }: { ftpW: number; own: boolean; history: ReturnType<typeof loadFtpHistory>; now: number }) {
  const all = ftpSteps(history, ftpW)
  // The latest few: older ones would only make the steps too small to read.
  const steps = all.slice(-5)
  const n = history.filter(isTest).length
  const first = steps[0]
  const up = ftpW - first.ftpW
  const lo = Math.min(...steps.map((p) => p.ftpW))
  const hi = Math.max(...steps.map((p) => p.ftpW))
  const y = (w: number) => H - 48 - ((w - lo) / Math.max(10, hi - lo)) * (H - 110)
  // By time, but never so close that two watts are written over each other.
  const t0 = steps.find((p) => p.t !== null)?.t ?? now
  const x = steps.map((p, i) => (i / Math.max(1, steps.length - 1) + (p.t === null ? 0 : (p.t - t0) / Math.max(1, now - t0))) / 2)
  const at = (i: number) => 14 + ((x[i] - x[0]) / Math.max(0.01, x[x.length - 1] - x[0])) * (W - 74)
  return (
    <Panel
      title="FTP"
      aside={n ? `${n} ${n === 1 ? 'test' : 'tests'}` : undefined}
      value={own ? String(ftpW) : EMPTY}
      unit="W"
      say={!own ? 'Take a test and your workouts fit you' : steps.length < 2 ? 'Test again to see it move' : `${up === 0 ? 'The same as' : `${up > 0 ? 'Up' : 'Down'} ${Math.abs(up)} W from`} ${first.t === null ? 'where you began' : day(first.t, now)}`}
    >
      {steps.length > 1 && (
        <svg className="pg-fit-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Your FTP: ${steps.map((p) => `${p.ftpW} watts${p.t === null ? '' : ` from ${day(p.t, now)}`}`).join(', ')}`}>
          <path d={steps.map((p, i) => (i ? `H${at(i)}V${y(p.ftpW)}` : `M${at(0)} ${y(p.ftpW)}`)).join('')} fill="none" stroke="var(--ww-accent)" strokeWidth={4} strokeLinejoin="round" />
          {steps.map((p, i) => {
            const end = i === steps.length - 1
            const write = end || i === 0 || (i === steps.length - 2 && steps.length === 3)
            return (
              <g key={i}>
                <circle cx={at(i)} cy={y(p.ftpW)} r={8} fill="var(--ww-accent)" stroke="var(--ww-surface)" strokeWidth={3} />
                {write && (
                  <>
                    <text data-v x={at(i) + (end ? 8 : -6)} y={y(p.ftpW) - 18} textAnchor={end ? 'end' : 'start'}>
                      {p.ftpW} W
                    </text>
                    <text x={at(i) + (end ? 8 : -6)} y={H - 8} textAnchor={end ? 'end' : 'start'}>
                      {p.t === null ? 'Before' : day(p.t, now)}
                    </text>
                  </>
                )}
              </g>
            )
          })}
        </svg>
      )}
    </Panel>
  )
}

function Heart({ trend, line }: { trend: HeartTrend | null; line: [number, number] | null }) {
  const sensor = 'Heat, sleep and coffee move this too. Needs a heart rate sensor.'
  if (!trend || !line) {
    return <Panel title="Your heart at the same watts" value={EMPTY} unit="bpm" say="Ride with a heart rate sensor in two different weeks. A fitter heart beats slower for the same work." note={sensor} />
  }
  const p = trend.points
  const weeks = p[p.length - 1].week - p[0].week
  const lo = Math.min(...p.map((q) => q.bpm), ...line)
  const hi = Math.max(...p.map((q) => q.bpm), ...line)
  const y = (b: number) => 40 + ((hi - b) / Math.max(6, hi - lo)) * (H - 110)
  const x = (w: number) => 10 + ((w - p[0].week) / Math.max(1, weeks)) * (W - 20)
  const [a, b] = line.map(Math.round)
  return (
    <Panel
      title={`Your heart at ${trend.w} W`}
      aside={`${weeks + 1} weeks`}
      value={String(b)}
      unit="bpm"
      say={a === b ? 'The same for the same work' : `${Math.abs(a - b)} ${Math.abs(a - b) === 1 ? 'beat' : 'beats'} ${b < a ? 'fewer' : 'more'} for the same work`}
      note={sensor}
    >
      <svg className="pg-fit-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Average heart rate at ${trend.w} watts, from ${a} to ${b} beats a minute over ${weeks + 1} weeks`}>
        <path d={`M${x(p[0].week)} ${y(line[0])}L${x(p[p.length - 1].week)} ${y(line[1])}`} stroke="var(--ww-fg-muted)" strokeWidth={2} strokeDasharray="2 7" strokeLinecap="round" />
        {p.map((q, i) => {
          const end = i === p.length - 1
          return <circle key={q.week} cx={x(q.week)} cy={y(q.bpm)} r={end ? 8 : 6} fill={end ? 'var(--ww-accent)' : 'var(--ww-fg)'} fillOpacity={end ? 1 : 0.75} />
        })}
        <text data-v x={0} y={Math.min(y(line[0]), y(p[0].bpm)) - 16}>
          {a}
        </text>
        <text data-v x={W} y={Math.min(y(line[1]), y(p[p.length - 1].bpm)) - 16} textAnchor="end">
          {b}
        </text>
        <text x={0} y={H - 8}>
          {new Date(p[0].start).toLocaleDateString([], { month: 'short', day: 'numeric' })}
        </text>
        <text x={W} y={H - 8} textAnchor="end">
          Now
        </text>
      </svg>
    </Panel>
  )
}

function Work({ weeks, now }: { weeks: Fitness['weeks']; now: number }) {
  const kj = (j: number) => Math.round(j / 1000)
  // This week is not over yet: the average is of the whole weeks before it.
  const whole = weeks.slice(0, -1)
  const avg = whole[whole.length - 1].avgWorkJ
  const max = Math.max(1, ...weeks.map((w) => w.workJ))
  const bw = W / weeks.length
  const y = (j: number) => H - 30 - (j / max) * (H - 50)
  const mean = useId()
  return (
    <Panel title="Work each week" aside={`${weeks.length} weeks`} value={kj(avg || weeks[weeks.length - 1].workJ).toLocaleString()} unit="kJ" say={avg ? 'A week, over the 6 weeks before this one' : 'So far this week, your first'}>
      <svg className="pg-fit-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={mean}>
        <title id={mean}>{`Kilojoules each week, oldest first: ${weeks.map((w) => kj(w.workJ)).join(', ')}`}</title>
        {weeks.map((w, i) => (
          <rect key={w.start} x={i * bw + 5} y={y(w.workJ)} width={bw - 10} height={H - 30 - y(w.workJ)} rx={4} fill="var(--ww-accent)" fillOpacity={i === weeks.length - 1 ? 1 : 0.5} />
        ))}
        <path d={`M${whole.map((w, i) => `${i * bw + bw / 2} ${y(w.avgWorkJ)}`).join('L')}`} fill="none" stroke="var(--ww-fg)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        <text x={4} y={H - 6}>
          {day(weeks[0].start, now)}
        </text>
        <text x={W - 4} y={H - 6} textAnchor="end">
          This week
        </text>
      </svg>
    </Panel>
  )
}
