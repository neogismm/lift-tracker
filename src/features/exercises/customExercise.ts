import { newId } from '../../domain/ids'
import type { Equipment, Exercise, ExerciseKind, Muscle } from '../../domain/types'

export interface CustomExerciseDraft {
  name: string
  kind: ExerciseKind
  equipment: Equipment
  primaryMuscles: Muscle[]
  secondaryMuscles: Muscle[]
  perHand: boolean
}

export function draftFrom(e: Exercise | undefined, initialName = ''): CustomExerciseDraft {
  if (e)
    return {
      name: e.name,
      kind: e.kind,
      equipment: e.equipment,
      primaryMuscles: e.primaryMuscles,
      secondaryMuscles: e.secondaryMuscles,
      perHand: e.perHand,
    }
  const equipment = guessEquipment(initialName) ?? 'other'
  return {
    name: initialName,
    kind: guessKind(equipment),
    equipment,
    primaryMuscles: [],
    secondaryMuscles: [],
    perHand: equipment === 'dumbbell',
  }
}

const EQUIPMENT_WORDS: [RegExp, Equipment][] = [
  [/\b(dumbbells?|db)\b/i, 'dumbbell'],
  [/\b(kettlebells?|kb)\b/i, 'kettlebell'],
  [/\b(smith|machine|leverage|hammer strength)\b/i, 'machine'],
  [/\b(cable|pulley|rope)\b/i, 'cable'],
  [/\b(barbell|bb|ez[- ]?bar|trap bar|landmine)\b/i, 'barbell'],
  [/\bbands?\b/i, 'band'],
  [/\b(bodyweight|bw|push-?ups?|pull-?ups?|chin-?ups?|dips?)\b/i, 'bodyweight'],
]

/** Best guess from a typed name, e.g. "Cable Y-Raise" → cable. */
export function guessEquipment(name: string): Equipment | undefined {
  return EQUIPMENT_WORDS.find(([re]) => re.test(name))?.[1]
}

export function guessKind(equipment: Equipment): ExerciseKind {
  return equipment === 'bodyweight' ? 'bodyweight_reps' : 'weight_reps'
}

/**
 * Builds the Exercise to save. Keeps id/createdAt (and any extra fields) when editing.
 * Never sets undefined-valued keys (Firestore rejects them).
 */
export function buildCustomExercise(draft: CustomExerciseDraft, existing?: Exercise, now = Date.now()): Exercise {
  const primary = [...new Set(draft.primaryMuscles)]
  return {
    ...existing,
    id: existing?.id ?? `custom:${newId()}`,
    name: draft.name.trim().replace(/\s+/g, ' '),
    kind: draft.kind,
    equipment: draft.equipment,
    primaryMuscles: primary,
    secondaryMuscles: [...new Set(draft.secondaryMuscles)].filter((m) => !primary.includes(m)),
    perHand: draft.kind === 'weight_reps' && draft.perHand,
    isCustom: true,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }
}
