import { useSyncExternalStore } from 'react'
import { leaveTo, previous, pushTo, replaceTo } from '../lib/nav'

/**
 * Screens, switched by the URL hash so no router or server config is needed.
 * `builder` is the workout builder: a side trip from the Workout tab, not a tab of its own.
 * Home is `#/`, and anything unknown (no hash, an old link): the app opens there.
 * The Ride tab was `#/` until the Home tab took it (Nov 20, 2026).
 */
export const ROUTES = ['home', 'ride', 'workout', 'profile', 'builder', 'summary', 'privacy', 'with', 'login', 'signup', 'reset', 'welcome', 'start', 'plan', 'road', 'training', 'fitness'] as const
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
  // Planning a road on the real map (Dec 29, 2026). A side trip, not a tab.
  plan: '#/plan',
  // A road a friend sent: `#/road/<code>`, the whole road in the address (Dec 31, 2026). Opened from a link, not a tab.
  road: '#/road',
  // Is the rider getting fitter (Jan 2, 2027). A side trip from Profile, not a tab.
  fitness: '#/fitness',
  // The training plan (Jan 2, 2027): the Plan tab. `#/plan` was taken by planning a road.
  training: '#/training',
}
/** Setting the training plan up, or changing it. */
const TRAINING_SETUP = '#/training/setup'
const INVITE = /^#\/with\/([a-z2-7]{26})$/
/** One workout's page: `#/workout/<id>`. `#/workout/build` is the builder. */
const WORKOUT = /^#\/workout\/(?!build$)(.+)$/
/** One finished ride's summary: `#/rides/12`. A side trip from Home, not a tab of its own. */
const SUMMARY = /^#\/rides\/(\d+)(?:\/post)?$/
/** That summary with the Strava post open over it: `#/rides/12/post`, so Back closes it. */
const POST = /^#\/rides\/\d+\/post$/
/**
 * The Profile tab: `#/profile` is the rider's own page, and each group of
 * settings behind it has an address (`#/profile/data`). An unknown one is the first.
 */
export const PROFILE_SECTIONS = ['overview', 'numbers', 'account', 'riders', 'files', 'data'] as const
export type ProfileSection = (typeof PROFILE_SECTIONS)[number]
const PROFILE = /^#\/profile(?:\/([a-z]+))?$/
/** The rider's page with its editor open, so Back closes the editor. */
export const EDIT_PROFILE = '#/profile/edit'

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
  // Also a link that was cut short: the page says so.
  if (h.startsWith(`${HASH.with}/`)) return 'with'
  if (h === HASH.login) return 'login'
  if (h === HASH.signup) return 'signup'
  if (h === HASH.reset) return 'reset'
  if (h === HASH.welcome) return 'welcome'
  if (START.test(h)) return 'start'
  if (h === HASH.plan) return 'plan'
  if (h === HASH.fitness) return 'fitness'
  // Also a link that was cut short: the page says so.
  if (h.startsWith(HASH.road)) return 'road'
  if (h === HASH.training || h === TRAINING_SETUP) return 'training'
  return h === HASH.ride ? 'ride' : h === HASH.workout || WORKOUT.test(h) ? 'workout' : PROFILE.test(h) ? 'profile' : h === HASH.builder ? 'builder' : 'home'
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
  pushTo(HASH[r])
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
  pushTo(summaryHref(rideId))
}

/** Is the ride on screen being looked over for Strava? */
export function usePosting(): boolean {
  return useSyncExternalStore(subscribe, () => POST.test(window.location.hash))
}

export function postHref(rideId: number): string {
  return `${summaryHref(rideId)}/post`
}

export function goPost(rideId: number): void {
  pushTo(postHref(rideId))
}

/** The code in a friend's link, or null on any other screen. */
export function useInviteCode(): string | null {
  return useSyncExternalStore(subscribe, () => INVITE.exec(window.location.hash)?.[1] ?? null)
}

/** The road in a friend's link, or null on any other screen. */
export function useRoadCode(): string | null {
  return useSyncExternalStore(subscribe, () => (current() === 'road' ? window.location.hash.slice(HASH.road.length + 1) : null))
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
  pushTo(profileHref(section))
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
  if (replace) replaceTo(to)
  else pushTo(to)
}

const inSetup = (hash: string) => hash.startsWith(HASH.start)
/** Out of the ride setup. Back then goes to the screen before it, not through its steps. */
export const leaveSetup = (to: string): void => leaveTo(to, inSetup)
/** The screen the setup was opened from. */
export { beforeTrip } from '../lib/nav'
export { inSetup }

/** The workout whose page is open, or null for the library and every other screen. */
function workoutId(): string | null {
  const m = WORKOUT.exec(window.location.hash)
  if (!m) return null
  try {
    return decodeURIComponent(m[1])
  } catch {
    return null
  }
}

export function useWorkoutId(): string | null {
  return useSyncExternalStore(subscribe, workoutId)
}

export function workoutHref(id: string | null): string {
  return id === null ? HASH.workout : `${HASH.workout}/${encodeURIComponent(id)}`
}

export function useEditingProfile(): boolean {
  return useSyncExternalStore(subscribe, () => window.location.hash === EDIT_PROFILE)
}

/** What a screen is called on a Back button. */
function nameOf(hash: string): string {
  if (hash === HASH.home) return 'Home'
  if (hash === HASH.ride) return 'Ride'
  if (hash === HASH.workout) return 'Workouts'
  if (hash === HASH.builder) return 'Builder'
  if (WORKOUT.test(hash)) return 'Workout'
  if (SUMMARY.test(hash)) return 'Ride summary'
  if (hash === HASH.profile || hash === EDIT_PROFILE) return 'Profile'
  if (PROFILE.test(hash)) return 'Settings'
  if (hash === HASH.plan) return 'Planner'
  if (hash === HASH.fitness) return 'Fitness'
  if (hash.startsWith(HASH.road)) return 'The road'
  if (START.test(hash)) return 'Setup'
  return 'Back'
}

/** The name of the screen Back goes to. `fallback`: where it goes when this tab has no screen before this one. */
export function useBackName(fallback: string): string {
  return nameOf(useSyncExternalStore(subscribe, previous) ?? fallback)
}

/** Whether the training plan is being set up, by the address. */
export function useTrainingSetup(): boolean {
  return useSyncExternalStore(subscribe, () => window.location.hash === TRAINING_SETUP)
}

export function goTrainingSetup(): void {
  pushTo(TRAINING_SETUP)
}

/** Out of the plan's setup, which Back then does not open again. */
export function leaveTrainingSetup(): void {
  leaveTo(HASH.training, (h) => h === TRAINING_SETUP)
}
