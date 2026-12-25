// Made-up lifters with different splits, equipment and habits: the draft has to suit all of them.
import { describe, expect, it } from 'vitest'
import { LIBRARY } from '../../data/library'
import { AREA_ROWS, areaOf, isLift } from '../muscleAreas'
import type { Exercise, Workout } from '../types'
import { GAPS } from './standard'
import { draftCoverage, draftRoutine, draftToRoutine, swapDraftExercise, workoutsUntilDraft, type RoutineDraft, type SplitChoice } from '.'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 0, 30, 12)
const settings = { defaultRepMin: 5, defaultRepMax: 10 }
const byName = new Map(LIBRARY.map((e) => [e.name, e]))
const library = new Map(LIBRARY.map((e) => [e.id, e]))

/** Exercise name, sets, reps (or seconds). */
type Did = [name: string, sets: number, reps: number]

let ids = 0
function workout(daysAgo: number, did: Did[], name = 'Evening workout', extra: Exercise[] = []): Workout {
  const startedAt = NOW - daysAgo * DAY
  return {
    id: `w${ids++}`,
    name,
    startedAt,
    endedAt: startedAt + 3_600_000,
    updatedAt: startedAt,
    exercises: did.map(([exercise, sets, reps]) => {
      const e = extra.find((x) => x.name === exercise) ?? byName.get(exercise)
      if (!e) throw new Error(`not in the library: ${exercise}`)
      return {
        id: `we${ids++}`,
        exerciseId: e.id,
        sets: Array.from({ length: sets }, () => ({
          id: `s${ids++}`,
          type: 'working' as const,
          done: true,
          ...(e.kind === 'duration' ? { seconds: reps } : { reps }),
        })),
      }
    }),
  }
}
/** The days in rotation, `gap` days apart, the last one today. */
const rotate = (days: Did[][], count: number, gap: number) =>
  Array.from({ length: count }, (_, i) => workout((count - 1 - i) * gap, days[i % days.length]))

const push: Did[] = [['Bench Press (Barbell)', 4, 7], ['Pec Deck (Machine)', 3, 12], ['Shoulder Press (Dumbbell)', 3, 9], ['Triceps Pushdown (Cable)', 3, 12]]
const pull: Did[] = [['Lat Pulldown (Cable)', 4, 10], ['Seated Row (Cable)', 3, 10], ['Biceps Curl (Dumbbell)', 3, 11], ['Hammer Curl (Dumbbell)', 2, 11]]
const legs: Did[] = [['Squat (Barbell)', 4, 6], ['Leg Press (Machine)', 3, 12], ['Leg Extension (Machine)', 3, 13], ['Plank', 2, 45]]
const pushB: Did[] = [['Overhead Press (Barbell)', 4, 6], ['Incline Bench Press (Dumbbell)', 3, 9], ['Lateral Raise (Dumbbell)', 3, 14], ['Skullcrusher (EZ Bar)', 3, 10]]
const pullB: Did[] = [['Pull-Up', 4, 7], ['Bent Over Row (Barbell)', 3, 8], ['Face Pull (Cable)', 3, 14], ['Biceps Curl (Barbell)', 3, 9]]
const legsB: Did[] = [['Deadlift (Barbell)', 3, 5], ['Front Squat (Barbell)', 3, 6], ['Seated Leg Curl (Machine)', 3, 12], ['Standing Calf Raise (Machine)', 4, 12]]
const chest: Did[] = [['Bench Press (Barbell)', 4, 6], ['Incline Bench Press (Dumbbell)', 3, 9], ['Pec Deck (Machine)', 3, 12], ['Chest Dip', 3, 9]]
const back: Did[] = [['Lat Pulldown (Cable)', 4, 10], ['Seated Row (Cable)', 4, 10], ['Pull-Up', 3, 7]]
const legDay: Did[] = [['Squat (Barbell)', 4, 6], ['Leg Press (Machine)', 3, 11], ['Lying Leg Curl (Machine)', 3, 12], ['Standing Calf Raise (Machine)', 4, 14]]
const shoulders: Did[] = [['Shoulder Press (Dumbbell)', 4, 8], ['Lateral Raise (Dumbbell)', 4, 12], ['Reverse Fly (Dumbbell)', 3, 14], ['Shrug (Barbell)', 3, 12]]
const arms: Did[] = [['Biceps Curl (Barbell)', 4, 9], ['Hammer Curl (Dumbbell)', 3, 10], ['Triceps Pushdown (Cable)', 4, 11], ['Skullcrusher (EZ Bar)', 3, 10]]
const upperA: Did[] = [['Bench Press (Barbell)', 4, 6], ['Bent Over Row (Barbell)', 4, 8], ['Lateral Raise (Dumbbell)', 3, 14], ['Triceps Pushdown (Cable)', 3, 12], ['Biceps Curl (Barbell)', 3, 10]]
const upperB: Did[] = [['Incline Bench Press (Dumbbell)', 4, 9], ['Lat Pulldown (Cable)', 4, 10], ['Face Pull (Cable)', 3, 14], ['Skullcrusher (EZ Bar)', 3, 10], ['Hammer Curl (Dumbbell)', 3, 10]]
const fullBody: Did[] = [['Squat (Barbell)', 3, 6], ['Bench Press (Barbell)', 3, 6], ['Bent Over Row (Barbell)', 3, 7]]

function shuffled(count: number): Workout[] {
  const all = [push, pull, legs, pushB, pullB, legsB].flat()
  let seed = 7
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647
  return Array.from({ length: count }, (_, i) => {
    const mixed = all.map((did) => ({ did, at: random() })).sort((a, b) => a.at - b.at)
    return workout((count - 1 - i) * 2, mixed.slice(0, 5).map((m) => m.did))
  })
}

const lifters: Record<string, Workout[]> = {
  'chest & biceps, back & triceps, legs & shoulders': rotate(
    [
      [...chest, ['Biceps Curl (Dumbbell)', 3, 9]],
      [...back, ['Triceps Pushdown (Cable)', 3, 11]],
      [...legDay, ['Shoulder Press (Machine)', 3, 8], ['Lateral Raise (Dumbbell)', 2, 12]],
    ],
    11,
    2,
  ),
  'push/pull/legs': rotate([push, pull, legs], 21, 2.4),
  'push/pull/legs with A and B days': rotate([push, pull, legs, pushB, pullB, legsB], 36, 1.2),
  'one muscle a day': rotate([chest, back, legDay, shoulders, arms], 25, 1.5),
  'the same full body every time': rotate([fullBody], 15, 2.3),
  'only three workouts': rotate([push, pull, legs], 3, 2),
  'only chest and arms': rotate([[...chest, ...arms.slice(0, 3)]], 9, 2.5),
  'dumbbells at home': rotate(
    [
      [['Bench Press (Dumbbell)', 3, 10], ['One-Arm Row (Dumbbell)', 3, 10], ['Lunge (Dumbbell)', 3, 12]],
      [['Shoulder Press (Dumbbell)', 3, 10], ['Romanian Deadlift (Dumbbell)', 3, 10], ['Biceps Curl (Dumbbell)', 3, 12]],
    ],
    10,
    2.5,
  ),
  'bodyweight only': rotate([[['Push-Up', 4, 18], ['Bodyweight Squat', 4, 25], ['Plank', 3, 60]]], 8, 2),
  'mostly cardio and stretching': rotate(
    [[['Stairmaster', 1, 600], ['Hamstring Stretch', 2, 30], ['Squat (Barbell)', 3, 8], ['Bench Press (Barbell)', 3, 8]]],
    7,
    2,
  ),
  'kettlebells only': rotate([[['Swing (Kettlebell)', 4, 15], ['Goblet Squat (Kettlebell)', 3, 12], ['One-Arm Row (Kettlebell)', 3, 10]]], 10, 2.5),
  'something different each time': shuffled(14),
}

const draft = (workouts: Workout[], split?: SplitChoice, exercisesById = library) => draftRoutine({ workouts, exercisesById, settings, split })
const dayNames = (d: RoutineDraft | null) => d?.days.map((x) => x.name)
const exerciseNames = (d: RoutineDraft, byId = library) => d.days.map((x) => x.exercises.map((e) => byId.get(e.exerciseId)!.name))

describe('days', () => {
  it.each([
    ['chest & biceps, back & triceps, legs & shoulders', ['Legs & Shoulders', 'Chest & Biceps', 'Back & Triceps']],
    ['push/pull/legs', ['Push', 'Pull', 'Legs']],
    ['one muscle a day', ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms']],
    ['the same full body every time', ['Full body']],
    ['only three workouts', ['Push', 'Pull', 'Legs']],
  ])('follows %s, longest since trained first', (who, names) => {
    const d = draft(lifters[who])!
    expect(d.split).toBe('own')
    expect(dayNames(d)).toEqual(names)
  })

  it('keeps A and B days apart', () => {
    const names = dayNames(draft(lifters['push/pull/legs with A and B days']))!
    expect(names).toHaveLength(6)
    expect(new Set(names).size).toBe(6)
  })

  it("uses the lifter's own workout names when they have them", () => {
    const named = Array.from({ length: 9 }, (_, i) => workout((8 - i) * 2, [push, pull, legs][i % 3], ['Monday', 'Wednesday', 'Friday'][i % 3]))
    expect(dayNames(draft(named))).toEqual(['Monday', 'Wednesday', 'Friday'])
  })

  it('forgets the split they moved on from', () => {
    const before = Array.from({ length: 12 }, (_, i) => workout(55 - i * 2.6, fullBody))
    const after = Array.from({ length: 9 }, (_, i) => workout(20 - i * 2.4, [push, pull, legs][i % 3]))
    expect(dayNames(draft([...before, ...after]))).toEqual(['Push', 'Pull', 'Legs'])
  })

  it('drops the exercises of the programme they moved on from', () => {
    const next = [
      [['Overhead Press (Barbell)', 4, 6], ['Incline Bench Press (Dumbbell)', 3, 9], ['Lateral Raise (Dumbbell)', 3, 14], ['Skullcrusher (EZ Bar)', 3, 10]],
      pullB,
      legsB,
    ] as Did[][]
    const d = draft(Array.from({ length: 24 }, (_, i) => workout((23 - i) * 2, (i < 12 ? [push, pull, legs] : next)[i % 3])))!
    expect(d.days).toHaveLength(3)
    const before = new Set([...push, ...pull, ...legs].map(([name]) => name))
    const old = d.days.flatMap((x) => x.exercises).filter((e) => before.has(library.get(e.exerciseId)!.name))
    // Only as something they know for an area the new programme leaves out.
    expect(old.every((e) => e.fillsGap)).toBe(true)
  })

  it('replaces a single exercise they swapped out for good', () => {
    const now: Did[] = [...push.slice(0, 3), ['Skullcrusher (EZ Bar)', 3, 10]]
    const d = draft(Array.from({ length: 24 }, (_, i) => workout((23 - i) * 2, [i < 12 ? push : now, pull, legs][i % 3])))!
    const names = exerciseNames(d)[0]
    expect(names).toEqual(expect.arrayContaining(now.map(([name]) => name)))
    expect(names).not.toContain('Triceps Pushdown (Cable)')
  })

  it('keeps A and B days apart despite one odd session', () => {
    const odd: Did[] = [['Chest Press (Leverage Machine)', 3, 10], ['Seated Row (Machine)', 3, 10], ['Shoulder Press (Machine)', 3, 10], ['Biceps Curl (Machine)', 3, 10], ['Seated Dip (Machine)', 3, 10]]
    const workouts = Array.from({ length: 24 }, (_, i) => workout((23 - i) * 1.75, i === 10 ? odd : [upperA, legDay, upperB, legsB][i % 4]))
    const names = exerciseNames(draft(workouts)!).flat()
    expect(names).toEqual(expect.arrayContaining([...upperA, ...upperB].map(([name]) => name)))
  })

  it('knows a five-day split in its second week', () => {
    const days = [chest, back, legDay, shoulders, [...arms, ['Bench Dip', 3, 12] as Did]]
    const d = draft(rotate(days, 8, 1.4))!
    expect(new Set(dayNames(d))).toEqual(new Set(['Chest', 'Back', 'Legs', 'Shoulders', 'Arms']))
    expect(exerciseNames(d).flat()).toEqual(expect.arrayContaining(days.flat().map(([name]) => name)))
  })

  it.each([
    ['upper/lower A/B', [upperA, legDay, upperB, legsB]],
    ['push/pull/legs A/B', [push, pull, legs, pushB, pullB, legsB]],
    ['full body A/B/C', [fullBody, [['Deadlift (Barbell)', 3, 5], ['Overhead Press (Barbell)', 3, 6], ['Lat Pulldown (Cable)', 3, 10]], [['Leg Press (Machine)', 3, 12], ['Incline Bench Press (Dumbbell)', 3, 9], ['Seated Row (Cable)', 3, 10]]]],
    ['one muscle a day', [chest, back, legDay, shoulders, arms]],
  ] as [string, Did[][]][])('has every day and exercise of %s from the first round on', (_, days) => {
    for (let n = days.length; n <= days.length * 4; n++) {
      const d = draft(rotate(days, n, 1.5))!
      expect(d.days, `${n} workouts`).toHaveLength(days.length)
      expect(exerciseNames(d).flat(), `${n} workouts`).toEqual(expect.arrayContaining(days.flat().map(([name]) => name)))
    }
  })

  it('keeps a day they skipped in the second week', () => {
    const did = [chest, back, legDay, shoulders, arms, chest, legDay, shoulders]
    const d = draft(did.map((day, i) => workout((did.length - 1 - i) * 1.5, day)))!
    expect(new Set(dayNames(d))).toEqual(new Set(['Chest', 'Back', 'Legs', 'Shoulders', 'Arms']))
  })

  it('keeps six days when a few workouts were done elsewhere', () => {
    const home: Did[] = [['Push-Up', 4, 15], ['Pike Push-Up', 3, 10], ['Bench Dip', 3, 15]]
    const days = [push, pull, legs, pushB, pullB, legsB]
    const d = draft(Array.from({ length: 36 }, (_, i) => workout((35 - i) * 1.2, i === 18 || i === 27 ? home : days[i % 6])))!
    expect(exerciseNames(d).flat()).toEqual(expect.arrayContaining(days.flat().map(([name]) => name)))
  })

  it("isn't thrown by one week in another gym", () => {
    const upper: Did[] = [['Push-Up', 4, 15], ['Inverted Row', 4, 10], ['Pike Push-Up', 3, 10]]
    const lower: Did[] = [['Bodyweight Squat', 4, 25], ['Single-Leg Glute Bridge', 3, 15]]
    const days = [upperA, legDay]
    const d = draft(Array.from({ length: 28 }, (_, i) => workout((27 - i) * 1.75, (i < 24 ? days : [upper, lower])[i % 2])))!
    expect(exerciseNames(d).flat()).toEqual(expect.arrayContaining(days.flat().map(([name]) => name)))
  })

  it("doesn't name a day after a few odd workouts", () => {
    const named = Array.from({ length: 36 }, (_, i) => workout((35 - i) * 1.5, [push, pull, legs][i % 3], i === 3 || i === 15 ? 'Deload' : undefined))
    expect(dayNames(draft(named))).toEqual(['Push', 'Pull', 'Legs'])
  })

  it('offers standard splits too', () => {
    const workouts = lifters['one muscle a day']
    expect(draft(workouts)!.splits).toEqual(expect.arrayContaining(['own', 'full-body', 'upper-lower', 'push-pull-legs']))
    const ppl = draft(workouts, 'push-pull-legs')!
    expect(ppl.split).toBe('push-pull-legs')
    expect(dayNames(ppl)).toEqual(['Push', 'Pull', 'Legs'])
  })
})

describe('exercises', () => {
  it('takes sets and reps from what was done, and marks what is new', () => {
    const d = draft(lifters['push/pull/legs'])!
    const legDayDraft = d.days.find((x) => x.name === 'Legs')!.exercises
    const find = (name: string) => legDayDraft.find((e) => e.exerciseId === byName.get(name)!.id)!
    expect(find('Squat (Barbell)')).toMatchObject({ sets: 4, repMin: 5, repMax: 10, isNew: false, timesDone: 7 })
    expect(find('Plank')).toMatchObject({ sets: 2, targetSeconds: 45 })
    const added = legDayDraft.filter((e) => e.isNew)
    expect(added.length).toBeGreaterThan(0)
    for (const e of added) expect(e).toMatchObject({ sets: 2, timesDone: 0 })
  })

  it('fills a gap with something they have tried before anything new', () => {
    const workouts = [workout(30, [['Reverse Fly (Dumbbell)', 3, 14]]), ...rotate([push, pull, legs], 12, 2)]
    const rear = draft(workouts)!.days.flatMap((d) => d.exercises).filter((e) => e.area === 'shoulders.rear')
    expect(rear).toMatchObject([{ exerciseId: byName.get('Reverse Fly (Dumbbell)')!.id, fillsGap: true, isNew: false, timesDone: 1 }])
  })

  it('keeps exercises that take turns, before adding any', () => {
    const rest: Did[] = [['Lat Pulldown (Cable)', 3, 10], ['Seated Row (Cable)', 3, 10], ['Face Pull (Cable)', 3, 15], ['Hammer Curl (Dumbbell)', 3, 10], ['Biceps Curl (Dumbbell)', 3, 10]]
    const deadlift: Did[] = [['Deadlift (Barbell)', 1, 5], ...rest]
    const row: Did[] = [['Bent Over Row (Barbell)', 4, 5], ...rest]
    for (const n of [12, 24, 36]) {
      const names = exerciseNames(draft(rotate([push, deadlift, legs, push, row, legs], n, 1.2))!).flat()
      expect(names, `${n} workouts`).toEqual(expect.arrayContaining(['Deadlift (Barbell)', 'Bent Over Row (Barbell)']))
    }
  })

  it('takes sets and reps from the same workouts when heavy and light alternate', () => {
    const heavy: Did[] = [['Squat (Barbell)', 5, 3], ['Bench Press (Barbell)', 3, 10]]
    const light: Did[] = [['Squat (Barbell)', 3, 10], ['Bench Press (Barbell)', 5, 3]]
    for (const e of draft(rotate([heavy, light], 12, 3))!.days[0].exercises.filter((x) => !x.isNew)) {
      expect([[5, 1, 3], [3, 5, 10]]).toContainEqual([e.sets, e.repMin, e.repMax])
    }
  })

  it('keeps what a beginner tried, when nothing is regular yet', () => {
    const tries: Did[][] = [
      [['Leg Press (Machine)', 3, 12], ['Chest Press (Machine)', 3, 10], ['Lat Pulldown (Cable)', 3, 10]],
      [['Squat (Barbell)', 3, 8], ['Pec Deck (Machine)', 3, 12], ['Seated Row (Machine)', 3, 10]],
      [['Leg Extension (Machine)', 3, 12], ['Bench Press (Barbell)', 3, 8], ['Seated Row (Cable)', 3, 10]],
      [['Hack Squat (Machine)', 3, 10], ['Shoulder Press (Machine)', 3, 10], ['Underhand Pulldown (Cable)', 3, 10]],
      [['Leg Press (Machine)', 3, 12], ['Incline Bench Press (Dumbbell)', 3, 10], ['One-Arm Row (Dumbbell)', 3, 10]],
      [['Lunge (Dumbbell)', 3, 10], ['Chest Press (Machine)', 3, 10], ['Pull-Up', 3, 5]],
    ]
    const d = draft(tries.map((did, i) => workout((5 - i) * 2.5, did)))!
    const status = draftCoverage(d.days, library)
    for (const area of ['legs.quads', 'back.mid', 'back.lats'] as const) expect(status([area]), area).toBe('yours')
  })

  it('finds room for abs done on days of their own', () => {
    const abs: Did[] = [['Hanging Leg Raise', 4, 12], ['Crunch (Cable)', 3, 15]]
    const names = exerciseNames(draft(rotate([push, abs, pull, legs], 16, 1.8))!).flat()
    expect(names).toEqual(expect.arrayContaining([...push, ...abs, ...pull, ...legs].map(([name]) => name)))
  })

  it("never pushes out the lifter's own exercises for new ones", () => {
    const eight: Did[] = [...fullBody, ['Overhead Press (Barbell)', 3, 6], ['Lateral Raise (Dumbbell)', 3, 12], ['Triceps Pushdown (Cable)', 3, 12], ['Biceps Curl (Barbell)', 3, 10], ['Standing Calf Raise (Machine)', 3, 12]]
    expect(dayNames(draft(rotate([eight], 12, 2.3)))).toEqual(['Full body'])
    for (const did of [eight, eight.slice(0, 7), eight.slice(1)]) {
      const [names] = exerciseNames(draft(rotate([did], 12, 2.3))!)
      expect(names).toEqual(expect.arrayContaining(did.map(([name]) => name)))
    }
  })

  it('keeps two versions apart when they are done in one workout, without adding up their sets', () => {
    const d = draft(rotate([[...push, ['Bench Press (Dumbbell)', 3, 10]], [...pull, ['Underhand Pulldown (Cable)', 3, 10]], legs], 3, 2))!
    const all = d.days.flatMap((x) => x.exercises)
    const find = (name: string) => all.find((e) => e.exerciseId === byName.get(name)!.id)
    expect(find('Bench Press (Barbell)')).toMatchObject({ sets: 4 })
    expect(find('Bench Press (Dumbbell)')).toMatchObject({ sets: 3 })
    expect(find('Lat Pulldown (Cable)')).toMatchObject({ sets: 4 })
    expect(find('Underhand Pulldown (Cable)')).toMatchObject({ sets: 3 })
  })

  it('keeps very low and very high set counts', () => {
    const [day] = draft(rotate([[['Squat (Barbell)', 10, 10], ['Bench Press (Barbell)', 1, 8]]], 5, 3))!.days
    expect(day.exercises.filter((e) => !e.isNew).map((e) => e.sets)).toEqual([10, 1])
  })

  it('spreads new exercises over days that suit them equally', () => {
    const a: Did[] = [['Squat (Barbell)', 3, 6], ['Bench Press (Barbell)', 3, 6], ['Bent Over Row (Barbell)', 3, 8]]
    const b: Did[] = [['Leg Press (Machine)', 3, 10], ['Pec Deck (Machine)', 3, 12], ['Seated Row (Cable)', 3, 10]]
    const added = draft(rotate([a, b], 12, 2.3))!.days.map((x) => x.exercises.filter((e) => e.isNew).length)
    expect(added).toEqual([2, 2])
  })

  it('handles sets logged without reps', () => {
    const workouts = rotate([push], 4, 2)
    for (const w of workouts) for (const s of w.exercises[0].sets) delete s.reps
    expect(draft(workouts)!.days[0].exercises[0]).toMatchObject({ sets: 4, repMin: 5, repMax: 10 })
  })

  it('gives a swap to or from a timed exercise a target of its own kind', () => {
    const id = (name: string) => byName.get(name)!.id
    const crunch = { exerciseId: id('Crunch (Cable)'), area: 'core.abs' as const, sets: 2, repMin: 10, repMax: 15, fillsGap: true, isNew: true, timesDone: 0, timesAnyVersion: 0, alternatives: [{ exerciseId: id('Plank'), timesDone: 0 }] }
    const plank = swapDraftExercise(crunch, id('Plank'), library)
    expect(plank).toMatchObject({ repMin: 0, repMax: 0, targetSeconds: 30 })
    const again = swapDraftExercise(plank, crunch.exerciseId, library)
    expect(again).toMatchObject({ repMin: 10, repMax: 15 })
    expect(again.targetSeconds).toBeUndefined()
  })

  it("isn't thrown by tired last sets", () => {
    const tired = Array.from({ length: 4 }, (_, i) => {
      const w = workout(i * 3, [['Squat (Barbell)', 2, 7]])
      w.exercises[0].sets[1].reps = 4
      return w
    })
    expect(draft(tired)!.days[0].exercises[0]).toMatchObject({ sets: 2, repMin: 5, repMax: 10 })
  })

  it('treats versions of one lift as one exercise, with the others as swaps', () => {
    const inclines = ['Incline Bench Press (Barbell)', 'Incline Bench Press (Barbell)', 'Incline Bench Press (Dumbbell)', 'Incline Bench Press (Barbell)']
    const d = draft(inclines.map((name, i) => workout(i * 3, [[name, 3, 8], ['Triceps Pushdown (Cable)', 3, 10]])))!
    const [incline] = d.days[0].exercises.filter((e) => e.area === 'chest.upper')
    expect(d.days[0].exercises.filter((e) => e.area === 'chest.upper')).toHaveLength(1)
    expect(incline).toMatchObject({ exerciseId: byName.get('Incline Bench Press (Barbell)')!.id, timesDone: 3, timesAnyVersion: 4 })
    expect(incline.alternatives).toEqual([{ exerciseId: byName.get('Incline Bench Press (Dumbbell)')!.id, timesDone: 1 }])

    const swapped = swapDraftExercise(incline, incline.alternatives[0].exerciseId, library)
    expect(swapped).toMatchObject({ exerciseId: incline.alternatives[0].exerciseId, timesDone: 1, sets: incline.sets })
    expect(swapDraftExercise(swapped, incline.exerciseId, library).exerciseId).toBe(incline.exerciseId)
  })

  it('keeps custom exercises, even without a muscle', () => {
    const mine: Exercise = { id: 'custom:1', name: 'Garage contraption', primaryMuscles: [], secondaryMuscles: [], equipment: 'other', kind: 'weight_reps', isCustom: true, perHand: false }
    const workouts = Array.from({ length: 5 }, (_, i) => workout(i * 2, [...push, ['Garage contraption', 3, 10]], undefined, [mine]))
    const byId = new Map([...library, [mine.id, mine]])
    expect(exerciseNames(draft(workouts, undefined, byId)!, byId)[0]).toContain('Garage contraption')
  })

  it('ignores exercises that no longer exist', () => {
    const workouts = rotate([push], 4, 2)
    workouts[0].exercises[0].exerciseId = 'custom:deleted'
    expect(draft(workouts)!.days[0].exercises.map((e) => e.exerciseId)).not.toContain('custom:deleted')
  })
})

describe('whoever it is for', () => {
  const cases = Object.keys(lifters).flatMap((who) => [undefined, 'full-body', 'upper-lower', 'push-pull-legs'].map((split) => [who, split] as const))

  it.each(cases)('%s (%s): sane days', (who, split) => {
    const workouts = lifters[who]
    const d = draft(workouts, split as SplitChoice | undefined)!
    const done = new Set(workouts.flatMap((w) => w.exercises.map((e) => e.exerciseId)))
    const equipment = new Set([...done].map((id) => library.get(id)!.equipment))
    expect(d.days.length).toBeGreaterThan(0)
    expect(new Set(dayNames(d)).size).toBe(d.days.length)
    const trained = new Set([...done].map((id) => areaOf(library.get(id)!)))

    for (const day of d.days) {
      expect(day.exercises.length).toBeGreaterThan(0)
      expect(day.exercises.length).toBeLessThanOrEqual(8)
      expect(new Set(day.exercises.map((e) => e.exerciseId)).size).toBe(day.exercises.length)
      const added = day.exercises.filter((e) => e.isNew)
      expect(added.length).toBeLessThanOrEqual(d.split === 'own' ? 2 : 4)
      for (const e of day.exercises) {
        const exercise = library.get(e.exerciseId)!
        expect(isLift(exercise)).toBe(true)
        expect(e.isNew).toBe(!done.has(e.exerciseId))
        expect(areaOf(exercise)).toBe(e.area)
        expect(e.sets).toBeGreaterThan(0)
        if (exercise.kind === 'duration') expect(e.targetSeconds).toBeGreaterThan(0)
        else expect(e.repMin).toBeLessThan(e.repMax)
      }
      for (const e of added) {
        expect(equipment.has(library.get(e.exerciseId)!.equipment)).toBe(true)
        expect(trained.has(e.area)).toBe(false)
      }
    }
    // Whatever they do in every workout of a kind stays.
    if (d.split === 'own' && who !== 'something different each time') {
      const kept = new Set(d.days.flatMap((x) => x.exercises.flatMap((e) => [e.exerciseId, ...e.alternatives.map((a) => a.exerciseId)])))
      expect([...done].filter((id) => isLift(library.get(id)!) && !kept.has(id)).map((id) => library.get(id)!.name)).toEqual([])
    }
  })

  it('gives the same draft for the same workouts, whatever order they come in', () => {
    for (const workouts of Object.values(lifters)) expect(draft([...workouts].reverse())).toEqual(draft(workouts))
  })
})

describe('when there is enough to go on', () => {
  it('needs three finished workouts with lifts', () => {
    const two = rotate([push, pull], 2, 2)
    expect(draft([])).toBeNull()
    expect(workoutsUntilDraft([], library)).toBe(3)
    expect(draft(two)).toBeNull()
    expect(workoutsUntilDraft(two, library)).toBe(1)

    const { endedAt: _endedAt, ...unfinished } = workout(0, legs)
    expect(workoutsUntilDraft([...two, unfinished], library)).toBe(1)
    expect(workoutsUntilDraft([...two, workout(0, [['Stairmaster', 1, 600]])], library)).toBe(1)
    expect(workoutsUntilDraft([...two, workout(0, legs)], library)).toBe(0)
  })

  it('remembers the split after a break, also once they are back', () => {
    const before = Array.from({ length: 60 }, (_, i) => workout(70 + (59 - i) * 2, [push, pull, legs][i % 3]))
    for (const workouts of [before, [...before, workout(0, push)]]) {
      expect(new Set(dayNames(draft(workouts)))).toEqual(new Set(['Push', 'Pull', 'Legs']))
    }
  })

  it('works for someone who trains once a month', () => {
    expect(workoutsUntilDraft(rotate([fullBody], 20, 30), library)).toBe(0)
  })

  it("isn't thrown by a workout dated a year ahead", () => {
    const workouts = [...rotate([push, pull, legs], 39, 2), workout(-365, push)]
    expect(new Set(dayNames(draft(workouts)))).toEqual(new Set(['Push', 'Pull', 'Legs']))
  })

  it('works when the last workout was long ago', () => {
    const old = rotate([push, pull, legs], 9, 2).map((w) => ({ ...w, startedAt: w.startedAt - 400 * DAY, endedAt: w.endedAt! - 400 * DAY }))
    expect(dayNames(draft(old))).toEqual(['Push', 'Pull', 'Legs'])
  })
})

it('reports which areas are trained, added or missing', () => {
  const d = draft(lifters['push/pull/legs'])!
  const status = draftCoverage(d.days, library)
  expect(status(['chest.mid'])).toBe('yours')
  expect(status(['chest.upper'])).toBe('added')
  expect(status(['core.obliques'])).toBe('none')
  const cells = AREA_ROWS.flatMap((r) => r.cells).length
  expect(cells).toBe(20)
})

it('turns into a normal routine without empty days', () => {
  const d = draft(lifters['push/pull/legs'])!
  let n = 0
  const routine = draftToRoutine({ split: d.split, days: [...d.days, { name: 'Empty', exercises: [] }] }, () => `id${n++}`, NOW)
  expect(routine).toMatchObject({ name: 'My 3-day split', createdAt: NOW })
  expect(routine.days.map((x) => x.name)).toEqual(['Push', 'Pull', 'Legs'])
  const exercises = routine.days.flatMap((x) => x.exercises)
  expect(new Set(exercises.map((e) => e.id)).size).toBe(exercises.length)
  expect(Object.keys(exercises[0]).sort()).toEqual(['exerciseId', 'id', 'repMax', 'repMin', 'sets'])
})

it('only fills a gap with exercises that train it', () => {
  for (const gap of GAPS) for (const id of gap.exerciseIds) expect(areaOf(library.get(id)!), id).toBe(gap.area)
})
