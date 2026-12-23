// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { setRest, useRest } from './restStore'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const secondsOf = (id: string) => ({ endsAt: Date.now() + 60_000, totalSeconds: id.length })

function Rest({ id }: { id: string }) {
  return <p>{useRest(id)?.totalSeconds ?? 'none'}</p>
}

describe('useRest', () => {
  it('follows two workouts at once (the running one, and an old one opened from the history)', () => {
    setRest('old', secondsOf('old'))
    setRest('running', secondsOf('running'))
    const { container } = render(
      <>
        <Rest id="old" />
        <Rest id="running" />
      </>,
    )
    expect(container.textContent).toBe('37')
    act(() => setRest('old', null))
    expect(container.textContent).toBe('none7')
  })
})
