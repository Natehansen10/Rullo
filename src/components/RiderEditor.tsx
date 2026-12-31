/**
 * Edit profile: a panel beside the rider, a sheet under them on a phone. Four tabs, and the camera walks to what is
 * being changed. Nothing is kept until Save.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { MAX_RIDER_NAME_CHARS } from '../lib/rider'
import { MAX_ABOUT_CHARS, MAX_PLACE_CHARS, type Choice, type Outfit, type RiderLook } from '../lib/riderLook'
import type { View } from '../world/studio'
import { BikePicker, ColorPicker, JerseyPicker, PicturePicker, ShapePicker, WordPicker, type PickChoice } from './RiderPickers'

export interface Draft {
  look: RiderLook
  /** A photo of their own. Never a portrait of their rider. */
  photo: string | null
  name: string
}

const TABS = { rider: 'Rider', kit: 'Kit', bike: 'Bike', about: 'About you' }
export type EditorTab = keyof typeof TABS
const TAB_IDS = Object.keys(TABS) as EditorTab[]
/** What the camera looks at, for each tab, and for the choices that are somewhere else on the rider. */
const LOOK_AT: Record<EditorTab, View> = { rider: 'face', kit: 'whole', bike: 'bike', about: 'whole' }
const LOOK_AT_CHOICE: Partial<Record<Choice, View>> = { build: 'whole', head: 'face', lens: 'face', gloves: 'hands', socks: 'feet', sockHeight: 'feet', shoes: 'feet' }

export interface Stand {
  tab: EditorTab
  view: View
}
export const FIRST_STAND: Stand = { tab: 'kit', view: LOOK_AT.kit }
/** What they wear while a tab is open: the helmet and glasses come off to see the face and hair. */
export const wearsOn = (tab: EditorTab, look: Outfit): Outfit => (tab === 'rider' ? { ...look, head: 'none', lens: 'off' } : look)

interface RiderEditorProps {
  draft: Draft
  /** Changes on top of the latest draft: a photo arrives a moment after it is picked. */
  onDraft: (change: (d: Draft) => Draft) => void
  tab: EditorTab
  onStand: (s: Stand) => void
  nameLocked: boolean
  /** A portrait of their rider as they look now, when there is one. */
  portrait: string | null
  /** Why the rider in the picture does not follow every choice, or null. */
  note: string | null
  /** Returns what went wrong, or null. */
  onSave: () => string | null
  onCancel: () => void
}

export function RiderEditor({ draft, onDraft, tab, onStand, nameLocked, portrait, note, onSave, onCancel }: RiderEditorProps) {
  const { look } = draft
  const [wrong, setWrong] = useState<string | null>(null)
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => head.current?.focus({ preventScroll: true }), [])
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && cancelRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const set = (l: Partial<RiderLook>) => onDraft((d) => ({ ...d, look: { ...d.look, ...l } }))
  const dress = (o: Outfit) => {
    set({ kit: o.kit, bike: o.bike })
    onStand({ tab, view: LOOK_AT[tab] })
  }
  const pick: PickChoice = (choice, v) => {
    set({ [choice]: v })
    onStand({ tab, view: LOOK_AT_CHOICE[choice] ?? LOOK_AT[tab] })
  }
  const open = (next: EditorTab) => onStand({ tab: next, view: LOOK_AT[next] })
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TAB_IDS.indexOf(tab)
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TAB_IDS.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = (to + TAB_IDS.length) % TAB_IDS.length
    open(TAB_IDS[next])
    e.currentTarget.querySelectorAll('button')[next].focus()
  }
  const choice = { value: look, onPick: pick }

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
      <header>
        <h2 ref={head} tabIndex={-1}>
          Edit profile
        </h2>
        <div role="tablist" aria-label="What to change" onKeyDown={onTabKey}>
          {TAB_IDS.map((id) => (
            <button key={id} type="button" role="tab" id={`pg-tab-${id}`} aria-selected={id === tab} aria-controls="pg-tab-page" tabIndex={id === tab ? 0 : -1} onClick={() => open(id)}>
              {TABS[id]}
            </button>
          ))}
        </div>
      </header>
      {/* A page of its own for each tab, so each opens at its top. */}
      <div key={tab} role="tabpanel" id="pg-tab-page" aria-labelledby={`pg-tab-${tab}`}>
        {note && tab !== 'about' && <p className="pg-pick-note">{note}</p>}
        {tab === 'rider' && (
          <>
            <ShapePicker label="Hair" of="hair" {...choice} />
            <ColorPicker label="Hair color" of="hairColor" {...choice} />
            <ShapePicker label="Facial hair" of="beard" {...choice} />
            <WordPicker label="Face" of="face" {...choice} />
            <WordPicker label="Nose" of="nose" {...choice} />
            <ColorPicker label="Skin" of="skin" {...choice} />
            <ColorPicker label="Eye color" of="eyes" {...choice} />
            <WordPicker label="Build" of="build" {...choice} />
            {!note && <p className="pg-pick-note">The helmet and glasses come off while you're here.</p>}
          </>
        )}
        {tab === 'kit' && (
          <>
            <JerseyPicker value={look} onChange={dress} />
            <WordPicker label="Design" of="cut" {...choice} />
            <ShapePicker label="On your head" of="head" {...choice} />
            <ColorPicker label="Glasses" of="lens" {...choice} />
            <WordPicker label="Gloves" of="gloves" {...choice} />
            <WordPicker label="Socks" of="socks" and="sockHeight" {...choice} />
            <WordPicker label="Shoes" of="shoes" {...choice} />
          </>
        )}
        {tab === 'bike' && (
          <>
            <BikePicker value={look} onChange={dress} />
            <WordPicker label="Wheels" of="wheels" {...choice} />
            <WordPicker label="Tires" of="tires" {...choice} />
          </>
        )}
        {tab === 'about' && (
          <>
            <PicturePicker value={look} onChange={(o) => set({ pic: o.pic })} photo={draft.photo} portrait={portrait} onPhoto={(photo) => onDraft((d) => ({ ...d, photo, look: { ...d.look, pic: 'photo' } }))} />
            <label className="pg-field">
              <span>
                Name {nameLocked && <em>Locked while you ride</em>}
              </span>
              <input
                value={draft.name}
                maxLength={MAX_RIDER_NAME_CHARS}
                autoComplete="given-name"
                disabled={nameLocked}
                onChange={(e) => {
                  const name = e.target.value
                  onDraft((d) => ({ ...d, name }))
                }}
              />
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
            <p className="pg-pick-note">A friend you ride with sees your name, your picture and how your rider and bike look. Nobody else sees any of it.</p>
          </>
        )}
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
