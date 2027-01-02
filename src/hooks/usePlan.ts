import { useMemo, useSyncExternalStore } from 'react'
import { onPlanSaved, savedPlan } from '../lib/planSetup'
import type { RideSummary } from '../lib/history'
import type { WorkoutOption } from '../lib/ride'
import { buildPlan, workoutLoad, type Plan, type PlanSetup, type PlanWorkout } from '../lib/trainingPlan'

const loads = new WeakMap<WorkoutOption[], Map<string, PlanWorkout>>()
/** The workouts as the plan sees them, worked out once for a list. */
export function planWorkouts(list: WorkoutOption[]): Map<string, PlanWorkout> {
  let m = loads.get(list)
  if (!m) {
    m = new Map(list.map((w) => [w.id, { id: w.id, minutes: Math.round(w.durationS / 60), load: workoutLoad(w.intervals) }]))
    loads.set(list, m)
  }
  return m
}

/** A plan for this setup. Null while the workouts or the rides are still being read, so nothing is called missed too soon. */
export function usePlanOf(setup: PlanSetup | null, workouts: WorkoutOption[], rides: RideSummary[] | null, today: number): Plan | null {
  return useMemo(() => (setup && rides && workouts.length > 0 ? buildPlan(setup, planWorkouts(workouts), rides, today) : null), [setup, workouts, rides, today])
}

/** The saved plan. A sync or a restore that brings another one redraws the page on its own, and this reads it again. */
export const useSavedPlan = (): PlanSetup | null => useSyncExternalStore(onPlanSaved, savedPlan)
