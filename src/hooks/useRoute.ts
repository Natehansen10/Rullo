import { useSyncExternalStore } from 'react'

/**
 * Screens, switched by the URL hash so no router or server config is needed.
 * `builder` is the workout builder: a side trip from the Workout tab, not a tab of its own.
 * Home is `#/`, and anything unknown (no hash, an old link): the app opens there.
 * The Ride tab was `#/` until the Home tab took it (Nov 20, 2026).
 */
export const ROUTES = ['home', 'ride', 'workout', 'profile', 'builder', 'summary', 'privacy', 'with', 'login', 'signup', 'reset', 'welcome', 'start'] as const
export type Route = (typeof ROUTES)[number]

const HASH: Record<Route, string> = {
  home: '#/',
  ride: '#/ride',
  workout: '#/workout',
  profile: '#/profile',
  builder: '#/workout/build',
  summary: '#/rides',
  // What an account keeps and who sees it. Linked from the Account section; not a tab.
  privacy: '#/privacy',
  // A friend's invite: `#/with/<code>`. Opened from a link, not a tab.
  with: '#/with',
  // The login page (Dec 28, 2026): one page, three ways in. Not tabs. The landing page links here.
  login: '#/login',
  signup: '#/signup',
  reset: '#/reset',
  // The landing page (Dec 28, 2026). A new visitor to the bare address is sent here (Root.tsx).
  welcome: '#/welcome',
  // Setting up a ride, one decision at a time (Dec 28, 2026): `#/start/<step>`. Not a tab.
  start: '#/start',
}
const INVITE = /^#\/with\/([a-z2-7]{26})$/
/** One finished ride's summary: `#/rides/12`. A side trip from Home, not a tab of its own. */
const SUMMARY = /^#\/rides\/(\d+)$/
/**
 * The Profile tab: `#/profile` is the rider's own page, and each group of
 * settings behind it has an address (`#/profile/data`). An unknown one is the first.
 */
export const PROFILE_SECTIONS = ['overview', 'numbers', 'account', 'riders', 'files', 'data'] as const
export type ProfileSection = (typeof PROFILE_SECTIONS)[number]
const PROFILE = /^#\/profile(?:\/([a-z]+))?$/

/**
 * The steps of setting up a ride. The first four are a new rider's, once. `#/start` alone
 * picks where to begin. Each step is an address, so the browser's Back goes one step back.
 */
export const START_STEPS = ['name', 'weight', 'ftp', 'trainer', 'again', 'road', 'workout', 'riders', 'settings'] as const
export type StartStep = (typeof START_STEPS)[number]
const START = /^#\/start(?:\/([a-z]+))?$/

function current(): Route {
  const h = window.location.hash
  if (SUMMARY.test(h)) return 'summary'
  if (h === HASH.privacy) return 'privacy'
  if (INVITE.test(h)) return 'with'
  if (h === HASH.login) return 'login'
  if (h === HASH.signup) return 'signup'
  if (h === HASH.reset) return 'reset'
  if (h === HASH.welcome) return 'welcome'
  if (START.test(h)) return 'start'
  return h === HASH.ride ? 'ride' : h === HASH.workout ? 'workout' : PROFILE.test(h) ? 'profile' : h === HASH.builder ? 'builder' : 'home'
}

function subscribe(fn: () => void) {
  window.addEventListener('hashchange', fn)
  return () => window.removeEventListener('hashchange', fn)
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, current)
}

export function isRoute(r: Route): boolean {
  return current() === r
}

export function href(r: Route): string {
  return HASH[r]
}

export function go(r: Route): void {
  window.location.hash = HASH[r].slice(1)
}

/** The ride a summary link points at, or null on any other screen. */
function summaryId(): number | null {
  const m = SUMMARY.exec(window.location.hash)
  return m ? Number(m[1]) : null
}

export function useSummaryId(): number | null {
  return useSyncExternalStore(subscribe, summaryId)
}

export function summaryHref(rideId: number): string {
  return `${HASH.summary}/${rideId}`
}

export function goSummary(rideId: number): void {
  window.location.hash = summaryHref(rideId).slice(1)
}

/** The code in a friend's link, or null on any other screen. */
export function useInviteCode(): string | null {
  return useSyncExternalStore(subscribe, () => INVITE.exec(window.location.hash)?.[1] ?? null)
}

function profileSection(): ProfileSection {
  const name = PROFILE.exec(window.location.hash)?.[1]
  return PROFILE_SECTIONS.find((p) => p === name) ?? 'overview'
}

/** The section of the Profile tab the address names. */
export function useProfileSection(): ProfileSection {
  return useSyncExternalStore(subscribe, profileSection)
}

export function profileHref(section: ProfileSection): string {
  return section === 'overview' ? HASH.profile : `${HASH.profile}/${section}`
}

export function goProfile(section: ProfileSection): void {
  window.location.hash = profileHref(section).slice(1)
}

function startStep(): StartStep | null {
  const name = START.exec(window.location.hash)?.[1]
  return START_STEPS.find((x) => x === name) ?? null
}

/** The step of the ride setup the address names, or null to begin wherever this rider should. */
export function useStartStep(): StartStep | null {
  return useSyncExternalStore(subscribe, startStep)
}

/** `replace`: the step the setup itself chose, so Back does not land on the choosing. */
export function goStart(step: StartStep, replace = false): void {
  const to = `${HASH.start}/${step}`
  if (replace) window.location.replace(to)
  else window.location.hash = to.slice(1)
}
