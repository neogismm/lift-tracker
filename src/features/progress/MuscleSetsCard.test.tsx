// @vitest-environment jsdom
// Progress tab: weekly sets by muscle, sorted rows, drill-down chart and the empty state.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { MUSCLE_GROUPS, type MuscleGroupKey, type MuscleSets } from '../../domain/analytics'
import { MuscleSetsCard } from './MuscleSetsCard'

/** Monday 15 Dec 2025; week i starts 7 days later. */
const weekStart = (i: number) => new Date(2025, 11, 15 + i * 7).getTime()

/** Builds all 14 groups; `overrides` gives the per-week sets for the groups that matter. */
function data(overrides: Partial<Record<MuscleGroupKey, number[]>> = {}, weeksAveraged = 3): MuscleSets {
  const count = weeksAveraged + 1
  return {
    weekStarts: Array.from({ length: count }, (_, i) => weekStart(i)),
    weeksAveraged,
    groups: MUSCLE_GROUPS.map((g) => {
      const weeks = overrides[g.key] ?? Array.from({ length: count }, () => 0)
      const full = weeks.slice(0, weeksAveraged)
      return {
        key: g.key,
        label: g.label,
        avgPerWeek: full.length > 0 ? full.reduce((a, b) => a + b, 0) / full.length : 0,
        thisWeek: weeks[weeksAveraged] ?? 0,
        weeks,
      }
    }),
  }
}

const renderCard = (muscleSets: MuscleSets, showTodayLink = true) =>
  render(
    <MemoryRouter>
      <MuscleSetsCard data={muscleSets} showTodayLink={showTodayLink} />
    </MemoryRouter>,
  )

const rowKeys = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-muscle-group]')].map((el) => el.getAttribute('data-muscle-group'))

const flat = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim()

afterEach(cleanup)

describe('MuscleSetsCard', () => {
  it('sorts tracked rows by average, then by MUSCLE_GROUPS order on ties', () => {
    const { container } = renderCard(
      data({ back: [15, 15, 15, 0], chest: [13.5, 13.5, 13.5, 0], quads: [9, 9, 9, 0] }),
    )

    expect(rowKeys(container)).toEqual([
      'back',
      'chest',
      'quads',
      'shoulders',
      'biceps',
      'triceps',
      'core',
      'hamstrings',
      'glutes',
      'calves',
    ])
    expect(screen.getByRole('button', { name: 'Chest, 13.5 sets per week average' })).toBeTruthy()
    expect(screen.getByText('avg of 3 wks')).toBeTruthy()
    expect(screen.getByText('10 sets / week target')).toBeTruthy()
  })

  it('hides the four indirect-work groups behind Show 4 more', () => {
    const { container } = renderCard(data())
    expect(rowKeys(container)).toHaveLength(10)
    expect(screen.queryAllByRole('button', { name: /Forearms/ })).toHaveLength(0)
    expect(container.textContent).toContain('forearms, lower back, hips, neck')

    fireEvent.click(screen.getByRole('button', { name: /Show 4 more/ }))

    expect(rowKeys(container)).toHaveLength(14)
    const button = screen.getByRole('button', { name: 'Show less' })
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('button', { name: 'Forearms, 0 sets per week average' })).toBeTruthy()
  })

  it('opens one row at a time into its week chart and detail line', () => {
    const { container } = renderCard(data({ chest: [8, 10, 0, 12, 9, 15], quads: [4, 4, 4, 4, 4, 4] }, 5))

    const chest = screen.getByRole('button', { name: 'Chest, 7.8 sets per week average' })
    const quads = screen.getByRole('button', { name: 'Quads, 4 sets per week average' })
    expect(chest.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(chest)
    expect(chest.getAttribute('aria-expanded')).toBe('true')
    expect(chest.getAttribute('aria-controls')).toBeTruthy()

    const detail = container.querySelector('[data-muscle-detail="chest"]')
    expect(flat(detail?.textContent)).toBe('Trained 4 of 5 weeks · hit 10+ in 2 · best 12 · 15 so far this week')
    expect(screen.getByText('Now')).toBeTruthy()

    fireEvent.click(quads)
    expect(chest.getAttribute('aria-expanded')).toBe('false')
    expect(quads.getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelector('[data-muscle-detail="chest"]')).toBeNull()
    expect(container.querySelector('[data-muscle-detail="quads"]')).toBeTruthy()
  })

  it('shows "last week" when only one week is averaged', () => {
    renderCard(data({ chest: [6, 0] }, 1))
    expect(screen.getByText('last week')).toBeTruthy()
    expect(screen.queryByText(/avg of/)).toBeNull()
  })

  it('shows the empty state with a link to Today', () => {
    const { container } = renderCard(data({ chest: [3] }, 0))

    expect(screen.getByRole('heading', { name: 'Weekly sets by muscle' })).toBeTruthy()
    expect(screen.getByText('Weekly averages show up here after the first full week of training.')).toBeTruthy()
    const link = screen.getByRole('link', { name: 'This week so far is on Today →' })
    expect(link.getAttribute('href')).toBe('/')
    expect(rowKeys(container)).toHaveLength(0)
    expect(screen.queryByText('10 sets / week target')).toBeNull()
    expect(screen.queryByRole('button', { name: /Show 4 more/ })).toBeNull()
  })

  it('omits the Today link on a friend profile', () => {
    renderCard(data({ chest: [3] }, 0), false)

    expect(screen.getByText('Weekly averages show up here after the first full week of training.')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })
})
