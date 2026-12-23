import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../../domain/defaults'
import type { Routine, RoutineDay, RoutineExercise, SetType, Workout, WorkoutExercise, WorkoutSet } from '../../domain/types'
import {
  isShrinkChange,
  offeredChanges,
  applyRoutineChanges,
  describeChange,
  diffRoutineDay,
  doneWorkingSetCount,
  findSyncTarget,
  linkToRoutine,
  routineFromWorkout,
  type SyncChange,
} from './sync'

const settings = defaultSettings()

function rx(id: string, exerciseId: string, sets = 3, extra: Partial<RoutineExercise> = {}): RoutineExercise {
  return { id, exerciseId, sets, repMin: 5, repMax: 10, ...extra }
}

function set(type: SetType = 'working', done = true): WorkoutSet {
  return { id: `s${Math.random()}`, type, done, ...(done ? { reps: 8, weightKg: 60 } : {}) }
}

function entry(
  id: string,
  exerciseId: string,
  sets: WorkoutSet[],
  extra: Partial<WorkoutExercise> = {},
): WorkoutExercise {
  return { id, exerciseId, sets, ...extra }
}

function makeDay(exercises: RoutineExercise[], id = 'd1', name = 'Push'): RoutineDay {
  return { id, name, exercises }
}

function makeRoutine(day: RoutineDay, extra: Partial<Routine> = {}): Routine {
  return { id: 'r1', name: 'PPL', days: [day], createdAt: 1, updatedAt: 1, ...extra }
}

function makeWorkout(exercises: WorkoutExercise[], extra: Partial<Workout> = {}): Workout {
  return { id: 'w1', name: 'Push', routineId: 'r1', routineDayId: 'd1', startedAt: 1, endedAt: 2, updatedAt: 2, exercises, ...extra }
}

function checker() {
  let n = 0
  return () => `new${++n}`
}

const all = (changes: SyncChange[]) => new Set(changes.map((c) => c.id))

describe('doneWorkingSetCount', () => {
  it('counts done working and failure sets only', () => {
    expect(
      doneWorkingSetCount(
        entry('e', 'lib:x', [
          set('working'),
          set('failure'),
          set('warmup'),
          set('drop'),
          set('working', false),
        ]),
      ),
    ).toBe(2)
  })
})

describe('diffRoutineDay', () => {
  const day = makeDay([rx('a', 'lib:bench'), rx('b', 'lib:row')])

  it('returns no changes when the workout matches the template', () => {
    const workout = makeWorkout([
      entry('e1', 'lib:bench', [set(), set(), set()], { routineExerciseId: 'a' }),
      entry('e2', 'lib:row', [set(), set(), set()], { routineExerciseId: 'b' }),
    ])
    expect(diffRoutineDay(workout, day)).toEqual([])
  })

  it('detects added exercises in workout order', () => {
    const workout = makeWorkout([
      entry('e1', 'lib:bench', [set(), set(), set()], { routineExerciseId: 'a' }),
      entry('e2', 'lib:fly', [set(), set()]),
      entry('e3', 'lib:row', [set(), set(), set()], { routineExerciseId: 'b' }),
    ])
    expect(diffRoutineDay(workout, day)).toEqual([{ id: 'add:e2', kind: 'add', entryId: 'e2', exerciseId: 'lib:fly' }])
  })

  it('detects skipped template rows, including rows removed from the workout', () => {
    const workout = makeWorkout([
      entry('e1', 'lib:bench', [set('warmup')], { routineExerciseId: 'a' }),
    ])
    expect(diffRoutineDay(workout, day)).toEqual([
      { id: 'remove:a', kind: 'remove', routineExerciseId: 'a', exerciseId: 'lib:bench', reason: 'skipped' },
      { id: 'remove:b', kind: 'remove', routineExerciseId: 'b', exerciseId: 'lib:row', reason: 'missing' },
    ])
  })

  it('detects swaps and set-count changes separately, with stable row ids', () => {
    const workout = makeWorkout([
      entry('e1', 'lib:dumbbell-press', [set(), set(), set(), set(), set()], { routineExerciseId: 'a' }),
      entry('e2', 'lib:row', [set(), set(), set()], { routineExerciseId: 'b' }),
    ])
    expect(diffRoutineDay(workout, day)).toEqual([
      { id: 'swap:a', kind: 'swap', routineExerciseId: 'a', entryId: 'e1', fromExerciseId: 'lib:bench', toExerciseId: 'lib:dumbbell-press' },
      { id: 'sets:a', kind: 'sets', routineExerciseId: 'a', entryId: 'e1', exerciseId: 'lib:bench', sets: 5, previousSets: 3 },
    ])
  })

  it('treats a second entry with the same routineExerciseId as added (duplicate exercises)', () => {
    const workout = makeWorkout([
      entry('e1', 'lib:bench', [set(), set(), set()], { routineExerciseId: 'a' }),
      entry('e2', 'lib:bench', [set(), set()], { routineExerciseId: 'a' }),
      entry('e3', 'lib:row', [set(), set(), set()], { routineExerciseId: 'b' }),
    ])
    expect(diffRoutineDay(workout, day)).toEqual([{ id: 'add:e2', kind: 'add', entryId: 'e2', exerciseId: 'lib:bench' }])
  })

  it('treats an unknown routineExerciseId as an added exercise', () => {
    const workout = makeWorkout([
      entry('e1', 'lib:bench', [set(), set(), set()], { routineExerciseId: 'gone' }),
      entry('e2', 'lib:row', [set(), set(), set()], { routineExerciseId: 'b' }),
    ])
    expect(diffRoutineDay(workout, day).map((c) => c.kind)).toEqual(['add', 'remove'])
    expect(diffRoutineDay(workout, day)[0]).toMatchObject({ id: 'add:e1', kind: 'add' })
  })
})

describe('applyRoutineChanges', () => {
  const day = makeDay([rx('a', 'lib:bench'), rx('b', 'lib:row')])
  const routine = makeRoutine(day)
  const workout = makeWorkout([
    entry('e1', 'lib:fly', [set(), set()], { routineExerciseId: 'a' }),
    entry('e2', 'lib:bench', [set(), set(), set(), set()], {
      target: { sets: 4, repMin: 8, repMax: 12, targetRpe: 8 },
    }),
    entry('e3', 'lib:row', [set(), set(), set()], { routineExerciseId: 'b' }),
  ])

  function apply(selected: ReadonlySet<string>, changes = diffRoutineDay(workout, day)) {
    return applyRoutineChanges({ workout, routine, day, changes, selected, settings, idFactory: checker() })
  }

  it('applies swap, set count and add changes together, in workout order', () => {
    const changes = diffRoutineDay(workout, day)
    const out = apply(all(changes), changes)
    const rows = out.days[0].exercises
    expect(rows.map((r) => r.exerciseId)).toEqual(['lib:fly', 'lib:bench', 'lib:row'])
    expect(rows[0]).toMatchObject({ id: 'a', exerciseId: 'lib:fly', sets: 2 })
    expect(rows[1]).toMatchObject({ id: 'new1', exerciseId: 'lib:bench', sets: 4, repMin: 8, repMax: 12, targetRpe: 8 })
    expect(rows[2]).toMatchObject({ id: 'b', sets: 3 })
  })

  it('keeps unchecked changes at their template values', () => {
    const changes = diffRoutineDay(workout, day)
    const untouched = apply(new Set(), changes)
    expect(untouched.days[0].exercises).toHaveLength(2)
    expect(untouched.days[0].exercises[0]).toMatchObject({ id: 'a', exerciseId: 'lib:bench', sets: 3 })
    expect(untouched.days[0].exercises[1]).toMatchObject({ id: 'b' })

    const selected = apply(new Set(['sets:a']), changes)
    expect(selected.days[0].exercises[0]).toMatchObject({ id: 'a', exerciseId: 'lib:bench', sets: 2 })
  })

  it('removes skipped exercises only when checked', () => {
    const skipped = makeWorkout([entry('e1', 'lib:bench', [set('warmup')], { routineExerciseId: 'a' })])
    const changes = diffRoutineDay(skipped, day)
    expect(apply(new Set(['remove:a']), changes).days[0].exercises.map((r) => r.id)).toEqual(['b'])
    expect(apply(new Set(), changes).days[0].exercises.map((r) => r.id)).toEqual(['a', 'b'])
    expect(apply(all(changes), changes).days[0].exercises.map((r) => r.id)).toEqual([])
  })

  it('applies only selected kinds when several changes exist for one row', () => {
    const changes = diffRoutineDay(workout, day)
    const swapOnly = apply(new Set(['swap:a']), changes)
    expect(swapOnly.days[0].exercises[0]).toMatchObject({ id: 'a', exerciseId: 'lib:fly', sets: 3 })
    const setsOnly = apply(new Set(['sets:a']), changes)
    expect(setsOnly.days[0].exercises[0]).toMatchObject({ id: 'a', exerciseId: 'lib:bench', sets: 2 })
  })

  it('keeps the routine day identity and leaves other days alone', () => {
    const other = makeDay([rx('z', 'lib:squat')], 'd2', 'Legs')
    const two = makeRoutine(day, { days: [day, other] })
    const out = applyRoutineChanges({
      workout,
      routine: two,
      day,
      changes: diffRoutineDay(workout, day),
      selected: all(diffRoutineDay(workout, day)),
      settings,
      idFactory: checker(),
    })
    expect(out.days[1]).toBe(other)
    expect(out.days[0].id).toBe('d1')
    expect(out.id).toBe('r1')
  })
})

describe('findSyncTarget', () => {
  const routine = makeRoutine(makeDay([]))

  it('finds an existing non-archived routine day', () => {
    expect(findSyncTarget(makeWorkout([]), [routine])?.day.id).toBe('d1')
  })

  it('returns undefined for ad-hoc workouts, deleted routines/days and archived routines', () => {
    expect(findSyncTarget(makeWorkout([], { routineId: undefined, routineDayId: undefined }), [routine])).toBeUndefined()
    expect(findSyncTarget(makeWorkout([], { routineId: 'gone' }), [routine])).toBeUndefined()
    expect(findSyncTarget(makeWorkout([], { routineDayId: 'gone' }), [routine])).toBeUndefined()
    expect(findSyncTarget(makeWorkout([]), [{ ...routine, archived: true }])).toBeUndefined()
  })
})

describe('routineFromWorkout', () => {
  const id = checker()
  const workout = makeWorkout(
    [
      entry('e1', 'lib:bench', [set('warmup'), set(), set(), set()], {
        target: { sets: 5, repMin: 6, repMax: 8 },
      }),
      entry('e2', 'lib:plank', [set(), set()], { target: { sets: 2, repMin: 0, repMax: 0, targetSeconds: 45 } }),
      entry('e3', 'lib:row', []),
    ],
    { name: ' Push day ', routineId: undefined, routineDayId: undefined },
  )

  it('creates one day with the exercises that were actually done', () => {
    const routine = routineFromWorkout({ workout, settings, idFactory: id, now: 10 })
    expect(routine).not.toBeNull()
    expect(routine?.name).toBe('Push day')
    expect(routine?.days).toHaveLength(1)
    expect(routine?.days[0].name).toBe('Push day')
    expect(routine?.days[0].exercises.map((r) => r.exerciseId)).toEqual(['lib:bench', 'lib:plank'])
    expect(routine?.createdAt).toBe(10)
  })

  it('uses done working sets and the entry target, falling back to settings defaults', () => {
    const withDefaults = makeWorkout([entry('e1', 'lib:bench', [set(), set()])], { name: 'Workout' })
    const routine = routineFromWorkout({
      workout: withDefaults,
      settings: { ...settings, defaultSets: 4, defaultRepMin: 3, defaultRepMax: 6 },
      idFactory: id,
    })
    expect(routine?.days[0].exercises[0]).toMatchObject({ exerciseId: 'lib:bench', sets: 2, repMin: 3, repMax: 6 })
  })

  it('supports exercise kinds for duration and distance defaults', () => {
    const kinds: Record<string, 'duration' | 'distance' | 'weight_reps'> = {
      'lib:plank': 'duration',
      'lib:run': 'distance',
    }
    const mixed = makeWorkout([
      entry('e1', 'lib:plank', [set()]),
      entry('e2', 'lib:run', [set()]),
    ])
    const routine = routineFromWorkout({ workout: mixed, settings, idFactory: id, kindOf: (e) => kinds[e] })
    expect(routine?.days[0].exercises[0]).toMatchObject({ sets: 1, repMin: 0, repMax: 0, targetSeconds: 60 })
    expect(routine?.days[0].exercises[1]).toMatchObject({ sets: 1, repMin: 0, repMax: 0 })
  })

  it('returns null when nothing was logged', () => {
    expect(routineFromWorkout({ workout: makeWorkout([entry('e', 'lib:x', [set('warmup')])]), settings, idFactory: id })).toBeNull()
    expect(routineFromWorkout({ workout: makeWorkout([]), settings, idFactory: id })).toBeNull()
  })
})

describe('describeChange', () => {
  const name = (id: string) => ({ 'lib:bench': 'Bench', 'lib:row': 'Row', 'lib:fly': 'Fly' })[id] ?? id
  const cases: [SyncChange, string][] = [
    [{ id: 'add:e', kind: 'add', entryId: 'e', exerciseId: 'lib:fly' }, 'Add Fly'],
    [
      { id: 'remove:a', kind: 'remove', routineExerciseId: 'a', exerciseId: 'lib:bench', reason: 'skipped' },
      'Remove Bench (no sets logged)',
    ],
    [
      { id: 'remove:a', kind: 'remove', routineExerciseId: 'a', exerciseId: 'lib:bench', reason: 'missing' },
      'Remove Bench (not in this workout)',
    ],
    [
      { id: 'swap:a', kind: 'swap', routineExerciseId: 'a', entryId: 'e', fromExerciseId: 'lib:bench', toExerciseId: 'lib:fly' },
      'Swap Bench for Fly',
    ],
    [
      { id: 'sets:a', kind: 'sets', routineExerciseId: 'a', entryId: 'e', exerciseId: 'lib:row', sets: 1, previousSets: 3 },
      'Row: 1 set (was 3)',
    ],
    [
      { id: 'sets:a', kind: 'sets', routineExerciseId: 'a', entryId: 'e', exerciseId: 'lib:row', sets: 5, previousSets: 3 },
      'Row: 5 sets (was 3)',
    ],
  ]
  it.each(cases)('labels %#', (change, label) => {
    expect(describeChange(change, name)).toBe(label)
  })
})

describe('shrink-only changes', () => {
  const remove = { id: 'r', kind: 'remove', routineExerciseId: 'rx', exerciseId: 'e', reason: 'skipped' } as const
  const fewer = { id: 's1', kind: 'sets', routineExerciseId: 'rx', entryId: 'en', exerciseId: 'e', sets: 2, previousSets: 3 } as const
  const more = { id: 's2', kind: 'sets', routineExerciseId: 'rx', entryId: 'en', exerciseId: 'e', sets: 4, previousSets: 3 } as const
  const add = { id: 'a', kind: 'add', entryId: 'en2', exerciseId: 'e2' } as const

  it('treats removals and fewer sets as shrinking, more sets and additions as not', () => {
    expect(isShrinkChange(remove)).toBe(true)
    expect(isShrinkChange(fewer)).toBe(true)
    expect(isShrinkChange(more)).toBe(false)
    expect(isShrinkChange(add)).toBe(false)
  })

  it('offers nothing for a workout that was only cut short', () => {
    expect(offeredChanges([remove, fewer])).toEqual([])
  })

  it('offers everything once there is a real change', () => {
    expect(offeredChanges([remove, fewer, add])).toEqual([remove, fewer, add])
    expect(offeredChanges([more])).toEqual([more])
  })
})

describe('linkToRoutine', () => {
  const adHoc = makeWorkout(
    [
      entry('e1', 'lib:bench', [set()]),
      entry('e2', 'lib:row', [set('warmup')], { routineExerciseId: 'stale' }),
      entry('e3', 'lib:squat', [set(), set()]),
    ],
    { routineId: undefined, routineDayId: undefined },
  )

  it('makes the workout a session of the routine made from it', () => {
    const routine = routineFromWorkout({ workout: adHoc, settings })!
    const linked = linkToRoutine(adHoc, routine, [])
    const day = routine.days[0]
    expect(linked).toMatchObject({ routineId: routine.id, routineDayId: day.id })
    // Only exercises with working sets became rows.
    expect(linked.exercises.map((e) => e.routineExerciseId)).toEqual([day.exercises[0].id, undefined, day.exercises[1].id])
    expect(diffRoutineDay(linked, day)).toEqual([])
  })

  it('leaves a workout with the routine it already has', () => {
    const own = makeRoutine(makeDay([rx('rx1', 'lib:bench')]))
    const workout = makeWorkout([entry('e1', 'lib:bench', [set()], { routineExerciseId: 'rx1' })])
    const copy = routineFromWorkout({ workout, settings })!
    expect(linkToRoutine(workout, copy, [own])).toBe(workout)
    // Its routine was deleted: it can belong to the new one.
    expect(linkToRoutine(workout, copy, []).routineId).toBe(copy.id)
  })
})
