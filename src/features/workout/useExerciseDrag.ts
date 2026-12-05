import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { autoscrollSpeed, dragIndex } from './logic'

export interface ExerciseDragState {
  id: string
  /** Index in the workout when the drag started. */
  fromIndex: number
  /** Current insertion index (in the list without the dragged card). */
  overIndex: number
  /** Card geometry at drag start, used for the placeholder gap and the floating preview. */
  height: number
  width: number
  left: number
  grabOffset: number
  pointerY: number
}

/**
 * Pointer-driven drag-to-reorder for the exercise list. The list is rendered in the live
 * (candidate) order while dragging; only the drop commits, with a single store write.
 */
export function useExerciseDrag({
  listRef,
  onDrop,
}: {
  listRef: RefObject<HTMLDivElement | null>
  onDrop: (entryId: string, toIndex: number) => void
}) {
  const [drag, setDrag] = useState<ExerciseDragState | null>(null)
  const dragRef = useRef<ExerciseDragState | null>(null)
  const onDropRef = useRef(onDrop)
  const stopRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    onDropRef.current = onDrop
  }, [onDrop])

  useEffect(
    () => () => {
      stopRef.current?.()
    },
    [],
  )

  const start = useCallback(
    (entryId: string, e: ReactPointerEvent<HTMLElement>) => {
      if (dragRef.current) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const list = listRef.current
      const card = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-entry-id]')
      if (!list || !card) return
      e.preventDefault()

      const cardRect = card.getBoundingClientRect()
      const cards = Array.from(list.querySelectorAll<HTMLElement>('[data-entry-id]'))
      const fromIndex = Math.max(
        0,
        cards.findIndex((el) => el.dataset.entryId === entryId),
      )
      const initial: ExerciseDragState = {
        id: entryId,
        fromIndex,
        overIndex: fromIndex,
        height: cardRect.height,
        width: cardRect.width,
        left: cardRect.left,
        grabOffset: e.clientY - cardRect.top,
        pointerY: e.clientY,
      }
      dragRef.current = initial
      setDrag(initial)
      document.body.style.userSelect = 'none'
      document.body.style.cursor = 'grabbing'

      let pointerY = e.clientY
      let frame = 0

      const update = (patch: Partial<ExerciseDragState>) => {
        const current = dragRef.current
        if (!current) return
        const next = { ...current, ...patch }
        dragRef.current = next
        setDrag(next)
      }

      const measure = () => {
        const l = listRef.current
        const current = dragRef.current
        if (!l || !current) return
        const rects: { top: number; height: number }[] = []
        for (const el of Array.from(l.querySelectorAll<HTMLElement>('[data-entry-id]'))) {
          if (el.dataset.entryId === current.id) continue
          const r = el.getBoundingClientRect()
          rects.push({ top: r.top, height: r.height })
        }
        const overIndex = dragIndex(rects, pointerY)
        if (overIndex !== current.overIndex) update({ overIndex })
      }

      const tick = () => {
        if (!dragRef.current) return
        const speed = autoscrollSpeed(pointerY, window.innerHeight || 0)
        if (speed !== 0) {
          const before = window.scrollY
          window.scrollBy(0, speed)
          if (window.scrollY !== before) measure()
        }
        frame = requestAnimationFrame(tick)
      }

      const onMove = (ev: PointerEvent) => {
        if (!dragRef.current) return
        ev.preventDefault()
        pointerY = ev.clientY
        update({ pointerY })
        measure()
      }

      const stop = () => {
        cancelAnimationFrame(frame)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        window.removeEventListener('keydown', onKey)
        document.body.style.userSelect = ''
        document.body.style.cursor = ''
        dragRef.current = null
        setDrag(null)
        stopRef.current = null
      }

      const finish = (commit: boolean) => {
        const current = dragRef.current
        stop()
        if (commit && current && current.overIndex !== current.fromIndex) onDropRef.current(current.id, current.overIndex)
      }

      const onUp = () => finish(true)
      const onCancel = () => finish(false)
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') finish(false)
      }

      stopRef.current = stop
      window.addEventListener('pointermove', onMove, { passive: false })
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
      window.addEventListener('keydown', onKey)
      frame = requestAnimationFrame(tick)
    },
    [listRef],
  )

  return { drag, start }
}
