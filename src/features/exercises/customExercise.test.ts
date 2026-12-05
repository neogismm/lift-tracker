import { describe, expect, it } from 'vitest'
import type { Exercise } from '../../domain/types'
import { buildCustomExercise, draftFrom, guessEquipment } from './customExercise'

describe('custom exercise helpers', () => {
  it('guesses equipment from the name', () => {
    expect(guessEquipment('Cable Y-Raise')).toBe('cable')
    expect(guessEquipment('DB Spider Curl')).toBe('dumbbell')
    expect(guessEquipment('Smith Lunge')).toBe('machine')
    expect(guessEquipment('Ring Push-Up')).toBe('bodyweight')
    expect(guessEquipment('Sled Sprint')).toBeUndefined()
    expect(draftFrom(undefined, 'Weighted Dips')).toMatchObject({ equipment: 'bodyweight', kind: 'bodyweight_reps' })
    expect(draftFrom(undefined, 'Dumbbell Y-Raise')).toMatchObject({ equipment: 'dumbbell', kind: 'weight_reps', perHand: true })
  })

  it('builds a new exercise with a custom id and no undefined keys', () => {
    const e = buildCustomExercise(
      { name: '  Sled   Push ', kind: 'duration', equipment: 'other', primaryMuscles: ['quadriceps', 'quadriceps'], secondaryMuscles: ['quadriceps', 'glutes'], perHand: true },
      undefined,
      100,
    )
    expect(e).toEqual({
      id: expect.stringMatching(/^custom:.+/),
      name: 'Sled Push',
      kind: 'duration',
      equipment: 'other',
      primaryMuscles: ['quadriceps'],
      secondaryMuscles: ['glutes'],
      perHand: false, // only meaningful for weight × reps
      isCustom: true,
      createdAt: 100,
      updatedAt: 100,
    })
    expect(Object.values(e).includes(undefined)).toBe(false)
  })

  it('keeps id, createdAt and extra fields when editing', () => {
    const existing: Exercise = {
      id: 'custom:x', name: 'Old', kind: 'weight_reps', equipment: 'cable', primaryMuscles: ['chest'], secondaryMuscles: [],
      perHand: false, isCustom: true, aliases: ['foo'], createdAt: 5, updatedAt: 5,
    }
    const e = buildCustomExercise({ ...draftFrom(existing), name: 'New' }, existing, 9)
    expect(e).toMatchObject({ id: 'custom:x', name: 'New', aliases: ['foo'], createdAt: 5, updatedAt: 9 })
  })
})
