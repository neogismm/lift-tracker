import { describe, expect, it } from 'vitest'
import { LIBRARY } from '../data/library'
import { AREA_ROWS, areaOf, areasCovered, isLift } from './muscleAreas'
import type { Exercise } from './types'

const named = (name: string) => {
  const e = LIBRARY.find((x) => x.name === name)
  if (!e) throw new Error(`not in the library: ${name}`)
  return e
}
const custom = (name: string, extra: Partial<Exercise> = {}): Exercise => ({
  id: `custom:${name}`,
  name,
  primaryMuscles: [],
  secondaryMuscles: [],
  equipment: 'other',
  kind: 'weight_reps',
  isCustom: true,
  perHand: false,
  ...extra,
})

describe('areaOf', () => {
  it.each([
    ['Bench Press (Barbell)', 'chest.mid'],
    ['Incline Bench Press (Dumbbell)', 'chest.upper'],
    ['Chest Dip', 'chest.lower'],
    ['Push-Up', 'chest.mid'],
    ['Lat Pulldown (Cable)', 'back.lats'],
    ['Seated Row (Cable)', 'back.mid'],
    ['Shrug (Barbell)', 'back.traps'],
    ['Back Extension', 'back.lower'],
    ['Shoulder Press (Dumbbell)', 'shoulders.front'],
    ['Lateral Raise (Dumbbell)', 'shoulders.side'],
    ['Face Pull (Cable)', 'shoulders.rear'],
    ['Skullcrusher (EZ Bar)', 'triceps.long'],
    ['Triceps Pushdown (Cable)', 'triceps.outer'],
    ['Biceps Curl (Barbell)', 'biceps.main'],
    ['Hammer Curl (Dumbbell)', 'biceps.brachialis'],
    ['Squat (Barbell)', 'legs.quads'],
    ['Deadlift (Barbell)', 'legs.hinge'],
    ['Romanian Deadlift (Barbell)', 'legs.hinge'],
    ['Seated Leg Curl (Machine)', 'legs.curl'],
    ['Standing Calf Raise (Machine)', 'legs.calves'],
    ['Hanging Leg Raise', 'core.abs'],
    ['Trap Bar Deadlift', 'legs.hinge'],
    ['Swing (Kettlebell)', 'legs.hinge'],
    ['Bench Press - Powerlifting (Barbell)', 'chest.mid'],
    ['Floor Press (Dumbbell)', 'chest.mid'],
    ['Close-Grip Bench Press (Barbell)', 'triceps.outer'],
    ['Hip Adduction (Cable)', 'other.hips'],
  ])('%s → %s', (name, area) => {
    expect(areaOf(named(name))).toBe(area)
  })

  it.each([
    ['Hotel gym incline chest press', 'chest.upper'],
    ['Standing wrist curl', 'other.forearms'],
    ['Wide grip lat pulldown', 'back.lats'],
    ['Close grip row', 'back.mid'],
    ['Chest supported row', 'back.mid'],
    ['Grip trainer', 'other.forearms'],
    ['Shoulder shrugs', 'back.traps'],
    ['Reverse fly', 'shoulders.rear'],
    ['Weighted dips', 'chest.lower'],
    ['My favourite thing', undefined],
  ])('reads the muscle of a custom exercise saved without one: %s → %s', (name, area) => {
    expect(areaOf(custom(name))).toBe(area)
  })

  it('leaves out stretches and cardio, keeps holds', () => {
    expect(isLift(named('Plank'))).toBe(true)
    expect(isLift(named('Stairmaster'))).toBe(false)
    expect(isLift(named('Hamstring Stretch'))).toBe(false)
    expect(isLift(custom('Morning run', { kind: 'duration' }))).toBe(false)
    for (const name of ['L-sit', 'Crunch hold', 'Trunk hold', 'Farmers walk']) {
      expect(isLift(custom(name, { kind: 'duration' })), name).toBe(true)
    }
    for (const name of ['Treadmill', 'Elliptical', 'Rowing machine', 'Yoga', 'Jump rope']) {
      expect(isLift(custom(name, { kind: 'duration' })), name).toBe(false)
    }
    expect(areaOf(named('Hamstring Stretch'))).toBeUndefined()
  })
})

it('covers glutes and lower back through big lifts', () => {
  expect(areasCovered(named('Deadlift (Barbell)'))).toEqual(expect.arrayContaining(['legs.hinge', 'legs.glutes']))
  expect(areasCovered(named('Biceps Curl (Barbell)'))).toEqual(['biceps.main'])
})

it('every cell of the coverage grid has at least one library exercise', () => {
  const areas = new Set(LIBRARY.flatMap(areasCovered))
  for (const row of AREA_ROWS) for (const cell of row.cells) expect(cell.areas.some((a) => areas.has(a)), `${row.label} ${cell.label}`).toBe(true)
})
