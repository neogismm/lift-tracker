import { useEffect, useRef, type RefObject } from 'react'
import { canAnimate } from './motion'

const DRAG_CLOSE_MS = 160
/** Drag distances in px, and velocity in px/ms. */
const DRAG_CLOSE_DISTANCE = 110
const DRAG_CLOSE_HINT = 36
const DRAG_CLOSE_VELOCITY = 0.55

/** A click that may follow a drag, and the timer that stops waiting for it. */
interface ClickSwallow {
  handler: (event: MouseEvent) => void
  timer: ReturnType<typeof setTimeout>
}

/**
 * Swipe-to-dismiss for the touch screen sheet. Native touch events (not pointer ones: the body is a
 * scroll container, and a browser that starts panning cancels pointer events) listen on the panel
 * itself, so a downward drag works from the header as well as from content that is scrolled to the
 * top. Horizontal moves, upward moves and text-field gestures are left to the browser.
 */
export function useSheetDrag(
  panelRef: RefObject<HTMLElement | null>,
  { active, onClose }: { active: boolean; onClose: () => void },
) {
  const onCloseRef = useRef(onClose)
  /** Pending completion of the slide-out that ends a swipe dismissal. */
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  // A drag that springs back must not leave a transform behind for the next open.
  useEffect(() => {
    if (!active) return
    const el = panelRef.current
    if (el) {
      el.style.transition = ''
      el.style.transform = ''
    }
  }, [active, panelRef])

  useEffect(() => {
    if (!active) return
    const el = panelRef.current
    if (!el) return
    const panel: HTMLElement = el

    /** `pending` until the direction is known, then either a drag or a move we don't own. */
    let phase: 'pending' | 'drag' | 'ignore' | null = null
    let startX = 0
    let startY = 0
    let lastY = 0
    let startTime = 0
    let target: Element | null = null
    let moved = false
    let swallow: ClickSwallow | null = null

    function stopSwallowing() {
      if (!swallow) return
      window.removeEventListener('click', swallow.handler, true)
      clearTimeout(swallow.timer)
      swallow = null
    }

    // A drag that started on a button must not press it when the finger lifts.
    function swallowNextClick() {
      stopSwallowing()
      const handler = (event: MouseEvent) => {
        event.preventDefault()
        event.stopPropagation()
        stopSwallowing()
      }
      swallow = { handler, timer: setTimeout(stopSwallowing, 400) }
      window.addEventListener('click', handler, true)
    }

    function resetPanel(animate: boolean) {
      panel.style.transition = animate ? 'transform 220ms var(--ease-out-soft)' : ''
      panel.style.transform = animate ? 'translateY(0)' : ''
    }

    function onTouchStart(e: TouchEvent) {
      // A second finger mid-drag ends the drag; don't leave the panel hanging where it was.
      if (phase === 'drag' && moved) resetPanel(true)
      phase = null
      moved = false
      if (e.touches.length !== 1) return
      const touch = e.touches[0]
      const node = e.target instanceof Element ? e.target : e.target instanceof Node ? e.target.parentElement : null
      // Text fields keep caret and selection gestures; `data-sheet-nodrag` is an opt-out for custom ones.
      if (!node || node.closest('input, textarea, select, [contenteditable="true"], [data-sheet-nodrag]')) return
      target = node
      startX = touch.clientX
      startY = touch.clientY
      lastY = startY
      startTime = performance.now()
      phase = 'pending'
    }

    function onTouchMove(e: TouchEvent) {
      if (phase === null) return
      const touch = e.touches[0]
      if (!touch) return
      lastY = touch.clientY
      if (phase === 'pending') {
        const dx = touch.clientX - startX
        const dy = touch.clientY - startY
        if (dx === 0 && dy === 0) return
        // Horizontal scrollers and scrolling up belong to the browser.
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) {
          phase = 'ignore'
          return
        }
        // Scrolled content is being pulled back up: don't steal that from the browser either.
        for (let node: Element | null = target; node; node = node.parentElement) {
          if (node.scrollTop > 0) {
            phase = 'ignore'
            return
          }
          if (node === panel) break
        }
        phase = 'drag'
      }
      if (phase !== 'drag') return
      const dy = Math.max(0, touch.clientY - startY)
      if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > 6) moved = true
      if (e.cancelable) e.preventDefault()
      // Tap jitter (a keypad press) must not nudge the sheet.
      if (!moved) return
      panel.style.transition = 'none'
      panel.style.transform = `translateY(${dy}px)`
    }

    function onTouchEnd(e: TouchEvent) {
      if (phase !== 'drag') {
        phase = null
        return
      }
      phase = null
      const touch = e.changedTouches[0]
      const endY = touch ? touch.clientY : lastY
      const dy = Math.max(0, endY - startY)
      const elapsed = Math.max(1, performance.now() - startTime)
      const velocity = dy / elapsed
      const dismiss = dy > DRAG_CLOSE_DISTANCE || (dy > DRAG_CLOSE_HINT && velocity > DRAG_CLOSE_VELOCITY)
      const wasMoved = moved
      moved = false
      if (!wasMoved) return
      swallowNextClick()
      if (!dismiss) return resetPanel(true)
      if (!canAnimate()) return onCloseRef.current()
      // Finish the gesture ourselves so the panel doesn't jump back up before the exit animation.
      panel.style.transition = `transform ${DRAG_CLOSE_MS}ms ease-in`
      panel.style.transform = 'translateY(100%)'
      closeTimer.current = setTimeout(() => onCloseRef.current(), DRAG_CLOSE_MS - 20)
    }

    function onTouchCancel() {
      phase = null
      moved = false
      resetPanel(true)
    }

    panel.addEventListener('touchstart', onTouchStart)
    panel.addEventListener('touchmove', onTouchMove, { passive: false })
    panel.addEventListener('touchend', onTouchEnd)
    panel.addEventListener('touchcancel', onTouchCancel)
    return () => {
      panel.removeEventListener('touchstart', onTouchStart)
      panel.removeEventListener('touchmove', onTouchMove)
      panel.removeEventListener('touchend', onTouchEnd)
      panel.removeEventListener('touchcancel', onTouchCancel)
      stopSwallowing()
    }
  }, [active, panelRef])

  useEffect(() => () => clearTimeout(closeTimer.current), [])
}
