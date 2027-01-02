import { expect, test } from '@playwright/test'
import { button, clock, connect, endRide, fakeKey, getReady, holes, METERS_PER_MILE, noErrors, num, ride, savedRide, screen } from './rider'

/**
 * Test Hills, from scripts/make-test-hills.mjs: miles, and the grade in %.
 * The climb is 1.5 miles at 6%. At the usual hill feel of 50% the trainer gets half the grade, and nothing downhill.
 */
const HILLS: [what: string, fromMi: number, toMi: number, gradePct: number][] = [
  ['the flat start', 0, 1, 0],
  ['the main climb', 2, 3.5, 6],
  ['the long descent', 4, 5.5, -5],
  ['the steep kicker', 8.3, 8.8, 8],
  ['the last descent', 8.8, 9.55, -6],
]
const LENGTH_MI = 12
/** What those hills and the rollers add up to, in feet. */
const CLIMB_FT = 969

test('a course with hills, start to finish', async ({ page }) => {
  await getReady(page)
  await page.goto('/?fake=1#/workout/free-ride')
  await page.getByRole('radio', { name: /Test Hills/ }).click()
  await button(page, 'Ride this').click()
  await connect(page)
  await button(page, 'Start ride').click()

  const seen: { mi: number; grade: number; trainer: number; watts: number; mph: number; ft: number; climbed: number }[] = []
  let s = await screen(page)
  // A reading every 10 seconds of riding, until the road runs out.
  for (let i = 0; i < 500 && num(s['To go']) > 0; i++) {
    await ride(page, 10)
    s = await screen(page)
    const sent = (await page.getByText(/Hill feel · trainer/).textContent()) ?? ''
    seen.push({
      mi: num(s.Distance),
      grade: num(s.Grade),
      trainer: Number(/trainer ([\d.]+)%/.exec(sent)?.[1]),
      watts: num(s.Power),
      mph: num(s.Speed),
      ft: num(s.Elevation),
      climbed: num(s.Climbed),
    })
  }
  // '0.0 mi to go' is rounded: the last few yards.
  await ride(page, 20)
  s = await screen(page)
  const avg = (rows: typeof seen, k: keyof (typeof seen)[number]) => rows.reduce((a, r) => a + r[k], 0) / rows.length

  for (const [what, from, to, grade] of HILLS) {
    await test.step(what, async () => {
      // Clear of both ends, where one hill runs into the next.
      const on = seen.filter((r) => r.mi > from + 0.1 && r.mi < to - 0.08)
      expect(on.length, 'readings on it').toBeGreaterThan(2)
      expect(Math.abs(avg(on, 'grade') - grade), `grade ${avg(on, 'grade')}`).toBeLessThan(0.7)
      expect(Math.abs(avg(on, 'trainer') - Math.max(0, grade / 2)), `trainer ${avg(on, 'trainer')}%`).toBeLessThan(0.4)
    })
  }
  const climb = seen.filter((r) => r.mi > 2.1 && r.mi < 3.4)
  const flat = seen.filter((r) => r.mi > 0.3 && r.mi < 0.9)
  const down = seen.filter((r) => r.mi > 4.3 && r.mi < 5.4)
  await test.step('the hills are felt, and change the speed', async () => {
    expect(avg(climb, 'watts')).toBeGreaterThan(avg(flat, 'watts') + 80)
    expect(avg(climb, 'mph')).toBeLessThan(avg(flat, 'mph') - 5)
    expect(avg(down, 'mph')).toBeGreaterThan(avg(flat, 'mph') + 8)
  })

  await test.step('the finish', async () => {
    await expect(page.getByText('Course complete')).toBeVisible()
    expect(Math.abs(num(s.Distance) - LENGTH_MI)).toBeLessThan(0.2)
    // A loop: back at the height it started from, having climbed what the road climbs.
    expect(Math.abs(num(s.Elevation) - seen[0].ft)).toBeLessThan(15)
    expect(Math.abs(num(s.Climbed) - CLIMB_FT) / CLIMB_FT, `climbed ${s.Climbed}`).toBeLessThan(0.1)
  })

  await endRide(page)
  const saved = await savedRide(page)
  expect(saved).toMatchObject({ status: 'ended', courseId: 'test-hills', name: 'Test Hills' })
  expect(holes(saved.samples)).toEqual([])
  const last = saved.samples[saved.samples.length - 1]
  expect(last.distanceM / METERS_PER_MILE).toBeCloseTo(num(s.Distance), 1)
  expect(last.courseM).toBeLessThanOrEqual(last.distanceM)
  const top = Math.max(...saved.samples.map((x) => x.altitudeM ?? 0))
  const bottom = Math.min(...saved.samples.map((x) => x.altitudeM ?? 0))
  expect((top - bottom) * 3.28084).toBeGreaterThan(450)
  noErrors(page)
})

test('stop pedaling: a climb pauses, a descent rolls on', async ({ page }) => {
  await getReady(page)
  await page.goto('/?fake=1#/workout/free-ride')
  await page.getByRole('radio', { name: /Test Hills/ }).click()
  await page.getByLabel('Start at mile').fill('3.3')
  await page.getByLabel('Start at mile').press('Enter')
  await button(page, 'Ride this').click()
  await connect(page)
  await button(page, 'Start ride').click()
  await ride(page, 20)
  const climbing = await screen(page)
  expect(num(climbing.Grade)).toBeGreaterThan(4)

  await fakeKey(page, 'S')
  await ride(page, 10)
  const stood = await screen(page)
  await expect(page.getByRole('status').first()).toContainText('Paused')
  await ride(page, 20)
  expect((await screen(page)).Distance).toBe(stood.Distance)
  await fakeKey(page, 'S')

  // Over the top, and well into the 5% down.
  let s = await screen(page)
  for (let i = 0; i < 60 && num(s.Grade) > -4; i++) {
    await ride(page, 10)
    s = await screen(page)
  }
  expect(num(s.Grade)).toBeLessThan(-4)
  await fakeKey(page, 'S')
  await ride(page, 20)
  const rolled = await screen(page)
  await expect(page.getByRole('status').first()).toContainText('Connected')
  expect(num(rolled.Power)).toBe(0)
  expect(num(rolled.Speed)).toBeGreaterThan(25)
  expect(num(rolled.Distance) - num(s.Distance)).toBeGreaterThan(0.1)
  expect(clock(rolled.Time) - clock(s.Time)).toBeGreaterThanOrEqual(19)
  noErrors(page)
})
