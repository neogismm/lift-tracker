// @vitest-environment jsdom
// Integration: demo history → start a Push workout via the store → previous values show → tick → finish.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { store } from '../../data'
import { demoData } from '../../data/devSeed'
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

async function replaceWorkouts(workouts: Workout[]) {
  await act(() => store.replaceAll({ ...demoData(), workouts }))
}

describe('Workout logger', () => {
  beforeEach(async () => {
    await store.replaceAll(demoData())
  })
  afterEach(cleanup)

  it('shows previous values, ticks a set from placeholders, finishes into history', async () => {
    const w = startPush()
    await open(w.id)

    // Every exercise card renders, with "previous" from the demo history (no "—" placeholders for working sets).
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Bench Press (Barbell)',
      'Shoulder Press (Dumbbell)',
      'Lateral Raise (Dumbbell)',
      'Triceps Dip',
    ])
    const copyButtons = screen.getAllByRole('button', { name: 'Copy previous' })
    expect(copyButtons.length).toBe(12)
    for (const b of copyButtons) expect(b.textContent).not.toBe('—')

    // Tick the first bench set with empty inputs → placeholder values (the progression suggestion:
    // same weight, one more rep in the demo history) are copied in.
    const lastBench = store
      .getSnapshot()
      .workouts.find((x) => x.endedAt && x.exercises.some((e) => e.exerciseId === BENCH))!
      .exercises.find((e) => e.exerciseId === BENCH)!
      .sets.filter((s) => s.type === 'working')[0]
    const repsPlaceholder = Number(screen.getAllByLabelText('Reps')[0].getAttribute('placeholder'))
    expect(repsPlaceholder).toBe(lastBench.reps! + 1)
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark set done' })[0])
    const benchSet = saved(w.id).exercises[0].sets[0]
    expect(benchSet).toMatchObject({ done: true, weightKg: lastBench.weightKg, reps: repsPlaceholder })

    // Type reps into the second set but don't tick it → finishing asks.
    const reps = screen.getAllByLabelText('Reps')[1]
    fireEvent.focus(reps)
    fireEvent.change(reps, { target: { value: '7' } })
    fireEvent.blur(reps)
    expect(saved(w.id).exercises[0].sets[1].reps).toBe(7)

    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('1 set isn’t ticked')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Log them' }))

    expect(screen.getByText('Workout complete')).toBeTruthy()
    const finished = saved(w.id)
    expect(finished.endedAt).toBeGreaterThan(0)
    expect(finished.exercises).toHaveLength(1) // empty exercises dropped
    expect(finished.exercises[0].sets.map((s) => [s.weightKg, s.reps, s.done])).toEqual([
      [lastBench.weightKg, repsPlaceholder, true],
      [lastBench.weightKg, 7, true], // weight filled from the placeholder
    ])
  })

  it('moves from weight to reps on Enter without ticking the set', async () => {
    const w = startPush()
    await open(w.id)
    const weight = screen.getAllByLabelText('Weight (kg)')[0]
    expect(weight.getAttribute('enterkeyhint')).toBe('next')
    fireEvent.focus(weight)
    fireEvent.keyDown(weight, { key: 'Enter' })

    const reps = screen.getAllByLabelText('Reps')[0]
    expect(document.activeElement).toBe(reps)
    expect(reps.getAttribute('enterkeyhint')).toBe('done')

    // The last field dismisses the keyboard, and the set still needs its tick.
    fireEvent.keyDown(reps, { key: 'Enter' })
    expect(document.activeElement).not.toBe(reps)
    expect(saved(w.id).exercises[0].sets[0].done).toBe(false)
  })

  it('focuses the first field when there is nothing to copy', async () => {
    const w: Workout = {
      id: 'live-2',
      name: 'Workout',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      exercises: [{ id: 'e1', exerciseId: 'lib:Barbell_Deadlift', sets: [{ id: 's1', type: 'working', done: false }] }],
    }
    store.saveWorkout(w)
    await open(w.id)
    fireEvent.click(screen.getByRole('button', { name: 'Mark set done' }))
    expect(document.activeElement).toBe(screen.getByLabelText('Weight (kg)'))
    expect(saved(w.id).exercises[0].sets[0].done).toBe(false)
  })

  it('stores lb input as kg and shows it back unchanged', async () => {
    store.updateSettings({ unit: 'lb' })
    const w = startPush()
    await open(w.id)
    const weight = screen.getAllByLabelText('Weight (lb)')[0]
    fireEvent.focus(weight)
    fireEvent.change(weight, { target: { value: '135' } })
    fireEvent.blur(weight)
    expect(saved(w.id).exercises[0].sets[0].weightKg).toBeCloseTo(unitToKg(135, 'lb'), 6)
    cleanup()
    await open(w.id)
    expect((screen.getAllByLabelText('Weight (lb)')[0] as HTMLInputElement).value).toBe('135')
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

    const tickButtons = screen.getAllByRole('button', { name: 'Mark set done' })
    fireEvent.click(tickButtons[tickButtons.length - 1])
    expect(screen.queryByRole('button', { name: /^Chest:/ })).toBeNull()
  })

  it('hides the section for finished workouts', async () => {
    const w = { ...historyWithRowAndBench(), id: 'finished-1' }
    await replaceWorkouts([w])
    await open(w.id)
    expect(screen.queryByText('Still to hit this week')).toBeNull()
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
  })
})
