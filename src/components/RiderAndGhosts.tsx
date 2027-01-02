import { useTall } from '../hooks/useTall'
import type { Daylight } from '../lib/daylight'
import { LEVEL_MI, type Fitness } from '../lib/fitness'
import { cleanOutfit, type Outfit } from '../lib/riderLook'

/** Who is on the road with them. `one`, `two`: that many of their past behind them. `ahead`: one riding away. */
export type PastPicture = 'none' | 'one' | 'two' | 'ahead'
export interface GhostTag {
  name: string
  fact: string
}

/** Over the head of each past rider, in shares of the picture, as scripts/fitness/shoot.cjs prints them. The farthest first. */
const TAGS: Record<'wide' | 'tall', Record<PastPicture, [number, number][]>> = {
  wide: { none: [], one: [[0.5942, 0.34]], two: [[0.5223, 0.3504], [0.5942, 0.34]], ahead: [[0.5736, 0.3]] },
  tall: { none: [], one: [[0.4608, 0.3313]], two: [[0.3048, 0.3413], [0.4608, 0.3313]], ahead: [[0.3, 0.302]] },
}
/** The rider in the picture itself. */
const PLAIN = cleanOutfit({})
// React 18 knows the attribute in lowercase only.
const FIRST = { fetchpriority: 'high' }
export const ghostsUrl = (light: Daylight, name: string) => `${import.meta.env.BASE_URL}fitness/${light}/${name}.webp`

/**
 * The rider on a climb with see-through riders of their own past on it. The
 * road and the past are one picture; the rider in their own jersey and on
 * their bike is laid over it. Their face, hair and helmet are the plain ones.
 */
export function RiderAndGhosts({ past, tags, outfit, light }: { past: PastPicture; tags: GhostTag[]; outfit: Outfit; light: Daylight }) {
  const tall = useTall()
  const end = tall ? '-tall' : ''
  const plain = outfit.kit === PLAIN.kit && outfit.bike === PLAIN.bike
  return (
    <>
      <div className="pg-fit-pic" aria-hidden>
        <div>
          <img key={end} {...FIRST} sizes="max(100vw, 160vh)" srcSet={tall ? undefined : `${ghostsUrl(light, past)} 1440w, ${ghostsUrl(light, `${past}-large`)} 2880w`} src={ghostsUrl(light, past + end)} alt="" />
          {!plain && <img className="pg-fit-rider" src={ghostsUrl(light, `rider-${outfit.kit}-${outfit.bike}${end}`)} alt="" />}
        </div>
      </div>
      <div className="pg-fit-veil" data-light={light} aria-hidden />
      {tags.length > 0 && (
        <div className="pg-fit-pic pg-fit-tags">
          <ul>
            {tags.map((t, i) => {
              const at = TAGS[tall ? 'tall' : 'wide'][past][i]
              return (
                at && (
                  <li key={t.name} data-up={(past === 'two' && i === 0) || undefined} style={{ left: `${at[0] * 100}%`, top: `${at[1] * 100}%` }}>
                    {t.name}
                    <small>{t.fact}</small>
                  </li>
                )
              )
            })}
          </ul>
        </div>
      )}
    </>
  )
}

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
