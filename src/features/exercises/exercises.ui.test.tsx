// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { ExercisePicker } from '../../components/ExercisePicker'
import { store } from '../../data/hooks'
import { defaultSettings } from '../../domain/defaults'
import type { Exercise, Routine, Workout } from '../../domain/types'
import Exercises from '../../pages/Exercises'
import { CustomExerciseForm } from './CustomExerciseForm'

const flush = () => act(async () => {})

function renderExercisesPage(url: string) {
  const router = createMemoryRouter(
    [
      { path: '/exercises', element: <Exercises /> },
      { path: '/exercises/:id', element: <div>detail</div> },
    ],
    { initialEntries: [url] },
  )
  return render(<RouterProvider router={router} />)
}

async function resetStore(extra: { customExercises?: Exercise[]; routines?: Routine[]; workouts?: Workout[] } = {}) {
  await act(() =>
    store.replaceAll({
      version: 1,
      exportedAt: 0,
      settings: defaultSettings(),
      routines: extra.routines ?? [],
      workouts: extra.workouts ?? [],
      customExercises: extra.customExercises ?? [],
      exerciseMeta: [],
    }),
  )
}

const search = (value: string) => fireEvent.change(screen.getByLabelText('Search exercises'), { target: { value } })

const custom: Exercise = {
  id: 'custom:abc',
  name: 'Sandbag Shoulder',
  kind: 'weight_reps',
  equipment: 'other',
  primaryMuscles: ['shoulders'],
  secondaryMuscles: [],
  perHand: false,
  isCustom: true,
  createdAt: 1,
  updatedAt: 1,
}

describe('ExercisePicker', () => {
  beforeEach(() => resetStore())
  afterEach(cleanup)

  it('searches shorthands and selects', async () => {
    const onSelect = vi.fn()
    const onClose = vi.fn()
    render(<ExercisePicker open onClose={onClose} onSelect={onSelect} />)
    search('rdl')
    await flush()
    const list = within(screen.getByRole('region', { name: 'Exercises' }))
    fireEvent.click(list.getAllByRole('button')[0])
    expect(onSelect).toHaveBeenCalledWith('lib:Romanian_Deadlift')
    expect(onClose).toHaveBeenCalled()
  })

  it('does not focus search on open so suggestions and recent stay visible', () => {
    render(<ExercisePicker open onClose={() => {}} onSelect={() => {}} />)
    expect(document.activeElement).not.toBe(screen.getByLabelText('Search exercises'))
  })

  it('dismisses the keyboard when the search key is pressed', async () => {
    render(<ExercisePicker open onClose={() => {}} onSelect={() => {}} />)
    const input = screen.getByLabelText('Search exercises') as HTMLInputElement
    input.focus()
    expect(document.activeElement).toBe(input)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(document.activeElement).not.toBe(input)
  })

  it('keeps focus in the search after clearing it', async () => {
    render(<ExercisePicker open onClose={() => {}} onSelect={() => {}} />)
    search('rdl')
    await flush()
    const input = screen.getByLabelText('Search exercises') as HTMLInputElement
    const clear = screen.getByRole('button', { name: 'Clear search' })
    // A browser may blur on pointerdown; Clear must not take focus and must put it back in the field.
    input.focus()
    expect(fireEvent.mouseDown(clear)).toBe(false)
    input.blur()
    fireEvent.click(clear)
    expect(input.value).toBe('')
    expect(document.activeElement).toBe(input)
  })

  it('combines filters with search', async () => {
    render(<ExercisePicker open onClose={() => {}} onSelect={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cable', pressed: false }))
    search('raise')
    await flush()
    const rows = within(screen.getByRole('region', { name: 'Exercises' })).getAllByRole('button')
    expect(rows.length).toBeGreaterThan(1)
    for (const r of rows.filter((r) => !r.textContent?.startsWith('Create'))) expect(r.textContent).toMatch(/Cable/)
  })

  it('creates a custom exercise and selects it', async () => {
    const onSelect = vi.fn()
    render(<ExercisePicker open onClose={() => {}} onSelect={onSelect} />)
    search('Cable Y-Raise')
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Create “Cable Y-Raise”' }))
    // Name is prefilled and the equipment guessed from it.
    expect(screen.getByDisplayValue('Cable Y-Raise')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cable', pressed: true })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Shoulders' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))

    const saved = store.getSnapshot().customExercises
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ name: 'Cable Y-Raise', equipment: 'cable', kind: 'weight_reps', isCustom: true, primaryMuscles: ['shoulders'] })
    expect(saved[0].id).toMatch(/^custom:/)
    expect(onSelect).toHaveBeenCalledWith(saved[0].id)
  })

  it('shows custom exercises and recent ones', async () => {
    await resetStore({ customExercises: [custom] })
    render(<ExercisePicker open onClose={() => {}} onSelect={() => {}} />)
    search('sandbag sh')
    await flush()
    const first = within(screen.getByRole('region', { name: 'Exercises' })).getAllByRole('button')[0]
    expect(first.textContent).toContain('Sandbag Shoulder')
    expect(first.textContent).toContain('Custom')
  })
})

describe('CustomExerciseForm', () => {
  afterEach(cleanup)

  it('renames an existing exercise in place', async () => {
    await resetStore({ customExercises: [custom] })
    const onSaved = vi.fn()
    render(<CustomExerciseForm exercise={custom} onSaved={onSaved} onCancel={() => {}} />)
    fireEvent.change(screen.getByDisplayValue('Sandbag Shoulder'), { target: { value: 'Sandbag Press' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const saved = store.getSnapshot().customExercises
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ id: 'custom:abc', name: 'Sandbag Press', createdAt: 1 })
  })

  it('does not create when Enter is pressed in the name field', async () => {
    await resetStore()
    const onSaved = vi.fn()
    render(<CustomExerciseForm initialName="Cable Y-Raise" onSaved={onSaved} onCancel={() => {}} />)
    const name = screen.getByDisplayValue('Cable Y-Raise')
    fireEvent.focus(name)
    // Enter is cancelled (no implicit form submit) and just drops the keyboard.
    expect(fireEvent.keyDown(name, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).not.toBe(name)
    expect(onSaved).not.toHaveBeenCalled()
    expect(store.getSnapshot().customExercises).toHaveLength(0)
  })

  it('offers the existing exercise instead of a second one with the same name', async () => {
    await resetStore({ customExercises: [custom] })
    const onSaved = vi.fn()
    render(<CustomExerciseForm onSaved={onSaved} onCancel={() => {}} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' sandbag  shoulder ' } })
    expect(screen.getByRole('alert').textContent).toContain('is already one of your exercises')
    expect((screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Use that one' }))
    expect(onSaved).toHaveBeenCalledWith(custom)
    expect(store.getSnapshot().customExercises).toHaveLength(1)
  })

  it('does not call a new exercise a duplicate of itself while the sheet closes', () => {
    render(<CustomExerciseForm onSaved={() => {}} onCancel={() => {}} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Zercher March' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(store.getSnapshot().customExercises.map((e) => e.name)).toContain('Zercher March')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps the type of an exercise that has logged sets', async () => {
    const workout: Workout = {
      id: 'w1',
      name: 'Push',
      startedAt: 1,
      endedAt: 2,
      updatedAt: 2,
      exercises: [{ id: 'e1', exerciseId: custom.id, sets: [{ id: 's1', type: 'working', done: true, weightKg: 40, reps: 5 }] }],
    }
    await resetStore({ customExercises: [custom], workouts: [workout] })
    render(<CustomExerciseForm exercise={custom} onSaved={() => {}} onCancel={() => {}} />)
    expect((screen.getByRole('button', { name: /^Duration/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Fixed, because 1 workout already uses it/)).toBeTruthy()
  })

  it('confirms delete, warns about routines and removes it from them', async () => {
    const routine: Routine = {
      id: 'r1',
      name: 'Upper',
      createdAt: 0,
      updatedAt: 0,
      days: [{ id: 'd1', name: 'A', exercises: [{ id: 'x', exerciseId: 'custom:abc', sets: 3, repMin: 5, repMax: 10 }, { id: 'y', exerciseId: 'lib:Pullups', sets: 3, repMin: 5, repMax: 10 }] }],
    }
    await resetStore({ customExercises: [custom], routines: [routine] })
    const onDeleted = vi.fn()
    render(<CustomExerciseForm exercise={custom} onSaved={() => {}} onDeleted={onDeleted} onCancel={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete exercise' }))
    expect(screen.getByText(/removed from 1 routine: Upper/)).toBeTruthy()
    expect(store.getSnapshot().customExercises).toHaveLength(1) // nothing deleted before confirming
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    const snap = store.getSnapshot()
    expect(snap.customExercises).toHaveLength(0)
    expect(snap.routines[0].days[0].exercises.map((e) => e.exerciseId)).toEqual(['lib:Pullups'])
    expect(onDeleted).toHaveBeenCalled()
  })
})

describe('Exercises page', () => {
  afterEach(cleanup)

  it('searches and links to the detail page', async () => {
    await resetStore()
    renderExercisesPage('/exercises')
    await flush()
    search('ohp')
    await flush()
    const link = screen.getAllByRole('link').find((a) => a.textContent?.includes('Overhead Press (Barbell)'))
    expect(link?.getAttribute('href')).toBe('/exercises/lib%3AStanding_Military_Press')
  })

  it('opens the edit form from ?edit=', async () => {
    await resetStore({ customExercises: [custom] })
    renderExercisesPage('/exercises?edit=custom%3Aabc')
    await flush()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByDisplayValue('Sandbag Shoulder')).toBeTruthy()
  })
})
