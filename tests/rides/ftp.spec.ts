import { expect, test } from '@playwright/test'
import { button, connect, endRide, fakeKey, getReady, mean, noErrors, num, ride, savedRide, screen } from './rider'

test('a ramp test: ride until the legs give out, then use the new FTP', async ({ page }) => {
  await getReady(page, { saved: { 'ww.profile': JSON.stringify({ riderLb: 180, bikeLb: 18, position: 'hoods', ftpW: 190 }) } })
  await page.goto('/?fake=1#/workout/ramp-test')
  await button(page, 'Ride this').click()
  await connect(page)
  await button(page, 'Start workout').click()

  // 5 minutes at 100 W, then 20 W more every minute from 120 W.
  await ride(page, 290)
  expect(num((await screen(page)).Target)).toBe(100)
  await ride(page, 10)
  for (let step = 0; step < 9; step++) {
    await ride(page, 30)
    const s = await screen(page)
    const want = 120 + step * 20
    expect(num(s.Target), `step ${step + 1}`).toBe(want)
    expect(Math.abs(num(s.Power) - want)).toBeLessThanOrEqual(8)
    await ride(page, 30)
  }

  // 300 W is too much: after 20 seconds of it the cadence falls away.
  await ride(page, 20)
  expect(num((await screen(page)).Target)).toBe(300)
  await fakeKey(page, 'C')
  await ride(page, 6)
  await test.step('the test ends by itself and the load comes off', async () => {
    const s = await screen(page)
    expect(num(s.Target)).toBe(90)
    await ride(page, 20)
    expect(num((await screen(page)).Power)).toBeLessThan(110)
  })

  const estimate = Number(/([\d]+) W/.exec((await page.getByText(/^FTP estimate/).textContent()) ?? '')?.[1])
  await endRide(page)
  const { samples } = await savedRide(page)
  await test.step('the FTP is 75% of the best minute that was really ridden', async () => {
    const ramp = samples.filter((x) => (x.lap ?? 0) >= 1 && (x.lap ?? 0) <= 30).map((x) => x.powerW)
    const best = Math.max(...ramp.slice(59).map((_, i) => mean(ramp.slice(i, i + 60))))
    expect(best).toBeGreaterThan(280)
    expect(best).toBeLessThan(295)
    expect(Math.abs(estimate - best * 0.75), `FTP ${estimate} from a best minute of ${best}`).toBeLessThanOrEqual(1.5)
  })

  await test.step('nothing changes the FTP but the press', async () => {
    const ftp = () => page.evaluate(() => JSON.parse(localStorage.getItem('ww.profile') ?? '{}').ftpW)
    expect(await ftp()).toBe(190)
    await button(page, `Use ${estimate} W`).click()
    await expect(page.getByText('Saved. Every workout now follows it.')).toBeVisible()
    expect(await ftp()).toBe(estimate)
  })

  await test.step('the next workout follows it', async () => {
    // New ride is where Confirm end was: a press in the first second is taken for a double click.
    await ride(page, 2)
    await button(page, 'New ride').click()
    await page.goto('/?fake=1#/workout/vo2-5x3')
    await expect(page.getByText(`Watts are for your FTP of ${estimate} W.`)).toBeVisible()
  })
  noErrors(page)
})
