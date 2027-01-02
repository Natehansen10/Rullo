/** The rider's training plan as saved: only its setup (trainingPlan.ts works out the days). Per rider, in a backup and in the account. */
import { cleanSetup, type PlanSetup } from './trainingPlan'

const KEY = 'ww.plan'
const listeners = new Set<() => void>()
let last: { raw: string | null; setup: PlanSetup | null } | null = null

/** The same object until the saved text changes. */
export function savedPlan(): PlanSetup | null {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    // storage unavailable: no plan
  }
  if (last?.raw === raw) return last.setup
  let v: unknown = null
  try {
    v = JSON.parse(raw || 'null')
  } catch {
    // unreadable: no plan
  }
  last = { raw, setup: cleanSetup(v) }
  return last.setup
}

/** Null lets the plan go. Emptied, not removed: the account and the rider's other browsers then let go of it too. */
export function savePlan(setup: PlanSetup | null): boolean {
  try {
    localStorage.setItem(KEY, setup ? JSON.stringify(setup) : '')
  } catch {
    return false
  }
  for (const fn of listeners) fn()
  return true
}

export function onPlanSaved(fn: () => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
