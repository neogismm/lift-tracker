// @vitest-environment jsdom
// Integration: demo history → start a Push workout via the store → previous values show → tick → finish.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { store } from '../../data'
import { demoData } from '../../data/devSeed'
import { findActiveWorkout } from '../../domain/history'
import type { Workout, WorkoutSet } from '../../domain/types'
import { unitToKg } from '../../domain/units'
import WorkoutPage from '../../pages/Workout'
import { paths } from '../../paths'

const BENCH = 'lib:Barbell_Bench_Press_-_Medium_Grip'
const ROW = 'lib:Bent_Over_Barbell_Row'
const DAY = 86_400_000

function startPush(): Workout {
  const routine = store.getSnapshot().routines[0]
  const day = routine.days[0]
  const w: Workout = {
    id: 'live-1',
    name: day.name,
    routineId: routine.id,
    routineDayId: day.id,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    exercises: day.exercises.map((re) => ({
      id: `entry-${re.id}`,
      exerciseId: re.exerciseId,
      routineExerciseId: re.id,
      target: { sets: re.sets, repMin: re.repMin, repMax: re.repMax },
      sets: Array.from({ length: re.sets }, (_, i) => ({ id: `${re.id}-${i}`, type: 'working' as const, done: false })),
    })),
  }
  store.saveWorkout(w)
  return w
}

async function open(id: string) {
  // The app's browser router is created at import time, so use a memory router for the route under test.
  const router = createMemoryRouter(
    [
      { path: '/workout/:id', element: <WorkoutPage /> },
      { path: '*', element: <div>elsewhere</div> },
    ],
    { initialEntries: [paths.workout(id)] },
  )
  const utils = render(<RouterProvider router={router} />)
  await act(async () => {})
  return utils
}

const saved = (id: string) => store.getSnapshot().workouts.find((w) => w.id === id)!

/** A finished session 8 days ago: history for Back and Chest, but no sets this week. */
function historyWithRowAndBench(): Workout {
  const startedAt = Date.now() - 8 * DAY
  const done = (id: string): WorkoutSet => ({ id, type: 'working', done: true, weightKg: 50, reps: 8 })
  return {
    id: 'history-1',
    name: 'Pull',
    startedAt,
    endedAt: startedAt + 60 * 60_000,
    updatedAt: startedAt,
    exercises: [
      { id: 'h1', exerciseId: ROW, target: { sets: 2, repMin: 5, repMax: 10 }, sets: [done('h1-1'), done('h1-2')] },
      { id: 'h2', exerciseId: BENCH, target: { sets: 2, repMin: 5, repMax: 10 }, sets: [done('h2-1')] },
    ],
  }
}

function emptyLiveWorkout(id: string): Workout {
  return { id, name: 'Workout', startedAt: Date.now(), updatedAt: Date.now(), exercises: [] }
}

/** Tap keypad keys in the set sheet. */
function press(sheet: HTMLElement, ...keys: string[]) {
  const pad = within(within(sheet).getByRole('group', { name: 'Keypad' }))
  for (const k of keys) fireEvent.click(pad.getByRole('button', { name: k }))
}

async function replaceWorkouts(workouts: Workout[]) {
  await act(() => store.replaceAll({ ...demoData(), workouts }))
}

describe('Workout logger', () => {
  beforeEach(async () => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('lift-tracker:rest:')) localStorage.removeItem(key)
    await store.replaceAll(demoData())
  })
  afterEach(cleanup)

  it('shows suggested values, logs a set from them, finishes into history', async () => {
    const w = startPush()
    await open(w.id)

    // Every exercise card renders.
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Bench Press (Barbell)',
      'Shoulder Press (Dumbbell)',
      'Lateral Raise (Dumbbell)',
      'Triceps Dip',
    ])

    // The first bench set is the current set: it shows the progression suggestion (same weight,
    // one more rep in the demo history) and what you did last time.
    const lastBench = store
      .getSnapshot()
      .workouts.find((x) => x.endedAt && x.exercises.some((e) => e.exerciseId === BENCH))!
      .exercises.find((e) => e.exerciseId === BENCH)!
      .sets.filter((s) => s.type === 'working')[0]
    const suggestedReps = lastBench.reps! + 1
    expect(screen.getByRole('button', { name: 'Edit set 1 reps' }).textContent).toBe(String(suggestedReps))
    expect(screen.getByText('Last time')).toBeTruthy()

    // One tap on Log takes the shown values, starts the rest timer and offers an undo.
    fireEvent.click(screen.getAllByRole('button', { name: 'Log set 1' })[0])
    expect(saved(w.id).exercises[0].sets[0]).toMatchObject({ done: true, weightKg: lastBench.weightKg, reps: suggestedReps })
    expect(screen.getByRole('timer')).toBeTruthy()
    expect(screen.getByText('Set 1 logged')).toBeTruthy()

    // Set 2 is now current; type its reps on the keypad and log it from the sheet.
    fireEvent.click(screen.getByRole('button', { name: 'Edit set 2 reps' }))
    const sheet = screen.getByRole('dialog')
    press(sheet, '7')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Log set' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(saved(w.id).exercises[0].sets[1]).toMatchObject({ done: true, weightKg: lastBench.weightKg, reps: 7 })

    // Finishing early says how much is left first.
    const left = w.exercises.flatMap((e) => e.sets).length - 2
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    const confirm = screen.getByRole('dialog')
    expect(within(confirm).getByText(`${left} sets left`)).toBeTruthy()
    expect(saved(w.id).endedAt).toBeUndefined()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Finish workout' }))
    expect(screen.getByText('Workout complete')).toBeTruthy()
    expect(screen.queryByText('Name this workout')).toBeNull() // routine day names are kept
    const finished = saved(w.id)
    expect(finished.endedAt).toBeGreaterThan(0)
    expect(finished.exercises).toHaveLength(1) // empty exercises dropped
    expect(finished.exercises[0].sets.map((s) => [s.weightKg, s.reps, s.done])).toEqual([
      [lastBench.weightKg, suggestedReps, true],
      [lastBench.weightKg, 7, true],
    ])
  })

  it('asks about sets that have values but were never logged', async () => {
    const w: Workout = {
      id: 'live-draft',
      name: 'Workout',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      exercises: [
        {
          id: 'e1',
          exerciseId: BENCH,
          sets: [
            { id: 's1', type: 'working', done: true, weightKg: 60, reps: 8, completedAt: Date.now() },
            { id: 's2', type: 'working', done: false, weightKg: 60, reps: 6 },
          ],
        },
      ],
    }
    await replaceWorkouts([w])
    await open(w.id)
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('1 set isn’t ticked')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Log them' }))
    expect(saved(w.id).exercises[0].sets.map((s) => [s.weightKg, s.reps, s.done])).toEqual([
      [60, 8, true],
      [60, 6, true],
    ])
  })

  it('asks about unticked sets after asking when a forgotten workout ended', async () => {
    const lastSet = Date.now() - 3 * 3_600_000
    const w: Workout = {
      id: 'live-forgotten',
      name: 'Push',
      startedAt: lastSet - 3_600_000,
      updatedAt: lastSet,
      exercises: [
        {
          id: 'e1',
          exerciseId: BENCH,
          sets: [
            { id: 's1', type: 'working', done: true, weightKg: 60, reps: 8, completedAt: lastSet },
            { id: 's2', type: 'working', done: false, weightKg: 60, reps: 6 },
          ],
        },
      ],
    }
    await replaceWorkouts([w])
    await open(w.id)
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^At my last set/ }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Log them' }))
    expect(saved(w.id).endedAt).toBe(lastSet)
    expect(saved(w.id).exercises[0].sets.map((s) => s.done)).toEqual([true, true])
  })

  it('edits in the keypad sheet only change the set when you commit', async () => {
    const w = startPush()
    await open(w.id)
    fireEvent.click(screen.getByRole('button', { name: 'Edit set 1 weight' }))
    const sheet = screen.getByRole('dialog')
    // The tile starts "selected": the first digit replaces the suggestion.
    press(sheet, '1', '0', '0')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Increase by 2.5' }))
    expect(within(sheet).getByRole('button', { name: /^Weight · kg: 102\.5$/ })).toBeTruthy()

    // Dismissing leaves the set untouched.
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }))
    const set = saved(w.id).exercises[0].sets[0]
    expect(set.done).toBe(false)
    expect(set.weightKg).toBeUndefined()
  })

  it('opens the sheet on the missing field when there is nothing to log', async () => {
    const w: Workout = {
      id: 'live-2',
      name: 'Workout',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      exercises: [{ id: 'e1', exerciseId: 'lib:Barbell_Deadlift', sets: [{ id: 's1', type: 'working', done: false }] }],
    }
    store.saveWorkout(w)
    await open(w.id)
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }))
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getByRole('button', { name: /^Weight · kg:/ }).getAttribute('aria-pressed')).toBe('true')
    expect(saved(w.id).exercises[0].sets[0].done).toBe(false)
    expect(screen.queryByRole('timer')).toBeNull()
  })

  it('stores lb input as kg and shows it back unchanged', async () => {
    store.updateSettings({ unit: 'lb' })
    const w = startPush()
    await open(w.id)
    fireEvent.click(screen.getByRole('button', { name: 'Edit set 1 weight' }))
    const sheet = screen.getByRole('dialog')
    press(sheet, '1', '3', '5')
    fireEvent.click(within(sheet).getByRole('button', { name: /^Reps:/ }))
    press(sheet, '5')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Log set' }))
    expect(saved(w.id).exercises[0].sets[0].weightKg).toBeCloseTo(unitToKg(135, 'lb'), 6)
    cleanup()
    await open(w.id)
    expect(screen.getByRole('button', { name: 'Set 1: 135 lb × 5, logged. Edit' })).toBeTruthy()
  })

  it('un-logs a set only through the sheet, with undo', async () => {
    const w = startPush()
    await open(w.id)
    fireEvent.click(screen.getAllByRole('button', { name: 'Log set 1' })[0])
    expect(saved(w.id).exercises[0].sets[0].done).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /^Set 1: .*, logged\. Edit$/ }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mark not done' }))
    expect(saved(w.id).exercises[0].sets[0].done).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(saved(w.id).exercises[0].sets[0].done).toBe(true)
  })

  it('does not start the rest timer after a drop set', async () => {
    const w: Workout = {
      id: 'live-drop',
      name: 'Workout',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      exercises: [{ id: 'e1', exerciseId: BENCH, sets: [{ id: 's1', type: 'drop', done: false, weightKg: 40, reps: 10 }] }],
    }
    await replaceWorkouts([w])
    await open(w.id)
    fireEvent.click(screen.getByRole('button', { name: 'Log drop set' }))
    expect(saved(w.id).exercises[0].sets[0].done).toBe(true)
    expect(screen.queryByRole('timer')).toBeNull()
  })

  it('edits a finished workout through the sheet, without ticks', async () => {
    const w = { ...historyWithRowAndBench(), id: 'finished-edit' }
    await replaceWorkouts([w])
    await open(w.id)
    expect(screen.queryByRole('button', { name: /^Log / })).toBeNull()

    fireEvent.click(screen.getAllByRole('button', { name: 'Set 1: 50 kg × 8, logged. Edit' })[0])
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).queryByRole('button', { name: 'Mark not done' })).toBeNull()
    fireEvent.click(within(sheet).getByRole('button', { name: /^Reps:/ }))
    press(sheet, '9')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }))
    expect(saved(w.id).exercises[0].sets[0]).toMatchObject({ done: true, weightKg: 50, reps: 9 })
  })

  it('suggests a name after finishing a workout with an automatic name', async () => {
    const w: Workout = {
      id: 'live-auto-name',
      name: 'Evening workout',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      exercises: [
        {
          id: 'e1',
          exerciseId: BENCH,
          sets: [1, 2, 3].map((i) => ({ id: `s${i}`, type: 'working' as const, done: true, weightKg: 60, reps: 8, completedAt: Date.now() })),
        },
      ],
    }
    await replaceWorkouts([w])
    await open(w.id)
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    expect(screen.getByText('Name this workout')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Chest' }))
    expect(saved(w.id).name).toBe('Chest')
    expect(screen.getByRole('button', { name: 'Chest' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Renamed to Chest')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(saved(w.id).name).toBe('Evening workout')
    expect(screen.getByText('Name this workout')).toBeTruthy() // the card stays to pick again
  })

  it('renames a finished workout from its title, with suggestions', async () => {
    const w = { ...historyWithRowAndBench(), id: 'finished-rename' }
    await replaceWorkouts([w])
    await open(w.id)

    fireEvent.click(screen.getByRole('button', { name: 'Rename workout: Pull' }))
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getAllByRole('button', { pressed: false }).map((b) => b.textContent)).toEqual([
      'Back & Chest',
      'Upper body',
      'Back day',
    ])
    fireEvent.click(within(sheet).getByRole('button', { name: 'Upper body' }))
    expect(saved(w.id).name).toBe('Upper body')
    expect(screen.getByRole('heading', { name: 'Upper body' })).toBeTruthy()
  })

  it('repeats a finished workout from its menu, asking first when one is running', async () => {
    const w = { ...historyWithRowAndBench(), id: 'finished-repeat' }
    await replaceWorkouts([w, emptyLiveWorkout('running')])
    await open(w.id)

    fireEvent.click(screen.getByRole('button', { name: 'Workout options' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Do this workout again' }))
    expect(findActiveWorkout(store.getSnapshot().workouts)?.id).toBe('running')
    await act(async () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Discard & start/ })))

    const again = findActiveWorkout(store.getSnapshot().workouts)!
    expect(again.id).not.toBe('running')
    expect(again.exercises.map((e) => [e.exerciseId, e.sets.length])).toEqual([
      [ROW, 2],
      [BENCH, 1],
    ])
    expect(again.exercises.every((e) => e.sets.every((s) => !s.done))).toBe(true)
    expect(saved(w.id).endedAt).toBe(w.endedAt)
  })

  it('saves a finished workout as a routine that knows it was done', async () => {
    const w = { ...historyWithRowAndBench(), id: 'finished-routine' }
    await replaceWorkouts([w])
    await open(w.id)

    fireEvent.click(screen.getByRole('button', { name: 'Workout options' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save as routine' }))
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'View routine' })).toBeTruthy()
    const routine = store.getSnapshot().routines.find((r) => r.name === 'Pull' && r.days.length === 1)!
    expect(routine.days[0].exercises.map((e) => [e.exerciseId, e.sets])).toEqual([
      [ROW, 2],
      [BENCH, 1],
    ])
    expect(saved(w.id)).toMatchObject({ routineId: routine.id, routineDayId: routine.days[0].id })
  })

  it('refuses an impossible value and says why', async () => {
    const w = startPush()
    await open(w.id)
    fireEvent.click(screen.getByRole('button', { name: 'Edit set 1 reps' }))
    const sheet = screen.getByRole('dialog')
    press(sheet, '0')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Log set' }))
    expect(within(sheet).getByRole('alert').textContent).toBe('Enter 1 to 999 reps')
    expect(saved(w.id).exercises[0].sets[0].done).toBe(false)
  })

  it('shows not found for unknown ids', async () => {
    await open('nope')
    expect(screen.getByText('Workout not found')).toBeTruthy()
  })

  it('shows still-to-hit chips for an empty live workout', async () => {
    const w = emptyLiveWorkout('live-empty')
    await replaceWorkouts([w])
    await open(w.id)

    expect(screen.getByRole('heading', { name: 'Still to hit this week' })).toBeTruthy()
    expect(screen.getByText('Pick a muscle to start')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Chest: 0/10 sets this week' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Back: 0/10 sets this week' })).toBeTruthy()

    // Six least-covered chips, then a toggle for the remaining groups.
    const chips = within(screen.getByRole('group', { name: 'Muscle groups still to hit' }))
    expect(chips.getAllByRole('button')).toHaveLength(7)
    fireEvent.click(chips.getByRole('button', { name: '+4 more' }))
    expect(screen.getByRole('button', { name: 'Quads: 0/10 sets this week' })).toBeTruthy()
  })

  it('suggests usual exercises for a muscle and adds one in a tap', async () => {
    const w = emptyLiveWorkout('live-suggest')
    await replaceWorkouts([historyWithRowAndBench(), w])
    await open(w.id)

    fireEvent.click(screen.getByRole('button', { name: 'Back: 0/10 sets this week' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Back · 0 / 10 sets this week')).toBeTruthy()
    expect(within(dialog).getByText('Bent Over Row (Barbell)')).toBeTruthy()
    expect(within(dialog).getByText(/last done \d+ days ago/)).toBeTruthy()
    // Only exercises that hit Back as a primary muscle.
    expect(within(dialog).queryByText('Bench Press (Barbell)')).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: /Bent Over Row \(Barbell\)/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const added = saved(w.id).exercises
    expect(added).toHaveLength(1)
    expect(added[0].exerciseId).toBe(ROW)
    expect(added[0].sets).toHaveLength(store.getSnapshot().settings.defaultSets)
    expect(screen.getByRole('link', { name: 'Bent Over Row (Barbell)' })).toBeTruthy()

    // Opening Back again says the usual pick is already in this workout, not "no history".
    fireEvent.click(screen.getByRole('button', { name: 'Back: 0/10 sets this week' }))
    expect(within(screen.getByRole('dialog')).getByText(/already in this workout/)).toBeTruthy()
  })

  it('browses all exercises for a group with no history', async () => {
    const w = emptyLiveWorkout('live-browse')
    await replaceWorkouts([w])
    await open(w.id)
    fireEvent.click(screen.getByRole('button', { name: 'Chest: 0/10 sets this week' }))
    const suggests = screen.getByRole('dialog')
    expect(within(suggests).getByText('Nothing logged for chest yet')).toBeTruthy()
    fireEvent.click(within(suggests).getByRole('button', { name: 'Browse all chest exercises' }))

    const picker = screen.getByRole('dialog')
    expect(within(picker).getByLabelText('Search exercises')).toBeTruthy()
    expect(within(picker).getByRole('button', { name: 'Chest' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('updates the chips live as sets are ticked', async () => {
    const sets: WorkoutSet[] = Array.from({ length: 10 }, (_, i) => ({
      id: `s${i + 1}`,
      type: 'working' as const,
      done: i < 9,
      weightKg: 60,
      reps: 8,
    }))
    const w: Workout = {
      id: 'live-tick',
      name: 'Workout',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      exercises: [{ id: 'e1', exerciseId: BENCH, sets }],
    }
    await replaceWorkouts([w])
    await open(w.id)
    // Chest is the only group with sets, so it sorts last among the groups still to hit.
    fireEvent.click(screen.getByRole('button', { name: '+4 more' }))
    expect(screen.getByRole('button', { name: 'Chest: 9/10 sets this week' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Log set 10' }))
    expect(screen.queryByRole('button', { name: /^Chest:/ })).toBeNull()
  })

  it('hides the section for finished workouts', async () => {
    const w = { ...historyWithRowAndBench(), id: 'finished-1' }
    await replaceWorkouts([w])
    await open(w.id)
    expect(screen.queryByText('Still to hit this week')).toBeNull()
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy()
  })

  it('suggests exercises inline from earlier workouts and adds one in a tap', async () => {
    const w: Workout = {
      id: 'live-suggest-inline',
      name: 'Workout',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      exercises: [{ id: 'e1', exerciseId: BENCH, sets: [{ id: 's1', type: 'working', done: false }] }],
    }
    await replaceWorkouts([historyWithRowAndBench(), w])
    await open(w.id)

    const suggested = within(screen.getByRole('region', { name: 'Suggested exercises' }))
    expect(suggested.getByRole('heading', { name: 'Suggested next' })).toBeTruthy()
    const rowButton = suggested.getByRole('button', { name: /Bent Over Row/ })
    expect(within(rowButton).getByText('With Bench Press')).toBeTruthy()
    fireEvent.click(rowButton)

    expect(saved(w.id).exercises.map((e) => e.exerciseId)).toEqual([BENCH, ROW])
    expect(screen.getByText('Bent Over Row (Barbell) added')).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Suggested exercises' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(saved(w.id).exercises.map((e) => e.exerciseId)).toEqual([BENCH])
  })

  it('inserts a suggested next exercise right after the exercise being done', async () => {
    const w: Workout = {
      id: 'live-insert-after',
      name: 'Workout',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      exercises: [
        { id: 'e1', exerciseId: BENCH, sets: [{ id: 's1', type: 'working', done: false }] },
        { id: 'e2', exerciseId: 'lib:Barbell_Squat', sets: [{ id: 's2', type: 'working', done: false }] },
      ],
    }
    await replaceWorkouts([historyWithRowAndBench(), w])
    await open(w.id)

    fireEvent.click(
      within(screen.getByRole('region', { name: 'Suggested exercises' })).getByRole('button', { name: /Bent Over Row/ }),
    )
    expect(saved(w.id).exercises.map((e) => e.exerciseId)).toEqual([BENCH, ROW, 'lib:Barbell_Squat'])
  })

  it('shows suggested exercises at the top of the add-exercise sheet and hides them while searching', async () => {
    const w: Workout = {
      id: 'live-suggest-picker',
      name: 'Workout',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      exercises: [{ id: 'e1', exerciseId: BENCH, sets: [{ id: 's1', type: 'working', done: false }] }],
    }
    await replaceWorkouts([historyWithRowAndBench(), w])
    await open(w.id)

    fireEvent.click(screen.getByRole('button', { name: '+ Add exercise' }))
    const dialog = screen.getByRole('dialog')
    expect(document.activeElement).not.toBe(within(dialog).getByLabelText('Search exercises'))
    const suggested = within(dialog).getByRole('region', { name: 'Suggested' })
    expect(within(suggested).getByRole('heading', { name: 'Suggested for this workout' })).toBeTruthy()
    expect(within(suggested).getByText('Based on your history and this workout')).toBeTruthy()
    const rowButton = within(suggested).getByRole('button', { name: /Bent Over Row/ })
    expect(within(rowButton).getByText('With Bench Press')).toBeTruthy()
    expect(within(rowButton).queryByText('+')).toBeNull() // rows behave like Recent: the whole row adds
    // Recent doesn't repeat picks already shown in Suggested.
    expect(within(dialog).getByRole('region', { name: 'Recent' })).toBeTruthy()
    expect(within(within(dialog).getByRole('region', { name: 'Recent' })).queryByText('Bent Over Row (Barbell)')).toBeNull()

    searchIn(dialog, 'row')
    await act(async () => {})
    expect(within(dialog).queryByRole('region', { name: 'Suggested' })).toBeNull()
  })

  it('edits the date, time and duration of a finished workout from the sheet', async () => {
    const startedAt = new Date(2026, 11, 17, 19, 16).getTime()
    const w: Workout = {
      ...historyWithRowAndBench(),
      id: 'finished-times',
      startedAt,
      endedAt: startedAt + 61 * 60_000,
      updatedAt: startedAt,
    }
    await replaceWorkouts([w])
    await open(w.id)

    fireEvent.click(screen.getByRole('button', { name: 'Edit date and duration' }))
    const sheet = screen.getByRole('dialog')
    const date = within(sheet).getByLabelText('Date') as HTMLInputElement
    const time = within(sheet).getByLabelText('Time') as HTMLInputElement
    const minutes = within(sheet).getByLabelText('Duration in minutes') as HTMLInputElement
    expect(date.value).toBe('2026-12-17')
    expect(time.value).toBe('19:16')
    expect(minutes.value).toBe('61')
    expect(within(sheet).getByText('1h 1m')).toBeTruthy()

    // Changing the date or time keeps how long the workout lasted.
    fireEvent.change(date, { target: { value: '2026-12-16' } })
    expect(saved(w.id).startedAt).toBe(new Date(2026, 11, 16, 19, 16).getTime())
    expect(saved(w.id).endedAt).toBe(new Date(2026, 11, 16, 20, 17).getTime())

    fireEvent.change(time, { target: { value: '18:30' } })
    expect(saved(w.id).startedAt).toBe(new Date(2026, 11, 16, 18, 30).getTime())
    expect(saved(w.id).endedAt).toBe(new Date(2026, 11, 16, 19, 31).getTime())

    fireEvent.click(within(sheet).getByRole('button', { name: '5 minutes longer' }))
    expect(saved(w.id).endedAt).toBe(new Date(2026, 11, 16, 19, 36).getTime())
    expect(within(sheet).getByText('1h 6m')).toBeTruthy()

    const input = within(sheet).getByLabelText('Duration in minutes') as HTMLInputElement
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '45' } })
    fireEvent.blur(input)
    expect(saved(w.id).endedAt).toBe(new Date(2026, 11, 16, 19, 15).getTime())
    expect(within(sheet).getByText('45 min')).toBeTruthy()

    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('suggests swaps based on the exercise being replaced', async () => {
    const w: Workout = {
      id: 'live-suggest-swap',
      name: 'Workout',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      exercises: [{ id: 'e1', exerciseId: BENCH, sets: [{ id: 's1', type: 'working', done: false }] }],
    }
    await replaceWorkouts([historyWithRowAndBench(), w])
    await open(w.id)

    fireEvent.click(screen.getByRole('button', { name: 'Bench Press (Barbell) options' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Swap exercise' }))
    const dialog = screen.getByRole('dialog')
    const suggested = within(dialog).getByRole('region', { name: 'Suggested' })
    expect(within(suggested).getByRole('heading', { name: 'Suggested swaps' })).toBeTruthy()
    expect(within(suggested).getByText('Based on the exercise you’re replacing')).toBeTruthy()
    expect(within(suggested).queryByRole('button', { name: /Bent Over Row/ })).toBeNull()
    const rowButton = within(suggested).getByRole('button', { name: /Bench Press \(Dumbbell\)/ })
    fireEvent.click(rowButton)

    expect(saved(w.id).exercises.map((e) => e.exerciseId)).toEqual(['lib:Dumbbell_Bench_Press'])
  })
})

function searchIn(dialog: HTMLElement, value: string) {
  fireEvent.change(within(dialog).getByLabelText('Search exercises'), { target: { value } })
}
