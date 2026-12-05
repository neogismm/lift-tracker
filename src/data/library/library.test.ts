import { describe, expect, it } from 'vitest'
import { EQUIPMENT, MUSCLES, type ExerciseKind } from '../../domain/types'
import { getExerciseInstructions, getLibraryExercise, LIBRARY } from './index'

/** Ids from the original 35-exercise seed; demo data and early user data reference them. */
const SEED_IDS = [
  'lib:Barbell_Bench_Press_-_Medium_Grip', 'lib:Barbell_Squat', 'lib:Barbell_Deadlift', 'lib:Romanian_Deadlift',
  'lib:Standing_Military_Press', 'lib:Bent_Over_Barbell_Row', 'lib:Barbell_Curl', 'lib:Barbell_Hip_Thrust',
  'lib:Dumbbell_Bench_Press', 'lib:Incline_Dumbbell_Press', 'lib:Dumbbell_Shoulder_Press', 'lib:Side_Lateral_Raise',
  'lib:Dumbbell_Bicep_Curl', 'lib:Hammer_Curls', 'lib:One-Arm_Dumbbell_Row', 'lib:Dumbbell_Lunges', 'lib:Goblet_Squat',
  'lib:Triceps_Pushdown', 'lib:Lying_Triceps_Press', 'lib:Wide-Grip_Lat_Pulldown', 'lib:Seated_Cable_Rows',
  'lib:Face_Pull', 'lib:Cable_Crossover', 'lib:Leg_Press', 'lib:Leg_Extensions', 'lib:Lying_Leg_Curls',
  'lib:Standing_Calf_Raises', 'lib:Pullups', 'lib:Chin-Up', 'lib:Dips_-_Triceps_Version', 'lib:Pushups',
  'lib:Hanging_Leg_Raise', 'lib:Plank', 'lib:Running_Treadmill', 'lib:Rowing_Stationary',
]

const KINDS: ExerciseKind[] = ['weight_reps', 'bodyweight_reps', 'duration', 'distance']

describe('exercise library', () => {
  it('has the full dataset', () => {
    expect(LIBRARY.length).toBeGreaterThanOrEqual(850)
  })

  it('keeps every seed id resolving, with the kind the demo data logs', () => {
    for (const id of SEED_IDS) expect(getLibraryExercise(id), id).toBeDefined()
    expect(getLibraryExercise('lib:Plank')!.kind).toBe('duration')
    expect(getLibraryExercise('lib:Running_Treadmill')!.kind).toBe('distance')
    expect(getLibraryExercise('lib:Pullups')!.kind).toBe('bodyweight_reps')
    expect(getLibraryExercise('lib:Dips_-_Triceps_Version')!.kind).toBe('bodyweight_reps')
    expect(getLibraryExercise('lib:Barbell_Squat')!.kind).toBe('weight_reps')
    expect(getLibraryExercise('lib:Dumbbell_Shoulder_Press')!.perHand).toBe(true)
    expect(getLibraryExercise('lib:Barbell_Bench_Press_-_Medium_Grip')!.perHand).toBe(false)
  })

  it('has unique ids and names', () => {
    expect(new Set(LIBRARY.map((e) => e.id)).size).toBe(LIBRARY.length)
    expect(new Set(LIBRARY.map((e) => e.name.toLowerCase())).size).toBe(LIBRARY.length)
  })

  it('has a valid kind, equipment and muscles on every entry', () => {
    for (const e of LIBRARY) {
      expect(e.id, e.id).toMatch(/^lib:[\w-]+$/)
      expect(e.name.trim(), e.id).toBe(e.name)
      expect(e.name.length, e.id).toBeGreaterThan(1)
      expect(KINDS, e.id).toContain(e.kind)
      expect(EQUIPMENT, e.id).toContain(e.equipment)
      expect(e.primaryMuscles.length, e.id).toBeGreaterThan(0)
      for (const m of [...e.primaryMuscles, ...e.secondaryMuscles]) expect(MUSCLES, `${e.id} ${m}`).toContain(m)
      expect(e.isCustom).toBe(false)
      if (e.perHand) expect(e.kind, e.id).toBe('weight_reps')
      for (const url of e.images ?? []) expect(url).toMatch(/^https:\/\/raw\.githubusercontent\.com\/.+\.jpg$/)
    }
  })

  it('has no foam-roll entries and includes the extra gym staples', () => {
    expect(LIBRARY.some((e) => /SMR/.test(e.name))).toBe(false)
    const names = new Set(LIBRARY.map((e) => e.name))
    for (const n of ['Pec Deck (Machine)', 'Hack Squat (Machine)', 'Bulgarian Split Squat (Dumbbell)', 'Lateral Raise (Cable)',
      'Chest Press (Machine)', 'Squat (Smith Machine)', 'Assisted Pull-Up (Machine)'])
      expect(names, n).toContain(n)
  })

  it('lazy-loads instructions', async () => {
    const steps = await getExerciseInstructions('lib:Barbell_Squat')
    expect(steps?.length).toBeGreaterThan(0)
    expect(await getExerciseInstructions('custom:abc')).toBeUndefined()
    expect(LIBRARY.every((e) => e.instructions === undefined)).toBe(true)
  })
})
