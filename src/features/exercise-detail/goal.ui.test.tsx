// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { store } from '../../data/hooks'
import { defaultSettings } from '../../domain/defaults'
import type { Exercise, ExerciseGoal } from '../../domain/types'
import { GoalCard } from './GoalCard'
import { GoalSheet } from './GoalSheet'

const ID = 'lib:Bench_Press'

const exercise: Exercise = {
  id: ID,
  name: 'Bench Press (Barbell)',
  kind: 'weight_reps',
  equipment: 'barbell',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['triceps'],
  perHand: false,
  isCustom: false,
}

async function resetStore(meta?: { notes?: string; step?: { kg?: number }; goal?: ExerciseGoal }) {
  await act(() =>
    store.replaceAll({
      version: 1,
      exportedAt: 0,
      settings: defaultSettings(),
      routines: [],
      workouts: [],
      customExercises: [],
      exerciseMeta: meta ? [{ exerciseId: ID, updatedAt: 0, ...meta }] : [],
    }),
  )
}

describe('GoalSheet', () => {
  afterEach(cleanup)

  it('saves weight × reps and preserves existing notes and step', async () => {
    await resetStore({ notes: 'Pause first rep', step: { kg: 5 } })
    const onClose = vi.fn()
    render(<GoalSheet open onClose={onClose} exercise={exercise} unit="kg" />)

    fireEvent.change(screen.getByLabelText('Target weight'), { target: { value: '80' } })
    fireEvent.change(screen.getByLabelText('Reps'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))

    expect(onClose).toHaveBeenCalled()
    const meta = store.getSnapshot().exerciseMeta[ID]
    expect(meta).toMatchObject({ exerciseId: ID, notes: 'Pause first rep', step: { kg: 5 } })
    expect(meta.goal?.weightKg).toBe(80)
    expect(meta.goal?.reps).toBe(5)
  })

  it('moves to reps on Enter instead of submitting the goal', async () => {
    await resetStore()
    const onClose = vi.fn()
    render(<GoalSheet open onClose={onClose} exercise={exercise} unit="kg" />)

    const weight = screen.getByLabelText('Target weight')
    expect(weight.getAttribute('enterkeyhint')).toBe('next')
    fireEvent.change(weight, { target: { value: '80' } })
    fireEvent.focus(weight)
    fireEvent.keyDown(weight, { key: 'Enter' })

    expect(document.activeElement).toBe(screen.getByLabelText('Reps'))
    expect(screen.getByLabelText('Reps').getAttribute('enterkeyhint')).toBe('go')
    expect(onClose).not.toHaveBeenCalled()
    expect(store.getSnapshot().exerciseMeta[ID]?.goal).toBeUndefined()
  })

  it('edits the weight and keeps the original createdAt', async () => {
    const goal: ExerciseGoal = { weightKg: 70, reps: 3, createdAt: 1234 }
    await resetStore({ goal })
    render(<GoalSheet open onClose={() => {}} exercise={exercise} unit="kg" goal={goal} />)

    expect(screen.getByDisplayValue('70')).toBeTruthy()
    expect(screen.getByDisplayValue('3')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Target weight'), { target: { value: '75' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))

    const saved = store.getSnapshot().exerciseMeta[ID].goal
    expect(saved?.weightKg).toBe(75)
    expect(saved?.reps).toBe(3)
    expect(saved?.createdAt).toBe(1234)
  })

  it('converts the entered weight from lb to kg', async () => {
    await resetStore()
    render(<GoalSheet open onClose={() => {}} exercise={exercise} unit="lb" />)

    fireEvent.change(screen.getByLabelText('Target weight'), { target: { value: '225' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(store.getSnapshot().exerciseMeta[ID].goal?.weightKg).toBeCloseTo(102.058, 3)
  })
})

describe('GoalCard', () => {
  beforeEach(() => resetStore({ notes: 'Pause first rep', step: { kg: 5 } }))
  afterEach(cleanup)

  it('clears the goal without touching notes or step', async () => {
    const goal: ExerciseGoal = { weightKg: 80, reps: 1, createdAt: 0 }
    await act(() => store.saveExerciseMeta({ exerciseId: ID, notes: 'Pause first rep', step: { kg: 5 }, goal, updatedAt: 0 }))
    render(<GoalCard exercise={exercise} workouts={[]} unit="kg" goal={goal} />)

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear goal' }))

    const meta = store.getSnapshot().exerciseMeta[ID]
    expect(meta.goal).toBeUndefined()
    expect(meta).toMatchObject({ notes: 'Pause first rep', step: { kg: 5 } })
  })
})
