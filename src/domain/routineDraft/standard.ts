// The parts of a draft that come from general training knowledge instead of the user's log: the
// standard splits, what a balanced week should include, and which exercise fills which gap.
import { areaGroup, type AreaGroup, type MuscleArea } from '../muscleAreas'

export type StandardSplit = 'full-body' | 'upper-lower' | 'push-pull-legs'

export interface StandardDay {
  name: string
  /** Areas that belong here, main work first. */
  areas: readonly MuscleArea[]
  /** Groups it can also take when a lift is done more often than one day a rotation. */
  groups: readonly AreaGroup[]
}

const UPPER: readonly AreaGroup[] = ['chest', 'back', 'shoulders', 'triceps', 'biceps', 'other']
const LOWER: readonly AreaGroup[] = ['legs', 'core']

const STANDARD_DAYS: Record<StandardSplit, readonly StandardDay[]> = {
  'full-body': [
    {
      name: 'Full body A',
      areas: ['legs.quads', 'chest.mid', 'back.mid', 'shoulders.side', 'legs.curl', 'triceps.outer', 'chest.lower', 'back.traps', 'biceps.main', 'core.abs'],
      groups: [...UPPER, ...LOWER],
    },
    {
      name: 'Full body B',
      areas: ['legs.hinge', 'back.lats', 'shoulders.front', 'chest.upper', 'shoulders.rear', 'legs.glutes', 'legs.calves', 'back.lower', 'triceps.long', 'biceps.brachialis', 'core.obliques', 'other.forearms', 'other.neck', 'other.hips'],
      groups: [...UPPER, ...LOWER],
    },
  ],
  'upper-lower': [
    {
      name: 'Upper A',
      areas: ['chest.mid', 'back.mid', 'shoulders.side', 'chest.lower', 'back.traps', 'biceps.main', 'triceps.outer'],
      groups: UPPER,
    },
    { name: 'Lower A', areas: ['legs.quads', 'legs.curl', 'legs.calves', 'core.abs'], groups: LOWER },
    {
      name: 'Upper B',
      areas: ['back.lats', 'chest.upper', 'shoulders.front', 'shoulders.rear', 'triceps.long', 'biceps.brachialis', 'other.forearms', 'other.neck'],
      groups: UPPER,
    },
    { name: 'Lower B', areas: ['legs.hinge', 'legs.glutes', 'back.lower', 'core.obliques', 'other.hips'], groups: LOWER },
  ],
  'push-pull-legs': [
    {
      name: 'Push',
      areas: ['chest.mid', 'chest.upper', 'shoulders.front', 'chest.lower', 'shoulders.side', 'triceps.long', 'triceps.outer'],
      groups: ['chest', 'triceps'],
    },
    {
      name: 'Pull',
      areas: ['back.lats', 'back.mid', 'shoulders.rear', 'back.traps', 'back.lower', 'biceps.main', 'biceps.brachialis', 'other.forearms', 'other.neck'],
      groups: ['back', 'biceps'],
    },
    {
      name: 'Legs',
      areas: ['legs.quads', 'legs.hinge', 'legs.curl', 'legs.glutes', 'legs.calves', 'core.abs', 'core.obliques', 'other.hips'],
      groups: LOWER,
    },
  ],
}

export const STANDARD_SPLITS = Object.keys(STANDARD_DAYS) as StandardSplit[]

/** Days of a split. Upper/lower only gets A and B days when there are enough lifts to fill them. */
export function standardDays(split: StandardSplit, lifts: readonly { area: MuscleArea | undefined }[]): readonly StandardDay[] {
  const days = STANDARD_DAYS[split]
  if (split !== 'upper-lower') return days
  const count = (groups: readonly AreaGroup[]) => lifts.filter((l) => l.area && groups.includes(areaGroup(l.area))).length
  if (count(UPPER) >= 8 && count(LOWER) >= 5) return days
  const [upperA, lowerA, upperB, lowerB] = days
  return [
    { name: 'Upper', areas: [...upperA.areas, ...upperB.areas], groups: UPPER },
    { name: 'Lower', areas: [...lowerA.areas, ...lowerB.areas], groups: LOWER },
  ]
}

/** Standard split for how often someone trains. */
export function standardSplitFor(perWeek: number): StandardSplit {
  return perWeek < 3.5 ? 'full-body' : perWeek < 4.75 ? 'upper-lower' : 'push-pull-legs'
}

export interface Gap {
  area: MuscleArea
  /** Muscle groups of the day it goes on, best fit first. It's skipped when no day trains any of them. */
  hosts: readonly AreaGroup[]
  /** Candidates, best first; the first one that suits the user's equipment is used. */
  exerciseIds: readonly string[]
}

/**
 * What a balanced week includes, most important first. The rest is left out on purpose, because other
 * exercises already work it: lower chest, traps, lower back, glutes, obliques, the outer triceps (any
 * press or extension) and the brachialis (any curl). The coverage grid still shows those as not covered.
 */
export const GAPS: readonly Gap[] = [
  {
    area: 'back.mid',
    hosts: ['back'],
    exerciseIds: ['Seated_Cable_Rows', 'One-Arm_Dumbbell_Row', 'extra_seated_row_machine', 'Bent_Over_Barbell_Row', 'Inverted_Row'],
  },
  {
    area: 'back.lats',
    hosts: ['back'],
    exerciseIds: ['Wide-Grip_Lat_Pulldown', 'extra_assisted_pull_up_machine'],
  },
  {
    area: 'legs.quads',
    hosts: ['legs'],
    exerciseIds: ['Leg_Press', 'Barbell_Squat', 'Goblet_Squat', 'Dumbbell_Lunges', 'Bodyweight_Squat', 'Squats_-_With_Bands'],
  },
  {
    area: 'chest.mid',
    hosts: ['chest'],
    exerciseIds: ['Dumbbell_Bench_Press', 'Machine_Bench_Press', 'Barbell_Bench_Press_-_Medium_Grip', 'Pushups'],
  },
  {
    area: 'legs.hinge',
    hosts: ['legs'],
    exerciseIds: ['Romanian_Deadlift', 'extra_romanian_deadlift_dumbbell', 'extra_kettlebell_swing', 'Band_Good_Morning'],
  },
  {
    area: 'shoulders.front',
    hosts: ['shoulders', 'chest'],
    exerciseIds: ['Dumbbell_Shoulder_Press', 'Machine_Shoulder_Military_Press', 'Standing_Military_Press', 'Shoulder_Press_-_With_Bands'],
  },
  {
    area: 'legs.curl',
    hosts: ['legs'],
    exerciseIds: ['Seated_Leg_Curl', 'Lying_Leg_Curls'],
  },
  {
    area: 'chest.upper',
    hosts: ['chest'],
    exerciseIds: ['Incline_Dumbbell_Press', 'Barbell_Incline_Bench_Press_-_Medium_Grip', 'extra_incline_chest_press_machine'],
  },
  {
    area: 'shoulders.rear',
    hosts: ['back', 'shoulders'],
    exerciseIds: ['Face_Pull', 'Reverse_Machine_Flyes', 'Reverse_Flyes', 'Band_Pull_Apart'],
  },
  {
    area: 'shoulders.side',
    hosts: ['shoulders', 'chest'],
    exerciseIds: ['Side_Lateral_Raise', 'Standing_Low-Pulley_Deltoid_Raise', 'Lateral_Raise_-_With_Bands'],
  },
  {
    area: 'triceps.long',
    hosts: ['triceps', 'chest'],
    exerciseIds: ['Cable_Rope_Overhead_Triceps_Extension', 'Standing_Dumbbell_Triceps_Extension', 'EZ-Bar_Skullcrusher', 'Speed_Band_Overhead_Triceps'],
  },
  {
    area: 'biceps.main',
    hosts: ['biceps', 'back'],
    exerciseIds: ['Dumbbell_Bicep_Curl', 'Barbell_Curl', 'Standing_Biceps_Cable_Curl'],
  },
  {
    area: 'legs.calves',
    hosts: ['legs'],
    exerciseIds: ['Standing_Calf_Raises', 'Calf_Raise_On_A_Dumbbell', 'Calf_Raises_-_With_Bands'],
  },
  {
    area: 'core.abs',
    hosts: ['core', 'legs'],
    exerciseIds: ['Cable_Crunch', 'Plank'],
  },
].map((g) => ({ ...g, exerciseIds: g.exerciseIds.map((id) => `lib:${id}`) }) as Gap)
