// Pure helpers for the live logger's "Still to hit this week" suggestions.
// Coverage maths lives in src/domain/analytics/coverage.ts; this file only shapes it for the UI.
import { usualExercises, type GroupCoverage, type MuscleGroupKey, type UsualExercise } from '../../domain/analytics'
import type { Exercise, Workout } from '../../domain/types'
import { formatNumber } from '../../domain/units'

/** Chips shown before the user asks for the rest of the groups. */
export const CHIP_LIMIT = 6

/** Groups that still need work, least covered first (weeklyCoverage already sorts that way). */
export function remainingGroups(coverage: readonly GroupCoverage[]): GroupCoverage[] {
  return coverage.filter((g) => g.status !== 'done')
}

/** "2.5/10" (sets can be halves: primary 1, secondary ½). */
export function setsLabel(group: GroupCoverage): string {
  return `${formatNumber(group.sets)}/${formatNumber(group.target)}`
}

/** "Back 0/10" — the visible chip text. */
export function chipLabel(group: GroupCoverage): string {
  return `${group.label} ${setsLabel(group)}`
}

/** "Back · 0 / 10 sets this week" — the suggestion sheet's title. */
export function sheetTitle(group: GroupCoverage): string {
  return `${group.label} · ${formatNumber(group.sets)} / ${formatNumber(group.target)} sets this week`
}

/** "done this week" or "last done 8 days ago" (local calendar days). */
export function lastDoneLabel(lastDoneAt: number, doneThisWeek: boolean, now: number): string {
  if (doneThisWeek) return 'done this week'
  const localDay = (ms: number) => {
    const d = new Date(ms)
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }
  const days = Math.max(1, Math.round((localDay(now) - localDay(lastDoneAt)) / 86_400_000))
  return `last done ${days} ${days === 1 ? 'day' : 'days'} ago`
}

/**
 * Workouts with the live draft swapped in (or appended), for weeklyCoverage/usualExercises.
 * The draft is the only live copy of ticked sets until the debounce writes it to the store.
 */
export function withLiveWorkout(workouts: readonly Workout[], live: Workout): Workout[] {
  return workouts.some((w) => w.id === live.id)
    ? workouts.map((w) => (w.id === live.id ? live : w))
    : [...workouts, live]
}

/** Usual exercises for a group, minus the ones already in the workout. */
export function groupSuggestions(
  workouts: readonly Workout[],
  exercisesById: Map<string, Exercise>,
  now: number,
  group: MuscleGroupKey,
  excludeExerciseIds: Iterable<string> = [],
): UsualExercise[] {
  const exclude = new Set(excludeExerciseIds)
  return usualExercises(workouts, exercisesById, now, { group }).filter((u) => !exclude.has(u.exerciseId))
}
