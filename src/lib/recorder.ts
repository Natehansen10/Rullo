/**
 * Per-second ride autosave to IndexedDB (Dexie).
 * Each sample is written as it is taken, so a crash or reload loses at most
 * the current second. Pattern informed by Croissant Ride recorder.ts (Apache-2.0).
 * No code copied.
 */
import Dexie, { type EntityTable, type Table } from 'dexie'
import { DEMO_DB, isDemo } from './demo'
import { currentRider, knownRiderIds, renameCurrentRider, resolveRider } from './rider'

export interface RideRow {
  id: number
  startedAt: number
  endedAt?: number
  status: 'active' | 'ended'
  /**
   * The rider this belongs to (see rider.ts). Not indexed: no database change.
   * Records saved before riders existed get the current rider's id on the next load.
   */
  riderId?: string
  /** Course ridden, or undefined for a free ride. */
  courseId?: string
  /** Where on the course the ride started, meters along the slope. */
  startOffsetM?: number
  /** Workout ridden, if any. */
  workoutId?: string
  /**
   * The workout as it was when the ride started, for workouts the rider can
   * edit or delete (custom ones). Recovery rides this copy, so a later edit
   * can't move the intervals under a ride in progress. Untrusted on load.
   */
  workoutSnapshot?: unknown
  /**
   * The rider's FTP when the ride started, W. Time in zone on the ride's summary uses it, so a later change of FTP
   * does not move an old ride's zones. Absent on rides saved before Nov 22, 2026. Not indexed: no database change.
   */
  ftpW?: number
  /** Where the data came from: a real trainer or the fake one. Absent on rides saved before Nov 21, 2026. */
  origin?: 'trainer' | 'fake'
  /** The ride's name from its setup, e.g. "Sweet Spot 3x12 on Test Hills". Used as the Strava activity name. */
  name?: string
  /** Set once the rider uploaded this ride to Strava, so the app does not invite a second upload. Untrusted on load. */
  strava?: StravaMark
}

/** What is remembered about a ride's Strava upload. Ids are digits only. */
export interface StravaMark {
  /** Strava's upload id, kept while Strava is still processing. */
  uploadId?: string
  /** The activity on Strava, once known. */
  activityId?: string
  /** Strava said it already had this ride. */
  duplicate?: boolean
  /** Not there yet: it goes on its own when Strava can be reached (sendWaiting in App.tsx). */
  waiting?: boolean
  /** The rider pressed Post to Strava, so a waiting ride goes even with automatic posting off. */
  asked?: boolean
  /** What the rider called the ride for Strava, and their note, kept until it is there. */
  name?: string
  note?: string
  at: number
}

export interface SampleRow {
  rideId: number
  /** Wall-clock ms since epoch. */
  t: number
  powerW: number
  cadenceRpm: number
  speedMps: number
  /** Cumulative distance in meters. */
  distanceM: number
  /** Course rides only: position on the course (m) and elevation (m). */
  courseM?: number
  altitudeM?: number
  /** Workout rides only: interval index (one FIT lap each) and seconds into the workout. */
  lap?: number
  workoutS?: number
  /** Total paused time before this sample, ms (auto-pauses and dropouts). Absent until the first pause. */
  pausedMs?: number
  /** Heart rate in bpm, only when the sensor gave a fresh reading for this second. Never carried forward, never 0. */
  heartRateBpm?: number
}

/** A GPX the rider imported. Rebuilt into a Course on load. */
export interface ImportedCourseRow {
  id: string
  /** The rider this belongs to. */
  riderId?: string
  name: string
  gpx: string
  addedAt: number
}

/** A ZWO workout the rider imported. Parsed again on load. */
export interface ImportedWorkoutRow {
  id: string
  /** The rider this belongs to. */
  riderId?: string
  name: string
  zwo: string
  addedAt: number
}

/**
 * A workout built in the app, stored as its own step list (not ZWO text) so it
 * reopens exactly as built. Untrusted on load: cleaned and validated again.
 */
export interface CustomWorkoutRow {
  id: string
  /** The rider this belongs to. */
  riderId?: string
  name: string
  description: string
  tag: string
  steps: unknown
  createdAt: number
  updatedAt: number
  v: 1
}

class WeemWattsDB extends Dexie {
  rides!: EntityTable<RideRow, 'id'>
  samples!: Table<SampleRow, [number, number]>
  courses!: EntityTable<ImportedCourseRow, 'id'>
  workouts!: EntityTable<ImportedWorkoutRow, 'id'>
  customWorkouts!: EntityTable<CustomWorkoutRow, 'id'>

  constructor() {
    super(isDemo() ? DEMO_DB : 'weem-watts')
    this.version(1).stores({
      rides: '++id, status',
      samples: '[rideId+t], rideId',
    })
    this.version(2).stores({
      rides: '++id, status, courseId',
      samples: '[rideId+t], rideId',
      courses: 'id, addedAt',
    })
    this.version(3).stores({
      rides: '++id, status, courseId',
      samples: '[rideId+t], rideId',
      courses: 'id, addedAt',
      workouts: 'id, addedAt',
    })
    // v4 adds a table only. Rides, samples, courses and imports are untouched.
    this.version(4).stores({
      rides: '++id, status, courseId',
      samples: '[rideId+t], rideId',
      courses: 'id, addedAt',
      workouts: 'id, addedAt',
      customWorkouts: 'id, createdAt',
    })
  }
}

const db = new WeemWattsDB()

// --- the rider who owns what is saved ---

type Owned = { riderId?: string }
const OWNED_TABLES = () => [db.rides, db.courses, db.workouts, db.customWorkouts] as unknown as Table<Owned>[]

/** Rider ids stamped on saved records, the one with the most rides first. */
async function riderIdsInRecords(): Promise<string[]> {
  const count = new Map<string, number>()
  for (const table of OWNED_TABLES()) {
    const rides = (table as unknown) === db.rides
    await table.each((row) => {
      if (typeof row.riderId === 'string') count.set(row.riderId, (count.get(row.riderId) ?? 0) + (rides ? 1000 : 1))
    })
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
}

/**
 * Give the rider every record that has no rider, or one this browser does not
 * know: rides saved before riders existed, and anything left by a list that
 * was lost. So no saved record can end up belonging to nobody. Only the
 * `riderId` field is written; rides, samples and files are otherwise untouched.
 */
async function claimStrays(riderId: string): Promise<void> {
  const known = new Set([riderId, ...knownRiderIds()])
  await db.transaction('rw', OWNED_TABLES(), async () => {
    for (const table of OWNED_TABLES()) {
      await table.filter((row) => row.riderId === undefined || !known.has(row.riderId)).modify({ riderId })
    }
  })
}

/**
 * The current rider's id. Every read below waits for it and returns only that
 * rider's records; every write is stamped with it. Resolved once per page
 * load, after the strays are claimed.
 */
let owner: Promise<string> = resolveRider(riderIdsInRecords)
  .catch((err) => {
    // Never let the rider lookup take the saved rides down with it: fall back to the saved rider, or a new one.
    console.error('Could not work out the rider:', err)
    return currentRider()?.id ?? `r-${Date.now().toString(36)}`
  })
  .then(async (id) => {
    try {
      await claimStrays(id)
    } catch (err) {
      // Unclaimed records still read as the rider's (see `mine`), so nothing is hidden.
      console.error('Could not stamp the saved records with their rider:', err)
    }
    return id
  })

/** A record is the rider's when it carries their id, or none at all. */
const mine =
  (riderId: string) =>
  (row: Owned): boolean =>
    row.riderId === undefined || row.riderId === riderId

// --- what changed, for the account sync (sync.ts) ---

/** The kinds of the rider's own files. A file's sync key is its kind and its id. */
export type FileKind = 'course' | 'workout' | 'custom'

/**
 * Rides and files the rider deleted, so a signed-in sync deletes the copy in
 * their account instead of bringing it back. Kept whether or not they are
 * signed in: a ride deleted while signed out must stay deleted after the next
 * sign-in. Per rider: `ww.sync.deleted` is in `RIDER_KEYS`.
 */
export interface Deletions {
  /** Ride start times (ms): a ride's key across devices. */
  rides: number[]
  /** `kind:id` */
  files: string[]
}
const DELETIONS_KEY = 'ww.sync.deleted'
const MAX_DELETIONS = 5000

export function readDeletions(): Deletions {
  try {
    const v = JSON.parse(localStorage.getItem(DELETIONS_KEY) ?? 'null') as Partial<Deletions> | null
    return {
      rides: Array.isArray(v?.rides) ? v.rides.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : [],
      files: Array.isArray(v?.files) ? v.files.filter((x): x is string => typeof x === 'string' && x.length <= 220) : [],
    }
  } catch {
    return { rides: [], files: [] }
  }
}

function writeDeletions(d: Deletions): void {
  try {
    localStorage.setItem(DELETIONS_KEY, JSON.stringify({ rides: d.rides.slice(-MAX_DELETIONS), files: d.files.slice(-MAX_DELETIONS) }))
  } catch {
    // storage unavailable: a deleted copy in the account may come back on the next sign-in
  }
}

function noteDeleted(p: { ride?: number; file?: string }): void {
  const d = readDeletions()
  if (p.ride !== undefined && !d.rides.includes(p.ride)) d.rides.push(p.ride)
  if (p.file !== undefined && !d.files.includes(p.file)) d.files.push(p.file)
  writeDeletions(d)
}

/** The sync has passed these deletions on to the account: forget them. */
export function forgetDeletions(done: Deletions): void {
  const d = readDeletions()
  writeDeletions({ rides: d.rides.filter((x) => !done.rides.includes(x)), files: d.files.filter((x) => !done.files.includes(x)) })
}

const changeListeners = new Set<() => void>()
/** Call `fn` after a finished ride or one of the rider's files is saved or deleted. Returns the way to stop listening. */
export function onSavedChange(fn: () => void): () => void {
  changeListeners.add(fn)
  return () => changeListeners.delete(fn)
}
function changed(): void {
  for (const fn of changeListeners) fn()
}

export async function startRide(
  startedAt: number,
  courseId?: string,
  startOffsetM?: number,
  workoutId?: string,
  workoutSnapshot?: unknown,
  extra: Pick<RideRow, 'origin' | 'name' | 'ftpW'> = {},
): Promise<number> {
  const riderId = await owner
  return db.rides.add({
    startedAt,
    status: 'active',
    riderId,
    courseId,
    startOffsetM,
    workoutId,
    ...(workoutSnapshot !== undefined ? { workoutSnapshot } : {}),
    ...extra,
  } as RideRow)
}

/** Where the most recent ride on this course ended (m along the course), if any. */
export async function lastPositionOn(courseId: string): Promise<number | null> {
  const me = await owner
  const rides = (await db.rides.where('courseId').equals(courseId).sortBy('startedAt')).filter(mine(me))
  for (let i = rides.length - 1; i >= 0; i--) {
    const last = await db.samples
      .where('[rideId+t]')
      .between([rides[i].id, Dexie.minKey], [rides[i].id, Dexie.maxKey])
      .last()
    if (last?.courseM !== undefined) return last.courseM
  }
  return null
}

export async function saveImportedCourse(row: ImportedCourseRow): Promise<void> {
  await db.courses.put({ ...row, riderId: await owner })
  changed()
}

export async function listImportedCourses(): Promise<ImportedCourseRow[]> {
  const me = await owner
  return (await db.courses.orderBy('addedAt').toArray()).filter(mine(me))
}

export async function deleteImportedCourse(id: string): Promise<void> {
  await db.courses.delete(id)
  noteDeleted({ file: `course:${id}` })
  changed()
}

export async function saveImportedWorkout(row: ImportedWorkoutRow): Promise<void> {
  await db.workouts.put({ ...row, riderId: await owner })
  changed()
}

export async function listImportedWorkouts(): Promise<ImportedWorkoutRow[]> {
  const me = await owner
  return (await db.workouts.orderBy('addedAt').toArray()).filter(mine(me))
}

export async function deleteImportedWorkout(id: string): Promise<void> {
  await db.workouts.delete(id)
  noteDeleted({ file: `workout:${id}` })
  changed()
}

export async function saveCustomWorkout(row: CustomWorkoutRow): Promise<void> {
  await db.customWorkouts.put({ ...row, riderId: await owner })
  changed()
}

export async function getCustomWorkout(id: string): Promise<CustomWorkoutRow | undefined> {
  const me = await owner
  const row = await db.customWorkouts.get(id)
  return row && mine(me)(row) ? row : undefined
}

export async function listCustomWorkouts(): Promise<CustomWorkoutRow[]> {
  const me = await owner
  return (await db.customWorkouts.orderBy('createdAt').toArray()).filter(mine(me))
}

export async function deleteCustomWorkout(id: string): Promise<void> {
  await db.customWorkouts.delete(id)
  noteDeleted({ file: `custom:${id}` })
  changed()
}

/** Save recorded seconds, all of them or none. False when the browser refused (a full disk, lost storage): keep them and try again. */
export async function recordSamples(rows: SampleRow[]): Promise<boolean> {
  try {
    await db.transaction('rw', db.samples, () => db.samples.bulkPut(rows))
    return true
  } catch (err) {
    console.error('Could not save samples:', err)
    return false
  }
}

// --- one tab per ride ---

const rideLock = (startedAt: number) => `${isDemo() ? 'ww.demo' : 'ww'}.ride.${startedAt}`

/**
 * Mark a ride as this tab's while it is ridden, so another tab does not take it
 * for an unfinished one and end it. The browser lets go of the mark by itself
 * when the tab closes, reloads or crashes. Returns the way to let go, or null
 * when another tab has the ride.
 */
export function holdRide(startedAt: number): Promise<(() => void) | null> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (!locks) return Promise.resolve(() => {})
  return new Promise((resolve) => {
    locks
      .request(rideLock(startedAt), { ifAvailable: true }, (lock) =>
        lock ? new Promise<void>((letGo) => resolve(() => letGo())) : resolve(null),
      )
      // No locks here (site data blocked): the ride goes on as it did before there were any.
      .catch(() => resolve(() => {}))
  })
}

/** The marks of every ride being ridden in some tab of this browser. */
async function ridesHeld(): Promise<Set<string>> {
  try {
    const held = (await navigator.locks?.query())?.held ?? []
    return new Set(held.map((l) => l.name ?? ''))
  } catch {
    return new Set()
  }
}

export async function endRide(id: number, endedAt: number): Promise<void> {
  await db.rides.update(id, { endedAt, status: 'ended' })
  changed()
}

/** Remember a ride's Strava upload on the ride itself. Null forgets it. */
export async function markStrava(id: number, strava: StravaMark | null): Promise<void> {
  await db.rides.update(id, { strava: strava ?? undefined })
}

export async function getSamples(rideId: number): Promise<SampleRow[]> {
  return db.samples.where('[rideId+t]').between([rideId, Dexie.minKey], [rideId, Dexie.maxKey]).toArray()
}

/** One of the rider's rides. Another rider's ride reads as not there. */
export async function getRide(id: number): Promise<RideRow | undefined> {
  const me = await owner
  const ride = await db.rides.get(id)
  return ride && mine(me)(ride) ? ride : undefined
}

/** Every ride of the rider's that was ended, in no particular order. An unfinished ride (crash, reload) is not one of them. */
export async function listEndedRides(): Promise<RideRow[]> {
  const me = await owner
  return (await db.rides.where('status').equals('ended').toArray()).filter(mine(me))
}

/**
 * Delete a finished ride and every sample of it, in one transaction. Only an
 * ended ride: a ride in progress or waiting to be recovered is never touched.
 * Returns false when there was nothing to delete.
 */
export async function deleteEndedRide(id: number, opts: { fromSync?: boolean } = {}): Promise<boolean> {
  const me = await owner
  const startedAt = await db.transaction('rw', db.rides, db.samples, async () => {
    const ride = await db.rides.get(id)
    if (!ride || ride.status !== 'ended' || !mine(me)(ride)) return null
    await db.samples.where('[rideId+t]').between([id, Dexie.minKey], [id, Dexie.maxKey]).delete()
    await db.rides.delete(id)
    return ride.startedAt
  })
  if (startedAt === null) return false
  // A deletion the account asked for is already there: nothing to pass on.
  if (!opts.fromSync) {
    noteDeleted({ ride: startedAt })
    changed()
  }
  return true
}

/** The rider's finished ride that started at this time, if any: a ride's key across devices. */
export async function findEndedRideByStart(startedAt: number): Promise<RideRow | undefined> {
  return (await listEndedRides()).find((r) => r.startedAt === startedAt)
}

/**
 * A file the account has and this browser should take: a new one, or a newer
 * edit of a built workout. Written as the account has it, stamped with the
 * rider. Not passed back to the account.
 */
export async function putSyncedFile(kind: FileKind, row: ImportedCourseRow | ImportedWorkoutRow | CustomWorkoutRow): Promise<void> {
  const riderId = await owner
  if (kind === 'course') await db.courses.put({ ...(row as ImportedCourseRow), riderId })
  else if (kind === 'workout') await db.workouts.put({ ...(row as ImportedWorkoutRow), riderId })
  else await db.customWorkouts.put({ ...(row as CustomWorkoutRow), riderId })
}

/** A file deleted on another device. Only the rider's own; not passed back to the account. */
export async function removeSyncedFile(kind: FileKind, id: string): Promise<void> {
  const me = await owner
  const table = (kind === 'course' ? db.courses : kind === 'workout' ? db.workouts : db.customWorkouts) as unknown as Table<Owned & { id: string }, string>
  const row = await table.get(id)
  if (row && mine(me)(row)) await table.delete(id)
}

/** True when the rider has nothing saved at all: no ride (finished or not), course or workout. */
export async function nothingSaved(): Promise<boolean> {
  const me = await owner
  for (const table of OWNED_TABLES()) {
    if ((await table.filter(mine(me)).count()) > 0) return false
  }
  return true
}

/** True when no saved record carries this rider's id. For a rider who is not the one riding. */
export async function nothingSavedFor(riderId: string): Promise<boolean> {
  await owner
  for (const table of OWNED_TABLES()) {
    if ((await table.filter((row) => row.riderId === riderId).count()) > 0) return false
  }
  return true
}

/** Everything the rider has saved, for a backup: finished rides and their own files. */
export async function exportRows(): Promise<{
  rides: RideRow[]
  courses: ImportedCourseRow[]
  workouts: ImportedWorkoutRow[]
  customWorkouts: CustomWorkoutRow[]
}> {
  const [rides, courses, workouts, customWorkouts] = await Promise.all([
    listEndedRides(),
    listImportedCourses(),
    listImportedWorkouts(),
    listCustomWorkouts(),
  ])
  return { rides: rides.sort((a, b) => a.startedAt - b.startedAt), courses, workouts, customWorkouts }
}

export interface ImportRows {
  rides: { ride: Omit<RideRow, 'id'>; samples: Omit<SampleRow, 'rideId'>[] }[]
  courses: ImportedCourseRow[]
  workouts: ImportedWorkoutRow[]
  customWorkouts: CustomWorkoutRow[]
}

export interface ImportCounts {
  rides: number
  courses: number
  workouts: number
  /** Already here, left as they were. */
  ridesKept: number
  filesKept: number
}

/**
 * Add what a backup holds and this browser does not. Nothing already saved is
 * changed or removed: a ride with the same start time, or a course or workout
 * with the same id, is left as it is. One transaction: all of it or none.
 *
 * Everything added is stamped with the current rider. `asRider` first gives
 * the current rider that id (the backup's own), for a browser with nothing
 * saved: the id is switched only once the rows are safely in.
 */
export async function importRows(input: ImportRows, asRider?: string, opts: { fromSync?: boolean } = {}): Promise<ImportCounts> {
  const me = asRider ?? (await owner)
  const counts = await db.transaction('rw', [db.rides, db.samples, db.courses, db.workouts, db.customWorkouts], async () => {
    const counts: ImportCounts = { rides: 0, courses: 0, workouts: 0, ridesKept: 0, filesKept: 0 }
    const have = new Set((await db.rides.toArray()).filter(mine(me)).map((r) => r.startedAt))
    for (const { ride, samples } of input.rides) {
      if (have.has(ride.startedAt)) {
        counts.ridesKept++
        continue
      }
      have.add(ride.startedAt)
      const id = await db.rides.add({ ...ride, status: 'ended', riderId: me } as RideRow)
      await db.samples.bulkPut(samples.map((s) => ({ ...s, rideId: id })))
      counts.rides++
    }
    for (const c of input.courses) {
      if (await db.courses.get(c.id)) counts.filesKept++
      else {
        await db.courses.put({ ...c, riderId: me })
        counts.courses++
      }
    }
    for (const w of input.workouts) {
      if (await db.workouts.get(w.id)) counts.filesKept++
      else {
        await db.workouts.put({ ...w, riderId: me })
        counts.workouts++
      }
    }
    for (const w of input.customWorkouts) {
      if (await db.customWorkouts.get(w.id)) counts.filesKept++
      else {
        await db.customWorkouts.put({ ...w, riderId: me })
        counts.workouts++
      }
    }
    return counts
  })
  if (asRider !== undefined) {
    renameCurrentRider(asRider)
    owner = Promise.resolve(asRider)
  }
  if (!opts.fromSync && counts.rides + counts.courses + counts.workouts > 0) changed()
  return counts
}

export interface UnfinishedRide {
  ride: RideRow
  last: SampleRow | null
}

/** The most recent ride that was never ended (crash, reload, closed tab). One being ridden in another tab is not unfinished. */
export async function findUnfinished(): Promise<UnfinishedRide | null> {
  const me = await owner
  const active = (await db.rides.where('status').equals('active').reverse().sortBy('startedAt')).filter(mine(me))
  const held = await ridesHeld()
  for (const ride of active) {
    if (held.has(rideLock(ride.startedAt))) continue
    const last = await db.samples
      .where('[rideId+t]')
      .between([ride.id, Dexie.minKey], [ride.id, Dexie.maxKey])
      .last()
    if (last) return { ride, last }
    // Nothing was recorded; close it quietly.
    await endRide(ride.id, ride.startedAt)
  }
  return null
}
