// @vitest-environment jsdom
// Integration: demo history → start a Push workout via the store → previous values show → tick → finish.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { store } from '../../data'
import { demoData } from '../../data/devSeed'
import type { Workout } from '../../domain/types'
import { unitToKg } from '../../domain/units'
import WorkoutPage from '../../pages/Workout'
import { paths } from '../../paths'

const BENCH = 'lib:Barbell_Bench_Press_-_Medium_Grip'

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
})
