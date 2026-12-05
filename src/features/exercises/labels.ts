import type { Equipment, Exercise, ExerciseKind, Muscle } from '../../domain/types'

export const KIND_LABEL: Record<ExerciseKind, string> = {
  weight_reps: 'Weight × reps',
  bodyweight_reps: 'Bodyweight × reps',
  duration: 'Duration',
  distance: 'Distance',
}

export const KIND_HINT: Record<ExerciseKind, string> = {
  weight_reps: 'Bench press, curls',
  bodyweight_reps: 'Pull-ups, dips',
  duration: 'Plank, holds',
  distance: 'Run, row, bike',
}

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  kettlebell: 'Kettlebell',
  machine: 'Machine',
  cable: 'Cable',
  bodyweight: 'Bodyweight',
  band: 'Band',
  other: 'Other',
}

export function muscleLabel(m: Muscle): string {
  return m[0].toUpperCase() + m.slice(1)
}

/** "Barbell · Chest, Triceps" */
export function exerciseSubtitle(e: Exercise): string {
  const muscles = e.primaryMuscles.map(muscleLabel).join(', ')
  return muscles ? `${EQUIPMENT_LABEL[e.equipment]} · ${muscles}` : EQUIPMENT_LABEL[e.equipment]
}
