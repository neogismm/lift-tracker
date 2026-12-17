import { describe, expect, it } from 'vitest'
import { buildSuggestionHistory, suggestExercises } from './exerciseSuggestions'
import type { Equipment, Exercise, ExerciseKind, Muscle, Workout } from './types'

const DAY = 86_400_000
const NOW = new Date(2026, 5, 18, 12, 0, 0).getTime()

function ex(
  id: string,
  name: string,
  primaryMuscles: Muscle[],
  secondaryMuscles: Muscle[] = [],
  kind: ExerciseKind = 'weight_reps',
  equipment: Equipment = 'barbell',
): Exercise {
  return {
    id,
    name,
    kind,
    equipment,
    primaryMuscles,
    secondaryMuscles,
    perHand: false,
    isCustom: false,
  }
}

const BENCH = ex('bench', 'Bench Press (Barbell)', ['chest'], ['shoulders', 'triceps'])
const SHOULDER = ex('shoulder', 'Shoulder Press (Dumbbell)', ['shoulders'], ['triceps'], 'weight_reps', 'dumbbell')
const LATERAL = ex('lateral', 'Lateral Raise (Dumbbell)', ['shoulders'], [], 'weight_reps', 'dumbbell')
const DIP = ex('dip', 'Triceps Dip', ['triceps'], ['chest'], 'bodyweight_reps', 'bodyweight')
const ROW = ex('row', 'Bent Over Row (Barbell)', ['lats', 'middle back'], ['biceps'])
const SQUAT = ex('squat', 'Squat (Barbell)', ['quadriceps'], ['glutes', 'hamstrings'])
const INCLINE = ex('incline', 'Incline Bench Press (Dumbbell)', ['chest'], ['shoulders', 'triceps'], 'weight_reps', 'dumbbell')
const FLY = ex('fly', 'Cable Fly', ['chest'], [], 'weight_reps', 'cable')
const PLANK = ex('plank', 'Plank', ['abdominals'], [], 'duration', 'bodyweight')
const STRETCH = ex('stretch', 'Chest Stretch', ['chest'], [], 'duration', 'other')

const ALL = [BENCH, SHOULDER, LATERAL, DIP, ROW, SQUAT, INCLINE, FLY, PLANK, STRETCH]
const byId = new Map(ALL.map((e) => [e.id, e]))

function workout(
  id: string,
  name: string,
  startedAt: number,
  exerciseIds: string[],
  opts: { routineId?: string; routineDayId?: string; ended?: boolean } = {},
): Workout {
  return {
    id,
    name,
    startedAt,
    endedAt: opts.ended === false ? undefined : startedAt + 60 * 60_000,
    updatedAt: startedAt,
    ...(opts.routineId ? { routineId: opts.routineId } : {}),
    ...(opts.routineDayId ? { routineDayId: opts.routineDayId } : {}),
    exercises: exerciseIds.map((exerciseId, i) => ({
      id: `${id}-e${i}`,
      exerciseId,
      sets: [{ id: `${id}-s${i}`, type: 'working' as const, done: true, weightKg: 50, reps: 8 }],
    })),
  }
}

function live(id: string, exerciseIds: string[], extra: Partial<Workout> = {}): Workout {
  return {
    id,
    name: 'Evening workout',
    startedAt: NOW,
    updatedAt: NOW,
    exercises: exerciseIds.map((exerciseId, i) => ({
      id: `${id}-e${i}`,
      exerciseId,
      sets: [{ id: `${id}-s${i}`, type: 'working' as const, done: false }],
    })),
    ...extra,
  }
}

describe('suggestExercises', () => {
  it('puts the usual next exercise first, based on the exercise being done', () => {
    const past = [
      workout('push-1', 'Push', NOW - 2 * DAY, ['bench', 'shoulder', 'lateral', 'dip']),
      workout('push-2', 'Push', NOW - 5 * DAY, ['bench', 'shoulder', 'lateral', 'dip']),
      // Today's finished workout, an unfinished draft and a future workout must not count.
      workout('today', 'Push', NOW - 60_000, ['bench', 'row']),
      workout('draft', 'Push', NOW - 3 * DAY, ['bench', 'squat'], { ended: false }),
      workout('future', 'Push', NOW + 3 * DAY, ['bench', 'plank']),
    ]
    const current = live('live', ['bench'])
    const out = suggestExercises({ workout: current, workouts: past, exercisesById: byId, focusExerciseId: 'bench' })

    expect(out[0]).toMatchObject({
      exerciseId: 'shoulder',
      kind: 'next',
      reason: 'Usually after Bench Press',
    })
    expect(out.map((s) => s.exerciseId)).not.toContain('bench')
    expect(out.map((s) => s.exerciseId)).not.toContain('row')
    expect(out.map((s) => s.exerciseId)).not.toContain('squat')
    expect(out.map((s) => s.exerciseId)).not.toContain('plank')

    const lateral = out.find((s) => s.exerciseId === 'lateral')
    expect(lateral).toMatchObject({ kind: 'with', reason: 'Usually with Bench Press' })
  })

  it('uses the routine day and matching workout names as context', () => {
    const past = [
      workout('push-1', 'Push', NOW - 3 * DAY, ['bench', 'shoulder', 'lateral'], {
        routineId: 'r1',
        routineDayId: 'push',
      }),
      workout('push-0', 'Push', NOW - 5 * DAY, ['bench', 'shoulder', 'lateral'], {
        routineId: 'r1',
        routineDayId: 'push',
      }),
      workout('push-2', 'Push', NOW - 7 * DAY, ['fly', 'bench']),
    ]
    const current = live('live', ['bench'], { name: 'Push', routineId: 'r1', routineDayId: 'push' })
    const out = suggestExercises({ workout: current, workouts: past, exercisesById: byId, focusExerciseId: 'bench' })

    expect(out.find((s) => s.exerciseId === 'shoulder')).toMatchObject({
      kind: 'next',
      reason: 'Usually after Bench Press',
    })
    expect(out.find((s) => s.exerciseId === 'lateral')).toMatchObject({
      kind: 'routine',
      reason: 'In your Push routine',
    })
    expect(out.find((s) => s.exerciseId === 'fly')).toMatchObject({
      kind: 'named',
      reason: 'Often in Push',
    })
  })

  it('suggests regulars for an empty workout, only from earlier days', () => {
    const past = [
      workout('a', 'Legs', NOW - 4 * DAY, ['row', 'squat']),
      workout('b', 'Pull', NOW - 6 * DAY, ['row']),
      workout('this-week', 'Legs', NOW - 2 * DAY, ['squat']),
      workout('today', 'Evening workout', NOW - 30_000, ['plank']),
    ]
    const out = suggestExercises({ workout: live('live', []), workouts: past, exercisesById: byId })

    expect(out.map((s) => s.exerciseId)).toEqual(['row', 'squat'])
    // row is a regular that hasn't been done this week; squat was done a couple of days ago.
    expect(out[0]).toMatchObject({ kind: 'regular', reason: 'Not done this week' })
    expect(out[1]).toMatchObject({ kind: 'regular', reason: 'Usually in your workouts' })
  })

  it('falls back to similar exercises from the library for the current exercise', () => {
    const past = [workout('push-1', 'Push', NOW - 3 * DAY, ['bench'])]
    const out = suggestExercises({
      workout: live('live', ['bench']),
      workouts: past,
      exercisesById: byId,
      focusExerciseId: 'bench',
    })

    expect(out.map((s) => s.exerciseId)).toEqual(['incline', 'fly'])
    expect(out[0]).toMatchObject({ kind: 'similar', reason: 'Similar to Bench Press' })
    expect(out.map((s) => s.exerciseId)).not.toContain('stretch')
    expect(out.map((s) => s.exerciseId)).not.toContain('shoulder')
  })

  it('updates the focus and respects the limit and exclusions', () => {
    const past = [
      workout('push-1', 'Push', NOW - 2 * DAY, ['bench', 'shoulder', 'lateral', 'dip']),
      workout('push-2', 'Push', NOW - 5 * DAY, ['bench', 'shoulder', 'lateral', 'dip']),
    ]
    const current = live('live', ['bench', 'shoulder'])
    const out = suggestExercises({
      workout: current,
      workouts: past,
      exercisesById: byId,
      focusExerciseId: 'shoulder',
      limit: 2,
    })
    expect(out).toHaveLength(2)
    expect(out[0]).toMatchObject({
      exerciseId: 'lateral',
      kind: 'next',
      reason: 'Usually after Shoulder Press',
    })
    expect(out.map((s) => s.exerciseId)).not.toContain('shoulder')

    const excluded = suggestExercises({
      workout: live('live-2', ['bench']),
      workouts: past,
      exercisesById: byId,
      focusExerciseId: 'bench',
      excludeExerciseIds: ['shoulder'],
    })
    expect(excluded.map((s) => s.exerciseId)).not.toContain('shoulder')
  })

  it('handles empty history and unknown exercises safely', () => {
    expect(suggestExercises({ workout: live('live', []), workouts: [], exercisesById: byId })).toEqual([])
    // No history yet: still offers similar library exercises from the one being done.
    expect(
      suggestExercises({ workout: live('live', ['bench']), workouts: [], exercisesById: byId, focusExerciseId: 'bench' }).map(
        (s) => s.exerciseId,
      ),
    ).toEqual(['incline', 'fly'])
    const broken = [
      workout('broken', 'Push', NOW - 2 * DAY, ['bench', 'deleted']),
      workout('deleted-only', 'Push', NOW - 3 * DAY, ['deleted']),
    ]
    const out = suggestExercises({
      workout: live('live', ['bench', 'deleted']),
      workouts: broken,
      exercisesById: byId,
      focusExerciseId: 'bench',
    })
    expect(out.map((s) => s.exerciseId)).not.toContain('deleted')
    expect(out.map((s) => s.exerciseId)).toEqual(['incline', 'fly'])
  })

  it('ranks recent habits above old ones after a program change', () => {
    const old = Array.from({ length: 100 }, (_, i) =>
      workout(`old-${i}`, 'Push', NOW - 400 * DAY + i * 1000, ['bench', 'incline']),
    )
    const recent = [2, 4, 6, 8].map((d) => workout(`recent-${d}`, 'Push', NOW - d * DAY, ['bench', 'shoulder']))
    const out = suggestExercises({
      workout: live('live', ['bench']),
      workouts: [...old, ...recent],
      exercisesById: byId,
      focusExerciseId: 'bench',
    })

    expect(out[0]).toMatchObject({ exerciseId: 'shoulder', kind: 'next', reason: 'Usually after Bench Press' })
    const shoulder = out.find((s) => s.exerciseId === 'shoulder')!
    const incline = out.find((s) => s.exerciseId === 'incline')!
    expect(shoulder.score).toBeGreaterThan(incline.score)
  })

  it('counts exercises done earlier today as done this week and ranks them down', () => {
    const past = [
      workout('a', 'Pull', NOW - 4 * DAY, ['row', 'squat']),
      workout('b', 'Pull', NOW - 6 * DAY, ['row']),
      workout('c', 'Legs', NOW - 8 * DAY, ['squat']),
      workout('today', 'Morning workout', NOW - 2 * 60 * 60_000, ['row']),
    ]
    const out = suggestExercises({ workout: live('live', []), workouts: past, exercisesById: byId })

    // row is already done today, so it is not labelled "Not done this week" and ranks below squat.
    expect(out[0]).toMatchObject({ exerciseId: 'squat', kind: 'regular', reason: 'Not done this week' })
    expect(out.find((s) => s.exerciseId === 'row')).toMatchObject({ kind: 'regular', reason: 'Done today' })
  })

  it('does not label every regular "Not done this week" at the start of the week', () => {
    const monday = new Date(2026, 5, 15, 12, 0, 0).getTime()
    const past = [
      workout('a', 'Pull', monday - 3 * DAY, ['row']),
      workout('b', 'Pull', monday - 5 * DAY, ['row']),
    ]
    const out = suggestExercises({
      workout: { ...live('live', []), startedAt: monday, updatedAt: monday },
      workouts: past,
      exercisesById: byId,
    })
    expect(out[0]).toMatchObject({ exerciseId: 'row', kind: 'regular', reason: 'Usually in your workouts' })
  })

  it('always ranks history above library-only similar picks', () => {
    const past = [workout('a', 'Push', NOW - 45 * DAY, ['row', 'bench'])]
    const out = suggestExercises({
      workout: live('live', ['bench']),
      workouts: past,
      exercisesById: byId,
      focusExerciseId: 'bench',
    })

    expect(out[0]).toMatchObject({ exerciseId: 'row', kind: 'with' })
    expect(out.findIndex((s) => s.exerciseId === 'row')).toBeLessThan(out.findIndex((s) => s.exerciseId === 'incline'))
    expect(out.some((s) => s.kind === 'similar')).toBe(true)

    // Inline fallback mode asks for history-backed picks only.
    const inline = suggestExercises({
      workout: live('live', ['bench']),
      workouts: [workout('a', 'Push', NOW - 3 * DAY, ['bench'])],
      exercisesById: byId,
      focusExerciseId: 'bench',
      includeSimilar: false,
    })
    expect(inline).toEqual([])
  })

  it('skips planned exercises already in the workout when looking for "next"', () => {
    const past = [
      workout('push-1', 'Push', NOW - 2 * DAY, ['bench', 'shoulder', 'lateral', 'dip']),
      workout('push-2', 'Push', NOW - 5 * DAY, ['bench', 'shoulder', 'lateral', 'dip']),
    ]
    const out = suggestExercises({
      workout: live('live', ['bench', 'shoulder']),
      workouts: past,
      exercisesById: byId,
      focusExerciseId: 'bench',
    })
    expect(out[0]).toMatchObject({ exerciseId: 'lateral', kind: 'next', reason: 'Usually after Bench Press' })

    // A full planned routine has no history-backed inline picks, and doesn't offer near-copy fallbacks.
    const full = suggestExercises({
      workout: live('full', ['bench', 'shoulder', 'lateral', 'dip']),
      workouts: past,
      exercisesById: byId,
      focusExerciseId: 'bench',
      includeSimilar: false,
    })
    expect(full).toEqual([])
  })

  it('suggests real swap substitutes, favoring different equipment and matching kind', () => {
    const declineBarbell = ex('decline-bb', 'Decline Bench Press (Barbell)', ['chest'], ['shoulders', 'triceps'])
    const swapMap = new Map([...ALL, declineBarbell].map((e) => [e.id, e]))
    const past = [
      workout('push-1', 'Push', NOW - 2 * DAY, ['bench', 'shoulder', 'lateral']),
      workout('push-2', 'Push', NOW - 5 * DAY, ['bench', 'shoulder', 'lateral']),
    ]
    const out = suggestExercises({
      workout: live('live', ['bench']),
      workouts: past,
      exercisesById: swapMap,
      focusExerciseId: 'bench',
      purpose: 'swap',
    })

    expect(out.map((s) => s.exerciseId)).toEqual(['incline', 'fly', 'decline-bb'])
    expect(out[0]).toMatchObject({ kind: 'similar', reason: 'Similar to Bench Press' })
    expect(out.every((s) => s.kind === 'similar')).toBe(true)
    expect(out.map((s) => s.exerciseId)).not.toContain('shoulder')
    expect(out.map((s) => s.exerciseId)).not.toContain('row')
    expect(out.map((s) => s.exerciseId)).not.toContain('stretch')
  })

  it('uses the same routine slot history when swapping', () => {
    const withSlot = (id: string, exerciseId: string, startedAt: number, slot?: string): Workout => ({
      id,
      name: 'Push',
      routineId: 'r1',
      routineDayId: 'push',
      startedAt,
      endedAt: startedAt + 60 * 60_000,
      updatedAt: startedAt,
      exercises: [
        {
          id: `${id}-e0`,
          exerciseId,
          ...(slot ? { routineExerciseId: slot } : {}),
          sets: [{ id: `${id}-s0`, type: 'working', done: true, weightKg: 50, reps: 8 }],
        },
      ],
    })
    const past = [
      withSlot('past-1', 'fly', NOW - 2 * DAY, 'slot-bench'),
      withSlot('past-2', 'fly', NOW - 5 * DAY, 'slot-bench'),
      withSlot('other-slot', 'incline', NOW - 3 * DAY, 'slot-other'),
    ]
    const current = live('live', ['bench'], { name: 'Push', routineId: 'r1', routineDayId: 'push' })
    current.exercises[0].routineExerciseId = 'slot-bench'
    const out = suggestExercises({
      workout: current,
      workouts: past,
      exercisesById: byId,
      focusExerciseId: 'bench',
      purpose: 'swap',
      swapEntryId: current.exercises[0].id,
    })
    expect(out[0]).toMatchObject({ exerciseId: 'fly', kind: 'slot', reason: 'Usually in this spot' })
    expect(out.find((s) => s.exerciseId === 'incline')).toMatchObject({ kind: 'similar' })
  })

  it('reuses a prebuilt history index', () => {
    const past = [workout('push-1', 'Push', NOW - 2 * DAY, ['bench', 'shoulder'])]
    const history = buildSuggestionHistory(past)
    const out = suggestExercises({
      workout: live('live', ['bench']),
      history,
      exercisesById: byId,
      focusExerciseId: 'bench',
    })
    expect(out[0]).toMatchObject({ exerciseId: 'shoulder', kind: 'next' })
  })
})
