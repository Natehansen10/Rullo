import { useMemo } from 'react'
import { useTall } from '../hooks/useTall'
import { href } from '../hooks/useRoute'
import type { Daylight } from '../lib/daylight'
import { fitnessOf } from '../lib/fitness'
import type { RideSummary } from '../lib/history'
import { riderParams, type Profile } from '../lib/profile'
import { standing } from './FitnessPage'
import { ghostsUrl } from './RiderAndGhosts'

/** The way from Profile to the Fitness page: what it says at the top, on its own picture. The whole of it is the button. */
export function FitnessDoor({ rides, profile, light, now }: { rides: RideSummary[]; profile: Profile; light: Daylight; now: number }) {
  const tall = useTall()
  const top = useMemo(() => standing(fitnessOf(rides, profile.ftpW, riderParams(profile), now)), [rides, profile, now])
  return (
    <section aria-label="Fitness">
      <div className="pg-shelf-head">
        <h2>Getting fitter</h2>
      </div>
      <a href={href('fitness')} className="pg-fit-door">
        <img src={ghostsUrl(light, top.past + (tall ? '-tall' : ''))} loading="lazy" alt="" />
        <h3>{top.title}</h3>
        <span>{top.text}</span>
        <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 5l7 7-7 7" />
        </svg>
      </a>
    </section>
  )
}
