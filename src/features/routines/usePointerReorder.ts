import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { dragCenterY, edgeScrollVelocity, insertionIndex } from './reorder'

/** Visual state of the row/card being dragged (viewport coordinates for the floating ghost). */
export interface DragState {
  itemIndex: number
  targetIndex: number
  top: number
  left: number
  width: number
  height: number
}

interface DragInternal {
  pointerId: number
  itemIndex: number
  targetIndex: number
  /** Where inside the item the pointer started (client px from its top). */
  grabOffset: number
  height: number
  left: number
  width: number
  /** Document-space midpoints of the other items, measured once at drag start. */
  centers: number[]
  lastClientY: number
}

/**
 * Pointer-based reordering for one list. Attach `setContainer` to the list element (its direct
 * children that opt in with `data-reorder-item`), call `beginDrag` from a handle's onPointerDown,
 * and render `drag` + `reorderSlots(...)` to show the floating ghost and the live gap.
 *
 * Only the handle starts a drag (the list itself keeps scrolling normally). Autoscroll runs while
 * the pointer is near a viewport edge, and exactly one onMove fires on drop.
 */
export function usePointerReorder(count: number, onMove: (from: number, to: number) => void) {
  const containerRef = useRef<HTMLElement | null>(null)
  const dragRef = useRef<DragInternal | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  const moveRef = useRef(onMove)
  const [drag, setDrag] = useState<DragState | null>(null)

  useEffect(() => {
    moveRef.current = onMove
  }, [onMove])

  useEffect(() => () => cleanupRef.current?.(), [])

  const setContainer = useCallback((el: HTMLElement | null) => {
    containerRef.current = el
  }, [])

  const beginDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>, itemIndex: number) => {
      if (dragRef.current) return
      if (event.pointerType === 'mouse' && event.button !== 0) return
      const container = containerRef.current
      if (!container || itemIndex < 0 || itemIndex >= count) return
      const items = Array.from(container.querySelectorAll<HTMLElement>(':scope > [data-reorder-item]'))
      const item = items[itemIndex]
      if (!item) return

      event.preventDefault()
      const rect = item.getBoundingClientRect()
      const scrollY = window.scrollY
      const internal: DragInternal = {
        pointerId: event.pointerId,
        itemIndex,
        targetIndex: itemIndex,
        grabOffset: event.clientY - rect.top,
        height: rect.height,
        left: rect.left,
        width: rect.width,
        centers: items
          .filter((_, i) => i !== itemIndex)
          .map((el) => {
            const r = el.getBoundingClientRect()
            return r.top + scrollY + r.height / 2
          }),
        lastClientY: event.clientY,
      }
      dragRef.current = internal
      setDrag({
        itemIndex,
        targetIndex: itemIndex,
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      })

      const previousUserSelect = document.body.style.userSelect
      document.body.style.userSelect = 'none'
      let raf = 0

      const cleanup = () => {
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerup', onPointerUp)
        window.removeEventListener('pointercancel', onPointerCancel)
        window.removeEventListener('blur', onBlur)
        if (raf) cancelAnimationFrame(raf)
        raf = 0
        document.body.style.userSelect = previousUserSelect
        dragRef.current = null
        cleanupRef.current = null
        setDrag(null)
      }

      function finish(cancelled: boolean) {
        const current = dragRef.current
        if (!current) return
        cleanup()
        if (!cancelled && current.targetIndex !== current.itemIndex) {
          moveRef.current(current.itemIndex, current.targetIndex)
        }
      }

      function update() {
        const current = dragRef.current
        if (!current) return
        const center = dragCenterY(current.lastClientY, current.grabOffset, window.scrollY, current.height)
        const targetIndex = insertionIndex(current.centers, center)
        current.targetIndex = targetIndex
        const top = current.lastClientY - current.grabOffset
        setDrag((prev) => (prev && prev.targetIndex === targetIndex && prev.top === top ? prev : prev && { ...prev, targetIndex, top }))
      }

      function onPointerMove(ev: PointerEvent) {
        const current = dragRef.current
        if (!current || ev.pointerId !== current.pointerId) return
        current.lastClientY = ev.clientY
        update()
      }

      function onPointerUp(ev: PointerEvent) {
        const current = dragRef.current
        if (!current || ev.pointerId !== current.pointerId) return
        finish(false)
      }

      function onPointerCancel(ev: PointerEvent) {
        const current = dragRef.current
        if (!current || ev.pointerId !== current.pointerId) return
        finish(true)
      }

      function onBlur() {
        finish(true)
      }

      function tick() {
        const current = dragRef.current
        if (!current) return
        const velocity = edgeScrollVelocity(current.lastClientY, window.innerHeight)
        if (velocity !== 0) {
          const before = window.scrollY
          window.scrollBy(0, velocity)
          if (window.scrollY !== before) update()
        }
        raf = requestAnimationFrame(tick)
      }

      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', onPointerUp)
      window.addEventListener('pointercancel', onPointerCancel)
      window.addEventListener('blur', onBlur)
      raf = requestAnimationFrame(tick)
      cleanupRef.current = cleanup
    },
    [count],
  )

  return { setContainer, beginDrag, drag }
}
