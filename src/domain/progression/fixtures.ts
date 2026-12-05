// Test fixtures for the progression engine (imported by *.test.ts only).
import type { ExerciseSession } from '../history'
import type { Exercise, ExerciseKind, Unit, WorkoutSet } from '../types'
import { displayWeight } from '../units'
import type { SuggestInput, Suggestion } from './index'

export const DAY = 86_400_000
export const NOW = Date.UTC(2026, 11, 5, 18)

let seq = 0

export function exercise(kind: ExerciseKind = 'weight_reps', extra: Partial<Exercise> = {}): Exercise {
  return {
    id: `lib:test_${kind}`,
    name: `Test ${kind}`,
    kind,
    equipment: kind === 'bodyweight_reps' || kind === 'duration' ? 'bodyweight' : 'barbell',
    primaryMuscles: [],
    secondaryMuscles: [],
    perHand: false,
    isCustom: false,
    ...extra,
  }
}

/** Working set, done. `weightKg` undefined = not logged. */
export function set(weightKg: number | undefined, reps: number | undefined, extra: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: `s${++seq}`, type: 'working', done: true, weightKg, reps, ...extra }
}

export function hold(seconds: number, weightKg?: number, extra: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: `s${++seq}`, type: 'working', done: true, seconds, weightKg, ...extra }
}

/** `n` identical working sets. */
export function sets(n: number, weightKg: number | undefined, reps: number, extra: Partial<WorkoutSet> = {}): WorkoutSet[] {
  return Array.from({ length: n }, () => set(weightKg, reps, extra))
}

export function session(daysAgo: number, s: WorkoutSet[]): ExerciseSession {
  const id = `w${++seq}`
  return {
    workoutId: id,
    date: NOW - daysAgo * DAY,
    entry: { id: `${id}-e`, exerciseId: 'lib:test', sets: s },
    sets: s.filter((x) => x.done),
  }
}

/** Newest first, every 3 days starting 2 days ago. */
export function sessions(...setLists: WorkoutSet[][]): ExerciseSession[] {
  return setLists.map((s, i) => session(2 + i * 3, s))
}

export function input(over: Partial<SuggestInput> = {}): SuggestInput {
  return {
    exercise: exercise(),
    target: { sets: 3, repMin: 5, repMax: 10 },
    history: [],
    unit: 'kg',
    step: 2.5,
    now: NOW,
    ...over,
  }
}

/** Suggested weights in `unit` (2 dp), undefined where no load is suggested. */
export function weights(s: Suggestion | null, unit: Unit = 'kg'): (number | undefined)[] {
  return (s?.sets ?? []).map((x) => (x.weightKg == null ? undefined : displayWeight(x.weightKg, unit)))
}

export function reps(s: Suggestion | null): (number | undefined)[] {
  return (s?.sets ?? []).map((x) => x.reps)
}

export function seconds(s: Suggestion | null): (number | undefined)[] {
  return (s?.sets ?? []).map((x) => x.seconds)
}
