/**
 * A ride in one sentence. Nate picked "The sentence" on Dec 30, 2026: the
 * headline of the planner is what the rider types, the words light up as Rullo
 * gets them, and once there is a road the same words are its controls.
 * `src/lib/map/ask.ts` reads them; docs/plan-a-ride.md has the rules.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { HILLS, hillsOf, readAsk, type Hills } from '../lib/map/ask'
import { planStore, type Draft } from '../lib/map/draft'
import { metersBetween } from '../lib/map/geo'
import { feetPerMile, miles } from '../lib/map/plan'

const hillColor = (h: Hills) => ({ '--c': `var(--ww-steep-${HILLS.indexOf(h)})` }) as React.CSSProperties

/** The headline to type in. A copy under the clear field carries the colors and sets the size. */
export function Say({ text, hint, box, onText, onSay }: { text: string; hint: string; box: RefObject<HTMLTextAreaElement>; onText: (t: string) => void; onSay: () => void }) {
  const parts = useMemo(() => {
    const { bits } = readAsk(text)
    const out: ReactNode[] = []
    let at = 0
    for (const b of bits) {
      if (b.at < at) continue
      const word = text.slice(b.at, b.at + b.n)
      out.push(text.slice(at, b.at))
      const hills = b.kind === 'hills' ? readAsk(word).hills : null
      out.push(
        <span key={b.at} className="pl-word" style={hills ? hillColor(hills) : undefined}>
          {word}
        </span>,
      )
      at = b.at + b.n
    }
    out.push(text.slice(at))
    return out
  }, [text])
  return (
    <h1 className="pl-say">
      <span aria-hidden>{text ? parts : <i>{hint}</i>}</span>
      <textarea
        ref={box}
        aria-label="Say a ride: how far, how hilly, and from where"
        value={text}
        maxLength={160}
        rows={1}
        spellCheck={false}
        autoComplete="off"
        enterKeyHint="search"
        onChange={(e) => onText(e.target.value.replace(/\n/g, ' '))}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          onSay()
        }}
      />
    </h1>
  )
}

interface Choice {
  label: string
  on: boolean
  pick: () => void
}

/** One word of the sentence, and what else it could be. */
function Word({ children, style, about, choices, disabled }: { children: string; style?: React.CSSProperties; about: string; choices: Choice[]; disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const pop = useRef<HTMLSpanElement>(null)
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (!open) return
    // Kept inside the window: a word near its right edge opens to the left.
    const r = pop.current?.getBoundingClientRect()
    if (r) setLeft((was) => was - Math.max(0, r.right - window.innerWidth + 12))
    pop.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [open])
  return (
    <span
      ref={box}
      className="pl-choice"
      onKeyDown={(e) => {
        if (!open) return
        if (e.key === 'Escape') {
          e.stopPropagation()
          setOpen(false)
          box.current?.querySelector('button')?.focus()
        }
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
        e.preventDefault()
        const to = document.activeElement?.[e.key === 'ArrowRight' ? 'nextElementSibling' : 'previousElementSibling']
        if (to instanceof HTMLElement && pop.current?.contains(to)) to.focus()
      }}
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
    >
      <button
        type="button"
        className="pl-word"
        style={style}
        disabled={disabled}
        aria-expanded={open}
        aria-label={`${about}: ${children}. Change it.`}
        onClick={() => {
          setLeft(0)
          setOpen(!open)
        }}
      >
        {children}
      </button>
      {open && (
        <span ref={pop} className="pl-pop" role="group" aria-label={about} style={{ marginLeft: left }}>
          {choices.map((c) => (
            <button
              key={c.label}
              type="button"
              aria-pressed={c.on}
              onClick={() => {
                setOpen(false)
                if (!c.on) c.pick()
              }}
            >
              {c.label}
            </button>
          ))}
        </span>
      )}
    </span>
  )
}

const LENGTHS_MI = [10, 20, 30, 50]

/** What the road is, in one sentence whose words change it. */
export function Sentence({ draft, busy }: { draft: Draft; busy: boolean }) {
  const { road, stops, loop, home, coffee } = draft
  if (!road) return null
  const hills = hillsOf(feetPerMile(road))
  const closed = metersBetween(stops[0], stops[stops.length - 1]) < 50
  const from = planStore.nameAt(stops[0]) ?? 'here'
  const to = planStore.nameAt(stops[stops.length - 1])
  const long = Math.round(miles(road.course.lengthM))
  const lengths = loop ? [...new Set([...LENGTHS_MI, loop.miles])].sort((a, b) => a - b) : []
  const hillWord = (
    <Word
      about="How hilly"
      style={hillColor(hills)}
      disabled={busy}
      choices={HILLS.map((h) => ({ label: h[0].toUpperCase() + h.slice(1), on: h === hills, pick: () => planStore.reshape({ hills: h }) }))}
    >
      {hills}
    </Word>
  )
  const ways: [string, Draft['home']][] = [
    ['One way', null],
    ['Out and back', 'same'],
    ['Another way home', 'other'],
  ]
  return (
    <h1 className="pl-sentence" aria-busy={busy}>
      A {loop || !closed ? hillWord : <span className="pl-hill" style={hillColor(hills)}>{hills}</span>}{' '}
      {loop ? (
        <Word about="How far" disabled={busy} choices={lengths.map((mi) => ({ label: `${mi} miles`, on: mi === loop.miles, pick: () => planStore.reshape({ miles: mi }) }))}>
          {`${Math.round(loop.miles)} mile`}
        </Word>
      ) : (
        `${long} mile`
      )}{' '}
      {closed ? (
        `loop from ${from}`
      ) : (
        <>
          <Word about="The way home" disabled={busy} choices={ways.map(([label, w]) => ({ label, on: home === w, pick: () => planStore.setHome(w) }))}>
            {home === 'same' ? 'round trip' : home === 'other' ? 'loop' : 'ride'}
          </Word>{' '}
          {to && to !== from ? `from ${from} ${home === 'same' ? 'to' : home === 'other' ? 'by way of' : 'to'} ${to}` : `from ${from}`}
        </>
      )}
      {coffee && (
        <>
          {' '}
          with{' '}
          <span className="pl-last">
          <Word
            about="Coffee stop"
            disabled={busy}
            choices={[
              { label: 'With coffee', on: true, pick: () => {} },
              { label: 'Without', on: false, pick: () => planStore.reshape({ coffee: false }) },
            ]}
          >
            coffee
          </Word>
          .
          </span>
        </>
      )}
      {!coffee && '.'}
    </h1>
  )
}
