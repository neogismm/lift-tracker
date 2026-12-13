// Workout name suggestions from what was actually trained ("Chest & Biceps", "Upper body", "Leg day").
// Pure. Counts done working/failure sets by each exercise's PRIMARY muscles; exercises missing from
// `exercisesById` are skipped.
import { muscleGroupKey, type MuscleGroupKey } from './analytics'
import { isWorkingSet } from './history'
import type { Exercise, Workout } from './types'

/** Coarser groups than the analytics ones: names read better as "Legs" than "Quads & Hamstrings". */
export type NameGroupKey = 'chest' | 'back' | 'shoulders' | 'arms' | 'biceps' | 'triceps' | 'forearms' | 'core' | 'legs'

const NAME_GROUPS: readonly { key: NameGroupKey; label: string; day?: string }[] = [
  { key: 'chest', label: 'Chest', day: 'Chest day' },
  { key: 'back', label: 'Back', day: 'Back day' },
  { key: 'shoulders', label: 'Shoulders', day: 'Shoulder day' },
  { key: 'arms', label: 'Arms', day: 'Arm day' },
  { key: 'biceps', label: 'Biceps', day: 'Arm day' },
  { key: 'triceps', label: 'Triceps', day: 'Arm day' },
  { key: 'forearms', label: 'Forearms' },
  { key: 'legs', label: 'Legs', day: 'Leg day' },
  { key: 'core', label: 'Core' },
]
const ORDER = new Map(NAME_GROUPS.map((g, i) => [g.key, i]))
const LABEL = new Map(NAME_GROUPS.map((g) => [g.key, g.label]))
const DAY = new Map(NAME_GROUPS.map((g) => [g.key, g.day]))

const FROM_ANALYTICS: Partial<Record<MuscleGroupKey, NameGroupKey>> = {
  chest: 'chest',
  back: 'back',
  lowerBack: 'back',
  shoulders: 'shoulders',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearms',
  core: 'core',
  quads: 'legs',
  hamstrings: 'legs',
  glutes: 'legs',
  calves: 'legs',
  hips: 'legs',
}

const PUSH: readonly NameGroupKey[] = ['chest', 'shoulders', 'triceps']
const UPPER: readonly NameGroupKey[] = ['chest', 'back', 'shoulders', 'arms', 'biceps', 'triceps', 'forearms']

/** A group makes the name when it has at least this share of the sets. */
const NAME_SHARE = 0.2
/** "X day" when one group has at least this share. */
const FOCUS_SHARE = 0.6

export interface MuscleShare {
  key: NameGroupKey
  label: string
  sets: number
  /** sets / total, 0–1. */
  share: number
}

/** The names the app gives a workout started without a routine, and the rename fallback. */
const AUTO_NAME = /^((morning|afternoon|evening) )?workout$/i

/** True for names nobody chose: "Evening workout", "Workout", empty. */
export function isAutoName(name: string | undefined): boolean {
  const n = (name ?? '').trim()
  return n === '' || AUTO_NAME.test(n)
}

/**
 * Done working sets per group, largest first (ties keep a fixed upper-body-first order). Biceps and
 * triceps merge into "Arms" when both were trained and neither reaches the naming share on its own.
 */
export function workoutMuscleShares(workout: Workout, exercisesById: Map<string, Exercise>): MuscleShare[] {
  const sets = new Map<NameGroupKey, number>()
  for (const entry of workout.exercises) {
    const exercise = exercisesById.get(entry.exerciseId)
    if (!exercise) continue
    const n = entry.sets.filter((s) => s.done && isWorkingSet(s)).length
    if (n === 0) continue
    const keys = new Set<NameGroupKey>()
    for (const m of exercise.primaryMuscles) {
      const analytics = muscleGroupKey(m)
      const key = analytics && FROM_ANALYTICS[analytics]
      if (key) keys.add(key)
    }
    for (const key of keys) sets.set(key, (sets.get(key) ?? 0) + n)
  }

  const total = [...sets.values()].reduce((a, b) => a + b, 0)
  if (total === 0) return []

  const biceps = sets.get('biceps') ?? 0
  const triceps = sets.get('triceps') ?? 0
  if (biceps > 0 && triceps > 0 && Math.max(biceps, triceps) < NAME_SHARE * total) {
    sets.set('arms', biceps + triceps + (sets.get('forearms') ?? 0))
    sets.delete('biceps')
    sets.delete('triceps')
    sets.delete('forearms')
  }

  return [...sets.entries()]
    .map(([key, n]) => ({ key, label: LABEL.get(key) ?? key, sets: n, share: n / total }))
    .sort((a, b) => b.sets - a.sets || (ORDER.get(a.key) ?? 0) - (ORDER.get(b.key) ?? 0))
}

function joinLabels(groups: readonly MuscleShare[]): string {
  const labels = groups.map((g) => g.label)
  if (labels.length <= 1) return labels[0] ?? ''
  return `${labels.slice(0, -1).join(', ')} & ${labels[labels.length - 1]}`
}

/** "Push" / "Pull" / "Upper body" / "Lower body" / "Full body", or undefined for core-only work. */
function splitName(shares: readonly MuscleShare[]): string | undefined {
  const sum = (pred: (k: NameGroupKey) => boolean) => shares.filter((s) => pred(s.key)).reduce((a, s) => a + s.sets, 0)
  const upper = sum((k) => UPPER.includes(k))
  const legs = sum((k) => k === 'legs')
  if (upper + legs === 0) return undefined
  if (legs / (upper + legs) >= 0.6) return 'Lower body'
  if (upper / (upper + legs) < 0.8) return 'Full body'
  const push = sum((k) => PUSH.includes(k))
  if (push / upper >= 0.8) return 'Push'
  if (push / upper <= 0.2) return 'Pull'
  return 'Upper body'
}

/** Top groups that make the name (at least NAME_SHARE each, at most `max`; else just the top one). */
function topGroups(shares: readonly MuscleShare[], max: number): MuscleShare[] {
  const named = shares.filter((s) => s.share >= NAME_SHARE).slice(0, max)
  return named.length > 0 ? named : shares.slice(0, 1)
}

function signature(shares: readonly MuscleShare[]): string {
  return topGroups(shares, 2)
    .map((s) => s.key)
    .sort()
    .join('+')
}

/**
 * Up to `limit` names for `workout`, best first. A name the user already chose for an earlier
 * workout with the same top muscle groups comes first, so names stay consistent across History.
 */
export function suggestWorkoutNames(
  workout: Workout,
  exercisesById: Map<string, Exercise>,
  pastWorkouts: readonly Workout[] = [],
  limit = 3,
): string[] {
  const shares = workoutMuscleShares(workout, exercisesById)
  if (shares.length === 0) return []

  const candidates: (string | undefined)[] = []

  const sig = signature(shares)
  const past = pastWorkouts
    .filter((w) => w.id !== workout.id && w.endedAt != null && !isAutoName(w.name))
    .sort((a, b) => b.startedAt - a.startedAt)
    .find((w) => signature(workoutMuscleShares(w, exercisesById)) === sig)
  if (past) candidates.push(past.name.trim())

  candidates.push(joinLabels(topGroups(shares, 2)))
  candidates.push(splitName(shares))
  if (shares[0].share >= FOCUS_SHARE) candidates.push(DAY.get(shares[0].key))
  const three = topGroups(shares, 3)
  if (three.length === 3) candidates.push(joinLabels(three))

  const seen = new Set<string>()
  const out: string[] = []
  for (const c of candidates) {
    if (!c || seen.has(c.toLowerCase())) continue
    seen.add(c.toLowerCase())
    out.push(c)
    if (out.length === limit) break
  }
  return out
}
