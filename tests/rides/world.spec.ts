import { expect, test } from '@playwright/test'
import { button, getReady, holes, noErrors, savedRide } from './rider'

/**
 * The riding world is what a rider sees first, and it has to draw and never
 * hold up the ride. In real time, since pictures are drawn in real time. There
 * is no graphics card here, so this says it draws, not that it is smooth.
 */
test('the riding world draws, and the ride counts on under it', async ({ page }) => {
  await getReady(page, { view: 'world' })
  await page.goto('/?fake=1#/workout/free-ride')
  await page.getByRole('radio', { name: /Test Hills/ }).click()
  await button(page, 'Ride this').click()
  await expect(page.getByRole('img', { name: 'The road of Test Hills' }).locator('canvas')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.ww-world-loading[data-done]')).toBeAttached({ timeout: 90_000 })
  await expect(page.getByText("The world can't be drawn right now")).toHaveCount(0)

  await button(page, 'Connect').click()
  await button(page, 'Start ride').click({ timeout: 60_000 })
  await expect(page.locator('.ww-world-time')).toHaveText(/^0:[1-5]\d$/, { timeout: 60_000 })
  await expect(page.locator('.ww-world-sofar')).toHaveText(/0\.0[1-9] mi/, { timeout: 60_000 })

  // Without a graphics card the page is slow, and Confirm end is only there for 3 seconds: both presses from inside the page.
  await page.evaluate(async () => {
    for (const name of ['End Ride', 'Confirm end']) {
      for (;;) {
        const b = [...document.querySelectorAll('button')].find((x) => x.textContent === name)
        if (b) {
          b.click()
          break
        }
        await new Promise((r) => setTimeout(r, 50))
      }
    }
  })
  await expect(page.getByText('Ride saved').first()).toBeVisible({ timeout: 60_000 })
  const { samples } = await savedRide(page)
  expect(samples.length).toBeGreaterThanOrEqual(8)
  // A slow picture can hold the page for a second or two here, so a skipped second is allowed. A repeated one is not.
  expect(holes(samples).filter((gap) => gap < 1)).toEqual([])
  noErrors(page)
})
