// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExercisePickerProps } from '../../components/ExercisePicker'
import { store } from '../../data/hooks'
import { demoData } from '../../data/devSeed'
import RoutineEdit from '../../pages/RoutineEdit'
import Routines from '../../pages/Routines'

// A stub picker keeps this test about the editor.
vi.mock('../../components/ExercisePicker', () => ({
  ExercisePicker: ({ open, onSelect, onClose }: ExercisePickerProps) =>
    open ? (
      <div>
        {['lib:Barbell_Bench_Press_-_Medium_Grip', 'lib:Plank'].map((id) => (
          <button
            key={id}
            onClick={() => {
              onSelect(id)
              onClose()
            }}
          >
            pick {id}
          </button>
        ))}
      </div>
    ) : null,
}))

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/routines', element: <Routines /> },
      { path: '/routines/:id', element: <RoutineEdit /> },
    ],
    { initialEntries: ['/routines', path], initialIndex: 1 },
  )
  render(<RouterProvider router={router} />)
  return router
}

const saved = () => store.getSnapshot().routines

describe('routine screens', () => {
  afterEach(cleanup)

  it('creates the first routine from a template, sets it active, and autosaves edits', async () => {
    const router = renderAt('/routines')
    expect(screen.getByText('No routines yet')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Create routine' }))
    fireEvent.click(await screen.findByRole('button', { name: /Push\/Pull\/Legs/ }))

    // Navigated to the real id; days pre-created; became active.
    const [routine] = saved()
    expect(router.state.location.pathname).toBe(`/routines/${routine.id}`)
    expect(routine.days.map((d) => d.name)).toEqual(['Push', 'Pull', 'Legs'])
    expect(store.getSnapshot().settings.activeRoutineId).toBe(routine.id)
    expect((screen.getByLabelText('Day 1 name') as HTMLInputElement).value).toBe('Push')

    // Add two exercises to Push with default prescriptions.
    const push = screen.getByRole('region', { name: 'Day 1' })
    fireEvent.click(within(push).getByRole('button', { name: /Add exercise/ }))
    fireEvent.click(screen.getByText('pick lib:Barbell_Bench_Press_-_Medium_Grip'))
    fireEvent.click(within(push).getByRole('button', { name: /Add exercise/ }))
    fireEvent.click(screen.getByText('pick lib:Plank'))
    expect(within(push).getByText('3 × 5–10')).toBeTruthy()
    expect(within(push).getByText('3 × 60 s')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Saving…')

    await waitFor(() => expect(saved()[0].days[0].exercises).toHaveLength(2))
    expect(screen.getByRole('status').textContent).toBe('Saved')
    expect(saved()[0].days[0].exercises[0]).toMatchObject({ exerciseId: 'lib:Barbell_Bench_Press_-_Medium_Grip', sets: 3, repMin: 5, repMax: 10 })
    expect(saved()[0].days[0].exercises[1]).toMatchObject({ exerciseId: 'lib:Plank', targetSeconds: 60 })

    // Invalid rep range is not saved; fixing it is.
    fireEvent.click(within(push).getByRole('button', { name: /^Bench Press \(Barbell\)/ }))
    fireEvent.change(screen.getByLabelText('Min reps'), { target: { value: '12' } })
    expect(screen.getByText('Min reps must be ≤ max reps')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Max reps'), { target: { value: '15' } })
    fireEvent.click(screen.getByRole('button', { name: 'Increase sets' }))
    await waitFor(() => expect(saved()[0].days[0].exercises[0]).toMatchObject({ sets: 4, repMin: 12, repMax: 15 }))

    // Weight step override goes to ExerciseMeta in the current unit.
    const step = screen.getByLabelText('Weight step in kg') as HTMLInputElement
    expect(step.placeholder).toBe('2.5')
    fireEvent.focus(step)
    fireEvent.change(step, { target: { value: '1.' } })
    expect(step.value).toBe('1.')
    fireEvent.change(step, { target: { value: '1.25' } })
    fireEvent.blur(step)
    expect(store.getSnapshot().exerciseMeta['lib:Barbell_Bench_Press_-_Medium_Grip'].step).toEqual({ kg: 1.25 })

    // Reorder + delete a day with exercises (confirmed).
    fireEvent.click(screen.getAllByRole('button', { name: 'Move day down' })[0])
    await waitFor(() => expect(saved()[0].days.map((d) => d.name)).toEqual(['Pull', 'Push', 'Legs']))
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete day' })[1])
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(saved()[0].days.map((d) => d.name)).toEqual(['Pull', 'Legs']))
    // Four debounced autosaves in a row: close to the default 5 s on a busy machine.
  }, 15_000)

  it('lists demo data with the active badge and next day, and edits it', async () => {
    await act(() => store.replaceAll(demoData()))
    const [routine] = saved()
    renderAt('/routines')
    expect(screen.getByText('Push Pull Legs')).toBeTruthy()
    expect(screen.getByText('Active')).toBeTruthy()
    expect(screen.getByText(/^Next: /)).toBeTruthy()
    expect(screen.getByText('3 days · 12 exercises')).toBeTruthy()

    fireEvent.click(screen.getByText('Push Pull Legs'))
    const name = (await screen.findByLabelText('Routine name')) as HTMLInputElement
    expect(name.value).toBe('Push Pull Legs')
    fireEvent.change(name, { target: { value: 'PPL' } })
    await waitFor(() => expect(saved().find((r) => r.id === routine.id)?.name).toBe('PPL'))
    expect(saved().find((r) => r.id === routine.id)?.days).toEqual(routine.days)
  })

  it('puts a removed exercise back where it was', async () => {
    await act(() => store.replaceAll(demoData()))
    const [routine] = saved()
    renderAt(`/routines/${routine.id}`)
    const before = routine.days[0].exercises.map((e) => e.id)
    const day = await screen.findByRole('region', { name: 'Day 1' })
    fireEvent.click(within(day).getByRole('button', { name: /^Shoulder Press \(Dumbbell\)/ }))
    fireEvent.click(within(day).getByRole('button', { name: /^Remove/ }))
    await waitFor(() => expect(saved()[0].days[0].exercises.map((e) => e.id)).toEqual(before.filter((_, i) => i !== 1)))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(saved()[0].days[0].exercises.map((e) => e.id)).toEqual(before))
  })

  it('archives and deletes from the list, clearing the active routine', async () => {
    const [routine] = saved()
    renderAt('/routines')
    fireEvent.click(screen.getByRole('button', { name: `Actions for ${routine.name}` }))
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    expect(saved().map((r) => r.name).sort()).toEqual([routine.name, `${routine.name} (copy)`].sort())

    fireEvent.click(screen.getByRole('button', { name: `Actions for ${routine.name}` }))
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))
    expect(saved().find((r) => r.id === routine.id)?.archived).toBe(true)
    expect(store.getSnapshot().settings.activeRoutineId).toBeUndefined()
    expect(screen.queryByText(routine.name)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show archived (1)' }))
    expect(screen.getByText(routine.name)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: `Actions for ${routine.name}` }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(saved().some((r) => r.id === routine.id)).toBe(false)
    expect(store.getSnapshot().workouts.length).toBeGreaterThan(0)
  })
})
