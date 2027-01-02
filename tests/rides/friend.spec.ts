import { expect, test, type Page } from '@playwright/test'
import { button, clock, endRide, fakeKey, getReady, holdClock, holes, mean, noErrors, num, ride, savedRide, screen } from './rider'

/**
 * Two riders in two browsers with nothing in common but the link. The stand-in
 * for Supabase (scripts/supabase-mock.js) passes a room's messages between tabs
 * of one browser; here they go through the test, from one browser to the other.
 */
class Room {
  private pages: Page[] = []
  private busy: Promise<unknown>[] = []
  /** Everything said, as it would go over the internet. */
  said: string[] = []

  async add(page: Page) {
    this.pages.push(page)
    await page.exposeFunction('__say', (topic: string, data: unknown) => {
      this.said.push(JSON.stringify(data))
      for (const p of this.pages) {
        if (p === page) continue
        const heard = p.evaluate(([t, d]) => (window as never as Heard).__hear?.(t as string, d), [topic, data])
        // Said while the other page is loading another: nobody is there to hear it, as on the internet.
        this.busy.push(heard.catch((e: Error) => { if (!/because of a navigation/.test(e.message)) throw e }))
      }
    })
    await page.addInitScript(() => {
      const Tabs = window.BroadcastChannel
      const open = new Map<string, { onmessage: ((e: { data: unknown }) => void) | null }>()
      const w = window as never as Heard
      w.__hear = (topic, data) => open.get(topic)?.onmessage?.({ data })
      window.BroadcastChannel = function (topic: string) {
        if (!topic.startsWith('together:')) return new Tabs(topic)
        const ch = { onmessage: null, postMessage: (data: unknown) => void w.__say(topic, data), close: () => void open.delete(topic) }
        open.set(topic, ch)
        return ch
      } as never
    })
  }

  /** Both ride on. A quarter of a second at a time, and what each says has arrived before the next. */
  async ride(seconds: number) {
    for (let i = 0; i < seconds * 4; i++) {
      await Promise.all(this.pages.map((p) => ride(p, 0.25)))
      await Promise.all(this.busy.splice(0))
    }
  }
}
interface Heard {
  __hear: (topic: string, data: unknown) => void
  __say: (topic: string, data: unknown) => Promise<void>
}

const profile = (ftpW: number) => ({ 'ww.profile': JSON.stringify({ riderLb: 180, bikeLb: 18, position: 'hoods', ftpW }) })

/** Type a name, an email and a password, then the code from the email. */
async function signUp(page: Page, name: string, email: string) {
  await page.getByLabel('Your name').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('a long password')
  await page.locator('button[type=submit]').click()
  await page.getByLabel('Code from the email').fill('123456')
  await button(page, 'Confirm').click()
}

test('two browsers ride together', async ({ browser }) => {
  const room = new Room()
  const [host, guest] = await Promise.all([browser.newContext(), browser.newContext()].map(async (c) => (await c).newPage()))
  await getReady(host, { seed: 1, saved: profile(280) })
  await getReady(guest, { seed: 2, saved: profile(180) })
  await room.add(host)
  await room.add(guest)

  const link = await test.step('the host signs up, picks a ride and gets a link', async () => {
    await host.goto('/?fake=1#/signup')
    await signUp(host, 'Ana', 'ana@example.com')
    await expect(host).not.toHaveURL(/signup/)
    await host.goto('/?fake=1#/workout/endurance-60')
    await button(host, 'Ride with a friend').click()
    const shown = host.locator('.pg-link span')
    await expect(shown).toBeVisible()
    return (await shown.getAttribute('title')) as string
  })
  expect(link).toMatch(/\/with\/#[a-z2-7]{26}$/)

  await test.step('the friend opens it, signs up and is back at the invite', async () => {
    // The link itself goes to the invite. Then the same page, with the fake trainer.
    await guest.goto(link)
    await expect(guest).toHaveURL(/#\/with\//)
    await guest.goto(`/?fake=1#/with/${link.split('#')[1]}`)
    await expect(guest.getByRole('heading', { name: 'Ride with Ana' })).toBeVisible()
    await button(guest, 'Create free account').click()
    await signUp(guest, 'Ben', 'ben@example.com')
    await expect(guest.getByRole('heading', { name: 'Ride with Ana' })).toBeVisible()
    await button(guest, 'Join the ride').click()
  })
  await button(host, 'To the start line').click()

  await test.step('both connect, and only the host can start', async () => {
    await Promise.all([holdClock(host), holdClock(guest)])
    for (const p of [host, guest]) await button(p, 'Connect').click()
    await room.ride(12)
    await expect(host.getByText('You and Ben')).toBeVisible()
    await expect(guest.getByText('You are ready. Ana starts the ride')).toBeVisible()
    await expect(button(guest, 'Start workout')).toBeDisabled()
    await button(host, 'Start workout').click()
    await room.ride(2)
    await expect(guest.getByText(/Starting in/)).toBeVisible()
    await room.ride(3)
  })

  /** Side by side, each at their own watts. */
  const beside = async (feet: number) => {
    const [a, b] = await Promise.all([screen(host), screen(guest)])
    expect(Math.abs(num(a.Distance) - num(b.Distance)) * 5280, `${a.Distance} and ${b.Distance} mi`).toBeLessThanOrEqual(feet)
    return [a, b]
  }

  await test.step('side by side, each with targets for their own FTP', async () => {
    for (let i = 0; i < 4; i++) {
      await room.ride(30)
      const [a, b] = await beside(106)
      expect(Math.abs(num(a.Speed) - num(b.Speed))).toBeLessThan(2.5)
      expect(Math.abs(num(a.Target) / num(b.Target) - 280 / 180)).toBeLessThan(0.03)
      for (const s of [a, b]) expect(Math.abs(num(s.Power) - num(s.Target))).toBeLessThanOrEqual(8)
      expect(Math.abs(clock(a.Time) - clock(b.Time))).toBeLessThanOrEqual(1)
    }
    const row = (await guest.getByRole('region', { name: 'Riding with a friend' }).textContent()) ?? ''
    expect(row).toContain('You and Ana')
    expect(Math.abs(Number(/(\d+) W/.exec(row)?.[1]) - num((await screen(host)).Power)), row).toBeLessThanOrEqual(12)
  })

  await test.step('the friend stops: the host rides on, and they meet again', async () => {
    const then = num((await screen(host)).Distance)
    await fakeKey(guest, 'S')
    await room.ride(20)
    await expect(host.getByText('Stopped')).toBeVisible()
    expect(num((await screen(host)).Distance) - then).toBeGreaterThan(0.05)
    await fakeKey(guest, 'S')
    await room.ride(25)
    await expect(host.getByText(/With you/)).toBeVisible()
  })

  await test.step('the internet goes for 15 seconds: both rides go on', async () => {
    const then = await Promise.all([screen(host), screen(guest)])
    await guest.evaluate(() => void ((window as never as { __cut: boolean }).__cut = true))
    await room.ride(15)
    await expect(host.getByText('Not here now')).toBeVisible()
    const now = await Promise.all([screen(host), screen(guest)])
    now.forEach((s, i) => expect(clock(s.Time) - clock(then[i].Time)).toBeGreaterThanOrEqual(14))
    await guest.evaluate(() => void ((window as never as { __cut: boolean }).__cut = false))
    await room.ride(20)
    await expect(host.getByText(/With you/)).toBeVisible()
  })

  await test.step('the host ends, the friend rides on alone, and both rides are saved', async () => {
    await endRide(host)
    await room.ride(5)
    await expect(guest.getByText('Finished').or(guest.getByText('Not here now'))).toBeVisible()
    await room.ride(10)
    await endRide(guest)
    const [a, b] = [await savedRide(host), await savedRide(guest)]
    expect(a).toMatchObject({ status: 'ended', workoutId: 'endurance-60' })
    expect(b).toMatchObject({ status: 'ended', workoutId: 'endurance-60' })
    // The host never stopped: not one second is missing, whatever the friend or the internet did.
    expect(holes(a.samples)).toEqual([])
    expect(holes(b.samples)).toHaveLength(1)
    const watts = (r: typeof a) => mean(r.samples.slice(30, 120).map((s) => s.powerW))
    expect(watts(a) / watts(b)).toBeGreaterThan(1.4)
  })

  await test.step('nothing private was sent', async () => {
    expect(room.said.length).toBeGreaterThan(200)
    const all = room.said.join('\n')
    for (const word of ['example.com', 'riderLb', 'weight', 'heart', 'bpm', 'token']) expect(all).not.toContain(word)
  })
  noErrors(host)
  noErrors(guest)
})
