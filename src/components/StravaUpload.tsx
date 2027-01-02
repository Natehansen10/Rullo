import type { EndedRide } from '../lib/ride'
import { activityUrl, type StravaState } from '../lib/strava'
import { Button } from './Button'

interface StravaUploadProps {
  ended: EndedRide
  strava: StravaState
  /** May this be the screen's one primary button? */
  primary: boolean
  onPost: (rideId: number) => void
}

/** Has this ride reached Strava (posted now, or found there already)? */
export function isOnStrava(ended: EndedRide | null): boolean {
  return !!ended?.strava && (!!ended.strava.activityId || ended.strava.duplicate === true)
}

/**
 * The ended ride's Strava slot in the top bar, beside Download FIT: Post to
 * Strava, which opens the ride's post (PostRide), what is happening to it, or
 * the link to the activity. Not on the ride's own summary, which has all three.
 */
export function StravaUpload({ ended, strava, primary, onPost }: StravaUploadProps) {
  const mark = ended.strava
  if (isOnStrava(ended)) {
    const url = mark?.activityId ? activityUrl(mark.activityId) : null
    return (
      <span className="flex items-center gap-3 whitespace-nowrap">
        <span className="ww-label">{mark?.duplicate ? 'Already on Strava' : 'On Strava'}</span>
        {url && (
          <a className="ww-link" href={url} target="_blank" rel="noopener noreferrer">
            View on Strava
          </a>
        )}
      </span>
    )
  }
  return (
    <Button variant={primary ? 'primary' : 'secondary'} onClick={() => onPost(ended.id)}>
      {strava.upload === 'idle' ? 'Post to Strava' : 'Posting to Strava'}
    </Button>
  )
}
