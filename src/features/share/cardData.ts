import type { PersonalRecord } from '../../domain/analytics'
import type { Exercise, Unit, Workout } from '../../domain/types'
import { formatDuration } from '../../domain/units'
import { formatSets } from '../exercise-detail/formatSets'
import { summarizeWorkout } from '../workout/logic'
import { describePRs, formatShareDate, formatShareVolume, groupPRs } from './text'

export interface ShareCardStat {
  label: string
  value: string
}

export interface ShareCardPR {
  name: string
  detail: string
}

export interface ShareCardExercise {
  name: string
  sets: string
}

/** Everything the canvas needs, already formatted in the user's unit. */
export interface ShareCardData {
  title: string
  date: string
  stats: ShareCardStat[]
  prs: ShareCardPR[]
  exercises: ShareCardExercise[]
}

export function buildShareCardData({
  workout,
  prs,
  unit,
  exercisesById,
}: {
  workout: Workout
  prs: readonly PersonalRecord[]
  unit: Unit
  exercisesById: Map<string, Exercise>
}): ShareCardData {
  const summary = summarizeWorkout(workout, exercisesById)
  const nameOf = (exerciseId: string) => exercisesById.get(exerciseId)?.name ?? 'Unknown exercise'

  return {
    title: workout.name.trim() || 'Workout',
    date: formatShareDate(workout.startedAt),
    stats: [
      { label: 'Duration', value: formatDuration(summary.durationMs / 1000) },
      { label: 'Sets', value: String(summary.sets) },
      { label: 'Volume', value: formatShareVolume(summary.volumeKg, unit) },
    ],
    prs: groupPRs(prs).map((group) => {
      const extra = group.records.length - 1
      return {
        name: nameOf(group.exerciseId),
        detail: `${describePRs(group.records.slice(0, 1), unit)}${extra > 0 ? ` · +${extra} more` : ''}`,
      }
    }),
    exercises: workout.exercises.map((entry) => {
      const exercise = exercisesById.get(entry.exerciseId)
      const done = entry.sets.filter((s) => s.done && s.type !== 'warmup')
      const sets =
        done.length === 0
          ? '—'
          : exercise
            ? `${formatSets(done, exercise, unit)}${exercise.perHand ? ' · per hand' : ''}`
            : `${done.length} ${done.length === 1 ? 'set' : 'sets'}`
      return { name: nameOf(entry.exerciseId), sets }
    }),
  }
}
