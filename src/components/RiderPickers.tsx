/**
 * The pickers behind a rider's look, one per choice, so the profile's editor
 * and the first setup can both use them. Each is controlled: it is given an
 * outfit and hands back the next one. Saving is `saveLook` in lib/riderLook.
 */
import { useState, type ReactNode } from 'react'
import { BIKE_LABEL, BIKES, CHOICE_LABEL, CHOICES, faceUrl, ICONS, iconUrl, KIT_LABEL, KITS, partUrl, photoFrom, type Choice, type Choices, type Outfit } from '../lib/riderLook'

interface PickProps {
  value: Outfit
  onChange: (o: Outfit) => void
}

/** The picture that stands for a rider: their own rider, a photo or an icon. */
export function RiderFace({ outfit, photo, size, label = '' }: { outfit: Outfit; photo: string | null; size: number; /** Says whose it is, when no name stands beside it. */ label?: string }) {
  return <img className="pg-face" src={faceUrl(outfit, photo)} width={size} height={size} alt={label} draggable={false} />
}

/** A choice with its name over it, and in words what is picked when the choices are only colors. */
function Pick({ label, said, children }: { label: string; said?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="pg-pick-label">
        {label} {said && <em>{said}</em>}
      </p>
      {children}
    </div>
  )
}
const Dot = ({ label, on, paint, onPick }: { label: string; on: boolean; paint: string; onPick: () => void }) => (
  <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={onPick}>
    <i style={{ background: paint }} />
  </button>
)

export function JerseyPicker({ value, onChange }: PickProps) {
  return (
    <Pick label="Jersey" said={KIT_LABEL[value.kit]}>
      <div className="pg-dots">
        {KITS.map((kit) => (
          <Dot
            key={kit}
            label={KIT_LABEL[kit]}
            on={kit === value.kit}
            paint={`linear-gradient(var(--ww-kit-${kit}) 44%, var(--ww-kit-${kit}-trim) 44% 62%, var(--ww-kit-${kit}) 62%)`}
            onPick={() => onChange({ ...value, kit })}
          />
        ))}
      </div>
    </Pick>
  )
}

export function BikePicker({ value, onChange }: PickProps) {
  return (
    <Pick label="Color">
      <div className="pg-pills">
        {BIKES.map((bike) => (
          <button key={bike} type="button" aria-pressed={bike === value.bike} onClick={() => onChange({ ...value, bike })}>
            {BIKE_LABEL[bike]}
          </button>
        ))}
      </div>
    </Pick>
  )
}

export type PickChoice = (choice: Choice, v: string) => void
interface ChoiceProps<K extends Choice = Choice> {
  label: string
  of: K
  value: Choices
  onPick: PickChoice
}
const wordOf = (k: Choice, v: string): string => (CHOICE_LABEL[k] as Record<string, string>)[v]
const allOf = (k: Choice): readonly string[] => CHOICES[k]

/** Told apart by their names. `and`: a second choice about the same thing, under the first. */
export function WordPicker({ label, of, and, value, onPick }: ChoiceProps & { and?: Choice }) {
  return (
    <Pick label={label}>
      {[of, ...(and ? [and] : [])].map((k) => (
        <div key={k} className="pg-pills">
          {allOf(k).map((v) => (
            <button key={v} type="button" aria-pressed={v === value[k]} onClick={() => onPick(k, v)}>
              {wordOf(k, v)}
            </button>
          ))}
        </div>
      ))}
    </Pick>
  )
}

/** Told apart by their shape: a small picture of each (public/riders/parts, shot by scripts/riders). */
export function ShapePicker({ label, of, value, onPick }: ChoiceProps) {
  return (
    <Pick label={label}>
      <div className="pg-tiles">
        {allOf(of).map((v) => (
          <button key={v} type="button" aria-pressed={v === value[of]} onClick={() => onPick(of, v)}>
            <img src={partUrl(of, v)} width={160} height={160} alt="" draggable={false} />
            {wordOf(of, v)}
          </button>
        ))}
      </div>
    </Pick>
  )
}

const PAINT = {
  hairColor: (v: string) => `var(--ww-hair-${v})`,
  skin: (v: string) => `var(--ww-skin-${v})`,
  eyes: (v: string) => `var(--ww-eyes-${v})`,
  // Glass catches the light in one corner. No glasses: a line across.
  lens: (v: string) =>
    v === 'off'
      ? 'linear-gradient(135deg, transparent 47%, var(--ww-fg-muted) 47% 53%, transparent 53%)'
      : `linear-gradient(150deg, color-mix(in srgb, var(--ww-lens-${v}) 45%, var(--ww-fg)), var(--ww-lens-${v}) 60%)`,
}
/** Told apart by their color. */
export function ColorPicker({ label, of, value, onPick }: ChoiceProps<keyof typeof PAINT>) {
  return (
    <Pick label={label} said={of === 'skin' ? undefined : wordOf(of, value[of])}>
      <div className="pg-dots">
        {allOf(of).map((v) => (
          <Dot key={v} label={wordOf(of, v)} on={v === value[of]} paint={PAINT[of](v)} onPick={() => onPick(of, v)} />
        ))}
      </div>
    </Pick>
  )
}

interface PicturePickerProps extends PickProps {
  photo: string | null
  /** A portrait of their rider as they look now, when there is one. */
  portrait?: string | null
  /** The photo is read: keep it, and set `pic` to 'photo'. Update from the latest state, reading takes a moment. */
  onPhoto: (url: string) => void
}
export function PicturePicker({ value, onChange, photo, portrait = null, onPhoto }: PicturePickerProps) {
  const [bad, setBad] = useState(false)
  const take = (f: File | undefined) => {
    if (!f) return
    setBad(false)
    photoFrom(f)
      .then(onPhoto)
      .catch(() => setBad(true))
  }
  return (
    <div role="group" aria-label="Your picture">
      <p className="pg-pick-label">Your picture</p>
      <div className="pg-pics">
        <label title={photo ? 'Change your photo' : 'Use a photo'} data-on={value.pic === 'photo' || undefined}>
          {photo ? (
            <img src={photo} alt="" />
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" aria-hidden>
              <path d="M3 8h4l2-3h6l2 3h4v11H3z" />
              <circle cx="12" cy="13" r="3.6" />
            </svg>
          )}
          <input
            type="file"
            accept="image/*"
            aria-label={photo ? 'Change your photo' : 'Use a photo'}
            onChange={(e) => {
              take(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        {(['rider', ...ICONS] as const).map((pic) => (
          <button
            key={pic}
            type="button"
            aria-label={pic === 'rider' ? 'Your rider' : pic}
            title={pic === 'rider' ? 'Your rider' : undefined}
            aria-pressed={pic === value.pic}
            onClick={() => onChange({ ...value, pic })}
          >
            <img src={pic === 'rider' ? faceUrl({ ...value, pic }, portrait) : iconUrl(pic)} alt="" draggable={false} />
          </button>
        ))}
      </div>
      <p className="pg-pick-note" aria-live="polite">
        {bad && 'Your browser could not read that picture. Try a JPG or PNG.'}
      </p>
    </div>
  )
}
