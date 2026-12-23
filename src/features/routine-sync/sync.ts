// Pure helpers for syncing a finished workout back into its routine day, or turning an ad-hoc
// workout into a new routine. No React, no store — the card component only renders and dispatches.
import { isWorkingSet } from '../../domain/history'
import { newId } from '../../domain/ids'
import type { ExerciseKind, Routine, RoutineDay, RoutineExercise, Settings, Workout, WorkoutExercise } from '../../domain/types'
import { DEFAULT_TARGET_SECONDS } from '../routines/routineModel'

/** One checkable difference between a workout and its routine day. */
export type SyncChange =
  | { id: string; kind: 'add'; entryId: string; exerciseId: string }
  | {
      id: string
      kind: 'remove'
      routineExerciseId: string
      exerciseId: string
      /** No working sets were logged, or the exercise is no longer in the workout at all. */
      reason: 'skipped' | 'missing'
    }
  | {
      id: string
      kind: 'swap'
      routineExerciseId: string
      entryId: string
      fromExerciseId: string
      toExerciseId: string
    }
  | {
      id: string
      kind: 'sets'
      routineExerciseId: string
      entryId: string
      exerciseId: string
      sets: number
      previousSets: number
    }

export function doneWorkingSetCount(entry: WorkoutExercise): number {
  return entry.sets.filter((s) => s.done && isWorkingSet(s)).length
}

/** The non-archived routine + day a workout belongs to, if both still exist. */
export function findSyncTarget(
  workout: Workout,
  routines: readonly Routine[],
): { routine: Routine; day: RoutineDay } | undefined {
  if (!workout.routineId || !workout.routineDayId) return undefined
  const routine = routines.find((r) => r.id === workout.routineId)
  if (!routine || routine.archived) return undefined
  const day = routine.days.find((d) => d.id === workout.routineDayId)
  return day ? { routine, day } : undefined
}

/**
 * Differences in workout order:
 * - template rows matched by routineExerciseId (id stays stable),
 * - added entries without a (usable) template row,
 * - swapped exercise ids,
 * - changed working-set counts,
 * - template rows with no done sets or no workout entry (removable).
 * A row whose routineExerciseId was already consumed (duplicate entry) counts as added.
 */
export function diffRoutineDay(workout: Workout, day: RoutineDay): SyncChange[] {
  const template = new Map(day.exercises.map((rx) => [rx.id, rx]))
  const used = new Set<string>()
  const changes: SyncChange[] = []

  for (const entry of workout.exercises) {
    const sets = doneWorkingSetCount(entry)
    const row = entry.routineExerciseId ? template.get(entry.routineExerciseId) : undefined
    if (row && !used.has(row.id)) {
      used.add(row.id)
      if (sets === 0) {
        changes.push({
          id: `remove:${row.id}`,
          kind: 'remove',
          routineExerciseId: row.id,
          exerciseId: row.exerciseId,
          reason: 'skipped',
        })
        continue
      }
      if (entry.exerciseId !== row.exerciseId) {
        changes.push({
          id: `swap:${row.id}`,
          kind: 'swap',
          routineExerciseId: row.id,
          entryId: entry.id,
          fromExerciseId: row.exerciseId,
          toExerciseId: entry.exerciseId,
        })
      }
      if (sets !== row.sets) {
        changes.push({
          id: `sets:${row.id}`,
          kind: 'sets',
          routineExerciseId: row.id,
          entryId: entry.id,
          exerciseId: row.exerciseId,
          sets,
          previousSets: row.sets,
        })
      }
      continue
    }
    if (sets > 0) {
      changes.push({ id: `add:${entry.id}`, kind: 'add', entryId: entry.id, exerciseId: entry.exerciseId })
    }
  }

  for (const row of day.exercises) {
    if (used.has(row.id)) continue
    changes.push({
      id: `remove:${row.id}`,
      kind: 'remove',
      routineExerciseId: row.id,
      exerciseId: row.exerciseId,
      reason: 'missing',
    })
  }

  return changes
}

/**
 * Changes that only shrink the routine (drop an exercise, fewer sets). A workout cut short looks exactly
 * like this, so these start unticked and never make the card appear on their own.
 */
export function isShrinkChange(change: SyncChange): boolean {
  return change.kind === 'remove' || (change.kind === 'sets' && change.sets < change.previousSets)
}

/** The changes worth offering: none when the workout only did less than the routine. */
export function offeredChanges(changes: SyncChange[]): SyncChange[] {
  return changes.some((c) => !isShrinkChange(c)) ? changes : []
}

/** Human-readable label for the checkbox list. */
export function describeChange(change: SyncChange, nameOf: (exerciseId: string) => string): string {
  switch (change.kind) {
    case 'add':
      return `Add ${nameOf(change.exerciseId)}`
    case 'remove':
      return change.reason === 'skipped'
        ? `Remove ${nameOf(change.exerciseId)} (no sets logged)`
        : `Remove ${nameOf(change.exerciseId)} (not in this workout)`
    case 'swap':
      return `Swap ${nameOf(change.fromExerciseId)} for ${nameOf(change.toExerciseId)}`
    case 'sets':
      return `${nameOf(change.exerciseId)}: ${change.sets} ${change.sets === 1 ? 'set' : 'sets'} (was ${change.previousSets})`
  }
}

/** A routine row built from what was actually done in an entry. New ids; targets from the snapshot/settings. */
function rowFromEntry(
  entry: WorkoutExercise,
  settings: Settings,
  kindOf: (exerciseId: string) => ExerciseKind | undefined,
  makeId: () => string,
): RoutineExercise {
  const target = entry.target
  const kind = kindOf(entry.exerciseId) ?? 'weight_reps'
  const sets = Math.max(1, doneWorkingSetCount(entry))
  const base = { id: makeId(), exerciseId: entry.exerciseId, sets }
  switch (kind) {
    case 'distance':
      return { ...base, repMin: 0, repMax: 0 }
    case 'duration':
      return { ...base, repMin: 0, repMax: 0, targetSeconds: target?.targetSeconds ?? DEFAULT_TARGET_SECONDS }
    default:
      return {
        ...base,
        repMin: target?.repMin ?? settings.defaultRepMin,
        repMax: target?.repMax ?? settings.defaultRepMax,
        ...(target?.targetRpe != null ? { targetRpe: target.targetRpe } : {}),
      }
  }
}

export interface ApplyRoutineChangesArgs {
  workout: Workout
  routine: Routine
  day: RoutineDay
  /** The full diff that was shown to the user. */
  changes: readonly SyncChange[]
  /** Ids of the changes whose checkbox is checked. */
  selected: ReadonlySet<string>
  settings: Settings
  idFactory?: () => string
  kindOf?: (exerciseId: string) => ExerciseKind | undefined
}

/**
 * Applies the selected changes to the routine day. Rows keep their RoutineExercise ids; exercises
 * added during the workout get fresh ids and appear in the order they were done. Unchecked changes
 * leave the original template row untouched.
 */
export function applyRoutineChanges({
  workout,
  routine,
  day,
  changes,
  selected,
  settings,
  idFactory = newId,
  kindOf = () => undefined,
}: ApplyRoutineChangesArgs): Routine {
  const template = new Map(day.exercises.map((rx) => [rx.id, rx]))
  const byId = new Map(changes.map((change) => [change.id, change]))
  const used = new Set<string>()
  const exercises: RoutineExercise[] = []

  for (const entry of workout.exercises) {
    const sets = doneWorkingSetCount(entry)
    const row = entry.routineExerciseId ? template.get(entry.routineExerciseId) : undefined
    if (row && !used.has(row.id)) {
      used.add(row.id)
      if (selected.has(`remove:${row.id}`) && byId.has(`remove:${row.id}`)) continue
      let next: RoutineExercise = row
      const swapId = `swap:${row.id}`
      if (selected.has(swapId) && byId.has(swapId)) next = { ...next, exerciseId: entry.exerciseId }
      const setsId = `sets:${row.id}`
      if (selected.has(setsId) && byId.has(setsId)) next = { ...next, sets: Math.max(1, sets) }
      exercises.push(next)
      continue
    }
    const addId = `add:${entry.id}`
    if (sets > 0 && selected.has(addId) && byId.has(addId)) {
      exercises.push(rowFromEntry(entry, settings, kindOf, idFactory))
    }
  }

  for (const row of day.exercises) {
    if (used.has(row.id)) continue
    if (selected.has(`remove:${row.id}`) && byId.has(`remove:${row.id}`)) continue
    exercises.push(row)
  }

  return {
    ...routine,
    days: routine.days.map((d) => (d.id === day.id ? { ...d, exercises } : d)),
  }
}

/**
 * The workout as a session of the one-day routine that was just made from it, so the routine knows when
 * it was last done. A workout that already belongs to a routine keeps it.
 */
export function linkToRoutine(workout: Workout, routine: Routine, routines: readonly Routine[]): Workout {
  const day = routine.days[0]
  if (!day || findSyncTarget(workout, routines)) return workout
  // routineFromWorkout made one row per entry with working sets, in order.
  let row = 0
  return {
    ...workout,
    routineId: routine.id,
    routineDayId: day.id,
    exercises: workout.exercises.map((entry) => {
      const { routineExerciseId: _old, ...rest } = entry
      if (doneWorkingSetCount(entry) === 0) return rest
      return { ...rest, routineExerciseId: day.exercises[row++].id }
    }),
  }
}

export interface RoutineFromWorkoutArgs {
  workout: Workout
  settings: Settings
  idFactory?: () => string
  kindOf?: (exerciseId: string) => ExerciseKind | undefined
  now?: number
}

/** A one-day routine from an ad-hoc workout, or null when nothing was logged. Never makes it active. */
export function routineFromWorkout({
  workout,
  settings,
  idFactory = newId,
  kindOf = () => undefined,
  now = Date.now(),
}: RoutineFromWorkoutArgs): Routine | null {
  const entries = workout.exercises.filter((e) => doneWorkingSetCount(e) > 0)
  if (entries.length === 0) return null
  const name = workout.name.trim() || 'Workout'
  return {
    id: idFactory(),
    name,
    days: [
      {
        id: idFactory(),
        name,
        exercises: entries.map((entry) => rowFromEntry(entry, settings, kindOf, idFactory)),
      },
    ],
    createdAt: now,
    updatedAt: now,
  }
}
