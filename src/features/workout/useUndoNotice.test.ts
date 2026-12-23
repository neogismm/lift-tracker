// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useUndoNotice } from './useUndoNotice'

const none = () => {}

describe('undo notices', () => {
  it('brings back the undo of a deletion after a newer notice is gone', () => {
    const { result } = renderHook(useUndoNotice)
    act(() => result.current.show('Set 1 logged', none))
    act(() => result.current.show('Bench Press removed', none, { keep: true }))
    act(() => result.current.show('Set 2 logged', none))
    expect(result.current.notice?.message).toBe('Set 2 logged')
    act(() => result.current.dismiss())
    expect(result.current.notice?.message).toBe('Bench Press removed')
    act(() => result.current.dismiss())
    expect(result.current.notice).toBeNull()
  })

  it('hides an undo while what it belongs to is gone', () => {
    const { result, rerender } = renderHook(({ now }) => useUndoNotice(now), { initialProps: { now: ['bench', 'row'] } })
    act(() => result.current.show('Set 2 deleted', none, { keep: true, applies: (now) => now.includes('bench') }))
    rerender({ now: ['row'] })
    act(() => result.current.show('Bench Press removed', none, { keep: true }))
    expect(result.current.notice?.message).toBe('Bench Press removed')
    act(() => result.current.dismiss())
    expect(result.current.notice).toBeNull()
    // Undoing the removal brings the exercise back, and with it the older undo.
    rerender({ now: ['bench', 'row'] })
    expect(result.current.notice?.message).toBe('Set 2 deleted')
    act(() => result.current.dismiss())
    expect(result.current.notice).toBeNull()
  })

  it('drops everything when the workout is finished', () => {
    const { result } = renderHook(useUndoNotice)
    act(() => result.current.show('Bench Press removed', none, { keep: true }))
    act(() => result.current.show('Row removed', none, { keep: true }))
    act(() => result.current.clear())
    expect(result.current.notice).toBeNull()
  })
})
