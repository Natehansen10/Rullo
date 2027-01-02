import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { readFit } from './fit'
import { button, clock, connect, endRide, fakeKey, getReady, holes, mean, METERS_PER_MILE, noErrors, num, ride, savedRide, screen, type Sample } from './rider'

/**
 * VO2 5x3 at an FTP of 220 W, written out by hand so a change to the workout
 * code cannot change what is expected of it: seconds, watts at the start, watts at the end.
 */
const VO2_5X3: [name: string, s: number, from: number, to: number][] = [
  ['Warm-up', 600, 110, 165],
  ['Easy', 120, 121, 121],
  ...Array.from({ length: 5 }).flatMap((): [string, number, number, number][] => [
    ['VO2', 180, 253, 253],
    ['Recover', 180, 110, 110],
  ]),
  ['Cool-down', 600, 121, 99],
]

test('a full ERG workout, from Start to the file', async ({ page }) => {
  await getReady(page)
  await page.goto('/?fake=1#/workout/vo2-5x3')
  await button(page, 'Ride this').click()
  await connect(page)

  await test.step('nothing counts before Start', async () => {
    const s = await screen(page)
    expect(num(s.Power)).toBeGreaterThan(0)
    expect(num(s.Distance)).toBe(0)
    expect(clock(s.Time)).toBe(0)
  })

  await button(page, 'Start workout').click()
  let rode = 0
  let before = { mi: 0, s: 0 }
  for (const [i, [name, dur, from, to]] of VO2_5X3.entries()) {
    await test.step(`${i + 1}. ${name}, ${from} W`, async () => {
      // Half way, and then to just short of the change, so a wrong boundary shows.
      for (const at of [dur / 2, dur - 3]) {
        const start = VO2_5X3.slice(0, i).reduce((a, x) => a + x[1], 0)
        await ride(page, start + at - rode)
        rode = start + at
        const s = await screen(page)
        const want = from + (to - from) * (at / dur)
        expect(s[name], 'the interval').toBe(`${i + 1}of ${VO2_5X3.length}`)
        expect(Math.abs(num(s.Target) - want), `target ${s.Target}, not ${want}`).toBeLessThanOrEqual(1)
        expect(Math.abs(num(s.Power) - want), `power ${s.Power} at a target of ${want}`).toBeLessThanOrEqual(8)
        expect(Math.abs(clock(s['Interval left']) - (dur - at))).toBeLessThanOrEqual(1)
        expect(Math.abs(clock(s.Time) - rode)).toBeLessThanOrEqual(1)
        if (at === dur / 2) expect(num(s.Next) || null).toBe(VO2_5X3[i + 1]?.[2] ?? null)
        // Forward, at a speed a rider could be doing at these watts on a flat road.
        const mph = (num(s.Distance) - before.mi) / ((rode - before.s) / 3600)
        expect(mph).toBeGreaterThan(14)
        expect(mph).toBeLessThan(26)
        before = { mi: num(s.Distance), s: rode }
      }
    })
  }

  await ride(page, 6)
  await expect(page.getByText('Workout complete')).toBeVisible()
  const last = await screen(page)
  const [file] = await Promise.all([page.waitForEvent('download'), endRide(page)])

  const saved = await savedRide(page)
  await test.step('the saved ride is the ride that was ridden', async () => {
    expect(saved).toMatchObject({ status: 'ended', name: 'VO2 5x3', workoutId: 'vo2-5x3', origin: 'fake', ftpW: 220 })
    const all = saved.samples
    expect(holes(all)).toEqual([])
    expect(Math.abs(all.length - clock(last.Time))).toBeLessThanOrEqual(2)
    expect(all[all.length - 1].distanceM / METERS_PER_MILE).toBeCloseTo(num(last.Distance), 1)
    for (const [i, [name, dur, from, to]] of VO2_5X3.entries()) {
      const lap = all.filter((x) => x.lap === i)
      // The last one also holds the seconds after the workout was done.
      if (i < VO2_5X3.length - 1) expect(Math.abs(lap.length - dur), `${name} ${i + 1} lasted ${lap.length} s`).toBeLessThanOrEqual(2)
      expect(Math.abs(mean(lap.map((x) => x.powerW)) - (from + to) / 2), `${name} ${i + 1} average`).toBeLessThanOrEqual(4)
    }
  })

  await test.step('the FIT file says the same', async () => {
    expect(file.suggestedFilename()).toMatch(/\.fit$/)
    const fit = readFit(await readFile(await file.path()))
    const records = fit.filter((m) => m.kind === 20)
    expect(records.length).toBe(saved.samples.length)
    expect(records.map((m) => m.f[7])).toEqual(saved.samples.map((x) => x.powerW))
    // Distance in centimeters, speed in millimeters a second: every one, since Strava reads these and not the total.
    const off = (field: number, want: (x: Sample) => number) => records.filter((m, i) => Math.abs(m.f[field] - want(saved.samples[i])) > 1)
    expect(off(5, (x) => x.distanceM * 100), 'distances').toEqual([])
    expect(off(6, (x) => x.speedMps * 1000), 'speeds').toEqual([])
    expect(fit.filter((m) => m.kind === 19)).toHaveLength(VO2_5X3.length)
    const session = fit.find((m) => m.kind === 18)?.f ?? {}
    expect(session[8] / 1000).toBe(saved.samples.length)
    expect(session[9] / 100).toBeCloseTo(saved.samples[saved.samples.length - 1].distanceM, 1)
  })
  noErrors(page)
})

test('stopping, skipping and turning a workout down', async ({ page }) => {
  await getReady(page)
  await page.goto('/?fake=1#/workout/vo2-5x3')
  await button(page, 'Ride this').click()
  await connect(page)
  await button(page, 'Start workout').click()
  await ride(page, 10)
  // Past the warm-up and the easy minutes, into the first hard one.
  await button(page, 'Skip interval').click()
  await button(page, 'Skip interval').click()
  await ride(page, 60)
  const hard = await screen(page)
  expect(hard.VO2).toBe('3of 13')
  expect(Math.abs(num(hard.Power) - 253)).toBeLessThanOrEqual(8)

  await test.step('stopping pauses everything', async () => {
    await fakeKey(page, 'S')
    await ride(page, 8)
    await expect(page.getByRole('status').first()).toContainText('Paused')
    const stopped = await screen(page)
    await ride(page, 60)
    const still = await screen(page)
    for (const k of ['Time', 'Distance', 'Interval left', 'Workout left']) expect(still[k], k).toBe(stopped[k])
    // Back to where the pedals stopped, not where the pause was noticed.
    expect(clock(stopped.Time) - clock(hard.Time)).toBeLessThanOrEqual(2)
    await expect(page.getByText('Released until 60 rpm.').or(page.getByText('Paused. Pedal to resume.')).first()).toBeVisible()
  })

  await test.step('pedaling goes on, eased in', async () => {
    await fakeKey(page, 'S')
    const felt: number[] = []
    await page.getByRole('radio', { name: '1s' }).click()
    for (let i = 0; i < 20; i++) {
      await ride(page, 1)
      felt.push(num((await screen(page)).Power))
    }
    await expect(page.getByRole('status').first()).toContainText('Connected')
    // Full load only once the legs are turning, and there within 15 seconds.
    expect(Math.max(...felt.slice(0, 4))).toBeLessThan(220)
    expect(Math.abs(felt[19] - 253)).toBeLessThanOrEqual(8)
    const on = await screen(page)
    expect(clock(on.Time) - clock(hard.Time)).toBeGreaterThanOrEqual(16)
    expect(clock(on.Time) - clock(hard.Time)).toBeLessThanOrEqual(23)
  })

  await test.step('turning it down moves every target', async () => {
    for (let i = 0; i < 2; i++) await page.keyboard.press('-')
    await ride(page, 8)
    const s = await screen(page)
    expect(num(s.Target)).toBe(228)
    expect(num(s.Next)).toBe(99)
    expect(Math.abs(num(s.Power) - 228)).toBeLessThanOrEqual(8)
  })

  await endRide(page)
  const { samples } = await savedRide(page)
  // One hole, where the rider stood still, and no seconds of standing still saved.
  expect(holes(samples)).toHaveLength(1)
  expect(holes(samples)[0]).toBeGreaterThan(60)
  expect(samples.filter((x) => x.powerW === 0 && x.cadenceRpm === 0)).toEqual([])
  // And no road for the seconds of rolling before the pause was noticed.
  const back = samples.findIndex((x, i) => i > 0 && x.t - samples[i - 1].t > 1000)
  expect(samples[back].distanceM - samples[back - 1].distanceM).toBeLessThan(samples[back - 1].speedMps * 1.5)
  noErrors(page)
})
