// The open sheets, topmost last. Escape and Back close only the top one, and everything behind it is
// inert and doesn't scroll.
//
// Back arrives in one of two ways: Android browsers send a close request (CloseWatcher) and leave the
// history alone; everywhere else it is a history step, which <BackClosesSheet> blocks.

interface Entry {
  host: HTMLElement
  panel: HTMLElement
  close: () => void
  watcher?: CloseWatcherLike
}

interface CloseWatcherLike {
  onclose: (() => void) | null
  destroy(): void
}

const stack: Entry[] = []

/** The element last focused in each open sheet, and on the page itself (`null`). */
const lastFocus = new Map<HTMLElement | null, HTMLElement>()
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (e) => {
    if (!(e.target instanceof HTMLElement)) return
    lastFocus.set(e.target.closest<HTMLElement>('[data-sheet]'), e.target)
  })
}

export const hasOpenSheet = () => stack.length > 0

/** Closes the top sheet. False when none is open. */
export function closeTopSheet(): boolean {
  const top = stack[stack.length - 1]
  top?.close()
  return top != null
}

/**
 * Registers an open sheet: `host` is its `data-sheet` element (a child of <body>), `panel` the dialog in it.
 * Focus moves into the panel unless a field in it already took it (autoFocus). Returns the function that
 * removes the sheet and gives focus back to where it was.
 */
export function pushSheet(host: HTMLElement, panel: HTMLElement, close: () => void): () => void {
  const entry: Entry = { host, panel, close }
  if (stack.length === 0) window.addEventListener('keydown', onKeyDown)
  stack.push(entry)
  watch(entry)
  syncPage()
  if (!host.contains(document.activeElement)) {
    // Reopened while it was still sliding out: what had the focus may have been replaced.
    const last = lastFocus.get(host)
    ;(last && host.contains(last) ? last : panel).focus({ preventScroll: true })
  }
  return () => {
    const i = stack.indexOf(entry)
    if (i < 0) return
    stack.splice(i, 1)
    entry.watcher?.destroy()
    if (stack.length === 0) window.removeEventListener('keydown', onKeyDown)
    syncPage()
    const at = document.activeElement
    // Another sheet may have taken focus already.
    if (at && at !== document.body && !host.contains(at)) return
    const below = stack[stack.length - 1]
    const back = lastFocus.get(below?.host ?? null)
    // Refocusing a text field would bring the on-screen keyboard back up.
    if (back?.isConnected && !back.matches('input, textarea, select')) back.focus({ preventScroll: true })
    else below?.panel.focus({ preventScroll: true })
  }
}

/** Forgets a sheet that left the page. */
export const forgetSheet = (host: HTMLElement) => void lastFocus.delete(host)

function watch(entry: Entry) {
  const Watcher = (window as { CloseWatcher?: new () => CloseWatcherLike }).CloseWatcher
  if (!Watcher) return
  try {
    const watcher = new Watcher()
    entry.watcher = watcher
    watcher.onclose = () => {
      entry.close()
      // A watcher works once. Arm a new one in case the sheet chose to stay open.
      setTimeout(() => stack.includes(entry) && watch(entry))
    }
  } catch {
    // Not allowed here: Back falls through to the history step.
  }
}

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // Handled here, so the browser doesn't also send it to the CloseWatcher.
    e.preventDefault()
    closeTopSheet()
  } else if (e.key === 'Tab') {
    const host = stack[stack.length - 1]?.host
    if (host) keepTabInside(e, host)
  }
}

function keepTabInside(e: KeyboardEvent, host: HTMLElement) {
  const items = [...host.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0)
  if (items.length === 0) return e.preventDefault()
  const first = items[0]
  const last = items[items.length - 1]
  const at = document.activeElement
  const inside = at instanceof HTMLElement && items.includes(at)
  if (e.shiftKey ? at === first || !inside : at === last || !host.contains(at)) {
    e.preventDefault()
    ;(e.shiftKey ? last : first).focus()
  }
}

/** Everything but the top sheet (and spoken messages) is inert, and the page behind doesn't scroll. */
function syncPage() {
  const top = stack[stack.length - 1]?.host
  for (const el of document.body.children) {
    if (el instanceof HTMLElement && !('announcer' in el.dataset)) el.inert = top != null && el !== top
  }
  const root = document.documentElement
  // Keep the room a classic scrollbar takes, so the page doesn't shift sideways.
  root.style.scrollbarGutter = top && window.innerWidth > root.clientWidth ? 'stable' : top ? root.style.scrollbarGutter : ''
  root.style.overflow = top ? 'hidden' : ''
}
