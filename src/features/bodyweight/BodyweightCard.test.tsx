// @vitest-environment jsdom
// Bodyweight card: quick log, 30-day change, and the entry sheet. The chart is stubbed (Recharts is
// exercised through the pure moving-average tests and visually, not in jsdom).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { store } from '../../data'
import { bodyweightIdFor } from '../../data/store'
import { defaultSettings } from '../../domain/defaults'
import type { BodyweightEntry, ExportData } from '../../domain/types'
import { BodyweightCard } from './BodyweightCard'
import { addDaysToKey, formatEntryDate, localDateKey } from './bodyweight'

vi.mock('./BodyweightChart', () => ({ BodyweightChart: () => <div data-testid="chart" /> }))

const today = localDateKey()
const twentyDaysAgo = addDaysToKey(today, -20)

const entry = (date: string, weightKg: number): BodyweightEntry => ({
  id: bodyweightIdFor(date),
  date,
  weightKg,
  updatedAt: 1,
})

async function reset(bodyweight: BodyweightEntry[]) {
  const data: ExportData = {
    version: 1,
    exportedAt: 0,
    settings: { ...defaultSettings(), bodyweightKg: bodyweight[0]?.weightKg },
    routines: [],
    workouts: [],
    customExercises: [],
    exerciseMeta: [],
    bodyweight,
  }
  await act(() => store.replaceAll(data))
}

describe('BodyweightCard', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })
  afterEach(cleanup)

  it('shows an empty state and hides the history button without entries', async () => {
    await reset([])
    render(<BodyweightCard />)
    expect(screen.getByText(/No entries yet/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'All entries' })).toBeNull()
    expect((screen.getByRole('textbox', { name: 'Bodyweight today in kg' }) as HTMLInputElement).value).toBe('')
  })

  it('prefills today, saves on blur, and shows the 30-day change', async () => {
    await reset([entry(today, 80), entry(twentyDaysAgo, 82)])
    render(<BodyweightCard />)

    const input = screen.getByRole('textbox', { name: 'Bodyweight today in kg' }) as HTMLInputElement
    expect(input.value).toBe('80')
    expect(screen.getByText('· −2 kg in 30 days')).toBeTruthy()

    fireEvent.change(input, { target: { value: '79.5' } })
    fireEvent.blur(input)

    expect(store.getSnapshot().bodyweight?.find((e) => e.date === today)?.weightKg).toBe(79.5)
    expect(store.getSnapshot().settings.bodyweightKg).toBe(79.5)
  })

  it('edits and confirms deletion of an entry from the sheet', async () => {
    await reset([entry(today, 80), entry(twentyDaysAgo, 82)])
    render(<BodyweightCard />)

    fireEvent.click(screen.getByRole('button', { name: 'All entries' }))
    const sheet = screen.getByRole('dialog')
    expect(sheet.textContent).toContain(formatEntryDate(twentyDaysAgo))

    const deleteButtons = screen.getAllByRole('button', { name: /Delete entry from/ })
    expect(deleteButtons).toHaveLength(2)
    fireEvent.click(deleteButtons[1])
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    expect(store.getSnapshot().bodyweight?.map((e) => e.date)).toEqual([today])
    expect(store.getSnapshot().settings.bodyweightKg).toBe(80)
  })
})
