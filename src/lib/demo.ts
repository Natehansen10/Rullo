/**
 * The demo ride: `/?demo=1#/ride`, linked from the landing page. The real app
 * with a pretend rider on a pretend trainer, so a visitor can try the ride
 * with nothing plugged in.
 *
 * It must never touch the visitor's own data. Before any other code of the app
 * runs, the page's storage is swapped for one in memory, rides are saved in a
 * database of their own that is emptied each time, and accounts are off.
 * Leaving the demo is a full page load, which puts all of that back.
 */
export const isDemo = (): boolean => new URLSearchParams(window.location.search).get('demo') === '1'

/** The rides made in a demo. Never the rider's own database. */
export const DEMO_DB = 'rullo-demo'

class MemoryStorage implements Storage {
  private readonly m = new Map<string, string>()
  get length() {
    return this.m.size
  }
  clear = () => this.m.clear()
  getItem = (k: string) => this.m.get(k) ?? null
  key = (i: number) => [...this.m.keys()][i] ?? null
  removeItem = (k: string) => void this.m.delete(k)
  setItem = (k: string, v: string) => void this.m.set(k, String(v))
}

/** Call before the app's code is loaded. Throws if the page's storage cannot be swapped: then there is no demo. */
export function startDemo(): void {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    const mine = new MemoryStorage()
    Object.defineProperty(window, name, { value: mine, configurable: true })
    if (window[name] !== mine) throw new Error('The demo could not be kept apart from your own rides.')
  }
  // The demo's own bar is drawn on the dark world.
  localStorage.setItem('ww.appearance', 'dark')
  try {
    indexedDB.deleteDatabase(DEMO_DB)
  } catch {
    // No database here: the demo ride is just not saved.
  }
}

/** Out of the demo, to a page of the real app. */
export function leaveDemo(hash: string): void {
  window.location.replace(`${window.location.pathname}${hash}`)
}
