import { useCallback, useEffect, useRef, useState } from 'react'
import { visibleViewport } from '../../components/useVisualViewport'
import { getSetRow } from './setRowRegistry'

/** Sticky header height (incl. safe area) that must stay clear above the revealed row. */
const HEADER_PX = 72
const HIGHLIGHT_MS = 1500

/** Smooth-scrolls an off-screen set row into view and highlights it briefly. */
export function useRevealSet() {
  const [highlighted, setHighlighted] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )

  const reveal = useCallback((setId: string) => {
    const el = getSetRow(setId)
    if (!el) return
    const rect = el.getBoundingClientRect()
    const view = visibleViewport()
    // Fully visible below the sticky header → leave the scroll position alone.
    if (rect.top >= HEADER_PX && rect.bottom <= view.bottom - 8) return
    const reduceMotion =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // Center in the visible area. `scrollIntoView(block:'center')` centers in the layout viewport,
    // which with the keyboard open would leave the row behind the keyboard.
    const offset = rect.top + rect.height / 2 - (view.top + view.height / 2)
    window.scrollBy({ top: offset, behavior: reduceMotion ? 'auto' : 'smooth' })
    setHighlighted(setId)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setHighlighted(null), HIGHLIGHT_MS)
  }, [])

  return { highlighted, reveal }
}
