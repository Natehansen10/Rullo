import { useEffect, useRef, useState } from 'react'
import { loadCourses } from '../lib/courses'
import { asBlob, canShare, drawPoster, makeModelPicture, sendPicture, type ModelPicture, type PictureShape, type RidePicture } from '../lib/ridePicture'

export interface PictureOfRide {
  /** The course that was ridden, or null for a ride with none. */
  courseId: string | null
  fileName: string
  model: Omit<ModelPicture, 'course'>
  /** What is drawn when the model cannot be. */
  poster: RidePicture
}

interface Drawn {
  file: File
  url: string
}

const SHAPES: PictureShape[] = ['Tall', 'Post']

/** Both shapes of the model, or the one poster where it cannot be drawn. */
async function drawAll(ride: PictureOfRide): Promise<Partial<Record<PictureShape, Drawn>>> {
  const drawn = (blob: Blob, end = ''): Drawn => {
    const file = new File([blob], ride.fileName.replace(/\.jpg$/, `${end}.jpg`), { type: 'image/jpeg' })
    return { file, url: URL.createObjectURL(file) }
  }
  try {
    const course = ride.courseId === null ? null : ((await loadCourses()).find((c) => c.id === ride.courseId) ?? undefined)
    if (course === undefined) throw new Error('The course of this ride is no longer here.')
    const put = await makeModelPicture({ ...ride.model, course })
    const [tall, post] = await Promise.all(SHAPES.map((s) => asBlob(put(s), 'image/jpeg')))
    return { Tall: drawn(tall), Post: drawn(post, '-post') }
  } catch (err) {
    console.warn('The ride could not be drawn as a model. Drawing the poster:', err)
    return { Tall: drawn(await drawPoster(ride.poster)) }
  }
}

async function copyPicture(url: string): Promise<void> {
  const png = async () => {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    canvas.getContext('2d')?.drawImage(img, 0, 0)
    return asBlob(canvas, 'image/png')
  }
  // The picture is given as a promise: Safari only allows a copy that starts in the press itself.
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })])
}

/**
 * The ride's picture, before it is sent: pick a shape, then share it, save it
 * or copy it. A native modal dialog, so the page behind is inert, focus stays
 * inside and Escape closes it.
 */
export function RidePictureCard({ ride, onClose }: { ride: PictureOfRide; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [pictures, setPictures] = useState<Partial<Record<PictureShape, Drawn>> | null>(null)
  const [shape, setShape] = useState<PictureShape>('Tall')
  const [said, setSaid] = useState<string | null>(null)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])

  useEffect(() => {
    let live = true
    let made: Partial<Record<PictureShape, Drawn>> = {}
    const drop = () => Object.values(made).forEach((p) => URL.revokeObjectURL(p.url))
    // After the card is on screen: drawing holds the page for a moment.
    const wait = setTimeout(() => {
      drawAll(ride)
        .then((all) => {
          made = all
          if (live) setPictures(all)
          else drop()
        })
        .catch((err) => {
          console.error('Could not make the picture:', err)
          if (live) setSaid('Could not make the picture. Your ride is still saved.')
        })
    }, 120)
    return () => {
      live = false
      clearTimeout(wait)
      drop()
    }
  }, [ride])

  const now = pictures?.[shape]
  const shares = !!now && canShare(now.file)
  const copies = !shares && typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write

  const onSend = () => {
    if (!now) return
    setSaid(null)
    sendPicture(now.file)
      .then((how) => how === 'saved' && setSaid('Saved to your downloads.'))
      .catch((err) => {
        console.error('Could not save the picture:', err)
        setSaid('Could not save the picture.')
      })
  }
  const onCopy = () => {
    if (!now) return
    setSaid(null)
    copyPicture(now.url)
      .then(() => setSaid('Copied. Paste it in a message.'))
      .catch((err) => {
        console.error('Could not copy the picture:', err)
        setSaid('This browser would not copy it. Save it instead.')
      })
  }

  return (
    <dialog
      ref={ref}
      className="rp-card"
      aria-labelledby="rp-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        // A click outside the picture and the buttons.
        if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('rp-in')) onClose()
      }}
    >
      <div className="rp-in">
        <div className="rp-pic" data-shape={shape}>
          {now ? <img key={shape} src={now.url} alt={`${ride.model.title}, ${ride.model.stats.map((s) => `${s.value} ${s.label}`).join(', ')}`} /> : <span role="status">{said ? '' : 'Drawing your ride'}</span>}
        </div>
        <div className="rp-side">
          <h2 id="rp-title">Your ride.</h2>
          <p>Add it to the ride on Strava, or send it to a friend.</p>
          {(!pictures || pictures.Post) && (
            <div className="rp-shapes" role="group" aria-label="Shape">
              {SHAPES.map((s) => (
                <button key={s} type="button" aria-pressed={s === shape} onClick={() => setShape(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}
          <div className="rp-actions">
            <button type="button" className="pg-cta" onClick={onSend} disabled={!now}>
              {shares ? 'Share' : 'Save picture'}
            </button>
            {copies && (
              <button type="button" className="pg-ghost" onClick={onCopy}>
                Copy
              </button>
            )}
          </div>
          <span className="pg-said" role="status">
            {said}
          </span>
        </div>
        <button type="button" className="pg-ghost rp-close" onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  )
}
