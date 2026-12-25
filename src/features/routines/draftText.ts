// Wording for drafted routines (see src/domain/routineDraft).
import { MIN_WORKOUTS, type DraftExercise, type SplitChoice } from '../../domain/routineDraft'
import type { Exercise, ExerciseKind } from '../../domain/types'
import type { MuscleArea } from '../../domain/muscleAreas'
import { exerciseName } from '../today/exerciseName'
import { prescriptionLabel } from './routineModel'

export const SPLIT_LABEL: Record<SplitChoice, string> = {
  own: 'How you train now',
  'full-body': 'Full body',
  'upper-lower': 'Upper/Lower',
  'push-pull-legs': 'Push/Pull/Legs',
}

/** Areas the draft can add an exercise for. */
const GAP_LABEL: Partial<Record<MuscleArea, string>> = {
  'chest.upper': 'Upper chest',
  'chest.mid': 'Chest',
  'back.lats': 'Lats',
  'back.mid': 'Mid back',
  'shoulders.front': 'Front delts',
  'shoulders.side': 'Side delts',
  'shoulders.rear': 'Rear delts',
  'triceps.long': 'Triceps long head',
  'biceps.main': 'Biceps',
  'legs.quads': 'Quads',
  'legs.hinge': 'Hip hinges',
  'legs.curl': 'Leg curls',
  'legs.calves': 'Calves',
  'core.abs': 'Abs',
}

const times = (n: number) => `${n} ${n === 1 ? 'time' : 'times'}`
const gapLabel = (e: DraftExercise) => (e.area && GAP_LABEL[e.area]) || 'This area'

export function draftPrescription(e: DraftExercise, kind: ExerciseKind = 'weight_reps'): string {
  return prescriptionLabel({ ...e, id: '' }, kind)
}

/** One line under the exercise: where it comes from. */
export function draftSource(e: DraftExercise): string {
  return e.isNew ? `${gapLabel(e)}: none lately` : `done ${times(e.timesAnyVersion)}`
}

/** The full reason, for the exercise's sheet. */
export function draftReason(e: DraftExercise, workoutsUsed: number, byId: Map<string, Exercise>): string {
  if (e.isNew) {
    return `${gapLabel(e)}: nothing you do regularly covers this, so the draft adds one exercise. It starts at ${e.sets} sets.`
  }
  if (e.fillsGap) {
    return `${gapLabel(e)}: nothing you do regularly covers this, so the draft adds one you've done before (${times(e.timesDone)} in your last ${workoutsUsed} workouts).`
  }
  const did = `You did this in ${e.timesDone} of your last ${workoutsUsed} workouts.`
  const versions = e.alternatives.filter((a) => a.timesDone > 0)
  if (versions.length === 0) return did
  const list = versions.map((v) => `${exerciseName(byId, v.exerciseId)} (${times(v.timesDone)})`)
  return `${did} You also did ${list.join(', ')}, which fills the same spot.`
}

/** For the empty Routines tab, while there's too little history: what it takes to get a draft. */
export function draftHint(workoutsLeft: number): string {
  return workoutsLeft >= MIN_WORKOUTS
    ? `Or log ${MIN_WORKOUTS} workouts, and the app drafts one from the exercises you do.`
    : `${workoutsLeft} more ${workoutsLeft === 1 ? 'workout' : 'workouts'}, and the app drafts one from the exercises you do.`
}
