/**
 * What a test rider can do: get on, press buttons, ride for a while, stop
 * pedaling, and read the screen. And what was saved, read straight from the
 * browser's database, not through the app's own code.
 *
 * Time is Playwright's clock, held still and moved on by `ride`. Every timer
 * in the page runs, in order, as it would on the bike, so an hour's ride takes
 * about a minute and goes the same way each time.
 */
import { expect, type Page } from '@playwright/test'

/** A Monday morning. */
const MORNING = new Date('2027-01-04T10:00:00-07:00')

interface Setup {
  /** What the browser already has saved, by localStorage key. */
  saved?: Record<string, string>
  /** Makes two riders' wobble differ. */
  seed?: number
  /** World draws the 3D road. Every test but one rides on Numbers, which needs no graphics card. */
  view?: 'numbers' | 'world'
}

/** Errors the page threw, by page. A ride that looks fine and throws is not fine. */
const thrown = new WeakMap<Page, string[]>()

/** Before the first page load. */
export async function getReady(page: Page, { saved = {}, seed = 1, view = 'numbers' }: Setup = {}): Promise<void> {
  const errors: string[] = []
  thrown.set(page, errors)
  page.on('pageerror', (e) => errors.push(e.message))
  // The map services are not this app's to test, and a test run must not lean on them.
  await page.route(/^https?:\/\/(?!localhost)/, (r) => r.abort())
  await page.clock.install({ time: MORNING })
  await page.addInitScript(
    ({ saved, seed, view }) => {
      // The fake rider's wobble, the same in every run.
      let n = seed
      Math.random = () => {
        n = (n + 0x6d2b79f5) | 0
        let t = Math.imul(n ^ (n >>> 15), 1 | n)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      for (const [k, v] of Object.entries({ 'ww.rideView': view, ...saved })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v)
    },
    { saved, seed, view },
  )
}

export function noErrors(page: Page): void {
  expect(thrown.get(page), 'errors thrown in the page').toEqual([])
}

/** From here on time moves only when the test rides. */
export async function holdClock(page: Page): Promise<void> {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
}

/** Ride on for this many seconds. */
export async function ride(page: Page, seconds: number): Promise<void> {
  await page.clock.runFor(seconds * 1000)
}

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

/** Press Connect and let the fake rider get on: 3 seconds of nothing, then up to speed. */
export async function connect(page: Page): Promise<void> {
  await holdClock(page)
  await button(page, 'Connect').click()
  await ride(page, 12)
  await expect(page.getByRole('status').first()).toContainText('Not recording')
}

/** End Ride, then Confirm end. Lands on the finish screen. */
export async function endRide(page: Page): Promise<void> {
  await button(page, 'End Ride').click()
  await button(page, 'Confirm end').click()
  // The ride is over: time runs by itself again, for the page that opens.
  await page.clock.resume()
  await finished(page)
}

/** The finish screen is up: a ride's summary, or a test's own finish. The Ride tab says "Ride saved" too, for a moment on the way. */
export async function finished(page: Page, timeout?: number): Promise<void> {
  await expect(page).toHaveURL(/#\/rides\/\d+$/, { timeout })
  await expect(page.getByRole('region', { name: /^(Ride summary|Your test)$/ })).toBeVisible({ timeout })
}

/** One key of the fake trainer (see fakeTrainer.ts): S stops or starts pedaling, C low cadence, D drops data, X loses the trainer. */
export const fakeKey = (page: Page, key: 'S' | 'C' | 'D' | 'X') => page.keyboard.press(key)

/** Every number on the Numbers screen by its label, as text: { Power: '253W', Distance: '4.66mi', ... }. */
export function screen(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const out: Record<string, string> = {}
    for (const label of document.querySelectorAll('main .ww-label')) {
      // The number beside a label is in the nearest box that holds one.
      let box = label.parentElement
      while (box && box.tagName !== 'SECTION' && !box.querySelector('.ww-num')) box = box.parentElement
      const nums = box && box.tagName !== 'SECTION' ? box.querySelectorAll('.ww-num') : []
      const name = (label.textContent ?? '').trim()
      if (nums.length === 1 && name && !(name in out)) out[name] = (nums[0].textContent ?? '').trim()
    }
    return out
  })
}

/** The number in a shown value: '1,204ft' is 1204. */
export const num = (shown: string | undefined): number => Number.parseFloat((shown ?? '').replace(/,/g, ''))

/** '1:02:03' or '4:05' in seconds. */
export const clock = (shown: string | undefined): number => (shown ?? '').split(':').reduce((a, x) => a * 60 + Number(x), 0)

export interface Sample {
  rideId: number
  t: number
  powerW: number
  cadenceRpm: number
  speedMps: number
  distanceM: number
  courseM?: number
  altitudeM?: number
  lap?: number
  workoutS?: number
  pausedMs?: number
  heartRateBpm?: number
}

export interface SavedRide {
  id: number
  startedAt: number
  endedAt?: number
  status: string
  name?: string
  origin?: string
  ftpW?: number
  courseId?: string
  workoutId?: string
  samples: Sample[]
}

/** Every ride this browser has saved, oldest first. */
export function savedRides(page: Page): Promise<SavedRide[]> {
  return page.evaluate(async () => {
    const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => no(r.error))))
    const db = await done(indexedDB.open('weem-watts'))
    const tx = db.transaction(['rides', 'samples'])
    const rides = (await done(tx.objectStore('rides').getAll())) as SavedRide[]
    const samples = (await done(tx.objectStore('samples').getAll())) as Sample[]
    db.close()
    return rides.sort((a, b) => a.startedAt - b.startedAt).map((r) => ({ ...r, samples: samples.filter((s) => s.rideId === r.id).sort((a, b) => a.t - b.t) }))
  })
}

/** The one ride saved. */
export async function savedRide(page: Page): Promise<SavedRide> {
  const rides = await savedRides(page)
  expect(rides, 'rides saved').toHaveLength(1)
  return rides[0]
}

export const mean = (v: number[]): number => v.reduce((a, x) => a + x, 0) / v.length

/** Seconds between neighbors that are not 1: where a saved ride has holes. */
export function holes(samples: Sample[]): number[] {
  return samples.slice(1).flatMap((s, i) => (s.t - samples[i].t === 1000 ? [] : [(s.t - samples[i].t) / 1000]))
}

export const METERS_PER_MILE = 1609.344
