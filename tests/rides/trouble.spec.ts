import { expect, test } from '@playwright/test'
import { button, clock, connect, endRide, fakeKey, getReady, holes, METERS_PER_MILE, noErrors, num, ride, savedRide, savedRides, screen } from './rider'

/** On the first hard interval of VO2 5x3, 253 W, a minute in. */
async function onTheGas(page: Parameters<typeof screen>[0]) {
  await getReady(page)
  await page.goto('/?fake=1#/workout/vo2-5x3')
  await button(page, 'Ride this').click()
  await connect(page)
  await button(page, 'Start workout').click()
  await ride(page, 10)
  await button(page, 'Skip interval').click()
  await button(page, 'Skip interval').click()
  await ride(page, 50)
}

test('the trainer drops out, for a moment and for longer', async ({ page }) => {
  await onTheGas(page)
  const before = await screen(page)

  await test.step('5 seconds with no data', async () => {
    await fakeKey(page, 'D')
    await ride(page, 4)
    await expect(page.getByRole('status').first()).toContainText('Reconnecting')
    await ride(page, 6)
    await expect(page.getByRole('status').first()).toContainText('Connected')
  })
  const back = await screen(page)
  // The gap is not ridden: no distance and no workout time for it.
  expect(num(back.Distance) - num(before.Distance)).toBeLessThan(0.05)
  expect(clock(back.Time) - clock(before.Time)).toBeLessThanOrEqual(7)

  await test.step('40 seconds with no trainer', async () => {
    await fakeKey(page, 'X')
    await ride(page, 20)
    await expect(page.getByText('Still looking for your trainer')).toBeVisible()
    const waiting = await screen(page)
    await ride(page, 20)
    const still = await screen(page)
    expect(still.Distance).toBe(waiting.Distance)
    expect(still['Interval left']).toBe(waiting['Interval left'])
    await fakeKey(page, 'X')
    await ride(page, 15)
    await expect(page.getByRole('status').first()).toContainText('Connected')
  })
  const on = await screen(page)
  expect(on.VO2).toBe('3of 13')
  expect(Math.abs(num(on.Power) - 253), 'back at the target').toBeLessThanOrEqual(8)

  await endRide(page)
  const { samples, status } = await savedRide(page)
  expect(status).toBe('ended')
  expect(holes(samples)).toHaveLength(2)
  for (let i = 1; i < samples.length; i++) expect(samples[i].distanceM - samples[i - 1].distanceM, 'no jump in distance').toBeLessThan(40)
  noErrors(page)
})

test('the page closes in the middle of a ride, and the ride goes on', async ({ page }) => {
  await onTheGas(page)
  const before = await screen(page)
  // The browser asks first. Yes, leave.
  page.on('dialog', (d) => void d.accept())
  await page.reload()
  await ride(page, 2)
  await expect(page.getByText('Unfinished ride found')).toBeVisible()
  await button(page, 'Resume').click()
  await button(page, 'Connect to resume').click()
  await ride(page, 25)

  const after = await screen(page)
  expect(after.VO2, 'the same interval').toBe('3of 13')
  expect(num(after.Distance)).toBeGreaterThan(num(before.Distance))
  expect(num(after.Distance) - num(before.Distance)).toBeLessThan(0.2)
  expect(clock(after['Interval left'])).toBeLessThan(clock(before['Interval left']))
  expect(Math.abs(num(after.Power) - 253), 'back at the target').toBeLessThanOrEqual(8)

  await endRide(page)
  const rides = await savedRides(page)
  expect(rides, 'one ride, not two').toHaveLength(1)
  const { samples } = rides[0]
  expect(holes(samples)).toHaveLength(1)
  expect(samples[samples.length - 1].distanceM / METERS_PER_MILE).toBeCloseTo(num(after.Distance), 1)
  noErrors(page)
})
