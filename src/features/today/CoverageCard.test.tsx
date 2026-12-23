// @vitest-environment jsdom
// Today's weekly coverage card: muscle grid, group drill-down and usual exercises.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { store } from '../../data'
import { defaultSettings } from '../../domain/defaults'
import type { Exercise, ExportData, Muscle, Workout, WorkoutSet } from '../../domain/types'
import { CoverageCard } from './CoverageCard'

/** Wed 7 Jan 2026, noon local. This week = Mon 5 – Sun 11 Jan. */
const NOW = new Date(2026, 0, 7, 12).getTime()
const at = (year: number, month: number, day: number) => new Date(year, month, day, 10).getTime()

let n = 0
const workingSet = (): WorkoutSet => ({ id: `s${++n}`, type: 'working', done: true })
const sets = (count: number) => Array.from({ length: count }, workingSet)

const exercise = (
  id: string,
  name: string,
  primaryMuscles: Muscle[],
  secondaryMuscles: Muscle[] = [],
): Exercise => ({
  id,
  name,
  kind: 'weight_reps',
  equipment: 'barbell',
  primaryMuscles,
  secondaryMuscles,
  perHand: false,
  isCustom: true,
})

const bench = exercise('custom:bench', 'Bench Press', ['chest'], ['triceps', 'shoulders'])
const row = exercise('custom:row', 'Barbell Row', ['middle back'], ['biceps'])
const squat = exercise('custom:squat', 'Back Squat', ['quadriceps'], ['glutes', 'hamstrings'])
const EXERCISES = [bench, row, squat]

const workout = (startedAt: number, entries: [string, WorkoutSet[]][]): Workout => ({
  id: `w${++n}`,
  name: 'Workout',
  startedAt,
  endedAt: startedAt + 3_600_000,
  exercises: entries.map(([exerciseId, workoutSets]) => ({ id: `e${++n}`, exerciseId, sets: workoutSets })),
  updatedAt: startedAt,
})

/** Squat twice last week (a regular), chest 4 sets and back 10 sets this week. */
function history(): Workout[] {
  return [
    workout(at(2025, 11, 29), [['custom:squat', sets(10)]]),
    workout(at(2025, 11, 30), [['custom:squat', sets(10)]]),
    workout(at(2026, 0, 5), [['custom:bench', sets(4)]]),
    workout(at(2026, 0, 6), [['custom:row', sets(10)]]),
  ]
}

async function load(workouts: Workout[], exercises = EXERCISES) {
  const data: ExportData = {
    version: 1,
    exportedAt: 0,
    settings: defaultSettings(),
    routines: [],
    workouts,
    customExercises: exercises,
    exerciseMeta: [],
  }
  await act(async () => {
    await store.replaceAll(data)
  })
}

const renderCard = () =>
  render(
    <MemoryRouter>
      <CoverageCard />
    </MemoryRouter>,
  )

describe('CoverageCard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('shows every group with its sets, least covered first', async () => {
    await load(history())
    const { container } = renderCard()

    const keys = [...container.querySelectorAll('[data-coverage-group]')].map((el) =>
      el.getAttribute('data-coverage-group'),
    )
    expect(keys).toEqual([
      'core',
      'quads',
      'hamstrings',
      'glutes',
      'calves',
      'shoulders',
      'triceps',
      'chest',
      'biceps',
      'back',
    ])
    expect(screen.getByRole('heading', { name: 'Muscles this week' })).toBeTruthy()
    expect(screen.getByText('5 of 10 muscle groups hit')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Back/ }).textContent).toBe('Back10/10')
  })

  it('shows when an untouched group last got work', async () => {
    await load(history())
    renderCard()

    const quads = screen.getByRole('button', { name: /^Quads/ })
    expect(quads.textContent).toBe('Quads0/10')

    fireEvent.click(quads)
    expect(quads.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Quads · last trained 8 days ago')).toBeTruthy()
  })

  it('expands a group to the usual exercises that hit it', async () => {
    await load(history())
    renderCard()

    const chest = screen.getByRole('button', { name: /^Chest/ })
    expect(chest.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(chest)
    expect(chest.getAttribute('aria-expanded')).toBe('true')

    const link = screen.getByRole('link', { name: /Bench Press/ })
    expect(link.getAttribute('href')).toBe('/exercises/custom%3Abench')
    expect(within(link).getByText('This week')).toBeTruthy()
    expect(screen.getByText('Chest · last trained 2 days ago')).toBeTruthy()
  })

  it('lists usual exercises not done this week', async () => {
    await load(history())
    renderCard()

    expect(screen.queryByRole('link', { name: /Back Squat/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '1 of your usual exercises not done yet' }))
    const link = screen.getByRole('link', { name: /Back Squat/ })
    expect(link.getAttribute('href')).toBe('/exercises/custom%3Asquat')
    expect(within(link).getByText('8 days ago')).toBeTruthy()
  })

  it('hides the usual exercises when nothing qualifies', async () => {
    await load([workout(at(2026, 0, 5), [['custom:bench', sets(4)]])])
    renderCard()

    expect(screen.queryByText(/usual exercises not done yet/)).toBeNull()
  })

  it('shows a short empty state with no history', async () => {
    await load([])
    const { container } = renderCard()

    expect(screen.getByText(/No workouts yet/)).toBeTruthy()
    expect(container.querySelectorAll('[data-coverage-group]')).toHaveLength(0)
  })
})
