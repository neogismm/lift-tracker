// Progress-tab aggregations: range filtering, weekly buckets, muscle-group sets, volume, PR feed.
// Pure and local-time (Mon–Sun weeks, matching src/domain/streak.ts). Only finished workouts count.
import { isWorkingSet } from '../history'
import type { Exercise, Muscle, Workout } from '../types'
import type { PersonalRecord, PRKind } from './index'
import { detectAllPRs, PR_KIND_ORDER } from './records'
import { sessionStats } from './stats'
import { workoutSummary } from './summary'
import { addWeeks, recentWeekStarts, startOfWeek } from './weeks'

// ---------- range ----------

export type ProgressRange = '4W' | '12W' | '6M' | '1Y'

export const PROGRESS_RANGES: readonly { value: ProgressRange; label: string; weeks: number }[] = [
  { value: '4W', label: '4W', weeks: 4 },
  { value: '12W', label: '12W', weeks: 12 },
  { value: '6M', label: '6M', weeks: 26 },
  { value: '1Y', label: '1Y', weeks: 52 },
]

export function rangeWeeks(range: ProgressRange): number {
  return PROGRESS_RANGES.find((r) => r.value === range)?.weeks ?? 12
}

/** Week starts of the range, oldest first; the last one is the current (partial) week. */
export function rangeWeekStarts(range: ProgressRange, now: number): number[] {
  return recentWeekStarts(now, rangeWeeks(range))
}

/** Finished workouts that started inside the range. */
export function workoutsInRange(workouts: Workout[], range: ProgressRange, now: number): Workout[] {
  const starts = new Set(rangeWeekStarts(range, now))
  return workouts.filter((w) => w.endedAt != null && starts.has(startOfWeek(w.startedAt)))
}

// ---------- consistency ----------

export interface WeekCount {
  /** Local Monday 00:00 of the week. */
  start: number
  workouts: number
}

/** Finished workouts per week in the range (current week included, oldest first). */
export function weeklyWorkoutCounts(workouts: Workout[], range: ProgressRange, now: number): WeekCount[] {
  const counts = rangeWeekStarts(range, now).map((start) => ({ start, workouts: 0 }))
  const index = new Map(counts.map((c, i) => [c.start, i]))
  for (const w of workouts) {
    if (w.endedAt == null) continue
    const i = index.get(startOfWeek(w.startedAt))
    if (i != null) counts[i].workouts++
  }
  return counts
}

// ---------- muscle groups ----------

export type MuscleGroupKey =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'core'
  | 'lowerBack'
  | 'hips'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'neck'

export interface MuscleGroup {
  key: MuscleGroupKey
  label: string
  muscles: readonly Muscle[]
}

/** The 17 muscles rolled up into readable groups (upper body first, then legs, then the rest). */
export const MUSCLE_GROUPS: readonly MuscleGroup[] = [
  { key: 'chest', label: 'Chest', muscles: ['chest'] },
  { key: 'back', label: 'Back', muscles: ['lats', 'middle back', 'traps'] },
  { key: 'shoulders', label: 'Shoulders', muscles: ['shoulders'] },
  { key: 'biceps', label: 'Biceps', muscles: ['biceps'] },
  { key: 'triceps', label: 'Triceps', muscles: ['triceps'] },
  { key: 'forearms', label: 'Forearms', muscles: ['forearms'] },
  { key: 'core', label: 'Core', muscles: ['abdominals'] },
  { key: 'lowerBack', label: 'Lower back', muscles: ['lower back'] },
  { key: 'hips', label: 'Hips', muscles: ['abductors', 'adductors'] },
  { key: 'quads', label: 'Quads', muscles: ['quadriceps'] },
  { key: 'hamstrings', label: 'Hamstrings', muscles: ['hamstrings'] },
  { key: 'glutes', label: 'Glutes', muscles: ['glutes'] },
  { key: 'calves', label: 'Calves', muscles: ['calves'] },
  { key: 'neck', label: 'Neck', muscles: ['neck'] },
]

const GROUP_BY_MUSCLE = new Map<Muscle, MuscleGroupKey>(
  MUSCLE_GROUPS.flatMap((g) => g.muscles.map((m) => [m, g.key] as [Muscle, MuscleGroupKey])),
)

/** Muscle group for a muscle, or undefined for data that predates the current muscle list. */
export function muscleGroupKey(muscle: Muscle): MuscleGroupKey | undefined {
  return GROUP_BY_MUSCLE.get(muscle)
}

/** Default weekly working-set target per tracked muscle group (low end of the 10–20 range). */
export const DEFAULT_WEEKLY_SET_TARGET = 10

/** Groups the Progress card and the Today coverage view track. The rest get indirect work. */
export const TRACKED_GROUPS: readonly MuscleGroupKey[] = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'core',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
]

/** Group → amount per working set (1 primary, ½ secondary; primary wins on overlap). */
export function groupWeights(exercise: Exercise): Map<MuscleGroupKey, number> {
  const out = new Map<MuscleGroupKey, number>()
  const add = (muscle: Muscle, w: number) => {
    const key = muscleGroupKey(muscle)
    if (key) out.set(key, Math.max(out.get(key) ?? 0, w))
  }
  for (const m of exercise.secondaryMuscles) add(m, 0.5)
  for (const m of exercise.primaryMuscles) add(m, 1)
  return out
}

export interface MuscleGroupStats {
  key: MuscleGroupKey
  label: string
  /** Mean over `weeksAveraged` full weeks (0 when there are none). */
  avgPerWeek: number
  /** Sets this (partial) week. */
  thisWeek: number
  /** Sets per week aligned with MuscleSets.weekStarts; last = current partial week. */
  weeks: number[]
}

export interface MuscleSets {
  /** Local Monday 00:00 of each week from the window start through the current week, oldest first. */
  weekStarts: number[]
  /** Full weeks in the average (= weekStarts.length - 1). 0 = no full week of history yet. */
  weeksAveraged: number
  /** All 14 MUSCLE_GROUPS, in MUSCLE_GROUPS order. */
  groups: MuscleGroupStats[]
}

/**
 * Sets per muscle group per week. The window starts at the later of the range start and the week of
 * the user's first finished workout (across all history), so new users are not averaged against
 * weeks before they started. The current partial week is the last bucket and never in the average.
 */
export function muscleGroupSets(
  workouts: Workout[],
  exercisesById: Map<string, Exercise>,
  range: ProgressRange,
  now: number,
): MuscleSets {
  const currentWeek = startOfWeek(now)
  let earliestWeek: number | undefined
  for (const w of workouts) {
    if (w.endedAt == null) continue
    const week = startOfWeek(w.startedAt)
    if (earliestWeek == null || week < earliestWeek) earliestWeek = week
  }
  // Never average over weeks before the user's first finished workout.
  const rangeStart = rangeWeekStarts(range, now)[0]
  const firstWeek = earliestWeek == null ? rangeStart : Math.max(rangeStart, earliestWeek)
  const weekStarts: number[] = []
  for (let w = firstWeek; w <= currentWeek; w = addWeeks(w, 1)) weekStarts.push(w)

  const index = new Map(weekStarts.map((s, i) => [s, i]))
  const byGroup = new Map<MuscleGroupKey, number[]>(MUSCLE_GROUPS.map((g) => [g.key, weekStarts.map(() => 0)]))

  for (const w of workouts) {
    if (w.endedAt == null) continue
    const week = index.get(startOfWeek(w.startedAt))
    if (week == null) continue
    for (const entry of w.exercises) {
      const exercise = exercisesById.get(entry.exerciseId)
      if (!exercise) continue
      const sets = entry.sets.filter((s) => s.done && isWorkingSet(s)).length
      if (sets === 0) continue
      for (const [key, weight] of groupWeights(exercise)) byGroup.get(key)![week] += sets * weight
    }
  }

  const weeksAveraged = Math.max(0, weekStarts.length - 1)
  return {
    weekStarts,
    weeksAveraged,
    groups: MUSCLE_GROUPS.map((g) => {
      const weeks = byGroup.get(g.key)!
      const full = weeks.slice(0, weeksAveraged)
      return {
        key: g.key,
        label: g.label,
        avgPerWeek: full.length > 0 ? full.reduce((a, b) => a + b, 0) / full.length : 0,
        thisWeek: weeks[weeksAveraged] ?? 0,
        weeks,
      }
    }),
  }
}

export interface MuscleGroupWeekStats {
  /** Full weeks with at least one set. */
  trainedWeeks: number
  /** Full weeks in the average. */
  weeks: number
  /** Full weeks at or above the weekly target. */
  weeksAtTarget: number
  /** Most sets in a full week. */
  bestWeek: number
  /** Sets in the current (partial) week. */
  thisWeek: number
}

/** Detail-line stats for one group; the last entry of `group.weeks` is the current partial week. */
export function muscleGroupWeekStats(
  group: MuscleGroupStats,
  target: number = DEFAULT_WEEKLY_SET_TARGET,
): MuscleGroupWeekStats {
  const full = group.weeks.slice(0, Math.max(0, group.weeks.length - 1))
  return {
    trainedWeeks: full.filter((sets) => sets > 0).length,
    weeks: full.length,
    weeksAtTarget: full.filter((sets) => sets >= target).length,
    bestWeek: full.reduce((best, sets) => Math.max(best, sets), 0),
    thisWeek: group.thisWeek,
  }
}

// ---------- volume ----------

export interface WeekVolume {
  /** Local Monday 00:00 of the week. */
  start: number
  volumeKg: number
}

/** Total training volume per week (kg, per-hand exercises doubled) in the range. */
export function weeklyVolume(
  workouts: Workout[],
  exercisesById: Map<string, Exercise>,
  range: ProgressRange,
  now: number,
): WeekVolume[] {
  const out = rangeWeekStarts(range, now).map((start) => ({ start, volumeKg: 0 }))
  const index = new Map(out.map((w, i) => [w.start, i]))
  for (const w of workouts) {
    if (w.endedAt == null) continue
    const i = index.get(startOfWeek(w.startedAt))
    if (i == null) continue
    out[i].volumeKg += workoutSummary(w, exercisesById).volumeKg
  }
  return out
}

// ---------- PRs ----------

const kindRank = (kind: PRKind) => PR_KIND_ORDER.indexOf(kind)

/**
 * Number of exercises with at least one non-volume PR in a workout. The History badge counts
 * exercises (not PR kinds), so "3 PRs" means three exercises improved; volume-only PRs are noise.
 */
export function prExerciseCount(prs: PersonalRecord[]): number {
  return new Set(prs.filter((p) => p.kind !== 'volume').map((p) => p.exerciseId)).size
}

export interface RecentPR {
  exerciseId: string
  workoutId: string
  date: number
  /** Kinds set for this exercise in this workout, strongest first. */
  kinds: PRKind[]
  /** The best non-volume record (volume only as a last resort). */
  primary: PersonalRecord
}

/**
 * Latest PRs, one row per exercise per workout, newest first.
 * Rows without volume PRs come first; volume-only rows fill any remaining slots.
 */
export function recentPRs(workouts: Workout[], exercisesById: Map<string, Exercise>, limit = 10): RecentPR[] {
  const rows = new Map<string, RecentPR>()
  for (const [workoutId, prs] of detectAllPRs(workouts, exercisesById)) {
    for (const pr of prs) {
      const key = `${workoutId}:${pr.exerciseId}`
      const row = rows.get(key)
      if (!row) {
        rows.set(key, { exerciseId: pr.exerciseId, workoutId, date: pr.date, kinds: [pr.kind], primary: pr })
      } else {
        row.kinds.push(pr.kind)
        // Keep the best non-volume kind as the headline value.
        if (pr.kind !== 'volume' && kindRank(pr.kind) < kindRank(row.primary.kind)) row.primary = pr
      }
    }
  }
  const all = [...rows.values()]
    .map((row) => ({ ...row, kinds: [...new Set(row.kinds)].sort((a, b) => kindRank(a) - kindRank(b)) }))
    .sort((a, b) => b.date - a.date || kindRank(a.primary.kind) - kindRank(b.primary.kind))

  const preferred = all.filter((r) => r.primary.kind !== 'volume')
  if (preferred.length >= limit) return preferred.slice(0, limit)
  const volumeOnly = all.filter((r) => r.primary.kind === 'volume')
  return [...preferred, ...volumeOnly.slice(0, limit - preferred.length)]
}

// ---------- top lifts ----------

export interface TopLiftPoint {
  date: number
  e1rmKg: number
}

export interface TopLift {
  exercise: Exercise
  /** Finished sessions in the range with an e1RM. */
  sessions: number
  firstE1rmKg: number
  lastE1rmKg: number
  points: TopLiftPoint[]
}

/** The most-trained weight_reps exercises in the range, with their e1RM history (oldest first). */
export function topLifts(
  workouts: Workout[],
  exercisesById: Map<string, Exercise>,
  range: ProgressRange,
  now: number,
  limit = 5,
): TopLift[] {
  const byExercise = new Map<string, TopLift>()
  const inRange = workoutsInRange(workouts, range, now).sort((a, b) => a.startedAt - b.startedAt)
  for (const w of inRange) {
    for (const id of new Set(w.exercises.map((e) => e.exerciseId))) {
      const exercise = exercisesById.get(id)
      if (!exercise || exercise.kind !== 'weight_reps') continue
      const stats = sessionStats(w, exercise)
      if (stats?.e1rm == null) continue
      let lift = byExercise.get(id)
      if (!lift) {
        lift = { exercise, sessions: 0, firstE1rmKg: stats.e1rm.value, lastE1rmKg: stats.e1rm.value, points: [] }
        byExercise.set(id, lift)
      }
      lift.sessions++
      lift.lastE1rmKg = stats.e1rm.value
      lift.points.push({ date: w.startedAt, e1rmKg: stats.e1rm.value })
    }
  }
  return [...byExercise.values()]
    .filter((l) => l.points.length >= 2)
    .sort(
      (a, b) =>
        b.sessions - a.sessions ||
        b.points[b.points.length - 1].date - a.points[a.points.length - 1].date ||
        a.exercise.name.localeCompare(b.exercise.name),
    )
    .slice(0, limit)
}
