/**
 * Every road drawn to scale as one mountain range (`#/start/road`). Nate picked
 * "The range" on Jan 1, 2027: a road is a ridge, and a ridge is clicked to pick
 * it. All of them leave from the same corner, so longer is wider and harder is
 * taller. The rules are in DESIGN.md, "Setting up a ride".
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { METERS_PER_MILE } from '../lib/physics'
import type { CourseOption } from '../lib/ride'
import { rideTime } from '../lib/ridePreview'

/** The picture is this wide, miles, unless a road up to LONG_MI needs more. */
const WIDE_MI = 37.4
/** A longer road runs off the edge until it is picked. Then the picture backs away to hold it. */
const LONG_MI = 50
/** And this tall, meters: room over Haleakala. */
const TALL_M = 3140
/** A road that drops further than this below its start stands on its lowest point instead. */
const DROP_M = 60
/** Backing away shrinks the heights less than the lengths, or a long flat road would be a line. */
const BACK_OFF = 0.65
/** A click this close to a ridge picks it, px. */
const REACH = 46
const SMALL = 760
/** The words and the buttons at the top left, px: names stay out of them. */
const WORDS: Box[] = [[0, 0, 480, 352], [0, 352, 270, 476]]
const FLAT = 'flat'

/** Left, top, right, bottom. */
type Box = [number, number, number, number]

interface Ridge {
  c: CourseOption
  /** [meters along, meters over the foot of the picture]. */
  pts: [number, number][]
  lengthM: number
  /** Where the top is. */
  top: [number, number]
  line: string
}

const toRidge = (c: CourseOption): Ridge => {
  const [, start] = c.profile[0]
  const low = Math.min(...c.profile.map((p) => p[1]))
  const foot = start - low > DROP_M ? low : start
  const pts = c.profile.map(([s, e]): [number, number] => [s, e - foot])
  return {
    c,
    pts,
    lengthM: pts[pts.length - 1][0],
    top: pts.reduce((a, b) => (b[1] > a[1] ? b : a)),
    line: pts.map(([s, e], i) => `${i ? 'L' : 'M'}${s.toFixed(0)},${e.toFixed(1)}`).join(''),
  }
}

/** Steepness, as in the planner: flat or down, 3%, 6%, 9% and up. */
const steepOf = (g: number) => (g < 0.03 ? 0 : g < 0.06 ? 1 : g < 0.09 ? 2 : 3)

/** The picked road in pieces of one steepness each. */
function colored({ pts }: Ridge): { steep: number; d: string }[] {
  const out: { steep: number; d: string }[] = []
  for (let i = 1; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 2)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const steep = steepOf((b[1] - a[1]) / (b[0] - a[0] || 1))
    const to = `L${pts[i][0].toFixed(0)},${pts[i][1].toFixed(1)}`
    const last = out[out.length - 1]
    if (last?.steep === steep) last.d += to
    else out.push({ steep, d: `M${pts[i - 1][0].toFixed(0)},${pts[i - 1][1].toFixed(1)}${to}` })
  }
  return out
}

const heightAt = (pts: [number, number][], m: number) => {
  const i = pts.findIndex((p) => p[0] >= m)
  if (i < 1) return i ? -Infinity : pts[0][1]
  const [a, b] = [pts[i - 1], pts[i]]
  return a[1] + ((b[1] - a[1]) * (m - a[0])) / (b[0] - a[0] || 1)
}

interface Name {
  x: number
  y: number
  /** No room for it: it shows while its road is pointed at, reached with a key, or picked. */
  hidden: boolean
}

export function RoadRange({ courses, picked, startMi, onPick }: { courses: CourseOption[]; picked: string | null; startMi: number; onPick: (id: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const [over, setOver] = useState<string | null>(null)

  // The list is new several times a second while a trainer is connected. Its roads are not.
  const ids = courses.map((c) => `${c.id} ${c.name}`).join()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ridges = useMemo(() => courses.filter((c) => c.profile.length > 1).map(toRidge), [ids])
  /** Tallest first, so a low road is never behind a mountain. */
  const painted = useMemo(() => [...ridges].sort((a, b) => b.top[1] - a.top[1]), [ridges])
  const me = ridges.find((r) => r.c.id === picked) ?? null

  const small = w <= SMALL
  const foot = h - (small ? 150 : 74)
  const mi = (r: Ridge) => r.lengthM / METERS_PER_MILE
  const room = Math.max(WIDE_MI, ...ridges.map((r) => (mi(r) <= LONG_MI ? mi(r) * 1.02 : 0)))
  const meMi = me ? mi(me) : 0
  const wide = small ? Math.max(12, meMi * 1.1) : Math.max(room, meMi * 1.04)
  const highest = Math.max(TALL_M, ...ridges.map((r) => r.top[1] * 1.02))
  const tall = small ? Math.max(700, (me?.top[1] ?? 0) * 1.12) : highest * (wide / room) ** BACK_OFF
  const sx = w / (wide * METERS_PER_MILE)
  const sy = (foot - (small ? h * 0.52 : 104)) / tall

  const names = useMemo(() => {
    const at = new Map<string, Name>()
    if (!w || small) return at
    const boxes: Box[] = [...WORDS]
    const free = ([l, t, r, b]: Box) => l >= 12 && r <= w - 12 && t >= 74 && !boxes.some((q) => l < q[2] && r > q[0] && t < q[3] && b > q[1])
    const put = (id: string, width: number, spots: [number, number][]) => {
      const box = ([x, y]: [number, number]): Box => [x - width / 2, y, x + width / 2, y + 28]
      const spot = spots.find((p) => free(box(p)))
      if (spot) boxes.push(box(spot))
      const clear = spots.find((p) => !WORDS.some((q) => box(p)[0] < q[2] && box(p)[1] < q[3]))
      const [x, y] = spot ?? clear ?? spots[0]
      at.set(id, { x: Math.min(w - width / 2 - 12, Math.max(width / 2 + 12, x)), y: Math.max(74, y), hidden: !spot })
    }
    const rows = [foot + 7, foot + 38]
    // The key has the end of the second row.
    boxes.push([w - 330, rows[1] - 2, w, h])
    put(FLAT, 84, [[78, rows[1]]])
    const widthOf = (r: Ridge) => nameOf(r, w / sx).length * 7.6 + 22
    const isHill = (r: Ridge) => r.top[1] * sy > (foot - 104) * 0.17 && r.top[0] * sx < w - 20
    // Short roads first: they have the least room to go anywhere else.
    for (const r of [...ridges].sort((a, b) => a.lengthM - b.lengthM)) {
      const width = widthOf(r)
      if (isHill(r)) {
        const [x, y] = [r.top[0] * sx, foot - r.top[1] * sy - 38]
        const aside = width / 2 - 6
        put(r.c.id, width, [[x, y], [x - aside, y], [x + aside, y], [x, y - 24], [x - aside, y - 24], [x + aside, y - 24], [Math.min(r.lengthM * sx, w - width), foot - r.pts[r.pts.length - 1][1] * sy - 42]])
      } else {
        const end = Math.min(r.lengthM * sx, w - width / 2 - 24)
        put(r.c.id, width, [0, 24, -24, 48, -48, 80, -80, 120, -120, 170, -170].flatMap((by) => rows.map((y): [number, number] => [end + by, y])))
      }
    }
    return at
  }, [ridges, w, h, small, foot, sx, sy])

  /** The ridge a point is on: the nearest line, or else the lowest road with the point inside it. */
  const roadAt = (e: MouseEvent): string | null => {
    const b = ref.current?.getBoundingClientRect()
    if (!b) return null
    const [x, y] = [e.clientX - b.left, e.clientY - b.top]
    if (y > foot) return null
    let near: string | null = null
    let best = REACH
    let inside: string | null = null
    for (const r of painted) {
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, ay, bx, by] = [r.pts[i - 1][0] * sx, foot - r.pts[i - 1][1] * sy, r.pts[i][0] * sx, foot - r.pts[i][1] * sy]
        const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)))
        const d = Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y)
        if (d < best) [best, near] = [d, r.c.id]
      }
      if (heightAt(r.pts, x / sx) * sy > foot - y) inside = r.c.id
    }
    return near ?? inside
  }

  const listed = [...ridges].sort((a, b) => a.c.ascentFt - b.c.ascentFt)
  const order = [FLAT, ...listed.map((r) => r.c.id)]
  const pick = (id: string) => id !== (picked ?? FLAT) && onPick(id === FLAT ? null : id)
  const radio = (id: string) => ref.current?.querySelector<HTMLElement>(`[data-road="${CSS.escape(id)}"]`)
  /** Arrow keys walk the roads from easy to hard, also before anything on the page has been reached. */
  const onKeys = (e: { key: string; preventDefault: () => void }) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
    if (!by) return
    e.preventDefault()
    const to = order[(order.indexOf(picked ?? FLAT) + by + order.length) % order.length]
    radio(to)?.focus({ preventScroll: !small })
    pick(to)
  }
  const onKeysRef = useRef(onKeys)
  onKeysRef.current = onKeys
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => document.activeElement === document.body && onKeysRef.current(e)
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (small) ref.current?.querySelector('[aria-checked=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [small, picked])

  const pose = { transform: `translate(0px, ${foot}px) scale(${sx}, ${-sy})` }
  const tag = (id: string, name: string) => {
    const p = names.get(id)
    const on = id === (picked ?? FLAT)
    return (
      <button
        key={id}
        type="button"
        role="radio"
        data-road={id}
        aria-checked={on}
        tabIndex={on ? 0 : -1}
        data-hidden={p?.hidden || undefined}
        data-over={over === id || undefined}
        style={p && { left: p.x, top: p.y }}
        onClick={() => pick(id)}
        onPointerEnter={() => setOver(id)}
        onPointerLeave={() => setOver(null)}
      >
        {name}
      </button>
    )
  }

  return (
    <div className="rr" ref={ref}>
      {w > 0 && (
        <svg
          aria-hidden
          data-over={(over && over !== FLAT) || undefined}
          onPointerMove={(e) => e.pointerType === 'mouse' && setOver(roadAt(e))}
          onPointerLeave={() => setOver(null)}
          onClick={(e) => {
            const id = roadAt(e)
            if (!id) return
            pick(id)
            radio(id)?.focus({ preventScroll: !small })
          }}
        >
          <defs>
            <linearGradient id="rr-haze" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" stopColor="var(--rr-haze-1)" />
              <stop offset="1" stopColor="var(--rr-haze-2)" />
            </linearGradient>
            <linearGradient id="rr-lit" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" stopColor="var(--ww-fg)" stopOpacity={0.36} />
              <stop offset="1" stopColor="var(--ww-fg)" stopOpacity={0.05} />
            </linearGradient>
          </defs>
          {painted.map((r) => (
            <g key={r.c.id} className="rr-ridge" style={pose} data-on={r === me || undefined} data-over={over === r.c.id || undefined}>
              <path d={`${r.line}L${r.lengthM},-2000L0,-2000Z`} />
              <path d={r.line} />
            </g>
          ))}
          <rect className="rr-foot" y={foot} width={w} height={h - foot} />
          <g key={picked ?? FLAT} className="rr-pick">
            <g style={pose}>
              {me ? colored(me).map((p) => <path key={p.d} d={p.d} stroke={`var(--ww-steep-${p.steep})`} />) : <path d={`M0,0H${wide * METERS_PER_MILE}`} stroke="var(--ww-steep-0)" />}
            </g>
          </g>
          {me && (
            <>
              {startMi > 0 && <Dot x={startMi * METERS_PER_MILE * sx} y={foot - heightAt(me.pts, startMi * METERS_PER_MILE) * sy} start />}
              <Dot x={me.lengthM * sx} y={foot - me.pts[me.pts.length - 1][1] * sy} />
            </>
          )}
        </svg>
      )}
      <div className="rr-names" role="radiogroup" aria-label="Which road?" onKeyDown={onKeys}>
        {tag(FLAT, 'Flat road')}
        {listed.map((r) => tag(r.c.id, nameOf(r, small ? Infinity : w / sx)))}
      </div>
      <div className="rr-key" aria-hidden>
        {['flat', '3%', '6%', '9%'].map((t, i) => (
          <span key={t} style={{ '--c': `var(--ww-steep-${i})` } as CSSProperties}>
            {t}
          </span>
        ))}
      </div>
    </div>
  )
}

/** A name on the picture. A road that runs off the edge says how far it goes. */
const nameOf = (r: Ridge, edgeM: number) => {
  const name = plainName(r.c.name)
  const short = name.length > 24 ? `${name.slice(0, 22).trim()}…` : name
  return r.lengthM > edgeM * 1.01 ? `${short}, ${Math.round(r.lengthM / METERS_PER_MILE)} mi` : short
}
const plainName = (name: string) => name.replace(' (unofficial)', '')

const Dot = ({ x, y, start }: { x: number; y: number; start?: boolean }) => <circle className="rr-dot" data-start={start || undefined} cx={x} cy={y} r={start ? 6 : 8} />

/** What a road's own words say, without where it is and where the map came from. */
const aboutOf = (c: CourseOption) => {
  const text = (c.description ?? '').split(' Map data:')[0]
  return c.place && text.startsWith(`${c.place}. `) ? text.slice(c.place.length + 2) : text
}

/** The picked road, in words, at the top left. */
export function RoadWords({ c, timeS, startMi }: { c: CourseOption | null; timeS: number; startMi: number }) {
  const facts = c && [
    [c.lengthMi.toFixed(1), 'miles'],
    [Math.round(c.ascentFt).toLocaleString(), 'feet up'],
    [rideTime(timeS), 'at an easy pace'],
  ]
  return (
    <>
      <p className="rr-ask">Which road?</p>
      <h1 data-long={(c && c.name.length > 20) || undefined}>{c ? plainName(c.name) : 'Flat road'}</h1>
      <p className="rr-place">{c ? (c.place ?? 'Your road') : 'No hills'}</p>
      {facts && (
        <div className="rr-facts">
          {facts.map(([v, l]) => (
            <span key={l}>
              <b>{v}</b>
              {l}
            </span>
          ))}
        </div>
      )}
      <p className="rr-about">
        {c ? aboutOf(c) : 'Your legs set the pace. It goes on for as long as you do.'}
        {startMi > 0 && ` You start at mile ${startMi.toFixed(1)}.`}
      </p>
    </>
  )
}
