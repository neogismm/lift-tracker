// Keeps fixed UI in step with the visual viewport. Phones overlay the on-screen keyboard on the layout
// viewport (only window.visualViewport shrinks), so `bottom-0`, sheets and toasts would sit behind it.
// Installed once from src/main.tsx; writes on <html>:
//   --vv-top     visualViewport.offsetTop — top of the visible area in layout-viewport coordinates
//   --vv-height  visualViewport.height — height of the visible area
//   --kb         keyboard inset — layout height minus the visible area
//   data-keyboard="open"  while a keyboard-sized inset meets a focused text field
// Without visualViewport (jsdom, old browsers) nothing is written and CSS falls back to 100dvh / 0.

/** Insets smaller than this are browser chrome (URL bar, toolbars), not a keyboard. */
const KEYBOARD_MIN_PX = 120

/** <input> types that never raise a keyboard. Selects open a picker instead, so they don't count either. */
const NON_TEXT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
])

function layoutHeight(): number {
  if (typeof document === 'undefined') return 0
  return document.documentElement.clientHeight || window.innerHeight || 0
}

/** Height of the on-screen keyboard in px; 0 when it is closed or unsupported. */
export function keyboardInset(): number {
  if (typeof window === 'undefined' || !window.visualViewport) return 0
  const vv = window.visualViewport
  // Pinch-zoom also shrinks the visual viewport; that isn't a keyboard.
  if (vv.scale > 1.01) return 0
  return Math.max(0, layoutHeight() - vv.height - vv.offsetTop)
}

/** The part of the page the user can actually see, in layout-viewport coordinates. */
export function visibleViewport(): { top: number; height: number; bottom: number } {
  if (typeof window === 'undefined' || !window.visualViewport) {
    const height = layoutHeight()
    return { top: 0, height, bottom: height }
  }
  const vv = window.visualViewport
  return { top: vv.offsetTop, height: vv.height, bottom: vv.offsetTop + vv.height }
}

/** True for fields that raise the on-screen keyboard. */
function isEditable(el: Element | null): boolean {
  if (!el || typeof HTMLElement === 'undefined' || !(el instanceof HTMLElement)) return false
  if (el.isContentEditable) return true
  if (el.tagName === 'TEXTAREA') return true
  return el.tagName === 'INPUT' && !NON_TEXT_TYPES.has((el as HTMLInputElement).type)
}

function syncViewport(): void {
  const root = document.documentElement
  const view = visibleViewport()
  const kb = keyboardInset()
  root.style.setProperty('--vv-top', `${Math.round(view.top)}px`)
  root.style.setProperty('--vv-height', `${Math.round(view.height)}px`)
  root.style.setProperty('--kb', `${Math.round(kb)}px`)
  if (kb > KEYBOARD_MIN_PX && isEditable(document.activeElement)) root.setAttribute('data-keyboard', 'open')
  else root.removeAttribute('data-keyboard')
}

let uninstall: (() => void) | null = null

/** Starts tracking (call once before the first render). Returns a cleanup, for tests. */
export function installVisualViewport(): () => void {
  if (uninstall) return uninstall
  if (typeof window === 'undefined' || !window.visualViewport) return () => {}

  const viewport = window.visualViewport
  let frame = 0
  // resize/scroll fire in bursts while the keyboard animates; one sync per frame is enough.
  const schedule = () => {
    if (frame) return
    if (typeof requestAnimationFrame !== 'function') return syncViewport()
    frame = requestAnimationFrame(() => {
      frame = 0
      syncViewport()
    })
  }

  syncViewport()
  viewport.addEventListener('resize', schedule)
  viewport.addEventListener('scroll', schedule)
  // Focus decides `data-keyboard` before the keyboard has finished animating.
  document.addEventListener('focusin', schedule)
  document.addEventListener('focusout', schedule)

  function stop() {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
    viewport.removeEventListener('resize', schedule)
    viewport.removeEventListener('scroll', schedule)
    document.removeEventListener('focusin', schedule)
    document.removeEventListener('focusout', schedule)
    const root = document.documentElement
    root.removeAttribute('data-keyboard')
    root.style.removeProperty('--vv-top')
    root.style.removeProperty('--vv-height')
    root.style.removeProperty('--kb')
    uninstall = null
  }

  uninstall = stop
  return stop
}
