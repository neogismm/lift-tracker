import type { Equipment, Settings, Unit } from './types'

export const DEFAULT_STEPS: Record<Unit, Record<Equipment, number>> = {
  kg: {
    barbell: 2.5,
    dumbbell: 2, // per hand
    kettlebell: 4,
    machine: 5,
    cable: 2.5,
    bodyweight: 2.5, // added weight
    band: 0,
    other: 2.5,
  },
  lb: {
    barbell: 5,
    dumbbell: 5,
    kettlebell: 9,
    machine: 10,
    cable: 5,
    bodyweight: 5,
    band: 0,
    other: 5,
  },
}

export function defaultSettings(): Settings {
  return {
    unit: 'kg',
    defaultSets: 3,
    defaultRepMin: 5,
    defaultRepMax: 10,
    steps: structuredClone(DEFAULT_STEPS),
    updatedAt: 0,
  }
}
