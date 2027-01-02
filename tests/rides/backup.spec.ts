import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { button, connect, endRide, getReady, noErrors, ride, savedRides, type SavedRide } from './rider'

/** A ride without what belongs to one browser: its own row numbers. */
const plain = (r: SavedRide) => ({
  startedAt: r.startedAt,
  endedAt: r.endedAt,
  name: r.name,
  origin: r.origin,
  ftpW: r.ftpW,
  courseId: r.courseId,
  workoutId: r.workoutId,
  samples: r.samples.map(({ rideId: _, ...s }) => s),
})

const restore = (page: Page, name: string, text: string) =>
  page.getByLabel('Backup file to restore').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) })

test('back up, then restore in a browser with nothing in it', async ({ page, browser }) => {
  await getReady(page, { saved: { 'ww.profile': JSON.stringify({ riderLb: 171, bikeLb: 17, position: 'aero', ftpW: 243 }) } })
  // A road of the rider's own, to ride on and to carry over.
  await page.goto('/?fake=1#/profile/files')
  const gpx = (await readFile('public/courses/test-hills.gpx', 'utf8')).replaceAll('Test Hills', 'My Own Loop')
  const [pick] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Import GPX').click()])
  await pick.setFiles({ name: 'loop.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx) })
  await expect(page.getByText('My Own Loop')).toBeVisible()

  await page.goto('/?fake=1#/workout/test-intervals')
  await page.getByRole('radio', { name: /My Own Loop/ }).click()
  await button(page, 'Ride this').click()
  await connect(page)
  await button(page, 'Heart rate').or(page.getByRole('button', { name: 'Connect a heart rate sensor' })).click()
  await button(page, 'Start workout').click()
  await ride(page, 118)
  await endRide(page)
  const before = await savedRides(page)
  expect(before).toHaveLength(1)
  expect(before[0].samples.length).toBeGreaterThan(100)
  expect(before[0].samples.filter((s) => s.heartRateBpm).length).toBeGreaterThan(90)

  await page.goto('/?fake=1#/profile/data')
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Back up').first().click()])
  const text = await readFile(await file.path(), 'utf8')
  await expect(page.getByText('Backed up 1 ride, 1 course and 0 workouts.')).toBeVisible()
  noErrors(page)

  const other = await (await browser.newContext()).newPage()
  await getReady(other)
  await other.goto('/?fake=1#/profile/data')

  await test.step('a damaged file changes nothing', async () => {
    await restore(other, 'half.json', text.slice(0, text.length / 2))
    await expect(other.getByText(/the file is damaged\. Nothing was changed\./)).toBeVisible()
    const bad = JSON.parse(text)
    bad.rides[0].samples.powerW[5] = 'lots'
    await restore(other, 'bad.json', JSON.stringify(bad))
    await expect(other.getByText(/the file is damaged\. Nothing was changed\./)).toBeVisible()
    expect(await savedRides(other)).toEqual([])
  })

  await test.step('every second comes back as it was', async () => {
    await restore(other, file.suggestedFilename(), text)
    await expect(other.getByText(/Restored 1 ride, 1 course and 0 workouts\./)).toBeVisible()
    expect((await savedRides(other)).map(plain)).toEqual(before.map(plain))
    expect(await other.evaluate(() => JSON.parse(localStorage.getItem('ww.profile') ?? '{}'))).toMatchObject({ riderLb: 171, bikeLb: 17, position: 'aero', ftpW: 243 })
  })

  await test.step('the same file again adds nothing', async () => {
    await restore(other, file.suggestedFilename(), text)
    await expect(other.getByText(/Restored 0 rides, 0 courses and 0 workouts\. 2 items already here/)).toBeVisible()
    expect(await savedRides(other)).toHaveLength(1)
  })

  await test.step('the ride opens, and its road is there to ride', async () => {
    await other.goto('/?fake=1#/rides/1')
    await expect(other.getByText('My Own Loop').first()).toBeVisible()
    await other.goto('/?fake=1#/workout/free-ride')
    await expect(other.getByRole('radio', { name: /My Own Loop/ })).toBeVisible()
  })
  noErrors(other)
})
