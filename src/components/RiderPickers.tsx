/**
 * The pickers behind a rider's look, one per choice, so the profile's editor
 * and the first setup can both use them. Each is controlled: it is given an
 * outfit and hands back the next one. Saving is `saveLook` in lib/riderLook.
 */
import { useState } from 'react'
import { BIKE_LABEL, BIKES, faceUrl, ICONS, iconUrl, KIT_LABEL, KITS, photoFrom, type Outfit } from '../lib/riderLook'

interface PickProps {
  value: Outfit
  onChange: (o: Outfit) => void
}

/** The picture that stands for a rider: their own rider, a photo or an icon. */
export function RiderFace({ outfit, photo, size, label = '' }: { outfit: Outfit; photo: string | null; size: number; /** Says whose it is, when no name stands beside it. */ label?: string }) {
  return <img className="pg-face" src={faceUrl(outfit, photo)} width={size} height={size} alt={label} draggable={false} />
}

export function JerseyPicker({ value, onChange }: PickProps) {
  return (
    <div role="group" aria-label="Jersey">
      <p className="pg-pick-label">
        Jersey <em>{KIT_LABEL[value.kit]}</em>
      </p>
      <div className="pg-kits">
        {KITS.map((kit) => (
          <button key={kit} type="button" aria-label={KIT_LABEL[kit]} title={KIT_LABEL[kit]} aria-pressed={kit === value.kit} onClick={() => onChange({ ...value, kit })}>
            <i style={{ background: `linear-gradient(var(--ww-kit-${kit}) 44%, var(--ww-kit-${kit}-trim) 44% 62%, var(--ww-kit-${kit}) 62%)` }} />
          </button>
        ))}
      </div>
    </div>
  )
}

export function BikePicker({ value, onChange }: PickProps) {
  return (
    <div role="group" aria-label="Bike">
      <p className="pg-pick-label">Bike</p>
      <div className="pg-bikes">
        {BIKES.map((bike) => (
          <button key={bike} type="button" aria-pressed={bike === value.bike} onClick={() => onChange({ ...value, bike })}>
            {BIKE_LABEL[bike]}
          </button>
        ))}
      </div>
    </div>
  )
}

export function PicturePicker({ value, onChange, photo, onPhoto }: PickProps & { photo: string | null; /** The photo is read: keep it, and set `pic` to 'photo'. Update from the latest state, reading takes a moment. */ onPhoto: (url: string) => void }) {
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
            <img src={pic === 'rider' ? faceUrl({ ...value, pic }, null) : iconUrl(pic)} alt="" draggable={false} />
          </button>
        ))}
      </div>
      <p className="pg-pick-note" aria-live="polite">
        {bad && 'Your browser could not read that picture. Try a JPG or PNG.'}
      </p>
    </div>
  )
}
